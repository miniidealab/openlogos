## MODIFIED — 2.69.2 SPEC_MERGED 结构（结构化事实源，零回归）

marker 去掉三个事务字段（`transaction_id` / `seal_sha256` / `receipt_sha256`），保留并扩展：

| 字段 | 说明 |
|---|---|
| `type` | `merge_complete` |
| `completed_at` | ISO 时间戳；首次合并时间，增量修正不改写 |
| `test_change_set` | **结构化事实源**，schema 与内容口径逐字段不变；增量修正时按「合并前 → 修正后」整体重算后替换（§2.69.4） |
| `merge_baseline` | 合并基线（merge-amend-merged-change 新增），增量修正的唯一可信 before 来源，结构见下 |
| `amendments` | 增量修正记录数组，首次合并为 `[]`，每次成功修正追加一条 |

`merge_baseline` 结构：

```jsonc
{
  "schema": "openlogos/merge-baseline@1",
  "delta_digest": "sha256:<hex>",          // 最后一次成功合并/修正所用 delta 的摘要（§2.69.4 算法）
  "targets": [                              // 已应用目标集：最后一次成功合并/修正实际写入的 canonical target，按 path 升序
    {
      "path": "logos/resources/test/core-S09-test-cases.md",
      "mode": "MODIFY",                     // 该目标被本提案**首次**触及时的模式，此后修正不改写
      "before": {                           // mode=CREATE 时为 null（合并前不存在）
        "sha256": "<hex>",                  // 合并前实际字节的 sha256
        "git_blob": "<hex>" | null          // 合并前实际字节经 `git hash-object -w` 写入对象库所得 id；非 git 仓库或写入失败为 null
      },
      "after_sha256": "<hex>",              // 最后一次成功合并/修正后的字节 sha256
      "after": {                            // merged-target-protection（§2.123.1）新增，可选；旧记录缺失
        "git_blob": "<hex>" | null          // 最后一次成功合并/修正写入的字节经 `git hash-object -w` 所得 id；非 git 仓库或写入失败为 null
      }
    }
  ]
}
```

`amendments[]` 每项：`{ amended_at, previous_delta_digest, delta_digest, targets_recomposed[], targets_added[], targets_restored[], invalidated_markers[] }`（路径数组按升序；`invalidated_markers` 为本次实际清除的标记文件名）。merged-target-protection（§2.123）起可选追加 `drift: { adopted[], restored[], patches[] }`：本次自动采用的漂移目标、按 delta 写回的漂移目标与生成的补丁路径（升序）。

**采集口径**：

- `before` 取**合并时实际读到的字节**，而不是任何提交中的版本——合并前工作区有未提交规格修改时，blob 仍是真实 before。`git hash-object -w` 写入的是内容寻址对象，不改工作区、索引与引用；失败（非 git 仓库、对象库不可写）时 `git_blob` 记 `null`，**首次合并照常成功**，只是该提案日后无法增量修正。
- 已应用目标集只含 canonical target，不含 `logos/logos-project.yaml` 等 metadata 与原型资产（原型由 `commitVerifiedPrototypes` 落盘，§2.69.4 边界）。
- no-delta `SPEC_MERGED` 同样写 `merge_baseline`（`targets: []`，`delta_digest` 为空集摘要）。

`test_change_set` 被 `verify`（eligible 与覆盖判定）、`change-lint`、`test-slice-manifest`（切片验证状态）三处消费——**流程判断使用结构化数据**，故它不随事务删除，消费方读取行为零改动；新增字段对既有消费方透明。

## MODIFIED — 2.69.4.3 执行顺序（校验全部前置于事实变化与写入）

