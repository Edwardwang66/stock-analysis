"use client";
// 📡 信号雷达:个股页顶部一行看全方法论结论(九转/RS/52周/SuperTrend/缠论/Squeeze/AVWAP/夜盘)。
// 全部复用既有指标库,与图上开关同口径;多空计票给总倾向。非投资建议。
import { useEffect, useMemo, useState } from "react";
import type { Bar } from "@/lib/datasource";
import { anchoredVwap, superTrend, tdSetup, ttmSqueeze, volumeRatio } from "@/lib/indicators";
import { computeChan } from "@/lib/chan";
import { getRsRanks, type RsTable } from "@/lib/feed";
import { useLang, useT } from "@/lib/i18n";
import { nightGap, useNightQuotes } from "@/lib/nightquotes";
import { marketStatus } from "@/lib/marketstatus";
import { priceDecimals } from "@/lib/price";

const UP = "var(--up)", DOWN = "var(--down)", WARN = "var(--warn)", MUT = "var(--muted)";

interface Chip { label: string; tone: "up" | "down" | "warn" | "mut"; title: string; vote: -1 | 0 | 1 }

/** yearStart 是最近 52 周第一根 K 线的时间;取来的数据盖不住一年时为空。 */
export default function SignalRadar({ symbol, bars, yearStart }: { symbol: string; bars: Bar[]; yearStart: number | null }) {
  const [rs, setRs] = useState<RsTable | null>(null);
  useEffect(() => { getRsRanks().then(setRs).catch(() => {}); }, []);
  const night = useNightQuotes();
  const lang = useLang();
  const t = useT();

  const chips = useMemo<Chip[]>(() => {
    if (bars.length < 30) return [];
    const highs = bars.map((b) => b.high), lows = bars.map((b) => b.low), closes = bars.map((b) => b.close);
    const price = closes[closes.length - 1];
    const out: Chip[] = [];

    // 1) TD9 九转(最后一段 ≥4 才报)
    const td = tdSetup(highs, lows, closes);
    const lastTd = td.length ? td[td.length - 1] : null;
    if (lastTd && lastTd.idx >= bars.length - 3 && lastTd.count >= 4) {
      const exhaust = lastTd.count >= 7;
      out.push({
        label: `${t(lastTd.side === "buy" ? "widgets.radar.td9Buy" : "widgets.radar.td9Sell", { n: lastTd.count })}${lastTd.perfected ? "✓" : ""}`,
        tone: exhaust ? "warn" : "mut",
        title: t(lastTd.side === "buy" ? "widgets.radar.td9BuyTip" : "widgets.radar.td9SellTip"),
        vote: exhaust ? (lastTd.side === "buy" ? 1 : -1) : 0,
      });
    }
    // 2) RS + 52周(美股)
    const code = symbol.startsWith("US:") ? symbol.slice(3) : null;
    const rk = code ? rs?.ranks?.[code] : null;
    if (rk?.rs != null) {
      out.push({ label: `RS ${rk.rs}`, tone: rk.rs >= 80 ? "up" : rk.rs < 40 ? "down" : "mut",
                 title: t("widgets.radar.rsTip"), vote: rk.rs >= 80 ? 1 : rk.rs < 40 ? -1 : 0 });
      if (rk.w52dd != null) {
        const atHigh = rk.w52new || rk.w52dd >= -3;
        out.push({ label: rk.w52new ? t("widgets.radar.w52High") : t("widgets.radar.w52Off", { pct: rk.w52dd }),
                   tone: atHigh ? "up" : rk.w52dd <= -30 ? "down" : "mut",
                   title: t("widgets.radar.w52Tip"), vote: atHigh ? 1 : 0 });
      }
    }
    // 3) SuperTrend
    const { dir } = superTrend(highs, lows, closes);
    const d = dir[dir.length - 1];
    let flip = 0;
    for (let i = dir.length - 1; i > 0 && dir[i] === d; i--) flip = dir.length - i;
    out.push({ label: t(d > 0 ? "widgets.radar.stUp" : "widgets.radar.stDown", { n: flip }), tone: d > 0 ? "up" : "down",
               title: t(d > 0 ? "widgets.radar.stUpTip" : "widgets.radar.stDownTip", { n: flip }), vote: d > 0 ? 1 : -1 });
    // 4) 缠论
    const chan = computeChan(bars);
    const lastStroke = chan.strokes[chan.strokes.length - 1];
    if (lastStroke) {
      const lastPt = chan.points[chan.points.length - 1];
      const recentPt = lastPt && (() => {
        const idx = bars.findIndex((b) => b.time === lastPt.time);
        return idx >= bars.length - 5 ? lastPt : null;
      })();
      const dv = chan.divergence;
      const lbl = recentPt ? t("widgets.radar.chanPoint", { kind: recentPt.kind }) :
        dv && dv.significant ? t(dv.side === "top" ? "widgets.radar.chanTopDiv" : "widgets.radar.chanBottomDiv", { pct: (dv.degree * 100).toFixed(0) }) :
        t(lastStroke.dir === "up" ? "widgets.radar.chanUp" : "widgets.radar.chanDown");
      const bull = recentPt ? recentPt.kind.endsWith("B") : dv?.significant ? dv.side === "bottom" : lastStroke.dir === "up";
      out.push({ label: lbl, tone: bull ? "up" : "down", title: chan.note.slice(0, 80),
                 vote: recentPt || dv?.significant ? (bull ? 1 : -1) : 0 });
    }
    // 5) Squeeze
    const sq = ttmSqueeze(highs, lows, closes);
    const n1 = bars.length - 1;
    if (sq.on[n1]) out.push({ label: t("widgets.radar.sqzOn"), tone: "warn", title: t("widgets.radar.sqzOnTip"), vote: 0 });
    else if (sq.fired.slice(-3).some(Boolean)) {
      const up2 = (sq.mom[n1] ?? 0) >= 0;
      out.push({ label: t("widgets.radar.sqzFired", { arrow: up2 ? "↑" : "↓" }), tone: up2 ? "up" : "down", title: t("widgets.radar.sqzFiredTip"), vote: up2 ? 1 : -1 });
    }
    // 6) AVWAP(52周低锚;数据盖不住一年就找不到这个低点,不显示)
    const seg = yearStart == null ? [] : bars.filter((b) => b.time >= yearStart);
    let loI = 0;
    seg.forEach((b, i) => { if (b.low < seg[loI].low) loI = i; });
    const av = anchoredVwap(seg, loI);
    const a = av[av.length - 1];
    if (a != null) {
      out.push({ label: t(price >= a ? "widgets.radar.avwapAbove" : "widgets.radar.avwapBelow"), tone: price >= a ? "up" : "down",
                 title: t("widgets.radar.avwapTip", { price: a.toFixed(priceDecimals(a)) }), vote: price >= a ? 1 : -1 });
    }
    // 6.5) 量比(今量/20日均量)
    const vr = volumeRatio(bars.map((b) => b.volume));
    if (vr != null && isFinite(vr)) {
      out.push({ label: t("widgets.radar.volRatio", { x: vr.toFixed(1) }), tone: vr >= 2 ? "warn" : vr <= 0.5 ? "mut" : "mut",
                 title: t("widgets.radar.volRatioTip"), vote: 0 });
    }
    // 7) 夜盘(闭市)
    const nq = night.map[symbol];
    if (nq && !marketStatus(symbol.split(":")[0]).open) {
      const gap = nightGap(nq, price);
      if (gap != null) out.push({ label: `🌙 ${gap >= 0 ? "+" : ""}${(gap * 100).toFixed(1)}%`,
                 tone: gap >= 0 ? "up" : "down",
                 title: t("widgets.radar.nightTip"), vote: 0 });
    }
    return out;
  }, [bars, yearStart, rs, night, symbol, lang, t]);

  if (!chips.length) return null;
  const bulls = chips.filter((c) => c.vote > 0).length;
  const bears = chips.filter((c) => c.vote < 0).length;
  const TONE: Record<Chip["tone"], string> = { up: UP, down: DOWN, warn: WARN, mut: MUT };

  return (
    <div className="section mb-3" style={{ padding: "10px 14px" }}>
      <div className="row gap-2 wrap items-center">
        <span className="text-md" style={{ fontWeight: 700 }}>📡 {t("widgets.radar.title")}</span>
        <span className="badge" style={{ fontSize: 11, color: bulls > bears ? UP : bears > bulls ? DOWN : WARN }}
          title={t("widgets.radar.tallyTip")}>
          {t("widgets.radar.tally", { bulls, bears })}
        </span>
        {chips.map((c, i) => (
          <span key={i} className="badge text-xs" title={c.title}
 style={{ color: TONE[c.tone], borderColor: TONE[c.tone] }}>
            {c.label}
          </span>
        ))}
        <span className="src text-xs">{t("widgets.radar.hint")}</span>
      </div>
    </div>
  );
}
