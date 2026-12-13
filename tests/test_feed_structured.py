"""feed 里给界面翻译用的结构化字段:与中文说明同源、符合 schema。"""
import math

from stock_core.feed import contracts
from stock_core.jobs import stock_notes as sn


def series(n=260, drift=0.4, wave=6.0):
    closes = [100 + i * drift + wave * math.sin(i / 7) for i in range(n)]
    return {"closes": closes, "highs": [c + 1 for c in closes], "lows": [c - 1 for c in closes], "price": closes[-1]}


def test_structured_methodology_matches_the_chinese_text():
    fields = sn._methodology_fields(series(), rs=88)
    data = fields["data"]
    assert data["td9"] is None or fields["td9"].startswith({"up": "上行", "down": "下行"}[data["td9"]["dir"]] + str(data["td9"]["count"]))
    assert fields["week52"] == f"距高 {data['week52']['from_high_pct']:.1f}% · {data['week52']['percentile']}分位"
    st = data["supertrend"]
    assert fields["supertrend"].startswith("多头" if st["dir"] == "up" else "空头")
    assert (f"约 {st['flip_bars']} 个交易日前翻转" in fields["supertrend"]) if st["flip_bars"] else "未见近端翻转" in fields["supertrend"]
    chan = data["chan"]
    assert fields["chan"].startswith(sn._STROKE_ZH[chan["stroke"]] + "，" + sn._ZONE_ZH[chan["zone"]])
    assert ("有背驰迹象" in fields["chan"]) == chan["divergence"]
    assert fields["rs"] == 88


def test_short_series_gives_nulls():
    fields = sn._methodology_fields({"closes": [1.0, 2.0], "highs": [], "lows": [], "price": 2.0})
    assert fields["data"]["supertrend"] is None and fields["data"]["chan"] is None
    assert "样本不足" in fields["chan"]


def test_note_with_structured_methodology_passes_the_schema(tmp_path):
    note = {"symbol": "US:T", "date": "2026-12-13", "stance": "中性", "thesis": "…", "view": "…",
            "methodology": sn._methodology_fields(series())}
    import json
    path = tmp_path / "stock-notes" / "US-T.json"
    path.parent.mkdir()
    path.write_text(json.dumps(note, ensure_ascii=False), encoding="utf-8")
    result = {r["family"]: r for r in contracts.check_feed(str(tmp_path))}["stock-note"]
    assert result == {"family": "stock-note", "checked": 1, "failed": []}
