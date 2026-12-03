## ADDED — S09 放行「批准方案」门时写入批准时间（layered-decl-fail-and-flow-timeline）

> 来源变更：layered-decl-fail-and-flow-timeline（Team 需求池 openlogos #14；决策 C03）。规则权威见功能规格 §2.120.7；需求 AC-PLAN-APPROVED-AT-01～03。本节补充「proposal/tasks 写完后的 final 前前沿校验」第 3 条中 `next --auto` 对 `plan-exit` 的放行：写入的 `PLAN_APPROVED` 带批准时间。

### 场景目标

Team 按远端提交中的流程标记还原提案的阶段时间线时，能取得「写规格」阶段的开始时间（批准方案的时刻）。

### 参与者与前置条件

| 参与者 | 职责 |
|---|---|
| driver 或用户 | 执行 `openlogos next --auto` |
| `next --auto` | 提案处于 `ready-to-delta` 时消费 plan-exit 门：追加 `GATE_AUTO_PASSED`、写 `PLAN_APPROVED` |
| `PLAN_APPROVED` 写入函数 `writePlanApprovedMarker` | 文件不存在时写带时间的 JSON；已存在不改写 |
| 读取方（`readPlanApproved`、`classifyProvenance`、`status` / `next` 派生） | 以存在性为状态源；UI provenance 的严宽判定只看 UI 字段 |
| Team | 从远端提交读取 `approved_at` |

前置条件：活跃提案的 `proposal.md` 与 `tasks.md` 已脱模板，尚无 delta，`PLAN_APPROVED` 不存在（`proposal_step` 为 `ready-to-delta`）。

### 时序

```mermaid
sequenceDiagram
    participant D as driver / 用户
    participant N as next --auto
    participant W as writePlanApprovedMarker
    participant F as PLAN_APPROVED
    participant R as 读取方

    D->>N: Step 1: openlogos next --auto
    N->>N: Step 2: 派生为 ready-to-delta，plan-exit 门可跳
    N->>N: Step 3: 追加 GATE_AUTO_PASSED（gate_id plan-exit）
    N->>W: Step 4: 写批准记录
    W->>F: Step 5: 文件不存在 → 写 {"schema":"openlogos/plan-approved@1","approved_at":"<ISO 8601>"}
    N-->>D: Step 6: 派生为 delta-writing，next_node 为 write-delta
    R->>F: Step 7: 读取（存在即已批准；UI provenance 判 legacy）
```

### 步骤说明

1. driver（全自动）或用户执行 `openlogos next --auto`。
2. 派生结果为 `ready-to-delta`，plan-exit 门可跳，放行。
3. 向 `GATE_AUTO_PASSED` 追加审计行（既有行为）。
4. 调用 `writePlanApprovedMarker`，不带 UI provenance。
5. `PLAN_APPROVED` 不存在时写入一行 JSON：`schema` 为 `openlogos/plan-approved@1`，`approved_at` 为写入时刻（ISO 8601）。已存在时不改写。
6. 重新派生为 `delta-writing`，`next_node.id` 为 `write-delta`（既有行为）。
7. 读取方以存在性判断 plan-exit 已过；新 body 没有 `ui_prototype_rendered`，UI provenance 判 `legacy`，与空文件相同。Team 从远端提交读取 `approved_at` 作为「写规格」阶段的开始时间。

### 异常与边界

#### EX-9.72：`PLAN_APPROVED` 已存在
- **触发条件**：旧版 CLI 写入的空文件；或渲染面板写入的 UI provenance body。
- **期望响应**：不改写，文件字节不变；派生结果照旧。
- **副作用**：这类提案没有 `approved_at`，Team 的「写规格」开始时间显示为未知。

#### EX-9.73：不经 `next --auto` 推进的提案
- **触发条件**：人工确认方案后直接产出 delta，未执行 `next --auto`。
- **期望响应**：不写 `PLAN_APPROVED`（既有行为），派生以 delta 进度为准。
- **副作用**：没有批准时间。

#### EX-9.74：重复执行 `next --auto`
- **触发条件**：已写入 `PLAN_APPROVED` 后再次执行。
- **期望响应**：派生已不是 `ready-to-delta`，不再消费 plan-exit 门；`approved_at` 不被刷新。
- **副作用**：无。

### 追溯

- 需求：AC-PLAN-APPROVED-AT-01～03。
- 功能规格：§2.120.7。
- 规范：`spec/flow-spec.md`（plan-exit 被 auto 消费时写入的内容）、`spec/change-management.md`（`PLAN_APPROVED` 载体与向后兼容）。
- 测试：`core-S24-test-cases.md`「S24 批准方案时间测试（layered-decl-fail-and-flow-timeline）」。
