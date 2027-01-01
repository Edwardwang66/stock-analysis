"use client";
// 指数概览条:加密恐惧贪婪指数 + 各指数的现价、涨跌幅和 30 天迷你走势。
import Link from "next/link";

import type { MarketSnapshot } from "@/lib/feed";
import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import { pastSession } from "@/lib/marketstatus";
import { fngColor, type FearGreed } from "@/lib/sentiment";
import { fmtDateTime, useTz } from "@/lib/timefmt";

import { signedPct, sparkValues, type Quotes } from "./helpers";

function Spark({ vals }: { vals: number[] }) {
  if (vals.length < 5) return null;
  const w = 56, h = 16;
  const min = Math.min(...vals), max = Math.max(...vals);
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(h - ((v - min) / (max - min || 1)) * h).toFixed(1)}`).join(" ");
  const up = vals[vals.length - 1] >= vals[0];
  return (
    <svg width={w} height={h} style={{ opacity: 0.85, flexShrink: 0 }} aria-hidden>
      <polyline points={pts} fill="none" stroke={up ? "var(--up)" : "var(--down)"} strokeWidth="1.5" />
    </svg>
  );
}

interface Props {
  fng: FearGreed | null;
  idxList: string[];
  idxQuotes: Quotes;
  history: MarketSnapshot[];
}

export default function IndexStrip({ fng, idxList, idxQuotes, history }: Props) {
  const t = useT();
  const lang = useLang();
  const tz = useTz();
  return (
    <div className="indices">
      {fng && (
        <span className="index-pill" title={t("home.indices.fngTitle", { date: fmtDateTime(fng.at, tz) })}>
          <span className="muted">{t("home.indices.fngLabel")}</span>
          <strong style={{ color: fngColor(fng.value) }}>{fng.value}</strong>
          <span style={{ color: fngColor(fng.value) }}>{fng.label}</span>
        </span>
      )}
      {idxList.map((s) => {
        const q = idxQuotes[s];
        const d = q && q.changePct != null ? (q.changePct >= 0 ? "up" : "down") : "muted";
        const past = pastSession(s, q?.session);
        return (
          <Link key={s} href={`/symbol/?s=${encodeURIComponent(s)}`} className="index-pill">
            <span className="muted">{nameOf(s, lang)}</span>
            <strong>{q?.price != null ? q.price.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—"}</strong>
            <span className={d}>{q?.changePct != null ? signedPct(q.changePct) : ""}</span>
            {past && <span className="muted text-xs">{past}</span>}
            <Spark vals={sparkValues(history, s)} />
          </Link>
        );
      })}
    </div>
  );
}
