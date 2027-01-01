"use client";
// 页内目录(U8):长页面顶部的一排区块链接,随滚动固定在顶栏下面,并高亮当前所在的区块。
// 只列出页面上有内容的区块(没有数据时不渲染,或者容器是空的)。区块元素要带 id 和 className="anchor"。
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
        if (!el?.offsetHeight) continue;
        found.push(it.id);
        // 最后一个已经滚到顶部的区块;点目录会停在 scroll-margin-top 处,留 2px 给取整
        if (el.getBoundingClientRect().top <= parseFloat(getComputedStyle(el).scrollMarginTop) + 2) current = it.id;
      }
      // 页面到底了,剩下的区块滚不到顶部:刚点的那一项算当前,否则算最后一项
      const rest = found.slice(current ? found.indexOf(current) + 1 : 0);
      if (rest.length && window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
        const clicked = window.location.hash.slice(1);
        current = rest.includes(clicked) ? clicked : rest[rest.length - 1];
      }
      setPresent((prev) => (prev.join() === found.join() ? prev : found));
      setActive(current ?? found[0] ?? null);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    // 区块随数据加载陆续出现,内容高度一变就重新量
    const resized = new ResizeObserver(schedule);
    resized.observe(document.querySelector("main .container") ?? document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("hashchange", schedule);
    return () => {
      resized.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("hashchange", schedule);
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
