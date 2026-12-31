#!/usr/bin/env python3
"""每日个股解读 → feed/stock-notes/<MARKET>-<CODE>.json、索引、立场历史与当日汇总 Markdown。

对 feed/watchlist.json 的全部标的逐只取数(Yahoo 日线与新闻、SEC 财报摘录)。价格、均线、评分与
方法论字段都算到最后一根已收盘的日线(session),先写出规则版;配置了模型凭据时,叙述字段改由模型
根据同一份事实撰写(stock_core/model/notes.py),任何失败都保留规则版。

一轮解读的日期叫 batch(美东日期)。标的在上一份解读之后没有新的交易日(当地休市、停牌)时沿用原文,
只把索引里的 batch 更新到这一轮;索引里 batch 与顶层相同的,就是当前有效的解读。

用法(工作流里先 `python -m stock_core.feed.publish checkout`):
  python -m stock_core.jobs.stock_notes
  python -m stock_core.jobs.stock_notes --no-model --force
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import statistics
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from types import SimpleNamespace
from xml.etree import ElementTree as ET

from stock_core import nyse, sec, yahoo
from stock_core.analysis import chan, signals
from stock_core.analysis import indicators as ind
from stock_core.feed import lib as fl
from stock_core.model import client as model_client
from stock_core.model import notes as model_notes

UA = {"User-Agent": "Mozilla/5.0 (compatible; stock-dashboard-notes/1.0)"}
NOTES_DIR = "stock-notes"
RULE_PRODUCER = "rule-notes"        # 规则版;模型版是 model-notes(stock_core/model/notes.py)
HALTED_PRODUCER = "halted-notes"    # 停牌或退市:只说明日线停在哪天
HALT_DAYS = 14       # 最后一根日线早于这么多天就按停牌或退市处理;各市场最长的连休是 11 天
NEWS_DAYS = 30       # 更早的新闻标题不算近期
STANCE_ROUNDS = 30   # 立场历史保留的轮数


def note_relpath(symbol: str) -> str:
    return f"feed/stock-notes/{symbol.upper().replace(':', '-')}.json"


def _feed(rel: str) -> dict:
    return fl.load_json(os.path.join(fl.FEED, rel)) or {}


# ======================================================================
# 收盘前简报的风险面指标用到的统计
# ======================================================================

def _url_json(url: str, headers: dict | None = None, timeout: int = 20):
    req = urllib.request.Request(url, headers=headers or UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def _chart(symbol: str, range_: str = "1y") -> tuple[dict, dict]:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range={range_}&interval=1d"
    data = _url_json(url)
    res = (data.get("chart", {}).get("result") or [{}])[0]
    quote = ((res.get("indicators", {}) or {}).get("quote") or [{}])[0]
    return quote, res.get("meta", {}) or {}


def _closes(symbol: str, range_: str = "1y") -> tuple[list[float], dict]:
    quote, meta = _chart(symbol, range_)
    closes = [float(x) for x in (quote.get("close") or []) if x is not None]
    return closes, meta


def _returns(xs: list[float]) -> list[float]:
    return [(xs[i] / xs[i - 1] - 1.0) for i in range(1, len(xs)) if xs[i - 1]]


def _sma(xs: list[float], n: int) -> float | None:
    return (sum(xs[-n:]) / n) if len(xs) >= n else None


def _corr(a: list[float], b: list[float]) -> float | None:
    n = min(len(a), len(b))
    if n < 20:
        return None
    a, b = a[-n:], b[-n:]
    ma, mb = statistics.mean(a), statistics.mean(b)
    va = sum((x - ma) ** 2 for x in a)
    vb = sum((x - mb) ** 2 for x in b)
    if va <= 0 or vb <= 0:
        return None
    return sum((x - ma) * (y - mb) for x, y in zip(a, b)) / math.sqrt(va * vb)


def _linreg_residuals(y: list[float], x: list[float]) -> list[float]:
    n = min(len(y), len(x))
    if n < 40:
        return []
    y, x = y[-n:], x[-n:]
    mx, my = statistics.mean(x), statistics.mean(y)
    vx = sum((v - mx) ** 2 for v in x)
    beta = (sum((xi - mx) * (yi - my) for xi, yi in zip(x, y)) / vx) if vx else 0.0
    alpha = my - beta * mx
    return [yi - (alpha + beta * xi) for xi, yi in zip(x, y)]


def _zscore(xs: list[float], n: int = 60) -> float | None:
    if len(xs) < max(20, n // 2):
        return None
    win = xs[-n:]
    sd = statistics.stdev(win) if len(win) > 1 else 0
    return ((win[-1] - statistics.mean(win)) / sd) if sd else None


# ======================================================================
# 日线指标
# ======================================================================

_STROKE_ZH = {"up": "上行笔", "down": "下行笔"}
_ZONE_ZH = {"above": "在最近中枢上方", "below": "在最近中枢下方", "inside": "位于中枢内部", "none": "尚无中枢"}


def methodology(bars) -> dict:
    """TD9、52 周位置、SuperTrend、缠论的当前读数,算法与个股页的图表、信号雷达相同(docs/methodology.md)。

    返回 {td9, week52, supertrend, chan, data}:前四项是中文短句,没有结论的不写;data 是同一结论的结构化版本,
    界面按当前语言拼句,没有结论的为 None。
    """
    highs, lows, closes = [b.high for b in bars], [b.low for b in bars], [b.close for b in bars]
    last, text, data = len(bars) - 1, {}, dict.fromkeys(("td9", "week52", "supertrend", "chan"))
    marks = ind.td_setup(highs, lows, closes)
    if marks and marks[-1]["idx"] == last:
        up, count = marks[-1]["side"] == "sell", marks[-1]["count"]
        data["td9"] = {"dir": "up" if up else "down", "count": count}
        text["td9"] = f"{'上行' if up else '下行'}{count}" + ("(防衰竭)" if count >= 7 else "")
    if (date.fromisoformat(bars[-1].session) - date.fromisoformat(bars[0].session)).days >= 350:
        high, low = max(highs), min(lows)
        off, rank = (closes[-1] / high - 1) * 100, (closes[-1] - low) / (high - low) * 100
        data["week52"] = {"from_high_pct": round(off, 1), "percentile": round(rank)}
        text["week52"] = f"距高 {off:.1f}% · {rank:.0f}分位"
    line, trend = ind.supertrend(highs, lows, closes)
    if line[-1] is not None:
        run = next((i for i, d in enumerate(reversed(trend)) if d != trend[-1]), len(trend))
        flips = run if line[-run - 1] is not None else None   # 从有线值起就没翻过,天数没有意义
        data["supertrend"] = {"dir": "up" if trend[-1] > 0 else "down", "flip_bars": flips}
        text["supertrend"] = f"{'多头' if trend[-1] > 0 else '空头'}·" + (f"已 {flips} 根" if flips else "未见近端翻转")
    shape = chan.structure(bars)
    if shape["strokes"]:
        pivot = shape["pivots"][-1] if shape["pivots"] else None
        zone = ("none" if pivot is None else "above" if closes[-1] > pivot["zg"] else "below" if closes[-1] < pivot["zd"] else "inside")
        diverged = bool((chan.divergence(bars, shape["strokes"]) or {}).get("significant"))
        data["chan"] = {"stroke": shape["strokes"][-1]["dir"], "zone": zone, "divergence": diverged}
        text["chan"] = f"{_STROKE_ZH[data['chan']['stroke']]}，{_ZONE_ZH[zone]}，{'有' if diverged else '无'}显著背驰"
    return {**text, "data": data}


def technicals(symbol: str, now: datetime) -> dict:
    """一年日线 → 价格、均线、收益、评分与方法论字段,全部算到最后一根已收盘的日线。"""
    daily = yahoo.fetch_daily(symbol, now=now)
    if not daily["bars"] or daily["missing"]:
        raise ValueError(f"日线不全,缺 {'、'.join(daily['missing']) or '全部'}")
    bars = [SimpleNamespace(ts=b["time"], **{**b, "volume": b["volume"] or 0}) for b in daily["bars"]]
    closes, session = [b.close for b in bars], bars[-1].session
    result = signals.analyze(symbol, bars)
    have = {k: result.indicators[k] for k in ("sma20", "sma50", "sma200", "rsi14")}
    return {
        "name": daily["meta"].get("longName"), "session": session,
        "halted": (now.date() - date.fromisoformat(session)).days > HALT_DAYS,
        "price": closes[-1], **have, "ret20": ind.pct_return(closes, 20), "ret60": ind.pct_return(closes, 60),
        "score": result.score if have["sma50"] else None,   # 不足 50 根时大半因子缺席,分数没有意义
        "methodology": methodology(bars),
    }


# ======================================================================
# 新闻、行业与其他任务已经发布的事实
# ======================================================================

def yahoo_search(code: str) -> dict:
    url = f"https://query1.finance.yahoo.com/v1/finance/search?q={urllib.parse.quote(code)}&quotesCount=4&newsCount=8"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
            return json.loads(r.read())
    except Exception as e:  # noqa: BLE001  行业与新闻都不是必需的
        print(f"[notes] {code} 搜索接口取不到: {e}")
        return {}


def rss_news(code: str) -> list[dict]:
    url = f"https://feeds.finance.yahoo.com/rss/2.0/headline?s={urllib.parse.quote(code)}&region=US&lang=en-US"
    out = []
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
            for item in ET.fromstring(r.read()).findall("./channel/item"):
                out.append({"title": item.findtext("title"), "publisher": None, "link": item.findtext("link"),
                            "date": parsedate_to_datetime(item.findtext("pubDate")).astimezone(timezone.utc).date().isoformat()})
    except Exception as e:  # noqa: BLE001
        print(f"[notes] {code} 新闻 RSS 取不到: {e}")
    return out


def profile_and_news(code: str, now: datetime) -> tuple[dict, list[dict]]:
    """Yahoo 搜索 → (行业资料, 近期新闻标题至多 3 条)。

    搜索是模糊匹配:报价只认代码完全相同的,新闻只认标明与它相关的;一条都没有时改用按代码订阅的 RSS。
    """
    found = yahoo_search(code)
    profile = next((q for q in found.get("quotes") or [] if q.get("symbol") == code), {})
    news = [{"title": n.get("title"), "publisher": n.get("publisher"), "link": n.get("link"),
             "date": datetime.fromtimestamp(n["providerPublishTime"], timezone.utc).date().isoformat()}
            for n in found.get("news") or [] if code in (n.get("relatedTickers") or []) and n.get("providerPublishTime")]
    oldest = (now.date() - timedelta(days=NEWS_DAYS)).isoformat()
    recent = [n for n in news or rss_news(code) if n["title"] and n["date"] >= oldest]
    return profile, sorted(recent, key=lambda n: n["date"], reverse=True)[:3]


def load_context() -> dict:
    """解读要引用的、其他任务已经发布的数据。"""
    return {"screener": _feed("screener/latest.json"), "scores": _feed("screener/scores.json"),
            "ranks": _feed("signals/rs-ranks.json"), "fund": _feed("funds/situational-awareness.json")}


def published_facts(symbol: str, session: str, ctx: dict) -> dict:
    """选股清单、强度排名与 13F 里关于这只标的的内容;清单与排名只用同一交易日的。"""
    market, code = symbol.split(":", 1)
    out: dict = {}
    if market != "US":
        return out
    listed = {it["symbol"]: it for it in ctx["screener"].get("items") or []}
    if ctx["scores"].get("date") == session and code in (ctx["scores"].get("scores") or {}):
        out["score"] = ctx["scores"]["scores"][code]   # 与选股页显示的是同一个数
        if ctx["screener"].get("date") == session:
            out["listed"] = code in listed
    if code in listed and listed[code].get("name"):
        out["name"] = listed[code]["name"]
    if ctx["ranks"].get("date") == session:
        out["rs"] = ((ctx["ranks"].get("ranks") or {}).get(code) or {}).get("rs")
    held = [p.get("type") or "持仓" for p in ctx["fund"].get("positions") or [] if p.get("ticker") == symbol]
    if held:
        out["holding"] = f"{ctx['fund'].get('fund')} 截至 {ctx['fund'].get('asof')} 的 13F 持有它（{'、'.join(held)}）"
    return out


def gather_facts(symbol: str, tech: dict, ctx: dict, now: datetime) -> dict:
    """一只标的的全部事实;数字都由代码给出,模型与规则版用的是同一份。"""
    code = yahoo.chart_code(symbol)
    published = published_facts(symbol, tech["session"], ctx)
    rs = published.pop("rs", None)
    facts = {"symbol": symbol, "market": symbol.split(":", 1)[0], "code": code, **tech, **published}
    facts["name"] = facts["name"] or code
    if rs is not None:
        facts["methodology"] = {**facts["methodology"], "rs": rs}
    if facts["halted"]:
        return facts
    profile, facts["news"] = profile_and_news(code, now)
    facts["sector"] = profile.get("sectorDisp") or profile.get("sector")
    facts["industry"] = profile.get("industryDisp") or profile.get("industry")
    if facts["market"] == "US":
        try:
            facts["financials"] = sec.company_financials(code)
        except Exception as e:  # noqa: BLE001  其余事实照常写,正文会说明没有取到
            print(f"[notes] {symbol} SEC 财报取不到: {e}")
    return facts


# ======================================================================
# 规则版解读
# ======================================================================

CURRENCY_ZH = {"USD": "美元", "CNY": "元人民币", "HKD": "港元", "EUR": "欧元", "GBP": "英镑", "JPY": "日元"}


def _price(x: float | None) -> str:
    return "—" if x is None else f"{x:,.2f}" if abs(x) >= 1 else f"{x:.4g}"


def _pct(x: float | None) -> str:
    return "—" if x is None else f"{x:+.1f}%"


def _amount(x: float) -> str:
    return f"{x / 1e8:,.2f} 亿" if abs(x) >= 1e8 else f"{x / 1e4:,.2f} 万"


def rule_stance(score: int | None, rsi: float | None) -> str:
    """评分 ≥20 看多、≤-20 看空(与评分的看多、看空档一致);RSI 已经超买或超卖时退回中性。"""
    if score is None or abs(score) < 20 or rsi is None or (rsi >= 70 if score > 0 else rsi <= 30):
        return "中性"
    return "看多" if score > 0 else "看空"


def earnings_text(financials: dict | None, market: str) -> str:
    if market != "US":
        return "没有接入这个市场的财报来源，本条不含财报数字。"
    if not financials:
        return "没有取到 SEC 财报数字（ETF、指数与只交 6-K 的外国公司本来就没有）。"
    p = financials["latest"]
    currency, parts = CURRENCY_ZH.get(p["currency"], p["currency"]), []
    for key, label in (("revenue", "营收"), ("net_income", "净利润")):
        if item := p["values"].get(key):
            yoy = sec.yoy_pct(item)
            before = "" if item["prev"] is None else f"（上年同期 {_amount(item['prev'])}" + ("" if yoy is None else f"，同比 {yoy:+.1f}%") + "）"
            parts.append(f"{label} {_amount(item['value'])}{currency}{before}")
    if item := p["values"].get("eps_diluted"):
        parts.append(f"稀释后每股收益 {item['value']}" + ("" if item["prev"] is None else f"（上年同期 {item['prev']}）"))
    return (f"最近一期 {p['form']}（{p['filed']} 申报），{p['period_start']} 至 {p['period_end']}，{sec.LENGTH_ZH[p['months']]}："
            + "；".join(parts) + "。摘自 SEC companyfacts，只作事实展示。")


def rule_note(facts: dict, batch: str) -> dict:
    """由取数结果按固定规则写出解读;也是模型版失败时的兜底。"""
    session, code, method = facts["session"], facts["code"], facts["methodology"]
    note = {"symbol": facts["symbol"], "date": batch, "session": session, "model": "rules", "producer": RULE_PRODUCER,
            "stance": "中性", "thesis": "", "view": "", "methodology": method,
            "sources": [{"title": f"Yahoo Finance: {code}", "url": f"https://finance.yahoo.com/quote/{urllib.parse.quote(code)}/"}]}
    if facts["halted"]:
        text = f"日线停在 {session}，之后没有成交，可能已经停牌或退市；不做技术判断。"
        return {**note, "producer": HALTED_PRODUCER, "thesis": text, "view": f"中性: {text}", "methodology": {}}

    score, rsi = facts["score"], facts["rsi14"]
    note["stance"] = rule_stance(score, rsi)
    readings = [f"{label} {method[key]}" for key, label in
                (("td9", "TD9"), ("week52", "52 周位置"), ("supertrend", "SuperTrend(10,3)"), ("chan", "缠论")) if method.get(key)]
    summary = "；".join(readings) or "日线太少，TD9、SuperTrend 等指标都算不出来"
    where = "、".join(x for x in (facts["sector"], facts["industry"]) if x)
    bits = [
        f"{facts['name']}" + (f"（{where}）" if where else "") + f"截至 {session} 收盘 {_price(facts['price'])}",
        f"20/50/200 日均线 {_price(facts['sma20'])}/{_price(facts['sma50'])}/{_price(facts['sma200'])}",
        f"近 20/60 个交易日 {_pct(facts['ret20'])}/{_pct(facts['ret60'])}",
    ]
    if score is not None:
        bits.append(f"技术评分 {score}（范围 -100 到 100）")
    if rsi is not None:
        bits.append(f"RSI14 {rsi:.1f}")
    if "listed" in facts:
        bits.append("在当日 ≥80 分的选股清单里" if facts["listed"] else "未进入当日 ≥80 分的选股清单")
    if facts.get("holding"):
        bits.append(facts["holding"])
    note["thesis"] = "，".join(bits) + f"。{summary}。"
    note["earnings"] = earnings_text(facts.get("financials"), facts["market"])
    note["news"] = ("近期新闻标题：" + "；".join(f"{n['title']}（{'，'.join(x for x in (n['publisher'], n['date'][5:]) if x)}）" for n in facts["news"])
                    + "。标题只作线索，没有核实。") if facts["news"] else f"没有取到近 {NEWS_DAYS} 天的相关新闻。"
    note["risks"] = "这一版由规则生成，没有评估公司自身的风险。仅信息参考，非投资建议。"
    note["view"] = f"{note['stance']}: {summary}。"
    if financials := facts.get("financials"):
        note["financials"] = financials
        p = financials["latest"]
        note["sources"].append({"title": f"SEC {p['form']}({p['period_end']})", "url": sec.filing_url(financials["cik"], p["accession"])})
    note["sources"] += [{"title": n["title"], "url": n["link"]} for n in facts["news"] if n["link"]]
    return note


# ======================================================================
# 覆盖池、索引与汇总
# ======================================================================

def load_universe(extra: str | None = None) -> list[str]:
    """每日必写的标的:feed/watchlist.json 的 symbols(选股任务把当日清单轮换进来),外加可选的本地文件。"""
    symbols = list(_feed("watchlist.json")["symbols"])
    if extra and os.path.exists(extra):
        with open(extra, encoding="utf-8") as fh:
            symbols += fh.read().split()
    return list(dict.fromkeys(s.strip().upper() for s in symbols if ":" in s))


def reusable(old: dict, tech: dict, wants_model: bool) -> bool:
    """上一份解读能不能沿用:同一交易日、同一种写法。轮到模型撰写时,规则版要重写。"""
    if old.get("session") != tech["session"]:
        return False
    if tech["halted"]:
        return old.get("producer") == HALTED_PRODUCER
    return old.get("producer") == model_notes.PRODUCER or not wants_model


def save_note(note: dict) -> None:
    rel = note_relpath(note["symbol"])
    fl.save_json(os.path.join(fl.REPO_ROOT, rel), note)
    print(f"[notes] 写入 {rel}")


def rebuild_index(batch: str, covered: set[str]) -> dict:
    """重写 feed/stock-notes/index.json:这一轮覆盖到的标的 batch 更新为本轮,其余保持原值。"""
    root = os.path.join(fl.FEED, NOTES_DIR)
    before = {e["symbol"]: e.get("batch") or e.get("date") for e in _feed(f"{NOTES_DIR}/index.json").get("symbols") or []}
    rows = []
    for name in sorted(os.listdir(root)):
        note = fl.load_json(os.path.join(root, name)) if re.fullmatch(r"[A-Z]+-.+\.json", name) else {}
        if symbol := note.get("symbol"):
            rows.append({"symbol": symbol, "date": note.get("date"), **({"session": note["session"]} if note.get("session") else {}),
                         "batch": batch if symbol in covered else before.get(symbol) or note.get("date"),
                         "stance": note.get("stance"), "view": (note.get("view") or "")[:160]})
    index = {"updated_at": fl.now_iso(), "batch": batch,
             "note": "每日个股解读索引,由 stock_core/jobs/stock_notes.py 生成;batch 与顶层相同的是当前有效的解读。", "symbols": rows}
    fl.save_json(os.path.join(root, "index.json"), index)
    return index


def record_stances(index: dict) -> None:
    """把这一轮的立场追加到历史:个股页的立场轨迹与日报的「立场变化」都读它。"""
    batch, notes = fl.current_notes(index)
    path = os.path.join(fl.FEED, NOTES_DIR, "stance-history.json")
    rows = [r for r in fl.load_json(path, []) if r["date"] != batch]
    rows.append({"date": batch, "stances": {s: e["stance"] for s, e in notes.items()}})
    rows = sorted(rows, key=lambda r: r["date"])[-STANCE_ROUNDS:]
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n")
    fl.record_publication_path(path)


def _previous_picks(day: str) -> tuple[str | None, set[str]]:
    """严格早于 day 的最近一份选股清单:日期与代码。"""
    names = [n[:-5] for n in os.listdir(os.path.join(fl.FEED, "screener")) if re.fullmatch(r"\d{4}-\d{2}-\d{2}\.json", n)]
    prev = max((n for n in names if n < day), default=None)
    return prev, {it["symbol"] for it in _feed(f"screener/{prev}.json").get("items") or []} if prev else set()


def write_daily_analysis(index: dict, ctx: dict, written: int, failed: list[str]) -> None:
    """当日汇总 feed/screener/analysis-<清单日期>.md:日报会嵌入它,选股页也链接到它。"""
    batch, notes = fl.current_notes(index)
    screener, fund = ctx["screener"], ctx["fund"]
    day, items = screener.get("date"), sorted(screener.get("items") or [], key=lambda it: -it["score"])
    if day != batch:
        print(f"[notes] 选股清单还是 {day} 的,不写 {batch} 的汇总")
        return
    sectors, groups = ctx["scores"].get("sectors") or {}, {}
    for it in items:
        groups.setdefault(sectors.get(it["symbol"]) or "其他", []).append(it["symbol"])
    stances = [e["stance"] for e in notes.values()]
    lines = [
        f"# 个股解读汇总 {day}", "",
        "## 总览",
        f"- 本轮覆盖 {len(notes)} 只：新写 {written} 只，没有新交易日而沿用原文 {len(notes) - written} 只"
        + (f"；没有取到 {len(failed)} 只（{'、'.join(failed)}）" if failed else "") + "。",
        "- 立场：" + "、".join(f"{s} {stances.count(s)}" for s in model_notes.STANCES) + "。",
        f"- 看多清单（{day} 收盘）：{len(items)} 只，阈值 {screener.get('threshold')}，最高 {items[0]['score'] if items else '—'} 分。",
    ]
    if held := list(dict.fromkeys(p.get("ticker") or p["name"] for p in fund.get("positions") or [])):
        covered = [t.removeprefix("US:") for t in held if t in notes]
        lines.append(f"- {fund.get('fund')} 最新 13F（截至 {fund.get('asof')}）有 {len(held)} 个标的，本轮覆盖 {len(covered)} 个"
                     + (f"：{'、'.join(covered)}" if covered else "") + "。")
    lines += ["", "## 看多清单按行业"]
    lines += [f"- {name}（{len(codes)}）：{'、'.join(codes)}" for name, codes in sorted(groups.items(), key=lambda g: (-len(g[1]), g[0]))]
    lines += ["", "## 分数最高的 5 只"]
    lines += [f"- {it['symbol']}（{it.get('name') or it['symbol']}）：{it['score']} 分，RSI14 {it.get('rsi14', '—')}，看多信号 {it.get('bullish_signals', '—')} 项。"
              for it in items[:5]]
    prev_day, prev = _previous_picks(day)
    if prev_day:
        picks = {it["symbol"] for it in items}
        entered, left = sorted(picks - prev), sorted(prev - picks)
        lines += ["", f"## 清单变化（{prev_day} → {day}）", f"- 新进入 {len(entered)} 只：{'、'.join(entered) or '无'}。",
                  f"- 离开 {len(left)} 只：{'、'.join(left) or '无'}。"]
    lines += ["", "清单只是技术评分的排序，仅供信息参考，非投资建议。"]
    path = os.path.join(fl.FEED, "screener", f"analysis-{day}.md")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    fl.record_publication_path(path)
    print(f"[notes] 写入 {os.path.relpath(path, fl.REPO_ROOT)}")


# ======================================================================
# 主流程
# ======================================================================

def report_model_usage(client, batch: str, fell_back: int) -> None:
    """打印并保存本轮模型用量,用实际数字校准成本估算;一次都没调用时保留上一轮的记录。"""
    summary = client.usage.summary(client.model)
    if not summary["calls"] + summary["failures"]:
        return
    # failures 只数接口与解析错误;数字或用词没通过校验的另计
    summary.update(date=batch, effort=client.effort, rejected=fell_back - summary["failures"])
    print(f"[notes] 模型用量: {json.dumps(summary, ensure_ascii=False)}")
    fl.save_json(os.path.join(fl.FEED, NOTES_DIR, "model-usage.json"), summary)
    step_summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if step_summary:
        cost = summary["estimated_cost_usd"]
        with open(step_summary, "a", encoding="utf-8") as fh:
            fh.write(
                f"### 模型解读用量\n\n"
                f"- 模型: `{summary['model']}`(effort `{summary['effort']}`),调用 {summary['calls']} 次;"
                f"保留规则版 {fell_back} 份(接口失败 {summary['failures']},内容没通过校验 {summary['rejected']})\n"
                f"- 输入 {summary['input_tokens']} / 输出 {summary['output_tokens']} / 缓存读取 {summary['cache_read_input_tokens']} token\n"
                f"- 按标价估算: {'$' + format(cost, '.4f') if cost is not None else '无法估算'}\n"
            )


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--watchlist", default=os.environ.get("NOTES_WATCHLIST"), help="额外的本地自选文件,每行一个 MARKET:CODE")
    ap.add_argument("--model-limit", type=int, default=int(os.environ.get("NOTES_MODEL_LIMIT") or 0),
                    help="只对自选池的前 N 只使用模型(0=全部)")
    ap.add_argument("--no-model", action="store_true", help="即使配置了模型凭据也只用规则版")
    ap.add_argument("--force", action="store_true", default=os.environ.get("NOTES_FORCE") == "true",
                    help="全部重写,不沿用同一交易日的原文")
    args = ap.parse_args()

    now = datetime.now(timezone.utc)
    batch, symbols, ctx = nyse.today(now), load_universe(args.watchlist), load_context()
    throttle = float(os.environ.get("NOTES_THROTTLE") or 0)   # Yahoo 与 SEC 在数据中心 IP 上会限流
    client = None if args.no_model or not model_client.configured() else model_client.ModelClient()
    by_model = set() if client is None else set(symbols[:args.model_limit] if args.model_limit > 0 else symbols)
    print(f"[notes] {batch} 这一轮共 {len(symbols)} 只,间隔 {throttle}s;"
          + (f"{len(by_model)} 只由模型 {client.model}(effort={client.effort})撰写,失败时保留规则版" if client else "全部使用规则版"))
    written, kept, fell_back = set(), set(), []

    def compose(item: tuple[dict, dict]) -> dict:
        facts, note = item
        if facts["symbol"] not in by_model or facts["halted"]:
            return note
        try:
            return model_notes.model_note(note, facts, client)
        except model_client.ModelError as e:
            fell_back.append(facts["symbol"])
            print(f"[notes] {facts['symbol']} 模型解读不可用,保留规则版: {e}")
            return note

    def attempt(todo: list[str]) -> list[str]:
        """逐只取数、写规则版,再并发调用模型;返回失败的标的。"""
        ready, failed = [], []
        for symbol in todo:
            time.sleep(throttle)
            try:
                tech = technicals(symbol, now)
                old = fl.load_json(os.path.join(fl.REPO_ROOT, note_relpath(symbol))) or {}
                if not args.force and reusable(old, tech, symbol in by_model):
                    kept.add(symbol)
                    continue
                facts = gather_facts(symbol, tech, ctx, now)
                ready.append((facts, rule_note(facts, batch)))
            except Exception as e:  # noqa: BLE001
                failed.append(symbol)
                print(f"[notes] {symbol} 失败: {e}")
        with ThreadPoolExecutor(max_workers=4) as pool:
            for note in pool.map(compose, ready):
                save_note(note)
                written.add(note["symbol"])
        return failed

    failed = attempt(symbols)
    if failed:
        print(f"[notes] 首轮失败 {len(failed)} 只,20s 后重试一轮")
        time.sleep(20)
        failed = attempt(failed)
    print(f"[notes] 新写 {len(written)} 只,沿用 {len(kept)} 只,失败 {len(failed)} 只" + (f": {'、'.join(failed)}" if failed else ""))
    if client is not None:
        report_model_usage(client, batch, len(fell_back))
    if not written and not kept:
        print("[notes] 一只都没有取到,索引保持原样")
        return 1
    index = rebuild_index(batch, written | kept)
    if written:
        record_stances(index)
    write_daily_analysis(index, ctx, len(written), failed)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
