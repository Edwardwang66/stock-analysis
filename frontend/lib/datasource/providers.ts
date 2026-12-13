// 各数据源的取数实现:盘中快照(live 分支)、Binance(加密,直连)、Yahoo(股票与指数,经公共 CORS 代理)。
//
// ⚠️ 免费源仅供演示/自用;商用对外须换授权源(见 docs/compliance.md)。
import { getLang, translate, type Lang } from "../i18n";
import { CORS_PROXIES, fetchT } from "./http";
import { parseSymbol, type Bar, type Quote } from "./types";

// ---- 盘中机器快照(live 分支)作为免代理报价缓存 ----
// Winter 循环/Actions 每 5 分钟产出全池快照;6 分钟内视为可用。模块级 60s 记忆防重复拉取。
interface LiveSnap { data: Record<string, { price: number; pct: number | null; high: number | null; low: number | null }>; ageMin: number }
let liveSnapCache: { snap: LiveSnap | null; at: number } | null = null;
let liveSnapInflight: Promise<LiveSnap | null> | null = null;

export async function getLiveSnapshot(): Promise<LiveSnap | null> {
  const now = Date.now();
  if (liveSnapCache && now - liveSnapCache.at < 60_000) return liveSnapCache.snap;
  if (liveSnapInflight) return liveSnapInflight;
  liveSnapInflight = (async () => {
    try {
      const r = await fetchT(`https://raw.githubusercontent.com/edwardwang66/stock-analysis/live/feed/intraday/latest.json?t=${now}`, 6000);
      if (!r.ok) return null;
      const j = await r.json();
      const ageMs = now - new Date(j.at).getTime();
      if (!isFinite(ageMs) || ageMs > 6 * 60_000) return null; // 过期快照不用(收盘后走常规路径)
      const snap: LiveSnap = { data: j.snapshot ?? {}, ageMin: Math.max(1, Math.round(ageMs / 60_000)) };
      return snap;
    } catch {
      return null;
    } finally {
      setTimeout(() => { liveSnapInflight = null; }, 0);
    }
  })();
  const snap = await liveSnapInflight;
  liveSnapCache = { snap, at: now };
  return snap;
}

// ---- Binance (crypto) ----
const BINANCE = "https://data-api.binance.vision";
const B_INTERVAL: Record<string, string> = {
  "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1h", "1d": "1d", "1wk": "1w",
};
// 不同周期下取的根数(配合 range 控制时间跨度)
const B_LIMIT: Record<string, number> = { "1mo": 30, "3mo": 90, "6mo": 180, "1y": 365, "2y": 730, "5y": 1000 };

