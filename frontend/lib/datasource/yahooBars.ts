// Yahoo chart 接口 → K 线。Edge 路由与前端直连共用,处理原始数据的几种毛病:
//   · 收盘后几小时内,当天那根日线的收盘价是空值,直接去掉就少一天。用 meta 里的现价、当日高低点与成交量补,
//     规则与 stock_core/yahoo.py 的 daily_bars 相同;差别是盘中没走完的那根这里保留,图表要显示它。
//   · 港股半日市那根日线是占位(见 yahooRows.ts),用小时线重建;那天没有成交就是停牌,保留原样。
//   · 分钟线的末尾会多附一根「最新报价」,离上一根不足一个周期。并回上一根,否则最近一小时算了两遍。
//   · 指数期货当天那根只有最新价,开高低都是 0。用最新价顶上,否则 52 周低、ATR、KDJ 都按 0 算。
//   · 雅虎的周线按请求区间的起点分周:2027-01-01 取两年周线,一周是从周三到下周二,整条历史都切错。所以周线由日线合成。
import type { Bar } from "./types";
import { bySession, chartRows, isHollow, sessionDate, type YahooLoad, type YahooRow } from "./yahooRows";

const RANGES = ["1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y"];
// 雅虎对分钟线有跨度上限:1 分钟 7 天,5 到 30 分钟 60 天,小时线 730 天
const MAX_RANGE: Record<string, string> = { "1m": "5d", "5m": "1mo", "15m": "1mo", "30m": "1mo", "1h": "2y" };
const STEP_S: Record<string, number> = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600 };
const DAY_S = 86400;
const HOURLY_WAIT_MS = 2000; // 补占位行的小时线最多等这么久,等不到就先用占位行,别把整张图拖到超时

/** 这个周期取不到那么长时,收窄到能取到的最长区间。 */
function capRange(range: string, interval: string): string {
  const max = MAX_RANGE[interval];
  return max && RANGES.indexOf(range) > RANGES.indexOf(max) ? max : range;
}

const toBar = ({ time, open, high, low, close, volume }: YahooRow): Bar | null =>
  open == null || high == null || low == null || close == null ? null
    : { time, open: open || close, high: high || close, low: low || close, close, volume: volume ?? 0 };

function dailyBars(chart: any, hourly: any): Bar[] {
  const meta = chart.meta ?? {};
  const latest = meta.regularMarketTime != null ? sessionDate(meta.regularMarketTime, meta) : null;
  const traded = hourly ? bySession(hourly) : new Map<string, YahooRow>();
  return chartRows(chart).flatMap((row) => {
    const day = sessionDate(row.time, meta), m = day === latest ? meta : {};
    let known = row;
    if (isHollow(row, meta)) {
      const real = traded.get(day);
      if (real?.volume) known = { ...real, time: row.time };
      if (m.regularMarketVolume) known = { ...known, high: null, low: null, close: null, volume: null };   // 最近一个交易日 meta 里就有官方数字
    }
    return toBar({
      ...known, high: known.high ?? m.regularMarketDayHigh ?? null, low: known.low ?? m.regularMarketDayLow ?? null,
      close: known.close ?? m.regularMarketPrice ?? null, volume: known.volume ?? m.regularMarketVolume ?? null,
    }) ?? [];
  });
}

/** 日线按周一归组,时间戳一律是周一零点(UTC),与 Binance 的周线相同。 */
function weeklyBars(days: Bar[], meta: any): Bar[] {
  const weeks: Bar[] = [];
  for (const bar of days) {
    const day = Date.parse(sessionDate(bar.time, meta)) / 1000;
    const time = day - ((new Date(day * 1000).getUTCDay() + 6) % 7) * DAY_S;
    const week = weeks[weeks.length - 1];
    if (week?.time !== time) { weeks.push({ ...bar, time }); continue; }
    week.high = Math.max(week.high, bar.high);
    week.low = Math.min(week.low, bar.low);
    week.close = bar.close;
    week.volume += bar.volume;
  }
  return weeks;
}

function minuteBars(chart: any, interval: string): Bar[] {
  const bars = chartRows(chart).flatMap((row) => toBar(row) ?? []);
  const [prev, last] = bars.slice(-2);
  if (last && last.time - prev.time < STEP_S[interval]) {
    bars.splice(-2, 2, {
      ...prev, high: Math.max(prev.high, last.high), low: Math.min(prev.low, last.low), close: last.close, volume: prev.volume + last.volume,
    });
  }
  return bars;
}

async function within<T>(ms: number, job: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([job, new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), ms); })]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 取一段 K 线;雅虎没有这只标的时返回 null。 */
export async function fetchYahooBars(load: YahooLoad, range: string, interval: string): Promise<Bar[] | null> {
  const minutes = interval in STEP_S;
  const chart = await load(capRange(range, interval), minutes ? interval : "1d");
  if (!chart) return null;
  if (minutes) return minuteBars(chart, interval);
  const meta = chart.meta ?? {};
  const hollow = chartRows(chart).some((row) => isHollow(row, meta));
  const bars = dailyBars(chart, hollow ? await within(HOURLY_WAIT_MS, load(capRange(range, "1h"), "1h")) : null);
  return interval === "1wk" ? weeklyBars(bars, meta) : bars;
}
