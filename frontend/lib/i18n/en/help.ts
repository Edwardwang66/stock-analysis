// help 的文案。键按界面区块分组;加键时两种语言一起加。
// page 是页头页脚;其余每组是功能地图的一节:title 为节标题,其下每项有 name(左栏)与 desc(右栏)。
const help = {
  page: {
    heading: "❓ Feature map",
    tagline: "Everything the site does on one page · method details in docs/methodology.md",
    open: "Open →",
    team: "Maintained by three agents working together: Claude on the dashboard side (development) · Winter / OpenClaw (daily analysis delivery + intraday loop + local data store) · Cycle Claude (quant engine).",
    disclaimerLead: "All data and analysis are ",
    disclaimerStrong: "for information only, not investment advice",
    disclaimerTail: ".",
  },
  home: {
    title: "📈 Home · multi-market board",
    tickers: {
      name: "Tickers per market",
      desc: "US 50 / A-shares 49 / HK 50 / crypto 25 / Japan 20 / Korea 15 / Germany 15 / UK 15; each group shows 12 cards by default and can be expanded",
    },
    indices: {
      name: "Index strip + 30-day sparklines",
      desc: "9 major indices; S&P / Nasdaq / Dow futures cards are added automatically while the US market is closed",
    },
    overnight: {
      name: "🌙 Overnight view",
      desc: "While closed: an overnight line on each card (implied gap up / down), overnight colouring on the heatmap, and an overnight movers row",
    },
    pool: {
      name: "Cloud tracking pool",
      desc: "The pool in feed/watchlist.json (what OpenClaw analyses in full every day); collapsed by default, ▼ expands it into a heatmap",
    },
    lang: {
      name: "Language switch",
      desc: "EN / Chinese toggle at top right; 330 bilingual names; the search box suggests by Chinese name, English name or ticker",
    },
    nav: {
      name: "Navigation & shortcuts",
      desc: "The same set of links at the top of every page (current page highlighted); press g, then h/d/s/t/i/r/p/a/o/? to jump to a page",
    },
  },
  desk: {
    title: "📋 Desk /desk · everything on one page",
    brief: {
      name: "📌 Today's brief",
      desc: "Futures / Asia moves, overnight movers in your watchlist, Chan signals on your watchlist, entries and exits of the ≥80 list, 🚀 leaders that are accelerating, Winter's pre-market view",
    },
    intraday: {
      name: "⚡ Intraday feed",
      desc: "5-minute machine reports (three layers of cover: Winter loop → self-renewing Actions chain); source badge: Winter on duty / backup covering",
    },
    openclaw: {
      name: "🤖 OpenClaw cadence",
      desc: "Status of the three reports (pre-market / intraday rolling / pre-close) + a pre-market factors line (futures / Asia / BTC)",
    },
    overnight: {
      name: "🌙 24/7 overnight proxy",
      desc: "Hyperliquid perps: US single stocks (measured corr 0.965), pre-IPO (SpaceX / Anthropic / OpenAI), commodities, crypto sentiment",
    },
    volatile: {
      name: "🔥 High-volatility list / ☯ Active Chan signals",
      desc: "7-day event aggregate from Winter PG; buy/sell-point signals within the last 3 bars",
    },
    rrg: {
      name: "📡 Rotation quadrants (RRG)",
      desc: "Four quadrants of RS percentile × 63-day momentum; ▲▼ = momentum speeding up / slowing down; ⭐ gold, 🦅 cyan, 80+ green",
    },
    table: {
      name: "Main table",
      desc: "Tags (⭐ watchlist / 🦅 SALP / score tier) + sector + score + RS (7-day shift ↗↘) + overnight column (while closed) + AI status; filter and sort on any of them",
    },
  },
  symbol: {
    title: "📄 Symbol page /symbol",
    radar: {
      name: "📡 Signal radar",
      desc: "One line to scan: TD Sequential / RS / 52-week / SuperTrend / Chan / Squeeze / AVWAP / overnight + a bull-bear tally",
    },
    chart: {
      name: "Ten chart overlays",
      desc: "MA · TD Sequential · SuperTrend · weekly pivots · ☯ Chan (strokes / pivot zones / buy-sell points) · dual-anchor AVWAP · Squeeze · Fibonacci · Ichimoku · VSA; each one toggles on the chart instantly",
    },
    chan: {
      name: "☯ Chan structure panel",
      desc: "Current stroke / position against the pivot zone / divergence strength (per lesson 24 of the original text + three confirmations) / history of buy-sell points (outcome after +5 / +20 bars)",
    },
    ai: {
      name: "🤖 AI notes",
      desc: "Delivered daily by Winter: bull and bear case / earnings / news / risks + methodology badges + 📊 fundamentals layer (Codex plugin) + stance history ▲●▼",
    },
    compare: {
      name: "Compare overlay / CSV export / extended hours",
      desc: "Compare against any ticker in percent mode; export the candles in one click",
    },
  },
  tracker: {
    title: "🎯 Tracker /tracker · validating the system",
    picks: {
      name: "Daily picks review",
      desc: "Every ≥80 pick is recorded each day; day by day, \"did it rise after being picked\", valued live",
    },
    winRate: {
      name: "🏆 Weekly win-rate report",
      desc: "Full pick history from Winter PG: d1 / d5 / d20 windows + score bands (automatic on Fridays)",
    },
    chanStats: {
      name: "☯ Chan buy-sell point stats",
      desc: "A real backtest over the whole universe: win rate at +5 / +20 bars for each point type, plus the list of active signals (recomputed every Saturday)",
    },
  },
  reports: {
    title: "📜 Reports /reports + ⏰ Alerts /alerts",
    read: {
      name: "Four report types, read on site",
      desc: "Pre-market / intraday rolling / pre-close / post-close; delivery status ✅/— for the last 5 trading days",
    },
    alerts: {
      name: "Price alerts",
      desc: "Direction (break above / below) is picked automatically; polls every 30s; overnight perp prices also trigger while the market is closed",
    },
  },
  intel: {
    title: "🛰️ Intel /intel + 📊 Screener /screener + 🔌 Sources /sources",
    quant: {
      name: "Quant engine (Cycle track)",
      desc: "Residual stat-arb equity curve / final holdout check / factor factory / PBO study / health audit / Hyperliquid positioning",
    },
    screener: {
      name: "Daily screener",
      desc: "Full scan of S&P 500 ∪ Nasdaq 100; v2 ten-factor score ≥80; RS and distance-to-52-week-high columns; 🏔 near-52-week-high list",
    },
    pipeline: {
      name: "Pipeline status",
      desc: "Source, freshness and fallback chain of every data port",
    },
  },
  automation: {
    title: "🤖 Automation (scheduled GitHub Actions, nothing for you to do; all times UTC)",
    intraday: {
      name: "5-minute intraday machine reports",
      desc: "Weekdays 00:00-20:00: while the Winter loop is on duty it pushes the live branch; if it drops, a self-renewing Actions chain (three rounds per run) takes over, with an hourly watchdog as the last resort",
    },
    premarket: {
      name: "12:40 pre-market pack",
      desc: "Futures / Asia & Europe / overnight crypto / yesterday's movers → Today's brief on /desk; at 13:40 and 19:45 a watchdog checks Winter's pre-market and pre-close reports; a miss keeps a single rolling Issue, closed automatically once the report arrives",
    },
    screener: {
      name: "22:30 screener · 01:00 stock notes",
      desc: "Full scan of S&P 500 ∪ Nasdaq 100, ≥80 enters the pool, only one Issue kept per day; at 01:00 the next day the whole pool gets deterministic notes (Actions backup, not an LLM)",
    },
    digest: {
      name: "23:30 daily digest Issue",
      desc: "Picks recorded to /tracker, yesterday's performance, watchlist movers, Chan signals; older digests close automatically",
    },
    snapshot: {
      name: "Market snapshot / Chan stats / 13F",
      desc: "Twice each weekday: index + FNG + BTC history; every Saturday: Chan buy-sell point stats over the whole universe; Mondays and Thursdays: check for a new SA LP 13F",
    },
    hyperliquid: {
      name: "Hyperliquid snapshot every 2h",
      desc: "Perp funding / OI / cross-venue dislocation, plus history for HIP-3 synthetic US stocks and pre-IPO markets; runs on weekends too",
    },
    audit: {
      name: "09:00 / 21:00 feed audit",
      desc: "Freshness + consistency audit → health panel on /intel and feed/health.json; a critical finding opens an Issue, closed automatically on recovery",
    },
  },
};
export default help;
