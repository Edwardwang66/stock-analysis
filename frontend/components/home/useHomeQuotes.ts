"use client";
// 首页行情数据:自选(本地 + 云端)、当前 tab 的标的,以及报价的渐进加载、实时推送和定时刷新。
import { useEffect, useMemo, useState } from "react";

import { getCachedQuotesSync, getQuotes } from "@/lib/datasource";
import { getRepoWatchlist } from "@/lib/feed";
import { subscribeCryptoLive } from "@/lib/livePrice";
import { symbolsForTab } from "@/lib/markets";
import { getWatchlist } from "@/lib/watchlist";

import type { QuoteError, Quotes } from "./helpers";

/** 10s 自动刷新(数据层分级新鲜期:加密 8s 实时跳动,股票 30s 内走缓存零外呼);
 *  页面隐藏时暂停,回到前台立即补一次。 */
export function useRefreshTick() {
  const [refreshId, setRefreshId] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) setRefreshId((x) => x + 1);
    }, 10_000);
    const onVis = () => { if (!document.hidden) setRefreshId((x) => x + 1); };
    document.addEventListener("visibilitychange", onVis);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  return { refreshId, refresh: () => setRefreshId((x) => x + 1) };
}

/** enabled 为 false 时只算出要显示的标的,不取报价(首页在知道屏幕宽度和地址栏里的市场之前用)。 */
export function useHomeQuotes(tab: string, refreshId: number, enabled = true) {
  const [watch, setWatch] = useState<string[]>([]);
  const [quotes, setQuotes] = useState<Quotes>({});
  const [errors, setErrors] = useState<Record<string, QuoteError>>({});
  const [loadingQuotes, setLoadingQuotes] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  useEffect(() => {
    const sync = () => setWatch(getWatchlist());
    sync();
    window.addEventListener("watchlist-changed", sync);
    return () => window.removeEventListener("watchlist-changed", sync);
  }, []);

  // 云端跟踪池(feed/watchlist.json):每日个股解读覆盖的标的,自动并入自选区
  const [cloudWatch, setCloudWatch] = useState<string[]>([]);
  useEffect(() => {
    getRepoWatchlist().then((w) => setCloudWatch(w?.symbols ?? [])).catch(() => {});
  }, []);
  const watchAll = useMemo(
    () => Array.from(new Set([...cloudWatch, ...watch])),
    [cloudWatch, watch],
  );

  const baseSymbols = useMemo(() => symbolsForTab(tab), [tab]);
  // 页面上实际渲染的全集 = 自选(云端+本地)+ 当前 tab(看板统计也用同一个集合,保证一致)
  const allVisibleSymbols = useMemo(
    () => Array.from(new Set([...watchAll, ...baseSymbols])),
    [baseSymbols, watchAll],
  );

  useEffect(() => {
    if (!enabled || !allVisibleSymbols.length) return;
    let alive = true;
    // 先用上次会话的缓存即时渲染(秒开),再后台拉新
    const cached = getCachedQuotesSync(allVisibleSymbols);
    if (Object.keys(cached).length) setQuotes((prev) => ({ ...cached, ...prev }));
    setLoadingQuotes(true);
    setErrors({});
    (async () => {
      try {
        // 渐进式:每到一个报价立即上屏,快源(加密/缓存)不等慢源(代理股票)
        const next = await getQuotes(allVisibleSymbols, (q) => {
          if (alive) setQuotes((prev) => ({ ...prev, [q.symbol]: q }));
        });
        if (!alive) return;
        setQuotes((prev) => ({ ...prev, ...next }));
        setErrors(Object.fromEntries(
          allVisibleSymbols.filter((s) => !next[s] && !cached[s]).map((s) => [s, "noData" as const]),
        ));
        setLastUpdated(new Date());
      } finally {
        if (alive) setLoadingQuotes(false);
      }
    })();
    return () => { alive = false; };
  }, [allVisibleSymbols, refreshId, enabled]);

  // 加密实时推送:可见的加密标的合并到一条 Binance WebSocket(~1s 跳动,零轮询)
  useEffect(() => {
    const cryptos = enabled ? allVisibleSymbols.filter((s) => s.startsWith("CRYPTO:")) : [];
    if (!cryptos.length) return;
    return subscribeCryptoLive(cryptos, (q) => {
      setQuotes((prev) => ({ ...prev, [q.symbol]: q }));
    });
  }, [allVisibleSymbols, enabled]);

  // 单卡重试:只拉这一只,成功后清除其错误(绕过 30s 内存缓存由 refreshId 整体刷新负责)
  const retryOne = async (s: string) => {
    setErrors((prev) => { const next = { ...prev }; delete next[s]; return next; });
    const got = await getQuotes([s]);
    if (got[s]) setQuotes((prev) => ({ ...prev, [s]: got[s] }));
    else setErrors((prev) => ({ ...prev, [s]: "stillNoData" }));
  };

  return { watch, cloudWatch, baseSymbols, allVisibleSymbols, quotes, errors, loadingQuotes, lastUpdated, retryOne };
}
