#!/usr/bin/env python3
"""盘前与收盘前简报 → feed/screener/analysis-<premarket|close>-<日期>.md。

事实部分由代码整理,总是发布:
  盘前    隔夜期货与亚欧指数、加密、夜盘永续与上一时段异动、看多清单、相对强度、缠论进行中信号
  收盘前  盘中涨跌家数与领涨领跌、当日盘中事件、看多清单内的拥挤与广度、对大盘的残差偏离
两份都附上 market-state 任务算出的市场状态,以及涉及个股最近一份解读里的方法论字段(TD9、52 周位置、SuperTrend)。
配置了模型凭据时,再由模型根据同一份事实写一段解读放在最前面(stock_core/model/briefs.py);
模型不可用或输出没通过校验时,只发布事实部分。

用法(工作流里先 `python -m stock_core.feed.publish checkout`):
  python -m stock_core.jobs.market_brief --kind premarket
  python -m stock_core.jobs.market_brief --kind close --no-model
"""
from __future__ import annotations

import argparse
import json
import os
import statistics
import time
import urllib.request
from datetime import datetime, timezone

from stock_core.feed import lib as fl
from stock_core.model import briefs
from stock_core.model import client as model_client

from . import stock_notes as sn
from .market_snapshot import INDICES

TITLES = briefs.KINDS
US_INDICES = ("^GSPC", "^IXIC", "^DJI")
STATE_FIELDS = ("asof_data", "regime", "spy_above_200dma", "breadth_pct_above_50dma", "crowding_proxy", "crowding_alert")
LIVE_BASE = "https://raw.githubusercontent.com/{repo}/live/feed/intraday/{name}"
STALE_SNAPSHOT_MIN = 30      # 盘中快照超过这么多分钟就在简报里标明
RISK_TOP = 30                # 风险面指标取看多清单前这么多只
UA = {"User-Agent": "Mozilla/5.0 (compatible; stock-dashboard-brief/1.0)"}


def _feed(rel: str, default=None):
    return fl.load_json(os.path.join(fl.FEED, rel), default)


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
    """这些标的最近一份个股解读里的方法论字段与立场;没有解读的标的不返回。"""
    out = {}
    for sym in dict.fromkeys(symbols):
        note = fl.load_json(os.path.join(fl.REPO_ROOT, sn.note_relpath(sym)), None)
        if not isinstance(note, dict):
            continue
        fields = {k: v for k, v in (note.get("methodology") or {}).items() if v not in (None, "") and k != "data"}
        if fields:
            out[sym] = {"note_date": note.get("date"), "stance": note.get("stance"), **fields}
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
    """自选池里相对强度最高与最低的几只(RS 为 1–99 的百分位)。"""
    table = (_feed("signals/rs-ranks.json", {}) or {})
    ranks = table.get("ranks") or {}
    rows = [{"symbol": s, "rs": ranks[s.split(":", 1)[1]]["rs"]} for s in symbols
            if s.startswith("US:") and (ranks.get(s.split(":", 1)[1]) or {}).get("rs") is not None]
    rows.sort(key=lambda r: -r["rs"])
    return {"date": table.get("date"), "strongest": rows[:limit], "weakest": rows[-limit:][::-1] if len(rows) > limit else []}


def market_state() -> dict:
    """market-state 任务算出的市场状态;asof_data 是数据截至的交易日。"""
    state = _feed("market/state.json", {}) or {}
    return {k: state[k] for k in STATE_FIELDS if state.get(k) is not None}


def with_closed(block: dict | None, date: str | None) -> dict:
    """给每个报价标出 closed:所属交易日早于要素包日期,说明该市场当天休市。"""
    return {code: {**v, "closed": bool(date and v.get("session") and v["session"] < date)} for code, v in (block or {}).items()}


def premarket_facts(today: str) -> dict:
    ovn = _feed("intraday/overnight.json", {}) or {}
    history = _feed("market/history.json", []) or []
    watch = (_feed("watchlist.json", {}) or {}).get("symbols") or []
    chan = (_feed("signals/chan-stats.json", {}) or {})
    movers = (ovn.get("yesterday_movers") or [])[:12]
    perps = (ovn.get("perp_movers") or [])[:10]
    last = history[-1] if history else {}
    named = [m["symbol"] for m in movers] + [f"US:{p['symbol']}" for p in perps if p.get("symbol")]
    return {
        "date": today,
        "overnight": {"pack_date": ovn.get("date"), "generated_at": ovn.get("generated_at"),
                      "is_today": ovn.get("date") == today, "crypto": ovn.get("crypto") or {},
                      **{k: with_closed(ovn.get(k), ovn.get("date")) for k in ("futures", "asia", "europe")}},
        "perp_movers": perps,
        "yesterday_movers": movers,
        "movers_source": ovn.get("movers_source") or {},
        "last_close": {code: {"name": INDICES[code], **v} for code, v in (last.get("indices") or {}).items()
                       if code in US_INDICES and v.get("close") is not None},
        "crypto_fear_greed": {**(last.get("fng") or {}), "date": last.get("date")},
        "market_state": market_state(),
        "screener": screener_summary(),
        "relative_strength": rs_leaders(watch),
        "chan_active": {"generated_at": chan.get("generated_at"), "signals": (chan.get("active") or [])[:10]},
        "methodology": methodology_for(named),
    }


