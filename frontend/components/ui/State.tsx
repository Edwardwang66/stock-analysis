"use client";
// 加载、空、出错三种状态的统一表现(U7)。数据过期用 <StaleNote>。
// 各页不要再自己写「Loading…」文字或静默吞掉失败:加载用骨架,失败要说明并给重试。
import type { ReactNode } from "react";

import { useT } from "@/lib/i18n";

/** 加载骨架。rows 是占位行数;区块较小时传 1–2。 */
export function LoadingState({ rows = 4, label }: { rows?: number; label?: string }) {
  const t = useT();
  return (
    <div className="state state-loading" role="status" aria-live="polite" aria-label={label ?? t("state.loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ height: 14, width: `${92 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  );
}

/** 没有数据。title 说明是什么空了,children 给下一步(怎么才会有数据、去哪看)。 */
export function EmptyState({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="state state-empty">
      <div className="state-title">{title}</div>
      {children && <div className="state-body">{children}</div>}
    </div>
  );
}

/** 加载失败。有 onRetry 时显示重试按钮。 */
export function ErrorState({ message, onRetry, children }: { message?: ReactNode; onRetry?: () => void; children?: ReactNode }) {
  const t = useT();
  return (
    <div className="state state-error" role="alert">
      <div className="state-title">{message ?? t("state.failed")}</div>
      {children && <div className="state-body">{children}</div>}
      {onRetry && <button type="button" className="btn subtle" onClick={onRetry}>{t("state.retry")}</button>}
    </div>
  );
}

/** 数据过期的提示条。 */
export function StaleNote({ children }: { children: ReactNode }) {
  return <div className="state-stale" role="status">{children}</div>;
}
