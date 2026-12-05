## ADDED — 2.129 delta 正文标题重定位越界报违规与新建文档写法（delta-heading-depth-guidance）

> 来源：Team 需求池 openlogos #35、#36（提案决策 C01～C05）。机器契约见 `spec/cli-json-output.md`「change-lint 正文标题重定位越界（L4，delta-heading-depth-guidance）」；场景见 `core-S35-change-lint.md`「S35 正文标题重定位越界（delta-heading-depth-guidance）」。本节不改标题重定位规则，只改越界时的报告方式与 change-writer 的新建文档写法。

### 2.129.1 背景

- 章节 delta 的正文标题在合成时按重定位规则调整级别（§2.129.2）。规则算出的级别超过 H6 时，`rebaseDeltaBodyHeadings`（`cli/src/lib/markdown-section-authority.ts`）直接抛出异常，章节合成 `composeSections` 的 `ADDED` 与 `MODIFIED` 两处都不捕获；其余合成失败都以结构化结果返回，唯独这一种抛出。
- change-lint 的 L4「`ADDED` 锚合成后唯一性」前移点调用同一合成，异常冒出 `runChangeLint`，`openlogos change-lint` 以 exit 1 退出、没有 JSON 信封；merge 的准入判定就是 `runChangeLint`，同样崩溃。
- 只含 `MODIFIED` 的 delta 不进入该前移点：lint 通过，merge 的合成阶段才以 `MERGE_DELTA_INVALID` 拒绝。
- change-writer 的 S39 场景模板要求 `## ADDED — <真实标题>` 段内第一行再写 `# SXX：场景名称`。两者文字相同时合成出两个同名章节，change-lint 报 `delta_section_anchor_unresolvable`；技能也没有说明正文标题会被下沉，作者照搬已有需求文档用 `#####` 写验收条件的写法就越界。

### 2.129.2 重定位规则（不变）

- 段标题级别：顶层 `ADDED` 为 H2；带父章节的 `ADDED`（锚为 `父 > 子`）为父章节级别加一，最大 H6；`MODIFIED` 为目标章节在主文档中的级别。
- 正文最浅标题不深于段标题下一级时，正文全部标题整体下沉，使最浅标题落在段标题下一级，其余标题保持相对层级；正文最浅标题已经更深时不动。代码围栏内的伪标题不参与。
- 由此，正文从最浅到最深的标题层级跨度不能超过「6 − 段标题级别 − 1」：顶层 `ADDED` 段最多相差 3 级；段标题为 H6 时正文不能有标题。
- 整体上提正文标题不能消除越界：上提多少级，最浅标题就被多补回多少级，跨度不变。例：顶层 `ADDED` 正文 H2、H6 落到 H3、H7；整体上提为 H1、H5 仍落到 H3、H7；保留 H2、只把 H6 上提为 H5，落到 H3、H6。
- 修改一个 H5 章节时，正文单独一个 H3 会合法落到 H6；正文同时含 H3 与 H4，H4 落到 H7，越界。
- H6 章节下不能新增子章节：带父章节的 `ADDED` 其父章节为 H6 时，新增标题封顶为 H6、与父章节同级，路径锚的父子关系不成立。正文含标题时先报 `delta_heading_too_deep`；正文改为加粗后仍按既有规则报 `delta_section_anchor_unresolvable`。新增章节应挂到 H5 或更浅的父章节下。

### 2.129.3 越界的结构化失败

- `rebaseDeltaBodyHeadings` 不再抛出。越界时返回结构化结果：按标题在正文中的出现顺序取第一个越界的标题，带上它的文本、原级别与重定位后的级别。
- `composeSections` 把它作为合成失败返回，与其余合成失败同一返回方式；失败带区分字段（越界与其余合成失败分开）、段的 op 与锚，以及上述标题信息。合成在第一个失败处停止。
- `composeOpenLogosMarkdown` 遇到该失败照旧抛出，消息保持「Delta 正文标题重定位超出 H1-H6：<标题文本>」前缀；`merge-direct` 照旧把它报为 `MERGE_DELTA_INVALID`，作为 lint 之后的最后一道防线。
- `verifyAgentMaterialOutcome` 中对 `MODIFIED` 正文的重定位读取同一结构化结果，结论不变。

### 2.129.4 change-lint 违规 `delta_heading_too_deep`