1. 读 `SPEC_MERGED`，计算当前 delta 摘要；相同即返回 `already-merged`。
2. 校验基线在场；按上表分类 `C` / `P`；检查边界 ①～⑤，任一命中即拒绝。
3. **漂移核对**：`P` 中每个目标当前字节 sha256 必须等于 `after_sha256`。
4. **基线读回**：对重修与撤回的首次 MODIFY 目标，经 `git cat-file blob <git_blob>` 读回字节并以 `before.sha256` 复核。
5. **准入**：以「待应用修正」上下文执行与 change-lint 同源的 preflight（§2.69.4.4）。
6. **合成**：重修与新增目标经 `composeOpenLogosMarkdown` 从各自起点合成并做物质结果复验；撤回目标字节即基线 before。`test_change_set` 以 `buildTestChangeSet` 对 `P ∪ C` 中全部测试目标按「基线 before（新增目标取当前字节，CREATE 取不存在）→ 修正后字节」整体重算，`forwardMergeTestChangeSets` 祖先保持为空——各轮改动天然包含在整体 diff 中，不需要前滚。
6a. **预期前态预检**（merged-target-protection，§2.123.6）：在触碰任何标记之前，只读核对每个待写目标与每个自动采用目标（`drift.adopted`）的当前 sha256 是否仍等于各自的预期前态（待写目标为分类 / 制作补丁时读到的字节，自动采用目标为新合成结果）。任一不符即以 `MERGE_AMEND_DRIFT_CHANGED`（`stage: "before-write"`、`markers_touched: false`）拒绝，零写入、零副作用。
7. **验收事实失效**：读取并在内存备份后清除失效集合中在场的标记（§2.69.4.5）。本步自身失败（部分标记删除失败）时规格尚未写入、确属修正前字节，按备份恢复已清除的标记后以档 A 失败退出。
8. **原子落盘**：全部重修 / 新增 / 撤回目标、必要的 metadata 与改写后的 `SPEC_MERGED`（`MODIFY`）交 `applyBaselineClosureBatch` 一次提交。merged-target-protection 起原语接受预期前态与只读复核项（§2.123.6）：逐目标写入前复核预期前态，全部写入后、提交 `SPEC_MERGED` 前复核自动采用目标；其余仍只使用既有 prepared `CREATE` / `MODIFY` 写入。
9. 第 8 步失败时，**只有**原语返回 `ok:false` 且 `rolled_back === true`（档 B：已确认规格与 `SPEC_MERGED` 整批回到修正前字节）才按备份恢复第 7 步清除的标记；`ok:false` 且 `rolled_back !== true`（含 journal 已 committed 后清理失败、恢复判为 `committed`，以及回滚未完成），或错误从原语内部直接逃出（档 C），**一律保持标记缺失**、不恢复，按 §2.84.3 档 C 如实报告——禁止以「返回失败」本身推断旧态，禁止声称规格为旧字节，保留既有恢复材料与人工核对指引。

9a. **第 8 步中的前态复核不符**（第 6a 步之后才发生的变化，`MERGE_AMEND_DRIFT_CHANGED`；`markers_touched` 取第 7 步实际删除的标记数是否大于零，`invalidated_markers` 为第 7 步实际清除、本次结束时仍缺失的标记（升序）；它只描述标记，与目标是否回滚无关，调用前没有在场标记时恒为 `[]`，即使 `unconfirmed` 非空；目标状态以 `stage`、`rolled_back`、`unconfirmed` 为准；评审 delta-r4 F1）：
   - 尚未写入任何规格目标（`stage: "before-write"`）：规格与 `SPEC_MERGED` 确认为修正前字节，按备份恢复第 7 步清除的标记；`invalidated_markers` 即恢复失败的标记。
   - 已写入部分目标（`stage: "partial-commit"`）：按 §2.123.6 第 2 条恢复已写目标；全部确认回滚时按备份恢复第 7 步清除的标记，否则这些标记保持缺失；`invalidated_markers` 按上述定义给出。

第 1～6a 步失败时零写入、零事实变化（档 A）。不调用 `resetCodeSection`，不改 `tasks.md` 的 `[code]` 段。

## MODIFIED — 2.69.4.5 验收与交付事实失效

非幂等修正改变了已验收的规格，依赖旧规格的完成事实随之失效。失效集合复用 verify 失败时的既有清除集合（`VERIFY_PASS` / `DEPLOY_DONE` / `SMOKE_PASS` / `SMOKE_FAIL`），另加 `VERIFY_FAIL`：

