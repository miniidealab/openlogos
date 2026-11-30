## ADDED — `openlogos layered` 命令组（layered-status-enable）

> 规则权威见功能规格 §2.113。三个子命令都在项目根执行。成功时标准输出只有一行 JSON 信封（同 §1.2）；失败时错误信封写到标准错误，退出码 1。`status` 供 RunLogos 等宿主直接读取。

### 共用对象：就绪问题项

```jsonc
{
  "severity": "blocker",            // "blocker" | "notice"
  "code": "main_path_invalid",      // 见下表
  "field": null,                    // 配置字段路径，如 "verify"、"verify.layered.main_path_max"；不适用时为 null
  "file": "logos/resources/test/core-S01-test-cases.md",   // 测试用例文档；不适用时为 null
  "id": "UT-S01-99",                // 涉及的用例编号；不适用或无法确定时为 null
  "line": 42,                       // 文档内 1 基行号；不适用时为 null
  "problem": "undefined_id",        // 主链路问题代码；不适用时为 null
  "detail": "…"                     // 说明文字，供人阅读，不作为判断依据
}
```

八个字段始终存在。

| `severity` | `code` | 情形 | 非空的定位字段 |
|---|---|---|---|
| `blocker` | `verify_not_object` | `verify` 已存在但不是对象 | `field`（`"verify"`） |
| `blocker` | `layered_not_object` | `verify.layered` 已存在但不是对象 | `field`（`"verify.layered"`） |
| `blocker` | `main_path_invalid` | 主链路小节的一个结构问题 | `file`、`line`、`problem`，能确定时有 `id` |
| `blocker` | `main_path_over_limit` | 主链路用例条数超过生效上限 | 无 |
| `notice` | `layered_field_invalid` | `verify.layered` 下一个子字段取值非法、已按缺省值处理 | `field` |
| `notice` | `runner_not_narrowed` | 上一次验收的结论为未收窄 | 无 |

`problem` 取值：`undefined_id`、`manual_case`、`not_ut_st`、`duplicate_id`、`duplicate_section`、`item_without_id`（与 verify `data.layers.main_path.problems[].code` 相同）。

数组顺序固定：阻塞项在前、提示在后；同类按上表顺序；`main_path_invalid` 各项按 `file`、`line` 升序。

### `openlogos layered status --format json`

