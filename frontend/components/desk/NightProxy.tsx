"use client";
// 24/7 夜盘代理 + 加密情绪(Hyperliquid,Cycle7/8)。
import Link from "next/link";

import type { CryptoState } from "@/lib/feed";
import { useLang, useT, type Key } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import { agoShort } from "@/lib/timefmt";

import CryptoSentiment from "./CryptoSentiment";
import { DOWN, UP, fmt, perpLocal, type Quotes } from "./helpers";
import PreIpoPerps from "./PreIpoPerps";
import type { PreipoMarks } from "./useDeskFeeds";

// 徽章里展示的商品、指数永续,以及没有正股名称的合成标的。
const COMMODITY_KEYS: Record<string, Key> = { CL: "desk.night.oil", SILVER: "desk.night.silver", GOLD: "desk.night.gold" };
const INDEX_KEYS: Record<string, Key> = { SP500: "desk.night.sp500", USTECH: "desk.night.ustech" };
const SYNTH_KEYS: Record<string, Key> = { SPCX: "desk.night.spcx", DRAM: "desk.night.dram", EWY: "desk.night.ewy" };

interface Props {
  hl: CryptoState;
  quotes: Quotes;
  pipo: PreipoMarks[];
  nowTick: number;
}

export default function NightProxy({ hl, quotes, pipo, nowTick }: Props) {
  const t = useT();
  const lang = useLang();
  const perps = hl.equity_perps;
  if (!perps?.stocks) return null;
  return (
    <div className="section" style={{ marginTop: 4 }}>
      <h2>🌙 {t("desk.night.title")}
        <span className="src" style={{ marginLeft: 10 }}>
          {t("desk.night.sub", { ago: agoShort(hl.updated_at ?? "", nowTick) })}
        </span>
      </h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        {(perps.commodities ?? []).filter((x) => ["CL", "SILVER", "GOLD"].includes(x.symbol)).map((x) => (
          <span key={x.symbol} className="badge" style={{ fontSize: 12, padding: "5px 10px",
            color: (x.chg24h ?? 0) >= 0 ? UP : DOWN }}>
            {t(COMMODITY_KEYS[x.symbol])} {fmt(x.mark)} {x.chg24h != null ? `${(x.chg24h * 100).toFixed(2)}%` : ""}
          </span>
        ))}
        {(perps.indices ?? []).filter((x) => ["SP500", "USTECH", "MAG7"].includes(x.symbol)).map((x) => (
          <span key={x.symbol} className="badge" style={{ fontSize: 12, padding: "5px 10px",
            color: (x.chg24h ?? 0) >= 0 ? UP : DOWN }}>
            {INDEX_KEYS[x.symbol] ? t(INDEX_KEYS[x.symbol]) : "MAG7"} {fmt(x.mark)} {x.chg24h != null ? `${(x.chg24h * 100).toFixed(2)}%` : ""}
          </span>
        ))}
      </div>
      <div style={{ overflowX: "auto" }}>
        <table>
          <thead><tr><th>{t("desk.night.colPerp")}</th><th>{t("desk.night.colPrice")}</th><th>24h</th><th>{t("desk.night.colVsStock")}</th><th>{t("desk.night.colFunding")}</th><th>{t("desk.night.colVol")}</th></tr></thead>
          <tbody>
            {perps.stocks.slice(0, 10).map((x) => {
              const local = perpLocal(x.symbol);
              const label = SYNTH_KEYS[x.symbol] ? t(SYNTH_KEYS[x.symbol]) : nameOf(local, lang);
              const q = quotes[local];
              // SKHX 正股(KR:000660)是韩元报价,HL mark 是美元,跨币种相除会得出 ≈-99.9% 假跳空
              const gap = x.symbol === "SKHX" ? null : q?.price ? (x.mark / q.price - 1) * 100 : null;
              return (
                <tr key={x.symbol}>
                  <td>{x.symbol === "SPCX" ? <span>{label}</span> :
                    <Link href={`/symbol/?s=${encodeURIComponent(local)}`} style={{ color: "var(--accent)" }}>{label}</Link>}
                    <span className="src" style={{ marginLeft: 6 }}>{x.symbol}</span></td>
                  <td>{fmt(x.mark)}</td>
                  <td className={(x.chg24h ?? 0) >= 0 ? "up" : "down"}>{x.chg24h != null ? `${(x.chg24h * 100).toFixed(2)}%` : "—"}</td>
                  <td className={gap == null ? "muted" : gap >= 0 ? "up" : "down"}
                    title={t("desk.night.gapTitle")}>
                    {gap == null ? "—" : `${gap >= 0 ? "+" : ""}${gap.toFixed(2)}%`}</td>
                  <td className={(x.funding_apr ?? 0) >= 0 ? "up" : "down"}>{x.funding_apr != null ? `${(x.funding_apr * 100).toFixed(1)}%` : "—"}</td>
                  <td className="src">{x.vol24h_usd ? `$${(x.vol24h_usd / 1e6).toFixed(0)}M` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!!perps.private?.length && <PreIpoPerps items={perps.private} pipo={pipo} />}
      {hl.crypto && <CryptoSentiment crypto={hl.crypto} venues={hl.venues} />}
      <p className="src" style={{ marginTop: 4 }}>
        {t("desk.night.footer")}
      </p>
    </div>
  );
}
