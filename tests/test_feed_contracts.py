"""feed 结构契约:schema 本身合法、家族清单完整、校验能发现写错的字段。"""
import json
import pathlib

import pytest
from jsonschema import Draft202012Validator

from stock_core.feed import contracts

SCHEMA_DIR = pathlib.Path(contracts.SCHEMA_DIR)
FAMILIES = contracts.families()


def write(root: pathlib.Path, rel: str, data) -> None:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


def test_every_schema_is_listed_once_and_valid():
    listed = [f["schema"] for f in FAMILIES]
    on_disk = sorted(p.name for p in SCHEMA_DIR.glob("*.schema.json") if p.name != "report.schema.json")
    assert sorted(listed) == on_disk          # 报告的 schema 由 validate.py 单独使用
    assert len(set(listed)) == len(listed)
    for name in listed:
        schema = json.loads((SCHEMA_DIR / name).read_text(encoding="utf-8"))
        Draft202012Validator.check_schema(schema)
        assert schema["title"] and schema["$schema"].endswith("2020-12/schema")


def test_family_types_are_unique_and_patterns_do_not_overlap():
    types = [f["type"] for f in FAMILIES]
    assert len(set(types)) == len(types)
    patterns = [p for f in FAMILIES for p in f["files"]]
    assert len(set(patterns)) == len(patterns)
    assert {f["branch"] for f in FAMILIES} <= {"data", "live"}


def test_valid_documents_pass(tmp_path):
    write(tmp_path, "watchlist.json", {"version": 1, "updated_at": "2026-12-10T00:00:00Z", "symbols": ["US:NVDA"]})
    write(tmp_path, "screener/2026-12-09.json", {
        "date": "2026-12-09", "generated_at": "2026-12-09T22:30:00Z", "threshold": 80, "universe_size": 516,
        "scanned": 516, "count": 1, "note": "",
        "items": [{"symbol": "NVDA", "name": "NVIDIA", "indices": ["SPX"], "score": 85, "verdict": "强烈看多",
                   "price": 1.0, "change_pct": 0.1, "rsi14": 60.0, "bullish_signals": 7}]})
    write(tmp_path, "stock-notes/US-NVDA.json", {"symbol": "US:NVDA", "date": "2026-12-09", "stance": "中性",
                                                 "thesis": "…", "view": "…", "extra_field": 1})
    results = {r["family"]: r for r in contracts.check_feed(str(tmp_path))}
    assert results["watchlist"] == {"family": "watchlist", "checked": 1, "failed": []}
    assert results["screener-list"]["checked"] == 1 and not results["screener-list"]["failed"]
    assert results["stock-note"]["checked"] == 1 and not results["stock-note"]["failed"]   # 多出来的字段允许
    assert results["index"]["checked"] == 0                                                # 不存在的文件跳过


@pytest.mark.parametrize("rel,data,expect", [
    ("watchlist.json", {"version": 1, "updated_at": "x", "symbols": "US:NVDA"}, "symbols"),
    ("stock-notes/US-NVDA.json", {"symbol": "US:NVDA", "date": "2026-12-09", "thesis": "…", "view": "…"}, "stance"),
    ("screener/winrate.json", {"windows": {"d1": {"n": "3", "win_rate": None, "avg_ret": None}}}, "windows/d1/n"),
    ("signals/latest.json", {"updated_at": "x", "source_report": "r", "asof": "d", "n_long": 1, "n_short": 0,
                             "gross_leverage": 1, "net_exposure": 1,
                             "positions": [{"ticker": "A", "side": "BUY", "weight": 0.1}]}, "positions/0/side"),
])
def test_violations_are_reported_with_location(tmp_path, rel, data, expect):
    write(tmp_path, rel, data)
    failed = [f for r in contracts.check_feed(str(tmp_path)) for f in r["failed"]]
    assert len(failed) == 1 and failed[0]["file"] == rel
    assert any(expect in message for message in failed[0]["errors"])


def test_unreadable_json_is_a_violation(tmp_path):
    (tmp_path / "health.json").write_text("{not json", encoding="utf-8")
    failed = [f for r in contracts.check_feed(str(tmp_path)) for f in r["failed"]]
    assert failed and failed[0]["errors"][0].startswith("无法读取")


def test_audit_survives_without_jsonschema(monkeypatch, tmp_path):
    """没有 jsonschema 时审计记一条 warn,不能崩:崩溃会让 health.json 停更,watchdog 还会误开 critical Issue。"""
    import builtins
    import sys

    from stock_core.feed import audit

    real_import = builtins.__import__

    def fake_import(name, globals=None, locals=None, fromlist=(), level=0):
        if (name == "contracts" or "contracts" in (fromlist or ())) and level == 1:
            raise ModuleNotFoundError("No module named 'jsonschema'", name="jsonschema")
        return real_import(name, globals, locals, fromlist, level)

    monkeypatch.setattr(audit, "issues", [])
    monkeypatch.delitem(sys.modules, "stock_core.feed.contracts", raising=False)
    monkeypatch.setattr(builtins, "__import__", fake_import)
    audit.check_contracts()
    assert audit.issues == [{"level": "warn", "code": "schema-unavailable",
                             "message": "无法做结构校验(缺少依赖: jsonschema),本轮跳过"}]
