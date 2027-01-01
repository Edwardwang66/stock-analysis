"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getQuotes, type Quote } from "@/lib/datasource";
import { getForex, marketCurrency, type Forex } from "@/lib/forex";
import { nameOf } from "@/lib/markets";
import { addHolding, allocation, getHoldings, legend, removeHolding, restoreHolding, usdTotal, type Holding } from "@/lib/portfolio";
import { fmtPrice } from "@/lib/price";
import { normalizeSymbol } from "@/lib/symbols";
import { toast } from "@/lib/toast";
import { EmptyState } from "@/components/ui/State";
import SymbolHint from "@/components/ui/SymbolHint";
import { agoShort, fmtTime, useNow, useTz } from "@/lib/timefmt";
import { useLang, useT } from "@/lib/i18n";
import { nightGap, useNightQuotes } from "@/lib/nightquotes";
import { NAME_DB } from "@/lib/names";
import { marketStatus } from "@/lib/marketstatus";

const fmt = (n: number | null | undefined, d = 2) =>
  n == null || !isFinite(n) ? "—" : (Number(n.toFixed(d)) || 0).toLocaleString(undefined, { maximumFractionDigits: d });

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
    return { ...h, q, price, mv, costTotal, pnl, pnlPct, currency: q?.currency || marketCurrency(h.symbol) };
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
  const usd = toUSD && fx ? usdTotal(rows, fx) : null;
  // 合计里少算了哪几笔必须写明,否则看不出合计偏小
  const uncounted = usd ? usd.excluded : rows.filter((r) => r.mv == null || !r.currency);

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
          {/* 持仓占比横条 */}
          {(() => {
            const parts = allocation(rows, fx);
            if (!parts || parts.length < 2) return null;
            const palette = ["var(--info)", "var(--green)", "var(--warn)", "var(--violet)", "var(--cyan)", "var(--red)", "color-mix(in srgb, var(--green) 50%, var(--warn))", "color-mix(in srgb, var(--red) 50%, var(--warn))", "color-mix(in srgb, var(--info) 50%, var(--violet))"];
            const { shown, rest, restShare } = legend(parts);
            const color = (i: number) => (i < shown.length ? palette[i] : "var(--muted)");
            return (
              <div className="section mb-3">
                <h2>{t("portfolio.allocation.title")}<span className="src ml-2">{t("portfolio.allocation.caption")}</span></h2>
                <div className="row" style={{ height: 14, borderRadius: 7, overflow: "hidden", border: "1px solid var(--border)" }}>
                  {parts.map(({ row: r, share }, i) => (
                    <div key={r.id} title={`${nameOf(r.symbol, lang)} ${(share * 100).toFixed(1)}%`}
                      style={{ width: `${share * 100}%`, background: color(i) }} />
                  ))}
                </div>
                <div className="src text-xs row gap-3 wrap" style={{ marginTop: 5 }}>
                  {shown.map(({ row: r, share }, i) => (
                    <span key={r.id}><span style={{ color: color(i) }}>■</span> {nameOf(r.symbol, lang)} {(share * 100).toFixed(0)}%</span>
                  ))}
                  {rest.length > 0 && (
                    <span title={rest.map((p) => `${nameOf(p.row.symbol, lang)} ${(p.share * 100).toFixed(1)}%`).join(" · ")}>
                      <span className="muted">■</span> {t("portfolio.allocation.rest", { n: rest.length, pct: (restShare * 100).toFixed(0) })}
                    </span>
                  )}
                </div>
              </div>
            );
          })()}
          <div className="section scroll-x">
            <h2>{t("portfolio.holdings.title")}</h2>
            <table>
              <thead>
                <tr><th>{t("portfolio.holdings.cols.symbol")}</th><th>{t("portfolio.holdings.cols.qty")}</th><th>{t("portfolio.holdings.cols.cost")}</th><th>{t("portfolio.holdings.cols.price")}</th><th>{t("portfolio.holdings.cols.value")}</th><th>{t("portfolio.holdings.cols.pnl")}</th><th>{t("portfolio.holdings.cols.pnlPct")}</th><th>{t("portfolio.holdings.cols.currency")}</th><th></th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/symbol/?s=${encodeURIComponent(r.symbol)}`} className="c-accent">{nameOf(r.symbol, lang)}</Link> <span className="src">{r.symbol}</span></td>
                    <td>{fmt(r.qty, 6)}</td>
                    <td>{fmtPrice(r.cost)}</td>
                    <td>{fmtPrice(r.price)}</td>
                    <td>{fmt(r.mv)}
                      {(() => {
                        const nq = night.map[r.symbol];
                        if (!nq || marketStatus(r.symbol.split(":")[0]).open || r.qty == null) return null;
                        const gap = nightGap(nq, r.price);
                        if (gap == null) return null;
                        return (
                          <div className="src text-xs">
                            🌙 {fmt(nq.mark * r.qty)}{Math.abs(gap) >= 0.003 && (
                              <span className={gap >= 0 ? "up" : "down"}> {gap >= 0 ? "+" : ""}{(gap * 100).toFixed(1)}%</span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className={r.pnl == null ? "muted" : r.pnl >= 0 ? "up" : "down"}>{r.pnl == null ? "—" : `${r.pnl >= 0 ? "+" : ""}${fmt(r.pnl)}`}</td>
                    <td className={r.pnlPct == null ? "muted" : r.pnlPct >= 0 ? "up" : "down"}>{r.pnlPct == null ? "—" : `${r.pnlPct >= 0 ? "+" : ""}${r.pnlPct.toFixed(2)}%`}</td>
                    <td className="muted">{r.currency || "—"}</td>
                    <td><button type="button" className="linklike c-red" onClick={() => remove(r)}
                      aria-label={`${t("portfolio.holdings.remove")} ${r.symbol}`}>{t("portfolio.holdings.remove")}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="section">
            <h2>{t("portfolio.totals.title")}
              <label className="ml-3 text-sm muted pointer" style={{ fontWeight: 400 }}>
                <input type="checkbox" checked={toUSD} onChange={(e) => setToUSD(e.target.checked)} disabled={!fx} className="mr-1" />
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
                {usd && (() => {
                  const pnl = usd.mv - usd.cost;
                  return (
                    <tr style={{ borderTop: "2px solid var(--border)" }}>
                      <td><strong>{t("portfolio.totals.usdTotal")}</strong></td>
                      <td><strong>{fmt(usd.mv)}</strong></td>
                      <td>{fmt(usd.cost)}</td>
                      <td className={pnl >= 0 ? "up" : "down"}><strong>{pnl >= 0 ? "+" : ""}{fmt(pnl)}</strong></td>
                      <td className={pnl >= 0 ? "up" : "down"}>{usd.cost ? `${pnl >= 0 ? "+" : ""}${((pnl / usd.cost) * 100).toFixed(2)}%` : "—"}</td>
                    </tr>
                  );
                })()}
              </tbody>
            </table>
            {updatedAt && uncounted.length > 0 && (
              <p className="text-sm c-warn mt-2">{t("portfolio.totals.uncounted", { n: uncounted.length, list: uncounted.map((r) => r.symbol).join(", ") })}</p>
            )}
            <p className="src mt-2">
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
