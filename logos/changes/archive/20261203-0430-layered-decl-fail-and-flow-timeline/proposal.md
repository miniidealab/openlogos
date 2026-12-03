# 变更提案：layered-decl-fail-and-flow-timeline
> 来源需求：openlogos #20 v0；openlogos #14 v0

> module: core | created: 2026-12-03

## 变更原因
来源：Team 需求池 openlogos #20「分层验收：『受影响场景』声明不可用时直接失败，不再扩大验收范围」与 #14「流程标记不入库，Team 研发进度无法还原 openlogos 提案的阶段时间线」。用户 2026-12-03 把两条合为一批立案（「把批次1生成提案吧」）。

**#20：分层验收在提案自身有缺陷时扩大范围，把缺陷盖住。** 现行规则（功能规格 §2.109.7，`cli/src/lib/layered-verify.ts` `computeLayeredPlan`）：
- 完整档下，「受影响场景」声明为 `missing`（缺段）、`invalid`（结构无效）、`unknown`（`assessment: unknown`）、`scenario_unknown`（引用不存在的场景）时扩大到按模块；按模块限定范围不可用（单模块项目即如此）时再扩大到全量（`module_scope_unavailable`）。
- 简易档下这四种情形不扩大，只给警告 `layered_declaration_not_expanded`（§2.118.2）。
- 两个档位下，提案起点不可用（不是 git 仓库、guard 缺 `baseRef`、`baseRef` 本地不可达、差异计算失败或超时，§2.96.6）都扩大到全量（`base_ref_unavailable`）。

扩大不修复问题，也不要求人修复：多跑几分钟到十几分钟后验收通过，声明仍然是坏的。来源是 RunLogos 提案 layered-narrow-keep-unmapped-ids（RunLogos #56）评审时用户的裁定：「分层模式下任何情况都不应回退全量，回退全量不解决问题」。需求 #20 的待定项（没有活跃提案、提案起点不可用）由用户 2026-12-03 在立案时裁定：没有活跃提案仍为全量（那不是提案级验收）；提案起点不可用改为失败（C02）。

**#14：Team 时间线只有「归档」一个节点。** Team（RunLogos #54 之后）按远端提交里的流程标记时间还原阶段时间线（`team/apps/worker/src/reconcile.ts` `markerStageTimes`：写规格 ← `PLAN_APPROVED.approved_at`、切片 ← `SPEC_MERGED.completed_at`、编码 ← `SLICES_APPROVED.approved_at`、verify ← `SLICE_CHECKPOINTS.jsonl` 的 `timestamp`、冒烟 ← `DEPLOY_DONE.recorded_at`）。openlogos 产品的提案拿不到这些时间，有两个原因：
- 本仓 `.gitignore` 的 `/logos/*` 排除了归档目录，归档后只强制加入 proposal / tasks / slices / deltas，标记文件没有入库；
- `PLAN_APPROVED` 由 `openlogos next --auto` 消费 plan-exit 门时写成**空文件**（`cli/src/commands/next.ts` `writePlanApproved` → `cli/src/lib/ui-provenance.ts` `writePlanApprovedMarker`），任何项目都还原不出「写规格」的开始时间。实测 `logos/changes/archive/20261203-0117-fix-change-lint-delta-false-rejects/PLAN_APPROVED` 为 0 字节，同目录的 `SPEC_MERGED`、`SLICES_APPROVED`、`DEPLOY_DONE` 都带时间。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - **声明可用性判定**（`cli/src/lib/affected-scenarios.ts` `readAffectedDeclaration`，§2.109.4）：四种不可用状态、问题明细（`problems`、`unknownScenarioIds`）与「共享标志独立采信」都已算好，verify 与 change-lint 同源。本提案只改 verify 拿到结果之后的处理，不改判定。
  - **提案起点判定**（`cli/src/lib/verify-scope.ts` `resolveProposalChangedFiles`，§2.96.6）：四种失败原因代码与明细已有，原样复用。
  - **执行前判 FAIL 的出口**（`LayeredPlan.mainPathBlock` → `commands/verify.ts` `preRunGateBlock`，§2.109.10 第 1 条：不执行预跑命令、`result_source: "none"`、不写 `VERIFY_PASS`）：已承载 `main_path_invalid`、`main_path_over_limit`、`layered_set_empty` 三种原因。两个新原因走同一出口、同一报告小节写法，`layered status` 的 `plan.gate_block`（§2.118.7）自动随之给出。
  - **免计次原因**（§2.117.3）：表格加一行即可，不改收敛判定。
  - **`SLICES_APPROVED` 的结构化写法**（`proposal-lifecycle.ts`：`{"schema":"openlogos/slices-approved@1","approved_at":…}`，已存在不重写）：`PLAN_APPROVED` 照抄同一形态。`readPlanApproved` 对未知字段宽容、`classifyProvenance` 对没有 `ui_prototype_rendered` 的 body 判 `legacy`，与空文件相同，UI 原型的严格校验不受影响。
