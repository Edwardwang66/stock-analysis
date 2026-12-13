"use client";
// 首页工具条:看板涨跌统计、排序方式、手动刷新、更新时间,以及时钟、语言、时区切换。
import LangSelect from "@/components/LangSelect";
import LiveClock from "@/components/LiveClock";
import TzSelect from "@/components/TzSelect";
import { useT } from "@/lib/i18n";
import { agoShort, fmtTime, type TzKey } from "@/lib/timefmt";

import { signedPct, type MarketStats, type SortMode } from "./helpers";

interface Props {
  stats: MarketStats;
  sortMode: SortMode;
  onSort: (s: SortMode) => void;
  loading: boolean;
  onRefresh: () => void;
  lastUpdated: Date | null;
  tzKey: TzKey;
  now: number;
}

export default function Toolbar({ stats, sortMode, onSort, loading, onRefresh, lastUpdated, tzKey, now }: Props) {
  const t = useT();
  return (
    <div className="toolbar">
      <div className="stat">
        <span>{t("home.toolbar.loaded", { loaded: stats.loaded, total: stats.total })}</span>
        <span className="up">{t("home.stats.up")} {stats.gainers}</span>
        <span className="down">{t("home.stats.down")} {stats.losers}</span>
        <span>{t("home.stats.avg")} {stats.avg == null ? "—" : signedPct(stats.avg)}</span>
      </div>
      <div className="segmented">
        <button className={sortMode === "default" ? "active" : ""} onClick={() => onSort("default")}>{t("home.toolbar.sortDefault")}</button>
        <button className={sortMode === "gainers" ? "active" : ""} onClick={() => onSort("gainers")}>{t("home.toolbar.sortGainers")}</button>
        <button className={sortMode === "losers" ? "active" : ""} onClick={() => onSort("losers")}>{t("home.toolbar.sortLosers")}</button>
      </div>
      <button className="btn subtle" onClick={onRefresh} disabled={loading}>
        {loading ? t("home.toolbar.refreshing") : t("home.toolbar.refresh")}
      </button>
      {lastUpdated && (
        <span className="src">
          {t("home.toolbar.updated", { time: fmtTime(lastUpdated, tzKey), ago: agoShort(lastUpdated, now) })}
        </span>
      )}
      <LiveClock />
      <LangSelect />
      <TzSelect />
    </div>
  );
}
