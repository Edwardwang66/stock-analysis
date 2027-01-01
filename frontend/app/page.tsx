"use client";
// 首页路由入口:只做状态接线和区块拼装。取数在 components/home 的 hooks 里,各区块是独立组件。
import { useEffect, useMemo, useState } from "react";

import Heatmap from "@/components/Heatmap";
import Segmented from "@/components/ui/Segmented";
import IndexStrip from "@/components/home/IndexStrip";
import { LiveTicker, NightMovers, TodayMovers } from "@/components/home/MoverBars";
import { Disclaimer, FiredAlerts, FreeSourceHint, StaleNotice } from "@/components/home/Notices";
import QuoteGroups from "@/components/home/QuoteGroups";
import Toolbar from "@/components/home/Toolbar";
import { CloudPool, Watchlist, WatchlistEmpty } from "@/components/home/WatchSections";
import { buildGroups, computeStats, freshEvents, makeSortFn, pickMovers, sortSymbols } from "@/components/home/helpers";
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

  const { tab, pickTab, phone, ready: prefsReady, sortMode, pickSort, cloudOpen, toggleCloud } = useHomePrefs();
  const { refreshId, refresh } = useRefreshTick();
  const { live, firedAlerts, dismissAlerts, feedStale } = useHomeNotices(refreshId);
  const liveEvents = freshEvents(live, nowTick);
  const { history, fng, idxList, idxQuotes } = useHomeIndices(night.usClosed);
  const {
    watch, cloudWatch, baseSymbols, allVisibleSymbols, quotes, errors, loadingQuotes, lastUpdated, retryOne,
  } = useHomeQuotes(tab, refreshId, prefsReady);

  const sortFn = useMemo(() => makeSortFn(quotes, sortMode), [quotes, sortMode]);
  const symbols = useMemo(() => sortSymbols(baseSymbols, sortFn), [baseSymbols, sortFn]);
  // 「全部」视图按市场分组渲染(美股/A股优先),排序在组内生效。手机宽度下没有「全部」,tab 总是单个市场
  const groups = useMemo(() => buildGroups(tab, baseSymbols, sortFn), [tab, baseSymbols, sortFn]);
  // 看板统计与页面渲染同一个集合(自选 + 当前 tab),数字和卡片一一对应
  const marketStats = useMemo(() => computeStats(quotes, allVisibleSymbols), [quotes, allVisibleSymbols]);
  // 今日强弱:从已加载报价零成本派生(不发任何额外请求)
  const movers = useMemo(() => pickMovers(quotes, allVisibleSymbols), [quotes, allVisibleSymbols]);

  const heatmapLoading = loadingQuotes && marketStats.loaded === 0;
  // 自选存在浏览器里,挂载后才读得到;在那之前不显示「还没有自选」
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const onRetry = (s: string) => { void retryOne(s); };

  return (
    <div className="container">
      <div className="header">
        <h1>{t("home.title")}</h1>
        <span className="tag">{t("home.tagline")}</span>
      </div>

      {/* 第一屏:大盘 → 需要马上知道的提示 → 我的自选 → 异动。各市场的全量卡片在下面,控件紧挨着它们 */}
      <IndexStrip fng={fng} idxList={idxList} idxQuotes={idxQuotes} history={history} />

      {firedAlerts.length > 0 && <FiredAlerts alerts={firedAlerts} onDismiss={dismissAlerts} />}

      {feedStale && <StaleNotice asof={feedStale.asof} />}

      {watch.length > 0 ? (
        <Watchlist watch={watch} cloudWatch={cloudWatch} quotes={quotes} errors={errors}
          loading={loadingQuotes} onRetry={onRetry} />
      ) : ready && <WatchlistEmpty />}

      {live && liveEvents.length > 0 && <LiveTicker events={liveEvents} at={live.at} />}

      {liveEvents.length === 0 && night.usClosed && Object.keys(night.map).length > 0 && <NightMovers night={night} />}

      {movers && <TodayMovers movers={movers} />}

      {cloudWatch.length > 0 && (
        <CloudPool symbols={cloudWatch} quotes={quotes} loading={heatmapLoading} open={cloudOpen} onToggle={toggleCloud} />
      )}

      <h2 className="block-title anchor" id="markets">{t("home.markets.title")}</h2>
      <Segmented label={t("home.marketLabel")} value={tab} onChange={pickTab} className="seg-scroll home-markets"
        options={MARKETS.filter((m) => !(phone && m.key === "ALL")).map((m) => ({ value: m.key as string, label: marketLabel(m.key, lang) }))} />

      <Toolbar stats={marketStats} sortMode={sortMode} onSort={pickSort} loading={loadingQuotes}
        onRefresh={refresh} lastUpdated={lastUpdated} tzKey={tzKey} now={nowTick} />

      <h2 className="block-title">{t("home.heatmap.title")}</h2>
      <Heatmap
        symbols={symbols}
        quotes={quotes}
        loading={heatmapLoading}
        limit={phone ? 18 : undefined}
        sections={groups?.map((g) => ({
          label: g.mkt === "CRYPTO" ? t("home.heatmap.label24h", { label: marketLabel(g.mkt, lang) }) : marketLabel(g.mkt, lang),
          symbols: g.symbols,
        }))}
      />

      <h2 className="block-title">{t("home.quotes.title")}</h2>
      <QuoteGroups tab={tab} symbols={symbols} groups={groups} quotes={quotes} errors={errors}
        loading={loadingQuotes} night={night} onRetry={onRetry} />

      {tab !== "CRYPTO" && <FreeSourceHint />}
      <Disclaimer />
    </div>
  );
}
