#!/usr/bin/env python3
"""任务时钟:按 .github/schedule.json 准点触发定时任务。

为什么需要:GitHub 自带的 schedule 触发对本仓库延迟数小时(2026-12 实测 5 个工作流各 40 次,
中位延迟 4.5–7.8 小时,200 次里只有 1 次在 30 分钟内启动)。心跳工作流 intraday-report.yml
靠 workflow_dispatch 自续,约每 5 分钟执行一轮,是仓库里唯一准时的东西,所以由它每轮调用
`clock.py tick`,用 workflow_dispatch 触发到点的任务。

所有定时任务都在同一个工作流(时间表里的 workflow,即 jobs.yml)里,按输入 task 选择要跑的 job;
工作流的 run-name 就是任务名,所以能从运行列表里分辨每个任务的运行。

判定(无状态,可重复执行):对每个任务,取时间表里最近一次已到点、且仍在宽限期内的计划时刻 S;
查询 S 之后有没有该任务的运行;没有才触发。心跳中断后恢复时,宽限期内错过的任务会被补上;
重复执行 tick 不会重复触发。

时间表里写了 after 的任务到点后先等一等:after 指的任务这一轮跑完(不论成败)才触发;那个任务的宽限期
过了就不再等。用在用时不固定的任务后面,例如日报要等个股解读写完。

这个工作流不能再保留自己的 schedule 触发,否则 GitHub 迟到的触发会让任务多跑一次
(tests/test_clock.py 会检查)。全部时间为 UTC。
"""
from __future__ import annotations

from stock_core.paths import REPO_ROOT
import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

SCHEDULE = REPO_ROOT / ".github" / "schedule.json"
DEFAULT_GRACE_MINUTES = 120
FIELDS = (("minute", 0, 59), ("hour", 0, 23), ("day", 1, 31), ("month", 1, 12), ("weekday", 0, 7))


def parse_field(expr: str, lo: int, hi: int) -> set[int]:
    values: set[int] = set()
    for part in expr.split(","):
        base, _, step_text = part.partition("/")
        step = int(step_text) if step_text else 1
        if step < 1:
            raise ValueError(f"步长必须为正: {expr}")
        if base == "*":
            start, end = lo, hi
        elif "-" in base:
            a, b = base.split("-", 1)
            start, end = int(a), int(b)
        else:
            start = int(base)
            end = hi if step_text else start
        if not (lo <= start <= end <= hi):
            raise ValueError(f"字段越界: {expr}(允许 {lo}-{hi})")
        values.update(range(start, end + 1, step))
    return values


def parse_cron(cron: str) -> tuple[list[set[int]], bool, bool]:
    parts = cron.split()
    if len(parts) != 5:
        raise ValueError(f"cron 必须是 5 段: {cron!r}")
    sets = [parse_field(p, lo, hi) for p, (_, lo, hi) in zip(parts, FIELDS)]
    sets[4] = {v % 7 for v in sets[4]}  # 0 和 7 都是周日
    return sets, parts[2] != "*", parts[4] != "*"


def matches(cron: str, t: datetime) -> bool:
    (minute, hour, day, month, weekday), day_restricted, weekday_restricted = parse_cron(cron)
    if t.minute not in minute or t.hour not in hour or t.month not in month:
        return False
    day_ok = t.day in day
    weekday_ok = (t.weekday() + 1) % 7 in weekday
    # 标准 cron 语义:日与星期都受限时满足其一即可
    if day_restricted and weekday_restricted:
        return day_ok or weekday_ok
    return day_ok and weekday_ok


def latest_occurrence(cron: str, now: datetime, grace_minutes: int) -> datetime | None:
    """返回 (now - 宽限期, now] 内最近一次计划时刻;没有则 None。"""
    t = now.replace(second=0, microsecond=0)
    for _ in range(grace_minutes + 1):
        if matches(cron, t):
            return t
        t -= timedelta(minutes=1)
    return None


def load_workflow(path: Path = SCHEDULE) -> str:
    workflow = json.loads(path.read_text(encoding="utf-8"))["workflow"]
    if not str(workflow).endswith(".yml") or "/" in workflow:
        raise ValueError(f"workflow 必须是工作流文件名: {workflow!r}")
    return workflow


def load_schedule(path: Path = SCHEDULE) -> list[dict]:
    jobs = json.loads(path.read_text(encoding="utf-8"))["jobs"]
    for job in jobs:
        parse_cron(job["cron"])
        if not str(job.get("task", "")).replace("-", "").isalnum():
            raise ValueError(f"task 只能由字母、数字和连字符组成: {job.get('task')!r}")
    return jobs


