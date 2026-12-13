"use client";
// 页脚说明:标签含义、行业口径与免责声明。
import { useT } from "@/lib/i18n";

export default function DeskDisclaimer({ count }: { count: number }) {
  const t = useT();
  return (
    <div className="disclaimer">
      {t("desk.disclaimer.tags", { n: count })}
      {" "}{t("desk.disclaimer.notes")}<strong>{t("desk.disclaimer.notAdvice")}</strong>{t("desk.disclaimer.end")}
    </div>
  );
}
