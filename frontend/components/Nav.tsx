// 全站导航表:侧栏、手机标签栏、命令面板和快捷键(g + 字母)都读这一份,保证入口与按键永远一致。
import type { Key } from "@/lib/i18n";
import type { IconName } from "@/components/shell/icons";

export type NavGroup = "markets" | "research" | "personal" | "system";
export interface NavItem { href: string; icon: IconName; label: Key; key: string; group: NavGroup; primary?: boolean }

export const NAV_GROUPS: { id: NavGroup; label: Key }[] = [
  { id: "markets", label: "navGroup.markets" },
  { id: "research", label: "navGroup.research" },
  { id: "personal", label: "navGroup.personal" },
  { id: "system", label: "navGroup.system" },
];

// primary: 手机底部标签栏直接显示的 4 个入口,其余收进「更多」。
export const NAV_ITEMS: NavItem[] = [
  { href: "/",           icon: "home",      label: "nav.home",      key: "h", group: "markets", primary: true },
  { href: "/desk/",      icon: "desk",      label: "nav.desk",      key: "d", group: "markets", primary: true },
  { href: "/screener/",  icon: "screener",  label: "nav.screener",  key: "s", group: "markets", primary: true },
  { href: "/tracker/",   icon: "tracker",   label: "nav.tracker",   key: "t", group: "markets" },
  { href: "/intel/",     icon: "intel",     label: "nav.intel",     key: "i", group: "research" },
  { href: "/reports/",   icon: "reports",   label: "nav.reports",   key: "r", group: "research", primary: true },
  { href: "/portfolio/", icon: "portfolio", label: "nav.portfolio", key: "p", group: "personal" },
  { href: "/alerts/",    icon: "alerts",    label: "nav.alerts",    key: "a", group: "personal" },
  { href: "/sources/",   icon: "sources",   label: "nav.sources",   key: "o", group: "system" },
  { href: "/help/",      icon: "help",      label: "nav.help",      key: "?", group: "system" },
];

/** 把 usePathname() 归一成带尾斜杠的站内路径。App Router 返回的值已不含 basePath;
 *  这里只在它确实以 basePath 开头(按路径段边界判断)时再剥一次,避免误伤形如 /desk 的同名路由。 */
export function normalizePath(path: string | null): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  let p = path || "/";
  if (base && (p === base || p.startsWith(`${base}/`))) p = p.slice(base.length) || "/";
  if (!p.startsWith("/")) p = `/${p}`;
  if (!p.endsWith("/")) p = `${p}/`;
  return p;
}

export function isActive(item: NavItem, current: string): boolean {
  return item.href === "/" ? current === "/" : current.startsWith(item.href);
}
