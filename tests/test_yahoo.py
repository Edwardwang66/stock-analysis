"""Yahoo 报价:涨跌基准必须是上一交易日收盘。样例与前端共用(frontend/scripts/tests/lib/yahoo-quote.test.mjs)。"""
import json
import pathlib

import pytest

from stock_core import yahoo
from stock_core.jobs import market_snapshot

CASES = json.loads((pathlib.Path(__file__).parent / "fixtures" / "parity" / "yahoo-quotes.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_quote_uses_the_previous_session_close(case):
    quote, expected = yahoo.parse_quote(case["chart"]), case["expected"]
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
