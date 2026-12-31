"""feed 数据实效性 + 连贯性审计 —— 把「不连贯/陈旧」变成机器可查的硬规则。

逐项检查(级别: critical / warn / info):
  实效性(每个数据面板有自己的上限,见 SLA):
    - market_state / screener / rs-ranks / stock-notes:按美股交易日,落后 2 个 → warn,4 个 → critical;
      收盘后到当晚任务跑完之间落后 1 个属于正常
    - 其余按天;13F 是季度报告期+135天仍未见新 filing → warn(Q1 截止 5/15)
  连贯性(跨文件交叉核对):
    - index.latest.report / market.source_report 指向的报告必须存在
    - 报告 asof_data 不得晚于 produced_at(不许声称未来数据;最新的市场状态报告违反 → critical)
    - screener latest/scores/rs-ranks 三者日期一致
    - stock-notes index 里的 symbol 文件必须存在,且最近一轮覆盖自选池 ≥70%
  结构契约:
    - 各家族文件必须符合 feed/schema/<家族>.schema.json(stock_core/feed/contracts.py)→ warn

产出: feed/health.json(看板/watchdog 消费) + 控制台表格;有 critical 时退出码 1。
用法: python -m stock_core.feed.audit [--write]
"""
from __future__ import annotations

import argparse
import os
import sys
from datetime import datetime, timezone

from . import lib as fl  # noqa: E402

ROOT = fl.REPO_ROOT

SLA = {  # 超过就报:(warn, critical)。fl.SESSION_SOURCES 里的是落后的美股交易日数,其余是天数
    "market_state": (1, 3), "screener": (1, 3), "rs_ranks": (1, 3), "stock_notes": (1, 3),
    "crypto_state": (0.5, 2), "market_history": (3, 7), "funds_13f": (135, 200),
    "intraday": (3.5, 5),   # data 分支上的每日副本,只在工作日约 12:45 UTC 写一次,周五到周一正好 3 天
}

issues: list[dict] = []


def flag(level: str, code: str, msg: str):
    issues.append({"level": level, "code": code, "message": msg})


def _age_days(s) -> float | None:
    return fl._days_since(str(s)) if s else None


def _j(path):
    return fl.load_json(os.path.join(fl.FEED, path))


def check_report_coherence():
    idx = _j("index.json")
    mkt = _j("market/state.json")
    if not idx:
        flag("critical", "index-missing", "feed/index.json 缺失")
        return
    # 指向的报告存在性
    for label, ref in [("index.latest.report", (idx.get("latest") or {}).get("report")),
                       ("market.source_report", (mkt or {}).get("source_report"))]:
        if ref:
            p = ref if ref.startswith("reports/") else f"reports/{ref}.json"
            if not p.endswith(".json"):
                p += ".json"
            if not os.path.exists(os.path.join(fl.FEED, p)):
                flag("critical", "dangling-ref", f"{label} 指向不存在的报告: {ref}")
    # 看板上的「最新数据日期」取自这份报告,不许晚于生成时间
    rep_path = (idx.get("latest") or {}).get("report")
    rep = _j(rep_path) if rep_path else None
    if rep and rep.get("produced_at") and rep.get("asof_data") and rep["asof_data"] > rep["produced_at"][:10]:
        flag("critical", "future-asof", f"报告声称 asof_data={rep['asof_data']} 晚于生成时间(未来数据)")
    # 全部报告:asof 不得超前 produced_at
    rdir = os.path.join(fl.FEED, "reports")
    for fn in sorted(os.listdir(rdir)) if os.path.isdir(rdir) else []:
        r = _j(f"reports/{fn}")
        if r and r.get("asof_data") and r.get("produced_at") and r["asof_data"] > r["produced_at"][:10]:
            flag("warn", "future-asof", f"{fn}: asof_data={r['asof_data']} > produced_at 日期")


def check_freshness(now: datetime) -> dict:
    """逐项判断新鲜度。返回各来源的数据,连同结论 level;写进 health.json,情报页直接用它决定颜色。"""
    src = fl._artifact_freshness(now)
    for key, (warn, critical) in SLA.items():
        s = src[key]
        if not s["exists"]:
            s["level"] = "warn"
            flag("warn", "missing-artifact", f"feed 缺少 {key}(前端已引用,将渲染为空)")
            continue
        behind, age = s.get("sessions_behind"), s["age_days"]
        if age is None:
            flag("info", "no-date", f"{key} 无可解析日期字段")
            continue
        lag, text = (age, f"已 {age:.1f} 天未更新") if behind is None else (
            behind, f"落后 {behind} 个美股交易日,数据截至 {s['asof']}")
        s["level"] = "critical" if lag > critical else "warn" if lag > warn else "ok"
        if lag > critical:
            flag("critical", "stale", f"{key} {text}(SLA {critical})")
        elif lag > warn:
            flag("warn", "aging", f"{key} {text}(SLA {warn})")
    return src


