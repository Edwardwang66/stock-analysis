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


class RenderTests(unittest.TestCase):
    PRE = {
        "date": "2026-12-10",
        "overnight": {"pack_date": "2026-12-09", "generated_at": "x", "is_today": False,
                      "futures": {"ES=F": {"name": "标普期货", "price": 7231.75, "pct": -0.45}}, "asia": {}, "europe": {}, "crypto": {}},
        "perp_movers": [], "yesterday_movers": [{"symbol": "US:MU", "pct": 7.0}], "movers_source": {},
        "last_close": {}, "crypto_fear_greed": {}, "market_state": {}, "screener": {"count": 0, "top": []},
        "relative_strength": {"date": None, "strongest": [], "weakest": []},
        "chan_active": {"signals": []},
        "methodology": {"US:MU": {"stance": "中性", "td9": "上行1", "week52": "距高 -38.3%", "supertrend": "空头"}},
    }

    def test_data_only_premarket_flags_stale_pack_and_fills_methodology(self) -> None:
        md = mb.render("premarket", self.PRE, None, None)
        self.assertTrue(md.startswith("# 盘前简报 2026-12-10\n"))
        self.assertIn("本次没有模型解读", md)
        self.assertIn("不是今天的(日期 2026-12-09)", md)
        self.assertIn("标普期货 7231.75(-0.45%)", md)
        self.assertIn("| US:MU | +7.00% | 中性 | 上行1 | 距高 -38.3% | 空头 |", md)
        self.assertIn("没有读到看多清单", md)
        self.assertNotIn("## 解读", md)

    def test_model_section_comes_first(self) -> None:
        md = mb.render("premarket", self.PRE, GOOD, "claude-opus-5-5")
        self.assertLess(md.index("## 解读:普跌日"), md.index("## 隔夜与盘前"))
        self.assertIn("由模型 claude-opus-5-5", md)
        self.assertIn("- PANW 的强势能否延续。", md)

    def test_close_without_snapshot(self) -> None:
        facts = {"date": "2026-12-10", "intraday": {"at": None, "leaders": [], "laggards": []}, "events_today": [],
                 "screener": {"count": 0, "top": []}, "risk": {}, "market_state": {}, "methodology": {}}
        md = mb.render("close", facts, None, None)
        self.assertIn("没有取到盘中快照", md)


class PremarketFactsTests(unittest.TestCase):
    """2026-12-31 的真实情形:日经休市,历史快照的最后一行是当天早上写的,美股数据属于 12-30。"""
    FEEDS = {
        "intraday/overnight.json": {
            "date": "2026-12-31", "generated_at": "x",
            "futures": {"ES=F": {"name": "标普期货", "price": 7357.5, "pct": -0.46, "session": "2026-12-31"}},
            "asia": {"^HSI": {"name": "恒生指数", "price": 22773.48, "pct": 0.22, "session": "2026-12-31"},
                     "^N225": {"name": "日经225", "price": 61060.46, "pct": 0.5, "session": "2026-12-30"}},
            "movers_source": {"at": "2026-12-31T12:20:00+00:00", "quoted": 137}},
        "market/history.json": [{"date": "2026-12-31", "fng": {"value": 35, "label": "Fear"}, "indices": {
            "^GSPC": {"close": 7340.123, "change_pct": -0.9049, "session": "2026-12-30"},
            "^HSI": {"close": 22773.48, "change_pct": 0.2186, "session": "2026-12-31"}}}],
        "market/state.json": {"asof_data": "2026-12-30", "regime": "risk_off", "spy_above_200dma": False,
                              "breadth_pct_above_50dma": 0.391, "crowding_alert": False, "source_report": "x"},
    }

    def facts(self, **override) -> dict:
        from unittest import mock
        feeds = {**self.FEEDS, **override}
        with mock.patch.object(mb, "_feed", side_effect=lambda rel, default=None: feeds.get(rel, default)), \
                mock.patch.object(mb, "methodology_for", return_value={}):
            return mb.premarket_facts("2026-12-31")

    def test_every_number_carries_the_session_it_belongs_to(self) -> None:
        facts = self.facts()
        self.assertEqual({k: v["closed"] for k, v in facts["overnight"]["asia"].items()}, {"^HSI": False, "^N225": True})
        self.assertEqual(facts["last_close"], {"^GSPC": {"name": "标普500", "close": 7340.123, "change_pct": -0.9049, "session": "2026-12-30"}})
        self.assertNotIn("source_report", facts["market_state"])
        md = mb.render("premarket", facts, None, None)
        self.assertIn("恒生指数 22773.48(+0.22%)、日经225 61060.46(今日休市,12-30 +0.50%)", md)
        self.assertIn("- 美股上一交易日(2026-12-30):标普500 7340.12(-0.90%)", md)
        self.assertIn("- 市场状态(截至 2026-12-30 收盘):regime=risk_off,SPY 在 200 日均线下方,39.1% 的股票在 50 日均线上方,拥挤告警未触发。", md)
        self.assertIn("- 加密恐惧贪婪指数(2026-12-31):35(Fear)。", md)

    def test_missing_snapshot_is_not_reported_as_a_quiet_day(self) -> None:
        self.assertIn("- 池内没有标的达到 3%。", mb.render("premarket", self.facts(), None, None))
        pack = {**self.FEEDS["intraday/overnight.json"], "movers_source": {"at": "x", "quoted": 0}}
        self.assertIn("- 没有取到盘中快照。", mb.render("premarket", self.facts(**{"intraday/overnight.json": pack}), None, None))


class CloseFactsTests(unittest.TestCase):
    def test_stale_snapshot_is_marked_and_events_ranked(self) -> None:
        from datetime import datetime, timezone
        from unittest import mock
        live = {"at": "2026-12-10T15:00:00+00:00", "quoted": 3, "pool_size": 3,
                "summary": {"up": 1, "down": 2, "median_pct": -0.5},
                "snapshot": {"US:A": {"pct": 2.0, "price": 1}, "US:B": {"pct": -3.0, "price": 2}, "US:C": {"pct": None}}}
        heat = {"days": {"2026-12-10": {"US:B": {"moves": 2, "highs": 0, "lows": 1}, "US:A": {"moves": 0, "highs": 1, "lows": 0}}}}
        with mock.patch.object(mb, "_live", side_effect=lambda name: live if name == "latest.json" else heat), \
                mock.patch.object(mb, "_feed", return_value={}), mock.patch.object(mb, "risk_context", return_value={}), \
                mock.patch.object(mb, "methodology_for", return_value={}):
            facts = mb.close_facts("2026-12-10", now=datetime(2026, 12, 10, 16, 0, tzinfo=timezone.utc))
        self.assertEqual(facts["intraday"]["age_minutes"], 60)
        self.assertTrue(facts["intraday"]["stale"])
        self.assertEqual([r["symbol"] for r in facts["intraday"]["leaders"]], ["US:A", "US:B"])
        self.assertEqual([e["symbol"] for e in facts["events_today"]], ["US:B", "US:A"])
        self.assertEqual(facts["events_today"][0]["total"], 3)


if __name__ == "__main__":
    unittest.main()
