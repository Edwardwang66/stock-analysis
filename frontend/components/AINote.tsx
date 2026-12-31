"use client";
import { useEffect, useState } from "react";
import { getNotesIndex, getRepoWatchlist, getStanceHistory, getStockNote, type StanceDay, type StockNote } from "@/lib/feed";
import { methodText } from "@/lib/feedText";
import { term, useT } from "@/lib/i18n";
import { isCurrent, stanceTrail } from "@/lib/notes";

const STANCE: Record<string, string> = { "看多": "var(--up)", "看空": "var(--down)", "中性": "var(--warn)" }; // i18n-ignore: feed 里的态度标识
const TRAIL_GLYPH: Record<string, string> = { "看多": "▲", "看空": "▼", "中性": "●" }; // i18n-ignore: feed 里的态度标识

// 每日个股解读 —— 由 stock-notes 工作流(stock_core/jobs/stock_notes.py)生成,存在 feed/stock-notes/。
// 没有解读时静默(只在有数据时显示),避免占位噪音;但本仓自带 AAPL 占位示例演示形态。
// 移出自选池的标的不再更新,留下的是当时的解读:标明日期,立场不上色,也不显示九转、SuperTrend 等当时的数值。
export default function AINote({ symbol }: { symbol: string }) {
  const [note, setNote] = useState<StockNote | null>(null);
  const [current, setCurrent] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [inPool, setInPool] = useState(false);
  const [history, setHistory] = useState<StanceDay[]>([]);
  const t = useT();

  useEffect(() => {
    let alive = true;
    setLoaded(false); setNote(null); setInPool(false);
    Promise.all([getStockNote(symbol), getNotesIndex()]).then(([n, index]) => {
      if (!alive) return;
      setNote(n); setCurrent(!!n && isCurrent(index, symbol, n.date)); setLoaded(true);
    });
    getRepoWatchlist().then((w) => { if (alive) setInPool((w?.symbols ?? []).includes(symbol)); }).catch(() => {});
    getStanceHistory().then((h) => { if (alive) setHistory(h ?? []); }).catch(() => {});
    return () => { alive = false; };
  }, [symbol]);

  if (!loaded) return null;
  if (!note) {
    // 在云端分析池但当日还没投递 → 显示待投递占位(而不是看起来"没有这个功能")
    if (inPool) {
      return (
        <div className="section">
          <h2>🤖 {t("widgets.aiNote.title")}<span className="badge ml-2 text-xs">{t("widgets.aiNote.queued")}</span></h2>
          <p className="src">{t("widgets.aiNote.queuedNote")}</p>
        </div>
      );
    }
    return null; // 不在池内则不显示
  }
  const method = current && note.methodology ? methodText(t, note.methodology) : null;
  const stanceColor = current ? STANCE[note.stance] : undefined;
  const trail = stanceTrail(history, symbol, note);
  const prev = trail.at(-2);

  return (
    <div className="section">
      <h2>
        🤖 {t("widgets.aiNote.title")}{" "}
        <span className="badge text-sm" style={{ borderColor: stanceColor || "var(--border)", color: stanceColor || "var(--muted)" }}>
          {current ? term(t, note.stance) : t("widgets.aiNote.stanceThen", { stance: term(t, note.stance) })}
        </span>
        {current
          ? <span className="src ml-2">{note.session ? t("widgets.aiNote.basis", { date: note.session.slice(5) }) : t("widgets.aiNote.written", { date: note.date.slice(5) })}</span>
          : <span className="badge ml-2 text-xs c-warn" style={{ borderColor: "var(--warn)" }}>{t("widgets.aiNote.old", { date: note.date })}</span>}
        {note._placeholder && <span className="badge ml-2 text-xs">{t("widgets.aiNote.sample")}</span>}
        {note.intraday_update && <span className="badge ml-2 text-xs c-warn" style={{ borderColor: "var(--warn)" }}>{t("widgets.aiNote.intraday")}</span>}
      </h2>
      {method && (
        <div className="row gap-2 wrap" style={{ margin: "2px 0 10px" }}>
          {method.td9 && <span className="badge text-xs">{t("widgets.aiNote.method.td9")} {method.td9}</span>}
          {method.week52 && <span className="badge text-xs">{t("widgets.aiNote.method.week52")} {method.week52}</span>}
          {method.supertrend && <span className="badge text-xs">ST {method.supertrend}</span>}
          {method.chan && <span className="badge text-xs">{t("widgets.aiNote.method.chan")} {method.chan}</span>}
          {note.methodology?.rs != null && <span className="badge" style={{ fontSize: 11, color: note.methodology.rs >= 80 ? "var(--up)" : undefined }}>RS {note.methodology.rs}</span>}
        </div>
      )}
      {note.intraday_update && (
        <p className="src c-warn" style={{ marginTop: 0 }}>⚡ {note.intraday_update.at}:{note.intraday_update.note}</p>
      )}
      {prev && (
        <p className="src" style={{ margin: "0 0 8px", letterSpacing: 2 }}>
          {t("widgets.aiNote.trail", { n: trail.length })}
          {trail.map((d, i) => (
            <span key={i} title={`${d.date} ${term(t, d.stance)}`} style={{ color: STANCE[d.stance] || "var(--muted)" }}>
              {TRAIL_GLYPH[d.stance] || "·"}
            </span>
          ))}
          {prev.stance !== note.stance && (
            <span className="ml-2 c-warn" style={{ letterSpacing: 0 }}>
              {t("widgets.aiNote.trailChange", { prevDate: prev.date.slice(5), prev: term(t, prev.stance), date: note.date.slice(5), now: term(t, note.stance) })}
            </span>
          )}
        </p>
      )}
      <p style={{ fontSize: 14, lineHeight: 1.7 }}>{note.view}</p>
      <table className="table-prose">
        <tbody>
          {note.thesis && <tr><th style={{ width: 80 }}>{t("widgets.aiNote.fields.thesis")}</th><td>{note.thesis}</td></tr>}
          {note.earnings && <tr><th>{t("widgets.aiNote.fields.earnings")}</th><td>{note.earnings}</td></tr>}
          {note.news && <tr><th>{t("widgets.aiNote.fields.news")}</th><td>{note.news}</td></tr>}
          {note.risks && <tr><th>{t("widgets.aiNote.fields.risks")}</th><td>{note.risks}</td></tr>}
        </tbody>
      </table>
      {note.fundamentals && Object.values(note.fundamentals).some(Boolean) && (
        <>
          <h3 className="text-md muted" style={{ margin: "12px 0 6px" }}>
            📊 {t("widgets.aiNote.fundamentals")}
            {note.fundamentals.verdict && (
              <span className="badge ml-2 text-xs">{term(t, note.fundamentals.verdict)}</span>
            )}
          </h3>
          <table className="table-prose">
            <tbody>
              {note.fundamentals.valuation && <tr><th style={{ width: 80 }}>{t("widgets.aiNote.fields.valuation")}</th><td>{note.fundamentals.valuation}</td></tr>}
              {note.fundamentals.quality && <tr><th>{t("widgets.aiNote.fields.quality")}</th><td>{note.fundamentals.quality}</td></tr>}
              {note.fundamentals.catalysts && <tr><th>{t("widgets.aiNote.fields.catalysts")}</th><td>{note.fundamentals.catalysts}</td></tr>}
              {note.fundamentals.peers && <tr><th>{t("widgets.aiNote.fields.peers")}</th><td>{note.fundamentals.peers}</td></tr>}
            </tbody>
          </table>
        </>
      )}
      {note.sources && note.sources.length > 0 && (
        <p className="src mt-2">
          {t("widgets.aiNote.sources")}{note.sources.map((s, i) => (
            <span key={i}>{i > 0 && " · "}<a href={s.url} target="_blank" rel="noreferrer" className="c-accent">{s.title}</a></span>
          ))}
        </p>
      )}
      <p className="src mt-2">
        {note.date} · {note.model || "rules"} · {t("widgets.aiNote.producedBy")} · <strong>{t("widgets.aiNote.disclaimer")}</strong>
      </p>
    </div>
  );
}
