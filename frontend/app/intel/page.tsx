"use client";
import { useMemo } from "react";
import AlertsSection from "@/components/intel/AlertsSection";
import ContributionsSection from "@/components/intel/ContributionsSection";
import DerivativesSection from "@/components/intel/DerivativesSection";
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
  const { idx, mkt, fac, rep, hist, fund, health, hl, failed, load, research } = useIntelData();
  const tzKey = useTz();
  const t = useT();
  const sections = useMemo<SectionItem[]>(() => [
    { id: "freshness", label: t("intel.nav.freshness") },
    { id: "market", label: t("intel.nav.market") },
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
        <button className="btn ml-auto" onClick={load}>↻ {t("intel.header.refresh")}</button>
      </div>

      {failed && <div className="err">{t("intel.loadFailed")}</div>}

      <SectionNav label={t("intel.nav.label")} items={sections} />

      <div id="freshness" className="anchor">
        <FreshnessSection idx={idx} health={health} tzKey={tzKey} />
        <VolumeSection idx={idx} />
      </div>

      {/* 桌面上约 1:2 并排,放不下时上下堆叠(行距由 .section 的上边距给) */}
      <div id="market" className="anchor row wrap" style={{ columnGap: 16 }}>
        <MarketStateSection mkt={mkt} />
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
          notAdvice: <strong>{t("intel.disclaimer.notAdvice")}</strong>,
        })}
      </div>
    </div>
  );
}
