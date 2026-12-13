// alerts 的文案。键按界面区块分组;加键时两种语言一起加。
const alerts = {
  header: {
    title: "Alerts",
    tag: "Price alerts · polled every 30s · overnight perp prices also trigger while the market is closed · stored on this device",
  },
  create: {
    title: "New alert",
    symbol: "Symbol, e.g. US:MU",
    target: "Target price",
    submit: "Add",
    hint: "Direction is automatic: a target below the current price alerts on a drop to it, a target above alerts on a breakout.",
  },
  list: {
    activeTitle: "Active ({n})",
    firedTitle: "Triggered ({n})",
    clearFired: "Clear triggered",
    empty: "No active alerts. Create one above or from any symbol page.",
    cols: { symbol: "Symbol", condition: "Condition", price: "Price", distance: "To target", status: "Status" },
    fired: "Triggered @{price} ({time})",
    watching: "Watching (incl. overnight)",
    remove: "Remove",
  },
  disclaimer: "Alerts are stored in this browser (localStorage) and do not sync across devices; they are only checked while a page is open. Not investment advice.",
};
export default alerts;
