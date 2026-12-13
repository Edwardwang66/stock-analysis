"use client";
import type { FactoryStore } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { decisionLabel, DOWN, MUT, num, UP, WARN } from "./helpers";

/** LLM 假设工厂候选。 */
export default function FactorySection({ fac }: { fac: FactoryStore | null }) {
  const t = useT();
  return (
    <div className="section">
      <h2>⑥ {t("intel.factory.title")}</h2>
      {fac && fac.candidates.length ? (
        <div className="signal-list">
          {fac.candidates.slice(0, 8).map((c, i) => {
            const color = c.decision === "accept" ? UP : c.decision === "shadow" ? WARN : DOWN;
            return (
              <div className="signal" key={i} style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <code style={{ color: "var(--text)" }}>{c.expr}</code>
                  <span className="badge" style={{ borderColor: color, color }}>{c.decision ? decisionLabel(t, c.decision) : "—"}</span>
                </div>
                <span className="src">{c.hypothesis}</span>
                <span className="src">{t("intel.factory.stats", {
                  ic: num(c.incremental_ic, 3), pbo: num(c.pbo, 2), t: num(c.t_stat, 1),
                  postCutoff: c.post_cutoff ? t("intel.factory.yes") : t("intel.factory.no"),
                  gates: c.passed_gates ? "✓" : "✗", source: c._source || "—",
                })}</span>
                {c.note && <span className="src" style={{ color: MUT }}>{c.note}</span>}
              </div>
            );
          })}
        </div>
      ) : <p className="src">{t("intel.factory.empty")}</p>}
    </div>
  );
}
