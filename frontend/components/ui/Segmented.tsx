"use client";
// 分段控件:全站「几选一」的唯一做法(U5)。语义是 radiogroup,方向键在选项间移动并立即选中。
import { useRef, type KeyboardEvent, type ReactNode } from "react";

export interface SegmentedOption<T extends string> { value: T; label: ReactNode; title?: string }

export default function Segmented<T extends string>({ value, onChange, options, label, size = "md", className }: {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  /** 读屏用的组名,必填:视觉上通常由旁边的文字说明,读屏需要显式的名字。 */
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const index = options.findIndex((o) => o.value === value);
    const next = options[(index + step + options.length) % options.length];
    onChange(next.value);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus());
  };
  return (
    <div ref={ref} role="radiogroup" aria-label={label} className={`seg seg-${size}${className ? ` ${className}` : ""}`} onKeyDown={onKeyDown}>
      {options.map((o) => {
        const checked = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={checked} tabIndex={checked ? 0 : -1}
            title={o.title} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
