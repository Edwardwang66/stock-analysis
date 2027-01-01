"use client";
// 主表:标的、标签、行业、评分、RS、现价、当日涨跌、夜盘永续与 AI 解读状态。
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import type { RsTable } from "@/lib/feed";
import { term, useLang, useT, type T } from "@/lib/i18n";
import { cnLimitTag, nameOf } from "@/lib/markets";
import { pastSession } from "@/lib/marketstatus";
import { sectorLabel } from "@/lib/names";
import { nightGap, type NightBoard, type NightQuote } from "@/lib/nightquotes";
import { toggleWatchlist } from "@/lib/watchlist";

import SortHeader from "@/components/ui/SortHeader";

import { DOWN, MUT, TAG_STYLE, UP, fmt, nextSort, poolLabel, type NoteMap, type Quotes, type Row, type SortColumn, type SortKey } from "./helpers";
import type { RsHistDay } from "./useDeskFeeds";

const ROW_LIMIT = 30;

interface Props {
  view: Row[];
  quotes: Quotes;
  rs: RsTable | null;
  rsHist: RsHistDay[];
  night: NightBoard;
  localWl: Set<string>;
  noteMap: NoteMap;
  sort: SortKey;
  setSort: (s: SortKey) => void;
}

// RS 分位,7 日变化 ≥5 时带箭头。
function rsCell(symbol: string, rs: RsTable | null, rsHist: RsHistDay[], t: T): ReactNode {
  const code = symbol.replace(/^US:/, "");
  const v = rs?.ranks?.[code]?.rs;
  if (v == null) return <span className="muted">—</span>;
  const c = v >= 80 ? UP : v >= 50 ? "var(--text)" : DOWN;
  const old7 = rsHist.length > 1 ? rsHist[Math.max(0, rsHist.length - 8)]?.rs?.[code] : undefined;
  const delta = old7 != null ? v - old7 : null;
  return (
    <strong style={{ color: c }} title={delta != null && old7 != null ? t("desk.table.rsDelta", { old: old7, now: v }) : undefined}>
      {v}
      {delta != null && Math.abs(delta) >= 5 && (
        <span style={{ fontSize: 10, color: delta > 0 ? UP : DOWN }}>{delta > 0 ? "↗" : "↘"}</span>
      )}
    </strong>
  );
}

// 夜盘永续价,与正股价差 ≥0.3% 时显示隐含跳空。
function nightCell(nq: NightQuote | undefined, price: number | null | undefined, t: T): ReactNode {
  if (!nq) return <td className="muted">—</td>;
  const gap = nightGap(nq, price);
  const title = t("desk.table.nightTitle", {
    symbol: nq.hlSymbol,
    chg: nq.chg24h != null ? (nq.chg24h * 100).toFixed(2) + "%" : "—",
    funding: nq.fundingApr != null ? (nq.fundingApr * 100).toFixed(0) + "%" : "—",
  });
  return (
    <td title={title}>
      <span>{fmt(nq.mark)}</span>
      {gap != null && Math.abs(gap) >= 0.003 && (
        <span className={gap >= 0 ? "up" : "down"} style={{ marginLeft: 4, fontSize: 12 }}>
          {gap >= 0 ? "+" : ""}{(gap * 100).toFixed(1)}%
        </span>
      )}
    </td>
  );
}

// AI 解读状态:✅ 最近一轮 / 🕓 旧 / ❌ 缺。
function noteCell(n: { date: string; stance: string; current: boolean } | undefined, t: T): ReactNode {
  if (!n) return <span className="c-red">❌</span>;
  return <span className={n.current ? "c-green" : "muted"} title={n.date}>{n.current ? "✅" : "🕓"} {term(t, n.stance)}</span>;
}

