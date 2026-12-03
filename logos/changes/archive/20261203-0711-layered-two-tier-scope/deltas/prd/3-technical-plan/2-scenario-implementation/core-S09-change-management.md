## ADDED — S09 分层验收开关两档（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（openlogos #22；决策 C01）。规则权威见功能规格 §2.121.5、§2.121.8，`spec/pretooluse-guard.md`「分层验收开关的档位参数」，`spec/agents-md.md`「分层验收开关的生成指令：简易档」。
>
> **与既有小节的关系**：「S09 分层验收开关的档位参数（layered-lite-tier）」中涉及 `--proposal-only` 的内容——Step 3 的第二种提示、Step 5 的第三种目标档位、Step 6「目标为只跑本提案用例时主链路两项是提示」、Step 8 写入 `proposal_only: true`、EX-9.59～EX-9.62——自 0.16.40 起以本节为准。受限类别、识别范围、各宿主的处理、EX-9.57、EX-9.63～EX-9.65 中不涉及 `proposal_only` 的部分都不变。

### 场景目标

分层验收只有两个档位，开关命令也只有两种形态：`openlogos layered enable`（完整档）与 `openlogos layered enable --lite`（简易档）。用户在宿主界面确认时看到的是这两档的真实范围：简易档只执行本提案用例与主链路用例。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 在会话中发起 Bash |
| G | guard（`plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs`；qoder / workbuddy / zcode 适配层） | 事前判定；按命令中是否有 `--lite` 选择审批提示 |
| H | 宿主（Claude Code、Cursor） | 对这一次调用弹出原生审批 |
| U | 用户 | 批准或拒绝；或在终端自行执行 |
| CLI | `openlogos layered enable [--lite]` | 获准后执行：按目标档位自检，写 `enabled`、`tier`，删除残留的 `proposal_only` |
| Check | 开启前自检（`layered-check`） | 主链路两项恒为阻塞项 |

### 前置条件

- 项目已初始化并已 sync（项目内的 guard 是当前版本）。

### 成功后置条件

- 配置中的 `enabled`、`tier` 与本次请求的目标档位一致；残留的 `proposal_only` 键已删除；其他键不变。
- 带 `--proposal-only` 的命令没有写入任何文件。

### 时序图

```mermaid
sequenceDiagram
    participant AI as AI 代理
    participant G as guard
    participant H as 宿主
    participant U as 用户
    participant CLI as openlogos layered enable
    participant Check as 开启前自检

    AI->>G: Step 1: Bash「openlogos layered enable [--lite]」
    G->>G: Step 2: 识别受限类别 layered-enable
    G->>G: Step 3: 按命令中的 --lite 选择审批提示
    G->>H: Step 4: 交宿主原生审批
    H->>U: Step 5: 弹窗
    U-->>H: Step 6: 批准
    H->>CLI: Step 7: 执行命令
    CLI->>CLI: Step 8: 解析参数；--proposal-only 为用法错误
    CLI->>Check: Step 9: 自检（主链路两项为阻塞项）
    CLI->>CLI: Step 10: 写 enabled、tier，删除残留的 proposal_only
    CLI-->>AI: Step 11: 输出档位、原档位与提示
```

### 步骤说明

1. **AI** 发起 `openlogos layered enable` 或 `openlogos layered enable --lite`（Step 1）。
2. **guard** 识别为 `layered-enable`（Step 2）；按命令文本中是否有独立的 `--lite` 选择提示（Step 3）：
   - 有 `--lite`：「该命令会开启分层验收的简易档（提案级验收将只执行本提案用例与主链路用例，不评估受影响场景；全量回归须在发布前用 openlogos verify --release 完成）」；
   - 没有 `--lite`：既有文字不变。
   - 命令中出现 `--proposal-only` 时不再有单独的提示，按有无 `--lite` 选择，由 CLI 报告用法错误。
3. 能审批的宿主弹出审批，用户批准后执行（Step 4～7）；其余形态与宿主按既有规则阻断或拒绝。
4. CLI 解析参数（Step 8）：不带参数为完整档，`--lite` 为简易档；`--proposal-only` 出现在任何 `openlogos layered` 子命令上都是用法错误，以 1 退出、不写文件，错误信息说明该参数已删除。
5. 自检（Step 9）：主链路小节写错与超限在两个档位下都是阻塞项。
6. 写入（Step 10）：`enabled: true`；简易档写 `tier: "lite"`；完整档时已有的 `tier` 键写为 `"full"`、没有该键则不创建；两种情形都删除残留的 `proposal_only` 键。配置已是目标且没有残留键时不写文件。
7. 输出（Step 11）沿用既有字段；`proposal_only` 与 `previous_proposal_only` 保留，前者恒为 `false`。

### 生成指令

`openlogos init` / `sync` 生成的简易档一段改写为：简易档用 `openlogos layered enable --lite`，提案级验收只执行本提案用例与主链路用例；完整档另执行有 delta 的受影响场景；不再出现 `--proposal-only`。权威文案见 `spec/agents-md.md`。

### 异常与边界

#### EX-9.66：带 `--proposal-only` 的开关命令
- **触发条件**：`openlogos layered enable --lite --proposal-only`、`openlogos layered enable --proposal-only`，或 `status` / `disable` 带该参数。
- **期望响应**：guard 照常按受限类别处理（有 `--lite` 时给简易档提示）；获准执行后 CLI 以用法错误退出（1），错误信息说明 `--proposal-only` 已删除，并指出简易档用 `--lite`。
- **副作用**：不写任何文件。

#### EX-9.67：配置残留 `proposal_only` 时开启简易档
- **触发条件**：配置为 `{enabled: true, tier: "lite", proposal_only: true}`，执行 `openlogos layered enable --lite`。
- **期望响应**：以 0 退出，`changed: true`，删除 `proposal_only` 键。
- **副作用**：只删除该键，其他键及其顺序与取值不变。

#### EX-9.68：配置残留 `proposal_only` 时查看状态
- **触发条件**：配置中有 `proposal_only: true`，执行 `openlogos layered status`。
- **期望响应**：`config.proposal_only` 为 `false`；`warnings` 含 `layered_proposal_only_ignored`，写明实际档位；主链路两项按阻塞项列出。
- **副作用**：无。

### 追溯

- 需求：AC-LAYERED-TWO-TIER-05、06、11。
- 功能规格：§2.121.5、§2.121.8。
- 测试：`core-S09-test-cases.md`「S09 分层验收开关两档测试（layered-two-tier-scope）」。
