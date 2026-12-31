"use client";
import { useMemo } from "react";
import type { Bar } from "@/lib/datasource";
import { computeChips } from "@/lib/chips";
import { useLang, useT } from "@/lib/i18n";
import { fmtPrice, priceDecimals } from "@/lib/price";

const UP = "var(--up)", DOWN = "var(--down)";

// 横向筹码柱:价格在纵轴,获利盘绿、套牢盘红(对标富途筹码分布)
export default function Chips({ bars, price }: { bars: Bar[]; price: number | null }) {
  const lang = useLang();
  const t = useT();
  const chips = useMemo(() => (price ? computeChips(bars, price) : null), [bars, price, lang]);
  if (!chips || price == null) return null;

  const maxV = Math.max(...chips.levels.map((l) => l.volume)) || 1;
  const rows = [...chips.levels].reverse(); // 高价在上
  const label = (p: number) => p.toFixed(priceDecimals(price));
  // 价格列按最长的标签留宽(末尾留给 ◄),低价币有十来位
  const labelWidth = `max(56px, ${label(rows[0].price).length + 2}ch)`;

  return (
    <div className="section">
      <h2>{t("widgets.chips.title")}</h2>
      <table className="mb-3">
        <tbody>
          <tr>
            <th>{t("widgets.chips.profitRatio")}</th>
            <td style={{ color: chips.profitRatio >= 0.5 ? UP : DOWN, fontWeight: 600 }}>{(chips.profitRatio * 100).toFixed(2)}%</td>
            <th>{t("widgets.chips.avgCost")}</th>
            <td>{fmtPrice(chips.avgCost)}</td>
          </tr>
          <tr>
            <th>{t("widgets.chips.support")}</th>
            <td style={{ color: UP }}>{fmtPrice(chips.support)}</td>
            <th>{t("widgets.chips.resistance")}</th>
            <td style={{ color: DOWN }}>{fmtPrice(chips.resistance)}</td>
          </tr>
          <tr>
            <th>{t("widgets.chips.range90")}</th>
            <td colSpan={3}>{fmtPrice(chips.conc90.low)} ~ {fmtPrice(chips.conc90.high)}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ display: "grid", gap: 1 }}>
        {rows.map((l, i) => {
          const here = Math.abs(l.price - price) <= (chips.levels[1].price - chips.levels[0].price) / 2;
          return (
            <div key={i} className="row items-center gap-2 text-xs" style={{ height: 9 }}>
              <span style={{ width: labelWidth, flex: "none", textAlign: "right", color: here ? "var(--text)" : "var(--muted)" }}>
                {label(l.price)}{here ? " ◄" : ""}
              </span>
              <div className="grow">
                <div style={{ height: 7, width: `${(l.volume / maxV) * 100}%`, background: l.profit ? UP : DOWN, opacity: 0.85, borderRadius: 2 }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="row gap-4 text-xs muted mt-2">
        <span><span style={{ color: UP }}>■</span> {t("widgets.chips.legendProfit")}</span>
        <span><span style={{ color: DOWN }}>■</span> {t("widgets.chips.legendLoss")}</span>
        <span>◄ {t("widgets.chips.current", { price: fmtPrice(price) })}</span>
      </div>
      <p className="src mt-2">{chips.note} {t("widgets.chips.note")}</p>
    </div>
  );
}
