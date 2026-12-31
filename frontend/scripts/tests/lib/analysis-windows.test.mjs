// 「52 周」「近 1 月」「近 3 月」说的是日历时间:换周期、换区间都要得到同一个数,数据不够长就留空。
import assert from "node:assert/strict";
import test from "node:test";

import { analyze, yearBars } from "../../../lib/analysis.ts";

const DAY = 86400;
const MONDAY = Date.parse("2026-12-28T00:00:00Z") / 1000;
const TODAY = MONDAY + 3 * DAY; // 周四,最后一根日线

/** 平缓起伏、最近四周涨到 100 的收盘价,另有四根长影线:一年内的高点 200、低点 40,一年以前的高点 300、低点 20。 */
const close = (ago) => 100 + 5 * Math.sin(ago / 60) - (12 * Math.min(ago, 28)) / 28;
const WICKS = { 343: [200, null], 178: [null, 40], 402: [300, null], 416: [null, 20] };
function dailyBars(days, weekends = false) {
  const bars = [];
  for (let ago = days; ago >= 0; ago--) {
    const time = TODAY - ago * DAY;
    if (!weekends && [0, 6].includes(new Date(time * 1000).getUTCDay())) continue;
    const [high, low] = WICKS[ago] ?? [];
    bars.push({ time: time + 52200, open: close(ago + 1), high: high ?? close(ago) + 3, low: low ?? close(ago) - 3, close: close(ago), volume: 100 });
  }
  return bars;
}
const merge = (group, time) => ({
  time, open: group[0].open, close: group.at(-1).close, volume: group.reduce((s, b) => s + b.volume, 0),
  high: Math.max(...group.map((b) => b.high)), low: Math.min(...group.map((b) => b.low)),
});
const weekly = (bars) => {
  const weeks = Map.groupBy(bars, (b) => MONDAY - Math.ceil((MONDAY - (b.time - 52200)) / (7 * DAY)) * 7 * DAY);
  return [...weeks].map(([time, group]) => merge(group, time));
};
const hourly = (bars) => bars.flatMap((b) => Array.from({ length: 7 }, (_, i) => ({ ...b, time: b.time + i * 3600, volume: b.volume / 7 })));

const show = (bars, interval, range) => {
  const { indicators: i, newlyListed } = analyze(bars, "zh", { interval, range });
  return [i.high_52w, i.low_52w, newlyListed];
};
const near = (a, b, tolerance, what) => assert.ok(Math.abs(a - b) <= tolerance, `${what}: ${a} 与 ${b}`);

test.beforeEach((t) => t.mock.timers.enable({ apis: ["Date"], now: (TODAY + 70000) * 1000 }));

test("52 周高低取盘中价,日线、周线、小时线一致,一年以前的不算", () => {
  const bars = dailyBars(730);
  assert.deepEqual(show(bars, "1d", "2y"), [200, 40, false]);
  assert.deepEqual(show(weekly(bars), "1wk", "2y"), [200, 40, false]);
  assert.deepEqual(show(weekly(dailyBars(1826)), "1wk", "5y"), [200, 40, false]);
  assert.deepEqual(show(hourly(bars), "1h", "2y"), [200, 40, false]);
  assert.deepEqual(show(dailyBars(365), "1d", "1y"), [200, 40, false]);
  assert.deepEqual(show(dailyBars(357), "1d", "1y"), [200, 40, false]); // 区间开头正赶上长假
});

test("长假多的市场(日股、韩股)252 根日线不止一年:52 周仍按日历取", () => {
  const bars = dailyBars(730).filter((b) => { const ago = (TODAY + 52200 - b.time) / DAY; return ago < 60 || ago > 125; });
  assert.ok(bars.at(-252).time < TODAY - 410 * DAY);       // 数 252 根会数到 402 天前的 300
  assert.deepEqual(show(bars, "1d", "2y"), [200, 40, false]);
});

