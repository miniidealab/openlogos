# 变更提案：default-deploy-env-and-spec-debt

> module: core | created: 2026-12-04
> 来源需求：openlogos #28 v0；openlogos #29 v0

## 变更原因
来源：Team 需求池 openlogos #28（「提案默认」环境的语义修订）与 #29（规格欠账：VERIFY_PROPOSAL_BUSY 未登记、S09 场景异常编号重复）。用户 2026-12-04 决定两条合成一个提案（C01）。

**#28**：用户 2026-11-21 明确，RunLogos 环境管理里的「提案默认」（环境登记表顶层 `proposal_default_env`）就是「新提案默认要部署到该环境」。现行规则与此相反：
- 决策 D15（`logos/resources/decisions/core-D15-proposal-default-environment.md`）规定它「只决定部署到哪里，不决定提案是否需要部署」，并在备选方案中否决了「默认值同时决定是否部署」。
- change-writer 技能「部署决定与提案默认部署环境」第 1 步：「先判断是否需要部署：按变更内容判断，默认值不参与。纯文档、纯规格类变更仍判为无需部署。」
- `spec/environments.md` §13、deployment-designer 技能、功能规格 §2.93.1 同口径。
- `openlogos change` 写出的提案脚手架「部署影响」一律是「是否需要部署：是 / 否」，不看登记表。

后果：enterprise-knowledge-base 提案按「功能提案不单独部署」惯例被判为不部署，配置的提案默认环境没有生效。

**#29**：
1. `cli/src/commands/verify.ts:2692` 在免计次运行拿不到模块事务锁时返回 `VERIFY_PROPOSAL_BUSY`（`retryable: true`，历史记一条 aborted；0.16.36 / Team #11 评审 code-r2 后新增），`spec/cli-json-output.md` 全文没有这个错误码，宿主无法按规范识别和重试。
2. S09 两份场景文档 `core-S09-change-lifecycle.md` 与 `core-S09-change-management.md` 之间有 23 个异常编号重复（EX-9.37～9.50、EX-9.66～9.74；各自文件内不重复）。两份文档分别从各自的最大值往后取号，没有约定 S09 的 EX 编号跨文档唯一；测试用例文档按编号引用时有歧义。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 登记表读取：`cli/src/lib/environments.ts` 已解析 `proposalDefaultEnv`（含合法性校验），按模块区分（`spec/environments.md` §14）的归属判断已有实现。脚手架预填复用它们，不新写解析。
  - 部署一致性：change-lint L5 与流程派生共用 `cli/src/lib/proposal-lifecycle.ts` 的部署决定解析（`parseProposalDeploymentDecision`），但它只认中文「部署影响」与中文是 / 否（第 878、909～916 行）；英文提案（`## Deployment Impact`）解析不到时，非空 `[deploy]` 任务会直接派生为需要部署且不报冲突（评审 proposal-r1 F1）。本提案把解析扩展到英文章节与字段，复用 `cli/src/lib/plan-package-contract.ts` 已有的双语字段约定（第 207～220 行），不另立一套；L5 规则本身不变（C09）。
  - 不部署的理由：「部署影响」已有必填的「部署原因」一行，选择不部署时把理由写在这里，不新增字段。
  - 决策记录：沿用 S38 决策记录通道（`deltas/decisions/` + merge-executor 取号）新立决策并把 D15 标为 superseded，不删旧记录。
  - #29 的 EX 编号：采用「定规则 + 消歧」而不是重新编号（C03），不触动已有编号与历史部署章节。
- 为什么不能更小：只改技能不改脚手架，人工或 driver 写提案时仍从「是 / 否」开始，容易沿用旧惯例判不部署；只改脚手架不改 D15 与技能，规则与行为冲突；不补规范里的 BUSY 错误码，宿主仍只能靠文本判断。
- 本提案主动砍掉的：
  - 不改 change-lint：不新增「配置了默认环境却选不部署」的检查；理由由「部署原因」承载，是否部署仍在批准方案时由人判断。
  - 不重新编号 S09 已有的 23 个重复 EX（C03）：只定今后的取号规则，并在有歧义的引用处补文档名。
  - 不改登记表结构与 `env` 命令：`proposal_default_env` 字段、校验与 `env list` 输出不变。
  - 本仓不改 RunLogos 代码：driver 派活使用 change-writer 技能与 CLI 脚手架，随本提案生效；RunLogos 环境面板的确认文案仍写着旧语义，作为配套发布条件由 RunLogos 侧另行交付（C11）。

