// K 线入口。新鲜期内直接用 localStorage;否则 Edge 代理 → 直连;网络全挂时用 24 小时内的旧数据。
import { BARS_STALE_MAX_MS, barsFreshMs, barsKey, readBarsCache, writeBarsCache } from "./cache";
import { edgeBase, fetchT } from "./http";
import { fetchBarsDirect } from "./providers";
import type { Bar } from "./types";

async function fetchBars(symbol: string, range: string, interval: string): Promise<Bar[]> {
  // Edge 代理的 K 线(全市场含指数与加密),失败再直连
  const eb = edgeBase();
  if (eb !== null) {
    try {
      const r = await fetchT(`${eb}/api/ohlcv?symbol=${encodeURIComponent(symbol)}&range=${range}&interval=${interval}`, 9000);
      if (r.ok) {
        const j = await r.json();
        if (Array.isArray(j?.bars) && j.bars.length) return j.bars as Bar[];
      }
    } catch { /* fall through */ }
  }
  return fetchBarsDirect(symbol, range, interval);
}

// K线统一入口:新鲜期内 localStorage 直出(切周期/刷新秒回);
// 网络全挂时 24h 内旧数据降级,好过空图。
async function cachedBars(symbol: string, range: string, interval: string): Promise<Bar[]> {
  const key = barsKey(symbol, range, interval);
  const hit = readBarsCache(key);
  const now = Date.now();
  if (hit && now - hit.at <= barsFreshMs(interval) && hit.bars.length) return hit.bars;
  try {
    const bars = await fetchBars(symbol, range, interval);
    if (bars.length) writeBarsCache(key, bars);
    return bars;
  } catch (e) {
    if (hit && now - hit.at <= BARS_STALE_MAX_MS && hit.bars.length) return hit.bars;
    throw e;
  }
}

export async function getOHLCV(symbol: string, range = "1y", interval = "1d"): Promise<Bar[]> {
  return cachedBars(symbol.trim().toUpperCase(), range, interval);
}

// 分钟级 K 线(资金流向 / 主力资金估算用)。interval ∈ 1m/5m/15m/30m/1h。
export async function getIntraday(symbol: string, interval = "5m", range = "1d"): Promise<Bar[]> {
  return cachedBars(symbol.trim().toUpperCase(), range, interval);
}
