## MODIFIED — S41: 环境登记与查询 > 正常：配置提案默认部署环境（来源变更 proposal-default-environment，决策 C01、C05、C06）
- **GIVEN** 登记表顶层写有 `proposal_default_env: test`，test 是已登记环境的 id
- **WHEN** 用户执行 `openlogos env check` 与 `openlogos env list --format json`
- **THEN** `env check` 无 error、无 `ENV_UNKNOWN_FIELD`；`env list` 的 data 顶层含 `proposal_default_env: "test"`，文本模式在 test 后标注「（提案默认）」；未配置该字段时 data 不含该键，`env check`、`env list`、`env show` 的输出逐字不变（唯一加法见下条：`env show` 对配置了 `deploy` 的环境输出部署配置，与是否配置本字段无关）。兼容保证限于这三个环境命令及其字段：英文提案「Deployment Impact」的解析变化与本字段无关，未配置时 `status` 中已有英文提案的部署决定字段可能变化（default-deploy-env-and-spec-debt，AC-DEFAULT-DEPLOY-05）

## MODIFIED — S41: 环境登记与查询 > 正常：需要部署的提案采用默认环境（决策 C02、C07）
- **GIVEN** 登记表配置了 `proposal_default_env: test`（按模块区分启用时 test 属于提案模块），用户在本次需求中没有指定目标环境，也没有说「这次不部署」
- **WHEN** change-writer 填写提案
- **THEN** change-writer 先读取 `openlogos env list --format json`，判定本提案默认需要部署、目标环境取 test（`source: policy`，reason 写明依据），不向用户询问目标环境，纯文档、纯规格类提案同样默认部署（default-deploy-env-and-spec-debt，D16）；再读取 `openlogos env show test --format json` 取得实际部署引用与 `current_ref`，不解析登记表原文；「影响环境」写 `test`；用户在需求中明确指定环境或「这次不部署」时按用户原话；默认值不构成部署执行或发布授权

## MODIFIED — S41: 环境登记与查询 > 非目标

- 不执行部署（`openlogos deploy`）、不提供版本通道与回滚（提案 B）；不做晋级顺序与审批门禁（提案 C）。
- 不提供 `env add` / `env remove` 写命令：登记表由 RunLogos 或人直接编辑，CLI 只读取与校验。
- 不存储或注入密钥值；不做团队共享的部署状态（决策 C02）。
- `openlogos init` 不默认生成 `logos/environments.yaml`。
- 不做按模块的提案默认部署环境（来源变更 proposal-default-environment，决策 C02）。自 default-deploy-env-and-spec-debt 起，默认值决定新提案默认需要部署（D16，取代 D15 中「不决定是否部署」一条）。
- 不在 change-lint 中校验提案「影响环境」必须是登记表 id；不为 `proposal_default_env` 增加 guard 保护（决策 C03）。

## ADDED — 提案默认环境即默认部署与规格欠账需求（default-deploy-env-and-spec-debt）

> 来源：Team 需求池 openlogos #28（「提案默认」环境的语义修订）与 #29（规格欠账：VERIFY_PROPOSAL_BUSY 未登记、S09 场景异常编号重复），决策 C01～C11。规则权威见功能规格 §2.125 与修改后的 §2.93.1；决策 D16（取代 D15 中「只决定部署到哪里、不决定是否部署」一条）。RunLogos 环境管理面板的确认文案由 RunLogos 侧配套交付（C11）。

### 场景定义

- **触发条件**：
  - 用户在环境登记表配置了 `proposal_default_env`，意图是「新提案默认要部署到该环境」；现行 D15、change-writer 技能与 `spec/environments.md` §13 却规定默认值不参与是否部署的判断，纯文档提案判为不部署，配置不生效。
  - `openlogos change` 写出的「部署影响」一律是「是 / 否」占位，不看登记表。
  - 部署决定解析只认中文「部署影响」，英文提案写的「不部署」读不到。
  - `VERIFY_PROPOSAL_BUSY` 没有写进 `spec/cli-json-output.md`；S09 两份场景文档之间有 23 个 EX 编号重复。
- **用户价值**：配置了提案默认环境的项目，新提案默认部署、不再被按惯例漏掉；不部署必须写出理由；宿主能按规范识别 BUSY 重试；S09 的 EX 引用可唯一定位。
- **主路径**：`openlogos change` 按提案模块读取默认环境 → 脚手架预填「需要部署」与 `[deploy]` 段 → change-writer 按优先顺序（用户明确指令 → 登记表默认）定稿 → 一致性门按中英文解析部署决定。

### 验收条件

