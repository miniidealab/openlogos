## ADDED — S09 分层验收开关的档位参数（layered-lite-tier）

> 来源变更：layered-lite-tier（openlogos #15；决策 C01、C02；评审 proposal-r1 F4）。规则权威见功能规格 §2.113.6、§2.118.6、§2.118.10，`spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」，`spec/agents-md.md`「分层验收开关的生成指令」。本节修改「S09 分层验收开关命令受限（layered-status-enable）」。
>
> **与既有小节的关系**：受限类别、识别范围、判定位置、各宿主的处理、EX-9.37～EX-9.45 都不变。变化只有四处：`enable` 接受 `--lite`、`--proposal-only` 两个参数；写入的字段由一个变为至多三个；开启前自检按本次请求的目标档位判断主链路两项；Step 3a 的审批提示按档位区分。既有小节「参与者」表中 CLI 一行「只写 `verify.layered.enabled`」对 `enable` 以本节为准。

### 场景目标

开启简易档是比开启完整档更大的范围收窄：声明没写好也不再扩大，带 `--proposal-only` 时连受影响场景与主链路都不跑。用户在宿主界面确认的那一刻，要看得到本次开启的是哪个档位、会少跑什么；开启前的自检不应要求用户先修好一个本档位用不上的主链路小节。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 在会话中发起 Bash |
| G | guard（`plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs`；qoder / workbuddy / zcode 适配层） | 事前判定；按命令中的档位参数选择审批提示 |
| H | 宿主（Claude Code、Cursor） | 对这一次调用弹出原生审批 |
| U | 用户 | 批准或拒绝；或在终端自行执行 |
| CLI | `openlogos layered enable [--lite [--proposal-only]]` | 获准后执行：按目标档位自检，写 `enabled`、`tier`、`proposal_only` |
| Check | 开启前自检（`layered-check`） | 给出就绪问题清单；主链路两项的级别随档位变化 |

### 前置条件

- 项目已初始化并已 sync（项目内的 guard 是当前版本）。生命周期与有无活跃提案都不影响结论。

### 成功后置条件

- 命令只在用户经宿主审批批准、或用户自己在终端执行时运行；用户批准时看到的提示与命令将写入的档位一致。
- 配置中的 `enabled`、`tier`、`proposal_only` 与本次请求的目标档位一致；其他键不变。
- 被阻断、被拒绝或自检不通过时，配置文件字节不变。

### 时序图

```mermaid
sequenceDiagram
    participant AI as AI 代理
    participant G as guard
    participant H as 宿主
    participant U as 用户
    participant CLI as openlogos layered enable
    participant Check as 开启前自检

    AI->>G: Step 1: Bash「openlogos layered enable --lite [--proposal-only]」
    G->>G: Step 2: 识别受限类别 layered-enable（参数不改变类别）
    G->>G: Step 3: 按命令中的 --lite、--proposal-only 选择审批提示
    alt Claude Code / Cursor，独立形态，宿主能保证弹出审批
        G->>H: Step 4a: 交宿主原生审批，提示写明档位与少跑的范围
        H->>U: Step 5: 弹窗
        U-->>H: Step 6: 批准
        H->>CLI: Step 7: 执行命令
        CLI->>CLI: Step 8: 解析参数，确定目标档位
        CLI->>Check: Step 9: 按目标档位自检
        alt 有阻塞项
            Check-->>CLI: 阻塞项清单
            CLI-->>AI: Step 10a: LAYERED_NOT_READY，不写文件
        else 没有阻塞项
            Check-->>CLI: 提示清单
            CLI->>CLI: Step 10b: 写 enabled、tier、proposal_only
            CLI-->>AI: Step 11: 输出档位、原档位与提示
        end
    else 其余形态与宿主
        G-->>AI: Step 4b: 按既有规则阻断或拒绝
    end
```

### 步骤说明

1. **AI** 发起带档位参数的 `openlogos layered enable`（Step 1）。
2. **guard** 仍把它识别为 `layered-enable`（Step 2）：任何参数形态都属于这一类别，独立调用、复合形态、内嵌形态与权限模式的判定都与既有小节相同。
3. guard 按命令文本中是否出现独立的 `--lite`、`--proposal-only` 参数选择审批提示（Step 3），与参数顺序无关：
   - `--lite`：「该命令会开启分层验收的简易档（提案级验收将只执行本提案、已识别受影响场景与主链路用例；受影响场景声明缺失或无效时不再扩大范围，全量回归须在发布前用 openlogos verify --release 完成）」；
   - `--lite --proposal-only`：「该命令会开启分层验收的简易档并只跑本提案用例（提案级验收将只执行本提案用例，不含受影响场景与主链路用例，全量回归须在发布前用 openlogos verify --release 完成）」；
   - 不带 `--lite`：既有文字不变（含只带 `--proposal-only` 的形态，EX-9.59）。
