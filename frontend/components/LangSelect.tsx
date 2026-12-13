"use client";
import { setLang, useLang, useT } from "@/lib/i18n";

/** 界面语言切换(English / 中文),全站生效,保存在 localStorage;股票名称跟着一起切换。 */
export default function LangSelect() {
  const lang = useLang();
  const t = useT();
  return (
    <div className="segmented" title={t("lang.title")}>
      <button className={lang === "en" ? "active" : ""} onClick={() => setLang("en")}>EN</button>
      <button className={lang === "zh" ? "active" : ""} onClick={() => setLang("zh")}>中</button>{/* i18n-ignore: 语言自称 */}
    </div>
  );
}
