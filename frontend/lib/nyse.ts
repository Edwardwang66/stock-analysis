// 美股交易日历,与 stock_core/nyse.py 同一套规则:按纽交所公布的规则推算,不联网。
// 两边都和 tests/fixtures/parity/nyse.json 比对。以后再有临时休市(国葬、灾害),两边的 SPECIAL_CLOSURES 一起加。
// 日期一律是 YYYY-MM-DD 字符串,按美东日期。

const DAY_MS = 86_400_000;
const SPECIAL_CLOSURES = new Set([
  "2001-09-11", "2001-09-12", "2001-09-13", "2001-09-14", // 9·11
  "2004-06-11", "2007-01-02", "2018-12-05", "2025-01-09", // 总统国葬日
  "2012-10-29", "2012-10-30", // 飓风桑迪
]);

const utc = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** 星期几,0 是周日。 */
const weekday = (ms: number) => new Date(ms).getUTCDay();

/** 某月第 n 个星期几;n 为 -1 时取最后一个。 */
function nthWeekday(year: number, month: number, dow: number, n: number): number {
  if (n < 0) {
    const last = utc(year, month + 1, 0);
    return last - ((weekday(last) - dow + 7) % 7) * DAY_MS;
  }
  const first = utc(year, month, 1);
  return first + (((dow - weekday(first) + 7) % 7) + 7 * (n - 1)) * DAY_MS;
}

/** 公历复活节(Meeus/Jones/Butcher 算法)。 */
function easter(year: number): number {
  const div = (x: number, y: number) => Math.floor(x / y);
  const a = year % 19, b = div(year, 100), c = year % 100;
  const h = (19 * a + b - div(b, 4) - div(b - div(b + 8, 25) + 1, 3) + 15) % 30;
  const k = (32 + 2 * (b % 4) + 2 * div(c, 4) - h - (c % 4)) % 7;
  const m = div(a + 11 * h + 22 * k, 451);
  const n = h + k - 7 * m + 114;
  return utc(year, div(n, 31), (n % 31) + 1);
}

/** 全天休市的工作日。周日的假日顺延到周一;周六的提前到周五,元旦除外(纽交所规则 7.2)。 */
function holidays(year: number): Set<string> {
  const shift = (ms: number) => ms + (weekday(ms) === 6 ? -DAY_MS : weekday(ms) === 0 ? DAY_MS : 0);
  const days = [utc(year, 7, 4), utc(year, 12, 25), ...(year >= 2022 ? [utc(year, 6, 19)] : [])].map(shift);
  const newYear = utc(year, 1, 1);
  if (weekday(newYear) !== 6) days.push(shift(newYear));
  days.push(
    nthWeekday(year, 1, 1, 3), nthWeekday(year, 2, 1, 3), easter(year) - 2 * DAY_MS,
    nthWeekday(year, 5, 1, -1), nthWeekday(year, 9, 1, 1), nthWeekday(year, 11, 4, 4),
  );
  return new Set(days.map(iso));
}

export function isSession(day: string): boolean {
  const dow = weekday(Date.parse(day));
  return dow !== 0 && dow !== 6 && !holidays(+day.slice(0, 4)).has(day) && !SPECIAL_CLOSURES.has(day);
}

/** 13:00 收盘的交易日:感恩节次日、平安夜、独立日前一天。 */
export function isEarlyClose(day: string): boolean {
  if (!isSession(day)) return false;
  return day === iso(nthWeekday(+day.slice(0, 4), 11, 4, 4) + DAY_MS) || ["12-24", "07-03"].includes(day.slice(5));
}

/** 严格早于 day 的最近一个交易日。 */
export function previousSession(day: string): string {
  let ms = Date.parse(day) - DAY_MS;
  while (!isSession(iso(ms))) ms -= DAY_MS;
  return iso(ms);
}
