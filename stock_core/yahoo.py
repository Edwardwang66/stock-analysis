"""Yahoo chart 接口的报价与日线。

报价(fetch_quote):涨跌基准从日线里取,不用 meta.chartPreviousClose。那个字段是「请求窗口之前一根的收盘」:
窗口大于 1 天时算出来是多日累计涨跌;窗口为 1 天时,上证、恒指和美股指数期货仍会滞后一个交易日
(2026-12-31 实测:恒指显示 +1.23%,实际 +0.22%;标普期货显示 -1.31%,实际 -0.46%)。
只有股票与 ETF 的上一根日线残缺时才另取:一般用 1 天窗口的 chartPreviousClose,对它们来说那就是上一交易日的收盘;
港股用小时线的末根。

日线(fetch_daily):按整根对齐,只含已收盘的交易日。原始数据有三种残缺:
- 收盘后几小时内,当天那根的收盘价会变成空值;
- 偶尔整整一天缺某一根(2026-12-23 全天取不到 12-22);
- 港股半日市那根是占位:四个价都停在 12:00,没有收市竞价,成交量为 0,事后也不补正(2024-12-31 以来每次都这样,
  普通交易日偶尔也有)。停牌的日子也是同样的占位,那时它是对的。
逐列去掉空值会让收盘价和高低点错位,也会把两天的涨跌算成一天,所以指标一律用这里的结果计算。
"""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from datetime import datetime, timezone

from stock_core import nyse

UA = {"User-Agent": "Mozilla/5.0 (compatible; stock-dashboard/1.0)"}
SUFFIX = {"JP": ".T", "KR": ".KS", "DE": ".DE", "GB": ".L"}
FUTURES_ROLL_S = 6 * 3600   # 期货的交易日从美东 18:00 起算,加 6 小时后才能按日期切分
FIELDS = ("open", "high", "low", "close", "volume")


def chart_code(symbol: str) -> str:
    """MARKET:CODE → Yahoo 代码;US 与 IDX 原样使用。"""
    market, code = symbol.split(":", 1)
    if market == "HK":
        return f"{code.zfill(4)}.HK"
    if market == "CN":
        return f"{code}.SS" if code.startswith("6") else f"{code}.SZ"
    return code + SUFFIX.get(market, "")


def fetch_chart(code: str, range_: str = "1mo", timeout: int = 15, interval: str = "1d") -> dict:
    """日线窗口用 1mo:1d 和 5d 窗口下期货没有日线,节后也可能凑不出上一个交易日。"""
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(code)}?range={range_}&interval={interval}&events=split"
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return json.loads(r.read().decode())["chart"]["result"][0]


def session_date(ts: int, meta: dict) -> str:
    """时间戳所属的交易日(交易所当地日期)。"""
    shift = (meta.get("gmtoffset") or 0) + (FUTURES_ROLL_S if meta.get("instrumentType") == "FUTURE" else 0)
    return datetime.fromtimestamp(ts + shift, timezone.utc).strftime("%Y-%m-%d")


def daily_closes(chart: dict) -> list[tuple[int, float | None]]:
    quote = ((chart.get("indicators") or {}).get("quote") or [{}])[0]
    return list(zip(chart.get("timestamp") or [], quote.get("close") or []))


def _chart_rows(chart: dict) -> list[tuple[int, dict]]:
    """[(时间戳, {开, 高, 低, 收, 量})],缺的字段为 None。"""
    quote = ((chart.get("indicators") or {}).get("quote") or [{}])[0]
    return [(ts, {k: quote[k][i] if quote.get(k) else None for k in FIELDS}) for i, ts in enumerate(chart.get("timestamp") or [])]


def _hollow(row: dict, meta: dict) -> bool:
    """港股的占位行:没有成交量,高低相同(或全空)。"""
    return meta.get("exchangeTimezoneName") == "Asia/Hong_Kong" and not row["volume"] and row["high"] == row["low"]


def _by_session(hourly: dict) -> dict[str, dict]:
    """小时线按交易日合成日线:{交易日: {time, open, high, low, close, volume}}。"""
    meta, days = hourly.get("meta") or {}, {}
    for ts, row in _chart_rows(hourly):
        if None in (row["high"], row["low"], row["close"]):
            continue
        day = days.setdefault(session_date(ts, meta), {"time": ts, **row, "volume": 0})
        day.update(high=max(day["high"], row["high"]), low=min(day["low"], row["low"]), close=row["close"], volume=day["volume"] + (row["volume"] or 0))
    return days


