// 价格提醒(纯前端:localStorage 存储,首页与提醒页打开时轮询检查,零后端成本)。
// 一次性触发:命中后标记 triggered,不重复打扰;可手动删除/重设。

import { getQuotes } from "./datasource";
import { getLang, translate } from "./i18n";
import { nameOf } from "./markets";
import { marketStatus } from "./marketstatus";
import { getNightBoard } from "./nightquotes";

export interface PriceAlert {
  id: string;
  symbol: string;
  dir: "above" | "below";   // 价格 ≥ / ≤ 目标时触发
  target: number;
  createdAt: number;
  triggeredAt: number | null;
  triggeredPrice?: number;
}

const KEY = "alerts:v1";

function read(): PriceAlert[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}
function write(list: PriceAlert[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ignore */ }
  window.dispatchEvent(new Event("alerts-changed"));
}

export function getAlerts(symbol?: string): PriceAlert[] {
  const all = read();
  return symbol ? all.filter((a) => a.symbol === symbol) : all;
}

/** 取一批标的的现价,拿到一只就回调一只,取不到的不回调。闭市且有永续映射的用夜盘价(夜里突破也能报)。
 *  新建和检查必须用同一个价:按收盘价定的方向,拿夜盘价去查可能一存下就触发。 */
async function eachPrice(symbols: string[], onPrice: (symbol: string, price: number) => void): Promise<void> {
  const night = await getNightBoard();
  const byQuote: string[] = [];
  for (const symbol of symbols) {
    const nq = night.map[symbol];
    if (nq && !marketStatus(symbol.split(":")[0]).open) onPrice(symbol, nq.mark);
    else byQuote.push(symbol);
  }
  await getQuotes(byQuote, (q) => onPrice(q.symbol, q.price));
}

/** 新建提醒:目标低于现价是「跌到」,否则是「涨到」。取不到现价就定不了方向,不保存,返回 null。 */
export async function createAlert(symbol: string, target: number): Promise<PriceAlert | null> {
  let price = null as number | null;
  await eachPrice([symbol], (_, p) => { price = p; });
  if (price == null) return null;
  const a: PriceAlert = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    symbol, dir: target < price ? "below" : "above", target,
    createdAt: Date.now(), triggeredAt: null,
  };
  write([...read(), a]);
  return a;
}

export function removeAlert(id: string): void {
  write(read().filter((a) => a.id !== id));
}

/** 清掉已触发的提醒,返回被清掉的那些(给「撤销」用)。 */
export function clearTriggered(): PriceAlert[] {
  const all = read();
  write(all.filter((a) => !a.triggeredAt));
  return all.filter((a) => a.triggeredAt);
}

/** 把删掉的提醒放回去(撤销删除);已存在的 id 不重复添加,顺序按创建时间。 */
export function restoreAlerts(items: PriceAlert[]): void {
  const current = read();
  const ids = new Set(current.map((a) => a.id));
  write([...current, ...items.filter((a) => !ids.has(a.id))].sort((a, b) => a.createdAt - b.createdAt));
}

/** 用最新报价检查所有未触发提醒;返回本轮新触发的。 */
function checkAlerts(prices: Record<string, number | null | undefined>): PriceAlert[] {
  const list = read();
  const fired: PriceAlert[] = [];
  for (const a of list) {
    if (a.triggeredAt) continue;
    const p = prices[a.symbol];
    if (p == null) continue;
    if ((a.dir === "above" && p >= a.target) || (a.dir === "below" && p <= a.target)) {
      a.triggeredAt = Date.now();
      a.triggeredPrice = p;
      fired.push(a);
    }
  }
  if (fired.length) write(list);
  return fired;
}

/** 给未触发的提醒查一轮价,命中的发浏览器通知并回调。首页与提醒页共用。
 *  报价到一只查一只:有一只迟迟取不到时,其余的不必陪它等到超时。 */
export async function pollAlerts(onFired?: (fired: PriceAlert[]) => void): Promise<void> {
  const symbols = Array.from(new Set(read().filter((a) => !a.triggeredAt).map((a) => a.symbol)));
  if (!symbols.length) return;
  await eachPrice(symbols, (symbol, price) => {
    const fired = checkAlerts({ [symbol]: price });
    if (!fired.length) return;
    notify(fired);
    onFired?.(fired);
  });
}

/** 浏览器通知(用户允许时);失败静默,页内横幅兜底。 */
function notify(fired: PriceAlert[]): void {
  if (typeof Notification === "undefined") return;
  const lang = getLang();
  const send = () => fired.forEach((a) => {
    try {
      new Notification(`${nameOf(a.symbol, lang)} ${a.dir === "above" ? "≥" : "≤"} ${a.target}`, {
        body: translate(lang, "analysis.alerts.notifyBody", { price: a.triggeredPrice ?? "", symbol: a.symbol }),
      });
    } catch { /* ignore */ }
  });
  if (Notification.permission === "granted") send();
  else if (Notification.permission !== "denied") {
    Notification.requestPermission().then((p) => { if (p === "granted") send(); }).catch(() => {});
  }
}