## 变更类型
需求级（修订提案默认环境的语义：新立决策取代 D15，change-writer / deployment-designer 的部署判断规则与 `openlogos change` 脚手架随之变化；补登记一个既有错误码；定 S09 场景 EX 编号规则）

## 变更范围
- 影响的需求文档：`core-01-requirements.md` — 新增「提案默认环境即默认部署（default-deploy-env-and-spec-debt）」需求与验收条件；修改既有 proposal-default-environment 验收条件中「不决定是否部署」的表述
- 影响的功能规格：`core-01-feature-specs.md` — 修改 §2.93.1（`proposal_default_env` 语义）；新增 §2.125「提案默认环境即默认部署与规格欠账」：脚手架预填、change-writer 判断规则与不部署的确认方式、`VERIFY_PROPOSAL_BUSY` 登记、S09 EX 编号规则
- 影响的业务场景：`core-S09-change-lifecycle.md`、`core-S09-change-management.md` — 两份文档开头增加「S09 EX 编号跨两份文档唯一，新编号取两份合计最大值 + 1」的规则说明；`openlogos change` 建立提案的场景小节补充脚手架按登记表预填「部署影响」
- 影响的业务场景（续）：`core-S41-environment-registry.md`「提案默认部署环境（proposal-default-environment）」第 1～2 步改为「未被本次用户指令覆盖时，配置了默认环境即默认部署」（评审 proposal-r1 F3）
- 影响的决策记录：新增 `deltas/decisions/core-DXX-proposal-default-env-means-deploy.md`（编号由 merge-executor 分配，预期 D16）；修改 `core-D15-proposal-default-environment.md` 状态为 `superseded by D16`；修改 `core-D04-deployment-plan-user-decision.md`「例外：提案默认部署环境」一段，把「默认值不决定是否需要部署」改为指向 D16（D04 状态保持 accepted，评审 proposal-r1 F3）
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的方法论规范：`spec/environments.md` §13（语义改为「新提案默认部署到该环境」）；`spec/cli-json-output.md`（verify 错误码登记 `VERIFY_PROPOSAL_BUSY`）；`spec/change-management.md` 如有部署判断表述同步
- 影响的技能：`skills/change-writer/SKILL.md` 与 `SKILL.en.md`「部署决定与提案默认部署环境」；`skills/deployment-designer/SKILL.md`「提案默认部署环境」；插件副本随包同步
- 影响的测试规格：
  - S09 测试用例：脚手架预填（中英文、按模块区分、登记表缺失或非法时不预填）；部署决定解析的中英文三种结果（接受默认、明确不部署并移除任务、明确不部署但残留预填任务被一致性门阻断）；change-writer 技能文本的优先顺序（显式不部署 + 自动模式、无覆盖指令 + 自动模式）
  - S41 测试用例：UT-S41-22 的预期由「默认值不决定是否部署」改为新语义，其余断言（部署方式、回滚、smoke、公开发布授权的独立检查、不得写入该字段）保留；对应自动测试 `cli/test/s41-proposal-default-env.test.ts` 同步
  - 重复 EX 引用消歧（C03）：以 23 个重复编号扫描 `logos/resources/test/` 全部测试用例文档（含 `smoke/`）中未注明场景文档的引用——按章节判断（所在行或所在章节已写明场景文档即视为已消歧）后，需补导语的是 5 个章节：S09「S09 已合并提案的增量修正测试」「S09 merge 增量修正失败的报告文案测试」（均指 lifecycle）、S13「S13 分层验收的开启与自检测试（layered-status-enable）」（ST-S13-73 的 EX-9.45 指 management）、smoke 0.15.20 与 0.16.15 两节（均指 lifecycle）；S24 第十五节导语已写明 `core-S09-change-lifecycle.md`，无需改动。说明写在这些章节不含用例行的小节（「追溯与覆盖」「自动化与证据要求」），避免把既有用例（含旧 SMOKE 用例）计入本提案的变更测试集合
  - 安装态 smoke
- 影响的部署方案：`core-01-deployment-plan.md` — 新增 0.16.45 本机测试环境发布
- 影响的代码：`cli/src/i18n.ts`（`proposalTemplate` / `tasksTemplate` 接受默认环境，中英文）、`cli/src/commands/change.ts`（读取登记表与提案模块的默认环境后传入模板）、`cli/src/lib/proposal-lifecycle.ts`（部署决定解析支持英文章节与字段）；`cli/test/s41-proposal-default-env.test.ts`；升版与 CHANGELOG；安装态 smoke runner
- 配套变更（不在本仓实现，C11）：RunLogos 环境管理面板保存默认环境前的确认文案（`runlogos/src/renderer/i18n/locales/zh.json:1807`、`environment-panel.js:2053、2075` 的「不决定提案是否需要部署：纯文档、纯规格类提案仍判为无需部署」）改为新语义

