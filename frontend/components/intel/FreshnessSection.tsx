"use client";
import { useEffect, useState } from "react";

import { getIntradayLive, type FeedHealth, type FeedIndex, type SourceFreshness } from "@/lib/feed";
import { useT, type Key } from "@/lib/i18n";
import { fmtDateTime, type TzKey } from "@/lib/timefmt";

import { currentSources, DOWN, MUT, UP, WARN } from "./helpers";
import Stat from "./Stat";

// health.json 里逐数据面板的键 → 显示名
const SOURCES: [string, Key][] = [
  ["market_state", "intel.fresh.source.marketState"],
  ["screener", "intel.fresh.source.screener"], ["rs_ranks", "intel.fresh.source.rsRanks"],
  ["stock_notes", "intel.fresh.source.stockNotes"], ["intraday", "intel.fresh.source.intraday"],
  ["market_history", "intel.fresh.source.marketHistory"], ["funds_13f", "intel.fresh.source.funds13f"],
  ["crypto_state", "intel.fresh.source.cryptoState"], ["research", "intel.fresh.source.research"],
];
// 颜色只看审计的结论(health.json 的 level),这里不另设阈值
const LEVEL_COLOR: Record<string, string> = { warn: WARN, critical: DOWN };

/** 新鲜度横幅:这个 repo 是否拿到了最新市场情况。 */
export default function FreshnessSection({ idx, health, tzKey }: {
  idx: FeedIndex | null; health: FeedHealth | null; tzKey: TzKey;
}) {
  const t = useT();
  const fresh = idx?.freshness;
  const sources = health?.sources ? currentSources(health, idx) : null;
  // 陈旧判定必须在客户端重算:index.json 里的 stale/report_age_hours 是「重建 index 时」
  // 冻结的值——投递链全挂(恰恰是要检测的故障)时 index 不再重建,冻结值会永远显示「最新 ✓」。
  const idxAgeH = idx?.updated_at ? (Date.now() - new Date(idx.updated_at).getTime()) / 3_600_000 : null;
  const stale = Boolean(fresh?.stale) || (idxAgeH != null && idxAgeH > 36); // 36h 与 feed_lib.STALE_HOURS 同阈
  const hoursAgo = (h: number) => t("time.hoursAgo", { n: h.toFixed(1) });
  // 每个交易日更新的写落后几个交易日,其余写天数
  const lag = (s?: SourceFreshness) => {
    if (!s?.exists) return t("intel.fresh.missing");
    if (s.sessions_behind != null) return s.sessions_behind ? t("intel.fresh.behind", { n: s.sessions_behind }) : t("intel.fresh.current");
    return s.age_days != null ? t("intel.fresh.days", { n: s.age_days.toFixed(1) }) : "—";
  };
  // health.json 里的「盘中快照」是 data 分支每天一份的副本;盘中流写在 live 分支,单独取它的时间,随看板一起刷新
  const [liveAt, setLiveAt] = useState<string>();
  useEffect(() => { if (idx) getIntradayLive().then((d) => setLiveAt(d?.at)); }, [idx]);

  return (
    <div className="section" style={{ borderColor: stale ? DOWN : UP }}>
      <h2>① {t("intel.fresh.title")}</h2>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))" }}>
        <Stat label={t("intel.fresh.status")} value={stale ? t("intel.fresh.stale") : t("intel.fresh.ok")} color={stale ? DOWN : UP} />
        <Stat label={t("intel.fresh.dataDate")} value={fresh?.market_data_asof || "—"} />
        <Stat label={t("intel.fresh.dataLag")} value={fresh?.sources ? lag(fresh.sources.market_state) : "—"} />
        <Stat label={t("intel.fresh.lastReport")} value={idxAgeH != null ? hoursAgo(idxAgeH) : (fresh?.report_age_hours != null ? hoursAgo(fresh.report_age_hours) : "—")} />
        <Stat label={t("intel.fresh.indexUpdated")} value={idx ? fmtDateTime(idx.updated_at, tzKey) : "—"} />
        {health && <Stat label={t("intel.fresh.audit")} value={health.ok ? t("intel.fresh.auditOk", { n: health.warn }) : t("intel.fresh.auditBad", { n: health.critical })} color={health.ok ? UP : DOWN} />}
      </div>
      {/* 逐数据面板新鲜度(审计实测,非报告自报) */}
      {sources && (
        <div className="row wrap gap-2 mt-3">
          {SOURCES.map(([k, label]) => {
            const s = sources[k];
            const color = LEVEL_COLOR[s?.level ?? ""];
            return (
              <span key={k} className="badge" title={s?.asof ?? t("intel.fresh.missing")}
                style={{ borderColor: color ?? "var(--border)", color: color ?? MUT }}>
                {t(label)} {lag(s)}
              </span>
            );
          })}
          <span className="badge muted">{t("intel.fresh.liveFeed")} {fmtDateTime(liveAt, tzKey)}</span>
        </div>
      )}
      {health && !health.ok && (
        <div className="err mt-3">
          {health.issues.filter((i) => i.level === "critical").map((i, j) => <div key={j}>[{i.code}] {i.message}</div>)}
        </div>
      )}
    </div>
  );
}