- 为什么不能更小：
  - #20 只改声明、不改起点：用户 C02 明确要求起点不可用同样失败。
  - 只删「扩大」不加失败原因：那样声明坏了就静默按「已识别场景」验收，正是 #20 要消除的「盖住问题」。
  - #14 只做入库、不补 `approved_at`：Team 仍然还原不出「写规格」的开始时间，这是 #14 正文点名的缺口。
- 本提案主动砍掉的：
  - **不新增修复起点的命令**（如重写 guard 的 `baseRef`）：失败提示给出现有出路（取回提交、重试、关闭分层），新增写 guard 的命令要另走保护评审。
  - **不删除 `tier` 配置与 `--lite` 参数**：本提案之后两个档位的集合规则相同，只剩 `proposal_only` 依赖简易档；删除会让已写 `tier: "lite"` 的项目配置报错，属于另一次兼容决定。
  - **不改 change-lint 的级别**：缺段、`unknown` 仍是警告（change-lint 不读分层开关，未开启分层的项目不该被拦），只把提示文字改为「分层开启时验收将判失败」。
  - **不改 RunLogos 写的 `PLAN_APPROVED`**：RunLogos 面板在批准 UI 原型时写的 provenance body 没有 `approved_at`，由 RunLogos 侧补；openlogos 只负责自己写的那一份。
  - **不改 `.gitignore`**：标记文件入库沿用归档时 `git add -f` 的做法，不开例外规则（`.gitignore` 受保护，且 `/logos/*` 下开例外要逐级取消忽略）。

## 变更类型
需求级（分层验收的门禁结论变化：两个新的执行前失败原因取代「扩大到按模块 / 全量」，影响已开启分层的项目；`PLAN_APPROVED` 的内容由空文件改为带批准时间的 JSON。贯穿需求、功能规格、架构、场景、根规范、技能、生成指令、测试用例、部署方案与 smoke。不涉及 API / DB）

## 变更范围
> 与 `tasks.md` 的 `[delta]` 目标一一对应。

- 影响的需求文档：`core-01-requirements.md` 新增「分层验收声明与起点不可用判失败、批准方案时间需求（layered-decl-fail-and-flow-timeline）」，验收条件前缀 AC-LAYERED-STRICT（#20）与 AC-PLAN-APPROVED-AT（#14）；修改「verify 分层验收简易档需求」中与之冲突的 AC-LAYERED-LITE-01、04、05。
- 影响的功能规格：`core-01-feature-specs.md`
  - 新增 §2.120「分层验收不再因提案缺陷扩大范围；批准方案时间」；
  - 修改 §2.109.7（扩大规则只剩没有活跃提案与 `shared_change: true`）、§2.109.10（执行前门禁原因与优先级）、§2.117.3（免计次原因）、§2.118.2（简易档不再给 `layered_declaration_not_expanded`）、§2.118.7（`plan.gate_block` 取值）。
- 影响的技术架构：`core-01-architecture-overview.md` 第六十节（60.x 声明不可用一行；新增 60.9）。
- 影响的业务场景：
  - `core-S13-verify-results.md`：新增「S13 分层验收：声明不可用与提案起点不可用判失败」；
  - `core-S09-change-management.md`：修改分层验收一节中「缺段时 verify 按 `declaration_missing` 扩大」的异常描述；
  - `core-S09-change-lifecycle.md`：plan-exit 放行写 `PLAN_APPROVED` 的步骤补批准时间；
  - `core-S35-change-lint.md`：缺段、`unknown` 两条警告的提示文字。
