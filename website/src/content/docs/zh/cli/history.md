---
title: "验收历史查询"
description: "按运行 ID 查询验收与冒烟记录。"
---

进入执行的 verify 或 smoke 运行可生成结构化历史。用 `openlogos history list --kind smoke --slug <slug> --result fail --format json` 按条件倒序查看，用 `openlogos history show <run_id> --format json` 查询单次结果及证据路径。`--module` 按模块筛选，`--level proposal|release` 与 `--commit <sha>` 筛选 verify 运行，`--limit` 默认 20。

中央索引位于 `logos/resources/verify/history/`；有活跃提案时，完整记录随提案归档。克隆只有索引时仍可查结构化结论，缺失证据会标为不可用。

提案历史默认含报告和自由文本。运行前设 `verify.history.raw_in_proposal: false`，可将新历史中的原文留在本机运行目录。现有共用报告与结果路径照常独立写入。

## 发布级运行记录

每条 verify 记录都带 `level`（`proposal` 或 `release`）与 `platform`（如 `darwin-arm64`）。用 `openlogos history list --level release --commit <sha>` 查看某个提交的发布级运行（`openlogos verify --release`），`--commit` 按提交号前缀匹配。发布级记录不属于任何提案，`commit.head` 为执行前固定的提交，`commit.dirty` 为 false。判断某个提交能否发布请用 `openlogos verify --release --check --commit <sha>`，不要自行查找是否存在某条 PASS 记录；多个目标平台须逐平台取最近一次有结论的运行。

记录还可能带 `flaky_ids`（复跑通过的用例，见 [`verify`](/zh/cli/verify)）、分层运行的 `layers` 摘要，以及 `inputs_dirty`（业务工作区当时是否有改动）。预检失败、没有执行任何命令的运行，`result_source` 为 `"none"`。
