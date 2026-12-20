# 变更提案：fix-project-yaml-counters-and-index

> module: core | created: 2026-12-20
> 来源需求：openlogos #37 v0；openlogos #41 v0

## 变更原因
来源：Team 需求池 openlogos #37 与 openlogos #41。

1. **#37 场景计数器落后与场景登记缺失**：本仓 `logos/logos-project.yaml` 中 `scenario_counter.next_id` 为 `46`，但工作树中已存在 `core-S46-smoke-manual-acceptance.md` 与 `core-S46-test-cases.md`（S46 已被占用）；同时 `scenarios[]` 缺少磁盘已落盘的 14 个场景（`S02`、`S03`、`S04`、`S06`、`S07`、`S12`、`S36`、`S37`、`S38`、`S41`、`S42`、`S43`、`S44`、`S46`）。下一个新建场景按计数器取号会与 S46 撞号。
2. **#41 资源索引含 25 项失效路径**：本仓 `logos/logos-project.yaml` 的 `resource_index` 共 204 项，经逐项校验磁盘存在性，其中 25 项在工作树中不存在——包括 4 项已清空的历史 `baseline-seed-runs/seed-core-0001/` 临时运行产物、20 项未落盘/已移除的架构/场景/追踪矩阵/决策路径（含 `core-99-traceability-matrix.md`、`core-S18-resource-index-sync.md`、`core-D01`/`D02` 等）及 1 项失效的 `logos/spec/release-process.md`（同时被 `release_workflows.cli_tag_release.references` 引用）。AI 与开发者按索引查阅时会踩空。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - `cli/test/s18-sync-resource-index.test.ts` 已存在 S18 的资源索引单测与场景测试（`UT-S18-01`～`12`、`ST-S18-01`），可直接在其内补充一条针对本仓 `logos/logos-project.yaml` 完整性的静态防复发单测 `UT-S18-13`，复用既有测试文件与 OpenLogos reporter。
  - `logos/environments.yaml` 已配置 `proposal_default_env: test` 且 `scripts/deploy-local.mjs` 支持在不升版情况下对当前提交执行本机 `test` 隔离构建、安装与复核，`scripts/run-smoke.js` 已有通用安装态冒烟检查。
- 为什么不能更小：
  - 只把 `scenario_counter.next_id` 改成 `47` 而不补录缺失的 `scenarios[]` 项，或只删部分失效 `resource_index` 路径，都会使本仓 `logos/logos-project.yaml` 仍残留 #37 / #41 明确指出的不一致；不补一条仓内不变量单测 `UT-S18-13`，后续提交仍可能再次引入失效路径或计数器落后。
- 本提案主动砍掉的：
  - 不改 CLI 的 `sync-resource-index`、`merge`、`status`、`next` 等业务代码（#37 与 #41 均明确限定只修复本仓 `logos/logos-project.yaml` 数据问题，不改动通用 CLI 行为）。
  - 不补写历史上从未落盘的 20 份文档正文，只按磁盘真实文件清理失效索引，保留全部 179 条有效索引及既有描述。
  - 不升版（保持 `0.17.1`）、不新增专用 smoke 用例与 runner（复用既有 `scripts/deploy-local.mjs` 与通用安装态冒烟）。

## 变更类型
代码级（修复本仓 `logos/logos-project.yaml` 的 `scenario_counter`、`scenarios[]`、`resource_index[]` 及 `release_workflows` 失效引用，并在既有 `cli/test/s18-sync-resource-index.test.ts` 补一条防复发单测 `UT-S18-13`，不改动 CLI 生产代码）

## 变更范围
- 影响的需求文档：无
- 影响的功能规格：无
- 影响的业务场景：无（仅涉及 S18 测试规格 `core-S18-test-cases.md` 新增 `UT-S18-13`）
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的测试规格：`logos/resources/test/core-S18-test-cases.md`（新增 `UT-S18-13`）
- 影响的部署方案：`logos/resources/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md`（新增本提案复用 `scripts/deploy-local.mjs` 部署 `test` 的说明）
- 影响的代码与项目元数据：`logos/logos-project.yaml`（`scenario_counter.next_id` 更新为 `47`、补齐 14 个缺失场景、清理 25 条失效 `resource_index` 与 1 条失效 `release_workflows` 引用）、`cli/test/s18-sync-resource-index.test.ts`（新增 `UT-S18-13`）

