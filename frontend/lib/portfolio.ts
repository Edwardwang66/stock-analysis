// 模拟持仓(paper portfolio):localStorage 存储,行情走统一数据层实时估值。
// 无账号体系;与自选/提醒一起进 JSON 备份。
import { usdPer, type Forex } from "./forex";

export interface Holding {
  id: string;
  symbol: string;   // "US:AAPL"
  qty: number;      // 数量(可小数,支持加密)
  cost: number;     // 单位成本价
  note?: string;
  createdAt: number;
}

const KEY = "portfolio:v1";

function read(): Holding[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}
function write(list: Holding[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ignore */ }
  window.dispatchEvent(new Event("portfolio-changed"));
}

export function getHoldings(): Holding[] { return read(); }

export function addHolding(symbol: string, qty: number, cost: number, note = ""): Holding {
  const h: Holding = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    symbol: symbol.toUpperCase(), qty, cost, note, createdAt: Date.now(),
  };
  write([...read(), h]);
  return h;
}

export function removeHolding(id: string): void {
  write(read().filter((h) => h.id !== id));
}

/** 把删掉的持仓放回去(撤销删除)。 */
export function restoreHolding(h: Holding): void {
  const current = read();
  if (current.some((x) => x.id === h.id)) return;
  write([...current, h].sort((a, b) => a.createdAt - b.createdAt));
}

export function updateHolding(id: string, patch: Partial<Pick<Holding, "qty" | "cost" | "note">>): void {
  write(read().map((h) => (h.id === id ? { ...h, ...patch } : h)));
}

/**
 * 各标的占比(0–1,从大到小):折成美元再比,同一标的分几笔买的合在一起。
 * 还没报价的不算;有报价却折算不了的只要有一笔就返回 null,不给残缺的占比。
 */
export function allocation(rows: { symbol: string; currency: string; mv: number | null }[], fx: Forex | null): { symbol: string; share: number }[] | null {
  const usd = new Map<string, number>();
  for (const r of rows) if (r.mv) usd.set(r.symbol, (usd.get(r.symbol) ?? 0) + r.mv * (usdPer(fx, r.currency) ?? NaN));
  const total = [...usd.values()].reduce((a, b) => a + b, 0);
  if (Number.isNaN(total)) return null;
  return [...usd].map(([symbol, value]) => ({ symbol, share: value / total })).sort((a, b) => b.share - a.share);
}

/** 占比图例:最大的几只逐个列,其余合成一项。只多一只时直接列出来。 */
export function legend<P extends { share: number }>(parts: P[], max = 8): { shown: P[]; rest: P[]; restShare: number } {
  const n = parts.length > max + 1 ? max : parts.length;
  const rest = parts.slice(n);
  return { shown: parts.slice(0, n), rest, restShare: rest.reduce((sum, p) => sum + p.share, 0) };
}

/** 折成美元的合计。没有报价、不知道币种或没有汇率的算不进去,放在 excluded 里由界面写明。 */
export function usdTotal<R extends { currency: string; mv: number | null; costTotal: number }>(rows: R[], fx: Forex) {
  let mv = 0, cost = 0;
  const excluded: R[] = [];
  for (const r of rows) {
    const rate = usdPer(fx, r.currency);
    if (r.mv == null || rate == null) { excluded.push(r); continue; }
    mv += r.mv * rate;
    cost += r.costTotal * rate;
  }
  return { mv, cost, excluded };
}
