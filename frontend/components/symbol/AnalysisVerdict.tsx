"use client";
// 规则化技术分析结论:总评、评分、逐项信号。
import type { Analysis } from "@/lib/analysis";
import { term, useT } from "@/lib/i18n";

export default function AnalysisVerdict({ an }: { an: Analysis }) {
  const t = useT();
  return (
    <div className="section">
      <h2>{t("symbol.analysis.title")}</h2>
      <p><span className="badge" style={{ fontSize: 14 }}>{term(t, an.verdict)}</span> <span className="muted">{t("symbol.analysis.score", { score: an.score })}</span></p>
      <p style={{ color: "var(--muted)", fontSize: 13 }}>{an.summary}</p>
      <div className="signal-list">
        {an.signals.map((s, i) => (
          <div className="signal" key={i}>
            <span>{s.name}</span>
            <span><span className="badge">{term(t, s.verdict)}</span> <span className="muted" style={{ fontSize: 12 }}>{s.detail}</span></span>
          </div>
        ))}
      </div>
    </div>
  );
}
