"use client";
import type { CryptoState, HlAsset, HlCoinBrief } from "@/lib/feed";
import { useT } from "@/lib/i18n";
import { fmtValuation } from "@/lib/price";
import { fmtDateTime, type TzKey } from "@/lib/timefmt";

import { DOWN, pct } from "./helpers";

// 没有溢价时也照收的默认费率:每小时 0.00125%,即年化 10.95%。只有更高才说明有人付费做多
const DEFAULT_FUNDING_APR = 0.1095;

/** Hyperliquid 衍生品情报:24/7 永续价格 + 加密持仓面 + 跨所错位。 */
export default function DerivativesSection({ hl, tzKey }: { hl: CryptoState; tzKey: TzKey }) {
  const t = useT();
  const c = hl.crypto;
  const fundingCells = (coin?: HlCoinBrief) => (
    <>
      <td className={!coin ? "" : coin.funding_apr > DEFAULT_FUNDING_APR ? "up" : coin.funding_apr < 0 ? "down" : ""}>
        {pct(coin?.funding_apr, 2)}
        {coin?.funding_apr === DEFAULT_FUNDING_APR && <span className="src ml-1">{t("intel.hl.fundingDefault")}</span>}
      </td>
      <td>OI</td><td>{coin ? `$${(coin.oi_usd / 1e9).toFixed(2)}B` : "—"}</td>
    </>
  );
  const about = (a: HlAsset) =>
    a.kind === "private" ? t("intel.hl.private") : a.symbol === "XYZ100" ? t("intel.hl.xyz100") : a.listing ?? a.dex;
  return (
    <div className="section">
      <h2>🧲 {t("intel.hl.title")}
        <span className="src ml-3">
          {t("intel.hl.meta", { time: fmtDateTime(hl.updated_at, tzKey), assets: hl.equity_perps?.n_assets ?? "—", perps: c?.n_perps ?? "—" })}
          {c?.crowding_flag && <span className="badge ml-2 c-red" style={{ borderColor: DOWN }}>{t("intel.hl.crowded")}</span>}
        </span>
      </h2>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 16 }}>
        {/* 24/7 美股/指数/私有公司永续(盘后价格发现) */}
        <div>
          <div className="src fw-600 mb-2">{t("intel.hl.equityTitle")}</div>
          <table>
            <thead><tr><th>{t("intel.hl.asset")}</th><th>{t("intel.hl.mark")}</th><th>24h</th><th>{t("intel.hl.volume")}</th></tr></thead>
            <tbody>
              {[...(hl.equity_perps?.indices ?? []).slice(0, 3),
                ...(hl.equity_perps?.stocks ?? []).slice(0, 4),
                ...(hl.equity_perps?.private ?? []).slice(0, 3)].map((a) => (
                <tr key={a.symbol}>
                  <td className="fw-600">{a.symbol}<span className="src ml-1">{about(a)}</span></td>
                  <td>{a.unit === "usd_bn" ? fmtValuation(a.mark) : a.mark.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                  <td className={a.chg24h == null ? "" : a.chg24h >= 0 ? "up" : "down"}>{pct(a.chg24h, 2)}</td>
                  <td className="src">${(a.vol24h_usd / 1e6).toFixed(a.vol24h_usd < 1e7 ? 1 : 0)}M</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="src mt-2">{t("intel.hl.equityNote")}</p>
        </div>
        {/* 加密持仓面 + 跨所错位 */}
        <div>
          <div className="src fw-600 mb-2">{t("intel.hl.cryptoTitle")}</div>
          <table>
            <tbody>
              <tr><td>{t("intel.hl.funding", { coin: "BTC" })}</td>{fundingCells(c?.btc)}</tr>
              <tr><td>{t("intel.hl.funding", { coin: "ETH" })}</td>{fundingCells(c?.eth)}</tr>
              <tr><td>{t("intel.hl.payLong")}</td><td>{pct(c?.pct_above_default_funding, 0)}</td>
                  <td>{t("intel.hl.payShort")}</td><td>{pct(c?.pct_negative_funding, 0)}</td></tr>
              {/* 没有 oi_change_since 的旧快照把换币也算成了增减仓,不显示 */}
              <tr><td>{t("intel.hl.oiChange")}</td><td colSpan={3}>{c?.oi_change_since == null ? "—" : t("intel.hl.oiSince", {
                pct: pct(c.oi_change_since_last), time: fmtDateTime(c.oi_change_since, tzKey),
              })}</td></tr>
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
          <p className="src mt-2">{t("intel.hl.crowdingRule")}</p>
        </div>
      </div>
    </div>
  );
}