def risk_context(symbols: list[str]) -> dict:
    """看多清单前若干只的同质化与偏离(公开日线的近似,不是完整的风险模型)。

    crowding_proxy 前 15 只两两日收益相关的均值(6 个月);
    breadth_above_50dma 收盘价在 50 日均线上方的比例;
    residual_outliers 对 SPY 日收益做一元回归后,残差 60 日 z 分数绝对值最大的几只。
    """
    closes, rets = {}, {}
    for sym in [*symbols, "SPY"]:
        try:
            closes[sym], _ = sn._closes(sym, "6mo")
            rets[sym] = sn._returns(closes[sym])
        except Exception as e:  # noqa: BLE001
            print(f"[brief] {sym} 日线取不到: {e}")
        time.sleep(0.05)
    have = [s for s in symbols if s in closes]
    if not have or "SPY" not in rets:
        return {}
    pairs = [c for i, a in enumerate(have[:15]) for b in have[i + 1:15]
             if (c := sn._corr(rets[a], rets[b])) is not None]
    above = [s for s in have if (ma := sn._sma(closes[s], 50)) and closes[s][-1] > ma]
    outliers = []
    for sym in have:
        residuals = sn._linreg_residuals(rets[sym], rets["SPY"])
        z = sn._zscore(residuals, 60) if residuals else None
        if z is not None:
            outliers.append({"symbol": f"US:{sym}", "residual_z": round(z, 2)})
    outliers.sort(key=lambda r: -abs(r["residual_z"]))
    return {
        "universe": len(have),
        "crowding_proxy": round(statistics.mean(pairs), 3) if pairs else None,
        "breadth_above_50dma_pct": round(len(above) / len(have) * 100, 1),
        "residual_outliers": outliers[:5],
    }


