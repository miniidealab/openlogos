## ADDED — 合并目标保护需求（merged-target-protection）

> 来源：Team 需求池 openlogos #26「合并目标保护：合并后主文档漂移的防护与自愈支持」（决策 C01～C10）。规则权威见功能规格 §2.123，以及修改后的 §2.69.2、§2.69.4.6、§2.69.4.8。RunLogos #60「合并目标漂移三级自愈」的第 ②、③ 级以本需求的自动采用与 `--restore-drift` 为前置。

### 场景定义

- **触发条件**：
  - 提案合并之后，合并目标（`SPEC_MERGED.merge_baseline.targets[].path`，包括根目录 `spec/`、`skills/` 等 delta 目标，不只 `logos/resources/`）只能经增量合并改动，但 AI 在处置评审 finding 时可能直接改了主文档。
  - 现在增量合并遇到主文档与合并后 sha256 不符时一律以 `MERGE_AMEND_DRIFT` 拒绝，`status` 的 `spec_amend` 投影也报 `blocked_reason: drift`，宿主随即停下；即使直接改动与新 delta 的合并结果逐字相同、什么都不会丢。
  - `SPEC_MERGED` 只记合并后内容的 sha256，没存内容本身；delta 没变、只有主文档被改时，工具无从还原。
- **用户价值**：
  - 不丢内容的漂移自动通过，不再停下。
  - 有 delta 之外的直接改动时，可以先把改动存成补丁、再按 delta 还原，交给评审决定去留。
  - 在写入发生的那一刻就拦住或报告，AI 当场改正。
- **主路径**：合并时把合并后内容存成 git blob → AI 直接改合并目标时 guard 拒绝或事后报告 → 宿主读 `status` 的 `spec_amend` 投影 → 可采用的漂移由普通 `merge` 自动采用；不可采用的漂移由 `merge --restore-drift` 存补丁、按 delta 写回 → 评审处置补丁。

### 定义

| 概念 | 定义 |
|---|---|
| 合并目标 | 当前提案 `SPEC_MERGED.merge_baseline.targets[].path` 列出的 canonical target |
| 漂移 | 合并目标的当前字节 sha256 不等于 `after_sha256` |
| 可采用的漂移 | 漂移目标的当前字节等于以「基线 before（首次 CREATE 为空前态）+ 当前 delta」重新合成的字节 |
| 合并后内容 | 最后一次成功合并或修正写入该目标的字节；新记录存为 `after.git_blob` |
| 补丁 | 直接改动相对合并后内容的差异，存于提案目录 `reviews/drift/<修正序号>/` |

### 验收条件

#### AC-MERGED-TARGET-01：合并基线存合并后内容
- **GIVEN** git 仓库中的提案
- **WHEN** 首次合并或增量修正成功
- **THEN** `merge_baseline.targets[]` 的每一项都有 `after.git_blob`，读回字节的 sha256 等于 `after_sha256`；非 git 仓库或对象库不可写时为 `null`，合并照常成功；旧记录没有该字段时照常可读

#### AC-MERGED-TARGET-02：可采用的漂移自动采用
- **GIVEN** 已合并提案的 delta 已修改，某合并目标被直接改成与新 delta 合并结果逐字相同的内容，其余准入条件都满足
- **WHEN** 执行不带选项的 `openlogos merge <slug>`
- **THEN** 返回 `amended`；该目标不再被写入，计入修正记录的「已采用漂移」；合并记录的 `after_sha256`、`after.git_blob` 与 delta 摘要更新为本次结果；验收标记按增量修正的规则失效

#### AC-MERGED-TARGET-03：status 投影与 merge 同判
- **GIVEN** 同 AC-MERGED-TARGET-02
- **WHEN** 读取 `openlogos status --format json` 的 `spec_amend`
- **THEN** 全部漂移可采用时 `pending: true`、`blocked_reason: null`；存在不可采用的漂移时 `blocked_reason: "drift"`，并分别列出可采用与不可采用的目标

#### AC-MERGED-TARGET-04：显式还原的三种结果
- **GIVEN** 同一夹具
- **WHEN** 依次执行：无漂移且 delta 摘要未变时带 `--restore-drift`；有不可采用漂移时带 `--restore-drift`；随后再带一次；另一夹具只改 delta、主文档等于上次合并结果时带 `--restore-drift`
- **THEN** 第一次 `already-merged`、零写入；第二次 `drift-restored`，写回目标、生成补丁、验收标记失效、追加一条修正记录；第三次零写入；只改 delta 的夹具返回 `amended`