def _previous_close(chart: dict, session: str) -> tuple[float | None, str | None]:
    """(session 之前那个交易日的收盘, 要不要另取)。

    第二个值不为空时,是残缺的那个交易日:没有收盘价、整根缺失(美股按交易日历判断),或是港股的占位行。
    """
    meta = chart.get("meta") or {}
    earlier = [(day, row) for ts, row in _chart_rows(chart) if (day := session_date(ts, meta)) < session]
    if not earlier:
        return None, None
    day, row = earlier[-1]
    if meta.get("instrumentType") not in ("EQUITY", "ETF"):
        return row["close"], None
    if meta.get("exchangeTimezoneName") == "America/New_York" and day != nyse.previous_session(session):
        return None, nyse.previous_session(session)
    return row["close"] or None, None if row["close"] and not _hollow(row, meta) else day


def parse_quote(chart: dict) -> dict | None:
    """chart 接口的一个 result → 报价;没有现价,或现价为 0(破产退市后仍挂在场外的标的)时返回 None。

    session 是现价所属的交易日,休市时就是最近一个交易日;上一交易日的收盘取不到时 pct 为 None,不拿更早的收盘顶替。
    """
    meta = chart.get("meta") or {}
    price, at = meta.get("regularMarketPrice"), meta.get("regularMarketTime")
    if not price or at is None:
        return None
    session = session_date(at, meta)
    prev = _previous_close(chart, session)[0]
    return {
        "price": price, "prev_close": prev, "pct": (price / prev - 1) * 100 if prev else None, "session": session,
        "high": meta.get("regularMarketDayHigh"), "low": meta.get("regularMarketDayLow"),
    }


def fetch_quote(code: str, timeout: int = 15) -> dict | None:
    """报价;只有上一根日线残缺时才会请求第二次。"""
    chart = fetch_chart(code, timeout=timeout)
    quote = parse_quote(chart)
    broken = quote and _previous_close(chart, quote["session"])[1]
    if not broken:
        return quote
    try:
        if quote["prev_close"]:   # 港股占位行:1 天窗口的昨收和它同源,不能用;停牌的日子没有小时线,沿用占位行的收盘
            prev = (_by_session(fetch_chart(code, "5d", timeout, "1h")).get(broken) or {}).get("close")
        else:
            day = fetch_chart(code, "1d", timeout).get("meta") or {}
            same = day.get("regularMarketTime") and session_date(day["regularMarketTime"], day) == quote["session"]
            prev = day.get("chartPreviousClose") if same else None
    except Exception:  # noqa: BLE001  取不到就沿用原来的基准,没有基准就没有涨跌
        return quote
    if prev:
        quote.update(prev_close=prev, pct=(quote["price"] / prev - 1) * 100)
    return quote


def daily_bars(chart: dict, now: datetime | None = None, hourly: dict | None = None) -> list[dict]:
    """chart 接口的日线 → 已收盘且高低收齐全的整根 K 线 {time, session, open, high, low, close, volume},升序。

    - 还在交易的那一根不要:盘中的收盘价和成交量都没定,不能和完整的日线一起算指标;
    - 最近一个交易日缺的字段用 meta 里的现价与当日高低点补,那就是当天的收盘数据;
    - 港股的占位行:最近一个交易日同样用 meta 补,更早的用小时线 hourly 重建;那天没有成交(停牌)就保留;
    - 其他缺高低收的行整根去掉。open 与 volume 可能为 None。
    """
    now = now or datetime.now(timezone.utc)
    meta = chart.get("meta") or {}
    at, regular = meta.get("regularMarketTime"), (meta.get("currentTradingPeriod") or {}).get("regular") or {}
    latest = None if at is None else session_date(at, meta)
    trading = at is not None and regular.get("start", at + 1) <= at and now.timestamp() < regular.get("end", 0)
    from_meta = {"high": meta.get("regularMarketDayHigh"), "low": meta.get("regularMarketDayLow"),
                 "close": meta.get("regularMarketPrice"), "volume": meta.get("regularMarketVolume")}
    traded, rows = _by_session(hourly or {}), {}
    for ts, row in _chart_rows(chart):
        day = session_date(ts, meta)
        if _hollow(row, meta):
            if (traded.get(day) or {}).get("volume"):
                row = {k: traded[day][k] for k in FIELDS}
            if day == latest and from_meta["volume"]:
                row = {"open": row["open"]}
        rows.setdefault(day, {"time": ts}).update({k: v for k, v in row.items() if v is not None})
    if latest:
        last = rows.setdefault(latest, {"time": at})
        last.update({k: v for k, v in from_meta.items() if last.get(k) is None})
        if trading:
            del rows[latest]
    return [{"session": day, "open": None, "volume": None, **row} for day, row in sorted(rows.items())
            if row.get("high") and row.get("low") and row.get("close")]