#### AC-DEFAULT-DEPLOY-01：脚手架按默认环境预填
- **GIVEN** 登记表合法、配置了 `proposal_default_env: test`，且（按模块区分启用时）test 属于提案模块
- **WHEN** 执行 `openlogos change <slug>`，项目 `locale` 分别为 `zh`、`en`
- **THEN** `proposal.md`「部署影响」预填「是否需要部署：是」/「Deployment required: yes」与「影响环境：test」/「Affected environments: test」，「部署原因」为带 test 的占位说明（提示不部署时改为否并写明理由）；`tasks.md` 含 `## [deploy]` 段与一条部署到 test 的任务

#### AC-DEFAULT-DEPLOY-02：无适用默认环境时脚手架不变
- **GIVEN** 登记表不存在、非法、未配置 `proposal_default_env`，或按模块区分启用而默认环境不属于提案模块
- **WHEN** 执行 `openlogos change <slug>`
- **THEN** `proposal.md` 与 `tasks.md` 与本版之前的模板逐字相同；命令不因登记表非法而失败

#### AC-DEFAULT-DEPLOY-03：部署决定的优先顺序
- **GIVEN** 配置了适用的提案默认环境
- **WHEN** change-writer 填写提案，分别为：用户明确说「这次不部署」（含 `--auto`）；用户明确指定另一目标环境；用户没有覆盖指令（含 `--auto`）；change-writer 自己认为只改文档不必部署
- **THEN** 依次为：不部署（`source: user`，理由写入「部署原因」，最终 proposal 为否、tasks 不含 `[deploy]`）；部署到用户指定的环境（「影响环境」、「部署原因」与 `[deploy]` 任务的目标同步改为该环境，不留指向默认环境的待执行部署任务）；部署到默认环境（`source: policy`）；部署到默认环境（AI 偏好不构成覆盖，不进入待确认问题）

#### AC-DEFAULT-DEPLOY-04：中英文部署决定一致生效
- **GIVEN** 提案的「部署影响」为中文或英文（`## Deployment Impact`，字段 `Deployment required`、`Smoke required`、`Deployment reason`，取值 yes / no）
- **WHEN** 流程派生与 change-lint 读取部署决定
- **THEN** 两种语言都得到：是 + `[deploy]` → 需要部署、无冲突；否 + 无 `[deploy]` → 不需要部署、无冲突；否 + 非空 `[deploy]` → 冲突、由一致性门阻断；中文行为与本版之前逐字相同

#### AC-DEFAULT-DEPLOY-05：已有英文提案的明确决定自升级起生效
- **GIVEN** 升级前已存在、未配置默认环境的英文提案：`Deployment required: yes`、`Smoke required: no`、一条已勾选的 `[deploy]` 任务，提案已通过 verify、尚无冒烟结果，模块默认要求冒烟
- **WHEN** 升级后派生
- **THEN** 部署决定来源为 proposal、`smoke_required` 为 false；写入 `DEPLOY_DONE` 后 `proposal_step` 为 `deploy-done`（此前为 `ready-to-smoke`）

#### AC-DEFAULT-DEPLOY-06：规格欠账
- **GIVEN** 本提案合并后的规格
- **WHEN** 查阅 `spec/cli-json-output.md` 的 verify 错误码与 S09 两份场景文档
- **THEN** `VERIFY_PROPOSAL_BUSY` 已登记（`retryable: true`，历史记 aborted，不计入修复迭代、不写本次的通过或失败标记；写明共用验收报告可能已被本次预检报告覆盖、不能当作上一次验收的证据）；两份 S09 场景文档写明 EX 编号跨文档唯一、新编号取两份合计最大值 + 1；以 23 个重复编号扫描全部测试用例文档（含 smoke），未写明场景文档的引用为零

#### AC-DEFAULT-DEPLOY-07：进入本机全局安装态
- **GIVEN** 本提案部署到 test 环境（本机全局 CLI）
- **WHEN** 在一次性项目中用全局 CLI 执行
- **THEN** 安装态版本为 0.16.45；AC-DEFAULT-DEPLOY-01、02、04 的行为在安装态成立

### 非目标

- 不改登记表结构、校验与 `env` 命令输出；不改 change-lint 规则（理由由「部署原因」承载）。
- 不重新编号 S09 已有的重复 EX；不改测试用例表格行。
- 不在本仓修改 RunLogos 环境管理面板（C11，由 RunLogos 侧配套交付）。
- 默认部署不构成部署执行授权或公开发布授权。

### 追溯

- 决策：D16（新）、D15（superseded by D16）、D04（例外段修订）。
- 功能规格：§2.125、§2.93.1；规范：`spec/environments.md` §13、`spec/cli-json-output.md`。
- 场景：`core-S09-change-lifecycle.md`「S09 提案脚手架按提案默认环境预填部署影响」、`core-S41-environment-registry.md`「提案默认部署环境」。
- 测试：`core-S09-test-cases.md`「S09 提案默认环境即默认部署测试」、`core-S41-test-cases.md` UT-S41-22。
