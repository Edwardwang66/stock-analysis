"""13F 解析:正股与期权分开、CUSIP 对照、是否新披露。金额取自 Situational Awareness LP 2026 年第一、三季度的真实申报。"""
import json

import pytest

from stock_core.feed import contracts
from stock_core.jobs import funds_13f

NVDA_Q1 = [("NVIDIA CORPORATION", "67066G104", 497912, 2855, None), ("NVIDIA CORPORATION", "67066G104", 1568257120, 8992300, "Put")]
Q3 = [("SANDISK CORP", "80004C200", 104393400, 60000, "Call"), ("SANDISK CORP", "80004C200", 78295050, 45000, "Call"),
      ("SHARONAI HOLDINGS INC", "778920306", 440673870, 8070950, None), ("FERMI INC", "314911108", 11248691, 2671898, None),
      ("ROUNDHILL ETF TRUST", "77926X320", 33198000, 550000, "Call"), ("NEBIUS GROUP N.V.", "N97284108", 51893600, 220000, "Call")]


def info_table(rows) -> bytes:
    body = "".join(
        f"<infoTable><nameOfIssuer>{name}</nameOfIssuer><cusip>{cusip}</cusip><value>{value}</value>"
        f"<shrsOrPrnAmt><sshPrnamt>{shares}</sshPrnamt></shrsOrPrnAmt>{f'<putCall>{kind}</putCall>' if kind else ''}</infoTable>"
        for name, cusip, value, shares, kind in rows)
    return f'<informationTable xmlns="http://www.sec.gov/edgar/document/thirteenf/informationtable">{body}</informationTable>'.encode()


def test_a_put_is_not_added_to_the_stock_position():
    """NVDA 只有 49.8 万美元正股,看空期权名义 15.7 亿;原来合成一行「Put+股票」$1,568,755,032。"""
    rows = funds_13f.parse_positions(info_table(NVDA_Q1))
    assert [(r["type"], r["value"], r["shares"]) for r in rows] == [("Put(看空)", 1568257120, 8992300), ("股票", 497912, 2855)]
    assert funds_13f.summarize(rows) == {
        "total_value": 1568755032, "n_positions": 2, "stock_value": 497912, "call_notional": 0, "put_notional": 1568257120}


def test_lines_of_the_same_kind_are_merged_and_mapped():
    rows = funds_13f.parse_positions(info_table(Q3))
    assert [(r["ticker"], r["type"], r["value"]) for r in rows] == [
        ("US:SHAZ", "股票", 440673870), ("US:SNDK", "Call", 182688450), ("US:NBIS", "Call", 51893600),
        ("US:DRAM", "Call", 33198000), ("US:FRMI", "股票", 11248691)]


@pytest.fixture()
def run(monkeypatch, tmp_path):
    """用给定的申报跑一次任务,返回 (输出文件, 步骤输出)。"""
    monkeypatch.setattr(funds_13f, "OUT_DIR", tmp_path / "funds")
    monkeypatch.setattr(funds_13f, "info_table_url", lambda cik, accession: "https://sec.example/info.xml")

    def go(accession, rows):
        output = tmp_path / "output"
        output.write_text("")
        monkeypatch.setenv("GITHUB_OUTPUT", str(output))
        monkeypatch.setattr(funds_13f, "latest_13f", lambda cik: {"accession": accession, "filed": "2026-11-14", "asof": "2026-09-30"})
        monkeypatch.setattr(funds_13f, "get", lambda url: info_table(rows))
        assert funds_13f.main() == 0
        return json.loads((tmp_path / "funds" / "situational-awareness.json").read_text()), output.read_text().strip()
    return go


def test_unmapped_cusips_are_reported(run, capsys, tmp_path):
    doc, _ = run("0002045724-26-000011", Q3 + [("SOME NEW CO", "999999999", 1000, 10, None)])
    assert doc["unmapped"] == {"999999999": "SOME NEW CO"}
    log = capsys.readouterr().out
    assert "::warning::" in log and "999999999" in log
    assert next(r for r in contracts.check_feed(str(tmp_path)) if r["family"] == "fund-holdings") == {"family": "fund-holdings", "checked": 1, "failed": []}


def test_same_filing_is_parsed_again_but_is_not_a_new_disclosure(run, monkeypatch):
    """补了对照表不必等下一季才生效;但同一份申报不能再当成新披露去开 Issue。"""
    monkeypatch.setitem(funds_13f.CUSIP_MAP, "778920306", "778920306")
    first, output = run("0002045724-26-000011", Q3)
    assert first["unmapped"] and output == "new_filing=true"
    monkeypatch.setitem(funds_13f.CUSIP_MAP, "778920306", "US:SHAZ")
    again, output = run("0002045724-26-000011", Q3)
    assert again["unmapped"] == {} and again["positions"][0]["ticker"] == "US:SHAZ" and output == "new_filing=false"
