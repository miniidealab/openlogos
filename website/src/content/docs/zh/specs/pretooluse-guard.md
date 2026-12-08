---
title: PreToolUse Guard
description: OpenLogos 写入门禁如何判定哪些 AI 写入需要立案——受保护内容、Bash / PowerShell 执行后比对、恢复方式、不可豁免路径，以及各 AI 宿主的接入点。
---

OpenLogos guard 把变更管理规则——*launched 项目不立案不得修改代码与规格*——从「提醒」升级为工具层面的检查。它以 hooks 形式运行在 AI 宿主内：在 AI 写文件、执行命令之前检查，对 shell 命令还会在执行之后再比对一次。

本页是面向用户的摘要。规范性定义见 `logos/spec/pretooluse-guard.md`（由 `init` / `sync` 部署到你的项目中）。

## guard 何时生效

| 项目状态 | 行为 |
|---|---|
| 所有模块均为 `initial` | 放行写入。两个例外：guard 自有状态 `logos/.openlogos-runtime/` 任何工具都不能写；修改保护范围（`openlogos ignore` / `openlogos exempt` 的 `add` 或 `remove`）仍须宿主审批。 |
| `launched`，有活跃提案（存在 `logos/.openlogos-guard`） | 只能在提案范围内修改。guard 放行写入，但在 plan 阶段有一处收窄：plan 获批（`PLAN_APPROVED`）之前，提案 `deltas/` 下只允许写 GUI 原型 `deltas/prd/2-product-design/2-page-design/*.html`。ZCode、Qoder、WorkBuddy 还会按提案当前步骤（`proposal_step`）进一步收窄。 |
| `launched`，无活跃提案 | 只保护**会进入版本控制的内容**（见下文）。写入被忽略的依赖、构建产物、日志、缓存无需立案。受保护的写入会被阻断；shell 命令则在执行后反馈。 |

用 `openlogos change <slug>` 创建提案，它会写入 guard 文件、打开提案范围；`openlogos archive <slug>` 关闭它。

## 什么算受保护

项目处于 launched、无活跃提案、且 git 判据生效（项目根位于 git 工作树内，`git` 与 `node` 可用，事后检查引擎已部署）时，每个目标路径按以下顺序判定，先命中先返回：

| # | 路径 | 结论 |
|---|---|---|
| 1 | 项目根之外 | 不保护 |
| 2 | guard 自有状态：`logos/.openlogos-runtime/` | 保护，不可豁免；工具写入恒阻断 |
| 3 | 保护范围来源：任意层级的 `.gitignore`、`.git/info/exclude`、项目内的 `core.excludesFile`、`logos/logos.config.json` | 保护，不可豁免 |
| 4 | git 元数据（`.git/` 目录） | 保护，不可豁免 |
| 5 | 内置白名单——例如 `logos/changes/`、`logos/logos-project.yaml`、`logos/skills/`、`logos/spec/`、`AGENTS.md`、`CLAUDE.md`、`README*`，以及 `sync` 写入的宿主目录（`.claude/`、`.cursor/`、`.opencode/`、`.codex-plugin/`） | 不保护 |
| 6 | `guard.exempt` 条目（默认：`logos/resources/reference/` 与 `logos/resources/verify/baseline-seed-runs/*/staging/`） | 不保护 |
| 7 | `logos/resources/` 下的任何内容 | 保护，即使被 git 忽略 |
| 8 | 已被 git 跟踪 | 保护（含被忽略目录下强制入库的文件） |
| 9 | 被 git 忽略且未跟踪 | 不保护 |
| 10 | 其余（既未跟踪也未被忽略的新文件） | 保护 |

第 2～4 步先于白名单和 `guard.exempt` 判定，因此即使位于白名单或豁免目录之下也受保护（例如 `.claude/.gitignore`，或豁免了 `docs/` 时的 `docs/.gitignore`）。有活跃提案时，保护范围来源与 git 元数据可以像其他范围内文件一样修改；`logos/.openlogos-runtime/` 在任何状态下都阻断。

要调整保护范围，请使用 [`openlogos ignore` / `openlogos exempt`](/zh/cli/ignore-exempt)，不要直接编辑 `.gitignore` 或 `logos/logos.config.json`。

## Edit / Write 类工具：写入前判定

