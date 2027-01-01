# feed 数据

feed 数据契约：存放位置、数据家族与生产者/消费者、写入与读取方式、外部报告接入的安全边界。

## 存放位置

| 位置 | 内容 |
|---|---|
| `data` 分支 `feed/` | 自动化任务生成的全部数据，是读取方的主源 |
| `main` 分支 `feed/schema/`、`feed/inbox/`、本说明 | 由代码维护：各家族的 schema、外部投递入口 |
| `live` 分支 `feed/intraday/latest.json` | 盘中 5 分钟快照（心跳工作流产出）；涨跌家数只统计 `summary.session` 那个交易日的报价，`hi`、`lo` 是已经报过新高新低的价位 |
| `live` 分支 `feed/intraday/event-heat.json` | 近 7 天盘中事件热度榜，心跳每轮累计 |
| GitHub Release `feed-archive-YYYY-MM` | 超出保留期、已打包归档的历史文件 |

`main` 上不放 feed 数据，`.gitignore` 会挡住 `feed/` 下除 `schema/`、`inbox/` 与本说明以外的文件；任务运行时由 `publish checkout` 把 `data` 分支的数据放进工作区。

`data` 分支上除了 `feed/` 还有一个 `frontend/vercel.json`，内容是「本分支不部署」。Vercel 项目的根目录是 `frontend`，没有这个文件时它会为 `data` 的每次推送建一次预览部署并失败；这个文件由 `stock_core/feed/publish.py` 在发布数据时顺带写入，不要手动删除。

## 数据家族

| 家族 | 作用 | 主要生产者 | 主要消费者与校验边界 |
|---|---|---|---|
| `index.json` | 报告摘要、最新指针、统计、贡献、新鲜度 | `stock_core.feed.lib.rebuild_index()`（报告发布、接入合并、归档后） | 首页、desk、intel；不是快照清单 |
| `health.json` | 审计结果与各数据源新鲜度（设了期限的来源带结论 `level`，`/intel` 直接用它定颜色） | feed watchdog 的 `stock_core.feed.audit --write` | intel 与运维；`ok` 只表示没有 critical |
| `watchlist.json` | 自选池分层 | 维护者；daily screener 轮换其中的 screener 层 | 界面、个股解读、日报 |
| `reports/` | 例行、研究、外部接入的报告 | market-state（市场状态与因子工厂）、Hyperliquid、外部接入；研究报告只剩历史存量 | 报告与 intel 页面；`schema/report.schema.json` 加上 `validate.py` 的语义校验 |
| `signals/` | RS 排名与历史、进行中的缠论信号（`chan-active.json`）、缠论统计 | daily screener、chan-stats | 信号与个股页、追踪页、工作台；各自约定 |
| `market/` | 报告派生的市场状态与市场历史 | 报告发布、market-snapshot | 首页、desk、intel |
| `factory/` | 因子候选与来源 | 报告发布 | intel；不检查六门控语义 |
| `screener/` | 评分、历史、胜率、当日汇总与盘前、收盘前简报 Markdown | daily screener、daily digest、stock-notes、market-brief | screener、tracker、reports、watchdog |
| `stock-notes/` | 个股解读（方法论字段同时有中文说明与结构化的 `methodology.data`）、索引、立场历史、模型用量（`model-usage.json`） | 个股解读任务 | 个股页与日常任务；仓库内任务直写，不经报告接入 |
| `intraday/` | 盘前要素包与盘中快照的每日副本 | premarket-pack | 首页、desk |
| `crypto/`、`funds/` | Hyperliquid 状态与 Pre-IPO 历史、13F 持仓 | hyperliquid-monitor、funds-13f | intel 与报告页 |
| `research/latest.json` | 研究简报：对 feed 自身数据的交叉核对（因子账本、评分与 RS 一致性、解读覆盖、看板新鲜度），每条结论带证据，被驳回的保留原因 | daily digest（`stock_core/research/deep_research.py`） | intel 页面 |
| `archive/index.json` | 已归档附件清单（月份、家族、Release 地址、SHA-256、文件数） | `jobs.yml` 的 `data-archive` 任务 | 运维、intel 的归档计数 |

## 写入：只经过 `stock_core/feed/publish.py`

每个写入工作流都按同样的三步执行：

