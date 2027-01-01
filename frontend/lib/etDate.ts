import { isSession } from "./nyse";

// 简报与盘前要素按美东日期命名。美东晚上 UTC 已经是第二天,用 UTC 日期会找不到当天的文件。
const ET = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

/** 美东日期,YYYY-MM-DD。 */
export function etDate(now = new Date()): string {
  const p = Object.fromEntries(ET.formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** 从美东今天往回数的 n 个美股交易日,新的在前。简报只在交易日生成,周末和休市日不必去找。 */
export function recentSessions(n: number, now = new Date()): string[] {
  const out: string[] = [];
  const d = new Date(`${etDate(now)}T00:00:00Z`);
  while (out.length < n) {
    const day = d.toISOString().slice(0, 10);
    if (isSession(day)) out.push(day);
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}
