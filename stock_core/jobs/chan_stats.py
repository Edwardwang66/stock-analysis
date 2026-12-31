#!/usr/bin/env python3
"""全宇宙缠论买卖点胜率统计 → feed/signals/chan-stats.json。

对标普 500 ∪ 纳指 100 的每只股票逐日滚动识别买卖点(`stock_core/analysis/chan.rolling_points`):
每天只用截至当天的数据,买卖点第一次出现的那天记为信号,以当天收盘价入场。统计每类
(1B/2B/3B/1S/2S/3S)在 +5/+20 根后的胜率与平均收益(买点算涨为胜,卖点算跌为胜)。
每周跑一次;当前进行中的信号由选股任务每个交易日写入 feed/signals/chan-active.json。

2026-12 之前的版本用整段数据一次识别买卖点,笔的端点事后才能确认,胜率含未来信息(5 日约 90%)。

用法:
  python -m stock_core.jobs.chan_stats            # 全宇宙
  python -m stock_core.jobs.chan_stats --limit 30 # 调试小样本
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone

from stock_core.analysis import chan
from stock_core.paths import REPO_ROOT

# 复用选股任务的宇宙加载与 K 线抓取
from .daily_screener import fetch_all, load_universe

OUT = REPO_ROOT / "feed" / "signals" / "chan-stats.json"


def run(limit: int) -> int:
    uni = load_universe()
    tickers = list(uni)[:limit] if limit > 0 else list(uni)
    print(f"[chan] 扫描 {len(tickers)} 只…")
    bars, missing = fetch_all(tickers, datetime.now(timezone.utc))
    if missing:
        print(f"[chan] 取不到近期日线 {len(missing)} 只,不参与统计:{', '.join(missing)}")

    stats: dict[str, dict] = {}
    for rows in bars.values():
        for p in chan.rolling_points(rows):
            k = p["kind"]
            s = stats.setdefault(k, {"n5": 0, "win5": 0, "sum5": 0.0, "n20": 0, "win20": 0, "sum20": 0.0})
            is_buy = k.endswith("B")
            if p["r5"] is not None:
                s["n5"] += 1
                s["sum5"] += p["r5"]
                if (p["r5"] > 0) == is_buy:
                    s["win5"] += 1
            if p["r20"] is not None:
                s["n20"] += 1
                s["sum20"] += p["r20"]
                if (p["r20"] > 0) == is_buy:
                    s["win20"] += 1

    table = {}
    for k, s in sorted(stats.items()):
        table[k] = {
            "d5": {"n": s["n5"], "win_rate": round(s["win5"] / s["n5"], 3) if s["n5"] else None,
                    "avg_ret": round(s["sum5"] / s["n5"], 2) if s["n5"] else None},
            "d20": {"n": s["n20"], "win_rate": round(s["win20"] / s["n20"], 3) if s["n20"] else None,
                     "avg_ret": round(s["sum20"] / s["n20"], 2) if s["n20"] else None},
        }
    doc = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "universe": len(bars),
        "stats": table,
        "method": "rolling",
        "note": "全宇宙缠论买卖点统计(简化口径,与界面标注同源)。逐日滚动识别:每天只用截至当天的数据,"
                "买卖点第一次出现的那天记为信号,以当天收盘价入场,统计其后 5/20 根的收益;买点胜=之后上涨,卖点胜=之后下跌。"
                "之后因结构变化而消失的买卖点仍然计入。未计交易成本,非投资建议。",
    }
    # 空结果保护:数据源整体故障时不要用空统计覆盖旧数据(保留旧文件并以失败退出,让 CI 暴露问题)
    if not table and OUT.exists():
        print("[chan] 全宇宙 0 个买卖点——疑似数据源故障,保留旧统计不覆盖", file=sys.stderr)
        return 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    npts = sum(v["d5"]["n"] for v in table.values()) if table else 0
    print(f"[chan] 统计 {npts} 个买卖点(d5 样本)→ {OUT.name}")
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()
    raise SystemExit(run(a.limit))
