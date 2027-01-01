"""盘中快照:事件的判定、事件热度榜的滚动累计与过期快照保护。"""
import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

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

    def rounds(self, symbol: str, quotes: list[dict], fresh: bool = True) -> list[tuple]:
        """依次比较各轮报价,返回 [(第几轮, 事件, 数值)]。"""
        out, prev = [], None
        for i, q in enumerate(quotes):
            cur = {"price": 100.0, "session": "2026-12-09", "high": 101.0, "low": 99.0, **q}
            out += [(i, e["kind"], e["value"]) for e in ir.compare(symbol, prev, cur, fresh)]
            prev = cur
        return out

    def test_a_low_that_flips_between_two_versions_is_reported_once(self) -> None:
        """2026-12-31 的 IBIT:雅虎的当日低点在 28.20 与 28.19 之间来回跳,同一个低点报了十几次新低。"""
        lows = [28.50, 28.20, 28.19, 28.20, 28.19, 28.20, 28.19]
        self.assertEqual(self.rounds("US:IBIT", [{"low": x} for x in lows]), [(1, "low", 28.20)])

    def test_small_steps_still_add_up_to_a_new_high(self) -> None:
        highs = [100.00, 100.03, 100.06, 100.09, 100.12]      # 每步 0.03%,累计越过 0.05% 就报
        self.assertEqual(self.rounds("US:SPY", [{"high": x} for x in highs]), [(2, "high", 100.06), (4, "high", 100.12)])

    def test_crypto_extremes_follow_the_rolling_24h_window(self) -> None:
        """旧高点移出 24 小时窗口后,再往上走是新的 24 小时高点。"""
        day = {"session": "24h"}
        quotes = [{**day, "high": x} for x in (105.0, 105.0, 102.0, 102.5)]
        self.assertEqual(self.rounds("CRYPTO:BTCUSDT", quotes), [(3, "high", 102.5)])
        self.assertEqual(self.rounds("CRYPTO:BTCUSDT", quotes, fresh=False), [])       # 隔了一个周末,窗口早换过了

    def test_extremes_left_over_from_the_previous_session_are_not_a_baseline(self) -> None:
        """2026-08-19 的阿里:开盘前报价已经换到当天,高低点还是前一天的 128.3 / 121.0,开盘后才换。"""
        rounds = [("2026-08-18", 126.7, 128.3, 121.0), *(("2026-08-19", *r) for r in (
            (126.1, 128.3, 121.05), (126.1, 128.3, 121.0), (124.6, 124.6, 124.6), (124.5, 125.9, 124.0), (123.8, 125.9, 123.5), (124.1, 126.0, 123.5)))]
        quotes = [dict(zip(("session", "price", "high", "low"), r)) for r in rounds]
        self.assertEqual([e for e in self.rounds("HK:9988", quotes) if e[1] != "move"],
                         [(4, "high", 125.9), (4, "low", 124.0), (5, "low", 123.5), (6, "high", 126.0)])
        one_sided = [{"high": None, "low": x} for x in (99.0, 99.0, 98.0, 97.0)]       # 只缺高点时,低点照常比
        self.assertEqual(self.rounds("IDX:^HSI", one_sided), [(2, "low", 98.0), (3, "low", 97.0)])

    def test_after_a_gap_only_price_moves_are_dropped(self) -> None:
        quotes = [{}, {"price": 104.0, "high": 104.5}]
        self.assertEqual(self.rounds("US:COIN", quotes), [(1, "move", 4.0), (1, "high", 104.5)])
        self.assertEqual(self.rounds("US:COIN", quotes, fresh=False), [(1, "high", 104.5)])

    def test_us_hours(self) -> None:
        at = lambda *a: ir.us_trading(datetime(*a, tzinfo=timezone.utc))  # noqa: E731
        self.assertEqual([at(2026, 12, 9, 14, 29), at(2026, 12, 9, 14, 30), at(2026, 12, 9, 21, 15), at(2026, 12, 9, 21, 16)], [False, True, True, False])
        self.assertEqual([at(2026, 7, 8, 13, 30), at(2026, 7, 8, 20, 16)], [True, False])                  # 夏令时
        self.assertEqual([at(2026, 12, 24, 18, 15), at(2026, 12, 24, 18, 16)], [True, False])              # 13:00 提前收盘
        self.assertFalse(at(2026, 12, 25, 16, 0) or at(2026, 12, 12, 16, 0))                               # 休市日、周末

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


