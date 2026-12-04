## MODIFIED — 2.93.1 登记表

- 项目可在 `logos/environments.yaml` 登记环境：`schema_version: 1` 与 `environments` 数组，每项含 `id`（必填，`^[a-z0-9][a-z0-9-]*$`）、`name`（必填）、`tier`（必填，`dev | test | staging | prod`）、`aliases`、`description`、`health`、`version`、`secrets`（只写环境变量名）。id 与 alias 不区分大小写全局唯一。
- 文件不存在表示未启用环境管理，环境相关命令与 `openlogos change` 脚手架的既有行为不变（英文「Deployment Impact」解析自 0.16.45 起生效，与是否启用环境管理无关，见 §2.125.3）；文件存在但非法时相关命令 fail-closed（`ENV_REGISTRY_INVALID`），`status` 不崩溃并输出 `environment_registry_error`。
- 未知字段只警告（`ENV_UNKNOWN_FIELD`）。环境项可选的 `deploy` 字段声明部署执行方式（来源变更 environment-deploy，§2.94）：只允许引用仓库内脚本与 CI 工作流、不承载命令字符串（D13），由 `env check` 与 `deploy` 校验，非法时按登记表非法处理。
- 环境项可选的 `promote_from`（上游环境 id）与 `require_approval`（布尔）声明晋级顺序与审批门禁（来源变更 environment-promotion-approval，§2.95）：只在配置了 `deploy` 的环境上合法；`promote_from` 只接受登记表中已存在的环境 id（不接受 alias），不得指向自身，各环境之间不得成环；两个字段须以普通键名书写（不得用 YAML 转义等写法，否则 CLI 认定的门禁可能逃过 guard 识别）；非法时 `env check` 与 `deploy` 以 `ENV_FIELD_INVALID` / `ENV_REGISTRY_INVALID` 拒绝。
- 登记表由 deployment-designer 按部署方案产出，RunLogos 或人可直接编辑；它属于 `guard.exempt` 内置默认，修改不需立案（决策 C07）。例外：只要任一环境配置了 `promote_from` 或 `require_approval`，该文件就是门禁策略来源，不再适用默认豁免或 `guard.exempt`、不以活跃提案放行，AI 对它的直接修改与删除须经宿主原生审批由人批准（来源变更 environment-promotion-approval，决策 C11，§2.95.5）。`openlogos init` 不默认生成该文件。
- `deployment_gates.<module>.environments` 保留原语义，登记表存在时由 `env check` 校验其引用均已登记。
- 登记表顶层可选的 `proposal_default_env: <环境 id>` 声明**提案默认部署环境**（来源变更 proposal-default-environment，决策 C01、C05）：必须为字符串且等于登记表中某个环境的 `id`（不接受 alias，大小写须一致），非法时 `env check` 以 `ENV_FIELD_INVALID`（`field=proposal_default_env`）报告、登记表按非法处理。对所指环境的其他配置不加限制：所指环境可以未配置 `deploy`，也可以配置 `promote_from` / `require_approval`，部署时照常经过既有晋级与审批检查。缺省或 `null` 表示未配置：`env` 命令的输出与 `openlogos change` 写出的两份脚手架与此前相同（AC-DEFAULT-DEPLOY-02）；英文「Deployment Impact」解析的变化与本字段无关，未配置时同样生效，`status` 中已有英文提案的 `deployment_decision_source`、`smoke_required` 可能随之变化（§2.125.3、AC-DEFAULT-DEPLOY-05）。
- **对提案的作用**（决策 C02、C07，D15；自 default-deploy-env-and-spec-debt 起由 D16 修订，§2.125）：change-writer 经 `env list --format json` 取得默认环境，再经 `env show <id> --format json` 取得其实际部署引用与 `current_ref`，不解析登记表原文。配置了该字段（按模块区分启用时该环境属于提案模块）的项目，新提案默认需要部署到该环境，纯文档、纯规格类提案也不例外；用户在本次需求中明确说「这次不部署」或指定其他目标环境时按用户原话（`source: user`，不部署的理由写入「部署原因」），change-writer 自己的判断不构成覆盖。没有覆盖时以该环境为部署目标（`source: policy`），不再逐案询问目标环境；部署方式、回滚与 smoke 证据仍逐项判断，只有已合并部署方案、登记表 `deploy`、账本 `current_ref`（仅对配置了 `deploy` 的环境作为 CLI 回滚依据）与 smoke 命令配置覆盖实际情况时才免问，缺项合并一次提问。`openlogos change` 写脚手架时据此预填「部署影响」与 `[deploy]` 段（§2.125.1）。默认值不构成部署执行或发布授权。
- **修改方式**（决策 C03、C08）：`proposal_default_env` 不受 guard 保护，登记表照旧适用内置默认豁免，人或 RunLogos 可直接编辑、不需立案；它不改变已配置门禁时登记表的既有保护（environment-promotion-approval 决策 C11）。AI（deployment-designer、change-writer）不得自行写入、修改或删除该字段，只在用户明确指定环境时写入。

