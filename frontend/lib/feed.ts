// 情报馈送(feed/)客户端 —— 静态网页直接读取定时任务写到 data 分支的数据,不用重新部署。
//
// 取数策略(双源,前者新鲜、后者兜底):
//   1) 远端 raw GitHub(默认 data 分支 feed/,自动化任务只写该分支):新 commit 即时可见,无需重建 Pages —— 这就是
//      「静态页不断接受」的关键(raw.githubusercontent 支持 CORS)。
//   2) 同源捆绑快照(public/feed/,部署时由 CI 从 data 分支拷入):远端失败时兜底,保证首屏有内容。
// 可用 NEXT_PUBLIC_FEED_BASE 覆盖远端地址。全部带时间戳 cache-bust。

// 各文件的类型由 feed/schema/*.schema.json 生成(lib/feed-types.ts);这里只保留取数逻辑和报告类型。
import type {
  Candidate,
  ChanActiveDoc,
  ChanStatsDoc,
  CryptoState,
  ResearchBrief,
  EventHeatDoc,
  FactoryStore,
  FeedHealth,
  FeedIndex,
  FundHoldings,
  IntradayDoc,
  MarketSnapshot,
  MarketState,
  NotesIndex,
  OvernightDoc,
  PreipoPoint,
  RepoWatchlist,
  RsHistoryDay,
  RsTable,
  ScoreTable,
  ScreenerList,
  StanceDay,
  StockNote,
  TrackedDay,
  WinrateDoc,
} from "./feed-types";

export type * from "./feed-types";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";
const REMOTE =
  process.env.NEXT_PUBLIC_FEED_BASE ||
  "https://raw.githubusercontent.com/edwardwang66/stock-analysis/data/feed";
const LOCAL = `${BASE_PATH}/feed`;

export interface Alert { level: string; code?: string; message: string; tickers?: string[] }
export interface FullReport {
  id: string; kind: string; produced_at: string; asof_data: string;
  producer: { name: string; model?: string; agent_role?: string; run_url?: string };
  market_state?: MarketState;
  factory_candidates?: Candidate[]; alerts?: Alert[]; contribution?: any; notes?: string;
}

// 模块级 30s 内存缓存 + 单飞:同页多组件请求同一 feed 时只发一次网络请求
const _mem = new Map<string, { at: number; data: unknown }>();
const _inflight = new Map<string, Promise<unknown>>();
const FEED_TTL = 30_000;

async function fetchJson<T>(rel: string): Promise<T | null> {
  const hit = _mem.get(rel);
  if (hit && Date.now() - hit.at < FEED_TTL) return hit.data as T;
  const fly = _inflight.get(rel);
  if (fly) return fly as Promise<T | null>;
  const p = (async () => {
    const bust = `?t=${Date.now()}`;
    for (const base of [REMOTE, LOCAL]) {
      try {
        const r = await fetch(`${base}/${rel}${bust}`, { cache: "no-store" });
        if (r.ok) {
          const data = (await r.json()) as T;
          _mem.set(rel, { at: Date.now(), data });
          return data;
        }
      } catch { /* try next source */ }
    }
    return null;
  })().finally(() => _inflight.delete(rel));
  _inflight.set(rel, p);
  return p as Promise<T | null>;
}


// 当日报告(markdown 文本;文件存在即已生成):盘前与收盘前简报、当日个股汇总
export async function getAnalysisMd(kind: "premarket" | "intraday" | "close" | "", date: string): Promise<string | null> {
  const name = kind ? `analysis-${kind}-${date}.md` : `analysis-${date}.md`;
  for (const base of [REMOTE, LOCAL]) {
    try {
      const r = await fetch(`${base}/screener/${name}?t=${Date.now()}`, { cache: "no-store" });
      if (r.ok) {
        const t = await r.text();
        if (t && !t.startsWith("<!DOCTYPE") && !t.startsWith("404")) return t;
      }
    } catch { /* next */ }
  }
  return null;
}
export const getStockNote = (symbol: string) =>
  fetchJson<StockNote>(`stock-notes/${symbol.replace(":", "-")}.json`);

export const getScreener = () => fetchJson<ScreenerList>("screener/latest.json");

// 每日市场快照历史(jobs.yml 的 market-snapshot 任务 工作日两次追加,保留 400 天)
export const getMarketHistory = () => fetchJson<MarketSnapshot[]>("market/history.json");

