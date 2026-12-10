#!/usr/bin/env python3
from __future__ import annotations

import sys
import unittest
import urllib.error
from datetime import datetime, timezone
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import clock  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS = ROOT / ".github" / "workflows"
HEARTBEAT = "intraday-report.yml"


def utc(y, mo, d, h, mi) -> datetime:
    return datetime(y, mo, d, h, mi, tzinfo=timezone.utc)


class CronTests(unittest.TestCase):
    def test_matches_common_forms(self) -> None:
        # 2026-12-09 是周三,2026-12-12 是周六,2026-12-13 是周日
        self.assertTrue(clock.matches("40 12 * * 1-5", utc(2026, 12, 9, 12, 40)))
        self.assertFalse(clock.matches("40 12 * * 1-5", utc(2026, 12, 12, 12, 40)))
        self.assertFalse(clock.matches("40 12 * * 1-5", utc(2026, 12, 9, 12, 41)))
        self.assertTrue(clock.matches("10 */2 * * *", utc(2026, 12, 13, 22, 10)))
        self.assertFalse(clock.matches("10 */2 * * *", utc(2026, 12, 13, 21, 10)))
        self.assertTrue(clock.matches("0 9,21 * * *", utc(2026, 12, 13, 21, 0)))
        self.assertTrue(clock.matches("25 0-20 * * 1-5", utc(2026, 12, 9, 20, 25)))
        self.assertFalse(clock.matches("25 0-20 * * 1-5", utc(2026, 12, 9, 21, 25)))
        self.assertTrue(clock.matches("30 0 * * 6", utc(2026, 12, 12, 0, 30)))
        self.assertTrue(clock.matches("0 1 * * 2-6", utc(2026, 12, 12, 1, 0)))
        self.assertFalse(clock.matches("0 1 * * 2-6", utc(2026, 12, 14, 1, 0)))  # 周一
        self.assertTrue(clock.matches("0 10 * * 1,4", utc(2026, 12, 10, 10, 0)))  # 周四
        self.assertTrue(clock.matches("17 3 1 * *", utc(2027, 1, 1, 3, 17)))
        self.assertFalse(clock.matches("17 3 1 * *", utc(2027, 1, 2, 3, 17)))
        self.assertTrue(clock.matches("0 0 * * 0", utc(2026, 12, 13, 0, 0)))
        self.assertTrue(clock.matches("0 0 * * 7", utc(2026, 12, 13, 0, 0)))
        self.assertTrue(clock.matches("*/15 * * * *", utc(2026, 12, 9, 3, 45)))
        self.assertTrue(clock.matches("5-59/20 * * * *", utc(2026, 12, 9, 3, 25)))

    def test_day_and_weekday_both_restricted_match_either(self) -> None:
        self.assertTrue(clock.matches("0 0 1 * 1", utc(2026, 12, 1, 0, 0)))   # 1 号(周二)
        self.assertTrue(clock.matches("0 0 1 * 1", utc(2026, 12, 7, 0, 0)))   # 周一
        self.assertFalse(clock.matches("0 0 1 * 1", utc(2026, 12, 9, 0, 0)))

    def test_invalid_expressions_are_rejected(self) -> None:
        for bad in ("* * * *", "60 * * * *", "* 24 * * *", "*/0 * * * *", "5-1 * * * *", "a * * * *"):
            with self.subTest(cron=bad):
                with self.assertRaises(ValueError):
                    clock.parse_cron(bad)

    def test_latest_occurrence_respects_grace(self) -> None:
        now = utc(2026, 12, 9, 13, 5)
        self.assertEqual(clock.latest_occurrence("40 12 * * 1-5", now, 90), utc(2026, 12, 9, 12, 40))
        self.assertIsNone(clock.latest_occurrence("40 12 * * 1-5", now, 20))
        self.assertEqual(clock.latest_occurrence("40 12 * * 1-5", utc(2026, 12, 9, 12, 40), 0), utc(2026, 12, 9, 12, 40))
        self.assertIsNone(clock.latest_occurrence("40 12 * * 1-5", utc(2026, 12, 9, 12, 39), 600))  # 还没到点


class FakeGitHub:
    def __init__(self, last: dict[str, datetime | None], fail: set[str] = frozenset()) -> None:
        self.last, self.fail, self.dispatched = last, set(fail), []

    def last_run_at(self, workflow: str):
        if workflow in self.fail:
            raise urllib.error.URLError("boom")
        return self.last.get(workflow)

    def dispatch(self, workflow: str, ref: str, inputs: dict) -> None:
        self.dispatched.append((workflow, ref, inputs))


