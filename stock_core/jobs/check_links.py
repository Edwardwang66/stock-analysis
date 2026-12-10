#!/usr/bin/env python3
"""检查仓库内 Markdown 的相对链接:目标文件存在、锚点存在、不指向仓库外。

用法: python -m stock_core.jobs.check_links [文件 ...]
不带参数时检查 git 跟踪的全部 Markdown(跳过 feed/ 下的生成数据)。
"""
from __future__ import annotations

from stock_core.paths import REPO_ROOT
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = REPO_ROOT
GENERATED_PREFIXES = ("feed/", "frontend/public/feed/")
FENCE_RE = re.compile(r"^\s{0,3}(`{3,}|~{3,})")
INLINE_CODE_RE = re.compile(r"(`+)[^`\n]*?\1")
LINK_RE = re.compile(r"!?\[[^\]\n]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
HEADING_RE = re.compile(r"^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$")


def tracked_markdown(root: Path) -> list[Path]:
    out = subprocess.run(
        ["git", "ls-files", "-z", "--", "*.md"], cwd=root, check=True, capture_output=True, text=True
    ).stdout
    keep = []
    for rel in filter(None, out.split("\0")):
        if rel.startswith(GENERATED_PREFIXES) and not rel.endswith("README.md"):
            continue
        keep.append(root / rel)
    return keep


def prose_lines(text: str, *, keep_inline_code: bool = False) -> list[str]:
    """返回去掉代码块(以及默认去掉行内代码)后的行,保持行号。"""
    lines, fence = [], None
    for line in text.splitlines():
        m = FENCE_RE.match(line)
        if fence is None and m:
            fence = m.group(1)[0]
            lines.append("")
        elif fence is not None:
            if m and m.group(1)[0] == fence:
                fence = None
            lines.append("")
        else:
            lines.append(line if keep_inline_code else INLINE_CODE_RE.sub("", line))
    return lines


def slug(heading: str) -> str:
    text = re.sub(r"<[^>]+>", "", heading)
    text = re.sub(r"`([^`]*)`", r"\1", text).strip().lower()
    text = re.sub(r"[^\w\- ]", "", text)
    return text.replace(" ", "-")


def anchors(path: Path) -> set[str]:
    seen: dict[str, int] = {}
    result = set()
    for line in prose_lines(path.read_text(encoding="utf-8"), keep_inline_code=True):
        m = HEADING_RE.match(line)
        if not m:
            continue
        base = slug(m.group(1))
        n = seen.get(base, 0)
        seen[base] = n + 1
        result.add(base if n == 0 else f"{base}-{n}")
    return result


def check_file(root: Path, source: Path) -> list[str]:
    errors = []
    rel_source = source.relative_to(root).as_posix()
    for lineno, line in enumerate(prose_lines(source.read_text(encoding="utf-8")), 1):
        for m in LINK_RE.finditer(line):
            raw = m.group(1).strip("<>")
            parts = urlsplit(raw)
            if parts.scheme or parts.netloc:
                continue
            target = (source.parent / unquote(parts.path)).resolve() if parts.path else source
            where = f"{rel_source}:{lineno}: {raw}"
            if root != target and root not in target.parents:
                errors.append(f"{where} 指向仓库外")
            elif not target.exists():
                errors.append(f"{where} 目标不存在")
            elif parts.fragment and target.suffix == ".md" and unquote(parts.fragment).lower() not in anchors(target):
                errors.append(f"{where} 锚点不存在")
    return errors


def main(argv: list[str]) -> int:
    root = ROOT.resolve()
    files = [Path(a).resolve() for a in argv] if argv else tracked_markdown(root)
    errors = [e for f in files for e in check_file(root, f)]
    for e in errors:
        print(e)
    print(f"检查 {len(files)} 个 Markdown 文件,{len(errors)} 个失效链接")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
