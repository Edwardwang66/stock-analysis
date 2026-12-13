"use client";
// 个股页的辅助数据:盘前盘后报价、对比标的 K 线、价格提醒列表、浏览器标签页标题。
import { useEffect, useState } from "react";

import { getAlerts, type PriceAlert } from "@/lib/alerts";
import { getExtendedQuote, getOHLCV, type Bar, type ExtendedQuote, type Quote } from "@/lib/datasource";
import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";

import type { LoadError } from "./helpers";

/** 美股盘前/盘后报价(扩展时段才有值;30s 一刷,常规时段自动为空)。 */
export function useExtendedQuote(symbol: string): ExtendedQuote | null {
  const [ext, setExt] = useState<ExtendedQuote | null>(null);
  useEffect(() => {
    if (!symbol.startsWith("US:")) { setExt(null); return; }
    let alive = true;
    const load = () => getExtendedQuote(symbol)
      .then((e) => { if (alive) setExt(e); })
      .catch(() => { if (alive) setExt(null); });
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, 30_000);
    return () => { alive = false; window.clearInterval(id); };
  }, [symbol]);
  return ext;
}

/** 对比标的 K线:同 range/interval 拉取(走统一缓存层)。 */
export function useCompareBars(compareSym: string, range: string, interval: string): { bars: Bar[]; err: LoadError | null } {
  const [bars, setBars] = useState<Bar[]>([]);
  const [err, setErr] = useState<LoadError | null>(null);
  useEffect(() => {
    if (!compareSym) { setBars([]); setErr(null); return; }
    let alive = true;
    setErr(null);
    getOHLCV(compareSym, range, interval)
      .then((b) => { if (alive) setBars(b); })
      .catch((e: any) => { if (alive) { setBars([]); setErr({ message: e?.message || "" }); } });
    return () => { alive = false; };
  }, [compareSym, range, interval]);
  return { bars, err };
}

/** 当前标的的价格提醒;任何页面增删提醒后同步。 */
export function usePriceAlerts(symbol: string): PriceAlert[] {
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  useEffect(() => {
    const sync = () => setAlerts(getAlerts(symbol));
    sync();
    window.addEventListener("alerts-changed", sync);
    return () => window.removeEventListener("alerts-changed", sync);
  }, [symbol]);
  return alerts;
}

/** 动态页标题:股票名 + 实时价(标签页可当迷你行情看);离开页面时恢复站点标题。 */
export function useSymbolTitle(symbol: string, quote: Quote | null): void {
  const lang = useLang();
  const t = useT();
  useEffect(() => {
    const site = t("symbol.doc.site");
    const base = `${nameOf(symbol, lang)} ${symbol}`;
    document.title = quote?.price != null
      ? `${quote.price.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${quote.changePct != null ? `${quote.changePct >= 0 ? "+" : ""}${quote.changePct.toFixed(2)}%` : ""} · ${base}`
      : `${base} · ${site}`;
    return () => { document.title = site; };
  }, [symbol, quote, lang, t]);
}
