// feed 里由 Python 写成中文的说明,按当前语言重新拼句。
// 生产者同时写了结构化字段(事件的 kind/value、方法论的 data)时用结构化字段;
// 旧数据没有这些字段,就原样显示 feed 里的中文。
import type { IntradayDoc, StockNote } from "./feed";
import type { T } from "./i18n";

type IntradayEvent = IntradayDoc["events"][number];
type MethodData = NonNullable<NonNullable<StockNote["methodology"]>["data"]>;

const signed = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(2)}`;

export function eventText(t: T, e: IntradayEvent): string {
  if (e.kind === "move" && e.value != null) return t("widgets.feedText.move", { pct: signed(e.value) });
  if (e.kind === "high" && e.value != null) return t("widgets.feedText.high", { value: e.value });
  if (e.kind === "low" && e.value != null) return t("widgets.feedText.low", { value: e.value });
  return e.detail;
}

/** 方法论四项的显示文字。结构化字段里没有的一项表示当时没有结论,不显示;完全没有结构化字段的旧解读显示原文。 */
export function methodText(t: T, m: NonNullable<StockNote["methodology"]>): { td9?: string; week52?: string; supertrend?: string; chan?: string } {
  if (!m.data) return { td9: m.td9, week52: m.week52, supertrend: m.supertrend, chan: m.chan };
  const d: MethodData = m.data;
  const td9 = d.td9
    ? t(d.td9.dir === "up" ? "widgets.feedText.td9Up" : "widgets.feedText.td9Down", { n: d.td9.count }) + (d.td9.count >= 7 ? t("widgets.feedText.td9Exhaust") : "")
    : undefined;
  const week52 = d.week52 ? t("widgets.feedText.week52", { pct: d.week52.from_high_pct.toFixed(1), rank: Math.round(d.week52.percentile) }) : undefined;
  const supertrend = d.supertrend
    ? `${t(d.supertrend.dir === "up" ? "widgets.feedText.stUp" : "widgets.feedText.stDown")}·${
        d.supertrend.flip_bars != null ? t("widgets.feedText.stFlip", { n: d.supertrend.flip_bars }) : t("widgets.feedText.stNoFlip")}`
    : undefined;
  const stroke = { up: "widgets.feedText.strokeUp", down: "widgets.feedText.strokeDown", range: "widgets.feedText.strokeRange" } as const;
  const zone = {
    above: "widgets.feedText.zoneAbove", below: "widgets.feedText.zoneBelow", inside: "widgets.feedText.zoneInside", none: "widgets.feedText.zoneNone",
    upper: "widgets.feedText.zoneUpper", lower: "widgets.feedText.zoneLower", // 2026-12-31 以前的解读
  } as const;
  const chan = d.chan
    ? [t(stroke[d.chan.stroke]), t(zone[d.chan.zone]), t(d.chan.divergence ? "widgets.feedText.divergence" : "widgets.feedText.noDivergence")].join(t("widgets.feedText.sep"))
    : undefined;
  return { td9, week52, supertrend, chan };
}
