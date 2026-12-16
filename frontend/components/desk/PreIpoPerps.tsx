"use client";
// 🔮 Pre-IPO 永续:链上合约对私有公司的 24/7 定价,附近 30 个点的走势线。
import type { HlAsset } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { DOWN, UP, fmt } from "./helpers";
import type { PreipoMarks } from "./useDeskFeeds";

function Spark({ vals }: { vals: number[] }) {
  if (vals.length < 4) return null;
  const w = 40, h2 = 12, mn = Math.min(...vals), mx = Math.max(...vals);
  const ptsStr = vals.map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(h2 - ((v - mn) / (mx - mn || 1)) * h2).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h2} style={{ marginLeft: 5, opacity: 0.85, verticalAlign: "middle" }} aria-hidden>
      <polyline points={ptsStr} fill="none" stroke={vals[vals.length - 1] >= vals[0] ? UP : DOWN} strokeWidth="1.3" />
    </svg>
  );
}

export default function PreIpoPerps({ items, pipo }: { items: HlAsset[]; pipo: PreipoMarks[] }) {
  const t = useT();
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0 2px", alignItems: "center" }}>
      <span className="src" style={{ fontWeight: 600 }}>🔮 {t("desk.preipo.label")}</span>
      {items.map((x) => (
        <span key={x.symbol} className="badge"
          title={t("desk.preipo.badgeTitle", {
            vol: ((x.vol24h_usd ?? 0) / 1e6).toFixed(1),
            apr: x.funding_apr != null ? (x.funding_apr * 100).toFixed(0) + "%" : "—",
          })}
          style={{ fontSize: 12, padding: "5px 10px", color: (x.chg24h ?? 0) >= 0 ? UP : DOWN }}>
          {x.symbol === "SPACEX" ? "SpaceX" : x.symbol === "ANTHROPIC" ? "Anthropic" : x.symbol === "OPENAI" ? "OpenAI" : x.symbol}
          {" "}${fmt(x.mark)} {x.chg24h != null ? `${x.chg24h >= 0 ? "+" : ""}${(x.chg24h * 100).toFixed(1)}%` : ""}
          <Spark vals={pipo.map((pt) => pt.marks?.[x.symbol]).filter((v): v is number => v != null).slice(-30)} />
          {x.funding_apr != null && x.funding_apr > 0.3 && <span style={{ color: "var(--warn)" }}> 🔥{(x.funding_apr * 100).toFixed(0)}%</span>}
        </span>
      ))}
      <span className="src">{t("desk.preipo.note")}</span>
    </div>
  );
}
