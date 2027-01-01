// 首页用到的纯函数:排序、分组、统计、迷你走势取数。不依赖 React。
import type { Quote } from "@/lib/datasource";
import type { IntradayDoc, MarketSnapshot } from "@/lib/feed";
import type { Key } from "@/lib/i18n";
import { GROUP_ORDER, marketOf } from "@/lib/markets";

export type SortMode = "default" | "gainers" | "losers";
export type Quotes = Record<string, Quote | null>;
export type SortFn = ((a: string, b: string) => number) | null;

export const LS_TAB = "ui:tab:v1";
export const LS_SORT = "ui:sort:v1";
export const LS_CLOUD = "ui:cloudpool";

// 报价卡片的错误先存成代号,渲染时再取当前语言的文案
export type QuoteError = "noData" | "stillNoData";
export const QUOTE_ERROR_KEYS: Record<QuoteError, Key> = {
  noData: "home.quotes.noData",
  stillNoData: "home.quotes.stillNoData",
};

export interface MarketGroup { mkt: string; symbols: string[] }
export interface MarketStats { loaded: number; total: number; gainers: number; losers: number; avg: number | null }
export interface Movers { top: Quote[]; bottom: Quote[] }

/** 指数最近 30 个交易日的收盘价(market/history.json,日度)。 */
export function sparkValues(history: MarketSnapshot[], sym: string): number[] {
  const code = sym.replace(/^IDX:/, "");
  const byDay = new Map<string, number>();
  for (const m of history) {
    const c = m.indices?.[code]?.close;
    if (c != null) byDay.set(m.date, c);
  }
  return Array.from(byDay.values()).slice(-30);
}

export function makeSortFn(quotes: Quotes, sortMode: SortMode): SortFn {
  if (sortMode === "gainers") {
    return (a: string, b: string) => (quotes[b]?.changePct ?? -Infinity) - (quotes[a]?.changePct ?? -Infinity);
  }
  if (sortMode === "losers") {
    return (a: string, b: string) => (quotes[a]?.changePct ?? Infinity) - (quotes[b]?.changePct ?? Infinity);
  }
  return null;
}

export function sortSymbols(baseSymbols: string[], sortFn: SortFn): string[] {
  const arr = [...baseSymbols];
  return sortFn ? arr.sort(sortFn) : arr;
}

/** 「全部」视图按市场分组(美股/A股优先),排序在组内生效;其他 tab 返回 null。 */
export function buildGroups(tab: string, baseSymbols: string[], sortFn: SortFn): MarketGroup[] | null {
  if (tab !== "ALL") return null;
  return GROUP_ORDER.map((mkt) => {
    const arr = baseSymbols.filter((s) => marketOf(s) === mkt);
    return { mkt, symbols: sortFn ? arr.sort(sortFn) : arr };
  }).filter((g) => g.symbols.length);
}

function loadedRows(quotes: Quotes, symbols: string[]): Quote[] {
  return symbols.map((s) => quotes[s]).filter((x): x is Quote => Boolean(x));
}

/** 一组标的的涨跌家数与平均涨跌幅;没有涨跌的(停牌、缺昨收)不按 0 摊进平均。 */
export function breadth(quotes: Quotes, symbols: string[]): { rows: number; up: number; down: number; avg: number | null } {
  const rows = loadedRows(quotes, symbols);
  const pcts = rows.map((x) => x.changePct).filter((x): x is number => x != null);
  const up = pcts.filter((x) => x > 0).length;
  const down = pcts.filter((x) => x < 0).length;
  const avg = pcts.length ? pcts.reduce((sum, x) => sum + x, 0) / pcts.length : null;
  return { rows: rows.length, up, down, avg };
}

/** 看板统计:与页面渲染同一个集合(自选 + 当前 tab),数字和卡片一一对应。 */
export function computeStats(quotes: Quotes, symbols: string[]): MarketStats {
  const b = breadth(quotes, symbols);
  return { loaded: b.rows, total: symbols.length, gainers: b.up, losers: b.down, avg: b.avg };
}

/** 今日强弱:从已加载报价派生,不足 6 只时不显示。 */
export function pickMovers(quotes: Quotes, symbols: string[]): Movers | null {
  const rows = symbols
    .map((s) => quotes[s])
    .filter((x): x is Quote => Boolean(x && x.changePct != null));
  if (rows.length < 6) return null;
  const sorted = [...rows].sort((a, b) => (b.changePct ?? 0) - (a.changePct ?? 0));
  return { top: sorted.slice(0, 3), bottom: sorted.slice(-3).reverse() };
}

/** 盘中快照里的事件。快照每 5 分钟一份,超过 30 分钟没更新就是收盘后或周末留下的,不能当成正在发生的。 */
export function freshEvents(live: IntradayDoc | null, now: number): IntradayDoc["events"] {
  return live && now - Date.parse(live.at) <= 30 * 60_000 ? live.events ?? [] : [];
}

/** 带正负号的涨跌幅,如 "+1.23%"。 */
export function signedPct(pct: number, digits = 2): string {
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(digits)}%`;
}
