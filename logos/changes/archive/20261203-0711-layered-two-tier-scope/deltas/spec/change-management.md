## ADDED — 提案的「受影响场景」段：只声明有 delta 的场景（layered-two-tier-scope）

> 规则权威见功能规格 §2.121。本节修订「提案的『受影响场景』段（layered-verification）」中「谁用」「谁检查」两条，以及「测试用例文档的 delta 只改不属于任何用例的内容时……需要回归整个场景时，在本段声明它」一句；不一致之处以本节为准。段的格式、填写人、审视时机与 `shared_change` 的含义不变。

- **只声明有 delta 的场景**：`scenarios` 只写本提案 delta 改到其场景文档、或新增 / 修改 / 删除了其测试用例中用例的场景。没有 delta 的场景写进来，验收时也不会为它额外执行用例。
- **两个档位怎么用这一段**：
  - 简易档（`tier: "lite"`）：不读取这一段。提案级验收只执行本提案用例与主链路用例；声明写坏、写了 `shared_change: true`，都不影响简易档的结论。
  - 完整档（`tier: "full"`，缺省）：受影响场景只纳入有 delta 的场景，以及项目在 `verify.layered.shared_paths` 中为被改动文件配置的覆盖场景；只来自声明的场景列在报告里（「该声明未额外纳入用例」），不额外执行。声明不可用仍判 FAIL（`layered_declaration_unusable`），`shared_change: true` 仍全量。
- **需要回归一个没有 delta 的场景时**：分层验收不按声明逐场景回归。确实需要时，在完整档下声明 `shared_change: true`（本次全量），或在发布前执行 `openlogos verify --release`。
- **谁检查**：`openlogos change-lint` 在声明可用时，对声明了却没有 delta 的场景给出警告 `affected_scenarios_without_delta`（不计违规、不改退出码）；其余检查不变。
