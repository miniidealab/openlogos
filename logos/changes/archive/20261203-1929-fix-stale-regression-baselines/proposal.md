# 变更提案：fix-stale-regression-baselines
> 来源需求：openlogos #27 v0

> module: core | created: 2026-12-04

## 变更原因
来源：Team 需求池 openlogos #27（ST-S11-49 失败：guard-check 改动后 S11 横幅基线未更新），以及 2026-12-03 用户决定另立提案修正的旧安装态 smoke runner 判据。

0.16.41 部署前的全量回归（`cd cli && npm test`，3937 条）有 4 条失败，都早于 test-runners-jest-junit，是 0.16.39 / 0.16.40 改变分层验收语义后，测试判据与基线没有跟上：

1. **ST-S11-49**（`cli/test/s11-phase-banner-informational.test.ts:383`）：断言 `plugin/bin/guard-check` 的 SHA-256 等于 `cli/test/fixtures/s11-banner/baseline.json` 记录的值。layered-two-tier-scope（9fcc2568，0.16.40）改了 guard-check 的简易档审批提示，没有重建该基线。用该用例自带的采集开关重新采集，除脚本哈希外，七种提案状态下的 guard 判定与 `status --format json` 输出与旧基线逐项相同。
2. **旧安装态 runner 的行为用例**：三个 runner 的夹具都开启完整档分层，并在提案「受影响场景」中声明 S02，但本提案的 delta 没有改到 S02。0.16.40 起完整档只纳入有 delta 或共享路径覆盖的场景（§2.121.3），只来自声明的 S02 不再并入清单，夹具的「缺省提案集合」从 3 条缩成 1 条：
   - `scripts/smoke-verify-git-local-only.js`：SMOKE-core-379 预期入口执行 UT-S02-01、UT-S02-02、UT-S03-01，实际只有 UT-S03-01（`cli/test/s13-smoke-verify-git-local-runner.test.ts` 失败）；
   - `scripts/smoke-select-eligible-test-files.js`：SMOKE-core-384 预期入口收到 UT-S01-01、UT-S02-01、UT-S02-02，实际为 `["UT-S01-01"]`（`cli/test/s13-smoke-select-tests-runner.test.ts` 失败）；
   - `scripts/smoke-shared-path-coverage.js`：SMOKE-core-394～397 的「缺省提案集合」同样缩成 `["UT-S01-01"]`（`cli/test/s13-smoke-shared-path-coverage-runner.test.ts` 失败）。
3. **SMOKE-core-376、377 不在修正范围内**（评审 proposal-r1 F1）：这两条预期「起点对象缺失时扩大到全量、执行全部 6 条用例、PASS」，是 0.16.30 安装态的契约。runner 的身份用例 SMOKE-core-375 要求全局 CLI、部署回执与源码候选都等于 0.16.30 才分派 376、377，正确的 0.16.30 安装会按该契约通过，所以它们不是过时规格。以本仓当前构建试跑时它们判 verify 退出码 1，只说明当前版本已按 0.16.39 的规则（起点不可用在执行预跑命令之前判 FAIL）行事。当前构建的这条行为已由 UT-S13-310、311（`cli/test/s13-verify-git-local-scope.test.ts`）覆盖，0.16.39 安装态由 SMOKE-core-432 验证；仓库的 runner 判据测试也不分派这两条，全量回归里没有它们的失败。

安装态 smoke 规格按版本描述各版的契约（379、384、394～397 在 0.16.30 / 0.16.31 / 0.16.33 上的预期本身仍然正确）；失败只出现在仓库内「以当前构建为入口试跑旧 runner 分派函数」的判据测试中，原因是夹具依赖了「只声明、不改 delta 的场景也会并入」这一已被取代的行为。

本仓 prod 已开启发布级验收门禁（`require_release_pass`），`openlogos verify --release` 要求全量回归通过；这些失败不修，任何版本都无法发布到 prod。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - ST-S11-49 自带基线采集开关 `OPENLOGOS_CAPTURE_S11_BANNER_BASELINE=1`，基线注明「禁止手改」；直接用它重新采集，不手改基线、不改用例逻辑。
  - 三个旧 runner 都有「以构建产物为入口试跑分派函数」的判据测试（`cli/test/s13-smoke-*-runner.test.ts`），修正后沿用它们验证；不新增测试文件。
  - 完整档「有 delta 的场景」判定（§2.121.3、§2.109.5）是现成规则：夹具让本提案的 delta 真正改到 S02，S02 就照常进入受影响场景，夹具的「缺省提案集合」与各用例的原有预期保持不变。
