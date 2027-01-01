// 配置了 Edge 代理时:股票先批量走 Edge(加密不走),Edge 没给的再往后回退。
import assert from "node:assert/strict";
import test from "node:test";

import { SNAPSHOT_URL, installFetch, yahooChart } from "./fake-fetch.mjs";

process.env.NEXT_PUBLIC_EDGE_BASE = "https://edge.example.test/";
const { getQuotes, getOHLCV, lastTradedOn } = await import("../../../lib/datasource/index.ts");
const quoteRoute = await import("../../../app/api/quote/route.ts");
const ohlcvRoute = await import("../../../app/api/ohlcv/route.ts");
const { marketStatus } = await import("../../../lib/marketstatus.ts");
const { breadth } = await import("../../../components/home/helpers.ts");

test("报价:Edge 一次批量请求,缺的那只再经代理补上", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2025-12-11T20:00:00Z") });
  const calls = installFetch([
    [/edge\.example\.test\/api\/quote/, [
      { symbol: "US:AAA", price: 11, change: 1, change_pct: 10, high: 12, low: 9, currency: "USD", session: "2025-12-10", at: 1765400400, source: "edge-yahoo" },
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
  assert.deepEqual(["US:AAA", "US:BBB", "CRYPTO:SOLUSDT"].map((s) => [quotes[s].session, quotes[s].at]),
    [["2025-12-10", 1765400400], ["2025-12-11", 1765411200], [undefined, undefined]]);   // 所属交易日两条路径都带上,加密没有
  assert.equal(quotes["CRYPTO:SOLUSDT"].source, "Binance");
  assert.ok(!calls.some((c) => SNAPSHOT_URL.test(c)), "只缺一两只时不拉全池快照");
});

test("报价:雅虎明确答没有的代码不再去试公共代理", async () => {
  installFetch([
    [/0011\.HK/, { chart: { result: null, error: { code: "Not Found", description: "No data found, symbol may be delisted" } } }],
    [/MMATQ/, { chart: { result: [{ meta: { symbol: "MMATQ", instrumentType: "EQUITY", regularMarketPrice: 0, regularMarketTime: 1798664400 }, indicators: { quote: [{}] } }], error: null } }],   // 破产后仍挂牌,现价为 0
    [/BITF/, { chart: { result: [{ meta: { symbol: "BITF", instrumentType: "EQUITY" }, indicators: { quote: [{}] } }], error: null } }],   // 有记录,没有现价
    [/BUSY/, { chart: { result: null, error: { code: "Internal Server Error" } } }],
  ]);
  const reply = await (await quoteRoute.GET(new Request("https://edge.example.test/api/quote/?symbols=HK:0011,US:MMATQ,US:BITF,US:BUSY"))).json();
  assert.deepEqual(reply.map((r) => r.error), ["not found", "not found", "not found", "no data"]);   // 临时故障不算「没有」,照旧回退

  const calls = installFetch([[/edge\.example\.test\/api\/quote/, reply.slice(0, 2)]]);   // 别的请求一概没有准备,发出去就会报错
  assert.deepEqual(await getQuotes(["HK:0011", "US:MMATQ"]), {});
  assert.equal(calls.length, 1);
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

test("报价:慢的那批不拖住已经回来的", async () => {
  const symbols = Array.from({ length: 45 }, (_, i) => `US:S${i}`);   // 两批,第二批卡住
  let release;
  const stuck = new Promise((resolve) => { release = resolve; });
  globalThis.fetch = async (url) => {
    const list = new URL(url).searchParams.get("symbols").split(",");
    if (list.includes("US:S44")) await stuck;
    return { ok: true, json: async () => list.map((symbol) => ({ symbol, price: 1, change: 0, change_pct: 0 })) };
  };
  const seen = [];
  const done = getQuotes(symbols, (q) => seen.push(q.symbol));
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(seen.length, 40);
  release();
  await done;
  assert.equal(seen.length, 45);
});

test("Edge 接口:上游请求都带超时,没有回应就重来一次", async () => {
  let n = 0;
  globalThis.fetch = async (url, init) => {
    assert.ok(init.signal instanceof AbortSignal);
    if (++n === 1) throw new DOMException("timed out", "TimeoutError");
    return { json: async () => yahooChart(22, 20) };
  };
  const [row] = await (await quoteRoute.GET(new Request("https://edge.example.test/api/quote/?symbols=US:AAA"))).json();
  assert.deepEqual([row.price, n], [22, 2]);
});

test("报价的成交时刻决定市场状态,休市日缓存 5 分钟", async (t) => {
  const reply = (url) => decodeURIComponent(url).split("symbols=")[1].split(",").map((symbol) => ({ symbol, price: 1, at: Date.parse("2026-12-30T13:08:58Z") / 1000 }));
  const refetched = async (now, symbol) => {
    t.mock.timers.setTime(Date.parse(now));
    await getQuotes([symbol]);
    t.mock.timers.tick(60_000);
    const calls = installFetch([[/edge\.example\.test\/api\/quote/, reply]]);
    await getQuotes([symbol]);
    return calls.length > 0;
  };
  t.mock.timers.enable({ apis: ["Date"] });
  installFetch([[/edge\.example\.test\/api\/quote/, reply]]);
  assert.equal(await refetched("2026-12-31T08:30:00Z", "DE:SAP"), true);    // 德国 12-31 休市,开盘 30 分钟还看不出来
  assert.equal(marketStatus("DE", "en").label, "Open");
  assert.equal(await refetched("2026-12-31T10:00:00Z", "DE:SAP"), false);
  assert.equal(marketStatus("DE", "en").label, "Closed");
  assert.equal(await refetched("2026-12-31T15:00:00Z", "US:SPY"), true);
  assert.equal(await refetched("2027-01-01T15:00:00Z", "US:SPY"), false);   // 元旦
});

test("早就停止成交的标的:价格照给,涨跌不当成今天的,也不按 0 摊进平均", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-11-20T15:00:00Z") });
  installFetch([[/edge\.example\.test\/api\/quote/, [
    { symbol: "US:ROKU", price: 160.52, change: 1.2, change_pct: 0.75, high: 162.27, low: 158.82, currency: "USD", session: "2026-11-06", at: 1793998802 },
    { symbol: "US:NFLX", price: 100, change: 1, change_pct: 1.01, high: 101, low: 99, currency: "USD", session: "2026-11-19", at: 1795122002 },
  ]]]);
  const quotes = await getQuotes(["US:ROKU", "US:NFLX"]);
  assert.deepEqual([quotes["US:ROKU"].price, quotes["US:ROKU"].change, quotes["US:ROKU"].changePct], [160.52, null, null]);
  assert.equal(quotes["US:NFLX"].changePct, 1.01);
  assert.deepEqual(breadth(quotes, ["US:ROKU", "US:NFLX"]), { rows: 2, up: 1, down: 0, avg: 1.01 });
});

test("最后成交日:美股落后 5 天以上、其他市场隔 11 天以上才写", () => {
  const on = (symbol, session, now) => lastTradedOn({ symbol, session }, Date.parse(now));
  assert.equal(on("US:ROKU", "2026-11-06", "2026-12-31T14:00:00Z"), "2026-11-06");
  assert.equal(on("US:AAPL", "2026-12-31", "2027-01-04T14:00:00Z"), null);       // 元旦加周末
  assert.equal(on("US:AAPL", "2026-12-17", "2026-12-23T14:00:00Z"), null);       // 最近的交易日是 12-22,差 5 天
  assert.equal(on("US:AAPL", "2026-12-16", "2026-12-23T14:00:00Z"), "2026-12-16");
  assert.equal(on("CN:600519", "2026-02-13", "2026-02-24T01:00:00Z"), null);     // 春节后第一天,开盘前
  assert.equal(on("CN:600519", "2026-02-12", "2026-02-24T01:00:00Z"), "2026-02-12");
  assert.equal(on("CRYPTO:BTCUSDT", undefined, "2026-12-31T14:00:00Z"), null);
});

test("Edge 报价路由:带出所属交易日与成交时刻,上一根日线残缺时另取昨收", async () => {
  const meta = { instrumentType: "EQUITY", gmtoffset: -18000, exchangeTimezoneName: "America/New_York",
    regularMarketTime: 1798664400, regularMarketPrice: 254.05, currency: "USD" };
  const calls = installFetch([
    [/OKTA\?range=1mo/, { chart: { result: [{ meta: { ...meta, chartPreviousClose: 207.46 },
      timestamp: [1798468200, 1798641000], indicators: { quote: [{ close: [230.97, 254.05] }] } }] } }],
    [/OKTA\?range=1d/, { chart: { result: [{ meta: { ...meta, chartPreviousClose: 242.5 } }] } }],
  ]);
  const [row] = await (await quoteRoute.GET(new Request("https://edge.example.test/api/quote/?symbols=US:OKTA"))).json();
  assert.equal(row.change_pct.toFixed(2), "4.76");                    // 拿 12-28 的收盘当基准会算成 +9.99%
  assert.deepEqual([row.session, row.at], ["2026-12-30", 1798664400]);
  assert.equal(calls.length, 2);
});

test("K 线:加密按请求的区间取够根数,超过 1000 根就翻页,拼起来不断不重", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-31T10:20:00Z") });
  const STEP = { "1h": 3600e3, "1d": 86400e3, "1w": 7 * 86400e3 }, MONDAY = Date.parse("2026-12-28T00:00:00Z");
  let calls;
  const load = async (range, interval) => {
    calls = installFetch([[/klines/, (url) => {
      const p = new URL(url).searchParams, step = STEP[p.get("interval")], limit = +p.get("limit");
      assert.ok(limit <= 1000);
      const last = MONDAY + Math.floor((+p.get("endTime") - MONDAY) / step) * step;
      // 2026-11-05 03:00 那一小时停机,没有 K 线,往前多给一根
      const opens = Array.from({ length: limit + 1 }, (_, i) => last - i * step).filter((x) => x !== Date.parse("2026-11-05T03:00:00Z")).slice(0, limit);
      return opens.reverse().map((x) => [x, "1", "1", "1", "1", "1"]);
    }]]);
    const reply = await ohlcvRoute.GET(new Request(`https://edge.example.test/api/ohlcv/?symbol=CRYPTO:BTCUSDT&range=${range}&interval=${interval}`));
    return (await reply.json()).bars.map((b) => new Date(b.time * 1000).toISOString().slice(0, 13));
  };
  const weeks = await load("1y", "1wk");
  assert.deepEqual([weeks.length, weeks[0], weeks.at(-1), calls.length], [53, "2025-12-29T00", "2026-12-28T00", 1]);
  const days = await load("5y", "1d");
  assert.deepEqual([days.length, days[0], days.at(-1), calls.length], [1827, "2021-12-31T00", "2026-12-31T00", 2]);
  const hours = await load("6mo", "1h");
  assert.deepEqual([hours[0], hours.at(-1), calls.length], ["2026-07-01T11", "2026-12-31T10", 5]);
  assert.equal(new Set(hours).size, hours.length);
  assert.equal(hours.length, 183 * 24 - 1);   // 只少停机的那一小时
  assert.deepEqual([...hours].sort(), hours);

  installFetch([[/klines/, { code: -1121, msg: "Invalid symbol." }]]);
  const reply = await ohlcvRoute.GET(new Request("https://edge.example.test/api/ohlcv/?symbol=CRYPTO:NOPE&range=1y&interval=1d"));
  assert.deepEqual([reply.status, (await reply.json()).error], [502, "Invalid symbol."]);
});

test("K 线:Edge 有数据就只请求 Edge;没有数据再直连", async () => {
  let calls = installFetch([[/edge\.example\.test\/api\/ohlcv/, { bars: [{ time: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 }] }]]);
  assert.equal((await getOHLCV("US:AAA", "6mo", "1d")).length, 1);
  assert.deepEqual(calls, ["https://edge.example.test/api/ohlcv/?symbol=US%3AAAA&range=6mo&interval=1d"]);

  calls = installFetch([[/edge\.example\.test\/api\/ohlcv/, { bars: [] }], [/api\.allorigins\.win/, yahooChart(3)]]);
  assert.equal((await getOHLCV("US:BBB", "6mo", "1d")).length, 2);
  assert.equal(calls.length, 2);
});
