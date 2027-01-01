#!/usr/bin/env python3
"""盘前与收盘前简报 → feed/screener/analysis-<premarket|close>-<美东日期>.md。

事实部分由代码整理,总是发布:
  盘前    隔夜期货与亚欧指数、加密、个股隔夜跳空与上一时段异动、看多清单、相对强度、缠论进行中信号
  收盘前  池内美股的涨跌家数与领涨领跌、当日盘中事件、看多清单的同涨同跌程度与对大盘的残差偏离
两份都附上 market-state 任务算出的市场状态,以及涉及个股最近一轮解读里的方法论读数(TD9、52 周位置、SuperTrend)。
配置了模型凭据时,再由模型根据同一份事实写一段解读放在最前面(stock_core/model/briefs.py);
模型不可用或输出没通过校验时,只发布事实部分。美股休市日没有新的美股数据,不生成简报。

用法(工作流里先 `python -m stock_core.feed.publish checkout`):
  python -m stock_core.jobs.market_brief --kind premarket
  python -m stock_core.jobs.market_brief --kind close --no-model
"""
from __future__ import annotations

import argparse
import json
import os
import statistics
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import numpy as np

from stock_core import nyse, yahoo
from stock_core.analysis.chan import KIND_ZH
from stock_core.feed import lib as fl
from stock_core.model import briefs
from stock_core.model import client as model_client
from stock_core.research.universe import LARGE_CAPS

from . import stock_notes as sn
from .market_snapshot import INDICES

TITLES = briefs.KINDS
US_INDICES = ("^GSPC", "^IXIC", "^DJI")
LIVE_BASE = "https://raw.githubusercontent.com/{repo}/live/feed/intraday/{name}"
STALE_SNAPSHOT_MIN = 30      # 盘中快照超过这么多分钟就在简报里标明
RISK_TOP = 30                # 风险面指标取看多清单前这么多只
RISK_RETURNS = 60            # 日收益个数,与 market_state.py 相同,两边的拥挤代理才能直接比
UA = {"User-Agent": "Mozilla/5.0 (compatible; stock-dashboard-brief/1.0)"}


def _feed(rel: str, default=None):
    return fl.load_json(os.path.join(fl.FEED, rel), default)


def _round(value: float | None) -> float | None:
    return None if value is None else round(value, 2)


def _live(name: str) -> dict | None:
    repo = os.environ.get("GITHUB_REPOSITORY", "edwardwang66/stock-analysis")
    try:
        req = urllib.request.Request(LIVE_BASE.format(repo=repo, name=name), headers=UA)
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read().decode())
    except Exception as e:  # noqa: BLE001
        print(f"[brief] live 分支的 {name} 取不到: {e}")
        return None


def methodology_for(symbols: list[str]) -> dict[str, dict]:
    """这些标的在最近一轮解读里的立场与方法论读数,session 是读数截至的交易日。没有当前有效解读、或说不清是哪天读数的不返回。"""
    _, current = fl.current_notes(_feed("stock-notes/index.json", {}))
    out = {}
    for sym in dict.fromkeys(s for s in symbols if s in current):
        note = fl.load_json(os.path.join(fl.REPO_ROOT, sn.note_relpath(sym)), {})
        fields = {k: v for k, v in (note.get("methodology") or {}).items() if v not in (None, "") and k != "data"}
        if fields and note.get("session"):
            out[sym] = {"session": note["session"], "stance": note.get("stance"), **fields}
    return out


def screener_summary(limit: int = 12) -> dict:
    scr = _feed("screener/latest.json", {}) or {}
    items = scr.get("items") or []
    return {
        "date": scr.get("date"), "threshold": scr.get("threshold"), "count": len(items),
        "top": [{"symbol": f"US:{it['symbol']}", "name": it.get("name"), "score": it.get("score"),
                 "change_pct": it.get("change_pct"), "rsi14": it.get("rsi14")} for it in items[:limit]],
    }


