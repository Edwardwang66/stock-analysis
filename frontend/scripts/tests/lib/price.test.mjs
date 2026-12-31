// 价格文字:1 以上最多两位小数,低于 1 的保留 4 位有效数字;涨跌额跟着价位走,不出现 -0。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { computeChan } from "../../../lib/chan.ts";
import { fmtPrice, priceDecimals } from "../../../lib/price.ts";
import { FIXTURE_DIR } from "./parity.mjs";

test("1 以上保持两位小数以内", () => {
  assert.deepEqual([335.3, 49111.256, 176100, 1.005, 1].map((n) => fmtPrice(n)), ["335.3", "49,111.26", "176,100", "1", "1"]);
  assert.equal(priceDecimals(335.3), 2);
  assert.equal(priceDecimals(0), 2);
});

test("低于 1 的保留 4 位有效数字", () => {
  assert.deepEqual([0.00000394, 0.048131, 0.0176, 0.28464, 0.5, 0.0000123456].map((n) => fmtPrice(n)),
    ["0.00000394", "0.04813", "0.0176", "0.2846", "0.5", "0.00001235"]);
});

test("涨跌额按标的的价位取小数位", () => {
  assert.equal(fmtPrice(0.34123, 335.3), "0.34");          // 不会因为自己小于 1 就写成 0.3412
  assert.equal(fmtPrice(-0.0021, 0.2846), "-0.0021");
  assert.equal(fmtPrice(0.00000005, 0.00000394), "0.00000005");
});

test("四舍五入成 0 的负数写 0,不写 -0", () => {
  assert.equal(fmtPrice(-0.004, 335.3), "0");
  assert.equal(fmtPrice(-0.00001, 0.2846), "0");
});

test("没有数值时写破折号", () => {
  assert.deepEqual([null, undefined, NaN, Infinity].map((n) => fmtPrice(n)), ["—", "—", "—", "—"]);
});

test("缠论文字里的中枢上下沿:低价标的不写成 0.00", () => {
  const { uptrend, downtrend } = JSON.parse(readFileSync(path.join(FIXTURE_DIR, "ohlcv.json"), "utf8"));
  for (const bars of [uptrend, downtrend]) {
    const scaled = (k) => computeChan(bars.map((b) => ({ ...b, open: b.open * k, high: b.high * k, low: b.low * k, close: b.close * k })), "zh");
    const pivot = scaled(1).pivots.at(-1);
    assert.ok(scaled(1).note.includes(pivot.zd.toFixed(2)));
    const texts = [scaled(1e-7).note, ...scaled(1e-7).points.map((p) => p.detail)];
    assert.ok(texts[0].includes((pivot.zd * 1e-7).toFixed(priceDecimals(pivot.zd * 1e-7))), texts[0]);
    assert.ok(texts.every((x) => !/\b0\.00\b/.test(x)), texts.join("\n"));
  }
});
