// 规则化(非 LLM)技术分析,与 stock_core/analysis/signals.py 严格同口径(评分 v2)。
// v1 缺陷:正分只有 趋势20+排列15+MACD15=50,RSI/布林加分与趋势互斥 → 看多股全卡 50。
// v2:10 因子,强趋势+强动能+接近新高可拉开 50~90 区分度。口径见 docs/methodology.md。
import { atr, bollinger, kdj, last, macd, MAX_VOLUME_RATIO, pctReturn, rsi, sma, volumeRatio } from "./indicators";
import type { Bar } from "./datasource";
import { getLang, term, translate, type Key, type Lang, type T } from "./i18n";
import { priceDecimals } from "./price";

export interface Signal { name: string; verdict: string; detail: string }
export interface Analysis {
  price: number | null;
  score: number;
  verdict: string;
  summary: string;
  signals: Signal[];
  indicators: Record<string, number | null>;
  /** 上市不满一年,52 周高低从上市那天算起。 */
  newlyListed: boolean;
}

/** 这批 K 线的周期与请求的区间。 */
export interface BarView { interval: string; range: string }

// verdict 是和 Python 侧、feed 数据共用的标识词,任何语言下都保持原值;展示时用 term() 换成当前语言。
const BULL = "看多"; // i18n-ignore: 标识词,与 Python 侧一致
const BEAR = "看空"; // i18n-ignore: 标识词,与 Python 侧一致
const NEUTRAL = "中性"; // i18n-ignore: 标识词,与 Python 侧一致
const OVERBOUGHT = "超买"; // i18n-ignore: 标识词,与 Python 侧一致
const OVERSOLD = "超卖"; // i18n-ignore: 标识词,与 Python 侧一致
const STRONG_BULL = "强烈看多"; // i18n-ignore: 标识词,与 Python 侧一致
const STRONG_BEAR = "强烈看空"; // i18n-ignore: 标识词,与 Python 侧一致

const DAY_S = 86400;
const RANGE_DAYS: Record<string, number> = { "6mo": 182, "1y": 365, "2y": 730, "5y": 1826 };
const HOLIDAY_S = 10 * DAY_S; // 区间的头一天可能正赶上长假,第一根最多晚这么久

/** 评分与近 1、3 月涨跌的窗口按根数取:股票的日线,与 Python 侧同口径。加密周末也有日线,252 根只有 252 天,和周线、小时线一样按时间戳取。 */
function byCount(bars: Bar[], view?: BarView): boolean {
  if (!view) return true;
  const week = bars.slice(-8);
  return view.interval === "1d" && !(week.length === 8 && week[7].time - week[0].time <= 7 * DAY_S);
}

/**
 * 最近 52 周(365 天)的 K 线。不数根数:韩股、日股长假多,252 根日线会超过一年,加密又不到一年。
 * full 为假表示上市不满一年,从上市那天算起:第一根明显晚于请求的起点才算。小时线除外,它能取到多长因市场而异;
 * 只有一根也不算,那是数据源缺历史(US:ROKU 的两年日线只剩停牌那天)。
 * 两种情况都不是,说明取来的数据盖不住一年,返回 null。没有传 view 时当作足够长的日线,取 252 根,与 Python 侧同口径。
 */
export function yearBars(bars: Bar[], view?: BarView): { bars: Bar[]; full: boolean } | null {
  if (!bars.length) return null;
  if (!view) return { bars: bars.slice(-252), full: true };
  const first = bars[0].time, since = bars[bars.length - 1].time - 365 * DAY_S;
  const year = bars.filter((b) => b.time > since);   // 恰好一年前的那天不算,与雅虎的官方值一致
  if (first <= since + HOLIDAY_S) return { bars: year, full: true };
  const asked = Date.now() / 1000 - RANGE_DAYS[view.range] * DAY_S;
  return view.interval !== "1h" && bars.length > 1 && first > asked + HOLIDAY_S ? { bars: year, full: false } : null;
}

/** 近一段时间的涨跌:股票的日线数 count 根,其他取 days 天前那一根的收盘;数据不够长时为空。 */
function returnOver(bars: Bar[], view: BarView | undefined, count: number, days: number): number | null {
  if (!bars.length || byCount(bars, view)) return pctReturn(bars.map((b) => b.close), count);
  const { time, close } = bars[bars.length - 1];
  const base = bars.filter((b) => b.time <= time - days * DAY_S).pop();
  return base ? (close / base.close - 1) * 100 : null;
}

