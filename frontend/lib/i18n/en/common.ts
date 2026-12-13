// 各页面共用的文案:导航、语言与时区切换、通用状态词、看多看空等术语。
const common = {
  nav: {
    aria: "Site navigation",
    hotkey: "{label} · shortcut g {key}",
    home: "Home", desk: "Desk", screener: "Screener", tracker: "Tracker", intel: "Intel",
    reports: "Reports", portfolio: "Portfolio", alerts: "Alerts", sources: "Sources", help: "Help",
  },
  lang: { title: "Language" },
  tz: { title: "Time zone for all timestamps", ET: "ET", CN: "Beijing", LOCAL: "Local", UTC: "UTC" },
  time: { justNow: "just now", secondsAgo: "{n}s ago", minutesAgo: "{n}m ago", hoursAgo: "{n}h ago" },
  notFound: {
    message: "This page does not exist. Try one of these:",
    board: "Markets", desk: "Desk", reports: "Reports", tracker: "Tracker", help: "Feature map",
  },
  terms: {
    bullish: "Bullish", bearish: "Bearish", neutral: "Neutral",
    strongBullish: "Strong bullish", strongBearish: "Strong bearish",
    overbought: "Overbought", oversold: "Oversold",
    limitUp: "Limit up", limitDown: "Limit down", preMarket: "Pre-market", afterHours: "After hours",
  },
  state: { loading: "Loading…", empty: "No data", failed: "Failed to load" },
};
export default common;
