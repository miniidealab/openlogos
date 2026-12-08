---
title: "分支同步规则"
description: "branch_sync 的主分支选择与生成文件处置，以及 branch integrate 如何把已归档的提案分支合入版本分支。"
---

每次调用按 `--base`、`branch_sync.base_branch`、本地记录的 `origin` 默认分支顺序解析主分支。`branch status` 只读，`branch sync` 执行本地合并。

生成文件处理规则对符合条件的共用验收结果等取主分支版本。可通过 `branch_sync.replace_paths` 追加 `logos/resources/verify/` 内符合条件的路径。受保护的基线运行、基线账本与部署报告继续按各自合并规则执行。

主分支新增的文件若被未跟踪或忽略的文件占用，命令可在合并前拒绝并报告路径。代码与规格冲突由使用者处理，命令不统一发号。

## 把已归档的提案分支合入当前分支（`branch integrate`）

```bash
openlogos branch integrate <ref> [--expect-proposal <slug>]... [--abort-on-conflict] [--format json]
```

用于团队版本化发布：执行机在 `release/<版本号>` 这类版本分支上，按归档时间从早到晚，把已归档的提案分支逐个合入当前分支（HEAD）。`<ref>` 是来源分支；命令不读取 `branch_sync.base_branch`，也不读取远端默认分支。

**来源检查。** 取锁与发起合并之前，命令只读 git 历史，第一个不满足的检查即以 `BRANCH_SOURCE_NOT_INTEGRABLE` 拒绝（退出码 1，零改动）：

1. `active-proposal`——来源在 `logos/changes/` 下还有未归档的提案目录。
2. `no-archived-proposal`——来源没有带进任何已归档提案。
3. 给出 `--expect-proposal`（可重复）时：带进了名单之外的提案报 `unexpected-proposal`；名单中的提案既没有带进来、目标分支也没有归档过，报 `missing-expected-proposal`。
4. `unverified-tail`——来源在最后一次归档提交（归档点）之后还有未经验收的改动。

带进来的提案按来源独有历史（`A..B`，遍历全部父支）中的归档事件计算，来源事后清理了归档目录也不影响判断。目标分支已包含来源分支时结果为 `up-to-date`；给出了 `--expect-proposal` 时名单仍须全部到位。

**合并规则。** 与 `branch sync` 相同，冲突时以「取目标分支」为原则：

- 处置清单内的生成文件（验收报告、测试结果账本、`branch_sync.replace_paths`）：只有来源改过的照常合入；两边都改过且不同时取目标分支的版本（`kept-target`，目标没有该路径时为 `deleted`）。版本的结论以 `openlogos verify --release` 写出的发布级验收报告为准，不看这些文件。
- `logos/logos-project.yaml` 逐条三方合并；计数器取较大者，两个提案取了同一编号而内容不同时报冲突。
- 目标分支是来源分支的祖先时直接快进。前置条件、模块事务锁、未入库文件占用检查与中途失败回退均与 `branch sync` 相同。

**冲突。** 不带 `--abort-on-conflict` 时，剩余冲突保留在工作区，由调用方解决后提交（结果 `conflicts`，退出码 2）；带上时，命令收集完冲突即中止合并，分支回到合入前，验收与交付标记原样保留。被退回的提案由研发返修：新建修正提案，用 `openlogos branch sync --base release/<版本号>` 同步版本分支并解决冲突，验收通过后归档，再报告修正提案名；下次合入时在 `--expect-proposal` 中同时给出原提案与修正提案。

**版本分支合回主分支**不使用 `branch integrate`：取已部署且生产冒烟通过的提交 S，核对主分支 HEAD 等于 S 或是 S 的祖先，执行 `git merge --ff-only S`，再把版本标签打在 S 上。

JSON 输出（`data.commit`、`data.conflicts[]` 与 `BRANCH_SOURCE_NOT_INTEGRABLE` 的 details）见 [CLI JSON 输出](/zh/specs/cli-json-output#branch-integrate)。`branch sync` 与 `branch status` 的行为不变。
