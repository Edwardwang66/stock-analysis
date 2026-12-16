# 仓库须知

个人多市场研究工作台：Next.js 前端（`frontend/`）、Python 包 `stock_core/`（feed 发布、分析、研究、定时任务）、测试（`tests/`）、GitHub Actions 定时生成的 feed 数据（`data` 分支）。

## 重构已完成

[`docs/refactor-plan.md`](docs/refactor-plan.md) 的阶段 0–6 已在 2026-12-16 全部完成，文件保留作记录。其中第 2 节已确认的决策 D1–D6 仍然有效，改变决策前先问用户；第 4 节记录了仍需用户处理的事项。新工作不再按那份清单推进。

## 界面交互重构进行中

前端正按 [`docs/ui-plan.md`](docs/ui-plan.md) 分阶段重构交互。改前端前先读它的第 3 节（决策 U1–U8）和第 4 节（清单），做完一项勾一项。新的界面代码用 `components/shell/` 的外壳、`components/ui/` 的基础组件和 `app/globals.css` 里的设计变量，不要再写死色值或自拼页眉导航。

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
