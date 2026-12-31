// feed 里的中文说明:有结构化字段时按当前语言重新拼句,没有时原样显示。
import assert from "node:assert/strict";
import test from "node:test";

import { eventText, methodText } from "../../../lib/feedText.ts";
import { translate } from "../../../lib/i18n/index.ts";

const en = (key, params) => translate("en", key, params);
const zh = (key, params) => translate("zh", key, params);

test("盘中事件:有 kind 时按语言拼句,旧数据原样显示", () => {
  const move = { symbol: "US:A", type: "异动", detail: "5分钟 +1.20%", price: 10, kind: "move", value: 1.2 };
  assert.equal(eventText(en, move), "+1.20% in 5 min");
  assert.equal(eventText(zh, move), "5分钟 +1.20%");                     // 与 Python 写的中文一致
  assert.equal(eventText(en, { ...move, kind: "low", value: 9.5 }), "new intraday low 9.5");
  const old = { symbol: "US:A", type: "新高", detail: "刷新当日高点 12", price: 12 };
  assert.equal(eventText(en, old), "刷新当日高点 12");
});

test("方法论:结构化字段生成与 Python 相同的中文,英文按词典", () => {
  const m = {
    td9: "下行7(防衰竭)", week52: "距高 -12.5% · 40分位", supertrend: "空头·已 5 根", chan: "下行笔，在最近中枢下方，有显著背驰",
    data: { td9: { dir: "down", count: 7 }, week52: { from_high_pct: -12.5, percentile: 40 },
            supertrend: { dir: "down", flip_bars: 5 }, chan: { stroke: "down", zone: "below", divergence: true } },
  };
  const z = methodText(zh, m);
  assert.deepEqual(z, { td9: m.td9, week52: m.week52, supertrend: m.supertrend, chan: m.chan });
  const e = methodText(en, m);
  assert.equal(e.td9, "down 7 (watch for exhaustion)");
  assert.equal(e.week52, "-12.5% from high · 40th pctile");
  assert.equal(e.supertrend, "bearish·5 bars");
  assert.equal(e.chan, "down stroke, below last pivot, significant divergence");
  // 2026-12-31 以前的解读还在用旧的中枢取值
  assert.equal(methodText(en, { data: { chan: { stroke: "up", zone: "upper", divergence: false } } }).chan, "up stroke, near pivot top, no significant divergence");
});

test("方法论:某项没有结论时不显示,没有结构化字段的旧解读显示原文", () => {
  const m = { td9: "样本不足", chan: "缠论近似: 样本不足", data: { td9: null, chan: null } };
  assert.deepEqual(methodText(en, m), { td9: undefined, week52: undefined, supertrend: undefined, chan: undefined });
  assert.equal(methodText(en, { td9: "上行3" }).td9, "上行3");
});
