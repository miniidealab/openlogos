## MODIFIED — proposal_step 判定来源（flow-derive）

> **S09 EX 编号规则**（default-deploy-env-and-spec-debt，功能规格 §2.125.5）：S09 的异常编号 EX-9.N 在 `core-S09-change-lifecycle.md` 与 `core-S09-change-management.md` 之间唯一，新编号取两份文档合计最大值 + 1（自 EX-9.80 起）。既有的 EX-9.37～9.50、EX-9.66～9.74 在两份文档中各有一组、不重新编号；引用它们时须写明所在场景文档。

S09 变更生命周期各步骤展示的 `proposal_step`（`status` / `next` 共享）自 M1 切片 B2 起，
由 `cli/src/lib/flow-derive.ts` 新增的 `detectProposalStepViaFlow(proposalDir, moduleDefaults)`
基于**内置（builtin）launched flow**（`spec/flow/launched.yaml`）派生，取代原硬编码的
`detectProposalStep` 状态机调用点。输出与旧 `detectProposalStep` **逐态一致（1:1 不改行为）**，
`cli-json-output` 的 `proposal_step` 枚举契约保持不变。

派生为「**节点序列声明化 + 规则仍在引擎**」：

- **节点序列声明化**：`launched.yaml` 提供 propose → merge → implement → deliver → close 的
  节点顺序与各节点 `done_when` / `fail_when`（`proposal_package_filled`（writing 离场）/
  `section_complete:delta`（delta-writing → ready-to-merge）/
  `any_present:[MERGE_PROMPT_GENERATED, MERGE_PROMPT.md]`（merge-generated）/
  `any_present:[SPEC_MERGED, MERGED]`（coding 离场）/ `section_complete:code`（coding → ready-to-verify）/
  `marker:VERIFY_PASS`、`fail_when: marker:VERIFY_FAIL` / `marker:DEPLOY_DONE` /
  `marker:SMOKE_PASS`、`fail_when: marker:SMOKE_FAIL` / `archived`）。
- **marker 非对称优先级（引擎规则保留，不下沉 flow）**：`VERIFY_FAIL` 全局最先判定（先于
  template / merge / deploy）；`SMOKE_FAIL` / `SMOKE_PASS` **不是全局优先**——仅在 `VERIFY_PASS`
  成立、需部署、`DEPLOY_DONE` 存在且 deploy 任务全勾后的 deploy 子块内评估，否则仍停
  `ready-to-deploy`。
- **提案级部署决策（引擎规则保留）**：deliver 子流程的 `deployment_required` / `smoke_required`
  及决策冲突阻塞继续由 `resolveProposalDeploymentDecision` 依据 `proposal.md` 的 `## 部署影响`
  与 `tasks.md` 的 `[deploy]` section 求解（提案级，不回退模块默认）；EX-5.1 部署决策冲突
  行为不变（冲突时停 `verify-passed`，不推进 deploy/smoke/archive）。
- **section 完成语义按 legacy**：`section_complete:<tag>` 实现为 `total > 0 && checked === total`，
  present-but-empty 的 `[delta]`/`[code]` 不算完成（不采用 flow-spec §184 字面"全部勾选或不存在"）。

`detectProposalStep` 仍是状态计算的单一语义来源——B2 只是把它的节点序列改为 flow 声明驱动，
不改各态判定结果。并跑等价由测试期「ViaFlow == 旧 detectProposalStep」断言锁定
（见 `core-S09-test-cases`）。

## ADDED — S09 提案脚手架按提案默认环境预填部署影响（default-deploy-env-and-spec-debt）

> 来源变更：default-deploy-env-and-spec-debt（Team 需求池 openlogos #28；决策 C02、C05、C06、C09，D16）。规则权威见功能规格 §2.125.1～§2.125.3；需求 AC-DEFAULT-DEPLOY-01～05。本节补充「创建、合并、归档变更提案」Step 1～2（建立提案工作区）与 Step 4～6（部署决定）。

### 场景目标

配置了提案默认环境的项目，新提案从「默认部署到该环境」出发；不部署时由用户明确决定并写明理由，中英文提案的部署决定都能被一致性门识别。

### 参与者与前置条件

| 参与者 | 职责 |
|---|---|
| 用户 / driver | 执行 `openlogos change <slug>`，提出变更需求 |
| `openlogos change` | 按提案模块读取适用的提案默认环境，写出脚手架 |
| change-writer | 按优先顺序定稿「部署影响」与 `tasks.md` 的 `[deploy]` 段 |
| 部署决定解析（流程派生、change-lint L5） | 读取中英文「部署影响」，判断是否需要部署与是否冲突 |

