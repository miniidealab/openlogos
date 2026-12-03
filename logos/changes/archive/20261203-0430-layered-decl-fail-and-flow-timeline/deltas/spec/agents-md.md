## MODIFIED — 分层验收开关的生成指令：简易档（layered-lite-tier） > 生成规则

1. **生成位置**：「⚠️ openlogos CLI 规则」（en：`openlogos CLI Rule`）一节的末尾，紧跟「分层验收开关的生成指令（layered-status-enable）」规定的那一段，两段之间空一行。`initial`、`launched`、`mixed` 三种生命周期视图都生成，每份文件中恰好出现一次。
2. zh 文案（逐字；0.16.39 起，layered-decl-fail-and-flow-timeline 把「声明缺失或无效时不再扩大范围」改为说明判失败）：

   ```markdown
   分层验收有两个档位。简易档用 `openlogos layered enable --lite` 开启：提案级验收只执行本提案用例、已识别受影响场景的用例与主链路用例；再加 `--proposal-only` 时只执行本提案用例。两个档位下，「受影响场景」声明缺失或无效、或提案起点不可用时，提案级验收都在执行测试之前直接判失败、不扩大范围：按报告修正提案的「受影响场景」段后重新验收，说不清波及范围时声明 `shared_change: true`。这两条命令与 `openlogos layered enable` / `openlogos layered disable` 受同样的限制：在 Claude Code 与 Cursor 中由宿主弹出原生审批，在其他宿主中 AI 不得执行、请用户在终端自行执行。分层开启后，交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试，不要自跑全量，也不要为取得清单运行 `openlogos verify`；`plan.gate_block` 不为空时先按它修正提案。全量回归在发布前用 `openlogos verify --release` 完成；`openlogos status` 会提示当前代码线上还有几个提案没有被发布级验收覆盖。
   ```

3. en 文案（逐字）：

   ```markdown
   Layered verification has two tiers. Turn on the lite tier with `openlogos layered enable --lite`: proposal-level verification runs only this proposal's cases, the cases of recognized affected scenarios and the main-path cases; add `--proposal-only` to run only this proposal's cases. In both tiers, when the "Affected Scenarios" declaration is missing or invalid, or the proposal base is unavailable, proposal-level verification fails before running any test instead of widening the scope: fix the proposal's "Affected Scenarios" section as the report says and verify again, and declare `shared_change: true` when you cannot tell what is affected. These two commands are restricted exactly like `openlogos layered enable` / `openlogos layered disable`: in Claude Code and Cursor the host shows its native approval prompt, and in any other host AI must not run them — ask the user to run them in a terminal. While layered verification is on, pre-delivery self-testing runs only the tests for `plan.eligible_test_ids` from `openlogos layered status --format json`; do not run the full suite yourself, and do not run `openlogos verify` just to obtain the list; when `plan.gate_block` is not null, fix the proposal first. Full regression is done before release with `openlogos verify --release`; `openlogos status` shows how many proposals on the current code line are not yet covered by a release-level pass.
   ```

4. 托管段的其余文字逐字不变，包括「分层验收开关的生成指令（layered-status-enable）」规定的那一段。重复执行 `sync` 零变化。
