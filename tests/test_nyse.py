"""美股交易日历:与真实休市日核对,并覆盖周末顺延、提前收盘与跨年。"""
import json
from datetime import date, datetime, timedelta, timezone

import pytest

from stock_core import nyse
from tests.fixtures.parity import make_nyse

# SPY 日线里 2020-01-01 至 2026-12-30 没有成交的工作日
CLOSED = """2020-01-01 2020-01-20 2020-02-17 2020-04-10 2020-05-25 2020-07-03 2020-09-07 2020-11-26 2020-12-25
2021-01-01 2021-01-18 2021-02-15 2021-04-02 2021-05-31 2021-07-05 2021-09-06 2021-11-25 2021-12-24
2022-01-17 2022-02-21 2022-04-15 2022-05-30 2022-06-20 2022-07-04 2022-09-05 2022-11-24 2022-12-26
2023-01-02 2023-01-16 2023-02-20 2023-04-07 2023-05-29 2023-06-19 2023-07-04 2023-09-04 2023-11-23 2023-12-25
2024-01-01 2024-01-15 2024-02-19 2024-03-29 2024-05-27 2024-06-19 2024-07-04 2024-09-02 2024-11-28 2024-12-25
2025-01-01 2025-01-09 2025-01-20 2025-02-17 2025-04-18 2025-05-26 2025-06-19 2025-07-04 2025-09-01 2025-11-27 2025-12-25
2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25""".split()


def utc(*parts: int) -> datetime:
    return datetime(*parts, tzinfo=timezone.utc)


def test_matches_every_real_closure_since_2020():
    days = [(date(2020, 1, 1) + timedelta(days=i)).isoformat() for i in range((date(2026, 12, 30) - date(2020, 1, 1)).days + 1)]
    weekdays = [d for d in days if date.fromisoformat(d).weekday() < 5]
    assert [d for d in weekdays if not nyse.is_session(d)] == CLOSED
    assert not any(nyse.is_session(d) for d in days if date.fromisoformat(d).weekday() >= 5)


def test_new_year_on_saturday_is_not_moved_to_friday():
    assert nyse.is_session("2027-12-31")          # 2028-01-01 是周六,不提前休市
    assert not nyse.is_session("2027-12-24")      # 2027-12-25 是周六,提前到周五


def test_neighbouring_sessions_skip_weekends_and_holidays():
    assert nyse.previous_session("2027-01-04") == "2026-12-31"
    assert nyse.next_session("2026-12-31") == "2027-01-04"
    assert nyse.sessions_after("2026-12-31", "2027-01-03") == 0
    assert nyse.sessions_after("2026-12-30", "2027-01-05") == 3
    assert nyse.sessions_after("2027-01-05", "2026-12-30") == 0


@pytest.mark.parametrize("now,session", [
    (utc(2026, 12, 31, 20, 59), "2026-12-30"),   # 冬令时 16:00 收盘 = 21:00 UTC
    (utc(2026, 12, 31, 21, 0), "2026-12-31"),
    (utc(2027, 1, 1, 1, 0), "2026-12-31"),       # UTC 已跨日,美东仍是前一天晚上
    (utc(2027, 1, 3, 12, 0), "2026-12-31"),      # 元旦加周末
    (utc(2026, 12, 24, 18, 0), "2026-12-24"),    # 平安夜 13:00 收盘
    (utc(2026, 7, 1, 20, 0), "2026-07-01"),      # 夏令时 16:00 收盘 = 20:00 UTC
])
def test_last_closed(now, session):
    assert nyse.last_closed(now) == session


def test_early_closes():
    year = [(date(2026, 1, 1) + timedelta(days=i)).isoformat() for i in range(365)]
    assert [d for d in year if nyse.is_early_close(d)] == ["2026-11-27", "2026-12-24"]   # 7 月 3 日当年全天休市


def test_shared_calendar_is_up_to_date():
    """前端(frontend/lib/nyse.ts)按同一份样例比对;改了规则却没有重新生成,这里先失败。"""
    assert json.loads(make_nyse.PATH.read_text(encoding="utf-8")) == make_nyse.calendar()
