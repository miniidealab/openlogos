## ADDED — 合并目标只经增量合并改动（merged-target-protection）

> 来源变更：merged-target-protection（openlogos #26）。功能规格 §2.123；`spec/pretooluse-guard.md`「合并目标判定」。

1. 提案合并之后、归档之前，`SPEC_MERGED.merge_baseline.targets[].path` 列出的合并目标（包括根目录 `spec/`、`skills/` 等，不只 `logos/resources/`）只能改本提案 `deltas/` 下对应的 delta，由增量合并（`openlogos merge <slug>`）落盘。不得直接修改这些主文档，也不得「delta 与主文档各改一遍」。
2. 自测需要新内容时，以 delta 的修改为准，等增量合并落盘后再测；不要为测试临时改主文档。
3. 已经发生漂移时：
   - 直接改动与新 delta 的合并结果逐字相同：普通 `openlogos merge <slug>` 自动采用；
   - 含 delta 之外的改动：`openlogos merge <slug> --restore-drift` 先把改动存为提案目录 `reviews/drift/` 下的补丁，再按 delta 写回；补丁的去留交给评审处置。
4. 半自动模式下 `merge` 仍是人类确认点；`--restore-drift` 属于同一授权，不另设确认点。
