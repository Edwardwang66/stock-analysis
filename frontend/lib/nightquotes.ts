"use client";
// 🌙 HIP-3 夜盘报价层:美股非交易时段,用 Hyperliquid 永续(24/7)补全全站看板。
// 实证(Cycle8 研究,6 组):盘前永续较昨收的变动 vs 正股开盘跳空,相关平均 0.965,方向命中 84%–96%、平均 91%。
// 口径:chg24h 为 24 小时滚动涨跌(非「相对昨收」);「隐含跳空」= mark/正股最新价 − 1。
// 映射原则:正股以 feed 里的 listing 为准(对照表只有 hyperliquid_monitor.py 里那一份);指数点位口径不同,只在专门 UI 展示,不冒充正股价。
import { useEffect, useState } from "react";
import { getQuotes, type Quote } from "./datasource";
import { getCryptoState, type CryptoState, type HlAsset } from "./feed";
import { marketStatus } from "./marketstatus";

export interface NightQuote {
  mark: number; chg24h: number | null; fundingApr: number | null;
  volUsd: number | null; hlSymbol: string;
}
export interface NightBoard {
  /** 本站 symbol → 夜盘永续(仅个股/可直映射 ETF) */
  map: Record<string, NightQuote>;
  /** 指数永续(SP500/XYZ100 等,独立口径) */
  indices: HlAsset[];
  updatedAt: string | null;
  /** 美股当前是否处于非交易时段(夜盘层是否激活) */
  usClosed: boolean;
}

const EMPTY: NightBoard = { map: {}, indices: [], updatedAt: null, usClosed: false };

// 模块级共享缓存(全站所有组件共用一次取数;3 分钟刷新,单飞防并发)
let _cache: { data: CryptoState | null; ts: number } = { data: null, ts: 0 };
let _inflight: Promise<CryptoState | null> | null = null;
const TTL = 180_000;
/** 永续监控每 2 小时跑一次;标记价比这还旧,说明至少漏跑了一次,不再当夜盘价用。 */
const MAX_AGE = 4.5 * 3600_000;

async function fetchShared(): Promise<CryptoState | null> {
  if (Date.now() - _cache.ts < TTL && _cache.data) return _cache.data;
  if (!_inflight) {
    _inflight = getCryptoState()
      .then((d) => { _cache = { data: d, ts: Date.now() }; return d; })
      .finally(() => { _inflight = null; });
  }
  return _inflight;
}

/** ⚠️ 只收美股正股:HL 永续 mark 是美元,而 KR:000660(SK海力士)等报价是当地货币(韩元,数百万量级)。
 *  跨币种直接相除会算出 ≈-99.9% 的假跳空,并污染持仓页夜盘市值与闭市提醒(曾因 SKHX→KR:000660 三个页面同时错数)。 */
export function build(d: CryptoState | null, now = Date.now()): Omit<NightBoard, "usClosed"> {
  const updatedAt = d?.equity_perps?.at ?? d?.updated_at ?? null;
  if (!d?.equity_perps || now - Date.parse(updatedAt ?? "") > MAX_AGE) return { map: {}, indices: [], updatedAt };
  const map: Record<string, NightQuote> = {};
  for (const x of d.equity_perps.stocks ?? []) {
    if (!x.listing?.startsWith("US:") || x.mark == null) continue;
    map[x.listing] = { mark: x.mark, chg24h: x.chg24h ?? null, fundingApr: x.funding_apr ?? null,
                       volUsd: x.vol24h_usd ?? null, hlSymbol: x.symbol };
  }
  return { map, indices: d.equity_perps.indices ?? [], updatedAt };
}

/** 隐含跳空(小数):夜盘永续相对正股上一收盘的涨跌。lastClose 传正股最新价,休市时它就是上一收盘。
 *  没有正股价,或两边不在同一量级(拆股当天常有一边还没换算)时返回 null;界限与 premarket_pack.py 相同。 */
export function nightGap(nq: { mark: number }, lastClose: number | null | undefined): number | null {
  const ratio = nq.mark / (lastClose || NaN);
  return ratio > 0.6 && ratio < 1.6 ? ratio - 1 : null;
}

/** 有永续的正股不一定在页面的标的池里(如杠杆 ETF),收盘价在这里单独取。 */
export function useStockQuotes(symbols: string[]): Record<string, Quote> {
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const key = symbols.join();
  useEffect(() => {
    if (!key) return;
    let alive = true;
    getQuotes(key.split(",")).then((q) => { if (alive) setQuotes(q); }).catch(() => {});
    return () => { alive = false; };
  }, [key]);
  return quotes;
}

/** 当前的夜盘板:美股闭市时 map 才有意义;开市时各处应展示正股实价。 */
export async function getNightBoard(): Promise<NightBoard> {
  const usClosed = !marketStatus("US").open;
  return { ...build(await fetchShared()), usClosed };
}

/** 全站夜盘 hook,每分钟更新一次。 */
export function useNightQuotes(): NightBoard {
  const [board, setBoard] = useState<NightBoard>(EMPTY);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const next = await getNightBoard();
      if (alive) setBoard(next);
    };
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, 60_000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);
  return board;
}
