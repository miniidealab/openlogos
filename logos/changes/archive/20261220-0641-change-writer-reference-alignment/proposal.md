# 变更提案：change-writer-reference-alignment
> 来源需求：openlogos #42 v0

> module: core | created: 2026-12-19

## 变更原因
来源：Team 需求池 openlogos #42（[想法] 精简主力 Agent 的防过度设计提示，要求对齐用户指定的参照）。

当前主力 Agent（尤其是 Codex）在按 `skills/change-writer/SKILL.md`（及英文版 `SKILL.en.md`）填写提案的「最小实现论证」段时，虽然有“先检索既有机制 / 为什么不能更小 / 本提案主动砍掉的”三问，但缺少“当用户已指定参照时应优先复用并逐项对齐实际行为”的明确约束，导致在用户已经给出明确参照实现时仍容易另起炉灶或引入缺乏依据的差异。

本次按 #42 原文要求，仅在 `change-writer` 技能「最小实现论证」逐段填写要点中补充一句精简提示，不新增任何检查、评分、审批或输出模板。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - `skills/change-writer/SKILL.md`（Step 4「逐段填写要点」第 89–92 行）与 `skills/change-writer/SKILL.en.md`（第 94–98 行）已存在「最小实现论证 / Minimal Implementation Rationale」填写要点，是所有主流宿主（Codex、Claude Code、OpenCode、Cursor、Antigravity、Pi、ZCode、Qoder、WorkBuddy）同步 `change-writer` 技能的唯一源头。
  - `cd cli && npm run build` 已内置随包资产生成步骤（`cli/scripts/build-bundled-assets.mjs`），会自动由 `skills/change-writer/SKILL.en.md` 重建 `plugin/skills/change-writer/SKILL.md` 并更新 `cli/asset-manifest.json`，无需另写同步脚本。
- 为什么不能更小：
  - 只改中文 `SKILL.md` 而不改 `SKILL.en.md` 会导致英文项目与 `plugin/skills/change-writer/SKILL.md` 副本缺失该句，破坏既有的双语技能同步约定。
  - 只改源码不部署到 `test`（本机 npm 全局包）：`openlogos sync` 分发的是全局包内随包技能，且本仓 `logos/environments.yaml` 配置了 `proposal_default_env: test`（D16），因此需按默认策略发布本机候选版本 `0.17.1` 并做安装态冒烟验证。
- 本提案主动砍掉的：
  - 不改 `cli/src/i18n.ts` 的 `proposalTemplate` 脚手架模板，避免新增输出模板项（严格遵守 #42“不新增检查、评分、审批或输出模板”及既有 UT-S09-360 契约）。
  - 不改 `change-lint`、`merge`、`guard`、`verify` 等任何 CLI 代码逻辑，不新增任何检查、评分或审批门禁。
  - 不改 `core-01-requirements.md`、`core-01-feature-specs.md`、`core-S09-change-management.md` 等不涉及行为变更的规格文档，只做最小规格闭包。
  - 不新增独立单测文件重复搭建项目初始化/同步验证（复用既有 `cli/test/s09-single-source-proposal.test.ts` 与验收预跑 `test-with-assets-check` / `UT-S09-361`），也不修改 `scripts/run-smoke.js` 分派（复用其自动发现 `scripts/smoke-*.mjs` 机制）。

## 变更类型
设计级（仅在 `skills/change-writer/SKILL.md` 与 `SKILL.en.md` 的「最小实现论证」填写要点中补充一句参照对齐提示，配套最小回归测试与 `0.17.1` 本机测试环境发布，不改 CLI 功能逻辑与门禁规则）

## 变更范围
- 影响的需求文档：无
- 影响的功能规格：无
- 影响的业务场景：无（仅涉及 S09 既有 `change-writer` 技能文案与对应测试规格 `core-S09-test-cases.md`）
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的技能：`skills/change-writer/SKILL.md`（Step 4「逐段填写要点」→「最小实现论证」补充一句参照对齐原话）、`skills/change-writer/SKILL.en.md`（Step 4「Section-by-section pointers」→「Minimal Implementation Rationale」成对补充对应英文一句）
- 影响的测试规格：`logos/resources/test/core-S09-test-cases.md`（新增 UT-S09-605）；`logos/resources/test/smoke/core-smoke-test-cases.md`（新增 SMOKE-core-479）
- 影响的部署方案：`logos/resources/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md`（新增 0.17.1 本机测试环境发布）
- 影响的代码：随包构建产物 `plugin/skills/change-writer/SKILL.md` 与 `cli/asset-manifest.json`（由 `cd cli && npm run build` 自动同步）、在既有 `cli/test/s09-single-source-proposal.test.ts` 中新增 `UT-S09-605`、升版 `0.17.1`（`node cli/scripts/bump-version.mjs 0.17.1`）与 `CHANGELOG.md`、新增自动发现的安装态 smoke runner `scripts/smoke-change-writer-reference-alignment-0-17-1.mjs`（覆盖 `SMOKE-core-479`，不改 `scripts/run-smoke.js`）

