"""缠论结构识别(Python 版),与 frontend/lib/chan.ts 同口径。

口径(docs/methodology.md §4,原文 24 课的近似):
  包含合并 → 分型 → 笔(简化:合并 K 线序号差 ≥ 2)→ 中枢(连续 3 笔重叠)→
  三类买卖点 + 背驰(同色 MACD 柱面积按笔端点截取)。

两个入口:
  - structure(bars):与前端 computeChan 一一对应的当前结构,`tests/test_parity.py` 用它和
    TypeScript 实现对拍。
  - historical_points(bars):全历史买卖点及其事后收益,供 `stock_core/jobs/chan_stats.py` 统计胜率。

bars 是带 time(epoch 秒)、high、low、close 属性的对象序列。只有批处理用这份实现;
界面上的缠论标注由 TypeScript 计算。
"""
from __future__ import annotations

from . import indicators as ind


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


def find_pivots_hist(st: list[dict]) -> list[dict]:
    """全历史中枢(贪心不重叠:成枢即跳到枢后继续)。"""
    ps = []
    i = 0
    while i + 2 < len(st):
        segs = [{"hi": max(s["frm"]["price"], s["to"]["price"]), "lo": min(s["frm"]["price"], s["to"]["price"])}
                for s in st[i:i + 3]]
        zd = max(s["lo"] for s in segs)
        zg = min(s["hi"] for s in segs)
        if zg > zd:
            ps.append({"zg": zg, "zd": zd, "startTime": st[i]["frm"]["time"], "endTime": st[i + 2]["to"]["time"]})
            i += 3
        else:
            i += 1
    return ps


def buy_sell_points_hist(st: list[dict], pivots_all: list[dict]) -> list[dict]:
    """全历史买卖点(真回测口径):每个同向笔对/每个中枢/每个1B后都检查,不止最后一组。"""
    pts: list[dict] = []
    # 1B/1S:所有相邻同向笔对(隔一笔反向)
    for i in range(2, len(st)):
        c, a = st[i], st[i - 2]
        if c["dir"] != a["dir"]:
            continue
        if c["dir"] == "down" and c["to"]["price"] < a["to"]["price"] and abs(c["area"]) < abs(a["area"]):
            pts.append({"time": c["to"]["time"], "price": c["to"]["price"], "kind": "1B"})
        elif c["dir"] == "up" and c["to"]["price"] > a["to"]["price"] and abs(c["area"]) < abs(a["area"]):
            pts.append({"time": c["to"]["time"], "price": c["to"]["price"], "kind": "1S"})
    # 3B/3S:离开方向决定买卖——向上离开后第一个回踩不破 zg → 3B;向下离开后第一个反抽不上 zd → 3S。
    # (原实现只看枢后第一笔,「离开笔在前、回踩笔在后」的标准形态会漏检)
    for piv in pivots_all:
        after = [s for s in st if s["to"]["time"] > piv["endTime"]]
        if not after:
            continue
        if after[0]["dir"] == "up":
            pb = next((s for s in after if s["dir"] == "down" and s["to"]["type"] == "bottom"), None)
            if pb and pb["to"]["price"] > piv["zg"]:
                pts.append({"time": pb["to"]["time"], "price": pb["to"]["price"], "kind": "3B"})
        else:
            bo = next((s for s in after if s["dir"] == "up" and s["to"]["type"] == "top"), None)
            if bo and bo["to"]["price"] < piv["zd"]:
                pts.append({"time": bo["to"]["time"], "price": bo["to"]["price"], "kind": "3S"})
    # 2B/2S:每个 1B/1S 之后第一个不破前低的底 / 不破前高的顶
    for p in [x for x in pts if x["kind"] == "1B"]:
        after = next((s for s in st if s["dir"] == "down" and s["to"]["type"] == "bottom"
                      and s["to"]["time"] > p["time"] and s["to"]["price"] > p["price"]), None)
        if after:
            pts.append({"time": after["to"]["time"], "price": after["to"]["price"], "kind": "2B"})
    for p in [x for x in pts if x["kind"] == "1S"]:
        after = next((s for s in st if s["dir"] == "up" and s["to"]["type"] == "top"
                      and s["to"]["time"] > p["time"] and s["to"]["price"] < p["price"]), None)
        if after:
            pts.append({"time": after["to"]["time"], "price": after["to"]["price"], "kind": "2S"})
    seen = set()
    out = []
    for p in sorted(pts, key=lambda x: x["time"]):
        k = (p["time"], p["kind"])
        if k not in seen:
            seen.add(k)
            out.append(p)
    return out


