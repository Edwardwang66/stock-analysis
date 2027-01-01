// Yahoo chart 接口的原始行:交易日归属、港股的占位行、小时线按日合成。规则与 stock_core/yahoo.py 相同。

/** 取一次 chart 接口,返回它的 result;没有数据时返回空。 */
export type YahooLoad = (range: string, interval: string) => Promise<any>;

export interface YahooRow {
  time: number; open: number | null; high: number | null; low: number | null; close: number | null; volume: number | null;
}

// 期货的交易日从美东 18:00 起算,加 6 小时后才能按日期切分
const FUTURES_ROLL_S = 6 * 3600;

/** code 是雅虎代码,地址里怎么转义由调用方定(经公共代理时整个地址还会再转义一次)。 */
export function yahooChartUrl(code: string, range: string, interval: string): string {
  return `https://query1.finance.yahoo.com/v8/finance/chart/${code}?range=${range}&interval=${interval === "1h" ? "60m" : interval}`;
}

/** 时间戳所属的交易日(交易所当地日期,YYYY-MM-DD)。 */
export function sessionDate(ts: number, meta: any): string {
  const shift = (meta.gmtoffset ?? 0) + (meta.instrumentType === "FUTURE" ? FUTURES_ROLL_S : 0);
  return new Date((ts + shift) * 1000).toISOString().slice(0, 10);
}

/** 逐行取出开高低收量,缺的字段为 null。 */
export function chartRows(chart: any): YahooRow[] {
  const q = chart.indicators?.quote?.[0] ?? {};
  return (chart.timestamp ?? []).map((time: number, i: number) => ({
    time, open: q.open?.[i] ?? null, high: q.high?.[i] ?? null, low: q.low?.[i] ?? null, close: q.close?.[i] ?? null, volume: q.volume?.[i] ?? null,
  }));
}

/**
 * 港股的占位行:没有成交量,高低相同(或全空)。半日市那根就是这样,四个价都停在 12:00,没有收市竞价,事后也不补正;
 * 停牌的日子也是同样的占位,那时它是对的。
 */
export function isHollow(row: YahooRow, meta: any): boolean {
  return meta.exchangeTimezoneName === "Asia/Hong_Kong" && !row.volume && row.high === row.low;
}

/** 小时线按交易日合成日线:交易日 → 整天的开高低收量。 */
export function bySession(hourly: any): Map<string, YahooRow> {
  const meta = hourly.meta ?? {}, days = new Map<string, YahooRow>();
  for (const row of chartRows(hourly)) {
    if (row.high == null || row.low == null || row.close == null) continue;
    const key = sessionDate(row.time, meta), day = days.get(key);
    if (!day) days.set(key, { ...row, volume: row.volume ?? 0 });
    else {
      day.high = Math.max(day.high!, row.high);
      day.low = Math.min(day.low!, row.low);
      day.close = row.close;
      day.volume! += row.volume ?? 0;
    }
  }
  return days;
}
