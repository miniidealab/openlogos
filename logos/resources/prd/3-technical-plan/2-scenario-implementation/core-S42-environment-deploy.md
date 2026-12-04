# S42：按环境执行部署与回滚

> 模块：core｜来源：需求「S42: 按环境执行部署与回滚」、提案 `environment-deploy`（决策 C01～C13、C15，D13）｜格式权威：`spec/environments.md` §11

## 场景目标

让 OpenLogos 按登记表中每个环境的 `deploy` 配置真正执行部署：script 方式在目标版本的隔离工作树里运行仓库内受保护的部署脚本，ci 方式触发并观察 CI，agent 方式由 AI 执行但结果经 CLI 登记。部署可依附提案（提案通道），也可直接把一个版本发到某个环境（版本通道），回滚即重新部署上一个成功版本。每次部署（含失败与结果未知）都以已确认的版本事实写入本机账本。

## 参与者

- **用户 / RunLogos**：执行 `openlogos deploy`，或在环境面板中触发发布与回滚（经钥匙串注入密钥）。
- **deployment-designer Skill**：编写部署脚本、登记表 `deploy` 条目与部署方案，以 `env check` 与 `deploy --dry-run` 自验证。
- **deployment-executor Skill**：提案到达部署节点时调用 `openlogos deploy --env <id> --format json`；agent 方式按方案执行后调用 `--complete`。
- **OpenLogos CLI**：前置检查、环境占用、执行、记录、写部署报告与提案标记。
- **部署脚本 / CI 工作流**：仓库内受 guard 保护的执行内容；CI 工作流以 `openlogos-deploy-result` 回报实际部署的提交。
- **gh**：GitHub Actions 预设的调用工具。

## 前置条件

- 当前目录为 OpenLogos 项目根，且是 git 仓库。
- `logos/environments.yaml` 存在且合法，目标环境配置了 `deploy`。
- 提案通道另需活跃提案处于 ready-to-deploy（verify 通过、部署决策无冲突、`[deploy]` 任务齐全）。
- 部署所需密钥由进程环境提供（RunLogos 注入或用户 export）。

## 成功后置条件

- 账本追加一条 deploy 记录（`result=done`），`ref` 为已确认的部署版本或 null，`current_ref` 随之更新。
- 提案通道：部署报告追加本次结果，`[deploy]` 已勾选，`DEPLOY_DONE` 与账本记录同一 `deploy_id`。
- 环境占用已释放，隔离工作树已移除，完整日志位于 `logos/.openlogos-runtime/deploy-logs/<deploy_id>.log`。

## 时序图

```mermaid
sequenceDiagram
    participant U as 用户 / deployment-executor
    participant CLI as openlogos deploy
    participant REG as 登记表与账本
    participant RT as 运行态目录
    participant G as git
    participant X as 部署脚本 / CI（gh）
    participant DD as deploy-done 写入函数

    U->>CLI: deploy --env prod [--ref v1.0.4] [--rollback] [--dry-run]
    CLI->>REG: 加载登记表、解析 --env、读取 deploy 配置
    CLI->>REG: 读取账本（current_ref / previous_ref / 占用）
    CLI->>CLI: 判定通道，解析请求 commit（--rollback 取 previous_ref）
    CLI->>G: rev-parse、校验脚本在请求 commit 中存在且可执行
    CLI->>CLI: 检查密钥变量名、CI 可用性、提案通道可执行性
    alt dry-run
        CLI-->>U: 将要执行的内容（零写入）
    else 执行
        CLI->>RT: 占用环境（本地锁；ci 触发前写未决记录）
        alt script
            CLI->>G: worktree add --detach 请求 commit
            CLI->>X: 参数数组直接执行脚本（注入 OPENLOGOS_DEPLOY_*，超时杀进程树）
            X-->>CLI: 退出码与输出（遮盖密钥后写日志）
            CLI->>G: worktree remove
        else ci（github-actions）
            CLI->>X: gh api dispatch（return_run_details=true）
            X-->>CLI: run_id 与运行 URL
            CLI->>RT: 补写未决记录 run_id
            loop 每 poll_interval_sec，直到完成或超时
                CLI->>X: gh run view <run_id>
            end
            CLI->>X: gh run download <run_id> -n openlogos-deploy-result
            X-->>CLI: deployed_ref
        else agent
            CLI->>RT: 登记未决记录
            CLI-->>U: awaiting-agent 与部署方案位置
        end
        alt 版本通道或失败 / 结果未知
            CLI->>REG: 追加 deploy 记录（done / failed / unknown）
        else 提案通道成功
            CLI->>REG: 追加本次部署报告
            CLI->>DD: 勾选 [deploy]、清理旧 smoke 标记、追加账本、写 DEPLOY_DONE
        end
        CLI->>RT: 释放占用（ci 结果未知时保留未决记录）
        CLI-->>U: 结论、deploy_id、已确认版本、log_path
    end
```

