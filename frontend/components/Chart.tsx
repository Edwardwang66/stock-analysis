"use client";
import { useEffect, useRef, useState } from "react";
import { createChart, ColorType, LineStyle, CrosshairMode, PriceScaleMode, type IChartApi } from "lightweight-charts";
import type { Bar } from "@/lib/datasource";
import { useT } from "@/lib/i18n";
import { cssVar, useResolvedTheme, useUpDown } from "@/lib/prefs";
import { priceDecimals } from "@/lib/price";
import { useUrlList } from "@/lib/urlState";
import ToggleChip from "@/components/ui/ToggleChip";
import { anchoredVwap, sma, superTrend, tdSetup, ttmSqueeze, vsaSignals } from "@/lib/indicators";
import { computeChan } from "@/lib/chan";

type Overlay = "td" | "st" | "av" | "sq" | "fib" | "ichi" | "vsa" | "lv" | "chan";
const OVERLAYS: readonly Overlay[] = ["td", "st", "av", "sq", "fib", "ichi", "vsa", "lv", "chan"];
const DEFAULT_OVERLAYS: readonly Overlay[] = ["td"];

const MA = [
  { period: 20, tone: "info" },
  { period: 50, tone: "warn" },
  { period: 200, tone: "violet" },
] as const;

/** 画布只认具体色值:从样式表读当前主题与涨跌配色下的设计变量。带透明度的用 8 位十六进制。 */
function chartPalette() {
  const up = cssVar("--up", "#0b8468"), down = cssVar("--down", "#cc3d34"), muted = cssVar("--muted", "#66635b");
  return {
    bg: cssVar("--panel", "#ffffff"), text: cssVar("--text", "#1f1e1c"), grid: cssVar("--border", "#e3e0d6"),
    up, down, upFade: `${up}80`, downFade: `${down}80`, muted, mutedFade: `${muted}8c`,
    warn: cssVar("--warn", "#9a6200"), info: cssVar("--info", "#2c69bb"),
    violet: cssVar("--violet", "#8549b0"), cyan: cssVar("--cyan", "#0b7f92"),
  };
}

