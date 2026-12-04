## MODIFIED — 2.69.2 SPEC_MERGED 结构（结构化事实源，零回归）

marker 去掉三个事务字段（`transaction_id` / `seal_sha256` / `receipt_sha256`），保留并扩展：

| 字段 | 说明 |
|---|---|
| `type` | `merge_complete` |
| `completed_at` | ISO 时间戳；首次合并时间，增量修正不改写 |
| `started_at` | ISO 时间戳（flow-marker-timestamps，§2.124.3 新增，可选）；写入本记录的那次 `openlogos merge` 命令的开始时刻，首次合并（有无 delta）写入，增量修正不改写；本版之前的记录没有该字段 |
| `test_change_set` | **结构化事实源**，schema 与内容口径逐字段不变；增量修正时按「合并前 → 修正后」整体重算后替换（§2.69.4） |
| `merge_baseline` | 合并基线（merge-amend-merged-change 新增），增量修正的唯一可信 before 来源，结构见下 |
| `amendments` | 增量修正记录数组，首次合并为 `[]`，每次成功修正追加一条 |

`merge_baseline` 结构：

```jsonc
{
  "schema": "openlogos/merge-baseline@1",
  "delta_digest": "sha256:<hex>",          // 最后一次成功合并/修正所用 delta 的摘要（§2.69.4 算法）
  "targets": [                              // 已应用目标集：最后一次成功合并/修正实际写入的 canonical target，按 path 升序
    {
      "path": "logos/resources/test/core-S09-test-cases.md",
      "mode": "MODIFY",                     // 该目标被本提案**首次**触及时的模式，此后修正不改写
      "before": {                           // mode=CREATE 时为 null（合并前不存在）
        "sha256": "<hex>",                  // 合并前实际字节的 sha256
        "git_blob": "<hex>" | null          // 合并前实际字节经 `git hash-object -w` 写入对象库所得 id；非 git 仓库或写入失败为 null
      },
      "after_sha256": "<hex>",              // 最后一次成功合并/修正后的字节 sha256
      "after": {                            // merged-target-protection（§2.123.1）新增，可选；旧记录缺失
        "git_blob": "<hex>" | null          // 最后一次成功合并/修正写入的字节经 `git hash-object -w` 所得 id；非 git 仓库或写入失败为 null
      }
    }
  ]
}
```

`amendments[]` 每项：`{ amended_at, previous_delta_digest, delta_digest, targets_recomposed[], targets_added[], targets_restored[], invalidated_markers[] }`（路径数组按升序；`invalidated_markers` 为本次实际清除的标记文件名）。merged-target-protection（§2.123）起可选追加 `drift: { adopted[], restored[], patches[] }`：本次自动采用的漂移目标、按 delta 写回的漂移目标与生成的补丁路径（升序）。

**采集口径**：

- `before` 取**合并时实际读到的字节**，而不是任何提交中的版本——合并前工作区有未提交规格修改时，blob 仍是真实 before。`git hash-object -w` 写入的是内容寻址对象，不改工作区、索引与引用；失败（非 git 仓库、对象库不可写）时 `git_blob` 记 `null`，**首次合并照常成功**，只是该提案日后无法增量修正。
- 已应用目标集只含 canonical target，不含 `logos/logos-project.yaml` 等 metadata 与原型资产（原型由 `commitVerifiedPrototypes` 落盘，§2.69.4 边界）。
- no-delta `SPEC_MERGED` 同样写 `merge_baseline`（`targets: []`，`delta_digest` 为空集摘要）。

`test_change_set` 被 `verify`（eligible 与覆盖判定）、`change-lint`、`test-slice-manifest`（切片验证状态）三处消费——**流程判断使用结构化数据**，故它不随事务删除，消费方读取行为零改动；新增字段对既有消费方透明。

## MODIFIED — 2.120.7 批准方案时间（`PLAN_APPROVED.approved_at`）

- `openlogos next --auto` 消费 plan-exit 门（`ready-to-delta`）时，`PLAN_APPROVED` 不存在则写入一行 JSON：

  ```json
  {"schema":"openlogos/plan-approved@1","approved_at":"<ISO 8601>"}
  ```

  `approved_at` 取写入时刻（`new Date().toISOString()`）。
- `PLAN_APPROVED` 已存在（旧版写入的空文件、渲染面板写入的 UI provenance body）时不改写。
- **读取方不变**：`PLAN_APPROVED` 的存在性仍是 plan-exit 已过的状态源；`readPlanApproved` 对该 body 读出 `present: true`、`empty: false`，没有 `ui_prototype_rendered`，`classifyProvenance` 判 `legacy`——与空文件相同，merge 前 UI provenance 走 advisory 分支，不进严格事务门。
- **用途**：Team 按远端提交中的流程标记还原提案阶段时间线，「写规格」阶段的开始时间取 `PLAN_APPROVED.approved_at`。
- 单独使用 OpenLogos CLI 时，只有首次消费 plan-exit（`next --auto`）会创建带时间的标记；其他写入方（RunLogos 渲染面板写入的原型确认记录、driver 补写）按 §2.124.1 的内容约定同样带 `approved_at`，CLI 随后遇到这些已有标记时保留其字节。人工推进且没有其他写入方的提案没有 `PLAN_APPROVED`，与此前相同。
- **内容约定**（flow-marker-timestamps）：`approved_at` 与可选 `requested_at` 是所有写入方都须遵守的 `PLAN_APPROVED` 内容约定，带原型确认信息的写入与改写保留规则见 §2.124.1～§2.124.2；本节 `next --auto` 的写入行为不变。