test("加密周末也有日线:252 根只有 252 天,52 周与近 1、3 月都按日历取", () => {
  const coin = dailyBars(730, true); // 200 的长影线在 343 天前,数 252 根就漏掉了
  assert.deepEqual(show(coin, "1d", "2y"), [200, 40, false]);
  assert.deepEqual(show(dailyBars(364, true), "1d", "1y"), [200, 40, false]);
  const { indicators: i, signals } = analyze(coin, "zh", { interval: "1d", range: "2y" });
  near(i.return_1m_pct, (close(0) / close(30) - 1) * 100, 1e-9, "近 30 天");
  near(i.return_3m_pct, (close(0) / close(91) - 1) * 100, 1e-9, "近 91 天");
  assert.match(signals.find((s) => s.name === "1月动量").detail, /^近 30 天 /);
});

test("趋势说明里的价格按价位取小数位", () => {
  const cents = dailyBars(120).map((b) => ({ ...b, open: b.open / 1e7, high: b.high / 1e7, low: b.low / 1e7, close: b.close / 1e7 }));
  const detail = analyze(cents, "zh", { interval: "1d", range: "6mo" }).signals[0].detail;
  assert.match(detail, /^价格 0\.0000\d{4} 在 MA50 0\.0000\d{4} /);
});

test("数据盖不住一年就留空,不拿更短的区间冒充", () => {
  assert.deepEqual(show(dailyBars(182), "1d", "6mo"), [null, null, false]);
  assert.deepEqual(show(hourly(dailyBars(91)), "1h", "2y"), [null, null, false]); // 直连的小时线最多 3 个月,与选的区间无关
  assert.equal(yearBars([], { interval: "1d", range: "2y" }), null);
});

test("上市不满一年:从上市那天算起并标明;停牌缺历史的不算", () => {
  const bars = dailyBars(120);
  const top = Math.max(...bars.map((b) => b.high));
  assert.deepEqual(show(bars, "1d", "2y"), [top, Math.min(...bars.map((b) => b.low)), true]);
  assert.deepEqual(show(bars, "1d", "6mo").slice(0, 1), [top]);
  assert.deepEqual(show(weekly(bars), "1wk", "1y").slice(2), [true]);
  assert.deepEqual(show(bars.slice(-1), "1d", "2y"), [null, null, false]); // US:ROKU:两年日线只剩一根
  const halted = dailyBars(365).slice(0, -40);                             // 停牌两个月:起点就是请求的起点,不是新上市
  assert.deepEqual(show(halted, "1d", "1y"), [null, null, false]);
});

test("近 1 月、近 3 月:周线与小时线按 30、91 天取,和日线接近;不够长时留空", () => {
  const bars = dailyBars(730);
  const d = analyze(bars, "zh", { interval: "1d", range: "2y" }).indicators;
  near(d.return_1m_pct, (close(0) / close(29) - 1) * 100, 1e-9, "日线 21 根");
  for (const [view, interval, tolerance] of [[weekly(bars), "1wk", 1], [hourly(bars), "1h", 1]]) {
    const i = analyze(view, "zh", { interval, range: "2y" }).indicators;
    near(i.return_1m_pct, d.return_1m_pct, tolerance, `${interval} 近 1 月`);
    near(i.return_3m_pct, d.return_3m_pct, tolerance, `${interval} 近 3 月`);
  }
  const short = analyze(hourly(dailyBars(20)), "zh", { interval: "1h", range: "2y" }).indicators; // 币安小时线只有 500 根
  assert.deepEqual([short.return_1m_pct, short.return_3m_pct], [null, null]);
});

test("评分的 52 周位置用最高收盘价;周线盖满一年才算,文字写明实际口径", () => {
  const signal = (bars, interval, range, name) => analyze(bars, "zh", { interval, range }).signals.find((s) => s.name === name)?.detail;
  const bars = dailyBars(730);
  const want = "距 52 周最高收盘价 0.0%,接近新高(动量偏强)"; // 盘中到过 200,拿它比就成了深度回撤
  assert.equal(signal(bars, "1d", "2y", "52周位置"), want);
  assert.equal(signal(weekly(bars), "1wk", "2y", "52周位置"), want);
  assert.equal(signal(hourly(dailyBars(91)), "1h", "2y", "52周位置"), undefined);
  assert.match(signal(bars, "1d", "2y", "1月动量"), /^近 21 交易日 /);
  assert.match(signal(weekly(bars), "1wk", "2y", "1月动量"), /^近 30 天 /);
});
