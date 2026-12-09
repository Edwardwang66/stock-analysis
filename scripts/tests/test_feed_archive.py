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

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import feed_archive  # noqa: E402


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

    def test_nothing_to_archive(self) -> None:
        self.assertEqual(feed_archive.main(["pack", "--root", str(self.root), "--out", str(self.out), "--today", "2026-06-01"]), 0)
        self.assertEqual(json.loads((self.out / "pack.json").read_text())["entries"], [])


if __name__ == "__main__":
    unittest.main()
