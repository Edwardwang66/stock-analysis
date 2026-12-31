"use client";
// 数据链路(折叠,保持单页不臃肿)。
import { useT } from "@/lib/i18n";

import { ago } from "./helpers";

interface Props {
  /** 最近一轮解读覆盖的只数与它的日期。 */
  notesFresh: number;
  notesBatch: string;
  snapDate?: string;
  stale?: boolean;
  notesUpdatedAt?: string | null;
}

export default function DataPipeline({ notesFresh, notesBatch, snapDate, stale, notesUpdatedAt }: Props) {
  const t = useT();
  return (
    <details className="section mt-3">
      <summary className="pointer" style={{ fontSize: 14 }}>
        ⚙️ {t("desk.pipeline.summary", {
          batch: notesBatch.slice(5) || "—", n: notesFresh, date: snapDate ?? "—", state: stale ? t("desk.pipeline.stale") : t("desk.pipeline.fresh"),
        })}
      </summary>
      <table className="mt-3">
        <tbody>
          <tr><td>🔴 {t("desk.pipeline.live")}</td><td className="src">{t("desk.pipeline.liveText")}</td></tr>
          <tr><td>🔁 {t("desk.pipeline.routine")}</td><td className="src">{t("desk.pipeline.routineText", { ago: ago(notesUpdatedAt, t) })}</td></tr>
        </tbody>
      </table>
    </details>
  );
}
