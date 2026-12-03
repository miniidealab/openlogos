## ADDED — 分层验收简易档与全量回归提醒（layered-lite-tier）

> 规则权威见功能规格 §2.118。以下字段、参数与取值全部为新增；既有字段的含义不变。「verify 分层验收与发布级验收（layered-verification）」「`openlogos layered` 命令组（layered-status-enable）」「verify 共享路径的覆盖声明（shared-path-declared-coverage）」中与本节不一致之处以本节为准。分层未开启时，verify 与 `status` 的输出与引入前相同。

### 共用对象：全量回归提醒 `release_debt`

```jsonc
"release_debt": {
  "platform": "darwin-arm64",          // 当前平台 <process.platform>-<process.arch>
  "head": "9a68d91f…",                 // 当前 HEAD 的完整提交号
  "release_commit": "82898a75…",       // 依据的发布级通过记录的提交；没有依据记录时为 null
  "release_run_id": "20261201T080000123Z-verify-a1b2c3",   // 依据记录的运行编号；没有时为 null
  "count": 2,                          // 未覆盖的提案数，等于 slugs 的长度
  "slugs": ["add-export", "fix-login"],       // 未覆盖的提案，字典序
  "unconfirmed": [],                         // slugs 中因业务工作区状态无法确认而计入的提案，字典序
  "unattributed": ["old-experiment"]          // 没有任何当前代码线记录的提案，字典序；不计入 count
},
"release_debt_reason": null
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `release_debt` | object \| null | 可以计算时为对象；无法计算时为 `null`，原因见 `release_debt_reason` |
| `release_debt.platform` | string | 计算所针对的平台 |
| `release_debt.head` | string | 计算所针对的代码线的末端提交 |
| `release_debt.release_commit` | string \| null | 依据记录的提交：当前平台、有效的发布级结论为 PASS、提交等于 `head` 或是其祖先的发布级记录中开始时间最新的一条 |
| `release_debt.release_run_id` | string \| null | 依据记录的 `run_id` |
| `release_debt.count` | integer | 当前代码线上有过提案级通过、但没有被依据记录覆盖的提案数；没有依据记录时，当前代码线上的提案全部计入 |
| `release_debt.slugs` | string[] | 上述提案的 slug |
| `release_debt.unconfirmed` | string[] | `slugs` 的子集：通过记录的提交号与依据记录相同，但该记录的 `inputs_dirty` 为 `null` 或没有该字段（0.16.37 之前的记录），无法确认当时业务工作区是否干净，按未覆盖计入 |
| `release_debt.unattributed` | string[] | 有过提案级通过，但其通过记录的提交都不在当前代码线上（提交号为空、本地没有该对象，或不是 `head` 的祖先）的提案 |
| `release_debt_reason` | string \| null | `release_debt` 为对象时恒为 `null`；为 `null` 时取下表之一 |

`release_debt_reason` 取值：

| 取值 | 情形 | 出现在 |
|---|---|---|
| `not_git_repository` | 项目不是 git 仓库，或 HEAD 不能解析为提交 | 四处 |
| `ancestry_unavailable` | 判断祖先关系的 git 调用失败或超时 | 四处 |
| `layered_disabled` | 分层未开启 | 只在 `openlogos layered status` |

对象内八个字段始终存在。同一提交上的覆盖判断使用验收历史的 `inputs_dirty`（见「验收历史的新增字段」），不使用 `commit.dirty`。提案级通过记录指 `kind` 为 `verify`、`level` 为 `proposal`、`outcome` 为 `completed`、`gate.result` 为 `PASS`、`proposal` 不为 null、`verify_mode` 不是 `slice-checkpoint` 的验收历史记录。覆盖关系的判定见功能规格 §2.118.8。该对象只用于展示，不参与任何门禁判定。

### verify `data.layers` 的新增字段

```jsonc
"layers": {
  "tier": "lite",                      // 新增："full" | "lite"
  "proposal_only": false,              // 新增：生效值
  "changed":   { "count": 1, "ids": ["UT-S01-04"] },
  "affected":  { "count": 3, "ids": ["UT-S01-01", "UT-S01-02", "UT-S01-03"], "scenarios": [{ "id": "S01", "sources": ["delta"] }] },
  "main_path": { "count": 0, "limit": 50, "ids": [], "problems": [], "flaky_ids": [] },
  "total":     { "count": 4, "ids": ["UT-S01-01", "UT-S01-02", "UT-S01-03", "UT-S01-04"] },
  "execution": { "count": 4, "ids": ["UT-S01-01", "UT-S01-02", "UT-S01-03", "UT-S01-04"] },
  "declaration": { "status": "missing", "detail": null },
  "expansion": { "level": "none", "reasons": [] },
  "outside_result_count": 0,
  "release_debt": { "platform": "darwin-arm64", "head": "9a68d91f…", "release_commit": null, "release_run_id": null, "count": 1, "slugs": ["add-export"], "unconfirmed": [], "unattributed": [] },   // 新增
  "release_debt_reason": null          // 新增
}
```

| 字段 | 类型 | 必有 | 说明 |
|---|---|---|---|
| `layers.tier` | string | 是 | 本次验收的档位：`"full"`（完整档）或 `"lite"`（简易档） |
| `layers.proposal_only` | boolean | 是 | 是否只跑本提案用例的生效值；`tier` 为 `"full"` 时恒为 `false` |
| `layers.release_debt` | object \| null | 是 | 见上。verify 中的取值把本次运行的结论计入：本次为非 checkpoint 的提案级运行且门禁 PASS 时，本提案有一条提交为当前 HEAD、`inputs_dirty` 为本次采集值的记录（即随后写入验收历史的同一个值） |
| `layers.release_debt_reason` | string \| null | 是 | 见上；verify 中不出现 `layered_disabled`（此时没有 `layers`） |

既有字段在不同档位下的取值：

- **简易档、声明不可用**：`declaration.status` 照常为 `missing` / `invalid` / `unknown` / `scenario_unknown`；`expansion.level` 为 `"none"`，`reasons` 中不出现 `declaration_missing`、`declaration_invalid`、`assessment_unknown`、`scenario_unknown`、`module_scope_unavailable`；`warnings` 有 `layered_declaration_not_expanded`。
- **只跑本提案用例**（`proposal_only: true`）且未扩大到全量：`total` 与 `execution` 只含 `changed` 的用例；`affected`、`main_path` 照常输出计算结果（场景及来源、用例 ID、条数、结构问题），这些用例不在 `total` 内、不执行；`main_path.flaky_ids` 恒为空数组。
- **扩大到全量**：三种档位下取值与引入前相同。
- **执行前判 FAIL**（含 `layered_set_empty`）：`release_debt` 照常计算并输出。

### `gate.reason` 新增取值

| 取值 | 含义 |
|---|---|
| `"layered_set_empty"` | 分层开启（完整档或简易档）、未扩大到全量，且提案集合 `layers.total` 为空；执行预跑命令之前判定 |

优先级（分层开启的提案级验收；FAIL 时取第一个命中者）：

环境预检类原因 → `test_change_set_invalid` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` → `main_path_flaky` → 既有顺序。

