"use client";
// 同行业关联(静态行业映射内的邻居,最多 10 只)。
import Link from "next/link";

import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import { sectorLabel } from "@/lib/names";
import { SECTORS, sectorOf } from "@/lib/sectors";

export default function PeerLinks({ symbol }: { symbol: string }) {
  const lang = useLang();
  const t = useT();
  const sec = sectorOf(symbol, null);
  if (!sec || sec === "其他") return null; // i18n-ignore: 行业映射的兜底标识
  const peers = Object.entries(SECTORS)
    .filter(([sym2, s2]) => s2 === sec && sym2 !== symbol)
    .map(([sym2]) => sym2)
    .slice(0, 10);
  if (!peers.length) return null;
  return (
    <div className="section">
      <h2>🧩 {t("symbol.peers.title", { sector: sectorLabel(sec, lang) })}</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {peers.map((p2) => (
          <Link key={p2} href={`/symbol/?s=${encodeURIComponent(p2)}`} className="badge"
            style={{ fontSize: 12, padding: "5px 10px", color: "var(--accent)" }}>
            {nameOf(p2, lang)}
          </Link>
        ))}
      </div>
    </div>
  );
}
