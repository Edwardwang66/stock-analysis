// 资金流向 / 主力资金(估算)—— 对标富途「资金流向」看板。
//
// ⚠️ 方法论与诚实声明:
//   富途等券商的「特大/大/中/小单」与「主力资金」基于 Level-2 *逐笔成交* 数据,
//   按每一笔成交金额分档、按主动买/卖盘方向(内外盘)累计。免费公开行情(Yahoo/Binance)
//   不提供逐笔与买卖盘方向,因此本模块用 **分钟 K 线** 做透明的代理估算:
//     · 单根 K 线的成交额  amt = 典型价(H+L+C)/3 × 成交量
//     · 方向:收盘 vs 上一根收盘(涨→流入 / 跌→流出),近似「内外盘」
//     · 按单根成交额的分位数分档:小单 < P55 < 中单 < P80 < 大单 < P95 < 特大单
//     · 主力资金 = 特大单 + 大单 的净额
//   这是趋势性参考,非真实主力逐笔。要还原券商口径需接入 LV2 逐笔(见 docs/compliance.md)。

import type { Bar } from "./datasource";
import { getLang, translate, type Key, type Lang } from "./i18n";

/** 成交额档位:特大 / 大 / 中 / 小。 */
export type BucketKey = "xl" | "large" | "medium" | "small";
/** 档位的显示名,随语言变化;要按档位判断时用 FlowBucket.key。 */
export type BucketName = string;
export interface FlowBucket { key: BucketKey; name: BucketName; inflow: number; outflow: number; net: number }
export interface FlowPoint { time: number; cumAll: number; cumMain: number }

export interface MoneyFlow {
  inflow: number;          // 总流入
  outflow: number;         // 总流出
  net: number;             // 净流入(>0 流入 / <0 流出)
  buckets: FlowBucket[];   // 特大/大/中/小
  mainInflow: number;      // 主力流入(特大+大)
  mainOutflow: number;
  mainNet: number;         // 主力净额 —— 「主力资金在哪里」的核心
  series: FlowPoint[];     // 累计净流入时间序列(整体 / 主力)
  bars: number;            // 参与计算的样本数(K线 或 逐笔)
  real: boolean;           // true=真实逐笔(暗号 Binance);false=K线估算
  note: string;
}

const BUCKET_NAME: Record<BucketKey, Key> = {
  xl: "analysis.moneyflow.bucket.xl", large: "analysis.moneyflow.bucket.large",
  medium: "analysis.moneyflow.bucket.medium", small: "analysis.moneyflow.bucket.small",
};

function newBuckets(lang: Lang): Record<BucketKey, FlowBucket> {
  const make = (key: BucketKey): FlowBucket => ({ key, name: translate(lang, BUCKET_NAME[key]), inflow: 0, outflow: 0, net: 0 });
  return { xl: make("xl"), large: make("large"), medium: make("medium"), small: make("small") };
}

function emptyFlow(real: boolean, lang: Lang): MoneyFlow {
  const b = newBuckets(lang);
  return {
    inflow: 0, outflow: 0, net: 0, mainInflow: 0, mainOutflow: 0, mainNet: 0,
    buckets: [b.xl, b.large, b.medium, b.small],
    series: [], bars: 0, real, note: translate(lang, "analysis.moneyflow.note.empty"),
  };
}

// 由「逐笔成交」直接计算资金流向(暗号 Binance aggTrades 为真实主动买卖盘)。
// trades: { amt 成交额, buy 是否主动买入, time 秒 }
export function flowFromTrades(
  trades: { amt: number; buy: boolean; time: number }[],
  real = true,
  lang: Lang = getLang(),
): MoneyFlow {
  if (trades.length < 4) return emptyFlow(real, lang);
  const sorted = trades.map((t) => t.amt).filter((x) => x > 0).sort((a, b) => a - b);
  const tSmall = quantile(sorted, 0.55), tMed = quantile(sorted, 0.8), tLarge = quantile(sorted, 0.95);
  const buckets = newBuckets(lang);
  const series: FlowPoint[] = [];
  let cumAll = 0, cumMain = 0;
  for (const t of trades) {
    if (t.amt <= 0) continue;
    const bk = t.amt > tLarge ? buckets.xl : t.amt > tMed ? buckets.large : t.amt > tSmall ? buckets.medium : buckets.small;
    if (t.buy) bk.inflow += t.amt; else bk.outflow += t.amt;
    const signed = (t.buy ? 1 : -1) * t.amt;
    cumAll += signed;
    if (bk === buckets.xl || bk === buckets.large) cumMain += signed;
    series.push({ time: t.time, cumAll, cumMain });
  }
  const list = [buckets.xl, buckets.large, buckets.medium, buckets.small];
  list.forEach((b) => { b.net = b.inflow - b.outflow; });
  const inflow = list.reduce((s, b) => s + b.inflow, 0);
  const outflow = list.reduce((s, b) => s + b.outflow, 0);
  const mainInflow = buckets.xl.inflow + buckets.large.inflow;
  const mainOutflow = buckets.xl.outflow + buckets.large.outflow;
  const mainNet = mainInflow - mainOutflow;
  const note = translate(lang, mainNet > 0 ? "analysis.moneyflow.note.tradesIn"
    : mainNet < 0 ? "analysis.moneyflow.note.tradesOut" : "analysis.moneyflow.note.balanced");
  return {
    inflow, outflow, net: inflow - outflow, buckets: list,
    mainInflow, mainOutflow, mainNet, series, bars: trades.length, real, note,
  };
}

function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

const SPIKE = 8, NEIGHBOURS = 3, LIVE_S = 1800;
const utcDay = (t: number) => Math.floor(t / 86400);

