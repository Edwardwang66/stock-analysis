// Yahoo K 线:当天那根缺的收盘价要补上,港股占位行用小时线重建,周线由日线合成,分钟线末尾附带的最新报价并回上一根。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { installFetch } from "./fake-fetch.mjs";
import { FIXTURE_DIR } from "./parity.mjs";
import { fetchYahooBars } from "../../../lib/datasource/yahooBars.ts";

process.env.NEXT_PUBLIC_EDGE_BASE = "off";
const { getOHLCV } = await import("../../../lib/datasource/index.ts");
const ohlcvRoute = await import("../../../app/api/ohlcv/route.ts");

/** rows 是 [时间戳, 开, 高, 低, 收, 量]。 */
const chartOf = (rows, meta = { gmtoffset: -18000 }) => ({
  meta, timestamp: rows.map((r) => r[0]),
  indicators: { quote: [Object.fromEntries(["open", "high", "low", "close", "volume"].map((k, i) => [k, rows.map((r) => r[i + 1])]))] },
});
/** 每个周期各给一份应答;asked 记下请求过的区间与周期。 */
const replies = (byInterval, asked = []) => async (range, interval) => {
  asked.push([range, interval]);
  if (!(interval in byInterval)) throw new Error("timeout");
  return byInterval[interval];
};

// 日线样例与 Python 共用(tests/test_yahoo.py)。那边只要已收盘的,盘中那根(trading)只有前端保留;hourly 是同一区间的小时线。
for (const { name, chart, hourly, expected, trading } of JSON.parse(readFileSync(path.join(FIXTURE_DIR, "yahoo-bars.json"), "utf8"))) {
  test(`日线:${name}`, async () => {
    const asked = [], want = (trading ? [...expected, trading] : expected).map(({ session, ...bar }) => bar);
    assert.deepEqual(await fetchYahooBars(replies({ "1d": chart, "1h": hourly }, asked), "1y", "1d"), want);
    assert.deepEqual(asked, hourly ? [["1y", "1d"], ["1y", "1h"]] : [["1y", "1d"]]);   // 有占位行才多取一次
  });
}

const HALF_DAY = JSON.parse(readFileSync(path.join(FIXTURE_DIR, "yahoo-bars.json"), "utf8")).find((c) => c.hourly);

test("港股占位行:小时线取不到或迟迟不来,先用占位行,不拖住整张图", async (t) => {
  const stub = HALF_DAY.chart.indicators.quote[0].close[1];
  const failed = await fetchYahooBars(replies({ "1d": HALF_DAY.chart }), "5y", "1d");
  assert.equal(failed[1].close, stub);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const asked = [];
  const slow = fetchYahooBars((range, interval) => {
    asked.push([range, interval]);
    return interval === "1d" ? Promise.resolve(HALF_DAY.chart) : new Promise(() => {});
  }, "5y", "1d");
  await new Promise(setImmediate);
  t.mock.timers.tick(2000);
  assert.equal((await slow)[1].close, stub);
  assert.deepEqual(asked, [["5y", "1d"], ["2y", "1h"]]);   // 小时线最多两年
});

// 2026-12-31 收盘后 NVDA 的日线。同一天向雅虎要两年周线,这一周变成 12-30(周三)起:开 140.38、-3.75%
const NVDA = [
  [1797863400, 145.02, 145.93, 140.19, 141.44, 239648200], [1797949800, 134.9, 136.45, 133.89, 134.93, 206874000],
  [1798036200, 133.91, 141.33, 133.61, 140.81, 200314100], [1798122600, 140.02, 143.57, 139.88, 141.83, 116821500],
  [1798468200, 138.66, 142.29, 137.71, 141.85, 141822800], [1798554600, 141.86, 143.15, 139.33, 140.11, 136084400],
  [1798641000, 140.38, 140.48, 135.24, 136.67, 158010000], [1798727400, 135.455, 136.64, 133.91, 134.85, 139787428],
];
const MONDAY = Date.parse("2026-12-28T00:00:00Z") / 1000;
const NVDA_WEEK = { time: MONDAY, open: 138.66, high: 143.15, low: 133.91, close: 134.85, volume: 575704628 };