`Edit`、`Write`、`MultiEdit`、`NotebookEdit` 在执行前判定。目标受保护即阻断，提示中写明目标路径、受保护原因（已跟踪 / 未被忽略的新文件 / 规格目录 / 忽略规则来源 / git 元数据）与下一步——用 `openlogos change <slug>` 立案。目标属于依赖或构建产物目录时，还会提示可执行 `openlogos ignore add <pattern>`（该命令本身须经宿主审批）。

## Bash / PowerShell：事前轻判 + 执行后内容级比对

仅凭命令文字无法可靠判断 shell 命令会写什么，所以 git 判据生效时 guard 这样处理：

1. **事前轻判。** 在引号外按 `&&`、`||`、`;`、`|` 切段。能确定写入目标（重定向目标，或 `rm` / `cp` / `mv` / `mkdir` / `touch` / `chmod` / `chown` 及对应 PowerShell 命令的路径实参）且目标受保护时，执行前即阻断。无法确定目标的写法（变量、命令替换、通配符、`node -e`、脚本、`find -delete` 等）不再因此阻断。
2. **执行前拍快照**，记录受保护内容（`ls`、`cat`、`git status` 等只读命令可跳过）。
3. **执行后内容级比对。** 命令结束后，事后检查引擎按原始字节把受保护内容与快照比对。发现未立案的改动，就向 AI 反馈：
   - 变化文件列表及每个文件的变化类型（新增 / 删除 / 类型变化 / 内容变化）；
   - 归因——本次命令，或「可能来自未结束的后台调用或用户手动修改，需向用户确认」；
   - 每个可恢复文件的恢复命令；
   - 下一步：回滚这些改动，或先立案。无法归因到本次命令的变化会注明「需向用户确认，请勿自行回滚」。

恢复命令按快照恢复单个路径：

```bash
node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore <record_id> -- <path>
```

（Cursor 下引擎为 `.cursor/hooks/openlogos-guard-post.cjs`。）报告之后文件若又被改过，恢复会拒绝执行，不会冲掉之后的修改。快照时超过 5 MiB 或无法读取的文件标注为「不可自动恢复」。guard 从不自动执行恢复。

**独立的 `git` / `openlogos` 调用不报告。** 按 `&&`、`||`、`;` 切段后，每段都只是 `git`、`openlogos` 或 `cd` 的命令不报告变化——`git checkout`、`git pull`、`git reset --hard`、`openlogos sync` 等都适用。与其他命令组合（例如 `openlogos sync && node script.js`）即失去豁免，反馈会提示把调用拆开。

**OpenLogos 运行时状态不报告。** `logos/.runtime/`（如 archive-watch 在 Windows 上的协议目录）下的写入不再被报告为越界，也不给出 `restore` 建议，只读命令期间后台 watcher 的写入不再触发报错。该目录内的 `.gitignore` 与 git 元数据照常受检。

## 非 git 项目与回落

git 判据不生效时——项目不是 git 仓库、缺少 `git` 或 `node`、事后检查引擎缺失、或无法拍快照——guard 回落为 fail-closed 规则：安全命令白名单、写入模式识别、路径提取，写入目标解析不出即阻断。此模式下没有执行后比对。

复合命令**按段判定**，每一段都要通过：`ls && rm -rf src`、`true; rm src/x` 即使前一段无害也会被阻断。`cd` / `pushd` 之后的相对写入目标，在同一条 `&&` 链内按有效工作目录解析；有效目录变得不确定时（变量形式的 `cd`、`cd -`，或链被 `;`、`||`、`|`、`&` 打断），之后任何写入段都阻断。若回落是因为引擎缺失，提示中会要求运行 `openlogos sync`。

## 修改保护范围须经宿主审批

`openlogos ignore add|remove` 与 `openlogos exempt add|remove` 会改变 guard 的保护范围，因此在任何生命周期、任何提案状态下都受限（`list` 不受限）。它们只能以独立调用执行（允许 `cd` 前缀），复合形态一律阻断。

- **Claude Code**——权限模式为 `default` 或 `acceptEdits` 时，guard 请宿主针对这一次调用弹出原生审批。其他模式（`bypassPermissions`、`dontAsk`、`auto`、`plan`）或非交互运行下宿主不会弹窗，调用会被阻断；请在终端用 `! <命令原文>` 自行执行，或切换到默认权限模式后重试。
- **Cursor**——`beforeShellExecution` 返回 `ask`；宿主不能保证弹出审批时按 deny 处理。
- **ZCode / Qoder / WorkBuddy**——未接入原生审批。launched 项目中这些命令与其他非只读 shell 命令一样被阻断，请在终端自行执行。
- 对话中的口头同意不算审批；`openlogos next --auto` 的授权也不覆盖保护范围变更。

