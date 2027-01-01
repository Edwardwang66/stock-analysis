# 部署与配置

前端两种构建、GitHub Pages 与 Vercel 部署、环境变量与 Secrets、回滚。

## 两种构建

| | 静态构建 | 服务端构建 |
|---|---|---|
| 命令 | `npm run build:static` | `npm run build:server` |
| 冒烟 | `npm run smoke:static` | `npm run smoke:server` |
| 产物 | `frontend/out` 静态文件 | Next 服务端输出，含 `/api/quote`、`/api/ohlcv` 两个 Edge 路由 |
| 部署 | GitHub Pages，或任意静态托管 | Vercel，或自托管 `npm run start` |
| 行情来源 | 浏览器直连数据源、CORS 代理、外部 Edge 端点 | 同左，另有同源 Edge 路由 |

前端要求 Node 24（见 `.node-version`）。本地开发：在 `frontend/` 运行 `npm ci`，然后 `npm run dev`。完整检查：`npm run verify`。

静态构建脚本把前端复制到临时目录，只在副本里去掉 `app/api`；设置了 `STATIC_FEED_SOURCE` 时用它替换副本的 `public/feed`；构建成功后才整体替换 `frontend/out`。

## GitHub Pages

`deploy-pages.yml` 在 `main` 的 `frontend/**`、`feed/schema/**`、`.node-version` 或该工作流变动时运行，也可手动触发：

1. 检出 `data` 分支，把 feed 数据与 `main` 的 schema 组成快照；任何一项缺失就失败。
2. 静态构建并冒烟，核对导出物里的关键 feed 文件。
3. 发布 `frontend/out`。

数据更新只进 `data` 分支，不会触发 Pages 重建。页面运行时优先读 raw GitHub 的 `data/feed`，捆绑快照只在远端失败时兜底。

## Vercel 与 Edge 路由

服务端构建保留的两个 Edge 路由允许任意来源访问，没有认证与限流。`frontend/vercel.json` 让 Vercel 只在 `frontend/` 有变动时构建。

静态站点调用 Edge 路由的地址按以下顺序确定：构建时的 `NEXT_PUBLIC_EDGE_BASE`（填 `off` 表示不用 Edge）；页面在 `*.vercel.app` 上时用同源；都没有就不用 Edge，只走盘中快照与公共代理。GitHub Pages 的构建在 `deploy-pages.yml` 里把它设为仓库变量 `EDGE_BASE`，没设时用 `https://stock-analysis-ten-phi.vercel.app`；那个部署的版本与可用性不由本仓库保证，Edge 不可用时页面会自动回退。

## 环境变量

前端构建期：

| 变量 | 默认 | 用途 |
|---|---|---|
| `NEXT_PUBLIC_BASE_PATH` | 空 | 部署在子路径时的前缀；以 `/` 开头、不以 `/` 结尾 |
| `NEXT_PUBLIC_SITE_URL` | Vercel 提供的域名，或本地 `http://localhost:3000` | 站点完整地址，用于规范链接与分享卡片；CI、Actions、Vercel 构建必须能解析出它 |
| `NEXT_PUBLIC_EDGE_BASE` | 见上节 | Edge 端点；`off` 关闭 |
| `NEXT_PUBLIC_FEED_BASE` | 本仓库 raw GitHub 的 `data/feed` | feed 数据地址 |

仓库 Variables 与 Secrets：

| 名称 | 类型 | 用途 |
|---|---|---|
| `EDGE_BASE` | Variable，可选 | 注入 Pages 构建的 `NEXT_PUBLIC_EDGE_BASE` |
| `FEED_HMAC_SECRET` | Secret | 外部报告接入的签名校验；内部报告生产者配置后也会签名 |

Python 任务：

| 变量 | 用途 |
|---|---|
| `FEED_PUBLICATION_MANIFEST` | 任务写入清单的路径；写入工作流设为 runner 临时文件，发布脚本据此挑选要发布的文件 |
| `FEED_DATA_BRANCH`、`FEED_DATA_REMOTE` | 发布目标分支与远端，默认 `data`、`origin` |
| `FEED_REPO_ROOT`、`STOCK_REPO_ROOT` | 覆盖仓库根目录，测试用 |
| `GH_TOKEN`、`GITHUB_REPOSITORY` | 任务时钟、Issue 维护与工作流内的 `gh` 调用 |
| `GITHUB_RUN_URL` | 写进报告的来源链接，由工作流拼出 |
| `INTRADAY_OUT`、`INTRADAY_PRODUCER` | 盘中快照的输出路径与来源标记 |
| `ANTHROPIC_API_KEY`（Secret） | 模型分析层的凭据，`jobs.yml` 的 `stock-notes` 任务 与 `jobs.yml` 的 `brief-*` 任务 使用；没有时个股解读保持规则版，简报只发布数据部分 |
| `STOCK_MODEL`、`STOCK_MODEL_EFFORT`（Variable，可选） | 模型 ID 与 effort，默认 `claude-opus-5-5`、`medium` |
| `NOTES_MODEL_LIMIT`（Variable，可选） | 每晚用模型撰写的个股只数上限，按自选池顺序取前 N 只；默认 `0`，即全池 |
| `NOTES_BATCH_MINUTES`（Variable，可选） | 个股解读的批量请求（半价）最多等多少分钟，到时没有应答的改为同步调用；默认 `120`，`0` 表示全部同步调用；最多填 `135`，再久的话过了 01:50 UTC 日报就不再等它 |
| `NOTES_THROTTLE`、`NOTES_FORCE`、`NOTES_WATCHLIST` | 个股解读每只之间的间隔秒数；为 `true` 时全部重写，不沿用同一交易日的原文（限定了只数时只重写那几只）；额外的本地自选文件 |

不要把令牌、HMAC 密钥或任何凭据写进 feed、日志、公开环境变量或 Git 历史。

## 回滚

- 代码：提交一个 revert 或修正提交，重新部署。
- Pages：对已知良好的提交重跑部署工作流。
- Vercel：在平台的部署历史里回滚，先核对版本与运行时设置。
- 数据：向 `data` 提交修正，不要强推；被归档的文件可从对应 Release 附件取回。

## 已知限制

- 静态与服务端两种构建没有语义一致性测试。
- 托管平台上的版本、路由与可用性需要在平台侧确认；冒烟测试通过不代表外部数据源或线上部署健康。
