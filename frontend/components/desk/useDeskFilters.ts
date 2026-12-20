"use client";
// 主表的过滤与排序。写进地址栏(?pool=watch,s90&sector=…&sort=pctDesc),链接可分享;
// 同时记在 localStorage 的 desk:filters,地址栏没有参数时沿用上次的选择。
import { useCallback, useEffect, useState } from "react";

import { getUrlParam, setUrlParams } from "@/lib/urlState";

import { ALL_SECTORS, POOL_KEYS, SORT_KEYS, type PoolKey, type SortKey } from "./helpers";

interface Filters { pools: PoolKey[]; sector: string; sort: SortKey }
const DEFAULTS: Filters = { pools: [], sector: ALL_SECTORS, sort: "tag" };
const LS_KEY = "desk:filters";

function fromUrl(): Partial<Filters> {
  const out: Partial<Filters> = {};
  const pool = getUrlParam("pool");
  if (pool != null) out.pools = pool.split(",").filter((k): k is PoolKey => (POOL_KEYS as string[]).includes(k));
  const sector = getUrlParam("sector");
  if (sector) out.sector = sector;
  const sort = getUrlParam("sort");
  if (sort && (SORT_KEYS as readonly string[]).includes(sort)) out.sort = sort as SortKey;
  return out;
}

function fromStorage(): Partial<Filters> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(LS_KEY) || "{}");
    const out: Partial<Filters> = {};
    if (Array.isArray(saved.pools)) out.pools = saved.pools.filter((k: string) => (POOL_KEYS as string[]).includes(k));
    if (typeof saved.sector === "string") out.sector = saved.sector;
    if (typeof saved.sort === "string" && (SORT_KEYS as readonly string[]).includes(saved.sort)) out.sort = saved.sort;
    return out;
  } catch { return {}; }
}

function persist(f: Filters): void {
  setUrlParams({
    pool: f.pools.length ? f.pools.join(",") : null,
    sector: f.sector === DEFAULTS.sector ? null : f.sector,
    sort: f.sort === DEFAULTS.sort ? null : f.sort,
  });
  try { window.localStorage.setItem(LS_KEY, JSON.stringify(f)); } catch { /* ignore */ }
}

export function useDeskFilters() {
  const [filters, setFilters] = useState<Filters>(DEFAULTS);

  useEffect(() => {
    const sync = () => {
      const url = fromUrl();
      // 地址栏里带了任何一项,就整体以地址栏为准(别人发来的链接不应该混进本机上次的筛选)
      const next = { ...DEFAULTS, ...(Object.keys(url).length ? url : fromStorage()) };
      setFilters(next);
      if (!Object.keys(url).length) setUrlParams({
        pool: next.pools.length ? next.pools.join(",") : null,
        sector: next.sector === DEFAULTS.sector ? null : next.sector,
        sort: next.sort === DEFAULTS.sort ? null : next.sort,
      });
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const update = useCallback((patch: Partial<Filters>) => {
    setFilters((prev) => { const next = { ...prev, ...patch }; persist(next); return next; });
  }, []);

  const togglePool = useCallback((k: PoolKey) => {
    setFilters((prev) => {
      const pools = prev.pools.includes(k) ? prev.pools.filter((p) => p !== k) : [...prev.pools, k];
      const next = { ...prev, pools };
      persist(next);
      return next;
    });
  }, []);

  return {
    pools: new Set(filters.pools),   // 空 = 全部
    sector: filters.sector,
    sort: filters.sort,
    setSector: (sector: string) => update({ sector }),
    setSort: (sort: SortKey) => update({ sort }),
    togglePool,
    reset: () => update({ pools: DEFAULTS.pools, sector: DEFAULTS.sector }),  // 只清筛选,排序不动
    active: filters.pools.length > 0 || filters.sector !== DEFAULTS.sector,
  };
}
