# 变更提案：layered-two-tier-scope

> module: core | created: 2026-12-03
> 来源需求：openlogos #22 v0

## 变更原因
来源：Team 需求池 openlogos #22「分层验收两档语义纠正：简易版只跑『本提案 + 主链路』，完整版只把有 delta 的场景计为受影响场景」。用户 2026-12-03 在确认本仓验收模式时指出：「分层验收就两个模式：简易版和完整版。简易版就是只跑『本提案 + 主链路』，完整版会把相关场景用例跑一遍」，并要求「写提案时就应该只声明真正受影响的场景，不应该把没有相关 delta 的场景也算进来」。

**现状与预期不符，有两处。**

1. **简易档没有比完整档少跑。** 现行规则（功能规格 §2.118.1 档位表；`cli/src/lib/layered-verify.ts:255-257`）下，两个档位的提案集合都是 C ∪ A ∪ MP（本提案用例 ∪ 受影响场景用例 ∪ 主链路用例）。0.16.39（layered-decl-fail-and-flow-timeline）之后，两档的扩大规则也相同了，`tier` 只决定 `--proposal-only` 能否生效。`--proposal-only` 又只跑 C，连主链路都不跑。结果是没有一个档位能做到用户要的「本提案 + 主链路」。
2. **只声明、没有 delta 的场景也整场景执行。** 受影响场景 A 的来源有三个（§2.109.5）：「受影响场景」段声明的（`declared`）、delta 触及的（`delta`）、共享路径覆盖声明的（`shared_path`）。声明了但没有任何 delta 的场景，其全部用例也会执行。实测：上一个提案 layered-decl-fail-and-flow-timeline 的提案级验收执行了 1712 条（全项目自动化用例 3323 条），受影响场景有 7 个。其中 S08、S27 只来自声明，没有 delta。

本仓已开启简易档（`verify.layered = { enabled: true, tier: "lite" }`），上述两点都直接拉长本仓每个提案的验收时间。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - **三层集合计算**（`computeLayeredPlan`，§2.109.6）：C、A、MP 已分别算出，`proposal_only` 时只取 C。简易档改为 C ∪ MP 并跳过 A 的计算（不读声明与改动文件，`layers.affected` 留空），完整档的 A 计算原样保留。
  - **场景来源标注**（`layers.affected.scenarios[].sources`：`declared` / `delta` / `shared_path`）：已逐个场景标注来源。完整档只执行带 `delta` 或 `shared_path` 来源的场景，直接按这个字段过滤，不新增判定。
  - **执行前判失败的出口与报告小节**（§2.109.10、§2.120）：完整档原样保留。简易档只是不再走声明与起点两项判定，出口本身不改。
  - **配置非法值告警**（`layered_config_invalid`）：残留的 `proposal_only` 复用 `normalizeLayeredConfig` 的读取，另给一条专门的警告，说明旧字段已忽略并写明实际档位（由 `tier` 决定）。
  - **change-lint L12**（`parseAffectedDeclaration`）：已拿到声明的场景清单。delta 触及的场景由 `layeredDeltaTouchedScenarioIds` 算出，与 verify 同源。新警告只是两者求差。
- 为什么不能更小：
  - 只改简易档、不改「声明但没有 delta 的场景」：完整档仍会整场景执行只是声明的场景，用户第二点没有解决。
  - 只改技能写法、验收逻辑不动：用户选了「验收只认有 delta 的场景」（C03）。只靠写法约束，验收照样执行写错的声明。
  - 保留 `--proposal-only`：用户明确只要两个档位（C01）。留着就有第三种组合，生成指令、guard 提示、报告都要继续三分支解释。
