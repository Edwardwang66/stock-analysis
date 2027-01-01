// 各数据源的取数实现:盘中快照(live 分支)、Binance(加密,直连)、Yahoo(股票与指数,经公共 CORS 代理)。
//
// ⚠️ 免费源仅供演示/自用;商用对外须换授权源(见 docs/compliance.md)。
import { getLang, translate, type Lang } from "../i18n";
import { BINANCE, fetchKlines } from "./binanceBars";
import { CORS_PROXIES, fetchT } from "./http";
import { parseSymbol, type Bar, type Quote } from "./types";
import { fetchYahooBars } from "./yahooBars";
import { fetchYahooQuote } from "./yahooQuote";
import { yahooChartUrl } from "./yahooRows";

// ---- 盘中机器快照(live 分支)作为免代理报价缓存 ----
// 心跳工作流每 5 分钟产出全池快照;6 分钟内视为可用。模块级 60s 记忆防重复拉取。
interface LiveSnap { data: Record<string, { price: number; pct: number | null; high: number | null; low: number | null; session?: string }>; ageMin: number }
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
const binanceOHLCV = (code: string, range: string, interval: string): Promise<Bar[]> =>
  fetchKlines(async (url) => (await fetchT(url)).json(), code, range, interval);

// ---- Yahoo (US/HK/CN) via CORS proxy ----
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
async function yahooChart(ycode: string, range: string, interval: string, lang: Lang): Promise<any> {
  const url = yahooChartUrl(ycode, range, interval);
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
  const q = await fetchYahooQuote((range, interval) => yahooChart(yahooCode(market, code), range, interval, lang));
  if (!q) throw new Error(translate(lang, "analysis.datasource.noQuote", { symbol: `${market}:${code}` }));
  return {
    symbol: `${market}:${code}`, price: q.price, change: q.change, changePct: q.changePct,
    high: q.high, low: q.low, currency: q.currency, session: q.session, at: q.at, source: "Yahoo",
  };
}
async function yahooOHLCV(market: string, code: string, range: string, interval: string, lang: Lang): Promise<Bar[]> {
  return (await fetchYahooBars((r, i) => yahooChart(yahooCode(market, code), r, i, lang), range, interval)) ?? [];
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
