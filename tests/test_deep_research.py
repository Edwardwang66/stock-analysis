"""研究简报:各问题的计算、反驳规则、整份输出符合 schema。"""
import json
import os
from datetime import datetime, timezone

import pytest

from stock_core.feed import contracts
from stock_core.feed import lib as fl
from stock_core.research import deep_research as dr

NOW = datetime(2026, 12, 13, 12, tzinfo=timezone.utc)


@pytest.fixture()
def feed(tmp_path, monkeypatch):
    root = tmp_path / "feed"
    monkeypatch.setattr(fl, "FEED", str(root))

    def write(rel, data):
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return write


def book(**over):
    doc = {"updated_at": "2026-12-12", "source_report": "routine-2026-12-12T2232Z", "asof": "2026-12-12",
           "n_long": 1, "n_short": 1, "gross_leverage": 0.3, "net_exposure": 0.1,
           "positions": [{"ticker": "AAA", "side": "LONG", "weight": 0.2, "hurst": 0.6, "halflife_days": 5},
                         {"ticker": "BBB", "side": "SHORT", "weight": -0.1, "hurst": 0.3, "halflife_days": 9}]}
    doc.update(over)
    return doc


def routine(i, gross=0.2, net=-0.1, dsr=0.001):
    return {"id": f"routine-{i}", "asof_data": "2026-12-12", "engine": {
        "gross": {"sharpe": gross}, "net": {"sharpe": net}, "cost_drag_ann": 0.01 + i / 1000,
        "turnover": {"ann_2way": 10 + i}, "deflated_sharpe": {"dsr": dsr, "n_trials": 200},
        "train": {"sharpe": 0.1}, "holdout": {"sharpe": -0.1 - i / 100, "start": "2025-01-01"}},
        "alerts": [{"code": "cointegration_breaker", "message": "3 只标的触发协整断裂熔断", "tickers": ["AAA", "CCC", "DDD"]}]}


def test_book_identity_matches_and_flags_mismatch(feed):
    feed("signals/latest.json", book())
    out = dr.q_book_identity()
    assert "一致" in out["claim"] and not out["alert"]
    feed("signals/latest.json", book(gross_leverage=0.5))
    assert dr.q_book_identity()["alert"]


def test_breaker_names_still_in_book_are_reported(feed):
    feed("signals/latest.json", book())
    feed("reports/routine-2026-12-12T2232Z.json", routine(0))
    out = dr.q_book_vs_breaker()
    assert out["alert"] and "['AAA']" in out["claim"] and "0.2000" in out["claim"] and "没有披露" in out["claim"]


def test_breaker_disclosure_is_checked_against_the_book(feed):
    """新报告披露了仍在簿里的熔断标的:与簿一致就不告警,不一致才告警。"""
    feed("signals/latest.json", book())
    rep = routine(0)
    rep["alerts"][0].update(all_tickers=["AAA", "CCC", "DDD", "EEE"], still_held=["AAA"])
    feed("reports/routine-2026-12-12T2232Z.json", rep)
    out = dr.q_book_vs_breaker()
    assert not out["alert"] and "列出 4 只" in out["claim"] and "与报告披露的一致" in out["claim"]
    rep["alerts"][0]["still_held"] = []
    feed("reports/routine-2026-12-12T2232Z.json", rep)
    out = dr.q_book_vs_breaker()
    assert out["alert"] and "与簿不一致" in out["claim"]


def test_mean_reversion_share_is_by_gross_weight(feed):
    feed("signals/latest.json", book())
    out = dr.q_book_mean_reversion()
    assert "1 个 hurst ≥ 0.5,占毛杠杆 67%" in out["claim"] and out["alert"]
    assert "半衰期中位数 7.0 天" in out["claim"]


def test_engine_questions_read_recent_routine_reports(feed):
    for i in range(12):
        feed(f"reports/routine-2026-12-{i + 1:02d}T2232Z.json", routine(i))
    feed("reports/routine-2026-12-13T2232Z.json", {"id": "no-engine"})       # 没有 engine 的报告被跳过
    cost = dr.q_cost_vs_signal()
    assert cost["sample"] == 12 and "12 份毛 Sharpe 为正而净 Sharpe ≤ 0" in cost["claim"] and cost["alert"]
    assert "秩相关 +1.00" in cost["claim"]
    dsr = dr.q_deflated_sharpe()
    assert "12 份 dsr < 0.05" in dsr["claim"] and "[200]" in dsr["claim"]
    gap = dr.q_holdout_gap()
    assert "-0.0100/份" in gap["claim"] or "-0.01000/份" in gap["claim"]


