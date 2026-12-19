# S11: 查看阶段进度与活跃变更 — 时序图

```mermaid
sequenceDiagram
    participant U as User
    participant C as OpenLogos CLI
    participant P as Proposal Workspace
    participant Y as logos-project.yaml

    U->>C: Step 1: openlogos status
    C->>Y: Step 2: 读取资源目录、模块注册表与默认部署门禁
    C->>C: Step 3: 读取 guard 并定位活跃提案
    C->>C: Step 3a: 检查模块 bootstrap 字段
    alt 存在活跃提案
        C->>P: Step 4: 读取 proposal.md、tasks.md、VERIFY/DEPLOY/SMOKE 标记
        C->>C: Step 5: 解析提案级部署决策、proposal_step 与 deploy section 进度
        C->>C: Step 6: 校验 proposal.md 与 tasks.md 的部署结论是否一致
        C->>C: Step 7: 计算 deployment_progress 与 deployment_document
    else bootstrap=adopted 或 bootstrap=skipped 且无活跃提案
        C->>C: Step 4: Initial 文档基线显示为「已跳过（存量项目接入）」
    else 无活跃提案（normal bootstrap）
        C->>C: Step 4: 按模块阶段计算进度
    end
    C-->>U: Step 8: 输出状态面板、JSON 字段与建议
```

## 步骤说明
1. **用户**执行 `openlogos status`。
2. **CLI** 读取资源目录、模块和模块级部署门禁。
3. **CLI** 读取 guard 判断是否存在活跃提案；同时检查模块 `bootstrap` 字段。
4. **CLI** 在存在活跃提案时读取提案工作区；`bootstrap: adopted` 或历史 `bootstrap: skipped` 且无活跃提案时，Initial 文档基线显示为「已跳过（存量项目接入）」。**initial 模块的 phase 派生（per-module `phase_progress` 与顶层 `phases[]`）自 M1 切片 B1 起由 `cli/src/lib/flow-derive.ts` 基于内置（builtin）initial flow 派生**，取代原硬编码的 `PHASE_KEYS` / `PHASE_SUBPATHS` 数组；**本切片不应用项目 overlay**，输出与旧 `deriveModulePhaseProgress` / 顶层 `phases[]` 逐字节等价（1:1 不改行为）。**launched 模块活跃提案的 `proposal_step` 自 M1 切片 B2 起由 `flow-derive` 的 `detectProposalStepViaFlow` 基于内置 launched flow 派生（取代旧 `detectProposalStep` 调用点，输出逐态等价、1:1 不改行为）。**
5. **CLI** 优先使用提案级部署决策计算提案步骤；判断 `proposal.md` 是否仍为模板状态时，只能检查必需章节是否存在、通用模板字段是否仍未填写，以及 `## 部署影响` section 内结构化字段的字段值，不得因为正文其他章节合法出现 ``是 / 否`` 字面量而将 `proposal_step` 回退为 `writing`。部署影响布尔字段必须以字段值精确等于 `是` 或 `否` 作为有效决策；字段值为 `是 / 否` 时必须视为模板占位符，不得解析为 `true` 或 `false`。
6. **CLI** 校验 `proposal.md` 与 `tasks.md` 是否冲突。
7. **CLI** 生成 `deployment_progress` 与 `deployment_document`，其中任务文档入口必须指向 `tasks.md`。
8. **CLI** 输出状态面板；JSON 模式下输出部署决策字段与部署进度摘要，供 RunLogos 判断按钮。JSON 模式下 `data` 顶层携带 `contract: {"version": "1.0.0"}`，`modules[].active_change` 随步骤携带 `step_meta` 与 `facts`（详见「status 的契约自描述输出（contract / step_meta / facts）」）。

## initial phase 派生（flow-derive）与两套 legacy done 语义

initial 模块的 phase 进度由 `cli/src/lib/flow-derive.ts` 从 **builtin** initial flow 派生：

- **来源**：内置 initial flow 模型（`spec/flow/initial.yaml` 经 loader 加载），**不应用项目 overlay**。
  overlay 驱动 status 留作后续切片，本切片保持 1:1。
- **node-id → phase-key 映射**维护在 code 侧（`flow-derive.ts`），13 个节点 1:1 对应原 `PHASE_KEYS`，
  使 `spec/flow/*.yaml` 保持纯净。
- **`when` 求值**：`bootstrap != adopted` 跳过 prd/product-design/architecture（标
  `skip_reason: bootstrap-adopted`）；`api_enabled = !skip_phases.includes('api')`；
  `db_enabled = !skip_phases.includes('database')`；`scenario_enabled = !skip_phases.includes('scenario')`；
  `deployment_required = module.deployment_required !== false && !skip_phases.includes('deployment')`；
  `smoke_required = deployment_required && module.smoke_required !== false`（**未声明 smoke_required 视为 true**）。
- **fallback-skip 兼容**：对未声明 `skip_phases` 的老项目，派生结果与旧「已完成 phase 之前的空
  phase 自动标 skipped」兜底逻辑一致（`phase.3-3-deployment` / `phase.3-7-deploy` /
  `phase.3-8-smoke` 仍免于兜底跳过），current phase 不漂移。多模块项目的 initial 模块另有报告阶段的锚点限制，见下文「多模块报告阶段」。

引擎只产数据（node done/skipped 状态 + fan-out 覆盖数据 `{ total, covered, missing }`），
**done 判定规则由 status 消费端分别套用，二者不可混淆**：

| 阶段类别 | 顶层 `phases[]` 的 done | per-module `phase_progress` 的 done |
|---|---|---|
| **场景阶段**（`phase.3-1` 场景时序 / `phase.3-4a` 测试用例） | 目录有任意文件即 done（**any-present**） | 当前模块场景**全覆盖**才 done（**all-present**），并产 `scenario_coverage: { total, covered, missing }` |
| **报告阶段**（`phase.3-6` 验收 / `phase.3-7` 部署 / `phase.3-8` 冒烟） | 共用报告文件存在即 done（不变） | 单模块：共用报告文件存在即 done（不变）。多模块项目的 initial 模块：按模块报告判定（module-scoped-phase-reports，功能规格 §2.99.3）——`<m>-acceptance-report.md` / `<m>-smoke-report.md` 的 Summary 表「模块」行为 m 且 Gate 行为 PASS，`<m>-deployment-report.md` 是普通文件且非空；共用报告与其他模块的报告不计入；并受下文前沿门约束 |
| **其余非场景阶段**（其余 8 个 phase） | 扫**整个目录**有任意文件即 done | 多模块时仅按 `{module}-` 前缀过滤后有任意文件即 done；单模块时目录任意文件即 done |

补充约束（场景匹配、全局 skip 交集与并跑断言为 legacy 1:1 保留）：

- **场景文件匹配保留 legacy `includes()` 子串匹配**：对每个场景 `${module}-${scenario}` 作子串
  包含判定（`phase.3-4a` 还需含 `-test-cases` 子串），**不改用 flow-spec §141 的 glob 精确匹配**。
  glob 是未来的有意修正；本切片保留旧子串行为，并由用例锁定预期。子串匹配的潜在误命中风险随之保留
  （如非零填充或跨位数 ID `S1` 会子串命中 `S11` 的文件名；当前两位零填充方案 `S01`/`S11` 一般不触发，
  但旧语义如实保留，用例以"相邻 ID 不串台 + includes 行为不变"两个方向锁定）。
- **多模块全局 skip 交集**：顶层 `phases[]` 仅当所有 initial 模块都显式 skip 某 phase 时才将其标
  skipped（交集语义），与现状一致。
- **并跑断言仅测试期**：在测试套件对同一 fixture 同时跑新引擎与旧 `deriveModulePhaseProgress` /
  顶层 `phases[]` 并断言相等，**不进入生产 CLI 路径**，绝不让运行时断言导致 status 崩溃。旧派生
  `deriveModulePhaseProgress`（`cli/src/commands/status.ts`）对报告阶段同步改为同一判据，等价矩阵新增带
  共用报告、模块报告与 Gate FAIL 报告的多模块用例。

### 多模块报告阶段（module-scoped-phase-reports）

适用于 `logos-project.yaml` 登记了两个及以上模块时的 initial 模块（单模块项目、launched 模块不适用）：

- **单一判定**：报告阶段的完成判据由一个共享函数给出（功能规格 §2.99.3）。验收、冒烟只读模块报告
  Summary 表中「模块 / Module」行（须等于 m）与 `**Gate 3.5**` / `**Gate 3.8**` 行（须为 `**PASS**`）；
  文件缺失或不是普通文件、缺「模块」行或值不是 m、无 Gate 行或为 FAIL 均不算完成，不做全文匹配
  （delta-r1 F1：被共用报告 writer 写到该路径的内容没有本模块的「模块」行，不会被接受）。部署看
  `<m>-deployment-report.md` 是否为普通文件且非空，同名目录与 0 字节文件不算（delta-r1 F2）。
- **报告阶段不作 fallback-skip 锚点**：计算「已完成 phase 之前的空 phase 标 skipped」时，只以非报告阶段
  中最后一个 done 的 phase 为锚点；报告阶段满足判据也不会让前面的空阶段被标 skipped。
- **前沿门**：三个报告阶段按顺序求值，满足判据**且**其前面每个阶段都已 done 或 skipped 才判 done。模块
  还在前期时，别的模块的 verify 为它写下的 Gate PASS 验收报告不会让它跳阶段，current phase 不漂移。
- **overlay 派生同一判据**：`cli/src/lib/flow-overlay-derive.ts` 的 `evalPredicate` 对 `file:` 谓词，在多模块
  项目的 initial 模块上、谓词路径恰为内置三条报告路径（`logos/resources/verify/acceptance-report.md`、
  `deployment-report.md`、`smoke-report.md`）时，改用同一共享判定（含前沿门）；其他 `file:` 谓词仍是
  「指定文件存在」（`spec/flow-spec.md` §9）。overlay 改写了这三个节点的 `done_when` 时按改写后的谓词求值。
