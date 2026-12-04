## ADDED — 合并目标判定（merged-target-protection，规范性）

> 来源变更：merged-target-protection（openlogos #26；决策 C02、C10）。功能规格 §2.123.8；场景 S09「合并目标漂移的拦截与自愈」。

提案合并之后，合并目标只能经增量合并（`openlogos merge <slug>`）改动。本规则在写入那一刻拦住或报告直接修改主文档的行为。

### 生效条件与目标清单

- 活跃提案（guard 的 `activeChange`）目录中存在 `SPEC_MERGED`，且提案未归档。
- 目标清单只取 `SPEC_MERGED` 的 `merge_baseline.targets[].path`（项目根相对路径）。`SPEC_MERGED` 不可解析、不是 JSON 对象或没有 `merge_baseline.targets` 数组时，本规则不生效（不因此拒绝）。
- 每次判定重读磁盘，不缓存。

### 判定

| 宿主 | 工具 | 行为 |
|---|---|---|
| Claude Code（`plugin/bin/guard-check`） | Edit / Write / MultiEdit / NotebookEdit | 目标路径（按既有路径归一化，含 `..`、符号链接与大小写规则）属于目标清单时拒绝（exit 2） |
| ZCode / Qoder / WorkBuddy（`decideGuard`） | 各宿主映射后的同类写入工具 | 与 Claude Code 相同的结论（共用测试向量） |
| Claude Code | Bash / PowerShell | 不在事前判定；事后检查（`guard-post-check.cjs`）在调用后比较合并目标的当前 sha256 与 `after_sha256`，有新漂移时报告 |
| Cursor | `afterFileEdit` / `afterShellExecution` | 在既有事后报告中提示漂移的合并目标（Cursor 没有 preToolUse，不承诺事前拦截） |

- 写本提案 `deltas/` 下的文件、写非合并目标时不因本规则拒绝。
- 本规则只增加拒绝，不放宽任何既有拒绝；与既有规则按「先拒绝者生效」组合。
- CLI 自身的 `merge` / `archive` 不经工具调用，不受影响。

### 拒绝原因中的 delta 路径

`<delta 路径>` 按 delta 类别表（`cli/src/lib/delta-classify.ts` 的 `DELTA_TO_RESOURCE`，与 merge 计划中目标与 delta 的对应关系同源）反向映射：取资源根为目标路径前缀的最长类别，把该前缀换成 `logos/changes/<slug>/deltas/<类别>`。例：

| 合并目标 | `<delta 路径>` |
|---|---|
| `logos/resources/test/core-S01-test-cases.md` | `logos/changes/<slug>/deltas/test/core-S01-test-cases.md` |
| `logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` | `logos/changes/<slug>/deltas/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` |
| `spec/demo.md` | `logos/changes/<slug>/deltas/spec/demo.md` |

不得直接在目标路径前加 `deltas/`（`logos` 不是 delta 类别）。没有类别能映射的目标（理论上不出现在合并记录中）只提示「改本提案 `deltas/` 下对应的 delta」。bash 实现与三个 JS 宿主各自内置同一张表，由共享测试向量保证与 `DELTA_TO_RESOURCE` 一致。

### 拒绝原因与报告文案

- 拒绝原因（zh）：`该文件是本提案已合并的规格目标：<路径>。合并之后请改 <delta 路径>，由增量合并（openlogos merge <slug>）落盘；不要直接修改主文档。`
- 拒绝原因（en）：`This file is a merged spec target of the current proposal: <path>. After merge, edit <delta path> and let the incremental merge (openlogos merge <slug>) write it; do not edit the main document directly.`
- 事后报告（zh）：`合并目标已被直接修改：<路径列表>。请把改动搬进对应的 deltas/ 文件并还原主文档，或在增量合并时用 openlogos merge <slug> --restore-drift 先存补丁再按 delta 写回。`
- 事后报告（en）：`Merged spec targets were edited directly: <paths>. Move the change into the matching deltas/ file and restore the main document, or run openlogos merge <slug> --restore-drift to save a patch and rewrite from the delta.`
- 按项目 `locale` 选择语言（与既有 guard 文案同口径）。

### 一致性与验证

- 由 `core-S09-test-cases.md`「S09 合并目标漂移的拦截与自愈测试」（UT-S09-562～564）断言：Claude Code 与三个 JS 宿主对同一组测试向量结论相同，向量包含根目录目标与 `logos/resources/` 下的资源目标，两种语言的拒绝原因逐字核对 `<delta 路径>`；Bash 写入与 Cursor 的事后报告给出目标与处理办法。
