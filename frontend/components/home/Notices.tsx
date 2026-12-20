"use client";
// 首页提示条:已触发的价格提醒、情报 feed 陈旧提示、免费行情源说明、页脚免责声明。
import Link from "next/link";

import type { PriceAlert } from "@/lib/alerts";
import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";

import Rich from "./Rich";

export function FiredAlerts({ alerts, onDismiss }: { alerts: PriceAlert[]; onDismiss: () => void }) {
  const t = useT();
  const lang = useLang();
  const items = alerts.map((a) => t("home.alerts.item", {
    name: nameOf(a.symbol, lang), op: a.dir === "above" ? "≥" : "≤", target: a.target, price: String(a.triggeredPrice),
  })).join(" · ");
  return (
    <div className="hint" style={{ borderColor: "var(--up)", background: "var(--up-soft)" }}>
      ⏰ {t("home.alerts.fired", { items })}
      <button className="btn subtle" style={{ marginLeft: 10, padding: "2px 10px", fontSize: 12 }}
        onClick={onDismiss}>{t("home.alerts.dismiss")}</button>
    </div>
  );
}

export function StaleNotice({ asof }: { asof: string | null }) {
  const t = useT();
  const text = asof ? t("home.stale.textAsOf", { asof }) : t("home.stale.text");
  return (
    <div className="hint">
      🛰️ <Rich text={text} parts={{
        link: <Link href="/intel/" style={{ color: "var(--accent)" }}>{t("home.stale.link")}</Link>,
      }} />
    </div>
  );
}

export function FreeSourceHint() {
  const t = useT();
  // 常驻的数据源说明,不是告警:放在页尾,不占第一屏
  return <p className="disclaimer" style={{ marginBottom: -12 }}>{t("home.notice.freeSource")}</p>;
}

export function Disclaimer() {
  const t = useT();
  return (
    <div className="disclaimer">
      {t("home.disclaimer.sources")}{" "}
      <Rich text={t("home.disclaimer.change")} parts={{
        rolling: <strong>{t("home.disclaimer.rolling")}</strong>,
        prevClose: <strong>{t("home.disclaimer.prevClose")}</strong>,
      }} />{" "}
      {t("home.disclaimer.freeUse")}{" "}
      <Rich text={t("home.disclaimer.analysis")} parts={{
        nfa: <strong>{t("home.disclaimer.nfa")}</strong>,
      }} />{" "}
      <Rich text={t("home.disclaimer.chan")} parts={{
        tideview: <a href="https://guanchaotv.com/" target="_blank" rel="noreferrer">{t("home.disclaimer.tideview")}</a>,
      }} />
    </div>
  );
}
