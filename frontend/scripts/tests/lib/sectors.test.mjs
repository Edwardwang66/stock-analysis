// 行业名是中文数据(lib/sectors.ts);英文界面下每一个都要有译名,否则会直接露出中文。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { sectorLabel } from "../../../lib/names.ts";

test("lib/sectors.ts 里的每个行业名在英文界面下都有译名", () => {
  const source = readFileSync(new URL("../../../lib/sectors.ts", import.meta.url), "utf8");
  const names = new Set([...source.matchAll(/"([^"]*[\u4e00-\u9fff][^"]*)"/g)].map((m) => m[1]));
  assert.ok(names.size > 30, `只找到 ${names.size} 个行业名,解析可能出了问题`);
  const untranslated = [...names].filter((name) => /[\u4e00-\u9fff]/.test(sectorLabel(name, "en")));
  assert.deepEqual(untranslated, []);
  assert.equal(sectorLabel("半导体", "zh"), "半导体");
});
