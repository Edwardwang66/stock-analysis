"use client";
// 首页的视图状态:当前市场与排序方式写进地址栏(?m=US&sort=gainers),并记在 localStorage,下次打开沿用;
// 云端跟踪池是否展开只是个人偏好,只记 localStorage。
// 手机宽度下只显示一个市场:没有「全部」这一项,选择是「全部」时显示默认市场(存下来的选择不改,回到宽屏仍是「全部」)。
import { useEffect, useState } from "react";

import { MARKETS, tabForViewport } from "@/lib/markets";
import { useUrlState } from "@/lib/urlState";
import { useIsPhone } from "@/lib/viewport";

import { LS_CLOUD, LS_SORT, LS_TAB, type SortMode } from "./helpers";

const TAB_KEYS: readonly string[] = MARKETS.map((m) => m.key);
const SORT_MODES: readonly SortMode[] = ["default", "gainers", "losers"];

export function useHomePrefs() {
  const [cloudOpen, setCloudOpen] = useState(false);
  useEffect(() => { setCloudOpen(window.localStorage.getItem(LS_CLOUD) === "open"); }, []);
  const toggleCloud = () => setCloudOpen((v) => { const n = !v; window.localStorage.setItem(LS_CLOUD, n ? "open" : "closed"); return n; });

  // 默认「全部」:打开即并行加载所有市场(加密直连最快先上屏,股票渐进补齐)
  const [storedTab, pickTab] = useUrlState<string>("m", "ALL", { allowed: TAB_KEYS, storageKey: LS_TAB });
  const [sortMode, pickSort] = useUrlState<SortMode>("sort", "default", { allowed: SORT_MODES, storageKey: LS_SORT });

  const isPhone = useIsPhone();
  const phone = isPhone === true;
  const tab = tabForViewport(storedTab, phone);
  // 挂载前既不知道屏幕宽度也没读到地址栏;等这一步过了再取报价,免得手机上先把八个市场都拉一遍
  const ready = isPhone !== null;

  return { tab, pickTab, phone, ready, sortMode, pickSort, cloudOpen, toggleCloud };
}