#### AC-MERGED-TARGET-05：补丁按版本独立保存
- **GIVEN** 同一目标先后两次不同的直接改动
- **WHEN** 各自以 `--restore-drift` 还原
- **THEN** 两份补丁各自保存、互不覆盖，各自的修正记录引用各自的补丁

#### AC-MERGED-TARGET-06：写回以补丁时的前态为准
- **GIVEN** 制作补丁之后、准备写回之前目标又被保存
- **WHEN** 继续执行
- **THEN** 零写入，新保存的内容保留，返回 `MERGE_AMEND_DRIFT_CHANGED` 并点名目标；合并记录不变

#### AC-MERGED-TARGET-07：部分提交时的恢复与验收标记
- **GIVEN** 两个目标 A、B，A 已写入、B 写入前被外部保存
- **WHEN** 提交 B 时发现变化
- **THEN** B 的外部内容保留；A 若仍等于本次写入的内容则回滚到写入前；SPEC_MERGED 不写入；错误结果以 `stage: "partial-commit"` 标明不是零副作用；所有已写目标都回到写入前时按备份恢复验收标记，任一已写目标无法确认回到写入前时验收标记失效；结果列出回滚、外部改动与无法确认的目标，以及本次实际清除、结束时仍缺失的标记（含恢复失败的标记）。标记清单只描述标记：调用前没有验收标记时它为空，即使有目标无法确认回滚；目标是否回滚只看回滚与无法确认的目标清单

#### AC-MERGED-TARGET-07B：自动采用的目标提交前复核
- **GIVEN** 目标 C 的漂移可采用、目标 B 需要写回
- **WHEN** B 写入之后、写合并记录之前 C 被再次保存
- **THEN** C 的新内容保留；不发布把 C 记为已采用的合并记录；B 按部分提交的规则恢复，结果点名 C。只有自动采用目标、没有待写目标时同样复核：变化发生在清除验收标记之前则零副作用；发生在清除之后则恢复标记，结果以 `markers_touched` 标明是否实际删除过标记，并列出恢复失败的标记

#### AC-MERGED-TARGET-08：按摘要是否变化选择必须读取的字节
- **GIVEN** 没有 `after.git_blob` 的旧记录，或基线 before 不可读的记录
- **WHEN** 执行 `--restore-drift`
- **THEN** delta 摘要已变时只需基线 before（或空前态）合成新结果，合并后内容不可得时补丁存当前全文、照常 `drift-restored`；摘要未变时只需合并后内容，按「`after.git_blob` → 以未变 delta 重建（基线 before 不可读时跳过）→ git 暂存区与 HEAD」的顺序取得，基线 before 不可读但有哈希相符的合并后内容时照常还原；四种来源都不可用才以 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝

#### AC-MERGED-TARGET-09：Claude Code guard 拒绝直接写合并目标
- **GIVEN** 活跃提案存在 `SPEC_MERGED`、尚未归档
- **WHEN** AI 以 Edit / Write / MultiEdit / NotebookEdit 写合并目标
- **THEN** guard 拒绝，原因给出按 delta 类别反向映射得到的 delta 文件路径（`logos/resources/test/x.md` 对应 `logos/changes/<slug>/deltas/test/x.md`）并说明由增量合并落盘；写本提案 delta、写非合并目标、提案未合并或已归档时不因本规则拒绝

#### AC-MERGED-TARGET-10：ZCode / Qoder / WorkBuddy 同判
- **GIVEN** 同 AC-MERGED-TARGET-09
- **WHEN** 经 ZCode、Qoder、WorkBuddy 的 PreToolUse 判定写合并目标
- **THEN** 与 Claude Code 的结论相同（共用测试向量）

#### AC-MERGED-TARGET-11：Bash 写入与 Cursor 的事后报告
- **GIVEN** 同 AC-MERGED-TARGET-09
- **WHEN** 经 Bash 写入合并目标，或在 Cursor 中编辑合并目标
- **THEN** 事后检查报告漂移的目标与处理办法（改 delta 并还原，或增量合并时用 `--restore-drift`）

#### AC-MERGED-TARGET-12：生成指令与技能写明规则
- **GIVEN** 任一生命周期视图与语言
- **WHEN** `openlogos init` / `sync` 生成指令，或读取 change-writer、merge-executor、code-implementor 技能
- **THEN** 都写明合并之后只改 delta、由增量合并落盘

#### AC-MERGED-TARGET-13：0.16.43 本机安装态
- **GIVEN** 本提案部署到本机 test
- **WHEN** 执行安装态 smoke
- **THEN** 全局 CLI 为 0.16.43，上述行为在一次性项目中经全局 CLI 成立
