"""SEC EDGAR:请求头,以及从 companyfacts 里取一份口径一致的财报摘录。

SEC 对不带邮箱的 User-Agent 返回 403,并要求填可联系的地址。默认值是占位地址(能通过,但不是真实联系方式);
在仓库 Secret `SEC_CONTACT_EMAIL` 里填真实邮箱即可替换,邮箱不进公开仓库。GitHub noreply 地址实测会被 403。
"""
from __future__ import annotations

import json
import math
import os
import time
import urllib.error
import urllib.request
from collections import Counter
from datetime import date
from functools import lru_cache

PLACEHOLDER_EMAIL = "admin@example.com"

ANNUAL_FORMS = ("10-K", "10-KT", "20-F", "40-F")
FORMS = ("10-Q", "10-QT", *ANNUAL_FORMS)   # 修订版带 /A 后缀
MAX_AGE_DAYS = 500   # 只交年报的公司最多晚这么久;再旧就当作没有,不拿来说明现状
# 每个指标可能用到的科目,us-gaap 与 ifrs-full 混排;除营收外按顺序取第一个有值的
CONCEPTS = {
    "revenue": ("RevenuesNetOfInterestExpense", "Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax",
                "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet", "Revenue", "RevenueFromContractsWithCustomers"),
    "net_income": ("NetIncomeLoss", "NetIncomeLossAvailableToCommonStockholdersBasic", "ProfitLossAttributableToOwnersOfParent", "ProfitLoss"),
    "eps_diluted": ("EarningsPerShareDiluted", "EarningsPerShareBasicAndDiluted", "DilutedEarningsLossPerShare",
                    "IncomeLossFromContinuingOperationsPerDilutedShare", "EarningsPerShareBasic", "BasicEarningsLossPerShare"),
    "gross_profit": ("GrossProfit",),
    "operating_cash_flow": ("NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
                            "CashFlowsFromUsedInOperatingActivities"),
    "assets": ("Assets",),
    "liabilities": ("Liabilities",),
    "equity": ("StockholdersEquity", "EquityAttributableToOwnersOfParent", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest", "Equity"),
}
HEADLINE = ("revenue", "net_income", "eps_diluted")
INSTANT = ("assets", "liabilities", "equity")   # 时点科目,没有起始日
LENGTH_ZH = {3: "单季", 6: "半年累计", 9: "前九个月累计", 12: "全年"}


def user_agent() -> dict:
    email = (os.environ.get("SEC_CONTACT_EMAIL") or "").strip()
    if "@" not in email or " " in email:
        email = PLACEHOLDER_EMAIL
    return {"User-Agent": f"stock-analysis-dashboard {email}"}


def _get(url: str) -> dict:
    for wait in (2, 8, None):   # 共用的出口 IP 常被 SEC 限流(429),等一会就恢复
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=user_agent()), timeout=30) as resp:
                return json.loads(resp.read())
        except urllib.error.HTTPError as exc:
            if exc.code != 429 or wait is None:
                raise
            time.sleep(wait)


@lru_cache(maxsize=1)
def _cik_table() -> dict[str, str]:
    return {row["ticker"].upper(): f"{int(row['cik_str']):010d}" for row in _get("https://www.sec.gov/files/company_tickers.json").values()}


