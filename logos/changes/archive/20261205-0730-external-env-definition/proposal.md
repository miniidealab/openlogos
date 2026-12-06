# 变更提案：external-env-definition
> 来源需求：openlogos #34 v0

> module: core | created: 2026-12-05

## 变更原因
来源：Team 需求池 openlogos #34「支持外部提供的环境定义与『把提案分支合入版本分支』，配合团队版本化发布」的第 1 项「外部环境定义」。第 2 项（版本分支组装）另立提案。背景是 RunLogos Team 的版本化发布讨论稿（runlogos 仓库 `logos/resources/reference/team-versioned-release-discussion.md`，裁定 1、5、H 与第四、六、七节）：
- 环境由 Team 定义，每个产品定义预发与生产两个环境；部署与冒烟由 Team 绑定的执行机在版本分支上执行。
- 部署脚本、参数、冒烟用例仍从仓库读取。
- 门禁（发布审批、人工验收）由 Team 服务端判定，执行机与桌面端不能自行放行。
- OpenLogos CLI 开源，必须能脱离 Team 使用；不登录 Team 时 `logos/environments.yaml` 继续有效。

**现状**：环境定义只有一个来源。`cli/src/lib/environments.ts` 的 `loadEnvironmentRegistry` 只读仓库内 `logos/environments.yaml`（`ENV_REGISTRY_REL`），全部消费方都经它取环境：`env list|show|check`、`deploy`、`deploy-done`、`smoke`、`approve`、`accept`、`change`、`status`、`proposal-manual-state`。
- 执行机要按 Team 的定义部署与冒烟，现在只能改写工作区里的 `environments.yaml`。
- 这会让版本分支出现与提案无关的改动；并且登记表配置了门禁时受 guard 保护（`spec/environments.md` §9），自动流程不能改。

**用户已定的门禁口径（方案 A）**：外部定义不带部署审批、晋级、发布级验收、人工验收等门禁，由 Team 在派发前把关；CLI 不接受外部凭证。使用仓库登记表的本地流程，门禁照旧，不放松。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 登记表加载有唯一入口 `loadEnvironmentRegistry`，全部命令都经它取环境。本次在这一个入口叠加外部定义，产出合并后的同一 `RegistryLoad` 结构，消费方不改调用方式；不为各命令分别加参数。
  - 字段校验复用 §2.2 的既有规则（id、tier、alias、URL、secrets 名称），外部定义只是另一份输入，不另写一套。
  - fail-closed 口径复用 §2.2：登记表非法时 `deploy-done`、`smoke`、`deploy`、`approve` 拒绝执行，`status` 不崩溃。外部定义非法按同一口径处理。
  - 部署账本（§5）与环境视图（§7）已有记录与投影结构，来源留痕只在其中加可选字段。
  - 门禁判定函数（`isGatedEnvironment` 等）不变，只由合并规则决定合并结果中的外部环境是否携带门禁。
- 为什么不能更小：
  - 只加一个「改用另一份 yaml 文件」的开关、整份替换仓库登记表：部署脚本与参数在仓库登记表的 `deploy` 里（讨论稿：部署脚本、参数从仓库读取），整份替换会丢掉它们，也会丢掉执行机本地自用的环境。所以要按环境 id 合并：治理字段取外部，`deploy` 取仓库。
  - 只在 `deploy` 命令上加：冒烟、环境查询、`deploy-done` 都按环境解析，结论会和部署分叉。
- 本提案主动砍掉的：
  - 不做版本分支组装（#34 第 2 项），另立提案。
  - 不做执行机调度、版本流水线、权限与密钥自检：讨论稿明确归 RunLogos Team。
  - 不接受外部门禁凭证（方案 B），用户已选 A。
  - 外部定义不承载 `deploy`：部署内容必须来自仓库内受保护的脚本与工作流（§9 决策 D13），不开外部注入可执行配置的口子。
  - 不改 `proposal_default_env` 的来源：它是仓库作者对提案部署的事先决定（§13），与 Team 定义的预发、生产环境无关，仍只取仓库登记表。
  - 不写入、不改写工作区内的登记表，也不在工作区落盘合并结果。

## 变更类型
设计级 + 代码级（新增「外部环境定义」输入通道与合并规则，写入 `spec/environments.md`、功能规格与 S41 场景；扩充 `env list|show|check` 的 JSON 与部署账本记录的可选字段；修改 `cli/src/lib/environments.ts` 及消费方）

