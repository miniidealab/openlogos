## ADDED — 17. 外部环境定义（external-env-definition）

> 来源变更：external-env-definition（Team 需求 openlogos #34 第 1 项；决策 C00、C02～C08）。本节允许由外部（如 RunLogos Team 的部署执行机）提供环境的治理字段，与仓库登记表按环境 id 合并后，供全部读环境的命令使用。不提供外部定义时，本规范其余各节的行为与输出逐字不变。

### 17.1 适用与边界

- 外部定义只承载环境的**治理字段**：身份、tier、显示信息、health 与版本地址、密钥变量名。部署脚本、参数（`deploy`）、冒烟用例、提案默认部署环境（§13）与按模块的环境归属（§14）仍只取仓库。
- **门禁口径（方案 A，决策 C00）**：外部定义不带部署审批、晋级、发布级验收、人工验收；这些门禁由派发方在派发前把关，CLI 不接受外部凭证。外部定义覆盖的环境不执行仓库登记表上同名环境的门禁字段。使用仓库登记表、未提供外部定义的本地流程，门禁照旧。
- CLI 不写入、不改写工作区内的 `logos/environments.yaml`，也不在工作区落盘合并结果。
- 外部定义只能由派发部署任务的执行机提供；AI 在任何模式下不得设置或提供外部定义（决策 C02，见 `spec/agents-md.md`「两档授权语义的『外部环境定义』硬红线条目」与 `spec/change-management.md`「外部环境定义硬红线」）。不改各宿主的 guard。

### 17.2 输入

- 环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 的值为外部定义文件的**绝对路径**。未设置或为空字符串时无外部定义。
- 每次命令运行时读取一次，不缓存、不写回。
- 相对路径、文件不存在或不可读，按外部定义无法加载处理（§17.6）。

### 17.3 文件格式

```json
{
  "schema": "openlogos/external-environments@1",
  "source": "runlogos-team",
  "environments": [
    {
      "id": "staging",
      "name": "预发环境",
      "tier": "staging",
      "aliases": ["预发"],
      "description": "Team 定义的预发环境",
      "health": "https://staging.example.com/healthz",
      "version": "https://staging.example.com/version",
      "secrets": ["STAGING_DEPLOY_TOKEN"]
    }
  ]
}
```

| 字段 | 必填 | 约束 |
|---|---|---|
| `schema` | 是 | 只接受 `openlogos/external-environments@1` |
| `source` | 是 | 非空字符串，来源说明（如 `runlogos-team`），只用于展示与留痕 |
| `environments` | 是 | 数组，可为空 |
| `environments[].id`、`name`、`tier`、`aliases`、`description`、`health`、`version`、`secrets` | 同 §2.2 | 必填与取值约束与 §2.2 同名字段相同 |

- 每个环境**只允许**上表八个字段。出现 `deploy`、`promote_from`、`require_approval`、`require_release_pass`、`manual_acceptance` 或任何其他字段，一律报 `ENV_FIELD_INVALID`（不是 `ENV_UNKNOWN_FIELD` 警告）。
- 顶层只允许 `schema`、`source`、`environments`；出现 `proposal_default_env` 或任何其他键同样报 `ENV_FIELD_INVALID`。
- 外部定义内部的 id 与 alias 须按 §2.2 全局唯一，冲突报 `ENV_DUPLICATE_ID_OR_ALIAS`。

### 17.4 合并规则

按环境 `id` 合并（大小写敏感）：

1. **两边都有的环境**（合并结果来源 `merged`）：
   - `name`、`tier`、`aliases`、`description`、`health`、`version`、`secrets` 取外部；
   - `deploy` 取仓库；
   - 仓库条目上的 `promote_from`、`require_approval`、`require_release_pass`、`manual_acceptance` 对该环境不生效：不构成受门环境（§12.1、§16.1），不做晋级、审批与发布级验收检查，不开启人工验收。