## 其他只能由人执行的命令

以下命令适用同一套受限命令规则（只接受独立调用、经宿主审批、先于安全白名单与独立 `openlogos` 调用豁免识别、任何生命周期与提案状态下都受限、`--auto` 不覆盖）：

| 命令 | 受限原因 |
|---|---|
| `openlogos approve …`（任何参数形态，含 `--help`） | 写入部署审批 |
| `openlogos deploy … --force-promote "<理由>"` | 越过晋级检查（不带该参数的 `openlogos deploy` 不受限） |
| `openlogos accept …`（任何参数形态，含 `--help`） | 记录冒烟阶段人工验收结果——只能由人记录 |
| `openlogos layered enable` / `openlogos layered disable`（任何参数形态，含 `--lite`） | 写 `logos/logos.config.json` 的 `verify.layered.enabled`，改变提案级验收实际执行的用例范围 |

- **Claude Code** 与 **Cursor** 经宿主原生审批，提示写明影响（开启简易档时写明档位与少跑的范围）；宿主不会弹窗的模式一律阻断，请用户在终端用 `! <命令原文>` 执行，人工验收结果也可在 RunLogos 界面记录。
- **ZCode / Qoder / WorkBuddy** 不能保证弹出审批，对 `openlogos accept` 与 `openlogos layered enable` / `disable` 一律拒绝（先于任何提前放行，任何生命周期下相同），请在终端执行。`openlogos layered status` 只读、不受限。
- **Codex / OpenCode** 没有写入拦截，由生成指令约束 AI 不执行这些命令。
- 项目尚未用当前 CLI 执行 `openlogos sync` 时，`openlogos layered enable` / `disable` 以 `LAYERED_SYNC_REQUIRED` 拒绝，避免项目内的旧 guard 副本把它们当普通调用放行。

## 已配置门禁的环境登记表

