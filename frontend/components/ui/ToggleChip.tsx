"use client";
// 可切换的筛选标签:全站「多选」的唯一做法(U5)。选中时带勾,语义是 aria-pressed 的按钮。
import type { ReactNode } from "react";

export default function ToggleChip({ pressed, onToggle, children, title, size = "md" }: {
  pressed: boolean;
  onToggle: () => void;
  children: ReactNode;
  title?: string;
  size?: "sm" | "md";
}) {
  return (
    <button type="button" className={`chip chip-${size}`} aria-pressed={pressed} title={title} onClick={onToggle}>
      <span className="chip-check" aria-hidden="true">✓</span>
      {children}
    </button>
  );
}
