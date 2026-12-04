# 变更提案：flow-marker-timestamps

> module: core | created: 2026-12-04
> 来源需求：openlogos #24 v0

## 变更原因
来源：Team 需求池 openlogos #24（PLAN_APPROVED 标记统一带批准时间）及其 2026-12-03 补充评论；RunLogos 侧配套提案 plan-approved-record-approved-at（driver 写入或补写 `requested_at` 与 `approved_at`）。

Team 按远端提交中的流程标记还原提案时间线，要给出「写提案、批准方案、写规格、合并规格」四段时间，取值约定为：批准方案开始 = `PLAN_APPROVED.requested_at`，写规格开始 = `PLAN_APPROVED.approved_at`，合并规格开始 = `SPEC_MERGED.started_at`。openlogos 现状有四处缺口：

1. `cli/src/lib/ui-provenance.ts` `writePlanApprovedMarker` 带 UI provenance 的分支只写 `{ui_prototype_rendered, pages, hashes}`，不带 `approved_at`，且整文件覆盖，已有的时间会被冲掉。
2. 不带 provenance 的分支只在文件不存在时写 `{"schema":"openlogos/plan-approved@1","approved_at":…}`；标记已存在但没有时间（空文件，或 driver 先写的确认信息）时不补。但在 openlogos 内这一情形不可达：`PLAN_APPROVED` 一旦存在，派生即离开 `ready-to-delta`（`cli/src/lib/flow-derive.ts:413`、`:601`），`next --auto` 只在消费 plan-exit 时调用写入函数（`cli/src/commands/next.ts:830`），不会对已有标记再执行批准。已有标记的写入方是 RunLogos driver，补写由它负责（评审 proposal-r1 F1）。
3. 规格（功能规格 §2.120.7、`spec/flow-spec.md`「plan 门放行写入的 `PLAN_APPROVED` 内容」、`spec/change-management.md`）只约定了 `next --auto` 新写入时带时间，没有把 `approved_at` / `requested_at` 定为所有写入方都须遵守的 `PLAN_APPROVED` 内容约定，也没有要求改写时保留。
4. `openlogos merge` 首次合并写 `SPEC_MERGED`（安装版无论有无 delta 都经直接合并写 `type: merge_complete` 记录，`cli/src/commands/merge.ts:567`、`cli/src/lib/merge-direct.ts:410`）时只有 `completed_at`（首次合并完成时刻），没有合并开始时刻。

影响：runlogos 已归档提案中 302 个 `PLAN_APPROVED` 是空文件，带原型确认信息的全部没有时间；Team 提案页时间线「写规格」显示「—」（例如 RunLogos 提案 fix-driver-menu-keys-and-review-close-display）。用户 2026-12-03 确认只要求以后的提案记得下来，不回填存量。

另：上一提案 merged-target-protection（0.16.43）部署后补跑全量回归，UT-S09-541（`cli/test/s09-layered-tier-switch.test.ts`）因 0.16.36 基准只把简易档一段列为允许差异、未列入 0.16.43 新增的「合并之后改规格」一条而失败 1 条（只是用例期望未更新，已如实记在 `deployment-report.md`）。它与 #24 无关，但本提案部署前要求全量回归为绿，故作为本提案内独立追溯、排在最前的前置修复一并交付（决策 C07）。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - `writePlanApprovedMarker` 是 openlogos 唯一的 `PLAN_APPROVED` 写入函数，生产调用只有 `next.ts:162` `writePlanApproved`（只传目录，走不带 provenance 的分支，首次批准已写 `approved_at`，`ui-provenance.ts:123`）。该路径行为不变，仍以 UT-S24-37 / 38 / 39 / 41 验收；带 provenance 的分支在 openlogos 内没有生产调用，只按函数契约补时间。
  - RunLogos 的原型批准由 driver 自己生成带时间的内容（`runlogos/src/main/driver/plan-provenance.js:123`、`:279`），覆盖时保留合法 `approved_at` 及不晚于它的 `requested_at`；openlogos 的函数契约与之对齐，不另立规则。
  - 时间合法性复用 `parseStrictTimestampMs`（`SLICES_APPROVED.approved_at` 的读取已在用，拒绝坏时间与无时区时间），不另写校验。
  - 读取方 `readPlanApproved` / `classifyProvenance` 只看 `ui_prototype_rendered` / `pages` / `hashes`，忽略其他字段；派生只看存在性。新增或保留时间字段不改变任何判定，读取侧零改动。
  - `SPEC_MERGED` 的首次合并（有无 delta）都经 `mergeDirect` 准备的同一份 `merge_complete` 记录、随规格同一事务落盘（`merge-direct.ts:410`）；`started_at` 加在这份记录上即可，无需新写入点。增量修正（`merge-amend.ts`）以 `...plan.record` 展开旧记录，`completed_at` 正是这样保留的，`started_at` 自然保留。
