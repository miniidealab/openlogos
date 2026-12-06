## ADDED — 2.130 外部环境定义（external-env-definition）

> 来源：Team 需求池 openlogos #34 第 1 项（提案决策 C00、C02～C08）。规则权威见 `spec/environments.md` §17；机器契约见 `spec/cli-json-output.md`「外部环境定义（external-env-definition）」；场景见 `core-S41-environment-registry.md`「外部环境定义（external-env-definition）」；生成指令的硬红线见 `spec/agents-md.md` 与 `core-S08-sync-ai-tools.md`。

### 2.130.1 背景

- RunLogos Team 改为按版本发布（runlogos 仓库 `logos/resources/reference/team-versioned-release-discussion.md`）：环境由 Team 定义，部署与冒烟由 Team 绑定的执行机在版本分支上执行；部署脚本、参数、冒烟用例仍从仓库读取；门禁由 Team 判定。
- CLI 此前只从仓库登记表（`logos/environments.yaml`）读环境。执行机要按 Team 的定义部署，只能改写工作区文件，既污染版本分支，又会被已配置门禁的登记表保护拦住。
- OpenLogos CLI 开源，必须能脱离 Team 使用：本能力是通用的「外部环境定义」输入，不依赖 Team。

### 2.130.2 用户可见行为

- 执行机设置环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，值为一份 JSON 外部定义文件的绝对路径（格式见 §17.3）。之后 `env`、`deploy`、`deploy-done`、`smoke`、`approve`、`accept`、`status` 等全部命令按合并后的环境工作。
- 外部定义只能写环境的 id、显示名、tier、别名、说明、health 与版本地址、密钥变量名；部署配置与门禁字段写进外部定义即判非法。
- 合并（§17.4）：
  - 两边都有的环境，治理字段取外部、部署配置取仓库，仓库上的门禁对它不生效；
  - 只在外部的环境加入，但没有部署配置；
  - 只在仓库的环境原样保留，门禁照旧；
  - 提案默认部署环境与按模块的环境归属只取仓库，外部别名改不动模块归属；
  - 部署脱敏取两份密钥名的并集。
- 外部定义非法时命令拒绝执行，不回落为只用仓库定义（§17.6）：文件读不了或格式不对报 `ENV_EXTERNAL_INVALID`；字段非法时 `env check` 逐条列出并标明来源，其余命令报 `ENV_REGISTRY_INVALID`。
- 留痕（§17.7）：`env list` / `env show` 标出每个环境的来源、外部文件摘要与目标指纹；来自外部定义的部署，其账本记录与部署报告写明来源、文件摘要与目标指纹，且以首次受理时为准。
- 账本互认（§17.8）：晋级、审批消耗、当前版本与回滚只采信来源相容的记录；同一环境 id 改指另一目标（目标指纹不同）后，从新目标的第一次部署重新建立历史。

### 2.130.3 门禁口径与防绕过

- **方案 A（决策 C00，用户选定）**：外部定义不带部署审批、晋级、发布级验收、人工验收；这些门禁由派发方在派发前把关，CLI 不接受外部凭证。使用仓库登记表、未提供外部定义的本地流程，门禁照旧、不放松。
- **防绕过（决策 C02，用户选定）**：
  - 全程留痕（§2.130.2 最后两条）；
  - `openlogos init` / `sync` 生成的 AI 指令新增硬红线：AI 在任何模式（含 `--auto`）都不得设置或提供外部环境定义，不得借此改变部署目标或绕过门禁；
  - 不改各宿主的 guard。

### 2.130.4 不变的部分

- 未设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 时，全部命令的行为与输出逐字不变。
- 仓库登记表的格式、校验与门禁规则；`deploy` 只引用仓库内受保护的脚本与工作流（§9 D13）。
- 不写入、不改写工作区内的登记表。

### 2.130.5 不在范围内

- 版本分支组装（#34 第 2 项）、执行机调度、版本流水线、权限与密钥自检（归 RunLogos Team）。
- 外部门禁凭证（方案 B）。

### 2.130.6 实现与测试位置

- 代码：`cli/src/lib/environments.ts`（外部定义读取、校验、合并、目标指纹与账本互认），`cli/src/lib/module-env-scope.ts`（模块归属先按仓库解析），`cli/src/commands/env.ts`、`deploy.ts`、`deploy-done.ts`、`approve.ts`（来源留痕与错误码），`cli/src/commands/init.ts`（生成指令硬红线）。
- 测试：`core-S41-test-cases.md`「外部环境定义测试（external-env-definition）」、`core-S08-test-cases.md`「生成指令『外部环境定义』硬红线测试用例（external-env-definition）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.50 外部环境定义安装态 smoke（SMOKE-core-464～465）」。
