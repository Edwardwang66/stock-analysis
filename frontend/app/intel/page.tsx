"use client";
import { useMemo } from "react";
import AlertsSection from "@/components/intel/AlertsSection";
import BookSection from "@/components/intel/BookSection";
import ContributionsSection from "@/components/intel/ContributionsSection";
import DerivativesSection from "@/components/intel/DerivativesSection";
import EngineSection from "@/components/intel/EngineSection";
import FactorySection from "@/components/intel/FactorySection";
import ResearchSection from "@/components/intel/ResearchSection";
import FreshnessSection from "@/components/intel/FreshnessSection";
import FundSection from "@/components/intel/FundSection";
import { rich } from "@/components/intel/helpers";
import HistorySection from "@/components/intel/HistorySection";
import MarketStateSection from "@/components/intel/MarketStateSection";
import ReportBrowser from "@/components/intel/ReportBrowser";
import { useIntelData } from "@/components/intel/useIntelData";
import VolumeSection from "@/components/intel/VolumeSection";
import { useT } from "@/lib/i18n";
import { useTz } from "@/lib/timefmt";
import SectionNav, { type SectionItem } from "@/components/ui/SectionNav";

export default function IntelDashboard() {
  const { idx, sig, mkt, fac, rep, hist, fund, health, hl, failed, load, research } = useIntelData();
  const tzKey = useTz();
  const t = useT();
  const sections = useMemo<SectionItem[]>(() => [
    { id: "freshness", label: t("intel.nav.freshness") },
    { id: "engine", label: t("intel.nav.engine") },
    { id: "book", label: t("intel.nav.book") },
    { id: "derivatives", label: t("intel.nav.derivatives") },
    { id: "funds", label: t("intel.nav.funds") },
    { id: "research", label: t("intel.nav.research") },
    { id: "factory", label: t("intel.nav.factory") },
    { id: "reports", label: t("intel.nav.reports") },
  ], [t]);

  return (
    <div className="container">
      <div className="header">
        <h1>{t("intel.header.title")}</h1>
        <span className="tag">{t("intel.header.tagline")}</span>
        <button className="btn" style={{ marginLeft: "auto" }} onClick={load}>↻ {t("intel.header.refresh")}</button>
      </div>

      {failed && <div className="err">{t("intel.loadFailed")}</div>}

      <SectionNav label={t("intel.nav.label")} items={sections} />

      <div id="freshness" className="anchor">
        <FreshnessSection idx={idx} health={health} tzKey={tzKey} />
        <VolumeSection idx={idx} />
      </div>

      {/* 市场状态 + 做多做空引擎裁决 */}
      <div id="engine" className="anchor grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16 }}>
        <MarketStateSection mkt={mkt} />
        <EngineSection rep={rep} idx={idx} />
      </div>

      <div id="book" className="anchor">
        <BookSection sig={sig} />
        <HistorySection hist={hist} />
      </div>
      {hl && <div id="derivatives" className="anchor"><DerivativesSection hl={hl} tzKey={tzKey} /></div>}
      {fund && <div id="funds" className="anchor"><FundSection fund={fund} /></div>}
      {research && <div id="research" className="anchor"><ResearchSection brief={research} tzKey={tzKey} /></div>}
      <div id="factory" className="anchor">
        <FactorySection fac={fac} />
        <ContributionsSection idx={idx} tzKey={tzKey} />
      </div>
      <div id="reports" className="anchor">
        {rep?.alerts && rep.alerts.length > 0 && <AlertsSection alerts={rep.alerts} />}
        <ReportBrowser idx={idx} tzKey={tzKey} />
      </div>

      <div className="disclaimer">
        {rich(t("intel.disclaimer.body"), {
          feed: <code>feed/</code>,
          engine: <strong>{t("intel.disclaimer.engine")}</strong>,
          costs: <strong>{t("intel.disclaimer.costs")}</strong>,
          notAdvice: <strong>{t("intel.disclaimer.notAdvice")}</strong>,
        })}
      </div>
    </div>
  );
}
