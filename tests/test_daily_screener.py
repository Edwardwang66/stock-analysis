"""选股任务:交易日口径、缺日线的处理、RS 与 52 周位置、进行中的缠论信号、补算某一天、Issue 日期。不访问网络。"""
import json
import math
import os
import pathlib
import re
import subprocess
import sys
from datetime import datetime, timezone
from types import SimpleNamespace

import httpx
import pytest
import yaml

from stock_core import nyse, yahoo
from stock_core.analysis import chan
from stock_core.feed import contracts
from stock_core.jobs import chan_stats
from stock_core.jobs import daily_screener as ds

ROOT = pathlib.Path(__file__).resolve().parents[1]
EVENING = datetime(2026, 12, 30, 22, 30, tzinfo=timezone.utc)
LAST = "2026-12-30"


def sessions(n, last=LAST):
    days = [last]
    while len(days) < n:
        days.append(nyse.previous_session(days[-1]))
    return days[::-1]


def daily(growth=0.001, n=300, last=LAST, missing=()):
    """yahoo.fetch_daily 的返回值:带波动的趋势,growth 是每日涨幅,越大 RS 越高。"""
    rows = []
    for i, day in enumerate(sessions(n, last)):
        close = 100 * (1 + growth) ** i * (1 + 0.04 * math.sin(i / 5) + 0.015 * math.sin(i / 1.7))
        rows.append({"time": int(datetime.fromisoformat(f"{day}T14:30:00+00:00").timestamp()), "session": day, "open": close,
                     "high": close * 1.01, "low": close * 0.99, "close": close, "volume": 1000})
    return {"bars": rows, "missing": list(missing), "meta": {}}


def as_bars(rows):
    return [SimpleNamespace(ts=r["time"], **r) for r in rows]


@pytest.fixture
def market(tmp_path, monkeypatch):
    """120 只成分 + 自选池,feed 写到临时目录;market.at(时刻) 改当前时间,market.data 是每只的日线。"""
    members = {f"M{i:03d}": {"name": f"Member {i}", "indices": ["SP500"], "sector": "Industrials"} for i in range(120)}
    data = {f"US:{s}": daily(growth=(i - 40) / 40000) for i, s in enumerate(members)}

    def fetch(symbol, range_, now):
        if symbol not in data:
            raise OSError("404")
        return data[symbol]

    def at(moment):
        monkeypatch.setattr(ds, "datetime", type("Clock", (datetime,), {"now": classmethod(lambda cls, tz=None: moment)}))

    monkeypatch.setattr(ds, "ROOT", tmp_path)
    monkeypatch.setattr(ds, "load_universe", lambda: members)
    monkeypatch.setattr(ds.time, "sleep", lambda s: None)
    monkeypatch.setattr(yahoo, "fetch_daily", fetch)
    at(EVENING)
    feed = tmp_path / "feed"
    (feed / "signals").mkdir(parents=True)
    (feed / "watchlist.json").write_text(json.dumps({
        "version": 1, "updated_at": "x", "tiers": {"core": ["US:XTRA", "US:YOUNG", "CRYPTO:BTCUSDT"], "screener": ["US:M000"]},
        "symbols": ["US:XTRA", "US:YOUNG", "CRYPTO:BTCUSDT", "US:M000"]}))
    data["US:XTRA"], data["US:YOUNG"] = daily(growth=0.01), daily(n=100)
    return SimpleNamespace(data=data, at=at, feed=feed, members=members,
                           run=lambda **kw: ds.run(kw.pop("threshold", 60), 0, 4, feed / "screener", **kw),
                           read=lambda rel: json.loads((feed / rel).read_text(encoding="utf-8")),
                           files=lambda: {p.relative_to(feed).as_posix(): p.read_bytes() for p in feed.rglob("*") if p.is_file()})


# ---- 每日清单 ----

