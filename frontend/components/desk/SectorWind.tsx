"use client";
// 行业风向(池内各行业平均涨跌 · ≥3 只才计)。
import { useLang, useT } from "@/lib/i18n";
import { sectorLabel } from "@/lib/names";

import { DOWN, OTHER_SECTOR, UP, type Quotes, type Row } from "./helpers";

interface SectorAvg { sec: string; avg: number; n: number }

export default function SectorWind({ rows, quotes }: { rows: Row[]; quotes: Quotes }) {
  const t = useT();
  const lang = useLang();
  const agg = new Map<string, { sum: number; n: number }>();
  for (const r of rows) {
    const pc = quotes[r.symbol]?.changePct;
    if (pc == null || r.sector === OTHER_SECTOR) continue;
    const g = agg.get(r.sector) ?? { sum: 0, n: 0 };
    g.sum += pc; g.n++;
    agg.set(r.sector, g);
  }
  const arr: SectorAvg[] = Array.from(agg.entries())
    .filter(([, g]) => g.n >= 3)
    .map(([sec, g]) => ({ sec, avg: g.sum / g.n, n: g.n }))
    .sort((a, b) => b.avg - a.avg);
  if (arr.length < 4) return null;
  const mx = Math.max(...arr.map((x) => Math.abs(x.avg)), 0.5);
  const item = (x: SectorAvg) => (
    <span key={x.sec} title={t("desk.sectorWind.avgOf", { n: x.n })} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      {sectorLabel(x.sec, lang)}
      <span style={{ display: "inline-block", width: Math.max(6, Math.abs(x.avg) / mx * 36), height: 6,
        background: x.avg >= 0 ? UP : DOWN, borderRadius: 3 }} />
      <span className={x.avg >= 0 ? "up" : "down"}>{x.avg >= 0 ? "+" : ""}{x.avg.toFixed(1)}%</span>
    </span>
  );
  return (
    <div className="src" style={{ display: "flex", gap: 12, flexWrap: "wrap", margin: "0 2px 8px", fontSize: 11, alignItems: "center" }}>
      <span>{t("desk.sectorWind.label")}</span>
      {arr.slice(0, 5).map(item)}
      {arr.length > 5 && <span>…</span>}
      {arr.slice(-2).filter((x) => !arr.slice(0, 5).includes(x)).map(item)}
    </div>
  );
}
