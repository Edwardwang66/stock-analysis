// 个股页的纯函数与常量:数字格式、CSV 导出、末根 K 线跟价、Pivot 支撑压力位。
import type { Bar, Quote } from "@/lib/datasource";
import type { Key, T } from "@/lib/i18n";
import { pivotPoints, prevMonthHLC, prevWeekHLC } from "@/lib/indicators";

export const RANGES = ["6mo", "1y", "2y", "5y"] as const;
export type RangeKey = (typeof RANGES)[number];
export type IntervalKey = "1d" | "1wk" | "1h";
export const INTERVAL_KEYS: readonly IntervalKey[] = ["1d", "1wk", "1h"];
export const INTERVALS: { k: IntervalKey; label: Key }[] = [
  { k: "1d", label: "symbol.chart.daily" },
  { k: "1wk", label: "symbol.chart.weekly" },
  { k: "1h", label: "symbol.chart.hourly" },
];

/** 这个周期取得到的区间。小时线雅虎最多给两年;加密按每页 1000 根翻页,只取半年。 */
export function rangesFor(symbol: string, interval: IntervalKey): readonly RangeKey[] {
  if (interval !== "1h") return RANGES;
  return symbol.startsWith("CRYPTO:") ? ["6mo"] : ["6mo", "1y", "2y"];
}

/** 选中的区间取不到那么长时,用能取到的最长一档;记住的选择不改,换回日线还是原来那档。 */
export function usableRange(symbol: string, interval: IntervalKey, range: RangeKey): RangeKey {
  const ranges = rangesFor(symbol, interval);
  return ranges.includes(range) ? range : ranges[ranges.length - 1];
}

/** 加载失败的原因;message 为空时界面显示通用文案。 */
export interface LoadError { message: string }

export function fmt(n: number | null | undefined, d = 2): string {
  return n == null ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: d });
}

export function exportCSV(symbol: string, range: string, interval: string, bars: Bar[]) {
  const head = "time,open,high,low,close,volume";
  const lines = bars.map((b) =>
    `${new Date(b.time * 1000).toISOString()},${b.open},${b.high},${b.low},${b.close},${b.volume}`);
  const blob = new Blob(["﻿" + [head, ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${symbol.replace(/[:^.]/g, "_")}_${range}_${interval}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** 只有日线和周线的末根 bar 跟随实时价。 */
export function followsLivePrice(interval: string): boolean {
  return interval === "1d" || interval === "1wk";
}

/** 用实时价修正一根 bar:收盘取实时价,最高最低随之扩展。 */
function withLivePrice(bar: Bar, price: number): Bar {
  return { ...bar, close: price, high: Math.max(bar.high, price), low: Math.min(bar.low, price) };
}

const utcDay = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

/**
 * 报价的交易日与末根 bar 相比:0 就是这一根,1 新的一天(周线:新的一周)已经开始,-1 报价是更早的缓存。
 * 各市场日线时间戳的 UTC 日期都等于交易日;周线的时间戳一律是周一零点(UTC)。
 */
export function quoteVsBar(last: Bar, q: Quote, interval: string): number {
  const session = q.symbol.startsWith("CRYPTO:") ? utcDay(Date.now() / 1000) : q.session;
  if (!session) return 0;
  if (session < utcDay(last.time)) return -1;
  return session > utcDay(last.time + (interval === "1wk" ? 6 * 86400 : 0)) ? 1 : 0;
}

/** 末根 bar 跟价(价格、K线、指标保持同源);报价不属于这一根或价格没变时返回原数组,避免无谓重渲染。 */
export function patchLastBar(prev: Bar[], q: Quote, interval: string): Bar[] {
  const last = prev[prev.length - 1];
  if (!last || !followsLivePrice(interval) || last.close === q.price || quoteVsBar(last, q, interval) !== 0) return prev;
  return [...prev.slice(0, -1), withLivePrice(last, q.price)];
}

/** tone 是 components/Chart.tsx 调色板里的键:图表画在 canvas 上,只能在那里换成当前主题的具体色值。 */
export interface PivotLevel { price: number; label: string; tone: "up" | "upFade" | "down" | "downFade" | "muted" }

/** 周 Pivot 支撑压力(日线才有意义;上一完整周 HLC),有上月数据时再加月 Pivot。 */
export function pivotLevels(bars: Bar[], interval: string, t: T): PivotLevel[] | null {
  if (interval !== "1d" || bars.length < 10) return null;
  const w = prevWeekHLC(bars);
  if (!w) return null;
  const p = pivotPoints(w.H, w.L, w.C);
  const week = (level: string) => t("symbol.chart.weekPivot", { level });
  const month = (level: string) => t("symbol.chart.monthPivot", { level });
  const out: PivotLevel[] = [
    { price: p.R2, label: week("R2"), tone: "down" },
    { price: p.R1, label: week("R1"), tone: "downFade" },
    { price: p.P, label: week("P"), tone: "muted" },
    { price: p.S1, label: week("S1"), tone: "upFade" },
    { price: p.S2, label: week("S2"), tone: "up" },
  ];
  const mo = prevMonthHLC(bars);
  if (mo) {
    const mp = pivotPoints(mo.H, mo.L, mo.C);
    out.push(
      { price: mp.R1, label: month("R1"), tone: "down" },
      { price: mp.P, label: month("P"), tone: "muted" },
      { price: mp.S1, label: month("S1"), tone: "up" },
    );
  }
  return out;
}

/** 把带 {slot} 占位的文案拆成占位前后两段,中间由组件放入链接、加粗等元素。 */
export function splitSlot(text: string, slot: string): [string, string] {
  const at = text.indexOf(`{${slot}}`);
  if (at < 0) return [text, ""];
  return [text.slice(0, at), text.slice(at + slot.length + 2)];
}
