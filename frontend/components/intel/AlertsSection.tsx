"use client";
import type { Alert } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { levelLabel, LVL } from "./helpers";

/** 最新报告里的风险告警。 */
export default function AlertsSection({ alerts }: { alerts: Alert[] }) {
  const t = useT();
  return (
    <div className="section">
      <h2>⑧ {t("intel.alerts.title")}</h2>
      <div className="signal-list">
        {alerts.map((a, i) => (
          <div className="signal" key={i}>
            <span><span className="badge" style={{ borderColor: LVL[a.level], color: LVL[a.level], marginRight: 8 }}>{levelLabel(t, a.level)}</span>{a.message}</span>
            {a.tickers && a.tickers.length > 0 && <span className="src">{a.tickers.join(", ")}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
