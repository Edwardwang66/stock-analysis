"use client";
// 📋 总览:三个标签池(自选 / SA LP / 评分档)合并成一张表,上方是当日要点与盘中、夜盘各区块。
// 这里只做状态接线与区块编排;取数在 components/desk 的 hooks 里,每个区块一个组件。
import { useMemo, useState } from "react";
import BreadthBar from "@/components/desk/BreadthBar";
import BriefingCard from "@/components/desk/BriefingCard";
import ChanSignals from "@/components/desk/ChanSignals";
import DataPipeline from "@/components/desk/DataPipeline";
import DeskDisclaimer from "@/components/desk/DeskDisclaimer";
import DeskHeader from "@/components/desk/DeskHeader";
import DeskTable from "@/components/desk/DeskTable";
import DeskToolbar from "@/components/desk/DeskToolbar";
import HeatBoard from "@/components/desk/HeatBoard";
import LiveFeed from "@/components/desk/LiveFeed";
import NightProxy from "@/components/desk/NightProxy";
import OpenRepair from "@/components/desk/OpenRepair";
import ReportCadence from "@/components/desk/ReportCadence";
import RotationQuadrant from "@/components/desk/RotationQuadrant";
import ScoreBuckets from "@/components/desk/ScoreBuckets";
import SectorWind from "@/components/desk/SectorWind";
import { ALL_SECTORS, filterAndSort, today, type EventFilter } from "@/components/desk/helpers";
import { useDeskBriefing } from "@/components/desk/useDeskBriefing";
import { useDeskData } from "@/components/desk/useDeskData";
import { useDeskFeeds } from "@/components/desk/useDeskFeeds";
import { useDeskFilters } from "@/components/desk/useDeskFilters";
import SectionNav, { type SectionItem } from "@/components/ui/SectionNav";
import { LoadingState } from "@/components/ui/State";
import { useT } from "@/lib/i18n";
import { useNightQuotes } from "@/lib/nightquotes";
import { openRepairs } from "@/lib/overnight";
import { useNow, useTz } from "@/lib/timefmt";

export default function DeskPage() {
  const t = useT();
  const night = useNightQuotes();
  const [evFilter, setEvFilter] = useState<EventFilter>("all");
  const { live, mdPre, mdIntra, mdClose, heat, chan, hl, pipo, ovn, rsHist, scrHist } = useDeskFeeds();
  const { pools, sector, sort, setSector, setSort, togglePool, reset, active } = useDeskFilters();
  const tzKey = useTz();
  const nowTick = useNow(1000);
  const { wl, localWl, scr, rs, notes, latestNotes, idx, mh, quotes, loading, rows, noteMap } = useDeskData();

  const briefing = useDeskBriefing({ ovn, wl, rows, quotes, chan, scrHist, heat, rs, mdPre, mdClose });

  const sectors = useMemo(
    () => [ALL_SECTORS, ...Array.from(new Set(rows.map((r) => r.sector))).sort()],
    [rows],
  );
  const view = useMemo(
    () => filterAndSort(rows, pools, sector, sort, quotes, rs),
    [rows, pools, sector, sort, quotes, rs],
  );

  const hasNight = !!hl?.equity_perps?.stocks?.length;
  const repairs = !night.usClosed && ovn?.date === today() ? openRepairs(ovn, quotes) : [];
  // 页内目录:没有数据的区块不渲染,目录里也就不出现
  const sections = useMemo<SectionItem[]>(() => [
    { id: "today", label: t("desk.nav.today") },
    { id: "pool", label: t("desk.nav.pool") },
    { id: "intraday", label: t("desk.nav.intraday") },
    { id: "briefs", label: t("desk.nav.briefs") },
    { id: "overnight", label: t("desk.nav.overnight") },
    { id: "heat", label: t("desk.nav.heat") },
    { id: "rotation", label: t("desk.nav.rotation") },
  ], [t]);

  const lastSnap = mh.length ? mh[mh.length - 1] : null;

  return (
    <div className="container">
      <DeskHeader count={rows.length} scr={scr} />

      {loading ? <LoadingState rows={8} /> : (
        <>
          <SectionNav label={t("desk.nav.label")} items={sections} />

          {/* 今日要点与池内概况 */}
          <div id="today" className="anchor">
            {briefing.length > 0 && <BriefingCard items={briefing} />}
            <SectorWind rows={rows} quotes={quotes} />
            <ScoreBuckets rows={rows} />
            <BreadthBar rows={rows} quotes={quotes} />
          </div>

          {/* 主表紧跟在要点后面:筛选、排序、点进个股是这一页的主要操作 */}
          <div id="pool" className="anchor">
            <DeskToolbar pools={pools} togglePool={togglePool} sector={sector} setSector={setSector} sectors={sectors}
              active={active} onReset={reset} view={view} quotes={quotes} rs={rs} noteMap={noteMap} />
            <DeskTable view={view} quotes={quotes} rs={rs} rsHist={rsHist} night={night} localWl={localWl}
              noteMap={noteMap} sort={sort} setSort={setSort} />
          </div>

          {live && (
            <div id="intraday" className="anchor">
              <LiveFeed live={live} evFilter={evFilter} setEvFilter={setEvFilter} tzKey={tzKey} nowTick={nowTick} />
            </div>
          )}
          <div id="briefs" className="anchor">
            <ReportCadence mdPre={mdPre} mdIntra={mdIntra} mdClose={mdClose} ovn={ovn} />
          </div>
          {(hasNight || repairs.length > 0) && (
            <div id="overnight" className="anchor">
              {hasNight && hl && <NightProxy hl={hl} night={night} quotes={quotes} pipo={pipo} nowTick={nowTick} />}
              {repairs.length > 0 && <OpenRepair rows={repairs} />}
            </div>
          )}
          {!!heat?.items?.length && (
            <div id="heat" className="anchor"><HeatBoard heat={heat} /></div>
          )}
          <div id="rotation" className="anchor">
            <RotationQuadrant rows={rows} rs={rs} />
            {!!chan?.signals.length && <ChanSignals doc={chan} watchlist={wl} />}
          </div>

          <DataPipeline notesFresh={latestNotes.symbols.size} notesBatch={latestNotes.batch} snapDate={lastSnap?.date} stale={idx?.freshness?.stale}
            notesUpdatedAt={notes?.updated_at} />
          <DeskDisclaimer count={wl.length} />
        </>
      )}
    </div>
  );
}