## 部署影响
- 是否需要部署：是
- 部署原因：`openlogos change` 脚手架、change-writer / deployment-designer 技能与随包规范都由全局安装的 CLI 分发，升版安装后新提案才按新语义生成；本仓登记表配置了提案默认环境 test，按新语义也默认部署
- 影响环境：test（本机全局，登记表 proposal_default_env）
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（`openlogos deploy --env test --rollback` 回到部署前 `previous_ref`）
- 是否需要 smoke：是

## UI/UX 变更声明

```yaml
ui_impact: false            # 本次是否触及界面（GUI 项目才有意义）
design_system_mode: generated   # generated | fallback（fallback 时须填 design_system_fallback_reason）
design_system_fallback_reason: ""
pages: []                   # 每项 {id, prototype: core-NN-<slug>.html, description}
```

## 决策澄清

```yaml
schema: openlogos/clarification@1
mode: adaptive
status: complete
impacts:
  data:
    status: none
    reason: "不改登记表结构与任何结果文件、账本；脚手架只影响新建提案的 proposal.md / tasks.md 初始内容"
  compatibility:
    status: required
    reason: "两处行为变化（评审 proposal-r2 F1）：① 配置了 proposal_default_env 的项目，新建提案由「默认不部署、按内容判断」改为「默认部署到该环境」，D15 被取代；脚手架预填只影响升级后新建的提案，已有提案与未配置该字段的项目不受这一条影响。② 部署决定解析支持英文后（C09），升级前已存在的英文提案（`## Deployment Impact`）中明确填写的部署与冒烟决定也开始生效：此前这些声明读不到，有 [deploy] 任务时回退为「需要部署」并取模块默认的冒烟要求；升级后改按提案自己写的 yes / no，例如写了 Smoke required: no 的提案部署后不再进入 ready-to-smoke、归档门不再要求冒烟。与是否配置默认环境无关，中文提案不变"
  security_privacy:
    status: none
    reason: "不新增网络访问与凭据"
  public_release:
    status: none
    reason: "只部署到本机 test 环境，不 npm publish、不打 tag；默认部署不构成公开发布授权（D15 的授权边界保留）"
  external_commitment:
    status: none
    reason: "VERIFY_PROPOSAL_BUSY 是 0.16.36 起既有的输出，本次只补登记，不改行为"
decisions:
  - id: C01
    category: product
    source: user
    choice: "#28 与 #29 合成一个提案"
    reason: "用户 2026-12-04 决定"
  - id: C02
    category: product
    source: user
    choice: "配置了 proposal_default_env（且该环境属于提案模块）的项目，新提案一律默认需要部署到该环境，纯文档、纯规格类提案也不例外（选项 A）；不部署必须显式声明并在「部署原因」写明理由"
    reason: "用户 2026-12-04 选择 A：规则单一，例外必须写出理由"
  - id: C03
    category: product
    source: user
    choice: "#29 的 S09 EX 编号「定规则，不改旧编号」：规定 S09 的 EX 编号跨 core-S09-change-lifecycle.md 与 core-S09-change-management.md 唯一，新编号取两份文档合计最大值 + 1（下一个为 EX-9.80），在两份文档开头注明；已有 23 个重复不重新编号，只在测试用例文档中有歧义的引用处补上所在场景文档名。消歧范围以 23 个重复编号扫描 logos/resources/test/ 全部测试用例文档（含 smoke/），所在章节导语或该行已写明场景文档名的视为已消歧；未写明的在所在章节补一条导语注明对应的场景文档（如 S13 的 ST-S13-73 所在节注明 EX-9.45 指 core-S09-change-management.md，smoke 第 1913 行所在节注明 EX-9.47 指 core-S09-change-lifecycle.md），不改用例表格行，避免把既有用例记为已修改；历史部署章节与全部旧编号保留；验收以同一编号集合复扫，剩余未消歧引用为零（评审 proposal-r1 F5）"
    reason: "用户 2026-12-04 选择；改动小，不改写历史部署章节。消歧写在章节导语而非用例行：修改用例行会让 S13、smoke 等既有用例进入本提案的变更测试集合、需重新执行（旧 smoke runner 已不适用），而消歧只需让读者能定位，不需要改变用例本身"
  - id: C04
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），按通用方案 scripts/deploy-local.mjs 本机全局安装 0.16.45；回滚以部署后 data.previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 取证"
    reason: "env show test：current_ref 22e28c20（0.16.44）非 null，deploy.mode=script；smoke 有默认 dispatcher；四项均有已合并依据"
