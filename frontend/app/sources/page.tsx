"use client";
import Link from "next/link";
import Nav from "@/components/Nav";
import { useEffect, useState } from "react";
import { SOURCES } from "@/lib/sources";
import { getForex, type Forex } from "@/lib/forex";
import { getCrossExchange, type ExPrice } from "@/lib/multiprice";
import LangSelect from "@/components/LangSelect";
import { clearErrors, readErrors } from "@/components/ErrorCollector";

const UP = "#26a69a", DOWN = "#ef5350";
const STATUS_C: Record<string, string> = { 已接入: UP, 可接入: "#f7b500", 不可用: DOWN };

export default function SourcesPage() {
  const [errs, setErrs] = useState<{ at: string; msg: string; src?: string }[]>([]);
  useEffect(() => { setErrs(readErrors().reverse()); }, []);
  const [fx, setFx] = useState<Forex | null>(null);
  const [xc, setXc] = useState<ExPrice[]>([]);

  useEffect(() => {
    getForex("USD").then(setFx).catch(() => {});
    getCrossExchange("BTCUSDT").then(setXc).catch(() => {});
  }, []);

  const live = xc.filter((x) => x.price != null).map((x) => x.price as number);
  const spread = live.length > 1 ? ((Math.max(...live) - Math.min(...live)) / Math.min(...live)) * 100 : 0;
  const counts = SOURCES.reduce((a, s) => { a[s.status] = (a[s.status] || 0) + 1; return a; }, {} as Record<string, number>);

  return (
    <div className="container">
      <div className="header">
        <h1>🔌 免费数据源接入</h1>
        <LangSelect />
        <span className="tag">
          已接入 <b style={{ color: UP }}>{counts["已接入"] || 0}</b> · 可接入 <b style={{ color: "#f7b500" }}>{counts["可接入"] || 0}</b> · 不可用 <b style={{ color: DOWN }}>{counts["不可用"] || 0}</b>(2026-06 实测)
        </span>
      </div>
      <Nav />

      <div className="section">
        <h2>取数方式</h2>
        <p className="src">没有后端:行情全部在浏览器里获取。股票与指数依次尝试自有 Edge 代理、盘中快照(每 5 分钟)、公共 CORS 代理;加密直连交易所。</p>
      </div>

      {/* 实时演示 1:跨交易所暗号报价(多源并发 + 校验) */}
      <div className="section">
        <h2>实时演示 · BTC 跨交易所聚合报价(多源并发)</h2>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))" }}>
          {xc.map((x) => (
            <div className="card" key={x.exchange}>
              <div className="sym">{x.exchange}</div>
              <div className="price" style={{ fontSize: 18 }}>{x.price != null ? `$${x.price.toLocaleString()}` : "—"}</div>
              <div className="src">{x.err ? `失败:${x.err}` : "USD"}</div>
            </div>
          ))}
        </div>
        {live.length > 1 && <p className="src" style={{ marginTop: 8 }}>各所最大价差 {spread.toFixed(3)}%（价差越小说明报价越一致;免费 key-free 源即可交叉校验)。</p>}
      </div>

      {/* 实时演示 2:外汇 */}
      <div className="section">
        <h2>实时演示 · 外汇汇率(1 USD =)</h2>
        {fx ? (
          <>
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))" }}>
              {Object.entries(fx.rates).map(([k, v]) => (
                <div className="card" key={k}><div className="sym">{k}</div><div className="price" style={{ fontSize: 18 }}>{v}</div></div>
              ))}
            </div>
            <p className="src" style={{ marginTop: 8 }}>{fx.date} · 来源 {fx.source}</p>
          </>
        ) : <div className="loading">加载汇率…</div>}
      </div>

      {/* 登记表 */}
      <div className="section">
        <h2>数据源登记表</h2>
        <table>
          <thead>
            <tr><th>状态</th><th>数据源</th><th>提供</th><th>市场</th><th>浏览器直连</th><th>Key</th><th>备注</th></tr>
          </thead>
          <tbody>
            {SOURCES.map((s) => (
              <tr key={s.name}>
                <td><span className="badge" style={{ color: STATUS_C[s.status], borderColor: STATUS_C[s.status], fontSize: 11 }}>{s.status}</span></td>
                <td style={{ fontWeight: 600 }}>{s.name}</td>
                <td>{s.provides}</td>
                <td className="muted">{s.market}</td>
                <td style={{ textAlign: "center" }}>{s.cors}</td>
                <td className="muted">{s.key}</td>
                <td className="muted" style={{ fontSize: 12 }}>{s.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section">
        <h2>🐞 前端错误日志(本机)
          <button className="linklike" style={{ marginLeft: 10, fontSize: 12 }}
            onClick={() => { clearErrors(); setErrs([]); }}>清空</button>
        </h2>
        {errs.length === 0 ? <p className="src">无记录(window.onerror / unhandledrejection 自动采集,只存本机,最多 50 条)。</p> : (
          <div style={{ maxHeight: 260, overflow: "auto" }}>
            {errs.map((e, i) => (
              <p key={i} className="src" style={{ margin: "4px 0", fontSize: 12 }}>
                <span className="muted">{e.at.slice(5, 19).replace("T", " ")}</span> {e.msg}
                {e.src && <span className="muted"> @{e.src.split("/").pop()}</span>}
              </p>
            ))}
          </div>
        )}
      </div>

      <div className="disclaimer">
        以上均为<strong>免费 / 无 key 或免费 key</strong> 公开源,<strong>仅供演示/自用</strong>;商用对外重分发须更换授权数据源(见仓库 docs/compliance.md)。
        「浏览器直连 ❌」者需经公共 CORS 代理或自建后端。本页所有数据为信息参考,非投资建议。
      </div>
    </div>
  );
}