def test_the_list_is_dated_by_the_last_closed_session_and_passes_the_schemas(market):
    market.at(datetime(2027, 1, 1, 3, 0, tzinfo=timezone.utc))      # 美东 12-31 晚上,当天已经收盘
    assert market.run() == 1                                        # 日线都还停在 12-30,不能当成 12-31 的清单发布
    market.at(EVENING)
    assert market.run() == 0
    latest = market.read("screener/latest.json")
    assert (latest["date"], latest["scanned"], latest["missing"]) == (LAST, 120, [])
    assert 0 < latest["count"] == len(latest["items"]) < 120 and all(r["score"] >= 60 for r in latest["items"])
    assert market.read(f"screener/{LAST}.json") == latest
    assert {market.read(f)["date"] for f in ("screener/scores.json", "signals/rs-ranks.json", "signals/chan-active.json")} == {LAST}
    assert market.read("watchlist.json")["tiers"]["screener"] == [f"US:{r['symbol']}" for r in latest["items"]]
    assert [r for r in contracts.check_feed(str(market.feed)) if r["failed"]] == []


@pytest.mark.parametrize("broken", [
    daily(missing=["2026-12-29"]),                                  # 2026-12-23 那次:缺前一天,涨跌会算成两天合计
    daily(last="2026-12-29"),                                       # 停牌,或 Yahoo 还没有当天的日线
    None,                                                           # 取不到
])
def test_symbols_without_recent_bars_are_left_out_and_reported(market, broken):
    if broken:
        market.data["US:M119"] = broken
    else:
        del market.data["US:M119"]
    assert market.run() == 0
    latest = market.read("screener/latest.json")
    assert (latest["scanned"], latest["missing"]) == (119, ["M119"])
    assert "M119" not in market.read("screener/scores.json")["scores"]
    assert "M119" not in market.read("signals/rs-ranks.json")["ranks"]
    assert "缺近期日线、没有参与评分的:M119" in (market.feed / "screener" / "issue.md").read_text(encoding="utf-8")


def test_nothing_is_written_when_too_many_symbols_lack_bars(market):
    assert market.run() == 0
    before = market.files()
    market.at(datetime(2026, 12, 31, 22, 30, tzinfo=timezone.utc))
    for i, (symbol, rows) in enumerate(market.data.items()):
        market.data[symbol] = daily(n=len(rows["bars"]), last="2026-12-31", missing=["2026-12-30"] if i < 7 else [])
    assert market.run() == 1                                        # 7/120 > 5%
    assert market.files() == before


def test_a_holiday_run_leaves_the_published_list_alone(market, monkeypatch):
    assert market.run() == 0
    before = market.files()
    monkeypatch.setattr(ds, "load_universe", lambda: pytest.fail("已经发布过,不应再抓数据"))
    market.at(datetime(2026, 12, 31, 14, 0, tzinfo=timezone.utc))   # 下一个交易日还没收盘;休市日也是同一种情况
    assert market.run() == 0 and market.files() == before


def test_force_rewrites_a_list_that_was_already_published(market):
    """清单有误,或发布之后建 Issue 那步失败时,手动勾选 force 重做当天这一份。"""
    assert market.run() == 0
    before = {r["symbol"] for r in market.read("screener/latest.json")["items"]}
    market.data["US:M001"] = daily(growth=0.02)                     # 换成一路上涨的日线
    assert market.run(force=True) == 0
    latest = market.read("screener/latest.json")
    assert latest["date"] == LAST and {r["symbol"] for r in latest["items"]} - before == {"M001"}
    assert [d["date"] for d in market.read("signals/rs-history.json")] == [LAST]      # 同一天替换,不追加


def test_the_first_run_after_an_upgrade_still_writes_the_chan_file(market):
    """旧版本发布过同一天的清单、但还没有 chan-active.json 时,不能当成「已发布」跳过。"""
    assert market.run() == 0
    (market.feed / "signals" / "chan-active.json").unlink()
    assert market.run() == 0
    assert market.read("signals/chan-active.json")["date"] == LAST


# ---- RS 与 52 周位置 ----

