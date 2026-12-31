// Yahoo K 线的解析:当天那根缺的收盘价要补上,周线与分钟线末尾附带的最新报价要并回上一根。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { installFetch } from "./fake-fetch.mjs";
import { FIXTURE_DIR } from "./parity.mjs";
import { parseYahooBars } from "../../../lib/datasource/yahooBars.ts";

process.env.NEXT_PUBLIC_EDGE_BASE = "off";
const { getOHLCV } = await import("../../../lib/datasource/index.ts");
const ohlcvRoute = await import("../../../app/api/ohlcv/route.ts");

/** rows 是 [时间戳, 开, 高, 低, 收, 量]。 */
const chartOf = (rows, meta = { gmtoffset: -18000 }) => ({
  meta, timestamp: rows.map((r) => r[0]),
  indicators: { quote: [Object.fromEntries(["open", "high", "low", "close", "volume"].map((k, i) => [k, rows.map((r) => r[i + 1])]))] },
});

// 日线样例与 Python 共用(tests/test_yahoo.py)。那边只要已收盘的,盘中那根(trading)只有前端保留。
for (const { name, chart, expected, trading } of JSON.parse(readFileSync(path.join(FIXTURE_DIR, "yahoo-bars.json"), "utf8"))) {
  test(`日线:${name}`, () => {
    const want = (trading ? [...expected, trading] : expected).map(({ session, ...bar }) => bar);
    assert.deepEqual(parseYahooBars(chart, "1d"), want);
  });
}

// 2026-12-31 17:52 UTC 的 AAPL:本周那根之后又附了一根当天的
const AAPL_WEEKS = [
  [1797829200, 336.2, 345.83, 336.0, 345.67, 108991400],
  [1798434000, 346.92, 347.99, 338.12, 339.98, 71454500],
  [1798739515, 339.94, 340.216, 335.2, 335.265, 8324119],
];
const AAPL_WEEK = { time: 1798434000, open: 346.92, high: 347.99, low: 335.2, close: 335.265, volume: 71454500 + 8324119 };

test("周线:末尾附带的当天那根并回本周,Edge 路由与直连结果相同", async () => {
  installFetch([[/./, { chart: { result: [chartOf(AAPL_WEEKS)] } }]]);
  const direct = await getOHLCV("US:AAPL", "5y", "1wk");
  const edge = await (await ohlcvRoute.GET(new Request("https://edge.example.test/api/ohlcv/?symbol=US:AAPL&range=5y&interval=1wk"))).json();
  assert.equal(direct.length, 2);
  assert.deepEqual(direct[1], AAPL_WEEK);
  assert.deepEqual(edge.bars, direct);
});

test("周线:本周那根已含最新这一天时,成交量不再加一遍", () => {
  // 2026-12-31 14:00 UTC(美股开盘前)的 AAPL 与 RR:附带的那根是 12-30 整天,已经在本周那根里;RR 的两个收盘价只差在舍入
  const aapl = [AAPL_WEEKS[0], AAPL_WEEKS[1], [1798664401, 342.43, 343.18, 338.12, 339.98, 27437720]];
  assert.deepEqual(parseYahooBars(chartOf(aapl), "1wk").at(-1).volume, 71454500);
  const sqqq = [[1797829200, 39, 40, 38, 39, 1], [1798434000, 38.89, 40.79, 38.35, 40.05, 87949500], [1798664400, 38.88, 40.7914, 38.61, 40.05, 31426700]];
  assert.deepEqual(parseYahooBars(chartOf(sqqq), "1wk").at(-1).volume, 87949500);
});

test("周线:没有附带的那根时不合并,换夏令时那周只差 7 天少 1 小时也不合并", () => {
  assert.equal(parseYahooBars(chartOf(AAPL_WEEKS.slice(0, 2)), "1wk").length, 2);
  const spring = [[1772427600, 1, 1, 1, 1, 1], [1772427600 + 7 * 86400 - 3600, 2, 2, 2, 2, 2]];
  assert.equal(parseYahooBars(chartOf(spring), "1wk").length, 2);
});

// 2026-12-31 18:56 UTC 的 ES=F,当天 14:00 起几次抓取都是这样。Python 只对股票取日线,所以不放进共用样例
test("指数期货:当天那根开高低是 0,用最新价顶上;并进周线后本周最低也不会是 0", () => {
  const meta = { instrumentType: "FUTURE", gmtoffset: -18000, regularMarketTime: 1798740240, regularMarketPrice: 7285 };
  const days = [[1798606800, 7450, 7472, 7359, 7391.5, 878963], [1798693200, 0, 0, 0, 7285, 0]];
  assert.deepEqual(parseYahooBars(chartOf(days, meta), "1d")[1], { time: 1798693200, open: 7285, high: 7285, low: 7285, close: 7285, volume: 0 });
  const weeks = [[1798434000, 7488.5, 7498, 7359, 7391.5, 2714517], [1798740240, 0, 0, 0, 7285, 0]];
  assert.deepEqual(parseYahooBars(chartOf(weeks, meta), "1wk"), [{ time: 1798434000, open: 7488.5, high: 7498, low: 7285, close: 7285, volume: 2714517 }]);
});

test("小时线:收盘那笔报价并回最后一小时,收盘价取新、成交量保留", () => {
  const rows = [[1798606800, 3628, 3630, 3607, 3619, 1448500], [1798610400, 3618, 3623, 3614, 3616, 573500], [1798612200, 3627, 3627, 3627, 3627, 0]];
  const bars = parseYahooBars(chartOf(rows), "1h");
  assert.deepEqual(bars.at(-1), { time: 1798610400, open: 3618, high: 3627, low: 3614, close: 3627, volume: 573500 });
  assert.equal(bars.length, 2);
  assert.equal(parseYahooBars(chartOf(rows.slice(0, 2)), "1h").length, 2);
});
