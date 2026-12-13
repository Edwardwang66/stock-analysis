"use client";
// OpenClaw 三报告状态(盘前 → 盘中滚动 → 收盘前)。
import Link from "next/link";

import type { OvernightDoc } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { today } from "./helpers";

interface Props {
  mdPre: string | null;
  mdIntra: string | null;
  mdClose: string | null;
  ovn: OvernightDoc | null;
}

const PRE_STYLE = {
  whiteSpace: "pre-wrap", fontSize: 12, lineHeight: 1.7, color: "var(--text)",
  background: "var(--bg)", borderRadius: 8, padding: 12, marginTop: 8, maxHeight: 320, overflow: "auto",
} as const;

export default function ReportCadence({ mdPre, mdIntra, mdClose, ovn }: Props) {
  const t = useT();
  const intra = mdIntra ? t("desk.cadence.lines", { mark: "✅", n: mdIntra.split("\n").filter(Boolean).length }) : "⏳";
  return (
    <div className="section" style={{ marginTop: 4 }}>
      <h2>🤖 {t("desk.cadence.title")}
        <span className="src" style={{ marginLeft: 10 }}>
          {t("desk.cadence.status", { pre: mdPre ? "✅" : "⏳", intra, close: mdClose ? "✅" : "⏳" })}
        </span>
        <Link href="/reports/" className="src" style={{ marginLeft: 10, color: "var(--accent)" }}>{t("desk.cadence.reportsLink")}</Link>
      </h2>
      {ovn?.futures && ovn.date === today() && (
        <p className="src" style={{ margin: "4px 0 8px" }}>
          {t("desk.cadence.futures", { list: Object.values(ovn.futures).map((f) => `${f.name} ${f.pct >= 0 ? "+" : ""}${f.pct}%`).join(" · ") })}
          {ovn.asia && <> ｜ {t("desk.cadence.asia", { list: Object.values(ovn.asia).map((f) => `${f.name} ${f.pct >= 0 ? "+" : ""}${f.pct}%`).join(" · ") })}</>}
          {ovn.crypto?.BTCUSDT && <> ｜ BTC {ovn.crypto.BTCUSDT.pct >= 0 ? "+" : ""}{ovn.crypto.BTCUSDT.pct.toFixed(1)}%</>}
        </p>
      )}
      {mdIntra && (
        <details>
          <summary style={{ cursor: "pointer", fontSize: 13 }} className="src">{t("desk.cadence.intraSummary")}</summary>
          <pre style={PRE_STYLE}>
            {mdIntra.trim()}
          </pre>
        </details>
      )}
      {mdPre && !mdIntra && (
        <details>
          <summary style={{ cursor: "pointer", fontSize: 13 }} className="src">{t("desk.cadence.preSummary")}</summary>
          <pre style={PRE_STYLE}>
            {mdPre.trim()}
          </pre>
        </details>
      )}
    </div>
  );
}
