"use client";
// 缠论进行中信号(chan-stats 周更)。
import Link from "next/link";

import { useT } from "@/lib/i18n";

import { DOWN, UP, chanLabel } from "./helpers";
import type { ChanActive } from "./useDeskFeeds";

export default function ChanSignals({ items }: { items: ChanActive[] }) {
  const t = useT();
  return (
    <p className="src" style={{ margin: "4px 2px 8px" }}>
      ☯ {t("desk.chanActive.label")}{items.slice(0, 14).map((a, i) => (
        <span key={i}>{i > 0 && " · "}
          <Link href={`/symbol/?s=${encodeURIComponent("US:" + a.symbol)}`}
            style={{ color: a.kind.endsWith("B") ? UP : DOWN }}>
            {a.symbol} {chanLabel(t, a.kind)}
          </Link>
        </span>
      ))}
      <Link href="/tracker/" style={{ marginLeft: 8, color: "var(--accent)" }}>{t("desk.chanActive.winRates")}</Link>
    </p>
  );
}
