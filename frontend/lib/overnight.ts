// 隔夜跳空:永续标记价相对正股上一收盘的涨跌(feed/intraday/overnight.json 的 perp_movers)。
import type { OvernightDoc } from "./feed";

type Mover = NonNullable<OvernightDoc["perp_movers"]>[number];
export type GapMover = Mover & Required<Pick<Mover, "listing" | "prev_close" | "prev_session" | "gap_pct">>;

/** 有美股正股的隔夜异动,幅度大的在前。没有 gap_pct 的不取:chg24h 含上一个正式盘,不能当隔夜涨跌。
 *  有 perp_at 说明生成要素包时标记价已经停了 3 小时以上,不是盘前的价格,整份不取。 */
export function gapMovers(doc: OvernightDoc | null): GapMover[] {
  if (doc?.perp_at) return [];
  return (doc?.perp_movers ?? [])
    .filter((x): x is GapMover => x.listing != null && x.prev_close != null && x.prev_session != null && x.gap_pct != null)
    .sort((a, b) => Math.abs(b.gap_pct) - Math.abs(a.gap_pct));
}

export interface RepairRow extends GapMover {
  /** 正股现价相对 prev_close 的涨跌(%) */
  nowPct: number;
  /** 跳空收回了多少:1 = 全部收回,负数 = 同向扩大 */
  repaired: number;
}

/** 开盘后各只正股把隔夜跳空收回了多少。
 *  报价要属于 prev_session 之后的交易日:刚开盘还没成交或停牌时报价仍是昨收,不能当成「全部收回」。 */
export function openRepairs(doc: OvernightDoc | null, quotes: Record<string, { price: number; session?: string } | null>): RepairRow[] {
  return gapMovers(doc).flatMap((m) => {
    const q = quotes[m.listing];
    if (!q?.session || q.session <= m.prev_session) return [];
    const nowPct = (q.price / m.prev_close - 1) * 100;
    return [{ ...m, nowPct, repaired: 1 - nowPct / m.gap_pct }];
  });
}
