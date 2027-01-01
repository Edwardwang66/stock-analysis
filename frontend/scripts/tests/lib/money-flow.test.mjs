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

test("合计不超过日线,大单可能是真的,不动;没有日线可对照时也不动", () => {
  const bars = minutes(DAY);
  for (const reference of [daily(8000), daily(0), []]) assert.deepEqual(volumes(dampSpikes(bars, reference)), DAY);
});

test("盘中的日线量可能旧了几分钟:超出一成以内不算毛刺,走完的日子超出就算", () => {
  // 2026-12-09 AVGO:18:00 取的日线,18:04 重取分钟线,合计变成日线的 1.002 倍,17:30 那笔真的大单被压掉,主力净额由负变正
  const bars = minutes(DAY), live = (bars.at(-1).time + 240) * 1000, closed = live + 3600_000;   // 合计 7220
  const changed = (volume, now) => dampSpikes(bars, daily(volume), now).some((b, i) => b !== bars[i]);
  assert.deepEqual([changed(7000, live), changed(7000, closed), changed(6000, live)], [false, true, true]);
  assert.equal(changed(7219, closed), false);   // 美股半日市的日线量就是分钟量的合计,只差几股
});

test("按天分开算:只压超出的那一天,前后几根不跨天取", () => {
  const next = OPEN + 86400;
  const bars = [...minutes(DAY), ...minutes(DAY, next)];
  const out = volumes(dampSpikes(bars, [...daily(8000), ...daily(3000, next)]));
  assert.deepEqual(out, [...DAY, 900, 100, 120, 105, 110, 90, 100, 0, 800]);
  assert.deepEqual(volumes(dampSpikes(minutes([5000, 100, 6000]), daily(1))), [5000, 100, 6000]);   // 首末两根不算毛刺
});
