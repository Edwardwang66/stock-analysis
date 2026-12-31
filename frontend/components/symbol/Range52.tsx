"use client";
// 52 周区间位置条:当前价在一年高低点(盘中价)之间的位置。上市未满一年的从上市那天算起。
import { useT } from "@/lib/i18n";
import { fmtPrice } from "@/lib/price";

export default function Range52({ high, low, price, newlyListed }: { high: number; low: number; price: number; newlyListed: boolean }) {
  const t = useT();
  return (
    <div className="section">
      <h2>{t("symbol.range52.title")}
        <span className="badge ml-3 text-sm">
          {t("symbol.range52.fromHigh", { pct: (((price / high) - 1) * 100).toFixed(1) })}
          {price / high >= 0.95 ? ` · ${t("symbol.range52.nearHigh")}` : ""}
        </span>
        {newlyListed && <span className="badge muted ml-2 text-sm">{t("symbol.range52.newlyListed")}</span>}
      </h2>
      <div className="range52">
        <div className="range52-fill" style={{
          width: `${Math.max(0, Math.min(100, ((price - low) / (high - low)) * 100))}%`,
        }} />
      </div>
      <div className="range52-labels">
        <span>{t("symbol.range52.low", { price: fmtPrice(low) })}</span>
        <span className="muted">{t("symbol.range52.current", { price: fmtPrice(price) })}</span>
        <span>{t("symbol.range52.high", { price: fmtPrice(high) })}</span>
      </div>
    </div>
  );
}