- 修正成功后提案回到待 verify；归档门（§2.67.2）与 flow 推导读取标记存在性的逻辑不改，标记缺失即自然拒绝归档、回退前沿。需要部署的提案须重新部署与 smoke。
- **顺序「先清后写」**：清除发生在全部校验与合成之后、原子落盘之前。**恢复的唯一条件是「已确认旧规格」**：第 7 步自身失败（尚未写规格），或落盘原语返回 `ok:false` 且 `rolled_back === true`。档 C（`rolled_back !== true`、原语抛错逃逸、状态无法确认）时规格可能已是修正后字节或半新半旧，被清标记**保持缺失**，提案须重新验收。若恢复本身失败，如实点名未恢复的标记——此时规格已确认为旧字节、标记缺失，只多出一次重新验收。任一路径都不会出现「新规格（或状态不可确认的规格）配旧通过事实」。
- 幂等 `already-merged` 与第 7 步之前的任何拒绝路径不清除标记。第 7 步之后发生的 `MERGE_AMEND_DRIFT_CHANGED` 按 §2.69.4.3 第 9a 步恢复标记，以 `markers_touched`（是否实际删除过标记）与 `invalidated_markers`（实际清除、结束时仍缺失的标记）如实报告（merged-target-protection，§2.123.6）。
- `[code]` 段、`SLICES_APPROVED`、`TEST_SLICE_MANIFEST.json` 与切片 checkpoint 不在失效集合内；切片清单是否失效交给既有 `spec_fingerprint` 新鲜度判据。保留代码任务不等于保留验收结论。

## MODIFIED — 2.69.4.6 拒绝边界（写入前、零副作用）

| # | 条件 | 错误码 | `spec_amend.blocked_reason` | 手工处理指引 |
|---|---|---|---|---|
| ① | `SPEC_MERGED` 无 `merge_baseline`（旧标记，含 legacy `MERGED`） | `MERGE_AMEND_BASELINE_MISSING` | `baseline-missing` | 另立新提案承载修正；不从 git 历史回推（决策 C02 默认） |
| ② | `git_blob` 为 null、对象不可读或读回 sha256 ≠ `before.sha256` | `MERGE_AMEND_BASELINE_UNREADABLE` | `baseline-unreadable` | 点名目标；另立新提案或人工恢复后另立提案 |
| ③ | `P` 中目标当前 sha256 ≠ `after_sha256`，且该目标的漂移不可采用（§2.123.2：当前字节 ≠ 以基线 before 或空前态 + 当前 delta 重新合成的字节） | `MERGE_AMEND_DRIFT` | `drift` | 点名不可采用的漂移文件；可采用的漂移自动采用、不触发本条；显式 `--restore-drift` 按 §2.123.3 存补丁后按 delta 写回；仍不做三方合并 |
| ④ | 撤回类中存在首次 CREATE 的目标 | `MERGE_AMEND_CREATE_WITHDRAW` | `create-withdraw` | 点名目标；删除文件与 `resource_index` 条目需另立提案 |
| ⑤ | `deltas/prd/2-product-design/2-page-design/` 下原型资产相对上次合并有变化 | `MERGE_AMEND_PROTOTYPE_UNSUPPORTED` | `prototype-changed` | 原型落盘走 `commitVerifiedPrototypes` 与 provenance 校验，不在增量修正能力内 |

检查顺序 ① → ④ → ⑤ → ③ → ②，命中即停。已归档提案不在活跃目录，沿用 `MERGE_NO_ACTIVE_CHANGE`，归档后的修改照旧另立新提案。

## MODIFIED — 2.69.4.8 非目标

- 不做三方合并。主文档漂移只按 §2.123 处理：可采用的自动采用，其余经显式 `--restore-drift` 存补丁后按 delta 写回，补丁去留交给评审。
- 不新增 `reopen` / `amend` 子命令或新标记文件，不恢复已删除的事务外壳。
- 不支持撤回首次 CREATE 的目标，不扩展落盘原语的删除能力。
- 不对旧标记做自动修正或迁移。
- 不处理已归档提案。

## ADDED — 2.123 合并目标保护与漂移自愈（merged-target-protection）

> 来源变更：merged-target-protection（openlogos #26；决策 C01～C10）。需求见「合并目标保护需求」（AC-MERGED-TARGET-01～13）；场景见 S09「合并目标漂移的拦截与自愈」。本节修改 §2.69.2（合并基线新增 `after.git_blob`、修正记录新增 `drift`）、§2.69.4.3 与 §2.69.4.5（预期前态预检与标记恢复）、§2.69.4.6（拒绝边界 ③ 只针对不可采用的漂移）与 §2.69.4.8；与本节不一致处以本节为准。

### 2.123.1 合并后内容