## ADDED — 2.125 提案默认环境即默认部署与规格欠账（default-deploy-env-and-spec-debt）

> 来源：Team 需求池 openlogos #28、#29（决策 C01～C11）。需求「提案默认环境即默认部署与规格欠账需求」AC-DEFAULT-DEPLOY-01～07。决策 D16 取代 D15 中「只决定部署到哪里、不决定是否部署」一条；本节修订 §2.93.1「对提案的作用」。

### 2.125.1 脚手架预填（`openlogos change`）

- 写 `proposal.md` 与 `tasks.md` 之前，按提案模块读取**适用的提案默认环境**：登记表存在且合法、配置了 `proposal_default_env`；按模块区分（`spec/environments.md` §14）启用时，该环境须属于提案模块的环境集合。任一不满足即「无适用默认环境」。
- 有适用默认环境 `<id>` 时：
  - `proposal.md`「部署影响」预填：中文「是否需要部署：是」「影响环境：<id>」，「部署原因」为带 `<id>` 的占位说明（提示：已配置提案默认环境，默认部署；本次不部署时改为「否」并写明理由）；英文「Deployment required: yes」「Affected environments: <id>」与对应占位。其余字段与既有模板相同。
  - `tasks.md` 在 `## [code]` 之后写出 `## [deploy]` 段与一条任务：按已合并部署方案部署到 `<id>`（中英文各一套措辞）。
- 无适用默认环境时两份模板与本版之前**逐字相同**；登记表非法不使 `change` 失败（由既有命令按 fail-closed 处理）。
- 实现：`cli/src/commands/change.ts` 读取登记表与模块归属后，把 `<id>` 或 null 传给 `cli/src/i18n.ts` 的 `proposalTemplate` / `tasksTemplate`。

### 2.125.2 部署决定的优先顺序（change-writer）

各模式（含 `--auto`）相同：

1. 用户在本次需求中明确说了目标环境或「这次不部署」：按用户原话（`source: user`）；「这次不部署」时把用户给出的理由写进「部署原因」，最终 `proposal.md` 为「否」、`tasks.md` 移除预填的 `[deploy]` 段；改选其他目标环境时，同步改写「影响环境」、「部署原因」与 `[deploy]` 段中任务的目标环境，不得留下指向默认环境的待执行部署任务（部署一致性检查只比较部署开关与 `[deploy]` 段是否存在，不比较目标环境），并对选定环境逐项核对部署依据。
2. 没有用户明确覆盖、有适用默认环境：默认需要部署到该环境（`source: policy`），纯文档、纯规格类提案也不例外。
3. change-writer 自己认为不需要部署（如只改文档）不构成覆盖：沿用第 2 步，不生成待用户确认的问题、不阻塞批准方案。
4. 无适用默认环境：按变更内容判断是否部署，与本版之前相同。

部署方式、回滚、smoke 证据与发布授权的依据核对不变（§2.93.1）；默认部署不构成部署执行授权或公开发布授权。

### 2.125.3 部署决定解析支持英文

