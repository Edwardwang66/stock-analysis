"""每日日报:休市日不发、清单表现的口径、各节的日期,以及整份正文能从真实形状的 feed 拼出来。"""
import json
from datetime import datetime, timezone

import pytest

from stock_core.jobs import daily_digest as d

TODAY, PREV = "2026-12-30", "2026-12-29"


def q(price, pct=None, session=TODAY):
    return {"price": price, "pct": pct, "session": session}


@pytest.fixture
def feed_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(d.fl, "FEED", str(tmp_path))
    for name in ("GITHUB_TOKEN", "GITHUB_REPOSITORY", "FEED_PUBLICATION_MANIFEST"):
        monkeypatch.delenv(name, raising=False)

    def write(rel: str, obj) -> None:
        path = tmp_path / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False), encoding="utf-8")
    return write


def test_us_holidays_send_nothing(feed_dir, tmp_path, monkeypatch, capsys):
    """2026-12-25 曾照常发出日报 #528,内容与前一天完全相同。"""
    monkeypatch.setattr(d, "gh_api", lambda *a, **k: pytest.fail("休市日不该开 Issue"))
    monkeypatch.setenv("GITHUB_TOKEN", "x")
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    assert d.main(datetime(2027, 1, 1, 23, 30, tzinfo=timezone.utc)) == 0
    assert "2027-01-01 美股休市" in capsys.readouterr().out
    assert list(tmp_path.iterdir()) == []


def test_previous_picks_are_all_counted_and_only_the_extremes_are_listed():
    """2026-12-30 的日报只算了前 25 只:命中率 48%、平均 +0.47%;全部 64 只是 31%、-0.13%。"""
    items = [{"symbol": f"US:S{i}", "score": 80, "pick_price": 100.0} for i in range(30)]
    quotes = {f"US:S{i}": q(100.0 + (1 if i < 6 else -1) * (i + 1) / 10) for i in range(29)}
    quotes["US:S29"] = q(100.0, session=PREV)   # 停牌:报价还停在入选日
    lines = d.performance_section({"date": PREV, "items": items}, quotes)
    text = "\n".join(lines)
    average = (sum(range(1, 7)) - sum(range(7, 30))) / 10 / 29
    assert f"上涨 6/29(21%) · 平均 {d.fmt_pct(average)}" in text and "(另有 1 只没有新报价)" in text
    rows = [line.split(" | ")[0][2:] for line in lines if line.startswith("| US:")]
    assert len(rows) == 2 * d.PERF_EDGE and rows[0] == "US:S5" and rows[-1] == "US:S28"


def test_no_performance_before_the_next_session():
    assert d.performance_section({"date": TODAY, "items": [{"symbol": "US:A", "pick_price": 1}]}, {"US:A": q(2.0)}) == []
    assert d.performance_section(None, {}) == []


def test_quotes_from_an_earlier_session_are_not_todays_move():
    symbols = ["US:NVDA", "US:ROKU", "HK:0700", "CRYPTO:BTCUSDT", "US:GONE"]
    quotes = {"US:NVDA": q(140.11, 1.2), "US:ROKU": q(96.1, 3.0, "2026-11-06"), "HK:0700": q(600.5, -0.4, PREV),
              "CRYPTO:BTCUSDT": q(50928.85, 4.8, None), "US:GONE": None}
    notes = {"US:NVDA": {"stance": "看多", "session": TODAY}, "HK:0700": {"stance": "中性"}}
    text = "\n".join(d.watchlist_section(symbols, quotes, notes, TODAY, TODAY))
    assert "| US:NVDA | 140.11 | +1.20% | 看多(2026-12-30 收盘) |" in text
    assert "| US:ROKU | 96.10 | 停在 2026-11-06 | ❌ 缺 |" in text
    assert f"| HK:0700 | 600.50 | 停在 {PREV} |" in text and "| CRYPTO:BTCUSDT | 50928.85 | +4.80% |" in text
    assert "| US:GONE | — | — |" in text
    late = d.watchlist_section(["KR:005930"], {"KR:005930": q(71000.0, 0.42, "2026-12-31")}, {}, TODAY, TODAY)
    assert "| KR:005930 | 71000.00 | +0.42%(12-31) | ❌ 缺 |" in late   # 日报等到 00:00 UTC 之后才发,韩国已经开盘


def test_winrate_heading_keeps_the_new_york_date_after_midnight_utc():
    winrate = {"generated_at": "2027-01-01T00:45:10+00:00", "windows": {"d1": {"n": 3, "win_rate": 1 / 3, "avg_ret": 0.01}}}
    assert "(持有 N 个交易日,2026-12-31)" in d.winrate_section(winrate)[0]


def test_sub_dollar_prices_keep_four_significant_digits():
    assert [d.fmt_price(x) for x in (0.24741, 0.0123456, 1254.2, None)] == ["0.2474", "0.01235", "1254.20", "—"]


