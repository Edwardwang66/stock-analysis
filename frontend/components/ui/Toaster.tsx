"use client";
// toast 的显示端,放在外壳里一份即可。调用端见 lib/toast.ts。
import { useEffect, useState } from "react";

import { useT } from "@/lib/i18n";
import { dismissToast, subscribeToasts, type ToastItem } from "@/lib/toast";

export default function Toaster() {
  const t = useT();
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => subscribeToasts(setItems), []);
  return (
    <div className="toaster" role="status" aria-live="polite">
      {items.map((it) => (
        <div key={it.id} className={`toast toast-${it.tone}`}>
          <span>{it.message}</span>
          {it.actionLabel && (
            <button type="button" className="toast-action" onClick={() => { it.onAction?.(); dismissToast(it.id); }}>
              {it.actionLabel}
            </button>
          )}
          <button type="button" className="toast-close" aria-label={t("shell.dismiss")} onClick={() => dismissToast(it.id)}>×</button>
        </div>
      ))}
    </div>
  );
}