unresolved: []
defaults:
  - id: C05
    category: compatibility
    choice: "部署决定的优先顺序（各模式含 --auto 相同，评审 proposal-r1 F2）：① 用户在本次需求中明确说了目标环境或「这次不部署」：按用户原话记 source: user，「这次不部署」时把用户给出的理由写进「部署原因」，并同步最终 proposal（是否需要部署：否）与 tasks（移除预填的 [deploy] 段）；② 没有用户明确覆盖时，配置了适用的提案默认环境即默认部署到该环境（source: policy）；③ change-writer 自己认为本次不需要部署（如只改文档）不构成覆盖，直接沿用默认值，不进入 unresolved、不阻塞批准方案；部署方式、回滚、smoke 证据或发布授权真正缺依据时，照既有澄清流程处理。技能文本以「显式不部署 + 自动模式」（按 ① 不部署）与「无覆盖指令 + 自动模式」（按 ② 部署）两例写明"
    reason: "与 change-writer 现有「用户指定优先于登记表默认值」的顺序一致；AI 偏好放进 unresolved 会在 tasks 生成前卡住队列、在 RunLogos 自动门处停住（plan-decision-hold），且与 C02「例外由人决定」不符"
  - id: C06
    category: compatibility
    choice: "openlogos change 写脚手架时按提案模块读取有效的提案默认环境（登记表合法、配置了 proposal_default_env、按模块区分启用时该环境属于提案模块）：proposal.md「部署影响」预填「是否需要部署：是」「影响环境：<环境 id>」，「部署原因」给出带默认环境 id 的占位说明（提示不部署时改为「否」并写明理由）；tasks.md 写出 `## [deploy]` 段与一条部署到该环境的任务；英文模板（`## Deployment Impact`）同样预填（Deployment required: yes、Affected environments: <环境 id>）。登记表不存在、非法、未配置该字段或该环境不属于提案模块时，两份模板逐字不变"
    reason: "让人工与 driver 写提案时从「默认部署」出发；非法登记表不在脚手架阶段报错，由既有命令按 fail-closed 处理"
  - id: C09
    category: compatibility
    choice: "部署决定解析（cli/src/lib/proposal-lifecycle.ts parseProposalDeploymentDecision，流程派生与 change-lint L5 共用）支持英文章节 `## Deployment Impact` 与字段 Deployment required / Smoke required / Deployment reason（取值 yes / no，大小写不敏感，允许括注），复用 plan-package-contract.ts 的双语字段约定；中文行为逐字不变。中英文各验收三种结果：接受默认（是 / yes + [deploy] 段 → 需要部署、无冲突）；明确不部署并移除任务（否 / no + 无 [deploy] → 不需要部署、无冲突）；明确不部署但残留预填任务（否 / no + 非空 [deploy] → 冲突，由既有一致性门阻断）。另加一份升级前已存在、未配置默认环境的英文提案夹具（Deployment required: yes、Smoke required: no、一条 [deploy] 任务、模块默认要求冒烟）：升级后决定来源为 proposal（此前为 tasks）、smoke_required 为 false（此前取模块默认 true）、写入 DEPLOY_DONE 后派生为 deploy-done 而非 ready-to-smoke。这是有意的兼容性变化：保留共享解析器，已有英文提案明确填写的部署与冒烟决定自升级起生效，写入 CHANGELOG 接入提示与部署方案（评审 proposal-r2 F1）"
    reason: "评审 proposal-r1 F1 实测：英文声明 no 而保留预填 [deploy] 时派生为 deployment_required=true、无冲突、来源 tasks；脚手架预填 [deploy] 后这一缺口会直接让英文项目的「不部署」失效"
  - id: C10
    category: compatibility
    choice: "同步仍然生效、与新语义相反的规格：D04「例外：提案默认部署环境」一段改为「是否部署按 D16」（D04 状态保持 accepted）；core-S41-environment-registry.md「提案默认部署环境」第 1～2 步改为按 C05 的优先顺序；UT-S41-22 只替换「默认值不决定是否部署」的预期为新语义，部署方式 / 回滚 / smoke / 公开发布授权的独立检查与「不得写入该字段」的断言保留，cli/test/s41-proposal-default-env.test.ts 同步；S41 纳入受影响场景"
    reason: "评审 proposal-r1 F3：只改 D15、S09 与两份技能，D04 第 19 行、S41 第 255 行与 UT-S41-22 仍断言旧语义，按新规则改写技能会触发旧断言"
  - id: C11
    category: compatibility
    choice: "RunLogos 环境管理面板保存默认环境前的确认文案（zh.json:1807、environment-panel.js:2053、2075「不决定提案是否需要部署：纯文档、纯规格类提案仍判为无需部署」）改为新语义，作为本提案的配套发布条件：由 RunLogos 侧另行立项交付（需求录入经用户确认），本提案在部署方案与 CHANGELOG 注明版本依赖——0.16.45 起配置了默认环境即默认部署，RunLogos 面板文案须同期更新；本仓验收 openlogos 侧「设置默认环境 → 新建纯文档提案 → 脚手架预填部署」一致，面板一侧由 RunLogos 提案验收。已按旧提示配置默认环境的项目：升级后新建提案默认部署到该环境，已有提案不会因默认环境被改为需要部署（已有英文提案中明确填写的部署与冒烟决定会开始生效，见 C09）；不希望默认部署的项目删除 proposal_default_env 即恢复逐案判断"
    reason: "评审 proposal-r1 F4：用户按旧提示设置默认环境，升级后行为与确认内容相反；面板代码在 RunLogos 仓，本提案授权范围与 guard 只覆盖 openlogos，按评审给出的「另一仓库独立交付时注明对应变更与版本依赖」处理"
  - id: C07
    category: compatibility
    choice: "新立决策（预期 D16）取代 D15：D15 用 MODIFIED 整条保留、状态改为 superseded by D16；D16 继承 D15 中仍然有效的部分——只接受环境 id、部署方式 / 回滚 / smoke 证据逐项核对、门禁照常生效、不构成部署执行或公开发布授权、AI 不得写入或修改该字段——只推翻「不决定是否部署」一条"
    reason: "S38 规定推翻旧决策用 superseded、不删除；D15 的其余约束仍然成立"
  - id: C08
    category: compatibility
    choice: "VERIFY_PROPOSAL_BUSY 登记进 spec/cli-json-output.md 的 verify 错误码：免计次运行在等待模块事务锁超时时返回，retryable: true，历史记一条 outcome aborted（error_code VERIFY_PROPOSAL_BUSY），不计入活跃提案的修复迭代、不写 VERIFY_FAIL；行为以 0.16.36 现有实现为准，本提案不改代码，以既有 s27-verify-precheck-not-loop-iter 用例为证据"
    reason: "#29 只补登记"
