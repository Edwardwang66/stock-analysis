import type { Shape } from "../shape";
import type tracker from "../en/tracker";

const zh: Shape<typeof tracker> = {
  header: {
    title: "选股追踪",
    tag: "每日达标选股全量入库 = 当日持仓 · 逐日回看「选中后涨没涨」",
    valuedAt: "估值 {time}({ago})",
  },
  overall: {
    samples: "已估值样本 {n} 笔",
    winRate: "胜率 {pct}%",
    avg: "平均 {ret}%",
    note: "(自选中收盘价至今;最近 {n} 天自动估值,更早的逐日点「估值」)",
  },
  winrate: {
    pending: "选股胜率每个交易日收盘后重算(持有 1/5/20 个交易日 + 分数段),首份出炉后在此显示。",
    title: "选股胜率",
    captionHolding: "近 60 个交易日 ≥80 入选记录 {n} 条 · {date} 计算 · 收益=入选价→持有 N 个交易日后的收盘价;同一只连续入选按多条计",
    captionLegacy: "{date} 的旧口径数据(收益=选中价→现价,非固定持有期),等待下一次重算",
    cols: { group: "口径", samples: "样本", winRate: "胜率", avgRet: "平均收益", best: "最佳", worst: "最差" },
    rows: {
      hold: "持有 {n} 个交易日",
      legacy: "入库≥{n}天",
      band: "评分 {band}",
      bandHold5: "评分 {band}(持有 5 日)",
    },
    footnote: "每个交易日美股收盘后由 daily-digest 工作流从选股历史全量重算,回答「≥80 体系准不准、哪个分数段最值钱」。",
  },
  chan: {
    title: "缠论买卖点统计",
    caption: "全宇宙 {n} 只 · {date} · 每周六重算 · 买点胜=后涨,卖点胜=后跌 · {method}",
    methodRolling: "逐日滚动识别,信号当日收盘入场",
    methodLegacy: "旧口径:整段事后识别,胜率含未来信息",
    cols: {
      kind: "买卖点", samples: "样本",
      win5: "+5根胜率", avg5: "+5根均值", win20: "+20根胜率", avg20: "+20根均值",
    },
    kinds: {
      buy1: "一买(底背驰)", buy2: "二买", buy3: "三买",
      sell1: "一卖(顶背驰)", sell2: "二卖", sell3: "三卖",
    },
    active: "进行中信号(最近3根内):",
  },
  days: {
    errorTitle: "追踪记录加载失败",
    emptyTitle: "还没有追踪记录",
    emptyLead: "还没有追踪数据。daily-digest 工作流每个交易日美股收盘后把当日达标(现行 ≥80 分)选股全量入库,次日起这里按「当日持仓」逐日显示表现。也可在 GitHub Actions 手动触发",
    emptyTail: "。",
    subtitle: "美东交易日 · 持仓 {n} 只",
    latest: "最新",
    hits: "命中 {wins}/{n} · 平均",
    valuing: "估值中…",
    valueNow: "实时估值",
    pending: "待估值",
    showMore: "展开更早的 {n} 个交易日",
    cols: { code: "代码", name: "名称", score: "评分", pick: "选中价", now: "现价", ret: "收益" },
  },
  disclaimer: {
    lead: "「选中价」= 入选当日(美东交易日)收盘价;日期均为美东交易日;收益按实时价计算,未含交易成本。历史保留 60 个交易日,每日全量(≥阈值一只不落)。评分为规则化技术指标(v2 十因子),",
    strong: "仅供信息参考,不构成投资建议",
    tail: "(Not financial advice)。",
  },
};
export default zh;
