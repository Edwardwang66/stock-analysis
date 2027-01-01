// 没有配置 Edge 代理时:股票用盘中快照,加密直连 Binance;不访问任何写死的部署地址。
import assert from "node:assert/strict";
import test from "node:test";

import { SNAPSHOT_URL, hostOf, installFetch } from "./fake-fetch.mjs";

delete process.env.NEXT_PUBLIC_EDGE_BASE;
const { getQuotes, getOHLCV } = await import("../../../lib/datasource/index.ts");

test.beforeEach((t) => t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-30T15:00:00Z") }));

test("三只以上股票缺报价时用新鲜的盘中快照,不走公共代理", async () => {
  const calls = installFetch([
    [SNAPSHOT_URL, () => ({ at: new Date(Date.now() - 120_000).toISOString(), snapshot: {
      "US:AAA": { price: 110, pct: 10, high: 111, low: 99, session: "2026-12-30" },
      "US:BBB": { price: 50, pct: null, high: null, low: null },
      "HK:0001": { price: 8, pct: -20, high: 10, low: 8 },
    } })],
    [/data-api\.binance\.vision\/api\/v3\/ticker\/24hr\?symbol=BTCUSDT/, {
      lastPrice: "100000", priceChange: "1000", priceChangePercent: "1.01", highPrice: "101000", lowPrice: "98000" }],
  ]);
  const partial = [];
  const quotes = await getQuotes(["us:aaa", "US:BBB", "HK:0001", "CRYPTO:BTCUSDT"], (q) => partial.push(q.symbol));

  assert.deepEqual(Object.keys(quotes).sort(), ["CRYPTO:BTCUSDT", "HK:0001", "US:AAA", "US:BBB"]);
  assert.equal(quotes["US:AAA"].price, 110);
  assert.ok(Math.abs(quotes["US:AAA"].change - 10) < 1e-9);          // 由涨跌幅反推昨收 100
  assert.equal(quotes["US:BBB"].change, null);
  assert.match(quotes["US:AAA"].source, /^Snapshot/);
  assert.equal(quotes["US:AAA"].session, "2026-12-30");
  assert.equal(quotes["CRYPTO:BTCUSDT"].source, "Binance");
  assert.equal(partial.length, 4);                                    // 每只都渐进回调一次
  assert.deepEqual([...new Set(calls.map(hostOf))].sort(), ["data-api.binance.vision", "raw.githubusercontent.com"]);
  assert.ok(!calls.some((c) => /vercel\.app/.test(c)), "不应访问任何 vercel.app 地址");
});

test("新鲜期内再次请求直接用内存缓存,不发请求", async () => {
  const calls = installFetch([]);
  const quotes = await getQuotes(["US:AAA", "CRYPTO:BTCUSDT"]);
  assert.equal(quotes["US:AAA"].price, 110);
  assert.deepEqual(calls, []);
});

test("K 线:没有 Edge 时加密直连 Binance", async () => {
  const calls = installFetch([
    [/data-api\.binance\.vision\/api\/v3\/klines\?symbol=ETHUSDT&interval=1d&limit=92&endTime=1798642800000/, [[1765324800000, "1", "3", "0.5", "2", "7"]]],
  ]);
  const bars = await getOHLCV("crypto:ethusdt", "3mo", "1d");
  assert.deepEqual(bars, [{ time: 1765324800, open: 1, high: 3, low: 0.5, close: 2, volume: 7 }]);
  assert.equal(calls.length, 1);
});
