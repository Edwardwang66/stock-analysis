"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getQuotes, type Quote } from "@/lib/datasource";
import {
  getChanActive, getChanStats, getRsRanks, getScreenerHistory, getWinrate,
  type ChanActiveDoc, type ChanStatsDoc, type RsTable, type TrackedDay, type WinrateCell, type WinrateDoc,
} from "@/lib/feed";
import { useT, type Key } from "@/lib/i18n";
import { agoShort, fmtTime, useNow, useTz } from "@/lib/timefmt";
import { dayReturns, summarizeReturns, trackedDays } from "@/lib/tracker";
import Disclosure from "@/components/ui/Disclosure";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/State";

const AUTO_DAYS = 2;    // 最近 N 个交易日自动实时估值;更早的按需点击估值(控代理压力)
// 缠论买卖点代码(feed 里的数据值)对应的词典键
const CHAN_KINDS = ["1B", "2B", "3B", "1S", "2S", "3S"] as const;
const CHAN_KIND_KEYS: Record<(typeof CHAN_KINDS)[number], Key> = {
  "1B": "tracker.chan.kinds.buy1", "2B": "tracker.chan.kinds.buy2", "3B": "tracker.chan.kinds.buy3",
  "1S": "tracker.chan.kinds.sell1", "2S": "tracker.chan.kinds.sell2", "3S": "tracker.chan.kinds.sell3",
};

const fmt = (n: number | null | undefined, d = 2) =>
  n == null || !isFinite(n as number) ? "—" : (n as number).toLocaleString(undefined, { maximumFractionDigits: d });

