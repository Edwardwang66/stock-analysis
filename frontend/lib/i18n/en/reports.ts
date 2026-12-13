// reports 的文案。键按界面区块分组;加键时两种语言一起加。
const reports = {
  header: {
    title: "Report center",
    tag: "Four OpenClaw report types · last {n} trading days · readable as soon as delivered (raw GitHub)",
  },
  kinds: { intraday: "Intraday rolling", close: "Pre-close", summary: "Post-close summary" },
  list: {
    scanning: "Scanning reports…",
    empty: "No reports were delivered in the last {n} trading days. OpenClaw delivers the pre-market (13:30 UTC), pre-close (19:30 UTC) and post-close reports per the playbook; a missed delivery is called out by the watchdog in an Issue.",
    today: "Today",
    stats: "{chars} chars · {lines} lines",
  },
  disclaimer: {
    lead: "Reports are delivered by OpenClaw (Winter) per the playbook; the machine intraday feed is on /desk. All of it is compiled information, ",
    strong: "not investment advice",
    tail: ".",
  },
};
export default reports;
