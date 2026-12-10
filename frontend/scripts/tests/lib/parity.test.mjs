// TypeScript 实现必须与已提交的对拍基准一致。改了 lib/indicators.ts、analysis.ts 或 chan.ts 的算法后,
// 用 parity.mjs --write 重新生成基准,并同步修改 stock_core/analysis/(tests/test_parity.py 会检查)。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { EXPECTED, computeAll } from "./parity.mjs";

const TOLERANCE = 1e-12; // 同一实现重算,只允许浮点噪声

function compare(actual, expected, where) {
  if (typeof expected === "number" && typeof actual === "number") {
    const scale = Math.max(1, Math.abs(expected));
    assert.ok(Math.abs(actual - expected) <= TOLERANCE * scale, `${where}: ${actual} != ${expected}`);
  } else if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual) && actual.length === expected.length, `${where}: 长度不同`);
    expected.forEach((item, i) => compare(actual[i], item, `${where}[${i}]`));
  } else if (expected && typeof expected === "object") {
    assert.deepEqual(Object.keys(actual ?? {}).sort(), Object.keys(expected).sort(), `${where}: 字段不同`);
    for (const key of Object.keys(expected)) compare(actual[key], expected[key], `${where}.${key}`);
  } else {
    assert.equal(actual, expected, where);
  }
}

const expected = JSON.parse(readFileSync(EXPECTED, "utf8"));
const actual = JSON.parse(JSON.stringify(computeAll())); // 经过一次 JSON,undefined 与 null 的差别和基准文件一致

test("基准覆盖全部序列", () => {
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort());
});

for (const name of Object.keys(expected)) {
  test(`TypeScript 实现与基准一致: ${name}`, () => compare(actual[name], expected[name], name));
}

test("基准不是空壳:长序列有评分信号、笔与中枢", () => {
  for (const name of ["uptrend", "downtrend", "range"]) {
    assert.ok(expected[name].analysis.signals.length >= 8, name);
    assert.ok(expected[name].chan.strokes.length >= 5, name);
    assert.ok(expected[name].chan.pivots.length >= 1, name);
  }
  assert.equal(expected.short.analysis.indicators.sma50, null);
});

test("基准覆盖全部六类买卖点", () => {
  const kinds = new Set(Object.values(expected).flatMap((s) => s.chan.history.map((row) => row[2])));
  assert.deepEqual([...kinds].sort(), ["1B", "1S", "2B", "2S", "3B", "3S"]);
});
