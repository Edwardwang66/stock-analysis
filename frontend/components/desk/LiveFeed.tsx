"use client";
// 盘中快照(交易时段才有;心跳工作流每 5 分钟写 live 分支,watchdog 补跑)。
import Link from "next/link";

import type { IntradayDoc } from "@/lib/feed";
import { eventText } from "@/lib/feedText";
import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import { pastSession } from "@/lib/marketstatus";
import { agoShort, fmtTime, type TzKey } from "@/lib/timefmt";

import Segmented from "@/components/ui/Segmented";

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
  const past = pastSession("US:SPY", live.summary.session ?? undefined); // 开盘前与休市日,快照里还是上一个交易日的涨跌
  return (
    <div className="section mt-1">
      <h2>⚡ {t("desk.live.title", { time: fmtTime(live.at, tzKey), ago: agoShort(live.at, nowTick), quoted: live.quoted, size: live.pool_size })}
        {live.producer && (
          <span className="badge" style={{ marginLeft: 8, fontSize: 11,
            color: live.producer === "watchdog" ? "var(--warn)" : "var(--cyan)",
            borderColor: live.producer === "watchdog" ? "var(--warn)" : "var(--cyan)" }}>
            {live.producer === "actions-backup" ? t("desk.live.producerHeartbeat") : live.producer === "watchdog" ? t("desk.live.producerWatchdog") : t("desk.live.producerOther")}
          </span>
        )}
        <span className="src ml-3">
          {past && <>{t("desk.live.session", { date: past })} </>}
          {t("desk.live.up")} <span className="up">{live.summary.up}</span> / {t("desk.live.down")} <span className="down">{live.summary.down}</span>
          {live.summary.median_pct != null && <> · {t("desk.live.median", { pct: `${live.summary.median_pct >= 0 ? "+" : ""}${live.summary.median_pct.toFixed(2)}` })}</>}
        </span>
      </h2>
      {live.events.length ? (
        <>
        <div className="row gap-2 mb-2">
          <Segmented<EventFilter> label={t("desk.live.filterLabel")} value={evFilter} onChange={setEvFilter} size="sm"
            options={EVENT_FILTERS.map((k) => ({
              value: k,
              label: <>{eventLabel(t, k)}{k !== "all" && ` (${live.events.filter((e) => e.type === k).length})`}</>,
            }))} />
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