function fmtDate(t: number, daily: boolean): string {
  const d = new Date(t * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  const base = `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
  return !daily && (d.getUTCHours() || d.getUTCMinutes()) ? `${base} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC` : base;
}

export default function Chart({
  bars,
  compare = null,
  levels = null,
  yearStart = null,
}: {
  bars: Bar[];
  /** 最近 52 周第一根 K 线的时间;为空(数据盖不住一年)时 AVWAP 的锚点在全部 K 线里找 */
  yearStart?: number | null;
  /** 对比叠加:右轴切百分比模式,两边都按首值归一(TradingView 同款体验) */
  compare?: { name: string; bars: Bar[] } | null;
  /** 支撑压力水平线组(如 周Pivot),由「支撑压力」开关控制显示 */
  levels?: { price: number; label: string; tone?: "up" | "upFade" | "down" | "downFade" | "muted" }[] | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  // 叠加指标写进地址栏(?ov=td,st)并记在 localStorage:换一只股票、刷新页面都保持上次的选择
  const [overlays, , toggleOverlay] = useUrlList<Overlay>("ov", DEFAULT_OVERLAYS, { allowed: OVERLAYS, storageKey: "symbol:overlays" });
  const on = (k: Overlay) => overlays.includes(k);
  const showTd = on("td");     // 九转(方法论 #1),默认开
  const showSt = on("st");     // SuperTrend(方法论 #3)
  const showLv = on("lv");     // 支撑压力(周 Pivot,方法论 #6)
  const showAv = on("av");     // 锚定 VWAP(52 周低 / 高双锚)
  const showSq = on("sq");     // TTM Squeeze(挤压 = 蓄势,释放 = 变盘)
  const showFib = on("fib");   // 自动斐波回撤(252 根高低点)
  const showIchi = on("ichi"); // Ichimoku 简版(转换 / 基准 / 云)
  const showVsa = on("vsa");   // VSA 量价信号(四类)
  const showChan = on("chan"); // 缠论结构
  const [full, setFull] = useState(false); // 全屏
  const t = useT();
  const theme = useResolvedTheme();  // 主题或涨跌配色变了就重建图表
  const updown = useUpDown();
  useEffect(() => {
    if (!full) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [full]);

  useEffect(() => {
    if (!ref.current || !bars.length) return;
    const c = chartPalette();
    const chart = createChart(ref.current, {
      height: full ? Math.max(420, window.innerHeight - 110) : 440,
      layout: { background: { type: ColorType.Solid, color: c.bg }, textColor: c.text },
      grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
      timeScale: { timeVisible: true, secondsVisible: false, borderColor: c.grid },
      rightPriceScale: { borderColor: c.grid },
      crosshair: { mode: CrosshairMode.Normal },
      autoSize: true,
    });
    chartRef.current = chart;

    // 右轴的小数位取自这条序列;按最新价定,默认的两位会让低价币的刻度全是 0.00
    const digits = priceDecimals(bars[bars.length - 1].close);
    const candles = chart.addCandlestickSeries({
      upColor: c.up, downColor: c.down, borderVisible: false,
      wickUpColor: c.up, wickDownColor: c.down,
      priceFormat: { type: "price", precision: digits, minMove: 10 ** -digits },
    });
    candles.setData(bars.map((b) => ({ time: b.time as any, open: b.open, high: b.high, low: b.low, close: b.close })));

    const vol = chart.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "vol" });
    vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    vol.setData(bars.map((b) => ({
      time: b.time as any, value: b.volume,
      color: b.close >= b.open ? c.upFade : c.downFade,
    })));

    // 对比模式:右轴切百分比(各序列按首个可见值归一),叠加对比线
    if (compare && compare.bars.length) {
      chart.priceScale("right").applyOptions({ mode: PriceScaleMode.Percentage });
      chart.addLineSeries({ color: c.cyan, lineWidth: 2, priceLineVisible: false })
        .setData(compare.bars.map((b) => ({ time: b.time as any, value: b.close })));
    }

    const closes = bars.map((b) => b.close);
    if (!showChan && !compare) {
      for (const m of MA) {
        const s = sma(closes, m.period);
        const data = bars.map((b, i) => (s[i] != null ? { time: b.time as any, value: s[i] as number } : null)).filter(Boolean) as any[];
        if (data.length) chart.addLineSeries({ color: c[m.tone], lineWidth: 1, priceLineVisible: false, lastValueVisible: false }).setData(data);
      }
    }

    // 锚定 VWAP:52周低点锚(青)+ 52周高点锚(紫);机构成本线
    if (showAv && !compare && bars.length >= 30) {
      const seg = yearStart == null ? bars : bars.filter((b) => b.time >= yearStart);
      const off = bars.length - seg.length;
      let loI = 0, hiI = 0;
      seg.forEach((b, i) => {
        if (b.low < seg[loI].low) loI = i;
        if (b.high > seg[hiI].high) hiI = i;
      });
      for (const [aIdx, color, label] of [[off + loI, c.cyan, t("widgets.chart.series.avwapLow")], [off + hiI, c.violet, t("widgets.chart.series.avwapHigh")]] as const) {
        const av = anchoredVwap(bars, aIdx);
        const series = chart.addLineSeries({ color, lineWidth: 2, lineStyle: LineStyle.Solid,
          priceLineVisible: false, lastValueVisible: true, title: label, crosshairMarkerVisible: false });
        series.setData(bars.flatMap((b, i) => (av[i] != null ? [{ time: b.time as any, value: av[i] as number }] : [])));
      }
    }

    // 自动斐波回撤:近 252 根 高→低 或 低→高(按时间后者为终点),0/23.6/38.2/50/61.8/78.6/100
    if (showFib && !compare && bars.length >= 30) {
      const lb = Math.min(bars.length, 252);
      const seg = bars.slice(-lb);
      let loI = 0, hiI = 0;
      seg.forEach((b, i) => { if (b.low < seg[loI].low) loI = i; if (b.high > seg[hiI].high) hiI = i; });
      const hi = seg[hiI].high, lo = seg[loI].low;
      const upMove = loI < hiI; // 低点在前 = 上行段回撤
      for (const r of [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]) {
        const price = upMove ? hi - (hi - lo) * r : lo + (hi - lo) * r;
        candles.createPriceLine({ price, color: r === 0.5 ? c.warn : c.mutedFade,
          lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true,
          title: `Fib ${(r * 100).toFixed(1).replace(".0", "")}%` });
      }
    }

    // Ichimoku 简版:转换线(9)/基准线(26)/先行A/B(云,前移省略=同位画)
    if (showIchi && !compare && bars.length >= 60) {
      const hl = (p2: number, i: number) => {
        const a = bars.slice(Math.max(0, i - p2 + 1), i + 1);
        return (Math.max(...a.map((x) => x.high)) + Math.min(...a.map((x) => x.low))) / 2;
      };
      const tenkan = bars.map((_, i) => (i >= 8 ? hl(9, i) : null));
      const kijun = bars.map((_, i) => (i >= 25 ? hl(26, i) : null));
      const spanA = bars.map((_, i) => (tenkan[i] != null && kijun[i] != null ? ((tenkan[i] as number) + (kijun[i] as number)) / 2 : null));
      const spanB = bars.map((_, i) => (i >= 51 ? hl(52, i) : null));
      const mk = (data: (number | null)[], color: string, w: number, title: string) => {
        const ser = chart.addLineSeries({ color, lineWidth: w as any, priceLineVisible: false, lastValueVisible: false, title, crosshairMarkerVisible: false });
        ser.setData(bars.flatMap((b, i) => (data[i] != null ? [{ time: b.time as any, value: data[i] as number }] : [])));
      };
      mk(tenkan, c.cyan, 1, t("widgets.chart.series.tenkan"));
      mk(kijun, c.violet, 1, t("widgets.chart.series.kijun"));
      mk(spanA, c.upFade, 1, t("widgets.chart.series.spanA"));
      mk(spanB, c.downFade, 1, t("widgets.chart.series.spanB"));
    }

    // VSA 量价四信号:高量滞涨⊗ / 无供应◦ / 承接▲ / 放量突破★
    if (showVsa && !compare && bars.length >= 30) {
      const marks = vsaSignals(bars.map((b) => b.open), bars.map((b) => b.high),
                               bars.map((b) => b.low), bars.map((b) => b.close), bars.map((b) => b.volume));
      const KIND: Record<string, { pos: string; color: string; shape: string }> = {
        churn: { pos: "aboveBar", color: c.warn, shape: "circle" },
        noSupply: { pos: "belowBar", color: c.info, shape: "circle" },
        stopping: { pos: "belowBar", color: c.up, shape: "arrowUp" },
        breakout: { pos: "aboveBar", color: c.up, shape: "arrowUp" },
      };
      const markers = marks.slice(-60).map((m) => {
        const k = KIND[m.kind];
        return { time: bars[m.idx].time as any, position: k.pos as any, color: k.color, shape: k.shape as any, text: t(`widgets.chart.vsa.${m.kind}`) };
      });
      if (markers.length) {
        const host = chart.addLineSeries({ color: "rgba(0,0,0,0)", priceLineVisible: false,
          lastValueVisible: false, crosshairMarkerVisible: false });
        host.setData(bars.map((b) => ({ time: b.time as any, value: b.close })));
        host.setMarkers(markers);
      }
    }

    // TTM Squeeze:挤压期黄点(蓄势),释放根▲/▼(按动量方向)
    if (showSq && !compare && bars.length >= 25) {
      const sq = ttmSqueeze(bars.map((b) => b.high), bars.map((b) => b.low), bars.map((b) => b.close));
      const markers: any[] = [];
      bars.forEach((b, j) => {
        if (sq.fired[j]) {
          const up = (sq.mom[j] ?? 0) >= 0;
          markers.push({ time: b.time as any, position: up ? "belowBar" : "aboveBar",
                         color: up ? c.up : c.down, shape: up ? "arrowUp" : "arrowDown", text: t("widgets.chart.series.sqzFired") });
        } else if (sq.on[j]) {
          markers.push({ time: b.time as any, position: "belowBar", color: c.warn, shape: "circle", text: "" });
        }
      });
      if (markers.length) {
        // 注:series 不能 visible:false(markers 会被一并隐藏);用全透明线承载标记
        const host = chart.addLineSeries({ color: "rgba(0,0,0,0)",
          priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
        host.setData(bars.map((b) => ({ time: b.time as any, value: b.close })));
        host.setMarkers(markers.slice(-180));
      }
    }

    // SuperTrend(10,3):上行画绿线(下轨),下行画红线(上轨),翻转处断开
    if (showSt && !compare) {
      const { st, dir } = superTrend(bars.map((b) => b.high), bars.map((b) => b.low), bars.map((b) => b.close));
      const upData: any[] = [], downData: any[] = [];
      for (let i = 0; i < bars.length; i++) {
        if (st[i] == null) continue;
        (dir[i] === 1 ? upData : downData).push({ time: bars[i].time as any, value: st[i] as number });
      }
      if (upData.length) chart.addLineSeries({ color: c.up, lineWidth: 2, priceLineVisible: false, lastValueVisible: false }).setData(upData);
      if (downData.length) chart.addLineSeries({ color: c.down, lineWidth: 2, priceLineVisible: false, lastValueVisible: false }).setData(downData);
    }

    // 支撑压力水平线(周 Pivot 等)
    if (showLv && levels?.length && !compare) {
      for (const lv of levels) {
        candles.createPriceLine({
          price: lv.price, color: c[lv.tone ?? "muted"], lineWidth: 1,
          lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: lv.label,
        });
      }
    }

    // 标记合并:TD9 与 缠论 可同开,统一 setMarkers 一次
    const allMarkers: any[] = [];

    if (showTd) {
      // TD9 神奇九转:只显示最终数到 ≥6 的段,且从 6 起标数字(9 高亮,完美 9 加 ✓)
      const tds = tdSetup(bars.map((b) => b.high), bars.map((b) => b.low), bars.map((b) => b.close));
      for (const m of tds) {
        if (m.runMax < 6 || m.count < 6) continue;
        const isNine = m.count === 9;
        allMarkers.push({
          time: bars[m.idx].time,
          position: m.side === "sell" ? "aboveBar" : "belowBar",
          color: m.side === "sell" ? (isNine ? c.down : c.down) : (isNine ? c.up : c.up),
          shape: "circle",
          size: isNine ? 1 : 0,
          text: isNine ? (m.perfected ? "9✓" : "9") : String(m.count),
        });
      }
    }

    if (showChan) {
      const chan = computeChan(bars);
      const endpoints = new Set<number>();
      chan.strokes.forEach((s) => { endpoints.add(s.from.time); endpoints.add(s.to.time); });
      const bspTimes = new Set(chan.points.map((p) => p.time));
      chan.fractals.filter((f) => endpoints.has(f.time) && !bspTimes.has(f.time)).forEach((f) => allMarkers.push({
        time: f.time, position: f.type === "top" ? "aboveBar" : "belowBar",
        color: f.type === "top" ? c.down : c.up, shape: f.type === "top" ? "arrowDown" : "arrowUp",
      }));
      chan.points.forEach((p) => {
        const buy = p.kind.endsWith("B");
        allMarkers.push({ time: p.time, position: buy ? "belowBar" : "aboveBar", color: buy ? c.up : c.down, shape: buy ? "arrowUp" : "arrowDown", text: p.kind });
      });
      const pts: { time: any; value: number }[] = [];
      if (chan.strokes.length) {
        pts.push({ time: chan.strokes[0].from.time, value: chan.strokes[0].from.price });
        chan.strokes.forEach((s) => pts.push({ time: s.to.time, value: s.to.price }));
      }
      if (pts.length) chart.addLineSeries({ color: c.text, lineWidth: 2, priceLineVisible: false, lastValueVisible: false }).setData(pts);
      chan.pivots.forEach((p) => {
        candles.createPriceLine({ price: p.zg, color: c.warn, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "ZG" });
        candles.createPriceLine({ price: p.zd, color: c.warn, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "ZD" });
      });
    }

    if (allMarkers.length) {
      candles.setMarkers(allMarkers.sort((a, b) => (a.time as number) - (b.time as number)) as any);
    }

    // 十字光标 tooltip:日期 + OHLC + 涨跌% + 量
    const volByTime = new Map(bars.map((b) => [b.time, b.volume]));
    const baseByTime = new Map(bars.map((b, i) => [b.time, bars[i - 1]?.close ?? b.open]));
    const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
    const L = {
      open: t("widgets.chart.legend.open"), high: t("widgets.chart.legend.high"), low: t("widgets.chart.legend.low"),
      close: t("widgets.chart.legend.close"), volume: t("widgets.chart.legend.volume"),
    };
    // 日线与更长周期只写日期:免费源给的时间是开盘时刻,没有意义
    const daily = bars.length < 2 || (bars[bars.length - 1].time - bars[0].time) / (bars.length - 1) > 20 * 3600;
    const renderLegend = (b: { time: number; open: number; high: number; low: number; close: number }) => {
      if (!legendRef.current) return;
      const chg = (b.close / (baseByTime.get(b.time) ?? b.open) - 1) * 100; // 相对上一根收盘
      const cls = chg >= 0 ? "up" : "down";
      const price = (n: number) => n.toFixed(priceDecimals(b.close));
      legendRef.current.innerHTML =
        `<b>${fmtDate(b.time, daily)}</b> &nbsp; ${L.open} ${price(b.open)} ${L.high} ${price(b.high)} ${L.low} ${price(b.low)} ` +
        `<span class="${cls}">${L.close} ${price(b.close)} (${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%)</span> ` +
        `&nbsp; ${L.volume} ${compact.format(volByTime.get(b.time) ?? 0)}`;
    };
    const lastBar = bars[bars.length - 1];
    renderLegend(lastBar);
    chart.subscribeCrosshairMove((param) => {
      const d = param.time ? (param.seriesData.get(candles) as any) : null;
      if (d && d.open != null) renderLegend({ time: param.time as number, ...d });
      else renderLegend(lastBar);
    });

    chart.timeScale().fitContent();
    return () => { chart.remove(); chartRef.current = null; };
  }, [bars, showChan, showTd, showSt, showLv, showAv, showSq, showFib, showIchi, showVsa, full, levels, compare, yearStart, t, theme, updown]);


  return (
    <>
      <div style={{ position: "relative" }}>
        <div ref={legendRef} className={"chart-legend" + (full ? " chart-legend-full" : "")} />
        {full && (
          <button type="button" className="btn subtle chart-exit" onClick={() => setFull(false)}>
            ✕ {t("widgets.chart.exitFullscreen")}
          </button>
        )}
        <div ref={ref} className={"tv-chart" + (full ? " chart-full" : "")} style={{ width: "100%" }} />
      </div>
      <div className="chips" role="group" aria-label={t("widgets.chart.overlaysLabel")} style={{ margin: "10px 0 4px" }}>
        <ToggleChip size="sm" pressed={showTd} onToggle={() => toggleOverlay("td")}>{t("widgets.chart.toggles.td9")}</ToggleChip>
        <ToggleChip size="sm" pressed={showSt} onToggle={() => toggleOverlay("st")}>SuperTrend</ToggleChip>
        <ToggleChip size="sm" pressed={showAv} onToggle={() => toggleOverlay("av")}>AVWAP</ToggleChip>
        <ToggleChip size="sm" pressed={showSq} onToggle={() => toggleOverlay("sq")}>Squeeze</ToggleChip>
        <ToggleChip size="sm" pressed={showFib} onToggle={() => toggleOverlay("fib")}>{t("widgets.chart.toggles.fib")}</ToggleChip>
        <ToggleChip size="sm" pressed={showIchi} onToggle={() => toggleOverlay("ichi")}>{t("widgets.chart.toggles.ichimoku")}</ToggleChip>
        <ToggleChip size="sm" pressed={showVsa} onToggle={() => toggleOverlay("vsa")}>VSA</ToggleChip>
        {levels && levels.length > 0 && (
          <ToggleChip size="sm" pressed={showLv} onToggle={() => toggleOverlay("lv")}>{t("widgets.chart.toggles.levels")}</ToggleChip>
        )}
        <ToggleChip size="sm" pressed={showChan} onToggle={() => toggleOverlay("chan")}>{t("widgets.chart.toggles.chan")}</ToggleChip>
        <button type="button" className="chip chip-sm" onClick={() => setFull(true)} title={t("widgets.chart.fullscreenTitle")}>
          ⛶ {t("widgets.chart.fullscreen")}
        </button>
      </div>
      <div className="src mt-2">
        {compare
          ? <>{t("widgets.chart.notes.comparePrefix")}<strong>{t("widgets.chart.notes.comparePercent")}</strong>{t("widgets.chart.notes.compareRebased")}<span style={{ color: "var(--cyan)" }}>{t("widgets.chart.notes.compareLine", { name: compare.name })}</span>{t("widgets.chart.notes.compareCandles")}</>
          : showChan
          ? t("widgets.chart.notes.chan")
          : <>{t("widgets.chart.notes.maPrefix")}<span style={{ color: "var(--info)" }}>MA20</span> · <span className="c-warn">MA50</span> · <span style={{ color: "var(--violet)" }}>MA200</span>{t("widgets.chart.notes.maSuffix")}</>}
        {showTd && <>{t("widgets.chart.notes.tdPrefix")}<span className="up">{t("widgets.chart.notes.tdGreen")}</span> <span className="down">{t("widgets.chart.notes.tdRed")}</span>{t("widgets.chart.notes.tdSuffix")}</>}
      </div>
    </>
  );
}
