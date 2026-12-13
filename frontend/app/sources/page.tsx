"use client";
import Link from "next/link";
import Nav from "@/components/Nav";
import { useEffect, useState } from "react";
import { SOURCES, type SourceStatus } from "@/lib/sources";
import { getForex, type Forex } from "@/lib/forex";
import { getCrossExchange, type ExPrice } from "@/lib/multiprice";
import LangSelect from "@/components/LangSelect";
import { useT } from "@/lib/i18n";
import { clearErrors, readErrors } from "@/components/ErrorCollector";

const UP = "#26a69a", DOWN = "#ef5350";
const STATUS_C: Record<SourceStatus, string> = { live: UP, available: "#f7b500", unavailable: DOWN };

export default function SourcesPage() {
  const t = useT();
  const [errs, setErrs] = useState<{ at: string; msg: string; src?: string }[]>([]);
  useEffect(() => { setErrs(readErrors().reverse()); }, []);
  const [fx, setFx] = useState<Forex | null>(null);
  const [xc, setXc] = useState<ExPrice[]>([]);

  useEffect(() => {
    getForex("USD").then(setFx).catch(() => {});
    getCrossExchange("BTCUSDT").then(setXc).catch(() => {});
  }, []);

  const live = xc.filter((x) => x.price != null).map((x) => x.price as number);
  const spread = live.length > 1 ? ((Math.max(...live) - Math.min(...live)) / Math.min(...live)) * 100 : 0;
  const counts = SOURCES.reduce((a, s) => { a[s.status] = (a[s.status] || 0) + 1; return a; }, {} as Partial<Record<SourceStatus, number>>);

  return (
    <div className="container">
      <div className="header">
        <h1>{t("sources.header.title")}</h1>
        <LangSelect />
        <span className="tag">
          {t("sources.status.live")} <b style={{ color: UP }}>{counts.live || 0}</b> · {t("sources.status.available")} <b style={{ color: "#f7b500" }}>{counts.available || 0}</b> · {t("sources.status.unavailable")} <b style={{ color: DOWN }}>{counts.unavailable || 0}</b>{t("sources.header.tested")}
        </span>
      </div>
      <Nav />

      <div className="section">
        <h2>{t("sources.method.title")}</h2>
        <p className="src">{t("sources.method.body")}</p>
      </div>

      {/* 实时演示 1:跨交易所加密报价(多源并发 + 校验) */}
      <div className="section">
        <h2>{t("sources.crypto.title")}</h2>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))" }}>
          {xc.map((x) => (
            <div className="card" key={x.exchange}>
              <div className="sym">{x.exchange}</div>
              <div className="price" style={{ fontSize: 18 }}>{x.price != null ? `$${x.price.toLocaleString()}` : "—"}</div>
              <div className="src">{x.err ? t("sources.crypto.failed", { err: x.err }) : "USD"}</div>
            </div>
          ))}
        </div>
        {live.length > 1 && <p className="src" style={{ marginTop: 8 }}>{t("sources.crypto.spread", { pct: spread.toFixed(3) })}</p>}
      </div>

      {/* 实时演示 2:外汇 */}
      <div className="section">
        <h2>{t("sources.fx.title")}</h2>
        {fx ? (
          <>
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))" }}>
              {Object.entries(fx.rates).map(([k, v]) => (
                <div className="card" key={k}><div className="sym">{k}</div><div className="price" style={{ fontSize: 18 }}>{v}</div></div>
              ))}
            </div>
            <p className="src" style={{ marginTop: 8 }}>{t("sources.fx.asOf", { date: fx.date, source: fx.source })}</p>
          </>
        ) : <div className="loading">{t("sources.fx.loading")}</div>}
      </div>

      {/* 登记表 */}
      <div className="section">
        <h2>{t("sources.table.title")}</h2>
        <table>
          <thead>
            <tr>
              <th>{t("sources.table.status")}</th><th>{t("sources.table.source")}</th><th>{t("sources.table.provides")}</th>
              <th>{t("sources.table.market")}</th><th>{t("sources.table.cors")}</th><th>{t("sources.table.key")}</th>
              <th>{t("sources.table.note")}</th>
            </tr>
          </thead>
          <tbody>
            {SOURCES.map((s) => (
              <tr key={s.id}>
                <td><span className="badge" style={{ color: STATUS_C[s.status], borderColor: STATUS_C[s.status], fontSize: 11 }}>{t(`sources.status.${s.status}`)}</span></td>
                <td style={{ fontWeight: 600 }}>{s.name}</td>
                <td>{t(`sources.catalog.${s.id}.provides`)}</td>
                <td className="muted">{s.market === "—" ? "—" : t(`sources.market.${s.market}`)}</td>
                <td style={{ textAlign: "center" }}>{s.cors}</td>
                <td className="muted">{s.key === "—" ? "—" : t(`sources.keyKind.${s.key}`)}</td>
                <td className="muted" style={{ fontSize: 12 }}>{t(`sources.catalog.${s.id}.note`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section">
        <h2>{t("sources.errors.title")}
          <button className="linklike" style={{ marginLeft: 10, fontSize: 12 }}
            onClick={() => { clearErrors(); setErrs([]); }}>{t("sources.errors.clear")}</button>
        </h2>
        {errs.length === 0 ? <p className="src">{t("sources.errors.empty")}</p> : (
          <div style={{ maxHeight: 260, overflow: "auto" }}>
            {errs.map((e, i) => (
              <p key={i} className="src" style={{ margin: "4px 0", fontSize: 12 }}>
                <span className="muted">{e.at.slice(5, 19).replace("T", " ")}</span> {e.msg}
                {e.src && <span className="muted"> @{e.src.split("/").pop()}</span>}
              </p>
            ))}
          </div>
        )}
      </div>

      <div className="disclaimer">
        {t("sources.disclaimer.lead")}<strong>{t("sources.disclaimer.free")}</strong>{t("sources.disclaimer.mid")}
        <strong>{t("sources.disclaimer.demoOnly")}</strong>{t("sources.disclaimer.tail")}
      </div>
    </div>
  );
}
