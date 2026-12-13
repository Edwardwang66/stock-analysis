"""模型版个股解读:用假客户端测试,不访问网络、不需要密钥。"""
from __future__ import annotations

import json
import unittest
from types import SimpleNamespace

from stock_core.model import client as model_client
from stock_core.model import notes as model_notes

FACTS = {
    "symbol": "US:NVDA", "name": "NVIDIA", "market": "US", "code": "NVDA",
    "screener_item": {"score": 84, "rsi14": 61.2, "source_context": "云端自选池"},
    "metrics": {"price": 181.234567, "sma20": 175.1, "sma50": 168.0, "sma200": 140.5, "ret20": 0.0512, "ret60": None,
                "closes": list(range(250)), "highs": list(range(250)), "lows": list(range(250)), "meta": {"big": "x" * 5000}},
    "methodology": {"td9": "多7(防衰竭)", "week52": "距高 -3.1% · 92分位", "supertrend": "多·12 日前翻多", "chan": "上行笔"},
    "quote": {"sectorDisp": "Technology", "industryDisp": "Semiconductors"},
    "sec": {"revenue": {"val": 35082000000, "form": "10-Q", "end": "2026-10-26"}, "eps": {"val": 0.78, "form": "10-Q", "end": "2026-10-26"}},
    "news": [{"title": "Nvidia unveils new chips", "publisher": "Reuters", "link": "https://example.com/a"}],
}
RULE_NOTE = {
    "symbol": "US:NVDA", "date": "2026-12-10", "model": "rules", "producer": "rule-notes",
    "stance": "看多", "thesis": "规则版", "earnings": "规则版", "news": "规则版", "risks": "规则版", "view": "规则版",
    "sources": [{"title": "Yahoo", "url": "https://finance.yahoo.com/quote/NVDA/chart/"}],
    "methodology": FACTS["methodology"],
}
GOOD = {
    "stance": "中性", "thesis": "多头看趋势延续,空头看 TD9 计数到 7 的短线衰竭。", "earnings": "最近一期 10-Q 营收 350.8 亿美元。",
    "news": "有新品发布的标题,影响待核实。", "risks": "高位回撤与行业 beta。", "view": "中性: 趋势仍强但计数偏高。",
    "fundamentals": {"valuation": "", "quality": "营收规模大。", "catalysts": "新品周期。", "peers": "", "verdict": "基本面稳健。"},
}


def response(data, stop_reason="end_turn", model="claude-opus-5-5", **usage):
    usage = {"input_tokens": 1000, "output_tokens": 500, "cache_read_input_tokens": 0, "cache_creation_input_tokens": 0, **usage}
    content = [SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text=data if isinstance(data, str) else json.dumps(data, ensure_ascii=False))]
    return SimpleNamespace(content=content, stop_reason=stop_reason, model=model, usage=SimpleNamespace(**usage))


class FakeSDK:
    """模仿 anthropic.Anthropic 的 client.beta.messages.create。"""

    def __init__(self, *responses):
        self.responses, self.calls = list(responses), []
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def make_client(*responses, model="claude-opus-5-5"):
    sdk = FakeSDK(*responses)
    return model_client.ModelClient(model=model, client=sdk), sdk


