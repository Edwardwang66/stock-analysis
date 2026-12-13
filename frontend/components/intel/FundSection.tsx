"use client";
import Link from "next/link";

import type { FundHoldings } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { DOWN } from "./helpers";

/** 跟踪基金 13F 持仓。 */
export default function FundSection({ fund }: { fund: FundHoldings }) {
  const t = useT();
  return (
    <div className="section">
      <h2>🦅 {t("intel.fund.title", { fund: fund.fund })}
        <span className="src" style={{ marginLeft: 10 }}>
          {t("intel.fund.meta", {
            asof: fund.asof, filed: fund.filed, value: `$${((fund.summary?.total_value ?? 0) / 1e9).toFixed(2)}B`, n: fund.positions.length,
          })}
        </span>
      </h2>
      <div style={{ overflowX: "auto" }}>
        <table>
          <thead><tr><th>#</th><th>{t("intel.fund.holding")}</th><th>{t("intel.fund.type")}</th><th>{t("intel.fund.value")}</th><th>{t("intel.fund.weight")}</th><th>{t("intel.fund.theme")}</th></tr></thead>
          <tbody>
            {fund.positions.slice(0, 15).map((p, i) => {
              const tot = fund.summary?.total_value || 1;
              const isPut = p.type.includes("Put");
              return (
                <tr key={p.ticker + i}>
                  <td className="muted">{i + 1}</td>
                  <td>
                    {p.ticker.includes(":") ? (
                      <Link href={`/symbol/?s=${encodeURIComponent(p.ticker)}`} style={{ color: "var(--accent)" }}>{p.ticker.replace(/^US:/, "")}</Link>
                    ) : p.ticker}
                    <span className="src" style={{ marginLeft: 6 }}>{p.name}</span>
                  </td>
                  <td><span className="badge" style={isPut ? { borderColor: DOWN, color: DOWN } : undefined}>{p.type}</span></td>
                  <td>{(p.value / 1e6).toFixed(1)}</td>
                  <td>{((p.value / tot) * 100).toFixed(1)}%</td>
                  <td className="src">{p.theme ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {fund.note && <p className="src" style={{ marginTop: 8 }}>{fund.note}</p>}
    </div>
  );
}
