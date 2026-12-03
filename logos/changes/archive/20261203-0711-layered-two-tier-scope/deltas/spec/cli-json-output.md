## ADDED — 分层验收两档（layered-two-tier-scope）

> 规则权威见功能规格 §2.121。本节修订「verify 分层验收与发布级验收（layered-verification）」「verify 共享路径的覆盖声明（shared-path-declared-coverage）」「分层验收简易档与全量回归提醒（layered-lite-tier）」「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」中 `data.layers`、`warnings`、`openlogos layered` 命令组与 change-lint 的相关字段，不一致之处以本节为准。分层未开启时的输出、发布级验收（`--release`）不变。

### verify `data.layers`：两档的取值

| 字段 | 简易档（`tier: "lite"`，有活跃提案） | 完整档（`tier: "full"`） |
|---|---|---|
| `layers.total` | C ∪ MP | C ∪ A′ ∪ MP |
| `layers.affected` | `{ "count": 0, "ids": [], "scenarios": [] }` | `ids` 为 A′（只含 `sources` 有 `delta` 或 `shared_path` 的场景的用例）；`scenarios` 照常列出全部已识别场景及来源，含 `sources` 恰为 `["declared"]` 的场景 |
| `layers.declaration` | `{ "status": "not_evaluated", "detail": null }` | 不变 |
| `layers.expansion` | `{ "level": "none", "reasons": [] }`（没有活跃提案时为 `no_active_change` 全量） | 不变（`no_active_change`、`shared_change_declared`） |
| `layers.base_ref` | 不出现 | 不变（起点不可用时出现） |
| `layers.shared_paths` | 不出现 | 不变 |
| `layers.proposal_only` | 恒为 `false` | 恒为 `false` |

```jsonc
// 简易档
"layers": {
  "tier": "lite",
  "proposal_only": false,
  "changed": { "count": 1, "ids": ["UT-S01-04"] },
  "affected": { "count": 0, "ids": [], "scenarios": [] },
  "main_path": { "count": 1, "ids": ["UT-S03-01"], "limit": 50, "problems": [], "flaky_ids": [] },
  "total": { "count": 2, "ids": ["UT-S01-04", "UT-S03-01"] },
  "declaration": { "status": "not_evaluated", "detail": null },
  "expansion": { "level": "none", "reasons": [] }
  // 其余字段不变
}
```

- `layers.declaration.status` 新增取值 `not_evaluated`（简易档、有活跃提案）；`none` 仍表示没有活跃提案。
- 简易档的 `gate.reason` 不会是 `layered_declaration_unusable` 或 `layered_base_ref_unavailable`；`warnings` 不含 `layered_shared_change_unverified`、`layered_coverage_declaration_unusable`。

### 新警告 `layered_proposal_only_ignored`

| 字段 | 类型 | 说明 |
|---|---|---|
| `code` | string | `"layered_proposal_only_ignored"` |
| `ids` | string[] | 恒为空数组 |
| `tier` | string | 实际执行的档位：`"lite"` \| `"full"` |

- verify（提案级）与 `openlogos layered status` 在配置有 `verify.layered.proposal_only` 且取值不是 `false` 时给出（含非法取值）；文本写明「旧字段 proposal_only 已忽略，本次按<实际档位>执行」。只提醒，不改变门禁结论与退出码。
- 该字段取值非法时不再给出 `layered_config_invalid`。

### `openlogos layered` 命令组

- `openlogos layered enable [--lite] --format json`：不再接受 `--proposal-only`。该参数出现在任何子命令上都是用法错误，沿用既有的参数解析错误契约：标准输出为空（带 `--format json` 时同样没有 JSON 信封），标准错误写错误说明与用法，以 1 退出；错误说明写明 `--proposal-only` 已删除，简易档用 `--lite`。
- `enable` 的 `data.proposal_only` 恒为 `false`；`data.previous_proposal_only` 照旧给出写入前的原值（字段不存在或取值非法时为 `null`）。写入时删除残留的 `proposal_only` 键；仅为删除该键而写入时 `changed` 为 `true`。
- `openlogos layered status --format json`：`config.proposal_only`、`plan.proposal_only` 恒为 `false`；`warnings` 可含 `layered_proposal_only_ignored`；`plan.active_change` 取自 guard 的 `activeChange`；简易档下 `plan.gate_block` 只取 `test_change_set_invalid`、`main_path_invalid`、`main_path_over_limit`、`layered_set_empty` 之一或 `null`。
- 就绪检查（`readiness`）：主链路两项在两个档位下都是阻塞项；`layered_field_invalid` 不再检查 `verify.layered.proposal_only`。

### change-lint 新警告 `affected_scenarios_without_delta`

| 字段 | 类型 | 说明 |
|---|---|---|
| `code` | string | `"affected_scenarios_without_delta"` |
| `path` | string | 提案 `proposal.md` 的路径 |
| `scenarios` | string[] | 声明了却没有本提案 delta 的场景编号，字典序 |
| `message` | string | 说明这些场景在验收时不会额外执行用例，并给出处理办法 |
| `fix_hint` | string | 只声明有 delta 的场景；确实受波及时补对应 delta 或声明 `shared_change: true` |

- 只在「受影响场景」段可用（`assessed`）时判断；进入 `warnings[]`，不计违规、不改退出码。
