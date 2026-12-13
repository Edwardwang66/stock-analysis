"use client";
// 首页的界面偏好:当前市场 tab、排序方式、云端跟踪池是否展开,都记在 localStorage。
import { useEffect, useState } from "react";

import { MARKETS } from "@/lib/markets";

import { LS_CLOUD, LS_SORT, LS_TAB, type SortMode } from "./helpers";

export function useHomePrefs() {
  const [cloudOpen, setCloudOpen] = useState(false);
  useEffect(() => { setCloudOpen(window.localStorage.getItem(LS_CLOUD) === "open"); }, []);
  const toggleCloud = () => setCloudOpen((v) => { const n = !v; window.localStorage.setItem(LS_CLOUD, n ? "open" : "closed"); return n; });

  // 默认「全部」:打开即并行加载所有市场(加密直连最快先上屏,股票渐进补齐)
  const [tab, setTab] = useState("ALL");
  const [sortMode, setSortMode] = useState<SortMode>("default");

  // 记住上次的 tab / 排序(挂载后恢复,避免 SSR 水合不一致)
  useEffect(() => {
    try {
      const savedTab = localStorage.getItem(LS_TAB);
      if (savedTab && MARKETS.some((m) => m.key === savedTab)) setTab(savedTab);
      const s = localStorage.getItem(LS_SORT);
      if (s === "default" || s === "gainers" || s === "losers") setSortMode(s);
    } catch { /* ignore */ }
  }, []);
  const pickTab = (next: string) => { setTab(next); try { localStorage.setItem(LS_TAB, next); } catch { /* ignore */ } };
  const pickSort = (s: SortMode) => { setSortMode(s); try { localStorage.setItem(LS_SORT, s); } catch { /* ignore */ } };

  return { tab, pickTab, sortMode, pickSort, cloudOpen, toggleCloud };
}
