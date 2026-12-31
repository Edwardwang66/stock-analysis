"use client";
// 关键指标表:均线、动量、波动、量比、KDJ。
import { useT } from "@/lib/i18n";
import { fmtPrice, priceDecimals } from "@/lib/price";

import { fmt } from "./helpers";

export default function IndicatorTable({ ind }: { ind: Record<string, number | null> }) {
  const t = useT();
  const volNote = ind.vol_ratio == null ? "" : ind.vol_ratio >= 1.5 ? ` ${t("symbol.indicators.volHigh")}` : ind.vol_ratio <= 0.6 ? ` ${t("symbol.indicators.volLow")}` : "";
  const kdjNote = ind.kdj_j == null ? "" : ind.kdj_j >= 100 ? ` ${t("terms.overbought")}` : ind.kdj_j <= 0 ? ` ${t("terms.oversold")}` : "";
  return (
    <div className="section">
      <h2>{t("symbol.indicators.title")}</h2>
      <table>
        <tbody>
          <tr><th>MA50</th><td>{fmtPrice(ind.sma50)}</td><th>MA200</th><td>{fmtPrice(ind.sma200)}</td></tr>
          <tr><th>RSI(14)</th><td>{fmt(ind.rsi14, 1)}</td><th>MACD</th><td>{fmt(ind.macd, priceDecimals(ind.sma20 ?? 1) + 1)}</td></tr>
          <tr><th>{t("symbol.indicators.bbUpper")}</th><td>{fmtPrice(ind.bb_upper)}</td><th>{t("symbol.indicators.bbLower")}</th><td>{fmtPrice(ind.bb_lower)}</td></tr>
          <tr><th>{t("symbol.indicators.return1m")}</th><td>{fmt(ind.return_1m_pct)}</td><th>{t("symbol.indicators.return3m")}</th><td>{fmt(ind.return_3m_pct)}</td></tr>
          <tr><th>{t("symbol.indicators.high52w")}</th><td>{fmtPrice(ind.high_52w)}</td><th>{t("symbol.indicators.low52w")}</th><td>{fmtPrice(ind.low_52w)}</td></tr>
          <tr><th>ATR(14)</th><td>{fmtPrice(ind.atr14, ind.sma20)}</td><th>{t("symbol.indicators.volRatio")}</th><td>{ind.vol_ratio == null ? "—" : `${ind.vol_ratio.toFixed(2)}×${volNote}`}</td></tr>
          <tr><th>KDJ·K/D</th><td>{fmt(ind.kdj_k, 1)} / {fmt(ind.kdj_d, 1)}</td><th>KDJ·J</th><td>{ind.kdj_j == null ? "—" : `${ind.kdj_j.toFixed(1)}${kdjNote}`}</td></tr>
        </tbody>
      </table>
    </div>
  );
}
