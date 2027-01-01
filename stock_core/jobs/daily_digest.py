#!/usr/bin/env python3
"""每日股票分析日报:选股入库追踪 + 表现回看 + 自选池与个股解读 → GitHub Issue 推送。

由 jobs.yml 的 daily-digest 任务在每个美股交易日收盘后运行;休市日没有新的收盘数据,不发。
  1. 把当天的 ≥阈值 清单整份写进 feed/screener/history.json(选股追踪看板 /tracker 的数据源,保留 60 个交易日)
  2. 上一份清单全部标的的次日表现(命中率与平均收益)
  3. 自选池 feed/watchlist.json 的报价 + 个股解读的覆盖情况、立场变化与当日汇总全文
  4. 两份简报是否已生成、选股前瞻胜率、缠论进行中信号、市场快照
  5. 汇总成 Markdown,经 GitHub REST 开 Issue 指派 owner(邮件即推送),并关闭被取代的旧日报

仅用标准库(这个任务不装依赖);单项失败降级不阻断(Issue 内容能写多少写多少)。
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from stock_core import nyse, yahoo
from stock_core.analysis.chan import KIND_ZH
from stock_core.feed import lib as fl

LIST_TOP = 10           # 今日清单在日报里列出的行数;入库的是整份
PERF_EDGE = 10          # 上一份清单的表现:全部计入统计,表格只列最好与最差的各这么多只
SIGNALS_TOP = 10        # 缠论买点与卖点各列几个
KEEP_DAYS = 60
UA = {"User-Agent": "Mozilla/5.0 (compatible; stock-dashboard-digest/0.1)"}


def feed(rel: str, default=None):
    """读一个 feed 文件;缺失或损坏时用默认值,不阻断日报。"""
    try:
        return fl.load_json(os.path.join(fl.FEED, rel), default)
    except ValueError as e:
        print(f"  ! {rel} 读不出: {e}", file=sys.stderr)
        return default


def quote(symbol: str) -> dict | None:
    """{price, pct, session}:最新价、较上一交易日收盘的涨跌 %、报价所属的交易日;取不到为 None。加密走 Binance,涨跌是 24 小时的。"""
    try:
        market, code = symbol.split(":", 1)
        if market == "CRYPTO":
            req = urllib.request.Request(f"https://data-api.binance.vision/api/v3/ticker/24hr?symbol={code}", headers=UA)
            with urllib.request.urlopen(req, timeout=15) as r:
                d = json.loads(r.read().decode())
            return {"price": float(d["lastPrice"]), "pct": float(d["priceChangePercent"]), "session": None}
        return yahoo.fetch_quote(yahoo.chart_code(symbol))
    except Exception as e:  # noqa: BLE001
        print(f"  ! quote {symbol}: {e}", file=sys.stderr)
        return None


def fetch_quotes(symbols: list[str]) -> dict[str, dict | None]:
    unique = list(dict.fromkeys(symbols))
    with ThreadPoolExecutor(max_workers=8) as pool:
        return dict(zip(unique, pool.map(quote, unique)))


def fmt_pct(x):
    return "—" if x is None else f"{'+' if x >= 0 else ''}{x:.2f}%"


def fmt_price(x):
    return "—" if x is None else f"{x:.2f}" if x >= 1 else f"{x:.4g}"


# ── 各节:输入已读好的数据,返回 Markdown 行 ──────────────────────────

def record_picks(latest: dict, history: list[dict]) -> list[dict]:
    """把当天 ≥阈值 的每一只都写进历史(不设上限),同一天重跑时整份替换。"""
    entry = {
        "date": latest["date"], "generated_at": latest.get("generated_at"), "threshold": latest.get("threshold"),
        "items": [{"symbol": f"US:{x['symbol']}", "name": x.get("name"), "score": x.get("score"), "pick_price": x.get("price")}
                  for x in sorted(latest["items"], key=lambda x: -x.get("score", 0))],
    }
    kept = [h for h in history if h.get("date") != entry["date"]]
    return sorted([*kept, entry], key=lambda h: h.get("date", ""))[-KEEP_DAYS:]


def picks_section(latest: dict | None, today: str) -> list[str]:
    if not latest or not latest.get("items"):
        return ["## 📈 今日选股\n\n_没有读到选股清单。_\n"]
    items = sorted(latest["items"], key=lambda x: -x.get("score", 0))
    shown = f",列出前 {LIST_TOP}" if len(items) > LIST_TOP else ""
    out = [f"## 📈 选股清单({latest['date']} 收盘,评分≥{latest.get('threshold')},共 {len(items)} 只{shown})\n"]
    if latest["date"] != today:
        out.append(f"⚠️ 今天({today})的清单还没有生成,这是上一份。\n")
    out += ["| 代码 | 名称 | 评分 | 收盘价 |", "|---|---|---|---|"]
    out += [f"| {x['symbol']} | {x.get('name', '')} | {x.get('score')} | {x.get('price')} |" for x in items[:LIST_TOP]]
    return [*out, ""]


def previous_picks(history: list[dict], date: str) -> dict | None:
    return next((h for h in reversed(history) if h.get("date", "") < date), None)


def performance_section(prev: dict | None, quotes: dict) -> list[str]:
    """上一份清单全部标的从入选价到最新价的收益。报价不晚于入选日的(停牌、没有新成交)不计入。"""
    rows = []
    for it in (prev or {}).get("items") or []:
        q = quotes.get(it["symbol"])
        if q and q["price"] is not None and it.get("pick_price") and (q["session"] or "") > prev["date"]:
            rows.append((it["symbol"], it.get("score"), it["pick_price"], q["price"], (q["price"] / it["pick_price"] - 1) * 100))
    if not rows:
        return []
    rows.sort(key=lambda r: -r[4])
    wins, skipped = sum(r[4] > 0 for r in rows), len(prev["items"]) - len(rows)
    out = [f"## 🎯 上一份清单的表现({prev['date']} 收盘 → 现在)\n",
           f"**上涨 {wins}/{len(rows)}({wins / len(rows) * 100:.0f}%) · 平均 {fmt_pct(sum(r[4] for r in rows) / len(rows))}**"
           + (f"(另有 {skipped} 只没有新报价)" if skipped else "") + "\n"]
    if len(rows) > 2 * PERF_EDGE:
        out.append(f"以下是最好与最差的各 {PERF_EDGE} 只:\n")
        rows = rows[:PERF_EDGE] + rows[-PERF_EDGE:]
    out += ["| 代码 | 评分 | 入选价 | 现价 | 收益 |", "|---|---|---|---|---|"]
    out += [f"| {s} | {score} | {fmt_price(pick)} | {fmt_price(now)} | {fmt_pct(ret)} |" for s, score, pick, now, ret in rows]
    return [*out, ""]


def watchlist_section(symbols: list[str], quotes: dict, notes: dict, batch: str | None, today: str) -> list[str]:
    """报价停在更早交易日的标的只写停在哪天,不把那天的涨跌当成当日的;日报发得晚时亚洲已经是下一个交易日,标出日期。"""
    if not symbols:
        return []
    out = ["## ⭐ 自选池\n", "| 代码 | 现价 | 当日 | 个股解读 |", "|---|---|---|---|"]
    for s in symbols:
        q = quotes.get(s) or {}
        session = q.get("session") or today
        move = f"停在 {session}" if session < today else fmt_pct(q.get("pct")) + (f"({session[5:]})" if session > today else "")
        note = f"{notes[s]['stance']}({notes[s].get('session') or batch} 收盘)" if s in notes else "❌ 缺"
        out.append(f"| {s} | {fmt_price(q.get('price'))} | {move} | {note} |")
    return [*out, ""]


def notes_section(symbols: list[str], notes: dict, batch: str | None, history: list[dict], summary: str | None, today: str) -> list[str]:
    missing = [s for s in symbols if s not in notes]
    out = [f"## 🤖 个股解读(最近一轮 {batch or '无'},覆盖 {len(symbols) - len(missing)}/{len(symbols)})\n"]
    if batch != today:
        out.append(f"⚠️ 今天({today})这一轮还没有生成。\n")
    if missing:
        out.append(f"❌ 缺:{', '.join(missing)}\n")
    if len(history) >= 2 and history[-1]["date"] == today:   # 今天没有新一轮时,不重复上一次的变化
        before, after = history[-2]["stances"], history[-1]["stances"]
        flips = [s for s in after if before.get(s, after[s]) != after[s]]
        if flips:
            out.append(f"### 🔄 立场变化({history[-2]['date']} → {today},{len(flips)} 只)\n")
            for stance, mark in (("看多", "🔺"), ("看空", "🔻"), ("中性", "➖")):
                if group := [f"{s}(原{before[s]})" for s in flips if after[s] == stance]:
                    out.append(f"- {mark} 转为{stance}:{'、'.join(group)}")
            out.append("")
    if summary:
        out += [re.sub(r"^#", "###", summary.strip(), flags=re.MULTILINE), ""]
    return out


def winrate_section(winrate: dict | None) -> list[str]:
    if not (winrate or {}).get("windows"):
        return []

    def window(key: str) -> str:
        d = winrate["windows"].get(key) or {}
        if not d.get("n"):
            return f"{key} 样本不足"
        return f"{key}:n={d['n']} 胜率 {round((d.get('win_rate') or 0) * 100)}% 平均 {round((d.get('avg_ret') or 0) * 100, 2)}%"
    return [f"## 🏆 ≥80 选股胜率(持有 N 个交易日,{nyse.today(datetime.fromisoformat(winrate['generated_at']))})\n",
            " · ".join(window(k) for k in ("d1", "d5", "d20")) + "\n"]


def chan_section(active: dict | None, stats: dict | None, symbols: set[str]) -> list[str]:
    """最近几根日线内出现的买卖点:全部标的只报各类总数,逐只列出的是自选池与当日清单里的,从新到旧。"""
    if not active:
        return []
    counts = " · ".join(f"{zh} {active['counts'].get(kind, 0)}" for kind, zh in KIND_ZH.items())
    out = [f"## ☯ 缠论进行中信号(截至 {active['date']} 收盘,近 {active['window']} 根日线内)\n", f"{active['universe']} 只合计:{counts}\n"]
    mine = [a for a in active["signals"] if a["symbol"] in symbols]
    for label, side in (("买点", "B"), ("卖点", "S")):
        if group := [a for a in mine if a["kind"].endswith(side)]:
            listed = " · ".join(f"**{a['symbol'].split(':')[1]}** {KIND_ZH[a['kind']]}@{a['price']}({a['signal_date'][5:]})" for a in group[:SIGNALS_TOP])
            out.append(f"- 自选池与清单里的{label}({len(group)} 个{f',列出最近 {SIGNALS_TOP} 个' if len(group) > SIGNALS_TOP else ''}):{listed}")
    third = ((stats or {}).get("stats") or {}).get("3B", {}).get("d20", {})
    if third.get("win_rate") is not None:
        out.append(f"\n_历史参考:三买 +20 根胜率 {third['win_rate'] * 100:.0f}%(n={third['n']});全表见 /tracker。非投资建议。_")
    return [*out, ""]


def market_section(history: list[dict]) -> list[str]:
    if not history:
        return []
    m = history[-1]

    def index(code: str) -> str:
        v = m.get("indices", {}).get(code, {})
        earlier = v.get("session") and v["session"] < m.get("date", "")   # 当天休市或还没开盘
        return f"{v.get('close', '—')}({v['session'][5:] + ' 收盘,' if earlier else ''}{fmt_pct(v.get('change_pct'))})"
    fng, btc = m.get("fng", {}), m.get("btc", {})
    return ["## 🌐 市场快照\n",
            f"- 标普500 {index('^GSPC')} · 纳指 {index('^IXIC')} · 上证 {index('000001.SS')} · 恒指 {index('^HSI')}",
            f"- 加密情绪 FNG **{fng.get('value', '—')}**({fng.get('label', '—')}) · BTC {btc.get('price', '—')}(24 小时 {fmt_pct(btc.get('change_pct_24h'))})\n"]


def build(today: str) -> str:
    """把当天的清单写进历史,并返回日报正文。"""
    latest, history = feed("screener/latest.json"), feed("screener/history.json", [])
    if latest and latest.get("items"):
        history = record_picks(latest, history)
        with open(os.path.join(fl.FEED, "screener", "history.json"), "w", encoding="utf-8") as fh:   # 看板要整份下载,写紧凑格式
            fh.write(json.dumps(history, ensure_ascii=False, separators=(",", ":")) + "\n")
    watch = (feed("watchlist.json") or {}).get("symbols") or []
    prev = previous_picks(history, (latest or {}).get("date") or today)
    quotes = fetch_quotes([*(it["symbol"] for it in (prev or {}).get("items") or []), *watch])
    batch, notes = fl.current_notes(feed("stock-notes/index.json") or {})
    listed = {f"US:{x['symbol']}" for x in (latest or {}).get("items") or []}

    def written(name: str) -> str:
        return os.path.join(fl.FEED, "screener", f"analysis-{name}{today}.md")
    summary = None
    if os.path.exists(written("")):
        with open(written(""), encoding="utf-8") as fh:
            summary = fh.read()
    mark = {name: "✅" if os.path.exists(written(f"{name}-")) else "❌" for name in ("premarket", "close")}
    return "\n".join([
        *picks_section(latest, today),
        *performance_section(prev, quotes),
        *watchlist_section(watch, quotes, notes, batch, today),
        *notes_section(watch, notes, batch, feed("stock-notes/stance-history.json", []), summary, today),
        f"## 📡 今日简报:盘前 {mark['premarket']} · 收盘前 {mark['close']}\n",
        *winrate_section(feed("screener/winrate.json")),
        *chan_section(feed("signals/chan-active.json"), feed("signals/chan-stats.json"), {*watch, *listed}),
        *market_section(feed("market/history.json", [])),
        "---\n_由 jobs.yml 的 daily-digest 任务 自动生成 · 追踪看板:https://edwardwang66.github.io/stock-analysis/tracker/ · 仅供信息参考,非投资建议。_",
    ])


def main(now: datetime | None = None) -> int:
    today = nyse.today(now or datetime.now(timezone.utc))
    if not nyse.is_session(today):
        print(f"{today} 美股休市,没有新的收盘数据,不发日报")
        return 0
    body = build(today)

    # 开 Issue(在 Actions 内;本地试跑只打印),并关闭被取代的旧日报 Issue
    token = os.environ.get("GITHUB_TOKEN")
    repo = os.environ.get("GITHUB_REPOSITORY")
    if token and repo:
        created = gh_api(repo, token, "POST", "/issues", {
            "title": f"📊 每日股票分析日报 {today}",
            "body": body,
            "labels": ["daily-digest"],
            "assignees": [repo.split("/")[0]],
        })
        print(f"Issue created: {created.get('html_url')}")
        close_superseded_digest_issues(repo, token, keep=created.get("number"), today=today)
    else:
        print(body)
    return 0


def gh_api(repo: str, token: str, method: str, path: str, payload: dict | None = None,
           query: str = "") -> dict | list:
    """GitHub REST 最小封装(仅标准库)。命中限流(403/429)时按 Retry-After 等待并重试一次。"""
    data = json.dumps(payload).encode() if payload is not None else None
    for attempt in (1, 2):
        req = urllib.request.Request(
            f"https://api.github.com/repos/{repo}{path}{query}", data=data, method=method,
            headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
                     "Content-Type": "application/json", **UA},
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read().decode()
            return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            if e.code in (403, 429) and attempt == 1:
                wait = min(int(e.headers.get("Retry-After") or 60), 120)
                print(f"  ! GitHub 限流({e.code}),等待 {wait}s 后重试一次", file=sys.stderr)
                time.sleep(wait)
                continue
            raise
    raise RuntimeError("unreachable")


def close_superseded_digest_issues(repo: str, token: str, keep: int | None, today: str) -> None:
    """日报只保留最新一张打开的 Issue:旧日报已被 /tracker 历史与今日日报取代,自动关闭防止长期堆积。
    每张 2 次写请求,间隔 2s(≈60 次/分钟,低于 GitHub 二级限流 80 次/分钟);重试后仍限流则本轮停止,余下留待下次。
    任一步失败只打印不抛出(日报本体已投递,清理是次要动作)。"""
    try:
        stale: list[int] = []
        for page in range(1, 4):  # 最多 300 张,足够消化历史积压
            batch = gh_api(repo, token, "GET", "/issues",
                           query=f"?labels=daily-digest&state=open&per_page=100&page={page}")
            if not isinstance(batch, list) or not batch:
                break
            stale += [i["number"] for i in batch if "pull_request" not in i and i.get("number") != keep]
            if len(batch) < 100:
                break
        closed = 0
        for n in sorted(stale):
            try:
                gh_api(repo, token, "PATCH", f"/issues/{n}", {"state": "closed", "state_reason": "completed"})
                closed += 1
                gh_api(repo, token, "POST", f"/issues/{n}/comments",
                       {"body": f"已被 {today} 日报" + (f" #{keep}" if keep else "") + " 取代,自动关闭。"})
            except urllib.error.HTTPError as e:
                if e.code in (403, 429):
                    print("  ! 重试后仍被 GitHub 限流,本轮停止清理,余下留待下次", file=sys.stderr)
                    break
                print(f"  ! close #{n}: {e}", file=sys.stderr)
            except Exception as e:  # noqa: BLE001
                print(f"  ! close #{n}: {e}", file=sys.stderr)
            time.sleep(2)
        print(f"已关闭旧日报 Issue {closed}/{len(stale)} 张")
    except Exception as e:  # noqa: BLE001
        print(f"  ! 清理旧日报 Issue 失败: {e}", file=sys.stderr)


if __name__ == "__main__":
    raise SystemExit(main())