## MODIFIED — 2.120.8 兼容性与已知限制

- 已开启分层验收的项目（含本仓、RunLogos）：声明不可用或提案起点不可用的提案，0.16.38 及之前扩大范围后可能通过，0.16.39 起判 FAIL。
- 不是 git 仓库、或 guard 缺 `baseRef` 的提案在分层开启时无法通过提案级验收，只能关闭分层验收或声明 `shared_change: true`；openlogos 没有重写 `baseRef` 的命令。
- 验收历史中旧记录的 `expansion.reasons`（含按模块的原因代码）与 `warnings` 中的 `layered_declaration_not_expanded` 原样有效，读取方不受影响。
- 渲染面板（RunLogos）写入的 UI provenance body 由写入方按 §2.124.1 的内容约定带 `approved_at`（RunLogos 提案 plan-approved-record-approved-at）；openlogos 自身带原型确认信息的写入分支自 0.16.44 起同样带时间（§2.124.2）。

## ADDED — 2.124 流程标记的时间字段（flow-marker-timestamps）

> 来源：Team 需求池 openlogos #24 及其 2026-12-03 补充评论（决策 C01～C07）。需求 AC-PLAN-APPROVED-AT-04～05、AC-SPEC-MERGED-START-01～03、AC-FLOW-MARKER-TIME-01。本节修订 §2.120.7（`PLAN_APPROVED` 内容约定）并补充 §2.69.2（`SPEC_MERGED.started_at`）。

Team 按远端提交中的流程标记还原提案时间线：批准方案开始取 `PLAN_APPROVED.requested_at`，写规格开始取 `PLAN_APPROVED.approved_at`，合并规格开始取 `SPEC_MERGED.started_at`。本节把这些时间定为两个标记的内容约定。不回填存量标记（C01）。

### 2.124.1 `PLAN_APPROVED` 的内容约定

适用于所有写入方（openlogos、RunLogos 渲染面板与 driver、第三方宿主）：

| 字段 | 约定 |
|---|---|
| `approved_at` | **必带**。批准时刻，UTC ISO 8601（可被 `parseStrictTimestampMs` 解析，带时区） |
| `requested_at` | 可选。进入等待批准方案的时刻，同一格式；写入方拿不到确切时刻时省略 |
| 其他字段 | 不变：`schema`（openlogos 自动批准写 `openlogos/plan-approved@1`）、UI provenance 的 `ui_prototype_rendered` / `pages` / `hashes` |

- **改写或升级已有标记**：保留其中合法的 `approved_at`，以及合法且不晚于最终 `approved_at` 的 `requested_at`；不满足时 `requested_at` 不写。改写前按已有标记的读取结果分三种：
  - **文件不存在**：无旧时间，照常写入。
  - **已读出但内容无效**（空文件、非 JSON、不是 JSON 对象）：无旧时间，照常写入。
  - **文件存在但读取失败**（如 `EACCES`、`EISDIR` 等 I/O 错误）：**不写入**，保留原文件字节，向调用方报告失败（原文件可能含合法时间，按无旧时间覆盖会丢失真实批准记录）。
- **已有标记缺时间**：由该标记的写入方在其批准事件中补写；不得在非批准时刻对已有标记补当前时间（否则恢复时刻会被记成批准时刻）。
- **读取方不变**：存在性仍是 plan-exit 已过的状态源；空文件与不带时间的 body 仍合法；`readPlanApproved` / `classifyProvenance` 只看 UI 字段，时间字段不影响 `full` / `partial` / `legacy` 判定。

### 2.124.2 openlogos 的两条写入路径

