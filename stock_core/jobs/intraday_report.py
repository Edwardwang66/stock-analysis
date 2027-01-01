#!/usr/bin/env python3
"""盘中机器报告(5 分钟节拍,确定性计算,不调用模型)。

覆盖池 = 云端自选池(含 SA LP)∪ 当日 screener ≥80 全名单。
每轮:批量拉实时报价 → 与上一轮快照对比 → 产出:
  - snapshot: 每只 {price, pct, high, low, session, hi, lo};session 是报价所属的交易日,hi、lo 见 compare
  - events:   5 分钟异动(|Δ|≥0.8%)、当日新高/新低;type/detail 是中文说明,kind/value 是供界面翻译的结构化字段。
              只比较同一交易日的两份报价,开盘跳空不算「5 分钟异动」;美股只在常规时段报事件
  - summary:  涨跌家数/中位涨跌/最强最弱,只统计最近一个美股交易日(session)的报价
写入 feed/intraday/latest.json,并把本轮事件累计进同目录的 event-heat.json(近 7 天事件热度榜)。
两个文件都由心跳工作流 intraday-report.yml 提交到 live 分支,不进 main 与 data。
"""
from __future__ import annotations

from stock_core.paths import REPO_ROOT
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from stock_core import nyse, yahoo

ROOT = REPO_ROOT
OUT = Path(os.environ.get("INTRADAY_OUT", ROOT / "feed" / "intraday" / "latest.json"))
HEAT_OUT = OUT.with_name("event-heat.json")
MOVE_THRESHOLD = 0.8   # 两轮之间 |Δ%| ≥ 0.8 记为异动事件
MAX_PREV_AGE = 900     # 上一轮快照超过 15 分钟就不比较价格:断档后的差值不是「5 分钟异动」
EXTREME_STEP = 0.0005  # 越过已报的高低点 0.05% 以上才算新高新低
CLOSE_GRACE_MIN = 15   # 美股收盘后这么多分钟内的快照才带上收市竞价的结果
MAX_EVENTS = 50        # 文件里最多保留的事件数;先放涨跌幅大的异动,再放新高新低
HEAT_DAYS = 7
HEAT_KINDS = {"异动": "moves", "新高": "highs", "新低": "lows"}
UA = {"User-Agent": "Mozilla/5.0 (compatible; stock-dashboard-intraday/0.1)"}


def jload(p: Path, default):
    try:
        return json.loads(p.read_text())
    except Exception:  # noqa: BLE001
        return default


def quote(symbol: str):
    try:
        market, code = symbol.split(":", 1)
        if market == "CRYPTO":
            u = f"https://data-api.binance.vision/api/v3/ticker/24hr?symbol={code}"
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=12) as r:
                d = json.loads(r.read().decode())
            return {"price": float(d["lastPrice"]), "pct": float(d["priceChangePercent"]),
                    "high": float(d["highPrice"]), "low": float(d["lowPrice"]), "session": "24h"}
        q = yahoo.fetch_quote(yahoo.chart_code(symbol), timeout=12)
        if not q:
            return None
        return {"price": q["price"], "pct": None if q["pct"] is None else round(q["pct"], 2),
                "high": q["high"], "low": q["low"], "session": q["session"]}
    except Exception as e:  # noqa: BLE001
        print(f"  ! {symbol}: {e}", file=sys.stderr)
        return None


def prev_is_fresh(prev_doc: dict, now: datetime) -> bool:
    try:
        age = (now - datetime.fromisoformat(prev_doc.get("at", ""))).total_seconds()
    except (TypeError, ValueError):
        return False
    return 0 <= age <= MAX_PREV_AGE


def us_trading(now: datetime) -> bool:
    """美股常规时段,到收盘后 CLOSE_GRACE_MIN 分钟为止。其余时间报价不再变化,比出来的只是数据源自己的跳动。"""
    local = now.astimezone(nyse.TZ)
    day, minute = local.date().isoformat(), local.hour * 60 + local.minute
    return nyse.is_session(day) and 9 * 60 + 30 <= minute <= (13 if nyse.is_early_close(day) else 16) * 60 + CLOSE_GRACE_MIN


def unchanged(a: float | None, b: float | None) -> bool:
    return a == b or bool(a and b and abs(b - a) <= a * EXTREME_STEP)


