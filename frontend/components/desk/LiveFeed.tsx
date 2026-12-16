"use client";
// 盘中快照(交易时段才有;心跳工作流每 5 分钟写 live 分支,watchdog 补跑)。
import Link from "next/link";

import type { IntradayDoc } from "@/lib/feed";
import { eventText } from "@/lib/feedText";
import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import { agoShort, fmtTime, type TzKey } from "@/lib/timefmt";

import { DOWN, EVENT_FILTERS, EVENT_HIGH, EVENT_LOW, UP, eventLabel, fmt, type EventFilter } from "./helpers";

interface Props {
  live: IntradayDoc;
  evFilter: EventFilter;
  setEvFilter: (k: EventFilter) => void;
  tzKey: TzKey;
  nowTick: number;
}

export default function LiveFeed({ live, evFilter, setEvFilter, tzKey, nowTick }: Props) {
  const t = useT();
  const lang = useLang();
  return (
    <div className="section" style={{ marginTop: 4, borderColor: "var(--accent)" }}>
      <h2>⚡ {t("desk.live.title", { time: fmtTime(live.at, tzKey), ago: agoShort(live.at, nowTick), quoted: live.quoted, size: live.pool_size })}
        {live.producer && (
          <span className="badge" style={{ marginLeft: 8, fontSize: 11,
            color: live.producer === "watchdog" ? "var(--warn)" : "var(--cyan)",
            borderColor: live.producer === "watchdog" ? "var(--warn)" : "var(--cyan)" }}>
            {live.producer === "actions-backup" ? t("desk.live.producerHeartbeat") : live.producer === "watchdog" ? t("desk.live.producerWatchdog") : t("desk.live.producerOther")}
          </span>
        )}
        <span className="src" style={{ marginLeft: 10 }}>
          {t("desk.live.up")} <span className="up">{live.summary.up}</span> / {t("desk.live.down")} <span className="down">{live.summary.down}</span>
          {live.summary.median_pct != null && <> · {t("desk.live.median", { pct: `${live.summary.median_pct >= 0 ? "+" : ""}${live.summary.median_pct.toFixed(2)}` })}</>}
        </span>
      </h2>
      {live.events.length ? (
        <>
        <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
          {EVENT_FILTERS.map((k) => (
            <button key={k} className="linklike" style={{ fontSize: 12,
              color: evFilter === k ? "var(--accent)" : "var(--muted)",
              textDecoration: evFilter === k ? "underline" : "none" }}
              onClick={() => setEvFilter(k)}>
              {eventLabel(t, k)}{k !== "all" && `(${live.events.filter((e) => e.type === k).length})`}
            </button>
          ))}
        </div>
        <div className="signal-list">
          {live.events.filter((e) => evFilter === "all" || e.type === evFilter).slice(0, 12).map((e, i) => (
            <Link key={i} href={`/symbol/?s=${encodeURIComponent(e.symbol)}`} className="signal" style={{ alignItems: "baseline" }}>
              <span>
                <span className="badge" style={{ marginRight: 8, fontSize: 11,
                  color: e.type === EVENT_LOW ? DOWN : e.type === EVENT_HIGH ? UP : "var(--warn)",
                  borderColor: e.type === EVENT_LOW ? DOWN : e.type === EVENT_HIGH ? UP : "var(--warn)" }}>{eventLabel(t, e.type)}</span>
                {nameOf(e.symbol, lang)} <span className="src">{e.symbol.replace(/^US:/, "")}</span>
              </span>
              <span className="src">{eventText(t, e)} @ {fmt(e.price)}</span>
            </Link>
          ))}
        </div>
        </>
      ) : <p className="src">{t("desk.live.noEvents")}</p>}
    </div>
  );
}