def rs_leaders(symbols: list[str], limit: int = 8) -> dict:
    """自选池美股里相对强度最高与最低的几只(RS 是相对标普 500 与纳指 100 成分的百分位,1–99)。covered 是有 RS 的只数。"""
    table = (_feed("signals/rs-ranks.json", {}) or {})
    ranks, pool = table.get("ranks") or {}, [s for s in symbols if s.startswith("US:")]
    rows = sorted(({"symbol": s, "rs": ranks[s[3:]]["rs"]} for s in pool if (ranks.get(s[3:]) or {}).get("rs") is not None),
                  key=lambda r: -r["rs"])
    return {"date": table.get("date"), "pool": len(pool), "covered": len(rows),
            "strongest": rows[:limit], "weakest": rows[-limit:][::-1] if len(rows) > limit else []}


def market_state() -> dict:
    """market-state 任务算出的市场状态;asof_data 是数据截至的交易日,广度与拥挤只看 sample 只大盘股。"""
    state = _feed("market/state.json", {}) or {}
    if not state:
        return {}
    breadth = state.get("breadth_pct_above_50dma")
    out = {"asof_data": state.get("asof_data"), "regime": state.get("regime"), "sample": len(LARGE_CAPS),
           "spy_above_200dma": state.get("spy_above_200dma"),
           "breadth_above_50dma_pct": None if breadth is None else round(breadth * 100, 1),
           "crowding_proxy": state.get("crowding_proxy"), "crowding_alert": state.get("crowding_alert")}
    return {k: v for k, v in out.items() if v is not None}


def perp_facts(pack: dict) -> dict:
    """盘前的永续异动。有美股正股的是标记价相对正股上一收盘的跳空;没有正股可比的只有 24 小时涨跌。资金费换成年化百分比。"""
    gaps, others = [], []
    for p in (pack.get("perp_movers") or [])[:10]:
        funding = {"funding_apr_pct": None if p.get("funding_apr") is None else round(p["funding_apr"] * 100, 1)}
        if p.get("gap_pct") is not None:
            gaps.append({"symbol": p["listing"], "gap_pct": p["gap_pct"], "prev_session": p["prev_session"], **funding})
        else:
            others.append({"symbol": p["symbol"], "change_24h_pct": p["chg24h"], **funding})
    return {"overnight_gaps": gaps, "perps_24h": others, **({"perps_marked_at": pack["perp_at"]} if pack.get("perp_at") else {})}


def chan_signals(symbols: set[str], limit: int = 12) -> dict:
    """选股任务每个交易日算出的进行中缠论买卖点:各类总数,以及自选池与看多清单里最近的几个。"""
    doc = _feed("signals/chan-active.json", {}) or {}
    return {"date": doc.get("date"), "window": doc.get("window"), "universe": doc.get("universe"), "counts": doc.get("counts") or {},
            "signals": [r for r in doc.get("signals") or [] if r["symbol"] in symbols][:limit]}


def with_closed(block: dict | None, date: str | None) -> dict:
    """给每个报价标出 closed:所属交易日早于要素包日期,说明该市场当天休市。"""
    return {code: {**v, "closed": bool(date and v.get("session") and v["session"] < date)} for code, v in (block or {}).items()}


def premarket_facts(today: str) -> dict:
    ovn = _feed("intraday/overnight.json", {}) or {}
    history = _feed("market/history.json", []) or []
    watch = (_feed("watchlist.json", {}) or {}).get("symbols") or []
    movers, perps, scr = (ovn.get("yesterday_movers") or [])[:12], perp_facts(ovn), screener_summary()
    last = history[-1] if history else {}
    listed = [it["symbol"] for it in scr["top"]]
    return {
        "date": today,
        "overnight": {"pack_date": ovn.get("date"), "generated_at": ovn.get("generated_at"), "is_today": ovn.get("date") == today,
                      "crypto_24h": {k.removesuffix("USDT"): {"price": v.get("price"), "pct": _round(v.get("pct"))}
                                     for k, v in (ovn.get("crypto") or {}).items()},
                      **{k: with_closed(ovn.get(k), ovn.get("date")) for k in ("futures", "asia", "europe")}},
        **perps,
        "yesterday_movers": movers,
        "movers_source": ovn.get("movers_source") or {},
        "last_close": {code: {"name": INDICES[code], "close": round(v["close"], 2), "change_pct": _round(v.get("change_pct")),
                              "session": v.get("session")}
                       for code, v in (last.get("indices") or {}).items() if code in US_INDICES and v.get("close") is not None},
        "crypto_fear_greed": {**(last.get("fng") or {}), "date": last.get("date")},
        "market_state": market_state(),
        "screener": scr,
        "relative_strength": rs_leaders(watch),
        "chan_active": chan_signals({*watch, *listed}),
        "methodology": methodology_for([m["symbol"] for m in movers] + [g["symbol"] for g in perps["overnight_gaps"]] + listed),
    }


