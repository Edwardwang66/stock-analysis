import type { Shape } from "../shape";
import type symbol from "../en/symbol";

const zh: Shape<typeof symbol> = {
  doc: { site: "多市场股票数据看板" },
  nav: { label: "本页区块", chart: "图表", note: "AI 解读", verdict: "技术结论", chan: "缠论", flow: "资金流", fundamentals: "基本面", news: "资讯", indicators: "指标" },
  header: {
    back: "返回",
    nightTitle: "Hyperliquid 永续 {symbol} · 实证 corr 0.965 · 资金费率 {funding}",
    night: "夜盘 {price}",
    watching: "已自选",
    watch: "加入自选",
    dayRange: "今日 最高 {high} · 最低 {low}",
    h24Range: "24h 最高 {high} · 最低 {low}",
    prevClose: "昨收 {price}",
    source: "来源",
  },
  ext: {
    vsClose: "较今日收盘",
    vsPrevClose: "较昨收",
    noOvernight: "免费源无夜盘",
  },
  error: {
    load: "加载失败:{message}(请稍候刷新重试)",
    compare: "对比标的加载失败",
  },
  alert: {
    title: "价格提醒",
    target: "目标价",
    targetNow: "目标价(现 {price})",
    set: "设置",
    triggered: "{target}(已触发)",
    remove: "删除提醒",
    hint: "高于/低于目标价时通知(首页或提醒页打开时检查,约 30s 一轮)",
  },
  chart: {
    daily: "日线",
    weekly: "周线",
    hourly: "小时",
    intervalLabel: "K 线周期",
    rangeLabel: "时间范围",
    comparePlaceholder: "对比标的(如 US:MSFT)",
    clearCompare: "取消对比",
    exportCsv: "导出当前K线为 CSV",
    weekPivot: "周{level}",
    monthPivot: "月{level}",
  },
  peers: { title: "同行业 · {sector}" },
  analysis: {
    title: "技术分析结论(规则化,非 LLM)",
    score: "评分 {score} / [-100, 100]",
  },
  range52: {
    title: "52 周区间位置",
    fromHigh: "距 52 周高 {pct}%",
    nearHigh: "接近新高(动量学术上偏强)",
    low: "低 {price}",
    current: "当前 {price}",
    high: "高 {price}",
  },
  chan: {
    title: "缠论结构(简化版,非 LLM)",
    hint: "在上方 K 线点击「缠论结构」可叠加显示 笔 / 分型 / 中枢。算法:包含处理 → 分型 → 笔 → 中枢。",
    credit: "灵感来自 {link}(独立简化实现)。",
    creditName: "观潮 TideView",
  },
  indicators: {
    title: "关键指标",
    bbUpper: "布林上轨",
    bbLower: "布林下轨",
    return1m: "近1月%",
    return3m: "近3月%",
    high52w: "52周高",
    low52w: "52周低",
    volRatio: "量比(20)",
    volHigh: "放量",
    volLow: "缩量",
  },
  disclaimer: {
    text: "本页分析为规则化技术指标,{strong}(Not financial advice)。",
    strong: "仅供信息参考,不构成投资建议",
  },
};
export default zh;
