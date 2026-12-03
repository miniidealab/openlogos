## MODIFIED — Step 4 补充：「受影响场景」段（layered-verification）

> 来源变更：layered-verification（功能规格 §2.109.4～§2.109.7；`spec/change-management.md`「提案的『受影响场景』段」）；layered-decl-fail-and-flow-timeline（功能规格 §2.120：声明不可用时分层验收判失败）；layered-two-tier-scope（功能规格 §2.121：两个档位，只声明有 delta 的场景）。本节是 Step 4「逐段填写要点」的补充，脚手架保真规则不变。

`openlogos change` 的脚手架在「验收标准」之后生成「受影响场景」段（en：`Affected Scenarios`），正文是一个 fenced YAML。它回答：**这次改动的 delta 波及了哪些已有场景。** 它和方案一起在「批准方案」时由人审视。

**只声明有 delta 的场景。** 「有 delta」指本提案 delta 改到该场景的场景文档，或新增、修改、删除了该场景测试用例文档中的用例。没有 delta 的场景不要写进来——验收不会为它额外执行用例，`openlogos change-lint` 会给出警告 `affected_scenarios_without_delta`。

**两个档位怎么用这一段：**

- 简易档（`tier: "lite"`）：不读这一段。提案级验收只执行本提案用例与主链路用例。
- 完整档（`tier: "full"`，缺省）：受影响场景只纳入有 delta 的场景，以及项目在 `verify.layered.shared_paths` 中为被改动文件配置的覆盖场景；只在这一段声明、没有 delta 的场景不额外执行。

**这一段写坏了，验收会直接失败（完整档）。** 完整档的项目上，段缺失、结构非法、写成 `unknown`、或引用不存在的场景时，提案级验收在执行任何测试之前判 FAIL（`layered_declaration_unusable`），不会扩大范围替你兜底。交付前用 `openlogos change-lint` 与 `openlogos layered status --format json` 的 `plan.gate_block` 自查。简易档不读这一段，但同样要写对：项目随时可能改用完整档。

**怎么评估**（在 Step 2 分析影响范围、规划 `[delta]` 之后做）：

1. 列出本提案 `tasks.md` 的 `[delta]` 目标中涉及的场景文档与测试用例文档。
2. 对每个这样的场景写一条：`id` 是场景编号（如 `S13`），`reason` 写清楚本提案改了它的什么、为什么——点名改动的东西和该场景依赖它的地方。不要写「可能相关」这类空理由。
3. 只改了代码、没有改规格或测试的场景，不写进 `scenarios`。担心回归时：能补测试就补对应的测试用例 delta；说不清波及范围时把 `shared_change` 写成 `true`（完整档本次全量）；其余由发布级验收覆盖。
4. 评估完成后把 `assessment` 从 `pending` 改为 `assessed`。

**字段怎么填**：

- `assessment`：
  - `assessed` — 已逐个评估，`scenarios` 就是结论。没有改到其他场景时，`scenarios: []` 是合法结论。
  - `unknown` — 合法取值，但**不要用它表达「拿不准」**：完整档下它会让提案级验收判 FAIL。说不清波及范围时，写 `assessed` 并把 `shared_change` 写成 `true`。
  - `pending` 是脚手架占位，留着它会被 change-lint 报违规。
- `shared_change`：写 `true` 表示**作者要求本次提案级验收执行全部用例**（只在完整档生效；简易档不读这一段）。下列情形写 `true`：
  - 改了被多个场景共用的基础模块、公共函数、中间件或数据模型，且说不清波及哪些场景；
  - 评估后认为这次改动风险高，希望本次提案级验收全量；
  - 说不清波及范围（代替 `unknown`）。

  **不要**因为下列情形写 `true`：依赖的新增、升级或移除；构建、运行或测试配置的改动。这些文件由 verify 按改动文件识别——项目在 `verify.layered.shared_paths` 中为该路径声明了覆盖场景的，完整档并入这些场景；没有声明的，在输出与验收报告中写明没有被针对性验证，由发布级验收覆盖。
- `scenarios`：只写**已存在**、且**有本提案 delta** 的场景（已合并的，或本提案自己新建的）。编号不重复。

**注意**：

- verify 会自动把 delta 触及的场景并入完整档的受影响场景，声明它们是为了让人在批准方案时审视、在报告里看到理由。
- 测试用例文档的 delta 只改了不属于任何用例的内容（「主链路用例」小节、覆盖说明、追溯表、导言）时，该场景不算 delta 触及，不要为了让它被回归而声明它——声明不会让它被执行。新列入主链路的用例属于主链路层，每次提案级验收都会执行。
- 提案改动核心流程时，在提案中一并提出主链路用例是否需要调整（新增、移出或替换），由用户在批准方案时决定；主链路小节的修改走测试用例文档的 delta。

**实现阶段**：写代码时新增了对其他场景的规格或测试 delta，回到提案更新该段（追加场景）；需要全量时把 `shared_change` 改为 `true`。verify 每次运行重新读取。

**检查**：`openlogos change-lint` 对缺段与 `assessment: unknown` 只出警告（`affected_scenarios_missing`、`affected_scenarios_unknown`，提示分层开启时验收将判 FAIL）；声明可用、但有场景没有 delta 时给出警告 `affected_scenarios_without_delta`——警告也要处理，不要带着它交付；段在场但仍为 `pending`、结构非法、理由为空、编号重复或引用不存在的场景时报违规 `affected_scenarios_invalid`，按 `fix_hint` 修复后重跑。