- 本提案主动砍掉的：
  - **不删除「受影响场景」段，也不改它的格式**：完整档仍用它的 `shared_change` 要求全量，声明不可用仍判失败（0.16.39 规则）。`scenarios` 继续写，用于审阅与报告。
  - **不让 change-lint 把「声明了却没有 delta」判为违规**：用户选的是警告（C03）。实现阶段发现需要补场景时，作者可能先声明、后补 delta，判违规会挡住 merge。
  - **不改主链路的规则**（上限、结构检查、偶发不放行）：简易档以后更依赖主链路，规则保持不变。
  - **不改共享路径覆盖声明（`shared_paths`）本身**：完整档照常并入它覆盖的场景。简易档不读改动文件，因此不再给出共享路径明细与未验证警告，这部分由发布级验收覆盖。
  - **不新增配置字段**：档位仍用既有的 `tier`（`full` / `lite`），不引入新的开关。

## 变更类型
需求级（分层验收两个档位的提案集合定义改变：简易档由 C ∪ A ∪ MP 改为 C ∪ MP，完整档的受影响场景不再包含只来自声明的场景；删除 `--proposal-only`。贯穿需求、功能规格、架构、场景、根规范、技能、生成指令、guard 提示、测试用例、部署方案与 smoke。不涉及 API / DB）

## 变更范围
> 与 `tasks.md` 的 `[delta]` 目标一一对应。

- 影响的需求文档：`core-01-requirements.md`
  - 新增「分层验收两档语义纠正需求（layered-two-tier-scope）」，验收条件前缀 AC-LAYERED-TWO-TIER；
  - 修改「verify 分层验收简易档需求」中与之冲突的验收条件（简易档集合、`--proposal-only`）。
- 影响的功能规格：`core-01-feature-specs.md`
  - 新增 §2.121「分层验收两档：简易档只跑本提案与主链路，完整档只执行有 delta 的场景」；
  - 修改 §2.118.1 档位对照表、§2.120.6（档位的区别）；
  - §2.109.5、§2.109.6、§2.118.2～§2.118.5、§2.118.10 中与本节不一致之处以本节为准，在 §2.121 中逐条列明。
- 影响的技术架构：`core-01-architecture-overview.md` 第六十节（档位一行；新增 60.10）。
- 影响的业务场景：
  - `core-S13-verify-results.md`：新增「S13 分层验收两档」一节（简易档的集合与报告、完整档只执行有 delta 的场景、残留 `proposal_only` 的提示）；
  - `core-S09-change-management.md`：分层开关一节删除 `--proposal-only` 的步骤与 guard 提示分支；
  - `core-S35-change-lint.md`：新增警告「声明了却没有 delta 的场景」；
  - `core-S32-slice-planning.md`：简易档下切片 checkpoint 的基线部分为主链路用例（去掉 pending）。
- 影响的 API：无（`core` 模块 `skip_phases` 含 `api`）
- 影响的 DB 表：无（`skip_phases` 含 `database`）
- 影响的编排测试：无（同上，无 API）
- 影响的方法论规范：
  - `spec/test-results.md`：「分层验收」两档的集合与判失败规则；
  - `spec/cli-json-output.md`：verify 的 `layers`（简易档 `affected` 为空、`declaration.status` 新增 `not_evaluated`；完整档只声明的场景不并入 `affected.ids`）、新警告 `layered_proposal_only_ignored`；`layered status` 的 `plan`；`layered enable` 不再接受 `--proposal-only`；change-lint 新警告 `affected_scenarios_without_delta`；
  - `spec/change-management.md`：「提案的『受影响场景』段」只声明有 delta 的场景，以及两个档位分别如何使用它；
  - `spec/agents-md.md`：「分层验收开关的生成指令：简易档」一段；
  - `spec/pretooluse-guard.md`：分层开关的审批提示删除 `--proposal-only` 分支，并改写简易档说明；
  - `spec/logos.config.schema.json`、`spec/schema/verify.schema.json`（属 `[code]`，随规格列出）。
