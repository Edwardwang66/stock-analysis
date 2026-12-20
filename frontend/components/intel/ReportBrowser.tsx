"use client";
import { useState } from "react";

import { getReport, type FeedIndex, type FullReport, type ReportSummary } from "@/lib/feed";
import { useT } from "@/lib/i18n";
import { fmtDateTime, type TzKey } from "@/lib/timefmt";

import { decisionLabel, DOWN, kindLabel, levelLabel, LVL, MUT, UP } from "./helpers";
import { LoadingState } from "@/components/ui/State";

/** 报告浏览:点击任意报告看全文要点。 */
export default function ReportBrowser({ idx, tzKey }: { idx: FeedIndex | null; tzKey: TzKey }) {
  const t = useT();
  const [openRep, setOpenRep] = useState<{ id: string; data: FullReport | null } | null>(null);
  return (
    <div className="section">
      <h2>🗂 {t("intel.reports.title", { n: idx?.reports.length ?? 0 })}</h2>
      <div style={{ overflowX: "auto" }}>
        <table>
          <thead><tr><th>{t("intel.reports.time")}</th><th>{t("intel.reports.kind")}</th><th>{t("intel.reports.producer")}</th><th>{t("intel.reports.netSharpe")}</th><th>{t("intel.reports.alerts")}</th><th>{t("intel.reports.candidates")}</th><th>{t("intel.reports.summary")}</th></tr></thead>
          <tbody>
            {(idx?.reports ?? []).slice(0, 20).map((r) => (
              <ReportRow key={r.id} r={r} open={openRep?.id === r.id} detail={openRep?.id === r.id ? openRep.data : null}
                onClick={async () => {
                  if (openRep?.id === r.id) { setOpenRep(null); return; }
                  setOpenRep({ id: r.id, data: null });
                  setOpenRep({ id: r.id, data: await getReport(r.path) });
                }} tzKey={tzKey} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ReportRow({ r, open, detail, onClick, tzKey }: {
  r: ReportSummary; open: boolean; detail: FullReport | null; onClick: () => void; tzKey: TzKey;
}) {
  const t = useT();
  return (
    <>
      <tr onClick={onClick} style={{ cursor: "pointer", background: open ? "var(--accent-soft)" : undefined }}>
        <td className="src">{fmtDateTime(r.produced_at, tzKey)}</td>
        <td><span className="badge">{kindLabel(t, r.kind)}</span></td>
        <td>{r.producer}{r.agent_role ? <span className="src"> ({r.agent_role})</span> : null}</td>
        <td style={{ color: (r.net_sharpe ?? 0) > 0 ? UP : r.net_sharpe == null ? MUT : DOWN }}>{r.net_sharpe == null ? "—" : r.net_sharpe.toFixed(2)}</td>
        <td>{r.n_alerts || "—"}</td>
        <td>{r.n_candidates || "—"}</td>
        <td className="src" style={{ maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.contribution_summary || r.verdict || "—"}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} style={{ background: "var(--bg)", padding: 12 }}>
            {!detail ? <LoadingState rows={3} /> : (
              <div style={{ display: "grid", gap: 8 }}>
                {detail.engine?.verdict && <div><b>{t("intel.reports.verdict")}</b><span className="src"> {detail.engine.verdict}</span></div>}
                {(detail.alerts ?? []).map((a, i) => (
                  <div key={i}><span className="badge" style={{ borderColor: LVL[a.level], color: LVL[a.level], marginRight: 6 }}>{levelLabel(t, a.level)}</span>
                    <span className="src">{a.message}</span></div>
                ))}
                {(detail.factory_candidates ?? []).slice(0, 4).map((c, i) => (
                  <div key={i} className="src">🏭 <code>{c.expr}</code> → {decisionLabel(t, c.decision)}{c.note ? ` · ${c.note}` : ""}</div>
                ))}
                {detail.contribution?.summary && <div className="src">📈 {detail.contribution.summary}</div>}
                {detail.notes && <div className="src" style={{ color: MUT }}>{detail.notes}</div>}
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
