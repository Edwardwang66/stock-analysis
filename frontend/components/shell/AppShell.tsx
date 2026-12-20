"use client";
// 全站外壳(U1):桌面是左侧栏 + 顶栏,手机是顶栏 + 底部标签栏。导航、搜索、设置在每一页的同一个位置,
// 各页只负责自己的内容。命令面板、设置面板和 toast 也挂在这里,全站一份。
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import LiveClock from "@/components/LiveClock";
import { NAV_GROUPS, NAV_ITEMS, isActive, normalizePath } from "@/components/Nav";
import CommandPalette from "@/components/shell/CommandPalette";
import SettingsDialog from "@/components/shell/SettingsDialog";
import { Icon } from "@/components/shell/icons";
import Dialog from "@/components/ui/Dialog";
import Toaster from "@/components/ui/Toaster";
import { useT } from "@/lib/i18n";
import { markAppLoaded } from "@/lib/navHistory";
import { OPEN_PALETTE, OPEN_SETTINGS } from "@/lib/shellBus";

export default function AppShell({ children }: { children: ReactNode }) {
  const t = useT();
  const current = normalizePath(usePathname());
  const [palette, setPalette] = useState(false);
  const [settings, setSettings] = useState(false);
  const [more, setMore] = useState(false);
  const [searchKey, setSearchKey] = useState("Ctrl K");

  useEffect(() => {
    markAppLoaded();
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setSearchKey("⌘K");
    const openPalette = () => { setMore(false); setSettings(false); setPalette(true); };
    const openSettings = () => { setMore(false); setPalette(false); setSettings(true); };
    window.addEventListener(OPEN_PALETTE, openPalette);
    window.addEventListener(OPEN_SETTINGS, openSettings);
    return () => {
      window.removeEventListener(OPEN_PALETTE, openPalette);
      window.removeEventListener(OPEN_SETTINGS, openSettings);
    };
  }, []);

  // 换页后收起手机上的「更多」面板
  useEffect(() => { setMore(false); }, [current]);

  // 每个页面有自己的标签页标题;个股页的标题由它自己按标的和价格设置
  const page = NAV_ITEMS.find((it) => isActive(it, current));
  useEffect(() => {
    if (current.startsWith("/symbol/")) return;
    document.title = page ? `${t(page.label)} · ${t("shell.brand")}` : t("shell.brand");
  }, [current, page, t]);

  const navLinks = (onNavigate?: () => void) => NAV_GROUPS.map((g) => (
    <div className="nav-group" key={g.id}>
      <div className="nav-group-title">{t(g.label)}</div>
      {NAV_ITEMS.filter((it) => it.group === g.id).map((it) => {
        const active = isActive(it, current);
        return (
          <Link key={it.href} href={it.href} className="nav-link" aria-current={active ? "page" : undefined}
            title={t("nav.hotkey", { label: t(it.label), key: it.key })} onClick={onNavigate}>
            <Icon name={it.icon} />
            <span>{t(it.label)}</span>
          </Link>
        );
      })}
    </div>
  ));

  // 「更多」只在当前页是收在里面的入口时高亮;个股页这类不在导航里的页面不高亮任何一项
  const moreActive = NAV_ITEMS.some((it) => !it.primary && isActive(it, current));
  return (
    <>
      <a className="skip-link" href="#main">{t("shell.skip")}</a>
      <div className="app">
        <aside className="sidebar">
          <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true" />{t("shell.brand")}</Link>
          <nav aria-label={t("nav.aria")} className="sidebar-nav">{navLinks()}</nav>
          <button type="button" className="nav-link sidebar-settings" onClick={() => setSettings(true)}>
            <Icon name="settings" /><span>{t("shell.settings")}</span>
          </button>
        </aside>

        <div className="app-col">
          <header className="topbar">
            <Link href="/" className="brand brand-compact" aria-label={t("shell.brand")}><span className="brand-mark" aria-hidden="true" /></Link>
            <button type="button" className="search-trigger" onClick={() => setPalette(true)} aria-keyshortcuts="Meta+K Control+K /">
              <Icon name="search" size={18} />
              <span>{t("shell.search.placeholder")}</span>
              <kbd>{searchKey}</kbd>
            </button>
            <span className="topbar-clock"><LiveClock /></span>
            <button type="button" className="icon-btn topbar-settings" onClick={() => setSettings(true)} aria-label={t("shell.settings")} title={t("shell.settings")}>
              <Icon name="settings" />
            </button>
          </header>
          <main id="main" tabIndex={-1}>{children}</main>
        </div>
      </div>

      <nav className="tabbar" aria-label={t("nav.aria")}>
        {NAV_ITEMS.filter((it) => it.primary).map((it) => (
          <Link key={it.href} href={it.href} aria-current={isActive(it, current) ? "page" : undefined}>
            <Icon name={it.icon} size={22} /><span>{t(it.label)}</span>
          </Link>
        ))}
        <button type="button" onClick={() => setMore(true)} aria-current={moreActive ? "page" : undefined} aria-haspopup="dialog">
          <Icon name="more" size={22} /><span>{t("shell.more")}</span>
        </button>
      </nav>

      <Dialog open={more} onClose={() => setMore(false)} label={t("shell.allPages")} variant="sheet">
        <div className="settings">
          <div className="settings-head">
            <h2>{t("shell.allPages")}</h2>
            <button type="button" className="icon-btn" onClick={() => setMore(false)} aria-label={t("shell.close")}><Icon name="close" size={18} /></button>
          </div>
          <nav aria-label={t("shell.allPages")} className="more-nav">{navLinks(() => setMore(false))}</nav>
        </div>
      </Dialog>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <SettingsDialog open={settings} onClose={() => setSettings(false)} searchKey={searchKey} />
      <Toaster />
    </>
  );
}
