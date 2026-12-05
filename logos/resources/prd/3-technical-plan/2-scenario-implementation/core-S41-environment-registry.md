# S41：环境登记与查询

> 模块：core｜来源：需求「S41: 环境登记与查询」、提案 `environment-registry`（决策 C01～C08）｜格式权威：`spec/environments.md`

## 场景目标

让项目把研发环境（测试、预发、生产等）登记为可定义、可校验、可查询的实体：登记后 `deploy-done --env` 与 `smoke --env` 只接受登记过的环境（可用别名），并把每次部署与 smoke 写入本机账本；`env list | show | check` 与 `status --json` 只读展示「每个环境当前跑的是哪个版本、最近一次 smoke 是否已在该环境验证」，作为 RunLogos 环境面板的唯一数据源。

## 参与者

- **用户 / RunLogos**：编辑 `logos/environments.yaml`，执行或展示 `env` 查询与 `status` 视图。
- **deployment-designer Skill**：按部署方案产出登记表。
- **deployment-executor Skill**：按登记表解析目标环境，向 `deploy-done` / `smoke` 传 `--env <id>` 与 `--ref <实际部署版本>`。
- **OpenLogos CLI**：校验登记表、解析环境、写 `DEPLOY_DONE` 内容与账本、投影环境视图。
- **smoke runner**：读取注入的 `OPENLOGOS_SMOKE_ENV`，在结果行写 `target_environment`。

## 前置条件

- 当前目录为 OpenLogos 项目根（存在 `logos/logos.config.json`）。
- 启用环境管理时存在 `logos/environments.yaml`；不存在表示未启用，相关命令保持既有行为。
- `env` 命令只读，不要求活跃提案；`deploy-done` 的既有前置（活跃提案、verify、部署决策等）不变；`smoke` 沿用既有行为，活跃提案是可选上下文——没有活跃提案时照常执行，但不读 `DEPLOY_DONE`、不写账本、不产生已验证事实。

## 成功后置条件

- 登记表合法时，`env list` 输出全部环境及其 `current_ref`、`last_deploy`、`last_smoke`；`env show` 输出单个环境配置与最近 20 条历史；`env check` 报告格式、冲突、`deployment_gates` 引用与密钥变量名存在性（不含值）。
- `deploy-done --env <id|alias> [--ref <revision>]` 成功后，`DEPLOY_DONE` 为单行 JSON，账本追加一条 deploy 记录。
- 存在活跃提案时 `smoke --env <id|alias>` 得出门禁结论后，账本追加一条 smoke 记录，`verified` 只在「通过 + 环境证据 declared + 本次实际运行 smoke 命令产生新结果 + 部署环境已确认 + 版本已知」时为 true。
- `status --format json` 输出与 `env list` 同源的 `environments` 视图；任何查询不发起网络请求（`env check --probe` 除外）。

## 时序图

```mermaid
sequenceDiagram
    participant U as 用户或 RunLogos
    participant E as deployment-executor
    participant C as OpenLogos CLI
    participant F as 登记表 environments.yaml
    participant M as DEPLOY_DONE
    participant R as smoke runner
    participant L as 本机账本 deployments.jsonl

    U->>C: Step 1: openlogos env check
    C->>F: Step 2: 加载并校验登记表
    C-->>U: Step 3: 校验结果（错误、警告、密钥变量名存在性）
    E->>C: Step 4: openlogos deploy-done --env 测试 --ref R1
    C->>F: Step 5: 别名解析为 id test
    C->>C: Step 6: git rev-parse R1 为完整 commit
    C->>M: Step 7: 写单行 JSON（deploy_id、environment、ref、ref_source、recorded_at）
    C->>L: Step 8: 追加 deploy 记录（observed_head 仅观察）
    E->>C: Step 9: openlogos smoke --env test
    C->>M: Step 10: 读取并分类 DEPLOY_DONE，比对环境
    C->>R: Step 11: 运行 smoke.command（注入 OPENLOGOS_SMOKE_ENV=test）
    R-->>C: Step 12: 结果行（含 target_environment）
    C->>C: Step 13: 计算门禁与环境证据，写 SMOKE_PASS 或 SMOKE_FAIL
    C->>L: Step 14: 追加 smoke 记录（ref 继承 DEPLOY_DONE，计算 verified）
    U->>C: Step 15: openlogos env list 或 status --format json
    C->>L: Step 16: 顺序扫描完整账本，按环境聚合
    C-->>U: Step 17: 环境视图（current_ref、last_deploy、last_smoke）
```

## 步骤说明

1. **用户或 RunLogos** 执行 `openlogos env check`（可选 `<id|alias>`、`--probe`、`--format json`）。
2. **CLI** 加载 `logos/environments.yaml`，校验 `schema_version`、必填字段、id 格式、tier 取值、URL 协议、密钥变量名语法，以及 id / alias 不区分大小写的全局唯一性；未知字段记为 warning。
3. **CLI** 校验 `deployment_gates.<module>.environments` 中每项都能解析到登记环境，检查 `secrets` 声明的变量名是否存在于当前进程环境（只报名字与是否存在）；带 `--probe` 时对 `health`、`version` 发 GET（超时 5 秒）；输出全部 error 与 warning，存在 error 时退出码 1。
4. **deployment-executor** 部署成功并写部署报告后，执行 `openlogos deploy-done --env <id|alias> --ref <实际部署版本>`。
5. **CLI** 按 id、再按 alias 不区分大小写解析环境；解析不到报 `ENV_UNKNOWN`，未传 `--env` 报 `ENV_REQUIRED`，零副作用。
6. **CLI** 以 `git rev-parse <revision>^{commit}` 把 `--ref` 解析为完整 commit；失败报 `ENV_REF_UNRESOLVED`，零副作用；未传 `--ref` 时版本记为未知。
7. **CLI** 在既有 S21 前置全部通过后勾选 `[deploy]`、写 `DEPLOY_DONE` 单行 JSON。
8. **CLI** 向账本追加 deploy 记录，`observed_head` / `observed_dirty` 只作观察信息。
9. **deployment-executor** 经授权执行 `openlogos smoke --env <id|alias>`。
10. **CLI** 存在活跃提案时，在既有 smoke 前置之后读取 `DEPLOY_DONE`：旧空格式放行但部署环境未确认；合法新格式与本次环境不一致时登记表存在报 `SMOKE_ENV_MISMATCH`（无登记表不拒绝、只记未确认）；非空损坏报 `SMOKE_DEPLOY_MARKER_INVALID`；拒绝时不运行命令、不写 marker、不写账本。
11. **CLI** 运行 `smoke.command`，在登记表存在时注入 `OPENLOGOS_SMOKE_ENV=<id>`（含沙箱内执行）。
12. **smoke runner** 在每条结果行写 `target_environment` 声明实际验证的环境。
13. **CLI** 按既有判据计算门禁，再判定环境证据：任一声明不一致 → 门禁 FAIL（`SMOKE_ENV_EVIDENCE_MISMATCH`）；全部声明一致 → `declared`；存在缺失 → `missing`；写 `SMOKE_PASS` 或 `SMOKE_FAIL`。
14. **CLI** 存在活跃提案时向账本追加 smoke 记录：`ref` 继承所依据 `DEPLOY_DONE`，`fresh_results` 记录本次是否实际运行了 smoke 命令，计算 `verified`。
15. **用户或 RunLogos** 执行 `openlogos env list` / `env show` / `status --format json`。
16. **CLI** 顺序流式扫描完整账本，按环境保留最近 deploy、最近 smoke 与最近 20 条历史，跳过并计数损坏行。
17. **CLI** 输出环境视图；`status` 不发起网络请求。

