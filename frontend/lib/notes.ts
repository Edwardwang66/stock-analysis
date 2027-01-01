// 个股解读的两条规则:哪些是当前有效的,态度轨迹怎么接。工作台与个股页的解读卡片共用。
import { recentSessions } from "./etDate";
import type { NotesIndex, StanceDay } from "./feed";

/** 最近一轮解读的日期,以及这一轮覆盖到的标的;只有它们是当前有效的解读。与 stock_core/feed/lib.py 的 current_notes 同一条规则。
 *  不看日历:周末、休市日没有新的一轮,上一轮就仍是当前的;移出自选池的不会再被覆盖,自然成为旧解读。
 *  2026-12-31 以前的索引没有 batch,用正文日期代替。 */
export function currentNotes({ batch, symbols }: NotesIndex): { batch: string; symbols: Set<string> } {
  const round = (n: NotesIndex["symbols"][number]) => n.batch ?? n.date;
  const latest = batch ?? symbols.reduce((max, n) => (round(n) > max ? round(n) : max), "");
  return { batch: latest, symbols: new Set(symbols.filter((n) => round(n) === latest).map((n) => n.symbol)) };
}

/** 这份解读是不是当前有效的。索引没取到时无从比对,近 5 个美股交易日内写的就算当前。 */
export const isCurrent = (index: NotesIndex | null, symbol: string, date: string, now?: Date): boolean =>
  index ? currentNotes(index).symbols.has(symbol) : date >= recentSessions(5, now)[4];

export interface StancePoint { date: string; stance: string }

/** 近 14 期态度历史里早于这份解读的记录,末尾接上这份解读,所以最后一个标记总与卡片上的立场一致。 */
export function stanceTrail(history: StanceDay[], symbol: string, note: StancePoint): StancePoint[] {
  const past = history.slice(-14).filter((d) => d.date < note.date && d.stances?.[symbol]);
  return [...past.map((d) => ({ date: d.date, stance: d.stances[symbol] })), { date: note.date, stance: note.stance }];
}
