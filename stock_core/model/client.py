"""模型调用的薄封装:一次请求返回一个符合给定 JSON Schema 的对象。

设计(重构计划 D3 方案 A):模型只做「给定事实 → 结构化分析文字」这一步,不自己取数、不循环调用工具;
没有配置凭据、调用失败或被拒绝时,调用方走规则兜底。所有调用都累计用量,任务结束时汇总,
便于用实际数字校准成本。

两种发法:complete_json 发一次、等一次;batch 把一批请求交给批量接口,半价但没有时间保证,所以有等待上限,
到时没有应答的由调用方改用 complete_json 补上。
"""
from __future__ import annotations

import json
import os
import threading
import time
from collections import Counter
from dataclasses import dataclass, field

DEFAULT_MODEL = "claude-opus-5-5"
# 被安全分类器拒绝时由服务端改用推荐的后备模型重跑;只有这些模型支持该参数。
FALLBACK_MODELS = {"claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"}
FALLBACK_BETA = "server-side-fallback-2026-07-01"
# 每百万 token 的标价(美元):输入、输出、缓存读取(None 表示按输入价的 0.1 倍估)。
# 只用于日志里的成本估算,以官方价目表为准;不认识的模型不估算。
LIST_PRICES = {
    "claude-opus-5-5": (4.00, 20.00, 0.20),
    "claude-sonnet-5-5": (2.00, 10.00, 0.10),
    "claude-haiku-5-5": (0.10, 0.50, None),
}
TOKEN_FIELDS = ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")
POLL_SECONDS = 30       # 隔多久查一次批量请求的状态
CANCEL_MINUTES = 10     # 取消之后,已经在处理的请求还会跑完,最多再等这么久


class ModelError(RuntimeError):
    """模型没有给出可用结果:调用失败、被拒绝、输出被截断或不是合法 JSON。"""


def cost_usd(model: str, usage, batched: bool = False) -> float | None:
    """一次应答按标价估算的费用;不认识的模型为 None。

    缓存写入按输入价的倍数计:保留 5 分钟的 1.25 倍,保留 1 小时的 2 倍。批量接口全部五折。
    """
    if model not in LIST_PRICES:
        return None
    price_in, price_out, price_cache = LIST_PRICES[model]
    fresh, out, read, written = (getattr(usage, name, 0) or 0 for name in TOKEN_FIELDS)
    hour = getattr(getattr(usage, "cache_creation", None), "ephemeral_1h_input_tokens", 0) or 0
    cost = (fresh * price_in + out * price_out + read * (price_in * 0.1 if price_cache is None else price_cache)
            + ((written - hour) * 1.25 + hour * 2) * price_in) / 1_000_000
    return cost / 2 if batched else cost


@dataclass
class Usage:
    calls: int = 0
    failures: int = 0
    batched: int = 0                # calls 里由批量接口应答的次数
    batch_minutes: float = 0.0      # 批量请求从提交到取回结果(或放弃)用了多久
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_input_tokens: int = 0
    cache_creation_input_tokens: int = 0
    cost: float | None = 0.0        # 有不认识的模型参与时为 None
    models: dict = field(default_factory=dict)
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def add(self, model: str, usage, batched: bool = False) -> None:
        cost = cost_usd(model, usage, batched)
        with self._lock:
            self.calls += 1
            self.batched += batched
            self.models[model] = self.models.get(model, 0) + 1
            for key in TOKEN_FIELDS:
                setattr(self, key, getattr(self, key) + int(getattr(usage, key, 0) or 0))
            self.cost = None if cost is None or self.cost is None else self.cost + cost

    def fail(self) -> None:
        with self._lock:
            self.failures += 1

    def summary(self, model: str) -> dict:
        return {
            "model": model, "calls": self.calls, "failures": self.failures,
            "batched": self.batched, "batch_minutes": self.batch_minutes,
            **{key: getattr(self, key) for key in TOKEN_FIELDS},
            "served_by": dict(self.models), "estimated_cost_usd": None if self.cost is None else round(self.cost, 4),
        }


def configured() -> bool:
    """是否配置了模型凭据。没有就不创建客户端,调用方直接走规则兜底。"""
    return bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")
                or os.environ.get("ANTHROPIC_FEDERATION_RULE_ID"))


