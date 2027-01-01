#!/usr/bin/env python3
from __future__ import annotations

import re
import sys
import unittest
import urllib.error
from datetime import datetime, timedelta, timezone
from pathlib import Path

import yaml

from stock_core.jobs import clock, stock_notes  # noqa: E402
from stock_core.model import client as model_client  # noqa: E402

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
    """模仿 clock.GitHub:runs 是 {task: [运行的创建时间]};running 里的任务还没跑完。"""

    def __init__(self, runs: dict[str, list[datetime]], fail: set[str] = frozenset(), running: set[str] = frozenset()) -> None:
        self.runs, self.fail, self.running, self.dispatched = runs, set(fail), set(running), []

    def latest_run(self, task: str, since: datetime) -> dict | None:
        if task in self.fail:
            raise urllib.error.URLError("boom")
        if not any(t >= since for t in self.runs.get(task, [])):
            return None
        return {"display_title": task, "status": "in_progress" if task in self.running else "completed"}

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


class AfterTests(unittest.TestCase):
    """after:到点后等另一个任务这一轮跑完再触发。"""

    JOBS = [{"task": "a-digest", "cron": "30 23 * * 1-5", "grace_minutes": 180, "after": "notes"},
            {"task": "notes", "cron": "50 22 * * 1-5", "grace_minutes": 180}]
    NOTES = {"notes": [utc(2026, 12, 9, 22, 51)]}

    def test_waits_until_the_other_run_has_finished(self) -> None:
        late = utc(2026, 12, 10, 0, 40)
        self.assertEqual(clock.tick(self.JOBS, utc(2026, 12, 9, 23, 31), FakeGitHub(self.NOTES, running={"notes"})), [])
        self.assertEqual(clock.tick(self.JOBS, late, FakeGitHub(self.NOTES, running={"notes"})), [])
        self.assertEqual(clock.tick(self.JOBS, late, FakeGitHub(self.NOTES)), ["a-digest"])
        self.assertEqual(clock.tick(self.JOBS, utc(2026, 12, 9, 23, 20), FakeGitHub(self.NOTES)), [])   # 对方早就跑完,也要到点才触发

    def test_waits_for_a_run_that_has_not_started_yet(self) -> None:
        """心跳中断后恢复:两个都到点了,先补跑前面那个。"""
        self.assertEqual(clock.tick(self.JOBS, utc(2026, 12, 9, 23, 45), FakeGitHub({})), ["notes"])

    def test_stops_waiting_once_the_other_job_is_past_its_grace(self) -> None:
        stuck = FakeGitHub(self.NOTES, running={"notes"})
        self.assertEqual(clock.tick(self.JOBS, utc(2026, 12, 10, 1, 50), stuck), [])
        self.assertEqual(clock.tick(self.JOBS, utc(2026, 12, 10, 1, 51), stuck), ["a-digest"])

    def test_not_knowing_the_other_runs_state_means_asking_again_next_time(self) -> None:
        self.assertEqual(clock.tick(self.JOBS, utc(2026, 12, 9, 23, 31), FakeGitHub(self.NOTES, fail={"notes"})), [])


class GitHubClientTests(unittest.TestCase):
    def test_latest_run_matches_run_name_and_pages(self) -> None:
        gh = clock.GitHub("o/r", "t", "jobs.yml")
        pages = {1: [{"display_title": "feed-watchdog"}] * 100,
                 2: [{"display_title": "stock-notes", "status": "queued"}, {"display_title": "stock-notes", "status": "completed"}]}
        calls = []

        def fake(method, path, body=None):
            calls.append(path)
            page = int(path.rsplit("page=", 1)[1])
            return {"workflow_runs": pages.get(page, [])}
        gh._request = fake
        self.assertEqual(gh.latest_run("stock-notes", utc(2026, 12, 13, 1, 0))["status"], "queued")   # 接口从新到旧返回,取最新的
        self.assertEqual(len(calls), 2)
        self.assertIn("/actions/workflows/jobs.yml/runs?created=%3E%3D2026-12-13T01:00:00Z&per_page=100&page=1", calls[0])
        calls.clear()
        self.assertIsNone(gh.latest_run("chan-stats", utc(2026, 12, 13, 1, 0)))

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

    def evening(self, notes_end: datetime, start: datetime = utc(2027, 1, 8, 22, 46)) -> dict[str, datetime]:
        """按真实的时间表每 5 分钟走一遍某个周五晚上;返回 {任务: 最后一次触发的时刻}。个股解读到 notes_end 才跑完。"""
        gh, last = FakeGitHub({}, running={"stock-notes"}), {}
        for step in range(60):
            now = start + timedelta(minutes=5 * step)
            if now >= notes_end:
                gh.running.clear()
            for task in clock.tick(self.jobs, now, gh):
                gh.runs.setdefault(task, []).append(now)
                last[task] = now
        return last

    def test_the_digest_and_the_evening_audit_follow_the_stock_notes(self) -> None:
        quick = self.evening(notes_end=utc(2027, 1, 8, 23, 10))
        self.assertEqual((quick["stock-notes"], quick["daily-digest"]), (utc(2027, 1, 8, 22, 51), utc(2027, 1, 8, 23, 31)))
        slow = self.evening(notes_end=utc(2027, 1, 9, 0, 38))
        self.assertEqual((slow["daily-digest"], slow["feed-watchdog"]), (utc(2027, 1, 9, 0, 41),) * 2)
        stuck = self.evening(notes_end=utc(2027, 1, 9, 12, 0))
        self.assertEqual((stuck["daily-digest"], stuck["feed-watchdog"]), (utc(2027, 1, 9, 1, 51),) * 2, "再慢也不能整晚没有日报")

    def test_the_notes_job_has_time_for_the_whole_batch_wait(self) -> None:
        """批量等到上限、取消、再同步补写,都要在 job 的时限之内,也要赶在日报不再等之前。"""
        job = next(j for j in self.jobs if j["task"] == "stock-notes")
        longest = 15 + stock_notes.BATCH_MINUTES + model_client.CANCEL_MINUTES + 20     # 取数与补写各留出余量
        self.assertLessEqual(longest, self.wf["jobs"]["stock-notes"]["timeout-minutes"])
        self.assertLessEqual(longest, job["grace_minutes"])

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
