## MODIFIED — S35 受影响场景声明与主链路小节的结构检查（layered-verification） > 步骤说明

1. **调用方** 运行 `openlogos change-lint`。
2. **change-lint** 调用声明读取。
3. 按状态处理：
   - `missing` → 警告 `affected_scenarios_missing`（进 `warnings`，不计违规、不改退出码），提示分层开启时提案级验收将判 FAIL（`layered_declaration_unusable`）；
   - `invalid` → 违规 `affected_scenarios_invalid`，`detail` 指出具体问题（YAML 缺失或损坏、字段缺失或类型不对、`assessment` 仍为 `pending`、`assessment` 取值非法、`reason` 为空、编号重复），带 `fix_hint`；
   - `scenario_unknown` → 违规 `affected_scenarios_invalid`，点名不存在的场景编号；
   - `unknown`、`usable` → 通过。`unknown` 另给警告 `affected_scenarios_unknown`，提示分层开启时提案级验收将判 FAIL，请逐个评估后改为 `assessed`，说不清波及范围时声明 `shared_change: true`（layered-decl-fail-and-flow-timeline，功能规格 §2.120.5；两条警告的级别不变——change-lint 不读取分层开关）。
4. **change-lint** 调用主链路读取。读取对象是测试用例文档的有效视图：已合并文档叠加本提案 `deltas/test/` 的合成后态（与 L4 测试 ID 检查同一合成）。
5. 主链路读取返回集合、结构错误与总数。
6. 主链路问题一律为警告，不计违规：
   - 结构错误 → `main_path_invalid`，逐条给出文档、ID 与错误代码；
   - 总数超过生效的 `verify.layered.main_path_max` → `main_path_over_limit`，给出上限与实际数量。

   分层是否开启不影响这两条警告是否给出；开启时警告文案注明 verify 会据此判 FAIL。
