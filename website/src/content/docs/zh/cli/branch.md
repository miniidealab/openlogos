---
title: "分支命令"
description: "检查并同步主分支、合入已归档的提案分支，处理生成文件冲突。"
---

运行 `openlogos branch status --format json` 查看当前分支、主分支、共同起点与领先/落后数。运行 `openlogos branch sync --base <ref> --format json` 合并该本地引用并处理符合规则的生成文件冲突。两者都支持 `--base`。

主分支依次从 `--base`、`branch_sync.base_branch` 或本地记录的远端默认分支解析。如需更新引用，请先更新后再同步。此命令不会拉取、推送或创建分支。

代码和规格冲突由使用者解决。继续前查看状态和剩余冲突。详见[分支同步规则](/zh/specs/branch-sync/)。

## 合入已归档的提案分支

在版本分支上，`openlogos branch integrate <ref> [--expect-proposal <slug>]... [--abort-on-conflict] [--format json]` 把已归档的提案分支合入当前分支（HEAD），供版本组装按归档顺序逐个合入提案。

- **先做来源检查**（只读，在任何改动之前）：来源含未归档提案（`active-proposal`）、没有带进已归档提案（`no-archived-proposal`）、带进了 `--expect-proposal` 名单之外的提案（`unexpected-proposal`）、名单中的提案缺失（`missing-expected-proposal`），或最后一次归档之后还有改动（`unverified-tail`）时，以 `BRANCH_SOURCE_NOT_INTEGRABLE` 拒绝（退出码 1，零改动）。带进来的提案按来源独有历史中的归档事件计算，来源事后清理归档目录不影响判断。
- 验收报告、测试结果账本等生成文件：只有来源改过的照常合入，两边都改过的取当前分支的版本；版本的结论以发布级验收（`openlogos verify --release`）为准。登记表逐条合并，计数器取较大者，同一编号内容不同时报冲突。
- 当前分支是来源的祖先时快进。结果为 `integrated`（退出码 0）、`up-to-date`（退出码 0）或 `conflicts`（退出码 2，见 `data.conflicts[]`）。不带 `--abort-on-conflict` 时保留合并现场由你解决；带上时中止合并，分支与验收、交付标记保持合入前的样子。

版本分支合回主分支不使用 `branch integrate`：把主分支快进到已部署且生产冒烟通过的提交。详见[分支同步规则](/zh/specs/branch-sync/) §12。
