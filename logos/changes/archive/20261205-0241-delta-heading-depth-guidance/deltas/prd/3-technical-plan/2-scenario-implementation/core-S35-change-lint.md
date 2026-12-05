## ADDED — S35 正文标题重定位越界（delta-heading-depth-guidance）

> 来源变更：delta-heading-depth-guidance（openlogos #35、#36；决策 C02、C03）。规则权威见功能规格 §2.129；机器契约见 `spec/cli-json-output.md`「change-lint 正文标题重定位越界（L4，delta-heading-depth-guidance）」。本节补充 L4「`ADDED` 锚合成后唯一性」前移点：同一进入条件下，正文标题重定位越界报 `delta_heading_too_deep`，不再以未捕获异常退出。

### 场景目标

章节 delta 的正文标题按重定位规则下沉后超过 H6 时，作者在 change-lint 里拿到一条可原地修复的普通违规（exit 2、success envelope），写明越界的段、标题与级别，并给出照着改就能通过的改法；merge 以同一结论拒绝。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| W | change-writer / 用户 | 运行 change-lint，按违规修改 delta |
| L | `openlogos change-lint` | L4 判定，输出违规 |
| P | 逐目标前态 | 未合并取磁盘事实；待应用修正取合并基线；其余已合并状态冻结 |
| C | 章节合成 `composeSections` | 与 merge 共用；越界时返回结构化失败 |
| M | `openlogos merge` | 准入判定等于 change-lint 的完整结论 |

### 前置条件

- 存在活跃提案（或以 `--slug` 指定提案），提案含目标为 `.md` 的章节 delta（不是整文件封装）。

### 成功后置条件

- 越界的 delta 以 `delta_heading_too_deep` 报出，每份 delta 至多一条；其他违规照常报出。
- 未越界的 delta 合成结果与结论不变。
- merge 拒绝时新建目标不存在、已有目标内容不变、不写 `SPEC_MERGED`。

### 时序图

```mermaid
sequenceDiagram
    participant W as change-writer
    participant L as change-lint
    participant P as 逐目标前态
    participant C as 章节合成
    participant M as merge

    W->>L: Step 1: openlogos change-lint [--format json]
    L->>P: Step 2: 取 delta 目标的前态
    P-->>L: Step 3: 未冻结且可读的前态，或冻结
    L->>C: Step 4: 以前态与 delta 合成
    C-->>L: Step 5: 合成结果，或带标题信息的越界失败
    L-->>W: Step 6: 越界时报 delta_heading_too_deep（exit 2）
    W->>M: Step 7: openlogos merge
    M->>L: Step 8: 准入调用同一 change-lint
    L-->>M: Step 9: 同一违规
    M-->>W: Step 10: 拒绝合并，规格目标与 SPEC_MERGED 不变
```

### 步骤说明

1. **调用方** 运行 `openlogos change-lint`。
2. **change-lint** 对每份章节通道的 `.md` delta 取目标前态：未合并取磁盘事实；已合并且有待应用修正时取合并基线；delta 摘要与已合并摘要相同或基线不可读时冻结。
3. 前态冻结、不可读，或 `RENAMED` 块形态非法时，本节不判定；否则继续。
4. **change-lint** 以前态与 delta 调用章节合成（与 merge 同一路径）。`ADDED` 与 `MODIFIED` 段都参与，不论 delta 中有没有 `ADDED` 段。
5. **章节合成** 按重定位规则（功能规格 §2.129.2）计算正文标题级别；任一标题超过 H6 时停止，返回结构化失败：段的 op 与锚、第一个越界标题的文本、原级别与重定位后的级别。
6. **change-lint** 把该失败报为 `delta_heading_too_deep`，`path` 为 delta 路径，`fix_hint` 写明规则与层级跨度上限并给出改法（§2.129.4）。同一份 delta 不再另报 `delta_section_anchor_unresolvable`，§2.85 的 test 目标后态不纳入集合；其余检查照常进行。
7. **调用方** 按 `fix_hint` 修改后重跑，或直接运行 `openlogos merge`。
8. **merge** 在准入时调用同一 `runChangeLint`。
9. 准入得到同一违规。
10. **merge** 按「change-lint 未通过」拒绝：逐条输出违规与修复提示，exit 1；`--format json` 时 stderr 输出 `MERGE_ADMISSION_REJECTED` 错误信封。新建目标不存在、已有目标内容不变、不写 `SPEC_MERGED`；准入前既有的 `[code]` 自动重置照旧。

### 异常与边界

#### EX-35H.1：新建文档的正文标题过深
- **触发条件**：新建文档的 delta 只有一个顶层 `## ADDED — <标题>` 段，正文含 `#` 与 `#####`（#35 原例）。
- **期望响应**：报 `delta_heading_too_deep`，`message` 指出 `#####` 标题原为 H5、重定位后为 H7；不另报 `delta_section_anchor_unresolvable`；exit 2 并输出 success envelope。
- **副作用**：无。

#### EX-35H.2：整体上提不能修复
- **触发条件**：顶层 `ADDED` 正文为 H2、H6；作者把两者整体上提为 H1、H5。
- **期望响应**：两种写法都报出；保留 H2、只把 H6 上提为 H5 后受理。
- **副作用**：无。

#### EX-35H.3：段标题为 H6
- **触发条件**：① `MODIFIED` 的目标章节为 H6，正文含任一标题；② 带父章节的 `ADDED` 其父章节为 H6（新增标题封顶为 H6），正文含任一标题。
- **期望响应**：① 报出；`fix_hint` 指出正文标题须改为普通段落或加粗文字，改后受理。② 报出；正文改为加粗后不再报本码，但新增标题与父章节同级、路径锚的父子关系不成立，仍按既有规则报 `delta_section_anchor_unresolvable`——H6 章节下不能新增子章节，应挂到更浅的父章节下。
- **副作用**：无。

#### EX-35H.4：只含 MODIFIED 的越界
- **触发条件**：delta 只有一个 `MODIFIED` 段，目标为 H5 章节，正文含 H3 与 H4。
- **期望响应**：change-lint 报出；merge 准入以同一违规拒绝，不再出现「lint 通过、merge 才拒绝」。
- **副作用**：无。

#### EX-35H.5：已合并提案的修正
- **触发条件**：提案首次合并时把一个 H5 章节改了名。① delta 未改动；② delta 改成以原名为锚、正文含 H3 与 H4 的 `MODIFIED`（原名只存在于合并基线）。
- **期望响应**：① 冻结，不报；② 以合并基线为前态定位原名章节、重新合成并报出 `delta_heading_too_deep`。
- **副作用**：无。

#### EX-35H.6：与其他违规并存
- **触发条件**：越界 delta 之外，提案另有其他违规（如另一份 delta 缺段标记）。
- **期望响应**：两者都报出，各自归属自己的检查项。
- **副作用**：无。

#### EX-35H.7：未越界
- **触发条件**：正文标题未越界，含最浅标题已深于段标题下一级的写法。
- **期望响应**：合成结果与结论与修复前相同，不报本码。
- **副作用**：无。

#### EX-35H.8：整文件封装
- **触发条件**：新建文档改用首行 `## ADDED — <目标路径>（新文件，整文件）` 的整文件封装，正文含 `#` 与 `#####`。
- **期望响应**：不进入本节判定，受理；正文原样落盘。
- **副作用**：无。

### 追溯

- 需求：AC-LINT-HEAD-01～06。
- 功能规格：§2.129。
- 测试：`core-S35-test-cases.md`「S35 正文标题重定位越界测试（delta-heading-depth-guidance）」。
