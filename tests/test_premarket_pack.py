"""盘前要素包的永续异动:有美股正股的按标记价相对正股上一收盘,其余按 24 小时涨跌。报价取自当天的 crypto/state.json 与 Yahoo 日线。"""
import json
from datetime import datetime, timedelta, timezone

import pytest

from stock_core import yahoo
from stock_core.feed import contracts
from stock_core.jobs import premarket_pack as pack

AT = "2026-12-29T12:11:52Z"
NOW = datetime(2026, 12, 29, 12, 40, tzinfo=timezone.utc)
CLOSES = {"US:SOXL": 39.64, "US:MU": 746.26, "US:KORU": 6.34, "US:NVDA": 141.85}


def perp(symbol, mark, chg24h, listing=None, kind="stock", **extra):
    return {"symbol": symbol, "kind": kind, "mark": mark, "chg24h": chg24h, "funding_apr": 0.0548, **({"listing": listing} if listing else {}), **extra}


SOXL = perp("SOXL", 38.023, 0.0677, "US:SOXL")


def state(*stocks, at=AT, **groups):
    return {"updated_at": "2026-12-29T12:11:52Z", "equity_perps": {"at": at, "stocks": list(stocks), **groups}}


@pytest.fixture(autouse=True)
def bars(monkeypatch):
    """每只正股 12-28 的收盘;测试可以改 session 或让它取不到。"""
    table = {s: [{"session": "2026-12-28", "close": c}] for s, c in CLOSES.items()}
    monkeypatch.setattr(yahoo, "fetch_daily", lambda symbol, range_: {"bars": table[symbol], "missing": [], "meta": {}})
    return table


def test_gap_is_measured_from_the_stocks_last_close():
    """SOXL 24 小时 +6.77%,但那是上一个正式盘里涨的;收盘后其实跌了 4.08%。MU、KORU 收盘后几乎没动,不入选。"""
    movers, stale = pack.perp_movers(state(SOXL, perp("MU", 740.17, 0.0139, "US:MU"), perp("KORU", 6.2266, 0.0576, "US:KORU")), NOW)
    assert movers == [{"symbol": "SOXL", "kind": "stock", "mark": 38.023, "chg24h": 6.77, "funding_apr": 0.0548,
                       "listing": "US:SOXL", "prev_close": 39.64, "prev_session": "2026-12-28", "gap_pct": -4.08}]
    assert stale is None


def test_perps_without_a_us_stock_use_the_24h_change():
    """指数、未上市公司没有正股;SK海力士的正股以韩元计价,不能与美元标记价相除。这些都不带跳空的四个字段。"""
    movers, _ = pack.perp_movers(state(
        perp("SKHX", 860.36, 0.0388, "KR:000660"), perp("SMSN", 133.94, -0.041, "KR:005930"),
        indices=[perp("XYZ100", 25100.0, 0.012, kind="index")], private=[perp("OPENAI", 1485.1, 0.0512, kind="private", unit="usd_bn")]), NOW)
    assert movers == [
        {"symbol": "OPENAI", "kind": "private", "mark": 1485.1, "chg24h": 5.12, "funding_apr": 0.0548, "unit": "usd_bn"},
        {"symbol": "SMSN", "kind": "stock", "mark": 133.94, "chg24h": -4.1, "funding_apr": 0.0548}]


@pytest.mark.parametrize("rows", [[{"session": "2026-12-24", "close": 40.1}], []])
def test_without_the_right_close_it_is_not_called_a_gap(bars, capsys, rows):
    """正股收盘取不到,或最后一根不是标记价之前的那次收盘:按没有正股处理并打印原因。"""
    bars["US:SOXL"] = rows
    movers, _ = pack.perp_movers(state(SOXL), NOW)
    assert movers == [{"symbol": "SOXL", "kind": "stock", "mark": 38.023, "chg24h": 6.77, "funding_apr": 0.0548}]
    assert "US:SOXL" in capsys.readouterr().err


def test_split_day_is_left_out(capsys):
    """永续已按拆股后报价,Yahoo 的上一收盘还没复权:差出几倍,不是跳空。"""
    assert pack.perp_movers(state(perp("NVDA", 14.122, 0.02, "US:NVDA")), NOW)[0] == []
    assert "US:NVDA" in capsys.readouterr().err


def test_stale_marks_carry_their_time():
    assert pack.perp_movers(state(SOXL), NOW + timedelta(hours=2, minutes=20))[1] is None
    assert pack.perp_movers(state(SOXL), NOW + timedelta(hours=2, minutes=40))[1] == AT
    assert pack.perp_movers({}, NOW) == ([], None)


def test_output_matches_the_schema(monkeypatch, tmp_path):
    (tmp_path / "feed" / "crypto").mkdir(parents=True)
    old = state(SOXL, private=[perp("OPENAI", 1485.1, 0.0512, kind="private", unit="usd_bn")])
    (tmp_path / "feed" / "crypto" / "state.json").write_text(json.dumps(old), encoding="utf-8")
    monkeypatch.setattr(pack, "ROOT", tmp_path)
    monkeypatch.setattr(pack, "OUT", tmp_path / "feed" / "intraday" / "overnight.json")
    monkeypatch.setattr(pack, "block", lambda codes: {"ES=F": {"name": "标普期货", "price": 6000.0, "pct": 0.1, "session": "2026-12-29"}})
    monkeypatch.setattr(pack, "binance", lambda sym: None)
    assert pack.main() == 0
    doc = json.loads(pack.OUT.read_text(encoding="utf-8"))
    assert [x["symbol"] for x in doc["perp_movers"]] == ["OPENAI", "SOXL"] and doc["perp_at"] == AT      # 今天早已不是 12-29
    assert next(r for r in contracts.check_feed(str(tmp_path / "feed")) if r["family"] == "overnight")["failed"] == []
