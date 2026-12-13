"use client";
// 缠论结构的文字说明(结构本身叠加在主图上)。
import { computeChan } from "@/lib/chan";
import type { Bar } from "@/lib/datasource";
import { useT } from "@/lib/i18n";

import { splitSlot } from "./helpers";

export default function ChanNote({ bars }: { bars: Bar[] }) {
  const t = useT();
  const [before, after] = splitSlot(t("symbol.chan.credit"), "link");
  return (
    <div className="section">
      <h2>{t("symbol.chan.title")}</h2>
      <p style={{ color: "var(--muted)", fontSize: 13 }}>{computeChan(bars).note}</p>
      <p className="src">{t("symbol.chan.hint")}
        {" "}{before}<a href="https://guanchaotv.com/" target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>{t("symbol.chan.creditName")}</a>{after}</p>
    </div>
  );
}
