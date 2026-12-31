"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { type Quote } from "@/lib/datasource";
import { useLang, useT } from "@/lib/i18n";
import { cnLimitTag, marketOf, nameOf } from "@/lib/markets";
import { nightGap, useNightQuotes } from "@/lib/nightquotes";
import { getRsRanks, type RsTable } from "@/lib/feed";
import { marketStatus } from "@/lib/marketstatus";
import { fmtPrice } from "@/lib/price";
import { useUrlState } from "@/lib/urlState";
import Segmented from "@/components/ui/Segmented";
import { LoadingState } from "@/components/ui/State";

type HeatMode = "pct" | "rs";
const HEAT_MODES: readonly HeatMode[] = ["pct", "rs"];

// 纯展示组件:与行情卡片共用同一份 quotes(父级单一数据源),保证看板各区数值一致。
interface Tile { symbol: string; pct: number | null; price: number | null }

// 强度(0–1)→ 瓦片配色:涨跌色按强度与面板底色混合;颜色够深时文字换成反色保证可读。
function tileStyle(direction: "up" | "down" | null, strength: number): { background: string; color: string } {
  if (!direction) return { background: "var(--panel-2)", color: "var(--muted)" };
  const share = Math.round(Math.max(0, Math.min(1, strength)) * 100);
  return { background: `color-mix(in srgb, var(--${direction}) ${share}%, var(--panel))`, color: share >= 58 ? "var(--on-strong)" : "var(--text)" };
}
// 涨跌幅 → 瓦片配色(±5% 封顶)
function pctStyle(pct: number | null) {
  if (pct == null) return tileStyle(null, 0);
  const x = Math.max(-5, Math.min(5, pct)) / 5; // [-1,1]
  return tileStyle(x >= 0 ? "up" : "down", 0.22 + 0.63 * Math.abs(x));
}
// 相对强度(1–99)→ 瓦片配色(50 为分界)
function rsStyle(rs: number | null | undefined) {
  if (rs == null) return tileStyle(null, 0);
  return tileStyle(rs >= 50 ? "up" : "down", 0.2 + (Math.abs(rs - 50) / 49) * 0.65);
}

let _rsCache: RsTable | null = null;
/** limit: 瓦片多于这个数时只显示涨幅最大和最小的各一半,其余收起(「全部」视图用,避免页面过长)。 */
function Tiles({ symbols, quotes, mode, limit }: { symbols: string[]; quotes: Record<string, Quote | null>; mode: "pct" | "rs"; limit?: number }) {
  const [expanded, setExpanded] = useState(false);
  const lang = useLang();
  const t = useT();
  const night = useNightQuotes();
  const [rsT, setRsT] = useState<RsTable | null>(_rsCache);
  useEffect(() => {
    if (mode === "rs" && !_rsCache) getRsRanks().then((d) => { _rsCache = d; setRsT(d); }).catch(() => {});
  }, [mode]);
  const tiles = useMemo<(Tile & { night?: boolean })[]>(
    () => symbols.map((s) => {
      // 🌙 闭市 + 有 HIP-3 映射 → 从前收算到夜盘价(上一交易日 + 夜盘),与其他瓦片同一个起点
      const q = quotes[s], nq = night.map[s];
      if (q && nq && nightGap(nq, q.price) != null && !marketStatus(marketOf(s)).open) {
        return { symbol: s, pct: (nq.mark / (q.price - (q.change ?? 0)) - 1) * 100, price: nq.mark, night: true };
      }
      return { symbol: s, pct: q?.changePct ?? null, price: q?.price ?? null };
    }).sort((a, b) => (b.pct ?? -99) - (a.pct ?? -99)),
    [quotes, symbols, night],
  );
  const collapsible = limit != null && tiles.length > limit + 4;
  const visible = collapsible && !expanded ? [...tiles.slice(0, limit / 2), ...tiles.slice(-limit / 2)] : tiles;
  return (
    <>
    <div className="heatmap">
      {visible.map((tile) => (
        <Link key={tile.symbol} href={`/symbol/?s=${encodeURIComponent(tile.symbol)}`}>
          <div
            className="tile"
            style={{ ...(mode === "rs" ? rsStyle(rsT?.ranks?.[tile.symbol.replace(/^US:/, "")]?.rs) : pctStyle(tile.pct)),
              ...(cnLimitTag(tile.symbol, tile.pct) ? { border: "1.5px solid var(--warn)", boxShadow: "0 0 6px color-mix(in srgb, var(--warn) 40%, transparent)" } : {}) }}
            title={`${nameOf(tile.symbol, lang)} ${fmtPrice(tile.price)} · ${tile.pct == null ? "—" : `${tile.pct >= 0 ? "+" : ""}${tile.pct.toFixed(2)}%`}${tile.night ? t("widgets.heatmap.tagNight") : marketOf(tile.symbol) === "CRYPTO" ? "(24h)" : t("widgets.heatmap.tagSession")}`}
          >
            <div className="tile-name">{tile.night ? "🌙" : ""}{nameOf(tile.symbol, lang)}</div>
            <div className="tile-pct">{mode === "rs"
              ? (() => { const v = rsT?.ranks?.[tile.symbol.replace(/^US:/, "")]?.rs; return v == null ? "—" : `RS ${v}`; })()
              : tile.pct == null ? "—" : `${tile.pct >= 0 ? "+" : ""}${tile.pct.toFixed(2)}%`}</div>
          </div>
        </Link>
      ))}
    </div>
    {collapsible && (
      <button type="button" className="linklike text-md" aria-expanded={expanded} style={{ margin: "8px 0 2px" }}
        onClick={() => setExpanded((v) => !v)}>
        {expanded ? t("widgets.heatmap.showExtremes") : t("widgets.heatmap.showAll", { n: tiles.length })}
      </button>
    )}
    </>
  );
}

export default function Heatmap({
  symbols,
  quotes,
  loading = false,
  sections = null,
  limit,
}: {
  symbols: string[];
  quotes: Record<string, Quote | null>;
  loading?: boolean;
  /** 分区渲染(如「全部」视图按市场拆分,避免 24h 与当日涨跌混排) */
  sections?: { label: string; symbols: string[] }[] | null;
  /** 不分区时的瓦片上限(手机上的单一市场视图用);分区渲染固定每区 18 张 */
  limit?: number;
}) {
  const [mode, pickMode] = useUrlState<HeatMode>("heat", "pct", { allowed: HEAT_MODES, storageKey: "heatmap:mode" });
  const t = useT();
  if (loading || (!symbols.length && !sections?.length)) return <LoadingState rows={3} label={t("widgets.heatmap.loading")} />;
  const chips = (
    <div className="mb-2">
      <Segmented<HeatMode> label={t("widgets.heatmap.modeLabel")} value={mode} onChange={pickMode} size="sm"
        options={[{ value: "pct", label: t("widgets.heatmap.modePct") }, { value: "rs", label: t("widgets.heatmap.modeRs") }]} />
    </div>
  );

  if (sections?.length) {
    return (
      <div>
        {chips}
        {sections.map((sec) => (
          <div key={sec.label} className="mb-3">
            <div className="src" style={{ margin: "0 0 5px" }}>{sec.label}</div>
            <Tiles symbols={sec.symbols} quotes={quotes} mode={mode} limit={18} />
          </div>
        ))}
      </div>
    );
  }
  return <div>{chips}<Tiles symbols={symbols} quotes={quotes} mode={mode} limit={limit} /></div>;
}