## 步骤说明

1. **CLI** 解析参数并检查互斥（`--ref` 与 `--rollback`；`--complete` / `--abandon` / `--reconcile` 不与部署参数混用），违反报 `DEPLOY_ARGS_CONFLICT`；随后**先分流**（review delta-r1 F1）：带 `--complete`、`--abandon` 或 `--reconcile` 的是未决记录操作，只执行 Step 2 的登记表与 `--env` 检查后直接进入 Step 18 / Step 19，**不经过** Step 3 的占用检查与 Step 4～8 的通道、版本、脚本、密钥与提案检查，也不触发新的部署；其余为部署操作，按 Step 2 起顺序执行。
2. **CLI** 加载登记表（不存在 `ENV_REGISTRY_NOT_FOUND`，非法 `ENV_REGISTRY_INVALID`），`--env` 必填（`ENV_REQUIRED`），按 S41 规则解析（`ENV_UNKNOWN`），读取该环境 `deploy`（未配置 `DEPLOY_NOT_CONFIGURED`）。
3. **CLI**（部署操作）确认项目是 git 仓库（`DEPLOY_GIT_REQUIRED`），读取账本得到 `current_ref`、`previous_ref` 与该环境占用；已有未结束占用报 `DEPLOY_IN_PROGRESS`（script 方式持有者进程已退出的遗留锁先回收）。
4. **CLI** 判定通道：活跃提案处于 ready-to-deploy 时默认提案通道，否则版本通道；`--channel` 可显式指定。
5. **CLI** 解析请求 commit：`--ref` 经 `rev-parse <revision>^{commit}`（`ENV_REF_UNRESOLVED`）；提案通道未传 `--ref` 取 HEAD；版本通道必须 `--ref` 或 `--rollback`（`DEPLOY_REF_REQUIRED`）；`--rollback` 取 `previous_ref`（无则 `DEPLOY_ROLLBACK_TARGET_MISSING`）并强制版本通道。
6. **CLI** 按执行方式检查：script 脚本在请求 commit 的树中存在（`DEPLOY_SCRIPT_MISSING`）且带可执行位（`DEPLOY_SCRIPT_NOT_EXECUTABLE`）、in-place 时 HEAD 等于请求 commit 且工作区干净（`DEPLOY_WORKTREE_MISMATCH`）；ci 时 `gh` 可用、已登录、工作流存在（`DEPLOY_CI_UNAVAILABLE`）；github-actions 的调度 ref 按是否配置 `workflow_ref` 分开检查（review delta-r1 F2，规则同 `spec/environments.md` §11.4）——**显式配置** `workflow_ref` 时只检查该分支 / tag 在远端可解析、可调度，**不要求**它等于请求 commit（工作流可通过 inputs 接收并检出请求版本）；**缺省**时以请求版本本身的 tag 或分支名调度，要求远端解析出的 commit 等于请求 commit（只给了 commit 时拒绝）。不满足报 `DEPLOY_CI_REF_NOT_DISPATCHABLE`。实际部署版本一律只由 Step 12 读取的运行回报判定。
7. **CLI** 检查 `secrets` 声明的变量名全部存在于进程环境（`DEPLOY_SECRETS_MISSING`，只列名字）。
8. **CLI** 提案通道做可执行性检查：活跃提案、verify 通过、部署决策无冲突、`[deploy]` 任务存在、部署报告输出位置可写（沿用 deploy-done 前置错误码）；不要求部署报告已存在。
9. **CLI** `--dry-run` 时输出通道、请求 commit、脚本或工作流、参数展开结果、调度 ref，结束，不写任何文件。
10. **CLI** 生成 `deploy_id`，占用环境：写本地锁；ci 方式在发出触发请求之前写未决记录。
11. **CLI**（script）以 `git worktree add --detach` 在 `deploy-work/<deploy_id>` 检出请求 commit（in-place 时在当前工作区），以参数数组直接执行脚本，注入 `OPENLOGOS_DEPLOY_ENV / REF / ID / CHANNEL`，输出实时写终端与日志并遮盖已声明密钥值；超过 `timeout_sec` 终止整个进程树；结束后移除工作树（失败只警告）。成功即 `ref=ref_requested`、`ref_source=explicit`。
12. **CLI**（ci，github-actions）以 `gh api` 调用 dispatch 接口并带 `return_run_details=true`，取得 `run_id` 与运行 URL 并补写未决记录；缺运行身份记 `unknown`（`ci-run-id-missing`）并保留未决记录。按 `poll_interval_sec` 轮询 `gh run view <run_id>` 直到完成或 `timeout_sec` 到期：success 记 `done`，其他结论记 `failed`（`ci-failure`），观察超时记 `unknown`（`ci-observe-timeout`）。success 后以 `gh run download <run_id> -n openlogos-deploy-result` 读取 `deployed_ref`，等于请求 commit 才 `ref=ref_requested`、`ref_source=ci-reported`，否则 `ref` 为 null 并警告 `DEPLOY_REF_UNCONFIRMED`。provider: script 以触发 / 状态脚本完成同样流程。
13. **CLI**（agent）登记未决记录，返回 `awaiting-agent` 与部署方案位置，退出码 0；后续由 Step 18 完成。
14. **CLI**（版本通道，或任何通道的失败 / 结果未知）追加一条 deploy 记录：`channel`、`mode`、`ref_input`、`ref_requested`、已确认的 `ref` 与 `ref_source`、`result`、`rollback` / `rollback_from`、`duration_ms`、CI 运行身份与回报值、`failure_reason`、`log_path`。
15. **CLI**（提案通道，script / ci）向 `logos/resources/verify/deployment-report.md` 追加本次部署报告（成功与失败都写）。
16. **CLI**（提案通道成功）调用 deploy-done 的既有写入函数：快照 → 勾选 `[deploy]` → 清理旧 smoke 标记 → 追加账本（本次记录）→ 写 `DEPLOY_DONE`（同一 `deploy_id`），失败按快照恢复；部署已发生而记录失败时以 `DEPLOY_RECORD_FAILED` 结束。
17. **CLI** 释放占用（结果未知的 ci 部署保留未决记录），输出结论：成功退出码 0；失败 `DEPLOY_FAILED`、结果未知 `DEPLOY_RESULT_UNKNOWN`，退出码 1。
18. **CLI**（`--complete <deploy_id> --result done|failed`，未决记录操作）读取该环境未决记录，`deploy_id` 不匹配或没有记录报 `DEPLOY_PENDING_NOT_FOUND`；记录方式须为 agent。通道、请求提交与 slug 取自记录，不需要也不接受新的 `--ref`。`done` 时写入 `mode=agent`、`ref=ref_requested`、`ref_source=explicit` 的记录；记录为提案通道时要求其 slug 仍是活跃提案（否则 `NO_ACTIVE_CHANGE` / `CHANGE_NOT_FOUND`）且部署报告已存在（`DEPLOYMENT_REPORT_MISSING`），再走 Step 16 落标。`failed` 时只追加 `result=failed`、`failure_reason=agent-reported` 的记录。完成后删除未决记录。`--abandon <deploy_id>`（任何方式、不访问远程）同样先核对 `deploy_id`，追加 `result=unknown`、`failure_reason=abandoned` 的记录并删除未决记录。没有活跃提案时这些操作同样可用。
19. **CLI**（`--reconcile`，未决记录操作）读取该环境未决记录（没有则 `DEPLOY_PENDING_NOT_FOUND`），记录方式须为 ci；provider、`run_id` 与请求提交取自记录，不需要 `--ref`，没有活跃提案时同样可用。有 `run_id` 时（github-actions 先检查 `gh` 可用且已登录，`DEPLOY_CI_UNAVAILABLE`）查询远程状态：已完成则为同一 `deploy_id` 追加终态记录（`reconciled: true`，结果与版本证据同 Step 12）——记录为提案通道、结果 `done` 且其 slug 仍是活跃提案时经 Step 16 落标，否则只追加账本——并删除未决记录；仍在运行则报告 `still-running` 并保持占用。没有 `run_id` 时报告无法查询并保持占用，只能由 `--abandon` 解除。