- 影响的 API：无（`core` 模块 `skip_phases` 含 `api`）
- 影响的 DB 表：无（`skip_phases` 含 `database`）
- 影响的编排测试：无（同上，无 API）
- 影响的方法论规范：
  - `spec/test-results.md`：「分层验收」扩大规则与门禁原因、简易档对照表；
  - `spec/cli-json-output.md`：verify `gate.reason` 新增 `layered_declaration_unusable`、`layered_base_ref_unavailable`；`layers.expansion.reasons` 不再产生四个声明代码、`base_ref_unavailable` 与 `module_scope_unavailable`（枚举保留供读取历史）；`warnings` 不再产生 `layered_declaration_not_expanded`；`layered status` 的 `plan.gate_block` 新增两个取值；
  - `spec/change-management.md`：「提案的『受影响场景』段」中 `unknown` 与缺段的后果；`PLAN_APPROVED` 载体说明补 `approved_at`；
  - `spec/flow-spec.md`：plan-exit 被 auto 消费时写入的 `PLAN_APPROVED` 内容；
  - `spec/agents-md.md`：「分层验收开关的生成指令」中简易档一句；
  - `spec/schema/verify.schema.json`（属 `[code]`，随规格列出）：`gate.reason` 枚举。
- 影响的技能：`skills/change-writer/SKILL.md`（「受影响场景」段：`unknown` 与缺段在分层开启时判失败；说不清时写 `shared_change: true`）。
- 影响的测试规格：`core-S13-test-cases.md`、`core-S24-test-cases.md`、`core-S35-test-cases.md` 追加或修改用例（编号在 delta 阶段按各文档现有最大号续编）。
- 影响的部署方案与 smoke：`core-01-deployment-plan.md` 新增「OpenLogos 0.16.39 本机测试环境发布（layered-decl-fail-and-flow-timeline）」；`core-smoke-test-cases.md` 追加安装态 smoke（SMOKE-core-429 起）。
- 影响的代码：
  - `cli/src/lib/layered-verify.ts`：删除第 2 级扩大与简易档的「不扩大」分支；起点不可用、声明不可用改为门禁原因；
  - `cli/src/commands/verify.ts`：门禁优先级、报告小节、免计次原因、删除 `layered_declaration_not_expanded` 警告；
  - `cli/src/commands/layered.ts`：`plan.gate_block` 随之给出（如需）；
  - `cli/src/lib/change-lint.ts`：两条警告文字；
  - `cli/src/lib/ui-provenance.ts`：`writePlanApprovedMarker` 无 provenance 时写 `{"schema":"openlogos/plan-approved@1","approved_at":…}`；
  - `cli/src/commands/init.ts`：生成指令文字；
  - `spec/schema/verify.schema.json`、`cli/package.json` 升版 0.16.39、安装态 smoke runner；对应 UT / ST。

## 部署影响
- 是否需要部署：是
- 部署原因：verify、layered status、change-lint、next 与生成指令都是 CLI 产品代码，只有装进本机全局 CLI，用全局 CLI 推进的项目（含本仓——本仓已开启简易档分层）才能用上；登记表配置了 `proposal_default_env: test`。升版到 0.16.39 以区分新旧安装态
- 影响环境：`test`（登记表 `proposal_default_env`，本机 npm 全局安装态）；不 npm publish、不打 tag、不 push
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」：脚本失败时自动回装回滚制品；成功落账后 `openlogos deploy --env test --rollback` 回到 test 当前版本，规划时观测为提交 `cdec5c00` 的安装态 0.16.38）
- 是否需要 smoke：是（安装态 smoke 在一次性项目中证明：
  - 分层开启（完整档与简易档各一次），提案「受影响场景」段缺失、`invalid`、`unknown`、`scenario_unknown` 时 verify 判 FAIL（`layered_declaration_unusable`），不执行预跑命令，报告写明具体问题与修正办法；修正声明后同一提案正常验收；
  - 同一提案声明 `shared_change: true` 时执行全部用例，不判失败；
  - 提案起点不可用（guard 的 `baseRef` 指向本地不存在的提交）时判 FAIL（`layered_base_ref_unavailable`），报告给出处理办法；
  - 没有活跃提案时仍为全量；分层未开启的项目行为不变；
  - `openlogos next --auto` 放行 plan-exit 后，`PLAN_APPROVED` 为带 `approved_at` 的 JSON，随后 `status` / `next` 照常派生到 `delta-writing`。）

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
    reason: 验收历史只多出两个 gate.reason 取值，旧记录原样有效；PLAN_APPROVED 由空文件改为 JSON，读取方对空文件与 JSON 都兼容（readPlanApproved 向后兼容超集），已有提案与归档中的空文件不改写、不迁移
  compatibility:
    status: required
    reason: 已开启分层的项目（本仓、RunLogos）在声明不可用或提案起点不可用时，门禁结论由「扩大范围后可能通过」改为 FAIL；用户已决定声明部分（C01）与起点部分（C02）
  security_privacy:
    status: none
    reason: 不新增写入路径，不放宽 guard；PLAN_APPROVED 只多一个时间戳，不含路径、账号或内容摘要
  public_release:
    status: none
    reason: 只部署到本机 test 环境，不 npm publish、不打 tag；公开发布另行决定
  external_commitment:
    status: none
    reason: Team 的时间线解析（reconcile.ts markerStageTimes）早已按 PLAN_APPROVED.approved_at 读取，本提案只是开始提供它；RunLogos 判断「带合法 provenance body」要求 ui_prototype_rendered 为 true，本提案写的 body 不满足，不影响其写入 UI provenance
