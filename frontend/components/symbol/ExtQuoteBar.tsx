"use client";
// 美股盘前/盘后报价条。
import type { ExtendedQuote } from "@/lib/datasource";
import { term, useT } from "@/lib/i18n";

export default function ExtQuoteBar({ ext }: { ext: ExtendedQuote }) {
  const t = useT();
  const time = new Date(ext.at * 1000).toLocaleTimeString("zh-CN", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" });
  const afterHours = ext.session === "盘后"; // i18n-ignore: 时段标识词,与数据源一致
  return (
    <div className="ext-quote">
      <span className="badge">{term(t, ext.session)}</span>
      <strong className={ext.change >= 0 ? "up" : "down"}>
        {ext.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}
        {" "}{ext.change >= 0 ? "+" : ""}{ext.change.toFixed(2)}
        {" "}{ext.changePct >= 0 ? "+" : ""}{ext.changePct.toFixed(2)}%
      </strong>
      <span className="src">
        {t("symbol.ext.at", { time, tz: t("tz.ET") })}
        {" "}· {t(afterHours ? "symbol.ext.vsClose" : "symbol.ext.vsPrevClose")} · {t("symbol.ext.noOvernight")}
      </span>
    </div>
  );
}
