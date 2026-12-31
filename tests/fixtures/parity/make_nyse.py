"""美股日历的共享样例 nyse.json:每年全天休市的工作日与 13:00 收盘的交易日,由 stock_core/nyse.py 推算。

    python -m tests.fixtures.parity.make_nyse --write

只有改了日历规则、加了临时休市或想换年份时才需要重跑。tests/test_nyse.py 与前端的 nyse.test.mjs 都和它比较。
"""
import json
import pathlib
import sys
from datetime import date, timedelta

from stock_core import nyse

PATH = pathlib.Path(__file__).with_name("nyse.json")
YEARS = range(2024, 2033)


def calendar() -> dict[str, dict[str, list[str]]]:
    out = {}
    for year in YEARS:
        days = [date(year, 1, 1) + timedelta(days=i) for i in range((date(year + 1, 1, 1) - date(year, 1, 1)).days)]
        weekdays = [d.isoformat() for d in days if d.weekday() < 5]
        out[str(year)] = {"closed": [d for d in weekdays if not nyse.is_session(d)],
                          "early": [d for d in weekdays if nyse.is_early_close(d)]}
    return out


if __name__ == "__main__":
    if "--write" not in sys.argv:
        sys.exit(__doc__)
    PATH.write_text(json.dumps(calendar(), indent=1) + "\n", encoding="utf-8")
    print(PATH)
