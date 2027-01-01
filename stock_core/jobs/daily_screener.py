#!/usr/bin/env python3
"""每日技术评分选股:扫描 标普500 + 纳指100,输出评分≥阈值的清单、RS 1-99 榜和进行中的缠论信号。

复用后端的同一套非 LLM 技术评分(stock_core/analysis/signals.analyze)。
数据源:Yahoo Finance 日线(stock_core/yahoo.fetch_daily,只含已收盘的整根)。
产出:
  feed/screener/latest.json     —— 最新清单(供 /screener 页面 + Issue)
  feed/screener/<YYYY-MM-DD>.json —— 当日存档
  feed/screener/scores.json     —— 全部成分的分数与行业
  feed/screener/issue.md        —— GitHub Issue 正文(Markdown)
  feed/signals/rs-ranks.json、rs-history.json —— RS 排名与 40 天历史
  feed/signals/chan-active.json —— 最近 3 根日线内出现的缠论买卖点
  feed/watchlist.json           —— screener 这一层换成当天的清单

清单日期是最后一个已收盘的交易日;这一天发布过了(休市日、重复触发)就直接结束,什么也不写。
缺近期日线的标的不参与当天的评分与排名,超过 5% 时以失败退出、沿用上一份。

用法:
  python -m stock_core.jobs.daily_screener --threshold 80 [--limit N] [--concurrency 8]
  python -m stock_core.jobs.daily_screener --asof 2026-12-23  # 补算某个交易日,只替换已有文件里那一天的内容
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import os
import sys
import time
import urllib.request
from bisect import bisect_right
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import httpx

from stock_core import nyse, yahoo
from stock_core.analysis import chan
from stock_core.analysis.signals import analyze
from stock_core.feed import lib as fl
from stock_core.jobs.winrate import fetch_daily_closes, split_factor
from stock_core.paths import REPO_ROOT as ROOT

SP500_CSV = "https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv"
MIN_BARS = 60        # 不足这么多根日线的新股不评分
MAX_MISSING = 0.05   # 缺近期日线的成分超过这个比例就不发布
CHAN_RECENT = 3      # 缠论信号出现在最近几根日线内算进行中


def fetch_sp500() -> str:
    """标普 500 成分表(CSV)。清单一晚只算一次,任务失败也不会重跑,所以多试几次。"""
    for wait in (5, 20, 0):
        try:
            return httpx.get(SP500_CSV, timeout=30).raise_for_status().text
        except httpx.HTTPError as e:
            if not wait:
                raise
            print(f"[universe] 成分表没取到,{wait} 秒后再试:{e}", file=sys.stderr)
            time.sleep(wait)


def load_universe() -> dict[str, dict]:
    """返回 {ticker: {name, indices:[...], sector}}。S&P500 从 datahub CSV;NDX100 从本地 json。

    CSV 取不到时让任务失败:只剩纳指 100 的话,清单和 RS 分位都不再是同一个口径。
    """
    uni: dict[str, dict] = {}
    for row in csv.DictReader(io.StringIO(fetch_sp500())):
        sym = row["Symbol"].strip().upper().replace(".", "-")  # BRK.B -> BRK-B (Yahoo)
        uni[sym] = {"name": row.get("Security", sym), "indices": ["SP500"], "sector": row.get("GICS Sector") or row.get("Sector") or ""}
    print(f"[universe] S&P500: {len(uni)} 只")
    ndx = json.loads(Path(__file__).with_name("ndx100.json").read_text(encoding="utf-8"))
    for m in ndx["members"]:
        uni.setdefault(m["symbol"], {"name": m["name"], "indices": [], "sector": m["sector"]})["indices"].append("NDX100")
    print(f"[universe] NDX100: {len(ndx['members'])} 只(成分截至 {ndx['as_of']}),合并后共 {len(uni)} 只")
    return uni


@contextmanager
def reuse_connections():
    """yahoo.py 用 urllib,每个请求都重新握手、重新加载根证书,几百只时比抓数据本身还慢;这期间换成能复用连接的 httpx。"""
    with httpx.Client() as client:
        def fetch(req, data, timeout):
            reply = client.get(req.full_url, headers=dict(req.header_items()), timeout=timeout)
            return io.BytesIO(reply.raise_for_status().content)

        urllib.request.install_opener(SimpleNamespace(open=fetch))   # urlopen 只要求对象有 open 方法
        try:
            yield
        finally:
            urllib.request.install_opener(None)


def load_daily(ticker: str, now: datetime) -> dict | None:
    """2 年日线;网络错误重试一次。"""
    for attempt in range(2):
        try:
            return yahoo.fetch_daily(f"US:{ticker}", "2y", now)
        except Exception as e:  # noqa: BLE001
            if attempt:
                print(f"  ! {ticker}: {e}", file=sys.stderr)
            else:
                time.sleep(0.5)
    return None


def fetch_all(tickers: list[str], now: datetime, concurrency: int = 10) -> tuple[dict[str, list], list[str]]:
    """({代码: 截至 now 之前最后一个收盘日的 K 线}, 缺近期日线的代码)。"""
    date = nyse.last_closed(now)
    with reuse_connections(), ThreadPoolExecutor(concurrency) as pool:
        loaded = list(pool.map(lambda t: load_daily(t, now), tickers))
    bars, missing = {}, []
    for ticker, daily in zip(tickers, loaded):
        rows = [r for r in daily["bars"] if r["session"] <= date] if daily else []
        if not rows or daily["missing"] or rows[-1]["session"] != date:
            missing.append(ticker)
            continue
        bars[ticker] = [SimpleNamespace(ts=datetime.fromtimestamp(r["time"], timezone.utc), time=r["time"], session=r["session"],
                                        high=r["high"], low=r["low"], close=r["close"], volume=r["volume"] or 0) for r in rows]
    return bars, missing


def score_one(ticker: str, meta: dict, bars: list) -> dict:
    a = analyze(f"US:{ticker}", bars)
    price = bars[-1].close
    return {
        "symbol": ticker, "name": meta["name"], "indices": meta["indices"],
        "score": a.score, "verdict": a.verdict, "price": round(price, 2),
        "change_pct": round((price / bars[-2].close - 1) * 100, 2), "rsi14": round(a.indicators.get("rsi14") or 0, 1),
        "bullish_signals": sum(1 for s in a.signals if s["verdict"] in ("看多", "超卖")),
    }


def strength(bars: list) -> dict | None:
    """RS 原料(methodology §6:raw = 0.4×63日 + 0.2×126日 + 0.2×189日 + 0.2×252日收益)与 52 周位置。

    52 周高低取最近 252 根的盘中最高最低;评分因子 8 用的是收盘价,两者不同(methodology §7)。上市不足 253 根返回 None。
    """
    closes = [b.close for b in bars]
    if len(closes) <= 252:
        return None
    r63, r126, r189, r252 = (closes[-1] / closes[-1 - d] - 1 for d in (63, 126, 189, 252))
    hi52, lo52 = max(b.high for b in bars[-252:]), min(b.low for b in bars[-252:])
    return {
        "raw": 0.4 * r63 + 0.2 * r126 + 0.2 * r189 + 0.2 * r252,
        "r63": round(r63 * 100, 1), "r126": round(r126 * 100, 1), "r252": round(r252 * 100, 1),
        "w52dd": round((closes[-1] / hi52 - 1) * 100, 1),                                    # 距52周高 %
        "w52pos": round((closes[-1] - lo52) / (hi52 - lo52) * 100) if hi52 > lo52 else None,  # 区间分位
        "w52new": bars[-1].high == hi52,                                                     # 最后一天创 52 周新高
    }


def rank(members: dict[str, dict], extras: dict[str, dict]) -> dict[str, dict]:
    """RS 1–99:raw 在成分股分布里的百分位。extras 是自选池里不属于成分的标的,用同一个分布算,不影响成分的名次。"""
    pool = sorted(s["raw"] for s in members.values())

    def entry(s: dict) -> dict:
        rs = max(1, min(99, round(bisect_right(pool, s["raw"]) / len(pool) * 99)))
        return {"rs": rs, **{k: v for k, v in s.items() if k != "raw"}}

    ranks = {t: entry(s) for t, s in sorted(members.items(), key=lambda kv: kv[1]["raw"])}
    return ranks | {t: {**entry(s), "extra": True} for t, s in extras.items()}


def chan_active(bars: dict[str, list]) -> list[dict]:
    """最近 CHAN_RECENT 根日线内出现的缠论买卖点,从新到旧,同一天按代码。

    信号离买卖点至多 MAX_LAG 根,所以只需从倒数第 CHAN_RECENT + MAX_LAG 根开始滚动,结果与 chan_stats 全程滚动的相同。
    """
    span = CHAN_RECENT + chan.MAX_LAG
    out = []
    for ticker, rows in bars.items():
        tail = rows[-(chan.ROLLING_WINDOW + span - 1):]
        session = {b.time: b.session for b in tail}
        out += [{"symbol": f"US:{ticker}", "kind": p["kind"], "signal_date": session[p["signal_time"]], "price": round(p["entry"], 2)}
                for p in chan.rolling_points(tail, warmup=max(MIN_BARS, len(tail) - span + 1)) if p["recent"]]
    out.sort(key=lambda s: (s["symbol"], s["kind"]))
    out.sort(key=lambda s: s["signal_date"], reverse=True)
    return out


def replace_day(path: Path, day: dict) -> bool:
    """把按日期存的列表里同一天的那条换成 day;没有这一天就不动。"""
    days = fl.load_json(str(path), [])
    if not any(d["date"] == day["date"] for d in days):
        return False
    path.write_text(json.dumps([day if d["date"] == day["date"] else d for d in days], ensure_ascii=False, separators=(",", ":")) + "\n")
    return True


def run(threshold: int, limit: int, concurrency: int, out_dir: Path, asof: str = "", force: bool = False) -> int:
    signals_dir = ROOT / "feed" / "signals"
    now = datetime.now(timezone.utc)
    if asof:
        now = datetime.fromisoformat(f"{asof}T20:00:00").replace(tzinfo=nyse.TZ)
    today = nyse.last_closed(now)
    latest = fl.load_json(str(out_dir / "latest.json"), {})
    if not asof and not force and (latest.get("date"), latest.get("threshold")) == (today, threshold) \
            and fl.load_json(str(signals_dir / "chan-active.json"), {}).get("date") == today:
        print(f"[skip] 最后一个收盘日 {today} 的清单已经发布过(休市日或重复触发),不重写")
        return 0

    uni = load_universe()
    tickers = list(uni)[:limit] if limit > 0 else list(uni)
    watch = [] if asof else (fl.load_json(str(ROOT / "feed" / "watchlist.json"), {}).get("symbols") or [])
    outside = [s[3:] for s in watch if s.startswith("US:") and s[3:] not in uni]
    print(f"[scan] {today}:开始扫描 {len(tickers)} 只成分与 {len(outside)} 只池外自选(并发 {concurrency})…")
    bars, missing = fetch_all(tickers + outside, now, concurrency)
    extras = {t: bars.pop(t) for t in outside if t in bars}
    skipped = [t for t in tickers if t in missing]
    print(f"[bars] 成分里取不到近期日线 {len(skipped)} 只(长期如此说明成分名单过期):{', '.join(skipped) or '无'}")
    print(f"[bars] 池外自选里取不到近期日线 {len(missing) - len(skipped)} 只:{', '.join(t for t in missing if t not in uni) or '无'}")
    if len(skipped) > MAX_MISSING * len(tickers):
        print(f"[bars] 超过 {MAX_MISSING:.0%},不发布,沿用上一份", file=sys.stderr)
        return 1
    young = [t for t, b in bars.items() if len(b) < MIN_BARS]
    print(f"[bars] 上市不足 {MIN_BARS} 根日线、不评分 {len(young)} 只:{', '.join(young) or '无'}")
    bars = {t: b for t, b in bars.items() if t not in young}

    scored = [score_one(t, uni[t], b) for t, b in bars.items()]
    members = {t: s for t, b in bars.items() if (s := strength(b))}
    ranks = rank(members, {t: s for t, b in extras.items() if (s := strength(b))})
    picks = sorted([r for r in scored if r["score"] >= threshold],
                   key=lambda x: (x["score"], x["bullish_signals"], x["change_pct"]), reverse=True)
    payload = {
        "date": today,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "threshold": threshold,
        "universe_size": len(uni),
        "scanned": len(scored),
        "missing": skipped,
        "count": len(picks),
        "items": picks,
        "note": "规则化技术评分(SMA/RSI/MACD/布林/52周位置/21日动量/量比,范围 -100..100),非 LLM、非投资建议。",
    }
    _day_rs = {t: ranks[t]["rs"] for t in members}

    def history_day() -> dict:
        return {"date": today, "generated_at": payload["generated_at"], "threshold": threshold,
                "items": [{"symbol": f"US:{r['symbol']}", "name": r["name"], "score": r["score"], "pick_price": r["price"]} for r in picks]}
    if asof:
        for r in picks:   # 清单里存的是当天的价格,而 Yahoo 的历史价按之后的拆股调整过
            splits = fetch_daily_closes(f"US:{r['symbol']}")[1]
            r["price"] = round(bars[r["symbol"]][-1].close * split_factor(splits, today), 2)
        day_file = out_dir / f"{today}.json"
        done = [day_file.name] if day_file.exists() else []
        if done:
            day_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2))
        done += [path.name for path, day in (
            (out_dir / "history.json", history_day()),
            (signals_dir / "rs-history.json", {"date": today, "rs": _day_rs}),
        ) if replace_day(path, day)]
        print(f"[asof] {today}:扫描 {len(scored)} / 命中 ≥{threshold}: {len(picks)} 只;已替换 {'、'.join(done) or '无(这些文件里没有这一天)'}")
        return 0

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "latest.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2))
    (out_dir / f"{today}.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2))
    (out_dir / "issue.md").write_text(render_issue(payload))
    replace_day(out_dir / "history.json", history_day())   # 日报入库之后重做的,历史里那一天一起换掉;平时还没有这一天,不动
    rs_path = signals_dir / "rs-ranks.json"
    rs_path.parent.mkdir(parents=True, exist_ok=True)
    rs_path.write_text(json.dumps({
        "date": payload["date"], "generated_at": payload["generated_at"],
        "universe": len(members), "ranks": ranks,
        "note": "RS=全宇宙(标普500∪纳指100)加权动量百分位 1-99;raw=0.4*63d+0.2*126d+0.2*189d+0.2*252d。extra=自选池里不属于成分的标的,按同一分布取分位,不计入 universe",
    }, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"[rs] 排名 {len(members)} 只成分、{len(ranks) - len(members)} 只池外自选 → feed/signals/rs-ranks.json")
    active = chan_active(bars)
    (signals_dir / "chan-active.json").write_text(json.dumps({
        "date": payload["date"], "generated_at": payload["generated_at"], "window": CHAN_RECENT, "universe": len(bars),
        "counts": {k: sum(1 for s in active if s["kind"] == k) for k in ("1B", "2B", "3B", "1S", "2S", "3S")},
        "signals": active,
    }, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"[chan] 进行中的缠论信号 {len(active)} 个 → feed/signals/chan-active.json")
    # RS 历史追加(40 个交易日;看 RS 分位逐日迁移,desk hover 趋势用)
    rsh_path = signals_dir / "rs-history.json"
    try:
        rsh = json.loads(rsh_path.read_text())
    except Exception:  # noqa: BLE001
        rsh = []
    rsh = [d for d in rsh if d.get("date") != payload["date"]]
    if len(_day_rs) < 100:
        print(f"[rs] 当日样本过少({len(_day_rs)}),跳过历史追加(防污染)")
    else:
        rsh.append({"date": payload["date"], "rs": _day_rs})
    rsh.sort(key=lambda d: d["date"])
    rsh = rsh[-40:]
    rsh_path.write_text(json.dumps(rsh, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"[rs] 历史 {len(rsh)} 天 → rs-history.json")

    # 当日 ≥阈值 自动并入云端分析池(tier=screener,每日整体轮换;Edward 2026-06-10 要求)
    wl_path = ROOT / "feed" / "watchlist.json"
    try:
        wl = json.loads(wl_path.read_text())
        wl.setdefault("tiers", {})["screener"] = [f"US:{r['symbol']}" for r in picks]
        flat: list[str] = []
        for tier in ("core", "salp", "futu", "screener"):
            for sym in wl["tiers"].get(tier, []):
                if isinstance(sym, str) and ":" in sym and sym not in flat:
                    flat.append(sym)
        wl["symbols"] = flat
        wl["updated_at"] = payload["generated_at"]
        wl_path.write_text(json.dumps(wl, ensure_ascii=False, indent=2) + "\n")
        print(f"[watchlist] screener tier 轮换:{len(picks)} 只,池总数 {len(flat)}")
    except Exception as e:  # noqa: BLE001
        print(f"[watchlist] 更新失败(不阻断):{e}")

    # 全宇宙分数表(看板分档标签用:90+/80+/70+ 等任意档位)
    scores_path = out_dir / "scores.json"
    scores_path.write_text(json.dumps({
        "date": payload["date"], "generated_at": payload["generated_at"],
        "scores": {r["symbol"]: r["score"] for r in scored},
        "sectors": {sym: (meta.get("sector") or "") for sym, meta in uni.items() if meta.get("sector")},
    }, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"[done] 扫描 {len(scored)} / 命中 ≥{threshold}: {len(picks)} 只 -> {out_dir}/latest.json")
    return 0


def render_issue(p: dict) -> str:
    top = p["items"][:80]
    lines = [
        f"# 📈 每日技术评分 ≥ {p['threshold']} 选股清单 · {p['date']}",
        "",
        f"扫描 **标普500 + 纳指100** 共 {p['universe_size']} 只(成功 {p['scanned']} 只),"
        f"命中评分 ≥ {p['threshold']} 的 **{p['count']} 只**。"
        + (f"缺近期日线、没有参与评分的:{'、'.join(p['missing'])}。" if p["missing"] else ""),
        "",
        "| # | 代码 | 名称 | 评分 | 结论 | 价格 | 涨跌% | RSI | 指数 |",
        "|--:|------|------|--:|------|--:|--:|--:|------|",
    ]
    for i, r in enumerate(top, 1):
        idx = "·".join("标普500" if x == "SP500" else "纳指100" for x in r["indices"])
        lines.append(f"| {i} | `{r['symbol']}` | {r['name']} | **{r['score']}** | {r['verdict']} | "
                     f"{r['price']} | {r['change_pct']:+.2f} | {r['rsi14']} | {idx} |")
    if p["count"] > len(top):
        lines.append(f"\n_(还有 {p['count'] - len(top)} 只未列出,完整见 `feed/screener/latest.json` 或 /screener 页面)_")
    lines += [
        "",
        "> 评分为**规则化技术指标**(均线/RSI/MACD/布林/52 周位置/21 日动量/量比,-100..100),**非 LLM、非投资建议**(Not financial advice)。",
        f"> 数据源 Yahoo Finance · 生成 {p['generated_at']}",
        "> 在线看板:https://edwardwang66.github.io/stock-analysis/screener/",
    ]
    return "\n".join(lines)


def closed_session(value: str) -> str:
    """--asof 的取值:空串(工作流里没有填)或一个已经收盘的交易日。"""
    if value and not (nyse.is_session(value) and value <= nyse.last_closed(datetime.now(timezone.utc))):
        raise argparse.ArgumentTypeError(f"{value} 不是已经收盘的美股交易日")
    return value


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--threshold", type=int, default=80)
    ap.add_argument("--limit", type=int, default=0, help="0=全部;调试时可限量")
    ap.add_argument("--concurrency", type=int, default=8)
    ap.add_argument("--out", default=str(ROOT / "feed" / "screener"))
    ap.add_argument("--asof", type=closed_session, default="",
                    help="补算这个交易日(YYYY-MM-DD),成分用现在的名单:只替换当日存档、history.json 与 rs-history.json 里已有的那一天")
    ap.add_argument("--force", action="store_true", default=os.environ.get("SCREENER_FORCE") == "true",
                    help="最后一个收盘日的清单已经发布过也重做一遍(清单有误,或发布之后建 Issue 那步失败时用)")
    args = ap.parse_args()
    return run(args.threshold, args.limit, args.concurrency, Path(args.out), args.asof, args.force)


if __name__ == "__main__":
    raise SystemExit(main())
