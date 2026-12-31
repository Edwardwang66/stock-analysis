"""检查模型写出的数字是否都来自给它的事实。

提示词要求「只使用事实包里的数字」,这里把要求变成校验:模型文字里出现的每个数字,
都必须能在事实包里找到(允许四舍五入到更少的小数位、去掉正负号、百分数与小数互换、换成万或亿等单位)。
找不到的数字说明它可能是模型凭记忆或推算写的,整份输出作废,由调用方改用规则版。
"""
from __future__ import annotations

import re

# 日期、时间、单独出现的年份(1900–2099)不算数据
_DATE = re.compile(r"\d{4}-\d{1,2}-\d{1,2}|\d{1,2}:\d{2}(?::\d{2})?|\d{1,2}\s*月\s*\d{1,2}\s*日?|\d{1,2}\s*月"
                   r"|(?<![\d.])(?:19|20)\d{2}(?![\d.,]\d)\s*年?")
# 逗号只在后面正好跟三位数字时才算千分位;「SuperTrend(10,3)」里的 10 和 3 是两个参数,不是 103
_NUMBER = re.compile(r"(?<![A-Za-z\d.])(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?")
# 英文新闻标题里的数量级:模型会把 $14.5 Billion 写成 145 亿,要按 145 亿去核对
_MAGNITUDE = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(trillion|billion|million|[TBM]\b)", re.IGNORECASE)
_MAGNITUDES = {"t": 1e12, "b": 1e9, "m": 1e6}
# 写法固定、与数据无关的数字:指标参数、常见周期。个位数和两位整数本来就不检查。
_ALLOWED = {"200", "252", "100"}


def _numbers(value) -> list[float]:
    if isinstance(value, bool) or value is None:
        return []
    if isinstance(value, (int, float)):
        return [abs(float(value))]
    if isinstance(value, str):
        plain = [float(m.replace(",", "")) for m in _NUMBER.findall(_DATE.sub(" ", value))]
        return plain + [float(m.replace(",", "")) * _MAGNITUDES[unit[0].lower()] for m, unit in _MAGNITUDE.findall(value)]
    if isinstance(value, dict):
        return [n for v in value.values() for n in _numbers(v)]
    if isinstance(value, (list, tuple)):
        return [n for v in value for n in _numbers(v)]
    return []


# 允许的换算:原值、小数写成百分数(0.0218 → 2.18)、百分数写成小数,以及换成万、百万、亿、十亿、万亿为单位
_SCALES = (1, 100, 1e-2, 1e-4, 1e-6, 1e-8, 1e-9, 1e-12)


def _matches(claim: float, decimals: int, facts: list[float]) -> bool:
    tolerance = 0.5 * 10 ** (-decimals) + 1e-9
    return any(abs(fact * scale - claim) <= tolerance for fact in facts for scale in _SCALES)


def ungrounded_numbers(text: str, facts) -> list[str]:
    """文字里找不到出处的数字(按原样返回,去重保序)。

    只检查带小数点的数,以及三位及以上的整数;「5 日」「第 9 根」这类小整数不查。
    日期与时间先剔除。
    """
    known = _numbers(facts)
    missing: list[str] = []
    for raw in _NUMBER.findall(_DATE.sub(" ", text)):
        plain = raw.replace(",", "")
        if "." not in plain and (len(plain) < 3 or plain in _ALLOWED):
            continue
        decimals = len(plain.split(".")[1]) if "." in plain else 0
        if not _matches(float(plain), decimals, known) and raw not in missing:
            missing.append(raw)
    return missing
