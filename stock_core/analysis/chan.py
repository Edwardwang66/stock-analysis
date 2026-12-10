"""缠论结构识别(Python 版),与 frontend/lib/chan.ts 同口径。

口径(docs/methodology.md §4,原文 24 课的近似):
  包含合并 → 分型 → 笔(简化:合并 K 线序号差 ≥ 2)→ 中枢(连续 3 笔重叠)→
  三类买卖点 + 背驰(同色 MACD 柱面积按笔端点截取)。

两个入口:
  - structure(bars):与前端 computeChan 一一对应的当前结构,`tests/test_parity.py` 用它和
    TypeScript 实现对拍。
  - rolling_points(bars):逐日滚动识别出的买卖点信号及其之后的收益,不含未来信息,
    供 `stock_core/jobs/chan_stats.py` 统计胜率。

bars 是带 time(epoch 秒)、high、low、close 属性的对象序列。只有批处理用这份实现;
界面上的缠论标注由 TypeScript 计算。
"""
from __future__ import annotations

from . import indicators as ind

ROLLING_WINDOW = 250   # 滚动识别时每天只看最近这么多根,约一年,与界面默认加载的范围相当
MAX_LAG = 5            # 买卖点距信号日超过这么多根就不算「新出现」(多半是窗口滑动造成的重算差异)


def merge_inclusion(bars) -> list[dict]:
    out: list[dict] = []
    for i, b in enumerate(bars):
        if not out:
            out.append({"time": b.time, "high": b.high, "low": b.low, "idx": i})
            continue
        prev = out[-1]
        contains = (prev["high"] >= b.high and prev["low"] <= b.low) or (b.high >= prev["high"] and b.low <= prev["low"])
        if contains:
            up = out[-2]["high"] < prev["high"] if len(out) >= 2 else b.high > prev["high"]
            if up:
                prev["high"] = max(prev["high"], b.high)
                prev["low"] = max(prev["low"], b.low)
            else:
                prev["high"] = min(prev["high"], b.high)
                prev["low"] = min(prev["low"], b.low)
            prev["time"] = b.time
            prev["idx"] = i
        else:
            out.append({"time": b.time, "high": b.high, "low": b.low, "idx": i})
    return out


def find_fractals(mk: list[dict]) -> list[dict]:
    fs = []
    for i in range(1, len(mk) - 1):
        a, b, c = mk[i - 1], mk[i], mk[i + 1]
        if b["high"] > a["high"] and b["high"] > c["high"]:
            fs.append({"time": b["time"], "price": b["high"], "type": "top", "idx": b["idx"]})
        elif b["low"] < a["low"] and b["low"] < c["low"]:
            fs.append({"time": b["time"], "price": b["low"], "type": "bottom", "idx": b["idx"]})
    return fs


def build_strokes(fs: list[dict], mk: list[dict]) -> list[dict]:
    pos = {m["idx"]: i for i, m in enumerate(mk)}
    valid: list[dict] = []
    for f in fs:
        if not valid:
            valid.append(f)
            continue
        last = valid[-1]
        if f["type"] == last["type"]:
            if (f["type"] == "top" and f["price"] > last["price"]) or (f["type"] == "bottom" and f["price"] < last["price"]):
                valid[-1] = f
        else:
            gap = abs(pos.get(f["idx"], 0) - pos.get(last["idx"], 0))
            # 间隔不足时丢弃新分型,不能跨类型替换(否则产生「顶→顶」笔,破坏顶底交替);与 frontend/lib/chan.ts 一致
            if gap >= 2:
                valid.append(f)
    st = []
    for i in range(1, len(valid)):
        st.append({"frm": valid[i - 1], "to": valid[i],
                   "dir": "up" if valid[i]["price"] > valid[i - 1]["price"] else "down", "area": 0.0})
    return st


def find_pivots(st: list[dict]) -> list[dict]:
    ps = []
    for i in range(len(st) - 2):
        segs = [{"hi": max(s["frm"]["price"], s["to"]["price"]), "lo": min(s["frm"]["price"], s["to"]["price"])}
                for s in st[i:i + 3]]
        zd = max(s["lo"] for s in segs)
        zg = min(s["hi"] for s in segs)
        if zg > zd:
            ps.append({"zg": zg, "zd": zd, "startTime": st[i]["frm"]["time"], "endTime": st[i + 2]["to"]["time"]})
    return ps[-2:]


def _diverges(c: dict | None, a: dict | None) -> bool:
    """同向两笔背驰:后一笔创新低(下跌笔)或新高(上涨笔),但 MACD 面积更小。"""
    if c is None or a is None or abs(c["area"]) >= abs(a["area"]):
        return False
    return c["to"]["price"] < a["to"]["price"] if c["dir"] == "down" else c["to"]["price"] > a["to"]["price"]


