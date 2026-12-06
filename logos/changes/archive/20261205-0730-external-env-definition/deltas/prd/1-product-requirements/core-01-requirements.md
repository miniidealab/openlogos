## ADDED — 外部环境定义需求（external-env-definition）

> 来源：Team 需求池 openlogos #34「支持外部提供的环境定义与『把提案分支合入版本分支』，配合团队版本化发布」的第 1 项（决策 C00、C02～C08）。规则权威见功能规格 §2.130 与 `spec/environments.md` §17。本补充新增一个可选输入；不提供外部定义时，全部命令的行为不变。

### 场景定义

- **触发条件**：RunLogos Team 改为按版本发布，环境由 Team 定义，部署与冒烟由 Team 绑定的执行机在版本分支上执行；部署脚本、参数、冒烟用例仍从仓库读取，门禁由 Team 判定。执行机需要让 OpenLogos CLI 按 Team 的环境定义部署与冒烟，而不改写工作区里的登记表。
- **用户价值**：
  - 执行机只需提供一份外部定义文件，CLI 的全部环境相关命令就按 Team 的定义工作，版本分支不出现与提案无关的改动。
  - 仓库作者的部署脚本、参数、模块归属与本地自用环境不受影响。
  - 每次按外部定义部署都可追溯：来源、文件摘要与目标指纹都有记录。
- **不变的部分**：
  - 不提供外部定义时，全部命令的行为与输出不变。
  - 使用仓库登记表的本地流程，门禁照旧，不放松。
  - OpenLogos CLI 不依赖 Team，可以独立使用。
- **主路径**：执行机设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 指向外部定义文件 → `openlogos env list` 显示合并后的环境与来源 → `openlogos deploy --env <id>` 按合并后的定义部署，账本写明来源 → `openlogos smoke --env <id>` 冒烟。

### 验收条件

以下「外部定义」指 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 所指的 JSON 文件；「仓库登记表」指 `logos/environments.yaml`。

#### AC-ENV-EXT-01：按环境 id 合并

- **GIVEN** 仓库登记表有 `test`（带部署配置）与 `prod`（带部署配置与门禁）；外部定义有 `prod`（新的 health、版本地址与密钥名）与仓库没有的 `staging`
- **WHEN** 运行 `openlogos env list --format json` 与 `openlogos env show <id> --format json`
- **THEN** 列表中 `test` 来源为 repo，`prod` 来源为 merged，`staging` 来源为 external，data 带外部文件的路径、摘要与来源说明；详情中 `prod` 的 health、版本地址与密钥名取外部、部署配置取仓库，`staging` 没有部署配置

#### AC-ENV-EXT-02：外部定义覆盖的环境不执行仓库门禁

- **GIVEN** 仓库登记表的 `prod` 配置了 `require_release_pass: true`，外部定义覆盖 `prod`
- **WHEN** 对同一个已提交版本运行 `openlogos deploy --env prod --channel version --ref HEAD --dry-run`
- **THEN** 不报 `DEPLOY_RELEASE_UNVERIFIED`；不设外部定义时同一命令照旧报 `DEPLOY_RELEASE_UNVERIFIED`

#### AC-ENV-EXT-03：外部定义不得携带部署配置与门禁

- **GIVEN** 外部定义的某个环境写了 `deploy`、`promote_from`、`require_approval`、`require_release_pass`、`manual_acceptance` 之一，或顶层写了 `proposal_default_env`
- **WHEN** 运行 `openlogos env check --format json`
- **THEN** `data.errors[]` 报 `ENV_FIELD_INVALID`，`source` 为 external，退出码 1；`deploy` 等命令报 `ENV_REGISTRY_INVALID` 并拒绝执行

#### AC-ENV-EXT-04：外部定义无法加载时拒绝执行

- **GIVEN** 变量指向相对路径、不存在的文件或损坏的 JSON
- **WHEN** 运行 `env list`、`env check`、`deploy`、`approve` 等读环境的命令
- **THEN** 错误信封的 `error.code` 为 `ENV_EXTERNAL_INVALID`，退出码 1，零副作用；`status` 不崩溃，`environment_registry_error.code` 为 `ENV_EXTERNAL_INVALID`

#### AC-ENV-EXT-05：模块归属不被外部别名改写

- **GIVEN** 多模块项目中，模块声明用仓库别名 `preview` 指向 `staging`；外部定义删去该别名，或把它转给 `prod`
- **WHEN** 查看模块的环境归属并部署
- **THEN** 模块仍归属 `staging`，部署选择的目标模块不变，原声明不失效

#### AC-ENV-EXT-06：脱敏不被削弱

- **GIVEN** 仓库条目声明了密钥名 `A`，外部定义只写了 `B`；部署脚本输出 `A` 与 `B` 的固定占位值
- **WHEN** 执行部署
- **THEN** 部署日志、终端回显与 JSON 尾部中两者都被遮盖

#### AC-ENV-EXT-07：来源以首次受理时为准

- **GIVEN** 按外部定义发起 agent 方式部署后改动外部文件，或 CI 方式发起后不设外部定义再补记；以及 `deploy-done` 直接登记外部环境
- **WHEN** 完成补记或登记
- **THEN** 账本记录的 `environment_source`、`external_sha256`、`external_target_sha256` 是首次受理（或该次登记）时的值

#### AC-ENV-EXT-08：账本记录按来源与目标互认

- **GIVEN** 同一账本中交替使用同 id 的仓库定义与外部定义；以及外部定义先把 `staging` 指向目标 A 并部署 A1，再改指目标 B（目标指纹不同）
- **WHEN** 检查本地审批、晋级证据与回滚候选
- **THEN** 外部部署不消耗本地审批，也不作为仓库定义的晋级证据；B 首次部署后没有回滚候选，第二次部署后只能回到 B1；只改显示名或说明不开启新历史

#### AC-ENV-EXT-09：AI 指令中的硬红线

- **GIVEN** launched 项目
- **WHEN** 运行 `openlogos init` 或 `sync`
- **THEN** 生成的 AGENTS.md / CLAUDE.md 两档授权语义中含「AI 不得设置或提供外部环境定义」的硬红线（中英文），位于既有硬红线之后

#### AC-ENV-EXT-10：进入本机全局安装态

- **WHEN** 本提案部署到本机 test 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.50`，与部署回执、源码候选版本一致；全局 CLI 在一次性项目中完成 AC-ENV-EXT-01、02、04 的合并、门禁与拒绝

### 追溯

- 功能规格：§2.130。
- 场景：`core-S41-environment-registry.md`「外部环境定义（external-env-definition）」、`core-S08-sync-ai-tools.md`「生成指令中的外部环境定义硬红线（external-env-definition）」。
- 规范：`spec/environments.md` §17、`spec/cli-json-output.md`「外部环境定义（external-env-definition）」、`spec/agents-md.md`「两档授权语义的『外部环境定义』硬红线条目」、`spec/change-management.md`「外部环境定义硬红线」。
- 测试：`core-S41-test-cases.md`「外部环境定义测试（external-env-definition）」、`core-S08-test-cases.md`「生成指令『外部环境定义』硬红线测试用例（external-env-definition）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.50 外部环境定义安装态 smoke（SMOKE-core-464～465）」。
