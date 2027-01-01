import type { Shape } from "../shape";
import type screener from "../en/screener";

const zh: Shape<typeof screener> = {
  header: {
    title: "每日选股 · 技术评分 ≥ {n}",
    tag: "标普500 + 纳指100 · 非 LLM 规则化评分",
  },
  index: { all: "全部", sp500: "标普500", ndx100: "纳指100" },
  newHigh: "新高",
  rsMoves: {
    title: "RS 迁移榜",
    caption: "近 {n} 个交易日(对比 {date})· 分位变化 ≥8(↗变强 ↘变弱)",
    partial: "共 {total} 只,列出升幅前 {up} 与降幅前 {down}",
  },
  near52: {
    title: "52周新高接近榜",
    caption: "距 52 周盘中最高 ≤3%(George-Hwang 动量区)· 全宇宙扫描 · RS 同显",
    partial: "共 {total} 只,列出 {n} 只(当日新高在前,其余从近到远)",
  },
  report: {
    label: "当日个股解读汇总:",
    note: "(同步嵌入每日 Issue 日报;盘前/收盘前版本同目录)",
    pending: "生成中",
  },
  error: { title: "今日选股清单加载失败" },
  empty: {
    title: "今天没有评分达到 {threshold} 的标的",
    lead: "暂无清单。每个交易日美股收盘后(约北京时间次日 06:30)自动生成;也可在 GitHub Actions 手动触发",
    tail: "。",
  },
  stats: {
    date: "美东交易日 {date}",
    scanned: "扫描 {scanned}/{total}",
    hits: "命中 {count} 只(≥{threshold})",
    liveAt: "实时价 {time}",
    liveUpdating: "实时价更新中…",
    frozen: "价格为生成时数据",
  },
  table: {
    code: "代码", name: "名称", score: "评分", w52: "距52周高", verdict: "结论",
    price: "价格", chg: "涨跌%", index: "指数", live: "实时",
  },
  disclaimer: {
    scoresLead: "评分为",
    scoresStrong: "规则化技术指标",
    scoresRange: "(均线/RSI/MACD/布林/52 周位置/21 日动量/量比,范围 -100..100),",
    adviceStrong: "仅供信息参考,不构成投资建议",
    tail: "(Not financial advice)。每日清单同时通过 GitHub Issue 推送(已指派给仓库所有者,GitHub 邮件通知)。数据源 Yahoo Finance · 生成 {time}。",
  },
};
export default zh;
