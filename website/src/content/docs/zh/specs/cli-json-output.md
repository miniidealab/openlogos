---
title: CLI JSON 输出
description: OpenLogos CLI 命令的结构化 JSON 输出规格（status、next、verify、smoke、merge、slice plan、detect、module list），含契约版本握手。
---

OpenLogos CLI 在面向机器的命令上支持 `--format json`——包括 `status`、`next`、`watch`、`verify`、`smoke`、`deploy-done`、`deploy`、`approve`、`accept`、`env list` / `env show` / `env check`、`merge`、`slice plan`、`detect`、`flow show`、`change-lint`、`module list`、`select-tests`、`layered status` / `enable` / `disable` 与 `branch sync` / `status` / `integrate`——产出结构化 JSON，供 RunLogos 等外部工具以编程方式消费。

## 通用约定

- **触发**：在任何受支持的命令后追加 `--format json`
- **输出目标**：JSON 输出到 **stdout**；错误输出到 **stderr**
- **格式**：紧凑的单行 JSON（无缩进），适合管道
- **退出码**：与人类可读模式相同
- **编码**：UTF-8
- **字段命名**：`snake_case`

## 信封结构

所有命令共享一个通用信封：

```json
{
  "command": "<command-name>",
  "version": "<cli-version>",
  "timestamp": "<ISO-8601>",
  "data": { ... }
}
```

`command` 为命令名，如 `"status"`、`"next"`、`"verify"`、`"smoke"`、`"merge"`、`"slice plan"`、`"detect"`、`"module list"`。顶层 `version` 是 **CLI 版本**，不是契约版本（见下文）。

## 契约版本（`data.contract.version`）

`status`、`next`、`verify` 在 `data` 中携带机器契约版本：

```json
{ "command": "verify", "version": "0.16.0", "timestamp": "…", "data": { "contract": { "version": "1.1.0" }, … } }
```

- `data.contract.version` 遵循 SemVer，独立于 CLI 版本演进。**major**：删除必填字段或改变其含义、闭合枚举移除取值；**minor**：新增可选字段或枚举取值；**patch**：不改形态的澄清。
- 当前发射的取值：`status` / `next` 为 `1.0.0`、`1.1.0`（含 feature 分组或切片验收字段）或 `1.3.0`（含 plan-package 字段）；`verify` 为 `1.0.0`，含切片感知字段时为 `1.1.0`。
- npm 包在 `spec/schema/` 下随包发布对应的 JSON Schema：`status.schema.json`、`next.schema.json`、`verify.schema.json`。每份 schema 内嵌版本号（`x-contract-version`），校验对象是 `envelope.data`。这些 schema 是向后兼容的超集，旧响应仍能通过校验。
- **消费方**：按随包 schema 校验 `data`。缺少 `contract`，或 major 版本未知时，进入保守模式（只跟随 `next` 推进，启发式判断降级为仅观察）；遇到未知枚举值走保守分支；未知字段忽略。

### 0.15.0 起已移除的投影

0.15.0 的流程减法移除了若干投影，读取 `--format json` 的工具不应再依赖它们：

| 命令 | 已移除 | 说明 |
|------|--------|------|
| `verify` | `checklist`、`ac_trace` | verify 门禁只剩三项判定：结果账本一致、零失败、零未覆盖。`gate.reason` 不再产生 `checklist_incomplete` / `ac_trace_incomplete`；旧响应中出现时按 FAIL 处理即可。 |
| `status` / `next` | `plan_state.clarification` | 决策澄清不再是硬门，不再发射契约 `1.2.0`。 |
| `status` / `next` | merge 事务与切片事务的投影 | 合并改为一次调用 `openlogos merge <slug>`，切片由 `openlogos slice plan` 写入；不再发射契约 `1.4.0`。 |

## detect

```bash
openlogos detect --format json
```

返回 CLI 版本、Node.js 版本和项目检测信息：

```json
{
  "cli": {
    "version": "0.12.9",
    "node_version": "v22.0.0"
  },
  "project": {
    "name": "my-project",
    "locale": "zh",
    "lifecycle": "launched",
    "modules": [
      { "id": "core", "name": "核心功能", "lifecycle": "launched" }
    ],
    "description": "项目描述",
    "source_roots": { "src": ["src"], "test": ["test"] }
  },
  "yaml_diagnostics": null
}
```

在 OpenLogos 项目之外运行时，`project` 为 `null`。

## status

```bash
openlogos status --format json
```

返回阶段进度、模块状态、活跃提案和建议：

