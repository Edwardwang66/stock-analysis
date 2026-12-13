"use client";
// 总览页的辅助数据:首屏之后错峰加载或轮询的 feed。
import { useEffect, useState } from "react";

import {
  getAnalysisMd, getChanStats, getCryptoState, getEventHeat, getIntradayLive, getOvernight, getPreipoHistory,
  getRsHistory, getScreenerHistory,
  type CryptoState, type EventHeatDoc, type IntradayDoc, type OvernightDoc,
} from "@/lib/feed";

export interface ChanActive { symbol: string; kind: string; price: number }
export interface PreipoMarks { at: string; marks: Record<string, number> }
export interface RsHistDay { date: string; rs: Record<string, number> }
export interface ScreenerDay { date: string; items: { symbol: string }[] }

export function useDeskFeeds() {
  // 盘中机器流(live 分支,60s 轮询;非交易时段自动为 null)
  const [live, setLiveDoc] = useState<IntradayDoc | null>(null);
  // OpenClaw 三报告状态(盘前/盘中滚动/收盘前;5 分钟轮询)
  const [mdPre, setMdPre] = useState<string | null>(null);
  const [mdIntra, setMdIntra] = useState<string | null>(null);
  const [mdClose, setMdClose] = useState<string | null>(null);
  const [heat, setHeat] = useState<EventHeatDoc | null>(null);
  useEffect(() => { const t = setTimeout(() => getEventHeat().then(setHeat).catch(() => {}), 1500); return () => clearTimeout(t); }, []);
  const [chanA, setChanA] = useState<ChanActive[]>([]);
  useEffect(() => { const t = setTimeout(() => getChanStats().then((d) => setChanA(d?.active ?? [])).catch(() => {}), 1800); return () => clearTimeout(t); }, []);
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
    const d = new Date().toISOString().slice(0, 10);
    const load = () => {
      getAnalysisMd("premarket", d).then((t) => { if (alive) setMdPre(t); });
      getAnalysisMd("intraday", d).then((t) => { if (alive) setMdIntra(t); });
      getAnalysisMd("close", d).then((t) => { if (alive) setMdClose(t); });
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

  return { live, mdPre, mdIntra, mdClose, heat, chanA, hl, pipo, ovn, rsHist, scrHist };
}
