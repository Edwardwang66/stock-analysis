import type { Shape } from "../shape";
import type common from "../en/common";

const zh: Shape<typeof common> = {
  nav: {
    aria: "站内导航",
    hotkey: "{label} · 快捷键 g {key}",
    home: "首页", desk: "总览", screener: "选股", tracker: "追踪", intel: "情报",
    reports: "报告", portfolio: "持仓", alerts: "告警", sources: "数据源", help: "帮助",
  },
  navGroup: { markets: "行情", research: "研究", personal: "我的", system: "系统" },
  shell: {
    brand: "工作台",
    skip: "跳到正文",
    dismiss: "关闭提示",
    close: "关闭",
    more: "更多",
    allPages: "全部页面",
    settings: "设置",
    search: {
      open: "搜索",
      placeholder: "搜索标的、页面、操作",
      input: "输入代码、公司名或页面名",
      symbols: "标的",
      pages: "页面",
      actions: "操作",
      searching: "搜索中…",
      none: "没有找到「{q}」。",
      noneHint: "可以试试代码(AAPL、600519、0700)、公司名或页面名。",
      openTicker: "打开 {symbol}",
      hintNavigate: "移动",
      hintSelect: "打开",
      hintClose: "关闭",
    },
    action: {
      toEnglish: "界面语言切换为 English",
      toChinese: "界面语言切换为中文",
      themeLight: "使用浅色主题",
      themeDark: "使用深色主题",
      themeSystem: "主题跟随系统",
      openSettings: "打开设置",
    },
    setting: {
      language: "语言",
      timezone: "时区",
      timezoneHint: "全站的时间戳都按这个时区显示。",
      theme: "外观",
      themeSystem: "跟随系统", themeLight: "浅色", themeDark: "深色",
      updown: "涨跌配色",
      greenUp: "绿涨红跌", redUp: "红涨绿跌",
      updownHint: "绿涨红跌是美股的习惯;红涨绿跌是 A 股、日本、韩国的习惯。",
      shortcuts: "键盘:{search} 搜索 · 先按 g 再按字母跳转页面 · 完整列表见帮助页。",
    },
  },
  form: {
    symbolResolved: "将使用 {symbol}",
    symbolUnknown: "认不出这个代码。可以写 AAPL、600519、0700、BTCUSDT,或带上市场前缀,如 JP:7203。",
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
  state: {
    loading: "加载中…", empty: "暂无数据", failed: "加载失败", retry: "重试",
    failedHint: "数据源没有响应,可能是暂时的。",
    undo: "撤销",
  },
};
export default zh;
