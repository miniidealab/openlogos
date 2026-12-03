## MODIFIED — 提案的「受影响场景」段（layered-verification）

> 规则权威见功能规格 §2.109.4～§2.109.7 与 §2.120。本节说明该段在变更流程中的位置与责任。

`openlogos change <slug>` 生成的 `proposal.md` 在「验收标准」之后含「受影响场景」段（en：`Affected Scenarios`）。它回答：这次改动除了本提案自己新增或修改的用例之外，还会波及哪些已有场景。

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未填写）| assessed | unknown
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S13
    reason: 修改了 verify 的门禁判定，S13 的结果读取与门禁用例都依赖它
```

- **谁填**：change-writer 在写提案时评估并填写（`skills/change-writer/SKILL.md`「Step 4 补充：『受影响场景』段」）。逐个评估后写 `assessed`；说不清波及范围时写 `shared_change: true`，不猜测。`assessment: unknown` 仍是合法取值，但分层开启时会让提案级验收判 FAIL（0.16.39 起），不作为「无法判断」的写法。
- **谁审**：用户在「批准方案」时随方案一起审视。提案改动核心流程时，同时审视主链路用例是否需要调整。
- **谁检查**：`openlogos change-lint`。缺段与 `unknown` 只警告（提示分层开启时验收将判 FAIL）；未填写（`pending`）、结构非法、理由为空、引用不存在的场景报违规。
- **谁用**：分层开启（`verify.layered.enabled: true`）的项目上，`openlogos verify` 用它确定提案级验收要跑哪些场景的用例。未开启的项目不读取它。
- **声明不可用就判失败，不扩大**（0.16.39 起，layered-decl-fail-and-flow-timeline）：分层开启时，声明缺失、非法、无法评估（`unknown`）或引用不存在的场景，提案级验收在执行任何测试之前判 FAIL（`layered_declaration_unusable`），报告给出具体问题，修正后重新验收；不再扩大到按模块或全量。提案 delta 触及的场景照常自动并入，不依赖声明。声明写了 `shared_change: true` 时扩大到全量——只要能读出就生效，不要求声明的其余部分合法，此时不判失败。实际改动命中共享路径或验收配置时不扩大到全量（0.16.33 起，见下一条与 `spec/test-results.md`「共享路径的覆盖声明（shared-path-declared-coverage）」）。
  - 「delta 触及」的含义：改了该场景的场景文档；或改了该场景测试用例文档中的用例（新增、修改或删除，逐份文档按合并前后的内容判断）。
  - 测试用例文档的 delta 只改「主链路用例」小节、覆盖说明、追溯表等不属于任何用例的内容时，该场景**不会**自动并入。需要回归整个场景时，在本段声明它。
  - 提案尚未合并、测试变更集无效，或无法逐份文档判断时，有这份文档的 delta 即并入。
- **`shared_change` 怎么填**（0.16.33 起，shared-path-declared-coverage）：`true` 表示**作者要求本次提案级验收执行全部用例**。
  - 写 `true`：改了被多个场景共用的基础代码、公共函数、中间件或数据模型，且说不清波及哪些场景；或评估后认为这次改动风险高，希望本次全量。
  - 不必因为下列情形写 `true`：依赖的新增、升级或移除；构建、运行或测试配置的改动。这些文件由 verify 按改动文件识别——项目为该共享路径声明了覆盖场景的，并入这些场景；没有声明的，在输出与报告中写明没有被针对性验证，由发布级验收覆盖。
  - 说得清波及哪些场景时，写 `false` 并把这些场景列入 `scenarios`。
  - `openlogos change` 脚手架对该字段的注释、change-writer 的填报规则与本条一致。0.16.33 之前创建的提案中已写 `true` 的照旧全量。
- **提案起点**：分层开启时，提案起点（guard 的 `baseRef`）不可用同样判 FAIL（`layered_base_ref_unavailable`，0.16.39 起），除非声明了 `shared_change: true`。
- **持续有效**：实现过程中发现影响面扩大，更新该段；verify 每次运行重新读取。声明之外的场景被代码改动波及时，verify 无法从代码差异发现——发布级全量验收是兜底。
- 该段不是 canonical 必填章节；0.16.27 之前创建的提案没有它，在分层未开启的项目中不影响流程推进；分层开启时这类提案的提案级验收判 FAIL，补段后即可验收。

## ADDED — `PLAN_APPROVED` 的批准时间（layered-decl-fail-and-flow-timeline）

> 规则权威见功能规格 §2.120.7。本节补充「『批准即确认』的前提与 provenance 契约（F3 / F4）」中的「载体与向后兼容」。

- `openlogos next --auto` 放行 plan-exit 门、`PLAN_APPROVED` 不存在时，写入一行 JSON `{"schema":"openlogos/plan-approved@1","approved_at":"<ISO 8601>"}`，不再写空文件。已存在的 `PLAN_APPROVED`（旧版写入的空文件、渲染面板写入的 provenance body）不改写。
- 向后兼容超集不变：存在即门已过；空 marker 仍合法；该 body 没有 `ui_prototype_rendered`，按「不宣称 UI 已确认」处理（provenance 判 `legacy`）。
- `approved_at` 是「写规格」阶段的开始时间，供 Team 等读取方按远端提交还原提案的阶段时间线。渲染面板写入的 provenance body 是否带 `approved_at` 由写入方决定，openlogos 不补写。