前置条件：项目已 launched；环境登记表合法并配置了 `proposal_default_env`，按模块区分启用时该环境属于提案模块。

### 时序

```mermaid
sequenceDiagram
    participant U as 用户 / driver
    participant C as openlogos change
    participant E as 环境登记表
    participant W as change-writer
    participant P as 部署决定解析

    U->>C: Step 1: openlogos change <slug>
    C->>E: Step 2: 读取 proposal_default_env 与模块归属
    C->>C: Step 3: 有适用默认环境 → 预填「是否需要部署：是」「影响环境」与 [deploy] 段
    U->>W: Step 4: 提出变更需求（可含「这次不部署」或指定环境）
    W->>W: Step 5: 用户明确覆盖优先，否则按默认部署
    W->>W: Step 6: 定稿 proposal.md 与 tasks.md（不部署时移除 [deploy] 段；改选环境时同步改写任务目标）
    P->>P: Step 7: 解析中英文部署决定，与 [deploy] 段比对
```

### 步骤说明

1. 用户或 driver 执行 `openlogos change <slug>`。
2. CLI 读取登记表：合法、配置了 `proposal_default_env`、（按模块区分启用时）该环境属于提案模块，才视为有适用默认环境。
3. 有适用默认环境 `<id>` 时，`proposal.md`「部署影响」预填「是否需要部署：是」/「Deployment required: yes」与「影响环境：<id>」，「部署原因」为带 `<id>` 的占位说明；`tasks.md` 写出 `## [deploy]` 段与部署到 `<id>` 的任务。无适用默认环境时模板与此前逐字相同。
4. 用户提出变更需求。
5. change-writer 按优先顺序判断：用户明确说「这次不部署」或指定其他环境时按原话（`source: user`）；否则默认部署到 `<id>`（`source: policy`），纯文档提案也一样；change-writer 自己的判断不构成覆盖，不生成待确认问题。各模式（含 `--auto`）相同。
6. change-writer 定稿：不部署时「是否需要部署」改为否、理由写入「部署原因」，并移除 `tasks.md` 中预填的 `[deploy]` 段；用户改选其他目标环境时，同步改写「影响环境」、「部署原因」与 `[deploy]` 段中任务的目标环境（不得留下指向默认环境的待执行部署任务），并对选定环境逐项核对部署方式、回滚与 smoke 证据的依据。
7. 流程派生与 change-lint L5 读取中英文「部署影响」：是 + `[deploy]` 段一致；否 + 无 `[deploy]` 一致；否 + 残留 `[deploy]` 判冲突，由一致性门阻断。

### 异常与边界

#### EX-9.80：登记表非法或无适用默认环境
- **触发条件**：登记表不存在、非法、未配置 `proposal_default_env`，或按模块区分启用而默认环境不属于提案模块。
- **期望响应**：脚手架与此前逐字相同，`change` 照常成功；登记表非法由既有命令按 fail-closed 处理。
- **副作用**：无。

#### EX-9.81：明确不部署但残留预填任务
- **触发条件**：「部署影响」写了否 / no，`tasks.md` 仍有预填的 `[deploy]` 任务。
- **期望响应**：部署决定判冲突（`deployment_decision_conflict`），change-lint L5 阻断，提示移除 `[deploy]` 段或改回需要部署。
- **副作用**：无。

#### EX-9.82：升级前已存在的英文提案
- **触发条件**：本版之前创建的英文提案写有 `Deployment required` / `Smoke required`。
- **期望响应**：自本版起按提案字段判断（此前读不到英文声明，有 `[deploy]` 任务时回退为需要部署、取模块默认的冒烟要求）；例如 `Smoke required: no` 的提案部署后派生为部署完成，不再进入 `ready-to-smoke`。
- **副作用**：已写入 CHANGELOG 接入提示的兼容性变化。

### 追溯

- 需求：AC-DEFAULT-DEPLOY-01～05。
- 功能规格：§2.125.1～§2.125.3、§2.93.1。
- 决策：D16（取代 D15 中「不决定是否部署」一条）。
- 测试：`core-S09-test-cases.md`「S09 提案默认环境即默认部署测试（default-deploy-env-and-spec-debt）」。
