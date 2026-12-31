// 客户端行情数据源:在浏览器里直接取数,不需要后端,也不需要 API key。
//   types      公共类型与代码解析
//   http       带超时的 fetch、公共 CORS 代理、Edge 代理地址
//   cache      内存与 localStorage 缓存
//   providers  盘中快照、Binance、Yahoo
//   quotes     报价入口(含盘前盘后)
//   bars       K 线入口
export type { Bar, Quote } from "./types";
export { parseSymbol } from "./types";
export { fetchT, fetchTextViaProxy, fetchViaProxy } from "./http";
export { getCachedQuotesSync, getExtendedQuote, getQuote, getQuotes, lastTradedOn, type ExtendedQuote } from "./quotes";
export { getIntraday, getOHLCV } from "./bars";