## 异常与边界

### EX-41.1：登记表不存在
- **触发条件**：项目根下没有 `logos/environments.yaml`。
- **期望响应**：`env list` 返回空数组（退出码 0）；`env show` / `env check` 报 `ENV_REGISTRY_NOT_FOUND`（退出码 1）；`deploy-done`、`smoke`、`status` 行为不变。
- **副作用**：无。

### EX-41.2：登记表非法
- **触发条件**：YAML 无法解析、顶层不是映射、`schema_version` 不为 1、必填字段缺失、字段非法或 id / alias 冲突。
- **期望响应**：`env` 命令、`deploy-done`、`smoke` 报 `ENV_REGISTRY_INVALID`（`env check` 逐条点名 `ENV_FIELD_INVALID` / `ENV_DUPLICATE_ID_OR_ALIAS`），退出码 1；`status` 正常完成，`environments` 为空数组并输出 `environment_registry_error`。
- **副作用**：无；不回落为「未启用」。

### EX-41.3：未知字段
- **触发条件**：登记表含规范未定义的字段。
- **期望响应**：warning `ENV_UNKNOWN_FIELD`，不影响其他判定与退出码。
- **副作用**：无。

### EX-41.4：环境解析失败
- **触发条件**：登记表存在时 `--env` 或 `env show` 参数既不是 id 也不是 alias；或 `deploy-done` / `smoke` 未传 `--env`。
- **期望响应**：`ENV_UNKNOWN` / `ENV_REQUIRED`，退出码 1，消息列出全部可用 id；不做单环境默认推断。
- **副作用**：无。

### EX-41.5：`--ref` 无法解析
- **触发条件**：`deploy-done --ref` 指向不存在的提交、当前目录不是 git 仓库，或解析结果不是 commit。
- **期望响应**：`ENV_REF_UNRESOLVED`，退出码 1。
- **副作用**：无（不勾选、不写 marker、不写账本）。

### EX-41.6：部署后 HEAD 改变
- **触发条件**：`deploy-done --env test --ref R1` 之后 HEAD 变为 R2，再执行 `smoke --env test`。
- **期望响应**：smoke 记录 `ref=R1`，`observed_head=R2` 仅作观察。
- **副作用**：无额外副作用。

### EX-41.7：账本存在损坏行或低频环境被大量记录隔开
- **触发条件**：账本有无法解析或缺字段的行；或 prod 记录之后其他环境追加超过 1000 条记录。
- **期望响应**：损坏行跳过并计入 `corrupt_lines`；prod 的视图与历史仍正确。
- **副作用**：无。

### EX-41.8：`--probe` 失败
- **触发条件**：`health` / `version` 请求失败、超时（5 秒）或返回非 2xx。
- **期望响应**：报 `ENV_PROBE_FAILED` 并点名环境与地址，退出码 1；其他检查照常输出。
- **副作用**：无。

### EX-41.9：密钥变量缺失
- **触发条件**：`secrets` 声明的变量名不在当前进程环境中。
- **期望响应**：报 `ENV_SECRET_MISSING`，输出只含变量名与 `present=false`。
- **副作用**：无；任何输出不含密钥值。

### EX-41.10：已显式配置 `guard.exempt` 的项目编辑登记表
- **触发条件**：`logos.config.json` 显式写出 `guard.exempt` 且不含 `logos/environments.yaml`。
- **期望响应**：该文件仍按受保护文件处理；用户经保护范围命令手动添加该路径后才获得内置默认的豁免行为。
- **副作用**：无。

## 非目标与安全边界

- 本场景不执行部署：部署执行、版本通道与回滚由 S42（来源变更 environment-deploy）承担，本场景提供其登记表 `deploy` 字段校验与账本读取（见「部署配置与部署记录扩展（environment-deploy）」）；晋级顺序与审批门禁由 S43（来源变更 environment-promotion-approval）承担，本场景提供其两个登记表字段的校验、`approval` 记录读取与审批使用推导（见「晋级与审批字段（environment-promotion-approval）」）。
- 不提供 `env add` / `env remove`；不存储、不注入、不输出密钥值。
- 账本只由 CLI 写入（位于 AI 编辑工具恒阻断的 `logos/.openlogos-runtime/`），不进 git、不同步。
- 已配置 `promote_from` 或 `require_approval` 的登记表是门禁策略来源，不再适用 `guard.exempt` 豁免，AI 对它的直接修改与删除须经宿主原生审批（S43、S09，决策 C11）；未配置门禁的登记表保持现有豁免。

## 追溯

- 需求：`core-01-requirements.md`「S41: 环境登记与查询」。
- 功能规格：§2.93；架构：「五十三、环境登记表与部署账本」；规范：`spec/environments.md`。
- 测试：UT-S41-01～UT-S41-19、ST-S41-01～ST-S41-05（`core-S41-test-cases.md`）；相关：UT-S21-12～UT-S21-19、ST-S21-05，UT-S19-58～UT-S19-67、ST-S19-25～ST-S19-27，UT-S11-96～UT-S11-100、ST-S11-52。
- 部署执行：场景 S42（`core-S42-environment-deploy.md`）、功能规格 §2.94、`spec/environments.md` §11。
- 晋级与审批：场景 S43（`core-S43-environment-promotion-approval.md`）、功能规格 §2.95、`spec/environments.md` §12。