test("周线:由日线按周一归组,Edge 路由与直连结果相同", async () => {
  const calls = installFetch([[/./, { chart: { result: [chartOf(NVDA)] } }]]);
  const direct = await getOHLCV("US:NVDA", "2y", "1wk");
  const edge = await (await ohlcvRoute.GET(new Request("https://edge.example.test/api/ohlcv/?symbol=US:NVDA&range=2y&interval=1wk"))).json();
  assert.equal(direct.length, 2);
  assert.deepEqual(direct[1], NVDA_WEEK);
  assert.equal(((direct[1].close / direct[0].close - 1) * 100).toFixed(2), "-4.92");
  assert.deepEqual(edge.bars, direct);
  assert.ok(calls.every((url) => decodeURIComponent(url).endsWith("range=2y&interval=1d")));
});

test("周线:周一休市、跨年的一周,时间戳都是周一;亚洲市场按当地日期归组", async () => {
  const at = (iso) => Date.parse(iso) / 1000;
  const flat = (iso, close) => [at(iso), close, close, close, close, 1];
  const weekly = async (rows, meta) => (await fetchYahooBars(replies({ "1d": chartOf(rows, meta) }), "1y", "1wk")).map((b) => [b.time, b.close, b.volume]);
  // 2026-01-19 马丁·路德·金日休市;2026-12-28 那周含元旦,只有四天
  assert.deepEqual(await weekly([flat("2026-01-16T14:30:00Z", 1), flat("2026-01-20T14:30:00Z", 2), flat("2026-01-23T14:30:00Z", 3)]),
    [[at("2026-01-12T00:00:00Z"), 1, 1], [at("2026-01-19T00:00:00Z"), 3, 2]]);
  assert.deepEqual(await weekly([flat("2026-12-31T14:30:00Z", 1), flat("2027-01-04T14:30:00Z", 2)]), [[MONDAY, 1, 1], [MONDAY + 7 * 86400, 2, 1]]);
  // 澳洲式时区:当地周一开盘时 UTC 还是周日
  assert.deepEqual(await weekly([flat("2026-12-27T23:30:00Z", 1), flat("2026-12-31T23:30:00Z", 2)], { gmtoffset: 39600 }), [[MONDAY, 2, 2]]);
});

// 2026-12-31 18:56 UTC 的 ES=F,当天 14:00 起几次抓取都是这样。Python 只对股票取日线,所以不放进共用样例
test("指数期货:当天那根开高低是 0,用最新价顶上;合成周线后本周最低也不会是 0", async () => {
  const meta = { instrumentType: "FUTURE", gmtoffset: -18000, regularMarketTime: 1798740240, regularMarketPrice: 7285 };
  const load = replies({ "1d": chartOf([[1798606800, 7450, 7472, 7359, 7391.5, 878963], [1798693200, 0, 0, 0, 7285, 0]], meta) });
  assert.deepEqual((await fetchYahooBars(load, "1y", "1d"))[1], { time: 1798693200, open: 7285, high: 7285, low: 7285, close: 7285, volume: 0 });
  assert.deepEqual(await fetchYahooBars(load, "1y", "1wk"), [{ time: MONDAY, open: 7450, high: 7472, low: 7285, close: 7285, volume: 878963 }]);
});

test("小时线:收盘那笔报价并回最后一小时,收盘价取新、成交量保留", async () => {
  const rows = [[1798606800, 3628, 3630, 3607, 3619, 1448500], [1798610400, 3618, 3623, 3614, 3616, 573500], [1798612200, 3627, 3627, 3627, 3627, 0]];
  const bars = await fetchYahooBars(replies({ "1h": chartOf(rows) }), "6mo", "1h");
  assert.deepEqual(bars.at(-1), { time: 1798610400, open: 3618, high: 3627, low: 3614, close: 3627, volume: 573500 });
  assert.equal(bars.length, 2);
  assert.equal((await fetchYahooBars(replies({ "1h": chartOf(rows.slice(0, 2)) }), "6mo", "1h")).length, 2);
});

test("分钟线的区间不超过雅虎的上限;没有这只标的时返回空", async () => {
  const asked = [];
  const load = async (range, interval) => { asked.push([range, interval]); };
  for (const [range, interval] of [["5y", "1h"], ["1y", "1h"], ["1y", "15m"], ["5d", "5m"], ["1mo", "1m"], ["5y", "1wk"]]) assert.equal(await fetchYahooBars(load, range, interval), null);
  assert.deepEqual(asked, [["2y", "1h"], ["1y", "1h"], ["1mo", "15m"], ["5d", "5m"], ["5d", "1m"], ["5y", "1d"]]);
});
