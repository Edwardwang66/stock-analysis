"use client";
// 24/7 夜盘代理 + 加密情绪(Hyperliquid,Cycle7/8)。
import Link from "next/link";

import type { CryptoState, HlAsset } from "@/lib/feed";
import { useLang, useT, type Key } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import type { NightBoard } from "@/lib/nightquotes";
import { agoShort } from "@/lib/timefmt";

import CryptoSentiment from "./CryptoSentiment";
import { DOWN, UP, fmt, type Quotes } from "./helpers";
import PreIpoPerps from "./PreIpoPerps";
import type { PreipoMarks } from "./useDeskFeeds";

// 徽章里展示的商品、指数永续,以及名称库里没有的标的。
const COMMODITY_KEYS: Record<string, Key> = { CL: "desk.night.oil", SILVER: "desk.night.silver", GOLD: "desk.night.gold" };
const INDEX_KEYS: Record<string, Key> = { SP500: "desk.night.sp500", XYZ100: "desk.night.xyz100" };
const NAME_KEYS: Record<string, Key> = { SPCX: "desk.night.spcx", DRAM: "desk.night.dram", EWY: "desk.night.ewy" };
// 正股在韩国的永续:可以链到个股页,但标记价是美元、正股是韩元,不能相除算跳空
const KR_STOCK: Record<string, string> = { SKHX: "KR:000660", SMSN: "KR:005930" };
// 永续与正股没有价差时的资金费(年化)。约四成的行正好停在这个值,不代表看多,偏离它才上色
const DEFAULT_FUNDING = 0.0548;

interface Props {
  hl: CryptoState;
  night: NightBoard;
  quotes: Quotes;
  pipo: PreipoMarks[];
  nowTick: number;
}

export default function NightProxy({ hl, night, quotes, pipo, nowTick }: Props) {
  const t = useT();
  const lang = useLang();
  const perps = hl.equity_perps;
  if (!perps?.stocks) return null;
  const usStock = Object.fromEntries(Object.entries(night.map).map(([local, q]) => [q.hlSymbol, local]));
  const badges = (items: HlAsset[] | undefined, keys: Record<string, Key>) => (items ?? []).filter((x) => keys[x.symbol]).map((x) => (
    <span key={x.symbol} className="badge" style={{ fontSize: 12, padding: "5px 10px", color: (x.chg24h ?? 0) >= 0 ? UP : DOWN }}>
      {t(keys[x.symbol])} {fmt(x.mark)} {x.chg24h != null ? `${t("desk.night.h24")} ${(x.chg24h * 100).toFixed(2)}%` : ""}
    </span>
  ));
  return (
    <div className="section mt-1">
      <h2>🌙 {t("desk.night.title")}
        <span className="src ml-3">
          {t("desk.night.sub", { ago: agoShort(hl.updated_at ?? "", nowTick) })}
        </span>
      </h2>
      <div className="row gap-2 wrap mb-2">
        {badges(perps.commodities, COMMODITY_KEYS)}
        {badges(perps.indices, INDEX_KEYS)}
      </div>
      <div className="scroll-x">
        <table>
          <thead><tr><th>{t("desk.night.colPerp")}</th><th>{t("desk.night.colPrice")}</th><th>{t("desk.night.h24")}</th><th>{t("desk.night.colVsStock")}</th><th>{t("desk.night.colFunding")}</th><th>{t("desk.night.colVol")}</th></tr></thead>
          <tbody>
            {perps.stocks.slice(0, 10).map((x) => {
              const us = KR_STOCK[x.symbol] ? undefined : usStock[x.symbol];
              const local = KR_STOCK[x.symbol] ?? us;
              const label = NAME_KEYS[x.symbol] ? t(NAME_KEYS[x.symbol]) : local ? nameOf(local, lang) : x.symbol;
              const price = us && quotes[us]?.price;
              const gap = price ? (x.mark / price - 1) * 100 : null;
              const funding = x.funding_apr;
              const atDefault = funding === DEFAULT_FUNDING;
              return (
                <tr key={x.symbol}>
                  <td>{local ? <Link href={`/symbol/?s=${encodeURIComponent(local)}`} className="c-accent">{label}</Link> : <span>{label}</span>}
                    <span className="src ml-2">{x.symbol}</span></td>
                  <td>{fmt(x.mark)}</td>
                  <td className={(x.chg24h ?? 0) >= 0 ? "up" : "down"}>{x.chg24h != null ? `${(x.chg24h * 100).toFixed(2)}%` : "—"}</td>
                  <td className={gap == null ? "muted" : gap >= 0 ? "up" : "down"}
                    title={t("desk.night.gapTitle")}>
                    {gap == null ? "—" : `${gap >= 0 ? "+" : ""}${gap.toFixed(2)}%`}</td>
                  <td className={funding == null || atDefault ? "muted" : funding > DEFAULT_FUNDING ? "up" : "down"}>
                    {funding == null ? "—" : `${(funding * 100).toFixed(1)}%`}{atDefault && ` ${t("desk.night.fundingDefault")}`}</td>
                  <td className="src">{x.vol24h_usd ? `$${(x.vol24h_usd / 1e6).toFixed(0)}M` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!!perps.private?.length && <PreIpoPerps items={perps.private} pipo={pipo} />}
      {hl.crypto && <CryptoSentiment crypto={hl.crypto} venues={hl.venues} />}
      <p className="src mt-1">
        {t("desk.night.footer")}
      </p>
    </div>
  );
}
