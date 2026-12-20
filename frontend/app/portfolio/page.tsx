"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getQuotes, type Quote } from "@/lib/datasource";
import { getForex, type Forex } from "@/lib/forex";
import { nameOf } from "@/lib/markets";
import { addHolding, getHoldings, removeHolding, restoreHolding, type Holding } from "@/lib/portfolio";
import { normalizeSymbol } from "@/lib/symbols";
import { toast } from "@/lib/toast";
import { EmptyState } from "@/components/ui/State";
import SymbolHint from "@/components/ui/SymbolHint";
import { agoShort, fmtTime, useNow, useTz } from "@/lib/timefmt";
import { useLang, useT } from "@/lib/i18n";
import { useNightQuotes } from "@/lib/nightquotes";
import { NAME_DB } from "@/lib/names";
import { marketStatus } from "@/lib/marketstatus";

const fmt = (n: number | null | undefined, d = 2) =>
  n == null || !isFinite(n) ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: d });

export default function PortfolioPage() {
  const lang = useLang();
  const t = useT();
  const night = useNightQuotes();
  const [list, setList] = useState<Holding[]>([]);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [sym, setSym] = useState("");
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const tzKey = useTz();
  const nowTick = useNow(1000);
  const [fx, setFx] = useState<Forex | null>(null);
  const [toUSD, setToUSD] = useState(false);

  useEffect(() => { getForex("USD").then(setFx).catch(() => {}); }, []);

  // 货币 → USD 系数(fx.rates 为 USD→C;USDT 视为 ≈USD)
  const usdRate = (cur: string): number | null => {
    if (cur === "USD" || cur === "USDT") return 1;
    const r = fx?.rates?.[cur];
    return r ? 1 / r : null;
  };

  useEffect(() => {
    const sync = () => setList(getHoldings());
    sync();
    window.addEventListener("portfolio-changed", sync);
    return () => window.removeEventListener("portfolio-changed", sync);
  }, []);

  // 实时估值:统一数据层,30s 跟首页同节奏
  useEffect(() => {
    const syms = Array.from(new Set(list.map((h) => h.symbol)));
    if (!syms.length) return;
    let alive = true;
    const load = () => getQuotes(syms, (q) => {
      if (alive) setQuotes((prev) => ({ ...prev, [q.symbol]: q }));
    }).then(() => { if (alive) setUpdatedAt(new Date()); }).catch(() => {});
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, 30_000);
    return () => { alive = false; window.clearInterval(id); };
  }, [list]);

  const rows = useMemo(() => list.map((h) => {
    const q = quotes[h.symbol];
    const price = q?.price ?? null;
    const mv = price != null ? price * h.qty : null;
    const costTotal = h.cost * h.qty;
    const pnl = mv != null ? mv - costTotal : null;
    const pnlPct = pnl != null && costTotal !== 0 ? (pnl / costTotal) * 100 : null;
    return { ...h, q, price, mv, costTotal, pnl, pnlPct, currency: q?.currency || "" };
  }), [list, quotes]);

  // 按币种分桶合计(避免 USD/HKD/CNY/USDT 直接相加的错误口径)
  const totals = useMemo(() => {
    const m = new Map<string, { mv: number; cost: number; pnl: number }>();
    for (const r of rows) {
      if (r.mv == null || !r.currency) continue;
      const sum = m.get(r.currency) ?? { mv: 0, cost: 0, pnl: 0 };
      sum.mv += r.mv; sum.cost += r.costTotal; sum.pnl += r.pnl ?? 0;
      m.set(r.currency, sum);
    }
    return Array.from(m.entries());
  }, [rows]);

  const resolved = normalizeSymbol(sym);
  const canAdd = resolved != null && Number(qty) > 0 && Number(cost) >= 0;
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!resolved || !canAdd) return;
    addHolding(resolved, Number(qty), Number(cost));
    toast(t("portfolio.add.added", { symbol: resolved }), { tone: "success" });
    setSym(""); setQty(""); setCost("");
  };
  // 删除立即生效,用 toast 给撤销,不弹确认框
  const remove = (h: Holding) => {
    removeHolding(h.id);
    toast(t("portfolio.holdings.removed", { symbol: h.symbol }), { actionLabel: t("state.undo"), onAction: () => restoreHolding(h) });
  };

  return (
    <div className="container">
      <div className="header">
        <h1>{t("portfolio.header.title")}</h1>
        <span className="tag">{t("portfolio.header.tag")}</span>
        {updatedAt && <span className="src">{t("portfolio.header.valuedAt", { time: fmtTime(updatedAt, tzKey), ago: agoShort(updatedAt, nowTick) })}</span>}
      </div>

      <div className="section">
        <h2>{t("portfolio.add.title")}</h2>
        <form onSubmit={add} className="form-row">
          <input className="field" list="pf-syms" placeholder={t("portfolio.add.symbol")} aria-label={t("portfolio.add.symbol")} value={sym}
            onChange={(e) => setSym(e.target.value.trim().toUpperCase())} autoComplete="off" spellCheck={false} style={{ width: 210 }} />
          <datalist id="pf-syms">
            {Object.entries(NAME_DB).map(([sym2, [zh, en]]) => (
              <option key={sym2} value={sym2}>{zh === en ? zh : `${zh} ${en}`}</option>
            ))}
          </datalist>
          <input className="field" type="number" step="any" min="0" inputMode="decimal" placeholder={t("portfolio.add.qty")} aria-label={t("portfolio.add.qty")}
            value={qty} onChange={(e) => setQty(e.target.value)} style={{ width: 130 }} />
          <input className="field" type="number" step="any" min="0" inputMode="decimal" placeholder={t("portfolio.add.cost")} aria-label={t("portfolio.add.cost")}
            value={cost} onChange={(e) => setCost(e.target.value)} style={{ width: 130 }} />
          <button type="submit" className="btn" disabled={!canAdd}>{t("portfolio.add.submit")}</button>
          <SymbolHint input={sym} />
        </form>
      </div>

      {rows.length > 0 ? (
        <>
          {/* 持仓占比横条(按市值,跨币种未折算仅示意) */}
          {(() => {
            const withMv = rows.filter((r) => r.mv != null && r.mv > 0);
            if (withMv.length < 2) return null;
            const total = withMv.reduce((s2, r) => s2 + (r.mv as number), 0);
            const palette = ["var(--info)", "var(--green)", "var(--warn)", "var(--violet)", "var(--cyan)", "var(--red)", "color-mix(in srgb, var(--green) 50%, var(--warn))", "color-mix(in srgb, var(--red) 50%, var(--warn))", "color-mix(in srgb, var(--info) 50%, var(--violet))", "var(--muted)"];
            const sorted = [...withMv].sort((a, b) => (b.mv as number) - (a.mv as number));
            return (
              <div className="section" style={{ marginBottom: 12 }}>
                <h2>{t("portfolio.allocation.title")}<span className="src" style={{ marginLeft: 8 }}>{t("portfolio.allocation.caption")}</span></h2>
                <div style={{ display: "flex", height: 14, borderRadius: 7, overflow: "hidden", border: "1px solid var(--border)" }}>
                  {sorted.map((r, i) => (
                    <div key={r.id} title={`${nameOf(r.symbol, lang)} ${((r.mv as number) / total * 100).toFixed(1)}%`}
                      style={{ width: `${(r.mv as number) / total * 100}%`, background: palette[i % palette.length] }} />
                  ))}
                </div>
                <div className="src" style={{ fontSize: 11, marginTop: 5, display: "flex", gap: 10, flexWrap: "wrap" }}>
                  {sorted.slice(0, 8).map((r, i) => (
                    <span key={r.id}><span style={{ color: palette[i % palette.length] }}>■</span> {nameOf(r.symbol, lang)} {((r.mv as number) / total * 100).toFixed(0)}%</span>
                  ))}
                </div>
              </div>
            );
          })()}
          <div className="section" style={{ overflowX: "auto" }}>
            <h2>{t("portfolio.holdings.title")}</h2>
            <table>
              <thead>
                <tr><th>{t("portfolio.holdings.cols.symbol")}</th><th>{t("portfolio.holdings.cols.qty")}</th><th>{t("portfolio.holdings.cols.cost")}</th><th>{t("portfolio.holdings.cols.price")}</th><th>{t("portfolio.holdings.cols.value")}</th><th>{t("portfolio.holdings.cols.pnl")}</th><th>{t("portfolio.holdings.cols.pnlPct")}</th><th>{t("portfolio.holdings.cols.currency")}</th><th></th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/symbol/?s=${encodeURIComponent(r.symbol)}`} style={{ color: "var(--accent)" }}>{nameOf(r.symbol, lang)}</Link> <span className="src">{r.symbol}</span></td>
                    <td>{fmt(r.qty, 6)}</td>
                    <td>{fmt(r.cost)}</td>
                    <td>{fmt(r.price)}</td>
                    <td>{fmt(r.mv)}
                      {(() => {
                        const nq = night.map[r.symbol];
                        if (!nq || marketStatus(r.symbol.split(":")[0]).open || r.qty == null) return null;
                        const nmv = nq.mark * r.qty;
                        const d = r.mv ? (nmv / r.mv - 1) * 100 : null;
                        return (
                          <div className="src" style={{ fontSize: 11 }}>
                            🌙 {fmt(nmv)}{d != null && Math.abs(d) >= 0.3 && (
                              <span className={d >= 0 ? "up" : "down"}> {d >= 0 ? "+" : ""}{d.toFixed(1)}%</span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className={r.pnl == null ? "muted" : r.pnl >= 0 ? "up" : "down"}>{r.pnl == null ? "—" : `${r.pnl >= 0 ? "+" : ""}${fmt(r.pnl)}`}</td>
                    <td className={r.pnlPct == null ? "muted" : r.pnlPct >= 0 ? "up" : "down"}>{r.pnlPct == null ? "—" : `${r.pnlPct >= 0 ? "+" : ""}${r.pnlPct.toFixed(2)}%`}</td>
                    <td className="muted">{r.currency || "—"}</td>
                    <td><button type="button" className="linklike" style={{ color: "var(--red)" }} onClick={() => remove(r)}
                      aria-label={`${t("portfolio.holdings.remove")} ${r.symbol}`}>{t("portfolio.holdings.remove")}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="section">
            <h2>{t("portfolio.totals.title")}
              <label style={{ marginLeft: 12, fontSize: 12, color: "var(--muted)", fontWeight: 400, cursor: "pointer" }}>
                <input type="checkbox" checked={toUSD} onChange={(e) => setToUSD(e.target.checked)} disabled={!fx} style={{ marginRight: 4 }} />
                {t(fx ? "portfolio.totals.toUsd" : "portfolio.totals.toUsdLoading")}
              </label>
            </h2>
            <table>
              <thead><tr><th>{t("portfolio.totals.cols.currency")}</th><th>{t("portfolio.totals.cols.value")}</th><th>{t("portfolio.totals.cols.cost")}</th><th>{t("portfolio.totals.cols.pnl")}</th><th>{t("portfolio.totals.cols.ret")}</th></tr></thead>
              <tbody>
                {totals.map(([cur, sum]) => (
                  <tr key={cur}>
                    <td>{cur}</td>
                    <td>{fmt(sum.mv)}</td>
                    <td>{fmt(sum.cost)}</td>
                    <td className={sum.pnl >= 0 ? "up" : "down"}>{sum.pnl >= 0 ? "+" : ""}{fmt(sum.pnl)}</td>
                    <td className={sum.pnl >= 0 ? "up" : "down"}>{sum.cost ? `${sum.pnl >= 0 ? "+" : ""}${((sum.pnl / sum.cost) * 100).toFixed(2)}%` : "—"}</td>
                  </tr>
                ))}
                {toUSD && fx && (() => {
                  let mv = 0, cost = 0, skipped: string[] = [];
                  for (const [cur, sum] of totals) {
                    const r = usdRate(cur);
                    if (r == null) { skipped.push(cur); continue; }
                    mv += sum.mv * r; cost += sum.cost * r;
                  }
                  const pnl = mv - cost;
                  return (
                    <tr style={{ borderTop: "2px solid var(--border)" }}>
                      <td><strong>{t("portfolio.totals.usdTotal")}</strong>{skipped.length > 0 && <span className="src">{t("portfolio.totals.excluded", { list: skipped.join("/") })}</span>}</td>
                      <td><strong>{fmt(mv)}</strong></td>
                      <td>{fmt(cost)}</td>
                      <td className={pnl >= 0 ? "up" : "down"}><strong>{pnl >= 0 ? "+" : ""}{fmt(pnl)}</strong></td>
                      <td className={pnl >= 0 ? "up" : "down"}>{cost ? `${pnl >= 0 ? "+" : ""}${((pnl / cost) * 100).toFixed(2)}%` : "—"}</td>
                    </tr>
                  );
                })()}
              </tbody>
            </table>
            <p className="src" style={{ marginTop: 8 }}>
              {toUSD && fx
                ? t("portfolio.totals.noteConverted", { source: fx.source, date: fx.date })
                : t("portfolio.totals.noteSeparate")}
            </p>
          </div>
        </>
      ) : (
        <EmptyState title={t("portfolio.emptyTitle")}>{t("portfolio.empty")}</EmptyState>
      )}

      <div className="disclaimer">{t("portfolio.disclaimer")}</div>
    </div>
  );
}
