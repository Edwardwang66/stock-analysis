// 本文件由 scripts/gen-feed-types.mjs 根据 feed/schema/*.schema.json 生成,不要手改。
// 改字段:先改 schema,再运行 `npm run gen:feed-types`。

export interface SourceFreshness {
  exists: boolean;
  asof?: string | null;
  age_days?: number | null;
}

export interface FeedFreshness {
  last_report_at: string | null;
  market_data_asof: string | null;
  report_age_hours: number | null;
  data_age_days: number | null;
  stale: boolean;
  sources?: Record<string, SourceFreshness>;
}

export interface ReportSummary {
  id: string;
  kind: string;
  produced_at: string;
  asof_data: string | null;
  producer: string | null;
  agent_role: string | null;
  net_sharpe: number | null;
  verdict: string | null;
  n_alerts: number;
  n_candidates: number;
  contribution_type: string | null;
  contribution_summary: string | null;
  path: string;
}

export interface Contribution {
  at: string;
  producer: string | null;
  id: string;
  type: string;
  summary?: string;
  candidates_proposed?: number;
  candidates_accepted?: number;
  net_sharpe_delta?: number | null;
}

/** feed 的目录页:最新报告、新鲜度、统计。发布脚本每次发布后重建。 */
export interface FeedIndex {
  schema_version: string;
  updated_at: string;
  freshness: FeedFreshness;
  latest: {
    report: string | null;
    signals: string;
    market: string;
    factory: string;
    net_sharpe: number | null;
    verdict: string | null;
  };
  stats: {
    total_reports: number;
    by_kind: Record<string, number>;
    by_producer: Record<string, number>;
    last_24h: number;
    last_7d: number;
    /** 已归档到 GitHub Release、不在分支上的报告数 */
    archived_reports?: number;
  };
  /** 日期 → 当日报告数 */
  timeline: Record<string, number>;
  reports: ReportSummary[];
  contributions: Contribution[];
}

export interface HealthIssue {
  level: string;
  code: string;
  message: string;
}

/** feed 审计结果(stock_core/feed/audit.py)。 */
export interface FeedHealth {
  checked_at: string;
  ok: boolean;
  critical: number;
  warn: number;
  issues: HealthIssue[];
  sources: Record<string, SourceFreshness>;
}

/** 云端自选池。 */
export interface RepoWatchlist {
  version: number;
  updated_at: string;
  /** MARKET:CODE,每日必须覆盖的完整自选池 */
  symbols: string[];
  note?: string;
  tiers?: Record<string, string[]>;
}

export interface ArchiveEntry {
  month: string;
  family: string;
  release_tag: string;
  asset: string;
  url: string;
  sha256: string;
  count: number;
  bytes: number;
  archived_at: string;
}

/** 已归档月份与对应的 Release 附件(stock_core/feed/archive.py)。 */
export interface ArchiveIndex {
  schema_version: string;
  updated_at: string;
  archives: ArchiveEntry[];
}

export interface ScreenerItem {
  symbol: string;
  name: string;
  indices: string[];
  score: number;
  verdict: string;
  price: number;
  change_pct: number;
  rsi14: number;
  bullish_signals: number;
}

/** 每日 ≥阈值 的看多清单(stock_core/jobs/daily_screener.py);按日期命名的文件是同一结构的历史副本。 */
export interface ScreenerList {
  date: string;
  generated_at: string;
  threshold: number;
  universe_size: number;
  scanned: number;
  count: number;
  items: ScreenerItem[];
  note: string;
}

/** 全宇宙评分表。 */
export interface ScoreTable {
  date: string;
  generated_at: string;
  /** 代码 → 技术评分 */
  scores: Record<string, number>;
  /** 代码 → GICS 行业 */
  sectors?: Record<string, string>;
}

export interface TrackedPick {
  symbol: string;
  name?: string;
  score?: number;
  pick_price?: number;
}

export interface TrackedDay {
  date: string;
  items: TrackedPick[];
  generated_at?: string;
  threshold?: number;
}

/** 选股追踪:每个交易日的入选记录,保留 60 个交易日(daily_digest.py)。date 是入库任务运行的日期。 */
export type TrackedDays = TrackedDay[];

export interface WinratePick {
  symbol: string;
  date: string;
  score?: number | null;
  pick_price?: number;
  current_price?: number;
  ret?: number;
}

export interface WinrateCell {
  n: number;
  win_rate: number | null;
  avg_ret: number | null;
  best?: WinratePick | null;
  worst?: WinratePick | null;
  /** 分数段(80-84 / 85-89 / 90+) */
  by_score_band?: Record<string, WinrateCell>;
}

/** 选股前瞻胜率(stock_core/jobs/winrate.py)。 */
export interface WinrateDoc {
  generated_at?: string;
  /** trading_days = 固定持有期口径;缺失表示 2026-06 的旧口径(选中价→现价) */
  holding?: string;
  picks_total?: number;
  total_picks?: number;
  priced?: number;
  source?: string;
  method?: string;
  /** d1 / d5 / d20 */
  windows?: Record<string, WinrateCell>;
  by_score_band?: Record<string, WinrateCell>;
}

