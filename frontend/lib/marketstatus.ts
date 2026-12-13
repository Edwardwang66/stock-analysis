// 各市场开闭市状态(本地时钟推算,不含节假日;仅供展示参考)。
// 用 Intl 时区取目标市场当地时间,避免用户时区影响。

import { getLang, translate, type Key, type Lang } from "./i18n";

export interface MarketStatus { open: boolean; label: string }

function localParts(tz: string): { dow: number; minutes: number } {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour12: false, weekday: "short", hour: "2-digit", minute: "2-digit",
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const dows: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { dow: dows[parts.weekday] ?? 0, minutes: parseInt(parts.hour) * 60 + parseInt(parts.minute) };
}

function inAny(minutes: number, ranges: [number, number][]): boolean {
  return ranges.some(([a, b]) => minutes >= a && minutes < b);
}

const H = (h: number, m = 0) => h * 60 + m;

type Phase = "open" | "closed" | "pre" | "post" | "lunch";
const PHASE_LABEL: Record<Phase, Key> = {
  open: "analysis.marketStatus.open", closed: "analysis.marketStatus.closed", lunch: "analysis.marketStatus.lunch",
  pre: "terms.preMarket", post: "terms.afterHours",
};

// 股票市场当前所处的时段;不认识的市场返回 null。
function phaseOf(market: string): Phase | null {
  if (market === "US") {
    const { dow, minutes } = localParts("America/New_York");
    const weekday = dow >= 1 && dow <= 5;
    if (!weekday) return "closed";
    if (inAny(minutes, [[H(9, 30), H(16)]])) return "open";
    if (inAny(minutes, [[H(4), H(9, 30)]])) return "pre";
    if (inAny(minutes, [[H(16), H(20)]])) return "post";
    return "closed";
  }
  if (market === "HK") {
    const { dow, minutes } = localParts("Asia/Hong_Kong");
    const weekday = dow >= 1 && dow <= 5;
    if (!weekday) return "closed";
    if (inAny(minutes, [[H(9, 30), H(12)], [H(13), H(16)]])) return "open";
    if (minutes >= H(12) && minutes < H(13)) return "lunch";
    return "closed";
  }
  if (market === "CN") {
    const { dow, minutes } = localParts("Asia/Shanghai");
    const weekday = dow >= 1 && dow <= 5;
    if (!weekday) return "closed";
    if (inAny(minutes, [[H(9, 30), H(11, 30)], [H(13), H(15)]])) return "open";
    if (minutes >= H(11, 30) && minutes < H(13)) return "lunch";
    return "closed";
  }
  if (market === "JP") {
    const { dow, minutes } = localParts("Asia/Tokyo");
    if (!(dow >= 1 && dow <= 5)) return "closed";
    if (inAny(minutes, [[H(9), H(11, 30)], [H(12, 30), H(15, 30)]])) return "open";
    if (minutes >= H(11, 30) && minutes < H(12, 30)) return "lunch";
    return "closed";
  }
  if (market === "KR") {
    const { dow, minutes } = localParts("Asia/Seoul");
    if (!(dow >= 1 && dow <= 5)) return "closed";
    if (inAny(minutes, [[H(9), H(15, 30)]])) return "open";
    return "closed";
  }
  if (market === "DE") {
    const { dow, minutes } = localParts("Europe/Berlin");
    if (!(dow >= 1 && dow <= 5)) return "closed";
    if (inAny(minutes, [[H(9), H(17, 30)]])) return "open";
    return "closed";
  }
  if (market === "GB") {
    const { dow, minutes } = localParts("Europe/London");
    if (!(dow >= 1 && dow <= 5)) return "closed";
    if (inAny(minutes, [[H(8), H(16, 30)]])) return "open";
    return "closed";
  }
  return null;
}

/** market ∈ US/HK/CN/CRYPTO/JP/KR/DE/GB;label 按 lang 生成。 */
export function marketStatus(market: string, lang: Lang = getLang()): MarketStatus {
  if (market === "CRYPTO") return { open: true, label: "24h" };
  const phase = phaseOf(market);
  if (!phase) return { open: false, label: "" };
  return { open: phase === "open", label: translate(lang, PHASE_LABEL[phase]) };
}
