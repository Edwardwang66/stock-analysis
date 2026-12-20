"use client";
import { useEffect, useMemo, useState } from "react";
import { getIntraday, parseSymbol, type Bar } from "@/lib/datasource";
import { getCryptoFlow, getOrderBook, type OrderBook } from "@/lib/crypto";
import { computeMoneyFlow, fmtAmount, type MoneyFlow } from "@/lib/moneyflow";
import { useLang, useT, type Key } from "@/lib/i18n";
import { LoadingState } from "@/components/ui/State";
import Segmented from "@/components/ui/Segmented";
import { useUrlState } from "@/lib/urlState";

// 周期:对标富途「分时 / 日 / 周 / 月」(免费股票源用分钟K近似)
type PeriodKey = "intraday" | "d5" | "m1";
const PERIOD_KEYS: readonly PeriodKey[] = ["intraday", "d5", "m1"];
const PERIODS: { k: PeriodKey; interval: string; range: string }[] = [
  { k: "intraday", interval: "5m", range: "1d" },
  { k: "d5", interval: "15m", range: "5d" },
  { k: "m1", interval: "1h", range: "1mo" },
];

// 分档名是 lib/moneyflow.ts 里的标识,展示时换成词典里的名称
const BUCKET_KEYS: Record<string, Key> = {
  特大单: "widgets.moneyFlow.buckets.xl", // i18n-ignore: 分档标识
  大单: "widgets.moneyFlow.buckets.large", // i18n-ignore: 分档标识
  中单: "widgets.moneyFlow.buckets.medium", // i18n-ignore: 分档标识
  小单: "widgets.moneyFlow.buckets.small", // i18n-ignore: 分档标识
};

const UP = "var(--up)", DOWN = "var(--down)";
const IN_C = ["color-mix(in srgb, var(--up) 75%, var(--text))", "var(--up)", "color-mix(in srgb, var(--up) 68%, var(--panel))", "color-mix(in srgb, var(--up) 42%, var(--panel))"];
const OUT_C = ["color-mix(in srgb, var(--down) 75%, var(--text))", "var(--down)", "color-mix(in srgb, var(--down) 68%, var(--panel))", "color-mix(in srgb, var(--down) 42%, var(--panel))"];

function polar(cx: number, cy: number, r: number, ang: number) {
  const a = (ang - 90) * (Math.PI / 180);
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}
function arc(cx: number, cy: number, r: number, rIn: number, a0: number, a1: number) {
  const [x0, y0] = polar(cx, cy, r, a1);
  const [x1, y1] = polar(cx, cy, r, a0);
  const [x2, y2] = polar(cx, cy, rIn, a0);
  const [x3, y3] = polar(cx, cy, rIn, a1);
  const big = a1 - a0 > 180 ? 1 : 0;
  return `M${x0} ${y0} A${r} ${r} 0 ${big} 0 ${x1} ${y1} L${x2} ${y2} A${rIn} ${rIn} 0 ${big} 1 ${x3} ${y3} Z`;
}

