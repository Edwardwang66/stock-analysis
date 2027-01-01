"use client";
// 总览页的主数据:三个标签池、评分、RS、解读索引,以及合并后的主表与实时报价。
import { useEffect, useMemo, useState } from "react";

import { getQuotes } from "@/lib/datasource";
import {
  getFundHoldings, getIndex, getMarketHistory, getNotesIndex, getRepoWatchlist, getRsRanks, getScores, getScreener,
  type FeedIndex, type FundHoldings, type MarketSnapshot, type NotesIndex, type RsTable, type ScoreTable, type ScreenerList,
} from "@/lib/feed";
import { currentNotes } from "@/lib/notes";
import { inWatchlist } from "@/lib/watchlist";

import { buildRows, type NoteMap, type Quotes, type Row } from "./helpers";

export function useDeskData() {
  const [wl, setWl] = useState<string[]>([]);
  const [localWl, setLocalWl] = useState<Set<string>>(new Set());
  const [scr, setScr] = useState<ScreenerList | null>(null);
  const [scores, setScores] = useState<ScoreTable | null>(null);
  const [rs, setRs] = useState<RsTable | null>(null);
  const [fund, setFund] = useState<FundHoldings | null>(null);
  const [notes, setNotes] = useState<NotesIndex | null>(null);
  const [idx, setIdx] = useState<FeedIndex | null>(null);
  const [mh, setMh] = useState<MarketSnapshot[]>([]);
  const [quotes, setQuotes] = useState<Quotes>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [w, s, sc, f, n, i, m, rsT] = await Promise.all([
        getRepoWatchlist(), getScreener(), getScores(), getFundHoldings("situational-awareness"),
        getNotesIndex(), getIndex(), getMarketHistory(), getRsRanks(),
      ]);
      if (!alive) return;
      setWl(w?.symbols ?? []); setScr(s); setScores(sc); setFund(f); setNotes(n); setIdx(i); setMh(m ?? []); setRs(rsT);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const rows = useMemo<Row[]>(() => buildRows(wl, fund, scr, scores), [wl, fund, scr, scores]);

  // 实时报价(统一数据层,分块并发渐进上屏)
  useEffect(() => {
    if (!rows.length) return;
    let alive = true;
    const syms = rows.map((r) => r.symbol);
    getQuotes(syms, (q) => { if (alive) setQuotes((prev) => ({ ...prev, [q.symbol]: q })); })
      .then(() => { if (alive) setQuotes((prev) => ({ ...Object.fromEntries(syms.map((s) => [s, null])), ...prev })); }).catch(() => {});
    const id = window.setInterval(() => {
      if (!document.hidden) getQuotes(syms, (q) => { if (alive) setQuotes((prev) => ({ ...prev, [q.symbol]: q })); }).catch(() => {});
    }, 30_000);
    return () => { alive = false; window.clearInterval(id); };
  }, [rows]);

  useEffect(() => {
    const sync = () => setLocalWl(new Set(rows.filter((r) => inWatchlist(r.symbol)).map((r) => r.symbol)));
    sync();
    window.addEventListener("watchlist-changed", sync);
    return () => window.removeEventListener("watchlist-changed", sync);
  }, [rows]);

  const latestNotes = useMemo(() => currentNotes(notes ?? { updated_at: "", symbols: [] }), [notes]);
  const noteMap = useMemo<NoteMap>(() => {
    const m: NoteMap = new Map();
    for (const n of notes?.symbols ?? []) m.set(n.symbol, { date: n.date, stance: n.stance, current: latestNotes.symbols.has(n.symbol) });
    return m;
  }, [notes, latestNotes]);

  return { wl, localWl, scr, rs, notes, latestNotes, idx, mh, quotes, loading, rows, noteMap };
}
