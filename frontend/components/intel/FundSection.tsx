"use client";
import Link from "next/link";

import type { FundHoldings } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { DOWN, holdingLabel } from "./helpers";

const usdBn = (x?: number) => `$${((x ?? 0) / 1e9).toFixed(2)}B`;

/** 跟踪基金 13F 持仓。期权按标的市值申报,与正股分开列出和汇总。 */
export default function FundSection({ fund }: { fund: FundHoldings }) {
  const t = useT();
  const s = fund.summary;
  return (
    <div className="section">
      <h2>🦅 {t("intel.fund.title", { fund: fund.fund })}
        <span className="src ml-3">
          {t("intel.fund.meta", { asof: fund.asof, filed: fund.filed, value: usdBn(s?.total_value), n: fund.positions.length })}
          {s?.stock_value != null && t("intel.fund.split", { stock: usdBn(s.stock_value), call: usdBn(s.call_notional), put: usdBn(s.put_notional) })}
        </span>
      </h2>
      <div className="scroll-x">
        <table>
          <thead><tr><th>#</th><th>{t("intel.fund.holding")}</th><th>{t("intel.fund.type")}</th><th>{t("intel.fund.value")}</th><th>{t("intel.fund.weight")}</th><th>{t("intel.fund.theme")}</th></tr></thead>
          <tbody>
            {fund.positions.slice(0, 15).map((p, i) => {
              const tot = s?.total_value || 1;
              const isPut = p.type.includes("Put");
              return (
                <tr key={p.ticker + i}>
                  <td className="muted">{i + 1}</td>
                  <td>
                    {/* 没有对照代码时 ticker 是 CUSIP,只显示发行人 */}
                    {p.ticker.includes(":") ? <>
                      <Link href={`/symbol/?s=${encodeURIComponent(p.ticker)}`} className="c-accent">{p.ticker.replace(/^US:/, "")}</Link>
                      <span className="src ml-2">{p.name}</span>
                    </> : p.name}
                  </td>
                  <td><span className="badge" style={isPut ? { borderColor: DOWN, color: DOWN } : undefined}>{holdingLabel(t, p.type)}</span></td>
                  <td>{(p.value / 1e6).toFixed(1)}</td>
                  <td>{((p.value / tot) * 100).toFixed(1)}%</td>
                  <td className="src">{p.theme ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="src mt-2">{t("intel.fund.note")}</p>
    </div>
  );
}
