// 取数的底层工具:带超时的 fetch、公共 CORS 代理、自有 Edge 代理的地址。
import { getLang, translate, type Lang } from "../i18n";

// Vercel Edge 代理(自有,替代公共 CORS 代理)的地址,按顺序确定:
//   1. 构建时的 NEXT_PUBLIC_EDGE_BASE(填 off 表示明确关闭);
//   2. 页面运行在 *.vercel.app 上时用同源;
//   3. 否则不用 Edge,直接走盘中快照与公共代理。
// 库里不再写死任何部署地址;GitHub Pages 的地址在 deploy-pages.yml 里配置。
const EDGE_ENV = (process.env.NEXT_PUBLIC_EDGE_BASE || "").trim();
export function edgeBase(): string | null {
  if (EDGE_ENV.toLowerCase() === "off") return null;
  if (EDGE_ENV) return EDGE_ENV.replace(/\/$/, "");
  if (typeof window !== "undefined" && /\.vercel\.app$/.test(window.location.hostname)) return "";
  return null;
}

// 末尾的斜杠不能省:站点开了 trailingSlash,不带斜杠会先回 308,而跳转响应没有 CORS 头,浏览器直接拦下
// (GitHub Pages 站点在 2026-12-31 之前因此一直用不上 Edge)。
export const EDGE_QUOTE = "/api/quote/";
export const EDGE_OHLCV = "/api/ohlcv/";

// 多个公共 CORS 代理,依次回退以提升美股(Yahoo)稳定性。
// 2026-06 实测:allorigins 最稳;corsproxy.io 已改为落地页不可用,放最后兜底;
// thingproxy 已停摆,不再列入(每次轮到都白等 8s 超时)。
// codetabs 必须 encodeURIComponent:裸传时上游 URL 的 & 后参数会被 codetabs 吞掉。
export const CORS_PROXIES: ((u: string) => string)[] = [
  (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u) => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(u)}`,
  (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
];

// 带超时的 fetch:公共代理常卡 10-20s,8s 未返回即放弃换下一个,避免整页无限转。
export async function fetchT(url: string, ms = 8000): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

// 通用:经公共 CORS 代理取纯文本(XML/RSS 等非 JSON 源)。
export async function fetchTextViaProxy(url: string, lang: Lang = getLang()): Promise<string> {
  let lastErr: any;
  for (const proxy of CORS_PROXIES) {
    try {
      const r = await fetchT(proxy(url));
      if (!r.ok) { lastErr = new Error(`proxy HTTP ${r.status}`); continue; }
      const t = await r.text();
      if (t && t.length > 50) return t;
      lastErr = new Error("empty body");
    } catch (e) { lastErr = e; }
  }
  throw new Error(translate(lang, "analysis.datasource.proxiesFailed", { reason: String(lastErr?.message || lastErr) }));
}

// 通用:经公共 CORS 代理取 JSON(给无 CORS 的源用,如 Yahoo search / SEC ticker 映射)。
export async function fetchViaProxy(url: string, lang: Lang = getLang()): Promise<any> {
  let lastErr: any;
  for (const proxy of CORS_PROXIES) {
    try {
      const r = await fetchT(proxy(url));
      if (!r.ok) { lastErr = new Error(`proxy HTTP ${r.status}`); continue; }
      const j = await r.json();
      if (j) return j;
    } catch (e) { lastErr = e; }
  }
  throw new Error(translate(lang, "analysis.datasource.proxiesFailed", { reason: String(lastErr?.message || lastErr) }));
}
