## ADDED — 16. 部署前要求发布级验收通过（release-gate-and-shared-coverage）

> 来源变更：release-gate-and-shared-coverage（决策 C01、C02、C05）。功能规格 §2.116、场景 S43「部署前要求发布级验收通过」与 `spec/cli-json-output.md`「deploy / env 发布级验收门禁增量（release-gate-and-shared-coverage）」引用本节，不另立口径。本节扩展 §2.2、§5.2、§8、§9、§11.1、§12，被扩展处的既有条文不变。

### 16.1 字段与受门环境

- 环境条目新增可选字段 `require_release_pass`（布尔），与 `promote_from`、`require_approval` 同属门禁字段，§12.1 的规则一并适用：只在配置了 `deploy` 的环境上合法；须以普通键名书写（解析结果含该字段而原文不出现字段名字面量时按 `ENV_FIELD_INVALID` 拒绝）；违反时 `env check` 报 `ENV_FIELD_INVALID`，登记表按非法处理（§2.2）。
- **受门环境**（扩展 §12.1）：配置了 `promote_from`，或 `require_approval` 为 `true`，或 `require_release_pass` 为 `true` 的环境。只写了 `require_release_pass: false` 且没有其他门禁的环境不是受门环境。
- 自本节起 `require_release_pass` 不再是未知字段（不再产生 `ENV_UNKNOWN_FIELD`）。

### 16.2 发布级验收检查

- 适用：目标环境 `require_release_pass` 为 `true`，且本次不是 `--rollback`。没有越过本检查的参数；`--force-promote` 只越过 §12.3 的晋级检查。
- 判据：读取验收历史中的运行记录，以 `openlogos verify --release --check --commit <请求 commit>` 的同一实现判定请求 commit 在**本机平台**（`<process.platform>-<process.arch>`）上的发布级结论：只看有结论的发布级运行，同一 commit、同一平台以最近一次为准，结论为 PASS 才满足。
- 不满足：`DEPLOY_RELEASE_UNVERIFIED`，零执行、零写入；`details` 含 `environment`、`requested`、`platform`、`reason`（`no_conclusive_run` / `latest_failed` / `other_platform_only` / `other_commit_only`，取值与 `verify --release --check` 相同）、`latest_run_id`（该 commit 在本机平台上最近一次有结论的发布级运行，没有为 null）与 `verify_command`（`openlogos verify --release`，须在请求 commit 上、工作区干净时执行）。

### 16.3 检查位置、顺序与并发（扩展 §12.5）

- 位置同 §12.5：版本解析之后、密钥与脚本 / CI 检查之前做锁外检查，只用于提前报错；取得环境锁之后、script 执行 / ci 触发 / 登记未决记录之前重新判定，失败时释放环境锁并以 `DEPLOY_RELEASE_UNVERIFIED` 零执行结束。
- 顺序：晋级检查（§12.3）→ 发布级验收检查 → 审批检查（§12.4），锁外与锁内相同，任一失败即停。
- `--dry-run` 执行锁外检查，通过时 `plan.release_run_id` 给出将依据的运行；不取环境锁、不做锁内复核、不写任何文件。
- agent 方式：锁内复核通过后把 `release_run_id` 写入未决记录；`--complete --result done` 写出的记录携带它。`--complete` / `--abandon` / `--reconcile` 不重新检查。

### 16.4 deploy 记录字段（扩展 §5.2）

| 字段 | 类型 | 含义 |
|---|---|---|
| `release_run_id` | 字符串 \| null | 本次通过发布级验收检查所依据的发布级运行；`--rollback` 时为 null |

- 只在目标环境 `require_release_pass` 为 `true` 时写入 deploy 记录与未决记录；其他环境的记录不出现该字段。
- EnvView（§7.1）在环境条目写有 `require_release_pass` 时新增同名布尔字段。

### 16.5 `deploy-done`、`--auto` 与 guard

- `deploy-done --env` 对写有 `require_release_pass: true` 的环境以 `DEPLOY_DONE_GATED_ENV` 拒绝（§12.6，受门环境定义按 §16.1 扩展）。
- `--auto` 不放行本检查（`spec/change-management.md`「发布级验收门禁的硬停点」）：部署停在「发布级验收未满足」；AI 不得修改登记表关闭门禁、换环境或版本、改用手工部署或 `deploy-done`。满足本检查只能靠请求 commit 上的发布级 PASS；执行 `openlogos verify --release` 按 verify 既有的授权规则处理。不新增恢复机制、flow 节点、门或 marker。
- guard（扩展 §9）：`logos/environments.yaml` 中出现 `require_release_pass` 字段名时，该文件同样是门禁策略来源，按 §9 与 `spec/pretooluse-guard.md`「已配置门禁的环境登记表」处理。

### 16.6 错误码（扩展 §8）

| 代码 | 级别 | 触发 | 退出码 |
|---|---|---|---|
| `DEPLOY_RELEASE_UNVERIFIED` | error | 目标环境 `require_release_pass: true`，请求 commit 在本机平台上没有有效的发布级 PASS（含取得环境锁后复核时发现，§16.3）；`error.details` 见 §16.2 | 1 |

- `ENV_FIELD_INVALID` 的触发范围包含 `require_release_pass`（§16.1）。

### 16.7 发布级运行的级别变量

- `openlogos verify --release` 执行测试命令时，在其环境中注入 `OPENLOGOS_VERIFY_LEVEL=release`；提案级运行不注入（见 `spec/test-results.md`「发布级运行的级别变量」）。项目可据此在发布级运行中按锁文件安装依赖等。

### 16.8 兼容性

- 未写 `require_release_pass` 的项目，所有命令的输出、写入与行为与引入前逐字一致；账本只新增 deploy 记录的一个可选字段，旧记录原样有效。
- 已写了该字段的项目此前只得 `ENV_UNKNOWN_FIELD` 警告，升级后开始生效；在早于引入本节的 CLI 上该字段不生效，接入方应在发布准备中核对 `env show <id> --format json` 输出 `require_release_pass`。
