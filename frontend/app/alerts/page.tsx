"use client";
// ⏰ 告警中心:价格提醒统一管理(纯前端 localStorage;闭市时夜盘永续价也参与触发)。
import Link from "next/link";
import Nav from "@/components/Nav";
import { useEffect, useMemo, useState } from "react";
import { addAlert, checkAlerts, clearTriggered, getAlerts, notify, removeAlert, type PriceAlert } from "@/lib/alerts";
import { getQuotes, type Quote } from "@/lib/datasource";
import { nameOf } from "@/lib/markets";
import { useLang, useT } from "@/lib/i18n";
import { useNightQuotes } from "@/lib/nightquotes";
import { marketStatus } from "@/lib/marketstatus";
import LangSelect from "@/components/LangSelect";

export default function AlertsPage() {
  const lang = useLang();
  const t = useT();
  const night = useNightQuotes();
  const [list, setList] = useState<PriceAlert[]>([]);
  const [quotes, setQuotes] = useState<Record<string, Quote | null>>({});
  const [sym, setSym] = useState("");
  const [target, setTarget] = useState("");

  const refresh = () => setList(getAlerts());
  useEffect(() => {
    refresh();
    const h = () => refresh();
    window.addEventListener("alerts-changed", h);
    return () => window.removeEventListener("alerts-changed", h);
  }, []);

  useEffect(() => {
    const syms = Array.from(new Set(list.map((a) => a.symbol)));
    if (!syms.length) return;
    let alive = true;
    const load = () => getQuotes(syms, (q) => { if (alive) setQuotes((prev) => ({ ...prev, [q.symbol]: q })); }).catch(() => {});
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, 30_000);
    return () => { alive = false; window.clearInterval(id); };
  }, [list]);
  // 本页也参与触发检查(开着告警页守盘的场景;与首页 30s 循环互不冲突,一次性触发有 triggeredAt 防重)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const prices: Record<string, number | null | undefined> = {};
      for (const [k, v] of Object.entries(quotes)) prices[k] = v?.price;
      for (const a of getAlerts()) {
        const nq = night.map[a.symbol];
        if (nq && !marketStatus(a.symbol.split(":")[0]).open) prices[a.symbol] = nq.mark;
      }
      const fired = checkAlerts(prices);
      if (fired.length) notify(fired, (s2: string) => nameOf(s2, lang));
    }, 30_000);
    return () => window.clearInterval(id);
  }, [quotes, night, lang]);

  const active = useMemo(() => list.filter((a) => !a.triggeredAt), [list]);
  const fired = useMemo(() => list.filter((a) => a.triggeredAt).sort((a, b) => (b.triggeredAt ?? 0) - (a.triggeredAt ?? 0)), [list]);

  const add = () => {
    const s = sym.trim().toUpperCase();
    const price = Number(target);
    if (!s.includes(":") || !(price > 0)) return;
    addAlert(s, price, quotes[s]?.price ?? null);
    setSym(""); setTarget("");
  };

  const row = (a: PriceAlert) => {
    const q = quotes[a.symbol];
    const nq = night.map[a.symbol];
    const cur = q?.price ?? null;
    const dist = cur ? ((a.target / cur - 1) * 100) : null;
    return (
      <tr key={a.id}>
        <td><Link href={`/symbol/?s=${encodeURIComponent(a.symbol)}`} style={{ color: "var(--accent)" }}>{nameOf(a.symbol, lang)}</Link>
          <span className="src" style={{ marginLeft: 6 }}>{a.symbol}</span></td>
        <td>{a.dir === "above" ? "≥" : "≤"} {a.target}</td>
        <td>{cur != null ? cur.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—"}
          {nq && <span className="src" style={{ marginLeft: 6 }}>🌙 {nq.mark.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>}</td>
        <td className={dist == null ? "muted" : Math.abs(dist) < 2 ? "up" : undefined}>
          {dist == null ? "—" : `${dist >= 0 ? "+" : ""}${dist.toFixed(1)}%`}
        </td>
        <td className="muted" style={{ fontSize: 12 }}>
          {a.triggeredAt
            ? t("alerts.list.fired", { price: String(a.triggeredPrice), time: new Date(a.triggeredAt).toLocaleString() })
            : t("alerts.list.watching")}
        </td>
        <td><button className="linklike" style={{ color: "var(--down)" }} onClick={() => removeAlert(a.id)}>{t("alerts.list.remove")}</button></td>
      </tr>
    );
  };

  // 「监控中」「已触发」两张表共用的表头
  const head = (
    <tr>
      <th>{t("alerts.list.cols.symbol")}</th><th>{t("alerts.list.cols.condition")}</th><th>{t("alerts.list.cols.price")}</th>
      <th>{t("alerts.list.cols.distance")}</th><th>{t("alerts.list.cols.status")}</th><th></th>
    </tr>
  );

  return (
    <div className="container">
      <div className="header">
        <h1>⏰ {t("alerts.header.title")}</h1>
        <span className="tag">{t("alerts.header.tag")}</span>
        <span style={{ marginLeft: "auto" }} />
        <LangSelect />
      </div>
      <Nav />

      <div className="section">
        <h2>{t("alerts.create.title")}</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input value={sym} onChange={(e) => setSym(e.target.value)} placeholder={t("alerts.create.symbol")}
            style={{ background: "var(--bg)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: 8, padding: "9px 12px", width: 160 }} />
          <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder={t("alerts.create.target")} inputMode="decimal"
            style={{ background: "var(--bg)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: 8, padding: "9px 12px", width: 120 }} />
          <button className="btn" onClick={add} disabled={!sym.includes(":") || !(Number(target) > 0)}>{t("alerts.create.submit")}</button>
          <span className="src">{t("alerts.create.hint")}</span>
        </div>
      </div>

      <div className="section" style={{ overflowX: "auto" }}>
        <h2>{t("alerts.list.activeTitle", { n: active.length })}</h2>
        {active.length ? (
          <table>
            <thead>{head}</thead>
            <tbody>{active.map(row)}</tbody>
          </table>
        ) : <p className="src">{t("alerts.list.empty")}</p>}
      </div>

      {fired.length > 0 && (
        <div className="section" style={{ overflowX: "auto" }}>
          <h2>{t("alerts.list.firedTitle", { n: fired.length })}
            <button className="linklike" style={{ marginLeft: 10, fontSize: 12 }} onClick={() => clearTriggered()}>{t("alerts.list.clearFired")}</button>
          </h2>
          <table>
            <thead>{head}</thead>
            <tbody>{fired.map(row)}</tbody>
          </table>
        </div>
      )}

      <div className="disclaimer">{t("alerts.disclaimer")}</div>
    </div>
  );
}
