"""模型版个股解读:用假客户端测试,不访问网络、不需要密钥。"""
from __future__ import annotations

import json
import unittest
from types import SimpleNamespace

from stock_core.model import client as model_client
from stock_core.model import notes as model_notes

FACTS = {
    "symbol": "US:NVDA", "name": "NVIDIA", "market": "US", "code": "NVDA", "session": "2026-12-10", "halted": False,
    "price": 181.234567, "sma20": 175.1, "sma50": 168.0, "sma200": 140.5, "ret20": 5.1234, "ret60": None,
    "score": 84, "rsi14": 61.23, "listed": True, "holding": None,
    "methodology": {"td9": "上行7(防衰竭)", "week52": "距高 -3.1% · 92分位", "supertrend": "多头·已 12 根", "chan": "上行笔，在最近中枢上方，无显著背驰",
                    "data": {"td9": {"dir": "up", "count": 7}}},
    "sector": "Technology", "industry": "Semiconductors",
    "financials": {"cik": "0001045810", "entity": "NVIDIA CORP", "latest": {
        "form": "10-Q", "filed": "2026-11-26", "accession": "0001-26-000001", "period_start": "2026-07-27", "period_end": "2026-10-25",
        "months": 3, "currency": "USD", "values": {"revenue": {"value": 35082000000, "prev": 18120000000},
                                                   "net_income": {"value": -1200000, "prev": 500000}, "eps_diluted": {"value": 0.78, "prev": None}}}},
    "news": [{"title": "Nvidia unveils new chips", "publisher": "Reuters", "link": "https://example.com/a", "date": "2026-12-09"}],
}
RULE_NOTE = {
    "symbol": "US:NVDA", "date": "2026-12-10", "session": "2026-12-10", "model": "rules", "producer": "rule-notes",
    "stance": "看多", "thesis": "规则版", "earnings": "规则版", "news": "规则版", "risks": "规则版", "view": "规则版",
    "sources": [{"title": "Yahoo", "url": "https://finance.yahoo.com/quote/NVDA/chart/"}],
    "methodology": FACTS["methodology"], "financials": FACTS["financials"],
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
    def test_payload_is_small_and_states_periods_in_words(self) -> None:
        payload = model_notes.facts_payload(FACTS)
        text = json.dumps(payload, ensure_ascii=False)
        self.assertLess(len(text), 1500)
        self.assertEqual((payload["session"], payload["close"], payload["return_20d_pct"], payload["rsi14"]), ("2026-12-10", 181.23, 5.12, 61.2))
        self.assertNotIn("return_60d_pct", payload)
        self.assertNotIn("fund_holding", payload)
        self.assertNotIn("data", payload["methodology"])
        self.assertIs(payload["in_screener_list"], True)
        self.assertEqual(payload["financials"], {
            "form": "10-Q", "filed": "2026-11-26", "period": "2026-07-27 至 2026-10-25", "length": "单季", "currency": "USD",
            "revenue": {"value": 35082000000, "year_ago": 18120000000, "yoy_pct": 93.6},
            "net_income": {"value": -1200000, "year_ago": 500000},   # 有一期为负,不给同比
            "eps_diluted": {"value": 0.78}})
        self.assertEqual(payload["news_headlines"], [{"title": "Nvidia unveils new chips", "publisher": "Reuters", "date": "2026-12-09"}])

    def test_payload_says_when_a_stock_is_not_on_the_list(self) -> None:
        self.assertIs(model_notes.facts_payload({**FACTS, "listed": False})["in_screener_list"], False)
        self.assertNotIn("in_screener_list", model_notes.facts_payload({k: v for k, v in FACTS.items() if k != "listed"}))

    def test_penny_stock_prices_do_not_round_to_zero(self) -> None:
        payload = model_notes.facts_payload({**FACTS, "price": 0.0000123456, "sma20": 0.123456})
        self.assertEqual((payload["close"], payload["sma20"]), (0.00001235, 0.1235))

    def test_model_note_replaces_narrative_and_keeps_code_owned_fields(self) -> None:
        client, sdk = make_client(response(GOOD))
        note = model_notes.model_note(RULE_NOTE, FACTS, client)
        self.assertEqual(note["stance"], "中性")
        self.assertEqual(note["thesis"], GOOD["thesis"])
        self.assertEqual(note["sources"], RULE_NOTE["sources"])          # 来源链接来自代码
        self.assertEqual(note["methodology"], RULE_NOTE["methodology"])  # 方法论数字来自代码
        self.assertEqual(note["financials"], RULE_NOTE["financials"])
        self.assertEqual((note["date"], note["session"]), ("2026-12-10", "2026-12-10"))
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
        self.assertEqual(call["system"][0]["cache_control"], {"type": "ephemeral", "ttl": "1h"})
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
        note = model_notes.model_note(RULE_NOTE, {**FACTS, "financials": None}, client)
        self.assertNotIn("fundamentals", note)

    def test_numbers_not_in_the_facts_reject_the_note(self) -> None:
        # 没有 SEC 数据时,「350.8 亿美元」就是模型自己写的数字
        client, _ = make_client(response(GOOD))
        with self.assertRaisesRegex(model_client.ModelError, "350.8"):
            model_notes.model_note(RULE_NOTE, {**FACTS, "financials": None}, client)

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

    def test_cache_writes_are_priced_by_how_long_they_are_kept(self) -> None:
        usage = {"input_tokens": 0, "output_tokens": 0, "cache_read_input_tokens": 0, "cache_creation_input_tokens": 1_000_000}
        hour = SimpleNamespace(**usage, cache_creation=SimpleNamespace(ephemeral_5m_input_tokens=0, ephemeral_1h_input_tokens=1_000_000))
        self.assertEqual(model_client.cost_usd("claude-opus-5-5", SimpleNamespace(**usage)), 5.0)
        self.assertEqual(model_client.cost_usd("claude-opus-5-5", hour), 8.0)
        self.assertEqual(model_client.cost_usd("claude-opus-5-5", hour, batched=True), 4.0)   # 批量接口连缓存一起五折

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


class JobHarness:
    """用假取数、假模型跑一遍个股解读任务的 main()。"""

    SYMBOLS = ["US:T0", "US:T1", "US:T2"]

    def setUp(self) -> None:
        import pathlib
        import tempfile

        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = pathlib.Path(tmp.name)
        self.notes = self.root / "feed" / "stock-notes"
        self.notes.mkdir(parents=True)
        (self.root / "feed" / "watchlist.json").write_text(json.dumps({"symbols": self.SYMBOLS}), encoding="utf-8")

    def load(self, name):
        path = self.notes / name
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None

    def run_job(self, argv, responses=(), configured=True, now="2026-12-10T22:50:00+00:00", session="2026-12-10", broken=(), client=None):
        """broken 里的标的取不到日线;模型按顺序给出 responses,或者用现成的 client。"""
        import os
        import sys
        from datetime import datetime
        from unittest import mock

        from stock_core.feed import lib as fl
        from stock_core.jobs import stock_notes as job

        def technicals(symbol, at):
            if symbol in broken:
                raise ValueError("日线不全,缺 2026-12-10")
            return {k: FACTS[k] for k in ("name", "halted", "price", "sma20", "sma50", "sma200", "rsi14", "ret20", "ret60", "score", "methodology")} | {"session": session}

        clock = mock.Mock(wraps=datetime)
        clock.now.return_value = datetime.fromisoformat(now)
        fake, sdk = make_client(*responses)
        with mock.patch.object(fl, "FEED", str(self.root / "feed")), mock.patch.object(fl, "REPO_ROOT", str(self.root)), \
                mock.patch.object(job, "datetime", clock), mock.patch.object(job.time, "sleep"), \
                mock.patch.object(job, "technicals", side_effect=technicals), \
                mock.patch.object(job, "profile_and_news", return_value=({}, FACTS["news"])), \
                mock.patch.object(job.sec, "company_financials", return_value=FACTS["financials"]), \
                mock.patch.object(job, "write_daily_analysis"), \
                mock.patch.object(job.model_client, "configured", return_value=configured), \
                mock.patch.object(job.model_client, "ModelClient", return_value=client or fake), \
                mock.patch.dict(os.environ, {"NOTES_THROTTLE": "0"}, clear=False), \
                mock.patch.object(sys, "argv", ["stock_notes", *argv]):
            for name in ("FEED_PUBLICATION_MANIFEST", "GITHUB_STEP_SUMMARY", "NOTES_BATCH_MINUTES", "NOTES_FORCE", "NOTES_MODEL_LIMIT", "NOTES_WATCHLIST"):
                os.environ.pop(name, None)
            code = job.main()
        return SimpleNamespace(code=code, sdk=sdk, notes=[self.load(s.replace(":", "-") + ".json") for s in self.SYMBOLS], usage=self.load("model-usage.json"),
                               index=self.load("index.json"), history=self.load("stance-history.json"))

    def producers(self, run):
        return [n and n["producer"] for n in run.notes]


class NotesJobWiringTests(JobHarness, unittest.TestCase):
    """个股解读任务:试跑范围、沿用原文、失败兜底、索引批次、立场历史与用量落盘。"""

    def test_pilot_limit_uses_model_for_first_n_only(self) -> None:
        run = self.run_job(["--model-limit", "2"], [response(GOOD), response(GOOD)])
        self.assertEqual(self.producers(run), ["model-notes", "model-notes", "rule-notes"])
        self.assertEqual((run.code, len(run.sdk.calls)), (0, 2))
        self.assertEqual((run.usage["calls"], run.usage["failures"], run.usage["rejected"]), (2, 0, 0))
        self.assertEqual(run.usage["model"], "claude-opus-5-5")
        self.assertEqual([(e["symbol"], e["session"], e["batch"]) for e in run.index["symbols"]],
                         [(s, "2026-12-10", "2026-12-10") for s in self.SYMBOLS])  # 用量与历史文件不进索引
        self.assertEqual(run.history, [{"date": "2026-12-10", "stances": {"US:T0": "中性", "US:T1": "中性", "US:T2": "看多"}}])

    def test_model_failure_keeps_rule_note_for_that_symbol(self) -> None:
        invented = {**GOOD, "earnings": "营收 999.9 亿美元。"}
        run = self.run_job([], [response(GOOD), response(GOOD, stop_reason="refusal"), response(invented)])
        self.assertEqual(sorted(self.producers(run)), ["model-notes", "rule-notes", "rule-notes"])
        # 拒答算接口失败;数字对不上的另计,不混进 failures
        self.assertEqual((run.usage["calls"], run.usage["failures"], run.usage["rejected"]), (3, 1, 1))
        self.assertTrue(all(n["thesis"] for n in run.notes))

    def test_a_second_run_only_retries_what_the_model_missed(self) -> None:
        self.run_job(["--model-limit", "0"], [response(GOOD), response(GOOD), response(GOOD, stop_reason="refusal")])
        run = self.run_job([], [response(GOOD)])
        self.assertEqual(len(run.sdk.calls), 1)
        self.assertEqual(self.producers(run), ["model-notes"] * 3)
        forced = self.run_job(["--force"], [response(GOOD)] * 3)
        self.assertEqual(len(forced.sdk.calls), 3)

    def test_a_forced_trial_run_leaves_the_other_model_notes_alone(self) -> None:
        """只想重写前 1 只试一试,不能把其余的模型版退回规则版。"""
        self.run_job([], [response(GOOD)] * 3)
        trial = self.run_job(["--force", "--model-limit", "1"], [response({**GOOD, "stance": "看空"})])
        self.assertEqual((len(trial.sdk.calls), self.producers(trial)), (1, ["model-notes"] * 3))
        self.assertEqual([n["stance"] for n in trial.notes], ["看空", "中性", "中性"])
        self.assertEqual(set(self.producers(self.run_job(["--force", "--no-model"]))), {"rule-notes"})   # 明确不用模型时才全部改写

    def test_a_holiday_keeps_the_notes_and_only_moves_the_batch(self) -> None:
        first = self.run_job([], [response(GOOD)] * 3)
        run = self.run_job([], [], now="2026-12-11T22:50:00+00:00")       # 休市:最后一根日线还是 12-10
        self.assertEqual((run.code, run.sdk.calls), (0, []))
        self.assertEqual(run.notes, first.notes)
        self.assertEqual(run.index["batch"], "2026-12-11")
        self.assertEqual({(e["date"], e["batch"]) for e in run.index["symbols"]}, {("2026-12-10", "2026-12-11")})
        self.assertEqual([r["date"] for r in run.history], ["2026-12-10"])   # 没有新立场就不加一行
        self.assertEqual(run.usage["date"], "2026-12-10")                    # 没有调用模型,保留上一轮的用量

    def test_a_late_run_still_belongs_to_the_new_york_trading_day(self) -> None:
        run = self.run_job([], [response(GOOD)] * 3, now="2026-12-11T01:40:00+00:00")
        self.assertEqual(run.index["batch"], "2026-12-10")

    def test_a_symbol_without_bars_stays_in_its_old_batch(self) -> None:
        self.run_job([], [response(GOOD)] * 3)
        run = self.run_job([], [response(GOOD)] * 2, now="2026-12-11T22:50:00+00:00", session="2026-12-11", broken={"US:T1"})
        self.assertEqual([(e["session"], e["batch"]) for e in run.index["symbols"]],
                         [("2026-12-11", "2026-12-11"), ("2026-12-10", "2026-12-10"), ("2026-12-11", "2026-12-11")])
        self.assertEqual(sorted(run.history[-1]["stances"]), ["US:T0", "US:T2"])

    def test_nothing_fetched_leaves_the_index_alone(self) -> None:
        self.run_job([], [response(GOOD)] * 3)
        run = self.run_job([], [], now="2026-12-11T22:50:00+00:00", broken=set(self.SYMBOLS))
        self.assertEqual((run.code, run.index["batch"]), (1, "2026-12-10"))

    def test_without_credentials_everything_is_rule_based(self) -> None:
        run = self.run_job([], [], configured=False)
        self.assertEqual(set(self.producers(run)), {"rule-notes"})
        self.assertIsNone(run.usage)
        self.assertEqual(run.sdk.calls, [])

    def test_no_model_flag_wins_over_credentials(self) -> None:
        run = self.run_job(["--no-model"], [])
        self.assertEqual(run.sdk.calls, [])
        self.assertIsNone(run.usage)


if __name__ == "__main__":
    unittest.main()