def check_intraday():
    """盘中快照有新时间戳却没有报价时,只看新鲜度发现不了(2026-12-14 至 12-31 就是这样)。"""
    doc = _j("intraday/latest.json")
    if not doc:
        return
    pool, quoted = doc.get("pool_size") or 0, doc.get("quoted") or 0
    if not quoted:
        flag("critical", "intraday-empty", f"盘中快照没有任何报价(候选池 {pool} 只,快照时间 {doc.get('at')})")
    elif quoted < pool * 0.7:
        flag("warn", "intraday-partial", f"盘中快照只有 {quoted}/{pool} 只有报价(快照时间 {doc.get('at')})")


def check_screener_coherence():
    latest, scores = _j("screener/latest.json"), _j("screener/scores.json")
    rs = _j("signals/rs-ranks.json")
    dates = {"screener/latest": (latest or {}).get("date"),
             "screener/scores": (scores or {}).get("date"),
             "signals/rs-ranks": (rs or {}).get("date")}
    seen = {v for v in dates.values() if v}
    if len(seen) > 1:
        flag("warn", "screener-date-skew", f"screener 系日期不一致: {dates}")


def check_stock_notes():
    ni = _j("stock-notes/index.json")
    if not ni:
        return
    missing = []
    for s in ni.get("symbols", []):
        f = s.get("symbol", "").replace(":", "-")
        if f and not os.path.exists(os.path.join(fl.FEED, "stock-notes", f"{f}.json")):
            missing.append(s.get("symbol"))
    if missing:
        flag("warn", "notes-dangling", f"stock-notes index 引用但文件缺失: {missing[:5]}{'...' if len(missing) > 5 else ''}")
    # 只看自选池:索引里还留着早已移出池子的标的,拿它们当分母,覆盖率永远上不去
    batch, notes = fl.current_notes(ni)
    pool = set((_j("watchlist.json") or {}).get("symbols") or [])
    covered = pool & notes.keys()
    if len(covered) < len(pool) * 0.7:
        flag("info", "notes-partial", f"最近一轮解读({batch})只覆盖自选池 {len(covered)}/{len(pool)} 只")


def check_contracts():
    """各家族文件是否符合 feed/schema 里的结构契约。前端按同一批 schema 生成类型,不符合就可能显示出错。

    结构校验依赖 jsonschema;环境里没有时记一条 warn 并跳过,不能让整个审计崩掉
    (审计崩掉时 health.json 不更新,watchdog 还会把崩溃当成 critical 开 Issue)。
    """
    try:
        from . import contracts
    except ImportError as exc:
        flag("warn", "schema-unavailable", f"无法做结构校验(缺少依赖: {exc.name}),本轮跳过")
        return
    for result in contracts.check_feed():
        failed = result["failed"]
        if failed:
            first = failed[0]
            flag("warn", f"schema-{result['family']}",
                 f"{len(failed)}/{result['checked']} 个文件不符合 {result['family']}.schema.json,"
                 f"例如 {first['file']}: {first['errors'][0]}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true", help="写 feed/health.json")
    args = ap.parse_args()

    now = datetime.now(timezone.utc)
    check_report_coherence()
    sources = check_freshness(now)
    check_intraday()
    check_screener_coherence()
    check_stock_notes()
    check_contracts()

    n_crit = sum(1 for i in issues if i["level"] == "critical")
    n_warn = sum(1 for i in issues if i["level"] == "warn")
    print(f"feed 审计 @ {now.strftime('%Y-%m-%d %H:%M UTC')}  critical={n_crit} warn={n_warn} info={len(issues)-n_crit-n_warn}")
    for i in issues:
        mark = {"critical": "✗", "warn": "⚠", "info": "·"}[i["level"]]
        print(f"  {mark} [{i['code']}] {i['message']}")
    if not issues:
        print("  ✓ 全部检查通过")

    if args.write:
        health = {
            "checked_at": fl.now_iso(),
            "ok": n_crit == 0,
            "critical": n_crit, "warn": n_warn,
            "issues": issues,
            "sources": sources,
        }
        fl.save_json(os.path.join(fl.FEED, "health.json"), health)
        print(f"已写 feed/health.json (ok={health['ok']})")
    sys.exit(1 if n_crit else 0)


if __name__ == "__main__":
    main()
