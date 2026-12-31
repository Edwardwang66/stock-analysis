// 行情数据的公共类型与代码解析。
export interface Bar { time: number; open: number; high: number; low: number; close: number; volume: number }
export interface Quote {
  symbol: string; price: number; change: number | null; changePct: number | null;
  high: number | null; low: number | null; currency: string; source: string;
  /** 报价所属的交易日(YYYY-MM-DD,交易所当地日期);加密没有。 */
  session?: string;
  /** 最后成交时刻(秒);加密与盘中快照没有。 */
  at?: number;
}

export function parseSymbol(s: string): { market: string; code: string } {
  const [market, code] = s.split(":");
  return { market: (market || "").toUpperCase(), code: (code || "").toUpperCase() };
}
