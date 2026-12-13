"use client";
import type { FeedIndex } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { kindLabel, MUT, UP } from "./helpers";
import Stat from "./Stat";

/** 信息量统计:什么时候获得了多少信息。 */
export default function VolumeSection({ idx }: { idx: FeedIndex | null }) {
  const t = useT();
  const tl = Object.entries(idx?.timeline || {}).slice(-21);
  const tlMax = Math.max(1, ...tl.map(([, n]) => n));
  const total = idx
    ? (idx.stats.archived_reports
      ? t("intel.volume.totalArchived", { total: idx.stats.total_reports, archived: idx.stats.archived_reports })
      : String(idx.stats.total_reports))
    : "—";

  return (
    <div className="section">
      <h2>② {t("intel.volume.title")}</h2>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" }}>
        <Stat label={t("intel.volume.total")} value={total} />
        <Stat label={t("intel.volume.last24h")} value={String(idx?.stats.last_24h ?? "—")} color={UP} />
        <Stat label={t("intel.volume.last7d")} value={String(idx?.stats.last_7d ?? "—")} />
        <Stat label={t("intel.volume.producers")} value={String(Object.keys(idx?.stats.by_producer || {}).length || "—")} />
      </div>
      <p className="src" style={{ marginTop: 10 }}>{t("intel.volume.breakdown", {
        kinds: Object.entries(idx?.stats.by_kind || {}).map(([k, v]) => `${kindLabel(t, k)} ${v}`).join(" · ") || "—",
        producers: Object.entries(idx?.stats.by_producer || {}).map(([k, v]) => `${k}(${v})`).join(" · ") || "—",
      })}</p>
      {/* 每日投递时间线 */}
      <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 80, marginTop: 12 }}>
        {tl.length === 0 && <span className="src">{t("intel.volume.timelineEmpty")}</span>}
        {tl.map(([day, n]) => (
          <div key={day} title={t("intel.volume.dayCount", { day, n })} style={{ flex: 1, textAlign: "center" }}>
            <div style={{ background: "var(--accent)", height: `${(n / tlMax) * 64}px`, borderRadius: 3, minHeight: 3 }} />
            <div style={{ fontSize: 9, color: MUT, marginTop: 3, transform: "rotate(-45deg)", whiteSpace: "nowrap" }}>{day.slice(5)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