- 为什么不能更小：只重建 ST-S11-49 基线，全量回归仍有 3 个 runner 判据失败；只改 runner 代码不改 smoke 规格，三组规格中夹具的说明（提案只声明 S02）就与 runner 实际建立的夹具不一致。夹具改为「本提案 delta 改到 S02」在各历史版本与当前版本上都让 S02 进入受影响场景，各用例的预期一字不改。
- 本提案主动砍掉的：
  - 不改任何产品行为（CLI、guard、模板都不动），不升版、不部署：只改测试判据、夹具、基线与对应的 smoke 规格行。
  - 不把 379、384、394～397 的预期改成「只剩 UT-S01-01」：那样这些用例就不再检验「受影响场景经入口收窄」这条原意，改为让夹具的 S02 有真实 delta。
  - 不重新设计旧 runner 的适用窗口与身份校验：它们只在各自提案的验收窗口或显式开关下执行，这次只修判据与夹具。
  - 不普查其他历史 runner：只处理全量回归实际暴露的这几条。
  - 不改 SMOKE-core-376、377 的规格与 runner 判定，也不在仓库判据测试中以当前构建试跑它们：它们锁定 0.16.30 的契约（评审 proposal-r1 F1），当前构建的同一行为由 UT-S13-310、311 覆盖。

## 变更类型
代码级（测试夹具与基线对齐 0.16.40 已合并的分层验收语义；产品行为不变。同时以 delta 修正三组安装态 smoke 规格中的夹具说明，各用例预期不变）

## 变更范围
- 影响的需求文档：无
- 影响的功能规格：无
- 影响的业务场景：无
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的测试规格：`logos/resources/test/smoke/core-smoke-test-cases.md` —
  - 「OpenLogos 0.16.30 验收期间 git 调用只读本地安装态 smoke（SMOKE-core-375～379）」：修改夹具 `G` 的说明（本提案 delta 改到 S02）；SMOKE-core-376、377 及其余各行的预期不改；
  - 「OpenLogos 0.16.31 按清单选测试文件安装态 smoke（SMOKE-core-380～384）」：修改夹具 `L` 的说明（本提案 delta 改到 S02）；
  - 「OpenLogos 0.16.33 共享路径覆盖声明安装态 smoke（SMOKE-core-393～399）」：修改夹具 `G` 的说明（本提案 delta 改到 S02）。
- 影响的代码：
  - `scripts/smoke-verify-git-local-only.js`、`scripts/smoke-select-eligible-test-files.js`、`scripts/smoke-shared-path-coverage.js`：夹具让 S02 有真实 delta；各用例判定不变；
  - `cli/test/s13-smoke-verify-git-local-runner.test.ts`、`cli/test/s13-smoke-select-tests-runner.test.ts`、`cli/test/s13-smoke-shared-path-coverage-runner.test.ts`：只在夹具改动需要时随之调整，断言的预期集合不变；
  - `cli/test/fixtures/s11-banner/baseline.json`：经采集开关重建（只有 `guard_check_sha256` 变化）。

## 部署影响
- 是否需要部署：否
- 部署原因：只改仓库内的测试判据、夹具、基线与 smoke 规格行；随包分发的 CLI、规范与技能都不变，不需要重新安装
- 影响环境：无
- 是否涉及数据迁移：否
- 是否需要回滚预案：否
- 是否需要 smoke：否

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
    reason: "不改结果文件、验收历史与配置格式；只改测试夹具与基线"
  compatibility:
    status: none
    reason: "产品行为不变：CLI、guard、模板与技能都不改；旧 runner 只在各自提案的验收窗口或显式开关下执行"
  security_privacy:
    status: none
    reason: "不新增网络访问、凭据与写入路径；runner 夹具仍只写一次性目录"
  public_release:
    status: none
    reason: "不升版、不部署、不发布；本提案的目的之一是让后续 verify --release 能够通过，发布本身另行决定"
  external_commitment:
    status: none
    reason: "不涉及对外承诺"
