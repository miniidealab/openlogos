# 变更提案：host-guard-status-and-multi-host

> module: core | created: 2026-12-20
> 来源需求：openlogos #43 v0

## 变更原因
来源：Team 需求池 openlogos #43（`[想法] 调整 Antigravity 和 Pi 的宿主守卫状态语义，区分运行观测与硬阻断`）。

现状问题：
1. `cli/src/lib/host-guard-status.ts` 中 `measured` 实测白名单为空 `[]`，且第 51 行对 Antigravity 的 `project-hook` 模式硬编码返回 `partial_guard`；同时 `cli/host-templates/antigravity.cjs` 与 `cli/host-templates/openlogos.ts` 在调用 `evidence.begin()` 时未采集并传入客户端版本号，导致 `openlogos status --format json` 中 `host_guards.<tool>.unattended_ready` 恒为 `false`，上游宿主与用户持续看到永久阻断态。
2. `hostGuardLines()` 文本输出将正常观测到检查的守卫与真实故障（`asset_missing`、`host_disabled`、`asset_drift`、`guard_error`、`evidence_invalid`）混同为笼统的「不可无人值守」提示，不够直观。
3. `openlogos init --ai-tool` 与 `openlogos adopt --ai-tool` 仅支持单值，项目一次性配置多宿主（如 `claude-code,antigravity,pi`）需反复调用或手工修改 `logos.config.json`。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - `cli/src/lib/host-guard-status.ts` 已具备 `Capability`、`measured` 白名单与 `evaluateHostGuard()` 评估结构，`cli/host-templates/evidence.cjs` 的 `begin(host, session, mode, version)` 已支持持久化 `sha256(version)` 并随 `observe()` 返回。
  - `cli/src/lib/ai-tool-adapter.ts` 的 `expandRegisteredAiTools`、`resolveConfiguredAiTools`、`mergeAiToolConfig` 与 `openlogos sync` 已支持 `aiTool` 数组，无需重构同步引擎，只需在 CLI 入口层补齐多值 `--ai-tool` 解析（逗号分隔 + 重复传参）。
- 为什么不能更小：
  - 只填 `measured` 而不移除 `antigravity project-hook` 硬编码、不补 `antigravity.cjs` / `openlogos.ts` 的客户端版本采集、或不处理 `sha256(version)` 比对，都会导致实测版本依然无法命中 `ready`；
  - 本次涉及 CLI 核心代码与随包 `host-templates`，按本仓 `proposal_default_env: test`（D16）需升版 `0.17.3` 部署到本机 `test` 并做安装态冒烟 `SMOKE-core-481`。
- 本提案主动砍掉的：
  - 不改变 `host_guards.<tool>` 既有 4 字段 JSON 结构（`installation`、`session`、`reason`、`unattended_ready`）和错误码枚举，避免破坏上游 RunLogos 消费方契约。
  - 不改变 `.agents/hooks.json`、`.agents/openlogos/antigravity.cjs`、`.pi/extensions/openlogos.ts` 的安装路径、归属清单或写前拦截协议，也不在非本机实测版本上放宽校验。
  - 不修改 `scripts/run-smoke.js`（新增 `scripts/smoke-host-guard-status-0-17-3.mjs` 自动发现）。

## 变更类型
设计级（调整 Antigravity / Pi 宿主守卫的实测白名单判定与文本分层语义、补齐入口客户端版本采集、扩展 `init`/`adopt` 多宿主 `--ai-tool` 传参，升版 `0.17.3` 本机测试环境部署并补充单测/场景测试/安装态冒烟）

