## ADDED — S35 声明了却没有 delta 的受影响场景（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（openlogos #22；决策 C03）。规则权威见功能规格 §2.121.7；verify 侧的同一来源判定见 `core-S13-verify-results.md`「S13 分层验收两档（layered-two-tier-scope）」。本节补充「S35 受影响场景声明与主链路小节的结构检查（layered-verification）」的 Step 3：声明可用时再比较声明的场景与本提案 delta 触及的场景。

### 场景目标

写规格的阶段就提醒作者：「受影响场景」段里声明了、却没有任何 delta 的场景，在验收时不会额外执行用例。作者据此只声明真正改动了规格或测试的场景。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| W | change-writer / 用户 | 运行 change-lint |
| L | `openlogos change-lint` | 检查并输出违规与警告 |
| D | 声明读取 | 与 verify 共用的可用性判定（§2.109.4） |
| T | delta 触及场景 | 与 verify 共用「逐份测试用例文档比较用例行」的规则（§2.109.5）；change-lint 在合并前用 L4 的合成后态与合成前字节判断 |

### 前置条件

- 存在活跃提案（或以 `--slug` 指定提案），「受影响场景」段可用（`assessment: assessed`）。

### 成功后置条件

- 声明了却没有 delta 的场景都以警告列出；违规与退出码不受影响。

### 时序图

```mermaid
sequenceDiagram
    participant W as change-writer
    participant L as change-lint
    participant D as 声明读取
    participant T as delta 触及场景

    W->>L: Step 1: openlogos change-lint [--format json]
    L->>D: Step 2: 读取「受影响场景」段
    D-->>L: Step 3: usable 与已识别场景
    L->>T: Step 4: 计算本提案 delta 触及的场景
    T-->>L: Step 5: 场景编号集合
    L-->>W: Step 6: 声明 − 触及 非空时给出警告 affected_scenarios_without_delta
```

### 步骤说明

1. **调用方** 运行 `openlogos change-lint`。
2. **change-lint** 读取声明；只有状态为 `usable` 时继续本节检查（其余状态按既有规则处理）。
3. 取声明中已识别的场景编号。
4. 计算本提案 delta 触及的场景：改了场景文档，或逐份测试用例文档比较前后的用例行有新增、修改或删除。首次合并前用 L4 已有的合成后态测试文档与合成前字节；`SPEC_MERGED` 之后用已合并的测试变更集；修正待应用时用合并基线叠加修正后 delta 的有效视图。三个阶段都按用例行比较，不采用 verify 在未合并时「有这份文档的 delta 即并入」的回退（功能规格 §2.121.7）。
5. 得到触及场景集合。
6. 声明的场景中不在触及集合内的，以警告 `affected_scenarios_without_delta` 列出（`scenarios` 为这些编号，字典序）。不计违规、不改退出码、不挡 merge。提示文字：「受影响场景声明中的 <编号> 没有本提案的 delta：完整档不会为它额外执行用例，简易档不评估受影响场景。只声明有 delta 的场景；确实受波及而没有改动规格或测试时，补对应的 delta，或声明 `shared_change: true`」。

### 异常与边界

#### EX-35T.5：声明的场景都有 delta
- **触发条件**：声明的每个场景都被本提案 delta 触及。
- **期望响应**：不给出该警告。
- **副作用**：无。

#### EX-35T.6：声明不可用
- **触发条件**：缺段、`invalid`、`unknown`、`scenario_unknown`。
- **期望响应**：按既有规则给出违规或警告，不给出 `affected_scenarios_without_delta`。
- **副作用**：无。

#### EX-35T.7：只改了测试用例文档的非用例内容
- **触发条件**：声明 S02，本提案对 `core-S02-test-cases.md` 的 delta 只改了主链路小节或覆盖说明（不改用例）。
- **期望响应**：S02 不算 delta 触及（与 verify 的既有判定一致），给出该警告。
- **副作用**：无。

### 追溯

- 需求：AC-LAYERED-TWO-TIER-10。
- 功能规格：§2.121.7。
- 测试：`core-S35-test-cases.md`「S35 声明了却没有 delta 的受影响场景测试（layered-two-tier-scope）」。