- **顶层 `phases[]` 不变**：仍扫共用报告文件，作为项目级视图；模块是否完成只看 per-module `phase_progress`。

```mermaid
sequenceDiagram
    participant U as 用户
    participant CLI as openlogos status
    participant FD as flow-derive
    participant RJ as 报告判定（共享）
    participant FS as logos/resources/verify/
    U->>CLI: Step 1: openlogos status --format json
    CLI->>FD: Step 2: 派生 initial 模块 m 的 phase_progress（多模块项目）
    FD->>FD: Step 3: 求非报告阶段 done / skipped，按非报告阶段锚点计算 fallback-skip
    FD->>RJ: Step 4: 依次判定 phase.3-6 / 3-7 / 3-8
    RJ->>FS: Step 5: 读 m-acceptance-report.md / m-deployment-report.md / m-smoke-report.md
    FS-->>RJ: Step 6: Gate 行 PASS / FAIL / 缺失；部署报告存在与否
    RJ-->>FD: Step 7: 判据结果
    FD->>FD: Step 8: 前沿门——前序阶段全部 done 或 skipped 才判 done
    FD-->>CLI: Step 9: phase_progress 与 current phase
    CLI-->>U: Step 10: 输出模块进度（共用报告不让 m 推进）
```

#### EX-11.21：共用报告存在、模块报告缺失

- **触发条件**：多模块项目，initial 模块 team 前序阶段已完成，只有共用 `acceptance-report.md`（Gate PASS）。
- **期望响应**：team 的 phase.3-6 不是 done，current phase 为 phase.3-6；`next` 提示运行 verify。
- **副作用**：无。

#### EX-11.22：其他模块的部署 / 冒烟报告

- **触发条件**：共用 `deployment-report.md`、`smoke-report.md` 与 `core-deployment-report.md` 存在；team 尚无模块部署报告。
- **期望响应**：team 的 phase.3-7、phase.3-8 不是 done。
- **副作用**：无。

#### EX-11.25：模块报告不属于本模块或不是合格文件

- **触发条件**：`team-smoke-report.md` 的 Gate 3.8 为 PASS，但缺「模块」行或「模块」行为 `core`；或 `team-deployment-report.md` 是同名目录 / 0 字节文件。
- **期望响应**：team 的对应阶段不是 done。
- **副作用**：无。

#### EX-11.23：模块报告 Gate 为 FAIL

- **触发条件**：`team-acceptance-report.md` 存在，Gate 行为 FAIL，失败信息中含 `PASS` 字样。
- **期望响应**：team 停在 phase.3-6。
- **副作用**：无。

#### EX-11.24：模块尚在前期却已有本模块 PASS 报告

- **触发条件**：team 处于 phase.3-1；别的模块触发的 fallback-full verify 写下了 Gate PASS 的 `team-acceptance-report.md`。
- **期望响应**：team 的 phase.3-6 不是 done，phase.3-1～3-5 不被标 skipped，current phase 仍为 phase.3-1。
- **副作用**：无。

追溯：功能规格 §2.99.3、§2.99.4；需求「S11/S13/S14/S19/S21/S42 多模块 initial 模块按模块阶段报告验收补充」；测试 UT-S11-101 起、ST-S11-53 起。

## launched proposal_step 派生来源（flow-derive）

launched 模块在存在活跃提案时，`active_change.proposal_step` 的判定来源自 M1 切片 B2 起改为
`cli/src/lib/flow-derive.ts` 的 `detectProposalStepViaFlow(proposalDir, moduleDefaults)`，
基于**内置（builtin）launched flow**（`spec/flow/launched.yaml`）派生：

- **来源**：内置 launched flow 模型（`spec/flow/launched.yaml` 经 loader 加载），**不应用项目
  overlay**；与 B1 的 initial 路径保持同一 1:1 方法论。
- **节点序列声明化**：propose → merge → implement → deliver → close 的节点顺序与
  `done_when` / `fail_when` 由 `launched.yaml` 提供；`detectProposalStepViaFlow` 据此判定
  `ProposalStep`，与旧 `detectProposalStep` 逐态等价。
- **marker 非对称优先级（引擎规则保留）**：`VERIFY_FAIL` 全局最先；`SMOKE_FAIL` / `SMOKE_PASS`
  仅在 `VERIFY_PASS` 成立、需部署、`DEPLOY_DONE` 存在且 deploy 任务全勾后的 deploy 子块内评估，
  否则仍停 `ready-to-deploy`。
- **提案级部署决策（引擎规则保留）**：deliver 的 `deployment_required` / `smoke_required` 与
  决策冲突阻塞继续由 `resolveProposalDeploymentDecision` 求解（提案级，不回退模块默认）；本节
  下方「deploy-done 对 status 的影响」与 EX-6.x 行为均不变。
- **section 完成语义按 legacy**：`section_complete:<tag>` = `total > 0 && checked === total`，
  present-but-empty 的 `[delta]`/`[code]` 不算完成。

为复用上述判定且不与 `status.ts` 形成运行时循环依赖，proposal-lifecycle 纯函数
（`resolveProposalDeploymentDecision` / `parseTaskSections` / `getDeploySectionSummary` /
`hasSmokeCasesForProposal` / `isProposalTemplateFilled` / `isTasksTemplateFilled` /
`countMergeableDeltaFiles` / `allTasksChecked` / `getDeployTasks` 及 `detectProposalStep` 本身）
下沉到 `cli/src/lib/proposal-lifecycle.ts`，`status.ts` 改为 import 并 re-export（对外接口不变）。
状态计算仍以 `detectProposalStep` 的语义为单一事实源；并跑等价由测试期「ViaFlow == 旧
`detectProposalStep`」断言锁定（见 `core-S09-test-cases`），**不进入生产 CLI 路径**。

## status 的契约自描述输出（contract / step_meta / facts）

本节按提案 contract-self-description（C1/C3/C5）定义 `status --format json` 的契约自描述能力：步骤语义与确定性事实由 CLI 权威输出，消费方（AI driver）的自读/私有解析降级为低版本 fallback。

### contract 版本握手

- status/next 的 `data` 顶层新增 `"contract": {"version": "1.0.0"}`（语义化契约版本，独立于 CLI 版本）。
- SemVer 规则：**major** = 必填字段删除/改义、闭合枚举语义变化（含移除值）、既有字段挂出判据变更；**minor** = 向后兼容扩展（新增可选字段、闭合枚举新增值）；**patch** = 不改形态与语义的澄清。
- 版本-schema 一一映射：`spec/schema/status.schema.json`、`spec/schema/next.schema.json`（内嵌契约版本号，随 npm prepack 打包）；响应 `contract.version` 与打包 schema 版本一致，CI 校验。
- 消费方约定（规范性引用，验收归 runlogos R5）：未知 major / 缺 `contract` 字段 → 保守模式（仅 next 驱动普通推进 + 看门狗，启发式判定降级为仅观察）；契约内任何枚举遇未知值 → 保守分支。
- envelope / contract / schema 的完整定义场景见 `core-S16-machine-json-output`。

### step_meta 与步骤注册表

- `modules[].active_change.step_meta = {"phase", "kind"}`；`phase ∈ pre-implement|implement|post-implement`；`kind ∈ produce|gate|command-required|residency`。
- 唯一铸造点 = `cli/src/lib/step-registry.ts`（收敛 `detectProposalStep` 与 `detectProposalStepViaFlow` 双镜像及 status/next 直接产字面量/覆盖点）；CI lint：字面量赋 proposal_step 不经注册表 → 测试失败。
- 「状态计算以 `detectProposalStep` 的语义为单一事实源」口径不变：注册表收敛的是 `proposal_step` 字面量的铸造点并统一附着 `step_meta`，不改变各步骤的判定语义。
- **不新增 proposal_step 枚举值**；`step_meta` 不构成第二枚举——phase/kind 为小闭合枚举，消费方遇未知值必须按保守分支处理。
- 全量注册表：

| proposal_step | phase | kind |
|---|---|---|
| writing | pre-implement | produce |
| ready-to-delta | pre-implement | gate |
| delta-writing | pre-implement | produce |
| ready-to-merge | pre-implement | gate |
| merge-generated | pre-implement | command-required |
| spec-complete-required | pre-implement | command-required |
| test-id-required | pre-implement | residency |
| ready-to-implement | pre-implement | residency |
| coding | implement | produce |
| ready-to-verify | implement | command-required |
| verify-failed | implement | residency |
| verify-passed | post-implement | residency |
| ready-to-deploy | post-implement | gate |
| deploy-done | post-implement | residency |
| ready-to-smoke | post-implement | command-required |
| smoke-passed | post-implement | residency |
| smoke-failed | post-implement | residency |
| implementing（旧兼容） | implement | produce |
| in-progress（旧兼容） | implement | produce |

### facts 权威事实块

- `modules[].active_change.facts = {"spec_complete", "slices_planned", "slices_approved", "code_required", "has_delta_tasks", "verify_pass"}`（全布尔，仅活跃提案时输出）。
- CLI 权威计算：spec_complete = SPEC_MERGED/MERGED 在场；slices_planned = tasks.md `[code]` 含真实脱占位条目；slices_approved = SLICES_APPROVED marker 在场；code_required / has_delta_tasks 沿现行判定；verify_pass = VERIFY_PASS marker。单一事实源在 CLI，driver 的自读/私有解析降级为低版本 fallback。
- `loop_state` 激活判据与 facts 同源（同一份计算，不允许两处实现），driver 可直接从 facts 读出「implement 是否已进入」；`loop_state` 挂出时机的定义见 `core-S27-loop-iterate`（本提案 C2）。

