"""个股解读任务:日线对齐、方法论字段、新闻筛选、沿用原文的条件、索引批次与当日汇总。不访问网络。"""
import json
import pathlib
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from stock_core.feed import contracts
from stock_core.feed import lib as fl
from stock_core.jobs import stock_notes as sn

SERIES = json.loads((pathlib.Path(__file__).parent / "fixtures" / "parity" / "ohlcv.json").read_text(encoding="utf-8"))
NOW = datetime(2026, 12, 31, 22, 50, tzinfo=timezone.utc)
LAST = "2026-12-31"


def daily(n=300, last=LAST, name="Test Inc", series="uptrend", missing=()):
    """yahoo.fetch_daily 的返回值:样例序列的最后 n 根,最后一根落在 last;取全部时铺满一年。"""
    rows, end = SERIES[series][-n:], date.fromisoformat(last)
    step = 365 / (len(rows) - 1) if n == 300 else 1
    bars = [{**r, "session": (end - timedelta(days=round((len(rows) - 1 - i) * step))).isoformat()} for i, r in enumerate(rows)]
    return {"bars": bars, "missing": list(missing), "meta": {"longName": name}}


def as_bars(rows):
    return [SimpleNamespace(ts=r["time"], **r) for r in rows]


@pytest.fixture
def feed(tmp_path, monkeypatch):
    """指向临时目录的 feed;返回写文件的函数。"""
    monkeypatch.setattr(fl, "FEED", str(tmp_path / "feed"))
    monkeypatch.setattr(fl, "REPO_ROOT", str(tmp_path))
    monkeypatch.delenv("FEED_PUBLICATION_MANIFEST", raising=False)
    (tmp_path / "feed" / "stock-notes").mkdir(parents=True)

    def write(rel, data):
        path = tmp_path / "feed" / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    write.root = tmp_path / "feed"
    return write


# ---- 日线与方法论字段 ----

@pytest.mark.parametrize("series", ["uptrend", "downtrend", "range", "divergence"])
def test_methodology_text_and_data_say_the_same_thing(series):
    fields = sn.methodology(as_bars(daily(series=series)["bars"]))
    data = fields["data"]
    if data["td9"]:
        assert fields["td9"].startswith({"up": "上行", "down": "下行"}[data["td9"]["dir"]] + str(data["td9"]["count"]))
        assert ("防衰竭" in fields["td9"]) == (data["td9"]["count"] >= 7)
    assert fields["week52"] == f"距高 {data['week52']['from_high_pct']:.1f}% · {data['week52']['percentile']}分位"
    st = data["supertrend"]
    assert fields["supertrend"] == ("多头·" if st["dir"] == "up" else "空头·") + (f"已 {st['flip_bars']} 根" if st["flip_bars"] else "未见近端翻转")
    assert fields["chan"] == "，".join([{"up": "上行笔", "down": "下行笔"}[data["chan"]["stroke"]], sn._ZONE_ZH[data["chan"]["zone"]],
                                       ("有" if data["chan"]["divergence"] else "无") + "显著背驰"])


def test_supertrend_run_counts_the_flip_bar():
    # 先跌后涨:翻多那天算第 1 根,与信号雷达的数法相同
    closes = [100 - i for i in range(40)] + [61 + 4 * i for i in range(12)]
    bars = [SimpleNamespace(ts=i, time=i, session=f"2026-01-{1 + i % 28:02d}", open=c, high=c + 1, low=c - 1, close=c, volume=1) for i, c in enumerate(closes)]
    _, trend = sn.ind.supertrend([b.high for b in bars], [b.low for b in bars], closes)
    first_up = next(i for i in range(11, len(trend)) if trend[i] > 0)
    assert sn.methodology(bars)["data"]["supertrend"] == {"dir": "up", "flip_bars": len(bars) - first_up}


def test_a_newly_listed_stock_has_no_conclusions_instead_of_placeholders():
    assert sn.methodology(as_bars(daily(n=4)["bars"])) == {"data": {"td9": None, "week52": None, "supertrend": None, "chan": None}}


def test_technicals_describe_the_last_closed_session(monkeypatch):
    source = daily()
    monkeypatch.setattr(sn.yahoo, "fetch_daily", lambda symbol, now: source)
    tech = sn.technicals("US:T", NOW)
    closes = [b["close"] for b in source["bars"]]
    assert (tech["session"], tech["price"], tech["halted"], tech["name"]) == (LAST, closes[-1], False, "Test Inc")
    assert tech["sma20"] == pytest.approx(sum(closes[-20:]) / 20)
    assert tech["ret20"] == pytest.approx((closes[-1] / closes[-21] - 1) * 100)
    assert isinstance(tech["score"], int)


