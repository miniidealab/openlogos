## ADDED — 分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）

> 规则权威见功能规格 §2.120。本节修订「verify 分层验收与发布级验收（layered-verification）」「verify 共享路径的覆盖声明（shared-path-declared-coverage）」「分层验收简易档与全量回归提醒（layered-lite-tier）」中的 `gate.reason`、`layers.expansion`、`warnings` 与 `plan.gate_block`，不一致之处以本节为准。分层未开启时，verify 的输出与引入前相同；发布级验收（`--release`）不变。

### verify `gate.reason` 新增两个取值

| 取值 | 含义 |
|---|---|
| `layered_declaration_unusable` | 分层开启的提案级验收，提案「受影响场景」声明为 `missing`、`invalid`、`unknown` 或 `scenario_unknown`，且没有声明 `shared_change: true`。执行任何预跑命令之前判定 |
| `layered_base_ref_unavailable` | 分层开启的提案级验收，提案起点不可用（`not_git_repository`、`base_ref_missing`、`base_ref_unreachable`、`diff_failed`），且没有声明 `shared_change: true`。执行任何预跑命令之前判定 |

- 两者都走执行前出口：`gate.result` 为 `"FAIL"`，没有执行预跑命令、没有读取结果文件；验收历史 `result_source` 为 `"none"`；`rerun.attempted` 为 `false`，`rerun.skipped_reason` 为 `"gate_blocked"`。
- 优先级（分层开启的提案级验收）：环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` → 其余既有顺序。
- `layered_base_ref_unavailable` 不向 `LOOP_ITERS` 追加行；`layered_declaration_unusable` 照常追加。

### `data.layers` 的变化

```jsonc
"layers": {
  "declaration": { "status": "invalid", "detail": "assessment 仍为 pending；S99 的 reason 为空" },
  "base_ref": { "code": "base_ref_unreachable", "detail": "baseRef 1a2b3c… 不可达（本地没有该对象）" },   // 只在提案起点不可用时出现
  "expansion": { "level": "none", "reasons": [] },
  // 其余字段不变
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `layers.base_ref` | object | 新增，可选。只在有活跃提案且提案起点不可用时出现：`code` 为 `not_git_repository` \| `base_ref_missing` \| `base_ref_unreachable` \| `diff_failed`，`detail` 为说明文字（含超时、本地缺对象等证据）。提案声明 `shared_change: true` 时同样给出，但不判失败 |
| `layers.declaration.detail` | string \| null | 含义不变：`invalid` 时为各问题以「；」连接，`scenario_unknown` 时为「不存在的场景：」加编号，其余为 `null` |
| `layers.expansion.level` | string | 只取 `"none"` 或 `"full"`；不再产生 `"module"` |
| `layers.expansion.reasons[].code` | string | 只取 `no_active_change`、`shared_change_declared`。`base_ref_unavailable`、`declaration_missing`、`declaration_invalid`、`assessment_unknown`、`scenario_unknown`、`module_scope_unavailable`、`shared_path_changed` 不再产生；schema 枚举保留，供读取历史记录 |
| `layers.expansion.modules` | string[] | 不再出现（只在 `"module"` 级出现） |

- 判失败时 `layers.expansion` 为 `{ "level": "none", "reasons": [] }`；`changed`、`affected`、`main_path`、`total` 照常给出能算出的结果，`execution` 与 `total` 相同（未执行）。
- 提案起点不可用时 `layers.shared_paths` 不出现（没有改动文件）。

### `warnings` 不再产生 `layered_declaration_not_expanded`

简易档下声明不可用的处理由「不扩大并给出警告」改为判 FAIL（`layered_declaration_unusable`），警告代码 `layered_declaration_not_expanded` 不再产生。历史记录中已有的该警告原样有效。

### `openlogos layered status --format json` 的 `plan.gate_block`

| 字段 | 类型 | 说明 |
|---|---|---|
| `plan.gate_block` | string \| null | `test_change_set_invalid`、`layered_base_ref_unavailable`、`layered_declaration_unusable`、`main_path_invalid`、`main_path_over_limit`、`layered_set_empty` 之一（按 verify 的优先级取第一个），或 `null`。不含环境预检类原因 |

`plan.expansion` 与 `layers.expansion` 相同，只取 `"none"` 或 `"full"`。

### change-lint 警告文字

`affected_scenarios_missing`、`affected_scenarios_unknown` 的代码与级别不变（`warnings[]`，不计违规、不改退出码），`message` 改为说明分层验收开启时提案级验收将判 FAIL；`affected_scenarios_unknown` 另说明说不清波及范围时声明 `shared_change: true`。