4. 能审批的宿主弹出审批（Step 4a～6）；其余形态与宿主按既有规则阻断或拒绝（Step 4b）。
5. 用户批准后宿主执行命令（Step 7）。CLI 解析参数，确定目标档位（Step 8）：不带参数为完整档；`--lite` 为简易档；`--lite --proposal-only` 为简易档且只跑本提案用例。
6. CLI 先做既有的前两项前置检查（配置可读、托管资产为当前版本），再按**目标档位**做自检（Step 9）：目标为只跑本提案用例时，主链路小节写错与超限是提示；其他目标档位下是阻塞项。
7. 有阻塞项时以 1 退出（`LAYERED_NOT_READY`），不写文件（Step 10a）。
8. 没有阻塞项时写入（Step 10b）：`enabled: true`；目标为简易档时 `tier: "lite"`，目标为完整档时已有的 `tier` 键写为 `"full"`、没有该键则不创建；目标为只跑本提案用例时 `proposal_only: true`，否则移除 `proposal_only`。配置已是目标时不写文件。
9. 输出给出写入后的档位、写入前的原值与提示（Step 11）；`runner_must_select_files` 在每次写入成功时给出。
10. `disable` 的流程不变：只写 `enabled: false`，保留 `tier` 与 `proposal_only`。

### 生成指令

`openlogos init` / `sync` 生成的「分层验收开关」一段补充：简易档用 `openlogos layered enable --lite`，只跑本提案用例再加 `--proposal-only`；这两条命令与 `openlogos layered enable` / `disable` 受同样的限制——在 Claude Code 与 Cursor 中由宿主弹出原生审批，在其他宿主中 AI 不得执行。权威文案见 `spec/agents-md.md`。三种生命周期视图都生成，只出现一次，重复 sync 零变化。

### 异常与边界

#### EX-9.57：不能审批的宿主与不能保证审批的形态
- **触发条件**：qoder、workbuddy、zcode 中执行带 `--lite` 或 `--proposal-only` 的 `openlogos layered enable`；或 Claude Code 中以复合、内嵌形态或不会弹出审批的权限模式执行。
- **期望响应**：与不带参数时相同——适配层在任何提前放行之前拒绝；Claude Code 阻断并提示用户在终端执行。新参数不构成放行理由。
- **副作用**：命令不执行，配置文件不变。

#### EX-9.58：参数顺序与其他参数
- **触发条件**：`openlogos layered enable --proposal-only --lite`、`openlogos layered enable --format json --lite`。
- **期望响应**：guard 按出现的参数选择提示，与顺序无关；CLI 按同一目标档位写入。
- **副作用**：按命令写入配置。

#### EX-9.59：`--proposal-only` 不带 `--lite`
- **触发条件**：`openlogos layered enable --proposal-only`。
- **期望响应**：guard 按不带 `--lite` 的既有提示交审批；CLI 把它判为用法错误，把用法写到标准错误并以 1 退出。`status`、`disable` 带这两个参数同样是用法错误。
- **副作用**：不写任何文件。

#### EX-9.60：主链路超限的项目开启只跑本提案用例
- **触发条件**：主链路用例条数超过上限（或主链路小节写错），执行 `openlogos layered enable --lite --proposal-only`。
- **期望响应**：开启成功；主链路问题列在输出的 `notices` 中。
- **副作用**：写入 `enabled: true`、`tier: "lite"`、`proposal_only: true`。

#### EX-9.61：从只跑本提案用例改回带主链路的档位
- **触发条件**：EX-9.60 之后主链路问题仍在，执行 `openlogos layered enable --lite` 或 `openlogos layered enable`。
- **期望响应**：以 1 退出（`LAYERED_NOT_READY`），列出主链路阻塞项并提示修复。
- **副作用**：配置文件字节不变，仍为只跑本提案用例。

#### EX-9.62：`layered status` 按实际档位给出主链路两项
- **触发条件**：同一个主链路超限的项目，配置分别为只跑本提案用例与其他档位时执行 `openlogos layered status`。
- **期望响应**：前者主链路两项为提示，`readiness.ready` 为 `true`；后者为阻塞项，`ready` 为 `false`。未开启的项目同样按配置中保留的档位判断。
- **副作用**：无。

#### EX-9.63：只改档位
- **触发条件**：已开启完整档的项目执行 `openlogos layered enable --lite`；或已开启简易档的项目执行不带参数的 `openlogos layered enable`。
- **期望响应**：写入新档位，`changed: true`，输出原档位；后者把已有的 `tier` 键写回 `"full"` 并移除 `proposal_only`。
- **副作用**：只改 `tier`、`proposal_only`，其他键不变。

#### EX-9.64：配置已是目标档位
- **触发条件**：配置已与本次请求的目标档位一致（含已开启、没有 `tier` 字段的项目执行不带参数的 `enable`）。
- **期望响应**：前置检查通过后以 0 退出，`changed: false`，不写文件。未开启、没有 `tier` 字段的项目执行不带参数的 `enable` 时只写 `enabled`，同样不创建 `tier` 键。
- **副作用**：配置文件字节与修改时间不变。

#### EX-9.65：关闭后再开启
- **触发条件**：简易档项目执行 `openlogos layered disable`，之后执行不带参数的 `openlogos layered enable`。
- **期望响应**：`disable` 保留 `tier` 与 `proposal_only`；不带参数的 `enable` 写回完整档并移除 `proposal_only`。要恢复简易档须重新带 `--lite`。
- **副作用**：按命令写入配置。

### 追溯

- 需求：AC-LAYERED-LITE-02、AC-LAYERED-LITE-09、AC-LAYERED-LITE-14、AC-LAYERED-LITE-15。
- 功能规格：§2.113.1、§2.113.6、§2.118.6、§2.118.10。
- 相关场景：S13「S13 分层验收简易档：提案级集合、空集合与全量回归提醒（layered-lite-tier）」；S08（生成指令）。
- 测试：`core-S09-test-cases.md`「S09 分层验收开关的档位参数测试（layered-lite-tier）」（UT-S09-529～541）。
