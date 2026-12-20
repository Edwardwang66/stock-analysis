"use client";
// 视图状态写进地址栏(U6):筛选、排序、周期这类状态刷新后还在,链接发给别人看到的是同一个视图。
//
// - 读取顺序:地址栏参数 → localStorage 里上次的选择(可选) → 默认值。
// - 写入用 history.replaceState:不往历史里堆条目,后退键回到的是上一个页面(它的地址里带着它自己的状态)。
// - 服务端渲染与水合时先用默认值(与静态 HTML 一致),挂载后再换成地址栏里的值。
// - 值等于默认值时不写参数,地址保持干净。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export function getUrlParam(key: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(key);
}

/** 批量改地址栏参数;值为 null 或空串表示删除。 */
export function setUrlParams(patch: Record<string, string | null>): void {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(patch)) {
    if (value == null || value === "") url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  const query = url.searchParams.toString();
  const next = url.pathname + (query ? `?${query}` : "") + url.hash;
  const current = window.location.pathname + window.location.search + window.location.hash;
  if (next !== current) window.history.replaceState(null, "", next);
}

function readStored(storageKey: string | undefined): string | null {
  if (!storageKey) return null;
  try { return window.localStorage.getItem(storageKey); } catch { return null; }
}

function writeStored(storageKey: string | undefined, value: string): void {
  if (!storageKey) return;
  try { window.localStorage.setItem(storageKey, value); } catch { /* 存不了就只留在地址栏 */ }
}

export interface UrlStateOptions<T extends string> {
  /** 允许的取值;地址栏或 localStorage 里不在其中的值会被忽略。不给则接受任意字符串。 */
  allowed?: readonly T[];
  /** 给了就把选择同时记到 localStorage,地址栏没有参数时沿用上次的选择。 */
  storageKey?: string;
}

/** 单值状态,如市场标签、排序方式、K 线周期。 */
export function useUrlState<T extends string>(key: string, fallback: T, opts: UrlStateOptions<T> = {}): [T, (next: T) => void] {
  const { storageKey } = opts;
  const allowedRef = useRef(opts.allowed);
  allowedRef.current = opts.allowed;
  const [value, setValue] = useState<T>(fallback);

  useEffect(() => {
    const valid = (v: string | null): v is T => v != null && (!allowedRef.current || (allowedRef.current as readonly string[]).includes(v));
    const sync = () => {
      const fromUrl = getUrlParam(key);
      if (valid(fromUrl)) { setValue(fromUrl); return; }
      const stored = readStored(storageKey);
      const next = valid(stored) ? stored : fallback;
      setValue(next);
      if (next !== fallback) setUrlParams({ [key]: next });
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [key, fallback, storageKey]);

  const set = useCallback((next: T) => {
    setValue(next);
    setUrlParams({ [key]: next === fallback ? null : next });
    writeStored(storageKey, next);
  }, [key, fallback, storageKey]);
  return [value, set];
}

const EMPTY = "-";  // 默认值不是空集合时,用它表示「一个都没选」

/** 多值状态(逗号分隔),如图表叠加指标、标签池筛选。fallback 请传模块级常量,保证引用稳定。 */
export function useUrlList<T extends string>(key: string, fallback: readonly T[], opts: UrlStateOptions<T> = {}): [T[], (next: T[]) => void, (item: T) => void] {
  const encode = useCallback((list: readonly T[]) => (list.length ? list.join(",") : EMPTY), []);
  const fallbackRaw = useMemo(() => encode(fallback), [encode, fallback]);
  const [raw, setRaw] = useUrlState<string>(key, fallbackRaw, { storageKey: opts.storageKey });
  const allowed = opts.allowed;
  const list = useMemo(() => {
    const items = raw === EMPTY ? [] : (raw.split(",").filter(Boolean) as T[]);
    return allowed ? items.filter((it) => allowed.includes(it)) : items;
  }, [raw, allowed]);
  const set = useCallback((next: T[]) => setRaw(encode(next)), [setRaw, encode]);
  const toggle = useCallback((item: T) => {
    set(list.includes(item) ? list.filter((it) => it !== item) : [...list, item]);
  }, [list, set]);
  return [list, set, toggle];
}
