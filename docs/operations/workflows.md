# 工作流运维

GitHub Actions 清单、写入目标、权限、手动操作与故障排查。

## 运行模型

GitHub Actions 负责 CI、Pages 部署、生成 feed 数据、维护 `live` 分支的盘中快照，以及管理机器人 Issue 和 Dependabot PR。

- **feed 写入**：所有写入任务都按「`stock_core.feed.publish checkout` → 运行生产者 → `stock_core.feed.publish publish`」三步，只写 `data` 分支（详见 [feed README](../../feed/README.md#写入只经过-stock_corefeedpublishpy)）。各任务的并发组互相独立；跨任务冲突由发布脚本处理：以 `data` 最新提交为基础重新叠加，必要时重建索引，最多重试 5 次，仍失败则任务失败。
- **`main` 写入**：只有 `feed-validate` 在并入外部 push 投递后，删除 `main` 上对应的 inbox 文件。
- **`live` 写入**：心跳工作流 `intraday-report.yml` 与 `feed-watchdog` 任务的补跑，写 `feed/intraday/latest.json`；心跳另外把每轮事件累计进 `feed/intraday/event-heat.json`（近 7 天事件热度榜）。

工作流策略测试会检查以上约束，见 `tests/test_workflow_policy.py`。

## 定时：任务时钟

GitHub 自带的 `schedule` 触发对本仓库延迟数小时（2026-12 实测 5 个工作流各 40 次：中位延迟 4.5–7.8 小时，200 次里只有 1 次在 30 分钟内启动），所以定时不靠它：

- 所有定时任务都在一个工作流 `jobs.yml` 里，每个任务是一个 job，由输入 `task` 选择；`run-name` 就是任务名。
- 时间表在 `.github/schedule.json`（UTC），每项是任务名、cron 表达式、宽限分钟数，以及可选的 `after` 和输入。
- 心跳工作流 `intraday-report.yml` 是一条靠 `workflow_dispatch` 自续的链，全天运行，每轮约 5 分钟调用一次 `python -m stock_core.jobs.clock tick`。
- `tick` 对每个任务取最近一次已到点、且在宽限期内的计划时刻，查这个时刻之后有没有该任务的运行（按 `run-name` 识别）；没有才用 `workflow_dispatch` 触发。所以任务最多晚约 6 分钟；心跳中断后恢复时，宽限期内错过的任务会补跑；重复执行不会重复触发。
- 写了 `after` 的任务到点后还要等那个任务这一轮跑完（不论成败）才触发；那个任务的宽限期过了就不再等。日报和 23:25 的审计这样排在个股解读后面，因为解读走批量接口，用时不固定。
- `jobs.yml` 不能有自己的 `schedule`，否则 GitHub 迟到的触发会让任务多跑一次。`tests/test_clock.py` 会检查这一点、时间表里的任务都有对应的 job，以及只有心跳工作流使用 GitHub `schedule`。
- 改时间：只改 `.github/schedule.json`，合并后下一棒心跳生效。查看时间表：`python -m stock_core.jobs.clock list`；演练：`python -m stock_core.jobs.clock tick --dry-run`（需要 `GH_TOKEN` 和 `GITHUB_REPOSITORY`）。
- 心跳断了怎么办：GitHub cron `*/15 * * * *` 会重新点火，但可能迟到数小时；也可以手动运行一次心跳工作流。

## 清单

六个工作流：

| 工作流 | 作用 | 触发 | 写入 | 权限 |
|---|---|---|---|---|
| `tests.yml`（CI） | 前端检查与构建冒烟；Python 测试；actionlint、zizmor、工作流策略、Markdown 链接；总闸门 | PR；push `main`（忽略生成数据路径）；手动 | 无 | `contents: read` |
| `deploy-pages.yml` | 构建并部署静态站，feed 快照取自 `data` 分支 | push `main` 的 `frontend/**`、`feed/schema/**`、`.node-version`、本文件；手动；npm 依赖合并后由 Dependabot 合并任务触发 | Pages | 构建 `contents: read`；部署 `pages: write`、`id-token: write` |
| `dependabot-merge.yml` | CI 通过后按 CI 验证的 SHA 合并 Dependabot PR | `CI` 完成（`workflow_run`） | `main`（squash 合并） | 顶层 `{}`；任务 `contents/pull-requests/actions: write` |
| `feed-validate.yml` | 校验外部签名报告并并入（[外部报告接入](../report-ingress.md)） | push `main` 的 `feed/inbox/**`；`pull_request_target`（只校验）；`repository_dispatch`（`openclaw-report`） | `data`（报告、索引）；`main`（删除已并入的 inbox 文件） | 校验 `contents: read`；发布 `contents: write` |
| `intraday-report.yml`（心跳） | 全天自续的链，每轮约 5 分钟：运行任务时钟；工作日 00:00–21:59 UTC 另做盘中快照并累计事件热度榜（美股的事件只在常规时段报） | 自续（`workflow_dispatch`）；GitHub cron `*/15 * * * *` 仅用于链断后重新点火；相关脚本 push；手动 | `live`；触发 `jobs.yml` | `contents: write`、`actions: write` |
| `jobs.yml` | 全部定时任务，见下表 | 任务时钟；手动（选 `task`） | 见下表 | 顶层 `{}`；每个任务单独声明 |

`jobs.yml` 的任务（共用的准备步骤在 `.github/actions/prepare`：装 Python、按需装依赖、读取 `data` 分支）：

| 任务 | 作用 | 时钟（UTC） | 写入 | 权限 |
|---|---|---|---|---|
| `premarket-pack` | 盘前要素包（永续异动按标记价相对正股上一收盘计算），并把 `live` 盘中快照存一份每日副本 | `40 12 * * 1-5` | `data`（`intraday/overnight.json`、`intraday/latest.json`） | `contents: write` |
| `brief-premarket`、`brief-close` | 盘前与收盘前简报：代码整理数据，模型写解读（可缺）；美股休市日不发 | `55 12 * * 1-5`、`45 19 * * 1-5` | `data`（`screener/analysis-premarket-*.md`、`analysis-close-*.md`） | `contents: write`；Secret `ANTHROPIC_API_KEY`（可缺） |
| `market-state` | 收盘后的市场状态，再跑一轮公式因子工厂（[市场状态与因子工厂](market-state.md)）；这一天的行情已发布过（休市日、重复触发）就直接结束；输入 `force`（已发布也重做） | `30 22 * * 1-5` | `data`（报告、市场状态、因子候选、索引） | `contents: write` |
| `daily-screener` | 技术评分选股、RS 排名、进行中的缠论信号、当日 Issue；最后收盘日的清单已发布过（休市日）就直接结束；输入 `threshold`、`asof`（补算某个交易日，只替换存档与历史里那一天，不动 Issue）、`force`（当天的清单已发布也重做） | `30 22 * * 1-5` | `data`（`screener/`、`watchlist.json`、`signals/` 的 RS 文件与 `chan-active.json`）；Issue | `contents: write`、`issues: write` |
| `market-snapshot` | 指数、FNG、BTC 历史 | `30 7 * * 1-5`、`45 22 * * 1-5` | `data`（`market/history.json`） | `contents: write` |
| `daily-digest` | 选股前瞻胜率、研究简报；选股追踪入库与日报 Issue（美股休市日跳过这两项） | `30 23 * * 1-5`，等 `stock-notes` 跑完 | `data`（`screener/history.json`、`screener/winrate.json`、`research/latest.json`）；Issue | `contents: write`、`issues: write` |
| `stock-notes` | 个股解读：代码取数，模型撰写叙述字段（走批量接口），规则版兜底；接在选股之后、日报之前；输入 `throttle`、`model_limit`、`batch_minutes`、`force` | `50 22 * * 1-5` | `data`（`stock-notes/`、当日汇总 Markdown） | `contents: write`；Secret `ANTHROPIC_API_KEY`（可缺） |
| `hyperliquid-monitor` | Hyperliquid 衍生品快照与 Pre-IPO 历史 | `10 */2 * * *` | `data` | `contents: write` |
| `feed-watchdog` | 审计新鲜度与一致性；盘中快照断流时补跑；critical 时开 Issue | `0 9,21 * * *`、`25 0-21 * * 1-5`、`25 23 * * 1-5`（等 `stock-notes` 跑完） | `data`（`health.json`）；`live`；Issue | `contents: write`、`issues: write` |
| `funds-13f` | 13F 持仓，每次重新解析最新一期；有新披露才开 Issue | `0 10 * * 1,4` | `data`（`funds/`）；Issue | `contents: write`、`issues: write` |
| `chan-stats` | 缠论买卖点的历史胜率统计 | `30 0 * * 6` | `data`（`signals/chan-stats.json`） | `contents: write` |
| `data-archive` | 每月归档超期与已停用的 feed 文件 | `17 3 1 * *` | `data`；Release `feed-archive-YYYY-MM` | `contents: write` |

合并前，选股、缠论统计、盘前要素包、市场快照会在相关脚本 push 到 `main` 时自动跑一次；合并后不再自动跑，改了这些脚本要手动运行对应任务确认。

## Variables 与 Secrets

- Variable `EDGE_BASE`：可选的自定义 Edge 地址，注入 Pages 构建。
- Secret `FEED_HMAC_SECRET`：外部报告接入必需；参与签名的内部报告生产者也会使用。
- 内置 `GITHUB_TOKEN`：`actions/checkout` 为写入任务保留它用于推送；部分步骤显式映射为 `GH_TOKEN`，供 `gh` 和 REST 调用使用。

完整归属见 [配置](deployment.md)。重跑时不要打印 token、HMAC 或 DSN。

## 手动操作

- 写入任务从 `main` 手动触发；发布脚本总是写 `data`，与触发分支无关。手动触发后，时钟会把这次运行算作已完成，不会在同一计划时刻再触发一次。
- 重跑前先看上一次运行和 `data` 分支的最新提交。能重跑失败任务时，优先重跑失败任务。
- 手动运行定时任务：Actions 页选 `Scheduled jobs` → Run workflow，选择 `task` 和需要的输入。
- `feed-validate.yml` 声明了 `workflow_dispatch`，但两个任务都不接受这个事件，手动触发是空跑。
- 修正数据：向 `data` 提交新的提交，不要强推。

## 故障排查

- **feed-watchdog**：直接捕获 `stock_core.feed.audit` 的退出码；即使审计报告 critical，也照常发布 `health.json`。盘中补跑失败时这一步仍退出 0，绿色运行不代表 `live` 快照是新的。新鲜度的上限写在 `stock_core/feed/audit.py` 的 `SLA`：市场状态、选股、RS 排名、个股解读按美股交易日算，数据日期之后又收盘了 2 个交易日报 warn，4 个报 critical，周末与休市日不计；收盘后到当晚任务跑完之间落后 1 个是正常的。其余来源按天算。
- **daily-screener**：标普 500 名单取不到，或超过 5% 的成分缺近期日线时任务失败，什么都不发布，清单停在上一份。时钟只看有没有运行、不看成败，所以失败后要手动重跑；补算（`asof`）同样会被当成当天已经跑过，要在 22:30 UTC 之前或当天的正常运行之后再做，也不要和 `daily-digest` 同时跑（两者都写 `screener/history.json`）。清单有误，或发布之后建 Issue 那步失败，手动运行并勾选 `force` 重做当天这一份。日志里「成分里取不到近期日线」总是同一只，说明成分名单过期。
- **funds-13f**：发布失败时任务失败、不开 Issue；只是重新整理、没有新披露时也不开 Issue。
- **stock-notes**：日线缺任何一个应有的交易日，该只就算失败；失败会重试一次，最后打印失败清单，索引里这只停在旧批次。可能以退出码 0 发布部分覆盖；一只都没取到时退出码为 1，什么都不发布。没有新交易日的标的（当地休市、停牌）沿用原文，不调用模型；要全部重写就手动运行并勾选 `force`，同时填了 `model_limit` 时只重写那几只（其余的若已有新的收盘，先写成规则版，到当晚那轮再由模型写）。模型撰写走批量接口：先同步写一份，其余作为一批提交（要写的不足 5 份时全部同步），每 30 秒查一次，最多等 120 分钟（输入 `batch_minutes`），到时就取消；出错、被取消和被拒答的改为同步调用，所以当晚总能写完，只是这部分按全价计。进度在日志里 `[model]` 开头的几行；整批结束之前什么都不发布，日报也在等，中途取消任务会丢掉这一晚的解读。模型调用失败、拒答、被截断或输出没通过校验时，该只保留规则版并在日志里说明原因，同一天再跑一次会只补这些。每次运行的调用次数、接口失败次数（`failures`）、没通过校验的份数（`rejected`）、批量接口应答的次数（`batched`）与等待分钟数（`batch_minutes`）、token 与估算费用写在运行摘要和 `stock-notes/model-usage.json`。
- **market-brief**：数据部分总是发布；模型不可用、拒答、输出含交易指令用词，或有数字、涨跌方向与数据对不上时，只发布数据部分并在日志里说明原因。收盘前简报读 `live` 分支的盘中快照，取不到时用 `data` 上的每日副本，快照超过 30 分钟会在简报里标明；只统计报价属于当天的美股，停牌的不算。清单的拥挤与残差都算到上一个已收盘的交易日，日期写在简报里。
- **Hyperliquid、市场状态与因子工厂的报告发布**：报告没通过校验时任务失败（退出码 1）。
- **market-state**：SPY 取不到、日线齐全的样本不足八成，或行情还停在最近一个收盘日之前时任务失败，什么都不发布，`market/state.json` 停在上一份；过一会儿手动重跑。只有因子工厂失败时，任务也显示失败，但市场状态已经发布，重跑会跳过市场状态、只补因子工厂。已发布的有误，手动运行并勾选 `force` 两步都重做。
- **心跳与 watchdog 的 `live` 推送**：尽力而为；以 `live` 上的 `at` 和 `producer` 字段为准。
- **任务没有按时运行**：先看心跳工作流最近一次运行的日志里「到点」和「时钟」两行；心跳本身停了就手动运行一次。Actions 页里 `Scheduled jobs` 的每次运行以任务名为标题。

对任何写入任务，都要核对运行的检出 SHA、`data` 分支上的结果提交和预期路径。脚本有意吞掉失败时，绿色运行不能作为证据。

## 变更清单

- 工作流或任务的触发、权限、并发、命令或写入目标变了，同步更新上面的清单。
- 新的定时任务：在 `jobs.yml` 加一个 job（`if: inputs.task == '<任务名>'`，单独声明权限），把任务名加进 `task` 的选项，时间写进 `.github/schedule.json`。
- 新的写入任务必须走 `stock_core.feed.publish`，并列出确切路径或子目录。
- `tests/test_workflow_policy.py` 只加真正的安全不变量（权限、写入目标、不可信输入）；语法和常见陷阱交给 actionlint 和 zizmor。
- 提交前运行：

```bash
actionlint
zizmor --offline --min-severity medium --config .github/zizmor.yml .github/workflows .github/actions
python -m pytest tests/test_workflow_policy.py
```

## 已知限制

- 没有读取方可验证的跨文件快照清单，也没有回滚清单。
- 生成数据只进 `data`，不会触发 CI；Pages 也不会因数据更新而重建。
- 部分工作流有意或无意吞掉生产者、推送、自续链或 Issue 操作的失败。
