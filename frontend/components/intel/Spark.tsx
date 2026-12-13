"use client";
import { DOWN, UP } from "./helpers";

/** 迷你走势卡:标题 + 折线 + 最新值(可带涨跌幅)。 */
export default function Spark({ label, values, last, lastText }: {
  label: string;
  values: (number | null)[];
  last?: { close: number | null; change_pct: number | null };
  lastText?: string;
}) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null);
  const w = 200, h = 44;
  let path = "";
  if (pts.length >= 2) {
    const vs = pts.map((p) => p[1]);
    const min = Math.min(...vs), max = Math.max(...vs);
    const sx = (i: number) => (i / (values.length - 1 || 1)) * w;
    const sy = (v: number) => 4 + (1 - (v - min) / (max - min || 1)) * (h - 8);
    path = pts.map(([i, v], j) => `${j ? "L" : "M"}${sx(i).toFixed(1)} ${sy(v).toFixed(1)}`).join(" ");
  }
  const up = pts.length >= 2 ? pts[pts.length - 1][1] >= pts[0][1] : true;
  return (
    <div className="card">
      <div className="src">{label}</div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none">
        {path && <path d={path} fill="none" stroke={up ? UP : DOWN} strokeWidth="1.8" />}
      </svg>
      <div style={{ fontSize: 13, fontWeight: 600 }}>
        {lastText ?? (last?.close != null ? last.close.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—")}
        {last?.change_pct != null && (
          <span style={{ color: last.change_pct >= 0 ? UP : DOWN, marginLeft: 6, fontWeight: 400 }}>
            {last.change_pct >= 0 ? "+" : ""}{last.change_pct.toFixed(2)}%
          </span>
        )}
      </div>
    </div>
  );
}
