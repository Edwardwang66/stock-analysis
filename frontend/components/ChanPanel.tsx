"use client";
import { useMemo } from "react";
import type { Bar } from "@/lib/datasource";
import { computeChan } from "@/lib/chan";
import { useLang, useT, type Key } from "@/lib/i18n";
import { priceDecimals } from "@/lib/price";

const UP = "var(--up)", DOWN = "var(--down)", WARN = "var(--warn)", MUT = "var(--muted)";
const KIND_LABEL: Record<string, Key> = {
  "1B": "widgets.chan.kinds.b1", "2B": "widgets.chan.kinds.b2", "3B": "widgets.chan.kinds.b3",
  "1S": "widgets.chan.kinds.s1", "2S": "widgets.chan.kinds.s2", "3S": "widgets.chan.kinds.s3",
};

function fmtD(t: number): string {
  const d = new Date(t * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** 缠论面板:背驰度徽章 + 当前结构 + 买卖点历史表(含事后表现)。methodology §4 前端实装。 */
export default function ChanPanel({ bars }: { bars: Bar[] }) {
  const lang = useLang();
  const t = useT();
  const chan = useMemo(() => (bars.length >= 8 ? computeChan(bars) : null), [bars, lang]);
  const rows = useMemo(() => {
    if (!chan) return [];
    const idxByTime = new Map(bars.map((b, i) => [b.time, i]));
    return chan.points.slice(-10).reverse().map((p) => {
      const i = idxByTime.get(p.time);
      const after = (n: number) =>
        i != null && i + n < bars.length ? (bars[i + n].close / p.price - 1) * 100 : null;
      return { ...p, r5: after(5), r20: after(20) };
    });
  }, [chan, bars]);

  if (!chan || !chan.strokes.length) return null;
  const dv = chan.divergence;
  const last = chan.strokes[chan.strokes.length - 1];
  const piv = chan.pivots[chan.pivots.length - 1];
  const price = bars[bars.length - 1]?.close;

  const cell = (v: number | null) =>
    v == null ? <td className="muted">—</td>
      : <td className={v >= 0 ? "up" : "down"}>{v >= 0 ? "+" : ""}{v.toFixed(1)}%</td>;

  return (
    <div className="section">
      <h2>
        ☯ {t("widgets.chan.title")}
        <span className="badge" style={{ marginLeft: 8, fontSize: 11, color: last.dir === "up" ? UP : DOWN, borderColor: last.dir === "up" ? UP : DOWN }}>
          {t(last.dir === "up" ? "widgets.chan.strokeUp" : "widgets.chan.strokeDown")}
        </span>
        {piv && price != null && (
          <span className="badge ml-2 text-xs">
            {t("widgets.chan.pivot", {
              zd: piv.zd.toFixed(priceDecimals(piv.zd)), zg: piv.zg.toFixed(priceDecimals(piv.zg)),
              where: t(price > piv.zg ? "widgets.chan.above" : price < piv.zd ? "widgets.chan.below" : "widgets.chan.inside"),
            })}
          </span>
        )}
        {dv && dv.degree > 0 && dv.priceExtended && (
          <span className="badge" style={{
            marginLeft: 6, fontSize: 11,
            color: dv.significant ? (dv.side === "top" ? DOWN : UP) : WARN,
            borderColor: dv.significant ? (dv.side === "top" ? DOWN : UP) : WARN,
          }}>
            {t(dv.side === "top" ? "widgets.chan.topDiv" : "widgets.chan.bottomDiv")}{dv.significant ? "✓" : "?"} {t("widgets.chan.degree", { pct: (dv.degree * 100).toFixed(0) })}
          </span>
        )}
      </h2>
      <p className="src" style={{ marginTop: 0 }}>{chan.note}</p>
      {dv && dv.degree > 0 && dv.priceExtended && (
        <p className="src" style={{ color: MUT }}>
          {t("widgets.chan.confirm", {
            extreme: t(dv.side === "top" ? "widgets.chan.newHigh" : "widgets.chan.newLow"),
            a: dv.priceExtended ? "✓" : "✗", b: dv.difPull ? "✓" : "✗", c: dv.difPeakShrink ? "✓" : "✗",
          })}
        </p>
      )}
      {rows.length > 0 && (
        <div className="scroll-x">
          <table>
            <thead><tr><th>{t("widgets.chan.cols.date")}</th><th>{t("widgets.chan.cols.point")}</th><th>{t("widgets.chan.cols.price")}</th><th>{t("widgets.chan.cols.bars5")}</th><th>{t("widgets.chan.cols.bars20")}</th><th>{t("widgets.chan.cols.basis")}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.time}${r.kind}`}>
                  <td className="muted">{fmtD(r.time)}</td>
                  <td style={{ color: r.kind.endsWith("B") ? UP : DOWN }}>{KIND_LABEL[r.kind] ? t(KIND_LABEL[r.kind]) : r.kind}</td>
                  <td>{r.price.toFixed(priceDecimals(r.price))}</td>
                  {cell(r.r5)}
                  {cell(r.r20)}
                  <td className="src">{r.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="src mt-2">
        {t("widgets.chan.footer")}
      </p>
    </div>
  );
}
