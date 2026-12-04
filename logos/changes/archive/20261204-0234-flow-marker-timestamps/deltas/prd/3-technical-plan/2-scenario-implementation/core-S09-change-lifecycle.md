## MODIFIED — S09 放行「批准方案」门时写入批准时间（layered-decl-fail-and-flow-timeline） > EX-9.72：`PLAN_APPROVED` 已存在
- **触发条件**：旧版 CLI 写入的空文件；或渲染面板写入的 UI provenance body。
- **期望响应**：不改写，文件字节不变；派生结果照旧。openlogos 不对已有标记补写时间：标记存在即已离开 `ready-to-delta`，此刻不是批准事件（flow-marker-timestamps，功能规格 §2.124.2）。
- **副作用**：标记缺时间时，由该标记的写入方在其批准事件中按 `PLAN_APPROVED` 内容约定（§2.124.1）补写；flow-marker-timestamps 之前的存量提案不回填，Team 的「写规格」开始时间显示为未知。

## MODIFIED — S09 放行「批准方案」门时写入批准时间（layered-decl-fail-and-flow-timeline） > 追溯

- 需求：AC-PLAN-APPROVED-AT-01～03；内容约定与带原型确认信息的写入见 AC-PLAN-APPROVED-AT-04～05（flow-marker-timestamps）。
- 功能规格：§2.120.7；§2.124.1～§2.124.2（flow-marker-timestamps）。
- 规范：`spec/flow-spec.md`（plan-exit 被 auto 消费时写入的内容与写入方内容约定）、`spec/change-management.md`（`PLAN_APPROVED` 载体与向后兼容）。
- 测试：`core-S24-test-cases.md`「S24 批准方案时间测试（layered-decl-fail-and-flow-timeline）」与「S24 带原型确认信息的批准记录时间测试（flow-marker-timestamps）」。

## ADDED — S09 合并写入开始时间（flow-marker-timestamps）

> 来源变更：flow-marker-timestamps（Team 需求池 openlogos #24；决策 C06）。规则权威见功能规格 §2.124.3 与 §2.69.2；需求 AC-SPEC-MERGED-START-01～03。本节补充 `openlogos merge` 首次合并写入的 `SPEC_MERGED` 记录：在 `completed_at` 旁写合并开始时间。

### 场景目标

Team 按远端提交中的流程标记还原提案的阶段时间线时，能取得「合并规格」阶段的开始时间。

### 参与者与前置条件

| 参与者 | 职责 |
|---|---|
| driver 或用户 | 执行 `openlogos merge <slug>` |
| merge 命令入口（`cli/src/commands/merge.ts`） | 在任何检查之前记下本次命令的开始时刻，传给直接合并 |
| 直接合并（`runDirectMerge` → `mergeDirect`，`cli/src/lib/merge-direct.ts`） | 准备 `merge_complete` 记录（含 `started_at`、`completed_at`、`test_change_set`、`merge_baseline`），与规格同一事务落盘 |
| `SPEC_MERGED` | 首次合并后的结构化事实源 |
| Team | 从远端提交读取 `started_at` |

前置条件：活跃提案尚无 `SPEC_MERGED`；默认环境（未设置内部测试开关）。提案可以有可合并 delta，也可以是没有 delta 的纯代码提案——两者都走直接合并。

### 时序

```mermaid
sequenceDiagram
    participant D as driver / 用户
    participant M as merge 命令入口
    participant X as mergeDirect
    participant F as SPEC_MERGED
    participant T as Team

    D->>M: Step 1: openlogos merge <slug>
    M->>M: Step 2: 记下开始时刻 started_at（任何检查之前）
    M->>M: Step 3: 准入检查（change-lint 同判、原型门、delta 扫描）
    M->>X: Step 4: 直接合并（传入 started_at）
    X->>X: Step 5: 合成目标、构建 test_change_set 与 merge_baseline
    X->>F: Step 6: 与规格同一事务写 {type: merge_complete, started_at, completed_at, ...}
    M-->>D: Step 7: 输出 merged
    T->>F: Step 8: 读取 started_at（合并规格开始）与 completed_at
```

### 步骤说明

1. driver（全自动）或用户执行 `openlogos merge <slug>`。
2. 命令入口在任何检查之前取 `new Date().toISOString()` 作为 `started_at`。
3. 准入检查照旧；被拒绝时不写 `SPEC_MERGED`。
4. 调用直接合并，传入 `started_at`。没有 delta 的纯代码提案同样走这一步（安装版不走旧回归测试模式）。
5. 合成全部目标、构建 `test_change_set` 与 `merge_baseline`（既有行为）。
6. `SPEC_MERGED` 记录为 `type: "merge_complete"`，在 `completed_at` 旁写 `started_at`，与规格同一事务落盘；`started_at` ≤ `completed_at`。
7. 输出 `merged`（既有行为）。
8. Team 从远端提交读取 `started_at` 作为「合并规格」阶段的开始时间。

### 异常与边界

#### EX-9.77：首次合并失败后重跑
- **触发条件**：首次合并被准入检查拒绝，或落盘失败且确认已整批回滚；随后再次执行 `openlogos merge <slug>` 并成功。
- **期望响应**：失败的那次不留下 `SPEC_MERGED`；成功那次的 `started_at` 为该次命令的开始时刻。
- **副作用**：无。

#### EX-9.78：记录已落盘但命令以非零退出
- **触发条件**：规格与 `SPEC_MERGED` 已随事务提交落盘，提交后的清理失败，命令以非零退出（功能规格 §2.84.3 档 C）；随后以相同 delta 重跑。
- **期望响应**：已落盘记录中的 `started_at` 归属那次命令；重跑结果为 `already-merged`，不改写 `started_at`。
- **副作用**：无。

#### EX-9.79：已合并后的再次调用
- **触发条件**：delta 不变再次 merge；或修改 delta 后增量修正；或 `--restore-drift`。
- **期望响应**：`already-merged` 不写记录；增量修正与 `--restore-drift` 沿用首次合并的 `started_at` 与 `completed_at`；本版之前写入、没有 `started_at` 的记录在修正后仍没有该字段。
- **副作用**：无。

### 追溯

- 需求：AC-SPEC-MERGED-START-01～03、AC-FLOW-MARKER-TIME-01。
- 功能规格：§2.124.3、§2.69.2。
- 规范：`spec/cli-json-output.md`「SPEC_MERGED 结构（结构化事实源）」。
- 测试：`core-S09-test-cases.md`「S09 合并写入开始时间测试（flow-marker-timestamps）」。
