"use client";
// 📜 报告中心:盘前与收盘前简报、当日个股汇总(以及 6 月以前的盘中滚动报告)站内阅读。
// 数据 = feed/screener/analysis-*.md(raw GitHub 即时可见);最近 N 个交易日探测存在性。
import { useEffect, useState } from "react";
import { getAnalysisMd } from "@/lib/feed";
import { useT, type Key } from "@/lib/i18n";
import { useUrlState } from "@/lib/urlState";
import Markdown from "@/components/ui/Markdown";
import { EmptyState, LoadingState } from "@/components/ui/State";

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
  // 展开的那一篇写进地址栏(?open=2026-12-16-close),链接可以直接指到某一篇
  const [open, setOpen] = useUrlState<string>("open", "");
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
  const idOf = (i: Item) => `${i.date}-${i.kind}`;
  const picked = items.find((i) => idOf(i) === open) ?? null;
  // 宽屏上左边是列表、右边是正文,没选时默认显示最新一篇;手机上先看列表,点开一篇后只显示正文
  const shown = picked ?? items[0] ?? null;
  const dates = Array.from(new Set(items.map((i) => i.date)));

  return (
    <div className="container">
      <div className="header">
        <h1>{t("reports.header.title")}</h1>
        <span className="tag">{t("reports.header.tag", { n: DAYS })}</span>
      </div>

      {loading && items.length === 0 && <LoadingState rows={5} label={t("reports.list.scanning")} />}
      {!loading && items.length === 0 && (
        <EmptyState title={t("reports.list.emptyTitle")}>{t("reports.list.empty", { n: DAYS })}</EmptyState>
      )}

      {items.length > 0 && (
        <div className="reports" data-open={picked ? "true" : "false"}>
          <nav className="reports-list" aria-label={t("reports.list.label")}>
            {dates.map((date) => (
              <div key={date} className="reports-day">
                <div className="reports-date">
                  {date}{date === todayKey && <span className="badge" style={{ marginLeft: 8, fontSize: 11 }}>{t("reports.list.today")}</span>}
                </div>
                {items.filter((i) => i.date === date).map((i) => (
                  <button key={idOf(i)} type="button" className="reports-item" aria-current={shown && idOf(shown) === idOf(i) ? "true" : undefined}
                    onClick={() => setOpen(idOf(i))}>
                    <span aria-hidden="true">{i.icon}</span>
                    <span className="reports-item-label">{t(i.label)}</span>
                    <span className="src">{t("reports.list.lines", { lines: i.text.split("\n").filter(Boolean).length })}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>

          {shown && (
            <article className="reports-article" aria-labelledby="report-title">
              <button type="button" className="linklike reports-back" onClick={() => setOpen("")}>← {t("reports.list.all")}</button>
              <header className="reports-head">
                <h2 id="report-title">{shown.icon} {t(shown.label)}</h2>
                <span className="src">{shown.date} · {t("reports.list.stats", { chars: shown.text.length.toLocaleString(), lines: shown.text.split("\n").filter(Boolean).length })}</span>
              </header>
              <Markdown text={shown.text.trim()} />
            </article>
          )}
        </div>
      )}

      <div className="disclaimer">{t("reports.disclaimer.lead")}<strong>{t("reports.disclaimer.strong")}</strong>{t("reports.disclaimer.tail")}</div>
    </div>
  );
}
