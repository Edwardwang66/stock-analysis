"use client";
// 总览页的辅助数据:首屏之后错峰加载或轮询的 feed。
import { useEffect, useState } from "react";

import { etDate, recentWeekdays } from "@/lib/etDate";
import {
  getAnalysisMd, getChanActive, getCryptoState, getEventHeat, getIntradayLive, getOvernight, getPreipoHistory,
  getRsHistory, getScreenerHistory,
  type ChanActiveDoc, type CryptoState, type EventHeatDoc, type IntradayDoc, type OvernightDoc,
} from "@/lib/feed";

export interface PreipoMarks { at: string; marks: Record<string, number> }
export interface RsHistDay { date: string; rs: Record<string, number> }
export interface ScreenerDay { date: string; items: { symbol: string }[] }
export interface Brief { date: string; text: string }

/** 近 5 个工作日里最新的一份。当天还没有(盘前、周末、休市日)时是之前的,界面要标出日期。 */
async function latestBrief(kind: "premarket" | "close"): Promise<Brief | null> {
  for (const date of recentWeekdays(5)) {
    const text = await getAnalysisMd(kind, date);
    if (text) return { date, text };
  }
  return null;
}

export function useDeskFeeds() {
  // 盘中机器流(live 分支,60s 轮询;非交易时段自动为 null)
  const [live, setLiveDoc] = useState<IntradayDoc | null>(null);
  // 最近的盘前与收盘前简报(以及旧的盘中滚动报告);5 分钟轮询
  const [mdPre, setMdPre] = useState<Brief | null>(null);
  const [mdIntra, setMdIntra] = useState<string | null>(null);
  const [mdClose, setMdClose] = useState<Brief | null>(null);
  const [heat, setHeat] = useState<EventHeatDoc | null>(null);
  useEffect(() => { const t = setTimeout(() => getEventHeat().then(setHeat).catch(() => {}), 1500); return () => clearTimeout(t); }, []);
  const [chan, setChan] = useState<ChanActiveDoc | null>(null);
  useEffect(() => { const t = setTimeout(() => getChanActive().then(setChan).catch(() => {}), 1800); return () => clearTimeout(t); }, []);
  const [hl, setHl] = useState<CryptoState | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => getCryptoState().then((d) => { if (alive) setHl(d); }).catch(() => {});
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, 120_000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);
  const [pipo, setPipo] = useState<PreipoMarks[]>([]);
  useEffect(() => { const t = setTimeout(() => getPreipoHistory().then((h) => setPipo(h ?? [])).catch(() => {}), 2800); return () => clearTimeout(t); }, []);
  const [ovn, setOvn] = useState<OvernightDoc | null>(null);
  useEffect(() => { const t = setTimeout(() => getOvernight().then(setOvn).catch(() => {}), 1200); return () => clearTimeout(t); }, []);
  const [rsHist, setRsHist] = useState<RsHistDay[]>([]);
  useEffect(() => { const t = setTimeout(() => getRsHistory().then((h) => setRsHist(h ?? [])).catch(() => {}), 2200); return () => clearTimeout(t); }, []);
  const [scrHist, setScrHist] = useState<ScreenerDay[]>([]);
  useEffect(() => { const t = setTimeout(() => getScreenerHistory().then((h) => setScrHist((h ?? []) as any)).catch(() => {}), 2500); return () => clearTimeout(t); }, []);

  useEffect(() => {
    let alive = true;
    const load = () => {
      latestBrief("premarket").then((b) => { if (alive) setMdPre(b); });
      getAnalysisMd("intraday", etDate()).then((t) => { if (alive) setMdIntra(t); });
      latestBrief("close").then((b) => { if (alive) setMdClose(b); });
    };
    const t0 = setTimeout(load, 2000);
    const id = window.setInterval(() => { if (!document.hidden) load(); }, 300_000);
    return () => { alive = false; clearTimeout(t0); window.clearInterval(id); };
  }, []);
  useEffect(() => {
    let alive = true;
    const load = () => getIntradayLive().then((d) => { if (alive) setLiveDoc(d); }).catch(() => {});
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, 60_000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);

  return { live, mdPre, mdIntra, mdClose, heat, chan, hl, pipo, ovn, rsHist, scrHist };
}
