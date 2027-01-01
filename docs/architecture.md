# 当前架构

本文描述仓库当前实现的组成、数据路径、持久化、信任边界与已知限制；目标与计划见 [重构计划](refactor-plan.md)。

## 组成

| 部分 | 位置 | 说明 |
|---|---|---|
| 前端 | `frontend/` | Next.js 14 + React 18，11 个页面；可导出为静态站点，也可作为带 Edge 路由的服务端构建 |
| Python 包 | `stock_core/` | feed 发布与校验、分析、研究与回测、定时任务，全部以 `python -m stock_core.<子包>.<模块>` 运行 |
| feed 数据 | `data` 分支 `feed/` | 定时任务生成的 JSON 与 Markdown；`main` 只保留 schema、外部投递入口与说明 |
| 自动化 | `.github/workflows/` | CI、Pages 部署、数据生成、盘中心跳与任务时钟 |
| 测试 | `tests/` | pytest；前端脚本测试在 `frontend/scripts/tests/` |

`stock_core` 的子包：

- `feed`：`lib`（读写、签名、报告校验、索引重建）、`publish`（唯一的发布入口，写 `data` 分支）、`validate` 与 `ingress`（外部报告接入）、`audit`（新鲜度与一致性审计）、`archive`（保留期与归档）、`publication`（任务写入清单）。
- `analysis`：指标、信号评分、缠论的 Python 实现，只给批处理用（选股评分、缠论买卖点统计）；数据模型在 `stock_core/models.py`。筹码分布、资金流等只在界面上展示的计算只有 TypeScript 一份。
- `model`：模型分析层。`client.py` 封装模型 API 调用与用量统计，`notes.py` 与 `briefs.py` 是个股解读、盘前与收盘前简报的提示词、输出 schema 与校验，`grounding.py` 核对输出里的数字是否都来自事实包；任务先用代码取数，再让模型撰写叙述字段，任何失败都退回规则版。
- `research`：因子、加密因子、时点成分等研究与回测程序及其数据文件，见 [研究说明](../stock_core/research/README.md)；统计套利引擎已停用，只留代码；`deep_research.py` 每个交易日对 feed 自身的数据做一轮交叉核对，写 `research/latest.json`。
- `jobs`：定时任务与工具：选股、日报、行情快照、盘前要素包、盘中快照、Hyperliquid 监控、13F、市场状态、个股解读、盘前与收盘前简报、缠论统计、任务时钟、链接检查。

仓库不再包含行情后端服务：原 FastAPI 服务及其数据源、缓存代码已随托管下线删除（重构决策 D2）。

## 前端运行形态

- **静态构建**（`npm run build:static`）：在临时目录里去掉 `app/api` 后导出到 `frontend/out`，由 GitHub Pages 发布。
- **服务端构建**（`npm run build:server`）：保留两个 Edge 路由 `GET /api/quote` 与 `GET /api/ohlcv`，可部署到 Vercel 或自托管。

两种构建共用同一套界面与数据适配代码，尚无测试证明两者语义完全一致。

## 行情数据路径

数据源选择集中在 `frontend/lib/datasource/`（`quotes` 与 `bars` 是入口，`providers` 直连各数据源，`yahoo*` 与 `binanceBars` 由直连与 Edge 路由共用）。报价与 K 线的顺序不同，`frontend/scripts/tests/lib/datasource-*.test.mjs` 用假的 `fetch` 固定了这两个顺序。

报价：
1. 内存或浏览器 `localStorage` 中仍在新鲜期内的报价。
2. Edge 报价路由（非加密标的；没有配置 Edge 时跳过）。
3. 仍有 3 个以上非加密标的未解决时，读 `live` 分支的盘中快照。
4. 加密标的直连 Binance；其余经公共 CORS 代理访问 Yahoo。
5. 单个标的请求抛错时，才使用不超过 10 分钟的旧报价。

除加密外，每条报价都带所属交易日 `session`（交易所当地日期）；Edge 与直连的报价还带最后成交时刻 `at`。涨跌以日线里上一交易日的收盘为基准；股票与 ETF 的那根日线没有收盘价或整根缺失时，另取一次 `range=1d` 的 `chartPreviousClose`。港股半日市那天的日线是占位（四个价停在 12:00，没有成交量，事后也不补正），改用小时线的末根。这套规则与 `stock_core/yahoo.py` 的 `fetch_quote` 相同，共用样例 `tests/fixtures/parity/yahoo-quotes.json`。

停牌或退市的标的，免费源会一直返回最后那笔报价。`session` 比最近的美股交易日早 5 天以上（其他市场没有日历，最后成交在 11 天以前）时，涨跌置空，行情卡和个股页头写明最后成交日期。

开闭市状态（`frontend/lib/marketstatus.ts`）：美股按交易日历，含提前收盘（`frontend/lib/nyse.ts` 移植自 `stock_core/nyse.py`，两边与 `tests/fixtures/parity/nyse.json` 比对）；其他市场没有日历，当天的交易时段走过 45 分钟仍没有新成交，就显示休市。报价的缓存时长、夜盘报价、首页的期货条和价格提醒都用这个状态。