export default function DeskTable({ view, quotes, rs, rsHist, night, localWl, noteMap, sort, setSort }: Props) {
  // 排序状态是 "列名 + 方向" 的组合键;拆出来交给表头显示
  const sortColumn: SortColumn | null = sort === "tag" ? null : (sort.replace(/(Asc|Desc)$/, "") as SortColumn);
  const sortDir = sort.endsWith("Asc") ? "asc" : "desc";
  const onSort = (column: SortColumn) => setSort(nextSort(sort, column));
  const router = useRouter();
  const t = useT();
  const lang = useLang();
  const showNight = night.usClosed && Object.keys(night.map).length > 0;
  // 默认只列前 30 行:筛选或排序后要找的通常就在前面,下面的区块也不会被整张表推到很远
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? view : view.slice(0, ROW_LIMIT);
  return (
    <div className="section scroll-x mt-2">
      <table className="table-sticky">
        <thead><tr>
          <th>{t("desk.table.symbol")}</th><th>{t("desk.table.tags")}</th>
          <th>{t("desk.table.sector")}</th>
          <SortHeader k="score" sortKey={sortColumn} dir={sortDir} onSort={onSort}>{t("desk.table.score")}</SortHeader>
          <SortHeader k="rs" sortKey={sortColumn} dir={sortDir} onSort={onSort}>RS</SortHeader>
          <th>{t("desk.table.price")}</th>
          <SortHeader k="pct" sortKey={sortColumn} dir={sortDir} onSort={onSort}>{t("desk.table.day")}</SortHeader>
          {showNight && <th>🌙 {t("desk.table.night")}</th>}
          <th>AI</th></tr></thead>
        <tbody>
          {shown.map((r) => {
            const q = quotes[r.symbol];
            const pc = q?.changePct ?? null;
            const lt = cnLimitTag(r.symbol, pc);
            const past = pc == null ? null : pastSession(r.symbol, q?.session);
            return (
              <tr key={r.symbol} className="pointer"
                onClick={(e) => {
                  const el = e.target as HTMLElement;
                  if (el.closest("a") || el.closest("button")) return; // 星标/链接自身不拦
                  router.push(`/symbol/?s=${encodeURIComponent(r.symbol)}`);
                }}>
                <td>
                  <button className="linklike" title={localWl.has(r.symbol) ? t("desk.table.removeLocal") : t("desk.table.addLocal")}
                    style={{ marginRight: 4, color: localWl.has(r.symbol) ? "var(--warn)" : MUT, fontSize: 13 }}
                    onClick={() => { toggleWatchlist(r.symbol); }}>
                    {localWl.has(r.symbol) ? "★" : "☆"}
                  </button>
                  <Link href={`/symbol/?s=${encodeURIComponent(r.symbol)}`} className="c-accent">{nameOf(r.symbol, lang)}</Link>
                  <span className="src ml-2">{r.symbol.replace(/^US:/, "")}</span>
                </td>
                <td>
                  {r.tags.map((k) => (
                    <span key={k} className="badge mr-1 text-xs" style={{ color: TAG_STYLE[k].color, borderColor: TAG_STYLE[k].color }}>
                      {poolLabel(t, k)}
                    </span>
                  ))}
                  {r.isPut && <span className="badge text-xs down" style={{ borderColor: DOWN }}>{t("desk.table.putShort")}</span>}
                </td>
                <td className="src">{sectorLabel(r.sector, lang)}</td>
                <td>{r.score != null ? <strong>{r.score}</strong> : "—"}</td>
                <td>{rsCell(r.symbol, rs, rsHist, t)}</td>
                <td>{fmt(q?.price)}</td>
                <td className={pc == null ? "muted" : pc >= 0 ? "up" : "down"}>
                  {pc == null ? (q === undefined ? "…" : "—") : `${pc >= 0 ? "+" : ""}${pc.toFixed(2)}%`}
                  {past && <span className="ml-1 text-xs muted">{past}</span>}
                  {lt ? <span className="ml-1 text-xs c-warn">{term(t, lt)}</span> : null}
                </td>
                {showNight && nightCell(night.map[r.symbol], q?.price, t)}
                <td>{noteCell(noteMap.get(r.symbol), t)}</td>
              </tr>
            );
          })}
          {!view.length && <tr><td colSpan={9} className="src">{t("desk.table.empty")}</td></tr>}
        </tbody>
      </table>
      {view.length > ROW_LIMIT && (
        <button type="button" className="linklike text-md" aria-expanded={showAll} style={{ margin: "10px 0 2px" }}
          onClick={() => setShowAll((v) => !v)}>
          {showAll ? t("desk.table.showFewer", { n: ROW_LIMIT }) : t("desk.table.showAll", { n: view.length })}
        </button>
      )}
    </div>
  );
}
