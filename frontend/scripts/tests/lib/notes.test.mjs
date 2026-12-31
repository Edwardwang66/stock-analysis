// 哪些解读是当前有效的,以及态度轨迹。样例取自 2026-12 的真实数据。
import assert from "node:assert/strict";
import test from "node:test";

import { currentNotes, isCurrent, stanceTrail } from "../../../lib/notes.ts";

const entry = (symbol, date, batch, session) => ({ symbol, date, stance: "看多", view: "", ...(batch ? { batch, session } : {}) });

test("旧索引没有 batch:日期最大的那一批是当前的,周日、周一也一样", () => {
  // 12-26(周六)写成的一批在 12-27、12-28 仍是最新的;BR 写于 12-24,之后没再覆盖到
  const index = { updated_at: "2026-12-26T01:18:26Z", symbols: [entry("US:BR", "2026-12-24"), entry("US:NVDA", "2026-12-26"), entry("US:TSLA", "2026-12-26")] };
  const { batch, symbols } = currentNotes(index);
  assert.equal(batch, "2026-12-26");
  assert.deepEqual([...symbols], ["US:NVDA", "US:TSLA"]);
});

test("有 batch:只认 batch,休市日那一轮沿用正文也算当前", () => {
  // 2027-01-18 美股休市、港股开市
  const index = {
    updated_at: "2027-01-18T22:58:00Z", batch: "2027-01-18",
    symbols: [
      entry("US:NVDA", "2027-01-15", "2027-01-18", "2027-01-15"),   // 没有新的交易日,只更新 batch
      entry("HK:0700", "2027-01-18", "2027-01-18", "2027-01-18"),
      entry("US:RTX", "2027-01-15", "2027-01-15", "2027-01-15"),    // 移出自选池,这一轮没有覆盖
      entry("US:ARM", "2026-06-23", "2026-06-23"),                  // 几个月前就移出了
    ],
  };
  assert.deepEqual(currentNotes(index), { batch: "2027-01-18", symbols: new Set(["US:NVDA", "HK:0700"]) });
});

test("空索引没有当前解读", () => {
  assert.deepEqual(currentNotes({ updated_at: "", symbols: [] }), { batch: "", symbols: new Set() });
});

test("索引没取到时按正文日期判断:当天的不说成旧解读,几个月前的也不当成现在的", () => {
  const now = new Date("2027-01-04T15:00:00Z");            // 周一;上一轮在 12-31,中间是元旦和周末
  assert.equal(isCurrent(null, "US:NVDA", "2026-12-31", now), true);
  assert.equal(isCurrent(null, "US:ARM", "2026-06-23", now), false);
  const index = { updated_at: "", batch: "2027-01-01", symbols: [entry("US:NVDA", "2026-12-31", "2027-01-01"), entry("US:RTX", "2026-12-31", "2026-12-31")] };
  assert.equal(isCurrent(index, "US:NVDA", "2026-12-31", now), true);
  assert.equal(isCurrent(index, "US:RTX", "2026-12-31", now), false);   // 有索引时只认这一轮有没有覆盖到
});

const history = [
  { date: "2026-12-29", stances: { "US:TSLA": "中性", "HK:0700": "看空" } },
  { date: "2026-12-30", stances: { "US:TSLA": "看多", "HK:0700": "中性" } },
];

test("态度轨迹末尾是这份解读本身", () => {
  assert.deepEqual(stanceTrail(history, "US:TSLA", { date: "2026-12-31", stance: "中性" }), [
    { date: "2026-12-29", stance: "中性" }, { date: "2026-12-30", stance: "看多" }, { date: "2026-12-31", stance: "中性" }]);
  assert.equal(stanceTrail(history, "HK:0700", { date: "2026-12-31", stance: "看空" }).at(-1).stance, "看空");
});

test("态度历史已经包含这一轮时不重复,同一天以解读为准", () => {
  const written = [...history, { date: "2026-12-31", stances: { "US:TSLA": "看多" } }];
  assert.deepEqual(stanceTrail(written, "US:TSLA", { date: "2026-12-31", stance: "中性" }).map((p) => p.date + p.stance),
    ["2026-12-29中性", "2026-12-30看多", "2026-12-31中性"]);
  // 休市日那一轮沿用 12-31 的正文,历史里多出一条 01-01,轨迹仍停在正文的日期
  const holiday = [...written, { date: "2027-01-01", stances: { "US:TSLA": "中性" } }];
  assert.equal(stanceTrail(holiday, "US:TSLA", { date: "2026-12-31", stance: "中性" }).at(-1).date, "2026-12-31");
});

test("历史里没有它时只剩解读本身", () => {
  assert.deepEqual(stanceTrail(history, "US:ARM", { date: "2026-06-23", stance: "看多" }), [{ date: "2026-06-23", stance: "看多" }]);
});