def company_financials(ticker: str, splits: list[dict] = ()) -> dict | None:
    """美股代码 → financials() 的结果;没有 XBRL 财报的(ETF、基金等)返回 None,其他错误向上抛。splits 见 _rows。"""
    cik = _cik_table().get(ticker.upper())
    if not cik:
        return None
    try:
        return financials(_get(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"), splits=splits)
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        raise


def filing_url(cik: str, accession: str) -> str:
    return f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{accession.replace('-', '')}/"


def yoy_pct(item: dict) -> float | None:
    """同比百分比;有一期不为正时算出来的百分比没有意义,返回 None。"""
    value, prev = item["value"], item["prev"]
    return round((value / prev - 1) * 100, 1) if prev and prev > 0 and value > 0 else None


def _days(a: str, b: str) -> int:
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def _months(start: str, end: str) -> int:
    days = _days(start, end)
    return 3 if days <= 125 else 6 if days <= 215 else 9 if days <= 310 else 12


def _rows(facts: dict, splits: list[dict] = ()) -> list[dict]:
    """摊平成 {metric, rank, unit, start, end, val, accn, form, filed};时点科目的 start 为 None。

    申报之后才拆的股(splits,[{date, ratio}]),每股收益还按拆股前的股数写,这里换算成与现在的股价同一口径。
    """
    spaces = [ns for name, ns in (facts.get("facts") or {}).items() if name in ("us-gaap", "ifrs-full")]
    out = []
    for metric, concepts in CONCEPTS.items():
        for rank, concept in enumerate(concepts):
            for ns in spaces:
                for unit, values in ((ns.get(concept) or {}).get("units") or {}).items():
                    out += [{"metric": metric, "rank": rank, "unit": unit, "start": None, **v} for v in values
                            if v.get("form", "").removesuffix("/A") in FORMS and v["end"] <= v["filed"] and v.get("val") is not None]
    for r in out:
        ratio = math.prod(s["ratio"] for s in splits if s["date"] > r["filed"])
        if r["metric"] == "eps_diluted" and ratio != 1:
            r["val"] = round(r["val"] / ratio, 4)
    return out


def _value(rows: list[dict], metric: str, start: str | None, end: str, currency: str) -> float | None:
    """某个指标在一个报告期的取值。"""
    unit = f"{currency}/shares" if metric == "eps_diluted" else currency
    hits = [r for r in rows if r["metric"] == metric and r["unit"] == unit and r["end"] == end
            and (r["start"] is None if start is None else r["start"] is not None and abs(_days(r["start"], start)) <= 5)]
    if not hits:
        return None
    if metric == "revenue" and min(r["rank"] for r in hits) > 0:
        return max(r["val"] for r in hits)   # 几个营收科目并存时,小的是其中一部分(如租金、手续费另列)
    best = min(r["rank"] for r in hits)
    return max((r for r in hits if r["rank"] == best), key=lambda r: r["filed"])["val"]


def _period(rows: list[dict], start: str, end: str, accn: str, metrics) -> dict:
    """一份申报里的一个报告期 → schema 里的 FilingPeriod,每个指标带上年同期。"""
    filing = [r for r in rows if r["accn"] == accn]
    currency = Counter(r["unit"] for r in filing if "/" not in r["unit"]).most_common(1)[0][0]
    length = _days(start, end)
    year_ago = [r for r in rows if 350 <= _days(r["end"], end) <= 380
                and (r["start"] is None or abs(_days(r["start"], r["end"]) - length) <= 10)]
    values = {}
    for metric in metrics:
        value = _value(filing, metric, None if metric in INSTANT else start, end, currency)
        if value is None:
            continue
        prev = None
        for pool in ([r for r in year_ago if r["accn"] == accn], year_ago):   # 本期申报里重述过的数优先
            spans = sorted({(r["end"], r["start"]) for r in pool if r["metric"] == metric and (r["start"] is None) == (metric in INSTANT)},
                           key=lambda span: span[0], reverse=True)
            prev = next((v for e, s in spans if (v := _value(pool, metric, s, e, currency)) is not None), None)
            if prev is not None:
                break
        values[metric] = {"value": value, "prev": prev}
    head = filing[0]
    return {"form": head["form"], "filed": head["filed"], "accession": accn, "period_start": start, "period_end": end,
            "months": _months(start, end), "currency": currency, "values": values}


def _latest(rows: list[dict], metrics, annual: bool = False) -> dict | None:
    """最近一个报告期:先选期末最晚的申报,再选其中覆盖指标最多、同样多时最短的期间(单季优先于年初至今累计)。"""
    covered: dict[tuple, set] = {}
    for r in rows:
        if (r["metric"] in HEADLINE and r["start"] and _days(r["start"], r["end"]) > 45
                and (not annual or r["form"].removesuffix("/A") in ANNUAL_FORMS and _months(r["start"], r["end"]) == 12)):
            covered.setdefault((r["end"], r["accn"], r["filed"], r["start"]), set()).add(r["metric"])
    if not covered:
        return None
    last = max(key[0] for key in covered)
    end, accn, _, start = max((key for key in covered if key[0] == last),
                              key=lambda key: (len(covered[key]), -_days(key[3], key[0]), key[2]))
    return _period(rows, start, end, accn, metrics)


def financials(facts: dict, today: date | None = None, splits: list[dict] = ()) -> dict | None:
    """companyfacts → {cik, entity, latest, annual};没有可用的近期申报时返回 None。

    同一家公司的不同科目会停在不同年份(改过标签),所以先定下一份申报和一个报告期,所有数字都从里面取;
    那一期没有的指标就不写,不拿旧年份的数顶上。
    """
    rows = _rows(facts, splits)
    latest = _latest(rows, (*HEADLINE, "gross_profit"))
    if not latest or ((today or date.today()) - date.fromisoformat(latest["period_end"])).days > MAX_AGE_DAYS:
        return None
    out = {"cik": f"{int(facts['cik']):010d}", "entity": facts.get("entityName") or "", "latest": latest}
    if annual := _latest(rows, tuple(CONCEPTS), annual=True):
        out["annual"] = annual
    for period in (latest, annual):
        if period and period["form"].startswith(("20-F", "40-F")):
            period["values"].pop("eps_diluted", None)   # 按普通股计,和 ADS 的价格对不上
    return out if latest["values"] else None
