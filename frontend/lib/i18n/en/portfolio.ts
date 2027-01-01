// portfolio 的文案。键按界面区块分组;加键时两种语言一起加。
const portfolio = {
  header: {
    title: "Paper portfolio",
    tag: "Stored locally · live pricing from the same source as Home · not a real account",
    valuedAt: "Priced {time} ({ago})",
  },
  add: {
    title: "Add a holding",
    symbol: "Symbol, e.g. AAPL or HK:0700",
    qty: "Quantity",
    cost: "Cost price",
    submit: "Add",
    added: "Added {symbol} to holdings",
  },
  allocation: {
    title: "Allocation",
    caption: "By market value, in USD",
    rest: "{n} others {pct}%",
  },
  holdings: {
    title: "Holdings",
    cols: {
      symbol: "Symbol", qty: "Qty", cost: "Cost", price: "Price", value: "Value",
      pnl: "P&L", pnlPct: "P&L %", currency: "Currency",
    },
    remove: "Remove",
    removed: "Removed {symbol} from holdings",
  },
  totals: {
    title: "Totals (by currency)",
    toUsd: "Convert to USD",
    toUsdLoading: "Convert to USD (loading FX rates)",
    cols: { currency: "Currency", value: "Market value", cost: "Cost", pnl: "P&L", ret: "Return" },
    usdTotal: "≈ USD total",
    uncounted: "Holdings not counted here: {n} ({list}). No price, currency or exchange rate for them.",
    noteConverted: "Conversion basis: {source} {date} mid rates; GBp is pence (1/100 GBP) and USDT is treated as ≈1 USD. For reference only.",
    noteSeparate: "Currencies are not combined by default (to avoid misleading FX assumptions); tick “Convert to USD” for an estimate at ECB mid rates.",
  },
  emptyTitle: "No holdings yet",
  empty: "Add one above. US, HK and A-shares, crypto and indices are supported, and fractional quantities are fine. The data stays in your browser only.",
  disclaimer: "The paper portfolio is for learning and tracking only: not a real account, not investment advice.",
};
export default portfolio;
