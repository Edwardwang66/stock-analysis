# 仓库瘦身与重构执行计划

> **Status:** Accepted implementation plan
> **Scope:** 2026-12 起的仓库瘦身、结构重构与语言规范；取代 2026-07 程序设计中尚未执行的 Stage 2–4。
> **Last verified commit:** `99deb3ce21a7f311728e4b214431913fb3bab313`

## 1. 为什么重构

2026-12-03 盘点的事实：

- `main` 跟踪 2922 个文件，其中 2440 个是 `feed/` 生成数据（29MB），`hl-monitor` 与 `routine` 报告只增不删。
- 3604 次提交中最近 800 次全部来自机器人，单月约 330 次；最后一次人工合并在 2026-07 底。
- 约 400 张机器人 Issue 未关闭（日报、选股、OpenClaw 缺投）。
- 治理代码（文档门禁、工作流快照测试、锁校验、Dependabot 闸门）约 1.16 万行，超过后端 2151 行与前端 8471 行。
- `docs/` 约 1.53 万行，其中 1.11 万行是已执行完的阶段计划；另有 12 个只剩跳转的占位页。
- 机器人推送不触发 CI，`main` 的 tests/docs 门禁自 2026-07-26 起未运行，文档门禁实际已红。
- 指标、信号、缠论有前端 TS、`backend/app/analysis`、`scripts/chan_engine.py` 三套实现；26 个 Python 文件靠修改 `sys.path` 互相导入。
- 7 份哈希锁文件、两套 Python 版本矩阵；Dependabot 的 pip PR 无法通过锁复现。

结论：先做减法（数据、治理、文档），再动结构。

## 2. 已确认的决策（2026-12-03）

| # | 议题 | 决定 |
|---|---|---|
| D1 | 语言 | 界面默认英文，中文为第二语言（翻译词典）；文档与提交说明用中文；代码标识符、目录名、schema 字段、提交类型前缀用英文。 |
| D2 | FastAPI 后端 | 下线托管（Render、keep-warm、`API_BASE`）；代码作为库并入 `stock_core`。 |
| D3 | OpenClaw / Winter 外部代理 | 重构：用仓库内可控、稳定的服务替换外部进程，保留同一发布与校验路径。 |
| D4 | 历史数据 | 超出保留期的数据打包归档，不直接删除。 |
| D5 | 深度研究引擎 PR #177 | 先关闭，作为阶段 3 待办在新结构上重做。 |
| D6 | 2026-07 程序设计 Stage 2–4 | 按本计划裁剪：保留数据出库、Python 单包、分析去重；推迟全量 schema 代码生成、DataGateway 双 profile、analysis-cli。 |

## 3. 目标指标

| 指标 | 基线 | 目标 |
|---|---|---|
| `main` 跟踪文件数 | 2922 | ≤ 400 |
| `main` 每月机器人提交 | ≈ 330 | 0 |
| 未关闭 Issue | ≈ 400 | ≤ 10 |
| 工作流数量 | 19 | ≈ 7 |
| Python 锁文件 | 7 | 1 |
| 文档行数 | ≈ 15300 | ≤ 2500 |
| 治理代码行数 | ≈ 11600 | ≤ 1500 |
| 修改 `sys.path` 的文件 | 26 | 0 |
| 顶层目录 | 11 | 6 |

## 4. 执行清单

### 阶段 0：止血与冻结

- [x] 并入 #305 的链路修复、Issue 去噪与统一导航（合并后各工作流会自动关闭积压 Issue）。
- [x] 补登 2026-10 至 2026-12 研究快照的 Historical 头，文档门禁回绿。
- [x] 写入本计划与语言规范。
- [x] 关闭 #164（Vercel 草稿）、#177（D5）、#186/#187（Dependabot，阶段 2 重配后重新生成）。
- [ ] 本分支合入 `main` 后关闭 #305，确认积压 Issue 被自动清理。
- [ ] 逐个确认后删除陈旧分支（`claude/*`、`codex/stage-1-refactor`、`vercel/*`）。
- [ ] 评审未合并分支 `claude/brave-bardeen-g1v4rl`（2026-09-22，自述含 4 项严重修复，如盘中价格冻结）：有效部分并入阶段 5，其余丢弃。
- [ ] 冻结新功能直到阶段 3 完成。

### 阶段 1：数据出库与归档

- [ ] 新建 `data` 分支，所有 feed writer 改为推送到该分支。
- [ ] 抽出唯一的发布脚本（校验 → 提交 → 退避重试推送），所有 writer 共用一个并发组。
- [ ] 前端 feed 默认地址与 Pages 构建快照改为读 `data` 分支。
- [ ] 保留策略：`hl-monitor` 14 天，`routine` 与 `factory-local` 30 天；其余家族按需设定。
- [ ] 归档（D4）：每月把超期文件打包为 `feed-archive-YYYY-MM.tar.zst`，上传为 GitHub Release 附件，并在 `data` 分支维护归档索引；附件校验通过后才删除原文件。
- [ ] 月度研究不再向 `main` 写 `docs/study-*.md` 与 `backtest/sp600_universe.json`。
- [ ] 删除 `frontend/public/feed` 跟踪快照，换成少量开发 fixture。
- [ ] 新旧路径并行一周后，从 `main` 删除 `feed/` 数据，只留 schema 与说明。

