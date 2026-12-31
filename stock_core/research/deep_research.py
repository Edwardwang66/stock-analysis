#!/usr/bin/env python3
"""深度研究简报:用仓库自己产出的数据,对因子工厂、选股评分、个股解读与各数据面板做一轮交叉核对。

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
import json
import os
import statistics
from datetime import datetime, timezone

from stock_core.feed import lib as fl

OUT_REL = os.path.join("research", "latest.json")
STALE_DAYS = 7          # 依据的数据超过这么多天,结论按「数据太旧」驳回
MIN_SAMPLE = 10         # 统计类结论的样本少于这个数,按「样本不足」驳回(核对类结论不设样本量)
FRESH_DAYS = 4          # 面板超过这么多天算旧(留出周末)


# ── 读数据 ──────────────────────────────────────────────────────────────

def _feed(rel: str, default=None):
    return fl.load_json(os.path.join(fl.FEED, rel), default)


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

def q_factory_gates() -> dict:
    """因子工厂最近一轮有没有过门控的候选,被放行的候选有没有对得上的 t 值证据。

    账本保留约 15 轮,同一条公式每轮各记一次;只看最近一轮,否则旧的 |t| 会一直留在结论里。
    """
    store = _feed("factory/candidates.json")
    ledger = (store or {}).get("candidates") or []
    if not ledger:
        return {"open": "factory/candidates.json 缺失或为空"}
    newest = max(c.get("_at") or "" for c in ledger)
    cands = list({c.get("expr"): c for c in ledger if (c.get("_at") or "") == newest}.values())
    decisions = {d: sum(1 for c in cands if c.get("decision") == d) for d in ("accept", "shadow", "reject")}
    passed = sum(1 for c in cands if c.get("passed_gates"))
    ts = [abs(c["t_stat"]) for c in cands if c.get("t_stat") is not None]
    # 账本的门控是相依 FDR + |t|≥3 + 净成本;被放行却没有 t 值、或 |t| 不到 3 的候选才是证据对不上
    unsupported = [c.get("expr") for c in cands if c.get("decision") in ("accept", "shadow")
                   and (c.get("t_stat") is None or abs(c["t_stat"]) < 3)]
    no_breadth = sum(1 for c in cands if "广度门未实现" in (c.get("note") or ""))
    claim = (f"最近一轮{f'({newest[:10]})' if newest else ''}的 {len(cands)} 条候选:accept {decisions['accept']}、shadow {decisions['shadow']}、reject {decisions['reject']},"
             f"passed_gates 为真 {passed} 条。"
             + (f"|t| 最大 {max(ts):.2f},门槛是相依 FDR 加 |t|≥3。" if ts else "")
             + (f"被放行但 t 值不足的有 {len(unsupported)} 条:{unsupported[:5]}。" if unsupported else "")
             + (f"{no_breadth} 条的备注写明广度门控尚未实现。" if no_breadth else ""))
    return {"claim": claim, "asof": (store or {}).get("updated_at"), "alert": bool(unsupported),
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
                         ev("signals/rs-ranks.json", "ranks[].rs", f"{ranks.get('universe') or len(ranks.get('ranks') or {})} 只", ranks.get("date"))]}


def q_notes_coverage() -> dict:
    """最近一轮解读有没有覆盖自选池;由谁撰写;索引里还有多少已不在自选池的旧解读。"""
    idx, pool = _feed("stock-notes/index.json", {}) or {}, _feed("watchlist.json", {}) or {}
    batch, current = fl.current_notes(idx)
    watch = set(pool.get("symbols") or [])
    if not current or not watch:
        return {"open": "stock-notes/index.json 或 watchlist.json 缺失或为空"}
    covered = watch & current.keys()
    # 选股任务每晚轮换 screener 档;名单比这一轮解读新时,其中没覆盖的是刚换进来的,下一轮才轮到,不算漏
    waiting = set()
    if (pool.get("updated_at") or "") > (idx.get("updated_at") or ""):
        waiting = (watch & set((pool.get("tiers") or {}).get("screener") or [])) - covered
    due = len(watch) - len(waiting)
    behind = sorted(watch - covered - waiting)
    orphans = [s for s in idx["symbols"] if s.get("symbol") not in watch]
    producers = {}
    for sym in covered:
        note = fl.load_json(os.path.join(fl.FEED, "stock-notes", sym.replace(":", "-") + ".json"), {})
        name = note.get("producer", "?") if isinstance(note, dict) else "?"
        producers[name] = producers.get(name, 0) + 1
    claim = (f"自选池 {due} 只里 {len(covered)} 只有最近一轮({batch})的解读({len(covered) / due:.0%})"
             + (f",没跟上的:{behind[:10]}{'…' if len(behind) > 10 else ''}" if behind else "")
             + (f";另有 {len(waiting)} 只是这一轮之后才换进名单的,等下一轮:{sorted(waiting)[:10]}{'…' if len(waiting) > 10 else ''}" if waiting else "")
             + f"。最新解读的来源:{producers or '无法读取'}。"
             + (f"索引里另有 {len(orphans)} 份解读的标的已不在自选池,最早停在 {min(o.get('date') or '' for o in orphans)},"
                "个股页仍会显示这些旧解读。" if orphans else ""))
    return {"claim": claim, "asof": batch, "alert": len(covered) / due < 0.9,
            "evidence": [ev("watchlist.json", "symbols", f"{len(watch)} 只", None),
                         ev("stock-notes/index.json", "symbols[].batch", f"{len(covered)} 只为 {batch}", idx.get("updated_at"))]}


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
