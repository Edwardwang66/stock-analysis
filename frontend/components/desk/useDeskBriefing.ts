"use client";
// 📌 今日要点(纯前端聚合现有 feed)。
import { useMemo } from "react";

import type { EventHeatDoc, OvernightDoc, RsTable } from "@/lib/feed";
import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";

import { chanLabel, perpLocal, today, type Quotes, type Row } from "./helpers";
import type { ChanActive, ScreenerDay } from "./useDeskFeeds";

export interface BriefItem { icon: string; text: string; href?: string }

export interface BriefingInput {
  ovn: OvernightDoc | null;
  wl: string[];
  rows: Row[];
  quotes: Quotes;
  chanA: ChanActive[];
  scrHist: ScreenerDay[];
  heat: EventHeatDoc | null;
  rs: RsTable | null;
  mdPre: string | null;
  mdIntra: string | null;
  mdClose: string | null;
}

export function useDeskBriefing(input: BriefingInput): BriefItem[] {
  const t = useT();
  const lang = useLang();
  const { ovn, wl, rows, quotes, chanA, scrHist, heat, rs, mdPre, mdIntra, mdClose } = input;
  return useMemo(() => {
    const out: BriefItem[] = [];
    // 1) 宏观:期货 + 亚洲最大异动
    if (ovn?.futures && ovn.date === today()) {
      const f = Object.values(ovn.futures).map((x) => `${x.name.replace("期货", "")} ${x.pct >= 0 ? "+" : ""}${x.pct}%`).join(" / "); // i18n-ignore: feed 里的期货名称后缀
      const asia = Object.values(ovn.asia ?? {}).sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))[0];
      const asiaText = asia
        ? ` · ${t("desk.briefing.asiaTop", { name: asia.name, pct: `${asia.pct >= 0 ? "+" : ""}${asia.pct}%` })}`
        : "";
      out.push({ icon: "🌐", text: `${t("desk.briefing.futures", { list: f })}${asiaText}` });
    }
    // 2) 夜盘预警:perp_movers ∩ 自选池
    const wlCodes = new Set(wl.filter((x) => x.startsWith("US:")).map((x) => x.slice(3)).concat(wl.includes("KR:000660") ? ["SKHX"] : []));
    const pm = (ovn?.perp_movers ?? []).filter((x) => wlCodes.has(x.symbol)).slice(0, 4);
    if (pm.length) {
      const list = pm.map((x) => `${nameOf(perpLocal(x.symbol), lang)} ${x.chg24h >= 0 ? "+" : ""}${x.chg24h}%`).join(" · ");
      out.push({ icon: "🌙", text: t("desk.briefing.nightMovers", { list }) });
    }
    // 2.5) 盘中自选大动(任意市场 |当日|≥4%)
    const big = rows.filter((r) => r.tags.includes("watch"))
      .map((r) => ({ r, pc: quotes[r.symbol]?.changePct }))
      .filter((x): x is { r: typeof rows[number]; pc: number } => x.pc != null && Math.abs(x.pc) >= 4)
      .sort((a, b) => Math.abs(b.pc) - Math.abs(a.pc))
      .slice(0, 4);
    if (big.length) {
      const list = big.map((x) => `${nameOf(x.r.symbol, lang)} ${x.pc >= 0 ? "+" : ""}${x.pc.toFixed(1)}%`).join(" · ");
      out.push({ icon: "⚡", text: t("desk.briefing.bigMovers", { list }) });
    }
    // 3) 缠论信号 ∩ 自选池
    const ca = chanA.filter((a) => wlCodes.has(a.symbol)).slice(0, 5);
    if (ca.length) {
      const list = ca.map((a) => `${nameOf(`US:${a.symbol}`, lang)} ${chanLabel(t, a.kind)}`).join(" · ");
      out.push({ icon: "☯", text: t("desk.briefing.chanSignals", { list }), href: "/tracker/" });
    }
    // 4) 选股名单变动(今日 vs 上一交易日)
    if (scrHist.length >= 2) {
      const cur = new Set(scrHist[scrHist.length - 1].items.map((x) => x.symbol));
      const prev = new Set(scrHist[scrHist.length - 2].items.map((x) => x.symbol));
      const added = [...cur].filter((x) => !prev.has(x));
      const dropped = [...prev].filter((x) => !cur.has(x));
      if (added.length || dropped.length) {
        const head = t("desk.briefing.listAdded", { n: added.length });
        const names = `${added.slice(0, 3).map((x) => nameOf(x, lang)).join("/")}${added.length > 3 ? "…" : ""}`;
        const addedText = added.length ? t("desk.briefing.withNames", { head, names }) : head;
        out.push({ icon: "📈", text: `${addedText} · ${t("desk.briefing.listDropped", { n: dropped.length })}`, href: "/screener/" });
      }
    }
    // 4.5) 领涨且动量加速(RS≥85 且 r63-r126≥25pp)
    if (rs?.ranks) {
      const acc = Object.entries(rs.ranks)
        .filter(([, v]) => (v.rs ?? 0) >= 85 && v.r63 != null && v.r126 != null && v.r63 - v.r126 >= 25)
        .sort((a, b) => (b[1].r63! - b[1].r126!) - (a[1].r63! - a[1].r126!))
        .slice(0, 4);
      if (acc.length) {
        const list = acc.map(([k, v]) => `${nameOf(`US:${k}`, lang)}(RS${v.rs}·+${(v.r63! - v.r126!).toFixed(0)}pp)`).join(" · ");
        out.push({ icon: "🚀", text: t("desk.briefing.accelerating", { list }) });
      }
    }
    // 5) 高波动 top
    const h0 = heat?.items?.[0];
    if (h0) {
      const key = h0.lows > h0.highs ? "desk.briefing.hottestLows" : h0.highs > h0.lows ? "desk.briefing.hottestHighs" : "desk.briefing.hottest";
      out.push({ icon: "🔥", text: t(key, { name: nameOf(h0.symbol, lang), n: h0.total }) });
    }
    // 6) Winter 盘前观点(报告已投时抽首两行)
    if (mdPre) {
      const lines = mdPre.split("\n").map((x) => x.replace(/^#+\s*/, "").trim()).filter((x) => x && !x.startsWith("---"));
      const gist = lines.slice(0, 2).join(" / ").slice(0, 120);
      if (gist) out.push({ icon: "🌅", text: t("desk.briefing.preView", { gist }), href: "/reports/" });
    }
    // 7) OpenClaw 节拍
    const mark = (md: string | null) => (md ? "✅" : "⏳");
    out.push({ icon: "🤖", text: t("desk.briefing.reports", { pre: mark(mdPre), intra: mark(mdIntra), close: mark(mdClose) }), href: "/reports/" });
    return out;
  }, [ovn, wl, rows, quotes, chanA, scrHist, heat, rs, mdPre, mdIntra, mdClose, lang, t]);
}
