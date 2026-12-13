"use client";
// 首页行情卡片之外的数据:盘中事件、价格提醒、情报 feed 新鲜度、指数概览条。
import { useEffect, useMemo, useState } from "react";

import { checkAlerts, clearTriggered, getAlerts, notify, type PriceAlert } from "@/lib/alerts";
import { getCachedQuotesSync, getQuotes } from "@/lib/datasource";
import { getIndex, getIntradayLive, getMarketHistory, type IntradayDoc, type MarketSnapshot } from "@/lib/feed";
import { INDEX_SYMBOLS, nameOf } from "@/lib/markets";
import { marketStatus } from "@/lib/marketstatus";
import type { NightBoard } from "@/lib/nightquotes";
import { getFearGreed, type FearGreed } from "@/lib/sentiment";

import type { Quotes } from "./helpers";

export function useHomeNotices(refreshId: number, night: NightBoard) {
  // 盘中事件跑马灯(live 分支,交易时段才有;90s 轮询足够轻)
  const [liveEvents, setLiveEvents] = useState<IntradayDoc["events"]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => getIntradayLive().then((d) => { if (alive) setLiveEvents(d?.events ?? []); }).catch(() => {});
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, 90_000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);

  // 价格提醒:随 30s 刷新循环检查(提醒标的不在当前视图也会被拉取,缓存命中近乎零成本)
  const [firedAlerts, setFiredAlerts] = useState<PriceAlert[]>([]);
  useEffect(() => {
    const syms = Array.from(new Set(getAlerts().filter((a) => !a.triggeredAt).map((a) => a.symbol)));
    if (!syms.length) return;
    let alive = true;
    getQuotes(syms).then((m) => {
      if (!alive) return;
      const prices: Record<string, number | null | undefined> =
        Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v?.price]));
      // 🌙 夜盘增强:闭市标的若有 HIP-3 永续映射,用夜盘价参与触发(夜里突破也能报)
      for (const sym of syms) {
        const nq = night.map[sym];
        if (nq && !marketStatus(sym.split(":")[0]).open) prices[sym] = nq.mark;
      }
      const fired = checkAlerts(prices);
      if (fired.length) {
        setFiredAlerts((prev) => [...prev, ...fired]);
        notify(fired, nameOf);
      }
    }).catch(() => {});
    return () => { alive = false; };
  }, [refreshId, night]);
  const dismissAlerts = () => { clearTriggered(); setFiredAlerts([]); };

  // 情报 feed 新鲜度:陈旧时在首页轻提示(与情报看板同一判定)
  const [feedStale, setFeedStale] = useState<{ asof: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    getIndex().then((i) => {
      if (alive && i?.freshness?.stale) setFeedStale({ asof: i.freshness.market_data_asof });
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  return { liveEvents, firedAlerts, dismissAlerts, feedStale };
}

export function useHomeIndices(usClosed: boolean) {
  // 指数 30 天迷你走势(market/history.json,日度)
  const [history, setHistory] = useState<MarketSnapshot[]>([]);
  useEffect(() => { getMarketHistory().then((h) => setHistory(h ?? [])).catch(() => {}); }, []);

  // 加密恐惧贪婪指数(免费 CORS 源,失败静默)
  const [fng, setFng] = useState<FearGreed | null>(null);
  useEffect(() => { getFearGreed().then(setFng).catch(() => {}); }, []);

  // 指数概览:独立加载(不计入看板涨跌统计),60s 自刷新
  const [idxQuotes, setIdxQuotes] = useState<Quotes>({});
  // 🌙 美股闭市时,指数条追加期货(夜里宏观锚;Yahoo ES=F/NQ=F/YM=F 经统一数据层)
  const idxList = useMemo(
    () => (usClosed ? [...INDEX_SYMBOLS, "IDX:ES=F", "IDX:NQ=F", "IDX:YM=F"] : INDEX_SYMBOLS),
    [usClosed],
  );
  useEffect(() => {
    let alive = true;
    const cached = getCachedQuotesSync(idxList);
    if (Object.keys(cached).length) setIdxQuotes((prev) => ({ ...cached, ...prev }));
    const load = () => getQuotes(idxList, (q) => {
      if (alive) setIdxQuotes((prev) => ({ ...prev, [q.symbol]: q }));
    }).catch(() => {});
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, 60_000);
    return () => { alive = false; window.clearInterval(id); };
  }, [idxList]);

  return { history, fng, idxList, idxQuotes };
}