JOBS = [
    {"workflow": "alpha-routine.yml", "cron": "20 14-21 * * 1-5", "grace_minutes": 45},
    {"workflow": "alpha-routine.yml", "cron": "30 22 * * 1-5", "grace_minutes": 120, "inputs": {"eod": "true"}},
    {"workflow": "daily-screener.yml", "cron": "30 22 * * 1-5", "grace_minutes": 180},
    {"workflow": "premarket-pack.yml", "cron": "40 12 * * 1-5", "grace_minutes": 90},
]


class TickTests(unittest.TestCase):
    def test_dispatches_due_jobs_once(self) -> None:
        now = utc(2026, 12, 9, 22, 33)
        gh = FakeGitHub({"alpha-routine.yml": utc(2026, 12, 9, 21, 21), "daily-screener.yml": None})
        fired = clock.tick(JOBS, now, gh)
        self.assertEqual(fired, ["alpha-routine.yml", "daily-screener.yml"])
        # 22:30 的终版班次带 eod 输入(最近的计划时刻优先于 21:20 那班)
        self.assertEqual(gh.dispatched, [("alpha-routine.yml", "main", {"eod": "true"}), ("daily-screener.yml", "main", {})])
        # 触发后再执行一次:已有运行,不重复触发
        gh2 = FakeGitHub({"alpha-routine.yml": utc(2026, 12, 9, 22, 34), "daily-screener.yml": utc(2026, 12, 9, 22, 34)})
        self.assertEqual(clock.tick(JOBS, utc(2026, 12, 9, 22, 39), gh2), [])
        self.assertEqual(gh2.dispatched, [])

    def test_run_at_exactly_the_scheduled_minute_counts(self) -> None:
        gh = FakeGitHub({"premarket-pack.yml": utc(2026, 12, 9, 12, 40)})
        self.assertEqual(clock.tick(JOBS, utc(2026, 12, 9, 12, 45), gh), [])

    def test_missed_job_is_caught_up_within_grace_only(self) -> None:
        stale = {"premarket-pack.yml": utc(2026, 12, 8, 12, 41)}
        self.assertEqual(clock.tick(JOBS, utc(2026, 12, 9, 14, 5), FakeGitHub(dict(stale))), ["premarket-pack.yml"])
        self.assertEqual(clock.tick(JOBS, utc(2026, 12, 9, 14, 15), FakeGitHub(dict(stale))), [])  # 超过 90 分钟宽限

    def test_nothing_due_on_weekend(self) -> None:
        self.assertEqual(clock.tick(JOBS, utc(2026, 12, 12, 22, 33), FakeGitHub({})), [])

    def test_dry_run_and_error_isolation(self) -> None:
        now = utc(2026, 12, 9, 22, 33)
        gh = FakeGitHub({}, fail={"alpha-routine.yml"})
        self.assertEqual(clock.tick(JOBS, now, gh), ["daily-screener.yml"])
        dry = FakeGitHub({})
        self.assertEqual(clock.tick(JOBS, now, dry, dry_run=True), ["alpha-routine.yml", "daily-screener.yml"])
        self.assertEqual(dry.dispatched, [])


def load_workflow(name: str) -> dict:
    data = yaml.safe_load((WORKFLOWS / name).read_text(encoding="utf-8"))
    data["on"] = data.pop(True)
    return data


class ScheduleFileTests(unittest.TestCase):
    def setUp(self) -> None:
        self.jobs = clock.load_schedule()

    def test_every_job_targets_a_dispatchable_workflow_without_its_own_schedule(self) -> None:
        self.assertTrue(self.jobs)
        for job in self.jobs:
            with self.subTest(job=job):
                wf = load_workflow(job["workflow"])
                self.assertIn("workflow_dispatch", wf["on"], "时钟靠 workflow_dispatch 触发")
                self.assertNotIn("schedule", wf["on"], "时间表里的工作流不能保留自己的 schedule,否则会重复运行")
                declared = set(((wf["on"]["workflow_dispatch"] or {}).get("inputs") or {}))
                self.assertLessEqual(set(job.get("inputs") or {}), declared, "inputs 必须是工作流声明过的")
                self.assertGreater(int(job.get("grace_minutes", clock.DEFAULT_GRACE_MINUTES)), 0)

    def test_only_the_heartbeat_uses_github_schedule_and_it_ticks_the_clock(self) -> None:
        scheduled = sorted(p.name for p in WORKFLOWS.glob("*.yml") if "schedule" in load_workflow(p.name)["on"])
        self.assertEqual(scheduled, [HEARTBEAT])
        self.assertNotIn(HEARTBEAT, {j["workflow"] for j in self.jobs})
        text = (WORKFLOWS / HEARTBEAT).read_text(encoding="utf-8")
        self.assertIn("python scripts/clock.py tick", text)
        self.assertIn("gh workflow run intraday-report.yml --ref main", text)
        self.assertEqual(load_workflow(HEARTBEAT)["permissions"].get("actions"), "write")


if __name__ == "__main__":
    unittest.main()
