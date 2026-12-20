"use client";
import { useEffect, useState } from "react";
import { getFundamentals, type Fundamentals } from "@/lib/fundamentals";
import { useLang, useT } from "@/lib/i18n";
import { LoadingState } from "@/components/ui/State";

const UP = "var(--up)", DOWN = "var(--down)";

function money(v: number | null, unit: string): string {
  if (v == null) return "—";
  if (unit === "USD/shares") return `$${v.toFixed(2)}`;
  const a = Math.abs(v), s = v < 0 ? "-" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(2)}M`;
  return `${s}$${a.toFixed(0)}`;
}

export default function Fundamentals({ symbol }: { symbol: string }) {
  const [market, code] = symbol.split(":");
  const [data, setData] = useState<Fundamentals | null>(null);
  const [state, setState] = useState<"load" | "ok" | "none">("load");
  const lang = useLang();
  const t = useT();

  useEffect(() => {
    if (market !== "US") { setState("none"); return; }
    let alive = true;
    setState("load");
    getFundamentals(code)
      .then((d) => { if (alive) { setData(d); setState(d ? "ok" : "none"); } })
      .catch(() => alive && setState("none"));
    return () => { alive = false; };
  }, [symbol, market, code, lang]);

  if (market !== "US" || state === "none") return null;

  return (
    <div className="section">
      <h2>{t("widgets.fundamentals.title")} <span className="badge" style={{ marginLeft: 8, fontSize: 11, borderColor: UP, color: UP }}>{t("widgets.fundamentals.badge")}</span></h2>
      {state === "load" ? <LoadingState rows={3} label={t("widgets.fundamentals.loading")} /> : data && (
        <>
          <table>
            <thead>
              <tr><th>{t("widgets.fundamentals.cols.item")}</th><th>{t("widgets.fundamentals.cols.latest")}</th><th>{t("widgets.fundamentals.cols.yoy")}</th><th>{t("widgets.fundamentals.cols.period")}</th></tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.key}>
                  <th>{r.label}</th>
                  <td>{money(r.value, r.unit)}</td>
                  <td style={{ color: r.yoyPct == null ? "var(--muted)" : r.yoyPct >= 0 ? UP : DOWN }}>
                    {r.yoyPct == null ? "—" : `${r.yoyPct >= 0 ? "+" : ""}${r.yoyPct.toFixed(1)}%`}
                  </td>
                  <td className="muted">{r.fy || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="src" style={{ marginTop: 8 }}>
            {t("widgets.fundamentals.note")}
          </p>
        </>
      )}
    </div>
  );
}
