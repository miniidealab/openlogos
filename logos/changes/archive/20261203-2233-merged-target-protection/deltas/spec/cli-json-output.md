## MODIFIED — openlogos merge 直接合并输出合同 > 成功输出

stdout 输出标准 envelope，`data` 至少含：

| 字段 | 类型 | 说明 |
|---|---|---|
| `slug` | string | 提案 slug |
| `result` | `"merged"` \| `"amended"` \| `"already-merged"` \| `"drift-restored"` | 首次合并 / 增量修正 / 幂等（当前 delta 摘要等于已合并摘要且无需写回）/ `--restore-drift` 写回了不可采用的漂移（merged-target-protection，功能规格 §2.123.3）；闭合枚举，消费方遇未知值按保守分支处理 |
| `delta_digest` | string | 本次所用 delta 的摘要（`sha256:<hex>`，算法见功能规格 §2.69.4.1）；`already-merged` 时即已合并摘要 |
| `target_count` | number | 本次实际写入的 canonical target 数；`already-merged` 为 0 |
| `targets` | string[] | 本次实际写入的 canonical target 路径（升序）；`already-merged` 为 `[]` |
| `spec_merged_path` | string | `SPEC_MERGED` 相对路径 |
| `test_change_set` | object | 结构化，与 `SPEC_MERGED` 中同源；`amended` 时为整体重算后的结果 |
| `invalidated_markers` | string[] | 本次清除的验收 / 交付标记文件名（升序，取自 `VERIFY_PASS` / `VERIFY_FAIL` / `DEPLOY_DONE` / `SMOKE_PASS` / `SMOKE_FAIL`）；`merged` 与 `already-merged` 恒为 `[]` |
| `amend` | object \| null | 仅 `amended` 时非 null：`{ "targets_recomposed": string[], "targets_added": string[], "targets_restored": string[] }`，三类互不相交、并集等于 `targets` |
| `drift` | object \| null | merged-target-protection（§2.123）：`amended` 与 `drift-restored` 时非 null：`{ "adopted": string[], "restored": string[], "patches": string[] }`（升序）——本次自动采用的漂移目标（不写入，不计入 `targets`）、按 delta 写回的漂移目标与生成的补丁路径；其余结果为 null |

宿主据 `result` 区分「首次合并完成 / 修正已应用 / 已是最新无需修正 / 漂移已按 delta 写回」，**不得**自行比较 delta 与主文档字节。

## MODIFIED — openlogos merge 直接合并输出合同 > 稳定错误码

| 错误码 | 触发 |
|---|---|
| `MERGE_NO_ACTIVE_CHANGE` | 无活跃提案或提案目录缺失（含已归档提案） |
| `MERGE_DELTA_INVALID` | delta 段标记缺失、章节锚解析到 0 或多处、物质结果复验不通过 |
| `MERGE_TARGET_MISMATCH` | P==T==D 不成立（proposal / tasks / deltas 目标集不等） |
| `MERGE_ALREADY_COMPLETE` | 内部防御码：首次合并路径在 `SPEC_MERGED` 已在场时被调用。命令层对已合并提案改走幂等或增量修正，正常流程不再对外产生 |
| `MERGE_AMEND_BASELINE_MISSING` | 已合并、delta 已修改，但 `SPEC_MERGED` 无 `merge_baseline`（旧标记或 legacy `MERGED`）；不从 git 历史回推 |
| `MERGE_AMEND_BASELINE_UNREADABLE` | 需读回的合并前字节 `git_blob` 为 null、对象不可读或 sha256 不匹配；merged-target-protection（功能规格 §2.123.5）起另含：delta 摘要未变、带 `--restore-drift` 而合并后内容的四种来源都不可用 |
| `MERGE_AMEND_DRIFT` | delta 摘要已变、存在不可采用的漂移（功能规格 §2.123.2）且未带 `--restore-drift`（摘要未变时不带选项按摘要短路返回 `already-merged`）；message 点名不可采用的漂移文件并提示 `--restore-drift`。可采用的漂移不触发本码 |
| `MERGE_AMEND_DRIFT_CHANGED` | merged-target-protection（§2.123.6）：写回时目标不等于制作补丁时的预期前态，或自动采用的目标在提交前复核不符。`data.stage`：`"before-write"`——没有写入任何规格目标；`"partial-commit"`——已写入部分目标，`SPEC_MERGED` 不写入。`data` 恒含 `changed_targets`、`markers_touched`（boolean，本次是否实际删除过验收 / 交付标记，即删除计数大于零）与 `invalidated_markers`（string[]，本次实际清除、结束时仍缺失的标记；只描述标记，调用前没有在场标记时恒为 `[]`）；`partial-commit` 时另含 `rolled_back`、`unchanged_external`、`unconfirmed` 与 `rescued`（`{ target, path }[]`：无法确认回滚的目标在写入前的字节——调用前的直接改动——另存的项目根相对路径），目标是否回滚只以前三项为准，不得以 `invalidated_markers` 为空推断已回滚（评审 delta-r2 F1、delta-r4 F1） |
| `MERGE_AMEND_CREATE_WITHDRAW` | 首次以 CREATE 新建的目标在当前 delta 中已不再涉及 |
| `MERGE_AMEND_PROTOTYPE_UNSUPPORTED` | 原型资产相对上次合并有变化 |
| `MERGE_APPLY_FAILED` | 落盘失败。是否已整批回滚以原语结构化返回 `rolled_back` 为准（功能规格 §2.84.3 档 B / 档 C）；增量修正时**仅** `rolled_back === true` 才恢复被清除的验收 / 交付标记，否则标记保持缺失 |

