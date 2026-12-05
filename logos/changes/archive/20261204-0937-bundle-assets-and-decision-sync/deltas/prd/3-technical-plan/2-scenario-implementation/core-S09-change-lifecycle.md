## ADDED — S09 合并后的规格提交清单与决策计数器对齐（bundle-assets-and-decision-sync）

> 来源变更：bundle-assets-and-decision-sync（Team 需求池 openlogos #32；提案决策 C02、C05、C06）。规则权威见功能规格 §2.127.2、§2.127.3，`spec/cli-json-output.md`「openlogos merge 规格提交清单」，`spec/change-management.md`「合并后的规格提交：按规格提交清单入库」。S09 的 EX 编号跨 `core-S09-change-management.md` 与 `core-S09-change-lifecycle.md` 两份场景文档唯一，本节自 EX-9.88 起。

### 场景目标

合并完成后，AI 按 CLI 给出的规格提交清单把本次合并的全部产物入库。项目以 `.gitignore` 排除规格目录时，新写出的决策记录与场景文档也随规格提交进入版本库。决策计数器随合并前移，与资源索引、合并标记同批落盘。合并已落盘而尚未暂存时中断，重试能取回同一份清单。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理（或宿主 driver） | 执行 `openlogos merge`，按清单暂存并提交规格 |
| CLI | `openlogos merge` | 合并、计算计数器、输出并持久化规格提交清单 |
| Apply | 合并原子批次（`merge-direct` / `merge-amend`） | 规格目标、`logos/logos-project.yaml`、`SPEC_MERGED` 同批落盘 |
| Git | 本地仓库 | 暂存与提交 |

### 前置条件

- 活跃提案已就绪，可以合并（P==T==D 成立）。
- 项目的 `.gitignore` 可能排除 `logos/resources/`（本仓即如此）。

### 时序图

```mermaid
sequenceDiagram
    participant AI
    participant CLI as openlogos merge
    participant Apply as 合并原子批次
    participant Git

    AI->>CLI: Step 1: openlogos merge <slug> [--format json]
    CLI->>CLI: Step 2: 合成全部目标；按「已落盘 + 本次写出」的决策记录算出 next_id，与资源索引合成同一份 logos-project.yaml 字节
    CLI->>CLI: Step 3: 从本次落盘结果派生规格提交清单 commit_paths
    CLI->>Apply: Step 4: 规格目标、logos-project.yaml、SPEC_MERGED（含 commit_paths）同批原子落盘
    alt 批次失败
        Apply-->>CLI: 回滚，三者同时不变
        CLI-->>AI: MERGE_APPLY_FAILED（既有处置）
    else 批次成功
        Apply-->>CLI: 已落盘
        CLI-->>AI: Step 5: result、targets、commit_paths 与 git add -f 提示
        AI->>Git: Step 6: git add -f -- <commit_paths>（只暂存清单内路径）
        AI->>Git: Step 7: 提交规格文档
    end
    opt Step 5 之后、Step 6 之前中断
        AI->>CLI: Step 8: 重新执行 openlogos merge <slug>
        CLI-->>AI: already-merged；targets 为 []；commit_paths 取回持久化清单；合并后被编辑的文件逐项提示核对
        AI->>Git: 回到 Step 6
    end
```

### 步骤说明

1. **AI** 执行 `openlogos merge <slug>`。
2. **CLI** 在准备阶段合成全部目标；生成 `logos/logos-project.yaml` 新字节（资源索引）时，按「已落盘决策记录 + 本次 `deltas/decisions/` 写出的记录」计算 `decision_counter.next_id = max(当前值, 最大 DXX + 1)`，与资源索引合成同一份字节。没有决策 delta 且计数器不落后时，YAML 不因计数器变化。
3. **CLI** 从本次实际落盘的结果派生 `commit_paths`，来源有四类：
   - 既有 `targets`（`merged`、`amended`、`drift-restored` 一律从它开始；已含撤回写回的目标、写回的漂移目标与同一次新写出的目标）；
   - 自动采用的漂移目标（`drift.adopted`）；
   - 内容实际变化的 `logos/logos-project.yaml`；
   - 已落盘的原型产物。

   该步不扫描工作区。同时为清单中每个路径记下本次落盘字节的摘要 `commit_digests`（合并目标复用基线 `after_sha256`，其余按落盘字节计算）。