2. **只在外部的环境**（来源 `external`）：加入合并结果，不带 `deploy`；`openlogos deploy` 对它按 §11.1 报未配置部署。
3. **只在仓库的环境**（来源 `repo`）：原样保留，含其门禁。
4. **仓库登记表不存在**：外部定义单独构成登记表；`proposal_default_env` 为未配置。
5. **唯一性**：合并后 id 与 alias 仍须按 §2.2 全局唯一，冲突报 `ENV_DUPLICATE_ID_OR_ALIAS`（来源记为 `external`）。
6. **只取仓库的项**：
   - `proposal_default_env`（§13）只取仓库登记表，所指环境须在合并结果中存在。
   - 按模块的环境归属（§2.3、§14）：`deployment_gates.<module>.environments` 中的每一项**先只按仓库登记表解析**（别名在仓库内解析）并固定为仓库规范 id，再与合并结果关联；外部定义增删或转移别名，不改变仓库模块的归属，也不会让原本合法的声明失效。仓库登记表解析不到的项，再按外部环境的规范 `id` 精确匹配（不接受外部别名）；仍匹配不到才报 `ENV_GATE_REFERENCE_UNKNOWN`。
7. **脱敏集合**：外部 `secrets` 是执行机必备变量清单与视图展示值；部署日志与终端回显的遮盖集合取仓库条目与外部条目 `secrets` 名称的**并集**中当前进程已有值的变量，长度与遮盖规则沿用 §11.7。外部定义省略仓库已声明的密钥名，不削弱遮盖。跨进程补记时的遮盖集合见 §17.7。
8. **环境解析**（§3）：`--env` 按合并结果的 id 与 aliases 解析。

### 17.5 目标指纹

- 来源为 `external` 或 `merged` 的环境，其**目标指纹**为以下对象按键序 `tier`、`health`、`version`、`secrets` 序列化为 JSON（无空白）后的 SHA-256（小写十六进制）：
  - `tier`；`health`、`version`（缺省为 `null`）；
  - `secrets`：名称去重后按字典序排序的数组。
- `name`、`aliases`、`description` 只影响展示，不参与指纹。

### 17.6 校验失败与 fail-closed

仓库登记表非法时照旧非法，外部定义不能修补它。外部定义非法时**不回落**为只用仓库定义，分两类，复用既有两类输出：

| 情形 | 判定 | `env check` | 其余读环境的命令（`env list`、`env show`、`deploy`、`deploy-done`、`smoke`、`approve`、`accept`） | `status` |
|---|---|---|---|---|
| 外部定义无法加载 | 变量值不是绝对路径；文件不存在或不可读；不是合法 JSON；顶层不是对象；`schema` 不符；`environments` 不是数组 | 错误信封，`error.code=ENV_EXTERNAL_INVALID`，退出码 1 | 错误信封，`error.code=ENV_EXTERNAL_INVALID`，退出码 1，零副作用 | 不崩溃；`environments` 为空数组，`environment_registry_error.code=ENV_EXTERNAL_INVALID` |
| 外部定义可加载但非法 | 必填缺失、取值非法、出现不允许的字段、外部内部或合并后 id / alias 冲突 | 数据信封，`data.errors[]` 逐条报 `ENV_FIELD_INVALID` / `ENV_DUPLICATE_ID_OR_ALIAS`，每项带 `source`（`repo` / `external`），退出码 1 | 错误信封，`error.code=ENV_REGISTRY_INVALID`，退出码 1，零副作用；message 标明问题来自外部定义 | 不崩溃；`environment_registry_error.code=ENV_REGISTRY_INVALID` |

- 两类的 message 都含变量名 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 与文件路径。
- `deploy` 与 `approve` 在调用处构造错误信封的分支按上表两类取码，不再固定写 `ENV_REGISTRY_INVALID`。
- 「零副作用」同 §2.2：不写 marker、不写账本、不执行任何部署、不运行 `smoke.command`。

### 17.7 来源留痕

