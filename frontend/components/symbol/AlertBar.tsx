"use client";
// 价格提醒:纯前端 localStorage,首页与提醒页打开时轮询检查,触发浏览器通知+横幅。
import { useState } from "react";

import { createAlert, removeAlert, type PriceAlert } from "@/lib/alerts";
import { useT } from "@/lib/i18n";
import { fmtPrice } from "@/lib/price";
import { toast } from "@/lib/toast";

interface Props {
  symbol: string;
  /** 当前价,用于输入框提示;没有报价时为 null。 */
  price: number | null;
  alerts: PriceAlert[];
}

export default function AlertBar({ symbol, price, alerts }: Props) {
  const t = useT();
  const [input, setInput] = useState("");
  const [saving, setSaving] = useState(false);
  const valid = Number(input) > 0 && !saving;
  const submit = async () => {
    setSaving(true);
    const created = await createAlert(symbol, Number(input));
    setSaving(false);
    if (created) setInput("");
    else toast(t("alerts.create.noPrice", { symbol }), { tone: "error" });
  };

  return (
    <div className="alert-bar">
      <span className="src">⏰ {t("symbol.alert.title")}</span>
      <input
        type="number" inputMode="decimal"
        placeholder={price != null ? t("symbol.alert.targetNow", { price: fmtPrice(price) }) : t("symbol.alert.target")}
        value={input} onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && valid) submit(); }}
      />
      <button className="btn subtle" disabled={!valid} onClick={submit}>{t("symbol.alert.set")}</button>
      {alerts.map((a) => (
        <span key={a.id} className={`badge ${a.triggeredAt ? "muted" : a.dir === "above" ? "up" : "down"}`}>
          {a.dir === "above" ? "≥" : "≤"} {a.triggeredAt ? t("symbol.alert.triggered", { target: a.target }) : a.target}
          <button className="x" onClick={() => removeAlert(a.id)} aria-label={t("symbol.alert.remove")}>✕</button>
        </span>
      ))}
      {alerts.length === 0 && <span className="src">{t("symbol.alert.hint")}</span>}
    </div>
  );
}