### active_change 扩展口径与主动破例声明

- `active_change` 新增 `step_meta` / `facts` 走 `spec/cli-json-output.md`「有活跃提案 golden 同步更新」既有可控扩展口径：仅有活跃提案的 golden 重拍，无活跃提案项目零漂移；不属硬红线，但按规范要求显式声明。
- **主动破例**：破「data 顶层逐字节不变（golden 零漂移）」——`data` 顶层新增 `contract` → 全部 9 个 golden 基线快照重拍（本提案唯一的全量 golden 重拍点，随大版本发布；见 `core-S16-machine-json-output`）。
- 验收边界：openlogos 本提案只验**生产者契约**（注册表/step_meta/schema 三方同步、facts 字段来源正确、contract 版本字段在场）；消费方保守模式 / 零误杀验收归 runlogos R5 提案。

### EX-8.1: 无活跃提案时 step_meta / facts 零漂移
- **触发条件**：模块无活跃提案（`active_change` 不出现 / 为 null）。
- **期望响应**：`step_meta` 与 `facts` 随整个 `active_change` 对象不出现（零漂移边界，与 `code_required` 同口径）；`data` 顶层 `contract` 仍然输出（contract 是 envelope 级契约，不依赖活跃提案存在）。
- **副作用**：无。

## 异常用例
### EX-2.1: 模块过滤不存在
- **触发条件**：用户传入不存在的 `--module`。
- **期望响应**：输出模块不存在错误。

### EX-3.2: bootstrap=adopted 或历史 skipped 时 Initial 文档基线显示为已跳过
- **触发条件**：模块 `bootstrap: adopted` 或历史 `bootstrap: skipped`，Initial 文档目录为空。
- **期望响应**：Initial 文档基线显示为「文档基线已跳过（存量项目接入）」，不显示为未完成或错误；整体状态不受缺失影响。
- **副作用**：无。

### EX-3.3: adopted 模块 status JSON 恒输出 baseline_seed_state（baseline-seed-legacy-default-unify）

- **触发条件**：`bootstrap: adopted` 模块执行 `openlogos status --format json`，且 seed journal 恢复门已确认无未终结 journal或已成功恢复；explicit 显式值与 legacy 缺省均适用。
- **期望响应**：`modules[].baseline_seed_state` 恒为合法枚举 `required｜partial｜seeded`：explicit 优先；yaml 缺省时经共享 `effectiveBaselineSeedState` 派生（有 committed candidate 且仅有安全 open run/未提交 staging→`partial`，有 candidate 且无 open run→`seeded`，无 candidate→`required`）。安全 staging 不进入 resources/index/coverage，`status`、`next`、`baseline-seed status` 对同一一致视图的有效状态逐字节一致。legacy 派生态 suggestion 可提示运行 `openlogos sync` 迁移元数据。
- **副作用**：无状态修改；不新增 `baseline_seed_state_source`。本成功契约不覆盖无法恢复的 `prepared|committing` journal；该情形必须走下方事务硬门，不得用派生枚举兜底成成功 envelope。

### EX-5.1: proposal 正文引用部署模板占位符
- **触发条件**：`proposal.md` 的 `## 部署影响` 字段已明确填写，但变更原因、变更概述或其他正文段落中引用 ``是 / 否`` 等模板占位符字面量。
- **期望响应**：CLI 不应将该提案视为未填写模板；当 `[delta]` 任务已全部完成且存在可合并 delta 文件时，`proposal_step` 应返回 `ready-to-merge`。
- **副作用**：无。

### EX-5.2: 部署影响字段值仍为模板占位符
- **触发条件**：`proposal.md` 的 `## 部署影响` section 中，`是否需要部署`、`是否涉及数据迁移`、`是否需要回滚预案` 或 `是否需要 smoke` 的字段值仍为 `是 / 否`。
- **期望响应**：CLI 应继续将 `proposal_step` 返回为 `writing`，提示用户完善 proposal。
- **副作用**：无。

### EX-5.3: 空提案模板部署占位符
- **触发条件**：新建提案尚未填写，`proposal.md` 的 `## 部署影响` section 仍包含 `是否需要部署：是 / 否` 和 `是否需要 smoke：是 / 否`。
- **期望响应**：CLI 应返回 `proposal_step=writing`，且不得设置 `deployment_decision_conflict=true`；不得因为模板占位符被解析为“需要部署”而提示 `[deploy]` section 缺失。
- **副作用**：无。

### EX-6.1: 提案级部署决策缺失
- **触发条件**：历史提案没有结构化 `## 部署影响`。
- **期望响应**：CLI 回退到 `[deploy]` section 和模块默认门禁，并在 JSON 中标注 `deployment_decision_source` 为兼容来源。

### EX-6.2: 部署决策冲突
- **触发条件**：`proposal.md` 声明无需部署但 `tasks.md` 存在 `[deploy]` section，或声明需要部署但缺少 `[deploy]` section。
- **期望响应**：CLI 输出冲突警告，JSON 中设置 `deployment_decision_conflict=true`，并阻止 deploy、smoke 或 archive 成为主动作。

### EX-6.3: 部署进度不可用
- **触发条件**：活跃提案需要部署，但 `tasks.md` 缺失或无法读取。
- **期望响应**：JSON 中 `deployment_progress.status` 返回 `unavailable`，并保留 `deployment_document.path` 以便诊断。

## deploy-done 对 status 的影响

`openlogos status` 在活跃提案中展示部署状态时必须遵守：

- `ready-to-deploy`：显示 `[deploy]` 进度，提示部署完成后执行 `openlogos deploy-done`。
- `deploy-done`：表示 `DEPLOY_DONE` 存在且 `[deploy]` 任务全勾，但提案无需 smoke。
- `ready-to-smoke`：表示 `DEPLOY_DONE` 存在且 `[deploy]` 任务全勾，且提案需要 smoke。
- `smoke-passed` / `smoke-failed`：只能由 `openlogos smoke` 写入的 marker 推进。

状态计算仍以 `detectProposalStep()` 为单一事实源。`deploy-done` 命令只是写入状态事实，不在 status 中临时推断部署完成。

JSON 输出中 `deployment_progress.status=done` 不等价于部署完成；只有同时存在 `DEPLOY_DONE` 才能离开 `ready-to-deploy`。

### state_inconsistency 只读对账投影

上述派生在 `DEPLOY_DONE` 缺失时永远停在 `ready-to-deploy`，下游强证据（`SMOKE_PASS` 等）永不被评估。20260907 事故中，这让「部署与 smoke 都已完成、只是漏跑 `openlogos deploy-done`」的矛盾状态**沉默停滞**：宿主面板长期显示「请执行部署任务」，无任何对账线索。本节新增只读投影，让矛盾**可见**——但不改派生、不自动修复。

**触发条件（全部成立）**：活跃提案存在、`proposal_step` 派生为 `ready-to-deploy`（`DEPLOY_DONE` 缺失）、且至少一项矛盾下游证据在场：

| 证据枚举值 | 含义 |
|---|---|
| `smoke_pass_marker_present` | `SMOKE_PASS` 在场——smoke 已过却无部署完成事实 |
| `smoke_fail_marker_present` | `SMOKE_FAIL` 在场——smoke 已跑过却无部署完成事实 |
| `deploy_tasks_all_checked` | `tasks.md` 的 `[deploy]` section 已全勾却无 marker |

**挂载位置与形态**：`modules[].active_change.state_inconsistency`（legacy 单模块输出可回退顶层 `state_inconsistency`）：

```jsonc
{
  "kind": "deploy_done_missing_with_downstream_evidence",
  "evidence": ["smoke_pass_marker_present", "deploy_tasks_all_checked"],
  "remediation": "openlogos deploy-done"
}
```

`evidence` 按固定顺序（`smoke_pass_marker_present` → `smoke_fail_marker_present` → `deploy_tasks_all_checked`）去重输出，保证同一磁盘事实下输出稳定可 golden。字段契约见 `spec/cli-json-output.md`。

**只读不变量（强制）**：

1. **不落盘、不缓存**——每次 `status` 调用即时派生，无新鲜度问题、无 shadow source、无 cutover。
2. **不改 `proposal_step` 派生**——`detectProposalStep()` 仍是单一事实源，投影是旁挂说明而非状态跃迁；`ready-to-deploy` 仍是 `ready-to-deploy`。
3. **不写任何 marker**——尤其不写 `DEPLOY_DONE`；status 是纯只读命令，本投影不破坏该性质。
4. **零漂移**——一致状态下字段**不出现**（不是输出 `null`），既有 status golden 逐字不受影响。
5. **`watch` 自动继承**——`watch` 复用 `collectStatusData`，无需单独实现；其只读性质同样保持。
6. **与既有诊断对象并列**——与 `plan_state`、`automation_diagnostic`、`merge_transaction` 等只读投影同构挂载，互不覆盖。

### EX-11.5: 孤儿 SMOKE_PASS 的 status 对账投影
- **触发条件**：`SMOKE_PASS` 在场、`DEPLOY_DONE` 缺失。
- **期望响应**：`status --format json` 的 `modules[].active_change.state_inconsistency` 在场且三字段齐备；`proposal_step` 仍为 `ready-to-deploy`；人类可读输出同步呈现对账提示。
- **副作用**：零——无写盘、无 marker 变化。

### EX-11.6: 一致状态零漂移
- **触发条件**：`DEPLOY_DONE` 已在场；或 `DEPLOY_DONE` 缺失但无任何矛盾下游证据。
- **期望响应**：输出**不含** `state_inconsistency` 字段，其余字段与修复前逐字一致。
- **副作用**：零。

## plan gate 诊断状态与 tasks 执行进度分层

