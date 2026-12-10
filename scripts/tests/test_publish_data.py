#!/usr/bin/env python3
"""publish_data.py 的端到端测试:本地裸仓库扮演 origin,data 分支为孤儿分支。"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import publish_data  # noqa: E402

GIT_ENV = {
    "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com",
    "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com",
}


def run(cwd: Path, *args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=cwd, check=True, text=True, capture_output=True, env={**os.environ, **GIT_ENV}
    ).stdout


def write(path: Path, obj: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj), encoding="utf-8")


def report(rid: str, at: str) -> dict:
    return {"id": rid, "kind": "routine", "produced_at": at, "producer": {"name": "test"}}


class PublishDataTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.remote = base / "remote.git"
        run(base, "init", "--quiet", "--bare", "-b", "main", str(self.remote))
        # main:代码与 schema
        seed = base / "seed"
        run(base, "clone", "--quiet", str(self.remote), str(seed))
        write(seed / "feed" / "schema" / "report.schema.json", {"main": True})
        (seed / "feed" / "README.md").write_text("main readme", encoding="utf-8")
        run(seed, "add", "-A")
        run(seed, "commit", "--quiet", "-m", "main")
        run(seed, "push", "--quiet", "origin", "HEAD:main")
        # data:孤儿分支,只有数据
        run(seed, "checkout", "--quiet", "--orphan", "data")
        run(seed, "rm", "--quiet", "-rf", ".")
        write(seed / "feed" / "reports" / "old.json", report("old-report", "2026-12-01T00:00:00Z"))
        write(seed / "feed" / "schema" / "report.schema.json", {"stale-copy": True})
        write(seed / "feed" / "market" / "history.json", [1])
        run(seed, "add", "-A")
        run(seed, "commit", "--quiet", "-m", "data")
        run(seed, "push", "--quiet", "origin", "HEAD:data")
        self.seed = seed
        # 工作区:writer 的 main 检出
        self.ws = base / "ws"
        run(base, "clone", "--quiet", "--branch", "main", str(self.remote), str(self.ws))
        self.env = {"FEED_REPO_ROOT": str(self.ws)}

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def data_file(self, rel: str) -> str | None:
        out = subprocess.run(
            ["git", "--git-dir", str(self.remote), "show", f"data:{rel}"], text=True, capture_output=True
        )
        return out.stdout if out.returncode == 0 else None

    def data_log(self) -> list[str]:
        return run(self.remote, "log", "--format=%s", "data").splitlines()

    def call(self, *argv: str) -> int:
        old = os.environ.copy()
        os.environ.update(self.env)
        try:
            return publish_data.main(list(argv))
        finally:
            os.environ.clear()
            os.environ.update(old)

    def test_checkout_overlays_data_but_keeps_code_owned_files(self) -> None:
        self.assertEqual(self.call("checkout"), 0)
        self.assertTrue((self.ws / "feed" / "reports" / "old.json").exists())
        self.assertEqual(json.loads((self.ws / "feed" / "schema" / "report.schema.json").read_text()), {"main": True})
        self.assertEqual(run(self.ws, "diff", "--cached", "--name-only"), "")

    def test_checkout_removes_files_absent_from_data_so_directory_publish_cannot_resurrect_them(self) -> None:
        # main 的旧副本里还有一个已从 data 归档删除的文件
        write(self.ws / "feed" / "screener" / "2026-06-09.json", {"archived": True})
        run(self.ws, "add", "-A")
        run(self.ws, "commit", "--quiet", "-m", "stale copy on main")
        write(self.seed / "feed" / "screener" / "latest.json", {"v": 1})
        run(self.seed, "add", "-A")
        run(self.seed, "commit", "--quiet", "-m", "screener on data")
        run(self.seed, "push", "--quiet", "origin", "HEAD:data")
        self.assertEqual(self.call("checkout"), 0)
        self.assertFalse((self.ws / "feed" / "screener" / "2026-06-09.json").exists())
        self.assertTrue((self.ws / "feed" / "README.md").exists())
        write(self.ws / "feed" / "screener" / "latest.json", {"v": 2})
        self.assertEqual(self.call("publish", "-m", "screener", "feed/screener"), 0)
        self.assertIsNone(self.data_file("feed/screener/2026-06-09.json"))
        self.assertEqual(json.loads(self.data_file("feed/screener/latest.json")), {"v": 2})

    def test_publish_explicit_paths_and_deletion(self) -> None:
        self.call("checkout")
        write(self.ws / "feed" / "market" / "history.json", [1, 2])
        (self.ws / "feed" / "reports" / "old.json").unlink()
        rc = self.call("publish", "-m", "market: test", "--author", "market[bot]",
                       "feed/market/history.json", "feed/reports/old.json", "feed/reports/never-existed.json")
        self.assertEqual(rc, 0)
        self.assertEqual(json.loads(self.data_file("feed/market/history.json")), [1, 2])
        self.assertIsNone(self.data_file("feed/reports/old.json"))
        self.assertEqual(self.data_log()[0], "market: test")
        # main 未被触碰
        self.assertEqual(run(self.remote, "log", "--format=%s", "main").splitlines(), ["main"])

    def test_no_change_makes_no_commit(self) -> None:
        self.call("checkout")
        self.assertEqual(self.call("publish", "-m", "noop", "feed/market/history.json"), 0)
        self.assertEqual(self.data_log(), ["data"])

    def test_rejects_paths_outside_feed_or_code_owned(self) -> None:
        (self.ws / "secret.txt").write_text("x")
        self.assertEqual(self.call("publish", "-m", "x", "secret.txt"), 1)
        self.assertEqual(self.call("publish", "-m", "x", "feed/schema/report.schema.json"), 1)
        self.assertEqual(self.call("publish", "-m", "x", "feed/../secret.txt"), 1)
        self.assertEqual(self.data_log(), ["data"])

    def test_manifest_paths_are_published(self) -> None:
        self.call("checkout")
        write(self.ws / "feed" / "signals" / "latest.json", {"asof": "2026-12-09"})
        manifest = Path(self.tmp.name) / "manifest.json"
        manifest.write_text(json.dumps({"schema_version": "1.0", "paths": ["feed/inbox/x.json", "feed/signals/latest.json"]}))
        self.assertEqual(self.call("publish", "-m", "routine", "--manifest", str(manifest)), 0)
        self.assertEqual(json.loads(self.data_file("feed/signals/latest.json")), {"asof": "2026-12-09"})

    def test_missing_manifest_means_nothing_to_publish(self) -> None:
        self.assertEqual(self.call("publish", "-m", "x", "--manifest", "/nonexistent/manifest.json"), 0)
        self.assertEqual(self.data_log(), ["data"])

    def test_race_retries_on_new_tip_and_rebuilds_index(self) -> None:
        self.call("checkout")
        write(self.ws / "feed" / "reports" / "mine.json", report("mine-report", "2026-12-09T01:00:00Z"))
        write(self.ws / "feed" / "index.json", {"stale": True})

        other = Path(self.tmp.name) / "other"
        run(Path(self.tmp.name), "clone", "--quiet", "--branch", "data", str(self.remote), str(other))
        real_git = publish_data.git
        state = {"raced": False}

        def racing_git(repo, *args, **kwargs):
            if args and args[0] == "push" and not state["raced"]:
                state["raced"] = True
                write(other / "feed" / "reports" / "theirs.json", report("their-report", "2026-12-09T00:30:00Z"))
                run(other, "add", "-A")
                run(other, "commit", "--quiet", "-m", "other writer")
                run(other, "push", "--quiet", "origin", "HEAD:data")
            return real_git(repo, *args, **kwargs)

        publish_data.git = racing_git
        old_sleep = publish_data.time.sleep
        publish_data.time.sleep = lambda s: None
        try:
            rc = self.call("publish", "-m", "routine: mine", "feed/reports/mine.json", "feed/index.json")
        finally:
            publish_data.git = real_git
            publish_data.time.sleep = old_sleep
        self.assertEqual(rc, 0)
        self.assertEqual(self.data_log()[:2], ["routine: mine", "other writer"])
        index = json.loads(self.data_file("feed/index.json"))
        ids = {r["id"] for r in index["reports"]}
        self.assertEqual(ids, {"old-report", "their-report", "mine-report"})
        self.assertIsNotNone(self.data_file("feed/reports/theirs.json"))

    def test_directory_publishes_only_changed_files_and_never_clobbers(self) -> None:
        # data 上 screener 目录原有两个文件
        write(self.seed / "feed" / "screener" / "latest.json", {"v": 1})
        (self.seed / "feed" / "screener" / "analysis-2026-12-09.md").write_text("v1", encoding="utf-8")
        run(self.seed, "add", "-A")
        run(self.seed, "commit", "--quiet", "-m", "screener seed")
        run(self.seed, "push", "--quiet", "origin", "HEAD:data")
        self.call("checkout")
        # 另一个写入方在本任务运行期间更新了 analysis md
        (self.seed / "feed" / "screener" / "analysis-2026-12-09.md").write_text("v2-by-openclaw", encoding="utf-8")
        run(self.seed, "commit", "--quiet", "-am", "openclaw")
        run(self.seed, "push", "--quiet", "origin", "HEAD:data")
        # 本任务只改了 latest.json,并新增一个存档
        write(self.ws / "feed" / "screener" / "latest.json", {"v": 2})
        write(self.ws / "feed" / "screener" / "2026-12-09.json", {"v": 2})
        out = Path(self.tmp.name) / "gh_output"
        self.env["GITHUB_OUTPUT"] = str(out)
        self.assertEqual(self.call("publish", "-m", "screener", "feed/screener"), 0)
        self.assertEqual(json.loads(self.data_file("feed/screener/latest.json")), {"v": 2})
        self.assertIsNotNone(self.data_file("feed/screener/2026-12-09.json"))
        self.assertEqual(self.data_file("feed/screener/analysis-2026-12-09.md"), "v2-by-openclaw")
        self.assertIn("published=true", out.read_text())
        # 再跑一次:无变化
        self.assertEqual(self.call("publish", "-m", "screener again", "feed/screener"), 0)
        self.assertIn("published=false", out.read_text().splitlines()[-1])

    def test_directory_without_checkout_is_rejected(self) -> None:
        write(self.ws / "feed" / "funds" / "x.json", {"a": 1})
        self.assertEqual(self.call("publish", "-m", "funds", "feed/funds"), 1)

    def test_whole_feed_is_rejected(self) -> None:
        self.call("checkout")
        self.assertEqual(self.call("publish", "-m", "all", "feed"), 1)

    def test_sync_refuses_when_workspace_is_older(self) -> None:
        write(self.seed / "feed" / "index.json", {"updated_at": "2026-12-09T10:00:00Z"})
        run(self.seed, "add", "-A")
        run(self.seed, "commit", "--quiet", "-m", "newer data")
        run(self.seed, "push", "--quiet", "origin", "HEAD:data")
        write(self.ws / "feed" / "index.json", {"updated_at": "2026-12-08T10:00:00Z"})
        self.assertEqual(self.call("sync"), 1)
        self.assertEqual(self.data_log()[0], "newer data")

    def test_sync_mirrors_feed_without_code_owned_paths(self) -> None:
        # main 上的 feed 比 data 新:新增、修改、删除都应镜像过去;data 独有目录保留
        write(self.seed / "feed" / "studies" / "study-pbo-2026-12-01.md", "keep")
        run(self.seed, "add", "-A")
        run(self.seed, "commit", "--quiet", "-m", "studies")
        run(self.seed, "push", "--quiet", "origin", "HEAD:data")
        write(self.ws / "feed" / "market" / "history.json", [9])
        write(self.ws / "feed" / "funds" / "x.json", {"a": 1})
        self.assertEqual(self.call("sync"), 0)
        self.assertEqual(json.loads(self.data_file("feed/market/history.json")), [9])
        self.assertIsNotNone(self.data_file("feed/funds/x.json"))
        self.assertIsNone(self.data_file("feed/reports/old.json"))
        # data 上原有的 schema 副本不被 main 覆盖,也不被删除
        self.assertEqual(json.loads(self.data_file("feed/schema/report.schema.json")), {"stale-copy": True})
        self.assertIsNotNone(self.data_file("feed/index.json"))
        self.assertEqual(json.loads(self.data_file("feed/studies/study-pbo-2026-12-01.md")), "keep")


if __name__ == "__main__":
    unittest.main()
