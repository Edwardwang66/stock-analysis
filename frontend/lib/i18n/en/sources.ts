// sources 的文案。键按界面区块分组;加键时两种语言一起加。
// catalog.<id> 对应 lib/sources.ts 登记表里同名 id 的「提供」与「备注」两栏。
const sources = {
  header: { title: "🔌 Free data sources", tested: " (tested 2026-06)" },
  status: { live: "Live", available: "Available", unavailable: "Unavailable" },
  method: {
    title: "How data is fetched",
    body: "No backend: all quotes are fetched in the browser. Stocks and indices try our own Edge proxy, then the intraday snapshot (every 5 min), then public CORS proxies; crypto goes straight to the exchanges. US financials are taken from SEC companyfacts by the daily notes job and stored in the feed with each stock note (the financials field); fund holdings come from SEC through the 13F job. The browser never calls SEC.",
  },
  crypto: {
    title: "Live demo · BTC quotes across exchanges (fetched in parallel)",
    failed: "Failed: {err}",
    spread: "Max spread across exchanges {pct}% (a smaller spread means the quotes agree; free, key-free sources are enough to cross-check).",
  },
  fx: {
    title: "Live demo · FX rates (1 USD =)",
    asOf: "{date} · source {source}",
    loading: "Loading rates…",
  },
  table: {
    title: "Source registry",
    status: "Status", source: "Source", provides: "Provides", market: "Market",
    cors: "Browser direct", key: "Key", note: "Notes",
  },
  market: {
    crypto: "Crypto", us: "US", cn: "A-shares", fx: "FX", all: "All markets",
    usHkCn: "US · HK · A", cnHkUs: "A · HK · US", usFx: "US · FX",
  },
  keyKind: { none: "None", free: "Free key" },
  errors: {
    title: "🐞 Frontend error log (this device)",
    clear: "Clear",
    empty: "Nothing logged (collected automatically from window.onerror / unhandledrejection, stored on this device only, up to 50 entries).",
  },
  disclaimer: {
    lead: "All of the above are public sources that are ",
    free: "free, with no key or a free key",
    mid: ", and ",
    demoOnly: "for demo / personal use only",
    tail: "; commercial redistribution requires licensed data sources (see docs/compliance.md in the repo). Sources marked \"Browser direct ❌\" go through a proxy or are collected by the scheduled jobs. Everything on this page is for information only, not investment advice.",
  },
  catalog: {
    binance: {
      provides: "Crypto quotes / candles / trades / order book",
      note: "Real trades (aggTrades, latest 1000) + order book (depth) → money flow by order size and bid/ask",
    },
    yahooChart: {
      provides: "US / HK / A-share quotes + candles (incl. minute bars)",
      note: "No CORS: the browser tries our own Edge proxy, then public proxies (allorigins first); scheduled jobs read it directly",
    },
    secEdgar: {
      provides: "US financials from filings (revenue / net income / assets…), fund 13F holdings",
      note: "Official companyfacts and 13F filings; only scheduled jobs fetch them and write them to the feed",
    },
    frankfurter: { provides: "FX rates", note: "ECB reference rates; falls back to open.er-api" },
    okx: { provides: "Crypto cross-exchange quotes", note: "Cross-exchange check" },
    coinbase: { provides: "Crypto cross-exchange quotes", note: "v2/prices spot" },
    coinPaprika: { provides: "Crypto quotes / market cap", note: "Includes market cap and supply" },
    openErApi: { provides: "FX rates (backup)", note: "Fallback when Frankfurter fails" },
    coinGecko: {
      provides: "Crypto prices / market cap / history / global",
      note: "Rate limit ~10-30/min; has /global and /trending",
    },
    yahooSearch: { provides: "Ticker suggestions / industry / news", note: "Search-box suggestions go through public proxies; the notes job reads industry and news directly" },
    yahooSpark: { provides: "Mini charts for many tickers", note: "Lightweight batch sparklines" },
    kraken: { provides: "Crypto quotes / OHLC", note: "The browser can call it directly (tested 2026-12-31); not used yet" },
    alphaVantage: {
      provides: "US stocks / FX / fundamentals",
      note: "Free tier 25/day; the demo key only covers IBM and a few others",
    },
    finnhub: { provides: "US real-time / fundamentals / news", note: "Free tier 60/min, CORS OK" },
    sina: {
      provides: "A-share / HK / US real-time (GBK)",
      note: "Needs a Referer header + GBK decoding; server-side only",
    },
    tencent: {
      provides: "A-share real-time + 5-level order book",
      note: "5 bid/ask levels; server-side only; GBK",
    },
    eastmoney: {
      provides: "A-share real-time + true money flow",
      note: "502 / blocked by network policy here; works when deployed in mainland China",
    },
    corsproxy: {
      provides: "CORS proxy",
      note: "Now a landing page and no longer works; use allorigins / codetabs",
    },
    stooq: { provides: "Global EOD", note: "Added a JS anti-bot challenge page" },
    coinCap: { provides: "Crypto quotes", note: "Now behind anti-bot checks / needs a key" },
    binanceMain: {
      provides: "Crypto quotes",
      note: "The main Binance API; geo-blocked (451), use data-api.binance.vision",
    },
  },
};
export default sources;
