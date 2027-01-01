// Binance 的 K 线:按请求的区间算出该取多少根,一页最多 1000 根,不够就往前翻页(几页同时取)。Edge 路由与前端直连共用。
import type { Bar } from "./types";

export const BINANCE = "https://data-api.binance.vision";

const DAY_S = 86400;
const STEP_S: Record<string, number> = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "1d": DAY_S, "1wk": 7 * DAY_S };
const RANGE_DAYS: Record<string, number> = { "1d": 1, "5d": 5, "1mo": 31, "3mo": 92, "6mo": 183, "1y": 366, "2y": 731, "5y": 1827 };
const PAGE = 1000, MAX_PAGES = 5; // 小时线最多 5000 根,约 7 个月

/** load 取一个地址的 JSON。 */
export async function fetchKlines(load: (url: string) => Promise<any>, code: string, range: string, interval: string): Promise<Bar[]> {
  const step = (STEP_S[interval] ?? DAY_S) * 1000, now = Date.now();
  const count = Math.min(Math.ceil((RANGE_DAYS[range] ?? 366) * DAY_S * 1000 / step), PAGE * MAX_PAGES);
  const pages = await Promise.all(Array.from({ length: Math.ceil(count / PAGE) }, (_, i) =>
    load(`${BINANCE}/api/v3/klines?symbol=${code}&interval=${interval === "1wk" ? "1w" : interval}&limit=${Math.min(PAGE, count - i * PAGE)}&endTime=${now - i * PAGE * step}`)));
  const bars = new Map<number, Bar>(); // 交易所停机的时段没有 K 线,前一页会多往前取几根,与后一页重叠
  for (const page of pages) {
    if (!Array.isArray(page)) throw new Error(page?.msg ?? "no data"); // 代码不存在时回的是 {code, msg}
    for (const k of page) bars.set(k[0], { time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] });
  }
  return [...bars.values()].sort((a, b) => a.time - b.time);
}
