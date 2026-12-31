// 选股追踪页:还没走完一个交易日的不算输、拆股后换算入选价、重复存档只留一天。
import assert from "node:assert/strict";
import test from "node:test";

import { dayReturns, summarizeReturns, trackedDays } from "../../../lib/tracker.ts";

const pick = (symbol, pick_price) => ({ symbol, pick_price, score: 80 });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

test("报价还停在入选日的是待走完,不进胜率与平均的分母", () => {
  const day = { date: "2026-12-30", items: [pick("US:A", 100), pick("US:B", 50), pick("US:C", 10), pick("US:D", 20)] };
  // A、B 的报价还是入选那天的收盘;C 已经有下一个交易日的价;D 没取到
  const quotes = { "US:A": { price: 100, session: "2026-12-30" }, "US:B": { price: 50, session: "2026-12-30" }, "US:C": { price: 11, session: "2026-12-31" } };
  const got = dayReturns(day, quotes);
  assert.deepEqual([got.waiting, got.n, got.wins], [2, 1, 1]);
  near(got.avg, 10);
  assert.deepEqual(got.rows.map((r) => [r.waiting, r.ret == null]), [[true, true], [true, true], [false, false], [false, true]]);

  const evening = dayReturns(day, { "US:A": { price: 100, session: "2026-12-30" } });
  assert.deepEqual([evening.waiting, evening.n, evening.wins, evening.avg], [1, 0, 0, null], "入选当晚不是「0 胜 4 负」");
});

test("走过一个交易日后,涨跌正好为 0 的照样计入", () => {
  const got = dayReturns({ date: "2026-12-29", items: [pick("US:A", 100)] }, { "US:A": { price: 100, session: "2026-12-30" } });
  assert.deepEqual([got.waiting, got.n, got.wins, got.avg], [0, 1, 0, 0]);
});

test("报价没有交易日字段时照常计算", () => {
  assert.equal(dayReturns({ date: "2026-12-30", items: [pick("US:A", 100)] }, { "US:A": { price: 98 } }).n, 1);
});

test("入选之后拆过股的,入选价按比例换算;当天及以前的拆股不换算", () => {
  const splits = { "US:APH": [{ date: "2026-09-03", ratio: 2 }], "US:REV": [{ date: "2026-09-10", ratio: 0.1 }] };
  const quotes = { "US:APH": { price: 86.7, session: "2026-10-29" }, "US:REV": { price: 11, session: "2026-10-29" } };
  const before = dayReturns({ date: "2026-09-02", items: [pick("US:APH", 170), pick("US:REV", 1)] }, quotes, splits).rows;
  near(before[0].ret, 2);                       // 不换算会是 -49%
  near(before[1].ret, 10);                      // 10 合 1
  assert.deepEqual(before.map((r) => [r.pick, r.split]), [[85, true], [10, true]]);
  const after = dayReturns({ date: "2026-09-03", items: [pick("US:APH", 85)] }, quotes, splits).rows[0];
  assert.deepEqual([after.pick, after.split], [85, false]);
});

test("从新到旧;名单和入选价都与前一天相同的不重复列出", () => {
  const items = [pick("US:A", 100), pick("US:B", 50)];
  const history = [
    { date: "2026-11-25", items },
    { date: "2026-11-27", items: [...items].reverse() },                       // 感恩节后又存了一遍同一份收盘
    { date: "2026-11-30", items: [pick("US:A", 100), pick("US:B", 51)] },      // 名单相同、价格不同,是真的新一天
    { date: "2026-12-01", items: [pick("US:A", 100)] },
  ];
  assert.deepEqual(trackedDays(history).map((d) => d.date), ["2026-12-01", "2026-11-30", "2026-11-25"]);
  assert.equal(history[0].date, "2026-11-25", "不改传入的数组");
});

test("汇总:没有样本时平均为空,不是 0", () => {
  assert.deepEqual(summarizeReturns([]), { n: 0, wins: 0, avg: null });
  assert.deepEqual(summarizeReturns([1, -3, 0]), { n: 3, wins: 1, avg: -2 / 3 });
});
