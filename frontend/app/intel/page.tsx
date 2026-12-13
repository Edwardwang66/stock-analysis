"use client";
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
import LangSelect from "@/components/LangSelect";
import Nav from "@/components/Nav";
import { useT } from "@/lib/i18n";
import { useTz } from "@/lib/timefmt";

export default function IntelDashboard() {
  const { idx, sig, mkt, fac, rep, hist, fund, health, hl, failed, load, research } = useIntelData();
  const tzKey = useTz();
  const t = useT();

  return (
    <div className="container">
      <div className="header">
        <h1>🛰️ {t("intel.header.title")}</h1>
        <LangSelect />
        <span className="tag">{t("intel.header.tagline")}</span>
        <button className="btn" style={{ marginLeft: "auto" }} onClick={load}>↻ {t("intel.header.refresh")}</button>
      </div>
      <Nav />

      {failed && <div className="err">{t("intel.loadFailed")}</div>}

      <FreshnessSection idx={idx} health={health} tzKey={tzKey} />
      <VolumeSection idx={idx} />

      {/* 市场状态 + 做多做空引擎裁决 */}
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16 }}>
        <MarketStateSection mkt={mkt} />
        <EngineSection rep={rep} idx={idx} />
      </div>

      <BookSection sig={sig} />
      <HistorySection hist={hist} />
      {hl && <DerivativesSection hl={hl} tzKey={tzKey} />}
      {fund && <FundSection fund={fund} />}
      {research && <ResearchSection brief={research} tzKey={tzKey} />}
      <FactorySection fac={fac} />
      <ContributionsSection idx={idx} tzKey={tzKey} />
      {rep?.alerts && rep.alerts.length > 0 && <AlertsSection alerts={rep.alerts} />}
      <ReportBrowser idx={idx} tzKey={tzKey} />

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
