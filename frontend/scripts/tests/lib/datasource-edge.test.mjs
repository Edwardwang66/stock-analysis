// 配置了 Edge 代理时:股票先批量走 Edge(加密不走),Edge 没给的再往后回退。
import assert from "node:assert/strict";
import test from "node:test";

import { SNAPSHOT_URL, installFetch, yahooChart } from "./fake-fetch.mjs";

process.env.NEXT_PUBLIC_EDGE_BASE = "https://edge.example.test/";
const { getQuotes, getOHLCV } = await import("../../../lib/datasource/index.ts");

test("报价:Edge 一次批量请求,缺的那只再经代理补上", async () => {
  const calls = installFetch([
    [/edge\.example\.test\/api\/quote/, [
      { symbol: "US:AAA", price: 11, change: 1, change_pct: 10, high: 12, low: 9, currency: "USD", source: "edge-yahoo" },
      { symbol: "US:BBB", error: "no data" },
    ]],
    [/data-api\.binance\.vision/, { lastPrice: "5", priceChange: "0", priceChangePercent: "0", highPrice: "5", lowPrice: "5" }],
    [/api\.allorigins\.win/, yahooChart(22, 20)],
  ]);
  const quotes = await getQuotes(["US:AAA", "US:BBB", "CRYPTO:SOLUSDT"]);

  assert.equal(calls[0], "https://edge.example.test/api/quote/?symbols=US%3AAAA%2CUS%3ABBB");   // 地址只有一个斜杠,路径以斜杠结尾(否则 308),加密不发给 Edge
  assert.equal(quotes["US:AAA"].source, "edge-yahoo");
  assert.equal(quotes["US:AAA"].changePct, 10);
  assert.equal(quotes["US:BBB"].source, "Yahoo");                     // Edge 报错的那只走了回退
  assert.equal(quotes["CRYPTO:SOLUSDT"].source, "Binance");
  assert.ok(!calls.some((c) => SNAPSHOT_URL.test(c)), "只缺一两只时不拉全池快照");
});

test("报价:Edge 整体不可用时照常回退,不抛错", async () => {
  const calls = installFetch([
    [/edge\.example\.test/, "fail"],
    [SNAPSHOT_URL, 404],
    [/api\.allorigins\.win/, yahooChart(7)],
  ]);
  const quotes = await getQuotes(["US:DDD", "US:EEE", "US:FFF"]);
  assert.deepEqual(Object.values(quotes).map((q) => q.price), [7, 7, 7]);
  assert.ok(/edge\.example\.test/.test(calls[0]));
});

test("报价:一批超时不影响其他批的结果", async () => {
  const symbols = Array.from({ length: 45 }, (_, i) => `US:Q${i}`);   // 每批 40 只,共两批
  installFetch([
    [/edge\.example\.test\/api\/quote.*Q44/, "fail"],
    [/edge\.example\.test\/api\/quote/, (url) => decodeURIComponent(url).split("symbols=")[1].split(",").map((symbol) => ({ symbol, price: 1, change: 0, change_pct: 0 }))],
    [SNAPSHOT_URL, 404],
    [/api\.allorigins\.win/, yahooChart(2)],
  ]);
  const quotes = await getQuotes(symbols);
  assert.equal(Object.values(quotes).filter((q) => q.price === 1).length, 40);
  assert.equal(Object.values(quotes).filter((q) => q.source === "Yahoo").length, 5);
});

test("K 线:Edge 有数据就只请求 Edge;没有数据再直连", async () => {
  let calls = installFetch([[/edge\.example\.test\/api\/ohlcv/, { bars: [{ time: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 }] }]]);
  assert.equal((await getOHLCV("US:AAA", "6mo", "1d")).length, 1);
  assert.deepEqual(calls, ["https://edge.example.test/api/ohlcv/?symbol=US%3AAAA&range=6mo&interval=1d"]);

  calls = installFetch([[/edge\.example\.test\/api\/ohlcv/, { bars: [] }], [/api\.allorigins\.win/, yahooChart(3)]]);
  assert.equal((await getOHLCV("US:BBB", "6mo", "1d")).length, 2);
  assert.equal(calls.length, 2);
});
