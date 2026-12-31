"""Hyperliquid 监控:跨所年化口径、拥挤判断、未平仓变化、永续与真实上市代码的对照。报价取自 2026-12-31 17:49 UTC 的接口返回。"""
import json

import pytest

from stock_core.feed import contracts
from stock_core.feed import lib as fl
from stock_core.jobs import hyperliquid_monitor as hm
from stock_core.jobs import preipo_history

DEFAULT = "0.0000125"


def coin(name, funding=DEFAULT, oi=1000, mark=100.0, volume=1e8, **extra):
    """主 DEX 的一个合约:(universe 里的一项, 对应的行情)。"""
    return ({"name": name, **extra},
            {"funding": funding, "openInterest": str(oi), "markPx": str(mark), "prevDayPx": str(mark), "dayNtlVlm": str(volume), "premium": "0"})


@pytest.fixture()
def api(monkeypatch):
    """用给定的返回代替接口。main、xyz 是 [(universe 项, 行情)],predicted 是跨所预测费率。"""
    def install(main=(), xyz=(), predicted=()):
        def post(body, timeout=20):
            if body["type"] == "predictedFundings":
                return list(predicted)
            rows = xyz if body.get("dex") == "xyz" else main
            meta = {"universe": [u for u, _ in rows]}
            return meta if body["type"] == "meta" else [meta, [c for _, c in rows]]
        monkeypatch.setattr(hm, "post", post)
    return install


def venue(name, rate, hours):
    return [name, {"fundingRate": rate, "fundingIntervalHours": hours}]


def test_cross_venue_funding_uses_each_contracts_interval(api):
    """TURBO 在 Binance 每 4 小时结算,按 8 小时算会少一半;BNT 已下架,HL 费率恒为 0,不能算成错位。"""
    api(main=[coin("BTC"), coin("TURBO"), coin("MINA"), coin("HYPE"), coin("BNT", isDelisted=True)], predicted=[
        ["BTC", [venue("BinPerp", "0.00007358", 8), venue("HlPerp", "0.0000125", 1)]],
        ["TURBO", [venue("BinPerp", "-0.00448483", 4), venue("HlPerp", "-0.0014554784", 1), ["BybitPerp", None]]],
        ["MINA", [venue("BinPerp", "-0.00693258", 8), venue("HlPerp", "-0.0007285561", 1)]],
        ["HYPE", [["BinPerp", None], venue("HlPerp", "-0.0000095613", 1)]],
        ["BNT", [venue("BinPerp", "-0.00147168", 8), venue("HlPerp", "0.0", 1)]],
        ["AI", [["BinPerp", {"fundingRate": "0.0"}], venue("HlPerp", "0.0", 1)]]])
    out = hm.venue_dislocations()
    assert out["top"] == [
        {"coin": "TURBO", "hl_apr": -12.75, "binance_apr": -9.8218, "spread_apr": -2.9282},
        {"coin": "MINA", "hl_apr": -6.3822, "binance_apr": -7.5912, "spread_apr": 1.209}]
    assert (out["n_compared"], out["n_dislocated"]) == (3, 2)          # 两边都有报价且在交易的:BTC、TURBO、MINA


@pytest.mark.parametrize("rates,flag", [
    ([DEFAULT] * 9 + ["-0.00001"], False),            # 费率为正的占九成,但都只是默认值,没有人付费做多
    (["0.00002"] * 9 + [DEFAULT], True),              # 多头拥挤
    (["-0.00001"] * 9 + [DEFAULT], True),             # 空头拥挤
    (["0.00002"] * 5 + ["-0.00001"] * 5, False),
])
def test_crowding_counts_only_who_pays(api, rates, flag):
    api(main=[coin(f"C{i}", funding=r) for i, r in enumerate(rates)])
    assert hm.crypto_positioning(None)["crowding_flag"] is flag


def test_delisted_coins_are_not_counted(api):
    api(main=[coin("BTC"), coin("OLD", isDelisted=True, volume=0)])
    assert hm.crypto_positioning(None)["n_perps"] == 1


