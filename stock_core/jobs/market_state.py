"""收盘后的市场状态 —— 下载大盘样本的日线,算出 regime、广度与拥挤,发布成一份例行报告。

说明见 docs/operations/market-state.md。步骤:
  1. 下载大盘样本(stock_core/research/universe.py)与 SPY 的日线;SPY 取不到或日线齐全的样本不足八成就报错退出,不发布。
  2. 计算市场状态快照(regime / 广度 / 拥挤代理),拥挤超过阈值时附一条告警。
  3. 组装为统一 schema 的报告,publish 到 feed/(刷新 index 与 market/state.json)。行情日期没有比已发布的新,就不重复发布。

用法:
  python -m stock_core.jobs.market_state

环境变量:
  FEED_HMAC_SECRET    设置则给报告签名(与外部报告接入同一套校验)。
  MARKET_STATE_FORCE  为 true 时,同一天的行情已经发布过也重做;因子工厂同样遵守。
"""
from __future__ import annotations

from stock_core.paths import REPO_ROOT
import os
import sys
from datetime import datetime, timezone

import numpy as np

from stock_core import nyse
from stock_core.feed import lib as fl
from stock_core.research import data as datamod
from stock_core.research.universe import LARGE_CAPS

ROOT = str(REPO_ROOT)
MIN_COVERAGE = 0.8          # 样本里日线齐全的比例低于这个数就不发布:广度和拥挤会失真
WINDOW = 61                 # 广度与拥挤用到的最近收盘价个数(60 个日收益)
CROWDING_THRESHOLD = 0.55   # 平均两两相关超过它就告警


