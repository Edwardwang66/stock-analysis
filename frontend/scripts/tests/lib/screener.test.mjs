// 选股页:排序用的数与显示的一致、迁移榜写实际比较的交易日数、新高按盘中最高价、解读汇总写好才给链接。
import assert from "node:assert/strict";
import test from "node:test";

import { changePct, ends, nearHighs, notesReady, rsMoves, sortItems } from "../../../lib/screener.ts";

const item = (symbol, change_pct, more = {}) => ({ symbol, change_pct, score: 80, rsi14: 50, ...more });

test("按涨跌排序用界面上显示的实时涨跌,没有实时价的用清单里的", () => {
  const items = [item("A", 3), item("B", 1), item("C", 2)];
  const live = { A: { changePct: -5 }, B: { changePct: 4 } };
  const sorted = sortItems(items, "pct", false, {}, live);
  assert.deepEqual(sorted.map((x) => [x.symbol, changePct(x, live)]), [["B", 4], ["C", 2], ["A", -5]]);
  assert.deepEqual(sortItems(items, "pct", true, {}, live).map((x) => x.symbol), ["A", "C", "B"]);
  assert.deepEqual(items.map((x) => x.symbol), ["A", "B", "C"], "不改传入的数组");
});

test("按 RS 与距高点排序,没有数据的排在最后", () => {
  const items = [item("A", 0), item("B", 0), item("C", 0)];
  const ranks = { A: { rs: 50, w52dd: -10 }, B: { rs: 90, w52dd: -1 } };
  assert.deepEqual(sortItems(items, "rs", false, ranks, {}).map((x) => x.symbol), ["B", "A", "C"]);
  assert.deepEqual(sortItems(items, "w52", false, ranks, {}).map((x) => x.symbol), ["B", "A", "C"]);
});

test("按距高点排序时,写「新高」的都排在前面,哪怕收盘已回落得比别人多", () => {
  const items = [item("NEAR", 0), item("NONE", 0), item("PULLED_BACK", 0), item("NEW", 0)];
  const ranks = { NEAR: { w52dd: -0.9, w52new: false }, PULLED_BACK: { w52dd: -3.8, w52new: true }, NEW: { w52dd: -0.5, w52new: true } };
  assert.deepEqual(sortItems(items, "w52", false, ranks, {}).map((x) => x.symbol), ["NEW", "PULLED_BACK", "NEAR", "NONE"]);
  assert.deepEqual(sortItems(items, "w52", true, ranks, {}).map((x) => x.symbol), ["NONE", "NEAR", "PULLED_BACK", "NEW"]);
});

test("迁移榜:天数是首尾之间的交易日数,不是历史总长度", () => {
  const history = Array.from({ length: 40 }, (_, i) => ({ date: `d${i}`, rs: { UP: i, DOWN: 80 - i, FLAT: 50 + (i % 2) } }));
  const moved = rsMoves(history);
  assert.deepEqual([moved.sessions, moved.since], [7, "d32"]);
  assert.deepEqual(moved.moves, []);                                   // 7 天只变了 7 个百分位
  history[39].rs = { UP: 60, DOWN: 30, NEW: 99 };                       // 起点那天没有 NEW,无从比较
  assert.deepEqual(rsMoves(history).moves, [{ sym: "UP", d: 28, rs: 60 }, { sym: "DOWN", d: -18, rs: 30 }]);
  assert.deepEqual([rsMoves(history.slice(0, 4)).sessions, rsMoves(history.slice(0, 2))], [3, null]);
});

test("新高接近榜:新高看盘中最高价并排在前面,池外自选不进榜", () => {
  const ranks = {
    CLOSE_HIGH: { rs: 80, w52dd: 0 },                                   // 收在最高但不是当天创的
    INTRADAY: { rs: 90, w52dd: -2.1, w52new: true },
    NEAR: { rs: 60, w52dd: -2.5, w52new: false },
    FAR: { rs: 70, w52dd: -3.8, w52new: false },
    POOL: { rs: 99, w52dd: 0, w52new: true, extra: true },
  };
  assert.deepEqual(nearHighs(ranks).map((x) => [x.sym, x.isNew]), [["INTRADAY", true], ["CLOSE_HIGH", false], ["NEAR", false]]);
});

test("解读汇总:最近一轮解读不早于清单日期才算写好", () => {
  const symbols = [{ date: "2026-12-30" }, { date: "2026-12-31" }];
  assert.equal(notesReady({ batch: "2026-12-30", symbols }, "2026-12-30"), true);
  assert.equal(notesReady({ batch: "2026-12-30", symbols }, "2026-12-31"), false);
  assert.equal(notesReady({ symbols }, "2026-12-30"), true);            // 没有 batch 的旧索引:12-31 的条目写的是 12-30 的清单
  assert.equal(notesReady({ symbols }, "2026-12-31"), false);
});

test("榜单只取两头时不重复,列得下就全列", () => {
  const list = Array.from({ length: 15 }, (_, i) => i);
  assert.deepEqual(ends(list, 10, 4), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14]);
  assert.deepEqual(ends(list.slice(0, 12), 10, 4), list.slice(0, 12));
});