def test_watchlist_names_outside_the_indices_are_ranked_on_the_same_distribution(market):
    assert market.run() == 0
    table = market.read("signals/rs-ranks.json")
    members = {s: v for s, v in table["ranks"].items() if not v.get("extra")}
    assert (table["universe"], len(members), set(table["ranks"]) - set(members)) == (120, 120, {"XTRA"})   # YOUNG 不足 253 根
    assert table["ranks"]["XTRA"]["rs"] == 99 and table["ranks"]["M000"]["rs"] == 1
    assert set(market.read("signals/rs-history.json")[-1]["rs"]) == set(members)
    without = ds.rank({s: ds.strength(as_bars(market.data[f"US:{s}"]["bars"])) for s in market.members}, {})
    assert members == without                                       # 加了池外标的,成分的名次不变


def test_rank_puts_extras_at_their_percentile_among_members():
    members = {s: {"raw": raw} for s, raw in zip("ABCD", (0.4, 0.1, 0.3, 0.2))}
    extras = {"LOW": {"raw": -1.0}, "MID": {"raw": 0.25}, "HIGH": {"raw": 9.0}}
    ranks = ds.rank(members, extras)
    assert {s: v["rs"] for s, v in ranks.items()} == {"B": 25, "D": 50, "C": 74, "A": 99, "LOW": 1, "MID": 50, "HIGH": 99}
    assert [s for s, v in ranks.items() if v.get("extra")] == ["LOW", "MID", "HIGH"]


def flat(n=300, **last):
    rows = [{"session": f"s{i}", "time": i, "high": 101.0, "low": 99.0, "close": 100.0, "volume": 1} for i in range(n)]
    rows[-1].update(last)
    return rows


def test_52_week_fields_use_intraday_highs_and_lows():
    rows = flat(close=110.0, high=112.0)
    rows[-100].update(high=125.0, low=80.0)                         # 盘中到过 125,收盘没有
    s = ds.strength(as_bars(rows))
    assert (s["w52dd"], s["w52pos"], s["w52new"]) == (-12.0, 67, False)      # 按收盘价会是 0.0、100、新高
    s = ds.strength(as_bars(flat(close=100.0, high=130.0)))
    assert (s["w52dd"], s["w52new"]) == (-23.1, True)               # 盘中创新高后回落,收盘离高点很远,也是当天创新高
    rows = flat()
    rows[-253].update(high=500.0)                                   # 第 253 根在窗口之外
    assert ds.strength(as_bars(rows))["w52dd"] == pytest.approx(-1.0)
    assert ds.strength(as_bars(flat(252))) is None


# ---- 进行中的缠论信号 ----

def test_active_chan_signals_match_the_full_history_scan():
    """只算最后几根,结果必须与 chan_stats 用的全程滚动一致。"""
    found = 0
    for cut in range(62, 301, 3):
        rows = as_bars(daily()["bars"][:cut])
        session = {b.time: b.session for b in rows}
        full = {(p["kind"], session[p["signal_time"]], round(p["entry"], 2)) for p in chan.rolling_points(rows) if p["recent"]}
        active = ds.chan_active({"AAA": rows})
        assert {(s["kind"], s["signal_date"], s["price"]) for s in active} == full, cut
        assert all(s["signal_date"] in [b.session for b in rows[-3:]] for s in active)
        found += len(active)
    assert found >= 5


def test_active_chan_signals_are_complete_and_sorted(market):
    assert market.run() == 0
    doc = market.read("signals/chan-active.json")
    assert (doc["window"], doc["universe"], sum(doc["counts"].values())) == (3, 120, len(doc["signals"]))
    assert list(doc["counts"]) == ["1B", "2B", "3B", "1S", "2S", "3S"] and len(doc["signals"]) > 40      # 旧文件只留 40 个
    assert doc["signals"] == sorted(sorted(doc["signals"], key=lambda s: s["symbol"]), key=lambda s: s["signal_date"], reverse=True)
    assert all(s["symbol"].startswith("US:M") for s in doc["signals"])


