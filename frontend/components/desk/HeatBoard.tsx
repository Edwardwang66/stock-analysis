"use client";
// 事件热度榜(live 分支近 7 天累计;没有数据时隐藏)。
import Link from "next/link";

import type { EventHeatDoc } from "@/lib/feed";
import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";

import { DOWN, UP } from "./helpers";

export default function HeatBoard({ heat }: { heat: EventHeatDoc }) {
  const t = useT();
  const lang = useLang();
  return (
    <div className="section" style={{ marginTop: 4 }}>
      <h2>🔥 {t("desk.heat.title")}
        <span className="src" style={{ marginLeft: 10 }}>
          {t("desk.heat.sub", { n: heat.window_days ?? 7 })}
        </span>
      </h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {(heat.items ?? []).slice(0, 20).map((h) => (
          <Link key={h.symbol} href={`/symbol/?s=${encodeURIComponent(h.symbol)}`} className="badge"
            title={t("desk.heat.badgeTitle", { moves: h.moves, highs: h.highs, lows: h.lows })}
            style={{ fontSize: 12, padding: "5px 10px",
                     color: h.lows > h.highs ? DOWN : h.highs > h.lows ? UP : "var(--text)" }}>
            {nameOf(h.symbol, lang)} ×{h.total}
            {h.highs > 0 && <span style={{ color: UP }}> ↑{h.highs}</span>}
            {h.lows > 0 && <span style={{ color: DOWN }}> ↓{h.lows}</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}