4. **合并原子批次** 把规格目标、`logos/logos-project.yaml` 与 `SPEC_MERGED`（首次合并写顶层 `commit_paths` 与 `commit_digests`，增量修正写该次 `amendments` 记录）同批落盘。失败时整批回滚，按既有 `MERGE_APPLY_FAILED` 处置。
5. **CLI** 输出 `result`、`targets`（语义不变）、`commit_paths` 与一行 `git add -f -- <清单>`。
6. **AI** 只按清单 `git add -f -- <清单>`；确需一并提交的其他已跟踪文件逐一以 `git add -u -- <path>` 指定，不执行无路径参数的 `git add -u` / `git add .`，工作区里与本次合并无关的修改或删除留在原处。
7. **AI** 提交规格文档，commit message 格式不变。
8. **AI**（中断后）重新执行 `openlogos merge <slug>`，得到 `already-merged`：`targets` 为 `[]`，`commit_paths` 取回最近一次持久化的清单。清单中的任一路径（含项目索引、撤回文件与原型产物）若当前内容与持久化的 `commit_digests` 不同，CLI 逐项提示「该文件在合并后已被编辑，请核对合并版本」（`commit_paths_edited`）。

### 异常分支

| 编号 | 情形 | 处理 |
|---|---|---|
| EX-9.88 | 增量修正撤回了已提交的修改（delta 不再改既有文档 A，A 写回合并前内容） | A 出现在 `amend.targets_restored`，也计入 `commit_paths`；按清单暂存后，提交会把 A 的撤回带入版本库 |
| EX-9.89 | 本次只新建了一份被忽略的规格文档，决策计数器未变化 | `commit_paths` 含该新文档与资源索引变化的 `logos/logos-project.yaml`；`git add -f` 后新文档进入暂存区 |
| EX-9.90 | 合并原子批次在落盘中途失败 | 规格目标、`logos/logos-project.yaml`（含计数器）与 `SPEC_MERGED` 同时不变或按既有档位如实报告；不会出现 `SPEC_MERGED` 已在而计数器仍旧的状态；重试时一并重算 |
| EX-9.91 | 合并已落盘、尚未暂存时中断，重试前有人编辑了清单中的某个文件（可能是规格目标、`logos/logos-project.yaml` 或撤回写回的文件） | 重试返回 `already-merged` 并取回同一份清单；按 `commit_digests` 判定，被编辑的文件精确列入 `commit_paths_edited` 并提示核对合并版本 |
| EX-9.92 | 旧提案的 `SPEC_MERGED` 是本版之前写出的，没有 `commit_paths` | `already-merged` 时 `commit_paths` 为 `[]`，不从 git 历史回推；行为与本版之前相同 |
| EX-9.93 | 带 `--restore-drift` 的合并同时写回漂移目标 A 并新建被忽略的规格 B（`result="drift-restored"`，`amend` 为 null） | `commit_paths` 从 `targets` 开始，同时含 A 与 B；重试取回的清单同样含 B；按清单暂存后 B 进入暂存区 |
| EX-9.94 | 暂存前工作区另有与本次合并无关的已跟踪文件修改与删除 | 按清单只暂存清单内路径；规格提交的路径集合等于 `commit_paths`（加上逐一指定的提案记录），无关的修改与删除仍留在工作区、未暂存 |

### 后置条件

- 本次合并写出与写回的全部规格文件、实际变化的项目元数据与原型产物都在规格提交中，包括被 `.gitignore` 排除的新文件。
- `decision_counter.next_id` 不小于已落盘最大决策编号 + 1。
