// Yahoo chart 接口的一个 result → 报价。规则与 stock_core/yahoo.py 的 parse_quote 相同,两边用同一份样例对拍
// (tests/fixtures/parity/yahoo-quotes.json)。
//
// 涨跌基准从日线里取,不用 meta.chartPreviousClose:那个字段是「请求窗口之前一根的收盘」,窗口大于 1 天时
// 算出来是多日累计涨跌;窗口为 1 天时,上证、恒指和美股指数期货仍会滞后一个交易日。

/** 日线窗口。1d 和 5d 窗口下期货没有日线,节后也可能凑不出上一个交易日。 */
export const QUOTE_RANGE = "1mo";

// 期货的交易日从美东 18:00 起算,加 6 小时后才能按日期切分
const FUTURES_ROLL_S = 6 * 3600;

export interface YahooQuote {
  price: number;
  prevClose: number | null; // 上一交易日收盘取不到时为 null,不拿更早的收盘顶替
  change: number | null;
  changePct: number | null;
  high: number | null;
  low: number | null;
  currency: string;
}

export function parseYahooQuote(chart: any): YahooQuote | null {
  const m = chart?.meta;
  // 现价为 0 的是破产退市后仍挂在场外的标的,不算有报价
  if (!m?.regularMarketPrice || m.regularMarketTime == null) return null;
  const shift = (m.gmtoffset ?? 0) + (m.instrumentType === "FUTURE" ? FUTURES_ROLL_S : 0);
  const day = (ts: number) => Math.floor((ts + shift) / 86_400); // 交易所当地的第几天
  const closes: (number | null)[] = chart.indicators?.quote?.[0]?.close ?? [];
  const session = day(m.regularMarketTime);
  let i = Math.min((chart.timestamp ?? []).length, closes.length) - 1;
  while (i >= 0 && day(chart.timestamp[i]) >= session) i--;
  const price: number = m.regularMarketPrice;
  const prevClose = (i >= 0 ? closes[i] : null) || null;
  const change = prevClose != null ? price - prevClose : null;
  return {
    price, prevClose, change, changePct: change != null && prevClose != null ? (change / prevClose) * 100 : null,
    high: m.regularMarketDayHigh ?? null, low: m.regularMarketDayLow ?? null, currency: m.currency ?? "",
  };
}
