## ADDED — 十五、S24 批准方案时间测试（layered-decl-fail-and-flow-timeline）

> 覆盖 `core-S09-change-lifecycle.md`「S09 放行『批准方案』门时写入批准时间（layered-decl-fail-and-flow-timeline）」（Step 1～7、EX-9.72～EX-9.74）、功能规格 §2.120.7、`spec/flow-spec.md`「plan 门放行写入的 `PLAN_APPROVED` 内容」、`spec/change-management.md`「`PLAN_APPROVED` 的批准时间」；需求 AC-PLAN-APPROVED-AT-01～03。以下用例含 OpenLogos reporter，用例名必须带 ID。
>
> **夹具 PA**：一次性 launched 项目（单模块 `core`），经 `openlogos change pa-demo` 建立提案，`proposal.md` 与 `tasks.md` 已脱模板，`tasks.md` 含 `## [delta]` 且未勾选，没有 delta 文件、没有 `PLAN_APPROVED`（`proposal_step` 为 `ready-to-delta`）。执行本仓构建后的 `cli/dist/index.js`。

### 15.1 单元测试用例补充

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|---|---|---|---|---|---|
| UT-S24-37 | 放行 plan-exit 写入带批准时间的 `PLAN_APPROVED` | Step 1～6、AC-PLAN-APPROVED-AT-01 | 夹具 PA；记录执行前时刻 t0 | `openlogos next --auto --format json`，记录执行后时刻 t1，读取 `PLAN_APPROVED` | 文件内容为一行 JSON 加换行，解析后恰有两个键：`schema=="openlogos/plan-approved@1"`、`approved_at` 为 ISO 8601 字符串且 t0 ≤ `approved_at` ≤ t1；响应 `gate_auto_passed==true`，派生为 `delta-writing`，`next_node.id=="write-delta"` |
| UT-S24-38 | 已存在的空 `PLAN_APPROVED` 不改写 | EX-9.72、AC-PLAN-APPROVED-AT-02 | 夹具 PA 先由 UT-S24-37 的操作放行，再把 `PLAN_APPROVED` 改为 0 字节；记录其修改时间 | 再执行 `openlogos next --auto --format json` | `PLAN_APPROVED` 仍为 0 字节、修改时间不变；派生为 `delta-writing` |
| UT-S24-39 | 已存在的 UI provenance body 不改写 | EX-9.72、AC-PLAN-APPROVED-AT-02 | 直接调用 `writePlanApprovedMarker(dir)`（不带 provenance）；`dir` 中预置 `PLAN_APPROVED` 为 `{"ui_prototype_rendered":true,"pages":["core-01-home.html"],"hashes":{"core-01-home.html":"<64 位十六进制>"}}` | 调用后读取文件 | 文件字节与预置时完全相同 |
| UT-S24-40 | 读取方对新 body 的判定 | Step 7、AC-PLAN-APPROVED-AT-03 | `dir` 中 `PLAN_APPROVED` 为 UT-S24-37 写入的内容 | 调用 `readPlanApproved(dir)` 与 `classifyProvenance(...)`；另对夹具 PA 放行后执行 `openlogos status --format json` | `present==true`、`empty==false`、没有 `ui_prototype_rendered`、`malformed` 不为 true；`classifyProvenance` 为 `"legacy"`，与空文件时相同；`status` 的 `plan_state.plan_approved==true`、`plan_gate_pending==false` |
| UT-S24-41 | 重复放行不刷新批准时间 | EX-9.74 | 夹具 PA 经 UT-S24-37 放行后记录 `PLAN_APPROVED` 字节 | 再执行一次 `openlogos next --auto --format json` | `PLAN_APPROVED` 字节不变；`GATE_AUTO_PASSED` 中 `gate_id=="plan-exit"` 的行仍只有一条 |

### 15.2 场景测试用例补充

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|---|---|---|---|---|---|
| ST-S24-16 | 全自动放行后照常写 delta 并合并，批准时间保留到归档 | Step 1～7 | 夹具 PA；`tasks.md` 的 `[delta]` 规划一份需求文档 delta | ① `openlogos next --auto --format json`；② 产出该 delta 并勾选；③ `openlogos merge pa-demo`；④ 读取 `PLAN_APPROVED` | ① 派生为 `delta-writing`；③ 退出码 0，生成 `SPEC_MERGED`；④ `PLAN_APPROVED` 与 ① 之后的字节相同，`approved_at` 早于 `SPEC_MERGED.completed_at` |

### 15.3 覆盖度校验补充

- [ ] 放行写入带批准时间的 JSON、派生不变：UT-S24-37、ST-S24-16
- [ ] 已存在不改写（空文件、UI provenance）：UT-S24-38、UT-S24-39
- [ ] 读取方判定不变（legacy、plan_approved）：UT-S24-40
- [ ] 重复放行不刷新：UT-S24-41
- [ ] 不经 `next --auto` 推进时不写 `PLAN_APPROVED`（EX-9.73）：沿用 UT-S24-08、UT-S24-17 的既有断言
