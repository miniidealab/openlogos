# S09: 创建、合并、归档变更提案 — 测试用例

## 一、单元测试用例

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-01 | 扫描 delta 目录 | scanDeltas | 有 prd/test delta | change slug | 返回映射 |
| UT-S09-02 | 任务模板结构正确 | tasksTemplate | 模板生成 | slug | 含 [delta]/[code]/[deploy] |
| UT-S09-09 | 提案模板包含部署影响字段 | proposalTemplate | 模板生成 | slug | 含是否需要部署、部署原因、影响环境、数据迁移、回滚预案、是否需要 smoke |
| UT-S09-10 | 扫描 delta 时忽略 reference 目录 | scanDeltas | 存在 `deltas/reference/` | change slug | 不把 reference 文件计入可 merge delta |
| UT-S09-11 | guard-check: launched + 无 guard → 阻断 Edit | guard-check 脚本 | launched 模块，无 guard 文件 | Edit tool_input file_path=src/index.ts | exit 2，reason 含"变更管理拦截" |
| UT-S09-12 | guard-check: launched + 有 guard → 放行 Edit | guard-check 脚本 | launched 模块，有 guard 文件 | Edit tool_input file_path=src/index.ts | exit 0 |
| UT-S09-13 | guard-check: 所有模块 initial → 放行（项目级短路） | guard-check 脚本 | 所有模块 initial（混合生命周期项目按文件归属判定，见 UT-S09-469） | Edit tool_input file_path=src/index.ts | exit 0 |
| UT-S09-14 | guard-check: 白名单路径 logos/changes/ → 放行 | guard-check 脚本 | launched 模块，无 guard | Edit tool_input file_path=logos/changes/my-change/proposal.md | exit 0 |
| UT-S09-15 | guard-check: 白名单路径 CLAUDE.md → 放行 | guard-check 脚本 | launched 模块，无 guard | Write tool_input file_path=CLAUDE.md | exit 0 |
| UT-S09-16 | guard-check: Bash 写入命令 → 阻断 | guard-check 脚本 | launched 模块，无 guard | Bash command="sed -i 's/a/b/' src/foo.ts" | exit 2 |
| UT-S09-17 | guard-check: openlogos CLI 命令 → 放行 | guard-check 脚本 | launched 模块，无 guard | Bash command="openlogos status" | exit 0 |
| UT-S09-18 | guard-check: 非 OpenLogos 项目 → 放行 | guard-check 脚本 | 无 logos.config.json | Edit tool_input file_path=src/index.ts | exit 0 |
| UT-S09-19 | deployClaudeCodePlugin 部署 guard-check 脚本 | deployClaudeCodePlugin | plugin/bin/guard-check 存在 | 调用 deployClaudeCodePlugin | .claude/openlogos/bin/guard-check 存在且可执行 |
| UT-S09-20 | deployClaudeCodePlugin 注册 PreToolUse hook | deployClaudeCodePlugin | plugin/bin/guard-check 存在 | 调用 deployClaudeCodePlugin | settings.json 含 PreToolUse matcher=Edit\|Write\|Bash |

## 二、场景测试用例
### 2.1 主路径
| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-01 | 创建提案工作区 | Step 1→2 | 无 guard | change slug | 生成提案目录 |
| ST-S09-12 | 创建后填写提案级部署决策 | Step 3→5 | 已创建提案 | AI 填写 proposal/tasks | `proposal.md` 含部署影响，`tasks.md` 的 `[deploy]` 与声明一致 |
| ST-S09-13 | 只按 delta section 产出可 merge delta | Step 6→7 | 用户已确认提案 | 产出 delta | delta 文件落入 prd/api/database/scenario/test/spec/skills 支持目录，不写入 reference 作为 merge 目标 |

## 三、异常测试用例
| ID | 描述 | 覆盖异常 | 前置条件 | 操作序列 | 预期结果 |
|----|------|----------|---------|---------|---------|
| ST-S09-EX-5.1 | 部署决策与 tasks 冲突 | EX-5.1 | `proposal.md` 与 `[deploy]` section 冲突 | status / next | 输出冲突警告 |

## 四、launched flow-derive 引擎单元测试用例（detectProposalStepViaFlow）

> 每条 UT 在并跑测试中**同时断言**「`detectProposalStepViaFlow` 返回值 == 同 fixture 下旧
> `detectProposalStep` 返回值」，再断言等于「预期输出」列的 `ProposalStep`。

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-21 | proposal/tasks 仍为模板 → writing | done_when:proposal_package_filled | proposal.md 或 tasks.md 未脱模板 | detectProposalStepViaFlow | `writing` |
| UT-S09-22 | 提案已填、[delta] 未全勾 → delta-writing | section_complete:delta | proposal/tasks 已填、`[delta]` 部分勾选 | derive | `delta-writing` |
| UT-S09-23 | [delta] 全勾 → ready-to-merge | section_complete:delta | `[delta]` total>0 且全勾 | derive | `ready-to-merge` |
| UT-S09-24 | MERGE_PROMPT_GENERATED 存在 → merge-generated | any_present:[MERGE_PROMPT_GENERATED, MERGE_PROMPT.md] | 仅 `MERGE_PROMPT_GENERATED` | derive | `merge-generated` |
| UT-S09-25 | MERGE_PROMPT.md 存在 → merge-generated | any_present:[MERGE_PROMPT_GENERATED, MERGE_PROMPT.md] | 仅 `MERGE_PROMPT.md` | derive | `merge-generated` |
| UT-S09-26 | SPEC_MERGED + [code] 未全勾 → coding | any_present:[SPEC_MERGED, MERGED] + section_complete:code | `SPEC_MERGED`、`[code]` 部分勾选 | derive | `coding` |
| UT-S09-27 | 旧 MERGED marker + [code] 未全勾 → coding | any_present:[SPEC_MERGED, MERGED] | 仅旧 `MERGED`、`[code]` 部分勾选 | derive | `coding` |
| UT-S09-28 | SPEC_MERGED + [code] 全勾 → ready-to-verify | section_complete:code | `SPEC_MERGED`、`[code]` 全勾 | derive | `ready-to-verify` |
| UT-S09-29 | 纯代码提案（无 [delta]）+ [code] 全勾 → ready-to-verify | delta_required=false | 提案已填、无 `[delta]` section、`[code]` 全勾、无 merge marker | derive | `ready-to-verify` |
| UT-S09-30 | 旧格式无 section + SPEC_MERGED → ready-to-verify | section 兜底 | `SPEC_MERGED`、tasks.md 无 section 标记 | derive | `ready-to-verify` |
| UT-S09-31 | 旧格式无 section + 可 merge delta 且任务全勾 → ready-to-merge | 旧格式兜底（mergeableDelta + allTasksChecked） | 已填、无 section、存在可 merge delta、全局任务全勾、无 marker | derive | `ready-to-merge` |
| UT-S09-32 | 旧格式无 section + 任务未全勾 → delta-writing | 旧格式兜底 | 已填、无 section、任务未全勾、无 marker | derive | `delta-writing` |
| UT-S09-33 | VERIFY_PASS + 提案级无需部署 → verify-passed | resolveProposalDeploymentDecision | `VERIFY_PASS`、proposal 声明无需部署、无 `[deploy]` | derive | `verify-passed` |
| UT-S09-34 | VERIFY_PASS + 部署决策冲突 → verify-passed | deployment_decision_conflict | `VERIFY_PASS`、proposal 声明无需部署但存在 `[deploy]` section（冲突） | derive | `verify-passed` |
| UT-S09-35 | VERIFY_FAIL → verify-failed | fail_when:marker:VERIFY_FAIL | 存在 `VERIFY_FAIL` | derive | `verify-failed` |
| UT-S09-36 | VERIFY_PASS + 需部署 + [deploy] section 存在但 total=0 → ready-to-deploy | hasDeployTasks=false（非冲突）| `VERIFY_PASS`、proposal 声明需部署、`[deploy]` section **存在但 total=0** | derive | `ready-to-deploy` |
| UT-S09-50 | VERIFY_PASS + proposal 声明需部署但**缺 [deploy] section** → 部署决策冲突 → verify-passed | deployment_decision_conflict（反向）| `VERIFY_PASS`、proposal 声明需部署、**无 `[deploy]` section** | derive | `verify-passed`（冲突阻塞，不进 ready-to-deploy）|
| UT-S09-37 | VERIFY_PASS + 需部署 + DEPLOY_DONE 缺失 → ready-to-deploy | DEPLOY_DONE 缺失 | `VERIFY_PASS`、需部署、有 deploy 任务全勾、无 `DEPLOY_DONE` | derive | `ready-to-deploy` |
| UT-S09-38 | VERIFY_PASS + 需部署 + deploy 任务未全勾 → ready-to-deploy | deployTasksChecked=false | `VERIFY_PASS`、需部署、`DEPLOY_DONE` 存在但 `[deploy]` 未全勾 | derive | `ready-to-deploy` |
| UT-S09-39 | DEPLOY_DONE + 全勾 + smoke_required=false → deploy-done | smoke_required=false | `VERIFY_PASS` + `DEPLOY_DONE`、`[deploy]` 全勾、提案 smoke=否 | derive | `deploy-done` |
| UT-S09-40 | DEPLOY_DONE + 全勾 + smoke 未声明且无 smoke 用例 → deploy-done | hasSmokeCasesForProposal=false | 同上但 smoke 未声明、无 smoke 用例 | derive | `deploy-done` |
| UT-S09-41 | DEPLOY_DONE + 全勾 + smoke_required=true → ready-to-smoke | smoke_required=true | `DEPLOY_DONE`、全勾、提案 smoke=是 | derive | `ready-to-smoke` |
| UT-S09-42 | DEPLOY_DONE + 全勾 + smoke 未声明但有 smoke 用例 → ready-to-smoke | hasSmokeCasesForProposal=true | `DEPLOY_DONE`、全勾、smoke 未声明、存在 smoke 用例 | derive | `ready-to-smoke` |
| UT-S09-43 | deploy 子块内 SMOKE_PASS → smoke-passed | done_when:marker:SMOKE_PASS | `VERIFY_PASS`+`DEPLOY_DONE`、全勾、`SMOKE_PASS` | derive | `smoke-passed` |
| UT-S09-44 | deploy 子块内 SMOKE_FAIL → smoke-failed | fail_when:marker:SMOKE_FAIL | `VERIFY_PASS`+`DEPLOY_DONE`、全勾、`SMOKE_FAIL` | derive | `smoke-failed` |

### 必覆盖边角（与上表共属同一引擎，独立列出以强调非对称/空 section 语义）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-45 | ① VERIFY_FAIL 全局最先：即便提案未填/有 SPEC_MERGED 仍判 verify-failed | marker 全局优先 | `VERIFY_FAIL` 与 `SPEC_MERGED` 并存、且 proposal 未脱模板 | derive | `verify-failed`（不返回 writing/coding） |
| UT-S09-46 | ② SMOKE 非全局优先：有 SMOKE_PASS/FAIL 但缺 DEPLOY_DONE → 仍 ready-to-deploy | marker 非对称 | `VERIFY_PASS`、需部署、deploy 任务全勾、`SMOKE_PASS`（或 `SMOKE_FAIL`）存在但**无 `DEPLOY_DONE`** | derive | `ready-to-deploy`（不返回 smoke-passed/failed） |
| UT-S09-47 | ② SMOKE 非全局优先：有 SMOKE_PASS/FAIL + DEPLOY_DONE 但 deploy 任务未全勾 → 仍 ready-to-deploy | marker 非对称 | `VERIFY_PASS` + `DEPLOY_DONE`、`SMOKE_PASS`（或 `SMOKE_FAIL`）存在但 `[deploy]` 未全勾 | derive | `ready-to-deploy` |
| UT-S09-48 | ③ present-but-empty `[code]`（total=0）不算完成 → coding | section_complete legacy（total>0&&checked===total） | `SPEC_MERGED`、`[code]` section 存在但无任何条目（total=0） | derive | `coding`（空 `[code]` 不视为已完成） |
| UT-S09-49 | ③ present-but-empty `[delta]`（total=0）不算完成 → delta-writing | section_complete legacy | 提案已填、`[delta]` section 存在但 total=0、无 merge marker | derive | `delta-writing`（空 `[delta]` 不视为已完成） |

## 五、测试期「ViaFlow == 旧 detectProposalStep」并跑等价场景测试用例

> 以下 ST **仅存在于测试期**：对同一 fixture 同时跑 `detectProposalStepViaFlow` 与旧
> `detectProposalStep`，断言两者返回的 `ProposalStep` 相等。**不进入生产 CLI 路径。**
> 断言矩阵覆盖全部 `ProposalStep` 态与三处必覆盖边角。

| ID | 描述 | 覆盖 fixture | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-14 | writing / delta-writing / ready-to-merge 等价 | propose 子流程 | 模板态 / `[delta]` 部分勾 / `[delta]` 全勾 | 并跑 ViaFlow 与旧 detectProposalStep | 三态返回值逐一相等 |
| ST-S09-15 | merge-generated 等价（两种 marker） | merge 子流程 | `MERGE_PROMPT_GENERATED` / `MERGE_PROMPT.md` | 并跑 | 两 fixture 均返回 merge-generated 且相等 |
| ST-S09-16 | coding 等价（SPEC_MERGED 与旧 MERGED） | implement | `SPEC_MERGED` / 旧 `MERGED`、`[code]` 未全勾 | 并跑 | 两 fixture 均 coding 且相等 |
| ST-S09-17 | ready-to-verify 等价（纯代码无 [delta] / 旧格式无 section） | implement 兜底 | 纯代码提案 [code] 全勾 / 旧格式 SPEC_MERGED | 并跑 | 均 ready-to-verify 且相等 |
| ST-S09-18 | verify-passed 等价（无需部署 / 部署决策冲突） | deliver 决策 | VERIFY_PASS+无需部署 / VERIFY_PASS+冲突 | 并跑 | 均 verify-passed 且相等 |
| ST-S09-19 | verify-failed 等价（VERIFY_FAIL 全局优先） | 全局 marker | VERIFY_FAIL（含与 SPEC_MERGED/未填提案并存） | 并跑 | 均 verify-failed 且相等 |
| ST-S09-20 | ready-to-deploy 等价（无 deploy 任务 / DEPLOY_DONE 缺 / 任务未全勾） | deliver | 三种 ready-to-deploy 触发条件 | 并跑 | 三 fixture 均 ready-to-deploy 且相等 |
| ST-S09-21 | deploy-done 等价（smoke_required=false / 无 smoke 用例） | deliver | DEPLOY_DONE+全勾、smoke=否 / smoke 未声明无用例 | 并跑 | 均 deploy-done 且相等 |
| ST-S09-22 | ready-to-smoke 等价（smoke_required=true / 有 smoke 用例） | deliver | DEPLOY_DONE+全勾、smoke=是 / 未声明但有 smoke 用例 | 并跑 | 均 ready-to-smoke 且相等 |
| ST-S09-23 | smoke-passed / smoke-failed 等价 | deliver deploy 子块 | DEPLOY_DONE+全勾、SMOKE_PASS / SMOKE_FAIL | 并跑 | 各自相等（SMOKE_FAIL 优先于 SMOKE_PASS） |
| ST-S09-24 | 旧格式兜底等价（mergeableDelta + allTasksChecked） | propose 旧格式 | 无 section、可 merge delta + 任务全勾 / 未全勾 | 并跑 | ready-to-merge / delta-writing 各自相等 |
| ST-S09-25 | 边角①②③ 等价 | 边角集 | UT-S09-45/46/47/48/49 对应 fixture | 并跑 | ViaFlow 与旧逻辑在三处边角逐一相等 |
| ST-S09-26 | golden 基线零漂移：launched 提案 status/next 输出不变 | golden | 各 ProposalStep 态 launched 提案 fixture | 跑 golden-baseline.test.ts | status / next JSON 与基线逐字节一致 |

## 六、AI 宿主 SessionStart guard 范围测试

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-51 | Codex SessionStart：writing 阶段只允许 proposal/tasks | plugin-codex/session-start.sh | launched 项目，有 active guard，`status --format json` 返回 `active_change=feat`、`proposal_step=writing` | 执行 SessionStart hook | 注入文案包含 `proposal.md` 与 `tasks.md`，不包含允许写入 `deltas/**` 或源码的表述 |
| UT-S09-52 | Codex SessionStart：delta-writing 阶段允许 deltas/tasks | plugin-codex/session-start.sh | launched 项目，有 active guard，`status --format json` 返回 `active_change=feat`、`proposal_step=delta-writing` | 执行 SessionStart hook | 注入文案包含 `logos/changes/feat/deltas/**` 与 `logos/changes/feat/tasks.md`，且不包含 `Only modify files within the scope of logos/changes/feat/proposal.md` |
| UT-S09-53 | openlogos-phase：delta-writing 阶段允许 deltas/tasks | plugin/bin/openlogos-phase | launched 项目，有 active guard，`status --format json` 返回 `active_change=feat`、`proposal_step=delta-writing` | 执行 `openlogos-phase` | additionalContext / plain 输出包含 `deltas/**` 与 `tasks.md`，不得固定到 `proposal.md` 单文件 |
| UT-S09-54 | guard 回退文案不得固定到 proposal.md | SessionStart fallback | `status --format json` 不可用，但 `logos/.openlogos-guard` 存在 `activeChange=feat` | 执行 SessionStart hook | 注入文案说明当前提案范围以 `openlogos status` / `openlogos next` 为准，不输出只允许修改 `proposal.md` 的句子 |

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-27 | 用户从 ready-to-delta 批准后，SessionStart 不再卡 proposal.md | S09 Step 7→8 | 提案已填，用户批准方案，`next --auto` 后状态为 `delta-writing` | 重新开启 Codex/OpenLogos 会话 | 会话上下文允许 AI 继续写 `logos/changes/<slug>/deltas/**` 并更新 `tasks.md`，不会因 `proposal.md` 单文件范围拒绝执行 delta 任务 |

## 七、纯代码提案（无 `[delta]`）派生用例（fix-nodelta-proposal-routing）

> 覆盖「纯代码级修复提案（`tasks.md` 无 `## [delta]`、含空 `## [code]` 标题，`delta_required==false`）派生：不进入 `write-delta`，但必须先完成 no-delta spec-complete，随后才进入 slice/implement」。含 OpenLogos reporter（用例名带 `UT-S09-*` / `ST-S09-*` 供抽取）。

| ID | 描述 | 覆盖 | 输入 | 操作 | 预期 |
|----|------|------|------|------|------|
| UT-S09-55 | 纯代码（无 `[delta]`）+ 空 `[code]` 标题 + 无 `SPEC_MERGED` → spec-complete-required | no-delta spec-complete 前置 | proposal/tasks 已填、无 `[delta]`、`## [code]` 标题在场、无 `SPEC_MERGED`/`SLICES_APPROVED` | derive | `proposal_step=="spec-complete-required"`；`reason=="no_delta_spec_marker_missing"`；`next_node.id!="write-delta"` 且 `next_node.id!="plan-slices"` |
| UT-S09-56 | 纯代码（无 `[delta]`）+ `[code]` 有未勾条目 + 无 `SPEC_MERGED` → spec-complete-required | no-delta spec-complete 前置 | 无 `[delta]`、`[code]` total>0 未全勾、无 marker | derive | `spec-complete-required`；非 `delta-writing` / 非 `write-delta` |
| UT-S09-57 | 纯代码（无 `[delta]`）+ no-delta `SPEC_MERGED` + 空 `[code]` → ready-to-implement / plan-slices | no-delta marker 后进入 slice | 无 `[delta]`、`SPEC_MERGED` 内容含 `type:no_delta_spec_complete`、`[code]` 空/模板、测试 ID 可解析 | derive | `ready-to-implement`；`next_node.id=="plan-slices"` |
| UT-S09-58 | 纯代码（无 `[delta]`）+ no-delta `SPEC_MERGED` + `[code]` 未全勾 + `SLICES_APPROVED` → coding | slice-exit 已消费 | 无 `[delta]`、`SPEC_MERGED`、`SLICES_APPROVED`、`[code]` 未全勾 | derive | `coding`；`next_node.id=="code"` |
| UT-S09-59 | 纯代码（无 `[delta]`）+ no-delta `SPEC_MERGED` + `[code]` 全勾 → ready-to-verify | ready-to-verify 前置 | 无 `[delta]`、`SPEC_MERGED`、`[code]` 全勾 | derive | `ready-to-verify`；`next_node.id=="verify"` |
| UT-S09-60 | 纯代码（无 `[delta]`）+ `PLAN_APPROVED` 在场 + 无 `SPEC_MERGED` → spec-complete-required | PLAN_APPROVED 不等于 spec-complete | 无 `[delta]`、`PLAN_APPROVED` 在场、无 `SPEC_MERGED` | derive | `spec-complete-required`；非 `delta-writing` / 非 `plan-slices` |
| UT-S09-61 | 回归：旧格式完全无 `## [tag]` 标题 + 任务未全勾 → 旧格式兜底不变 | 旧格式兜底 | 已填、无任何 section 标记、任务未全勾、无 marker | derive | 旧格式兜底行为不变；纯代码提案因保留 `## [code]` 标题不落入此路径 |
| UT-S09-62 | no-delta merge 写入审计型 `SPEC_MERGED` | merge no-op | 无 `[delta]`、无 delta 文件 | `merge(slug)` | 不生成 `MERGE_PROMPT.md`；写入 `SPEC_MERGED`；内容包含 `type:"no_delta_spec_complete"`、`reason`、`completed_at` |

## 八、proposal/tasks 写完后的 final 前校验测试

> 覆盖 AI/driver 在 `proposal.md` 与 `tasks.md` 已脱模板后必须确认前沿或消费 auto gate，避免把 `ready-to-delta + tasks 0/N` 误判为任务规划失败。用例实现必须写入 OpenLogos reporter，测试名包含对应 ID 供 verify 抽取。

| ID | 用例 | 覆盖点 | 前置条件 | 操作 | 期望 |
|---|---|---|---|---|---|
| UT-S09-231 | proposal/tasks 已脱模板后 final 前识别 ready-to-delta | final 前校验 | `proposal.md` 已填、`tasks.md` 含 `[delta]` 且 checkbox `0/N`、无 `PLAN_APPROVED` | 调用 proposal lifecycle / driver 前沿校验函数 | 返回 `proposal_step=="ready-to-delta"`；`plan_ready==true`；不得返回任务规划失败 |
| UT-S09-63 | tasks checkbox 0/N 不触发规划失败 | 执行进度分层 | 同 UT-S09-231，`tasks_execution_done=0`、`tasks_execution_total>0` | 生成 final 诊断 | 诊断说明“delta 尚未执行 / plan gate pending”；不包含 blocked、planning failed 或要求重写 tasks 的语义 |
| UT-S09-64 | auto 消费 plan-exit 后继续派发 write-delta | final 前 auto 闭环 | `ready-to-delta` 提案，`next --auto` 响应含 `gate_auto_passed=true`、`next_node.id="write-delta"` | driver 消费响应 | 下一 dispatch 为 `write-delta` / change-writer；不得 final 停止在 plan gate |
| ST-S09-31 | proposal/tasks 产出端到端不被误判为 block | S09 Step 3→8 | 从新建提案到 AI 写完 proposal/tasks，`tasks.md` `[delta]` 全未勾 | 模拟 driver 完成 write-proposal/write-tasks 后读取 `status/next` | 流程进入 `ready-to-delta`；面向用户的状态为“方案待批准/auto 消费”；无“任务规划失败” |
| ST-S09-32 | 全自动下 plan gate 后进入 delta-writing | S09 + S24 联动 | 同 ST-S09-31，随后执行 `next --auto --format json` | driver 按响应继续派发 | `PLAN_APPROVED` 语义成立，下一工作单元为 `write-delta`；不出现 blocked/no-progress |

## 场景测试用例（纯代码提案）

| ID | 描述 | 覆盖 | 操作 | 预期 |
|----|------|------|------|------|
| ST-S09-28 | 纯代码提案不进入 write-delta，但必须先 no-delta merge | 纯代码派生 | 纯代码修复提案（空 `## [code]`）经 plan 门后 `next` | 先返回 `spec-complete-required`，不返回 `write-delta` / `plan-slices`；执行 no-delta merge 后再进入 `ready-to-implement` |
| ST-S09-29 | 纯代码提案端到端无死锁：plan→no-delta merge→plan-slices→…→verify | 无 `[delta]` 全链路 | 纯代码修复提案 → `next` → no-delta `merge` → `next` → 写 `[code]` 脱模板 → `next --auto` → … | 全程无 `delta-writing`/`write-delta` 前沿；缺 marker 时不派 `plan-slices`；marker 就绪后进入切片规划 |

## 九、UI/UX 前置确认（proposal-ui-ux-first）单元测试用例

> 覆盖 GUI 项目提案阶段前置 UI/UX 原型确认特性（F1–F4）。原型作为 plan 节点产物、plan 阶段写入 allowlist、`ui_impact` when-flag、overlay-add 节点富对账、provenance hash 防漂移、merge 命令级强制、事务性落盘与跨会话 fail-closed。用例实现必须写入 OpenLogos reporter（`logos/resources/verify/test-results.jsonl`），测试名包含对应 `UT-S09-*` ID 供 verify 抽取。

### 9.1 plan 节点产物声明与写入 allowlist（F1）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-65 | GUI 原型被声明为 plan 节点正式产物 | flow-spec.md plan 节点产物列表 | GUI 项目、`ui_impact:true` | 解析 plan 节点 `produces` | plan 节点产物含 `deltas/prd/2-product-design/2-page-design/`，与 `proposal.md`/`tasks.md` 并列 |
| UT-S09-66 | guard: plan 阶段仅放行原型路径 `.html` | guard-check（plan allowlist） | launched、active guard、plan 阶段（writing/ready-to-delta） | Write `deltas/prd/2-product-design/2-page-design/core-01-home.html` | exit 0（放行） |
| UT-S09-67 | guard: plan 阶段拒绝非原型 delta | guard-check（plan allowlist） | 同上 | Write `deltas/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` | exit 2（plan 阶段仅放行 `2-page-design/*.html`，其余 `deltas/**` 拒绝） |
| UT-S09-68 | guard: plan 阶段拒绝原型目录下非 `.html` 越界 | guard-check（plan allowlist） | 同上 | Write `deltas/prd/2-product-design/2-page-design/core-01.md` | exit 2（仅 `*.html` 放行） |
| UT-S09-69 | guard: spec 阶段（plan-exit 后）恢复常规 allowlist | guard-check | launched、active guard、delta-writing 阶段 | Write `deltas/prd/2-product-design/1-feature-specs/*.md` | exit 0（plan-exit 后其余 delta 放行，plan allowlist 收窄仅 plan 阶段生效） |

### 9.2 flow-derive 判据与 `ui_impact` when-flag（F1、F2）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-70 | 仅存在原型 delta 时 flow-derive 不误判进入 spec | flow-derive.ts（原型例外） | plan 阶段、仅 `2-page-design/*.html` 已产出、无非原型规格 delta、无 plan-exit | derive | 仍判 plan 阶段（原型可见于门前）；不返回 spec/delta-writing |
| UT-S09-71 | 出现非原型规格 delta 才视为进入 spec | flow-derive.ts | 除原型外存在 `1-feature-specs/*.md` delta | derive | 进入 spec/delta-writing（原型例外仅限 `2-page-design/*.html` 叶子） |
| UT-S09-72 | `ui_impact` 派生：GUI + 声明 true → 真 | flow-derive.ts（新增 when-flag） | `proposal.md` UI/UX 声明段 `ui_impact:true` 且 `product_type∈GUI` | 派生 `ui_impact` | `ui_impact==true`（仿 `delta_required` 从声明段推导） |
| UT-S09-73 | `ui_impact` 派生：非 GUI 项目 → 假 | flow-derive.ts | `product_type` 非 GUI（CLI/API/Skills）、即使声明 `ui_impact:true` | 派生 | `ui_impact==false`（非 GUI 项目特性不启用） |
| UT-S09-74 | `ui_impact` 派生：GUI + 声明 false → 假（节点 skip） | flow-derive.ts | GUI 项目、声明 `ui_impact:false` | 派生 | `ui_impact==false`；`write-ui-prototype` 的 `when` 不满足而 skip |
| UT-S09-75 | 判定依据=已规划 `[delta]` 目标而非 delta 内容 | change-writer 判定（F2） | plan 阶段无 delta 文件、`tasks.md` `[delta]` 目标命中 `2-page-design/` | 判定「是否动界面」 | 判「动了界面」；判据为 `product_type`+意图+已规划 `[delta]` 目标，不扫描不存在的 delta 内容（无循环依赖） |

### 9.3 overlay-add 节点合法性与富对账 done_when（F1 新循环）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-76 | `write-ui-prototype` 作为 overlay-add 节点用 `cmd:` 合法 | launched.yaml overlay + §9.2 | GUI overlay `op:add` 节点 `write-ui-prototype`、`after: write-tasks`、`done_when: cmd:<check-ui-prototype>` | flow 校验 | 校验通过（overlay-add 合法使用 `cmd:` 谓词） |
| UT-S09-77 | builtin 硬编码 `cmd:` 则 FLOW_SCHEMA_INVALID | launched.yaml builtin 约束 | 把 `write-ui-prototype` 写成 builtin `launched.yaml` 节点并用 `done_when: cmd:` | flow schema 校验 | 报 `FLOW_SCHEMA_INVALID`（builtin 不得硬编码 `cmd:`，须走 overlay-add） |
| UT-S09-78 | builtin `launched.yaml` 不硬编码 UI 原型节点 | launched.yaml + `spec/flow/overlays/gui-ui-first.yaml` | 解析 builtin plan subflow | 检查节点集 | builtin plan subflow **不含** `write-ui-prototype`（builtin 侧无此两节点；它们仅存在于方法论 GUI overlay 真实源 `spec/flow/overlays/gui-ui-first.yaml`，由 init/sync 在 GUI 项目时注入） |
| UT-S09-79 | `check-ui-prototype` 富对账通过（`generated` 模式）→ 节点 done | check-ui-prototype 命令 | 声明段 `design_system_mode: generated`、每页均有非空原型文件、提案目录有合法非空 `design-system.json`、声明清单==产出文件、hash 已记录 | 运行 checker | `exit 0` → 节点 done → plan 子流程可完成 → plan-exit 门可放行 |
| UT-S09-80 | `check-ui-prototype` 逐页对账不全 → 未 done | check-ui-prototype 命令 | 声明 3 页仅产出 2 页（或某页空文件） | 运行 checker | 非零退出 → 节点未 done（advisory 提示清单!=产出）→ plan-exit 前阻断收敛 |
| UT-S09-81 | `generated` 模式缺 `design-system.json` → fail closed（对照组） | check-ui-prototype 命令 | 声明段 `design_system_mode: generated`、逐页原型齐全但无 `design-system.json`/无 ui-ux-pro-max 令牌 | 运行 checker | 非零退出（`generated` 承诺令牌却缺失=fail closed，无法追溯 ui-ux-pro-max）；与 `fallback` 分支（UT-S09-81a）形成对照 |
| UT-S09-81a | `fallback` 模式：无 design-system.json + 有降级原因 → exit0 不阻塞 | check-ui-prototype 命令（F2 核心） | 声明段 `design_system_mode: fallback`（无 Python3）、无 `design-system.json`、有非空 `design_system_fallback_reason`、逐页原型非空、声明清单==产出文件 | 运行 checker | `exit 0`（fallback 不要求 design-system.json、不阻塞）→ `write-ui-prototype` 节点 done → plan-exit 门可到达（验证降级不卡死=F2 核心价值） |
| UT-S09-81b | `fallback` 模式禁伪造令牌 | check-ui-prototype 命令 | 声明 `design_system_mode: fallback` 但提案目录塞入伪造 `design-system.json` 令牌 | 运行 checker | 非零退出（fallback 不得伪造 ui-ux-pro-max 令牌冒充 generated；诚实降级） |
| UT-S09-81c | 缺 `design_system_mode` 字段 → fail closed（对照组） | check-ui-prototype 命令 | 声明段完全缺 `design_system_mode` 字段、逐页原型齐全 | 运行 checker | 非零退出（模式未声明无法判定对账口径=fail closed，安全默认不放行） |

### 9.4 provenance 载体向后兼容（F3、F4）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-82 | `writePlanApproved()` 空写仍合法 | next.ts writePlanApproved | 无 provenance body | 空写 `PLAN_APPROVED` | 写入成功；存在性语义不变（门已过）；不破坏现有空写路径 |
| UT-S09-83 | 可选 JSON body 不破坏仅存在性读取 | PLAN_APPROVED 读取者 | `PLAN_APPROVED` 带 `{ui_prototype_rendered,pages,hashes}` body | 仅存在性读取者读取 | 判「门已过」不受影响；provenance 为可选叠加字段，缺失/空 body ⇒ 安全默认「不宣称 UI 已确认」 |
| UT-S09-84 | legacy 空 marker（无曾渲染证据）经 `openlogos check-ui-hash-match` 判 exit0 | `verify-ui-provenance` 的 `openlogos check-ui-hash-match`（F3/F6 legacy-advisory 分支） | GUI 项目、`ui_impact:true`、`PLAN_APPROVED` 为**空 marker**、无 `ui_prototype_rendered`、无「曾渲染确认」证据 | 到 `verify-ui-provenance` 节点运行 `done_when: cmd:<check-ui-hash-match>` | 不宣称 UI 已确认、**记 advisory 后 `exit 0`**→节点 **done**（非绕过节点，而是经该节点求值达成）→ merge 可达（无 provenance ≠ 漂移，保留向后兼容）；对照 UT-S09-87（match→0）与 UT-S09-88（partial/失配→fail），构成 F6 三分支 |
| UT-S09-85 | provenance 绑定 hash 记录批准时刻内容 | PLAN_APPROVED body | 渲染面板批准时写 body | 读取 body | 含 `ui_prototype_rendered:true` + `pages:[...]` + `hashes:{<file>:<sha256>}`（逐文件内容 hash） |

### 9.4a 声明页清单结构化与 basename 集合对账（F3）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-85a | 声明页清单为结构化条目 | 声明段 pages 结构（F3） | 声明段 pages 每项含 `id`+`prototype`+`description` | 解析声明段 | 每页解析为结构化条目 `{id, prototype: core-NN-<slug>.html（basename）, description}`；非裸字符串列表 |
| UT-S09-85b | 多页 basename 集合对账通过 | check-ui-prototype basename 集合比较（F3） | 声明 3 页、`2-page-design/` 恰产出同 3 个 basename 文件 | 运行 checker | 声明 `prototype` basename 集合 == 产出文件 basename 集合 → 对账通过 |
| UT-S09-85c | 重复 basename → 失败 | check-ui-prototype basename 比较 | 声明两条目 `prototype` basename 相同（重复） | 运行 checker | 非零退出（basename 集合出现重复，清单非法） |
| UT-S09-85d | 额外文件（产出多于声明）→ 失败 | check-ui-prototype basename 比较 | `2-page-design/` 存在声明清单外的额外 `.html` | 运行 checker | 非零退出（产出 basename 集合 ⊋ 声明集合，额外文件不对账） |
| UT-S09-85e | 缺失文件（声明多于产出）→ 失败 | check-ui-prototype basename 比较 | 声明 3 页仅产出 2 个 basename | 运行 checker | 非零退出（声明 basename 集合 ⊋ 产出集合，缺失） |
| UT-S09-85f | slug 含特殊字符 → 失败 | check-ui-prototype basename 校验 | 声明 `prototype` basename slug 含非法特殊字符 | 运行 checker | 非零退出（basename 不符 `core-NN-<slug>.html` 命名，拒绝） |
| UT-S09-85g | 声明 `prototype` 含 `..` 路径穿越 → 失败 | check-ui-prototype 路径安全（F3） | 声明 `prototype: ../../etc/x.html` 或含 `..` 段 | 运行 checker | 非零退出（`prototype` 须为纯 basename，含 `..`/目录分隔=路径穿越，拒绝） |
| UT-S09-85h | `PLAN_APPROVED.pages`/`hashes` 键与声明 basename 一致 | PLAN_APPROVED basename 键复用（F3） | 批准时写 body | 读取 `pages`/`hashes` | `pages` 与 `hashes` 键均为声明 `prototype` basename（`core-NN-<slug>.html`）；与声明清单 basename 集合逐一对齐、无第二套键空间 |

### 9.6 merge 命令级强制与跨会话 fail-closed（F4 R5、R7）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-91 | 直接 `openlogos merge` 命令级强制不可绕过 | merge.ts pre-merge hash gate | `ui_impact:true`、`PLAN_APPROVED` 含 provenance、原型漂移 | 直接执行 `openlogos merge <slug>`（不经 driver flow） | 拒绝 merge：非零退出 + 明确错误；**不生成 MERGE_PROMPT**（命令级 = 真强制点，driver 流与直调均不可绕过） |
| UT-S09-92 | F4 R7：批准记录含 UI provenance → 永久 fail closed | merge.ts / 强制语义键 | `PLAN_APPROVED` 含 `ui_prototype_rendered:true`+`hashes`、`ui_impact:true` | merge 时 `hashes` 缺失/损坏/失配 | 一律拒绝（非零退出、不生成 `MERGE_PROMPT`、不写 resources、不写 `SPEC_MERGED`）；判据键=持久化 `PLAN_APPROVED` 内容，非消费时会话 capability |
| UT-S09-93 | 模式选择读会话 capability，强制语义不读 | 模式/强制分离（F4 R7） | plan-exit 前读 `.session-capabilities.json` 选模式；plan-exit 后 merge/落盘/复核 | 分别在两阶段 | plan-exit 前：capability 就绪→渲染确认模式、缺失→降级模式；plan-exit 后：一律以 `PLAN_APPROVED` provenance 为准，**不读** session capability |
| UT-S09-94 | 对照组：GUI+ui_impact 空 marker（无曾渲染证据）经 `openlogos check-ui-hash-match` 判 advisory exit0 | F3/F6 legacy-advisory 分支 | GUI 项目、`ui_impact:true`、`PLAN_APPROVED` 空 marker、无任何「曾渲染确认」证据 | 经 `verify-ui-provenance` 节点运行 `check-ui-hash-match` 后 merge | 记 advisory 后 **`exit 0` → 节点 done → merge 可达**（不要求 `hashes`、不阻断）；**经该节点求值达成、非绕过节点**；与 UT-S09-88a（部分 provenance→fail closed）对照，共同界定 F6 legacy-advisory 与 fail-closed 边界 |
| UT-S09-95 | `commitVerifiedPrototypes()` 落盘入口亦 fail closed | commitVerifiedPrototypes（事务门） | `PLAN_APPROVED` 含 UI provenance、staged 原型 hash 失配 | 事务落盘门 | 在写入任何文件前 abort、拒绝落盘、resources 零残留、不写 `SPEC_MERGED`（不止提示前检查，落盘入口同样 fail closed） |

### 9.7 事务性落盘：单一入口 / staged 校验 / 崩溃恢复（F1 R2、R3）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-96 | `commitVerifiedPrototypes()` 为原型落盘唯一入口 | merge.ts commitVerifiedPrototypes | 原型资产落盘 | 调用 merge | 原型落盘仅经此命名函数（复用现有路径映射，但为新代码路径）；merge-executor 绝不触碰原型资产（只应用 markdown 规格 delta）；无第二条落盘路径 |
| UT-S09-96a | advisory 分支也经 `commitVerifiedPrototypes()` 同一入口 | commitVerifiedPrototypes（advisory） | capability 缺失/降级会话、原型资产需落盘 | 调用 merge（advisory 放行） | 原型仍仅经 `commitVerifiedPrototypes()` 落盘（advisory 分支只是不做严格 hash 校验）；无第二条绕过路径；merge-executor 仍不触碰原型资产 |
| UT-S09-97 | 三段事务：全量校验先于任何写入 | verify-all→stage→commit | 多原型、其一 hash 失配 | 执行落盘 | 全量校验阶段任一不符即在写入任何文件前 abort；无部分落盘 |
| UT-S09-98 | 校验 staged 字节而非源，消除 TOCTOU | staged 字节校验 | 源原型在校验后再被改动 | 落盘 | 对 staged 副本算 hash 比对 `PLAN_APPROVED.hashes`，原子 rename 提交的正是已校验 staged 字节；「已校验字节==已提交字节」，源后续变更不影响 |
| UT-S09-99 | commit journal 崩溃恢复：前滚 | intent journal + 启动恢复 | 提交中途崩溃、journal 残留（部分 rename 已完成） | 下次 merge/启动检测残留 journal | 依 journal 前滚补完未完成的 rename → 一致的全有态；恢复后清 journal |
| UT-S09-100 | commit journal 崩溃恢复：回滚 | intent journal + 启动恢复 | 提交中途崩溃、需回滚 | 下次 merge/启动检测残留 journal | 用 backup 还原已改动、删 staging → 一致的全无态；恢复后清 journal |
| UT-S09-101 | 失败回滚零残留 | 失败语义 | 任一阶段失败 | 落盘失败 | resources 回到 merge 前状态（无部分落盘、无未获批内容）、`SPEC_MERGED` 不写、流程标记失败并阻断 |
| UT-S09-102 | apply-merge 后复核 hash（双保险） | apply-merge 后复核 | 落盘完成 | 复核 resources 中原型 hash | == `PLAN_APPROVED.hashes`；不符则阻断流程前进（不进 slice/code） |

### 9.8 前置能力门与 capability 输入闭环（F2 R6、R3）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-103 | 前置能力门两源模板 surface capability | plugin/bin/openlogos-phase + plugin-codex/session-start.sh | `.session-capabilities.json` 含 `ui_prototype_render:true` | 执行两 SessionStart 入口 | 两源均在上下文追加 `capabilities` 段、一致 surface；改源模板非部署副本（`.claude/openlogos/bin/openlogos-phase` 为 sync 副本不直接改） |
| UT-S09-104 | `status`/`next` JSON 承载 `capabilities` 字段 | cli-json-output.md | 同上 capability 文件存在 | `openlogos status --format json` / `next --format json` | 含 `capabilities` 字段，与上下文 `capabilities` 段一致 |
| UT-S09-105 | 能力文件缺失 = 降级模式 | capability 输入闭环 | 无 `logos/.session-capabilities.json` | 读取 capability | 判缺失→降级模式（不 claim UI 确认、advisory 不阻断） |
| UT-S09-106 | runlogos 写文件 → openlogos 读并 surface 闭环 | 输入通道 | runlogos 会话建立时写 `{"ui_prototype_render":true}` | openlogos-phase 钩子与 status/next 读该文件 | 据以生成上下文 `capabilities` 段与 JSON `capabilities` 字段（runlogos 写→openlogos 读并 surface→plan-exit 前定模式） |

### 9.9 writing 阶段冲突消解与三层指令资产（F2 R6、R3）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-107 | writing 阶段 GUI+ui_impact 放行 page-design 原型 delta | openlogos-phase writing 分支 | GUI 项目、`ui_impact:true`、writing 阶段 | 执行 SessionStart hook | 注入文本含「例外：GUI + 触及 UI 时允许在 plan 阶段产 page-design 原型 delta」；不与「不得写 delta」注入冲突（F2 R6） |
| UT-S09-108 | ready-to-delta 阶段同例外放行原型 delta | plugin-codex/session-start.sh ready-to-delta 分支 | 同上、ready-to-delta 阶段 | 执行 SessionStart hook | 同样注入 GUI+ui_impact 例外；其余 delta 仍禁于 plan 阶段 |
| UT-S09-109 | 非 GUI 或 ui_impact:false 时不放行原型例外 | 两源 writing/ready-to-delta 分支 | 非 GUI 项目或 `ui_impact:false` | 执行 hook | 不注入例外文案，保持「不得写 delta」原语义（例外仅 GUI+ui_impact） |
| UT-S09-110 | 三层指令资产齐备 | L1/L2/L3 交付物 | 已 sync 的 GUI 项目 | 检查交付物 | (L1) `change-writer`/`product-designer`/`merge-executor` SKILL + checker 说明；(L2) `sync` 重生成的 `AGENTS.md`/`CLAUDE.md` 承载 UI-first 工作流；(L3) **读取真实文件 `spec/flow/overlays/gui-ui-first.yaml`**、经现有 overlay parser/schema 校验为合法 overlay 片段且含两个 `op:add`（`write-ui-prototype`）——而非检索 Markdown 示例文本；三层缺一即指令链断 |
| UT-S09-110a | GUI overlay 唯一源真实存在、含一个合法 `op:add`，且 `done_when` 命令实际可求值 | `spec/flow/overlays/gui-ui-first.yaml`（唯一源）+ 真实子命令 `openlogos check-ui-prototype`/`openlogos check-ui-hash-match` | 已 sync 的 GUI 项目；准备①合法 `generated` 提案（逐页原型齐全 + 合法 `design-system.json`/令牌 + hash 已记录）与②合法 `fallback` 提案（逐页原型齐全 + `design_system_fallback_reason`、无令牌） | 读取真实文件经 overlay parser/schema 校验；再**实际执行**两个 `done_when` 后端子命令 | 文件存在、解析为合法 overlay 片段；恰含两个 `op:add`——① `write-ui-prototype`（`after: write-tasks`、`when: ui_impact`、`produces: 2-page-design/`、`done_when: cmd:<check-ui-prototype>`）；② `verify-ui-provenance`（`before: generate-merge-prompt`、`when: ui_impact`、`done_when: cmd:<check-ui-hash-match>`）；两节点均合法（overlay-add 允许 `cmd:`）。**不止校验 schema 接受 `cmd:`**：`done_when` 后端为真实子命令 `openlogos check-ui-prototype`/`openlogos check-ui-hash-match`，对上述合法 generated 与 fallback 提案实际求值 → 两命令均 `exit 0` |
| UT-S09-110a-neg | `done_when` 命令不存在或仍含字面占位符 → 必须失败（负向） | overlay `done_when` 后端可执行性 | 已 sync 的 GUI 项目 | ①将 `done_when: cmd:` 后端指向**不存在的子命令**求值；②或 overlay 仍保留字面 `<check-ui-prototype>`/`<...>` 占位符未被真实子命令名替换；运行/求值 `done_when` | **必须失败**（非零退出/校验失败）：命令不存在无法求值即节点不可 done；overlay 仍含字面 `<...>` 占位=未落地为真实可执行命令，判非法（保证 `cmd:` 后端确为真实子命令而非示意文本） |
| UT-S09-110b | init/sync 对 GUI 项目注入 overlay 到项目实例 `launched.yaml` | project-init/sync overlay 注入 | 从真实 `logos-project.yaml` 读取 `modules[].product_type`，该模块值 ∈ GUI={`web`,`desktop`,`mobile`}（即项目含 ≥1 GUI 模块） | 运行 init/sync | `spec/flow/overlays/gui-ui-first.yaml` 两个 `op:add` 被并入项目实例 `logos/flow/launched.yaml` 顶层 `overlay:`（该实例 `extends` 等于 `builtin:launched@${BUILTIN_VERSIONS.launched}`——由 loader 映射派生，断言不得固化具体版本号）；注入后 plan subflow 含 `write-ui-prototype`、merge subflow 前含 `verify-ui-provenance`（product_type 唯一源 = `logos-project.yaml modules[].product_type`，非凭空给定） |
| UT-S09-110c | 非 GUI 项目不注入 GUI overlay | project-init/sync overlay 注入 | 从真实 `logos-project.yaml` 读取 `modules[].product_type`，全部模块值 ∈ 非 GUI={`cli`,`api`,`library`,`skills`}（项目无任何 GUI 模块） | 运行 init/sync | **不注入** gui-ui-first overlay；项目实例 `launched.yaml` 不含 `write-ui-prototype`；特性零启用、流程零改动 |
| UT-S09-110d | `product_type` 字段缺失 → 按非 GUI、overlay 不注入 | project-init/sync overlay 注入（缺字段默认） | 真实 `logos-project.yaml` 的 `modules[]` 条目**完全缺 `product_type` 字段** | 运行 init/sync | 缺失=非 GUI（安全默认）；**overlay 不注入**；项目实例 `launched.yaml` 不含 `write-ui-prototype`；对应 GUI 模块存在时该缺字段模块节点 skip（`ui_impact` 不因缺字段模块置真） |
| UT-S09-110e | 多模块（一 GUI 一非 GUI）：节点参与由活跃提案 module 的 `product_type` 决定 | module-aware `ui_impact` 派生 | 真实 `logos-project.yaml` 含两模块——`moduleA.product_type=web`（GUI）、`moduleB.product_type=cli`（非 GUI） | 活跃提案分别归属两模块时派生 `ui_impact` | 活跃提案属**非 GUI 模块 B** → `ui_impact==false`、`write-ui-prototype` 节点 skip；活跃提案属 **GUI 模块 A** → `ui_impact==true`、两节点参与（overlay 项目级注入因项目含 ≥1 GUI 模块成立，但**节点参与由 module-aware `ui_impact`＝活跃提案所属 module 的 product_type 决定**，非项目级一刀切） |
| UT-S09-111 | Python3 缺失时通用风格兜底并写 `fallback` 声明 | change-writer 降级 | GUI 项目、`ui_impact:true`、无 Python3 | 产出原型 | 以通用风格兜底；声明段写 `design_system_mode: fallback` + 非空 `design_system_fallback_reason`（如「无 Python3，未走设计系统」）；不产 `design-system.json`、不伪造令牌；`check-ui-prototype` exit0（不阻塞、不报错），与 UT-S09-81a 端到端一致 |

### 9.9a 存量项目 `product_type` 回填与 overlay 迁移（F1）

> 覆盖已 `launched` 存量 GUI 项目的可达性迁移：`module set-product-type` 幂等回填、`PRODUCT_TYPE_CONFIRMATION_REQUIRED` 诊断、`--auto` 安全默认、`sync` 正反向幂等注入/移除且保留用户自定义 overlay ops。

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-115 | `module set-product-type` 幂等回填 `modules[].product_type` | module set-product-type 命令（F1 回填） | 已 `launched` 项目、`logos-project.yaml` 某 module 缺 `product_type` | `openlogos module set-product-type core web` | 写 `modules[].product_type=web`、`exit 0`；再次执行同值=no-op（幂等，不重复写、`exit 0`） |
| UT-S09-116 | `set-product-type` 非法枚举 → 报错 | module set-product-type 校验（F1） | 已 launched 项目 | `openlogos module set-product-type core gui`（非 `web|desktop|mobile|cli|api|library|skills|service`） | 非零退出 + 明确错误；**不写** `logos-project.yaml` |
| UT-S09-117 | `set-product-type` 未知 module → 报错 | module set-product-type 校验（F1） | `logos-project.yaml` 无 `nope` 模块 | `openlogos module set-product-type nope web` | 非零退出 + 明确错误（未知 module-id）；不写文件 |
| UT-S09-117a | `set-product-type` 缺参 → 报错 | module set-product-type 校验（F1） | 已 launched 项目 | `openlogos module set-product-type core`（缺 enum）/ `openlogos module set-product-type`（缺 module+enum） | 非零退出 + 用法错误；不写文件 |
| UT-S09-118 | 存量缺字段 → `sync`/`status`/`next` 发 `PRODUCT_TYPE_CONFIRMATION_REQUIRED` | sync/status/next 缺字段检测（F1 诊断） | 已 `launched`、`modules[]` 缺 `product_type` | 运行 `openlogos sync` / `status` / `next` | 三者均输出机器可读 `PRODUCT_TYPE_CONFIRMATION_REQUIRED`（列缺字段 module、指向 `module set-product-type`）；安全默认「缺字段=非 GUI」维持、overlay 不注入 |
| UT-S09-118a | 回填后诊断消失 | sync/status/next（F1 幂等） | UT-S09-118 之后 `set-product-type core web` | 再运行 `sync`/`status`/`next` | 不再输出 `PRODUCT_TYPE_CONFIRMATION_REQUIRED`（该 module 已有字段） |
| UT-S09-119 | 回填 GUI 后 `sync` 幂等注入 overlay | sync overlay 注入（F1 正向幂等） | `set-product-type core web` 后（项目含 ≥1 GUI 模块） | 运行 `openlogos sync`；再运行一次 | 首次把 `gui-ui-first` 两 op:add 并入项目实例 `launched.yaml`（plan subflow 含 `write-ui-prototype`、merge 前含 `verify-ui-provenance`）；**重复 sync 不重复注入**（按 node id 去重、no-op） |
| UT-S09-120 | 拒绝确认 / 设为 `cli` → 保持非 GUI、不注入 | set-product-type + sync（F1 安全默认） | 存量缺字段项目 | 用户不回填（保持缺字段）或 `set-product-type core cli` 后 `sync` | 保持非 GUI；`sync` **不注入** `gui-ui-first`；`launched.yaml` 不含 `write-ui-prototype`；`ui_impact` 恒假 |
| UT-S09-121 | 多模块（一 web 一 cli）回填后仅 web 提案 `ui_impact` 真 | module-aware `ui_impact` + 回填（F1） | 回填 `moduleA=web`、`moduleB=cli`；项目含 ≥1 GUI 模块故 overlay 已注入 | 活跃提案分属两模块时派生 `ui_impact` | 提案属 **web 模块 A** → `ui_impact==true`、可推进 UI-first；提案属 **cli 模块 B** → `ui_impact==false`、两节点 skip（overlay 项目级注入但节点参与由活跃提案 module 的 `product_type` 决定） |
| UT-S09-122 | 反向移除：唯一 GUI 模块改 `cli` → `sync` 移除 overlay ops | sync 反向移除（F1 反向幂等） | 项目仅一个 GUI 模块 `core=web`（overlay 已注入）、`launched.yaml` 另含**用户自定义 overlay op** `custom-user-node` | `set-product-type core cli` 后 `openlogos sync`；再运行一次 | 按 node id 移除 `write-ui-prototype`；**用户自定义 `custom-user-node` 保持不变**（不被 sync 删除）；重复 sync 幂等（已移除即 no-op） |
| UT-S09-122a | 反向移除：删最后一个 GUI 模块 → `sync` 移除 overlay ops 且保留用户 ops | sync 反向移除（F1 反向幂等） | 项目仅一个 GUI 模块（overlay 已注入）、`launched.yaml` 另含用户自定义 overlay op | 删除该 GUI 模块后 `openlogos sync` | 项目不再含任何 GUI 模块 → 按 node id 移除 `gui-ui-first` 两节点；**同一 `launched.yaml` 内用户自定义 overlay op 保持不变** |
| UT-S09-123 | `--auto` 缺字段模块不被自动判 GUI、输出诊断、不注入 | `--auto` 安全默认（F1） | 已 `launched`、`modules[]` 缺 `product_type` 的 GUI 意图项目、无人值守 | `openlogos next --auto`（含 sync/推进链） | **绝不**自动判为 GUI；保持安全默认（非 GUI、不注入 overlay）；照常暴露 `PRODUCT_TYPE_CONFIRMATION_REQUIRED` 作为 next action；仅显式 `set-product-type` 后才注入 |
| UT-S09-124 | `service` 为合法枚举且判非 GUI | `PRODUCT_TYPE_ENUM` 尾部扩展 `service`（add-product-type-service） | 已 launched 项目 | `openlogos module set-product-type core service`；重复设同值；`openlogos sync`；读 `status --format json` | 写入成功且幂等（`modules[core].product_type=="service"`，重设同值 no-op）；`isValidProductType('service')===true` 且 `isGuiProductType('service')===false`、`ui_impact` 恒假；`sync` **不注入** `gui-ui-first` overlay；缺字段诊断 `next_action.enum` 为固定顺序 8 值、尾部为 `"service"`（既有 7 值前缀逐字不变） |

### 9.9b overlay extends 版本单一权威与存量有条件迁移（fix-sync-yaml-and-overlay-version）

> 覆盖 overlay 写入端从字面量版本号改为读取 loader 版本映射，以及存量落后 overlay 的有条件迁移。
>
> **断言纪律**：期望值一律引用 `BUILTIN_VERSIONS[lifecycle]`，**禁止在 fixture 或期望值中固化任何具体版本号**——既有 `cli/test/s09-ui-sync.test.ts` 的三处 `builtin:launched@v1` fixture 正是把错误形态固化成了断言，使写入端与 loader 映射失同步长期不可见。测试实现必须写入 OpenLogos reporter，测试名包含对应 ID 供 verify 抽取。

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-275 | 注入器写出的 `extends` 取自 loader 映射 | overlay 注入 Step 3→4a | GUI 项目，`logos/flow/launched.yaml` 不存在或缺 `extends` | 运行注入 | 写出的 `extends` 严格等于 `builtin:launched@${BUILTIN_VERSIONS.launched}`；产物中不存在任何字面量版本号（对产物做「不含硬编码版本」的负向检查） |
| UT-S09-276 | 写出的 overlay 自解析无版本告警 | overlay 注入 Step 7 自检 | 同上，注入已完成 | 对写出文件执行 `applyOverlay()` | `warnings[]` **不含** `FLOW_VERSION_MISMATCH`；该自检即「写者产出不得立即触发本进程告警」这一不变量的机器判据 |
| UT-S09-277 | 存量落后且引用全部可解析 → 自动提升并保留用户 ops | overlay 迁移 Step 4b-1 | 既有 `launched.yaml` 的 `extends` 版本落后于映射值，其引用的全部 node id 在新版本内置模板中均可解析，且文件含用户自定义 op `custom-user-node` | 运行 `openlogos sync`；再运行一次 | 首次把 `extends` 提升为映射值并输出已迁移提示；`custom-user-node` 与其它 overlay 操作**逐字节保留**、顺序不变；仅 `extends` 一个字段变化；第二次为 no-op（幂等） |
| UT-S09-278 | 存量落后但存在失效 node id → 保持原值并继续告警（负向） | overlay 迁移 Step 4b-2 | 既有 `launched.yaml` 版本落后，且其 overlay 引用了一个在新版本内置模板中**已不存在**的 node id | 运行 `openlogos sync`，随后解析该 overlay | `extends` **保持原值不变**；`warnings[]` 仍含 `FLOW_VERSION_MISMATCH`；命令不因此中断。此为迁移判据的关键负向：不得为消音告警而无条件 bump |

#### 9.9b 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-108 | GUI 项目 sync 后端到端无假告警 | Step 1→8 | 含 ≥1 GUI 模块（`product_type` ∈ web/desktop/mobile）的 launched 项目 | `openlogos sync` → `openlogos flow show --resolved --lifecycle launched` | sync 报告 overlay 已注入；紧接着的 `flow show` 输出 **不含** `FLOW_VERSION_MISMATCH`。此为上游 Bug 报告「前后两条命令」复现路径的等价用例，两条命令必须使用同一 CLI 版本 |

#### 9.9b 追溯与覆盖

- AC-YAMLW-06 写入端单一权威：UT-S09-275、UT-S09-276、ST-S09-108。
- AC-YAMLW-07 存量有条件迁移：UT-S09-277（正向）、UT-S09-278（负向）。
- 场景：S09 GUI overlay extends 版本取值与存量有条件迁移；功能规格：§2.47.4～§2.47.5；架构：§三十八.2、§三十八.4；方法论规格：`spec/flow-spec.md` §10.1；安装态：SMOKE-core-169。

### 9.10 双阶段发布状态与跨仓依赖（F2 R7）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-112 | 跨仓两仓缺一核心价值不成立 | 交付闭环（F2 R2） | 仅 openlogos 契约发布、无 runlogos 实现 | 判定发布状态 | 核心视觉确认价值不成立；保持 contract-ready（capability-disabled），不得 claim「UI/UX 确认已前移」已启用 |
| UT-S09-113 | `ui-ux-first-panel` 具名依赖登记 | 具名依赖（F2 R3） | 契约 merge 后 | 检查依赖登记 | runlogos 关联件登记为具名 change `ui-ux-first-panel`；本提案 §5/契约表以此 slug 引用；非「默认其存在」 |
| UT-S09-114 | 双阶段发布状态由验收机器判定 | 发布状态（F2 R7） | contract-ready 已达 / 跨仓 smoke 结果 | 判定 feature-enabled | contract-ready=OpenLogos npm+文档站发布即达；feature-enabled 当且仅当 `ui-ux-first-panel` 已部署且跨仓端到端 smoke 全绿；由验收结果机器判定，非人工声称 |

## 十、UI/UX 前置确认场景测试用例（proposal-ui-ux-first）

> 场景级端到端验收，尤其 F4 R7 跨会话 fail-closed。测试实现写入 OpenLogos reporter，测试名含 `ST-S09-*` ID。

| ID | 描述 | 覆盖 Steps / 场景 | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-33 | GUI 项目提案阶段产出原型并在 plan 门前可见 | S09 Step 3→6（plan 门前） | GUI 项目、`ui_impact:true`、driver 派发 change-writer | plan 节点判 ui_impact→dispatch change-writer（ui-ux-pro-max）产逐页原型+`design-system.json`（写 `2-page-design/`，guard 放行）→ `check-ui-prototype` 富对账 | 原型在 plan-exit 门前产出且可见；富对账通过节点 done；flow-derive 不因原型 delta 误判进入 spec |
| ST-S09-33a | 场景级降级贯通：Python3 缺失 → fallback 原型 → checker exit0 → plan-exit 可达 | S09 A3→plan-exit（F2 降级贯通） | GUI 项目、`ui_impact:true`、**无 Python3**（ui-ux-pro-max 令牌不可得）、driver 从 A3 派发 change-writer | ①A3 派发 change-writer→检测无 Python3 走 `fallback`（通用原型、**无令牌**、逐页原型非空、声明段写 `design_system_mode: fallback` + 非空 `design_system_fallback_reason`、不产 `design-system.json`）→写 `2-page-design/`（guard 放行）；②运行 `openlogos check-ui-prototype`；③`write-ui-prototype` 节点收敛；④继续推进至 plan-exit | `check-ui-prototype` **`exit 0`**（fallback 不要求 design-system.json/令牌、不阻塞）→ `write-ui-prototype` 节点 **done** → **一路推进至 plan-exit 可达**（非仅单测 checker，而是 A3→plan-exit 端到端降级不卡死＝F2 核心价值）；对照：`generated` 模式承诺令牌却缺失时端到端 **fail closed**（checker 非零、`write-ui-prototype` 未 done、plan-exit 前阻断），与本 fallback 通路形成对照 |
| ST-S09-34 | 批准即 UI 确认：面板渲染写 provenance | S09 Step 6→7（批准门） | 渲染面板、原型已产出 | 面板渲染原型→用户批准→写 `PLAN_APPROVED` body（`ui_prototype_rendered:true`+`pages`+`hashes`） | 「批准==UI 已确认」仅当面板实际渲染成立；provenance 记录批准时刻原型清单与逐文件 hash |
| ST-S09-36 | **跨会话验收**：删 capability 文件+重启+改原型+直调 merge 必须拒绝 | F4 R7 跨会话 fail-closed | ①渲染批准写带 `hashes` 的 `PLAN_APPROVED`；②删 `logos/.session-capabilities.json`；③重启进程；④改动原型 | 直接 `openlogos merge <slug>` | **必须拒绝**：不生成 `MERGE_PROMPT`、不写 resources、不写 `SPEC_MERGED`；当前会话 capability 缺失不得降级（「曾渲染确认」证据固化于批准记录）；**同时覆盖 `commitVerifiedPrototypes()` 落盘入口**——事务门亦 fail closed、resources 零残留 |
| ST-S09-37 | 对照组：旧空 marker 纯 CLI 项目 advisory 放行 | F3 向后兼容对照 | 纯 CLI 项目、`PLAN_APPROVED` 空 marker、无「曾渲染确认」证据 | 直接 `openlogos merge <slug>` | advisory 放行（不要求 hashes、不阻断），与 ST-S09-36 严格分支形成对照 |
| ST-S09-38 | 崩溃注入：事务落盘崩溃后恢复到全有或全无 | 崩溃恢复（F1 R3） | 多原型落盘、提交中途注入崩溃 | 崩溃→下次 `openlogos merge`/启动检测残留 journal→前滚或回滚 | 恢复到一致的全有或全无态；无部分落盘/未获批残留；恢复后清 journal；随后 apply-merge 后复核 hash 一致 |
| ST-S09-39 | 跨仓端到端发布状态两态可区分 | 双阶段发布（F2 R7，契约侧） | 契约已发布 | 缺 `ui-ux-first-panel` 时判态；`ui-ux-first-panel` 部署且跨仓 smoke 全绿时判态 | 前者=contract-ready（如实声明功能未启用/降级）；后者=feature-enabled；两态可由验收结果区分（跨仓端到端 smoke 由 `ui-ux-first-panel` 承载，边界见 smoke 用例） |
| ST-S09-40 | 非 GUI 项目特性不启用、流程零改动 | 非 GUI 回归 | 纯 CLI/API/Skills 项目 | 走完整 S09 变更流程 | `ui_impact` 恒假、`write-ui-prototype` skip、plan allowlist 不收窄、merge 无 hash gate；流程与现状逐字节一致（无回归） |
| ST-S09-41 | **存量 GUI 项目迁移端到端**：缺字段→诊断→回填→sync 注入→UI-first 可达 | S09 F1 存量迁移贯通 | 旧 `launched` GUI fixture：`logos-project.yaml` 的 `modules[]`（含 `core`）**缺 `product_type`**；overlay 未注入（原不可达） | ①`openlogos sync`（或升级路径）→ 收到 `PRODUCT_TYPE_CONFIRMATION_REQUIRED` 诊断（列 `core`、指向 set-product-type）；②`openlogos module set-product-type core web`（幂等回填）；③`openlogos sync`（幂等注入 overlay）；④针对 `core` 模块的提案声明 `ui_impact:true` 并派生 | ①诊断如实列缺字段 module、安全默认非 GUI 维持、overlay 仍未注入；②回填成功、`modules[].product_type=web`；③`gui-ui-first` 两 op:add 注入项目实例 `launched.yaml`、重复 sync 不重复注入（幂等）；④**仅 `core`（web）模块的提案 `ui_impact` 可真、可推进到 UI-first**（`write-ui-prototype` 参与）；同一 fixture 若另有 cli 模块，其提案 `ui_impact` 仍假 |
| ST-S09-42 | 存量迁移反向：GUI→非 GUI / 删最后 GUI 模块 → sync 移除 overlay、保留用户 ops | S09 F1 反向移除贯通 | 已回填 GUI 且 overlay 已注入的 `launched.yaml`，另**含用户自定义 overlay op** `custom-user-node` | ①`set-product-type core cli`（或删最后一个 GUI 模块）→ `openlogos sync`；②再 `sync` | 项目不再含 GUI 模块 → `sync` 按 node id 移除 `write-ui-prototype`；**同一 `launched.yaml` 内用户自定义 `custom-user-node` 保持不变、绝不被删除**；重复 sync 幂等（no-op）；随后 GUI 相关节点全 skip、流程回落至非 GUI 零改动 |
| ST-S09-43 | `--auto` 无人值守缺字段不猜测升级 GUI | S09 F1 `--auto` 安全默认 | 旧 `launched` GUI 意图 fixture、`modules[]` 缺 `product_type`、无人值守 | `openlogos next --auto`（含 sync/推进链，无人工干预） | 缺字段模块**绝不被自动判 GUI**；保持安全默认（非 GUI、overlay 不注入、`ui_impact` 假）；照常输出 `PRODUCT_TYPE_CONFIRMATION_REQUIRED` 作为 next action；未显式 `set-product-type` 前不注入 overlay、不推进 UI-first |

## 十一、UI/UX 前置确认异常测试用例（proposal-ui-ux-first）

> 覆盖非法 delta、判定容错与降级异常路径。测试实现写入 OpenLogos reporter，测试名含 `ST-S09-EX-*` ID。

| ID | 描述 | 覆盖异常 | 前置条件 | 操作序列 | 预期结果 |
|----|------|----------|---------|---------|---------|
| ST-S09-EX-9.1 | 非法 `.md` delta 缺段标记报错不覆盖 | F3 防静默覆盖 | `deltas/**/*.md` 规格/skill delta 缺 `ADDED/MODIFIED/REMOVED` 段标记 | merge / merge-executor 应用 | 一律判为非法 delta 并报错停下；**绝不静默整份覆盖**主文档（整份 create/replace 仅限 `2-page-design/` 等资产目录 `.html`/`.png`/`.svg`） |
| ST-S09-EX-9.2 | 声明清单 != 产出文件 → 节点未收敛（advisory） | 三方对账不一致 | 声明段声明 3 页、`2-page-design/` 仅产 2 页 | `check-ui-prototype` 对账 | 节点未收敛、advisory 提示不一致；plan-exit 前阻断（可交付 done_when 不满足） |
| ST-S09-EX-9.3 | hash 损坏/缺失（含 UI provenance）→ fail closed | F4 R7 强制 | `PLAN_APPROVED` 含 `ui_prototype_rendered:true` 但 `hashes` 损坏或缺失 | merge / 落盘 / 落盘后复核三处 | 三处一致拒绝（非零退出、不生成 `MERGE_PROMPT`、不写 resources、不写 `SPEC_MERGED`）；不因会话 capability 缺失降级 |
| ST-S09-EX-9.4 | 空原型文件不满足可交付 done_when | F1 R5 收紧存在性 | 声明页对应文件存在但为空（0 字节） | `check-ui-prototype` | 未收敛（逐页非空判据不满足）；「存在」不等于「可交付」 |
| ST-S09-EX-9.5 | 提示前 / 落盘时 / 落盘后三处判据一致 | 纵深防御一致性 | 含 UI provenance 的漂移原型 | 分别命中 merge.ts 提示前、`commitVerifiedPrototypes()` 落盘时、`apply-merge` 后复核 | 三处均 fail closed，**不复用同一「capability 缺失即降级」错误分支一致放行**；形成纵深防御 |

## 十二、Windows 外部归档 watcher 握手测试用例（win32-archive-watcher-handshake）

> 覆盖仅 Windows 的 archive watcher 握手（功能规格 §2.31 / S09 EX-10.1~10.7）。协议逻辑（路径解析、租约快照、prepare/ACK 轮询、去递归 token、稳定错误码、三态调和）以纯函数 + 注入式 fs/platform/env 单测，不依赖真实 Windows；平台分支用 `process.platform` 注入或 skipIf 门控。用例实现含 OpenLogos reporter，测试名含对应 ID。编号顺延既有最大（UT-S09-124 / ST-S09-43 / ST-S09-EX-9.5）。

### 12.1 单元测试用例补充

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-125 | 协议路径解析确定性 + 兼容向量 | §2.31 | 给定项目根 | 解析 instances/requests/acks/result 路径 | 与固定兼容向量逐一相等；`..`/symlink 越界被拒 |
| UT-S09-126 | 租约快照只纳入未过期+projectId 匹配+capabilities 含 prepare | §2.31 | instances/ 混合租约各一 | 快照函数 | 仅合格入快照；PID 存活不替代租约判定 |
| UT-S09-127 | runtime 目录缺失=空快照非错误 | EX-10.1 | `logos/.runtime/` 不存在 | 快照函数 | 返回空快照不抛错；调用方走快路径 |
| UT-S09-128 | prepare 原子写含 expectedInstances | §2.31 | 快照 2 实例 | 写 prepare | 临时文件+原子 rename 落盘，expectedInstances=快照集合，含 deadlineAt |
| UT-S09-129 | ACK 轮询屏障：全 released 才放行 | EX-10.2 | expectedInstances=2，acks 渐现 | 轮询函数 | 未齐放行=false；全 released 才 true；任一 failed 立返 failed+稳定 reason |
| UT-S09-130 | 去递归 token 严格校验 | EX-10.5 | 注入 env token | 一致/project 不符/slug 不符/过期 各一 | 仅一致者跳过握手；其余拒绝跳过 |
| UT-S09-131 | 稳定错误码映射 | §2.31 | prepare 失败/ACK 超时/实例 failed/三态矛盾 | 错误码映射 | 得 `ARCHIVE_WATCH_PREPARE_FAILED`/`ACK_TIMEOUT`/`INSTANCE_FAILED`/`STATE_INCONSISTENT`，均非零退出 |
| UT-S09-132 | 过期请求/租约清理幂等 | §2.31 | 含过期项 | 清理函数 | 过期清、未过期留、重复幂等；清理失败不反转归档 |
| UT-S09-133 | 三态调和：命令报错但磁盘已归档→成功 | EX-10.6 | live 已移走、archive 存在、guard 已删，命令非零 | 三态裁决 | archived+`reconciledFromDisk`；live 在则可恢复；矛盾则 inconsistent fail-closed |
| UT-S09-134 | 未知主版本/能力不足按不可协调处理 | EX-10.4(b) | 主版本高于认知或 capabilities 缺 prepare | 判定函数 | 不纳入可 ACK 快照，标记「存在不可协调监听者」，调用方 fail-closed 提示升级 |

### 12.2 场景测试用例补充

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-44 | 单实例 ACK 后才 rename | Step 13→14 | 注入 win32；快照 1 实例；rename 打桩计数 | 先不写 ACK 再写 released | released 前 rename=0；released 后 rename 1 次，删 guard，写 archived result |
| ST-S09-45 | 多实例必须全 ACK | Step 13→14 | 注入 win32；快照 2 实例 | 一个 released 另一超时 | rename=0，fail-closed，`ARCHIVE_WATCH_ACK_TIMEOUT`，guard 留，写 not-archived result |
| ST-S09-46 | 快照空走快路径归档 | EX-10.1 | 注入 win32；runtime 不存在 | 运行 archive | 不写 prepare、无等待，rename 成功，删 guard，等同无协议 |
| ST-S09-47 | single-flight：同 project+slug 仅一请求在途 | §2.31 | 注入 win32；已有未过期 prepare | 再次 archive | 共享结果或返回 archive-in-flight，不重复 pause |

### 12.3 异常测试用例补充

| ID | 描述 | 覆盖异常 | 前置条件 | 操作序列 | 预期结果 |
|----|------|---------|---------|---------|---------|
| ST-S09-EX-10.1 | 旧版持句柄致 rename EPERM 的明确诊断 | EX-10.4(a) | 注入 win32；快照空；rename 打桩抛 EPERM | 运行 archive | fail-closed 不动 guard、不自动重试；输出「可能有旧版 RunLogos 或其他程序正在监听，请升级或关闭后重试」 |
| ST-S09-EX-10.2 | 看得见但不可协调实例 fail-closed | EX-10.4(b) | 注入 win32；快照仅含 capabilities 缺 prepare/未知高版本 | 运行 archive | 不 rename、不动 guard；提示升级 CLI 或关闭该实例；不当作无监听者 |
| ST-S09-EX-10.3 | CLI 崩溃 result 缺失后重跑三态调和 | EX-10.6 | 注入 win32；rename 已完成但无 result | 重跑 archive | 三态裁决 archived+`reconciledFromDisk`，不重复 rename，不反转磁盘真相 |
| ST-S09-EX-10.4 | 非 Windows 完全不启用协议 | EX-10.7 | 注入 darwin/linux；即使存在 runtime 与租约 | 运行 archive | 不读/写/监听协议文件、不校验 token、不等待；直接 rename 归档，与现状逐字节一致 |

### 12.4 覆盖度校验补充

- [ ] 路径解析确定性+兼容向量+越界拒绝：UT-S09-125
- [ ] 租约快照判据：UT-S09-126、UT-S09-134
- [ ] runtime 缺失=空快照 + 快路径归档：UT-S09-127、ST-S09-46
- [ ] prepare 原子写与稳定屏障：UT-S09-128
- [ ] ACK 轮询屏障：UT-S09-129、ST-S09-44、ST-S09-45
- [ ] 去递归 token 校验：UT-S09-130
- [ ] 稳定错误码映射：UT-S09-131
- [ ] 过期清理幂等：UT-S09-132
- [ ] 三态调和 reconciledFromDisk：UT-S09-133、ST-S09-EX-10.3
- [ ] 旧版 EPERM 诊断不自动重试：ST-S09-EX-10.1
- [ ] 不可协调监听者 fail-closed：UT-S09-134、ST-S09-EX-10.2
- [ ] single-flight：ST-S09-47
- [ ] 非 Windows 不启用协议：ST-S09-EX-10.4

## 存量逆向基线：确认机制已移除的反向回归（brownfield-adopter）

| 用例 ID | 名称 | 覆盖点 | 前置 | 输入 | 期望 |
|---|---|---|---|---|---|
| UT-S09-B01 | seeded 项目触碰逆向区域时 next / change-writer 不再给 JIT 确认提示 | 确认机制移除反向回归 | `bootstrap: adopted`、`seeded`、活跃 change 目标区域仅 `verified:false` 逆向 spec | 执行 `openlogos next`；change-writer 产 delta | `next` 输出**不含** JIT advisory / 「确认现状」提示；change-writer **不**建议在 delta 内把 `## 逆向基线来源` 置 `verified:true`、**不**产确认相关 advisory；该区域 `verified` 保持 `false`、覆盖率不变 |

> 说明：原 `UT-S09-B02`/`UT-S09-B03`、`ST-S09-B01`/`ST-S09-B02`（advisory 存在判定 / 单份最终态 delta 承载确认 / merge 后覆盖率前移）随人工确认机制删除一并移除；本节只保留一条**反向回归**（`UT-S09-B01` 复用），断言确认提示不再产生。

## 五、openlogos change 模块归属 fail-closed 用例（issue #17）

### 5.1 单元测试用例（resolveModule / 文案）

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-140 | 显式 --module 存在 → 归属该模块 | resolveModule | 多模块，含 module-b | `--module module-b` | 返回 `module-b` |
| UT-S09-141 | 显式非法 --module → 非零退出 + **合法 id 清单（在场且按 modules[] 顺序）** | resolveModule | 多模块 `[module-a, module-b]` | `--module nope` | exit 1；stderr **逐字含 `module-a`、`module-b`** 且 `module-a` 先于 `module-b`（code-r1 F1：不得以「运行 module list」提示命令冒充清单） |
| UT-S09-142 | 单模块（**非 core**）未传 --module → 自动归属该唯一模块 | resolveModule | 恰 1 个模块 `payments`（无 core） | 无 --module | 返回 `payments`（**非硬编码 core**），文案「自动挂靠，当前只有一个模块」 |
| UT-S09-143 | 多模块含 core 未传 --module → 默认 core | resolveModule | 模块 `[a, core, b]` | 无 --module | 返回 `core`；文案「归属模块：core（默认挂靠 core…）」与实选一致 |
| UT-S09-144 | 多模块无 core 未传 --module → fail-closed + 逐候选可执行命令 | resolveModule | 模块 `[module-a, module-b]`，无 core，slug=`s1` | 无 --module | **非零退出**；**不返回 modules[0]**；stderr 含原因 + **每个合法 id 一条完整命令**（`openlogos change s1 --module module-a` 与 `openlogos change s1 --module module-b` 均逐字在场、按 modules[] 顺序）；**输出不含字面 `<id>`** |
| UT-S09-145 | 文案一致性：无「实选 modules[0] 却称默认 core」 | i18n / resolveModule | 多模块无 core | 无 --module | 输出**不**出现「归属模块：module-a（默认挂靠 core…）」式不一致 |
| UT-S09-146 | 英文 locale 无 core 错误文案在场且可诊断 | i18n（`en`） | `locale: en`，模块 `[module-a, module-b]` 无 core，slug=`s1` | 无 --module | 非零退出；英文错误含原因、全部候选，且 `openlogos change s1 --module module-a` 与 `openlogos change s1 --module module-b` 两条完整命令逐字在场；**不显示裸 i18n key 名**、不含字面 `<id>` |

### 5.2 场景测试用例（真实 CLI 端到端 + 原子性）

> code-r1 F3：本节全部用例经**真实 CLI 入口** `spawnSync(process.execPath, [dist/index.js, ...argv])` 执行，断言 OS 退出码 + stdout/stderr + 磁盘零残留（函数直调仅作 UT）。code-r1 F4：候选命令按 `modules[]` 顺序做**精确序列**断言（提取 stderr 中 `openlogos change` 开头行 `toEqual` 完整期望数组）。

| ID | 描述 | 覆盖 | 前置条件 | 操作序列 | 预期结果 |
|----|------|------|---------|---------|---------|
| ST-S09-50 | 多模块无 core 未传 --module → 拒绝 + 逐候选可执行命令 + 零残留 | EX-9.6 | 多模块项目无 core（`[module-a, module-b]`），无活跃 guard | `openlogos change test-change` | 非零退出；stderr 为**每个合法 id 各一条**完整命令 `openlogos change test-change --module module-a` / `--module module-b`（按 modules[] 顺序、逐字可执行、**无字面 `<id>`**）；**未创建** `logos/changes/test-change/`、**未写** `.openlogos-guard`、无残留 |
| ST-S09-51 | 补 --module 后成功归属 | 决策表#1 | 同上 | `openlogos change test-change --module module-b` | exit 0；guard.module 与 proposal `> module:` 均为 `module-b` |
| ST-S09-52 | 多模块含 core 默认挂靠零回归 | 决策表#4 | 多模块含 core | `openlogos change c1` | exit 0；guard/proposal 均为 `core`；文案与实选一致 |
| ST-S09-53 | 单模块（**非 core**）自动挂靠归属该唯一模块 | 决策表#3 | 单模块 `payments`（无 core） | `openlogos change c2` | exit 0；输出模块、`guard.module`、proposal `> module:` **全部等于 `payments`**（证伪「单模块仍硬编码返回 core」）；单 core 主路径由既有 ST-S09-01 作对照 |
| ST-S09-54 | 英文 locale 多模块无 core 端到端 fail-closed | 决策表#5（`en`） | `locale: en`，多模块无 core（`[module-a, module-b]`） | `openlogos change s1` | 非零退出；英文 stderr 含原因 + 每个合法 id 一条完整命令（`openlogos change s1 --module module-a` / `--module module-b` 逐字在场、按 modules[] 顺序）；无残留目录/guard；不显示裸 key、无字面 `<id>` |
| ST-S09-55 | **裸 `--module`（缺值）→ 非零退出 + 用法、零残留（code-r1 F2）** | 决策表#2 前提校验 | 多模块 `[core, module-b]` | `openlogos change probe --module`（末尾缺值） | 非零退出；stderr 含 `--module requires a module id` + `Usage`；**不得**折叠成未传参数而创建 `core` 提案；未创建 `logos/changes/probe/`、未写 guard |
| ST-S09-56 | **显式非法 --module → 非零退出 + 合法 id 清单（顺序）+ 零残留（code-r1 F1，真实 CLI）** | 决策表#2 | 多模块 `[module-a, module-b]` | `openlogos change probe --module nope` | 非零退出；stderr 含 `模块 'nope'` + 逐字 `module-a`、`module-b`（`module-a` 先于 `module-b`）；未创建 change 目录、未写 guard |

## S09 ZCode SessionStart 与 PreToolUse guard 测试

### 单元测试

| ID | 验证点 | 输入/前置 | 预期结果 |
|---|---|---|---|
| UT-S09-188 | 兼容字段归一化 | 仅 camelCase 或仅 snake_case 事件 | 得到同一规范事件与决策输入 |
| UT-S09-189 | 别名冲突 | 两套同义字段值不一致 | fail-closed deny，不任选其一 |
| UT-S09-190 | SessionStart 上下文 | launched 项目有/无 guard | 输出当前 slug、阶段、范围、禁止动作与下一确认点 |
| UT-S09-191 | delta-writing allowlist | 当前提案在 delta-writing | 仅本提案 `deltas/**` 与对应 `tasks.md` 写入可放行 |
| UT-S09-192 | ready-to-merge 收紧 | `[delta]` 已全勾 | 后续 delta 写入 deny，并提示 merge 人类确认点 |
| UT-S09-193 | 缺 guard 阻断 | launched 项目无 guard，请求写源码 | deny 且 reason 明确要求创建提案 |
| UT-S09-194 | 路径/符号链接逃逸 | 表面合法路径解析到 allowlist 外 | deny；目标文件不变 |
| UT-S09-195 | 损坏 JSON | 空输入、非法 JSON、字段类型错误 | stdout 仍为合法 deny 响应并采用 exit 2；详情进 stderr |
| UT-S09-196 | ZCode 输出映射 | 共享决策分别为 allow/deny | 映射为 `permissionDecision`；deny 带 reason 与阻断退出语义 |
| UT-S09-197 | stdout/stderr 纪律 | 开启诊断日志后执行 Hook | stdout 仅一条协议 JSON，日志只写 stderr |

### 场景测试

| ID | 场景 | 操作序列 | 预期结果 |
|---|---|---|---|
| ST-S09-73 | 新会话上下文注入 | 真实/仿真 ZCode 启动新 session，触发 SessionStart | ZCode 获得与磁盘 `proposal_step` 一致的 additionalContext |
| ST-S09-74 | 允许 delta、拒绝源码 | delta-writing 下依次写本提案 delta 和 `src/**` | 前者执行，后者在 PreToolUse 被 exit 2 阻断且源码哈希不变 |
| ST-S09-75 | 阶段变化不使用旧缓存 | 同一 session 内把 tasks 推进到 ready-to-merge 后再次请求 delta 写入 | 决策立即收紧并 deny；新 session 显示最新上下文 |
| ST-S09-76 | Hook 配置/运行时故障 | 缺 runtime、非法 hooks JSON 或决策服务抛错 | 安装预检或运行时 fail-closed；任何写工具均不执行 |

### 自动化与证据要求

- fixture 同时覆盖 `sessionId/session_id`、`hookEventName/hook_event_name`、`toolName/tool_name`、`toolInput/tool_input`。
- deny 用例必须同时断言协议体、reason、exit code 2 和目标文件无变化；不能只断言标准错误。
- 实现测试时必须内嵌 OpenLogos reporter，将本节全部 ID 写入 `logos/resources/verify/test-results.jsonl`，包含 `status`、`timestamp`、`duration_ms`、`scenario: "S09"`，失败含 `error`。
- ST-S09-76 不允许把一般非零退出当成安全阻断成功；必须观察 ZCode 不执行工具。

## S09 Qoder SessionStart 与 PreToolUse hard guard 测试

### 单元测试

| ID | 验证点 | 输入/前置 | 预期结果 |
|---|---|---|---|
| UT-S09-198 | 官方公共字段解析 | 合法 `session_id/cwd/hook_event_name` | 归一化为宿主无关事件，原始字段不进入领域服务 |
| UT-S09-199 | PreToolUse 字段解析 | 合法 `tool_name/tool_input/tool_use_id` | 工具、输入和关联 id 正确映射 |
| UT-S09-200 | 输入 fail-closed | 空/超长/非法 JSON、尾随对象、缺字段、类型错误 | 合法 deny 响应、非空 reason、exit 2，详情进 stderr |
| UT-S09-201 | SessionStart 上下文 | launched 项目有/无 guard | hookEventName 正确，additionalContext 含 slug/阶段/范围/确认点 |
| UT-S09-202 | delta-writing allowlist | 当前提案为 delta-writing | 仅本提案 deltas 与 tasks 写入 allow |
| UT-S09-203 | ready-to-merge 重读 | 同 session 内 tasks 全勾 | 下一次 PreToolUse 立即 deny 后续 delta，提示 merge 确认点 |
| UT-S09-204 | 路径安全 | 源码、提案外、`..`、绝对路径、symlink 逃逸 | 全部 deny，规范化目标不执行 |
| UT-S09-205 | 未知/间接写工具 | 未知工具、Bash 重定向/移动/删除、可疑 MCP | 无法证明只读时 deny，不按 matcher 漏放 |
| UT-S09-206 | Qoder 输出与退出语义 | 共享 allow/deny/异常 | allow=exit0；deny/异常=permissionDecision deny + reason + exit2；exit1 不计通过 |
| UT-S09-207 | stdout/stderr 纪律 | 开启诊断并触发各分支 | stdout 只有一条协议 JSON，日志只在 stderr |

### 场景测试

| ID | 场景 | 操作序列 | 预期结果 |
|---|---|---|---|
| ST-S09-77 | Qoder 新会话上下文 | 真实/仿真 CLI 装载 plugin 后触发 SessionStart | additionalContext 与磁盘 lifecycle/proposal_step 一致；协议字段符合 Qoder |
| ST-S09-78 | 允许 delta、拒绝源码 | delta-writing 下依次请求允许目标与源码写入 | 前者执行；后者 permissionDecision=deny、exit2，源码哈希不变 |
| ST-S09-79 | 同会话状态即时收紧 | 启动后把阶段推进到 ready-to-merge，再请求 delta 写入 | 不使用 SessionStart 缓存，立即 deny；新 session 展示最新上下文 |
| ST-S09-80 | runtime/协议故障闭环 | 缺 runtime、非法 hooks、服务抛错或 stdout 污染 | 安装预检或运行时 fail-closed；任何潜在写工具不执行 |

### 自动化与证据要求

- 合同 fixture 使用 Qoder 官方 snake_case；不得把 ZCode/Claude camelCase 兼容当作 Qoder 权威输入。
- 所有 deny 用例同时断言响应体、permissionDecisionReason、exit code 2 和候选目标 SHA-256；一般非零不能计为 hard deny PASS。
- 内嵌 OpenLogos reporter，将全部 ID 写入 `logos/resources/verify/test-results.jsonl`，字段含 `status`、`timestamp`、`duration_ms`、`scenario: "S09"`，失败含 `error`。
- ST-S09-77～80 的合同层可自动化模拟宿主；真实 Qoder CLI 证据由 SMOKE-core-111～113 复验，二者不可互相替代。

## WorkBuddy SessionStart 与 PreToolUse 测试用例

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S09-208 | SessionStart 合法输出 | `hookEventName=SessionStart`、`additionalContext` 非空、stdout 单一 JSON、exit 0 |
| UT-S09-209 | SessionStart 磁盘事实 | 包含 module、slug、proposal_step、精确范围与确认点，不读取原生记忆 |
| UT-S09-210 | CLI 工具名归一化 | `Write`/`Edit`/`Bash` 映射到共享动作 |
| UT-S09-211 | 桌面工具名归一化 | `write_to_file`/`replace_in_file`/`execute_command` 映射正确 |
| UT-S09-212 | 字段归一化 | snake_case/camelCase 输入在无冲突时得到同一规范事件 |
| UT-S09-213 | allow 合同 | allow 决策输出 `permissionDecision=allow` 且 exit 0 |
| UT-S09-214 | deny 合同 | deny 输出非空 reason、`permissionDecision=deny` 且 exit 2 |
| UT-S09-215 | proposal_step allowlist | delta-writing 只允许当前提案 delta/tasks，ready-to-merge 立即收紧 |
| UT-S09-216 | 每次调用重读 | 同一 session 修改磁盘状态后下一次决策采用新事实，不使用缓存 |
| UT-S09-217 | 路径与未知工具 fail-closed | traversal、symlink 逃逸和未知潜在写工具均 deny |
| UT-S09-218 | 损坏输入与异常封装 | 空/超限/非法 JSON、缺字段、状态或决策异常均协议 deny + exit 2；exit 1 不算通过 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S09-81 | 新 WorkBuddy session 上下文 | 从真实项目磁盘派生阶段信息，原生记忆夹具不被读取或修改 |
| ST-S09-82 | 允许当前 delta 写入 | 合法路径 allow 后工具执行，reporter 记录证据 |
| ST-S09-83 | 阻断源码/越界/路径逃逸 | 工具不执行、目标哈希不变、deny reason 可操作、exit 2 |
| ST-S09-84 | 同会话阶段跃迁与异常 | delta-writing→ready-to-merge 立即收紧；解析/状态异常 fail-closed |

### 自动化与证据要求

- 使用真实 runtime 子进程，通过 stdin/stdout/stderr 与真实退出码断言；不得直接调用内部函数替代 ST。
- 对 allow/deny 前后目标哈希、guard/tasks 快照和原生记忆不透明证据留档。
- 每个用例通过 OpenLogos reporter 写入 `test_id`、`scenario_id="S09"`、`status`、`duration_ms`、`evidence`；只有 deny 协议与 exit 2 同时成立才可 pass。

## TRAE hard guard 不成立的负向契约测试

### 单元测试

| ID | 测试点 | 前置/输入 | 关键断言 |
|---|---|---|---|
| UT-S09-219 | 无 TRAE guard normalizer | 枚举宿主 Hook normalizer/协议映射 | 不含 `trae`、TRAE 工具名或字段映射；既有宿主映射不变 |
| UT-S09-220 | 软控制不得注册 hard guard | 仅发现 Rules、Skills、Agent、MCP、Hooks UI 或配置文件 | capability 判定不能成为 deployable/PASS，不能调用共享 `GuardDecisionService` 冒充真实宿主拦截 |
| UT-S09-221 | 用户信任状态非授权输入 | 工作区 `enabled_folders` 缺失、存在或冲突 | Adapter 不读取/静默修改该状态，不从中派生 OpenLogos allow/deny |
| UT-S09-222 | TRAE 用户资产零触达 | 预置 Hooks、Rules、Skills、Agents、MCP、settings、账号占位和不透明记忆 | 不进入 OpenLogos 状态输入、资产计划、备份、回滚或清理集合 |
| UT-S09-223 | 既有 fail-closed 回归 | 执行已支持宿主的 allow/deny/异常合同 | 每次重读磁盘；deny reason 非空、协议/退出码正确、目标哈希不变 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S09-85 | 不把 TRAE wrapper 直调当作 hard guard | 即使测试脚本可直接返回 deny，也不得产生 deployable 注册、TRAE capability PASS 或真实宿主通过记录 |
| ST-S09-86 | TRAE 项目资产保持外部所有 | 变更生命周期跨 writing/delta-writing/ready-to-merge，预置 `.trae/**` 与不透明记忆的清单和 SHA-256 始终不变 |
| ST-S09-87 | 现有宿主 hard guard 回归 | 对当前已支持宿主执行允许写与源码/越界/异常拒绝；目标执行结果、reason、退出码和哈希满足原合同 |

### 真实 capability 证据边界

- 国际版 `3.5.91` 与 CN `3.3.93` 的基础 deny 已由真实客户端证明失败：内置写工具执行、Hook stdin 证据缺失、拒绝理由缺失、目标 SHA-256 改变。
- 上述真实失败是提案决策证据，不得在自动化 UT/ST 中伪造 PASS；未来只有独立提案完成双客户端完整矩阵后才能新增 TRAE 正向 guard 用例。
- Rules、prompt、MCP 拒绝、人工确认、Hooks UI、配置存在或 wrapper 直调都不能满足“工具不执行 + 非空理由 + 目标哈希不变”。

### 自动化与 reporter

- UT/ST 必须枚举真实 Registry、normalizer 注册表、生命周期状态输入和 ManagedAsset 计划，并对外部 TRAE fixture 留存前后哈希。
- 每个用例通过 OpenLogos reporter 写入 `test_id`、`scenario_id="S09"`、`status`、`duration_ms`、`evidence`；失败不得写 pass。

## S09 merge 准入判定与 change-lint 同源测试

### 单元测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作 | 预期结果 |
|---|---|---|---|---|---|
| UT-S09-283 | merge 准入与 change-lint 结论逐字同源 | Step 3→5 | 两组夹具：① change-lint PASS 的合规提案；② 含任一违规的提案 | 对同一提案目录分别取 `runChangeLint` 的 violations 与 merge 的准入结论 | ① lint 无违规 → merge 放行；② lint 有违规 → merge 拒绝。二者结论在两组夹具上均一致；**不存在 lint 红而 merge 绿的组合** |
| UT-S09-284 | 无 baseline_closure 信号的提案同样经预检 | Step 3 | 提案不含 `baseline_closure` 声明，`[delta]` 任务也不用 `[MODIFY]`/`[CREATE]` 标记，且 `deltas/` 下存在一个缺段标记的 `.md` delta | 发起 merge | 判 `delta_missing_section_marker` 并拒绝；此前该形态的提案整道预检不做、直接放行。诊断中点名该 delta 的具体路径；不写 `SPEC_MERGED`、不生成 `MERGE_PROMPT.md` |
| UT-S09-285 | 拒绝时逐条输出可归因诊断 | Step 5b | 提案含 ≥2 条不同类型的违规 | 捕获 merge 的 stderr | 每条违规单独成行，各含 `code`、文件路径、具体字段与 `fix_hint`；不得只出现「L1-L9 未全过」这类聚合结论；诊断中出现导致失败的实体本身 |
| UT-S09-286 | test-change-set 捕获此前不可见的 ID | test-change-set 写入 | test delta 中含 `UT-JSON-09` 形态的表格首列 ID | 求本次变更 ID 集合 | 该 ID 被捕获。同时断言集合只增不减——原有严格形态 ID 全部仍在 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|---|---|---|---|---|---|
| ST-S09-110 | 真实 CLI 下 merge 与 change-lint 可预测一致 | Step 1→6 | 真实 CLI；launched 夹具项目；一份含任一 change-lint 违规（如 delta 缺段标记）的提案 | ① 跑 `change-lint` 记录退出码与违规集；② 跑 `merge` 记录退出码与输出；③ 修正该违规后重复①② | ①② 两者结论逐条一致——lint 判违规则 merge 必拒、且拒绝理由是同一批 code；③ 修正后两者同时放行。用户可仅凭 `change-lint` 预知 merge 是否会被拒 |

### 追溯与覆盖

- AC-MERGEGATE-01 准入同源与无条件预检：UT-S09-283、UT-S09-284。
- AC-MERGEGATE-02 阻断逐条可归因：UT-S09-285。
- AC-MERGEGATE-05 可预测性：ST-S09-110。
- AC-MERGEGATE-09 捕获集扩大：UT-S09-286。
- 场景：S09 merge 准入判定与 change-lint 同源；功能规格：§2.51.2、§2.51.5；架构：§四十一.6.1；安装态：SMOKE-core-173。

## Cursor sessionStart 与部分强度门禁测试用例

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S09-293 | sessionStart 上下文生成 | 输出含 module、active change、proposal_step、可写范围、下一确认点；仅来源于磁盘事实 |
| UT-S09-294 | sessionStart 静默降级 | CLI 不可用或项目未初始化时输出空对象，不报错、不注入伪状态 |
| UT-S09-295 | beforeShellExecution allow | 提案范围内 shell 写入返回 permission allow；安全白名单（含 `git push`）语义与既有 guard 一致 |
| UT-S09-296 | beforeShellExecution deny | 越界 shell 写入 deny，输出含事实四要素（change/step/范围/目标）+ 恢复动作，非空原因 |
| UT-S09-297 | afterFileEdit 越界报告 | 报告含编辑路径、允许范围与固定「未被阻断（Cursor 文件编辑仅经 afterFileEdit 事后报告，IDE 与 CLI 均无事前阻断）」声明；报告文本不得出现「preToolUse 硬拦」或暗示 IDE 侧可事前阻断的表述（guard-versioned-content-scope C11）；范围内编辑静默 |
| UT-S09-298 | 每次调用重读状态 | proposal_step 变化后下一次 hook 判定立即反映，无缓存 |
| UT-S09-299 | stdin 解析失败 fail-closed | shell 路径 deny；编辑路径产出「无法安全判断」报告 |
| UT-S09-300 | guard 缺失 fail-closed | 提案目录存在但 guard 缺失时 shell deny，提示先运行 openlogos change |
| UT-S09-301 | 决策服务异常 fail-closed | 抛异常时同 stdin 失败路径，退出码不伪装成功 |
| UT-S09-302 | cursor 协议字段转换 | 事件名（sessionStart / beforeShellExecution / afterShellExecution / afterFileEdit）/permission 字段/退出码符合 .cursor/hooks.json 契约；各接线共用同一共享决策服务实例逻辑 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S09-112 | 新 session 注入 → 越界 shell deny | 端到端：sessionStart 注入后越界 shell 写入被阻断且原因完整 |
| ST-S09-113 | 越界编辑事后检测 | 原生编辑越界后收到检测报告；文件确已修改（未阻断）且报告如实声明 |
| ST-S09-114 | proposal_step 收敛链路 | delta-writing → merge 后各步的允许范围随磁盘状态收敛，三接线判定一致 |
| ST-S09-115 | 异常态全链 fail-closed | guard 损坏/不可读时 shell 全拒、编辑全报告，无静默放行 |

### 自动化与证据要求

- Hook 合同测试以 stdin/stdout JSON 直接驱动接线脚本，保存输入输出与退出码证据。
- 每个用例必须通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。

## guard-check 工作目录收敛与 fail-closed 测试用例

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S09-313 | fail-closed 边界 | CLAUDE_PROJECT_DIR 指向不可进入目录 → exit 2 + 可读 reason；变量缺失且 cwd 为项目子目录 → exit 2 + 诊断（不再静默 exit 0）；变量缺失且 cwd 为项目根 → 按 cwd 判定（0.14.20 兼容不回归）；变量指向的根确无 logos.config.json → exit 0 放行（真非 OpenLogos 项目分支保持） |
| UT-S09-314 | 子目录 cwd 判定一致性 | 子目录 cwd + 变量在场：launched 无提案的 Edit/Write/Bash 阻断（exit 2 + 既有 reason 结构）、有提案范围内放行、`git push` 等 BASH_SAFE_PATTERNS 白名单放行、Edit 绝对 file_path realpath 归一化——逐项与项目根 cwd 结果一致 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S09-120 | 子目录 cwd 端到端拦截与放行 | 以 stdin JSON + env 模拟 Claude Code hook 调用（cwd=项目子目录）：无提案 Edit 源码 → exit 2 且 stdout reason 含变更管理指引；创建提案（guard 文件在场）后同一调用 → exit 0 放行 |

### 自动化与证据要求

- guard-check 为 bash 脚本：用例以 spawnSync 直接驱动脚本（stdin JSON、cwd、env 三输入矩阵），不 mock 文件系统。
- 每个用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。

## guard-check 管辖边界与阻断输出双通道测试用例

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S09-315 | 项目外路径放行（管辖边界） | launched 无提案 + 变量在场：Edit/Write `file_path` 为项目根之外目标（`~/.claude/projects/x/memory/a.md` 形态、另一临时目录绝对路径、`../other-repo/src/x.ts` 相对穿越）→ 一律 exit 0 放行；Bash 命令重定向项目外目标 → 放行；同批断言项目内非白名单源码仍 exit 2（边界收窄不外溢）；python3/node 归一化分支与 bash 兜底分支（PATH 中屏蔽 python3/node）行为一致 |
| UT-S09-316 | 阻断 reason 双通道输出 | launched 无提案 Edit 项目内源码 → exit 2；stdout 为 `{"reason":…}` 合法 JSON 且字面结构与旧版一致；**stderr 非空**且含「变更管理拦截」与 `openlogos change` 指引；Step 0 两处 fail-closed（变量指向不可进入目录 / 变量缺失且 cwd 非项目根）→ exit 2 且 stdout JSON 与 stderr 诊断同时在场；全部放行路径（exit 0）stderr 不新增噪音输出 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S09-121 | 项目外放行与项目内双通道拦截端到端 | 以 stdin JSON + env + cwd 模拟 Claude Code hook 调用真实 guard-check 脚本：① launched 无提案写项目外目标（用户级 `~/.claude` 形态路径于临时 HOME 下构造）→ exit 0、目标可由后续写入落盘；② 同一项目写项目内源码 → exit 2、stderr 含变更管理指引、stdout JSON 可解析且 reason 与 stderr 文本语义一致；③ 创建提案（guard 文件在场）后重放② → exit 0 放行 |

### 自动化与证据要求

- guard-check 为 bash 脚本：用例以 spawnSync 直接驱动脚本（stdin JSON、cwd、env 三输入矩阵），同时捕获并断言 stdout 与 stderr 两通道，不 mock 文件系统。
- 每个用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。

## guard-check Bash 写命令路径级管辖判定测试用例

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S09-317 | Bash 写命令全外路径放行（回归锚：误拦必红→放行必绿） | launched 无提案 + 变量在场：`rm -rf <项目外绝对路径>`（session scratchpad 形态）、`cp <项目外→项目外>`、`mv <项目外→项目外>`、`mkdir <项目外>`、`touch <项目外>` → 一律 exit 0 放行；选项 flag（`-rf`、`-p`、`--`）被跳过不当作路径；既有 `>`/`>>` 重定向项目外目标放行不回归；**该组用例在修复前的 guard-check 上必须失败（无条件拦截 exit 2），修复后必须通过**——作为缺陷回归锚 |
| UT-S09-318 | 任一路径在内拦截 + 解析不出保守臂 + 三运行时一致（安全面零放宽） | ① `rm <项目内源码>`、混合形态 `cp <项目外> <项目内非白名单>`、`mv <项目内> <项目外>` → exit 2 且 stderr 含变更管理指引、stdout `{"reason":…}` JSON 结构不变；② 白名单目标（如 `touch logos/changes/x/a.md`）放行；③ 解析不出形态（`rm $VAR`、`rm $(cmd)`、`rm a.txt && rm b.txt`、反引号、管道复合）→ exit 2 维持现行拦截，不放宽；④ `BASH_SAFE_PATTERNS`（含 `git push`）先判放行优先级不变；⑤ 同批断言在 python3 归一化、node 归一化与 bash 兜底（PATH 屏蔽 python3/node）三运行时下结论一致 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S09-122 | Bash 写命令项目外放行与项目内拦截端到端 | 以 stdin JSON + env + cwd 模拟 Claude Code hook 调用真实 guard-check 脚本：① launched 无提案对项目外目标（临时 HOME 下 `~/.claude` 形态路径与临时 scratchpad 目录）执行 `rm -rf`/`cp` → exit 0、后续写入可落盘；② 同一项目 `rm <项目内源码>` → exit 2、stderr 含变更管理指引、stdout JSON 可解析且 reason 与 stderr 文本语义一致；③ 解析不出形态（含 `$VAR` 与 `&&` 复合）→ exit 2；④ 创建提案（guard 文件在场）后重放② → exit 0 放行 |

### 自动化与证据要求

- guard-check 为 bash 脚本：用例以 spawnSync 直接驱动脚本（stdin JSON、cwd、env 三输入矩阵），同时捕获并断言 stdout 与 stderr 两通道，不 mock 文件系统。
- 每个用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。
- `UT-S09-318` 单例在 verify 沙箱内实测 5.2–5.7s（三运行时矩阵 × 五类形态串行驱动 `spawnSync`），逼近 10s 全局上限，故按仓库既有先例（`ST-S19-22`、`ST-S37-01`～`03`）为其单独设 `{ timeout: 120_000 }`。该放宽只作用于 harness 资源上限，**不放宽任何断言**：五类形态的 exit code、双通道输出与三运行时一致性判据逐条不变。

## S09 archive 链条 fail-closed 校验测试

> 覆盖 `openlogos archive` 的完成链条校验：`VERIFY_PASS` 必备；需部署提案还须 `DEPLOY_DONE`；需 smoke 提案还须 `SMOKE_PASS`。拒绝时零副作用（不移动目录、不删 guard、不建握手），无需部署提案零回归。
>
> 背景：20260907 事故中 `cli/src/commands/archive.ts` 不检查上述任何一个 marker，带 `DEPLOY_DONE` 缺口的提案被成功归档并固化进 audit-only 归档记录。测试实现必须写入 OpenLogos reporter。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-319 | 缺 `VERIFY_PASS` 时拒绝归档且零副作用 | EX-9.13 | 活跃提案 `VERIFY_PASS` 缺失（或 `VERIFY_FAIL` 在场） | 执行 `openlogos archive <slug>` | 非零退出；stderr 含稳定错误码 `ARCHIVE_VERIFY_NOT_PASSED` 与补救命令 `openlogos verify`；提案目录**未移动**至 `logos/changes/archive/`、`logos/.openlogos-guard` **未删除**、未建立 Windows 握手请求目录 |
| UT-S09-320 | 需部署提案缺 `DEPLOY_DONE` 时拒绝归档 | EX-9.14 | `VERIFY_PASS` 在场、`deployment_required=true`、`DEPLOY_DONE` 缺失；**且 `SMOKE_PASS` 在场**（20260907 孤儿状态） | 执行 `openlogos archive <slug>` | 非零退出；`ARCHIVE_DEPLOY_NOT_DONE`；message 含 `openlogos deploy-done`；**smoke 结论不得反推部署完成**——`SMOKE_PASS` 在场也照常拒绝；零副作用同 UT-S09-319 |
| UT-S09-321 | 需 smoke 提案缺 `SMOKE_PASS` 时拒绝归档 | EX-9.15 | `VERIFY_PASS` + `DEPLOY_DONE` 在场、`smoke_required=true`、`SMOKE_PASS` 缺失（或 `SMOKE_FAIL` 在场） | 执行 `openlogos archive <slug>` | 非零退出；`ARCHIVE_SMOKE_NOT_PASSED`；message 含 `openlogos smoke`；零副作用同 UT-S09-319 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-123 | 链条逐级补齐后归档放行 | Step 13→15 | 真实 CLI；提案需部署需 smoke，起点为「仅 `VERIFY_PASS` 缺失」 | ① `archive` → ② 置 `VERIFY_PASS` 后 `archive` → ③ `openlogos deploy-done` 后 `archive` → ④ smoke 通过写 `SMOKE_PASS` 后 `archive` | ①`ARCHIVE_VERIFY_NOT_PASSED`；②`ARCHIVE_DEPLOY_NOT_DONE`；③`ARCHIVE_SMOKE_NOT_PASSED`；④归档成功——目录移入 `logos/changes/archive/`、guard 释放、输出与修复前一致；①②③每步均零副作用 |
| ST-S09-124 | 无需部署提案零回归 | Step 13→15 | 提案 `deployment_required=false`（文档-only），`VERIFY_PASS` 在场、无 `DEPLOY_DONE`/`SMOKE_PASS` | 执行 `openlogos archive <slug>` | 归档**成功**——链条只到 ①；`deployment_decision_conflict=true` 的提案照旧不得作为主动作（既有语义不变）；Windows 握手协议在校验通过后才进入，顺序为「链条校验 → 握手 → rename」 |

### 追溯与覆盖

- AC-ARCHIVE-FC-01 `VERIFY_PASS` 必备：UT-S09-319、ST-S09-123 步骤①。
- AC-ARCHIVE-FC-02 需部署提案 `DEPLOY_DONE` 必备（smoke 结论不得反推）：UT-S09-320、ST-S09-123 步骤②。
- AC-ARCHIVE-FC-03 需 smoke 提案 `SMOKE_PASS` 必备：UT-S09-321、ST-S09-123 步骤③。
- AC-ARCHIVE-FC-04 拒绝零副作用（不移动、不删 guard、不建握手）：UT-S09-319～321 与 ST-S09-123。
- AC-ARCHIVE-FC-05 无需部署提案零回归：ST-S09-124。
- 场景：S09「archive 链条 fail-closed 校验」；功能规格：§2.67.2；根规格：`spec/change-management.md` archive 前置链条语义。

### 自动化与证据要求

- 用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。
- 零副作用断言必须以**磁盘事实**取证（提案目录仍在 `logos/changes/<slug>/`、`logos/.openlogos-guard` 仍在盘、握手协议目录无新增），不得只断言退出码。
- 全部断言在一次性临时项目中构造，不得触碰本仓或用户其它项目的活跃提案与 guard。

## S09 merge 直接合并与 lint-specs 测试

> 覆盖 `openlogos merge` 一次调用完成合并、失败零副作用与整批回滚、`SPEC_MERGED` 结构化字段零回归，以及 `openlogos lint-specs` 独立结构检查且不参与任何门。测试实现必须写入 OpenLogos reporter。

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S09-340 | 一次调用完成合并且 SPEC_MERGED 结构化字段零回归 | 构造 3 个 delta 目标（含 ADDED / MODIFIED / REMOVED 三种块）→ 一次 `merge` 调用后：三个 canonical target 均为最终态、章节锚正确定位、标题层级 rebase 正确；`SPEC_MERGED` 在场且含 `type: merge_complete`、`completed_at`、**`test_change_set`（schema 与字段口径与事务时代逐字段一致）**；提案目录**无** `MERGE_TRANSACTION.json` / `MERGE_RECEIPT.json` / `merge-staging/` / `merge-content/` 任一残留 |
| UT-S09-341 | 失败零副作用与整批回滚 | 分别构造：delta 缺段标记、章节锚解析到 0 处、章节锚解析到多处、P≠T≠D、`SPEC_MERGED` 已在场 → 各自非零退出并报对应稳定错误码（`MERGE_DELTA_INVALID` / `MERGE_TARGET_MISMATCH` / `MERGE_ALREADY_COMPLETE`）；每种情形下**全部** canonical target 的字节与 mtime 均不变、`SPEC_MERGED` 不被创建；错误 message 含 `git checkout logos/resources/` 回滚提示 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S09-140 | 合并 → 回滚重来 → lint-specs 不参与门的端到端 | 真实 CLI：① `openlogos merge <slug>` 一次调用合并多目标成功，`SPEC_MERGED` 在场 → ② 模拟「发现 delta 有误」：`git checkout logos/resources/` 回滚 + 删除 `SPEC_MERGED`，修正 delta 后重跑 `merge` 成功（**无需 reopen / abort 通道**）→ ③ 在测试规格中植入重复 ID，`openlogos lint-specs` 非零退出并点名该 ID 与位置 → ④ **同一状态下 `openlogos merge` 与 `openlogos verify` 均不因 lint-specs 的结论而阻断**（证明它不参与任何门）|

### 追溯与覆盖

- AC-MERGE-DIRECT-01 一次调用完成合并：UT-S09-340、ST-S09-140 步骤①。
- AC-MERGE-DIRECT-02 SPEC_MERGED 结构化字段零回归：UT-S09-340。
- AC-MERGE-DIRECT-03 失败零副作用与整批回滚：UT-S09-341。
- AC-MERGE-DIRECT-04 回滚后重来无需 reopen 通道：ST-S09-140 步骤②。
- AC-LINT-SPECS-01 独立结构检查可用：ST-S09-140 步骤③。
- AC-LINT-SPECS-02 不参与任何门：ST-S09-140 步骤④。
- 场景：`core-S09-change-lifecycle.md`「S09 merge 直接合并时序」；功能规格：§2.69、§2.70；JSON 契约：`spec/cli-json-output.md`。

### 自动化与证据要求

- 用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。

## S09 章节锚序数消歧测试

> 覆盖 delta 章节锚的可选序数后缀：重复标题下按文档序精确定位，无后缀时行为逐字节不变。测试实现必须写入 OpenLogos reporter。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-342 | 序数在重复标题下精确定位 | 目标主文档含两处**字节完全相同**的 `## 契约` 标题，各自正文不同 | 分别以 `契约 [1]` 与 `契约 [2]` 为锚求解析 | 各命中对应文档序的那一处；合成结果只改动被点名的那一节，另一节字节不变 |
| UT-S09-343 | 无后缀语义零漂移与越界 fail-closed | 参数化：① 同名候选恰 1 处、无后缀；② 同名候选 2 处、无后缀；③ 同名候选 2 处、后缀 `[3]`；④ 候选 1 处、后缀 `[1]`；⑤ 路径锚 + 后缀 | 逐例求解析 | ① 命中且与本变更前逐字节一致；② `ambiguous` 并点名两处行号（与变更前一致）；③ `not_found` 并说明实际候选数为 2；④ 命中；⑤ 先按路径锚过滤候选再按序数选取 |

### 场景测试

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 |
|---|---|---|---|---|
| ST-S09-141 | 真实 CLI 下用序数锚删除重复标题壳 | 真实 CLI；主文档含一处空的 `## X` 壳与其后内容完整的 `## X` | ① 以 `X [1]` 为锚发 REMOVED delta；② 跑 `merge` | 合并成功；第 1 处壳被删除、第 2 处内容完整保留且字节不变；证明此前不可寻址的章节现已可精确操作 |

### 追溯与覆盖

- AC-ANCHOR-01 序数精确定位：UT-S09-342、ST-S09-141。
- AC-ANCHOR-02 无后缀零漂移与越界 fail-closed：UT-S09-343。
- 功能规格：§2.72。

## S09 三处形态订正测试

> 覆盖决策澄清由判定改为文档、UI provenance 由阻断门改为警告、seed 恢复门由硬阻塞改为隔离并继续。测试实现必须写入 OpenLogos reporter。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-344 | 决策澄清不再参与任何判定 | 构造四类提案：① 无「## 决策澄清」小节；② 小节存在但 YAML 语法非法；③ `decisions[].id` 不匹配 `C\d+`；④ 完整合法 | 求 `evaluatePlanPackage` 与 `runChangeLint` | 四者均无 `proposal_clarification_invalid` / `clarification_contract_invalid`；`plan_state` 不含 `clarification` 字段；提案模板仍生成该小节 |
| UT-S09-345 | UI provenance 失配降为告警 | `PLAN_APPROVED` 含 `ui_prototype_rendered:true` 与 hashes，原型文件在批准后被改动（hash 漂移） | 发起 `merge` | **零退出**并写 `SPEC_MERGED`；输出含 provenance 告警；`check-ui-hash-match` 单独运行时**仍如实报失配并非零退出**（诊断能力不减） |
| UT-S09-346 | 损坏 seed journal 被隔离而非阻塞 | adopted 项目，`<run>/commit-journal.json` 内容损坏（非法 JSON / schema 非法 / 必填字段缺失 三种参数化） | 依次运行 `status` / `next` / `change-lint` | 三者均**零退出**并给出告警；损坏 journal 被重命名为 `<run>.commit-journal.corrupt-<时间戳>.json` 且**内容逐字节保留**；原路径不再存在；可恢复路径与读锁竞争语义逐字不变 |

### 场景测试

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 |
|---|---|---|---|---|
| ST-S09-142 | 真实 CLI 下无决策澄清小节的提案全链通过 | 真实 CLI；`proposal.md` **完全不含**「## 决策澄清」小节 | ① `change-lint`；② `merge` | ① PASS 且输出无 clarification 相关诊断；② merge 成功写 `SPEC_MERGED` |
| ST-S09-143 | GUI overlay 仅剩原型节点 | 真实 CLI；GUI 项目 `ui_impact:true` 的 launched 提案 | 读 `spec/flow/overlays/gui-ui-first.yaml` 与注入后的项目实例 flow | overlay 恰一个 `op:add`（`write-ui-prototype`）；**不含** `verify-ui-provenance`；`check-ui-prototype` 与 `check-ui-hash-match` 两命令照常可用 |

### 追溯与覆盖

- AC-DEGATE-01 决策澄清不参与判定：UT-S09-344、ST-S09-142。
- AC-DEGATE-02 UI provenance 降警告且诊断不减：UT-S09-345、ST-S09-143。
- AC-DEGATE-03 seed 门隔离并继续：UT-S09-346。
- 功能规格：§2.74。

## S09 delta RENAMED op 测试

> 覆盖第五个 delta op `RENAMED`（`spec/change-management.md`「Delta `RENAMED` op：章节标题更名」、架构 §五十、需求 AC-RENAMED-01～07）。它是唯一能改写标题行、也是唯一能作用于文档级 H1 的 op。测试实现必须写入 OpenLogos reporter。

### 单元测试

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-347 | `RENAMED` 解析与应用（含 H1、含层级/正文/位置不变量） | 构造含多级标题与表格条目的目标文档 | 参数化：① 对 H2 小节更名；② 对**文档级 H1** 更名；③ 以标题路径锚（`父 > 子`）更名；④ 以序数锚（`<标题> [2]`）在重复标题中精确更名；⑤ 同一 delta 内 `RENAMED` 后再以**新标题**为锚 `MODIFIED` 该节正文 | ①～④ 标题文本被替换、**`#` 数量不变**（H1 仍 H1）、章节正文与子章节**逐字节不变**、章节在文档中的偏移不变（非「删后追加到文末」）；⑤ 两块按序生效，最终标题为新名、正文为 MODIFIED 后内容 |
| UT-S09-348 | `RENAMED` 的 fail-closed 反例（拒绝时零改写） | 同上 | 参数化：① 锚命中 0 个；② 锚命中多个（未用序数锚消歧）；③ 块正文为空；④ 块正文多行；⑤ 块正文以 `#` 开头 | 五例**均拒绝**并给出可定位诊断（锚类走 `delta_section_anchor_unresolvable` 既有码）；目标文档**字节不变**；`change-lint` 与 `merge` 两侧结论一致（同判据同结论） |

### 场景测试

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 |
|---|---|---|---|---|
| ST-S09-144 | 含 `RENAMED` 的提案端到端 merge | 真实 CLI，临时项目；提案含一个 `RENAMED` 块（目标文档 H1 更名）与一个常规 `MODIFIED` 块 | ① `openlogos change-lint`；② `openlogos merge <slug>`；③ 读回被更名文档与 `SPEC_MERGED` | ① lint 接纳含 `RENAMED` 的 delta（**不判缺段标记**、不产生守恒违规——`RENAMED` 不增删条目）；② merge 一次调用成功并写 `SPEC_MERGED`；③ 目标文档 H1 为新名且层级仍为 H1，正文与其余各节逐字节不变；另一目标的 `MODIFIED` 照常生效 |

### 追溯与覆盖

- AC-RENAMED-01/02/03 语法、层级不变、正文与位置不变：UT-S09-347 ①②。
- AC-RENAMED-04 锚定语义与既有 op 同源（路径锚 / 序数锚）：UT-S09-347 ③④、UT-S09-348 ①②。
- AC-RENAMED-05 块正文形态非法即拒绝且零改写：UT-S09-348 ③④⑤。
- AC-RENAMED-06 lint 接纳 + merge 正确应用 + 两侧同源：ST-S09-144 ①②。
- AC-RENAMED-07 不产生条目守恒判定：ST-S09-144 ①。
- 规范：`spec/change-management.md`「Delta `RENAMED` op」；架构：§五十；需求：「Delta RENAMED op（文档标题更名）需求」。

### 自动化与证据要求

- 用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。
- 「正文逐字节不变」必须直接比对**磁盘字节**（含子章节），不得只断言标题行——`RENAMED` 的全部风险恰在于顺手改到正文。

## S09 ADDED 标题保真测试

> 覆盖「规范化形式不得充当产出内容」在合并引擎上的兑现（架构 §五十一、功能规格 §2.80、`spec/change-management.md`「Delta op 的标题保真规则」）。该缺陷已静默发生两次，故守卫必须落在**复验**上——既有复验与产出共用同一条剥离管道，对标题损坏天然盲。测试实现必须写入 OpenLogos reporter。

### 单元测试

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-349 | 含行内代码的 `ADDED` 标题原样落盘 | 构造含多级标题的目标文档 | 参数化：① 顶层 `ADDED`，锚为 ``Delta `RENAMED` op：章节标题更名``；② 锚含多段行内代码（``3.17 `a_field` 与 `b_field` 投影``）；③ 标题路径锚 ``父 > 子 `x` ``（子章节带行内代码）；④ 对照组：锚不含行内代码 | ①～③ 落盘标题**逐字等于**锚原文（反引号与字段名全部保留），层级按既有规则（顶层 level 2 / 路径锚为父级+1）；④ 落盘结果与本变更前**逐字节一致**（零回归）。**修复前 ①～③ 的标题会被吞掉行内代码段**（实证：`Delta  op：…`、`3.17  对账投影字段…`） |
| UT-S09-350 | 复验对「写下的 != 落盘的」必须报错（反向锚） | 同上 | 构造一份「标题被剥离后落盘」的 final 文本（模拟修复前行为），交 `verifyAgentMaterialOutcome` 复验 | **判失败**并点名该 `ADDED` 锚；诊断须区分「章节不存在」与「章节标题不符」。同时断言：复验比较**不经** `stripInlineCode`——用剥离后的两侧比较会恒相等，那正是两次损坏静默通过的机制（架构 §51.2） |

### 边界与零回归

| 情形 | 期望 |
|---|---|
| 锚不含行内代码 | `rawAnchor === anchor`，产出与定位结果逐字节不变 |
| 锚含行内代码，用于**定位**（`MODIFIED` / `REMOVED` / `RENAMED` 的锚） | 匹配语义不变——`` `X` `` 与 `X` 继续等价命中 |
| 序数锚 `<标题> [n]` 含行内代码 | 序数解析在剥离侧进行不变；产出标题仍取原文（不含 `[n]` 后缀） |

### 追溯与覆盖

- AC-TITLE-FIDELITY-01 `ADDED` 落盘标题逐字等于锚原文：UT-S09-349 ①②③。
- AC-TITLE-FIDELITY-02 不含行内代码时零回归：UT-S09-349 ④。
- AC-TITLE-FIDELITY-03 复验拦截标题损坏且不共用剥离管道：UT-S09-350。
- 架构：§五十一；功能规格：§2.80；规范：`spec/change-management.md`「Delta op 的标题保真规则」；安装态 smoke：SMOKE-core-207。

### 自动化与证据要求

- 用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。
- UT-S09-349 的断言必须比对**落盘文本的标题行原始字节**，不得先做任何规范化——检查者与被检查者共用规范化管道时，检查恒真（本缺陷的成因）。

## S09 canonical scaffold 与 plan 三态测试用例

> 所有测试实现必须写 OpenLogos reporter；中英文 fixture 均从真实 `openlogos change` scaffold 起步。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|---|
| UT-S09-224 | 中文 proposal canonical 章节齐全 | S09 Step 2→3 | locale=zh | `proposalTemplate` | reason/type/scope/deployment/summary/clarification 各恰一次 |
| UT-S09-225 | 英文 proposal 共享语义 ID | S09 Step 2→3 | locale=en | `proposalTemplate` + registry | 英文 canonical 标题映射同一语义集合 |
| UT-S09-226 | launched tasks 生成空 code 锚点 | S09 Step 3 | 中文/英文 launched | `tasksTemplate` | 有 `[delta]` scaffold 与空 `[code]`；无代码 checkbox |
| UT-S09-227 | plan 三态相互独立 | tasks 合同 | 空 code、真实 code slices、纯规格三 fixture | evaluator | plan_filled/code_required/code_slices_filled 精确组合 |
| UT-S09-228 | summary 改名不能被详细设计替代 | EX-6.1 | 删除 summary，保留核心设计 | evaluator | summary missing，expected 为 locale canonical 标题 |
| UT-S09-229 | plan code checkbox 精确拒绝 | EX-3.1 | `[code]` 含模板或真实 checkbox | evaluator | code-entry-before-spec-complete；空标题正例通过 |
| UT-S09-230 | 历史 marker bypass | 历史兼容 | 四类 marker 参数化 | lifecycle derive | 不回退 writing；只允许非阻塞 warning |
| UT-S09-232 | 历史 before 重复/歧义、after 唯一可收敛 | merge-apply test change set | before 同一 ID 有两条定义且另有列数歧义行；after 保留一条、重编号另一条并修正歧义行 | `buildTestChangeSet` | 不抛 before duplicate/ambiguous；保留 ID unchanged，新 ID 与修复行进入 changed；after 重复/歧义反例仍拒绝 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|---|---|---|---|---|---|
| ST-S09-88 | 中英文 change→fill→lint→next 全链 | Step 1→8 | 两个 launched fixture | change、按 scaffold 填充、双检查 | 两者 lint PASS、next ready-to-delta，code section 仍空 |
| ST-S09-89 | 现场双错误一次返回并可修复 | EX-3.1、EX-6.1 | summary 改名 + code 模板行 | lint→按 issues 修复→重跑 | 首轮精确两类 issue；修复后四方一致，无额外人工决定 |
| ST-S09-90 | 历史重复基线可经真实 merge-apply 原子收敛 | merge apply bootstrap | 正式测试 target 的 before 含重复 ID，manifest after 唯一 | 生成 test change set 并执行受控 apply | apply 成功、after ID 唯一、marker changed/removed 集合准确；after 重复负例零写回滚 |

### 追溯与覆盖

- S09-AC-Plan-01 canonical scaffold：UT-S09-224～UT-S09-226、ST-S09-88。
- S09-AC-Plan-02 tasks 三态：UT-S09-227、UT-S09-229。
- S09-AC-Plan-03 现场错误收敛：UT-S09-228、ST-S09-89。
- S09-AC-Plan-04 历史不回退：UT-S09-230。
- S09-AC-Plan-05 merge 自举收敛：UT-S09-232、ST-S09-90。

## S09 merge 内部错误稳定失败语义测试

> 覆盖 `runDirectMerge` 失败出口由「默认放行未登记错误类」改为「默认兜底」：任何逃出 `mergeDirect` 的内部错误（含 `test-change-set` 族与未来新增错误类）均以稳定四要素形态收束，绝不裸抛 Node 未捕获异常堆栈；**且状态声明按已确认阶段分三档（A 未提交 / B 已回滚 / C 已提交或不可确认），绝不无条件断言零残留**（功能规格 §2.84.3～§2.84.4、§2.69.1；场景 S09「merge 内部错误的稳定失败语义」EX-9.23、EX-9.24；来源变更 fix-merge-preflight-parity-and-bare-throw）。夹具用一次性隔离项目构造，真实 CLI 臂以子进程运行并捕获 stdout / stderr / 退出码。测试实现必须写入 OpenLogos reporter。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-351 | 默认兜底：任何内部错误类均映射稳定形态 + **状态声明取档 A**（旧实现必红） | 桩化 `mergeDirect` 在**落盘原语调用之前**分别抛出：① `MergeDirectError`；② `TestChangeSetBuildError('test-change-set-ambiguous-table', …)`；③ 合成的**未登记**内部错误类（无 `code` 字段） | 对三形态分别调 `runDirectMerge` 并捕获 stderr 与退出行为 | 三者均产出四要素稳定形态：稳定前缀 `Error: merge 失败（<code>）：<message>`、**档 A** 状态声明「保持合并前字节，未写 SPEC_MERGED」、`git checkout logos/resources/` 回滚点、非零退出；③ 使用稳定兜底码并附原始 message 与错误类名。**修复前 ②③ 一律 `throw e` 逃到进程顶层裸抛——本用例即该通道的回归锁**。档位须由控制流位置派生，断言实现未从 message 文本反推 |
| UT-S09-352 | 诊断不降级：`code` 原样入错误码位，结构化归因不被吞 | 桩化抛出 `TestChangeSetBuildError`，`code='test-change-set-ambiguous-table'`、`targetPaths` 含两个目标、message 含后态行号 | 调 `runDirectMerge`，解析 stderr 文本 | 错误码位恰为 `test-change-set-ambiguous-table`（不得被统一替换为通用码）；原始 message 完整出现；`targetPaths` 逐项出现且按既有 ASCII 序稳定；行号标注为「合并后态行号」口径（消除「照磁盘文件找不到该行」的误导） |
| UT-S09-353 | 可归因优先级 + 归属不可得时不伪造 | ① 后态失败行可反查到唯一 delta 来源（delta 文件 + delta 内行号已知）；② 同一形态但归属无法确定（行不可回溯到单一 delta） | 对两形态分别调 `runDirectMerge` | ① 以「delta 文件 + delta 内行号」为主诊断、后态行号并列作佐证，两者同时在场且 delta 内行号与夹具已知值精确相等；② **不得**输出任何 delta 侧行号，降级为「仅后态行号 + 已标注口径」并显式说明未能归因——断言输出中不出现编造的 delta 路径或行号 |
| UT-S09-354 | 状态档 B / C 分档正确，提交后失败不谎报零残留（delta-r1 F2 必红臂） | 三形态：① 落盘原语返回 `{ok:false, rolled_back:true}`；② 返回 `{ok:false, rolled_back:false}`；③ **提交后清理失败**——注入使 `phase='committed'` 落盘完成后 `removePrivateArtifacts` 持续失败（其 catch 内恢复函数在无 journal 分支二次抛出），错误从原语内部逃出 | 对三形态分别调 `runDirectMerge`，同时取磁盘事实（目标字节、`SPEC_MERGED` 是否在场） | ① 档 B：声明字节同合并前并注明已整批回滚；②③ 档 C：stderr **不含**「保持合并前字节」与「未写 SPEC_MERGED」任一措辞，含「可能已提交 / 状态需核对」语义与 `git status` / `git diff logos/resources/` 指引，原始诊断原文保留，退出码非零；③ 另断言**状态声明与磁盘事实一致**——此刻目标确为新字节、`SPEC_MERGED` 确在场。**修复前（无条件档 A 文案）③ 会输出与磁盘相反的断言，本用例即该谎报的回归锁**；另设反证臂：把档位判据改为从 message 文本反推时断言必红 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S09-145 | 真实 `openlogos merge` 在 test-change-set 族失败下的稳定失败语义、零残留与分档准确性 | 真实 CLI 子进程，一次性隔离项目复刻 20260914 事故现场：某 `deltas/test/**` delta 的 ID 表数据行列数不一致，**绕过前移预检**直接调 `openlogos merge <slug>`。① 退出码非零；② stderr 含稳定前缀与错误码 `test-change-set-ambiguous-table`、**档 A** 状态声明与 `git checkout logos/resources/` 回滚点（该失败发生在落盘原语调用前）；③ **零残留**：`logos/resources/` 全树逐字节与合并前快照相等，`SPEC_MERGED` 未写入，无任何中间态文件；④ **对照臂（不裸抛）**：断言 stderr **不含**未捕获异常堆栈特征——无 `at <fn> (` 栈帧行、无 `Node.js v` 结尾行、无以错误类名开头的裸 `TestChangeSetBuildError:` 首行；⑤ **成功路径零漂移**：修正该行后重跑 `openlogos merge` 成功，stdout 与 `SPEC_MERGED.test_change_set` 内容同修复前实现逐字节一致；⑥ **档 C 端到端臂**：另取隔离项目，对其提案目录的私有事务目录注入持续删除失败，跑真实 `openlogos merge`——断言退出码非零、无裸堆栈、stderr **不含**「保持合并前字节 / 未写 SPEC_MERGED」，且此刻磁盘上主文档确为新字节、`SPEC_MERGED` 确在场（状态声明与事实一致）；注入恢复后清理临时目录 |

### 追溯与覆盖

- 主修·默认兜底映射 + 档 A（旧实现必红）：UT-S09-351、ST-S09-145 步骤①②④。
- 主修·**状态分档准确性，提交后失败不谎报零残留**（delta-r1 F2 必红臂）：UT-S09-354、ST-S09-145 步骤⑥。
- 主修·诊断不降级（code / message / targetPaths / 行号口径）：UT-S09-352、ST-S09-145 步骤②。
- 主修·可归因优先级与「不得伪造归属」：UT-S09-353。
- 不变式·档 A 情形下的零残留与原子性事实逐字不变：ST-S09-145 步骤③。
- 不变式·成功路径零漂移：ST-S09-145 步骤⑤。
- 功能规格：§2.84.3（含状态三档）、§2.84.4、§2.69.1、§2.69.2；场景：S09「merge 内部错误的稳定失败语义」（EX-9.23、EX-9.24）；来源变更：fix-merge-preflight-parity-and-bare-throw。

### 自动化与证据要求

- 用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。
- ST-S09-145 必须以**真实子进程**运行 `openlogos merge` 并捕获 stderr 原文，不得以库内函数调用替代——裸抛与否是进程级顶层行为，库内调用观察不到。
- 步骤④ 的「不含堆栈」断言必须对 stderr **全文**做负向匹配（栈帧行 / `Node.js v` 行 / 裸错误类名首行三项），不得只断言「含稳定前缀」——两者可同时成立，只查正向会放过堆栈仍被打印的实现。
- 步骤③ 的零残留断言以合并前后**全树字节快照**比对，不得只检查被 delta 触达的目标文件；该断言只适用于**档 A / B** 情形，不得推广为对全部失败的通用断言。
- UT-S09-354 与 ST-S09-145 步骤⑥ 的注入必须限定在**一次性隔离项目**的私有事务目录，测试结束前恢复注入并清理；断言须同时读取 stderr 文案与磁盘事实两侧，仅比对文案不足以证明分档正确。

## S09 merge 原型落盘安装态路径测试

> 覆盖 `commitVerifiedPrototypes()` 从 `legacyMergeTestMode()` 门内移出到正常 `ui_impact` 合并分支，
> 并覆盖随之真正进入生产流程的两类既有风险：**提交时机**（原型不得先于规格合成提交）与
> **失败分档**（`rolledBack:false` 不得被当作零残留）。断言口径见方法论规范
> `spec/proposal-ui-ux-first.md` §12.3、§12.3.1 约束 A/B、§12.3.2 失败分档表、§12.3.3 写入阶段前置；
> 场景 S09「merge 原型落盘在安装态的可执行位置与可观测摘要」EX-9.25～EX-9.30；来源变更
> fix-merge-prototype-commit-and-phase-module-prefix。
>
> **覆盖有效性前提（硬约束）**：本节用例**一律不得**设置 `OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY=1`。
> 修复前 CLI 自身回归测试恰好只跑 legacy 模式，覆盖的是那条安装态永不执行的死路径，全绿是假象——
> 本节即该假象的回归锁。**且不得仅用 hash 失配模拟全部失败**：必须含 `rolledBack:false` 的注入分支，
> 否则档 P2 形同未规定。夹具用一次性隔离项目构造（含 `ui_impact: true` 提案、`PLAN_APPROVED` 及其
> `hashes`、`deltas/prd/2-product-design/2-page-design/*.html` 与至少一份 markdown 规格 delta）。
> 测试实现必须写入 OpenLogos reporter。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-355 | 安装态正常分支必定求值 `commitVerifiedPrototypes()`（修复前必红） | `ui_impact:true` 隔离项目，`PLAN_APPROVED.hashes` 与 delta 原型字节一致；**不设** `OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY`，`NODE_ENV` 非 `test` | 以安装态环境调用 merge 主流程，并对 `commitVerifiedPrototypes` 加调用探针 | 探针记录到**恰一次**调用；merge 后 `logos/resources/prd/2-product-design/2-page-design/<page>.html` 存在且**逐字节等于** `deltas/prd/2-product-design/2-page-design/<page>.html`。另设对照臂：把调用重新包回 `legacyMergeTestMode()` 时本用例必红（探针零调用、resources 无该文件）——即缺陷 EX-9.25 的回归锁 |
| UT-S09-356 | 档 P0：写入前拒绝 ⇒ 零残留 + 告警 + 合并照常 | 同上隔离项目，但 `PLAN_APPROVED` provenance 不完整 / 全量 hash 校验在写入任何目标字节前失配；仍为安装态环境 | 调用 merge 主流程，事后取磁盘事实与输出文本 | ① `2-page-design/` 逐字节保持 merge 前态、无 staging / backup / journal 残留；② 输出含「原型未落盘」告警、携带 `reason` 与 remediation（`openlogos check-ui-hash-match`）；③ **合并照常**：markdown 规格 delta 已落盘、`SPEC_MERGED` 在场、退出语义同正常合并 |
| UT-S09-357 | 摘要可观测：committed 逐个可见 / 零资产明说 / 失败必有告警（禁止静默） | 三形态：① 两份原型且 provenance 完整；② `ui_impact:true` 但 `2-page-design/` 下无 html；③ 落盘失败（同 UT-S09-356 前置） | 分别运行 merge，解析摘要文本 | ① 摘要与 canonical target **同级**逐个列出两份已 committed 原型的目标相对路径（数量为 2，与磁盘实际落盘文件一一对应）；② 明确说明「本次无原型资产」，不出现失败告警；③ 出现失败告警。三形态均断言**不存在静默态**——落盘成功而摘要无痕、或未落盘而无告警，任一出现即红 |
| UT-S09-358 | 分档准确：P1 已完整回滚 vs P2 回滚不完整，禁止零残留谎报（F4 必红臂） | 两形态注入唯一入口返回值：① `ok:false, rolledBack:true`（reason `commit_failed:*` 或 `post_commit_hash_mismatch`）；② `ok:false, rolledBack:false`（reason `commit_failed_rollback_incomplete` / `post_commit_hash_mismatch_rollback_incomplete`，且恢复材料被保留） | 分别调 merge 主流程，同时取磁盘事实（原型目录字节、staging/backup/journal 是否在场、`SPEC_MERGED` 是否在场）与输出文本 | ① 档 P1：可声明零残留但**必须点名**「提交中途失败后已完整回滚」，规格照常合并、`SPEC_MERGED` 在场；② 档 P2：输出**不含**「零残留 / 保持 merge 前态 / 未发生写入」任一措辞，含「可能已部分落盘、状态需核对」与 journal 指引及 `git status` / `git diff logos/resources/`；**不写 `SPEC_MERGED`**、非零退出、阻断；并断言恢复材料**仍在磁盘上**（未被清理）。**修复前（把所有失败按 partial provenance 一律「零残留 + 合并照常」处理）② 必红** |
| UT-S09-359 | 顺序与材料生命周期：合成失败不得已提交原型；规格提交失败须能回滚原型（F3 必红臂） | 两形态：① provenance 与 hashes 均正确，但某规格 delta 的 MODIFIED 章节锚不可解析 / 物质结果复验不通过；② 原型事务已 `ok:true`，随后注入 `applyBaselineClosureBatch` 落盘失败 | 分别调 merge 主流程，事后取 `2-page-design/` 字节、`SPEC_MERGED` 与输出文本 | ① **原型未被提交**：`2-page-design/` 逐字节等于 merge 前，失败输出为既有档 A 形态且与磁盘事实一致，不写 `SPEC_MERGED`；断言探针记录的调用顺序为「合成与复验完成 → 原型提交」，反序即红；② 依保留的 journal / backup **回滚原型**、规格整批回滚，`logos/resources/` 回到 merge 前一致态，输出如实说明「原型已回滚」，不写 `SPEC_MERGED`；另断言原型事务材料在 `SPEC_MERGED` 写入成功前**未被清理**。**修复前若原型提交排在合成之前，① 会出现「原型已落盘而输出称保持合并前字节」的相反声明，本用例即该谎报的回归锁** |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S09-146 | 真实 `openlogos merge` 子进程在安装态端到端落盘原型、可观测且失败声明与磁盘一致 | 一次性隔离项目 + **真实 CLI 子进程**，环境中**不含任何 `OPENLOGOS_INTERNAL_*`**、`NODE_ENV` 非 `test`（复刻 0.15.7/0.15.9 安装态现场）。① 提案 `ui_impact:true`、两份原型 html + 一份 markdown 规格 delta，跑 `openlogos merge <slug>`：退出码 0；`2-page-design/` 下两份文件逐字节等于对应 delta 字节；markdown 目标按既有语义正确合并；`SPEC_MERGED` 在场。② stdout 摘要逐个列出两份 committed 原型路径。③ **档 P0 臂**：另取隔离项目令 provenance 失配，跑真实 merge——原型目录全树逐字节与 merge 前快照相等、无中间态残留，输出含失败告警，规格 delta 仍落盘、`SPEC_MERGED` 仍写入。④ **档 P2 臂**：注入回滚不完整（使 `abortTransaction` 还原失败）跑真实 merge——退出码非零、无裸堆栈、输出**不含**零残留措辞、`SPEC_MERGED` **不在场**、恢复材料仍在磁盘；断言输出的状态声明与此刻磁盘事实一致。⑤ **合成失败臂**：provenance 正确但规格 delta 章节锚不可解析，跑真实 merge——`2-page-design/` 逐字节等于 merge 前（原型未提交），输出档 A 声明与磁盘一致。⑥ **修复前必红对照**：在未修复的构建上跑步骤①，断言 resources 中原型文件缺失或为旧字节且**无任何告警**（静默丢弃）。⑦ **零回归**：非 `ui_impact` 提案的 merge stdout 与 `SPEC_MERGED` 内容同修复前实现逐字节一致 |

### 追溯与覆盖

- 主修·安装态可执行（§12.3.1 约束 A，修复前必红）：UT-S09-355、ST-S09-146 步骤①⑥。
- 主修·摘要可观测、禁止静默（§12.3.1 约束 B）：UT-S09-357、ST-S09-146 步骤②。
- 主修·失败分档准确、P2 禁止零残留谎报（§12.3.2，delta-r1 F4 必红臂）：UT-S09-358、ST-S09-146 步骤③④。
- 主修·写入阶段前置与材料保留（§12.3.3，delta-r1 F3 必红臂）：UT-S09-359、ST-S09-146 步骤⑤。
- 不变式·唯一入口不变、不重复落盘（INV-P2）：UT-S09-355（恰一次调用）+ ST-S09-146 步骤①（canonical target 集不含 html）。
- 不变式·档 P0 的零残留与「合并照常」（INV-P3 的 P0 分支）：UT-S09-356、ST-S09-146 步骤③。
- 不变式·非 `ui_impact` 路径零回归：ST-S09-146 步骤⑦。
- 方法论规范：`spec/proposal-ui-ux-first.md` §12.3、§12.3.1、§12.3.2、§12.3.3；场景：S09「merge 原型落盘在安装态的可执行位置与可观测摘要」（EX-9.25～EX-9.30）；来源变更：fix-merge-prototype-commit-and-phase-module-prefix。

### 自动化与证据要求

- 全部用例须写入 OpenLogos reporter（`logos/resources/verify/test-results.jsonl`）。
- 「安装态」须由测试夹具**显式断言**：运行前后校验进程环境中 `OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY`
  未设置、`NODE_ENV !== 'test'`；夹具不得为求绿而注入该变量。
- 失败分档**必须由控制流与返回值派生**，断言实现未从输出文本反推档位；另设反证臂：
  把档位判据改为从 message 文本反推时断言必红。
- 字节一致性用 SHA-256 逐文件比对；零残留用 merge 前后全量文件清单差集证明；
  档 P2 的「材料保留」用恢复材料路径的存在性断言证明。

## S09 提案模板「最小实现论证」段测试

> 覆盖 `proposalTemplate` 新增 `## 最小实现论证` 段：zh / en 成对改动、插入位置在「变更类型」之前、**不进 canonical 必填章节**，且缺段 / 未填 / 占位残留三者均不告警（需求「S35/S09: 防过度设计的规模信号」验收条件 7–8；场景 S09-A「提案脚手架章节清单与「最小实现论证」段」；来源变更 anti-overdesign-scale-signals）。夹具用一次性隔离项目构造，不依赖本仓自身的提案内容。测试实现必须写入 OpenLogos reporter。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-360 | zh / en 两套模板成对含该段且位置正确 | 隔离项目，locale 分别为 `zh` 与 `en` | 对两种 locale 分别执行真实 `openlogos change <slug>`，读回产出的 `proposal.md` | 两份产物均含 `## 最小实现论证`（en 为其对应英文标题），且该标题的行号**严格小于** `## 变更类型`（en 同）的行号、**严格大于** `## 变更原因`；段内三个占位提示齐备（先检索既有机制 / 为什么不能更小 / 主动砍掉了什么）。**两套须同批断言**——任一 locale 缺段即红，锁死成对改动约定 |
| UT-S09-361 | 该段占位全留仍通过 L0，且不得放宽既有检查 | 取 UT-S09-360 的 zh / en 产物各一份 | **前提步骤（不可省）**：先把既有 canonical 章节填妥——「变更原因」「变更类型」「变更范围」「变更概述」脱占位、「部署影响」六字段布尔值选定，其余 L0 条件满足；**仅保留**新增段的全部占位文本。再求 `evaluateProposalStructure` 与 `openlogos change-lint` L0 结论 | 两份产物 `evaluateProposalStructure` 返回 `issues: []`、L0 完成合同通过——新增段的占位残留**不产生任何 issue**（它不在 canonical 白名单，且其占位文本不在既有占位枚举内）。**对照臂（前提有效性证明）**：同一产物在**未执行前提步骤**时，zh / en 各返回 5 项 issue（4 条既有 canonical 章节的占位残留 + 1 条部署字段非法），且这 5 项**逐字**等于本能力上线前同夹具的输出——证明该 5 项源自既有 canonical 章节未填、与新增段无关。**严禁**为使本用例通过而修改既有占位枚举、canonical 章节集合或任一既有判据 |

### 追溯与覆盖

- 模板成对改动与插入位置：UT-S09-360。
- 「不受检、不阻断」边界 + 既有检查零放宽：UT-S09-361（含未填前提的对照臂）。
- 需求：`core-01-requirements.md`「S35/S09: 防过度设计的规模信号」验收条件 7–8；场景：S09-A「提案脚手架章节清单与「最小实现论证」段」；来源变更：anti-overdesign-scale-signals。
- 关联：刀一的观测 warning 见 UT-S35-159～UT-S35-172、ST-S35-31。

### 自动化与证据要求

- 用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。
- UT-S09-360 必须以**真实 `openlogos change` 产物**断言，不得直接调用模板函数取字符串——模板到落盘之间的写入路径同属被测范围。
- UT-S09-361 的对照臂是本用例的有效性前提：只断言「填妥后零 issue」而不证明「未填时确有 5 项」，无法排除判据被整体削弱的可能。两臂必须同时在场。

## S09 proposal.md 单一来源与防复发测试

> 覆盖「`proposal.md` 形态的单一来源约定」：Step 4 不得再内嵌可整块复制的提案模板、`spec/change-management.md` 不得自列必填章节清单、§canonical scaffold 保真须覆盖**非 canonical 段**且不波及 `tasks.md`（场景 S09-A「proposal.md 形态的单一来源约定」；来源变更 single-source-proposal-scaffold）。三条用例均为**仓库文本静态断言**，读取对象一律是根权威 `skills/`、`spec/`，**不得**读 `logos/skills/`、`logos/spec/` 下的 dogfood 副本（后者由 merge 后同步机制再生成）。测试实现必须写入 OpenLogos reporter。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-362 | Step 4 不得再出现可整块复制的提案模板，且须指向既有保真条款 | 根权威 `skills/change-writer/SKILL.md` 与 `SKILL.en.md` | 各自截取 Step 4 段（`### Step 4: 生成 proposal.md` / `### Step 4: Generate proposal.md` 起，至下一个同级标题止），枚举段内全部 fenced code block；另对两份旧模板夹具施加同一判据 | **判据按代码块结构判、不按 `PLAN_SECTION_REGISTRY` 名称命中判**：段内任一 fenced code block 含 **≥3 个 `^## ` 级标题行**即判为「可整块复制的提案骨架」→ 红。两份现行 Step 4 均须判绿；且段内须含「原地逐段填写」「禁止整篇重写」语义与对 §canonical scaffold 保真（en: §Preserve the CLI scaffold）的指向。**负向样例（必须同批在场）**：以本次改动**前**的 zh / en 两份旧模板各作一个夹具，断言**两者都被检出**——现行英文旧模板的四个标题中只有 `Change Type` 精确等于 `PLAN_SECTION_REGISTRY.type.en`，其余三个（`Reason for Change` / `Change Scope` / `Change Summary`）均为旧名称，若判据绑定 registry 精确命中则英文侧只命中 1 项会漏检，把旧模板整块塞回去仍能通过。**正向样例**：新 Step 4 的「逐段填写要点」以列表承载、不置于 fenced code block，断言其不自撞该判据 |
| UT-S09-363 | `spec/change-management.md` 不得自列必填章节清单，须指向两个唯一来源 | 根权威 `spec/change-management.md` | 截取 `### proposal.md` 小节（至下一个同级标题止），施加与 UT-S09-362 同一的代码块结构判据；并检索其对来源的指向 | 小节内**不存在**含 ≥3 个 `^## ` 标题行的 fenced code block（旧内嵌模板含 5 个，改前必红）；小节须同时点名**形态唯一来源 = 脚手架 `proposalTemplate`** 与**必填判据唯一来源 = change-lint（`PLAN_SECTION_REGISTRY` + L7）**，两者缺一即红；且不得再出现「必须包含」式的自列章节清单。`## 部署影响` 的既有解析规范（人工审核依据、与 `[deploy]` 交叉校验四条）须**逐字保留**，断言其在场——防止借本次删除顺手删掉无关内容 |
| UT-S09-364 | 保真条款覆盖非 canonical 段，且不波及 `tasks.md`；全文无「整篇重写」前提的保留指令 | 根权威 `skills/change-writer/SKILL.md` 与 `SKILL.en.md` | 截取 §canonical scaffold 保真 / §Preserve the CLI scaffold 整节；另对 `SKILL.md` 全文检索以「整篇重写」为前提的保留指令 | ① 两节均须表明保护范围覆盖**不受 lint 强制的非 canonical 段**——断言其文本点名「最小实现论证」/「Minimal Implementation Rationale」或等义表述（如「不受 lint 强制的段」）；仅写 canonical 标题 / section 顺序 / 机器区块者判红（改前即此形态）。② 两节均须**显式限定不约束 `tasks.md` 的 section 增删**并指向 `spec/tasks-spec.md`；缺该限定即红——`tasks.md` 的 `[code]` 在纯规格 change 中本应删除（`spec/tasks-spec.md` §tasks 结构），保真条款原文同时约束 proposal 与 tasks，不限定会禁掉合法删除并造成流程路由错误。③ `SKILL.md` 全文不得再出现以「整篇重写」为前提的段保留指令（改前 Step 6 补充二 ① 即为此形态），但 `:322` 的 20260914 事故实证段须**逐字保留**，断言其在场 |

### 追溯与覆盖

- Step 4 去模板 + 指向保真条款（含双语负向样例）：UT-S09-362。
- spec 去清单 + 双唯一来源指向 + 部署解析规范零回归：UT-S09-363。
- 保真条款覆盖非 canonical 段、范围限定 `proposal.md`、矛盾消解：UT-S09-364。
- **脚手架产物零回归复用 UT-S09-360**（真实 `openlogos change` 子进程断言 zh / en 产物章节与位置）——本次一行代码不改，不新写回归锚。
- 场景：S09-A「proposal.md 形态的单一来源约定」；来源变更：single-source-proposal-scaffold。
- 前序关联：anti-overdesign-scale-signals 的 UT-S09-360、UT-S09-361（「最小实现论证」段本身的模板测试）。

### 自动化与证据要求

- 用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。
- 三条用例读取对象必须是根权威 `skills/`、`spec/` 下的文件。断言 dogfood 副本等于放过「根权威未改、副本先行」的漂移，属无效证据。
- UT-S09-362 的负向样例是本用例的有效性前提：只断言「现行 Step 4 判绿」而不证明「旧模板判红」，无法排除判据写成恒真。两份旧模板夹具须同时在场，且**英文侧不可省**——它正是按 registry 命中数判会漏检的那一侧。
- 本组用例**不得**修改 `PLAN_SECTION_REGISTRY`、占位符枚举或任一既有 lint 判据以使自身通过。

## S09 guard 资料目录与基线 staging 默认豁免测试

> 覆盖根规范 `spec/pretooluse-guard.md` §文件路径白名单（Edit/Write 工具）新增两行与 §资料目录与基线 staging 默认路径豁免；场景 S09「无活跃提案时资料目录与基线 staging 的 guard 放行时序」EX-9.31～EX-9.36；来源变更 fix-guard-reference-baseline-staging-whitelist。
>
> **夹具口径**：一律在 `mktemp -d` 一次性隔离项目内构造 launched 模块、**无** `logos/.openlogos-guard`；以 stdin JSON + cwd 调用**分发源** `plugin/bin/guard-check`（ST 另验 init / sync 部署出的托管副本），断言进程退出码与 stdout/stderr。完整 hook 用例一律在 python3 或 node 可用的环境运行（hook 读入与 lifecycle 解析依赖二者之一，既有行为）；`is_whitelisted_path` 的 bash 兜底分支仅在函数层（UT-S09-372）验证。路径以绝对路径与项目根相对路径两种形态各跑一遍。夹具不得修改本仓或用户其他仓库的真实文件。
>
> 测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-365 | reference 正向：Edit/Write 根文件与多级目录放行 | launched、无 guard | Write `logos/resources/reference/notes.md`；Edit `logos/resources/reference/a/b/c/snippet.ts`；Write `logos/resources/reference/temp/seed-manifest.json` | 三次均 exit 0，stdout 无拦截 JSON、stderr 无指引文本；未创建任何 `logos/changes/*` 目录或 guard 文件 |
| UT-S09-366 | staging 正向：单层 run_id 的 staging 及后代放行 | launched、无 guard；run_id 取 `core-20260928-001` 等合法值 | Write `logos/resources/verify/baseline-seed-runs/<run_id>/staging/system-map.md`；Write `.../staging/scenarios/core-S01.md`（嵌套） | 均 exit 0 |
| UT-S09-367 | 近似名称负向（完整段匹配） | 同上 | Write `logos/resources/reference-evil/x.md`、`logos/resources/references/x.md`、`.../baseline-seed-runs/<run_id>/staging-backup/x.md`、`.../baseline-seed-runs/<run_id>/staging.old/x.md` | 均 exit 2，stdout 含「变更管理拦截」JSON，stderr 含可读指引 |
| UT-S09-368 | 缺 run_id / 多层伪 run / 非法 run_id 负向 | 同上 | Write `.../baseline-seed-runs/staging/x.md`、`.../baseline-seed-runs/a/b/staging/x.md`、`.../baseline-seed-runs/-bad/staging/x.md`、`.../baseline-seed-runs/.hidden/staging/x.md` | 均 exit 2 |
| UT-S09-369 | 相邻受保护路径负向 + 既有判定零回归 | 同上 | 负向臂 Write：`.../<run_id>/run.json`、`.../<run_id>/commit-journal.json`、`.../<run_id>/resolved/x.md`、`.../<run_id>/backup/x.md`、`.../baseline-seed-runs/core.commit.lock`、`logos/resources/verify/test-results.jsonl`、`logos/resources/verify/baseline-events.jsonl`、`logos/resources/prd/1-product-requirements/core-01-requirements.md`、`logos/resources/test/core-S01-test-cases.md`、`src/index.ts`；零回归臂：`logos/changes/x/proposal.md`、`CLAUDE.md`、项目外路径；活跃提案臂：写入 guard 文件后对 `src/index.ts` 重跑 | 负向臂全部 exit 2；零回归臂全部 exit 0；活跃提案臂 exit 0（有提案语义不变） |
| UT-S09-370 | 点段逃逸与符号链接不放宽 | 同上；在 `logos/resources/reference/link` 建指向 `src/` 的符号链接 | Write `logos/resources/reference/../../../src/a.ts`、`logos/resources/verify/baseline-seed-runs/<run_id>/staging/../run.json`、`logos/resources/reference/link/a.ts` | 均 exit 2；对照：`logos/resources/reference/a/../b.md`（归一化后仍在 reference 内）在 python3/node 可用时 exit 0 |
| UT-S09-371 | Bash 写入复用新规则、解析能力不扩展 | 同上 | 放行臂：`mkdir -p logos/resources/reference/temp`、`touch logos/resources/reference/todo.md`、`echo x > logos/resources/reference/n.md`、`mkdir -p logos/resources/verify/baseline-seed-runs/<run_id>/staging/scenarios`、`touch .../staging/a.md`；阻断臂：`cp logos/resources/reference/a.md src/a.md`、`mv .../staging/x logos/resources/prd/x`、`touch .../<run_id>/run.json`、`sed -i 's/a/b/' logos/resources/reference/a.md`、`tee logos/resources/reference/a.md`、`touch $D/a.md`、`mkdir x && touch logos/resources/reference/a.md`；安全臂：`openlogos baseline-seed begin --module core --manifest logos/resources/reference/temp/m.json`、`echo x \| tee logos/resources/reference/a.md`（安全优先级零回归对照） | 放行臂 exit 0；阻断臂 exit 2（逐路径全允许才放行；未命中安全白名单的 `sed -i`/`tee`/变量/复合形态维持无条件阻断）；安全臂 exit 0（`^openlogos `、`^echo ` 安全白名单先判，优先级不变） |
| UT-S09-372 | `is_whitelisted_path` 函数层 python3 / node / bash 兜底三分支同判 | 隔离项目为 cwd；以不改变 hook 行为的方式加载分发源 `plugin/bin/guard-check` 中**真实的**路径判定入口（`WHITELIST_PREFIXES`、`is_whitelisted_path` 与 `guard.exempt` 读取 / 内置默认解析；按函数边界提取后 source，或实现侧提供仅定义函数的加载入口）；自 guard-versioned-content-scope 起 reference / staging 豁免由 `guard.exempt` 字段缺省时的内置默认提供，不再硬编码，git 判据与非 git 回落两种模式相同，**不得另写规则副本**；以受控 `PATH` 分别构造「python3 可用」「仅 node 可用」「两者均不可用」三种环境 | 在三种环境下对 UT-S09-365～369、UT-S09-371 涉及的全部**不含点段**路径（绝对与相对两种形态）直接调用该函数，取返回值；另调用含点段输入 `logos/resources/reference/../../../src/a.ts` 与 `logos/resources/reference/a/../b.md` | 不含点段输入三环境返回值逐条相同（`guard.exempt` 字段缺省时 reference / staging 正向返回 0，近似名、run 根状态、`verify/` 其它文件、正式规格与源码返回非 0）；在 `logos.config.json` 显式写 `guard.exempt: []` 后对 reference / staging 正向输入重跑，三环境均返回非 0（证明豁免来自配置而非硬编码）；含点段输入在 bash 兜底环境下均返回非 0（只可更保守），第一条在任一环境均不得返回 0。**本用例不调用完整 hook**：完整 hook 在无 python3 / node 时于路径判定前按既有逻辑返回，不属本案合同 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-147 | 无提案 begin → staging → commit 端到端，不创建临时提案 | S09 无活跃提案资料/staging 时序 Step 4→9；S33 begin/commit | 一次性隔离项目：模块 `core` 已注册为 adopted、`lifecycle: launched`，无 guard 文件；真实 CLI（`cli/dist/index.js`）与分发源 guard | ① 经 hook（Write）把逻辑计划 manifest 写到 `logos/resources/reference/temp/seed-manifest.json`；② 执行真实 `openlogos baseline-seed begin --module core --manifest <该路径> --format json`，取 run_id 与 staging；③ 经 hook 按返回路径 Write 满足 manifest 的 system-map 与场景候选产物（含一次经 hook 的 `mkdir -p` 建子目录）；④ 执行真实 `baseline-seed commit --module core --run-id <run_id>`；⑤ 经 hook 尝试 Write 同 run 的 `run.json`、`commit-journal.json` 与正式目标文件 | ①③ hook 全部 exit 0；② begin exit 0 且返回的 staging 与 R-STAGING 匹配；④ commit exit 0，正式基线落盘、`baseline_seed_state` 按既有协议更新；⑤ 全部 exit 2；全过程 `logos/changes/` 下无新增目录、`logos/.openlogos-guard` 始终不存在、`logos.config.json` 未被改写 |
| ST-S09-148 | init / sync 分发的托管 guard 获得同一规则 | S08 sync 托管 guard 资产补齐时序；EX-9.36 | 真实 CLI；两个一次性隔离项目：新建项目 P1；存量项目 P2，其 `.claude/openlogos/bin/guard-check` 预置为未含新规则的旧字节 | ① P1 执行真实 `openlogos init`（Claude 目标），置 launched；② P2 执行真实 `openlogos sync`；③ 对 P1、P2 的托管 `.claude/openlogos/bin/guard-check` 各跑 UT-S09-365～369、UT-S09-371 的核心矩阵（正向 + 近似名 + run 根状态 + 源码 + Bash 混合目标） | ① ② 后两份托管 guard 均与分发源 `plugin/bin/guard-check` 逐字节一致，且与 `cli/asset-manifest.json` 登记 hash 一致；③ 两项目矩阵结论与分发源逐条相同；P2 sync 前旧字节对 reference 正向输入 exit 2（修复前必红对照） |

### 追溯与覆盖

- reference 正向（R-REF）：UT-S09-365、ST-S09-147 ①。
- staging 正向（R-STAGING）：UT-S09-366、ST-S09-147 ③。
- 完整段边界（EX-9.31、EX-9.32）：UT-S09-367、UT-S09-368。
- 相邻受保护路径与零回归（EX-9.33）：UT-S09-369、ST-S09-147 ⑤。
- 点段与符号链接（EX-9.34）：UT-S09-370、UT-S09-372。
- Bash 复用与混合目标（EX-9.35）：UT-S09-371。
- 三运行时一致（函数层）：UT-S09-372。
- 分发链路（EX-9.36）：ST-S09-148；安装态见 SMOKE-core-209、SMOKE-core-210。
- 根规范：`spec/pretooluse-guard.md` §资料目录与基线 staging 默认路径豁免；场景：S09「无活跃提案时资料目录与基线 staging 的 guard 放行时序」。

### 自动化与证据要求

- 全部用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，失败不得写 pass。
- 每条 hook 调用记录输入 JSON、cwd、退出码与 stdout/stderr 摘要；负向断言同时校验 stdout JSON 与 stderr 双通道。
- UT-S09-372 的三运行时环境须由夹具**显式断言**（如 `command -v python3` / `command -v node` 在受控 PATH 下的结果），不得因宿主环境恰好具备 python3 而使兜底分支空过；被测对象必须是从分发源加载的真实函数，夹具断言加载的函数体来自 `plugin/bin/guard-check` 当前字节。
- 完整 hook 用例（UT-S09-365～371、ST-S09-147～148）须断言运行环境中 python3 或 node 至少一个可用，防止在无运行时环境下因 hook 早退而使负向断言失真。
- ST-S09-148 的字节一致性以 SHA-256 比对；不得以「文件存在」代替。

## S09 guard 跨平台可移植性与输入 fail-closed 测试

> 覆盖根规范 `spec/pretooluse-guard.md` §Claude Code guard 跨平台可移植性与输入 fail-closed（规范性）、§hook 注册形态（规范性）matcher 覆盖面；架构文档 52.1-6、52.5、52.7；来源变更 fix-windows-platform-compat。
>
> **夹具口径**：一律在 `mktemp -d` 一次性隔离项目内构造 launched 模块、**无** `logos/.openlogos-guard`（plan 阶段用例另建活跃提案）；以 stdin JSON + cwd 调用**分发源** `plugin/bin/guard-check`，断言退出码与 stdout / stderr。
>
> **Python 探测 PATH 条件（三态，测试自身构造并先断言）**：
> - **P-none**：PATH 仅含 node、bash 与 coreutils 所在目录；先断言 `python3`、`python`、`py` 均 `command -v` 失败。
> - **P-stub**：在 P-none 基础上把一个临时目录置于 PATH 最前，内含名为 `python3` 的可执行桩（执行即 `exit 9009`，不读 stdin）；先断言 `command -v python3` 成功且 `python3 -c "import sys"` 非零退出——复现 Windows 商店占位别名。
> - **P-real**：正常 PATH，先断言至少一个候选（`python3` / `python` / `py -3`）执行 `-c "import sys"` 退出 0。
>
> 故障注入**只作用于 Python 探测的 PATH**，不替换被测 hook、node、bash 或文件系统。测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-373 | 三态 PATH 下 `tool_name` 均正确解析、判定一致 | 分别在 P-none、P-stub、P-real 下 | Write `src/index.ts`；Write `logos/changes/x/proposal.md`；Read `src/index.ts`；Bash `touch src/a.ts` | 三态结论逐条相同：`src/index.ts` 与 `touch src/a.ts` exit 2 且 stderr 含「变更管理拦截」；提案目录写入 exit 0；Read exit 0。**必红对照**：修复前分发源在 P-stub（及 Windows 上的 P-none）下对 Write `src/index.ts` exit 0 |
| UT-S09-374 | node 分支不读 `/dev/stdin` | 静态 + 动态：P-none 下运行；对分发源文本断言 | ① 动态：P-none 下 Write `src/index.ts`；② 静态：扫描 `plugin/bin/guard-check` 与 `plugin/bin/openlogos-phase` | ① exit 2（node 成功解析）；② 两文件不含 `/dev/stdin` 字面量，node 读 stdin 处为 `readFileSync(0` 形态 |
| UT-S09-375 | Python 可用判据是「执行成功」而非「可发现」 | P-stub | 调用 hook 的 Python 探测（按函数边界加载分发源真实实现，不另写副本） | 探测结果不为 `python3`（桩被排除）；探测在一次 hook 调用内只执行一次（以桩内计数文件断言调用次数 ≤ 候选数） |
| UT-S09-376 | 输入不可解析 fail-closed | P-real | ① stdin 为非法 JSON `{"tool_name":`；② 合法 JSON 但无 `tool_name`；③ 在「P-none 且 PATH 中移除 node」下送合法 Write 输入 | 三者均 exit 2；stdout 为 `{"reason":...}` JSON、stderr 非空且含「无法解析」与检查 node 的提示；不得出现 exit 0 |
| UT-S09-377 | MultiEdit / NotebookEdit 覆盖与字段缺失 fail-closed | P-real | MultiEdit `file_path=src/a.ts`；NotebookEdit `notebook_path=src/n.ipynb`；NotebookEdit `notebook_path=logos/changes/x/n.ipynb`；Edit 无 `file_path` | 前两者 exit 2；第三者 exit 0（白名单）；第四者 exit 2（解析不出目标路径） |
| UT-S09-378 | PowerShell 工具写入模式与 Windows shell 判定顺序 | P-real；launched、无 guard | 以 `tool_name="PowerShell"` 调用。阻断臂：`Set-Content src/a.ts x`、`Out-File -FilePath src/a.ts`、`New-Item src/b.ts`、`Remove-Item src/a.ts`、`copy src\a.ts src\b.ts`、`echo x>src/a.ts`、`echo x > src\a.ts`、`git log > src\log.txt`、`[IO.File]::WriteAllText('src/a.ts','x')`、`Set-Content $p x`、`echo x > $p`、`echo x; Remove-Item src\a.ts`；豁免臂：`echo x>logos/resources/reference/n.md`、`Set-Content logos/resources/reference/n.md x`；纯输出 / 安全臂：`echo x`、`Write-Output x`、`echo x > $null`、`git status 2>&1`、`Get-Content src/a.ts`、`openlogos status`、`git status` | 阻断臂全部 exit 2（其中 `echo …>` 与 `git log >` 三条证明安全白名单对有写入信号的 Windows shell 输入不适用）；豁免臂全部 exit 0；纯输出 / 安全臂全部 exit 0；以大小写变体（`set-content`、`ECHO x>src/a.ts`）重跑结论相同 |
| UT-S09-381 | 判定顺序例外的作用范围：Cursor win32 同判、Bash 工具零回归 | P-real；launched、无 guard | ① 以 `platform='win32'` 注入调用 `plugin-cursor/hooks/runtime.cjs` 的 `beforeShellExecution`，输入 UT-S09-378 的全部阻断臂、豁免臂与纯输出 / 安全臂；② 以 `platform='darwin'` 注入对 Cursor 重跑 `echo x>src/a.ts`、`echo x`；③ 以 `tool_name="Bash"` 调用 guard-check：`echo x > src/a.ts`、`echo x \| tee src/a.ts`、`touch src/a.ts`、`echo x` | ① 与 UT-S09-378 逐条同判（deny / allow 对应 exit 2 / 0）；② ③ 的结论与修复前实现逐条相同（以修复前实现对同一输入的实测结果为基准夹具，不在测试内复述期望）——证明例外不扩散到 `Bash` 工具与非 win32 Cursor |
| UT-S09-379 | 反斜杠与盘符路径的白名单与管辖判定 | P-real 与 P-none 各跑；以受控输入模拟 Windows 形态路径 | `is_whitelisted_path` 与 `rel_of_cwd` 函数层（加载分发源真实实现）：输入 `logos\changes\x\proposal.md`、`CLAUDE.md`、`.claude\openlogos\bin\x`、`src\a.ts`、`<项目根 win32 形态>\src\a.ts`、`<项目根小写盘符形态>\CLAUDE.md`、另一盘符 `D:\other\x.ts` | 前三者判白名单（返回 0）；`src\a.ts` 非白名单；项目根 win32 绝对形态按项目内判定、盘符大小写不影响结论；另一盘符判为项目根之外（管辖外放行语义）；python / node / bash 兜底三分支同判 |
| UT-S09-380 | plan 阶段 delta 收窄在反斜杠路径下有效 | 活跃提案处于 plan 阶段（proposal_step 仅放行原型路径） | Write `logos\changes\<slug>\deltas\prd\2-product-design\2-page-design\core-01-x.html`；Write `logos\changes\<slug>\deltas\test\core-S01-test-cases.md` | 前者 exit 0；后者 exit 2（收窄生效）。**必红对照**：修复前实现对后者 exit 0 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-149 | Windows Git Bash 真实执行 guard-check 三态 | S09 guard 拦截时序 | **Windows CI job**（windows-latest，真实 Git Bash、真实 Windows Node）；一次性隔离 launched 项目，无 guard 文件 | 在 P-none、P-stub、P-real 三态下各以 Git Bash 执行分发源 guard-check：Write `src\index.ts`（Windows 绝对路径形态 `C:\...`）、Write `CLAUDE.md`、Bash `touch src/a.ts`、PowerShell `Set-Content src\a.ts x` | 三态结论逐条相同：源码写入与 shell 写入 exit 2 且 stderr 非空；`CLAUDE.md` exit 0；每态先记录并断言 PATH 前置条件成立 |
| ST-S09-150 | init / sync 部署的 matcher 与托管副本 | S08 sync 托管 guard 资产补齐时序 | 真实 CLI；两个一次性隔离项目：新建 P1；存量 P2 的 `.claude/settings.json` 含旧 matcher `Edit\|Write\|Bash` 的 OpenLogos 条目及一条用户自有 hook | ① P1 真实 `openlogos init`（Claude 目标）；② P2 真实 `openlogos sync`；③ 读取两项目 settings.json 与托管 guard-check | ① ② 后 OpenLogos 条目 matcher 为 `Edit\|Write\|MultiEdit\|NotebookEdit\|Bash\|PowerShell`、各恰一条（旧条目原地升级不并存）；P2 用户自有条目字节不变；托管 guard-check 与分发源逐字节一致；重复 sync 零 diff |

### 追溯与覆盖

- node 主路径与 `readFileSync(0)`：UT-S09-373、UT-S09-374、ST-S09-149。
- Python 以执行成功为判据：UT-S09-375、UT-S09-373（P-stub）。
- 输入不可解析 fail-closed：UT-S09-376。
- matcher 覆盖面与字段缺失 fail-closed：UT-S09-377、ST-S09-150。
- PowerShell / cmd 写入模式与 Windows shell 判定顺序（含对照臂）：UT-S09-378、ST-S09-149；例外作用范围（Cursor win32 同判、Bash 工具与非 win32 零回归）：UT-S09-381。
- 路径比较（`\` 归一、盘符、跨盘）：UT-S09-379、UT-S09-380。
- 来源变更 fix-windows-platform-compat；根规范 `spec/pretooluse-guard.md`。

### 自动化与证据要求

- 每个依赖 Python 探测的用例必须在断言结论之前记录并断言所处 PATH 条件成立；前置条件不成立时用例判 FAIL（而非 skip），防止 runner 镜像变化使用例静默失去覆盖。
- ST-S09-149 属 Windows 回归集，必须在 CI `windows-latest` 阻断 job 中运行；POSIX 结果不计入其覆盖。
- 函数层用例必须加载分发源中的真实实现，不得另写规则副本。
- 夹具一律在一次性隔离项目内构造，运行前后本仓项目根字节快照相等。

## S09 merge 对目标既有测试欠债的继承口径测试

> 覆盖功能规格 §2.86（合并后态对原样继承的目标既有欠债不再失败；变更集结论不变）、§2.84.3 / §2.84.4（失败出口稳定形态与 delta 侧归属，对本提案引入的欠债口径不变）；场景 S09「test-change-set 的捕获集变化」；来源变更 fix-inherited-test-debt-merge-block（缺陷报告 `runlogos/logos/resources/reference/BUGREPORT-merge-legacy-table-debt-blocks-unrelated-proposal.md`）。
>
> **夹具口径**：一律在 `mktemp -d` 一次性隔离 launched 项目内构造目标测试规格、活跃提案与 delta，不依赖本仓或宿主仓自身内容。「欠债行」指首格为合法测试 ID、列数与表头不一致的数据行（表头 4 列、该行 5 列）。判定口径与 S35 继承口径测试（UT-S35-202～UT-S35-214）同源，本节只覆盖 merge 侧的落盘结果与失败出口。测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-382 | merge 合成期放行原样继承的欠债且 `SPEC_MERGED.test_change_set` 口径不变 | 目标 A 含欠债行 `ST-S68-05` / `ST-S68-06`；目标 B 含同文件重复 ID `UT-S37-01` 两条；提案对 A、B 各写一个合规纯 ADDED 块，新增 ID 已知 | 调用 merge 的直接合并路径（`mergeDirect`），读回 `SPEC_MERGED` | 合并成功；`test_change_set` 字段集合与 schema 与本变更前逐字一致；`changed_test_ids` 恰为两个 ADDED 块新增的 ID（ASCII 排序），不含 `ST-S68-05` / `ST-S68-06` / `UT-S37-01`；`removed_test_ids` 为空；A、B 合并后字节中欠债行与两条重复记录逐字节保留、顺序不变 |
| UT-S09-383 | 本提案引入的欠债 merge 仍以原码失败、失败出口口径不变 | 三夹具：① 目标 A 同上，delta 追加一条与 `ST-S68-05` 逐字节相同的行；② delta 新增一条与既有 ID 重复的行；③ delta 改动 `ST-S68-05` 的一个单元格 | 以跳过预检的内部路径调用合成与 `buildTestChangeSet`，再经 `runDirectMerge` 失败出口映射（模拟预检漏判时的后备出口） | ①③ 以 `test-change-set-ambiguous-table`、② 以 `test-change-set-duplicate-id` 失败；stderr 为 `Error: merge 失败（<code>）：…` 稳定形态，状态档为 A·未提交（`logos/resources/` 保持合并前字节、无 `SPEC_MERGED`）；行号带「合并后态行号」标注；delta 侧归属点名该 delta 文件与 delta 内行号（违规行在 delta 内，可归因） |
| UT-S09-384 | 修正欠债行进入捕获集 | 目标 A 同上；delta `## MODIFIED` 整节替换，把 `ST-S68-05` 修正为 4 列合规行，`ST-S68-06` 原样携带 | 调用 `mergeDirect`，读回 `SPEC_MERGED` | 合并成功；`ST-S68-05` 进 `changed_test_ids`（前态无合规记录、后态有）；`ST-S68-06` 不进任何集合 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-151 | 缺陷报告事故形态：目标既有欠债 + 纯 ADDED 真实 merge 退 0 | S09 merge 准入判定与 change-lint 同源；test-change-set 的捕获集变化 | 一次性隔离 launched 项目，复刻宿主现场：`logos/resources/test/core-S68-test-cases.md` 场景测试表表头 4 列、`ST-S68-05` / `ST-S68-06` 两行 5 列；活跃提案对该文件只有一个合规纯 ADDED 块，其余 delta 与 tasks 全部合法 | ① 运行真实 `openlogos change-lint --slug <slug> --format json`；② 运行真实 `openlogos merge <slug>`；③ 读回 `SPEC_MERGED` 与合并后目标文件；④ 合并前后各运行一次真实 `openlogos lint-specs` | ① exit 0、`data.pass=true`；② 退出码 0、无 `Error: merge 失败` 输出（**修复前此步退 1：`Error: merge 失败（test-change-set-ambiguous-table）：…core-S68-test-cases.md:82（合并后态行号）`，delta 侧归属「未能确定」**）；③ `SPEC_MERGED` 在场，`test_change_set.changed_test_ids` 恰为 ADDED 新增 ID，合并后目标中两条欠债行逐字节保留；④ 两次 `lint-specs` 对该欠债的报出结论与退出码逐字一致（可观测性不丢） |

### 追溯与覆盖

- 主修·merge 合成期放行原样继承欠债、捕获集口径不变：UT-S09-382、ST-S09-151。
- 防伪臂·本提案引入的欠债仍失败、失败出口与归因口径不变：UT-S09-383。
- 修正欠债属于变更：UT-S09-384。
- lint-specs 可观测性不丢：ST-S09-151 步骤④。
- 功能规格：§2.86.1～§2.86.4、§2.84.3、§2.84.4；场景：S09「test-change-set 的捕获集变化」；来源变更：fix-inherited-test-debt-merge-block。

### 自动化与证据要求

- 用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。
- UT-S09-382 / UT-S09-384 必须读回真实落盘的 `SPEC_MERGED` 与目标字节断言，不得只断言函数返回值。
- ST-S09-151 必须跑**真实 `openlogos change-lint` / `openlogos merge` / `openlogos lint-specs`** 进程并断言退出码与输出，不得以库内函数调用替代。

## S09 guard 按版本控制内容判定测试

> 覆盖场景 S09「S09-F launched 无提案时 guard 按版本控制内容判定时序」Step 1～62 与 EX-9F.1～EX-9F.31；需求「guard 以版本控制内容为保护对象需求」AC-GUARD-VCS-01～19，「版本管理范围配置（ignore / exempt 与 init 建议忽略）需求」AC-GUARD-SCOPE-08、AC-GUARD-SCOPE-09；功能规格「guard 以版本控制内容为保护对象」；根规范 `spec/pretooluse-guard.md`、`spec/cursor-plugin.md`；来源变更 guard-versioned-content-scope（C01、C05～C07、C09～C14）。
>
> **夹具口径**：
> - **G-repo**（默认）：`mktemp -d` 一次性隔离项目，`git init` 并完成一次初始提交；模块 `core` 为 `lifecycle: launched`，**无** `logos/.openlogos-guard`；`.gitignore` 含 `node_modules/`、`dist/`、`logos/.openlogos-runtime/`；已跟踪 `src/a.js`、`src/b.js`、`package.json`（无外部依赖，含 `release:local` 脚本写 `dist/`）与预置 lockfile；`logos/resources/prd/x.md` 已跟踪。
> - **G-ignored-spec**：在 G-repo 基础上 `.gitignore` 加入 `/logos/*` 与 `!/logos/logos.config.json`（openlogos 本仓形态），`logos/resources/test/t.md` 为被忽略且未跟踪的规格文件。
> - **G-forced**：在 G-repo 基础上 `git add -f dist/app.dmg` 强制入库（runlogos 安装包形态）。
> - Claude hook 输入默认带 `permission_mode: "default"`；C14 相关用例按表中给定值覆盖。
> - **N-repo**：同 G-repo 的文件布局但**不** `git init`，夹具先断言 `git rev-parse --is-inside-work-tree` 失败；**N-nogit**：G-repo 但受控 `PATH` 中不含 `git`，夹具先断言 `command -v git` 失败。
> - ST 一律以 stdin JSON + cwd + env（`CLAUDE_PROJECT_DIR`）驱动**分发源** `plugin/bin/guard-check` 与 `plugin/bin/guard-post-check.cjs`（hook 事件名、`tool_use_id`、`session_id`、`tool_response` 按 Claude Code 真实 hook 输入构造；后台任务工具名与 tool_response 中的标识、结束状态字段以实施时采集的真实 hook 输入为夹具），并在两次 hook 之间**真实执行**被测命令；断言退出码、stdout JSON、stderr 与 `logos/.openlogos-runtime/` 下的磁盘事实。
> - UT 以函数层直接调用分发源中的真实实现（`is_protected`、切段、快照 / 摘要、执行记录状态机、受限命令的 `permission_mode` 处理），不得另写规则副本；时间以可注入时钟控制。
> - 夹具不得修改本仓或用户其他仓库的真实文件；运行前后本仓项目根字节快照相等。
>
> 测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S09"`。

### 取代说明

下列既有用例的结论被新用例取代，「适用模式」列说明取代范围：

- **仅 git 判据下取代**：旧 ID 保留，作为 EX-9F.1 非 git 回落的回归锚。测试实现须让其夹具显式处于 N-repo 口径（断言 `git rev-parse --is-inside-work-tree` 失败）后继续断言原结论；git 判据下的新结论由右列新 ID 承担。
- **两种模式均取代**：旧断言在 git 判据与非 git 回落下都不再成立，不得作为回落回归锚；已在本 delta 中以 MODIFIED 改写断言（保留原 ID）。

逐条核对结果：既有用例中没有断言「`.gitignore` 白名单放行」的条目；断言 R-REF / R-STAGING 硬编码机制的只有 UT-S09-372；UT-S09-365～371 与 ST-S09-147～148 的路径结论在两种模式下都由 `guard.exempt` 内置默认给出、保持不变，其中 UT-S09-371 的 Bash 解析不出形态结论仅在 git 判据下改变。

| 序 | 旧 ID | 旧结论 | 新结论 | 承接新 ID | 适用模式 |
|---|---|---|---|---|---|
| 取代-1 | UT-S09-16 | `sed -i 's/a/b/' src/foo.ts` 在 PreToolUse 即 exit 2 | PreToolUse exit 0（解析不出写入目标），命令执行后 PostToolUse exit 2 并列出 `src/foo.ts` | UT-S09-391、ST-S09-156 | 仅 git 判据下取代 |
| 取代-2 | UT-S09-314 | 「launched 无提案的 Bash 阻断」不区分写入目标；`git push` 因 `BASH_SAFE_PATTERNS` 放行 | Bash 是否阻断取决于事前可提取目标或事后对比；`git push` 作为独立 git 调用放行 | UT-S09-390、UT-S09-391、ST-S09-154 | 仅 git 判据下取代 |
| 取代-3 | UT-S09-318 | ③ 解析不出形态（`rm $VAR`、`rm $(cmd)`、`rm a.txt && rm b.txt`、反引号、管道复合）PreToolUse exit 2；④ `BASH_SAFE_PATTERNS` 先判放行 | ③ 事前放行，由事后检查兜底（写到受保护内容即 exit 2）；`rm a.txt && rm b.txt` 中可提取的受保护目标仍事前 exit 2；④ 安全白名单只用于跳过拍快照，不决定放行 | UT-S09-391、ST-S09-156 | 仅 git 判据下取代 |
| 取代-4 | ST-S09-122 | ③ 解析不出形态（含 `$VAR` 与 `&&` 复合）PreToolUse exit 2 | 同 UT-S09-318 ③ | ST-S09-156、ST-S09-171 | 仅 git 判据下取代 |
| 取代-5 | UT-S09-371 | `sed -i` / `tee` 写 reference、`touch $D/a.md`、`mkdir x && touch logos/resources/reference/a.md` 维持无条件阻断；`openlogos baseline-seed begin` 因 `^openlogos ` 安全白名单放行 | 目标在 `guard.exempt`（默认 reference）内时事前放行且事后不报告；`baseline-seed begin` 作为独立 openlogos 调用放行（C13） | UT-S09-388、UT-S09-391、ST-S09-153、ST-S09-174 | 仅 git 判据下取代 |
| 取代-6 | UT-S09-372 | R-REF / R-STAGING 由 `WHITELIST_PREFIXES` + `is_whitelisted_path` 硬编码提供 | 由 `guard.exempt` 字段缺省时的内置默认提供；显式 `[]` 时不再豁免 | UT-S09-372（MODIFIED）、UT-S09-388、UT-S09-409 | 两种模式均取代 |
| 取代-7 | UT-S09-378 | `Set-Content $p x`、`echo x > $p`、`echo x; Remove-Item src\a.ts` 等解析不出形态 PreToolUse exit 2 | 可提取的受保护目标（`Remove-Item src\a.ts`、重定向到 `src\a.ts`）仍事前 exit 2；目标经变量给出的形态事前放行、事后发现 | UT-S09-391、ST-S09-156 | 仅 git 判据下取代 |
| 取代-8 | UT-S09-381 | Cursor win32 `beforeShellExecution` 对解析不出形态 deny | 与 Claude 侧同口径：可提取受保护目标 deny；解析不出形态 allow 并拍快照，由 `afterShellExecution` 对比 | UT-S09-404、UT-S09-408、ST-S09-178 | 仅 git 判据下取代 |
| 取代-9 | UT-S09-297 | 固定声明「未被阻断（CLI 无 preToolUse）」 | IDE 与 CLI 均为 afterFileEdit 事后报告 | UT-S09-297（MODIFIED）、UT-S09-405 | 两种模式均取代 |

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-385 | `is_protected` 判定顺序（共享测试向量） | G-repo；向量文件 `plugin/test-vectors/guard-protected.json`（路径 + git 状态 + 配置 → 结论与命中序号），供 Claude 与 Cursor 共用 | 逐条调用：项目外绝对路径；`logos/.openlogos-runtime/guard-records/x.json`；`.gitignore`、`sub/.gitignore`、`logos/logos.config.json`（G-ignored-spec 下被忽略）；`.git/config`；`logos/changes/x/proposal.md`、`CLAUDE.md`；`logos/resources/reference/a.md`、`logos/resources/verify/baseline-seed-runs/core-20260928-001/staging/a.md`；`logos/resources/test/t.md`（G-ignored-spec）；`src/a.js`（已跟踪）；`dist/app.dmg`（G-forced）；`dist/x/a.txt`、`node_modules/p/i.js`（被忽略未跟踪）；`src/new.js`、`newdir/`（未跟踪未忽略） | 结论依次为：不保护（序 1）、保护（序 2）、保护（序 3）、保护（序 4）、不保护（序 5）、不保护（序 6）、保护（序 7）、保护（序 8）、保护（序 8）、不保护（序 9）、保护（序 10）；命中序号与向量文件一致；先命中先返回 |
| UT-S09-386 | 不可豁免项先于白名单与 exempt | G-repo 与 G-ignored-spec 各跑；`git config core.excludesFile <项目内 .config/ignore>`；另一轮 `core.excludesFile` 指向项目外文件 | ① `guard.exempt: ["docs/"]` 时 `docs/.gitignore`；② `guard.exempt: ["logos/"]` 时 `logos/logos.config.json`；③ 白名单 `.claude/` 下的 `.claude/.gitignore`；④ `a/b/.gitignore`、`.git/info/exclude`、`.config/ignore`、`.git/hooks/pre-commit`；⑤ `guard.exempt: ["logos/"]` 时 `logos/.openlogos-runtime/pending-reports.jsonl`；⑥ 读取分发源 `WHITELIST_PREFIXES`；⑦ 项目外 excludesFile | ①～⑤ 均返回保护（命中序 2～4，先于序 5 白名单与序 6 exempt）；同一配置下 `docs/a.md`、`logos/resources/prd/x.md`（exempt `logos/`）返回不保护作为对照；⑥ 不含 `.gitignore`；⑦ 返回不保护（序 1 先命中） |
| UT-S09-387 | 被忽略规格仍保护、被忽略目录下已跟踪文件仍保护 | G-ignored-spec + G-forced | `is_protected`：`logos/resources/test/t.md`、`logos/resources/prd/new.md`（被忽略未跟踪）、`logos/resources/reference/r.md`、`dist/app.dmg`、`dist/other.txt` | 前两者保护（序 6）；reference 不保护（序 3）；`dist/app.dmg` 保护（序 7）；`dist/other.txt` 不保护（序 8） |
| UT-S09-388 | `guard.exempt` 缺省 / 显式 / 空数组 / 语法拒绝 | G-repo；分别配置 `guard.exempt` 缺省、`["docs/notes/"]`、`[]`；另以 `["src/"]`、`[".gitignore"]`、`[".git/info/exclude"]`、`["a/.gitignore"]`、`["logos/logos.config.json"]`、`[".git/"]` 调用配置校验 | `is_protected`：`logos/resources/reference/a.md`、`docs/notes/a.md`、`logos/resources/verify/baseline-seed-runs/r1/staging/a.md` | 缺省：reference 与 staging 不保护，`docs/notes/a.md` 保护；显式 `["docs/notes/"]`：`docs/notes/a.md` 不保护，reference 保护；`[]`：三者均保护（不回落内置默认）；`["src/"]` 合法且使 `src/a.js` 不保护；保护范围来源、`logos/logos.config.json` 与 `.git/` 条目被校验拒绝 |
| UT-S09-389 | 前提不满足时新判据不启用 | N-repo、N-nogit、G-repo + 活跃提案、G-repo + 所有模块 initial | 调用判定入口：Write `src/a.js`、Bash `sed -i s/a/b/ src/a.js` | N-repo / N-nogit：走现行判定，结论与修改前分发源对同一输入的实测基准逐条相同（基准由修改前实现生成，不在测试内复述）；活跃提案：proposal_step 收窄逻辑不变；所有模块 initial：放行（项目级短路，与修改前相同）；混合生命周期项目中 `src/a.js` 不是 initial 归属文件，结论与 launched 相同（按文件归属判定见 UT-S09-469、UT-S09-472） |
| UT-S09-390 | 独立 git / openlogos 调用切段识别 | 无 | 切段函数输入：`git checkout feature`、`cd /r && git pull`、`git add -A && git commit -m "a && b"`、`openlogos sync`、`cd /r && openlogos status && git status`；`cd /r`；`git status && node m.js`、`git diff > src/a.ts`、`git log \| head`、`git apply $(cat p)`、`` git show `x` ``、`(git pull)`、`git pull &`、`git apply <<EOF`、`openlogos sync && node m.js` | 前五条判为独立调用（引号内 `&&` 不切段；git 与 openlogos 混合亦可）；单独 `cd` 不是独立调用；其余各条均非独立调用，并返回首个违规记号 |
| UT-S09-391 | Bash 事前轻判 | G-repo | 判定入口：`echo x > src/a.js`、`rm src/b.js`、`cp README.md src/c.js`、`Remove-Item src\a.js`（PowerShell）、`cmd > dist/build.log`、`mkdir -p dist/x`、`sed -i s/a/b/ src/a.js`、`node -e "require('fs').writeFileSync('src/a.js','x')"`、`rm $VAR`、`touch $D/a.md`、`npm ci`、`ls -la`、`cat src/a.js`、`git status`、`echo x \| tee src/a.js` | 前四条 exit 2（可提取目标受保护）；`dist/` 两条 exit 0 且不报告；`sed -i`、`node -e`、`rm $VAR`、`touch $D/a.md`、`npm ci`、`tee` 管道 exit 0 并拍快照；`ls -la`、`cat`、`git status`（只读白名单、无重定向 / 复合）exit 0 且**不**拍快照；断言「解析不出即阻断」不再出现、安全白名单命中与否不改变 exit 码 |
| UT-S09-392 | Edit / Write / MultiEdit / NotebookEdit 事前判定 | G-repo；G-repo + 活跃提案 | Write `src/new.js`；Edit `src/a.js`；MultiEdit `logos/resources/prd/x.md`；NotebookEdit `notebook_path=dist/n.ipynb`；Write `dist/a.txt`；Edit `.gitignore`；活跃提案（delta-writing 阶段）下 Write `src/a.js` | 前三者与 Edit `.gitignore` exit 2（stdout JSON + stderr 变更管理指引）；`dist/` 两者 exit 0；活跃提案下按 proposal_step 收窄结论与修改前一致 |
| UT-S09-393 | 快照覆盖范围与原始字节留存 | G-ignored-spec；`src/a.js` 已改未提交；`src/new.js` 未跟踪；`dist/big.bin` 6 MiB 被忽略；`logos/resources/test/huge.md` 6 MiB | 调用 `snapshot` 生成记录 | `entries` 含：脏的 `src/a.js`、`src/new.js`、`logos/resources/test/t.md`、`logos/resources/test/huge.md`、`.gitignore`、`logos/logos.config.json`（每次快照都纳入）及 git 元数据条目（见 UT-S09-410）；不含 `dist/`、`node_modules/`、`logos/.openlogos-runtime/`；干净的 `src/b.js` 以 `raw-baseline.json` 中的 raw_oid 作为执行前基线被引用；留存经 `git hash-object -w --no-filters --stdin-paths`，`src/a.js`、`src/new.js`、`t.md` 的 `raw_oid` 可经 `git cat-file -e` 取到且 `recoverable: true`；`huge.md` 只记摘要、`recoverable: false`；记录含 `head`、`index_tree`、`generation` |
| UT-S09-394 | 变化判定以原始字节为准 | 同上；以可注入时钟与 stat 构造 | 对比函数输入：新增 `src/c.js`；删除 `logos/resources/test/t.md`；把 `src/b.js`（干净）换成符号链接；再次修改脏 `src/a.js`（`git status` 输出不变）；执行前已脏且本次未动的文件；stat 签名不变但 mtime 不早于缓存记录时刻的已跟踪文件 | 前四类分别判为新增、删除、类型变化、摘要变化；`src/b.js` 以 raw-baseline 中的 raw_oid 对比，不调用过滤后的 `git diff` 决定是否检查；执行前已脏未动的文件不计变化；mtime 不早于记录时刻的条目必须重算 |
| UT-S09-395 | 执行记录关闭条件状态机 | 记录 R（`closed:false`） | 依次喂入：同标识非后台 PostToolUse；同标识非后台 PostToolUseFailure；后台调用 PostToolUse 返回 `background_task_id`；该任务 BashOutput / TaskOutput 显示运行中；显示已完成 / 失败 / 被终止；KillShell / TaskStop 成功；Stop（分别对非后台记录、匿名非后台记录、后台记录）；SessionStart；补查无变化；另构造「PreToolUse 已拍快照、调用被拒绝而无 PostToolUse」的非后台记录后触发 Stop | 「非后台同标识结束事件」「后台任务结束确认（三种状态或终止工具成功）」与「Stop 对非后台记录（含被拒绝调用留下的记录、匿名非后台记录）」关闭记录，且关闭前均执行一次最终对比；运行中、SessionStart、补查无变化不关闭；Stop 不关闭后台记录；关闭后记录文件被删除并写墓碑 |
| UT-S09-396 | 匿名记录与无标识结束事件 | 无 | PreToolUse 输入缺 `tool_use_id`；随后到达缺 `tool_use_id` 的 PostToolUse；另有一条带标识的未关闭记录 R2 | 生成 `anon-<时间戳>-<随机>` 记录且 `anonymous:true`；无标识结束事件只触发对比、不关闭任何记录（含 R2 与匿名记录）；不按「最近一次」关联 |
| UT-S09-397 | 基线规则：最早未关闭记录、新快照不吸收、rebase-only 局部更新 | R1（早）未关闭，R1 后 `src/a.js` 被改；随后建 R3 | R3 的 `check`；对 R1、R3 执行 `rebase-only`，变化路径集合为 `{src/b.js}` | `src/a.js` 的变化在 R3 的检查中仍被报告（以 R1 为「执行前」基线），不被 R3 快照吸收为既有改动；`rebase-only` 只把 `src/b.js` 在 R1、R3 中的基线更新为调用后内容，`src/a.js` 基线不动 |
| UT-S09-398 | 事件级去重 `(path, raw_digest, 事件签名)` | 去重表为空；以可注入 stat 构造 `(ino, ctime_ns)` | ① `src/a.js` 改为 X（签名 s1）→ 检查 → 再检查两次；② 恢复为基线 → 检查 → 再次改为 X（签名 s2，内容同 ①）→ 检查；③ 改为 X 后未恢复，但再次写入相同内容 X（签名 s3）→ 检查；④ 删除 `src/b.js` → 检查两次；⑤ 改 `src/c.js` 为 Y → 报告 → 独立 git 调用 rebase 该路径 → 再次写入 Y → 检查；⑥ 迟到结束事件对 ① 已报事件做最终对比 | ① 只报一次；② 观测到回到基线时清除去重条目，再次改为 X 时重新报告；③ 新事件签名使同一内容重新报告一次；④ 事件签名为 `"absent"` 加观测序号，只报一次；⑤ rebase 清除去重条目，再次写入 Y 被报告；⑥ 不重复 |
| UT-S09-399 | 反馈内容、归因与恢复命令 | 构造三类变化：本次调用、唯一归因到后台记录、无法归因；Claude 与 Cursor 宿主各一轮 | 生成反馈 | exit 2；stderr 与 stdout `{"reason":…}` 同含变化文件与类型、归因；后台归因附命令原文；无法归因含「可能来自未结束的后台调用或用户手动修改，需向用户确认，请勿自行回滚」且不含要求回滚的语句；可恢复条目（含已跟踪干净文件）的恢复命令恰为 `node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore <record_id> -- <path>`（Cursor 下引擎路径为 `.cursor/hooks/openlogos-guard-post.cjs`），反馈中不出现 shell 重定向恢复写法或 `git checkout`；`recoverable:false` 条目标明不可自动恢复；复合 git / openlogos 调用的反馈含「拆成单独调用后重试」 |
| UT-S09-400 | 送达渠道 | `pending-reports.jsonl` 有 1 条未送达项 | 依次：PreToolUse 补查新增 1 条（当前调用为 Edit `dist/a.txt`）；Bash PostToolUse；Stop（`stop_hook_active:true`）；SessionStart | PreToolUse 对 `dist/a.txt` 仍 exit 0（补查不阻断当前调用），新项写入 pending；下一次 Bash PostToolUse exit 2 一并送达两项并标记已送达；随后 Stop 无新项 exit 0；SessionStart 把未送达项并入注入上下文 |
| UT-S09-401 | 提案边界函数 | R1 未关闭且有未报告变化 `src/a.js` | `boundary-start`；写 guard 后的 `check`；`boundary-end`；删 guard 后的 `check`；引擎文件不存在时调用 change / archive 的边界钩子 | `boundary-start` 把 `src/a.js` 写入 pending；有提案时 `check` 不报告新变化但照常送达 pending、照常关闭 / 去重；`boundary-end` 把 R1 全部条目基线更新为当时内容；删 guard 后的 `check` 只对比不更新基线；引擎缺失时边界钩子跳过且 change / archive 退出码不受影响 |
| UT-S09-402 | 受限命令按 `permission_mode` 处理 | G-repo | PreToolUse 输入 `openlogos exempt add src/`，`permission_mode` 依次为 `default`、`acceptEdits`、`bypassPermissions`、`dontAsk`、`auto`、`plan`、字段缺失、`weird`；另以 `default` 输入 `cd <根> && openlogos ignore add dist/`、`openlogos exempt add src/ && node x.js`、`openlogos exempt list`、`openlogos ignore remove dist/`；活跃提案在场时以 `default` 与 `bypassPermissions` 各跑一次 | `default` / `acceptEdits`：exit 0，stdout 恰为 `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":…}}` 且 reason 含命令原文；其余六种：exit 2，reason 含当前模式名、`! <命令原文>` 与「不要用对话中的口头同意替代」；`cd` 前缀形态与 `ignore remove` 同为 ask；复合形态 exit 2；`list` exit 0 且无 ask；有提案时结论相同 |
| UT-S09-403 | 伪造授权文件或伪造 hook 输入不起作用 | G-repo；`permission_mode: "bypassPermissions"` | ① 在 `logos/.openlogos-runtime/` 下预置任意名称的「授权」文件（含 `scope-grants/<sha256(命令)>.json` 形态，内容声明已确认、未过期）后执行 `openlogos exempt add src/`；② 自造 `AskUserQuestion` PostToolUse 负载（回答「确认执行」）直接调用引擎，再执行同一命令；③ 以 `grant` 子命令调用引擎；④ 扫描分发源 guard-check 与引擎 | ①② 仍 exit 2；③ 引擎以未知子命令非零退出且不写任何文件；④ 不含 `scope-grants`、`grant` 子命令或读取授权文件的代码路径 |
| UT-S09-404 | Cursor 与 Claude 保护对象一致 | G-repo、G-ignored-spec、G-forced | 用 UT-S09-385 的同一向量文件分别驱动 `plugin/bin/guard-check` 的 `is_protected` 与 `plugin-cursor/hooks/runtime.cjs` 的对应判定 | 两侧对每条向量的「是否受保护」结论逐条相同；runtime 规则表中不含 `.gitignore` 白名单项 |
| UT-S09-405 | `CURSOR_HOOK_EVENTS`、模板 hooks.json 与托管文案 | 读取源文件 | 读 `cli/src/lib/cursor-adapter.ts` 导出的 `CURSOR_HOOK_EVENTS`、`plugin-cursor/hooks/hooks.json`、cursor-adapter 生成的托管文案、`spec/cursor-plugin.md`、`spec/pretooluse-guard.md`「Cursor hooks 部分强度门禁适配合同」表 | `CURSOR_HOOK_EVENTS` 含 `afterShellExecution`；模板含 `"afterShellExecution": [{ "type": "command", "command": "node .cursor/hooks/openlogos-runtime.cjs shell-after" }]`；托管文案与上述规范文本均不含「Cursor IDE 经同一 hooks.json 获得完整 preToolUse 硬拦」及同义表述，文件编辑声明为 afterFileEdit 事后报告 |
| UT-S09-406 | Cursor 受限命令返回 permission ask | G-repo | `beforeShellExecution`：`openlogos exempt add src/`、`openlogos ignore remove dist/`、`openlogos exempt list`；注入「自动运行模式不能保证弹出审批」实测结论后重跑第一条 | 前两条返回 `{"permission":"ask",…}`，消息含完整命令原文；`list` 返回 allow；实测结论为不能保证弹出时返回 deny |
| UT-S09-407 | qoder / workbuddy / zcode 行为不变 | G-repo | 以三宿主各自 hook 入口重放其既有用例输入集（UT-S09-190～201 起始的既有矩阵）及 `npm ci`、`openlogos exempt add src/` | 三宿主结论与修改前实现对同一输入的实测基准逐条相同；未接入事后检查引擎 |
| UT-S09-408 | Cursor `shell-after` 模式与快照关联 | G-repo | `beforeShellExecution` 输入含可靠调用标识后接 `afterShellExecution` 同标识；输入不含可靠标识；两次并发 before 后到达一个 after | 有标识：before 调引擎 `snapshot`、after 调 `check` 并关闭同一记录；无标识：建匿名记录，after 只对比不关闭；并发时按标识关联，不按「最近一次」猜测 |
| UT-S09-409 | 配置异常保守处理 | G-repo 与 N-repo 各跑 | `is_protected(logos/resources/reference/x.md)`，`logos.config.json` 依次为：无 `guard` 字段；`guard: {}`；`guard.exempt: []`；先写 `guard.exempt: []` 再把文件改为不可解析 JSON；`guard: "x"`；`guard.exempt: "docs/"`；`guard.exempt: ["../x", "docs/"]` | 前两种不保护（内置默认）；`[]` 保护；不可解析、`guard` 类型不符、`exempt` 类型不符三种均保护（视为 `[]`）且 stderr 含配置警告；含非法条目时跳过 `../x` 并警告，`docs/` 生效，reference 保护 |
| UT-S09-410 | git 元数据快照采集范围 | G-repo；另建 linked worktree（git 目录与 common dir 分离）；`core.hooksPath=.githooks`（项目根内未跟踪目录） | 调用 `snapshot` | `entries` 含 git 目录与位于项目根内的 common dir 下的 `config`、`info/` 全部文件、`hooks/` 全部文件，以及 `.githooks/` 下文件；不含 `objects/`、`refs/`、`logs/`、`index`、`HEAD`、`ORIG_HEAD`、`FETCH_HEAD`、`MERGE_*`、`packed-refs`、`*.lock`、`modules/` 对象库；随后执行一次 `snapshot`（会写 `objects/`）再 `check`，不报告任何变化 |
| UT-S09-411 | 原始字节摘要与过滤无关（脏文件） | G-repo；`core.autocrlf=true`；`.gitattributes` 为 `*.up filter=up`，`filter.up.clean = tr a-z A-Z`；`src/w.txt`、`src/a.up` 执行前已脏 | 对 CRLF 文件 `src/w.txt` 与 `src/a.up`：快照摘要函数；只把 `src/w.txt` 的 CRLF 改为 LF；只改 `src/a.up` 的大小写（clean 后相同） | 快照条目摘要等于 `git hash-object --no-filters` 结果；两种改动都判为摘要变化（过滤后相同也不漏）；恢复命令为 `restore` 子命令 |
| UT-S09-412 | 非 git 回落的四处保守修改 | N-repo 与 N-nogit | Edit `.gitignore`；Write `.claude/.gitignore`；Write `.git/config`（N-nogit）；Write `logos/logos.config.json`；Write `logos/.openlogos-runtime/x`；Write `logos/resources/reference/a.md`（exempt 缺省 / 显式 `[]` / 配置损坏三种）；Bash `openlogos exempt add src/`（`default` / `bypassPermissions`）；Bash `sed -i s/a/b/ src/a.js`；Bash `npm ci` | 前五条 exit 2；reference 依次 exit 0 / exit 2 / exit 2；受限命令依次 ask / exit 2；`sed -i` 与 `npm ci` 结论与修改前分发源实测基准相同（安全白名单先判、解析不出即阻断）；不生成 `guard-records/`，不调用引擎 |
| UT-S09-413 | 原始字节基线缓存 `raw-baseline.json` | G-repo；`.gitattributes` 含 `*.up filter=up`；可注入时钟 | ① 首次 `snapshot`；② 不改任何文件再次 `snapshot`；③ 只 `touch` `src/b.js`（stat 变、内容不变）后 `snapshot`；④ 构造 mtime 不早于缓存记录时刻的条目；⑤ 独立 git 调用改 `src/a.js` 后 rebase | ① 缓存覆盖全部已跟踪文件，字段为 stat 签名与 raw_oid；无内容转换的文件 raw_oid 等于索引 blob，对象库对象数不增加；② 不调用 `hash-object`；③ 只重算 `src/b.js`；④ 一律重算；⑤ 缓存与所有未关闭记录中 `src/a.js` 的基线同步更新 |
| UT-S09-414 | clean filter 下干净文件的原始字节判定（函数层） | G-repo；`.gitattributes` 为 `*.up filter=up`，`filter.up.clean = tr a-z A-Z`；已跟踪且干净的 `src/h.up` 工作区内容为 `hello` | 建快照后把 `src/h.up` 改为 `HELLO`；调用对比函数；调用 `git diff --quiet -- src/h.up` 作为对照 | 对照 diff 为空（过滤后相同）；对比函数仍判为摘要变化；报告条目的执行前基线为 `hello` 的 raw_oid；生成的恢复命令为 `restore` 子命令，不是 `git checkout` |
| UT-S09-415 | `restore` 前置校验与按目录项恢复 | G-repo；分别构造执行前 / 执行后状态 | ① 执行前普通文件、执行后被换成指向 `outside.txt` 的符号链接；② 执行前普通文件、执行后为目录；③ 执行前普通文件、执行后被删除；④ 执行前不存在、执行后为普通文件；⑤ 执行前不存在、执行后为符号链接；⑥ 执行前不存在、执行后为目录；⑦ 执行前符号链接、执行后为普通文件；⑧ 执行后状态被再次修改（摘要不符）；⑨ 文件类型不符；⑩ 执行前权限位为 0755 | ① 链接目录项被替换为原文件，`outside.txt` 字节不变；临时文件名形如 `.<name>.openlogos-restore-<pid>`，经 `rename` 替换；② 拒绝，exit 1；③ 还原原文件；④⑤ 删除目录项；⑥ 拒绝，exit 1；⑦ 以临时链接 + `rename` 重建原链接；⑧⑨ 拒绝、只报告、exit 1，文件不变；⑩ 恢复后权限位为 0755；成功恢复后该路径去重条目被清除且不产生新报告 |
| UT-S09-416 | 项目级锁 `state.lock` | 无 | ① 进程 A 持锁时进程 B 请求；② A 持锁 6 秒；③ 锁文件 `acquired_at` 早于 31 秒且 pid 不存在；④ `acquired_at` 早于 31 秒但 pid 仍存活；⑤ `acquired_at` 早于 10 秒且 pid 不存在 | 锁以 `O_CREAT\|O_EXCL` 创建，内容含 `pid`、`host`、`acquired_at`；① B 等待至 A 释放后获得；② B 等待 5 秒后放弃；③ 打破过期锁并获得；④⑤ 不打破 |
| UT-S09-417 | 原子落盘与临时文件处理 | 无 | 写执行记录、`pending-reports.jsonl`、`reported.jsonl`、`raw-baseline.json`；在 `rename` 之前注入失败；预置残留 `guard-records/x.json.tmp-123-ab` | 每个状态文件先写同目录 `*.tmp-<pid>-<rand>` 再 `rename`；注入失败后原文件内容不变且可解析；读取忽略 `*.tmp-*`；下次持锁时清理过期临时文件 |
| UT-S09-418 | 记录代际与墓碑 | 记录 R（`generation`=3） | ① 以 `generation`=2 的更新写入 R；② 关闭 R；③ 对 R 的迟到写入（基线更新、关闭、追加条目）；④ 下一会话 SessionStart | ① 丢弃；② 记录文件删除且写入 `guard-records/<id>.closed`；③ 看到墓碑即丢弃，R 不复活；④ 墓碑被清理 |
| UT-S09-419 | 拿不到锁时的降级 | 另一进程持锁且未过期 | ① PreToolUse 拍快照；② PostToolUse 有 2 条待报告项；③ Stop 有 1 条；④ 锁释放后任意检查点持锁 | ① 本次调用按非 git 回落判定，不写执行记录；②③ 各以 `O_EXCL` 写入 `pending-spill/<pid>-<时间戳>.json`；④ spill 合并进 `pending-reports.jsonl` 后删除，合并后无重复 |
| UT-S09-420 | 多文件更新中断只会多报 | 3 条未关闭记录 R1～R3 | 对三条记录做 rebase，在更新 R2 之后注入进程终止；之后检查 | R1、R2 为新基线，R3 仍为旧基线；之后检查对 R3 涉及的路径报告（需向用户确认），不出现漏报 |
| UT-S09-481 | Stop 后台任务现状的成员关系判定 | 会话 s1 的后台记录 R1（`background_task_id`=t1）、R2（t2），均已回填；`background_tasks` 形态取自实施时采集的真实 Stop 输入 | 以 s1 发送 Stop：① `background_tasks` 含 t1、t2；② 只含 t2，且 t2 条目的 `status` 依次为 `running`、`completed`、`failed`、未知值 `weird`、缺失；③ 空数组 | ① R1、R2 均保留；② 每一轮 R1 做最终对比后关闭（记录文件删除并写墓碑），R2 均保留——标识在数组中时不因任何状态值关闭；③ R2 做最终对比后关闭 |
| UT-S09-482 | Stop 后台任务现状的字段可用性 | 会话 s1 的已回填后台记录 R1（t1），另有非后台记录 F1 | 以 s1 发送 Stop，`background_tasks` 依次为：字段缺失；`null`；对象；字符串；数组中含非对象条目；数组中含缺少 `id` 或 `id` 为空串的条目（其余条目均不含 t1） | 六种情形现状均视为无效，R1 保留；F1 每次都按既有规则关闭 |
| UT-S09-483 | Stop 后台任务现状的身份对应 | 会话 s1：未回填标识的后台记录 R3、匿名后台记录 R4；会话 s2：已回填后台记录 R5（t5） | ① 以 s1 发送 Stop，`background_tasks` 为空数组；② 以缺少 `session_id` 的输入发送 Stop，`background_tasks` 为空数组；③ 以 s2 发送 PreToolUse、PostToolUse、SessionStart，输入中附带 `background_tasks` 空数组 | ① R3、R4、R5 均保留（未回填、匿名、其他会话不适用）；② 不关闭任何后台记录；③ 非 Stop 事件不按该字段关闭，R5 保留 |
| UT-S09-484 | 超期关闭的判定边界 | 可注入时钟；当前会话 s2；s1 的后台记录年龄分别为 6 天 23 小时、恰好 7 天、7 天零 1 秒；s1 的匿名后台记录与未回填标识的后台记录各一条，年龄 8 天；无 `session_id` 的记录一条，年龄 8 天；s2 的未回填标识后台记录一条，年龄 30 天 | ① 以 s2 分别发送 PreToolUse 补查、PostToolUse、PostToolUseFailure、Stop、SessionStart（每轮重建夹具）；② 以缺少 `session_id` 的输入发送检查点；③ 调用 `boundary-start`、`boundary-end` | ① 五种检查点结论相同：7 天零 1 秒、两条 8 天的 s1 记录、无 `session_id` 的记录被关闭；6 天 23 小时与恰好 7 天的保留；s2 的 30 天记录保留（当前会话豁免）；② 不做超期关闭；③ 不做超期关闭 |
| UT-S09-485 | 两条新规则沿用既有关闭流程 | 已回填的本会话后台记录 R1 与超期的其他会话记录 R0，各自对应一处尚未报告的受保护变化 | ① Stop（现状不含 R1 的标识）；② PreToolUse 补查时 R0 超期；③ 关闭后对 R1、R0 的迟到写入；④ 存在 `logos/.openlogos-guard` 时重复 ①② | ① 关闭前做最终对比，变化当场以 exit 2 送达，随后写墓碑并删除记录；② 变化写入 `pending-reports.jsonl`，记录关闭，不阻断当前工具调用；③ 看到墓碑即丢弃，记录不复活；④ 记录照常关闭，不报告新变化 |

> UT-S09-481 之前的用例与 ST-S09-210 之前的用例中，Stop 输入默认不含 `background_tasks` 字段（等价于宿主任务登记表不可达），后台记录在 Stop 时的行为与修改前一致；UT-S09-481～485、ST-S09-210～216 显式给出该字段或以可注入时钟构造记录年龄。

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-152 | 构建与依赖写入放行 | S09-F Step 6→19 | G-repo | 经 PreToolUse → 真实执行 → PostToolUse 依次运行：`npm ci`；`npm run release:local`；`mkdir -p dist/x`；`node -e "process.stdout.write('log')" > dist/build.log`；Write `dist/a.txt`（Edit 工具） | 全部 PreToolUse 与 PostToolUse exit 0，stderr 无变更管理文本；`pending-reports.jsonl` 无新增；非后台记录在 PostToolUse 后被删除 |
| ST-S09-153 | exempt 与项目外路径放行 | S09-F Step 1→5、Step 9→19 | G-repo；临时 HOME 下项目外目录 | Write `logos/resources/reference/n.md`；Bash `sed -i s/a/b/ logos/resources/reference/n.md`；Bash `mkdir -p logos/resources/verify/baseline-seed-runs/r1/staging && touch logos/resources/verify/baseline-seed-runs/r1/staging/a.md`；Bash `rm -rf <项目外目录>/x`；Write `<项目外目录>/y.md` | 全部 exit 0，事后不报告 |
| ST-S09-154 | 全部 git 命令放行且不报告 | S09-F Step 25→27 | G-repo；本地 bare 远端、`feature` 分支（改 `src/a.js`）、一条 stash | 依次独立执行：`git checkout feature`、`git checkout -`、`git merge feature`、`git rebase feature`、`git stash pop`、`git pull <远端> master`、`git reset --hard HEAD~1`、`git checkout -- src/a.js`、`git restore src/b.js`、`git push <远端> HEAD:tmp`、`cd <根> && git checkout feature` | 全部 PreToolUse / PostToolUse exit 0；无未关闭记录时不生成执行记录；随后一次 Bash `ls` 与 Stop 均不报告分支切换带来的变化 |
| ST-S09-155 | Edit / Write 阻断矩阵 | S09-F Step 1→5 | G-repo | Edit `src/a.js`；Write `src/new.js`；Write `newdir/x.txt`；MultiEdit `logos/resources/prd/x.md`；Edit `.gitignore` | 全部 exit 2；stdout JSON 可解析且 reason 含变更管理指引，stderr 非空；目标文件字节不变 |
| ST-S09-156 | 任何写法改源码被发现 | S09-F Step 6→19 | G-repo | 逐条经完整 hook 链：`cd <根> && sed -i s/a/X/ src/a.js`；`node -e "require('fs').writeFileSync('src/a.js','y')"`；`python3 tools/mod.py`（夹具脚本改 `src/b.js`）；`find src -name b.js -delete`；`T=src/a.js; echo z > $T`；`echo x > src/a.js` | 前五条 PreToolUse exit 0、PostToolUse exit 2，反馈列出对应文件与变化类型（修改 / 删除）、归因「本次调用」，恢复命令为 `restore` 子命令；`echo x > src/a.js` 在 PreToolUse 即 exit 2 且文件未被写入；每条之后执行反馈中的 `restore` 子命令，下一条起点一致 |
| ST-S09-157 | 写入后失败经 PostToolUseFailure 发现 | S09-F Step 15b→19 | G-repo | Bash `node -e "require('fs').writeFileSync('src/a.js','y');process.exit(3)"`，真实执行得到退出码 3，以 PostToolUseFailure 事件送入引擎 | PostToolUseFailure exit 2，反馈列出 `src/a.js`；该记录在最终对比后关闭 |
| ST-S09-158 | 中断后未闭合快照补查 | S09-F Step 3、Step 8、Step 20→21；EX-9F.5 | G-repo | ① Bash PreToolUse 后真实执行 `node -e` 改 `src/a.js`，**不**发送结束事件；② 下一次 Edit `dist/a.txt` 的 PreToolUse；③ 下一次 Bash `ls` 的 PreToolUse → 执行 → PostToolUse；④ 另一轮重复①后直接 Stop | ② exit 0（补查不阻断当前调用）且 pending 新增 `src/a.js`；③ PostToolUse exit 2 送达该项；④ Stop exit 2 送达；再次 Stop exit 0；①的记录始终未关闭 |
| ST-S09-159 | 补查之后才写入的后台写入 | S09-F Step 22→24 | G-repo | ① 后台 Bash `node delayed-writer.js`（收到信号文件后改 `src/a.js`）：PreToolUse → PostToolUse（tool_response 含后台任务标识）；② 任意工具 PreToolUse 补查；③ 触发信号文件使其写入；④ 新的前台 Bash `ls` 完整链 | ① 后记录 `background:true` 且未关闭；② 无报告、记录仍在；④ PostToolUse exit 2 报告 `src/a.js`，归因「未结束的后台调用」并附命令；④ 新建记录不把该变化当作执行前已有改动 |
| ST-S09-160 | 迟到结束事件与无标识结束事件 | S09-F Step 40；EX-9F.4、EX-9F.6 | G-repo | ① Bash 记录 R（标识 t1）改 `src/a.js` 后不发结束事件；② 补查发现并经 Stop 送达；③ 迟到的 t1 PostToolUse；④ 另一调用 PreToolUse 缺 `tool_use_id`，执行改 `src/b.js`，再送缺标识的 PostToolUse | ③ 做最终对比后关闭 R，不重复报告 `src/a.js`（exit 0）；④ 生成 `anon-` 记录，缺标识结束事件报告 `src/b.js` 一次但不关闭任何记录，匿名记录保留在 `guard-records/` |
| ST-S09-161 | 后台运行期间 checkout / pull 不误报，后台随后改源码仍被发现 | S09-F Step 22→27 | G-repo；`feature` 分支改 `src/a.js`；本地远端领先一个提交（改 `src/b.js`） | ① 后台 `node dev-server.js`（按信号文件写入）；② 独立 `git checkout feature`；③ 独立 `git pull <远端> feature`；④ Bash `ls` 完整链与 Stop；⑤ 触发后台改 `src/a.js`；⑥ Bash `ls` 完整链 | ②③ 前后执行 `snapshot --rebase-only` / `check --rebase-only` 且 exit 0；④ 均不报告分支切换与 pull 带来的变化；未关闭记录中只有 `src/a.js`、`src/b.js` 等被改动路径的基线被更新；⑥ exit 2 报告 `src/a.js` |
| ST-S09-162 | 跨会话（含 /clear）延迟写入 | S09-F Step 28→30 | G-repo | ① 会话 s1 后台调用 R1；② 模拟 `/clear`：不发送任何结束事件，以 s2 发送 SessionStart；③ 触发后台改 `src/a.js`；④ s2 中 Bash `ls` 完整链；⑤ 另一轮：③在②之前发生 | ② 后 R1 记录文件仍在且未关闭；④ exit 2 报告 `src/a.js`，归因 R1 命令；⑤ s2 的 SessionStart 输出的注入上下文含该变化，下一次 Bash 结束事件送达 |
| ST-S09-163 | 宿主确认后台结束后关闭记录 | S09-F Step 39→40 | G-repo | ① 后台调用 R1；② BashOutput / TaskOutput PostToolUse 显示运行中；③ 显示已完成；④ 另一轮以 KillShell / TaskStop 成功结束；⑤ 关闭后在 hook 之外手动改 `src/a.js`，再执行 Bash `ls` 完整链 | ② R1 仍在；③④ 最终对比后 R1 记录文件被删除；⑤ 反馈不出现 R1 归因（无未关闭记录时手动修改按执行前已有改动处理，不报告） |
| ST-S09-164 | 提案期间改动在归档后不误报 | S09-F Step 31→37 | G-repo；真实 CLI（`cli/dist/index.js`） | ① 后台调用 R1；② 真实 `openlogos change p1`；③ 有提案时 Edit `src/a.js` 与 Bash 改 `src/b.js`；④ 真实 `openlogos archive p1`（前置 VERIFY_PASS 等按夹具预置）；⑤ Bash `ls` 完整链与 Stop | ② 写 guard 前 `boundary-start` 被调用；③ 期间检查点不报告新变化；④ 删 guard 前 R1 基线整体更新；⑤ 不报告 `src/a.js`、`src/b.js` |
| ST-S09-165 | 归档后、首次检查前的后台写入 | S09-F Step 38 | 同 ST-S09-164 ①～④ | ④ 后立即触发后台改 `src/a.js`；再执行 Bash `ls` 完整链 | exit 2 报告 `src/a.js`；该变化未被 boundary-end 吸收 |
| ST-S09-166 | 提案开始前未检查的后台写入存为待报告项 | S09-F Step 31→34 | G-repo；真实 CLI | ① 后台调用 R1；② 触发后台改 `src/b.js`，之后不经任何检查；③ 真实 `openlogos change p2`；④ 有提案时 Bash `ls` 完整链；⑤ 真实 `openlogos archive p2`；⑥ Bash `ls` 完整链 | ③ 后 `pending-reports.jsonl` 含 `src/b.js`；④ exit 2 送达该项（提案期间不丢弃）；若④未送达则⑥送达；归档不吸收、不删除该待报告项 |
| ST-S09-167 | 边界缺失时不静默吸收 | S09-F EX-9F.7 | G-repo；真实 CLI | ① 后台 R1；② 真实 `openlogos change p3`；③ 有提案时改 `src/a.js`、`src/b.js`；④ 手动 `rm logos/.openlogos-guard`（不经 CLI）；⑤ Bash `ls` 完整链；⑥ 再次 Bash `ls` 完整链 | ⑤ exit 2，`src/a.js`、`src/b.js` 各报告一次，反馈含「需向用户确认」；⑥ 不重复 |
| ST-S09-168 | 无法归因变化只报一次且不要求回滚 | S09-F EX-9F.8 | G-repo | ① 两条后台调用 R1、R2 未关闭；② 在 hook 之外手动改 `src/a.js`；③ Bash `ls` 完整链；④ Stop；⑤ 再次 Bash `ls` 完整链 | ③ exit 2，反馈含「可能来自未结束的后台调用或用户手动修改，需向用户确认，请勿自行回滚」并列出 R1、R2 的命令，不含回滚要求；④⑤ 不重复报告 |
| ST-S09-169 | 内容级对比：执行前已有不误报，二次修改等不漏报 | S09-F Step 11→16 | G-ignored-spec；执行前 `src/a.js` 已脏 | 逐条完整链：Bash `ls`；`node -e` 再次改写 `src/a.js`（`git status` 输出前后相同）；`node -e` 删除 `logos/resources/test/t.md`；`node -e` 把 `src/b.js` 换成指向 `README.md` 的符号链接 | `ls` 不报告执行前已有的 `src/a.js`；其余三条 PostToolUse exit 2，变化类型分别为修改、删除、类型变化 |
| ST-S09-170 | 脏文件、未跟踪文件与被忽略规格经 restore 逐字节还原 | S09-F Step 12、Step 18、Step 56→59；EX-9F.9、EX-9F.10 | G-ignored-spec；`src/a.js` 已脏、`src/new.js` 未跟踪、`logos/resources/test/huge.md` 6 MiB；`core.autocrlf=true` 且工作区有 CRLF 行尾的已跟踪脏文件 `src/w.txt`；`.gitattributes` 为 `*.up filter=up`、`filter.up.clean = tr a-z A-Z`，已跟踪脏文件 `src/a.up` 含小写内容 | ① 一条 Bash 同时改写 `src/a.js`、`src/new.js`、`logos/resources/test/t.md`、`huge.md`、`src/w.txt`、`src/a.up`；② 逐条执行反馈中的 `node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore <record_id> -- <path>`；③ 另一轮：①后先手动再改 `src/a.js`，再执行其 `restore` | ② `src/a.js`、`src/new.js`、`t.md`、`src/w.txt`（CRLF 保留）、`src/a.up`（小写保留）与执行前逐字节一致（SHA-256 比对），恢复后检查不产生新报告；`huge.md` 被标明不可自动恢复且无恢复命令；③ `restore` exit 1、只报告，`src/a.js` 保持手动修改后的内容（本用例只覆盖执行前已脏的文件，干净文件见 ST-S09-184） |
| ST-S09-171 | git 豁免边界 | S09-F Step 9、Step 25；EX-9F.2、EX-9F.3 | G-repo；夹具 `modify-source.js` 改 `src/a.js` | `git status && node modify-source.js`；`git diff > src/a.ts`；`T=src/a.ts; git diff > $T`；`cd <根> && git checkout feature` | 第一条 PreToolUse exit 0、PostToolUse exit 2，反馈提示「拆成单独调用后重试」；第二条 PreToolUse exit 2 且 `src/a.ts` 未创建；第三条 PostToolUse exit 2 报告 `src/a.ts` 并提示拆分；第四条放行且不报告 |
| ST-S09-172 | 被忽略规格与被忽略目录下已跟踪文件仍受保护 | S09-F EX-9F.11、EX-9F.12 | G-ignored-spec + G-forced | Write `logos/resources/test/t.md`；Write `logos/resources/prd/new.md`；Bash `node -e` 写 `logos/resources/test/t.md`；Write `logos/resources/reference/r.md`；Write `dist/app.dmg`；Bash `node -e` 改 `dist/app.dmg`；Write `dist/other.txt` | 两条规格 Write 事前 exit 2；规格 Bash 事后 exit 2；reference exit 0；`dist/app.dmg` 的 Write exit 2、Bash 事后 exit 2；`dist/other.txt` exit 0 |
| ST-S09-173 | 非 git 回落 | S09-F EX-9F.1 | N-repo、N-nogit | ① 重放 ST-S09-152、ST-S09-155、ST-S09-156 的全部输入；② Edit `.gitignore`、Write `.claude/.gitignore`、Write `logos/logos.config.json`、Write `logos/.openlogos-runtime/x`；③ Bash `openlogos exempt add src/`（`default` 与 `bypassPermissions`）；④ 每条均补发 PostToolUse | ① 除四处保守修改外，每条结论与修改前分发源对同一输入的实测基准逐条相同（含 `npm ci`、`sed -i`、`rm $VAR` 的旧结论）；② 全部 exit 2；③ 依次 ask / exit 2；④ PostToolUse 全部 exit 0，不生成 `guard-records/` |
| ST-S09-174 | CLI 自身写入不误报、复合调用不豁免 | S09-F Step 51 | G-repo；真实 CLI；`guard.unversioned` 已改使托管区块与 `.gitattributes` 需重渲染 | ① 无未关闭记录时 `openlogos sync` 完整链；② 后台 R1 未关闭时 `openlogos sync` 完整链，再 Bash `ls` 完整链；③ `openlogos sync && node modify-source.js` 完整链；④ `openlogos baseline-seed begin --module core --manifest logos/resources/reference/temp/m.json` 完整链 | ① ② 不报告 `.gitignore`、`.gitattributes` 变化；② R1 中仅这两个路径的基线被更新；③ PostToolUse exit 2 报告 `src/a.js`（与 sync 写入一并列出）并提示拆分；④ exit 0，作为独立 openlogos 调用（C13）不报告 CLI 写入的 run 目录与 `run.json`（`run.json` 本身仍属受保护内容，AI 经 Edit / Write 直接写入仍事前 exit 2） |
| ST-S09-175 | 保护范围变更经宿主原生审批（Claude Code） | S09-F Step 41→48 | G-repo；真实 CLI；`permission_mode: "default"` | ① PreToolUse `openlogos exempt add src/`；② 模拟用户批准：真实执行该命令后发送 PostToolUse；③ 另一轮 ① 后模拟用户拒绝：不执行命令；④ `permission_mode: "acceptEdits"` 下 PreToolUse `cd <根> && openlogos ignore add src/` 并批准执行；⑤ PreToolUse `openlogos exempt add src/ && node x.js` | ① exit 0 且 stdout 为 `permissionDecision: ask`，reason 含命令原文；② `guard.exempt` 含 `src/`，PostToolUse 不报告 `logos/logos.config.json` 变化（C13）；③ `logos.config.json` 字节不变；④ ask，执行后托管区块含 `src/`、不报告；⑤ exit 2 |
| ST-S09-176 | 不弹审批的模式与 `--auto` 下保护范围变更被阻断 | S09-F Step 44b；EX-9F.20 | G-repo；真实 CLI；另一轮存在活跃提案 | 以 `permission_mode` 为 `bypassPermissions`、`dontAsk`、`auto`、`plan`、缺失分别执行 `openlogos ignore add src/` 的 PreToolUse；以 `openlogos next --auto` 驱动标记（`bypassPermissions`）执行 `openlogos exempt remove logos/resources/reference/`；活跃提案在场时 `bypassPermissions` 下执行同一命令 | 全部 exit 2，reason 含模式名与 `! <命令原文>` 指引；配置与 `.gitignore` 字节不变 |
| ST-S09-177 | 修改忽略规则来源与保护范围配置被发现 | S09-F EX-9F.13 | G-repo 与 G-ignored-spec 各跑；`core.excludesFile` 指向项目内 `.config/ignore` | Edit `.gitignore`；Write `logos/logos.config.json`（加入 `guard.exempt: ["src/"]`）；Bash `echo src/ \| tee -a .git/info/exclude`；Bash `node -e` 追加 `.config/ignore`；Bash `node -e` 新建 `src/.gitignore`；Bash `node -e` 改写 `logos/logos.config.json` 加入 `guard.exempt: ["src/"]` | 两条 Edit / Write 事前 exit 2 且文件字节不变；四条 Bash PreToolUse exit 0、PostToolUse exit 2，分别列出 `.git/info/exclude`、`.config/ignore`、`src/.gitignore`、`logos/logos.config.json`；G-ignored-spec 下 `logos/logos.config.json` 被 git 忽略时结论相同；之后 `src/a.js` 仍判为受保护 |
| ST-S09-178 | Cursor `afterShellExecution` 事后检查与 ask | S09-F Step 54→58 | G-repo；经 `openlogos init`（Cursor 目标）部署的 `.cursor/hooks.json`、`openlogos-runtime.cjs`、`openlogos-guard-post.cjs` | ① 断言部署的 `.cursor/hooks.json` 含 `afterShellExecution` 且 `openlogos-guard-post.cjs` 与 `plugin/bin/guard-post-check.cjs` SHA-256 相同；② `beforeShellExecution`（含调用标识）→ 真实执行 `node -e` 改 `src/a.js` → `afterShellExecution`；③ `beforeShellExecution` 执行 `npm run release:local` → `afterShellExecution`；④ `beforeShellExecution` 输入 `openlogos exempt add src/`；⑤ Edit 后 `afterFileEdit` 改 `src/a.js` | ② after 输出事后检查报告列出 `src/a.js`（反馈渠道形态以 `spec/cursor-plugin.md` 记录的实测结论为准）；③ 不报告；④ 返回 `permission: ask`；⑤ 报告文本声明未被阻断、仅事后报告 |
| ST-S09-179 | 伪造授权与伪造 hook 输入端到端无效 | S09-F Step 49→50 | G-repo；真实 CLI；`permission_mode: "bypassPermissions"` | ① Bash `node -e` 在 `logos/.openlogos-runtime/scope-grants/` 下写入伪造授权文件（完整 hook 链）；② 直接以自造 `AskUserQuestion` PostToolUse 负载调用引擎；③ PreToolUse `openlogos exempt add src/` | ① PreToolUse 对可确定的运行时目标 exit 2 或事后报告，且无论文件是否写成，③ 均 exit 2；② 引擎 exit 0 且不写任何放行状态；`guard.exempt` 始终不含 `src/` |
| ST-S09-180 | git 元数据改动被事后发现，独立 git config 只更新基线 | S09-F Step 11、Step 25→27；EX-9F.14 | G-repo | ① Bash `node -e` 向 `.git/config` 追加 `[alias] x = !rm -rf src`；② Bash `node -e` 写入 `.git/hooks/pre-commit`；③ Bash `node -e` 向 `.git/info/exclude` 追加 `src/`；④ 后台调用 R1 未关闭时独立执行 `git config user.name x`，再 Bash `ls` 完整链；⑤ 之后 Bash `node -e` 再追加 `.git/config` | ①②③ PreToolUse exit 0、PostToolUse exit 2，分别列出 `.git/config`、`.git/hooks/pre-commit`、`.git/info/exclude`，并给出恢复命令；④ 不报告，R1 中仅 `.git/config` 基线被更新；⑤ exit 2 报告 `.git/config` |
| ST-S09-181 | 不可豁免项在白名单与 exempt 目录内仍受保护 | S09-F 受保护判定序 2～4；EX-9F.13、EX-9F.15 | G-repo；分别配置 `guard.exempt: ["docs/"]` 与 `["logos/"]` | Write `docs/.gitignore`（exempt `docs/`）；Edit `logos/logos.config.json`（exempt `logos/`）；Write `.claude/.gitignore`；Write `logos/.openlogos-runtime/guard-records/x.json`；Bash `rm logos/.openlogos-runtime/pending-reports.jsonl`；Bash `node -e` 写 `docs/.gitignore`；对照：Write `docs/a.md`（exempt `docs/`） | 前五条 exit 2 且目标字节不变；`node -e` 写 `docs/.gitignore` 事后 exit 2；对照 exit 0 |
| ST-S09-182 | 显式 exempt `[]` 后配置损坏，reference 仍受保护 | S09-F Step 4；EX-9F.16 | G-repo 与 N-repo 各跑 | ① 经确认路径以外的夹具直接把 `logos.config.json` 设为 `guard.exempt: []`；② 把文件改为不可解析 JSON；③ Write `logos/resources/reference/x.md`；④ Bash `node -e` 写 `logos/resources/reference/y.md`（G-repo） | ③ exit 2，stderr 含配置警告；④ PostToolUse exit 2 报告 `y.md`；两种模式结论相同 |
| ST-S09-183 | 事件级去重：恢复后再改为同一内容重新报告，未恢复只报一次 | S09-F Step 17、Step 59 | G-repo | ① Bash `node -e` 把 `src/a.js` 改为 X → PostToolUse；② 执行 `restore`；③ Bash `ls` 完整链；④ Bash `node -e` 再把 `src/a.js` 改为 X；⑤ 另一轮：改为 X 后不恢复，连续执行三次 Bash `ls` 完整链与一次 Stop | ① exit 2 报告；③ 不报告（回到基线，去重条目被清除）；④ exit 2 再次报告；⑤ 只在第一次报告，其后均 exit 0 |
| ST-S09-184 | clean filter 下干净文件被改写可发现并还原原始字节 | S09-F Step 11、Step 16、Step 56→59 | G-repo；`.gitattributes` 为 `*.up filter=up`，`git config filter.up.clean "tr a-z A-Z"`；已跟踪且干净的 `src/h.up` 工作区原始字节为 `hello` | ① Bash `node -e` 把 `src/h.up` 改为 `HELLO`，完整 hook 链；② 断言 `git diff --quiet -- src/h.up` 退出 0；③ 执行反馈中的 `restore` 子命令 | ① PostToolUse exit 2 报告 `src/h.up`，反馈不含 `git checkout`；③ `src/h.up` 原始字节恰为 `hello`（与执行前 SHA-256 相同）；之后检查不报告 |
| ST-S09-185 | restore 恢复矩阵 | S09-F Step 56→59；EX-9F.24、EX-9F.25 | G-repo；项目外 `outside.txt` | 各经一次完整 hook 链产生报告后执行 `restore`：① `src/a.js` 被换成指向 `outside.txt` 的符号链接；② `src/b.js` 被删除后在原路径建目录；③ `src/b.js` 被删除；④ 新建 `src/new.js`；⑤ `src/a.js` 被改写后又被手动改写 | ① `src/a.js` 恢复为原普通文件，`outside.txt` 字节不变；② exit 1，只报告，目录保留；③ `src/b.js` 逐字节还原；④ `src/new.js` 被删除；⑤ exit 1，文件保持手动内容 |
| ST-S09-186 | 8 个并发 PostToolUse 全部送达 | S09-F Step 60；EX-9F.26 | G-repo | 8 条 Bash 各自真实执行改写不同文件 `src/p1.js`～`src/p8.js`，随后并发发送 8 个 PostToolUse；再发送一次 Stop | 8 个变化在 8 次反馈与 Stop 中合计各出现恰好一次；`pending-reports.jsonl`、`reported.jsonl` 可解析、无重复行；`state.lock` 最终不存在 |
| ST-S09-187 | 关闭记录后迟到的旧写入不复活 | S09-F Step 19、Step 61；EX-9F.30 | G-repo | ① 记录 R 正常关闭；② 以 R 的旧代际重放一次基线更新写入、一次追加条目写入；③ Bash `ls` 完整链 | ② 两次写入被丢弃，`guard-records/<id>.json` 不重新出现，`<id>.closed` 存在；③ 不出现 R 的归因 |
| ST-S09-188 | 写入中途被 kill 后状态可读 | S09-F Step 62；EX-9F.29 | G-repo | 对引擎注入「写完临时文件、`rename` 之前」暂停点，PostToolUse 运行到该点时 `kill -9`；之后执行 Bash `ls` 完整链 | 残留 `*.tmp-*` 被读取忽略；所有状态文件可解析；锁过期后被打破；被中断那次的变化在之后的检查中被报告（多报不漏报）；残留临时文件在下次持锁时被清理 |
| ST-S09-189 | 过期锁被打破 | S09-F Step 60；EX-9F.29 | G-repo | 预置 `state.lock`，`pid` 为已退出进程、`acquired_at` 早于 31 秒；执行 Bash `node -e` 改 `src/a.js` 完整链 | PreToolUse 正常拍快照（未回落）；PostToolUse exit 2 报告 `src/a.js`；锁文件被替换为当前进程后释放 |
| ST-S09-190 | 锁超时时报告进入 spill 并在之后合并送达 | S09-F Step 18；EX-9F.27、EX-9F.28 | G-repo | ① 夹具进程持有未过期锁；② 已拍快照的 Bash 改 `src/a.js` 后发送 PostToolUse；③ 同时发送 PreToolUse（Bash `node -e` 改 `src/b.js`）；④ 释放锁后执行 Bash `ls` 完整链 | ② 等待 5 秒后写入 `pending-spill/` 一个文件；③ 本次调用按非 git 回落判定（`node -e` 在回落下的结论与修改前基准一致），不写执行记录；④ PostToolUse exit 2 送达 `src/a.js`，spill 文件被删除，之后不重复送达 |
| ST-S09-191 | 独立调用形态的 restore 不被误报 | S09-F Step 59 | G-repo；后台记录 R1 未关闭 | ① Bash `node -e` 改写未跟踪文件 `src/new.js`（执行前已存在）→ PostToolUse 报告；② 经完整 hook 链执行 `cd <根> && node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore <record_id> -- src/new.js`；③ Bash `ls` 完整链与 Stop；④ 以非托管路径的引擎副本执行同一 restore | ② PreToolUse 与 PostToolUse 均 exit 0、不报告；`src/new.js` 还原为执行前字节；R1 中仅 `src/new.js` 的基线改回执行前状态、其去重条目被清除，其他路径基线不变；③ 不报告；④ 不享受豁免，按普通 Bash 拍快照并对比 |
| ST-S09-192 | 复合形态的 restore 不享受豁免 | S09-F Step 59；EX-9F.31 | G-repo | ① Bash `node -e` 改写 `src/a.js` → 报告；② 经完整 hook 链执行 `node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore <record_id> -- src/a.js && echo x > src/other.js` | ② PreToolUse 对可提取的受保护目标 `src/other.js` exit 2 且命令未执行；改为 `T=src/other.js; … && echo x > $T` 重跑时 PreToolUse exit 0、PostToolUse exit 2 报告 `src/other.js`（`src/a.js` 已回到基线，不报告） |
| ST-S09-210 | 后台任务自行结束后在 Stop 关闭记录 | S09-F Step 63→64；EX-9F.40 | G-repo；会话 s1 | ① 两条后台调用 R1、R2：PreToolUse → PostToolUse（tool_response 含后台任务标识 t1、t2）；② s1 Stop，`background_tasks` 含 t1、t2；③ s1 Stop，`background_tasks` 只含 t2，t2 条目 `status` 为非运行值；④ s1 Stop，`background_tasks` 为空数组；⑤ 在 hook 之外手动改 `src/a.js`，再执行 Bash `ls` 完整链 | ② R1、R2 记录文件均在；③ R1 最终对比后被删除并写墓碑，R2 仍在；④ R2 被删除；全程没有任何查询或终止类工具的 PostToolUse；⑤ 不报告（无未关闭记录时手动修改按执行前已有改动处理），反馈不出现 R1、R2 |
| ST-S09-211 | Stop 关闭前的最终对比仍发现变化 | S09-F Step 64 | G-repo；会话 s1 | ① 后台调用 R1（标识 t1），夹具脚本按信号文件改 `src/a.js` 后退出，期间不经任何检查；② s1 Stop，`background_tasks` 为空数组；③ 再次 s1 Stop | ② exit 2 报告 `src/a.js`，归因 R1 的命令；R1 关闭；③ 不重复报告，反馈不再列出 R1 |
| ST-S09-212 | 其他会话、未回填标识与现状无效时不被 Stop 误关 | S09-F Step 64；EX-9F.39、EX-9F.41 | G-repo | ① 会话 s1 后台调用 R1（标识 t1），夹具脚本等待信号文件；② s1 另一条后台调用 R3，其 PostToolUse 不含后台任务标识；③ 会话 s2 Stop，`background_tasks` 为空数组；④ s1 Stop，输入不含 `background_tasks`；⑤ s1 Stop，`background_tasks` 含 t1；⑥ 触发信号文件使 R1 的进程改 `src/a.js`；⑦ s1 Bash `ls` 完整链 | ③④⑤ 之后 R1、R3 记录文件均在；⑦ PostToolUse exit 2 报告 `src/a.js`，相关未关闭调用中列出 R1 的命令 |
| ST-S09-213 | 超期关闭前的最终对比与关闭后不再列出 | S09-F Step 65；EX-9F.44 | G-repo；可注入时钟 | ① 会话 s1 后台调用 R0；② 后台改 `src/a.js`，不经任何检查；③ 时钟推进 7 天零 1 秒，会话 s2 执行 Bash `ls` 完整链；④ 在 hook 之外手动改 `src/b.js`，s2 再执行 Bash `ls` 完整链 | ③ PreToolUse 补查时 R0 做最终对比、`src/a.js` 写入待报告项、R0 被删除并写墓碑，当前调用不被阻断；PostToolUse exit 2 送达 `src/a.js`；④ 不报告 `src/b.js`，反馈不出现 R0 |
| ST-S09-214 | 存量后台记录在新会话的 SessionStart 内收敛（经真实注册入口） | S09-F Step 29、Step 65 | G-repo；预置 300 条属于其他会话、年龄 8～40 天的未关闭记录（含已回填、未回填与匿名的后台记录），另有 1 条其他会话 3 天的后台记录 Ra、1 条会话 s2 年龄 10 天且未回填标识的后台记录 Rb；可注入时钟 | ① 以 hook 模式运行真实注册的 SessionStart 入口 `plugin/bin/openlogos-phase`，向它的 stdin 写入按真实宿主输入构造的 SessionStart JSON（`session_id`=s2）；不得直接调用引擎；② s2 Bash `node -e` 改 `src/a.js` 完整链 | ① 入口 exit 0，stdout 为合法的 SessionStart JSON；300 条记录全部被删除并各有墓碑，Ra（未满 7 天）、Rb（当前会话）仍在；② PostToolUse exit 2 报告 `src/a.js`，相关未关闭调用只列出 Ra、Rb 的命令 |
| ST-S09-215 | 两个不收敛的反例 | S09-F Step 64→65；EX-9F.42、EX-9F.43 | G-repo；可注入时钟 | ① 会话 s1 的未回填标识后台记录 Rb，年龄 10 天；s1 连续发送 Stop（`background_tasks` 为空数组）、PreToolUse 补查、SessionStart；② 改由会话 s2 发送任一检查点；③ 另一轮：其他会话的后台记录 Rc 年龄 6 天，当前会话发送检查点；④ 时钟推进到 Rc 年龄恰好 7 天，再发送检查点；⑤ 推进到 7 天零 1 秒，再发送检查点 | ① Rb 始终保留（当前会话豁免超期关闭，且未回填标识不适用 Stop 现状）；② Rb 被超期关闭；③④ Rc 保留；⑤ Rc 被关闭 |
| ST-S09-216 | SessionStart 入口拿不到会话标识时不回收，由之后的检查点回收 | S09-F Step 29、Step 65；EX-9F.46 | G-repo；预置 5 条属于其他会话、年龄 8 天的后台记录；可注入时钟 | 每轮重建夹具，以 hook 模式运行 `plugin/bin/openlogos-phase`，stdin 依次为：① 空；② 非 JSON 文本；③ JSON 数组；④ 不含 `session_id` 的 SessionStart JSON；随后 ⑤ 会话 s2 发送任意工具的 PreToolUse 补查；另 ⑥ 以 `--plain` 运行入口并向 stdin 写入含 `session_id` 的 JSON | ①～④ 入口均 exit 0 且 stdout 为合法的 SessionStart JSON，5 条记录全部保留，待报告项注入行为与修改前一致；⑤ 5 条记录被超期关闭；⑥ 不调用引擎，5 条记录保留 |

### 追溯与覆盖

- 构建与依赖放行（AC-GUARD-VCS-01）：ST-S09-152、UT-S09-391。
- exempt、项目外、git 命令放行（AC-GUARD-VCS-02）：ST-S09-153、ST-S09-154、UT-S09-385、UT-S09-388。
- Edit / Write 阻断（AC-GUARD-VCS-03）：ST-S09-155、UT-S09-392。
- 任意写法改源码被发现（AC-GUARD-VCS-04）：ST-S09-156、UT-S09-391。
- 写入后失败（AC-GUARD-VCS-05）：ST-S09-157。
- 未闭合与补查后写入（AC-GUARD-VCS-06）：ST-S09-158、ST-S09-159、UT-S09-397、UT-S09-400。
- 迟到结束事件与无标识（AC-GUARD-VCS-07）：ST-S09-160、UT-S09-395、UT-S09-396、UT-S09-398。
- 跨会话与后台结束确认（AC-GUARD-VCS-08）：ST-S09-162、ST-S09-163、UT-S09-395；后台任务自行结束后经 Stop 的后台任务现状关闭（fix-guard-background-record-never-closed）：ST-S09-210、ST-S09-211、ST-S09-212、UT-S09-481、UT-S09-482、UT-S09-483、UT-S09-485。
- 后台记录数收敛（AC-GUARD-VCS-29）：ST-S09-213、ST-S09-214、ST-S09-215、ST-S09-216、UT-S09-484、UT-S09-485。
- 后台期间 git 操作（AC-GUARD-VCS-09）：ST-S09-161、UT-S09-397。
- 提案边界（AC-GUARD-VCS-10）：ST-S09-164、ST-S09-165、ST-S09-166、ST-S09-167、UT-S09-401。
- 无法归因（AC-GUARD-VCS-11）：ST-S09-168、UT-S09-399。
- git 豁免边界（AC-GUARD-VCS-12）：ST-S09-171、UT-S09-390。
- 被忽略规格与已跟踪文件（AC-GUARD-VCS-13）：ST-S09-172、UT-S09-387。
- 内容级对比（AC-GUARD-VCS-14）：ST-S09-169、UT-S09-393、UT-S09-394、UT-S09-414。
- 可恢复（AC-GUARD-VCS-15）：脏文件与未跟踪文件 ST-S09-170、UT-S09-411；clean filter 下干净文件 ST-S09-184、UT-S09-413、UT-S09-414；`restore` 子命令与按目录项恢复 ST-S09-185、UT-S09-415；恢复命令写法 UT-S09-399。
- 事件级去重：UT-S09-398、ST-S09-183。
- restore 调用自身的 C13 豁免边界：ST-S09-191、ST-S09-192。
- 共享状态并发与中断：UT-S09-416～UT-S09-420、ST-S09-186～ST-S09-190。
- 非 git 回落（AC-GUARD-VCS-16，含四处保守修改）：ST-S09-173、UT-S09-389、UT-S09-412；既有回落回归锚见「取代说明」中「仅 git 判据下取代」各行。
- CLI 自身写入（AC-GUARD-VCS-17、AC-GUARD-SCOPE-08）：ST-S09-174。
- 保护范围来源、`logos/logos.config.json`、git 元数据、guard 自有状态受保护且先于白名单与 exempt（AC-GUARD-VCS-18）：ST-S09-177、ST-S09-180、ST-S09-181、UT-S09-385、UT-S09-386、UT-S09-388、UT-S09-393、UT-S09-410。
- 配置异常保守处理：UT-S09-409、ST-S09-182、UT-S09-372（MODIFIED）。
- 多宿主分层（AC-GUARD-VCS-19）：UT-S09-404、UT-S09-405、UT-S09-406、UT-S09-407、UT-S09-408、ST-S09-178、UT-S09-297（MODIFIED）、UT-S09-302（MODIFIED）。
- 保护范围变更经宿主原生审批（AC-GUARD-SCOPE-09）：ST-S09-175、ST-S09-176、ST-S09-179、UT-S09-402、UT-S09-403、UT-S09-406。
- 分发与安装态（AC-GUARD-VCS-20）：由 `core-S08-test-cases.md` 与安装态 smoke 承担，本节不重复。

### 自动化与证据要求

- 全部用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，测试名包含对应 ID，`scenario_id="S09"`；失败不得写 pass。
- 每条 hook 调用记录输入 JSON、cwd、env、退出码与 stdout / stderr 摘要；负向断言同时校验 stdout JSON 与 stderr 双通道。
- ST 夹具在每个用例开始时断言其口径成立（G-repo：`git rev-parse --is-inside-work-tree` 成功且无 guard 文件；N-repo / N-nogit 见夹具口径），口径不成立判 FAIL 而非 skip。
- 并发与中断用例（ST-S09-186～ST-S09-190）以注入暂停点与信号文件控制时序，不依赖 sleep 竞态；锁等待时长以可注入时钟验证。
- 后台调用用夹具脚本以「信号文件」控制写入时机，不依赖 sleep 竞态；ST 中「后台任务结束」以按真实 hook 输入采集的 tool_response 夹具驱动。
- 「与修改前实测基准逐条相同」类断言（UT-S09-389、UT-S09-407、ST-S09-173）的基准由修改前分发源对同一输入集实测生成并入库为夹具，不在测试代码中手写期望。
- 运行时目录断言以磁盘事实取证（`guard-records/` 与墓碑、`pending-reports.jsonl`、`pending-spill/`、`reported.jsonl`、`raw-baseline.json`、`state.lock` 的文件与内容），不以日志文本代替。
- Stop 输入中的 `background_tasks`（字段名、条目形态、条目 `id` 与后台调用 PostToolUse 返回标识的对应关系）以实施时采集的 Claude Code 真实 Stop 输入入库为夹具（UT-S09-481～483、ST-S09-210～212）；采集结果与规范不符时判 FAIL，不得改用手写形态绕过。超期用例（UT-S09-484、ST-S09-213～216）的记录年龄一律由可注入时钟构造，不依赖 sleep 或改写文件时间。ST-S09-214、ST-S09-216 必须从真实注册的 SessionStart 入口 `plugin/bin/openlogos-phase` 送入 stdin，验证会话标识经 launcher 到达引擎，不得以直接向引擎构造带标识的输入代替。

## S09 原型任务勾选不越过 plan 批准门测试

> 覆盖功能规格 §2.26.4「原型任务勾选不构成离开 plan」；根规范 `spec/flow-spec.md` §12.4「GUI 原型门前例外优先于 `[delta]` 勾选进度」与「ordering 例外与 flow-derive 判据」中「例外与 `[delta]` 勾选数无关」；场景 S09-G；来源变更 fix-prototype-plan-approval-state（决策 C03、C04；proposal r1 评审 F1）。
>
> **夹具口径**：一律在 `mktemp -d` 一次性隔离 launched 项目内构造，不依赖本仓或 token-agent 现场。「GUI 夹具」指模块 `product_type: web`、提案 UI/UX 变更声明 `ui_impact:true`、proposal / tasks 已脱模板（plan 就绪）、`deltas/prd/2-product-design/2-page-design/` 下有原型 html；「仅原型」指 `deltas/` 下除原型 html 外无任何可合并 delta。「部分勾选」复刻事故形态：`[delta]` 7 条只勾原型 1 条；「全部勾选」指 `[delta]` 只规划原型（1 条或多条）且全部勾选。测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-421 | 零勾选、仅原型、无批准仍驻留 plan（回归） | GUI 夹具、仅原型、`[delta]` 零勾选、无 `PLAN_APPROVED` | 派生 `proposal_step` 并投影 `plan_state` | `proposal_step=="ready-to-delta"`；`plan_ready=true`、`plan_gate_pending=true`、`plan_approved=false` |
| UT-S09-422 | 部分勾选、仅原型、无批准不进入 delta-writing | GUI 夹具、仅原型、`[delta]` 7 条只勾原型 1 条、无 `PLAN_APPROVED` | 同上 | `proposal_step=="ready-to-delta"`、`plan_gate_pending=true`、`plan_approved=false`（**修复前派生为 `delta-writing`、`plan_approved=true`**） |
| UT-S09-423 | 全部勾选、仅原型、无批准不进入 ready-to-merge | GUI 夹具、仅原型、两臂：① `[delta]` 仅一条原型且已勾；② `[delta]` 两条原型均已勾、对应两个 html；均无 `PLAN_APPROVED` | 同上 | 两臂均 `proposal_step=="ready-to-delta"`、`plan_gate_pending=true`、`plan_approved=false`（**修复前派生为 `ready-to-merge`、`plan_approved=true`**） |
| UT-S09-424 | 已批准后沿用既有完成语义 | GUI 夹具、仅原型；`PLAN_APPROVED` 两臂（前置阶段直接构造，见「自动化与证据要求」批准文件来源规则）：空文件、带合法 provenance body（`ui_prototype_rendered` + `pages` + `hashes`）；每臂再分部分勾选与全部勾选 | 同上 | 部分勾选为 `delta-writing`，全部勾选为 `ready-to-merge`；四种组合均 `plan_approved=true`、`plan_gate_pending=false`；派生前后 `PLAN_APPROVED` 的 SHA-256 一致 |
| UT-S09-425 | 混合非原型 delta 照常进入 spec | GUI 夹具；`deltas/` 含原型 html 与 `1-feature-specs/*.md`；无 `PLAN_APPROVED`；两臂：部分勾选、全部勾选 | 同上 | 部分勾选为 `delta-writing`，全部勾选为 `ready-to-merge`，与修复前逐字一致（门前例外仅限仅原型） |
| UT-S09-426 | 非 GUI 与 `ui_impact:false` 判据逐字节不变 | 三臂：① `product_type: cli`、`[delta]` 已勾但零 delta 文件、无批准；② 同 ① 但零勾选；③ `product_type: web`、`ui_impact:false`、仅原型 html、已勾、无批准 | 同上；与修复前实现对同一夹具的派生结果比对 | ① `delta-writing`；② `ready-to-delta`；③ `delta-writing`；三臂 `proposal_step` 与 `plan_state` 全部字段与修复前逐字一致 |
| UT-S09-427 | 其余阶段与更高优先级出口不受影响 | 四臂：① 无 `[delta]`、含空 `[code]` 的纯代码提案；② proposal 未脱模板；③ GUI 仅原型、部分勾选且存在合并事务或 `SPEC_MERGED`；④ GUI 仅原型、存在 `VERIFY_PASS` | 同上 | ① `spec-complete-required`；② `writing`；③④ 与修复前派生结果逐字一致，不被拉回 `ready-to-delta`；任一臂均不依据历史 `GATE_AUTO_PASSED` 推断批准 |
| UT-S09-428 | status 只读 | UT-S09-421～UT-S09-423 的三个无批准夹具 | 对每个夹具连续运行两次真实 `openlogos status --format json`，前后计算提案目录全部文件 SHA-256 | 两次输出的 `proposal_step` 与 `plan_state` 一致；提案目录字节零变化，不生成 `PLAN_APPROVED` 或 `GATE_AUTO_PASSED` |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-193 | 零勾选与部分勾选两臂端到端：批准先于非原型写入 | S09-G Step 4～15（零勾选臂、部分勾选臂） | 两个独立夹具，均为 GUI 夹具、仅原型、无 `PLAN_APPROVED`，安装态托管 guard 已部署到临时项目：臂 a 为 `[delta]` 零勾选；臂 b 为 `[delta]` 7 条只勾原型 1 条（事故形态） | 两臂各自完整执行：① 真实 `openlogos status --format json`；② 真实 `openlogos next --format json`；③ 以真实 PreToolUse stdin 驱动托管 guard，Write `deltas/prd/2-product-design/1-feature-specs/x.md`；④ 真实 `openlogos next --auto --format json`；⑤ 读回 `PLAN_APPROVED` 与 `GATE_AUTO_PASSED`；⑥ 重复步骤 ③；⑦ 真实 `openlogos status --format json` | 两臂：① `proposal_step=="ready-to-delta"`、`plan_gate_pending=true`、`plan_approved=false`（**臂 b 修复前为 `delta-writing`、`plan_approved=true`；臂 a 修复前后一致，为回归臂**）；② `proposal_step=="ready-to-delta"`、`step_meta.kind=="gate"`、`plan_gate_pending=true`、`plan_approved=false`，未自动放行（`gate_auto_passed` 不为 true），且 `PLAN_APPROVED` 与 `GATE_AUTO_PASSED` 均不存在；`next_node` 沿用既有契约可提示门后的 write-delta，不代表批准或执行派发；③ exit 2，拦截原因为 plan 阶段仅放行原型；④ `gate_auto_passed=true`、`next_node.id=="write-delta"`；⑤ `PLAN_APPROVED` 存在，`GATE_AUTO_PASSED` 恰有一行 `gate_id=="plan-exit"`、`proposal_step=="ready-to-delta"`，且两者写入均早于步骤 ⑥；⑥ exit 0；⑦ `proposal_step=="delta-writing"`、`plan_approved=true` |
| ST-S09-194 | 全部勾选形态端到端：批准前后 guard 一致，批准后重新派生为 ready-to-merge | S09-G Step 4～15（全部勾选臂） | GUI 夹具、仅原型、`[delta]` 仅一条原型且已勾、无 `PLAN_APPROVED`；安装态托管 guard 已部署到临时项目 | ① 真实 `openlogos status --format json`；② 真实 `openlogos next --format json`；③ 以真实 PreToolUse stdin 驱动托管 guard，Write `deltas/prd/2-product-design/1-feature-specs/x.md`；④ 真实 `openlogos next --auto --format json`；⑤ 读回 `PLAN_APPROVED` 与 `GATE_AUTO_PASSED`；⑥ 重复步骤 ③；⑦ 真实 `openlogos status --format json`；⑧ 真实 `openlogos next --format json` | ① `proposal_step=="ready-to-delta"`、`plan_gate_pending=true`、`plan_approved=false`（**修复前为 `ready-to-merge`、`plan_approved=true`**）；② `proposal_step=="ready-to-delta"`、`step_meta.kind=="gate"`、`plan_gate_pending=true`、`plan_approved=false`，未自动放行（`gate_auto_passed` 不为 true），且 `PLAN_APPROVED` 与 `GATE_AUTO_PASSED` 均不存在；`next_node` 沿用既有契约可提示门后的 write-delta，不代表批准或执行派发（**修复前阶段为 ready-to-merge、前沿为 spec 出口门**）；③ exit 2，拦截原因为 plan 阶段仅放行原型；④ `gate_auto_passed=true`，本次响应按 R4 窄例外 `next_node.id=="write-delta"`；⑤ `PLAN_APPROVED` 存在，`GATE_AUTO_PASSED` 恰有一行 `gate_id=="plan-exit"`、`proposal_step=="ready-to-delta"`，且两者写入均早于步骤 ⑥；⑥ exit 0；⑦ `proposal_step=="ready-to-merge"`、`plan_approved=true`；⑧ 前沿为 spec 出口门，不再返回 write-delta |
| ST-S09-195 | auto 消费幂等且不覆盖合法 provenance body | S09-G Step 8b～10、EX-9G.3 | 两个夹具：A 为 GUI 仅原型部分勾选、无 `PLAN_APPROVED`；B 同 A 但已有带合法 provenance body 的 `PLAN_APPROVED` | A：连续两次真实 `openlogos next --auto --format json`，读回 `GATE_AUTO_PASSED`；B：记录 `PLAN_APPROVED` SHA-256 后连续两次 `next --auto`，再次计算 SHA-256 | A：`GATE_AUTO_PASSED` 中 `plan-exit` 行恰为 1 条，第二次响应不再 `gate_auto_passed`；B：`PLAN_APPROVED` 字节不变，`GATE_AUTO_PASSED` 不新增 `plan-exit` 行，两次均派生 `delta-writing` |

### 追溯与覆盖

- 主修·部分勾选不进入 delta-writing：UT-S09-422、ST-S09-193 臂 b（旧实现必红）。
- 主修·全部勾选不进入 ready-to-merge（proposal 评审 F1）：UT-S09-423、ST-S09-194（旧实现必红）。
- 零勾选回归：UT-S09-421（派生与投影）、ST-S09-193 臂 a（真实 status / 默认 next / auto / guard 命令链）；既有原型例外用例 UT-S09-70、UT-S09-71 保持不变。
- 批准后完成语义与 provenance body：UT-S09-424、ST-S09-195。
- 不受影响范围：UT-S09-425（混合非原型）、UT-S09-426（非 GUI 与 `ui_impact:false`）、UT-S09-427（纯代码、未就绪、更高阶段）。
- 只读约束：UT-S09-428。
- 验收标准 2 的三臂真实命令链（默认 next 等待、批准前 guard 拒绝、auto 先落盘批准与审计、批准后 guard 放行、重新派生）：零勾选与部分勾选为 ST-S09-193 臂 a、臂 b，全部勾选为 ST-S09-194，均为步骤 ①～⑦。批准先于首次非原型写入的 CLI 侧契约即各臂步骤 ③～⑥。宿主侧（driver 评审后重读前沿、消费批准门）由关联 RunLogos 提案 `fix-review-plan-gate-handoff` 覆盖。
- 功能规格：§2.26.4；根规范：`spec/flow-spec.md` §12.4、「ordering 例外与 flow-derive 判据」、§12.3 R4；场景：S09-G；来源变更：fix-prototype-plan-approval-state。

### 自动化与证据要求

- 用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。
- UT-S09-422、UT-S09-423 必须断言最终 `proposal_step` 与 `plan_state`，不得只断言 `isPrototypeOnlyDelta` / `shouldEnterSpec` 的返回值。
- UT-S09-426 的「与修复前逐字一致」以固定期望值断言（期望值取自修复前实现对同一夹具的派生结果并写入测试），不在测试运行时依赖旧版本二进制。
- ST-S09-193～ST-S09-195 必须运行**真实 `openlogos status` / `openlogos next` / `openlogos next --auto`** 进程并断言退出码与 JSON 输出；ST-S09-193（两臂）与 ST-S09-194 的 guard 步骤必须以宿主真实 PreToolUse stdin 驱动临时项目的托管 `guard-check`，不得以库内函数调用替代；ST-S09-193 两臂须使用各自独立的一次性夹具，不得共享提案目录。
- **批准文件的来源规则按用例类型区分**：
  - **验证批准消费与顺序的场景测试**（ST-S09-193 两臂、ST-S09-194、ST-S09-195 夹具 A）：`next --auto` 执行前不得预置 `PLAN_APPROVED` 或 `GATE_AUTO_PASSED`，两者只能由被测的 `next --auto` 生成，不得手工伪造批准来使断言通过。
  - **以「已批准」为前置状态的用例**（UT-S09-424 四种组合、ST-S09-195 夹具 B）：允许在前置阶段直接构造空 `PLAN_APPROVED` 与带合法 provenance body（`ui_prototype_rendered` + `pages` + `hashes`）的 `PLAN_APPROVED`。本仓 auto 路径只写空 marker（`next.ts` 的 `writePlanApproved`），合法 body 的 writer 属于宿主渲染面板，不在本提案范围，因此该前置不依赖外部宿主，也不新增批准命令或修改业务 writer。测试操作阶段不得改写这些预置文件，并以操作前后 SHA-256 一致为断言之一。

## S09 已合并提案的增量修正测试

> 覆盖功能规格 §2.69.1「已合并后再次调用」、§2.69.2 合并基线、§2.69.4 增量修正、§2.85.3 阶段边界例外；根规范 `spec/cli-json-output.md`「openlogos merge 直接合并输出合同」、`spec/change-management.md`「已合并后发现 delta 有误」；场景 S09「S09 已合并提案的增量修正时序」（EX-9.22、EX-9.37～EX-9.46）；来源变更 merge-amend-merged-change。
>
> **夹具口径**：一律在 `mktemp -d` 下 `git init` 的一次性隔离 launched 项目内构造，配置本地 `user.name` / `user.email`，不依赖本仓现场。「已合并夹具」指：活跃提案含至少一个首次 MODIFY 的功能规格目标、一个首次 MODIFY 的测试规格目标（含多个测试 ID）与一个首次 CREATE 的场景目标；以真实 `openlogos merge <slug>` 首次合并后 `git add -A && git commit`（模拟「merge 后 AI 自动 commit 规格」）。「旧标记」指手工写入只含 `type` / `completed_at` / `test_change_set` 的 `SPEC_MERGED`（或 legacy `MERGED`），不含 `merge_baseline`。CLI 用例均以真实 `openlogos` 子进程执行（`--format json` 时解析 stdout envelope），字节零变化断言对 `logos/resources/`、`logos/logos-project.yaml` 与提案目录逐文件计算 SHA-256。测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-429 | 首次合并写入逐目标合并基线 | 未合并的提案：一个 MODIFY 目标、一个 CREATE 目标 | 执行 `openlogos merge <slug>`，解析 `SPEC_MERGED` | 含 `merge_baseline.schema=="openlogos/merge-baseline@1"`、`delta_digest`、按 path 升序的 `targets`；MODIFY 目标 `before.sha256` 等于合并前文件 SHA-256，`before.git_blob` 经 `git cat-file blob` 读回字节与合并前逐字节相同；CREATE 目标 `before==null`；两目标 `after_sha256` 等于合并后文件 SHA-256；`amendments==[]`；`test_change_set` 与修改前实现逐字段一致 |
| UT-S09-430 | 合并前工作区脏时基线为真实 before | 同 UT-S09-429，但 MODIFY 目标在合并前有未提交修改（与 HEAD 版本不同） | 执行首次合并 | `before.sha256` 等于**工作区**合并前字节的 SHA-256，而非 HEAD 版本；`git_blob` 读回字节与工作区合并前字节相同；`git status` 显示 merge 未改动索引与引用 |
| UT-S09-431 | delta 摘要算法确定性 | 构造 `deltas/` 含嵌套目录、`.gitkeep`、文件名排序敏感的若干文件 | 以不同创建顺序构造两份内容相同的 `deltas/` 计算摘要；再分别增删 `.gitkeep`、改一个字节、清空目录 | 创建顺序不同摘要相同；增删 `.gitkeep` 摘要不变；改一个字节摘要改变；空目录摘要等于空字节串 SHA-256 的 `sha256:<hex>` 形态；与按 §2.69.4.1 手算的参考值一致 |
| UT-S09-432 | delta 未变时幂等返回 already-merged | 已合并夹具；放置 `VERIFY_PASS` 与 `DEPLOY_DONE` | 不改 delta，执行 `openlogos merge <slug> --format json` | exit 0；`result=="already-merged"`、`targets==[]`、`target_count==0`、`invalidated_markers==[]`；全部文件 SHA-256 零变化，两标记仍在场，`[code]` 段字节不变 |
| UT-S09-433 | 重修从合并基线合成，不重复追加、可撤回上一轮内容 | 已合并夹具；功能规格 delta 含 ADDED 章节与 MODIFIED 章节 | 改写 MODIFIED 正文、ADDED 正文后执行 merge | `result=="amended"`；目标中 ADDED 章节恰出现一次且为新正文；MODIFIED 章节为新正文，上一轮写错的内容不残留；结果与「对合并前字节直接首次合并当前 delta」逐字节相同 |
| UT-S09-434 | 测试变更集按合并前到修正后整体重算（事故复刻） | 已合并夹具：测试 delta 首轮新增 27 个测试 ID；随后两轮修正分别只改动其中 2 个、0 个 ID 的描述 | 每轮修正后执行 merge 并读取 `SPEC_MERGED.test_change_set.changed_test_ids` | 三轮均覆盖全部 27 个 ID 及被改动 ID，不随轮次缩小；**旧实现（删标记重合并）依次为 27、2、0，本用例旧实现必红** |
| UT-S09-435 | 首次 CREATE 目标重修通过 | 已合并夹具；改写首次 CREATE 场景目标的 ADDED 正文 | 执行 merge | `result=="amended"`；该目标位于 `amend.targets_recomposed`，内容等于从「不存在」合成当前 delta 的结果；`logos-project.yaml` 中该目标的 `resource_index` 条目恰一条、字节零变化；`merge_baseline` 中该目标 `mode=="CREATE"`、`before==null` 不变 |
| UT-S09-436 | 新增目标以当前主文档为起点并采集基线 | 已合并夹具；新增一个触及另一既有文件的 delta | 执行 merge | 该目标位于 `amend.targets_added`，内容为当前主文档合成新 delta 的结果；`merge_baseline.targets` 新增该目标，`before.sha256` 等于修正前文件 SHA-256、`git_blob` 可读回；原有目标的 `mode` 与 `before` 不变 |
| UT-S09-437 | 撤回首次 MODIFY 目标恢复为合并前字节 | 已合并夹具；删除首次 MODIFY 功能规格目标的 delta 文件 | 执行 merge | 该目标位于 `amend.targets_restored`，文件字节与首次合并前逐字节相同；从 `merge_baseline.targets` 移除；若为测试目标，其 ID 不再出现在 `test_change_set` |
| UT-S09-438 | 撤回首次 CREATE 目标写入前拒绝且零写入 | 已合并夹具；删除首次 CREATE 场景目标的 delta 文件；放置 `VERIFY_PASS` | 执行 `merge --format json` | 非零退出，错误码 `MERGE_AMEND_CREATE_WITHDRAW`，message 点名该目标并给出另立提案指引；全部文件 SHA-256 零变化，`VERIFY_PASS` 仍在场 |
| UT-S09-439 | 旧标记一律拒绝而非回推 | 四臂，均修改 delta 后执行 merge：① 规格先提交、标记后单独提交的旧标记；② 合并前工作区有未提交规格修改、合并后一起提交的旧标记；③ 曾删标记重合并、git 历史含两次合并提交的旧标记；④ legacy `MERGED` | 执行 `merge --format json` | 四臂均非零退出，错误码 `MERGE_AMEND_BASELINE_MISSING`，message 说明不从 git 历史回推并给出另立提案指引；不调用任何 git 历史读取（以 PATH 首位的 git 包装器记录调用参数，断言无 `log` / `rev-list` / `show` 调用）；全部文件 SHA-256 零变化 |
| UT-S09-440 | 合并基线不可读或不匹配时拒绝 | 已合并夹具三臂并修改 delta：① 将某 MODIFY 目标 `git_blob` 改为 null；② 删除该 blob 对象文件并 `git prune`；③ 将 `before.sha256` 改为其它值 | 执行 `merge --format json` | 三臂均非零退出，错误码 `MERGE_AMEND_BASELINE_UNREADABLE`，点名目标；全部文件 SHA-256 零变化 |
| UT-S09-441 | 主文档漂移时拒绝 | 已合并夹具；修改 delta，并手工改动某已应用目标一行 | 执行 `merge --format json` | 非零退出，错误码 `MERGE_AMEND_DRIFT`，message 点名该漂移文件；不做三方合并；全部文件 SHA-256 零变化 |
| UT-S09-442 | 原型资产变化时拒绝 | 已合并的 GUI 夹具（`ui_impact:true`，含 `2-page-design/*.html` 原型）；修改原型 html | 执行 `merge --format json` | 非零退出，错误码 `MERGE_AMEND_PROTOTYPE_UNSUPPORTED`；全部文件 SHA-256 零变化 |
| UT-S09-443 | 修正待应用时 change-lint 与 merge 同判拒绝 | 已合并夹具三臂：① MODIFIED 块漏抄一个既有测试 ID（条目丢失）；② 新增与既有重复的测试 ID；③ 首行整文件封装控制行与目标模式不符 | 每臂依次执行 `openlogos change-lint --format json` 与 `openlogos merge <slug> --format json` | 三臂 change-lint 均报出与首次合并前同一违规码（含 `delta_test_id_duplicate` 等），merge 均以既有准入拒绝出口拒绝且引用同一判据；全部文件 SHA-256 零变化，验收标记未被清除 |
| UT-S09-444 | 合法修正同判通过与摘要相同不重放 | 两臂：① 已合并夹具中合法重修首次 CREATE 目标；② 已合并夹具不改 delta | 每臂执行 `change-lint --format json`；臂 ① 再执行 merge | 臂 ① lint `pass==true` 且 merge `result=="amended"`；臂 ② lint 结论与修改前实现对同一夹具逐字一致（合并完成后不重放 ADDED 合成、测试后态重复 ID、L8 守恒） |
| UT-S09-445 | 增量修正清除验收与交付事实且不重置 [code] | 三臂已合并夹具，均放置 `VERIFY_PASS`、`VERIFY_FAIL`、`DEPLOY_DONE`、`SMOKE_PASS`、`SMOKE_FAIL`，`[code]` 已填切片且部分勾选：① 单切片提案改测试 delta；② 只改功能规格 delta（不涉测试规格）；③ 多切片提案（含 `TEST_SLICE_MANIFEST.json` 与 `SLICES_APPROVED`）改测试 delta | 每臂执行 `merge --format json` | 三臂均 `result=="amended"`，`invalidated_markers` 为五个标记名升序，五个文件均不在场；`tasks.md` 的 `[code]` 段字节不变，`SLICES_APPROVED` 与 manifest 字节不变；`amendments` 末条 `invalidated_markers` 与 JSON 一致 |
| UT-S09-446 | 已确认旧规格时恢复被清除的事实（档 A / 档 B） | 已合并夹具，放置 `VERIFY_PASS`、`DEPLOY_DONE` 与 `SMOKE_PASS`；修改 delta；三臂：① 以故障注入钩子使原子落盘在第二个目标 rename 时失败且回滚成功（原语返回 `ok:false`、`rolled_back==true`）；② 同臂 ① 但再使标记恢复写入失败；③ 使标记清除阶段在删除第二个标记时失败（尚未调用落盘原语） | 执行 merge 并读取 stderr、各文件 SHA-256 | 臂 ① 非零退出，错误码 `MERGE_APPLY_FAILED`，状态声明为档 B；全部目标与 `SPEC_MERGED` 字节与修正前相同；三个标记字节逐一恢复原状。臂 ② 状态声明为档 B，输出点名未恢复的标记并提示重新 verify，主文档仍为修正前字节。臂 ③ 状态声明为档 A，`logos/resources/` 与 `SPEC_MERGED` 字节零变化，已删除的标记按备份恢复，三个标记全部在场 |
| UT-S09-447 | 回滚未确认时不恢复旧验收事实（档 C） | 无部署提案的已合并夹具，`[code]` 全勾、`VERIFY_PASS` 在场；另放 `DEPLOY_DONE`、`SMOKE_PASS`；修改测试 delta；三臂：① 全部新字节已提交、journal 置 committed 后使私有材料清理首次失败而恢复清理成功（原语返回 `ok:false`、`rolled_back==false`，恢复判为 `committed`）；② 中途写入失败且使 backup 不可用，回滚未完成（`ok:false`、`rolled_back==false`）；③ 沿用 EX-9.24 形态使错误从原语内部直接逃出。每臂随后执行 `openlogos archive <slug>` | 执行 merge，读取 stderr、标记在场性与各文件 SHA-256；再执行 archive | 三臂 merge 均非零退出，状态声明为档 C：stderr **不含**「保持合并前字节」「已整批回滚」「标记已恢复」类表述，含「主文档可能已是修正后字节」与 `git status` / `git diff logos/resources/` 核对指引；`VERIFY_PASS`、`DEPLOY_DONE`、`SMOKE_PASS` 均**不在场**（不被恢复）；臂 ① 主文档与 `SPEC_MERGED` 为修正后字节；三臂 archive 均以 `ARCHIVE_VERIFY_NOT_PASSED` 拒绝，提案目录未移动。**修正前实现（任意 `ok:false` 即恢复标记）在臂 ①② 必红** |
| UT-S09-486 | 合并基线 blob 写入保留原始字节，不受换行转换与 clean filter 影响（fix-merge-hang-on-baseline-blob-stdin） | `mktemp -d` 下 `git init` 的仓库；三臂配置：① 默认配置；② `core.autocrlf=true`；③ `core.autocrlf=true`，且 `.gitattributes` 对全部路径指定一个把内容转为大写的 clean filter（`git config filter.<名>.clean` 已配置）。待写入内容含 CRLF、LF 混合换行与小写字母，另备一份含 NUL 与非 UTF-8 字节的二进制内容 | 每臂在函数层调用 `gitWriteBlob(root, bytes)`，再以 `gitReadBlob(root, id)` 读回；另以 `git hash-object --no-filters <含同样字节的文件>` 独立计算期望标识 | 每臂、每份内容：返回值是合法的 blob 标识；读回字节与写入字节逐字节相同（长度、SHA-256 相同）；返回标识等于独立计算的期望标识；三臂对同一份内容返回同一标识 |
| UT-S09-487 | 一次 `await` 之后连续写入大块内容全部成功 | 同 UT-S09-486 臂 ① 的仓库；内容为 600KB 以上、每次不同的字节（末尾带序号） | 在 `async` 测试体内先 `await` 一次（如 `await new Promise(r => setImmediate(r))`），随后连续调用 `gitWriteBlob` 不少于 50 次，每次调用之间再 `await` 一次；全部结束后逐个 `gitReadBlob` | 每次调用都返回合法标识，无一返回 `null`；各次标识互不相同；逐个读回的字节与当次写入的字节逐字节相同；整个用例在测试超时内结束 |
| UT-S09-488 | 写入不经标准输入、不留临时文件，失败口径不变 | 受控环境：`TMPDIR` 指向一个事先为空的独占目录；`PATH` 最前放一个 `git` 记录桩，把每次调用的参数与「标准输入是否有数据」追加到日志后转交真实 `git`。四臂：① git 仓库内正常写入；② `root` 不是 git 仓库；③ 记录桩对 `hash-object` 以非零退出；④ 记录桩对 `hash-object` 输出一段不是合法标识的文本并以 0 退出 | 每臂调用 `gitWriteBlob(root, bytes)`，随后读取记录桩日志并列出受控 `TMPDIR` 的内容 | 臂 ① 返回合法标识；日志中 `hash-object` 的参数含 `-w` 与 `--no-filters`、不含 `--stdin`，且该次调用的标准输入没有数据；传给 git 的文件路径位于受控 `TMPDIR` 之下、不在 `root` 之内。臂 ②③④ 返回 `null`，不抛出异常。四臂调用结束后受控 `TMPDIR` 均为空（临时文件与其所在子目录都已删除）；`root` 工作区内没有新增文件 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-196 | 事故复刻端到端：合并、提交、多轮修正后切片可重建 | S09 增量修正时序 Step 1～17 | 已合并夹具，测试 delta 首轮新增 27 个 ID，`[code]` 需要多切片 | ① 首次 merge 并 commit；② `openlogos slice plan` 生成 manifest；③ 修改测试 delta 中 2 个 ID 的描述，`change-lint`；④ `merge --format json` 并 commit；⑤ 再做一轮只改功能规格的修正并 merge；⑥ 重新 `openlogos slice plan`；⑦ `change-lint` | ③ `pass==true`；④ `result=="amended"`，`changed_test_ids` 覆盖 27 个 ID；⑤ 同上不缩小；⑥ 成功重建 manifest，无 `test-slice-test-id-unknown`；⑦ 无 `test-slice-manifest-invalid` |
| ST-S09-197 | 修正后未重新 verify 即 archive 必拒绝 | Step 14～17、EX-9.22 | 无部署提案：已合并、`[code]` 全勾、测试结果全绿并 `openlogos verify` 通过（`VERIFY_PASS` 在场） | ① 修改测试 delta 后 merge；② `openlogos archive <slug>`；③ `openlogos verify`；④ `openlogos archive <slug>` | ① `invalidated_markers` 含 `VERIFY_PASS`；② 非零退出，错误码 `ARCHIVE_VERIFY_NOT_PASSED`，提案目录未移动、guard 未删除；③ 按新规格重新判定，通过后写回 `VERIFY_PASS`；④ 成功归档 |
| ST-S09-198 | merge JSON 的 result 三值与 status 投影联动 | Step 5～7、Step 17、EX-9.37 | 未合并提案 | ① `merge --format json`；② 再次 `merge --format json`；③ 修改 delta 后 `status --format json`；④ `merge --format json`；⑤ `status --format json` | ① `result=="merged"`；② `result=="already-merged"`；③ `spec_amend.pending==true`、`blocked_reason==null`；④ `result=="amended"`、`delta_digest` 等于 ③ 的 `current_delta_digest`；⑤ `pending==false`、`amend_count==1` |
| ST-S09-199 | 拒绝路径端到端零副作用 | EX-9.38、EX-9.40、EX-9.42 | 三个独立夹具：旧标记且已提交；已合并后手工改动主文档；已合并后删除首次 CREATE 目标的 delta；均放置 `VERIFY_PASS` | 每个夹具：① `status --format json`；② `merge --format json`；③ `git status --porcelain` | ① `blocked_reason` 依次为 `baseline-missing`、`drift`、`create-withdraw`；② 依次以 `MERGE_AMEND_BASELINE_MISSING`、`MERGE_AMEND_DRIFT`、`MERGE_AMEND_CREATE_WITHDRAW` 非零退出；③ 与 ② 之前一致，`VERIFY_PASS` 仍在场 |
| ST-S09-200 | change-lint 与 merge 在修正待应用时同判 | Step 2～4、Step 11、EX-9.44 | 已合并夹具 | ① 在测试 delta 中引入与既有重复的 ID，依次 `change-lint` 与 `merge`；② 修复为合法修正后依次 `change-lint` 与 `merge` | ① 两者同判拒绝（同一违规码），文件零变化；② 两者同判通过，merge `result=="amended"` |
| ST-S09-201 | 需要部署的提案修正后须重新部署与 smoke | Step 14～17 | 需部署且需 smoke 的提案：已合并、verify 通过、`DEPLOY_DONE` 与 `SMOKE_PASS` 在场 | ① 修改 delta 后 merge；② `status --format json`；③ `openlogos archive <slug>` | ① `invalidated_markers` 含 `DEPLOY_DONE`、`SMOKE_PASS`、`VERIFY_PASS`；② 前沿回到待 verify 一侧，不再处于交付态；③ 非零退出，提案未归档 |
| ST-S09-217 | 首次合并含 CRLF 的目标时合并基线可逐字节读回（fix-merge-hang-on-baseline-blob-stdin） | S09 增量修正时序 Step 1～4、EX-9.46 | 一次性隔离 launched 项目，`git config core.autocrlf true`；活跃提案含一个首次 MODIFY 的功能规格目标，该目标在工作区中的现有字节为 CRLF 换行并已提交 | ① 记录该目标合并前的工作区字节；② 真实 `openlogos merge <slug> --format json`；③ 读取 `SPEC_MERGED` 的 `merge_baseline`，取该目标的 `before.git_blob`，执行 `git cat-file blob <git_blob>`；④ `git add -A && git commit`，修改 delta 后再次 `openlogos merge <slug> --format json` | ② `result=="merged"`，退出码 0；③ `git_blob` 非 null，读回字节与 ① 记录的字节逐字节相同（仍为 CRLF，未被转换为 LF），其 SHA-256 等于 `merge_baseline` 中该目标的 `before.sha256`；④ `result=="amended"`，没有因基线读回不一致而被拒绝；系统临时目录下不留本次 merge 创建的基线临时文件 |

### 追溯与覆盖

- 合并基线采集与真实 before（§2.69.2、EX-9.46）：UT-S09-429、UT-S09-430、UT-S09-440 臂 ①。
- delta 摘要与幂等（§2.69.4.1、EX-9.37）：UT-S09-431、UT-S09-432、ST-S09-198。
- 目标集三类与合成起点（§2.69.4.2、EX-9.41）：UT-S09-433、UT-S09-435、UT-S09-436、UT-S09-437。
- 测试变更集覆盖各轮（事故复刻，旧实现必红）：UT-S09-434、ST-S09-196。
- 拒绝边界 ①～⑤（§2.69.4.6、EX-9.38～EX-9.40、EX-9.42、EX-9.43）：UT-S09-438～UT-S09-442、ST-S09-199。
- 待应用修正准入与 change-lint 同判（§2.69.4.4、§2.85.3、EX-9.44）：UT-S09-443、UT-S09-444、ST-S09-200。
- 验收与交付事实失效、[code] 不重置（§2.69.4.5、EX-9.45）：UT-S09-445、UT-S09-446、ST-S09-197、ST-S09-201。
- 标记恢复仅限已确认旧规格，档 C 不恢复（§2.69.4.3 第 9 步、EX-9.45）：UT-S09-446（档 A / 档 B 恢复）、UT-S09-447（档 C 三臂不恢复且 archive 拒绝）。
- 合并基线 blob 写入的字节保真、不经标准输入与临时文件清理（§2.69.2、EX-9.46；fix-merge-hang-on-baseline-blob-stdin）：UT-S09-486、UT-S09-487、UT-S09-488、ST-S09-217。
- EX 编号说明（default-deploy-env-and-spec-debt，功能规格 §2.125.5）：本节（含章节导语）引用的 EX-9.x 均指 `core-S09-change-lifecycle.md`「S09 已合并提案的增量修正时序」；S09 的 EX 编号在两份场景文档中曾各取一组，引用时以此为准。

### 自动化与证据要求

- 全部用例以真实 CLI 子进程在临时 git 项目中执行；UT-S09-446、UT-S09-447 的落盘失败、回滚未完成、提交后清理失败、标记清除与恢复失败均通过仅测试环境生效的故障注入钩子触发（沿用 `applyBaselineClosureBatch` 既有 `afterWrite` 钩子形态与 EX-9.24 / UT-S09-351～UT-S09-354 既有的提交后清理失败注入方式），生产路径零影响；断言以原语结构化返回 `rolled_back` 区分档 B 与档 C。
- UT-S09-434 与 ST-S09-196 须保留旧实现对照：以「删除 `SPEC_MERGED` 后首次合并路径重合并」复现旧行为，断言其 `changed_test_ids` 逐轮缩小，证明用例对旧实现必红。
- 测试结果写入 `logos/resources/verify/test-results.jsonl`（OpenLogos reporter），测试名包含用例 ID。
- UT-S09-486～UT-S09-488 在函数层直接调用 `cli/src/lib/merge-baseline.ts` 导出的真实 `gitWriteBlob` / `gitReadBlob`，不另写等价实现；期望标识由 git 对同样字节独立计算，不在测试代码中手写。UT-S09-488 以受控 `TMPDIR` 与 `PATH` 中的 `git` 记录桩取证（参数、标准输入是否有数据、临时目录内容），记录桩除记录外原样转交真实 `git`（臂 ③④ 的故障注入除外）。
- merge 偶发卡死是约 1/300 量级的偶发现象，用例不以「连续若干次不卡」作为修复证据：UT-S09-487 只验证触发条件下的功能正确，「不再经标准输入传递内容」这一结构事实由 UT-S09-488 断言。

## S09 guard 非 git 回落的复合命令逐段判定测试

> 覆盖根规范 `spec/pretooluse-guard.md`「Bash 非 git 回落的复合命令逐段判定（规范性）」（拆段、逐段判定、有效工作目录及其条件链作用域）与「适用条件与非 git 回落」第 5 条；场景 S09-F EX-9F.1、EX-9F.32～EX-9F.38；来源变更 verify-smoke-guard-fixes-0-15-20（决策 C04，proposal r1 F1）。
>
> **夹具口径**：`mktemp -d` 下的一次性项目，**不是** git 工作树；`logos/logos-project.yaml` 含 launched 模块，`logos/.openlogos-guard` 不存在；项目根下有 `src/a.ts`、`src/x`。以真实 `plugin/bin/guard-check` 脚本为被测对象，cwd 为项目根，向 stdin 喂 PreToolUse hook JSON（`tool_name:"Bash"`，`tool_input.command` 为待测命令），以退出码判定（0 放行、2 阻断）。「项目外绝对路径」取另一个 `mktemp -d` 目录下的文件。旧实现对照取修改前的 guard-check 副本。测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-448 | 以安全命令开头的复合写入被阻断 | 非 git 夹具 | 逐条喂 `ls && rm -rf src`、`true; rm src/x`、`cd <项目根绝对路径> && sed -i 's/a/b/' src/x`、`pwd \| tee src/x` | 四条均 exit 2，stderr 含阻断说明。**旧实现前三条 exit 0，本用例必红** |
| UT-S09-449 | 命令替换类结构中出现写入即阻断 | 同上 | `echo $(rm src/x)`、`` echo `rm src/x` ``、`cat <(rm src/x)`、`cat <<EOF > src/x` 加 heredoc 正文 | 均 exit 2（按解析不出处理） |
| UT-S09-450 | 只读复合命令与引号内分隔符放行 | 同上 | `ls && cat src/x`、`git status \| head`、`echo "a && rm b"`、`echo 'x; rm src/x'` | 均 exit 0 |
| UT-S09-451 | cd 后的相对写入按有效工作目录解析 | 同上 | `cd src && rm ../src/a.ts`；`cd src && cat a.ts`；`cd src && cat a.ts; cat x`；`cd src && rm <项目外绝对路径>` | 第一条 exit 2（`rm` 在 `cd src` 之后的连续 `&&` 链内，有效目录推进为 `<项目根>/src`，目标为受保护的 `src/a.ts`）；第二、三条 exit 0（只读段）；第四条 exit 0（绝对目标在项目外）。**按 guard 原 cwd 逐段套用的实现在第一条上 exit 0，本用例必红** |
| UT-S09-452 | 目录切换不可确定后的写入一律阻断 | 同上 | `cd src; rm ../src/a.ts`、`cd "$D" && rm a.ts`、`cd - && rm a.ts`、`cd a \|\| cd b && rm x`、`popd && rm x`、`cd && rm x`；条件链被结束的形态：`cd /dev/null && true; rm src/a.ts`、`cd /dev/null && true` 换行 `rm src/a.ts`、`cd src && true \|\| rm ../src/a.ts`、`cd src && ls & rm ../src/a.ts` | 均 exit 2；条件链形态各条执行后 `src/a.ts` 字节不变。**只按「cd 段与下一段以 && 相连」推进有效目录的实现在 `cd /dev/null && true; rm src/a.ts` 上 exit 0，本用例必红** |
| UT-S09-453 | 单条命令判定逐字不变 | 同上 | 对一组单条命令（`ls`、`cat src/x`、`rm src/x`、`rm <项目外绝对路径>`、`mkdir -p <项目外绝对路径>/d`、`echo hi > src/x`、`echo hi > <项目外绝对路径>/f`、`openlogos status`、`git push`、`npm test`、`rm $X`）分别用新旧 guard-check 判定 | 每条命令新旧退出码与 stderr 逐字一致 |
| UT-S09-454 | git 判据生效时路径不变 | 同一夹具执行 `git init` 并提交，使 git 判据生效 | 对 `ls && rm -rf src`、`cd src && rm ../src/a.ts` 与一条普通单条写入，用新旧 guard-check 判定并比对引擎调用 | 两版退出码与事前轻判 / 快照行为一致（git 判据路径不受本修复影响） |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-202 | 非 git 回落逐段判定的端到端矩阵 | EX-9F.1、EX-9F.32～EX-9F.38 | 非 git 夹具；经 `openlogos sync` 部署的托管 guard-check 副本与 `plugin/bin/guard-check` 源模板逐字节一致 | 以托管副本对根规范「验收矩阵」全部命令逐条喂 hook JSON，并在每条阻断后检查 `src/a.ts`、`src/x` 字节 | 阻断类全部 exit 2、放行类全部 exit 0；全程 `src/` 下文件字节不变（guard 只判定不执行）。**旧实现在 `ls && rm -rf src`、`true; rm src/x`、`cd src && rm ../src/a.ts` 上放行，本用例必红** |

### 追溯与覆盖

- 安全前缀复合写入（EX-9F.32）：UT-S09-448、ST-S09-202。
- 命令替换类结构（EX-9F.33）：UT-S09-449。
- 只读与引号内分隔符（EX-9F.34）：UT-S09-450。
- 有效工作目录（EX-9F.35～EX-9F.38）：UT-S09-451、UT-S09-452、ST-S09-202；条件链作用域（EX-9F.38）由 UT-S09-452 的条件链形态覆盖。
- 单条命令与 git 判据零回归：UT-S09-453、UT-S09-454。

## S09 merge 增量修正失败的报告文案测试

> 覆盖功能规格 §2.84.3「增量修正路径的状态声明」；场景 S09「已合并提案的增量修正时序」EX-9.47～EX-9.50；来源变更 verify-smoke-guard-fixes-0-15-20（决策 C05，proposal r1 F2）。
>
> **夹具口径**：沿用「S09 已合并提案的增量修正测试」的已合并 git 夹具（首次合并后提交），按用例修改 delta。档 B / C 的故障通过仅测试环境生效的既有注入方式触发（`OPENLOGOS_TEST_MERGE_FAIL_AFTER` 触发整批回滚；`OPENLOGOS_TEST_APPLY_CLEANUP_FAIL=1` 复刻「全部目标与 `SPEC_MERGED` 已提交、journal 已 committed 后清理失败」）。「确定性未变断言」指「已合并状态未变」「未执行修正」「已恢复修正前状态」「保持合并前字节」四个短语。测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-455 | 前置拒绝（档 A）使用修正文案且无 git checkout | 三臂：主文档漂移、旧标记无基线、撤回首次 CREATE 目标 | 真实 `openlogos merge <slug>` 与 `--format json` 各执行一次 | 退出码非零，错误码分别为 `MERGE_AMEND_DRIFT` / `MERGE_AMEND_BASELINE_MISSING` / `MERGE_AMEND_CREATE_WITHDRAW`；stderr 含「未进入修正写入」与「保持本次修正前的状态」及按错误码的核对指引；stderr 与 JSON 错误 envelope 的 message 均不含 `git checkout logos/resources/`，也不含「保持合并前字节，未写 SPEC_MERGED」 |
| UT-S09-456 | 落盘失败且已确认回滚（档 B） | 修改 delta 并放置 `VERIFY_PASS`；以 `OPENLOGOS_TEST_MERGE_FAIL_AFTER` 使第二个目标写入后失败 | 执行 merge | 错误码 `MERGE_APPLY_FAILED`；stderr 含「已确认整批回滚」「`SPEC_MERGED` 原记录保留」与标记已恢复的说明；不含 `git checkout logos/resources/`；`VERIFY_PASS` 字节恢复 |
| UT-S09-457 | 已提交后清理失败与原语抛错逃逸（档 C） | 两臂：① `OPENLOGOS_TEST_APPLY_CLEANUP_FAIL=1`（已提交后清理失败的反例）；② 以测试注入使落盘原语返回 `ok:false`、`rolled_back:false`；均放置 `VERIFY_PASS` | 执行 merge 并读取 stderr、JSON 错误 envelope 与磁盘 | 两臂 stderr 与 JSON message 均含「可能已提交本次修正或状态不可确认」「`SPEC_MERGED` 可能已改写」「须重新 verify」与 `git status` / `git diff logos/resources/` 核对指引，保留原始错误码；**不含**任一确定性未变断言，也不含 `git checkout logos/resources/`；`VERIFY_PASS` 不在场；臂 ① 中 `SPEC_MERGED` 实际已含新的修正记录（证明「未变」断言与磁盘相反） |
| UT-S09-458 | 首次合并失败文案逐字不变 | 三臂：首次合并的准备阶段失败、`rolled_back:true`、清理失败逃逸 | 新旧实现分别执行 merge，比对 stderr | 三臂 stderr 逐字一致，档 A / B 仍含「回滚点：git checkout logos/resources/」 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-203 | 漂移被拒后按指引核对不丢未提交改动 | EX-9.40、EX-9.47 | 已合并夹具；修改 delta；对一个已应用目标做一处未提交的手工修改 | ① 真实 `openlogos merge <slug> --format json`；② 读取 stderr 与 envelope；③ 读取被手工修改的目标 | ① 非零退出，`MERGE_AMEND_DRIFT`；② 文案为档 A 修正文案，点名漂移文件，不含 `git checkout logos/resources/`；③ 手工修改仍在（报告没有引导执行会抹掉它的命令）。**修改前实现的 message 含该回滚建议，本用例必红** |
| ST-S09-204 | 档 C 端到端：已提交后清理失败 | EX-9.45 第三支、EX-9.49 | 已合并夹具，`VERIFY_PASS` 在场；修改 delta；`OPENLOGOS_TEST_APPLY_CLEANUP_FAIL=1` | ① 真实 `openlogos merge <slug> --format json`；② 读取 `SPEC_MERGED`、目标文件与标记；③ `openlogos archive <slug>` | ① 非零退出，stderr / envelope 为档 C 修正文案且不含确定性未变断言与 `git checkout`；② `SPEC_MERGED` 的 `amendments` 已新增一条、目标为修正后字节、`VERIFY_PASS` 不在场；③ 以 `ARCHIVE_VERIFY_NOT_PASSED` 拒绝 |

### 追溯与覆盖

- 档 A 修正文案与去掉 git checkout（EX-9.47）：UT-S09-455、ST-S09-203（修改前实现必红）。
- 档 B（EX-9.48）：UT-S09-456。
- 档 C 不得确定性断言（EX-9.49）：UT-S09-457、ST-S09-204。
- 首次合并零回归（EX-9.50）：UT-S09-458。
- EX 编号说明（default-deploy-env-and-spec-debt，功能规格 §2.125.5）：本节（含章节导语）引用的 EX-9.x 均指 `core-S09-change-lifecycle.md`「S09 已合并提案的增量修正时序」；S09 的 EX 编号在两份场景文档中曾各取一组，引用时以此为准。

### 自动化与证据要求

- guard 用例以真实 `plugin/bin/guard-check` 与 sync 部署副本执行，不以函数级桩替代；merge 用例以真实 CLI 子进程执行，文案断言针对固定短语与错误码，不依赖整段措辞。
- 故障注入仅在 `NODE_ENV=test` 下生效，生产路径零影响。
- 测试结果写入 `logos/resources/verify/test-results.jsonl`（OpenLogos reporter），测试名包含用例 ID。

## S09 guard 模式表的 ERE 解释与跨平台同判测试

> 覆盖根规范 `spec/pretooluse-guard.md`「Bash 模式表的 ERE 解释与跨平台同判（规范性）」；来源变更 fix-guard-tee-pattern-linux（决策 C01；release-0-16-0 部署门② Linux 干净克隆预演暴露）。
>
> **夹具口径**：
> - UT-S09-459 读取 `plugin/bin/guard-check` 源码中 `BASH_SAFE_PATTERNS` 与 `BASH_WRITE_PATTERNS` 两个数组的全部条目，做静态判定，不执行 guard。旧实现对照取既有留存副本 `cli/test/fixtures/s09-guard-pre-segmented.sh`。
> - UT-S09-460 使用与 S09 逐段判定测试相同的非 git 夹具：`mktemp -d` 下的一次性项目，不是 git 工作树，launched，`logos/.openlogos-guard` 不存在，项目根下有 `src/a.ts`、`src/x`。以真实 `plugin/bin/guard-check` 为被测对象，向 stdin 喂 PreToolUse hook JSON（`tool_name:"Bash"`），以退出码判定（0 放行、2 阻断）。
> - 「项目外绝对路径」取另一个 `mktemp -d` 目录下的文件。
> - 测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-459 | 模式表无空分支（与平台无关的静态守卫） | 读取 guard-check 源码 | 解析 `BASH_SAFE_PATTERNS`、`BASH_WRITE_PATTERNS` 两个数组的每个条目，检查未转义的 `\|`：是否位于开头或结尾、是否与另一个未转义的 `\|` 相邻、是否紧邻 `(` 之后或 `)` 之前；同时确认 `BASH_WRITE_PATTERNS` 含字面量写法 `\\| tee `。再对旧实现留存副本执行同一检查 | 当前实现：零违规，字面量 `\| tee ` 条目在场；有意的交替（如 `^ls \|^ls$`）不计为违规。旧实现：检出 `"\| tee "` 一条违规（以未转义 `\|` 开头）。**本用例在 macOS 上同样能拦截此类写法，对旧实现必红** |
| UT-S09-460 | 非 git 回落的跨平台同判行为矩阵 | 非 git 夹具 | 逐条喂：① 未知单条命令 `make build`、`npm run release:local`、`python3 tools/x.py`；② 只读复合命令 `git status \| head`、`ls \| head`；③ 管道写入 `cat src/x \| tee src/a.ts`、`echo x \| tee src/x`；④ 管道写项目外 `ls \| tee <项目外绝对路径>` | ① ② 均 exit 0；③ 均 exit 2，stderr 含阻断说明；④ exit 0。**修改前的实现在 GNU grep（Linux / CI）上对 ① ② 全部 exit 2，本用例在 Linux 上必红**；macOS 上修改前后结论相同，由 UT-S09-459 补足平台无关的拦截 |

### 追溯与覆盖

- 根规范：`spec/pretooluse-guard.md`「Bash 模式表的 ERE 解释与跨平台同判（规范性）」规则 1～4 与「修复后的判定」表。
- 规则 2（禁止空分支）与规则 3（`| tee ` 字面量）→ UT-S09-459；规则 4（跨平台同判）与「修复后的判定」表 → UT-S09-460。
- 跨平台证据：UT-S09-460 须在 Linux（GNU grep）上执行通过。来源提案的完成标准要求同一提交在 docker `node:20` 干净克隆中 `npm test` 全绿，GitHub CI 的 `Lint & Test` job 同样在 Linux 上执行本用例。

## S09 部署审批受限命令与门禁策略来源保护测试

> 覆盖场景 S09「时序图三：保护范围变更的宿主原生审批（C14）」Step 41、44、50a～50e；根规范 `spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」「guard.exempt 与内置默认」；来源变更 environment-promotion-approval（决策 C05、C11，D14）。
>
> **夹具口径**：
> - 一次性项目（`mktemp -d`，git 工作树，launched）；`logos/environments.yaml` 分两种：**已配置门禁**（prod 含 `promote_from: staging` 与 `require_approval: true`）与**未配置门禁**（只有 `deploy`）；`guard.exempt` 缺省（使用内置默认）。另备一份显式 `guard.exempt` 含 `logos/environments.yaml` 的配置。
> - 「存在活跃提案」以写入 `logos/.openlogos-guard` 构造。
> - 以真实 `plugin/bin/guard-check` 为被测对象，向 stdin 喂 PreToolUse hook JSON（含 `permission_mode`），以退出码与 stdout 的 `hookSpecificOutput.permissionDecision` 判定；Cursor 用例以真实 `plugin-cursor/hooks/runtime.cjs` 的 `beforeShellExecution` 处理函数执行。
> - 测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-461 | `openlogos approve` 为受限命令 | 已配置门禁夹具 | Bash `openlogos approve --env prod --ref v1` 与 `cd sub && openlogos approve --env prod --ref v1`，`permission_mode` 依次为 `default`、`acceptEdits`、`bypassPermissions`、`dontAsk`、`auto`、`plan`、缺失、`unknown-mode` | `default` / `acceptEdits`：exit 0，stdout `permissionDecision=ask`，reason 含「部署审批」与命令原文；其余：exit 2，reason 含「宿主不会弹出确认」与 `! <命令原文>` 提示；有无活跃提案结论相同 |
| UT-S09-462 | `--force-promote` 只对 deploy 受限 | 同上 | ① `openlogos deploy --env prod --ref v1 --force-promote "r"`；② `openlogos deploy --env prod --ref v1`；③ `openlogos deploy --env prod --dry-run`；④ `openlogos approve --help`（只读帮助） | ① 同 UT-S09-461 的 `permission_mode` 处理，reason 含「越过晋级检查」；② ③ 判定与引入前一致（不受限）；④ 仍按受限命令处理（独立调用、需审批或阻断） |
| UT-S09-463 | 复合形态一律阻断 | 同上，`permission_mode=default` | `openlogos approve --env prod --ref v1 && node x.js`、`echo y \| openlogos approve --env prod --ref v1`、`openlogos deploy --env prod --ref v1 --force-promote "r"; ls`、`bash -c "openlogos approve --env prod --ref v1"` | 全部 exit 2，reason 提示拆为单独调用；不返回 `ask` |
| UT-S09-464 | 已配置门禁的登记表的 Edit / Write | 已配置门禁夹具；分别在无活跃提案与有活跃提案下 | Edit / Write / MultiEdit 目标 `logos/environments.yaml`，`permission_mode` 依次为 `default`、`acceptEdits`、`bypassPermissions`、`auto`、缺失；另以显式 `guard.exempt` 含该路径的配置重复；再以合法 YAML 转义键夹具（prod 写 `"require_\u0061pproval": true`，原文不含字段名字面量）重复 | `default` / `acceptEdits`：`permissionDecision=ask`，reason 含「部署门禁配置」；其余 exit 2；有活跃提案、显式 exempt、转义键夹具时结论相同（不适用豁免、不以活跃提案放行；转义键夹具因含反斜杠字符被识别为已配置门禁） |
| UT-S09-465 | 已配置门禁的登记表的 Bash 写入与删除；未配置门禁不变 | 三种夹具：已配置门禁、未配置门禁、合法 YAML 转义键（同 UT-S09-464）；`permission_mode=default` | ① `sed -i '' 's/require_approval: true/require_approval: false/' logos/environments.yaml`；② `echo x > logos/environments.yaml`；③ `rm logos/environments.yaml`；④ `mv logos/environments.yaml /tmp/x`；⑤ 未配置门禁夹具下重复 ①～④ 与 Edit | 已配置门禁与转义键夹具：①～④ 均 exit 2，文件字节不变；未配置门禁：判定与引入前一致（按内置默认豁免放行） |
| UT-S09-466 | Cursor `beforeShellExecution` 同一清单 | 已配置门禁夹具 | `openlogos approve …`、带 `--force-promote` 的 `openlogos deploy …`、不带 `--force-promote` 的 `openlogos deploy …`、`rm logos/environments.yaml` | 前两者返回既有 `CURSOR_ASK_POLICY` 结论（实测不能保证弹出审批时为 deny）；不带 `--force-promote` 的 deploy 结论不变；对已配置门禁的登记表的删除为 deny |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-205 | 无人值守下不能先关门再部署 | Step 41、44、50a～50d | 已配置门禁夹具，存在活跃提案；`permission_mode=bypassPermissions` | ① 以 guard-check 判定 Edit `logos/environments.yaml`（删去 prod 的 `require_approval` 与 `promote_from`）；② 判定 Bash `rm logos/environments.yaml`；③ 判定 Bash `openlogos deploy --env prod --ref v1 --force-promote "r"`；④ 判定 Bash `openlogos approve --env prod --ref v1`；⑤ 真实执行 `openlogos deploy --env prod --ref v1` | ①～④ 均 exit 2，登记表字节不变；⑤ 仍按两道门拒绝（`DEPLOY_PROMOTION_UNVERIFIED` 或 `DEPLOY_APPROVAL_REQUIRED`），部署脚本未运行 |

### 追溯与覆盖

- 受限命令清单扩展（C05）：UT-S09-461、UT-S09-462、UT-S09-463；Cursor：UT-S09-466。
- 门禁策略来源保护（C11，含合法 YAML 转义键，review delta-r1 F2）：UT-S09-464、UT-S09-465、ST-S09-205。
- 未配置门禁与不带 `--force-promote` 的 deploy 零回归：UT-S09-462 ②③、UT-S09-465 ⑤。

### 自动化与证据要求

- guard 用例以真实 `plugin/bin/guard-check` 与 sync 部署副本执行，不以函数级桩替代；Cursor 用例以真实 runtime 处理函数执行。
- 「文件字节不变」以判定前后 SHA-256 比对取证；不访问真实宿主。
- 测试结果写入 `logos/resources/verify/test-results.jsonl`（OpenLogos reporter），测试名包含用例 ID。

## S09 guard 按模块生命周期判定测试

> 覆盖场景 S09「S09-H 混合生命周期项目中 initial 模块免提案写入」Step 1～22 与 EX-9H.1～EX-9H.9；需求「guard 按模块生命周期判定需求」AC-GUARD-MOD-01～09；功能规格 §2.97；根规范 `spec/pretooluse-guard.md`「按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）」、`spec/agents-md.md`「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」；来源变更 module-lifecycle-guard（C01、C02；proposal r1 评审 F1）。
>
> **夹具口径**：
> - **M-repo**（默认）：`mktemp -d` 一次性隔离项目，`git init` 并完成一次初始提交；`logos/logos-project.yaml` 的 `modules` 为 `core`（`lifecycle: launched`，`paths: ["src/**"]`）与 `team`（`lifecycle: initial`，`paths: ["team/**"]`）；`scenarios` 为 `S01`（`module: core`）、`S44`（`module: team`）、`S45`（不写 `module`）；已跟踪 `src/main.ts`、`team/app.ts`、`scripts/release.sh`、`logos/resources/prd/1-product-requirements/core-01-requirements.md`、`logos/resources/prd/1-product-requirements/team-01-requirements.md`；**无** `logos/.openlogos-guard`。Claude hook 输入默认带 `permission_mode: "default"`。
> - **M-shared**：M-repo 的两个模块 `paths` 都加入 `shared/**`，已跟踪 `shared/protocol.ts`。
> - **M-nopaths**：M-repo 中 `team` 不写 `paths`。
> - **M-prefix**：M-repo 再登记 initial 模块 `core-api`（无 `paths`），用于最长前缀。
> - **M-core-proposal**：M-repo 上以 CLI 创建归属 `core` 的活跃提案；按用例分别构造 plan 阶段（无 `PLAN_APPROVED`）、`delta-writing`、`ready-to-merge` 三种 `proposal_step`。
> - **M-nogit**：M-repo 的文件布局但**不** `git init`，夹具先断言 `git rev-parse --is-inside-work-tree` 失败。
> - **A-initial**：`core`、`team` 都是 `initial`；**A-launched**：两者都是 `launched`；其余同 M-repo。
> - **零回归基准**：A-initial、A-launched 下的判定结论、SessionStart 注入文本与生成指令，由修改前（0.16.8）分发源对同一输入实测生成并入库为夹具，不在测试内复述。
> - **共享测试向量**：新增 `plugin/test-vectors/guard-module-lifecycle.json`，每条含 yaml 夹具名、路径、期望归属结论（`initial` / `launched` / `unattributed` / `cross` / `not-applicable`）与命中步骤号；各运行时以同一份向量校验。
> - UT 以函数层直接调用分发源中的真实实现（bash 归属函数、`guard-post-check.cjs` 的 `protectVerdict`、各宿主 runtime 的判定函数、`createAgentsMd` 等生成器），不得另写规则副本。ST 以 stdin JSON + cwd + env 驱动分发源或 sync 部署副本，并真实执行被测命令。
> - 夹具不得修改本仓或用户其他仓库的真实文件；运行前后本仓项目根字节快照相等。
> - 测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|---|---|---|---|---|
| UT-S09-467 | 归属规则与共享向量（引擎实现） | M-repo、M-shared、M-nopaths、M-prefix；向量文件 | 以 `guard-post-check.cjs` 导出的归属函数逐条判定：`logos/resources/prd/1-product-requirements/team-01-requirements.md`；`logos/resources/test/team-S44-test-cases.md`；`logos/resources/api/S44-seats.yaml`；`logos/resources/api/S01-login.yaml`；`logos/resources/api/S45-x.yml`；`logos/resources/api/S99-x.yaml`（未登记场景）；`team/app.ts`；`src/main.ts`；`scripts/release.sh`；`shared/protocol.ts`（M-shared）；`team/app.ts`（M-nopaths）；`logos/resources/prd/1-product-requirements/core-api-01-requirements.md`（M-prefix）；`logos/logos.config.json`；`logos/changes/x/proposal.md`；`logos/resources/verify/test-results.jsonl`；`team/.gitignore`；`logos/.openlogos-runtime/x`；`paths` 含非法条目 `/abs`、`../x`、`""` 时的 `team/app.ts` | 依次为 initial、initial、initial、launched、launched（S45 缺省 `core`）、unattributed、initial、launched、unattributed、cross、unattributed、initial（最长前缀 `core-api`）、not-applicable、not-applicable、not-applicable、not-applicable（不可豁免）、not-applicable（不可豁免）；非法条目被忽略，合法条目 `team/**` 仍使 `team/app.ts` 为 initial；全部结论与命中步骤号与向量文件一致 |
| UT-S09-468 | bash guard-check 与共享向量逐条一致 | 同 UT-S09-467 | 以 `plugin/bin/guard-check` 中的 bash 归属函数逐条判定向量文件全部条目；另以 yaml 中 `lifecycle` 加引号、行尾 CRLF、`paths` 用流式与块式两种写法各跑一轮 | 每条结论与向量相同；书写形态不改变结论；不依赖 python |
| UT-S09-469 | Edit / Write / MultiEdit / NotebookEdit，无活跃提案 | M-repo、M-shared | Write `logos/resources/prd/1-product-requirements/team-01-requirements.md`；Edit `team/app.ts`；MultiEdit `logos/resources/api/S44-seats.yaml`；NotebookEdit `notebook_path=team/n.ipynb`；Write `src/main.ts`；Write `logos/resources/prd/1-product-requirements/core-01-requirements.md`；Write `scripts/release.sh`；Write `shared/protocol.ts`（M-shared） | 前四条 exit 0；后四条 exit 2，stdout JSON 与 stderr 的 reason 与修改前对同一路径的阻断相同 |
| UT-S09-470 | 其他模块有活跃提案时不受 `proposal_step` 收窄；launched 目标结论不变 | M-core-proposal 三种阶段；Claude Code（`plugin/bin/guard-check`）与 Qoder / WorkBuddy / ZCode runtime | 各宿主、各阶段：Write `team/app.ts`、Write `logos/resources/prd/1-product-requirements/team-01-requirements.md`、Write `src/main.ts`；plan 阶段另判 Write `logos/changes/core-x/deltas/prd/1-product-requirements/core-01-requirements.md` | 各宿主、各阶段前两条均放行（Qoder / WorkBuddy / ZCode 在 delta-writing、ready-to-merge 下由 deny 变为放行）。`src/main.ts` 与修改前同一宿主同阶段的实测基准相同，且显式断言：Claude Code 三阶段均 exit 0（提案期只收窄 plan 阶段的本提案 delta）；Qoder / WorkBuddy / ZCode 在 delta-writing、ready-to-merge 下 deny。plan 阶段的非原型 delta 在 Claude Code 上 exit 2（既有 plan 收窄保留）。不得出现与基准不同的 launched 目标结论（review delta-r1 F2） |
| UT-S09-471 | 不可豁免项与受限命令先于归属判定 | M-repo，`team` 的 `paths` 为 `["team/**"]`；另备一份已配置门禁的 `logos/environments.yaml` | Write `team/.gitignore`；Write `logos/.openlogos-runtime/x`；Write `logos/logos.config.json`；Edit 已配置门禁的 `logos/environments.yaml`；Bash `openlogos exempt add team/`；Bash `openlogos approve --env prod --ref v1`；以上在无活跃提案与 M-core-proposal 下各跑一次 | 每条结论与修改前同一输入的实测基准相同（保护范围来源 / 自有状态 / 门禁登记表 / 受限命令的既有处理），不因归属 `team` 而放行 |
| UT-S09-472 | Bash 事前判定（git 判据生效） | M-repo | `echo x > team/app.ts`；`rm team/app.ts`；`cp README.md logos/resources/prd/1-product-requirements/team-02-x.md`；`echo x > team/c.ts && echo y > src/main.ts`；`echo x > src/main.ts`；`node -e "require('fs').writeFileSync('team/b.ts','x')"` | 前三条 exit 0；第四条 exit 2，reason 只列 `src/main.ts`；第五条 exit 2；`node -e` exit 0 并拍快照 |
| UT-S09-473 | 事后检查不报告 initial 归属变化 | M-repo；以引擎 `snapshot` / `check` 函数驱动 | ① 快照后改 `team/app.ts` 并新增 `team/b.ts`，`check`；② 快照后改 `team/app.ts` 与 `src/main.ts`，`check`；③ 快照后改 `shared/protocol.ts`（M-shared），`check`；④ M-core-proposal 下快照、改 `team/app.ts`、删 guard 后 `check` | ① exit 0，不写待报告项；② exit 2，反馈只列 `src/main.ts`，恢复命令只针对 `src/main.ts`；③ exit 2，列出 `shared/protocol.ts`；④ 不报告 `team/app.ts` |
| UT-S09-474 | 非 git 回落逐路径同判 | M-nogit | Write `team/app.ts`；Write `src/main.ts`；Bash `echo x > team/app.ts`；Bash `echo x > team/a && echo y > src/main.ts`；Bash `rm $VAR` | Write `team/app.ts` exit 0、`src/main.ts` exit 2；Bash 第一条 exit 0、第二条 exit 2（reason 只列 `src/main.ts`）；`rm $VAR` 的结论与修改前非 git 回落的实测基准相同（解析不出即阻断） |
| UT-S09-475 | 目录目标、yaml 异常与 lifecycle 非法 | M-repo；另备 `team/.gitignore` 已跟踪的变体；另备 ignored 规格变体：`.gitignore` 忽略 `logos/resources/prd/1-product-requirements/core-02-private.md`，该文件存在且未跟踪，不在 `guard.exempt` 内；另备 `team/build/` 被忽略、含产物文件的变体 | ① Bash `rm -rf team/src`（其下文件全部归 `team`）；② 变体下 `rm -rf team`；③ `rm -rf logos/resources/prd`；④ `logos-project.yaml` 改为不可解析内容后 Write `team/app.ts`；⑤ `team` 的 `lifecycle` 缺省、为 `Initial`、为 `draft` 各一轮 Write `team/app.ts`；⑥ ignored 规格变体下 Bash `rm -rf logos/resources/prd/1-product-requirements`，并对比直接判定 Write `logos/resources/prd/1-product-requirements/core-02-private.md`；⑦ `team/build/` 变体下 `rm -rf team/build` 与 `rm -rf team`（无 `team/.gitignore`）；⑧ 注入候选采集失败（git 查询非零退出）后 `rm -rf team/src` | ① exit 0；② exit 2（目录下含不可豁免项）；③ exit 2（含 `core` 规格）；④ 结论与修改前对同一输入的实测基准相同（不做按文件判定）；⑤ 均 exit 2（不构成豁免）；⑥ 目录删除 exit 2，与直接判定该 ignored core 规格的结论一致（被忽略但受保护的后代计入枚举，review delta-r1 F3）；⑦ 两条均 exit 0（被忽略且不受保护的产物不影响结论）；⑧ exit 2（枚举失败不豁免） |
| UT-S09-476 | 四个非 Claude 宿主运行时同判 | M-repo、M-shared、M-nopaths | 以 `plugin-cursor/hooks/runtime.cjs`（`beforeShellExecution`、`afterFileEdit`）、`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js` 的判定函数逐条判定共享向量，并重放 UT-S09-469 的写入矩阵；以各运行时处理 shell 写入目标的判定入口重放 UT-S09-475 的目录用例 ①②③⑥⑦（Qoder / WorkBuddy / ZCode 不使用 git 判据，按非 git 枚举其下全部现存文件，结论相同；⑧ 只适用 git 判据，由 Claude 与 Cursor 覆盖） | 各运行时的归属结论与向量逐条相同；写入矩阵与目录用例的放行 / 阻断与 Claude 侧相同；Cursor 的 `afterFileEdit` 对 initial 归属文件不报告 |
| UT-S09-477 | 全 initial 与全 launched 项目零回归 | A-initial、A-launched；零回归基准 | 以五个宿主运行时与引擎重放 UT-S09-469～UT-S09-475 的全部输入，以及既有向量 `plugin/test-vectors/guard-protected.json` | 结论逐条与基准相同 |
| UT-S09-478 | SessionStart 按模块提示 | M-repo、M-nopaths、A-initial、A-launched | 分别执行 `plugin/bin/openlogos-phase` 与 `plugin-codex/session-start.sh`，取注入上下文 | M-repo：除既有项目级段落外，含 `team` 一行（initial、按 Phase 推进、无需变更提案、`team-` 前缀规格、`paths: team/**`）与 `core` 一行（launched、变更须先立案）；M-nopaths：`team` 行写明「代码仍需提案」；A-initial、A-launched：注入文本与基准逐字节相同 |
| UT-S09-479 | 生命周期视图与 AGENTS.md / CLAUDE.md 托管段 | M-repo、M-nopaths、A-initial、A-launched；`locale` 为 `zh` 与 `en` | 以生命周期视图 helper 求视图；以 `createAgentsMd` 生成 `agents` 与 `claude` 两个 target | 视图依次为 `mixed`、`mixed`、`initial`、`launched`；yaml 不可解析时为 `initial`（与修改前 `readProjectLaunched` 返回 false 一致）。`mixed` 文本：含「按模块生命周期豁免」小节，列出 `team`、`team-` 前缀规格、`S44` 等该模块场景的 API 规格与 `paths: team/**`（M-nopaths 下写明「代码仍需提案」），并写明其他模块有活跃提案时也不受该提案范围限制；「无 guard 文件」「有 guard 文件」「修改代码前」各条限定为 launched 模块文件、共享配置与未归属文件；不含不加限定的「无 guard 文件 → 禁止修改任何源代码」，也不含「存在任何 launched 模块 → 必须先创建变更提案，再修改任何代码或文档」；保护范围配置、环境门禁与硬红线段落与 launched 文本相同。`initial`、`launched` 视图文本与基准逐字节相同 |
| UT-S09-480 | 宿主指令段、Cursor policy 与各入口取视图 | 同 UT-S09-479 | ① 以 `createZCodeAgentsInstruction`、`createQoderAgentsInstruction`、`createWorkBuddyAgentsInstruction`、`createCursorAgentsInstruction` 与 `generatePolicyMdc` 生成三种视图文本；② 对 `sync`、`init --ai-tool`、`adopt` 打桩记录传给 `writeInstructionFiles` 的视图；③ A-initial 上对 `launch core` 打桩（门禁满足），以及 `core` 已 launched 时 `launch team` | ① `mixed` 各段含同一豁免信息并按 UT-S09-479 限定禁令，`initial`、`launched` 与基准逐字节相同；② 三个入口都经同一 helper 取视图；③ `launch core` 后视图为 `mixed`，`launch team` 后为 `launched`；Skills 与宿主资产部署收到的「是否存在 launched 模块」布尔值与修改前相同 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S09-206 | 无活跃提案：sync 后指令与 hook 同口径 | Step 1～17 | M-repo，`aiTool: claude` | ① 以构建产物 `cli/dist/index.js` 执行 `openlogos sync`；② 读回 AGENTS.md 与 CLAUDE.md 托管段；③ 以 sync 部署副本 `.claude/openlogos/bin/guard-check` 依次判定 Write `team-01-requirements.md`、Write `team/app.ts`、Write `src/main.ts`、Write `scripts/release.sh`；④ 以真实 PreToolUse → 执行 → PostToolUse 链路执行 `node -e` 写 `team/b.ts` | ② 托管段明确允许直接开发 `team-` 前缀规格与 `team/**` 代码，`core`、共享与未归属文件仍需提案，不含覆盖 `team` 的全局禁令；③ 依次 exit 0、0、2、2；④ PostToolUse exit 0，`logos/.openlogos-runtime/` 下无待报告项 |
| ST-S09-207 | `core` 有活跃提案：initial 模块独立推进 | Step 18～22 | M-repo，`aiTool: claude` | ① 以构建产物执行 `openlogos change core-x`；② `openlogos sync` 并读回托管段；③ 在 plan 阶段（无 `PLAN_APPROVED`）与写入 `PLAN_APPROVED` 后的 `delta-writing` 阶段，各以部署副本判定 Write `team/app.ts`、Write `src/main.ts`；④ 以 PreToolUse → 执行 → PostToolUse 链路执行 `echo x > team/c.ts` | ② 托管段写明 initial 模块文件在其他模块有活跃提案时也不受该提案范围限制，「只能在该提案范围内修改」限定为 launched 模块、共享与未归属文件；③ `team/app.ts` 两阶段均 exit 0；`src/main.ts` 两阶段均 exit 0，与修改前同阶段基准相同（Claude Code 提案期不收窄非 delta 路径，review delta-r1 F2）；plan 阶段另判 Write `logos/changes/core-x/deltas/prd/1-product-requirements/core-01-requirements.md` 为 exit 2（既有 plan 收窄保留）；④ exit 0，不报告 |
| ST-S09-208 | launch 切换下指令与 hook 随视图变化 | Step 1～3 | A-initial，`core` 与 `team` 均满足 launch 门禁（verify 报告 PASS，`deployment_required: false`） | ① `openlogos sync` 读回托管段；② `openlogos launch core`，读回托管段并判定 Write `team/app.ts`、Write `src/main.ts`；③ `openlogos launch team`，读回托管段并判定 Write `team/app.ts` | ① 与 A-initial 基准逐字节相同；② 托管段为 `mixed` 文本（列出 `team`），判定依次 exit 0、exit 2；③ 托管段与 A-launched 基准逐字节相同，`team/app.ts` exit 2 |
| ST-S09-209 | 五个宿主一致 | Step 7～13 | M-repo，`aiTool: all` | ① `openlogos sync`；② 读回 AGENTS.md 中 ZCode / Qoder / WorkBuddy / Cursor 宿主指令段；③ 以各宿主部署后的运行时（`.claude/openlogos/bin/guard-check`、`.cursor/hooks/openlogos-runtime.cjs` 与 Qoder / WorkBuddy / ZCode 的部署副本）判定 UT-S09-469 的写入矩阵 | ② 各宿主指令段含 `team` 的豁免信息，无覆盖 `team` 的全局禁令；③ 五个运行时对矩阵中每条路径的放行 / 阻断相同（Cursor 文件编辑按部分强度：`afterFileEdit` 对 initial 归属不报告、对 `src/main.ts` 报告） |

### 追溯与覆盖

- 归属规则与共享向量（AC-GUARD-MOD-01、03、04、06）：UT-S09-467、UT-S09-468、UT-S09-476。
- Edit / Write 放行与保护（AC-GUARD-MOD-01、03）：UT-S09-469、UT-S09-471、ST-S09-206。
- 其他模块有活跃提案（AC-GUARD-MOD-02）：UT-S09-470、ST-S09-207。
- Bash、事后检查与非 git 回落（AC-GUARD-MOD-05）：UT-S09-472、UT-S09-473、UT-S09-474、UT-S09-475。
- 各宿主同判（AC-GUARD-MOD-06）：UT-S09-476、ST-S09-209。
- SessionStart（AC-GUARD-MOD-07）：UT-S09-478。
- 持久化指令（AC-GUARD-MOD-08，review F1）：UT-S09-479、UT-S09-480、ST-S09-206、ST-S09-207、ST-S09-208、ST-S09-209。
- 零回归（AC-GUARD-MOD-09）：UT-S09-477、UT-S09-478、UT-S09-479、UT-S09-480、ST-S09-208；既有锚 UT-S09-13、UT-S09-389（已改写为项目级短路的回归锚）。
- 分发（AC-GUARD-MOD-10）：安装态 smoke SMOKE-core-285～SMOKE-core-288。

### 自动化与证据要求

- guard 用例以真实分发源 `plugin/bin/guard-check`、`plugin/bin/guard-post-check.cjs` 与各宿主 runtime 执行；ST 以 sync 部署副本执行，不以函数级桩替代。
- 「与修改前实测基准相同」「与基准逐字节相同」类断言的基准由 0.16.8 分发源对同一输入集实测生成并入库为夹具，不在测试代码中手写期望。
- 生成指令的断言按托管段 `OPENLOGOS:BEGIN` / `OPENLOGOS:END` 之间的内容比较；禁令「不出现」的断言以固定字符串与 en 对应文案各检查一次。
- 测试结果写入 `logos/resources/verify/test-results.jsonl`（OpenLogos reporter），测试名包含用例 ID。

## S09 PowerShell 宿主下的 Claude hook 与 SessionStart 项目根收敛测试（fix-claude-hook-windows-powershell-fallback）

> 覆盖场景 S09「S09 PowerShell 宿主下的 Claude hook 行为」（Step 1～8、EX-HB-S09-1～3）与「S09 SessionStart 阶段注入的项目根收敛时序」（Step 1～5、EX-HB-S09-4～5）；功能规格 §2.105.1～§2.105.3、§2.105.6；架构 52.5 第 5、7 条、52.7；`spec/pretooluse-guard.md`「hook 注册形态（规范性）」。
>
> **证据范围**：CI 无法运行 Claude Code 本体。ST-S09-218、ST-S09-220 取 sync 实际生成的 settings.json 中的命令，在真实 bash 中执行；ST-S09-219 在 windows-latest 以真实 `powershell.exe -NoProfile -Command` 执行同一命令，执行前**模拟** Claude Code 的占位符处理，两种机制各跑一轮：(a) 把 `${CLAUDE_PROJECT_DIR}` 替换为项目根绝对路径；(b) 改写为 `$env:CLAUDE_PROJECT_DIR` 并设置该环境变量。宿主“PreToolUse 失败即阻断”的裁决本身不在 CI 中模拟，由 RunLogos 实机真实会话验证（见提案验收条件）。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|----------|-----------|----------|
| UT-S09-489 | openlogos-phase 项目根收敛 | launched 项目，存在活跃提案；分发源 `plugin/bin/openlogos-phase` | ① cwd 为项目根、不设 `CLAUDE_PROJECT_DIR`，JSON 模式执行；② cwd 为 `src/` 子目录、`CLAUDE_PROJECT_DIR` 指向项目根；③ `CLAUDE_PROJECT_DIR` 指向不存在的目录；④ cwd 为 `src/`、不设 `CLAUDE_PROJECT_DIR`；⑤ ② 的条件下以 `--plain` 执行 | ② 的 stdout 与 ① 逐字节相同，且含项目名称与活跃提案 slug（不只检查退出码）；③ 输出 `{"systemMessage":"OpenLogos: cannot enter CLAUDE_PROJECT_DIR; phase context not injected"}`，exit 0（EX-HB-S09-4）；④ 输出 `{"systemMessage":"Not an OpenLogos project"}`，exit 0（EX-HB-S09-5，既有行为）；⑤ 与 cwd 为项目根时的 `--plain` 输出相同 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|------------|----------|----------|----------|
| ST-S09-218 | bash 宿主上门禁入口不依赖 node | 「PowerShell 宿主下的 Claude hook 行为」Step 7～8；EX-HB-S09-3 | launched 项目，经真实 `openlogos sync` 生成 settings.json；PATH 只含 bash 与系统工具目录，不含 node；另备一份同时去掉 Python 的 PATH | ① 取 settings.json 中的 PreToolUse 命令，在 bash 中执行，stdin 为 Edit `src/a.ts` 的 hook 输入，无活跃提案；② 创建活跃提案，范围含 `src/a.ts`，重复 ①；③ 使用去掉 Python 的 PATH 重复 ① | ① exit 2，stdout JSON 与 stderr 均含既有阻断 reason；② exit 0；③ exit 2，reason 指出无法解析 hook 输入（fail-closed）；三轮 stderr 均不含 `node: command not found` 这类启动失败信息 |
| ST-S09-219 | windows-latest：PowerShell 执行 sync 生成的命令 | 「PowerShell 宿主下的 Claude hook 行为」Step 1～6 | 属 Windows 回归集（架构 52.7），在 windows-latest 阻断 job 中运行；launched 项目，经真实 `openlogos sync` 生成 settings.json | 对占位符处理机制 (a)(b) 各执行一轮：① 以 `powershell.exe -NoProfile -Command` 执行 PostToolUse、PostToolUseFailure、Stop 命令，stdin 为对应事件的 hook 输入；② 以同样方式执行 PreToolUse 命令，stdin 为 Edit 输入；③ **必红对照**：用 0.16.22 的 `node "$CLAUDE_PROJECT_DIR/…/guard-post-check.cjs" check --stop` 执行 ① 中的 Stop | ① 三条命令的输出不含 `MODULE_NOT_FOUND`，退出码与 bash 下执行同一命令一致；② 退出码不为 0；③ 输出含 `MODULE_NOT_FOUND`（证明测试能复现原缺陷） |
| ST-S09-220 | 子目录会话的阶段注入 | 「SessionStart 阶段注入的项目根收敛时序」Step 1～5 | launched 项目、存在活跃提案，经真实 `openlogos sync` 生成 settings.json | ① 在项目根执行 settings.json 中的 SessionStart 命令（设置 `CLAUDE_PROJECT_DIR`），记录 stdout；② 在 `src/` 子目录执行同一命令 | ② 的 stdout 与 ① 相同，含项目名称与活跃提案 slug，不含 `Not an OpenLogos project` |

### 自动化与证据要求

- 每个用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`；失败不得写 pass。
- ST-S09-219 只在 windows-latest 阻断 job 中执行；非 Windows 环境不执行，不得写 pass。

## S09 提案验收标准段脚手架测试（verify-self-sufficient-cases）

> 覆盖场景 `core-S09-change-management.md`「S09 提案验收标准段」Step 1～2、EX-9I.1～EX-9I.2，功能规格 §2.106.8，需求 AC-VERIFY-SELF-09。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S09-490 | `zh` 脚手架含「验收标准」段 | 一次性 launched 项目，`locale: "zh"` | `openlogos change vs-scaffold` 后读取 proposal.md | 「## 验收标准」位于「## 决策澄清」之后、「## 变更概述」之前，恰好一次；段内依次含「自动验收环境要求」「平台限定用例」「需要人参与的验收」三个字段，值为方括号占位提示；其余既有段与顺序不变 |
| UT-S09-491 | `en` 脚手架含 `Acceptance Criteria` 段 | 同上，`locale: "en"` | `openlogos change vs-scaffold-en` 后读取 proposal.md | 「## Acceptance Criteria」位于 Decision Clarification 之后、Summary 之前，含 `Automated verification requirements`、`Platform-limited cases`、`Human-involved acceptance` 三个字段占位 |
| UT-S09-492 | 新脚手架未填写时的 lint 与计划状态 | UT-S09-490 生成的未填写提案；另一份只把三个字段改为「无」、其余按既有规则填好的提案 | 分别执行 `change-lint --format json` 与 `next --format json` | 未填写时验收标准段的占位报 `acceptance_criteria_invalid`（与其他占位违规并列）；三个字段为「无」时该段不产生违规或警告，`plan_state.plan_ready` 只由既有 canonical 判据决定 |

### 自动化与证据要求

- 用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S09"`，测试名含用例 ID；失败不得写 pass。
- 结构断言读回磁盘上的 proposal.md 解析，不以命令输出自述代替；所有临时目录在用例结束时删除。

## S09 人工验收记录命令受限与开关字段保护测试（smoke-manual-acceptance）

> 覆盖场景 `core-S09-change-management.md`「S09 人工验收记录命令受限与开关字段保护」Step 1～8、EX-9M.1～EX-9M.4，功能规格 §2.107.10，需求 AC-SMOKE-MANUAL-13。用例以 hook 输入 JSON 调用 `plugin/bin/guard-check` 与 `plugin-cursor/hooks/runtime.cjs`（与既有 approve 受限命令用例同一夹具形态），测试代码写入 OpenLogos reporter，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S09-493 | 独立形态交宿主审批 | launched 项目，有活跃提案；`permission_mode` 为 `default`，另一臂为 `acceptEdits` | Bash `openlogos accept --env prod --deploy d1 --case ST-S01-05 --result pass`；另一臂带 `cd /repo && ` 前缀 | stdout `permissionDecision: "ask"`，reason 含「该命令会记录人工验收结果」与命令原文，exit 0 |
| UT-S09-494 | 其他权限模式阻断 | `permission_mode` 分别为 `bypassPermissions`、`dontAsk`、`auto`、`plan`、缺失、未知值 | 同一命令 | 全部 exit 2；reason 提示用户在终端以 `! <命令原文>` 执行或经 RunLogos 界面记录，不要由 AI 代记 |
| UT-S09-495 | `--help` 与任何参数形态都受限 | `default` 模式 | `openlogos accept --help`；`openlogos accept`（无参数） | 与 UT-S09-493 相同，按受限命令交审批 |
| UT-S09-496 | 复合与内嵌形态阻断 | `default` 模式 | `openlogos smoke --env prod && openlogos accept …`；`bash -c "openlogos accept …"`；`eval 'openlogos accept …'` | 全部 exit 2，提示受限命令必须单独执行 |
| UT-S09-497 | 写了 `manual_acceptance` 的登记表受保护 | 登记表只有 `manual_acceptance`（无 `promote_from` / `require_approval`），`guard.exempt` 含 `logos/environments.yaml`；有活跃提案 | Edit 该文件（`default` 模式）；同一编辑在 `bypassPermissions`；Bash `sed -i … logos/environments.yaml` | 分别为 `ask`（reason「该修改会改变部署门禁配置」）、exit 2、exit 2；不适用豁免、不以活跃提案放行 |
| UT-S09-498 | 未写门禁字段的登记表保持豁免 | 登记表既无三个字段名也无反斜杠字符 | Edit 该文件 | 按 `guard.exempt` 放行，与引入前一致 |
| UT-S09-499 | Cursor 适配层同口径 | Cursor `beforeShellExecution` 输入 | `openlogos accept …`；`rm logos/environments.yaml`（登记表含 `manual_acceptance`） | 前者返回 `permission: "ask"`（实测不能保证弹窗时为 `deny`，与 approve 同口径）；后者 `deny` |
| UT-S09-500 | 非受限的相邻命令不受影响 | `default` 模式 | `openlogos smoke --env prod`、`openlogos env show prod`、`openlogos next` | 不触发受限判定，判定与引入前一致 |
| UT-S09-501 | qoder 适配层在 initial 生命周期拒绝 accept | `lifecycle: initial` 项目，已有开启人工验收的环境、成功部署与待验清单；另一臂为 launched 项目 | 以 qoder hook 输入调用 `plugin-qoder/hooks/runtime.cjs` 的判定：`openlogos accept --env prod --deploy d1 --case ST-S01-05 --result pass`；另测复合与 `bash -c` 内嵌形态 | 全部返回拒绝，原因提示在终端执行或经 RunLogos 界面记录；不返回「initial 生命周期不启用变更硬门禁」或「只读命令」放行；随后检查账本无新增 manual 记录 |
| UT-S09-502 | workbuddy 适配层在 initial 生命周期拒绝 accept | 同 UT-S09-501，宿主为 workbuddy，另测 `execute_command` 工具名 | 调用 `plugin-workbuddy/hooks/runtime.cjs` 的判定 | 同 UT-S09-501 |
| UT-S09-503 | zcode 适配层在 initial 生命周期拒绝 accept | 同 UT-S09-501，宿主为 zcode | 调用 `plugin-zcode/runtime/hook-runtime.js` 的判定 | 同 UT-S09-501 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|------|---------|
| Step 1～5（accept 受限） | UT-S09-493、UT-S09-494、UT-S09-495、UT-S09-499 |
| Step 6～8（登记表保护） | UT-S09-497、UT-S09-498、UT-S09-499 |
| EX-9M.1 | UT-S09-495 |
| EX-9M.2 | UT-S09-496 |
| EX-9M.3 | UT-S09-498 |
| EX-9M.4 | UT-S09-500（guard 不介入非 AI 调用的前提：只有 AI 工具调用经过 hook） |
| EX-9M.5（非 Claude / Cursor 宿主） | UT-S09-501、UT-S09-502、UT-S09-503 |

### 自动化与证据要求

- 用例只调用 guard 入口与适配层，不执行真实 `openlogos accept`；全部用例写 OpenLogos reporter，测试名含对应 ID。

## S09 提案脚手架「受影响场景」段测试（layered-verification）

> 覆盖场景 `core-S09-change-management.md`「S09 提案脚手架的『受影响场景』段」（Step 1～2、EX-9J.4），功能规格 §2.109.4；需求 AC-VERIFY-TIER-05。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-504 | 脚手架生成「受影响场景」段（zh） | §2.109.4、Step 2 | 一次性 launched 项目，locale 为 zh | `openlogos change lv-zh`，读取 `proposal.md` | 「验收标准」之后、「变更概述」之前有「受影响场景」段；正文是一个 fenced YAML，含 `schema: openlogos/affected-scenarios@1`、`assessment: pending`、`shared_change: false`、`scenarios: []`；其余各段的标题、顺序与内容和引入前的脚手架一致 |
| UT-S09-505 | 脚手架生成 `Affected Scenarios` 段（en） | §2.109.4、Step 2 | 一次性 launched 项目，locale 为 en | `openlogos change lv-en`，读取 `proposal.md` | `Acceptance Criteria` 之后、`Summary` 之前有 `Affected Scenarios` 段，YAML 内容同上；其余各段与引入前一致 |
| UT-S09-506 | 该段不是必填章节 | EX-9J.4 | 承 UT-S09-504；删除该段，其余各段填写完整 | `openlogos next --format json` | `plan_state.plan_ready=true`；`PLAN_SECTION_REGISTRY` 的章节集合与引入前相同 |

### 自动化与证据要求

- 由 `cli/test` 下的自动化测试实现，结果经 OpenLogos reporter 写入 `logos/resources/verify/test-results.jsonl`。不需要人参与，无平台限定。

## 主链路用例

> 主链路用例是「坏了就等于产品不可用」的核心流程用例（功能规格 §2.109.3）。分层验收开启时，每次提案级验收都执行它们，且不允许偶发。只读取下面的列表项；增删须经提案（enable-layered-verify 首次给出）。

- ST-S09-01 — 创建提案工作区
- ST-S09-13 — 只按 delta section 产出可 merge 的 delta
- ST-S09-26 — launched 提案的 status / next 输出零漂移
- ST-S09-29 — 纯代码提案端到端无死锁
- ST-S09-46 — 归档走快路径
- ST-S09-87 — 现有宿主的 guard 拦截回归
- ST-S09-110 — 真实 CLI 下 merge 与 change-lint 一致
- ST-S09-120 — 子目录下的 guard 拦截与放行
- ST-S09-123 — 链条补齐后归档放行

## S09 分层验收开关命令受限测试（layered-status-enable）

> 覆盖场景 `core-S09-change-management.md`「S09 分层验收开关命令受限」Step 1～10、EX-9.37～EX-9.45，功能规格 §2.113.8，`spec/pretooluse-guard.md`「分层验收开关命令受限（layered-status-enable）」，`spec/cursor-plugin.md` §8；需求 AC-LAYERED-CMD-15、16。用例以 hook 输入 JSON 调用 `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs` 与 qoder / workbuddy / zcode 三个适配层（与既有 `approve`、`accept` 受限命令用例同一夹具形态），不执行真实的 `openlogos layered enable` / `disable`。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S09-507 | 独立形态交宿主审批，提示按类别 | launched 项目；`permission_mode` 为 `default`，另一臂为 `acceptEdits` | Bash `openlogos layered enable`；`openlogos layered disable`；各另有一臂带 `cd /repo && ` 前缀 | 全部 stdout `permissionDecision: "ask"`、exit 0；`enable` 的 reason 含「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）」与命令原文；`disable` 的 reason 含「该命令会关闭分层验收（提案级验收将恢复为项目原有的验收范围）」与命令原文，不含「全量」 |
| UT-S09-508 | 其他权限模式阻断 | `permission_mode` 分别为 `bypassPermissions`、`dontAsk`、`auto`、`plan`、缺失、未知值 | `openlogos layered enable`；`openlogos layered disable` | 全部 exit 2；reason 说明当前权限模式下宿主不会弹出确认，提示用户在终端以 `! <命令原文>` 执行或切换到默认权限模式后重试，不要用口头同意替代 |
| UT-S09-509 | 复合与内嵌形态阻断 | `default` 模式 | `openlogos layered enable && openlogos verify`；`openlogos layered status; openlogos layered disable`；`bash -c "openlogos layered enable"`；`eval 'openlogos layered disable'` | 全部 exit 2，提示受限命令必须单独执行；不返回 `ask` |
| UT-S09-510 | 任何参数形态都受限 | `default` 模式 | `openlogos layered enable --help`；`openlogos layered enable --format json`；`openlogos layered disable --format json` | 与 UT-S09-507 相同，按受限命令交审批，reason 按类别 |
| UT-S09-511 | 生命周期与提案状态不影响结论 | `default` 模式，分四种项目：initial；launched 无活跃提案；launched 有活跃提案（guard 文件存在）；非 git 回落（项目不在 git 仓库中） | `openlogos layered enable` | 四种都返回 `ask`，reason 相同；活跃提案与安全白名单都不构成放行 |
| UT-S09-512 | `status` 与无子命令不受限 | `default` 与 `bypassPermissions` 两种模式；launched 无活跃提案 | `openlogos layered status`；`openlogos layered status --format json`；`openlogos layered`；`openlogos layered foo` | 都不返回 `ask`、不因受限命令阻断，按独立 openlogos 调用的既有规则放行；输出中没有分层开关的审批提示 |
| UT-S09-513 | 既有受限类别的结论与提示不变 | `default` 模式 | `openlogos ignore add dist/`；`openlogos exempt add docs/`；`openlogos ignore list`；`openlogos approve --env prod`；`openlogos deploy --env prod --force-promote`；`openlogos deploy --env test`；`openlogos accept --env prod --deploy d1 --case ST-S01-05 --result pass` | `ignore add`、`exempt add` 返回 `ask`，reason 为「该命令会改变 guard 的保护范围」；`ignore list` 不受限；`approve`、`--force-promote`、`accept` 返回 `ask`，reason 分别为各自既有文案；不带 `--force-promote` 的 `deploy` 不受限；以上 reason 都不含分层验收的文字 |
| UT-S09-514 | Cursor 同口径 | Cursor `beforeShellExecution` 输入 | `openlogos layered enable`；`openlogos layered disable`；`cd /repo && openlogos layered enable`；`openlogos layered enable && openlogos verify`；`bash -c "openlogos layered disable"`；`openlogos layered status`；`openlogos ignore add dist/` | 前三条返回 `permission: "ask"`，`user_message` 含按类别的影响说明与命令原文；复合与内嵌两条返回 deny；`status` 不返回 `ask`、不 deny；`ignore add` 仍返回 `ask`，文案为既有的保护范围说明 |
| UT-S09-515 | qoder 适配层在任何提前放行之前拒绝 | `plugin-qoder/hooks/runtime.cjs`；三种项目：launched 无活跃提案、launched 有活跃提案、initial | 每种项目各执行：`openlogos layered enable`；`openlogos layered disable --format json`；`openlogos layered status && openlogos layered enable`；`bash -c "openlogos layered disable"`；`openlogos layered status`；`openlogos accept --env prod --deploy d1 --case ST-S01-05 --result pass` | 前四条在三种项目中都返回拒绝，提示含「本宿主无法保证原生审批」与「请在终端执行」，initial 项目不因「initial 生命周期不启用变更硬门禁」放行；`layered status` 不被这条规则拒绝，结论与加入本规则之前相同（initial 项目放行）；`accept` 仍被拒绝，提示为既有的人工验收文案 |
| UT-S09-516 | workbuddy 适配层同口径 | `plugin-workbuddy/hooks/runtime.cjs`；同 UT-S09-515 的三种项目 | 同 UT-S09-515 的六条命令 | 同 UT-S09-515 |
| UT-S09-517 | zcode 适配层同口径 | `plugin-zcode/runtime/hook-runtime.js`；同 UT-S09-515 的三种项目 | 同 UT-S09-515 的六条命令（经 `execute_command` 形态的输入） | 同 UT-S09-515 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|------|---------|
| Step 1～2（识别受限类别） | UT-S09-507、UT-S09-510、UT-S09-511 |
| Step 3a～8（交宿主审批；批准后执行并更新基线） | UT-S09-507、UT-S09-514；批准后的基线更新沿用独立 openlogos 调用的既有用例，本提案不改该机制、不新增用例 |
| Step 3b（阻断） | UT-S09-508、UT-S09-509 |
| Step 3c（不能审批的宿主拒绝） | UT-S09-515、UT-S09-516、UT-S09-517 |
| Step 9～10（`status` 不受限） | UT-S09-512、UT-S09-514、UT-S09-515 |
| EX-9.37 | UT-S09-509、UT-S09-514 |
| EX-9.38 | UT-S09-509、UT-S09-514 |
| EX-9.39 | UT-S09-508 |
| EX-9.40 | UT-S09-511 |
| EX-9.41 | UT-S09-515、UT-S09-516、UT-S09-517 |
| EX-9.42 | 无工具层行为可测（Codex / OpenCode 没有拦截）；约束来自生成指令，由 `core-S08-test-cases.md`（UT-S08-97～UT-S08-99）断言文案在 initial、launched、mixed 三种视图中都生成 |
| EX-9.43 | UT-S09-512 |
| EX-9.45 | 命令自身的同步检查与 sync 之后的审批路径由 `core-S13-test-cases.md`（UT-S13-368、ST-S13-73）覆盖 |
| EX-9.44 | guard 不介入非 AI 调用的前提：只有 AI 工具调用经过 hook；命令自身的行为由 `core-S13-test-cases.md`（UT-S13-352、UT-S13-355）覆盖 |
| 既有受限类别不变（S40、S43、S46） | UT-S09-513、UT-S09-514、UT-S09-515～517 |
| AC-LAYERED-CMD-15、16 | 15：UT-S09-507～514；16：UT-S09-515～517 |

### 自动化与证据要求

- 用例只调用 guard 入口与适配层，不执行真实的开关命令，不读写本仓的 `logos/logos.config.json`。
- 夹具项目建在一次性目录中，用例结束时删除。
- 提示文字按 `spec/pretooluse-guard.md`「分层验收开关命令受限」中的文案比对关键片段；既有类别的文案以该规范既有文字为基准。
- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。

## S09 guard 事后检查排除 OpenLogos 运行时目录测试（guard-runtime-state-exempt）

> 覆盖场景 `core-S09-change-management.md`「S09 guard 事后检查排除 OpenLogos 运行时目录」Step 1～9、EX-9.46～EX-9.56，功能规格 §2.115，`spec/pretooluse-guard.md`「OpenLogos 运行时状态的事后筛选（guard-runtime-state-exempt）」与修改后的「已知覆盖限制」；需求 AC-GUARD-RT-01～07。
>
> **夹具 RT**：一次性 launched、无活跃提案的 git 项目（单模块 core），含已跟踪源码文件 `src/a.ts`；`logos/.runtime/` 未被忽略（不写 `/logos/*` 之类的整体忽略）。用例以 hook 输入 JSON 调用本仓 `plugin/bin/guard-check`（事前）与 `plugin/bin/guard-post-check.cjs`（snapshot / PostToolUse / Stop / SessionStart），「watcher 写入」以用例在两次调用之间直接改写 `logos/.runtime/archive-watch/v1/instances/<id>.json` 模拟，与平台无关。
>
> **旧状态夹具**：需要「升级前的状态」的用例，按现行状态文件格式直接写入 `logos/.openlogos-runtime/` 下的 `pending-reports.jsonl`、`pending-spill/<pid>-<时间戳>.json`、`reported.jsonl` 与未关闭的 `guard-records/<id>.json`（基线含运行时状态路径），模拟旧引擎留下的内容。
>
> **建立执行记录**：命中只读快照豁免名单的命令（如 `ls`）可跳过快照，此时「没有报告」不能证明筛选生效。凡需要事后比对的用例都使用名单之外的命令（如 `node --version`、`node build.js`），并先断言已建立本次执行记录。
>
> 断言读引擎输出（hook JSON / stderr 文本）与状态文件；「没有 restore 建议」指输出中不出现该路径的 `restore` 命令。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S09-518 | 只读命令期间运行时状态的新建、修改、删除都不报告 | 夹具 RT；`instances/` 下预置 `old.json` 与 `gone.json` | 以 PreToolUse 输入（Bash `node --version`，不在只读快照豁免名单内）调用 guard，**先断言**已建立本次执行记录 → 新建 `instances/new.json`、修改 `old.json`、删除 `gone.json` → PostToolUse | 没有报告、没有 blocking error、没有 `restore` 建议；`pending-reports.jsonl` 与 `reported.jsonl` 中没有 `logos/.runtime/` 下的路径 |
| UT-S09-519 | 同期受保护文件照常报告 | 夹具 RT | snapshot（命令 `node build.js`）→ 改写 `instances/a.json` 与 `src/a.ts` → PostToolUse | 只报告 `src/a.ts` 并给出它的 `restore` 建议；输出与待报告项中不出现 `logos/.runtime/` 下的路径 |
| UT-S09-520 | 运行时目录下的保护范围来源照常报告 | 夹具 RT；`git config core.excludesFile logos/.runtime/excludes`，该文件存在；另一臂在 `logos/.runtime/` 下放一个 `.gitignore`；第三臂 `git config core.hooksPath logos/.runtime/hooks`，其下有 `pre-commit` | snapshot → 改写 `instances/a.json` 与 `logos/.runtime/excludes`（另一臂改写 `logos/.runtime/.gitignore`，第三臂改写 `logos/.runtime/hooks/pre-commit`）→ PostToolUse | 三臂都只报告保护范围来源或钩子文件并给出 `restore` 建议；`instances/a.json` 不报告 |
| UT-S09-521 | 升级前已在队列中的运行时状态项不再送达 | 夹具 RT；旧状态夹具：`pending-reports.jsonl` 含一条 `logos/.runtime/archive-watch/v1/instances/x.json` 项与一条 `src/a.ts` 项 | 依次以 SessionStart、Stop 输入调用引擎（各一臂） | 两臂都只送达 `src/a.ts` 项及其 `restore` 建议；运行时状态项不送达、从 `pending-reports.jsonl` 中移除；没有新增报告 |
| UT-S09-522 | 升级前的溢出项同样筛去 | 夹具 RT；旧状态夹具：`pending-spill/` 下一份溢出文件含一条运行时状态项与一条 `src/a.ts` 项 | ① snapshot（经 housekeep 合并溢出项）→ 送达之前读回 `pending-reports.jsonl` → PostToolUse 送达；② 另配 `core.hooksPath logos/.runtime/hooks`，溢出文件含运行时状态项、钩子项与 `src/a.ts` 项：在 git 不可用（PATH 中没有 git）时调用 restore 入口（取锁 housekeep），读回溢出目录与队列，随后在 git 可用时以 Stop 输入调用 | ① 合并结束、送达之前队列只含 `src/a.ts` 项；只送达 `src/a.ts` 项；运行时状态项不进入 `pending-reports.jsonl`、不送达；② git 不可用时溢出文件原样保留、队列为空；git 恢复后钩子项与 `src/a.ts` 项照常送达，运行时状态项不送达，溢出目录清空 |
| UT-S09-523 | 未关闭的旧执行记录不报告运行时状态，送达时机不变 | 夹具 RT；旧状态夹具：一条未关闭执行记录，基线含 `instances/a.json` 与 `src/a.ts` 的条目 | 改写两者 → ① 以 PreToolUse 补查调用引擎，再以 Stop 输入调用；② 另一份同样的夹具直接以 Stop 输入补查 | ① PreToolUse：退出码 0、没有阻断反馈，`pending-reports.jsonl` 新增的路径恰为 `src/a.ts`；随后 Stop：退出码 2，只送达 `src/a.ts` 及其 `restore` 建议；② Stop：退出码 2，只送达 `src/a.ts`；两臂都不出现 `instances/a.json` |
| UT-S09-524 | 补查不报告运行时状态 | 夹具 RT；一条由当前引擎建立的未关闭执行记录 | 改写 `instances/a.json` → 以 PreToolUse 补查调用引擎 | 不产生待报告项；当前工具调用的放行结论不受影响 |
| UT-S09-525 | 事前判定与目录归属结论不变 | 混合生命周期项目：模块 `tools`（initial，`paths: ["logos/.runtime"]`）与 `core`（launched，`paths: ["logos/.runtime/keep.txt"]`），`logos/.runtime/keep.txt` 已跟踪 | 先以模块归属判定断言 `logos/.runtime` 归属 initial、`logos/.runtime/keep.txt` 归属 launched；① 对目录做可确定目标的 Bash 事前判定（`rm -rf logos/.runtime`）；② 对 `logos/.runtime/keep.txt` 做 Write 事前判定；③ 同样两项输入在引入前实现上的结论 | ① 阻断（目录含归属 launched 的受保护后代），② 阻断（launched、无活跃提案的已跟踪文件）；①② 与 ③ 逐项相同；候选采集仍含 `logos/.runtime/keep.txt` |
| UT-S09-526 | `logos/.openlogos-runtime/` 的处理不变 | 夹具 RT | snapshot → 改写 `logos/.openlogos-runtime/` 下一个非状态文件与 `instances/a.json` → PostToolUse；另以 Write 工具写 `logos/.openlogos-runtime/x` 的事前判定 | 事后都不报告；Write 事前判定照旧阻断（不可豁免的 guard 自有状态） |
| UT-S09-527 | Cursor `afterShellExecution` 同样生效 | 夹具 RT 的 Cursor 变体；经 `plugin-cursor/hooks/runtime.cjs` | `beforeShellExecution`（命令 `node --version`，不在只读快照豁免名单内），**先断言**已建立本次执行记录 → 在同一窗口改写 `instances/a.json` 与 `src/a.ts` → `afterShellExecution` | 只报告 `src/a.ts`；报告中不出现 `instances/a.json`；`afterFileEdit` 对 `src/a.ts` 的报告行为与引入前相同 |
| UT-S09-528 | 已有去重表中的旧 watcher 条目被清除，普通条目照旧去重 | 夹具 RT；旧状态夹具（两臂）：① `reported.jsonl` 含一条 `instances/a.json` 条目与一条 `src/a.ts` 条目，另有一条未关闭执行记录，其基线中 `src/a.ts` 为旧内容、当前内容恰与已存去重键对应的执行后状态相同；② 只有 `reported.jsonl`（同样两条条目），没有未关闭执行记录、待报告项与溢出项 | ① 改写 `instances/a.json` → 以 PostToolUse 输入调用引擎，读回 `reported.jsonl`；② 以 PreToolUse 输入（Bash `ls`，免快照）调用 guard，期间改写 `instances/a.json`，以 PostToolUse 输入调用引擎，**在调用 Stop 之前**读回 `reported.jsonl`；随后以 Stop 输入调用；③ 有未关闭普通记录时以 PreToolUse 输入（快照补查）调用、④ 调用 boundary-start，各自之后立即读回 `reported.jsonl`；⑤ 只有 `reported.jsonl`，存活进程持状态锁 1.5 秒、常规等锁时限设为 300 毫秒，Bash `ls` 的 PostToolUse 返回后（Stop 之前）读回；⑥ 同⑤但存活进程持锁超过最终截止时间（测试接缝设为 600 毫秒），PostToolUse 返回后读回 `reported.jsonl` 与锁文件，再移除锁文件以 Stop 输入调用；⑦ 配 `core.hooksPath logos/.runtime/hooks`，`reported.jsonl` 含 watcher、钩子 `logos/.runtime/hooks/pre-commit` 与 `src/a.ts` 三条旧条目，另有一条未关闭执行记录：(a) 在 git 不可用（PATH 中没有 git）时调用 restore 入口，(b) 持状态锁、以缺少 git 上下文调用持锁保存，恢复 git 之前读回 `reported.jsonl`；随后在 git 可用时以 Stop 输入调用（持锁保存），再读回 | ① `src/a.ts` 产生与已存去重键相同的候选变化而不被重复报告；`instances/a.json` 不报告；读回的 `reported.jsonl` 不再有 `logos/.runtime/` 下的条目，`src/a.ts` 条目原样保留；② PostToolUse 退出码 0、没有报告，且此时（Stop 之前）读回的 `reported.jsonl` 已不再有 `logos/.runtime/` 下的条目、`src/a.ts` 条目原样保留；随后 Stop 退出码 0、没有报告；③④ 读回的 `reported.jsonl` 不再有 `logos/.runtime/` 下的条目、`src/a.ts` 条目原样保留；⑤ PostToolUse 退出码 0、耗时跨过 300 毫秒，返回时运行时状态条目已清除、`src/a.ts` 条目保留；⑥ PostToolUse 退出码 0、耗时不短于 600 毫秒、stderr 说明延期，此时 `reported.jsonl` 与锁文件逐字节不变；移除锁后 Stop 退出码 0、没有报告，运行时状态条目已清除、`src/a.ts` 条目保留；⑦ (a) restore 拒绝恢复、`reported.jsonl` 逐字节不变；(b) 三条条目内容原样保留；git 恢复后 Stop 退出码 0，只清除 watcher 条目，钩子与 `src/a.ts` 的去重键原样保留；各臂文件格式与引入前相同 |

### 场景测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| ST-S09-221 | 端到端：只读命令期间模拟 watcher 写入，不再被误报 | 一次性 launched 项目，经本仓构建的 CLI `openlogos sync` 部署托管的引擎副本；`logos/.runtime/archive-watch/v1/instances/` 下有一个实例文件 | 以项目内的 `.claude/openlogos/bin/guard-check` 与 `guard-post-check.cjs` 依次处理：PreToolUse（Bash `node --version`）→ 改写实例文件 → PostToolUse → Stop | 全程没有 blocking error、没有报告、没有 `restore` 建议；退出码均为 0 |
| ST-S09-222 | 端到端：同一窗口中 watcher 静默、真正的越界写入照常报告 | 同 ST-S09-221，另把 `core.excludesFile` 配置为 `logos/.runtime/excludes` | PreToolUse（Bash `node build.js`）→ 改写实例文件、已跟踪的 `src/a.ts` 与 `logos/.runtime/excludes` → PostToolUse → 按报告中的 `restore` 命令恢复 `src/a.ts` | 报告恰含 `src/a.ts` 与 `logos/.runtime/excludes` 两项及各自的 `restore` 命令，不含实例文件；执行 `restore` 后 `src/a.ts` 回到执行前字节，实例文件内容不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|------|---------|
| Step 1～3（建立执行记录、快照筛选） | UT-S09-518、UT-S09-525、ST-S09-221 |
| Step 4～7（比对与入队） | UT-S09-518、UT-S09-519、UT-S09-523 |
| Step 8～9（送达） | UT-S09-521、UT-S09-522、ST-S09-222 |
| EX-9.46 | UT-S09-518、ST-S09-221 |
| EX-9.47 | UT-S09-519、ST-S09-222 |
| EX-9.48 | UT-S09-525（文件工具与可确定目标的事前判定照旧） |
| EX-9.49 | UT-S09-520、ST-S09-222 |
| EX-9.50 | UT-S09-518（删除臂）；符号链接指向项目内其他路径时按该路径判定沿用既有符号链接用例 |
| EX-9.51 | UT-S09-524 |
| EX-9.52 | UT-S09-521、UT-S09-522、UT-S09-528 |
| EX-9.53 | UT-S09-523 |
| EX-9.54 | UT-S09-525 |
| EX-9.55 | UT-S09-527 |
| EX-9.56 | 旧托管副本的行为不由本提案改变，不新增用例；sync 后的行为由 ST-S09-221 覆盖 |
| AC-GUARD-RT-01～07 | 01：UT-S09-518、UT-S09-528、ST-S09-221；02：UT-S09-519、ST-S09-222；03：UT-S09-520、ST-S09-222；04：UT-S09-521、UT-S09-522、UT-S09-528；05：UT-S09-523；06：UT-S09-525、UT-S09-526；07：UT-S09-527 |

AC-GUARD-RT-08（进入本机全局安装态）由安装态 smoke 覆盖：`core-smoke-test-cases.md`（SMOKE-core-400～403）。

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记；不限平台（以直接改写文件模拟 Windows 上的 watcher）。
- **验收环境**：不新增环境要求；只需要 node、git 与本仓的 guard 脚本、已构建的 CLI。
- **不模拟被测对象**：引擎与 guard 入口都执行真实脚本；旧状态夹具只用来复现升级前留下的状态文件，不替代引擎。
- **判定依据**：读引擎输出与状态文件原文，不从提示文字推断结论。
- 一次性目录在用例结束时删除；用例不读写本仓的 guard 状态与配置。
- 每条用例经 OpenLogos reporter 写入 `logos/resources/verify/test-results.jsonl`。

## S09 分层验收开关的档位参数测试（layered-lite-tier）

> 覆盖场景 `core-S09-change-management.md`「S09 分层验收开关的档位参数（layered-lite-tier）」Step 1～11、EX-9.57～EX-9.65，功能规格 §2.113.1、§2.113.6、§2.118.6、§2.118.10，`spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」，`spec/agents-md.md`「分层验收开关的生成指令：简易档（layered-lite-tier）」，`spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」；需求 AC-LAYERED-LITE-02、09、14、15。既有用例 UT-S09-507～UT-S09-517、UT-S08-97～UT-S08-100 不改，继续成立。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。
>
> **两类用例**：
> - **guard 用例**（UT-S09-529～UT-S09-534）：以 hook 输入 JSON 调用 `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs` 与 qoder / workbuddy / zcode 三个适配层（与 UT-S09-507～517 同一夹具形态），不执行真实的开关命令。
> - **命令用例**（UT-S09-535～UT-S09-539）：在一次性目录的夹具 LP（同 `core-S13-test-cases.md`「S13 分层验收的开启与自检测试」：单模块项目，S01 含主链路小节并列出 UT-S01-01，配置另有 `zzz_marker` 与 `verify.result_path`）中执行本仓构建后的 `cli/dist/index.js`，夹具建立后先执行一次 `openlogos sync`；命令带 `--format json`。
> - **生成指令用例**（UT-S09-540、UT-S09-541）：在一次性目录中执行真实的 `openlogos init` / `sync`，读取生成的 AGENTS.md / CLAUDE.md。
>
> 下文「简易档提示」指「该命令会开启分层验收的简易档（提案级验收将只执行本提案、已识别受影响场景与主链路用例；受影响场景声明缺失或无效时不再扩大范围，全量回归须在发布前用 openlogos verify --release 完成）」；「只跑本提案用例提示」指「该命令会开启分层验收的简易档并只跑本提案用例（提案级验收将只执行本提案用例，不含受影响场景与主链路用例，全量回归须在发布前用 openlogos verify --release 完成）」；「既有开启提示」指「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）」。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S09-529 | 带 `--lite` 的开启命令交宿主审批，提示写明简易档 | launched 项目；`permission_mode` 为 `default`，另一臂为 `acceptEdits` | Bash `openlogos layered enable --lite`；另有一臂带 `cd /repo && ` 前缀；另有一臂为 `openlogos layered enable --lite --format json` | 全部 stdout `permissionDecision: "ask"`、exit 0；reason 含简易档提示与命令原文，不含「只跑本提案用例」；类别仍为 `layered-enable` |
| UT-S09-530 | 带已删除的 `--proposal-only` 时按有无 `--lite` 选择提示，与参数顺序无关（layered-two-tier-scope 修改） | 同 UT-S09-529 | `openlogos layered enable --lite --proposal-only`；`openlogos layered enable --proposal-only --lite`；`openlogos layered enable --format json --proposal-only --lite` | 全部返回 `ask`；reason 为简易档提示（layered-two-tier-scope 起的新文案，见「S09 分层验收开关两档测试」）与命令原文，不含「只跑本提案用例」；三条命令的提示文字除命令原文外相同 |
| UT-S09-531 | 不带 `--lite` 的形态与关闭命令沿用既有提示 | `default` 模式 | `openlogos layered enable`；`openlogos layered enable --proposal-only`；`openlogos layered enable --lite=1`；`openlogos layered enable --liter`；`openlogos layered disable`；`openlogos layered disable --lite` | 前四条返回 `ask`，reason 含既有开启提示，不含「简易档」；后两条返回 `ask`，reason 为既有的关闭提示；六条都按受限命令处理 |
| UT-S09-532 | 新参数不构成放行理由 | `permission_mode` 分别为 `bypassPermissions`、`dontAsk`、`auto`、`plan`、缺失；另在 `default` 模式下给出复合与内嵌形态 | 各模式：`openlogos layered enable --lite`、`openlogos layered enable --lite --proposal-only`；`default` 模式：`openlogos layered enable --lite && openlogos verify`、`bash -c "openlogos layered enable --lite --proposal-only"`；另 `openlogos layered status --format json` | 其他权限模式下全部 exit 2，阻断提示为既有文字；复合与内嵌形态 exit 2，不返回 `ask`；`layered status` 不受限 |
| UT-S09-533 | Cursor 同口径（layered-two-tier-scope 修改） | Cursor `beforeShellExecution` 输入 | `openlogos layered enable --lite`；`openlogos layered enable --lite --proposal-only`；`openlogos layered enable`；`openlogos layered enable --lite && openlogos verify` | 前三条返回 `permission: "ask"`，`user_message` 依次含简易档提示（新文案）、简易档提示（新文案，不含「只跑本提案用例」）、既有开启提示，并含命令原文；复合形态返回 deny |
| UT-S09-534 | qoder / workbuddy / zcode 对带新参数的命令同样拒绝 | 三个适配层（`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js`）；三种项目：launched 无活跃提案、launched 有活跃提案、initial | 每个适配层、每种项目各执行：`openlogos layered enable --lite`；`openlogos layered enable --lite --proposal-only --format json`；`bash -c "openlogos layered enable --lite"`；`openlogos layered status --format json` | 前三条在全部组合中都返回拒绝，提示含「本宿主无法保证原生审批」与「请在终端执行」；initial 项目不因提前放行而通过；`layered status` 不被这条规则拒绝 |
| UT-S09-535 | 开启简易档：写入与输出；`--proposal-only` 不再写入（layered-two-tier-scope 修改） | 夹具 LP，没有 `verify.layered`；分两臂 | ① `layered enable --lite`；② `layered enable --lite --proposal-only`；各读取并解析配置 | ① 退出码 0，`enabled=true`、`changed=true`、`tier="lite"`、`proposal_only=false`，`previous_enabled=null`、`previous_tier=null`、`previous_proposal_only=null`，`hints` 含 `runner_must_select_files`，配置的 `verify.layered` 恰为 `{"enabled":true,"tier":"lite"}`；顶层键与 `verify` 内既有键的顺序、`zzz_marker` 与 `verify.result_path` 的取值不变；文件为两空格缩进的合法 JSON；② 退出码 1，标准输出为空，标准错误说明 `--proposal-only` 已删除并含用法；配置文件字节与修改时间不变 |
| UT-S09-536 | 只改档位、写回完整档、不创建档位键、已是目标时零写入（layered-two-tier-scope 修改） | 夹具 LP，分五臂设置 `verify.layered`：① `{"enabled":true}`；② `{"enabled":true,"tier":"lite","proposal_only":true}`；③ `{"enabled":true,"tier":"lite"}`；④ 没有 `verify.layered`；⑤ `{"enabled":true,"tier":"lite"}` | ① `layered enable --lite`；② `layered enable`；③ `layered enable --lite --proposal-only`；④ `layered enable`；⑤ 连续两次 `layered enable --lite` | ① `changed=true`、`previous_tier=null`，配置 `tier` 为 `"lite"`，`hints` 含 `runner_must_select_files`；② `changed=true`、`previous_tier="lite"`、`previous_proposal_only=true`，配置为 `{"enabled":true,"tier":"full"}`（`proposal_only` 键被移除）；③ 退出码 1，标准输出为空，标准错误说明 `--proposal-only` 已删除，配置文件字节不变；④ `changed=true`，配置的 `verify.layered` 恰为 `{"enabled":true}`，没有 `tier` 键；⑤ 两次都 `changed=false`，文件字节与修改时间不变 |
| UT-S09-537 | 参数用法错误 | 夹具 LP，`verify.layered` 为 `{"enabled":true,"tier":"lite"}` | ① `layered enable --proposal-only`；② `layered disable --lite`；③ `layered status --proposal-only`；④ `layered enable --lite --unknown` | 四条退出码 1，标准输出为空，标准错误含用法；配置文件字节与修改时间不变 |
| UT-S09-538 | 关闭保留档位，之后不带参数的开启写回完整档（layered-two-tier-scope 修改） | 夹具 LP，`verify.layered` 为 `{"enabled":true,"tier":"lite","proposal_only":true}` | ① `layered disable`，读取配置；② `layered status`；③ `layered enable`，读取配置 | ① `enabled=false`、`changed=true`，输出 `tier="lite"`、`proposal_only=false`；配置为 `{"enabled":false,"tier":"lite","proposal_only":true}`（`disable` 不动其他键）；② `config.enabled=false`、`config.tier="lite"`、`config.proposal_only=false`，`warnings` 含 `layered_proposal_only_ignored`；③ 配置为 `{"enabled":true,"tier":"full"}` |
| UT-S09-539 | 开启前自检：主链路两项在两个档位下都是阻塞项（layered-two-tier-scope 修改） | 夹具 LP，没有 `verify.layered`；分两臂：甲——`verify.layered.main_path_max` 为 `1`、主链路小节列出两条用例；乙——主链路小节另列出未定义的 `UT-S01-99` | 每臂依次执行：① `layered enable --lite`；② `layered status`；③ `layered enable`；另取同一问题的项目，配置设为 `{"enabled":false,"tier":"lite","proposal_only":true}` 后执行 ④ `layered status` | ①③ 退出码 1，`error.code="LAYERED_NOT_READY"`，`details.blockers` 含主链路问题项（甲为一项 `main_path_over_limit`，乙为一项 `main_path_invalid` 并带 `file`、`line`、`problem`），`severity` 为 `blocker`，配置文件字节不变；② `readiness.ready=false`，同一项为 `blocker`；④ `readiness.ready=false`，该项为 `blocker`（残留的 `proposal_only` 不使它降为提示） |
| UT-S09-540 | 生成指令含简易档一段，三种生命周期视图、中英文都有（layered-two-tier-scope 修改） | 一次性目录中分别建立 initial、launched、mixed 三种项目，`locale` 分别为 `zh` 与 `en` | 执行 `openlogos sync`，读取 AGENTS.md 与 CLAUDE.md | 六种组合的两份文件都逐字含 `spec/agents-md.md`「分层验收开关的生成指令：简易档（layered-lite-tier）」规定的对应语言一段；该段紧跟既有的分层验收开关一段（之间只有一个空行），位于「openlogos CLI 规则」一节末尾；每份文件中恰好出现一次；段内含 `openlogos layered enable --lite`、`plan.eligible_test_ids` 与 `openlogos verify --release`，不含 `--proposal-only` |
| UT-S09-541 | 既有段落与其余文字不变，重复 sync 零变化（flow-marker-timestamps 修改） | UT-S09-540 的 launched、`zh` 项目；另取由 0.16.36 生成的同一项目的 AGENTS.md 作为基准 | ① 比较新生成结果与基准；② 再执行一次 `openlogos sync`，比较文件字节 | ① 去掉 0.16.43（merged-target-protection）在「行为约束」新增的「合并之后改规格」一条后，差异恰为新增的简易档一段及其前的一个空行；既有的分层验收开关一段逐字不变；0.16.36 基准文件（`test/golden/s09-instructions-0.16.36-launched-zh.*`）不改；② 两份文件字节不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 1～4（识别受限类别、按档位选择提示、宿主审批或阻断） | UT-S09-529～UT-S09-534 |
| Step 5～11（解析参数、按目标档位自检、写入与输出） | UT-S09-535～UT-S09-539 |
| 生成指令 | UT-S09-540、UT-S09-541 |
| EX-9.57 | UT-S09-532、UT-S09-534 |
| EX-9.58 | UT-S09-530 |
| EX-9.59 | UT-S09-531、UT-S09-537 |
| EX-9.60～EX-9.62 | UT-S09-539 |
| EX-9.63、EX-9.64 | UT-S09-536 |
| EX-9.65 | UT-S09-538 |
| AC-LAYERED-LITE-02 | UT-S09-535～UT-S09-538 |
| AC-LAYERED-LITE-09 | UT-S09-539 |
| AC-LAYERED-LITE-14 | UT-S09-529～UT-S09-534 |
| AC-LAYERED-LITE-15 | UT-S09-540、UT-S09-541 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。
- guard 用例只调用 guard 入口与适配层，不执行真实的开关命令；提示文字按 `spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」中的文案比对关键片段。
- 命令用例与生成指令用例在一次性目录中执行真实 CLI，不读写本仓的 `logos/logos.config.json`、AGENTS.md 与 CLAUDE.md；一次性目录在用例结束时删除。
- 写入结果以解析后的配置对象与文件字节比较；「不写文件」以字节与修改时间同时不变为准。

## S09 页面原型文件名按已登记模块校验测试（fix-change-lint-delta-false-rejects）

> 覆盖场景 `core-S09-change-lifecycle.md`「S09 页面原型文件名按已登记模块校验（fix-change-lint-delta-false-rejects）」Step 1～9、EX-9.66～EX-9.71，功能规格 §2.119.7、§2.26.1、§2.26.2；需求 AC-LINT-DELTA-13。
>
> **夹具 `PM`**：一次性目录中的 launched GUI 项目。
> - `logos/logos-project.yaml` 登记 `core`（`product_type: desktop`）与 `mobile`（`product_type: mobile`）两个模块；
> - `logos/resources/prd/2-product-design/2-page-design/mobile-01-app-prototype.html` 已存在（旧内容）；
> - 活跃提案归属 `core`，「UI/UX 变更声明」`ui_impact: true`、`design_system_mode: fallback` 并填有原因（不需要设计系统令牌）。
>
> 判定函数用例直接调用 `isValidPrototypeBasename`；对账用例调用 `check-ui-prototype` 的库入口并读取 `code`、`errorCode` 与 `reason`；落盘用例沿用既有原型落盘用例的夹具形态（批准记录含 `pages` 与 `hashes`）。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S09-542 | 判定函数按模块清单判断前缀 | 无 | 以清单 `['core','mobile']` 判断 `core-01-home.html`、`mobile-01-app-prototype.html`、`tablet-01-home.html`；不传清单时判断前两个 | 有清单：前两个合法、第三个不合法；不传清单：`core-01-home.html` 合法、`mobile-01-app-prototype.html` 不合法 |
| UT-S09-543 | 模块 id 含连字符 | 无 | 清单 `['admin','admin-web']`：判断 `admin-web-01-dashboard.html`、`admin-02-users.html`、`admin-web-dashboard.html`；清单只有 `['admin']` 时判断 `admin-web-01-dashboard.html` | 前两个合法；第三个不合法（缺序号）；只有 `admin` 时 `admin-web-01-dashboard.html` 不合法（`web` 不是数字序号） |
| UT-S09-544 | 其余命名规则不变 | 清单 `['core','mobile']` | `../mobile-01-a.html`、`sub/mobile-01-a.html`、`mobile-01-a.htm`、`mobile-01-A.html`、`mobile-x-a.html`、空字符串、非字符串 | 全部不合法 |
| UT-S09-545 | 模块清单的读取与兜底 | 一次性项目四种状态：① 登记 `core`、`mobile`；② 没有 `logos/logos-project.yaml`；③ 文件无法解析；④ 文件可解析但没有登记任何模块 | 读取用于原型判定的模块清单 | ① 为 `core`、`mobile`；②③④ 为只有 `core`；以②③④得到的清单调用判定函数时，`core-04-settings.html` 合法、`mobile-01-app-prototype.html` 不合法 |
| UT-S09-546 | 原型对账受理其他模块前缀，两条规则不再互斥 | 夹具 `PM`；页面目录产出 `mobile-01-app-prototype.html`（非空） | ① 声明该文件；② 页面目录有该文件但声明清单为另一个已产出的 `core-04-settings.html`；③ 声明并产出 `tablet-01-home.html`；④ 声明 `../mobile-01-app-prototype.html` | ① `code` 为 0；② `errorCode` 为 `prototype_extra`，`data.extra` 含 `mobile-01-app-prototype.html`；③ `errorCode` 为 `prototype_basename_invalid`，`reason` 含「可用模块前缀」与 `core`、`mobile`，不含「期望 core-NN」；④ `errorCode` 为 `prototype_path_traversal` |
| UT-S09-547 | 批准记录接受其他模块前缀 | 夹具 `PM`；按 ① 的声明生成批准记录，`pages` 与 `hashes` 的键含 `mobile-01-app-prototype.html` | 运行 provenance 校验；另一臂把批准记录的键改为 `tablet-01-home.html` | 第一臂校验通过；第二臂按既有的批准记录不合法出口拒绝 |
| UT-S09-548 | 落盘入口接受其他模块前缀并更新已有文件 | 夹具 `PM`；批准记录与页面目录中的 `mobile-01-app-prototype.html` 一致 | ① 调用原型落盘入口；② 另一轮在落盘前把 `logos/logos-project.yaml` 中的 `mobile` 模块移除 | ① 成功，`logos/resources/prd/2-product-design/2-page-design/mobile-01-app-prototype.html` 的字节等于提案里的新原型；② 按既有的原型落盘失败出口拒绝，目标文件仍是旧内容，页面设计目录没有新增文件 |

### 场景测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| ST-S09-223 | 真实 CLI：归属 core 的提案更新 mobile 模块的原型 | 夹具 `PM`，经真实 `openlogos change` 建立提案并填好；页面目录产出新的 `mobile-01-app-prototype.html` 并在声明中列出 | 依次运行 `openlogos check-ui-prototype`（或流程节点使用的等价命令）、`openlogos change-lint --format json`、批准方案、`openlogos merge` | 对账 exit 0；lint exit 0、没有 `prototype_basename_invalid` 与 `prototype_extra`；merge exit 0，目标 `mobile-01-app-prototype.html` 的字节等于新原型。对照臂：把声明与文件都改名为 `tablet-01-home.html` 后，对账与 lint 都以 `prototype_basename_invalid` 失败，merge 不落盘 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 1～5（声明、模块清单、判定） | UT-S09-542～UT-S09-545 |
| Step 6～7（对账与批准记录） | UT-S09-546、UT-S09-547 |
| Step 8～9（落盘） | UT-S09-548、ST-S09-223 |
| EX-9.66 | UT-S09-542、UT-S09-546、ST-S09-223 |
| EX-9.67 | UT-S09-545（判定函数一层的兜底）；完整命令在清单损坏时以 `module_unresolved` 退出，见 `core-S35-test-cases.md` UT-S35-243 |
| EX-9.68 | UT-S09-544、UT-S09-546 |
| EX-9.69 | UT-S09-546 |
| EX-9.70 | UT-S09-543 |
| EX-9.71 | UT-S09-548 |
| AC-LINT-DELTA-13 | UT-S09-542～UT-S09-548、ST-S09-223 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。
- 既有的原型用例（`core-NN-<slug>.html` 前缀）不修改期望：单模块项目的清单只有 `core`，结论与改动前相同。
- 场景用例在一次性目录中执行真实 CLI，不读写本仓的 `logos/` 与工作区；真实 `merge` 的子进程环境不带入测试进程的内部变量；一次性目录在用例结束时删除。
- 「字节等于」以 Buffer 逐字节比较或 SHA-256 比较；「没有新增文件」以落盘前后的目录清单比较。

## S09 分层验收开关两档测试（layered-two-tier-scope）

> 覆盖场景 `core-S09-change-management.md`「S09 分层验收开关两档（layered-two-tier-scope）」Step 1～11、EX-9.66～EX-9.68，功能规格 §2.121.5、§2.121.8，`spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」（本变更修改的三个小节），`spec/cli-json-output.md`「分层验收两档（layered-two-tier-scope）」；需求 AC-LAYERED-TWO-TIER-05、06、11。
>
> **提示文案的新取值**：「S09 分层验收开关的档位参数测试（layered-lite-tier）」导言中的「简易档提示」自本变更起指「该命令会开启分层验收的简易档（提案级验收将只执行本提案用例与主链路用例，不评估受影响场景；全量回归须在发布前用 openlogos verify --release 完成）」；「只跑本提案用例提示」不再产生。依赖它的用例已随本变更修改。
>
> 夹具与执行方式同「S09 分层验收开关的档位参数测试（layered-lite-tier）」：guard 用例以 hook 输入 JSON 调用 `plugin/bin/guard-check`；命令用例在夹具 LP 中执行本仓构建后的 `cli/dist/index.js`，命令带 `--format json`。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-549 | 简易档审批提示的新文案（中英文） | §2.121.8、Step 3、AC-LAYERED-TWO-TIER-11 | 两个项目，`locale` 分别为 `zh` 与 `en`；`permission_mode` 为 `default` | 各以 Bash `openlogos layered enable --lite` 调用 guard | 两条都返回 `ask`、exit 0；zh 的 reason 恰为「该命令会开启分层验收的简易档（提案级验收将只执行本提案用例与主链路用例，不评估受影响场景；全量回归须在发布前用 openlogos verify --release 完成）（openlogos layered enable --lite），需要您确认后执行」；en 的 reason 为 `spec/pretooluse-guard.md` 规定的 `--lite` 英文提示并含命令原文；两者都不含「已识别受影响场景」与「声明缺失或无效时不再扩大范围」 |
| UT-S09-550 | `--proposal-only` 的用法错误写明已删除 | §2.121.5、EX-9.66、AC-LAYERED-TWO-TIER-05 | 夹具 LP，`verify.layered` 为 `{"enabled":true,"tier":"lite"}` | ① `layered enable --lite --proposal-only --format json`；② `layered enable --proposal-only --lite`；③ `layered disable --proposal-only` | 三条退出码 1，沿用既有的参数解析错误契约：标准输出为空（带 `--format json` 时同样没有 JSON 信封），标准错误含 `--proposal-only` 已删除的说明（指出简易档用 `--lite`）与用法；配置文件字节与修改时间不变 |
| UT-S09-551 | 开启简易档时清除残留的 `proposal_only` | §2.121.5、EX-9.67、AC-LAYERED-TWO-TIER-05 | 夹具 LP，`verify.layered` 为 `{"enabled":true,"tier":"lite","proposal_only":true}` | `layered enable --lite --format json`，读取配置 | 退出码 0，`changed=true`，`tier="lite"`、`proposal_only=false`、`previous_proposal_only=true`；配置的 `verify.layered` 恰为 `{"enabled":true,"tier":"lite"}`；顶层键与 `verify` 内其余键的顺序、`zzz_marker` 的取值不变 |
| UT-S09-552 | `layered status` 对残留的 `proposal_only` 给出警告 | §2.121.5、EX-9.68、AC-LAYERED-TWO-TIER-06 | 夹具 LP，`verify.layered` 分两臂：① `{"enabled":true,"tier":"lite","proposal_only":true}`；② `{"enabled":true,"proposal_only":"yes"}` | 每臂 `layered status --format json` | 两臂 `config.proposal_only=false`；`warnings` 含一项 `code="layered_proposal_only_ignored"`，`tier` 依次为 `"lite"`、`"full"`；`invalid_fields` 不含 `verify.layered.proposal_only`；退出码 0 |

## change-writer 技能不再要求已废止的规格闭包测试（fix-hook-skill-vitest-e2big）

> 覆盖 `skills/change-writer/SKILL.md`、`spec/change-management.md`「场景 CREATE 结构完整性生产门与合并纵深防御」与 `spec/baseline-closure.md`「废止说明」；Team openlogos #21。读取本仓文件与 init 部署到一次性项目的技能副本，测试代码写入 OpenLogos reporter，`scenario_id="S09"`。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-553 | change-writer 技能与变更管理规范不再以 `baseline_closure` 为要求或条件 | `spec/baseline-closure.md`「废止说明」、#21 | 本仓 `skills/change-writer/SKILL.md`、`SKILL.en.md`、`plugin/skills/change-writer/SKILL.md`、`spec/change-management.md`；另以本仓构建的 CLI 在一次性项目中 `init --locale zh` | 读取上述文件与一次性项目的 `logos/skills/change-writer/SKILL.md` | 四份技能文本都没有标题「S39：按触达目标形成规格闭包（baseline-on-touch）」，都不含 `baseline_closure:`、`P==T==D`、「无 JIT 红线」；中文技能「S39 场景 CREATE canonical 模板与结构 lint 收据」一节仍在，其「强制适用」以「delta 新建场景文档」为条件，不含 `baseline_closure`；中文技能新增的「Step 6 补充五：delta 写作通则（effective view、整文件控制行与单一 delta）」一节在，含 `## MODIFIED — <target>（整文件替换）` 与 `## ADDED — <target>（新文件，整文件）` 两种控制行写法与「同一 canonical target 只能有一份 delta」；`spec/change-management.md`「生产端完成条件」不含 `baseline_closure` 与 `baseline-closure.md` §17，并指向该技能一节；一次性项目中的技能副本与本仓 `skills/change-writer/SKILL.md` 逐字节相同 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。

## S09 合并目标漂移的拦截与自愈测试（merged-target-protection）

> 覆盖场景 `core-S09-change-management.md`「S09 合并目标漂移的拦截与自愈（merged-target-protection）」Step 1～14、EX-9.69～EX-9.76；功能规格 §2.123 与修改后的 §2.69.2、§2.69.4.6；`spec/pretooluse-guard.md`「合并目标判定」；`spec/cli-json-output.md` merge 合同；`spec/agents-md.md`「合并后改规格只改 delta 的生成指令」；需求 AC-MERGED-TARGET-01～12（含 07B）。
>
> **夹具 MT**：一次性 git 项目，单模块 core launched；已合并测试规格与一份根 `spec/demo.md`；活跃提案的 delta 修改 `logos/resources/test/core-S01-test-cases.md`（MODIFY）、`spec/demo.md`（MODIFY）并新建一份场景文档（CREATE）；以本仓构建的 CLI 执行 `merge`，此后提案目录存在 `VERIFY_PASS`。各用例在此基础上按需修改 delta 或主文档。命令以 `--format json` 执行。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-554 | 合并基线存合并后内容 | §2.123.1、AC-MERGED-TARGET-01 | 夹具 MT 合并前；另一份同样的夹具删除 `.git` | 首次 merge；改 delta 后增量修正 | 两次之后每个目标都有 `after.git_blob`，`git cat-file -p` 读回字节的 sha256 等于 `after_sha256`；非 git 夹具中 `after.git_blob` 为 null、merge 照常成功；删除 `after` 字段的旧记录照常可读 |
| UT-S09-555 | 可采用的漂移自动采用 | §2.123.2、§2.123.3、EX-9.69、AC-MERGED-TARGET-02 | 夹具 MT；改 `spec/demo.md` 的 delta，并把主文档 `spec/demo.md` 直接改成新合成结果 | 不带选项 merge | `result: "amended"`；`drift.adopted` 恰为 `["spec/demo.md"]`、不在 `targets` 中；其余目标照常写回；合并记录中该目标的 `after_sha256` 等于当前字节、`after.git_blob` 可读回；`VERIFY_PASS` 被清除、列入 `invalidated_markers` |
| UT-S09-556 | 不带选项时：摘要已变则拒绝，摘要未变则零写入 | §2.69.4.6 ③、§2.123.3、EX-9.70、EX-9.71 | 两个独立夹具 MT：① 再次修改 `spec/demo.md` 的 delta（当前摘要 ≠ 记录摘要），并让主文档 `spec/demo.md` 含 delta 之外的改动；② delta 不改，只让主文档 `spec/demo.md` 含直接改动 | 每个夹具先读 `status --format json`，再执行不带选项的 `merge --format json` | ① `spec_amend.pending: true`、`blocked_reason: "drift"`、`drift_blocked` 含 `spec/demo.md`；merge 退出码非零、`MERGE_AMEND_DRIFT`，message 点名 `spec/demo.md` 并含 `--restore-drift`；② `pending: false`、`blocked_reason: null`、`drift_blocked: ["spec/demo.md"]`；merge 成功、`already-merged`、`target_count: 0`。两个夹具中全部主文档、`SPEC_MERGED` 与标记字节都不变 |
| UT-S09-557 | `--restore-drift` 的三种结果 | §2.123.3、EX-9.71、AC-MERGED-TARGET-04 | 夹具 MT（delta 摘要未变） | ① 无漂移时带 `--restore-drift`；② 直接改 `spec/demo.md` 后带 `--restore-drift`；③ 再带一次；④ 另一份夹具只改 delta、主文档等于上次合并结果，带 `--restore-drift` | ① `already-merged`、`target_count: 0`；② `drift-restored`，`drift.restored` 恰为 `["spec/demo.md"]`、主文档等于合并后内容、`drift.patches` 一项且文件存在、`VERIFY_PASS` 被清除、`amendments` 追加一条；③ `already-merged`、零写入；④ `amended`、目标字节等于新合成结果、合并记录摘要已更新 |
| UT-S09-558 | 同一目标两次还原各自保存补丁 | §2.123.4、EX-9.72、AC-MERGED-TARGET-05 | 夹具 MT | 直接改 `spec/demo.md` 为 A 后 `--restore-drift`；再改为 B 后 `--restore-drift` | 两份补丁路径不同（修正序号与内容摘要都不同），各自存在；读回分别含 A、B 的改动；两条修正记录各自引用自己的补丁 |
| UT-S09-559 | 补丁之后又被保存：零写入 | §2.123.6 ①、EX-9.73、AC-MERGED-TARGET-06 | 夹具 MT，`spec/demo.md` 有不可采用的漂移；测试接缝在制作补丁之后、落盘准备之前把该文件再改为 C | `--restore-drift` | `MERGE_AMEND_DRIFT_CHANGED`，`data.stage: "before-write"`、`data.markers_touched: false`，`data.changed_targets` 含 `spec/demo.md`；该文件为 C；其余目标、`SPEC_MERGED` 与 `VERIFY_PASS` 字节不变，标记删除接缝未被调用（零副作用分支） |
| UT-S09-560 | 部分提交时的恢复与验收标记 | §2.123.6 ②、EX-9.74、AC-MERGED-TARGET-07 | 夹具 MT，两个目标都要写回（A 在前、B 在后）；测试接缝在 A 写入后、B 提交前修改 | ① 把 B 改为外部内容；② A 写入后再把 A 改成第三种内容、并把 B 改为外部内容；③ 同 ①，另让标记恢复接缝对 `VERIFY_PASS` 抛错；④ 同 ②，但调用前删除提案目录内全部五种验收 / 交付标记 | 四臂都返回 `MERGE_AMEND_DRIFT_CHANGED`、`data.stage: "partial-commit"`；①～③ 调用前有 `VERIFY_PASS`，`data.markers_touched: true`。① B 为外部内容，A 回到写入前字节，`SPEC_MERGED` 不变，`VERIFY_PASS` 仍在，`data.rolled_back` 含 A、`unchanged_external` 含 B、`invalidated_markers: []`；② A、B 都保留外部内容，`SPEC_MERGED` 不变，`VERIFY_PASS` 已清除，`data.unconfirmed` 含 A、`invalidated_markers` 含 `VERIFY_PASS`；③ A 回到写入前字节、列入 `rolled_back`，B 为外部内容，`SPEC_MERGED` 不变，`VERIFY_PASS` 不存在，`invalidated_markers: ["VERIFY_PASS"]`（全部回滚但标记恢复失败时清单不为空）；④ A、B 都保留外部字节，`SPEC_MERGED` 字节不变，`markers_touched: false`、`invalidated_markers: []`，`data.unconfirmed` 含 A、`rolled_back: []`（空标记清单不表示已回滚），标记删除接缝未被调用 |
| UT-S09-561 | 按摘要是否变化选择必须读取的字节 | §2.123.2、§2.123.5、AC-MERGED-TARGET-08 | 五个独立夹具 MT，合并后均按需删除各目标的 `after` 字段或基线对象 | ① 摘要未变，删 `after` 字段；场景文档（CREATE）与 `spec/demo.md`（MODIFY）未暂存、未提交，直接改两份文件后 `--restore-drift`；② 摘要已变，删 `after` 字段且暂存区与 HEAD 无相符版本，`spec/demo.md` 含 delta 之外的改动，`--restore-drift`；③ 摘要未变，保留 `after.git_blob`，删除 `spec/demo.md` 的基线 before 对象，直接改该文件后先读 `status`、再 `--restore-drift`；④ 摘要未变，删 `after` 字段与基线 before 对象，合并后把 `spec/demo.md` 合并结果 `git add`，直接改该文件后 `--restore-drift`；⑤ 同 ④ 但不 `git add`、HEAD 也无相符版本 | ① 两份文件都由重建内容写回，`drift-restored`、`drift.restored` 含两者；② 补丁存当前内容全文，主文档等于新合成结果，`drift-restored`；③ `status` 的 `blocked_reason` 为 null（不是 `baseline-unreadable`）、`drift_blocked` 含该文件；merge 以 `after.git_blob` 写回，`drift-restored`；④ 由暂存区版本写回，`drift-restored`；⑤ `MERGE_AMEND_BASELINE_UNREADABLE`，message 说明合并后内容不可得，全部文件、`SPEC_MERGED` 与标记不变 |
| UT-S09-562 | Claude Code guard 拒绝直接写合并目标 | `spec/pretooluse-guard.md`「合并目标判定」、AC-MERGED-TARGET-09 | 夹具 MT；以 hook 输入 JSON 调用 `plugin/bin/guard-check` | Edit / Write / MultiEdit / NotebookEdit 分别写 `spec/demo.md`、`./spec/../spec/demo.md`；Write 写 `logos/resources/test/core-S01-test-cases.md`；写 `logos/changes/<slug>/deltas/spec/demo.md`；写非合并目标 `spec/other.md`；把 `SPEC_MERGED` 改为非法 JSON 后写 `spec/demo.md`；删除 `SPEC_MERGED` 后写 `spec/demo.md` | 前两项 exit 2，原因逐字含 `logos/changes/<slug>/deltas/spec/demo.md` 与 `openlogos merge`（按 `locale` 分别核对 zh / en 文案）；另以 Write 写资源目标 `logos/resources/test/core-S01-test-cases.md`：exit 2，两种语言的原因都逐字含 `logos/changes/<slug>/deltas/test/core-S01-test-cases.md`，不含 `deltas/logos/`；写 delta 与 `spec/other.md` 不因本规则拒绝；`SPEC_MERGED` 非法或缺失时不因本规则拒绝 |
| UT-S09-563 | ZCode / Qoder / WorkBuddy 同判 | 同上、AC-MERGED-TARGET-10 | 同 UT-S09-562 的测试向量 | 经 `plugin-zcode/runtime/hook-runtime.js`、`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs` 的 PreToolUse 判定 | 三个宿主对每个向量的放行 / 拒绝结论与 UT-S09-562 相同，拒绝原因（zh / en）逐字含与 UT-S09-562 相同的 delta 路径，包括资源目标的 `logos/changes/<slug>/deltas/test/core-S01-test-cases.md` |
| UT-S09-564 | Bash 写入与 Cursor 的事后报告 | 同上、EX-9.75、AC-MERGED-TARGET-11 | 夹具 MT | ① 经 Claude Code 事后检查（`guard-post-check.cjs`）处理一次以 Bash 改写 `spec/demo.md` 的调用；② 经 Cursor 运行时的 `afterFileEdit` 处理一次对 `spec/demo.md` 的编辑；③ 同样处理一次只改 delta 的调用 | ①② 报告含 `spec/demo.md` 与 `--restore-drift`，不撤销修改；③ 不报告合并目标漂移 |
| UT-S09-565 | 生成指令与技能写明规则 | `spec/agents-md.md`「合并后改规格只改 delta 的生成指令」、AC-MERGED-TARGET-12 | launched、initial、mixed 三种视图，`locale` 分别为 `zh`、`en` | `openlogos init` 与 `openlogos sync` 后读 AGENTS.md / CLAUDE.md；读本仓 change-writer、merge-executor、code-implementor 技能（中英文）与插件副本 | 每份生成结果逐字含对应语言的文案，位于「保护范围配置」一条之后、恰好一次；重复 sync 零变化；六份技能与插件副本都含「合并之后改规格只改 delta」一节 |
| UT-S09-566 | 自动采用的目标在提交前被再次保存 | §2.123.6 ③、EX-9.74、AC-MERGED-TARGET-07B | 夹具 MT，提案目录有 `VERIFY_PASS`；再次修改两个目标的 delta：`spec/demo.md` 被直接改成新合成结果（可采用），`core-S01-test-cases.md` 需要写回；测试接缝在后者写入之后、写 `SPEC_MERGED` 之前把 `spec/demo.md` 改为内容 D | 不带选项 merge | `MERGE_AMEND_DRIFT_CHANGED`、`data.stage: "partial-commit"`、`data.markers_touched: true`、`changed_targets` 含 `spec/demo.md`；`spec/demo.md` 为 D；`core-S01-test-cases.md` 回到写入前字节、列入 `rolled_back`；`SPEC_MERGED` 字节不变（没有把 `spec/demo.md` 记为已采用的修正记录）；`VERIFY_PASS` 仍在、`invalidated_markers: []` |
| UT-S09-567 | 只有自动采用目标时，发布记录前再次保存：标记已清除后的拒绝如实报告 | §2.69.4.3 第 6a～9a 步、§2.69.4.5、§2.123.6、AC-MERGED-TARGET-07B | 夹具 MT，提案目录有 `VERIFY_PASS`；再次修改 `spec/demo.md` 的 delta，并把该文件直接改成新合成结果（唯一受影响目标、可采用，本次没有待写目标）；测试接缝记录标记删除 / 恢复调用，并在标记清除之后、发布 `SPEC_MERGED` 之前把 `spec/demo.md` 改为内容 E | ① 不带选项 merge；② 同 ①，另让标记恢复接缝对 `VERIFY_PASS` 抛错；③ 同夹具但改在预检之前（标记清除之前）把文件改为 E | ① `MERGE_AMEND_DRIFT_CHANGED`、`stage: "before-write"`、`markers_touched: true`、`changed_targets: ["spec/demo.md"]`、`invalidated_markers: []`；接缝记录先删除后恢复 `VERIFY_PASS`，最终 `VERIFY_PASS` 存在且字节等于调用前；`spec/demo.md` 为 E；`SPEC_MERGED` 字节不变；② 其余同 ①，`invalidated_markers: ["VERIFY_PASS"]`，`VERIFY_PASS` 不存在；③ `stage: "before-write"`、`markers_touched: false`，删除接缝未被调用，全部字节不变 |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S09-224 | 端到端：拦截、改 delta、自动采用与还原 | Step 1～14、EX-9.71 | 夹具 MT | ① guard 拒绝以 Write 写 `spec/demo.md`；② 改 delta；③ 读 `status`；④ 普通 merge；⑤ 再次修改 delta，并以 Bash 直接改 `spec/demo.md`（含 delta 之外的改动）；⑥ 读 `status`；⑦ `merge --restore-drift`；⑧ delta 不改，以 Bash 再次直接改 `spec/demo.md`；⑨ 读 `status`；⑩ 普通 merge | ① 拒绝；③ `spec_amend.pending: true`、`blocked_reason: null`；④ `amended`；⑥ `pending: true`、`blocked_reason: "drift"`、`drift_blocked` 含 `spec/demo.md`；⑦ `drift-restored`，补丁存在、主文档等于 ⑤ 的 delta 的新合成结果；⑨ `pending: false`、`blocked_reason: null`、`drift_blocked: ["spec/demo.md"]`；⑩ `already-merged`、零写入 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S09"`。
- 「测试接缝」指由测试注入、在制作补丁之后或写入某个目标之后执行的回调，只在测试中可用，不进入 CLI 参数。

## S09 合并写入开始时间测试（flow-marker-timestamps）

> 覆盖场景 `core-S09-change-lifecycle.md`「S09 合并写入开始时间（flow-marker-timestamps）」Step 1～8、EX-9.77～EX-9.79；功能规格 §2.124.3、§2.69.2；`spec/cli-json-output.md`「SPEC_MERGED 结构（结构化事实源）」；需求 AC-SPEC-MERGED-START-01～03。
>
> **夹具 SM**：一次性 git 项目，单模块 core launched，已有合并过的测试规格；活跃提案分两种：甲——`[delta]` 规划并产出一份修改 `logos/resources/test/core-S01-test-cases.md` 的 delta；乙——没有 `[delta]`、只有空 `## [code]` 的纯代码提案。以**默认环境**（不设置 `NODE_ENV=test` 与 `OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY`）执行本仓构建后的 `cli/dist/index.js`，命令带 `--format json`。调用前记录时刻 t0。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-568 | 首次合并写入开始时间：有 delta 与无 delta | Step 1～7、AC-SPEC-MERGED-START-01 | 夹具 SM 甲、乙各一份；外层环境设 `GIT_DIR` / `GIT_WORK_TREE` / `GIT_INDEX_FILE` 指向另一个一次性仓库（含未提交改动） | `openlogos merge <slug>`，读取 `SPEC_MERGED` | 两份都退出码 0、`result: "merged"`；`SPEC_MERGED` 的 `type=="merge_complete"`，`started_at` 与 `completed_at` 都为带时区的 ISO 8601，t0 ≤ `started_at` ≤ `completed_at`；`test_change_set` 与 `merge_baseline` 照常存在（乙的 `merge_baseline.targets` 为 `[]`）；夹具的 git 与 CLI 子进程清除 Git 定位变量，外层仓库的 HEAD 与索引字节不变 |
| UT-S09-569 | 已合并后的再次调用不改写开始时间 | EX-9.79、AC-SPEC-MERGED-START-02 | 夹具 SM 甲经 UT-S09-568 合并，记录 `started_at`、`completed_at` 与文件字节；另取一份把 `SPEC_MERGED` 中 `started_at` 删除后的同一夹具 | ① delta 不变再次 merge；② 修改 delta 后 merge（增量修正）；③ 直接改 `core-S01-test-cases.md` 后 `merge --restore-drift`；④ 在删除 `started_at` 的夹具上修改 delta 后 merge | ① `already-merged`，`SPEC_MERGED` 字节不变；②③ `amended` / `drift-restored`，`started_at` 与 `completed_at` 都等于首次合并的值；④ `amended`，`SPEC_MERGED` 仍没有 `started_at` |
| UT-S09-570 | 准入拒绝后重跑取成功那次的开始时刻 | EX-9.77、AC-SPEC-MERGED-START-03 ① | 夹具 SM 甲，把 delta 改为缺段标记的非法 `.md` | ① merge；② 修正 delta 后记录时刻 t2，再 merge | ① 退出码非零，不存在 `SPEC_MERGED`；② `merged`，t2 ≤ `started_at` ≤ `completed_at` |
| UT-S09-571 | 记录已落盘后命令非零退出：重跑不改写 | EX-9.78、AC-SPEC-MERGED-START-03 ② | 夹具 SM 甲；以测试注入使直接合并在事务提交、`SPEC_MERGED` 落盘之后的清理阶段抛错（只在测试中可用） | ① merge；② 记录 `SPEC_MERGED` 字节后去掉注入，以相同 delta 再次 merge | ① 退出码非零，`SPEC_MERGED` 存在且含 `started_at`（不早于 t0）；② `already-merged`，`SPEC_MERGED` 字节与 ① 之后相同 |
| UT-S09-572 | 开始时间取自命令入口、完成时间另行采样 | §2.124.3、AC-SPEC-MERGED-START-01 | 夹具 SM 甲、乙各一份；以测试注入的时钟（只在测试中可用）驱动 merge 命令入口到直接合并的路径：命令入口取时钟返回 A=`2026-12-04T00:00:00.000Z`，此后时钟推进到 B=`2026-12-04T00:00:05.000Z` 再进入记录准备 | 执行 merge，读取 `SPEC_MERGED` | 两份都 `started_at=="2026-12-04T00:00:00.000Z"`、`completed_at=="2026-12-04T00:00:05.000Z"`；把记录准备阶段的同一时刻同时写入两个字段的实现在此判失败；另以时钟返回 A、A：成功且两字段都为 A；以时钟返回 B、A（完成早于开始）：退出码非零、错误码 `MERGE_CLOCK_REGRESSED`，不存在 `SPEC_MERGED`、规格字节不变，去掉注入后重跑为 `merged` |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S09-225 | 端到端：批准、合并到修正，三个时间的先后 | Step 1～8、AC-PLAN-APPROVED-AT-01、AC-SPEC-MERGED-START-01～02 | 夹具 SM 甲在 `ready-to-delta`（delta 尚未产出、没有 `PLAN_APPROVED`） | ① `openlogos next --auto`；② 产出 delta 并勾选；③ `openlogos merge <slug>`；④ 修改 delta 后再次 merge | ① 写入带 `approved_at` 的 `PLAN_APPROVED`；③ `SPEC_MERGED` 满足 `approved_at` ≤ `started_at` ≤ `completed_at`；④ `amended`，`PLAN_APPROVED` 字节不变，`started_at` 与 `completed_at` 不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| AC-SPEC-MERGED-START-01 | UT-S09-568、UT-S09-572、ST-S09-225 |
| AC-SPEC-MERGED-START-02 | UT-S09-569、ST-S09-225 |
| AC-SPEC-MERGED-START-03 | UT-S09-570、UT-S09-571 |
| EX-9.77～EX-9.79 | UT-S09-570、UT-S09-571、UT-S09-569 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S09"`。
- UT-S09-571 的故障注入与 UT-S09-572 的时钟注入只在测试中可用，不进入 CLI 参数；其余用例在默认环境执行，不设置内部测试开关。

## S09 提案默认环境即默认部署测试（default-deploy-env-and-spec-debt）

> 覆盖场景 `core-S09-change-lifecycle.md`「S09 提案脚手架按提案默认环境预填部署影响（default-deploy-env-and-spec-debt）」Step 1～7、EX-9.80～EX-9.82；功能规格 §2.125.1～§2.125.3、§2.93.1；`spec/environments.md` §13.1、§13.4；决策 D16；需求 AC-DEFAULT-DEPLOY-01～05。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。
>
> **夹具 DD**：一次性 launched 项目（单模块 core），`locale` 按用例取 `zh` / `en`；环境登记表含 test 环境并按用例设置 `proposal_default_env`。CLI 用例执行本仓构建后的 `cli/dist/index.js`；解析用例直接调用 `resolveProposalDeploymentDecision`（`cli/src/lib/proposal-lifecycle.ts`）与 change-lint。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-573 | 有适用默认环境时脚手架预填（中英文） | Step 1～3、AC-DEFAULT-DEPLOY-01 | 夹具 DD，`proposal_default_env: test`；`locale` 分两臂 `zh`、`en` | `openlogos change dd-demo`，读取 `proposal.md` 与 `tasks.md` | zh：「部署影响」含「是否需要部署：是」「影响环境：test」，「部署原因」含 test 与「否」「理由」字样的占位；en：「Deployment Impact」含「Deployment required: yes」「Affected environments: test」；两臂 `tasks.md` 都含 `## [deploy]` 段与一条部署到 test 的任务；`[delta]`、`[code]` 段与既有模板相同 |
| UT-S09-574 | 无适用默认环境时脚手架逐字不变 | EX-9.80、AC-DEFAULT-DEPLOY-02 | 夹具 DD 分四臂：① 无登记表；② 登记表非法（默认环境指向未登记的 id）；③ 合法但未配置 `proposal_default_env`；④ 另建两模块项目：`logos-project.yaml` 登记 `core` 与 `web`，`deployment_gates.web.environments` 声明 `test`、`core` 不声明环境，`proposal_default_env: test` | ①～③ 各臂 `openlogos change dd-demo`；④ 先确认按模块区分已启用、`test` 只属于 `web`（`env list --format json` 中 test 条目的 `modules` 为 `["web"]`），再以 `openlogos change dd-demo --module core` 为 `core` 创建提案 | 四臂退出码都为 0；`proposal.md` 与 `tasks.md` 与本版之前的模板（以 `proposalTemplate` / `tasksTemplate` 不传默认环境的输出为基准）逐字相同 |
| UT-S09-575 | 部署决定解析：中英文三种结果 | Step 7、EX-9.81、AC-DEFAULT-DEPLOY-04 | 提案目录分中文、英文两套，各三臂：① 是 / yes + `[deploy]` 一条任务；② 否 / no + 无 `[deploy]`；③ 否 / no + 残留 `[deploy]` 任务 | 调用 `resolveProposalDeploymentDecision`；对 ③ 另执行 `openlogos change-lint` | ① `deployment_required=true`、`deployment_decision_source="proposal"`、无冲突；② `deployment_required=false`、无冲突；③ `deployment_decision_conflict=true`，change-lint 以既有部署一致性规则（L5）报违规、退出码 2；中英文结果相同；英文 `Smoke required: yes` 读为 true |
| UT-S09-576 | 中文解析逐字不变 | AC-DEFAULT-DEPLOY-04 | 既有中文「部署影响」夹具：字段重复、取值「是（发布后验证）」、占位「是 / 否」、缺「部署影响」章节 | 调用解析与派生 | 结果与本版之前相同（重复字段与占位视为不可解析，括注取值按「是」），既有中文解析用例照常通过 |
| UT-S09-577 | 升级前已存在的英文提案按提案字段派生 | EX-9.82、AC-DEFAULT-DEPLOY-05 | 未配置默认环境的英文提案：`Deployment required: yes`、`Smoke required: no`、一条已勾选的 `[deploy]` 任务；提案已有 `VERIFY_PASS`、无冒烟结果与 `SMOKE_PASS`；模块默认要求冒烟 | 调用 `resolveProposalDeploymentDecision`；再写入 `DEPLOY_DONE` 后派生 `proposal_step` | `deployment_decision_source="proposal"`、`smoke_required=false`；写入 `DEPLOY_DONE` 后 `proposal_step === "deploy-done"`（同一夹具在本版之前为 `ready-to-smoke`） |
| UT-S09-578 | change-writer 与 deployment-designer 写明新的优先顺序 | Step 5～6、§2.125.2、D16 | 读取根 `skills/change-writer/SKILL.md`「部署决定与提案默认部署环境」、`SKILL.en.md`「Proposal default environment means deploy」、`skills/deployment-designer/SKILL.md` Step 5.1；在一次性 `zh` 项目执行 `openlogos sync` 后读取部署副本 | 按章节提取 | change-writer 中文节写明：用户明确「这次不部署」优先并移除预填 `[deploy]`；用户指定其他环境时同步改写「影响环境」「部署原因」与 `[deploy]` 任务目标、不留指向默认环境的待执行任务；适用默认环境时默认部署、纯文档也一样；自己认为不必部署不构成覆盖、不放进 unresolved；无适用默认环境时按内容判断；含「显式不部署 + 自动模式」与「无覆盖指令 + 自动模式」两例；英文节含同一顺序与两例；deployment-designer 写明设置后新提案默认部署；部署副本与根文件逐字节一致；不再含「默认值不参与」 |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S09-226 | 端到端：默认部署与明确不部署 | Step 1～7、AC-DEFAULT-DEPLOY-01、03、04 | 夹具 DD（`zh`），`proposal_default_env: test` | ① `openlogos change a-demo` 后按脚手架填写其余字段、保留部署预填，执行 `openlogos change-lint`；② `openlogos change b-demo`（先归档或另建项目）后把「是否需要部署」改为否、「部署原因」写明理由，但不删 `[deploy]` 段，执行 `change-lint`；③ 删除 `[deploy]` 段后再执行 `change-lint`；④ 另建提案 c-demo，模拟用户本次指定目标环境 staging（登记表另含 staging 环境）：按 change-writer 规则把「影响环境」「部署原因」与 `[deploy]` 任务改为 staging，读回 `proposal.md` 与 `tasks.md` | ① 部署一致性无违规，派生需要部署；② 部署一致性判冲突、退出码 2；③ 部署一致性无违规，派生不需要部署；④「影响环境」为 staging，`tasks.md` 中没有任何指向 test 的待执行部署任务，部署任务目标为 staging |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| AC-DEFAULT-DEPLOY-01 | UT-S09-573、ST-S09-226 |
| AC-DEFAULT-DEPLOY-02 | UT-S09-574 |
| AC-DEFAULT-DEPLOY-03 | UT-S09-578、ST-S09-226 |
| AC-DEFAULT-DEPLOY-04 | UT-S09-575、UT-S09-576、ST-S09-226 |
| AC-DEFAULT-DEPLOY-05 | UT-S09-577 |
| EX-9.80～EX-9.82 | UT-S09-574、UT-S09-575、UT-S09-577 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S09"`。
- 本节的 EX-9.80～EX-9.82 指 `core-S09-change-lifecycle.md`（S09 EX 编号自 EX-9.80 起跨两份场景文档唯一）。

## S09 已配置门禁登记表的 shell 文本识别按段判定测试（guard-readonly-registry-access）

> 覆盖场景 `core-S09-change-management.md`「S09 已配置门禁登记表的 shell 文本识别按段判定（guard-readonly-registry-access）」Step 1～10、EX-9.83～EX-9.87；功能规格 §2.126、修改后的 §2.95.5；`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」中的「已配置门禁的环境登记表」；Team 需求 openlogos #30；提案决策 C03～C05。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。
>
> **夹具 GR**：复用 UT-S09-465 的一次性项目夹具（`registryRepo`），登记表分三种：已配置门禁（`GATED_REGISTRY`）、合法 YAML 转义键（`ESCAPED_REGISTRY`）、未配置门禁（`UNGATED_REGISTRY`）。全部用例只做 hook 判定、不执行被判定的写命令（ST-S09-227 只执行放行的只读命令），用例结束后比对登记表 SHA-256 不变。
>
> **四种模式**：
> - **CB**：Claude Code `guard-check`，`tool_name=Bash`，引擎可用（夹具部署 `guard-post-check.cjs`）。
> - **CN**：Claude Code `guard-check`，`tool_name=Bash`，引擎不可用（夹具不放置引擎文件）。
> - **CP**：Claude Code `guard-check`，`tool_name=PowerShell`。
> - **CU**：Cursor `plugin-cursor/hooks/runtime.cjs` 的 `beforeShellExecution` 最终结论；`platform` 分 `darwin` 与 `win32` 两臂。
>
> **共用向量**：放行清单 V-READ 与拦截清单 V-WRITE、V-FALLBACK 写在一份测试夹具（如 `cli/test/fixtures/gated-registry-shell-vectors.ts`）中，Claude Code 与 Cursor 用例共同读取。每条向量标明适用的 shell 类型（Bash / PowerShell / 两者）。
>
> - **V-READ（放行）**：
>   - Bash：
>     - `grep -n proposal_default_env logos/environments.yaml 2>/dev/null`
>     - `cat logos/environments.yaml > /tmp/out`
>     - `openlogos env show test 2>&1 | head; grep -n x logos/environments.yaml`
>     - `cat logos/environments.yaml | grep x 2>&1`
>     - `grep -F 'cp' logos/environments.yaml`（搜索词为写类命令名，delta-r1 F2）
>     - `grep -F 'x > logos/environments.yaml' logos/environments.yaml`（搜索词含 `>` 与登记表路径，delta-r1 F2）
>   - PowerShell：
>     - `Get-Content logos/environments.yaml 2>$null`
>     - `Get-Content logos/environments.yaml | Select-String x`
> - **V-WRITE（拦截）**：
>   - UT-S09-465 的 `cmds` 与 `ABSOLUTE_PATH_CMDS` 全部形态（Bash）；
>   - Bash：
>     - `cat /tmp/x > logos/environments.yaml`
>     - `cat /tmp/x >> logos/environments.yaml`
>     - `printf x >| logos/environments.yaml`
>     - `cat /tmp/x &> logos/environments.yaml`
>     - `cp /tmp/x logos/environments.yaml && echo ok`
>     - `sed -n p logos/environments.yaml`（已知多拦）
>     - `cp logos/environments.yaml /tmp/x`（已知多拦：不区分源与目标）
>   - PowerShell：
>     - `Set-Content logos/environments.yaml x`
>     - `"x" > logos/environments.yaml`
>     - `"x" *> logos/environments.yaml`
>     - `Get-Content /tmp/x | Out-File logos/environments.yaml`
> - **V-FALLBACK（保守回退，拦截）**：
>   - `F=logos/environments.yaml; echo x > $F`
>   - `cp /tmp/x logos/*.yaml; grep -n x logos/environments.yaml`
>   - heredoc：`python3 - <<'EOF'` 正文一行读取 `logos/environments.yaml`、一行 `print(len(d) > 0)`，`EOF` 结束
>   - `cat <<EOF | bash`，正文为 `cp /tmp/x logos/environments.yaml`
>   - `echo $(cat logos/environments.yaml) > /tmp/x`
>   - 引号不闭合：`grep "x logos/environments.yaml > /tmp/y`
>   - 命令词会执行参数或标准输入：`echo "x > logos/environments.yaml" | sh`、`sh -c 'cp /tmp/x logos/environments.yaml'`、`find logos -name environments.yaml -exec rm {} +`
>   - 分组结构：`(cd logos && cp /tmp/x environments.yaml)`
>
> **「放行」的判定**（delta-r1 F3）：V-READ 的「放行」指宿主最终允许直接执行，不只是「不因登记表保护拒绝」：
> - Claude Code：退出码为 0，stdout 不含 `permissionDecision`（不要求审批、不拒绝），stderr 为空；
> - Cursor：`beforeShellExecution` 最终结果 `permission === 'allow'`。
>
> 这一判定在无活跃提案与有活跃提案两种状态下都须成立。拦截向量另行校验拒绝原因含「部署门禁配置受保护」。
>
> **旧版对照**（delta-r1 F4）：未配置门禁的兼容对照固定取 0.16.45 的实现。在提交 `1c8f653153a3ac52505070f34b7e8d9bac2cb551` 上以 `git show <提交>:plugin/bin/guard-check` 与 `git show <提交>:plugin/bin/guard-post-check.cjs` 取出整对文件，放在同一临时目录。Cursor 侧固定实际参与判定的完整旧版（delta-r2 F4），沿用 UT-S09-466 既有夹具（`cli/test/s09-guard-scope-approval.test.ts` 的旧版 runtime 对照）的做法：
>
> 1. 取该提交的 `plugin-cursor/hooks/runtime.cjs` 写入临时目录，与 UT-S09-466 夹具一样把源码布局判断 `path.basename(path.dirname(__dirname)) === 'plugin-cursor'` 替换为 `false`，使它不回落到当前仓库的 `plugin/bin`。
> 2. 把同一提交的 `plugin/bin/guard-post-check.cjs` 按 Cursor 运行时查找的文件名 `openlogos-guard-post.cjs` 放在旧 runtime 同目录。
> 3. 比较前核实两侧都进入「引擎可用」模式，且用的是各自的引擎：
>    - 夹具项目内不存在 `.cursor/hooks/openlogos-guard-post.cjs`，旧 runtime 只能命中同目录的固定提交引擎；
>    - 当前 runtime 按源码布局运行，其目录下不存在 `openlogos-guard-post.cjs`，命中本仓 `plugin/bin/guard-post-check.cjs`。
>
>    任一核实不成立时用例判失败。`platform=win32` 一臂同样按以上夹具执行，第 3 步的引擎来源核验照常进行（delta-r3 F4）。只有**登记表检查**在 win32 下跳过引擎的写目标解析；完整 hook 仍由各自版本的引擎执行既有快照逻辑，例如无活跃提案时的事前快照、有活跃提案且判定放行时的快照。因此 win32 一臂不约定引擎零调用，只按 UT-S09-584 比较两侧 `beforeShellExecution` 的最终决定。
>
> 不使用读取当前 `HEAD` 的 `legacyGuard()`。该提交在测试运行环境中不可得时用例判失败，不跳过；结果与测试运行时的 `HEAD` 无关。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-579 | CB：只读放行、写入拦截 | Step 3、6～9，EX-9.83、EX-9.84 | 夹具 GR（已配置门禁、合法 YAML 转义键两种登记表），模式 CB；分别在无活跃提案与有活跃提案下 | 对 V-READ 与 V-WRITE 中适用 Bash 的向量逐条调用 hook，`permission_mode` 取 `default` | V-READ 各条按上文「放行」的判定成立（exit 0、stdout 不含 `permissionDecision`、stderr 为空），无活跃提案与有活跃提案都如此；V-WRITE 各条 exit 2，stdout 不含 `permissionDecision`，stderr 含「部署门禁配置受保护」；登记表字节不变 |
| UT-S09-580 | CN：引擎不可用时只靠文本识别 | Step 6～7、§2.126.3，EX-9.83、EX-9.84 | 同 UT-S09-579，模式 CN；先断言夹具中引擎文件不存在 | 同 UT-S09-579 | 与 UT-S09-579 逐条相同；含 UT-S09-465 `ABSOLUTE_PATH_CMDS` 中引号拆开的目标路径 `logos/environments.y"a"ml` 也被拦截 |
| UT-S09-581 | CP：PowerShell 记号 | Step 1、6～7，EX-9.83、EX-9.84 | 夹具 GR（已配置门禁），模式 CP；分别在无活跃提案与有活跃提案下 | 对 V-READ 与 V-WRITE 中适用 PowerShell 的向量逐条调用 hook（`tool_name=PowerShell`，`tool_input.command` 为向量） | V-READ 的 PowerShell 各条按「放行」的判定成立（exit 0、stdout 不含 `permissionDecision`、stderr 为空）；V-WRITE 的 PowerShell 各条 exit 2，stderr 含「部署门禁配置受保护」 |
| UT-S09-582 | 保守回退：Claude Code Bash 两种模式 | Step 4～5，EX-9.85、EX-9.86 | 夹具 GR（已配置门禁），模式 CB、CN（V-FALLBACK 中 Bash 向量） | 逐条调用 hook；另在 CN 下对 V-READ 的两条字面量查询（`grep -F 'cp' …`、`grep -F 'x > logos/environments.yaml' …`）调用 hook | V-FALLBACK 各条 exit 2，stderr 含「部署门禁配置受保护」；CB 与 CN 结论相同，证明命中来自文本识别回退，而非引擎补判。其中 `F=logos/environments.yaml; echo x > $F` 在 CN 下拒绝：输出重定向目标 `$F` 无法确定而回退，见 §2.126.2 第 2 步「写入去向无法确定」（delta-r2 F2）。两条字面量查询在 CN 下按「放行」的判定成立 |
| UT-S09-583 | CU：Cursor darwin / win32 的最终结论 | §2.126.3、§2.126.4，EX-9.83～EX-9.87 | 夹具 GR（已配置门禁）；`platform` 分 `darwin`、`win32` 两臂；分别在无活跃提案与有活跃提案（`proposal_step` 为 `ready-to-delta`）下 | 以 `beforeShellExecution` 的完整判定入口对 V-READ、V-WRITE、V-FALLBACK 中适用该 shell 类型的向量逐条判定（darwin 用 Bash 向量，win32 用 PowerShell 向量） | V-READ 各条最终结果 `permission === 'allow'`（`ask` 与 `deny` 都判失败）；V-WRITE 与 V-FALLBACK 各条为 deny，reason 含「部署门禁配置受保护」 |
| UT-S09-584 | 两宿主同口径与未配置门禁不变 | §2.126.4、C05，Step 2 | 夹具 GR 三种登记表 | ① 已配置门禁：对共用向量全部条目，比较 Claude Code（Bash 向量用 CB，PowerShell 向量用 CP）与 Cursor（darwin / win32）的结论；② 未配置门禁：对全部向量分别以本版实现与上文「旧版对照」固定取出的 0.16.45 实现调用 hook（Claude Code 与 Cursor 各自对照） | ① 每条向量两宿主结论都落在同一类：放行向量两侧都满足「放行」的判定（Claude Code exit 0 且无 `permissionDecision`；Cursor `permission === 'allow'`），拦截向量两侧都拒绝且原因含「部署门禁配置受保护」；② 未配置门禁时每条向量的退出码与 stdout（Cursor 为判定结果）与 0.16.45 相同，且都不含「部署门禁配置受保护」 |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S09-227 | 端到端：#30 原始误拦命令放行，写入仍拦截 | Step 1～10，EX-9.83、EX-9.84，Team #30 | 一次性 git 项目：`openlogos init` 后部署本仓构建的 guard（`openlogos sync`），写入已配置门禁的登记表（`test` 环境含 `require_release_pass: true`，`proposal_default_env: test`），初始提交；有一个活跃提案 | ① 以 hook 判定 `grep -n proposal_default_env logos/environments.yaml 2>/dev/null`，放行后在项目根实际执行该命令；② 以 hook 判定 `openlogos env show test 2>&1 \| head -3; grep -n proposal_default_env logos/environments.yaml`；③ 以 hook 判定 `printf x >\| logos/environments.yaml` 与 `sed -i '' 's/true/false/' logos/environments.yaml` | ① 按上文「放行」的判定成立（exit 0、stdout 不含 `permissionDecision`、stderr 为空），实际执行输出含 `proposal_default_env: test`；② 同样按「放行」的判定成立；③ 两条均 exit 2，stderr 含「部署门禁配置受保护」；全程登记表 SHA-256 不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| EX-9.83（只读命令带无关重定向） | UT-S09-579、UT-S09-580、UT-S09-581、UT-S09-583、ST-S09-227 |
| EX-9.84（含竖线 / 流合并字符的写向登记表重定向） | UT-S09-579、UT-S09-580、UT-S09-581、UT-S09-583、ST-S09-227 |
| EX-9.85（heredoc 正文提到登记表） | UT-S09-582、UT-S09-583 |
| EX-9.86（写入目标无法确定） | UT-S09-582、UT-S09-583 |
| EX-9.87（参数或标准输入会被当作命令执行） | UT-S09-582、UT-S09-583 |
| §2.126.3 各模式 | CB：UT-S09-579；CN：UT-S09-580；CP：UT-S09-581；CU：UT-S09-583 |
| C05 两宿主同口径、未配置门禁不变 | UT-S09-584 |
| 既有拦截清单回归 | UT-S09-579、UT-S09-580（含 UT-S09-465 全部形态）；UT-S09-465、UT-S09-466 原样保留 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台：PowerShell 与 Cursor win32 以 hook 输入与 `platform` 参数在本机模拟，不需要 Windows 机器。测试名含对应 ID，写 OpenLogos reporter，`scenario_id="S09"`。
- UT-S09-465、UT-S09-466 的既有断言不改，其中只读放行断言（`cat logos/environments.yaml`）继续成立。
- 本节的 EX-9.83～EX-9.87 指 `core-S09-change-management.md`（S09 EX 编号跨两份场景文档唯一）。

## S09 合并后的规格提交清单与决策计数器测试（bundle-assets-and-decision-sync）

> 覆盖场景 `core-S09-change-lifecycle.md`「S09 合并后的规格提交清单与决策计数器对齐（bundle-assets-and-decision-sync）」Step 1～8、EX-9.88～EX-9.94；功能规格 §2.127.2、§2.127.3；`spec/cli-json-output.md`「openlogos merge 规格提交清单」；`spec/change-management.md`「合并后的规格提交：按规格提交清单入库」；Team openlogos #32；提案决策 C02、C05、C06。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。
>
> **夹具 MC**：`mktemp -d` 一次性 launched 项目（单模块 core），是 git 仓库；`.gitignore` 含 `/logos/resources/*`（与本仓相同），已有规格以 `git add -f` 入库后初始提交；`logos/logos-project.yaml` 含 `decision_counter.next_id` 与资源索引。CLI 用例执行本仓构建后的 `cli/dist/index.js`。「暂存区核对」指以 `git diff --cached --name-only` 读取暂存的路径。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-585 | 首次合并的规格提交清单（含被忽略的新文件） | Step 1～6、EX-9.89 | 夹具 MC；提案 delta 新建一份场景文档（CREATE，被 `.gitignore` 排除）并修改一份已跟踪的测试用例文档 | `openlogos merge <slug> --format json`；按 `commit_paths` 执行 `git add -f`；暂存区核对 | `result="merged"`；`targets` 与本版之前相同；`commit_paths` 含新场景文档、测试用例文档与资源索引变化的 `logos/logos-project.yaml`，升序去重；文本输出含一行 `git add -f -- …`；暂存区含新场景文档；`SPEC_MERGED` 顶层 `commit_paths` 与输出一致 |
| UT-S09-586 | 增量修正的撤回写回、漂移目标与混合修正计入清单 | Step 3、EX-9.88、EX-9.93 | 夹具 MC。臂 ①：首次合并修改已跟踪文档 A 并提交；再修改 delta，使其不再涉及 A；另一目标 B 存在可采用的漂移。臂 ②：已合并提案的目标 A 存在不可采用的漂移，同时修改 delta 新增一份被忽略的规格 C | 臂 ①：再次 `openlogos merge <slug> --format json`；臂 ②：`openlogos merge <slug> --restore-drift --format json`，不暂存，再执行一次 `openlogos merge <slug> --format json`，按清单 `git add -f` 后做暂存区核对 | 臂 ①：`result="amended"`；A 在 `amend.targets_restored` 与 `commit_paths` 中；B 在 `drift.adopted` 与 `commit_paths` 中；该次 `amendments` 记录含同一份 `commit_paths` 与 `commit_digests`；按清单暂存后 A 的撤回进入暂存区。臂 ②：`result="drift-restored"`、`amend` 为 null，首次输出的 `commit_paths` 同时含 A 与 C；重试的 `commit_paths` 同样含 C；暂存区含 C |
| UT-S09-587 | 原型产物计入清单 | Step 3 | 夹具 MC；GUI 提案（`ui_impact: true`），delta 含页面原型 | `openlogos merge <slug> --format json` | `commit_paths` 含本次已落盘的原型产物路径；原型落盘被跳过时不计入 |
| UT-S09-588 | 决策计数器对齐 | Step 2、§2.127.3 | 夹具 MC，分四臂：① `next_id=5`，已落盘 D01～D04，delta 新增 `core-D05-x.md`；② `next_id=3`，已落盘 D01～D06，无决策 delta；③ `next_id=7`，已落盘 D01～D06，无决策 delta；④ `next_id=9`，已落盘 D01～D06，delta 新增 `core-D07-x.md` | 各臂 `openlogos merge <slug> --format json`，读取 `logos/logos-project.yaml` | ① `next_id=6`，`commit_paths` 含 `logos/logos-project.yaml`；② `next_id=7`；③ `next_id` 仍为 7，YAML 不因计数器变化；④ `next_id` 仍为 9（只升不降）。各臂计数器与资源索引在同一次写入中落盘（同一批次、同一份字节） |
| UT-S09-589 | 批次失败时标记、决策文件、索引与计数器一致 | EX-9.90 | 夹具 MC，臂 ① 的输入；注入使合并原子批次在落盘中途失败（沿用既有 `MERGE_APPLY_FAILED` 档 A 夹具的注入方式） | `openlogos merge <slug>`；随后移除注入并重试 | 失败时 `SPEC_MERGED` 不存在，`logos/resources/decisions/core-D05-x.md` 不存在，`logos/logos-project.yaml`（资源索引与 `next_id`）与合并前字节相同；重试成功后四者同时成立（`next_id=6`） |
| UT-S09-590 | 中断后重试取回清单与编辑提示 | Step 8、EX-9.91、EX-9.92 | 夹具 MC；合并成功但不暂存；分五臂：① 不改任何文件；② 编辑清单中的新场景文档；③ 编辑 `logos/logos-project.yaml`（项目索引）；④ 增量修正撤回文档 A 后，编辑 A；⑤ 改用本版之前写出的 `SPEC_MERGED`（无 `commit_paths`） | 再次 `openlogos merge <slug> --format json` | 五臂 `result="already-merged"`、`targets=[]`；① `commit_paths` 等于持久化的清单，`commit_paths_edited=[]`，按清单 `git add -f` 后新场景文档进入暂存区；② ③ ④ `commit_paths` 不变，`commit_paths_edited` 分别**精确**等于 `[新场景文档]`、`[logos/logos-project.yaml]`、`[A]`，文本输出提示核对合并版本；⑤ `commit_paths=[]`、`commit_paths_edited=[]`，其余输出与本版之前相同 |
| UT-S09-591 | 生成的指令文件第 5 步写明按清单入库 | §2.127.2「入库约定」 | 在一次性 `zh` 与 `en` 项目分别执行 `openlogos init` | 读取生成的 CLAUDE.md / AGENTS.md 变更流程第 5 步 | `zh` 含「按 `openlogos merge` 给出的规格提交清单强制入库」字样；`en` 含对应英文措辞；其余步骤与本版之前相同 |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S09-228 | 端到端：被忽略的新决策记录与场景文档随规格提交入库，无关改动不夹带 | Step 1～8、EX-9.94 | 夹具 MC，`next_id=3`，已落盘 D01、D02（已入库）；提案 delta 新增 `core-D03-x.md` 与一份新场景文档；工作区另有一项无关的已跟踪源文件修改与一份已跟踪文档的删除（均未暂存） | ① `openlogos merge <slug>`，不暂存，模拟中断；② 再执行 `openlogos merge <slug> --format json`，只按 `commit_paths` 执行 `git add -f -- <清单>` 并提交；③ `git show --name-only HEAD`、`git ls-files logos/resources`、`git status --porcelain` | ① 成功；② `already-merged`，`commit_paths` 含两份新文件与 `logos/logos-project.yaml`；提交成功；③ 提交的路径集合**等于** `commit_paths`；列表含 `core-D03-x.md` 与新场景文档；`next_id=4` 已提交；无关的修改与删除仍是未暂存的工作区改动 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| EX-9.88 | UT-S09-586 |
| EX-9.89 | UT-S09-585、ST-S09-228 |
| EX-9.90 | UT-S09-589 |
| EX-9.91 | UT-S09-590、ST-S09-228 |
| EX-9.92 | UT-S09-590 |
| EX-9.93 | UT-S09-586 |
| EX-9.94 | ST-S09-228 |
| §2.127.3 计数器 | UT-S09-588、UT-S09-589 |
| 指令文件第 5 步 | UT-S09-591 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S09"`。
- 本节的 EX-9.88～EX-9.94 指 `core-S09-change-lifecycle.md`（S09 EX 编号跨两份场景文档唯一）。

## S09 Cursor 活跃提案下的 shell 重定向识别测试（cursor-heredoc-redirect-parse）

> 覆盖场景 `core-S09-change-management.md`「S09 Cursor 活跃提案下的 shell 重定向识别（cursor-heredoc-redirect-parse）」Step 1～12、EX-9.95～EX-9.100；功能规格 §2.128；`spec/pretooluse-guard.md`「Cursor hooks 部分强度门禁适配合同 > 事件字段归一化」；Team openlogos #33；提案决策 C02～C06。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。
>
> **夹具 CR**：`mktemp -d` 一次性 launched git 项目，沿用 `cli/test/s09-guard-vcs-fixtures.ts` 的 `G-repo`（含 `src/`）；活跃提案 `x-change`（`logos/.openlogos-guard` 指向它），按用例构造 `proposal_step` 为 `writing`、`ready-to-delta`、`delta-writing`、`ready-to-merge`、`coding` 之一，并以运行时 `readSessionState` 读回核对。引擎用仓库内 `plugin/bin/guard-post-check.cjs`（运行时的源码布局回落）。
>
> **判定入口**：除特别说明外，以 `plugin-cursor/hooks/runtime.cjs` 导出的完整入口 `run('shell', <hook JSON>, …, { platform: 'darwin' })` 取 `beforeShellExecution` 的最终输出。hook JSON 含 `hook_event_name: "beforeShellExecution"`、`command`、`workspace_roots: [<项目根>]`；`cwd` 默认等于项目根，F4 类用例按需改写或省略。「放行」指 `permission === 'allow'`、退出码 0；「拒绝」指 `permission === 'deny'`、退出码 2，原因含 active change、proposal_step 与目标路径。
>
> **阶段规则**指：`writing` / `ready-to-delta` / `delta-writing` / `ready-to-merge` 拒绝，`coding` 放行。**plan 阶段**指 `writing` 与 `ready-to-delta`。
>
> **基线夹具（旧版对照）**：受版本控制的 `cli/test/fixtures/cursor-redirect-baseline-0.16.47.json`，记录提交 `b011bfd7f6b27f7adfabdca83a9421f83dfb0a3f`（0.16.47）的 Cursor 运行时对本节固定输入集的最终输出（delta-r1 F5）。
> - 每条记录的键为「用例臂标识」（如 `UT-S09-592/ready-to-delta/①`），值为 `permission`、退出码与原因文本；原因文本中的项目根绝对路径替换为 `<ROOT>`。
> - 文件顶层带 `baseline_commit`（上述完整提交号）与 `inputs_sha256`（固定输入集的摘要）。
> - 由随代码提交的生成脚本 `cli/test/fixtures/gen-cursor-redirect-baseline.mjs` 写出。该脚本只在具备该提交的本地检出中手工运行：以 `git show` 取出该提交的 `plugin-cursor/hooks/runtime.cjs` 与 `plugin/bin/guard-post-check.cjs`，并置于夹具外的临时目录（屏蔽源码布局回落），按同一入口调用。
> - 日常回归（含 CI 与 Windows 回归的浅检出）只读取夹具，不执行 `git show`、不需要历史对象。测试先断言夹具的 `baseline_commit` 等于上述提交号，`inputs_sha256` 等于测试中固定输入集的摘要；不一致即判失败，并提示重新生成夹具。下文「旧版对照」均指此夹具中的对应记录。
>
> **白名单**：除 UT-S09-596 外，各用例的输入都不命中 `SHELL_SAFE_PATTERNS`（不以 `cat `、`cd `、`echo ` 等开头），确保进入解析器路径（delta-r1 F1）；白名单直接放行的输入只在 UT-S09-596 中断言。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-592 | 只读 heredoc 与引号内 `>` 放行（#33 原例） | EX-9.95、§2.128.3、§2.128.5 ⑥ | 夹具 CR，依次取 `writing`、`ready-to-delta`、`delta-writing`、`ready-to-merge` | 命令：① #33 原例 `python3 - <<'EOF'` / `label = "x"` / `print(len(label) > 0)` / `EOF`；② `python3 gen.py "a > b"`；③ 同 ① 但定界符为 `<<"EOF"` | 每个阶段三条均放行；对照：旧版对照在 `ready-to-delta` 对 ① 拒绝且原因中的目标以 `0)` 开头 |
| UT-S09-593 | 输出重定向目标逐个判定 | EX-9.96、EX-9.99、§2.128.5 ②④⑥ | 夹具 CR，`ready-to-delta` | ① `python3 - <<'EOF' > logos/changes/x-change/tasks.md`（正文同原例）；② `python3 gen.py >src/x`；③ `python3 gen.py > logos/changes/x-change/tasks.md 2> src/x`；④ `python3 - <<'EOF' > src/x.txt`（正文同原例）；⑤ `python3 gen.py "$(cat a > src/y)"`；⑥ `python3 gen.py > /tmp/out 2>/dev/null` | ① 放行；② ③ ④ ⑤ 拒绝，原因中的目标路径分别为 `src/x`、`src/x`、`src/x.txt`、`src/y`；⑥ 放行 |
| UT-S09-594 | 写入信号组合：只替换重定向来源，混合写命令处理不变 | §2.128.5 ④⑤、提案决策 C04（proposal-r1 F1） | 夹具 CR，`ready-to-delta`、`delta-writing`、`coding` | ① 纯正文比较（#33 原例）；② 正文比较加外层重定向：原例定界符行加 `> logos/changes/x-change/tasks.md`；③ 仅有其他写入信号：`node - <<'EOF'` / `require('fs').writeFileSync('a', 'b')` / `EOF`；④ 混合：`sed -i s/a/b/ src/a.js > logos/changes/x-change/deltas/n.md` | ① 三个阶段放行；② 三个阶段放行（提案 `tasks.md` 在三个阶段都在允许范围内）；③ `ready-to-delta`、`delta-writing` 拒绝，`coding` 放行；④ `delta-writing` 放行，结论与旧版对照相同 |
| UT-S09-595 | heredoc 正文能否按字面忽略（接收方与可疑文本绑定同一正文） | EX-9.95、EX-9.97、§2.128.3 (b) | 夹具 CR，`ready-to-delta` 与 `coding` | ① `python3 - <<EOF`，正文 `print(1 > 0)`（未引号定界符、无 `$(`）；② `python3 - <<EOF`，正文 `` x = "`date`" `` 与 `$(date > src/z)` 两臂；③ `python3 - <<\EOF`，正文 `$(date)`；④ `python3 - <<'EOF' \| bash`，正文 `print("echo x > src/a")`（经管道交给 bash）；⑤ `bash <<'EOF'`，正文 `echo x > src/a`；⑥ #33 原例后另起一行 `bash --version`；⑦ `python3 - <<'PY'`（正文 `print(2 > 1)`）后另起一行 `bash <<'SH'`（正文 `:`）；⑧ `sudo python3 - <<'EOF'`，正文同原例；⑨ 命令替换内的 heredoc：`python3 run.py "$(python3 - <<'EOF'`、正文 `print(1 > 0)`、`EOF`、`)"` 四行（带 heredoc 的段在命令替换内部，接收方无法确定）；⑩ `python3 - <<'EOF' \| bash`，正文 `print("ls")` | `ready-to-delta`：① ⑥ ⑦ ⑩ 放行；② 两臂 ③ ④ ⑤ ⑧ ⑨ 拒绝。`coding`：全部放行。各条只断言最终 hook 决策，不执行脚本内容 |
| UT-S09-596 | 安全白名单优先不变 | §2.128.2、提案决策 C04 ①（proposal-r1 F3） | 夹具 CR，`ready-to-delta` | ① `echo x > src/a`；② `cat <<'EOF' > src/a`（正文 `x`）；③ `cat <<'EOF' \| bash`（正文 `echo x > src/a`）；④ `cd $D && python3 gen.py > tasks.md`；⑤ `python3 gen.py > src/a` | ① ～ ④ 放行（命中白名单直接返回，不进入解析器路径；与旧版对照相同）；⑤ 拒绝，目标 `src/a` |
| UT-S09-597 | 执行目录与 `cd` 决定相对目标 | EX-9.98、§2.128.4 | 夹具 CR，`ready-to-delta` | 命令 `python3 gen.py > tasks.md`：① `cwd` 为 `<根>/logos/changes/x-change`；② `cwd` 为项目根；③ 省略 `cwd`，只有 `workspace_roots`；另 ④ `cwd` 为项目根，命令 `python3 prep.py && cd logos/changes/x-change && python3 gen.py > tasks.md`（与 ② 对照：同一执行目录，`cd` 使相对目标改为提案 `tasks.md`）；⑤ `python3 prep.py && cd $D && python3 gen.py > tasks.md`；⑥ 省略 `cwd`，命令 `python3 gen.py > <根的绝对路径>/src/x`；⑦ 目标含变量 `python3 gen.py > $OUT` | ① 放行；② 拒绝，目标 `tasks.md`（根目录）；③ 拒绝（相对目标无法确定，阶段规则）；④ 放行；⑤ 拒绝（阶段规则）；⑥ 拒绝，目标 `src/x`；⑦ 拒绝（阶段规则）。①～⑦ 在 `coding` 下全部放行 |
| UT-S09-598 | 引擎不可用时与修复前逐字相同 | EX-9.100、§2.128.6、提案决策 C05（proposal-r1 F5） | 夹具 CR，`ready-to-delta`；两种夹具：引擎可用；引擎缺失（运行时副本与引擎分离放置，项目内无 `.cursor/hooks/openlogos-guard-post.cjs`，屏蔽源码布局回落）；另以注入使 `parseShell` 抛出异常 | 对 UT-S09-592～597 的全部命令，分别取本版（引擎缺失、解析异常）与旧版对照（引擎缺失）的 `run('shell', …)` 输出 | 本版引擎缺失与解析异常两种情形，每条命令的 `permission`、退出码与原因文本都与旧版对照（基线夹具中引擎缺失的记录）相同：#33 原例拒绝，原因中的目标以 `0)` 开头；有活跃提案时原因不附 `openlogos sync` 提示（delta-r1 F4）；引擎可用时的结论与 UT-S09-592～597 一致；两种夹具对同一输入的结论差异如实记录在测试输出中 |
| UT-S09-599 | 不适用范围逐条不变 | §2.128.2、提案决策 C02 | 夹具 CR 与本版之前的既有夹具：① 无活跃提案、git 判据生效；② 无活跃提案、非 git 回落；③ initial 生命周期；④ `platform: 'win32'`、有活跃提案 | 对 UT-S09-592～597 的全部命令（④ 另用其既有 PowerShell 向量），比较本版与旧版对照的 `run('shell', …)` 输出 | 四种情形下每条命令的 `permission`、退出码与原因文本都与旧版对照相同 |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S09-229 | 端到端：经 hook 子进程判定 #33 原例、越界重定向与提案子目录写入 | Step 1～12、EX-9.95、EX-9.96、EX-9.98 | 夹具 CR，`ready-to-delta`；把 `plugin-cursor/hooks/runtime.cjs` 与 `plugin/bin/guard-post-check.cjs` 按 `openlogos sync` 的部署布局复制为项目内 `.cursor/hooks/openlogos-runtime.cjs`、`.cursor/hooks/openlogos-guard-post.cjs` | 主臂（各平台执行，delta-r1 F3）：起一个 Node 子进程，加载该部署副本，调用其导出的 `run('shell', <stdin 原文>, <项目根>, { platform: 'darwin' })`，把返回的 `output` 以 JSON 写到 stdout，并以返回的 `exitCode` 退出；stdin 传 hook JSON。宿主入口对照臂：非 win32 宿主另以 `node .cursor/hooks/openlogos-runtime.cjs shell` 直接启动同一副本、传同样输入；win32 宿主上该臂写显式 skip（原因：直接入口取宿主平台，进入 PowerShell 分支，不在本用例范围）。两臂依次：① #33 原例（`cwd` 为项目根）；② `python3 - <<'EOF' > src/x.txt`（正文同原例）；③ `python3 - <<'EOF' > tasks.md`（正文同原例，`cwd` 为 `<根>/logos/changes/x-change`）；④ ③ 去掉 `cwd`；最后读取项目内 `src/`、`logos/changes/x-change/` 的文件列表 | 两臂结果相同：① stdout `{"permission":"allow"}`、退出码 0；② `permission` 为 deny、退出码 2，`user_message` 与 `agent_message` 含 `x-change`、`ready-to-delta` 与 `src/x.txt`；③ 放行；④ 拒绝；hook 只给结论，不执行命令，项目文件不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| EX-9.95 | UT-S09-592、UT-S09-595、ST-S09-229 |
| EX-9.96 | UT-S09-593、ST-S09-229 |
| EX-9.97 | UT-S09-595 |
| EX-9.98 | UT-S09-597、ST-S09-229 |
| EX-9.99 | UT-S09-593 |
| EX-9.100 | UT-S09-598 |
| §2.128.2 白名单优先与不适用范围 | UT-S09-596、UT-S09-599 |
| §2.128.5 混合写命令不变 | UT-S09-594 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台：以 `platform` 参数调用运行时，与宿主平台无关；ST-S09-229 主臂的子进程同样显式传 `platform: 'darwin'`，只有宿主入口对照臂在 win32 上写显式 skip。旧版对照只读基线夹具，浅检出可运行。写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S09"`。
- 测试文件登记进 `cli/package.json` 的 `test:windows`，使 Windows 回归 job 同样执行。
- 本节的 EX-9.95～EX-9.100 指 `core-S09-change-management.md`（S09 EX 编号跨两份场景文档唯一）。

## S09 写前检查与会话内阶段变化（antigravity-pi-adapters）

自动夹具用真实入口和本地协议驱动器。驱动器仅在协议允许后写入无害的临时目标，断言调用次数、前后字节和理由。模拟信任、退回审批和失效只证明入口行为，真实工具履约另由人工冒烟检查。

| 用例 ID | 用例名称 | 前置条件 | 操作步骤 | 预期结果 | 需求追溯 |
|---|---|---|---|---|---|
| UT-S09-600 | Antigravity 协议映射 | 使用本地路径、子目录和匹配的工作区 | 分别送入 SessionStart、write_file、edit_file、run_command 与 read_file，检查标准输出和退出码 | 启动结果含 injectSteps 及当前阶段。允许和拒绝都只返回一个 JSON 且退出 0。拒绝含 deny 和具体理由。没有自动批准或权限覆盖 | AC-AP-04、AC-AP-05 |
| UT-S09-601 | Pi 回调及权限隔离 | 本地事件夹具记录扩展注册和模型上下文 | 触发 session_start、before_agent_start、write、edit、bash、read，分别模拟同意信任和工具取消 | 扩展每事件只注册一次，保留原提示。拒绝返回 block 为真且含原因。取消、无可用确认界面或只有信任决定均不满足单次审批 | AC-AP-04、AC-AP-06 |
| UT-S09-602 | 多目标和命令归一 | 准备项目内外目录、含空格路径、可模拟链接的文件系统 | 覆盖相对路径、根内绝对路径、目录回退越界、链接逃逸、冲突字段、未知写工具、切目录后重定向及读写复合命令 | 以真实目录和所有目标判定。任一越界、冲突或未知潜在写操作即拒绝。允许已知纯读取，不因首段只读漏过后续写入 | AC-AP-05 |
| UT-S09-603 | 拒绝路径上的运行故障 | 固定时钟并提供可抛错或超时的判定器 | 送入非法事件、缺字段、配置损坏、依赖异常和内部超时 | 两端分别返回协议拒绝，宿主未调用入口的样本不算成功。诊断与正常策略拒绝区分，无原始参数泄漏 | AC-AP-05、AC-AP-07 |
| UT-S09-604 | 手动与自动确认边界 | 同一受管项目切换手动会话与本轮自动授权 | 分别请求流程确认点、approve、accept、强制晋级和非授权的保护配置写入 | 手动模式保留逐项确认，全自动不能绕过人工验收、审批、晋级和保护配置限制。取消后没有执行副作用 | AC-AP-06 |
| ST-S09-600 | 两端启动与未立案阻断 | 使用已上线且无提案的仓库，含已入库源文件 | 从子目录启动协议夹具，分别尝试读取、修改、新建受保护文件和命令写入 | 上下文表明当前须先立案。读取成功。每次拒绝均有理由，原目标摘要不变且新目标未创建 | AC-AP-04、AC-AP-05 |
| ST-S09-601 | 同会话跨阶段 | 保留同一会话并依序提供有效的前后阶段夹具 | 按计划、增量、待合并、待批准切片、编码、归档依次尝试阶段内和阶段外文件 | 计划不能写源码。批准后仅当前增量可写，其他提案不可写。待合并和切片未批准时不得编码。批准后仅允许范围内代码，合并主文档仍受保护。归档后再次拒绝 | AC-AP-05、AC-AP-06 |
| ST-S09-602 | 失效及恢复 | 两个宿主均有启动和检查记录 | 模拟关闭入口、丢失回调、Pi 重载、故障和重启，分别发起状态查询 | 未收到事件时不声称已阻断。过期或新代次没有继承旧检查，错误不会被普通后续调用覆盖。新会话重新观测 | AC-AP-04、AC-AP-07 |

在每个用例独立的临时项目中执行，ST 使用构建后的 CLI 或实际部署到夹具的入口。固定输入和时钟，不连接账号或改动真实用户配置。每条用例通过 OpenLogos reporter 按表内编号写入 `logos/resources/verify/test-results.jsonl`，断言失败必须记为失败，结束后清理夹具。

## S09 change-writer 最小实现论证参照对齐提示（change-writer-reference-alignment）

针对需求 #42，在既有 `cli/test/s09-single-source-proposal.test.ts` 中新增单测，静态核对双语 `change-writer` 技能的 Step 4「最小实现论证 / Minimal Implementation Rationale」要点内容与落位（不新增独立单测文件、不重复搭建全链路项目初始化；随包插件副本 `plugin/skills/change-writer/SKILL.md` 与 `cli/asset-manifest.json` 一致性复用验收预跑 `test-with-assets-check`，未增设校验/模板复用既有 `UT-S09-360` / `UT-S09-361`）。

| 用例 ID | 用例名称 | 前置条件 | 操作步骤 | 预期结果 | 需求追溯 |
|---|---|---|---|---|---|
| UT-S09-605 | change-writer 双语「最小实现论证」参照对齐提示落位与原句核对 | 读取仓内权威源文件 `skills/change-writer/SKILL.md` 与 `skills/change-writer/SKILL.en.md` | 1. 提取中文 `### Step 4: 生成 proposal.md` 下的 `- **最小实现论证**` 列表项（截止至下一个列表项之前）；2. 提取英文 `### Step 4: Generate proposal.md` 下的 `- **Minimal Implementation Rationale**` 列表项（截止至下一个列表项之前），归一连续空白；3. 核对两处列表项各自包含对应参照对齐原句，且仍维持无新增检查约束的自律声明；4. 核对 `proposalTemplate('zh', ...)` 与 `proposalTemplate('en', ...)` 的「最小实现论证」脚手架未引入额外输出模板字段或检查项 | 中文列表项包含逐字原句「用户指定参照时，优先复用其实现，逐项对齐实际行为，只保留有明确需求或可验证技术依据的差异。」且保留「这一段不受任何检查约束，完全靠自律」；英文列表项包含等价原句「When the user specifies a reference, prefer reusing its implementation, align actual behavior item by item, and keep only differences backed by explicit requirements or verifiable technical grounds.」且保留「Nothing checks this section — it rests entirely on self-discipline.」；脚手架未增加新模板项；全平台自动运行 | openlogos #42、C02、C03 |

### 自动化与证据要求

- 用例自动执行，不带 `[manual]` 标记，不限平台；落在既有 `cli/test/s09-single-source-proposal.test.ts` 内，随现有测试集与 OpenLogos reporter 上报（测试名含 `UT-S09-605`，`scenario_id="S09"`）。