def test_chan_signals_come_with_dates_and_market_wide_counts():
    active = {"date": TODAY, "window": 3, "universe": 517, "counts": {"3B": 1, "3S": 12}, "signals":
              [{"symbol": f"US:S{i}", "kind": "3S", "signal_date": PREV, "price": 10.5} for i in range(12)]
              + [{"symbol": "US:NVDA", "kind": "3B", "signal_date": TODAY, "price": 140.11}, {"symbol": "US:OTHER", "kind": "1S", "signal_date": TODAY, "price": 1}]}
    stats = {"stats": {"3B": {"d20": {"n": 3197, "win_rate": 0.524}}}, "active": [{"symbol": "EBAY", "kind": "1B", "price": 1}]}
    text = "\n".join(d.chan_section(active, stats, {"US:NVDA", *(f"US:S{i}" for i in range(12))}))
    assert "(截至 2026-12-30 收盘,近 3 根日线内)" in text and "一买 0 · 二买 0 · 三买 1" in text and "三卖 12" in text
    assert "买点(1 个):**NVDA** 三买@140.11(12-30)" in text and "卖点(12 个,列出最近 10 个):**S0** 三卖@10.5(12-29)" in text
    assert "EBAY" not in text and "OTHER" not in text and "三买 +20 根胜率 52%" in text
    assert d.chan_section(None, stats, set()) == []


def test_digest_is_built_from_the_feed_and_records_the_picks(feed_dir, tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(d, "fetch_quotes", lambda symbols: {s: q(110.0, 1.0) for s in symbols})
    feed_dir("screener/latest.json", {"date": TODAY, "threshold": 80, "items": [
        {"symbol": "ZS", "name": "Zscaler", "score": 80, "price": 304.39}, {"symbol": "OKTA", "name": "Okta", "score": 85, "price": 254.05}]})
    feed_dir("screener/history.json", [{"date": PREV, "items": [{"symbol": "US:OKTA", "score": 85, "pick_price": 100.0}]}, {"date": TODAY, "items": []}])
    feed_dir("watchlist.json", {"symbols": ["US:NVDA", "US:OLD"]})
    feed_dir("stock-notes/index.json", {"batch": TODAY, "symbols": [
        {"symbol": "US:NVDA", "stance": "看多", "date": TODAY, "batch": TODAY, "session": TODAY}, {"symbol": "US:OLD", "stance": "看空", "date": "2026-11-12"}]})
    feed_dir("stock-notes/stance-history.json", [{"date": PREV, "stances": {"US:NVDA": "中性"}}, {"date": TODAY, "stances": {"US:NVDA": "看多"}}])
    feed_dir(f"screener/analysis-{TODAY}.md", "# 汇总\n正文")
    feed_dir(f"screener/analysis-premarket-{TODAY}.md", "x")
    feed_dir("market/history.json", "不是 JSON")
    assert d.main(datetime(2026, 12, 30, 23, 30, tzinfo=timezone.utc)) == 0
    body = capsys.readouterr().out
    assert "共 2 只)" in body and "还没有生成" not in body
    assert "上一份清单的表现(2026-12-29 收盘 → 现在)" in body and "| US:OKTA | 85 | 100.00 | 110.00 | +10.00% |" in body
    assert "覆盖 1/2" in body and "❌ 缺:US:OLD" in body and "转为看多:US:NVDA(原中性)" in body and "### 汇总" in body
    assert "今日简报:盘前 ✅ · 收盘前 ❌" in body and "盘中滚动" not in body
    history = json.loads((tmp_path / "screener/history.json").read_text())
    assert [(h["date"], [i["symbol"] for i in h["items"]]) for h in history] == [(PREV, ["US:OKTA"]), (TODAY, ["US:OKTA", "US:ZS"])]


def test_yesterdays_list_and_round_are_labelled_as_such(feed_dir, monkeypatch, capsys):
    monkeypatch.setattr(d, "fetch_quotes", lambda symbols: {})
    feed_dir("screener/latest.json", {"date": PREV, "threshold": 80, "items": [{"symbol": "ZS", "score": 80, "price": 304.39}]})
    feed_dir("stock-notes/index.json", {"batch": PREV, "symbols": [{"symbol": "US:NVDA", "stance": "看多", "date": PREV, "batch": PREV}]})
    feed_dir("stock-notes/stance-history.json", [{"date": "2026-12-28", "stances": {"US:NVDA": "中性"}}, {"date": PREV, "stances": {"US:NVDA": "看多"}}])
    assert d.main(datetime(2026, 12, 30, 23, 30, tzinfo=timezone.utc)) == 0
    body = capsys.readouterr().out
    assert "选股清单(2026-12-29 收盘" in body and "今天(2026-12-30)的清单还没有生成" in body
    assert "今天(2026-12-30)这一轮还没有生成" in body and "立场变化" not in body
