// 美东日期与简报要找的日子。
import assert from "node:assert/strict";
import test from "node:test";

import { etDate, recentSessions } from "../../../lib/etDate.ts";

test("美东晚上仍是当天,冬令时与夏令时都对", () => {
  assert.equal(etDate(new Date("2026-12-31T00:30:00Z")), "2026-12-30");   // 美东 19:30
  assert.equal(etDate(new Date("2026-12-31T04:59:00Z")), "2026-12-30");
  assert.equal(etDate(new Date("2026-12-31T05:00:00Z")), "2026-12-31");
  assert.equal(etDate(new Date("2026-07-01T03:59:00Z")), "2026-06-30");   // 夏令时 UTC-4
  assert.equal(etDate(new Date("2026-07-01T04:00:00Z")), "2026-07-01");
});

test("往回数美股交易日,跳过周末与休市日", () => {
  const days = (iso, n) => recentSessions(n, new Date(iso));
  assert.deepEqual(days("2026-12-31T00:30:00Z", 2), ["2026-12-30", "2026-12-29"]);
  assert.deepEqual(days("2027-01-03T15:00:00Z", 3), ["2026-12-31", "2026-12-30", "2026-12-29"]);   // 周日,周五是元旦
  assert.deepEqual(days("2027-01-04T13:00:00Z", 5), ["2027-01-04", "2026-12-31", "2026-12-30", "2026-12-29", "2026-12-28"]);
  assert.deepEqual(days("2026-12-28T15:00:00Z", 2), ["2026-12-28", "2026-12-24"]);   // 圣诞节加周末
});
