// 本文件由 scripts/gen-feed-types.mjs 根据 feed/schema/*.schema.json 生成,不要手改。
// 改字段:先改 schema,再运行 `npm run gen:feed-types`。

export interface SourceFreshness {
  exists: boolean;
  asof?: string | null;
  age_days?: number | null;
  /** 数据日期之后已经收盘的美股交易日个数,0 就是最新;只有每个交易日更新一次的来源才有 */
  sessions_behind?: number;
  /** 审计结论,只写在 health.json;不设期限的来源没有 */
  level?: "ok" | "warn" | "critical";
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
}

/** feed 的目录页:最新报告、新鲜度、统计。发布脚本每次发布后重建。 */
export interface FeedIndex {
  schema_version: string;
  updated_at: string;
  freshness: FeedFreshness;
  latest: {
    /** 最近一份带市场状态的报告 */
    report: string | null;
    market: string;
    factory: string;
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
  /** 最后一个已收盘的交易日 */
  date: string;
  generated_at: string;
  threshold: number;
  universe_size: number;
  scanned: number;
  /** 缺近期日线、没有参与评分的成分 */
  missing?: string[];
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

/** 选股追踪:每个交易日的入选记录,保留 60 个交易日(daily_digest.py)。date 是入选价所在的交易日;2026-12-09 以前的记录是任务运行的日期,可能比交易日晚 1–4 天。 */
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
  /** 入选历史里的全部记录 */
  picks_total?: number;
  total_picks?: number;
  /** 参与统计的记录:去掉重复存档与取不到日线的 */
  priced?: number;
  source?: string;
  method?: string;
  /** d1 / d5 / d20 */
  windows?: Record<string, WinrateCell>;
  by_score_band?: Record<string, WinrateCell>;
  /** 入选之后拆过股的标的(带市场前缀)→ 拆股记录,按日期升序。早于 date 的入选价除以 ratio,才能与现价比较 */
  splits?: Record<string, {
    date: string;
    /** 1 股拆成几股;合股小于 1 */
    ratio: number;
  }[]>;
}

/** 一份申报文件里的一个报告期;months 为 3 是单季,12 是全年,6 或 9 是年初至今累计 */
export interface FilingPeriod {
  form: string;
  filed: string;
  /** 申报编号,用来拼原文链接 */
  accession?: string;
  period_start: string;
  period_end: string;
  months: number;
  currency?: string;
  /** revenue / net_income / eps_diluted / gross_profit / operating_cash_flow / assets / liabilities / equity */
  values: Record<string, {
    value: number;
    /** 上年同期(时点科目为上年末) */
    prev?: number | null;
  }>;
}

/** 单只股票的每日解读。数字、方法论字段与来源由代码给出,叙述字段由模型或规则撰写。 */
export interface StockNote {
  symbol: string;
  /** 正文写于哪一轮 */
  date: string;
  /** 所依据的最后一根日线的交易日;现价、均线与各项指标都算到这一天 */
  session?: string;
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
        /** above/below/inside/none = 收盘价在最近中枢上方/下方/之内/没有中枢;upper、lower 只出现在 2026-12-31 以前的解读里 */
        zone: "above" | "below" | "inside" | "none" | "upper" | "lower";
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
  /** SEC companyfacts 摘录;不向 SEC 申报的公司没有这一项 */
  financials?: {
    cik: string;
    entity: string;
    latest: FilingPeriod;
    annual?: FilingPeriod;
  };
  _placeholder?: boolean;
}

/** 个股解读索引。 */
export interface NotesIndex {
  updated_at: string;
  /** 最近一轮解读的日期;symbols[].batch 与它相同的就是当前有效的解读 */
  batch?: string;
  symbols: {
    symbol: string;
    /** 正文写于哪一轮 */
    date: string;
    /** 正文所依据的最后一根日线的交易日 */
    session?: string;
    /** 最近一次覆盖到它的那一轮;没有新的交易日时只更新这一项,正文沿用 */
    batch?: string;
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

/** 近 30 轮个股解读的立场(stock_notes.py)。 */
export type StanceHistory = StanceDay[];

/** 最近一次个股解读任务的模型用量与按标价估算的费用。 */
export interface ModelUsage {
  model: string;
  calls: number;
  failures: number;
  /** 内容没通过校验、保留规则版的份数 */
  rejected?: number;
  /** calls 里由批量接口(半价)应答的次数 */
  batched?: number;
  /** 批量请求从提交到取回结果(或放弃)用的分钟数 */
  batch_minutes?: number;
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
    /** 收盘价所属的交易日;早于 date 说明该市场当天休市或尚未开盘 */
    session?: string;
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
  note?: string;
}

/** 最近几根日线内确认的缠论买卖点(daily_screener.py 每个交易日计算,不截断)。 */
export interface ChanActiveDoc {
  /** 最后一根日线所属的交易日 */
  date: string;
  generated_at?: string;
  /** 信号出现在最近多少根日线内才算进行中 */
  window: number;
  /** 参与计算的标的数 */
  universe: number;
  /** 1B / 2B / 3B / 1S / 2S / 3S 各有多少个;没有的类别为 0 */
  counts: Record<string, number>;
  /** 按信号日从新到旧,同一天按代码排序 */
  signals: ({
    /** 带市场前缀,如 US:NVDA */
    symbol: string;
    kind: "1B" | "2B" | "3B" | "1S" | "2S" | "3S";
    /** 信号所在日线的交易日 */
    signal_date: string;
    /** 信号所在日线的收盘价 */
    price: number;
  })[];
}

export interface RsEntry {
  rs: number | null;
  r63: number | null;
  r252: number | null;
  r126?: number | null;
  /** 收盘价距最近 252 根日线盘中最高价的回撤 % */
  w52dd?: number | null;
  /** 收盘价在最近 252 根日线盘中最低与最高之间的位置,0–100 */
  w52pos?: number | null;
  /** 最后一天的盘中最高价就是 252 根里的最高 */
  w52new?: boolean;
  /** 自选池里不属于标普 500 与纳指 100 的标的:按成分的分布取百分位,不参与排名 */
  extra?: boolean;
}

/** 相对强度排名(1–99 百分位)与 52 周位置。 */
export interface RsTable {
  date: string;
  generated_at: string;
  /** 参与排名的成分数,不含 extra */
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
    /** 涨跌家数与涨跌榜所属的美股交易日,只统计这一天的报价;池里没有美股时为 null,统计全部 */
    session?: string | null;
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
    /** 报价所属的交易日(交易所当地日期);加密货币固定为 24h */
    session?: string;
    /** 这个交易日已经报到的高点;比它高出 0.05% 以上才再报一次新高 */
    hi?: number | null;
    /** 这个交易日已经报到的低点 */
    lo?: number | null;
  }>;
  producer?: string;
}

export interface OvernightBlock {
  name: string;
  price: number;
  pct: number;
  /** 报价所属的交易日;早于 date 说明该市场当天休市 */
  session?: string;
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
  /** yesterday_movers 取自哪份盘中快照 */
  movers_source?: {
    at: string | null;
    quoted: number;
  };
  /** 永续标记价的时间,只在超过 3 小时没更新时写;有这一项就不能把 mark 当成现价 */
  perp_at?: string;
  /** 有美股正股的按 gap_pct 入选,其余按 24 小时涨跌入选 */
  perp_movers?: ({
    symbol: string;
    /** 永续 24 小时涨跌(%),包含上一个正式盘,不能当作夜盘涨跌 */
    chg24h: number;
    /** 对应的美股正股,如 US:SOXL;没有正股的不写 */
    listing?: string;
    /** 正股上一个已收盘交易日的收盘价 */
    prev_close?: number;
    /** prev_close 所属的交易日 */
    prev_session?: string;
    /** 永续标记价相对 prev_close 的涨跌(%) */
    gap_pct?: number;
    kind?: string;
    mark?: number;
    /** mark 以十亿美元计的公司估值;没有这一项的按美元或指数点位 */
    unit?: "usd_bn";
    /** 年化资金费(小数,0.05 即 5%) */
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
  /** mark 以十亿美元计的公司估值;没有这一项的按美元或指数点位 */
  unit?: "usd_bn";
  /** 对应的真实上市代码,如 US:SOXL、KR:005930;没有这一项的没有对应正股,不能按同名链接 */
  listing?: string;
  vol24h_usd: number;
  dex?: string;
  kind?: string;
  /** 24 小时涨跌(小数),包含上一个正式盘 */
  chg24h?: number | null;
  /** 年化资金费(小数) */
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
    /** 这一块的取数时间;取数失败沿用旧快照时早于 updated_at */
    at?: string;
    /** 在交易的永续数,不含已下架的 */
    n_perps: number;
    /** 24 小时成交额超过 500 万美元的永续数,下面的占比与未平仓量只统计它们 */
    n_liquid: number;
    /** 资金费为正的占比(小数);多数币没有溢价时也收默认费率,不能当成看多 */
    pct_positive_funding: number;
    /** 资金费高于默认值(每小时 0.00125%)的占比(小数),即有人付费做多 */
    pct_above_default_funding?: number;
    /** 资金费为负的占比(小数),即有人付费做空 */
    pct_negative_funding?: number;
    total_oi_usd: number;
    /** 各币未平仓金额(美元),供下一次快照比较 */
    oi_by_coin?: Record<string, number>;
    funding_extremes: HlCoinBrief[];
    /** 付费做多或付费做空的占比超过 85%,或未平仓量变化超过 15% */
    crowding_flag: boolean;
    btc?: HlCoinBrief;
    eth?: HlCoinBrief;
    /** 两次快照都在榜的币的未平仓金额变化(小数) */
    oi_change_since_last?: number | null;
    /** oi_change_since_last 与哪个时刻的快照比较 */
    oi_change_since?: string | null;
  } | null;
  venues?: {
    /** 这一块的取数时间 */
    at?: string;
    /** 在交易、且 Hyperliquid 与 Binance 都有报价的币数 */
    n_compared: number;
    n_dislocated: number;
    threshold_apr: number;
    top: {
      coin: string;
      /** 年化资金费(小数),按各自的结算间隔换算,下同 */
      hl_apr: number;
      binance_apr: number;
      spread_apr: number;
    }[];
  } | null;
  equity_perps?: {
    /** 这一块的取数时间;取数失败沿用旧快照时早于 updated_at */
    at?: string;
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
  /** 永续标记价。OPENAI 是以十亿美元计的公司估值,其余是美元价格或指数点位 */
  marks: Record<string, number>;
}

/** Pre-IPO 与 24/7 永续标的的价格历史。 */
export type PreipoHistory = PreipoPoint[];

export interface FundPosition {
  /** MARKET:CODE;没有对照代码时是 CUSIP,界面应显示 name */
  ticker: string;
  name: string;
  type: string;
  value: number;
  shares: number;
}

/** 跟踪基金的 13F 持仓(funds_13f.py)。 */
export interface FundHoldings {
  fund: string;
  asof: string;
  filed: string;
  /** 正股、Call、Put 各自成行,同一标的可以出现多次 */
  positions: FundPosition[];
  /** 没有对照代码的 CUSIP → 发行人名称 */
  unmapped?: Record<string, string>;
  manager?: string;
  note?: string;
  cik?: string;
  source?: string;
  accession?: string;
  summary?: {
    /** 申报总值,正股市值与期权名义金额之和 */
    total_value: number;
    /** 正股市值(美元) */
    stock_value?: number;
    /** 看涨期权的名义金额(标的市值,美元) */
    call_notional?: number;
    /** 看跌期权的名义金额(标的市值,美元) */
    put_notional?: number;
    n_positions: number;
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
