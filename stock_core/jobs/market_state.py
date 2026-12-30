"""收盘后的市场状态 —— 下载大盘样本的日线,算出 regime、广度与拥挤,发布成一份例行报告。

说明见 docs/operations/market-state.md。步骤:
  1. 下载大盘样本(stock_core/research/universe.py)与 SPY 的日线;SPY 取不到或样本不足八成就报错退出,不发布。
  2. 计算市场状态快照(regime / 广度 / 拥挤代理),拥挤超过阈值时附一条告警。
  3. 组装为统一 schema 的报告,publish 到 feed/(刷新 index 与 market/state.json)。

用法:
  python -m stock_core.jobs.market_state

环境变量:
  FEED_HMAC_SECRET  设置则给报告签名(与外部报告接入同一套校验)。
"""
from __future__ import annotations

from stock_core.paths import REPO_ROOT
import os
import sys
from datetime import datetime, timezone

import numpy as np

from stock_core.feed import lib as fl
from stock_core.research import data as datamod
from stock_core.research.universe import LARGE_CAPS

ROOT = str(REPO_ROOT)
MIN_COVERAGE = 0.8          # 样本里取到日线的比例低于这个数就不发布:广度和拥挤会失真
CROWDING_THRESHOLD = 0.55   # 平均两两相关超过它就告警


def market_state(tickers: list[str]) -> dict:
    """从价格面板算一个诚实、简单的市场状态快照(无 LLM、无未来函数)。"""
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
    rmat, above50 = [], 0
    n = 0
    for tk in tickers:
        d = datamod.load(tk)
        if not d or len(d.get("adjclose", [])) < 70:
            continue
        a = np.asarray(d["adjclose"], dtype=float)
        n += 1
        if a[-1] > a[-50:].mean():
            above50 += 1
        r = np.diff(np.log(a[-61:]))
        if len(r) == 60:
            rmat.append(r)
    if n:
        out["breadth_pct_above_50dma"] = round(above50 / n, 3)
    if len(rmat) > 5:
        R = np.array(rmat)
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


def main() -> int:
    print(f"[market-state] 下载 SPY 与 {len(LARGE_CAPS)} 只大盘样本的日线 ...")
    # 市场状态只用最近 200 根;取 10 年是给同一次运行里随后的公式因子工厂用的(读同一份本地缓存)
    bars = datamod.fetch_universe(LARGE_CAPS + ["SPY"], range_="10y", workers=12)
    tickers = [t for t in LARGE_CAPS if bars.get(t)]
    if not bars.get("SPY") or len(tickers) < MIN_COVERAGE * len(LARGE_CAPS):
        print(f"[market-state] 行情不全,不发布:SPY {bars.get('SPY', 0)} 根,样本 {len(tickers)}/{len(LARGE_CAPS)} 只")
        return 1
    ms = market_state(tickers)
    asof = datetime.fromtimestamp(datamod.load("SPY")["ts"][-1], timezone.utc).strftime("%Y-%m-%d")
    report = build_report(ms, asof, datetime.now(timezone.utc), len(tickers))

    res = fl.publish_report(report, secret=os.environ.get("FEED_HMAC_SECRET"))
    if not res["ok"]:
        print("[market-state] 校验失败:", res["errors"])
        return 1
    print(f"[market-state] 已发布 {report['id']} -> {os.path.relpath(res['path'], ROOT)}")
    print(f"[market-state] 数据日期 {asof},样本 {len(tickers)}/{len(LARGE_CAPS)} 只;{report['contribution']['summary']}")
    print(f"[market-state] feed 统计: {res['index_stats']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