- `layered_set_empty` 判 FAIL 的响应没有执行任何命令：`summary` 各计数为 0，`pre_run.commands` 为空，`rerun.skipped_reason` 为 `"precheck_failed"`，`layers.total.count` 与 `layers.execution.count` 为 0，验收历史 `result_source` 为 `"none"`。
- 结果文件是否存在不影响这一响应：从未生成过结果文件的项目同样得到 `gate.reason: "layered_set_empty"` 的完整响应（退出码与其他 Gate FAIL 相同），不返回错误信封 `NO_TEST_RESULTS` / `NO_TEST_CASES`；不创建结果文件。
- 只跑本提案用例时不产生 `main_path_invalid`、`main_path_over_limit`、`main_path_flaky`。
- `layered_set_empty` 不属于 `LOOP_ITERS` 的免计次原因（「`LOOP_ITERS` 免计次原因与验收历史字段 `formal_final_before`（verify-precheck-not-loop-iter）」）。
- 扩大到全量与分层未开启时不产生。

### `warnings` 新增取值

| 警告码 | 含义 |
|---|---|
| `layered_declaration_not_expanded` | 简易档下提案「受影响场景」声明不可用，本次没有按它扩大范围，只按本提案用例、已识别场景与 delta 触及场景验收。带 `declaration_status`（`missing` \| `invalid` \| `unknown` \| `scenario_unknown`） |

