// 全站统一时间格式化:交易者可选时区(默认美东 ET,可切 北京/本地/UTC),
// 所有时间戳必须带时区标签 —— 不再出现裸 toLocaleTimeString()。
"use client";
import { useEffect, useState } from "react";

import { getLang, translate } from "./i18n";

export type TzKey = "ET" | "CN" | "LOCAL" | "UTC";
const KEY = "ui:tz:v1";

// 时区的显示名在词典的 tz.* 里(tz.ET / tz.CN / tz.LOCAL / tz.UTC)
export const TZ_OPTIONS: { key: TzKey; tz?: string }[] = [
  { key: "ET", tz: "America/New_York" },
  { key: "CN", tz: "Asia/Shanghai" },
  { key: "LOCAL" },
  { key: "UTC", tz: "UTC" },
];

export function getTz(): TzKey {
  if (typeof window === "undefined") return "ET";
  const v = localStorage.getItem(KEY);
  return (v === "ET" || v === "CN" || v === "LOCAL" || v === "UTC") ? v : "ET";
}

export function setTz(k: TzKey): void {
  try { localStorage.setItem(KEY, k); } catch { /* ignore */ }
  window.dispatchEvent(new Event("tz-changed"));
}

/** React hook:时区变化自动重渲染。 */
export function useTz(): TzKey {
  const [tz, set] = useState<TzKey>("ET");
  useEffect(() => {
    const sync = () => set(getTz());
    sync();
    window.addEventListener("tz-changed", sync);
    return () => window.removeEventListener("tz-changed", sync);
  }, []);
  return tz;
}

function opt(k: TzKey) { return TZ_OPTIONS.find((o) => o.key === k)!; }

function fmt(d: Date, k: TzKey, withDate: boolean, withSec = false): string {
  const o = opt(k);
  const s = new Intl.DateTimeFormat("zh-CN", {
    timeZone: o.tz,
    ...(withDate ? { month: "2-digit", day: "2-digit" } : {}),
    hour: "2-digit", minute: "2-digit", ...(withSec ? { second: "2-digit" } : {}),
    hour12: false,
  }).format(d);
  return `${s} ${translate(getLang(), `tz.${k}`)}`;
}

/** 时:分(+时区标签),如 "09:41 ET"。 */
export function fmtTime(input: Date | string | number | null | undefined, k?: TzKey, withSec = false): string {
  if (input == null) return "—";
  const d = new Date(input);
  if (!isFinite(d.getTime())) return "—";
  return fmt(d, k ?? getTz(), false, withSec);
}

/** 月-日 时:分(+标签)。 */
export function fmtDateTime(input: Date | string | number | null | undefined, k?: TzKey): string {
  if (input == null) return "—";
  const d = new Date(input);
  if (!isFinite(d.getTime())) return "—";
  return fmt(d, k ?? getTz(), true);
}

/** 每 ms 毫秒滴答一次的当前时间(驱动活动时钟与"N秒前"自动跳动)。
 *  挂载前返回 0:静态导出的 HTML 是构建时渲染的,首帧若用 Date.now() 会与水合时不一致,
 *  React 会丢掉整页服务端标记重新渲染。调用方在 0 时显示占位。 */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

/** 短相对时间:just now / 5s ago / 3m ago / 1.5h ago(配合 useNow 实时跳动)。 */
export function agoShort(input: Date | string | number | null | undefined, now: number): string {
  if (input == null) return "";
  const t = new Date(input).getTime();
  if (!isFinite(t)) return "";
  const s = Math.max(0, Math.floor((now - t) / 1000));
  const lang = getLang();
  if (s < 5) return translate(lang, "time.justNow");
  if (s < 60) return translate(lang, "time.secondsAgo", { n: s });
  if (s < 3600) return translate(lang, "time.minutesAgo", { n: Math.floor(s / 60) });
  return translate(lang, "time.hoursAgo", { n: (s / 3600).toFixed(1) });
}
