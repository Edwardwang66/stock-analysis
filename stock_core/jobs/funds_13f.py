#!/usr/bin/env python3
"""跟踪基金 13F 持仓(免费、SEC 官方)→ feed/funds/<slug>.json。

- 每周一、四由 jobs.yml 的 funds-13f 任务运行:每次都重新解析最新一期 13F-HR,补了对照或改了汇总不必等下一季才生效;
  accession 变了才算新披露(步骤输出 new_filing)。
- 13F 客观限制:季度披露 + ≤45 天延迟;仅美股多头与期权;无空头/现金明细。
- 期权按标的市值申报(名义金额),不是投入的成本,所以正股、Call、Put 各自成行、分别汇总。
- 仅标准库。Ticker 映射:静态表(13F 只给 CUSIP/名称);映射不到的保留 cusip,列进 unmapped 并在运行日志里告警。

新增基金:往 FUNDS 里加一项即可。
"""
from __future__ import annotations

from stock_core import sec
from stock_core.paths import REPO_ROOT
import json
import os
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = REPO_ROOT
OUT_DIR = ROOT / "feed" / "funds"
UA = sec.user_agent()

FUNDS = [
    {"slug": "situational-awareness", "name": "Situational Awareness LP",
     "manager": "Leopold Aschenbrenner", "cik": "0002045724"},
]

# CUSIP → 看板 symbol(13F 不含 ticker;新持仓映射不到时人工补一行,代码可在 SEC 的 fails-to-deliver 文件里按 CUSIP 查)
CUSIP_MAP = {
    "038169207": "US:APLD", "05614L209": "US:BW", "G11448100": "US:BTDR", "09173B107": "US:BITF",
    "093712107": "US:BE", "17253J106": "US:CIFR", "18452B209": "US:CLSK", "19247G107": "US:COHR",
    "21874A106": "US:CORZ", "21873S108": "US:CRWV", "26884L109": "US:EQT", "44812J104": "US:HUT",
    "Q4982L109": "US:IREN", "456788108": "US:INFY", "458140100": "US:INTC", "49427F108": "US:KRC",
    "53115L104": "US:LBRT", "55024U109": "US:LITE", "73933G202": "US:PSIX", "74347M108": "US:PUMP",
    "767292105": "US:RIOT", "80004C200": "US:SNDK", "83418M103": "US:SEI", "M87915274": "US:TSEM",
    "G96115103": "US:WYFI", "778920306": "US:SHAZ", "N97284108": "US:NBIS", "77926X320": "US:DRAM",
    "314911108": "US:FRMI",
}


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def latest_13f(cik: str):
    sub = json.loads(get(f"https://data.sec.gov/submissions/CIK{cik}.json"))
    r = sub["filings"]["recent"]
    for i, form in enumerate(r["form"]):
        if form == "13F-HR":
            return {"accession": r["accessionNumber"][i], "filed": r["filingDate"][i],
                    "asof": r["reportDate"][i]}
    return None


def info_table_url(cik: str, accession: str) -> str | None:
    acc = accession.replace("-", "")
    base = f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{acc}"
    idx = json.loads(get(f"{base}/index.json"))
    for item in idx["directory"]["item"]:
        n = item["name"]
        if n.endswith(".xml") and "primary_doc" not in n:
            return f"{base}/{n}"
    return None


def parse_positions(xml_bytes: bytes) -> list[dict]:
    ns = {"n": "http://www.sec.gov/edgar/document/thirteenf/informationtable"}
    root = ET.fromstring(xml_bytes)
    rows = []
    for it in root.findall("n:infoTable", ns):
        def t(tag, d=None):
            el = it.find(f"n:{tag}", ns)
            return el.text.strip() if el is not None and el.text else d
        sh = it.find("n:shrsOrPrnAmt/n:sshPrnamt", ns)
        rows.append({
            "name": t("nameOfIssuer"), "cusip": t("cusip"),
            "value": int(t("value", "0")), "shares": int(sh.text) if sh is not None else 0,
            "putCall": t("putCall"),
        })
    # 同一 CUSIP 的同类型合并(期权常拆成多行申报);正股与期权不能合并
    agg: dict[tuple, dict] = {}
    for r in rows:
        a = agg.setdefault((r["cusip"], r["putCall"]), {
            "ticker": CUSIP_MAP.get(r["cusip"], r["cusip"]), "name": r["name"],
            "type": {"Call": "Call", "Put": "Put(看空)"}.get(r["putCall"], "股票"), "value": 0, "shares": 0,
        })
        a["value"] += r["value"]
        a["shares"] += r["shares"]
    return sorted(agg.values(), key=lambda x: -x["value"])


def summarize(positions: list[dict]) -> dict:
    def value(kind: str) -> int:
        return sum(p["value"] for p in positions if p["type"] == kind)
    return {"total_value": sum(p["value"] for p in positions), "n_positions": len(positions),
            "stock_value": value("股票"), "call_notional": value("Call"), "put_notional": value("Put(看空)")}


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    new_filing = False
    for f in FUNDS:
        out_path = OUT_DIR / f"{f['slug']}.json"
        old = {}
        if out_path.exists():
            try:
                old = json.loads(out_path.read_text())
            except Exception:  # noqa: BLE001
                pass
        meta = latest_13f(f["cik"])
        if not meta:
            print(f"{f['name']}: 无 13F-HR")
            continue
        url = info_table_url(f["cik"], meta["accession"])
        if not url:
            print(f"{f['name']}: 找不到 info table", file=sys.stderr)
            continue
        positions = parse_positions(get(url))
        unmapped = {p["ticker"]: p["name"] for p in positions if ":" not in p["ticker"]}
        if unmapped:
            print(f"::warning::{f['name']} 的 13F 有 {len(unmapped)} 个 CUSIP 没有对照代码,请补进 CUSIP_MAP: {unmapped}")
        doc = {
            "fund": f["name"], "manager": f["manager"], "cik": f["cik"],
            "source": "SEC 13F-HR", "accession": meta["accession"],
            "asof": meta["asof"], "filed": meta["filed"],
            "note": "13F 为季度披露+最多45天延迟,仅含美股多头与期权,不含空头/现金/非美仓位。期权金额是名义金额(标的市值),不是投入的成本。",
            "positions": positions,
            "summary": summarize(positions),
            "unmapped": unmapped,
        }
        out_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
        is_new = old.get("accession") != meta["accession"]
        new_filing |= is_new
        print(f"{f['name']}: {'新披露' if is_new else '无新披露,重新整理'} {meta['asof']}(filed {meta['filed']},{len(positions)} 仓位)")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as fh:
            fh.write(f"new_filing={'true' if new_filing else 'false'}\n")
    return 0  # 始终成功;内容没变时发布步骤不会产生提交


if __name__ == "__main__":
    raise SystemExit(main())
