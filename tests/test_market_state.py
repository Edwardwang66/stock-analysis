"""收盘后的市场状态:计算、行情不全时不发布、发布后的索引与审计。"""
import csv
import io
import json
import os
import pathlib
from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from stock_core.feed import audit, contracts
from stock_core.feed import lib as fl
from stock_core.jobs import market_state as ms
from stock_core.research import data as datamod

LAST_DAY = datetime(2026, 12, 29, 14, 30, tzinfo=timezone.utc)


@pytest.fixture()
def bars(tmp_path, monkeypatch):
    """把日线写进临时缓存;传入的是逐日对数收益,missing_last 表示缺最后一根。"""
    monkeypatch.setattr(datamod, "CACHE", str(tmp_path / "cache"))
    os.makedirs(tmp_path / "cache")

    def write(ticker, returns, missing_last=False):
        prices = 100 * np.exp(np.cumsum(returns))
        with open(tmp_path / "cache" / f"{ticker}.csv", "w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["ts", "open", "high", "low", "close", "adjclose", "volume"])
            for i, p in enumerate(prices[:-1] if missing_last else prices):
                ts = int((LAST_DAY - timedelta(days=len(prices) - 1 - i)).timestamp())
                w.writerow([ts, p, p, p, p, p, 1000])
        return len(prices)
    return write


@pytest.fixture()
def feed(tmp_path, monkeypatch):
    root = tmp_path / "feed"
    monkeypatch.setattr(fl, "FEED", str(root))
    monkeypatch.delenv("FEED_PUBLICATION_MANIFEST", raising=False)
    monkeypatch.delenv("FEED_HMAC_SECRET", raising=False)
    return root


def noise(seed, n=300, scale=0.001):
    return np.random.default_rng(seed).normal(0, scale, n)


def read(root, rel):
    return json.loads((root / rel).read_text(encoding="utf-8"))


def test_regime_and_breadth(bars):
    bars("SPY", 0.001 + noise(0))                       # 稳步上涨、波动很低
    tickers = [f"T{i}" for i in range(8)]
    for i, t in enumerate(tickers):
        bars(t, (0.002 if i < 6 else -0.002) + noise(i + 1))
    out = ms.market_state(ms.aligned_closes(tickers))
    assert out["regime"] == "risk_on" and out["spy_above_200dma"] is True
    assert out["breadth_pct_above_50dma"] == 0.75
    assert abs(out["crowding_proxy"]) < 0.2 and out["crowding_alert"] is False     # 各走各的,不拥挤

    bars("SPY", -0.001 + noise(0))
    assert ms.market_state(ms.aligned_closes(tickers))["regime"] == "risk_off"
    bars("SPY", 0.004 + noise(0, scale=0.015))          # 站上均线但年化波动约 24%
    assert ms.market_state(ms.aligned_closes(tickers))["regime"] == "neutral"


def test_crowding_alert_only_when_stocks_move_together(bars):
    bars("SPY", 0.001 + noise(0))
    common = noise(99, scale=0.01)
    tickers = [f"T{i}" for i in range(8)]
    for i, t in enumerate(tickers):
        bars(t, common + noise(i + 1))
    out = ms.market_state(ms.aligned_closes(tickers))
    assert out["crowding_proxy"] > 0.9 and out["crowding_alert"] is True
    now = datetime(2026, 12, 29, 22, 35, tzinfo=timezone.utc)
    alerts = ms.build_report(out, "2026-12-29", now, 8)["alerts"]
    assert [a["code"] for a in alerts] == ["crowding"] and "0.55" in alerts[0]["message"]
    assert ms.build_report({**out, "crowding_alert": False}, "2026-12-29", now, 8)["alerts"] == []


def test_stocks_missing_a_day_are_left_out_instead_of_shifted(bars):
    """按位置取最近 60 个收益时,缺一根的股票会整体错开一天,同涨同跌的样本也会算成不拥挤。"""
    bars("SPY", 0.001 + noise(0))
    common = noise(99, scale=0.01)
    tickers = [f"T{i}" for i in range(10)]
    for i, t in enumerate(tickers):
        bars(t, common + noise(i + 1), missing_last=i < 4)
    closes = ms.aligned_closes(tickers)
    assert list(closes) == tickers[4:]
    assert ms.market_state(closes)["crowding_proxy"] > 0.9

    bars("SPY", 0.001 + noise(0), missing_last=True)     # SPY 自己缺最后一根:都算到它有的那一天
    assert list(ms.aligned_closes(tickers)) == tickers
    assert ms.market_state(ms.aligned_closes(tickers))["crowding_proxy"] > 0.9


def fake_download(monkeypatch, bars, missing=(), missing_last=()):
    def fetch(tickers, **_):
        return {t: 0 if t in missing else bars(t, 0.001 + noise(i), t in missing_last) for i, t in enumerate(tickers)}
    monkeypatch.setattr(datamod, "fetch_universe", fetch)


@pytest.mark.parametrize("gaps", [{"missing": ["SPY"]}, {"missing": ms.LARGE_CAPS[:24]}, {"missing_last": ms.LARGE_CAPS[:24]}])
def test_incomplete_prices_are_not_published(bars, feed, monkeypatch, gaps):
    fake_download(monkeypatch, bars, **gaps)
    assert ms.main() == 1
    assert not feed.exists()


def test_published_report_feeds_index_state_and_audit(bars, feed, monkeypatch):
    fake_download(monkeypatch, bars, ms.LARGE_CAPS[:3], ms.LARGE_CAPS[3:5])      # 缺几只仍然发布
    assert ms.main() == 0
    state = read(feed, "market/state.json")
    assert state["asof_data"] == "2026-12-29" and state["regime"] == "risk_on"
    report = read(feed, f"reports/{state['source_report']}.json")
    assert fl.validate_report(report) == (True, [])
    assert not {"engine", "book"} & set(report)
    assert "样本 110/115 只" in report["notes"]               # 缺了多少写在报告里

    # 之后又来了一份不带市场状态的报告:看板上的「最新数据日期」仍取自市场状态那份
    later = (datetime.now(timezone.utc) + timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
    fl.save_json(fl.report_path("hl-monitor-later"), {
        "schema_version": "1.0", "id": "hl-monitor-later", "kind": "routine", "produced_at": later,
        "asof_data": later[:10], "producer": {"name": "hyperliquid-monitor"}})
    index = fl.rebuild_index()
    assert index["reports"][0]["id"] == "hl-monitor-later"
    assert index["latest"]["report"] == f"reports/{state['source_report']}.json"
    assert index["freshness"]["market_data_asof"] == "2026-12-29"
    results = {r["family"]: r for r in contracts.check_feed(str(feed))}
    assert not results["index"]["failed"] and not results["market-state"]["failed"]

    monkeypatch.setattr(audit, "issues", [])
    audit.check_report_coherence()
    assert audit.issues == []


def test_the_same_close_is_published_once(bars, feed, monkeypatch, capsys):
    """美股休市日任务照常触发,行情还是前一个交易日的:不再发布一份一样的报告。"""
    fake_download(monkeypatch, bars)
    assert ms.main(datetime(2026, 12, 29, 22, 35, tzinfo=timezone.utc)) == 0
    before = {p: p.read_bytes() for p in feed.rglob("*") if p.is_file()}
    monkeypatch.setattr(ms.nyse, "last_closed", lambda now: "2026-12-29")
    assert ms.main(datetime(2026, 12, 30, 22, 35, tzinfo=timezone.utc)) == 0 and "已经发布过" in capsys.readouterr().out
    assert {p: p.read_bytes() for p in feed.rglob("*") if p.is_file()} == before

    monkeypatch.setenv("MARKET_STATE_FORCE", "true")
    assert ms.main(datetime(2026, 12, 30, 22, 36, tzinfo=timezone.utc)) == 0
    assert read(feed, "index.json")["stats"]["total_reports"] == 2


def test_prices_that_lag_behind_a_finished_session_fail_the_job(bars, feed, monkeypatch):
    fake_download(monkeypatch, bars)
    assert ms.main(datetime(2026, 12, 29, 22, 35, tzinfo=timezone.utc)) == 0
    assert ms.main(datetime(2026, 12, 30, 22, 35, tzinfo=timezone.utc)) == 1          # 12-30 已收盘,行情却停在 12-29
    assert read(feed, "market/state.json")["updated_at"].startswith("2026-12-29")


def test_external_market_state_does_not_replace_our_own(bars, feed, monkeypatch):
    """外部投递可以带残缺的 market_state 和自报的日期:存进 reports/,但看板的当前状态不变。"""
    fake_download(monkeypatch, bars)
    assert ms.main() == 0
    state = read(feed, "market/state.json")
    later = (datetime.now(timezone.utc) + timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
    assert fl.publish_report({
        "schema_version": "1.0", "id": "openclaw-crowding", "kind": "openclaw", "produced_at": later,
        "asof_data": later[:10], "producer": {"name": "openclaw-agent"}, "market_state": {"crowding_proxy": 0.9}})["ok"]
    index = read(feed, "index.json")
    assert index["reports"][0]["id"] == "openclaw-crowding"
    assert index["latest"]["report"] == f"reports/{state['source_report']}.json"
    assert index["freshness"]["market_data_asof"] == "2026-12-29"
    assert read(feed, "market/state.json") == state


def test_audit_flags_future_dates_and_missing_source_reports(bars, feed, monkeypatch):
    fake_download(monkeypatch, bars)
    assert ms.main() == 0
    state = read(feed, "market/state.json")
    path = fl.report_path(state["source_report"])
    fl.save_json(path, {**fl.load_json(path), "produced_at": "2026-12-28T22:35:00Z"})    # 数据日期晚于生成时间
    fl.rebuild_index()
    fl.save_json(str(feed / "market" / "state.json"), {**state, "source_report": "routine-gone"})
    monkeypatch.setattr(audit, "issues", [])
    audit.check_report_coherence()
    found = {(i["level"], i["code"]) for i in audit.issues}
    assert {("critical", "future-asof"), ("critical", "dangling-ref")} <= found


def test_old_reports_with_a_book_still_validate_but_no_longer_write_signals(feed):
    """统计套利引擎停用前的报告带 engine 和 book:仍是合法报告,但不再派生持仓簿。"""
    report = {
        "schema_version": "1.0", "id": "routine-2026-12-29T2235Z", "kind": "routine",
        "produced_at": "2026-12-29T22:35:00Z", "asof_data": "2026-12-28", "producer": {"name": "github-actions-routine"},
        "engine": {"name": "stream_b", "verdict": "未过"}, "book": {"asof": "2026-12-28", "positions": []},
        "market_state": {"regime": "neutral"},
        "contribution": {"type": "signal_refresh", "summary": "…", "net_sharpe_delta": 0.01}}
    assert fl.publish_report(report)["ok"]
    assert (feed / "market" / "state.json").exists() and not (feed / "signals").exists()
    index = read(feed, "index.json")
    assert set(index["latest"]) == {"report", "market", "factory"}
    assert "signals_book" not in index["freshness"]["sources"]
    assert {r["family"]: r for r in contracts.check_feed(str(feed))}["index"]["failed"] == []


def test_daily_prices_keep_the_last_session_when_its_close_is_missing(monkeypatch, tmp_path):
    """收盘后几小时内当天那根常常没有收盘价。整根丢掉就退回前一天:2026-12-28 晚上因此把 12-24 的行情当成当天发布。"""
    cases = json.loads((pathlib.Path(__file__).parent / "fixtures" / "parity" / "yahoo-bars.json").read_text(encoding="utf-8"))
    case = next(c for c in cases if c["name"].startswith("收盘后当天那根没有收盘价"))
    full, last = case["chart"], case["expected"][-1]
    monkeypatch.setattr(datamod, "CACHE", str(tmp_path))
    served = {}
    monkeypatch.setattr(datamod.urllib.request, "urlopen", lambda req, timeout: io.BytesIO(json.dumps(
        {"chart": {"result": [served["tail" if "range=5d" in req.full_url else "full"]]}}).encode()))

    served.update(full=full, tail=full)
    assert datamod.fetch_one("X") == len(case["expected"])
    assert (datamod.load("X")["ts"][-1], datamod.load("X")["close"][-1]) == (last["time"], last["close"])

    # 长区间缺最后一天,用 5 天区间的尾部补;两次应答里同一天的时间戳不同,不能算成两天
    def cut(chart, rows, shift=0):
        quote = {k: [v[i] for i in rows] for k, v in chart["indicators"]["quote"][0].items()}
        return {**chart, "timestamp": [chart["timestamp"][i] + shift for i in rows], "indicators": {"quote": [quote]}}
    older = {**full, "meta": {**full["meta"], "regularMarketTime": full["timestamp"][-2] + 3600}}
    served.update(full=cut(older, range(len(full["timestamp"]) - 1)), tail=cut(full, range(len(full["timestamp"])), shift=60))
    datamod.fetch_one("X", force=True)
    days = [datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d") for t in datamod.load("X")["ts"]]
    assert days == [b["session"] for b in case["expected"]]
