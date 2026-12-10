#!/usr/bin/env python3
"""feed 数据的唯一发布入口:把写入任务的输出提交到 data 分支。

子命令
  checkout  任务开始前,让工作区的 feed/ 与 data 分支完全一致(不含 schema、inbox、README):
            覆盖 data 上的文件,并删除 data 上不存在的文件,保证生产者读到的就是 data 的现状。
  publish   把本任务写过的 feed 文件提交到 data 分支。文件来自 --manifest(暂存清单)
            和/或位置参数(文件或 feed/ 下的子目录);工作区里不存在的路径表示删除。
            若先运行过 checkout,只提交相对当时 data 基准真正变化的文件,避免用旧副本覆盖
            其他写入方的新数据。推送被拒时,以 data 的最新提交为基础
            重新叠加本任务的输出(若涉及 feed/index.json 则在新基础上重建索引),最多重试 5 次,
            仍失败则退出码非零。
  sync      把工作区整个 feed/(不含 schema、inbox、README)镜像到 data 分支,用于切换期补齐数据。

只允许 feed/ 下的普通文件;所有路径都逐个列出,不做宽泛暂存。
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
DATA_BRANCH = os.environ.get("FEED_DATA_BRANCH", "data")
REMOTE = os.environ.get("FEED_DATA_REMOTE", "origin")
# 由 main 维护、不随数据走的路径
CODE_OWNED = ("feed/schema/", "feed/inbox/", "feed/README.md")
# 只存在于 data 分支的目录:sync 永不删除
DATA_ONLY = ("feed/studies/", "feed/archive/")
INDEX = "feed/index.json"
MAX_ATTEMPTS = 5


class PublishError(RuntimeError):
    pass


def git(repo: Path, *args: str, check: bool = True, capture: bool = False) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(
        ["git", "-C", str(repo), *args],
        text=True,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
    )
    if check and result.returncode != 0:
        detail = (result.stderr or "").strip() if capture else ""
        raise PublishError(f"git {' '.join(args)} 失败 ({result.returncode}) {detail}")
    return result


def is_code_owned(rel: str) -> bool:
    return any(rel == p or rel.startswith(p) for p in CODE_OWNED)


def normalize(raw: str, root: Path, *, allow_dir: bool = False) -> str:
    """规范化为仓库相对路径;只接受 feed/ 下、非代码维护的普通文件(或已删除的文件)。
    allow_dir 时也接受 feed/ 下的子目录,返回值以 / 结尾。"""
    candidate = Path(raw)
    absolute = candidate if candidate.is_absolute() else root / candidate
    if absolute.is_symlink():
        raise PublishError(f"不允许符号链接: {raw}")
    resolved = absolute.resolve()
    feed = (root / "feed").resolve()
    try:
        rel = resolved.relative_to(root.resolve()).as_posix()
        resolved.relative_to(feed)
    except ValueError:
        raise PublishError(f"路径不在 feed/ 下: {raw}") from None
    if resolved == feed:
        raise PublishError(f"不能发布整个 feed/,请列出文件或子目录: {raw}")
    if resolved.is_dir():
        if not allow_dir:
            raise PublishError(f"必须是单个文件: {raw}")
        rel += "/"
    elif resolved.exists() and not resolved.is_file():
        raise PublishError(f"必须是普通文件: {raw}")
    if is_code_owned(rel):
        raise PublishError(f"该路径由 main 维护,不发布到数据分支: {raw}")
    return rel


def collect_paths(root: Path, manifest: str | None, explicit: list[str]) -> list[str]:
    paths: set[str] = set()
    if manifest:
        if Path(manifest).exists():
            sys.path.insert(0, str(Path(__file__).resolve().parent))
            from feed_publication import load_manifest_paths

            for rel in load_manifest_paths(manifest, repo_root=root, feed_root=root / "feed"):
                if is_code_owned(rel):
                    # 例如入口任务删除的 feed/inbox 文件:属于 main,由工作流自己提交
                    print(f"跳过 main 维护的路径: {rel}")
                    continue
                paths.add(rel)
        else:
            print(f"暂存清单不存在,视为本轮无写入: {manifest}")
    for raw in explicit:
        paths.add(normalize(raw, root, allow_dir=True))
    return sorted(paths)


def base_file(root: Path) -> Path:
    git_dir = git(root, "rev-parse", "--absolute-git-dir", capture=True).stdout.strip()
    return Path(git_dir) / "feed-data-base"


def blob_ids(root: Path, rev: str, prefixes: list[str]) -> dict[str, str]:
    out = git(root, "ls-tree", "-r", "-z", rev, "--", *prefixes, capture=True).stdout
    ids = {}
    for entry in filter(None, out.split("\0")):
        meta, path = entry.split("\t", 1)
        ids[path] = meta.split()[2]
    return ids


def workspace_ids(root: Path, rels: list[str]) -> dict[str, str]:
    if not rels:
        return {}
    out = subprocess.run(
        ["git", "-C", str(root), "hash-object", "--no-filters", "--stdin-paths"],
        input="\n".join(rels) + "\n", text=True, capture_output=True, check=True,
    ).stdout.split()
    return dict(zip(rels, out))


def changed_paths(root: Path, candidates: list[str]) -> list[str]:
    """展开目录,并只保留相对 checkout 基准变化过的文件。没有基准时原样展开。"""
    marker = base_file(root)
    base = marker.read_text().strip() if marker.exists() else None
    files: set[str] = set()
    for c in candidates:
        if c.endswith("/"):
            d = root / c
            if d.is_dir():
                files.update(p.relative_to(root).as_posix() for p in d.rglob("*") if p.is_file() and not p.is_symlink())
        else:
            files.add(c)
    if base is None:
        if any(c.endswith("/") for c in candidates):
            raise PublishError("发布目录前必须先运行 checkout(用于判断哪些文件被本任务改过)")
        return sorted(files)
    base_ids = blob_ids(root, base, candidates)
    files.update(p for p in base_ids if any(p.startswith(c) for c in candidates if c.endswith("/")))
    present = sorted(f for f in files if (root / f).is_file())
    now = workspace_ids(root, present)
    changed = []
    for f in sorted(files):
        if f in now:
            if base_ids.get(f) != now[f]:
                changed.append(f)
        elif f in base_ids:
            changed.append(f)  # 本任务删除了它
    return [normalize(f, root) for f in changed]


def fetch_data(root: Path) -> str:
    git(root, "fetch", "--quiet", "--depth=1", REMOTE, f"+refs/heads/{DATA_BRANCH}:refs/remotes/{REMOTE}/{DATA_BRANCH}")
    return git(root, "rev-parse", f"refs/remotes/{REMOTE}/{DATA_BRANCH}", capture=True).stdout.strip()


def cmd_checkout(root: Path) -> int:
    tip = fetch_data(root)
    excludes = [f":(exclude){p.rstrip('/')}" for p in CODE_OWNED]
    git(root, "checkout", tip, "--", "feed", *excludes)
    # 覆盖后不要把数据文件留在 main 的暂存区里
    git(root, "reset", "--quiet", "--", "feed")
    # 工作区的 feed/ 必须与 data 完全一致:删掉 data 上已不存在的文件(例如已归档、
    # 但 main 的旧副本里还在的文件),否则按目录发布时会把它们当成新文件加回 data。
    on_data = set(filter(None, git(root, "ls-tree", "-r", "-z", "--name-only", tip, "--", "feed", capture=True).stdout.split("\0")))
    removed = 0
    feed = root / "feed"
    for path in sorted(feed.rglob("*")) if feed.is_dir() else []:
        if not path.is_file() and not path.is_symlink():
            continue
        rel = path.relative_to(root).as_posix()
        if rel not in on_data and not is_code_owned(rel):
            path.unlink()
            removed += 1
    base_file(root).write_text(tip + "\n")
    print(f"已把 {DATA_BRANCH}@{tip[:9]} 的 feed/ 覆盖到工作区(清除 {removed} 个 data 上不存在的文件)")
    return 0


def rebuild_index_in(worktree: Path) -> None:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import feed_lib

    saved_feed, saved_env = feed_lib.FEED, os.environ.pop("FEED_PUBLICATION_MANIFEST", None)
    try:
        feed_lib.FEED = str(worktree / "feed")
        feed_lib.rebuild_index()
    finally:
        feed_lib.FEED = saved_feed
        if saved_env is not None:
            os.environ["FEED_PUBLICATION_MANIFEST"] = saved_env


def apply_paths(root: Path, worktree: Path, paths: list[str]) -> None:
    for rel in paths:
        src, dst = root / rel, worktree / rel
        if src.is_file():
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
        elif dst.exists():
            dst.unlink()


def mirror_feed(root: Path, worktree: Path) -> list[str]:
    """镜像工作区 feed/ 到 worktree,返回涉及的全部路径(新增、修改、删除)。"""
    def listing(base: Path) -> set[str]:
        feed = base / "feed"
        if not feed.is_dir():
            return set()
        out = set()
        for p in feed.rglob("*"):
            if p.is_file() and not p.is_symlink():
                rel = p.relative_to(base).as_posix()
                if not is_code_owned(rel):
                    out.add(rel)
        return out

    src = listing(root)
    paths = sorted(src | {p for p in listing(worktree) if not p.startswith(DATA_ONLY)})
    apply_paths(root, worktree, paths)
    return paths


def index_updated_at(text: str | None) -> str:
    try:
        return str(json.loads(text or "{}").get("updated_at") or "")
    except json.JSONDecodeError:
        return ""


def check_sync_is_newer(root: Path) -> None:
    """sync 只在切换期使用:main 的 feed 必须比 data 新,防止用旧数据覆盖。"""
    tip = fetch_data(root)
    data_index = git(root, "show", f"{tip}:{INDEX}", check=False, capture=True)
    local = root / INDEX
    mine = index_updated_at(local.read_text(encoding="utf-8") if local.exists() else None)
    theirs = index_updated_at(data_index.stdout if data_index.returncode == 0 else None)
    if theirs and mine < theirs:
        raise PublishError(f"工作区 feed/index.json({mine or '无'})比 data 分支({theirs})旧,拒绝 sync")


def publish(root: Path, message: str, author: str, paths: list[str] | None, *, mirror: bool = False) -> bool:
    """返回 True 表示推送了新提交,False 表示无变化。失败抛 PublishError。"""
    if not mirror and not paths:
        print("没有需要发布的路径")
        return False
    tmp = Path(tempfile.mkdtemp(prefix="feed-data-"))
    worktree = tmp / "wt"
    tip = fetch_data(root)
    git(root, "worktree", "add", "--quiet", "--detach", str(worktree), tip)
    try:
        for attempt in range(1, MAX_ATTEMPTS + 1):
            touched = mirror_feed(root, worktree) if mirror else list(paths or [])
            if not mirror:
                apply_paths(root, worktree, touched)
            if INDEX in touched or mirror:
                rebuild_index_in(worktree)
                if INDEX not in touched:
                    touched.append(INDEX)
            tracked = set(git(worktree, "ls-files", "-z", "--", *touched, capture=True).stdout.split("\0"))
            stageable = [p for p in touched if (worktree / p).exists() or p in tracked]
            if stageable:
                git(worktree, "add", "-A", "--", *stageable)
            if git(worktree, "diff", "--cached", "--quiet", check=False).returncode == 0:
                print("数据无变化,跳过提交")
                return False
            git(
                worktree,
                "-c", f"user.name={author}",
                "-c", "user.email=actions@github.com",
                "commit", "--quiet", "-m", message,
            )
            push = git(worktree, "push", "--quiet", REMOTE, f"HEAD:refs/heads/{DATA_BRANCH}", check=False, capture=True)
            if push.returncode == 0:
                print(f"已推送到 {DATA_BRANCH}(第 {attempt} 次尝试,{len(touched)} 个路径)")
                return True
            print(f"推送被拒(第 {attempt} 次): {(push.stderr or '').strip()}", file=sys.stderr)
            if attempt == MAX_ATTEMPTS:
                break
            time.sleep(min(2 ** attempt, 30))
            tip = fetch_data(root)
            git(worktree, "reset", "--quiet", "--hard", tip)
            git(worktree, "clean", "--quiet", "-fd")
        raise PublishError(f"{MAX_ATTEMPTS} 次推送均失败,放弃")
    finally:
        git(root, "worktree", "remove", "--force", str(worktree), check=False)
        shutil.rmtree(tmp, ignore_errors=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("checkout")
    p = sub.add_parser("publish")
    p.add_argument("-m", "--message", required=True)
    p.add_argument("--author", default="feed-writer[bot]")
    p.add_argument("--manifest", default=os.environ.get("FEED_PUBLICATION_MANIFEST"))
    p.add_argument("--paths-from", help="从文件读取路径,每行一个")
    p.add_argument("paths", nargs="*")
    s = sub.add_parser("sync")
    s.add_argument("-m", "--message", default="data: 从 main 同步 feed/")
    s.add_argument("--author", default="feed-sync[bot]")
    args = parser.parse_args(argv)
    root = Path(os.environ.get("FEED_REPO_ROOT", REPO_ROOT))
    try:
        if args.command == "checkout":
            return cmd_checkout(root)
        if args.command == "publish":
            explicit = list(args.paths)
            if args.paths_from:
                explicit += [l.strip() for l in Path(args.paths_from).read_text(encoding="utf-8").splitlines() if l.strip()]
            candidates = collect_paths(root, args.manifest, explicit)
            pushed = publish(root, args.message, args.author, changed_paths(root, candidates) if candidates else [])
        else:
            check_sync_is_newer(root)
            pushed = publish(root, args.message, args.author, None, mirror=True)
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as fh:
                fh.write(f"published={'true' if pushed else 'false'}\n")
        return 0
    except PublishError as exc:
        print(f"feed 发布失败: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
