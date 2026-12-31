"use client";
// 美股盘前/盘后报价条。
import type { ExtendedQuote } from "@/lib/datasource";
import { term, useT } from "@/lib/i18n";
import { fmtPrice } from "@/lib/price";
import { fmtTime, useTz } from "@/lib/timefmt";

export default function ExtQuoteBar({ ext }: { ext: ExtendedQuote }) {
  const t = useT();
  const tz = useTz();
  const afterHours = ext.session === "盘后"; // i18n-ignore: 时段标识词,与数据源一致
  return (
    <div className="ext-quote">
      <span className="badge">{term(t, ext.session)}</span>
      <strong className={ext.change >= 0 ? "up" : "down"}>
        {fmtPrice(ext.price)}
        {" "}{ext.change >= 0 ? "+" : ""}{fmtPrice(ext.change, ext.price)}
        {" "}{ext.changePct >= 0 ? "+" : ""}{ext.changePct.toFixed(2)}%
      </strong>
      <span className="src">
        {fmtTime(ext.at * 1000, tz)}
        {" "}· {t(afterHours ? "symbol.ext.vsClose" : "symbol.ext.vsPrevClose")} · {t("symbol.ext.noOvernight")}
      </span>
    </div>
  );
}
