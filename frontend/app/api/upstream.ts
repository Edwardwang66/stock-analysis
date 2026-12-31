// 两个 Edge 接口共用:响应头、雅虎代码换算、对上游的请求。

const UA = { "User-Agent": "Mozilla/5.0 (compatible; stock-dashboard-edge/1.0)" };
export const HEADERS = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }; // 出错时也要带,否则浏览器读不到原因

export function yahooCode(market: string, code: string): string | null {
  switch (market) {
    case "US": case "IDX": return code;
    case "HK": return `${code.padStart(4, "0")}.HK`;
    case "CN": return code.startsWith("6") ? `${code}.SS` : `${code}.SZ`;
    case "JP": return `${code}.T`;
    case "KR": return `${code}.KS`;
    case "DE": return `${code}.DE`;
    case "GB": return `${code}.L`;
    default: return null;
  }
}

/**
 * 取上游的 JSON。平时约 0.3 秒,偶尔有一次会卡住 7 秒以上(实测 24 批报价里 1 批),同批的 40 只都得陪着等,
 * 所以 2 秒没有回应就重来一次。两次合计不超过 7 秒,赶在前端 8 秒的超时之前。
 */
export async function upstream(url: string): Promise<any> {
  const load = async (ms: number) => (await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) })).json();
  return load(2000).catch(() => load(5000));
}