## 部署影响
- 是否需要部署：是
- 部署原因：change-writer 技能随全局包 `@miniidealab/openlogos` 分发，各项目需在全局包更新后执行 `openlogos sync` 才能拿到新提示；本仓 `logos/environments.yaml` 配置了 `proposal_default_env: test`，按 D16 默认部署到 `test`
- 影响环境：test
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（`openlogos deploy --env test --rollback` 回退至部署前的 `previous_ref`）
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
    reason: "仅修改技能提示文案与本机发布元数据，不读写任何业务或项目数据格式"
  compatibility:
    status: none
    reason: "不改变 proposalTemplate、change-lint、merge、guard、verify 等任何 CLI 行为或校验门禁；现有提案与测试完全兼容"
  security_privacy:
    status: none
    reason: "不涉及权限、凭据、guard 保护范围或外部网络访问"
  public_release:
    status: none
    reason: "仅发布候选版本 0.17.1 到本机 test 环境，不 npm publish、不打 tag、不发布 GitHub Release、不部署官网"
  external_commitment:
    status: none
    reason: "不新增或修改任何 CLI 参数、JSON 契约或对外协议"
decisions:
  - id: C01
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），复用 scripts/deploy-local.mjs 本机全局安装候选版本 0.17.1；回滚以部署后 previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 取证"
    reason: "logos/environments.yaml 配置 proposal_default_env=test，deploy.mode=script、script=scripts/deploy-local.mjs，无 require_approval/promote_from/require_release_pass/manual_acceptance；env show test 显示 current_ref=4721dc1b0d6f（非 null，可回滚）；smoke 有默认调度器 scripts/run-smoke.js"
unresolved: []
defaults:
  - id: C02
    category: design
    choice: "仅在 skills/change-writer/SKILL.md 的「最小实现论证」逐段填写要点中按 #42 原文增加一句：「用户指定参照时，优先复用其实现，逐项对齐实际行为，只保留有明确需求或可验证技术依据的差异。」并在 skills/change-writer/SKILL.en.md 对应段成对增加等价英文一句，由 npm run build 自动重建 plugin/skills/change-writer/SKILL.md 与 cli/asset-manifest.json；不修改 proposalTemplate、不新增检查/评分/审批/模板"
    reason: "严格遵循 #42 简述与防过度设计原则；中英文根权威成对维护可同时覆盖 Codex、Claude Code、Cursor、Antigravity、Pi 等所有宿主的 sync 产物"
  - id: C03
    category: verification
    choice: "在既有 cli/test/s09-single-source-proposal.test.ts 中新增单测 UT-S09-605，核对 skills/change-writer/SKILL.md「最小实现论证」与 SKILL.en.md「Minimal Implementation Rationale」各自包含对应参照对齐原句且位置正确（插件副本一致性与不增校验复用既有 test-with-assets-check 与 UT-S09-361，不重复建项目）；新增由 scripts/run-smoke.js 自动发现的安装态 smoke runner（不改调度器）覆盖 SMOKE-core-479，在源码树外隔离临时仓库中设置 HOME/USERPROFILE 指向临时目录并配置 OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC=1 与 OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL=1，经全局 0.17.1 CLI 执行 Codex init 与删句后 sync，核对 .agents/plugins/openlogos/skills/change-writer/SKILL.md 的「最小实现论证」正文首次分发与同步恢复"
    reason: "对齐 cli/src/commands/init.ts 的真实 Codex 插件技能目录，避免触碰用户个人插件目录 ~/plugins/openlogos，并复用既有双语单测、资产预检与自动发现机制避免重复验证"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无（单测 UT-S09-605 静态核对双语根文件对应段落，不依赖特定宿主平台；安装态 smoke SMOKE-core-479 在源码树外独立临时目录中隔离 HOME/USERPROFILE 并设置 `OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC=1`、`OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL=1`，调用全局 `openlogos` CLI 执行 Codex `init` 与移除目标句后 `sync`，核对 `.agents/plugins/openlogos/skills/change-writer/SKILL.md`「最小实现论证」正文）
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S09
    reason: "修改 skills/change-writer/SKILL.md 与 SKILL.en.md 的「最小实现论证」填写要点并新增 UT-S09-605，既有 S09 change-writer 静态文本测试（如 UT-S09-362～364）位于本场景"
```

## 变更概述
按 Team 需求 #42，在 `skills/change-writer/SKILL.md` Step 4「逐段填写要点」的「最小实现论证」中仅追加一句原话：“用户指定参照时，优先复用其实现，逐项对齐实际行为，只保留有明确需求或可验证技术依据的差异。”并在 `skills/change-writer/SKILL.en.md` 对应位置成对追加等价英文一句。不新增任何检查、评分、审批或输出模板，也不修改 `proposalTemplate` 与 `change-lint` 判据。

合并规格后，经 `cd cli && npm run build` 自动重建随包插件技能副本（`plugin/skills/change-writer/SKILL.md`）与 `cli/asset-manifest.json`，在既有 `cli/test/s09-single-source-proposal.test.ts` 中补齐单测 UT-S09-605 校验中英文「最小实现论证」的参照对齐原句与位置（随包副本一致性与无新增校验复用既有预检与单测）；随后升版候选版本 `0.17.1` 并部署到本机 `test` 环境，通过自动发现的安装态冒烟用例 SMOKE-core-479（隔离用户 HOME 与 Codex 个人插件同步）验证 Codex 官方插件目录 `.agents/plugins/openlogos/skills/change-writer/SKILL.md` 的首次分发与 `sync` 恢复链路。