- 为什么不能更小：只改代码不改规格，RunLogos 与第三方写入方没有可遵循的约定（需求原文明确要求写进规格）；`started_at` 若推迟到下一提案，Team 时间线仍缺「合并规格」一段（Team 对账只读 `PLAN_APPROVED` 与 `SPEC_MERGED` 两处时间，`runlogos/team/apps/worker/src/reconcile.ts:283`）。
- 本提案主动砍掉的：
  - 不回填存量提案的空 `PLAN_APPROVED` 与缺 `started_at` 的 `SPEC_MERGED`（用户 2026-12-03 确认）。
  - openlogos 不对已存在的 `PLAN_APPROVED` 补时间：openlogos 内没有「标记已存在且正在批准」的可达入口；若改成每次推进都补当前时间，隔天恢复的提案会把恢复日记成批准日（评审 proposal-r1 F1）。已有标记由其写入方（RunLogos driver）按规格约定带时间。
  - 不改旧回归测试模式（`OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY`，仅 `NODE_ENV=test` 下生效）写的 `no_delta_spec_complete` 标记：安装版永不走该路径，不属于契约（评审 proposal-r1 F2）。
  - openlogos 不估算 `requested_at`：`ready-to-delta` 是派生态、没有持久化的进入时刻，CLI 拿不到确切值；按需求评论省略，由 RunLogos driver 补写（C02）。
  - 不给 `SLICES_APPROVED`、`VERIFY_PASS` 等其他标记加时间字段，Team 时间线目前不需要。
  - 不改读取方、不新增 `status` / `next` 输出字段：时间只供 Team 从远端提交读取。
  - 带 provenance 的 body 不新增 `schema` 字段，只补时间，避免与 RunLogos 渲染面板写入的 body 形态分叉。

## 变更类型
需求级（新增 `PLAN_APPROVED` 内容约定与 `SPEC_MERGED.started_at` 验收条件；功能规格新增一节、修订 §2.120.7 / §2.120.8；两个流程标记的内容约定变化）