class ModelNoteTests(unittest.TestCase):
    def test_payload_carries_scalars_not_price_series(self) -> None:
        payload = model_notes.facts_payload(FACTS)
        text = json.dumps(payload, ensure_ascii=False)
        self.assertLess(len(text), 1500)
        self.assertNotIn("closes", payload)
        self.assertNotIn("meta", text)
        self.assertEqual(payload["price"], 181.2346)
        self.assertEqual(payload["return_20d_pct"], 5.12)
        self.assertNotIn("return_60d_pct", payload)
        self.assertEqual(payload["sec_latest"]["revenue"]["form"], "10-Q")
        self.assertEqual(payload["news_headlines"], [{"title": "Nvidia unveils new chips", "publisher": "Reuters"}])

    def test_model_note_replaces_narrative_and_keeps_code_owned_fields(self) -> None:
        client, sdk = make_client(response(GOOD))
        note = model_notes.model_note(RULE_NOTE, FACTS, client)
        self.assertEqual(note["stance"], "中性")
        self.assertEqual(note["thesis"], GOOD["thesis"])
        self.assertEqual(note["sources"], RULE_NOTE["sources"])          # 来源链接来自代码
        self.assertEqual(note["methodology"], RULE_NOTE["methodology"])  # 方法论数字来自代码
        self.assertEqual(note["date"], "2026-12-10")
        self.assertEqual(note["model"], "claude-opus-5-5")
        self.assertEqual(note["producer"], "model-notes")
        self.assertEqual(note["fundamentals"], {"quality": "营收规模大。", "catalysts": "新品周期。", "verdict": "基本面稳健。"})
        self.assertIn("非投资建议", note["risks"])
        self.assertEqual(RULE_NOTE["thesis"], "规则版")  # 不改动传入的规则版

    def test_request_shape(self) -> None:
        client, sdk = make_client(response(GOOD))
        model_notes.model_note(RULE_NOTE, FACTS, client)
        call = sdk.calls[0]
        self.assertEqual(call["model"], "claude-opus-5-5")
        self.assertEqual(call["output_config"]["format"]["type"], "json_schema")
        self.assertEqual(call["output_config"]["effort"], "medium")
        self.assertEqual(call["system"][0]["cache_control"], {"type": "ephemeral"})
        self.assertEqual(call["betas"], ["server-side-fallback-2026-07-01"])
        self.assertEqual(call["fallbacks"], "default")
        self.assertNotIn("thinking", call)       # 该模型的思考始终开启,不传参数
        self.assertNotIn("temperature", call)
        self.assertIn("US:NVDA", call["messages"][0]["content"])
        schema = call["output_config"]["format"]["schema"]
        self.assertFalse(schema["additionalProperties"])
        self.assertEqual(schema["properties"]["stance"]["enum"], ["看多", "看空", "中性"])

    def test_models_without_server_side_fallback_do_not_send_it(self) -> None:
        client, sdk = make_client(response(GOOD, model="claude-haiku-5-5"), model="claude-haiku-5-5")
        model_notes.model_note(RULE_NOTE, FACTS, client)
        self.assertNotIn("fallbacks", sdk.calls[0])
        self.assertNotIn("betas", sdk.calls[0])

    def test_no_fundamentals_without_sec_facts(self) -> None:
        no_numbers = {**GOOD, "earnings": "本次没有取得最近一期财报数字。"}
        client, _ = make_client(response(no_numbers))
        note = model_notes.model_note(RULE_NOTE, {**FACTS, "sec": None}, client)
        self.assertNotIn("fundamentals", note)

    def test_numbers_not_in_the_facts_reject_the_note(self) -> None:
        # 没有 SEC 数据时,「350.8 亿美元」就是模型自己写的数字
        client, _ = make_client(response(GOOD))
        with self.assertRaisesRegex(model_client.ModelError, "350.8"):
            model_notes.model_note(RULE_NOTE, {**FACTS, "sec": None}, client)

    def test_unusable_outputs_raise_so_the_caller_keeps_the_rule_note(self) -> None:
        bad_cases = {
            "refusal": response(GOOD, stop_reason="refusal"),
            "truncated": response(GOOD, stop_reason="max_tokens"),
            "not json": response("{oops"),
            "advice": response({**GOOD, "view": "中性: 建议逢低买入。"}),
            "price target": response({**GOOD, "thesis": "目标价 250 美元。"}),
            "empty field": response({**GOOD, "risks": "  "}),
            "bad stance": response({**GOOD, "stance": "强烈看多"}),
        }
        for name, resp in bad_cases.items():
            with self.subTest(case=name):
                client, _ = make_client(resp)
                with self.assertRaises(model_client.ModelError):
                    model_notes.model_note(RULE_NOTE, FACTS, client)

    def test_api_errors_become_model_errors(self) -> None:
        import anthropic
        import httpx2

        request = httpx2.Request("POST", "https://api.anthropic.com/v1/messages")
        client, _ = make_client(anthropic.APIConnectionError(request=request))
        with self.assertRaises(model_client.ModelError):
            model_notes.model_note(RULE_NOTE, FACTS, client)
        self.assertEqual(client.usage.failures, 1)

    def test_usage_accumulates_and_estimates_cost(self) -> None:
        client, _ = make_client(
            response(GOOD, input_tokens=2000, output_tokens=3000, cache_read_input_tokens=3500),
            response(GOOD, input_tokens=2000, output_tokens=3000, cache_read_input_tokens=3500),
            response(GOOD, stop_reason="refusal"),
        )
        model_notes.model_note(RULE_NOTE, FACTS, client)
        model_notes.model_note(RULE_NOTE, FACTS, client)
        with self.assertRaises(model_client.ModelError):
            model_notes.model_note(RULE_NOTE, FACTS, client)
        summary = client.usage.summary(client.model)
        self.assertEqual((summary["calls"], summary["failures"]), (3, 1))
        self.assertEqual(summary["output_tokens"], 6500)
        # 两次正常调用各 (2000×4 + 3000×20 + 3500×0.2)/1e6 = 0.0687,第三次 (1000×4 + 500×20)/1e6 = 0.014
        self.assertAlmostEqual(summary["estimated_cost_usd"], 0.0687 * 2 + 0.014, places=4)

    def test_cost_is_not_estimated_when_another_model_served(self) -> None:
        client, _ = make_client(response(GOOD, model="claude-opus-4-8"))
        model_notes.model_note(RULE_NOTE, FACTS, client)
        self.assertIsNone(client.usage.summary(client.model)["estimated_cost_usd"])

    def test_configured_reflects_credentials(self) -> None:
        import os
        from unittest import mock

        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertFalse(model_client.configured())
        with mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": "placeholder"}, clear=True):
            self.assertTrue(model_client.configured())


