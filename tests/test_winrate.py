"""选股前瞻胜率:入选日线定位、重复记录、拆股换算、固定持有期收益、分段统计。"""
import unittest
from datetime import datetime, timezone

from stock_core.jobs import winrate as w


def series(start_day: int, closes: list[float]) -> list[tuple[str, float]]:
    return [(f"2026-11-{start_day + i:02d}", c) for i, c in enumerate(closes)]


class EntryIndexTests(unittest.TestCase):
    def test_late_run_date_is_matched_back_to_the_bar_with_the_pick_price(self) -> None:
        bars = series(2, [100.0, 101.0, 102.0, 103.0])
        # 入库日期是 11-05,但入选价是 11-03 的收盘价(任务迟到两天)
        self.assertEqual(w.entry_index(bars, "2026-11-05", 101.0), 1)

    def test_a_next_day_that_closed_nearby_is_not_the_pick_day(self) -> None:
        """入库日期晚一天、次日收盘只差 0.1% 时,曾把入场认晚一天。"""
        bars = series(2, [100.0, 100.1, 105.0])
        self.assertEqual(w.entry_index(bars, "2026-11-03", 100.0), 0)

    def test_the_match_nearest_the_record_date_wins(self) -> None:
        bars = series(2, [100.0, 101.0, 100.0, 103.0])
        self.assertEqual(w.entry_index(bars, "2026-11-05", 100.0), 2)

    def test_pick_price_before_a_split_matches_the_adjusted_close(self) -> None:
        bars = series(2, [100.13, 101.0, 102.0])
        self.assertEqual(w.entry_index(bars, "2026-11-04", 200.26, [{"date": "2026-11-20", "ratio": 2.0}]), 0)

    def test_falls_back_to_latest_bar_on_or_before_date(self) -> None:
        bars = series(2, [100.0, 101.0, 102.0])
        self.assertEqual(w.entry_index(bars, "2026-11-08", 55.0), 2)   # 价格对不上,取最近一根
        self.assertEqual(w.entry_index(bars, "2026-11-03", None), 1)

    def test_no_bar_in_lookback_window(self) -> None:
        self.assertIsNone(w.entry_index(series(2, [100.0]), "2026-11-20", 100.0))
        self.assertIsNone(w.entry_index([], "2026-11-20", 100.0))


class ForwardReturnTests(unittest.TestCase):
    def test_returns_use_nth_bar_after_entry_and_skip_unfinished_windows(self) -> None:
        bars = {"US:A": series(2, [100.0, 110.0, 120.0, 90.0, 95.0, 105.0, 130.0])}
        history = [{"date": "2026-11-02", "items": [{"symbol": "US:A", "score": 85, "pick_price": 100.0}]},
                   {"date": "2026-11-07", "items": [{"symbol": "US:A", "score": 90, "pick_price": 105.0}]}]
        picks = w.forward_returns(history, bars, {})
        self.assertEqual(len(picks), 2)
        first, second = picks
        self.assertAlmostEqual(first["rets"]["d1"]["ret"], 0.10)
        self.assertAlmostEqual(first["rets"]["d5"]["ret"], 0.05)
        self.assertNotIn("d20", first["rets"])
        self.assertAlmostEqual(second["rets"]["d1"]["ret"], 130.0 / 105.0 - 1)
        self.assertNotIn("d5", second["rets"])

    def test_pick_without_bars_or_price_is_dropped(self) -> None:
        history = [{"date": "2026-11-02", "items": [{"symbol": "US:MISSING", "score": 80, "pick_price": 10.0},
                                                    {"symbol": "US:A", "score": 80, "pick_price": 0}]}]
        picks = w.forward_returns(history, {"US:A": series(2, [0.0, 1.0])}, {})
        self.assertEqual(picks, [])

    def test_the_same_close_logged_under_two_dates_counts_once(self) -> None:
        item = {"symbol": "US:A", "score": 85, "pick_price": 100.0}
        history = [{"date": "2026-11-03", "items": [item]}, {"date": "2026-11-04", "items": [item]},
                   {"date": "2026-11-05", "items": [{**item, "pick_price": 102.0}]}]
        picks = w.forward_returns(history, {"US:A": series(2, [100.0, 101.0, 102.0, 103.0])}, {})
        self.assertEqual([p["date"] for p in picks], ["2026-11-02", "2026-11-04"])

    def test_two_identical_closes_follow_the_rest_of_the_list(self) -> None:
        """US:B 在 11-02、11-03 收盘价相同;同一份清单里其他标的都是 11-02 的价格,它也算 11-02 入选。"""
        bars = {"US:A": series(2, [100.0, 101.0, 102.0]), "US:B": series(2, [50.0, 50.0, 55.0]), "US:C": series(2, [70.0, 71.0, 72.0])}
        day = {"date": "2026-11-03", "items": [{"symbol": s, "score": 85, "pick_price": bars[s][0][1]} for s in bars]}
        self.assertEqual(w.list_session(day, bars, {}), "2026-11-02")
        self.assertEqual([p["date"] for p in w.forward_returns([day], bars, {})], ["2026-11-02"] * 3)
        alone = {**day, "items": day["items"][1:2]}       # 没有旁证时仍取离入库日期最近的一天
        self.assertEqual([p["date"] for p in w.forward_returns([alone], bars, {})], ["2026-11-03"])

    def test_a_split_after_the_pick_is_not_a_loss(self) -> None:
        """入选价 170,之后 2:1 拆股,Yahoo 的历史收盘价变成 85:收益按 85 起算。"""
        bars, splits = {"US:A": series(2, [85.0, 86.7, 88.0])}, {"US:A": [{"date": "2026-11-04", "ratio": 2.0}]}
        history = [{"date": "2026-11-02", "items": [{"symbol": "US:A", "score": 85, "pick_price": 170.0}]},
                   {"date": "2026-11-04", "items": [{"symbol": "US:A", "score": 85, "pick_price": 88.0}]}]
        before, after = w.forward_returns(history, bars, splits)
        self.assertAlmostEqual(before["rets"]["d1"]["ret"], 0.02)
        self.assertEqual((before["pick_price"], after["pick_price"]), (85.0, 88.0))    # 拆股当天及以后入选的不换算


