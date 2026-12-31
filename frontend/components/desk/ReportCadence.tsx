"use client";
// 盘前与收盘前简报的状态;6 月以前的盘中滚动报告如果当天存在也一并显示。
import Link from "next/link";

import type { OvernightBlock, OvernightDoc } from "@/lib/feed";
import { useLang, useT } from "@/lib/i18n";
import { displayName } from "@/lib/names";

import { isClosed, today } from "./helpers";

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
  const lang = useLang();
  const list = (block: Record<string, OvernightBlock>) => Object.entries(block).map(([code, f]) =>
    `${displayName(`IDX:${code}`, lang, f.name)} ${isClosed(f, ovn?.date) ? t("desk.cadence.closed") : `${f.pct >= 0 ? "+" : ""}${f.pct}%`}`).join(" · ");
  return (
    <div className="section mt-1">
      <h2>🤖 {t("desk.cadence.title")}
        <span className="src ml-3">
          {t("desk.cadence.status", { pre: mdPre ? "✅" : "⏳", close: mdClose ? "✅" : "⏳" })}
        </span>
        <Link href="/reports/" className="src ml-3 c-accent">{t("desk.cadence.reportsLink")}</Link>
      </h2>
      {ovn?.futures && ovn.date === today() && (
        <p className="src" style={{ margin: "4px 0 8px" }}>
          {t("desk.cadence.futures", { list: list(ovn.futures) })}
          {ovn.asia && <> ｜ {t("desk.cadence.asia", { list: list(ovn.asia) })}</>}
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
