# 研究索引

仓库内研究方法、可执行入口、带日期的研究结论与方法局限的目录。

## 怎么看研究状态

标为 Current 的页面描述本次检出的代码和运行边界。标为「历史研究快照」（Historical research snapshot）的页面保留带日期或重构前的结论；其中的论断和指标不是当前产品的保证。脚本能运行，不等于干净检出能复现它的历史结果：多数行情输入放在被忽略的缓存里，或取自会变化的外部服务；加密货币加载器的命令行不会刷新已存在的缓存文件。

所有研究命令、自动化和 CI 都安装同一份哈希锁定的 [`requirements.txt`](../../requirements.txt)（Python 3.11）。外部市场与方法论报告只有文档；仓库里没有命令能复现这些网络调研，也没有冻结其来源。

所有结果数值只留在链接的历史页面里。下面的表只列方法和局限，不把这些数值提升为当前指引。

## 回测子系统

[`stock_core/research/README.md`](../../stock_core/research/README.md) 维护完整的入口矩阵，覆盖全部 22 个带 `__main__` 块的已跟踪 Python 文件；没有独立入口的辅助模块也在那里列出。

| 日期 | 方法 | 代码入口 | 依赖文件 | 数据与缓存依赖 | 结果文档 | 最主要的已知局限 |
|---|---|---|---|---|---|---|
| 当前检出 | 可执行的股票、统计套利、加密货币、PIT 与研究子系统 | [22 个入口的矩阵](../../stock_core/research/README.md#入口矩阵) | [`requirements.txt`](../../requirements.txt) | 被忽略的 Yahoo、Hyperliquid、Binance 缓存，加上已跟踪的标的池快照；加密货币加载器命令行实时选标的池，但只下载缺失的缓存文件 | [当前子系统说明](../../stock_core/research/README.md) 与下方历史页面 | 仓库不保留不可变的原始输入；刷新后的标的池可能与无限期复用的缓存文件配在一起。 |

## 股票因子与 walk-forward 研究

| 日期 | 方法 | 代码入口 | 依赖文件 | 数据与缓存依赖 | 结果文档 | 最主要的已知局限 |
|---|---|---|---|---|---|---|
| 无日期快照；2026-07-24 归类 | TQM 标签、多持有期阈值评估、regime 敏感性与按时间切分的 fold | [`barrier.py`](../../stock_core/research/barrier.py), [`run.py`](../../stock_core/research/run.py), [`experiment_regime.py`](../../stock_core/research/experiment_regime.py), [`walkforward.py`](../../stock_core/research/walkforward.py) | [`requirements.txt`](../../requirements.txt) | 被忽略的当前幸存股票缓存；`run.py` 另需 SPY，并写入已跟踪的 JSON | [`backtest-tqm.md`](history/backtest-tqm.md) | 报告的变体大多是事后或在当前幸存股上的样本内结果；没有成本，也没有不可变的数据来源记录。 |
| 无日期快照；2026-07-24 归类 | 中性化因子 IC、分层与滚动 holdout | [`factor_pipeline.py`](../../stock_core/research/factor_pipeline.py) | [`requirements.txt`](../../requirements.txt) | 被忽略的股票、行业映射与 SPY 缓存 | [`backtest-pipeline.md`](history/backtest-pipeline.md) | 12 个月里前 11 个月用来选因子，只有最后滚动的那个月在选择之外；展示的滚动重建不是独立的多月 holdout。 |
| 无日期快照；2026-07-24 归类 | 横截面 Rank-IC、滚动合成与十分位组合 | [`xs_backtest.py`](../../stock_core/research/xs_backtest.py), [`xs_portfolio.py`](../../stock_core/research/xs_portfolio.py) | [`requirements.txt`](../../requirements.txt) | 被忽略的股票与 SPY 缓存 | [`backtest-xs.md`](history/backtest-xs.md) | 全样本因子表是样本内结果；组合换手按行位置而不是按代码计算，没有交易成本；同一收盘价既排序又成交，不具备可执行性。 |
| 当前可执行；无专门的带日期结果 | 带统计与成本闸门的公式候选因子工厂 | [`factor_factory.py`](../../stock_core/research/factor_factory.py) | [`requirements.txt`](../../requirements.txt) | 工作流预取大盘样本与 SPY 的日线。PIT 只读已跟踪的 `pit_sp500.json`，不会刷新；文件缺失或无效时打印警告后跳过过滤 | 没有专门的 Markdown 结果 | 广度闸门未实现；切分是事后的；PIT 数据缺失或过旧会削弱成分过滤，但不会中止运行。 |

## 统计套利（已停用）

引擎与每月重跑的研究在 2026-12-30 停用，依据与手动运行的方法见 [研究说明](../../stock_core/research/README.md#停用的统计套利引擎)。

| 日期 | 方法 | 代码入口 | 依赖文件 | 数据与缓存依赖 | 结果文档 | 最主要的已知局限 |
|---|---|---|---|---|---|---|
| 无日期快照；2026-07-24 归类 | 残差/OU 多空引擎，含模型化成本 | [`statarb.py`](../../stock_core/research/statarb.py) | [`requirements.txt`](../../requirements.txt) | 把 `DEMO_UNIVERSE + SECTOR_ETFS + SPY` 预取到被忽略的 Yahoo 缓存 | [`backtest-statarb.md`](history/backtest-statarb.md) | 2025 年的「holdout」是在该时段已经存在之后、2026-06-10 之后的工作中指定的，属于事后切分；没有借券/locate 证据。 |
| 每月（2026-06-10 至 2026-12-02，已停） | 预先声明的参数网格与 CSCV-PBO | [`study_pbo.py`](../../stock_core/research/study_pbo.py) | [`requirements.txt`](../../requirements.txt) | 被忽略的 Yahoo 缓存中预取的大标的池、行业 ETF 与 SPY | [`2026-06-10`](../study-pbo-2026-06-10.md), [`2026-07-02`](../study-pbo-2026-07-02.md), [`2026-08-02`](../study-pbo-2026-08-02.md), [`2026-09-02`](../study-pbo-2026-09-02.md), [`2026-10-02`](../study-pbo-2026-10-02.md), [`2026-11-02`](../study-pbo-2026-11-02.md), [`2026-12-02`](../study-pbo-2026-12-02.md) | CSCV 使用整段序列，包括事后命名的 2025 holdout；只覆盖声明的网格，不覆盖项目里的所有试验。 |
| 每月（2026-06-10 至 2026-12-02，已停） | 大盘股与抽样的当前小盘股下沉对照 | [`study_downshift.py`](../../stock_core/research/study_downshift.py) | [`requirements.txt`](../../requirements.txt) | 已跟踪的 S&P 样本与 Yahoo；脚本会下载小盘股、行业 ETF 与 SPY，但不下载所需的大标的池缓存 | [`2026-06-10`](../study-downshift-2026-06-10.md), [`2026-07-02`](../study-downshift-2026-07-02.md), [`2026-08-02`](../study-downshift-2026-08-02.md), [`2026-09-02`](../study-downshift-2026-09-02.md), [`2026-10-02`](../study-downshift-2026-10-02.md), [`2026-11-02`](../study-downshift-2026-11-02.md), [`2026-12-02`](../study-downshift-2026-12-02.md) | 在干净检出上单独运行的路径不完整；2025 holdout 是 2026-06-10 之后事后选定的。 |

## 加密货币与 Hyperliquid 研究

| 日期 | 方法 | 代码入口 | 依赖文件 | 数据与缓存依赖 | 结果文档 | 最主要的已知局限 |
|---|---|---|---|---|---|---|
| 无日期快照；2026-07-24 归类 | Hyperliquid 加载器、因子/Ridge 评估与盈亏诊断 | [`cryptodata.py`](../../stock_core/research/cryptodata.py), [`crypto_backtest.py`](../../stock_core/research/crypto_backtest.py), [`crypto_pnl.py`](../../stock_core/research/crypto_pnl.py) | [`requirements.txt`](../../requirements.txt) | 加载器命令行每次运行都实时选标的池并重写已跟踪的标的池文件，但已存在的被忽略缓存文件会无限期复用；要刷新就删除它们，或以 `force=True` 调用下载函数。分析脚本只读缓存 | [`backtest-crypto.md`](history/backtest-crypto.md) | 固定 5 次调仓的 embargo 短于 30 天的标签周期，长周期 Ridge 评估没有严格 purge。 |
| 无日期快照；2026-07-24 归类 | 中性化的 Hyperliquid 因子流水线 | [`crypto_pipeline.py`](../../stock_core/research/crypto_pipeline.py) | [`requirements.txt`](../../requirements.txt) | 已跟踪的实时选定标的池与被忽略的 Hyperliquid 缓存 | [`backtest-crypto_pipeline.md`](history/backtest-crypto_pipeline.md) | 先在全样本上选因子，再展示最后几周，这段展示不是独立的 holdout。 |
| 无日期快照；2026-07-24 归类 | Binance 现货/资金费率加载器与横截面因子流水线 | [`binancedata.py`](../../stock_core/research/binancedata.py), [`binance_pipeline.py`](../../stock_core/research/binance_pipeline.py) | [`requirements.txt`](../../requirements.txt) | 加载器命令行每次运行都实时选标的池并重写已跟踪的标的池文件，但已存在的被忽略缓存文件会无限期复用；要刷新就删除它们，或以 `force=True` 调用下载函数。分析脚本只读缓存 | [`backtest-binance.md`](history/backtest-binance.md) | 按当前上市品种选标的池带来幸存者偏差；流水线把 21 个自然日当作「月」，年化却按 252 个交易日。 |
| 2026-06-10 | HIP-3 隔夜代理对比 | [`study_overnight_gap.py`](../../stock_core/research/study_overnight_gap.py) | [`requirements.txt`](../../requirements.txt) | 实时 Hyperliquid 输入加 Yahoo 缓存或网络；原始输入没有冻结 | [`docs/study-overnight-gap-2026-06-10.md`](../study-overnight-gap-2026-06-10.md) | 代理指标一致不等于可交易的前瞻 alpha；重跑可能在配对集合已变化、只剩部分配对的情况下照常完成。 |
| 2026-06-10 外部状态快照 | Hyperliquid 研究接口与运行监控对照 | [`cryptodata.py`](../../stock_core/research/cryptodata.py)；运行监控 [`hyperliquid_monitor.py`](../../stock_core/jobs/hyperliquid_monitor.py) | 研究用 [`requirements.txt`](../../requirements.txt)；监控用 [`requirements.txt`](../../requirements.txt) | 实时外部 API；监控写 feed 的状态与历史，不写回测缓存 | [`hyperliquid-integration.md`](history/hyperliquid-integration.md) | 监控可能沿用保留的旧分段，同时刷新顶层 `updated_at`；外层时间新不代表每个分段都新。 |

## PBO、PIT、幸存者偏差与下沉研究

| 日期 | 方法 | 代码入口 | 依赖文件 | 数据与缓存依赖 | 结果文档 | 最主要的已知局限 |
|---|---|---|---|---|---|---|
| 每月（2026-06-10 至 2026-12-02，已停） | 在声明的统计套利网格上做 CSCV-PBO | [`study_pbo.py`](../../stock_core/research/study_pbo.py) | [`requirements.txt`](../../requirements.txt) | 被忽略的、预取的大标的池、行业 ETF 与 SPY 缓存 | [`2026-06-10`](../study-pbo-2026-06-10.md), [`2026-07-02`](../study-pbo-2026-07-02.md), [`2026-08-02`](../study-pbo-2026-08-02.md), [`2026-09-02`](../study-pbo-2026-09-02.md), [`2026-10-02`](../study-pbo-2026-10-02.md), [`2026-11-02`](../study-pbo-2026-11-02.md), [`2026-12-02`](../study-pbo-2026-12-02.md) | 整段序列的 CSCV 包含事后指定的 holdout，也不计入未声明的探索。 |
| 每月（2026-06-10 至 2026-12-02，已停） | 大标的池与小标的池下沉对照 | [`study_downshift.py`](../../stock_core/research/study_downshift.py) | [`requirements.txt`](../../requirements.txt) | 已跟踪的样本加 Yahoo；大标的池预取在脚本之外 | [`2026-06-10`](../study-downshift-2026-06-10.md), [`2026-07-02`](../study-downshift-2026-07-02.md), [`2026-08-02`](../study-downshift-2026-08-02.md), [`2026-09-02`](../study-downshift-2026-09-02.md), [`2026-10-02`](../study-downshift-2026-10-02.md), [`2026-11-02`](../study-downshift-2026-11-02.md), [`2026-12-02`](../study-downshift-2026-12-02.md) | 单独运行缺少必需的大标的池输入；幸存者偏差、借券成本和事后选定的切分依然存在。 |
| 2026-06-10 | S&P 时点成分重建 | [`pit_membership.py`](../../stock_core/research/pit_membership.py) | [`requirements.txt`](../../requirements.txt) | 默认读已跟踪的 `pit_sp500.json`（最后一次刷新在该快照时）；刷新用 Wikipedia 与 Yahoo | [`docs/study-pit-membership-2026-06-10.md`](../study-pit-membership-2026-06-10.md) | Yahoo 或网络失败与证券本身不可得计为同一类；成分历史无法补回已退市股票的价格。 |
| 2026-06-10 | 因子工厂开/关 PIT 对照 | [`study_pit_bite.py`](../../stock_core/research/study_pit_bite.py) | [`requirements.txt`](../../requirements.txt) | 已跟踪的 PIT 与标的池输入，加 Yahoo 缓存或网络 | [`docs/study-pit-bite-2026-06-10.md`](../study-pit-bite-2026-06-10.md) | S&P 成分被套用在 S&P 与 NDX 的并集上，所以只属于 NDX 的股票也和历史非成分股一起被剔除。 |
| 2026-06-10 | 幸存者偏差数据源评估 | [`pit_membership.py`](../../stock_core/research/pit_membership.py) 加仅文档的数据商调研 | 脚本用 [`requirements.txt`](../../requirements.txt)；数据商调研不适用 | 已跟踪的 PIT 快照、实时 Wikipedia/Yahoo 与外部厂商的说法 | [`survivorship-bias-data-sources.md`](history/survivorship-bias-data-sources.md) | 免费的成分重建无法找回已退市股票的价格历史；带日期的可得性与价格说法需要重新核实。 |

## 带日期的研究快照

本表是现阶段完整的历史文档目录。「无日期」指页面本身没有可靠的发布日期；`2026-07-24` 是归类日期，不是实验日期。

| 日期 | 方法 | 代码入口 | 依赖文件 | 数据与缓存依赖 | 结果文档 | 最主要的已知局限 |
|---|---|---|---|---|---|---|
| 无日期；2026-07-24 归类 | TQM 标签、阈值、regime 与 walk-forward 研究 | [`barrier.py`](../../stock_core/research/barrier.py), [`run.py`](../../stock_core/research/run.py), [`experiment_regime.py`](../../stock_core/research/experiment_regime.py), [`walkforward.py`](../../stock_core/research/walkforward.py) | [`requirements.txt`](../../requirements.txt) | 当前幸存股票与 SPY 缓存 | [`backtest-tqm.md`](history/backtest-tqm.md) | 事后/样本内选择、幸存者偏差和缺失的成本，使结果不能按生产口径解读。 |
| 无日期；2026-07-24 归类 | Binance 加载器与因子流水线 | [`binancedata.py`](../../stock_core/research/binancedata.py), [`binance_pipeline.py`](../../stock_core/research/binance_pipeline.py) | [`requirements.txt`](../../requirements.txt) | 实时选定的已跟踪标的池；已存在的被忽略缓存文件除非删除或在代码里强制刷新，否则不变 | [`backtest-binance.md`](history/backtest-binance.md) | 当前上市的标的池可能配上过旧的缓存；自然日与交易日的年化口径也不一致。 |
| 无日期；2026-07-24 归类 | Hyperliquid 因子/Ridge 与盈亏研究 | [`cryptodata.py`](../../stock_core/research/cryptodata.py), [`crypto_backtest.py`](../../stock_core/research/crypto_backtest.py), [`crypto_pnl.py`](../../stock_core/research/crypto_pnl.py) | [`requirements.txt`](../../requirements.txt) | 实时选定的已跟踪标的池；已存在的被忽略缓存文件除非删除或在代码里强制刷新，否则不变 | [`backtest-crypto.md`](history/backtest-crypto.md) | 刷新后的标的池可能用到过旧的缓存；5 步 embargo 无法 purge 30 天的标签周期。 |
| 无日期；2026-07-24 归类 | Hyperliquid 中性化因子流水线 | [`crypto_pipeline.py`](../../stock_core/research/crypto_pipeline.py) | [`requirements.txt`](../../requirements.txt) | 已跟踪的标的池与被忽略的缓存 | [`backtest-crypto_pipeline.md`](history/backtest-crypto_pipeline.md) | 全样本选因子污染了展示的最后一段检查。 |
| 无日期；2026-07-24 归类 | 股票中性化因子流水线 | [`factor_pipeline.py`](../../stock_core/research/factor_pipeline.py) | [`requirements.txt`](../../requirements.txt) | 股票、行业映射与 SPY 缓存 | [`backtest-pipeline.md`](history/backtest-pipeline.md) | 12 个滚动月份中有 11 个参与了选因子。 |
| 无日期；2026-07-24 归类 | 残差/OU 统计套利 | [`statarb.py`](../../stock_core/research/statarb.py) | [`requirements.txt`](../../requirements.txt) | 预取的大标的池、行业 ETF 与 SPY | [`backtest-statarb.md`](history/backtest-statarb.md) | 2025 年的切分是事后的，没有借券/locate。 |
| 无日期；2026-07-24 归类 | 股票横截面因子与十分位组合 | [`xs_backtest.py`](../../stock_core/research/xs_backtest.py), [`xs_portfolio.py`](../../stock_core/research/xs_portfolio.py) | [`requirements.txt`](../../requirements.txt) | 股票与 SPY 缓存 | [`backtest-xs.md`](history/backtest-xs.md) | 全样本表格和不安全的换手、成交假设高估了独立性与可执行性。 |
| 2026-06-10 | 标的池下沉 | [`study_downshift.py`](../../stock_core/research/study_downshift.py) | [`requirements.txt`](../../requirements.txt) | 已跟踪的样本加 Yahoo；大标的池缓存另行预取 | [`docs/study-downshift-2026-06-10.md`](../study-downshift-2026-06-10.md) | 单独运行的输入准备不完整；holdout 标签是事后的。 |
| 2026-07-02 | 标的池下沉重跑 | [`study_downshift.py`](../../stock_core/research/study_downshift.py) | [`requirements.txt`](../../requirements.txt) | 与上一次相同的可变数据源与缓存 | [`docs/study-downshift-2026-07-02.md`](../study-downshift-2026-07-02.md) | 方法与输入边界的局限相同；同一天重跑会覆盖带日期的路径。 |
| 2026-08-02 | 标的池下沉月度重跑 | [`study_downshift.py`](../../stock_core/research/study_downshift.py) | `jobs.yml` 的 `monthly-studies` 任务 中的 [`requirements.txt`](../../requirements.txt) | 与之前各次相同的可变数据源与缓存 | [`docs/study-downshift-2026-08-02.md`](../study-downshift-2026-08-02.md) | 由定时工作流生成；方法边界与之前各次相同。 |
| 2026-09-02 | 标的池下沉月度重跑 | [`study_downshift.py`](../../stock_core/research/study_downshift.py) | `jobs.yml` 的 `monthly-studies` 任务 中的 [`requirements.txt`](../../requirements.txt) | 与之前各次相同的可变数据源与缓存 | [`docs/study-downshift-2026-09-02.md`](../study-downshift-2026-09-02.md) | 由定时工作流生成；方法边界与之前各次相同。 |
| 2026-10-02 | 标的池下沉月度重跑 | [`study_downshift.py`](../../stock_core/research/study_downshift.py) | `jobs.yml` 的 `monthly-studies` 任务 中的 [`requirements.txt`](../../requirements.txt) | 与之前各次相同的可变数据源与缓存 | [`docs/study-downshift-2026-10-02.md`](../study-downshift-2026-10-02.md) | 由定时工作流生成；方法边界与之前各次相同。 |
| 2026-11-02 | 标的池下沉月度重跑 | [`study_downshift.py`](../../stock_core/research/study_downshift.py) | `jobs.yml` 的 `monthly-studies` 任务 中的 [`requirements.txt`](../../requirements.txt) | 与之前各次相同的可变数据源与缓存 | [`docs/study-downshift-2026-11-02.md`](../study-downshift-2026-11-02.md) | 由定时工作流生成；方法边界与之前各次相同。 |
| 2026-12-02 | 标的池下沉月度重跑 | [`study_downshift.py`](../../stock_core/research/study_downshift.py) | `jobs.yml` 的 `monthly-studies` 任务 中的 [`requirements.txt`](../../requirements.txt) | 与之前各次相同的可变数据源与缓存 | [`docs/study-downshift-2026-12-02.md`](../study-downshift-2026-12-02.md) | 由定时工作流生成；方法边界与之前各次相同。 |
| 2026-06-10 | HIP-3 隔夜代理研究 | [`study_overnight_gap.py`](../../stock_core/research/study_overnight_gap.py) | [`requirements.txt`](../../requirements.txt) | 实时 Hyperliquid 与 Yahoo | [`docs/study-overnight-gap-2026-06-10.md`](../study-overnight-gap-2026-06-10.md) | 输入未冻结且会漂移；代理指标一致不能证明可交易的 alpha。 |
| 2026-06-10 | CSCV-PBO 网格 | [`study_pbo.py`](../../stock_core/research/study_pbo.py) | [`requirements.txt`](../../requirements.txt) | 预取的 Yahoo 缓存 | [`docs/study-pbo-2026-06-10.md`](../study-pbo-2026-06-10.md) | 整段序列的 CSCV 包含事后指定的 holdout，且只覆盖声明的网格。 |
| 2026-07-02 | CSCV-PBO 网格重跑 | [`study_pbo.py`](../../stock_core/research/study_pbo.py) | [`requirements.txt`](../../requirements.txt) | 与上一次相同的可变缓存与数据源 | [`docs/study-pbo-2026-07-02.md`](../study-pbo-2026-07-02.md) | 方法边界相同；同一天重跑会覆盖带日期的路径。 |
| 2026-08-02 | CSCV-PBO 网格月度重跑 | [`study_pbo.py`](../../stock_core/research/study_pbo.py) | `jobs.yml` 的 `monthly-studies` 任务 中的 [`requirements.txt`](../../requirements.txt) | 与之前各次相同的可变缓存与数据源 | [`docs/study-pbo-2026-08-02.md`](../study-pbo-2026-08-02.md) | 由定时工作流生成；整段序列的 CSCV 仍包含事后指定的 holdout。 |
| 2026-09-02 | CSCV-PBO 网格月度重跑 | [`study_pbo.py`](../../stock_core/research/study_pbo.py) | `jobs.yml` 的 `monthly-studies` 任务 中的 [`requirements.txt`](../../requirements.txt) | 与之前各次相同的可变缓存与数据源 | [`docs/study-pbo-2026-09-02.md`](../study-pbo-2026-09-02.md) | 由定时工作流生成；整段序列的 CSCV 仍包含事后指定的 holdout。 |
| 2026-10-02 | CSCV-PBO 网格月度重跑 | [`study_pbo.py`](../../stock_core/research/study_pbo.py) | `jobs.yml` 的 `monthly-studies` 任务 中的 [`requirements.txt`](../../requirements.txt) | 与之前各次相同的可变缓存与数据源 | [`docs/study-pbo-2026-10-02.md`](../study-pbo-2026-10-02.md) | 由定时工作流生成；整段序列的 CSCV 仍包含事后指定的 holdout。 |
| 2026-11-02 | CSCV-PBO 网格月度重跑 | [`study_pbo.py`](../../stock_core/research/study_pbo.py) | `jobs.yml` 的 `monthly-studies` 任务 中的 [`requirements.txt`](../../requirements.txt) | 与之前各次相同的可变缓存与数据源 | [`docs/study-pbo-2026-11-02.md`](../study-pbo-2026-11-02.md) | 由定时工作流生成；整段序列的 CSCV 仍包含事后指定的 holdout。 |
| 2026-12-02 | CSCV-PBO 网格月度重跑 | [`study_pbo.py`](../../stock_core/research/study_pbo.py) | `jobs.yml` 的 `monthly-studies` 任务 中的 [`requirements.txt`](../../requirements.txt) | 与之前各次相同的可变缓存与数据源 | [`docs/study-pbo-2026-12-02.md`](../study-pbo-2026-12-02.md) | 由定时工作流生成；整段序列的 CSCV 仍包含事后指定的 holdout。 |
| 2026-06-10 | PIT 因子工厂对照 | [`study_pit_bite.py`](../../stock_core/research/study_pit_bite.py) | [`requirements.txt`](../../requirements.txt) | 已跟踪的 PIT 输入与 Yahoo | [`docs/study-pit-bite-2026-06-10.md`](../study-pit-bite-2026-06-10.md) | 把 S&P 成分套用到并集上，也剔除了只属于 NDX 的股票。 |
| 2026-06-10 | PIT 成分重建 | [`pit_membership.py`](../../stock_core/research/pit_membership.py) | [`requirements.txt`](../../requirements.txt) | 已跟踪的 2026-06-10 前后的快照；刷新用 Wikipedia/Yahoo | [`docs/study-pit-membership-2026-06-10.md`](../study-pit-membership-2026-06-10.md) | 网络错误与代码不可得混为一类；已退市股票的价格仍然缺失。 |
| 2026-06-10 | Hyperliquid 接口与监控对照 | [`cryptodata.py`](../../stock_core/research/cryptodata.py), [`hyperliquid_monitor.py`](../../stock_core/jobs/hyperliquid_monitor.py) | 研究用 [`requirements.txt`](../../requirements.txt)；监控用 [`requirements.txt`](../../requirements.txt) | 实时 Hyperliquid 与 feed 状态/历史 | [`hyperliquid-integration.md`](history/hyperliquid-integration.md) | 带日期的接口观察会过时；保留的旧分段可能与刷新后的外层时间戳并存。 |
| 2026-06-10 | 幸存者偏差数据源评估 | [`pit_membership.py`](../../stock_core/research/pit_membership.py) 加仅文档的调研 | 代码用 [`requirements.txt`](../../requirements.txt)；外部调研不适用 | 已跟踪的 PIT 快照、实时公共数据源、厂商说法 | [`survivorship-bias-data-sources.md`](history/survivorship-bias-data-sources.md) | 只有成分信息无法找回已退市数据；价格与可得性说法会过时。 |
| 2026-06 | AI agent 与 skill 市场扫描 | 不适用（仅文档的调研） | 不适用（仅文档） | 报告日观察到的外部网页来源 | [`ai-agents-skills-market-scan.md`](history/ai-agents-skills-market-scan.md) | 产品可用性、star 数、价格和集成说法都会变化，需要用当前一手来源核实。 |
| 2026-06-06 | 量化因子方法论调研 | 不适用（仅文档的调研） | 不适用（仅文档） | 外部论文与网页来源；没有冻结的来源包 | [`quant-factor-deep-research.md`](history/quant-factor-deep-research.md) | 这是方法论综述，不是本仓库里可执行或经独立复现的结果。 |

表里的 `monthly-studies` 任务已在 2026-12-30 删除，2026-12-02 是最后一次月度重跑。手动运行带日期的研究脚本时，结果写到工作区的 `feed/studies/`，不进 `docs/`，也不在本表里。

## 外部市场扫描

[AI agent 与 skill 市场扫描](history/ai-agents-skills-market-scan.md) 和[量化因子方法论报告](history/quant-factor-deep-research.md)是带日期的外部调研快照。它们是目录输入，不是已安装的能力或依赖清单，也不能证明其中提到的第三方服务仍有相同的 API、价格、许可或质量。

## 复现规则

1. 记录 Git 提交、确切的 Python 版本、所用的依赖锁、命令与参数、数据源、数据截止日、已跟踪的标的池文件和缓存来源。
2. 用 Python 3.11 安装仓库唯一的锁文件 `requirements.txt`。
3. 每次实时选标的池或刷新缓存，都当作新数据集。加密货币加载器命令行不会刷新已存在的缓存文件：删除它们或以 `force=True` 调用下载函数；如果需要精确重跑，把原始输入另外保存在仓库外。
4. 除非有意做一次经过审阅的 feed 写入，否则不要加 `--publish`。研究脚本会覆盖同一天的结果路径。
5. 先记录输入差异和上面的方法局限，再拿重跑结果与历史页面比较。

## 共同局限

- 用当前成分股和当前流动性好的品种，会带来幸存者偏差和成分前视偏差。
- 时点成分无法补回缺失的已退市价格历史。
- 被忽略的缓存和实时数据源使干净检出无法确定性复现。
- 加密货币加载器命令行会刷新已跟踪的标的池，却无限期复用已有的逐品种缓存；除非删除文件或以 `force=True` 调用下载函数，标的池与缓存的数据截止日可能不同。
- 好几处「holdout」「OOS」或 purge 标签比前瞻隔离弱。
- 各方法对成本、借券、locate、同一收盘价成交和容量的假设都不完整。
- 历史页面保留证据和当时的术语；它们不是当前产品行为，也不是投资建议。

## 新增研究

把可执行入口加进 [`stock_core/research/README.md`](../../stock_core/research/README.md)，在这里加一行并填满七个字段，实测结果只放进带日期的历史页面。记录依赖与缓存来源，使用不会覆盖旧结果的日期或运行标识，给页面加历史快照头，提交前运行 `python -m stock_core.jobs.check_links`。
