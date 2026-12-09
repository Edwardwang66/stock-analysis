# 工作流运维

> **Status:** Current
> **Scope:** GitHub Actions 清单、写入目标、权限、手动操作与故障排查。

## 运行模型

GitHub Actions 负责 CI、Pages 部署、生成 feed 数据、维护 `live` 分支的盘中快照，以及管理机器人 Issue 和 Dependabot PR。

- **feed 写入**：所有写入任务都按「`publish_data.py checkout` → 运行生产者 → `publish_data.py publish`」三步，只写 `data` 分支（详见 [feed README](../../feed/README.md#写入只经过-scriptspublish_datapy)）。各任务的并发组互相独立；跨任务冲突由发布脚本处理：以 `data` 最新提交为基础重新叠加，必要时重建索引，最多重试 5 次，仍失败则任务失败。
- **`main` 写入**：只有 `feed-validate` 在并入外部 push 投递后，删除 `main` 上对应的 inbox 文件。
- **`live` 写入**：`intraday-report` 和 watchdog 的备胎补跑，写 `feed/intraday/latest.json`。

工作流策略测试会检查以上约束，见 `scripts/tests/test_workflow_policy.py`。

## 清单

| 工作流 | 作用 | 触发 | 写入 | 权限 |
|---|---|---|---|---|
| `tests.yml`（CI） | 前端检查与构建冒烟；Python 测试；actionlint、zizmor、工作流策略、Markdown 链接；总闸门 | PR；push `main`（忽略生成数据路径）；手动 | 无 | `contents: read` |
| `deploy-pages.yml` | 构建并部署静态站，feed 快照取自 `data` 分支 | push `main` 的 `frontend/**`、`feed/schema/**`、`.node-version`、本文件；手动；npm 依赖合并后由 Dependabot 合并任务触发 | Pages | 构建 `contents: read`；部署 `pages: write`、`id-token: write` |
| `dependabot-merge.yml` | CI 通过后按 CI 验证的 SHA 合并 Dependabot PR | `CI` 完成（`workflow_run`） | `main`（squash 合并） | 顶层 `{}`；任务 `contents/pull-requests/actions: write` |
| `alpha-routine.yml` | 例行报告；收盘后跑公式因子工厂 | cron `20 14-21 * * 1-5`、`30 22 * * 1-5`；手动（`fast`） | `data`（清单记录的报告、信号、市场、索引） | `contents: write` |
| `hyperliquid-monitor.yml` | Hyperliquid 衍生品快照与 Pre-IPO 历史 | cron `10 */2 * * *`；手动 | `data` | `contents: write` |
| `daily-screener.yml` | 技术评分选股、RS 排名、当日 Issue | cron `30 22 * * 1-5`；相关脚本 push；手动（`threshold`） | `data`（`screener/`、`watchlist.json`、RS 文件）；Issue | `contents: write`、`issues: write` |
| `daily-digest.yml` | 选股追踪入库、日报 Issue | cron `30 23 * * 1-5`；手动 | `data`（`screener/history.json`、`stock-notes/stance-history.json`）；Issue | `contents: write`、`issues: write` |
| `openclaw-notes.yml` | 确定性个股解读（不调用 LLM） | cron `0 1 * * 2-6`；手动（`throttle`） | `data`（`stock-notes/`、分析 Markdown） | `contents: write` |
| `market-snapshot.yml` | 指数、FNG、BTC 历史 | cron `30 7 * * 1-5`、`45 22 * * 1-5`；相关脚本 push；手动 | `data`（`market/history.json`） | `contents: write` |
| `premarket-pack.yml` | 盘前要素包，并把 `live` 盘中快照存一份每日副本 | cron `40 12 * * 1-5`；相关脚本 push；手动 | `data`（`intraday/overnight.json`、`intraday/latest.json`） | `contents: write` |
| `chan-stats.yml` | 缠论买卖点统计 | cron `30 0 * * 6`；相关脚本 push；手动 | `data`（`signals/chan-stats.json`） | `contents: write` |
| `funds-13f.yml` | 13F 持仓；有新披露才开 Issue | cron `0 10 * * 1,4`；手动 | `data`（`funds/`）；Issue | `contents: write`、`issues: write` |
| `monthly-studies.yml` | 月度 PBO 与下沉对照研究 | cron `0 23 1 * *`；手动 | `data`（研究报告、`studies/`） | `contents: write` |
| `feed-validate.yml` | 校验签名投递并并入 | push `main` 的 `feed/inbox/**`；`pull_request_target`（只校验）；`repository_dispatch`（`openclaw-report`） | `data`（报告、索引）；`main`（删除已并入的 inbox 文件） | 校验 `contents: read`；发布 `contents: write` |
| `feed-watchdog.yml` | 审计新鲜度与一致性；盘中流断流时补跑；critical 时开 Issue | cron `0 9,21 * * *`、`25 0-20/1 * * 1-5`；手动 | `data`（`health.json`）；`live`；Issue | `contents: write`、`issues: write` |
| `intraday-report.yml` | Actions 盘中备胎（三轮，自续链） | cron `*/15 0-20 * * 1-5`；相关脚本 push；手动 | `live` | `contents: write`、`actions: write` |
| `openclaw-watchdog.yml` | 检查盘前/收盘前报告是否送达，维护滚动 Issue | cron `40 13 * * 1-5`、`45 19 * * 1-5`；手动 | Issue | `contents: read`、`issues: write` |
| `data-maintenance.yml` | 每月归档超期 feed 文件；切换期从 `main` 同步 | cron `17 3 1 * *`；手动（`archive` / `sync-from-main`） | `data`；Release `feed-archive-YYYY-MM` | `contents: write` |

## Variables 与 Secrets

- Variable `EDGE_BASE`：可选的自定义 Edge 地址，注入 Pages 构建。
- Secret `FEED_HMAC_SECRET`：外部报告接入必需；参与签名的内部报告生产者也会使用。
- 内置 `GITHUB_TOKEN`：`actions/checkout` 为写入任务保留它用于推送；部分步骤显式映射为 `GH_TOKEN`，供 `gh` 和 REST 调用使用。

完整归属见 [配置](../configuration.md)。重跑时不要打印 token、HMAC 或 DSN。

## 手动操作

- 写入任务从 `main` 手动触发；发布脚本总是写 `data`，与触发分支无关。
- 重跑前先看上一次运行和 `data` 分支的最新提交。能重跑失败任务时，优先重跑失败任务。
- `feed-validate.yml` 声明了 `workflow_dispatch`，但两个任务都不接受这个事件，手动触发是空跑。
- 切换写入目标或修复数据时，可以手动运行 `data-maintenance.yml` 的 `sync-from-main`；只有 `main` 的 `index.json` 比 `data` 新时才会执行。
- 修正数据：向 `data` 提交新的提交，不要强推。

## 故障排查

- **watchdog**：直接捕获 `audit_feed.py` 的退出码；即使审计报告 critical，也照常发布 `health.json`。盘中补跑失败时这一步仍退出 0，绿色运行不代表 `live` 快照是新的。
- **funds-13f**：发布失败时任务失败、不开 Issue；没有新数据时也不开 Issue。
- **openclaw-notes**：单个标的失败会重试一次，最后打印失败清单；可能以退出码 0 发布部分覆盖。
- **openclaw-watchdog**：Issue 的创建、编辑、关闭失败都被吞掉，以 Issue 列表为准。
- **Hyperliquid 与研究发布**：`publish_report()` 失败只打印、不让任务失败（计划随工作流合并修复）。
- **intraday-report 与 watchdog 的 `live` 推送**：尽力而为；以 `live` 上的 `at` 和 `producer` 字段为准。

对任何写入任务，都要核对运行的检出 SHA、`data` 分支上的结果提交和预期路径。脚本有意吞掉失败时，绿色运行不能作为证据。

## 变更清单

- 工作流的文件名、触发、权限、并发、命令或写入目标变了，同步更新上面的清单。
- 新的写入任务必须走 `publish_data.py`，并列出确切路径或子目录。
- `scripts/tests/test_workflow_policy.py` 只加真正的安全不变量（权限、写入目标、不可信输入）；语法和常见陷阱交给 actionlint 和 zizmor。
- 提交前运行：

```bash
actionlint
zizmor --offline --min-severity medium --config .github/zizmor.yml .github/workflows
python scripts/tests/test_workflow_policy.py
```

## 已知限制

- 没有读取方可验证的跨文件快照清单，也没有回滚清单。
- 生成数据只进 `data`，不会触发 CI；Pages 也不会因数据更新而重建。
- 部分工作流有意或无意吞掉生产者、推送、自续链或 Issue 操作的失败。
- 工作流尚未合并（目标约 7 个，见重构计划）。
