"use client";
// ❓ 功能地图:全站能力一页说明(给 Edward 和新用户的导览;口径细节见 docs/methodology.md)。
import Link from "next/link";
import Nav from "@/components/Nav";
import LangSelect from "@/components/LangSelect";
import { useT, type Key } from "@/lib/i18n";

// 条目写成词典键的前缀:"help.home.tickers" 对应 help.home.tickers.name(左栏)与 .desc(右栏)。
type ItemOf<K> = K extends `help.${infer Rest}.name` ? `help.${Rest}` : never;
type ItemKey = ItemOf<Key>;

const SECTIONS: { title: Key; href: string; items: ItemKey[] }[] = [
  {
    title: "help.home.title", href: "/",
    items: [
      "help.home.tickers", "help.home.indices", "help.home.overnight",
      "help.home.pool", "help.home.lang", "help.home.nav",
    ],
  },
  {
    title: "help.desk.title", href: "/desk/",
    items: [
      "help.desk.brief", "help.desk.intraday", "help.desk.openclaw", "help.desk.overnight",
      "help.desk.volatile", "help.desk.rrg", "help.desk.table",
    ],
  },
  {
    title: "help.symbol.title", href: "/symbol/?s=US:NVDA",
    items: ["help.symbol.radar", "help.symbol.chart", "help.symbol.chan", "help.symbol.ai", "help.symbol.compare"],
  },
  {
    title: "help.tracker.title", href: "/tracker/",
    items: ["help.tracker.picks", "help.tracker.winRate", "help.tracker.chanStats"],
  },
  {
    title: "help.reports.title", href: "/reports/",
    items: ["help.reports.read", "help.reports.alerts"],
  },
  {
    title: "help.intel.title", href: "/intel/",
    items: ["help.intel.quant", "help.intel.screener", "help.intel.pipeline"],
  },
  {
    title: "help.automation.title", href: "/desk/",
    items: [
      "help.automation.intraday", "help.automation.premarket", "help.automation.screener", "help.automation.digest",
      "help.automation.snapshot", "help.automation.hyperliquid", "help.automation.audit",
    ],
  },
];

export default function HelpPage() {
  const t = useT();
  return (
    <div className="container">
      <div className="header">
        <h1>{t("help.page.heading")}</h1>
        <span className="tag">{t("help.page.tagline")}</span>
        <span style={{ marginLeft: "auto" }} />
        <LangSelect />
      </div>
      <Nav />

      {SECTIONS.map((sec) => (
        <div className="section" key={sec.title}>
          <h2><Link href={sec.href} style={{ color: "var(--text)" }}>{t(sec.title)}</Link>
            <Link href={sec.href} className="src" style={{ marginLeft: 10, color: "var(--accent)" }}>{t("help.page.open")}</Link></h2>
          <table>
            <tbody>
              {sec.items.map((item) => (
                <tr key={item}>
                  <th style={{ width: 180, fontWeight: 600 }}>{t(`${item}.name`)}</th>
                  <td className="src" style={{ fontSize: 13 }}>{t(`${item}.desc`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <div className="disclaimer">
        {t("help.page.team")}{" "}
        {t("help.page.disclaimerLead")}<strong>{t("help.page.disclaimerStrong")}</strong>{t("help.page.disclaimerTail")}
      </div>
    </div>
  );
}
