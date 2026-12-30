"use client";
import type { MarketState } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { DOWN, num, pct, REGIME } from "./helpers";
import { LoadingState } from "@/components/ui/State";

/** 最新市场状态:regime、拥挤告警和几项市场宽度指标。 */
export default function MarketStateSection({ mkt }: { mkt: MarketState | null }) {
  const t = useT();
  const regime = REGIME[mkt?.regime || "unknown"] ?? REGIME.unknown;
  return (
    <div className="section" style={{ flex: "1 1 300px" }}>
      <h2>③ {t("intel.market.title")}</h2>
      {mkt ? (
        <>
          <div className="mb-3">
            <span className="badge" style={{ borderColor: regime.c, color: regime.c }}>
              {t(regime.label)}
            </span>
            {mkt.crowding_alert && <span className="badge ml-2 c-red" style={{ borderColor: DOWN }}>{t("intel.market.crowdingAlert")}</span>}
          </div>
          <table>
            <tbody>
              <tr><td>{t("intel.market.spyAbove200")}</td><td>{mkt.spy_above_200dma == null ? "—" : (mkt.spy_above_200dma ? t("intel.market.yes") : t("intel.market.no"))}</td></tr>
              <tr><td>{t("intel.market.spyVol")}</td><td>{pct(mkt.spy_vol_20d_annual)}</td></tr>
              <tr><td>{t("intel.market.breadth")}</td><td>{pct(mkt.breadth_pct_above_50dma)}</td></tr>
              <tr><td>{t("intel.market.crowding")}</td><td style={{ color: (mkt.crowding_proxy || 0) > 0.55 ? DOWN : "inherit" }}>{num(mkt.crowding_proxy)}</td></tr>
              <tr><td>{t("intel.market.dispersion")}</td><td>{num(mkt.residual_dispersion, 4)}</td></tr>
            </tbody>
          </table>
        </>
      ) : <LoadingState rows={3} />}
    </div>
  );
}
