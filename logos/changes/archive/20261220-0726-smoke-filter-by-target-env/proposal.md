# 变更提案：smoke-filter-by-target-env

> module: core | created: 2026-12-20
> 来源需求：openlogos #38 v0

## 变更原因
来源：Team 需求池 openlogos #38（`[想法] 冒烟用例按「目标环境」列筛选，只要求当前环境的用例`）。

现状：smoke 测试用例规格表支持「目标环境」列（如 `runlogos-s97-smoke` 的 `core-production-smoke-test-cases.md` 分别定义了 `SMOKE-prod-01` 目标环境 `production` 与 `SMOKE-staging-01` 目标环境 `staging`），但 `openlogos smoke` 的 `extractSmokeDefinedIds`、`resolveSmokeCaseSet` 与 `checkSmokeCoverage` 均不按目标环境筛选用例。结果每次冒烟都要求 `logos/resources/test/smoke/` 下全部自动 SMOKE 用例有结果，否则因 `incomplete_coverage` 失败；多环境产品（预发 + 生产）的 runner 被迫为其他环境用例写 `skip` 凑覆盖。2026-12-09 RunLogos Team 版本化发布演练（产品 S97 冒烟 0.2.0）预发冒烟即因此失败（定义 2 条、通过 1 条、失败 0 条）。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - `cli/src/lib/smoke-coverage.ts` 的 `extractSmokeIdSetsFromContent()` 已逐行扫描 smoke 规格 Markdown 表格；只需扩展一个结构化提取函数记录每条自动用例的「目标环境」列值（缺列、空值或通配词视为不限定环境）。
  - `cli/src/lib/environments.ts` 的 `resolveEnvironment()` 已实现环境登记表 `id` 与 `aliases` 的权威解析，可直接复用做目标环境词元归一化（确保本仓 `core-smoke-test-cases.md` 中的 `staging`/`local`/`local-global` 经登记表别名正确匹配 `test`）。
  - `cli/src/commands/smoke.ts` 的 `filterScopedResults()` 已实现「已定义但不在当前应覆盖集合 S 中的结果行忽略，不污染统计与 `evaluateEnvEvidence`」，可直接复用支持单模块与多模块场景的环境筛选。
- 为什么不能更小：
  - 只过滤 `extractSmokeDefinedIds` 而不经环境登记表做别名归一化，会导致本仓 `staging`/`local`/`local-global` 在 `--env test` 下失配；
  - 只过滤 `defined` 而不联动 `checkSmokeCoverage`（提案变更用例集合）与 `filterScopedResults`（结果行与环境证据），会导致同一提案含双环境 smoke 用例时预发仍报 `smoke_cases_uncovered`，或旧 runner 输出的其他环境 skip 行污染 `env_evidence`；
  - 本次改动 CLI 生产代码，按本仓 `proposal_default_env: test`（D16）需升版 `0.17.2` 部署到本机 `test` 并经安装态冒烟 `SMOKE-core-480` 验证。
- 本提案主动砍掉的：
  - 不新增 CLI 参数、配置项或 JSON 输出顶层字段（不改变 `smoke` JSON schema，完全兼容既有消费者）。
  - 不改变人工 SMOKE 用例（`[manual]`）的跨环境累积语义（S46 `manual_acceptance` 保持不变）。
  - 不按结果行的 `target_environment` 反推定义集合（分母定义权威仍在已合并 smoke 规格表，避免 runner 漏写某环境用例时把分母缩成 0 伪通过）。
  - 不修改 `scripts/run-smoke.js` 调度器（新增 runner `scripts/smoke-filter-by-target-env-0-17-2.mjs` 由其自动发现）。

## 变更类型
设计级（在 `openlogos smoke` 中增加按用例表「目标环境」列筛选当前目标环境应覆盖集合的规则，联动别名归一化、提案变更用例覆盖检查与结果行过滤，升版 `0.17.2` 本机测试环境部署并补充单测/场景测试/安装态冒烟）

## 变更范围
- 影响的需求文档：无
- 影响的功能规格：无
- 影响的业务场景：`logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S19-smoke-gate.md`（新增「按目标环境列筛选冒烟用例」规则、异常分支 EX-19.30～EX-19.32 与模块范围正交组合）
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的测试规格：`logos/resources/test/core-S19-test-cases.md`（新增 `UT-S19-138`～`UT-S19-143`、`ST-S19-42`～`ST-S19-44`）；`logos/resources/test/smoke/core-smoke-test-cases.md`（新增 `SMOKE-core-480`）
- 影响的部署方案：`logos/resources/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md`（新增 `0.17.2` 本机 `test` 部署说明）
- 影响的代码：`cli/src/lib/smoke-coverage.ts`（扩展目标环境列解析与环境匹配筛选函数，接入 `extractChangedSmokeIds` / `checkSmokeCoverage`）、`cli/src/lib/smoke-scope.ts`（`resolveSmokeCaseSet` 叠加可选环境筛选）、`cli/src/commands/smoke.ts`（单模块/多模块统一按 `envCtx.target` + 登记表筛选应覆盖集合、结果过滤与 `NO_SMOKE_CASES` 判定）、新增单测/场景测试文件 `cli/test/s19-smoke-target-env-filter.test.ts`、升版 `0.17.2` 与 `CHANGELOG.md`、新增自动发现安装态冒烟 runner `scripts/smoke-filter-by-target-env-0-17-2.mjs`

