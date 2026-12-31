"use client";
// 首页的三条异动条:盘中事件、夜盘异动、今日强弱。
import Link from "next/link";
import { useEffect, useState } from "react";

import { getQuotes, type Quote } from "@/lib/datasource";
import type { IntradayDoc } from "@/lib/feed";
import { eventText } from "@/lib/feedText";
import { useLang, useT, type Key } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import { nightGap, type NightBoard } from "@/lib/nightquotes";

import { signedPct, type Movers, type Quotes } from "./helpers";

const symbolHref = (symbol: string) => `/symbol/?s=${encodeURIComponent(symbol)}`;

// 盘中 feed 的事件类型是与 Python 任务约定的中文标识,展示时换成当前语言
const EVENT_KEYS: Record<string, Key> = { 异动: "home.live.move", 新高: "home.live.high", 新低: "home.live.low" }; // i18n-ignore: feed 事件类型

export function LiveTicker({ events }: { events: IntradayDoc["events"] }) {
  const t = useT();
  const lang = useLang();
  return (
    <div className="movers">
      <span className="src">⚡ {t("home.live.title")}</span>
      {events.slice(0, 6).map((e, i) => (
        <Link key={i} href={symbolHref(e.symbol)}
          className={`mover ${e.type === "新低" ? "down" : e.type === "新高" ? "up" : ""}`}>{/* i18n-ignore: feed 事件类型 */}
          {EVENT_KEYS[e.type] ? t(EVENT_KEYS[e.type]) : e.type} {nameOf(e.symbol, lang)} {e.kind === "move" && e.value != null ? `${e.value >= 0 ? "+" : ""}${e.value.toFixed(2)}%` : e.kind ? eventText(t, e) : e.detail.replace("5分钟 ", "")}{/* i18n-ignore: 旧数据没有 kind,去掉中文前缀 */}
        </Link>
      ))}
      <Link href="/desk/" className="src c-accent">{t("home.live.all")} →</Link>
    </div>
  );
}

/** 夜盘价较正股上一收盘变动 3% 以上的标的(与盘前要素同一条线),按幅度取前 6;没有则不渲染。 */
export function NightMovers({ night }: { night: NightBoard }) {
  const t = useT();
  const lang = useLang();
  // 有永续的标的不一定在页面上(如杠杆 ETF),正股收盘价在这里单独取
  const [quotes, setQuotes] = useState<Quotes>({});
  const symbols = Object.keys(night.map).join();
  useEffect(() => {
    let alive = true;
    getQuotes(symbols.split(",")).then((q) => { if (alive) setQuotes(q); }).catch(() => {});
    return () => { alive = false; };
  }, [symbols]);
  const movers = Object.entries(night.map)
    .map(([sym, nq]) => ({ sym, gap: nightGap(nq, quotes[sym]?.price) ?? 0 }))
    .filter((m) => Math.abs(m.gap) >= 0.03)
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
    .slice(0, 6);
  if (!movers.length) return null;
  return (
    <div className="movers">
      <span className="src">🌙 {t("home.night.movers")}</span>
      {movers.map(({ sym, gap }) => (
        <Link key={sym} href={symbolHref(sym)} className={`mover ${gap >= 0 ? "up" : "down"}`}>
          {nameOf(sym, lang)} {gap >= 0 ? "+" : ""}{(gap * 100).toFixed(1)}%
        </Link>
      ))}
      <span className="src">{t("home.night.source")}</span>
      <Link href="/desk/" className="src c-accent">{t("home.live.all")} →</Link>
    </div>
  );
}

function MoverLink({ q }: { q: Quote }) {
  const lang = useLang();
  const pct = q.changePct ?? 0;
  return (
    <Link href={symbolHref(q.symbol)} className={`mover ${pct >= 0 ? "up" : "down"}`}>
      {nameOf(q.symbol, lang)} {signedPct(pct)}
    </Link>
  );
}

export function TodayMovers({ movers }: { movers: Movers }) {
  const t = useT();
  return (
    <div className="movers">
      <span className="src">{t("home.movers.title")}</span>
      {/* 普跌日 top3 可能全为负、普涨日 bottom3 可能全为正:符号与配色按实际正负,不写死 */}
      {movers.top.map((q) => <MoverLink key={q.symbol} q={q} />)}
      <span className="src">|</span>
      {movers.bottom.map((q) => <MoverLink key={q.symbol} q={q} />)}
    </div>
  );
}