def true_splits(chart: dict) -> list[dict]:
    """拆股 [{date, ratio}]。分拆子公司时雅虎也会报一条,比例是 1272:1000 这样的:股数没有变,不算。"""
    meta = chart.get("meta") or {}
    return [{"date": session_date(e["date"], meta), "ratio": e["numerator"] / e["denominator"]}
            for e in ((chart.get("events") or {}).get("splits") or {}).values() if min(e["numerator"], e["denominator"]) < 100]


def _rebuild_session(code: str, session: str, timeout: int) -> dict | None:
    """用小时线合成美股缺失的一根日线;它恰好是上一交易日时,收盘取 1d 窗口的 chartPreviousClose(官方收盘价)。"""
    bar = _by_session(fetch_chart(code, "5d", timeout, "1h")).get(session)
    if not bar:
        return None
    day = fetch_chart(code, "1d", timeout).get("meta") or {}
    if day.get("chartPreviousClose") and day.get("regularMarketTime") and nyse.previous_session(session_date(day["regularMarketTime"], day)) == session:
        close = day["chartPreviousClose"]
        bar.update(close=close, high=max(bar["high"], close), low=min(bar["low"], close))
    return {"session": session, **bar}


RECENT_SESSIONS = 3   # 检查最近几个美股交易日有没有缺日线


def fetch_daily(symbol: str, range_: str = "1y", now: datetime | None = None, timeout: int = 20) -> dict:
    """MARKET:CODE → {bars, missing, splits, meta}:整根对齐、只含已收盘交易日的日线,以及同一区间里的拆股。

    美股按交易日历检查最近 RECENT_SESSIONS 个交易日,缺哪一根就用小时线补;补不回来的日期放进 missing,
    由调用方决定跳过还是报错。停牌或退市的标的最后一根早于窗口,不算缺。其他市场没有日历,missing 恒为空。
    港股有占位行时多取一次小时线(雅虎最多给两年)来重建,取不到就保留占位行。
    """
    now = now or datetime.now(timezone.utc)
    code = chart_code(symbol)
    chart = fetch_chart(code, range_, timeout)
    hourly = None
    if any(_hollow(row, chart.get("meta") or {}) for _, row in _chart_rows(chart)):
        try:
            hourly = fetch_chart(code, range_, timeout, "1h")
        except Exception as e:  # noqa: BLE001
            print(f"[yahoo] {symbol} 的占位日线没有补上,小时线取不到: {e}")
    bars = daily_bars(chart, now, hourly)
    missing: list[str] = []
    if symbol.startswith("US:") and bars:
        expected = [nyse.last_closed(now)]
        while len(expected) < RECENT_SESSIONS:
            expected.append(nyse.previous_session(expected[-1]))
        have = {b["session"] for b in bars}
        if bars[-1]["session"] >= expected[-1]:
            for session in sorted(set(expected) - have):
                if session < bars[0]["session"]:
                    continue   # 上市前
                try:
                    bar = _rebuild_session(code, session, timeout)
                except Exception:  # noqa: BLE001  补不回来就如实报缺
                    bar = None
                if bar:
                    bars.append(bar)
                else:
                    missing.append(session)
            bars.sort(key=lambda b: b["session"])
    return {"bars": bars, "missing": missing, "splits": true_splits(chart), "meta": chart.get("meta") or {}}
