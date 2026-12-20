// tracker 的文案。键按界面区块分组;加键时两种语言一起加。
const tracker = {
  header: {
    title: "Pick tracker",
    tag: "Every pick that clears the bar is logged as that day's book · check day by day how the picks did afterwards",
    valuedAt: "Priced {time} ({ago})",
  },
  overall: {
    samples: "{n} priced picks",
    winRate: "Win rate {pct}%",
    avg: "Avg {ret}%",
    note: "(from the pick-day close to now; the latest {n} days are priced automatically, older days when you click “Price now”)",
  },
  winrate: {
    pending: "Pick win rates are recomputed after each trading day's close (1/5/20-day holds, plus score bands) and show up here once the first run lands.",
    title: "Pick win rate",
    captionHolding: "{n} picks scoring ≥80 over the last 60 trading days · computed {date} · return = pick price → close after holding N trading days; a stock picked on consecutive days counts once per day",
    captionLegacy: "Legacy data from {date} (return = pick price → current price, no fixed holding period); waiting for the next recompute",
    cols: { group: "Group", samples: "Samples", winRate: "Win rate", avgRet: "Avg return", best: "Best", worst: "Worst" },
    rows: {
      hold: "{n}-day hold",
      legacy: "Logged ≥{n}d ago",
      band: "Score {band}",
      bandHold5: "Score {band} (5-day hold)",
    },
    footnote: "Recomputed in full from the pick history by the daily-digest workflow after each US close. It answers two questions: does the ≥80 system work, and which score band pays best?",
  },
  chan: {
    title: "Chan theory buy/sell point stats",
    caption: "Universe of {n} stocks · {date} · recomputed every Saturday · a buy point wins if price rises afterwards, a sell point if it falls · {method}",
    methodRolling: "identified day by day on a rolling basis, entry at the signal day's close",
    methodLegacy: "legacy method: identified in hindsight over the whole series, so win rates include look-ahead",
    cols: {
      kind: "Signal", samples: "Samples",
      win5: "+5 bars win rate", avg5: "+5 bars avg", win20: "+20 bars win rate", avg20: "+20 bars avg",
    },
    kinds: {
      buy1: "1st buy (bottom divergence)", buy2: "2nd buy", buy3: "3rd buy",
      sell1: "1st sell (top divergence)", sell2: "2nd sell", sell3: "3rd sell",
    },
    active: "Live signals (within the last 3 bars):",
  },
  days: {
    errorTitle: "Could not load the tracking history",
    emptyTitle: "No picks tracked yet",
    emptyLead: "No tracking data yet. After each US close the daily-digest workflow logs every pick that clears the bar (currently score ≥80); from the next day this page shows each day's book and how it has done. You can also trigger it manually in GitHub Actions:",
    emptyTail: ".",
    subtitle: "US trading day (ET) · {n} picks",
    latest: "Latest",
    hits: "Winners {wins}/{n} · avg",
    valuing: "Pricing…",
    valueNow: "Price now",
    pending: "Not priced",
    showMore: "Show {n} earlier trading days",
    cols: { code: "Code", name: "Name", score: "Score", pick: "Pick", now: "Now", ret: "Ret" },
  },
  disclaimer: {
    lead: "“Pick” is the close on the pick day (a US trading day, ET); all dates are US trading days; returns use live prices and exclude trading costs. History keeps 60 trading days, and every pick at or above the threshold is logged each day. Scores are rule-based technical indicators (v2, ten factors), ",
    strong: "for information only, not investment advice",
    tail: ".",
  },
};
export default tracker;
