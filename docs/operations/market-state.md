# 市场状态与因子工厂

`jobs.yml` 的 `market-state` 任务每个工作日 22:30 UTC（美股收盘后）运行一次，先算市场状态，再跑一轮公式因子工厂，结果发布到 `data` 分支，`/intel` 直接读取。时间写在 `.github/schedule.json`，由心跳工作流里的任务时钟触发；故障处理见 [工作流运维](workflows.md)，报告与派生文件的契约见 [feed 数据](../../feed/README.md)。

## 市场状态

样本是 `stock_core/research/universe.py` 里的 115 只美股大盘股，外加 SPY，日线来自 Yahoo。

| 指标 | 算法 |
|---|---|
| regime | SPY 在 200 日均线上方、且 20 日年化波动低于 18%，为 `risk_on`；在均线下方或波动高于 28%，为 `risk_off`；其余为 `neutral` |
| 广度 | 收盘价高于 50 日均线的股票占比 |
| 拥挤 | 近 60 日日收益的两两相关系数取平均；超过 0.55 时报告附一条告警 |
| `residual_dispersion` | 近 60 日个股日收益标准差的平均值。字段名沿用旧称，计算时没有先剔除市场收益 |

- 广度和拥挤按 SPY 最近 61 个交易日对齐，缺任何一天的股票不参与计算。SPY 取不到，或剩下的样本不足八成时，任务报错退出，不发布。
- 工作流不缓存行情，每次重新下载。收盘后几小时内，Yahoo 当天那根日线常常缺收盘价，用同一应答里的现价补上；整根都取不到时，行情还停在前一个交易日，任务报错退出，不把旧行情当成当天的发布。
- 行情日期没有比已发布的新时（美股休市日、重复触发）不重复发布，因子工厂也不再跑。要重做，手动运行任务并勾选 `force`；本地设 `MARKET_STATE_FORCE=true`。

## 公式因子工厂

`stock_core/research/factor_factory.py` 用上一步下载的日线，在一个固定的小语法里评估 304 条公式：40 条单项全部列出，264 条双项按固定种子抽样，全部计入多重检验。

- 2025-01-01 之前的数据用来筛选：剔除已有四个因子后的 IC 要通过相依 FDR（q < 0.10）且 |t| ≥ 3，扣成本后的多空收益要为正。
- 通过筛选的，再用 2025-01-01 之后的数据检验一次，仍然成立才记为 `shadow`（只观察，不采用）；其余记为 `reject`。
- 与已有四个因子共线的公式（有的期残差只剩舍入误差，t 值没有意义）不进账本，名额仍计入 304 条；报告备注会列出它们。
- 每次把 |t| 最大的 8 条写进候选账本，账本保留最近 120 条。广度检查没有实现，候选的说明里会写明。

因子工厂失败时，已经算好的市场状态照常发布，任务仍显示失败。

## 输出

| 文件 | 内容 |
|---|---|
| `feed/reports/routine-<时间>Z.json` | 市场状态报告 |
| `feed/market/state.json` | 最新市场状态 |
| `feed/reports/factory-local-<时间>Z.json` | 因子工厂报告 |
| `feed/factory/candidates.json` | 候选账本 |
| `feed/index.json` | 重建后的索引 |

报告格式见 `feed/schema/report.schema.json`；设置了 `FEED_HMAC_SECRET` 时带签名。

## 命令

```bash
python -m stock_core.jobs.market_state
```

```bash
python -m stock_core.research.factor_factory --publish
```

本地运行只写工作区的 `feed/`，不会提交或发布。日线缓存在被忽略的 `stock_core/research/data_cache/`，12 小时内会复用，要重新下载就删掉它。

## 停用的部分

2026-12-30 之前，这个任务叫 `alpha-routine`，每小时还运行一次统计套利引擎并更新持仓簿。停用依据与手动运行的方法见 [研究说明](../../stock_core/research/README.md#停用的统计套利引擎)。
