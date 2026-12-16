"use client";
import { toast } from "@/lib/toast";
// 📌 今日要点(聚合卡)。
import Link from "next/link";

import { useT } from "@/lib/i18n";

import { today } from "./helpers";
import type { BriefItem } from "./useDeskBriefing";

export default function BriefingCard({ items }: { items: BriefItem[] }) {
  const t = useT();
  return (
    <div className="section" style={{ marginTop: 4, borderColor: "var(--accent)" }}>
      <h2>📌 {t("desk.briefing.title")}
        <button className="linklike" style={{ marginLeft: 10, fontSize: 12 }}
          onClick={() => {
            const txt = `${t("desk.briefing.copyHeader", { date: today() })}\n` + items.map((b) => `${b.icon} ${b.text}`).join("\n");
            navigator.clipboard?.writeText(txt).then(() => toast(t("desk.briefing.copied"), { tone: "success" })).catch(() => toast(t("desk.briefing.copyFailed"), { tone: "error" }));
          }}>📋 {t("desk.briefing.copy")}</button>
      </h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {items.map((b, i) => (
          <div key={i} style={{ fontSize: 13, lineHeight: 1.6 }}>
            <span style={{ marginRight: 6 }}>{b.icon}</span>
            {b.text}
            {b.href && <Link href={b.href} style={{ marginLeft: 8, color: "var(--accent)", fontSize: 12 }}>→</Link>}
          </div>
        ))}
      </div>
    </div>
  );
}
