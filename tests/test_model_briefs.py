"""数字核对、简报的模型输出校验与排版。"""
import json
import unittest

from stock_core.jobs import market_brief as mb
from stock_core.model import briefs
from stock_core.model import client as model_client
from stock_core.model.grounding import ungrounded_numbers

from test_model_notes import make_client, response  # noqa: E402


class GroundingTests(unittest.TestCase):
    FACTS = {"price": 181.234567, "ret": 0.0512, "rev": 35082000000, "pct": -1.06, "rs": 99, "items": [{"oi": 397000000}]}

    def test_quoted_rounded_scaled_and_signed_numbers_are_grounded(self) -> None:
        text = "价格 181.23,近 20 日 +5.12%(0.05),营收 350.8 亿,350.82亿,下跌 1.06%,OI 3.97 亿,RS 99。"
        self.assertEqual(ungrounded_numbers(text, self.FACTS), [])

    def test_invented_or_computed_numbers_are_reported_once(self) -> None:
        text = "目标 250.5,估值 32.4 倍,再说一次 250.5,合计 1,234。"
        self.assertEqual(ungrounded_numbers(text, self.FACTS), ["250.5", "32.4", "1,234"])

    def test_dates_times_years_and_small_integers_are_ignored(self) -> None:
        text = "2026-12-10 15:47 的快照,2026 年,12 月 10 日,第 9 根,5 日,前 15 只,200 日均线。"
        self.assertEqual(ungrounded_numbers(text, {}), [])

    def test_comma_separated_parameters_are_not_read_as_one_number(self) -> None:
        # 系统提示里就写着「SuperTrend(10,3)」,模型照抄时不能被当成 103 而整份作废
        text = "SuperTrend(10,3) 空头,MACD(12,26,9) 走弱;合计 1,234,另有 35,082,000,000。"
        self.assertEqual(ungrounded_numbers(text, self.FACTS), ["1,234"])

    def test_english_magnitudes_in_headlines_can_be_quoted_in_chinese_units(self) -> None:
        facts = {"news": ["Apple's Inventory Just Hit a Record $14.5 Billion", "Raises $250M at a $1.2 trillion valuation"]}
        self.assertEqual(ungrounded_numbers("库存 145 亿美元,融资 2.5 亿美元,估值 1.2 万亿美元", facts), [])
        self.assertEqual(ungrounded_numbers("库存 146 亿美元", facts), ["146"])

    def test_more_precision_than_the_fact_is_not_grounded(self) -> None:
        self.assertEqual(ungrounded_numbers("价格 181.2399", self.FACTS), ["181.2399"])

    def test_a_percentage_must_move_the_way_the_fact_says(self) -> None:
        facts = {"es": -1.31, "soxl": 9.91, "breadth": 39.1, "week52": "距高 -38.3% · 12分位", "news": "Shares jump 5.2%"}
        right = "标普期货跌 1.31%(跌幅 -1.31%),SOXL 涨约 9.91%,较高点下跌 38.3%,广度跌至 39.1%,标题说上涨 5.2%,区间 5-9.91%,变动 1.31%。"
        self.assertEqual(ungrounded_numbers(right, facts), [])
        self.assertEqual(ungrounded_numbers("标普期货涨1.31%,SOXL 下跌 9.91%,较高点 +38.3%", facts), ["1.31", "9.91", "38.3"])

    def test_only_ratios_can_be_written_as_percentages(self) -> None:
        self.assertEqual(ungrounded_numbers("占 39.1%", {"share": 0.391}), [])
        self.assertEqual(ungrounded_numbers("SOXL 跌 991%", {"soxl": -9.91}), ["991"])


FACTS = {"date": "2026-12-10", "screener": {"count": 24, "top": [{"symbol": "US:PANW", "score": 85}]},
         "intraday": {"summary": {"up": 29, "down": 94, "median_pct": -1.06}}}
