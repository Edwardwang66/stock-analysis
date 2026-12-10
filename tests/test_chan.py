"""缠论实现(stock_core/analysis/chan.py)的逻辑测试:包含合并、分型、笔、中枢、买卖点、全历史统计入口。"""
import math
from types import SimpleNamespace

import pytest

from stock_core.analysis import chan
from stock_core.analysis import indicators as ind

KINDS = {"1B", "2B", "3B", "1S", "2S", "3S"}


def bar(t, h, lo, c=None):
    return SimpleNamespace(time=t, high=h, low=lo, close=c if c is not None else (h + lo) / 2)


def stroke(t0, p0, t1, p1, area=0.0, typ=None):
    d = "up" if p1 > p0 else "down"
    return {"frm": {"time": t0, "price": p0, "type": "bottom" if d == "up" else "top"},
            "to": {"time": t1, "price": p1, "type": typ or ("top" if d == "up" else "bottom")},
            "dir": d, "area": area}


def test_macd_shape_used_for_stroke_areas():
    line, _, hist = ind.macd([100.0] * 40)
    assert len(hist) == 40 and len(line) == 40
    assert hist[32] is None and line[24] is None and line[25] is not None
    assert abs(hist[33]) < 1e-9          # 常数序列的柱为 0


def test_merge_inclusion():
    mk = chan.merge_inclusion([bar(0, 10, 5), bar(1, 9, 6), bar(2, 12, 8)])
    assert (mk[0]["high"], mk[0]["low"]) == (9, 5)       # 后一根被包含,向下合并取低
    assert (mk[0]["time"], mk[0]["idx"]) == (1, 1)       # 合并后继承末根的时间与序号
    assert len(mk) == 2 and mk[1]["high"] == 12


def test_fractals():
    mk = [{"time": 0, "high": 5, "low": 4, "idx": 0},
          {"time": 1, "high": 7, "low": 6, "idx": 1},    # 顶分型
          {"time": 2, "high": 5, "low": 3, "idx": 2},
          {"time": 3, "high": 4, "low": 1, "idx": 3},    # 底分型
          {"time": 4, "high": 6, "low": 2, "idx": 4}]
    fs = chan.find_fractals(mk)
    assert [(f["type"], f["price"]) for f in fs] == [("top", 7), ("bottom", 1)]


def test_strokes_keep_more_extreme_fractal_of_same_type():
    mk = [{"time": i, "high": 0, "low": 0, "idx": i} for i in range(10)]
    fs = [{"time": 0, "price": 10, "type": "top", "idx": 0},
          {"time": 1, "price": 11, "type": "top", "idx": 1},      # 同型更高,替换前者
          {"time": 4, "price": 5, "type": "bottom", "idx": 4},    # 间隔 ≥ 2,成笔
          {"time": 7, "price": 12, "type": "top", "idx": 7}]
    st = chan.build_strokes(fs, mk)
    assert st[0]["frm"]["price"] == 11
    assert [s["dir"] for s in st] == ["down", "up"]


def test_strokes_drop_opposite_fractal_that_is_too_close():
    """回归:间隔不足的反向分型必须丢弃,不能跨类型替换,否则出现「顶→顶」笔。"""
    mk = [{"time": i, "high": 0, "low": 0, "idx": i} for i in range(10)]
    fs = [{"time": 0, "price": 5, "type": "bottom", "idx": 0},
          {"time": 3, "price": 12, "type": "top", "idx": 3},
          {"time": 4, "price": 4, "type": "bottom", "idx": 4},    # 距上一顶只有 1 根,丢弃
          {"time": 6, "price": 13, "type": "top", "idx": 6}]      # 同型更高,替换顶
    st = chan.build_strokes(fs, mk)
    assert len(st) == 1 and st[0]["to"]["price"] == 13
    types = [st[0]["frm"]["type"]] + [s["to"]["type"] for s in st]
    assert all(a != b for a, b in zip(types, types[1:]))


def test_pivots():
    st = [stroke(0, 10, 1, 20), stroke(1, 20, 2, 12), stroke(2, 12, 3, 18)]
    ps = chan.find_pivots_hist(st)
    assert len(ps) == 1 and (ps[0]["zg"], ps[0]["zd"]) == (18, 12)
    assert chan.find_pivots_hist([stroke(0, 10, 1, 20), stroke(1, 20, 2, 1), stroke(2, 1, 3, 2)]) == []


def test_first_and_second_buy_points():
    st = [stroke(0, 20, 1, 10, area=-8),
          stroke(1, 10, 2, 16, area=+3),
          stroke(2, 16, 3, 8, area=-2),       # 新低且面积收缩 → 1B@8
          stroke(3, 8, 4, 14, area=+2),
          stroke(4, 14, 5, 9, area=-1)]       # 不破前低 → 2B@9
    pts = chan.buy_sell_points_hist(st, [])
    by_kind = {p["kind"]: p["price"] for p in pts}
    assert by_kind["1B"] == 8 and by_kind["2B"] == 9
    assert [p["time"] for p in pts] == sorted(p["time"] for p in pts)


def test_growing_area_is_not_divergence():
    st = [stroke(0, 20, 1, 10, area=-2), stroke(1, 10, 2, 16, area=3), stroke(2, 16, 3, 8, area=-9)]
    assert all(p["kind"] != "1B" for p in chan.buy_sell_points_hist(st, []))


def test_third_buy_point_after_pivot():
    st = [stroke(0, 10, 1, 20), stroke(1, 20, 2, 12), stroke(2, 12, 3, 18),
          stroke(3, 18, 4, 30), stroke(4, 30, 5, 19, typ="bottom")]
    pts = chan.buy_sell_points_hist(st, chan.find_pivots_hist(st))
    assert any(p["kind"] == "3B" and p["price"] == 19 for p in pts)


def sine_bars(n=120):
    return [bar(i * 86400, c + 1, c - 1, c) for i in range(n) for c in [100 + 10 * math.sin(i / 5) + i * 0.05]]


def test_historical_points_returns_and_recent_flag():
    assert chan.historical_points([bar(i, 10, 9) for i in range(59)]) == []
    bars = sine_bars()
    res = chan.historical_points(bars)
    assert res and all(p["kind"] in KINDS for p in res)
    index = {b.time: i for i, b in enumerate(bars)}
    for p in res:
        i = index[p["time"]]
        if p["r5"] is not None:
            assert p["r5"] == pytest.approx((bars[i + 5].close / p["price"] - 1) * 100)
        assert p["recent"] == (i >= len(bars) - 3)


def test_structure_is_empty_below_eight_bars_and_alternates_otherwise():
    assert chan.structure([bar(i, 10, 9) for i in range(7)]) == {"fractals": [], "strokes": [], "pivots": [], "points": []}
    s = chan.structure(sine_bars())
    assert s["strokes"] and s["pivots"]
    assert all(a["to"] is b["frm"] for a, b in zip(s["strokes"], s["strokes"][1:]))
    assert all(a["dir"] != b["dir"] for a, b in zip(s["strokes"], s["strokes"][1:]))