## 部署配置与部署记录扩展（environment-deploy）

> 来源变更：environment-deploy（决策 C06、C08，D13）。权威定义见 `spec/environments.md` §2.2、§5.2、§5.4、§7.1、§11.2。本节修订前文步骤 2、16、17 的口径，其余步骤不变。

### 登记表 `deploy` 字段校验（修订 Step 2）

- `environments[].deploy` 不再是未知字段：`env check` 与 `deploy` 共用同一校验，按 `spec/environments.md` §11.2 检查 `mode` 必填与取值、各方式的必填字段、脚本路径（仓库相对、不含 `..`、不越出仓库）、`args` 为字符串数组且占位符合法、`timeout_sec` 范围、`inputs` 为字符串映射。
- 出现命令字符串类字段（`run`、`command`、`shell` 等）报 `ENV_FIELD_INVALID`，不按未知字段放行（D13）；`deploy` 内其他未知子字段仍只报 `ENV_UNKNOWN_FIELD`。
- 校验失败时登记表按非法处理（`ENV_REGISTRY_INVALID`），`deploy-done`、`smoke`、`deploy` fail-closed，`status` 输出 `environment_registry_error`。
- 配置了 `deploy` 的环境，`env check` 另报告声明密钥的存在性（只报名字）与 ci 方式的 `gh` 可用性。

### 账本读取扩展（修订 Step 16）

- deploy 记录可由 `deploy-done` 或 `deploy` 写出：`result` 为 `done` / `failed` / `unknown`，版本通道记录的 `slug` 为 null，`ref_source` 可为 `ci-reported`；扩展字段按 `spec/environments.md` §5.2 校验，不合格的行整行跳过并计入 `corrupt_lines`。
- 同一 `deploy_id` 的多条记录（结果未知后经 `--reconcile` / `--abandon` 补记）以最后一条为准。
- 流式扫描中维护两个槽位：`current_ref` 取最近一条 `result=done` 记录的 `ref`（该记录 `ref` 为 null 时为 null，不沿用更早版本）；`previous_ref` 取再往前最近一条成功、版本已确认且不等于 `current_ref` 的记录的 `ref`，不受 20 条历史窗口限制。失败与未知记录进入历史与 `last_deploy`，但不改变这两个槽位。
- 读取方同时读取运行态目录的环境锁与未决记录，得到 `deploy_in_progress`。

### 环境视图新增字段（修订 Step 17）

- 部署执行已启用（`spec/environments.md` §1）时，EnvView 新增 `previous_ref`、`deploy_mode`（登记表 `deploy.mode`，该环境未配置为 null）、`deploy_in_progress`；未启用时视图字段集与取值与引入前逐字一致（review delta-r1 F3）。启用时`last_deploy` 新增 `result`、`channel`、`mode`、`ref_requested`、`failure_reason`（旧形态记录为 null）。`env list`、`env show`、`status` 输出一致。
- `spec/schema/status.schema.json` 覆盖 `environments`、`environment_ledger`、`environment_registry_error` 与本节新增字段。

### 异常补充

- **EX-41.11：`deploy` 含命令字符串字段**——触发：环境项 `deploy` 写了 `run: ./deploy.sh`；期望：`env check` 报 `ENV_FIELD_INVALID`（`field=deploy.run`），`deploy` / `deploy-done` / `smoke` 按登记表非法拒绝；副作用：无。
- **EX-41.12：账本含 0.16.3 不认识的记录**——触发：账本含 `result=failed`、`slug=null` 或 `ref_source=ci-reported` 的记录；期望：本版本按 §5.4 正常读取；0.16.3 的读取方计入 `corrupt_lines` 并跳过，不崩溃。

## 晋级与审批字段（environment-promotion-approval）

> 来源变更：environment-promotion-approval（决策 C06～C08、C11）。权威定义见 `spec/environments.md` §2.2、§5.2、§5.4、§7.1、§12。本节修订前文步骤 2、16、17 与 EX-41.3、EX-41.10 的口径，其余步骤不变。

### 两个字段的校验（修订 Step 2）

- `environments[].promote_from` 与 `environments[].require_approval` 不再是未知字段，`env check` 与 `deploy` 共用同一校验：
  - 两个字段只在配置了 `deploy` 的环境上合法，否则 `ENV_FIELD_INVALID`；
  - `promote_from` 为字符串，且必须等于登记表中另一个环境的 `id`（不接受 alias），不得等于自身；
  - 沿各环境的 `promote_from` 前进不得回到出发环境（成环），成环时对环上每个环境报 `ENV_FIELD_INVALID`；
  - `require_approval` 为布尔值；
  - 两个字段必须以普通键名书写：解析出某环境含 `promote_from` / `require_approval`，而登记表原文不含该字段名的字面量（如 `"require_\u0061pproval": true` 这类转义键）时报 `ENV_FIELD_INVALID`，保证 CLI 认定的门禁在原文中必有可被 guard 识别的字段名（review delta-r1 F2）。
- 校验失败时登记表按非法处理（`ENV_REGISTRY_INVALID`），`deploy-done`、`smoke`、`deploy`、`approve` fail-closed，`status` 输出 `environment_registry_error`。

### 账本读取扩展（修订 Step 16）

- 新增 `kind=approval` 记录，按 `spec/environments.md` §5.2 校验（`approval_id` 非空、`ref` 为 40 位 commit、`ref_input` 为字符串、`approver` / `note` 为字符串或 null），不合格的行整行跳过并计入 `corrupt_lines`。
- 同一次流式扫描中按环境维护：
  - 未使用审批：审批写入后，该环境出现过 `ref_requested` 等于审批 `ref`、`result=done` 的 deploy 记录即视为已使用；使用单向，同一 `deploy_id` 之后的 unknown / abandoned 记录不撤销（review delta-r1 F1）；从未出现成功记录时 failed / unknown 不使用；
  - 已验证 commit 集合：该环境 smoke 记录中 `verified=true` 的 `ref`；
  - 晋级候选：该环境最近一条 `verified=true` smoke 记录的 `ref`。
- deploy 记录可选字段 `approval_id`、`promoted_from`、`promotion_override_reason` 按 §5.2 校验。

### 环境视图新增字段（修订 Step 17）

