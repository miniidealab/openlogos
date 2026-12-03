## ADDED — S13 分层验收两档（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（openlogos #22；决策 C01～C03）。规则权威见功能规格 §2.121。
>
> **与既有小节的关系**：「S13 分层验收：提案级三层集合」中「声明的场景并入受影响场景」、「S13 分层验收简易档」中「简易档的集合与完整档相同」「只跑本提案用例」、「S13 分层验收：声明不可用与提案起点不可用判失败」中「两个档位相同」的结论，自 0.16.40 起以本节为准。没有活跃提案、主链路、空集合、收窄通道、发布级验收、完整档的两种判失败都不变。

### 场景目标

分层验收只有两个档位：简易档的提案级验收只执行本提案用例与主链路用例；完整档另执行有 delta 的受影响场景。只在声明里写了、却没有任何 delta 的场景不拖长验收。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| User | 用户、CI 或 AI 代理 | 发起 `openlogos verify`、`openlogos layered status` |
| Verify | `openlogos verify` | 提案级验收（final 与切片 checkpoint） |
| Config | `normalizeLayeredConfig` | 读出 `tier`；残留的 `proposal_only` 只产生警告 |
| Plan | 三层集合计算 | 按档位算出 P 与执行前原因（verify、切片状态派生与集合预览共用） |
| Scope | 按模块限定范围（§2.96） | 只决定 `data.scope`、命令组与 owned checkpoint 的范围内用例 |
| Runner | 项目的测试入口 | 收到清单后只执行清单内的用例 |
| Report | 验收报告与 JSON 输出 | 写明本档位的范围 |

### 前置条件

- 项目已初始化，分层验收已开启，有活跃提案，命令在项目根执行。

### 成功后置条件

- 简易档：执行的用例恰为本提案用例与主链路用例；声明与提案起点不影响结论。
- 完整档：执行的用例为本提案用例、有 delta 的场景（及共享路径覆盖的场景）的全部自动化用例与主链路用例；只来自声明的场景没有额外纳入用例。
- 报告与 JSON 如实写明本档位的范围。

### 时序图

```mermaid
sequenceDiagram
    participant User
    participant Verify
    participant Config
    participant Scope
    participant Plan
    participant Runner
    participant Report

    User->>Verify: Step 1 openlogos verify
    Verify->>Config: Step 2 读取 tier（残留 proposal_only 记警告）
    Verify->>Scope: Step 3 按模块限定范围（按 §2.96.2 的既有顺序）
    Verify->>Plan: Step 4 计算三层集合
    alt 简易档
        Plan-->>Verify: Step 5 P = C ∪ MP；受影响场景为空，声明 not_evaluated
    else 完整档
        Plan-->>Verify: Step 6 P = C ∪ A′ ∪ MP；只来自声明的场景列出、不纳入
    end
    Verify->>Verify: Step 7 环境预检与执行前原因
    Verify->>Runner: Step 8 注入清单并执行
    Runner-->>Verify: 结果
    Verify->>Report: Step 9 门禁判定，报告写明本档位的范围
```

### 步骤说明

1. 用户、宿主或 CI 在分层开启的项目中发起 `openlogos verify`（或切片 checkpoint）；`layered status` 的 `plan` 走同一份计算，以 guard 的 `activeChange` 取活跃提案名。
2. 读出 `tier`（缺省 `full`）。配置中残留 `proposal_only` 时不生效，记警告 `layered_proposal_only_ignored`，写明实际档位。
3. 按模块限定范围按 §2.96.2 的既有顺序计算：`--all` 直接取全部模块；多模块且有模块声明 `paths` 时读取提案起点、不可用时回落；否则未启用。它不改变分层选集。
4. 三层集合计算按档位取输入。
5. 简易档：只读 C 与 MP，不读声明、不计算提案起点与改动文件；P = C ∪ MP；`layers.affected` 为空，`layers.declaration.status` 为 `not_evaluated`。
6. 完整档：照旧读取声明、起点与改动文件；声明或起点不可用时按 §2.120 判失败；否则 A′ 只取 `sources` 含 `delta` 或 `shared_path` 的场景，只来自声明的场景列出但不纳入。
7. 环境预检照旧；执行前原因：简易档只剩 `test_change_set_invalid`、主链路结构、主链路超限、空集合；完整档另有起点、声明两项。
8. 没有执行前原因时注入清单并执行预跑命令。
9. 核对结果并判定门禁；报告的「验收范围」写明：简易档「简易档不评估受影响场景，相关场景由完整档或发布级验收覆盖」；完整档单列只来自声明的场景「该声明未额外纳入用例」。

### 异常与边界

#### EX-13.179：简易档、声明写坏或提案起点不可用
- 不判 `layered_declaration_unusable` 与 `layered_base_ref_unavailable`；执行集合与声明可用、起点可用时相同；没有 `layers.base_ref`、`layers.shared_paths`。

#### EX-13.180：简易档、声明 `shared_change: true`
- 不扩大到全量，集合仍为 C ∪ MP。需要全量时改用完整档或执行发布级验收。

#### EX-13.181：完整档、只来自声明的场景含主链路用例
- 该主链路用例经 MP 照常执行，同场景的其余既有用例不执行；报告写「该声明未额外纳入用例」。

#### EX-13.182：完整档、共享路径覆盖的场景没有 delta
- 改动命中项目在 `shared_paths` 中配置的路径时，覆盖场景整场执行（用户确认的唯一例外）。

#### EX-13.183：配置残留 `proposal_only: true`
- 执行集合只由 `tier` 决定；给出警告 `layered_proposal_only_ignored` 并写明实际档位。`tier: "full"` 或缺省时为完整档。

#### EX-13.184：简易档与按模块限定范围并存
- 多模块且有模块声明 `paths`、起点缺失时，模块范围回落 `fallback-full`，简易档集合不变、不判失败；显式 `--all` 时 `data.scope.mode` 为 `all`、不读起点；单模块配置了 `verify.modules.core` 时不读起点、没有 `data.scope`。

#### EX-13.185：简易档、本提案没有用例且没有主链路用例
- 集合为空，按 §2.118.4 判 `layered_set_empty`。

### 追溯

- 需求：AC-LAYERED-TWO-TIER-01～09；功能规格：§2.121。
- 测试：`core-S13-test-cases.md`「S13 分层验收两档测试（layered-two-tier-scope）」。
