"""纯 Python 技术指标(无 pandas/numpy 依赖)。

输入均为收盘价/价格序列 list[float],返回与输入等长的序列(前导不足处为 None),
或标量。供 signals.py 与 API 使用;前端 TS 版本逻辑一致(frontend/lib/indicators.ts)。
"""
from __future__ import annotations

from typing import Optional


def sma(values: list[float], period: int) -> list[Optional[float]]:
    out: list[Optional[float]] = [None] * len(values)
    if period <= 0:
        return out
    run = 0.0
    for i, v in enumerate(values):
        run += v
        if i >= period:
            run -= values[i - period]
        if i >= period - 1:
            out[i] = run / period
    return out


def ema(values: list[float], period: int) -> list[Optional[float]]:
    out: list[Optional[float]] = [None] * len(values)
    if period <= 0 or len(values) < period:
        return out
    k = 2.0 / (period + 1)
    # 用前 period 个的 SMA 作为种子
    seed = sum(values[:period]) / period
    out[period - 1] = seed
    prev = seed
    for i in range(period, len(values)):
        prev = values[i] * k + prev * (1 - k)
        out[i] = prev
    return out


def rsi(values: list[float], period: int = 14) -> list[Optional[float]]:
    out: list[Optional[float]] = [None] * len(values)
    if len(values) <= period:
        return out
    gains = 0.0
    losses = 0.0
    for i in range(1, period + 1):
        d = values[i] - values[i - 1]
        gains += max(d, 0.0)
        losses += max(-d, 0.0)
    avg_gain = gains / period
    avg_loss = losses / period
    out[period] = 100.0 if avg_loss == 0 else 100.0 - 100.0 / (1 + avg_gain / avg_loss)
    for i in range(period + 1, len(values)):
        d = values[i] - values[i - 1]
        avg_gain = (avg_gain * (period - 1) + max(d, 0.0)) / period
        avg_loss = (avg_loss * (period - 1) + max(-d, 0.0)) / period
        out[i] = 100.0 if avg_loss == 0 else 100.0 - 100.0 / (1 + avg_gain / avg_loss)
    return out


def macd(values: list[float], fast: int = 12, slow: int = 26, signal: int = 9):
    """返回 (macd_line, signal_line, histogram)。"""
    ef = ema(values, fast)
    es = ema(values, slow)
    line: list[Optional[float]] = [
        (a - b) if (a is not None and b is not None) else None for a, b in zip(ef, es)
    ]
    # 对 line 中非 None 段做 EMA(signal)
    idx = [i for i, v in enumerate(line) if v is not None]
    sig: list[Optional[float]] = [None] * len(values)
    if len(idx) >= signal:
        seq = [line[i] for i in idx]  # type: ignore[misc]
        es2 = ema(seq, signal)  # type: ignore[arg-type]
        for j, i in enumerate(idx):
            sig[i] = es2[j]
    hist: list[Optional[float]] = [
        (l - s) if (l is not None and s is not None) else None for l, s in zip(line, sig)
    ]
    return line, sig, hist


def bollinger(values: list[float], period: int = 20, mult: float = 2.0):
    """返回 (mid, upper, lower)。"""
    mid = sma(values, period)
    upper: list[Optional[float]] = [None] * len(values)
    lower: list[Optional[float]] = [None] * len(values)
    for i in range(len(values)):
        if i >= period - 1:
            window = values[i - period + 1 : i + 1]
            m = mid[i]
            if m is None:
                continue
            var = sum((x - m) ** 2 for x in window) / period
            sd = var ** 0.5
            upper[i] = m + mult * sd
            lower[i] = m - mult * sd
    return mid, upper, lower


def atr(highs: list[float], lows: list[float], closes: list[float], period: int = 14) -> Optional[float]:
    n = len(closes)
    if n <= period:
        return None
    trs: list[float] = []
    for i in range(1, n):
        tr = max(
            highs[i] - lows[i],
            abs(highs[i] - closes[i - 1]),
            abs(lows[i] - closes[i - 1]),
        )
        trs.append(tr)
    # Wilder 平滑,与 frontend/lib/indicators.ts 一致(此前这里取最近 period 根的简单平均,两边数值不同)
    value = sum(trs[:period]) / period
    for tr in trs[period:]:
        value = (value * (period - 1) + tr) / period
    return value


