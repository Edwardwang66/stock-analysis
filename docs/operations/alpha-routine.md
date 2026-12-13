# 例行报告

`jobs.yml` 的 `alpha-routine` 任务 定时运行做多做空引擎，产出一份例行报告发布到 `data` 分支；`/intel` 直接读取，不需要重新部署。运行时机与故障处理见 [工作流运维](workflows.md)，报告与派生文件的契约见 [feed 数据](../../feed/README.md)。

设计上的几条红线：净·扣成本是唯一的计价口径；公式因子只是假设，是否采用由门控决定；结论要经过 holdout 终检；先证明基础策略能赚钱，再加复杂度。

## 运行时机

| 时间（UTC，工作日） | 跑什么 |
|---|---|
| 14:20–21:20 每小时 | 引擎刷新与市场状态（`python -m stock_core.jobs.run_routine`） |
| 22:30 | 同上，再加一轮公式因子工厂（`python -m stock_core.research.factor_factory --publish`，工作流输入 `eod=true`） |

时间写在 `.github/schedule.json`，由心跳工作流里的任务时钟触发。

## 每次运行做什么

1. 准备数据：下载或复用 `statarb.DEMO_UNIVERSE`、行业 ETF 与 SPY 的日线（`stock_core/research/data.py`，缓存在被忽略的 `stock_core/research/data_cache/`，工作流按天缓存）。
2. 运行引擎（`stock_core/research/statarb.py`，流 B 残差统计套利）：条件因子残差 → OU s-score → 滞回开平 → 协整断裂熔断 → aim 组合控换手 → 限额 → 容量地板。输出净·扣成本的 Sharpe、回撤、换手、deflated Sharpe、train/holdout 分段、当前持仓簿与裁决。
3. 市场状态：regime（SPY 是否在 200 日均线上方与 20 日波动）、广度（50 日均线上方占比）、拥挤代理（两两收益相关的均值）。
4. 风险告警：拥挤告警、协整断裂熔断名单（告警里的 `tickers` 只列前 10 只）。
5. 组装成 `feed/schema/report.schema.json` 格式的报告，由 `stock_core.feed.lib.publish_report` 写入 `feed/reports/`，并刷新 `signals/latest.json`、`market/state.json`、`factory/candidates.json` 与索引；工作流最后用 `python -m stock_core.feed.publish publish` 发布到 `data`。设置了 `FEED_HMAC_SECRET` 时报告带签名。

收盘后那一班的因子工厂按预算搜索公式候选，并按门控（PBO、增量正交 IC、相依 FDR 后的 t 值、事前机制、扣成本 IR）判定；当前候选全部是 `reject`，没有一条带 PBO 字段（见 `/intel` 的研究简报）。

## 命令

```bash
python -m stock_core.jobs.run_routine                   # 全量
python -m stock_core.jobs.run_routine --fast            # 缩短区间、复用缓存，几秒出结果
python -m stock_core.jobs.run_routine --demo-candidate  # 注入一条明确标为未过门控的示例候选，用来演示看板
```

本地运行只写工作区的 `feed/`，不会提交或发布。

## 还没有的部分

由模型生成公式因子候选的扩展没有实现，`run_routine.py` 里没有对应代码。要做的话，模型只负责提出带事前经济假设的可读公式，评分只用模型训练截止日之后的数据，过门控的候选进入影子期而不是直接采用；这些都要先写进 [重构计划](../refactor-plan.md)。

在当前的免费数据（流动性好的大盘股，含幸存者偏差）上，引擎扣成本后的 alpha 约为零或为负。例行报告的价值在于把扣成本后的真实增量量化清楚，并可审计地记录下来。
