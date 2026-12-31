import type { Shape } from "../shape";
import type sources from "../en/sources";

const zh: Shape<typeof sources> = {
  header: { title: "🔌 免费数据源接入", tested: "(2026-06 实测)" },
  status: { live: "已接入", available: "可接入", unavailable: "不可用" },
  method: {
    title: "取数方式",
    body: "没有后端:行情全部在浏览器里获取。股票与指数依次尝试自有 Edge 代理、盘中快照(每 5 分钟)、公共 CORS 代理;加密直连交易所。美股财报由每日解读任务从 SEC companyfacts 取好,随个股解读写进 feed(financials 字段);基金持仓由 13F 任务从 SEC 取。浏览器不访问 SEC。",
  },
  crypto: {
    title: "实时演示 · BTC 跨交易所聚合报价(多源并发)",
    failed: "失败:{err}",
    spread: "各所最大价差 {pct}%（价差越小说明报价越一致;免费 key-free 源即可交叉校验)。",
  },
  fx: {
    title: "实时演示 · 外汇汇率(1 USD =)",
    asOf: "{date} · 来源 {source}",
    loading: "加载汇率…",
  },
  table: {
    title: "数据源登记表",
    status: "状态", source: "数据源", provides: "提供", market: "市场",
    cors: "浏览器直连", key: "Key", note: "备注",
  },
  market: {
    crypto: "加密", us: "美股", cn: "A股", fx: "外汇", all: "全市场",
    usHkCn: "美·港·A", cnHkUs: "A·港·美", usFx: "美·外汇",
  },
  keyKind: { none: "无", free: "免费key" },
  errors: {
    title: "🐞 前端错误日志(本机)",
    clear: "清空",
    empty: "无记录(window.onerror / unhandledrejection 自动采集,只存本机,最多 50 条)。",
  },
  disclaimer: {
    lead: "以上均为",
    free: "免费 / 无 key 或免费 key",
    mid: " 公开源,",
    demoOnly: "仅供演示/自用",
    tail: ";商用对外重分发须更换授权数据源(见仓库 docs/compliance.md)。 「浏览器直连 ❌」者经代理访问,或由定时任务抓取。本页所有数据为信息参考,非投资建议。",
  },
  catalog: {
    binance: {
      provides: "加密 行情 / K线 / 逐笔 / 盘口",
      note: "真实逐笔(aggTrades,最近 1000 笔)+ 盘口(depth)→ 按单子大小分的资金流、买卖盘",
    },
    yahooChart: {
      provides: "美/港/A股 行情 + K线(含分钟)",
      note: "无 CORS:浏览器先走自有 Edge 代理,再走公共代理(allorigins 优先);定时任务直接读取",
    },
    secEdgar: {
      provides: "美股财报(营收/净利/资产…)、基金 13F 持仓",
      note: "官方 companyfacts 与 13F 申报,只由定时任务抓取、写进 feed",
    },
    frankfurter: { provides: "外汇汇率", note: "欧洲央行参考汇率;回退 open.er-api" },
    okx: { provides: "加密 跨所报价", note: "跨交易所校验" },
    coinbase: { provides: "加密 跨所报价", note: "v2/prices spot" },
    coinPaprika: { provides: "加密 报价 / 市值", note: "含市值/供应量" },
    openErApi: { provides: "外汇汇率(备用)", note: "Frankfurter 失败时回退" },
    coinGecko: {
      provides: "加密 价格/市值/历史/全局",
      note: "限频 ~10-30/分;含 /global、/trending",
    },
    yahooSearch: { provides: "代码联想 / 行业 / 新闻", note: "搜索框联想经公共代理;解读任务直接读取行业与新闻" },
    yahooSpark: { provides: "多标的迷你走势", note: "轻量批量 sparkline" },
    kraken: { provides: "加密 行情 / OHLC", note: "浏览器可直连(2026-12-31 实测),目前没有用到" },
    alphaVantage: {
      provides: "美股/外汇/基本面",
      note: "免费 25/日;demo key 仅 IBM 等",
    },
    finnhub: { provides: "美股 实时/基本面/新闻", note: "免费 60/分,CORS OK" },
    sina: {
      provides: "A/港/美股 实时(GBK)",
      note: "需 Referer + GBK 解码,仅服务端可用",
    },
    tencent: {
      provides: "A股 实时 + 5档盘口",
      note: "含买卖5档,仅服务端可用;GBK",
    },
    eastmoney: {
      provides: "A股 实时 + 真·资金流",
      note: "本环境 502/网络策略拦截;境内部署可用",
    },
    corsproxy: {
      provides: "CORS 代理",
      note: "已改为落地页,失效;改用 allorigins/codetabs",
    },
    stooq: { provides: "全球 EOD", note: "加了 JS 反爬挑战页" },
    coinCap: { provides: "加密 行情", note: "改为反爬/需 key" },
    binanceMain: {
      provides: "加密 行情",
      note: "Binance 本体;451 地域封;用 data-api.binance.vision",
    },
  },
};
export default zh;