class SnapshotTests(unittest.TestCase):
    def snapshot(self, quotes: dict, now: datetime, prev: dict | None = None) -> dict:
        """用给定的报价跑一轮 main,返回写出的快照。"""
        with tempfile.TemporaryDirectory() as tmp:
            out, pool = Path(tmp) / "latest.json", Path(tmp) / "feed" / "watchlist.json"
            pool.parent.mkdir()
            pool.write_text(json.dumps({"symbols": list(quotes)}))
            if prev:
                out.write_text(json.dumps({"at": (now - timedelta(minutes=5)).isoformat(), "snapshot": prev}))
            with mock.patch.object(ir, "OUT", out), mock.patch.object(ir, "HEAT_OUT", Path(tmp) / "heat.json"), \
                    mock.patch.object(ir, "ROOT", Path(tmp)), mock.patch.object(ir, "quote", side_effect=lambda s: dict(quotes[s])), mock.patch.object(ir.time, "sleep"):
                self.assertEqual(ir.main(now), 0)
            return json.loads(out.read_text())

    BEFORE = {"price": 100.0, "pct": 0.0, "high": 101.0, "low": 99.0, "session": "2026-12-10"}
    AFTER = {"price": 102.0, "pct": 2.0, "high": 102.5, "low": 98.5, "session": "2026-12-10"}

    def test_events_carry_kind_and_value(self) -> None:
        doc = self.snapshot({"US:A": self.AFTER}, NOW, {"US:A": self.BEFORE})
        self.assertEqual([(e["kind"], e["type"], e["value"]) for e in doc["events"]], [("move", "异动", 2.0), ("high", "新高", 102.5), ("low", "新低", 98.5)])
        self.assertEqual((doc["snapshot"]["US:A"]["hi"], doc["snapshot"]["US:A"]["lo"]), (102.5, 98.5))

    def test_us_events_stop_when_the_market_is_closed(self) -> None:
        """休市后雅虎偶尔改写已收盘那天的高低点,不是新的事件;其他市场此时可能正在交易,照常报。"""
        quotes, prev = {"US:A": self.AFTER, "HK:0700": self.AFTER}, {"US:A": self.BEFORE, "HK:0700": self.BEFORE}
        doc = self.snapshot(quotes, NOW.replace(hour=12), prev)
        self.assertEqual({e["symbol"] for e in doc["events"]}, {"HK:0700"})

    def test_summary_only_counts_the_latest_us_session(self) -> None:
        """2026-12-31 的 ROKU 停在 11-06,港股与韩股属于另一天,加密是滚动 24 小时:都不算进美股这一天的涨跌家数。"""
        def q(pct, session):
            return {**self.AFTER, "pct": pct, "session": session}
        doc = self.snapshot({"US:A": q(1.5, "2026-12-09"), "US:B": q(-2.0, "2026-12-09"), "US:C": q(-3.0, "2026-12-09"), "US:ROKU": q(9.0, "2026-11-06"),
                             "HK:0700": q(5.0, "2026-12-10"), "CRYPTO:BTCUSDT": q(7.0, "24h")}, NOW.replace(hour=12))
        summary = doc["summary"]
        self.assertEqual((summary["session"], summary["up"], summary["down"], summary["median_pct"]), ("2026-12-09", 1, 2, -2.0))
        self.assertEqual([r["symbol"] for r in summary["top"]], ["US:A", "US:B", "US:C"])
        self.assertEqual(doc["quoted"], 6)


class EmptySnapshotTests(unittest.TestCase):
    def test_empty_snapshot_keeps_the_previous_file(self) -> None:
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
        from stock_core.feed import audit
        for doc, codes in (({"at": "2026-12-31T12:42:10+00:00", "pool_size": 0, "quoted": 0}, ["critical"]),
                           ({"pool_size": 137, "quoted": 40}, ["warn"]),
                           ({"pool_size": 137, "quoted": 132}, []), (None, [])):
            with self.subTest(doc=doc), mock.patch.object(audit, "issues", []), mock.patch.object(audit, "_j", return_value=doc):
                audit.check_intraday()
                self.assertEqual([i["level"] for i in audit.issues], codes)


if __name__ == "__main__":
    unittest.main()