class SplitTests(unittest.TestCase):
    CHART = {
        "timestamp": [1798468200, 1798554600], "indicators": {"quote": [{"high": [86.0, 87.0], "low": [84.0, 85.0], "close": [85.0, 86.7]}]},
        "meta": {"gmtoffset": -18000, "regularMarketTime": 1798554600, "regularMarketPrice": 86.7,
                 "currentTradingPeriod": {"regular": {"start": 1798554600, "end": 1798578000}}},
        "events": {"splits": {"1": {"date": 1798554600, "numerator": 2, "denominator": 1}, "0": {"date": 1767364200, "numerator": 1, "denominator": 5}}},
    }

    def test_closes_come_from_finished_sessions_and_splits_are_sorted(self) -> None:
        closes, splits = w.parse_closes(self.CHART, datetime(2026, 12, 29, 16, tzinfo=timezone.utc))   # 12-29 还在交易
        self.assertEqual(closes, [("2026-12-28", 85.0)])
        self.assertEqual(splits, [{"date": "2026-01-02", "ratio": 0.2}, {"date": "2026-12-29", "ratio": 2.0}])
        self.assertEqual([w.split_factor(splits, d) for d in ("2025-12-31", "2026-01-02", "2026-12-28", "2026-12-29")], [0.4, 2.0, 2.0, 1])

    def test_only_splits_after_the_first_pick_are_published(self) -> None:
        history = [{"date": "2026-11-02", "items": [{"symbol": "US:A"}, {"symbol": "US:B"}]}, {"date": "2026-12-01", "items": [{"symbol": "US:A"}]}]
        old, new = {"date": "2026-10-01", "ratio": 4.0}, {"date": "2026-11-20", "ratio": 2.0}
        self.assertEqual(w.splits_since_pick(history, {"US:A": [old, new], "US:B": [old]}), {"US:A": [new]})


class SummaryTests(unittest.TestCase):
    def test_cells_bands_and_extremes(self) -> None:
        def pick(sym, score, ret):
            return {"symbol": sym, "date": "2026-11-02", "score": score, "pick_price": 100.0,
                    "rets": {"d1": {"ret": ret, "price": 100.0 * (1 + ret)}}}

        doc = w.summarize([pick("US:A", 80, 0.02), pick("US:B", 84, -0.01), pick("US:C", 85, 0.04), pick("US:D", 93, 0.0)],
                          picks_total=5, now=datetime(2026, 12, 10, tzinfo=timezone.utc))
        d1 = doc["windows"]["d1"]
        self.assertEqual((d1["n"], d1["win_rate"]), (4, 0.5))          # 收益为 0 不算赢
        self.assertAlmostEqual(d1["avg_ret"], 0.0125)
        self.assertEqual((d1["best"]["symbol"], d1["worst"]["symbol"]), ("US:C", "US:B"))
        self.assertEqual({k: v["n"] for k, v in d1["by_score_band"].items()}, {"80-84": 2, "85-89": 1, "90+": 1})
        self.assertEqual(doc["windows"]["d5"], {"n": 0, "win_rate": None, "avg_ret": None, "best": None, "worst": None,
                                                "by_score_band": {b: {"n": 0, "win_rate": None, "avg_ret": None, "best": None, "worst": None}
                                                                  for b in ("80-84", "85-89", "90+")}})
        self.assertEqual((doc["picks_total"], doc["priced"], doc["holding"]), (5, 4, "trading_days"))
        self.assertEqual(doc["generated_at"], "2026-12-10T00:00:00+00:00")


if __name__ == "__main__":
    unittest.main()