- **登记**：新增违规码 `delta_heading_too_deep`，进入 `CHANGE_LINT_VIOLATION_CODES` 的 L4 组；不新增检查层，不改检查项标识集合与总数，层归属由 `pushViolation` 当场登记。不带 `flow_reason`。
- **进入条件**：与 L4「`ADDED` 锚合成后唯一性」前移点相同——
  - 章节通道的 `.md` delta（整文件封装与封装不合法的 delta 不进入）；
  - 按逐目标前态判定未冻结且可读：未合并取磁盘事实；已合并且有待应用修正时取合并基线、照常判定；delta 摘要与已合并摘要相同或基线不可读时冻结、不重放；
  - `RENAMED` 块形态合法。

  不另设「提案未合并」条件。
- **适用的段**：`ADDED` 与 `MODIFIED`，不论 delta 中有没有 `ADDED` 段。
- **每份 delta 至多一条**，指向合成时第一个越界的段。
- **字段**：`path` 为 delta 路径；`message` 写明段的 op、锚、越界标题的文本、原级别与重定位后的级别；`fix_hint` 写明 §2.129.2 的规则与层级跨度上限，并给出改法：
  - 保留最浅标题的级别，只把过深的小节上提，缩小层级跨度（整体上提无效）；
  - 或把过深的标题改成加粗段落标题；
  - 段标题已是 H6 时，正文标题改为普通段落或加粗文字；
  - 新建整篇文档可改用 Markdown 整文件封装（首行 `## ADDED — <目标路径>（新文件，整文件）`），正文标题原样落盘。
- **不双报**：同一份 delta 越界时，`ADDED` 锚唯一性不再报 `delta_section_anchor_unresolvable`；§2.85 的 test 目标后态照旧不纳入集合。其余检查照常进行，其他违规照常报出。
- **合并**：merge 的准入判定等于 change-lint 的完整结论，按既有「change-lint 未通过」路径拒绝（exit 1，`--format json` 时 stderr 错误信封码 `MERGE_ADMISSION_REJECTED`）：新建目标不存在、已有目标内容不变、不写本次合并的成功标记（`SPEC_MERGED`）。准入前既有的 `[code]` 自动重置照旧执行，不在本节范围。

### 2.129.5 change-writer 的新建文档写法

change-writer 技能（`skills/change-writer/SKILL.md` Step 6）写明新建整篇 Markdown 文档的两种合法写法，需求文档、场景实现、测试用例等新建 `.md` 均适用：

| 写法 | 形态 | 标题 | 适用 |
|---|---|---|---|
| 整文件封装 | 首行 `## ADDED — <目标路径>（新文件，整文件）`，其后为文档最终字节 | 原样落盘，不重定位 | 要沿用已有文档的标题层级，如需求文档以 `#####` 写验收条件 |
| 章节 `ADDED` | 一个 `## ADDED — <文档标题>` 段，段标题即文档标题 | 按 §2.129.2 重定位：正文最浅标题浅于 H3 时整体下沉到 H3，正文标题最多相差 3 级 | 层级较浅的文档 |

- 章节写法下，段内不得再写与段标题同名的标题。
- S39 场景模板（「S39 场景 CREATE canonical 模板与结构 lint 收据」）按章节写法修正：场景编号与名称只写在 `ADDED` 段标题里，正文从 `## 场景目标` 写起。
- 英文技能 `skills/change-writer/SKILL.en.md` 的 Step 6 补同一条标题层级规则。

### 2.129.6 不变的部分

- 重定位规则本身；未越界 delta 的合成结果、change-lint 与 merge 的结论。
- 不自动截断或改写过深的标题。
- `delta_section_anchor_unresolvable` 对同名章节的判定；Markdown 整文件封装只在新建目标时受理。
- change-lint 的信封、violation 字段、排序与 exit code 三分流。

### 2.129.7 实现与测试位置

- 代码：`cli/src/lib/markdown-section-authority.ts`（`rebaseDeltaBodyHeadings`、`composeSections`、`verifyAgentMaterialOutcome`、`evaluateAddedAnchorUniqueness`），`cli/src/lib/change-lint.ts`（L4 判定与违规码登记）。
- 技能：`skills/change-writer/SKILL.md`、`skills/change-writer/SKILL.en.md` 及其随包副本。
- 测试：`core-S35-test-cases.md`「S35 正文标题重定位越界测试（delta-heading-depth-guidance）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.49 正文标题重定位越界安装态 smoke（SMOKE-core-462～463）」。
