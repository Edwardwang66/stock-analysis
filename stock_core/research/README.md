# 回测与研究

Python 研究子系统的安装、入口、输出与局限。

## 范围

本包（`stock_core.research`）包含美股因子、加密货币因子、时点成分实验和带日期研究的可执行代码，以及已停用的统计套利引擎。它不是生产交易引擎。下面列出当前的代码入口；实测结果留在历史结果快照里，这里只写停用引擎的依据。

## 依赖与安装

在仓库根目录用 Python 3.11 安装仓库唯一的锁文件：

```bash
python3.11 -m venv .venv
.venv/bin/python -m pip install --require-hashes -r requirements.txt
```

`requirements.in` 是唯一可编辑的依赖来源；`requirements.txt` 是研究、自动化和 CI 共用的哈希锁定安装文件。

## 数据与缓存边界

- 干净检出没有行情缓存。`data.py`、`cryptodata.py`、`binancedata.py` 要先访问公共网络服务，分析脚本才能运行。
- Yahoo 数据存放在被忽略的 `stock_core/research/data_cache/`。Hyperliquid 与 Binance 数据存放在被忽略的 `stock_core/research/crypto_cache/` 和 `stock_core/research/binance_cache/`。
- `cryptodata.py` 和 `binancedata.py` 的命令行每次运行都按流动性实时选标的池，并重写已跟踪的 `crypto_universe.json` 或 `binance_universe.json`。之后已存在的逐品种缓存文件会无限期复用，只下载缺失的文件。命令行没有强制刷新选项；要刷新，删除相应缓存文件，或在代码里以 `force=True` 调用下载函数。`pit_membership.py` 和 `study_downshift.py` 也可能重写已跟踪的标的池快照。要审阅这些改动，不要把刷新当作可丢弃的缓存。
- 只读缓存的分析脚本不会悄悄复现它们的历史结果页。多数只打印到标准输出。`run.py` 会覆盖已跟踪的 `results/backtest_report.json`；带日期的研究脚本写入或覆盖 `feed/studies/study-<name>-<date>.md`（`docs/study-*.md` 是此前生成的历史页面）。
- `--publish` 是对 `feed/` 的一次额外的显式写入，复现研究不需要它。

## 入口矩阵

本包中所有带 `__main__` 入口的已跟踪 Python 文件都在下表里，共 22 个；在仓库根目录以 `python -m stock_core.research.<name>` 运行。「只读缓存」指脚本本身不会下载缺失的输入。

