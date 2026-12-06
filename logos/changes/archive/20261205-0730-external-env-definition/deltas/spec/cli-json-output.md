## ADDED — 外部环境定义（external-env-definition）

> 归属「`openlogos env list|show|check --format json`（environment-registry）」与 `openlogos deploy` / `deploy-done` / `status` 的既有 JSON 合同。本节只在设置了 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 时新增字段与错误码；未设置时各命令的 JSON 除 `timestamp` 与信封 `version` 外与引入前逐字一致。规则权威：`spec/environments.md` §17；功能规格 §2.130。

### env list / env show（data 新增，仅提供了外部定义时）

```jsonc
{
  "registry_path": "logos/environments.yaml",
  "registry_present": true,            // 含义不变：仓库登记表文件是否存在
  "external": {                        // 新增：外部定义
    "path": "/abs/path/external-environments.json",
    "sha256": "<64 位小写十六进制>",   // 文件字节的 SHA-256
    "source": "runlogos-team"          // 文件中的来源说明
  },
  "environments": [
    { "id": "staging", "name": "预发环境", "tier": "staging", "aliases": ["预发"],
      "source": "merged",              // 新增："repo" | "external" | "merged"
      "target_sha256": "<64 位>",       // 新增：仅 external / merged，目标指纹（§17.5）
      "current_ref": "…", "last_deploy": { /* DeployRecord */ }, "last_smoke": { /* SmokeRecord */ } }
  ]
}
```

- `env show` 的 `environment` 对象同样新增 `source` 与（external / merged 时）`target_sha256`，data 顶层新增 `external`；来源为 merged 时 `environment.deploy` 为仓库条目的部署配置，来源为 external 时不出现 `deploy`。
- 仓库登记表不存在而提供了外部定义时：`env list` 的 `registry_present` 为 false，`environments` 为外部定义的环境；`env show` / `env check` 不报 `ENV_REGISTRY_NOT_FOUND`。
- `current_ref` 与 `last_deploy` 按 §17.8 只取相容记录；`env show` 的历史（`history`）展示全部记录。

### DeployRecord 新增字段（可选）

| 字段 | 类型 | 出现条件 |
|---|---|---|
| `environment_source` | `"external"` | 该次部署的目标环境来自外部定义（首次受理时确定，§17.7） |
| `external_sha256` | string | 同上 |
| `external_target_sha256` | string | 同上 |

来源为仓库时三个字段都不出现。`deploy --format json` 的成功输出与 `deploy-done --format json` 的部署记录投影同样携带这三个字段。

### env check

- 外部定义可加载但非法、或与仓库合并冲突时，数据信封的 `data.errors[]` 逐条报 `ENV_FIELD_INVALID` / `ENV_DUPLICATE_ID_OR_ALIAS`，每项新增 `"source": "repo" | "external"`（合并冲突记 `external`），退出码 1。
- 提供了外部定义时，`data.errors[]` 中来自仓库登记表的项同样带 `"source": "repo"`；未提供外部定义时各项不带 `source`，与引入前逐字一致。
- `secrets` 存在性检查对 external / merged 环境按外部定义的密钥名执行。

### 错误码

| code | 位置 | 退出码 | 含义 |
|---|---|---|---|
| `ENV_EXTERNAL_INVALID` | 命令级错误信封 `error.code`（`env list`、`env show`、`env check`、`deploy`、`deploy-done`、`smoke`、`approve`、`accept`） | 1 | 外部定义无法加载：变量值不是绝对路径、文件不存在或不可读、不是合法 JSON、顶层不是对象、`schema` 不符、`environments` 不是数组；message 含变量名与路径 |
| `ENV_REGISTRY_INVALID`（既有） | 命令级错误信封 `error.code`（`env check` 以外的上述命令） | 1 | 外部定义可加载但字段非法或合并冲突时沿用；message 标明问题来自外部定义 |

### status

- 外部定义无法加载时：`environments` 为空数组，`environment_registry_error` 为 `{ "code": "ENV_EXTERNAL_INVALID", "message": "…" }`；可加载但非法时 `code` 为 `ENV_REGISTRY_INVALID`。退出码不因此改变。
- 提供了合法外部定义时，`environments[]` 各项新增 `source`（与 `env list` 同义）。
