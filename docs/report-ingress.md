# 外部报告接入

仓库自己的任务直接写 `data` 分支（见 [feed 数据契约](../feed/README.md)）。仓库之外的程序或人要往 feed 里加报告，只能走这里说的接入口：提交签名的报告 JSON，由 `feed-validate.yml` 校验后发布到 `data` 分支的 `feed/reports/`。

仓库不提供投递客户端，也不运行外部代理。个股解读、盘前与收盘前简报都由仓库内的工作流生成（[工作流运维](operations/workflows.md)），不经过这个接入口。

## 报告格式

报告必须符合 [`feed/schema/report.schema.json`](../feed/schema/report.schema.json)（版本 `1.0`）。外部报告的 `kind` 只能是 `openclaw` 或 `manual`，`routine` 会被拒绝。

schema 只管结构，不管研究结论：日期格式不检查；因子候选的 `passed_gates`、`decision`、PBO、IC、t 值之间的关系不检查；提交的候选可以被复制到 `feed/factory/`，没有任何门控据此上线或拒绝；`market_state` 只随报告保存，不会改变看板上的市场状态。报告里的文字一律当作不可信的数据显示，不当作指令执行。

## 签名

接入要求 HMAC-SHA256 签名：对去掉 `signature` 字段后的规范 JSON（`stock_core.feed.lib.canonical_json`）计算，密钥是仓库 Secret `FEED_HMAC_SECRET`。用 `stock_core.feed.lib.sign_report(report, secret)` 生成即可。工作流缺少这个 Secret 时一律拒绝。`signature.key_id` 会被保存，但校验时不使用，没有密钥轮换。

HMAC 只证明提交者持有共享密钥，不授予 GitHub 写权限；触发接入口需要另外有本仓库的 GitHub 凭据，建议用只限本仓库、只限所需操作的细粒度令牌。

## 两个入口

**repository dispatch**：向本仓库发送事件类型 `openclaw-report`，报告放在 `client_payload.report`。工作流依次：严格解析 JSON；校验报告与签名；在 inbox 路径独占创建文件；并入 `feed/reports/`；写出由报告派生的文件并重建 `feed/index.json`；只发布本次写入清单里的路径。GitHub 返回 204 只表示事件被接受，是否发布成功要看工作流运行结果和 `data` 分支的提交。

**向 `main` 提 PR，改动 `feed/inbox/**`**：`pull_request_target` 用 base 提交里的校验器把 PR 内容当作数据检查，不执行 PR 里的代码。合并到 `main` 之后，由 `main` 上的 push 触发同一条发布流程。合并 PR 与发布报告是两件事，要确认后续运行成功。

本地先校验：

```bash
FEED_HMAC_SECRET=... python -m stock_core.feed.validate --require-signature feed/inbox/<id>.json
```

## 拒绝的情况

- JSON 不合法或不是对象，含非标准常量（`NaN`、`Infinity`）；
- 不符合 schema，签名缺失或不对，`kind` 为 `routine`；
- ID 或路径不合法、试图跳出目录；
- 文件超过 512 KiB，持仓超过 400 条，候选超过 50 个；
- `feed/reports/` 里已有同一个 ID。

重复 ID 是冲突，不是幂等重试：确实是新报告就换一个 ID；同一份报告重发之前，先查清上一次的投递和工作流状态。

## 边界

- 报告发布是若干次直接写入加一次索引重建，读者可能看到中间状态。
- 写入清单（`FEED_PUBLICATION_MANIFEST`）只限制提交哪些文件，不限制任务能写什么。
- 通过校验的报告不代表投资决策，也不证明分析正确。