| 脚本 | 方法 | 网络与缓存边界 | 输出或结果文档 | 最主要的已知局限 |
|---|---|---|---|---|
| [`barrier.py`](barrier.py) | TQM 三重障碍标签演示 | 只读缓存；需要 Yahoo 股票缓存 | 标准输出；历史页 [`backtest-tqm.md`](../../docs/research/history/backtest-tqm.md) | 只演示标签敏感性，不是可执行级的盈亏；没有模拟盘中触及障碍的确切成交和成本。 |
| [`binance_pipeline.py`](binance_pipeline.py) | 按日历切分的 Binance 横截面因子流水线 | 只读缓存；需要已跟踪的标的池和被忽略的 Binance 缓存 | 标准输出；历史页 [`backtest-binance.md`](../../docs/research/history/backtest-binance.md) | 使用当前上市的标的池；把固定的加密日历周期当作「月」，年化却用交易日口径。 |
| [`binancedata.py`](binancedata.py) | Binance 行情与资金费率加载器 | 命令行每次运行都实时选标的池并重写已跟踪的标的池文件；已存在的被忽略缓存文件无限期复用，只有缺失的文件才访问实时镜像/ZIP 接口。要刷新就删除文件，或调用 `fetch_klines(..., force=True)` 和 `fetch_funding(..., force=True)` | 缓存生产者；历史页 [`backtest-binance.md`](../../docs/research/history/backtest-binance.md) | 按当前成交量和当前上市选品种，带来成分前视与幸存者偏差；新选出的标的池可能配上过旧的逐品种缓存；资金费率下载缺失时可能被跳过。 |
| [`crypto_backtest.py`](crypto_backtest.py) | Hyperliquid 因子 Rank-IC 与 Ridge 评估 | 只读缓存；需要已跟踪的标的池和被忽略的 Hyperliquid 缓存 | 标准输出；历史页 [`backtest-crypto.md`](../../docs/research/history/backtest-crypto.md) | 固定调仓步数的 embargo 不随标签周期调整，长周期 Ridge 标签没有严格 purge。 |
| [`crypto_pipeline.py`](crypto_pipeline.py) | 中性化的 Hyperliquid 因子流水线 | 只读缓存；需要已跟踪的标的池和被忽略的 Hyperliquid 缓存 | 标准输出；历史页 [`backtest-crypto_pipeline.md`](../../docs/research/history/backtest-crypto_pipeline.md) | 先在全样本上选因子，再展示最后几周；这一段不是独立的 holdout。 |
| [`crypto_pnl.py`](crypto_pnl.py) | Hyperliquid 因子组合与 Ridge 盈亏诊断 | 只读缓存；需要已跟踪的标的池和被忽略的 Hyperliquid 缓存 | 标准输出；历史页 [`backtest-crypto.md`](../../docs/research/history/backtest-crypto.md) | 同样有不随周期调整的 purge 边界，且不模拟交易成本。 |
| [`cryptodata.py`](cryptodata.py) | Hyperliquid K 线与资金费率加载器 | 命令行每次运行都实时选标的池并重写已跟踪的标的池文件；已存在的被忽略缓存文件无限期复用，只有缺失的文件才访问实时 API。要刷新就删除文件，或调用 `fetch_candles(..., force=True)` 和 `fetch_funding(..., force=True)` | 缓存生产者；历史页 [`backtest-crypto.md`](../../docs/research/history/backtest-crypto.md) 和 [`backtest-crypto_pipeline.md`](../../docs/research/history/backtest-crypto_pipeline.md) | 实时选出的标的池可能配上过旧的逐品种缓存；历史短且会漂移，也无法逐字节复现旧快照。 |
| [`data.py`](data.py) | Yahoo 日线 OHLCV 下载 | 访问 Yahoo 网络；写入被忽略的股票缓存 | 缓存生产者；使用方见下表各行 | 非官方数据源，只能取到当前仍可用的代码；默认的标的池下载不含 `statarb.py` 需要的行业 ETF。 |
| [`deep_research.py`](deep_research.py) | 用 feed 自身数据对因子工厂、选股评分、解读覆盖与看板新鲜度做确定性交叉核对，结论分 confirmed、refuted、open 三种 | 只读 `feed/` 文件，不访问网络、不调用模型；工作流里先运行 `python -m stock_core.feed.publish checkout`；`jobs.yml` 的 `daily-digest` 任务 每个交易日运行一次 | 写 `feed/research/latest.json`（schema 为 `feed/schema/research-brief.schema.json`）；`--print` 只打印不写文件 | confirmed 只说明对已记录数据的计算可复现，不说明分析正确；样本少于 10 或依据的数据超过 7 天的结论会被驳回。 |
| [`experiment_regime.py`](experiment_regime.py) | TQM regime 与阈值敏感性 | 只读缓存；需要股票与 SPY 缓存 | 标准输出；历史页 [`backtest-tqm.md`](../../docs/research/history/backtest-tqm.md) | 事后的敏感性演示，不是留出期上的策略估计。 |
| [`factor_factory.py`](factor_factory.py) | 带统计与成本闸门的确定性公式候选因子工厂 | 只读缓存；`market_state.py` 预先下载大盘样本与 SPY 的日线。PIT 读已跟踪的 `pit_sp500.json`，不会自动刷新；文件缺失或无效时打印警告后跳过过滤 | 标准输出；可选的 feed 报告；没有专门的 Markdown 结果 | 广度闸门明确未实现；切分是事后的；PIT 快照缺失或过旧会削弱成分过滤，但不会中止运行。 |
| [`factor_pipeline.py`](factor_pipeline.py) | 中性化股票因子 IC、分层与滚动 holdout | 只读缓存；需要股票、行业映射与 SPY 缓存 | 标准输出；历史页 [`backtest-pipeline.md`](../../docs/research/history/backtest-pipeline.md) | 展示的滚动重建除最后滚动的那个月外，都与选因子的样本重叠；不是独立的多月 OOS 检验。 |
| [`pit_membership.py`](pit_membership.py) | S&P 成分重建与缺失价格估计 | 默认复用已跟踪的 `pit_sp500.json`；Wikipedia 刷新和 Yahoo 可得性检查走网络或缓存 | 写一份带日期的研究；历史页 [`study-pit-membership-2026-06-10.md`](../../docs/study-pit-membership-2026-06-10.md) | Yahoo 或数据源失败与证券不可得计为同一类；成分历史无法补回已退市股票的价格。 |
| [`run.py`](run.py) | TQM 多持有期阈值评估 | 只读缓存；需要股票与 SPY 缓存 | 覆盖 [`results/backtest_report.json`](results/backtest_report.json)；历史页 [`backtest-tqm.md`](../../docs/research/history/backtest-tqm.md) | 评估是在当前幸存股上的样本内结果，没有成本；JSON 没有生成时间和数据截止日。实际的命令行选项是 `--horizons`（复数）。 |
| [`statarb.py`](statarb.py)（已停用） | 残差/OU 统计套利，含模型化成本 | 只读缓存；先按 [停用的统计套利引擎](#停用的统计套利引擎) 里的命令下载 | 标准输出；历史页 [`backtest-statarb.md`](../../docs/research/history/backtest-statarb.md) | 2025 年之后的切分是事后选定的；没有借券/locate，成本是模型估计而非实际成交。 |
| [`study_downshift.py`](study_downshift.py)（已停用） | 大盘股与抽样的当前小盘股统计套利对照 | 使用已跟踪的 S&P 样本加 Yahoo；会下载小盘股、行业 ETF 与 SPY，但假定大标的池缓存已存在 | 写带日期的研究；历史页 [`2026-06-10`](../../docs/study-downshift-2026-06-10.md) 和 [`2026-07-02`](../../docs/study-downshift-2026-07-02.md) | 在干净检出上单独运行时，缺少另行预取的大标的池就不完整；幸存者偏差和借券成本依然存在。 |
| [`study_overnight_gap.py`](study_overnight_gap.py) | HIP-3 隔夜代理信息研究 | 总是使用实时 Hyperliquid 数据加 Yahoo 缓存或网络；原始 Hyperliquid 输入没有冻结 | 写一份带日期的研究；历史页 [`2026-06-10`](../../docs/study-overnight-gap-2026-06-10.md) | 代理指标一致不等于可交易的前瞻 alpha；样本短且会漂移，可能只拿到部分配对也照常完成。 |
| [`study_pbo.py`](study_pbo.py)（已停用） | 统计套利参数网格与 CSCV-PBO | 只读缓存；需要预取的大标的池、行业 ETF 与 SPY 缓存 | 写带日期的研究；历史页 [`2026-06-10`](../../docs/study-pbo-2026-06-10.md) 和 [`2026-07-02`](../../docs/study-pbo-2026-07-02.md) | CSCV 使用整段序列，包括名义上事后指定的 holdout；只衡量这一组声明的网格，不涵盖项目的所有试验。 |
| [`study_pit_bite.py`](study_pit_bite.py) | 因子工厂开/关 PIT 对照 | 使用已跟踪的 PIT 与标的池输入，加 Yahoo 缓存或网络 | 写一份带日期的研究；历史页 [`2026-06-10`](../../docs/study-pit-bite-2026-06-10.md) | 把 S&P 成分套用到整个 S&P 与 NDX 并集上，对照中也剔除了只属于 NDX 的股票；已退市历史仍然缺失。 |
| [`walkforward.py`](walkforward.py) | 年度 TQM 网格与带 embargo 的逻辑回归时间切分 | 只读缓存；需要股票缓存 | 标准输出；历史页 [`backtest-tqm.md`](../../docs/research/history/backtest-tqm.md) | 按时间切分的 fold 是在当前幸存股上的事后研究，不是未触碰过的前瞻检验。 |
| [`xs_backtest.py`](xs_backtest.py) | 股票横截面 Rank-IC、分层与滚动 IC 合成 | 只读缓存；需要股票与 SPY 缓存 | 标准输出；历史页 [`backtest-xs.md`](../../docs/research/history/backtest-xs.md) | 单因子和等权合成表是全样本样本内结果；只有滚动 IC 权重只用过去数据。 |
| [`xs_portfolio.py`](xs_portfolio.py) | 股票十分位多空盈亏 | 只读缓存；需要股票与 SPY 缓存 | 标准输出；历史页 [`backtest-xs.md`](../../docs/research/history/backtest-xs.md) | 毛收益、不含成本；换手比较的是行索引而不是代码；排序和成交都用调仓日收盘价。 |

没有 `__main__` 的文件——`costs.py`、`engine.py`、`factors.py`、`factors_xs.py`、`crypto_factors.py`、`universe.py`、`validation.py`——是被导入的辅助模块，不是独立入口。

## 停用的统计套利引擎

`statarb.py` 和在它上面做的 `study_pbo.py`、`study_downshift.py` 从 2026-12-30 起停用：没有定时任务再运行它们，也不再更新持仓簿。代码留着只为复现历史结论。

停用依据是扣成本后不赚钱。换成小盘股没有扭转；换参数只有一组小幅为正，扣掉试验次数后不显著：

| 检验 | 结果 | 出处 |
|---|---|---|
| 全样本 Sharpe | 毛 0.02，扣成本后 −0.34；成本每年吃掉约 1.1% | `routine-2026-12-29T2235Z` 报告 |
| 分段净 Sharpe | 2025-01-01 之前 −0.20，之后 −0.55 | 同上 |
| Deflated Sharpe | 0.0002（按 200 次试验折算），门槛是 0.95 | 同上 |
| 10 组参数，2026 年 6 月至 12 月每月重跑 | 9 组的全样本净 Sharpe 每次都为负（−0.56 到 −0.10）。波动目标 4% 那组每次都小幅为正（全样本 0.08 到 0.19，2025 年以后 −0.07 到 0.34），但 Deflated Sharpe 只有 0.01（2026-12-30 手动运行）。PBO 在 0.27 到 0.59 之间 | [研究索引](../../docs/research/index.md#统计套利已停用) 里的七份 `study-pbo` |
| 换成小盘股，同样每月重跑 | 净 Sharpe 每次都为负（−0.27 到 −0.19），同期大盘股 −0.35 到 −0.28 | [研究索引](../../docs/research/index.md#统计套利已停用) 里的七份 `study-downshift` |

`routine-2026-12-29T2235Z` 报告在 `data` 分支的 `feed/reports/`，2027 年 2 月起归档到 Release `feed-archive-2026-12`。

手动运行：先下载大盘样本、行业 ETF 与 SPY 的日线，再运行要复现的那一个。

```bash
python -c "from stock_core.research import data, statarb as sa; data.fetch_universe(sa.DEMO_UNIVERSE + sa.SECTOR_ETFS + ['SPY'])"
```

```bash
python -m stock_core.research.statarb
```

```bash
python -m stock_core.research.study_pbo
```

```bash
python -m stock_core.research.study_downshift
```

## 输出

历史 Markdown 页面是证据快照，不是自动生成的当前事实。加载器和研究命令除了改被忽略的缓存，还可能改已跟踪的标的池、报告、文档或 feed 路径。保留任何生成的输出前，先看 `git status`，记录输入数据的截止日和数据源，并确认无关的已跟踪快照没有变化。

## 最小离线检查

下面的命令只检查语法和已跟踪 JSON 结果的结构，不导入依赖、不读缓存、不访问网络，也不重新生成结果：

```bash
.venv/bin/python -c "import ast,pathlib; [ast.parse(p.read_text(encoding='utf-8')) for p in pathlib.Path('stock_core/research').glob('*.py')]"
.venv/bin/python -c "import json,pathlib; json.loads(pathlib.Path('stock_core/research/results/backtest_report.json').read_text(encoding='utf-8'))"
```

这只是离线完整性检查，不验证数值结果，也不复现任何历史研究。

## 研究目录

在 [研究索引](../../docs/research/index.md) 里查可执行方法、带日期的结果页，以及每类研究最主要的已知方法局限。各方向的历史结果页在 [`docs/research/history/`](../../docs/research/history/)。

## 复现规则

1. 记录 Git 提交、确切的 Python 版本、哈希锁定的依赖、命令、参数、数据源、数据截止日、已跟踪的标的池文件和缓存来源。
2. 把实时加载器的输出当作新数据集。不要把重跑结果当成输入已冻结，去和历史页面比较。
3. 「holdout」标签只描述方法，不证明前瞻隔离。好几个切分是在对应日期已经过去后才选定的，有些展示窗口与选因子的样本重叠。
4. 带日期的研究脚本会覆盖同一天的文档。提交前审阅正文，保留其中的历史快照头。
5. 除非明确要写 feed 并另行审阅，否则不要加 `--publish`。

## 已知局限

- 股票与加密货币的标的池主要是当前成分或当前流动性好的品种，幸存者偏差和成分前视偏差依然存在。
- 免费数据源不提供完整的已退市历史、时点基本面、借券可得性或成交质量。
- 结果依赖被忽略的本地缓存和实时外部服务；仓库没有为每项研究保留不可变的原始输入。
- 加密货币加载器命令行会刷新已跟踪的标的池，却无限期复用已有的逐品种缓存；声称数据截止日更新之前，先显式刷新缓存。
- 一些历史结论使用的 OOS 或 purge 说法比当前代码能支持的更强。历史元数据把这些结论作为快照保留，不作为当前保证。
- 研究输出不是投资建议，也不证明已可用于生产。
