"use client";
// 可排序的表头:全站表格排序的唯一做法(U5)。表头里是一个真正的按钮,键盘可达;th 带 aria-sort。
import type { ReactNode } from "react";

export type SortDir = "asc" | "desc";

export default function SortHeader<K extends string>({ k, sortKey, dir, onSort, children, title }: {
  k: K;
  sortKey: K | null;
  dir: SortDir;
  onSort: (key: K) => void;
  children: ReactNode;
  title?: string;
}) {
  const active = sortKey === k;
  return (
    <th aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="th-sort" data-active={active || undefined} onClick={() => onSort(k)} title={title}>
        {children}
        <span className="th-arrow" aria-hidden="true">{active ? (dir === "asc" ? "↑" : "↓") : "↕"}</span>
      </button>
    </th>
  );
}
