// 数据源登记表:归类与代码的真实用法一致。
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { SOURCES } from "../../../lib/sources.ts";

const root = path.resolve(import.meta.dirname, "../../../..");
const read = (file) => readFileSync(path.join(root, file), "utf8");
const code = (dirs) => dirs.flatMap((dir) => readdirSync(path.join(root, dir), { recursive: true })
  .filter((f) => /\.(tsx?|py)$/.test(f) && !/sources\.ts$|i18n/.test(f)).map((f) => read(path.join(dir, f)))).join("\n");

const ENDPOINT = {
  binance: "data-api.binance.vision", yahooChart: "/v8/finance/chart/", yahooSearch: "/v1/finance/search", secEdgar: "data.sec.gov",
  frankfurter: "api.frankfurter.dev", okx: "www.okx.com", coinbase: "api.coinbase.com", coinPaprika: "api.coinpaprika.com", openErApi: "open.er-api.com",
  coinGecko: "api.coingecko.com", yahooSpark: "/finance/spark", kraken: "api.kraken.com", alphaVantage: "alphavantage.co", finnhub: "finnhub.io",
  sina: "hq.sinajs.cn", tencent: "qt.gtimg.cn",
};

test("说「已接入」的,代码里真有它的请求地址;说「可接入」的没有", () => {
  const all = code(["frontend/lib", "frontend/app/api", "stock_core/jobs", "stock_core/feed"]) + read("stock_core/yahoo.py") + read("stock_core/sec.py");
  for (const s of SOURCES.filter((x) => x.status !== "unavailable")) assert.equal(all.includes(ENDPOINT[s.id]), s.status === "live", s.id);
});

test("浏览器不访问 SEC 的数据接口,财报与 13F 都从 feed 读", () => {
  assert.ok(!code(["frontend/lib", "frontend/components", "frontend/app"]).includes("data.sec.gov"));
});

test("可用状态用固定的状态色,不随涨跌配色对调", () => {
  assert.ok(!/var\(--(up|down)\)/.test(read("frontend/app/sources/page.tsx")));
});
