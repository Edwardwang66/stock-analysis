"use client";
// 首页路由入口:只做状态接线和区块拼装。取数在 components/home 的 hooks 里,各区块是独立组件。
import { useMemo } from "react";

import Heatmap from "@/components/Heatmap";
import Nav from "@/components/Nav";
import SearchBox from "@/components/SearchBox";
import IndexStrip from "@/components/home/IndexStrip";
import { LiveTicker, NightMovers, TodayMovers } from "@/components/home/MoverBars";
import { Disclaimer, FiredAlerts, FreeSourceHint, StaleNotice } from "@/components/home/Notices";
import QuoteGroups from "@/components/home/QuoteGroups";
import Toolbar from "@/components/home/Toolbar";
import { CloudPool, Watchlist } from "@/components/home/WatchSections";
import { buildGroups, computeStats, makeSortFn, pickMovers, sortSymbols } from "@/components/home/helpers";
import { useHomePrefs } from "@/components/home/useHomePrefs";
import { useHomeQuotes, useRefreshTick } from "@/components/home/useHomeQuotes";
import { useHomeIndices, useHomeNotices } from "@/components/home/useHomeSignals";
import { useLang, useT } from "@/lib/i18n";
import { MARKETS } from "@/lib/markets";
import { marketLabel } from "@/lib/names";
import { useNightQuotes } from "@/lib/nightquotes";
import { useNow, useTz } from "@/lib/timefmt";

export default function Home() {
  const t = useT();
  const lang = useLang();
  const night = useNightQuotes();
  const tzKey = useTz();
  const nowTick = useNow(1000);

  const { tab, pickTab, sortMode, pickSort, cloudOpen, toggleCloud } = useHomePrefs();
  const { refreshId, refresh } = useRefreshTick();
  const { liveEvents, firedAlerts, dismissAlerts, feedStale } = useHomeNotices(refreshId, night);
  const { history, fng, idxList, idxQuotes } = useHomeIndices(night.usClosed);
  const {
    watch, cloudWatch, baseSymbols, allVisibleSymbols, quotes, errors, loadingQuotes, lastUpdated, retryOne,
  } = useHomeQuotes(tab, refreshId);

  const sortFn = useMemo(() => makeSortFn(quotes, sortMode), [quotes, sortMode]);
  const symbols = useMemo(() => sortSymbols(baseSymbols, sortFn), [baseSymbols, sortFn]);
  // 「全部」视图按市场分组渲染(美股/A股优先),排序在组内生效
  const groups = useMemo(() => buildGroups(tab, baseSymbols, sortFn), [tab, baseSymbols, sortFn]);
  // 看板统计与页面渲染同一个集合(自选 + 当前 tab),数字和卡片一一对应
  const marketStats = useMemo(() => computeStats(quotes, allVisibleSymbols), [quotes, allVisibleSymbols]);
  // 今日强弱:从已加载报价零成本派生(不发任何额外请求)
  const movers = useMemo(() => pickMovers(quotes, allVisibleSymbols), [quotes, allVisibleSymbols]);

  const heatmapLoading = loadingQuotes && marketStats.loaded === 0;
  const onRetry = (s: string) => { void retryOne(s); };

  return (
    <div className="container">
      <div className="header">
        <h1>📈 {t("home.title")}</h1>
        <span className="tag">{t("home.tagline")}</span>
      </div>
      <Nav />

      <div className="search"><SearchBox /></div>

      <IndexStrip fng={fng} idxList={idxList} idxQuotes={idxQuotes} history={history} />

      {liveEvents.length > 0 && <LiveTicker events={liveEvents} />}

      {liveEvents.length === 0 && night.usClosed && Object.keys(night.map).length > 0 && <NightMovers night={night} />}

      {firedAlerts.length > 0 && <FiredAlerts alerts={firedAlerts} onDismiss={dismissAlerts} />}

      {feedStale && <StaleNotice asof={feedStale.asof} />}

      {tab !== "CRYPTO" && <FreeSourceHint />}

      <Toolbar stats={marketStats} sortMode={sortMode} onSort={pickSort} loading={loadingQuotes}
        onRefresh={refresh} lastUpdated={lastUpdated} tzKey={tzKey} now={nowTick} />

      {movers && <TodayMovers movers={movers} />}

      {cloudWatch.length > 0 && (
        <CloudPool symbols={cloudWatch} quotes={quotes} loading={heatmapLoading} open={cloudOpen} onToggle={toggleCloud} />
      )}

      {watch.length > 0 && (
        <Watchlist watch={watch} cloudWatch={cloudWatch} quotes={quotes} errors={errors}
          loading={loadingQuotes} onRetry={onRetry} />
      )}

      <div className="tabs">
        {MARKETS.map((m) => (
          <button key={m.key} className={m.key === tab ? "active" : ""} onClick={() => pickTab(m.key)}>{marketLabel(m.key, lang)}</button>
        ))}
      </div>

      <h2 className="block-title">{t("home.heatmap.title")}</h2>
      <Heatmap
        symbols={symbols}
        quotes={quotes}
        loading={heatmapLoading}
        sections={groups?.map((g) => ({
          label: g.mkt === "CRYPTO" ? t("home.heatmap.label24h", { label: marketLabel(g.mkt, lang) }) : marketLabel(g.mkt, lang),
          symbols: g.symbols,
        }))}
      />

      <h2 className="block-title">{t("home.quotes.title")}</h2>
      <QuoteGroups tab={tab} symbols={symbols} groups={groups} quotes={quotes} errors={errors}
        loading={loadingQuotes} night={night} onRetry={onRetry} />

      <Disclaimer />
    </div>
  );
}