GOOD = {"headline": "普跌日,池内 29 涨 94 跌。", "paragraphs": ["中位数 -1.06%,弱势明显。", "看多清单 24 只,PANW 85 分居前。"],
        "watch": ["PANW 的强势能否延续。"]}


class BriefOutputTests(unittest.TestCase):
    def test_good_output_is_returned_trimmed(self) -> None:
        client, sdk = make_client(response({**GOOD, "headline": "  普跌日,池内 29 涨 94 跌。 "}))
        out = briefs.model_brief("close", FACTS, client)
        self.assertEqual(out["headline"], "普跌日,池内 29 涨 94 跌。")
        sent = json.loads(sdk.calls[0]["messages"][0]["content"])
        self.assertEqual(sent["kind"], "close")
        self.assertEqual(sdk.calls[0]["output_config"]["format"]["schema"], briefs.BRIEF_SCHEMA)

    def test_unusable_outputs_raise(self) -> None:
        cases = {
            "invented number": {**GOOD, "paragraphs": ["中位数 -1.06%。", "成交额 4321.5 亿。"]},
            "advice": {**GOOD, "watch": ["可以逢低买入 PANW。"]},
            "too short": {**GOOD, "paragraphs": ["只有一段。"]},
            "no headline": {**GOOD, "headline": " "},
            "too many watch items": {**GOOD, "watch": ["a"] * 6},
            "paragraph too long": {**GOOD, "paragraphs": ["很长" * 300, "第二段。"]},
        }
        for name, data in cases.items():
            with self.subTest(name):
                client, _ = make_client(response(data))
                with self.assertRaises(model_client.ModelError):
                    briefs.model_brief("close", FACTS, client)

    def test_unknown_kind(self) -> None:
        client, _ = make_client()
        with self.assertRaises(ValueError):
            briefs.model_brief("evening", FACTS, client)


METHOD = {"session": "2026-12-09", "stance": "中性", "td9": "上行1", "week52": "距高 -38.3%", "supertrend": "空头"}