export default function TrackerPage() {
  const t = useT();
  const [hist, setHist] = useState<TrackedDay[]>([]);
  const [live, setLive] = useState<Record<string, Quote>>({});
  const [valuedDays, setValuedDays] = useState<Set<string>>(new Set());
  const [loadingDays, setLoadingDays] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [showAllDays, setShowAllDays] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [wr, setWr] = useState<WinrateDoc | null>(null);
  useEffect(() => { getWinrate().then(setWr).catch(() => {}); }, []);
  const [rsT, setRsT] = useState<RsTable | null>(null);
  useEffect(() => { getRsRanks().then(setRsT).catch(() => {}); }, []);
  const [cs, setCs] = useState<ChanStatsDoc | null>(null);
  useEffect(() => { getChanStats().then(setCs).catch(() => {}); }, []);
  const [active, setActive] = useState<ChanActiveDoc | null>(null);
  useEffect(() => { getChanActive().then(setActive).catch(() => {}); }, []);
  const tzKey = useTz(); // 时区切换时间戳联动
  const nowTick = useNow(1000);

  const valueDay = (d: TrackedDay) => {
    setLoadingDays((prev) => new Set(prev).add(d.date));
    const syms = d.items.map((x) => x.symbol);
    getQuotes(syms, (q) => setLive((prev) => ({ ...prev, [q.symbol]: q })))
      .then((got) => {
        if (!Object.keys(got).length) return;   // 一个报价都没取到:不算估过值,按钮留着可以重试
        setValuedDays((prev) => new Set(prev).add(d.date));
        setUpdatedAt(new Date());
      })
      .catch(() => {})
      .finally(() => setLoadingDays((prev) => { const n = new Set(prev); n.delete(d.date); return n; }));
  };

  useEffect(() => {
    let alive = true;
    setLoading(true); setFailed(false);
    getScreenerHistory().then((h) => {
      if (!alive) return;
      const days = trackedDays(h ?? []);
      setHist(days);
      setLoading(false);
      setFailed(h == null);  // 取不到文件(远端与本地快照都失败)和「还没有记录」要分开说
      days.slice(0, AUTO_DAYS).forEach((d) => valueDay(d));
    }).catch(() => { if (alive) { setLoading(false); setFailed(true); } });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // 每个「当日持仓」的统计(只对已估值的天计算)
  const dayStats = useMemo(() => hist.map((d) => {
    const valued = valuedDays.has(d.date);
    return { ...d, ...dayReturns(d, valued ? live : {}, wr?.splits), valued };
  }), [hist, live, valuedDays, wr]);

  const overall = useMemo(() => summarizeReturns(dayStats.flatMap((d) => d.rows.flatMap((r) => r.ret ?? []))), [dayStats]);
  const waiting = dayStats.reduce((n, d) => n + d.waiting, 0);

  return (
    <div className="container">
      <div className="header">
        <h1>{t("tracker.header.title")}</h1>
        <span className="tag">{t("tracker.header.tag")}</span>
        {updatedAt && <span className="src">{t("tracker.header.valuedAt", { time: fmtTime(updatedAt, tzKey), ago: agoShort(updatedAt, nowTick) })}</span>}
      </div>

      {(overall.avg != null || waiting > 0) && (
        <div className="toolbar">
          <div className="stat">
            {overall.avg != null && (
              <>
                <span>{t("tracker.overall.samples", { n: overall.n })}</span>
                <span className={overall.wins * 2 >= overall.n ? "up" : "down"}>{t("tracker.overall.winRate", { pct: (overall.wins / overall.n * 100).toFixed(0) })}</span>
                <span className={overall.avg >= 0 ? "up" : "down"}>{t("tracker.overall.avg", { ret: `${overall.avg >= 0 ? "+" : ""}${overall.avg.toFixed(2)}` })}</span>
              </>
            )}
            {waiting > 0 && <span className="muted">{t("tracker.overall.waiting", { n: waiting })}</span>}
            <span className="src">{t("tracker.overall.note", { n: AUTO_DAYS })}</span>
          </div>
        </div>
      )}

      {!wr?.windows && !loading && (
        <p className="src" style={{ margin: "0 2px 8px" }}>
          🏆 {t("tracker.winrate.pending")}
        </p>
      )}
      {wr?.windows && (
        <div className="section">
          <h2>🏆 {t("tracker.winrate.title")}
            <span className="src ml-3">
              {wr.holding === "trading_days"
                ? t("tracker.winrate.captionHolding", { n: wr.picks_total ?? "", priced: wr.priced ?? "", date: String(wr.generated_at ?? "").slice(0, 10) })
                : t("tracker.winrate.captionLegacy", { date: String(wr.generated_at ?? "").slice(0, 10) })}
            </span>
          </h2>
          <div className="scroll-x">
            <table>
              <thead><tr><th>{t("tracker.winrate.cols.group")}</th><th>{t("tracker.winrate.cols.samples")}</th><th>{t("tracker.winrate.cols.winRate")}</th><th>{t("tracker.winrate.cols.avgRet")}</th><th>{t("tracker.winrate.cols.best")}</th><th>{t("tracker.winrate.cols.worst")}</th></tr></thead>
              <tbody>
                {([
                  ...(["d1", "d5", "d20"] as const).map((k) => [t(wr.holding === "trading_days" ? "tracker.winrate.rows.hold" : "tracker.winrate.rows.legacy", { n: k.slice(1) }), wr.windows?.[k]] as const),
                  // 分数段嵌套在各窗口内;这里展示持有 5 个交易日的分段(旧口径数据没有 holding 字段,退回 d1)
                  ...Object.entries(wr.by_score_band ?? wr.windows?.[wr.holding === "trading_days" ? "d5" : "d1"]?.by_score_band ?? {})
                    .map(([k, v]) => [t(wr.holding === "trading_days" ? "tracker.winrate.rows.bandHold5" : "tracker.winrate.rows.band", { band: k }), v] as const),
                ]).filter((x): x is readonly [string, WinrateCell] => !!x[1] && x[1].n > 0).map(([label, c]) => (
                  <tr key={label}>
                    <td>{label}</td>
                    <td>{c.n}</td>
                    <td className={c.win_rate != null && c.win_rate >= 0.5 ? "up" : "down"}>
                      {c.win_rate == null ? "—" : `${(c.win_rate * 100).toFixed(0)}%`}
                    </td>
                    <td className={(c.avg_ret ?? 0) >= 0 ? "up" : "down"}>
                      {c.avg_ret == null ? "—" : `${c.avg_ret >= 0 ? "+" : ""}${(c.avg_ret * 100).toFixed(2)}%`}
                    </td>
                    <td className="src">{c.best ? `${c.best.symbol.replace(/^US:/, "")} ${c.best.ret != null ? ((c.best.ret >= 0 ? "+" : "") + (c.best.ret * 100).toFixed(1) + "%") : ""}` : "—"}</td>
                    <td className="src">{c.worst ? `${c.worst.symbol.replace(/^US:/, "")} ${c.worst.ret != null ? ((c.worst.ret >= 0 ? "+" : "") + (c.worst.ret * 100).toFixed(1) + "%") : ""}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="src mt-2">{t("tracker.winrate.footnote")}</p>
        </div>
      )}

      {cs?.stats && Object.keys(cs.stats).length > 0 && (
        <div className="section">
          <h2>☯ {t("tracker.chan.title")}
            <span className="src ml-3">
              {t("tracker.chan.caption", {
                n: cs.universe ?? "—",
                date: String(cs.generated_at ?? "").slice(0, 10),
                method: t(cs.method === "rolling" ? "tracker.chan.methodRolling" : "tracker.chan.methodLegacy"),
              })}
            </span>
          </h2>
          <div className="scroll-x">
            <table>
              <thead><tr><th>{t("tracker.chan.cols.kind")}</th><th>{t("tracker.chan.cols.samples")}</th><th>{t("tracker.chan.cols.win5")}</th><th>{t("tracker.chan.cols.avg5")}</th><th>{t("tracker.chan.cols.win20")}</th><th>{t("tracker.chan.cols.avg20")}</th></tr></thead>
              <tbody>
                {CHAN_KINDS.flatMap((k) => {
                  const v = cs.stats?.[k];
                  if (!v) return [];
                  const isB = k.endsWith("B");
                  const pc = (x: number | null) => x == null ? "—" : `${(x * 100).toFixed(0)}%`;
                  const rt = (x: number | null) => x == null ? "—" : `${x >= 0 ? "+" : ""}${x.toFixed(2)}%`;
                  return [(
                    <tr key={k}>
                      <td style={{ color: isB ? "var(--up)" : "var(--down)" }}>
                        {t(CHAN_KIND_KEYS[k])}
                      </td>
                      <td>{v.d5.n}</td>
                      <td className={(v.d5.win_rate ?? 0) >= 0.5 ? "up" : "down"}>{pc(v.d5.win_rate)}</td>
                      <td className={(v.d5.avg_ret ?? 0) >= 0 === isB ? "up" : "down"}>{rt(v.d5.avg_ret)}</td>
                      <td className={(v.d20.win_rate ?? 0) >= 0.5 ? "up" : "down"}>{pc(v.d20.win_rate)}</td>
                      <td className={(v.d20.avg_ret ?? 0) >= 0 === isB ? "up" : "down"}>{rt(v.d20.avg_ret)}</td>
                    </tr>
                  )];
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!!active?.signals.length && (
        <div className="section">
          <h2>☯ {t("tracker.live.title")}
            <span className="src ml-3">
              {t("tracker.live.caption", { n: active.signals.length, bars: active.window, date: active.date, universe: active.universe })}
            </span>
          </h2>
          {CHAN_KINDS.map((k) => {
            const rows = active.signals.filter((s) => s.kind === k);
            if (!rows.length) return null;
            return (
              // 数量少的直接展开,多的(卖点常有几十个)先收起,手机上不必一直往下翻
              <Disclosure key={k} defaultOpen={rows.length <= 12}
                summary={<span className={k.endsWith("B") ? "up" : "down"}>{t(CHAN_KIND_KEYS[k])} · {rows.length}</span>}>
                <div className="chips link-chips">
                  {rows.map((s, i) => (
                    <Link key={i} href={`/symbol/?s=${encodeURIComponent(s.symbol)}`} className="badge">
                      {s.symbol.replace(/^US:/, "")} <span className="src ml-1">{s.signal_date.slice(5)}</span>
                    </Link>
                  ))}
                </div>
              </Disclosure>
            );
          })}
        </div>
      )}

      {loading ? <LoadingState rows={6} /> : failed ? (
        <ErrorState message={t("tracker.days.errorTitle")} onRetry={() => setAttempt((n) => n + 1)}>{t("state.failedHint")}</ErrorState>
      ) : !dayStats.length ? (
        <EmptyState title={t("tracker.days.emptyTitle")}>
          {t("tracker.days.emptyLead")} <code>Daily digest</code>{t("tracker.days.emptyTail")}
        </EmptyState>
      ) : (showAllDays ? dayStats : dayStats.slice(0, 5)).map((d, di) => (
        <div className="section" key={d.date}>
          <h2>
            {d.date} <span className="src">{t("tracker.days.subtitle", { n: d.items.length })}</span>
            {di === 0 && <span className="badge ml-2 text-xs">{t("tracker.days.latest")}</span>}
            {d.avg != null && (
              <span className="src ml-3">
                {t("tracker.days.hits", { wins: d.wins, n: d.n })} <span className={d.avg >= 0 ? "up" : "down"}>{d.avg >= 0 ? "+" : ""}{d.avg.toFixed(2)}%</span>
              </span>
            )}
            {d.waiting > 0 && <span className="src ml-3">{t("tracker.days.waitingCount", { n: d.waiting })}</span>}
            {!d.valued && (
              <button className="btn subtle ml-3 text-sm" style={{ padding: "3px 12px" }}
                disabled={loadingDays.has(d.date)} onClick={() => valueDay(d)}>
                {loadingDays.has(d.date) ? t("tracker.days.valuing") : `⚡ ${t("tracker.days.valueNow")}`}
              </button>
            )}
          </h2>
          <div className="scroll-x">
            <table>
              <thead><tr><th>#</th><th>{t("tracker.days.cols.code")}</th><th>{t("tracker.days.cols.name")}</th><th>{t("tracker.days.cols.score")}</th><th>{t("tracker.days.cols.rs")}</th><th>{t("tracker.days.cols.pick")}</th><th>{t("tracker.days.cols.now")}</th><th>{t("tracker.days.cols.ret")}</th></tr></thead>
              <tbody>
                {d.rows.slice().sort((a, b) => (b.ret ?? -999) - (a.ret ?? -999)).map((r, i) => (
                  <tr key={r.symbol}>
                    <td className="muted">{i + 1}</td>
                    <td><Link href={`/symbol/?s=${encodeURIComponent(r.symbol)}`} className="c-accent">{r.symbol.replace(/^US:/, "")}</Link></td>
                    <td>{r.name ?? ""}</td>
                    <td>{r.score ?? "—"}</td>
                    <td>{(() => { const v = rsT?.ranks?.[r.symbol.replace(/^US:/, "")]?.rs; return v == null ? "—" : <span className={v >= 80 ? "up" : v < 40 ? "down" : undefined}>{v}</span>; })()}</td>
                    <td>{fmt(r.pick)}{r.split && <span className="src ml-1">{t("tracker.days.split")}</span>}</td>
                    <td>{fmt(r.price)}</td>
                    <td className={r.ret == null ? "muted" : r.ret >= 0 ? "up" : "down"}>
                      {r.ret != null ? `${r.ret >= 0 ? "+" : ""}${r.ret.toFixed(2)}%` : r.waiting ? t("tracker.days.waiting") : d.valued ? "—" : t("tracker.days.pending")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {!showAllDays && dayStats.length > 5 && (
        <button className="linklike text-md" style={{ margin: "4px 0 12px" }} onClick={() => setShowAllDays(true)}>
          ▼ {t("tracker.days.showMore", { n: dayStats.length - 5 })}
        </button>
      )}

      <div className="disclaimer">
        {t("tracker.disclaimer.lead")}<strong>{t("tracker.disclaimer.strong")}</strong>{t("tracker.disclaimer.tail")}
      </div>
    </div>
  );
}
