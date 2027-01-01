// 选股页的计算:清单排序、RS 迁移、52 周新高接近榜。
import type { Quote } from "./datasource";
import type { NotesIndex, RsHistoryDay, RsTable, ScreenerItem } from "./feed";

export type SortKey = "score" | "rs" | "w52" | "pct" | "rsi";
type Ranks = RsTable["ranks"];

/** 界面上显示的涨跌幅:有实时价就用实时的。排序与显示用同一个数。 */
export const changePct = (item: ScreenerItem, live: Record<string, Quote>) => live[item.symbol]?.changePct ?? item.change_pct;

/** 「距 52 周高」的次序:当天创新高的在前(收盘可能已回落几个点),其余从近到远,没有数据的最后。 */
export const highRank = (k?: Ranks[string]) => (k?.w52new ? 100 : 0) + (k?.w52dd ?? -999);

export function sortItems(items: ScreenerItem[], key: SortKey, asc: boolean, ranks: Ranks, live: Record<string, Quote>): ScreenerItem[] {
  const value = (x: ScreenerItem): number => {
    switch (key) {
      case "rs": return ranks[x.symbol]?.rs ?? -1;
      case "w52": return highRank(ranks[x.symbol]);
      case "pct": return changePct(x, live);
      case "rsi": return x.rsi14;
      default: return x.score;
    }
  };
  return [...items].sort((a, b) => (asc ? value(a) - value(b) : value(b) - value(a)));
}

/** 最近 7 个交易日 RS 分位变化 ≥8 的标的,从变强到变弱;sessions 是实际比较的交易日数,since 是起点那天。 */
export function rsMoves(history: RsHistoryDay[]) {
  if (history.length < 3) return null;
  const from = Math.max(0, history.length - 8);
  const before = history[from].rs, now = history[history.length - 1].rs;
  const moves = Object.keys(now)
    .flatMap((sym) => (before[sym] != null ? [{ sym, d: now[sym] - before[sym], rs: now[sym] }] : []))
    .filter((x) => Math.abs(x.d) >= 8)
    .sort((x, y) => y.d - x.d);
  return { moves, sessions: history.length - 1 - from, since: history[from].date };
}

/** 列表太长时只取两头:最前面的 head 个与最后的 tail 个。 */
export const ends = <T>(list: T[], head: number, tail: number): T[] =>
  list.length > head + tail ? [...list.slice(0, head), ...list.slice(-tail)] : list;

/** 收盘距 52 周最高价 3% 以内的成分。 */
export function nearHighs(ranks: Ranks) {
  return Object.entries(ranks)
    .flatMap(([sym, v]) => (!v.extra && v.w52dd != null && v.w52dd >= -3 ? [{ sym, dd: v.w52dd, isNew: !!v.w52new, rs: v.rs }] : []))
    .sort((a, b) => highRank(ranks[b.sym]) - highRank(ranks[a.sym]));
}

/** 这一天的解读汇总写好了没有:最近一轮解读不早于清单日期。旧索引没有 batch,条目的 date 是运行时的 UTC 日期,比清单晚一天。 */
export function notesReady(index: NotesIndex, date: string): boolean {
  return index.batch ? index.batch >= date : index.symbols.some((n) => n.date > date);
}