- 影响的技能：`skills/change-writer/SKILL.md`（「受影响场景」段只声明有 delta 的场景；两个档位如何使用该段）。
- 影响的测试规格：`core-S13-test-cases.md`、`core-S09-test-cases.md`、`core-S35-test-cases.md`、`core-S32-test-cases.md` 追加或修改用例（编号在 delta 阶段按各文档现有最大号续编）。
- 影响的部署方案与 smoke：`core-01-deployment-plan.md` 新增「OpenLogos 0.16.40 本机测试环境发布（layered-two-tier-scope）」；`core-smoke-test-cases.md` 追加安装态 smoke（SMOKE-core-435 起）。
- 影响的代码：
  - `cli/src/lib/layered-verify.ts`：简易档 P = C ∪ MP，分层选集不读声明、不调用提案起点与改动文件计算，`layers.affected` 为空、`layers.declaration.status` 为 `not_evaluated`，不判声明与起点两种失败；完整档 A 只取有 `delta` / `shared_path` 来源的场景；
  - `cli/src/commands/verify.ts` `previewLayeredPlan`：`layered status` 的活跃提案改由 guard 的 `activeChange` 取得，不再为取提案名调用 `resolveProposalChangedFiles`；
  - `cli/src/lib/verify-config.ts`、`cli/src/lib/layered-check.ts`：`proposal_only` 在任何档位都不生效，档位只由 `tier` 决定，残留时给出警告并写明实际档位；
  - `cli/src/commands/layered.ts`、`cli/src/index.ts`：`enable` 不再接受 `--proposal-only`，开启简易档时清除残留字段；
  - `cli/src/commands/verify.ts`：报告与文本输出；
  - `cli/src/lib/change-lint.ts`：新警告；
  - `cli/src/commands/init.ts`：生成指令；
  - `plugin/bin/guard-check`：审批提示；
  - `spec/logos.config.schema.json`、`spec/schema/verify.schema.json`、`cli/package.json` 升版 0.16.40、安装态 smoke runner；对应 UT / ST。

## 部署影响
- 是否需要部署：是
- 部署原因：verify、layered、change-lint、生成指令与 guard 都是 CLI 产品代码与随包资产，只有装进本机全局 CLI，用全局 CLI 推进的项目才能用上。本仓已开启简易档，也在其中。登记表配置了 `proposal_default_env: test`。升版到 0.16.40，以区分新旧安装态
- 影响环境：`test`（登记表 `proposal_default_env`，本机 npm 全局安装态）；不 npm publish、不打 tag、不 push
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」：脚本失败时自动回装回滚制品；成功落账后，`openlogos deploy --env test --rollback` 回到 test 当前版本。规划时观测到的是提交 `8e39600b` 的安装态 0.16.39）
- 是否需要 smoke：是（安装态 smoke 在一次性项目中证明以下几点：
  - 简易档的提案级验收按实际执行的用例 ID 核对，恰为本提案用例与主链路用例；delta 触及场景中的其他既有用例不执行；「受影响场景」段缺失或提案起点不可用时照常执行、不判失败；
  - 完整档：delta 触及的场景整场执行；`verify.layered.shared_paths` 覆盖声明指向、但本提案没有任何 delta 的场景，在改动命中该路径时同样整场执行；只声明、没有 delta 的场景不额外纳入用例——其中属于主链路的用例照常执行，其余既有用例不执行（按实际执行 ID 核对），报告写明「该声明未额外纳入用例」；
  - `openlogos layered enable --lite --proposal-only` 以用法错误拒绝；配置残留 `proposal_only: true` 时档位只由 `tier` 决定：`tier: lite` 跳过、`tier: full` 与缺省执行 delta 触及场景中不属于本提案与主链路的既有用例，两者都给出警告并写明实际档位；
  - change-lint 对声明了却没有 delta 的场景给出警告，退出码 0；
  - 分层未开启、没有活跃提案的行为不变。）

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
    reason: 验收历史与 layers 摘要的字段不变（proposal_only 键保留、恒为 false），旧记录原样可读；配置文件只在用户执行开启简易档的命令时清除残留的 proposal_only，不做迁移
  compatibility:
    status: required
    reason: 已开启简易档的项目（本仓、RunLogos）提案级验收不再执行受影响场景的用例；完整档不再执行只声明、没有 delta 的场景；--proposal-only 删除；用户已逐项决定（C01～C03）
  security_privacy:
    status: none
    reason: 不新增写入路径；guard 的开关命令受限类别不变，只改审批提示文字
  public_release:
    status: none
    reason: 只部署到本机 test 环境，不 npm publish、不打 tag；公开发布另行决定
  external_commitment:
    status: required
    reason: RunLogos 读取 verify 的 layers 与 layered status 的 plan；本提案保留 proposal_only 键（恒为 false）与全部既有字段，只改取值，不删键