## 异常与边界

### EX-42.1：登记表缺失、非法或环境未配置 deploy
- **触发条件**：登记表不存在、非法，`--env` 解析不到，或目标环境没有 `deploy`。
- **期望响应**：对应错误码、退出码 1。
- **副作用**：零执行、零写入。

### EX-42.2：deploy 字段非法
- **触发条件**：缺 `mode`、脚本路径为绝对路径或含 `..`、`args` 非字符串数组、未知占位符、出现 `run` / `command` / `shell` 等命令字符串字段。
- **期望响应**：`env check` 逐条报 `ENV_FIELD_INVALID`（`field` 形如 `deploy.script`）；`deploy` 按登记表非法拒绝。
- **副作用**：无。

### EX-42.3：参数冲突、版本缺失与回滚目标缺失
- **触发条件**：`--ref` 与 `--rollback` 同时给出；版本通道两者都缺；`--rollback` 时没有 `previous_ref`；`--ref` 无法解析。
- **期望响应**：`DEPLOY_ARGS_CONFLICT` / `DEPLOY_REF_REQUIRED` / `DEPLOY_ROLLBACK_TARGET_MISSING` / `ENV_REF_UNRESOLVED`。
- **副作用**：零执行、零写入。

### EX-42.4：脚本缺失、不可执行或 in-place 不一致
- **触发条件**：脚本不在请求 commit 的树中、无可执行位，或 in-place 时 HEAD 不等于请求 commit / 工作区有改动。
- **期望响应**：`DEPLOY_SCRIPT_MISSING` / `DEPLOY_SCRIPT_NOT_EXECUTABLE` / `DEPLOY_WORKTREE_MISMATCH`。
- **副作用**：零执行、零写入。

