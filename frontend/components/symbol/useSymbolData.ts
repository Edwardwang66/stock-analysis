"use client";
// 个股页主数据:K线 + 报价首次加载、实时价跟随、规则化技术分析。
import { useEffect, useMemo, useState } from "react";

import { analyze, type Analysis, type BarView } from "@/lib/analysis";
import { getOHLCV, getQuote, type Bar, type Quote } from "@/lib/datasource";
import { useLang } from "@/lib/i18n";
import { subscribeCryptoLive } from "@/lib/livePrice";

import { followsLivePrice, patchLastBar, quoteVsBar, type LoadError } from "./helpers";

export interface SymbolData {
  bars: Bar[];
  quote: Quote | null;
  an: Analysis | null;
  err: LoadError | null;
  loading: boolean;
}

export function useSymbolData(symbol: string, range: string, interval: string): SymbolData {
  const lang = useLang();
  const [bars, setBars] = useState<Bar[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  // 分析只用加载完成那一刻的 K 线(连同它的周期与区间),之后的实时跟价不重算
  const [loaded, setLoaded] = useState<{ bars: Bar[]; view: BarView } | null>(null);
  const [err, setErr] = useState<LoadError | null>(null);
  const [loading, setLoading] = useState(true);

  // 实时价:加密走 Binance WebSocket(~1s 推送,零轮询延迟);股票 5s 短轮询
  //(免费股票源本身有交易所级延迟,这是免费数据的物理上限,UI 如实标注)
  useEffect(() => {
    const follow = (q: Quote) => {
      setQuote(q);
      setBars((prev) => patchLastBar(prev, q, interval));
    };
    if (symbol.startsWith("CRYPTO:")) return subscribeCryptoLive([symbol], follow);
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      try { follow(await getQuote(symbol)); } catch { /* 单次失败忽略,下一轮再试 */ }
    }, 5_000);
    return () => window.clearInterval(id);
  }, [symbol, interval]);

  useEffect(() => {
    let alive = true;
    setLoading(true); setErr(null);
    (async () => {
      try {
        const [raw, q] = await Promise.all([getOHLCV(symbol, range, interval), getQuote(symbol)]);
        if (!alive) return;
        // 日/周线:用实时报价修正最后一根 bar,保证页头价格、K线末根与指标同源一致
        const b = patchLastBar(raw, q, interval);
        setBars(b); setQuote(q); setLoaded({ bars: b, view: { interval, range } }); setLoading(false);
      } catch (e: any) {
        if (alive) { setErr({ message: e?.message || "" }); setLoading(false); }
      }
    })();
    return () => { alive = false; };
  }, [symbol, range, interval]);

  // 页面开着跨过开盘:报价已是新的一天(周线:新的一周),末根还停在上一个,重新拉 K 线。
  // 本地缓存的 K 线 5 分钟内可能还没有新的一根,报价每更新一次就再试一次
  const last = bars[bars.length - 1];
  useEffect(() => {
    if (!loaded || !quote || !last) return;
    const { view } = loaded;
    if (!followsLivePrice(view.interval) || quoteVsBar(last, quote, view.interval) <= 0) return;
    let alive = true;
    getOHLCV(symbol, view.range, view.interval).then((raw) => {
      if (!alive || !raw.length || raw[raw.length - 1].time <= last.time) return;
      const b = patchLastBar(raw, quote, view.interval);
      setBars(b); setLoaded({ bars: b, view });
    }, () => { /* 拉不到就等下一次报价 */ });
    return () => { alive = false; };
  }, [symbol, loaded, last, quote]);

  // 分析结论里的文字随语言变化,切换语言时重算
  const an = useMemo(() => (loaded ? analyze(loaded.bars, lang, loaded.view) : null), [loaded, lang]);

  return { bars, quote, an, err, loading };
}
