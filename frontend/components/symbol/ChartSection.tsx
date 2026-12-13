"use client";
// K线区:周期与范围切换、对比标的、CSV 导出、信号雷达和主图。
import { useMemo } from "react";

import Chart from "@/components/Chart";
import SignalRadar from "@/components/SignalRadar";
import type { Bar } from "@/lib/datasource";
import { useLang, useT } from "@/lib/i18n";
import { LOCAL_SYMBOLS, nameOf } from "@/lib/markets";

import { exportCSV, INTERVALS, pivotLevels, RANGES, type LoadError } from "./helpers";

interface Props {
  symbol: string;
  range: string;
  interval: string;
  onRange: (range: string) => void;
  onInterval: (interval: string) => void;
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

  return (
    <div className="section">
      <div className="ranges">
        {INTERVALS.map((it) => (
          <button key={it.k} className={it.k === interval ? "active" : ""} onClick={() => onInterval(it.k)}>{t(it.label)}</button>
        ))}
        <span style={{ width: 12 }} />
        {RANGES.map((r) => (
          <button key={r} className={r === range ? "active" : ""} onClick={() => onRange(r)}>{r}</button>
        ))}
        <span style={{ width: 12 }} />
        <input
          list="compare-list" placeholder={t("symbol.chart.comparePlaceholder")} value={compareSym}
          onChange={(e) => onCompareSym(e.target.value.trim().toUpperCase())}
          style={{ background: "var(--bg)", border: "1px solid var(--border)", color: "var(--text)",
                   borderRadius: 6, padding: "4px 10px", fontSize: 12, width: 180 }}
        />
        <datalist id="compare-list">
          {LOCAL_SYMBOLS.filter((s) => s.symbol !== symbol).map((s) => (
            <option key={s.symbol} value={s.symbol}>{nameOf(s.symbol, lang)}</option>
          ))}
        </datalist>
        {compareSym && <button onClick={() => onCompareSym("")}>✕ {t("symbol.chart.clearCompare")}</button>}
        <button style={{ marginLeft: "auto" }} disabled={!bars.length}
          onClick={() => exportCSV(symbol, range, interval, bars)} title={t("symbol.chart.exportCsv")}>⬇ CSV</button>
      </div>
      {compareErr && <p className="src" style={{ color: "var(--down)" }}>{compareErr.message || t("symbol.error.compare")}</p>}
      {loading ? <div className="loading">{t("state.loading")}</div> : (
        <>
          <SignalRadar symbol={symbol} bars={bars} />
          <Chart bars={bars} levels={levels}
            compare={compareBars.length ? { name: nameOf(compareSym, lang), bars: compareBars } : null} />
        </>
      )}
    </div>
  );
}