decisions:
  - id: C01
    category: product
    source: user
    question: 分层验收的两个档位各执行什么；现有的 --proposal-only 怎么处理
    choice: "只有两个档位：简易档（tier: lite）只执行本提案用例与主链路用例（C ∪ MP）；完整档（tier: full，缺省）执行本提案用例、受影响场景用例与主链路用例（C ∪ A ∪ MP）。删除 --proposal-only：layered enable 不再接受该参数（用法错误）；配置中残留的 proposal_only 在任何档位都不生效，执行集合只由 tier 决定（旧配置里该字段只在 tier: lite 时生效，因此用过它的项目都按简易档执行；tier: full 或缺省时照旧是完整档），verify 与 layered status 给出警告 layered_proposal_only_ignored，写明「旧字段已忽略」与实际档位；执行开启简易档的命令时清除该字段。"
    reason: "用户 2026-12-03 原话：「分层验收就两个模式:简易版和完整版.简易版就是只跑『本提案 + 主链路』,完整版会把相关场景用例跑一遍」；--proposal-only 的处理在提问中选「删除，旧配置按简易版处理（推荐）」"
    scope: "功能规格 §2.118.1、§2.118.3、§2.120.6、新增 §2.121；layered-verify.ts、verify-config.ts、layered-check.ts、commands/layered.ts、index.ts、guard-check、init.ts"
    rejected: "保留 --proposal-only 作为简易档的附加开关——用户否决，三种组合需要三套解释"
  - id: C02
    category: product
    source: user
    question: 简易档不用受影响场景之后，「受影响场景」声明不可用、提案起点不可用（0.16.39 的两种判失败）在简易档下还判失败吗
    choice: "简易档不再判这两种失败：简易档的分层选集只取 SPEC_MERGED 的测试变更集（C）与主链路（MP），不读声明、不调用提案起点与改动文件计算（resolveProposalChangedFiles），也不计算受影响场景——layers.affected 为空（ids、count、scenarios 都为空），layers.declaration.status 为 not_evaluated（本档未评估），报告写明「简易档不评估受影响场景」。该免读约束只针对分层选集，模块范围（§2.96）按 §2.96.2 的既有顺序照旧计算：传入 --all 时直接取全部已登记模块（scope.mode 为 all，不读提案起点、不回落）；未传 --all、且项目登记了多于一个模块且至少一个模块声明了非空 modules[].paths 时（与是否配置 verify.modules 的模块命令无关），模块范围计算读取提案起点、起点不可用时按既有规则回落，它只决定 data.scope、命令组与 owned checkpoint 的范围内用例，不改变简易档的集合、不判失败。完整档保持 0.16.39 的规则（声明不可用判 layered_declaration_unusable，起点不可用判 layered_base_ref_unavailable，shared_change: true 照常全量），并继续给出按来源区分的受影响场景诊断。change-lint 对声明问题照常提示。"
    reason: "用户 2026-12-03 在提问中选择「简易版不再判这两种失败（推荐）」"
    scope: "§2.120.1～§2.120.4 的适用范围收窄为完整档；§2.121；layered-verify.ts、commands/verify.ts（含 previewLayeredPlan 取活跃提案的方式）；§2.96 模块范围不变"
    rejected: "两个档位都照旧判失败——简易档用不到声明与起点，判失败只会挡住与本次集合无关的问题"
  - id: C03
    category: product
    source: user
    question: 「只声明真正受影响的场景、没有相关 delta 的场景不算进来」落实到哪一层
    choice: "验收与写法两层都落实：完整档的受影响场景只取带 delta 来源（本提案 delta 改到场景文档、或新增 / 修改 / 删除了用例的测试用例文档所属场景）或 shared_path 来源（共享路径覆盖声明）的场景；只来自声明的场景不额外纳入用例（其中属于本提案或主链路的用例照常经 C、MP 执行），在 layers.affected.scenarios 中照常列出，报告写「该声明未额外纳入用例」。change-writer 技能改为只声明有 delta 的场景；change-lint 对声明了却没有 delta 的场景给出警告 affected_scenarios_without_delta（不计违规）。"
    reason: "用户 2026-12-03 原话：「写提案时就应该只声明真正受影响的场景,不应该把没有相关delta的场景也算进来」；落实层级在提问中选「验收只认有 delta 的场景（推荐）」，该选项的说明原文为「完整版的受影响场景只取 delta 涉及的场景和共享路径覆盖的场景；声明了但没有 delta 的场景不执行，只在报告里列出」；随后用户确认的 Team #22 正文【期望】第 4 条同样写明「完整版的受影响场景只取 delta 涉及的场景和共享路径覆盖的场景」。共享路径覆盖是项目在 verify.layered.shared_paths 中为改动文件显式配置的覆盖场景（不是提案作者的声明），改动命中该路径时即使本提案没有该场景的 delta 也整场执行——这是用户已确认的唯一例外，需求标题中的「有 delta 的场景」以此为准"
    scope: "§2.109.5、§2.109.6、§2.121；layered-verify.ts、change-lint.ts、skills/change-writer、spec/change-management.md"
    rejected: "只改写法、验收不动——写错的声明照样被执行；声明与 delta 必须一致（判违规）——实现阶段先声明后补 delta 时会挡住 merge"
  - id: C04
    category: product
    source: user
    question: 两处纠正放在一个提案还是分开
    choice: "合为一个提案 layered-two-tier-scope，关联 Team #22"
    reason: "用户 2026-12-03 问「和两块能放到一个提案里面去优化吗?」，回复可以合并后确认「确认,指派给我,然后帮我立案」；两处都改提案集合的取值，触及同一处代码与同一组规格"
    scope: "本提案"
    rejected: "分成两个提案——要来回改同一段集合计算与同一组规格"
  - id: C05
    category: deployment
    source: policy
    question: 本提案是否部署、部署到哪个环境、怎么部署、怎么回滚、以什么为 smoke 证据
    choice: "部署到 test（登记表 proposal_default_env）；部署方式为登记表 test.deploy（mode script，scripts/deploy-local.mjs），提案通道执行 openlogos deploy --env test --channel proposal；回滚按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」——脚本失败时以本次回执记录的部署前安装态为准，成功落账后显式回滚以执行时 env show test 的 previous_ref 为准（规划时观测到 test 的 current_ref 为 8e39600b，即 0.16.39，仅为观测值）；smoke 证据为 logos.config.json 的 smoke.command（node scripts/run-smoke.js）经 openlogos smoke --env test 的实际运行结果"
    reason: "env show test 的 current_ref 为 8e39600ba170fdbd946b5da5cbfc1f0c0976fa6e、previous_ref 为 cdec5c00；test 环境 deploy.mode 为 script；verify、layered、change-lint 与 guard 都在全局 CLI 中"
    scope: "[deploy] 段、部署方案与 smoke 用例 delta、升版 0.16.40；不含 npm publish / tag"
    rejected: "不部署——用全局 CLI 推进的项目（含本仓）用不上"
