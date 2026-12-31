// Yahoo chart 接口的一个 result → 报价。规则与 stock_core/yahoo.py 的 fetch_quote 相同,两边用同一份样例对拍
// (tests/fixtures/parity/yahoo-quotes.json)。
//
// 涨跌基准从日线里取,不用 meta.chartPreviousClose:那个字段是「请求窗口之前一根的收盘」,窗口大于 1 天时
// 算出来是多日累计涨跌;窗口为 1 天时,上证、恒指和美股指数期货仍会滞后一个交易日。
// 只有股票与 ETF 的上一根日线残缺时,才另取 1 天窗口的 chartPreviousClose:对它们来说那就是上一交易日的收盘。
import { previousSession } from "../nyse";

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
  session: string; // 现价所属的交易日(交易所当地日期),休市时就是最近一个交易日
  at: number;      // 最后成交时刻(秒)
}

/** 时间戳所属的交易日(交易所当地日期,YYYY-MM-DD)。 */
export function sessionDate(ts: number, meta: any): string {
  const shift = (meta.gmtoffset ?? 0) + (meta.instrumentType === "FUTURE" ? FUTURES_ROLL_S : 0);
  return new Date((ts + shift) * 1000).toISOString().slice(0, 10);
}

/** session 之前那个交易日的收盘;broken 表示那根日线没有收盘价或整根缺失(美股按交易日历判断),要另取。 */
function previousClose(chart: any, session: string): { close: number | null; broken: boolean } {
  const m = chart.meta;
  const closes: (number | null)[] = chart.indicators?.quote?.[0]?.close ?? [];
  let i = Math.min((chart.timestamp ?? []).length, closes.length) - 1;
  while (i >= 0 && sessionDate(chart.timestamp[i], m) >= session) i--;
  const close = (i >= 0 ? closes[i] : null) || null;
  if (i < 0 || !["EQUITY", "ETF"].includes(m.instrumentType)) return { close, broken: false };
  const absent = m.exchangeTimezoneName === "America/New_York" && sessionDate(chart.timestamp[i], m) !== previousSession(session);
  return close == null || absent ? { close: null, broken: true } : { close, broken: false };
}

/** load(range) 返回该窗口日线的 chart result。只有上一根日线残缺时才会请求第二次。 */
export async function fetchYahooQuote(load: (range: string) => Promise<any>): Promise<YahooQuote | null> {
  const chart = await load(QUOTE_RANGE);
  const m = chart?.meta;
  // 现价为 0 的是破产退市后仍挂在场外的标的,不算有报价
  if (!m?.regularMarketPrice || m.regularMarketTime == null) return null;
  const price: number = m.regularMarketPrice;
  const session = sessionDate(m.regularMarketTime, m);
  const prev = previousClose(chart, session);
  let prevClose = prev.close;
  if (prev.broken) {
    const day = (await load("1d").catch(() => null))?.meta;
    if (day?.regularMarketTime != null && sessionDate(day.regularMarketTime, day) === session) prevClose = day.chartPreviousClose || null;
  }
  const change = prevClose != null ? price - prevClose : null;
  return {
    price, prevClose, change, changePct: change != null && prevClose != null ? (change / prevClose) * 100 : null,
    high: m.regularMarketDayHigh ?? null, low: m.regularMarketDayLow ?? null, currency: m.currency ?? "",
    session, at: m.regularMarketTime,
  };
}
