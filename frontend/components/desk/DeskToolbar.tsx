"use client";
// 过滤 + 排序工具条,以及当前视图的 CSV 导出。
import type { RsTable } from "@/lib/feed";
import { useLang, useT, type Lang } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import { sectorLabel } from "@/lib/names";

import { ALL_SECTORS, POOL_KEYS, poolLabel, today, type NoteMap, type PoolKey, type Quotes, type Row, type SortKey } from "./helpers";

interface Props {
  pools: Set<PoolKey>;
  togglePool: (k: PoolKey) => void;
  sector: string;
  setSector: (s: string) => void;
  sectors: string[];
  sort: SortKey;
  setSort: (s: SortKey) => void;
  view: Row[];
  quotes: Quotes;
  rs: RsTable | null;
  noteMap: NoteMap;
}

function downloadCsv(view: Row[], quotes: Quotes, rs: RsTable | null, noteMap: NoteMap, lang: Lang) {
  const head = ["symbol", "name", "tags", "sector", "score", "rs", "price", "change_pct", "ai"];
  const lines = [head.join(",")];
  for (const r of view) {
    const q = quotes[r.symbol];
    const k = rs?.ranks?.[r.symbol.replace(/^US:/, "")];
    const n = noteMap.get(r.symbol);
    lines.push([r.symbol, JSON.stringify(nameOf(r.symbol, lang)), r.tags.join("|"), JSON.stringify(r.sector),
      r.score ?? "", k?.rs ?? "", q?.price ?? "", q?.changePct?.toFixed(2) ?? "", n?.stance ?? ""].join(","));
  }
  const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `desk-${today()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function DeskToolbar(p: Props) {
  const t = useT();
  const lang = useLang();
  const { sort, setSort } = p;
  return (
    <div className="toolbar" style={{ marginTop: 4 }}>
      <div className="segmented">
        {POOL_KEYS.map((k) => (
          <button key={k} className={p.pools.has(k) ? "active" : ""} onClick={() => p.togglePool(k)}
            title={t("desk.toolbar.poolsTitle")}>{poolLabel(t, k)}</button>
        ))}
      </div>
      <select value={p.sector} onChange={(e) => p.setSector(e.target.value)}
        style={{ background: "var(--panel)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", fontSize: 12 }}>
        {p.sectors.map((s) => <option key={s} value={s}>{s === ALL_SECTORS ? t("desk.toolbar.sectorAll") : sectorLabel(s, lang)}</option>)}
      </select>
      <div className="segmented">
        <button className={sort === "tag" ? "active" : ""} onClick={() => setSort("tag")}>{t("desk.toolbar.sortDefault")}</button>
        <button className={sort === "pctDesc" ? "active" : ""} onClick={() => setSort("pctDesc")}>{t("desk.toolbar.sortGain")}</button>
        <button className={sort === "pctAsc" ? "active" : ""} onClick={() => setSort("pctAsc")}>{t("desk.toolbar.sortLoss")}</button>
        <button className={sort === "scoreDesc" ? "active" : ""} onClick={() => setSort("scoreDesc")}>{t("desk.toolbar.sortScore")}</button>
        <button className={sort === "rsDesc" ? "active" : ""} onClick={() => setSort("rsDesc")}>RS↓</button>
      </div>
      <span className="src">{t("desk.toolbar.count", { n: p.view.length })}</span>
      <button className="btn subtle" style={{ padding: "6px 12px", fontSize: 12 }}
        onClick={() => downloadCsv(p.view, p.quotes, p.rs, p.noteMap, lang)}>⬇ CSV</button>
    </div>
  );
}
