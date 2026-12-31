"use client";
// ⏰ 告警中心:价格提醒统一管理(纯前端 localStorage;闭市时夜盘永续价也参与触发)。
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { clearTriggered, createAlert, restoreAlerts, getAlerts, pollAlerts, removeAlert, type PriceAlert } from "@/lib/alerts";
import { getQuotes, type Quote } from "@/lib/datasource";
import { nameOf } from "@/lib/markets";
import { useLang, useT } from "@/lib/i18n";
import { useNightQuotes } from "@/lib/nightquotes";
import { fmtPrice } from "@/lib/price";
import { normalizeSymbol } from "@/lib/symbols";
import { fmtDateTime, useTz } from "@/lib/timefmt";
import { toast } from "@/lib/toast";
import { EmptyState } from "@/components/ui/State";
import SymbolHint from "@/components/ui/SymbolHint";

export default function AlertsPage() {
  const lang = useLang();
  const t = useT();
  const tz = useTz();
  const night = useNightQuotes();
  const [list, setList] = useState<PriceAlert[]>([]);
  const [quotes, setQuotes] = useState<Record<string, Quote | null>>({});
  const [sym, setSym] = useState("");
  const [target, setTarget] = useState("");
  const [saving, setSaving] = useState(false);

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
  // 本页也参与触发检查(开着告警页守盘的场景),与首页同一套逻辑。定时器不能依赖 quotes:
  // 报价每到一只就重来一次,30 秒永远走不完。
  useEffect(() => {
    const check = () => { if (!document.hidden) pollAlerts(); };
    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const active = useMemo(() => list.filter((a) => !a.triggeredAt), [list]);
  const fired = useMemo(() => list.filter((a) => a.triggeredAt).sort((a, b) => (b.triggeredAt ?? 0) - (a.triggeredAt ?? 0)), [list]);

  const resolved = normalizeSymbol(sym);
  const canAdd = resolved != null && Number(target) > 0 && !saving;
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!resolved || !canAdd) return;
    setSaving(true);
    const created = await createAlert(resolved, Number(target));
    setSaving(false);
    if (!created) { toast(t("alerts.create.noPrice", { symbol: resolved }), { tone: "error" }); return; }
    toast(t("alerts.create.added", { symbol: resolved, target }), { tone: "success" });
    setSym(""); setTarget("");
  };
  // 删除立即生效,用 toast 给撤销,不弹确认框
  const remove = (a: PriceAlert) => {
    removeAlert(a.id);
    toast(t("alerts.list.removed", { symbol: a.symbol }), { actionLabel: t("state.undo"), onAction: () => restoreAlerts([a]) });
  };
  const clearFired = () => {
    const removed = clearTriggered();
    if (removed.length) toast(t("alerts.list.cleared", { n: removed.length }), { actionLabel: t("state.undo"), onAction: () => restoreAlerts(removed) });
  };

  const row = (a: PriceAlert) => {
    const q = quotes[a.symbol];
    const nq = night.usClosed ? night.map[a.symbol] : undefined;
    const cur = q?.price ?? null;
    const checked = nq?.mark ?? cur;   // 闭市时有夜盘价的按夜盘价检查
    const dist = checked ? ((a.target / checked - 1) * 100) : null;
    return (
      <tr key={a.id}>
        <td><Link href={`/symbol/?s=${encodeURIComponent(a.symbol)}`} className="c-accent">{nameOf(a.symbol, lang)}</Link>
          <span className="src ml-2">{a.symbol}</span></td>
        <td>{a.dir === "above" ? "≥" : "≤"} {a.target}</td>
        <td>{fmtPrice(cur)}
          {nq && <span className="src ml-2">🌙 {fmtPrice(nq.mark)}</span>}</td>
        <td className={dist == null ? "muted" : Math.abs(dist) < 2 ? "up" : undefined}>
          {dist == null ? "—" : `${dist >= 0 ? "+" : ""}${dist.toFixed(1)}%`}
        </td>
        <td className="muted text-sm">
          {a.triggeredAt
            ? t("alerts.list.fired", { price: String(a.triggeredPrice), time: fmtDateTime(a.triggeredAt, tz) })
            : t(nq ? "alerts.list.watchingNight" : "alerts.list.watching")}
        </td>
        <td><button type="button" className="linklike c-red" onClick={() => remove(a)}
          aria-label={`${t("alerts.list.remove")} ${a.symbol} ${a.target}`}>{t("alerts.list.remove")}</button></td>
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
        <h1>{t("alerts.header.title")}</h1>
        <span className="tag">{t("alerts.header.tag")}</span>
        <span className="ml-auto" />
      </div>

      <div className="section">
        <h2>{t("alerts.create.title")}</h2>
        <form onSubmit={add} className="form-row">
          <input className="field" value={sym} onChange={(e) => setSym(e.target.value)} placeholder={t("alerts.create.symbol")}
            aria-label={t("alerts.create.symbol")} autoCapitalize="characters" autoComplete="off" spellCheck={false} style={{ width: 170 }} />
          <input className="field" value={target} onChange={(e) => setTarget(e.target.value)} placeholder={t("alerts.create.target")}
            aria-label={t("alerts.create.target")} inputMode="decimal" style={{ width: 130 }} />
          <button type="submit" className="btn" disabled={!canAdd}>{t(saving ? "alerts.create.checking" : "alerts.create.submit")}</button>
          <SymbolHint input={sym} />
        </form>
        <p className="src" style={{ margin: "10px 0 0" }}>{t("alerts.create.hint")}</p>
      </div>

      <div className="section scroll-x">
        <h2>{t("alerts.list.activeTitle", { n: active.length })}</h2>
        {active.length ? (
          <table>
            <thead>{head}</thead>
            <tbody>{active.map(row)}</tbody>
          </table>
        ) : <EmptyState title={t("alerts.list.empty")}>{t("alerts.list.emptyHint")}</EmptyState>}
      </div>

      {fired.length > 0 && (
        <div className="section scroll-x">
          <h2>{t("alerts.list.firedTitle", { n: fired.length })}
            <button type="button" className="linklike ml-3 text-sm" onClick={clearFired}>{t("alerts.list.clearFired")}</button>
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