class RenderTests(unittest.TestCase):
    PRE = {
        "date": "2026-12-10",
        "overnight": {"pack_date": "2026-12-09", "generated_at": "x", "is_today": False,
                      "futures": {"ES=F": {"name": "标普期货", "price": 7231.75, "pct": -0.45}}, "asia": {}, "europe": {},
                      "crypto_24h": {"BTC": {"price": 48718.5, "pct": 0.85}}},
        "overnight_gaps": [], "perps_24h": [], "yesterday_movers": [{"symbol": "US:MU", "pct": 7.0}], "movers_source": {},
        "last_close": {}, "crypto_fear_greed": {}, "market_state": {}, "screener": {"count": 0, "top": []},
        "relative_strength": {"date": None, "pool": 0, "covered": 0, "strongest": [], "weakest": []},
        "chan_active": {"date": None, "window": None, "universe": None, "counts": {}, "signals": []},
        "methodology": {"US:MU": METHOD},
    }

    def test_data_only_premarket_flags_stale_pack_and_fills_methodology(self) -> None:
        md = mb.render("premarket", self.PRE, None, None)
        self.assertTrue(md.startswith("# 盘前简报 2026-12-10\n"))
        self.assertIn("本次没有模型解读", md)
        self.assertIn("不是今天的(日期 2026-12-09)", md)
        self.assertIn("标普期货 7231.75(-0.45%)", md)
        self.assertIn("- 加密(24 小时涨跌):BTC 48718.5(+0.85%)", md)
        self.assertIn("立场与方法论读数截至 12-09 收盘。\n\n| 标的 | 涨跌 | 立场 |", md)
        self.assertIn("| US:MU | +7.00% | 中性 | 上行1 | 距高 -38.3% | 空头 |", md)
        self.assertIn("没有读到看多清单", md)
        for absent in ("## 解读", "夜盘永续", "缠论"):
            self.assertNotIn(absent, md)

    def test_readings_from_another_day_carry_their_own_date(self) -> None:
        rows = [{"symbol": s, "pct": 3.5} for s in ("US:MU", "US:A", "US:HALTED", "US:NONE")]
        md = mb.render("premarket", {**self.PRE, "yesterday_movers": rows, "methodology": {
            "US:MU": METHOD, "US:A": METHOD, "US:HALTED": {**METHOD, "session": "2026-11-06"}}}, None, None)
        self.assertIn("立场与方法论读数截至 12-09 收盘。", md)
        self.assertIn("| US:HALTED | +3.50% | 中性(11-06 收盘) | 上行1 |", md)
        self.assertIn("| US:NONE | +3.50% | — | — | — | — |", md)

    def test_model_section_comes_first(self) -> None:
        md = mb.render("premarket", self.PRE, GOOD, "claude-opus-5-5")
        self.assertLess(md.index("## 解读:普跌日"), md.index("## 隔夜与盘前"))
        self.assertIn("由模型 claude-opus-5-5", md)
        self.assertIn("- PANW 的强势能否延续。", md)

    def test_gaps_to_the_last_close_and_24h_moves_are_separate_tables(self) -> None:
        """2026-12-28 的 KORU:资金费年化 -13.5556 是小数,简报曾写成 -13.56。"""
        md = mb.render("premarket", {**self.PRE, "perps_marked_at": "2026-12-10T06:10:00+00:00",
                                     "overnight_gaps": [{"symbol": "US:MU", "gap_pct": -4.08, "prev_session": "2026-12-09", "funding_apr_pct": -1355.6}],
                                     "perps_24h": [{"symbol": "OPENAI", "change_24h_pct": 4.4, "funding_apr_pct": None}]}, None, None)
        self.assertIn("- 永续价格停在 2026-12-10 06:10 UTC,不是现在的价格。", md)
        self.assertIn("| 标的 | 较 12-09 收盘 | 资金费年化 |", md)
        self.assertIn("| US:MU | -4.08% | -1355.6% | 中性 |", md)
        self.assertIn("| OPENAI | +4.40% | — |", md)

    def test_close_without_quotes_for_today(self) -> None:
        facts = {"date": "2026-12-10", "early_close": False, "events_today": [], "screener": {"count": 0, "top": []},
                 "intraday": {"at": None, "quoted": 0, "leaders": [], "laggards": []}, "risk": {}, "market_state": {}, "methodology": {}}
        md = mb.render("close", facts, None, None)
        self.assertIn("没有取到今天的美股盘中报价", md)
        self.assertNotIn("领涨", md)


class FeedFacts(unittest.TestCase):
    """用一组 feed 文件(相对路径 → 内容)代替真实的 feed 目录。"""
    def run_with(self, feeds: dict, call):
        from unittest import mock
        with mock.patch.object(mb, "_feed", side_effect=lambda rel, default=None: feeds.get(rel, default)):
            return call()


