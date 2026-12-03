## ADDED — S32 两档下切片 checkpoint 的基线部分（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（openlogos #22；决策 C01、C03）。规则权威见功能规格 §2.121.4。本节修改「S32 分层开启时切片 checkpoint 的基线部分（layered-verification）」Step 3 中三层集合计算返回的基线部分；EX-32.35 中「按模块扩大」的描述已由 layered-decl-fail-and-flow-timeline 取代，本节不再沿用。其余步骤与 EX-32.33、EX-32.34、EX-32.36、EX-32.37 不变。

### 场景目标

切片 checkpoint 的基线部分与 final 使用同一档位的提案集合：简易档只回归主链路用例，完整档回归有 delta 的受影响场景与主链路用例。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| V | `openlogos verify` | slice-checkpoint 模式 |
| S | 切片状态派生 | 计算本次 eligible 与 pending |
| L | 三层集合计算 | 按档位返回 P（含基线部分） |

### 前置条件

- 分层验收已开启，活跃提案有有效的切片清单，冻结的 `verify_scope` 为 `baseline`。

### 成功后置条件

- 本次 eligible =（本档位 P 去掉本提案用例，再去掉 pending）∪ 已确认切片的 owned ∪ 本片的 owned。

### 时序图

```mermaid
sequenceDiagram
    participant V as openlogos verify
    participant S as 切片状态派生
    participant L as 三层集合计算

    V->>S: Step 1: 派生本次 checkpoint 的集合
    S->>L: Step 2: 请求本档位的 P
    alt 简易档
        L-->>S: Step 3a: C ∪ MP（不评估受影响场景）
    else 完整档
        L-->>S: Step 3b: C ∪ A′ ∪ MP（A′ 只含有 delta 与共享路径覆盖的场景）
    end
    S-->>V: Step 4: 基线部分 = P 去掉本提案用例与 pending；并上 owned
    V->>V: Step 5: 注入 ELIGIBLE 与 SLICE_SCOPE，执行并判定 checkpoint
```

### 步骤说明

1. **verify** 进入 slice-checkpoint 模式，请求切片状态派生。
2. **切片状态派生** 向三层集合计算请求本档位的提案集合 P。
3. **三层集合计算** 按档位返回：简易档 C ∪ MP；完整档 C ∪ A′ ∪ MP；扩大到全量时为全部自动化用例（与此前相同）。
4. **切片状态派生** 从 P 中去掉本提案用例得到基线部分，再去掉 pending，并上已确认切片与本片的 owned。
5. **verify** 照既有规则注入、执行、判定并记录 checkpoint。

### 异常与边界

#### EX-32.43：简易档的基线部分
- **触发条件**：简易档，`verify_scope` 为 `baseline`。
- **期望响应**：基线部分恰为主链路用例；delta 触及场景中的其他既有用例不在 eligible 中、不被执行。
- **副作用**：无。

#### EX-32.44：完整档、只来自声明的场景
- **触发条件**：完整档，声明的场景没有 delta。
- **期望响应**：该场景的用例不进入基线部分（其中的主链路用例经 MP 照常进入）。
- **副作用**：无。

### 追溯

- 需求：AC-LAYERED-TWO-TIER-07。
- 功能规格：§2.121.4。
- 测试：`core-S32-test-cases.md`「S32 两档下切片 checkpoint 的基线部分测试（layered-two-tier-scope）」。