## 变更范围
- 影响的需求文档：无
- 影响的功能规格：无
- 影响的业务场景：无（更新既有 S01/S11 测试规格与 `spec/cli-json-output.md` 状态判据契约）
- 影响的规范文档：`spec/cli-json-output.md`（修订「status 的 Antigravity CLI 与 Pi 会话诊断」的优先顺序与实测表判定）
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的测试规格：`logos/resources/test/core-S11-test-cases.md`（新增 `UT-S11-125`、`UT-S11-126`、`ST-S11-123`）；`logos/resources/test/core-S01-test-cases.md`（新增 `UT-S01-153`、`ST-S01-152`）；`logos/resources/test/smoke/core-smoke-test-cases.md`（新增 `SMOKE-core-481`）
- 影响的部署方案：`logos/resources/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md`（新增 `0.17.3` 本机 `test` 部署方案）
- 影响的代码：`cli/src/lib/host-guard-status.ts`（移除 `antigravity project-hook` 硬编码、登记 `antigravity@1.6.1 (project-hook)` 与 `pi@1.10.0 (tui/rpc/print/json)` 至 `measured`、支持明文与 `sha256` 版本比对、重构 `hostGuardLines` 文案区分故障阻断/运行观测/就绪）、`cli/host-templates/antigravity.cjs` 与 `cli/host-templates/openlogos.ts`（在 `SessionStart`/`session_start` 采集客户端版本号传入 `evidence.begin`）、`cli/src/lib/ai-tool-adapter.ts` / `cli/src/index.ts` / `cli/src/commands/init.ts` / `cli/src/commands/adopt.ts`（支持 `--ai-tool` 逗号分隔与重复传参多宿主配置）、更新 `cli/test/project-host-session-status.test.ts` 与新增 `cli/test/s01-multi-host-cli.test.ts`、升版 `0.17.3` 与 `CHANGELOG.md`、新增自动发现安装态冒烟 `scripts/smoke-host-guard-status-0-17-3.mjs`

## 部署影响
- 是否需要部署：是
- 部署原因：本次修改随包 `host-templates`、状态评估与 `init`/`adopt` CLI 入口，按本仓 `proposal_default_env: test`（D16）需升版 `0.17.3` 部署到本机全局安装态并通过 `SMOKE-core-481` 验证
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
    reason: "沿用 host-guards 运行记录 schema=1 与 version 字段（sha256 摘要），不改变落盘格式"
  compatibility:
    status: low
    reason: "host_guards.<tool> 保持 4 个既有字段与枚举不变；未命中 measured 的版本/模式仍返回 capability_unverified 且 unattended_ready=false；真实安装或运行故障仍返回对应错误码且 unattended_ready=false；--ai-tool 单值与 all 保持完全兼容"
  security_privacy:
    status: low
    reason: "仅对本机实测登记的 antigravity@1.6.1 (project-hook) 与 pi@1.10.0 (tui/rpc/print/json) 放开 ready，且仍要求 installation=current 与本次会话观测到有效工具检查；版本以 sha256 存入记录不泄露明文；任何安装/运行故障仍硬阻断"
  public_release:
    status: none
    reason: "仅发布候选版本 0.17.3 到本机 test 环境，不 npm publish、不打 tag、不公开发布"
  external_commitment:
    status: none
    reason: "不改变外部 HTTP/IPC 协议，JSON 字段集与错误码兼容既有消费方"
