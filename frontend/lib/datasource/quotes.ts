// 报价入口。取数顺序:内存缓存 → 上次会话的缓存 → Edge 代理 → 盘中快照 → 逐只直连 → 10 分钟内的旧值。
import {
  QUOTE_STALE_MAX_MS, cacheQuote, getStoredQuotes, persistQuotes, quoteCache, quoteInflight, quoteTtl,
} from "./cache";
import { marketCurrency } from "../forex";
import { getLang, translate, type Lang } from "../i18n";
import { previousSession } from "../nyse";
import { CORS_PROXIES, EDGE_QUOTE, edgeBase, fetchT } from "./http";
import { fetchQuoteDirect, getLiveSnapshot } from "./providers";
import { parseSymbol, type Quote } from "./types";

/**
 * 停牌、退市的标的,免费源仍一直给最后那笔报价:这时返回最后成交的日期,否则为空。
 * 美股落后最近的交易日超过 5 天就算;其他市场没有日历,最后成交在 11 天以前才算,国庆、春节一类长假最多隔 11 天。
 */
export function lastTradedOn(q: Quote, now = Date.now()): string | null {
  if (!q.session) return null;
  const today = new Date(now).toISOString().slice(0, 10);
  const [due, days] = q.symbol.startsWith("US:") ? [previousSession(today), 5] : [today, 11];
  return Date.parse(due) - Date.parse(q.session) > days * 86_400_000 ? q.session : null;
}

/** 早就不成交的标的,涨跌是最后成交那天的,置空,免得当成今天的。 */
const dropOldChange = (q: Quote): Quote => (lastTradedOn(q) ? { ...q, change: null, changePct: null } : q);

/** 同步取"上次会话留下的报价"用于首屏即时渲染;不发网络请求。 */
export function getCachedQuotesSync(symbols: string[]): Record<string, Quote> {
  const out: Record<string, Quote> = {};
  const now = Date.now();
  const store = getStoredQuotes();
  for (const raw of symbols) {
    const s = raw.trim().toUpperCase();
    const mem = quoteCache.get(s);
    if (mem && mem.expires > now) { out[s] = mem.quote; continue; }
    const item = store[s];
    if (item && now - item.at <= QUOTE_STALE_MAX_MS) out[s] = item.q;
  }
  return out;
}

/**
 * 批量取报价。onPartial:每拿到一个报价立刻回调(渐进式渲染,快源先上屏,
 * 不必等最慢的公共代理),最终仍 resolve 完整 map。
 * lang 决定快照报价的 source 文案和出错信息的语言。
 */
export async function getQuotes(
  symbols: string[],
  onPartial?: (quote: Quote) => void,
  lang: Lang = getLang(),
): Promise<Record<string, Quote>> {
  const unique = Array.from(new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)));
  const now = Date.now();
  const out: Record<string, Quote> = {};
  // 只有本轮真正从网络取回的报价才允许重盖 localStorage 时间戳。
  // 否则缓存命中项被反复盖戳"自我续命":刷新周期(10s)< 开市 TTL(15s)时,
  // 首次拉取后永远缓存命中、真实请求永不再发,开市中的股票价格永久冻结。
  const freshFromNetwork = new Set<string>();
  const missing: string[] = [];
  const unknown = new Set<string>(); // Edge 明确答没有的(退市、代码写错),再逐个试公共代理只会让页面多等十几秒

  const persisted = getStoredQuotes();
  for (const symbol of unique) {
    const cached = quoteCache.get(symbol);
    if (cached && cached.expires > now) { out[symbol] = cached.quote; onPartial?.(cached.quote); continue; }
    // L2:上次会话 30s 内的报价同样视为新鲜(硬刷新后不重复拉)
    const p = persisted[symbol];
    if (p && now - p.at <= quoteTtl(symbol)) {
      out[symbol] = p.q;
      cacheQuote(p.q, p.at);
      onPartial?.(p.q);
      continue;
    }
    missing.push(symbol);
  }

  // 快路径①:Vercel Edge 代理(自有,~100-300ms,边缘缓存 10s)
  const eb = edgeBase();
  if (eb !== null) {
    const edgeable = missing.filter((s) => !out[s] && !s.startsWith("CRYPTO:"));
    if (edgeable.length) {
      const chunks: string[][] = [];
      for (let i = 0; i < edgeable.length; i += 40) chunks.push(edgeable.slice(i, i + 40));
      try {
        const results = await Promise.all(chunks.map((c) =>
          // 每批各自容错:一批超时不应让其他批的结果作废
          fetchT(`${eb}${EDGE_QUOTE}?symbols=${encodeURIComponent(c.join(","))}`, 8000).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ));
        for (const rows of results) {
          for (const d of Array.isArray(rows) ? rows : []) {
            if (d.error === "not found") unknown.add(d.symbol);
            if (d.error || d.price == null) continue;
            const quote = dropOldChange({
              symbol: d.symbol, price: d.price, change: d.change, changePct: d.change_pct,
              high: d.high, low: d.low, currency: d.currency ?? "", session: d.session, at: d.at, source: d.source ?? "edge",
            });
            cacheQuote(quote);
            out[quote.symbol] = quote;
            freshFromNetwork.add(quote.symbol);
            onPartial?.(quote);
          }
        }
      } catch { /* 边缘不可用 → 继续快照/公共代理 */ }
    }
  }

  // 快路径②:盘中机器快照(live 分支,≤6 分钟新鲜)——免代理拿到池内股票报价。
  // 心跳工作流每 5 分钟算好全池快照,前端一次 fetch 全拿。
  const stillMissing = missing.filter((s) => !out[s] && !s.startsWith("CRYPTO:"));
  if (stillMissing.length >= 3) {
    try {
      const snap = await getLiveSnapshot();
      if (snap) {
        for (const symbol of stillMissing) {
          const v = snap.data[symbol];
          if (!v || v.price == null) continue;
          const prev = v.pct != null ? v.price / (1 + v.pct / 100) : null;
          const quote = dropOldChange({
            symbol, price: v.price,
            change: prev != null ? v.price - prev : null, changePct: v.pct,
            high: v.high, low: v.low, currency: marketCurrency(symbol), session: v.session,
            source: translate(lang, "analysis.datasource.snapshotSource", { n: snap.ageMin }),
          });
          quoteCache.set(symbol, { quote, expires: Date.now() + 60_000 });
          out[symbol] = quote;
          freshFromNetwork.add(symbol);
          onPartial?.(quote);
        }
      }
    } catch { /* 快照不可用则继续走代理 */ }
  }

  // 前面没拿到的逐个直连:加密走 Binance,股票经公共代理取 Yahoo
  await Promise.all(missing.filter((s) => !out[s]).map(async (symbol) => {
    try {
      if (unknown.has(symbol)) throw new Error("not found");
      let req = quoteInflight.get(symbol);
      if (!req) {
        req = fetchQuoteDirect(symbol, lang).finally(() => quoteInflight.delete(symbol));
        quoteInflight.set(symbol, req);
      }
      const quote = dropOldChange(await req);
      cacheQuote(quote);
      out[symbol] = quote;
      freshFromNetwork.add(symbol);
      onPartial?.(quote);
    } catch {
      // 网络全挂:有 10 分钟内的旧值就降级展示,好过空白
      const p = persisted[symbol];
      if (p && Date.now() - p.at <= QUOTE_STALE_MAX_MS) { out[symbol] = p.q; onPartial?.(p.q); }
    }
  }));
  persistQuotes(Object.values(out).filter((q) => freshFromNetwork.has(q.symbol)));
  return out;
}

