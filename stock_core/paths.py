"""仓库路径:所有模块从这里取仓库根目录和 feed 目录,不各自按文件位置推算。"""
from __future__ import annotations

import os
from pathlib import Path

# 包位于仓库根目录下;STOCK_REPO_ROOT 可在测试或特殊部署中覆盖。
REPO_ROOT = Path(os.environ.get("STOCK_REPO_ROOT") or Path(__file__).resolve().parents[1])
FEED = REPO_ROOT / "feed"
