"use client";

/** 一格指标卡:小标题 + 大数字。 */
export default function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="card">
      <div className="src">{label}</div>
      <div className="mt-1" style={{ fontSize: 20, fontWeight: 700, color: color || "var(--text)" }}>{value}</div>
    </div>
  );
}
