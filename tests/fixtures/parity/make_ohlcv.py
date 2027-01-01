"""生成对拍用的 OHLCV(固定随机种子,结果已提交为 ohlcv.json;只有想换数据时才需要重跑)。

    python tests/fixtures/parity/make_ohlcv.py

价格保留两位小数、成交量取整,保证 JSON 在 Python 与 JavaScript 里读出来是同一个浮点数。
"""
import json
import pathlib
import random

START = 1_700_000_000  # 2023-11-14,之后每根 +1 天


def walk(seed: int, n: int, drift: float, vol: float, price: float = 100.0) -> list[dict]:
    rng = random.Random(seed)
    bars = []
    for i in range(n):
        open_ = price
        close = max(1.0, open_ * (1 + drift + rng.gauss(0, vol)))
        high = max(open_, close) * (1 + abs(rng.gauss(0, vol / 2)))
        low = min(open_, close) * (1 - abs(rng.gauss(0, vol / 2)))
        volume = int(1_000_000 * (1 + abs(rng.gauss(0, 0.6))) * (3 if rng.random() < 0.05 else 1))
        bars.append({"time": START + i * 86400, "open": round(open_, 2), "high": round(high, 2),
                     "low": round(low, 2), "close": round(close, 2), "volume": volume})
        price = round(close, 2)
    return bars


SERIES = {
    "uptrend": walk(11, 320, 0.0015, 0.012),
    "downtrend": walk(23, 320, -0.0018, 0.02),
    "range": walk(37, 260, 0.0, 0.015),
    "short": walk(41, 30, 0.001, 0.01),     # 不足 50 根:多数指标为空
    "divergence": walk(25, 200, 0.0, 0.013),   # 先后出现显著的顶背驰与底背驰
    "volume_unit": walk(53, 60, 0.002, 0.01),  # 最后一根的成交量单位变了(上证指数收盘后就是这样),不能算放量
}
SERIES["volume_unit"][-1]["volume"] *= 5000

if __name__ == "__main__":
    out = pathlib.Path(__file__).with_name("ohlcv.json")
    out.write_text(json.dumps(SERIES, separators=(",", ":")) + "\n", encoding="utf-8")
    print({k: len(v) for k, v in SERIES.items()}, out.stat().st_size, "bytes")
