"use client";
// 个股页主数据:K线 + 报价首次加载、实时价跟随、规则化技术分析。
import { useEffect, useMemo, useState } from "react";

import { analyze, type Analysis, type BarView } from "@/lib/analysis";
import { getOHLCV, getQuote, type Bar, type Quote } from "@/lib/datasource";
import { useLang } from "@/lib/i18n";
import { subscribeCryptoLive } from "@/lib/livePrice";

import { followsLivePrice, patchLastBar, withLivePrice, type LoadError } from "./helpers";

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
    if (symbol.startsWith("CRYPTO:")) {
      return subscribeCryptoLive([symbol], (q) => {
        setQuote(q);
        if (q.price != null && followsLivePrice(interval)) setBars((prev) => patchLastBar(prev, q.price));
      });
    }
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const q = await getQuote(symbol);
        setQuote(q);
        if (q?.price != null && followsLivePrice(interval)) setBars((prev) => patchLastBar(prev, q.price));
      } catch { /* 单次失败忽略,下一轮再试 */ }
    }, 5_000);
    return () => window.clearInterval(id);
  }, [symbol, interval]);

  useEffect(() => {
    let alive = true;
    setLoading(true); setErr(null);
    (async () => {
      try {
        const [b, q] = await Promise.all([getOHLCV(symbol, range, interval), getQuote(symbol)]);
        if (!alive) return;
        // 日/周线:用实时报价修正最后一根 bar,保证页头价格、K线末根与指标同源一致
        if (b.length && q?.price != null && followsLivePrice(interval)) {
          b[b.length - 1] = withLivePrice(b[b.length - 1], q.price);
        }
        setBars(b); setQuote(q); setLoaded({ bars: b, view: { interval, range } }); setLoading(false);
      } catch (e: any) {
        if (alive) { setErr({ message: e?.message || "" }); setLoading(false); }
      }
    })();
    return () => { alive = false; };
  }, [symbol, range, interval]);

  // 分析结论里的文字随语言变化,切换语言时重算
  const an = useMemo(() => (loaded ? analyze(loaded.bars, lang, loaded.view) : null), [loaded, lang]);

  return { bars, quote, an, err, loading };
}
