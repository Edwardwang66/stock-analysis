import type { Shape } from "../shape";
import type reports from "../en/reports";

const zh: Shape<typeof reports> = {
  header: {
    title: "报告中心",
    tag: "盘前与收盘前简报、当日个股汇总 · 最近 {n} 个交易日 · 生成即可读(raw 直连)",
  },
  kinds: { intraday: "盘中滚动", close: "收盘前", summary: "收盘后汇总" },
  list: {
    scanning: "扫描报告中…",
    emptyTitle: "还没有报告",
    empty: "最近 {n} 个交易日没有任何报告。盘前简报 12:55 UTC、收盘前简报 19:45 UTC、当日个股汇总 01:00 UTC 由定时任务生成。",
    today: "今天",
    label: "按日期排列的报告",
    all: "全部报告",
    lines: "{lines} 行",
    stats: "{chars} 字符 · {lines} 行",
  },
  disclaimer: {
    lead: "报告由定时任务生成(数据由代码整理,解读可能由模型撰写),盘中快照见 /desk;均为信息整理,",
    strong: "非投资建议",
    tail: "。",
  },
};
export default zh;
