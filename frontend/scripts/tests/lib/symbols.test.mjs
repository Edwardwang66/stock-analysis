import assert from "node:assert/strict";
import { test } from "node:test";

const { normalizeSymbol } = await import("../../../lib/symbols.ts");

test("带市场前缀的代码只做大写,未知市场或空代码返回 null", () => {
  assert.equal(normalizeSymbol("us:aapl"), "US:AAPL");
  assert.equal(normalizeSymbol(" HK:0700 "), "HK:0700");
  assert.equal(normalizeSymbol("IDX:^GSPC"), "IDX:^GSPC");
  assert.equal(normalizeSymbol("XX:AAPL"), null);
  assert.equal(normalizeSymbol("US:"), null);
});

test("不带前缀的代码按形态补市场", () => {
  assert.equal(normalizeSymbol("aapl"), "US:AAPL");
  assert.equal(normalizeSymbol("BRK-B"), "US:BRK-B");
  assert.equal(normalizeSymbol("600519"), "CN:600519");
  assert.equal(normalizeSymbol("700"), "HK:0700");
  assert.equal(normalizeSymbol("09988"), "HK:9988");
  assert.equal(normalizeSymbol("00700"), "HK:0700");
  assert.equal(normalizeSymbol("btcusdt"), "CRYPTO:BTCUSDT");
});

test("认不出来的输入返回 null", () => {
  for (const bad of ["", "   ", null, undefined, "苹果", "a b c d e f g h i j k l", "-AAPL"]) {
    assert.equal(normalizeSymbol(bad), null);
  }
});
