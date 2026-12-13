"use client";
// 52 周区间位置条:当前价在一年高低点之间的位置。
import { useT } from "@/lib/i18n";

import { fmt } from "./helpers";

export default function Range52({ high, low, price }: { high: number; low: number; price: number }) {
  const t = useT();
  return (
    <div className="section">
      <h2>{t("symbol.range52.title")}
        <span className="badge" style={{ marginLeft: 10, fontSize: 12 }}>
          {t("symbol.range52.fromHigh", { pct: (((price / high) - 1) * 100).toFixed(1) })}
          {price / high >= 0.95 ? ` · ${t("symbol.range52.nearHigh")}` : ""}
        </span>
      </h2>
      <div className="range52">
        <div className="range52-fill" style={{
          width: `${Math.max(0, Math.min(100, ((price - low) / (high - low)) * 100))}%`,
        }} />
      </div>
      <div className="range52-labels">
        <span>{t("symbol.range52.low", { price: fmt(low) })}</span>
        <span className="muted">{t("symbol.range52.current", { price: fmt(price) })}</span>
        <span>{t("symbol.range52.high", { price: fmt(high) })}</span>
      </div>
    </div>
  );
}
