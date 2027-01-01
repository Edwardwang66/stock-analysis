"""SEC 请求头(默认占位邮箱,可由环境变量换成真实邮箱)与财报摘录。样例按真实申报的形状缩写,不访问网络。"""
from datetime import date

import pytest

from stock_core import sec
from stock_core.feed import contracts


def test_default_user_agent_uses_placeholder(monkeypatch):
    monkeypatch.delenv("SEC_CONTACT_EMAIL", raising=False)
    assert sec.user_agent() == {"User-Agent": "stock-analysis-dashboard admin@example.com"}


def test_contact_email_overrides_placeholder(monkeypatch):
    monkeypatch.setenv("SEC_CONTACT_EMAIL", "  owner@example.org ")
    assert sec.user_agent()["User-Agent"] == "stock-analysis-dashboard owner@example.org"


def test_malformed_contact_email_falls_back(monkeypatch):
    for bad in ("", "not-an-email", "a b@example.org"):
        monkeypatch.setenv("SEC_CONTACT_EMAIL", bad)
        assert sec.user_agent()["User-Agent"].endswith("admin@example.com")


TODAY = date(2026, 12, 31)


def row(start, end, val, accn="q3", form="10-Q", filed="2026-10-30"):
    return {**({"start": start} if start else {}), "end": end, "val": val, "accn": accn, "form": form, "filed": filed}


def company(**concepts):
    """科目名 → 若干行;每股科目的单位是 USD/shares。"""
    return {"cik": 1679788, "entityName": "Test Inc", "facts": {"us-gaap": {
        name: {"units": {"USD/shares" if "PerShare" in name else "USD": rows}} for name, rows in concepts.items()}}}


Q3, Q3_LAST = ("2026-07-01", "2026-09-30"), ("2025-07-01", "2025-09-30")
YTD, YTD_LAST = ("2026-01-01", "2026-09-30"), ("2025-01-01", "2025-09-30")


def values(period):
    return {k: (v["value"], v["prev"]) for k, v in period["values"].items()}


def test_a_10q_uses_the_single_quarter_not_the_year_to_date_total():
    # COIN 2026 年三季度:单季盈利、前九个月累计亏损,两行的申报日与期末相同
    out = sec.financials(company(
        Revenues=[row(*Q3, 1216), row(*YTD, 4100), row(*Q3_LAST, 1869), row(*YTD_LAST, 5400)],
        NetIncomeLoss=[row(*YTD, -35), row(*Q3, 719), row(*Q3_LAST, 433), row(*YTD_LAST, 1900)],
        EarningsPerShareDiluted=[row(*YTD, -0.13), row(*Q3, 2.51), row(*Q3_LAST, 1.5)],
    ), TODAY)
    latest = out["latest"]
    assert (latest["period_start"], latest["period_end"], latest["months"]) == (*Q3, 3)
    assert values(latest) == {"revenue": (1216, 1869), "net_income": (719, 433), "eps_diluted": (2.51, 1.5)}
    assert "annual" not in out


def test_a_company_that_only_reports_cumulative_figures_is_labelled_as_such():
    out = sec.financials(company(Revenues=[row(*YTD, 4100)], NetIncomeLoss=[row(*YTD, -35)]), TODAY)
    assert out["latest"]["months"] == 9 and sec.LENGTH_ZH[9] == "前九个月累计"


def test_figures_never_come_from_an_older_filing_or_a_partial_revenue_line():
    out = sec.financials(company(
        # 营收取总额,不取其中的合同收入分项(AMT:6.3 亿对 82.7 亿)
        RevenueFromContractWithCustomerExcludingAssessedTax=[row(*Q3, 203)],
        Revenues=[row(*Q3, 2785)],
        # 这个科目 2014 年以后就不用了(MA 的净利),最新申报里换成了另一个
        NetIncomeLoss=[row("2014-01-01", "2014-03-31", 870, "old", filed="2014-05-01")],
        ProfitLoss=[row(*Q3, 4628)],
    ), TODAY)
    assert values(out["latest"]) == {"revenue": (2785, None), "net_income": (4628, None)}
    missing = sec.financials(company(Revenues=[row(*Q3, 1)], EarningsPerShareBasic=[row("2013-01-01", "2013-03-31", 3035, "old", filed="2013-05-01")]), TODAY)
    assert "eps_diluted" not in missing["latest"]["values"]


def test_proxy_statements_are_not_financial_statements():
    # META、V 的最新一条净利来自股东大会文件(DEF 14A)
    out = sec.financials(company(NetIncomeLoss=[row(*Q3, 9860), row("2025-01-01", "2025-12-31", 60458, "proxy", "DEF 14A", "2026-12-20")]), TODAY)
    assert out["latest"]["form"] == "10-Q" and values(out["latest"]) == {"net_income": (9860, None)}


