## ADDED — 流程标记时间字段需求（flow-marker-timestamps）

> 来源：Team 需求池 openlogos #24「PLAN_APPROVED 标记统一带批准时间」及其 2026-12-03 补充评论（决策 C01～C07）。规则权威见功能规格 §2.124，以及修改后的 §2.120.7、§2.120.8。AC-PLAN-APPROVED-AT-01～03 不变，继续成立。RunLogos 侧的写入（渲染面板写原型确认信息、driver 写或补写 `requested_at` 与 `approved_at`）由 RunLogos 提案 plan-approved-record-approved-at 负责，不在本需求内。

### 场景定义

- **触发条件**：
  - Team 按远端提交中的流程标记还原提案时间线，要给出「写提案、批准方案、写规格、合并规格」四段时间：批准方案开始取 `PLAN_APPROVED.requested_at`，写规格开始取 `PLAN_APPROVED.approved_at`，合并规格开始取 `SPEC_MERGED.started_at`。
  - `writePlanApprovedMarker` 带原型确认信息的写入只写 `{ui_prototype_rendered, pages, hashes}`、整文件覆盖，不带 `approved_at`，已有时间会被冲掉；规格没有把时间定为所有写入方都须遵守的内容约定。
  - `openlogos merge` 写的 `SPEC_MERGED` 只有 `completed_at`，没有合并开始时刻。
- **用户价值**：以后的提案在 Team 时间线上能显示各阶段的开始时间，不再显示「—」。
- **主路径**：`next --auto` 首次批准写 `approved_at`（既有行为）→ RunLogos driver 补写 `requested_at` 并保留 `approved_at` → `openlogos merge` 首次合并在 `SPEC_MERGED` 写 `started_at` 与 `completed_at` → Team 从远端提交读取。
- **非目标**：不回填存量提案的空 `PLAN_APPROVED` 与缺 `started_at` 的 `SPEC_MERGED`；openlogos 不写 `requested_at`；openlogos 不对已存在的 `PLAN_APPROVED` 补写时间；读取方与派生不变。

### 验收条件

#### AC-PLAN-APPROVED-AT-04：带原型确认信息的写入带批准时间并保留已有时间
- **GIVEN** 调用 `writePlanApprovedMarker(dir, provenance)`，`provenance` 为 `{ui_prototype_rendered, pages, hashes}`
- **WHEN** `dir` 中 `PLAN_APPROVED` 分别为：不存在；空文件；JSON 对象且带合法 `approved_at` 与不晚于它的 `requested_at`；JSON 对象且带合法 `approved_at` 与晚于它的 `requested_at`；JSON 对象但 `approved_at` 不合法；非 JSON 内容；文件存在但读取失败
- **THEN** 写入后的 JSON 含 `provenance` 的三个字段与 `approved_at`；已有合法 `approved_at` 时沿用原值，否则为写入时刻（UTC ISO 8601）；已有合法且不晚于最终 `approved_at` 的 `requested_at` 原样保留，其余情形不写 `requested_at`；不写 `schema` 字段
- **AND** 文件存在但读取失败时不写入：报告失败，原文件字节不变
- **AND** `readPlanApproved` / `classifyProvenance` 对写入结果的判定与不带时间字段时相同

#### AC-PLAN-APPROVED-AT-05：`PLAN_APPROVED` 的内容约定写入规格
- **GIVEN** 方法论规范 `spec/flow-spec.md`、`spec/change-management.md` 与功能规格 §2.124
- **WHEN** 读取 `PLAN_APPROVED` 的内容约定
- **THEN** 约定写明：任何写入方写入时都必须带 `approved_at`（批准时刻，UTC ISO 8601）；可选 `requested_at` 为进入等待批准方案的时刻，拿不到确切时刻时省略；改写或升级已有标记时保留其中合法的 `approved_at` 及与之配对、不晚于它的 `requested_at`；读取方继续接受空文件与不带时间的 body，存在性仍是 plan-exit 已过的状态源
- **AND** 约定写明 openlogos 的 `next --auto` 只在首次批准（标记不存在）时写入，已有标记字节不变（AC-PLAN-APPROVED-AT-02），已有标记缺时间的补写由该标记的写入方在其批准事件中完成

#### AC-SPEC-MERGED-START-01：首次合并写入开始时间
- **GIVEN** 默认环境（未设置任何内部测试开关）中的活跃提案，分两种：有可合并 delta；没有 delta 的纯代码提案
- **WHEN** 执行 `openlogos merge <slug>`，记录执行前时刻 t0
- **THEN** 两种提案都生成 `type: "merge_complete"` 的 `SPEC_MERGED`，含 `started_at`（UTC ISO 8601）；t0 ≤ `started_at` ≤ `completed_at`；`test_change_set` 与 `merge_baseline` 照常存在
- **AND** `started_at` 取自命令入口的时钟采样，`completed_at` 取自记录准备阶段的另一次采样：时钟在两处返回不同时刻时，两个字段分别等于这两个时刻；两次采样相等时合法
- **AND** 第二次采样早于第一次（系统校时回拨）时，命令以 `MERGE_CLOCK_REGRESSED` 非零退出，不写规格与 `SPEC_MERGED`；随后重跑正常合并

#### AC-SPEC-MERGED-START-02：已合并后的再次调用不改写开始时间
- **GIVEN** AC-SPEC-MERGED-START-01 已合并的提案
- **WHEN** ① delta 不变再次执行 `openlogos merge <slug>`；② 修改 delta 后执行增量修正；③ 执行 `openlogos merge <slug> --restore-drift`
- **THEN** ① 结果为 `already-merged`，`SPEC_MERGED` 字节不变；②③ 写回后的 `SPEC_MERGED` 中 `started_at` 与 `completed_at` 都等于首次合并时的值；首次合并时没有 `started_at` 的旧记录在修正后仍没有该字段

#### AC-SPEC-MERGED-START-03：开始时间随事务提交归属
- **GIVEN** 活跃提案的首次合并
- **WHEN** ① 合并被准入检查拒绝，或落盘失败且确认已整批回滚；随后重跑成功；② 记录已随规格提交落盘，但提交后的清理失败、命令以非零退出；随后以相同 delta 重跑
- **THEN** ① 失败的那次不留下 `SPEC_MERGED`，重跑成功后的 `started_at` 为重跑那次命令的开始时刻；② 已落盘记录中的 `started_at` 是那次命令的开始时刻，重跑结果为 `already-merged`，不改写该时间

#### AC-FLOW-MARKER-TIME-01：进入本机全局安装态
- **GIVEN** 本提案部署到 test 环境（本机全局 CLI）
- **WHEN** 在一次性项目中用全局 CLI 执行
- **THEN** 安装态版本为 0.16.44；AC-PLAN-APPROVED-AT-01 与 AC-SPEC-MERGED-START-01 的行为在安装态成立

### 兼容性

- `SPEC_MERGED.started_at` 是可选字段；本版之前写入的记录没有它，读取方必须容忍缺失。
- 旧回归测试模式（`NODE_ENV=test` 且 `OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY=1`）写的 `type: "no_delta_spec_complete"` 标记不在本需求约定内，安装版永不走该路径。