- 环境配置了 `promote_from` 或 `require_approval` 时，EnvView 新增 `promote_from`、`require_approval`、`open_approvals`（数组：`approval_id`、`ref`、`approver`、`note`、`recorded_at`）与 `promotion`（`{from, candidate_ref}`，未配置 `promote_from` 时为 null）；未配置两个字段的环境视图字段集与取值与引入前逐字一致。`env list`、`env show`、`status` 输出一致，`spec/schema/status.schema.json` 覆盖这些字段。
- `env check` 报告两个字段的校验问题与 `promote_from` 成环。

### 异常补充

- **EX-41.13：`promote_from` 引用不存在、指向自身或成环**——触发：prod `promote_from: stage`（未登记），或 `promote_from: prod`，或 staging 与 prod 互为上游；期望：`env check` 报 `ENV_FIELD_INVALID`（`field=promote_from`），`deploy` / `deploy-done` / `smoke` / `approve` 按登记表非法拒绝；副作用：无。
- **EX-41.14：门禁字段出现在未配置 `deploy` 的环境上**——触发：test 未配置 `deploy` 却写了 `require_approval: true`；期望：`ENV_FIELD_INVALID`；副作用：无。
- **EX-41.15：账本含 0.16.4 不认识的审批记录**——触发：账本含 `kind=approval` 的记录；期望：本版本按 §5.4 正常读取；0.16.4 的读取方计入 `corrupt_lines` 并跳过，不崩溃。
- **EX-41.16：AI 编辑已配置门禁的登记表**——触发：登记表任一环境配置了门禁，AI 以 Edit / Write 修改或以 shell 删除该文件；期望：不适用 `guard.exempt` 豁免、不以活跃提案放行，交互模式下由宿主弹窗请用户批准，其他模式阻断（S09、S43）；副作用：被阻断时文件不变。
- **EX-41.17：门禁字段以转义键写出**——触发：prod 写 `"require_\u0061pproval": true`（合法 YAML，解析为 `require_approval`，原文不含字段名字面量）；期望：`env check` 报 `ENV_FIELD_INVALID`（`field=require_approval`），`deploy` / `deploy-done` / `smoke` / `approve` 按登记表非法拒绝；guard 因原文含反斜杠字符按已配置门禁保护该文件；副作用：无。
- **EX-41.18：成功使用审批后对同一部署执行 `--abandon`**——触发：使用审批 P 的部署 D1 已写入 `result=done`，未决记录删除失败或进程中断，用户随后 `--abandon D1`；期望：账本追加 D1 的 `unknown` / `abandoned` 记录并解除占用，P 仍为已使用，不出现在 `open_approvals`；副作用：无。

## 提案默认部署环境（proposal-default-environment）

> 来源变更：proposal-default-environment（决策 C01～C09，D15）。权威定义见 `spec/environments.md` §2.2、§7.2、§13。本节修订前文步骤 2、17 的口径，并新增 change-writer 读取默认环境的时序；其余步骤不变。

### 字段校验（修订 Step 2）

- 登记表顶层新增可选字段 `proposal_default_env`，不再按未知字段警告；`env check` 与所有加载登记表的命令共用同一校验：
  - 缺省或 `null` 表示未配置；
  - 配置时必须为字符串，且与登记表中某个环境的 `id` 完全相等（不接受 alias，不做大小写归一）；
  - 对所指环境的其他配置不加限制：可以未配置 `deploy`，也可以配置 `promote_from` / `require_approval`；
  - 不要求以普通键名书写（该字段不受 guard 保护，决策 C03）。
- 校验失败时 `env check` 报 `ENV_FIELD_INVALID`（`field=proposal_default_env`，不带 `environment`），登记表按非法处理（`ENV_REGISTRY_INVALID`），`deploy-done`、`smoke`、`deploy`、`approve` fail-closed，`status` 输出 `environment_registry_error`。

### `env list` 与 `env show` 输出（修订 Step 17）

- 登记表配置了 `proposal_default_env` 时，`env list --format json` 的 data 顶层输出 `proposal_default_env`（环境 id）；文本模式在该环境行后标注「（提案默认）」/「(proposal default)」。
- 未配置时 data 不含该键；`env show`、`env check` 的 data 与 `status` 都不输出 `proposal_default_env`。
- `env show <id> --format json`：该环境配置了 `deploy` 时，`environment` 对象另含经校验的 `deploy` 配置（`mode`、`script`、`provider`、`workflow`、`trigger_script`、`status_script`、`plan_section` 等），即登记表实际引用；未配置 `deploy` 时不输出该键，输出与引入前一致。这是 change-writer 在提案阶段取得部署引用的唯一结构化来源（proposal delta-r1 F1）。

### change-writer 读取默认环境的时序

```mermaid
sequenceDiagram
    participant U as 用户
    participant W as change-writer
    participant C as OpenLogos CLI
    participant F as 登记表 environments.yaml
    participant D as 已合并部署方案与配置
    participant P as proposal.md

    U->>W: Step D1: 描述变更（未指定目标环境，也未说「这次不部署」）
    W->>C: Step D2: openlogos env list --format json
    C->>F: Step D3: 加载并校验登记表（含 proposal_default_env）
    C-->>W: Step D4: proposal_default_env；随后 env show <id> --format json 返回 environment.deploy、current_ref、门禁字段
    W->>D: Step D5: 逐项核对部署方式、回滚、smoke 证据的已批准依据
    W->>P: Step D6: 写部署决定（目标环境 source: policy，影响环境写环境 id）
    W->>U: Step D7: 仅就缺依据的项合并提问一次（依据齐全时不提问）
    U-->>W: Step D8: 回答缺项
    W->>P: Step D9: 以 source: user 记录回答，澄清完成
```