def test_technicals_refuse_incomplete_bars(monkeypatch):
    monkeypatch.setattr(sn.yahoo, "fetch_daily", lambda symbol, now: daily(missing=["2026-12-30"]))
    with pytest.raises(ValueError, match="2026-12-30"):
        sn.technicals("US:T", NOW)
    monkeypatch.setattr(sn.yahoo, "fetch_daily", lambda symbol, now: {"bars": [], "missing": [], "meta": {}})
    with pytest.raises(ValueError, match="全部"):
        sn.technicals("US:T", NOW)


def test_too_few_bars_give_no_score(monkeypatch):
    monkeypatch.setattr(sn.yahoo, "fetch_daily", lambda symbol, now: daily(n=30))
    assert sn.technicals("US:T", NOW)["score"] is None


@pytest.mark.parametrize("last,halted", [("2026-12-30", False), ("2026-12-17", False), ("2026-12-16", True), ("2026-11-06", True)])
def test_halted_after_two_weeks_without_trades(monkeypatch, last, halted):
    monkeypatch.setattr(sn.yahoo, "fetch_daily", lambda symbol, now: daily(last=last))
    assert sn.technicals("US:T", NOW)["halted"] is halted


# ---- 其他任务发布的事实 ----

CTX = {
    "screener": {"date": LAST, "threshold": 80, "items": [{"symbol": "AAA", "name": "Aaa Corp", "score": 95, "rsi14": 60, "bullish_signals": 7}]},
    "scores": {"date": LAST, "scores": {"AAA": 95, "BBB": 10}, "sectors": {"AAA": "Health Care"}},
    "ranks": {"date": LAST, "ranks": {"AAA": {"rs": 97}, "BBB": {"rs": 40}}},
    "fund": {"fund": "Test LP", "asof": "2026-09-30", "positions": [{"ticker": "US:BBB", "type": "Call"}, {"ticker": "US:BBB", "type": "Put"}, {"name": "UNKNOWN INC"}]},
}


def test_published_facts_are_used_only_for_the_same_session():
    assert sn.published_facts("US:AAA", LAST, CTX) == {"score": 95, "listed": True, "name": "Aaa Corp", "rs": 97}
    held = sn.published_facts("US:BBB", LAST, CTX)
    assert held["listed"] is False and held["holding"] == "Test LP 截至 2026-09-30 的 13F 持有它（Call、Put）"
    assert sn.published_facts("US:BBB", "2026-12-30", CTX) == {"holding": held["holding"]}   # 清单与排名属于另一个交易日
    assert sn.published_facts("US:CCC", LAST, CTX) == {"rs": None}                           # 不在选股范围内,不能说「没进清单」
    assert sn.published_facts("HK:700", LAST, CTX) == {}


def test_only_recent_news_about_this_symbol_is_kept(monkeypatch):
    stamp = lambda day: int(datetime.fromisoformat(day + "T12:00:00+00:00").timestamp())  # noqa: E731
    item = lambda title, day, tickers: {"title": title, "publisher": "P", "link": "https://e.com/" + title, "providerPublishTime": stamp(day), "relatedTickers": tickers}  # noqa: E731
    found = {"quotes": [{"symbol": "R35.SG", "sectorDisp": "Wrong"}, {"symbol": "ROKU", "sectorDisp": "Media"}],
             "news": [item("old", "2026-11-01", ["ROKU"]), item("a", "2026-12-20", ["ROKU"]), item("other", "2026-12-30", ["NVDA"]), item("b", "2026-12-29", ["X", "ROKU"])]}
    monkeypatch.setattr(sn, "yahoo_search", lambda code: found)
    monkeypatch.setattr(sn, "rss_news", lambda code: pytest.fail("搜索已有相关新闻时不该再取 RSS"))
    profile, news = sn.profile_and_news("ROKU", NOW)
    assert profile["sectorDisp"] == "Media" and [(n["title"], n["date"]) for n in news] == [("b", "2026-12-29"), ("a", "2026-12-20")]

    monkeypatch.setattr(sn, "yahoo_search", lambda code: {"quotes": [{"symbol": "WRONG"}], "news": [item("other", "2026-12-30", ["NVDA"])]})
    rss = [{"title": "stale", "publisher": None, "link": "l", "date": "2026-05-01"}, {"title": "fresh", "publisher": None, "link": "l", "date": "2026-12-28"}]
    monkeypatch.setattr(sn, "rss_news", lambda code: rss)
    profile, news = sn.profile_and_news("0700.HK", NOW)
    assert profile == {} and [n["title"] for n in news] == ["fresh"]


# ---- 规则版 ----

def facts(**over):
    base = {"symbol": "US:T", "market": "US", "code": "T", "name": "Test Inc", "session": LAST, "halted": False, "price": 101.5,
            "sma20": 100.0, "sma50": 99.0, "sma200": None, "rsi14": 55.0, "ret20": 1.25, "ret60": None, "score": 45, "listed": False,
            "sector": "Technology", "industry": None, "news": [], "methodology": sn.methodology(as_bars(daily()["bars"]))}
    return {**base, **over}


