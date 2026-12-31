// Vercel Edge Function:自有报价代理(替代不可靠的公共 CORS 代理)。
// GET /api/quote/?symbols=US:AAPL,HK:0700,IDX:^GSPC(末尾斜杠见 lib/datasource/http.ts)
// 边缘缓存 s-maxage=10 + SWR 30:同一标的的并发用户共享一次上游请求。
import { fetchYahooQuote } from "@/lib/datasource/yahooQuote";

export const runtime = "edge";

const UA = { "User-Agent": "Mozilla/5.0 (compatible; stock-dashboard-edge/1.0)" };
const HEADERS = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }; // 出错时也要带,否则浏览器读不到原因

function yahooCode(market: string, code: string): string | null {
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

async function one(symbol: string): Promise<any> {
  const [market, ...rest] = symbol.split(":");
  const code = rest.join(":");
  try {
    if (market === "CRYPTO") {
      const r = await fetch(`https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${code}`, { headers: UA });
      const d = await r.json();
      return {
        symbol, price: +d.lastPrice, change: +d.priceChange, change_pct: +d.priceChangePercent,
        high: +d.highPrice, low: +d.lowPrice, currency: "USDT", source: "Binance·edge",
      };
    }
    const yc = yahooCode(market, code);
    if (!yc) return { symbol, error: `unsupported market ${market}` };
    let missing = false; // 雅虎明确答没有:代码不存在,或有记录但没有任何价格(都是退市)。前端据此不再去别处找
    const q = await fetchYahooQuote(async (range) => {
      const r = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yc)}?range=${range}&interval=1d`,
        { headers: UA },
      );
      const chart = (await r.json())?.chart;
      const found = chart?.result?.[0];
      missing = chart?.error?.code === "Not Found" || (found != null && found.meta?.regularMarketPrice == null);
      return found;
    });
    if (!q) return { symbol, error: missing ? "not found" : "no data" };
    return {
      symbol, price: q.price, change: q.change, change_pct: q.changePct,
      high: q.high, low: q.low, currency: q.currency, session: q.session, at: q.at, source: "Yahoo·edge",
    };
  } catch (e: any) {
    return { symbol, error: String(e?.message ?? e) };
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const symbols = (url.searchParams.get("symbols") ?? "")
    .split(",").map((s) => s.trim().toUpperCase()).filter((s) => s.includes(":")).slice(0, 60);
  if (!symbols.length) {
    return new Response(JSON.stringify({ error: "symbols required" }), { status: 400, headers: HEADERS });
  }
  const rows = await Promise.all(symbols.map(one));
  return new Response(JSON.stringify(rows), {
    headers: { ...HEADERS, "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30" },
  });
}
