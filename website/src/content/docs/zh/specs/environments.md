---
title: 环境登记表
description: 环境登记表 logos/environments.yaml、本机部署账本、smoke 环境证据、晋级/审批/发布级验收门禁、冒烟阶段人工验收、外部环境定义，以及 guard 如何保护它们。
---

OpenLogos 可以记录项目的每个版本**部署到了哪里**。在 `logos/environments.yaml` 中登记环境；[`openlogos deploy`](/zh/cli/deploy)、[`deploy-done`](/zh/cli/deploy-done) 与 [`smoke`](/zh/cli/smoke) 把每次部署与 smoke 写入本机账本；[`openlogos env`](/zh/cli/env) 与 `status --format json` 展示结果。

本页是面向用户的摘要，规范性定义见 `logos/spec/environments.md`（由 `init` / `sync` 部署到你的项目中）。

## opt-in 与适用范围

- 环境管理是 **opt-in**：存在 `logos/environments.yaml` 即启用。没有该文件时，`deploy-done`、`smoke`、`status` 的行为与以前完全相同。`openlogos deploy` 与 `openlogos approve` 要求登记表存在。
- 只覆盖**单机**：环境定义进仓库（可共享），部署状态与历史只存在本机运行态目录，不进 git、不做同步。
- 没有写 `promote_from` / `require_approval` / `require_release_pass` 的项目完全不涉及门禁行为；没有写 `manual_acceptance` 的项目不涉及人工验收。

## 登记表 `logos/environments.yaml`

```yaml
schema_version: 1
proposal_default_env: staging        # 可选：需要部署的提案默认部署到哪个环境
environments:
  - id: staging
    name: 预发环境
    tier: staging
    aliases: [stage, 预发]
    health: https://staging.example.com/healthz
    secrets: [STAGING_DEPLOY_TOKEN]   # 只写变量名，不写值
    deploy:
      mode: script
      script: deploy/deploy.sh
      args: ["{env}", "{ref}"]
  - id: prod
    name: 生产环境
    tier: prod
    aliases: [production, 生产]
    deploy:
      mode: ci
      provider: github-actions
      workflow: deploy.yml
    promote_from: staging
    require_approval: true
    require_release_pass: true        # 只部署有发布级验收 PASS 的提交
    manual_acceptance:
      enabled: true                   # 冒烟阶段人工验收
      regression: [SMOKE-core-012]    # 每次发布都要回归的人工用例
```

