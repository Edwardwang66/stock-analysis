import type { Shape } from "../shape";
import type help from "../en/help";

const zh: Shape<typeof help> = {
  page: {
    heading: "功能地图",
    tagline: "全站能力一页速查 · 口径细节见 docs/methodology.md",
    open: "打开 →",
    team: "数据由仓库里的 GitHub Actions 定时任务生成,写到 data 与 live 分支;个股解读与盘前、收盘前简报在配置了模型密钥时由模型撰写叙述部分,数字都来自代码整理的数据。",
    disclaimerLead: "全部数据与分析",
    disclaimerStrong: "仅供信息参考,非投资建议",
    disclaimerTail: "。",
  },
  home: {
    title: "首页 · 多市场看板",
    tickers: {
      name: "每市场代表票",
      desc: "美股50/A股49/港股50/加密25/日20/韩15/德15/英15,「全部」视图里每个市场显示最强与最弱的瓦片和 4 张卡,单一市场显示 8 张卡,都可以展开。手机上没有「全部」,一次只看一个市场,热力图先显示最强与最弱的瓦片",
    },
    indices: {
      name: "指数条 + 30天迷你走势",
      desc: "9 大指数;美股闭市时自动追加标普/纳指/道指期货卡",
    },
    overnight: {
      name: "🌙 夜盘体系",
      desc: "闭市时:卡片夜盘行(隐含高低开)、热力图夜盘上色、夜盘异动行",
    },
    pool: {
      name: "云端跟踪池",
      desc: "feed/watchlist.json 的跟踪池(每日个股解读的覆盖对象),默认收起,点「展开」变成热力图",
    },
    lang: {
      name: "设置",
      desc: "语言、时区、浅色或深色外观、涨跌配色(绿涨或红涨)集中在一个面板;桌面从侧栏打开,手机从顶栏打开",
    },
    nav: {
      name: "导航、搜索与快捷键",
      desc: "桌面是侧栏,手机是底部标签栏。任何页面按 Cmd+K、Ctrl+K 或 / 打开搜索:可搜标的(中文名、英文名或代码,AAPL 不带 US: 也行)、页面和操作;先按 g 再按 h/d/s/t/i/r/p/a/o/? 直达对应页",
    },
    state: {
      name: "视图可以刷新和分享",
      desc: "市场、筛选、排序、K 线周期、区间和叠加指标都写在地址栏里:刷新后保持原样,复制链接给别人打开的是同一个视图;个股页还会记住图表设置,换一只股票时沿用",
    },
  },
  desk: {
    title: "总览 /desk · 一页作战台",
    brief: {
      name: "📌 今日要点",
      desc: "期货/亚洲异动、自选隔夜跳空(永续较正股上一收盘)、自选缠论信号(带信号日)、≥80 名单进出、🚀领涨且加速、盘前简报的开头",
    },
    intraday: {
      name: "⚡ 盘中流",
      desc: "5 分钟盘中快照(心跳工作流自续链生成,watchdog 兜底),来源徽章显示由谁生成",
    },
    openclaw: {
      name: "🤖 最近简报",
      desc: "盘前与收盘前简报的状态,当天还没有时给出最近一份的日期 + 盘前要素行(期货/亚洲/BTC)",
    },
    overnight: {
      name: "🌙 24/7 夜盘代理",
      desc: "Hyperliquid 永续:个股(6 组实证平均相关 0.965)、未上市公司(隐含估值)、商品、加密情绪;美股开盘后另列隔夜跳空收回了多少",
    },
    volatile: {
      name: "🔥 高波动榜 / ☯ 缠论进行中",
      desc: "盘中事件近 7 天累计(live 分支);最近 3 根日线内的买卖点信号,每个交易日更新,自选池的在前",
    },
    rrg: {
      name: "📡 轮动象限(RRG)",
      desc: "RS分位×63日动量四象限,▲▼=动量加速/减速,⭐金🦅青80+绿",
    },
    table: {
      name: "主表",
      desc: "标签(⭐自选/🦅SALP/评分档)+行业+评分+RS(7日迁移↗↘)+夜盘列(闭市)+AI 状态。用标签池和行业菜单筛选;点「评分」「RS」「当日」表头排序(降序、升序、回到默认);默认显示前 30 行;页面顶部的目录可以跳到各区块",
    },
  },
  symbol: {
    title: "个股页 /symbol",
    radar: {
      name: "📡 信号雷达",
      desc: "一行秒读:九转/RS/52周/SuperTrend/缠论/Squeeze/AVWAP/夜盘 + 多空计票",
    },
    chart: {
      name: "K线十件套",
      desc: "MA·九转·SuperTrend·周Pivot·☯缠论(笔/中枢/买卖点)·AVWAP双锚·Squeeze·斐波·一目·VSA,用图表下方的标签开关,选择会被记住",
    },
    chan: {
      name: "☯ 缠论结构面板",
      desc: "当前笔/中枢位置/背驰度(原文24课口径+确认三件套)/买卖点历史表(事后+5/+20根)",
    },
    ai: {
      name: "🤖 AI 解读",
      desc: "每日个股解读:多空逻辑/财报/新闻/风险 + 方法论徽章 + 📊基本面层(SEC 财报)+ 态度轨迹 ▲●▼;移出自选池的不再更新,标为旧解读并写明日期",
    },
    compare: {
      name: "对比叠加 / CSV 导出 / 盘前盘后",
      desc: "百分比模式对比任意标的;K线一键导出",
    },
  },
  tracker: {
    title: "追踪 /tracker · 体系验证",
    picks: {
      name: "当日持仓回看",
      desc: "每天 ≥80 全量入库,逐日「选中后涨没涨」,实时估值",
    },
    winRate: {
      name: "🏆 周度胜率报告",
      desc: "近 60 个交易日的入选记录:持有 1/5/20 个交易日的胜率 + 分数段(每个交易日重算)",
    },
    chanStats: {
      name: "☯ 缠论买卖点统计",
      desc: "全宇宙真回测:各类买卖点 +5/+20 根胜率(每周六重算);进行中信号清单每个交易日更新",
    },
  },
  reports: {
    title: "报告中心 /reports + 告警 /alerts",
    read: {
      name: "四类报告站内读",
      desc: "最近 5 个交易日的盘前、盘中滚动、收盘前、收盘后报告:左边是列表,右边是正文,排成标题和列表。手机上先看列表,点开后单独显示一篇",
    },
    alerts: {
      name: "价格提醒",
      desc: "突破/跌破自动方向,30s 轮询,闭市时夜盘永续价也触发。代码写 AAPL 或 US:AAPL 都可以;删除后可以在提示里撤销",
    },
  },
  intel: {
    title: "情报 /intel + 选股 /screener + 数据源 /sources",
    quant: {
      name: "市场情报(例行报告)",
      desc: "市场状态/因子工厂/研究简报/健康审计/Hyperliquid 持仓面/13F 持仓",
    },
    screener: {
      name: "每日选股",
      desc: "标普500∪纳指100 全扫描,v2 十因子 ≥80,RS/距52周高列,🏔 52周新高接近榜",
    },
    pipeline: {
      name: "链路状态",
      desc: "每个数据端口的来源/新鲜度/降级链",
    },
  },
  automation: {
    title: "自动化(GitHub Actions 定时,你不用做任何事;时间均为 UTC)",
    intraday: {
      name: "盘中 5 分钟机器报告",
      desc: "工作日 00:00-21:59 UTC:心跳工作流每 5 分钟生成快照推到 live 分支,同时累计事件热度榜;断流时 watchdog 补跑",
    },
    premarket: {
      name: "12:40 盘前要素包",
      desc: "期货/亚欧/隔夜加密/昨日异动 → /desk 今日要点;12:55 与 19:45 UTC 生成盘前、收盘前简报",
    },
    screener: {
      name: "22:30 选股 · 22:50 个股解读",
      desc: "标普500∪纳指100 全扫描 ≥80 入池,当日 Issue 只保留一张;随后按当天收盘为全池写个股解读(配置模型密钥后由模型撰写叙述,否则为规则版)",
    },
    digest: {
      name: "日报 Issue(23:30,个股解读写完后)",
      desc: "选股入库 /tracker、昨日表现、自选异动、缠论信号;旧日报自动关闭",
    },
    snapshot: {
      name: "市场快照 / 缠论统计 / 13F",
      desc: "工作日两次指数+FNG+BTC 历史;每周六缠论买卖点全宇宙统计;周一/四查 SA LP 新 13F",
    },
    hyperliquid: {
      name: "每 2h Hyperliquid 快照",
      desc: "永续资金费/OI/跨所错位、HIP-3 合成美股与 Pre-IPO 历史,周末照跑",
    },
    audit: {
      name: "09:00 / 21:00 feed 审计",
      desc: "实效性 + 连贯性审计 → /intel 健康面板与 feed/health.json;critical 开 Issue,恢复自动关闭",
    },
  },
};
export default zh;
