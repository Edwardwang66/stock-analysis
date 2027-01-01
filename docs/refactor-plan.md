# 仓库瘦身与重构执行计划

已确认并在执行的计划：2026-12 起的仓库瘦身、结构重构与语言规范，取代 2026-07 程序设计中尚未执行的 Stage 2–4。

## 1. 为什么重构

2026-12-03 盘点的事实：

- `main` 跟踪 2922 个文件，其中 2440 个是 `feed/` 生成数据（29MB），`hl-monitor` 与 `routine` 报告只增不删。
- 3604 次提交中最近 800 次全部来自机器人，单月约 330 次；最后一次人工合并在 2026-07 底。
- 约 400 张机器人 Issue 未关闭（日报、选股、OpenClaw 缺投）。
- 治理代码（文档门禁、工作流快照测试、锁校验、Dependabot 闸门）约 1.16 万行，超过后端 2151 行与前端 8471 行。
- `docs/` 约 1.53 万行，其中 1.11 万行是已执行完的阶段计划；另有 12 个只剩跳转的占位页。
- 机器人推送不触发 CI，`main` 的 tests/docs 门禁自 2026-07-26 起未运行，文档门禁实际已红。
- 指标、信号、缠论有前端 TS、`backend/app/analysis`、`stock_core/jobs/chan_engine.py` 三套实现；26 个 Python 文件靠修改 `sys.path` 互相导入。
- 7 份哈希锁文件、两套 Python 版本矩阵；Dependabot 的 pip PR 无法通过锁复现。

结论：先做减法（数据、治理、文档），再动结构。

## 2. 已确认的决策（2026-12-03）

| # | 议题 | 决定 |
|---|---|---|
| D1 | 语言 | 界面默认英文，中文为第二语言（翻译词典）；文档与提交说明用中文；代码标识符、目录名、schema 字段、提交类型前缀用英文。 |
| D2 | FastAPI 后端 | 下线托管（Render、keep-warm、`API_BASE`）；代码作为库并入 `stock_core`。 |
| D3 | OpenClaw / Winter 外部代理 | 重构：用仓库内可控、稳定的服务替换外部进程，保留同一发布与校验路径。2026-12-10 选型确认：方案 A，在仓库内工作流里直接调用模型 API，不引入代理；先修时钟。 |
| D4 | 历史数据 | 超出保留期的数据打包归档，不直接删除。 |
| D5 | 深度研究引擎 PR #177 | 先关闭，作为阶段 3 待办在新结构上重做。 |
| D6 | 2026-07 程序设计 Stage 2–4 | 按本计划裁剪：保留数据出库、Python 单包、分析去重；推迟全量 schema 代码生成、DataGateway 双 profile、analysis-cli。 |

## 3. 目标指标

| 指标 | 基线（2026-12-03） | 当前（2026-12-13） | 目标 |
|---|---|---|---|
| `main` 跟踪文件数 | 2922 | 387 | ≤ 400 |
| `main` 每月机器人提交 | ≈ 330 | 2026-12-09 15:11 UTC 切换后为 0 | 0 |
| 未关闭 Issue | ≈ 400 | 6（每类一张滚动 Issue） | ≤ 10 |
| 工作流数量 | 19 | 6（定时任务合并进 `jobs.yml`） | ≈ 7 |
| Python 锁文件 | 7 | 1 | 1 |
| 文档行数 | ≈ 15300 | 约 2350（`docs/` 内维护文档约 830，其余为历史研究与月度研究快照） | ≤ 2500 |
| 治理代码行数 | ≈ 11600 | 438 | ≤ 1500 |
| 修改 `sys.path` 的文件 | 26 | 0 | 0 |
| 顶层目录 | 11 | 5（`docs`、`feed`、`frontend`、`stock_core`、`tests`） | 6 |

## 4. 当前进度与下一步（2026-12-13）

阶段 0–6 全部完成；陈旧分支清理按用户决定推迟。模型的真实试跑已在 2026-12-16 跑通（见下面「真实试跑结果」），个股解读已放到全池。计划内的事项全部完成。

