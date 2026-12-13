"use client";
import type { Position, Signals } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { DOWN, num, pct, UP } from "./helpers";

/** 当前做多做空簿:多空两侧各列前几名。 */
export default function BookSection({ sig }: { sig: Signals | null }) {
  const t = useT();
  const longs = (sig?.positions || []).filter((p) => p.side === "LONG").slice(-8).reverse();
  const shorts = (sig?.positions || []).filter((p) => p.side === "SHORT").slice(0, 8);
  return (
    <div className="section">
      <h2>⑤ {t("intel.book.title")} {sig && <span className="src">{t("intel.book.summary", {
        asof: sig.asof, long: sig.n_long, short: sig.n_short, gross: num(sig.gross_leverage), net: pct(sig.net_exposure, 2),
      })}</span>}</h2>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16 }}>
        <BookTable title={t("intel.book.longs")} rows={longs} color={UP} />
        <BookTable title={t("intel.book.shorts")} rows={shorts} color={DOWN} />
      </div>
      <p className="src" style={{ marginTop: 8 }}>{t("intel.book.legend")}</p>
    </div>
  );
}

function BookTable({ title, rows, color }: { title: string; rows: Position[]; color: string }) {
  const t = useT();
  return (
    <div>
      <div className="src" style={{ color, fontWeight: 600, marginBottom: 6 }}>{title}</div>
      <table>
        <thead><tr><th>{t("intel.book.ticker")}</th><th>{t("intel.book.weight")}</th><th>s</th><th>hl</th><th>H</th><th>{t("intel.book.sector")}</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={6} className="src">—</td></tr>}
          {rows.map((p) => (
            <tr key={p.ticker}>
              <td style={{ fontWeight: 600 }}>{p.ticker}</td>
              <td style={{ color }}>{(p.weight * 100).toFixed(2)}%</td>
              <td>{p.s_score?.toFixed(2)}</td>
              <td>{p.halflife_days}</td>
              <td style={{ color: (p.hurst || 0) > 0.55 ? DOWN : "inherit" }}>{p.hurst}</td>
              <td className="src">{p.sector}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
