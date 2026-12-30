#!/usr/bin/env python3
"""feed 保留期与归档(重构决策 D4:超期数据打包归档,不直接删除)。

规则按「家族」定义:文件名里带日期,日期早于「(今天 - 保留天数) 所在月的 1 号」的文件进入归档,
因此总是按整月归档,保留期是下限。每个 (月份, 家族) 打成一个固定名字的 tar.gz,重跑幂等。
已经没有任务维护的文件列在 RETIRED,下一次归档时打包进家族 retired(月份记归档当月)并移除。

子命令
  pack   --root R --out DIR [--today YYYY-MM-DD]
         在 DIR 生成 tar.gz 与 pack.json(每个附件的文件清单、SHA-256、字节数)。
  merge  --manifest pack.json --out DIR --existing DIR2
         DIR2 里若有 Release 上已存在的同名附件,把其成员并入新包并更新 pack.json;
         这样重复归档同一「月份 × 家族」时不会用较小的新包覆盖旧包。
  prune  --root R --manifest pack.json --downloaded DIR --repo OWNER/NAME --touched FILE
         先用 DIR 里重新下载的附件逐个核对 SHA-256,全部一致才删除原文件;
         然后更新 feed/archive/index.json、重建 feed/index.json,把涉及的路径写入 FILE。
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import sys
import tarfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

DATE = r"(\d{4}-\d{2}-\d{2})"
# (目录, 文件名正则, 家族, 至少保留天数)
RULES = [
    ("reports", re.compile(rf"^hl-monitor-{DATE}T\d{{4}}Z\.json$"), "hl-monitor", 14),
    ("reports", re.compile(rf"^routine-{DATE}T\d{{4}}Z\.json$"), "routine", 30),
    ("reports", re.compile(rf"^factory-local-{DATE}T\d{{4}}Z\.json$"), "factory-local", 30),
    ("screener", re.compile(rf"^{DATE}\.json$"), "screener-daily", 90),
    ("screener", re.compile(rf"^analysis-(?:[a-z]+-)?{DATE}\.md$"), "screener-analysis", 90),
]
RETIRED = [
    "signals/latest.json",      # 统计套利引擎的持仓簿;引擎 2026-12-30 停用
    "signals/event-heat.json",  # 2026-06 的旧热度榜;现在由心跳写在 live 分支的 intraday/event-heat.json
]
ARCHIVE_INDEX = "feed/archive/index.json"
INDEX = "feed/index.json"


def month_start(d: date) -> date:
    return d.replace(day=1)


def plan(root: Path, today: date) -> dict[tuple[str, str], list[str]]:
    groups: dict[tuple[str, str], list[str]] = {}
    for directory, pattern, family, keep in RULES:
        cutoff = month_start(today - timedelta(days=keep))
        folder = root / "feed" / directory
        if not folder.is_dir():
            continue
        for path in sorted(folder.iterdir()):
            m = pattern.match(path.name)
            if not m or not path.is_file() or path.is_symlink():
                continue
            d = date.fromisoformat(m.group(1))
            if d < cutoff:
                groups.setdefault((d.strftime("%Y-%m"), family), []).append(f"feed/{directory}/{path.name}")
    for rel in RETIRED:
        path = root / "feed" / rel
        if path.is_file() and not path.is_symlink():
            groups.setdefault((today.strftime("%Y-%m"), "retired"), []).append(f"feed/{rel}")
    return groups


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def asset_name(month: str, family: str) -> str:
    return f"feed-{month}-{family}.tar.gz"


def cmd_pack(root: Path, out: Path, today: date) -> int:
    out.mkdir(parents=True, exist_ok=True)
    entries = []
    for (month, family), files in sorted(plan(root, today).items()):
        name = asset_name(month, family)
        target = out / name
        with tarfile.open(target, "w:gz", format=tarfile.PAX_FORMAT) as tar:
            for rel in files:
                info = tar.gettarinfo(str(root / rel), arcname=rel)
                info.uid = info.gid = 0
                info.uname = info.gname = ""
                with (root / rel).open("rb") as fh:
                    tar.addfile(info, fh)
        entries.append({
            "month": month, "family": family, "asset": name, "release_tag": f"feed-archive-{month}",
            "files": files, "count": len(files), "bytes": target.stat().st_size, "sha256": sha256(target),
        })
        print(f"{name}: {len(files)} 个文件,{target.stat().st_size} 字节")
    (out / "pack.json").write_text(json.dumps({"entries": entries}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if not entries:
        print("没有超出保留期的文件")
    return 0


def cmd_merge(manifest: Path, out: Path, existing: Path) -> int:
    """Release 上已有同名附件时,把它的成员并入新包(同名文件以新包为准),避免上传时覆盖掉已归档内容。"""
    data = json.loads(manifest.read_text(encoding="utf-8"))
    for e in data["entries"]:
        old = existing / e["asset"]
        if not old.is_file():
            continue
        new = out / e["asset"]
        merged = out / (e["asset"] + ".merged")
        members: dict[str, tuple[tarfile.TarInfo, bytes]] = {}
        for source in (old, new):  # 后者覆盖前者
            with tarfile.open(source, "r:gz") as tar:
                for info in tar.getmembers():
                    if info.isfile():
                        members[info.name] = (info, tar.extractfile(info).read())
        with tarfile.open(merged, "w:gz", format=tarfile.PAX_FORMAT) as tar:
            for name in sorted(members):
                info, blob = members[name]
                tar.addfile(info, io.BytesIO(blob))
        merged.replace(new)
        added = len(members) - e["count"]
        e.update(files=sorted(members), count=len(members), bytes=new.stat().st_size, sha256=sha256(new))
        print(f"{e['asset']}: 与已有附件合并,保留其中 {added} 个本次未打包的文件,共 {len(members)} 个")
    manifest.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


def rebuild_index(root: Path) -> None:
    from . import lib as feed_lib

    saved_feed, saved_env = feed_lib.FEED, os.environ.pop("FEED_PUBLICATION_MANIFEST", None)
    try:
        feed_lib.FEED = str(root / "feed")
        feed_lib.rebuild_index()
    finally:
        feed_lib.FEED = saved_feed
        if saved_env is not None:
            os.environ["FEED_PUBLICATION_MANIFEST"] = saved_env


def cmd_prune(root: Path, manifest: Path, downloaded: Path, repo: str, touched_out: Path) -> int:
    entries = json.loads(manifest.read_text(encoding="utf-8"))["entries"]
    for e in entries:
        got = downloaded / e["asset"]
        if not got.is_file() or sha256(got) != e["sha256"]:
            print(f"校验失败,不删除任何文件: {e['asset']}", file=sys.stderr)
            return 1
        with tarfile.open(got, "r:gz") as tar:
            if sorted(tar.getnames()) != sorted(e["files"]):
                print(f"附件内容与清单不一致,不删除任何文件: {e['asset']}", file=sys.stderr)
                return 1
    touched: list[str] = []
    index_path = root / ARCHIVE_INDEX
    archive = json.loads(index_path.read_text(encoding="utf-8")) if index_path.exists() else {"archives": []}
    by_key = {(a["month"], a["family"]): a for a in archive.get("archives", [])}
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    for e in entries:
        for rel in e["files"]:
            (root / rel).unlink(missing_ok=True)
            touched.append(rel)
        by_key[(e["month"], e["family"])] = {
            "month": e["month"], "family": e["family"], "release_tag": e["release_tag"], "asset": e["asset"],
            "url": f"https://github.com/{repo}/releases/download/{e['release_tag']}/{e['asset']}",
            "sha256": e["sha256"], "count": e["count"], "bytes": e["bytes"], "archived_at": now,
        }
    if entries:
        archive = {"schema_version": "1.0", "updated_at": now,
                   "archives": [by_key[k] for k in sorted(by_key)]}
        index_path.parent.mkdir(parents=True, exist_ok=True)
        index_path.write_text(json.dumps(archive, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        touched.append(ARCHIVE_INDEX)
        if any(rel.startswith("feed/reports/") for e in entries for rel in e["files"]):
            rebuild_index(root)
            touched.append(INDEX)
    touched_out.write_text("\n".join(touched) + ("\n" if touched else ""), encoding="utf-8")
    print(f"已删除 {sum(e['count'] for e in entries)} 个已归档文件")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("pack")
    p.add_argument("--root", default=".")
    p.add_argument("--out", required=True)
    p.add_argument("--today", default=None)
    m = sub.add_parser("merge")
    m.add_argument("--manifest", required=True)
    m.add_argument("--out", required=True)
    m.add_argument("--existing", required=True)
    q = sub.add_parser("prune")
    q.add_argument("--root", default=".")
    q.add_argument("--manifest", required=True)
    q.add_argument("--downloaded", required=True)
    q.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", ""))
    q.add_argument("--touched", required=True)
    args = parser.parse_args(argv)
    root = Path(getattr(args, "root", ".")).resolve()
    if args.command == "pack":
        today = date.fromisoformat(args.today) if args.today else datetime.now(timezone.utc).date()
        return cmd_pack(root, Path(args.out), today)
    if args.command == "merge":
        return cmd_merge(Path(args.manifest), Path(args.out), Path(args.existing))
    if not args.repo:
        parser.error("--repo 或 GITHUB_REPOSITORY 必须提供")
    return cmd_prune(root, Path(args.manifest), Path(args.downloaded), args.repo, Path(args.touched))


if __name__ == "__main__":
    sys.exit(main())
