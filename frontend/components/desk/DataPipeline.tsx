"use client";
// 数据链路(折叠,保持单页不臃肿)。
import { useT } from "@/lib/i18n";

import { ago } from "./helpers";

interface Props {
  notesFresh: number;
  snapDate?: string;
  stale?: boolean;
  notesUpdatedAt?: string | null;
}

export default function DataPipeline({ notesFresh, snapDate, stale, notesUpdatedAt }: Props) {
  const t = useT();
  return (
    <details className="section" style={{ marginTop: 12 }}>
      <summary style={{ cursor: "pointer", fontSize: 14 }}>
        ⚙️ {t("desk.pipeline.summary", {
          n: notesFresh, date: snapDate ?? "—", state: stale ? t("desk.pipeline.stale") : t("desk.pipeline.fresh"),
        })}
      </summary>
      <table style={{ marginTop: 10 }}>
        <tbody>
          <tr><td>🔴 {t("desk.pipeline.live")}</td><td className="src">{t("desk.pipeline.liveText")}</td></tr>
          <tr><td>🔁 {t("desk.pipeline.routine")}</td><td className="src">{t("desk.pipeline.routineText", { ago: ago(notesUpdatedAt, t) })}</td></tr>
        </tbody>
      </table>
    </details>
  );
}