| 字段 | 说明 |
|------|------|
| `schema_version` | 只接受 `1` |
| `proposal_default_env` | 可选。必须与某个环境的 `id` 完全相等（不接受 alias）。新提案默认需要部署到该环境（见[提案默认部署环境](#提案默认部署环境)） |
| `environments[].id` | `^[a-z0-9][a-z0-9-]*$`，全表唯一 |
| `name` / `tier` | 必填；`tier` 为 `dev`、`test`、`staging` 或 `prod` |
| `aliases` | 可选；id 与 alias 不区分大小写地全局唯一 |
| `description` / `health` / `version` | 可选；`health` / `version` 为 http(s) 地址，供 `env check --probe` 探测 |
| `secrets` | 可选，部署所需环境变量的**名字** |
| `deploy` | 可选的部署配置——`mode: script \| ci \| agent` 及各方式的引用（`script`、`args`、`workdir`、`timeout_sec`、`provider`、`workflow`、`workflow_ref`、`inputs`、`trigger_script`、`status_script`、`plan_section`）。`run`、`shell` 等命令字符串字段会被拒绝 |
| `promote_from` | 可选，只在配置了 `deploy` 时合法。另一个环境的 `id`，不得指向自身、不得成环 |
| `require_approval` | 可选布尔值，只在配置了 `deploy` 时合法 |
| `require_release_pass` | 可选布尔值，只在配置了 `deploy` 时合法。为 `true` 时部署前要求发布级验收 PASS（见[发布级验收门禁](#发布级验收门禁require_release_pass)） |
| `manual_acceptance` | 可选对象 `{ enabled, regression }`，按环境开启冒烟阶段人工验收（见[冒烟阶段人工验收](#冒烟阶段人工验收manual_acceptance)）；不要求配置 `deploy` |

未知字段只产生 `ENV_UNKNOWN_FIELD` 警告。登记表非法（`ENV_REGISTRY_INVALID`）时 `deploy-done`、`smoke`、`deploy` 与 `approve` 拒绝执行（fail-closed），`status` 不崩溃，改为输出 `environment_registry_error`。`promote_from`、`require_approval` 与 `require_release_pass` 必须以普通键名书写，转义写法的键会被拒绝。

## `--env` 解析

- 没有登记表时，`--env <label>` 是自由标签。
- 有登记表时，输入先与各 id、再与各 alias 不区分大小写比较，都不命中报 `ENV_UNKNOWN`。有登记表后 `deploy-done` 与 `smoke` 必须传 `--env`（`ENV_REQUIRED`），不做「只有一个环境就默认选它」的推断。

## `DEPLOY_DONE` 内容

`deploy-done --env <id> [--ref <revision>]` 与 `openlogos deploy` 的提案通道把标记写成一行 JSON：

```json
{"deploy_id":"6f1c…","environment":"staging","ref":"<40 位 commit>","ref_source":"explicit","recorded_at":"2026-10-14T08:00:00.000Z"}
```

`ref` 是实际部署的版本；未传 `--ref` 时为 `null`——不会把当前 `HEAD` 当成部署版本。非空但损坏的标记会让 `smoke` 以 `SMOKE_DEPLOY_MARKER_INVALID` 停止；旧版 CLI 写的空标记仍然接受。

## 部署账本 `deployments.jsonl`

`logos/.openlogos-runtime/deployments.jsonl` 是只追加的本机账本，只由 CLI 写入（AI 编辑工具对该目录恒阻断）：

| `kind` | 写入者 | 主要字段 |
|--------|--------|---------|
| `deploy` | `deploy-done --env`、`openlogos deploy` | `deploy_id`、`ref`（已确认版本）、`ref_requested`、`result`（`done` / `failed` / `unknown`）、`channel`、`mode`、`rollback`、`failure_reason`、`log_path` |
| `smoke` | `smoke --env` | `deploy_id`、`ref`、`result`、`env_evidence`、`fresh_results`、`deploy_env_confirmed`、`verified` |
| `approval` | `openlogos approve` | `approval_id`、`ref`、`approver`、`note` |
| `manual` | `openlogos accept` | `deploy_id`、`case_id`、`result`（`pass` / `fail`）、`note`、`evidence` |

smoke 记录还可能是 `result=pending`（带 `manual_pending`），人工用例全部通过时带 `manual_passed=true`。写有 `require_release_pass: true` 的环境，其 deploy 记录带 `release_run_id`；部署到外部定义环境的记录带 `environment_source`、`external_sha256` 与 `external_target_sha256`。

smoke 记录只有在以下条件同时满足时才是**已验证**（`verified`）：smoke 通过、环境证据为 `declared`、结果来自本次运行（`fresh_results`）、部署环境已确认、版本已知。只有已验证的 smoke 才算「该 commit 已在该环境通过 smoke」——晋级检查依据的正是它。

账本为每个环境算出 `current_ref`（最近一次成功且版本已确认的部署）与 `previous_ref`（回滚目标）。格式不合法的行被跳过并计入 `corrupt_lines`。

## smoke 环境证据

- `openlogos smoke --env <id>` 以 `OPENLOGOS_SMOKE_ENV=<id>` 运行 `smoke.command`。
- smoke runner 在每条结果行写 `target_environment`，声明它实际验证的环境。
- 任一行声明了别的环境，门禁以 `SMOKE_ENV_EVIDENCE_MISMATCH` 失败；全部行声明了正确环境时证据为 `declared`；有行缺少该字段时为 `missing`——门禁照旧计算，但该次 smoke 不算 `verified`。
- 提案落标后同一环境又被部署过时，smoke 以 `SMOKE_DEPLOY_SUPERSEDED` 停止。

## 晋级与审批

- **晋级**（`promote_from`）：把 commit X 部署到该环境，要求上游环境已有 X 的已验证 smoke，否则 `DEPLOY_PROMOTION_UNVERIFIED`。只检查直接上游。`--rollback` 不做晋级检查；人可以用 `deploy --force-promote "<理由>"` 留痕越过。
- **审批**（`require_approval: true`）：把 commit X 部署到该环境，要求有 [`openlogos approve`](/zh/cli/approve) 写入的 X 的未使用审批，否则 `DEPLOY_APPROVAL_REQUIRED`，并给出可直接执行的 approve 命令。第一次成功部署使用该审批；回滚同样需要审批。
- 两项检查都在任何执行之前进行，取得环境锁后再复核一次。`deploy-done --env` 对受门环境以 `DEPLOY_DONE_GATED_ENV` 拒绝，请改用 `openlogos deploy`。
- 无人值守的 `--auto` 在任何模式下都把「缺审批」「晋级未满足」视为硬停点。AI 不得自行审批、越过晋级、换环境或版本、改用手工部署，也不得修改已配置门禁的登记表来绕过。

## 发布级验收门禁（`require_release_pass`）

- 写有 `require_release_pass: true` 的环境是受门环境。把 commit X 部署到该环境前，`openlogos deploy` 要求 X 在**本机平台**上有发布级验收 PASS——与 `openlogos verify --release --check --commit X` 同一判据；否则以 `DEPLOY_RELEASE_UNVERIFIED` 零执行、零写入停下，`details` 含 `reason`（`no_conclusive_run` / `latest_failed` / `other_platform_only` / `other_commit_only`）、`latest_run_id` 与应执行的 `verify_command`。
- 检查顺序（锁外预检与取得环境锁后的复核相同）：晋级 → 发布级验收 → 审批。`--rollback` 不做本检查。**没有越过参数**——`--force-promote` 只越过晋级。`--dry-run` 以 `plan.release_run_id` 给出将依据的发布级运行。
- 这类环境的 deploy 记录带 `release_run_id`。`deploy-done --env` 对它以 `DEPLOY_DONE_GATED_ENV` 拒绝。
- `--auto` 把它视为硬停点（「发布级验收未满足」）。满足它只能靠该提交上真实通过的 `openlogos verify --release`（按 verify 的授权规则执行）；AI 不得关闭门禁、换环境或版本、改用 `deploy-done`，也不得伪造发布级运行记录。
- `openlogos verify --release` 在测试命令的环境中注入 `OPENLOGOS_VERIFY_LEVEL=release`（提案级运行不注入），项目可据此只在发布级运行中按锁文件安装依赖等。
- 启用前确认实际执行部署的 CLI 不低于 0.16.35（`openlogos env show <id> --format json` 输出 `require_release_pass`）；旧版 CLI 上该字段只得未知字段警告、不生效。

## 冒烟阶段人工验收（`manual_acceptance`）

有些检查需要人参与。测试规格在 `UT-*` / `ST-*` / `SMOKE-*` 行的首格写 `[manual]` 或 `[manual/<平台>]` 标出这类用例（见[测试结果格式](/zh/specs/test-results)）。人工 SMOKE 不进自动集合，也不要求 runner。

| 字段 | 缺省 | 含义 |
|------|------|------|
| `manual_acceptance.enabled` | `false` | 该环境的冒烟阶段是否执行人工用例 |
| `manual_acceptance.regression` | `[]` | 每次发布都要回归的人工用例 ID（`UT-` / `ST-` / `SMOKE-`） |

- `manual_acceptance` **不**使环境成为受门环境，也不要求配置 `deploy`；不影响审批、晋级与 `deploy-done`。
- 开启的环境在自动阶段通过后，为当前部署计算待验收清单：相对上次人工验收通过的部署，新增或内容变化的人工用例（首次开启时取全部人工用例），再并上回归用例。判定：
  - 有用例尚无记录 → `gate.result=PENDING`（`manual_acceptance_pending`，退出码 1），账本写 `result=pending`；
  - 全部记录为 `pass` → PASS，记录带 `manual_passed=true`；
  - 有 `fail`、清单无法确定（如当前部署未确认）或回归用例 ID 失效 → FAIL（`manual_cases_failed`、`manual_scope_unresolved`、`manual_regression_unresolved`）。
- 人工结果由人执行 `openlogos accept --env <id> --deploy <deploy_id> --case <ID>[,<ID>…] --result pass|fail [--note <文字>] [--evidence <路径>]…` 记录（`fail` 必须带 `--note`）。结果绑定当前部署，在账本锁内复核，整批写入或零写入；记录后重跑 `openlogos smoke`。
- `next` / `status` 给出驻留态 `awaiting-manual-acceptance`，列出剩余用例与 accept 命令原文；`--auto` 不放行。
- 通过后又记录了人工结果时，原通过结论过期：`accept` 删除 `SMOKE_PASS`，`archive` 以账本核对本部署自己的最近有效结论（`smoke_pass_expired`），晋级只认未过期的通过记录。
- 关闭人工验收的环境，smoke 报告与 JSON 列出「未执行的人工用例」，不阻断。只有人工用例的项目，自动阶段视为空通过，不再报 `NO_SMOKE_RESULTS` / `NO_SMOKE_CASES`。

## 提案默认部署环境

- `proposal_default_env: <id>` 表示**新提案默认需要部署到该环境**，纯文档、纯规格类提案也一样。只有用户在本次需求中明确说「这次不部署」或指定其他环境时按用户原话；AI 自己认为不必部署不构成覆盖。
- `openlogos change` 据此预填提案的「部署影响」（是否需要部署：是、影响环境、带环境 id 的部署原因占位）与 `tasks.md` 的 `[deploy]` 段；没有适用的默认环境时，模板逐字不变。
- 它不决定部署方式、回滚与 smoke 证据，不构成部署执行或公开发布授权，也不改变晋级与审批检查。启用[按模块区分环境](#多模块项目的环境归属)时只对拥有该环境的模块生效。
- 该字段不受 guard 保护、修改不需立案，但 AI 不得自行写入、修改或删除——由用户设定。删除该字段即恢复逐案判断是否部署。

## 外部环境定义（`OPENLOGOS_EXTERNAL_ENVIRONMENTS`）

派发部署任务的执行机（如 RunLogos Team 的执行机）可以在仓库之外提供环境的治理字段。

- 环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 的值是一份 JSON 文件的**绝对路径**，文件含 `schema: "openlogos/external-environments@1"`、来源说明 `source` 与 `environments[]`。每个环境只允许 `id`、`name`、`tier`、`aliases`、`description`、`health`、`version`、`secrets`；出现部署配置或门禁字段（`deploy`、`promote_from`、`require_approval`、`require_release_pass`、`manual_acceptance`、顶层 `proposal_default_env`）即判非法。
- 按环境 `id` 与仓库登记表合并：治理字段取外部，`deploy` 取仓库，仓库独有的环境原样保留。`proposal_default_env` 与按模块的环境归属只取仓库。CLI 不改写 `logos/environments.yaml`。
- 外部定义**不带门禁**：它覆盖的环境不执行仓库登记表上的审批、晋级、发布级验收与人工验收字段，由派发方在派发前把关。
- fail-closed：文件无法加载报 `ENV_EXTERNAL_INVALID`，字段非法或与仓库冲突报 `ENV_REGISTRY_INVALID`，都拒绝执行、不回落为只用仓库定义。
- `env list` / `env show` 标出每个环境的来源 `source`（`repo` / `external` / `merged`）、目标指纹与外部文件摘要；部署记录与部署报告写明来源；晋级、审批消耗、当前版本与回滚只采信来源相容的记录；部署日志脱敏取仓库与外部两份密钥名的并集。
- **外部环境定义只能由派发部署任务的执行机提供。** AI 在任何模式下（含 `--auto`）都不得设置或修改 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，不得生成、修改或替换外部定义文件，也不得借此改变部署目标或绕过审批、晋级、发布级验收与人工验收。
- 未设置该变量时，全部命令的行为与输出不变。

## guard 规则

- `logos/environments.yaml` 是 `guard.exempt` 的内置默认：它属于运维配置，修改不需立案。已显式配置 `guard.exempt` 的项目需执行 `openlogos exempt add logos/environments.yaml` 才获得该豁免。
- 登记表一旦出现 `promote_from`、`require_approval`、`require_release_pass` 或 `manual_acceptance`（或任何反斜杠字符——此时 guard 无法证明没有门禁），即成为**门禁策略来源**：豁免不再适用，有活跃提案也不放行，AI 对它的直接修改、删除或移动须经宿主原生审批（非交互模式下阻断）。
- 只读取已配置门禁的登记表的 shell 命令放行（例如带 `2>/dev/null` 的查询、搜索词里含 `cp` 或 `>` 的 `grep`）；只有写入、移动或删除它的命令才算写入。
- `openlogos approve`、`openlogos deploy --force-promote` 与 `openlogos accept`（任何参数形态）是 guard 受限命令，只能由人授权。
- `deploy` 只执行仓库内被跟踪的脚本与工作流，它们本就受 guard 保护——改变部署实际执行的内容必然需要立案。

## 相关内容

- [`env`](/zh/cli/env) · [`deploy`](/zh/cli/deploy) · [`approve`](/zh/cli/approve) · [`deploy-done`](/zh/cli/deploy-done) · [`smoke`](/zh/cli/smoke) · [`verify`](/zh/cli/verify)
- [测试结果格式](/zh/specs/test-results) · [变更管理](/zh/specs/change-management) · [PreToolUse Guard](/zh/specs/pretooluse-guard)
- [deployment-designer](/zh/skills/deployment-designer) · [deployment-executor](/zh/skills/deployment-executor)

## 多模块项目的环境归属

`deployment_gates.<module>.environments` 声明模块拥有的登记环境。Smoke 可定位目标模块并应用 `smoke.modules.<id>` 覆盖，独立模块命令使用带模块前缀的 smoke 规格。版本上下文 smoke 关联其部署身份，其他提案的阶段标记不受影响。
