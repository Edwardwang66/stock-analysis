"""选股前瞻胜率:入选日线定位、固定持有期收益、分段统计。"""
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

    def test_exact_date_wins_when_price_matches_it(self) -> None:
        bars = series(2, [100.0, 101.0, 102.0])
        self.assertEqual(w.entry_index(bars, "2026-11-04", 102.05), 2)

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
        picks = w.forward_returns(history, bars)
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
        picks = w.forward_returns(history, {"US:A": series(2, [0.0, 1.0])})
        self.assertEqual(picks, [])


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
