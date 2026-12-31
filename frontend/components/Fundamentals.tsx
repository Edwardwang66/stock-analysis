"use client";
// 财报摘录:解读任务从 SEC company facts 取好、写在个股解读里(stock_core/sec.py)。SEC 不允许跨域,浏览器里取不到。
import { useEffect, useState } from "react";
import { getStockNote, type FilingPeriod, type StockNote } from "@/lib/feed";
import { useLang, useT, type Lang } from "@/lib/i18n";

const ITEMS = ["revenue", "net_income", "eps_diluted", "gross_profit", "operating_cash_flow", "assets", "liabilities", "equity"] as const;

function money(value: number, currency: string, perShare: boolean, lang: Lang): string {
  return new Intl.NumberFormat(lang === "zh" ? "zh-CN" : "en-US", {
    style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2, ...(perShare ? {} : { notation: "compact" }),
  }).format(value);
}

export default function Fundamentals({ symbol }: { symbol: string }) {
  const [financials, setFinancials] = useState<StockNote["financials"]>();
  const lang = useLang();
  const t = useT();

  useEffect(() => {
    let alive = true;
    setFinancials(undefined);
    getStockNote(symbol).then((note) => { if (alive) setFinancials(note?.financials); });
    return () => { alive = false; };
  }, [symbol]);

  if (!financials) return null;
  const { latest, annual } = financials;
  // 最近一期就是年报时只列一栏
  const periods = !annual ? [latest] : latest.months === 12 && latest.period_end === annual.period_end ? [annual] : [latest, annual];
  const length = (p: FilingPeriod) => t(
    p.months <= 3 ? "widgets.fundamentals.length.quarter" : p.months <= 6 ? "widgets.fundamentals.length.half"
      : p.months <= 9 ? "widgets.fundamentals.length.nineMonths" : "widgets.fundamentals.length.year");

  return (
    <div id="fundamentals" className="anchor">
      <div className="section">
        <h2>{t("widgets.fundamentals.title")} <span className="badge ml-2 text-xs">{t("widgets.fundamentals.badge")}</span></h2>
        <div className="scroll-x">
          <table>
            <thead>
              <tr>
                <th>{t("widgets.fundamentals.item")}</th>
                {periods.flatMap((p) => [
                  <th key={`${p.period_end}-${p.months}`}>
                    {t("widgets.fundamentals.period", { length: length(p), end: p.period_end })}
                    <div className="text-xs" style={{ fontWeight: 400 }}>{t("widgets.fundamentals.filed", { form: p.form, date: p.filed })}</div>
                  </th>,
                  <th key={`${p.period_end}-${p.months}-yoy`}>{t("widgets.fundamentals.yoy")}</th>,
                ])}
              </tr>
            </thead>
            <tbody>
              {ITEMS.filter((item) => periods.some((p) => p.values[item])).map((item) => (
                <tr key={item}>
                  <th>{t(`widgets.fundamentals.items.${item}`)}</th>
                  {periods.flatMap((p) => {
                    const v = p.values[item];
                    const yoy = v?.prev != null && v.prev > 0 && v.value > 0 ? (v.value / v.prev - 1) * 100 : null;
                    return [
                      <td key={`${p.period_end}-${p.months}`}>{v ? money(v.value, p.currency ?? "USD", item === "eps_diluted", lang) : "—"}</td>,
                      <td key={`${p.period_end}-${p.months}-yoy`} className={yoy == null ? "muted" : yoy >= 0 ? "up" : "down"}>
                        {yoy == null ? "—" : `${yoy >= 0 ? "+" : ""}${yoy.toFixed(1)}%`}
                      </td>,
                    ];
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="src mt-2">
          {t("widgets.fundamentals.note")} {t("widgets.fundamentals.filings")}{" "}
          {periods.map((p, i) => (
            <span key={p.accession}>
              {i > 0 && " · "}
              <a href={`https://www.sec.gov/Archives/edgar/data/${Number(financials.cik)}/${p.accession?.replaceAll("-", "")}/`} target="_blank" rel="noreferrer">{p.form} ({p.period_end})</a>
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