## 变更范围
- 影响的需求文档：`core-01-requirements.md` — 新增一节「外部环境定义需求（external-env-definition）」，验收条件 AC-ENV-EXT-01 起
- 影响的功能规格：`core-01-feature-specs.md` — 新增 §2.130「外部环境定义（external-env-definition）」
- 影响的业务场景：`core-S41-environment-registry.md` — 新增一节「外部环境定义（external-env-definition）」，异常分支编号 EX-41.31 起；`core-S08-sync-ai-tools.md` — 新增一节「生成指令中的外部环境定义硬红线（external-env-definition）」
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的方法论规范：
  - `spec/environments.md` — 新增 §17「外部环境定义」：输入、格式、合并规则、门禁口径（方案 A）、fail-closed、来源留痕、guard。
  - `spec/cli-json-output.md` — `env list|show|check` 的 JSON 新增来源字段，部署记录的来源留痕（新增子节，不整节替换既有表）。
  - `spec/agents-md.md` — 新增一节「两档授权语义的『外部环境定义』硬红线条目」，规定 `init` / `sync` 生成的托管段新增的硬红线（C02）。
  - `spec/change-management.md` — 新增一节「外部环境定义硬红线（external-env-definition）」，与生成指令同口径。
  - 不改 `spec/pretooluse-guard.md` 与各宿主 guard（C02 未选 guard 拦截）。
- 影响的测试规格：`core-S41-test-cases.md`（UT-S41-40 起、ST-S41-09 起）；`core-S08-test-cases.md`（UT-S08-111 起，生成指令中的硬红线）；安装态 smoke（SMOKE-core-464 起）
- 影响的部署方案：`core-01-deployment-plan.md` — 新增 0.16.50 本机测试环境发布
- 影响的代码：
  - `cli/src/lib/environments.ts`：外部定义的读取、校验与合并，`RegistryLoad` 增加来源信息。
  - `cli/src/commands/env.ts`：list / show / check 输出来源，check 校验外部定义。
  - `cli/src/commands/deploy.ts` 与部署账本写入：记录环境来源。
  - 其余消费方经同一加载入口自动生效，不改调用方式。
  - `cli/src/commands/init.ts`（托管段生成）：两档授权语义新增外部环境定义硬红线（中英文），本仓 `openlogos sync` 后 `CLAUDE.md` / `AGENTS.md` 随之更新。
  - S41 测试、升版 0.16.50 与 CHANGELOG、安装态 smoke runner。

## 部署影响
- 是否需要部署：是
- 部署原因：CLI 随全局包分发；本仓登记表配置了提案默认环境 test，按 D16 默认部署
- 影响环境：test
- 是否涉及数据迁移：否（部署账本新增的是可选字段，既有记录照常读取）
- 是否需要回滚预案：是（`openlogos deploy --env test --rollback` 回到部署前的 `previous_ref`）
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
    reason: "不改任何项目数据；部署账本只新增可选字段，既有记录照常读取"
  compatibility:
    status: none
    reason: "未提供外部定义时，全部命令的行为与输出逐字不变；外部定义是新增的可选输入，env 系列 JSON 只在提供外部定义时出现新增字段"
  security_privacy:
    status: required
    reason: "按方案 A，外部定义覆盖的环境不再执行仓库登记表的门禁（审批、晋级、发布级验收、人工验收），外部定义因此成为一条可以关掉门禁的新入口；防绕过强度已由用户在 C02 选定"
  public_release:
    status: none
    reason: "只部署到本机 test，不 npm publish、不打 tag、不发 GitHub Release"
  external_commitment:
    status: none
    reason: "外部定义的输入方式与格式是 OpenLogos 自己的开源契约（C03、C04），不依赖 Team，也不对 Team 作额外承诺；RunLogos 按契约生成文件即可"
