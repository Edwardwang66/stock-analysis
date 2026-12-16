"use client";
import { useEffect, useState } from "react";
import { getRepoWatchlist, getStanceHistory, getStockNote, type StockNote } from "@/lib/feed";
import { methodText } from "@/lib/feedText";
import { term, useT } from "@/lib/i18n";

const STANCE: Record<string, string> = { "看多": "var(--up)", "看空": "var(--down)", "中性": "var(--warn)" }; // i18n-ignore: feed 里的态度标识
const TRAIL_GLYPH: Record<string, string> = { "看多": "▲", "看空": "▼", "中性": "●" }; // i18n-ignore: feed 里的态度标识

// 每日个股解读 —— 由 stock-notes 工作流(stock_core/jobs/stock_notes.py)生成,存在 feed/stock-notes/。
// 没有解读时静默(只在有数据时显示),避免占位噪音;但本仓自带 AAPL 占位示例演示形态。
export default function AINote({ symbol }: { symbol: string }) {
  const [note, setNote] = useState<StockNote | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [inPool, setInPool] = useState(false);
  const [trail, setTrail] = useState<{ date: string; stance: string }[]>([]);
  const t = useT();

  useEffect(() => {
    let alive = true;
    setLoaded(false); setNote(null); setInPool(false); setTrail([]);
    getStockNote(symbol).then((n) => { if (alive) { setNote(n); setLoaded(true); } });
    getRepoWatchlist().then((w) => { if (alive) setInPool((w?.symbols ?? []).includes(symbol)); }).catch(() => {});
    getStanceHistory().then((h) => {
      if (!alive || !h) return;
      setTrail(h.slice(-14).flatMap((d) => (d.stances?.[symbol] ? [{ date: d.date, stance: d.stances[symbol] }] : [])));
    }).catch(() => {});
    return () => { alive = false; };
  }, [symbol]);

  if (!loaded) return null;
  if (!note) {
    // 在云端分析池但当日还没投递 → 显示待投递占位(而不是看起来"没有这个功能")
    if (inPool) {
      return (
        <div className="section">
          <h2>🤖 {t("widgets.aiNote.title")}<span className="badge" style={{ marginLeft: 8, fontSize: 11 }}>{t("widgets.aiNote.queued")}</span></h2>
          <p className="src">{t("widgets.aiNote.queuedNote")}</p>
        </div>
      );
    }
    return null; // 不在池内则不显示
  }
  const method = note.methodology ? methodText(t, note.methodology) : null;

  return (
    <div className="section">
      <h2>
        🤖 {t("widgets.aiNote.title")}{" "}
        <span className="badge" style={{ borderColor: STANCE[note.stance] || "var(--border)", color: STANCE[note.stance] || "var(--muted)", fontSize: 12 }}>
          {term(t, note.stance)}
        </span>
        {note._placeholder && <span className="badge" style={{ marginLeft: 8, fontSize: 11 }}>{t("widgets.aiNote.sample")}</span>}
        {note.intraday_update && <span className="badge" style={{ marginLeft: 8, fontSize: 11, borderColor: "var(--warn)", color: "var(--warn)" }}>{t("widgets.aiNote.intraday")}</span>}
      </h2>
      {method && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "2px 0 10px" }}>
          {method.td9 && <span className="badge" style={{ fontSize: 11 }}>{t("widgets.aiNote.method.td9")} {method.td9}</span>}
          {method.week52 && <span className="badge" style={{ fontSize: 11 }}>{t("widgets.aiNote.method.week52")} {method.week52}</span>}
          {method.supertrend && <span className="badge" style={{ fontSize: 11 }}>ST {method.supertrend}</span>}
          {method.chan && <span className="badge" style={{ fontSize: 11 }}>{t("widgets.aiNote.method.chan")} {method.chan}</span>}
          {note.methodology?.rs != null && <span className="badge" style={{ fontSize: 11, color: note.methodology.rs >= 80 ? "var(--up)" : undefined }}>RS {note.methodology.rs}</span>}
        </div>
      )}
      {note.intraday_update && (
        <p className="src" style={{ color: "var(--warn)", marginTop: 0 }}>⚡ {note.intraday_update.at}:{note.intraday_update.note}</p>
      )}
      {trail.length >= 2 && (
        <p className="src" style={{ margin: "0 0 8px", letterSpacing: 2 }}>
          {t("widgets.aiNote.trail", { n: trail.length })}
          {trail.map((d, i) => (
            <span key={i} title={`${d.date} ${term(t, d.stance)}`} style={{ color: STANCE[d.stance] || "var(--muted)" }}>
              {TRAIL_GLYPH[d.stance] || "·"}
            </span>
          ))}
          {trail.length >= 2 && trail[trail.length - 2].stance !== trail[trail.length - 1].stance && (
            <span style={{ marginLeft: 8, color: "var(--warn)", letterSpacing: 0 }}>
              {t("widgets.aiNote.trailChange", { prev: term(t, trail[trail.length - 2].stance), now: term(t, trail[trail.length - 1].stance) })}
            </span>
          )}
        </p>
      )}
      <p style={{ fontSize: 14, lineHeight: 1.7 }}>{note.view}</p>
      <table>
        <tbody>
          {note.thesis && <tr><th style={{ width: 80 }}>{t("widgets.aiNote.fields.thesis")}</th><td>{note.thesis}</td></tr>}
          {note.earnings && <tr><th>{t("widgets.aiNote.fields.earnings")}</th><td>{note.earnings}</td></tr>}
          {note.news && <tr><th>{t("widgets.aiNote.fields.news")}</th><td>{note.news}</td></tr>}
          {note.risks && <tr><th>{t("widgets.aiNote.fields.risks")}</th><td>{note.risks}</td></tr>}
        </tbody>
      </table>
      {note.fundamentals && Object.values(note.fundamentals).some(Boolean) && (
        <>
          <h3 style={{ fontSize: 13, margin: "12px 0 6px", color: "var(--muted)" }}>
            📊 {t("widgets.aiNote.fundamentals")}
            {note.fundamentals.verdict && (
              <span className="badge" style={{ marginLeft: 8, fontSize: 11 }}>{term(t, note.fundamentals.verdict)}</span>
            )}
          </h3>
          <table>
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
        <p className="src" style={{ marginTop: 8 }}>
          {t("widgets.aiNote.sources")}{note.sources.map((s, i) => (
            <span key={i}>{i > 0 && " · "}<a href={s.url} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>{s.title}</a></span>
          ))}
        </p>
      )}
      <p className="src" style={{ marginTop: 8 }}>
        {note.date} · {note.model || "rules"} · {t("widgets.aiNote.producedBy")} · <strong>{t("widgets.aiNote.disclaimer")}</strong>
      </p>
    </div>
  );
}
