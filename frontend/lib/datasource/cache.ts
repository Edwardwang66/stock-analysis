// 报价与 K 线的缓存:内存(按开市状态分级的新鲜期)+ localStorage(刷新后秒开、断网降级)。
import { marketStatus, noteTrade } from "../marketstatus";
import type { Bar, Quote } from "./types";

// 开市感知分级新鲜期:加密 8s;开市中的市场 15s;休市 5min(价格不动,
// 省下的请求预算让开市标的更"实时")。指数按全球任一关联市场开市即视为活跃。
const CRYPTO_CACHE_MS = 8_000;
const OPEN_CACHE_MS = 15_000;
const CLOSED_CACHE_MS = 300_000;
export function quoteTtl(symbol: string): number {
  if (symbol.startsWith("CRYPTO:")) return CRYPTO_CACHE_MS;
  const market = symbol.split(":")[0];
  if (market === "IDX") {
    return ["US", "HK", "CN", "JP", "KR", "DE", "GB"].some((m) => marketStatus(m).open)
      ? 30_000 : CLOSED_CACHE_MS;
  }
  try {
    return marketStatus(market).open ? OPEN_CACHE_MS : CLOSED_CACHE_MS;
  } catch {
    return OPEN_CACHE_MS;
  }
}
export const quoteCache = new Map<string, { quote: Quote; expires: number }>();
/** 报价进内存缓存。先记成交时刻再算新鲜期:新鲜期看市场状态,而这笔报价可能正说明市场今天休市。 */
export function cacheQuote(quote: Quote, fetchedAt = Date.now()): void {
  noteTrade(quote.symbol, quote.at);
  quoteCache.set(quote.symbol, { quote, expires: fetchedAt + quoteTtl(quote.symbol) });
}
export const quoteInflight = new Map<string, Promise<Quote>>();

// ---- localStorage 持久缓存:刷新/重开页面先用上次数据渲染(秒开),再后台更新 ----
// v3:清洗 v2 时代被 5d-窗口 bug 污染的涨跌幅缓存
const LS_QUOTES = "ds:q:v3";
const LS_BARS_PREFIX = "ds:b:v2:";
const LS_BARS_INDEX = "ds:bidx:v2";
export const QUOTE_STALE_MAX_MS = 10 * 60_000;   // 超过 10 分钟的旧报价不再用于首屏
export const BARS_STALE_MAX_MS = 24 * 3600_000;  // K线断网降级上限
const MAX_BAR_SERIES = 30;
const MAX_CACHED_BARS = 2000;                    // 两年小时线有 3500 根、约 500 KB,几只就占满浏览器给的 5 MB,自选和提醒也会存不进去

function lsRead<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : null; } catch { return null; }
}
function lsWrite(key: string, v: unknown): void {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* 配额满等忽略 */ }
}

type StoredQuotes = Record<string, { q: Quote; at: number }>;
let storedQuotes: StoredQuotes | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export function getStoredQuotes(): StoredQuotes {
  if (storedQuotes === null) storedQuotes = lsRead<StoredQuotes>(LS_QUOTES) ?? {};
  return storedQuotes;
}
export function persistQuotes(quotes: Quote[]): void {
  if (!quotes.length) return;
  const store = getStoredQuotes();
  const now = Date.now();
  for (const q of quotes) store[q.symbol] = { q, at: now };
  // 清掉太老的,防 localStorage 膨胀
  for (const k of Object.keys(store)) if (now - store[k].at > BARS_STALE_MAX_MS) delete store[k];
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => lsWrite(LS_QUOTES, store), 300);
}

// K线 localStorage:新鲜期内直接复用(切 range/interval 来回、刷新页面都秒回)
export function barsFreshMs(interval: string): number {
  return ["1m", "5m", "15m", "30m", "1h"].includes(interval) ? 60_000 : 300_000;
}
export function barsKey(symbol: string, range: string, interval: string): string {
  return `${LS_BARS_PREFIX}${symbol}:${range}:${interval}`;
}
export function readBarsCache(key: string): { bars: Bar[]; at: number } | null {
  return lsRead<{ bars: Bar[]; at: number }>(key);
}
export function writeBarsCache(key: string, bars: Bar[]): void {
  if (bars.length > MAX_CACHED_BARS) return;
  lsWrite(key, { bars, at: Date.now() });
  const idx = lsRead<Record<string, number>>(LS_BARS_INDEX) ?? {};
  idx[key] = Date.now();
  const keys = Object.keys(idx);
  if (keys.length > MAX_BAR_SERIES) {
    keys.sort((a, b) => idx[a] - idx[b]);
    for (const k of keys.slice(0, keys.length - MAX_BAR_SERIES)) {
      try { localStorage.removeItem(k); } catch { /* ignore */ }
      delete idx[k];
    }
  }
  lsWrite(LS_BARS_INDEX, idx);
}
