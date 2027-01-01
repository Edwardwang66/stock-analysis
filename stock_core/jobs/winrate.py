#!/usr/bin/env python3
"""选股前瞻胜率:入选后持有 1/5/20 个交易日的收益统计。

数据来自 feed/screener/history.json(每日 ≥阈值 的入选记录,含入选价)和 Yahoo 日线收盘价。
对每条入选记录,找到入选当日的日线,再取其后第 N 根日线的收盘价,
收益 = 该收盘价 / 入选价 - 1;还没走满 N 个交易日的记录不计入该窗口。
入选价是当时的价格,Yahoo 的历史收盘价按后来的拆股调整过,两者比较前先按拆股比例换算。
输出 feed/screener/winrate.json(含受影响标的的拆股记录,供追踪页换算),由 daily-digest 工作流在日报之前运行。

只用标准库;单只取价失败就跳过该只,全部失败时保留旧文件并返回非零。
"""
from __future__ import annotations

import argparse
import math
import sys
import time
from collections import Counter
from datetime import datetime, timedelta, timezone

from stock_core import yahoo
from stock_core.feed import lib as fl
from stock_core.paths import REPO_ROOT

HISTORY = REPO_ROOT / "feed" / "screener" / "history.json"
OUT = REPO_ROOT / "feed" / "screener" / "winrate.json"
WINDOWS = {"d1": 1, "d5": 5, "d20": 20}
BANDS = (("80-84", 80, 85), ("85-89", 85, 90), ("90+", 90, 10**9))
LOOKBACK_DAYS = 6        # 入库日期最多比入选价所在交易日晚这么多天(长周末 + 任务迟到)


def fetch_daily_closes(symbol: str, range_: str = "6mo") -> tuple[list[tuple[str, float]], list[dict]]:
    """([(交易日, 收盘价)], [{date, ratio}]):已收盘的日线与同一区间里的拆股,都按时间升序。"""
    return parse_closes(yahoo.fetch_chart(yahoo.chart_code(symbol), range_, 20))


def parse_closes(chart: dict, now: datetime | None = None) -> tuple[list[tuple[str, float]], list[dict]]:
    events = ((chart.get("events") or {}).get("splits") or {}).values()
    splits = [{"date": yahoo.session_date(e["date"], chart["meta"]), "ratio": e["numerator"] / e["denominator"]} for e in events]
    return [(b["session"], b["close"]) for b in yahoo.daily_bars(chart, now)], sorted(splits, key=lambda s: s["date"])


def split_factor(splits: list[dict], day: str) -> float:
    """day 收盘时的 1 股等于现在的多少股:之后各次拆股比例的乘积。"""
    return math.prod(s["ratio"] for s in splits if s["date"] > day)


def entry_index(series: list[tuple[str, float]], date: str, pick_price: float | None, splits: list[dict] = (),
                session: str | None = None) -> int | None:
    """入选记录对应的日线下标。

    2026-12-09 之前,history.json 的 date 是入库任务运行时的日期,比入选价所在的交易日晚 1–4 天。所以在 date
    往前 LOOKBACK_DAYS 天内找收盘价与入选价分毫不差的日线;只是接近的不算,那多半是相邻的另一天。相邻两天收盘恰好
    相同时,取这份清单所属的交易日 session(见 list_session),没有就取离 date 最近的。一根都找不到(12-02 有一批
    存的是盘中价)就用 date 当天或之前最近的一根。
    """
    last = datetime.fromisoformat(date).date()
    first = (last - timedelta(days=LOOKBACK_DAYS)).isoformat()
    window = [i for i, (d, _) in enumerate(series) if first <= d <= date]
    if not window:
        return None
    same = [i for i in window if pick_price
            and round(series[i][1] * split_factor(splits, series[i][0]), 2) == round(pick_price, 2)]
    return next((i for i in same if series[i][0] == session), (same or window)[-1])


def list_session(day: dict, bars: dict[str, list[tuple[str, float]]], splits: dict[str, list[dict]]) -> str | None:
    """一份清单的入选价属于哪个交易日:多数标的按价格找回的那一天。"""
    found = Counter()
    for item in day.get("items") or []:
        series = bars.get(item.get("symbol")) or []
        i = entry_index(series, day["date"], item.get("pick_price"), splits.get(item.get("symbol")) or [])
        if i is not None:
            found[series[i][0]] += 1
    return found.most_common(1)[0][0] if found else None


def forward_returns(history: list[dict], bars: dict[str, list[tuple[str, float]]], splits: dict[str, list[dict]]) -> list[dict]:
    """每条入选记录在各窗口的收益;取不到入选日日线或入选价的记录不返回。

    同一只股票同一个收盘日只算一次:2026-12-09 之前有几天把同一份收盘存了两遍,日期却不同。
    """
    picks, seen = [], set()
    for day in history:
        date = day.get("date")
        session = list_session(day, bars, splits) if date else None
        for item in day.get("items") or []:
            symbol, series = item.get("symbol"), bars.get(item.get("symbol")) or []
            adjust = splits.get(symbol) or []
            idx = entry_index(series, date, item.get("pick_price"), adjust, session) if date else None
            if idx is None or (symbol, series[idx][0]) in seen:
                continue
            entry = item["pick_price"] / split_factor(adjust, series[idx][0]) if item.get("pick_price") else series[idx][1]
            if not entry or entry <= 0:
                continue
            seen.add((symbol, series[idx][0]))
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


def splits_since_pick(history: list[dict], splits: dict[str, list[dict]]) -> dict[str, list[dict]]:
    """入选之后拆过股的标的 → 拆股记录。追踪页用它把更早的入选价换算成现在的股数口径。"""
    first: dict[str, str] = {}
    for day in history:
        for item in day.get("items") or []:
            first.setdefault(item["symbol"], day["date"])   # history 按日期升序
    kept = {sym: [s for s in rows if s["date"] > first[sym]] for sym, rows in splits.items()}
    return {sym: rows for sym, rows in kept.items() if rows}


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
        "method": "持有 N 个交易日:入选价所在日线之后第 N 根日线的收盘价 / 入选价 - 1;未走满 N 个交易日的记录不计入。同一只股票同一个收盘日只计一次,连续多日入选按多条记录计,样本之间不独立;入选后拆股的,入选价按拆股比例换算。",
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
    bars, splits, failed = {}, {}, []
    for sym in symbols:
        try:
            bars[sym], splits[sym] = fetch_daily_closes(sym)
        except Exception as e:  # noqa: BLE001
            failed.append(sym)
            print(f"[winrate] {sym} 取价失败: {e}")
        time.sleep(args.throttle)
    if not bars:
        print("[winrate] 全部取价失败,保留旧文件", file=sys.stderr)
        return 1
    picks_total = sum(len(day.get("items") or []) for day in history)
    doc = summarize(forward_returns(history, bars, splits), picks_total) | {"splits": splits_since_pick(history, splits)}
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
