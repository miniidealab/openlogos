## MODIFIED — plan 门放行写入的 `PLAN_APPROVED` 内容（layered-decl-fail-and-flow-timeline）

> 规则权威见功能规格 §2.120.7 与 §2.124.1～§2.124.2（flow-marker-timestamps）。本节修订 §12.4「切片循环派生与 plan 门派生（change-flow-redesign）」中「plan 门 `--auto` 放行 = 消费 gate」第 2 个持久化动作「写入活跃提案目录的 `PLAN_APPROVED` marker（内容可为空，存在性为准）」，不一致之处以本节为准。

- `next --auto` 在 `ready-to-delta` 自动放行 `plan-exit` 时，`PLAN_APPROVED` 不存在则写入一行 JSON：

  ```json
  {"schema":"openlogos/plan-approved@1","approved_at":"2026-12-03T09:50:12.345Z"}
  ```

  `approved_at` 为写入时刻（ISO 8601）。已存在时不改写：标记存在即已离开 `ready-to-delta`，此刻不是批准事件，不得补写当前时间。openlogos 不写 `requested_at`。
- **写入方内容约定**（flow-marker-timestamps）：所有写入方（openlogos、RunLogos 渲染面板与 driver、第三方宿主）写入 `PLAN_APPROVED` 时都必须带 `approved_at`（批准时刻，UTC ISO 8601，带时区）；可选 `requested_at` 为进入等待批准方案的时刻，拿不到确切时刻时省略。改写或升级已有标记时，保留其中合法的 `approved_at`，以及合法且不晚于最终 `approved_at` 的 `requested_at`；已有标记存在但读取失败（I/O 错误）时不写入、保留原文件并报告失败，只有文件不存在或已读出而内容无效时才按无旧时间写入；已有标记缺时间时，由该标记的写入方在其批准事件中补写。
- **派生语义不变**：`PLAN_APPROVED` 仍以存在性为准，§12.4 中 `ready-to-delta` 的检测依据、`delta-writing` 的派生与 GUI 原型门前例外都不读取其内容。读取方必须同时接受空文件、不带时间的 body 与 JSON body。
- **审计与状态源的分工不变**：`GATE_AUTO_PASSED` 记录放行审计，`PLAN_APPROVED` 是状态源；`approved_at` 与 `requested_at` 是批准相关时刻的持久记录，用于还原阶段时间线，不参与派生。
