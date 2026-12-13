import type { Shape } from "../shape";
import type portfolio from "../en/portfolio";

const zh: Shape<typeof portfolio> = {
  header: {
    title: "模拟持仓",
    tag: "本地存储 · 实时估值与首页同源 · 非真实账户",
    valuedAt: "估值更新 {time}({ago})",
  },
  add: {
    title: "添加持仓",
    symbol: "标的(如 US:AAPL)",
    qty: "数量",
    cost: "成本价",
    submit: "添加",
  },
  allocation: {
    title: "占比",
    caption: "按市值 · 跨币种未折算",
  },
  holdings: {
    title: "持仓明细",
    cols: {
      symbol: "标的", qty: "数量", cost: "成本价", price: "现价", value: "市值",
      pnl: "盈亏", pnlPct: "盈亏%", currency: "币种",
    },
    remove: "删除",
  },
  totals: {
    title: "合计(按币种)",
    toUsd: "折算 USD",
    toUsdLoading: "折算 USD(汇率加载中)",
    cols: { currency: "币种", value: "总市值", cost: "总成本", pnl: "总盈亏", ret: "收益率" },
    usdTotal: "≈ USD 合计",
    excluded: "(未含 {list})",
    noteConverted: "折算口径:{source} {date} 中间价;USDT 视为 ≈1 USD。仅供参考。",
    noteSeparate: "默认不跨币种合并(避免汇率口径误导);勾选「折算 USD」按 ECB 中间价估算。",
  },
  empty: "还没有持仓。在上方添加(支持美股/港股/A股/加密/指数,数量可小数)。数据只存在你的浏览器里。",
  disclaimer: "模拟持仓仅供学习与跟踪,非真实账户、非投资建议(Not financial advice)。",
};
export default zh;