## 部署影响
- 是否需要部署：是
- 部署原因：本次修改 `openlogos smoke` 核心逻辑，且本仓 `logos/environments.yaml` 配置 `proposal_default_env: test`（D16），需升版 `0.17.2` 部署到本机 `test` 全局安装态并通过安装态冒烟 `SMOKE-core-480` 验证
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
    reason: "不改变 smoke-results.jsonl、部署账本、验收历史或配置 schema，仅按规格表既有「目标环境」列过滤应覆盖集合"
  compatibility:
    status: low
    reason: "未传 --env 时零变化；未写「目标环境」列、列值为空或通配词（all/全部/不限/*/- 等）的用例继续对所有环境生效；有登记表时经 resolveEnvironment 做 id/alias 归一化（本仓 staging/local/local-global 在 --env test 下全部命中）；其他环境的旧 runner skip 行自动归为范围外忽略，不污染 env_evidence"
  security_privacy:
    status: none
    reason: "不涉及权限、凭据、guard 规则或外部网络访问"
  public_release:
    status: none
    reason: "仅发布候选版本 0.17.2 到本机 test 环境，不 npm publish、不打 tag、不公开发布"
  external_commitment:
    status: none
    reason: "不新增或改变 CLI 参数、JSON 字段契约或退出码枚举"
decisions:
  - id: C01
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），升版候选版本 0.17.2，复用 scripts/deploy-local.mjs 本机全局安装；回滚以部署后 previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 自动发现 scripts/smoke-filter-by-target-env-0-17-2.mjs 取证 SMOKE-core-480"
    reason: "logos/environments.yaml 配置 proposal_default_env=test，deploy.mode=script、script=scripts/deploy-local.mjs，按 D16 默认部署到 test"
unresolved: []
defaults:
  - id: C02
    category: design
    choice: "解析 smoke 规格 Markdown 表头，识别「目标环境」/「Target Environment」/「target_environment」列（大小写不敏感、去反引号与粗体）；按 , / 、 / ， / / 拆分多环境词元；空值、缺列或通配词（* / all / 全部 / 所有 / 所有环境 / 不限 / 通用 / - / — / 无 / none / n/a）视为通用用例（对所有环境生效）。传入 --env（解析出 targetEnv）时：有环境登记表则经 resolveEnvironment 将词元归一化为 canonical id 后与 targetEnv 比对（未命中登记表则退回大小写不敏感精确匹配）；无登记表则直接大小写不敏感精确匹配。未传 --env 时不筛选。"
    reason: "同时覆盖单环境、多环境分隔写法与登记表别名（如本仓 staging/local/local-global → test、S97 production/staging），且离开表格即重置列索引避免跨表污染"
  - id: C03
    category: design
    choice: "环境筛选统一作用于四个消费点：1）collectSmokeData 的 defined 与 filterScopedResults（单模块与多模块正交叠加，已定义但非当前环境的结果行视为范围外忽略，不计入 failed/uncovered，也不污染 evaluateEnvEvidence）；2）checkSmokeCoverage 的 changed_case_ids（smoke 传入 targetEnv 时只校验适用当前环境的变更用例，verify 不传 targetEnv 维持全量）；3）NO_SMOKE_CASES / emptyAutoStage 判定（按当前环境适用自动用例集合判定，当前环境无适用自动用例且无人工用例时 fail-closed 报 NO_SMOKE_CASES）；4）人工 SMOKE（[manual]）累积语义保持不变。"
    reason: "单一筛选真相源贯穿覆盖率、提案变更检查、环境证据与空集合判定，避免不同阶段口径不一致"
  - id: C04
    category: verification
    choice: "新增 cli/test/s19-smoke-target-env-filter.test.ts 覆盖 UT-S19-138～143（表头/多值/通配/跨表隔离/别名归一化/无登记表匹配）与 ST-S19-42～44（S97 双环境预发/生产冒烟 PASS、提案双环境 delta 预发不误报 uncovered、旧 runner 其他环境 skip 行不污染 env_evidence 及全排除报 NO_SMOKE_CASES）；新增自动发现安装态 smoke runner scripts/smoke-filter-by-target-env-0-17-2.mjs 覆盖 SMOKE-core-480（隔离临时仓库调用全局 0.17.2 CLI 复现 S97 双环境冒烟）"
    reason: "以最小闭环同时验证解析纯函数、真实 CLI 端到端与全局安装态分发"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无（UT-S19-138～143、ST-S19-42～44 与安装态 SMOKE-core-480 均在临时目录执行，全平台自动运行）
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S19
    reason: "修改 openlogos smoke 的用例定义解析、覆盖率分母筛选、提案变更 smoke 覆盖校验与范围外结果过滤"
```

## 变更概述
按 Team 需求 #38，为 `openlogos smoke` 增加按用例表「目标环境」列筛选当前目标环境用例的能力：当传入 `--env` 确定目标环境后，只要求「目标环境」列匹配当前环境（有环境登记表时经 `resolveEnvironment` 做 id/alias 归一化，支持多环境分隔）以及未限定目标环境（缺列、空值或通配词）的自动 SMOKE 用例；其他环境的用例不再计入覆盖率分母，其旧 runner 输出的 skip 行也经既有的 `filterScopedResults` 归为范围外忽略，不污染 `env_evidence` 或触发 `incomplete_coverage`。

该筛选与现有按模块限定范围（`resolveSmokeCaseSet`）正交叠加，并同步作用于 `checkSmokeCoverage` 的提案变更用例与 `NO_SMOKE_CASES` 判定；未传 `--env` 与人工 SMOKE（`[manual]`）行为保持不变。随后升版候选版本 `0.17.2` 部署到本机 `test` 环境，并经 `UT-S19-138`～`143`、`ST-S19-42`～`44` 与安装态 `SMOKE-core-480` 全链路验证。