decisions: []
unresolved: []
defaults:
  - id: C01
    category: acceptance
    choice: "SMOKE-core-379、384、394～397 保留原预期，改夹具让本提案的 delta 真正改到 S02（完整档按 §2.121.3 将其纳入受影响场景）"
    reason: "这些用例检验的是「受影响场景经入口收窄」；把预期改成只剩主链路一条会让它们不再检验这条原意"
  - id: C02
    category: acceptance
    choice: "SMOKE-core-376、377 的规格与 runner 判定保持不变，不在仓库判据测试中以当前构建试跑"
    reason: "评审 proposal-r1 F1：两条锁定 0.16.30 的安装态契约（身份用例 SMOKE-core-375 要求三处版本均为 0.16.30），正确安装会按该契约通过；当前构建的同一行为由 UT-S13-310、311 覆盖，0.16.39 安装态由 SMOKE-core-432 覆盖"
  - id: C03
    category: acceptance
    choice: "ST-S11-49 的基线只经用例自带的采集开关重建，不手改；重建后核对除 guard_check_sha256 外逐项不变"
    reason: "基线注明禁止手改；采集结果已确认 guard 判定与 status 输出均未变化"
  - id: C04
    category: acceptance
    choice: "以四个原失败测试在实际执行它们的运行中的逐项结果作为验收证据（见「验收标准」），不依赖提案级验收的执行集合"
    reason: "评审 proposal-r1 F2：本仓为简易档，提案级验收只执行本提案的 UT/ST 与主链路用例；ST-S11-49 不在 S11 主链路，三个 runner 判据测试没有 UT/ST 编号，提案级验收即使通过也不说明它们已修好"

```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无
- 需要人参与的验收：无
- 原失败测试的逐项证据（评审 proposal-r1 F2）：提案级验收（简易档）不会执行下面四个测试，因此在实现阶段另行实际执行它们，逐项通过才算达成：
  - `cli/test/s11-phase-banner-informational.test.ts` 的「ST-S11-49: guard-check 判定与 status --format json 输出在改动前后逐字不变」；
  - `cli/test/s13-smoke-verify-git-local-runner.test.ts` 的「行为用例失败：夹具清理后仍能从失败记录读到完整命令输出、git 调用记录与各项记录的缺失说明」；
  - `cli/test/s13-smoke-select-tests-runner.test.ts` 的「行为用例 SMOKE-core-381～384 以构建产物为入口全部通过」；
  - `cli/test/s13-smoke-shared-path-coverage-runner.test.ts` 的「internal-spdc-smoke-02: 行为用例 SMOKE-core-394～399 以构建产物为入口全部通过」。

  执行方式：在 `cli/` 下以 `npx vitest run` 运行这四个测试文件（文件内其余测试一并执行、同样须通过），运行环境中**不设置** `OPENLOGOS_CAPTURE_S11_BANNER_BASELINE`（开启时该用例先覆盖基线再读回，比较失去意义）；以 vitest 的 JSON 报告保留每个测试的名称与结果，存为本提案目录下的 `evidence/regression-tests.json`。发布前的全量回归（`openlogos verify --release`）可复用同一份逐项证据作对照。

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios: []                # 只改 smoke 规格行与测试夹具，没有场景文档或 UT/ST 用例的 delta
```

## 变更概述
让全量回归重新全绿，使后续 `openlogos verify --release` 能够通过。不改产品行为，只把测试判据、夹具与基线对齐 0.16.39 / 0.16.40 已合并的分层验收语义：

- **ST-S11-49**：经用例自带的采集开关重建 `cli/test/fixtures/s11-banner/baseline.json`，只有 guard-check 的哈希变化。
- **旧安装态 runner**：三个 runner 的夹具让本提案的 delta 真正改到 S02，S02 在各历史版本与当前版本上都进入完整档的受影响场景，SMOKE-core-379、384、394～397 的预期不变。SMOKE-core-376、377 锁定 0.16.30 的契约，不改。
- **smoke 规格**：以 delta 只修改上述三组的夹具说明，不改任何用例行。
- **验收证据**：四个原失败测试在实际执行它们的运行中逐项通过，vitest JSON 报告存为 `evidence/regression-tests.json`。
