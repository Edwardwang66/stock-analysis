"use client";
import type { MarketSnapshot } from "@/lib/feed";
import { useLang, useT } from "@/lib/i18n";
import { displayName } from "@/lib/names";

import Spark from "./Spark";

const INDICES = ["^GSPC", "^IXIC", "000001.SS", "^HSI"];

/** 每日快照历史(jobs.yml 的 market-snapshot 任务 自动累积)。 */
export default function HistorySection({ hist }: { hist: MarketSnapshot[] }) {
  const t = useT();
  const lang = useLang();
  return (
    <div className="section" style={{ flex: "2 1 560px", minWidth: 0 }}>
      <h2>④ {t("intel.history.title")}</h2>
      {hist.length < 2 ? (
        <p className="src">{t("intel.history.collecting", { n: hist.length })}</p>
      ) : (
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(210px,1fr))", gap: 10 }}>
          {INDICES.map((code) => (
            <Spark key={code} label={displayName(`IDX:${code}`, lang)} values={hist.map((h) => h.indices?.[code]?.close ?? null)} last={hist[hist.length - 1]?.indices?.[code]} />
          ))}
          <Spark label={t("intel.history.fearGreed")} values={hist.map((h) => h.fng?.value ?? null)}
            lastText={`${hist[hist.length - 1]?.fng?.value ?? "—"} ${hist[hist.length - 1]?.fng?.label ?? ""}`} />
          <Spark label="BTC" values={hist.map((h) => h.btc?.price ?? null)}
            lastText={hist[hist.length - 1]?.btc?.price?.toLocaleString() ?? "—"} />
        </div>
      )}
    </div>
  );
}
