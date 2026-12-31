"use client";
// 缠论进行中信号(chan-active,每个交易日更新):自选池里的在前,再按信号日从新到旧。
import Link from "next/link";

import type { ChanActiveDoc } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { DOWN, UP, chanLabel, rankChan } from "./helpers";

export default function ChanSignals({ doc, watchlist }: { doc: ChanActiveDoc; watchlist: string[] }) {
  const t = useT();
  return (
    <div className="chips link-chips">
      <span className="src">{t("desk.chanActive.label", { window: doc.window, n: doc.signals.length })}</span>
      {rankChan(doc.signals, watchlist).slice(0, 14).map((a) => (
        <Link key={`${a.symbol}-${a.kind}-${a.signal_date}`} href={`/symbol/?s=${encodeURIComponent(a.symbol)}`} className="badge"
          style={{ color: a.kind.endsWith("B") ? UP : DOWN }}>
          {a.symbol.replace(/^US:/, "")} {chanLabel(t, a.kind)} <span className="muted">{a.signal_date.slice(5)}</span>
        </Link>
      ))}
      <Link href="/tracker/" className="linklike">{t("desk.chanActive.winRates")}</Link>
    </div>
  );
}