- 首次合并与每次增量修正成功时，`merge_baseline.targets[]` 每一项按本次写入的字节记 `after_sha256`，并以 `git hash-object -w` 写入对象库、记 `after.git_blob`。只写对象库，不改工作区、索引与引用；失败时记 `null`，合并照常成功。
- 自动采用的漂移目标（§2.123.2）：`after.git_blob` 记该目标当前字节（即新合成结果）。
- 读回时以 `after_sha256` 复核，不符视为不可用。

### 2.123.2 漂移分类（merge 与 status 同一只读判定）

漂移指合并目标的当前字节 sha256 ≠ `after_sha256`。分类先看当前 delta 摘要是否等于记录摘要，再决定需要读取哪些字节（评审 delta-r1 F3）：

- **摘要已变**：对每个漂移目标，以「基线 before（首次 MODIFY，读回并复核）或空前态（首次 CREATE）+ 当前 delta」经 `composeTargetBytes` 重新合成。当前字节等于合成字节：**可采用**；否则：**不可采用**。首次 MODIFY 的基线 before 不可读时无法合成，该目标计为不可采用（列入 `drift_blocked`，拒绝边界仍按 §2.69.4.6 的既有顺序先命中 ③）；随后的 `--restore-drift` 需要写回新合成结果，在 ② 以 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝。
- **摘要未变**：不重新合成、不读基线 before；漂移目标一律**不可采用**（以未变的 delta 合成的结果就是合并后内容，当前字节与之不同）。写回需要的是合并后内容，按 §2.123.5 的来源顺序取得。

`openlogos merge` 与 `status` 的 `spec_amend` 投影（§2.123.7）调用同一实现。

### 2.123.3 merge 的漂移处理

| 情形 | 不带选项 | 带 `--restore-drift` |
|---|---|---|
| 无漂移，delta 摘要 = 记录摘要 | `already-merged`，零写入 | 同左 |
| 无漂移，摘要已变 | 增量修正，`amended` | 同左（与不带选项相同） |
| 全部漂移可采用，摘要已变 | 增量修正，`amended`；可采用目标不写入、计入 `drift.adopted` | 同左 |
| 存在不可采用的漂移，摘要已变 | `MERGE_AMEND_DRIFT`（零副作用；message 提示 `--restore-drift`） | `drift-restored`：为不可采用的目标制作补丁（§2.123.4），再与本次修正同一事务按 delta 写回；可采用目标照常采用 |
| 存在漂移，摘要未变 | `already-merged`，零写入（摘要短路，与既有行为相同；`status` 的 `drift_blocked` 列出漂移目标） | `drift-restored`：制作补丁后写回合并后内容 |

摘要未变时漂移必然不可采用：以未变的 delta 重新合成的字节即合并后内容，当前字节与之相同就不算漂移。

- `--restore-drift` 在 delta 摘要短路之前处理；delta 摘要未变时，不可采用的目标写回合并后内容（§2.123.5 的来源顺序；四种来源都不可用时以 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝、零副作用），摘要变化时写回新合成结果（只需要基线 before 或空前态，合并后内容只用于制作补丁，不可得时不拒绝）。
- 发生写回时：结果为 `drift-restored`；验收与交付标记的失效集合与增量修正相同（`AMEND_INVALIDATED_MARKERS`）；`amendments` 追加一条，`drift` 记 `adopted`、`restored`、`patches`。
- 写回目标的预期前态为制作补丁时读到的 sha256（§2.123.4）。

### 2.123.4 补丁

- 路径：`<提案目录>/reviews/drift/<修正序号>/<目标路径>.<直接改动后内容 sha256 前 12 位>.patch`；修正序号为本次修正追加后在 `amendments` 中的序号（从 1 起）。同名文件已存在时不覆盖（同名即同一内容，直接复用）。
- 内容：合并后内容（§2.123.5）到当前内容的统一差异；合并后内容不可得，或任一侧不能无损表示为文本差异（非合法 UTF-8、含 NUL，或 git 给出二进制差异提示）时，存一行说明（以 `# openlogos drift snapshot` 开头）加当前内容原字节，去掉首行即逐字节取回直接改动（评审 code-r1 F3）。
- 修正记录 `drift.patches` 逐目标引用补丁路径。

### 2.123.5 合并后内容的来源顺序

