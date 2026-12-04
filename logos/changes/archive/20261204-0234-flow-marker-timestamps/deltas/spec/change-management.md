## MODIFIED — `PLAN_APPROVED` 的批准时间（layered-decl-fail-and-flow-timeline）

> 规则权威见功能规格 §2.120.7 与 §2.124.1～§2.124.2（flow-marker-timestamps）。本节补充「『批准即确认』的前提与 provenance 契约（F3 / F4）」中的「载体与向后兼容」。

- `openlogos next --auto` 放行 plan-exit 门、`PLAN_APPROVED` 不存在时，写入一行 JSON `{"schema":"openlogos/plan-approved@1","approved_at":"<ISO 8601>"}`，不再写空文件。已存在的 `PLAN_APPROVED`（旧版写入的空文件、渲染面板写入的 provenance body）不改写，openlogos 也不对它补写时间。
- 向后兼容超集不变：存在即门已过；空 marker 仍合法；该 body 没有 `ui_prototype_rendered`，按「不宣称 UI 已确认」处理（provenance 判 `legacy`）。
- `approved_at` 是「写规格」阶段的开始时间，可选的 `requested_at`（进入等待批准方案的时刻）是「批准方案」阶段的开始时间，供 Team 等读取方按远端提交还原提案的阶段时间线。
- **写入方内容约定**（flow-marker-timestamps）：任何写入方（含渲染面板写入 provenance body、RunLogos driver 补写）都必须带 `approved_at`；拿不到确切的 `requested_at` 时省略。改写或升级已有标记时保留其中合法的 `approved_at` 及合法且不晚于它的 `requested_at`，已有标记读取失败时不写入、保留原文件；已有标记缺时间由其写入方在批准事件中补写，不在非批准时刻补当前时间。openlogos 自身带原型确认信息的写入分支同样遵守本约定。
