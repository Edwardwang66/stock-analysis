"use client";
import type { CryptoState, HlCoinBrief } from "@/lib/feed";
import { useT } from "@/lib/i18n";
import { fmtDateTime, type TzKey } from "@/lib/timefmt";

import { DOWN, UP } from "./helpers";

/** Hyperliquid 衍生品情报:24/7 美股代理 + 加密持仓面 + 跨所错位。 */
export default function DerivativesSection({ hl, tzKey }: { hl: CryptoState; tzKey: TzKey }) {
  const t = useT();
  const fundingCells = (coin?: HlCoinBrief) => (
    <>
      <td style={{ color: (coin?.funding_apr ?? 0) >= 0 ? UP : DOWN }}>{coin ? `${(coin.funding_apr * 100).toFixed(1)}%` : "—"}</td>
      <td>OI</td><td>{coin ? `$${(coin.oi_usd / 1e9).toFixed(2)}B` : "—"}</td>
    </>
  );
  return (
    <div className="section">
      <h2>🧲 {t("intel.hl.title")}
        <span className="src" style={{ marginLeft: 10 }}>
          {t("intel.hl.meta", { time: fmtDateTime(hl.updated_at, tzKey), assets: hl.equity_perps?.n_assets ?? "—", perps: hl.crypto?.n_perps ?? "—" })}
          {hl.crypto?.crowding_flag && <span className="badge" style={{ marginLeft: 8, borderColor: DOWN, color: DOWN }}>{t("intel.hl.crowded")}</span>}
        </span>
      </h2>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 16 }}>
        {/* 24/7 美股/指数/私有公司永续(盘后价格发现) */}
        <div>
          <div className="src" style={{ fontWeight: 600, marginBottom: 6 }}>{t("intel.hl.equityTitle")}</div>
          <table>
            <thead><tr><th>{t("intel.hl.asset")}</th><th>{t("intel.hl.mark")}</th><th>24h</th><th>{t("intel.hl.volume")}</th></tr></thead>
            <tbody>
              {[...(hl.equity_perps?.indices ?? []).slice(0, 3),
                ...(hl.equity_perps?.stocks ?? []).slice(0, 4),
                ...(hl.equity_perps?.private ?? []).slice(0, 3)].map((a) => (
                <tr key={a.symbol}>
                  <td style={{ fontWeight: 600 }}>{a.symbol}<span className="src" style={{ marginLeft: 4 }}>{a.kind === "private" ? t("intel.hl.private") : a.dex}</span></td>
                  <td>{a.mark.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                  <td style={{ color: (a.chg24h ?? 0) >= 0 ? UP : DOWN }}>{a.chg24h == null ? "—" : `${(a.chg24h * 100).toFixed(2)}%`}</td>
                  <td className="src">${((a.vol24h_usd || 0) / 1e6).toFixed(0)}M</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* 加密持仓面 + 跨所错位 */}
        <div>
          <div className="src" style={{ fontWeight: 600, marginBottom: 6 }}>{t("intel.hl.cryptoTitle")}</div>
          <table>
            <tbody>
              <tr><td>{t("intel.hl.funding", { coin: "BTC" })}</td>{fundingCells(hl.crypto?.btc)}</tr>
              <tr><td>{t("intel.hl.funding", { coin: "ETH" })}</td>{fundingCells(hl.crypto?.eth)}</tr>
              <tr><td>{t("intel.hl.positiveFunding")}</td><td>{hl.crypto ? (hl.crypto.pct_positive_funding * 100).toFixed(0) + "%" : "—"}</td>
                  <td>{t("intel.hl.oiChange")}</td><td>{hl.crypto?.oi_change_since_last == null ? "—" : `${(hl.crypto.oi_change_since_last * 100).toFixed(1)}%`}</td></tr>
              <tr><td>{t("intel.hl.dislocation")}</td><td colSpan={3}>{hl.venues ? t("intel.hl.dislocationCount", {
                n: hl.venues.n_dislocated, total: hl.venues.n_compared, apr: (hl.venues.threshold_apr * 100).toFixed(0),
              }) : "—"}</td></tr>
              {(hl.venues?.top ?? []).slice(0, 2).map((v) => (
                <tr key={v.coin}><td className="src">↳ {v.coin}</td><td colSpan={3} className="src">{t("intel.hl.venueRow", {
                  hl: (v.hl_apr * 100).toFixed(1), binance: (v.binance_apr * 100).toFixed(1), spread: (v.spread_apr * 100).toFixed(1),
                })}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="src" style={{ marginTop: 8 }}>{hl.equity_perps?.note}</p>
    </div>
  );
}
