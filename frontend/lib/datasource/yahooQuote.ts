// Yahoo chart 接口的一个 result → 报价。规则与 stock_core/yahoo.py 的 fetch_quote 相同,两边用同一份样例对拍
// (tests/fixtures/parity/yahoo-quotes.json)。
//
// 涨跌基准从日线里取,不用 meta.chartPreviousClose:那个字段是「请求窗口之前一根的收盘」,窗口大于 1 天时
// 算出来是多日累计涨跌;窗口为 1 天时,上证、恒指和美股指数期货仍会滞后一个交易日。
// 只有股票与 ETF 的上一根日线残缺时才另取:一般用 1 天窗口的 chartPreviousClose,对它们来说那就是上一交易日的收盘;
// 港股的占位行用小时线的末根。
import { previousSession } from "../nyse";
import { bySession, chartRows, isHollow, sessionDate, type YahooLoad } from "./yahooRows";

/** 日线窗口。1d 和 5d 窗口下期货没有日线,节后也可能凑不出上一个交易日。 */
const QUOTE_RANGE = "1mo";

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

/** session 之前那个交易日的收盘。broken 不为空时,是残缺的那个交易日:没有收盘价、整根缺失(美股按交易日历判断),或是港股的占位行。 */
function previousClose(chart: any, session: string): { close: number | null; broken: string | null } {
  const m = chart.meta;
  const row = chartRows(chart).filter((r) => sessionDate(r.time, m) < session).pop();
  if (!row) return { close: null, broken: null };
  if (!["EQUITY", "ETF"].includes(m.instrumentType)) return { close: row.close || null, broken: null };
  const day = sessionDate(row.time, m), expected = m.exchangeTimezoneName === "America/New_York" ? previousSession(session) : day;
  if (day !== expected) return { close: null, broken: expected };
  return { close: row.close || null, broken: row.close && !isHollow(row, m) ? null : day };
}

/** 只有上一根日线残缺时才会请求第二次。 */
export async function fetchYahooQuote(load: YahooLoad): Promise<YahooQuote | null> {
  const chart = await load(QUOTE_RANGE, "1d");
  const m = chart?.meta;
  // 现价为 0 的是破产退市后仍挂在场外的标的,不算有报价
  if (!m?.regularMarketPrice || m.regularMarketTime == null) return null;
  const price: number = m.regularMarketPrice;
  const session = sessionDate(m.regularMarketTime, m);
  const prev = previousClose(chart, session);
  let prevClose = prev.close;
  if (prev.broken && prevClose) {
    // 港股占位行:1 天窗口的昨收和它同源,不能用;停牌的日子没有小时线,沿用占位行的收盘
    const hourly = await load("5d", "1h").catch(() => null);
    prevClose = (hourly && bySession(hourly).get(prev.broken)?.close) || prevClose;
  } else if (prev.broken) {
    const day = (await load("1d", "1d").catch(() => null))?.meta;
    if (day?.regularMarketTime != null && sessionDate(day.regularMarketTime, day) === session) prevClose = day.chartPreviousClose || null;
  }
  const change = prevClose != null ? price - prevClose : null;
  return {
    price, prevClose, change, changePct: change != null && prevClose != null ? (change / prevClose) * 100 : null,
    high: m.regularMarketDayHigh ?? null, low: m.regularMarketDayLow ?? null, currency: m.currency ?? "",
    session, at: m.regularMarketTime,
  };
}