| 关键字段 | 描述 |
|-----------|-------------|
| `phases[]` | 全部 13 个阶段，含 `key`、`label`、`done`、`skipped`、`files` |
| `modules[]` | 每模块的生命周期、当前阶段、阶段进度、活跃变更、建议 |
| `modules[].active_change` | 提案步骤、任务进度、部署决策、冲突检测 |
| `modules[].active_change.code_required` | 「本提案是否需要代码」的单一事实源（见下） |
| `current_phase` | 第一个未完成的阶段 key（全部完成则为 `null`） |
| `lifecycle` | 由模块状态推导出的项目生命周期 |
| `yaml_diagnostics` | YAML 存在问题时的解析恢复状态 |
| `environments`、`environment_ledger` | 仅当存在 `logos/environments.yaml` 时出现：每个环境一个 EnvView（见 [env](#env-list--env-show--env-check)），以及部署账本的 `{path, corrupt_lines}`。登记表不合法时 `environments` 为 `[]`，并新增 `environment_registry_error: {code, message}` |

### 提案步骤

`proposal_step` 字段追踪变更提案生命周期：

| 步骤 | 含义 |
|------|---------|
| `writing` | 提案/任务仍有模板占位符 |
| `ready-to-delta` | 提案 + 任务已填、尚无 delta、`PLAN_APPROVED` 不在场——`plan-exit`「批准方案」门 |
| `delta-writing` | 提案已填写；delta 任务未全部勾选 |
| `ready-to-merge` | 所有 delta 任务已勾选（`spec-exit` 门） |
| `merge-generated` | 0.15 之前两步式 merge 的遗留取值；一次调用的 `openlogos merge` 直接进入 spec-complete 之后的步骤。 |
| `spec-complete-required` | 代码提案缺少 spec-complete marker；需先执行 no-delta `openlogos merge <slug>` 或完成 merge，再规划切片 |
| `test-id-required` | spec-complete 已完成，但缺真实 `UT-*` / `ST-*` / `SMOKE-*` ID，不能规划切片 |
| `ready-to-implement` | 规格已合并、`code_required`、`[code]` 切片尚未由 slice-planner 写定——`slice-exit`「切片待批准」门 |
| `coding` | 切片已批准；代码任务未全部勾选 |
| `ready-to-verify` | 所有代码任务已勾选 |
| `verify-passed` | `openlogos verify` 通过 |
| `verify-failed` | `openlogos verify` 失败 |
| `ready-to-deploy` | 验证通过，待部署（`deliver-entry` 门） |
| `deploy-done` | 已执行部署 |
| `ready-to-smoke` | 部署完成，待 smoke |
| `smoke-passed` | `openlogos smoke` 通过 |
| `smoke-failed` | `openlogos smoke` 失败 |

`ready-to-delta` 与 `ready-to-implement` 分别由变更流程重构和切片规划剥离新增；消费方（含 RunLogos）须同步识别。`implementing` / `in-progress` 仍为旧版本兼容值。

`spec-complete-required` 与 `test-id-required` 是代码提案进入 `plan-slices` 前的阻断诊断，不是 human gate，`--auto` 不得跳过。两种状态下 `next_node.id` 都不得为 `plan-slices`；JSON 会带 `reason`（`no_delta_spec_marker_missing` 或 `code_change_requires_real_test_ids`），供 driver 把工作派回 merge/spec-complete 或测试 ID 补齐，而不是误派 `slice-planner`。

### code_required

`modules[].active_change.code_required`（boolean）是「提案是否需要代码实现」的**单一事实源**，等于内部谓词 `isCodeRequiredForProposal`——`true` 表示提案含 `## [code]` 产出需求（有 `[code]` 段 / `[delta]` 新增 `UT-*`/`ST-*`/`SMOKE-*` / proposal 声明代码级），`false` 表示纯文档 / 纯规格提案。消费方应直接读本字段，替代自行用关键词正则重判。

- **仅在 `active_change` 非 null 时出现**；无活跃提案时整个对象（含本字段）不出现，故无活跃提案的项目不新增字段（golden 零漂移）。
- 一致性约束：`code_required==false` ⟹ `next_node.id` 绝不为 `code`/`plan-slices`，`slice` 子流程（`when: code_required`）整段跳过。`code_required==true` 且 `[code]` 未脱模板 ⟹ `proposal_step=="ready-to-implement"`、`next_node.id=="plan-slices"`。
- 对 no-delta 代码提案，`code_required==true` 仍要求先存在 `SPEC_MERGED`/`MERGED`。缺 spec-complete marker 返回 `spec-complete-required`；spec-complete 后缺真实测试 ID 返回 `test-id-required`。

### 编排机器字段

以下字段驱动外部编排器。它们遵循相同的**挂载 + 省略**规则：有 `modules[]` 时挂在 `modules[].*`，legacy 项目回退到顶层；消费方先读 `modules[].*`、缺则读顶层。未激活时**整字段省略**，保 golden 零漂移。

**`loop_state`**——仅 implement loop 激活时输出（`max_iters > 1`；builtin launched 默认满足）：

| 字段 | 类型 | 说明 |
|------|------|------|
| `subflow_id` | string | 激活 loop 的 subflow id（如 `implement`） |
| `until` | string | 收敛谓词（`tests_green` \| `code_slices_green`） |
| `max_iters` | number | resolved 迭代上限 |
| `iteration` | number | 已完成的 verify 轮次（当前 module 的 `LOOP_ITERS` 行数） |
| `converged` | boolean | 末轮测试绿 |
| `escalated` | boolean | `iteration >= max_iters && !converged`（达上限仍未绿） |
| `exhausted_skippable` | boolean \| 省略 | loop-exhausted 门是否可被 `--auto` 放行；仅当 overlay `set-loop` 写了 `exhausted_gate` 时输出 |

**`slice_state`**——仅切片循环激活时输出（`until == code_slices_green` 且 `max_iters > 1`；launched 下常驻）：

| 字段 | 类型 | 说明 |
|------|------|------|
| `total` | number | `[code]` 切片总数 |
| `done` | number | 已勾选切片数（`section_complete:code` 计数） |
| `current` | string \| 省略 | 第一个未勾 `[code]` 行标题；全部完成时省略 |
| `remaining` | number | `total - done` |

**`plan_state`**——launched 诊断对象，避免消费方把 `tasks.md` checkbox 进度误判为规划失败：

| 字段 | 类型 | 说明 |
|------|------|------|
| `plan_ready` | boolean | proposal/tasks 已脱模板、无 plan 层阻断 |
| `plan_gate_pending` | boolean | 停在 `plan-exit`：`ready-to-delta` 且 `PLAN_APPROVED` 不在场 |
| `plan_approved` | boolean | `PLAN_APPROVED` 在场，或已离开 `ready-to-delta` |
| `tasks_template_filled` | boolean | `tasks.md` 已脱模板且含有效 section 结构 |
| `tasks_execution_done` / `tasks_execution_total` | number | 当前 section checkbox 进度——**不得**用于反推 plan 是否 ready |
| `tasks_execution_scope` | string | `delta` \| `deploy` \| `code` \| `none` |
| `diagnostic` | string | 面向人/driver 的等待或阻断态短诊断 |

**`next_node`**（仅 `openlogos next`）——本轮该处理节点的编排提示，携带 resolved flow 的 `skill` / `working_agent` / `review_agent` / `pre_script` / `post_script`。默认 = 当前前沿节点，例外：

- 切片循环内（未收敛、未达上限）指向 `code` 工作节点，并带 `next_node.slice`（= `slice_state.current`，「只做这一片」）。
- 在 slice/plan 门处，`id` 之外附加 **`next_node.gate_id`**——如 `ready-to-implement` 且 `plan-slices` 已完成时输出 `id: "plan-slices"` + `gate_id: "slice-exit"`，提示宿主**不要**重派 skill，改按人类门处理。gate_id 映射：`ready-to-delta → plan-exit`、`ready-to-merge → spec-exit`、`ready-to-implement → slice-exit`、`ready-to-deploy → deliver-entry`。
- 命令级建议（`all_done`、`openlogos change <slug>`、`openlogos launch`）及 gate 被自动放行后省略。

**`GATE_AUTO_PASSED`**——活跃提案目录下的 **append-only 审计账本**（JSONL）。`next --auto` 每次自动放行 `skippable:true` 门时追加 `{gate_id, proposal_step, timestamp}`。它是**审计、非状态源**——历史行绝不授权后续部署或 gate；默认 `next`（无 `--auto`）一律忽略之。状态推进只认真实 marker（plan 认 `PLAN_APPROVED`、slice 认 `SLICES_APPROVED`）或实际 delta/切片产出。部署放行依据本次 `next --auto` 响应的 **live** `gate_auto_passed === true`。

## verify

```bash
openlogos verify --format json
```

返回 Gate 3.6 结果。门禁只有三项判定：结果账本一致、零失败、零未覆盖；预跑命令失败同样判 FAIL。

| 关键字段 | 描述 |
|-----------|-------------|
| `contract.version` | `1.0.0`；含切片感知字段时为 `1.1.0` |
| `summary` | 定义 / 人工 / 执行 / 通过 / 失败 / 跳过 / 未覆盖计数，覆盖率与通过率 |
| `gate` | `result`（`"PASS"` / `"FAIL"`）和 `reason` |
| `failed_cases[]`、`uncovered_cases[]`、`skipped_cases[]` | 用例清单 |
| `consistency` | `ok`、`reasons`、`unknown_result_ids`、`manual_result_ids`、`outside_eligible_result_ids`、`invalid_results`、`count_mismatches`、`count_mismatch_details` |
| `pre_run` | 模式、每段的 `status` / `exit_code` / `duration_ms`、结果路径、诊断与建议 |
| `sandbox` | 沙箱模式、是否隔离、状态、诊断、可选 `infos` |
| `smoke_precheck` | 针对活跃提案变更的 `SMOKE-*` 用例的 smoke 覆盖预检 |
| `report_path` | 验收报告路径 |
| `verify_mode`、`attempted_slice_id`、`eligible_test_ids`、`pending_test_ids`、`manifest`、`checkpoint`、`test_change_set` | 仅切片感知运行时出现（`verify_mode`：`slice-checkpoint` 或 `final`） |
| `level` | 0.16.27 起恒输出：`"proposal"`（`openlogos verify`）或 `"release"`（`openlogos verify --release`）；没有该字段的旧输出按 `"proposal"` 处理 |
| `requirements` | [环境要求](/zh/specs/test-results)检查的结果：`declared`、`acceptance_entries`、`missing_declarations`、`missing_environment`（只写变量名，不写值）、可选的 `isolation`（`sandboxed` / `unisolated`）与 `invalid` |
| `platform_skipped_cases` | 非空时出现：已放行的平台跳过 `[{id, detail}]` |
| `tier_mismatch_cases` | 非空时出现：本提案用例中没有平台原因的 skip（门禁原因 `case_tier_mismatch`），每项带 `fix_hint` |
| `rerun` | 0.16.26 起恒输出：`attempted`、`skipped_reason`（`precheck_failed`、`disabled`、`no_command`、`gate_blocked`、`no_failed_cases`、`too_many_failures`、`sandbox_unavailable`）、`max_cases`、`requested_ids`，以及按命令组的 `commands[]`（`stage`、`modules`、`ids`、`first_exit_code`、`rerun_exit_code`、`skipped_reason`、`status_after`） |
| `flaky_cases` | 非空时出现：首跑失败、复跑通过的用例 `[{id, module, first_error}]`。计为通过，但展示时应与失败、跳过并列，不并入通过 |
| `layers` | 仅分层开启的提案级验收输出：`tier`、`changed`、`affected`（`scenarios[].sources` 取 `declared` / `delta` / `shared_path`）、`main_path`（`count`、`limit`、`ids`、`problems`、`flaky_ids`）、`total`、`execution`（交给测试入口的清单）、`declaration`（`usable`、`missing`、`invalid`、`unknown`、`scenario_unknown`、`not_evaluated`、`none`）、可选的 `base_ref`、`expansion`（`level` 为 `none` / `full`）、`outside_result_count`，以及 `release_debt` / `release_debt_reason`——当前代码线上尚未被本平台发布级 PASS 覆盖的提案（`platform`、`head`、`release_commit`、`release_run_id`、`count`、`slugs`、`unconfirmed`、`unattributed`），只作提醒，不改变门禁 |
| `release` | 仅 `--release` 输出：`commit`（执行前固定）、`platform`（`<platform>-<arch>`）、`commit_unchanged`、`worktree_clean`、`head_at_finish` |
| `warnings` | 可选，如 `unclassified_skipped_cases`、`flaky_cases_present`、`rerun_config_invalid`、`layered_runner_not_narrowed`、`layered_config_invalid`、`layered_shared_change_unverified`、`layered_proposal_only_ignored` |

### 预运行模式

| 模式 | 描述 |
|------|-------------|
| `none` | 未配置预运行命令 |
| `pre_run_command` | 执行单个 `verify.pre_run_command` |
| `two_phase` | `regression_command` + `incremental_command`，按最后写入优先合并 |

`pre_run.commands[]` 中每个实际执行的条目带 `stdout_tail` 与 `stderr_tail`：该段命令输出的末尾最多 80 行、不超过 8 KiB（截断落在完整 UTF-8 字符边界），已去除 ANSI 控制序列。这两个字段只出现在 JSON 输出中，不写入 `acceptance-report.md`，命令输出全文也不落盘。`skipped` 条目没有这两个字段。

### 关卡失败原因

| 原因 | 描述 |
|--------|-------------|
| `pre_run_failed` | 预跑命令（`pre_run`、`regression` 或 `incremental` 任一段）非零退出，且账本中没有失败用例；不会用旧结果文件放行 |
| `result_ledger_inconsistent` | 结果账本不一致（见 `consistency`） |
| `failed_cases` | 一个或多个测试用例失败 |
| `incomplete_coverage` | 部分已定义用例无结果 |
| `smoke_runner_missing` / `smoke_reporter_missing` | smoke 覆盖预检阻断：提案改动了 `SMOKE-*` 用例，但没有接好 runner 或 reporter |
| `verify_requirements_invalid` / `acceptance_requirement_undeclared` / `verify_env_not_ready` | 环境预检失败（`verify.requirements` 结构非法、「验收标准」中的条目未声明，或缺少变量 / 命令 / 检查）；没有执行任何命令，也没有读取结果文件 |
| `case_tier_mismatch` | 本提案用例（`--release` 时为全部自动用例）没有平台原因就被跳过 |
| `test_change_set_invalid` | 已合并提案的测试变更集读不出 |
| `layered_base_ref_unavailable` / `layered_declaration_unusable` | 分层（完整档）：提案起点不可用，或「受影响场景」声明缺失、无效，且没有声明 `shared_change: true`；在执行任何命令之前判定 |
| `main_path_invalid` / `main_path_over_limit` | 分层：「主链路用例」小节写错，或主链路用例超过 `verify.layered.main_path_max`；在执行任何命令之前判定 |
| `layered_set_empty` | 分层：验收集合为空且未扩大到全量 |
| `main_path_flaky` | 分层：主链路用例靠复跑才通过 |
| `release_commit_changed` | `--release`：运行期间 HEAD 或工作区发生了变化 |

优先级：预跑有一段失败时，有失败用例取 `failed_cases`，否则取 `pre_run_failed`；预跑全部成功或未配置时，依次为 `result_ledger_inconsistent` → `failed_cases` → `incomplete_coverage`。

0.16.24 起环境预检类原因最先判定；分层开启时顺序为：预检 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` → `main_path_flaky` → 上述顺序（`case_tier_mismatch` 排在 `failed_cases` 之后）。`--release`：预检 → `release_commit_changed` → 上述顺序。环境预检失败与 `case_tier_mismatch` 不计入修复迭代。

### `verify --release` 与 `verify --release --check`

```bash
openlogos verify --release --format json
openlogos verify --release --check [--commit <sha>] --format json
```

- `--release` 与 `verify` 使用同一信封，`data.level` 为 `"release"` 并含 `data.release`；PASS 时退出码 0，否则 1。前置条件不满足时输出错误信封、退出码 2、不执行任何命令：`RELEASE_VERIFY_NOT_GIT`、`RELEASE_VERIFY_DIRTY`（`details.paths` 至多 20 条，`details.total` 为总数）或 `RELEASE_VERIFY_NO_COMMAND`。
- `--release --check` 只读。`data` 含 `level`、`commit`、`platform`、`valid`、`reason` 与 `latest`（判定所依据的运行）。有效时 `reason` 为 `null`，否则为 `latest_failed`、`other_platform_only`、`other_commit_only` 或 `no_conclusive_run`。`valid` 为 true 时退出码 0，否则 1；`--commit` 无法解析时为 `RELEASE_CHECK_COMMIT_INVALID`（退出码 2）。
- 判断某个提交能否发布，用 `--release --check`，不要用提案级的 `gate.result`。`history list` 支持 `--level proposal|release` 与 `--commit <sha>` 筛选。

### `VERIFY_PROPOSAL_BUSY`

不计入修复迭代的 verify 运行须持有模块事务锁，有界等待内拿不到锁时以 `VERIFY_PROPOSAL_BUSY` 退出（`error.details.retryable: true`，另有 `error.details.history`）。不写 `VERIFY_PASS` / `VERIFY_FAIL`，验收历史记一条 `aborted`，但共用的 `acceptance-report.md` 可能已是本次预检的报告。稍后重跑即可，不要当作验收失败处理。

### 切片 manifest 暂停

多切片 launched 变更中，`TEST_SLICE_MANIFEST.json` 缺失、非法或过期时，verify 不执行任何测试，输出 `data` 含 `reason`（如 `test-slice-manifest-missing`）与 `slice_verification_state` 的信封，并以退出码 `2` 退出；`test-slice-manifest-unsupported` 与 `test-slice-assignment-ambiguous` 的退出码为 `1`。恢复方法是重跑 `openlogos slice plan --file <slices.json>`，见 [测试切片清单](/zh/specs/test-slice-manifest)。

`status` 与 `next` 暴露同源的 `slice_verification_state`（`manifest_status`、`verify_mode`、`attempted_slice_id`、`confirmed_slice_ids`、`eligible_test_ids`、`pending_test_ids`）。可恢复时，`next` 返回 `next_node.id: "plan-slices"`、`skill: "slice-planner"`、`dispatch.idempotent: true`。

## smoke

```bash
openlogos smoke --format json
openlogos smoke --env staging --format json
```

返回部署后 smoke 验证结果：

| 关键字段 | 描述 |
|-----------|-------------|
| `environment` | 目标环境（来自 `--env` 标志，或 `null`） |
| `summary` | 与 verify summary 结构相同 |
| `gate` | Gate 3.8 结果和原因 |
| `changed_cases`、`diagnostics`、`runners` | 活跃提案变更的 `SMOKE-*` ID、预检诊断、已发现的 runner |
| `required_skipped_cases` | 仅非空时出现。`[{id, detail}]`：本提案变更用例中阻断门禁的 skip（`required_cases_skipped`） |
| `platform_skipped_cases` | 仅非空时出现。`[{id, detail}]`：因结果带 `reason_code: "platform-unavailable"` 且 `detail` 非空而放行的 skip |
| `sandbox` | 沙箱执行状态 |
| `report_path` | 生成的 smoke 报告路径 |
| `result_path` | smoke 结果 JSONL 路径 |
| `environment_evidence` | 仅在有登记表时出现：`target`、`deploy_id`、`ref`、`deploy_env_confirmed`、`env_evidence`（`declared` / `missing` / `mismatch`）、`mismatched_case_ids`、`missing_case_ids`、`fresh_results`、`verified`、`ledger_written` |

人工验收（环境配置了 `manual_acceptance`）：`data.manual_acceptance` 恒输出（`enabled`、`environment`、`deploy_id`、`deploy_confirmed`、`ref`、`baseline_ref`、`pending`、`passed`、`failed`、`remaining`、`regression_unresolved`、`unexecuted`、`warnings`）。`gate.result` 可为 `"PENDING"`（退出码 1），原因为 `manual_acceptance_pending`；另有新原因 `manual_scope_unresolved`、`manual_regression_unresolved`、`manual_cases_failed`。runner 为人工 SMOKE 写了结果时门禁以诊断 `manual_smoke_result_id` 失败。`status` / `next` 给出驻留态 `awaiting-manual-acceptance`。

`gate.reason` 优先级：`failed_cases` → 预检诊断码（`smoke_runner_missing` / `smoke_reporter_missing` / `smoke_cases_uncovered`）→ `required_cases_skipped` → `incomplete_coverage`。有登记表时，结果行的 `target_environment` 与本次环境不一致会使门禁以 `SMOKE_ENV_EVIDENCE_MISMATCH` 失败。

## deploy-done

```bash
openlogos deploy-done --env <id|alias> [--ref <git revision>] --format json
```

有登记表时，`data.environment` 为解析后的 id，`data.deployment` 含 `deploy_id`、`environment`、`ref`（40 位 commit 或 `null`）、`ref_source`（`explicit` / `unknown`）、`observed_head` 与 `ledger_written`。受门环境以 `DEPLOY_DONE_GATED_ENV` 拒绝；登记表相关错误为 `ENV_REGISTRY_INVALID`、`ENV_REQUIRED`、`ENV_UNKNOWN`、`ENV_REF_UNRESOLVED`。详见 [`openlogos deploy-done`](/zh/cli/deploy-done)。

## env list / env show / env check

```bash
openlogos env list --format json
openlogos env show <id|alias> --format json
openlogos env check [<id|alias>] [--probe] --format json
```

三个命令都只读，不要求活跃提案。

- **`env list`**——`registry_path`、`registry_present`（无登记表时为 `false`，`environments` 为 `[]`）、`proposal_default_env`（仅在配置时出现）、`environments[]`、`ledger`（`{path, corrupt_lines}`）与 `warnings[]`（如 `ENV_UNKNOWN_FIELD`）。
- **EnvView**（`environments[]` 的每一项，`status` 也使用）——`id`、`name`、`tier`、`aliases`、`current_ref`、`last_deploy`、`last_smoke`（含 `env_evidence`、`fresh_results`、`deploy_env_confirmed`、`verified`）。部署执行启用后另有 `previous_ref`、`deploy_mode`、`deploy_in_progress`，以及 `last_deploy.result` / `channel` / `mode` / `ref_requested` / `failure_reason`。配置了 `promote_from` 或 `require_approval` 的环境另有 `promote_from`、`require_approval`、`open_approvals[]` 与 `promotion`（`{from, candidate_ref}`）。
- **`env show`**——`environment`（登记表条目；`secrets` 只有变量名，配置了 `deploy` 时含 `deploy`——只有脚本、工作流或方案章节的引用，不含命令与密钥值）、EnvView 字段、`history[]`（最多 20 条，新到旧，`kind` 为 `deploy` / `smoke` / `approval`）、`ledger` 与 `warnings`。
- **0.16.25～0.16.50 的新增**——配置了相应字段的环境，EnvView 新增 `manual_acceptance`（`enabled`、`regression`、`waiting`）与 `require_release_pass`，`last_smoke.result` 可为 `"pending"`。提供了外部定义时，`env list` / `env show` 新增 `external`（`path`、`sha256`、`source`），每个环境带 `source`（`repo` / `external` / `merged`），外部或合并来源的环境另带 `target_sha256`。
- **`env check`**——`scope`、`ok`（为 `false` 时退出码 1）、`errors[]`（`ENV_FIELD_INVALID`、`ENV_DUPLICATE_ID_OR_ALIAS`、`ENV_GATE_REFERENCE_UNKNOWN`、`ENV_SECRET_MISSING`、`ENV_PROBE_FAILED`）、`warnings[]`、`secrets[]`（`{environment, name, present}`，永不含值）与 `probes[]`（未加 `--probe` 时为空）。

详见 [`openlogos env`](/zh/cli/env) 与[环境登记表](/zh/specs/environments)。

## deploy

```bash
openlogos deploy --env <id|alias> [--ref <revision>] [--rollback] [--channel proposal|version] [--dry-run] --format json
openlogos deploy --env <id|alias> --complete <deploy_id> --result done|failed --format json
openlogos deploy --env <id|alias> --abandon <deploy_id> --format json
openlogos deploy --env <id|alias> --reconcile --format json
```

成功时 `data` 含 `status`（`done` / `dry-run` / `awaiting-agent` / `reconciled` / `still-running` / `abandoned`）、`environment`、`deploy_id`、`channel`、`mode`、`ref_input`、`ref_requested`、`ref`（已确认的部署版本，或 `null`）、`ref_source`（`explicit` / `ci-reported` / `unknown`）、`rollback`、`rollback_from`、`duration_ms`、`ci`、`log_path`、`output_tail`（已遮盖密钥）、`ledger_written`、`proposal`（提案通道）、`plan`（dry-run / agent）与 `warnings`（如 `DEPLOY_REF_UNCONFIRMED`）。受门环境另有 `approval_id`、`promoted_from`、`promotion_override_reason`；dry-run 的 `plan` 另给出将使用的审批与晋级依据。

失败输出到 stderr。`DEPLOY_FAILED`、`DEPLOY_RESULT_UNKNOWN`、`DEPLOY_RECORD_FAILED` 在 `error.details` 中带本次部署信息（`deploy_id`、`exit_code`、`failure_reason`、`log_path`、`output_tail`、`deployed` 等）。`DEPLOY_PROMOTION_UNVERIFIED` 的 details 给出 `promote_from`、`requested`、`upstream_current_ref`、`upstream_candidate_ref`；`DEPLOY_APPROVAL_REQUIRED` 的 details 给出 `requested` 与可直接执行的 `approve_command`。其余拒绝都发生在执行任何部署之前。详见 [`openlogos deploy`](/zh/cli/deploy)。

发布级验收门禁（目标环境写有 `require_release_pass: true`）：请求提交在本机平台上没有发布级 PASS 时，在执行任何部署之前以 `DEPLOY_RELEASE_UNVERIFIED` 拒绝——`details` 给出 `environment`、`requested`、`platform`、`reason`（`no_conclusive_run` / `latest_failed` / `other_platform_only` / `other_commit_only`）、`latest_run_id` 与 `verify_command`，没有越过参数。成功部署新增 `release_run_id`（`--rollback` 时为 `null`），dry-run 的 `plan` 给出将依据的运行。

外部环境定义（设置了 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`）：部署记录与 `deploy` 输出带 `environment_source: "external"`、`external_sha256`、`external_target_sha256`。外部定义无法加载时报 `ENV_EXTERNAL_INVALID`，字段非法或与仓库冲突时报 `ENV_REGISTRY_INVALID`。

## approve

```bash
openlogos approve --env <id|alias> --ref <revision> [--note <文字>] --format json
```

成功时 `data` 含 `environment`、`approval_id`、`created`（已有同一环境同一 commit 的未使用审批时为 `false`，不写新记录）、`ref`、`ref_input`、`approver`（只作展示）、`note` 与 `recorded_at`。错误码：`ENV_REGISTRY_NOT_FOUND`、`ENV_REGISTRY_INVALID`、`ENV_REQUIRED`、`ENV_UNKNOWN`、`APPROVAL_NOT_REQUIRED`、`APPROVAL_REF_REQUIRED`、`ENV_REF_UNRESOLVED`、`APPROVAL_WRITE_FAILED`。AI 宿主阻断该命令时（它只能由人执行）不会产生任何输出。详见 [`openlogos approve`](/zh/cli/approve)。

## accept

```bash
openlogos accept --env <id|alias> --deploy <deploy_id> --case <ID>[,<ID>…] --result pass|fail [--note <文字>] [--evidence <路径>]… --format json
```

成功时 `data` 含 `environment`、`deploy_id`、`ref`、`recorded[]`（`{case_id, result}`）、`remaining`（本次部署仍无结果的人工用例）、`expired_pass`（为 `true` 表示本部署此前的冒烟通过已过期）、`recorder`（只作展示）与 `warnings`（如 `accept_evidence_missing`）。错误码包括 `ACCEPT_ARGS_INVALID`、`ACCEPT_NOTE_REQUIRED`、`ACCEPT_NOT_ENABLED`、`ACCEPT_NO_DEPLOYMENT`、`ACCEPT_DEPLOYMENT_UNCONFIRMED`、`ACCEPT_DEPLOY_CHANGED`（`details.expected` / `current`）、`ACCEPT_CASE_NOT_PENDING`（`details.not_pending`、`reason`）与 `ACCEPT_LEDGER_WRITE_FAILED`。整批写入或零写入。该命令只能由人执行：AI 宿主阻断时不会产生任何输出。见 [`openlogos accept`](/zh/cli/accept)。

## merge

```bash
openlogos merge <slug> --format json
openlogos merge <slug> --restore-drift --format json
```

`openlogos merge` 一次调用应用全部 delta，原子落盘（全有或全无）。成功时 `data` 包含：

| 字段 | 描述 |
|------|------|
| `slug` | 提案 slug |
| `result` | `"merged"`（首次合并，含 no-delta 的 spec-complete）、`"already-merged"`（自上次合并后没有变化）、`"amended"`（已合并提案的 delta 有改动，按记录的合并基线增量修正）或 `"drift-restored"`（`--restore-drift` 把直接改动存为补丁，并按 delta 写回） |
| `delta_digest` | 本次应用的 delta 摘要 |
| `target_count`、`targets` | 写入的规格文件 |
| `spec_merged_path` | `SPEC_MERGED` 路径 |
| `test_change_set` | 本提案新增 / 修改 / 删除的测试 ID |
| `invalidated_markers` | `amended` 时，因规格变化而清除的验收标记（在场的 `VERIFY_PASS`、`VERIFY_FAIL`、`DEPLOY_DONE`、`SMOKE_PASS`、`SMOKE_FAIL`） |
| `amend` | `null`；`amended` 时为 `{targets_recomposed, targets_added, targets_restored}` |
| `drift` | `amended` / `drift-restored` 时为 `{adopted, restored, patches}`——与新合并结果相同而自动采用的直接改动、按 delta 写回的目标、存到提案 `reviews/drift/` 下的补丁；其余为 `null` |
| `commit_paths` | 规格提交清单（项目根相对路径，升序）：本次实际写入的文件、自动采用的漂移目标、资源索引或 `decision_counter` 有变化的 `logos/logos-project.yaml`、原型产物。`already-merged` 时返回最近一次成功合并持久化的清单。用 `git add -f -- <commit_paths>` 暂存，不执行无路径参数的 `git add -u` / `git add .` |
| `commit_paths_edited` | 仅 `already-merged`：`commit_paths` 中合并后又被编辑的路径，提交前请核对 |

`status` 在 `modules[].active_change.spec_amend` 投影待应用的修正：`merged_delta_digest`、`current_delta_digest`、`pending`（无基线时为 `null`，表示无法判定）、`blocked_reason`（`baseline-missing`、`baseline-unreadable`、`drift`、`create-withdraw`、`prototype-changed`）与 `amend_count`。合并目标在合并后被手工改动（`drift`）时，`merge` 拒绝修正（`MERGE_AMEND_DRIFT`）并提示 `--restore-drift`。0.16.43 起 `spec_amend` 另有 `drift_adoptable`（与新合并结果逐字相同、自动采用的直接改动）与 `drift_blocked`（只有它非空时 `blocked_reason` 才为 `"drift"`）。`--restore-drift` 写回时目标再被改动，返回 `MERGE_AMEND_DRIFT_CHANGED`（`data.stage` 为 `before-write` 或 `partial-commit`）。`SPEC_MERGED` 在 `completed_at` 之外记录 `started_at`。错误使用下文的错误信封。

## slice plan

```bash
openlogos slice plan --file <slices.json> --format json
```

成功时 `command` 为 `"slice plan"`，`data` 包含 `slug`、`slice_count`、`slice_ids`、`task_fingerprint`、`spec_fingerprint`、`manifest_path`。失败时错误信封输出到 stderr，`error.code` 为 `SLICE_PLAN_*`；校验器拒绝时，顶层 `violations` 数组逐条带出 `code`、`path`、`message`、`fix_hint`。见 [`openlogos slice`](/zh/cli/slice)。

## select-tests

```bash
OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS='["UT-S01-01"]' openlogos select-tests --include '*.test.ts' --format json
```

只读，供项目的测试入口调用。标准输出只有一行 JSON，说明文字写到标准错误。`data` 的六个字段始终存在：

| 字段 | 描述 |
|------|------|
| `narrowed` | `true`：只启动 `files` 中的文件（`files` 为空表示不启动任何文件）；`false`：执行原测试命令 |
| `reason` | 不收窄的原因：`no_eligible_list`、`project_not_found`、`include_missing`、`test_roots_unavailable`、`file_unreadable`、`ids_not_found`；已收窄时为 `null` |
| `detail` | 说明文字，供人阅读，不作判断依据 |
| `eligible_ids` | 从变量读到的清单（去重、升序）；没有清单时为 `null`，空清单时为 `[]` |
| `files` | 选中的文件，相对于当前目录、以 `/` 分隔、升序；不收窄时为 `[]` |
| `missing_ids` | 在全部候选文件中都找不到的编号（仅 `ids_not_found`） |

收窄与否退出码都是 0（在项目之外也一样——报 `project_not_found`，而不是错误信封）；只有参数错误时为 2。消费方把非零退出、无法解析的输出或未知的 `reason` 一律按不收窄处理。入口写法见[测试结果格式](/zh/specs/test-results)。

## layered status / enable / disable

```bash
openlogos layered status --format json
openlogos layered enable [--lite] --format json
openlogos layered disable --format json
```

- **`layered status`**（只读）——`cli_version`、`managed_assets`（`ok`、`reason`、`paths`、`action`、`sync_stamp`；`ok: false` 时 `enable` / `disable` 会以 `LAYERED_SYNC_REQUIRED` 拒绝，先执行 `openlogos sync`）、`config`（`enabled`、`tier`、`main_path_max`、`shared_paths`、`shared_paths_source`、`shared_path_coverage`、`invalid_fields`）、`main_path`、`last_run`（`narrowed` / `not_narrowed` / `unknown`，附 `reason` 与 `layers` 摘要）、`readiness`（`ready` 与 `items[]`，`severity` 为 `blocker` / `notice`）、`plan`、`release_debt`、`release_debt_reason` 与 `warnings`。
- **`plan`**（分层未开启或没有活跃提案时为 `null`）预览此刻运行提案级 `verify` 会执行什么，不执行测试、不写任何文件：`active_change`、`tier`、`verify_mode`、`attempted_slice_id`、`verify_scope`、`expansion`、`total_count`、**`eligible_test_ids`**（交付前自测应运行的用例）、`pending_test_ids`、**`gate_block`**（`test_change_set_invalid`、`layered_base_ref_unavailable`、`layered_declaration_unusable`、`main_path_invalid`、`main_path_over_limit`、`layered_set_empty` 之一或 `null`，不含环境预检）、`available` 与 `reason`。`gate_block` 不为 `null` 时先修正提案。
- **`layered enable` / `disable`**——`enabled`、`changed`、`previous_enabled`、`config_path`、`active_change`、`hints`（如 `runner_must_select_files`、`main_path_empty`、`layered_narrowing_off`）；`enable` 另有 `main_path` 与 `notices`。`--proposal-only` 已于 0.16.40 删除，出现即为用法错误。
- 退出码：`status` 只要输出了报告就是 0；`LAYERED_CONFIG_UNREADABLE` 或用法错误为 1。

## branch integrate

```bash
openlogos branch integrate <ref> [--expect-proposal <slug>]... [--abort-on-conflict] --format json
```

成功信封输出到 stdout（`command: "branch integrate"`）。`data.result` 为 `integrated` 或 `up-to-date`（退出码 0），或 `conflicts`（退出码 2——命令本身成功，只是还有冲突）。字段：`aborted`（仅带 `--abort-on-conflict` 时为 `true`）、`source`（`ref`、`commit`）、`target`（`branch`，HEAD 分离时为 `null`；`head_before`）、`merge_base`、**`commit`**（`integrated` 时为新的 HEAD，其余为 `null`）、`fast_forward`、`expected_proposals`、`introduced_proposals`、`kept[]`（`{path, action: "kept-target" | "deleted"}`）、`registry`（形态同 `branch sync`）、**`conflicts[]`**（`{path, category, reason}`）、`markers_cleared` 与 `diagnostics`（如 `counter_both_advanced`）。

失败时错误信封写到 stderr、退出码 1，沿用 `branch sync` 的错误码。新错误码 `BRANCH_SOURCE_NOT_INTEGRABLE` 表示来源检查在发起合并之前未通过，没有任何改动；`details.reason` 为 `active-proposal`、`no-archived-proposal`、`unexpected-proposal`、`missing-expected-proposal`（附 `details.proposals`）或 `unverified-tail`（附 `details.archive_point` 与 `details.paths`）。见[分支同步规则](/zh/specs/branch-sync)。

## module list

```bash
openlogos module list --format json
```

返回模块注册表：

```json
{
  "modules": [
    { "id": "core", "name": "核心功能", "lifecycle": "launched" },
    { "id": "payment", "name": "支付模块", "lifecycle": "initial" }
  ]
}
```

## 错误信封

当命令失败时，JSON 模式向 **stderr** 输出错误信封：

```json
{
  "command": "<command-name>",
  "version": "<cli-version>",
  "timestamp": "<ISO-8601>",
  "error": {
    "code": "PROJECT_NOT_INITIALIZED",
    "message": "logos/logos.config.json not found."
  }
}
```

| 错误码 | 描述 |
|------------|-------------|
| `PROJECT_NOT_INITIALIZED` | 不在 OpenLogos 项目中 |
| `NO_TEST_RESULTS` | 未找到测试结果 JSONL 文件 |
| `NO_TEST_CASES` | 未找到测试用例规格文件 |
| `NO_SMOKE_RESULTS` | 未找到 smoke 结果 JSONL 文件 |
| `NO_SMOKE_CASES` | 未找到 smoke 用例规格文件 |
| `VERIFY_PROPOSAL_BUSY` | 不计次的 verify 运行未能及时取得模块锁；稍后重试（`details.retryable: true`） |
| `RELEASE_VERIFY_NOT_GIT` / `RELEASE_VERIFY_DIRTY` / `RELEASE_VERIFY_NO_COMMAND` / `RELEASE_CHECK_COMMIT_INVALID` | `verify --release` 的前置条件（退出码 2） |
| `DEPLOY_RELEASE_UNVERIFIED` | 目标环境要求发布级 PASS，而该提交在本机平台上没有 |
| `ENV_EXTERNAL_INVALID` | `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 指向的外部环境定义无法加载 |
| `BRANCH_SOURCE_NOT_INTEGRABLE` | `branch integrate` 来源检查未通过，没有任何改动 |

## 使用示例

```bash
# Check gate result in scripts
openlogos verify --format json | jq '.data.gate.result'

# Get current phase
openlogos status --format json | jq '.data.current_phase'

# List module lifecycles
openlogos module list --format json | jq '.data.modules[] | {id, lifecycle}'

# Conditional check
if openlogos verify --format json 2>/dev/null | jq -e '.data.gate.result == "PASS"' > /dev/null; then
  echo "All tests passed!"
fi
```

## 模块范围与历史字段

verify 可带 `data.scope`，smoke 可带模块范围与 `environment_evidence`。已完成的运行给出 `data.history`，执行中的早退可能会在 stderr 的 `error.details.history` 给出历史字段。`branch sync`、`branch status`、`branch integrate`、`knowledge …`、`history list`、`history show` 沿用标准命令信封。门禁已裁决为 FAIL 时，退出码可以是 1，数据仍在 stdout。
