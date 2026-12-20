"use client";
import { toast } from "@/lib/toast";
import { EmptyState } from "@/components/ui/State";
// 首页自选区:云端跟踪池(热力图,可折叠)和本地自选(报价卡片,带导出/导入)。
import Link from "next/link";

import Heatmap from "@/components/Heatmap";
import QuoteCard from "@/components/QuoteCard";
import { useT } from "@/lib/i18n";
import { exportUserData, importUserData } from "@/lib/watchlist";

import { QUOTE_ERROR_KEYS, type QuoteError, type Quotes } from "./helpers";

interface CloudPoolProps {
  symbols: string[];
  quotes: Quotes;
  loading: boolean;
  open: boolean;
  onToggle: () => void;
}

/** 云端跟踪池:用热力图压缩展示(点瓦片进个股页;表格视图在 /desk)。 */
export function CloudPool({ symbols, quotes, loading, open, onToggle }: CloudPoolProps) {
  const t = useT();
  return (
    <>
      <h2 className="block-title" style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {t("home.cloud.title", { n: symbols.length })}
        <button type="button" className="linklike" aria-expanded={open} onClick={onToggle}>{open ? `▲ ${t("home.cloud.collapse")}` : `▼ ${t("home.cloud.expand")}`}</button>
        <span className="src">{t("home.cloud.note")}</span>
        <Link href="/desk/" className="linklike">→ {t("home.cloud.deskLink")}</Link>
      </h2>
      {open && <Heatmap symbols={symbols} quotes={quotes} loading={loading} />}
    </>
  );
}

/** 还没有自选时的引导:告诉用户自选从哪来。 */
export function WatchlistEmpty() {
  const t = useT();
  return (
    <>
      <h2 className="block-title">{t("home.watchlist.title")}</h2>
      <EmptyState title={t("home.watchlist.emptyTitle")}>{t("home.watchlist.emptyHint")}</EmptyState>
    </>
  );
}

interface WatchlistProps {
  watch: string[];
  cloudWatch: string[];
  quotes: Quotes;
  errors: Record<string, QuoteError>;
  loading: boolean;
  onRetry: (symbol: string) => void;
}

export function Watchlist({ watch, cloudWatch, quotes, errors, loading, onRetry }: WatchlistProps) {
  const t = useT();
  return (
    <>
      <h2 className="block-title" style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {t("home.watchlist.title")}
        <button className="linklike" onClick={() => exportUserData()}>{t("home.watchlist.export")}</button>
        <label className="linklike" style={{ cursor: "pointer" }}>
          {t("home.watchlist.import")}
          <input type="file" accept="application/json" style={{ display: "none" }}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const n = importUserData(await f.text());
                toast(t("home.watchlist.imported", { n }), { tone: "success" });
              } catch (err: any) { toast(t("home.watchlist.importFailed", { message: err?.message || err }), { tone: "error" }); }
              e.target.value = "";
            }} />
        </label>
      </h2>
      <div className="grid">{watch.map((s) => (
        <QuoteCard key={s} symbol={s} quote={quotes[s] ?? null} loading={loading}
          error={errors[s] ? t(QUOTE_ERROR_KEYS[errors[s]]) : undefined}
          tag={cloudWatch.includes(s) ? "☁" : undefined} onRetry={() => onRetry(s)} />
      ))}</div>
    </>
  );
}
