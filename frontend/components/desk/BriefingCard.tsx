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
    <div className="section mt-1" style={{ borderColor: "var(--accent)" }}>
      <h2>📌 {t("desk.briefing.title")}
        <button className="linklike ml-3 text-sm"
          onClick={() => {
            const txt = `${t("desk.briefing.copyHeader", { date: today() })}\n` + items.map((b) => `${b.icon} ${b.text}`).join("\n");
            navigator.clipboard?.writeText(txt).then(() => toast(t("desk.briefing.copied"), { tone: "success" })).catch(() => toast(t("desk.briefing.copyFailed"), { tone: "error" }));
          }}>📋 {t("desk.briefing.copy")}</button>
      </h2>
      <div className="row col gap-2">
        {items.map((b, i) => (
          <div key={i} className="text-md" style={{ lineHeight: 1.6 }}>
            <span className="mr-2">{b.icon}</span>
            {b.text}
            {b.href && <Link href={b.href} className="ml-2 c-accent text-sm">→</Link>}
          </div>
        ))}
      </div>
    </div>
  );
}
