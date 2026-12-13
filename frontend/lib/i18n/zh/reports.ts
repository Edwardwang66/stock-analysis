import type { Shape } from "../shape";
import type reports from "../en/reports";

const zh: Shape<typeof reports> = {
  header: {
    title: "报告中心",
    tag: "OpenClaw 四类报告 · 最近 {n} 个交易日 · 即投即读(raw 直连)",
  },
  kinds: { intraday: "盘中滚动", close: "收盘前", summary: "收盘后汇总" },
  list: {
    scanning: "扫描报告中…",
    empty: "最近 {n} 个交易日没有任何报告投递。盘前(13:30 UTC)/收盘前(19:30 UTC)/收盘后由 OpenClaw 按 playbook 投递,缺投会被看门狗开 Issue 点名。",
    today: "今天",
    stats: "{chars} 字符 · {lines} 行",
  },
  disclaimer: {
    lead: "报告由 OpenClaw(Winter)按 playbook 投递,机器盘中流见 /desk;均为信息整理,",
    strong: "非投资建议",
    tail: "。",
  },
};
export default zh;
