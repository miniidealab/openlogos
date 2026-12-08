---
title: 变更管理
description: Delta 变更管理机制——变更提案、影响分析、交付门、一次调用的原子合并、增量修正、切片与归档。
---

Delta 变更管理规范定义了 OpenLogos 项目在首个开发周期之后如何处理功能迭代与 Bug 修复。每个变更都从提案开始，经过评审，再合并回主文档——确保可追溯、可审计、可回滚。

## 核心原则

1. **不直接修改主文档**——每个变更都先在 `logos/changes/` 中创建提案
2. **影响分析先行**——`proposal.md` 必须明确变更范围与部署影响
3. **按需传播**——不是每次都全链路更新，只更新受影响的环节
4. **部署可追溯**——需要部署的提案必须带部署任务与冒烟测试方案
5. **归档留痕**——变更完成后归档，保留完整历史
6. **同一时间只有一个活跃提案**——未归档的提案持有 guard 时，`openlogos change` 拒绝创建新提案

## 生命周期状态

模块通过 `openlogos launch` 从 `initial` 进入 `launched` 后启用变更管理。首个开发周期内，变更按阶段推进进行，无需提案。

| 生命周期 | 行为 |
|-----------|----------|
| `initial` | 自由遵循 Phase 1 → 2 → 3 推进，无需提案 |
| `launched` | 修改会进入版本控制的代码与规格，须先通过 `openlogos change <slug>` 创建提案 |

## 目录结构

```
logos/
├── resources/                    # 主文档（当前的「真相」）
│
└── changes/                      # 变更提案工作区
    ├── add-remember-me/          # 一个活跃提案
    │   ├── proposal.md           # 变更说明 + 影响分析
    │   ├── tasks.md              # 任务清单（[delta] / [code] / [deploy]）
    │   ├── deltas/               # Delta 文件（增量修改）
    │   │   ├── prd/
    │   │   ├── api/
    │   │   ├── database/
    │   │   └── scenario/
    │   ├── SPEC_MERGED           # openlogos merge 最后一步写入
    │   └── TEST_SLICE_MANIFEST.json  # openlogos slice plan 写入
    │
    └── archive/                  # 已完成变更的历史（仅供审计）
        └── 20261012-1430-add-remember-me/
```

## 守卫机制

`openlogos change` 写入 `logos/.openlogos-guard`，记录活跃提案；`openlogos archive` 删除它。

- **guard 存在** → AI 可以修改代码与规格，但只能在提案范围内
- **guard 不存在** → launched 项目中写入受保护内容会被拒绝；须先运行 `openlogos change <slug>`

### guard 保护什么

0.16.0 起，guard 以**会进入版本控制的内容**为保护对象，而不是一份命令词清单。在 launched 的 git 项目中、没有活跃提案时：

- **受保护**：已跟踪文件、未被 git 忽略的新文件，以及 `logos/resources/` 下的一切（即使被忽略）。忽略规则来源（各级 `.gitignore`、`.git/info/exclude`）、`logos/logos.config.json`、git 元数据与 guard 自有状态永远不可豁免。
- **不受保护**：被 git 忽略的未跟踪文件——依赖、构建产物、日志与缓存——以及 `guard.exempt` 中列出的路径。写入它们无需立案。
- **Edit / Write 类工具**在执行前判定。**Bash / PowerShell** 先做轻判（只在写入目标可确定且受保护时阻断），**执行后再按内容比对**：发现未立案的受保护内容变化时，guard 反馈变化的文件与恢复命令。
- 独立的 `git` 与 `openlogos` 调用不报告。

完整契约（含各宿主的差异）见 [PreToolUse Guard](/zh/specs/pretooluse-guard)。

### 修改保护范围

请使用保护范围命令，而不是手工编辑 `.gitignore` 或 `logos/logos.config.json`：

