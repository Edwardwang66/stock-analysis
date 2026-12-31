"use client";
// ₿ 加密情绪:资金费率、总持仓、拥挤与跨所错位。
import type { CryptoState } from "@/lib/feed";
import { useT } from "@/lib/i18n";

interface Props {
  crypto: NonNullable<CryptoState["crypto"]>;
  venues: CryptoState["venues"];
}

const share = (x: number | undefined) => (x == null ? "—" : `${(x * 100).toFixed(0)}%`);

export default function CryptoSentiment({ crypto, venues }: Props) {
  const t = useT();
  return (
    <p className="src mt-2">
      ₿ {t("desk.crypto.summary", {
        btc: ((crypto.btc?.funding_apr ?? 0) * 100).toFixed(1),
        eth: ((crypto.eth?.funding_apr ?? 0) * 100).toFixed(1),
        long: share(crypto.pct_above_default_funding), short: share(crypto.pct_negative_funding),
        oi: ((crypto.total_oi_usd ?? 0) / 1e9).toFixed(1),
      })}
      {crypto.crowding_flag && <span className="c-warn"> · ⚠ {t("desk.crypto.crowded")}</span>}
      {!!crypto.funding_extremes?.length && (
        <> · {t("desk.crypto.extremes", { list: crypto.funding_extremes.slice(0, 3).map((c) => `${c.coin} ${((c.funding_apr ?? 0) * 100).toFixed(0)}%`).join(" / ") })}</>
      )}
      {venues?.n_dislocated != null && (
        <> · {t("desk.crypto.dislocated", { n: venues.n_dislocated })}
          {!!venues.top?.length && (
            <span title={t("desk.crypto.venuesTitle")}>
              {t("desk.crypto.largest", { list: venues.top.slice(0, 3).map((v) => `${v.coin} ${(v.spread_apr * 100).toFixed(0)}%`).join(" / ") })}
            </span>
          )}
        </>
      )}
    </p>
  );
}