def test_chan_stats_no_longer_publishes_active_signals(tmp_path, monkeypatch):
    monkeypatch.setattr(chan_stats, "OUT", tmp_path / "chan-stats.json")
    monkeypatch.setattr(chan_stats, "load_universe", lambda: {"AAA": {}, "BBB": {}})
    monkeypatch.setattr(chan_stats, "fetch_all", lambda tickers, now: ({"AAA": as_bars(daily()["bars"])}, ["BBB"]))
    assert chan_stats.run(0) == 0
    doc = json.loads((tmp_path / "chan-stats.json").read_text(encoding="utf-8"))
    assert "active" not in doc and doc["universe"] == 1 and sum(v["d5"]["n"] for v in doc["stats"].values()) > 0


# ---- 补算某一天 ----

def test_asof_replaces_only_that_day_in_existing_files(market, monkeypatch):
    day = "2026-12-23"
    assert market.run() == 0
    old = {"date": day, "generated_at": "x", "threshold": 60, "items": [{"symbol": "US:OLD", "name": "Old", "score": 80, "pick_price": 1.0}]}
    other = {**old, "date": "2026-12-22"}
    (market.feed / "screener" / f"{day}.json").write_text("{}")
    (market.feed / "screener" / "history.json").write_text(json.dumps([other, old]))
    (market.feed / "signals" / "rs-history.json").write_text(json.dumps([{"date": "2026-12-22", "rs": {"M000": 5}}, {"date": day, "rs": {"M000": 7}}]))
    before = market.files()
    # 之后做过 2:1 拆股的,清单里要写当天的实际价格
    monkeypatch.setattr(ds, "fetch_daily_closes", lambda s: ([], [{"date": "2026-12-28", "ratio": 2.0}] if s == "US:M119" else []))
    assert market.run(asof=day) == 0
    after = market.files()
    assert sorted(f for f in after if after[f] != before.get(f)) == ["screener/2026-12-23.json", "screener/history.json", "signals/rs-history.json"]
    close = {s: next(b["close"] for b in market.data[f"US:{s}"]["bars"] if b["session"] == day) for s in market.members}
    rows = {r["symbol"]: r["price"] for r in market.read(f"screener/{day}.json")["items"]}
    assert rows["M119"] == round(close["M119"] * 2, 2) and rows["M118"] == round(close["M118"], 2)
    history = market.read("screener/history.json")
    assert history[0] == other and history[1]["date"] == day
    assert {i["symbol"][3:]: i["pick_price"] for i in history[1]["items"]} == rows and set(history[1]["items"][0]) == set(old["items"][0])
    assert market.read("signals/rs-history.json")[0] == {"date": "2026-12-22", "rs": {"M000": 5}}
    assert len(market.read("signals/rs-history.json")[1]["rs"]) == 120

    market.run(asof="2026-12-21")                                   # 哪个文件里都没有这一天:不新建
    assert market.files() == after


@pytest.mark.parametrize("value,ok", [("", True), ("2026-12-23", True), ("2026-12-25", False), ("2099-01-05", False), ("12-23", False)])
def test_asof_accepts_only_closed_sessions(value, ok):
    if ok:
        assert ds.closed_session(value) == value
    else:
        with pytest.raises((ValueError, ds.argparse.ArgumentTypeError)):
            ds.closed_session(value)


# ---- 成分名单与 Issue ----

def test_nasdaq_100_members_carry_names_sectors_and_a_date():
    doc = json.loads((ROOT / "stock_core" / "jobs" / "ndx100.json").read_text(encoding="utf-8"))
    symbols = [m["symbol"] for m in doc["members"]]
    assert len(symbols) == len(set(symbols)) and 100 <= len(symbols) <= 105
    assert all(m["name"] and m["name"] != m["symbol"] and m["sector"] for m in doc["members"])
    assert nyse.is_session(doc["as_of"]) and len(doc["sources"]) >= 2
    assert {"SHOP", "GM", "WMT"} <= set(symbols) and not {"ZS", "CDW", "VRSK", "ANSS"} & set(symbols)


