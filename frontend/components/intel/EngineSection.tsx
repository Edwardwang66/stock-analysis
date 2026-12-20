"use client";
import type { FeedIndex, FullReport } from "@/lib/feed";
import { useT } from "@/lib/i18n";

import { DOWN, num, pct, UP, WARN } from "./helpers";
import Spark from "./Spark";
import Stat from "./Stat";
import { LoadingState } from "@/components/ui/State";

/** 做多做空引擎裁决:净/毛指标、holdout 切分、净值曲线和历次净 Sharpe。 */
export default function EngineSection({ rep, idx }: { rep: FullReport | null; idx: FeedIndex | null }) {
  const t = useT();
  const srs = (idx?.reports || []).filter((r) => r.kind === "routine" && r.net_sharpe != null)
    .map((r) => r.net_sharpe as number).reverse();
  return (
    <div className="section">
      <h2>④ {t("intel.engine.title")}</h2>
      {rep?.engine ? (
        <>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <Stat label={t("intel.engine.netSharpe")} value={num(rep.engine.net?.sharpe)} color={(rep.engine.net?.sharpe || 0) > 0 ? UP : DOWN} />
            <Stat label={t("intel.engine.grossSharpe")} value={num(rep.engine.gross?.sharpe)} />
            <Stat label={t("intel.engine.annNet")} value={pct(rep.engine.net?.ann_return)} />
            <Stat label={t("intel.engine.maxDrawdown")} value={pct(rep.engine.net?.max_drawdown)} color={DOWN} />
            <Stat label={t("intel.engine.costDrag")} value={pct(rep.engine.cost_drag_ann)} color={WARN} />
            <Stat label={t("intel.engine.deflatedSr")} value={num(rep.engine.deflated_sharpe?.dsr, 3)} />
          </div>
          {/* 真 holdout 切分(R5):裁决以从未据其调参的终检段为准 */}
          {rep.engine.holdout && (
            <table style={{ marginTop: 10 }}>
              <thead><tr><th>{t("intel.engine.segment")}</th><th>{t("intel.engine.netSharpe")}</th><th>{t("intel.engine.annReturn")}</th><th>{t("intel.engine.drawdown")}</th><th>{t("intel.engine.days")}</th></tr></thead>
              <tbody>
                <tr>
                  <td className="src">{t("intel.engine.train")}</td>
                  <td style={{ color: (rep.engine.train?.sharpe || 0) > 0 ? UP : DOWN }}>{num(rep.engine.train?.sharpe)}</td>
                  <td>{pct(rep.engine.train?.ann_return)}</td>
                  <td>{pct(rep.engine.train?.max_drawdown)}</td>
                  <td className="src">{rep.engine.train?.n_days}</td>
                </tr>
                <tr>
                  <td className="src">{t("intel.engine.holdout", { start: rep.engine.holdout?.start })}</td>
                  <td style={{ fontWeight: 600, color: (rep.engine.holdout?.sharpe || 0) > 0 ? UP : DOWN }}>{num(rep.engine.holdout?.sharpe)}</td>
                  <td>{pct(rep.engine.holdout?.ann_return)}</td>
                  <td>{pct(rep.engine.holdout?.max_drawdown)}</td>
                  <td className="src">{rep.engine.holdout?.n_days}</td>
                </tr>
              </tbody>
            </table>
          )}
          <p className="src" style={{ marginTop: 10, lineHeight: 1.6 }}>{rep.engine.verdict}</p>
          {/* 净值曲线 + 历次报告净 Sharpe 趋势 */}
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
            {(rep.engine.equity_curve?.length ?? 0) >= 2 && (
              <Spark label={t("intel.engine.equityCurve", { date: rep.engine.equity_curve[0].d })}
                values={rep.engine.equity_curve.map((p: { d: string; v: number }) => p.v)}
                lastText={num(rep.engine.equity_curve[rep.engine.equity_curve.length - 1]?.v, 3)} />
            )}
            {srs.length >= 2 ? (
              <Spark label={t("intel.engine.sharpeTrend", { n: srs.length })} values={srs} lastText={num(srs[srs.length - 1], 3)} />
            ) : null}
          </div>
        </>
      ) : <LoadingState rows={3} />}
    </div>
  );
}
