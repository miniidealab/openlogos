## ADDED — 生成指令分层验收开关说明测试用例（layered-status-enable）

> 覆盖 `spec/agents-md.md`「分层验收开关的生成指令（layered-status-enable）」与功能规格 §2.113.9；需求 AC-LAYERED-CMD-17；场景 `core-S09-change-management.md` EX-9.42。全部用例在 `mktemp -d` 一次性项目中执行 `openlogos init` / `sync`，测试代码写入 OpenLogos reporter，`scenario_id="S08"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S08-97 | launched 项目的 zh / en 生成指令含分层验收开关说明 | launched 项目，`locale` 分别为 `zh`、`en` | `openlogos init` 后读取 AGENTS.md 与 CLAUDE.md | 两个文件的「openlogos CLI 规则」一节末尾（该节代码块之后）逐字含 `spec/agents-md.md` 规定的对应语言文案；文案中出现 `openlogos layered enable`、`openlogos layered disable`、`openlogos layered status`，并写明其他宿主中 AI 不得执行、请用户在终端自行执行；每份文件中该文案恰好出现一次 |
| UT-S08-98 | initial 项目同样生成（Codex / OpenCode 的唯一约束） | `lifecycle: initial` 项目；`locale` 分别为 `zh`、`en`；`aiTool` 分别为 `codex`、`opencode`、`claude-code` | `openlogos init` 与 `openlogos sync` 后读取 AGENTS.md（Claude Code 另读 CLAUDE.md） | 每种组合的生成结果都逐字含对应语言的文案，位于「openlogos CLI 规则」一节末尾，恰好出现一次；文案含「请用户在终端自行执行」（en：`ask the user to run them in a terminal`）；`initial` 视图的变更管理文字（「变更管理（自动判断）」）与加入本段之前逐字相同 |
| UT-S08-99 | mixed 视图同样生成，且不重复 | 混合生命周期项目（一个 launched 模块、一个 initial 模块），`locale` 分别为 `zh`、`en` | `openlogos sync` 后读取 AGENTS.md / CLAUDE.md | 逐字含对应语言的文案，恰好出现一次，位置同上；「保护范围配置」条目中不出现 `openlogos layered enable`（说明没有在该条目重复生成） |
| UT-S08-100 | 托管段其余文字不变，重复 sync 零变化 | UT-S08-97 生成后的 launched 项目，托管段之外另有用户自写内容 | 从生成文本中剔除规范文案后，与条目既有文案比对；再执行两次 `openlogos sync` | 「保护范围配置」条目与 `spec/agents-md.md`「变更管理例外文件清单与保护范围配置」第 2、3 条的文案逐字相同；「openlogos CLI 规则」一节的既有文字与代码块、Guard 机制、变更流程、两档授权语义与三条硬红线都在且未被改动；重复 sync 后 AGENTS.md / CLAUDE.md 字节不变；托管段以外的用户内容字节保真 |

### 自动化与证据要求

- 逐字比对以 `spec/agents-md.md`「分层验收开关的生成指令」中的 zh / en 文案为基准，不在测试里另写一份等价文字。
- 「恰好出现一次」按文案首句在文件中的出现次数判定。
- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。
