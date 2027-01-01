// screener 的文案。键按界面区块分组;加键时两种语言一起加。
const screener = {
  header: {
    title: "Daily screener · technical score ≥ {n}",
    tag: "S&P 500 + Nasdaq 100 · rule-based scores, no LLM",
  },
  index: { all: "All", sp500: "S&P 500", ndx100: "Nasdaq 100" },
  newHigh: "New high",
  rsMoves: {
    title: "RS movers",
    caption: "Over {n} trading days (since {date}) · percentile change ≥8 (↗ stronger, ↘ weaker)",
    partial: "{total} in total, showing the {up} biggest gains and {down} biggest drops",
  },
  near52: {
    title: "Near 52-week highs",
    caption: "Within 3% of the 52-week intraday high (George–Hwang momentum zone) · full-universe scan · RS shown alongside",
    partial: "{total} in total, showing {n}: new highs first, then the closest",
  },
  report: {
    label: "Today's stock-note summary:",
    note: "(also embedded in the daily Issue digest; pre-market and pre-close versions are in the same folder)",
    pending: "being generated",
  },
  error: { title: "Could not load today's screener list" },
  empty: {
    title: "No symbol scored {threshold} or above today",
    lead: "No list yet. One is generated after each US close (around 06:30 Beijing time the next day); you can also trigger it manually in GitHub Actions:",
    tail: ".",
  },
  stats: {
    date: "US trading day {date}",
    scanned: "Scanned {scanned}/{total}",
    hits: "{count} hits (≥{threshold})",
    liveAt: "Live prices {time}",
    liveUpdating: "Updating live prices…",
    frozen: "Prices as of generation",
  },
  table: {
    code: "Code", name: "Name", score: "Score", w52: "vs 52wH", verdict: "Verdict",
    price: "Price", chg: "Chg%", index: "Index", live: "live",
  },
  disclaimer: {
    scoresLead: "Scores are ",
    scoresStrong: "rule-based technical indicators",
    scoresRange: " (moving averages / RSI / MACD / Bollinger / 52-week position / 21-day momentum / volume ratio, range -100..100), ",
    adviceStrong: "for information only, not investment advice",
    tail: ". The daily list is also posted as a GitHub Issue (assigned to the repo owner, who gets a GitHub email). Source: Yahoo Finance · generated {time}.",
  },
};
export default screener;
