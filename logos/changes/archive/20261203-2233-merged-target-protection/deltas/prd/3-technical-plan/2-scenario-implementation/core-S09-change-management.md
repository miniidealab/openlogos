## ADDED — S09 合并目标漂移的拦截与自愈（merged-target-protection）

> 来源变更：merged-target-protection（openlogos #26；决策 C01～C10）。规则权威见功能规格 §2.123 与修改后的 §2.69.4.6；`spec/pretooluse-guard.md`「合并目标判定」；`spec/cli-json-output.md` 的 merge 与 `spec_amend` 合同。

### 场景目标

提案合并之后，AI 处置评审 finding 时要改规格。它应当只改 delta、由增量合并落盘；若直接改了主文档，guard 当场拒绝或事后报告；已经发生的漂移在不丢内容时自动采用，其余可以存补丁后按 delta 还原，流程不再停在「主文档漂移」。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 处置 finding，写 delta 或误写主文档 |
| G | guard（Claude Code `guard-check`；ZCode / Qoder / WorkBuddy `decideGuard`；Cursor 与 Bash 的事后报告） | 判定写入是否命中合并目标 |
| Host | 宿主（RunLogos driver 或用户） | 读 `status` 的 `spec_amend`，决定调用 merge |
| CLI | `openlogos merge` / `openlogos status` | 漂移分类、自动采用、`--restore-drift` |
| Apply | 落盘原语（`baseline-apply`） | 按预期前态写回，部分提交时恢复 |

### 前置条件

- 活跃提案已合并（`SPEC_MERGED` 含 `merge_baseline`），尚未归档。

### 成功后置条件

- 合并目标的主文档等于最后一次成功合并或修正的结果，合并记录（`after_sha256`、`after.git_blob`、delta 摘要）与之一致。
- 发生过的直接改动若未被采用，以补丁形式保存在提案目录并被修正记录引用。

### 时序图

```mermaid
sequenceDiagram
    participant AI as AI 代理
    participant G as guard
    participant Host as 宿主
    participant CLI as openlogos merge / status
    participant Apply as 落盘原语

    AI->>G: Step 1: Write 合并目标 spec/x.md
    G-->>AI: Step 2: 拒绝：改 deltas/spec/x.md，由增量合并落盘
    AI->>AI: Step 3: 改 deltas/spec/x.md
    Host->>CLI: Step 4: status --format json
    CLI->>CLI: Step 5: 漂移分类（基线 before + 当前 delta 重新合成）
    CLI-->>Host: Step 6: spec_amend：pending、blocked_reason、drift_adoptable、drift_blocked
    Host->>CLI: Step 7: merge（全部可采用或无漂移）
    CLI->>Apply: Step 8: 写回需要写入的目标
    Apply-->>CLI: Step 9: 提交成功
    CLI-->>Host: Step 10: amended；可采用的漂移计入 drift.adopted
    Host->>CLI: Step 11: merge --restore-drift（存在不可采用的漂移）
    CLI->>CLI: Step 12: 制作补丁、记下预期前态
    CLI->>Apply: Step 13: 以预期前态写回
    CLI-->>Host: Step 14: drift-restored；补丁路径与失效标记
```

### 步骤说明

1. **Step 1～2**：活跃提案存在 `SPEC_MERGED` 且未归档时，guard 对 Edit / Write / MultiEdit / NotebookEdit 写合并目标拒绝，提示按 delta 类别表反向映射得到的 delta 文件路径（如 `logos/resources/test/x.md` → `logos/changes/<slug>/deltas/test/x.md`）；写本提案 delta 与非合并目标照常。
2. **Step 3**：AI 改对应的 delta。
3. **Step 4～6**：status 与 merge 共用漂移分类：当前字节等于以「基线 before（首次 CREATE 为空前态）+ 当前 delta」重新合成的字节即可采用。全部可采用时 `blocked_reason: null`。
4. **Step 7～10**：不带选项的 merge 对可采用的漂移不写入、计入 `drift.adopted`，其余按增量修正写回，返回 `amended`；delta 摘要未变且无漂移时 `already-merged`、零写入。
5. **Step 11～14**：存在不可采用的漂移时，`--restore-drift` 先按版本保存补丁（`reviews/drift/<修正序号>/<目标路径>.<sha 前 12 位>.patch`），再以补丁时的 sha256 为预期前态写回（摘要已变写新合成结果，未变写合并后内容）；返回 `drift-restored`，验收标记按增量修正的规则失效。

### 异常与边界

#### EX-9.69：可采用的漂移
- **触发条件**：delta 已改，合并目标被直接改成与新合成结果逐字相同的内容。
- **期望响应**：`status` 投影 `blocked_reason: null`、该目标列入 `drift_adoptable`；普通 merge 返回 `amended`，该目标计入 `drift.adopted`。

#### EX-9.70：不可采用的漂移，不带选项
- **触发条件**：delta 已再次修改（当前摘要 ≠ 记录摘要），合并目标含 delta 之外的直接改动。
- **期望响应**：`status` 投影 `blocked_reason: "drift"`、该目标列入 `drift_blocked`；merge 以 `MERGE_AMEND_DRIFT` 拒绝、零副作用，message 提示 `--restore-drift`。

#### EX-9.71：delta 没变、只有主文档被改
- **触发条件**：delta 摘要等于记录摘要，合并目标被直接修改。
- **期望响应**：不带选项时 `already-merged`、零写入（`status` 列出 `drift_blocked`）；带 `--restore-drift` 时存补丁、写回合并后内容（来源顺序见功能规格 §2.123.5），返回 `drift-restored`；再带一次时零写入。

#### EX-9.72：同一目标两次还原
- **触发条件**：同一目标先后两次不同的直接改动，各自以 `--restore-drift` 还原。
- **期望响应**：两份补丁各自保存、互不覆盖，各自被对应的修正记录引用。

#### EX-9.73：补丁之后又被保存
- **触发条件**：制作补丁之后、写回准备之前，目标再次被保存。
- **期望响应**：零写入，新内容保留，返回 `MERGE_AMEND_DRIFT_CHANGED`。

#### EX-9.74：部分提交时后一个目标被改
- **触发条件**：A 已写入，B 提交前被外部保存；或自动采用的目标 C 在 B 写入之后、写合并记录之前被再次保存。
- **期望响应**：B（或 C）保留外部内容；A 仍等于本次写入时回滚；`SPEC_MERGED` 不写入，不发布与磁盘不符的采用记录；所有已写目标回到写入前时按备份恢复标记，否则标记失效；恢复失败的标记同样列为失效；`MERGE_AMEND_DRIFT_CHANGED` 以 `stage: "partial-commit"` 列出各类目标与失效标记。

#### EX-9.75：Bash 写入或 Cursor 编辑合并目标
- **触发条件**：经 Bash 或在 Cursor 中修改合并目标。
- **期望响应**：事后检查报告漂移的目标与处理办法，不撤销修改。

#### EX-9.76：没有 SPEC_MERGED、已归档或 SPEC_MERGED 不可解析
- **触发条件**：提案未合并、已归档，或 `SPEC_MERGED` 不可解析、没有 `merge_baseline`。
- **期望响应**：guard 的合并目标规则不生效；既有规则照常。
