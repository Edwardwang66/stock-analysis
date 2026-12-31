"""检查模型写出的数字是否都来自给它的事实。

提示词要求「只使用事实包里的数字」,这里把要求变成校验:模型文字里出现的每个数字,
都必须能在事实包里找到(允许四舍五入到更少的小数位、把比例写成百分数、换成万或亿等单位);
百分数前面写了涨跌或正负号的,方向也要一致。对不上的数字可能是模型凭记忆或推算写的,
整份输出作废,由调用方改用规则版。数字是否对应到正确的标的,这里不检查。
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
# 数字前面紧挨着的方向。「跌至 39.1%」说的是水平,不是跌幅,所以词和数字之间不能有「至」「到」
_SIGN = re.compile(r"(?<![\d%A-Za-z])[+\-−]\s*$")
_MOVE = re.compile(r"(?:(上涨|涨幅|涨|增长|高开)|(下跌|跌幅|跌|下降|低开))[了约为达近超]?\s*$")
_UNITS = (1e4, 1e6, 1e8, 1e9, 1e12)   # 万、百万、亿、十亿、万亿


def _float(raw: str) -> float:
    return float(raw.replace(",", ""))


def _sign(before: str) -> int:
    """数字前显式写出的正负号:1、-1,没写为 0。"""
    found = _SIGN.search(before)
    return 0 if not found else 1 if found.group().startswith("+") else -1


def _direction(before: str) -> int:
    """百分数的涨跌方向:先看正负号,再看「涨」「跌」一类的词。"""
    found = _MOVE.search(before)
    return _sign(before) or (0 if not found else 1 if found.group(1) else -1)


def _numbers(value) -> list[tuple[float, int]]:
    """事实里的每个数 → (绝对值, 正负);文字里没写正负号的为 0,两个方向都算对得上。"""
    if isinstance(value, bool) or value is None:
        return []
    if isinstance(value, (int, float)):
        return [(abs(float(value)), (value > 0) - (value < 0))]
    if isinstance(value, str):
        text = _DATE.sub(" ", value)
        plain = [(_float(m.group()), _sign(text[:m.start()])) for m in _NUMBER.finditer(text)]
        return plain + [(_float(m) * _MAGNITUDES[unit[0].lower()], 0) for m, unit in _MAGNITUDE.findall(value)]
    if isinstance(value, dict):
        return [n for v in value.values() for n in _numbers(v)]
    if isinstance(value, (list, tuple)):
        return [n for v in value for n in _numbers(v)]
    return []


def _writings(fact: float):
    """同一个数允许的写法:原值、不超过 1 的比例写成百分数、大数换成万或亿等单位。"""
    yield fact
    if fact <= 1:
        yield fact * 100
    yield from (fact / unit for unit in _UNITS if fact / unit >= 0.1)


def ungrounded_numbers(text: str, facts) -> list[str]:
    """文字里与事实对不上的数字(按原样返回,去重保序)。

    只检查带小数点的数,以及三位及以上的整数;「5 日」「第 9 根」这类小整数不查。
    日期与时间先剔除。
    """
    known, text = _numbers(facts), _DATE.sub(" ", text)
    missing: list[str] = []
    for found in _NUMBER.finditer(text):
        raw = found.group()
        plain = raw.replace(",", "")
        if "." not in plain and (len(plain) < 3 or plain in _ALLOWED):
            continue
        claim, decimals = float(plain), len(plain.partition(".")[2])
        tolerance = 0.5 * 10 ** (-decimals) + 1e-9
        move = _direction(text[:found.start()]) if claim and re.match(r"\s*[%％]", text[found.end():]) else 0
        if not any(abs(v - claim) <= tolerance for fact, sign in known if move * sign >= 0 for v in _writings(fact)) and raw not in missing:
            missing.append(raw)
    return missing