| PR / 分支 | 内容 | 状态 |
|---|---|---|
| [#466](https://github.com/edwardwang66/stock-analysis/pull/466) `claude/keen-hopper-gjt2w4` | 阶段 0 止血 + 阶段 2 治理瘦身与后端下线 | 2026-12-09 squash 合并（`e3db52de`） |
| [#470](https://github.com/edwardwang66/stock-analysis/pull/470) `claude/stage-1-data-branch` | 阶段 1 数据出库与归档；`brave-bardeen` 审计修复；`CLAUDE.md` | 2026-12-09 15:11 UTC squash 合并（`95646b78`），按用户决定在美股交易时段切换 |
| `data` 分支 | feed 数据（孤儿分支，2026-12-08 建立） | 所有写入任务已切换到此；6–10 月已归档到 5 个 Release |
| [#476](https://github.com/edwardwang66/stock-analysis/pull/476) | 修复：`checkout` 让工作区与 `data` 完全一致（此前按目录发布会把已归档文件加回 `data`）；归档合并已有附件 | 2026-12-10 合并，重跑归档后 114 个文件已重新归档 |
| [#477](https://github.com/edwardwang66/stock-analysis/pull/477) | 任务时钟：心跳链全天运行并准点触发各定时工作流 | 2026-12-10 合并；第一棒心跳即补跑了 4 个滞后任务 |
| [#478](https://github.com/edwardwang66/stock-analysis/pull/478) | 阶段 3a：Python 收拢为 `stock_core` 包，测试迁到 pytest，删除后端 HTTP 层与 Winter 代码 | 2026-12-10 合并（`5ed287dd`）；合并后各写入任务在新结构上运行成功 |
| [#479](https://github.com/edwardwang66/stock-analysis/pull/479) | 阶段 3b 第 2 步：个股解读的模型撰写层（`stock_core/model/`），默认只对前 10 只试跑 | 2026-12-10 合并（`1129954e`）；真实模型调用要等用户配好密钥 |
| [#480](https://github.com/edwardwang66/stock-analysis/pull/480) | 阶段 3b：选股前瞻胜率与事件热度榜改在 Actions 里计算 | 2026-12-10 合并（`d7293c5a`） |
| [#481](https://github.com/edwardwang66/stock-analysis/pull/481) | 阶段 4：TS 与 Python 对拍基准、缠论实现合并、删除没有调用方的 Python 分析模块 | 2026-12-10 合并（`e7f093a2`） |
| [#482](https://github.com/edwardwang66/stock-analysis/pull/482) | 阶段 4：缠论统计改为逐日滚动识别；修复二买、二卖不出现 | 2026-12-10 合并（`0a5c9aa7`） |
| [#483](https://github.com/edwardwang66/stock-analysis/pull/483) | 阶段 4：各 feed 家族的 JSON Schema、审计校验与前端类型生成 | 2026-12-10 合并（`9c865b28`） |
| [#484](https://github.com/edwardwang66/stock-analysis/pull/484) | 阶段 5a：数据源拆分、删除后端适配、`lib` 单元测试 | 2026-12-10 合并（`3e8afb29`） |
| [#488](https://github.com/edwardwang66/stock-analysis/pull/488) | 阶段 3b 第 3 步：盘前与收盘前简报；模型输出的数字核对；删除外部代理的遗留代码 | 2026-12-13 合并（`9acb437b`） |
| [#490](https://github.com/edwardwang66/stock-analysis/pull/490) | 阶段 5b：国际化与大页面拆分；修复水合错误 | 2026-12-13 合并（`74785354`） |
| [#491](https://github.com/edwardwang66/stock-analysis/pull/491) | 阶段 3：研究简报（D5 的精简重做） | 2026-12-13 合并（`ff24badd`） |
| [#493](https://github.com/edwardwang66/stock-analysis/pull/493) | 工作流合并为 6 个；报告发布失败不再静默；剩余英文文档改写为中文 | 2026-12-13 合并（`1e32a153`）；合并后时钟按任务名准点触发 |
| [#494](https://github.com/edwardwang66/stock-analysis/pull/494) | feed 结构化字段，英文界面下方法论、盘中事件与指数名称按语言显示 | 2026-12-13 合并（`20d418df`） |
| [#496](https://github.com/edwardwang66/stock-analysis/pull/496) | 修复：watchdog 审计因缺少 jsonschema 崩溃，`health.json` 自 12-10 起停更（#483 引入） | 2026-12-13 合并（`90225523`）；重跑后 critical=0，误开的 Issue #485 自动关闭 |
| [#495](https://github.com/edwardwang66/stock-analysis/pull/495) | 阶段 1 收尾：删除 `main` 上的旧 feed 数据与切换期工具 | 2026-12-13 合并 |

需要用户处理：
1. Variable `API_BASE` 与 Render 服务：用户 2026-12-16 确认已删除、已停掉（代理拦了变量接口，代理一侧无法复核）。
2. 模型费用：个股解读已放到全池（`jobs.yml` 里 `NOTES_MODEL_LIMIT` 的默认值由 10 改为 0），档位由用户在 2026-12-16 确定为 Opus 5.5。放量后的第一次全量运行（数据提交 `fa2c39c0f`）：94 次调用全部成功，92 份通过校验，2 份（RKLB、ROKU）因数字对不上保留规则版，实际 3.56 美元；当时按每月约 22 次算约 78 美元。2026-12-31 复核：之后 12 次运行每次 3.56–5.57 美元、平均约 4.47 美元，因为选股命中变多，每次撰写的只数从 94 涨到最多 146；按平均算约 98 美元/月，按最近几天的规模约 115–120 美元/月。2027-01-01 按用户决定改走批量接口（五折）：全池照写，档位不变，日报等解读写完再发。还想省：把 Variable `STOCK_MODEL` 设为 `claude-sonnet-5-5`（约一半，未实测），或把 Variable `NOTES_MODEL_LIMIT` 设为 `10`；删掉 Secret `ANTHROPIC_API_KEY` 则全部回到规则版。
3. 陈旧分支：用户 2026-12-16 要求清理；本会话没有删除分支的权限，需要在本地执行阶段 0 里的命令。
4. SEC 财报数字（2026-12-16 已修）：`stock_notes.py` 请求 `sec.gov` 时原来的 User-Agent 不带邮箱，被 403 拦下，美股解读的 earnings 一直是「本轮未取得」。按你的决定改成与 `funds_13f.py` 相同的占位写法（`admin@example.com`），实测 AAPL、NVDA 的营收、净利润、EPS 都能取到；GitHub noreply 地址实测仍被 403。占位地址不是真实联系方式，SEC 以后可能拦；要换真实邮箱时在仓库 Secret `SEC_CONTACT_EMAIL` 里填上即可（`stock_core/sec.py` 读取，邮箱不进公开仓库）。另外 `_latest_sec_fact` 取的是最新一份 10-Q/10-K 里的数，10-Q 可能是年初至今的累计值，解读里按「事实摘录」对待。

真实试跑结果（2026-12-16，`jobs.yml` 的 `stock-notes` 任务，Messages API，`claude-opus-5-5`，effort `medium`，数据提交 `b6f3b2da8`）：
- 前 10 只各调用 1 次，10 次全部成功，10 份解读全部通过校验并以 `model-notes` 发布；没有回退到别的模型。
- 用量（`feed/stock-notes/model-usage.json`）：输入 6,627、输出 18,820（含思考）、缓存读取 10,068、缓存写入 6,712 token；按标价估算 0.4385 美元，每只约 0.044 美元。
- 外推：全池约 100 只，每次约 4.4 美元；每周 5 次、每月约 22 次，Opus 5.5 约 96 美元/月，Sonnet 5.5 约一半，Haiku 5.5 约 2–3 美元/月（后两档没有实测，按标价比例推算）。
- 观察：美股 8 只都用上了 SEC 财报数字并写了 fundamentals；模型按提示词原样引用数字，营收写成 `293681000000` 这种长串，可读性一般；10-Q 是否为累计口径，模型自己在正文里说明了「无法判断」。

本地试跑结果（2026-12-15，没有 API 密钥，由本会话驱动 Opus 5.5 子代理、effort high 代替一次 Messages API 调用，输出再走仓库的 `model_note` 校验）：
- 范围：自选池前 10 只（AAPL、NVDA、TSLA、600519、300750、BE、CRWV、INTC、LITE、CORZ），事实包由 `gather_facts` 当天实取。
- 第一轮 10 只里 8 只通过；2 只（CRWV、INTC）因为转述新闻标题里的 buying opportunity 写出「买入」被整份作废。提示词补了一句不要用这几个词之后重写，2 只都通过。没有一个数字对不上事实包。
- 倾向：规则版这 10 只是 9 个中性、1 个看多；模型版是 7 个看空、2 个中性、1 个看多（含重写的 2 只），方法论字段（TD9、52 周位置、SuperTrend、缠论）都落到了 thesis 和 view 里。
- 顺带修了一个校验缺陷：`SuperTrend(10,3)` 会被当成数字 103 而判为对不上（系统提示里就有这个写法）。
- 没量到的：真实 token 用量与费用、结构化输出和服务端回退在 API 上的表现。按文字长度粗估，每只输入约 1,100–1,650 token（其中系统提示约 850–1,260）、可见输出约 850–1,250 token，思考 token 不可见；折合 Opus 5.5 每只约 0.03–0.08 美元，全池 100 只每个交易日约 3–8 美元。这只是估算，以第一晚的 `model-usage.json` 为准。

代理可以接着做：
- 研究简报的三项「需关注」已在 2026-12-16 排查：
  - 熔断标的仍在簿里：引擎行为符合设计（熔断把目标仓位置零，存量按 `trade_rate` 每日 15% 退出），问题在告警文案写「已自动排除」且只列前 10 只。告警改为如实披露仍在簿里的标的并附完整名单，简报改为核对披露与簿是否一致。
  - dsr 全部低于 0.05：这是真实结论，不是计算错误。统计套利引擎扣成本后的年化 Sharpe 为负（全样本约 −0.32，holdout 约 −0.51），毛 Sharpe 约 0.04，成本吃掉了全部收益；报告自己的结论是按 R4/R5 应淘汰。用户 2026-12-30 决定停用，见下。
  - 因子账本没有 PBO：简报核对了一个账本从不写的字段。因子工厂的门控是相依 FDR、|t|≥3 与净成本，不含 PBO；简报改为核对被放行的候选有没有对得上的 t 值。当前 120 条全部被拒，|t| 最大 1.92，广度门控账本自述未实现。
- 统计套利引擎已停用（2026-12-30，用户决定）：
  - 停掉：每小时的引擎运行、持仓簿 `signals/latest.json`、月度 PBO 与下沉研究（`monthly-studies` 任务），以及情报页的引擎与持仓簿区块、研究简报里核对它们的 6 个问题、审计里对应的检查。
  - 保留：市场状态、拥挤告警和公式因子工厂不依赖引擎，由新任务 `market-state` 每个工作日收盘后运行一次。原来 22:30 那一班会复用 14:20 缓存的行情，市场状态实际停在前一个交易日；现在每次重新下载。
  - 引擎与两份月度研究的代码留在 `stock_core/research/`，只供手动复现；依据与命令见 [研究说明](../stock_core/research/README.md#停用的统计套利引擎)。旧持仓簿按 D4 归档到 Release，不直接删除。
- 盘中快照 2026-12-14 至 12-31 全部为空（2026-12-31 发现并修复）：#495 删掉 `main` 上的 feed 数据之后，心跳没有改成先取 `data` 分支，候选池一直是 0 只；失败又被 `|| true` 吞掉，任务始终是绿的。现在心跳先取数据，空快照不落盘，审计把「有时间戳但没有报价」列为严重问题，策略测试要求读 feed 的任务先取 `data`。
- 涨跌幅基准（2026-12-31 发现并修复）：前后端都拿 Yahoo 的 `chartPreviousClose` 当昨收，而上证、恒指和三个美股期货的这个字段会滞后一个交易日，涨跌就成了两天的累计（12-31 实测：恒指显示 +1.23%，实际 +0.22%；标普期货显示 −1.31%，实际 −0.46%）。首页指数条、总览、盘前简报与日报都受影响，个股没有受影响（全站 362 个标的逐一核对）。现在两种语言都从日线取上一交易日收盘，用 `tests/fixtures/parity/yahoo-quotes.json` 对拍；`market/history.json` 里历史行的涨跌幅由市场快照任务按日线重算。
- 自有 Edge 报价代理（2026-12-31 发现并修复）：6 月接入以来，GitHub Pages 站点其实从没用上过它。站点开了 `trailingSlash`，`/api/quote` 会先回 308 跳到 `/api/quote/`，而跳转响应没有 CORS 头，浏览器直接拦下，报价只能逐只走不稳定的公共代理。现在客户端请求带斜杠的地址，服务端冒烟测试按浏览器的条件检查（不跳转、允许跨域）。

## 5. 执行清单

### 阶段 0：止血与冻结

- [x] 并入 #305 的链路修复、Issue 去噪与统一导航（合并后各工作流会自动关闭积压 Issue）。
- [x] 补登 2026-10 至 2026-12 研究快照的 Historical 头，文档门禁回绿。
- [x] 写入本计划与语言规范。
- [x] 关闭 #164（Vercel 草稿）、#177（D5）、#186/#187（Dependabot，阶段 2 重配后重新生成）。
- [x] 关闭 #305：它的 4 个提交已原样并入 #466，2026-12-09 以「被 #466 取代」关闭。
- [x] 清理积压 Issue：#466 于 2026-12-09 合入 `main`。同日把 405 张积压机器人 Issue 批量关闭，0 失败；每类只保留最新一张（日报、选股、盘前缺投、收盘前缺投、13F），之后由已合并的工作流按「每类一张滚动 Issue」维护。
- [待用户执行] 删除陈旧分支：2026-12-16 用户要求清理。本会话的 git 代理不允许删除分支和推送标签（HTTP 403，12-16 再次确认），所以需要在本地仓库执行下面的命令。2026-12-09 的核对结果如下，另加本轮重构已合并的 22 个 `claude/*` 分支（对应 #466–#504，全部已合并）：

  | 分支 | 独有提交 | 备份 | 处理 |
  |---|---|---|---|
  | `claude/ecstatic-heisenberg-u1votq`、`claude/upbeat-albattani-taFAm`、`codex/stage-1-refactor` | 0 | 不需要 | 直接删除 |
  | `claude/stock-platform-research-V6KoP` | 1 | 已关闭 PR #8 保存 | 直接删除 |
  | `dependabot/pip/backend/uvicorn-0.52.0`、`vercel/install-and-configure-vercel-w-emckba` | 1 | 已关闭 PR #186、#164 保存 | 直接删除 |
  | `claude/wizardly-lovelace-ui2osp` | 4 | 已并入 #466；PR #305 保存 | 直接删除 |
  | `claude/bold-hawking-y8txah`、`claude/framework-refactor-prep-noh5g3`、`claude/investment-system-agents-x17liw` | 4、1、44 | 无 | 先打 `archive/*` 标签再删除 |
  | `claude/brave-bardeen-g1v4rl` | 1 | 代码已并入 #470；审计报告只在该分支 | 先打 `archive/*` 标签再删除 |
  | `claude/deep-research-automation-dxfu36` | 131 | 已关闭 PR #177 保存 | 阶段 3 已完成，直接删除 |
  | 本轮重构的 22 个 `claude/*` 分支（见命令） | — | 均已 squash 合并进 `main` | 直接删除 |

  在本地仓库执行：

  ```bash
  git fetch origin
  for b in claude/bold-hawking-y8txah claude/framework-refactor-prep-noh5g3 claude/investment-system-agents-x17liw claude/brave-bardeen-g1v4rl; do git tag -a "archive/${b//\//-}" "origin/$b" -m "归档陈旧分支 $b"; done
  git push origin 'refs/tags/archive/*'
  git push origin --delete claude/ecstatic-heisenberg-u1votq claude/upbeat-albattani-taFAm codex/stage-1-refactor claude/stock-platform-research-V6KoP dependabot/pip/backend/uvicorn-0.52.0 vercel/install-and-configure-vercel-w-emckba claude/wizardly-lovelace-ui2osp claude/bold-hawking-y8txah claude/framework-refactor-prep-noh5g3 claude/investment-system-agents-x17liw claude/brave-bardeen-g1v4rl claude/deep-research-automation-dxfu36
  git push origin --delete claude/chan-point-in-time claude/deep-research claude/feed-schemas claude/feed-structured claude/fix-checkout-mirror claude/fix-watchdog-audit claude/job-clock claude/keen-hopper-gjt2w4 claude/model-briefs claude/model-layer claude/notes-rollout-179743251125663 claude/pilot-grounding-179732779412086 claude/pilot-result-17974322992468 claude/sec-user-agent-179741419125329 claude/stage-1-cleanup claude/stage-1-data-branch claude/stage-4-parity claude/stage-5-frontend claude/stage-5-i18n claude/stage-6-docs claude/stock-core claude/winrate-heat
  ```

  以后可以在仓库 Settings → General 勾选「Automatically delete head branches」，PR 合并后分支会自动删除。
- [x] 评审未合并分支 `claude/brave-bardeen-g1v4rl`（2026-09-22）：12 项审计修复全部仍然有效，已原样拣选进 #470（含开盘时段股价冻结、跨币种夜盘、screener 日期口径等）；缠论笔缺陷在两份 Python 实现里同样存在，一并修复并加回归测试。审计报告留在原分支。
- [x] 冻结新功能直到阶段 3 完成：已写入 `CLAUDE.md` 的「必须遵守」，后续会话只做计划内的工作和缺陷修复。

### 阶段 1：数据出库与归档

- [x] 新建 `data` 孤儿分支（2026-12-08，初始内容为 `main` 的 `feed/` 快照）。
- [x] 唯一的发布脚本 `stock_core/feed/publish.py`：`checkout` 叠加 `data` 最新数据；`publish` 只提交相对基准真正变化的文件，推送被拒时在新基础上重新叠加并重建索引，最多重试 5 次后失败；`sync` 供切换期使用，并有「`main` 必须比 `data` 新」的保护。各写入任务保留各自的并发组，不共用一个：共用的话，排队中的运行会被 GitHub 取消。冲突交给发布脚本处理。
- [x] 12 个写入工作流全部改用发布脚本；除 inbox 清理外不再推送 `main`，由策略测试保证。
- [x] 前端默认地址、Pages 构建快照、`openclaw_daily.py`、外部代理提示词改为读 `data` 分支。
- [x] 保留策略：`hl-monitor` 14 天，`routine`、`factory-local` 30 天，screener 每日存档与分析 Markdown 90 天，按整月归档。
- [x] 归档（D4）：`stock_core/feed/archive.py` + `data-maintenance.yml`。按「月份 × 家族」打包为 `feed-YYYY-MM-<家族>.tar.gz`（改用 gzip，无需额外依赖），上传到 `feed-archive-YYYY-MM` Release，下载回来核对 SHA-256 与文件清单后才删除；`feed/archive/index.json` 记录归档清单，`index.json` 增加 `archived_reports`。
- [x] 月度研究输出改到 `data` 分支 `feed/studies/`，S&P600 成分股缓存也存在那里，跨月复用。
- [x] `frontend/public/feed` 跟踪快照（183 个文件、落后 175 天）缩减为 3 个开发兜底文件；审计去掉「捆绑快照落后」提示。
- [x] `docs/data-contracts/feed.md` 并入 `feed/README.md`；工作流运维文档改写为中文。
- [x] 切换（2026-12-09）。用户选择在美股交易时段立即切换，实际顺序做了调整：
  - 15:11 先在本地把 `main@94cdc502` 的 `feed/` 同步到 `data`，然后立即合并 #470。这样合并后最先运行的写入任务不会抢在同步之前更新 `data`、触发同步保护，导致缺数据。同步与合并之间 `main` 没有新写入。
  - 合并触发的 `daily-screener`、`chan-stats`、`market-snapshot` 在同一分钟内各自提交到 `data`，互不冲突；`main` 无机器人提交。
  - Pages 从 `data` 快照构建部署成功；raw `data/feed/index.json` 正常更新。
  - 15:43 手动触发 alpha-routine（GitHub 定时调度对它延迟严重），报告、信号、市场状态与 `index.json` 经清单发布到 `data`；索引在归档后的基础上重建，归档计数保持不变。
  - 15:13 运行 `archive`：建立 `feed-archive-2026-06` 至 `-10` 共 5 个 Release、21 个附件，归档 1653 个文件（压缩后 2.5 MB）。`data` 上的报告从 1762 份降到 223 份，分支文件从 2480 个降到 831 个。
- [x] 观察期：原定一周（到 2026-12-16），2026-12-13 提前结束。依据：切换后 `main` 没有机器人提交；各类写入任务都已在 `data` 分支上运行过（含工作流合并之后）；修复审计崩溃（#496）后 watchdog 审计 critical=0。删除可以用一次 revert 恢复。
- [x] 一周后从 `main` 删除 `feed/` 数据（2,480 个文件），只留 `schema/` 与说明（`inbox/` 由外部接入按需创建），`.gitignore` 挡住其余 feed 路径；同时删除切换期工具：`publication.py` 的 `stage` 子命令与暂存函数、`publish sync` 与 `data-sync-from-main` 任务，以及 CI 里针对 feed 数据的路径过滤。
- [x] 工作流合并：13 个定时工作流合并为 `jobs.yml`（见阶段 2）。

切换步骤（阶段 0+2 的 #466 与本阶段 PR 都合并后执行）：

1. 选交易时段以外合并本阶段 PR，例如周末。此后所有写入任务只写 `data`。
2. 立即手动运行 `Data maintenance` → `sync-from-main`，把合并前最后一刻 `main` 上的数据补到 `data`。如果期间已有写入任务更新了 `data`，保护机制会拒绝执行；这时空档里丢失的只是少量报告，可以接受。
3. 确认 `https://raw.githubusercontent.com/<owner>/<repo>/data/feed/index.json` 的 `updated_at` 在前进，并手动触发一次 `deploy-pages.yml`。
4. 手动运行一次 `Data maintenance` → `archive`，把 6–10 月的超期文件归档。
5. 观察一周：`main` 没有机器人提交，watchdog 无 critical。

验收：`main` 连续 7 天零机器人提交，线上数据新鲜度不下降。

### 阶段 2：治理瘦身与后端下线（先于阶段 1 执行）

- [x] 删除 12 个跳转占位页、已执行的阶段计划、`docs/rfcs/` 与 `docs/archive/`；8 份 backtest 历史研究 README、`research/` 与两份历史调研移入 `docs/research/history/`，`backtest/` 只留一份 README。
- [x] `routines/`、`state/` 随阶段 3 的 Agent 层重构删除（`state/` 在 3a，`routines/` 在 3b 第 3 步）。
- [x] 文档最终保留：README、架构、运维（部署与配置、工作流、例行报告）、feed 数据契约、外部报告接入、研究索引、方法论、合规；贡献规范与语言规范在 `CLAUDE.md` 与本计划第 6 节。`configuration.md` 与 `deployment-matrix.md` 已在阶段 3a 并入 `operations/deployment.md`。
- [x] 取消「Last verified commit」盖章与 `verification.json`，以 `stock_core/jobs/check_links.py`（约 100 行，含测试）替换 `check_docs.py`；`docs.yml` 并入 CI。
- [x] 删除 `test_workflow_security.py`（工作流正文快照）；HMAC、路径穿越、ingress 行为测试原本就在 `test_feed_*` 中保留。新增 `test_workflow_policy.py`（权限显式、禁止宽泛暂存 feed、`pull_request_target` 只读数据、Dependabot 合并固定 SHA、只读任务不保留凭据），CI 加 actionlint 与 zizmor。顺带修复 3 处模板注入与 1 处只读任务保留凭据。
- [x] 依赖：根目录 `requirements.in` + 带 pip-compile 文件头的哈希锁 `requirements.txt`，只保留 Python 3.11；删除 6 份旧锁、`check_lock_consistency` 与 3.12 矩阵。`pyproject.toml` 随阶段 3 的 `stock_core` 包引入。
- [x] Dependabot：pip 指向根目录锁文件并分组；`dependabot_merge_gate.py` 与旧自动合并工作流替换为 `dependabot-merge.yml`（CI 成功后按 CI 验证的 SHA 合并）。2026-12-09 已端到端跑通：pip 分组更新 #471 重新编译锁文件，CI 通过后被自动合并。这是 8 月以来第一个成功的 pip 更新。
- [x] 工作流合并为 6 个：`tests`、`deploy-pages`、`dependabot-merge`、`feed-validate`、心跳 `intraday-report`，以及承载全部 15 个定时任务的 `jobs.yml`（每个任务一个 job，按输入 `task` 选择，`run-name` 为任务名）；公共步骤抽为 `.github/actions/prepare`。任务时钟改为按任务名判断：查计划时刻之后有没有同名运行。代价：选股、缠论统计、盘前要素包、市场快照不再在相关脚本 push 时自动跑。
- [x] 修复已知吞错点：`tee` 吞退出码与推送重试无最终失败已随 #305 修复；推送失败由发布脚本统一以非零退出；Hyperliquid、研究脚本与因子工厂的报告没通过校验时，任务以 1 退出。
- [x] 后端下线（D2）：删除 `render.yaml`、`keep-warm.yml`、Dockerfile/Procfile/runtime.txt，Pages 构建不再注入 `API_BASE`，盘中任务去掉 health curl。仓库 Variable `API_BASE` 需由你在 GitHub 设置里删除。

### 阶段 3：Python 单包、Agent 层重构与研究引擎

- [x] 建立 `stock_core` 包（仓库根目录，从根目录以 `python -m stock_core.<子包>.<模块>` 运行，不需要安装）：
  - `feed`：原 `scripts/feed_*`、`publish_data`、`validate_feed`、`audit_feed`，模块名去掉重复前缀（`lib`、`publication`、`publish`、`validate`、`ingress`、`audit`、`archive`）。
  - `analysis` 与 `models.py`：原 `backend/app/analysis` 与 `backend/app/models.py`。
  - `research`：原 `backtest/` 的全部模块与数据文件。库与实验没有拆成两个目录：它们按文件位置读取同目录下的数据文件，拆开只增加改动，没有收益。
  - `jobs`：原 `scripts/` 下的定时任务与工具。
  - `paths.py`：统一的仓库根目录，取代各文件按自身位置推算。
- [x] 删除全部 `sys.path` 修改（26 个文件降到 0）。
- [x] 删除行情后端的其余部分（决策 D2）：FastAPI 入口、数据源、缓存与 K 线存储及其测试。它们在托管下线后没有任何调用方；`fastapi`、`uvicorn` 依赖一并移除。前端里遗留的 `NEXT_PUBLIC_API_BASE` 适配代码在阶段 5 移除。
- [x] 删除已停摆的 Winter 代码：`winter_intraday_loop.py`、`winter_pg/`、`state/`、`routines/winter-inbox.md`、个股解读里的 PostgreSQL 归档调用与 `psycopg2` 依赖。
- [x] 测试迁到根目录 `tests/`，统一用 pytest；新增入口测试：工作流里调用的每个 `python -m stock_core...` 都必须存在、可导入、带入口。
- [x] 文档随之重写为中文：README（约 115 行）、`docs/architecture.md`（取代 `current-architecture.md`）、`docs/operations/deployment.md`（合并 `configuration.md` 与 `deployment-matrix.md`）；`routines/methodology.md` 与 `daily-alpha-routine.md` 移到 `docs/`。
- [x] 合并 `stock_core/jobs/chan_engine.py` 与 `stock_core/analysis/chan.py`（阶段 4 完成）：算法统一放在 `stock_core/analysis/chan.py`，统计任务改名为 `stock_core/jobs/chan_stats.py`，只负责取数与汇总。
- [x] 模型分析层选型（D3，2026-12-10）。现状：外部代理 6 月中旬起已停摆。438 份个股解读全部来自规则兜底，没有一份由模型生成；5 角色报告停在 6 月 9 日；盘前、收盘前报告停在 6 月中旬；胜率与事件热度榜停在 6 月 10 日；`live` 快照全由 Actions 备胎产出。对比了四个方案：A 仓库内工作流直接调用模型 API；B Anthropic 托管代理加定时部署；C Claude Code 云端定时会话；D 自己机器上的代理。**选 A**：任务都是「取数 → 分析 → 校验 → 发布」的固定流程，不需要代理自行决定步骤；环节最少，调用次数固定、成本有上限，失败时保留规则兜底，仓库写权限不出仓库。
- [x] 任务时钟（方案 A 第 1 步，与模型无关，#477）：GitHub 自带 `schedule` 对本仓库中位延迟 4.5–7.8 小时，盘前要素包通常在开盘后才生成。改为由心跳链每轮调用 `stock_core/jobs/clock.py tick`，按 `.github/schedule.json` 准点触发；13 个工作流去掉各自的 `schedule`。
- [x] 个股解读（第 2 步）的代码：`stock_core/model/client.py` 封装 Messages API（结构化输出、系统提示缓存、服务端模型回退、用量与估算费用统计），`stock_core/model/notes.py` 定义提示词、输出 schema 与校验。`openclaw_daily.py` 拆成取数（`gather_facts`）与规则版（`rule_note`）：数字、方法论字段、来源链接始终由代码给出，模型只写叙述字段；输出含交易指令用词、字段为空、被截断或拒答时整份作废，该只保留规则版。没有 `ANTHROPIC_API_KEY` 时行为与之前完全一致。
- [x] 个股解读本地试跑（2026-12-15）：前 10 只由 Opus 5.5 子代理代替 API 调用，输出走仓库校验；补提示词后 10 只全部通过，修复 `SuperTrend(10,3)` 被当成 103 的校验缺陷。结果见第 4 节。
- [x] 个股解读真实试跑（2026-12-16）：用户加上密钥后，定时任务对前 10 只调用 Messages API，10 份全部通过校验；实测每只约 0.044 美元（Opus 5.5，effort medium）。结果见第 4 节。
- [x] 个股解读放量（2026-12-16）：`NOTES_MODEL_LIMIT` 的默认值改为 0，全池约 100 只都由模型撰写，档位 Opus 5.5 由用户确定（首次全量运行实测 3.56 美元，折合每月约 78 美元，低于放量前估算的 140–255 美元）。提示词允许把大额数字写成「亿」「万」。调整方式见第 4 节。2027-01-01 起收盘后的解读改走批量接口（五折，无时效保证，最多等 120 分钟，没有应答的同步补写）。
- [x] 盘前与收盘前报告（第 3 步）：`stock_core/jobs/market_brief.py` 与 `market-brief.yml`（12:55、19:45 UTC）。数据部分由代码整理，总是发布：隔夜期货与亚欧指数、加密、夜盘永续与昨日异动、看多清单、相对强度、缠论信号；收盘前另有盘中结构、当日事件、清单的拥挤与广度、对大盘的残差偏离；涉及的个股附方法论字段。有模型凭据时在最前面加一段解读。
- [x] 模型输出的数字核对（`stock_core/model/grounding.py`）：个股解读与简报里每个带小数或三位以上的数字，都必须能在事实包里找到（允许四舍五入、百分数与小数互换、换成万或亿为单位），否则整份作废、退回规则版或只发布数据。
- [x] 量化 5 角色报告不再生成：原来的「角色」是固定文案加几个统计量，五份里三份固定写 reject，没有分析内容；其中有用的统计（拥挤代理、广度、残差偏离）并入收盘前简报。盘中一句话解读不做：盘中事件已在 `/desk` 与热度榜展示。
- [x] 选股胜率与事件热度榜不再依赖本地数据库。胜率：`stock_core/jobs/winrate.py` 由 `daily-digest` 工作流每个交易日重算，口径从「选中价→现价」改为固定持有 1/5/20 个交易日；`history.json` 里 2026-12 之前的日期大多比入选价所在交易日晚 1–4 天（当时任务迟到），所以按入选价匹配日线来定位入选日。热度榜：心跳每轮把盘中事件累计进 `live` 分支的 `feed/intraday/event-heat.json`；同时修掉一个旧缺陷，上一轮快照超过 15 分钟（隔夜、断档）时不再把差值记成「5 分钟异动」。`data` 上的旧 `signals/event-heat.json` 留到阶段 1 收尾时删除。
- [x] 删除外部代理的遗留：`openclaw-watchdog.yml`（盘前、收盘前报告现在由仓库自己生成）、`openclaw_client.py`、`openclaw_intraday_update.py`、`routines/`、`docs/openclaw-stock-notes.md`。个股解读任务改名为 `stock_core/jobs/stock_notes.py` 与 `stock-notes.yml`，去掉投递模式与角色报告，规则版的来源标记改为 `rule-notes`。外部报告接入（`feed-validate.yml`）保留，说明改写为中文的 `docs/report-ingress.md`。
- [x] 深度研究引擎（D5）：`stock_core/research/deep_research.py`，约 360 行（#177 是 2,200 行）。保留原方案里有用的部分：用 feed 里已有的数据回答 10 个固定问题（持仓簿能否复算、被熔断的标的是否还在簿里、多少敞口并不均值回归、信号是否扛不住成本、deflated Sharpe、holdout 差距、因子账本门控证据、评分与 RS 是否同向、自选池的个股解读覆盖、面板新鲜度），每条结论带证据；样本不足或数据过旧的结论驳回但保留原因，缺数据的记为未答。去掉委员会角色、并发取证与单独的工作流：作为 `daily-digest` 的一步运行，结果写 `research/latest.json`，在 `/intel` 显示。#177 里「评分与 RS 名次符号相反」那条结论是误读（RS 是越大越强的百分位），重做时按正确方向计算，两者同向（Spearman 约 +0.74）。

### 阶段 4：跨语言去重

- [x] 分工：界面交互计算只在 TypeScript；批处理与研究只在 Python。删除没有调用方的 Python 筹码分布、资金流实现和旧的缠论移植版，`models.py` 只保留选股任务用到的两个模型。
- [x] 同一份 OHLCV fixture 驱动 TS 与 Python 的指标、信号、缠论对拍测试，容差显式：`tests/fixtures/parity/`（4 条序列），基准由 TypeScript 生成，`npm run test:lib`（容差 1e-12）与 `tests/test_parity.py`（容差 1e-9）都和它比较。前端 `lib` 的测试直接用 Node 自带的测试运行器和类型擦除，没有新增依赖。对拍发现并修掉一处差异：Python 的 ATR 用的是最近 14 根的简单平均，前端是 Wilder 平滑，已统一为后者（ATR 不参与评分）。
- [x] 缠论买卖点统计去掉未来信息：原先用整段数据一次识别买卖点，笔的端点要等后面的 K 线才能确认，5 日胜率约 90%，是事后结果。改为逐日滚动识别（`chan.rolling_points`）：每天只用截至当天的最近 250 根，买卖点第一次出现的那天记为信号，以当天收盘价入场；之后消失的买卖点仍然计入。40 只样本上各类买卖点的 5 日胜率回到 45%–53%。输出增加 `method: "rolling"`，页面据此标注口径。
- [x] 修复二买、二卖永远不出现：界面和 Python 的买卖点逻辑都只在最后一笔上找一买，再去找它之后的同向笔，这样的笔不存在。改为：最后两笔同向笔不背驰时再看前一对，前一对背驰且最后一笔没有破位，就是一买加二买。对拍基准增加了按 7 根步长截断重算的买卖点序列，六类买卖点两边都覆盖到。
- [x] 为每个 feed 家族补 JSON Schema，前端类型由 schema 生成：`feed/schema/` 下 25 份 schema 加一份清单 `families.json`（文件匹配规则、所在分支）。`stock_core/feed/contracts.py` 按清单校验，接入 feed 审计，不符合时在 `health.json` 里记 warn；`frontend/scripts/gen-feed-types.mjs` 生成 `frontend/lib/feed-types.ts`，取代 `feed.ts` 里 40 个手写类型，测试会检查生成结果与 schema 一致。合并时 `data` 与 `live` 分支上的 535 个文件全部符合。报告仍用原有的 `report.schema.json` 与更严格的校验。

### 阶段 5：前端整理与国际化

- [x] 拆分大页面：`desk`（886 行）、首页（528）、`intel`（517）、`symbol`（423）的路由文件都只剩状态组装（90–111 行），数据加载放进 hooks，各区块拆成 `frontend/components/<页面>/` 下的组件，单个文件不超过约 200 行。
- [x] 拆分 `frontend/lib/datasource.ts`：改成 `lib/datasource/` 下的 `types`、`http`、`cache`、`providers`、`quotes`、`bars` 六个模块，对外导出不变。删除 FastAPI 适配路径（`NEXT_PUBLIC_API_BASE`、健康检查、来源页的后端状态面板、搜索的后端分支）。库里不再写死 Vercel 地址：没有 `NEXT_PUBLIC_EDGE_BASE`、也不在 `*.vercel.app` 上时不用 Edge；GitHub Pages 的地址改在 `deploy-pages.yml` 里配置，可用仓库变量 `EDGE_BASE` 覆盖或设为 `off`。
- [x] 国际化（D1）：`frontend/lib/i18n/`，按命名空间分文件的 `en`/`zh` 词典（中文的类型由英文推出，缺键或多键过不了类型检查），默认英文；页面、组件与 `lib` 里生成展示文字的函数全部改用词典，三元表达式清零；名称语言切换并入同一开关。与 Python 或 feed 共用的中文标识词（看多、涨停、盘前等）保留在代码里，显示时经 `term()` 翻译。`scripts/tests/lib/han.mjs` 检查界面代码里残留的中文，词典测试检查两种语言的键与占位符一致。
- [x] 修复水合错误：首页、`desk`、`tracker`、`portfolio` 的时钟在静态 HTML 里写的是构建时的时间，开休市徽章也是构建时算的，React 丢掉整页服务端标记重新渲染（`main` 上就有）。改为挂载后再显示，两种语言 11 个页面都没有水合错误。
- [x] feed 里的中文文字：盘中事件增加 `kind`/`value`，个股解读的方法论增加结构化的 `methodology.data`（TD9 方向与计数、距高点与分位、SuperTrend 方向与翻转距离、缠论笔方向、位置与背驰），中文说明照旧保留；前端 `lib/feedText.ts` 按当前语言拼句，旧数据没有这些字段时原样显示。期货与指数名称改从名称库取。个股解读与简报的正文仍是中文：规则版与模型版是否出英文版，等模型试跑后再定。
- [x] 为 `frontend/lib` 增加单元测试：数据源回退顺序 10 个用例（用假的 `fetch` 记录请求顺序：Edge → 盘中快照 → 公共代理的固定次序、加密直连、缓存命中不发请求、全部失败时抛错），指标手算用例 6 个；与对拍、类型生成检查一起由 `npm run test:lib` 运行。

### 阶段 6：收尾

- [x] 按语言规范重写 README（≤ 120 行），并把现有英文维护文档统一改写为中文：合规、例行报告、研究索引与研究包说明；去掉维护文档里的英文 Status/Scope 头。月度研究快照与 `docs/research/history/` 是历史页，保留原样。
- [x] 顶层目录收敛到 5 个（`docs`、`feed`、`frontend`、`stock_core`、`tests`），工作流路径已随之更新。
- [x] 对照第 3 节指标逐项验收，删除兼容代码（见第 3 节当前值；兼容代码随阶段 1 收尾删除）。

## 6. 语言规范（D1）

| 对象 | 语言 |
|---|---|
| 界面文案 | 默认英文，中文为翻译；新增文案必须同时提供两种语言 |
| 文档、提交说明正文、PR 描述 | 中文；专有名词与代码符号保留原文，不中英混写句子 |
| 代码标识符、文件与目录名、schema 字段、环境变量 | 英文 |
| 代码注释 | 中文或英文均可，同一文件保持一致 |
| 提交标题 | `类型: 中文说明`，类型用英文（如 `feed`、`docs`、`refactor`） |
| 工作流 `name` | 英文 |

## 7. 执行规则

- 每个阶段单独分支、单独合并；合并前 CI 全绿。
- 删除旧实现前，新路径须跑满一个完整调度周期，且可回滚。
- 安全修复不回退到 fail-open。
- 每完成一项即勾选本清单，更新第 3 节指标和第 4 节进度。
- 新会话先读仓库根目录的 `CLAUDE.md`，再从第 4 节接着做。