export async function getQuote(symbol: string, lang: Lang = getLang()): Promise<Quote> {
  const normalized = symbol.trim().toUpperCase();
  const quotes = await getQuotes([normalized], undefined, lang);
  if (!quotes[normalized]) throw new Error(translate(lang, "analysis.datasource.noQuote", { symbol: normalized }));
  return quotes[normalized];
}

// ---- 美股盘前/盘后(扩展时段)----
// Yahoo chart includePrePost=true:用扩展时段最后一根 1m bar 当前价。
// 盘前涨跌基准 = 昨收;盘后基准 = 当日常规收盘。免费源无「夜盘」(Blue Ocean 为付费通道)。
// session 是标识词(界面上用 term() 显示),任何语言下都保持原值。
export interface ExtendedQuote {
  session: "盘前" | "盘后"; // i18n-ignore: 标识词
  price: number;
  change: number;
  changePct: number;
  at: number; // 秒级时间戳
}

export async function getExtendedQuote(symbol: string): Promise<ExtendedQuote | null> {
  const { market, code } = parseSymbol(symbol.trim().toUpperCase());
  if (market !== "US") return null; // 免费源仅美股有可靠扩展时段
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${code}?range=1d&interval=1m&includePrePost=true`;
  let res: any = null;
  for (const proxy of CORS_PROXIES) {
    try {
      const r = await fetchT(proxy(url));
      if (!r.ok) continue;
      const j = await r.json();
      res = j?.chart?.result?.[0];
      if (res) break;
    } catch { /* 换下一个代理 */ }
  }
  if (!res) return null;
  const m = res.meta ?? {};
  const ctp = m.currentTradingPeriod;
  const ts: number[] = res.timestamp ?? [];
  const closes: (number | null)[] = res.indicators?.quote?.[0]?.close ?? [];
  let i = ts.length - 1;
  while (i >= 0 && closes[i] == null) i--;
  if (i < 0 || !ctp?.regular) return null;
  const t = ts[i], price = closes[i] as number;
  let session: ExtendedQuote["session"];
  let base: number | null;
  if (ctp.post && t >= ctp.post.start) {
    session = "盘后"; // i18n-ignore: 标识词
    base = m.regularMarketPrice ?? null;
  } else if (ctp.pre && t < ctp.regular.start) {
    session = "盘前"; // i18n-ignore: 标识词
    base = m.regularMarketPrice ?? null; // 开盘前它就是昨收;chartPreviousClose 此时是前天的收盘
  } else {
    return null; // 常规时段内无需扩展报价
  }
  if (base == null || !isFinite(base) || base === 0) return null;
  const change = price - base;
  return { session, price, change, changePct: (change / base) * 100, at: t };
}