## 变更范围
- 影响的需求文档：`logos/resources/prd/1-product-requirements/core-01-requirements.md` — AC-PLAN-APPROVED-AT-01～03 不变（`next --auto` 首次批准写时间、已存在不改写、读取不变）；新增 AC-PLAN-APPROVED-AT-04（带原型确认信息的写入带 `approved_at`，覆盖时保留已有合法时间）、AC-PLAN-APPROVED-AT-05（规格层内容约定：任何写入方都带 `approved_at`、改写保留时间、读取方兼容空文件）与 AC-SPEC-MERGED-START-01～03（安装版首次合并——有 delta 与无 delta——写 `started_at`；增量修正与幂等调用不改写；提交后清理失败的时间归属），以及 0.16.44 安装态一条
- 影响的功能规格：`logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` — 新增 §2.124「流程标记的时间字段（flow-marker-timestamps）」；修改 §2.120.7（补「内容约定见 §2.124」）与 §2.120.8 最后一条（provenance body 的时间由写入方带上）
- 影响的业务场景：`core-S09-change-lifecycle.md` — 修改「S09 放行『批准方案』门时写入批准时间」小节的追溯与 EX-9.72 副作用说明（已有标记的时间由其写入方负责），新增「S09 合并写入开始时间」小节
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的方法论规范：`spec/flow-spec.md`（「plan 门放行写入的 `PLAN_APPROVED` 内容」补全写入方内容约定）；`spec/change-management.md`（`PLAN_APPROVED` 载体一节补写入方约定）；`spec/cli-json-output.md`（「SPEC_MERGED 结构」加 `started_at`）
- 影响的技能：无
- 影响的测试规格：`core-S24-test-cases.md`（UT-S24-37～41 不变，新增 UT-S24-42 起：带 provenance 的写入带时间并保留已有时间）；`core-S09-test-cases.md`（新增 `SPEC_MERGED.started_at` 用例，以默认环境调用真实 CLI 覆盖有 delta 与无 delta 首次合并；修改 UT-S09-541 的允许差异）；`test/smoke/core-smoke-test-cases.md`（0.16.44 安装态 smoke）
- 影响的部署方案：`core-01-deployment-plan.md` — 新增 0.16.44 本机测试环境发布
- 影响的代码：`cli/src/lib/ui-provenance.ts`（`writePlanApprovedMarker` 带 provenance 的分支）；`cli/src/commands/merge.ts`（命令入口取开始时刻并传入直接合并）与 `cli/src/lib/merge-direct.ts`（`merge_complete` 记录加 `started_at`）；`cli/test/s09-layered-tier-switch.test.ts`（UT-S09-541 比较前去掉新规则一行）；升版与 CHANGELOG；安装态 smoke runner

## 部署影响
- 是否需要部署：是
- 部署原因：`PLAN_APPROVED` 与 `SPEC_MERGED` 由全局安装的 CLI 写入，RunLogos driver 调用的是本机全局 `openlogos`；只有升版并安装后，新提案的流程标记才带时间
- 影响环境：test（本机全局，登记表 proposal_default_env）
- 是否涉及数据迁移：否（不回填存量标记）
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
    reason: "只在提案目录的 PLAN_APPROVED / SPEC_MERGED 中新增或保留时间字段；不回填存量，不改结果文件、验收历史与部署记录"
  compatibility:
    status: required
    reason: "AC-PLAN-APPROVED-AT-02 继续保证 next --auto 遇到已有 PLAN_APPROVED（空文件或任何 body）时文件字节不变，CLI 不对已有标记补写时间（评审 proposal-r2 F1）；兼容性变化只在 writePlanApprovedMarker 带原型确认信息的分支：由整文件覆盖改为带 approved_at 并保留已有合法时间（C05）。SPEC_MERGED 只新增可选字段 started_at。读取方只认存在性与 UI 字段，判定不变"
  security_privacy:
    status: none
    reason: "不新增网络访问、凭据或个人信息；时间为 UTC ISO 8601"
  public_release:
    status: none
    reason: "只部署到本机 test 环境，不 npm publish、不打 tag；公开发布另行决定"
  external_commitment:
    status: none
    reason: "SPEC_MERGED 新增可选字段 started_at，按 cli-json-output 增量兼容规则，不改既有字段；Team 与 RunLogos 的取值约定由需求 #24 评论给出，本提案照此实现"
decisions:
  - id: C01
    category: product
    source: user
    choice: "只要求以后的提案记得下来，不回填存量的空 PLAN_APPROVED 与缺 started_at 的 SPEC_MERGED"
    reason: "用户 2026-12-03 在 #24 评论中确认"
  - id: C02
    category: compatibility
    source: user
    choice: "openlogos 写 PLAN_APPROVED 时不写 requested_at（命令行拿不到进入等待批准的确切时刻），由 RunLogos driver 在放行成功后补写；openlogos 唯一会改写已有标记的路径是带原型确认信息的写入分支，按 C05 保留其中合法的 approved_at 及不晚于它的 requested_at"
    reason: "#24 评论第 2 条：命令行拿不到确切时刻时可以省略，但改写时必须保留。ready-to-delta 是派生态、无持久化进入时刻；若以放行时刻充当 requested_at，driver 按「保留」规则将无法写入更准确的值"
  - id: C03
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），按通用方案 scripts/deploy-local.mjs 本机全局安装 0.16.44；回滚以部署后 data.previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 取证"
    reason: "env show test：当前 758d8f66（0.16.43）、上一版本 41c96891；deploy 与 smoke 通道与前几个提案相同，均有已合并依据"
