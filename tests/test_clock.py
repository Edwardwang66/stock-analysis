#!/usr/bin/env python3
from __future__ import annotations

import re
import sys
import unittest
import urllib.error
from datetime import datetime, timezone
from pathlib import Path

import yaml

from stock_core.jobs import clock  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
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
        self.assertTrue(clock.matches("25 0-21,23 * * 1-5", utc(2026, 12, 9, 21, 25)))
        self.assertFalse(clock.matches("25 0-21,23 * * 1-5", utc(2026, 12, 9, 22, 25)))
        self.assertTrue(clock.matches("25 0-21,23 * * 1-5", utc(2026, 12, 9, 23, 25)))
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
    """模仿 clock.GitHub:runs 是 {task: [运行的创建时间]}。"""

    def __init__(self, runs: dict[str, list[datetime]], fail: set[str] = frozenset()) -> None:
        self.runs, self.fail, self.dispatched = runs, set(fail), []

    def ran_since(self, task: str, since: datetime) -> bool:
        if task in self.fail:
            raise urllib.error.URLError("boom")
        return any(t >= since for t in self.runs.get(task, []))

    def dispatch(self, task: str, ref: str, inputs: dict) -> None:
        self.dispatched.append((task, ref, inputs))


JOBS = [
    {"task": "demo-task", "cron": "20 14-21 * * 1-5", "grace_minutes": 45},
    {"task": "demo-task", "cron": "30 22 * * 1-5", "grace_minutes": 120, "inputs": {"final": "true"}},
    {"task": "daily-screener", "cron": "30 22 * * 1-5", "grace_minutes": 180},
    {"task": "premarket-pack", "cron": "40 12 * * 1-5", "grace_minutes": 90},
]


class TickTests(unittest.TestCase):
    def test_dispatches_due_jobs_once(self) -> None:
        now = utc(2026, 12, 9, 22, 33)
        gh = FakeGitHub({"demo-task": [utc(2026, 12, 9, 21, 21)]})
        fired = clock.tick(JOBS, now, gh)
        self.assertEqual(fired, ["daily-screener", "demo-task"])
        # 22:30 那班带 final 输入(最近的计划时刻优先于 21:20 那班)
        self.assertEqual(gh.dispatched, [("daily-screener", "main", {}), ("demo-task", "main", {"final": "true"})])
        # 触发后再执行一次:已有运行,不重复触发
        gh2 = FakeGitHub({"demo-task": [utc(2026, 12, 9, 22, 34)], "daily-screener": [utc(2026, 12, 9, 22, 34)]})
        self.assertEqual(clock.tick(JOBS, utc(2026, 12, 9, 22, 39), gh2), [])
        self.assertEqual(gh2.dispatched, [])

    def test_runs_of_other_tasks_do_not_count(self) -> None:
        gh = FakeGitHub({"daily-screener": [utc(2026, 12, 9, 12, 41)]})
        self.assertEqual(clock.tick(JOBS, utc(2026, 12, 9, 12, 45), gh), ["premarket-pack"])

    def test_run_at_exactly_the_scheduled_minute_counts(self) -> None:
        gh = FakeGitHub({"premarket-pack": [utc(2026, 12, 9, 12, 40)]})
        self.assertEqual(clock.tick(JOBS, utc(2026, 12, 9, 12, 45), gh), [])

    def test_missed_job_is_caught_up_within_grace_only(self) -> None:
        stale = {"premarket-pack": [utc(2026, 12, 8, 12, 41)]}
        self.assertEqual(clock.tick(JOBS, utc(2026, 12, 9, 14, 5), FakeGitHub(dict(stale))), ["premarket-pack"])
        self.assertEqual(clock.tick(JOBS, utc(2026, 12, 9, 14, 15), FakeGitHub(dict(stale))), [])  # 超过 90 分钟宽限

    def test_nothing_due_on_weekend(self) -> None:
        self.assertEqual(clock.tick(JOBS, utc(2026, 12, 12, 22, 33), FakeGitHub({})), [])

    def test_dry_run_and_error_isolation(self) -> None:
        now = utc(2026, 12, 9, 22, 33)
        gh = FakeGitHub({}, fail={"demo-task"})
        self.assertEqual(clock.tick(JOBS, now, gh), ["daily-screener"])
        dry = FakeGitHub({})
        self.assertEqual(clock.tick(JOBS, now, dry, dry_run=True), ["daily-screener", "demo-task"])
        self.assertEqual(dry.dispatched, [])