**零副作用（强制）**：除 `MERGE_APPLY_FAILED` 与「`data.stage` 为 `"partial-commit"` 或 `data.markers_touched` 为 `true`」的 `MERGE_AMEND_DRIFT_CHANGED` 外，任一错误码触发时 `logos/resources/`、`SPEC_MERGED` 与提案目录内全部标记均未被触碰；其余 `MERGE_AMEND_*` 全部在写入与清除标记之前判定；`stage: "before-write"` 且 `markers_touched: false` 的 `MERGE_AMEND_DRIFT_CHANGED` 同样零副作用（清除标记前的预检拒绝恒属此类）。`partial-commit` 或 `markers_touched: true` 时按 `data.rolled_back` / `unchanged_external` / `unconfirmed` 与 `data.invalidated_markers` 如实报告各目标与标记的实际状态，消费方不得以错误码本身推断零副作用（merged-target-protection，功能规格 §2.123.6）。`MERGE_APPLY_FAILED` 时状态声明按功能规格 §2.84.3 三档如实报告，不得以错误码本身推断已回滚；增量修正下档 B 恢复标记失败须点名未恢复的标记，档 C 不恢复标记并如实报告规格可能已是修正后字节。错误 message 附 `git checkout logos/resources/` 作为兜底回滚提示；`MERGE_AMEND_*` 另附手工处理指引（另立新提案或人工处理）。

## MODIFIED — SPEC_MERGED 结构（结构化事实源）

```jsonc
{
  "type": "merge_complete",
  "completed_at": "<ISO 时间戳>",              // 首次合并时间，增量修正不改写
  "test_change_set": { /* schema 与内容口径与事务时代逐字段一致；增量修正时整体重算 */ },
  "merge_baseline": {
    "schema": "openlogos/merge-baseline@1",
    "delta_digest": "sha256:<hex>",
    "targets": [
      {
        "path": "<canonical target>",
        "mode": "CREATE" | "MODIFY",            // 首次触及时的模式
        "before": null | { "sha256": "<hex>", "git_blob": "<hex>" | null },
        "after_sha256": "<hex>",
        "after": { "git_blob": "<hex>" | null },  // 可选，merged-target-protection 新增；旧记录缺失
        "case_changes": { "changed": ["<测试 ID>"], "removed": ["<测试 ID>"] }  // 可选，仅测试用例文档
      }
    ]
  },
  "amendments": [
    {
      "amended_at": "<ISO 时间戳>",
      "previous_delta_digest": "sha256:<hex>",
      "delta_digest": "sha256:<hex>",
      "targets_recomposed": [], "targets_added": [], "targets_restored": [],
      "invalidated_markers": [],
      "drift": { "adopted": [], "restored": [], "patches": [] }   // 可选，merged-target-protection 新增
    }
  ]
}
```

`test_change_set` 被 `verify`、`change-lint`、`test-slice-manifest` 三处消费——**流程判断使用结构化数据**，消费方读取行为零改动；`merge_baseline` / `amendments` 为新增字段，旧消费方忽略即可。本版之前写入的 `SPEC_MERGED` 不含这两个字段，读取方必须容忍缺失（视为无基线）。

`case_changes`（layered-two-tier-scope，§2.121.7）：测试用例文档（`logos/resources/test/*-test-cases.md`）目标在合并 / 修正时以基线 before 与本次 after 逐份比较得到的用例新增或修改（`changed`）与删除（`removed`）。change-lint 在 `SPEC_MERGED` 之后、合并前对象不可读时用它判断该文档是否有用例变化（合并后内容的 sha256 须仍等于 `after_sha256`）。可选字段：比较失败时不写；此前写入的记录没有它，change-lint 改从该文档的 delta 恢复归属；形态不对时只忽略该字段，不使基线失效。

## MODIFIED — modules[].active_change.spec_amend 增量修正只读投影 > Schema

```jsonc
{
  "spec_amend": {
    "merged_delta_digest": "sha256:<hex>" | null,
    "current_delta_digest": "sha256:<hex>",
    "pending": true | false | null,
    "blocked_reason": null | "baseline-missing" | "baseline-unreadable" | "drift" | "create-withdraw" | "prototype-changed",
    "amend_count": 0,
    "drift_adoptable": [],
    "drift_blocked": []
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `merged_delta_digest` | string \| null | 是 | `SPEC_MERGED.merge_baseline.delta_digest`；无基线或标记不可解析时为 null |
| `current_delta_digest` | string | 是 | 按功能规格 §2.69.4.1 算法对当前 `deltas/` 计算的摘要（与 merge 同一实现） |
| `pending` | boolean \| null | 是 | 有修正待应用：`current ≠ merged`；`merged_delta_digest` 为 null 时为 null（不可判定） |
| `blocked_reason` | string \| null | 是 | `pending == true` 时按 merge 同一顺序只读检查拒绝边界的首个命中（③ 只看不可采用的漂移），取值与 merge 错误码一一对应（`baseline-unreadable` ↔ `MERGE_AMEND_BASELINE_UNREADABLE` 等）；`pending == false` 时为 null；无基线时为 `"baseline-missing"`。闭合枚举，遇未知值按受阻处理 |
| `amend_count` | number | 是 | `SPEC_MERGED.amendments` 长度；无该字段时为 0 |
| `drift_adoptable` | string[] | 是 | merged-target-protection（功能规格 §2.123.2、§2.123.7）：漂移且可采用的合并目标（升序）；无基线时为 `[]` |
| `drift_blocked` | string[] | 是 | 漂移且不可采用的合并目标（升序）。`blocked_reason` 的 `drift` 只在本数组非空时给出；全部漂移可采用且其余准入条件满足时 `blocked_reason` 为 null |
