// Yahoo chart 接口的一个 result → K 线。Edge 路由与前端直连共用,处理原始数据的三种毛病:
//   · 收盘后几小时内,当天那根日线的收盘价是空值,直接去掉就少一天。用 meta 里的现价、当日高低点与成交量补,
//     规则与 stock_core/yahoo.py 的 daily_bars 相同;差别是盘中没走完的那根这里保留,图表要显示它。
//   · 周线与分钟线的末尾会多附一根「最新报价」,离上一根不足一个周期。并回上一根,否则最近一周(小时)算了两遍。
//     本周那根有时已含最新这一天(收盘价相同、高低也包得住),有时不含,后一种才把这一天的成交量加进去。
//   · 指数期货当天那根只有最新价,开高低都是 0。用最新价顶上,否则 52 周低、ATR、KDJ 都按 0 算。
import type { Bar } from "./types";
import { sessionDate } from "./yahooQuote";

// 相邻两根至少隔多久(秒)。周线留一天余量:换夏令时那周只有 7 天差 1 小时。
const MIN_GAP_S: Record<string, number> = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "1wk": 6 * 86400 };
const SAME = 2e-4; // 两根的价格各自舍入过,差 0.02% 以内当作相同

export function parseYahooBars(chart: any, interval: string): Bar[] {
  const meta = chart.meta ?? {};
  const q = chart.indicators?.quote?.[0] ?? {};
  const latest = interval === "1d" && meta.regularMarketTime != null ? sessionDate(meta.regularMarketTime, meta) : null;
  const bars: Bar[] = [];
  (chart.timestamp ?? []).forEach((time: number, i: number) => {
    const m = latest != null && sessionDate(time, meta) === latest ? meta : {};
    const open = q.open?.[i], high = q.high?.[i] ?? m.regularMarketDayHigh, low = q.low?.[i] ?? m.regularMarketDayLow;
    const close = q.close?.[i] ?? m.regularMarketPrice, volume = q.volume?.[i] ?? m.regularMarketVolume ?? 0;
    if ([open, high, low, close].every((x) => x != null)) bars.push({ time, open: open || close, high: high || close, low: low || close, close, volume });
  });
  const [prev, last] = bars.slice(-2);
  if (last && last.time - prev.time < (MIN_GAP_S[interval] ?? 0)) {
    const counted = Math.abs(last.close / prev.close - 1) <= SAME && last.high <= prev.high * (1 + SAME) && last.low >= prev.low * (1 - SAME);
    bars.splice(-2, 2, {
      ...prev, high: Math.max(prev.high, last.high), low: Math.min(prev.low, last.low), close: last.close,
      volume: prev.volume + (counted ? 0 : last.volume),
    });
  }
  return bars;
}
