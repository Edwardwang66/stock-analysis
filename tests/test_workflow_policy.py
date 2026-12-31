#!/usr/bin/env python3
"""工作流安全策略测试。

只钉住真正的安全不变量,不钉工作流的具体写法(语法与常见漏洞交给 actionlint 和 zizmor):

1. 每个工作流显式声明权限,且不使用 write-all;
2. 任何脚本都不能宽泛地暂存 feed 目录(``git add feed``、``git add -A`` 等);
3. ``pull_request_target`` 工作流只把 PR 内容当数据:检出到 submission/、不带凭据、不执行其中的文件;
4. Dependabot 合并只发生在 CI 成功之后,且合并请求固定到 CI 验证过的提交;
5. 只读任务的 checkout 不持久化凭据;
6. 读 feed 数据的任务运行前,必须先把 data 分支的数据取到工作区(main 里没有 feed 数据);
7. 没有安装依赖的任务,入口只能用标准库。
"""
from __future__ import annotations

import re
import shlex
import subprocess
import sys
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github" / "workflows"

BROAD_ADD_FLAGS = {"-A", "--all", "-u", "--update"}
BROAD_PATHSPECS = re.compile(r"^(\.|\./|:/|\*|feed|feed/|feed/\*|feed/\*\*)$")
SHELL_INTERPRETERS = {"python", "python3", "bash", "sh", "node", "npm", "npx", "source", "."}
NO_FEED_INPUT = {"stock_core.jobs.clock", "stock_core.jobs.check_links"}  # 不读 feed 数据的入口


def load(path: Path) -> dict:
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    # PyYAML 把裸 `on` 解析成 True
    if True in data:
        data["on"] = data.pop(True)
    return data


def workflows() -> dict[str, dict]:
    return {p.name: load(p) for p in sorted(WORKFLOWS.glob("*.yml"))}


def triggers(wf: dict) -> set[str]:
    on = wf.get("on", {})
    if isinstance(on, str):
        return {on}
    if isinstance(on, list):
        return set(on)
    return set(on)


def steps(job: dict) -> list[dict]:
    return job.get("steps") or []


def run_scripts(wf: dict):
    for job_name, job in (wf.get("jobs") or {}).items():
        for step in steps(job):
            if "run" in step:
                yield job_name, job, step, step["run"]


def shell_commands(script: str):
    """把脚本粗略切成命令(按换行、&&、||、;、| 分割),返回词元列表。"""
    joined = script.replace("\\\n", " ")
    for line in joined.splitlines():
        line = line.split(" #", 1)[0].strip()
        if not line or line.startswith("#"):
            continue
        for segment in re.split(r"&&|\|\||;|\|", line):
            try:
                tokens = shlex.split(segment, comments=True)
            except ValueError:
                tokens = segment.split()
            if tokens:
                yield tokens


def broad_git_add(script: str) -> list[str]:
    hits = []
    for tokens in shell_commands(script):
        for i in range(len(tokens) - 1):
            if tokens[i] == "git" and tokens[i + 1] == "add":
                args = tokens[i + 2 :]
                for arg in args:
                    if arg in BROAD_ADD_FLAGS or BROAD_PATHSPECS.match(arg):
                        hits.append(" ".join(tokens[i:]))
                        break
    return hits


def python_module(tokens: list[str]) -> str:
    """`python -m a.b.c …` 里的 a.b.c;不是这种命令就返回空串。"""
    return tokens[tokens.index("-m") + 1] if "-m" in tokens[:-1] else ""


def job_permissions(wf: dict, job: dict):
    return job.get("permissions", wf.get("permissions"))


def can_write_contents(perms) -> bool:
    if perms == "write-all":
        return True
    return isinstance(perms, dict) and perms.get("contents") == "write"