def compare(symbol: str, prev: dict | None, cur: dict, fresh: bool = True) -> list[dict]:
    """两份快照之间的事件。报价不属于同一交易日时不比较:开盘前的快照也很新,但价格和高低点还是上一交易日的。

    fresh 为假表示上一份太旧,不报「5 分钟异动」。cur 会补上 hi、lo:已经报到的高低点,一直沿用到换日。雅虎的当日
    高低点有两个版本来回跳,差一两分钱,只和上一份比会把同一个低点反复报成新低。加密是滚动 24 小时:旧的高低点移出
    窗口后跟着现在的走,上一份太旧就整份不比。
    港股开盘前报价先换到当天,高低点还停在上一交易日:这时 hi、lo 为 None,等高低点换了再从那一份算起。
    """
    cur["hi"], cur["lo"], rolling = cur.get("high"), cur.get("low"), cur.get("session") == "24h"
    if not prev or not cur.get("session") or (rolling and not fresh):
        return []
    same_day, waiting = prev.get("session") == cur["session"], "hi" in prev and prev["hi"] is None and prev.get("lo") is None
    if (not same_day or waiting) and all(unchanged(prev.get(k), cur.get(k)) for k in ("high", "low")):
        cur["hi"] = cur["lo"] = None
    if not same_day:
        return []
    out, price = [], cur["price"]
    if fresh and prev.get("price") and price:
        move = (price / prev["price"] - 1) * 100
        if abs(move) >= MOVE_THRESHOLD:
            out.append({"symbol": symbol, "type": "异动", "detail": f"5分钟 {move:+.2f}%", "price": price, "kind": "move", "value": round(move, 2)})
    for kind, mark, zh, sign in (("high", "hi", "高", 1), ("low", "lo", "低", -1)):
        value, seen = cur.get(kind), None if waiting else prev.get(mark) or prev.get(kind)
        beyond = (value - seen) * sign if value and seen else 0
        if seen and beyond > seen * EXTREME_STEP:
            out.append({"symbol": symbol, "type": f"新{zh}", "detail": f"刷新当日{zh}点 {value}", "price": price, "kind": kind, "value": value})
        elif seen and not (rolling and beyond < 0):
            cur[mark] = seen
    return out


def top_events(events: list[dict]) -> list[dict]:
    """写进文件的事件:异动按幅度从大到小在前,新高新低按候选池顺序在后。"""
    return sorted(events, key=lambda e: -abs(e["value"]) if e["kind"] == "move" else 0)[:MAX_EVENTS]


def update_heat(prev: dict, events: list[dict], now: datetime) -> dict:
    """把本轮事件计入当日计数,丢掉窗口之外的日期,重算近 HEAT_DAYS 天的榜单。"""
    first = (now.date() - timedelta(days=HEAT_DAYS - 1)).isoformat()
    days = {d: v for d, v in (prev.get("days") or {}).items() if d >= first}
    today = days.setdefault(now.date().isoformat(), {})
    for e in events:
        kind = HEAT_KINDS.get(e.get("type"))
        if kind:
            today.setdefault(e["symbol"], {"moves": 0, "highs": 0, "lows": 0})[kind] += 1
    totals: dict[str, dict] = {}
    for counts in days.values():
        for sym, c in counts.items():
            t = totals.setdefault(sym, {"moves": 0, "highs": 0, "lows": 0})
            for k in t:
                t[k] += int(c.get(k, 0))
    items = [{"symbol": s, **t, "total": sum(t.values())} for s, t in totals.items()]
    items.sort(key=lambda x: (-x["total"], x["symbol"]))
    return {
        "generated_at": now.isoformat(timespec="seconds"),
        "source": "盘中快照事件按日累计(live 分支)",
        "window_days": HEAT_DAYS,
        "items": items[:50],
        "days": dict(sorted(days.items())),
    }


def main(now: datetime | None = None) -> int:
    wl = jload(ROOT / "feed" / "watchlist.json", {})
    pool = list(dict.fromkeys(
        (wl.get("symbols") or [])
        + [f"US:{x['symbol']}" for x in (jload(ROOT / "feed" / "screener" / "latest.json", {}) or {}).get("items", [])]
    ))
    now = now or datetime.now(timezone.utc)
    prev_doc = jload(OUT, {})
    prev_snap, fresh, trading = prev_doc.get("snapshot") or {}, prev_is_fresh(prev_doc, now), us_trading(now)

    snap, events = {}, []
    for s in pool:
        q = quote(s)
        time.sleep(0.25)
        if not q:
            continue
        snap[s] = q
        found = compare(s, prev_snap.get(s), q, fresh)
        events += found if trading or not s.startswith("US:") else []

    if not snap:
        # 空快照不落盘:带着新时间戳的空文件会让心跳、看门狗和界面都以为数据是新鲜的
        print(f"::error::盘中快照为空(候选池 {len(pool)} 只),保留上一份")
        return 1

    # 休市日与开盘前快照照常写,停牌和当地休市的标的停在更早的日子,混在一起统计就说不清是哪一天的涨跌
    session = max((v["session"] for s, v in snap.items() if s.startswith("US:") and v.get("session")), default=None)
    rows = [(s, v["pct"]) for s, v in snap.items() if v.get("pct") is not None and session in (None, v.get("session"))]
    rows.sort(key=lambda x: x[1], reverse=True)
    ups = sum(1 for _, p in rows if p > 0)
    doc = {
        "at": now.isoformat(timespec="seconds"),
        "producer": os.environ.get("INTRADAY_PRODUCER", "local"),
        "pool_size": len(pool), "quoted": len(snap),
        "summary": {
            "session": session,
            "up": ups, "down": sum(1 for _, p in rows if p < 0),
            "median_pct": rows[len(rows) // 2][1] if rows else None,
            "top": [{"symbol": s, "pct": p} for s, p in rows[:5]],
            "bottom": [{"symbol": s, "pct": p} for s, p in rows[-5:]],
        },
        "events": top_events(events),
        "snapshot": snap,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    heat = update_heat(jload(HEAT_OUT, {}), events, now)
    HEAT_OUT.write_text(json.dumps(heat, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"intraday: {len(snap)}/{len(pool)} 报价 · {len(events)} 事件")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
