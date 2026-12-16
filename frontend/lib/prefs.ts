"use client";
// 外观偏好:主题(跟随系统 / 浅色 / 深色)与涨跌配色(绿涨红跌 / 红涨绿跌)。
// 保存在 localStorage,并写到 <html> 的 data-theme / data-updown 上,样式表按属性切换变量。
// 首屏由 app/layout.tsx 里的内联脚本先行应用,避免闪一下默认主题。
import { useEffect, useState } from "react";

export type Theme = "system" | "light" | "dark";
export type UpDown = "green-up" | "red-up";

const LS_THEME = "ui:theme";
const LS_UPDOWN = "ui:updown";
const EVT = "ui:prefschange";

export function getTheme(): Theme {
  if (typeof window === "undefined") return "system";
  const saved = window.localStorage.getItem(LS_THEME);
  return saved === "light" || saved === "dark" ? saved : "system";
}

export function getUpDown(): UpDown {
  if (typeof window === "undefined") return "green-up";
  return window.localStorage.getItem(LS_UPDOWN) === "red-up" ? "red-up" : "green-up";
}

function apply(): void {
  const root = document.documentElement;
  const theme = getTheme();
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
  root.dataset.updown = getUpDown();
}

export function setTheme(theme: Theme): void {
  if (theme === "system") window.localStorage.removeItem(LS_THEME);
  else window.localStorage.setItem(LS_THEME, theme);
  apply();
  window.dispatchEvent(new CustomEvent(EVT));
}

export function setUpDown(mode: UpDown): void {
  window.localStorage.setItem(LS_UPDOWN, mode);
  apply();
  window.dispatchEvent(new CustomEvent(EVT));
}

function useStored<T>(read: () => T, initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const sync = () => setValue(read());
    sync();
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, [read]);
  return value;
}

export function useTheme(): Theme { return useStored(getTheme, "system"); }
export function useUpDown(): UpDown { return useStored(getUpDown, "green-up"); }

/** 当前实际生效的是浅色还是深色(主题为「跟随系统」时看系统设置)。画布类组件据此重建。 */
export function useResolvedTheme(): "light" | "dark" {
  const theme = useTheme();
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => setSystemDark(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return theme === "system" ? (systemDark ? "dark" : "light") : theme;
}

/** 读取样式表里的设计变量(给 canvas 图表用,它们只认具体色值)。 */
export function cssVar(name: string, fallback = ""): string {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** 放进 <head> 的内联脚本:在首次绘制前应用保存的主题、涨跌配色与语言。 */
export const PREFS_BOOT_SCRIPT = `(function(){try{var d=document.documentElement,s=localStorage;var t=s.getItem("${LS_THEME}");if(t==="light"||t==="dark")d.dataset.theme=t;d.dataset.updown=s.getItem("${LS_UPDOWN}")==="red-up"?"red-up":"green-up";var l=s.getItem("ui:lang");if(l==="zh"||l==="en")d.lang=l;}catch(e){}})();`;
