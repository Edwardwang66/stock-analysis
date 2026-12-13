"""盘中快照:事件热度榜的滚动累计与过期快照保护。"""
import unittest
from datetime import datetime, timedelta, timezone

from stock_core.jobs import intraday_report as ir

NOW = datetime(2026, 12, 10, 15, 0, tzinfo=timezone.utc)


def ev(symbol: str, kind: str) -> dict:
    return {"symbol": symbol, "type": kind, "detail": "", "price": 1.0}


class HeatTests(unittest.TestCase):
    def test_counts_accumulate_within_a_day_and_rank_by_total(self) -> None:
        heat = ir.update_heat({}, [ev("US:A", "异动"), ev("US:A", "新高"), ev("US:B", "新低")], NOW)
        heat = ir.update_heat(heat, [ev("US:B", "新低"), ev("US:B", "异动"), ev("US:C", "放量")], NOW + timedelta(minutes=5))
        self.assertEqual(heat["items"], [
            {"symbol": "US:B", "moves": 1, "highs": 0, "lows": 2, "total": 3},
            {"symbol": "US:A", "moves": 1, "highs": 1, "lows": 0, "total": 2},
        ])
        self.assertEqual(list(heat["days"]), ["2026-12-10"])
        self.assertEqual(heat["window_days"], 7)

    def test_days_outside_window_are_dropped(self) -> None:
        old = {"days": {"2026-12-03": {"US:OLD": {"moves": 9, "highs": 0, "lows": 0}},
                        "2026-12-04": {"US:KEEP": {"moves": 1, "highs": 0, "lows": 0}}}}
        heat = ir.update_heat(old, [ev("US:KEEP", "新高")], NOW)
        self.assertEqual(sorted(heat["days"]), ["2026-12-04", "2026-12-10"])
        self.assertEqual(heat["items"], [{"symbol": "US:KEEP", "moves": 1, "highs": 1, "lows": 0, "total": 2}])

    def test_empty_round_still_rolls_the_window(self) -> None:
        old = {"days": {"2026-11-01": {"US:OLD": {"moves": 1, "highs": 0, "lows": 0}}}}
        self.assertEqual(ir.update_heat(old, [], NOW)["items"], [])


class FreshnessTests(unittest.TestCase):
    def test_only_recent_snapshots_are_compared(self) -> None:
        at = lambda seconds: {"at": (NOW - timedelta(seconds=seconds)).isoformat()}  # noqa: E731
        self.assertTrue(ir.prev_is_fresh(at(310), NOW))
        self.assertFalse(ir.prev_is_fresh(at(ir.MAX_PREV_AGE + 1), NOW))   # 隔夜或断档
        self.assertFalse(ir.prev_is_fresh(at(-60), NOW))                   # 时间在未来
        self.assertFalse(ir.prev_is_fresh({}, NOW))
        self.assertFalse(ir.prev_is_fresh({"at": "2026-12-10T14:58:00"}, NOW))  # 没有时区



class EventFieldTests(unittest.TestCase):
    def test_events_carry_kind_and_value(self) -> None:
        from unittest import mock
        import json, os, tempfile
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "latest.json")
            prev = {"at": (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat(),
                    "snapshot": {"US:A": {"price": 100.0, "pct": 0.0, "high": 101.0, "low": 99.0}}}
            with open(out, "w") as fh:
                json.dump(prev, fh)
            quote = {"price": 102.0, "pct": 2.0, "high": 102.5, "low": 98.5}
            with mock.patch.object(ir, "OUT", __import__("pathlib").Path(out)), \
                    mock.patch.object(ir, "HEAT_OUT", __import__("pathlib").Path(tmp) / "heat.json"), \
                    mock.patch.object(ir, "jload", side_effect=lambda p, d: json.load(open(p)) if os.path.exists(p) else ({"symbols": ["US:A"]} if "watchlist" in str(p) else d)), \
                    mock.patch.object(ir, "quote", return_value=quote), mock.patch.object(ir.time, "sleep"):
                ir.main()
            events = {e["kind"]: e for e in json.load(open(out))["events"]}
        self.assertEqual(events["move"]["value"], 2.0)
        self.assertEqual(events["move"]["type"], "异动")
        self.assertEqual(events["high"]["value"], 102.5)
        self.assertEqual(events["low"]["value"], 98.5)


if __name__ == "__main__":
    unittest.main()
