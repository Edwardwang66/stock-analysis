# data 分支

本分支只存放自动化任务生成的 feed 数据，不放源码。源码、schema 与文档在 `main`。

- 初始快照：`main` 在 `c792b4da426c95963b7c6f49ff30e05d281b38cf` 时的 `feed/` 目录。
- 写入方：阶段 1 完成后，所有 feed 写入任务都通过统一发布脚本推送到本分支；切换前 `main` 仍是写入目标，切换时会再同步一次。
- 读取方：前端与 Pages 构建读 `https://raw.githubusercontent.com/<owner>/<repo>/data/feed/...`。
- 保留与归档：超出保留期的文件每月打包上传为 GitHub Release 附件，校验通过后才从本分支删除（重构决策 D4）。
- 不要强推、不要改写历史；修正数据请提交新的提交。

重构计划见 `main` 分支的 `docs/refactor-plan.md`。