def risk_context(symbols: list[str]) -> dict:
    """看多清单前若干只的同质化与偏离(公开日线的近似,不是完整的风险模型),算到最后一个已收盘的交易日 asof。

    crowding_proxy 两两日收益相关的均值;
    residual_outliers 对 SPY 日收益做一元回归后,最后一天残差的 z 分数绝对值最大的几只。
    都用最近 RISK_RETURNS 个日收益。缺任何一天日线的标的不参与:按位置对齐会整体错开一天。
    """
    def closes(sym: str) -> dict[str, float]:
        try:
            return {b["session"]: b["close"] for b in yahoo.fetch_daily(f"US:{sym}", "6mo")["bars"]}
        except Exception as e:  # noqa: BLE001
            print(f"[brief] {sym} 日线取不到: {e}")
            return {}
    names = [*symbols, "SPY"]
    with ThreadPoolExecutor(max_workers=8) as pool:
        panel = dict(zip(names, pool.map(closes, names)))
    days = sorted(panel["SPY"])[-(RISK_RETURNS + 1):]
    have = [s for s in symbols if all(d in panel[s] for d in days)]
    if len(days) <= RISK_RETURNS or len(have) < 2:
        return {}
    returns = np.diff(np.log([[panel[s][d] for d in days] for s in [*have, "SPY"]]), axis=1)
    returns -= returns.mean(axis=1, keepdims=True)
    picks, spy = returns[:-1], returns[-1]
    residuals = picks - np.outer(picks @ spy / (spy @ spy), spy)
    z = residuals[:, -1] / residuals.std(axis=1, ddof=1)
    outliers = sorted(({"symbol": f"US:{s}", "residual_z": round(float(v), 2)} for s, v in zip(have, z)),
                      key=lambda r: -abs(r["residual_z"]))
    return {
        "asof": days[-1], "picks": len(have), "returns": RISK_RETURNS,
        "crowding_proxy": round(float(np.corrcoef(picks)[np.triu_indices(len(have), k=1)].mean()), 3),
        "residual_outliers": outliers[:5],
    }


def close_facts(today: str, now: datetime | None = None) -> dict:
    """盘中部分只看报价属于今天的美股:快照里还有已经收盘的亚洲市场,以及停牌标的几个月前的最后报价。"""
    now = now or datetime.now(timezone.utc)
    live = _live("latest.json") or _feed("intraday/latest.json", {}) or {}
    heat = _live("event-heat.json") or {}
    watch = [s for s in (_feed("watchlist.json", {}) or {}).get("symbols") or [] if s.startswith("US:")]
    rows = sorted(({"symbol": s, "pct": v["pct"], "price": v.get("price")} for s, v in (live.get("snapshot") or {}).items()
                   if s.startswith("US:") and v.get("session") == today and v.get("pct") is not None), key=lambda r: -r["pct"])
    try:
        age_min = round((now - datetime.fromisoformat(live.get("at", ""))).total_seconds() / 60)
    except (TypeError, ValueError):
        age_min = None
    moves = {r["symbol"]: r["pct"] for r in rows}
    todays_events = {s: c for s, c in ((heat.get("days") or {}).get(today) or {}).items() if s.startswith("US:")}
    busiest = sorted(({"symbol": s, "pct": moves.get(s), **c, "total": sum(c.values())} for s, c in todays_events.items()),
                     key=lambda r: (-r["total"], r["symbol"]))[:8]
    leaders, laggards, scr = rows[:8], rows[-8:][::-1], screener_summary()
    scr["top"] = [{**it, "today_pct": moves.get(it["symbol"])} for it in scr["top"]]
    return {
        "date": today,
        "early_close": nyse.is_early_close(today),
        "intraday": {"at": live.get("at"), "age_minutes": age_min, "stale": age_min is None or age_min > STALE_SNAPSHOT_MIN,
                     "quoted": len(rows), "pool": len(watch),
                     "up": sum(r["pct"] > 0 for r in rows), "down": sum(r["pct"] < 0 for r in rows),
                     "median_pct": round(statistics.median(r["pct"] for r in rows), 2) if rows else None,
                     "leaders": leaders, "laggards": laggards},
        "events_today": busiest,
        "market_state": market_state(),
        "screener": scr,
        "risk": risk_context([it["symbol"] for it in ((_feed("screener/latest.json", {}) or {}).get("items") or [])[:RISK_TOP]]),
        "methodology": methodology_for([r["symbol"] for r in [*leaders, *laggards, *busiest, *scr["top"]]]),
    }


