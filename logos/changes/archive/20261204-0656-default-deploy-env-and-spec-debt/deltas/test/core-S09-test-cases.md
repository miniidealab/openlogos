## MODIFIED — S09 已合并提案的增量修正测试 > 追溯与覆盖

- 合并基线采集与真实 before（§2.69.2、EX-9.46）：UT-S09-429、UT-S09-430、UT-S09-440 臂 ①。
- delta 摘要与幂等（§2.69.4.1、EX-9.37）：UT-S09-431、UT-S09-432、ST-S09-198。
- 目标集三类与合成起点（§2.69.4.2、EX-9.41）：UT-S09-433、UT-S09-435、UT-S09-436、UT-S09-437。
- 测试变更集覆盖各轮（事故复刻，旧实现必红）：UT-S09-434、ST-S09-196。
- 拒绝边界 ①～⑤（§2.69.4.6、EX-9.38～EX-9.40、EX-9.42、EX-9.43）：UT-S09-438～UT-S09-442、ST-S09-199。
- 待应用修正准入与 change-lint 同判（§2.69.4.4、§2.85.3、EX-9.44）：UT-S09-443、UT-S09-444、ST-S09-200。
- 验收与交付事实失效、[code] 不重置（§2.69.4.5、EX-9.45）：UT-S09-445、UT-S09-446、ST-S09-197、ST-S09-201。
- 标记恢复仅限已确认旧规格，档 C 不恢复（§2.69.4.3 第 9 步、EX-9.45）：UT-S09-446（档 A / 档 B 恢复）、UT-S09-447（档 C 三臂不恢复且 archive 拒绝）。
- 合并基线 blob 写入的字节保真、不经标准输入与临时文件清理（§2.69.2、EX-9.46；fix-merge-hang-on-baseline-blob-stdin）：UT-S09-486、UT-S09-487、UT-S09-488、ST-S09-217。
- EX 编号说明（default-deploy-env-and-spec-debt，功能规格 §2.125.5）：本节（含章节导语）引用的 EX-9.x 均指 `core-S09-change-lifecycle.md`「S09 已合并提案的增量修正时序」；S09 的 EX 编号在两份场景文档中曾各取一组，引用时以此为准。

## MODIFIED — S09 merge 增量修正失败的报告文案测试 > 追溯与覆盖

- 档 A 修正文案与去掉 git checkout（EX-9.47）：UT-S09-455、ST-S09-203（修改前实现必红）。
- 档 B（EX-9.48）：UT-S09-456。
- 档 C 不得确定性断言（EX-9.49）：UT-S09-457、ST-S09-204。
- 首次合并零回归（EX-9.50）：UT-S09-458。
- EX 编号说明（default-deploy-env-and-spec-debt，功能规格 §2.125.5）：本节（含章节导语）引用的 EX-9.x 均指 `core-S09-change-lifecycle.md`「S09 已合并提案的增量修正时序」；S09 的 EX 编号在两份场景文档中曾各取一组，引用时以此为准。

## ADDED — S09 提案默认环境即默认部署测试（default-deploy-env-and-spec-debt）