/** name、detail、summary 按 lang 生成;verdict 与评分不随语言变化。view 省略时当作足够长的日线。 */
export function analyze(bars: Bar[], lang: Lang = getLang(), view?: BarView): Analysis {
  const t: T = (key, params) => translate(lang, key, params);
  const daily = byCount(bars, view);
  const closes = bars.map((b) => b.close);
  const highs = bars.map((b) => b.high);
  const lows = bars.map((b) => b.low);
  const volumes = bars.map((b) => b.volume);
  const price = closes.length ? closes[closes.length - 1] : null;
  const sma20 = last(sma(closes, 20));
  const sma50 = last(sma(closes, 50));
  const sma200 = last(sma(closes, 200));
  const rsi14 = last(rsi(closes, 14));
  const m = macd(closes);
  const macdV = last(m.line), macdS = last(m.sig);
  const bb = bollinger(closes, 20, 2);
  const bbUp = last(bb.up), bbLo = last(bb.lo);
  const kdjV = kdj(highs, lows, closes, 9);
  const ret1m = returnOver(bars, view, 21, 30);
  const year = yearBars(bars, view);

  const signals: Signal[] = [];
  let score = 0;

  // 1) 趋势:价格 vs MA50(±20)
  if (price !== null && sma50 !== null) {
    const name = t("analysis.signals.name.trend");
    const params = { price: price.toFixed(priceDecimals(price)), ma: sma50.toFixed(priceDecimals(price)) };
    if (price > sma50) { signals.push({ name, verdict: BULL, detail: t("analysis.signals.detail.trendAbove", params) }); score += 20; }
    else { signals.push({ name, verdict: BEAR, detail: t("analysis.signals.detail.trendBelow", params) }); score -= 20; }
  }
  // 2) 长期排列:MA50 vs MA200(±15)
  if (sma50 !== null && sma200 !== null) {
    if (sma50 > sma200) { signals.push({ name: "MA50/MA200", verdict: BULL, detail: t("analysis.signals.detail.maLongBull") }); score += 15; }
    else { signals.push({ name: "MA50/MA200", verdict: BEAR, detail: t("analysis.signals.detail.maLongBear") }); score -= 15; }
  }
  // 3) 短期动能:MA20 vs MA50(±10)
  if (sma20 !== null && sma50 !== null) {
    if (sma20 > sma50) { signals.push({ name: "MA20/MA50", verdict: BULL, detail: t("analysis.signals.detail.maShortBull") }); score += 10; }
    else { signals.push({ name: "MA20/MA50", verdict: BEAR, detail: t("analysis.signals.detail.maShortBear") }); score -= 10; }
  }
  // 4) RSI 分段
  if (rsi14 !== null) {
    const name = "RSI(14)";
    const v = rsi14.toFixed(1);
    if (rsi14 >= 80) { signals.push({ name, verdict: OVERBOUGHT, detail: t("analysis.signals.detail.rsiHot", { rsi: v }) }); score -= 15; }
    else if (rsi14 >= 70) { signals.push({ name, verdict: OVERBOUGHT, detail: `RSI ${v} ≥ 70` }); score -= 5; }
    else if (rsi14 >= 55) { signals.push({ name, verdict: BULL, detail: t("analysis.signals.detail.rsiStrong", { rsi: v }) }); score += 10; }
    else if (rsi14 > 45) { signals.push({ name, verdict: NEUTRAL, detail: `RSI ${v}` }); }
    else if (rsi14 > 30) { signals.push({ name, verdict: BEAR, detail: t("analysis.signals.detail.rsiWeak", { rsi: v }) }); score -= 5; }
    else { signals.push({ name, verdict: OVERSOLD, detail: `RSI ${v} ≤ 30` }); score += 10; }
  }
  // 5) MACD vs 信号线(±10)+ 6) 零轴(±5)
  if (macdV !== null && macdS !== null) {
    const zero = t("analysis.signals.name.macdZero");
    if (macdV > macdS) { signals.push({ name: "MACD", verdict: BULL, detail: t("analysis.signals.detail.macdAbove") }); score += 10; }
    else { signals.push({ name: "MACD", verdict: BEAR, detail: t("analysis.signals.detail.macdBelow") }); score -= 10; }
    if (macdV > 0) { signals.push({ name: zero, verdict: BULL, detail: t("analysis.signals.detail.difAbove") }); score += 5; }
    else { signals.push({ name: zero, verdict: BEAR, detail: t("analysis.signals.detail.difBelow") }); score -= 5; }
  }
  // 7) 布林带(±5)
  if (price !== null && bbUp !== null && bbLo !== null) {
    const name = t("analysis.signals.name.boll");
    if (price >= bbUp) { signals.push({ name, verdict: OVERBOUGHT, detail: t("analysis.signals.detail.bollUpper") }); score -= 5; }
    else if (price <= bbLo) { signals.push({ name, verdict: OVERSOLD, detail: t("analysis.signals.detail.bollLower") }); score += 5; }
    else signals.push({ name, verdict: NEUTRAL, detail: t("analysis.signals.detail.bollInside") });
  }
  // 8) 52周接近度(股票的日线需 ≥200 根,其他需盖满一年):用最高收盘价,展示的 52 周高低用盘中价
  const top = daily ? (closes.length >= 200 ? closes.slice(-252) : []) : year?.full ? year.bars.map((b) => b.close) : [];
  const topClose = Math.max(0, ...top);
  if (price !== null && topClose > 0) {
    const name = t("analysis.signals.name.pos52w");
    const near = price / topClose;
    const fromHigh = ((near - 1) * 100).toFixed(1);
    if (near >= 0.95) { signals.push({ name, verdict: BULL, detail: t("analysis.signals.detail.nearHigh", { pct: fromHigh }) }); score += 10; }
    else if (near >= 0.80) { signals.push({ name, verdict: BULL, detail: t("analysis.signals.detail.upperRange", { pct: fromHigh }) }); score += 5; }
    else if (near <= 0.60) { signals.push({ name, verdict: BEAR, detail: t("analysis.signals.detail.drawdown", { pct: ((1 - near) * 100).toFixed(0) }) }); score -= 5; }
    else signals.push({ name, verdict: NEUTRAL, detail: t("analysis.signals.detail.fromHigh", { pct: fromHigh }) });
  }
  // 9) 近1月动量(±5)
  if (ret1m !== null) {
    const name = t("analysis.signals.name.mom1m");
    const detail: Key = daily ? "analysis.signals.detail.mom1m" : "analysis.signals.detail.mom30d";
    if (ret1m >= 8) { signals.push({ name, verdict: BULL, detail: t(detail, { pct: `+${ret1m.toFixed(1)}` }) }); score += 5; }
    else if (ret1m <= -8) { signals.push({ name, verdict: BEAR, detail: t(detail, { pct: ret1m.toFixed(1) }) }); score -= 5; }
  }
  // 10) 量价配合(±5):量比≥1.5(基期=前20根均量,与 backend 一致)
  if (volumes.length >= 21 && closes.length >= 2) {
    const baseVol = volumes.slice(-21, -1).reduce((s, x) => s + x, 0) / 20;
    if (baseVol > 0) {
      const vr = volumes[volumes.length - 1] / baseVol;
      if (vr >= 1.5 && vr < MAX_VOLUME_RATIO) {
        const name = t("analysis.signals.name.volPrice");
        const params = { ratio: vr.toFixed(1) };
        if (closes[closes.length - 1] >= closes[closes.length - 2]) { signals.push({ name, verdict: BULL, detail: t("analysis.signals.detail.volUp", params) }); score += 5; }
        else { signals.push({ name, verdict: BEAR, detail: t("analysis.signals.detail.volDown", params) }); score -= 5; }
      }
    }
  }

  score = Math.max(-100, Math.min(100, score));
  const verdict = score >= 50 ? STRONG_BULL : score >= 20 ? BULL : score > -20 ? NEUTRAL : score > -50 ? BEAR : STRONG_BEAR;
  const bull = signals.filter((s) => s.verdict === BULL || s.verdict === OVERSOLD).length;
  const bear = signals.filter((s) => s.verdict === BEAR || s.verdict === OVERBOUGHT).length;
  const summary = t("analysis.signals.summary", { verdict: term(t, verdict), score, bull, bear });

  return {
    price, score, verdict, summary, signals, newlyListed: year?.full === false,
    indicators: {
      sma20, sma50, sma200, rsi14, macd: macdV, macd_signal: macdS, bb_upper: bbUp, bb_lower: bbLo,
      return_1m_pct: ret1m, return_3m_pct: returnOver(bars, view, 63, 91),
      high_52w: year ? Math.max(...year.bars.map((b) => b.high)) : null,
      low_52w: year ? Math.min(...year.bars.map((b) => b.low)) : null,
      // 展示型扩展指标(不参与评分)
      atr14: atr(highs, lows, closes, 14),
      kdj_k: kdjV.k, kdj_d: kdjV.d, kdj_j: kdjV.j,
      vol_ratio: volumeRatio(volumes, 20),
    },
  };
}
