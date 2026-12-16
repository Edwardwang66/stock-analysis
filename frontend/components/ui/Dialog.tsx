"use client";
// 对话框:包一层原生 <dialog>。showModal() 自带焦点圈定、Esc 关闭和背景遮罩,不必自己实现。
// variant: "center" 居中卡片;"top" 靠上(命令面板);"sheet" 手机上从底部升起。
import { useEffect, useRef, type ReactNode } from "react";

export default function Dialog({ open, onClose, label, variant = "center", children }: {
  open: boolean;
  onClose: () => void;
  label: string;
  variant?: "center" | "top" | "sheet";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`dialog dialog-${variant}`}
      aria-label={label}
      onClose={onClose}
      onCancel={onClose}
      onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}  // 点遮罩关闭
    >
      {open && <div className="dialog-body">{children}</div>}
    </dialog>
  );
}
