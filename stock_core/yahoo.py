"""Yahoo chart 接口的报价:现价,以及相对上一交易日收盘的涨跌幅。

涨跌基准一律从日线里取,不用 meta.chartPreviousClose。那个字段是「请求窗口之前一根的收盘」:
窗口大于 1 天时算出来是多日累计涨跌;窗口为 1 天时,上证、恒指和美股指数期货仍会滞后一个交易日
(2026-12-31 实测:恒指显示 +1.23%,实际 +0.22%;标普期货显示 -1.31%,实际 -0.46%)。
"""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from datetime import datetime, timezone

UA = {"User-Agent": "Mozilla/5.0 (compatible; stock-dashboard/1.0)"}
SUFFIX = {"JP": ".T", "KR": ".KS", "DE": ".DE", "GB": ".L"}
FUTURES_ROLL_S = 6 * 3600   # 期货的交易日从美东 18:00 起算,加 6 小时后才能按日期切分


def chart_code(symbol: str) -> str:
    """MARKET:CODE → Yahoo 代码;US 与 IDX 原样使用。"""
    market, code = symbol.split(":", 1)
    if market == "HK":
        return f"{code.zfill(4)}.HK"
    if market == "CN":
        return f"{code}.SS" if code.startswith("6") else f"{code}.SZ"
    return code + SUFFIX.get(market, "")


def fetch_chart(code: str, range_: str = "1mo", timeout: int = 15) -> dict:
    """日线窗口用 1mo:1d 和 5d 窗口下期货没有日线,节后也可能凑不出上一个交易日。"""
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(code)}?range={range_}&interval=1d"
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return json.loads(r.read().decode())["chart"]["result"][0]


def session_date(ts: int, meta: dict) -> str:
    """时间戳所属的交易日(交易所当地日期)。"""
    shift = (meta.get("gmtoffset") or 0) + (FUTURES_ROLL_S if meta.get("instrumentType") == "FUTURE" else 0)
    return datetime.fromtimestamp(ts + shift, timezone.utc).strftime("%Y-%m-%d")


def daily_closes(chart: dict) -> list[tuple[int, float | None]]:
    quote = ((chart.get("indicators") or {}).get("quote") or [{}])[0]
    return list(zip(chart.get("timestamp") or [], quote.get("close") or []))


def parse_quote(chart: dict) -> dict | None:
    """chart 接口的一个 result → 报价;没有现价,或现价为 0(破产退市后仍挂在场外的标的)时返回 None。

    session 是现价所属的交易日,休市时就是最近一个交易日;上一交易日的收盘取不到时 pct 为 None,不拿更早的收盘顶替。
    """
    meta = chart.get("meta") or {}
    price, at = meta.get("regularMarketPrice"), meta.get("regularMarketTime")
    if not price or at is None:
        return None
    session = session_date(at, meta)
    earlier = [close for ts, close in daily_closes(chart) if session_date(ts, meta) < session]
    prev = earlier[-1] if earlier else None
    return {
        "price": price, "prev_close": prev, "pct": (price / prev - 1) * 100 if prev else None, "session": session,
        "high": meta.get("regularMarketDayHigh"), "low": meta.get("regularMarketDayLow"),
    }


def fetch_quote(code: str, timeout: int = 15) -> dict | None:
    return parse_quote(fetch_chart(code, timeout=timeout))