// 盘中快照(live 分支,心跳工作流每 5 分钟写入)
const LIVE_REMOTE = REMOTE.replace("/data/feed", "/live/feed");
export async function getIntradayLive(): Promise<IntradayDoc | null> {
  try {
    const r = await fetch(`${LIVE_REMOTE}/intraday/latest.json?t=${Date.now()}`, { cache: "no-store" });
    if (r.ok) return (await r.json()) as IntradayDoc;
  } catch { /* live 分支可能还没建 */ }
  return null;
}

// 全宇宙评分表(daily_screener 输出;看板任意分档打标签用)
export const getScores = () => fetchJson<ScoreTable>("screener/scores.json");

// RS 相对强度排名(daily_screener 全宇宙百分位 1-99;methodology §6)
export const getRsRanks = () => fetchJson<RsTable>("signals/rs-ranks.json");

// RS 历史(daily_screener 每日追加 40 天;分位迁移趋势)
export const getRsHistory = () => fetchJson<RsHistoryDay[]>("signals/rs-history.json");

// 个股解读索引(stock-notes 工作流生成;updated_at 用于判断当日覆盖)
export const getNotesIndex = () => fetchJson<NotesIndex>("stock-notes/index.json");

// 跟踪基金 13F 持仓(jobs.yml 的 funds-13f 任务 周检自动更新)
export const getFundHoldings = (slug: string) => fetchJson<FundHoldings>(`funds/${slug}.json`);

// 云端自选池(每日个股解读的覆盖范围)
export const getRepoWatchlist = () => fetchJson<RepoWatchlist>("watchlist.json");

// 选股追踪历史(jobs.yml 的 daily-digest 任务 每日入库;/tracker 页消费)
export const getScreenerHistory = () => fetchJson<TrackedDay[]>("screener/history.json");

// 选股前瞻胜率(stock_core/jobs/winrate.py,daily-digest 工作流每个交易日重算)
export const getWinrate = () => fetchJson<WinrateDoc>("screener/winrate.json");


// 盘前隔夜要素包(jobs.yml 的 premarket-pack 任务 12:40 UTC;盘前报告与 /desk 共用)
export const getOvernight = () => fetchJson<OvernightDoc>("intraday/overnight.json");

// 事件热度榜(心跳工作流把盘中快照的事件按日累计,近 7 天,存在 live 分支)
export async function getEventHeat(): Promise<EventHeatDoc | null> {
  try {
    const r = await fetch(`${LIVE_REMOTE}/intraday/event-heat.json?t=${Date.now()}`, { cache: "no-store" });
    if (r.ok) return (await r.json()) as EventHeatDoc;
  } catch { /* 文件由心跳首次运行后才出现 */ }
  return null;
}

// Pre-IPO/24-7 历史(hyperliquid-monitor 每 2h 追加 preipo_history.py)
export const getPreipoHistory = () => fetchJson<PreipoPoint[]>("crypto/preipo-history.json");

// 缠论买卖点全宇宙统计(jobs.yml 的 chan-stats 任务 每周六;stock_core/analysis/chan.py 与前端 chan.ts 同口径)
export const getChanStats = () => fetchJson<ChanStatsDoc>("signals/chan-stats.json");

// 最近几根日线内确认的缠论买卖点(daily_screener 每个交易日更新,全部列出)
export const getChanActive = () => fetchJson<ChanActiveDoc>("signals/chan-active.json");

// stance 历史(daily-digest 追加维护 30 天;翻转检测与个股轨迹同源)
export const getStanceHistory = () => fetchJson<StanceDay[]>("stock-notes/stance-history.json");

export const getIndex = () => fetchJson<FeedIndex>("index.json");
export const getMarket = () => fetchJson<MarketState>("market/state.json");
export const getFactory = () => fetchJson<FactoryStore>("factory/candidates.json");
export const getReport = (path: string) => fetchJson<FullReport>(path);

// feed 健康审计(stock_core/feed/audit.py 产出;watchdog 每日两次刷新)
export const getHealth = () => fetchJson<FeedHealth>("health.json");

// Hyperliquid 衍生品情报(stock_core/jobs/hyperliquid_monitor.py,2h 定时)
export const getCryptoState = () => fetchJson<CryptoState>("crypto/state.json");

// 研究简报(stock_core/research/deep_research.py,daily-digest 工作流每个交易日重算)
export const getResearchBrief = () => fetchJson<ResearchBrief>("research/latest.json");