def close_facts(today: str, now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    live = _live("latest.json") or _feed("intraday/latest.json", {}) or {}
    heat = _live("event-heat.json") or {}
    snapshot = live.get("snapshot") or {}
    rows = sorted(((s, v["pct"], v.get("price")) for s, v in snapshot.items() if v.get("pct") is not None),
                  key=lambda r: -r[1])
    try:
        age_min = round((now - datetime.fromisoformat(live.get("at", ""))).total_seconds() / 60)
    except (TypeError, ValueError):
        age_min = None
    todays_events = (heat.get("days") or {}).get(today) or {}
    busiest = sorted(({"symbol": s, **c, "total": sum(c.values())} for s, c in todays_events.items()),
                     key=lambda r: (-r["total"], r["symbol"]))[:8]
    def pick(row):
        return {"symbol": row[0], "pct": row[1], "price": row[2]}
    leaders, laggards = [pick(r) for r in rows[:8]], [pick(r) for r in rows[-8:][::-1]]
    return {
        "date": today,
        "intraday": {"at": live.get("at"), "age_minutes": age_min,
                     "stale": age_min is None or age_min > STALE_SNAPSHOT_MIN,
                     "quoted": live.get("quoted"), "pool_size": live.get("pool_size"),
                     "summary": {k: (live.get("summary") or {}).get(k) for k in ("up", "down", "median_pct")},
                     "leaders": leaders, "laggards": laggards},
        "events_today": busiest,
        "market_state": market_state(),
        "screener": screener_summary(),
        "risk": risk_context([it["symbol"] for it in ((_feed("screener/latest.json", {}) or {}).get("items") or [])[:RISK_TOP]]),
        "methodology": methodology_for([r["symbol"] for r in leaders + laggards] + [r["symbol"] for r in busiest]),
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
    if "breadth_pct_above_50dma" in state:
        parts.append(f"{state['breadth_pct_above_50dma'] * 100:.1f}% 的股票在 50 日均线上方")
    parts.append(f"拥挤告警{'已触发' if state.get('crowding_alert') else '未触发'}")
    return f"- 市场状态(截至 {state.get('asof_data', '—')} 收盘):" + ",".join(parts) + "。"


def _method_cells(sym: str, methodology: dict) -> str:
    m = methodology.get(sym) or {}
    return " | ".join(str(m.get(k) or "—") for k in ("stance", "td9", "week52", "supertrend"))


def _movers_table(rows: list[dict], methodology: dict, value_key: str = "pct") -> list[str]:
    out = ["| 标的 | 涨跌 | 立场 | TD9 | 52 周位置 | SuperTrend |", "|---|---|---|---|---|---|"]
    for r in rows:
        out.append(f"| {r['symbol']} | {_pct(r.get(value_key))} | {_method_cells(r['symbol'], methodology)} |")
    return out


def _screener_lines(scr: dict) -> list[str]:
    if not scr.get("count"):
        return ["- 没有读到看多清单。"]
    top = "、".join(f"{it['symbol'].split(':')[1]}({it['score']})" for it in scr["top"])
    return [f"- 看多清单({scr['date']}):{scr['count']} 只,阈值 {scr['threshold']}。分数靠前:{top}。"]


def render(kind: str, facts: dict, brief: dict | None, model: str | None) -> str:
    date = facts["date"]
    lines = [f"# {TITLES[kind]} {date}", ""]
    source = (f"解读由模型 {model} 根据下方数据撰写,数字已与数据逐个核对。" if brief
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
        if ovn["crypto"]:
            lines.append("- 加密:" + "、".join(f"{k.replace('USDT', '')} {v.get('price')}({_pct(v.get('pct'))})" for k, v in ovn["crypto"].items()))
        lines += [x for x in (_last_close_line(facts["last_close"]), _state_line(facts["market_state"])) if x]
        fng = facts["crypto_fear_greed"]
        if fng.get("value") is not None:
            lines.append(f"- 加密恐惧贪婪指数({fng.get('date') or '—'}):{fng['value']}({fng.get('label') or '—'})。")
        lines.append("")
        if facts["perp_movers"]:
            lines += ["## 夜盘永续异动(Hyperliquid,24 小时涨跌 ≥ 4%)", "| 标的 | 24 小时 | 资金费年化 | 立场 | TD9 | 52 周位置 | SuperTrend |", "|---|---|---|---|---|---|---|"]
            for p in facts["perp_movers"]:
                funding = "—" if p.get("funding_apr") is None else f"{p['funding_apr']:.2f}"
                lines.append(f"| {p['symbol']} | {_pct(p.get('chg24h'))} | {funding} | {_method_cells('US:' + str(p['symbol']), m)} |")
            lines.append("")
        lines.append("## 上一时段池内异动(涨跌 ≥ 3%)")
        if facts["yesterday_movers"]:
            lines += _movers_table(facts["yesterday_movers"], m)
        else:
            lines.append("- 池内没有标的达到 3%。" if facts["movers_source"].get("quoted") else "- 没有取到盘中快照。")
        lines.append("")
        lines += ["## 看多清单与相对强度", *_screener_lines(facts["screener"])]
        rs = facts["relative_strength"]
        if rs["strongest"]:
            lines.append(f"- 自选池 RS 最高({rs['date']}):" + "、".join(f"{r['symbol'].split(':')[1]}({r['rs']})" for r in rs["strongest"]) + "。")
        if rs["weakest"]:
            lines.append("- 自选池 RS 最低:" + "、".join(f"{r['symbol'].split(':')[1]}({r['rs']})" for r in rs["weakest"]) + "。")
        active = facts["chan_active"]["signals"]
        if active:
            lines.append("- 缠论近 3 根内出现的买卖点:" + "、".join(f"{a['symbol']} {a['kind']}" for a in active) + "。")
    else:
        intra = facts["intraday"]
        lines.append("## 盘中结构")
        if not intra["at"]:
            lines.append("- 没有取到盘中快照。")
        else:
            stale = f"(已是 {intra['age_minutes']} 分钟前的数据)" if intra["stale"] and intra["age_minutes"] is not None else ""
            s = intra["summary"]
            lines.append(f"- 快照时间 {intra['at']}{stale}:池内 {intra['quoted']}/{intra['pool_size']} 只有报价,"
                         f"上涨 {s.get('up')}、下跌 {s.get('down')},涨跌幅中位数 {_pct(s.get('median_pct'))}。")
        lines.append("")
        if intra["leaders"]:
            lines += ["### 领涨", *_movers_table(intra["leaders"], m), "", "### 领跌", *_movers_table(intra["laggards"], m), ""]
        if facts["events_today"]:
            lines += ["## 当日盘中事件最多的标的", "| 标的 | 异动 | 新高 | 新低 |", "|---|---|---|---|"]
            lines += [f"| {e['symbol']} | {e['moves']} | {e['highs']} | {e['lows']} |" for e in facts["events_today"]]
            lines.append("")
        lines += ["## 看多清单与风险面", *_screener_lines(facts["screener"])]
        risk = facts["risk"]
        if risk:
            crowd = "—" if risk["crowding_proxy"] is None else f"{risk['crowding_proxy']:.3f}"
            lines.append(f"- 清单前 {risk['universe']} 只:两两日收益相关均值(拥挤代理){crowd},"
                         f"{risk['breadth_above_50dma_pct']}% 在 50 日均线上方。")
            if risk["residual_outliers"]:
                lines.append("- 对 SPY 的残差偏离最大(60 日 z 分数):"
                             + "、".join(f"{r['symbol'].split(':')[1]}({r['residual_z']:+.2f})" for r in risk["residual_outliers"]) + "。")
        lines += [x for x in (_state_line(facts["market_state"]),) if x]
    return "\n".join(lines).rstrip() + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--kind", choices=sorted(TITLES), required=True)
    ap.add_argument("--no-model", action="store_true", help="即使配置了模型凭据也只发布数据部分")
    args = ap.parse_args()

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    facts = premarket_facts(today) if args.kind == "premarket" else close_facts(today)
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