- **`next --auto` 消费 plan-exit**（唯一生产调用，`next.ts` `writePlanApproved` → `writePlanApprovedMarker(dir)`）：行为不变（§2.120.7）。标记不存在时写 `{"schema":"openlogos/plan-approved@1","approved_at":"<ISO 8601>"}`；已存在时文件字节不变。`PLAN_APPROVED` 一旦存在，派生即离开 `ready-to-delta`，openlogos 不会对已有标记再执行批准。openlogos 不写 `requested_at`（C02），由 RunLogos driver 在放行成功后按 §2.124.1 补写。
- **带原型确认信息的写入**（`writePlanApprovedMarker(dir, provenance)`，openlogos 内无生产调用，按函数契约）：写入 `{ui_prototype_rendered, pages, hashes, approved_at[, requested_at]}`——`approved_at` 沿用已有标记中的合法值，否则取写入时刻；`requested_at` 按 §2.124.1 的保留规则；不写 `schema`。已有标记读取失败时抛出错误、写入次数为零（§2.124.1 第三种）。
- **与 RunLogos 写入方的跨仓边界**：RunLogos `plan-provenance.js` 写原型确认记录时，已有标记读取失败返回 `read-failed`、不写入（两侧相同）；已有标记已是有效的原型确认记录时返回 `existing-body`、跳过写入并保留原字节（此时旧 `approved_at` / `requested_at` 无论是否合法都原样保留，本仓带原型确认信息的写入则会按 §2.124.1 改写）。只有 driver 实际覆盖、进入 `mergeExistingTimes` 时，才与本仓的保留规则比较：已有合法 `approved_at` 时两侧相同（沿用该 `approved_at`，保留合法且不晚于它的 `requested_at`）；已有 `approved_at` 不合法时，RunLogos 直接采用本次 body、旧 `requested_at` 不保留，本仓仍保留合法且不晚于新 `approved_at` 的旧 `requested_at`。经 RunLogos 覆盖的这类标记可能没有等待批准的起点，Team 时间线的「批准方案」开始显示为未知；本提案按本仓行为验收，不改 RunLogos。

### 2.124.3 `SPEC_MERGED.started_at`

- **写入时机**：安装版首次合并——有可合并 delta 与没有 delta 的纯代码提案——都经 `runDirectMerge` → `mergeDirect` 写 `type: "merge_complete"` 记录（§2.69.2）。`started_at` 加在这份记录上，与 `completed_at`、`test_change_set`、`merge_baseline` 同在一份记录、随规格同一事务落盘。
- **取值**：写入该记录的那次 `openlogos merge` 命令开始执行的时刻（命令入口、任何检查之前取一次时钟，传入 `mergeDirect`）。`completed_at` 仍在准备记录时另取一次时钟。两者是两次独立采样，不得把准备记录时的同一个时刻同时赋给两个字段；`started_at` ≤ `completed_at`，正常的快速合并两值可以相同。时钟只在测试中可注入，用于确定性地验证两次采样分别来自命令入口与记录准备阶段。准备记录时若 `completed_at` 早于 `started_at`（系统校时回拨），在准备阶段以 `MERGE_CLOCK_REGRESSED` 拒绝：零写入（不写规格、不写 `SPEC_MERGED`），可直接重跑（code-r1 F1）。
- **时间归属按事务提交结果**：
  - 准入拒绝、落盘失败且确认整批回滚：不留下 `SPEC_MERGED`；下一次成功落盘的命令取其自身开始时刻。
  - 记录已随规格提交落盘、但提交后清理失败而非零退出（§2.84.3 档 C）：已落盘记录中的 `started_at` 归属那次命令；之后以相同 delta 重跑为 `already-merged`，不改写。
- **已合并后的调用**：`already-merged` 不写；增量修正与 `--restore-drift` 以旧记录展开后覆盖少数字段，`started_at` 与 `completed_at` 一样沿用首次合并的值，旧记录没有时不补。
- **旧回归测试模式**（`NODE_ENV=test` 且 `OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY=1`）写的 `type: "no_delta_spec_complete"` 不在本约定内，不改；安装版永不走该路径。
- **读取方**：`started_at` 可选，本版之前的记录没有它；`verify`、`change-lint`、`test-slice-manifest`、`status` 不读取它。

### 2.124.4 UT-S09-541 基准修正（独立追溯，C07）

上一版本（0.16.43）在生成指令「行为约束」新增「合并之后改规格」一条，UT-S09-541 与 0.16.36 基准比较时未把它列为允许差异。修正：比较前除去简易档一段外，再去掉「合并之后改规格」一条（中英文同一定位方式），不改 `test/golden/` 下的 0.16.36 基准。该项不挂在 #24 的验收条件下，切片规划时单列首片。

### 2.124.5 实现映射与追溯

| 规则 | 位置 |
|---|---|
| 2.124.1～2.124.2 | `cli/src/lib/ui-provenance.ts` `writePlanApprovedMarker`（带 provenance 的分支；时间校验复用 `parseStrictTimestampMs`） |
| 2.124.3 | `cli/src/commands/merge.ts`（命令入口取开始时刻、传入直接合并）；`cli/src/lib/merge-direct.ts`（`merge_complete` 记录加 `started_at`） |
| 2.124.4 | `cli/test/s09-layered-tier-switch.test.ts` |
| JSON | `spec/cli-json-output.md`「SPEC_MERGED 结构（结构化事实源）」 |

- 需求：AC-PLAN-APPROVED-AT-04～05、AC-SPEC-MERGED-START-01～03、AC-FLOW-MARKER-TIME-01。
- 场景：`core-S09-change-lifecycle.md`「S09 放行『批准方案』门时写入批准时间」（修改）与「S09 合并写入开始时间（flow-marker-timestamps）」。
- 规范：`spec/flow-spec.md`、`spec/change-management.md`、`spec/cli-json-output.md`。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.44 本机测试环境发布（flow-marker-timestamps）」。
