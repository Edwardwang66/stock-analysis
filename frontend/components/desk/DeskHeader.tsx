"use client";
// 页头:标题、池子概况、日报入口与语言/时钟/时区切换。
import LangSelect from "@/components/LangSelect";
import LiveClock from "@/components/LiveClock";
import TzSelect from "@/components/TzSelect";
import type { ScreenerList } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { MUT } from "./helpers";

export default function DeskHeader({ count, scr }: { count: number; scr: ScreenerList | null }) {
  const t = useT();
  return (
    <div className="header">
      <h1>📋 {t("desk.header.title")}</h1>
      <span className="tag">{t("desk.header.tag", { n: count, date: scr?.date ?? "—", threshold: scr?.threshold ?? 80 })}</span>
      <a href="https://github.com/Edwardwang66/stock-analysis/issues?q=is%3Aissue+label%3Adaily-digest" target="_blank" rel="noreferrer"
        className="btn" style={{ marginLeft: "auto", background: "transparent", border: "1px solid var(--border)", color: MUT }}>📬 {t("desk.header.digest")}</a>
      <LangSelect />
      <LiveClock />
      <TzSelect />
    </div>
  );
}
