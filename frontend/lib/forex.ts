// 外汇汇率 —— Frankfurter(ECB 官方,无 key、CORS *),失败回退 open.er-api。
export interface Forex { base: string; date: string; rates: Record<string, number>; source: string }

const SYMBOLS = ["CNY", "HKD", "EUR", "JPY", "GBP", "AUD", "KRW"];

export async function getForex(base = "USD"): Promise<Forex> {
  try {
    const r = await fetch(`https://api.frankfurter.dev/v1/latest?base=${base}&symbols=${SYMBOLS.join(",")}`);
    const d = await r.json();
    if (d?.rates) return { base: d.base, date: d.date, rates: d.rates, source: "Frankfurter / ECB" };
  } catch { /* fall through */ }
  const r = await fetch(`https://open.er-api.com/v6/latest/${base}`);
  const d = await r.json();
  const rates: Record<string, number> = {};
  SYMBOLS.forEach((s) => { if (d.rates?.[s] != null) rates[s] = d.rates[s]; });
  return { base, date: d.time_last_update_utc?.slice(0, 16) || "", rates, source: "open.er-api" };
}

// 盘中快照的报价不带币种,按市场补。IDX 里各指数币种不同,不补。
const MARKET_CURRENCY: Record<string, string> = {
  US: "USD", CN: "CNY", HK: "HKD", JP: "JPY", KR: "KRW", DE: "EUR", GB: "GBp", CRYPTO: "USDT",
};
export const marketCurrency = (symbol: string): string => MARKET_CURRENCY[symbol.split(":")[0]] ?? "";

/** 1 单位该币种折多少美元(fx 以 USD 为基准);不知道币种或没有汇率时返回 null。
 *  英股报价的单位是便士(GBp),100 便士 = 1 英镑;USDT 视为 ≈1 美元。 */
export function usdPer(fx: Forex | null, currency: string): number | null {
  if (currency === "USD" || currency === "USDT") return 1;
  const rate = fx?.rates[currency === "GBp" ? "GBP" : currency];
  if (!rate) return null;
  return currency === "GBp" ? 1 / rate / 100 : 1 / rate;
}