def buy_sell_points(st: list[dict], pivots: list[dict]) -> list[dict]:
    pts: list[dict] = []
    if len(st) < 3:
        return pts
    downs = [s for s in st if s["dir"] == "down"]
    ups = [s for s in st if s["dir"] == "up"]
    if len(downs) >= 2:
        last, prev = downs[-1], downs[-2]
        if last["to"]["price"] < prev["to"]["price"] and abs(last["area"]) < abs(prev["area"]):
            pts.append({"time": last["to"]["time"], "price": last["to"]["price"], "kind": "1B"})
    if len(ups) >= 2:
        last, prev = ups[-1], ups[-2]
        if last["to"]["price"] > prev["to"]["price"] and abs(last["area"]) < abs(prev["area"]):
            pts.append({"time": last["to"]["time"], "price": last["to"]["price"], "kind": "1S"})
    if pivots:
        piv = pivots[-1]
        for s in st:
            if s["to"]["time"] <= piv["endTime"]:
                continue
            if s["dir"] == "down" and s["to"]["type"] == "bottom" and s["to"]["price"] > piv["zg"]:
                pts.append({"time": s["to"]["time"], "price": s["to"]["price"], "kind": "3B"})
                break
            if s["dir"] == "up" and s["to"]["type"] == "top" and s["to"]["price"] < piv["zd"]:
                pts.append({"time": s["to"]["time"], "price": s["to"]["price"], "kind": "3S"})
                break
    one_b = next((p for p in pts if p["kind"] == "1B"), None)
    if one_b:
        after = next((s for s in st if s["dir"] == "down" and s["to"]["type"] == "bottom"
                      and s["to"]["time"] > one_b["time"] and s["to"]["price"] > one_b["price"]), None)
        if after:
            pts.append({"time": after["to"]["time"], "price": after["to"]["price"], "kind": "2B"})
    one_s = next((p for p in pts if p["kind"] == "1S"), None)
    if one_s:
        after = next((s for s in st if s["dir"] == "up" and s["to"]["type"] == "top"
                      and s["to"]["time"] > one_s["time"] and s["to"]["price"] < one_s["price"]), None)
        if after:
            pts.append({"time": after["to"]["time"], "price": after["to"]["price"], "kind": "2S"})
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


def historical_points(bars) -> list[dict]:
    """全历史买卖点,附 +5/+20 根后的收益(%)和是否出现在最近 3 根内。不足 60 根返回空。

    整段识别一次,笔的端点即信号时点;与前端口径一致,统计意义足够。
    """
    if len(bars) < 60:
        return []
    mk = merge_inclusion(bars)
    st = build_strokes(find_fractals(mk), mk)
    if not st:
        return []
    stroke_areas(st, bars)
    idx_by_time = {b.time: i for i, b in enumerate(bars)}
    out = []
    for p in buy_sell_points_hist(st, find_pivots_hist(st)):
        i = idx_by_time.get(p["time"])
        if i is None:
            continue
        r5 = (bars[i + 5].close / p["price"] - 1) * 100 if i + 5 < len(bars) else None
        r20 = (bars[i + 20].close / p["price"] - 1) * 100 if i + 20 < len(bars) else None
        out.append({**p, "r5": r5, "r20": r20, "recent": i >= len(bars) - 3})
    return out