async function binanceQuote(code: string, lang: Lang): Promise<Quote> {
  const r = await fetchT(`${BINANCE}/api/v3/ticker/24hr?symbol=${code}`);
  if (!r.ok) throw new Error(`Binance HTTP ${r.status}`);
  const d = await r.json();
  // 无效 symbol 时 Binance 返回 {"code":-1121},+undefined = NaN 会污染下游合计
  if (d.lastPrice == null || !Number.isFinite(+d.lastPrice)) throw new Error(translate(lang, "analysis.datasource.binanceNoQuote", { code }));
  return {
    symbol: `CRYPTO:${code}`, price: +d.lastPrice, change: +d.priceChange, changePct: +d.priceChangePercent,
    high: +d.highPrice, low: +d.lowPrice, currency: "USDT", source: "Binance",
  };
}
async function binanceOHLCV(code: string, range: string, interval: string): Promise<Bar[]> {
  const bi = B_INTERVAL[interval] ?? "1d";
  const intraday = ["1m", "5m", "15m", "30m", "1h"].includes(interval);
  const limit = intraday ? 500 : B_LIMIT[range] ?? 365;
  const r = await fetch(`${BINANCE}/api/v3/klines?symbol=${code}&interval=${bi}&limit=${limit}`);
  const d: any[] = await r.json();
  return d.map((k) => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
}

// ---- Yahoo (US/HK/CN) via CORS proxy ----
const Y_RANGE: Record<string, string> = {
  "1d": "1d", "5d": "5d", "1mo": "1mo", "3mo": "3mo", "6mo": "6mo", "1y": "1y", "2y": "2y", "5y": "5y",
};
function yahooCode(market: string, code: string): string {
  if (market === "US" || market === "IDX") return code; // IDX: Yahoo 代码原样直传(^GSPC / 000001.SS)
  if (market === "HK") return `${code.padStart(4, "0")}.HK`;
  if (market === "CN") return code.startsWith("6") ? `${code}.SS` : `${code}.SZ`;
  if (market === "JP") return `${code}.T`;    // 东证
  if (market === "KR") return `${code}.KS`;   // KOSPI(KOSDAQ 标的可直接写 KR:xxxxxx.KQ)
  if (market === "DE") return `${code}.DE`;   // XETRA
  if (market === "GB") return `${code}.L`;    // 伦交所
  return code;
}
const Y_INTERVAL: Record<string, string> = {
  "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "60m", "1d": "1d", "1wk": "1wk",
};
// Yahoo 对分钟线有跨度上限:1m≤7d、5m/15m/30m≤60d、60m≤730d
const Y_INTRADAY_MAX: Record<string, string> = { "1m": "5d", "5m": "1mo", "15m": "1mo", "30m": "3mo", "1h": "3mo" };
const _RANGE_DAYS: Record<string, number> = { "1d": 1, "5d": 5, "1mo": 30, "3mo": 90, "6mo": 180, "1y": 365, "2y": 730, "5y": 1825 };
async function yahooChart(ycode: string, range: string, interval: string, lang: Lang): Promise<any> {
  // 分钟/小时线 Yahoo 限制跨度,range 上限收窄
  const cap = Y_INTRADAY_MAX[interval];
  const yr = cap
    ? ((_RANGE_DAYS[range] ?? 999) <= (_RANGE_DAYS[cap] ?? 0) ? (Y_RANGE[range] ?? cap) : cap)
    : (Y_RANGE[range] ?? "1y");
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ycode}?range=${yr}&interval=${Y_INTERVAL[interval] ?? "1d"}`;
  let lastErr: any;
  for (const proxy of CORS_PROXIES) {
    try {
      const r = await fetchT(proxy(url));
      if (!r.ok) { lastErr = new Error(`proxy HTTP ${r.status}`); continue; }
      const j = await r.json();
      const res = j?.chart?.result?.[0];
      if (res) return res;
      lastErr = new Error("no chart data");
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(translate(lang, "analysis.datasource.yahooProxiesFailed", { reason: String(lastErr?.message || lastErr) }));
}
async function yahooQuote(market: string, code: string, lang: Lang): Promise<Quote> {
  // ⚠️ range 必须 1d:chartPreviousClose 的语义是「请求窗口前一根的收盘」,
  // 用 5d 会算成对 5 天前的涨跌幅(曾导致 AAPL 显示 -7.82% 实为 -3.64%)。
  const res = await yahooChart(yahooCode(market, code), "1d", "1d", lang);
  const m = res.meta;
  const prev = m.regularMarketPreviousClose ?? m.chartPreviousClose ?? m.previousClose;
  const change = m.regularMarketPrice != null && prev != null ? m.regularMarketPrice - prev : null;
  return {
    symbol: `${market}:${code}`, price: m.regularMarketPrice, change,
    changePct: change != null && prev ? (change / prev) * 100 : null,
    high: m.regularMarketDayHigh ?? null, low: m.regularMarketDayLow ?? null,
    currency: m.currency ?? "", source: "Yahoo",
  };
}
async function yahooOHLCV(market: string, code: string, range: string, interval: string, lang: Lang): Promise<Bar[]> {
  const res = await yahooChart(yahooCode(market, code), range, interval, lang);
  const ts: number[] = res.timestamp ?? [];
  const q = res.indicators.quote[0];
  const bars: Bar[] = [];
  for (let i = 0; i < ts.length; i++) {
    if ([q.open[i], q.high[i], q.low[i], q.close[i]].some((x) => x == null)) continue;
    bars.push({ time: ts[i], open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume?.[i] ?? 0 });
  }
  return bars;
}

/** 逐只直连:加密走 Binance,其余走 Yahoo。lang 只决定出错信息的语言。 */
export function fetchQuoteDirect(symbol: string, lang: Lang = getLang()): Promise<Quote> {
  const { market, code } = parseSymbol(symbol);
  return market === "CRYPTO" ? binanceQuote(code, lang) : yahooQuote(market, code, lang);
}

export function fetchBarsDirect(symbol: string, range: string, interval: string, lang: Lang = getLang()): Promise<Bar[]> {
  const { market, code } = parseSymbol(symbol);
  return market === "CRYPTO" ? binanceOHLCV(code, range, interval) : yahooOHLCV(market, code, range, interval, lang);
}
