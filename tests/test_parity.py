"""Python 与 TypeScript 的指标、评分、缠论对拍。

tests/fixtures/parity/ohlcv.json 是两边共用的输入;expected.json 是 TypeScript 实现
(frontend/lib/)算出的基准,由 frontend/scripts/tests/lib/parity.mjs --write 生成,
前端自己的测试也和它比较。这里用 stock_core/analysis 重算一遍,数值误差不得超过 TOLERANCE。
"""
import json
import math
import pathlib
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from stock_core.analysis import chan
from stock_core.analysis import indicators as ind
from stock_core.analysis.signals import analyze
from stock_core.models import Bar

FIXTURES = pathlib.Path(__file__).parent / "fixtures" / "parity"
SERIES = json.loads((FIXTURES / "ohlcv.json").read_text(encoding="utf-8"))
EXPECTED = json.loads((FIXTURES / "expected.json").read_text(encoding="utf-8"))
# 两种语言的浮点运算顺序相同,差异只来自求和实现(如 Python 的 sum 与 JS 的 reduce),
# 实测在 1e-12 量级;放宽到 1e-9 仍足以发现任何算法差异。
TOLERANCE = 1e-9
SHARED_INDICATORS = ["sma20", "sma50", "sma200", "rsi14", "macd", "macd_signal", "bb_upper", "bb_lower",
                     "atr14", "return_1m_pct", "return_3m_pct", "high_52w", "low_52w"]


def sample(values):
    return [[i, v] for i, v in enumerate(values) if i % 5 == 0 or i >= len(values) - 5]


def chan_history(rows: list[dict]) -> tuple[list[list], list[list]]:
    points, divergences = [], []
    for t in range(60, len(rows) + 1, 7):
        view = [SimpleNamespace(**r) for r in rows[:t]]
        index = {b.time: i for i, b in enumerate(view)}
        structure = chan.structure(view)
        points += [[t, index[p["time"]], p["kind"], p["price"]] for p in structure["points"]]
        d = chan.divergence(view, structure["strokes"])
        if d:
            divergences.append([t, d["side"], d["degree"], d["price_extended"], d["dif_pull"], d["dif_peak_shrink"], d["significant"]])
    return points, divergences


def snapshot(rows: list[dict]) -> dict:
    closes = [r["close"] for r in rows]
    highs = [r["high"] for r in rows]
    lows = [r["low"] for r in rows]
    line, sig, hist = ind.macd(closes)
    _, bb_up, bb_lo = ind.bollinger(closes, 20, 2.0)
    result = analyze("TEST:X", [Bar(ts=datetime.fromtimestamp(r["time"], timezone.utc), open=r["open"], high=r["high"],
                                    low=r["low"], close=r["close"], volume=r["volume"]) for r in rows])
    structure = chan.structure([SimpleNamespace(**r) for r in rows])
    index = {r["time"]: i for i, r in enumerate(rows)}
    history, divergences = chan_history(rows)
    trend_line, trend = ind.supertrend(highs, lows, closes)
    return {
        "indicators": {
            "sma20": sample(ind.sma(closes, 20)),
            "ema12": sample(ind.ema(closes, 12)),
            "rsi14": sample(ind.rsi(closes, 14)),
            "macd_line": sample(line),
            "macd_signal": sample(sig),
            "macd_hist": sample(hist),
            "bb_upper": sample(bb_up),
            "bb_lower": sample(bb_lo),
            "atr14": ind.atr(highs, lows, closes, 14),
            "return_21": ind.pct_return(closes, 21),
            "td9": [[m["idx"], m["count"], m["side"], m["perfected"], m["run_max"]] for m in ind.td_setup(highs, lows, closes)],
            "supertrend": sample(trend_line),
            "supertrend_dir": [[i, d] for i, d in enumerate(trend) if i == 0 or d != trend[i - 1]],
        },
        "analysis": {
            "score": result.score,
            "verdict": result.verdict,
            "signals": [[s["name"], s["verdict"]] for s in result.signals],
            "indicators": {k: result.indicators.get(k) for k in SHARED_INDICATORS},
        },
        "chan": {
            "fractals": [[f["idx"], f["type"], f["price"]] for f in structure["fractals"]],
            "strokes": [[s["frm"]["idx"], s["to"]["idx"], s["dir"], s["area"]] for s in structure["strokes"]],
            "pivots": [[p["zg"], p["zd"], index[p["startTime"]], index[p["endTime"]]] for p in structure["pivots"]],
            "points": [[index[p["time"]], p["kind"], p["price"]] for p in structure["points"]],
            "history": history,
            "divergences": divergences,
        },
    }


def assert_close(actual, expected, where: str) -> None:
    if isinstance(expected, bool) or expected is None or isinstance(expected, str):
        assert actual == expected, f"{where}: {actual!r} != {expected!r}"
    elif isinstance(expected, (int, float)):
        assert isinstance(actual, (int, float)) and not isinstance(actual, bool), f"{where}: {actual!r} 不是数值"
        assert math.isclose(actual, expected, rel_tol=TOLERANCE, abs_tol=TOLERANCE), f"{where}: {actual!r} != {expected!r}"
    elif isinstance(expected, list):
        assert isinstance(actual, list) and len(actual) == len(expected), f"{where}: 长度 {len(actual)} != {len(expected)}"
        for i, (a, e) in enumerate(zip(actual, expected)):
            assert_close(a, e, f"{where}[{i}]")
    else:
        assert sorted(actual) == sorted(expected), f"{where}: 字段不同"
        for key, value in expected.items():
            assert_close(actual[key], value, f"{where}.{key}")


def test_fixture_and_expected_cover_the_same_series():
    assert sorted(SERIES) == sorted(EXPECTED)


@pytest.mark.parametrize("name", sorted(SERIES))
@pytest.mark.parametrize("part", ["indicators", "analysis", "chan"])
def test_python_matches_typescript(name: str, part: str) -> None:
    assert_close(snapshot(SERIES[name])[part], EXPECTED[name][part], f"{name}.{part}")
