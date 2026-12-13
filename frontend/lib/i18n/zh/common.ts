import type { Shape } from "../shape";
import type common from "../en/common";

const zh: Shape<typeof common> = {
  nav: {
    aria: "站内导航",
    hotkey: "{label} · 快捷键 g {key}",
    home: "首页", desk: "总览", screener: "选股", tracker: "追踪", intel: "情报",
    reports: "报告", portfolio: "持仓", alerts: "告警", sources: "数据源", help: "帮助",
  },
  lang: { title: "语言" },
  tz: { title: "所有时间戳的显示时区", ET: "美东 ET", CN: "北京", LOCAL: "本地", UTC: "UTC" },
  time: { justNow: "刚刚", secondsAgo: "{n}秒前", minutesAgo: "{n}分钟前", hoursAgo: "{n}小时前" },
  notFound: {
    message: "页面不存在,常用入口:",
    board: "看板", desk: "总览", reports: "报告", tracker: "追踪", help: "功能地图",
  },
  terms: {
    bullish: "看多", bearish: "看空", neutral: "中性",
    strongBullish: "强烈看多", strongBearish: "强烈看空",
    overbought: "超买", oversold: "超卖",
    limitUp: "涨停", limitDown: "跌停", preMarket: "盘前", afterHours: "盘后",
  },
  state: { loading: "加载中…", empty: "暂无数据", failed: "加载失败" },
};
export default zh;