class PremarketFactsTests(FeedFacts):
    """2026-12-31 的真实情形:日经休市,历史快照的最后一行是当天早上写的,美股数据属于 12-30。"""
    FEEDS = {
        "intraday/overnight.json": {
            "date": "2026-12-31", "generated_at": "x",
            "futures": {"ES=F": {"name": "标普期货", "price": 7357.5, "pct": -0.46, "session": "2026-12-31"}},
            "asia": {"^HSI": {"name": "恒生指数", "price": 22773.48, "pct": 0.22, "session": "2026-12-31"},
                     "^N225": {"name": "日经225", "price": 61060.46, "pct": 0.5, "session": "2026-12-30"}},
            "crypto": {"BTCUSDT": {"price": 50928.85, "pct": 4.8111}},
            "perp_movers": [{"symbol": "SOXL", "chg24h": 6.77, "funding_apr": 0.11456, "listing": "US:SOXL", "prev_session": "2026-12-30", "gap_pct": -4.08},
                            {"symbol": "OPENAI", "chg24h": -5.0, "funding_apr": None}],
            "movers_source": {"at": "2026-12-31T12:20:00+00:00", "quoted": 137}},
        "market/history.json": [{"date": "2026-12-31", "fng": {"value": 35, "label": "Fear"}, "indices": {
            "^GSPC": {"close": 7340.123, "change_pct": -0.9049, "session": "2026-12-30"},
            "^HSI": {"close": 22773.48, "change_pct": 0.2186, "session": "2026-12-31"}}}],
        "market/state.json": {"asof_data": "2026-12-30", "regime": "risk_off", "spy_above_200dma": False,
                              "breadth_pct_above_50dma": 0.391, "crowding_proxy": 0.254, "crowding_alert": False, "source_report": "x"},
        "watchlist.json": {"symbols": ["US:NVDA", "US:OKTA", "US:NEW", "HK:0700"]},
        "signals/rs-ranks.json": {"date": "2026-12-30", "ranks": {"NVDA": {"rs": 2}, "OKTA": {"rs": 99}, "AAPL": {"rs": 50}}},
        "signals/chan-active.json": {"date": "2026-12-30", "window": 3, "universe": 517, "counts": {"1B": 0, "3B": 7, "3S": 59}, "signals": [
            {"symbol": "US:AIG", "kind": "3S", "signal_date": "2026-12-30", "price": 77.29},
            {"symbol": "US:NVDA", "kind": "3B", "signal_date": "2026-12-29", "price": 140.11}]},
    }

    def facts(self, **override) -> dict:
        return self.run_with({**self.FEEDS, **override}, lambda: mb.premarket_facts("2026-12-31"))

    def test_every_number_carries_the_session_it_belongs_to(self) -> None:
        facts = self.facts()
        self.assertEqual({k: v["closed"] for k, v in facts["overnight"]["asia"].items()}, {"^HSI": False, "^N225": True})
        self.assertEqual(facts["last_close"], {"^GSPC": {"name": "标普500", "close": 7340.12, "change_pct": -0.9, "session": "2026-12-30"}})
        md = mb.render("premarket", facts, None, None)
        self.assertIn("恒生指数 22773.48(+0.22%)、日经225 61060.46(今日休市,12-30 +0.50%)", md)
        self.assertIn("- 美股上一交易日(2026-12-30):标普500 7340.12(-0.90%)", md)
        self.assertIn("- 加密恐惧贪婪指数(2026-12-31):35(Fear)。", md)

    def test_market_state_names_its_sample_and_uses_percent(self) -> None:
        state = self.facts()["market_state"]
        self.assertEqual((state["sample"], state["breadth_above_50dma_pct"], state["crowding_proxy"]), (115, 39.1, 0.254))
        self.assertNotIn("source_report", state)
        self.assertIn("- 市场状态(截至 2026-12-30 收盘):regime=risk_off,SPY 在 200 日均线下方,115 只大盘股中 39.1% 在 50 日均线上方,拥挤告警未触发。",
                      mb.render("premarket", self.facts(), None, None))

    def test_listed_perps_report_the_gap_and_the_rest_the_24h_change(self) -> None:
        facts = self.facts()
        self.assertEqual(facts["overnight_gaps"], [{"symbol": "US:SOXL", "gap_pct": -4.08, "prev_session": "2026-12-30", "funding_apr_pct": 11.5}])
        self.assertEqual(facts["perps_24h"], [{"symbol": "OPENAI", "change_24h_pct": -5.0, "funding_apr_pct": None}])
        self.assertNotIn("perps_marked_at", facts)
        self.assertEqual(facts["overnight"]["crypto_24h"], {"BTC": {"price": 50928.85, "pct": 4.81}})

    def test_relative_strength_states_its_coverage(self) -> None:
        rs = self.facts()["relative_strength"]
        self.assertEqual((rs["pool"], rs["covered"], [r["symbol"] for r in rs["strongest"]]), (3, 2, ["US:OKTA", "US:NVDA"]))
        self.assertIn("自选池美股 RS 最高(2026-12-30 收盘,3 只中 2 只有 RS):OKTA(99)、NVDA(2)", mb.render("premarket", self.facts(), None, None))

    def test_chan_signals_carry_their_own_dates(self) -> None:
        self.assertIn("- 缠论近 3 根日线内的买卖点(截至 2026-12-30 收盘,517 只):三买 7、三卖 59。其中自选池与清单里最近的:NVDA 三买(12-29)。",
                      mb.render("premarket", self.facts(), None, None))

    def test_missing_snapshot_is_not_reported_as_a_quiet_day(self) -> None:
        self.assertIn("- 池内没有标的达到 3%。", mb.render("premarket", self.facts(), None, None))
        pack = {**self.FEEDS["intraday/overnight.json"], "movers_source": {"at": "x", "quoted": 0}}
        self.assertIn("- 没有取到盘中快照。", mb.render("premarket", self.facts(**{"intraday/overnight.json": pack}), None, None))