def due(jobs: list[dict], now: datetime) -> dict[str, tuple[datetime, dict]]:
    """每个任务最近一次到点的计划:{task: (S, job)}。"""
    out: dict[str, tuple[datetime, dict]] = {}
    for job in jobs:
        s = latest_occurrence(job["cron"], now, int(job.get("grace_minutes", DEFAULT_GRACE_MINUTES)))
        if s is not None and (job["task"] not in out or s > out[job["task"]][0]):
            out[job["task"]] = (s, job)
    return out


class GitHub:
    def __init__(self, repo: str, token: str, workflow: str, api: str = "https://api.github.com") -> None:
        self.repo, self.token, self.workflow, self.api = repo, token, workflow, api.rstrip("/")

    def _request(self, method: str, path: str, body: dict | None = None):
        req = urllib.request.Request(
            f"{self.api}/repos/{self.repo}{path}",
            method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={
                "Authorization": f"Bearer {self.token}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "stock-analysis-clock",
            },
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read()
        return json.loads(raw) if raw else None

    def latest_run(self, task: str, since: datetime) -> dict | None:
        """since 之后这个任务最新的一次运行(按 run-name 识别;接口从新到旧返回);没有为 None。"""
        created = since.strftime("%Y-%m-%dT%H:%M:%SZ")
        page = 1
        while True:
            data = self._request("GET", f"/actions/workflows/{self.workflow}/runs?created=%3E%3D{created}&per_page=100&page={page}")
            runs = data.get("workflow_runs") or []
            if mine := next((run for run in runs if run.get("display_title") == task), None):
                return mine
            if len(runs) < 100:
                return None
            page += 1

    def dispatch(self, task: str, ref: str, inputs: dict) -> None:
        body = {"ref": ref, "inputs": {"task": task, **inputs}}
        self._request("POST", f"/actions/workflows/{self.workflow}/dispatches", body)


def tick(jobs: list[dict], now: datetime, gh, ref: str = "main", dry_run: bool = False) -> list[str]:
    """触发到点且尚未运行的任务,返回被触发的任务。单个任务出错不影响其他任务。"""
    fired: list[str] = []
    pending = due(jobs, now)
    for task, (s, job) in sorted(pending.items()):
        try:
            if gh.latest_run(task, s):
                continue
            first = job.get("after")
            if first in pending and (gh.latest_run(first, pending[first][0]) or {}).get("status") != "completed":
                print(f"{task} 已到点,等 {first} 跑完再触发")
                continue
            late = int((now - s).total_seconds() // 60)
            print(f"到点: {task} 计划 {s:%m-%d %H:%M} UTC,晚 {late} 分钟,此后还没有运行")
            if not dry_run:
                gh.dispatch(task, ref, dict(job.get("inputs") or {}))
            fired.append(task)
        except (urllib.error.URLError, OSError, ValueError, KeyError) as exc:
            print(f"::warning::时钟处理 {task} 失败: {exc}")
    return fired


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    t = sub.add_parser("tick", help="触发到点的任务")
    t.add_argument("--dry-run", action="store_true", help="只打印,不触发")
    t.add_argument("--now", help="用于演练的当前时间(ISO 8601,UTC)")
    sub.add_parser("list", help="打印时间表")
    args = parser.parse_args(argv)
    jobs = load_schedule()
    if args.command == "list":
        for job in sorted(jobs, key=lambda j: (j["task"], j["cron"])):
            print(f"{job['cron']:<20} {job['task']:<22} 宽限 {job.get('grace_minutes', DEFAULT_GRACE_MINUTES)} 分钟"
                  + (f" 等 {job['after']} 跑完" if job.get("after") else "") + (f" {job['inputs']}" if job.get("inputs") else ""))
        return 0
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    repo = os.environ.get("GITHUB_REPOSITORY")
    if not token or not repo:
        print("::warning::缺少 GH_TOKEN 或 GITHUB_REPOSITORY,时钟本轮跳过")
        return 0
    now = datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    gh = GitHub(repo, token, load_workflow(), os.environ.get("GITHUB_API_URL", "https://api.github.com"))
    fired = tick(jobs, now, gh, dry_run=args.dry_run)
    print(f"时钟 {now:%Y-%m-%d %H:%M} UTC:触发 {len(fired)} 个任务 {fired or ''}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