```jsonc
{
  "command": "layered status",
  "version": "0.16.32",
  "timestamp": "2026-11-28T12:00:00.000Z",
  "data": {
    "cli_version": "0.16.32",
    "managed_assets": {                      // 本项目是否具备开关保护（与 enable / disable 共用的只读检查）
      "ok": true,                            // false 时 enable / disable 会以 LAYERED_SYNC_REQUIRED 拒绝
      "reason": null,                        // ok 为 false 时的原因，取值同 LAYERED_SYNC_REQUIRED 的 details.reason
      "paths": [],                           // 涉及的项目根相对路径，升序；ok 为 true 时为 []
      "action": null,                        // 需要处理时的说明文字，否则为 null
      "sync_stamp": "current"                // 同步戳自身的诊断："current" | "missing" | "stale" | "invalid"
    },
    "config": {
      "enabled": true,
      "main_path_max": 50,
      "shared_paths": ["**/package.json", "…"],
      "shared_paths_source": "default",      // "default" | "config"
      "invalid_fields": []                   // 如 ["verify.layered.main_path_max"]
    },
    "main_path": {
      "count": 12,
      "limit": 50,
      "files": ["logos/resources/test/core-S01-test-cases.md"],
      "problems": [                          // 结构问题；没有时为 []
        { "file": "logos/resources/test/core-S02-test-cases.md", "id": "UT-S02-99", "code": "undefined_id", "line": 42 }
      ]
    },
    "last_run": {
      "result": "narrowed",                  // "narrowed" | "not_narrowed" | "unknown"
      "reason": null,                        // result 为 "unknown" 时的原因代码，否则为 null
      "run_id": "20261128T115800123Z-verify-a1b2c3",   // 判读的那条记录；没有记录时为 null
      "started_at": "2026-11-28T11:58:00.123Z",        // 同上
      "proposal_slug": "demo-change",                  // 该记录所属提案；没有记录或记录不属任何提案时为 null
      "summary": {                           // 该记录的 layers 摘要；记录没有摘要或没有记录时为 null
        "expansion_level": "none",
        "execution_count": 7,
        "inside_result_count": 7,
        "outside_result_count": 0
      }
    },
    "readiness": {
      "ready": true,                         // 没有阻塞项
      "items": []                            // 就绪问题项数组
    },
    "warnings": []                           // 读取验收历史时的告警；没有时为 []
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `cli_version` | string | 当前执行的 CLI 版本，与信封 `version` 相同 |
| `managed_assets` | object | `enable` / `disable` 写入前所做的同一只读检查的结果（功能规格 §2.113.8A）：同步戳为当前版本，且本项目各宿主的 guard 文件与注册入口实际在位。`ok` 为 `false` 时，`enable` / `disable` 会以 `LAYERED_SYNC_REQUIRED` 拒绝；调用方应先提示用户在该项目执行 `openlogos sync` |
| `config.enabled` | boolean | 生效的开关值；`verify` / `verify.layered` 类型错误或 `enabled` 取值非法时为缺省值 `false` |
| `config.main_path_max` | integer | 生效的主链路上限 |
| `config.shared_paths` | string[] | 生效的共享路径清单 |
| `config.shared_paths_source` | string | `"config"`：取自项目配置（含空数组）；`"default"`：未配置或取值非法，使用缺省清单 |
| `config.invalid_fields` | string[] | 取值非法、已按缺省值处理的字段路径，升序 |
| `main_path.count` | integer | 全项目主链路用例条数（去重后的并集） |
| `main_path.limit` | integer | 等于 `config.main_path_max` |
| `main_path.files` | string[] | 含主链路小节的测试用例文档，项目根相对路径，升序 |
| `main_path.problems` | object[] | 每项 `{ file, id, code, line }` |
| `last_run.result` | string | 见下 |
| `last_run.reason` | string \| null | 见下表 |
| `last_run.run_id`、`started_at`、`proposal_slug`、`summary` | — | 取自判读的那条历史记录 |
| `readiness.ready` | boolean | `items` 中没有 `severity` 为 `blocker` 的项 |
| `readiness.items` | object[] | 就绪问题项 |

`data` 下七个顶层字段（`cli_version`、`managed_assets`、`config`、`main_path`、`last_run`、`readiness`、`warnings`）及上表各字段始终存在。`managed_assets` 不进 `readiness.items`，`readiness.ready` 不反映它。

`managed_assets.reason` 取值：`stamp_missing`、`stamp_stale`、`stamp_invalid`、`guard_asset_drift`、`hook_not_registered`；同时成立多个时取靠前的一个。`sync_stamp` 为 `"current"` 时 `ok` 仍可能为 `false`（某个 hook 运行文件被改动或过期，或注册入口缺失）。`guard_asset_drift` 覆盖各宿主的全部 hook 运行文件——注册指向的入口，以及入口加载的、实际执行判定的脚本（如 Qoder、WorkBuddy 的 `hooks/runtime.mjs` 与 `hooks/runtime.cjs`）；`paths` 指明具体是哪个文件：项目是否具备开关保护只看 `ok`。同一项目状态下，`ok` 为 `false` 时的 `reason`、`paths` 与 `enable` / `disable` 返回的 `LAYERED_SYNC_REQUIRED` 的 `details.reason`、`details.paths` 相同。

`last_run` 的取值（判读顺序见功能规格 §2.113.4）：

| `result` | `reason` | 情形 |
|---|---|---|
| `unknown` | `no_proposal_run` | 历史中没有提案级、非切片 checkpoint 的 verify 记录 |
| `unknown` | `run_aborted` | 该记录的 `outcome` 为 `aborted` |
| `unknown` | `no_layers_summary` | 该记录没有 `layers` 摘要（当时未开启分层，或记录产生于 0.16.32 之前） |
| `unknown` | `not_executed` | 该记录的 `result_source` 为 `none` |
| `unknown` | `results_reused` | 该记录的 `result_source` 为 `reused` |
| `unknown` | `expanded_to_full` | 该次扩大到全量 |
| `not_narrowed` | `null` | 集合外结果行数大于 0（不看集合内收到多少） |
| `narrowed` | `null` | 集合外结果行数为 0，集合内收到结果的用例数大于 0 |
| `unknown` | `no_results` | 集合外与集合内都没有收到结果 |

`narrowed` 的含义是「该次验收没有收到集合外的结果」，不保证入口没有执行集合外的测试文件。

`data.warnings`：读取验收历史时遇到损坏的记录，给出 `{ "code": "verification_history_corrupt", "path": "…", "message": "…" }`（既有 warning 码）；没有时为空数组。

退出码：0（报告已输出，包括 `ready` 为 `false`、`managed_assets.ok` 为 `false`）；1（`LAYERED_CONFIG_UNREADABLE`、用法错误）。

### `openlogos layered enable --format json`

```jsonc
{
  "command": "layered enable",
  "version": "0.16.32",
  "timestamp": "2026-11-28T12:00:00.000Z",
  "data": {
    "enabled": true,
    "changed": true,                 // 本次是否写了配置文件；前置检查通过且已开启时为 false
    "previous_enabled": false,       // 写入前 verify.layered.enabled 的值；字段不存在或不是布尔时为 null
    "config_path": "logos/logos.config.json",
    "main_path": { "count": 12, "limit": 50 },
    "active_change": null,           // 活跃提案的 slug；没有时为 null
    "notices": [],                   // 就绪问题项中 severity 为 notice 的项
    "hints": ["runner_must_select_files"]
  }
}
```

`hints` 取值（数组内按下表顺序）：

| 取值 | 何时出现 |
|---|---|
| `runner_must_select_files` | 本次写入成功（`changed: true`） |
| `main_path_empty` | 主链路用例为 0 条 |
| `active_change_next_verify_full` | `changed: true`、有活跃提案，且写入之后 `logos/logos.config.json` 中影响验收的内容与该提案起点相比确有差异（与 verify 判断共享验收配置变化的同一比较）：该提案此后的验收会扩大到全量（在提案内提交这次改动也一样）。写入之后的内容与提案起点相同时不出现，即使 `changed` 为 `true` |

### `openlogos layered disable --format json`

```jsonc
{
  "command": "layered disable",
  "version": "0.16.32",
  "timestamp": "2026-11-28T12:00:00.000Z",
  "data": {
    "enabled": false,
    "changed": true,                 // 本来未开启时为 false
    "previous_enabled": true,        // 字段不存在或不是布尔时为 null
    "config_path": "logos/logos.config.json",
    "active_change": null,
    "hints": ["layered_narrowing_off"]
  }
}
```

`hints` 取值：`layered_narrowing_off`（`changed: true`：分层收窄已关闭，提案级验收恢复为项目原有的验收范围）；`active_change_next_verify_full`（条件与 `enable` 相同：`changed: true`、有活跃提案，且写入之后的验收配置与该提案起点相比确有差异；关闭使配置回到提案起点的内容时不出现）。`changed: false` 时为空数组。

`layered_narrowing_off` 不表示全量：关闭后 verify 按项目既有规则确定范围，配置了按模块限定范围的项目仍按模块执行。消费方展示时不得写成「回到全量」。

### 错误码

| `error.code` | 命令 | 情形 | `error.details` |
|---|---|---|---|
| `LAYERED_CONFIG_UNREADABLE` | 三个子命令 | `logos/logos.config.json` 不存在、不是合法 JSON、根不是对象 | `{ "path": "logos/logos.config.json" }` |
| `LAYERED_SYNC_REQUIRED` | `enable`、`disable` | 本项目的托管资产不是当前 CLI 的版本：同步戳缺失、过期或无法解析，项目内的 guard 文件缺失或与随包副本不一致，或 hook 注册条目缺失 | `{ "reason": "stamp_missing" \| "stamp_stale" \| "stamp_invalid" \| "guard_asset_drift" \| "hook_not_registered", "paths": ["…"], "action": "…" }` |
| `LAYERED_NOT_READY` | `enable`、`disable` | 有阻塞项。`enable` 取全部阻塞项；`disable` 只取 `verify_not_object`、`layered_not_object` | `{ "blockers": [就绪问题项…] }` |
| `LAYERED_WRITE_FAILED` | `enable`、`disable` | 写入配置文件失败 | `{ "path": "logos/logos.config.json" }` |

- 四种错误退出码都是 1，配置文件字节与修改时间不变。
- **判定顺序**：`LAYERED_CONFIG_UNREADABLE` → `LAYERED_SYNC_REQUIRED` → `LAYERED_NOT_READY` → 开关是否已是目标值 → 写入（失败为 `LAYERED_WRITE_FAILED`）。因此开关已是 `true` 而有阻塞项时，`enable` 返回 `LAYERED_NOT_READY`，不返回 `changed: false` 的成功信封。
- `LAYERED_SYNC_REQUIRED` 的 `details.reason` 同时成立多个时取上列靠前的一个；`paths` 为涉及的项目根相对路径（同步戳、各宿主的 guard 文件或注册文件），升序。`reason` 与 `paths` 和同一状态下 `status` 的 `managed_assets.reason`、`managed_assets.paths` 相同。
- `LAYERED_SYNC_REQUIRED` 优先于 `LAYERED_NOT_READY` 与「已是目标值」：开关已是 `true`、项目未同步时，`enable` 返回 `LAYERED_SYNC_REQUIRED`，不返回 `changed: false` 的成功信封；同时还有主链路阻塞项时也返回 `LAYERED_SYNC_REQUIRED`，不列阻塞项。
- `enable` 的 `details.blockers` 与同一项目状态下 `status` 的 `readiness.items` 中 `severity` 为 `blocker` 的项逐项相同（`detail` 文字除外不作要求，其余七个字段相同、顺序相同）。
- 用法错误（不带子命令、未知子命令、未知选项、`--format` 取值非法）：用法写到标准错误，退出码 1，不输出信封。

### 验收历史记录的可选字段 `layers`

「共用对象：run」新增一个可选字段：

```jsonc
"layers": {                        // 可选；分层开启且完成的提案级 verify 记录（layered-status-enable）
  "expansion_level": "none",       // "none" | "module" | "full"
  "execution_count": 7,            // 本次执行集合的条数
  "inside_result_count": 7,        // 执行集合内收到结果的用例数（按用例编号去重）
  "outside_result_count": 0        // 集合外结果行数，同 verify data.layers.outside_result_count
}
```

- 0.16.32 起，分层开启、`level` 为 `"proposal"`、`outcome` 为 `"completed"` 的 verify 记录写入（含 `verify_mode` 为 `null`、`"final"`、`"slice-checkpoint"`）。未开启分层的 verify、发布级 verify、`aborted` 记录与 smoke 记录不写。
- 字段存在时四个子字段都必须存在且取值合法，否则该记录按损坏处理（`verification_history_corrupt`）。
- `schema` 标识不变。读取方遇到没有该字段的记录照常读取；0.16.32 之前的读取方忽略该字段。
- `history list` / `history show` 原样返回该字段；verify 的 `data` 不变。

### 消费方约定

- 是否可以开启看 `readiness.ready` 与 `managed_assets.ok`：两者都为 `true` 时 `enable` 才会进入写入；`status` 的退出码不表达是否就绪。
- 入口是否收窄只看 `last_run.result`；遇到未知的 `reason` 取值时按无法判断展示。
- 遇到未知的就绪问题 `code` 时，按其 `severity` 处理。
- `detail` 与 `hints` 对应的文字只供展示，不作为判断依据。
