// 指标、评分、缠论的对拍基准:用同一份 OHLCV 计算 TypeScript 实现的输出。
//   node --import ./scripts/tests/lib/ts-hooks.mjs scripts/tests/lib/parity.mjs --write
// 把结果写到 tests/fixtures/parity/expected.json。frontend 的 parity.test.mjs 和 Python 的
// tests/test_parity.py 都和这个文件比较,所以任何一边改了算法,另一边的测试都会失败。
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { analyze } from "../../../lib/analysis.ts";
import { computeChan } from "../../../lib/chan.ts";
import { atr, bollinger, ema, macd, pctReturn, rsi, sma, superTrend, tdSetup } from "../../../lib/indicators.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURE_DIR = path.resolve(here, "../../../../tests/fixtures/parity");
export const EXPECTED = path.join(FIXTURE_DIR, "expected.json");

// 评分里两边都输出的指标;KDJ、量比只在前端展示,波动率只在 Python 侧,不参与对拍
const SHARED_INDICATORS = [
  "sma20", "sma50", "sma200", "rsi14", "macd", "macd_signal", "bb_upper", "bb_lower",
  "atr14", "return_1m_pct", "return_3m_pct", "high_52w", "low_52w",
];

/** 每 5 根取一个点,再加最后 5 根:既覆盖预热段的空值,又不让基准文件过大。 */
export function sample(values) {
  const picked = [];
  for (let i = 0; i < values.length; i++) {
    if (i % 5 === 0 || i >= values.length - 5) picked.push([i, values[i]]);
  }
  return picked;
}

/** 每隔 7 根截断一次重算缠论,记录当时显示的买卖点与背驰:覆盖一买、二买、三买等各种收尾状态。 */
export function chanHistory(bars) {
  const points = [], divergences = [];
  for (let t = 60; t <= bars.length; t += 7) {
    const view = bars.slice(0, t);
    const index = new Map(view.map((b, i) => [b.time, i]));
    const c = computeChan(view, "zh"), d = c.divergence;
    for (const p of c.points) points.push([t, index.get(p.time), p.kind, p.price]);
    if (d) divergences.push([t, d.side, d.degree, d.priceExtended, d.difPull, d.difPeakShrink, d.significant]);
  }
  return { points, divergences };
}

/** 方向序列只记发生变化的位置。 */
export function flips(dir) {
  return dir.flatMap((d, i) => (i === 0 || d !== dir[i - 1] ? [[i, d]] : []));
}

export function snapshot(bars) {
  const closes = bars.map((b) => b.close);
  const highs = bars.map((b) => b.high);
  const lows = bars.map((b) => b.low);
  const m = macd(closes);
  const bb = bollinger(closes, 20, 2);
  // 基准里的信号名是中文(与 Python 侧一致),所以固定用中文词典计算
  const a = analyze(bars, "zh");
  const c = computeChan(bars, "zh");
  const index = new Map(bars.map((b, i) => [b.time, i]));
  const history = chanHistory(bars);
  const trend = superTrend(highs, lows, closes);
  return {
    indicators: {
      sma20: sample(sma(closes, 20)),
      ema12: sample(ema(closes, 12)),
      rsi14: sample(rsi(closes, 14)),
      macd_line: sample(m.line),
      macd_signal: sample(m.sig),
      macd_hist: sample(m.hist),
      bb_upper: sample(bb.up),
      bb_lower: sample(bb.lo),
      atr14: atr(highs, lows, closes, 14),
      return_21: pctReturn(closes, 21),
      td9: tdSetup(highs, lows, closes).map((m) => [m.idx, m.count, m.side, m.perfected, m.runMax]),
      supertrend: sample(trend.st),
      supertrend_dir: flips(trend.dir),
    },
    analysis: {
      score: a.score,
      verdict: a.verdict,
      signals: a.signals.map((s) => [s.name, s.verdict]),
      indicators: Object.fromEntries(SHARED_INDICATORS.map((k) => [k, a.indicators[k] ?? null])),
    },
    chan: {
      fractals: c.fractals.map((f) => [f.idx, f.type, f.price]),
      strokes: c.strokes.map((s) => [s.from.idx, s.to.idx, s.dir, s.area]),
      pivots: c.pivots.map((p) => [p.zg, p.zd, index.get(p.startTime), index.get(p.endTime)]),
      points: c.points.map((p) => [index.get(p.time), p.kind, p.price]),
      history: history.points,
      divergences: history.divergences,
    },
  };
}

export function computeAll() {
  const series = JSON.parse(readFileSync(path.join(FIXTURE_DIR, "ohlcv.json"), "utf8"));
  return Object.fromEntries(Object.entries(series).map(([name, bars]) => [name, snapshot(bars)]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes("--write")) {
    console.error("用法: node --import ./scripts/tests/lib/ts-hooks.mjs scripts/tests/lib/parity.mjs --write");
    process.exit(2);
  }
  writeFileSync(EXPECTED, JSON.stringify(computeAll()) + "\n");
  console.log(`已写入 ${path.relative(process.cwd(), EXPECTED)}`);
}