class CloseFactsTests(FeedFacts):
    def test_only_us_quotes_from_today_count(self) -> None:
        """快照里还有已经收盘的亚洲市场和停牌标的(2026-12-31 的 ROKU 停在 11-06),都不能算进今天的涨跌家数。"""
        from datetime import datetime, timezone
        from unittest import mock
        today, earlier = "2026-12-10", "2026-11-06"
        live = {"at": "2026-12-10T15:00:00+00:00", "snapshot": {
            "US:A": {"pct": 2.0, "price": 1, "session": today}, "US:B": {"pct": -3.0, "price": 2, "session": today},
            "US:C": {"pct": None, "session": today}, "US:ROKU": {"pct": 9.0, "price": 3, "session": earlier}, "HK:0700": {"pct": 5.0, "price": 4, "session": today}}}
        heat = {"days": {today: {"US:B": {"moves": 2, "highs": 0, "lows": 1}, "US:A": {"moves": 0, "highs": 1, "lows": 0}, "HK:0700": {"moves": 9, "highs": 0, "lows": 0}}}}
        feeds = {"watchlist.json": {"symbols": ["US:A", "US:B", "US:C", "US:ROKU", "HK:0700"]},
                 "screener/latest.json": {"date": "2026-12-09", "threshold": 80, "count": 2, "items": [{"symbol": "A", "score": 85, "change_pct": 4.7}, {"symbol": "Z", "score": 80}]}}
        with mock.patch.object(mb, "_live", side_effect=lambda name: live if name == "latest.json" else heat), mock.patch.object(mb, "risk_context", return_value={}):
            facts = self.run_with(feeds, lambda: mb.close_facts(today, now=datetime(2026, 12, 10, 16, 0, tzinfo=timezone.utc)))
        intra = facts["intraday"]
        self.assertEqual((intra["quoted"], intra["pool"], intra["up"], intra["down"], intra["median_pct"]), (2, 4, 1, 1, -0.5))
        self.assertEqual((intra["age_minutes"], intra["stale"]), (60, True))
        self.assertEqual([r["symbol"] for r in intra["leaders"]], ["US:A", "US:B"])
        self.assertEqual([(e["symbol"], e["total"]) for e in facts["events_today"]], [("US:B", 3), ("US:A", 1)])
        md = mb.render("close", facts, None, None)
        self.assertIn("快照时间 2026-12-10 15:00 UTC(已是 60 分钟前的数据):自选池美股 2/4 只有今天的报价,上涨 1、下跌 1", md)
        self.assertIn("| US:B | -3.00% | 2 | 0 | 1 |", md)
        self.assertIn("分数靠前:A(85,今天 +2.00%)、Z(80)。", md)

    def test_methodology_only_comes_from_the_current_round_and_covers_the_screener_list(self) -> None:
        import tempfile
        from pathlib import Path
        from unittest import mock
        index = {"batch": "2026-12-30", "symbols": [
            {"symbol": "US:NEW", "stance": "看多", "date": "2026-12-30", "batch": "2026-12-30"},
            {"symbol": "US:UNDATED", "stance": "看空", "date": "2026-12-30", "batch": "2026-12-30"},
            {"symbol": "US:OLD", "stance": "看空", "date": "2026-11-12", "batch": "2026-11-12"}]}
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(mb.fl, "REPO_ROOT", tmp):
            folder = Path(tmp, "feed", "stock-notes")
            folder.mkdir(parents=True)
            for code, session in (("NEW", "2026-12-30"), ("OLD", "2026-11-12"), ("UNDATED", None)):
                (folder / f"US-{code}.json").write_text(json.dumps({"session": session, "stance": "看多", "methodology": {"td9": "上行8", "data": {"td9": {}}, "chan": None}}))
            out = self.run_with({"stock-notes/index.json": index}, lambda: mb.methodology_for(["US:NEW", "US:OLD", "US:NEW", "US:NONE", "US:UNDATED"]))
        self.assertEqual(out, {"US:NEW": {"session": "2026-12-30", "stance": "看多", "td9": "上行8"}})


