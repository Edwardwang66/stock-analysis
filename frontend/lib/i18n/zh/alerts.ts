import type { Shape } from "../shape";
import type alerts from "../en/alerts";

const zh: Shape<typeof alerts> = {
  header: {
    title: "告警中心",
    tag: "价格提醒 · 30s 轮询 · 闭市时夜盘永续价也触发 · 数据存本机",
  },
  create: {
    title: "新建提醒",
    symbol: "代码,如 MU 或 HK:0700",
    target: "目标价",
    submit: "添加",
    checking: "取现价中…",
    added: "已添加提醒:{symbol} @ {target}",
    noPrice: "提醒没有保存:取不到 {symbol} 的现价,定不了方向。请核对代码,或稍后再试。",
    hint: "方向自动:目标低于现价=跌破提醒,高于=突破提醒。闭市时有夜盘永续价的,以夜盘价为现价。",
  },
  list: {
    activeTitle: "监控中({n})",
    firedTitle: "已触发({n})",
    clearFired: "清空已触发",
    empty: "暂无监控中的提醒",
    emptyHint: "在上方新建,或在任意个股页的价格提醒栏新建。",
    removed: "已删除 {symbol} 的提醒",
    cleared: "已清空 {n} 条已触发的提醒",
    cols: { symbol: "标的", condition: "条件", price: "现价", distance: "距目标", status: "状态" },
    fired: "已触发 @{price}({time})",
    watching: "监控中",
    watchingNight: "监控中(按夜盘价)",
    remove: "删除",
  },
  disclaimer: "提醒存于浏览器本机(localStorage),换设备不同步;页面开着才会轮询触发。非投资建议。",
};
export default zh;