`openlogos status --format json` 在 launched 活跃提案下应提供面向 driver/UI 的 plan gate 诊断对象，用于消除 `ready-to-delta` 与任务执行进度之间的歧义。该对象可以挂载在 `modules[].active_change.plan_state`，legacy 单模块输出可回退到顶层 `plan_state`。

建议结构：

```json
{
  "plan_ready": true,
  "plan_gate_pending": true,
  "plan_approved": false,
  "tasks_template_filled": true,
  "tasks_execution_done": 0,
  "tasks_execution_total": 8,
  "tasks_execution_scope": "delta",
  "diagnostic": "proposal/tasks 已完成，等待 plan-exit 批准；checkbox 表示 delta 执行进度"
}
```

字段语义：

| 字段 | 类型 | 说明 |
|---|---|---|
| `plan_ready` | boolean | `proposal.md` 与 `tasks.md` 已脱模板，且 proposal/tasks 一致性检查未阻断 plan |
| `plan_gate_pending` | boolean | `proposal_step=ready-to-delta` 且 `PLAN_APPROVED` 不存在，当前停在 plan 出口门 |
| `plan_approved` | boolean | `PLAN_APPROVED` 存在，或已通过实际 delta 产出离开 plan gate |
| `tasks_template_filled` | boolean | `tasks.md` 已被结构化填写，不是 CLI 初始模板 |
| `tasks_execution_done` | number | 当前可执行 section 的已勾 checkbox 数 |
| `tasks_execution_total` | number | 当前可执行 section 的 checkbox 总数 |
| `tasks_execution_scope` | string | 当前统计口径，优先为 `"delta"`；无 `[delta]` 且有 `[deploy]` 时为 `"deploy"`；不可用时为 `"none"` |
| `diagnostic` | string | 可直接展示给 RunLogos / AI driver 的短诊断 |

派生规则：

- `proposal_step=writing` 时，`plan_ready=false`，`plan_gate_pending=false`；若 `tasks_template_filled=false`，可提示继续填写 tasks。
- `proposal_step=ready-to-delta` 时，若 proposal/tasks 已脱模板，必须输出 `plan_ready=true`、`plan_gate_pending=true`、`plan_approved=false`；`tasks_execution_done` 可以为 0，但不得影响 `plan_ready`。
- `PLAN_APPROVED` 存在或 `proposal_step=delta-writing` 时，`plan_gate_pending=false`、`plan_approved=true`。
- `deployment_decision_conflict=true` 时，`plan_ready=false`，诊断应优先说明 proposal/tasks 冲突。
- 文本输出可继续简洁展示，但 JSON 契约必须足以让 UI/driver 区分“待批准”“待执行”和“未规划”。

SessionStart hook 与 RunLogos 面板应优先消费结构化字段，不得通过中文 `suggestion` 或 checkbox 比例反推 plan 是否失败。

## SessionStart 消费 status 结构化状态

S11 的 `openlogos status --format json` 是 AI 宿主 SessionStart 阶段化范围注入的主要事实源。SessionStart hook 应读取以下字段：

- `data.lifecycle`：判断是否进入 launched / active 变更管理。
- `data.active_change`：定位当前活跃提案 slug。
- `data.proposal_step`：判断当前提案阶段。
- `data.modules[].active_change.slug` 与 `data.modules[].active_change.proposal_step`：多模块或顶层字段缺失时的模块级回退。
- `data.suggestion`：作为下一步人类可读提示的补充，不作为唯一状态源。

读取顺序：

1. 优先使用 `status --format json` 顶层字段。
2. 顶层字段缺失时，从 `modules[]` 中寻找 active_change 对象。
3. 结构化状态不可用时，才读取 `logos/.openlogos-guard` 的 `activeChange`。
4. guard 回退只用于识别活跃提案，不得推断当前 `proposal_step`；文案必须提示运行 `openlogos status` / `openlogos next` 确认阶段。

输出约束：

- `proposal_step=delta-writing` 时，SessionStart 文案必须与 `status` / `next` 的建议一致：写入 `deltas/**` 并更新 `tasks.md`。
- `proposal_step=ready-to-delta` 时，文案必须表达“方案待批准”，而不是要求继续填写 `proposal.md`。
- `proposal_step=ready-to-merge` 时，文案必须表达 merge 是人类确认点。
- 无 guard 时，仍维持 launched 项目修改源码前必须创建提案的阻断提示。

该能力不新增 `status` JSON 字段，只消费现有契约。

## automation_diagnostic 在 status 中的前沿边界

`openlogos status --format json` 负责展示当前活跃提案的真实前沿。对于 launched 活跃提案，status 不得把历史 verify 失败诊断挂载成会改变下一步动作的 repair/code 建议，除非当前提案已经进入实现/验证闭环。

### 状态派生要求

- `ready-to-delta`：展示 plan gate / `plan_state`，不得输出 `suggested_next_node:"code"` 的 `automation_diagnostic`。
- `delta-writing`：展示 delta 执行进度，允许宿主继续写 delta，不得被全量失败诊断改写为 repair。
- `ready-to-merge`：展示 merge 是确认点 / 可跳 spec gate，不得被 stale diagnostic 改写为 verify repair。
- `merge-generated`：展示 merge 已完成后的下一阶段，不消费历史 verify 失败。
- `ready-to-implement` 且 `[code]` 未规划：展示 `plan-slices` 前沿，不输出可驱动 repair/code 的诊断。
- `coding`、`ready-to-verify`、`verify-failed`：可输出实现/验证相关 `automation_diagnostic`，用于 driver 派发 repair/code。

### 消费方约束

SessionStart、RunLogos 面板和其它 status 消费方必须以结构化 `proposal_step` / `next_node` / gate 字段为准，不得仅因存在历史 `automation_diagnostic.reason=="global-verify-failed"` 就扩大当前写入范围或跳过当前 flow 前沿。

## status 的 seed journal 前置恢复门（baseline-on-touch）

### 时序优先级

本节是 S11 Step 2“读取资源目录、模块注册表与默认部署门禁”及所有后续读取的硬前置条件，优先于正常状态面板/JSON 成功契约：

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as OpenLogos CLI
    participant J as SeedJournalRecovery
    participant R as resources/index/coverage

    U->>C: openlogos status [--format json]
    C->>J: 在模块锁内检查并恢复未终结 journal
    alt 无未终结 journal或可安全恢复
        J-->>C: 全旧或全新一致视图
        C->>R: 执行原 S11 Step 2 及后续读取
        C-->>U: 正常 status 输出
    else 无法安全前滚或回滚
        J-->>C: baseline_commit_in_progress
        C-->>U: 非零硬操作错误
        Note over C,R: 不读取 resources/index/coverage，不派生正常状态面板
    end
```

### 步骤约束

1. CLI 只读取定位模块锁/journal 所需的最小元数据，不得先扫描标准 resources、resource_index 或 coverage。
2. `prepared|committing` 等未终结 journal 必须在锁内前滚到全新集合或回滚到全旧集合；恢复成功后才进入原 S11 Step 2。
3. 无法恢复时返回 `baseline_commit_in_progress` 操作错误；JSON 使用统一 error envelope，可携 module/run/journal 与修复提示，但不得伪装成 `success:true`，也不得输出从半新集合派生的 `modules[].phase_progress`、coverage、active_change 或建议。
4. 仅 open run/未提交 staging 且无未终结 commit journal 属安全 partial：排除 staging 后继续正常 status，兼容 `baseline_seed_state: partial`。
5. **读锁获取有界重试（fix-baseline-readlock-reader-contention）**：进入本门取模块锁时，锁被占不再立即失败，而是按架构 §四.B 有界指数退避重试（默认总预算 2000ms、25ms 起步、单次封顶 400ms）；预算内取到锁 → 走上述 1～4 不变；预算耗尽仍被占用 → 按第 3 条返回 `baseline_commit_in_progress`。status 单次执行的每个读锁区间独立适用同一语义。

### 不变量

- `baseline_commit_in_progress` 不是 seed 证据降级提示，而是标准资源一致性硬门。
- status、next、index、sync、coverage 与 S39 EvidenceScanner 复用同一恢复入口和锁顺序；不得由各消费者复制不同的降级分支。
- 失败路径读取哨兵必须证明 resources/index/coverage 调用数为 0；恢复重试成功后输出只能对应全旧或全新集合。

### 主时序

```mermaid
sequenceDiagram
    participant U as 用户或宿主
    participant S as status 命令
    participant E as PlanPackageEvaluator
    participant J as JSON Schema

    U->>S: Step 1: 执行 openlogos status --format json
    S->>E: Step 2: 求值活跃提案
    E-->>S: Step 3: 返回 plan package 与 issues
    S->>J: Step 4: 组装并校验 status data
    J-->>S: Step 5: 返回合法结构
    S-->>U: Step 6: 输出同源 plan_state
```

### 步骤说明

1. **用户或宿主**请求状态快照。
2. **status**调用共享 evaluator，不复制 proposal/tasks 判据。
3. **evaluator**返回 proposal/tasks 三态、ready 与稳定问题。
4. **status**只做字段投影与模块挂载。
5. **JSON Schema**验证新增字段且保持旧字段兼容。
6. **status**输出与 change-lint/next/flow 同源的 plan_state。

### 异常与边界

#### EX-3.1：evaluation 非法
- **触发条件**：文件不可读或共享 evaluator 抛出操作错误。
- **期望响应**：status 输出 error envelope，不把错误吞成 `plan_ready=false` 成功态。
- **副作用**：无写入。

#### EX-6.1：历史提案已越过 plan
- **触发条件**：存在批准/合并/验收 marker 但旧模板不符合新规则。
- **期望响应**：保持真实前沿，可选 warning 不改变 plan_state。
- **副作用**：不回退、不改文件。

### 追溯

- 需求：四方一致、历史兼容与只读要求。
- 测试：UT-S11-58～UT-S11-62、ST-S11-36～ST-S11-37。

## S11 完整消费者投影与真只读保证


### 主路径

```mermaid
sequenceDiagram
    participant U as 用户/RunLogos
    participant S as status
    participant T as MergeTransactionService
    participant P as ArtifactProjector
    U->>S: status --format json
    S->>T: 读取持久化事务与 receipt
    T->>P: completed 时校验 receipt/marker 字节
    P-->>T: artifact_hashes
    T-->>S: slot descriptors 或 completed receipt
    S-->>U: 公共投影