def test_open_interest_change_compares_the_same_coins(api):
    """每次按成交额重新选币:OLD 掉出、NEW 进来都不是增减仓。"""
    api(main=[coin("BTC", oi=1100), coin("ETH", oi=550), coin("NEW", oi=5000), coin("OLD", oi=300, volume=1e6)])
    now = hm.crypto_positioning({"crypto": {"at": "2026-12-31T12:15:34Z", "oi_by_coin": {"BTC": 100000, "ETH": 50000, "OLD": 90000}}})
    assert now["oi_change_since_last"] == 0.1 and now["oi_change_since"] == "2026-12-31T12:15:34Z" and not now["crowding_flag"]
    assert now["total_oi_usd"] == 665000 and now["oi_by_coin"] == {"BTC": 110000, "ETH": 55000, "NEW": 500000}
    # 旧格式的快照没有逐币金额:没法比较,不拿合计凑数
    old = hm.crypto_positioning({"crypto": {"total_oi_usd": 6613862114}})
    assert old["oi_change_since_last"] is None and old["oi_change_since"] is None


def test_perps_map_to_real_listings_only(api):
    names = ["SPCX", "DRAM", "SMSN", "SKHX", "RAMP", "EUR", "OPENAI", "XYZ100", "SP500", "CL"]
    api(xyz=[coin(f"xyz:{n}", volume=1e9 - i) for i, n in enumerate(names)] + [coin("xyz:GONE", isDelisted=True)])
    out = hm.equity_perps()
    assert [(x["symbol"], x.get("listing")) for x in out["stocks"]] == [
        ("SPCX", "US:SPCX"), ("DRAM", "US:DRAM"), ("SMSN", "KR:005930"), ("SKHX", "KR:000660"), ("RAMP", None)]   # US:RAMP 是另一家公司
    assert [x["symbol"] for x in out["indices"]] == ["XYZ100", "SP500"]
    assert [(x["symbol"], x.get("unit")) for x in out["private"]] == [("OPENAI", "usd_bn")]
    assert "unit" not in out["stocks"][0] and out["n_assets"] == len(names)


def test_listing_table_is_well_formed():
    kinds = hm.INDEX_NAMES | hm.COMMODITY_NAMES | hm.FX_NAMES | hm.PRIVATE_NAMES
    assert not kinds & hm.LISTINGS.keys()
    assert all(v.split(":")[0] in {"US", "KR", "HK", "JP", "CN"} and v.split(":")[1] for v in hm.LISTINGS.values())
    assert len(set(hm.LISTINGS.values())) == len(hm.LISTINGS)


def test_a_failed_block_keeps_the_time_it_was_fetched(api, monkeypatch, tmp_path):
    """某一块取不到时沿用上次的内容,它自己的 at 不能跟着外层时间刷新;整份文件符合 schema。"""
    path = tmp_path / "crypto" / "state.json"
    monkeypatch.setattr(hm, "STATE_PATH", str(path))
    times = iter(["2026-12-31T12:15:34Z", "2026-12-31T14:14:02Z"])
    monkeypatch.setattr(fl, "now_iso", lambda: next(times))
    api(main=[coin("BTC"), coin("ETH")], xyz=[coin("xyz:SOXL"), coin("xyz:OPENAI")])
    fl.save_json(str(path), hm.build_state())
    monkeypatch.setattr(hm, "equity_perps", lambda: 1 / 0)
    state = hm.build_state()
    assert (state["updated_at"], state["crypto"]["at"], state["equity_perps"]["at"]) == (
        "2026-12-31T14:14:02Z", "2026-12-31T14:14:02Z", "2026-12-31T12:15:34Z")
    assert state["crypto"]["oi_change_since"] == "2026-12-31T12:15:34Z" and "ZeroDivisionError" in state["errors"][0]
    path.write_text(json.dumps(state), encoding="utf-8")
    assert next(r for r in contracts.check_feed(str(tmp_path)) if r["family"] == "crypto-state") == {"family": "crypto-state", "checked": 1, "failed": []}


def test_history_skips_marks_carried_over_from_a_failed_fetch(monkeypatch, tmp_path):
    monkeypatch.setattr(preipo_history, "STATE", tmp_path / "state.json")
    monkeypatch.setattr(preipo_history, "OUT", tmp_path / "preipo-history.json")
    perps = {"at": "2026-12-31T12:15:34Z", "private": [{"symbol": "OPENAI", "mark": 1485.1, "unit": "usd_bn"}]}
    for updated_at in ("2026-12-31T12:15:34Z", "2026-12-31T14:14:02Z"):      # 第二次没取到,沿用上一次的价格
        (tmp_path / "state.json").write_text(json.dumps({"updated_at": updated_at, "equity_perps": perps}), encoding="utf-8")
        assert preipo_history.main() == 0
    assert json.loads((tmp_path / "preipo-history.json").read_text()) == [{"at": "2026-12-31T12:15:34Z", "marks": {"OPENAI": 1485.1}}]
