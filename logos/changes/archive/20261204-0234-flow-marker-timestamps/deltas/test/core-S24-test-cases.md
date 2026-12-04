## ADDED — 十六、S24 带原型确认信息的批准记录时间测试（flow-marker-timestamps）

> 覆盖功能规格 §2.124.1～§2.124.2、`spec/flow-spec.md`「plan 门放行写入的 `PLAN_APPROVED` 内容」中的写入方内容约定；需求 AC-PLAN-APPROVED-AT-04。用例 UT-S24-42～47。`next --auto` 放行路径的既有用例 UT-S24-37～41 与 ST-S24-16 不改，继续成立（AC-PLAN-APPROVED-AT-01～03）。以下用例含 OpenLogos reporter，用例名必须带 ID。
>
> **夹具 PV**：一次性目录 `dir`；`provenance` 为 `{"ui_prototype_rendered":true,"pages":["core-01-home.html"],"hashes":{"core-01-home.html":"<64 位十六进制>"}}`。直接调用 `writePlanApprovedMarker(dir, provenance)`，调用前后各记录时刻 t0、t1。下文「合法时间」指可被 `parseStrictTimestampMs` 解析的带时区 ISO 8601 字符串。

### 16.1 单元测试用例补充

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|---|---|---|---|---|---|
| UT-S24-42 | 无已有标记时写入批准时间 | §2.124.2、AC-PLAN-APPROVED-AT-04 | 夹具 PV；`PLAN_APPROVED` 分三臂：① 不存在；② 0 字节；③ 内容为 `not json` | 调用后解析 `PLAN_APPROVED` | 三臂都为 JSON 对象，恰含 `ui_prototype_rendered`、`pages`、`hashes`、`approved_at` 四个键，前三者等于 `provenance`；`approved_at` 为合法时间且 t0 ≤ `approved_at` ≤ t1；没有 `requested_at`、没有 `schema` |
| UT-S24-43 | 沿用已有的批准时间与配对的等待时间 | §2.124.1、AC-PLAN-APPROVED-AT-04 | 夹具 PV；`PLAN_APPROVED` 为 `{"schema":"openlogos/plan-approved@1","requested_at":"2026-12-01T00:00:00.000Z","approved_at":"2026-12-01T01:00:00.000Z"}` | 调用后解析 | `approved_at=="2026-12-01T01:00:00.000Z"`、`requested_at=="2026-12-01T00:00:00.000Z"`；UI 三字段等于 `provenance`；没有 `schema` |
| UT-S24-44 | 等待时间晚于批准时间时不保留 | §2.124.1、AC-PLAN-APPROVED-AT-04 | 夹具 PV；`PLAN_APPROVED` 为 `{"requested_at":"2026-12-02T00:00:00.000Z","approved_at":"2026-12-01T00:00:00.000Z"}` | 调用后解析 | `approved_at=="2026-12-01T00:00:00.000Z"`；没有 `requested_at` |
| UT-S24-45 | 已有批准时间不合法时取写入时刻 | §2.124.1～§2.124.2、AC-PLAN-APPROVED-AT-04 | 夹具 PV；`PLAN_APPROVED` 分三臂：① `{"approved_at":"not-a-date","requested_at":"2026-12-01T00:00:00.000Z"}`；② `{"approved_at":"2026-12-01T00:00:00"}`（无时区）；③ `{"requested_at":"not-a-date"}` | 调用后解析 | 三臂的 `approved_at` 都为合法时间且 t0 ≤ `approved_at` ≤ t1；① `requested_at=="2026-12-01T00:00:00.000Z"`（合法且不晚于新的 `approved_at`）；②③ 没有 `requested_at` |
| UT-S24-46 | 时间字段不改变读取方判定 | §2.124.1、AC-PLAN-APPROVED-AT-04 | `dir` 中 `PLAN_APPROVED` 分别为 UT-S24-42 臂 ① 与 UT-S24-43 的写入结果；另把 UT-S24-42 臂 ① 的结果去掉 `hashes` | 调用 `readPlanApproved(dir)` 与 `classifyProvenance(...)` | 前两者 `present==true`、`empty==false`、`ui_prototype_rendered==true`、`malformed` 不为 true，`classifyProvenance` 为 `"full"`；去掉 `hashes` 的为 `"partial"`——与不带时间字段的同一 body 判定相同 |
| UT-S24-47 | 已有标记读取失败时不写入 | §2.124.1 第三种、AC-PLAN-APPROVED-AT-04 | 夹具 PV；`PLAN_APPROVED` 存在，内容为 UT-S24-43 的 JSON；以测试注入的文件读写函数调用 `writePlanApprovedMarker(dir, provenance)`：读取抛出 `EACCES`，写入函数计数且本可成功 | 调用，捕获结果 | 调用以错误结束（错误信息含读取失败原因）；写入函数调用次数为 0；`PLAN_APPROVED` 字节与调用前完全相同 |

### 16.2 覆盖度校验补充

- [ ] 无已有标记（不存在、空文件、非 JSON）时写入批准时间、不写 `requested_at` 与 `schema`：UT-S24-42
- [ ] 改写时保留合法的 `approved_at` 及配对、不晚于它的 `requested_at`：UT-S24-43、UT-S24-44
- [ ] 已有批准时间不合法时取写入时刻：UT-S24-45（第一臂保留合法旧 `requested_at` 是本仓行为；RunLogos driver 仅在实际覆盖、进入 `mergeExistingTimes` 时不保留，已有有效原型确认记录时它跳过写入、保留原字节；跨仓差异见功能规格 §2.124.2）
- [ ] 已有标记读取失败时不写入、保留原字节：UT-S24-47
- [ ] 读取方判定不受时间字段影响：UT-S24-46
- [ ] `next --auto` 放行路径（首次写时间、已存在字节不变、重复不刷新）：沿用 UT-S24-37～41、ST-S24-16