class RiskContextTests(unittest.TestCase):
    def context(self, series: dict) -> dict:
        from unittest import mock
        with mock.patch.object(mb.yahoo, "fetch_daily", side_effect=lambda symbol, range_: {"bars": series[symbol[3:]]}):
            return mb.risk_context([s for s in series if s != "SPY"])

    def test_correlation_and_residuals_use_the_same_sessions_for_everyone(self) -> None:
        """2026-12-23 Yahoo 缺了 12-22 的日线:按位置取最近 60 个收益会让这只整体错开一天。"""
        import random
        rng, days = random.Random(7), [f"2026-{m:02d}-{d:02d}" for m in (9, 10, 11) for d in range(1, 26)]
        market = [rng.gauss(0, 0.01) for _ in days]

        def bars(moves, drop=None):
            price, out = 100.0, []
            for i, (day, move) in enumerate(zip(days, moves)):
                price *= 1 + move
                if i != drop:
                    out.append({"session": day, "close": price})
            return out
        jump = [m + (0.08 if i == len(days) - 1 else rng.gauss(0, 0.002)) for i, m in enumerate(market)]
        series = {"SPY": bars(market), "SAME": bars([m + rng.gauss(0, 0.002) for m in market]), "JUMP": bars(jump), "HOLE": bars(market, drop=-10 % len(days))}
        out = self.context(series)
        self.assertEqual((out["asof"], out["picks"], out["returns"]), (days[-1], 2, 60))
        self.assertGreater(out["crowding_proxy"], 0.5)
        self.assertEqual(out["residual_outliers"][0]["symbol"], "US:JUMP")
        self.assertGreater(out["residual_outliers"][0]["residual_z"], 5)

    def test_no_benchmark_means_no_numbers(self) -> None:
        self.assertEqual(self.context({"SPY": [], "A": [], "B": []}), {})


class HolidayTests(unittest.TestCase):
    def test_nothing_is_written_or_sent_to_the_model_when_us_markets_are_closed(self) -> None:
        import tempfile
        from datetime import datetime, timezone
        from pathlib import Path
        from unittest import mock
        new_year = datetime(2027, 1, 1, 12, 55, tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(mb.fl, "FEED", tmp), \
                mock.patch.object(mb.model_client, "configured", side_effect=AssertionError("不该调用模型")):
            for kind in ("premarket", "close"):
                self.assertEqual(mb.main(["--kind", kind], now=new_year), 0)
            self.assertEqual(list(Path(tmp).rglob("*")), [])


if __name__ == "__main__":
    unittest.main()
