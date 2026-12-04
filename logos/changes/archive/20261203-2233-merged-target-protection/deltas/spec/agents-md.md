## ADDED — 合并后改规格只改 delta 的生成指令（merged-target-protection）

> 来源变更：merged-target-protection（openlogos #26；决策 C01）。功能规格 §2.123.9；`spec/change-management.md`「合并目标只经增量合并改动」。

### 生成规则

1. **生成位置**：「⛔ 变更管理（强制执行）」一节「行为约束」列表的末尾，紧跟「保护范围配置」一条（en：「Protection scope」）。`initial`、`launched`、`mixed` 三种生命周期视图都生成，每份文件中恰好出现一次。
2. zh 文案（逐字）：

   ```markdown
   - **合并之后改规格**：提案存在 `SPEC_MERGED` 后，其中记录的合并目标（包括根目录 `spec/`、`skills/` 等，不只 `logos/resources/`）只能改本提案 `deltas/` 下对应的 delta，由增量合并（`openlogos merge <slug>`）落盘；不得直接修改这些主文档。已经直接改过时：与新 delta 合并结果相同的改动由普通 merge 自动采用，其余用 `openlogos merge <slug> --restore-drift` 先存补丁再按 delta 写回。
   ```

3. en 文案（逐字）：

   ```markdown
   - **Changing specs after merge**: once the proposal has `SPEC_MERGED`, the merged targets it records (including root `spec/` and `skills/`, not only `logos/resources/`) may only be changed through the matching delta under this proposal's `deltas/`, written by the incremental merge (`openlogos merge <slug>`); do not edit those main documents directly. If they were edited directly: edits identical to the new delta's merge result are adopted by a plain merge; for the rest, run `openlogos merge <slug> --restore-drift` to save a patch and rewrite from the delta.
   ```

4. 托管段的其余文字逐字不变；重复执行 `sync` 零变化。

### 与 guard、技能同口径的依据

- guard 的合并目标判定见 `spec/pretooluse-guard.md`「合并目标判定」；Codex / OpenCode 没有写入判定，生成指令是它们唯一的约束。
- change-writer、merge-executor、code-implementor 技能写明同一规则。

### 一致性与验证

- 生成结果由 `core-S09-test-cases.md`「S09 合并目标漂移的拦截与自愈测试」（UT-S09-565）断言：三种视图的中英文生成结果都逐字含本条，位于「保护范围配置」一条之后，每份文件恰好一次；重复 `sync` 零变化。