/**
 * 压掉分钟成交量里的毛刺。雅虎的分钟线常有一两根混进大宗成交的补报或重复计数,单根就超过全天的量
 * (2026-12-31 SPY 的 5 分钟量合计是日线的 2.8 倍,NVDA 当月 22 天里有 12 天超过日线)。
 * 分钟量合计超过当天日线的日子,把比前后各 3 根的中位数大 8 倍以上的那几根按中位数计。合计不超的日子不动,大单可能是
 * 真的;没有日线可对照的日子也不动:正常的日子里,六天就有一天出现这么大的真单。每天首末两根含集合竞价,本来就大,不动。
 * 盘中的日线量与分钟合计几乎相等,又可能是几分钟前取的:最后一根在半小时之内时,超出一成才算。走完的日子留千分之一:
 * 美股半日市的日线量就是分钟量的合计,只差几股。
 * 各市场交易时段的 UTC 日期都等于交易日,按它分天。
 */
export function dampSpikes(bars: Bar[], daily: Bar[], now = Date.now()): Bar[] {
  const official = new Map(daily.map((b) => [utcDay(b.time), b.volume]));
  const days = new Map<number, number[]>();   // 交易日 → 有成交的那几根的下标
  bars.forEach((b, i) => {
    if (b.volume > 0) days.set(utcDay(b.time), [...(days.get(utcDay(b.time)) ?? []), i]);
  });
  const out = [...bars];
  for (const [day, at] of days) {
    const live = now / 1000 - bars[at[at.length - 1]].time < LIVE_S;
    const limit = (official.get(day) ?? 0) * (live ? 1.1 : 1.001);
    if (!limit || at.reduce((sum, i) => sum + bars[i].volume, 0) <= limit) continue;
    for (let k = 1; k < at.length - 1; k++) {
      const around = [...at.slice(Math.max(0, k - NEIGHBOURS), k), ...at.slice(k + 1, k + 1 + NEIGHBOURS)].map((i) => bars[i].volume).sort((a, b) => a - b);
      const mid = (around[(around.length - 1) >> 1] + around[around.length >> 1]) / 2;
      if (bars[at[k]].volume > SPIKE * mid) out[at[k]] = { ...bars[at[k]], volume: mid };
    }
  }
  return out;
}

export function computeMoneyFlow(bars: Bar[], lang: Lang = getLang()): MoneyFlow {
  if (bars.length < 4) return emptyFlow(false, lang);

  // 单根成交额
  const amt = bars.map((b) => ((b.high + b.low + b.close) / 3) * (b.volume || 0));
  const sorted = amt.filter((x) => x > 0).sort((a, b) => a - b);
  // 分档阈值(按成交额分位数,自适应不同标的的量级)
  const tSmall = quantile(sorted, 0.55);
  const tMed = quantile(sorted, 0.8);
  const tLarge = quantile(sorted, 0.95);

  const buckets = newBuckets(lang);

  const series: FlowPoint[] = [];
  let cumAll = 0, cumMain = 0;

  for (let i = 0; i < bars.length; i++) {
    const a = amt[i];
    if (a <= 0) { series.push({ time: bars[i].time, cumAll, cumMain }); continue; }
    // 方向:收盘 vs 上一根收盘(首根用 收盘 vs 开盘)
    const ref = i > 0 ? bars[i - 1].close : bars[i].open;
    const sign = bars[i].close > ref ? 1 : bars[i].close < ref ? -1 : 0;
    if (sign === 0) { series.push({ time: bars[i].time, cumAll, cumMain }); continue; }

    const bk = a > tLarge ? buckets.xl : a > tMed ? buckets.large : a > tSmall ? buckets.medium : buckets.small;
    if (sign > 0) bk.inflow += a; else bk.outflow += a;

    const signed = sign * a;
    cumAll += signed;
    if (bk === buckets.xl || bk === buckets.large) cumMain += signed;
    series.push({ time: bars[i].time, cumAll, cumMain });
  }

  const list = [buckets.xl, buckets.large, buckets.medium, buckets.small];
  list.forEach((b) => { b.net = b.inflow - b.outflow; });

  const inflow = list.reduce((s, b) => s + b.inflow, 0);
  const outflow = list.reduce((s, b) => s + b.outflow, 0);
  const mainInflow = buckets.xl.inflow + buckets.large.inflow;
  const mainOutflow = buckets.xl.outflow + buckets.large.outflow;
  const mainNet = mainInflow - mainOutflow;
  const net = inflow - outflow;

  const where =
    mainNet > 0
      ? translate(lang, "analysis.moneyflow.note.barsIn", { bucket: (buckets.xl.net >= 0 ? buckets.xl : buckets.large).name })
      : mainNet < 0
        ? translate(lang, "analysis.moneyflow.note.barsOut", { bucket: (buckets.xl.net <= 0 ? buckets.xl : buckets.large).name })
        : translate(lang, "analysis.moneyflow.note.balanced");

  return {
    inflow, outflow, net, buckets: list, mainInflow, mainOutflow, mainNet, series,
    bars: bars.length, real: false, note: where,
  };
}

// 金额缩放:中文按「亿 / 万」(对标富途),英文按 B / M / K;纯数值口径,与货币无关。
const AMOUNT_SCALES: Record<Lang, [number, string][]> = {
  en: [[1e9, "B"], [1e6, "M"], [1e3, "K"]],
  zh: [[1e8, "亿"], [1e4, "万"]], // i18n-ignore: 中文金额单位,和除数成对,只在中文界面使用
};

export function fmtAmount(v: number, lang: Lang = getLang()): string {
  const a = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  for (const [unit, suffix] of AMOUNT_SCALES[lang]) {
    if (a >= unit) return `${sign}${(a / unit).toFixed(2)}${suffix}`;
  }
  return `${sign}${a.toFixed(0)}`;
}
