## ADDED — S11 status 的全量回归提醒（layered-lite-tier）

> 来源变更：layered-lite-tier（openlogos #15；决策 C01；评审 proposal-r1 F5、proposal-r2 F5）。规则权威见功能规格 §2.118.8；JSON 契约见 `spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」。同一份计算也供提案级 verify 与 `openlogos layered status` 使用，见 `core-S13-verify-results.md`「S13 分层验收简易档：提案级集合、空集合与全量回归提醒（layered-lite-tier）」。

### 场景目标

提案验收变窄以后，全量回归要靠发布前的发布级验收。`openlogos status` 是用户最常看的入口：分层开启时，它直接说明当前代码线上还有几个提案没有被发布级通过覆盖、依据的是哪个发布级提交，提醒用户发布前执行 `openlogos verify --release`。提醒只读、只展示，不改变 status 的其他内容与退出码。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| U | 用户、宿主或 AI 代理 | 执行 `openlogos status [--format json]` |
| CLI | `openlogos status` | `cli/src/commands/status.ts`；调用全量回归提醒的计算 |
| Config | `logos/logos.config.json` | `verify.layered.enabled` |
| History | 验收历史中央索引 | 提案级与发布级记录 |
| Git | 本地 git | 当前 HEAD 与提交的祖先关系（只读本地） |

### 前置条件

- 项目已初始化，命令在项目根执行。
- 分层验收已开启（任一档位）时才给出提醒。

### 成功后置条件

- 分层开启：输出含全量回归提醒，取值与同一时刻 `openlogos layered status` 的相同。
- 分层未开启：输出与引入前相同，没有提醒的字段与文字。
- status 执行前后，配置、验收历史与 git 对象库字节零变化。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户或宿主
    participant CLI as openlogos status
    participant Config as logos.config.json
    participant History as 验收历史
    participant Git as 本地 git

    U->>CLI: Step 1: openlogos status [--format json]
    CLI->>Config: Step 2: 读取 verify.layered.enabled
    alt 分层未开启
        CLI-->>U: Step 3a: 既有输出，不含提醒
    else 分层开启
        CLI->>Git: Step 3b: 读取当前 HEAD
        CLI->>History: Step 4: 读取全部验收记录
        CLI->>Git: Step 5: 判断各记录提交与 HEAD、依据记录的祖先关系
        CLI->>CLI: Step 6: 选依据记录，逐提案归类
        CLI-->>U: Step 7: 既有输出 + 全量回归提醒
    end
```

### 步骤说明

1. 用户或宿主执行 `openlogos status`（文本或 JSON）。
2. CLI 读取 `verify.layered.enabled` 的生效值。
3. 未开启时输出与引入前相同（Step 3a）。开启时读取当前 HEAD（Step 3b）；不是 git 仓库或 HEAD 不能解析时不给计数，直接到 Step 7 并写明原因（EX-11.29）。
4. 读取验收历史中央索引的全部记录；损坏的记录按既有规则跳过。
5. 经只读本地的 git 调用判断祖先关系；同一提交只判断一次；本地没有的提交对象按「不在当前代码线上」处理。
6. 按功能规格 §2.118.8 计算：选出当前平台、当前代码线上最新的有效发布级通过记录作为依据；对每个提案先筛出当前代码线上的提案级通过记录、再取最近一次，归为已覆盖、未覆盖或不在当前代码线上。
7. 输出既有内容，另加全量回归提醒：JSON 的 `data.release_debt`、`data.release_debt_reason`；文本输出一行，写明未覆盖的提案数与名称、依据的发布级提交与平台，并提示执行 `openlogos verify --release`。

### 异常与边界

#### EX-11.27：分层未开启
- **触发条件**：`verify.layered.enabled` 为 `false` 或缺省。
- **期望响应**：JSON 没有 `release_debt`、`release_debt_reason` 两个字段，文本没有提醒一行；其余输出与引入前相同。
- **副作用**：不读取验收历史用于提醒，不调用 git 判断祖先关系。

#### EX-11.28：当前代码线在本平台没有发布级通过记录
- **触发条件**：分层开启，历史中没有满足条件的发布级记录（从未做过、只在其他平台或其他分支做过、最近一次为 FAIL）。
- **期望响应**：`release_commit` 为 null；当前代码线上有过提案级通过的提案全部计入未覆盖；文字说明当前代码线在本平台尚无发布级通过记录。
- **副作用**：无。

#### EX-11.29：不是 git 仓库或祖先关系无法判断
- **触发条件**：项目不是 git 仓库、HEAD 不能解析为提交，或判断祖先关系的 git 调用失败、超时。
- **期望响应**：`release_debt` 为 null，`release_debt_reason` 为 `not_git_repository` 或 `ancestry_unavailable`；文本写明无法计算及原因。status 的其他内容与退出码不受影响。
- **副作用**：无。

#### EX-11.30：没有未覆盖的提案
- **触发条件**：当前代码线上的提案都已被依据记录覆盖，或历史中没有任何提案级通过记录。
- **期望响应**：`count` 为 0、`slugs` 为空数组；文本写明当前代码线上的提案都已被发布级验收覆盖。
- **副作用**：无。

#### EX-11.31：只读不变量
- **触发条件**：任意状态下执行 status。
- **期望响应**：不写配置、验收历史、提案标记与任何文件；git 调用只读本地，不从远端取回对象。
- **副作用**：无。

### 追溯

- 需求：AC-LAYERED-LITE-12、AC-LAYERED-LITE-13。
- 功能规格：§2.118.8、§2.118.9。
- 规范：`spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」。
- 测试：`core-S11-test-cases.md`「S11 status 全量回归提醒测试（layered-lite-tier）」（UT-S11-116～120、ST-S11-55）。
