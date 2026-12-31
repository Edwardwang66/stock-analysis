// Edge 明确关闭、快照过期时:逐只经公共代理取 Yahoo,代理按固定顺序回退。
import assert from "node:assert/strict";
import test from "node:test";

import { SNAPSHOT_URL, hostOf, installFetch, yahooChart } from "./fake-fetch.mjs";

process.env.NEXT_PUBLIC_EDGE_BASE = "off";
const { getQuote, getQuotes, getOHLCV } = await import("../../../lib/datasource/index.ts");

test("快照过期时不用它;代理顺序是 allorigins → codetabs → corsproxy", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2025-12-11T20:00:00Z") });
  const calls = installFetch([
    [SNAPSHOT_URL, () => ({ at: new Date(Date.now() - 3_600_000).toISOString(), snapshot: { "US:AAA": { price: 1, pct: 0, high: 1, low: 1 } } })],
    [/api\.allorigins\.win/, 500],
    [/api\.codetabs\.com/, yahooChart(210, 200)],
  ]);
  const quotes = await getQuotes(["US:AAA", "US:BBB", "US:CCC"]);

  assert.equal(quotes["US:AAA"].price, 210);
  assert.equal(quotes["US:AAA"].source, "Yahoo");
  assert.ok(Math.abs(quotes["US:AAA"].changePct - 5) < 1e-9);
  const forAaa = calls.filter((c) => decodeURIComponent(c).includes("/chart/AAA?")).map(hostOf);
  assert.deepEqual(forAaa, ["api.allorigins.win", "api.codetabs.com"]);
  assert.ok(decodeURIComponent(calls.find((c) => /codetabs/.test(c))).includes("range=1mo&interval=1d"), "报价要带日线,涨跌基准从日线里取");
  assert.ok(!calls.some((c) => /corsproxy\.io|vercel\.app/.test(c)));
});

test("市场代码换成 Yahoo 的写法", async () => {
  const calls = installFetch([[SNAPSHOT_URL, 404], [/api\.allorigins\.win/, yahooChart(10)]]);
  await getQuotes(["HK:700", "CN:600519", "CN:300750", "JP:7203", "IDX:^GSPC"]);
  const codes = calls.filter((c) => /allorigins/.test(c)).map((c) => /chart\/([^?]+)\?/.exec(decodeURIComponent(c))[1]).sort();
  assert.deepEqual(codes, ["0700.HK", "300750.SZ", "600519.SS", "7203.T", "^GSPC"]);
});

test("全部数据源都失败时 getQuote 抛错,不返回空报价", async () => {
  installFetch([[SNAPSHOT_URL, "fail"], [/allorigins|codetabs|corsproxy/, "fail"]]);
  await assert.rejects(getQuote("US:ZZZ"), /US:ZZZ/);
});

test("K 线:股票经公共代理取 Yahoo,丢弃缺字段的 K 线", async () => {
  const chart = yahooChart(5);
  chart.chart.result[0].indicators.quote[0].close[0] = null;
  const calls = installFetch([[/api\.allorigins\.win/, chart]]);
  const bars = await getOHLCV("US:AAA", "1y", "1d");
  assert.deepEqual(bars, [{ time: 1765411200, open: 2, high: 3, low: 1.5, close: 5, volume: 20 }]);
  assert.equal(calls.length, 1);
});