```bash
openlogos ignore add|remove|list <pattern>   # .gitignore 中的托管区块
openlogos exempt add|remove|list <path>      # guard.exempt：无需立案的已入库路径
```

`add` / `remove` 会改变 guard 的保护范围，因此**必须由用户在宿主的原生权限弹窗中批准**（`list` 不受限）。对话中的口头同意不算批准。若当前权限模式下宿主不会弹窗，请在终端自行执行（Claude Code 中用 `! <命令原文>`），或切换到默认权限模式后重试。`--auto` 的 standing 授权不覆盖这些命令。详见 [`openlogos ignore` / `openlogos exempt`](/zh/cli/ignore-exempt)。

### 部署审批类命令只能由人执行

[环境登记表](/zh/specs/environments)的两条部署命令以同样方式受限，在任何 lifecycle、任何提案状态下都受限（有活跃提案也不解除）：

- `openlogos approve …`，任何参数形态（含 `--help`）——它会写入部署审批；
- `openlogos deploy … --force-promote "<理由>"`——它会越过晋级检查。不带 `--force-promote` 的 `openlogos deploy` 不受限。

两者都必须单独调用（只允许 `cd <目录> &&` 前缀），与其他命令组合一律阻断。Claude Code 在 `default` / `acceptEdits` 权限模式下由宿主对这一次调用弹出审批；其他权限模式或无人值守运行时直接阻断，请在终端自行执行。Cursor 经 `beforeShellExecution` 请求审批。RunLogos 等宿主 driver 不得代替用户批准这类审批。

记录冒烟阶段人工验收结果的 `openlogos accept`（0.16.25 起）以同样方式受限，任何参数形态都受限；ZCode、Qoder、WorkBuddy 适配层在任何提前放行之前一律拒绝它。

### 已配置门禁的环境登记表

`logos/environments.yaml` 平时是内置默认豁免（运维配置）。一旦文件中出现 `promote_from`、`require_approval` 或 `require_release_pass` 字段名，或写了 `manual_acceptance` 字段，它就是门禁策略来源：豁免与 `guard.exempt` 都不再适用，活跃提案也不构成放行理由，AI 对该文件的修改、shell 写入、移动与删除都要经宿主原生审批（宿主无法弹窗时阻断）。0.16.46 起，只**读取**登记表的 shell 命令（带 `2>/dev/null` 或 `2>&1` 的查询、搜索词里含 `cp` 或 `>` 的 `grep` 等）不再被误判为写入。详见 [`openlogos ignore` / `openlogos exempt`](/zh/cli/ignore-exempt)。

已知限制：ZCode、Qoder、WorkBuddy 适配层目前尚未实施 `approve` / `--force-promote` 的限制与受门登记表保护；使用这些宿主时，请在自己的终端里执行审批。

### 合并目标只经 delta 修改

