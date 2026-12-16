// 把用户输入的代码规范成全站使用的 MARKET:CODE 形式。
// 已带市场前缀的只做大写;不带前缀的按代码形态猜市场:
//   6 位数字 → A 股;1–5 位数字 → 港股(去掉多余的前导零,补到 4 位);以 USDT 结尾 → 加密货币;字母开头 → 美股。
// 猜不出来返回 null,由调用方提示用户。
const MARKETS = new Set(["US", "CN", "HK", "CRYPTO", "JP", "KR", "DE", "GB", "IDX"]);

export function normalizeSymbol(input: string | null | undefined): string | null {
  const raw = (input || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!raw) return null;
  if (raw.includes(":")) {
    const [market, ...rest] = raw.split(":");
    const code = rest.join(":");
    return MARKETS.has(market) && code ? `${market}:${code}` : null;
  }
  if (/^\d{6}$/.test(raw)) return `CN:${raw}`;
  if (/^\d{1,5}$/.test(raw)) return `HK:${String(parseInt(raw, 10)).padStart(4, "0")}`;
  if (/^[A-Z0-9]{2,12}USDT$/.test(raw)) return `CRYPTO:${raw}`;
  if (/^[A-Z][A-Z0-9.\-]{0,9}$/.test(raw)) return `US:${raw}`;
  return null;
}
