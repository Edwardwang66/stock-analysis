"use client";
// 行情卡片区:「全部」视图按市场分组(带开闭市状态、涨跌家数、夜盘永续),其他 tab 是单个列表。
import { useState } from "react";

import QuoteCard from "@/components/QuoteCard";
import { useLang, useT } from "@/lib/i18n";
import { marketStatus } from "@/lib/marketstatus";
import { marketLabel } from "@/lib/names";
import { useNow } from "@/lib/timefmt";
import type { NightBoard } from "@/lib/nightquotes";

import Rich from "./Rich";
import { QUOTE_ERROR_KEYS, breadth, signedPct, type MarketGroup, type QuoteError, type Quotes } from "./helpers";

interface Props {
  tab: string;
  symbols: string[];
  groups: MarketGroup[] | null;
  quotes: Quotes;
  errors: Record<string, QuoteError>;
  loading: boolean;
  night: NightBoard;
  onRetry: (symbol: string) => void;
}

const NIGHT_INDICES = ["SP500", "USTECH", "MAG7"];
const COLLAPSED = 8;       // 单一市场视图默认展开的卡片数
const COLLAPSED_ALL = 4;   // 「全部」视图每个市场默认展开的卡片数

export default function QuoteGroups({ tab, symbols, groups, quotes, errors, loading, night, onRetry }: Props) {
  const t = useT();
  const lang = useLang();
  // 开休市状态取决于当前时间和语言,挂载前(静态 HTML 与水合)不显示,之后每分钟刷新
  const mounted = useNow(60_000) > 0;
  const status = (market: string) => (mounted ? marketStatus(market, lang) : { open: false, label: "" });
  // 默认只展开前几张卡(热力图已经给了全貌),可展开全部
  const [expandedMkts, setExpandedMkts] = useState<Set<string>>(new Set());
  const renderCards = (list: string[], collapseKey?: string, limit = COLLAPSED) => {
    const isExp = !collapseKey || expandedMkts.has(collapseKey) || list.length <= limit + 2;
    const shown = isExp ? list : list.slice(0, limit);
    return (
      <>
        <div className="grid">{shown.map((s) => (
          <QuoteCard key={s} symbol={s} quote={quotes[s] ?? null} loading={loading}
            error={errors[s] ? t(QUOTE_ERROR_KEYS[errors[s]]) : undefined} onRetry={() => onRetry(s)} />
        ))}</div>
        {!isExp && (
          <button type="button" className="linklike" aria-expanded={false} style={{ margin: "10px 0 4px", fontSize: 13 }}
            onClick={() => setExpandedMkts((prev) => new Set(prev).add(collapseKey))}>
            {t("home.quotes.showAll", { n: list.length })}
          </button>
        )}
        {isExp && collapseKey && list.length > limit + 2 && expandedMkts.has(collapseKey) && (
          <button type="button" className="linklike" aria-expanded style={{ margin: "10px 0 4px", fontSize: 13 }}
            onClick={() => setExpandedMkts((prev) => { const n = new Set(prev); n.delete(collapseKey); return n; })}>
            {t("home.quotes.collapse")}
          </button>
        )}
      </>
    );
  };

  const nightLabel = (symbol: string) =>
    symbol === "SP500" ? t("home.night.sp500") : symbol === "USTECH" ? t("home.night.ustech") : "MAG7";

  if (!groups) {
    return (
      <>
        {tab !== "ALL" && status(tab).label && (
          <p className="src" style={{ margin: "0 0 8px" }}>
            <Rich text={t("home.quotes.status")} parts={{
              status: <span className={status(tab).open ? "up" : "muted"}>{status(tab).label}</span>,
            }} />
          </p>
        )}
        {renderCards(symbols, tab)}
      </>
    );
  }

  return (
    <>
      {groups.map((g) => {
        const st = status(g.mkt);
        const { rows, up, down, avg } = breadth(quotes, g.symbols);
        return (
          <div key={g.mkt}>
            <h3 className="group-title">{marketLabel(g.mkt, lang)} <span className="src">{t("home.quotes.count", { n: g.symbols.length })}</span>
              {st.label && <span className={`badge ${st.open ? "up" : "muted"}`} style={{ fontSize: 11 }}>{st.label}</span>}
              {rows > 0 && (
                <span className="src">{t("home.stats.up")} <span className="up">{up}</span> / {t("home.stats.down")} <span className="down">{down}</span>
                  {avg != null && <> · {t("home.stats.avg")} <span className={avg >= 0 ? "up" : "down"}>{signedPct(avg)}</span></>}
                  {g.mkt === "CRYPTO" ? "(24h)" : ""}
                </span>
              )}
            </h3>
            {g.mkt === "US" && night.usClosed && night.indices.length > 0 && (
              <p className="src" style={{ margin: "2px 0 8px" }}>
                🌙 {t("home.night.perps", {
                  items: night.indices.filter((x) => NIGHT_INDICES.includes(x.symbol))
                    .map((x) => `${nightLabel(x.symbol)} ${x.chg24h != null ? signedPct(x.chg24h * 100) : "—"}`)
                    .join(" · "),
                })}
              </p>
            )}
            {renderCards(g.symbols, g.mkt, COLLAPSED_ALL)}
          </div>
        );
      })}
    </>
  );
}
