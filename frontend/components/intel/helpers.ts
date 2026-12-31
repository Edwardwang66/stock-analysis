// 情报看板各区块共用的颜色、数字格式和 feed 枚举值的显示名。
import { createElement, Fragment, type ReactNode } from "react";

import type { Key, T } from "@/lib/i18n";

// 状态(正常 / 异常)的颜色,固定不变。涨跌另用 --up/--down,会随设置里的涨跌配色对调
export const UP = "var(--green)", DOWN = "var(--red)", WARN = "var(--warn)", MUT = "var(--muted)";

export const pct = (x?: number | null, d = 1) => (x == null ? "—" : `${(x * 100).toFixed(d)}%`);
export const num = (x?: number | null, d = 2) => (x == null ? "—" : x.toFixed(d));
/** 以十亿美元计的公司估值:1485.1 → $1.485T。 */
export const valuation = (bn: number) => (bn >= 1000 ? `$${(bn / 1000).toFixed(3)}T` : `$${bn.toFixed(1)}B`);

/** 市场状态(regime)的颜色与文案键。 */
export const REGIME: Record<string, { c: string; label: Key }> = {
  risk_on: { c: UP, label: "intel.regime.riskOn" }, neutral: { c: WARN, label: "intel.regime.neutral" },
  risk_off: { c: DOWN, label: "intel.regime.riskOff" }, unknown: { c: MUT, label: "intel.regime.unknown" },
};

/** 告警级别的颜色。 */
export const LVL: Record<string, string> = { info: MUT, warning: WARN, critical: DOWN };

// feed 里的枚举值按当前语言显示;不在表里的值原样返回。
const enumLabel = (keys: Record<string, Key>) => (t: T, value: string | null | undefined): string => {
  if (!value) return "";
  const key = keys[value];
  return key ? t(key) : value;
};

export const kindLabel = enumLabel({
  routine: "intel.kind.routine", openclaw: "intel.kind.openclaw", manual: "intel.kind.manual",
});
export const levelLabel = enumLabel({
  info: "intel.level.info", warning: "intel.level.warning", critical: "intel.level.critical",
});
export const decisionLabel = enumLabel({
  accept: "intel.decision.accept", shadow: "intel.decision.shadow", reject: "intel.decision.reject",
});
/** 13F 持仓的类型(feed 里的标识词)。 */
export const holdingLabel = enumLabel({
  "股票": "intel.fund.stock", "Call": "intel.fund.call", "Put(看空)": "intel.fund.put", // i18n-ignore: 标识词
});
export const contribTypeLabel = enumLabel({
  signal_refresh: "intel.contribType.signalRefresh", new_factor: "intel.contribType.newFactor",
  risk_alert: "intel.contribType.riskAlert", regime_update: "intel.contribType.regimeUpdate",
  no_change: "intel.contribType.noChange",
});

/** 把文案里的 {name} 占位符换成 React 节点,用于句子中间夹着 <code>、<strong> 的情况。 */
export function rich(text: string, parts: Record<string, ReactNode>): ReactNode[] {
  return text.split(/\{(\w+)\}/g).map((seg, i) => (i % 2 ? createElement(Fragment, { key: i }, parts[seg]) : seg));
}
