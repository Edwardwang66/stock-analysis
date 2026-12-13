# 仓库须知

个人多市场研究工作台：Next.js 前端（`frontend/`）、Python 包 `stock_core/`（feed 发布、分析、研究、定时任务）、测试（`tests/`）、GitHub Actions 定时生成的 feed 数据（`data` 分支）。

## 重构进行中：先读计划

仓库正按 [`docs/refactor-plan.md`](docs/refactor-plan.md) 分阶段重构。开始任何工作前：

1. 读计划第 2 节（已确认的决策 D1–D6）、第 4 节（当前进度与下一步）和第 5 节（执行清单）。
2. 从「当前进度与下一步」一节找到下一个未勾选项接着做；完成一项就在清单里勾选，并更新第 3 节指标。
3. 计划没写到的取舍，按已确认决策推断；改变决策前先问用户。

## 必须遵守

- **feed 数据只进 `data` 分支**：写入任务一律 `python -m stock_core.feed.publish checkout` → 生产者 → `python -m stock_core.feed.publish publish -m "..." --author "xxx[bot]" <文件或子目录>`。不要在工作流里 `git add feed`，也不要往 `main` 推数据。`tests/test_workflow_policy.py` 会拦住。
- **定时只写进 `.github/schedule.json`**：GitHub 自带的 `schedule` 对本仓库延迟数小时。所有定时任务都是 `.github/workflows/jobs.yml` 里的一个 job（按输入 `task` 选择），由心跳工作流里的 `stock_core/jobs/clock.py` 准点触发；不要给 `jobs.yml` 加 `schedule`，也不要为定时任务另建工作流。
- **语言**：界面默认英文、中文作翻译（D1）；文档、提交说明、PR 描述用中文；代码标识符、文件名、schema 字段、环境变量用英文；提交标题写成 `类型: 中文说明`。
- **依赖**：只改根目录 `requirements.in`，然后在仓库根目录运行 `pip-compile --generate-hashes --allow-unsafe --strip-extras requirements.in` 重新生成 `requirements.txt`。只支持 Python 3.11。前端用 Node 24（见 `.node-version`），依赖锁在 `frontend/package-lock.json`。
- **功能冻结**：阶段 3 完成前不加新功能，只做计划内的重构和缺陷修复；用户明确要求的除外。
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
