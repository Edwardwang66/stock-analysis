"use client";
// 轮动象限(RRG 近似,RS×63日动量)。数据是池内美股(rs-ranks 覆盖),不足 8 只时不显示。
import { useMemo } from "react";

import RrgChart, { type RrgItem } from "@/components/RrgChart";
import type { RsTable } from "@/lib/feed";
import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";

import type { Row } from "./helpers";

export default function RotationQuadrant({ rows, rs }: { rows: Row[]; rs: RsTable | null }) {
  const t = useT();
  const lang = useLang();
  const rrgItems = useMemo<RrgItem[]>(() => {
    if (!rs?.ranks) return [];
    const out: RrgItem[] = [];
    for (const r of rows) {
      if (!r.symbol.startsWith("US:")) continue;
      const v = rs.ranks[r.symbol.slice(3)];
      if (!v || v.rs == null || v.r63 == null) continue;
      const color = r.tags.includes("watch") ? "var(--warn)" : r.tags.includes("salp") ? "var(--cyan)" : (r.score ?? 0) >= 80 ? "var(--up)" : "var(--muted)";
      out.push({ symbol: r.symbol, name: nameOf(r.symbol, lang), rs: v.rs, r63: v.r63, r126: v.r126 ?? null, color });
    }
    return out;
  }, [rows, rs, lang]);
  if (rrgItems.length < 8) return null;
  return (
    <div className="section" style={{ marginTop: 4 }}>
      <details>
        <summary style={{ cursor: "pointer" }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>📡 {t("desk.rotation.title")}</span>
          <span className="src" style={{ marginLeft: 10 }}>
            {t("desk.rotation.sub", { n: rrgItems.length })}
          </span>
        </summary>
        <RrgChart items={rrgItems} />
      </details>
    </div>
  );
}
