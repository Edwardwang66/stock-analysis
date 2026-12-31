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


class SessionTests(unittest.TestCase):
    """2026-12-09 开盘后的第一份快照:上一份是 6 分钟前,但报价还是前一天的收盘,COIN 被记成「5分钟 +8.55%」。"""
    CLOSE = {"price": 100.0, "pct": 1.0, "high": 101.0, "low": 99.0, "session": "2026-12-08"}
    OPEN = {"price": 108.5, "pct": 8.5, "high": 109.0, "low": 104.8, "session": "2026-12-09"}

    def test_quotes_from_different_sessions_are_not_compared(self) -> None:
        self.assertEqual(ir.compare("US:COIN", self.CLOSE, self.OPEN), [])

    def test_missing_session_is_not_compared(self) -> None:
        old = {k: v for k, v in self.OPEN.items() if k != "session"}   # 旧快照没有 session
        self.assertEqual(ir.compare("US:COIN", old, self.OPEN), [])
        self.assertEqual(ir.compare("US:COIN", None, self.OPEN), [])
        self.assertEqual(ir.compare("US:COIN", old, old), [])

    def test_same_session_reports_moves_and_new_extremes(self) -> None:
        later = {**self.OPEN, "price": 110.0, "high": 110.2, "low": 104.0}
        self.assertEqual([(e["kind"], e["value"]) for e in ir.compare("US:COIN", self.OPEN, later)],
                         [("move", 1.38), ("high", 110.2), ("low", 104.0)])
        self.assertEqual(ir.compare("US:COIN", later, later), [])

    def test_largest_moves_survive_the_cap(self) -> None:
        def move(symbol, value):
            return {"symbol": symbol, "kind": "move", "value": value}
        events = [{"symbol": "H", "kind": "high", "value": 900.0}] + [move(f"S{i}", 0.8) for i in range(ir.MAX_EVENTS)] + [move("BIG", -6.5)]
        kept = ir.top_events(events)
        self.assertEqual(len(kept), ir.MAX_EVENTS)
        self.assertEqual(kept[0]["symbol"], "BIG")
        self.assertNotIn("H", [e["symbol"] for e in kept])


class EventFieldTests(unittest.TestCase):
    def test_events_carry_kind_and_value(self) -> None:
        from unittest import mock
        import json, os, tempfile
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "latest.json")
            prev = {"at": (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat(),
                    "snapshot": {"US:A": {"price": 100.0, "pct": 0.0, "high": 101.0, "low": 99.0, "session": "2026-12-10"}}}
            with open(out, "w") as fh:
                json.dump(prev, fh)
            quote = {"price": 102.0, "pct": 2.0, "high": 102.5, "low": 98.5, "session": "2026-12-10"}
            with mock.patch.object(ir, "OUT", __import__("pathlib").Path(out)), \
                    mock.patch.object(ir, "HEAT_OUT", __import__("pathlib").Path(tmp) / "heat.json"), \
                    mock.patch.object(ir, "jload", side_effect=lambda p, d: {"symbols": ["US:A"]} if "watchlist" in str(p) else json.load(open(p)) if str(p).startswith(tmp) and os.path.exists(p) else d), \
                    mock.patch.object(ir, "quote", return_value=quote), mock.patch.object(ir.time, "sleep"):
                ir.main()
            events = {e["kind"]: e for e in json.load(open(out))["events"]}
        self.assertEqual(events["move"]["value"], 2.0)
        self.assertEqual(events["move"]["type"], "异动")
        self.assertEqual(events["high"]["value"], 102.5)
        self.assertEqual(events["low"]["value"], 98.5)


class EmptySnapshotTests(unittest.TestCase):
    def test_empty_snapshot_keeps_the_previous_file(self) -> None:
        import tempfile
        from pathlib import Path
        from unittest import mock
        cases = {"候选池为空": ({}, None), "全部取不到报价": ({"symbols": ["US:A"]}, None)}
        for name, (watchlist, quote) in cases.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as tmp:
                out, heat = Path(tmp) / "latest.json", Path(tmp) / "event-heat.json"
                out.write_text('{"at": "旧的"}')
                with mock.patch.object(ir, "OUT", out), mock.patch.object(ir, "HEAT_OUT", heat), \
                        mock.patch.object(ir, "jload", side_effect=lambda p, d: watchlist if "watchlist" in str(p) else d), \
                        mock.patch.object(ir, "quote", return_value=quote), mock.patch.object(ir.time, "sleep"):
                    self.assertEqual(ir.main(), 1)
                self.assertEqual(out.read_text(), '{"at": "旧的"}')
                self.assertFalse(heat.exists())

    def test_audit_flags_a_fresh_snapshot_without_quotes(self) -> None:
        from unittest import mock
        from stock_core.feed import audit
        for doc, codes in (({"at": "2026-12-31T12:42:10+00:00", "pool_size": 0, "quoted": 0}, ["critical"]),
                           ({"pool_size": 137, "quoted": 40}, ["warn"]),
                           ({"pool_size": 137, "quoted": 132}, []), (None, [])):
            with self.subTest(doc=doc), mock.patch.object(audit, "issues", []), mock.patch.object(audit, "_j", return_value=doc):
                audit.check_intraday()
                self.assertEqual([i["level"] for i in audit.issues], codes)


if __name__ == "__main__":
    unittest.main()
