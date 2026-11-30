## ADDED — S09 分层验收开关命令受限（layered-status-enable）

> 来源变更：layered-status-enable（决策 C01、C03；评审 proposal-r1 F3）。规则权威见功能规格 §2.113.8、§2.113.9，`spec/pretooluse-guard.md`「分层验收开关命令受限（layered-status-enable）」，`spec/agents-md.md`「分层验收开关的生成指令（layered-status-enable）」。本节扩展 S09-F Step 41 的受限命令清单；判定流程、提示形态与宿主审批路径沿用 `openlogos ignore` / `exempt`，不新建审批机制。命令自身的行为见 `core-S13-verify-results.md`「S13 分层验收的开启与自检（layered-status-enable）」。

### 场景目标

开启或关闭分层验收会改受保护的 `logos/logos.config.json`，并改变提案级验收实际执行的用例范围。这次写入必须由用户在宿主界面确认，或由用户自己在终端执行；AI 代理不能凭对话中的口头同意完成，也不需要为此立案。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 在会话中发起 Bash |
| G | guard（`plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs`；qoder / workbuddy / zcode 适配层） | 事前判定 |
| H | 宿主（Claude Code、Cursor） | 对这一次调用弹出原生审批 |
| U | 用户 | 批准或拒绝；或在终端自行执行 |
| CLI | `openlogos layered enable` / `disable` | 获准后执行，只写 `verify.layered.enabled` |

### 前置条件

- 项目已初始化。生命周期（initial / launched / mixed）与有无活跃提案都不影响结论。

### 成功后置条件

- 命令只在用户经宿主审批批准、或用户自己在终端执行时运行。
- 项目内的 guard 还是不认识这两条命令的旧版本时，命令自身拒绝写入（EX-9.45）。
- 被阻断或被拒绝时，配置文件字节不变。
- `openlogos layered status` 不受本节约束。

### 时序图

```mermaid
sequenceDiagram
    participant AI as AI 代理
    participant G as guard
    participant H as 宿主
    participant U as 用户
    participant CLI as openlogos layered

    AI->>G: Step 1: Bash「openlogos layered enable」（或 disable）
    G->>G: Step 2: 识别受限类别 layered-enable / layered-disable（先于安全白名单与独立调用豁免）
    alt Claude Code / Cursor，独立形态，宿主能保证弹出审批
        G->>H: Step 3a: 交宿主原生审批，提示该命令会开启（或关闭）分层验收
        H->>U: Step 4: 弹窗
        alt 批准
            U-->>H: Step 5a: 批准
            H->>CLI: Step 6: 执行命令
            CLI-->>AI: Step 7: 输出结果
            G->>G: Step 8: 按独立 openlogos 调用更新事后检查的基线
        else 拒绝
            U-->>H: Step 5b: 拒绝，命令不执行
        end
    else 复合或内嵌形态、其他权限模式、字段缺失、非交互运行
        G-->>AI: Step 3b: 阻断，提示用户在终端以「! <命令原文>」执行
    else qoder / workbuddy / zcode
        G-->>AI: Step 3c: 在任何提前放行之前拒绝，提示用户在终端执行
    end
    AI->>G: Step 9: Bash「openlogos layered status」
    G-->>AI: Step 10: 不受限，按既有规则判定
```

### 步骤说明

1. **AI** 发起 `openlogos layered enable` 或 `openlogos layered disable`（Step 1）。
2. **guard** 识别受限类别（Step 2）：命令文本为这两条之一即受限，任何参数形态（含 `--help`、`--format json`）都算；任何 lifecycle、任何提案状态下都受限（EX-9.40）；识别先于安全白名单与独立调用豁免。只接受独立调用，允许 `cd <目录> &&` 前缀。
3. Claude Code 在 `permission_mode` 为 `default` / `acceptEdits` 时返回 `ask`（Step 3a），提示文字按类别：`enable` 为「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）」，`disable` 为「该命令会关闭分层验收（提案级验收将恢复为项目原有的验收范围）」；关闭后的范围不一定是全量，提示不作此承诺。Cursor 的 `beforeShellExecution` 同样返回 `ask`。
4. 用户批准后宿主执行命令（Step 4～7）；执行后 guard 按独立 openlogos 调用更新基线，不把配置文件的这次变化报告为越界改动（Step 8）。用户拒绝时命令不执行。
5. 复合形态（EX-9.37）、`bash -c` / `eval` 内嵌（EX-9.38）、其他权限模式、字段缺失、未知值与非交互运行（EX-9.39）一律阻断（Step 3b），提示用户在终端以 `! <命令原文>` 自行执行，或切换到默认权限模式后重试；不得以对话中的口头同意替代。
6. qoder、workbuddy、zcode 的适配层不能保证弹出审批（Step 3c）：在 `decideGuard` 的任何提前放行（initial 生命周期、安全命令判定、initial 模块归属）之前检查命令文本，出现这两条命令即拒绝（EX-9.41）。判定位置与人工验收记录命令相同。
7. `openlogos layered status`、不带子命令的 `openlogos layered` 与未知子命令不受限（Step 9、10、EX-9.43）。
8. `openlogos next --auto` 的 standing 授权不覆盖这两条命令：无人值守运行处于不会弹出审批的模式，命令因此被阻断，由用户事后在终端执行。

### 非 Claude / Cursor 宿主