### EX-42.5：提案通道可执行性检查不满足
- **触发条件**：无活跃提案、verify 未通过、部署决策冲突、缺 `[deploy]` 任务。
- **期望响应**：沿用 deploy-done 前置错误码。没有任何旧部署报告**不**属于此类，首次部署照常执行。
- **副作用**：零执行、零写入。

### EX-42.6：密钥缺失
- **触发条件**：`secrets` 声明的变量名在进程环境中不存在。
- **期望响应**：`DEPLOY_SECRETS_MISSING`，`details.missing` 只列名字。
- **副作用**：零执行、零写入。

### EX-42.7：脚本非零退出或超时
- **触发条件**：脚本退出码非 0，或超过 `timeout_sec`。
- **期望响应**：`DEPLOY_FAILED`，`details` 含 `exit_code`、`timed_out`、`failure_reason`（`exit-code` / `timeout`）、`log_path`、已遮盖的输出尾部；超时时整个进程树被终止。
- **副作用**：账本追加 `result=failed`、`ref` 为 null 的记录，`current_ref` 不变；提案通道追加失败的部署报告，不勾选、不写 `DEPLOY_DONE`；隔离工作树被移除。

### EX-42.8：CI 结论失败、缺运行身份或观察超时
- **触发条件**：运行结论不是 success；dispatch 响应缺运行身份；轮询到 `timeout_sec` 仍未完成。
- **期望响应**：分别为 `DEPLOY_FAILED`（`ci-failure`）、`DEPLOY_RESULT_UNKNOWN`（`ci-run-id-missing` / `ci-observe-timeout`）。
- **副作用**：账本追加 `failed` / `unknown` 记录，`current_ref` 不变；结果未知时未决记录保留、环境保持占用，等待 `--reconcile` 或 `--abandon`。

### EX-42.9：CI 版本未确认
- **触发条件**：运行 success，但 `openlogos-deploy-result` 缺失、内容不合法，或 `deployed_ref` 不等于请求 commit（例如 `workflow_ref` 指向另一分支并按默认 checkout 部署，或调度提交等于请求提交但 checkout 显式检出了另一个 tag）。
- **期望响应**：成功退出，`ref` 为 null、`ref_source=unknown`，警告 `DEPLOY_REF_UNCONFIRMED` 列出请求版本与回报值。
- **副作用**：账本 `result=done`、`ci_reported_ref` 保留回报值；`current_ref` 变为 null，不能作为回滚目标，后续 smoke 不能 verified。

