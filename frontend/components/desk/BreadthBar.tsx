"use client";
// 池内宽度分布条(全部行情就位后显示)。
import { useT } from "@/lib/i18n";

import type { Quotes, Row } from "./helpers";

export default function BreadthBar({ rows, quotes }: { rows: Row[]; quotes: Quotes }) {
  const t = useT();
  const pcs = rows.map((r) => quotes[r.symbol]?.changePct).filter((x): x is number => x != null);
  if (pcs.length < 30) return null;
  const buckets = [-3, -1, 0, 1, 3];
  const cnt = [0, 0, 0, 0, 0, 0];
  for (const p2 of pcs) {
    let i = buckets.findIndex((b) => p2 < b);
    if (i === -1) i = 5;
    cnt[i]++;
  }
  const colors = [
    "color-mix(in srgb, var(--down) 78%, var(--text))", "var(--down)", "color-mix(in srgb, var(--down) 45%, var(--panel))",
    "color-mix(in srgb, var(--up) 45%, var(--panel))", "var(--up)", "color-mix(in srgb, var(--up) 78%, var(--text))",
  ];
  const labels = ["<-3%", "-3~-1", "-1~0", "0~1", "1~3", ">3%"];
  const total = pcs.length;
  const up = pcs.filter((x) => x > 0).length;
  const down = total - up - pcs.filter((x) => x === 0).length;
  const median = (pcs.sort((a, b) => a - b)[Math.floor(pcs.length / 2)] ?? 0).toFixed(2);
  return (
    <div style={{ margin: "2px 2px 10px" }}>
      <div style={{ display: "flex", height: 10, borderRadius: 6, overflow: "hidden", border: "1px solid var(--border)" }}
        title={cnt.map((c, i) => t("desk.breadth.bucket", { label: labels[i], n: c })).join(" · ")}>
        {cnt.map((c, i) => c > 0 && <div key={i} style={{ width: `${(c / total) * 100}%`, background: colors[i] }} />)}
      </div>
      <div className="src" style={{ fontSize: 11, marginTop: 3 }}>
        {t("desk.breadth.up")} <span className="up">{up}</span> / {t("desk.breadth.down")} <span className="down">{down}</span>
        · {t("desk.breadth.rest", { median, n: total })}
      </div>
    </div>
  );
}
