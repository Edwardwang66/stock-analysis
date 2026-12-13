"use client";
// 🧭 全站统一导航:每页同一组入口,当前页高亮。
// 快捷键 g+字母 由 components/HotKeys.tsx 直接读取本表,保证按键与导航永远一致。
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useT, type Key } from "@/lib/i18n";

export interface NavItem { href: string; icon: string; label: Key; key: string }

export const NAV_ITEMS: NavItem[] = [
  { href: "/",           icon: "🏠", label: "nav.home",      key: "h" },
  { href: "/desk/",      icon: "📋", label: "nav.desk",      key: "d" },
  { href: "/screener/",  icon: "📈", label: "nav.screener",  key: "s" },
  { href: "/tracker/",   icon: "🎯", label: "nav.tracker",   key: "t" },
  { href: "/intel/",     icon: "🛰️", label: "nav.intel",     key: "i" },
  { href: "/reports/",   icon: "📜", label: "nav.reports",   key: "r" },
  { href: "/portfolio/", icon: "💼", label: "nav.portfolio", key: "p" },
  { href: "/alerts/",    icon: "⏰", label: "nav.alerts",    key: "a" },
  { href: "/sources/",   icon: "🔌", label: "nav.sources",   key: "o" },
  { href: "/help/",      icon: "❓", label: "nav.help",      key: "?" },
];

/** 把 usePathname() 归一成带尾斜杠的站内路径。App Router 返回的值已不含 basePath;
 *  这里只在它确实以 basePath 开头(按路径段边界判断)时再剥一次,避免误伤形如 /desk 的同名路由。 */
function normalizePath(path: string | null): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  let p = path || "/";
  if (base && (p === base || p.startsWith(`${base}/`))) p = p.slice(base.length) || "/";
  if (!p.startsWith("/")) p = `/${p}`;
  if (!p.endsWith("/")) p = `${p}/`;
  return p;
}

export default function Nav() {
  const current = normalizePath(usePathname());
  const t = useT();
  return (
    <nav className="nav" aria-label={t("nav.aria")}>
      {NAV_ITEMS.map((it) => {
        const active = it.href === "/" ? current === "/" : current.startsWith(it.href);
        return (
          <Link
            key={it.href}
            href={it.href}
            className={active ? "active" : undefined}
            aria-current={active ? "page" : undefined}
            title={t("nav.hotkey", { label: t(it.label), key: it.key })}
          >
            <span className="nav-icon" aria-hidden="true">{it.icon}</span>
            <span className="nav-label">{t(it.label)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
