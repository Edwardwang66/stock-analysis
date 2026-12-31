// 夜盘报价按 feed 里的 listing 对应正股,不再拿永续代码去猜同名美股。
import assert from "node:assert/strict";
import test from "node:test";

import { build } from "../../../lib/nightquotes.ts";

const perp = (symbol, listing, mark = 10) => ({ symbol, dex: "xyz", kind: "stock", mark, chg24h: 0.01, vol24h_usd: 1e7, funding_apr: 0.0548, ...(listing && { listing }) });
const state = (stocks) => ({ updated_at: "2026-12-31T17:49:07Z", equity_perps: { n_assets: stocks.length, indices: [], stocks, commodities: [], private: [] } });

test("SPCX、DRAM 是真实的美股;没有 listing 的(外汇、同名的另一家公司)不对应任何标的", () => {
  const { map } = build(state([perp("SPCX", "US:SPCX", 141.2), perp("DRAM", "US:DRAM"), perp("EUR"), perp("RAMP")]));
  assert.deepEqual(Object.keys(map), ["US:SPCX", "US:DRAM"]);
  assert.equal(map["US:SPCX"].mark, 141.2);
  assert.equal(map["US:SPCX"].hlSymbol, "SPCX");
});

test("韩元计价的正股不进夜盘报价:标记价是美元,相除会算出 -99.9%", () => {
  assert.deepEqual(build(state([perp("SKHX", "KR:000660", 822.65), perp("SMSN", "KR:005930", 133.94)])).map, {});
});