合并后内容只在两处使用：摘要未变时作为 `--restore-drift` 的写回内容；任何时候作为补丁的差异起点（§2.123.4）。前一种来源可用即不再往下：

1. `after.git_blob`，读回后以 `after_sha256` 复核；
2. 当前 delta 摘要等于记录摘要时，以 `composeTargetBytes` 重建（首次 MODIFY 用可读且复核通过的基线 before，首次 CREATE 用空前态），命中 `after_sha256` 才采信；基线 before 不可读时跳过本步，不因此拒绝；
3. git 暂存区与 HEAD 中该路径哈希等于 `after_sha256` 的版本；
4. 都不可用：
   - 摘要未变、需要写回：以 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝（零副作用），message 说明合并后内容的四种来源都不可用；
   - 摘要已变：写回用新合成结果，不需要合并后内容；补丁存当前内容全文，`drift-restored` 照常返回。

不为旧记录回填 `after.git_blob`。

### 2.123.6 写回的前态核对与部分提交

提交顺序（与 §2.69.4.3 第 6a～9a 步一致，评审 delta-r2 F1）：清除验收标记之前，先对全部待写目标与自动采用目标做一次只读预检；预检通过后才清除标记，再交落盘原语。落盘原语（`cli/src/lib/baseline-apply.ts`）接受调用方给出的预期前态，准备写入与提交时都与之比对。错误结果的标记字段（评审 delta-r4 F1）：`markers_touched` 取第 7 步实际删除的标记数是否大于零（预检拒绝恒为 `false`；落盘中发现时，调用前没有在场标记也为 `false`）；`invalidated_markers` 为第 7 步实际清除、本次结束时仍缺失的标记（升序）；它只描述标记，与目标是否回滚无关，调用前没有在场标记时恒为 `[]`，即使 `unconfirmed` 非空；目标状态以 `stage`、`rolled_back`、`unconfirmed` 为准。**零副作用**当且仅当 `stage: "before-write"` 且 `markers_touched: false`（预检拒绝恒属此类）。



1. **首个目标写入之前**发现不符（含落盘原语准备阶段发现目标出现、被删除或在备份时被重新保存，评审 code-r1 F5）：停止整次写回、零写入、保留新内容，返回 `MERGE_AMEND_DRIFT_CHANGED`，`data.stage: "before-write"`，`data.changed_targets` 列出目标；合并记录不变。预检发现时标记未被触碰（`markers_touched: false`）、零副作用；落盘中发现时（例如只有自动采用目标、在发布 `SPEC_MERGED` 前被再次保存）按备份恢复第 7 步清除的标记，`markers_touched` 与 `invalidated_markers` 按上述定义给出。
2. **已写入部分目标后**，后一个目标在提交前发生变化：不写该目标；对已写入且当前仍等于本次写入字节的目标逐个回滚到写入前字节；当前字节既非写入前也非本次写入的目标不动，不中止其余回滚；`SPEC_MERGED` 不写入，修正记录保持原样。
   - 所有已写目标都确认回到写入前：按备份恢复第 7 步清除的标记；恢复失败的标记保持缺失并列入 `invalidated_markers`（评审 delta-r3 F1，复用 `cli/src/lib/merge-amend.ts` 逐项收集恢复失败标记的机制）。
   - 任一已写目标无法确认回到写入前：第 7 步清除的标记保持缺失（调用前没有在场标记时无标记可失效）；清理落盘事务之前，把该目标写入前的字节（调用前的直接改动）另存到 `<提案目录>/reviews/drift/rescued/<时间戳>/<目标路径>`，`data.rescued` 逐项给出 `{ target, path }`；另存失败时保留落盘事务的私有材料，不清理（评审 code-r1 F2）。
   - 返回 `MERGE_AMEND_DRIFT_CHANGED`，`data.stage: "partial-commit"`，`data` 列出 `changed_targets`、`rolled_back`、`unchanged_external`、`unconfirmed`、`markers_touched` 与 `invalidated_markers`（定义见上）。本分支恒不是零副作用（已写入过目标），消费方以 `stage`、`rolled_back`、`unconfirmed` 判断目标状态，以 `invalidated_markers` 判断标记状态，不得以空清单推断目标已回滚（评审 delta-r1 F1、delta-r4 F1）。
