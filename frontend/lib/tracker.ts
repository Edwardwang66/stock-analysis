// 选股追踪页的计算:一天的入选记录加上报价,得到逐只收益与汇总。
import type { TrackedDay, WinrateDoc } from "./feed";

/** session 是报价所属的交易日(交易所当地日期)。 */
type PricedQuote = { price: number; session?: string };
type Splits = NonNullable<WinrateDoc["splits"]>;

/** 从新到旧。名单和入选价都与前一天相同的,是 2026-12-09 以前同一次收盘存了两遍,只留先存的那天。 */
export function trackedDays(history: TrackedDay[]): TrackedDay[] {
  const days = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const picks = days.map((d) => d.items.map((x) => `${x.symbol} ${x.pick_price}`).sort().join());
  return days.filter((_, i) => i === 0 || picks[i] !== picks[i - 1]).reverse();
}

export function summarizeReturns(rets: number[]) {
  const wins = rets.filter((r) => r > 0).length;
  return { n: rets.length, wins, avg: rets.length ? rets.reduce((s, r) => s + r, 0) / rets.length : null };
}

/** 一天的逐只收益 %。报价还停在入选日(下一个交易日没开盘)的是「待走完」,收益必然是 0,不算进胜率与平均。 */
export function dayReturns(day: TrackedDay, quotes: Record<string, PricedQuote>, splits: Splits = {}) {
  const rows = day.items.map((item) => {
    const quote = quotes[item.symbol];
    // 入选价是当时的价格,之后拆过股就按比例换算,才能和现价比
    const shares = (splits[item.symbol] ?? []).filter((s) => s.date > day.date).reduce((f, s) => f * s.ratio, 1);
    const pick = item.pick_price ? item.pick_price / shares : null;
    const waiting = !!quote?.session && quote.session <= day.date;
    const ret = quote && pick && !waiting ? (quote.price / pick - 1) * 100 : null;
    return { ...item, pick, split: shares !== 1, price: quote?.price ?? null, waiting, ret };
  });
  return { rows, waiting: rows.filter((r) => r.waiting).length, ...summarizeReturns(rows.flatMap((r) => r.ret ?? [])) };
}