验收：`main` 连续 7 天零机器人提交，线上数据新鲜度不下降。

### 阶段 2：治理瘦身与后端下线

- [ ] 删除 12 个跳转占位页与已执行的阶段计划；9 个 backtest README 合为 1 个；`research/`、`routines/`、`state/` 并入 `docs/` 或删除。
- [ ] 文档最终只保留：README、架构、运维、feed 数据契约、研究索引、合规、贡献规范（含语言规范）。
- [ ] 取消「Last verified commit」盖章与 `verification.json`，以普通链接检查替换 `check_docs.py`。
- [ ] `test_workflow_security.py`：保留 HMAC、路径穿越、ingress 等行为测试；工作流正文哈希快照改为 actionlint + zizmor + 小型策略测试。
- [ ] 依赖：单一 `pyproject.toml` + 一份锁文件，只保留 Python 3.11，重配 Dependabot。
- [ ] 工作流合并为约 7 个（ci、deploy、每日数据、盘中数据、周期数据、依赖、文档），公共步骤抽为 composite action。
- [ ] 修复已知吞错点（`tee` 吞退出码、推送重试无最终失败、发布失败退出码为 0 等）。
- [ ] 后端下线（D2）：删除 `render.yaml`、`keep-warm.yml`、Dockerfile/Procfile、`API_BASE` 变量及各工作流中的 health curl。

### 阶段 3：Python 单包、Agent 层重构与研究引擎

- [ ] 建立 `stock_core` 包：`providers`、`analysis`、`feed`、`research`，来源为 `backend/app` 与 `scripts/`、`backtest/` 的公共库。
- [ ] 合并 `scripts/chan_engine.py` 与 `backend/app/analysis/chan.py`。
- [ ] 定时任务改为薄 CLI；回测实验单独目录；删除全部 `sys.path` 修改。
- [ ] 测试统一迁移到 pytest。
- [ ] Agent 层（D3）：以仓库内定时任务直接调用托管 LLM API（密钥存 Actions Secret）生成盘前/收盘报告与个股解读，取代外部 OpenClaw/Winter 进程；输出走统一发布脚本与 report schema；失败时保留确定性兜底；删除 `openclaw-watchdog.yml`、`scripts/winter_*`、`state/` 与 `routines/winter-inbox.md`。先做选型对比（稳定性、成本、可观测性）再实施。
- [ ] 深度研究引擎（D5）：参考已关闭的 #177，在 `stock_core.research` 上重做，规模控制在原方案的一部分。

### 阶段 4：跨语言去重

- [ ] 分工：界面交互计算只在 TypeScript；批处理与研究只在 Python。
- [ ] 同一份 OHLCV fixture 驱动 TS 与 Python 的指标、信号、缠论对拍测试，容差显式。
- [ ] 为每个 feed 家族补 JSON Schema（目前只有 report），前端类型由 schema 生成。

### 阶段 5：前端整理与国际化

- [ ] 拆分大页面：`desk`、首页、`intel`、`symbol`，抽出 hooks 与展示组件。
- [ ] 拆分 `frontend/lib/datasource.ts`（报价、K 线、缓存、数据源）；移除硬编码 Vercel 默认地址与 FastAPI 适配路径（D2）。
- [ ] 国际化（D1）：全部界面文案进入 `en`/`zh` 词典，默认 `en`，清除页面内 `lang === "en" ? … : …` 三元表达式；名称语言切换并入同一机制。
- [ ] 为 `frontend/lib` 增加单元测试（指标、数据源回退顺序）。

### 阶段 6：收尾

- [ ] 按语言规范重写 README（≤ 120 行）。
- [ ] 顶层目录收敛到 6 个，更新工作流路径。
- [ ] 对照第 3 节指标逐项验收，删除兼容代码。

## 5. 语言规范（D1）

| 对象 | 语言 |
|---|---|
| 界面文案 | 默认英文，中文为翻译；新增文案必须同时提供两种语言 |
| 文档、提交说明正文、PR 描述 | 中文；专有名词与代码符号保留原文，不中英混写句子 |
| 代码标识符、文件与目录名、schema 字段、环境变量 | 英文 |
| 代码注释 | 中文或英文均可，同一文件保持一致 |
| 提交标题 | `类型: 中文说明`，类型用英文（如 `feed`、`docs`、`refactor`） |
| 工作流 `name` | 英文 |

## 6. 执行规则

- 每个阶段单独分支、单独合并；合并前 CI 全绿。
- 删除旧实现前，新路径须跑满一个完整调度周期，且可回滚。
- 安全修复不回退到 fail-open。
- 每完成一项即勾选本清单并更新第 3 节指标。