### EX-42.10：并发部署与远程仍在运行
- **触发条件**：同一环境已有进行中的部署；或 ci 远程运行仍在进行、本地观察已超时退出后再次部署。
- **期望响应**：`DEPLOY_IN_PROGRESS`，`details.holder` 给出持有者信息。script 方式持有者进程已退出的遗留锁被回收后可继续；ci 未决记录不随本地进程退出解除。
- **副作用**：第二次部署零执行。

### EX-42.11：部署成功但记录失败
- **触发条件**：账本追加、部署报告写入或 deploy-done 写入函数失败。
- **期望响应**：`DEPLOY_RECORD_FAILED`，`details.deployed=true`，给出 `deploy_id`、`ref` 与未能写入的记录原文，提示重新执行 `deploy` 或在提案通道执行 `deploy-done --env --ref` 补记。
- **副作用**：deploy-done 写入函数按快照恢复提案文件；不声称记录已完成。

### EX-42.12：agent 未决记录与放弃
- **触发条件**：agent 开始后未完成，或 `--complete` / `--abandon` 的 `deploy_id` 不匹配。
- **期望响应**：未决期间再次部署报 `DEPLOY_IN_PROGRESS`；不匹配报 `DEPLOY_PENDING_NOT_FOUND`。
- **副作用**：`--abandon` 追加 `result=unknown`、`failure_reason=abandoned` 记录并释放环境。

### EX-42.13：隔离工作树移除失败
- **触发条件**：部署结束后 `git worktree remove` 失败。
- **期望响应**：警告 `DEPLOY_WORKTREE_CLEANUP_FAILED`，不改变部署结论。
- **副作用**：工作树残留在运行态目录，可手动清理。

## 非目标与安全边界

- 晋级顺序与审批门禁由 S43（来源变更 environment-promotion-approval）承担，作为本场景前置链中的两项检查插入（见「晋级与审批检查（environment-promotion-approval）」）；未配置 `promote_from` / `require_approval` 的环境 `deploy` 不额外设门。
- `next --auto` 不直接执行 `openlogos deploy`；deployment-executor 调用它。
- 不读取本地密钥文件；只遮盖已声明密钥的值，脚本自行打印的其他敏感内容无法识别。
- 不做日志清理与团队共享部署状态；GitLab 等其他 CI 不做内置预设，经脚本适配接入。
- 登记表不承载可执行命令（D13）；CLI 不经 shell 执行。

## 追溯

- 需求：「S42: 按环境执行部署与回滚」；功能规格：§2.94；架构：「五十四、环境部署执行器」；决策：D13。
- 规范：`spec/environments.md` §2.2、§5、§7.1、§8、§11；`spec/cli-json-output.md`「`openlogos deploy --format json`」。
- 相关场景：S41（登记表与账本）、S21（deploy-done 写入函数）、S19（smoke 部署身份核对）、S11（环境视图）、S43（晋级与审批检查，来源变更 environment-promotion-approval）。
- 测试：`core-S42-test-cases.md`。

## 晋级与审批检查（environment-promotion-approval）

> 来源变更：environment-promotion-approval（决策 C01、C06、C07、C09，D14）。权威定义见 `spec/environments.md` §11.1、§12。本节修订前文步骤 1、5～9、10、13、14、18 的口径，其余步骤不变；完整时序见 S43。

### 参数（修订 Step 1）

- 新增 `--force-promote "<理由>"`：理由为空、目标环境未配置 `promote_from`，或与 `--rollback` 同用时报 `DEPLOY_ARGS_CONFLICT`；与未决记录操作（`--complete` / `--abandon` / `--reconcile`）混用同样报 `DEPLOY_ARGS_CONFLICT`。

### 前置链插入两项检查（修订 Step 5～9）

- Step 5 解析出请求 commit 之后、Step 6 的脚本 / CI 检查与 Step 7 的密钥检查之前，依次执行：
  1. **晋级检查**：环境配置了 `promote_from` 且不是 `--rollback`、未给 `--force-promote` 时，要求账本中上游环境存在一条 `verified=true` 且 `ref` 等于请求 commit 的 smoke 记录，否则 `DEPLOY_PROMOTION_UNVERIFIED`（details 含 `environment`、`promote_from`、`requested`、`upstream_current_ref`、`upstream_candidate_ref`）；给了 `--force-promote` 时跳过并在本次记录留痕。
  2. **审批检查**：环境配置了 `require_approval: true` 时（含 `--rollback`），要求账本中存在绑定该环境、该 commit 的未使用审批，否则 `DEPLOY_APPROVAL_REQUIRED`（details 含 `environment`、`requested`、`approve_command`）。
