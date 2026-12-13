import type { Shape } from "../shape";
import type alerts from "../en/alerts";

const zh: Shape<typeof alerts> = {
  header: {
    title: "告警中心",
    tag: "价格提醒 · 30s 轮询 · 闭市时夜盘永续价也触发 · 数据存本机",
  },
  create: {
    title: "新建提醒",
    symbol: "代码,如 US:MU",
    target: "目标价",
    submit: "添加",
    hint: "方向自动:目标低于现价=跌破提醒,高于=突破提醒。",
  },
  list: {
    activeTitle: "监控中({n})",
    firedTitle: "已触发({n})",
    clearFired: "清空已触发",
    empty: "暂无监控中的提醒。个股页与上方均可新建。",
    cols: { symbol: "标的", condition: "条件", price: "现价", distance: "距目标", status: "状态" },
    fired: "已触发 @{price}({time})",
    watching: "监控中(含夜盘)",
    remove: "删除",
  },
  disclaimer: "提醒存于浏览器本机(localStorage),换设备不同步;页面开着才会轮询触发。非投资建议。",
};
export default zh;