`logos/environments.yaml` 默认豁免（运维配置，修改不需立案）。一旦内容中出现 `promote_from`、`require_approval`、`require_release_pass` 或 `manual_acceptance` 字段名——或出现任何反斜杠字符——它就成为**门禁策略来源**（见[环境登记表](/zh/specs/environments#guard-规则)）：

- 豁免与 `guard.exempt` 不再适用，有活跃提案也不放行；
- Claude Code 的 **Edit / Write** 在 `default` / `acceptEdits` 模式下经原生审批，其他模式阻断；
- 可确定会写入、移动或删除登记表的 **shell 命令**（含 `>|`、`&>`、PowerShell `*>` 在内的重定向、`tee`、`sed -i`、`rm` / `mv` / `cp` 目标、带引号或绝对路径的写法）一律阻断；
- **只读访问放行。** guard 先识别引号与完整的重定向操作符，再按命令段判定，并区分命令名、普通参数与重定向目标：只有命令名是写类命令且同段提到登记表，或重定向目标是登记表时才算写入。因此带 `2>/dev/null`、`2>&1` 的查询、把登记表内容重定向到其他文件、搜索词里含 `cp` 或 `>` 的 `grep` 都放行。无法可靠判定时（heredoc 正文或命令替换中提到登记表、写入目标含变量或通配、命令里有会执行参数的程序如 shell、解释器、`xargs`、`find`，或有分组结构）按整条命令保守拒绝。

Claude Code（Bash 与 PowerShell）与 Cursor（darwin 与 win32）同一判据。没有任何门禁字段的登记表保持豁免——加上第一个门禁字段的那次修改照常放行。

## 合并目标（合并之后、归档之前）

`openlogos merge` 为活跃提案写出 `SPEC_MERGED` 之后，被合并的文件（`merge_baseline.targets[]`）只能经增量合并改动——修改本提案的 delta，再执行 `openlogos merge <slug>`。

| 宿主 | 行为 |
|---|---|
| Claude Code、ZCode、Qoder、WorkBuddy | 对合并目标的 Edit / Write 被拒绝，原因中给出对应的 delta 文件，如 `logos/changes/<slug>/deltas/test/core-S01-test-cases.md` |
| Claude Code（Bash / PowerShell） | 执行后发现合并目标内容漂移即报告 |
| Cursor | 在编辑或 shell 命令之后报告 |

写本提案 `deltas/` 下的文件与非合并目标不受影响；`openlogos merge` / `archive` 本身不经工具调用。主文档已被直接改过时：与新 delta 合并结果逐字相同的改动由 `openlogos merge <slug>` 自动采用；其余用 `openlogos merge <slug> --restore-drift` 先把改动存为 `reviews/drift/` 下的补丁，再按 delta 写回。详见[变更管理](/zh/specs/change-management)。

## 不可豁免的路径

任何 `guard.exempt` 条目或白名单都不能放开以下路径：

- 任意层级的 `.gitignore`；
- `.git/info/exclude`（以及项目内的 `core.excludesFile`）；
- `logos/logos.config.json`；
- git 元数据（`.git/` 及其下路径）；
- guard 自有状态 `logos/.openlogos-runtime/`。

`openlogos exempt add` 会拒绝这类条目；配置中手写的非法条目会被跳过并告警。

## 各宿主接入点

| 宿主 | 接入点 | 门禁强度 |
|---|---|---|
| **Claude Code** | `SessionStart`（阶段上下文与待报告项）；`PreToolUse`，matcher 为 `Edit\|Write\|MultiEdit\|NotebookEdit\|Bash\|PowerShell`；`PostToolUse`，matcher 为 `Bash\|PowerShell\|BashOutput\|TaskOutput\|KillShell\|TaskStop`；`PostToolUseFailure`，matcher 为 `Bash\|PowerShell`；`Stop` | 完整：编辑事前阻断，shell 命令事前轻判 + 执行后比对，保护范围变更走原生审批 |
| **Cursor**（IDE 与 `cursor-agent` CLI） | `.cursor/hooks.json`：`sessionStart`、`beforeShellExecution`（事前轻判 + 快照）、`afterShellExecution`（事后检查）、`afterFileEdit`（事后报告） | 部分强度：OpenLogos 未接入 `preToolUse`，文件编辑只在事后报告，不会事前阻断。受保护判定与 Claude Code 一致。有活跃提案时，shell 命令中的每个输出重定向都经共享 Bash 解析器按提案范围判定——引号内与 heredoc 正文里的 `>` 不算重定向，相对目标随 `cwd` 与 `cd` 推进，写向项目根之外（含 `/dev/null`）的不判定 |
| **ZCode / Qoder / WorkBuddy** | 插件 `hooks/hooks.json`：`SessionStart` 与 `PreToolUse` | 保守的 PreToolUse 硬拦：launched 项目中，少量只读命令之外的 shell 命令一律阻断，文件写入按 `proposal_step` 收窄（plan 阶段只允许 `proposal.md` / `tasks.md`，写 delta 阶段只允许 `deltas/**` 与 `tasks.md`）。不使用 git 判据，没有执行后比对 |
| **Codex / OpenCode** | 仅注入会话上下文 | 无写入拦截 |

`init`、`adopt`、`sync`、`launch` 负责部署与刷新这些 hooks。升级 CLI 后请在每个项目中执行 `openlogos sync`，否则项目仍运行旧版 guard——见[从 0.13.x 升级](/zh/getting-started/upgrade-from-0-13)。

## 已知限制

- 执行后比对发生在写入之后：内容已经被改动，需要按报告回滚。恢复在 git 回收所存对象之前有效（默认两周）。
- 宿主始终不报告结束的后台任务，其记录会一直保持打开；期间的变化以「需向用户确认」的形式各报告一次。
- 被 git 忽略、未跟踪、不在 `logos/resources/` 下且不属于不可豁免路径的内容，按设计不受保护。
- guard 防的是 AI 无意或惯性越界，不防有意绕过它的 agent。

## 相关

- [`openlogos ignore` / `openlogos exempt`](/zh/cli/ignore-exempt) —— 管理保护范围
- [`openlogos change`](/zh/cli/change) —— 创建提案
- [`openlogos sync`](/zh/cli/sync) —— 重新部署 guard 脚本与 hooks
- [Cursor 插件](/zh/specs/cursor-plugin) —— Cursor 资产布局与 hooks
- [变更管理](/zh/specs/change-management) —— guard 所守护的 Delta 工作流

## 模块归属、知识与后台执行

混合生命周期项目先按路径识别文件归属，再应用所在模块的生命周期规则；共享与未归属路径仍受保护。无需立案且需要校验的知识写入使用 `knowledge apply`。托管 hook 可在宿主不再报告该任务或记录到期时关闭后台记录。升级后用 `openlogos sync` 刷新项目 hook。
