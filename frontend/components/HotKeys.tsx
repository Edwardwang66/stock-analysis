"use client";
// 全站快捷键。
//   ⌘K / Ctrl+K、/  打开命令面板(搜标的、跳页面、执行动作)
//   g + 键          跳页(映射表即 components/Nav.tsx 的 NAV_ITEMS;g / 也是帮助),800ms 内按第二键生效
// 在输入框里打字时不触发(⌘K 除外)。
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

import { NAV_ITEMS } from "@/components/Nav";
import { openPalette } from "@/lib/shellBus";

const MAP: Record<string, string> = Object.fromEntries(NAV_ITEMS.map((it) => [it.key, it.href]));
MAP["/"] = "/help/";

export default function HotKeys() {
  const router = useRouter();
  const armed = useRef<number>(0);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openPalette();
        return;
      }
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const now = Date.now();
      const key = e.key.toLowerCase();
      if (now - armed.current < 800) {
        const to = MAP[key];
        armed.current = 0;
        if (to) { e.preventDefault(); router.push(to); return; }
      }
      if (key === "g") { armed.current = now; return; }
      if (key === "/") { e.preventDefault(); openPalette(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [router]);
  return null;
}
