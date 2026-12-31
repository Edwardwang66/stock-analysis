"use client";
// 🔮 未上市公司永续:链上合约对私有公司的 24/7 定价,附近 30 个点的走势线。
import type { HlAsset } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { DOWN, UP } from "./helpers";
import type { PreipoMarks } from "./useDeskFeeds";

// 标记价是以十亿美元计的隐含估值,不是每股价格
const valuation = (bn: number) => (bn >= 1000 ? `$${(bn / 1000).toFixed(3)}T` : `$${bn.toFixed(1)}B`);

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
    <div className="row gap-2 wrap items-center" style={{ margin: "10px 0 2px" }}>
      <span className="src fw-600">🔮 {t("desk.preipo.label")}</span>
      {items.map((x) => (
        <span key={x.symbol} className="badge"
          title={t("desk.preipo.badgeTitle", {
            vol: ((x.vol24h_usd ?? 0) / 1e6).toFixed(1),
            apr: x.funding_apr != null ? (x.funding_apr * 100).toFixed(0) + "%" : "—",
          })}
          style={{ fontSize: 12, padding: "5px 10px", color: (x.chg24h ?? 0) >= 0 ? UP : DOWN }}>
          {x.symbol === "SPACEX" ? "SpaceX" : x.symbol === "ANTHROPIC" ? "Anthropic" : x.symbol === "OPENAI" ? "OpenAI" : x.symbol}
          {" "}{valuation(x.mark)} {x.chg24h != null ? `${t("desk.night.h24")} ${x.chg24h >= 0 ? "+" : ""}${(x.chg24h * 100).toFixed(1)}%` : ""}
          <Spark vals={pipo.map((pt) => pt.marks?.[x.symbol]).filter((v): v is number => v != null).slice(-30)} />
          {x.funding_apr != null && x.funding_apr > 0.3 && <span className="c-warn"> 🔥{(x.funding_apr * 100).toFixed(0)}%</span>}
        </span>
      ))}
      <span className="src">{t("desk.preipo.note")}</span>
    </div>
  );
}
