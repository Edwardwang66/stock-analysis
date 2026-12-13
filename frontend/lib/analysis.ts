// 规则化(非 LLM)技术分析,与 stock_core/analysis/signals.py 严格同口径(评分 v2)。
// v1 缺陷:正分只有 趋势20+排列15+MACD15=50,RSI/布林加分与趋势互斥 → 看多股全卡 50。
// v2:10 因子,强趋势+强动能+接近新高可拉开 50~90 区分度。口径见 docs/methodology.md。
import { atr, bollinger, kdj, last, macd, pctReturn, rsi, sma, volumeRatio } from "./indicators";
import type { Bar } from "./datasource";
import { getLang, term, translate, type Lang, type T } from "./i18n";

export interface Signal { name: string; verdict: string; detail: string }
export interface Analysis {
  price: number | null;
  score: number;
  verdict: string;
  summary: string;
  signals: Signal[];
  indicators: Record<string, number | null>;
}

// verdict 是和 Python 侧、feed 数据共用的标识词,任何语言下都保持原值;展示时用 term() 换成当前语言。
const BULL = "看多"; // i18n-ignore: 标识词,与 Python 侧一致
const BEAR = "看空"; // i18n-ignore: 标识词,与 Python 侧一致
const NEUTRAL = "中性"; // i18n-ignore: 标识词,与 Python 侧一致
const OVERBOUGHT = "超买"; // i18n-ignore: 标识词,与 Python 侧一致
const OVERSOLD = "超卖"; // i18n-ignore: 标识词,与 Python 侧一致
const STRONG_BULL = "强烈看多"; // i18n-ignore: 标识词,与 Python 侧一致
const STRONG_BEAR = "强烈看空"; // i18n-ignore: 标识词,与 Python 侧一致

/** name、detail、summary 按 lang 生成;verdict 与评分不随语言变化。 */
export function analyze(bars: Bar[], lang: Lang = getLang()): Analysis {
  const t: T = (key, params) => translate(lang, key, params);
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
  const ret1m = pctReturn(closes, 21);
  const hi52 = closes.length ? Math.max(...closes.slice(-252)) : null;
  const lo52 = closes.length ? Math.min(...closes.slice(-252)) : null;

  const signals: Signal[] = [];
  let score = 0;

  // 1) 趋势:价格 vs MA50(±20)
  if (price !== null && sma50 !== null) {
    const name = t("analysis.signals.name.trend");
    const params = { price: price.toFixed(2), ma: sma50.toFixed(2) };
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
  // 8) 52周接近度(需 ≥200 根)
  if (price !== null && hi52 !== null && closes.length >= 200 && hi52 > 0) {
    const name = t("analysis.signals.name.pos52w");
    const near = price / hi52;
    const fromHigh = ((near - 1) * 100).toFixed(1);
    if (near >= 0.95) { signals.push({ name, verdict: BULL, detail: t("analysis.signals.detail.nearHigh", { pct: fromHigh }) }); score += 10; }
    else if (near >= 0.80) { signals.push({ name, verdict: BULL, detail: t("analysis.signals.detail.upperRange", { pct: fromHigh }) }); score += 5; }
    else if (near <= 0.60) { signals.push({ name, verdict: BEAR, detail: t("analysis.signals.detail.drawdown", { pct: ((1 - near) * 100).toFixed(0) }) }); score -= 5; }
    else signals.push({ name, verdict: NEUTRAL, detail: t("analysis.signals.detail.fromHigh", { pct: fromHigh }) });
  }
  // 9) 近1月动量(±5)
  if (ret1m !== null) {
    const name = t("analysis.signals.name.mom1m");
    if (ret1m >= 8) { signals.push({ name, verdict: BULL, detail: t("analysis.signals.detail.mom1m", { pct: `+${ret1m.toFixed(1)}` }) }); score += 5; }
    else if (ret1m <= -8) { signals.push({ name, verdict: BEAR, detail: t("analysis.signals.detail.mom1m", { pct: ret1m.toFixed(1) }) }); score -= 5; }
  }
  // 10) 量价配合(±5):量比≥1.5(基期=前20根均量,与 backend 一致)
  if (volumes.length >= 21 && closes.length >= 2) {
    const baseVol = volumes.slice(-21, -1).reduce((s, x) => s + x, 0) / 20;
    if (baseVol > 0) {
      const vr = volumes[volumes.length - 1] / baseVol;
      if (vr >= 1.5) {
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
    price, score, verdict, summary, signals,
    indicators: {
      sma20, sma50, sma200, rsi14, macd: macdV, macd_signal: macdS, bb_upper: bbUp, bb_lower: bbLo,
      return_1m_pct: ret1m, return_3m_pct: pctReturn(closes, 63),
      high_52w: hi52, low_52w: lo52,
      // 展示型扩展指标(不参与评分)
      atr14: atr(highs, lows, closes, 14),
      kdj_k: kdjV.k, kdj_d: kdjV.d, kdj_j: kdjV.j,
      vol_ratio: volumeRatio(volumes, 20),
    },
  };
}