K 线：
1. `localStorage` 中新鲜的序列。
2. Edge K 线路由（所有市场；没有配置 Edge 时跳过）。
3. 直连 Binance，或经公共 CORS 代理访问 Yahoo。
4. 请求抛错时，才使用不超过 24 小时的旧序列；成功但为空的结果保持为空。

Edge 与直连共用 `frontend/lib/datasource/yahooBars.ts` 解析 Yahoo 的 K 线：

- **日线**：最近一个交易日缺收盘价时用同一应答里的现价补；港股的占位日线用小时线重建（多一次请求，最多等 2 秒）。规则与 `stock_core/yahoo.py` 的 `daily_bars` 相同（共用样例 `tests/fixtures/parity/yahoo-bars.json`），只是盘中没走完的那根前端保留。指数期货当天那根只有最新价，开高低用最新价顶上。
- **周线**：由日线按周一归组，时间戳是周一零点（UTC）。Yahoo 自己的周线按请求区间的起点分周，年初几天会把整条历史切错。
- **分钟线与小时线**：末尾附带的最新报价并回上一根。小时线股票最多取两年；加密由 `binanceBars.ts` 翻页，取半年。

个股页日线与周线的末根跟随实时报价。报价的 `session` 晚于末根（页面开着跨过了开盘）时不改那一根，重新拉取 K 线，直到新的一根出现；加密按 UTC 日期换日。

Edge 的地址来自构建时的 `NEXT_PUBLIC_EDGE_BASE`；页面在 `*.vercel.app` 上时用同源；两者都没有就不用 Edge。库代码里不再写死部署地址，GitHub Pages 用的地址写在 `deploy-pages.yml` 里。

情报数据（`frontend/lib/feed.ts`）：先读 raw GitHub 的 `data/feed`（可用 `NEXT_PUBLIC_FEED_BASE` 替换），失败再读同源 `public/feed`。盘中快照读 `live` 分支。各文件独立读取，一次页面加载可能混合不同时间生成的数据。

## 数据生成与发布

- 所有写入任务按「`publish checkout` → 生产者 → `publish publish`」执行，只写 `data` 分支，见 [feed 说明](../feed/README.md)。
- 定时不依赖 GitHub 的 `schedule`：心跳工作流全天自续，每轮调用任务时钟，按 `.github/schedule.json` 触发到点的工作流，见 [工作流运维](operations/workflows.md)。
- 盘中快照写 `live` 分支；超出保留期的数据每月归档到 GitHub Release。
- 外部签名报告经 `feed/inbox/` 或 `repository_dispatch` 进入，校验后并入。

## 状态与持久化

- 浏览器 `localStorage`：报价与 K 线缓存、自选、价格提醒、模拟持仓、语言与时区。不跨设备同步；提醒只在首页或提醒页打开且可见时轮询。
- Git：`data` 分支保存 feed 数据与历史，`live` 分支保存盘中快照，Release 保存归档。
- 研究缓存：`stock_core/research/` 下被忽略的行情缓存目录，可重新下载。

## 信任边界

- 静态页面从浏览器直接访问公共数据源、CORS 代理、Edge 端点与 raw GitHub；读取的 feed 没有签名或快照清单校验。
- 两个 Edge 路由允许任意来源访问，没有认证与限流。
- 外部报告接入要求 HMAC 签名，并校验 schema、ID、路径与大小（[外部报告接入](report-ingress.md)）；仓库内任务生成的个股解读与简报直接写 `data`，不经这些校验。模型输出只填叙述文字，数字与涨跌方向逐个核对，对不上就整份作废。
- 写入任务使用工作流自带的仓库令牌，只能经发布脚本写 `data`；工作流策略测试约束权限、写入目标与不可信输入。

## 重复实现

- 指标、信号评分、缠论在前端 TypeScript（`frontend/lib/`）与 Python（`stock_core/analysis/`）各有一份：界面交互用前者，批处理用后者。两边用同一份 OHLCV（`tests/fixtures/parity/ohlcv.json`）对拍：`expected.json` 是 TypeScript 的输出，前端测试（`npm run test:lib`）和 `tests/test_parity.py` 都与它比较，数值容差分别是 1e-12 与 1e-9。改算法时两边一起改，并用 `frontend/scripts/tests/lib/parity.mjs --write` 重新生成基准。
- 各定时任务各自实现了行情抓取。
- feed 各家族的结构由 `feed/schema/` 里的 JSON Schema 约束，审计按它校验，前端类型由它生成；schema 不检查数值是否合理。

## 已知限制

- 公共数据源、CORS 代理、raw GitHub 与托管平台都可能失败、限流或改变返回语义；市场目录不代表各市场能力等深。
- 股票的资金流与筹码分布是由 K 线推算的估计；Yahoo 的分钟成交量常有单根超过全天的毛刺，合计超过当日成交量的那天，资金流把突出的几根按前后的中位数计。加密的资金流只统计 Binance 最近 1000 笔成交（BTC 约一两分钟），不是当日资金流；SEC 基本面只覆盖有 XBRL 的美国申报主体。
- Pages 不会因数据更新而重建，捆绑的 `public/feed` 只是兜底。
- 研究依赖可变的数据源与本地缓存，历史结果不可逐字节复现，也不代表未来表现。
