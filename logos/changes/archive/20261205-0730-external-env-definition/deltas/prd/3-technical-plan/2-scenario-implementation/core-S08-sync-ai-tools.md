## ADDED — 生成指令中的外部环境定义硬红线（external-env-definition）

> 来源变更：external-env-definition（功能规格 §2.130.3；决策 C02）。文案权威见 `spec/agents-md.md`「两档授权语义的『外部环境定义』硬红线条目（external-env-definition）」。本节只在 `init` / `sync` 生成的托管段硬红线列表末尾追加一条，其余生成逻辑不变。

### 场景目标

`openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md 告诉 AI：外部环境定义只能由派发部署任务的执行机提供，AI 在任何模式下都不得设置或提供它，也不得借它改变部署目标或绕过门禁。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| U | 用户 / RunLogos | 运行 `openlogos init` 或 `sync` |
| S | 指令生成 | 生成托管段（`cli/src/commands/init.ts`） |
| F | AGENTS.md / CLAUDE.md | 生成结果 |

### 前置条件

- 项目生命周期为 `launched` 或 `mixed`（`initial` 不生成两档授权语义段）。

### 成功后置条件

- 托管段「两档授权语义」的硬红线列表末尾、「等待人工验收」条目之后，含中文或英文的外部环境定义硬红线（按项目 locale）。
- 托管段其余文字与用户内容字节不变；重复 `sync` 零变化。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant S as 指令生成
    participant F as AGENTS.md / CLAUDE.md

    U->>S: Step 1: openlogos init / sync
    S->>S: Step 2: 按生命周期与 locale 组装两档授权语义段
    S->>S: Step 3: 在「等待人工验收」条目后追加外部环境定义硬红线
    S->>F: Step 4: 写入托管段，保留托管段外用户内容
    F-->>U: Step 5: 生成结果
```

### 步骤说明

1. **用户** 运行 `openlogos init` 或 `sync`。
2. **指令生成** 按生命周期与 locale 组装「两档授权语义」段；`initial` 不生成该段。
3. 在硬红线列表末尾、「等待人工验收」条目之后追加 `spec/agents-md.md` 规定的文案（zh / en 逐字）。
4. 写入托管段；托管段以外的用户内容字节保真。
5. 返回生成结果；再次 `sync` 时内容相同，零变化。

### 异常与边界

#### EX-52.1：`initial` 生命周期
- **触发条件**：项目生命周期为 `initial`。
- **期望响应**：不生成两档授权语义段，本条也不出现。
- **副作用**：无。

#### EX-52.2：既有托管段升级
- **触发条件**：已由旧版本生成托管段的项目执行新版本 `sync`。
- **期望响应**：只在硬红线列表末尾多出本条；其余托管文字与托管段外内容不变。
- **副作用**：AGENTS.md / CLAUDE.md 更新一次，之后重复 `sync` 零变化。

### 追溯

- 需求：AC-ENV-EXT-09。
- 规范：`spec/agents-md.md`「两档授权语义的『外部环境定义』硬红线条目」、`spec/change-management.md`「外部环境定义硬红线」。
- 测试：`core-S08-test-cases.md`「生成指令『外部环境定义』硬红线测试用例（external-env-definition）」。
