"use client";
// 缠论进行中信号(chan-stats 周更)。
import Link from "next/link";

import { useT } from "@/lib/i18n";

import { DOWN, UP, chanLabel } from "./helpers";
import type { ChanActive } from "./useDeskFeeds";

export default function ChanSignals({ items }: { items: ChanActive[] }) {
  const t = useT();
  return (
    <div className="chips link-chips">
      <span className="src">{t("desk.chanActive.label")}</span>
      {items.slice(0, 14).map((a, i) => (
        <Link key={i} href={`/symbol/?s=${encodeURIComponent("US:" + a.symbol)}`} className="badge"
          style={{ color: a.kind.endsWith("B") ? UP : DOWN }}>
          {a.symbol} {chanLabel(t, a.kind)}
        </Link>
      ))}
      <Link href="/tracker/" className="linklike">{t("desk.chanActive.winRates")}</Link>
    </div>
  );
}
