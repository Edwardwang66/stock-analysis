"""工作流里调用的每个 Python 入口都必须存在、可导入,并且能作为 `python -m` 运行。"""
from __future__ import annotations

import importlib
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODULE_RE = re.compile(r"python -m (stock_core(?:\.\w+)+)")
IMPORT_RE = re.compile(r'python -c "import ([^"]+)"')


def workflow_modules() -> dict[str, set[str]]:
    found: dict[str, set[str]] = {}
    for path in sorted((ROOT / ".github" / "workflows").glob("*.yml")):
        text = path.read_text(encoding="utf-8")
        for mod in MODULE_RE.findall(text):
            found.setdefault(mod, set()).add(path.name)
        for group in IMPORT_RE.findall(text):
            for mod in (m.strip() for m in group.split(",")):
                if mod.startswith("stock_core"):
                    found.setdefault(mod, set()).add(path.name)
    return found


class EntrypointTests(unittest.TestCase):
    def test_every_workflow_entrypoint_imports(self) -> None:
        modules = workflow_modules()
        self.assertGreater(len(modules), 15)
        for mod, users in sorted(modules.items()):
            with self.subTest(module=mod, workflows=sorted(users)):
                importlib.import_module(mod)

    def test_modules_run_with_dash_m_have_a_main_guard(self) -> None:
        for path in sorted((ROOT / ".github" / "workflows").glob("*.yml")):
            for mod in MODULE_RE.findall(path.read_text(encoding="utf-8")):
                source = (ROOT / (mod.replace(".", "/") + ".py")).read_text(encoding="utf-8")
                with self.subTest(module=mod, workflow=path.name):
                    self.assertIn('if __name__ == "__main__":', source)

    def test_no_workflow_references_the_old_layout(self) -> None:
        for path in sorted((ROOT / ".github" / "workflows").glob("*.yml")):
            text = path.read_text(encoding="utf-8")
            for old in ("python scripts/", "scripts/tests/", "backtest/", "backend/", "PYTHONPATH=backtest"):
                with self.subTest(workflow=path.name, old=old):
                    self.assertNotIn(old, text)


if __name__ == "__main__":
    unittest.main()