1. **用户** 描述变更；需求中明确指定目标环境或「这次不部署」时，按用户原话记录（`source: user`；不部署时把理由写入「部署原因」，最终提案为不部署、`tasks.md` 不含 `[deploy]` 段），不进入后续默认环境步骤。各模式（含 `--auto`）相同。
2. **change-writer** 执行 `openlogos env list --format json`（只读，不要求活跃提案）。自 default-deploy-env-and-spec-debt 起（D16）：取得适用的 `proposal_default_env`（按模块区分启用时须属于提案模块）时，本提案默认需要部署到该环境，纯文档、纯规格类提案也不例外；change-writer 自己认为不需要部署不构成覆盖，不生成待确认问题。无适用默认环境时，是否需要部署仍按变更内容判断。
3. **CLI** 加载并校验登记表；登记表非法时 change-writer 不采用默认值，按既有规则向用户询问目标环境，并提示先修复登记表。
4. **CLI** 返回 `proposal_default_env`；无该字段或无登记表时 change-writer 维持既有必问。目标环境确定后，change-writer 再执行 `openlogos env show <id> --format json`，取得 `environment.deploy`（实际部署引用，不存在即未配置 `deploy`）、`current_ref`、`promote_from`、`require_approval`。
5. **change-writer** 以默认环境为目标，逐项核对其余三项的依据，只认已合并规格与结构化配置（合并时已经过人工批准），本提案自己新写的部署方案不算：
   - 部署方式：`environment.deploy.mode` 为 script / ci 时以 `environment.deploy` 中的 `script`、`workflow`、`trigger_script`、`status_script` 所指受保护脚本或工作流为依据；为 agent 时 `environment.deploy.plan_section` 所写标题须在已合并部署方案中有同名章节；`environment.deploy` 不存在时已合并部署方案须有该环境的部署步骤。
   - 回滚：`environment.deploy` 存在且 `current_ref` 非 null 时以 `openlogos deploy --rollback` 回到该版本为依据；`environment.deploy` 存在而 `current_ref` 为 null 时须有已合并的首次部署失败处置；`environment.deploy` 不存在时 `openlogos deploy` 不适用（`DEPLOY_NOT_CONFIGURED`），无论 `current_ref` 是否为 null，都须引用已合并部署方案中该环境的回滚或失败处置步骤。
   - smoke 证据：`logos/logos.config.json` 配置了 `smoke.command`，或存在默认 dispatcher `scripts/run-smoke.js` 时，以 `openlogos smoke --env <id>` 实际运行的结果为依据。
   - 本提案要实质修改其中某项时，该项视为缺依据。
6. **change-writer** 在 proposal 的决策澄清中写部署决定：目标环境 `source: policy`，reason 引用 `proposal_default_env`；「影响环境」写环境 id；所指环境 `require_approval` 为 true 时在「部署影响」注明部署会停在等待审批，配置了 `promote_from` 时注明需先在上游以同一 commit 通过 smoke。
7. **change-writer** 只就缺依据的项合并为一个问题向用户提问；全部有依据时不提问。
8. **用户** 回答缺项。
9. **change-writer** 以 `source: user` 记录回答，澄清完成。默认部署不构成部署执行授权，也不构成发布授权；change-writer 全程不写入、不修改 `proposal_default_env`。

### 异常补充

- **EX-41.19：默认环境引用非法**——触发：`proposal_default_env: stage`（未登记），或写成 alias `测试`、大小写不一致的 `Test`，或值为 `3`；期望：`env check` 报 `ENV_FIELD_INVALID`（`field=proposal_default_env`），`deploy-done` / `smoke` / `deploy` / `approve` 按登记表非法拒绝，change-writer 不采用默认值并提示修复；副作用：无。
- **EX-41.20：默认环境要求先在上游验证**——触发：`proposal_default_env: prod`，prod `promote_from: staging`，上游 staging 没有本次 commit 的 `verified=true` smoke 记录；期望：`env check` 无 error，提案「部署影响」注明需先在上游通过 smoke；部署时 `deploy` 以 `DEPLOY_PROMOTION_UNVERIFIED` 零执行拒绝，AI 停止并报告，不改登记表、不加 `--force-promote`；副作用：无。
- **EX-41.21：agent 方式的方案章节缺失**——触发：默认环境 `deploy.mode: agent`，`env show` 返回的 `environment.deploy.plan_section` 在已合并部署方案中没有同名章节；期望：change-writer 不把部署方式记为已有依据，与其他缺项合并提问；对照：`plan_section` 指向已合并的真实章节、其余配置相同时，部署方式记为有依据、不提问；副作用：无。
- **EX-41.22：首次部署没有回滚目标**——触发：默认环境配置了 `deploy`，`current_ref` 为 null，已合并部署方案没有首次部署失败处置；期望：change-writer 不以 `openlogos deploy --rollback` 作为回滚依据，就回滚提问；副作用：无。
- **EX-41.23：未配置 deploy 的环境没有已批准的回滚步骤**——触发：默认环境未配置 `deploy`，曾经手工部署并以 `deploy-done --env --ref` 记录版本（`current_ref` 非 null），已合并部署方案没有该环境的回滚步骤；期望：change-writer 不以 `current_ref` 推导 CLI 回滚（`openlogos deploy` 对该环境报 `DEPLOY_NOT_CONFIGURED`），就回滚提问；副作用：无。
- **EX-41.24：没有可运行的 smoke 命令，或 0.16.5 读取含该字段的登记表**——触发：① 既未配置 `smoke.command` 也没有 `scripts/run-smoke.js`；② 0.16.5 CLI 读取写有 `proposal_default_env` 的登记表；期望：① change-writer 就 smoke 证据提问；② 0.16.5 只输出一条 `ENV_UNKNOWN_FIELD` 警告，其余行为与输出不变；副作用：无。

## 按模块的环境归属（module-scoped-env-smoke）

> 来源变更：module-scoped-env-smoke（决策 C01；proposal-r1 F1、F2）。权威定义见 `spec/environments.md` §2.3、§14，功能规格 §2.98。本节新增「按模块区分」的启用判定与环境归属解析；登记表格式、§3 环境解析与前文各步骤不变。

### 参与者与前置条件

| 别名 | 组件 | 说明 |
|---|---|---|
| U | 用户 / AI | 执行 `deploy-done`、`smoke`、`deploy`、`env` |
| CLI | OpenLogos CLI | 先判启用、再定目标模块与环境集合 |
| Y | `logos/logos-project.yaml` | `modules[]` 与 `deployment_gates.<module>.environments` |
| R | `logos/environments.yaml` | 登记表（格式不变） |
| C | `logos/logos.config.json` | `smoke.modules.<id>` |

前置：多模块项目（如 runlogos：`core` launched、`team` initial），登记表存在 `team-prod`、`prod` 等环境。

### 时序

