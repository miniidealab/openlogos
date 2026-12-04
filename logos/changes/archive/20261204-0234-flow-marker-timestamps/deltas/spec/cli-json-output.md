## MODIFIED — SPEC_MERGED 结构（结构化事实源）

```jsonc
{
  "type": "merge_complete",
  "started_at": "<ISO 时间戳>",                // 可选，flow-marker-timestamps 新增：写入本记录的那次 merge 命令的开始时刻；增量修正不改写，旧记录缺失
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

`started_at`（flow-marker-timestamps，功能规格 §2.124.3）：安装版首次合并（有无 delta 都写 `type: "merge_complete"`）在命令入口、任何检查之前取开始时刻，与 `completed_at` 同在一份记录、随规格同一事务落盘，`started_at` ≤ `completed_at`。两者是两次独立的时钟采样（`completed_at` 在准备记录时另取），不得以同一次采样同时赋值；快速合并时两值可以相同。准备记录时若 `completed_at` 早于 `started_at`（系统校时回拨），`merge` 以错误码 `MERGE_CLOCK_REGRESSED` 拒绝：准备阶段判定、零副作用（`logos/resources/` 与 `SPEC_MERGED` 未被触碰），可直接重跑。记录由哪次命令的事务提交落盘，时间就归属那次命令；之后 `already-merged` 不写，增量修正与 `--restore-drift` 沿用旧值，旧记录没有时不补。供 Team 还原「合并规格」阶段的开始时间；`verify`、`change-lint`、`test-slice-manifest`、`status` 不读取它，读取方必须容忍缺失。
