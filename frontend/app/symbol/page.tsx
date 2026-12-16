"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import AINote from "@/components/AINote";
import ChanPanel from "@/components/ChanPanel";
import Chips from "@/components/Chips";
import Fundamentals from "@/components/Fundamentals";
import MoneyFlow from "@/components/MoneyFlow";
import News from "@/components/News";
import AlertBar from "@/components/symbol/AlertBar";
import AnalysisVerdict from "@/components/symbol/AnalysisVerdict";
import ChanNote from "@/components/symbol/ChanNote";
import ChartSection from "@/components/symbol/ChartSection";
import ExtQuoteBar from "@/components/symbol/ExtQuoteBar";
import { splitSlot } from "@/components/symbol/helpers";
import IndicatorTable from "@/components/symbol/IndicatorTable";
import PeerLinks from "@/components/symbol/PeerLinks";
import Range52 from "@/components/symbol/Range52";
import SymbolHeader from "@/components/symbol/SymbolHeader";
import { useSymbolData } from "@/components/symbol/useSymbolData";
import { useCompareBars, useExtendedQuote, usePriceAlerts, useSymbolTitle } from "@/components/symbol/useSymbolExtras";
import { useT } from "@/lib/i18n";
import { normalizeSymbol } from "@/lib/symbols";

function SymbolView() {
  const t = useT();
  const params = useSearchParams();
  // 地址里不带市场前缀的代码(?s=AAPL)也能打开:按代码形态补上市场
  const raw = params.get("s") || "US:AAPL";
  const symbol = normalizeSymbol(raw) ?? raw.toUpperCase();
  const [range, setRange] = useState("2y");
  const [interval, setInterval] = useState("1d");
  const [compareSym, setCompareSym] = useState("");

  const { bars, quote, an, err, loading } = useSymbolData(symbol, range, interval);
  const compare = useCompareBars(compareSym, range, interval);
  const alerts = usePriceAlerts(symbol);
  const ext = useExtendedQuote(symbol);
  useSymbolTitle(symbol, quote);

  const ind = an?.indicators ?? {};
  const [disclaimerBefore, disclaimerAfter] = splitSlot(t("symbol.disclaimer.text"), "strong");

  return (
    <div className="container">
      <SymbolHeader symbol={symbol} quote={quote} />

      {ext && <ExtQuoteBar ext={ext} />}

      {err && <div className="err">{t("symbol.error.load", { message: err.message || t("state.failed") })}</div>}

      <AlertBar symbol={symbol} price={quote?.price ?? null} alerts={alerts} />

      <ChartSection
        symbol={symbol} range={range} interval={interval} onRange={setRange} onInterval={setInterval}
        bars={bars} loading={loading}
        compareSym={compareSym} onCompareSym={setCompareSym} compareBars={compare.bars} compareErr={compare.err}
      />

      {/* 缠论面板:背驰度、当前结构、买卖点历史 */}
      <ChanPanel bars={bars} />

      <PeerLinks symbol={symbol} />

      {/* 每日 AI 解读(无数据自隐藏) */}
      <AINote symbol={symbol} />

      {/* 相关新闻(Yahoo RSS,失败自隐藏) */}
      <News symbol={symbol} />

      {/* 富途式看板:主力资金 + 筹码分布 + 基本面(指数无个股微观结构,不展示) */}
      {!symbol.startsWith("IDX:") && (
        <>
          <MoneyFlow symbol={symbol} />
          {!loading && bars.length > 10 && <Chips bars={bars} price={quote?.price ?? an?.price ?? null} />}
          <Fundamentals symbol={symbol} />
        </>
      )}

      {an && (
        <>
          <AnalysisVerdict an={an} />
          {ind.high_52w != null && ind.low_52w != null && quote?.price != null && (
            <Range52 high={ind.high_52w} low={ind.low_52w} price={quote.price} />
          )}
          {bars.length >= 8 && <ChanNote bars={bars} />}
          <IndicatorTable ind={ind} />
        </>
      )}

      <div className="disclaimer">{disclaimerBefore}<strong>{t("symbol.disclaimer.strong")}</strong>{disclaimerAfter}</div>
    </div>
  );
}

export default function SymbolPage() {
  const t = useT();
  return (
    <Suspense fallback={<div className="container"><div className="loading">{t("state.loading")}</div></div>}>
      <SymbolView />
    </Suspense>
  );
}