/** 单只股票的每日解读。数字、方法论字段与来源由代码给出,叙述字段由模型或规则撰写。 */
export interface StockNote {
  symbol: string;
  date: string;
  stance: string;
  thesis: string;
  view: string;
  model?: string;
  producer?: string;
  earnings?: string;
  news?: string;
  risks?: string;
  sources?: {
    title: string;
    url: string;
  }[];
  methodology?: {
    td9?: string;
    week52?: string;
    supertrend?: string;
    chan?: string;
    rs?: number | null;
    /** 上面几个字段的结构化版本,界面按当前语言拼句;某项为 null 表示样本不足 */
    data?: {
      td9?: {
        dir: "up" | "down";
        count: number;
      } | null;
      week52?: {
        from_high_pct: number;
        percentile: number;
      } | null;
      supertrend?: {
        dir: "up" | "down";
        flip_bars?: number | null;
      } | null;
      chan?: {
        stroke: "up" | "down" | "range";
        zone: "upper" | "lower" | "inside";
        divergence: boolean;
      } | null;
    };
  };
  intraday_update?: {
    at: string;
    note: string;
  };
  fundamentals?: {
    valuation?: string;
    quality?: string;
    catalysts?: string;
    peers?: string;
    verdict?: string;
  };
  _placeholder?: boolean;
}

/** 个股解读索引。 */
export interface NotesIndex {
  updated_at: string;
  symbols: {
    symbol: string;
    date: string;
    stance: string;
    view: string;
  }[];
  note?: string;
}

export interface StanceDay {
  date: string;
  /** 代码 → 看多/看空/中性 */
  stances: Record<string, string>;
}

/** 近 30 天的立场历史(daily_digest.py)。 */
export type StanceHistory = StanceDay[];

/** 最近一次个股解读任务的模型用量与按标价估算的费用。 */
export interface ModelUsage {
  model: string;
  calls: number;
  failures: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
  /** 实际应答的模型 → 次数 */
  served_by: Record<string, number>;
  estimated_cost_usd: number | null;
  date: string;
  effort: string;
}

export interface MarketSnapshot {
  date: string;
  at: string;
  indices: Record<string, {
    close: number | null;
    change_pct: number | null;
  }>;
  fng: {
    value: number | null;
    label: string | null;
  };
  btc: {
    price: number | null;
    change_pct_24h: number | null;
  };
}

/** 每日市场快照:指数、恐惧贪婪、BTC(market_snapshot.py),保留 400 天。 */
export type MarketHistory = MarketSnapshot[];

/** 最新一份例行报告里的市场状态。 */
export interface MarketState {
  updated_at: string;
  asof_data?: string;
  source_report?: string;
  regime?: string;
  spy_above_200dma?: boolean | null;
  spy_vol_20d_annual?: number | null;
  breadth_pct_above_50dma?: number | null;
  crowding_proxy?: number | null;
  crowding_alert?: boolean;
  residual_dispersion?: number | null;
}

export interface Position {
  ticker: string;
  side: "LONG" | "SHORT";
  weight: number;
  s_score?: number;
  halflife_days?: number;
  kappa?: number;
  hurst?: number;
  sector?: string;
}

/** 统计套利模型的最新多空账本。 */
export interface Signals {
  updated_at: string;
  source_report: string;
  asof: string;
  n_long: number;
  n_short: number;
  gross_leverage: number;
  net_exposure: number;
  positions: Position[];
}

export interface ChanStatCell {
  n: number;
  win_rate: number | null;
  avg_ret: number | null;
}

/** 全宇宙缠论买卖点统计(chan_stats.py)。 */
export interface ChanStatsDoc {
  generated_at?: string;
  universe?: number;
  /** rolling = 逐日滚动识别;缺失表示旧的整段事后识别,胜率含未来信息 */
  method?: string;
  /** 1B / 2B / 3B / 1S / 2S / 3S */
  stats?: Record<string, {
    d5: ChanStatCell;
    d20: ChanStatCell;
  }>;
  active?: {
    symbol: string;
    kind: string;
    price: number;
  }[];
  note?: string;
}

export interface RsEntry {
  rs: number | null;
  r63: number | null;
  r252: number | null;
  r126?: number | null;
  w52dd?: number | null;
  w52pos?: number | null;
}

/** 相对强度排名(1–99 百分位)与 52 周位置。 */
export interface RsTable {
  date: string;
  generated_at: string;
  universe: number;
  ranks: Record<string, RsEntry>;
  note?: string;
}

export interface RsHistoryDay {
  date: string;
  rs: Record<string, number>;
}

/** 近 40 天的 RS 排名历史。 */
export type RsHistory = RsHistoryDay[];