```

### 投影规则

- collecting/ready/sealed：content_slots.items 公开 descriptor，不公开内容；receipt=null、artifact_hashes=[]。
- completed：receipt 含 payload closure/commit_paths；外层 artifact_hashes 覆盖 receipt/marker。
- failed/aborted：classification=aborted、actions=[]、receipt=null、aborted_at 稳定。
- recovery_required：只公开 recover，不伪装 aborted/completed。
- status 前后 transaction、staging、journal、marker、时间戳和项目树字节不变；外层 hash 只读重算必须等于首次 completed 投影。

## S11 Reopen 与残留私有字节的只读状态投影


### 场景目标

保证 reopen 的提交点是持久化 transaction snapshot；status 不从 merge-content、merge-staging、文件mtime或宿主 ledger 推导 slot状态。

### 主时序

```mermaid
sequenceDiagram
    participant R as MergeReopenWriter
    participant T as MERGE_TRANSACTION.json
    participant F as Private Slot Files
    participant S as openlogos status

    R->>T: atomic replace collecting snapshot
    R->>F: best-effort cleanup rejected bytes
    Note over F: cleanup may be delayed or response lost
    S->>T: read + semantic validate
    T-->>S: collecting, submitted=N-1, missing=[rejected]
    S-->>S: do not scan F for authority
```

### 投影不变量

- `submitted` 精确等于 Agent items 中 `submitted_sha256 != null` 的数量。
- `missing_slot_ids` 精确等于 required items 中 hash 为 null 的稳定排序 ID。
- collecting/ready 时外层 `seal_sha256=null`；receipt=null、artifact_hashes=[]。
- reopen 后所有 target sealed hash 已清除，避免旧 snapshot 与新 submitted集合混用。
- classification可为本次 `slot_identity_mismatch`，actions仍严格由phase派生。

### 崩溃窗口

| 故障点 | status 权威结果 |
|---|---|
| transaction atomic rename前 | 完整 sealed；下一次 apply重跑preflight |
| rename后、私有清理前 | collecting；残留rejected字节不算submitted |
| 私有清理部分失败 | collecting；未受影响slot与missing集合不变 |
| apply journal存在 | applying/recovery投影；禁止collecting |

### 追溯

UT-S11-74、ST-S11-43以真实磁盘fixture覆盖上述窗口，并继续满足UT-S11-63的collecting projection合同及真只读树hash断言。

## S11 YAML 降级在人类可读通道的告警出口

### 场景目标

`logos-project.yaml` 解析失败后 CLI 走恢复分支，恢复器只抢救 `modules` / `scenarios` / `deployment_gates`，`resource_index` 等字段被丢弃。此前该降级只在机器通道有字段表达，人类可读的 `status` / `next` 输出与健康项目无法区分——最坏的失败模式是「能跑但数据已丢」。本节为降级状态补齐人类可读通道的告警出口，并明确处置权归属。

### 参与者与前置条件

| 别名 | 组件 | 说明 |
|------|------|------|
| U | User | 执行 `status` / `next` |
| C | OpenLogos CLI | 状态与建议派生 |
| RD | 项目 YAML 读取器 | 解析、失败时恢复并产出诊断 |
| DOC | `logos-project.yaml` | 正式文档，可能处于降级态 |

前置：`logos.config.json` 存在。`DOC` 处于三态之一——可解析、可恢复（`recovered`）、不可恢复（`error`）。

### 主时序

```mermaid
sequenceDiagram
    participant U as User
    participant C as OpenLogos CLI
    participant RD as 项目 YAML 读取器
    participant DOC as logos-project.yaml

    U->>C: Step 1: openlogos status / next
    C->>RD: Step 2: 读取项目 YAML
    RD->>DOC: Step 3: 读取字节并解析
    alt 解析成功
        RD-->>C: Step 4a: 数据 + 无诊断
        C-->>U: Step 5a: 常规输出（逐字节不变）
    else 解析失败
        RD->>RD: Step 4b: 恢复 modules/scenarios/deployment_gates
        RD-->>C: Step 5b: 恢复数据 + 诊断（解析状态 + 未恢复字段）
        C-->>U: Step 6b: 常规输出 + 可见告警（状态、未恢复字段、重建入口）
    end
    Note over C,DOC: 全程只读，DOC 字节不变
```

### 步骤说明

1. **用户**执行 `openlogos status` 或 `openlogos next`。
2. **读取器**解析 `logos-project.yaml`；成功则返回数据且不带诊断。
3. 解析失败时**读取器**进入恢复分支，抢救可恢复字段并产出诊断：解析状态（`recovered` / `error`）与未被恢复的字段清单。
4. **CLI** 在人类可读输出中打印可见告警，内容至少包含解析状态、未被恢复的字段名（至少含 `resource_index`）与重建入口 `openlogos index`。
5. 机器通道的诊断字段语义与结构不变；两通道对同一状态的判断必须一致。

### 投影规则

- **健康项目零新增输出**：解析成功时 `status` / `next` 输出逐字节不变，golden 零漂移。
- **两条命令同源**：`status` 与 `next` 消费同一诊断，不得只有其一可见。
- **恢复不等于修复**：告警说明索引已丢失、需人工处置，但 CLI 不代用户改写文件。
- **只读**：降级态下执行只读命令后 `logos-project.yaml` 字节不变。

### 异常与边界

| 编号 | 触发条件 | 处理 |
|---|---|---|
| EX-S11-YD-1 | `recovered`——modules 可恢复但 `resource_index` 丢失 | 常规输出照常渲染，附可见告警并点名 `resource_index` |
| EX-S11-YD-2 | `error`——无任何字段可恢复 | 输出明确的降级告警，不得呈现为「看起来正常」 |
| EX-S11-YD-3 | 用户要求 CLI 自动修复 | 不提供自动改写；指向 `openlogos index` 重建入口，由人决定 |

### 追溯

- 需求：AC-YAMLW-04～05。
- 功能规格：§2.47.3。
- 架构：§三十八.3。
- 测试：UT-S11-75～UT-S11-77、ST-S11-44；安装态 SMOKE-core-169。

## S11 并发只读读取门有界重试（fix-baseline-readlock-reader-contention）

### 时序分支

本节补充「读取门」在锁被占时的重试分支，是「status 的 seed journal 前置恢复门」的获取时序细化：

```mermaid
sequenceDiagram
    actor U as 用户或宿主
    participant C as status/next 等读取入口
    participant L as 模块级事务锁（排他）
    participant J as SeedJournalRecovery

    U->>C: 并发执行只读命令
    C->>L: acquireLock（有界重试）
    alt 锁空闲或预算内他者释放
        L-->>C: 取到锁
        C->>J: 既有恢复门四步（不变）
        J-->>C: 全旧或全新一致视图
        C-->>U: 正常输出（与串行执行一致）
    else writer 真持锁且超预算（默认 2000ms）
        L-->>C: 预算耗尽
        C-->>U: baseline_commit_in_progress（合同不变）
    end