function Donut({ mf }: { mf: MoneyFlow }) {
  const t = useT();
  const segs: { v: number; c: string }[] = [];
  mf.buckets.forEach((b, i) => b.inflow > 0 && segs.push({ v: b.inflow, c: IN_C[i] }));
  [...mf.buckets].reverse().forEach((b, i) => b.outflow > 0 && segs.push({ v: b.outflow, c: OUT_C[3 - i] }));
  const tot = segs.reduce((s, x) => s + x.v, 0) || 1;
  let ang = 0;
  const cx = 90, cy = 90, r = 80, rIn = 56;
  const netIn = mf.net >= 0;
  return (
    <svg viewBox="0 0 180 180" width="180" height="180">
      {segs.map((s, i) => {
        const a0 = ang, a1 = ang + (s.v / tot) * 360; ang = a1;
        return <path key={i} d={arc(cx, cy, r, rIn, a0, a1 - 0.6)} fill={s.c} />;
      })}
      <text x={cx} y={cy - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">{t(netIn ? "widgets.moneyFlow.netIn" : "widgets.moneyFlow.netOut")}</text>
      <text x={cx} y={cy + 16} textAnchor="middle" fontSize="18" fontWeight="700" fill={netIn ? UP : DOWN}>
        {fmtAmount(Math.abs(mf.net))}
      </text>
    </svg>
  );
}

function Bars({ mf }: { mf: MoneyFlow }) {
  const t = useT();
  const max = Math.max(1, ...mf.buckets.flatMap((b) => [b.inflow, b.outflow]));
  return (
    <div style={{ flex: 1, minWidth: 220 }}>
      {mf.buckets.map((b) => (
        <div key={b.name} style={{ display: "flex", alignItems: "center", gap: 8, margin: "8px 0", fontSize: 12 }}>
          <div style={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>
            <div style={{ height: 14, width: `${(b.outflow / max) * 100}%`, background: DOWN, borderRadius: "3px 0 0 3px" }} />
          </div>
          <div style={{ width: 56, textAlign: "center", color: "var(--text)" }}>{BUCKET_KEYS[b.name] ? t(BUCKET_KEYS[b.name]) : b.name}</div>
          <div style={{ flex: 1 }}>
            <div style={{ height: 14, width: `${(b.inflow / max) * 100}%`, background: UP, borderRadius: "0 3px 3px 0" }} />
          </div>
        </div>
      ))}
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
        <span style={{ color: DOWN }}>← {t("widgets.moneyFlow.outflow", { amount: fmtAmount(mf.outflow) })}</span>
        <span style={{ color: UP }}>{t("widgets.moneyFlow.inflow", { amount: fmtAmount(mf.inflow) })} →</span>
      </div>
    </div>
  );
}

function FlowLine({ mf }: { mf: MoneyFlow }) {
  const w = 640, h = 150, pad = 6;
  const pts = mf.series;
  if (pts.length < 2) return null;
  const vals = pts.flatMap((p) => [p.cumAll, p.cumMain]).concat(0);
  const min = Math.min(...vals), max = Math.max(...vals);
  const sx = (i: number) => pad + (i / (pts.length - 1)) * (w - 2 * pad);
  const sy = (v: number) => pad + (1 - (v - min) / (max - min || 1)) * (h - 2 * pad);
  const path = (key: "cumAll" | "cumMain") => pts.map((p, i) => `${i ? "L" : "M"}${sx(i).toFixed(1)} ${sy(p[key]).toFixed(1)}`).join(" ");
  const zeroY = sy(0);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none" style={{ marginTop: 8 }}>
      <line x1={pad} y1={zeroY} x2={w - pad} y2={zeroY} stroke="var(--border)" strokeDasharray="3 3" />
      <path d={path("cumAll")} fill="none" stroke="var(--muted)" strokeWidth={1.4} />
      <path d={path("cumMain")} fill="none" stroke="var(--warn)" strokeWidth={1.8} />
    </svg>
  );
}

// 买卖盘口(加密真实 depth,对标富途「买盘/卖盘 %」)
function OrderBookBar({ ob }: { ob: OrderBook }) {
  const t = useT();
  const bid = ob.bidPct * 100;
  return (
    <div style={{ marginTop: 14 }}>
      <div className="block-title" style={{ margin: "0 0 6px" }}>{t("widgets.moneyFlow.orderBook", { bid: ob.bids[0]?.[0] ?? "", ask: ob.asks[0]?.[0] ?? "" })}</div>
      <div style={{ display: "flex", height: 16, borderRadius: 4, overflow: "hidden" }}>
        <div style={{ width: `${bid}%`, background: UP }} />
        <div style={{ width: `${100 - bid}%`, background: DOWN }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginTop: 4 }}>
        <span style={{ color: UP }}>{t("widgets.moneyFlow.bidShare", { pct: bid.toFixed(2) })}</span>
        <span style={{ color: DOWN }}>{t("widgets.moneyFlow.askShare", { pct: (100 - bid).toFixed(2) })}</span>
      </div>
    </div>
  );
}