def issue_step():
    jobs = yaml.safe_load((ROOT / ".github" / "workflows" / "jobs.yml").read_text(encoding="utf-8"))["jobs"]
    return next(s for s in jobs["daily-screener"]["steps"] if "Issue" in s.get("name", ""))


def test_issue_title_and_closing_note_use_the_list_date(tmp_path):
    """休市日标题曾写成运行日期(#527 写 12-25,正文是 12-24)。"""
    (tmp_path / "feed" / "screener").mkdir(parents=True)
    (tmp_path / "feed" / "screener" / "latest.json").write_text(json.dumps({"date": "2026-12-24", "count": 42}))
    bin_dir, log = tmp_path / "bin", tmp_path / "gh.log"
    bin_dir.mkdir()
    (bin_dir / "gh").write_text(f"""#!/bin/bash
printf '%s\\n' "$*" >> '{log}'
case "$*" in *"--limit 300"*) echo 525;; "issue create"*) echo https://github.com/o/r/issues/527;; esac
""")
    (bin_dir / "sleep").write_text("#!/bin/sh\n")
    for tool in ("gh", "sleep"):
        (bin_dir / tool).chmod(0o755)
    (bin_dir / "python").symlink_to(sys.executable)
    script = re.sub(r"\$\{\{.*?\}\}", "owner", issue_step()["run"])       # GitHub 表达式由 Actions 先替换掉
    subprocess.run(["bash", "-e", "-c", script], cwd=tmp_path, check=True, capture_output=True,
                   env={**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}", "THRESH": "80"})
    calls = log.read_text(encoding="utf-8").splitlines()
    assert any(c.startswith("issue create") and "2026-12-24(42 只)" in c for c in calls)
    assert any(c.startswith("issue close 525") and "2026-12-24" in c for c in calls)
    assert not any(datetime.now(timezone.utc).strftime("%Y-%m-%d") in c for c in calls)


def test_issue_is_skipped_when_nothing_new_was_published_or_when_backfilling():
    assert issue_step()["if"] == "steps.publish.outputs.published == 'true' && inputs.asof == ''"


def test_sp500_list_is_retried_then_fails(monkeypatch):
    """成分表偶尔取不到就再试;一直取不到要让任务失败,不能只拿纳指 100 出名单。"""
    request = httpx.Request("GET", ds.SP500_CSV)
    busy = httpx.Response(503, request=request)
    replies = [busy, busy, httpx.Response(200, request=request, text="Symbol,Security,GICS Sector\nBRK.B,Berkshire,Financials\n")]
    monkeypatch.setattr(ds.time, "sleep", lambda _s: None)
    monkeypatch.setattr(ds.httpx, "get", lambda *a, **k: replies.pop(0))
    assert ds.load_universe()["BRK-B"]["indices"] == ["SP500"]
    replies += [busy] * 3
    with pytest.raises(httpx.HTTPStatusError):
        ds.load_universe()
    assert not replies


def test_force_also_replaces_the_day_already_recorded_in_history(market):
    assert market.run() == 0
    history = market.feed / "screener" / "history.json"
    history.write_text(json.dumps([{"date": "2026-12-29", "items": []}, {"date": LAST, "items": [{"symbol": "US:GONE"}]}]))
    assert market.run(force=True) == 0
    days = market.read("screener/history.json")
    assert days[0] == {"date": "2026-12-29", "items": []} and [d["date"] for d in days] == ["2026-12-29", LAST]
    assert [i["symbol"] for i in days[1]["items"]] == [f"US:{r['symbol']}" for r in market.read("screener/latest.json")["items"]]


def test_a_normal_night_leaves_history_to_the_digest(market):
    history = market.feed / "screener" / "history.json"
    (market.feed / "screener").mkdir(exist_ok=True)
    history.write_text(json.dumps([{"date": "2026-12-29", "items": []}]))
    before = history.read_bytes()
    assert market.run() == 0 and history.read_bytes() == before