- 任一失败零执行、零写入；Step 9 的 `--dry-run` 同样执行这两项，通过时 plan 新增 `approval_id` 与 `promotion`（`{from, verified_ref}` 或 `{override_reason}`），不取锁、不写文件。

### 取锁后的最终授权（修订 Step 10、13）

- Step 10 取得环境锁之后、script 执行 / ci 触发（Step 11、12）或 agent / ci 登记未决记录（Step 10、13）之前，重读账本并重新执行上述两项检查：审批若已被其他部署使用，改按当时账本选取该 commit 的另一份未使用审批，没有则释放锁、以 `DEPLOY_APPROVAL_REQUIRED` 零执行结束；晋级检查同理。这一最终授权与随后的执行、成功记录或未决占用处在同一环境互斥边界内，部署期间不持有全局账本锁。
- agent 方式（Step 13）把最终授权得到的 `approval_id`、`promoted_from`、`promotion_override_reason` 写入未决记录。

### 记录字段（修订 Step 14、18）

- Step 14 与 Step 16 写出的 deploy 记录新增 `approval_id`（本次所用审批；未要求审批时为 null）、`promoted_from`（通过晋级检查所依据的上游环境 id；未配置或越过时为 null）、`promotion_override_reason`（`--force-promote` 的理由，或 null）。`result=done` 的记录即使用了其 `approval_id` 对应的审批，且使用单向——同一 `deploy_id` 之后的 `--abandon`（如成功落账后未决记录清理失败或进程中断）或补记不撤销（review delta-r1 F1）；从未成功时 failed / unknown 不使用。
- Step 18 的 `--complete --result done` 写出的记录取未决记录中的三个字段，从而使用该审批；`--complete` / `--abandon` / `--reconcile` 不重新检查晋级与审批。

### 异常补充

- **EX-42.14：晋级未验证或审批缺失**——期望：分别以 `DEPLOY_PROMOTION_UNVERIFIED`、`DEPLOY_APPROVAL_REQUIRED` 零执行、零写入结束；deployment-executor 停止并报告，不自批、不越过、不换环境或版本、不改用手工部署或 `deploy-done`；`--auto` 下同样停止（硬停点）。
- **EX-42.15：锁内复核发现审批已被使用**——触发：两个部署先后通过锁外检查，先取锁者已成功部署并使用了同一审批；期望：后取锁者以 `DEPLOY_APPROVAL_REQUIRED` 零执行结束；副作用：无。
- **EX-42.16：成功落账后对同一部署执行 `--abandon`**——触发：使用审批的部署已写入 `result=done`，未决记录删除失败或进程中断，用户以 `--abandon <deploy_id>` 解除遗留占用；期望：按 Step 18 追加 `unknown` / `abandoned` 记录并解除占用，所用审批仍为已使用，再次部署同一版本重新要求审批；副作用：账本多一条放弃记录。

## 按环境归属的部署通道（module-scoped-env-smoke）

> 来源变更：module-scoped-env-smoke（决策 C01；proposal-r1 F1、F2）。权威定义见 `spec/environments.md` §11.5、§14.4，功能规格 §2.98.5。本节修订 Step 1 之后的通道判定；未启用按模块区分的项目通道规则不变。

### 通道判定（修订 §11.5 默认通道）

- **默认通道**：活跃提案处于 `ready-to-deploy`，且（未启用，或 `--env` 解析出的环境属于提案模块的环境集合 E(提案模块)）→ 提案通道；否则版本通道。提案模块未声明环境时，默认通道恒为版本通道。
- **显式 `--channel proposal`**：`--env` 不属于 E(提案模块)（含提案模块未声明环境）→ `ENV_MODULE_MISMATCH`，零执行、零写入。
- **引用失效**：`--env` 所属模块（或提案通道下的提案模块）的声明含失效引用 → `ENV_GATE_REFERENCE_UNKNOWN`，在取锁与执行之前拒绝。
- 晋级与审批检查、环境占用、脚本 / CI 执行与账本写入均不变。

### 时序