unresolved: []
defaults:
  - id: C04
    category: compatibility
    choice: "PLAN_APPROVED 的写入契约以实际批准事件验收（评审 proposal-r1 F1）：openlogos 的生产写入只有 next --auto 消费 plan-exit 一处，行为不变——标记不存在时写 {schema: openlogos/plan-approved@1, approved_at: 当前时刻}；已存在时不改写（派生上已离开 ready-to-delta，openlogos 不会对已有标记再执行批准）；重复推进不刷新时间。规格层另立所有写入方都须遵守的内容约定：写入时必须带 approved_at（批准时刻，UTC ISO 8601）；改写或升级已有标记时保留其中合法的 approved_at 及与之配对、不晚于它的 requested_at；读取方仍兼容空文件与无时间的 body。已有标记缺时间的补写由该标记的写入方（RunLogos driver）在其批准事件中完成"
    reason: "需求 #24 建议的「放行时发现标记存在但没有时间就补上」在 openlogos 内没有可达入口（flow-derive.ts:413、:601；next.ts:830）；对已有标记在非批准时刻补当前时间会把恢复日记成批准日。以 UT-S24-37～41（首次写时间、已存在不改写、重复不刷新）与 RunLogos plan-provenance.js:123、:279 的真实批准事件分别验收两条写入路径"
  - id: C05
    category: compatibility
    choice: "writePlanApprovedMarker 带原型确认信息的分支（openlogos 内无生产调用，按函数契约补齐）：写入 {ui_prototype_rendered, pages, hashes} 加 approved_at——已有标记为 JSON 对象且 approved_at 能被 parseStrictTimestampMs 解析则沿用，否则取当前时刻；已有标记中合法且不晚于最终 approved_at 的 requested_at 一并保留，否则不写 requested_at；已有标记不存在或已读出而内容无效（空、非 JSON、不是 JSON 对象）时按无旧时间处理；已有标记存在但读取失败时不写入、保留原文件并报告失败（评审 delta-r1 F1）；不新增 schema 字段"
    reason: "需求「任何写入方（含带原型确认信息的分支）都必须带 approved_at，改写或升级已有标记时保留原来的 approved_at」；driver 实际覆盖、进入 RunLogos plan-provenance.js 的 mergeExistingTimes 时，已有合法 approved_at 的保留结果与之一致（已有有效原型确认记录时 RunLogos 跳过写入、保留原字节，评审 delta-r2 F5），读取失败时两侧都不写入；已有 approved_at 无效时本仓仍保留合法且不晚于新时间的 requested_at，RunLogos 不保留，此跨仓差异写入功能规格 §2.124.2、按本仓行为验收（评审 delta-r1 F5）；不加 schema 以免与 RunLogos 渲染面板写入的 body 形态分叉，读取方不依赖 schema"
  - id: C06
    category: compatibility
    choice: "SPEC_MERGED.started_at 加在安装版首次合并的 merge_complete 记录上（评审 proposal-r1 F2）：安装版无论有无 delta 都经 runDirectMerge → mergeDirect 写这份记录，取值为该次 openlogos merge 命令开始执行的时刻（命令入口、任何检查之前取 new Date().toISOString()，传入 mergeDirect），与 completed_at、test_change_set、merge_baseline 同在一份记录、随规格同一事务落盘。时间归属按事务提交结果（评审 proposal-r1 F3）：记录由哪次命令的事务提交落盘，started_at 就是那次命令的开始时刻——该次命令即使在提交后清理失败而非零退出（merge-direct.ts:555 档 C），已落盘记录中的时间仍归属该次，之后相同 delta 重跑走 already-merged、不改写；准入拒绝与确认已回滚的失败不落盘记录，下一次成功落盘的命令取其自身开始时刻。增量修正与 --restore-drift 以 ...plan.record 沿用旧记录（旧记录没有则不补）；already-merged 不写。旧回归测试模式（NODE_ENV=test 且 OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY=1）写的 no_delta_spec_complete 不在契约内、不改。验收用默认环境调用真实 CLI，分别覆盖有 delta 与无 delta 首次合并，核对 started_at 不晚于 completed_at 且既有 merge_baseline 照常存在"
    reason: "#24 评论第 1 条：与 completed_at 同处写入，Team 以它作为「合并规格」阶段的开始（reconcile.ts:283 只读这两处时间）；记录与规格同事务落盘，时间天然跟随提交结果；增量修正保留与 completed_at「首次合并时间，增量修正不改写」口径一致"
  - id: C07
    category: compatibility
    choice: "UT-S09-541 修正作为本提案内独立追溯的前置修复（评审 proposal-r1 F4）：比较新生成指令与 0.16.36 基准前，除既有的简易档一段外，再去掉 0.16.43 新增的「合并之后改规格」一条（中英文同一定位方式）；不改 test/golden/ 下的 0.16.36 基准文件；测试规格 UT-S09-541 的期望文字同步说明两处允许差异。它不挂在 #24 的任何验收条件下，规划切片时单列为第一片、只含该测试改动；#24 的验收只看 AC-PLAN-APPROVED-AT-04～05、AC-SPEC-MERGED-START-01～03 与对应用例；部署前全量回归在包含两项改动的版本上执行"
    reason: "评审建议把基准修复作为独立前置修复交付；本提案以「同提案内单列、首片、独立追溯」实现其独立性与前置顺序，而不另立提案：guard 同一时间只有一个活跃提案，另立前置提案须中断本提案；该修复只改测试，不升版不部署，单独成案时也只会是一个不部署的纯测试提案，其验收与本提案切片 checkpoint 等价。基准文件代表 0.16.36 的真实产物，改它会失去「既有段落逐字不变」的证据意义"