decisions:
  - id: C01
    category: product
    source: user
    question: 分层验收在提案「受影响场景」声明不可用时怎么处理
    choice: "分层开启时（完整档与简易档一致），声明为 missing、invalid、unknown、scenario_unknown 的提案级验收（含切片 checkpoint）在执行预跑命令之前判 FAIL，不再扩大到按模块或全量；报告给出具体问题（缺段 / 哪个字段无效 / 哪些场景不存在）与修正办法。声明 shared_change: true 时照常全量；发布级验收 verify --release 照常全量；没有活跃提案时照常全量（不是提案级验收）。"
    reason: "需求 #20 正文【期望】【不变】；来源为 RunLogos #56 评审时用户裁定「分层模式下任何情况都不应回退全量，回退全量不解决问题」；用户 2026-12-03 同意分批方案（含「没有活跃提案保持全量」的建议）后说「好的,把批次1生成提案吧」"
    scope: "功能规格 §2.109.7、§2.109.10、§2.118.2、新增 §2.120；layered-verify.ts、commands/verify.ts"
    rejected: "保留扩大——盖住提案缺陷；只给警告不失败——缺陷照样不被修复；没有活跃提案也判失败——那不是提案级验收，会挡住没有提案时直接运行 verify 的用法"
  - id: C02
    category: compatibility
    source: user
    question: 提案起点不可用（不是 git 仓库、guard 缺 baseRef、baseRef 本地不可达、差异计算失败或超时）时，分层验收怎么处理
    choice: "改为失败：在执行预跑命令之前以 layered_base_ref_unavailable 判 FAIL，按原因给出处理办法——差异计算失败或超时可重跑；baseRef 本地不可达可先取回该提交；不是 git 仓库或 guard 缺 baseRef 时只能关闭分层验收（openlogos layered disable，经宿主审批）后再验收。声明 shared_change: true 时照常全量，不判失败。"
    reason: "用户 2026-12-03 在提问「保持全量（推荐）/ 改为失败 / 部分失败」中选择「改为失败」；提问时已说明其中三种情况 openlogos 目前没有修复命令、非 git 项目只能关闭分层"
    scope: "§2.109.7、§2.109.10、§2.117.3、§2.118.2、§2.120；layered-verify.ts、commands/verify.ts；推翻 layered-lite-tier 的默认项「起点不可用简易档仍为全量」"
    rejected: "保持全量——用户否决；只让差异计算失败判失败——用户否决"
  - id: C03
    category: product
    source: user
    question: #14 选哪个方案
    choice: "方案①：本仓归档时把标记文件（PLAN_APPROVED、SPEC_MERGED、SLICES_APPROVED、SLICE_CHECKPOINTS.jsonl、DEPLOY_DONE）与 proposal / tasks / slices / deltas 一起 git add -f 入库，已归档且正文已入库的提案一并补加；另让 openlogos 写入的 PLAN_APPROVED 带 approved_at。"
    reason: "用户 2026-12-03 同意分批方案中「#14 用方案①、补 approved_at、已归档提案补加标记」的建议（「好的」）；标记文件只含时间戳、部署 ID、提交号与哈希，已核对无敏感内容"
    scope: "ui-provenance.ts、commands/next.ts；功能规格 §2.120；spec/flow-spec.md、spec/change-management.md；本仓归档提交的做法（不属规格）"
    rejected: "方案②维持现状——Team 时间线永远只有归档节点；改 .gitignore 开例外——受保护且需逐级取消忽略"
  - id: C04
    category: product
    source: user
    question: 本提案的范围边界
    choice: "本提案只做 #20 与 #14；#16（jest）与 #17（JUnit / Maven / Gradle）合为下一批另立提案"
    reason: "用户 2026-12-03 原话：「好的,把批次1生成提案吧」，批次 1 即 #20 + #14"
    scope: "本提案"
    rejected: "四条合一个提案——#17 体量大、评审轮次多，会拖住门禁修复的交付"
  - id: C05
    category: deployment
    source: policy
    question: 本提案是否部署、部署到哪个环境、怎么部署、怎么回滚、以什么为 smoke 证据
    choice: "部署到 test（登记表 proposal_default_env）；部署方式为登记表 test.deploy（mode script，scripts/deploy-local.mjs），提案通道执行 openlogos deploy --env test --channel proposal；回滚按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」——脚本失败时以本次回执记录的部署前安装态为准，成功落账后显式回滚以执行时 env show test 的 previous_ref 为准（规划时观测到 test 的 current_ref 为 cdec5c00，即 0.16.38，仅为观测值）；smoke 证据为 logos.config.json 的 smoke.command（node scripts/run-smoke.js）经 openlogos smoke --env test 的实际运行结果"
    reason: "env list 的 proposal_default_env 为 test；test 环境 deploy.mode 为 script（scripts/deploy-local.mjs）且 current_ref 非空；verify、layered、change-lint、next 都在全局 CLI 中"
    scope: "[deploy] 段、部署方案与 smoke 用例 delta、升版 0.16.39；不含 npm publish / tag"
    rejected: "不部署——用全局 CLI 推进的项目（含本仓）用不上"