def test_fiscal_year_end_reports_the_full_year_and_balance_sheet_items():
    year, last = ("2025-09-28", "2026-09-26"), ("2024-09-29", "2025-09-27")
    k = dict(accn="k", form="10-K", filed="2026-10-30")
    out = sec.financials(company(
        Revenues=[row(*year, 478, **k), row(*last, 416, **k)], NetIncomeLoss=[row(*year, 132, **k), row(*last, 112, **k)],
        Assets=[row(None, "2026-09-26", 400, **k), row(None, "2025-09-27", 359, **k)],
        StockholdersEquity=[row(None, "2026-09-26", 90, **k)],
    ), TODAY)
    assert out["latest"]["months"] == out["annual"]["months"] == 12
    assert "assets" not in out["latest"]["values"]
    assert values(out["annual"]) == {"revenue": (478, 416), "net_income": (132, 112), "assets": (400, 359), "equity": (90, None)}


def test_trailing_twelve_month_columns_in_a_10q_are_not_annual_reports():
    # AMZN 的 10-Q 里另有一列滚动 12 个月
    out = sec.financials(company(
        NetIncomeLoss=[row(*Q3, 20685), row("2025-10-01", "2026-09-30", 134780),
                       row("2025-01-01", "2025-12-31", 77670, "k", "10-K", "2026-02-05")]), TODAY)
    assert out["annual"]["period_end"] == "2025-12-31" and values(out["annual"])["net_income"] == (77670, None)


def test_foreign_annual_filers_keep_their_currency_and_drop_ordinary_share_eps():
    f = dict(accn="f", form="20-F", filed="2026-06-20")
    facts = company()
    facts["facts"]["us-gaap"] = {
        "Revenues": {"units": {"CNY": [row("2025-04-01", "2026-03-31", 1023, **f)], "USD": [row("2025-04-01", "2026-03-31", 141, **f)]}},
        "NetIncomeLoss": {"units": {"CNY": [row("2025-04-01", "2026-03-31", 103, **f)]}},
        "EarningsPerShareDiluted": {"units": {"CNY/shares": [row("2025-04-01", "2026-03-31", 5.5, **f)]}},
    }
    latest = sec.financials(facts, TODAY)["latest"]
    assert latest["currency"] == "CNY" and values(latest) == {"revenue": (1023, None), "net_income": (103, None)}


def test_long_overdue_filings_count_as_no_data():
    old = dict(accn="f", form="20-F", filed="2025-06-20")
    assert sec.financials(company(Revenues=[row("2024-04-01", "2025-03-31", 19, **old)]), TODAY) is None
    assert sec.financials({"cik": 1, "facts": {}}, TODAY) is None


@pytest.mark.parametrize("value,prev,expected", [(110, 100, 10.0), (-5, 100, None), (5, -100, None), (5, None, None), (0, 100, None)])
def test_yoy_needs_two_positive_periods(value, prev, expected):
    assert sec.yoy_pct({"value": value, "prev": prev}) == expected


def test_output_matches_the_note_schema(tmp_path):
    import json
    note = {"symbol": "US:T", "date": "2026-12-31", "session": "2026-12-31", "stance": "中性", "thesis": "…", "view": "…",
            "financials": sec.financials(company(Revenues=[row(*Q3, 1216), row(*Q3_LAST, 1869)]), TODAY)}
    (tmp_path / "stock-notes").mkdir()
    (tmp_path / "stock-notes" / "US-T.json").write_text(json.dumps(note, ensure_ascii=False), encoding="utf-8")
    result = {r["family"]: r for r in contracts.check_feed(str(tmp_path))}["stock-note"]
    assert result == {"family": "stock-note", "checked": 1, "failed": []}


def test_filing_url_points_at_the_document_folder():
    assert sec.filing_url("0001045810", "0001045810-26-000101") == "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/"


def test_eps_filed_before_a_split_is_restated_to_todays_share_count():
    # SNDK 2026-11-20 一拆八,三季报 10-30 就交了:每股收益还是拆股前的
    facts = company(EarningsPerShareDiluted=[row(*Q3, 52.6), row(*Q3_LAST, 0.75)], NetIncomeLoss=[row(*Q3, 7_700_000_000)])
    split = [{"date": "2026-11-20", "ratio": 8.0}]
    assert values(sec.financials(facts, TODAY, split)["latest"]) == {"eps_diluted": (6.575, 0.0938), "net_income": (7_700_000_000, None)}
    assert values(sec.financials(facts, TODAY, [{"date": "2026-10-20", "ratio": 8.0}])["latest"])["eps_diluted"] == (52.6, 0.75)   # 拆股在申报之前,已经换算过