# ── 排版 ──────────────────────────────────────────────────────────────

def _pct(value, digits: int = 2) -> str:
    return "—" if value is None else f"{value:+.{digits}f}%"


def _quotes_line(label: str, block: dict) -> str | None:
    if not block:
        return None
    parts = [f"{v.get('name') or code} {v.get('price')}({'今日休市,' + v['session'][5:] + ' ' if v.get('closed') else ''}{_pct(v.get('pct'))})"
             for code, v in block.items()]
    return f"- {label}:" + "、".join(parts)


def _last_close_line(block: dict) -> str | None:
    if not block:
        return None
    sessions = sorted({v["session"] for v in block.values() if v.get("session")})
    parts = [f"{v['name']} {v['close']:.2f}({_pct(v.get('change_pct'))})" for v in block.values()]
    return f"- 美股上一交易日({'、'.join(sessions) or '日期不详'}):" + "、".join(parts)


def _state_line(state: dict) -> str | None:
    if not state:
        return None
    parts = [f"regime={state.get('regime', '—')}"]
    if "spy_above_200dma" in state:
        parts.append(f"SPY 在 200 日均线{'上' if state['spy_above_200dma'] else '下'}方")
    if "breadth_above_50dma_pct" in state:
        parts.append(f"{state['sample']} 只大盘股中 {state['breadth_above_50dma_pct']}% 在 50 日均线上方")
    parts.append(f"拥挤告警{'已触发' if state.get('crowding_alert') else '未触发'}")
    return f"- 市场状态(截至 {state.get('asof_data', '—')} 收盘):" + ",".join(parts) + "。"


def _reading_day(rows: list[dict], methodology: dict) -> str | None:
    """表里这些标的的立场与方法论读数,多数截至哪个交易日。"""
    days = Counter(methodology[r["symbol"]]["session"] for r in rows if r["symbol"] in methodology)
    return days.most_common(1)[0][0] if days else None


def _reading_note(day: str | None) -> list[str]:
    return [f"立场与方法论读数截至 {day[5:]} 收盘。", ""] if day else []


def _method_cells(sym: str, methodology: dict, day: str | None) -> str:
    """读数不是 day 那天的(停牌、当地休市),在立场后面写上日期。"""
    m = methodology.get(sym) or {}
    cells = [str(m.get(k) or "—") for k in ("stance", "td9", "week52", "supertrend")]
    if m and m["session"] != day:
        cells[0] += f"({m['session'][5:]} 收盘)"
    return " | ".join(cells)


def _movers_table(rows: list[dict], methodology: dict) -> list[str]:
    day = _reading_day(rows, methodology)
    out = [*_reading_note(day), "| 标的 | 涨跌 | 立场 | TD9 | 52 周位置 | SuperTrend |", "|---|---|---|---|---|---|"]
    for r in rows:
        out.append(f"| {r['symbol']} | {_pct(r.get('pct'))} | {_method_cells(r['symbol'], methodology, day)} |")
    return out


def _perp_lines(facts: dict, methodology: dict) -> list[str]:
    gaps, others, out = facts["overnight_gaps"], facts["perps_24h"], []
    if at := facts.get("perps_marked_at"):
        out.append(f"- 永续价格停在 {at[:16].replace('T', ' ')} UTC,不是现在的价格。")
    if gaps:
        day = _reading_day(gaps, methodology)
        out += ["相对正股上一收盘的隔夜跳空(≥ 3%):", "", *_reading_note(day), f"| 标的 | 较 {gaps[0]['prev_session'][5:]} 收盘 | 资金费年化 | 立场 | TD9 | 52 周位置 | SuperTrend |", "|---|---|---|---|---|---|---|"]
        out += [f"| {g['symbol']} | {_pct(g['gap_pct'])} | {_pct(g['funding_apr_pct'], 1)} | {_method_cells(g['symbol'], methodology, day)} |" for g in gaps]
    if others:
        out += [*([""] if out else []), "没有美股正股可比的,过去 24 小时涨跌(≥ 4%):", "", "| 永续 | 24 小时 | 资金费年化 |", "|---|---|---|"]
        out += [f"| {o['symbol']} | {_pct(o['change_24h_pct'])} | {_pct(o['funding_apr_pct'], 1)} |" for o in others]
    return ["## 夜盘永续(Hyperliquid)", *out, ""] if out else []