def td_setup(highs: list[float], lows: list[float], closes: list[float]) -> list[dict]:
    """TD9 九转(仅 Setup 段):收盘连续高于(sell)或低于(buy)4 根前的收盘,数满 9 从 1 重新数。

    与 frontend/lib/indicators.ts 的 tdSetup 一致。每项 {idx, count, side, perfected, run_max},
    side 为 buy 是下跌九转(可能反弹),sell 是上涨九转(可能衰竭)。
    """
    marks: list[dict] = []
    runs: dict[str, list[dict]] = {"buy": [], "sell": []}

    def flush(side: str) -> None:
        for m in runs[side]:
            m["run_max"] = runs[side][-1]["count"]
        marks.extend(runs[side])
        runs[side] = []

    for i in range(4, len(closes)):
        for side in ("buy", "sell"):
            if not (closes[i] < closes[i - 4] if side == "buy" else closes[i] > closes[i - 4]):
                flush(side)
                continue
            count, perfected = len(runs[side]) + 1, False
            if count == 9:   # 完美 9:第 8 或第 9 根越过第 6、7 根的极值
                if side == "buy":
                    perfected = min(lows[i], lows[i - 1]) <= min(lows[i - 2], lows[i - 3])
                else:
                    perfected = max(highs[i], highs[i - 1]) >= max(highs[i - 2], highs[i - 3])
            runs[side].append({"idx": i, "count": count, "side": side, "perfected": perfected, "run_max": 0})
            if count == 9:
                flush(side)
    flush("buy")
    flush("sell")
    return sorted(marks, key=lambda m: m["idx"])


def supertrend(highs: list[float], lows: list[float], closes: list[float], period: int = 10,
               mult: float = 3.0) -> tuple[list[Optional[float]], list[int]]:
    """SuperTrend(10,3):ATR 用 Wilder 平滑,上下轨带棘轮;与 frontend/lib/indicators.ts 的 superTrend 一致。

    返回 (线值, 方向),方向 1 为多头、-1 为空头。前 period 根没有线值,方向固定填 1,不要当作趋势使用。
    """
    n = len(closes)
    line: list[Optional[float]] = [None] * n
    trend = [1] * n
    if n <= period:
        return line, trend
    ranges = [0.0] + [max(highs[i] - lows[i], abs(highs[i] - closes[i - 1]), abs(lows[i] - closes[i - 1])) for i in range(1, n)]
    avg = sum(ranges[1:period + 1]) / period
    upper = lower = 0.0
    for i in range(period, n):
        if i > period:
            avg = (avg * (period - 1) + ranges[i]) / period
        mid = (highs[i] + lows[i]) / 2
        raw_upper, raw_lower = mid + mult * avg, mid - mult * avg
        if i == period:
            upper, lower, trend[i] = raw_upper, raw_lower, -1
        else:
            before = closes[i - 1]
            upper = raw_upper if raw_upper < upper or before > upper else upper   # 空头时上轨只降不升
            lower = raw_lower if raw_lower > lower or before < lower else lower   # 多头时下轨只升不降
            trend[i] = trend[i - 1]
            if trend[i] == -1 and closes[i] > upper:
                trend[i] = 1
            elif trend[i] == 1 and closes[i] < lower:
                trend[i] = -1
        line[i] = lower if trend[i] == 1 else upper
    return line, trend


def pct_return(values: list[float], lookback: int) -> Optional[float]:
    if len(values) <= lookback or values[-1 - lookback] == 0:
        return None
    return (values[-1] / values[-1 - lookback] - 1.0) * 100.0


def volatility(values: list[float], lookback: int = 20) -> Optional[float]:
    """近 lookback 日对数收益的年化波动率(%)。"""
    import math

    if len(values) <= lookback:
        return None
    rets = []
    for i in range(len(values) - lookback, len(values)):
        if values[i - 1] > 0:
            rets.append(math.log(values[i] / values[i - 1]))
    if len(rets) < 2:
        return None
    mean = sum(rets) / len(rets)
    var = sum((r - mean) ** 2 for r in rets) / (len(rets) - 1)
    return (var ** 0.5) * (252 ** 0.5) * 100.0


def last(values: list[Optional[float]]) -> Optional[float]:
    for v in reversed(values):
        if v is not None:
            return v
    return None
