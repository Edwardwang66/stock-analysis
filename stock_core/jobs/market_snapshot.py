#!/usr/bin/env python3
"""每日市场快照 → feed/market/history.json(追加式,保留 400 天)。

抓取(全部免费、服务端直连无 CORS 问题):
  - 指数收盘与较上一交易日的涨跌:Yahoo 日线(标普/纳指/道指/上证/恒指/日经/KOSPI/DAX)
  - 加密恐惧贪婪指数:alternative.me
  - BTC 24h:Binance data-api

由 jobs.yml 的 market-snapshot 任务 定时运行;前端用该序列画历史曲线。
任何单项失败不影响其他项(字段缺失即为 null)。
"""
from __future__ import annotations

from stock_core.paths import REPO_ROOT
import json
import sys
import time
import urllib.request
from bisect import bisect_right
from datetime import datetime, timezone
from pathlib import Path

from stock_core import yahoo

ROOT = REPO_ROOT
OUT = ROOT / "feed" / "market" / "history.json"
KEEP_DAYS = 400
HISTORY_RANGE = "2y"   # 日线窗口要盖住保留的全部历史行

INDICES = {
    "^GSPC": "标普500", "^IXIC": "纳斯达克", "^DJI": "道琼斯",
    "000001.SS": "上证指数", "^HSI": "恒生指数",
    "^N225": "日经225", "^KS11": "KOSPI", "^GDAXI": "DAX",
}
UA = {"User-Agent": "Mozilla/5.0 (compatible; stock-dashboard-snapshot/0.1)"}


def fetch_json(url: str, timeout: int = 20):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def index_chart(code: str) -> dict:
    try:
        return yahoo.fetch_chart(code, range_=HISTORY_RANGE, timeout=20)
    except Exception as e:  # noqa: BLE001
        print(f"  ! {code}: {e}", file=sys.stderr)
        return {}


def index_quote(chart: dict) -> dict:
    """session 是这个收盘所属的交易日;休市日的快照里它早于 date。"""
    q = yahoo.parse_quote(chart)
    if not q:
        return {"close": None, "change_pct": None}
    return {"close": q["price"], "change_pct": None if q["pct"] is None else round(q["pct"], 4), "session": q["session"]}


def rebase_changes(rows: list[dict], code: str, chart: dict) -> None:
    """按日线重算历史行的涨跌幅:该行的点位相对它所属交易日的前一日收盘。

    2026-12-08 以前的行大多写成了多日累计涨跌,上证与恒指之后仍有错行。每次都重算,取数源偶尔出错也能自愈。
    """
    bars = yahoo.daily_closes(chart)   # 收盘后当天那根常常还没有收盘价,要留着定位
    opens = [ts for ts, _ in bars]
    for row in rows:
        entry = (row.get("indices") or {}).get(code) or {}
        if entry.get("close") is None:
            continue
        i = bisect_right(opens, datetime.fromisoformat(row["at"]).timestamp()) - 1   # 当时最近一个已开盘的交易日
        if i >= 1 and bars[i - 1][1]:
            entry["change_pct"] = round((entry["close"] / bars[i - 1][1] - 1) * 100, 4)


def fng():
    try:
        d = fetch_json("https://api.alternative.me/fng/?limit=1")["data"][0]
        return {"value": int(d["value"]), "label": d.get("value_classification")}
    except Exception as e:  # noqa: BLE001
        print(f"  ! FNG: {e}", file=sys.stderr)
        return {"value": None, "label": None}


def btc():
    try:
        d = fetch_json("https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BTCUSDT")
        return {"price": float(d["lastPrice"]), "change_pct_24h": float(d["priceChangePercent"])}
    except Exception as e:  # noqa: BLE001
        print(f"  ! BTC: {e}", file=sys.stderr)
        return {"price": None, "change_pct_24h": None}


def main() -> int:
    now = datetime.now(timezone.utc)
    rec = {
        "date": now.strftime("%Y-%m-%d"),
        "at": now.isoformat(timespec="seconds"),
        "indices": {},
        "fng": fng(),
        "btc": btc(),
    }
    charts = {}
    for code in INDICES:
        charts[code] = index_chart(code)
        rec["indices"][code] = index_quote(charts[code])
        time.sleep(0.4)  # 温和限速

    hist = []
    if OUT.exists():
        try:
            hist = json.loads(OUT.read_text())
        except Exception:  # noqa: BLE001
            hist = []
    # 同日覆盖(一天可能跑两次:A股收盘后 + 美股收盘后,后者数据更全)
    hist = [h for h in hist if h.get("date") != rec["date"]]
    for code, chart in charts.items():
        rebase_changes(hist, code, chart)
    hist.append(rec)
    hist = hist[-KEEP_DAYS:]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(hist, ensure_ascii=False, separators=(",", ":")) + "\n")

    got = sum(1 for v in rec["indices"].values() if v["close"] is not None)
    print(f"快照完成:{rec['date']} 指数 {got}/{len(INDICES)} · FNG {rec['fng']['value']} · BTC {rec['btc']['price']}")
    # 指数全挂视为失败(让工作流亮红灯),个别缺失放过
    return 0 if got > 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
