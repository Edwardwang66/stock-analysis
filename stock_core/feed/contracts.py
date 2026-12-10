"""feed 各文件的结构契约:按 feed/schema/families.json 用 JSON Schema 校验。

每个家族一份 schema(feed/schema/<名字>.schema.json),前端类型由同一批 schema 生成
(frontend/scripts/gen-feed-types.mjs),所以生产者写错字段时,审计和前端类型检查都会发现。
报告(reports/*.json)另有更严格的校验,见 stock_core/feed/validate.py。

用法: python -m stock_core.feed.contracts          # 校验工作区 feed/ 下的全部文件
"""
from __future__ import annotations

import glob
import json
import os
from functools import lru_cache

from jsonschema import Draft202012Validator

from . import lib as fl

SCHEMA_DIR = os.path.join(fl.REPO_ROOT, "feed", "schema")


def families() -> list[dict]:
    with open(os.path.join(SCHEMA_DIR, "families.json"), encoding="utf-8") as fh:
        return json.load(fh)["families"]


@lru_cache(maxsize=None)
def validator(schema_file: str) -> Draft202012Validator:
    with open(os.path.join(SCHEMA_DIR, schema_file), encoding="utf-8") as fh:
        schema = json.load(fh)
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


def _where(error) -> str:
    return "/".join(str(part) for part in error.absolute_path) or "(根)"


def check_file(schema_file: str, path: str, limit: int = 3) -> list[str]:
    """返回这个文件的前几条违约说明;读不出 JSON 也算违约。"""
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError) as e:
        return [f"无法读取: {e}"]
    errors = sorted(validator(schema_file).iter_errors(data), key=lambda e: list(map(str, e.absolute_path)))
    return [f"{_where(e)}: {e.message[:160]}" for e in errors[:limit]]


def check_feed(feed_dir: str | None = None) -> list[dict]:
    """校验 feed 目录下属于各家族的文件。返回 [{family, checked, failed: [{file, errors}]}]。

    目录里没有的文件直接跳过:只在 live 分支上的文件、已归档的历史文件都属于这种情况。
    """
    feed_dir = feed_dir or fl.FEED
    out = []
    for family in families():
        paths = sorted({p for pattern in family["files"] for p in glob.glob(os.path.join(feed_dir, pattern))})
        failed = []
        for path in paths:
            errors = check_file(family["schema"], path)
            if errors:
                failed.append({"file": os.path.relpath(path, feed_dir), "errors": errors})
        out.append({"family": family["schema"].removesuffix(".schema.json"), "checked": len(paths), "failed": failed})
    return out


def main() -> int:
    results = check_feed()
    bad = 0
    for r in results:
        mark = "✗" if r["failed"] else ("✓" if r["checked"] else "·")
        print(f"  {mark} {r['family']:22s} {r['checked']:4d} 个文件" + (f",{len(r['failed'])} 个不符合" if r["failed"] else ""))
        for f in r["failed"][:5]:
            bad += 1
            print(f"      {f['file']}: {f['errors'][0]}")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