```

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
    reason: "merge 写 SPEC_MERGED 增加 started_at；批准方案时间的场景小节修改；UT-S09-541 期望修正"
  - id: S24
    reason: "writePlanApprovedMarker 带原型确认信息的写入契约（带 approved_at、覆盖时保留已有合法时间，C05）；next --auto 放行 plan-exit 的既有行为由 UT-S24-37～41 继续验收（已有标记字节不变）"
```

## 变更概述
把时间字段定为两个流程标记的内容约定，供 Team 还原「批准方案、写规格、合并规格」三段的开始时间：

- **`PLAN_APPROVED`**：规格层把时间定为所有写入方的内容约定——写入必须带 `approved_at`，改写或升级已有标记时保留合法的 `approved_at` 及不晚于它的 `requested_at`，读取方兼容空文件（C04）。openlogos 的 `next --auto` 首次批准已写时间、已存在不改写，行为不变；带原型确认信息的写入函数分支补上 `approved_at` 并按同一规则保留已有时间（C05）。openlogos 不写 `requested_at`，由 RunLogos driver 补写（C02）；已有标记缺时间也由其写入方在批准事件中补。读取方与派生不变。
- **`SPEC_MERGED`**：安装版首次合并（有无 delta 都写 `merge_complete` 记录）在 `completed_at` 旁加 `started_at`（落盘该记录的那次命令的开始时刻，随事务提交）；增量修正沿用旧值，已合并的重跑不改写（C06）。
- 规格层：功能规格新增 §2.124 并修订 §2.120.7 / §2.120.8，`spec/flow-spec.md`、`spec/change-management.md`、`spec/cli-json-output.md` 同步；不回填存量（C01）。

另含一项独立追溯、排在首片的前置修复：UT-S09-541 的允许差异（C07），不挂在 #24 的验收条件下。升版 0.16.44 并部署到本机 test。RunLogos 渲染面板与 driver 写入时保留 openlogos 已写的时间、Team 认新字段的还原规则，分别由 RunLogos 提案 plan-approved-record-approved-at 与 Team 侧负责，不在本提案内。