export default function MoneyFlow({ symbol }: { symbol: string }) {
  const isCrypto = parseSymbol(symbol).market === "CRYPTO";
  // 资金流的统计周期是个人偏好:记在 localStorage,也写进地址栏
  const [periodKey, setPeriodKey] = useUrlState<PeriodKey>("flow", "intraday", { allowed: PERIOD_KEYS, storageKey: "moneyflow:period" });
  const period = PERIODS.find((p) => p.k === periodKey) ?? PERIODS[0];
  const [bars, setBars] = useState<Bar[]>([]);
  const [cryptoMf, setCryptoMf] = useState<MoneyFlow | null>(null);
  const [ob, setOb] = useState<OrderBook | null>(null);
  const [loading, setLoading] = useState(true);
  // null = 没出错;空字符串 = 出错但没有具体信息,显示通用文案
  const [err, setErr] = useState<string | null>(null);
  const lang = useLang();
  const t = useT();

  // 加密的说明文字随抓取结果一起生成,换语言要重新取;股票的文字在下面的 useMemo 里重算,不必重新拉行情
  const fetchLang = isCrypto ? lang : null;
  useEffect(() => {
    let alive = true;
    setLoading(true); setErr(null);
    const { code } = parseSymbol(symbol);
    const job = isCrypto
      ? Promise.all([getCryptoFlow(code), getOrderBook(code)]).then(([mf, o]) => { if (alive) { setCryptoMf(mf); setOb(o); } })
      : getIntraday(symbol, period.interval, period.range).then((b) => { if (alive) setBars(b); });
    job.then(() => alive && setLoading(false))
      .catch((e) => { if (alive) { setErr(e?.message || ""); setLoading(false); } });
    return () => { alive = false; };
  }, [symbol, period, isCrypto, fetchLang]);

  const mf = useMemo(() => (isCrypto ? cryptoMf : computeMoneyFlow(bars)), [isCrypto, cryptoMf, bars, lang]);
  const mainIn = (mf?.mainNet ?? 0) >= 0;

  return (
    <div className="section">
      <h2>
        {t("widgets.moneyFlow.title")}
        {mf?.real
          ? <span className="badge" style={{ marginLeft: 8, fontSize: 11, borderColor: UP, color: UP }}>{t("widgets.moneyFlow.realTicks")}</span>
          : <span className="badge" style={{ marginLeft: 8, fontSize: 11 }}>{t("widgets.moneyFlow.barEstimate")}</span>}
      </h2>

      {!isCrypto && (
        <Segmented<PeriodKey> label={t("widgets.moneyFlow.periodLabel")} value={period.k} size="sm"
          onChange={(k) => setPeriodKey(k)}
          options={PERIODS.map((p) => ({ value: p.k, label: t(`widgets.moneyFlow.periods.${p.k}`) }))} />
      )}

      {mf && mf.bars > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "4px 0 12px" }}>
          <span className="badge" style={{ fontSize: 13, borderColor: mainIn ? UP : DOWN, color: mainIn ? UP : DOWN }}>
            {t(mainIn ? "widgets.moneyFlow.mainIn" : "widgets.moneyFlow.mainOut", { amount: fmtAmount(Math.abs(mf.mainNet)) })}
          </span>
          <span className="muted" style={{ fontSize: 13 }}>{mf.note}</span>
        </div>
      )}

      {err != null && <div className="err">{t("widgets.moneyFlow.loadFailed", { error: err || t("state.failed") })}</div>}
      {loading ? <LoadingState rows={3} label={t("widgets.moneyFlow.calculating")} /> : !mf || mf.bars === 0 ? (
        <div className="muted">{t("widgets.moneyFlow.noData")}</div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
            <Donut mf={mf} />
            <Bars mf={mf} />
          </div>
          {ob && <OrderBookBar ob={ob} />}
          <div className="block-title" style={{ margin: "16px 0 4px" }}>
            {t("widgets.moneyFlow.cumTitle")} · <span style={{ color: "var(--warn)" }}>{t("widgets.moneyFlow.cumMain")}</span> vs <span style={{ color: "var(--muted)" }}>{t("widgets.moneyFlow.cumAll")}</span>
          </div>
          <FlowLine mf={mf} />
        </>
      )}

      <p className="src" style={{ marginTop: 10 }}>
        {t(mf?.real ? "widgets.moneyFlow.noteCrypto" : "widgets.moneyFlow.noteStock")}
        {" "}{t("widgets.moneyFlow.disclaimer")}
      </p>
    </div>
  );
}
