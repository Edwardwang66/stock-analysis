"use client";
// 📜 报告中心:盘前与收盘前简报、当日个股汇总(以及 6 月以前的盘中滚动报告)站内阅读。
// 数据 = feed/screener/analysis-*.md(raw GitHub 即时可见);最近 N 个交易日探测存在性。
import Link from "next/link";
import Nav from "@/components/Nav";
import { useEffect, useState } from "react";
import { getAnalysisMd } from "@/lib/feed";
import LangSelect from "@/components/LangSelect";
import { useT, type Key } from "@/lib/i18n";

const DAYS = 5;
const KINDS: { k: "premarket" | "intraday" | "close" | ""; label: Key; icon: string }[] = [
  { k: "premarket", label: "terms.preMarket", icon: "🌅" },
  { k: "intraday", label: "reports.kinds.intraday", icon: "⚡" },
  { k: "close", label: "reports.kinds.close", icon: "🔔" },
  { k: "", label: "reports.kinds.summary", icon: "📋" },
];

function lastTradingDays(n: number): string[] {
  const out: string[] = [];
  const d = new Date();
  while (out.length < n) {
    const dow = d.getUTCDay();
    if (dow >= 1 && dow <= 5) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}

interface Item { date: string; kind: typeof KINDS[number]["k"]; label: Key; icon: string; text: string }

export default function ReportsPage() {
  const t = useT();
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      const days = lastTradingDays(DAYS);
      const found: Item[] = [];
      // 逐日逐类探测(串行按天、并行按类,控请求峰值)
      for (const date of days) {
        const r = await Promise.all(KINDS.map(async (kk) => {
          const text = await getAnalysisMd(kk.k, date);
          return text ? { date, kind: kk.k, label: kk.label, icon: kk.icon, text } : null;
        }));
        for (const x of r) if (x) found.push(x);
        if (!alive) return;
        setItems([...found]);
      }
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const todayKey = new Date().toISOString().slice(0, 10);

  return (
    <div className="container">
      <div className="header">
        <h1>📜 {t("reports.header.title")}</h1>
        <span className="tag">{t("reports.header.tag", { n: DAYS })}</span>
        <span style={{ marginLeft: "auto" }} />
        <LangSelect />
      </div>
      <Nav />

      {loading && items.length === 0 && <div className="loading">{t("reports.list.scanning")}</div>}
      {!loading && items.length === 0 && (
        <div className="hint">{t("reports.list.empty", { n: DAYS })}</div>
      )}

      {Array.from(new Set(items.map((i) => i.date))).map((date) => (
        <div className="section" key={date}>
          <h2>{date}{date === todayKey && <span className="badge" style={{ marginLeft: 8, fontSize: 11 }}>{t("reports.list.today")}</span>}
            <span className="src" style={{ marginLeft: 10 }}>
              {KINDS.map((kk) => {
                const has = items.some((i) => i.date === date && i.kind === kk.k);
                return <span key={kk.k} style={{ marginRight: 10, opacity: has ? 1 : 0.4 }}>{kk.icon} {t(kk.label)} {has ? "✅" : "—"}</span>;
              })}
            </span>
          </h2>
          {items.filter((i) => i.date === date).map((i) => {
            const id = `${i.date}-${i.kind}`;
            const isOpen = open === id;
            return (
              <div key={id} style={{ marginBottom: 8 }}>
                <button className="linklike" style={{ fontSize: 13 }} onClick={() => setOpen(isOpen ? null : id)}>
                  {isOpen ? "▼" : "▶"} {i.icon} {t(i.label)}
                  <span className="src" style={{ marginLeft: 8 }}>
                    {t("reports.list.stats", { chars: i.text.length.toLocaleString(), lines: i.text.split("\n").filter(Boolean).length })}
                  </span>
                </button>
                {isOpen && (
                  <pre style={{ whiteSpace: "pre-wrap", fontSize: 13, lineHeight: 1.75, color: "var(--text)",
                                background: "var(--bg)", borderRadius: 8, padding: 14, marginTop: 6, maxHeight: 560, overflow: "auto" }}>
                    {i.text.trim()}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      ))}

      <div className="disclaimer">{t("reports.disclaimer.lead")}<strong>{t("reports.disclaimer.strong")}</strong>{t("reports.disclaimer.tail")}</div>
    </div>
  );
}
