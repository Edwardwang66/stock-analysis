#!/usr/bin/env python3
from __future__ import annotations

import json
import shutil
import sys
import tarfile
import tempfile
import unittest
from datetime import date
from pathlib import Path

from stock_core.feed import archive as feed_archive  # noqa: E402


def report(rid: str, at: str) -> dict:
    return {"id": rid, "kind": "routine", "produced_at": at, "producer": {"name": "t"}}


class FeedArchiveTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / "repo"
        reports = self.root / "feed" / "reports"
        reports.mkdir(parents=True)
        screener = self.root / "feed" / "screener"
        screener.mkdir(parents=True)
        for name, at in [
            ("hl-monitor-2026-10-30T0010Z.json", "2026-10-30T00:10:00Z"),
            ("hl-monitor-2026-11-02T0010Z.json", "2026-11-02T00:10:00Z"),
            ("hl-monitor-2026-11-30T0010Z.json", "2026-11-30T00:10:00Z"),
            ("routine-2026-10-15T1400Z.json", "2026-10-15T14:00:00Z"),
            ("routine-2026-11-20T1400Z.json", "2026-11-20T14:00:00Z"),
            ("study-pbo-2026-06-10T0000Z.json", "2026-06-10T00:00:00Z"),
        ]:
            (reports / name).write_text(json.dumps(report(name[:-5], at)))
        (screener / "2026-08-01.json").write_text("{}")
        (screener / "analysis-close-2026-08-02.md").write_text("x")
        (screener / "latest.json").write_text("{}")
        self.out = Path(self.tmp.name) / "out"

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_plan_archives_whole_months_beyond_retention(self) -> None:
        groups = feed_archive.plan(self.root, date(2026, 12, 9))
        # hl-monitor 保留 14 天 → 截止 2026-11-01:10 月归档,11 月保留
        self.assertEqual(groups[("2026-10", "hl-monitor")], ["feed/reports/hl-monitor-2026-10-30T0010Z.json"])
        self.assertNotIn(("2026-11", "hl-monitor"), groups)
        # routine 保留 30 天 → 截止 2026-11-01
        self.assertEqual(groups[("2026-10", "routine")], ["feed/reports/routine-2026-10-15T1400Z.json"])
        # screener 保留 90 天 → 截止 2026-09-01
        self.assertEqual(groups[("2026-08", "screener-daily")], ["feed/screener/2026-08-01.json"])
        self.assertEqual(groups[("2026-08", "screener-analysis")], ["feed/screener/analysis-close-2026-08-02.md"])
        flat = [f for files in groups.values() for f in files]
        self.assertFalse(any("study-pbo" in f or "latest.json" in f for f in flat))

    def pack(self) -> dict:
        self.assertEqual(feed_archive.main(["pack", "--root", str(self.root), "--out", str(self.out), "--today", "2026-12-09"]), 0)
        return json.loads((self.out / "pack.json").read_text())

    def prune(self, downloaded: Path) -> int:
        return feed_archive.main([
            "prune", "--root", str(self.root), "--manifest", str(self.out / "pack.json"),
            "--downloaded", str(downloaded), "--repo", "o/r", "--touched", str(self.out / "touched.txt"),
        ])

    def test_pack_then_verified_prune(self) -> None:
        manifest = self.pack()
        self.assertEqual(len(manifest["entries"]), 4)
        hl = next(e for e in manifest["entries"] if e["family"] == "hl-monitor")
        with tarfile.open(self.out / hl["asset"]) as tar:
            self.assertEqual(tar.getnames(), hl["files"])
        downloaded = Path(self.tmp.name) / "dl"
        shutil.copytree(self.out, downloaded)
        self.assertEqual(self.prune(downloaded), 0)
        self.assertFalse((self.root / hl["files"][0]).exists())
        self.assertTrue((self.root / "feed/reports/hl-monitor-2026-11-30T0010Z.json").exists())
        archive = json.loads((self.root / "feed/archive/index.json").read_text())
        self.assertEqual(len(archive["archives"]), 4)
        self.assertTrue(archive["archives"][0]["url"].startswith("https://github.com/o/r/releases/download/feed-archive-"))
        index = json.loads((self.root / "feed/index.json").read_text())
        self.assertEqual(index["stats"]["archived_reports"], 2)
        self.assertEqual(index["stats"]["total_reports"], 4)
        touched = (self.out / "touched.txt").read_text().split()
        self.assertIn("feed/archive/index.json", touched)
        self.assertIn("feed/index.json", touched)
        self.assertIn(hl["files"][0], touched)

    def test_merge_keeps_members_of_an_existing_asset(self) -> None:
        first = self.pack()
        hl = next(e for e in first["entries"] if e["family"] == "hl-monitor")
        existing = Path(self.tmp.name) / "existing"
        existing.mkdir()
        shutil.copy(self.out / hl["asset"], existing / hl["asset"])
        # 第一次归档后原文件被删;之后同一月份又出现一份迟到的报告
        (self.root / hl["files"][0]).unlink()
        late = "feed/reports/hl-monitor-2026-10-31T2310Z.json"
        (self.root / late).write_text(json.dumps(report("late", "2026-10-31T23:10:00Z")))
        second = self.pack()
        entry = next(e for e in second["entries"] if e["family"] == "hl-monitor")
        self.assertEqual(entry["files"], [late])
        rc = feed_archive.main(["merge", "--manifest", str(self.out / "pack.json"), "--out", str(self.out), "--existing", str(existing)])
        self.assertEqual(rc, 0)
        merged = next(e for e in json.loads((self.out / "pack.json").read_text())["entries"] if e["family"] == "hl-monitor")
        self.assertEqual(merged["files"], sorted([hl["files"][0], late]))
        self.assertEqual(merged["count"], 2)
        with tarfile.open(self.out / merged["asset"]) as tar:
            self.assertEqual(tar.getnames(), merged["files"])
        self.assertEqual(feed_archive.sha256(self.out / merged["asset"]), merged["sha256"])
        downloaded = Path(self.tmp.name) / "dl2"
        shutil.copytree(self.out, downloaded)
        self.assertEqual(self.prune(downloaded), 0)
        self.assertFalse((self.root / late).exists())

    def test_checksum_mismatch_deletes_nothing(self) -> None:
        manifest = self.pack()
        downloaded = Path(self.tmp.name) / "dl"
        shutil.copytree(self.out, downloaded)
        (downloaded / manifest["entries"][0]["asset"]).write_bytes(b"corrupt")
        self.assertEqual(self.prune(downloaded), 1)
        for e in manifest["entries"]:
            for rel in e["files"]:
                self.assertTrue((self.root / rel).exists(), rel)
        self.assertFalse((self.root / "feed/archive/index.json").exists())

    def test_missing_download_deletes_nothing(self) -> None:
        self.pack()
        empty = Path(self.tmp.name) / "empty"
        empty.mkdir()
        self.assertEqual(self.prune(empty), 1)
        self.assertTrue((self.root / "feed/reports/routine-2026-10-15T1400Z.json").exists())

    def test_retired_files_are_packed_then_removed(self) -> None:
        signals = self.root / "feed" / "signals"
        signals.mkdir()
        (signals / "latest.json").write_text('{"asof": "2026-12-28"}')
        (signals / "chan-stats.json").write_text("{}")          # 仍有任务维护的文件不动
        manifest = self.pack()
        entry = next(e for e in manifest["entries"] if e["family"] == "retired")
        self.assertEqual((entry["month"], entry["files"]), ("2026-12", ["feed/signals/latest.json"]))
        downloaded = Path(self.tmp.name) / "dl"
        shutil.copytree(self.out, downloaded)
        self.assertEqual(self.prune(downloaded), 0)
        self.assertFalse((signals / "latest.json").exists())
        self.assertTrue((signals / "chan-stats.json").exists())
        self.assertIn("feed/signals/latest.json", (self.out / "touched.txt").read_text().split())
        with tarfile.open(downloaded / entry["asset"]) as tar:
            self.assertEqual(tar.extractfile("feed/signals/latest.json").read(), b'{"asof": "2026-12-28"}')
        # 移除之后再归档,不再产生 retired 这一组
        self.assertNotIn("retired", {family for _, family in feed_archive.plan(self.root, date(2027, 1, 1))})

    def test_nothing_to_archive(self) -> None:
        self.assertEqual(feed_archive.main(["pack", "--root", str(self.root), "--out", str(self.out), "--today", "2026-06-01"]), 0)
        self.assertEqual(json.loads((self.out / "pack.json").read_text())["entries"], [])


if __name__ == "__main__":
    unittest.main()
