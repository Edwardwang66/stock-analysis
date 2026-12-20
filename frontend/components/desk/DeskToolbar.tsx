"use client";
// 过滤 + 排序工具条,以及当前视图的 CSV 导出。
import type { RsTable } from "@/lib/feed";
import { useLang, useT, type Lang } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import { sectorLabel } from "@/lib/names";

import ToggleChip from "@/components/ui/ToggleChip";

import { ALL_SECTORS, POOL_KEYS, poolLabel, today, type NoteMap, type PoolKey, type Quotes, type Row } from "./helpers";

interface Props {
  pools: Set<PoolKey>;
  togglePool: (k: PoolKey) => void;
  sector: string;
  setSector: (s: string) => void;
  sectors: string[];
  /** 有筛选在生效时给出「清除筛选」。 */
  active: boolean;
  onReset: () => void;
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
  return (
    <div className="toolbar" style={{ marginTop: 4 }}>
      <div className="chips" role="group" aria-label={t("desk.toolbar.poolsTitle")}>
        {POOL_KEYS.map((k) => (
          <ToggleChip key={k} pressed={p.pools.has(k)} onToggle={() => p.togglePool(k)} size="sm">{poolLabel(t, k)}</ToggleChip>
        ))}
      </div>
      <select className="field" aria-label={t("desk.table.sector")} value={p.sector} onChange={(e) => p.setSector(e.target.value)}>
        {p.sectors.map((s) => <option key={s} value={s}>{s === ALL_SECTORS ? t("desk.toolbar.sectorAll") : sectorLabel(s, lang)}</option>)}
      </select>
      {p.active && <button type="button" className="linklike" onClick={p.onReset}>{t("desk.toolbar.clear")}</button>}
      <span className="src" style={{ marginLeft: "auto" }}>{t("desk.toolbar.count", { n: p.view.length })}</span>
      <button type="button" className="btn subtle" style={{ padding: "6px 12px", fontSize: 12 }}
        onClick={() => downloadCsv(p.view, p.quotes, p.rs, p.noteMap, lang)}>⬇ CSV</button>
    </div>
  );
}
