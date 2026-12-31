// 总览页各区块共用的常量、类型与纯函数。
import type { Quote } from "@/lib/datasource";
import { etDate } from "@/lib/etDate";
import type { ChanActiveDoc, FundHoldings, OvernightBlock, RsTable, ScoreTable, ScreenerList } from "@/lib/feed";
import type { Key, T } from "@/lib/i18n";
import { sectorOf } from "@/lib/sectors";

export const UP = "var(--up)", DOWN = "var(--down)", MUT = "var(--muted)";
export const fmt = (n: number | null | undefined, d = 2) =>
  n == null || !isFinite(n as number) ? "—" : (n as number).toLocaleString(undefined, { maximumFractionDigits: d });
/** 今天(美东)。简报、要素包都按它命名;UTC 日期在美东晚上会提前一天。 */
export const today = () => etDate();
/** 简报状态:当天的打勾;不是当天的(还没生成、周末、休市日)给出日期;近几天都没有的给破折号。 */
export const briefMark = (brief: { date: string } | null) => (!brief ? "—" : brief.date === today() ? "✅" : brief.date.slice(5));
/** 要素包里的报价所属交易日早于要素包日期:该市场当天休市,涨跌是上一个交易日的。 */
export const isClosed = (block: OvernightBlock, date: string | undefined) => !!block.session && !!date && block.session < date;

export type PoolKey = "watch" | "salp" | "s90" | "s80" | "s70";
// tag 是默认顺序(自选 → SA LP → 评分档);其余由点表头得到:列名 + 方向
export type SortKey = "tag" | "pctDesc" | "pctAsc" | "scoreDesc" | "scoreAsc" | "rsDesc" | "rsAsc";
export const SORT_KEYS: readonly SortKey[] = ["tag", "pctDesc", "pctAsc", "scoreDesc", "scoreAsc", "rsDesc", "rsAsc"];
export type SortColumn = "pct" | "score" | "rs";
/** 点表头:该列降序 → 升序 → 回到默认顺序。 */
export function nextSort(current: SortKey, column: SortColumn): SortKey {
  if (current === `${column}Desc`) return `${column}Asc`;
  if (current === `${column}Asc`) return "tag";
  return `${column}Desc`;
}
export type Quotes = Record<string, Quote>;
export type NoteMap = Map<string, { date: string; stance: string; current: boolean }>;

export interface Row {
  symbol: string;
  tags: PoolKey[];
  score: number | null;
  sector: string;
  isPut?: boolean;
}

export const POOL_KEYS: PoolKey[] = ["watch", "salp", "s90", "s80", "s70"];
const POOL_ICON: Record<PoolKey, string> = { watch: "⭐", salp: "🦅", s90: "📈", s80: "📈", s70: "📈" };
export const poolLabel = (t: T, k: PoolKey) => `${POOL_ICON[k]} ${t(`desk.pools.${k}`)}`;
export const TAG_STYLE: Record<PoolKey, { color: string }> = {
  watch: { color: "var(--warn)" }, salp: { color: "var(--cyan)" },
  s90: { color: UP }, s80: { color: UP }, s70: { color: "color-mix(in srgb, var(--up) 55%, var(--warn))" },
};

// 行业筛选里表示"不过滤"的取值,和 localStorage 里已保存的 desk:filters 一致。
export const ALL_SECTORS = "全部"; // i18n-ignore: 已保存筛选条件里的取值
// sectorOf 给未映射标的的兜底行业名。
export const OTHER_SECTOR = "其他"; // i18n-ignore: lib/sectors.ts 的行业名

// 盘中事件类型是 feed 里的标识词;"all" 只是页面上的筛选项。
export type EventFilter = "all" | "异动" | "新高" | "新低"; // i18n-ignore: feed 事件类型
export const EVENT_FILTERS: EventFilter[] = ["all", "异动", "新高", "新低"]; // i18n-ignore: feed 事件类型
export const EVENT_HIGH = "新高", EVENT_LOW = "新低"; // i18n-ignore: feed 事件类型
const EVENT_KEYS: Record<string, Key> = {
  all: "desk.events.all",
  异动: "desk.events.move", // i18n-ignore: feed 事件类型
  新高: "desk.events.high", // i18n-ignore: feed 事件类型
  新低: "desk.events.low", // i18n-ignore: feed 事件类型
};
export const eventLabel = (t: T, type: string) => (EVENT_KEYS[type] ? t(EVENT_KEYS[type]) : type);

// 缠论买卖点代码(chan-active 的 kind)到文案键。
const CHAN_KEYS: Record<string, Key> = {
  "1B": "desk.chan.buy1", "2B": "desk.chan.buy2", "3B": "desk.chan.buy3",
  "1S": "desk.chan.sell1", "2S": "desk.chan.sell2", "3S": "desk.chan.sell3",
};
export const chanLabel = (t: T, kind: string) => (CHAN_KEYS[kind] ? t(CHAN_KEYS[kind]) : kind);

