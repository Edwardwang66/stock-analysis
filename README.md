# Stock Analysis：个人多市场研究工作台

面向个人研究与自托管的多市场行情、技术分析和自动化情报工作台。界面默认英文，可切换中文。

它不是券商交易系统：不连接下单，没有多用户认证或账户隔离，也没有后台推送。公共数据源、代理与定时任务不保证实时、完整或持续可用。所有界面、规则、报告和研究结果都不是投资建议。

仓库按 [重构计划](docs/refactor-plan.md) 分阶段整理，进度与约定见该文档。

## 能力

| 能力 | 说明 |
|---|---|
| 行情与技术面 | 11 个页面：多市场报价、K 线、规则指标与信号评分、缠论、筹码与资金流估计、比较、CSV 导出 |
| 市场 | `US`、`CN`、`HK`、`CRYPTO`、`JP`、`KR`、`DE`、`GB` 与指数 `IDX`；各市场的搜索、历史深度与数据源并不等深 |
| 本地自选、提醒、模拟持仓 | 保存在浏览器 `localStorage`，不跨设备同步；提醒只在首页或提醒页打开且可见时轮询 |
| 情报看板 | 读取定时任务生成的 feed：选股清单与追踪、市场状态、因子候选、个股解读、盘前与收盘前简报、研究简报、13F 持仓、Hyperliquid 衍生品快照 |
| 研究与回测 | 因子、加密因子、时点成分等可执行研究程序；统计套利引擎已停用，只留代码 |
| 自动化 | GitHub Actions 定时生成数据并发布到 `data` 分支，超期数据每月归档到 GitHub Release |

个股解读与盘前、收盘前简报的数字、方法论字段与来源由代码给出。配置了 `ANTHROPIC_API_KEY` 时，叙述部分由模型撰写（`stock_core/model/`），模型写出的每个数字都要能在数据里找到，否则退回规则版；没有密钥时全部由规则生成。

## 界面

- 桌面是左侧栏加顶栏，手机是顶栏加底部标签栏；任何页面按 `Cmd+K`、`Ctrl+K` 或 `/` 打开搜索，可搜标的、跳页面、执行操作，代码不带市场前缀也能识别（`AAPL` → `US:AAPL`）。
- 首页在桌面和平板上默认把八个市场连排显示；手机上一次只显示一个市场，用市场切换来换。
- 设置面板里可选语言、时区、浅色或深色（默认跟随系统）、涨跌配色（绿涨红跌或红涨绿跌）。
- 筛选、排序、K 线周期与叠加指标等视图状态写在地址栏里，刷新后保持，链接可以分享。
- 交互与视觉的约定见 [界面交互重构计划](docs/ui-plan.md)。

## 页面

| 路由 | 内容 |
|---|---|
| `/` | 多市场报价、指数、自选、数据新鲜度 |
| `/symbol` | 单个标的：报价、K 线、指标与信号、缠论、筹码、资金流、比较、提醒设置 |
| `/desk` | 市场、隔夜、自选、事件、报告汇总的工作区 |
| `/screener`、`/tracker` | 每日选股清单；选股追踪与胜率 |
| `/intel`、`/reports` | 市场状态、因子候选、研究简报；盘前与收盘前简报、当日个股汇总 |
| `/portfolio`、`/alerts` | 模拟持仓；价格提醒 |
| `/sources`、`/help` | 数据源登记与可用性；功能说明 |

## 快速开始

前端（Node 24，见 `.node-version`）：

```bash
cd frontend
npm ci
npm run dev
```

完整检查（lint、类型、脚本与 `lib` 测试、两种构建与冒烟）：

```bash
cd frontend
npm run verify
```

Python（3.11；依赖锁在根目录 `requirements.txt`）：

```bash
python3.11 -m venv .venv && . .venv/bin/activate
python -m pip install --require-hashes -r requirements.txt
python -m pytest
```

所有 Python 入口都从仓库根目录以模块方式运行，例如：

```bash
python -m stock_core.jobs.clock list
python -m stock_core.jobs.check_links
```

部署（GitHub Pages、Vercel）与环境变量见 [部署与配置](docs/operations/deployment.md)。

## 仓库结构

```text
.
├── .github/      工作流、任务时间表 schedule.json、依赖更新配置
├── docs/         架构、运维、研究索引、合规、重构计划
├── feed/         各家族 schema、外部报告入口与 feed 说明（数据在 data 分支）
├── frontend/     Next.js 界面、数据适配、构建脚本
├── stock_core/   Python 包：feed 发布、分析、研究、定时任务
└── tests/        Python 测试
```

分支：`main` 是代码；`data` 是定时任务生成的 feed 数据；`live` 是盘中快照。

## 数据与自动化

- 报价与 K 线由浏览器经 Edge 路由、公共数据源和 CORS 代理获取，顺序与回退规则见 [当前架构](docs/architecture.md#行情数据路径)。
- feed 数据只经 `python -m stock_core.feed.publish` 写入 `data` 分支，见 [feed 说明](feed/README.md)。
- 定时由心跳工作流里的任务时钟按 `.github/schedule.json` 触发，见 [工作流运维](docs/operations/workflows.md)。

## 文档

- [当前架构](docs/architecture.md)
- [部署与配置](docs/operations/deployment.md)、[工作流运维](docs/operations/workflows.md)
- [feed 说明](feed/README.md)
- [研究说明](stock_core/research/README.md)、[研究索引](docs/research/index.md)、[方法论口径](docs/methodology.md)
- [外部报告接入](docs/report-ingress.md)、[合规与使用限制](docs/compliance.md)
- [重构计划](docs/refactor-plan.md)、[界面交互重构计划](docs/ui-plan.md)、[仓库须知](CLAUDE.md)

## 已知限制

- 公共数据源、CORS 代理、raw GitHub 与托管平台都可能失败、限流或改变返回语义。
- GitHub Pages 站点默认调用一个不由本仓库维护的 Vercel Edge 端点（可用仓库变量 `EDGE_BASE` 替换或设为 `off`）；它不可用时页面自动回退到盘中快照与公共代理。
- 指标、评分、缠论在 TypeScript 与 Python 各有一份，由同一份 OHLCV 对拍；新增指标时两边要一起改。
- 英文界面下，个股解读、简报、研究简报、例行报告的摘要与告警仍是中文（数据由 Python 或模型生成）；方法论字段、盘中事件、指数与行业名称已按语言显示。
- 股票的资金流与筹码是由 K 线推算的估计；加密的资金流只统计 Binance 最近 1000 笔成交（BTC 约一两分钟），不是当日资金流；SEC 基本面只覆盖有 XBRL 的美国申报主体。
- feed 没有跨文件的快照清单，一次页面加载可能混合不同时间生成的数据；Pages 不会因数据更新而重建。
- Edge 路由没有认证与限流，不要把公开部署当作私有或多租户边界。
- 研究依赖可变的数据源与本地缓存，历史结果不代表未来表现。

## 合规

本项目面向个人研究与自托管。免费或非官方的行情接口不等于可再分发的授权；公开或商业使用前须自行核对数据源条款与适用法律，详见 [合规与使用限制](docs/compliance.md)。不要把券商凭据、个人身份信息或任何密钥写进 feed、浏览器存储、Git 历史、日志或公开环境变量。
