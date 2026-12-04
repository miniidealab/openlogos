## ADDED — 合并之后改规格只改 delta（merged-target-protection）

提案合并之后（提案目录有 `SPEC_MERGED`）、归档之前，`SPEC_MERGED` 的 `merge_baseline.targets[].path` 列出的合并目标——包括根目录 `spec/`、`skills/` 等，不只 `logos/resources/`——只能改本提案 `deltas/` 下对应的 delta，由增量合并（`openlogos merge <slug>`）落盘。

- 不得直接修改这些主文档，也不得「delta 与主文档各改一遍」。guard 会拒绝这类写入；经 Bash 写入时事后检查会报告。
- 自测需要新内容时，以 delta 为准，等增量合并落盘后再测；不要为测试临时改主文档。
- 已经直接改过时：与新 delta 合并结果逐字相同的改动由普通 merge 自动采用；其余用 `openlogos merge <slug> --restore-drift` 先把改动存为 `reviews/drift/` 下的补丁，再按 delta 写回，补丁的去留交给评审。