unresolved: []
defaults:
  - "两个门禁原因：声明不可用为 layered_declaration_unusable（layers.declaration 给出 status 与 detail：invalid 时列出每个问题，scenario_unknown 时列出不存在的场景编号）；提案起点不可用为 layered_base_ref_unavailable（另给出 resolveProposalChangedFiles 的原因代码 not_git_repository / base_ref_missing / base_ref_unreachable / diff_failed 与明细）。都在环境预检通过之后、执行任何预跑命令之前判定，走 main_path_invalid 的同一出口：不执行预跑命令、不读取结果文件、result_source 为 none、不写 VERIFY_PASS。"
  - "门禁原因优先级：环境预检类原因 → test_change_set_invalid → layered_base_ref_unavailable → layered_declaration_unusable → main_path_invalid → main_path_over_limit → layered_set_empty → main_path_flaky → 其余既有顺序。起点与声明在前：它们不成立时集合本身不可信，主链路与空集合的判断没有意义。"
  - "shared_change: true 优先于两个新原因：声明的共享标志能读出为 true 时（§2.109.4 的独立采信规则不变：不要求声明 usable），按第 1 级扩大到全量，不判 layered_declaration_unusable 与 layered_base_ref_unavailable——作者主动要求全量时不需要起点与场景清单。"
  - "扩大规则只剩两种（§2.109.7）：no_active_change 与 shared_change_declared，都扩大到全量；第 2 级（按模块）整体删除，原因代码 declaration_missing、declaration_invalid、assessment_unknown、scenario_unknown、module_scope_unavailable、base_ref_unavailable 不再产生，JSON schema 的枚举保留供读取历史记录；layers.expansion.level 不再出现 \"module\"。"
  - "判失败时 layers 照常输出能算出的部分：expansion.level 为 \"none\"、reasons 为空；C、已识别场景与 delta 触及场景照常计算；起点不可用时没有改动文件，共享路径一项（layers.shared_paths）不出现。"
  - "免计次（§2.117.3）：layered_base_ref_unavailable 加入免计次原因（与 git 环境有关，不是修复迭代）；layered_declaration_unusable 照常计次（与 layered_set_empty 一样靠修改提案解决，属修复迭代）。"
  - "简易档：layered_declaration_not_expanded 警告不再产生；本提案之后两个档位的集合规则相同，tier 只决定 proposal_only 是否生效；验收报告级别标签「提案级（简易）」、enable --lite 参数、配置字段与 layered status 输出都保留不变。"
  - "change-lint 不改级别：affected_scenarios_missing、affected_scenarios_unknown 仍为警告（不计违规、不改退出码），提示文字改为「分层验收开启时，提案级验收将判失败」；unknown 的提示另加「说不清波及范围时写 shared_change: true」。"
  - "PLAN_APPROVED（#14）：openlogos next --auto 消费 plan-exit 门时，文件不存在则写单行 JSON {\"schema\":\"openlogos/plan-approved@1\",\"approved_at\":\"<ISO 8601>\"}；已存在（含 RunLogos 写的 UI provenance、旧版写的空文件）一律不改写。readPlanApproved / classifyProvenance 对该 body 判 legacy，与空文件相同；存在性语义不变。"
  - "本仓的标记入库做法不进规格：归档提交按 team-link 惯例 git add -f 加入 proposal.md、tasks.md、slices.json、deltas/ 与上述五个标记文件（不加 RUNLOGOS_*、verify-runs、reviews）；本提案归档时，一并为已入库正文的历史归档补加这些标记。Team 是否为已完成的需求重新还原时间线不在本提案控制内。"
  - "新增编号：功能规格 §2.120；需求验收条件前缀 AC-LAYERED-STRICT、AC-PLAN-APPROVED-AT；目标版本 0.16.39（升版前 cli/package.json 应为 0.16.38）；安装态 smoke 自 SMOKE-core-429 起。"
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
    reason: 扩大规则、门禁原因与优先级在 cli/src/lib/layered-verify.ts、commands/verify.ts 中改变，S13 的分层验收、简易档、报告与验收历史都经过这些代码
  - id: S32
    reason: 切片 checkpoint 的 eligible 取自同一份 computeLayeredPlan，按模块扩大的删除与两个新的执行前失败原因同样作用于 checkpoint
  - id: S27
    reason: layered_base_ref_unavailable 加入免计次原因（§2.117.3），implement 循环的 LOOP_ITERS 追加判断经过 commands/verify.ts 的这张表
  - id: S35
    reason: change-lint 的 affected_scenarios_missing、affected_scenarios_unknown 两条警告文字改变（cli/src/lib/change-lint.ts）
  - id: S24
    reason: next --auto 消费 plan-exit 门时写入的 PLAN_APPROVED 由空文件改为带 approved_at 的 JSON（ui-provenance.ts writePlanApprovedMarker）
  - id: S09
    reason: PLAN_APPROVED 的读取（readPlanApproved / classifyProvenance）决定 merge 前 UI provenance 的严宽分支，body 变化须证明仍判 legacy；status / next 以 PLAN_APPROVED 存在性派生 delta-writing
  - id: S08
    reason: sync 生成的指令文件中「分层验收开关」一段的简易档说明文字改变（cli/src/commands/init.ts），S08 的生成指令用例检查该段内容