```mermaid
sequenceDiagram
    participant U as 用户或 AI
    participant CLI as OpenLogos CLI
    participant Y as logos-project.yaml
    participant C as logos.config.json
    participant R as 环境登记表

    U->>CLI: Step 1: 执行 deploy-done / smoke / deploy / env，可带 --env
    CLI->>Y: Step 2: 读 modules 与 deployment_gates
    CLI->>C: Step 3: 读 smoke.modules
    CLI->>CLI: Step 4: 启用判定，单模块或无任何声明则走既有逻辑并结束本流程
    CLI->>R: Step 5: 按 id 或别名解析各模块声明，得到每个模块的 E(m)
    CLI->>CLI: Step 6: 确定目标模块，--env 唯一归属某模块则取该模块，否则取提案模块或不限定
    alt 目标模块声明含失效引用
        CLI-->>U: Step 7a: ENV_GATE_REFERENCE_UNKNOWN，零写入
    else 目标模块未声明环境
        CLI->>CLI: Step 7b: 按无登记表原逻辑处理，--env 只作标签；deploy-done 指向他模块环境则 ENV_MODULE_MISMATCH
    else E(m) 非空
        CLI->>CLI: Step 7c: --env 必须属于 E(m)，否则 ENV_MODULE_MISMATCH；未传则 ENV_REQUIRED
    end
    CLI-->>U: Step 8: 继续各命令既有流程；env list / show 条目附 modules
```

### 步骤说明

1. **Step 2～4**：启用判定先于任何环境解析：项目只有一个模块，或没有任何模块声明非空 `environments` 且没有 `smoke.modules` → 未启用，所有命令走既有逻辑、输出逐字节不变。
2. **Step 5**：E(m) 为模块声明逐项按 §3 解析的结果；`environments` 缺失或为空数组为「未声明」。解析不了的项构成「引用失效」，不从声明中剔除。
3. **Step 6**：目标模块与部署上下文的规则见 `spec/environments.md` §14.3：`--env` 唯一归属模块 m 时取 m；否则有活跃提案取提案模块，无活跃提案不限定模块。目标模块不等于提案模块时进入版本上下文（详见 S19「按模块限定 smoke」、S42「按环境归属的部署通道」）。
4. **Step 7a**：引用失效永不降级为未声明，在执行命令、写 marker 或账本之前拒绝，消息点名模块与失效项（proposal-r1 F1）。
5. **Step 7b / 7c**：未声明模块不受登记表拦截，但提案绑定的 `deploy-done` 不得借 `--env` 冒用他模块环境；声明了环境的模块只能使用自己的环境。`smoke --env <他模块环境>` 不走 Step 7b：Step 6 已按环境归属把目标模块定为声明该环境的模块（delta-r1 F1）。
6. **Step 8**：启用时 `env list` / `env show` 每个环境条目输出 `modules`（声明了它的模块 id）；`env check` 不变，仍逐项报告 `ENV_GATE_REFERENCE_UNKNOWN`。

### 异常与边界

- **未启用**：单模块项目带登记表、多模块无任何声明——行为与输出不变，不输出 `modules`、`scope`。
- **未声明环境的模块**：如 core 不声明任何环境时，`deploy-done` / `smoke` 的 `--env` 可选，只作原始标签，不写部署账本；core 提案 `deploy-done --env team-prod`（team 已声明）报 `ENV_MODULE_MISMATCH`；`smoke --env team-prod` 按环境归属以 team 为目标模块进入版本上下文，不报错，与 core 是否已落标无关（delta-r1 F1）。
- **环境不属于模块**：team 提案 `--env prod`（prod 未被 team 声明）→ `ENV_MODULE_MISMATCH`，列出 E(team)。
- **共享环境**：同一环境被多个模块声明时，`--env` 不唯一确定模块；有活跃提案且其模块在声明者之中取提案模块，否则不限定模块。
- **别名解析**：声明写别名（如 `Team-Production`）按 §3 不区分大小写解析为环境 id。
- **当前模块引用失效**：team 声明的别名已从登记表删除或拼错 → team 相关命令报 `ENV_GATE_REFERENCE_UNKNOWN`，零写入，不得按未声明放行（含受门环境）。
- **其他模块引用失效**：team 的失效引用不影响 core 的命令。
- **只配置 smoke.modules、无登记表**：启用，但全部模块视为未声明，只影响 smoke 用例与命令选择。

### 追溯

- 规范：`spec/environments.md` §2.3、§8、§14.1～§14.4；功能规格 §2.98.1～§2.98.5。
- 测试：`core-S41-test-cases.md`「按模块的环境归属测试」（UT-S41-24 起、ST-S41-07 起）。

## 人工验收字段（smoke-manual-acceptance）

> 来源变更：smoke-manual-acceptance（决策 C01；proposal-r1 F3/F5/F6、proposal-r2 F3/F6 处置）。权威定义见 `spec/environments.md` §2.2、§5.2、§5.4、§7.1、§15。本节修订前文步骤 2、16、17 的口径，其余步骤不变。

### 字段校验（修订 Step 2）

- `environments[].manual_acceptance` 不再是未知字段；`env check`、`smoke`、`accept`、`deploy` 共用同一校验：
  - 必须是对象，只允许 `enabled`、`regression` 两个键（其他键出 `ENV_UNKNOWN_FIELD` 警告）；
  - `enabled` 为布尔，缺省视为 `false`；
  - `regression` 为字符串数组，缺省为空。每项必须是首格 ID 格式合法、前缀为 `UT-` / `ST-` / `SMOKE-` 的 ID，不得重复；
  - 字段必须以普通键名书写，转义键报 `ENV_FIELD_INVALID`，规则与 `promote_from` / `require_approval` 相同。
- 违反时报 `ENV_FIELD_INVALID`，登记表按非法处理（`ENV_REGISTRY_INVALID`）。
- 字段不要求环境配置了 `deploy`，也不使环境成为受门环境：`deploy-done` 不因该字段报 `DEPLOY_DONE_GATED_ENV`，审批与晋级不受影响。
- `regression` 中的 ID 是否存在、是否为人工用例，不在登记表校验中判定，由 smoke 在已部署版本上解析（S46）。

### 账本读取扩展（修订 Step 16）

