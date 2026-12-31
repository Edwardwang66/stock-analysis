"""Hyperliquid 衍生品情报监控 —— 用 HL 公开接口补系统的实时信息缺口。

接口与用途(全部免 key、POST https://api.hyperliquid.xyz/info):
  metaAndAssetCtxs            主 DEX 永续:funding/OI/premium/markPx/24h量
                              → 加密持仓面/拥挤度(设计文档 §7.2:拥挤是尾部风险信号)
  metaAndAssetCtxs + dex=xyz  HIP-3 builder DEX:**24/7 合成美股/指数/大宗/私有公司永续**
                              → 美股盘后/周末价格发现(xyz:SP500 日成交 ~$7亿)
  predictedFundings           Binance/HL/Bybit 同资产预测资金费并排 → 跨所错位计数

产出:
  feed/crypto/state.json      看板「衍生品情报」卡片的数据源(含上次快照对比的 OI 变化)
  feed 报告(kind=routine)     资金费极端/拥挤 alerts

用法: python -m stock_core.jobs.hyperliquid_monitor [--publish] [--quiet]
设计:纯 stdlib;任何子项失败不影响其余(免费接口,builder DEX 随时可能下线)。
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone

from stock_core.feed import lib as fl  # noqa: E402

URL = "https://api.hyperliquid.xyz/info"
STATE_PATH = os.path.join(fl.FEED, "crypto", "state.json")

# 关注的 builder DEX。cash、flx、km、vntl 的合约已全部下架(2026-12-31 核对)
EQUITY_DEX = "xyz"
INDEX_NAMES = {"SP500", "XYZ100", "JP225", "KR200", "NIFTY"}      # XYZ100 就是纳指 100
COMMODITY_NAMES = {"BRENTOIL", "CL", "COPPER", "GOLD", "HO", "NATGAS", "PALLADIUM", "PLATINUM", "SILVER"}
FX_NAMES = {"EUR", "GBP", "JPY"}
# 标记价是以十亿美元计的公司估值(接口 perpAnnotation 写明),不是股价。同类的还有 THINK、KALSHI 等 12 个,没有跟踪:
# 日成交只有 2 千到 21 万美元(2026-12-31),进不了下面只取前十的 stocks;真进去了,运行日志会提醒没有登记对应正股
PRIVATE_NAMES = {"OPENAI"}

# 永续代码 → 真实上市代码。逐条按 trade.xyz 的合约规格登记,并核对过标记价与正股价(按汇率折算)同量级。
# 不在表里的没有对应正股,或正股在本站不支持的市场(RELIANCE、JIO 在印度)。不能按同名去猜:EUR 是汇率,
# RAMP 是未上市公司的估值,US:RAMP 却是 LiveRamp。
LISTINGS = {code: f"US:{code}" for code in (
    "AAOI AAPL ACN AMAT AMD AMZN ANT APP ARM ASML AVGO BABA BB BE BIRD BMNR BOT BX CBRS COHR COIN COST CRCL CRWD "
    "CRWV CVX DELL DKNG DRAM EBAY EWJ EWT EWY EWZ GEV GLW GME GOOGL HIMS HOOD IBM ICE INTC IREN KORU KRE KSTR LITE "
    "LLY LRCX LYTE MAGS MELI META MRNA MRVL MSFT MSTR MU MUU NBIS NCLD NET NFLX NOK NOW NU NVDA ORCL PANW PLTR QCOM "
    "QNT RBLX RDDT RIVN RKLB SHAZ SKHY SMCI SMH SNDK SNOW SNXX SOXL SOXS SPCX STRC STX TLT TQQQ TSLA TSM TTWO TWST "
    "U UMC URNM USAR WDC WULF XBI XLE ZM").split()}
LISTINGS |= {
    "PURRDAT": "US:PURR", "SKHX": "KR:000660", "SMSN": "KR:005930", "HYUNDAI": "KR:005380",
    "TENCENT": "HK:0700", "MINIMAX": "HK:0100", "ZHIPU": "HK:2513", "SHEIN": "HK:0625",
    "SOFTBANK": "JP:9984", "KIOXIA": "JP:285A", "ADVANTEST": "JP:6857", "IBIDEN": "JP:4062",
    "CXMT": "CN:688825", "UNITREE": "CN:688836", "GIGADEV": "CN:603986", "CAMBRICON": "CN:688256", "AMEC": "CN:688012",
}
HOURS_PER_YEAR = 24 * 365            # HL 资金费每小时一次 → 年化倍数
# 主 DEX 没有溢价时的资金费(0.01%/8 小时)。多数币平时就停在这个值,只有高于它才是有人付费做多
DEFAULT_FUNDING_1H = 0.0000125
CROWDED_SHARE = 0.85


def post(body: dict, timeout: int = 20):
    req = urllib.request.Request(URL, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json",
                                          "User-Agent": "stock-analysis-intel/0.1"}, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def f(x, default=0.0) -> float:
    try:
        return float(x)
    except (TypeError, ValueError):
        return default


# ----------------------------- 主 DEX:持仓面/拥挤 -----------------------------

def crypto_positioning(prev: dict | None) -> dict:
    meta, ctxs = post({"type": "metaAndAssetCtxs"})
    rows = []
    for u, c in zip(meta["universe"], ctxs):
        if u.get("isDelisted"):
            continue
        mark = f(c.get("markPx"))
        oi_usd = f(c.get("openInterest")) * mark
        rows.append({
            "coin": u["name"], "funding_1h": f(c.get("funding")),
            "funding_apr": f(c.get("funding")) * HOURS_PER_YEAR,
            "oi_usd": oi_usd, "premium": f(c.get("premium")),
            "mark": mark, "prev_day": f(c.get("prevDayPx")),
            "vol24h_usd": f(c.get("dayNtlVlm")),
        })
    rows.sort(key=lambda r: -r["vol24h_usd"])
    liquid = [r for r in rows if r["vol24h_usd"] > 5e6]      # 只统计有流动性的

    def share(cond) -> float:
        return sum(1 for r in liquid if cond(r["funding_1h"])) / max(1, len(liquid))

    longs, shorts = share(lambda x: x > DEFAULT_FUNDING_1H), share(lambda x: x < 0)
    # 每次按成交额重新选币,合计相除会把换币算成增减仓,所以只比较两次都在榜的币
    oi = {r["coin"]: round(r["oi_usd"]) for r in liquid}
    before = (prev or {}).get("crypto") or {}
    prev_oi = before.get("oi_by_coin") or {}
    both = oi.keys() & prev_oi.keys()
    oi_chg = sum(oi[c] for c in both) / sum(prev_oi[c] for c in both) - 1.0 if both else None
    extremes = sorted(liquid, key=lambda r: -abs(r["funding_apr"]))[:5]
    btc = next((r for r in rows if r["coin"] == "BTC"), None)
    eth = next((r for r in rows if r["coin"] == "ETH"), None)

    def brief(r):
        return {"coin": r["coin"], "funding_apr": round(r["funding_apr"], 4),
                "oi_usd": round(r["oi_usd"]), "premium": round(r["premium"], 5),
                "chg24h": round(r["mark"] / r["prev_day"] - 1, 4) if r["prev_day"] else None,
                "vol24h_usd": round(r["vol24h_usd"])}
    return {
        "n_perps": len(rows), "n_liquid": len(liquid),
        "btc": brief(btc) if btc else None, "eth": brief(eth) if eth else None,
        "pct_positive_funding": round(share(lambda x: x > 0), 3),
        "pct_above_default_funding": round(longs, 3),
        "pct_negative_funding": round(shorts, 3),
        "total_oi_usd": sum(oi.values()),
        "oi_by_coin": oi,
        "oi_change_since_last": round(oi_chg, 4) if oi_chg is not None else None,
        "oi_change_since": before.get("at") if both else None,
        "funding_extremes": [brief(r) for r in extremes],
        # 拥挤启发式(§7.2):多数币在付费做多或付费做空,或 OI 快速膨胀 → 持仓拥挤,尾部风险升
        "crowding_flag": max(longs, shorts) > CROWDED_SHARE or (oi_chg is not None and abs(oi_chg) > 0.15),
    }


# ----------------------------- 跨所资金费错位 -----------------------------

def venue_dislocations(threshold_apr: float = 0.10) -> dict:
    # 下架的币在 HL 上费率恒为 0,仍出现在 predictedFundings 里
    trading = {u["name"] for u in post({"type": "meta"})["universe"] if not u.get("isDelisted")}
    out, n_compared = [], 0
    for coin, venues in post({"type": "predictedFundings"}):
        # 各所、各币的结算周期不同(HL 1 小时,Binance 有 4 小时也有 8 小时),按返回里的间隔统一年化
        d = {name: f(v["fundingRate"]) / v["fundingIntervalHours"] * HOURS_PER_YEAR
             for name, v in venues if v and v.get("fundingRate") is not None and v.get("fundingIntervalHours")}
        if coin in trading and "HlPerp" in d and "BinPerp" in d:
            n_compared += 1
            spread = d["HlPerp"] - d["BinPerp"]
            if abs(spread) > threshold_apr:
                out.append({"coin": coin, "hl_apr": round(d["HlPerp"], 4),
                            "binance_apr": round(d["BinPerp"], 4), "spread_apr": round(spread, 4)})
    out.sort(key=lambda r: -abs(r["spread_apr"]))
    return {"n_compared": n_compared, "n_dislocated": len(out), "threshold_apr": threshold_apr,
            "top": out[:8]}


# ----------------------------- HIP-3:24/7 合成美股/指数永续 -----------------------------

def classify(name: str) -> str:
    if name in INDEX_NAMES:
        return "index"
    if name in PRIVATE_NAMES:
        return "private"
    if name in COMMODITY_NAMES:
        return "commodity"
    if name in FX_NAMES:
        return "fx"
    return "stock"


def equity_perps() -> dict:
    meta, ctxs = post({"type": "metaAndAssetCtxs", "dex": EQUITY_DEX})
    rows = []
    for u, c in zip(meta["universe"], ctxs):
        name = u["name"].split(":", 1)[-1]
        mark, prevd = f(c.get("markPx")), f(c.get("prevDayPx"))
        vol = f(c.get("dayNtlVlm"))
        if u.get("isDelisted") or vol < 1e4 or mark <= 0:
            continue
        row = {
            "symbol": name, "dex": EQUITY_DEX, "kind": classify(name),
            "mark": mark, "chg24h": round(mark / prevd - 1, 4) if prevd else None,
            "vol24h_usd": round(vol), "funding_apr": round(f(c.get("funding")) * HOURS_PER_YEAR, 4),
        }
        if name in LISTINGS:
            row["listing"] = LISTINGS[name]
        if name in PRIVATE_NAMES:
            row["unit"] = "usd_bn"
        rows.append(row)
    rows.sort(key=lambda r: -r["vol24h_usd"])
    by_kind: dict[str, list] = {"index": [], "stock": [], "commodity": [], "private": [], "fx": []}
    for r in rows:
        by_kind[r["kind"]].append(r)
    return {
        "n_assets": len(rows),
        "indices": by_kind["index"][:6],
        "stocks": by_kind["stock"][:10],
        "commodities": by_kind["commodity"][:6],
        "private": by_kind["private"][:5],
        "note": "HIP-3 builder 永续,24/7 交易;价格为永续 mark(含资金费/溢价,非证券交易所成交价),仅作盘后参考。",
    }


# ----------------------------- 汇总/发布 -----------------------------

def build_state() -> dict:
    prev = fl.load_json(STATE_PATH)
    state = {"updated_at": fl.now_iso(), "source": "hyperliquid api.hyperliquid.xyz/info"}
    errs = []
    for key, fn in (("crypto", lambda: crypto_positioning(prev)),
                    ("venues", venue_dislocations),
                    ("equity_perps", equity_perps)):
        try:
            state[key] = {"at": state["updated_at"], **fn()}
        except Exception as e:  # noqa: BLE001
            errs.append(f"{key}: {type(e).__name__} {e}")
            state[key] = (prev or {}).get(key)               # 失败回退上次快照,at 仍是当时的时间
    state["errors"] = errs
    return state


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--publish", action="store_true", help="同时发布 feed 报告(alerts+contribution)")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    state = build_state()
    fl.save_json(STATE_PATH, state)
    c, eq, ven = state.get("crypto") or {}, state.get("equity_perps") or {}, state.get("venues") or {}
    if not args.quiet:
        btc = c.get("btc") or {}
        print(f"[hl] 永续 {c.get('n_perps')}(流动 {c.get('n_liquid')}) | BTC funding {btc.get('funding_apr', 0)*100:.1f}%APR "
              f"OI ${btc.get('oi_usd', 0)/1e9:.2f}B | 高于默认费率占比 {c.get('pct_above_default_funding')},"
              f"负费率占比 {c.get('pct_negative_funding')} | 拥挤 {c.get('crowding_flag')}")
        print(f"[hl] 跨所错位 {ven.get('n_dislocated')}/{ven.get('n_compared')}(>{ven.get('threshold_apr')}APR)")
        print(f"[hl] HIP-3 资产 {eq.get('n_assets')} | "
              f"指数 {[x['symbol'] for x in eq.get('indices', [])][:3]} | 私有 {[x['symbol'] for x in eq.get('private', [])]}")
        unlisted = [x["symbol"] for x in eq.get("stocks", []) if "listing" not in x]
        if unlisted:
            print(f"::warning::成交额靠前的永续没有登记对应正股,需要核对后补进 LISTINGS: {unlisted}")
        if state["errors"]:
            print("[hl] 子项失败:", state["errors"])

    if args.publish:
        alerts = []
        if c.get("crowding_flag"):
            alerts.append({"level": "warning", "code": "crypto-crowding",
                           "message": f"加密持仓面拥挤:资金费高于默认值的占比 {c.get('pct_above_default_funding')},"
                                      f"负费率占比 {c.get('pct_negative_funding')},OI 较上次快照 {c.get('oi_change_since_last')}"
                                      f"(§7.2 尾部风险信号,先于人群减杠杆 R7)。",
                           "tickers": []})
        for x in (c.get("funding_extremes") or [])[:2]:
            if abs(x.get("funding_apr", 0)) > 0.5:
                alerts.append({"level": "info", "code": "funding-extreme",
                               "message": f"{x['coin']} 资金费年化 {x['funding_apr']*100:.0f}%(OI ${x['oi_usd']/1e6:.0f}M)"
                                          f"——挤压/单边持仓信号。", "tickers": [x["coin"]]})
        sp = next((i for i in (eq.get("indices") or []) if i["symbol"] == "SP500"), None)
        if sp and sp.get("chg24h") is not None:
            alerts.append({"level": "info", "code": "afterhours-proxy",
                           "message": f"24/7 美股代理:SP500 永续近 24 小时 {sp['chg24h']*100:+.2f}%,含上一个正式盘,不等于盘后涨跌 "
                                      f"(mark {sp['mark']},${sp['vol24h_usd']/1e6:.0f}M/日)。",
                           "tickers": []})
        report = {
            "schema_version": "1.0",
            "id": f"hl-monitor-{datetime.now(timezone.utc).strftime('%Y-%m-%dT%H%M')}Z",
            "kind": "routine",
            "produced_at": fl.now_iso(),
            "asof_data": fl.now_iso()[:10],     # 实时快照:asof=快照时刻(真实)
            "producer": {"name": "hyperliquid-monitor", "agent_role": "crowding-monitor",
                         "run_url": os.environ.get("GITHUB_RUN_URL", "")},
            # 注意:不带 market_state —— 否则 write_report_files 会用两个字段覆盖
            # market-state 任务写的完整 market/state.json;加密持仓面在 feed/crypto/state.json。
            "alerts": alerts,
            "contribution": {"type": "regime_update",
                             "summary": f"HL 衍生品情报:{c.get('n_liquid')} 流动永续持仓面,"
                                        f"跨所错位 {ven.get('n_dislocated')},HIP-3 24/7 资产 {eq.get('n_assets')}。"},
            "notes": "数据源 Hyperliquid 公开 info 接口;HIP-3 永续价为 mark 价,仅作参考,非证券报价。",
        }
        res = fl.publish_report(report, secret=os.environ.get("FEED_HMAC_SECRET"))
        print("[hl] feed 发布:", "OK" if res["ok"] else res["errors"])
        if not res["ok"]:
            # 报告没通过校验就不能让任务显示成功,否则数据缺失没人发现
            raise SystemExit(1)


if __name__ == "__main__":
    main()