```

## 已确定的设计决策

- **D16（拟定，编号由 merge-executor 分配）**：配置了 `proposal_default_env` 的项目，新提案默认需要部署到该环境（取代 D15 中「只决定部署到哪里、不决定是否部署」一条）；不部署必须由人确认并写明理由。理由：用户 2026-11-21 / 2026-12-04 明确「提案默认」的含义就是新提案默认部署，D15 的「默认值不参与是否部署判断」与之相反，且已导致配置不生效（enterprise-knowledge-base）。

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S09
    reason: "openlogos change 脚手架按提案默认环境预填「部署影响」与 [deploy] 段；部署决定解析支持英文；S09 EX 编号规则；S09 测试用例中重复 EX 引用消歧"
  - id: S41
    reason: "提案默认部署环境的语义改为默认部署：S41 场景第 1～2 步与 UT-S41-22 的预期同步修订"
```

## 变更概述
本提案合并两条需求：

- **#28 提案默认环境即默认部署**：新立决策（预期 D16）取代 D15——配置了 `proposal_default_env` 且该环境属于提案模块时，新提案默认需要部署到该环境，纯文档提案也一样（C02）。优先顺序在各模式（含 `--auto`）相同：用户本次明确的目标环境或「这次不部署」优先，并同步 proposal 与 tasks；没有明确覆盖时按默认部署；AI 自己觉得不用部署不算覆盖（C05）。`openlogos change` 写脚手架时据此预填「部署影响」与 `[deploy]` 段，中英文都预填（C06）；部署决定解析补上英文章节，使英文提案的「不部署」与残留预填任务的冲突能被一致性门识别（C09）。D04 例外段、S41 场景与 UT-S41-22、change-writer 与 deployment-designer 技能、`spec/environments.md` §13 与功能规格 §2.93.1 同步（C10）。RunLogos 环境面板的确认文案作为配套发布条件由 RunLogos 侧交付（C11）。
- **#29 规格欠账**：`VERIFY_PROPOSAL_BUSY` 登记进 `spec/cli-json-output.md`（C08）；S09 两份场景文档的 EX 编号改为跨文档唯一、从 EX-9.80 起取号，已有 23 个重复不重新编号；以重复编号集合扫描全部测试用例文档（含 smoke），在未写明场景文档的引用所在章节补导语消歧，不改用例行（C03）。

升版 0.16.45 并部署到本机 test。
