// 指标的手算用例(只在前端展示、Python 侧没有对应实现的指标;两边都有的由 parity.test.mjs 对拍)。
import assert from "node:assert/strict";
import test from "node:test";

import { ema, kdj, pivotPoints, rsi, sma, superTrend, tdSetup, volumeRatio } from "../../../lib/indicators.ts";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("SMA / EMA:预热段为空,EMA 以前 p 根均值为种子", () => {
  assert.deepEqual(sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
  assert.deepEqual(ema([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  assert.deepEqual(ema([1, 2], 3), [null, null]);
});

test("RSI:单边上涨为 100,单边下跌为 0", () => {
  const up = Array.from({ length: 20 }, (_, i) => 100 + i);
  const down = Array.from({ length: 20 }, (_, i) => 100 - i);
  assert.equal(rsi(up, 14).at(-1), 100);
  near(rsi(down, 14).at(-1), 0);
  assert.equal(rsi(up, 14)[13], null);
});

test("TD9:连续 9 根收盘低于 4 根前记满买入九转,数满后重新计数", () => {
  const closes = Array.from({ length: 14 }, (_, i) => 100 - i);      // 第 5 根起每根都低于 4 根前
  const marks = tdSetup(closes.map((c) => c + 1), closes.map((c) => c - 1), closes);
  const buys = marks.filter((m) => m.side === "buy");
  assert.deepEqual(buys.map((m) => m.count), [1, 2, 3, 4, 5, 6, 7, 8, 9, 1]);
  assert.equal(buys[8].idx, 12);
  assert.ok(buys[8].perfected);                                       // 第 9 根低点低于第 6、7 根
  assert.ok(buys.slice(0, 9).every((m) => m.runMax === 9));
  assert.equal(buys[9].runMax, 1);
  assert.equal(marks.filter((m) => m.side === "sell").length, 0);
});

test("TD9:收盘与 4 根前相等时计数中断", () => {
  const closes = [10, 10, 10, 10, 9, 8, 7, 6, 9, 5];                  // 第 9 根(下标 8)等于 4 根前
  const counts = tdSetup(closes, closes, closes).filter((m) => m.side === "buy").map((m) => [m.idx, m.count]);
  assert.deepEqual(counts, [[4, 1], [5, 2], [6, 3], [7, 4], [9, 1]]);
});

test("SuperTrend:上涨段方向为多并画下轨,急跌后翻空", () => {
  const closes = [...Array.from({ length: 30 }, (_, i) => 100 + i * 2), ...Array.from({ length: 10 }, (_, i) => 150 - i * 8)];
  const { st, dir } = superTrend(closes.map((c) => c + 1), closes.map((c) => c - 1), closes);
  assert.equal(st[9], null);                                          // ATR 预热
  assert.equal(dir[29], 1);
  assert.ok(st[29] < closes[29]);
  assert.equal(dir.at(-1), -1);
  assert.ok(st.at(-1) > closes.at(-1));
});

test("KDJ / 量比 / 枢轴点", () => {
  assert.deepEqual(kdj([1], [1], [1], 9), { k: null, d: null, j: null });
  const flat = Array(12).fill(10);
  const k = kdj(flat, flat, flat, 9);                                 // 区间为 0 时 RSV 取 50
  near(k.k, 50); near(k.d, 50); near(k.j, 50);
  near(volumeRatio([...Array(20).fill(100), 250], 20), 2.5);
  assert.equal(volumeRatio(Array(20).fill(100), 20), null);
  assert.equal(volumeRatio([...Array(20).fill(100), 0], 20), null);          // 最新一根没有成交量,不是缩量到 0 倍
  assert.equal(volumeRatio([...Array(20).fill(100), 250000], 20), null);     // 上证收盘后当天的单位变了
  assert.deepEqual(pivotPoints(12, 8, 10), { P: 10, R1: 12, S1: 8, R2: 14, S2: 6 });
});