decisions:
  - id: C01
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），按通用方案 scripts/deploy-local.mjs 本机全局安装 0.16.50；回滚以部署后 data.previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 取证"
    reason: "登记表：proposal_default_env=test，test 的 deploy.mode=script、deploy.script=scripts/deploy-local.mjs，未配置 require_approval / promote_from / require_release_pass / manual_acceptance；test 当前版本为 0.16.49 部署的 3c75da29（deploy 5b3c9fdd 回执与部署记录），可回滚；smoke 有默认 dispatcher scripts/run-smoke.js。四项均有已合并依据"
  - id: C00
    category: security_privacy
    source: user
    choice: "方案 A：外部定义不带部署审批、晋级、发布级验收、人工验收等门禁，由 Team 在派发前把关；CLI 不接受外部凭证。使用仓库登记表的本地流程门禁照旧"
    reason: "用户原话：「为 #34 第 1 项立案，门禁按 A」。讨论稿已定门禁归 Team、每个产品只有一台由 Team 管的执行机；第一期求简单，B 的通行证以后可补"
  - id: C02
    category: security_privacy
    source: user
    depends_on: [C00]
    choice: "防绕过做到「留痕 + AI 硬红线」：外部定义覆盖的环境不执行仓库登记表上的门禁；env list / env show、部署账本与部署报告标明外部定义及文件摘要（C07）；openlogos init / sync 生成的 AI 指令（AGENTS.md / CLAUDE.md 托管段「两档授权语义」）新增一条硬红线：AI 在任何模式（含 --auto）都不得设置或提供外部环境定义（不得设置 OPENLOGOS_EXTERNAL_ENVIRONMENTS、不得生成或改写外部定义文件来改变部署目标或门禁）；不改各宿主的 guard"
    reason: "用户在提问「为防止有人（包括 AI）借外部定义关掉门禁，要做到哪一步？」时选择「留痕 + AI 硬红线（Recommended）」"
    rejected: "「再加 guard 拦截」：要改 Claude Code 与 Cursor 两个宿主的 guard 与测试，范围明显变大，且拦不住父进程中预先设置的变量；「仓库门禁照常叠加」：仓库给生产配置了门禁的项目会被卡住，与方案 A 相反"