- 新增 `kind=manual` 记录，按 `spec/environments.md` §5.4 校验：`deploy_id` 非空、`ref` 为 40 位 commit 或 null、`case_id` 为合法 ID、`result` 为 `pass` / `fail`、`fail` 时 `note` 非空、`evidence` 为字符串数组、`recorder` 为字符串或 null。不合格的行整行跳过，并计入 `corrupt_lines`。
- smoke 记录的 `result` 新增 `pending`，可选字段 `manual_passed`（布尔）与 `manual_pending`（字符串数组）。`result=pending` 时 `verified` 必须为 false，`manual_pending` 必须存在。
- 同一次流式扫描中按环境维护：
  - **当前部署**：最近一条 deploy 记录（任意 `result`，与 §4.2 smoke 部署身份核对同一身份；`deploy_id`、`ref`、`result`），以及 `previous_ref`；结果不是 `done` 时为未确认（评审 delta-r1 F4）；
  - **D 的 manual 结果**：当前部署每个 `case_id` 的最后一条 manual 记录；
  - **通过记录的过期**：`manual_passed=true` 的 smoke 记录之后出现同一环境、同一 `deploy_id` 的 manual 记录即过期；
  - **人工验收基线**：`deploy_id` 不等于当前部署的部署里，最近一条未过期的 `manual_passed=true` smoke 记录的 `ref`（评审 delta-r1 F2）；
  - **已验证 commit 集合与晋级候选**：只认未过期的 `verified=true` smoke 记录（修订「晋级与审批字段」一节的同名推导）；
  - **等待状态**：当前部署最近一条 smoke 记录为 `pending` 时，剩余清单 = `manual_pending` 减去其后同一部署 manual 记录覆盖的用例。
- manual 记录进入历史，不进入 `last_deploy`，不影响 `current_ref` / `previous_ref`。pending 记录进入 `last_smoke`。

### 环境视图新增字段（修订 Step 17）

- 环境配置了 `manual_acceptance` 时，EnvView 新增 `manual_acceptance = {enabled, regression, waiting}`。`waiting` 为 `{deploy_id, remaining[]}`；当前部署最近一条 smoke 记录不是 `pending` 时为 null。
- 未配置该字段的环境不出现这个键。
- `last_smoke.result` 可为 `pending`；`status.schema.json` 同步。
- `env check` 报告 `manual_acceptance` 的校验问题。

### 异常补充

- **EX-41.25：`manual_acceptance` 结构非法**——触发：`enabled: "yes"`，或 `regression: SMOKE-core-1`（不是数组），或 `regression` 中有 `TODO-1`；期望：`env check` 报 `ENV_FIELD_INVALID`，登记表按非法处理，`smoke` / `accept` fail-closed；副作用：无。
- **EX-41.26：转义键**——触发：写 `"manual_acceptance": {…}`；期望：`ENV_FIELD_INVALID`（`field=manual_acceptance`）；副作用：无。
- **EX-41.27：字段不构成受门环境**——触发：未配置 `deploy` 的 test 写了 `manual_acceptance: {enabled: true}`；期望：校验通过，`deploy-done --env test` 照常执行，不报 `DEPLOY_DONE_GATED_ENV`；副作用：无。
- **EX-41.28：账本含 0.16.24 不认识的记录**——触发：账本含 `kind=manual` 行或 `result=pending` 的 smoke 行；期望：本版本按 §5.4 正常读取；0.16.24 及更早的读取方计入 `corrupt_lines` 并跳过，不崩溃；副作用：无。
- **EX-41.29：过期通过记录不作为晋级依据**——触发：staging 的 D 有 `verified=true`、`manual_passed=true` 的 smoke 记录，其后出现 D 的 manual 记录；期望：staging 的已验证集合与晋级候选不含该记录的 `ref`，prod 部署该 commit 报 `DEPLOY_PROMOTION_UNVERIFIED`；副作用：零执行、零写入。
- **EX-41.30：AI 编辑写了 `manual_acceptance` 的登记表**——触发：登记表任一环境写了 `manual_acceptance`，AI 以 Edit / Write 修改，或以 shell 删除该文件；期望：按「已配置门禁的登记表」处理，交互模式由宿主弹窗请用户批准，其他模式阻断（S09）；副作用：被阻断时文件不变。

### 追溯

- 功能规格：§2.107.3、§2.107.7、§2.107.8、§2.107.11；场景：S46；测试：`core-S41-test-cases.md`（UT-S41-30 起）。

## 外部环境定义（external-env-definition）

> 来源变更：external-env-definition（Team 需求 openlogos #34 第 1 项；决策 C00、C02～C08）。权威定义见 `spec/environments.md` §17；功能规格 §2.130。本节为登记表加载增加外部定义输入，其余步骤与异常不变。

### 场景目标

执行机（如 RunLogos Team 的部署执行机）提供一份外部环境定义，CLI 把它与仓库登记表按环境 id 合并后，供全部读环境的命令使用：环境的身份、地址与密钥名按外部定义，部署配置、模块归属与本地自用环境按仓库；外部定义非法时拒绝执行，每次使用都留痕。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| X | 执行机 | 设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 并运行 CLI 命令 |
| C | `openlogos env` / `deploy` / `deploy-done` / `smoke` 等 | 读环境的命令 |
| R | 登记表加载（`loadEnvironmentRegistry`） | 唯一入口：读仓库登记表与外部定义，校验并合并 |
| M | 模块归属解析 | 模块声明先按仓库登记表解析 |
| L | 部署账本 | 记录部署来源；按来源与目标指纹互认 |

### 前置条件

- 执行机进程环境中设置了 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，值为外部定义文件的绝对路径。
- 仓库登记表可以存在，也可以不存在。

### 成功后置条件

- 命令按合并后的环境工作；`env list` / `env show` 标出每个环境的来源与外部文件摘要。
- 来自外部定义的部署，其账本记录带来源、文件摘要与目标指纹（首次受理时确定）。
- 工作区内的登记表与其他文件不被写入。

### 时序图

```mermaid
sequenceDiagram
    participant X as 执行机
    participant C as CLI 命令
    participant R as 登记表加载
    participant M as 模块归属解析
    participant L as 部署账本

    X->>C: Step 1: 设置 OPENLOGOS_EXTERNAL_ENVIRONMENTS 后运行命令
    C->>R: Step 2: 加载环境
    R->>R: Step 3: 读取并校验仓库登记表
    R->>R: Step 4: 读取并校验外部定义
    R->>R: Step 5: 按环境 id 合并，计算来源与目标指纹
    R->>M: Step 6: 模块声明先按仓库登记表解析为规范 id
    M-->>R: Step 7: 模块归属
    R-->>C: Step 8: 合并后的环境，或 ENV_EXTERNAL_INVALID / ENV_REGISTRY_INVALID
    C->>L: Step 9: 部署时在首次受理时写入来源、文件摘要与目标指纹
    L-->>C: Step 10: 按来源与目标指纹相容的记录给出当前版本与回滚候选
    C-->>X: Step 11: 输出结果（含来源留痕）
```

