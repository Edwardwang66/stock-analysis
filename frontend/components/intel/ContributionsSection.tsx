"use client";
import type { FeedIndex } from "@/lib/feed";
import { useT } from "@/lib/i18n";
import { fmtDateTime, type TzKey } from "@/lib/timefmt";

import { contribTypeLabel } from "./helpers";

/** 贡献日志:这些情报怎么帮助到你了。 */
export default function ContributionsSection({ idx, tzKey }: { idx: FeedIndex | null; tzKey: TzKey }) {
  const t = useT();
  return (
    <div className="section">
      <h2>⑥ {t("intel.contrib.title")}</h2>
      <table>
        <thead><tr><th>{t("intel.contrib.time")}</th><th>{t("intel.contrib.producer")}</th><th>{t("intel.contrib.type")}</th><th>{t("intel.contrib.summary")}</th></tr></thead>
        <tbody>
          {(idx?.contributions || []).slice(0, 12).map((c, i) => (
            <tr key={i}>
              <td className="src">{fmtDateTime(c.at, tzKey)}</td>
              <td>{c.producer}</td>
              <td><span className="badge">{contribTypeLabel(t, c.type)}</span></td>
              <td>{c.summary || "—"}</td>
            </tr>
          ))}
          {(!idx || idx.contributions.length === 0) && <tr><td colSpan={4} className="src">{t("intel.contrib.empty")}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