1. `python -m stock_core.feed.publish checkout`：把 `data` 的 `feed/`（不含 `schema/`、`inbox/`、本说明）覆盖到工作区，并记下基准提交。
2. 运行生产者脚本，照常读写 `feed/`。
3. `python -m stock_core.feed.publish publish -m "..." --author "xxx[bot]" [路径或子目录...]`：
   - 路径来源：命令行参数，加上 `FEED_PUBLICATION_MANIFEST` 暂存清单记录的写入。
   - 只提交相对基准真正变化的文件，避免用旧副本覆盖别人的新数据。
   - 推送被拒时，以 `data` 最新提交为基础重新叠加；若涉及 `index.json`，在新基础上重建索引。最多重试 5 次，仍失败则任务失败。

规则：只允许 `feed/` 下的普通文件或子目录，不能发布整个 `feed/`，不能发布 `main` 维护的路径。工作流策略测试会检查：除 inbox 清理外，任何工作流都不推送 `main`。

## 保留与归档

`jobs.yml` 的 `data-archive` 任务每月 1 号运行 `stock_core/feed/archive.py`：

| 家族 | 至少保留 |
|---|---|
| `reports/hl-monitor-*` | 14 天 |
| `reports/routine-*`、`reports/factory-local-*` | 30 天 |
| `screener/<日期>.json`、`screener/analysis-*.md` | 90 天 |
| 已停用、不再有任务维护的文件（`archive.py` 的 `RETIRED` 列表） | 不保留，下一次归档时移除 |

处理流程：
- 早于「（今天 − 保留天数）所在月 1 号」的文件，按「月份 × 家族」打包为 `feed-YYYY-MM-<家族>.tar.gz`。
- 上传后重新下载，核对 SHA-256 和文件清单，全部一致才删除原文件。
- 删除后更新 `archive/index.json`，重建 `index.json`；`stats.archived_reports` 记录已归档的报告数。

同一月份同一家族的附件名固定，重跑是幂等的。

## 读取

- 前端：`frontend/lib/feed.ts` 先读 `NEXT_PUBLIC_FEED_BASE`，默认是 raw GitHub 的 `data/feed`；失败时再读同源 `public/feed`。仓库里的 `public/feed` 只是 3 个开发兜底文件；Pages 部署时会整体替换成 `data` 分支快照。
- 盘中快照：读 `live` 分支，没有兜底。
- 各文件独立读取，一次页面加载可能混合不同时间生成的数据。

## 外部报告接入

签名报告经 `feed/inbox/`（推送或 PR）或 `repository_dispatch`（`openclaw-report`）进入，由 `feed-validate.yml` 用可信代码校验后并入 `reports/`，再发布到 `data`；已并入的 inbox 文件在 `main` 上删除。

接入规则：
- `openclaw` 与 `manual` 报告需要 HMAC-SHA256 签名，缺少密钥时拒绝。
- 外部报告不能声称 `kind=routine`。
- ID 须匹配 `^[A-Za-z0-9._:-]{6,80}$`；已存在的 ID 视为冲突。
- 严格 JSON，拒绝 NaN 与 Infinity。
- 单份报告不超过 512 KiB、400 个持仓、50 个因子候选。
- 写入路径必须留在批准的根目录内。

个股解读由仓库内的工作流直接写入，不经过这些校验。签名、两个入口与拒绝条件见 [外部报告接入](../docs/report-ingress.md)。

## 本地验证

```bash
python -m pytest tests/test_validate_feed.py
python -m pytest tests/test_feed_validation_security.py
python -m pytest tests/test_feed_ingress.py
python -m pytest tests/test_validate_feed_cli.py
python -m pytest tests/test_feed_publication.py
python -m pytest tests/test_publish_data.py
python -m pytest tests/test_feed_archive.py
python -m pytest tests/test_workflow_policy.py
```

## 已知限制

- 没有跨文件的原子快照清单；读取方无法证明多个文件属于同一次生成。
- 各家族的结构写在 `schema/<家族>.schema.json`，`schema/families.json` 列出每份 schema 对应哪些文件、在哪个分支。feed 审计按它校验（`python -m stock_core.feed.contracts`），不符合时在 `health.json` 里记 warn；前端类型 `frontend/lib/feed-types.ts` 由同一批 schema 生成。加字段或改字段：先改 schema，再在 `frontend/` 运行 `npm run gen:feed-types`。schema 只约束结构，允许多出字段，不检查数值是否合理。
- Pages 不会因数据更新而重建；raw `data/feed` 是主源，捆绑快照只是兜底。