```

### 异常与边界

#### EX-RL-1：并发只读互撞
- **触发条件**：无 writer、无未终结 journal，N 个只读命令并发进入读取门（含同一 status 进程内的多个读锁区间与他进程碰撞）。
- **期望响应**：读者靠排他锁串行化 + 有界重试全部成功；各输出与串行执行逐字段一致；不出现 `baseline_commit_in_progress`。
- **副作用**：无写入；锁文件在各读临界区结束后不残留。

#### EX-RL-2：writer 真持锁超预算
- **触发条件**：seed commit 全程持锁且超过读者重试预算。
- **期望响应**：读者如实返回 `baseline_commit_in_progress`，error envelope 与既有合同逐字一致；不读半新集合。
- **副作用**：无写入；不干扰 writer 的提交或死锁回收。

### 不变量

- 重试只改变「锁获取」时序；恢复门四步、不可恢复硬门、安全 partial 分流全部零回退。
- status、next、index、sync、coverage 与 S39 EvidenceScanner 复用同一 `acquireLock` 重试入口，不得各自复制重试分支。

### 追溯

- 需求：AC-READLOCK-01～06；功能规格：§2.54；架构：§四.B。
- 测试：UT-S11-78～UT-S11-79、ST-S11-45；安装态：SMOKE-core-177。

## S11 per-scenario 覆盖判定的权威口径与 SessionStart 同口径约束

> 来源变更：fix-merge-prototype-commit-and-phase-module-prefix（决策 D1）；fix-phase-banner-api-false-missing（决策 C01，proposal-r1 F1：API 阶段不再做逐场景判定，改按 initial 模块的 API 进度判定）。

### 场景目标

修好 SessionStart phase 探测的 missing 误报，并把「某场景是否已有对应文件」这一判定的**权威口径**
写死在规格里。误报由**两个叠加缺陷**造成，缺一不可修：

1. **扩展名模式被提前展开**：`plugin/bin/openlogos-phase` 的 `check_scenarios_complete()` 以
   `for pat in $ext_pattern` 分词，**未加引用的展开同时触发文件名展开**。脚本在项目根执行，根目录
   通常有 `README.md` / `AGENTS.md` / `CLAUDE.md`，故 `*.md` 在进入循环前就变成了这些**根目录文件名**，
   实际拼出的是 `find <目标目录> -maxdepth 1 -name S03-README.md -o -name S03-AGENTS.md …`，
   与场景文件毫无关系。API 调用点的 `*.yaml *.yml` 同理。
2. **拼出的 glob 漏模块前缀**：即便模式以字面量到达 `find`，`${sid}-${pat}` 也只是 `S03-*.md`，
   而 `spec/module-naming-convention.md` 规定场景实现与测试用例文件名为 `<module>-SXX-*`
   （实际叫 `core-S03-….md`），仍然零命中。

对照 `cli/src/commands/status.ts:394-402` 与 `cli/src/lib/flow-derive.ts:229-234`：CLI 侧判据为
`pattern = ${mod.id}-${s.id}` 的 `includes()` 子串匹配，**带模块前缀、是对的**，故
`openlogos status --format json` 报无缺失，而 SessionStart 每次启动都报 `missing …`——同一事实、
两个相反结论。

### 用户价值

SessionStart 注入的 phase 文本是 agent 每次会话的**第一份事实**。误报 missing 会把 agent 直接推向
「去补早已存在的文件」，是 agent 驱动流程中最前置的误导源，且每次会话重复发生。

### 权威口径（authoritative）

**per-scenario 覆盖判定以 `cli/src/commands/status.ts` 的实现为权威口径**：对每个场景，
判据键为 `<module>-<scenarioId>`（如 `core-S03`），按本文「initial phase 派生（flow-derive）与两套
legacy done 语义」一节既定的 legacy `includes()` 子串语义在目标目录内匹配；`phase.3-4a`
（测试用例）另需含 `-test-cases` 子串。该口径产出的 `scenario_coverage: { total, covered, missing }`
是 missing 集合的**唯一事实源**。

**权威口径的适用面**：CLI 侧 per-scenario 覆盖判定只覆盖 `SCENARIO_PHASES = { phase.3-1, phase.3-4a }`
（场景时序、测试用例）——**API 阶段在 CLI 侧没有 per-scenario 覆盖判定**。CLI 对 API 阶段的权威判定是
**模块级**的：initial 模块的 `phase_progress["phase.3-2-api"]`（`flow-derive.ts`：多模块时只统计文件名以
`{module}-` 开头的文件，单模块时目录非空即完成；`skip_phases` 含 `api` 的模块为 `skipped`）。API 文件按
业务领域分组命名（`skills/api-designer/SKILL.md`：每组一个 YAML，如 `auth.yaml`），天然不带场景编号，
「每个场景一个 API 文件」不是方法论要求。

### 同口径约束（SessionStart 探测）

`plugin/bin/openlogos-phase` 的 `check_scenarios_complete()` 必须满足：

- **约束 1（模式字面量到达 `find`）**：扩展名模式**必须以字面量传入 `find` 的 `-name`**，
  分词过程**不得**对其做文件名展开。实现上须在分词循环前后关闭 / 恢复 pathname expansion
  （`set -f` … `set +f` 或等价手段），使 `find` 实际收到的参数恒为 `*.md` / `*.yaml` / `*.yml`
  形态，**与脚本当前工作目录下有哪些文件无关**。这是本次修复的**必要条件**：不做此项，
  再正确的前缀 glob 也不会被执行到。
- **约束 2（命中带模块前缀的规范命名）**：必须命中 `<module>-SXX-*`
  （`spec/module-naming-convention.md`）。仅匹配 `${sid}-${pat}`（无前缀形态）即违反本约束。
  实现取两形态之并：`-name "${sid}-${pat}" -o -name "*-${sid}-${pat}"`。
- **约束 3（向后兼容无前缀历史命名）**：既有的 `${sid}-${pat}` 形态必须继续命中，
  不得因收紧而把历史项目判成 missing。
- **约束 4（不漏报）**：放宽匹配不得把「真缺失」判成已覆盖——某场景在目标目录下确无任何对应
  文件时，仍必须如实出现在 missing 集合中。
- **约束 5（覆盖两个调用点）**：`check_scenarios_complete()` 只服务场景时序（`*.md`）与测试用例（`*.md`）
  两处判定，修正在函数内一处完成、两处同时生效。**API 阶段不调用 `check_scenarios_complete()`**，
  不输出逐场景 `missing`（fix-phase-banner-api-false-missing，决策 C01）。
- **约束 5a（API 阶段按模块进度判定）**：API 阶段按以下顺序判定（status 路径优先；`SKIP_API` 与「向后看兜底」只在降级路径生效）：
  1. **status 路径**：SessionStart 在探测前已可选执行一次 `openlogos status --format json`（本文「SessionStart
     消费 status 结构化状态」，结果存于 `STATUS_JSON`）。该结果可解析、含 `data.modules[]`，且每个 initial 模块都带
     `phase_progress` 对象时，取全部 initial 模块的 `phase_progress["phase.3-2-api"]`：存在 `done=false` 且
     `skipped=false` 的模块 → 报 `Phase 3 Step 2: API & Database Design (modules: <id …>)`（按模块 id 升序、空格分隔）；
     全部 `done` 或 `skipped`，或项目没有 initial 模块 → 继续向下判定。status 路径的结论覆盖 `SKIP_API` 与
     「向后看兜底」对 API 阶段的判断（两者是 shell 侧的项目级近似，status 给出的是模块级权威结论）。注意 CLI 的
     `phase_progress` 已含其自身的兼容兜底：某模块的后续阶段已完成时，之前未完成的 `phase.3-2-api` 会被标为
     `skipped=true`（`module-phase-report.ts` 的 `applyFallbackSkipAndFrontier`），横幅随之继续——与 CLI 结论一致。
  2. **降级路径**：`STATUS_JSON` 为空（CLI 不可用或执行失败）、不可解析、缺 `data.modules[]`，或任一 initial 模块缺
     `phase_progress` 时，沿用既有项目级判定：`SKIP_API`（含「向后看兜底」）命中则跳过；`logos/resources/api/` 为空 → 报
     `Phase 3 Step 2: API & Database Design`；非空 → 继续向下判定。
  3. 两条路径都**不**输出 `(incomplete: missing …)`。
- **约束 6（不新增 CLI 依赖）**：`openlogos-phase` 的 per-scenario 覆盖判定（`check_scenarios_complete()`）仍为纯 shell、
  零依赖实现，**不得**改为调用 `openlogos status` 取判据（D1 决策）。约束 5a 的 status 路径**只消费** SessionStart 既有的
  那一次可选调用结果，**不新增** CLI 调用；CLI 不可用时走降级路径，脚本照常给出横幅。解析 `STATUS_JSON` 沿用既有的
  node / python 双路径（无 `jq` 假设）。
- **约束 7（源模板唯一）**：只改源模板 `plugin/bin/openlogos-phase`；`.claude/openlogos/bin/openlogos-phase`
  是 `openlogos sync` 的部署副本，不直接改（`spec/proposal-ui-ux-first.md` §13.5）。

### 跨实现一致性的适用域（恒等域与已知差异清单）

D1 选定「同口径的独立实现」而非「调用唯一实现」，因此两条实现**只在双方共享的输入域上恒等**。
规格必须写明边界，否则会留下不可同时满足的验收要求：

**恒等域（必须逐项相等）**：目标目录内的文件**全部**采用 `<module>-SXX-*` 规范命名、且模块单一
（目录内不含其它模块的 `SXX` 同号文件）时，`phase.3-1`（场景时序）与 `phase.3-4a`（测试用例）
两个调用点上，shell 探测的 missing 集合必须与 `status` 的 `scenario_coverage.missing` **逐项相等**。
这是方法论命名规范下的**常态输入域**，也是本次误报发生的域。

**已知差异清单（明示为口径差异，不纳入恒等断言）**：

| 差异 | shell 探测 | 权威口径（CLI） | 定性 |
|---|---|---|---|
| 无前缀历史命名 `SXX-*` | 判为已覆盖（约束 3） | 判为 missing（`core-SXX` 子串不命中） | 有意保留的向后兼容；只作 shell 自身断言 |
| 其它模块同号文件 `web-SXX-*` | `*-${sid}-${pat}` 会接受 | 不命中 `core-SXX` | 放宽匹配的已知代价；shell 不解析模块归属（约束 6） |
| 测试用例目录的 `-test-cases` 后缀 | 不作要求（模式为 `*.md`） | `phase.3-4a` 要求含 `-test-cases` | shell 侧更宽；仅在恒等域（规范命名）下两者结论一致 |
| API 阶段的降级路径（无 status） | 按共用 `logos/resources/api/` 是否为空判定；`skip_phases` 对 initial 模块取**并集**（任一 initial 模块声明即跳过） | 按模块判定（多模块只统计 `{module}-` 前缀文件）；顶层 phases 要求**全部** initial 模块声明才跳过 | 只在 CLI 不可用时出现；status 路径（约束 5a-1）下两者一致 |

**收紧这些差异需另立提案**——那要求改 CLI 判据或让 shell 解析模块归属，超出本次改动范围与 D1。原「API 调用点：shell 有
per-scenario 判定、CLI 无对应判定」一行已由 fix-phase-banner-api-false-missing 消除（两侧都不做 API 逐场景判定）。

### 漂移防护（锚点）

- **INV-SC1（口径唯一 + 适用域显式）**：per-scenario 覆盖判定只有一个权威口径（`status.ts`）；
  第二实现（`openlogos-phase`）必须声明自己是该口径的从属实现，并由用例在**恒等域**上锁定两者
  missing 集合相等；域外差异必须在上表中逐条具名，不得隐式存在。
- **INV-SC2（命名规范一致）**：判定键与 `spec/module-naming-convention.md` 的 `<module>-SXX-*`
  规范保持一致；命名规范变更时，两处实现必须同批更新。
- **INV-SC3（不漏报）**：任何为兼容而放宽的匹配，都必须配套「真缺失仍报 missing」的反向用例。
- **INV-SC4（模式不受 cwd 影响）**：探测结果**不得**随脚本当前工作目录下的文件集合变化；
  同一项目在任意 cwd 下（根目录有无 `README.md` / `*.yaml`）的 missing 集合必须一致。

### 异常与边界

#### EX-11.7：模块前缀命名项目被 SessionStart 误报 missing（本次缺陷的回归锁）
- **触发条件**：项目按 `<module>-SXX-*` 规范命名（如 `core-S03-….md`），项目根存在
  `README.md` / `AGENTS.md`，启动新会话。
- **期望响应**：SessionStart phase 文本与 `openlogos status --format json` 一致——场景时序、测试用例两个调用点均零
  missing；API 阶段按约束 5a 判定、不输出逐场景 missing。修复前 shell 侧报 missing、JSON 侧报无缺失，用例必红。
- **副作用**：修复前 agent 被诱导去重复创建已存在的场景文件。

#### EX-11.8：扩展名模式被 cwd 文件名展开（约束 1 的回归锁）
- **触发条件**：目标目录下有 `core-S03-demo.md`；仅在项目根新增一个 `README.md`。
- **期望响应**：missing 集合**不变**（仍为空）。修复前该场景下 `find` 实际执行
  `-name S03-README.md -o -name '*-S03-README.md'`，返回 `S03`——**仅补前缀 glob 无法修复**。
- **副作用**：无。

#### EX-11.9：无前缀历史命名项目仍须命中
- **触发条件**：历史项目文件名为 `S03-….md`（无模块前缀）。
- **期望响应**：shell 侧仍判为已覆盖，missing 集合不因本次放宽而增大。**该输入不在恒等域内**，
  不与 CLI 结果对账（CLI 按权威口径判 missing，属已知差异）。
- **副作用**：无。

#### EX-11.10：真实缺失仍如实报 missing
- **触发条件**：`logos-project.yaml` 声明了某场景，但目标目录下既无 `<module>-SXX-*` 也无 `SXX-*` 文件。
- **期望响应**：该场景仍出现在 missing 集合中；在恒等域 fixture 上与 `status` 的
  `scenario_coverage.missing` 逐项相等。
- **副作用**：无。

#### EX-11.26：API 阶段按模块进度判定（fix-phase-banner-api-false-missing 的回归锁）
- **触发条件**（下游 runlogos 形态）：多模块项目，`core` 为 launched 且 `skip_phases` 含 `api`，`team` 为 initial；
  `logos-project.yaml` 声明了上百个场景；`logos/resources/api/` 下只有 team 按领域命名的文件（`team-auth.yaml`、
  `team-requirements.yaml` …），没有任何 `SXX-*.yaml`。
- **期望响应**：
  1. `STATUS_JSON` 可用、team 的 `phase.3-2-api` 为完成：横幅**不含** `missing`，不停在 Phase 3 Step 2，继续向下判定；
  2. 目录只有其他模块的文件（如 `core-auth.yaml`）而 team 的 `phase.3-2-api` 未完成、未跳过：横幅报
     `Phase 3 Step 2: API & Database Design (modules: team)`，不含 `missing`；
  3. `STATUS_JSON` 不可用：降级为既有项目级判定——目录非空继续；目录为空且未命中 `SKIP_API`（含「向后看兜底」：
     测试用例、编排、验收目录均无文件）时报 Phase 3 Step 2；目录为空但后续阶段目录已有文件时按兜底跳过、继续向下判定。
     API 阶段均不输出 `missing`（继续向下后，若测试目录非空，测试用例调用点照常按约束 5 报其逐场景缺失，那不属于 API 阶段）。
  情况 2 的前提是 team 没有已完成的后续阶段产物（如 `team-*-test-cases.md`）：否则 CLI 的兼容兜底会把 team 的
  `phase.3-2-api` 标为 `skipped`，横幅继续，与 CLI 一致。比较对象是 CLI 的**模块阶段**（initial 模块的 `phase.3-2-api`），
  不是顶层 phases。
- **副作用**：修复前 agent 每次会话被诱导去补 104 个 `SXX-*.yaml`，与 api-designer 的按领域分文件约定冲突。

### 追溯

- 方法论规范：`spec/module-naming-convention.md`（`<module>-SXX-*` 命名）；本文「initial phase
  派生（flow-derive）与两套 legacy done 语义」（子串匹配语义来源）。
- 场景：本节；消费方约束见本文「SessionStart 消费 status 结构化状态」。
- 测试：UT-S11-82、UT-S11-83、UT-S11-84、UT-S11-85、ST-S11-47；UT-S11-111～UT-S11-115（EX-11.26、约束 5 / 5a / 6）；
  安装态 smoke：SMOKE-core-324～SMOKE-core-325。
- 来源变更：fix-merge-prototype-commit-and-phase-module-prefix（决策 D1：兼容 glob，不改调 CLI）；
  fix-phase-banner-api-false-missing（决策 C01：API 阶段按模块进度判定，复用既有 status 结果，不新增 CLI 调用）。

## SessionStart 阶段横幅的措辞约束（情境信息而非写入授权）

### 场景目标

`plugin/bin/openlogos-phase` 在 SessionStart 按 `proposal_step` 渲染的 `Change Management:` 横幅，定位为**情境信息**：告诉 agent「当前是哪个提案、处于哪一步、这一步的典型工作重心是什么、哪些动作是人类确认点」。它**不是写入授权**，不得声明「只能写这些」。

写入约束的唯一承担者是 PreToolUse 层 `guard-check`：有明确判据、可测试、不依赖 agent 的理解力。横幅在约束上只是它的冗余重复，且是无强制力的那一份。

### 为什么横幅不得使用排他措辞

横幅同时具备以下三个性质，使得排他措辞在它身上**不成立**：

1. **无技术强制力。** 活跃提案已过 plan 阶段（`PLAN_APPROVED` 在场）时，`guard-check` 对写操作直接放行（白名单首条即 `logos/changes/`）；横幅用 `only` / `Allowed files:` 声称的限制，没有任何一层在执行。名实不符的排他措辞只会劝退合法写入。
2. **只在会话启动那一刻正确。** SessionStart 只注入一次；此后提案归档、slug 更换、`proposal_step` 推进，横幅一概不知。宿主复用长生命周期会话时，横幅必然过时。
3. **不带角色信息。** 横幅只按 `proposal_step` 渲染 producer 视角的工作重心；宿主（如 RunLogos）会把同一会话在 producer / reviewer / triage 等角色间复用，这是横幅无从得知的事实。

三者叠加的实证后果：会话启动于提案 X 的 `coding` 阶段，横幅写 `Implement only the [code] section scope …`；随后宿主派它评审提案 Y 的 delta 并写 `logos/changes/Y/reviews/…`。守规矩的 agent 面对「只能写 X」与「请写 Y」两条自然语言指令无法判定优先级，选择拒写；该提案连续 blocked 58 次，全自动流程停机。

### 措辞约束

适用范围：`change_management_message` 在 **plan-exit 之后**的全部分支——`delta-writing` / `implementing` / `in-progress`、`ready-to-merge`、`merge-generated`、`coding` / `ready-to-verify` / `verify-failed`、`verify-passed` / `deploy-done` / `smoke-passed`、`ready-to-deploy`、`ready-to-smoke` / `smoke-failed`，以及未知 step 兜底分支（`*`）。

1. **必须如实给出的信息项（一项不减）**：当前活跃提案 slug、当前 `proposal_step`、该阶段的**典型工作重心**（如「本阶段通常产出 `logos/changes/<slug>/deltas/**` 并勾选 `[delta]`」「本阶段通常按 `tasks.md` 的 `[code]` 切片实现源码、测试、reporter 与所需快照」「delta 已齐，下一步是 merge」）、以及人类确认点清单（merge / verify / smoke / archive / 部署 / git push）。
2. **不得使用排他措辞声明可写范围**。以下四类措辞在上述分支中**零出现**：
   - `only`（如 `Implement only the [code] section scope`）；
   - `Allowed files:`；
   - `Stop`（如 `Stop writing deltas`）；
   - `do not modify`（大小写不敏感，含 `Do not modify`）。
   同义的中文排他表述（「只能 / 仅允许 / 禁止写入」用于声明可写范围时）同样不得出现。
3. **工作重心的表述必须是描述性的**：说「本阶段通常做什么」，不说「本阶段只能做什么」。需要提示 merge 前不宜直写主文档时，应表述为「规格变更经 delta + `openlogos merge` 进入 `logos/resources/**`」这类流程事实，而不是 `do not modify` 禁令。
4. **可写范围以宿主派活与 PreToolUse 层为准**：横幅可附一句非排他的指引——实际写入范围以宿主本次派活说明为准，越界写入由 PreToolUse 守卫拦截——但不得反过来声称横幅本身限定范围。
5. **人类确认点表述不变**：`… are human confirmation points: AI must not execute them without explicit user authorization.` 是对**动作**的约束（且与 CLAUDE.md 同口径），不是对可写路径的声明，保持原文。

### 射程之外（本节明确不约束）

- **`guard-check` 的任何判据**：白名单、plan 阶段 page-design allowlist、无 guard 时的拦截——全部不变。
- **`openlogos status --format json` 的结构化输出**：不新增、不修改任何字段；宿主要做精确范围控制，按「SessionStart 消费 status 结构化状态」一节读 `proposal_step` / `next_node` / gate 自行渲染。
- **无 guard 分支**的阻断提示（`NO guard file found … FORBIDDEN`）：该提示与 `guard-check` 的实际拦截名实一致，不在本节射程内。
- **plan 阶段分支**（`writing`、`ready-to-delta`）：本变更不改其文案；两分支所处阶段由 `guard-check` 的 plan 阶段 allowlist 部分承担约束，是否同样去排他由后续变更单独裁定。
- **状态行 `GUARD_STATUS`**（`🔓 Active change: <slug> — modify files within the scope of this proposal only.`）：本变更不改；列为已知残留，由后续变更单独裁定。
- **角色字段**：不给横幅增加 `role` 一类字段——SessionStart 无从得知宿主后续如何复用会话，加了也只是另一份会过时的快照。

### 异常与边界

#### EX-11.11：三处排他分支须同批去排他
- **触发条件**：`coding` / `ready-to-verify` / `verify-failed`（`only`）、`delta-writing` / `implementing` / `in-progress`（`Allowed files:` + `do not modify`）、`ready-to-merge`（`Stop`）任一分支仍保留排他措辞。
- **期望响应**：视为未完成；三处须在同一变更中同批改完。只改被事故命中的那一处，等于为同一事故留下另两颗种子（delta 评审会被 `delta-writing` 分支以完全相同的机理挡住）。
- **副作用**：无。

#### EX-11.12：人工会话上下文完整性不得因去排他而下降
- **触发条件**：人工会话（无宿主派活）下启动 SessionStart，活跃提案处于上述任一分支。
- **期望响应**：横幅仍含当前提案 slug、`proposal_step`、该阶段典型工作重心、人类确认点清单；`delta-writing` 仍提示产出 `deltas/**` 并勾选 `[delta]`，`ready-to-merge` 仍提示 merge 需用户明确授权，`coding` 系仍提示按 `[code]` 实现并在完成后更新 `tasks.md`。去掉的只是排他语气，不是信息。
- **副作用**：无。

#### EX-11.13：宿主精确范围控制以结构化字段为准
- **触发条件**：宿主（如 RunLogos）复用一个在提案 X `coding` 阶段启动的会话，派它评审提案 Y 并写 `logos/changes/Y/reviews/…`。
- **期望响应**：横幅不再声称「只能写 X 的 `[code]` 范围」，与宿主派活说明不构成冲突；实际写入由 `guard-check` 判定（该路径在白名单内，放行）。宿主若需精确范围，读 `status --format json` 的结构化字段自行渲染，不依赖横幅文案。
- **副作用**：无。

#### EX-11.14：未知 step 兜底分支同样不得排他
- **触发条件**：`proposal_step` 为空或不在已知枚举内，进入 `*` 兜底分支。
- **期望响应**：文案如实说明 step 未知，建议运行 `openlogos status` / `openlogos next` 确认；不得出现四类排他措辞，也不得以「keep changes within … scope」之类措辞把横幅当作范围限定。
- **副作用**：无。

#### EX-11.15：既有信息项与命令契约零回归
- **触发条件**：本变更落地后，对照改动前运行 `guard-check`（同一组 Edit / Write / Bash 输入）与 `openlogos status --format json`（同一夹具）。
- **期望响应**：`guard-check` 的放行 / 拦截判定与退出码逐项不变；`status --format json` 输出逐字不变；横幅中人类确认点语句逐字不变；plan 阶段分支与无 guard 分支的文案逐字不变。
- **副作用**：无。

### 追溯

- 来源变更：make-phase-banner-informational（决策 D-KEEP-INFO-DROP-EXCLUSIVITY、D-FIX-ALL-THREE、D-NO-ROLE-FIELD、D-CONSTRAINT-STAYS-IN-GUARD-CHECK）。
- 关联章节：本文「SessionStart 消费 status 结构化状态」（读取来源与顺序）、「automation_diagnostic 在 status 中的前沿边界 > 消费方约束」（宿主以结构化字段为准）。
- 实现位置：`plugin/bin/openlogos-phase` 的 `change_management_message`。
- 测试：UT-S11-86、UT-S11-87、UT-S11-88、UT-S11-89、UT-S11-90、ST-S11-48、ST-S11-49；既有 ST-S11-31 预期结果同步改为非排他口径。

## status 环境视图（environment-registry）

> 来源变更：environment-registry（决策 C04、C08）。格式权威：`spec/environments.md` §5.4、§7。本节为 `status --format json` 增加只读环境视图；既有派生、`deploy-done 对 status 的影响` 与对账投影不变。

### 时序

```mermaid
sequenceDiagram
    participant U as 用户或 RunLogos
    participant C as OpenLogos CLI
    participant F as environments.yaml
    participant L as deployments.jsonl

    U->>C: Step V1: openlogos status --format json
    C->>C: Step V2: 既有阶段与提案派生
    C->>F: Step V3: 登记表存在则加载并校验
    C->>L: Step V4: 顺序扫描完整账本，按环境聚合
    C-->>U: Step V5: 输出 environments 与 environment_ledger
```

### 步骤说明

1. **用户或 RunLogos** 执行 `openlogos status --format json`。
2. **CLI** 完成既有派生，结果不受环境视图影响。
3. **CLI** 登记表不存在时跳过后续步骤，不输出新字段；登记表非法时 `environments` 为空数组并输出 `environment_registry_error`（`code`、`message`），不改变退出码。
4. **CLI** 与 `env list` 共用同一读取实现：顺序扫描完整账本，按环境保留最近 deploy、最近 smoke（与最近 20 条历史），损坏行跳过并计数；不设全局行数窗口。
5. **CLI** 输出 `environments`（每项 `id`、`name`、`tier`、`current_ref`、`last_deploy`、`last_smoke`，`last_smoke` 含 `verified`、`env_evidence`、`deploy_env_confirmed`、`ref`）与 `environment_ledger`（`path`、`corrupt_lines`）。全程不发起网络请求。

### 异常与边界

#### EX-11.16：登记表不存在
- **触发条件**：项目不存在 `logos/environments.yaml`。
- **期望响应**：输出与退出码与引入环境登记前逐字一致，不出现 `environments`、`environment_ledger`、`environment_registry_error`。
- **副作用**：无。

#### EX-11.17：登记表非法
- **触发条件**：登记表无法解析或字段非法。
- **期望响应**：命令正常完成，`environments: []`，输出 `environment_registry_error`。
- **副作用**：无。

#### EX-11.18：账本损坏行或低频环境被大量记录隔开
- **触发条件**：账本含损坏行；或 prod 记录之后其他环境追加超过 1000 条记录。
- **期望响应**：损坏行计入 `environment_ledger.corrupt_lines`；prod 的 `current_ref`、`last_deploy`、`last_smoke` 仍正确。
- **副作用**：无。

#### EX-11.19：登记表声明了 health / version 地址
- **触发条件**：环境项含 `health` 或 `version`。
- **期望响应**：`status` 不探测、不发起网络请求；探测只由 `env check --probe` 显式执行。
- **副作用**：无。

### 追溯

- 需求：S11 验收条件（environment-registry 新增项）。
- 功能规格：§2.93.6；规范：`spec/environments.md` §7.3、`spec/cli-json-output.md`「deploy-done / smoke / status 环境字段」。
- 测试：UT-S11-96～UT-S11-100、ST-S11-52。

## S11 按宿主查询守卫安装及当前会话证据

### 场景目标

使项目扩展缺席时用户和 RunLogos 仍能从项目外侧识别未受保护的会话。

### 参与者

调用方、status、静态安装检查、项目运行时目录及随包实测能力表。

### 前置条件

状态查询可读取项目配置。调用方可以不带本次启动标识，此时只给出安装结论及保守的会话判断。

### 成功后置条件

保留现有状态结果。按注册顺序给出已选新宿主的诊断，未选两端时省略。查询不改文件、不触发工具。

### 时序图

```mermaid
sequenceDiagram
    participant C as 调用方
    participant S as status
    participant I as 安装检查
    participant E as 运行证据
    C->>S: 查询状态，携带本次启动关联
    loop 每个已选新宿主
        S->>I: 核对配置、启用、清单和真实文件
        I-->>S: 安装结果
        S->>E: 只读校验项目、启动、会话、版本及时效
        alt 证据缺失、过期、冲突或报错
            E-->>S: 未知或异常
        else 证据有效
            E-->>S: 已加载或已处理写前事件
            S->>S: 核对该版本和模式的真机能力
        end
    end
    S-->>C: 按宿主给出状态、理由及无人值守结论
```

### 步骤说明

1. 调用方为每次进程启动生成新的随机标识，启动和后续查询传入同一 OPENLOGOS_GUARD_RUN_ID，不在跨次启动时复用。以宿主真实会话标识区分实例，同一启动同时出现多个有效会话且无法唯一关联时按未知处理。标识只供关联。
2. 核对真实项目根、宿主、启动、会话、加载代次、包与入口摘要。启动、恢复、重载创建新代次并清空检查结论。正常拒绝和正常放行均可说明写前入口被调用。用户对操作的许可单独处理。
3. 记录有独立的加载和最近写前检查时间。检查证据只在 60 秒以内有效，边界等于 60 秒即过期。后续单纯加载或读取状态不得续期。关闭、损坏、未来时间及旧代次不能贡献正向证据。
4. 按 S16 先核安装，再核当前会话与故障，最后核宿主版本和运行模式的实测支持。主动禁用、未匹配、过期、部分能力或无法保证异常拒绝时一律禁止无人值守。

### 异常与边界

#### EX-11.401：没有收到项目回调

若登记入口仍在，无法区分尚未启动和未信任。报告未观测，不能推断用户已拒绝或已信任。

#### EX-11.402：并发隔离

A 项目、另一宿主或旧启动的记录均不可替代本次记录。单端异常只影响该端。

#### EX-11.403：记录不可读

损坏、链接、关联字段非法及持久化错误给出诊断，查询保持原有状态输出，日志不包含原始会话标识。

### 追溯

AC-AP-07，UT-S11-122 至 UT-S11-124、ST-S11-122。对应功能规格 §2.132 与 `core-S11-test-cases.md`。