- **qoder（`plugin-qoder/hooks/runtime.cjs`）、workbuddy（`plugin-workbuddy/hooks/runtime.cjs`）、zcode（`plugin-zcode/runtime/hook-runtime.js`）**：凡 Bash / `execute_command` 的命令文本中出现 `openlogos layered enable` 或 `openlogos layered disable`（独立、复合、`bash -c` / `eval` 内嵌，任何参数形态），一律拒绝，提示「分层验收开关须由用户确认后修改：本宿主无法保证原生审批，`openlogos layered enable` / `disable` 不能经 AI 执行。请在终端执行。」initial 与 launched 生命周期、有无活跃提案下结论相同。这三个适配层对 `openlogos layered status` 照各自既有规则判定，对 `ignore` / `exempt` / `approve` 的既有判定不改，对人工验收记录命令的拒绝不变。
- **Codex / OpenCode**：没有写入拦截，工具层无法拒绝（EX-9.42）。只由生成指令约束：AI 不得执行这两条命令，请用户在终端执行。

### 生成指令

`openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md「openlogos CLI 规则」一节末尾追加一段（中英各一份，权威文案见 `spec/agents-md.md`）。该节在 initial、launched、mixed 三种生命周期视图中都生成：Codex / OpenCode 只靠这段文字约束，initial 项目不能缺。「保护范围配置」条目的既有文字不变。内容：开启或关闭分层验收不需要立案；在 Claude Code 与 Cursor 中直接执行 `openlogos layered enable` / `openlogos layered disable`，由宿主弹出原生审批、用户批准后执行；在其他宿主中 AI 不得执行这两条命令，请用户在终端自行执行；查看状态用 `openlogos layered status`。

### 异常与边界

#### EX-9.37：复合形态
- **触发条件**：`openlogos layered enable && openlogos verify`、`openlogos layered status; openlogos layered disable` 等与其他命令组合的写法。
- **期望响应**：阻断，提示受限命令必须单独执行。
- **副作用**：整条命令不执行，配置文件不变。

#### EX-9.38：`bash -c` / `eval` 内嵌
- **触发条件**：`bash -c "openlogos layered enable"`、`eval 'openlogos layered disable'`。
- **期望响应**：按复合形态阻断。
- **副作用**：命令不执行。

#### EX-9.39：权限模式不能保证弹出审批
- **触发条件**：Claude Code 的 `permission_mode` 为 `bypassPermissions`、`dontAsk`、`auto`、`plan`，字段缺失或为未知值，或非交互运行。
- **期望响应**：阻断，提示当前权限模式下宿主不会弹出确认，请用户在终端以 `! <命令原文>` 执行，或切换到默认权限模式后重试。
- **副作用**：命令不执行。

#### EX-9.40：有活跃提案时同样受限
- **触发条件**：项目有活跃提案，guard 文件存在，AI 在提案范围内工作时发起开关命令。
- **期望响应**：与没有活跃提案时相同：独立形态且权限模式允许时交宿主审批，否则阻断。活跃提案不构成放行理由。
- **副作用**：无额外副作用。

#### EX-9.41：不能审批的宿主上的 initial 项目
- **触发条件**：项目为 initial 生命周期，AI 经 qoder、workbuddy 或 zcode 执行 `openlogos layered enable` 或 `disable`。
- **期望响应**：适配层返回拒绝，不进入「initial 生命周期不启用变更硬门禁」的提前放行。
- **副作用**：命令不执行，配置文件不变。

#### EX-9.42：Codex / OpenCode 没有命令拦截
- **触发条件**：AI 经 Codex 或 OpenCode 执行开关命令。
- **期望响应**：工具层不拦截。生成指令要求 AI 不执行、请用户在终端执行；AI 违反指令时命令会被执行，属已知限制。
- **副作用**：命令被执行时按其自身规则写入配置。

#### EX-9.43：`layered status` 与其他形态不受限
- **触发条件**：`openlogos layered status`、`openlogos layered status --format json`、不带子命令的 `openlogos layered`、未知子命令。
- **期望响应**：不按受限命令处理，按既有规则判定（独立 openlogos 调用）。
- **副作用**：无。

#### EX-9.44：用户在终端自行执行
- **触发条件**：用户以 `! openlogos layered enable` 在会话中执行，或在普通终端执行。
- **期望响应**：不经 AI 工具调用，guard 不介入，命令按功能规格 §2.113.6、§2.113.7 执行。
- **副作用**：按命令写入配置。

#### EX-9.45：全局 CLI 已升级，项目内的 guard 还是旧版本
- **触发条件**：全局 CLI 升级到含 `layered` 命令的版本，项目尚未重新 `openlogos sync`。项目内的旧 guard 不认识这两条命令，按普通的独立 openlogos 调用放行，不弹出审批。
- **期望响应**：命令自身在写入前确认本项目的托管资产是当前版本（功能规格 §2.113.8A），不是时以 1 退出（`LAYERED_SYNC_REQUIRED`），提示在本项目执行 `openlogos sync`。sync 之后项目内的 guard 更新为认识这两条命令的版本，再次执行时按 Step 2～8 交宿主审批。
- **副作用**：sync 之前配置文件字节不变。这项检查只确认安装状态，不代替审批。

### 追溯

- 需求：AC-LAYERED-CMD-15、AC-LAYERED-CMD-16、AC-LAYERED-CMD-17、AC-LAYERED-CMD-19。
- 功能规格：§2.113.8、§2.113.8A、§2.113.9。
- 相关场景：S40（保护范围变更的宿主原生审批）、S43（部署审批类受限命令）、S46（人工验收记录命令受限及其在三个适配层的提前拒绝）。
- 测试：`core-S09-test-cases.md`（UT-S09-507～UT-S09-517）、`core-S08-test-cases.md`（UT-S08-97～UT-S08-100）。
