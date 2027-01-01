// 持仓折算美元:每个市场的币种都能折,英股按便士;折不了的逐笔列出来,不能悄悄漏掉。
import assert from "node:assert/strict";
import test from "node:test";

import { marketCurrency, usdPer } from "../../../lib/forex.ts";
import { DEFAULT_SYMBOLS } from "../../../lib/markets.ts";
import { allocation, legend, usdTotal } from "../../../lib/portfolio.ts";

// Frankfurter 2026-12-31 的中间价(1 美元兑多少)
const FX = { base: "USD", date: "2026-12-31", source: "test", rates: { AUD: 1.5427, CNY: 6.6665, EUR: 0.94473, GBP: 0.78696, HKD: 7.8432, JPY: 162.6, KRW: 1328.35 } };
const row = (symbol, price, qty, cost, currency = marketCurrency(symbol)) =>
  ({ symbol, currency, mv: price == null ? null : price * qty, costTotal: cost * qty });
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} != ${b}`);

test("英股报价是便士:按英镑汇率再除以 100", () => {
  near(usdTotal([row("GB:HSBA", 1215.6, 1000, 1000)], FX).mv, 1215600 / 100 / 0.78696);   // 约 15,447 美元
  near(usdPer(FX, "GBp") * 100, usdPer(FX, "GBP"));
});

test("快照报价不带币种:站内每个市场都能按前缀补上,而且都有汇率", () => {
  const markets = new Set(Object.values(DEFAULT_SYMBOLS).flat().map((s) => s.split(":")[0]));
  assert.ok(markets.size >= 8, [...markets].join());
  for (const m of markets) assert.ok(usdPer(FX, marketCurrency(`${m}:X`)) > 0, m);
});

test("合计逐笔折算;缺报价、币种或汇率的列进 excluded", () => {
  const rows = [
    row("US:AAPL", 335, 100, 300), row("HK:0700", 350.6, 1000, 400), row("CRYPTO:BTCUSDT", 49000, 0.1, 40000),
    row("US:MMATQ", null, 10, 5),            // 没有报价
    row("IDX:^GSPC", 7223, 1, 7000),         // 指数,快照不带币种
    row("GB:XYZ", 10, 10, 9, "ZAc"),         // 没有这种货币的汇率
  ];
  const { mv, cost, excluded } = usdTotal(rows, FX);
  near(mv, 33500 + 350600 / 7.8432 + 4900);
  near(cost, 30000 + 400000 / 7.8432 + 4000);
  assert.deepEqual(excluded.map((r) => r.symbol), ["US:MMATQ", "IDX:^GSPC", "GB:XYZ"]);
});

test("占比折成美元再比;有一笔折算不了就不给", () => {
  const rows = [row("US:NVDA", 134, 100, 100), row("GB:HSBA", 1215.6, 1000, 1000), row("US:MMATQ", null, 10, 5)];
  const parts = allocation(rows, FX);
  assert.deepEqual(parts.map((p) => p.symbol), ["GB:HSBA", "US:NVDA"]);
  near(parts[0].share, 15446.78 / (15446.78 + 13400));   // 不折算会算成 99%
  assert.equal(allocation(rows, null), null);             // 没有汇率
  assert.equal(allocation(rows.slice(0, 1), null)[0].share, 1);
});

test("同一只分几笔买的合成一项", () => {
  const parts = allocation([row("US:NVDA", 100, 1, 90), row("US:MU", 100, 2, 90), row("US:NVDA", 100, 2, 80)], FX);
  assert.deepEqual(parts.map((p) => p.symbol), ["US:NVDA", "US:MU"]);
  near(parts[0].share, 0.6);
});

test("占比图例:列不下的合成一项,加起来仍是 100%;只多一只就直接列出来", () => {
  const parts = (n) => allocation(Array.from({ length: n }, (_, i) => row(`US:T${i}`, 10 + i, 10, 10)), FX);
  for (const [n, shown, rest] of [[1, 1, 0], [8, 8, 0], [9, 9, 0], [10, 8, 2], [25, 8, 17]]) {
    const out = legend(parts(n));
    assert.deepEqual([out.shown.length, out.rest.length], [shown, rest], `${n} 只`);
    near(out.shown.reduce((sum, p) => sum + p.share, 0) + out.restShare, 1);
  }
});
