#!/usr/bin/env python3
from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import check_links  # noqa: E402


class CheckLinksTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name).resolve()
        (self.root / "docs").mkdir()
        (self.root / "docs" / "a.md").write_text(
            "# 标题 A\n\n## Two Words\n\n## Two Words\n\n## 写入：只经过 `scripts/x_y.py`\n", encoding="utf-8"
        )

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def check(self, body: str) -> list[str]:
        src = self.root / "README.md"
        src.write_text(body, encoding="utf-8")
        return check_links.check_file(self.root, src)

    def test_valid_links_pass(self) -> None:
        body = (
            "[a](docs/a.md) [h](docs/a.md#two-words) [dup](docs/a.md#two-words-1) "
            "[zh](docs/a.md#标题-a) [code](docs/a.md#写入只经过-scriptsx_ypy) "
            "[ext](https://example.com) [self](#top)\n# top\n"
        )
        self.assertEqual(self.check(body), [])

    def test_missing_file_and_anchor_fail(self) -> None:
        errors = self.check("[x](docs/missing.md)\n[y](docs/a.md#nope)\n")
        self.assertEqual(len(errors), 2)
        self.assertIn("目标不存在", errors[0])
        self.assertIn("锚点不存在", errors[1])

    def test_outside_root_fails(self) -> None:
        self.assertIn("仓库外", self.check("[x](../../etc/passwd)\n")[0])

    def test_code_is_ignored(self) -> None:
        self.assertEqual(self.check("`[x](nope.md)`\n\n```\n[y](nope.md)\n```\n"), [])


if __name__ == "__main__":
    unittest.main()