def _chan_line(active: dict) -> str | None:
    if not active["date"]:
        return None
    counts = "、".join(f"{zh} {active['counts'][k]}" for k, zh in KIND_ZH.items() if active["counts"].get(k)) or "没有"
    mine = "、".join(f"{a['symbol'].split(':')[1]} {KIND_ZH[a['kind']]}({a['signal_date'][5:]})" for a in active["signals"]) or "没有"
    return f"- 缠论近 {active['window']} 根日线内的买卖点(截至 {active['date']} 收盘,{active['universe']} 只):{counts}。其中自选池与清单里最近的:{mine}。"


def _screener_lines(scr: dict) -> list[str]:
    if not scr.get("count"):
        return ["- 没有读到看多清单。"]
    top = "、".join(f"{it['symbol'].split(':')[1]}({it['score']}{',今天 ' + _pct(it['today_pct']) if it.get('today_pct') is not None else ''})" for it in scr["top"])
    return [f"- 看多清单({scr['date']}):{scr['count']} 只,阈值 {scr['threshold']}。分数靠前:{top}。"]


def render(kind: str, facts: dict, brief: dict | None, model: str | None) -> str:
    date = facts["date"]
    lines = [f"# {TITLES[kind]} {date}", ""]
    source = (f"解读由模型 {model} 根据下方数据撰写。其中的小数、三位以上的整数与涨跌方向自动核对过,都能在数据里找到;小整数和数字对应的标的没有核对。" if brief
              else "本次没有模型解读,以下为代码整理的数据。")
    lines += [f"> 由 `stock_core/jobs/market_brief.py` 生成。{source}信息整理,非投资建议。", ""]
    if brief:
        lines += [f"## 解读:{brief['headline']}", ""]
        for p in brief["paragraphs"]:
            lines += [p, ""]
        if brief["watch"]:
            lines += ["留意:", *[f"- {w}" for w in brief["watch"]], ""]
    m = facts.get("methodology") or {}
    if kind == "premarket":
        ovn = facts["overnight"]
        lines.append("## 隔夜与盘前")
        if not ovn["is_today"]:
            lines.append(f"- 盘前要素包不是今天的(日期 {ovn['pack_date'] or '缺失'}),以下行情可能已过时。")
        lines += [x for x in (_quotes_line("美股期货", ovn["futures"]), _quotes_line("亚洲", ovn["asia"]),
                              _quotes_line("欧洲", ovn["europe"])) if x]
        if ovn["crypto_24h"]:
            lines.append("- 加密(24 小时涨跌):" + "、".join(f"{k} {v['price']}({_pct(v['pct'])})" for k, v in ovn["crypto_24h"].items()))
        lines += [x for x in (_last_close_line(facts["last_close"]), _state_line(facts["market_state"])) if x]
        fng = facts["crypto_fear_greed"]
        if fng.get("value") is not None:
            lines.append(f"- 加密恐惧贪婪指数({fng.get('date') or '—'}):{fng['value']}({fng.get('label') or '—'})。")
        lines.append("")
        lines += _perp_lines(facts, m)
        lines.append("## 上一时段池内异动(涨跌 ≥ 3%)")
        if facts["yesterday_movers"]:
            lines += _movers_table(facts["yesterday_movers"], m)
        else:
            lines.append("- 池内没有标的达到 3%。" if facts["movers_source"].get("quoted") else "- 没有取到盘中快照。")
        lines.append("")
        lines += ["## 看多清单与相对强度", *_screener_lines(facts["screener"])]
        rs = facts["relative_strength"]
        if rs["strongest"]:
            lines.append(f"- 自选池美股 RS 最高({rs['date']} 收盘,{rs['pool']} 只中 {rs['covered']} 只有 RS):" + "、".join(f"{r['symbol'].split(':')[1]}({r['rs']})" for r in rs["strongest"]) + "。")
        if rs["weakest"]:
            lines.append("- 自选池美股 RS 最低:" + "、".join(f"{r['symbol'].split(':')[1]}({r['rs']})" for r in rs["weakest"]) + "。")
        if line := _chan_line(facts["chan_active"]):
            lines.append(line)
    else:
        intra = facts["intraday"]
        lines.append("## 盘中结构")
        if facts["early_close"]:
            lines.append("- 今天美股提前到美东 13:00 收盘,以下已是全天的结果。")
        if not intra["quoted"]:
            lines.append("- 没有取到今天的美股盘中报价。")
        else:
            stale = f"(已是 {intra['age_minutes']} 分钟前的数据)" if intra["stale"] and intra["age_minutes"] is not None else ""
            lines.append(f"- 快照时间 {intra['at'][:16].replace('T', ' ')} UTC{stale}:自选池美股 {intra['quoted']}/{intra['pool']} 只有今天的报价,"
                         f"上涨 {intra['up']}、下跌 {intra['down']},涨跌幅中位数 {_pct(intra['median_pct'])}。")
        lines.append("")
        if intra["leaders"]:
            lines += ["### 领涨", *_movers_table(intra["leaders"], m), "", "### 领跌", *_movers_table(intra["laggards"], m), ""]
        if facts["events_today"]:
            lines += ["## 当日盘中事件最多的标的", "| 标的 | 涨跌 | 5 分钟异动 | 刷新高点 | 刷新低点 |", "|---|---|---|---|---|"]
            lines += [f"| {e['symbol']} | {_pct(e['pct'])} | {e['moves']} | {e['highs']} | {e['lows']} |" for e in facts["events_today"]]
            lines.append("")
        lines += ["## 看多清单与风险面", *_screener_lines(facts["screener"])]
        risk = facts["risk"]
        if risk:
            market = facts["market_state"]
            versus = f";同口径下 {market['sample']} 只大盘股是 {market['crowding_proxy']:.3f}" if market.get("crowding_proxy") is not None else ""
            lines.append(f"- 清单前 {risk['picks']} 只截至 {risk['asof']} 收盘、最近 {risk['returns']} 个交易日的两两日收益相关均值(拥挤代理)为 {risk['crowding_proxy']:.3f}{versus}。")
            lines.append(f"- {risk['asof'][5:]} 当天对 SPY 的残差偏离最大({risk['returns']} 日 z 分数):"
                         + "、".join(f"{r['symbol'].split(':')[1]}({r['residual_z']:+.2f})" for r in risk["residual_outliers"]) + "。")
        lines += [x for x in (_state_line(facts["market_state"]),) if x]
    return "\n".join(lines).rstrip() + "\n"


