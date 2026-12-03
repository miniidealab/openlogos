## ADDED — plan 门放行写入的 `PLAN_APPROVED` 内容（layered-decl-fail-and-flow-timeline）

> 规则权威见功能规格 §2.120.7。本节修订 §12.4「切片循环派生与 plan 门派生（change-flow-redesign）」中「plan 门 `--auto` 放行 = 消费 gate」第 2 个持久化动作「写入活跃提案目录的 `PLAN_APPROVED` marker（内容可为空，存在性为准）」，不一致之处以本节为准。

- `next --auto` 在 `ready-to-delta` 自动放行 `plan-exit` 时，`PLAN_APPROVED` 不存在则写入一行 JSON：

  ```json
  {"schema":"openlogos/plan-approved@1","approved_at":"2026-12-03T09:50:12.345Z"}
  ```

  `approved_at` 为写入时刻（ISO 8601）。已存在时不改写。
- **派生语义不变**：`PLAN_APPROVED` 仍以存在性为准，§12.4 中 `ready-to-delta` 的检测依据、`delta-writing` 的派生与 GUI 原型门前例外都不读取其内容。读取方必须同时接受空文件与 JSON body。
- **审计与状态源的分工不变**：`GATE_AUTO_PASSED` 记录放行审计，`PLAN_APPROVED` 是状态源；`approved_at` 是批准时刻的持久记录，用于还原阶段时间线，不参与派生。
