"""批量撰写个股解读:真 SDK 加内存里的接口,不访问网络、不需要密钥。"""
from __future__ import annotations

import json
import re
import unittest
from unittest import mock

import anthropic
import httpx2

from stock_core.model import client as model_client
from stock_core.model import notes as model_notes

from test_model_notes import FACTS, GOOD, RULE_NOTE, JobHarness  # noqa: E402

API = "https://api.anthropic.com/v1/messages/batches/b1"


class FakeTime:
    """睡多久就过多久的时钟。"""

    def __init__(self) -> None:
        self.now = 0.0

    def monotonic(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.now += seconds


class CutOff(httpx2.SyncByteStream):
    def __iter__(self):
        yield b'{"custom_id": "0", "resu'
        raise httpx2.ReadError("connection reset")


class Server:
    """内存里的模型接口。

    outcome(i) 是批量里第 i 个请求的结果:ok、refusal、max_tokens、errored、expired;minutes 是整批跑完要多久,
    None 表示不取消就跑不完(取消时只有第 0 个已经写好);broken 里的步骤各失败一次,给了 garbage 时是状态 200 但内容不对。
    """

    def __init__(self, outcome=lambda i: "ok", minutes: float | None = 7, broken=(), garbage: dict | None = None, ends_when_cancelled=True) -> None:
        self.outcome, self.minutes, self.broken, self.garbage = outcome, minutes, list(broken), garbage
        self.ends_when_cancelled = ends_when_cancelled
        self.time, self.single, self.requests, self.steps, self.cancelled = FakeTime(), [], [], [], False

    def client(self) -> model_client.ModelClient:
        transport = httpx2.MockTransport(self.handle)
        sdk = anthropic.Anthropic(api_key="placeholder", max_retries=0, http_client=httpx2.Client(transport=transport))
        return model_client.ModelClient(model="claude-opus-5-5", client=sdk)

    def handle(self, request: httpx2.Request) -> httpx2.Response:
        step = {"/v1/messages": "single", "/v1/messages/batches": "create"}.get(request.url.path) or request.url.path.rsplit("/", 1)[1]
        step = "poll" if step == "b1" else step
        self.steps.append(step)
        if step in self.broken:
            self.broken.remove(step)
            if self.garbage is not None:
                return httpx2.Response(200, **self.garbage)
            if step == "results":
                return httpx2.Response(200, stream=CutOff())
            return httpx2.Response(400 if step == "create" else 500, json={"type": "error", "error": {"type": "api_error", "message": "boom"}})
        if step == "single":
            body = json.loads(request.content)
            self.single.append(body)
            return httpx2.Response(200, json=self.message(body))
        if step == "create":
            self.requests = json.loads(request.content)["requests"]
        if step == "cancel":
            self.cancelled = True
        if step == "results":
            return httpx2.Response(200, text="\n".join(json.dumps(row) for row in reversed(self.rows())))   # 顺序与提交时不同
        over = self.minutes is not None and self.time.now >= self.minutes * 60 or self.cancelled and self.ends_when_cancelled
        return httpx2.Response(200, json={
            "id": "b1", "type": "message_batch", "processing_status": "ended" if over else "canceling" if self.cancelled else "in_progress",
            "results_url": f"{API}/results" if over else None, "created_at": "2027-01-04T23:05:00Z", "expires_at": "2027-01-05T23:05:00Z",
            "request_counts": {"processing": 0, "succeeded": 0, "errored": 0, "canceled": 0, "expired": 0}})

    def message(self, params: dict, stop_reason: str = "end_turn") -> dict:
        symbol = json.loads(params["messages"][0]["content"].split("\n", 1)[1])["symbol"]
        note = {**GOOD, "news": f"{symbol} 有新品发布的标题。"}
        return {"id": "m1", "type": "message", "role": "assistant", "model": params["model"], "stop_reason": stop_reason, "stop_sequence": None,
                "content": [] if stop_reason == "refusal" else [{"type": "text", "text": json.dumps(note, ensure_ascii=False)}],
                "usage": {"input_tokens": 700, "output_tokens": 2000, "cache_read_input_tokens": 2000, "cache_creation_input_tokens": 0}}

    def rows(self) -> list[dict]:
        out = []
        for i, item in enumerate(self.requests):
            kind = "canceled" if self.cancelled and self.minutes is None and i else self.outcome(i)
            result = {"type": kind}
            if kind in ("ok", "refusal", "max_tokens"):
                result = {"type": "succeeded", "message": self.message(item["params"], "end_turn" if kind == "ok" else kind)}
            elif kind == "errored":
                result["error"] = {"type": "error", "error": {"type": "overloaded_error", "message": "Overloaded"}}
            out.append({"custom_id": item["custom_id"], "result": result})
        return out


PRICE = (700 * 4 + 2000 * 20 + 2000 * 0.2) / 1e6     # 上面那份用量按标价的费用


class BatchTests(unittest.TestCase):
    def submit(self, server: Server, count: int = 4, wait_minutes: float = 120):
        """提交 count 只标的;返回 (应答, 客户端)。"""
        client = server.client()
        with mock.patch.object(model_client, "time", server.time):
            return model_notes.batch_answers([{**FACTS, "symbol": f"IDX:^T{i}"} for i in range(count)], client, wait_minutes), client

    def test_every_answer_reaches_its_own_symbol_at_half_price(self) -> None:
        server = Server()
        answers, client = self.submit(server)
        self.assertEqual(sorted(answers), [f"IDX:^T{i}" for i in range(4)])
        for symbol, answer in answers.items():
            note = model_notes.model_note(RULE_NOTE, FACTS, client, answer)
            self.assertEqual((note["news"], note["producer"]), (f"{symbol} 有新品发布的标题。", "model-notes"))
        self.assertEqual(server.single, [], "有应答的不再同步调用")
        usage = client.usage.summary(client.model)
        self.assertEqual((usage["calls"], usage["batched"], usage["failures"], usage["batch_minutes"]), (4, 4, 0, 7.0))
        self.assertAlmostEqual(usage["estimated_cost_usd"], PRICE * 4 / 2, places=4)

    def test_requests_are_the_same_as_single_ones_except_for_the_fallback(self) -> None:
        """参数不同的话读不到同步那次写下的缓存;fallbacks 在批量接口里会让请求出错。"""
        server = Server()
        _, client = self.submit(server, 2)
        model_notes.model_note(RULE_NOTE, {**FACTS, "symbol": "IDX:^T0"}, client)
        single = {k: v for k, v in server.single[0].items() if k != "fallbacks"}
        self.assertEqual(server.requests[0]["params"], single)
        self.assertEqual(single["system"][0]["cache_control"]["ttl"], "1h")
        ids = [r["custom_id"] for r in server.requests]
        self.assertEqual(len(set(ids)), 2)
        self.assertTrue(all(re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", i) for i in ids), "代码里的冒号和 ^ 不能进 custom_id")

    def test_refused_and_failed_requests_are_left_without_an_answer(self) -> None:
        answers, client = self.submit(Server(outcome=["ok", "refusal", "errored", "expired"].__getitem__))
        self.assertEqual(list(answers), ["IDX:^T0"])
        self.assertEqual((client.usage.batched, client.usage.failures), (2, 0))   # 拒答也计费,其余两种不计

    def test_a_truncated_answer_counts_as_a_failure_and_is_not_asked_again(self) -> None:
        server = Server(outcome=lambda i: "max_tokens")
        answers, client = self.submit(server, 1)
        with self.assertRaisesRegex(model_client.ModelError, "截断"):
            model_notes.model_note(RULE_NOTE, FACTS, client, answers["IDX:^T0"])
        self.assertEqual((client.usage.failures, server.single), (1, []))

    def test_at_the_deadline_the_rest_is_cancelled_and_finished_answers_are_kept(self) -> None:
        server = Server(minutes=None)
        answers, client = self.submit(server, 4, wait_minutes=30)
        self.assertEqual((list(answers), server.steps.count("cancel")), (["IDX:^T0"], 1))
        self.assertEqual(client.usage.batch_minutes, 31.0)

    def test_cancelling_is_tried_again_when_it_fails(self) -> None:
        """取消不掉的话,已经写好的也拿不回来,全部要按全价重写。"""
        server = Server(minutes=None, broken=["cancel"])
        answers, _ = self.submit(server, 4, wait_minutes=30)
        self.assertEqual((list(answers), server.steps.count("cancel")), (["IDX:^T0"], 2))

    def test_finishing_just_after_the_deadline_needs_no_cancelling(self) -> None:
        server = Server(minutes=30.5)
        answers, _ = self.submit(server, 4, wait_minutes=30)
        self.assertEqual((len(answers), server.steps.count("cancel")), (4, 0))

    def test_a_batch_that_does_not_even_end_when_cancelled_is_given_up(self) -> None:
        server = Server(minutes=None, ends_when_cancelled=False)
        with self.assertRaisesRegex(model_client.ModelError, "没有结束"):
            self.submit(server, 2, wait_minutes=30)
        self.assertEqual(server.time.now, (30 + model_client.CANCEL_MINUTES) * 60)

    def test_hiccups_while_waiting_and_downloading_do_not_lose_the_batch(self) -> None:
        server = Server(broken=["poll", "results"])
        answers, client = self.submit(server)
        self.assertEqual((len(answers), server.steps.count("results"), client.usage.calls), (4, 2, 4))

    def test_a_rejected_submission_raises(self) -> None:
        with self.assertRaisesRegex(model_client.ModelError, "boom"):
            self.submit(Server(broken=["create"]))


class BatchJobTests(JobHarness, unittest.TestCase):
    SYMBOLS = [f"US:T{i}" for i in range(6)]

    def run_with(self, server: Server, *argv: str, **kwargs):
        client = server.client()
        with mock.patch.object(model_client, "time", server.time):
            return self.run_job(list(argv), client=client, **kwargs)

    def test_one_single_call_then_one_batch_for_the_rest(self) -> None:
        server = Server()
        run = self.run_with(server)
        self.assertEqual((len(server.single), len(server.requests)), (1, 5))
        self.assertEqual(server.steps[:2], ["single", "create"], "先同步写一份,系统提示才在缓存里")
        self.assertEqual([(n["news"], n["producer"]) for n in run.notes], [(f"{s} 有新品发布的标题。", "model-notes") for s in self.SYMBOLS])
        self.assertEqual((run.usage["calls"], run.usage["batched"], run.usage["batch_minutes"], run.usage["rejected"]), (6, 5, 7.0, 0))
        self.assertAlmostEqual(run.usage["estimated_cost_usd"], PRICE * (1 + 5 / 2), places=4)
        self.assertEqual(len(run.index["symbols"]), 6)

    def test_whatever_the_batch_misses_is_written_the_same_night(self) -> None:
        server = Server(outcome=["ok", "refusal", "errored", "ok", "expired"].__getitem__)
        run = self.run_with(server)
        self.assertEqual(self.producers(run), ["model-notes"] * 6)
        self.assertEqual(len(server.single), 1 + 3)
        self.assertEqual((run.usage["calls"], run.usage["batched"], run.usage["failures"]), (7, 3, 0))

    def test_without_the_batch_api_everything_is_written_one_by_one(self) -> None:
        for server in (Server(broken=["create"]), Server(minutes=None, ends_when_cancelled=False)):
            with self.subTest(server.broken or "stuck"):
                run = self.run_with(server, "--force")
                self.assertEqual((self.producers(run), len(server.single), run.usage["batched"]), (["model-notes"] * 6, 6, 0))

    def test_answers_that_are_not_json_do_not_stop_the_night(self) -> None:
        """状态 200 但内容是空的或网页:SDK 抛的不是它自己的异常,曾让整个任务崩掉,一份都不发布。"""
        empty, page = {"content": b"", "headers": {"content-type": "application/json"}}, {"html": "<html></html>"}
        for garbage in (empty, page):
            for step in ("single", "create", "poll", "results"):
                with self.subTest(step, garbage=garbage):
                    run = self.run_with(Server(broken=[step], garbage=garbage), "--force")
                    first = "rule-notes" if step == "single" else "model-notes"
                    self.assertEqual((run.code, self.producers(run)), (0, [first] + ["model-notes"] * 5))
                    self.assertEqual(run.usage["failures"], int(step == "single"))

    def test_a_handful_of_notes_or_zero_minutes_skip_the_batch(self) -> None:
        for argv, count in ((["--model-limit", "4"], 4), (["--batch-minutes", "0", "--force"], 6)):
            with self.subTest(argv):
                server = Server()
                run = self.run_with(server, *argv)
                self.assertEqual((server.requests, self.producers(run).count("model-notes")), ([], count))

    def test_every_note_of_the_next_day_is_in_the_next_round(self) -> None:
        self.run_with(Server())
        run = self.run_with(Server(), now="2026-12-11T22:50:00+00:00", session="2026-12-11")
        self.assertEqual([row["batch"] for row in run.index["symbols"]], ["2026-12-11"] * 6)

    def test_symbols_fetched_on_the_second_try_join_the_same_batch(self) -> None:
        server, misses = Server(), {"US:T3"}

        class Once(set):
            def __contains__(self, symbol):      # 第一次取不到,第二次就好了
                return symbol in misses and not misses.discard(symbol)
        self.run_with(server, broken=Once())
        self.assertEqual((len(server.single), len(server.requests), server.steps.count("create")), (1, 5, 1))


if __name__ == "__main__":
    unittest.main()