## 部署影响
- 是否需要部署：是
- 部署原因：本仓 `logos/environments.yaml` 配置了 `proposal_default_env: test`（D16），按默认策略在提案提交上复用 `scripts/deploy-local.mjs` 执行 `test` 环境部署与通用安装态冒烟复核（保持当前版本 `0.17.1`，不升版）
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
    reason: "仅修正本仓 logos/logos-project.yaml 既有元数据与索引条目，不改变 schema 或数据格式"
  compatibility:
    status: none
    reason: "不改变 CLI 运行时逻辑与命令输出契约；现有有效索引与场景条目及描述全部保留"
  security_privacy:
    status: none
    reason: "不涉及权限、凭据、guard 规则或外部网络访问"
  public_release:
    status: none
    reason: "仅按 proposal_default_env 在本机 test 环境复用 deploy-local.mjs 部署复核，不升版、不打 tag、不公开发布"
  external_commitment:
    status: none
    reason: "不改变任何对外 CLI 参数、JSON 契约或公共规范"
decisions:
  - id: C01
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），复用 scripts/deploy-local.mjs 保持 0.17.1 对当前提交执行本机全局部署复核；回滚以部署后 previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 复用既有通用安装态用例（不新增专用 smoke 用例）"
    reason: "logos/environments.yaml 配置 proposal_default_env=test，deploy.mode=script、script=scripts/deploy-local.mjs，按 D16 默认部署；本次不改随包 CLI 代码，故保持 0.17.1 且复用既有通用冒烟"
unresolved: []
defaults:
  - id: C02
    category: design
    choice: "在 logos/logos-project.yaml 中将 scenario_counter.next_id 从 46 更新为 47，按编号补齐磁盘已有但漏登记的 14 个场景（S02/S03/S04/S06/S07/S12 不强行归入未定义 feature；S36/S37/S38/S44 归 F04；S41/S42/S43/S46 归 F05）；删除 25 条磁盘不存在的 resource_index 失效条目（含 4 条已清空 baseline-seed-runs 产物、20 条未落盘/历史路径、1 条失效 logos/spec/release-process.md）并同步清理 release_workflows.cli_tag_release.references 中的 logos/spec/release-process.md，其余 179 条有效索引及描述原样保留"
    reason: "严格对齐仓库当前磁盘事实，完整解决 #37 与 #41，不编造不存在的文档也不破坏已有有效描述与 feature 分组"
  - id: C03
    category: verification
    choice: "在既有 cli/test/s18-sync-resource-index.test.ts 中新增单测 UT-S18-13，静态校验本仓 logos/logos-project.yaml 的 scenario_counter.next_id > 最大已用场景号、磁盘全部场景号均在 scenarios[] 中、resource_index[] 路径全存在且无重复、release_workflows.*.references 路径全存在"
    reason: "用最小静态单测锁定本仓元数据的长期一致性，防止 #37 与 #41 再次复发"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无（`UT-S18-13` 为纯静态文件系统核对，全平台自动运行）
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S18
    reason: "修复本仓 logos/logos-project.yaml 资源索引与场景计数器，并在 core-S18-test-cases.md 新增 UT-S18-13"
```

## 变更概述
一次性修复 Team 需求 #37 与 #41 指出的本仓 `logos/logos-project.yaml` 两类元数据漂移：将 `scenario_counter.next_id` 从 `46` 推进至 `47` 并补齐磁盘已有但未登记的 14 个场景（`S02`～`S04`、`S06`、`S07`、`S12`、`S36`～`S38`、`S41`～`S44`、`S46`）；逐项清理 25 条工作树中不存在的 `resource_index` 失效路径（4 条历史 `baseline-seed-runs` 临时产物、20 条未落盘/已移除主文档与决策路径、1 条失效 `logos/spec/release-process.md`）及 `release_workflows` 中的同一失效引用，完整保留其余 179 条有效索引及描述。

同时在既有 `cli/test/s18-sync-resource-index.test.ts` 中补齐防复发单测 `UT-S18-13`，并按 D16 在提案提交上复用 `scripts/deploy-local.mjs` 执行本机 `test` 部署与既有通用安装态冒烟验收。
