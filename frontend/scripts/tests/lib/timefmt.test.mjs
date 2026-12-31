// 界面上的时刻一律经 lib/timefmt:带时区标签,跟随站内的时区设置。
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { fmtDateTime, fmtTime } from "../../../lib/timefmt.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

test("按所选时区换算并带上时区标签", () => {
  const at = Date.parse("2026-12-31T17:50:32Z");
  assert.equal(fmtDateTime(at, "ET"), "12/31 12:50 ET");
  assert.equal(fmtDateTime(at, "CN"), "01/01 01:50 Beijing");
  assert.equal(fmtTime(at, "UTC"), "17:50 UTC");
});

test("页面与组件不自己格式化时刻", () => {
  const files = globSync("{app,components}/**/*.{ts,tsx}", { cwd: root });
  assert.ok(files.length > 50);
  const raw = files.filter((f) => /\.toLocale(Time|Date)String\(|new Date\([^)]*\)\.toLocaleString\(/.test(readFileSync(path.join(root, f), "utf8")));
  assert.deepEqual(raw, []);
});
