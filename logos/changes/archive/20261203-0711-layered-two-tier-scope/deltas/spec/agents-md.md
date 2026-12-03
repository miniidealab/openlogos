## MODIFIED — 分层验收开关的生成指令：简易档（layered-lite-tier）

> 来源变更：layered-lite-tier（决策 C01、C02；功能规格 §2.118.10）；layered-two-tier-scope（决策 C01、C03；功能规格 §2.121.8）。本节补充「分层验收开关的生成指令（layered-status-enable）」：在该节规定的那一段之后，紧接着再生成一段，说明两个档位的范围与全量回归的做法。既有那一段的中英文文案逐字不变。

### 为什么另起一段

- 既有段落的文案由 `core-S08-test-cases.md`（UT-S08-97～UT-S08-100）逐字断言，改写它会让存量项目的托管段出现无关的整段差异。另起一段时，升级后的 `sync` 只在既有段落之后多出一段。
- Codex / OpenCode 没有命令拦截，生成指令是它们唯一的约束；简易档的命令必须被明确点名为同样受限，不能让 AI 以为只有不带参数的形态受限。

### 生成规则

1. **生成位置**：「⚠️ openlogos CLI 规则」（en：`openlogos CLI Rule`）一节的末尾，紧跟「分层验收开关的生成指令（layered-status-enable）」规定的那一段，两段之间空一行。`initial`、`launched`、`mixed` 三种生命周期视图都生成，每份文件中恰好出现一次。
2. zh 文案（逐字；0.16.40 起，layered-two-tier-scope 改为两个档位的说明，删除 `--proposal-only`）：

   ```markdown
   分层验收有两个档位。简易档用 `openlogos layered enable --lite` 开启：提案级验收只执行本提案用例与主链路用例，不评估受影响场景。完整档用 `openlogos layered enable` 开启：另执行有 delta 的受影响场景的用例。提案的「受影响场景」段只声明有 delta 的场景；完整档下该段缺失或无效、或提案起点不可用时，提案级验收在执行测试之前直接判失败、不扩大范围：按报告修正后重新验收，说不清波及范围时声明 `shared_change: true`。`openlogos layered enable --lite` 与 `openlogos layered enable` / `openlogos layered disable` 受同样的限制：在 Claude Code 与 Cursor 中由宿主弹出原生审批，在其他宿主中 AI 不得执行、请用户在终端自行执行。分层开启后，交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试，不要自跑全量，也不要为取得清单运行 `openlogos verify`；`plan.gate_block` 不为空时先按它修正提案。全量回归在发布前用 `openlogos verify --release` 完成；`openlogos status` 会提示当前代码线上还有几个提案没有被发布级验收覆盖。
   ```

3. en 文案（逐字）：

   ```markdown
   Layered verification has two tiers. Turn on the lite tier with `openlogos layered enable --lite`: proposal-level verification runs only this proposal's cases and the main-path cases, without evaluating affected scenarios. Turn on the full tier with `openlogos layered enable`: it also runs the cases of the affected scenarios that have a delta. Declare only the scenarios that have a delta in the proposal's "Affected Scenarios" section; in the full tier, when that section is missing or invalid, or the proposal base is unavailable, proposal-level verification fails before running any test instead of widening the scope: fix it as the report says and verify again, and declare `shared_change: true` when you cannot tell what is affected. `openlogos layered enable --lite` is restricted exactly like `openlogos layered enable` / `openlogos layered disable`: in Claude Code and Cursor the host shows its native approval prompt, and in any other host AI must not run it — ask the user to run it in a terminal. While layered verification is on, pre-delivery self-testing runs only the tests for `plan.eligible_test_ids` from `openlogos layered status --format json`; do not run the full suite yourself, and do not run `openlogos verify` just to obtain the list; when `plan.gate_block` is not null, fix the proposal first. Full regression is done before release with `openlogos verify --release`; `openlogos status` shows how many proposals on the current code line are not yet covered by a release-level pass.
   ```

4. 托管段的其余文字逐字不变，包括「分层验收开关的生成指令（layered-status-enable）」规定的那一段。重复执行 `sync` 零变化。

### 与 guard、技能同口径的依据

- `openlogos layered enable --lite` 属于既有受限类别 `layered-enable`（`spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」），各宿主的处理与不带参数的形态相同；指令因此写「受同样的限制」，不另述一套做法。
- 「只声明有 delta 的场景」与 `skills/change-writer/SKILL.md`「Step 4 补充：『受影响场景』段」一致；写进生成指令，是因为不加载该技能的会话同样可能修改提案。
- 自测口径与 `skills/code-implementor/SKILL.md` 一致：清单取自只读的 `openlogos layered status`，`openlogos verify` 是正式验收、属于人类确认点，不得为取清单而运行。
- `openlogos verify --release` 仍是人类确认点（`verify` 的既有授权规则），指令只说明全量回归放在哪里，不授权 AI 自行执行。

### 一致性与验证

- 生成结果由 `core-S09-test-cases.md`「S09 分层验收开关的档位参数测试（layered-lite-tier）」（UT-S09-540、UT-S09-541）与 `core-S13-test-cases.md`（UT-S13-450）断言：三种视图的中英文生成结果都逐字含本段，紧跟既有的分层验收开关一段，每份文件恰好一次；既有段落与其余文字不变（UT-S08-97～UT-S08-100 继续通过）；重复 `sync` 零变化。
