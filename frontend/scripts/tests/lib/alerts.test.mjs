// 价格提醒:方向由现价决定,取不到现价不保存;检查时一只取不到的标的不拖住其他。
import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";

import { installFetch } from "./fake-fetch.mjs";

process.env.NEXT_PUBLIC_EDGE_BASE = "https://edge.example.test";
const storage = new Map();
globalThis.localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
globalThis.window = { localStorage: globalThis.localStorage, dispatchEvent: () => true };
const { createAlert, getAlerts, pollAlerts } = await import("../../../lib/alerts.ts");

const OPEN = Date.parse("2026-12-30T15:00:00Z");     // 周三,美东 10:00
const CLOSED = Date.parse("2026-12-31T02:00:00Z");   // 美东 21:00
mock.timers.enable({ apis: ["Date"], now: OPEN });

const NIGHT = [/\/crypto\/state\.json/, { equity_perps: { stocks: [{ symbol: "MU", listing: "US:MU", mark: 105, chg24h: 0.01 }], indices: [] } }];
/** prices 里没有的标的,Edge 与公共代理都取不到。 */
const market = (prices) => [
  NIGHT,
  [/edge\.example\.test\/api\/quote/, (url) => new URL(url).searchParams.get("symbols").split(",").map((symbol) =>
    (symbol in prices ? { symbol, price: prices[symbol], change: 0, change_pct: 0, currency: "USD" } : { symbol, error: "no data" }))],
  [/allorigins|codetabs|corsproxy/, "fail"],
];

beforeEach(() => storage.clear());

test("列表里还没有的标的:目标低于现价存成「跌到」,不会随即触发", async () => {
  installFetch(market({ "US:AAPL": 335.3 }));
  assert.equal((await createAlert("US:AAPL", 300)).dir, "below");
  assert.equal((await createAlert("US:AAPL", 350)).dir, "above");
  const fired = [];
  await pollAlerts((x) => fired.push(...x));
  assert.deepEqual(fired, []);
  assert.deepEqual(getAlerts("US:AAPL").map((a) => [a.dir, a.target, a.triggeredAt]), [["below", 300, null], ["above", 350, null]]);
});

test("取不到现价:返回 null,什么都不保存", async () => {
  installFetch(market({}));
  assert.equal(await createAlert("US:MMATQ", 1), null);
  assert.deepEqual(getAlerts(), []);
});

test("闭市时按夜盘价定方向,也按夜盘价检查:价在收盘价与夜盘价之间也不会一存下就触发", async () => {
  mock.timers.setTime(CLOSED);
  installFetch(market({ "US:MU": 100 }));             // 收盘 100,夜盘 105
  assert.equal((await createAlert("US:MU", 103)).dir, "below");
  await pollAlerts(assert.fail);
  await createAlert("US:MU", 110);

  mock.timers.setTime(CLOSED + 200_000);              // 夜盘板的缓存过期,换成新的标记价
  installFetch([[NIGHT[0], { equity_perps: { stocks: [{ symbol: "MU", listing: "US:MU", mark: 111 }], indices: [] } }]]);
  const fired = [];
  await pollAlerts((x) => fired.push(...x));
  assert.deepEqual(fired.map((a) => [a.target, a.triggeredPrice]), [[110, 111]]);
  mock.timers.setTime(OPEN);
});

test("按夜盘价定的提醒,闭市时夜盘价取不到就先不查:收盘价本来就在目标的另一侧", async () => {
  mock.timers.setTime(CLOSED + 600_000);
  installFetch(market({ "US:MU": 100 }));             // 收盘 100,夜盘 105
  assert.equal((await createAlert("US:MU", 103)).dir, "below");

  mock.timers.setTime(CLOSED + 900_000);
  installFetch(market({ "US:MU": 100 }).slice(1));    // 夜盘数据整份取不到
  await pollAlerts(assert.fail);

  mock.timers.setTime(OPEN + 86400_000);              // 下一个交易日开市后照常按实价查
  installFetch(market({ "US:MU": 102 }));
  const fired = [];
  await pollAlerts((x) => fired.push(...x));
  assert.deepEqual(fired.map((a) => [a.target, a.triggeredPrice]), [[103, 102]]);
  mock.timers.setTime(OPEN);
});

test("一只迟迟取不到时,其余提醒照常触发,且只触发一次", async () => {
  mock.timers.setTime(OPEN + 3600_000);
  installFetch(market({ "US:NVDA": 134, "US:GONE": 9 }));
  await createAlert("US:NVDA", 130);
  await createAlert("US:GONE", 5);

  mock.timers.setTime(OPEN + 3700_000);
  let release;
  const stuck = new Promise((resolve) => { release = resolve; });
  installFetch([...market({ "US:NVDA": 129 }).slice(0, 2), [/allorigins|codetabs|corsproxy/, () => stuck]]);
  const fired = [];
  const round = pollAlerts((x) => fired.push(...x));
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  assert.deepEqual(fired.map((a) => [a.symbol, a.dir, a.triggeredPrice]), [["US:NVDA", "below", 129]]);

  release({});
  await round;
  await pollAlerts((x) => fired.push(...x));
  assert.equal(fired.length, 1);
});