/** 进行中的缠论信号:自选池里的在前,各自按信号日从新到旧。 */
export function rankChan(signals: ChanActiveDoc["signals"], watchlist: string[]): ChanActiveDoc["signals"] {
  const mine = new Set(watchlist);
  return [...signals].sort((a, b) =>
    Number(mine.has(b.symbol)) - Number(mine.has(a.symbol)) || b.signal_date.localeCompare(a.signal_date));
}

/** 较长的相对时间:N 分钟前 / N 小时前 / N 天前。 */
export function ago(iso: string | null | undefined, t: T): string {
  if (!iso) return "—";
  const h = (Date.now() - new Date(iso).getTime()) / 3600_000;
  if (!isFinite(h)) return "—";
  if (h < 1) return t("desk.ago.minutes", { n: Math.max(1, Math.round(h * 60)) });
  if (h < 48) return t("desk.ago.hours", { n: h.toFixed(1) });
  return t("desk.ago.days", { n: (h / 24).toFixed(1) });
}

/** 主表:三池合并 + 标签。 */
export function buildRows(
  wl: string[], fund: FundHoldings | null, scr: ScreenerList | null, scores: ScoreTable | null,
): Row[] {
  const map = new Map<string, Row>();
  const ensure = (sym: string): Row => {
    let r = map.get(sym);
    if (!r) {
      // 行业:自选池静态精标 > 标普500 GICS(scores.json) > 其他
      const gics = sym.startsWith("US:") ? scores?.sectors?.[sym.slice(3)] : null;
      r = { symbol: sym, tags: [], score: null, sector: sectorOf(sym, gics) };
      map.set(sym, r);
    }
    return r;
  };
  for (const s of wl) ensure(s).tags.push("watch");
  const salpSet = (fund?.positions ?? []).slice(0, 12).filter((p) => p.ticker.includes(":"));
  for (const p of salpSet) {
    const r = ensure(p.ticker);
    if (!r.tags.includes("salp")) r.tags.push("salp");   // 正股与期权各占一行,同一标的可能出现两次
    if (p.type.includes("Put")) r.isPut = true;
  }
  // 分数:优先全宇宙 scores.json(任意档),否则用 latest.json(≥80)
  const scoreOf = (code: string): number | null =>
    scores?.scores?.[code] ?? scr?.items?.find((x) => x.symbol === code)?.score ?? null;
  const universe = scores?.scores ? Object.keys(scores.scores) : (scr?.items ?? []).map((x) => x.symbol);
  for (const code of universe) {
    const sc = scoreOf(code);
    if (sc == null || sc < 70) continue;          // 70 分以下不进看板
    const r = ensure(`US:${code}`);
    r.score = sc;
    if (sc >= 90) r.tags.push("s90");
    else if (sc >= 80) r.tags.push("s80");
    else r.tags.push("s70");
  }
  // 自选/SALP 里的标的若有分数也补上
  for (const r of map.values()) {
    if (r.score == null && r.symbol.startsWith("US:")) {
      const sc = scoreOf(r.symbol.slice(3));
      if (sc != null) r.score = sc;
    }
  }
  return Array.from(map.values());
}

/** 按标签池、行业过滤后排序。 */
export function filterAndSort(
  rows: Row[], pools: Set<PoolKey>, sector: string, sort: SortKey, quotes: Quotes, rs: RsTable | null,
): Row[] {
  let v = rows;
  if (pools.size) v = v.filter((r) => r.tags.some((t) => pools.has(t)));
  if (sector !== ALL_SECTORS) v = v.filter((r) => r.sector === sector);
  const pct = (r: Row) => quotes[r.symbol]?.changePct ?? null;
  const arr = [...v];
  if (sort === "pctDesc") arr.sort((a, b) => (pct(b) ?? -999) - (pct(a) ?? -999));
  else if (sort === "pctAsc") arr.sort((a, b) => (pct(a) ?? 999) - (pct(b) ?? 999));
  else if (sort === "scoreDesc") arr.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  else if (sort === "scoreAsc") arr.sort((a, b) => (a.score ?? 999) - (b.score ?? 999));
  else if (sort === "rsDesc" || sort === "rsAsc") {
    const missing = sort === "rsDesc" ? -1 : 999;  // 没有 RS 的排在最后
    const rsOf = (r: Row) => rs?.ranks?.[r.symbol.replace(/^US:/, "")]?.rs ?? missing;
    arr.sort((a, b) => (sort === "rsDesc" ? rsOf(b) - rsOf(a) : rsOf(a) - rsOf(b)));
  }
  else arr.sort((a, b) => {
    const w = (r: Row) => (r.tags.includes("watch") ? 0 : r.tags.includes("salp") ? 1 : 2);
    return w(a) - w(b) || (b.score ?? -1) - (a.score ?? -1) || a.symbol.localeCompare(b.symbol);
  });
  return arr;
}
