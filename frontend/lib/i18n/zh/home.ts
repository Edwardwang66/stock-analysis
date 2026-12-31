import type { Shape } from "../shape";
import type home from "../en/home";

const zh: Shape<typeof home> = {
  title: "多市场股票数据看板",
  marketLabel: "市场",
  tagline: "美股 · 港股 · A股 · 加密 · 实时行情 · 主力资金 · 非 LLM 技术分析",
  indices: {
    fngTitle: "加密恐惧贪婪指数(alternative.me)· 更新 {date}",
    fngLabel: "加密情绪",
  },
  live: { title: "盘中", all: "全部", move: "异动", high: "新高", low: "新低" },
  night: {
    movers: "夜盘异动",
    source: "较上一收盘 · HIP-3 永续",
    sp500: "标普",
    nasdaq100: "纳指100",
    perps: "夜盘永续:{items}(24h · Hyperliquid)· 个股卡片含 🌙 夜盘行",
  },
  alerts: {
    fired: "价格提醒触发:{items}",
    item: "{name} {op} {target}(现 {price})",
    dismiss: "知道了",
  },
  stale: {
    text: "情报 feed 数据已陈旧, 市场状态和选股结果可能滞后 —— 详见 {link}。行情卡片不受影响(实时拉取)。",
    textAsOf: "情报 feed 数据已陈旧(最新数据 {asof}), 市场状态和选股结果可能滞后 —— 详见 {link}。行情卡片不受影响(实时拉取)。",
    link: "情报看板",
  },
  notice: {
    freeSource: "美股 / 港股 / A股 的行情来自免费公开源(Edge 代理、盘中快照或公共代理),不稳定时可能较慢或失败(已渐进加载:先到先显示)。 加密为直连,秒开。",
  },
  stats: { up: "涨", down: "跌", avg: "均值" },
  toolbar: {
    loaded: "已加载 {loaded}/{total}",
    sortLabel: "卡片排序",
    sortDefault: "默认",
    sortGainers: "强势",
    sortLosers: "弱势",
    refreshing: "刷新中",
    refresh: "刷新行情",
    updated: "更新 {time}({ago})",
  },
  movers: { title: "今日强弱" },
  cloud: {
    title: "云端跟踪池({n})",
    collapse: "收起",
    expand: "展开",
    note: "每日个股解读覆盖 · 按涨跌排序",
    deskLink: "标签/行业/评分视图",
  },
  watchlist: {
    title: "我的自选",
    emptyTitle: "还没有自选",
    emptyHint: "在任意卡片或个股页点星标,就会出现在这里。自选只保存在这个浏览器里。",
    export: "导出备份",
    import: "导入",
    imported: "导入成功,新增 {n} 只自选",
    importFailed: "导入失败:{message}",
  },
  markets: { title: "各市场" },
  heatmap: { title: "涨跌热力图", label24h: "{label}(24h)" },
  quotes: {
    title: "行情卡片",
    count: "{n} 只",
    showAll: "展开全部 {n} 只",
    collapse: "收起",
    status: "市场状态:{status}(按交易时段、美股交易日历和最新成交推算)",
    noData: "暂时无数据",
    stillNoData: "仍无数据,稍后再试",
  },
  disclaimer: {
    sources: "数据来源:加密 = Binance(data-api.binance.vision)· 美/港/A股 = Yahoo Finance(经公共 CORS 代理,自动多代理回退)。",
    change: "加密涨跌为 {rolling},股票为 {prevClose}。",
    rolling: "24h 滚动",
    prevClose: "较上一交易日收盘",
    freeUse: "免费源仅供演示/自用,商用对外须更换授权数据源。",
    analysis: "本页所有分析为{nfa}。",
    nfa: "规则化技术指标 + 简化缠论(非投资建议 / Not financial advice)",
    chan: "缠论结构识别灵感来自 {tideview}(独立简化实现,非其代码)。",
    tideview: "观潮 TideView",
  },
};
export default zh;
