#!/usr/bin/env python3
"""选股前瞻胜率:入选后持有 1/5/20 个交易日的收益统计。

数据来自 feed/screener/history.json(每日 ≥阈值 的入选记录,含入选价)和 Yahoo 日线收盘价。
对每条入选记录,找到入选当日的日线,再取其后第 N 根日线的收盘价,
收益 = 该收盘价 / 入选价 - 1;还没走满 N 个交易日的记录不计入该窗口。
输出 feed/screener/winrate.json,由 daily-digest 工作流在日报之前运行。

只用标准库;单只取价失败就跳过该只,全部失败时保留旧文件并返回非零。
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

from stock_core.feed import lib as fl
from stock_core.jobs.daily_digest import yahoo_code
from stock_core.paths import REPO_ROOT

HISTORY = REPO_ROOT / "feed" / "screener" / "history.json"
OUT = REPO_ROOT / "feed" / "screener" / "winrate.json"
WINDOWS = {"d1": 1, "d5": 5, "d20": 20}
BANDS = (("80-84", 80, 85), ("85-89", 85, 90), ("90+", 90, 10**9))
LOOKBACK_DAYS = 6        # 入库日期最多比入选价所在交易日晚这么多天(长周末 + 任务迟到)
PRICE_MATCH = 0.002      # 收盘价与入选价相差不超过 0.2% 视为同一根日线
UA = {"User-Agent": "Mozilla/5.0 (compatible; stock-dashboard-winrate/0.1)"}


def fetch_daily_closes(symbol: str, range_: str = "6mo") -> list[tuple[str, float]]:
    """[(交易所当地日期, 收盘价)],按时间升序;没有收盘价的日线丢弃。"""
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/"
           f"{urllib.parse.quote(yahoo_code(symbol))}?range={range_}&interval=1d")
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=20) as r:
        res = json.loads(r.read().decode())["chart"]["result"][0]
    offset = timedelta(seconds=int((res.get("meta") or {}).get("gmtoffset") or 0))
    closes = ((res.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
    out = []
    for ts, close in zip(res.get("timestamp") or [], closes):
        if close is None:
            continue
        day = (datetime.fromtimestamp(ts, timezone.utc) + offset).date().isoformat()
        out.append((day, float(close)))
    return out


def entry_index(series: list[tuple[str, float]], date: str, pick_price: float | None) -> int | None:
    """入选记录对应的日线下标。

    history.json 的 date 是入库任务运行时的日期,任务迟到时会比入选价所在的交易日晚 1–4 天
    (2026-12 之前的记录大多如此)。所以先在 date 往前 LOOKBACK_DAYS 天内找收盘价与入选价
    吻合的最近一根日线;找不到再退回 date 当天或之前最近的一根。
    """
    last = datetime.fromisoformat(date).date()
    first = (last - timedelta(days=LOOKBACK_DAYS)).isoformat()
    window = [i for i, (d, _) in enumerate(series) if first <= d <= date]
    if not window:
        return None
    if pick_price:
        for i in reversed(window):
            if abs(series[i][1] / pick_price - 1) <= PRICE_MATCH:
                return i
    return window[-1]


def forward_returns(history: list[dict], bars: dict[str, list[tuple[str, float]]]) -> list[dict]:
    """每条入选记录在各窗口的收益;取不到入选日日线或入选价的记录不返回。"""
    picks = []
    for day in history:
        date = day.get("date")
        for item in day.get("items") or []:
            symbol, series = item.get("symbol"), bars.get(item.get("symbol")) or []
            idx = entry_index(series, date, item.get("pick_price")) if date else None
            if idx is None:
                continue
            entry = item.get("pick_price") or series[idx][1]
            if not entry or entry <= 0:
                continue
            rets = {}
            for key, n in WINDOWS.items():
                if idx + n < len(series):
                    rets[key] = {"ret": series[idx + n][1] / entry - 1, "price": series[idx + n][1]}
            picks.append({"symbol": symbol, "date": series[idx][0], "score": item.get("score"),
                          "pick_price": entry, "rets": rets})
    return picks


def _cell(rows: list[tuple[dict, dict]]) -> dict:
    if not rows:
        return {"n": 0, "win_rate": None, "avg_ret": None, "best": None, "worst": None}

    def show(row):
        pick, r = row
        return {"symbol": pick["symbol"], "date": pick["date"], "score": pick["score"],
                "pick_price": round(pick["pick_price"], 4), "current_price": round(r["price"], 4),
                "ret": round(r["ret"], 6)}

    rets = [r["ret"] for _, r in rows]
    return {
        "n": len(rows),
        "win_rate": round(sum(1 for x in rets if x > 0) / len(rets), 4),
        "avg_ret": round(sum(rets) / len(rets), 6),
        "best": show(max(rows, key=lambda row: row[1]["ret"])),
        "worst": show(min(rows, key=lambda row: row[1]["ret"])),
    }


def summarize(picks: list[dict], picks_total: int, now: datetime | None = None) -> dict:
    windows = {}
    for key in WINDOWS:
        rows = [(p, p["rets"][key]) for p in picks if key in p["rets"]]
        cell = _cell(rows)
        cell["by_score_band"] = {
            name: _cell([row for row in rows if lo <= (row[0]["score"] or 0) < hi]) for name, lo, hi in BANDS
        }
        windows[key] = cell
    return {
        "generated_at": (now or datetime.now(timezone.utc)).isoformat(timespec="seconds"),
        "source": "feed/screener/history.json 入选记录 + Yahoo 日线收盘价",
        "method": "持有 N 个交易日:入选价所在日线之后第 N 根日线的收盘价 / 入选价 - 1;未走满 N 个交易日的记录不计入。同一只股票连续多日入选按多条记录计,样本之间不独立。",
        "holding": "trading_days",
        "picks_total": picks_total,
        "priced": len(picks),
        "windows": windows,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--throttle", type=float, default=0.2, help="每只之间的间隔秒数")
    ap.add_argument("--limit", type=int, default=0, help="只取前 N 只(调试用)")
    args = ap.parse_args()

    history = fl.load_json(str(HISTORY)) if HISTORY.exists() else []
    if not history:
        print("[winrate] 没有入选历史,跳过")
        return 0
    symbols = list(dict.fromkeys(it["symbol"] for day in history for it in day.get("items") or [] if it.get("symbol")))
    if args.limit:
        symbols = symbols[:args.limit]
    bars, failed = {}, []
    for sym in symbols:
        try:
            bars[sym] = fetch_daily_closes(sym)
        except Exception as e:  # noqa: BLE001
            failed.append(sym)
            print(f"[winrate] {sym} 取价失败: {e}")
        time.sleep(args.throttle)
    if not bars:
        print("[winrate] 全部取价失败,保留旧文件", file=sys.stderr)
        return 1
    picks_total = sum(len(day.get("items") or []) for day in history)
    doc = summarize(forward_returns(history, bars), picks_total)
    fl.save_json(str(OUT), doc)
    line = " · ".join(
        f"{k}: n={c['n']}" + (f" 胜率 {c['win_rate']*100:.0f}% 平均 {c['avg_ret']*100:+.2f}%" if c["n"] else "")
        for k, c in doc["windows"].items())
    print(f"[winrate] {len(bars)}/{len(symbols)} 只取到日线,{doc['priced']}/{picks_total} 条记录可计算 · {line}")
    if failed:
        print(f"[winrate] 取价失败 {len(failed)} 只: {', '.join(failed[:20])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
