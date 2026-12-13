// 免费数据源登记表(2026-06 实测)。status: live 已接入 / available 已验证可用、待接 / unavailable 不可用。
// 「提供」与「备注」两栏的文字在词典 sources.catalog.<id> 里,按 id 取;产品与厂商名是专有名词,直接写在这里。
import type sourcesText from "@/lib/i18n/en/sources";

export type SourceId = keyof typeof sourcesText.catalog;
export type SourceStatus = "live" | "available" | "unavailable";
export type SourceMarket = keyof typeof sourcesText.market | "—";
export type SourceKey = keyof typeof sourcesText.keyKind | "—";

export interface DataSource {
  id: SourceId; name: string; market: SourceMarket;
  cors: "✅" | "❌" | "—"; key: SourceKey;
  status: SourceStatus;
}

export const SOURCES: DataSource[] = [
  // —— 已接入 ——
  { id: "binance", name: "Binance (data-api.binance.vision)", market: "crypto", cors: "✅", key: "none", status: "live" },
  { id: "yahooChart", name: "Yahoo Finance chart", market: "usHkCn", cors: "❌", key: "none", status: "live" },
  { id: "secEdgar", name: "SEC EDGAR XBRL", market: "us", cors: "✅", key: "none", status: "live" },
  { id: "frankfurter", name: "Frankfurter (ECB)", market: "fx", cors: "✅", key: "none", status: "live" },
  { id: "okx", name: "OKX", market: "crypto", cors: "✅", key: "none", status: "live" },
  { id: "coinbase", name: "Coinbase", market: "crypto", cors: "✅", key: "none", status: "live" },
  { id: "coinPaprika", name: "CoinPaprika", market: "crypto", cors: "✅", key: "none", status: "live" },
  { id: "openErApi", name: "open.er-api", market: "fx", cors: "✅", key: "none", status: "live" },

  // —— 可接入(已验证,后续接) ——
  { id: "coinGecko", name: "CoinGecko", market: "crypto", cors: "✅", key: "none", status: "available" },
  { id: "yahooSearch", name: "Yahoo search", market: "all", cors: "❌", key: "none", status: "available" },
  { id: "yahooSpark", name: "Yahoo spark", market: "usHkCn", cors: "❌", key: "none", status: "available" },
  { id: "kraken", name: "Kraken", market: "crypto", cors: "❌", key: "none", status: "available" },
  { id: "alphaVantage", name: "AlphaVantage", market: "usFx", cors: "✅", key: "free", status: "available" },
  { id: "finnhub", name: "Finnhub", market: "us", cors: "✅", key: "free", status: "available" },

  // —— 服务端可用(浏览器受限) ——
  { id: "sina", name: "Sina hq.sinajs.cn", market: "cnHkUs", cors: "❌", key: "none", status: "available" },
  { id: "tencent", name: "Tencent qt.gtimg.cn", market: "cn", cors: "❌", key: "none", status: "available" },

  // —— 不可用 ——
  { id: "eastmoney", name: "Eastmoney push2", market: "cn", cors: "❌", key: "none", status: "unavailable" },
  { id: "corsproxy", name: "corsproxy.io", market: "—", cors: "—", key: "none", status: "unavailable" },
  { id: "stooq", name: "Stooq CSV", market: "all", cors: "❌", key: "none", status: "unavailable" },
  { id: "coinCap", name: "CoinCap", market: "crypto", cors: "—", key: "—", status: "unavailable" },
  { id: "binanceMain", name: "api.binance.com", market: "crypto", cors: "✅", key: "none", status: "unavailable" },
];