def test_rule_note_passes_the_schema_and_states_its_dates(feed):
    period = {"form": "10-Q", "filed": "2026-10-30", "accession": "0001-26-000001", "period_start": "2026-07-01", "period_end": "2026-09-30", "months": 3,
              "currency": "USD", "values": {"revenue": {"value": 1.216e9, "prev": 1.869e9}, "net_income": {"value": -3e6, "prev": 4.33e8}, "eps_diluted": {"value": -0.01, "prev": 1.5}}}
    news = [{"title": "Headline", "publisher": "Reuters", "link": "https://e.com/x", "date": "2026-12-30"}]
    note = sn.rule_note(facts(financials={"cik": "0000000123", "entity": "Test", "latest": period}, news=news), LAST)
    assert note["thesis"].startswith("Test Inc（Technology）截至 2026-12-31 收盘 101.50，")
    assert "未进入当日 ≥80 分的选股清单" in note["thesis"]
    assert note["earnings"] == ("最近一期 10-Q（2026-10-30 申报），2026-07-01 至 2026-09-30，单季：营收 12.16 亿美元（上年同期 18.69 亿，同比 -34.9%）；"
                                "净利润 -300.00 万美元（上年同期 4.33 亿）；稀释后每股收益 -0.01（上年同期 1.5）。摘自 SEC companyfacts，只作事实展示。")
    assert "Headline（Reuters，12-30）" in note["news"]
    assert [s["url"] for s in note["sources"]] == ["https://finance.yahoo.com/quote/T/", "https://www.sec.gov/Archives/edgar/data/123/000126000001/", "https://e.com/x"]
    feed("stock-notes/US-T.json", note)
    result = {r["family"]: r for r in contracts.check_feed(str(feed.root))}["stock-note"]
    assert result == {"family": "stock-note", "checked": 1, "failed": []}


def test_a_halted_stock_gets_a_statement_not_a_reading(feed):
    note = sn.rule_note(facts(halted=True, session="2026-11-06"), LAST)
    assert (note["producer"], note["stance"], note["methodology"]) == (sn.HALTED_PRODUCER, "中性", {})
    assert note["thesis"] == "日线停在 2026-11-06，之后没有成交，可能已经停牌或退市；不做技术判断。"
    feed("stock-notes/US-T.json", note)
    assert {r["family"]: r for r in contracts.check_feed(str(feed.root))}["stock-note"]["failed"] == []


@pytest.mark.parametrize("score,rsi,stance", [(20, 50, "看多"), (19, 50, "中性"), (80, 70, "中性"), (-20, 50, "看空"), (-19, 50, "中性"),
                                              (-80, 30, "中性"), (-80, 75, "看空"), (None, 50, "中性"), (50, None, "中性")])
def test_rule_stance_follows_the_score_unless_rsi_is_extreme(score, rsi, stance):
    assert sn.rule_stance(score, rsi) == stance


@pytest.mark.parametrize("market,expected", [("HK", "没有接入这个市场的财报来源"), ("US", "没有取到 SEC 财报数字")])
def test_missing_filings_are_stated(market, expected):
    assert sn.earnings_text(None, market).startswith(expected)


# ---- 沿用原文 ----

@pytest.mark.parametrize("old,halted,wants_model,expected", [
    ({"session": LAST, "producer": "model-notes"}, False, True, True),
    ({"session": LAST, "producer": "model-notes"}, False, False, True),     # 没配模型时不拿规则版换掉模型版
    ({"session": LAST, "producer": "rule-notes"}, False, True, False),      # 上次模型失败,这次补上
    ({"session": LAST, "producer": "rule-notes"}, False, False, True),
    ({"session": "2026-12-30", "producer": "model-notes"}, False, True, False),
    ({"date": LAST, "producer": "model-notes"}, False, True, False),        # 2026-12-31 以前的旧格式
    ({}, False, False, False),
    ({"session": LAST, "producer": "halted-notes"}, True, True, True),
    ({"session": LAST, "producer": "model-notes"}, True, True, False),      # 刚被判定为停牌
])
def test_when_the_previous_note_can_be_kept(old, halted, wants_model, expected):
    assert sn.reusable(old, {"session": LAST, "halted": halted}, wants_model) is expected


# ---- 索引、立场历史与汇总 ----

def note(symbol, day, stance="中性", **more):
    return {"symbol": symbol, "date": day, "stance": stance, "thesis": "…", "view": f"{stance}: …", **more}


