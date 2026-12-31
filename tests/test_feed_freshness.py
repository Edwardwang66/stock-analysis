"""新鲜度审计:每个交易日更新的面板按美股交易日算,周末和休市日不报;真的断更要报。时间一律由参数给出。"""
import json
from datetime import datetime

import pytest

from stock_core.feed import audit, lib as fl

# health.json 历史里的真实检查:(检查时间, 市场状态, 选股与 RS, 个股解读, 盘中副本, 快照史)
WEEKENDS = [
    ("2026-12-13T21:01:00Z", "2026-12-10", "2026-12-11", "2026-12-13", "2026-12-11T20:59:17+00:00", "2026-12-13T06:21:59+00:00"),
    ("2026-12-14T12:25:51Z", "2026-12-10", "2026-12-11", "2026-12-14", "2026-12-11T20:59:17+00:00", "2026-12-14T07:33:48+00:00"),
    ("2026-12-20T21:00:34Z", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-18T12:44:18+00:00", "2026-12-18T22:49:04+00:00"),
    ("2026-12-21T12:27:46Z", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-18T12:44:18+00:00", "2026-12-21T07:34:27+00:00"),
    ("2026-12-27T21:04:02Z", "2026-12-24", "2026-12-24", "2026-12-26", "2026-12-25T12:41:49+00:00", "2026-12-25T22:49:52+00:00"),
    ("2026-12-28T12:29:02Z", "2026-12-24", "2026-12-24", "2026-12-26", "2026-12-25T12:41:49+00:00", "2026-12-28T07:30:28+00:00"),
]


def at(iso: str) -> datetime:
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


@pytest.fixture
def run(tmp_path, monkeypatch):
    """按给定日期写一份最小的 feed,返回 (各来源的结论, 报出的问题)。"""
    monkeypatch.setattr(fl, "FEED", str(tmp_path))
    monkeypatch.setattr(audit, "issues", [])

    def write(path: str, doc) -> None:
        file = tmp_path / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(json.dumps(doc), encoding="utf-8")

    def check(now: str, state: str, screener: str, notes: str, intraday: str, history: str):
        audit.issues.clear()
        write("market/state.json", {"asof_data": state})
        write("screener/latest.json", {"date": screener})
        write("signals/rs-ranks.json", {"date": screener})
        write("stock-notes/index.json", {"updated_at": f"{notes}T01:16:00Z", "batch": notes, "symbols": []})
        write("intraday/latest.json", {"at": intraday})
        write("market/history.json", [{"at": history}])
        write("crypto/state.json", {"updated_at": now})
        write("funds/situational-awareness.json", {"filed": "2026-11-16"})
        return audit.check_freshness(at(now)), [(i["level"], i["code"], i["message"].split()[0]) for i in audit.issues]

    check.write = write
    return check


@pytest.mark.parametrize("case", WEEKENDS, ids=lambda c: c[0][:13])
def test_weekends_and_holidays_are_not_reported(run, case):
    sources, found = run(*case)
    assert found == []
    assert {s["level"] for k, s in sources.items() if k in audit.SLA} == {"ok"}


def test_one_session_behind_is_normal_until_the_evening_jobs_run(run):
    sources, found = run("2026-12-28T21:04:04Z", "2026-12-24", "2026-12-24", "2026-12-26",
                         "2026-12-28T12:44:56+00:00", "2026-12-28T07:30:28+00:00")
    assert found == []
    assert {k: sources[k]["sessions_behind"] for k in fl.SESSION_SOURCES} == dict.fromkeys(fl.SESSION_SOURCES, 1)


@pytest.mark.parametrize("now,behind,expected", [
    ("2026-12-29T21:30:00Z", 2, ("warn", "aging")),       # 周一、周二两次都没跑出来
    ("2026-12-30T21:30:00Z", 3, ("warn", "aging")),
    ("2026-12-31T21:30:00Z", 4, ("critical", "stale")),
    ("2027-01-03T12:00:00Z", 4, ("critical", "stale")),   # 元旦与周末不再累加
])
def test_a_stopped_job_is_reported(run, now, behind, expected):
    fresh = f"{now[:10]}T12:44:00+00:00"
    sources, found = run(now, now[:10], "2026-12-24", now[:10], fresh, fresh)
    assert found == [(*expected, "screener"), (*expected, "rs_ranks")]
    assert (sources["screener"]["sessions_behind"], sources["screener"]["level"]) == (behind, expected[0])


def test_daily_intraday_copy_allows_one_weekend_only(run):
    def intraday(now):
        day = now[:10]
        return run(now, day, day, day, "2026-12-25T12:41:49+00:00", f"{day}T07:30:00+00:00")
    assert intraday("2026-12-28T13:25:00Z")[1] == []          # 周五的副本,周一的还没写
    assert intraday("2026-12-29T01:25:00Z")[1] == [("warn", "aging", "intraday")]
    assert intraday("2026-12-31T01:25:00Z")[1] == [("critical", "stale", "intraday")]


def test_missing_file_is_reported_and_undated_file_is_not_graded(run, tmp_path):
    run(*WEEKENDS[0])
    (tmp_path / "screener/latest.json").unlink()
    run.write("signals/rs-ranks.json", {"ranks": {}})
    audit.issues.clear()
    sources = audit.check_freshness(at(WEEKENDS[0][0]))
    assert [(i["level"], i["code"]) for i in audit.issues] == [("warn", "missing-artifact"), ("info", "no-date")]
    assert sources["screener"] == {"exists": False, "level": "warn"}
    assert "level" not in sources["rs_ranks"]


def test_notes_index_without_batch_falls_back_to_its_update_time(run):
    run(*WEEKENDS[5])
    run.write("stock-notes/index.json", {"updated_at": "2026-12-26T01:18:26Z", "symbols": []})
    source = fl._artifact_freshness(at("2026-12-28T12:29:02Z"))["stock_notes"]
    assert (source["asof"], source["sessions_behind"]) == ("2026-12-26T01:18:26Z", 0)


def coverage(run, index: dict, pool: list[str]) -> list[str]:
    audit.issues.clear()
    run.write("stock-notes/index.json", {"updated_at": "2026-12-31T22:58:00Z", **index})
    run.write("watchlist.json", {"symbols": pool})
    for s in index["symbols"]:
        run.write(f"stock-notes/{s['symbol'].replace(':', '-')}.json", {})
    audit.check_stock_notes()
    return [i["message"] for i in audit.issues]


def test_notes_coverage_counts_the_watchlist_only(run):
    pool = [f"US:P{i}" for i in range(10)]
    gone = [{"symbol": f"US:OLD{i}", "date": "2026-06-23", "batch": "2026-06-23"} for i in range(30)]   # 早已移出自选池
    # 没有新交易日的那一轮只更新 batch,正文日期不动,仍然算覆盖到了
    current = [{"symbol": s, "date": "2026-12-30", "batch": "2026-12-31"} for s in pool]
    assert coverage(run, {"batch": "2026-12-31", "symbols": gone + current}, pool) == []
    late = [{**s, "batch": "2026-12-30"} for s in current[:4]] + current[4:]
    assert coverage(run, {"batch": "2026-12-31", "symbols": gone + late}, pool) == [
        "最近一轮解读(2026-12-31)只覆盖自选池 6/10 只"]
    # 旧索引没有 batch,最近一轮是条目里最大的日期
    old = [{"symbol": s, "date": "2026-12-31"} for s in pool[:7]] + [{"symbol": "US:OLD", "date": "2026-06-23"}]
    assert coverage(run, {"symbols": old}, pool) == []
    assert coverage(run, {"symbols": old[1:]}, pool) == ["最近一轮解读(2026-12-31)只覆盖自选池 6/10 只"]