/** 盘中 5 分钟快照。实时版本在 live 分支;data 分支上是盘前任务存的每日副本。 */
export interface IntradayDoc {
  at: string;
  pool_size: number;
  quoted: number;
  summary: {
    up: number;
    down: number;
    median_pct: number | null;
    top: {
      symbol: string;
      pct: number;
    }[];
    bottom: {
      symbol: string;
      pct: number;
    }[];
  };
  events: ({
    symbol: string;
    type: string;
    detail: string;
    price: number;
    /** 结构化事件类型,供界面翻译;type/detail 是中文说明 */
    kind?: "move" | "high" | "low";
    /** move 为 5 分钟涨跌幅(%),high/low 为新的当日高低点 */
    value?: number;
  })[];
  snapshot: Record<string, {
    price: number;
    pct: number | null;
    high: number | null;
    low: number | null;
  }>;
  producer?: string;
}

export interface OvernightBlock {
  name: string;
  price: number;
  pct: number;
}

/** 盘前隔夜要素包(premarket_pack.py)。 */
export interface OvernightDoc {
  date?: string;
  generated_at?: string;
  futures?: Record<string, OvernightBlock>;
  asia?: Record<string, OvernightBlock>;
  europe?: Record<string, OvernightBlock>;
  crypto?: Record<string, {
    price: number;
    pct: number;
  }>;
  yesterday_movers?: {
    symbol: string;
    pct: number;
    price?: number;
  }[];
  perp_movers?: ({
    symbol: string;
    chg24h: number;
    kind?: string;
    mark?: number;
    funding_apr?: number | null;
  })[];
  note?: string;
}

export interface EventHeatItem {
  symbol: string;
  moves: number;
  highs: number;
  lows: number;
  total: number;
}

/** 近 7 天盘中事件热度榜,心跳每轮累计,只在 live 分支。 */
export interface EventHeatDoc {
  generated_at?: string;
  window_days?: number;
  source?: string;
  items?: EventHeatItem[];
  /** 日期 → 代码 → 当日计数;榜单由它汇总 */
  days?: Record<string, Record<string, {
    moves: number;
    highs: number;
    lows: number;
  }>>;
}

export interface HlAsset {
  symbol: string;
  mark: number;
  vol24h_usd: number;
  dex?: string;
  kind?: string;
  chg24h?: number | null;
  funding_apr?: number;
}

export interface HlCoinBrief {
  coin: string;
  funding_apr: number;
  oi_usd: number;
  premium: number;
  vol24h_usd: number;
  chg24h?: number | null;
}

/** Hyperliquid 衍生品情报(hyperliquid_monitor.py)。 */
export interface CryptoState {
  updated_at: string;
  source: string;
  crypto?: {
    n_perps: number;
    n_liquid: number;
    pct_positive_funding: number;
    total_oi_usd: number;
    funding_extremes: HlCoinBrief[];
    crowding_flag: boolean;
    btc?: HlCoinBrief;
    eth?: HlCoinBrief;
    oi_change_since_last?: number | null;
  } | null;
  venues?: {
    n_compared: number;
    n_dislocated: number;
    threshold_apr: number;
    top: {
      coin: string;
      hl_apr: number;
      binance_apr: number;
      spread_apr: number;
    }[];
  } | null;
  equity_perps?: {
    dexes_alive: string[];
    n_assets: number;
    indices: HlAsset[];
    stocks: HlAsset[];
    commodities: HlAsset[];
    private: HlAsset[];
    note: string;
  } | null;
  errors?: string[];
}

export interface PreipoPoint {
  at: string;
  marks: Record<string, number>;
}

/** Pre-IPO 与 24/7 永续标的的价格历史。 */
export type PreipoHistory = PreipoPoint[];

export interface FundPosition {
  ticker: string;
  name: string;
  type: string;
  value: number;
  shares: number;
  theme?: string;
}

/** 跟踪基金的 13F 持仓(funds_13f.py)。 */
export interface FundHoldings {
  fund: string;
  asof: string;
  filed: string;
  positions: FundPosition[];
  manager?: string;
  note?: string;
  cik?: string;
  source?: string;
  accession?: string;
  summary?: {
    total_value: number;
    n_positions: number;
    themes?: string;
  };
}

export interface Candidate {
  expr: string;
  hypothesis: string;
  incremental_ic?: number;
  post_cutoff?: boolean;
  pbo?: number;
  t_stat?: number;
  passed_gates?: boolean;
  decision?: string;
  note?: string;
  _source?: string;
  _at?: string;
}

/** 因子工厂候选池。 */
export interface FactoryStore {
  updated_at: string | null;
  candidates: Candidate[];
}

export interface ResearchEvidence {
  artifact: string;
  field: string;
  value?: unknown;
  asof?: string | null;
}

export interface ResearchResult {
  id: string;
  question: string;
  status: "confirmed" | "refuted" | "open";
  claim?: string;
  evidence?: ResearchEvidence[];
  sample?: number | null;
  alert?: boolean;
  refuted_by?: string;
  missing?: string;
}

/** 深度研究简报:对 feed 里已有数据的交叉核对(stock_core/research/deep_research.py)。 */
export interface ResearchBrief {
  schema_version: string;
  generated_at: string;
  method: string;
  counts: Record<string, number>;
  /** 需要关注的问题 id */
  alerts: string[];
  results: ResearchResult[];
  note?: string;
}