3. **自动采用的目标提交前复核**（评审 delta-r1 F4）：被采用、不写入的目标（`drift.adopted`）同样以分类时读到的字节 sha256（即新合成结果）作为预期前态交给落盘原语。全部写入完成之后、写 `SPEC_MERGED` 之前逐个只读复核；任一不符时不写 `SPEC_MERGED`、不改动该目标（保留新编辑），按第 2 条恢复已写目标与处理标记，返回 `MERGE_AMEND_DRIFT_CHANGED`（`changed_targets` 含该目标；本次没有写入任何目标时为 `stage: "before-write"`，否则为 `stage: "partial-commit"`；两者都发生在清除标记之后，按 §2.69.4.3 第 9a 步处理标记，`markers_touched` 与 `invalidated_markers` 按上述定义给出；评审 delta-r3 F1、delta-r4 F1）。合并记录不会发布与磁盘不符的采用结果。

### 2.123.7 status 的 spec_amend 投影

- `blocked_reason` 的 `drift` 只在存在不可采用的漂移时给出；全部漂移可采用且其余准入条件满足时 `pending` 按摘要判定、`blocked_reason: null`。
- 新增字段 `drift_adoptable: string[]` 与 `drift_blocked: string[]`（升序；无漂移时均为 `[]`），在 `pending` 为 `false` 时同样给出，用于提示「合并目标已漂移」。
- `openlogos status` 文本输出在有漂移时给出一行提示，点名目标与处理办法。

### 2.123.8 guard 的合并目标判定

- 生效条件：活跃提案存在 `SPEC_MERGED`，且提案尚未归档。
- 目标清单：只取 `SPEC_MERGED.merge_baseline.targets[].path`；`SPEC_MERGED` 不可解析或没有 `merge_baseline` 时本规则不生效（不因此拒绝）。
- 判定：
  - Claude Code（`plugin/bin/guard-check`）与 ZCode / Qoder / WorkBuddy 运行时（`decideGuard`）：Edit / Write / MultiEdit / NotebookEdit 的目标路径（按既有路径归一化）属于目标清单时拒绝，原因给出对应的 delta 文件路径并说明由增量合并落盘。delta 路径按 delta 类别表（`cli/src/lib/delta-classify.ts` 的 `DELTA_TO_RESOURCE`，与 merge 计划中目标与 delta 的对应关系同源）反向映射：取资源根为目标路径前缀的最长类别，把该前缀换成 `logos/changes/<slug>/deltas/<类别>`（如 `logos/resources/test/core-S01-test-cases.md` → `logos/changes/<slug>/deltas/test/core-S01-test-cases.md`，`spec/demo.md` → `logos/changes/<slug>/deltas/spec/demo.md`）；不得直接在目标路径前加 `deltas/`（评审 delta-r1 F5）。
  - Bash 写入：不在事前判定；Claude Code 的事后检查（`guard-post-check.cjs`）在 Bash 之后报告漂移的合并目标与处理办法。
  - Cursor：没有 preToolUse，在既有 `afterFileEdit` / `afterShellExecution` 事后报告中提示漂移的合并目标。
- CLI 自身的 `merge` / `archive` 不经工具调用，不受影响。本规则与既有 guard 规则按「先拒绝者生效」组合，不放宽任何既有拒绝。

### 2.123.9 生成指令与技能

- 生成指令（`spec/agents-md.md`「合并后改规格只改 delta 的生成指令」）与 change-writer、merge-executor、code-implementor 技能写明：合并之后，合并目标只改本提案 `deltas/` 下对应的 delta，由增量合并落盘；漂移时的处理见本节。

### 2.123.10 实现映射与追溯

- `cli/src/lib/merge-baseline.ts`（`after.git_blob` 采集与读回）、`merge-direct.ts`、`merge-amend.ts`（漂移分类、`--restore-drift`、补丁）、`baseline-apply.ts`（预期前态、自动采用目标的提交前复核与部分提交恢复）、`cli/src/commands/merge.ts`、`cli/src/commands/status.ts`。
- `plugin/bin/guard-check`、`plugin/bin/guard-post-check.cjs`、`plugin-zcode/runtime/hook-runtime.js`、`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-cursor/hooks/runtime.cjs`。
- 需求 AC-MERGED-TARGET-01～13；场景 S09 EX-9.69～EX-9.76；测试 UT-S09-554～567、ST-S09-224、UT-S11-121。
