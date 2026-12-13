"use client";
import Link from "next/link";
import Nav from "@/components/Nav";
import { useEffect, useMemo, useState } from "react";
import { getQuotes, type Quote } from "@/lib/datasource";
import { getScreener, type ScreenerList } from "@/lib/feed";
import { getRsHistory, getRsRanks, type RsHistoryDay, type RsTable } from "@/lib/feed";
import { fmtDateTime, fmtTime, useTz } from "@/lib/timefmt";
import LangSelect from "@/components/LangSelect";
import { term, useT, type Key } from "@/lib/i18n";

// 指数代码(feed 里的数据值)对应的词典键
const IDX_KEYS: Record<string, Key> = { SP500: "screener.index.sp500", NDX100: "screener.index.ndx100" };
type Filter = "ALL" | "SP500" | "NDX100";
const LIVE_MAX = 60; // 控制公共代理压力上限

export default function ScreenerPage() {
  const t = useT();
  const [rsT, setRsT] = useState<RsTable | null>(null);
  useEffect(() => { getRsRanks().then(setRsT).catch(() => {}); }, []);
  const [rsH, setRsH] = useState<RsHistoryDay[]>([]);
  useEffect(() => { getRsHistory().then((h) => setRsH(h ?? [])).catch(() => {}); }, []);
  const near52 = (() => {
    if (!rsT?.ranks) return [] as { sym: string; dd: number; rs: number | null }[];
    return Object.entries(rsT.ranks)
      .flatMap(([sym, v]) => (v.w52dd != null && v.w52dd >= -3 ? [{ sym, dd: v.w52dd, rs: v.rs }] : []))
      .sort((a, b) => b.dd - a.dd).slice(0, 24);
  })();
  const [data, setData] = useState<ScreenerList | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("ALL");
  // 与首页同一数据层取实时报价,覆盖清单生成时的冻结价(跨页一致)
  const [live, setLive] = useState<Record<string, Quote>>({});
  const [liveAt, setLiveAt] = useState<Date | null>(null);
  const tzKey = useTz();

  useEffect(() => {
    let alive = true;
    getScreener().then((d) => {
      if (!alive) return;
      setData(d); setLoading(false);
      const syms = (d?.items ?? []).slice(0, LIVE_MAX).map((x) => `US:${x.symbol}`);
      if (syms.length) {
        getQuotes(syms, (q) => {
          if (alive) setLive((prev) => ({ ...prev, [q.symbol.replace(/^US:/, "")]: q }));
        }).then(() => { if (alive) setLiveAt(new Date()); }).catch(() => {});
      }
    });
    return () => { alive = false; };
  }, []);

  type SK = "score" | "rs" | "w52" | "pct" | "rsi";
  const [sortK, setSortK] = useState<SK>("score");
  const [sortAsc, setSortAsc] = useState(false);
  const clickSort = (k: SK) => {
    if (sortK === k) setSortAsc((v) => !v);
    else { setSortK(k); setSortAsc(false); }
  };
  const items = useMemo(() => {
    const all = data?.items ?? [];
    const base = filter === "ALL" ? all : all.filter((x) => x.indices.includes(filter));
    const val = (x: typeof all[number]): number => {
      const k = rsT?.ranks?.[x.symbol];
      switch (sortK) {
        case "rs": return k?.rs ?? -1;
        case "w52": return k?.w52dd ?? -999;
        case "pct": return x.change_pct;
        case "rsi": return x.rsi14;
        default: return x.score;
      }
    };
    return [...base].sort((a, b) => (sortAsc ? val(a) - val(b) : val(b) - val(a)));
  }, [data, filter, sortK, sortAsc, rsT]);
  const arrow = (k: SK) => (sortK === k ? (sortAsc ? " ↑" : " ↓") : "");

  return (
    <div className="container">
      <div className="header">
        <h1>📈 {t("screener.header.title", { n: data?.threshold ?? 50 })}</h1>
        <LangSelect />
        <span className="tag">{t("screener.header.tag")}</span>
      </div>
      <Nav />

      {rsH.length >= 3 && (() => {
        const a0 = rsH[Math.max(0, rsH.length - 8)].rs, b0 = rsH[rsH.length - 1].rs;
        const moves = Object.keys(b0)
          .flatMap((k) => (a0[k] != null ? [{ sym: k, d: b0[k] - a0[k], rs: b0[k] }] : []))
          .filter((x) => Math.abs(x.d) >= 8)
          .sort((x, y) => y.d - x.d);
        if (!moves.length) return null;
        return (
          <div className="section" style={{ marginTop: 8 }}>
            <h2>🧲 {t("screener.rsMoves.title")}<span className="src" style={{ marginLeft: 10 }}>{t("screener.rsMoves.caption", { n: rsH.length })}</span></h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {moves.slice(0, 10).map((x) => (
                <Link key={x.sym} href={`/symbol/?s=US:${x.sym}`} className="badge"
                  style={{ fontSize: 12, padding: "5px 10px", color: x.d > 0 ? "#26a69a" : "#ef5350" }}>
                  {x.sym} {x.d > 0 ? "↗" : "↘"}{Math.abs(x.d)} → RS{x.rs}
                </Link>
              ))}
              {moves.length > 10 && moves.slice(-4).map((x) => (
                <Link key={x.sym} href={`/symbol/?s=US:${x.sym}`} className="badge"
                  style={{ fontSize: 12, padding: "5px 10px", color: "#ef5350" }}>
                  {x.sym} ↘{Math.abs(x.d)} → RS{x.rs}
                </Link>
              ))}
            </div>
          </div>
        );
      })()}

      {near52.length > 0 && (
        <div className="section" style={{ marginTop: 8 }}>
          <h2>🏔 {t("screener.near52.title")}
            <span className="src" style={{ marginLeft: 10 }}>{t("screener.near52.caption")}</span>
          </h2>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {near52.map((x) => (
              <Link key={x.sym} href={`/symbol/?s=${encodeURIComponent("US:" + x.sym)}`} className="badge"
                style={{ fontSize: 12, padding: "5px 10px", color: x.dd >= 0 ? "#69f0ae" : "var(--text)" }}>
                {x.sym} {x.dd >= 0 ? t("screener.newHigh") : `${x.dd}%`}{x.rs != null && <span style={{ color: x.rs >= 80 ? "#26a69a" : "#787b86" }}> RS{x.rs}</span>}
              </Link>
            ))}
          </div>
        </div>
      )}

      {data?.date && (
        <div className="hint" style={{ background: "rgba(76,141,255,.08)", borderColor: "rgba(76,141,255,.35)" }}>
          🤖 {t("screener.report.label")}
          <a href={`https://github.com/Edwardwang66/stock-analysis/blob/data/feed/screener/analysis-${data.date}.md`}
            target="_blank" rel="noreferrer" style={{ color: "var(--accent)", marginLeft: 6 }}>
            analysis-{data.date}.md →
          </a>
          <span className="src" style={{ marginLeft: 8 }}>{t("screener.report.note")}</span>
        </div>
      )}

      {loading ? <div className="loading">{t("state.loading")}</div> : !data || !data.items.length ? (
        <div className="hint">{t("screener.empty.lead")} <code>Daily screener</code>{t("screener.empty.tail")}</div>
      ) : (
        <>
          <div className="toolbar">
            <div className="stat">
              <span>{t("screener.stats.date", { date: data.date })}</span>
              <span>{t("screener.stats.scanned", { scanned: data.scanned, total: data.universe_size })}</span>
              <span className="up">{t("screener.stats.hits", { count: data.count, threshold: data.threshold })}</span>
              <span>{liveAt ? t("screener.stats.liveAt", { time: fmtTime(liveAt, tzKey, true) }) : Object.keys(live).length ? t("screener.stats.liveUpdating") : t("screener.stats.frozen")}</span>
            </div>
            <div className="segmented">
              {(["ALL", "SP500", "NDX100"] as Filter[]).map((f) => (
                <button key={f} className={f === filter ? "active" : ""} onClick={() => setFilter(f)}>
                  {t(f === "ALL" ? "screener.index.all" : IDX_KEYS[f])}
                </button>
              ))}
            </div>
          </div>

          <div className="section" style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr><th>#</th><th>{t("screener.table.code")}</th><th>{t("screener.table.name")}</th>
                  <th style={{ cursor: "pointer" }} onClick={() => clickSort("score")}>{t("screener.table.score")}{arrow("score")}</th>
                  <th style={{ cursor: "pointer" }} onClick={() => clickSort("rs")}>RS{arrow("rs")}</th>
                  <th style={{ cursor: "pointer" }} onClick={() => clickSort("w52")}>{t("screener.table.w52")}{arrow("w52")}</th>
                  <th>{t("screener.table.verdict")}</th><th>{t("screener.table.price")}</th>
                  <th style={{ cursor: "pointer" }} onClick={() => clickSort("pct")}>{t("screener.table.chg")}{arrow("pct")}</th>
                  <th style={{ cursor: "pointer" }} onClick={() => clickSort("rsi")}>RSI{arrow("rsi")}</th>
                  <th>{t("screener.table.index")}</th></tr>
              </thead>
              <tbody>
                {items.map((r, i) => {
                  const lq = live[r.symbol];
                  const price = lq?.price ?? r.price;
                  const pct = lq?.changePct ?? r.change_pct;
                  return (
                    <tr key={r.symbol}>
                      <td className="muted">{i + 1}</td>
                      <td><Link href={`/symbol/?s=US:${r.symbol}`} style={{ color: "var(--accent)" }}>{r.symbol}</Link></td>
                      <td>{r.name}</td>
                      <td><strong>{r.score}</strong></td>
                      {(() => {
                        const k = rsT?.ranks?.[r.symbol];
                        return (
                          <>
                            <td className={k?.rs != null && k.rs >= 80 ? "up" : undefined}>{k?.rs ?? "—"}</td>
                            <td className={k?.w52dd != null && k.w52dd >= -3 ? "up" : undefined}>
                              {k?.w52dd == null ? "—" : k.w52dd >= 0 ? t("screener.newHigh") : `${k.w52dd}%`}
                            </td>
                          </>
                        );
                      })()}
                      <td><span className="badge">{term(t, r.verdict)}</span></td>
                      <td>{typeof price === "number" ? price.toLocaleString(undefined, { maximumFractionDigits: 2 }) : price}{lq ? <span className="muted" style={{ fontSize: 10 }}> {t("screener.table.live")}</span> : null}</td>
                      <td className={pct >= 0 ? "up" : "down"}>{pct >= 0 ? "+" : ""}{pct.toFixed(2)}</td>
                      <td>{r.rsi14}</td>
                      <td className="muted" style={{ fontSize: 12 }}>{r.indices.map((x) => (IDX_KEYS[x] ? t(IDX_KEYS[x]) : x)).join("·")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="disclaimer">
        {t("screener.disclaimer.scoresLead")}<strong>{t("screener.disclaimer.scoresStrong")}</strong>{t("screener.disclaimer.scoresRange")}<strong>{t("screener.disclaimer.adviceStrong")}</strong>
        {t("screener.disclaimer.tail", { time: data?.generated_at ? fmtDateTime(data.generated_at, tzKey) : "—" })}
      </div>
    </div>
  );
}