`layered_config_invalid` 的 `fields` 可以出现 `verify.layered.tier`、`verify.layered.proposal_only`。

### 验收历史的新增字段

```jsonc
"layers": {
  "tier": "lite",                  // 新增："full" | "lite"
  "expansion_level": "none",
  "execution_count": 4,
  "inside_result_count": 4,
  "outside_result_count": 0
}
```

0.16.37 起写入 `layers` 摘要的记录恒带 `tier`。读取时没有 `tier` 的记录按 `"full"` 处理；存在但不是这两个取值时该记录按损坏记录处理（warning `verification_history_corrupt`）。`schema` 标识不变。

记录另增加可选顶层字段 `inputs_dirty`：

```jsonc
"inputs_dirty": false            // true | false | null
```

| 取值 | 含义 |
|---|---|
| `false` | 该次验收时业务工作区干净：没有已跟踪文件的改动（含暂存），也没有未跟踪且未忽略的文件；提案目录、验收产物、guard 状态等 lifecycle 路径不计 |
| `true` | 有上述改动 |
| `null` | 不是 git 仓库或 git 调用失败 |

- 判定与发布级验收前置检查的「工作区干净」相同（同一函数）。既有字段 `commit.dirty` 的含义与取法不变（不含未跟踪文件、包含已跟踪的验收产物），不用于覆盖判断。
- 0.16.37 起提案级 verify 记录恒写入（不论是否开启分层、不论门禁结论）；发布级与 smoke 记录不写。读取时字段存在但不是布尔或 `null` 的记录按损坏记录处理；没有该字段的旧记录照常读取。

### `openlogos layered enable [--lite [--proposal-only]] --format json`

```jsonc
{
  "command": "layered enable",
  "version": "0.16.37",
  "timestamp": "2026-12-03T12:00:00.000Z",
  "data": {
    "enabled": true,
    "tier": "lite",                    // 新增：写入后的档位
    "proposal_only": false,            // 新增：写入后的生效值
    "changed": true,
    "previous_enabled": false,
    "previous_tier": null,             // 新增：写入前配置中的 tier；字段不存在或取值非法时为 null
    "previous_proposal_only": null,    // 新增：写入前配置中的 proposal_only；字段不存在或不是布尔时为 null
    "config_path": "logos/logos.config.json",
    "main_path": { "count": 12, "limit": 50 },
    "active_change": null,
    "notices": [],
    "hints": ["runner_must_select_files"]
  }
}
```

| 参数 | 目标档位 | 写入 |
|---|---|---|
| （无） | 完整档 | `enabled: true`；已有的 `tier` 键写为 `"full"`（没有该键则不创建，缺省即完整档）；移除 `proposal_only` |
| `--lite` | 简易档 | `enabled: true`、`tier: "lite"`，移除 `proposal_only` |
| `--lite --proposal-only` | 简易档，只跑本提案用例 | `enabled: true`、`tier: "lite"`、`proposal_only: true` |
| `--proposal-only`（不带 `--lite`） | — | 用法错误：用法写到标准错误，退出码 1，不写文件 |

