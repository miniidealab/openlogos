---
title: "tasks.md 格式"
description: 变更提案任务文件的结构化格式规格——章节标记、状态检测与基于阶段的组织。
---

本规格定义 OpenLogos 变更提案中 `tasks.md` 的结构化格式。CLI 依赖此格式来准确判断提案各阶段的任务状态。

## 格式总览

`tasks.md` 使用带标记的章节来组织任务，每个章节对应提案工作流中的一个阶段：

```markdown
# 实现任务

## [delta] 规格变更
- [ ] Produce delta file to deltas/prd/1-product-requirements/ — update requirements
- [ ] Produce delta file to deltas/api/ — update API YAML

## [code] 代码实现
- [ ] Implement business logic in src/xxx
- [ ] Write corresponding tests

## [deploy] 部署执行
- [ ] Deploy to staging environment
- [ ] Verify deployment health
```

## 章节标记

| 标记 | 阶段 | 用途 |
|--------|-------|---------|
| `[delta]` | 规格变更 | delta 文件产出任务 |
| `[code]` | 代码实现 | 业务代码 + 测试代码任务 |
| `[deploy]` | 部署 | 部署执行任务（可选） |

无标记的章节被视为通用任务，不影响提案步骤检测。

### `[code]` 在 merge 后填写，而非 `write-tasks` 阶段

在重构后的 launched 流程下（见 [变更管理](/zh/specs/change-management) 与 [切片规划](/zh/specs/slice-planner)），`[code]` 切片**不再在 plan 阶段填写**。`write-tasks`（change-writer）**只产 `[delta]` 和 `[deploy]`**，其完成判定为 `tasks_delta_filled`。`[code]` 切片改由 `slice-planner` 在一个独立的 `slice` 子流程里、在 **merge 之后**对已合并规格 + 真实测试 ID 划分——其完成判定为 `tasks_code_filled`（切片已写出、全部未勾）。

- 无 `[delta]` 的纯代码提案仍须**保留空的 `## [code]` 标题**。这令 `parseTaskSections` 非 null、`code_required` 为真，但不代表可以立刻切片：提案必须先执行 no-delta `openlogos merge <slug>` 并获得 `SPEC_MERGED` marker。
- `SPEC_MERGED` 存在后，只有能从 `proposal.md`、`tasks.md` 或已合并测试 delta 中解析出真实 `UT-*` / `ST-*` / `SMOKE-*` ID，才允许进入 `plan-slices`。缺 ID 时返回 `test-id-required`，不得写占位切片。
- 若 `[code]` 被提前填充（在 `write-tasks` 阶段、切片阶段合法进入之前），`openlogos merge` 会在进入 spec-complete 之前把它 auto-reset 回空标题（旧原文备份到 `CODE_AUTORESET`），使 `slice-planner` 始终是切片的唯一事实源。

### `[code]` 切片如何写入：`openlogos slice plan`

切片不是手工敲进 `tasks.md` 的。`slice-planner` 产出结构化的 `slices.json`——每个切片一项，含 `slice_id`、`task_text`、`owned_test_ids`、`runner_selectors`、`spec_targets`——交给 CLI：

```bash
openlogos slice plan --file slices.json [--slug <slug>] [--format json]
```

一次调用内，命令校验输入、把 `## [code]` 的正文替换为每个切片一个复选框、写出 `logos/changes/<slug>/TEST_SLICE_MANIFEST.json`，并依据刚写出的 `tasks.md` 计算 manifest 的 `task_fingerprint`。两个文件都先写临时文件并校验通过后才替换，输入被拒时两者都保持原样。`[delta]` / `[deploy]` 分节及其勾选状态逐字节保留；同一输入重复执行是幂等的（已有勾选状态保留）。

- `TEST_SLICE_MANIFEST.json` 记录每个切片**拥有**哪些测试 ID。`openlogos verify` 只从该清单读取归属——绝不从 `[code]` 散文中解析——据此运行切片 checkpoint 与最终全量验收。
- 切片写出后，由 `slice-exit` 门批准（`SLICES_APPROVED`），提案才进入 `coding`。
- 若之后已合并规格发生变化（例如 `openlogos merge` 增量修正后），用相同或更新后的 `slices.json` 重跑 `openlogos slice plan` 重建清单。
- 目标必须是**活跃**提案：不传 `--slug` 时取 guard 的活跃提案；`--slug` 与之不同（或没有 guard、guard 无法解析）时以 `SLICE_PLAN_NO_ACTIVE_CHANGE` 拒绝，两份文件都不改。切片清单与测试变更集中的模块取自 guard（缺失时为 `core`），登记在其他模块的提案也能通过 verify。

详见 [`openlogos slice`](/zh/cli/slice) 与 [切片规划](/zh/specs/slice-planner)。

## 任务格式

每个任务是一个 Markdown 复选框：

```markdown
- [ ] Uncompleted task description
- [x] Completed task description
```