```mermaid
sequenceDiagram
    participant U as 用户或 AI
    participant CLI as openlogos deploy
    participant P as core 活跃提案
    participant L as 部署账本

    U->>CLI: Step 1: deploy --env team-prod --ref C
    CLI->>CLI: Step 2: 启用判定，team-prod 属于 E(team)
    CLI->>P: Step 3: 读 core 提案阶段为 ready-to-deploy
    CLI->>CLI: Step 4: team-prod 不属于 E(core)，默认通道为版本通道
    CLI->>L: Step 5: 晋级、审批与占用检查后执行部署，账本记 slug 为 null
    CLI-->>U: Step 6: 部署成功，core 提案文件未被读写
```

### 异常与边界

- **core 提案 ready-to-deploy，部署 team 环境**：版本通道，不读写 core 提案的任何文件（`DEPLOY_DONE`、`[deploy]` 勾选、部署报告），core 的 `proposal_step` 不变；随后 team 的 smoke 见 S19「按模块限定 smoke」版本上下文。
- **显式 `--channel proposal --env team-prod`**（提案为 core）→ `ENV_MODULE_MISMATCH`。
- **team 提案 ready-to-deploy，部署 team-prod**：提案通道，行为与既有一致。
- **team 声明的引用失效**：部署 team-prod 前报 `ENV_GATE_REFERENCE_UNKNOWN`。

### 追溯

- 测试：`core-S42-test-cases.md`「按环境归属的部署通道测试」（UT-S42-26 起）。

## initial 模块的模块部署报告（module-scoped-phase-reports）

> 来源变更：module-scoped-phase-reports（决策 C01；proposal-r1 F1、F2 处置）。判据见功能规格 §2.99.3、§2.99.7，`spec/environments.md` §14.9。本节在既有结果判定与记录提交之后追加一步；通道判定、执行、共用部署报告的追加规则与账本格式不变。

### 场景目标

多模块项目中，`openlogos deploy` 的目标模块为 initial 模块 t 时，只在部署成功且本次必要记录全部提交成功之后，向 `<t>-deployment-report.md` 追加一段，作为 t 离开 phase.3-7 的凭据。提案通道与版本通道一致——initial 模块通常没有本模块提案，或另一模块有活跃提案，部署走的是版本通道。

### 参与者

- **用户 / RunLogos / deployment-executor**：执行 `openlogos deploy --env <id>`（含 `--ref`、`--reconcile`、`--rollback`、`--complete`）。
- **OpenLogos CLI**：定目标模块与通道、执行、判结果、提交记录、写模块部署报告。
- **部署账本**：`logos/.openlogos-runtime/deployments.jsonl`。
- **活跃提案目录**：仅提案通道读写。
- **模块部署报告**（`logos/resources/verify/<t>-deployment-report.md`）。

### 前置条件

- `logos-project.yaml` 登记了两个及以上模块；`resolveTargetModule` 给出 `mode: module` 且目标模块 t 为 `lifecycle: initial`（如 `--env team-prod` 唯一属于 team）。
- 既有部署前置满足（环境配置、晋级与审批、占用、脚本或工作流）。

### 成功后置条件

- 既有结果不变：账本 deploy 记录；提案通道另有共用部署报告段、`DEPLOY_DONE` 与 `[deploy]` 勾选。
- `<t>-deployment-report.md` 新增一段（文件不存在时先写标题）。script / ci 与共用报告同一段落格式；agent 完成段落写部署 id、环境、通道、方式、版本及来源、结果、记录时间。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户或 AI
    participant CLI as openlogos deploy
    participant X as 部署脚本 / CI
    participant L as 部署账本
    participant R as t-deployment-report.md

    U->>CLI: Step 1: deploy --env team-prod --ref C
    CLI->>CLI: Step 2: 目标模块 team（initial），core 有活跃提案时默认版本通道
    CLI->>X: Step 3: 晋级、审批、占用检查后执行
    X-->>CLI: Step 4: 结果 done / failed / unknown
    alt failed 或 unknown
        CLI->>L: Step 5a: 只追加账本记录（提案通道另追加共用报告诊断段）
        CLI-->>U: EX-MR.1：DEPLOY_FAILED / DEPLOY_RESULT_UNKNOWN，不写模块报告
    else done
        CLI->>L: Step 5b: 提交本通道必要记录（版本通道：账本；提案通道：共用报告、DEPLOY_DONE、勾选、账本）
        alt 记录提交失败
            CLI-->>U: EX-MR.2：DEPLOY_RECORD_FAILED，不写模块报告
        else 记录全部成功
            CLI->>R: Step 6: 追加一段模块部署报告
            CLI-->>U: Step 7: 输出部署结果
        end
    end
