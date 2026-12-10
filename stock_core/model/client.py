"""模型调用的薄封装:一次请求返回一个符合给定 JSON Schema 的对象。

设计(重构计划 D3 方案 A):模型只做「给定事实 → 结构化分析文字」这一步,不自己取数、不循环调用工具;
没有配置凭据、调用失败或被拒绝时,调用方走规则兜底。所有调用都累计用量,任务结束时汇总,
便于用实际数字校准成本。
"""
from __future__ import annotations

import json
import os
import threading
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


class ModelError(RuntimeError):
    """模型没有给出可用结果:调用失败、被拒绝、输出被截断或不是合法 JSON。"""


@dataclass
class Usage:
    calls: int = 0
    failures: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_input_tokens: int = 0
    cache_creation_input_tokens: int = 0
    models: dict = field(default_factory=dict)
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def add(self, model: str, usage) -> None:
        with self._lock:
            self.calls += 1
            self.models[model] = self.models.get(model, 0) + 1
            for key in ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"):
                setattr(self, key, getattr(self, key) + int(getattr(usage, key, 0) or 0))

    def fail(self) -> None:
        with self._lock:
            self.failures += 1

    def estimated_cost_usd(self, model: str) -> float | None:
        """按标价粗估;缓存写入按输入价的 1.25 倍计。有多个模型参与时不估算。"""
        if model not in LIST_PRICES or set(self.models) - {model}:
            return None
        price_in, price_out, price_cache = LIST_PRICES[model]
        if price_cache is None:
            price_cache = price_in * 0.1
        cost = (self.input_tokens * price_in + self.output_tokens * price_out
                + self.cache_read_input_tokens * price_cache
                + self.cache_creation_input_tokens * price_in * 1.25) / 1_000_000
        return round(cost, 4)

    def summary(self, model: str) -> dict:
        return {
            "model": model, "calls": self.calls, "failures": self.failures,
            "input_tokens": self.input_tokens, "output_tokens": self.output_tokens,
            "cache_read_input_tokens": self.cache_read_input_tokens,
            "cache_creation_input_tokens": self.cache_creation_input_tokens,
            "served_by": dict(self.models), "estimated_cost_usd": self.estimated_cost_usd(model),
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

    def complete_json(self, system: str, user: str, schema: dict, max_tokens: int = 16000) -> dict:
        """发一次请求,返回符合 schema 的对象;任何不可用的结果都抛 ModelError。"""
        import anthropic

        kwargs = dict(
            model=self.model,
            max_tokens=max_tokens,
            # 固定的系统提示放在缓存断点之前,同一批请求共用
            system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            output_config={"effort": self.effort, "format": {"type": "json_schema", "schema": schema}},
            messages=[{"role": "user", "content": user}],
        )
        if self.model in FALLBACK_MODELS:
            kwargs.update(betas=[FALLBACK_BETA], fallbacks="default")
        try:
            response = self._client.beta.messages.create(**kwargs)
        except anthropic.APIConnectionError as exc:
            self.usage.fail()
            raise ModelError(f"连接失败: {exc}") from exc
        except anthropic.APIStatusError as exc:
            self.usage.fail()
            raise ModelError(f"API 返回 {exc.status_code}: {exc.message}") from exc
        self.usage.add(getattr(response, "model", self.model), response.usage)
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
        text = next((block.text for block in response.content if block.type == "text"), None)
        if not text:
            raise ModelError("响应里没有文本内容")
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise ModelError(f"输出不是合法 JSON: {exc}") from exc
        if not isinstance(data, dict):
            raise ModelError("输出不是 JSON 对象")
        return data