- `changed` 为 `false` 的条件改为「配置已是目标」：`enabled` 为 `true`、`tier` 的生效值等于目标档位、`proposal_only` 的生效值等于目标。已开启、没有 `tier` 字段的项目执行不带参数的 `enable` 属于这一情形。此前没有档位字段的项目执行不带参数的 `enable`，写入结果与 0.16.36 相同。
- 只改档位（`enabled` 原本就是 `true`）时 `changed` 为 `true`，`hints` 含 `runner_must_select_files`。
- 目标为只跑本提案用例时：`hints` 不出现 `main_path_empty`；主链路小节写错或超限不构成 `LAYERED_NOT_READY`，对应的就绪问题项以 `severity: "notice"` 列在 `notices` 中。其他目标档位下这两项仍是阻塞项，在 `LAYERED_NOT_READY` 的 `error.details.blockers` 中给出。
- 参数顺序不限；`--format json` 可与两个参数任意组合。

### `openlogos layered disable --format json` 的新增字段

`data` 新增 `tier`、`proposal_only`：保留在配置中的档位生效值。`disable` 不改这两个字段；带 `--lite` 或 `--proposal-only` 是用法错误。

### `openlogos layered status --format json` 的新增字段

```jsonc
"config": {
  "enabled": true,
  "tier": "lite",                      // 新增
  "proposal_only": false,              // 新增
  "main_path_max": 50,
  "shared_paths": ["**/package.json", "…"],
  "shared_paths_source": "default",
  "shared_path_coverage": [],
  "invalid_fields": []
},
"last_run": {
  "result": "narrowed", "reason": null, "run_id": "…", "started_at": "…", "proposal_slug": "demo-change",
  "summary": { "tier": "lite", "expansion_level": "none", "execution_count": 4, "inside_result_count": 4, "outside_result_count": 0 }   // summary.tier 新增
},
"plan": {                              // 新增：本次验收集合预览；分层未开启或没有活跃提案时为 null
  "active_change": "demo-change",
  "tier": "lite",
  "proposal_only": false,
  "verify_mode": "slice-checkpoint",   // null | "slice-checkpoint" | "final"
  "attempted_slice_id": "slice-1",     // 没有切片清单时为 null
  "verify_scope": "owned",             // "baseline" | "owned"；没有切片清单时为 null
  "expansion": { "level": "none", "reasons": [] },
  "total_count": 2,                    // 提案集合 P 的条数
  "eligible_test_ids": ["UT-S01-04"],  // 本次执行集合 E，字典序
  "pending_test_ids": ["UT-S01-05"],   // 后续切片尚未轮到的本提案用例
  "gate_block": null,                  // 此刻运行 verify 会在执行前判 FAIL 的原因，或 null
  "available": true,
  "reason": null
},
"release_debt": { "platform": "darwin-arm64", "head": "…", "release_commit": null, "release_run_id": null, "count": 1, "slugs": ["demo-change"], "unconfirmed": [], "unattributed": [] },   // 新增
"release_debt_reason": null            // 新增
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `config.tier` | string | 档位的生效值：`"full"` \| `"lite"`；未开启时同样给出配置中保留的值 |
| `config.proposal_only` | boolean | 生效值；`tier` 不是 `"lite"` 时恒为 `false` |
| `config.invalid_fields` | string[] | 可以出现 `verify.layered.tier`、`verify.layered.proposal_only` |
| `last_run.summary.tier` | string | 该记录 `layers` 摘要的档位；旧记录没有时为 `"full"` |
| `plan` | object \| null | 分层开启且有活跃提案时为对象，否则为 `null` |
| `plan.active_change` | string | 活跃提案的 slug |
| `plan.tier`、`plan.proposal_only` | — | 生效的档位，与 `config` 相同 |
| `plan.verify_mode` | string \| null | 与此刻运行 `openlogos verify` 的 `verify_mode` 相同 |
| `plan.attempted_slice_id`、`plan.verify_scope` | string \| null | 当前切片与切片清单冻结的范围 |
| `plan.expansion` | object | 同 verify 的 `layers.expansion` |
| `plan.total_count` | integer \| null | 提案集合 P 的条数；`available` 为 `false` 时为 `null` |
| `plan.eligible_test_ids` | string[] \| null | 此刻运行提案级 verify 将执行的用例。没有切片清单或 `final` 时即 P；`slice-checkpoint` 时为当前 eligible。配置、提案文件与工作区不变时，与随后 verify 的 `layers.execution.ids` 相同。`available` 为 `false` 时为 `null` |
| `plan.pending_test_ids` | string[] \| null | 后续切片尚未轮到的本提案用例；没有切片清单或 `final` 时为 `[]`。`available` 为 `false` 时为 `null` |
| `plan.gate_block` | string \| null | `test_change_set_invalid`、`main_path_invalid`、`main_path_over_limit`、`layered_set_empty` 之一（按 verify 的优先级取第一个），或 `null`。不含环境预检类原因 |
| `plan.available` | boolean | 执行集合能否算出 |
| `plan.reason` | string \| null | `available` 为 `false` 时的原因代码（如 `test-slice-manifest-invalid`），否则为 `null` |
| `release_debt`、`release_debt_reason` | — | 见「共用对象」；分层未开启时 `release_debt` 为 `null`、`release_debt_reason` 为 `"layered_disabled"` |

- `data` 的顶层字段由七个增加为十个：新增 `plan`、`release_debt`、`release_debt_reason`，始终存在。`plan` 为对象时其十三个字段始终存在。
- **扩大级别不覆盖清单**：有切片清单的提案即使 `plan.expansion.level` 为 `"full"`，checkpoint 的 `eligible_test_ids` 仍只含当前切片可执行的用例（`owned` 范围：已确认切片与本片的 owned 用例；`baseline` 范围另加基线部分），后续切片的用例在 `pending_test_ids`。
- **只读**：`plan` 的计算不执行预跑命令、不做环境预检，不写验收历史、切片 checkpoint、提案标记与任何文件。
- **就绪问题项的级别**：`main_path_invalid`、`main_path_over_limit` 在配置中的实际档位为只跑本提案用例时 `severity` 为 `"notice"`，其他档位下为 `"blocker"`；`readiness.ready` 按实际档位计算。级别为 `"notice"` 时这两项排在提示一组的最前。`layered_field_invalid` 的 `field` 可以是 `"verify.layered.tier"`、`"verify.layered.proposal_only"`。
- 退出码不变。

### `openlogos status --format json` 的新增字段

- 分层开启（`verify.layered.enabled: true`，任一档位）时，`data` 顶层新增 `release_debt` 与 `release_debt_reason`（见「共用对象」），取值与同一时刻 `openlogos layered status` 的相同。
- 分层未开启时这两个字段都不出现，输出与引入前相同；`status` 不为此读取验收历史或调用 git。
- 这两个字段不改变 `status` 的其他字段与退出码。

### 文本输出

- verify：门禁结论行的级别，简易档为「提案级（简易）/ proposal (lite)」；提案级通过时在「提案级通过不等于可以发布」之后追加全量回归提醒的一句。
- `layered status`：配置一栏增加档位；新增「本次验收集合预览」与「全量回归提醒」两段。
- `status`：分层开启时增加一行全量回归提醒。
- 提醒的文字：`count` 大于 0 时写明未覆盖的提案数与名称、平台、依据的发布级提交（没有时写「当前代码线在本平台尚无发布级通过记录」），并提示执行 `openlogos verify --release`；`count` 为 0 时写明当前代码线上的提案都已被发布级验收覆盖；`unattributed` 非空时另列；无法计算时写明原因。文字随 `locale` 输出中文或英文。
