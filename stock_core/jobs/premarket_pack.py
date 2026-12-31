#!/usr/bin/env python3
"""盘前隔夜要素包(jobs.yml 的 premarket-pack 任务 每个交易日 12:40 UTC 自动生成)。

给盘前简报(market_brief.py)与 /desk 供数:
  - 美股期货:ES=F(标普)/ NQ=F(纳指)/ YM=F(道指)实时
  - 亚洲收盘:上证 / 恒指 / 日经 / KOSPI;欧洲盘中:DAX / FTSE
  - 隔夜加密:BTC / ETH 24h
  - 昨日美股异动:自选池+screener 中 |当日涨跌| ≥ 3% 的标的(昨收口径)
  - 24/7 永续异动:有美股正股的按标记价相对正股上一收盘,其余按 24 小时涨跌
输出 feed/intraday/overnight.json;/desk 与盘前报告共用。
"""
from __future__ import annotations

from stock_core.paths import REPO_ROOT
import json
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from stock_core import nyse, yahoo

ROOT = REPO_ROOT
OUT = ROOT / "feed" / "intraday" / "overnight.json"
UA = {"User-Agent": "Mozilla/5.0 (compatible; stock-dashboard-premarket/0.1)"}

FUTURES = {"ES=F": "标普期货", "NQ=F": "纳指期货", "YM=F": "道指期货"}
ASIA = {"000001.SS": "上证指数", "^HSI": "恒生指数", "^N225": "日经225", "^KS11": "KOSPI"}
EUROPE = {"^GDAXI": "德国DAX", "^FTSE": "富时100"}


def binance(sym: str) -> dict | None:
    try:
        u = f"https://data-api.binance.vision/api/v3/ticker/24hr?symbol={sym}"
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=12) as r:
            d = json.loads(r.read().decode())
        return {"price": float(d["lastPrice"]), "pct": float(d["priceChangePercent"])}
    except Exception:  # noqa: BLE001
        return None


def block(codes: dict[str, str]) -> dict:
    """session 是报价所属的交易日;早于当天说明该市场今天休市,涨跌是上一个交易日的。"""
    out = {}
    for code, name in codes.items():
        try:
            q = yahoo.fetch_quote(code, timeout=12)
        except Exception as e:  # noqa: BLE001
            print(f"  ! {code}: {e}", file=sys.stderr)
            q = None
        time.sleep(0.3)
        if q and q["pct"] is not None:
            out[code] = {"name": name, "price": round(q["price"], 2), "pct": round(q["pct"], 2), "session": q["session"]}
    return out


PERP_STALE = timedelta(hours=3)
# 拆股当天两边不同步:永续前一晚就改按新股本报价(SNDK 8 拆 1,2026-11-20 01:44 UTC 标记价已从 771 变成 92.6),
# 而 Yahoo 的前一日收盘到当天盘中还可能没有复权(2026-12-31 的 WHLR)
SAME_SCALE = (0.6, 1.6)


def last_bar(listing: str, marked: datetime) -> dict | None:
    """正股最后一根已收盘日线。它必须是标记价之前最近的那次收盘,否则打印原因并返回 None,按没有正股处理。"""
    want = nyse.last_closed(marked)
    try:
        bar = yahoo.fetch_daily(listing, "5d")["bars"][-1]
    except Exception as e:  # noqa: BLE001
        print(f"  ! {listing}: 取不到正股日线({type(e).__name__} {e}),按没有正股处理", file=sys.stderr)
        return None
    if bar["session"] != want:
        print(f"  ! {listing}: 最后一根日线是 {bar['session']},永续标记价之前的收盘应是 {want},按没有正股处理", file=sys.stderr)
        return None
    return bar


def perp_movers(state: dict, now: datetime) -> tuple[list[dict], str | None]:
    """24/7 永续异动 → (清单, 标记价的时间;3 小时内更新过的为 None)。

    24 小时涨跌包含上一个正式盘,方向可能与收盘后的变动相反(2026-12-29 SOXL:24 小时 +6.77%,收盘后 -4.08%),
    所以有美股正股的一律看标记价相对正股上一收盘的涨跌。非美元计价的正股(SK海力士、三星)不能直接相除,按没有正股处理。
    """
    perps = state.get("equity_perps") or {}
    at = perps.get("at") or state.get("updated_at")
    if not at:
        return [], None
    marked = datetime.fromisoformat(at)
    out = []
    for x in [x for group in ("stocks", "indices", "private") for x in perps.get(group) or []]:
        if x.get("chg24h") is None:
            continue
        row = {"symbol": x["symbol"], "kind": x.get("kind"), "mark": x["mark"],
               "chg24h": round(x["chg24h"] * 100, 2), "funding_apr": x.get("funding_apr")}
        if x.get("unit"):
            row["unit"] = x["unit"]
        bar = last_bar(x["listing"], marked) if x.get("listing", "").startswith("US:") else None
        if bar:
            ratio = x["mark"] / bar["close"]
            if not SAME_SCALE[0] < ratio < SAME_SCALE[1]:
                print(f"  ! {x['listing']}: 标记价 {x['mark']} 与上一收盘 {bar['close']} 不在同一量级,可能是拆股当天,不输出", file=sys.stderr)
                continue
            row |= {"listing": x["listing"], "prev_close": round(bar["close"], 4), "prev_session": bar["session"],
                    "gap_pct": round((ratio - 1) * 100, 2)}
        if abs(row["gap_pct"]) >= 3 if bar else abs(row["chg24h"]) >= 4:
            out.append(row)
    out.sort(key=lambda r: -abs(r.get("gap_pct", r["chg24h"])))
    return out, at if now - marked > PERP_STALE else None


def main() -> int:
    def jload(p, default):
        try:
            return json.loads(p.read_text())
        except Exception:  # noqa: BLE001
            return default

    # 上一时段异动:取自盘中快照(美股是上一交易日的涨跌,亚洲是当天的)
    movers = []
    snap = jload(ROOT / "feed" / "intraday" / "latest.json", {})
    for s, v in (snap.get("snapshot") or {}).items():
        if v.get("pct") is not None and abs(v["pct"]) >= 3:
            movers.append({"symbol": s, "pct": v["pct"], "price": v.get("price")})
    movers.sort(key=lambda x: -abs(x["pct"]))

    now = datetime.now(timezone.utc)
    perps, perp_at = perp_movers(jload(ROOT / "feed" / "crypto" / "state.json", {}), now)
    if perp_at:
        print(f"::warning::永续标记价停在 {perp_at},超过 3 小时没有更新")

    doc = {
        "date": now.strftime("%Y-%m-%d"),
        "generated_at": now.isoformat(timespec="seconds"),
        "perp_movers": perps[:15],
        **({"perp_at": perp_at} if perp_at else {}),
        "futures": block(FUTURES),
        "asia": block(ASIA),
        "europe": block(EUROPE),
        "crypto": {k: v for k, v in (("BTCUSDT", binance("BTCUSDT")), ("ETHUSDT", binance("ETHUSDT"))) if v},
        "yesterday_movers": movers[:20],
        "movers_source": {"at": snap.get("at"), "quoted": snap.get("quoted") or 0},
        "note": "盘前要素包:期货/亚欧指数/隔夜加密/上一时段异动;供盘前简报与 /desk。",
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    n = len(doc["futures"]) + len(doc["asia"]) + len(doc["europe"]) + len(doc["crypto"])
    print(f"overnight: {n} 项行情 + {len(movers)} 异动 + {len(perps)} 个永续异动")
    return 0 if n else 1


if __name__ == "__main__":
    raise SystemExit(main())
