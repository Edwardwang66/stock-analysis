"""选股任务用到的数据模型:日线与技术分析结果。"""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel

class Bar(BaseModel):
    ts: datetime
    open: float
    high: float
    low: float
    close: float
    volume: float = 0.0


class AnalysisResult(BaseModel):
    symbol: str
    as_of: Optional[datetime] = None
    price: Optional[float] = None
    indicators: dict[str, Optional[float]]
    signals: list[dict]          # [{name, verdict, detail}]
    score: int                   # -100..100 综合(看空..看多)
    verdict: str                 # 强烈看空/看空/中性/看多/强烈看多
    summary: str                 # 中文一句话(规则生成,非LLM)
    source: str = ""