> 覆盖场景 `core-S09-change-lifecycle.md`「S09 提案脚手架按提案默认环境预填部署影响（default-deploy-env-and-spec-debt）」Step 1～7、EX-9.80～EX-9.82；功能规格 §2.125.1～§2.125.3、§2.93.1；`spec/environments.md` §13.1、§13.4；决策 D16；需求 AC-DEFAULT-DEPLOY-01～05。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。
>
> **夹具 DD**：一次性 launched 项目（单模块 core），`locale` 按用例取 `zh` / `en`；环境登记表含 test 环境并按用例设置 `proposal_default_env`。CLI 用例执行本仓构建后的 `cli/dist/index.js`；解析用例直接调用 `resolveProposalDeploymentDecision`（`cli/src/lib/proposal-lifecycle.ts`）与 change-lint。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-573 | 有适用默认环境时脚手架预填（中英文） | Step 1～3、AC-DEFAULT-DEPLOY-01 | 夹具 DD，`proposal_default_env: test`；`locale` 分两臂 `zh`、`en` | `openlogos change dd-demo`，读取 `proposal.md` 与 `tasks.md` | zh：「部署影响」含「是否需要部署：是」「影响环境：test」，「部署原因」含 test 与「否」「理由」字样的占位；en：「Deployment Impact」含「Deployment required: yes」「Affected environments: test」；两臂 `tasks.md` 都含 `## [deploy]` 段与一条部署到 test 的任务；`[delta]`、`[code]` 段与既有模板相同 |
| UT-S09-574 | 无适用默认环境时脚手架逐字不变 | EX-9.80、AC-DEFAULT-DEPLOY-02 | 夹具 DD 分四臂：① 无登记表；② 登记表非法（默认环境指向未登记的 id）；③ 合法但未配置 `proposal_default_env`；④ 另建两模块项目：`logos-project.yaml` 登记 `core` 与 `web`，`deployment_gates.web.environments` 声明 `test`、`core` 不声明环境，`proposal_default_env: test` | ①～③ 各臂 `openlogos change dd-demo`；④ 先确认按模块区分已启用、`test` 只属于 `web`（`env list --format json` 中 test 条目的 `modules` 为 `["web"]`），再以 `openlogos change dd-demo --module core` 为 `core` 创建提案 | 四臂退出码都为 0；`proposal.md` 与 `tasks.md` 与本版之前的模板（以 `proposalTemplate` / `tasksTemplate` 不传默认环境的输出为基准）逐字相同 |
| UT-S09-575 | 部署决定解析：中英文三种结果 | Step 7、EX-9.81、AC-DEFAULT-DEPLOY-04 | 提案目录分中文、英文两套，各三臂：① 是 / yes + `[deploy]` 一条任务；② 否 / no + 无 `[deploy]`；③ 否 / no + 残留 `[deploy]` 任务 | 调用 `resolveProposalDeploymentDecision`；对 ③ 另执行 `openlogos change-lint` | ① `deployment_required=true`、`deployment_decision_source="proposal"`、无冲突；② `deployment_required=false`、无冲突；③ `deployment_decision_conflict=true`，change-lint 以既有部署一致性规则（L5）报违规、退出码 2；中英文结果相同；英文 `Smoke required: yes` 读为 true |
| UT-S09-576 | 中文解析逐字不变 | AC-DEFAULT-DEPLOY-04 | 既有中文「部署影响」夹具：字段重复、取值「是（发布后验证）」、占位「是 / 否」、缺「部署影响」章节 | 调用解析与派生 | 结果与本版之前相同（重复字段与占位视为不可解析，括注取值按「是」），既有中文解析用例照常通过 |
| UT-S09-577 | 升级前已存在的英文提案按提案字段派生 | EX-9.82、AC-DEFAULT-DEPLOY-05 | 未配置默认环境的英文提案：`Deployment required: yes`、`Smoke required: no`、一条已勾选的 `[deploy]` 任务；提案已有 `VERIFY_PASS`、无冒烟结果与 `SMOKE_PASS`；模块默认要求冒烟 | 调用 `resolveProposalDeploymentDecision`；再写入 `DEPLOY_DONE` 后派生 `proposal_step` | `deployment_decision_source="proposal"`、`smoke_required=false`；写入 `DEPLOY_DONE` 后 `proposal_step === "deploy-done"`（同一夹具在本版之前为 `ready-to-smoke`） |
| UT-S09-578 | change-writer 与 deployment-designer 写明新的优先顺序 | Step 5～6、§2.125.2、D16 | 读取根 `skills/change-writer/SKILL.md`「部署决定与提案默认部署环境」、`SKILL.en.md`「Proposal default environment means deploy」、`skills/deployment-designer/SKILL.md` Step 5.1；在一次性 `zh` 项目执行 `openlogos sync` 后读取部署副本 | 按章节提取 | change-writer 中文节写明：用户明确「这次不部署」优先并移除预填 `[deploy]`；用户指定其他环境时同步改写「影响环境」「部署原因」与 `[deploy]` 任务目标、不留指向默认环境的待执行任务；适用默认环境时默认部署、纯文档也一样；自己认为不必部署不构成覆盖、不放进 unresolved；无适用默认环境时按内容判断；含「显式不部署 + 自动模式」与「无覆盖指令 + 自动模式」两例；英文节含同一顺序与两例；deployment-designer 写明设置后新提案默认部署；部署副本与根文件逐字节一致；不再含「默认值不参与」 |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S09-226 | 端到端：默认部署与明确不部署 | Step 1～7、AC-DEFAULT-DEPLOY-01、03、04 | 夹具 DD（`zh`），`proposal_default_env: test` | ① `openlogos change a-demo` 后按脚手架填写其余字段、保留部署预填，执行 `openlogos change-lint`；② `openlogos change b-demo`（先归档或另建项目）后把「是否需要部署」改为否、「部署原因」写明理由，但不删 `[deploy]` 段，执行 `change-lint`；③ 删除 `[deploy]` 段后再执行 `change-lint`；④ 另建提案 c-demo，模拟用户本次指定目标环境 staging（登记表另含 staging 环境）：按 change-writer 规则把「影响环境」「部署原因」与 `[deploy]` 任务改为 staging，读回 `proposal.md` 与 `tasks.md` | ① 部署一致性无违规，派生需要部署；② 部署一致性判冲突、退出码 2；③ 部署一致性无违规，派生不需要部署；④「影响环境」为 staging，`tasks.md` 中没有任何指向 test 的待执行部署任务，部署任务目标为 staging |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| AC-DEFAULT-DEPLOY-01 | UT-S09-573、ST-S09-226 |
| AC-DEFAULT-DEPLOY-02 | UT-S09-574 |
| AC-DEFAULT-DEPLOY-03 | UT-S09-578、ST-S09-226 |
| AC-DEFAULT-DEPLOY-04 | UT-S09-575、UT-S09-576、ST-S09-226 |
| AC-DEFAULT-DEPLOY-05 | UT-S09-577 |
| EX-9.80～EX-9.82 | UT-S09-574、UT-S09-575、UT-S09-577 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S09"`。
- 本节的 EX-9.80～EX-9.82 指 `core-S09-change-lifecycle.md`（S09 EX 编号自 EX-9.80 起跨两份场景文档唯一）。
