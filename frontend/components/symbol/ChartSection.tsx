"use client";
// K线区:周期与范围切换、对比标的、CSV 导出、信号雷达和主图。
import { useMemo } from "react";

import Chart from "@/components/Chart";
import SignalRadar from "@/components/SignalRadar";
import { yearBars } from "@/lib/analysis";
import type { Bar } from "@/lib/datasource";
import { useLang, useT } from "@/lib/i18n";
import { LOCAL_SYMBOLS, nameOf } from "@/lib/markets";

import Segmented from "@/components/ui/Segmented";
import { LoadingState } from "@/components/ui/State";

import { exportCSV, INTERVALS, pivotLevels, rangesFor, type IntervalKey, type LoadError, type RangeKey } from "./helpers";

interface Props {
  symbol: string;
  range: RangeKey;
  interval: IntervalKey;
  onRange: (range: RangeKey) => void;
  onInterval: (interval: IntervalKey) => void;
  bars: Bar[];
  loading: boolean;
  compareSym: string;
  onCompareSym: (symbol: string) => void;
  compareBars: Bar[];
  compareErr: LoadError | null;
}

export default function ChartSection(props: Props) {
  const { symbol, range, interval, onRange, onInterval, bars, loading, compareSym, onCompareSym, compareBars, compareErr } = props;
  const lang = useLang();
  const t = useT();
  const levels = useMemo(() => pivotLevels(bars, interval, t), [bars, interval, t]);
  const yearStart = yearBars(bars, { interval, range })?.bars[0].time ?? null;

  return (
    <div className="section anchor mt-3" id="chart">
      <div className="chart-bar">
        <Segmented<IntervalKey> label={t("symbol.chart.intervalLabel")} value={interval} onChange={onInterval} size="sm"
          options={INTERVALS.map((it) => ({ value: it.k, label: t(it.label) }))} />
        <Segmented<RangeKey> label={t("symbol.chart.rangeLabel")} value={range} onChange={onRange} size="sm"
          options={rangesFor(symbol, interval).map((r) => ({ value: r, label: r }))} />
        <input
          className="field field-sm" list="compare-list" placeholder={t("symbol.chart.comparePlaceholder")} value={compareSym}
          aria-label={t("symbol.chart.comparePlaceholder")}
          onChange={(e) => onCompareSym(e.target.value.trim().toUpperCase())}
          style={{ width: 190 }}
        />
        <datalist id="compare-list">
          {LOCAL_SYMBOLS.filter((s) => s.symbol !== symbol).map((s) => (
            <option key={s.symbol} value={s.symbol}>{nameOf(s.symbol, lang)}</option>
          ))}
        </datalist>
        {compareSym && <button type="button" className="linklike" onClick={() => onCompareSym("")}>✕ {t("symbol.chart.clearCompare")}</button>}
        <button type="button" className="btn subtle btn-sm ml-auto" disabled={!bars.length}
          onClick={() => exportCSV(symbol, range, interval, bars)} title={t("symbol.chart.exportCsv")}>⬇ CSV</button>
      </div>
      {compareErr && <p className="src down">{compareErr.message || t("symbol.error.compare")}</p>}
      {loading ? <LoadingState rows={6} /> : (
        <>
          <Chart bars={bars} levels={levels} yearStart={yearStart}
            compare={compareBars.length ? { name: nameOf(compareSym, lang), bars: compareBars } : null} />
          <SignalRadar symbol={symbol} bars={bars} yearStart={yearStart} />
        </>
      )}
    </div>
  );
}
