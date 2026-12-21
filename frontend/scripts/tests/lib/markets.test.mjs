// 首页在手机宽度下只显示一个市场:「全部」落到默认市场,其余选择原样。
import assert from "node:assert/strict";
import test from "node:test";

import { DEFAULT_SYMBOLS, PHONE_DEFAULT_TAB, symbolsForTab, tabForViewport } from "../../../lib/markets.ts";

test("手机宽度下「全部」换成默认市场,宽屏和其他选择不变", () => {
  assert.equal(tabForViewport("ALL", true), PHONE_DEFAULT_TAB);
  assert.equal(tabForViewport("ALL", false), "ALL");
  assert.equal(tabForViewport("CN", true), "CN");
  assert.equal(tabForViewport("CRYPTO", false), "CRYPTO");
});

test("手机默认市场是一个真实存在的单一市场", () => {
  assert.ok(DEFAULT_SYMBOLS[PHONE_DEFAULT_TAB]?.length > 0);
  assert.deepEqual(symbolsForTab(tabForViewport("ALL", true)), DEFAULT_SYMBOLS[PHONE_DEFAULT_TAB]);
  assert.ok(symbolsForTab("ALL").length > symbolsForTab(PHONE_DEFAULT_TAB).length);
});
