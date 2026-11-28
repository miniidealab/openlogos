## ADDED — `openlogos select-tests --format json`（select-eligible-test-files）

> 规则权威见功能规格 §2.112。命令只读，供项目的测试入口读取；入口写法见 `spec/test-results.md`「按清单选文件的测试入口」。

### 输出

信封同 §1.2，`command` 为 `"select-tests"`。标准输出只有这一行 JSON；说明文字写到标准错误。

```jsonc
{
  "command": "select-tests",
  "version": "0.16.31",
  "timestamp": "2026-11-28T08:00:00.000Z",
  "data": {
    "narrowed": true,                  // 是否收窄
    "reason": null,                    // 不收窄的原因代码；已收窄时为 null
    "detail": null,                    // 对原因的说明文字；已收窄时为 null
    "eligible_ids": ["UT-S01-01"],     // 读到的清单，去重、升序；没有清单时为 null
    "files": ["tests/test_init.py"],   // 选中的文件，相对于执行命令时的当前目录，以 / 分隔，升序
    "missing_ids": []                  // 在候选文件中找不到的编号，升序
  }
}
```

### 字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `narrowed` | boolean | `true`：测试入口只应启动 `files` 中的文件，`files` 为空表示不启动任何文件。`false`：测试入口应执行原测试命令 |
| `reason` | string \| null | `narrowed` 为 `false` 时的原因代码，取值见下表；`narrowed` 为 `true` 时为 `null` |
| `detail` | string \| null | 说明文字，供人阅读，不作为判断依据；`narrowed` 为 `true` 时为 `null` |
| `eligible_ids` | string[] \| null | 从 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 读到的清单；没有清单时为 `null`，空清单时为 `[]` |
| `files` | string[] | `narrowed` 为 `false` 时恒为 `[]` |
| `missing_ids` | string[] | 仅 `reason` 为 `ids_not_found` 时非空 |

六个字段始终存在。

### `reason` 取值

| 取值 | 情形 |
|---|---|
| `no_eligible_list` | 变量未设置、为空串、不是合法 JSON、不是数组、含非字符串或空字符串元素 |
| `project_not_found` | 从当前目录向上找不到 `logos/logos.config.json`，或该文件无法解析 |
| `include_missing` | 没有给 `--include` |
| `test_roots_unavailable` | 没有配置 `sourceRoots.test`、其为空，或所列目录都不存在 |
| `file_unreadable` | 候选范围内有目录或文件读不出 |
| `ids_not_found` | 清单中至少有一个编号在全部候选文件里都找不到 |

同时成立多个时，取表中靠前的一个。清单最先判定：读到空清单（`[]`）时直接返回 `narrowed: true`、`files: []`，不落入 `project_not_found`、`include_missing` 等后面的各项。

### 三种典型输出

空清单（`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS='[]'`）——已收窄，执行零条：

```jsonc
"data": { "narrowed": true, "reason": null, "detail": null, "eligible_ids": [], "files": [], "missing_ids": [] }
```

没有清单：

```jsonc
"data": { "narrowed": false, "reason": "no_eligible_list", "detail": "…", "eligible_ids": null, "files": [], "missing_ids": [] }
```

清单中有找不到的编号：

```jsonc
"data": { "narrowed": false, "reason": "ids_not_found", "detail": "…", "eligible_ids": ["UT-S01-01", "UT-S01-99"], "files": [], "missing_ids": ["UT-S01-99"] }
```

### 退出码

| 退出码 | 情形 | 标准输出 |
|---|---|---|
| 0 | 已收窄（含 `files` 为空）；不收窄 | 上述 JSON |
| 2 | 参数错误：未知选项、`--format` 取值非法 | 无；用法说明写到标准错误 |

这个命令在找不到项目时不使用 `PROJECT_NOT_INITIALIZED` 错误信封，而是以 `project_not_found` 不收窄并退出 0：它由测试入口调用，任何拿不准的情况都应当让入口回到原测试命令。

### 消费方约定

- 只按 `narrowed` 与 `files` 决定启动什么；`narrowed` 不是 `true` 时一律执行原测试命令。
- 命令非零退出、或标准输出无法整体解析为 JSON 时，按不收窄处理。
- 遇到未知的 `reason` 取值时按不收窄处理。