unresolved: []
defaults:
  - id: C03
    category: architecture
    choice: "输入方式：环境变量 OPENLOGOS_EXTERNAL_ENVIRONMENTS 指向一份外部定义文件的绝对路径；未设置或为空字符串即无外部定义。相对路径、文件不存在或不可读都按外部定义非法处理（fail-closed）。每次命令运行时读取，不缓存、不写入工作区"
    reason: "环境变量一次设置即对 env、deploy、deploy-done、smoke、accept、approve、status 等全部命令生效，不必给每个命令加参数；执行机派发任务时设置最自然。要求绝对路径，避免随命令执行目录变化而读到不同文件"
  - id: C04
    category: architecture
    choice: "文件格式为 JSON：顶层 {schema: \"openlogos/external-environments@1\", source: 非空字符串（来源说明，如 runlogos-team）, environments: 数组}。每个环境只允许 id、name、tier、aliases、description、health、version、secrets 八个字段，约束同 spec/environments.md §2.2。出现 deploy、promote_from、require_approval、require_release_pass、manual_acceptance 或任何其他字段一律判非法（不只是警告）；顶层出现 proposal_default_env 也判非法。外部定义内部 id 与 alias 须全局唯一"
    reason: "机器生成的文件按严格口径校验，避免静默忽略；门禁字段按方案 A 不应出现，出现即说明派发方理解有误，拒绝比忽略安全；deploy 必须来自仓库受保护内容（§9 D13）"
  - id: C05
    category: architecture
    choice: "合并规则（按环境 id，大小写敏感）：① 仓库有、外部也有的环境：name、tier、aliases、description、health、version、secrets 取外部（secrets 作为执行机必备变量清单与 env 视图的展示值；部署日志与终端回显的脱敏集合另见 ⑦）；deploy 取仓库；仓库条目上的门禁字段（promote_from、require_approval、require_release_pass、manual_acceptance）对该环境不生效（C00、C02）。② 只在外部的环境：加入，不带 deploy（openlogos deploy 照常报未配置部署）。③ 只在仓库的环境：原样保留，含其门禁。④ 仓库没有登记表：外部定义单独构成登记表。⑤ 合并后 id、alias 仍须全局唯一，冲突即非法。⑥ proposal_default_env 与按模块的环境归属只取仓库（logos-project.yaml 的 deployment_gates 不变）。模块声明 deployment_gates.<module>.environments 中的每一项先只按仓库登记表解析并固定为仓库规范 id（别名在仓库内解析），再与合并后的环境关联；外部定义增删或转移别名不改变仓库模块的归属，也不会让原本合法的模块声明失效。仓库登记表解析不到的项再按外部环境的规范 id 精确匹配（不接受外部别名），仍匹配不到才报 ENV_GATE_REFERENCE_UNKNOWN（proposal-r1 F2）。⑦ 部署日志与终端回显的脱敏集合取仓库条目与外部条目 secrets 名称的并集中当前进程已有值的变量，长度与遮盖规则沿用 spec/environments.md §11.7；外部定义省略某个仓库已声明的密钥名，不削弱遮盖（proposal-r1 F3）"
    reason: "讨论稿：环境的身份、地址与密钥名由 Team 定义，部署脚本、参数从仓库读取；执行机本地自用的环境不受影响。模块归属是仓库作者的声明，不能被外部别名改写（F2）；仓库脚本仍可能读取仓库声明的密钥，脱敏只增不减（F3）"
  - id: C06
    category: architecture
    choice: "fail-closed：仓库登记表非法时照旧非法，外部定义不能修补它；外部定义非法时不回落为只用仓库定义。复用既有两类输出（proposal-r1 F5）：① 外部定义无法加载——变量值不是绝对路径、文件不存在或不可读、不是合法 JSON、顶层不是对象、schema 不是 openlogos/external-environments@1、environments 不是数组：与登记表无法加载同口径，所有读环境的命令（含 env list、show、check、deploy、deploy-done、smoke、approve、accept）输出错误信封，error.code 为新错误码 ENV_EXTERNAL_INVALID，退出码 1，message 含变量名与路径，零副作用；status 不崩溃，environment_registry_error 的 code 为 ENV_EXTERNAL_INVALID。② 外部定义可加载但字段非法（缺必填、取值非法、出现不允许的字段、外部内部或合并后 id / alias 冲突）：与登记表可加载但非法同口径，env check 输出数据信封，data.errors[] 逐条报 ENV_FIELD_INVALID / ENV_DUPLICATE_ID_OR_ALIAS，每项新增 source 字段（repo / external；合并冲突为 external）；其余命令输出错误信封 ENV_REGISTRY_INVALID（退出码 1），message 标明问题来自外部定义。deploy 与 approve 在调用处构造错误信封的分支同步改为按上述两类取码，不再固定写 ENV_REGISTRY_INVALID"
    reason: "与 §2.2 的既有口径一致；设置了外部定义却回落为只用仓库定义，会在执行机上把 Team 的生产环境当成仓库里的同名环境部署，后果比拒绝更坏。执行机只按 error.code 与 data.errors[].code 两个既有位置读错误，不必解析消息（F5）"
  - id: C07
    category: architecture
    choice: "来源留痕：env list / env show 的每个环境带 source 字段（repo / external / merged），提供了外部定义时 data 顶层带 external {path, sha256, source}；未提供外部定义时各输出逐字不变。部署记录的来源身份（proposal-r1 F4）：目标环境的治理来源 environment_source（repo / external；merged 记为 external）、external_sha256（整份外部文件的摘要）与 external_target_sha256（该环境的目标指纹，见 C08，仅 external 时）在本次部署首次受理时与 deploy_id 一起确定，写入 pending 记录；agent 方式的 --complete、CI 的 --reconcile、放弃与部署报告都沿用 pending 中保存的来源身份，不在后续调用时重读外部文件（后续调用未设置或改了外部定义也不改变该次部署的来源）。openlogos deploy-done 直接登记时，按该次命令解析到的目标环境写入同样三个字段。smoke 记录按 deploy_id 关联到原部署，继承其来源，不单独取值。来源为 repo 时这些字段都不写，既有记录与输出逐字不变"
    reason: "门禁不再由 CLI 判定的部署必须可追溯：事后能看出是按哪份外部定义部署的。来源必须是发起部署那一刻的身份，否则跨进程补记会把第二次调用的摘要写给第一次部署（F4）"
  - id: C08
    category: architecture
    choice: "同一环境 id 下仓库定义与外部定义的账本记录互认规则（proposal-r1 F1）：账本仍按环境 id 聚合，env show / history 照常展示全部记录（带来源）。但凡依赖历史的判定，只采信与当前目标环境来源相容的记录——相容指 environment_source 相同（缺省视为 repo），且来源为 external 时目标指纹 external_target_sha256 也相同（proposal-r2 F1）。目标指纹取该环境条目中决定部署去向的字段——tier、health、version 与排序去重后的 secrets 名称——按固定键序序列化后的 SHA-256；name、aliases、description 只影响展示，不参与指纹，改它们不开启新历史；tier、health、version 或 secrets 名称任一变化即视为不同目标，无法确认目标连续，从新定义下的第一条部署重新建立历史：① 晋级检查（promote_from）读取上游的已验证提交时，只采信来源为 repo 的部署及其关联 smoke；外部定义覆盖的环境不做晋级与审批检查（C00）。② 审批的消耗只由来源为 repo 的 done 部署推导；来源为 external 的部署不消耗本地审批。③ 回滚目标（previous_ref、--rollback）与当前版本（current_ref）按相容记录计算：外部定义覆盖时只取来源为 external 且目标指纹与当前定义相同的记录，否则只取来源为 repo 的记录。同 id 改指另一目标后首次成功部署时没有回滚候选（--rollback 按既有规则以 DEPLOY_ROLLBACK_TARGET_MISSING 拒绝），第二次部署后只能回到该目标自己的上一版本。④ smoke 的已验证与人工验收结果按 deploy_id 归属原部署，随原部署的来源参与上述判定。⑤ 未使用外部定义的项目全部记录都是 repo，判定结果与改动前逐字一致"
    reason: "账本按 id 聚合时，外部定义把同名环境指向另一个部署目标后，其冒烟通过会被本地晋级检查采信，Team 批准的部署也会消耗本地审批；仅显示来源不能保住 C00 承诺的本地门禁语义（proposal-r1 F1）。两份外部定义把同一 id 指向不同目标时，只比来源会把两个目标的成功部署放进同一回滚序列（proposal-r2 F1）；用条目级目标指纹而不是整份文件摘要分组，修改无关条目不会让无关环境丢失历史"