class NotesJobWiringTests(unittest.TestCase):
    """个股解读任务:试跑范围、失败兜底、用量落盘。"""

    def run_job(self, argv, responses, configured=True):
        import os
        import sys
        import tempfile
        from unittest import mock

        from stock_core.feed import lib as fl
        from stock_core.jobs import stock_notes as job

        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        feed = os.path.join(tmp.name, "feed")
        os.makedirs(os.path.join(feed, "stock-notes"))
        universe = [(f"US:T{i}", f"Test {i}", {"score": 80 + i}) for i in range(3)]
        client, sdk = make_client(*responses)
        with mock.patch.object(fl, "FEED", feed), mock.patch.object(fl, "REPO_ROOT", tmp.name), \
                mock.patch.object(job, "load_universe", return_value=universe), \
                mock.patch.object(job, "gather_facts", side_effect=lambda s, n, i: {**FACTS, "symbol": s, "name": n, "screener_item": i}), \
                mock.patch.object(job, "write_daily_analysis"), \
                mock.patch.object(job.model_client, "configured", return_value=configured), \
                mock.patch.object(job.model_client, "ModelClient", return_value=client), \
                mock.patch.dict(os.environ, {"NOTES_THROTTLE": "0"}, clear=False), \
                mock.patch.object(sys, "argv", ["stock_notes", *argv]):
            os.environ.pop("FEED_PUBLICATION_MANIFEST", None)
            os.environ.pop("GITHUB_STEP_SUMMARY", None)
            job.main()
        notes = {}
        for i in range(3):
            with open(os.path.join(feed, "stock-notes", f"US-T{i}.json"), encoding="utf-8") as fh:
                notes[f"US:T{i}"] = json.load(fh)
        usage_path = os.path.join(feed, "stock-notes", "model-usage.json")
        usage = json.load(open(usage_path, encoding="utf-8")) if os.path.exists(usage_path) else None
        index = json.load(open(os.path.join(feed, "stock-notes", "index.json"), encoding="utf-8"))
        return notes, usage, index, sdk

    def test_pilot_limit_uses_model_for_first_n_only(self) -> None:
        notes, usage, index, sdk = self.run_job(["--model-limit", "2"], [response(GOOD), response(GOOD)])
        producers = [notes[f"US:T{i}"]["producer"] for i in range(3)]
        self.assertEqual(producers, ["model-notes", "model-notes", "rule-notes"])
        self.assertEqual(len(sdk.calls), 2)
        self.assertEqual((usage["calls"], usage["failures"]), (2, 0))
        self.assertEqual(usage["model"], "claude-opus-5-5")
        self.assertEqual(len(index["symbols"]), 3)  # 用量文件不进索引

    def test_model_failure_keeps_rule_note_for_that_symbol(self) -> None:
        notes, usage, _, _ = self.run_job([], [response(GOOD), response(GOOD, stop_reason="refusal"), response(GOOD)])
        producers = sorted(n["producer"] for n in notes.values())
        self.assertEqual(producers, ["model-notes", "model-notes", "rule-notes"])
        self.assertEqual((usage["calls"], usage["failures"]), (3, 1))
        for note in notes.values():
            self.assertTrue(note["thesis"])

    def test_without_credentials_everything_is_rule_based(self) -> None:
        notes, usage, _, sdk = self.run_job([], [], configured=False)
        self.assertEqual({n["producer"] for n in notes.values()}, {"rule-notes"})
        self.assertIsNone(usage)
        self.assertEqual(sdk.calls, [])

    def test_no_model_flag_wins_over_credentials(self) -> None:
        notes, usage, _, sdk = self.run_job(["--no-model"], [])
        self.assertEqual(sdk.calls, [])
        self.assertIsNone(usage)


if __name__ == "__main__":
    unittest.main()
