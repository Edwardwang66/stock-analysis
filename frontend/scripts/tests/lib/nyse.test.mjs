// 美股交易日历必须与 stock_core/nyse.py 一致。样例由 Python 生成(python -m tests.fixtures.parity.make_nyse --write)。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { FIXTURE_DIR } from "./parity.mjs";
import { isEarlyClose, isSession, previousSession } from "../../../lib/nyse.ts";

const DAY_MS = 86_400_000;

for (const [year, expected] of Object.entries(JSON.parse(readFileSync(path.join(FIXTURE_DIR, "nyse.json"), "utf8")))) {
  test(`${year} 年的休市日与提前收盘日`, () => {
    const days = [];
    for (let ms = Date.UTC(+year, 0, 1); ms < Date.UTC(+year + 1, 0, 1); ms += DAY_MS) days.push(ms);
    const [weekdays, weekends] = [true, false].map((want) =>
      days.filter((ms) => (new Date(ms).getUTCDay() % 6 !== 0) === want).map((ms) => new Date(ms).toISOString().slice(0, 10)));
    assert.deepEqual(weekdays.filter((d) => !isSession(d)), expected.closed);
    assert.deepEqual(weekdays.filter(isEarlyClose), expected.early);
    assert.ok(!weekends.some(isSession));
  });
}

test("上一交易日跳过周末与休市日", () => {
  assert.equal(previousSession("2026-12-31"), "2026-12-30");
  assert.equal(previousSession("2027-01-04"), "2026-12-31");
  assert.equal(previousSession("2026-12-28"), "2026-12-24");
});