class ModelClient:
    def __init__(self, model: str | None = None, effort: str | None = None, client=None) -> None:
        self.model = model or os.environ.get("STOCK_MODEL") or DEFAULT_MODEL
        self.effort = effort or os.environ.get("STOCK_MODEL_EFFORT") or "medium"
        self.usage = Usage()
        if client is None:
            import anthropic

            client = anthropic.Anthropic()
        self._client = client

    def _params(self, system: str, user: str, schema: dict, max_tokens: int, cache_ttl: str) -> dict:
        """一次请求的参数,两种发法共用。"""
        return dict(
            model=self.model,
            max_tokens=max_tokens,
            # 固定的系统提示放在缓存断点之前,同一批请求共用
            system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral", "ttl": cache_ttl}}],
            output_config={"effort": self.effort, "format": {"type": "json_schema", "schema": schema}},
            messages=[{"role": "user", "content": user}],
        )

    def complete_json(self, system: str, user: str, schema: dict, max_tokens: int = 16000, cache_ttl: str = "5m") -> dict:
        """发一次请求,返回符合 schema 的对象;任何不可用的结果都抛 ModelError。"""
        kwargs = self._params(system, user, schema, max_tokens, cache_ttl)
        if self.model in FALLBACK_MODELS:
            kwargs.update(betas=[FALLBACK_BETA], fallbacks="default")
        try:
            response = self._client.beta.messages.create(**kwargs)
            self.usage.add(response.model, response.usage)
        except Exception as exc:  # noqa: BLE001 状态 200 但内容不是 JSON 时,抛的不是 SDK 自己的异常
            self.usage.fail()
            raise ModelError(f"调用失败: {type(exc).__name__}: {exc}") from exc
        return self.read(response)

    def batch(self, system: str, users: list[str], schema: dict, max_tokens: int, cache_ttl: str, wait_minutes: float) -> list:
        """把一批请求交给批量接口并等它结束;按 users 的顺序返回应答,用 read 取内容。

        没有应答的位置是 None:单个请求出错,到时限还没处理到(取消),或被安全分类器拒绝(批量接口不支持服务端后备模型)。
        整批都拿不到时抛 ModelError。这两种情况都由调用方改用 complete_json。
        """
        answers, missed, started = [None] * len(users), Counter(), time.monotonic()
        try:
            job = self._client.messages.batches.create(requests=[
                {"custom_id": str(i), "params": self._params(system, user, schema, max_tokens, cache_ttl)}
                for i, user in enumerate(users)])
            print(f"[model] 已提交批量请求 {job.id}:{len(users)} 个,最多等 {wait_minutes:g} 分钟")
            if not self._ended(job.id, wait_minutes):
                print("[model] 批量请求到时限还没有结束,取消剩下的")
                if not self._ended(job.id, CANCEL_MINUTES, cancel=True):
                    raise TimeoutError("取消后仍没有结束")
            for row in self._results(job.id):    # 顺序与提交时不同,靠 custom_id 对应
                if row.result.type != "succeeded":
                    error = row.result.error.error if row.result.type == "errored" else None
                    missed[f"{error.type}: {error.message}" if error else row.result.type] += 1
                    continue
                message = row.result.message
                self.usage.add(message.model, message.usage, batched=True)
                if message.stop_reason == "refusal":
                    missed["refusal"] += 1
                else:
                    answers[int(row.custom_id)] = message
        except Exception as exc:  # noqa: BLE001 理由同 complete_json
            raise ModelError(f"批量接口出错: {type(exc).__name__}: {exc}") from exc
        finally:
            self.usage.batch_minutes = round((time.monotonic() - started) / 60, 1)
        print(f"[model] 批量请求用了 {self.usage.batch_minutes} 分钟,{len(users) - answers.count(None)}/{len(users)} 个有应答"
              + (f";没有应答的: {dict(missed)}" if missed else ""))
        return answers

    def _ended(self, batch_id: str, minutes: float, cancel: bool = False) -> bool:
        """在 minutes 分钟内隔一会儿查一次,直到批量请求结束;cancel 时顺带取消。某一次没有成功不算数,下次再来。"""
        batches, deadline = self._client.messages.batches, time.monotonic() + minutes * 60
        while time.monotonic() < deadline:
            time.sleep(POLL_SECONDS)
            try:
                status = batches.retrieve(batch_id, timeout=60).processing_status
                if status == "ended":
                    return True
                if cancel and status == "in_progress":
                    batches.cancel(batch_id, timeout=60)
            except Exception as exc:  # noqa: BLE001 理由同 complete_json
                print(f"[model] 查询或取消批量请求没有成功,稍后再试: {exc}")
        return False

    def _results(self, batch_id: str) -> list:
        """下载全部结果;中途断线就从头再下载。"""
        for left in (2, 1, 0):
            try:
                return list(self._client.messages.batches.results(batch_id, timeout=60))
            except Exception as exc:  # noqa: BLE001 断线是 APIConnectionError,最后一行残缺则是 JSONDecodeError
                print(f"[model] 下载批量结果失败,还会再试 {left} 次: {exc}")
                if not left:
                    raise
                time.sleep(POLL_SECONDS)

    def read(self, response) -> dict:
        """应答里的 JSON 对象;被拒绝、被截断或不合法时抛 ModelError,并记一次失败。"""
        try:
            return self._parse(response)
        except ModelError:
            self.usage.fail()
            raise

    @staticmethod
    def _parse(response) -> dict:
        if response.stop_reason == "refusal":
            raise ModelError("请求被拒绝")
        if response.stop_reason == "max_tokens":
            raise ModelError("输出被截断(max_tokens)")
        text = next((block.text for block in response.content or [] if block.type == "text"), None)
        if not text:
            raise ModelError("响应里没有文本内容")
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise ModelError(f"输出不是合法 JSON: {exc}") from exc
        if not isinstance(data, dict):
            raise ModelError("输出不是 JSON 对象")
        return data