def test_index_marks_which_notes_belong_to_the_latest_round(feed):
    feed("stock-notes/US-A.json", note("US:A", "2026-12-30", session="2026-12-30"))
    feed("stock-notes/US-B.json", note("US:B", LAST, "看多", session=LAST))
    feed("stock-notes/US-C.json", note("US:C", "2026-12-20"))
    feed("stock-notes/model-usage.json", {"calls": 1})
    feed("stock-notes/index.json", {"updated_at": "x", "batch": "2026-12-30", "symbols": [
        {"symbol": "US:A", "date": "2026-12-30", "batch": "2026-12-30", "stance": "中性", "view": ""},
        {"symbol": "US:C", "date": "2026-12-20", "batch": "2026-12-29", "stance": "中性", "view": ""}]})
    index = sn.rebuild_index(LAST, {"US:A", "US:B"})
    assert index["batch"] == LAST
    assert {e["symbol"]: (e["date"], e.get("session"), e["batch"]) for e in index["symbols"]} == {
        "US:A": ("2026-12-30", "2026-12-30", LAST),   # 没有新交易日:正文沿用,批次跟上
        "US:B": (LAST, LAST, LAST),
        "US:C": ("2026-12-20", None, "2026-12-29")}   # 这轮没覆盖到,批次停在原来那轮
    assert sn.fl.current_notes(index)[0] == LAST and set(sn.fl.current_notes(index)[1]) == {"US:A", "US:B"}
    assert {r["family"]: r for r in contracts.check_feed(str(feed.root))}["stock-notes-index"]["failed"] == []


def test_indexes_written_before_batches_existed_use_the_note_date():
    old = {"symbols": [{"symbol": "US:A", "date": LAST}, {"symbol": "US:B", "date": "2026-12-20"}]}
    batch, notes = sn.fl.current_notes(old)
    assert batch == LAST and set(notes) == {"US:A"}
    assert sn.fl.current_notes({}) == (None, {})


def test_stance_history_replaces_the_same_round_and_keeps_thirty(feed):
    feed("stock-notes/stance-history.json", [{"date": f"2026-11-{i:02d}", "stances": {}} for i in range(1, 31)] + [{"date": LAST, "stances": {"US:OLD": "看空"}}])
    sn.record_stances({"batch": LAST, "symbols": [{"symbol": "US:A", "batch": LAST, "stance": "看多"}, {"symbol": "US:B", "batch": "2026-12-01", "stance": "看空"}]})
    rows = json.loads((feed.root / "stock-notes/stance-history.json").read_text(encoding="utf-8"))
    assert len(rows) == 30 and rows[-1] == {"date": LAST, "stances": {"US:A": "看多"}} and rows[0]["date"] == "2026-11-02"


def index_of(*symbols, batch=LAST):
    return {"batch": batch, "symbols": [{"symbol": s, "date": batch, "batch": batch, "stance": "看多", "view": ""} for s in symbols]}


def test_daily_analysis_lists_everything_without_caps(feed):
    sectors = [f"行业{i:02d}" for i in range(20)]
    items = [{"symbol": f"S{i:02d}", "score": 80 + i % 10} for i in range(40)]
    feed("screener/2026-12-29.json", {"items": [{"symbol": f"OLD{i:02d}"} for i in range(30)]})
    feed("screener/2026-12-31.json", {"items": items})
    ctx = {**CTX, "screener": {"date": LAST, "threshold": 80, "items": items}, "scores": {"sectors": {it["symbol"]: sectors[i % 20] for i, it in enumerate(items)}}}
    sn.write_daily_analysis(index_of("US:BBB", "US:S01"), ctx, 1, 1, ["US:S02"])
    text = (feed.root / f"screener/analysis-{LAST}.md").read_text(encoding="utf-8")
    assert all(name in text for name in sectors)
    assert text.count("OLD") == 30 and "新进入 40 只" in text and "离开 30 只" in text
    assert "本轮覆盖 2 只：新写 1 只，没有新交易日而沿用原文 1 只；没有取到 1 只（US:S02）。" in text
    assert "Test LP 最新 13F（截至 2026-09-30）有 2 个标的，本轮覆盖 1 个：BBB。" in text
    assert "## 分数最高的 5 只\n- S09（S09）：89 分" in text


def test_no_daily_analysis_when_the_list_is_from_another_day(feed):
    sn.write_daily_analysis(index_of("US:A", batch="2027-01-01"), CTX, 0, 0, [])     # 美股休市,清单还是前一天的
    assert not list(feed.root.glob("screener/analysis-*"))


def test_universe_requires_the_published_watchlist(feed, tmp_path):
    with pytest.raises(KeyError):
        sn.load_universe()
    feed("watchlist.json", {"symbols": ["US:A", "us:b", "US:A", "bad"]})
    extra = tmp_path / "mine.txt"
    extra.write_text("US:C\nUS:B\n", encoding="utf-8")
    assert sn.load_universe(str(extra)) == ["US:A", "US:B", "US:C"]