def aligned_closes(tickers: list[str]) -> dict[str, np.ndarray]:
    """各只股票在 SPY 最近 WINDOW 个交易日的复权收盘价;缺任何一天的股票不要。

    Yahoo 偶尔缺某只股票的某一根日线。按位置取「最近 60 个收益」会让它整体错开一天,拥挤被悄悄算低。
    """
    def by_day(ticker: str) -> dict[int, float]:
        d = datamod.load(ticker)
        return {ts // 86400: close for ts, close in zip(d.get("ts", []), d.get("adjclose", []))}

    days = sorted(by_day("SPY"))[-WINDOW:]
    out = {}
    for t in tickers:
        closes = by_day(t)
        if days and all(day in closes for day in days):
            out[t] = np.array([closes[day] for day in days])
    return out


def market_state(closes: dict[str, np.ndarray]) -> dict:
    """从 aligned_closes 的价格面板算一个诚实、简单的市场状态快照(无 LLM、无未来函数)。"""
    spy = datamod.load("SPY")
    out = {"regime": "unknown", "spy_above_200dma": None, "spy_vol_20d_annual": None,
           "breadth_pct_above_50dma": None, "crowding_proxy": None, "crowding_alert": False,
           "residual_dispersion": None}
    if spy and len(spy.get("adjclose", [])) > 220:
        adj = np.asarray(spy["adjclose"], dtype=float)
        ma200 = adj[-200:].mean()
        rets = np.diff(np.log(adj[-21:]))
        vol = float(rets.std(ddof=1) * np.sqrt(252)) if len(rets) > 2 else None
        above = bool(adj[-1] > ma200)
        out["spy_above_200dma"] = above
        out["spy_vol_20d_annual"] = round(vol, 4) if vol else None
        if above and vol is not None and vol < 0.18:
            out["regime"] = "risk_on"
        elif (not above) or (vol is not None and vol > 0.28):
            out["regime"] = "risk_off"
        else:
            out["regime"] = "neutral"

    # 广度 + 拥挤代理:用样本近 60 日收益
    if closes:
        out["breadth_pct_above_50dma"] = round(sum(bool(a[-1] > a[-50:].mean()) for a in closes.values()) / len(closes), 3)
    if len(closes) > 5:
        R = np.diff(np.log(np.array(list(closes.values()))), axis=1)
        C = np.corrcoef(R)
        iu = np.triu_indices_from(C, k=1)
        avg_corr = float(np.nanmean(C[iu]))
        out["crowding_proxy"] = round(avg_corr, 3)            # 平均两两相关 = 拥挤代理(§7.2)
        out["crowding_alert"] = bool(avg_corr > CROWDING_THRESHOLD)
        out["residual_dispersion"] = round(float(np.nanmean(np.nanstd(R, axis=1))), 4)
    return out


def build_report(ms: dict, asof: str, now: datetime, covered: int) -> dict:
    alerts = []
    if ms["crowding_alert"]:
        alerts.append({"level": "warning", "code": "crowding",
                       "message": f"拥挤代理(平均两两相关){ms['crowding_proxy']} > {CROWDING_THRESHOLD}:"
                                  f"大盘股同涨同跌,分散持仓的效果变弱,尾部风险升高。", "tickers": []})
    return {
        "schema_version": "1.0",
        "id": f"routine-{now.strftime('%Y-%m-%dT%H%M')}Z",
        "kind": "routine",
        "produced_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "asof_data": asof,
        "producer": {"name": "github-actions-routine", "agent_role": "market-state",
                     "run_url": os.environ.get("GITHUB_RUN_URL", "")},
        "market_state": ms,
        "alerts": alerts,
        "contribution": {
            "type": "regime_update",
            "summary": f"市场 {ms['regime']}、广度 {ms['breadth_pct_above_50dma']}、拥挤 {ms['crowding_proxy']}。",
        },
        "notes": f"样本 {covered}/{len(LARGE_CAPS)} 只,取自当前流动性好的美股大盘股;只描述市场状态,不含持仓或交易信号。",
    }


def main(now: datetime | None = None) -> int:
    print(f"[market-state] 下载 SPY 与 {len(LARGE_CAPS)} 只大盘样本的日线 ...")
    # 市场状态只用最近 200 根;取 10 年是给同一次运行里随后的公式因子工厂用的(读同一份本地缓存)
    bars = datamod.fetch_universe(LARGE_CAPS + ["SPY"], range_="10y", workers=12)
    closes = aligned_closes([t for t in LARGE_CAPS if bars.get(t)])
    if not bars.get("SPY") or len(closes) < MIN_COVERAGE * len(LARGE_CAPS):
        print(f"[market-state] 行情不全,不发布:SPY {bars.get('SPY', 0)} 根,"
              f"日线齐全的样本 {len(closes)}/{len(LARGE_CAPS)} 只")
        return 1
    ms = market_state(closes)
    asof = datetime.fromtimestamp(datamod.load("SPY")["ts"][-1], timezone.utc).strftime("%Y-%m-%d")
    now = now or datetime.now(timezone.utc)
    published = fl.load_json(os.path.join(fl.FEED, "market", "state.json"), {}).get("asof_data") or ""
    if asof <= published and os.environ.get("MARKET_STATE_FORCE") != "true":
        if asof < nyse.last_closed(now):
            print(f"[market-state] 行情只到 {asof},最近收盘的 {nyse.last_closed(now)} 还取不到,不发布")
            return 1
        print(f"[market-state] {asof} 收盘的市场状态已经发布过(美股休市或重复触发),不重复发布")
        return 0
    report = build_report(ms, asof, now, len(closes))

    res = fl.publish_report(report, secret=os.environ.get("FEED_HMAC_SECRET"))
    if not res["ok"]:
        print("[market-state] 校验失败:", res["errors"])
        return 1
    print(f"[market-state] 已发布 {report['id']} -> {os.path.relpath(res['path'], ROOT)}")
    print(f"[market-state] 数据日期 {asof},样本 {len(closes)}/{len(LARGE_CAPS)} 只;{report['contribution']['summary']}")
    print(f"[market-state] feed 统计: {res['index_stats']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
