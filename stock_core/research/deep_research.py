#!/usr/bin/env python3
"""深度研究简报:用仓库自己产出的数据,对引擎、持仓簿、因子工厂与看板做一轮交叉核对。

每个问题由一个函数回答,只读 feed/ 里的文件,不访问网络、不调用模型。回答分三种:
  confirmed  数据足够,计算结果成立(只说明对已记录数据的计算可复现,不说明分析正确)
  refuted    有结论,但被反驳器驳回:样本太少,或依据的数据太旧
  open       缺少所需的数据,记下缺什么
每条结论都带证据:文件、字段、取值、数据日期。被驳回的结论连同原因一起保留。

输出 feed/research/latest.json(结构见 feed/schema/research-brief.schema.json)。
用法(工作流里先 `python -m stock_core.feed.publish checkout`):
  python -m stock_core.research.deep_research
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import statistics
from datetime import datetime, timezone

from stock_core.feed import lib as fl

OUT_REL = os.path.join("research", "latest.json")
STALE_DAYS = 7          # 依据的数据超过这么多天,结论按「数据太旧」驳回
MIN_SAMPLE = 10         # 统计类结论的样本少于这个数,按「样本不足」驳回(核对类结论不设样本量)
FRESH_DAYS = 4          # 面板超过这么多天算旧(留出周末)
ROUTINE_WINDOW = 40     # 引擎类问题取最近这么多份例行报告


# ── 读数据 ──────────────────────────────────────────────────────────────

def _feed(rel: str, default=None):
    return fl.load_json(os.path.join(fl.FEED, rel), default)


def routine_reports(limit: int = ROUTINE_WINDOW) -> list[dict]:
    """最近的例行报告(按文件名即时间排序),只保留带 engine 的。"""
    paths = sorted(glob.glob(os.path.join(fl.FEED, "reports", "routine-*.json")))[-limit:]
    out = []
    for path in paths:
        doc = fl.load_json(path, None)
        if isinstance(doc, dict) and isinstance(doc.get("engine"), dict):
            doc["_path"] = os.path.relpath(path, fl.FEED)
            out.append(doc)
    return out


def ev(artifact: str, field: str, value, asof: str | None = None) -> dict:
    return {"artifact": artifact, "field": field, "value": value, "asof": asof}


def _spearman(xs: list[float], ys: list[float]) -> float | None:
    def ranks(vals):
        order = sorted(range(len(vals)), key=lambda i: vals[i])
        r = [0.0] * len(vals)
        i = 0
        while i < len(order):
            j = i
            while j + 1 < len(order) and vals[order[j + 1]] == vals[order[i]]:
                j += 1
            for k in range(i, j + 1):
                r[order[k]] = (i + j) / 2 + 1
            i = j + 1
        return r
    if len(xs) < 3:
        return None
    rx, ry = ranks(xs), ranks(ys)
    try:
        return statistics.correlation(rx, ry)
    except statistics.StatisticsError:
        return None


# ── 问题 ────────────────────────────────────────────────────────────────
# 每个函数返回 {claim, evidence, sample?} 或 {open: 缺什么}。

def q_book_identity() -> dict:
    """持仓簿自报的毛杠杆、净敞口、多空只数,能否由逐仓权重复算出来。"""
    book = _feed("signals/latest.json")
    if not book or not book.get("positions"):
        return {"open": "signals/latest.json 缺失或没有持仓"}
    pos = book["positions"]
    gross = sum(abs(p["weight"]) for p in pos)
    net = sum(p["weight"] for p in pos)
    longs = sum(1 for p in pos if p["side"] == "LONG")
    diff = max(abs(gross - book["gross_leverage"]), abs(net - book["net_exposure"]))
    ok = diff <= 0.001 and longs == book["n_long"] and len(pos) - longs == book["n_short"]
    claim = (f"逐仓复算:毛杠杆 {gross:.4f}(自报 {book['gross_leverage']})、净敞口 {net:.4f}(自报 {book['net_exposure']}),"
             f"多/空 {longs}/{len(pos) - longs}(自报 {book['n_long']}/{book['n_short']})。"
             + ("自报与复算一致。" if ok else f"自报与复算不一致,最大偏差 {diff:.4f}。"))
    return {"claim": claim, "alert": not ok,
            "evidence": [ev("signals/latest.json", "positions[].weight", f"{len(pos)} 条", book.get("asof")),
                         ev("signals/latest.json", "gross_leverage", book["gross_leverage"], book.get("asof"))]}


def q_book_vs_breaker() -> dict:
    """来源报告里被协整断裂熔断的标的,是否还留在持仓簿里。"""
    book = _feed("signals/latest.json")
    if not book or not book.get("source_report"):
        return {"open": "signals/latest.json 缺失或没有 source_report"}
    rel = book["source_report"] if book["source_report"].startswith("reports/") else f"reports/{book['source_report']}"
    report = _feed(rel if rel.endswith(".json") else rel + ".json")
    if not report:
        return {"open": f"来源报告 {rel} 不在 feed 里"}
    breaker = next((a for a in report.get("alerts") or [] if a.get("code") == "cointegration_breaker"), None)
    if not breaker:
        return {"open": "来源报告没有 cointegration_breaker 告警"}
    disclosed = breaker.get("still_held")
    named = set(breaker.get("all_tickers") or breaker.get("tickers") or [])
    held = {p["ticker"]: abs(p["weight"]) for p in book.get("positions") or [] if p["ticker"] in named}
    claim = f"来源报告列出 {len(named)} 只被熔断的标的;" + (
        f"其中 {len(held)} 只的存量仍在持仓簿里 {sorted(held)},合计毛权重 {sum(held.values()):.4f}。"
        "熔断只把目标仓位置零,存量按交易速率逐日退出,不会当天清零。" if held else "这些标的都不在持仓簿里。")
    if disclosed is None:
        # 旧报告的文案写「已自动排除」,数组也只列前 10 只:簿里还有就提示
        claim += "这份报告没有披露仍在簿里的标的,告警文案与簿不一致。" if held else ""
        alert = bool(held)
    else:
        alert = set(disclosed) != set(held)
        claim += ("与报告披露的一致。" if not alert else
                  f"报告披露的是 {sorted(disclosed)},与簿不一致。")
    return {"claim": claim, "alert": alert,
            "evidence": [ev(rel, "alerts[code=cointegration_breaker].all_tickers", sorted(named), report.get("asof_data")),
                         ev("signals/latest.json", "positions[].ticker", sorted(held), book.get("asof"))]}


def q_book_mean_reversion() -> dict:
    """残差套利的前提是均值回归;簿里 hurst ≥ 0.5(按自身指标不回归)的仓位占多少权重。"""
    book = _feed("signals/latest.json")
    pos = [p for p in (book or {}).get("positions") or [] if p.get("hurst") is not None]
    if not pos:
        return {"open": "持仓簿没有 hurst 字段"}
    trending = [p for p in pos if p["hurst"] >= 0.5]
    gross = sum(abs(p["weight"]) for p in pos)
    share = sum(abs(p["weight"]) for p in trending) / gross if gross else 0
    halflives = [p["halflife_days"] for p in pos if p.get("halflife_days") is not None]
    claim = (f"{len(pos)} 个带 hurst 的仓位里 {len(trending)} 个 hurst ≥ 0.5,占毛杠杆 {share:.0%}。"
             + (f"半衰期中位数 {statistics.median(halflives):.1f} 天,即这本簿的自然持有期。" if halflives else ""))
    return {"claim": claim, "sample": len(pos), "alert": share >= 0.3,
            "evidence": [ev("signals/latest.json", "positions[].hurst", f"{len(trending)}/{len(pos)} ≥ 0.5", book.get("asof"))]}


def q_cost_vs_signal() -> dict:
    """引擎的问题是没有信号,还是信号扛不住成本:毛 Sharpe 为正而净 Sharpe ≤ 0 的报告有多少。"""
    reps = [r for r in routine_reports() if (r["engine"].get("gross") or {}).get("sharpe") is not None]
    if not reps:
        return {"open": "最近的例行报告没有 gross / net 两种口径"}
    eaten = [r for r in reps if r["engine"]["gross"]["sharpe"] > 0 and r["engine"]["net"]["sharpe"] <= 0]
    last = reps[-1]["engine"]
    turnover = [r["engine"].get("turnover", {}).get("ann_2way") for r in reps]
    costs = [r["engine"].get("cost_drag_ann") for r in reps]
    pairs = [(t, c) for t, c in zip(turnover, costs) if t is not None and c is not None]
    rho = _spearman([p[0] for p in pairs], [p[1] for p in pairs]) if pairs else None
    claim = (f"最近 {len(reps)} 份例行报告里 {len(eaten)} 份毛 Sharpe 为正而净 Sharpe ≤ 0。"
             f"最新一份:毛 {last['gross']['sharpe']:.3f}、净 {last['net']['sharpe']:.3f}、年化成本 {last.get('cost_drag_ann', 0):.4f}。"
             + (f"换手与成本的秩相关 {rho:+.2f}(n={len(pairs)}),是相关不是因果。" if rho is not None else ""))
    return {"claim": claim, "sample": len(reps), "asof": reps[-1].get("asof_data"), "alert": len(eaten) == len(reps),
            "evidence": [ev(reps[-1]["_path"], "engine.gross.sharpe / engine.net.sharpe",
                            [last["gross"]["sharpe"], last["net"]["sharpe"]], reps[-1].get("asof_data"))]}


def q_deflated_sharpe() -> dict:
    """按 deflated Sharpe 看,引擎的 Sharpe 能否和「零真实技巧」区分开;试验次数是否随搜索规模变化。"""
    reps = [r for r in routine_reports() if (r["engine"].get("deflated_sharpe") or {}).get("dsr") is not None]
    if not reps:
        return {"open": "例行报告没有 deflated_sharpe"}
    weak = [r for r in reps if r["engine"]["deflated_sharpe"]["dsr"] < 0.05]
    trials = sorted({r["engine"]["deflated_sharpe"].get("n_trials") for r in reps})
    last = reps[-1]["engine"]["deflated_sharpe"]
    claim = (f"最近 {len(reps)} 份报告里 {len(weak)} 份 dsr < 0.05(最新 {last['dsr']:.5f}),"
             "即这些期的 Sharpe 与「零真实技巧」不可区分。"
             + (f"最新一份扣成本后的年化 Sharpe 是 {last['sr_annual']:+.2f}。" if last.get("sr_annual") is not None else "")
             + f"n_trials 只出现过 {trials}:试验次数是固定值,不随实际搜索规模变化。")
    return {"claim": claim, "sample": len(reps), "asof": reps[-1].get("asof_data"), "alert": len(weak) > len(reps) / 2,
            "evidence": [ev(reps[-1]["_path"], "engine.deflated_sharpe.dsr", last["dsr"], reps[-1].get("asof_data")),
                         ev(reps[-1]["_path"], "engine.deflated_sharpe.n_trials", trials, reps[-1].get("asof_data"))]}


def q_holdout_gap() -> dict:
    """引擎在 holdout 段相对训练段的 Sharpe 差,以及这个差值近期是在扩大还是收窄。"""
    reps = [r for r in routine_reports() if r["engine"].get("holdout") and r["engine"].get("train")]
    if not reps:
        return {"open": "例行报告没有 train / holdout 分段"}
    gaps = [r["engine"]["holdout"]["sharpe"] - r["engine"]["train"]["sharpe"] for r in reps]
    slope = None
    if len(gaps) >= 3:
        xs = list(range(len(gaps)))
        mx, my = statistics.mean(xs), statistics.mean(gaps)
        slope = sum((x - mx) * (y - my) for x, y in zip(xs, gaps)) / sum((x - mx) ** 2 for x in xs)
    last = reps[-1]["engine"]
    claim = (f"最新一份 holdout − train 的 Sharpe 差为 {gaps[-1]:+.4f}"
             f"(train {last['train']['sharpe']:.4f} → holdout {last['holdout']['sharpe']:.4f},holdout 起点 {last['holdout'].get('start')})。"
             + (f"最近 {len(gaps)} 份的线性趋势 {slope:+.5f}/份。" if slope is not None else "")
             + "holdout 起点是事后指定的切点,不是预注册的真 holdout。")
    return {"claim": claim, "sample": len(reps), "asof": reps[-1].get("asof_data"),
            "evidence": [ev(reps[-1]["_path"], "engine.holdout.sharpe - engine.train.sharpe", round(gaps[-1], 6), reps[-1].get("asof_data"))]}


def q_factory_gates() -> dict:
    """因子候选账本里有没有过门控的候选,被放行的候选有没有对得上的 t 值证据。"""
    store = _feed("factory/candidates.json")
    cands = (store or {}).get("candidates") or []
    if not cands:
        return {"open": "factory/candidates.json 缺失或为空"}
    decisions = {d: sum(1 for c in cands if c.get("decision") == d) for d in ("accept", "shadow", "reject")}
    passed = sum(1 for c in cands if c.get("passed_gates"))
    ts = [abs(c["t_stat"]) for c in cands if c.get("t_stat") is not None]
    # 账本的门控是相依 FDR + |t|≥3 + 净成本;被放行却没有 t 值、或 |t| 不到 3 的候选才是证据对不上
    unsupported = [c.get("expr") for c in cands if c.get("decision") in ("accept", "shadow")
                   and (c.get("t_stat") is None or abs(c["t_stat"]) < 3)]
    no_breadth = sum(1 for c in cands if "广度门未实现" in (c.get("note") or ""))
    claim = (f"账本 {len(cands)} 条候选:accept {decisions['accept']}、shadow {decisions['shadow']}、reject {decisions['reject']},"
             f"passed_gates 为真 {passed} 条。"
             + (f"|t| 最大 {max(ts):.2f},门槛是相依 FDR 加 |t|≥3。" if ts else "")
             + (f"被放行但 t 值不足的有 {len(unsupported)} 条:{unsupported[:5]}。" if unsupported else "")
             + (f"{no_breadth} 条的备注写明广度门控尚未实现。" if no_breadth else ""))
    return {"claim": claim, "sample": len(cands), "asof": (store or {}).get("updated_at"), "alert": bool(unsupported),
            "evidence": [ev("factory/candidates.json", "candidates[].decision", decisions, (store or {}).get("updated_at")),
                         ev("factory/candidates.json", "candidates[].t_stat", f"{len(ts)}/{len(cands)} 有值", (store or {}).get("updated_at"))]}


def q_score_vs_rs() -> dict:
    """技术评分与相对强度是否同向:评分高的标的 RS 是否也高(RS 是 1–99 的百分位,越大越强)。"""
    scores = _feed("screener/scores.json")
    ranks = _feed("signals/rs-ranks.json")
    if not scores or not ranks:
        return {"open": "screener/scores.json 或 signals/rs-ranks.json 缺失"}
    pairs = [(v, ranks["ranks"][k]["rs"]) for k, v in (scores.get("scores") or {}).items()
             if (ranks.get("ranks") or {}).get(k, {}).get("rs") is not None]
    rho = _spearman([p[0] for p in pairs], [p[1] for p in pairs])
    if rho is None:
        return {"open": "评分与 RS 可配对的标的不足 3 只"}
    coverage = len(pairs) / max(1, len(scores.get("scores") or {}))
    claim = (f"{len(pairs)} 只可配对标的(覆盖评分表的 {coverage:.0%})上,Spearman(技术评分, RS)={rho:+.3f}。"
             + ("两者同向:评分高的标的相对强度也高。" if rho > 0.1 else
                "两者几乎无关:评分与相对强度衡量的是不同的东西。" if rho > -0.1 else
                "两者反向:评分高的标的相对强度反而弱,看板两栏并列时需要说明。"))
    if scores.get("date") != ranks.get("date"):
        claim += f"注意两份数据日期不同({scores.get('date')} 与 {ranks.get('date')})。"
    return {"claim": claim, "sample": len(pairs), "asof": scores.get("date"),
            "evidence": [ev("screener/scores.json", "scores", f"{len(scores.get('scores') or {})} 只", scores.get("date")),
                         ev("signals/rs-ranks.json", "ranks[].rs", f"{len(ranks.get('ranks') or {})} 只", ranks.get("date"))]}


def q_notes_coverage() -> dict:
    """自选池里的标的今天都有解读吗;由谁撰写;索引里还有多少已不在自选池的旧解读。"""
    idx = _feed("stock-notes/index.json")
    syms = (idx or {}).get("symbols") or []
    watch = set((_feed("watchlist.json", {}) or {}).get("symbols") or [])
    if not syms or not watch:
        return {"open": "stock-notes/index.json 或 watchlist.json 缺失或为空"}
    newest = max(s.get("date") or "" for s in syms)
    by_symbol = {s.get("symbol"): s for s in syms}
    covered = [sym for sym in watch if (by_symbol.get(sym) or {}).get("date") == newest]
    behind = sorted(sym for sym in watch if sym not in covered)
    orphans = [s for s in syms if s.get("symbol") not in watch]
    producers = {}
    for sym in covered:
        note = fl.load_json(os.path.join(fl.FEED, "stock-notes", sym.replace(":", "-") + ".json"), {})
        name = note.get("producer", "?") if isinstance(note, dict) else "?"
        producers[name] = producers.get(name, 0) + 1
    claim = (f"自选池 {len(watch)} 只里 {len(covered)} 只有最新日 {newest} 的解读({len(covered) / len(watch):.0%})"
             + (f",没跟上的:{behind[:10]}{'…' if len(behind) > 10 else ''}" if behind else "")
             + f"。最新解读的来源:{producers or '无法读取'}。"
             + (f"索引里另有 {len(orphans)} 份解读的标的已不在自选池,最早停在 {min(o.get('date') or '' for o in orphans)},"
                "个股页仍会显示这些旧解读。" if orphans else ""))
    return {"claim": claim, "asof": newest, "alert": len(covered) / len(watch) < 0.9,
            "evidence": [ev("watchlist.json", "symbols", f"{len(watch)} 只", None),
                         ev("stock-notes/index.json", "symbols[].date", f"{len(covered)} 只为 {newest}", idx.get("updated_at"))]}


def q_freshness() -> dict:
    """各数据面板实际有多旧(直接读文件的日期,不信自报),哪些超过了建议线。"""
    sources = fl._artifact_freshness()
    known = {k: v for k, v in sources.items() if v.get("age_days") is not None}
    if not known:
        return {"open": "读不到任何面板的日期"}
    stale = {k: v["age_days"] for k, v in known.items() if v["age_days"] > FRESH_DAYS}
    missing = sorted(k for k, v in sources.items() if not v.get("exists"))
    claim = (f"{len(known)} 个可判断日期的面板里 {len(stale)} 个超过 {FRESH_DAYS} 天(已留出周末):{stale or '无'}。"
             + (f"缺失:{missing}。" if missing else "")
             + "13F 按季度披露,不按这条线判断。")
    return {"claim": claim, "asof": fl.now_iso()[:10], "alert": any(k != "funds_13f" for k in stale),
            "evidence": [ev(f"(面板 {k})", "age_days", v["age_days"], v.get("asof")) for k, v in sorted(known.items())]}


QUESTIONS = [
    ("book-identity", "持仓簿的自报汇总能否由逐仓权重复算", q_book_identity),
    ("book-vs-breaker", "被熔断的标的是否还在持仓簿里", q_book_vs_breaker),
    ("book-mean-reversion", "持仓簿里有多少敞口按自身指标并不均值回归", q_book_mean_reversion),
    ("cost-vs-signal", "引擎是没有信号,还是信号扛不住成本", q_cost_vs_signal),
    ("deflated-sharpe", "引擎的 Sharpe 能否与零技巧区分", q_deflated_sharpe),
    ("holdout-gap", "holdout 相对训练段的表现差距", q_holdout_gap),
    ("factory-gates", "因子账本里有没有过门控的候选,证据可不可查", q_factory_gates),
    ("score-vs-rs", "技术评分与相对强度是否同向", q_score_vs_rs),
    ("notes-coverage", "个股解读覆盖到哪天,由谁撰写", q_notes_coverage),
    ("freshness", "各数据面板实际有多旧", q_freshness),
]


# ── 反驳与汇总 ──────────────────────────────────────────────────────────

def _age_days(asof: str | None, now: datetime) -> float | None:
    if not asof:
        return None
    try:
        t = datetime.fromisoformat(str(asof).replace("Z", "+00:00"))
    except ValueError:
        return None
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    return (now - t).total_seconds() / 86400


def refute(answer: dict, now: datetime) -> str | None:
    """返回驳回原因;没有理由驳回时返回 None。"""
    if not answer.get("evidence"):
        return "没有证据"
    if answer.get("sample") is not None and answer["sample"] < MIN_SAMPLE:
        return f"样本不足:n={answer['sample']} < {MIN_SAMPLE}"
    ages = [a for a in (_age_days(answer.get("asof"), now), *(_age_days(e.get("asof"), now) for e in answer["evidence"])) if a is not None]
    if ages and min(ages) > STALE_DAYS:
        return f"依据的数据已有 {min(ages):.1f} 天,超过 {STALE_DAYS} 天"
    return None


def run(now: datetime | None = None, questions=QUESTIONS) -> dict:
    now = now or datetime.now(timezone.utc)
    results = []
    for qid, question, fn in questions:
        try:
            answer = fn()
        except Exception as e:  # noqa: BLE001
            answer = {"open": f"计算出错:{type(e).__name__}: {e}"}
        row = {"id": qid, "question": question}
        if "open" in answer:
            row.update(status="open", missing=answer["open"])
        else:
            reason = refute(answer, now)
            row.update(status="refuted" if reason else "confirmed", claim=answer["claim"],
                       evidence=answer["evidence"], sample=answer.get("sample"),
                       alert=bool(answer.get("alert")) and not reason)
            if reason:
                row["refuted_by"] = reason
        results.append(row)
    counts = {s: sum(1 for r in results if r["status"] == s) for s in ("confirmed", "refuted", "open")}
    return {
        "schema_version": "1.0",
        "generated_at": now.isoformat(timespec="seconds"),
        "method": "deterministic",
        "counts": counts,
        "alerts": [r["id"] for r in results if r.get("alert")],
        "results": results,
        "note": "只读 feed 里已有的数据做核对,不访问网络、不调用模型。confirmed 只说明对已记录数据的计算可复现,"
                "不说明分析正确,也不构成投资建议。被驳回的结论连同原因一起保留。",
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--print", action="store_true", help="只打印,不写文件")
    args = ap.parse_args()
    doc = run()
    for r in doc["results"]:
        mark = {"confirmed": "✓", "refuted": "✗", "open": "?"}[r["status"]] + ("!" if r.get("alert") else " ")
        print(f"{mark} {r['id']:20s} {r.get('claim') or r.get('missing')}")
        if r.get("refuted_by"):
            print(f"  {'':20s} 驳回:{r['refuted_by']}")
    print(f"[research] {json.dumps(doc['counts'], ensure_ascii=False)} 需关注 {doc['alerts']}")
    if not args.print:
        fl.save_json(os.path.join(fl.FEED, OUT_REL), doc)
        print(f"[research] 写入 feed/{OUT_REL}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
