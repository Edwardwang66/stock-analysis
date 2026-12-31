// 价格的显示精度:1 以上最多两位小数;低于 1 的保留 4 位有效数字,否则 PEPE(约 0.000004)写成 0、DOGE(约 0.048)写成 0.05。

/** 某个价位该写几位小数。涨跌额、ATR 这类与价格同单位的量也按标的的价位取,不按自己的大小取。 */
export function priceDecimals(price: number): number {
  const p = Math.abs(price);
  return p > 0 && p < 1 ? 3 - Math.floor(Math.log10(p)) : 2;
}

/** 价格文字。涨跌额等把标的的价传给 level;四舍五入成 0 的负数写 0,不写 -0。 */
export function fmtPrice(n: number | null | undefined, level: number | null | undefined = n): string {
  if (n == null || !isFinite(n)) return "—";
  const digits = priceDecimals(level ?? n);
  return (Number(n.toFixed(digits)) || 0).toLocaleString(undefined, { maximumFractionDigits: digits });
}

/** 以十亿美元计的公司估值:1485.1 → $1.485T。 */
export const fmtValuation = (bn: number): string => (bn >= 1000 ? `$${(bn / 1000).toFixed(3)}T` : `$${bn.toFixed(1)}B`);
