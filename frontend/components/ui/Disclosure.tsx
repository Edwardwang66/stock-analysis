"use client";
// 折叠区:全站「展开 / 收起」的唯一做法(U5)。标题是一个带 aria-expanded 的按钮,内容收起时不渲染。
import { useId, useState, type ReactNode } from "react";

export default function Disclosure({ summary, children, defaultOpen = false, open, onToggle, className }: {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  /** 受控用法:由外部保存展开状态(例如要写进地址栏或 localStorage)。 */
  open?: boolean;
  onToggle?: (open: boolean) => void;
  className?: string;
}) {
  const id = useId();
  const [inner, setInner] = useState(defaultOpen);
  const isOpen = open ?? inner;
  const toggle = () => { setInner(!isOpen); onToggle?.(!isOpen); };
  return (
    <div className={`disclosure${className ? ` ${className}` : ""}`}>
      <button type="button" className="disclosure-summary" aria-expanded={isOpen} aria-controls={id} onClick={toggle}>
        <span className="disclosure-caret" aria-hidden="true" />
        <span className="disclosure-title">{summary}</span>
      </button>
      {isOpen && <div id={id} className="disclosure-body">{children}</div>}
    </div>
  );
}
