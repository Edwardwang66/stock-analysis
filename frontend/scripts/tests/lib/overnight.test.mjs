// 隔夜异动与开盘修复。数值取自 2026-12-31 与 12-28 的真实要素包和日线收盘。
import assert from "node:assert/strict";
import test from "node:test";

import { gapMovers, openRepairs } from "../../../lib/overnight.ts";

const mover = (symbol, mark, prev_close, chg24h, prev_session = "2026-12-30") => ({
  symbol, kind: "stock", mark, chg24h, listing: `US:${symbol}`, prev_close, prev_session, gap_pct: (mark / prev_close - 1) * 100,
});
const soxl = mover("SOXL", 34.342, 35.42, -9.91);   // 24 小时 -9.91%,隔夜其实是 -3.04%

test("只取有正股跳空的,按幅度排序;24 小时涨跌不参与", () => {
  const doc = { perp_movers: [mover("MU", 687.09, 698.22, -4.38), { symbol: "SKHX", kind: "stock", mark: 822.65, chg24h: -6 }, soxl] };
  assert.deepEqual(gapMovers(doc).map((m) => [m.symbol, m.gap_pct.toFixed(2)]), [["SOXL", "-3.04"], ["MU", "-1.59"]]);
});

test("旧要素包没有 gap_pct:整块没有内容,不退回 24 小时涨跌", () => {
  assert.deepEqual(gapMovers({ perp_movers: [{ symbol: "SOXL", kind: "stock", mark: 34.342, chg24h: -9.91 }] }), []);
  assert.deepEqual(gapMovers(null), []);
  assert.deepEqual(gapMovers({}), []);
});

test("标记价在生成要素包时已经停了 3 小时以上(perp_at):不当成盘前的跳空", () => {
  assert.deepEqual(gapMovers({ perp_at: "2026-12-30T19:12:00+00:00", perp_movers: [soxl] }), []);
});

const repair = (m, quote) => openRepairs({ perp_movers: [m] }, quote ? { [m.listing]: quote } : {})
  .map((r) => [r.nowPct.toFixed(2), (r.repaired * 100).toFixed(0)]);
const at = (price, session = "2026-12-31") => ({ price, session });

test("修复率 = 1 − 当前相对昨收的涨跌 / 隔夜跳空", () => {
  assert.deepEqual(repair(soxl, at(34.90)), [["-1.47", "52"]]);
  assert.deepEqual(repair(soxl, at(35.42)), [["0.00", "100"]]);
  assert.deepEqual(repair(soxl, at(35.60)), [["0.51", "117"]]);    // 收回之后继续涨
  assert.deepEqual(repair(soxl, at(34.00)), [["-4.01", "-32"]]);   // 同向扩大,界面写「扩大」
  assert.deepEqual(repair(mover("KORU", 6.09, 5.80, 1), at(5.90)), [["1.72", "66"]]);   // 向上跳空同样适用
});

test("报价还停在上一个交易日,或不知道属于哪天时不给修复率", () => {
  assert.deepEqual(repair(soxl, at(35.42, "2026-12-30")), []);     // 刚开盘还没成交:价格等于昨收,不是修复 100%
  assert.deepEqual(repair(soxl, { price: 34.9 }), []);
  assert.deepEqual(repair(soxl, null), []);
});
