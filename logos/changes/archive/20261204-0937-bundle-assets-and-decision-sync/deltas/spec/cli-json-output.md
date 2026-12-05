## ADDED — openlogos merge 规格提交清单（bundle-assets-and-decision-sync）

> 来源：Team 需求池 openlogos #31、#32；功能规格 §2.127.2、§2.127.3。本节补充「openlogos merge 直接合并输出合同」：成功输出新增字段，`SPEC_MERGED` 新增可选字段；既有字段、取值与错误码不变。

### 成功输出新增字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `commit_paths` | string[] | 规格提交清单（项目根相对路径，升序去重）。`merged` / `amended` / `drift-restored` 时取自本次实际落盘的结果，见下文「来源」。`already-merged` 时取最近一次成功合并持久化的清单；旧 `SPEC_MERGED` 没有该字段时为 `[]` |
| `commit_paths_edited` | string[] | 仅 `already-merged` 时可能非空：`commit_paths` 中当前内容的 SHA-256 与持久化的 `commit_digests` 不同（或文件已不存在）的路径（升序），含项目索引、撤回文件与原型产物；没有 `commit_digests` 的路径不列入；其余结果恒为 `[]` |

**来源**：
1. 既有 `targets`：`merged`、`amended`、`drift-restored` 三种写盘结果一律取本次实际写入的 `targets`（`amended` 已含重修、新增与撤回三类；`drift-restored` 已含写回的漂移目标与同一次新写出的目标）。
2. 本次自动采用的漂移目标：`drift.adopted`（不写入、不在 `targets` 中）。
3. 内容实际变化的 `logos/logos-project.yaml`：资源索引或 `decision_counter.next_id` 任一变化。
4. 本次已成功落盘的原型产物。

**与既有字段的关系**：
- `targets` 仍只表示本次实际写入的 canonical target，`already-merged` 时仍为 `[]`。
- `commit_paths` 不改变 `targets`、`amend`、`drift` 的语义。
- 消费方提交规格时以 `commit_paths` 为准，只用 `git add -f -- <commit_paths>` 暂存（被 `.gitignore` 排除的新规格文件也入库），不执行无路径参数的 `git add -u` / `git add .`。

文本输出在合并摘要之后列出同一清单，并给出一行 `git add -f -- <清单>`。存在 `commit_paths_edited` 时，逐项提示「该文件在合并后已被编辑，请核对合并版本」。

### SPEC_MERGED 新增可选字段

```jsonc
{
  "type": "merge_complete",
  // …既有字段不变…
  "commit_paths": ["<项目根相对路径>"],          // 可选，bundle-assets-and-decision-sync 新增：首次合并的规格提交清单；旧记录缺失
  "commit_digests": { "<项目根相对路径>": "<sha256 hex>" },  // 可选，与 commit_paths 一一对应：本次落盘字节的摘要
  "amendments": [
    {
      // …既有字段不变…
      "commit_paths": ["<项目根相对路径>"],      // 可选：该次增量修正或 --restore-drift 的规格提交清单
      "commit_digests": { "<项目根相对路径>": "<sha256 hex>" }
    }
  ]
}
```

- **落盘时机**：`commit_paths` 与 `SPEC_MERGED`（或该次 `amendments` 记录）在同一原子批次落盘。批次失败时不写入，重试时重算。
- **取回规则**：`already-merged` 时取最后一条带 `commit_paths` 的 `amendments` 记录，没有则取顶层 `commit_paths`，都没有则为 `[]`，不从 git 历史回推；`commit_paths_edited` 按同一条记录的 `commit_digests` 判定。
- **摘要来源**：`commit_digests` 中合并目标复用合并基线的 `after_sha256`；没有基线摘要的路径（`logos/logos-project.yaml`、撤回写回的目标、原型产物）按本次落盘的字节计算。
- **决策计数器**：合并时 `logos/logos-project.yaml` 的 `decision_counter.next_id` 按功能规格 §2.127.3 与资源索引在同一份字节中更新，变化时计入 `commit_paths`。
