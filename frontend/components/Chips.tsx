"use client";
import { useMemo } from "react";
import type { Bar } from "@/lib/datasource";
import { computeChips } from "@/lib/chips";
import { useLang, useT } from "@/lib/i18n";

const UP = "var(--up)", DOWN = "var(--down)";

function fmt(n: number | null, d = 2) {
  return n == null ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: d });
}

// 横向筹码柱:价格在纵轴,获利盘绿、套牢盘红(对标富途筹码分布)
export default function Chips({ bars, price }: { bars: Bar[]; price: number | null }) {
  const lang = useLang();
  const t = useT();
  const chips = useMemo(() => (price ? computeChips(bars, price) : null), [bars, price, lang]);
  if (!chips || price == null) return null;

  const maxV = Math.max(...chips.levels.map((l) => l.volume)) || 1;
  const rows = [...chips.levels].reverse(); // 高价在上

  return (
    <div className="section">
      <h2>{t("widgets.chips.title")}</h2>
      <table style={{ marginBottom: 12 }}>
        <tbody>
          <tr>
            <th>{t("widgets.chips.profitRatio")}</th>
            <td style={{ color: chips.profitRatio >= 0.5 ? UP : DOWN, fontWeight: 600 }}>{(chips.profitRatio * 100).toFixed(2)}%</td>
            <th>{t("widgets.chips.avgCost")}</th>
            <td>{fmt(chips.avgCost)}</td>
          </tr>
          <tr>
            <th>{t("widgets.chips.support")}</th>
            <td style={{ color: UP }}>{fmt(chips.support)}</td>
            <th>{t("widgets.chips.resistance")}</th>
            <td style={{ color: DOWN }}>{fmt(chips.resistance)}</td>
          </tr>
          <tr>
            <th>{t("widgets.chips.range90")}</th>
            <td colSpan={3}>{fmt(chips.conc90.low)} ~ {fmt(chips.conc90.high)}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ display: "grid", gap: 1 }}>
        {rows.map((l, i) => {
          const here = Math.abs(l.price - price) <= (chips.levels[1].price - chips.levels[0].price) / 2;
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, height: 9 }}>
              <span style={{ width: 56, textAlign: "right", color: here ? "var(--text)" : "var(--muted)" }}>
                {l.price.toFixed(2)}{here ? " ◄" : ""}
              </span>
              <div style={{ flex: 1 }}>
                <div style={{ height: 7, width: `${(l.volume / maxV) * 100}%`, background: l.profit ? UP : DOWN, opacity: 0.85, borderRadius: 2 }} />
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 16, fontSize: 11, color: "var(--muted)", marginTop: 8 }}>
        <span><span style={{ color: UP }}>■</span> {t("widgets.chips.legendProfit")}</span>
        <span><span style={{ color: DOWN }}>■</span> {t("widgets.chips.legendLoss")}</span>
        <span>◄ {t("widgets.chips.current", { price: fmt(price) })}</span>
      </div>
      <p className="src" style={{ marginTop: 8 }}>{chips.note} {t("widgets.chips.note")}</p>
    </div>
  );
}