## CLI 如何使用此格式

### 提案步骤检测

`openlogos status` 读取 `tasks.md` 来判断当前提案步骤：

| 条件 | 提案步骤 |
|-----------|---------------|
| `[delta]` 章节有未勾选项 | `delta-writing` |
| 所有 `[delta]` 项已勾选 | `ready-to-merge` |
| 无 `[delta]` + 需要代码 + 无 `SPEC_MERGED`/`MERGED` | `spec-complete-required` |
| `SPEC_MERGED` 存在 + 需要代码 + 缺真实测试 ID | `test-id-required` |
| `SPEC_MERGED` 存在 + `[code]` 尚未规划 | `ready-to-implement` / `plan-slices` |
| `SPEC_MERGED` 存在 + `[code]` 已规划 + `SLICES_APPROVED` 存在 | `coding` |
| 所有 `[code]` 项已勾选（或无 `[code]` 章节） | `ready-to-verify` |
| `VERIFY_PASS` 存在 + `[deploy]` 有未勾选项 | `ready-to-deploy` |
| 所有 `[deploy]` 项已勾选 | `deploy-done` / `ready-to-smoke` |
| 当前部署的 smoke 在等待人工验收（`gate.result=PENDING`） | `awaiting-manual-acceptance`——由人执行 `openlogos accept` 记录结果后重跑 smoke；`--auto` 不放行 |

### 门禁标记

plan 门与切片门在提案目录留下 JSON 标记。步骤判断只看标记**是否存在**，时间字段用于还原阶段时间线：

- `PLAN_APPROVED`——`{"schema":"openlogos/plan-approved@1","approved_at":"…"}`，可选 `requested_at`（进入等待批准方案的时刻）。所有写入方（CLI、RunLogos、第三方宿主）都必须带 `approved_at`，改写时保留合法的已有时间。
- `SLICES_APPROVED`——`{"schema":"openlogos/slices-approved@1","approved_at":"…"}`，只写一次、不再刷新。
- 首次合并写入的 `SPEC_MERGED` 带 `started_at` 与 `completed_at`。

旧版写的空标记仍然有效，读取方须容忍时间字段缺失。

### 部署决策

`[deploy]` 章节的存在意味着提案需要部署：

- **有 `[deploy]` 章节** → `deployment_required: true`（从任务视角看）
- **无 `[deploy]` 章节** → 回退到 `proposal.md` 的部署影响声明

如果 `proposal.md` 写「无需部署」但 `tasks.md` 有 `[deploy]` 章节，`openlogos status --format json` 会报告 `deployment_decision_conflict`。

- 英文提案的 **Deployment Impact**（`Deployment required` / `Smoke required` / `Deployment reason`）自 0.16.45 起与中文「部署影响」同样被流程派生与 `change-lint` 读取。已有英文提案中明确填写的决定因此生效——例如 `Smoke required: no` 的提案部署后直接进入 `deploy-done`。
- 环境登记表配置了 [`proposal_default_env`](/zh/specs/environments#提案默认部署环境) 时，`openlogos change` 把「部署影响」预填为需要部署到该环境，并生成 `[deploy]` 段。只有用户明确说「这次不部署」时才同时删去两者。
- 部署到配置了门禁（`promote_from`、`require_approval`、`require_release_pass`）的环境须走 `openlogos deploy`；`openlogos deploy-done --env` 对这类环境以 `DEPLOY_DONE_GATED_ENV` 拒绝。见[环境登记表](/zh/specs/environments)。

## 编写指南

1. 每个任务应是一个单一、可执行的事项
2. 任务应足够具体以便验证完成
3. delta 任务应引用目标目录
4. 代码任务应引用源文件或模块
5. 部署任务应引用目标环境

## 示例：完整生命周期

```markdown
# 实现任务

## [delta] 规格变更
- [x] Produce delta to deltas/prd/1-product-requirements/ — add S05 acceptance criteria
- [x] Produce delta to deltas/api/ — add GET /suggestions endpoint
- [x] Produce delta to deltas/test/ — add S05 test cases

## [code] 代码实现
- [x] Implement suggestion engine in src/lib/suggestions.ts
- [x] Add GET /suggestions route handler
- [x] Write UT-S05-01 through UT-S05-06 test code
- [x] Write ST-S05-01 through ST-S05-03 scenario tests
- [x] Add OpenLogos reporter to test runner

## [deploy] 部署执行
- [ ] Deploy to staging
- [ ] Verify /suggestions endpoint responds
```

## 相关

- [变更管理](/zh/specs/change-management)——完整提案生命周期
- [`openlogos status`](/zh/cli/status)——读取 tasks.md 进行提案步骤检测
- [`openlogos change`](/zh/cli/change)——创建初始 tasks.md 模板
- [`openlogos slice plan`](/zh/cli/slice)——写入 `[code]` 切片与 `TEST_SLICE_MANIFEST.json`
