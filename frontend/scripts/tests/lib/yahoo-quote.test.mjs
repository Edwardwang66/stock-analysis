// Yahoo 报价的涨跌基准必须是上一交易日收盘。样例与 Python 共用(tests/test_yahoo.py):
// day 是 1 天窗口的应答,hours 是 5 天小时线的应答(null 表示请求失败);两项都没有的样例不许请求第二次。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { installFetch } from "./fake-fetch.mjs";
import { FIXTURE_DIR } from "./parity.mjs";
import { fetchYahooQuote } from "../../../lib/datasource/yahooQuote.ts";
import { getExtendedQuote } from "../../../lib/datasource/index.ts";

for (const { name, expected, ...reply } of JSON.parse(readFileSync(path.join(FIXTURE_DIR, "yahoo-quotes.json"), "utf8"))) {
  test(name, async () => {
    const asked = [];
    const quote = await fetchYahooQuote(async (range, interval) => {
      const key = { "1mo 1d": "chart", "1d 1d": "day", "5d 1h": "hours" }[`${range} ${interval}`];
      asked.push(key);
      if (!reply[key]) throw new Error("timeout");
      return reply[key];
    });
    assert.deepEqual(asked, ["chart", ...["day", "hours"].filter((key) => key in reply)]);
    if (expected === null) return assert.equal(quote, null);
    assert.equal(quote.price, expected.price);
    assert.equal(quote.prevClose, expected.prev_close);
    assert.equal(quote.session, expected.session);
    assert.equal(quote.at, reply.chart.meta.regularMarketTime);
    if (expected.pct === null) assert.deepEqual([quote.change, quote.changePct], [null, null]);
    else assert.ok(Math.abs(quote.changePct - expected.pct) < 1e-9);
  });
}

test("美股盘前报价以昨收为基准,不用 chartPreviousClose(盘前它是前天的收盘)", async () => {
  const open = 1798727400; // 2026-12-31 09:30 美东
  installFetch([[/./, { chart: { result: [{
    meta: { regularMarketPrice: 136.67, chartPreviousClose: 140.11, previousClose: 140.11,
      currentTradingPeriod: { pre: { start: open - 19800 }, regular: { start: open }, post: { start: open + 23400 } } },
    timestamp: [open - 5400, open - 5340], indicators: { quote: [{ close: [137, 137.5] }] },
  }] } }]]);
  const ext = await getExtendedQuote("US:NVDA");
  assert.equal(ext.session, "盘前");
  assert.ok(Math.abs(ext.changePct - (137.5 / 136.67 - 1) * 100) < 1e-9);
});
