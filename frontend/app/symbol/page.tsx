"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";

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
import { INTERVAL_KEYS, RANGES, splitSlot, usableRange, type IntervalKey, type RangeKey } from "@/components/symbol/helpers";
import IndicatorTable from "@/components/symbol/IndicatorTable";
import PeerLinks from "@/components/symbol/PeerLinks";
import Range52 from "@/components/symbol/Range52";
import SymbolHeader from "@/components/symbol/SymbolHeader";
import { useSymbolData } from "@/components/symbol/useSymbolData";
import { useCompareBars, useExtendedQuote, usePriceAlerts, useSymbolTitle } from "@/components/symbol/useSymbolExtras";
import { useT } from "@/lib/i18n";
import { normalizeSymbol } from "@/lib/symbols";
import { useUrlState } from "@/lib/urlState";
import SectionNav, { type SectionItem } from "@/components/ui/SectionNav";
import { LoadingState } from "@/components/ui/State";

function SymbolView() {
  const t = useT();
  const params = useSearchParams();
  // 地址里不带市场前缀的代码(?s=AAPL)也能打开:按代码形态补上市场
  const raw = params.get("s") || "US:AAPL";
  const symbol = normalizeSymbol(raw) ?? raw.toUpperCase();
  // 图表视图写进地址栏(?i=1wk&r=1y&cmp=US:MSFT);周期和区间还记在 localStorage,换一只股票时沿用
  const [savedRange, setRange] = useUrlState<RangeKey>("r", "2y", { allowed: RANGES, storageKey: "symbol:range" });
  const [interval, setInterval] = useUrlState<IntervalKey>("i", "1d", { allowed: INTERVAL_KEYS, storageKey: "symbol:interval" });
  const range = usableRange(symbol, interval, savedRange);
  const [compareSym, setCompareSym] = useUrlState<string>("cmp", "");

  const { bars, quote, an, err, loading } = useSymbolData(symbol, range, interval);
  const compare = useCompareBars(compareSym, range, interval);
  const alerts = usePriceAlerts(symbol);
  const ext = useExtendedQuote(symbol);
  useSymbolTitle(symbol, quote);

  const ind = an?.indicators ?? {};
  const sections = useMemo<SectionItem[]>(() => [
    { id: "chart", label: t("symbol.nav.chart") },
    { id: "note", label: t("symbol.nav.note") },
    { id: "verdict", label: t("symbol.nav.verdict") },
    { id: "chan", label: t("symbol.nav.chan") },
    { id: "flow", label: t("symbol.nav.flow") },
    { id: "fundamentals", label: t("symbol.nav.fundamentals") },
    { id: "news", label: t("symbol.nav.news") },
    { id: "indicators", label: t("symbol.nav.indicators") },
  ], [t]);
  const [disclaimerBefore, disclaimerAfter] = splitSlot(t("symbol.disclaimer.text"), "strong");

  return (
    <div className="container">
      <SymbolHeader symbol={symbol} quote={quote} />

      {ext && <ExtQuoteBar ext={ext} />}

      {err && <div className="err">{t("symbol.error.load", { message: err.message || t("state.failed") })}</div>}

      <SectionNav label={t("symbol.nav.label")} items={sections} />

      <ChartSection
        symbol={symbol} range={range} interval={interval} onRange={setRange} onInterval={setInterval}
        bars={bars} loading={loading}
        compareSym={compareSym} onCompareSym={setCompareSym} compareBars={compare.bars} compareErr={compare.err}
      />

      <AlertBar symbol={symbol} price={quote?.price ?? null} alerts={alerts} />

      {/* 每日 AI 解读与技术结论放在图表后面:先看图,再看解读 */}
      <div id="note" className="anchor"><AINote symbol={symbol} /></div>

      {an && (
        <div id="verdict" className="anchor">
          <AnalysisVerdict an={an} />
          {ind.high_52w != null && ind.low_52w != null && quote?.price != null && (
            <Range52 high={ind.high_52w} low={ind.low_52w} price={quote.price} newlyListed={an.newlyListed} />
          )}
        </div>
      )}

      {/* 缠论面板:背驰度、当前结构、买卖点历史 */}
      <div id="chan" className="anchor">
        <ChanPanel bars={bars} />
        {an && bars.length >= 8 && <ChanNote bars={bars} />}
      </div>

      {/* 富途式看板:主力资金 + 筹码分布 + 基本面(指数无个股微观结构,不展示) */}
      {!symbol.startsWith("IDX:") && (
        <>
          <div id="flow" className="anchor">
            <MoneyFlow symbol={symbol} />
            {!loading && bars.length > 10 && <Chips bars={bars} price={quote?.price ?? an?.price ?? null} />}
          </div>
          <Fundamentals symbol={symbol} />
        </>
      )}

      {/* 相关新闻(Yahoo RSS,失败自隐藏) */}
      <div id="news" className="anchor"><News symbol={symbol} /></div>

      {an && <div id="indicators" className="anchor"><IndicatorTable ind={ind} /></div>}

      <PeerLinks symbol={symbol} />

      <div className="disclaimer">{disclaimerBefore}<strong>{t("symbol.disclaimer.strong")}</strong>{disclaimerAfter}</div>
    </div>
  );
}

export default function SymbolPage() {
  const t = useT();
  return (
    <Suspense fallback={<div className="container"><LoadingState rows={3} /></div>}>
      <SymbolView />
    </Suspense>
  );
}
