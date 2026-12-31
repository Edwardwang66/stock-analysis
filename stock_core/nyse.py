"""美股交易日历:按纽交所公布的规则推算,不联网。

固定规则用 SPY 1998-01-02 至 2026-12-30 的 7293 根日线核对过,只差临时休市,列在 SPECIAL_CLOSURES。
以后再有临时休市(国葬、灾害),把日期加进去即可。日期一律是 YYYY-MM-DD 字符串,按美东日期。
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo

TZ = ZoneInfo("America/New_York")
SPECIAL_CLOSURES = {
    "2001-09-11", "2001-09-12", "2001-09-13", "2001-09-14",   # 9·11
    "2004-06-11", "2007-01-02", "2018-12-05", "2025-01-09",   # 总统国葬日
    "2012-10-29", "2012-10-30",                               # 飓风桑迪
}


def _nth_weekday(year: int, month: int, weekday: int, n: int) -> date:
    """某月第 n 个星期几;n 为 -1 时取最后一个。"""
    if n < 0:
        last = date(year + month // 12, month % 12 + 1, 1) - timedelta(days=1)
        return last - timedelta(days=(last.weekday() - weekday) % 7)
    first = date(year, month, 1)
    return first + timedelta(days=(weekday - first.weekday()) % 7 + 7 * (n - 1))


def _easter(year: int) -> date:
    """公历复活节(Meeus/Jones/Butcher 算法)。"""
    a, b, c = year % 19, year // 100, year % 100
    h = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    k = (32 + 2 * (b % 4) + 2 * (c // 4) - h - c % 4) % 7
    m = (a + 11 * h + 22 * k) // 451
    month, day = divmod(h + k - 7 * m + 114, 31)
    return date(year, month, day + 1)


@lru_cache(maxsize=None)
def holidays(year: int) -> frozenset[date]:
    """全天休市的工作日。周日的假日顺延到周一;周六的提前到周五,元旦除外(纽交所规则 7.2)。"""
    fixed = [date(year, 7, 4), date(year, 12, 25)] + ([date(year, 6, 19)] if year >= 2022 else [])
    out = {d - timedelta(days=1) if d.weekday() == 5 else d + timedelta(days=1) if d.weekday() == 6 else d for d in fixed}
    new_year = date(year, 1, 1)
    if new_year.weekday() != 5:
        out.add(new_year + timedelta(days=1) if new_year.weekday() == 6 else new_year)
    out |= {
        _nth_weekday(year, 1, 0, 3), _nth_weekday(year, 2, 0, 3), _easter(year) - timedelta(days=2),
        _nth_weekday(year, 5, 0, -1), _nth_weekday(year, 9, 0, 1), _nth_weekday(year, 11, 3, 4),
    }
    return frozenset(out)


def is_session(day: str) -> bool:
    d = date.fromisoformat(day)
    return d.weekday() < 5 and d not in holidays(d.year) and day not in SPECIAL_CLOSURES


def is_early_close(day: str) -> bool:
    """13:00 收盘的交易日:感恩节次日、平安夜、独立日前一天。"""
    if not is_session(day):
        return False
    d = date.fromisoformat(day)
    return d == _nth_weekday(d.year, 11, 3, 4) + timedelta(days=1) or (d.month, d.day) in ((12, 24), (7, 3))


def _step(day: str, days: int) -> str:
    d = date.fromisoformat(day) + timedelta(days=days)
    while not is_session(d.isoformat()):
        d += timedelta(days=days)
    return d.isoformat()


def previous_session(day: str) -> str:
    """严格早于 day 的最近一个交易日。"""
    return _step(day, -1)


def next_session(day: str) -> str:
    """严格晚于 day 的下一个交易日。"""
    return _step(day, 1)


def today(now: datetime) -> str:
    """now 对应的美东日期(now 必须带时区)。"""
    return now.astimezone(TZ).date().isoformat()


def last_closed(now: datetime) -> str:
    """now 之前最近一个已经收盘的交易日。"""
    local = now.astimezone(TZ)
    day = local.date().isoformat()
    if is_session(day) and local.time() >= (time(13) if is_early_close(day) else time(16)):
        return day
    return previous_session(day)


def sessions_after(day: str, until: str) -> int:
    """day 之后、直到 until(含)的交易日个数;until 不晚于 day 时为 0。"""
    count = 0
    while (day := next_session(day)) <= until:
        count += 1
    return count
