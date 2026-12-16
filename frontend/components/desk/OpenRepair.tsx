"use client";
// 🌗 夜盘→开盘修复表(美股开盘后显示;Cycle8 结论的每日活体验证)。
import Link from "next/link";

import type { OvernightDoc } from "@/lib/feed";
import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";

import { perpLocal, type Quotes } from "./helpers";

export default function OpenRepair({ ovn, quotes }: { ovn: OvernightDoc; quotes: Quotes }) {
  const t = useT();
  const lang = useLang();
  const rows2 = (ovn.perp_movers ?? [])
    .filter((x) => x.kind === "stock" && Math.abs(x.chg24h) >= 4)
    .map((x) => {
      const local = perpLocal(x.symbol);
      const q = quotes[local];
      const open_ = q?.changePct ?? null;
      const repair = open_ != null && x.chg24h !== 0 ? Math.max(0, Math.min(2, 1 - open_ / x.chg24h)) : null;
      return { sym: x.symbol, local, nightPct: x.chg24h, openPct: open_, repair };
    })
    .filter((r) => r.openPct != null);
  if (!rows2.length) return null;
  return (
    <div className="section" style={{ marginTop: 4 }}>
      <h2>🌗 {t("desk.repair.title")}
        <span className="src" style={{ marginLeft: 10 }}>
          {t("desk.repair.sub")}
        </span>
      </h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {rows2.map((r) => (
          <Link key={r.sym} href={`/symbol/?s=${encodeURIComponent(r.local)}`} className="badge"
            style={{ fontSize: 12, padding: "5px 10px" }}>
            {nameOf(r.local, lang)}
            <span className="down"> {t("desk.repair.night", { pct: r.nightPct.toFixed(1) })}</span>
            <span className={r.openPct! >= 0 ? "up" : "down"}> → {t("desk.repair.open", { pct: `${r.openPct! >= 0 ? "+" : ""}${r.openPct!.toFixed(1)}` })}</span>
            {r.repair != null && r.nightPct < 0 && (
              <span style={{ marginLeft: 4, color: r.repair >= 0.7 ? "var(--up)" : r.repair >= 0.3 ? "var(--warn)" : "var(--down)" }}>
                {t("desk.repair.repaired", { pct: (r.repair * 100).toFixed(0) })}
              </span>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
