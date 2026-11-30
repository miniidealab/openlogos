## ADDED — 分层验收开关的生成指令（layered-status-enable）

> 来源变更：layered-status-enable（决策 C01、C03；评审 proposal-r1 F3、delta-r1 F2；功能规格 §2.113.9）。本节规定 `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md 托管段「openlogos CLI 规则」一节末尾新增的一段。

### 为什么放在「openlogos CLI 规则」一节

Codex / OpenCode 没有命令拦截，这段指令是它们在分层验收开关上唯一的约束（`spec/pretooluse-guard.md`「分层验收开关命令受限（layered-status-enable）」）。「保护范围配置」条目只在 `launched`、`mixed` 视图的变更管理条款中生成，`initial` 视图没有它；把说明挂在那里，initial 项目的 AI 就收不到这条指令。「openlogos CLI 规则」一节在 `initial`、`launched`、`mixed` 三种生命周期视图中都生成，因此放在这里。

### 生成规则

1. **生成位置**：「⚠️ openlogos CLI 规则」（en：`openlogos CLI Rule`）一节的末尾，在该节既有的代码块之后另起一段。三种生命周期视图都生成，每份文件中恰好出现一次。
2. zh 文案（逐字）：

   ```markdown
   开启或关闭分层验收（`logos/logos.config.json` 的 `verify.layered.enabled`）不需要立案，也不要直接编辑配置文件：在 Claude Code 与 Cursor 中直接执行 `openlogos layered enable` / `openlogos layered disable`，由宿主对这次命令弹出原生审批、用户批准后执行；guard 提示当前权限模式下宿主不会弹出审批时，请用户在终端自行执行，不得以对话中的口头同意替代。在其他宿主（Qoder、WorkBuddy、ZCode、Codex、OpenCode 等）中宿主不会弹出审批，AI 不得执行这两条命令，请用户在终端自行执行。命令提示需要先同步时，先在本项目执行 `openlogos sync`。查看状态用 `openlogos layered status`（不受限）。
   ```

3. en 文案（逐字）：

   ```markdown
   Turning layered verification (`verify.layered.enabled` in `logos/logos.config.json`) on or off does not need a change proposal, and the config file must not be edited directly: in Claude Code and Cursor, run `openlogos layered enable` / `openlogos layered disable` directly; the host shows its native approval prompt for that command and it runs only after the user approves. If the guard reports that the current permission mode will not show an approval prompt, ask the user to run the command in a terminal; a verbal "yes" in the conversation never replaces the approval. In any other host (Qoder, WorkBuddy, ZCode, Codex, OpenCode, etc.) no approval prompt is shown, so AI must not run these two commands — ask the user to run them in a terminal. If the command reports that a sync is required, run `openlogos sync` in this project first. Use `openlogos layered status` (unrestricted) to inspect the state.
   ```

4. 托管段的其余文字逐字不变：「openlogos CLI 规则」一节的既有文字与代码块、Guard 机制、变更流程、两档授权语义与硬红线、「保护范围配置」条目。`initial` 视图的变更管理文字（「变更管理（自动判断）」）不变；`initial` 视图的生成结果只多出本段。重复执行 `sync` 零变化。
5. 生成时机与托管片段合并规则沿用本规范既有「托管片段合并规则」「生成时机」；`openlogos sync` 后存量项目的托管段同步更新，用户段外内容不动。

### 与 guard 同口径的依据

- 指令按宿主能力分两种写法，与 `spec/pretooluse-guard.md`「分层验收开关命令受限（layered-status-enable）」一致：
  - Claude Code 与 Cursor 的 guard 把这两条命令交宿主原生审批，因此指令让 AI 直接执行；
  - qoder / workbuddy / zcode 的适配层一律拒绝这两条命令，Codex / OpenCode 没有命令拦截，因此指令要求 AI 不执行、请用户在终端执行。指令不得写成「由宿主审批」而让 AI 在不会弹出审批的宿主上直接执行。
- 同一份 AGENTS.md 会被多个宿主读取，文案因此点名宿主，不依赖生成时的 `aiTool`。
- guard 对这两条命令的受限处理不分生命周期，指令同样不分生命周期。
- 「保护范围配置」条目中「`logos/logos.config.json` 的其他字段只在已立案且属于当前提案范围时修改」一句不变；`verify.layered.enabled` 经这两条命令修改是它的例外，`verify.layered` 的其他字段（`shared_paths`、`main_path_max`）仍适用该句。

### 一致性与验证

- 生成结果由 `core-S08-test-cases.md`（UT-S08-97～UT-S08-100）断言：`initial`、`launched`、`mixed` 三种视图的中英文生成结果都逐字含本段，位于「openlogos CLI 规则」一节末尾，每份文件恰好一次；其余文字不变；重复 `sync` 零变化。
- 场景：`core-S09-change-management.md`「S09 分层验收开关命令受限（layered-status-enable）」。
