"use client";
// 首页的视图状态:当前市场与排序方式写进地址栏(?m=US&sort=gainers),并记在 localStorage,下次打开沿用;
// 云端跟踪池是否展开只是个人偏好,只记 localStorage。
import { useEffect, useState } from "react";

import { MARKETS } from "@/lib/markets";
import { useUrlState } from "@/lib/urlState";

import { LS_CLOUD, LS_SORT, LS_TAB, type SortMode } from "./helpers";

const TAB_KEYS: readonly string[] = MARKETS.map((m) => m.key);
const SORT_MODES: readonly SortMode[] = ["default", "gainers", "losers"];

export function useHomePrefs() {
  const [cloudOpen, setCloudOpen] = useState(false);
  useEffect(() => { setCloudOpen(window.localStorage.getItem(LS_CLOUD) === "open"); }, []);
  const toggleCloud = () => setCloudOpen((v) => { const n = !v; window.localStorage.setItem(LS_CLOUD, n ? "open" : "closed"); return n; });

  // 默认「全部」:打开即并行加载所有市场(加密直连最快先上屏,股票渐进补齐)
  const [tab, pickTab] = useUrlState<string>("m", "ALL", { allowed: TAB_KEYS, storageKey: LS_TAB });
  const [sortMode, pickSort] = useUrlState<SortMode>("sort", "default", { allowed: SORT_MODES, storageKey: LS_SORT });

  return { tab, pickTab, sortMode, pickSort, cloudOpen, toggleCloud };
}