class WorkflowPolicyTests(unittest.TestCase):
    def setUp(self) -> None:
        self.wfs = workflows()
        self.assertTrue(self.wfs, "没有找到任何工作流")

    def test_permissions_are_explicit_and_never_write_all(self) -> None:
        for name, wf in self.wfs.items():
            with self.subTest(workflow=name):
                self.assertIn("permissions", wf, "必须在顶层显式声明 permissions")
                self.assertNotEqual(wf["permissions"], "write-all")
                for job_name, job in wf["jobs"].items():
                    self.assertNotEqual(job.get("permissions"), "write-all", job_name)

    def test_no_broad_feed_staging(self) -> None:
        for name, wf in self.wfs.items():
            for job_name, _, step, script in run_scripts(wf):
                with self.subTest(workflow=name, job=job_name, step=step.get("name")):
                    self.assertEqual(broad_git_add(script), [], "禁止宽泛暂存,请逐个列出路径")

    def test_pull_request_target_treats_submission_as_data(self) -> None:
        for name, wf in self.wfs.items():
            if "pull_request_target" not in triggers(wf):
                continue
            for job_name, job in wf["jobs"].items():
                cond = str(job.get("if", ""))
                if "pull_request_target" not in cond:
                    continue
                with self.subTest(workflow=name, job=job_name):
                    perms = job_permissions(wf, job)
                    self.assertEqual(perms, {"contents": "read"}, "PR 校验任务只能有 contents: read")
                    for step in steps(job):
                        uses = step.get("uses", "")
                        if uses.startswith("actions/checkout@"):
                            with_ = step.get("with") or {}
                            self.assertFalse(with_.get("persist-credentials", True), "checkout 不能保留凭据")
                            if "head" in str(with_.get("ref", "")):
                                self.assertEqual(with_.get("path"), "submission", "PR head 只能检出到 submission/")
                        self.assertNotEqual(step.get("working-directory"), "submission")
                        for tokens in shell_commands(step.get("run", "")):
                            for i, tok in enumerate(tokens[:-1]):
                                if tok in SHELL_INTERPRETERS:
                                    self.assertFalse(
                                        "submission/" in tokens[i + 1] and not tokens[i + 1].startswith("-"),
                                        f"不能执行 PR 中的文件: {' '.join(tokens)}",
                                    )

    def test_dependabot_merge_requires_green_ci_and_pins_sha(self) -> None:
        merging = {
            name: wf
            for name, wf in self.wfs.items()
            if any("/merge" in script for _, _, _, script in run_scripts(wf)) and "dependabot" in name
        }
        self.assertEqual(set(merging), {"dependabot-merge.yml"})
        wf = merging["dependabot-merge.yml"]
        self.assertEqual(triggers(wf), {"workflow_run"})
        self.assertEqual(wf["on"]["workflow_run"]["workflows"], ["CI"])
        self.assertEqual(wf["permissions"], {})
        job = wf["jobs"]["merge"]
        cond = job["if"]
        for required in (
            "github.event.workflow_run.conclusion == 'success'",
            "github.event.workflow_run.event == 'pull_request'",
            "github.event.workflow_run.actor.login == 'dependabot[bot]'",
            "github.event.workflow_run.triggering_actor.login == 'dependabot[bot]'",
            "github.event.workflow_run.head_repository.full_name == github.repository",
        ):
            self.assertIn(required, cond)
        self.assertFalse(any(s.get("uses", "").startswith("actions/checkout@") for s in steps(job)), "不能检出 PR 代码")
        script = "\n".join(s.get("run", "") for s in steps(job))
        self.assertIn('-f sha="$HEAD_SHA"', script)
        self.assertIn('.head.sha == env.HEAD_SHA', script)

    def test_feed_data_only_reaches_the_data_branch(self) -> None:
        """feed 数据只能经 stock_core.feed.publish 进入 data 分支;main 只接受 inbox 清理,live 只接受盘中快照。"""
        for name, wf in self.wfs.items():
            for job_name, _, step, script in run_scripts(wf):
                for tokens in shell_commands(script):
                    if "push" not in tokens or "git" not in tokens:
                        continue
                    target = tokens[-1]
                    with self.subTest(workflow=name, job=job_name, step=step.get("name"), cmd=" ".join(tokens)):
                        if target in {"live"} or target.endswith(":live"):
                            continue
                        self.assertEqual(name, "feed-validate.yml", "只有 feed-validate 的 inbox 清理可以推送 main")
                        self.assertEqual(target, "HEAD:refs/heads/main")
                        self.assertIn('rm --quiet --ignore-unmatch -- "${files[@]}"', script)

    def test_jobs_fetch_feed_data_before_running(self) -> None:
        """漏了这一步任务照样是绿的,只是读到空数据:2026-12-14 至 12-31 的盘中快照因此全部为空。"""
        checked = 0
        for name, wf in self.wfs.items():
            for job_name, job in wf["jobs"].items():
                ready = False
                for step in steps(job):
                    if step.get("uses") == "./.github/actions/prepare":
                        ready = ready or str((step.get("with") or {}).get("feed", "true")) != "false"
                    for tokens in shell_commands(step.get("run", "")):
                        module = python_module(tokens)
                        if module == "stock_core.feed.publish" and "checkout" in tokens:
                            ready = True
                        elif module.startswith(("stock_core.jobs.", "stock_core.research.")) and module not in NO_FEED_INPUT:
                            checked += 1
                            with self.subTest(workflow=name, job=job_name, module=module):
                                self.assertTrue(ready, "先用 prepare 或 `stock_core.feed.publish checkout` 取 data 分支的数据")
        self.assertGreater(checked, 10, "没有识别到任务命令,检查写法是否变了")

    def test_jobs_without_dependencies_only_import_the_standard_library(self) -> None:
        """prepare 里 deps: "false" 的任务没有第三方包;多引用一个模块,到定时运行那一刻才会失败。"""
        entries: dict[str, str] = {}
        for name, wf in self.wfs.items():
            for job_name, job in wf["jobs"].items():
                installed = False
                for step in steps(job):
                    if step.get("uses") == "./.github/actions/prepare":
                        installed = installed or str((step.get("with") or {}).get("deps", "true")) != "false"
                    for tokens in shell_commands(step.get("run", "")):
                        module = python_module(tokens)
                        installed = installed or (module == "pip" and "install" in tokens)
                        if module.startswith("stock_core.") and not installed:
                            entries.setdefault(module, f"{name} 的 {job_name}")
        self.assertGreater(len(entries), 5, "没有识别到任务命令,检查写法是否变了")
        for module, where in entries.items():
            with self.subTest(module=module, job=where):
                # -S 不加载 site-packages,等于一个没有装过任何包的 Python
                done = subprocess.run([sys.executable, "-S", "-c", f"import {module}"], cwd=ROOT, capture_output=True, text=True)
                self.assertEqual(done.returncode, 0, f"{where} 没有安装依赖:{done.stderr.strip().splitlines()[-1:]}")

    def test_read_only_checkouts_do_not_persist_credentials(self) -> None:
        for name, wf in self.wfs.items():
            for job_name, job in wf["jobs"].items():
                if can_write_contents(job_permissions(wf, job)):
                    continue
                for step in steps(job):
                    if step.get("uses", "").startswith("actions/checkout@"):
                        with self.subTest(workflow=name, job=job_name):
                            self.assertFalse(
                                (step.get("with") or {}).get("persist-credentials", True),
                                "只读任务的 checkout 必须设置 persist-credentials: false",
                            )


class DetectorTests(unittest.TestCase):
    def test_broad_git_add_detector(self) -> None:
        for script in (
            "git add feed",
            "git add feed/",
            "git add -A",
            "cd x && git add .",
            "git add --all -- feed",
            "git add -u",
            "git add feed/*",
        ):
            with self.subTest(script=script):
                self.assertTrue(broad_git_add(script))
        for script in (
            "git add feed/health.json",
            "git add -f feed/intraday/latest.json",
            "git add -- docs/study-*.md stock_core/research/sp600_universe.json",
            'git add "$path"',
        ):
            with self.subTest(script=script):
                self.assertFalse(broad_git_add(script))


if __name__ == "__main__":
    unittest.main()
