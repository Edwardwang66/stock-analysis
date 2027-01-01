// 个股页图表:末根 K 线跟价只改报价所属的那一根(数字取自 2026-12-30、12-31 的真实日线),各周期能选的区间。
import assert from "node:assert/strict";
import test from "node:test";

import { patchLastBar, quoteVsBar, rangesFor, usableRange } from "../../../components/symbol/helpers.ts";

const at = (iso) => Date.parse(iso) / 1000;
const bar = (time, open, high, low, close) => ({ time: at(time), open, high, low, close, volume: 1 });
const AAPL = [bar("2026-12-29T14:30:00Z", 344.31, 345.18, 341.63, 343.4), bar("2026-12-30T14:30:00Z", 342.28, 343.18, 338.12, 339.98)];

test("同一交易日:收盘跟价,最高最低随之扩展", () => {
  const next = patchLastBar(AAPL, { symbol: "US:AAPL", price: 344, session: "2026-12-30" }, "1d");
  assert.deepEqual(next.at(-1), { ...AAPL[1], high: 344, close: 344 });
  assert.equal(next[0], AAPL[0]);
  assert.equal(patchLastBar(AAPL, { symbol: "US:AAPL", price: 339.98, session: "2026-12-30" }, "1d"), AAPL); // 价格没变
  assert.equal(patchLastBar(AAPL, { symbol: "US:AAPL", price: 344, session: "2026-12-30" }, "1h"), AAPL);    // 小时线不跟价
  assert.deepEqual(patchLastBar([], { symbol: "US:AAPL", price: 344, session: "2026-12-30" }, "1d"), []);
});

test("新的一天开始后,新价不写进前一天;缓存里的旧报价也不写进新的一天", () => {
  assert.equal(patchLastBar(AAPL, { symbol: "US:AAPL", price: 345, session: "2026-12-31" }, "1d"), AAPL);
  assert.equal(quoteVsBar(AAPL[1], { symbol: "US:AAPL", price: 345, session: "2026-12-31" }, "1d"), 1);
  const opened = [...AAPL, bar("2026-12-31T14:30:00Z", 339.94, 340.22, 335.2, 335.26)];
  assert.equal(patchLastBar(opened, { symbol: "US:AAPL", price: 343.4, session: "2026-12-30" }, "1d"), opened);
  assert.equal(quoteVsBar(opened[2], { symbol: "US:AAPL", price: 343.4, session: "2026-12-30" }, "1d"), -1);
});

test("周线:本周内跟价,下周一起是新的一根", () => {
  const last = bar("2026-12-28T00:00:00Z", 1, 1, 1, 1);
  const side = (session) => quoteVsBar(last, { symbol: "HK:0700", price: 1, session }, "1wk");
  assert.deepEqual(["2026-12-25", "2026-12-28", "2027-01-01", "2027-01-04"].map(side), [-1, 0, 0, 1]);
});

test("小时线:股票最多两年,加密只有半年;超出的选择换成能取到的最长一档", () => {
  assert.deepEqual([rangesFor("US:AAPL", "1h"), rangesFor("CRYPTO:BTCUSDT", "1h")], [["6mo", "1y", "2y"], ["6mo"]]);
  assert.deepEqual(rangesFor("CRYPTO:BTCUSDT", "1wk"), ["6mo", "1y", "2y", "5y"]);
  assert.deepEqual([usableRange("US:AAPL", "1h", "5y"), usableRange("US:AAPL", "1h", "1y"), usableRange("CRYPTO:BTCUSDT", "1h", "2y"), usableRange("US:AAPL", "1d", "5y")],
    ["2y", "1y", "6mo", "5y"]);
});

test("加密按 UTC 零点换日;没有交易日的报价照旧跟价", (t) => {
  const today = bar("2026-12-31T00:00:00Z", 88000, 89000, 87000, 88500);
  const week = bar("2026-12-28T00:00:00Z", 88000, 89000, 87000, 88500);
  const btc = { symbol: "CRYPTO:BTCUSDT", price: 88600 };
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-31T23:59:59Z") });
  assert.deepEqual([quoteVsBar(today, btc, "1d"), quoteVsBar(week, btc, "1wk")], [0, 0]);
  t.mock.timers.setTime(Date.parse("2027-01-01T00:00:00Z"));
  assert.deepEqual([quoteVsBar(today, btc, "1d"), quoteVsBar(week, btc, "1wk")], [1, 0]);
  t.mock.timers.setTime(Date.parse("2027-01-04T00:00:00Z"));
  assert.equal(quoteVsBar(week, btc, "1wk"), 1);
  assert.equal(quoteVsBar(AAPL[1], { symbol: "US:AAPL", price: 345 }, "1d"), 0);
});
