// lib/feed-types.ts 必须与 feed/schema 一致:改了 schema 没重新生成,这里会失败。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { OUTPUT, generate } from "../../gen-feed-types.mjs";

test("feed-types.ts 与 feed/schema 一致(运行 npm run gen:feed-types 更新)", () => {
  assert.equal(readFileSync(OUTPUT, "utf8"), generate());
});

test("每个家族都生成了一个导出的类型", () => {
  const text = generate();
  for (const name of ["FeedIndex", "ScreenerList", "StockNote", "WinrateDoc", "ChanStatsDoc", "EventHeatDoc", "CryptoState"]) {
    assert.match(text, new RegExp(`^export (interface|type) ${name}\\b`, "m"), name);
  }
});
