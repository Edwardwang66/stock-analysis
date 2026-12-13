"use client";
// 情报看板的数据加载:进页面拉一次,之后每 5 分钟刷新。
import { useEffect, useState } from "react";

import {
  getCryptoState, getFundHoldings, getResearchBrief, getHealth, getIndex, getSignals, getMarket, getFactory, getMarketHistory, getReport,
  type CryptoState, type FeedHealth, type ResearchBrief, type FeedIndex, type FundHoldings, type Signals, type MarketState, type FactoryStore, type FullReport, type MarketSnapshot,
} from "@/lib/feed";

export interface IntelData {
  idx: FeedIndex | null;
  sig: Signals | null;
  mkt: MarketState | null;
  fac: FactoryStore | null;
  /** 最新一份报告的全文 */
  rep: FullReport | null;
  hist: MarketSnapshot[];
  fund: FundHoldings | null;
  health: FeedHealth | null;
  hl: CryptoState | null;
  research: ResearchBrief | null;
  /** index.json 远端与捆绑快照都没拿到 */
  failed: boolean;
  load: () => Promise<void>;
}

export function useIntelData(): IntelData {
  const [idx, setIdx] = useState<FeedIndex | null>(null);
  const [sig, setSig] = useState<Signals | null>(null);
  const [mkt, setMkt] = useState<MarketState | null>(null);
  const [fac, setFac] = useState<FactoryStore | null>(null);
  const [rep, setRep] = useState<FullReport | null>(null);
  const [hist, setHist] = useState<MarketSnapshot[]>([]);
  const [fund, setFund] = useState<FundHoldings | null>(null);
  const [health, setHealth] = useState<FeedHealth | null>(null);
  const [hl, setHl] = useState<CryptoState | null>(null);
  const [research, setResearch] = useState<ResearchBrief | null>(null);
  const [failed, setFailed] = useState(false);

  async function load() {
    const i = await getIndex();
    if (!i) { setFailed(true); return; }
    setIdx(i); setFailed(false);
    setSig(await getSignals()); setMkt(await getMarket()); setFac(await getFactory());
    setHist((await getMarketHistory()) ?? []);
    setFund(await getFundHoldings("situational-awareness"));
    setHealth(await getHealth());
    setHl(await getCryptoState());
    setResearch(await getResearchBrief());
    if (i.latest.report) setRep(await getReport(i.latest.report));
  }
  useEffect(() => { load(); const t = setInterval(load, 5 * 60 * 1000); return () => clearInterval(t); }, []);

  return { idx, sig, mkt, fac, rep, hist, fund, health, hl, research, failed, load };
}
