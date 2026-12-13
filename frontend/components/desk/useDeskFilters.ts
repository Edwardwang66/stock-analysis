"use client";
// 主表的过滤与排序(localStorage 记忆,刷新不丢)。
import { useEffect, useState } from "react";

import { ALL_SECTORS, type PoolKey, type SortKey } from "./helpers";

export function useDeskFilters() {
  const [pools, setPools] = useState<Set<PoolKey>>(new Set());   // 空 = 全部
  const [sector, setSector] = useState(ALL_SECTORS);
  const [sort, setSort] = useState<SortKey>("tag");
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("desk:filters") || "{}");
      if (Array.isArray(saved.pools)) setPools(new Set(saved.pools));
      if (typeof saved.sector === "string") setSector(saved.sector);
      if (typeof saved.sort === "string") setSort(saved.sort);
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try {
      window.localStorage.setItem("desk:filters", JSON.stringify({ pools: Array.from(pools), sector, sort }));
    } catch { /* ignore */ }
  }, [pools, sector, sort]);

  const togglePool = (k: PoolKey) => setPools((prev) => {
    const n = new Set(prev);
    if (n.has(k)) n.delete(k); else n.add(k);
    return n;
  });

  return { pools, sector, sort, setSector, setSort, togglePool };
}
