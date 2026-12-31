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


def test_factory_question_reads_only_the_latest_round(feed):
    """账本留着约 15 轮:旧的一轮里 |t| 3.25 不能一直挂在结论里,同一条公式也只数一次。"""
    def cand(expr, t, at):
        return {"expr": expr, "hypothesis": "h", "decision": "reject", "t_stat": t, "_at": at}
    old, new = "2026-12-24T22:31:40Z", "2026-12-30T22:31:29Z"
    feed("factory/candidates.json", {"updated_at": new, "candidates": [
        cand("a", -1.87, new), cand("b", 1.82, new), cand("a", -1.87, new), cand("a", -1.9, old), cand("z(vol63) - z(r21)", 3.25, old)]})
    fac = dr.q_factory_gates()
    assert "最近一轮(2026-12-30)的 2 条候选" in fac["claim"] and "|t| 最大 1.87" in fac["claim"] and dr.refute(fac, NOW) is None


def test_notes_coverage_uses_the_batch_and_waits_for_names_added_later(feed):
    """12-30 的真实情形:名单在这一轮解读之后又轮换过,刚换进来的不算漏;正文日期不同但同属一轮的算已覆盖。"""
    pool = {"version": 1, "symbols": ["US:A", "US:B", "US:NEW"], "tiers": {"core": ["US:A", "US:B"], "screener": ["US:NEW"]}}
    notes = [{"symbol": "US:A", "date": "2026-12-30", "batch": "2026-12-30"}, {"symbol": "US:B", "date": "2026-12-29", "batch": "2026-12-30"}]
    feed("stock-notes/index.json", {"updated_at": "2026-12-30T10:20:00Z", "batch": "2026-12-30", "symbols": notes})
    feed("watchlist.json", {**pool, "updated_at": "2026-12-30T22:40:00Z"})
    out = dr.q_notes_coverage()
    assert "2 只里 2 只" in out["claim"] and "等下一轮:['US:NEW']" in out["claim"] and "没跟上" not in out["claim"] and not out["alert"]
    # 名单早于这一轮解读:NEW 本该覆盖却没有,是真的漏了
    feed("watchlist.json", {**pool, "updated_at": "2026-12-30T10:00:00Z"})
    out = dr.q_notes_coverage()
    assert "3 只里 2 只" in out["claim"] and "没跟上的:['US:NEW']" in out["claim"] and out["alert"]
    # 常驻档不会每晚轮换,名单再新也不能用「等下一轮」解释
    feed("watchlist.json", {**pool, "updated_at": "2026-12-30T22:40:00Z", "tiers": {"core": ["US:A", "US:B", "US:NEW"], "screener": []}})
    assert "没跟上的:['US:NEW']" in dr.q_notes_coverage()["claim"]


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
    feed("factory/candidates.json", {"updated_at": "2026-12-12", "candidates": [
        {"expr": f"f{i}", "hypothesis": "h", "decision": "reject", "t_stat": 0.1 * i} for i in range(12)]})
    # 只有 5 只共同标的,低于最小样本:这一条会被驳回,三种状态的行都要过一遍 schema
    feed("screener/scores.json", {"date": "2026-12-12", "scores": {f"S{i}": i for i in range(5)}})
    feed("signals/rs-ranks.json", {"date": "2026-12-12", "ranks": {f"S{i}": {"rs": i} for i in range(5)}})
    doc = dr.run(now=NOW)
    assert all(doc["counts"][status] >= 1 for status in ("confirmed", "refuted", "open"))
    out = tmp_path / "feed" / "research" / "latest.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    results = {r["family"]: r for r in contracts.check_feed(str(tmp_path / "feed"))}
    assert results["research-brief"] == {"family": "research-brief", "checked": 1, "failed": []}
    assert set(doc["counts"]) == {"confirmed", "refuted", "open"} and sum(doc["counts"].values()) == len(dr.QUESTIONS)
    assert os.path.basename(dr.OUT_REL) == "latest.json"
