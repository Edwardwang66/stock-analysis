# 文档索引

## 从这里开始

- [`../README.md`](../README.md)：仓库入口、运行方式与已知限制。
- [`refactor-plan.md`](refactor-plan.md)：正在执行的重构计划、已确认决策与语言规范。
- [`../CLAUDE.md`](../CLAUDE.md)：给后续会话的仓库须知：从哪里接着做、必须遵守的约定、提交前检查。

## 当前系统

| 文档 | 内容 |
|---|---|
| [`architecture.md`](architecture.md) | 当前组成、数据路径、持久化、信任边界与两种语言的实现分工 |
| [`operations/deployment.md`](operations/deployment.md) | 两种构建、Pages 与 Vercel 部署、环境变量与 Secrets、回滚 |
| [`operations/workflows.md`](operations/workflows.md) | GitHub Actions 与定时任务清单、任务时钟、权限、写入方与故障排查 |
| [`report-ingress.md`](report-ingress.md) | 外部报告接入：格式、签名、两个入口、拒绝条件 |
| [`compliance.md`](compliance.md) | 数据许可与使用限制 |
| [`../feed/README.md`](../feed/README.md) | feed 数据契约：存放位置、家族、写入读取、外部接入 |
| [`../stock_core/research/README.md`](../stock_core/research/README.md) | 研究与回测入口 |
| [`methodology.md`](methodology.md)、[`operations/alpha-routine.md`](operations/alpha-routine.md) | 技术评分与方法论口径；例行报告流程 |

## 研究

- [`research/index.md`](research/index.md)：研究方向、带日期的研究页、证据等级与限制。
- `docs/study-*.md`：2026-12 之前的月度研究快照；之后的结果由 `monthly-studies` 任务写到 `data` 分支的 `feed/studies/`。
- [`research/history/`](research/history/)：历史研究记录（各回测方向的结论、外部调研），只作溯源，不代表当前行为。

## 维护规则

1. 当前文档只写仓库里能找到依据的事实；目标与计划写进 `refactor-plan.md`，不写成现状。
2. 历史研究页保留原样，带历史快照头。
3. 修改文档后运行 `python -m stock_core.jobs.check_links`，CI 也会检查相对链接。
4. 文档用中文书写（见重构计划第 6 节语言规范）；历史研究页与月度研究快照保留原样。