- 流程派生与 change-lint L5 共用的部署决定解析（`cli/src/lib/proposal-lifecycle.ts` `parseProposalDeploymentDecision`）在中文「部署影响」之外，识别英文章节 `## Deployment Impact` 与字段 `Deployment required`、`Smoke required`、`Deployment reason`：取值 `yes` / `no`（大小写不敏感，允许括注），字段重复或取值不合法时与中文同样视为不可解析。字段名与取值约定复用 `cli/src/lib/plan-package-contract.ts` 的双语约定。中文行为逐字不变。
- 两种语言下：是 / yes + 非空 `[deploy]` → 需要部署、无冲突；否 / no + 无 `[deploy]` → 不需要部署、无冲突；否 / no + 非空 `[deploy]` → `deployment_decision_conflict`，由既有一致性门（L5）阻断。
- **兼容性变化**：升级前已存在的英文提案中明确填写的部署与冒烟决定自本版起生效，与是否配置提案默认环境无关。此前读不到英文声明，有 `[deploy]` 任务时回退为「需要部署」（来源 tasks）并取模块默认的冒烟要求；本版起按提案字段，例如已通过 verify、`[deploy]` 任务已勾选、`Smoke required: no` 的提案写入 `DEPLOY_DONE` 后 `proposal_step` 为 `deploy-done` 而非 `ready-to-smoke`，归档门不再要求冒烟；`status` 输出中该提案的 `deployment_decision_source` 与 `smoke_required` 随之变化。写入 CHANGELOG 接入提示。

### 2.125.4 `VERIFY_PROPOSAL_BUSY` 登记

`openlogos verify` 的免计次运行（环境预检失败、用例分层错误；来源变更 verify-precheck-not-loop-iter，0.16.36）需要持有模块事务锁；等待超时时以 `VERIFY_PROPOSAL_BUSY` 退出（错误 envelope `details.retryable: true`，验收历史记一条 `outcome: aborted`、`error_code: VERIFY_PROPOSAL_BUSY`），不计入活跃提案的修复迭代、不写本次的 `VERIFY_PASS` / `VERIFY_FAIL`；共用验收报告可能已被本次预检报告覆盖，不保证原样（取锁在写报告之后）。行为自 0.16.36 起已存在，本提案只把它登记进 `spec/cli-json-output.md` 的 verify 错误码。

### 2.125.5 S09 场景 EX 编号规则

- S09 的异常编号 EX-9.N 在 `core-S09-change-lifecycle.md` 与 `core-S09-change-management.md` 之间**唯一**：新编号取两份文档合计的最大值 + 1（本提案起为 EX-9.80）。两份文档开头附近的小节写明该规则（lifecycle：「proposal_step 判定来源（flow-derive）」；management：「参与方」）。
- 既有的 23 个重复编号（EX-9.37～9.50、EX-9.66～9.74）不重新编号；测试用例文档中引用它们而未写明场景文档的，在所在章节导语补一句「本节引用的 EX-9.x 指 `<场景文档>`」，不改用例表格行。验收：以同一编号集合扫描 `logos/resources/test/` 全部测试用例文档（含 `smoke/`），引用所在行或所在章节未写明场景文档的为零。

### 2.125.6 配套发布条件（RunLogos）

RunLogos 环境管理面板保存默认环境前的确认文案（`src/renderer/i18n/locales/zh.json`、`src/renderer/components/environment-panel.js` 中「不决定提案是否需要部署：纯文档、纯规格类提案仍判为无需部署」）须同期改为新语义，由 RunLogos 侧立项交付；本节只记录版本依赖。已按旧提示配置默认环境的项目：升级后新建提案默认部署到该环境，已有提案不会因默认环境被改为需要部署；删除 `proposal_default_env` 即恢复逐案判断。

### 2.125.7 实现映射与追溯

| 规则 | 位置 |
|---|---|
| 2.125.1 | `cli/src/commands/change.ts`、`cli/src/i18n.ts`（`proposalTemplate`、`tasksTemplate`） |
| 2.125.2 | `skills/change-writer/SKILL.md`「部署决定与提案默认部署环境」、`skills/deployment-designer/SKILL.md`「提案默认部署环境」 |
| 2.125.3 | `cli/src/lib/proposal-lifecycle.ts`（部署决定解析） |
| 2.125.4 | `spec/cli-json-output.md`（verify 错误码） |
| 2.125.5 | 两份 S09 场景文档与测试用例文档的章节导语 |

- 决策：D16（新）、D15（superseded by D16）、D04（例外段修订）。
- 需求：AC-DEFAULT-DEPLOY-01～07。
- 场景：`core-S09-change-lifecycle.md`「S09 提案脚手架按提案默认环境预填部署影响（default-deploy-env-and-spec-debt）」；`core-S41-environment-registry.md`「提案默认部署环境」。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.45 本机测试环境发布（default-deploy-env-and-spec-debt）」。