unresolved: []
defaults:
  - "简易档的集合：P = C ∪ MP。有活跃提案时不计算受影响场景：layers.affected 为 {count: 0, ids: [], scenarios: []}，layers.declaration 为 {status: not_evaluated, detail: null}（not_evaluated 为新增取值，JSON schema 同步）；验收报告写明「简易档不评估受影响场景，相关场景由完整档或发布级验收覆盖」。layers.expansion 只可能是 no_active_change（没有活跃提案时全量，同 0.16.39）或 none——声明（包括 shared_change: true）不影响简易档的集合；需要全量时改用完整档声明 shared_change: true，或执行 openlogos verify --release。"
  - "简易档的分层选集不计算改动文件：layers.shared_paths 不出现，layered_shared_change_unverified、layered_coverage_declaration_unusable 两条警告不给出；layers.base_ref 不出现。layered status 的集合预览以 guard 的 activeChange 取活跃提案名，未配置按模块限定范围的项目，预览与正式验收都不发出起点差异的 git 调用。"
  - "按模块限定范围（§2.96）与简易档并存，按 §2.96.2 的既有顺序：① 传入 --all 时直接取全部已登记模块（data.scope.mode 为 all），不读提案起点、不回落；② 未传 --all、且项目登记了多于一个模块且至少一个模块声明了非空 modules[].paths 时（与是否配置 verify.modules 的模块命令无关），verify 与 layered status 照旧计算模块范围，读取提案起点，起点不可用时按既有规则回落（data.scope.mode 为 fallback-full）；模块范围只决定 data.scope、命令组（未传 --all 时简易档的命令组仍取 P 中用例所属模块；传入 --all 时为全部已登记模块，沿用既有规则）与 owned checkpoint 的范围内用例，不改变简易档的集合，不判失败。预览清单（plan.eligible_test_ids）与实际执行一致。范围未启用时（单模块，即使配置了 verify.modules.core；或没有任何模块声明 paths）不计算模块范围、不读提案起点、没有 data.scope。验收覆盖三种配置：① 两个模块都声明了 paths、未配置 verify.modules，起点缺失——照常计算模块范围并回落 fallback-full，简易档集合不变、不判失败；② 单模块配置了 verify.modules.core——不读提案起点、没有 data.scope；③ 配置同 ①、起点缺失、显式传入 --all——没有起点差异调用，data.scope.mode 为 all、模块清单为全部已登记模块，简易档的集合仍按自身规则计算（C ∪ MP）。"
  - "简易档的执行前原因只剩 test_change_set_invalid、main_path_invalid、main_path_over_limit、layered_set_empty（P 为空，即本提案没有用例且没有主链路用例时）；主链路问题恢复为阻塞（原 --proposal-only 下降为提示的规则随之删除）。"
  - "完整档的集合：P = C ∪ A' ∪ MP，A' 为 sources 含 delta 或 shared_path 的场景的用例；只有 declared 来源的场景在 layers.affected.scenarios 中照常列出（sources 为 [\"declared\"]），该声明不额外纳入用例（其用例不并入 layers.affected.ids）；但同一场景中属于本提案或主链路的用例照常经 C、MP 入选执行。报告单列这些场景，写「该声明未额外纳入用例」，不写「本次未执行」。shared_path 来源：项目在 verify.layered.shared_paths 为命中的改动文件配置了覆盖场景时，该场景即使没有本提案的 delta 也整场纳入（用户确认的唯一例外，见 C03）。完整档其余规则（0.16.39 的两种判失败、shared_change: true 全量、没有活跃提案全量）不变。"
  - "切片 checkpoint：baseline 范围的基线部分为「本档位 P 去掉本提案用例」再去掉 pending——简易档即 MP 去掉 pending，完整档即 A' ∪ MP 去掉 pending；owned 范围不变。"
  - "proposal_only 的兼容：执行集合只由 tier 决定（缺省 full），proposal_only 在任何档位都不生效；字段为 true 时 verify 与 layered status 给出警告 layered_proposal_only_ignored，内容写明旧字段已忽略与实际档位（lite 或 full）；JSON 中 layers.proposal_only、config.proposal_only、plan.proposal_only 三个键保留、恒为 false；验收历史摘要不变。openlogos layered enable --lite 写入时删除残留的 proposal_only 键；--proposal-only 参数出现在任何子命令上都是用法错误（退出码与既有用法错误相同），错误信息说明该参数已删除。guard 对含该参数的开关命令仍按受限类别 layered-enable 处理，提示不再区分它。"
  - "change-lint 新警告 affected_scenarios_without_delta：声明可用（assessed）且 scenarios 中有场景不在 delta 触及场景之内时给出，列出这些场景编号；不计违规、不改退出码；merge 前后同一判定（delta 触及场景与 verify 同源，SPEC_MERGED 之后按已合并的测试变更集判断）。"
  - "生成指令（spec/agents-md.md「分层验收开关的生成指令：简易档」）改写为：简易档只执行本提案用例与主链路用例；完整档另执行有 delta 的受影响场景；删除 --proposal-only 一句；「交付前自测只运行 plan.eligible_test_ids」与全量回归的说明保留。layered-status-enable 规定的那一段逐字不变。"
  - "新增编号：功能规格 §2.121；需求验收条件前缀 AC-LAYERED-TWO-TIER；架构 60.10；目标版本 0.16.40（升版前 cli/package.json 应为 0.16.39）；安装态 smoke 自 SMOKE-core-435 起。"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed
shared_change: false
scenarios:
  - id: S13
    reason: 两档的提案集合、简易档不再判声明与起点失败、完整档只执行有 delta 的场景，都在 cli/src/lib/layered-verify.ts、commands/verify.ts 中改变；本提案修改 S13 场景文档与测试用例文档
  - id: S09
    reason: layered enable 删除 --proposal-only（commands/layered.ts、index.ts），guard-check 的审批提示随之改变；本提案修改 S09 场景文档与测试用例文档
  - id: S35
    reason: change-lint 新增警告 affected_scenarios_without_delta（cli/src/lib/change-lint.ts）；本提案修改 S35 场景文档与测试用例文档
  - id: S32
    reason: 切片 checkpoint 的 baseline 基线部分取自同一份 computeLayeredPlan，简易档下改为主链路用例；本提案修改 S32 场景文档与测试用例文档
```

## 变更概述
**分层验收只有两个档位。** 简易档（`tier: lite`）的提案级验收只执行本提案用例与主链路用例；简易档不评估受影响场景：不读「受影响场景」声明，分层选集也不读提案起点，因此不再因它们判失败，输出中的受影响场景为空，也不再给出共享路径明细（配置了按模块限定范围时，模块范围照旧按既有规则计算，只影响命令组）。完整档（`tier: full`，缺省）执行本提案用例、受影响场景用例与主链路用例，0.16.39 的判失败规则不变。`--proposal-only` 删除：开关命令不再接受该参数；配置中残留的 `proposal_only` 一律忽略，档位只由 `tier` 决定，并给出警告写明实际档位；开启简易档时清除该字段。

**受影响场景只认有 delta 的场景。** 完整档的受影响场景只取 delta 涉及的场景，以及项目 `shared_paths` 为命中的改动文件配置的覆盖场景（用户确认的唯一例外）。只在「受影响场景」段声明、却没有任何 delta 的场景不额外纳入用例：其中属于本提案或主链路的用例照常执行，报告写「该声明未额外纳入用例」。change-writer 技能改为只声明有 delta 的场景；change-lint 对声明了却没有 delta 的场景给出警告。

生成指令、guard 审批提示与各规范同步。升版 0.16.40，部署到本机 test 环境并做安装态 smoke。
