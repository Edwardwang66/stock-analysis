"use client";
import type { FeedHealth, FeedIndex } from "@/lib/feed";
import { useT, type Key } from "@/lib/i18n";
import { fmtDateTime, type TzKey } from "@/lib/timefmt";

import { DOWN, MUT, UP } from "./helpers";
import Stat from "./Stat";

// health.json 里逐数据面板的键 → 显示名
const SOURCES: [string, Key][] = [
  ["signals_book", "intel.fresh.source.signalsBook"], ["market_state", "intel.fresh.source.marketState"],
  ["screener", "intel.fresh.source.screener"], ["rs_ranks", "intel.fresh.source.rsRanks"],
  ["stock_notes", "intel.fresh.source.stockNotes"], ["intraday", "intel.fresh.source.intraday"],
  ["market_history", "intel.fresh.source.marketHistory"], ["funds_13f", "intel.fresh.source.funds13f"],
  ["crypto_state", "intel.fresh.source.cryptoState"], ["research", "intel.fresh.source.research"],
];

/** 新鲜度横幅:这个 repo 是否拿到了最新市场情况。 */
export default function FreshnessSection({ idx, health, tzKey }: {
  idx: FeedIndex | null; health: FeedHealth | null; tzKey: TzKey;
}) {
  const t = useT();
  const fresh = idx?.freshness;
  // 陈旧判定必须在客户端重算:index.json 里的 stale/report_age_hours 是「重建 index 时」
  // 冻结的值——投递链全挂(恰恰是要检测的故障)时 index 不再重建,冻结值会永远显示「最新 ✓」。
  const idxAgeH = idx?.updated_at ? (Date.now() - new Date(idx.updated_at).getTime()) / 3_600_000 : null;
  const stale = Boolean(fresh?.stale) || (idxAgeH != null && idxAgeH > 36); // 36h 与 feed_lib.STALE_HOURS 同阈
  const hoursAgo = (h: number) => t("time.hoursAgo", { n: h.toFixed(1) });

  return (
    <div className="section" style={{ borderColor: stale ? DOWN : UP }}>
      <h2>① {t("intel.fresh.title")}</h2>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))" }}>
        <Stat label={t("intel.fresh.status")} value={stale ? t("intel.fresh.stale") : t("intel.fresh.ok")} color={stale ? DOWN : UP} />
        <Stat label={t("intel.fresh.dataDate")} value={fresh?.market_data_asof || "—"} />
        <Stat label={t("intel.fresh.dataLag")} value={fresh?.data_age_days != null ? t("intel.fresh.days", { n: fresh.data_age_days.toFixed(1) }) : "—"} />
        <Stat label={t("intel.fresh.lastReport")} value={idxAgeH != null ? hoursAgo(idxAgeH) : (fresh?.report_age_hours != null ? hoursAgo(fresh.report_age_hours) : "—")} />
        <Stat label={t("intel.fresh.indexUpdated")} value={idx ? fmtDateTime(idx.updated_at, tzKey) : "—"} />
        {health && <Stat label={t("intel.fresh.audit")} value={health.ok ? t("intel.fresh.auditOk", { n: health.warn }) : t("intel.fresh.auditBad", { n: health.critical })} color={health.ok ? UP : DOWN} />}
      </div>
      {/* 逐数据面板新鲜度(audit_feed.py 实测,非报告自报) */}
      {health?.sources && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
          {SOURCES.map(([k, label]) => {
            const s = health.sources[k];
            const bad = !s?.exists || (s.age_days != null && s.age_days > 3 && k !== "funds_13f");
            return (
              <span key={k} className="badge" title={s?.asof ?? t("intel.fresh.missing")}
                style={{ borderColor: bad ? DOWN : "var(--border)", color: bad ? DOWN : MUT }}>
                {t(label)} {!s?.exists ? t("intel.fresh.missing") : s.age_days != null ? `${s.age_days.toFixed(1)}d` : "✓"}
              </span>
            );
          })}
        </div>
      )}
      {health && !health.ok && (
        <div className="err" style={{ marginTop: 10 }}>
          {health.issues.filter((i) => i.level === "critical").map((i, j) => <div key={j}>[{i.code}] {i.message}</div>)}
        </div>
      )}
    </div>
  );
}
