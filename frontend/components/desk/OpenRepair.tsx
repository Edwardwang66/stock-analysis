"use client";
// 🌗 夜盘→开盘修复表(美股开盘后显示):盘前的隔夜跳空,开盘后收回了多少。
import Link from "next/link";

import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import type { RepairRow } from "@/lib/overnight";

const signed = (pct: number) => `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}`;

export default function OpenRepair({ rows }: { rows: RepairRow[] }) {
  const t = useT();
  const lang = useLang();
  return (
    <div className="section mt-1">
      <h2>🌗 {t("desk.repair.title")}
        <span className="src ml-3">
          {t("desk.repair.sub", { date: rows[0].prev_session.slice(5) })}
        </span>
      </h2>
      <div className="row gap-2 wrap">
        {rows.map((r) => (
          <Link key={r.symbol} href={`/symbol/?s=${encodeURIComponent(r.listing)}`} className="badge text-sm"
 style={{ padding: "5px 10px" }}>
            {nameOf(r.listing, lang)}
            <span className={r.gap_pct >= 0 ? "up" : "down"}> {t("desk.repair.night", { pct: signed(r.gap_pct) })}</span>
            <span className={r.nowPct >= 0 ? "up" : "down"}> → {t("desk.repair.now", { pct: signed(r.nowPct) })}</span>
            {r.gap_pct < 0 && (
              <span className={`ml-1 ${r.repaired >= 0.7 ? "c-green" : r.repaired >= 0.3 ? "c-warn" : "c-red"}`}>
                {r.repaired < 0 ? t("desk.repair.widened") : t("desk.repair.repaired", { pct: (r.repaired * 100).toFixed(0) })}
              </span>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