0.16.43 起，提案合并之后（存在 `SPEC_MERGED`）、归档之前，`SPEC_MERGED` 记录的合并目标——包括根目录 `spec/`、`skills/`，不只 `logos/resources/`——只能改本提案 `deltas/` 下对应的 delta，由增量合并 `openlogos merge <slug>` 落盘。Claude Code、ZCode、Qoder、WorkBuddy 的 guard 拒绝直接写这些文件，并给出应改的 delta 文件路径；Bash 写入与 Cursor 编辑在事后报告。见[修正已合并的提案](#修正已合并的提案)。

## 两档授权

- **半自动（默认）**——`openlogos merge`、`openlogos verify`、部署、`openlogos smoke`、`openlogos archive` 与 `git push` 是人类确认点。AI 只在用户明确要求时执行；「按流程走完」之类说法不构成授权。
- **全自动（`openlogos next --auto`）**——选择 `--auto` 即对整个提案给出 standing 授权：可跳的 flow 门自动放行，verify、部署、smoke、archive 与 `git push` 无需逐步确认。每次自动放行都追加记录到 `GATE_AUTO_PASSED`。
- **硬红线（任何模式）**——`gate:implement:loop-exhausted`：达到迭代上限仍未通过测试的代码绝不放行，`--auto` 也不例外。
- **硬红线（任何模式）**——目标环境要求审批而该版本未获审批，或晋级检查未通过（`DEPLOY_APPROVAL_REQUIRED` / `DEPLOY_PROMOTION_UNVERIFIED`）：部署停在「等待审批」或「晋级未满足」，由人审批后重新驱动即可继续。AI 不得自行执行 `openlogos approve`、不得加 `--force-promote` 越过晋级、不得换环境或版本、不得改用手工部署或 `deploy-done`，也不得修改已配置门禁的 `logos/environments.yaml` 来关闭门禁。
- **硬红线（任何模式）**——目标环境要求发布级验收（`require_release_pass: true`）而该提交在本机平台上没有发布级 PASS（`DEPLOY_RELEASE_UNVERIFIED`）：没有越过参数，`--force-promote` 也不越过它。满足它只能靠该提交上真实通过的 `openlogos verify --release`（按 verify 的授权规则执行）；AI 不得修改 `require_release_pass`、换环境或版本、改用手工部署或 `deploy-done`，也不得伪造发布级运行记录。
- **硬红线（任何模式）**——冒烟阶段「等待人工验收」且仍有未记录的人工用例（`gate.result=PENDING`，驻留态 `awaiting-manual-acceptance`）：人工验收结果只能由人记录。AI 不得执行任何形态的 `openlogos accept`，不得修改登记表的 `manual_acceptance`，也不得为人工用例伪造 smoke 结果。
- **硬红线（任何模式）**——外部环境定义（`OPENLOGOS_EXTERNAL_ENVIRONMENTS`）只能由派发部署任务的执行机（如 RunLogos Team 的执行机）提供。AI 不得设置或修改该环境变量，不得生成、修改或替换外部环境定义文件，也不得借此改变部署目标或绕过审批、晋级、发布级验收与人工验收。

merge 之后、代码完成之后、归档之后，AI 都会自动提交（并告知用户）。详见 [`openlogos next`](/zh/cli/next)。

## 文件规范

### proposal.md

`openlogos change` 会写出完整模板；请在模板上原地逐段填写，不要整篇重写。必填章节由 `openlogos change-lint`（L0）检查：变更原因、变更类型、变更范围、部署影响、变更概述、决策澄清。模板还包含可选的「最小实现论证」和「UI/UX 变更声明」块（GUI 项目由 L7 检查）。

- **部署影响**是提案级部署决策。「无需部署」即不写 `[deploy]` 分节；「需要部署」即写 `[deploy]` 分节，并更新部署方案（或引用一份已合并的部署方案）。0.16.45 起英文提案的 `Deployment required` / `Smoke required` / `Deployment reason` 与中文同样被读取；写了不部署却留着 `[deploy]` 分节时报 `deployment_decision_conflict`。
- **提案默认部署环境**——[环境登记表](/zh/specs/environments)配置了 `proposal_default_env` 时，新提案默认需要部署到该环境，纯文档、纯规格类提案也一样（0.16.45 起）。`openlogos change` 据此预填「部署影响」（需要部署、影响环境、带环境 id 的部署原因占位）与 `[deploy]` 分节。只有用户的明确原话（「这次不部署」或指定其他环境）可以覆盖；AI 自己认为不必部署不构成覆盖。没有适用的默认环境时模板不变。
- **决策澄清**中放 `openlogos/clarification@1` 块，覆盖五类影响——`data`、`compatibility`、`security_privacy`、`public_release`、`external_commitment`——以及用户做出的决定。部署与公开发布分别决策。该块是写给人看的记录，不是硬门。详见 [`openlogos change`](/zh/cli/change)。

#### 验收标准

0.16.24 起，模板在「决策澄清」与「变更概述」之间有「验收标准」段，让用户批准方案时就看到本次验收需要什么。三个字段都必须填写（没有就写「无」）：

- **自动验收环境要求**——自动用例需要的机器条件，写成预期写入 `verify.requirements` 的反引号条目：`` `env:<变量名>` ``（只写名字）、`` `command:<命令名>` ``（`PATH` 上的命令）、`` `check:<检查名>` ``（由检查命令确认的条件）。`[code]` 任务须把它们写入 `logos/logos.config.json`；`openlogos verify` 在执行任何命令之前对账，漏写以 `acceptance_requirement_undeclared` 判 FAIL。
- **平台限定用例**——只在特定平台、执行身份或平台能力下执行的用例 ID；条件不成立时写平台跳过原因。
- **需要人参与的验收**——本次新增或修改的 `[manual]` UT / ST / SMOKE 用例，以及它们将在哪个开启了人工验收的环境的冒烟阶段执行。

缺段只警告（`acceptance_criteria_missing`）；字段缺失、为空、仍是占位或条目格式非法报违规（`acceptance_criteria_invalid`）。详见[测试结果](/zh/specs/test-results)。

#### 受影响场景

0.16.27 起，模板在「验收标准」之后有「受影响场景」段——一个 fenced YAML 块，说明本提案的 delta 波及了哪些已有场景：

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未填写）| assessed | unknown
shared_change: false         # true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S13
    reason: 修改了 verify 的门禁判定，S13 的结果读取用例依赖它
```

- **只声明有 delta 的场景**——本提案改了该场景的场景文档，或新增、修改、删除了其测试用例文档中的用例。声明了却没有 delta 的场景给出警告 `affected_scenarios_without_delta`，也不会为它额外执行用例。
- **`shared_change: true`** 表示作者要求本次提案级验收执行全部用例（只在完整档生效）。改了共用模块、说不清波及范围时使用；依赖升级、构建或测试配置改动不必写 `true`。
- **`assessment: unknown`** 是合法取值，但不要用它表达「拿不准」：分层开启时它会让验收判 FAIL。应写 `assessed` 并把 `shared_change` 写成 `true`。
- **change-lint**：缺段与 `unknown` 只警告（`affected_scenarios_missing`、`affected_scenarios_unknown`）；仍为 `pending`、结构非法、理由为空、编号重复或场景不存在报违规（`affected_scenarios_invalid`）。
- **verify 怎么用**（仅分层验收开启时）：**简易档**（`openlogos layered enable --lite`）不读这一段，只执行本提案用例与主链路用例。**完整档**纳入有 delta 的场景与 `verify.layered.shared_paths` 覆盖的场景；声明不可用（缺失、非法、`unknown`、场景不存在）时，提案级验收在执行任何测试之前判 FAIL（`layered_declaration_unusable`，0.16.39 起），提案起点不可用判 FAIL（`layered_base_ref_unavailable`）——声明了 `shared_change: true` 时除外。

未开启分层验收的项目不读取这一段。详见[测试结果](/zh/specs/test-results)。

### tasks.md

```markdown
# 实现任务

## [delta] 规格变更
- [ ] 产出 delta 文件到 deltas/prd/1-product-requirements/ — 更新需求
- [ ] 产出 delta 文件到 deltas/api/ — 更新 API YAML

## [code] 代码实现

## [deploy] 部署执行
- [ ] 部署到预发环境
```

- `## [delta]`——每个 delta 文件一个任务。全部勾选 → `ready-to-merge`
- `## [code]`——**计划阶段保持为空**。merge 之后由 `slice-planner` 通过 `openlogos slice plan --file <slices.json>` 写入切片，同时生成 `TEST_SLICE_MANIFEST.json`
- `## [deploy]`——仅当提案需要部署时存在
- 纯代码提案没有 `[delta]`，但保留空的 `## [code]` 标题，并且仍要执行 no-delta `openlogos merge`
- 不要添加 verify / 验收任务——`openlogos verify` 是独立的 CLI 步骤

详见 [tasks.md 格式](/zh/specs/tasks-spec)。

### deltas/ 目录

Delta 文件使用带标记的章节：

```markdown
## ADDED — [新增内容标题]
[完整的新内容]

## MODIFIED — [已有章节标题]
[整节的完整内容]

## REMOVED — [删除的章节标题]
[删除原因]
```

- 标题即**章节锚**，必须恰好命中目标文档中的一个章节；标题重复时用 `父级 > 子级` 或 `标题 [2]`。
- `MODIFIED` 替换到下一个同级或更高级标题为止——改写多个章节时每节各写一个块。
- `MODIFIED` 章节中未变更的结构化 ID 必须原样带上；部分删除写成 `MODIFIED`（剩余内容）+ `REMOVED-ITEMS`（点名被删 ID）。
- **正文标题会被重定位。** 正文最浅标题浅于段标题下一级时，全部正文标题整体下沉，使它落在段标题下一级，相对层级不变（顶层 `ADDED` 段合成为 H2，正文从 H3 起）。最终级别不能超过 H6，所以顶层 `ADDED` 段的正文标题最多相差 3 级。越界时 `openlogos change-lint` 报 `delta_heading_too_deep`（exit 2），`merge` 同样拒绝（0.16.49 起）。整体上提无效——只上提过深的小节，或改成加粗段落标题；不要在 H6 章节下 `ADDED` 子章节。
- **新建整篇 Markdown 文档**有两种写法：**整文件封装**——首行 `## ADDED — <目标路径>（新文件，整文件）`，其后是文档最终字节，标题原样落盘（只在目标尚不存在时受理）；或**章节 `ADDED`**——段标题即文档标题，段内不要再写同名标题。
- 非 Markdown 目标使用整文件控制行。`api/` 下未声明 `openapi` 的 `.json` 是普通 JSON（只查重复键与语法）；`database/` 下只含 `ALTER TABLE` / `CREATE INDEX` 的 `.sql` 是增量迁移，写成独立的新文件并注明迁移与回滚（0.16.38 起）。

delta 目录镜像主文档目录，嵌套路径原样保留：

| Delta 路径 | 对应 |
|-----------|----------------|
| `deltas/prd/` | `logos/resources/prd/` |
| `deltas/api/` | `logos/resources/api/` |
| `deltas/database/` | `logos/resources/database/` |
| `deltas/scenario/` | `logos/resources/scenario/` |
| `deltas/test/` | `logos/resources/test/` |

## 变更工作流

```
1. 创建提案（CLI）
   └── openlogos change <slug>  → proposal.md + tasks.md + deltas/，写入 guard

2. 编写方案（change-writer）
   └── 填写 proposal.md（含决策澄清）与 tasks.md（[delta] / [deploy]，[code] 留空）
   └── GUI 项目：此时产出 UI 原型，让方案连同界面一起批准
   └── openlogos change-lint → 必须 exit 0
   └── plan-exit 门：用户批准方案

3. 编写 delta（change-writer）
   └── 每个 [delta] 任务一个 delta，逐项勾选 → ready-to-merge
   └── openlogos change-lint → 必须 exit 0
   └── spec-exit 门：审 delta、授权合并

4. 合并（CLI，人类确认点）
   └── openlogos merge <slug>
   └── 一次调用：准入（= change-lint）→ 按章节锚合成 → 原子落盘
       → 最后写含 test_change_set 的 SPEC_MERGED。全有或全无。
   └── AI 按规格提交清单提交规格变更（git add -f -- <清单>）

5. 规划切片（slice-planner）
   └── slices.json → openlogos slice plan --file slices.json
   └── 写入 [code] + TEST_SLICE_MANIFEST.json
   └── slice-exit 门：用户批准切片划分

6. 实现（code-implementor）
   └── 逐切片：业务代码 + 测试 + OpenLogos reporter；AI 提交代码

7. 验收（CLI，人类确认点）——Gate 3.6
   └── openlogos verify → VERIFY_PASS / VERIFY_FAIL

8. 交付（仅当提案需要部署）
   └── 按部署方案执行部署（人类确认点）
   └── openlogos deploy-done（Gate 3.7）→ openlogos smoke（Gate 3.8）

9. 归档（CLI，人类确认点）
   └── openlogos archive <slug> → 移入 archive/，删除 guard；AI 提交
   └── git push（人类确认点）
```

### 修正已合并的提案

第 4 步之后如需修改 delta，直接修改后再次运行 `openlogos merge <slug>`。命令按记录的合并基线增量修正（`result:"amended"`），清除 `VERIFY_*` / `DEPLOY_DONE` / `SMOKE_*`，使修正后的规格重新验收，`[code]` 与切片批准保持不变。`openlogos status --format json` 以 `spec_amend` 展示待应用状态。详见 [`openlogos merge`](/zh/cli/merge)。

**合并之后只改 delta。** 归档之前不要直接修改合并目标，也不要「delta 与主文档各改一遍」（guard 会拒绝，见[上文](#合并目标只经-delta-修改)）。自测需要新内容时，改 delta，等增量合并落盘后再测。已经直接改过合并目标（漂移）时，0.16.43 起：

- 与新 delta 合并结果逐字相同的改动，由普通 `openlogos merge <slug>` **自动采用**；`status` 的 `spec_amend` 以 `drift_adoptable` / `drift_blocked` 给出判断；
- 其他改动会使修正以 `MERGE_AMEND_DRIFT` 拒绝。执行 `openlogos merge <slug> --restore-drift`：先把直接改动存为提案目录 `reviews/drift/` 下的补丁，再按 delta 写回（结果为 `drift-restored`），补丁的去留交给评审。写回过程中目标又被保存时返回 `MERGE_AMEND_DRIFT_CHANGED`。`--restore-drift` 与 `merge` 属同一授权。

### 合并后的规格提交：规格提交清单

项目可能用 `.gitignore` 排除 `logos/resources/` 等规格目录，此时 `git add -u` 或 `git add .` 会悄悄漏掉合并新写出的文件。0.16.47 起，`openlogos merge` 成功后给出**规格提交清单**（JSON `commit_paths`，文本输出附一行 `git add -f -- <清单>`），包括合并写出的目标、撤回时写回原状的目标、采用或写回的漂移目标、资源索引或决策计数器有变化时的 `logos/logos-project.yaml`，以及已落盘的原型产物。

- AI 只按该清单执行 `git add -f -- <清单>`；确需一并提交的其他已跟踪文件（如提案目录内的记录）逐一用 `git add -u -- <path>` 指定。
- 不执行无路径参数的 `git add -u` / `git add .`——它们会把与本次合并无关的改动带进规格提交。不改 `.gitignore`，也不强制入库清单之外被忽略的文件。
- 合并已落盘、尚未暂存时中断，重新执行 `openlogos merge <slug>` 返回 `already-merged` 并取回同一份清单；合并后被编辑过的文件列入 `commit_paths_edited`，提交前先核对。

## launched 流程

在 launched 流程下（见 [Flow 规格](/zh/specs/flow-spec)），生命周期是七个子流程组成的流水线：

```
plan → spec → merge → slice → implement → deliver → close
```

| 子流程 | 节点 | 出口门 | 说明 |
|---------|-------|-----------|--------------|
| **plan** | `write-proposal`、`write-tasks` | `plan-exit`（human，可跳） | `write-tasks` 只产 `[delta]` / `[deploy]`——**不产 `[code]`** |
| **spec** | `write-delta` | `spec-exit`（human，可跳） | `when: delta_required`；审 delta + 授权合并 |
| **merge** | `generate-merge-prompt`、`apply-merge` | — | 一次 `openlogos merge` 调用写入 `SPEC_MERGED` 即完成本子流程（第一个节点 id 为历史沿用）。纯代码提案执行 no-delta merge |
| **slice** | `plan-slices`（slice-planner） | `slice-exit`（human，可跳） | `when: code_required`；基于**已合并**规格 + 真实测试 ID 切片 |
| **implement** | `code`、`verify` | — | 默认激活切片循环（`until: code_slices_green`，`max_iters: 30`） |
| **deliver** | `deploy`、`smoke` | `deliver-entry`（human，可跳） | 部署在**提案级**决策 |
| **close** | `archive` | — | — |

- **`[code]` 切片发生在 merge 之后。** 它基于真实的已合并规格与固定的测试 ID 划分，而不是对草稿猜测。提前填写的切片会被 `openlogos merge` 重置（备份到 `CODE_AUTORESET`）。
- **无 delta 也要完成 spec-complete。** 纯代码提案执行 `openlogos merge <slug>`，写入 `type:"no_delta_spec_complete"` 的 `SPEC_MERGED`。在此之前 `next` / `status` 报告 `spec-complete-required`；之后若缺真实测试 ID 则报告 `test-id-required`。
- **部署是提案级决策。** `deployment_required` / `smoke_required` 来自提案的部署影响加 `[deploy]` 分节，从不取模块默认值。

驻留态 `ready-to-delta`（`plan-exit` 处）、`ready-to-merge`（`spec-exit` 处）与 `ready-to-implement`（`slice-exit` 处）表达流程在哪里等待；见 [`openlogos status`](/zh/cli/status)。

## 变更传播规则

| 变更类型 | 最小更新范围 | 说明 |
|------------|---------------------|-------------|
| 需求级 | 全链路 | 需求变了——所有下游都可能受影响 |
| 设计级 | 原型 + 场景 + API/DB + 编排 + 代码 | 需求不变，实现方式调整 |
| 接口级 | API/DB + 编排 + 代码 | 设计不变，接口细节调整 |
| 代码级修复 | 代码 + 重新验收 | Bug 修复，不涉及设计变化 |

## Git 集成

- 每个变更提案对应一个 Git 分支：`change/{change-name}`
- merge 后的规格提交（按[规格提交清单](#合并后的规格提交规格提交清单)暂存）、实现后的代码提交以及归档提交由 AI 自动完成；`git push` 是人类确认点
- `logos/changes/archive/` 提供变更历史，仅供审计，从不用于还原主文档
- CI 可用 [`openlogos impact`](/zh/cli/impact) 把只含归档的提交识别为生命周期记账

## CLI 命令

```bash
openlogos change add-remember-me            # 创建变更提案 + guard
openlogos change-lint                       # 交付检查（须 exit 0）
openlogos merge add-remember-me             # 一次调用原子合并 / 增量修正
openlogos merge add-remember-me --restore-drift  # 把直接改动存为补丁，再按 delta 写回
openlogos slice plan --file slices.json     # 写入 [code] 切片 + TEST_SLICE_MANIFEST.json
openlogos verify                            # Gate 3.6
openlogos archive add-remember-me           # 归档已完成的变更
```

## 相关 Skill

| Skill | 作用 |
|-------|------|
| [`change-writer`](/zh/skills/change-writer) | 填写 `proposal.md` 与 `tasks.md`、编写 delta，报告完成前必须通过 `openlogos change-lint` |
| [`merge-executor`](/zh/skills/merge-executor) | 授权合并前只读复核、失败诊断与 delta 修复、合并后事后点数与提交交接 |
| [`slice-planner`](/zh/skills/slice-planner) | merge 后规划 `[code]` 切片，并通过 `openlogos slice plan` 写入 |
| [`code-implementor`](/zh/skills/code-implementor) | 按已批准切片实现代码，附测试与 OpenLogos reporter |
