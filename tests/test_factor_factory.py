"""因子工厂:与现有因子共线的候选要剔除,它们的 t 值只是舍入误差。"""
import json
import sys

import numpy as np
import pytest

from stock_core.feed import lib as fl
from stock_core.research import factor_factory as ff

COLLINEAR = ["z(r21)", "z(vol63)", "z(hi52)", "-z(r21)", "-z(vol63)", "-z(hi52)", "z(r21) - z(vol63)", "z(r21) - z(hi52)",
             "z(vol63) - z(r21)", "z(hi52) - z(r21)", "z(hi52) - z(vol63)"]


@pytest.fixture(autouse=True)
def feed(tmp_path, monkeypatch):
    monkeypatch.setattr(fl, "FEED", str(tmp_path / "feed"))
    monkeypatch.delenv("FEED_PUBLICATION_MANIFEST", raising=False)
    monkeypatch.delenv("FEED_HMAC_SECRET", raising=False)
    return tmp_path / "feed"


@pytest.fixture()
def panel():
    """60 只股票、8 个训练期加 2 个留出期。与真实面板一样,r21、vol63 就是基因子,hi52 只在一半的期与基因子相同。"""
    rng = np.random.default_rng(7)
    cross = []
    for period in range(10):
        t = {k: rng.normal(size=60) for k in ff.TERMINALS}
        base = {"mom_12_1": rng.normal(size=60), "reversal": -t["r21"], "lowvol": -t["vol63"],
                "hi52": t["hi52"] + (rng.normal(scale=0.01, size=60) if period % 2 else 0)}
        cross.append({"t": t, "b": base, "fwd": rng.normal(size=60), "tks": [str(i) for i in range(60)]})
    return [1700000000 + i * 1000 for i in range(8)] + [1736000000, 1736001000], cross


def test_candidates_that_repeat_a_base_factor_are_collinear(panel):
    _, cross = panel
    assert [c["expr"] for c in ff.propose_candidates() if ff.score_candidate(c, cross, list(range(8)))["collinear"]] == COLLINEAR


def test_a_real_candidates_t_value_does_not_depend_on_stock_order(panel):
    """重排股票不该改变统计量;只有残差是舍入误差的候选会变,所以上面那 11 条不能留。"""
    _, cross = panel
    flipped = [{"t": {k: v[::-1] for k, v in p["t"].items()}, "b": {k: v[::-1] for k, v in p["b"].items()},
                "fwd": p["fwd"][::-1], "tks": p["tks"][::-1]} for p in cross]
    for c in ff.propose_candidates():
        one, two = (ff.score_candidate(c, x, list(range(8))) for x in (cross, flipped))
        assert one["collinear"] or one["t"] == pytest.approx(two["t"], abs=1e-9), c["expr"]


def test_dropped_candidates_stay_out_of_the_ledger_and_are_named(panel, monkeypatch):
    reports = []
    monkeypatch.setattr(ff, "build_panel", lambda: panel)
    monkeypatch.setattr(ff.datamod, "load", lambda ticker: {"ts": [1736001000]})
    monkeypatch.setattr(fl, "publish_report", lambda report, secret=None: reports.append(report) or {"ok": True})
    monkeypatch.setattr(sys, "argv", ["factor_factory", "--publish", "--top", "304"])
    ff.main()
    exprs = [c["expr"] for c in reports[0]["factory_candidates"]]
    assert len(exprs) == 304 - len(COLLINEAR) and not set(exprs) & set(COLLINEAR)
    assert "、".join(COLLINEAR) in reports[0]["notes"] and reports[0]["contribution"]["candidates_proposed"] == 304


def test_the_same_prices_are_judged_once_and_the_ledger_keeps_the_order(panel, feed, monkeypatch, capsys):
    """美股休市日行情没有前进:不再入账同样的 8 条。账本里最强的一条排在最前。"""
    monkeypatch.setattr(ff, "build_panel", lambda: panel)
    monkeypatch.setattr(ff.datamod, "load", lambda ticker: {"ts": [1798641000]})      # 2026-12-30
    monkeypatch.setattr(sys, "argv", ["factor_factory", "--publish"])
    ff.main()
    ledger = json.loads((feed / "factory" / "candidates.json").read_text(encoding="utf-8"))["candidates"]
    strength = [abs(c["t_stat"]) for c in ledger]
    assert len(ledger) == 8 and strength == sorted(strength, reverse=True)
    ff.main()
    assert "已经入账" in capsys.readouterr().out and len(list((feed / "reports").glob("factory-local-*.json"))) == 1
