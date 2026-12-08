# FastAPI 行情服务

> **Status:** Current
> **Scope:** 可选的本地行情、缓存、K 线与兼容分析服务。

## 定位

托管部署已下线（重构决策 D2）：仓库不再提供 Render、Dockerfile 或 Procfile，也没有保活任务。服务只作为本地可选进程运行；前端两种构建都不依赖它。阶段 3 会把 `app/providers` 与 `app/analysis` 并入 `stock_core` 包，HTTP 层随之移除。

服务里的指标、信号、缠论是 Python 实现，与前端 TypeScript 实现、`scripts/chan_engine.py` 各自独立，尚无对拍测试保证一致（阶段 4 处理）。

## 安装与运行

依赖统一在仓库根目录的 `requirements.txt`（Python 3.11）。在仓库根目录：

```bash
python3.11 -m venv .venv
.venv/bin/python -m pip install --require-hashes -r requirements.txt
```

在 `backend/` 目录启动：

```bash
../.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

OpenAPI 页面在 `/docs`。前端设置 `NEXT_PUBLIC_API_BASE=http://127.0.0.1:8000`（不带结尾斜杠）即可启用该适配器，但不是每个请求都会经过它。

## 测试

在 `backend/` 目录：

```bash
../.venv/bin/python tests/test_backend.py
../.venv/bin/python tests/test_api.py
```

前者覆盖缓存、K 线存储、数据源回退、熔断、批量与 single-flight；后者用假数据源测试 HTTP 路由。两者都不访问真实数据源。

## 配置

| 变量 | 默认值 | 说明 |
|---|---|---|
| `CACHE_DB` | `/tmp/stock_cache.db` | JSON 响应缓存的 SQLite 路径；打不开时退回进程内存 |
| `STORE_DB` | `/tmp/stock_store.db` | K 线存储的 SQLite 路径；打不开时禁用 |
| `CACHE_STALE_GRACE` | `86400` 秒 | 过期条目保留多久以供陈旧读取 |
| `CACHE_MAX_ENTRIES` | `20000` | SQLite 清理阈值 |

## 路由

全部是 `/api/v1` 下无认证的 `GET`。代码格式为 `MARKET:CODE`，市场限 `US`、`HK`、`CN`、`CRYPTO`、`IDX`、`JP`、`KR`、`DE`、`GB`，例如 `US:AAPL`、`HK:0700`、`CRYPTO:BTCUSDT`、`IDX:^GSPC`。

| 路由 | 输入 | 输出 |
|---|---|---|
| `/health`、`/cache` | 无 | 运行时间、缓存与 K 线存储状态、熔断状态 |
| `/search` | `q`，最多 12 条 | 只能发现 CRYPTO 与部分 US/HK/CN |
| `/quotes` | `symbols`，最多 50 个 | 每个代码一行，失败时返回错误行 |
| `/ohlcv` | `symbol`、`interval=1d`、`range=1y` | K 线，通常由 SQLite 存储支撑 |
| `/analysis`、`/chan` | 同上 | 规则指标、信号、评分、缠论结构 |
| `/moneyflow`、`/chips` | 同上 | 由 K 线推算的资金流与筹码估计，不是交易所真值 |

区间与周期参数在 HTTP 层不做枚举校验，请使用 `1m/5m/15m/30m/1h/1d/1wk/1mo` 与 `1d/5d/1mo/3mo/6mo/1y/2y/5y/max`，并检查返回的 `source` 与条数。

## 数据源

| 市场 | 链路 | 边界 |
|---|---|---|
| US | Yahoo → Tencent → Stooq | Tencent 只提供美股报价；Stooq 是延迟日线 |
| HK、CN | Tencent → Yahoo | 分时约 320 根，周期 K 线上限 800 根 |
| CRYPTO | Binance 镜像 → OKX | OKX 上限 300 根，Binance 1000 根 |
| IDX、JP、KR、DE、GB | Yahoo | 单一数据源 |

每个数据源按操作独立熔断：连续 3 次失败冷却 120 秒。许可信息只做描述，不阻止路由。

## 已知问题

- **Binance 适配器没有映射 `30m`**：`CRYPTO` 的 `30m` 请求实际取到日线，却以 `30m` 标记并存储。修复前不要把它当 30 分钟数据。
- 默认 SQLite 在 `/tmp`，重启后可能丢失；K 线存储的 `full_days` 只是请求范围的高水位，不代表数据完整。
- 允许任意来源访问，没有认证和限流，不要公开暴露。
- 公共数据源的可用性、许可与历史深度不受仓库控制。
