# 仓库须知

个人多市场研究工作台：Next.js 前端（`frontend/`）、Python 包 `stock_core/`（feed 发布、分析、研究、定时任务）、测试（`tests/`）、GitHub Actions 定时生成的 feed 数据（`data` 分支）。

## 重构已完成

[`docs/refactor-plan.md`](docs/refactor-plan.md) 的阶段 0–6 已在 2026-12-16 全部完成，文件保留作记录。其中第 2 节已确认的决策 D1–D6 仍然有效，改变决策前先问用户；第 4 节记录了仍需用户处理的事项。新工作不再按那份清单推进。

## 界面约定

前端的交互重构（[`docs/ui-plan.md`](docs/ui-plan.md)，决策 U1–U8）已在 2026-12-20 完成。改前端时沿用这套约定，改变决策前先问用户：

- 导航、搜索、设置由 `components/shell/` 的外壳统一提供，页面不要自拼页眉导航。
- 单选用 `components/ui/Segmented`，多选用 `ToggleChip`，折叠用 `Disclosure`，表格排序用 `SortHeader`；加载、空、出错用 `components/ui/State`；提示用 `lib/toast`，不用 `alert()`；删除给撤销。
- 视图状态（筛选、排序、周期等）用 `lib/urlState` 写进地址栏；个人偏好放 localStorage。
- 颜色、间距、字号用 `app/globals.css` 里的设计变量和末尾的工具类，不要写死色值；涨跌用 `--up`/`--down`，状态用 `--green`/`--red`。
- 触屏下可点元素不小于 44px；新页面要在浅色、深色和手机宽度下都看过。

## 必须遵守

- **feed 数据只进 `data` 分支**：写入任务一律 `python -m stock_core.feed.publish checkout` → 生产者 → `python -m stock_core.feed.publish publish -m "..." --author "xxx[bot]" <文件或子目录>`。不要在工作流里 `git add feed`，也不要往 `main` 推数据。`tests/test_workflow_policy.py` 会拦住。
- **定时只写进 `.github/schedule.json`**：GitHub 自带的 `schedule` 对本仓库延迟数小时。所有定时任务都是 `.github/workflows/jobs.yml` 里的一个 job（按输入 `task` 选择），由心跳工作流里的 `stock_core/jobs/clock.py` 准点触发；不要给 `jobs.yml` 加 `schedule`，也不要为定时任务另建工作流。
- **语言**：界面默认英文、中文作翻译（D1）；文档、提交说明、PR 描述用中文；代码标识符、文件名、schema 字段、环境变量用英文；提交标题写成 `类型: 中文说明`。
- **依赖**：只改根目录 `requirements.in`，然后在仓库根目录运行 `pip-compile --generate-hashes --allow-unsafe --strip-extras requirements.in` 重新生成 `requirements.txt`。只支持 Python 3.11。前端用 Node 24（见 `.node-version`），依赖锁在 `frontend/package-lock.json`。
- **后端不托管**（D2）：不要重新加 Render、Docker 或保活任务。
- **文档**：当前文档只写仓库里有依据的事实；目标写进计划。历史研究页放 `docs/research/history/`，保留原样。
- **不改写共享历史**：`main`、`data`、`live` 都不能强推；修正用新提交。

## 提交前检查

Python（从仓库根目录运行；所有入口都是 `python -m stock_core.<子包>.<模块>`，不要改 `sys.path`）：

```bash
python -m pip install --require-hashes -r requirements.txt
python -m pytest
actionlint
zizmor --offline --min-severity medium --config .github/zizmor.yml .github/workflows .github/actions
python -m stock_core.jobs.check_links
```

前端（在 `frontend/` 目录）：

```bash
npm ci && npm run verify
```