def test_factory_and_score_vs_rs(feed):
    feed("factory/candidates.json", {"updated_at": "2026-12-12", "candidates": [
        {"expr": "a", "hypothesis": "h", "decision": "reject", "t_stat": -2.4}, {"expr": "b", "hypothesis": "h", "decision": "reject"}]})
    fac = dr.q_factory_gates()
    assert "|t| 最大 2.40" in fac["claim"] and "pbo" not in fac["claim"] and not fac["alert"]  # 全部 reject:没有证据对不上的放行
    feed("factory/candidates.json", {"updated_at": "2026-12-12", "candidates": [
        {"expr": "a", "hypothesis": "h", "decision": "shadow", "t_stat": 3.4, "passed_gates": True},
        {"expr": "weak", "hypothesis": "h", "decision": "shadow", "t_stat": 1.2, "passed_gates": True, "note": "广度门未实现"}]})
    fac = dr.q_factory_gates()
    assert fac["alert"] and "['weak']" in fac["claim"] and "1 条的备注写明广度门控尚未实现" in fac["claim"]
    feed("screener/scores.json", {"date": "2026-12-12", "scores": {f"S{i}": i for i in range(20)}})
    feed("signals/rs-ranks.json", {"date": "2026-12-11", "ranks": {f"S{i}": {"rs": 99 - i} for i in range(20)}})
    rs = dr.q_score_vs_rs()
    assert "=-1.000" in rs["claim"] and "两者反向" in rs["claim"] and "日期不同" in rs["claim"]


def test_notes_coverage_is_measured_against_the_watchlist(feed):
    feed("watchlist.json", {"version": 1, "updated_at": "x", "symbols": ["US:A", "US:B"]})
    feed("stock-notes/index.json", {"updated_at": "2026-12-13T01:00:00Z", "symbols": [
        {"symbol": "US:A", "date": "2026-12-13"}, {"symbol": "US:B", "date": "2026-12-12"},
        {"symbol": "US:OLD", "date": "2026-07-01"}]})
    feed("stock-notes/US-A.json", {"symbol": "US:A", "date": "2026-12-13", "producer": "rule-notes"})
    out = dr.q_notes_coverage()
    assert "2 只里 1 只" in out["claim"] and "['US:B']" in out["claim"] and out["alert"]
    assert "{'rule-notes': 1}" in out["claim"] and "另有 1 份" in out["claim"] and "2026-07-01" in out["claim"]


def test_missing_inputs_become_open_questions(feed):
    doc = dr.run(now=NOW)
    assert doc["counts"] == {"confirmed": 0, "refuted": 0, "open": len(dr.QUESTIONS)}
    assert all(r["missing"] for r in doc["results"] if r["status"] == "open")


def test_refuters(feed):
    good = {"claim": "x", "evidence": [dr.ev("a", "f", 1, "2026-12-12")]}
    assert dr.refute(good, NOW) is None
    assert dr.refute({**good, "evidence": []}, NOW) == "没有证据"
    assert dr.refute({**good, "sample": 3}, NOW).startswith("样本不足")
    old = {"claim": "x", "evidence": [dr.ev("a", "f", 1, "2026-11-01")]}
    assert "天,超过" in dr.refute(old, NOW)


def test_a_question_that_crashes_is_recorded_not_raised(feed):
    def boom():
        raise KeyError("weight")
    doc = dr.run(now=NOW, questions=[("boom", "会出错的问题", boom)])
    assert doc["results"][0]["status"] == "open" and "KeyError" in doc["results"][0]["missing"]


def test_full_brief_matches_schema(feed, tmp_path):
    feed("signals/latest.json", book())
    feed("reports/routine-2026-12-12T2232Z.json", routine(0))
    doc = dr.run(now=NOW)
    out = tmp_path / "feed" / "research" / "latest.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    results = {r["family"]: r for r in contracts.check_feed(str(tmp_path / "feed"))}
    assert results["research-brief"] == {"family": "research-brief", "checked": 1, "failed": []}
    assert set(doc["counts"]) == {"confirmed", "refuted", "open"} and sum(doc["counts"].values()) == len(dr.QUESTIONS)
    assert os.path.basename(dr.OUT_REL) == "latest.json"


def test_routine_breaker_alert_discloses_names_still_in_book():
    """熔断告警不再写「已自动排除」:仍在簿里的标的要写进文案、排在数组前面,并给出完整名单。"""
    from stock_core.jobs.run_routine import build_alerts

    names = [f"T{i:02d}" for i in range(12)]
    rep = {"universe_size": 20, "latest_breaker": [{"ticker": t, "reason": "hurst"} for t in names],
           "latest_book": {"positions": [{"ticker": "T11", "weight": -0.02}, {"ticker": "ZZZ", "weight": 0.05}]}}
    alert = next(a for a in build_alerts(rep, {}) if a["code"] == "cointegration_breaker")
    assert "已自动排除" not in alert["message"] and "其中 1 只的存量仍在簿里(合计毛权重 0.0200)" in alert["message"]
    assert alert["tickers"][0] == "T11" and len(alert["tickers"]) == 10
    assert alert["all_tickers"] == names and alert["still_held"] == ["T11"]
    rep["latest_book"] = {"positions": []}
    alert = next(a for a in build_alerts(rep, {}) if a["code"] == "cointegration_breaker")
    assert "这些标的都已不在簿里" in alert["message"] and alert["still_held"] == []