```

## 变更概述
**#20：分层验收不再因提案缺陷扩大范围。** 分层开启时（完整档与简易档一致），提案级验收（含切片 checkpoint）遇到两类提案缺陷直接判 FAIL，不再扩大：「受影响场景」声明不可用（`missing` / `invalid` / `unknown` / `scenario_unknown`）→ `layered_declaration_unusable`；提案起点不可用（不是 git 仓库 / guard 缺 `baseRef` / `baseRef` 本地不可达 / 差异计算失败或超时）→ `layered_base_ref_unavailable`。两者都在执行任何预跑命令之前判定，报告写明具体问题与处理办法。扩大规则只剩「没有活跃提案」与「声明 `shared_change: true`」两种全量；按模块扩大整体删除。发布级验收与分层未开启的项目不受影响。change-lint 的两条警告级别不变，文字改为「分层开启时验收将判失败」。附带结果：两个档位的集合规则从此相同，`tier` 只决定 `proposal_only` 是否生效。

**#14：Team 时间线所需的时间。** `openlogos next --auto` 放行 plan-exit 门时写入的 `PLAN_APPROVED` 由空文件改为 `{"schema":"openlogos/plan-approved@1","approved_at":"<ISO 8601>"}`，已存在的文件不改写，读取方的存在性语义与 UI provenance 判定不变。本仓归档时把五个标记文件随正文一起强制入库，并为已入库正文的历史归档补加，使 Team 能按远端提交还原「写规格 → 切片 → 编码 → verify → 冒烟」各阶段的开始时间。

升版 0.16.39，部署到本机 test 环境并做安装态 smoke。