def main(argv: list[str] | None = None, now: datetime | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--kind", choices=sorted(TITLES), required=True)
    ap.add_argument("--no-model", action="store_true", help="即使配置了模型凭据也只发布数据部分")
    args = ap.parse_args(argv)

    now = now or datetime.now(timezone.utc)
    today = nyse.today(now)
    if not nyse.is_session(today):
        print(f"[brief] {today} 美股休市,不生成{TITLES[args.kind]}")
        return 0
    facts = premarket_facts(today) if args.kind == "premarket" else close_facts(today, now)
    brief, model = None, None
    if not args.no_model and model_client.configured():
        client = model_client.ModelClient()
        try:
            brief, model = briefs.model_brief(args.kind, facts, client), client.model
        except model_client.ModelError as e:
            print(f"[brief] 模型解读不可用,只发布数据部分: {e}")
        print(f"[brief] 模型用量: {json.dumps(client.usage.summary(client.model), ensure_ascii=False)}")
    else:
        print("[brief] 未配置模型凭据或已关闭,只发布数据部分")
    rel = os.path.join("screener", f"analysis-{args.kind}-{today}.md")
    out = os.path.join(fl.FEED, rel)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        fh.write(render(args.kind, facts, brief, model))
    fl.record_publication_path(out)
    print(f"[brief] 写入 feed/{rel}({'含模型解读' if brief else '仅数据'})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
