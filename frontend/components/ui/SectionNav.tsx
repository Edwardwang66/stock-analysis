"use client";
// 页内目录(U8):长页面顶部的一排区块链接,随滚动固定在顶栏下面,并高亮当前所在的区块。
// 只列出页面上实际存在的区块(有些区块没有数据时不渲染)。区块元素要带 id 和 className="anchor"。
import { useEffect, useState } from "react";

export interface SectionItem { id: string; label: string }

export default function SectionNav({ items, label }: { items: SectionItem[]; label: string }) {
  const [present, setPresent] = useState<string[]>([]);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const found: string[] = [];
      let current: string | null = null;
      for (const it of items) {
        const el = document.getElementById(it.id);
        if (!el) continue;
        found.push(it.id);
        if (el.getBoundingClientRect().top <= 150) current = it.id;  // 最后一个已经滚过顶部的区块
      }
      setPresent((prev) => (prev.join() === found.join() ? prev : found));
      setActive(current ?? found[0] ?? null);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    // 区块随数据加载陆续出现:头几秒多量几次
    const timers = [400, 1500, 4000].map((ms) => window.setTimeout(measure, ms));
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      timers.forEach(window.clearTimeout);
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [items]);

  const shown = items.filter((it) => present.includes(it.id));
  if (shown.length < 2) return null;
  return (
    <nav className="section-nav" aria-label={label}>
      {shown.map((it) => (
        <a key={it.id} href={`#${it.id}`} aria-current={active === it.id ? "true" : undefined}>{it.label}</a>
      ))}
    </nav>
  );
}
