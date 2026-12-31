// alerts 的文案。键按界面区块分组;加键时两种语言一起加。
const alerts = {
  header: {
    title: "Alerts",
    tag: "Price alerts · polled every 30s · overnight perp prices also trigger while the market is closed · stored on this device",
  },
  create: {
    title: "New alert",
    symbol: "Symbol, e.g. MU or HK:0700",
    target: "Target price",
    submit: "Add",
    checking: "Checking price…",
    added: "Alert added: {symbol} at {target}",
    noPrice: "Alert not saved: no price for {symbol} right now, so its direction is unknown. Check the symbol or try again later.",
    hint: "Direction is automatic: a target below the current price alerts on a drop to it, a target above alerts on a breakout. While the market is closed, the overnight perp price (if there is one) counts as the current price.",
  },
  list: {
    activeTitle: "Active ({n})",
    firedTitle: "Triggered ({n})",
    clearFired: "Clear triggered",
    empty: "No active alerts",
    emptyHint: "Create one above, or from the price-alert bar on any symbol page.",
    removed: "Removed the {symbol} alert",
    cleared: "Cleared {n} triggered alerts",
    cols: { symbol: "Symbol", condition: "Condition", price: "Price", distance: "To target", status: "Status" },
    fired: "Triggered @{price} ({time})",
    watching: "Watching",
    watchingNight: "Watching (overnight price)",
    remove: "Remove",
  },
  disclaimer: "Alerts are stored in this browser (localStorage) and do not sync across devices; they are only checked while a page is open. Not investment advice.",
};
export default alerts;
