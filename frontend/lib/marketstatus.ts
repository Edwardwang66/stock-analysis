// 各市场开闭市状态。时段按交易所当地的钟点推算(Intl 取时区,不受用户时区影响),休市这样判断:
//   · 美股按交易日历(lib/nyse.ts),含提前收盘;
//   · 其他市场没有日历,看报价:今天的交易时段已经走了 45 分钟,却没有新的成交,就是休市、提前收盘或临时停市。
//     免费源对这些市场有 15–20 分钟延迟,所以门槛不能更低。

import { getLang, translate, type Key, type Lang } from "./i18n";
import { isEarlyClose, isSession } from "./nyse";

export interface MarketStatus { open: boolean; label: string }

const H = (h: number, m = 0) => h * 60 + m;
const QUIET_MIN = 45;

const HOURS: Record<string, { tz: string; sessions: [number, number][] }> = {
  HK: { tz: "Asia/Hong_Kong", sessions: [[H(9, 30), H(12)], [H(13), H(16)]] },
  CN: { tz: "Asia/Shanghai", sessions: [[H(9, 30), H(11, 30)], [H(13), H(15)]] },
  JP: { tz: "Asia/Tokyo", sessions: [[H(9), H(11, 30)], [H(12, 30), H(15, 30)]] },
  KR: { tz: "Asia/Seoul", sessions: [[H(9), H(15, 30)]] },
  DE: { tz: "Europe/Berlin", sessions: [[H(9), H(17, 30)]] },
  GB: { tz: "Europe/London", sessions: [[H(8), H(16, 30)]] },
};

type Phase = "open" | "closed" | "pre" | "post" | "lunch";
const PHASE_LABEL: Record<Phase, Key> = {
  open: "analysis.marketStatus.open", closed: "analysis.marketStatus.closed", lunch: "analysis.marketStatus.lunch",
  pre: "terms.preMarket", post: "terms.afterHours",
};

/** 某一时刻在目标时区的日期(YYYY-MM-DD)和当天第几分钟。 */
function localParts(tz: string, ms: number): { day: string; minutes: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
  const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: H(+p.hour, +p.minute) };
}

const INDEX_MARKETS: Record<string, string> = {
  "IDX:^GSPC": "US", "IDX:^IXIC": "US", "IDX:^DJI": "US", "IDX:^HSI": "HK", "IDX:000001.SS": "CN",
  "IDX:^N225": "JP", "IDX:^KS11": "KR", "IDX:^GDAXI": "DE", "IDX:^FTSE": "GB",
};

/**
 * 报价的交易日早于今天(交易所当地日期)时返回 MM-DD:休市、周末和开盘前,给的都是上一个交易日的涨跌;其余为空。
 * 期货的交易日从前一天 18:00 起算,会比当天的日期大,不算过去;加密全天交易,没有交易日。
 */
export function pastSession(symbol: string, session?: string, now = Date.now()): string | null {
  const market = symbol.endsWith("=F") ? "US" : INDEX_MARKETS[symbol] ?? symbol.split(":")[0];
  const tz = market === "US" ? "America/New_York" : HOURS[market]?.tz;
  return session && tz && session < localParts(tz, now).day ? session.slice(5) : null;
}

/**
 * 股票市场在 now(毫秒)所处的时段;不认识的市场返回 null。
 * lastTrade 是这个市场已加载的报价里最新一笔成交的时刻(秒);报价还没加载时为空,只按钟点判断。
 */
export function phaseOf(market: string, now: number, lastTrade?: number): Phase | null {
  if (market === "US") {
    const { day, minutes } = localParts("America/New_York", now);
    if (!isSession(day)) return "closed";
    const [close, postEnd] = isEarlyClose(day) ? [H(13), H(17)] : [H(16), H(20)];
    if (minutes < H(4) || minutes >= postEnd) return "closed";
    return minutes < H(9, 30) ? "pre" : minutes < close ? "open" : "post";
  }
  const hours = HOURS[market];
  if (!hours) return null;
  const { day, minutes } = localParts(hours.tz, now);
  if (new Date(day).getUTCDay() % 6 === 0) return "closed";
  if (lastTrade != null) {
    // 只数今天交易时段内的分钟:午休不算,隔夜和长假之后的第一天也要从开盘重新数
    const since = minutes - (now / 1000 - lastTrade) / 60;
    const quiet = hours.sessions.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(minutes, b) - Math.max(since, a)), 0);
    if (quiet > QUIET_MIN) return "closed";
  }
  if (hours.sessions.some(([a, b]) => minutes >= a && minutes < b)) return "open";
  const last = hours.sessions[hours.sessions.length - 1];
  return minutes >= hours.sessions[0][1] && minutes < last[0] ? "lunch" : "closed";
}

const lastTrades: Record<string, number> = {};

/** 报价进缓存时记下成交时刻(秒),供上面判断休市;全站各处因此用同一套状态。 */
export function noteTrade(symbol: string, at?: number): void {
  const market = symbol.split(":")[0];
  if (at) lastTrades[market] = Math.max(at, lastTrades[market] ?? 0);
}

/** market ∈ US/HK/CN/CRYPTO/JP/KR/DE/GB;label 按 lang 生成。 */
export function marketStatus(market: string, lang: Lang = getLang()): MarketStatus {
  if (market === "CRYPTO") return { open: true, label: "24h" };
  const phase = phaseOf(market, Date.now(), lastTrades[market]);
  if (!phase) return { open: false, label: "" };
  return { open: phase === "open", label: translate(lang, PHASE_LABEL[phase]) };
}
