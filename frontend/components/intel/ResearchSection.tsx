"use client";
// 研究简报(stock_core/research/deep_research.py):逐条显示问题、结论或驳回原因、证据。
import type { ResearchBrief, ResearchResult } from "@/lib/feed";
import { useT } from "@/lib/i18n";
import { fmtDateTime, type TzKey } from "@/lib/timefmt";

import { DOWN, MUT, UP, WARN } from "./helpers";

const COLOR: Record<ResearchResult["status"], string> = { confirmed: UP, refuted: DOWN, open: MUT };

function show(value: unknown): string {
  if (value == null) return "—";
  return typeof value === "string" || typeof value === "number" ? String(value) : JSON.stringify(value);
}

export default function ResearchSection({ brief, tzKey }: { brief: ResearchBrief; tzKey: TzKey }) {
  const t = useT();
  return (
    <div className="section">
      <h2>🔬 {t("intel.research.title")}
        <span className="src ml-3">
          {t("intel.research.meta", {
            time: fmtDateTime(brief.generated_at, tzKey),
            confirmed: brief.counts.confirmed ?? 0, refuted: brief.counts.refuted ?? 0, open: brief.counts.open ?? 0,
          })}
        </span>
      </h2>
      <div className="signal-list">
        {brief.results.map((r) => (
          <details key={r.id} className="signal" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <summary className="pointer row gap-2 items-baseline">
              <span className="badge" style={{ borderColor: COLOR[r.status], color: COLOR[r.status] }}>{t(`intel.research.status.${r.status}`)}</span>
              {r.alert && <span className="badge c-warn" style={{ borderColor: WARN }}>{t("intel.research.flagged")}</span>}
              <span className="fw-600">{r.question}</span>
            </summary>
            <div className="mt-2" style={{ display: "grid", gap: 4 }}>
              {r.claim && <span className="src">{r.claim}</span>}
              {r.refuted_by && <span className="src c-red">{t("intel.research.refutedBy", { reason: r.refuted_by })}</span>}
              {r.missing && <span className="src muted">{t("intel.research.missing", { what: r.missing })}</span>}
              {r.evidence?.map((e, i) => (
                <span key={i} className="src muted">
                  {t("intel.research.evidence")} · <code>{e.artifact}</code> · {e.field} = {show(e.value)}{e.asof ? ` · ${e.asof}` : ""}
                </span>
              ))}
            </div>
          </details>
        ))}
      </div>
      <p className="src mt-2">{t("intel.research.note")}</p>
    </div>
  );
}