- **环境视图**：提供了外部定义时，`env list` / `env show` 的每个环境带 `source`（`repo` / `external` / `merged`），data 顶层带 `external`：`{path, sha256, source}`（`sha256` 为文件字节的 SHA-256，`source` 为文件中的来源说明）；来源为 `external` 或 `merged` 的环境另带 `target_sha256`（§17.5）。
- **部署记录**（扩展 §5.2，均可选）：

  | 字段 | 类型 | 含义 |
  |---|---|---|
  | `environment_source` | `"external"` | 目标环境来自外部定义（`external` 或 `merged`）；来源为 `repo` 时不写 |
  | `external_sha256` | 字符串 | 外部定义文件的 SHA-256 |
  | `external_target_sha256` | 字符串 | 目标环境的目标指纹（§17.5） |

- **身份在首次受理时确定**：三个字段在本次部署首次受理时与 `deploy_id` 一起确定，写入未决记录（§11.8）。agent 方式的 `--complete`、CI 的 `--reconcile`、`--abandon` 与部署报告都沿用未决记录中保存的值，不在后续调用时重读外部文件；后续调用未设置或改动了外部定义，也不改变该次部署的来源。
- **补记时的遮盖集合**（delta-r1 F1）：来源为 external 的部署在首次受理时，把 §17.4 ⑦ 的密钥名并集（只存**名称**，不存值）写入未决记录的 `mask_secret_names`。`--complete`、`--reconcile`、`--abandon` 写部署日志与终端回显时，遮盖集合取 `mask_secret_names` 与当时目标环境 `secrets` 名称的并集中当前进程已有值的变量，规则沿用 §11.7；补记进程未设外部定义时，首次外部定义中声明的变量照样被遮盖。来源为 repo 的未决记录不写该字段，行为不变。
- `openlogos deploy-done` 直接登记时，按该次命令解析到的目标环境写入同样三个字段。
- smoke 与 manual 记录按 `deploy_id` 关联到原部署，继承其来源，不单独写这些字段。
- 部署报告（`deployment-report.md` 的部署记录）在来源为外部定义时追加一行「环境来源: external（sha256 …，目标指纹 …）」。
- 来源为 `repo` 时以上字段与行都不写，既有记录与输出逐字不变。

### 17.8 账本记录的互认

账本仍按环境 id 聚合，`env show` 的历史照常展示全部记录（带来源）。依赖历史的判定只采信与当前目标环境**相容**的记录：

- **相容**：`environment_source` 相同（缺省视为 repo）；来源为 external 时，`external_target_sha256` 还须与当前定义的目标指纹相同。指纹不同即视为不同目标，从新定义下的第一条部署重新建立历史。
- **晋级**（§12.3）：读取上游已验证提交时，只采信来源为 repo 的部署及其关联 smoke。外部定义覆盖的环境不做晋级与审批检查。
- **审批消耗**（§12.4）：只由来源为 repo 的 done 部署推导；来源为 external 的部署不消耗本地审批。
- **当前版本与回滚**（§5.4、§11.6）：`current_ref`、`previous_ref` 与 `--rollback` 的目标只按相容记录计算。同 id 改指另一目标后首次成功部署时没有回滚候选，`--rollback` 以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝；第二次部署后只能回到该目标自己的上一版本。
- **smoke 与人工验收结果**按 `deploy_id` 归属原部署，随原部署的来源参与上述判定。
- 未使用外部定义的项目全部记录都是 repo，判定结果与引入前逐字一致。

### 17.9 错误码（扩展 §8）

| code | 退出码 | 含义 |
|---|---|---|
| `ENV_EXTERNAL_INVALID` | 1 | 外部定义无法加载（§17.6 第一类） |

### 17.10 兼容性

- 未设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 时，全部命令的行为、退出码与输出与引入前逐字一致（JSON 除 `timestamp` 与信封 `version` 外）。
- 账本新增字段均可选；早于本版本的读取方忽略未知字段，照常读取。
