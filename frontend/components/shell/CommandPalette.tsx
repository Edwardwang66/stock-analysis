"use client";
// 命令面板:全站唯一的搜索入口(U2)。一个输入框同时搜标的、页面和操作,键盘上下选择、回车执行。
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { NAV_ITEMS } from "@/components/Nav";
import { Icon, type IconName } from "@/components/shell/icons";
import Dialog from "@/components/ui/Dialog";
import { setLang, useLang, useT } from "@/lib/i18n";
import type { SymInfo } from "@/lib/markets";
import { displayName, marketLabel } from "@/lib/names";
import { setTheme } from "@/lib/prefs";
import { searchLocal, searchSymbols } from "@/lib/search";
import { openSettings } from "@/lib/shellBus";
import { normalizeSymbol } from "@/lib/symbols";

interface Item { id: string; group: "symbols" | "pages" | "actions"; icon: IconName; label: string; meta?: string; run: () => void }

export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [symbols, setSymbols] = useState<SymInfo[]>([]);
  const [searching, setSearching] = useState(false);
  const [hi, setHi] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) { setQ(""); setSymbols([]); setHi(0); } }, [open]);

  // 防抖搜索标的;输入变化时丢弃过期结果
  useEffect(() => {
    const query = q.trim();
    if (!query) { setSymbols([]); setSearching(false); return; }
    let stale = false;
    setSymbols(searchLocal(query));  // 本地库的结果立刻显示,联网结果稍后补上
    setSearching(true);
    const timer = setTimeout(async () => {
      const found = await searchSymbols(query).catch(() => null);
      if (stale) return;
      if (found) setSymbols(found);
      setSearching(false);
    }, 200);
    return () => { stale = true; clearTimeout(timer); };
  }, [q]);

  const items = useMemo<Item[]>(() => {
    const query = q.trim().toLowerCase();
    const go = (href: string) => () => { onClose(); router.push(href); };
    const out: Item[] = [];

    const seen = new Set<string>();
    for (const s of symbols) {
      seen.add(s.symbol);
      out.push({ id: `sym:${s.symbol}`, group: "symbols", icon: "symbol", label: displayName(s.symbol, lang, s.name),
                 meta: `${marketLabel(s.market, lang)} · ${s.symbol}`, run: go(`/symbol/?s=${encodeURIComponent(s.symbol)}`) });
    }
    // 输入看起来是代码但联想里没有:给一条「直接打开」,不带前缀时自动补市场
    const direct = normalizeSymbol(q);
    if (direct && !seen.has(direct) && /^[\w.:^-]+$/.test(q.trim())) {
      out.push({ id: `sym:${direct}`, group: "symbols", icon: "symbol", label: t("shell.search.openTicker", { symbol: direct }),
                 run: go(`/symbol/?s=${encodeURIComponent(direct)}`) });
    }

    for (const it of NAV_ITEMS) {
      const label = t(it.label);
      if (!query || label.toLowerCase().includes(query) || it.href.includes(query)) {
        out.push({ id: `page:${it.href}`, group: "pages", icon: it.icon, label, meta: `g ${it.key}`, run: go(it.href) });
      }
    }

    const actions: Item[] = [
      { id: "act:lang", group: "actions", icon: "action", label: lang === "en" ? t("shell.action.toChinese") : t("shell.action.toEnglish"),
        run: () => { setLang(lang === "en" ? "zh" : "en"); onClose(); } },
      { id: "act:light", group: "actions", icon: "action", label: t("shell.action.themeLight"), run: () => { setTheme("light"); onClose(); } },
      { id: "act:dark", group: "actions", icon: "action", label: t("shell.action.themeDark"), run: () => { setTheme("dark"); onClose(); } },
      { id: "act:system", group: "actions", icon: "action", label: t("shell.action.themeSystem"), run: () => { setTheme("system"); onClose(); } },
      { id: "act:settings", group: "actions", icon: "settings", label: t("shell.action.openSettings"), run: () => { onClose(); openSettings(); } },
    ];
    for (const a of actions) if (!query || a.label.toLowerCase().includes(query)) out.push(a);
    return out;
  }, [q, symbols, lang, t, router, onClose]);

  useEffect(() => { setHi(0); }, [q, symbols.length]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [hi]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); items[hi]?.run(); }
  }

  const groups: Item["group"][] = ["symbols", "pages", "actions"];
  const activeId = items[hi] ? `cmd-${items[hi].id}` : undefined;
  return (
    <Dialog open={open} onClose={onClose} label={t("shell.search.open")} variant="top">
      <div className="cmd">
        <div className="cmd-input">
          <Icon name="search" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t("shell.search.input")}
            aria-label={t("shell.search.input")}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-list"
            aria-activedescendant={activeId}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t("shell.close")}><Icon name="close" size={18} /></button>
        </div>
        <div className="cmd-list" id="cmd-list" role="listbox" aria-label={t("shell.search.open")} ref={listRef}>
          {groups.map((g) => {
            const rows = items.filter((it) => it.group === g);
            if (!rows.length) return null;
            return (
              <div key={g} role="group" aria-label={t(`shell.search.${g}`)}>
                <div className="cmd-group">{t(`shell.search.${g}`)}</div>
                {rows.map((it) => {
                  const index = items.indexOf(it);
                  return (
                    <div key={it.id} id={`cmd-${it.id}`} role="option" aria-selected={index === hi}
                      className="cmd-item" onMouseMove={() => setHi(index)} onClick={it.run}>
                      <Icon name={it.icon} size={18} />
                      <span className="cmd-label">{it.label}</span>
                      {it.meta && <span className="cmd-meta">{it.meta}</span>}
                    </div>
                  );
                })}
              </div>
            );
          })}
          {q.trim() && searching && <div className="cmd-note muted">{t("shell.search.searching")}</div>}
          {q.trim() && !searching && !items.length && (
            <div className="cmd-note">
              <div>{t("shell.search.none", { q: q.trim() })}</div>
              <div className="muted">{t("shell.search.noneHint")}</div>
            </div>
          )}
        </div>
        <div className="cmd-foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> {t("shell.search.hintNavigate")}</span>
          <span><kbd>↵</kbd> {t("shell.search.hintSelect")}</span>
          <span><kbd>Esc</kbd> {t("shell.search.hintClose")}</span>
        </div>
      </div>
    </Dialog>
  );
}
