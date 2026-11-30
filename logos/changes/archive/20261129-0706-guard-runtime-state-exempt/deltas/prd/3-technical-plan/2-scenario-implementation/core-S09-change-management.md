## ADDED — S09 guard 事后检查排除 OpenLogos 运行时目录（guard-runtime-state-exempt）

> 来源变更：guard-runtime-state-exempt（Team 需求 openlogos #10）。规则权威见功能规格 §2.115。本节补充「S09-F launched 无提案时 guard 按版本控制内容判定时序」中的事后检查；事前判定的步骤不变。

### 场景目标

后台 watcher 写 OpenLogos 运行时目录时，事后检查不把这些变化归到当时的命令头上，不给会破坏 watcher 的恢复建议；同期真正的越界写入照常报告。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| Agent | AI 代理 | 在 Claude Code 或 Cursor 中执行命令 |
| Host | 宿主 | Claude Code（PreToolUse / PostToolUse / Stop / SessionStart）或 Cursor（beforeShellExecution / afterShellExecution） |
| Engine | 事后检查引擎 | `plugin/bin/guard-post-check.cjs` 的项目内托管副本 |
| Watcher | archive-watch | Windows 上后台写 `logos/.runtime/archive-watch/v1/` |
| State | guard 状态 | `logos/.openlogos-runtime/` 下的执行记录、待报告项、去重表、溢出项 |

### 前置条件

- launched、无活跃提案的 git 项目，已 sync 到当前引擎。

### 时序图

```mermaid
sequenceDiagram
    participant Agent
    participant Host
    participant Engine
    participant Watcher
    participant State

    Agent->>Host: Step 1 执行命令
    Host->>Engine: Step 2 事前轻判后建立执行记录（snapshot）
    Engine->>Engine: Step 3 扫描受保护状态；筛去运行时状态（保护范围来源与 git 元数据除外）
    Engine->>State: 写入执行记录
    Watcher->>Watcher: Step 4 命令执行期间写入 logos/.runtime/…
    Host->>Engine: Step 5 命令结束（PostToolUse / afterShellExecution）
    Engine->>State: 读取执行记录（含升级前建立的未关闭记录）
    Engine->>Engine: Step 6 比对基线与当前状态的路径并集；筛去运行时状态
    Engine->>State: Step 7 只为其余受保护变化写待报告项
    Host->>Engine: Step 8 送达（PostToolUse / Stop / SessionStart / shell 结束）
    Engine->>State: 读取待报告项与溢出项；送达前筛去运行时状态
    Engine-->>Host: Step 9 报告其余受保护变化与 restore 建议
```

### 步骤说明

1. **Step 1～2**：Agent 执行命令；宿主照旧做事前轻判，放行后调用引擎建立执行记录。候选采集不变（事前目录归属判定照旧使用完整候选）。
2. **Step 3**：从扫描得到的受保护状态中筛去运行时状态，不为它们写快照条目；位于 `logos/.runtime/` 下的保护范围来源与 git 元数据照常纳入。
3. **Step 4**：命令执行期间 watcher 写入运行时目录。
4. **Step 5～6**：命令结束后比对执行前基线与当前状态的路径并集，筛去运行时状态；升级前建立、仍未关闭的执行记录同样处理。
5. **Step 7**：只为其余受保护变化写待报告项与去重表。
6. **Step 8～9**：送达时读取待报告项与溢出项，送达前筛去运行时状态（含升级前已在队列中的项），其余项与 `restore` 建议照常送达。

### 异常与边界

#### EX-9.46：只读命令期间 watcher 写入
- **处理**：不报告、不返回 blocking error、不给 `restore` 建议。

#### EX-9.47：同期改动了受保护文件
- **处理**：只报告受保护文件，`restore` 建议只针对它。

#### EX-9.48：命令本身写入 `logos/.runtime/`
- **处理**：经无法事前确定目标的写法时，事后检查不报告（已知限制）；可确定目标的 Bash 写入与文件工具写入由事前判定照旧处理。

#### EX-9.49：`logos/.runtime/` 下的保护范围来源变化
- **触发**：`core.excludesFile` 指向 `logos/.runtime/excludes`，或 `logos/.runtime/` 下有 `.gitignore`。
- **处理**：不按运行时状态筛去，照常报告并给出 `restore` 建议。

#### EX-9.50：`logos/.runtime` 被替换为文件或符号链接
- **处理**：仍按字面路径判定为运行时状态，不报告；符号链接指向的项目内其他路径按其自身路径照常判定。

#### EX-9.51：补查时发现运行时状态变化
- **处理**：PreToolUse 补查与 Stop 时的检查同样筛去，不写待报告项。

#### EX-9.52：升级前已排队的待报告项、溢出项与去重条目
- **处理**：送达前筛去运行时状态项并从队列移除，不产生新报告；同批普通项照常送达。去重表中的运行时状态条目在下一次持锁保存时清除，普通条目原样保留；若项目只剩旧去重条目、执行的是免快照的只读命令，事后检查在快速返回之前预检到这些条目，取锁清理后再返回；存活进程持锁超过最长等待（过期锁判定时限加常规等锁时限）时，状态锁合同优先，本次以 0 结束并在 stderr 说明延期，清除延至持锁方释放后的下一次持锁保存。持锁操作中 git 查询失败、取不到上下文时不做筛除，去重条目与含运行时目录路径的溢出文件原样保留，待之后取得上下文时再判定。

#### EX-9.53：升级前建立、仍未关闭的执行记录
- **处理**：比对时筛去其基线中的运行时状态路径；其余路径照常比对与报告。

#### EX-9.54：混合生命周期项目的事前目录归属
- **处理**：候选采集不排除运行时状态，目录归属判定的输入与结论与引入前相同。

#### EX-9.55：Cursor `afterShellExecution`
- **处理**：调用同一引擎，行为与 Claude Code 相同；`afterFileEdit` 不受影响。

#### EX-9.56：项目尚未 sync 到新引擎
- **处理**：旧的托管副本照旧误报；sync 之后，连同升级前已排队的项一起不再送达。

### 追溯

- 需求：AC-GUARD-RT-01～07。功能规格：§2.115。规范：`spec/pretooluse-guard.md`「OpenLogos 运行时状态的事后筛选（guard-runtime-state-exempt）」与修改后的「已知覆盖限制」。
- 测试：`core-S09-test-cases.md`「S09 guard 事后检查排除 OpenLogos 运行时目录测试（guard-runtime-state-exempt）」（UT-S09-518～528、ST-S09-221～222）。