### 步骤说明

1. **执行机** 在进程环境中设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，运行 `env`、`deploy`、`deploy-done`、`smoke`、`approve`、`accept`、`status` 等命令。
2. **命令** 经唯一的登记表加载入口取环境，不改调用方式。
3. **登记表加载** 按 §2 读取并校验仓库登记表；非法时照旧非法，外部定义不能修补。
4. 读取外部定义：变量值须为绝对路径；按 §17.3 校验 schema、顶层键与每个环境的八个允许字段。无法加载走 EX-41.32，字段非法走 EX-41.33。
5. 按 §17.4 合并：两边都有的环境治理字段取外部、部署配置取仓库、仓库门禁对它不生效；只在外部的环境加入、不带部署配置；只在仓库的环境原样保留；合并后 id 与 alias 须唯一。来源为 external / merged 的环境按 §17.5 计算目标指纹。
6. 模块声明 `deployment_gates.<module>.environments` 的每一项先只按仓库登记表解析为仓库规范 id；仓库解析不到的再按外部环境规范 id 精确匹配。
7. 得到模块归属；外部定义增删或转移别名不影响它。
8. 返回合并后的环境与来源信息；失败时按 §17.6 返回对应错误。
9. **部署** 在首次受理时把 `environment_source`、`external_sha256`、`external_target_sha256` 与 `deploy_id` 一起写入未决记录；`--complete`、`--reconcile`、`--abandon` 与部署报告沿用它；`deploy-done` 直接登记时按该次解析结果写入。脱敏集合取两份密钥名的并集；来源为 external 时并集的**名称**同时写入未决记录的 `mask_secret_names`，补记时按这些名称从当前进程取值遮盖。
10. **账本** 按 §17.8 只采信相容记录计算当前版本、回滚候选、晋级证据与审批消耗。
11. **命令** 输出结果；`env list` / `env show` 带 `source`、`target_sha256` 与顶层 `external`。

### 异常与边界

#### EX-41.31：未提供外部定义
- **触发条件**：`OPENLOGOS_EXTERNAL_ENVIRONMENTS` 未设置或为空字符串。
- **期望响应**：全部命令的行为与输出与引入前逐字一致。
- **副作用**：无。

#### EX-41.32：外部定义无法加载
- **触发条件**：变量值是相对路径；文件不存在或不可读；不是合法 JSON；顶层不是对象；`schema` 不是 `openlogos/external-environments@1`；`environments` 不是数组。
- **期望响应**：所有读环境的命令（含 `env check`）输出错误信封 `ENV_EXTERNAL_INVALID`，退出码 1，message 含变量名与路径；`status` 不崩溃，`environment_registry_error.code=ENV_EXTERNAL_INVALID`。
- **副作用**：零（不写 marker、账本，不执行部署，不运行 `smoke.command`）。

#### EX-41.33：外部定义字段非法或合并冲突
- **触发条件**：外部环境缺必填字段或取值非法；写了 `deploy`、门禁字段或其他未允许的字段；顶层写了 `proposal_default_env`；外部内部或合并后 id / alias 冲突。
- **期望响应**：`env check` 输出数据信封，`data.errors[]` 逐条报 `ENV_FIELD_INVALID` / `ENV_DUPLICATE_ID_OR_ALIAS` 并带 `source=external`，退出码 1；其余命令输出错误信封 `ENV_REGISTRY_INVALID`，message 标明来自外部定义。
- **副作用**：零。

#### EX-41.34：外部定义覆盖了配置门禁的仓库环境
- **触发条件**：仓库 `prod` 配置了 `require_release_pass` / `require_approval` / `promote_from` / `manual_acceptance`，外部定义覆盖 `prod`。
- **期望响应**：`prod` 不构成受门环境，`deploy --env prod`（含 `--dry-run`）不做晋级、审批与发布级验收检查，smoke 不开启人工验收；不设外部定义时照旧执行这些门禁。
- **副作用**：无。

#### EX-41.35：只在外部的环境
- **触发条件**：外部定义有仓库没有的 `staging`。
- **期望响应**：`env list` 中来源为 external；`deploy --env staging` 按 §11.1 报未配置部署。
- **副作用**：零执行。

#### EX-41.36：外部别名删除或转移
- **触发条件**：模块声明用仓库别名 `preview` 指向 `staging`；外部定义删去该别名，或把它转给 `prod`。
- **期望响应**：模块仍归属 `staging`，模块归属视图与部署的目标模块不变，原声明不失效。
- **副作用**：无。

#### EX-41.37：外部定义省略仓库密钥名
- **触发条件**：仓库条目声明 `A`，外部条目只写 `B`，部署脚本输出两者的值。
- **期望响应**：部署日志、终端回显与 JSON 尾部都遮盖 `A` 与 `B` 的值。
- **副作用**：无。

#### EX-41.38：跨进程补记时外部定义已变化
- **触发条件**：按外部定义发起 agent 方式部署后改动外部文件再 `--complete`；CI 方式发起后不设外部定义再 `--reconcile`。
- **期望响应**：终态记录的来源、文件摘要与目标指纹等于首次受理时的值；补记写入的日志与回显仍遮盖首次外部定义声明的变量（按未决记录的 `mask_secret_names`）。
- **副作用**：无。

#### EX-41.39：同一 id 改指另一目标
- **触发条件**：外部定义把 `staging` 指向目标 A 并部署 A1，之后改指目标 B（目标指纹不同）。
- **期望响应**：B 首次部署后没有回滚候选（`--rollback` 报 `DEPLOY_ROLLBACK_TARGET_MISSING`）；B 第二次部署后回滚候选只能是 B1；只改 `name` / `description` 时不开启新历史。
- **副作用**：无。

#### EX-41.40：仓库定义与外部定义交替使用
- **触发条件**：同一账本中，`prod` 先按仓库定义（有审批门禁）获批但未部署，再按外部定义部署同一提交；`staging` 按外部定义部署并冒烟通过。
- **期望响应**：外部部署不消耗本地审批；`staging` 的外部部署与冒烟不作为仓库定义下 `prod` 的晋级证据。
- **副作用**：无。

### 追溯

- 需求：AC-ENV-EXT-01～08、AC-ENV-EXT-10。
- 功能规格：§2.130；规范：`spec/environments.md` §17。
- 测试：`core-S41-test-cases.md`「外部环境定义测试（external-env-definition）」。
