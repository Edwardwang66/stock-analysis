"use client";
// 个股页页头:名称、夜盘永续徽章、自选按钮、实时报价。
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Icon } from "@/components/shell/icons";
import { canGoBack } from "@/lib/navHistory";

import type { Quote } from "@/lib/datasource";
import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import { marketStatus } from "@/lib/marketstatus";
import { useNightQuotes } from "@/lib/nightquotes";
import { inWatchlist, toggleWatchlist } from "@/lib/watchlist";

import { fmt } from "./helpers";

/** 所在市场休市且有对应 Hyperliquid 永续时,显示夜盘价与 24h 涨跌。 */
function NightBadge({ symbol }: { symbol: string }) {
  const t = useT();
  const night = useNightQuotes();
  const nq = night.map[symbol];
  if (!nq || marketStatus(symbol.split(":")[0]).open) return null;
  const funding = nq.fundingApr != null ? (nq.fundingApr * 100).toFixed(0) + "%" : "—";
  return (
    <span className="badge" title={t("symbol.header.nightTitle", { symbol: nq.hlSymbol, funding })}
      style={{ marginLeft: 10, fontSize: 12, color: (nq.chg24h ?? 0) >= 0 ? "var(--up)" : "var(--down)" }}>
      🌙 {t("symbol.header.night", { price: nq.mark.toLocaleString(undefined, { maximumFractionDigits: 2 }) })}
      {nq.chg24h != null && ` ${nq.chg24h >= 0 ? "+" : ""}${(nq.chg24h * 100).toFixed(2)}% (24h)`}
    </span>
  );
}

export default function SymbolHeader({ symbol, quote }: { symbol: string; quote: Quote | null }) {
  const lang = useLang();
  const t = useT();
  const router = useRouter();
  const [starred, setStarred] = useState(false);
  useEffect(() => { setStarred(inWatchlist(symbol)); }, [symbol]);

  const crypto = symbol.startsWith("CRYPTO:");
  const dir = quote && quote.changePct != null ? (quote.changePct >= 0 ? "up" : "down") : "muted";

  // 从哪来回哪去:站内点进来的就后退(上一页的筛选和滚动位置都在),直接打开链接进来的回首页
  const back = () => {
    if (canGoBack()) router.back();
    else router.push("/");
  };

  return (
    <>
      <div className="symbol-head">
        <button type="button" className="icon-btn" onClick={back} aria-label={t("symbol.header.back")} title={t("symbol.header.back")}>
          <Icon name="chevron" style={{ transform: "rotate(180deg)" }} />
        </button>
        <h1>{nameOf(symbol, lang)}</h1>
        <span className="muted symbol-code">{symbol}</span>
        {quote && (
          <span className="symbol-quote">
            <span className={`price ${dir}`}>{fmt(quote.price)}</span>
            <span className={dir}>
              {quote.change != null ? `${quote.change >= 0 ? "+" : ""}${fmt(quote.change)} ` : ""}
              {quote.changePct != null ? `${quote.changePct >= 0 ? "+" : ""}${quote.changePct.toFixed(2)}%` : ""}
            </span>
          </span>
        )}
        <button type="button" className={starred ? "btn btn-sm symbol-watch" : "btn subtle btn-sm symbol-watch"} aria-pressed={starred}
          aria-label={starred ? t("symbol.header.watching") : t("symbol.header.watch")}
          onClick={() => { toggleWatchlist(symbol); setStarred(inWatchlist(symbol)); }}>
          <span aria-hidden="true">{starred ? "★" : "☆"}</span>
          <span className="symbol-watch-label">{starred ? t("symbol.header.watching") : t("symbol.header.watch")}</span>
        </button>
      </div>
      <div className="symbol-sub">
        <NightBadge symbol={symbol} />
        {quote && (
          <>
            <span className="muted">
              {t(crypto ? "symbol.header.h24Range" : "symbol.header.dayRange", { high: fmt(quote.high), low: fmt(quote.low) })}
              {!crypto && quote.change != null && quote.price != null && ` · ${t("symbol.header.prevClose", { price: fmt(quote.price - quote.change) })}`}
            </span>
            <span className="muted">{quote.currency} · {t("symbol.header.source")} {quote.source}</span>
          </>
        )}
      </div>
    </>
  );
}
