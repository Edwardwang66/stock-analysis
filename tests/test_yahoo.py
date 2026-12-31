"""Yahoo 报价与日线。报价的涨跌基准必须是上一交易日收盘。样例与前端共用(frontend/scripts/tests/lib/yahoo-quote.test.mjs)。"""
import json
import pathlib
from datetime import datetime, timezone

import pytest

from stock_core import yahoo
from stock_core.jobs import market_snapshot

PARITY = pathlib.Path(__file__).parent / "fixtures" / "parity"
CASES = json.loads((PARITY / "yahoo-quotes.json").read_text(encoding="utf-8"))
BAR_CASES = json.loads((PARITY / "yahoo-bars.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_quote_uses_the_previous_session_close(case, monkeypatch):
    """样例里的 day 是 1 天窗口的应答(null 表示请求失败);没有这一项的样例不许请求第二次。"""
    asked = []

    def fetch_chart(code, range_="1mo", timeout=15):
        asked.append(range_)
        if range_ == "1mo":
            return case["chart"]
        if not case["day"]:
            raise OSError("timeout")
        return case["day"]
    monkeypatch.setattr(yahoo, "fetch_chart", fetch_chart)
    quote, expected = yahoo.fetch_quote("X"), case["expected"]
    assert asked == (["1mo", "1d"] if "day" in case else ["1mo"])
    if expected is None:
        assert quote is None
        return
    assert {k: quote[k] for k in ("price", "prev_close", "session")} == {k: expected[k] for k in ("price", "prev_close", "session")}
    assert quote["pct"] == (None if expected["pct"] is None else pytest.approx(expected["pct"], abs=1e-9))


@pytest.mark.parametrize("symbol,code", [("US:BRK-B", "BRK-B"), ("IDX:^GSPC", "^GSPC"), ("HK:700", "0700.HK"), ("CN:600519", "600519.SS"),
                                         ("CN:300750", "300750.SZ"), ("JP:7203", "7203.T"), ("KR:005930", "005930.KS"), ("DE:SAP", "SAP.DE"), ("GB:AZN", "AZN.L")])
def test_chart_code(symbol, code):
    assert yahoo.chart_code(symbol) == code


def test_snapshot_rebases_history_rows_on_daily_bars():
    """历史行的涨跌幅按当时所属的交易日重算:收盘后、盘中抓取的行,以及休市日的重复行。"""
    day, first = 86400, 1798468200          # 2026-12-28 14:30 UTC,三个连续交易日的开盘时刻
    chart = {"timestamp": [first, first + day, first + 2 * day], "indicators": {"quote": [{"close": [100.0, 110.0, 99.0]}]}}
    row = lambda at, close, pct: {"at": at, "indices": {"^X": {"close": close, "change_pct": pct}}}  # noqa: E731
    rows = [row("2026-12-28T22:46:00+00:00", 100.0, 9.0),    # 之前没有日线,无从重算,保持原样
            row("2026-12-29T22:46:00+00:00", 110.0, 5.0),    # 收盘后
            row("2026-12-30T07:33:00+00:00", 110.0, 7.0),    # 次日开盘前,仍属于 12-29
            row("2026-12-30T17:00:00+00:00", 104.5, 7.0),    # 盘中
            row("2027-01-01T22:46:00+00:00", 99.0, 0.0),     # 休市日,重复 12-30 的收盘
            {"at": "2026-12-30T22:46:00+00:00", "indices": {"^X": {"close": None, "change_pct": None}}}]
    market_snapshot.rebase_changes(rows, "^X", chart)
    assert [r["indices"]["^X"]["change_pct"] for r in rows] == [9.0, 10.0, 10.0, -5.0, -10.0, None]


# ---- 日线:整根对齐、只含已收盘交易日 ----
OPEN = 1798468200          # 2026-12-28 14:30 UTC(美东开盘)
DAY, HOUR = 86400, 3600
FIELDS = ("open", "high", "low", "close", "volume")


def daily_chart(rows, at, *, price=103.0, high=104.0, low=99.0, regular=None):
    """rows 是 [(时间戳, 开, 高, 低, 收, 量)];at 是 regularMarketTime。"""
    return {
        "timestamp": [r[0] for r in rows],
        "indicators": {"quote": [{k: [r[i + 1] for r in rows] for i, k in enumerate(FIELDS)}]},
        "meta": {"instrumentType": "EQUITY", "gmtoffset": -18000, "regularMarketTime": at, "regularMarketPrice": price,
                 "regularMarketDayHigh": high, "regularMarketDayLow": low, "regularMarketVolume": 900,
                 "currentTradingPeriod": {"regular": {"start": regular or OPEN + 3 * DAY, "end": (regular or OPEN + 3 * DAY) + int(6.5 * HOUR)}}},
    }


def bar(i, close, high=None, low=None):
    return (OPEN + i * DAY, close, high or close + 1, low or close - 1, close, 500)


def at_utc(ts):
    return datetime.fromtimestamp(ts, timezone.utc)


CLOSE_30 = OPEN + 2 * DAY + int(6.5 * HOUR)        # 2026-12-30 21:00 UTC


@pytest.mark.parametrize("case", BAR_CASES, ids=lambda c: c["name"])
def test_daily_bars_match_the_shared_cases(case):
    """样例与前端共用(frontend/scripts/tests/lib/yahoo-bars.test.mjs)。"""
    assert yahoo.daily_bars(case["chart"], at_utc(case["now"])) == case["expected"]


def test_daily_bars_fill_an_empty_close_from_the_session_quote():
    """收盘后几小时内当天那根的收盘价是空值;逐列去空值会让收盘价整体错开一天。"""
    rows = [bar(0, 100.0), bar(1, 101.0), (OPEN + 2 * DAY, 101.5, 104.0, 99.0, None, None)]
    bars = yahoo.daily_bars(daily_chart(rows, CLOSE_30), at_utc(CLOSE_30 + 4 * HOUR))
    assert [(b["session"], b["high"], b["low"], b["close"]) for b in bars] == [
        ("2026-12-28", 101.0, 99.0, 100.0), ("2026-12-29", 102.0, 100.0, 101.0), ("2026-12-30", 104.0, 99.0, 103.0)]
    assert bars[-1]["volume"] == 900


def test_daily_bars_add_the_latest_session_when_its_row_is_absent():
    bars = yahoo.daily_bars(daily_chart([bar(0, 100.0), bar(1, 101.0)], CLOSE_30), at_utc(CLOSE_30 + HOUR))
    assert bars[-1] == {"session": "2026-12-30", "time": CLOSE_30, "open": None, "high": 104.0, "low": 99.0, "close": 103.0, "volume": 900}


def test_daily_bars_drop_the_session_still_trading():
    chart = daily_chart([bar(0, 100.0), bar(1, 101.0), bar(2, 103.0)], OPEN + 2 * DAY + 2 * HOUR, regular=OPEN + 2 * DAY)
    assert yahoo.daily_bars(chart, at_utc(OPEN + 2 * DAY + 2 * HOUR))[-1]["session"] == "2026-12-29"
    assert yahoo.daily_bars(chart, at_utc(CLOSE_30))[-1]["session"] == "2026-12-30"


def test_daily_bars_drop_incomplete_rows_whole():
    rows = [bar(0, 100.0), (OPEN + DAY, 100.0, 102.0, None, 101.0, 1), bar(2, 103.0)]
    assert [b["session"] for b in yahoo.daily_bars(daily_chart(rows, CLOSE_30), at_utc(CLOSE_30))] == ["2026-12-28", "2026-12-30"]


def test_daily_bars_without_a_price_are_empty():
    assert yahoo.daily_bars(daily_chart([], CLOSE_30, price=None), at_utc(CLOSE_30)) == []
    assert yahoo.daily_bars({"meta": {}}, at_utc(CLOSE_30)) == []


def fake_charts(monkeypatch, daily, hourly=None, previous_close=None):
    calls = []

    def fetch(code, range_="1mo", timeout=15, interval="1d"):
        calls.append((range_, interval))
        if interval == "1h":
            if hourly is None:
                raise OSError("取不到")
            return daily_chart(hourly, CLOSE_30)
        return {"meta": {**daily["meta"], "chartPreviousClose": previous_close}} if range_ == "1d" else daily
    monkeypatch.setattr(yahoo, "fetch_chart", fetch)
    return calls


HOLE = [bar(-3, 98.0), bar(0, 100.0), (OPEN + DAY, None, None, None, None, None), bar(2, 103.0)]   # 缺 12-29


def test_fetch_daily_rebuilds_a_missing_session(monkeypatch):
    hourly = [(OPEN + DAY, 100.5, 101.0, 100.2, 100.9, 10), (OPEN + DAY + HOUR, 100.9, 102.5, 100.7, 101.9, 20), (OPEN + 2 * DAY, 101, 104, 99, 103, 5)]
    fake_charts(monkeypatch, daily_chart(HOLE, CLOSE_30), hourly, previous_close=102.0)
    result = yahoo.fetch_daily("US:A", now=at_utc(CLOSE_30 + HOUR))
    assert result["missing"] == []
    assert [b["session"] for b in result["bars"]][-3:] == ["2026-12-28", "2026-12-29", "2026-12-30"]
    rebuilt = result["bars"][-2]
    assert (rebuilt["open"], rebuilt["high"], rebuilt["low"], rebuilt["close"], rebuilt["volume"]) == (100.5, 102.5, 100.2, 102.0, 30)


def test_fetch_daily_reports_what_it_cannot_rebuild(monkeypatch):
    fake_charts(monkeypatch, daily_chart(HOLE, CLOSE_30))
    assert yahoo.fetch_daily("US:A", now=at_utc(CLOSE_30 + HOUR))["missing"] == ["2026-12-29"]


def test_fetch_daily_leaves_halted_and_foreign_symbols_alone(monkeypatch):
    halted = daily_chart([bar(-10, 98.0)], OPEN - 10 * DAY)
    calls = fake_charts(monkeypatch, halted)
    assert yahoo.fetch_daily("US:A", now=at_utc(CLOSE_30 + HOUR))["missing"] == []
    fake_charts(monkeypatch, daily_chart(HOLE, CLOSE_30))
    assert yahoo.fetch_daily("KR:005930", now=at_utc(CLOSE_30 + HOUR))["missing"] == []
    assert calls == [("1y", "1d")]