decisions:
  - id: C01
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），升版候选版本 0.17.3，复用 scripts/deploy-local.mjs 本机全局安装；回滚以部署后 previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 自动发现 scripts/smoke-host-guard-status-0-17-3.mjs 取证 SMOKE-core-481"
    reason: "logos/environments.yaml 配置 proposal_default_env=test，deploy.mode=script、script=scripts/deploy-local.mjs，按 D16 默认部署到 test"
  - id: C02
    category: security_privacy
    source: user
    answer: "移除硬编码，将 antigravity@1.6.1 与 pi@1.10.0 均登记入 measured 表，观测到工具检查后返回 ready / unattended_ready=true（故障态仍硬阻断）"
    choice: "移除 host-guard-status.ts 中 antigravity project-hook 的硬编码阻断，统一按 measured 实测表判定；登记本机实测版本 antigravity@1.6.1 (project-hook) 与 pi@1.10.0 (tui/rpc/print/json)，在 evaluateHostGuard 中支持明文与 sha256 版本摘要比对；antigravity.cjs 与 openlogos.ts 在会话启动时采集客户端版本传入 evidence.begin；文本输出清晰区分「故障阻断」「运行观测中」与「已就绪」"
    reason: "用户明确拍板：消除正常工作的项目级守卫永久阻断态，同时保持真实安装损坏/禁用/漂移/运行故障的硬阻断"
  - id: C03
    category: design
    source: user
    answer: "init / adopt 的 --ai-tool 支持逗号分隔与重复传参一次性配置多宿主（如 --ai-tool claude-code,antigravity,pi），同时保留追加与 openlogos sync 多宿主同步"
    choice: "新增 parseAiToolList 支持 --ai-tool 逗号分隔与重复传参（任一非法值 fail-closed 拒绝），在 init（新建与追加）及 adopt 中落地多宿主写入与资产部署，保留 .agents/hooks.json、.agents/openlogos/antigravity.cjs、.pi/extensions/openlogos.ts 安装检查与 openlogos sync 幂等同步"
    reason: "用户明确拍板：简化项目配置多宿主并执行 sync 的操作路径"
unresolved: []
defaults:
  - id: C04
    category: verification
    choice: "在 cli/test/project-host-session-status.test.ts 中更新既有断言并补齐 UT-S11-125、UT-S11-126、ST-S11-123；新增 cli/test/s01-multi-host-cli.test.ts 覆盖 UT-S01-153、ST-S01-152；新增自动发现安装态冒烟 scripts/smoke-host-guard-status-0-17-3.mjs 覆盖 SMOKE-core-481"
    reason: "完整验证实测白名单、版本采集、故障阻断分层文案、多宿主一次性配置与安装态同步"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无（UT-S11-125/126、ST-S11-123、UT-S01-153、ST-S01-152 均可在无真实客户端的 CI 上通过受控版本注入或夹具执行；安装态 SMOKE-core-481 在源码树外隔离目录通过全局 0.17.3 CLI 验证多宿主初始化/同步及模拟 1.6.1/1.10.0 会话观测返回 ready）
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S01
    reason: "扩展 openlogos init / adopt 的 --ai-tool 支持逗号分隔与重复传参一次性配置多宿主，并新增 UT-S01-153、ST-S01-152"
  - id: S11
    reason: "调整 host-guard-status.ts 的实测表判定、入口版本采集与状态文案分层语义，并新增 UT-S11-125、UT-S11-126、ST-S11-123"
```

## 变更概述
按 Team 需求 #43 及用户决策，重构 Antigravity CLI 与 Pi Coding Agent 的宿主守卫状态评估与多宿主配置体验：
1. 移除 `cli/src/lib/host-guard-status.ts` 中对 `antigravity project-hook` 的硬编码阻断，统一按 `measured` 实测表判定；登记本机已核验版本 `antigravity@1.6.1`（`project-hook`）与 `pi@1.10.0`（`tui`、`rpc`、`print`、`json`），支持明文与 `sha256` 版本摘要匹配；在 `cli/host-templates/antigravity.cjs` 与 `cli/host-templates/openlogos.ts` 启动时采集客户端版本号传入 `evidence.begin()`。观测到有效工具检查且命中实测表时返回 `reason: "ready"`、`unattended_ready: true`，而安装缺失/禁用/漂移/损坏或运行故障/超时/不匹配仍严格阻断，并在文本输出中明确区分「故障阻断」「运行观测中」与「已就绪」。
2. 扩展 `openlogos init --ai-tool` 与 `openlogos adopt --ai-tool` 支持逗号分隔与重复传参（如 `--ai-tool claude-code,antigravity,pi`），完整保留 `.agents/hooks.json`、`.agents/openlogos/antigravity.cjs`、`.pi/extensions/openlogos.ts` 安装与检查能力及 `openlogos sync` 幂等同步。随后升版候选版本 `0.17.3` 部署至本机 `test` 并通过 `SMOKE-core-481` 验收。
