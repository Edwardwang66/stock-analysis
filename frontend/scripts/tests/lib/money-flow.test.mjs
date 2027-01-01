// 资金流估算:分钟成交量里的毛刺要压掉,真的大单不动。
import assert from "node:assert/strict";
import test from "node:test";

import { computeMoneyFlow, dampSpikes } from "../../../lib/moneyflow.ts";

const OPEN = Date.parse("2026-12-31T14:30:00Z") / 1000;
/** 一天的 5 分钟线,价格一路涨;start 是当天第一根的时间。 */
const minutes = (volumes, start = OPEN) => volumes.map((volume, i) => ({ time: start + i * 300, open: 100 + i, high: 101 + i, low: 99 + i, close: 100.5 + i, volume }));
const daily = (volume, start = OPEN) => [{ time: start, open: 1, high: 1, low: 1, close: 1, volume }];
const volumes = (bars) => bars.map((b) => b.volume);
const DAY = [900, 100, 120, 5000, 110, 90, 100, 0, 800];   // 首末两根是集合竞价,第四根是毛刺,倒数第二根没有成交

test("分钟量合计超过日线的那天,突出的那根按前后的中位数计,其余不动", () => {
  const bars = minutes(DAY);
  assert.deepEqual(volumes(dampSpikes(bars, daily(3000))), [900, 100, 120, 105, 110, 90, 100, 0, 800]);
  assert.deepEqual(volumes(bars), DAY);   // 不改传进来的数组
  const { inflow } = computeMoneyFlow(dampSpikes(bars, daily(3000)));
  assert.ok(inflow < computeMoneyFlow(bars).inflow / 2);
});

test("合计不超过日线,大单可能是真的,不动;没有日线可对照时按异常处理", () => {
  const bars = minutes(DAY);
  assert.deepEqual(volumes(dampSpikes(bars, daily(8000))), DAY);
  assert.deepEqual(volumes(dampSpikes(bars, [])), [900, 100, 120, 105, 110, 90, 100, 0, 800]);
});

test("按天分开算:只压超出的那一天,前后几根不跨天取", () => {
  const next = OPEN + 86400;
  const bars = [...minutes(DAY), ...minutes(DAY, next)];
  const out = volumes(dampSpikes(bars, [...daily(8000), ...daily(3000, next)]));
  assert.deepEqual(out, [...DAY, 900, 100, 120, 105, 110, 90, 100, 0, 800]);
  assert.deepEqual(volumes(dampSpikes(minutes([5000, 100, 6000]), daily(1))), [5000, 100, 6000]);   // 首末两根不算毛刺
});
