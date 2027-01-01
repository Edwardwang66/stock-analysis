// Vercel Edge Function:K线代理。GET /api/ohlcv/?symbol=US:AAPL&range=1y&interval=1d
// 边缘缓存:日/周线 60s,分钟线 30s。
import { fetchKlines } from "@/lib/datasource/binanceBars";
import { fetchYahooBars } from "@/lib/datasource/yahooBars";
import { yahooChartUrl } from "@/lib/datasource/yahooRows";

import { HEADERS, upstream, yahooCode } from "../upstream";

export const runtime = "edge";

const RANGES = new Set(["1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y"]);
const INTERVALS = new Set(["1m", "5m", "15m", "30m", "1h", "1d", "1wk"]);

export async function GET(req: Request) {
  const u = new URL(req.url);
  const symbol = (u.searchParams.get("symbol") ?? "").toUpperCase();
  const range = RANGES.has(u.searchParams.get("range") ?? "") ? u.searchParams.get("range")! : "1y";
  const interval = INTERVALS.has(u.searchParams.get("interval") ?? "") ? u.searchParams.get("interval")! : "1d";
  const [market, ...rest] = symbol.split(":");
  const code = rest.join(":");

  try {
    if (market === "CRYPTO") return ok(await fetchKlines(upstream, code, range, interval), 30);
    const yc = yahooCode(market, code);
    if (!yc) return new Response(JSON.stringify({ error: `unsupported market ${market}` }), { status: 400, headers: HEADERS });
    const bars = await fetchYahooBars(async (r, i) => (await upstream(yahooChartUrl(encodeURIComponent(yc), r, i)))?.chart?.result?.[0], range, interval);
    if (!bars) return new Response(JSON.stringify({ error: "no data" }), { status: 404, headers: HEADERS });
    return ok(bars, ["1d", "1wk"].includes(interval) ? 60 : 30);
  } catch (e: any) {
    return new Response(JSON.stringify({ error: String(e?.message ?? e) }), { status: 502, headers: HEADERS });
  }
}

function ok(bars: any[], maxage: number) {
  return new Response(JSON.stringify({ bars }), {
    headers: { ...HEADERS, "Cache-Control": `public, s-maxage=${maxage}, stale-while-revalidate=${maxage * 3}` },
  });
}