class GitHubClientTests(unittest.TestCase):
    def test_ran_since_matches_run_name_and_pages(self) -> None:
        gh = clock.GitHub("o/r", "t", "jobs.yml")
        pages = {1: [{"display_title": "feed-watchdog"}] * 100, 2: [{"display_title": "stock-notes"}]}
        calls = []

        def fake(method, path, body=None):
            calls.append(path)
            page = int(path.rsplit("page=", 1)[1])
            return {"workflow_runs": pages.get(page, [])}
        gh._request = fake
        self.assertTrue(gh.ran_since("stock-notes", utc(2026, 12, 13, 1, 0)))
        self.assertEqual(len(calls), 2)
        self.assertIn("/actions/workflows/jobs.yml/runs?created=%3E%3D2026-12-13T01:00:00Z&per_page=100&page=1", calls[0])
        calls.clear()
        self.assertFalse(gh.ran_since("chan-stats", utc(2026, 12, 13, 1, 0)))

    def test_dispatch_sends_the_task_input(self) -> None:
        gh = clock.GitHub("o/r", "t", "jobs.yml")
        sent = []
        gh._request = lambda method, path, body=None: sent.append((method, path, body))
        gh.dispatch("demo-task", "main", {"final": "true"})
        self.assertEqual(sent, [("POST", "/actions/workflows/jobs.yml/dispatches",
                                 {"ref": "main", "inputs": {"task": "demo-task", "final": "true"}})])


def load_workflow(name: str) -> dict:
    data = yaml.safe_load((WORKFLOWS / name).read_text(encoding="utf-8"))
    data["on"] = data.pop(True)
    return data


class ScheduleFileTests(unittest.TestCase):
    def setUp(self) -> None:
        self.jobs = clock.load_schedule()
        self.workflow = clock.load_workflow()
        self.wf = load_workflow(self.workflow)

    def test_every_task_is_a_job_of_the_dispatchable_workflow(self) -> None:
        self.assertTrue(self.jobs)
        self.assertIn("workflow_dispatch", self.wf["on"], "时钟靠 workflow_dispatch 触发")
        self.assertNotIn("schedule", self.wf["on"], "任务工作流不能保留自己的 schedule,否则会重复运行")
        self.assertEqual(self.wf["run-name"], "${{ inputs.task }}", "时钟靠 run-name 识别任务")
        inputs = self.wf["on"]["workflow_dispatch"]["inputs"]
        options = set(inputs["task"]["options"])
        jobs = self.wf["jobs"]
        for job in self.jobs:
            with self.subTest(job=job):
                self.assertIn(job["task"], options)
                self.assertIn(job["task"], jobs)
                self.assertLessEqual(set(job.get("inputs") or {}), set(inputs) - {"task"}, "inputs 必须是工作流声明过的")
                self.assertGreater(int(job.get("grace_minutes", clock.DEFAULT_GRACE_MINUTES)), 0)

    def test_each_job_runs_only_for_its_own_task(self) -> None:
        options = set(self.wf["on"]["workflow_dispatch"]["inputs"]["task"]["options"])
        self.assertEqual(set(self.wf["jobs"]), options)
        for name, job in self.wf["jobs"].items():
            with self.subTest(job=name):
                self.assertEqual(job["if"], f"inputs.task == '{name}'")
                self.assertIn("permissions", job, "每个任务单独声明权限")
        self.assertEqual(self.wf["concurrency"]["group"], "jobs-${{ inputs.task }}")

    def test_the_intraday_window_covers_the_winter_close_and_the_watchdog_follows_it(self) -> None:
        """美股冬令时 21:00 UTC 收盘:只写到 20:59 的话,快照里没有收盘价和收市竞价的成交。"""
        last = {re.search(r'"\$H" -gt (\d+)', (WORKFLOWS / name).read_text(encoding="utf-8")).group(1) for name in (HEARTBEAT, self.workflow)}
        self.assertEqual(last, {"21"}, "心跳与看门狗补跑的窗口要一致")
        hours = {h for job in self.jobs if job["task"] == "feed-watchdog" for h in clock.parse_cron(job["cron"])[0][1]}
        self.assertEqual(hours, {*range(22), 23}, "23 点那班在夜间任务之后,审计结果才是当晚的")

    def test_only_the_heartbeat_uses_github_schedule_and_it_ticks_the_clock(self) -> None:
        scheduled = sorted(p.name for p in WORKFLOWS.glob("*.yml") if "schedule" in load_workflow(p.name)["on"])
        self.assertEqual(scheduled, [HEARTBEAT])
        self.assertNotEqual(HEARTBEAT, self.workflow)
        text = (WORKFLOWS / HEARTBEAT).read_text(encoding="utf-8")
        self.assertIn("python -m stock_core.jobs.clock tick", text)
        self.assertIn("gh workflow run intraday-report.yml --ref main", text)
        self.assertEqual(load_workflow(HEARTBEAT)["permissions"].get("actions"), "write")


if __name__ == "__main__":
    unittest.main()