def buy_sell_points(st: list[dict], pivots: list[dict]) -> list[dict]:
    """最近一组买卖点,与 frontend/lib/chan.ts 的 buySellPoints 一一对应。

    一买/一卖:最后两笔同向笔背驰。二买/二卖:前一对同向笔背驰(一买),且最后一笔没有破位。
    三买/三卖:离开最近一个中枢后,回踩不破上沿 / 反抽不破下沿的第一笔。
    """
    pts: list[dict] = []
    if len(st) < 3:
        return pts

    def at(stroke: dict, kind: str) -> dict:
        return {"time": stroke["to"]["time"], "price": stroke["to"]["price"], "kind": kind}

    for direction, first, second in (("down", "1B", "2B"), ("up", "1S", "2S")):
        same = [s for s in st if s["dir"] == direction]
        s1, s2, s3 = (same[-k] if len(same) >= k else None for k in (1, 2, 3))
        if _diverges(s1, s2):
            pts.append(at(s1, first))
        elif _diverges(s2, s3):
            held = s1["to"]["price"] > s2["to"]["price"] if direction == "down" else s1["to"]["price"] < s2["to"]["price"]
            if held:
                pts.append(at(s2, first))
                pts.append(at(s1, second))
    if pivots:
        piv = pivots[-1]
        for s in st:
            if s["to"]["time"] <= piv["endTime"]:
                continue
            if s["dir"] == "down" and s["to"]["type"] == "bottom" and s["to"]["price"] > piv["zg"]:
                pts.append(at(s, "3B"))
                break
            if s["dir"] == "up" and s["to"]["type"] == "top" and s["to"]["price"] < piv["zd"]:
                pts.append(at(s, "3S"))
                break
    seen = set()
    out = []
    for p in sorted(pts, key=lambda x: x["time"]):
        k = (p["time"], p["kind"])
        if k not in seen:
            seen.add(k)
            out.append(p)
    return out


def stroke_areas(st: list[dict], bars) -> None:
    """给每笔填上 MACD 能量面积:上涨笔只累计红柱,下跌笔只累计绿柱,按笔端点截取。"""
    _, _, hist = ind.macd([b.close for b in bars])
    idx_by_time = {b.time: i for i, b in enumerate(bars)}
    for s in st:
        a, b = idx_by_time.get(s["frm"]["time"], 0), idx_by_time.get(s["to"]["time"], 0)
        total = 0.0
        for i in range(min(a, b), max(a, b) + 1):
            h = hist[i]
            if h is None:
                continue
            if (s["dir"] == "up" and h > 0) or (s["dir"] == "down" and h < 0):
                total += h
        s["area"] = total


def structure(bars) -> dict:
    """当前结构:分型、笔、最近两个中枢、最近一组买卖点。不足 8 根时全部为空(与前端一致)。"""
    if len(bars) < 8:
        return {"fractals": [], "strokes": [], "pivots": [], "points": []}
    mk = merge_inclusion(bars)
    fs = find_fractals(mk)
    st = build_strokes(fs, mk)
    stroke_areas(st, bars)
    ps = find_pivots(st)
    return {"fractals": fs, "strokes": st, "pivots": ps, "points": buy_sell_points(st, ps)}


def rolling_points(bars, window: int = ROLLING_WINDOW, warmup: int = 60) -> list[dict]:
    """逐日滚动识别买卖点,不使用信号时点之后的数据。

    对每个交易日 t,只用截至 t 的最近 window 根 K 线重算结构(和界面当天显示的一样),
    把当天第一次出现、且位置在最近 MAX_LAG 根内的买卖点记为一次信号:
      - signal_time / entry:信号当天的时间与收盘价(真正能下单的时点与价格);
      - r5 / r20:从 entry 起持有 5 / 20 根后的收益(%);
      - lag:买卖点所在 K 线到信号日隔了几根;
      - recent:信号是否出现在最近 3 根内。
    之后结构变化导致买卖点消失(重绘)时,这次信号仍然计入,这正是实盘会遇到的情况。
    第一个评估日已存在的买卖点无法知道是哪天出现的,只登记、不计入。
    """
    n = len(bars)
    if n <= warmup:
        return []
    index = {b.time: i for i, b in enumerate(bars)}
    seen: set[tuple[int, str]] = set()
    out: list[dict] = []
    for t in range(warmup - 1, n):
        view = bars[max(0, t + 1 - window): t + 1]
        for p in structure(view)["points"]:
            key = (p["time"], p["kind"])
            if key in seen:
                continue
            seen.add(key)
            lag = t - index[p["time"]]
            if t == warmup - 1 or lag > MAX_LAG:
                continue
            entry = bars[t].close
            r5 = (bars[t + 5].close / entry - 1) * 100 if t + 5 < n else None
            r20 = (bars[t + 20].close / entry - 1) * 100 if t + 20 < n else None
            out.append({**p, "signal_time": bars[t].time, "entry": entry, "lag": lag,
                        "r5": r5, "r20": r20, "recent": t >= n - 3})
    return out
