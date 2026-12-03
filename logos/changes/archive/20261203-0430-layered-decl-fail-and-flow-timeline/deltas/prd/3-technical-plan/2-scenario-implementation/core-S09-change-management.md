## MODIFIED — S09 提案脚手架的「受影响场景」段（layered-verification） > 步骤说明

1. **用户** 执行 `openlogos change <slug>`。
2. **CLI** 生成的 proposal 在「验收标准」之后、「变更概述」之前含「受影响场景」段（en locale：`Affected Scenarios`），正文为 fenced YAML：`schema: openlogos/affected-scenarios@1`、`assessment: pending`、`shared_change: false`、`scenarios: []`。既有各段的顺序与内容不变。
3. **change-writer** 从本次变更范围和将要修改的代码出发，逐个场景判断其行为是否可能受波及。
4. **change-writer** 填写：已评估写 `assessed` 并列出场景编号与理由；说不清波及范围、或改了被多个场景共用的代码且说不清波及哪些场景时写 `shared_change: true`。`unknown` 仍是合法取值，但分层开启时提案级验收会因它判 FAIL（layered-decl-fail-and-flow-timeline，功能规格 §2.120.1），不作为「无法判断」的推荐写法。
5. **change-lint** 检查结构；`pending`、非法取值、空理由、不存在的场景编号都报违规。
6. **用户** 在 plan-exit 批准方案时一并审视受影响场景；提案改动核心流程时同时审视主链路是否需要调整。
7. **verify** 在分层开启时读取该段（§2.109.5～§2.109.7）；声明不可用且没有声明 `shared_change: true` 时，在执行预跑命令之前判 FAIL（`layered_declaration_unusable`，§2.120.1）。

## MODIFIED — EX-9J.1：在途提案没有该段
- **触发条件**：0.16.27 之前创建的提案。
- **期望响应**：change-lint 只出警告 `affected_scenarios_missing`，不阻断，提示文字说明分层开启时验收将判 FAIL；分层开启时 verify 在执行预跑命令之前判 FAIL（`layered_declaration_unusable`，0.16.39 起，取代此前的按 `declaration_missing` 扩大），报告提示补「受影响场景」段。
- **副作用**：无。