```

## 验收标准
- 自动验收环境要求：无（用例在临时目录生成仓库登记表与外部定义文件，以进程环境变量传入，不依赖本机已有变量）
- 平台限定用例：无。用例除外部定义的读取、合并与 fail-closed 外，按评审 proposal-r1 补充：同一账本中交替使用同 id 的仓库定义与外部定义，核对本地审批状态、晋级证据与回滚候选（F1）；同 id、同为外部来源、目标指纹不同的两份定义（目标 A 部署 A1 后改指目标 B）：B 首次部署后没有回滚候选，B 第二次部署后只能回到 B1，只改 name / description 的定义不开启新历史（proposal-r2 F1）；别名删除与别名转移两组对照，核对模块归属视图与部署的目标模块（F2）；外部定义省略仓库已声明的密钥名时，部署日志、终端回显与 JSON 尾部仍遮盖其固定占位值（F3）；agent 部署发起后改动外部文件再 --complete、CI 发起后不设外部定义再 --reconcile，以及 deploy-done 直接登记外部环境，核对落盘的来源与摘要（F4）；损坏 JSON 与可解析但字段非法的外部文件分别核对 env check 与 deploy、approve 的退出码、信封与错误码位置（F5）
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S41
    reason: "环境登记表新增外部定义输入与合并规则，env list/show/check 输出来源；S41 场景文档与测试规格新增该能力的异常分支与用例"
  - id: S08
    reason: "init / sync 生成的 AI 指令托管段新增外部环境定义硬红线；S08 场景文档与测试规格新增对应条目与用例"
```

## 变更概述
OpenLogos CLI 新增「外部环境定义」：执行机可以用环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 指向一份 JSON 文件，提供环境的身份、tier、health 与版本地址、密钥变量名（C03、C04）。CLI 在唯一的登记表加载入口把它与仓库登记表按环境 id 合并：治理字段取外部，部署配置取仓库，仓库独有的环境原样保留（C05）。env、deploy、deploy-done、smoke 等全部命令因此按合并后的同一份定义工作，且不改写工作区文件。

门禁按用户选定的方案 A：外部定义不带门禁，由 Team 派发前把关，CLI 不接受外部凭证；外部定义里出现门禁字段直接判非法（C00、C04）。外部定义覆盖的环境不执行仓库门禁，为防止被用来绕过门禁：全程留痕（env 视图、部署账本与部署报告标明外部定义及文件摘要），并在 init / sync 生成的 AI 指令中新增硬红线「AI 不得设置或提供外部环境定义」；不改各宿主 guard（C02、C07）。外部定义非法时 fail-closed，不回落为只用仓库定义，错误码按既有两类信封输出（C06）。同一环境 id 下，依赖历史的判定（晋级、审批消耗、回滚）只采信来源相容的记录（C08）；模块归属按仓库解析、不被外部别名改写；部署脱敏取两份密钥名的并集（C05）。

未设置外部定义时，全部命令的行为与输出逐字不变。升版 0.16.50 并部署到本机 test，安装态 smoke 验证外部定义的合并、来源留痕与非法时拒绝。