```

### 步骤说明

1. **用户或 AI** 执行 `openlogos deploy --env team-prod --ref C`。
2. **CLI** 按 `spec/environments.md` §14.3、§14.4 定目标模块与通道：team-prod 唯一属于 team；core 有活跃提案或没有活跃提案时，默认通道都是版本通道。
3. **CLI** 按既有规则完成晋级、审批、占用检查并执行脚本或触发 CI。
4. **CLI** 得到结果 done / failed / unknown。
5. **CLI** 按通道提交必要记录：版本通道只写账本；提案通道按既有顺序追加共用部署报告、写 `DEPLOY_DONE`、勾选 `[deploy]`、写账本。失败或结果未知时只追加账本（提案通道另追加共用报告诊断段），见 EX-MR.1。
6. **CLI** 结果为 done 且本通道记录全部提交成功后，若目标模块 t 是多模块项目中的 initial 模块，向 `<t>-deployment-report.md` 追加一段。同一规则适用于 `--reconcile` 补记成功、`--rollback` 成功与 agent 方式 `--complete <id> --result done`。
7. **CLI** 输出部署结果；JSON 字段集合不变。

### 异常与边界

#### EX-MR.1：部署失败或结果未知

- **触发条件**：脚本非零退出（`DEPLOY_FAILED`）、CI 观察超时或缺运行身份（`DEPLOY_RESULT_UNKNOWN`）、远程仍在运行（still-running）、`--abandon`、`--dry-run`、agent `--complete --result failed`。
- **期望响应**：既有输出与退出码；不创建、不追加 `<t>-deployment-report.md`，t 停在 phase.3-7；提案通道下共用报告照旧按实际结果追加。
- **副作用**：账本按既有规则记录。

#### EX-MR.2：部署成功但记录提交失败

- **触发条件**：结果 done，但账本写入失败（版本通道），或共用报告追加 / `DEPLOY_DONE` / 勾选 / 账本任一失败（提案通道）。
- **期望响应**：既有 `DEPLOY_RECORD_FAILED`；不写模块部署报告。之后 `--reconcile` 或重新部署成功并落账时才写。
- **副作用**：按既有规则（提案通道快照回滚）。

#### EX-MR.3：模块报告写入失败

- **触发条件**：落标与账本（或本通道必要记录）均已成功，`<t>-deployment-report.md` 无法发布（如正式路径被同名目录占用、临时文件写入中途失败）。
- **期望响应**：以 `DEPLOY_RECORD_FAILED` 退出，`details.module_report_path` 指明路径；已写入的标记与账本不回滚。模块报告以原子发布写入（delta-r1 F2），正式路径保持写入前的状态：首次发布失败时没有合格的模块部署报告，t 停在 phase.3-7，`status` 不判完成、`launch` 被拒绝，修复后重新执行同一部署命令；已有成功报告时追加失败，旧报告原样保留，阶段保持完成。
- **副作用**：标记与账本保留；正式路径上不留部分内容。

#### EX-MR.4：目标模块为 launched 模块或不限定模块

- **触发条件**：`--env prod` 属于 core（launched），或环境不属于任何模块且无活跃提案（`mode: project`）。
- **期望响应**：行为与修改前一致，不写任何模块部署报告。
- **副作用**：无。

#### EX-MR.5：版本通道不改动其他模块的提案

- **触发条件**：core 有 ready-to-deploy 的活跃提案，部署 team-prod 成功。
- **期望响应**：写 `team-deployment-report.md`；共用 `deployment-report.md` 不写（版本通道既有规则）；core 提案的 `DEPLOY_DONE`、`tasks.md` 与 `proposal_step` 不变。
- **副作用**：仅账本与模块报告。

### 追溯

- 需求：「S11/S13/S14/S19/S21/S42 多模块 initial 模块按模块阶段报告验收补充」AC-MOD-REPORT-04。
- 功能规格：§2.99.7。
- 测试：UT-S42-29 起、ST-S42-09 起。
