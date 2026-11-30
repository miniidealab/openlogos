## ADDED — deploy / env 发布级验收门禁增量（release-gate-and-shared-coverage）

> 来源变更：release-gate-and-shared-coverage（决策 C01）。以下字段与错误码只在目标环境的登记表条目写有 `require_release_pass` 时出现（`spec/environments.md` §16）；未写该字段的项目输出与引入前逐字一致，既有字段语义不变。字段语义与触发条件以 `spec/environments.md` §16 为准。

### deploy 错误码（release-gate-and-shared-coverage）

- 前置拒绝（零执行、零写入）新增一个带 `error.details` 的错误码，取得环境锁后复核失败时形态相同：

```jsonc
"error": {
  "code": "DEPLOY_RELEASE_UNVERIFIED",
  "message": "…",
  "details": {
    "environment": "prod",
    "requested": "<40 位 commit>",
    "platform": "darwin-arm64",              // 本机平台，<process.platform>-<process.arch>
    "reason": "no_conclusive_run",           // no_conclusive_run | latest_failed | other_platform_only | other_commit_only
    "latest_run_id": "<run_id> | null",      // 该 commit 在本机平台上最近一次有结论的发布级运行
    "verify_command": "openlogos verify --release"
  }
}
```

- 没有越过本检查的参数；`--force-promote` 的参数规则不变。

### deploy 成功输出新增字段（release-gate-and-shared-coverage）

- 目标环境 `require_release_pass: true` 时，`data` 新增 `release_run_id`（字符串或 null，`--rollback` 时为 null），取值与本次账本记录一致；`status=awaiting-agent` 时取值与未决记录一致。
- `status=dry-run` 时 `plan` 新增 `release_run_id`（将依据的运行，`--rollback` 时为 null）。

### env 与 status 视图字段（release-gate-and-shared-coverage）

- EnvView（`env list` 的 `environments[]`、`env show` 的顶层视图字段、`status` 的 `environments[]`）在该环境登记表条目写有 `require_release_pass` 时新增 `require_release_pass`（布尔）。
- `env show` 的 `history[]` 中 deploy 记录可带 `release_run_id`。
- `env check` 的 `errors[]` 新增 `require_release_pass` 的 `ENV_FIELD_INVALID` 条目（`field` 为字段名）。
- `spec/schema/status.schema.json` 覆盖新增的可选字段（不提升 `contract.version` 的 major）。
