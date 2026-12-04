# core-S41: 环境登记与查询测试用例

> 场景：S41 环境登记与查询｜决策：C02～C08｜来源变更：environment-registry｜格式权威：`spec/environments.md`
> 全部测试代码必须写入 OpenLogos reporter（`logos/resources/verify/test-results.jsonl`，见 `logos/spec/test-results.md`），测试名包含对应 ID，`scenario_id="S41"`。全部用例在 `mktemp -d` 一次性临时项目中构造，不得触碰本仓或用户其他项目的登记表、账本、活跃提案与 guard。

## 一、单元测试（UT）

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|---------|----------|---------|
| UT-S41-01 | 合法登记表解析 | 登记表含 test、prod 两项，字段齐全（含 aliases、health、version、secrets） | 加载登记表 | 返回两项环境，字段值与文件一致；无 error、无 warning |
| UT-S41-02 | 字段非法逐条点名 | 分别构造：id 含大写或下划线、缺 name、tier 为 `qa`、health 为 `ftp://…`、secrets 含 `MY-TOKEN`、`schema_version: 2` | 加载并执行 `env check` 的校验逻辑 | 每种情形报 `ENV_FIELD_INVALID`（`schema_version` 报 `ENV_REGISTRY_INVALID`），点名环境与字段；加载结论为非法 |
| UT-S41-03 | id / alias 不区分大小写冲突 | ① 两项 id 相同；② 一项 alias 为 `Prod` 与另一项 id `prod` 相同；③ 两项 alias 都含 `测试` | 加载登记表 | 三种情形均报 `ENV_DUPLICATE_ID_OR_ALIAS` 并点名冲突值 |
| UT-S41-04 | 未知字段只警告 | 顶层含 `owner`，环境项含 `owner_team`（`promote_from` / `require_approval` 自 environment-promotion-approval 起为受校验字段，见 UT-S41-16） | 加载登记表 | 加载成功；warning 列表含两条 `ENV_UNKNOWN_FIELD`；不计入 error |
| UT-S41-05 | 环境解析顺序与失败 | 登记表 test（aliases `[测试, QA]`）、prod | 依次解析 `TEST`、`qa`、`测试`、`staging` | 前三者解析为 `test`；`staging` 报 `ENV_UNKNOWN`，消息列出 `test`、`prod` |
| UT-S41-06 | 账本完整流式扫描与按环境聚合 | 账本第 1、2 行为 prod 的 deploy、smoke；之后追加 1001 条 test 记录；再追加 25 条 prod 之外的记录 | 读取账本并投影 | prod 的 `last_deploy`、`last_smoke` 为第 1、2 行；test 的 `last_*` 为其最后的记录；每个环境历史最多 20 条且为新到旧；不存在全局行数窗口 |
| UT-S41-07 | 账本非法行整行跳过且不覆盖有效状态 | 账本依次为：prod 的合法 deploy（R1）与合法 smoke；随后 prod 的非法行——非 JSON、JSON 数组、缺 `kind`、`kind: rollback`、`{"kind":"deploy","environment":"prod"}`（缺字段）、deploy 行 `ref` 为数字、deploy 行 `ref_source=explicit` 而 `ref=null`、smoke 行 `verified` 为字符串、smoke 行 `result=pass` 等条件满足 `verified=true` 却写 `verified=false`、smoke 行缺 `fresh_results`；末尾一行含未知额外字段 `note` 的合法 test deploy | 读取账本并投影 | `corrupt_lines=10`；prod 的 `last_deploy` 仍为 R1 那行、`current_ref` 为 R1 且类型为字符串，`last_smoke` 仍为那条合法 smoke；prod 历史不含任何非法行；test 的含额外字段的行被接受；不抛出 |
| UT-S41-08 | `verified` 判定真值表 | 构造 smoke 记录组合：result（pass/fail）× env_evidence（declared/missing/mismatch）× fresh_results（true/false）× deploy_env_confirmed（true/false）× ref（commit/null） | 计算 `verified` | 仅 `pass + declared + fresh + confirmed + 非 null` 为 true，其余 47 种组合均为 false |
| UT-S41-09 | `env check` 引用与密钥检查 | `deployment_gates.core.environments` 含 `staging`（未登记）；prod `secrets: [PROD_TOKEN]`，进程环境未设置；test `secrets: [TEST_TOKEN]` 且已设置为 `s3cr3t-value` | `env check --format json` | 报 `ENV_GATE_REFERENCE_UNKNOWN`（staging）与 `ENV_SECRET_MISSING`（PROD_TOKEN）；`secrets` 列表含两个变量名与 `present`；完整输出（stdout + stderr）不含 `s3cr3t-value`；退出码 1 |
| UT-S41-10 | `--probe` 仅显式时联网 | 本地 HTTP 测试服务：health 返回 200、version 返回 200 与正文、另一环境 health 延迟 6 秒；记录服务收到的请求数 | ① `env check`（不加 `--probe`）；② `env check --probe` | ① 服务收到 0 个请求；② 正常地址记录状态码，延迟地址在约 5 秒时报 `ENV_PROBE_FAILED`（超时），退出码 1 |
| UT-S41-11 | 登记表非法时 fail-closed | 登记表为非法 YAML；存在满足 deploy-done 前置的活跃提案 | 执行 `env list`、`deploy-done --env test`、`smoke --env test` | 均报 `ENV_REGISTRY_INVALID`、退出码 1；`DEPLOY_DONE`、`[deploy]` 勾选、账本、smoke marker 均不变 |

## 二、场景测试（ST）

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S41-01 | `env` 命令 JSON 合同与无登记表行为 | S41 Step 1～3、15～17；EX-41.1 | 真实 CLI；一次性项目 | ① 无登记表时执行 `env list --format json`、`env show prod --format json`、`env check --format json`；② 写入合法登记表与若干账本记录后再执行三者 | ① `list` 返回空数组、退出码 0，`show` / `check` 报 `ENV_REGISTRY_NOT_FOUND`、退出码 1；② 三者输出符合 `spec/cli-json-output.md`「`openlogos env list|show|check --format json`」的字段与类型；`show` 的历史为新到旧且不超过 20 条 |
| ST-S41-02 | 部署与 smoke 全链路得到已验证事实 | S41 Step 4～17 | 真实 CLI；一次性 git 仓库与活跃提案（需部署、需 smoke，`VERIFY_PASS`、部署报告在场）；smoke runner 读取 `OPENLOGOS_SMOKE_ENV` 并写 `target_environment` | ① `deploy-done --env 测试 --ref HEAD`；② 新提交使 HEAD 前进；③ `smoke --env test`；④ `env show test --format json`；⑤ `status --format json` | ① `DEPLOY_DONE` 为合法 JSON、`environment=test`、`ref` 为 ① 时的 commit；③ 写 `SMOKE_PASS`；④ `current_ref` 等于 ① 的 commit，`last_smoke.verified=true`、`ref` 等于 ① 的 commit、`observed_head` 为 ② 后的 HEAD；⑤ `environments` 中 test 的 `current_ref`、`last_deploy`、`last_smoke` 与 ④ 逐字段相等 |
| ST-S41-03 | 登记表的 guard 内置默认豁免 | EX-41.10；决策 C07 | 真实 guard hook；launched 项目、无活跃提案；用例 A：`logos.config.json` 未写 `guard.exempt`；用例 B：显式 `guard.exempt` 不含该路径 | 对 `logos/environments.yaml` 执行 Edit / Write，并触发事后检查 | A：不阻断、事后检查不报警；B：按受保护文件处理（阻断或事后报警）；B 中用户经保护范围命令添加该路径后行为与 A 相同 |

## 三、测试数据与断言要求

- 登记表与账本只在一次性临时项目中构造；账本路径固定为 `logos/.openlogos-runtime/deployments.jsonl`。
- 涉及密钥的断言必须覆盖完整 stdout 与 stderr，并以「密钥值字面量不出现」为判据。
- 网络相关断言只针对本地测试服务，记录请求计数，不访问公网。
- JSON 断言以字段与类型为准，不解析人类可读文案；文案中英文各至少覆盖一个错误码。

## 四、覆盖度校验

- 登记表格式与校验（§2）：UT-S41-01～UT-S41-04、UT-S41-11。
- 环境解析（§3）：UT-S41-05。
- 账本读取与视图（§5.4、§7）：UT-S41-06、UT-S41-07、ST-S41-01。
- 已验证判据（§5.3）：UT-S41-08、ST-S41-02。
- `env check` 与探测（§7.2）：UT-S41-09、UT-S41-10。
- guard 豁免（§9，决策 C07）：ST-S41-03。
- 部署与 smoke 的环境、版本与证据细节分别由 `core-S21-test-cases.md`（UT-S21-12～UT-S21-19、ST-S21-05）、`core-S19-test-cases.md`（UT-S19-58～UT-S19-67、ST-S19-25～ST-S19-27）、`core-S11-test-cases.md`（UT-S11-96～UT-S11-100、ST-S11-52）覆盖。

## 五、部署配置与部署记录扩展测试（environment-deploy）

> 覆盖场景 `core-S41-environment-registry.md`「部署配置与部署记录扩展（environment-deploy）」、EX-41.11、EX-41.12，`spec/environments.md` §2.2、§5.2、§5.4、§7.1、§11.2，决策 C06、C08、D13。既有 UT-S41-01～UT-S41-11、ST-S41-01～ST-S41-03 不变（UT-S41-07 列举的非法行仍为非法；UT-S41-04 的未知字段样例自 environment-promotion-approval 起改为 `owner_team`）。测试实现必须写入 OpenLogos reporter，`scenario_id="S41"`；账本记录以直接写入的方式构造，全部在一次性临时项目中执行。

### 单元测试（UT）

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|---------|----------|---------|
| UT-S41-12 | 登记表 `deploy` 字段校验 | 分别构造：① 合法 script（`script: deploy/prod.sh`、`args: ["{env}","{ref}"]`、`timeout_sec: 600`）；② 合法 ci github-actions；③ 合法 ci provider script；④ 合法 agent；⑤ 缺 `mode`；⑥ `mode: shell`；⑦ script 为绝对路径；⑧ script 含 `..`；⑨ `args` 含数字；⑩ `args` 含未知占位符 `{token}`；⑪ `timeout_sec: 9000`；⑫ github-actions 缺 `workflow`；⑬ agent 缺 `plan_section`；⑭ `deploy` 含 `run: ./deploy.sh`；⑮ `deploy` 含未知子字段 `owner` | 加载登记表并执行 `env check` 的校验逻辑 | ①～④ 无 error；⑤～⑭ 各报 `ENV_FIELD_INVALID`，`field` 形如 `deploy.mode` / `deploy.script` / `deploy.args` / `deploy.run`，登记表判为非法；⑮ 只报 `ENV_UNKNOWN_FIELD` warning |
| UT-S41-13 | 扩展 deploy 记录的校验与读取 | 账本依次为 prod：① deploy-done 旧形态记录（无 `channel`）；② `deploy` 写出的 `channel=version`、`slug=null`、`result=done`、`ref_source=explicit` 记录；③ `result=failed`、`ref=null`、`failure_reason=exit-code`；④ `result=unknown`、`ci_run_id` 非空；⑤ 与 ④ 同一 `deploy_id`、`reconciled=true`、`result=done`、`ref_source=ci-reported`；⑥ 非法：`slug=null` 而 `channel=proposal`；⑦ 非法：`ref_source=ci-reported` 而 `ref=null`；⑧ 非法：`result=pending` | 读取账本并投影 | ①～⑤ 被接受，① 读作 `channel=proposal`、`mode=null`；⑥⑦⑧ 计入 `corrupt_lines` 且不更新任何槽位；`last_deploy` 为 ⑤；同一 `deploy_id` 以 ⑤ 为该次部署结论；`env show` 历史含 ①～⑤ |
| UT-S41-14 | `current_ref` 与 `previous_ref` 口径 | 账本 prod 依次：成功 R1；成功 R2；失败（`ref=null`）；成功 R2（重复部署）；未知 | 读取并投影 | `current_ref=R2`、`previous_ref=R1`（不因失败、未知或重复 R2 而改变）；再追加一条成功但 `ref=null`（版本未确认）后 `current_ref=null`、`previous_ref=R2`；另构造 R1 成功后追加 1000 条 test 记录与 30 条 prod 失败记录，`previous_ref` 仍按完整账本计算，不受 20 条历史窗口限制 |
| UT-S41-15 | 环境视图新增字段与 schema | prod 配置 `deploy.mode: script`、test 未配置 `deploy`；运行态目录有 prod 的环境锁与 test 的未决记录 | `env list --format json`、`env show prod --format json`、`status --format json` | prod 的 `deploy_mode=script`、test 为 null；`deploy_in_progress` 分别反映锁与未决记录（含 `unresolved`）；`last_deploy` 含 `result`、`channel`、`mode`、`ref_requested`、`failure_reason`；三条命令同一环境的视图字段一致；`status` 输出通过 `spec/schema/status.schema.json`（含 `environments`、`environment_ledger`、`environment_registry_error`）校验 |

### 场景测试（ST）

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S41-04 | 新旧记录混合账本的视图与 0.16.3 读取兼容 | 部署配置与部署记录扩展；EX-41.12 | 真实 CLI；登记表含 prod（配置 `deploy`）；账本含 deploy-done 旧形态记录、版本通道成功、失败与未知记录 | ① `env show prod --format json`；② `status --format json`；③ 以账本读取函数在「只认 0.16.3 字段集」的兼容夹具下读取同一账本 | ① ② 视图字段符合 §7.1，`current_ref` / `previous_ref` 与 UT-S41-14 口径一致；③ 新形态记录计入 `corrupt_lines` 并跳过，不抛出，旧形态记录照常生效 |

### 覆盖度校验（environment-deploy 增量）

- `deploy` 字段校验与 D13（拒绝命令字符串字段）：UT-S41-12。
- 扩展记录校验、同一 `deploy_id` 取最后一条：UT-S41-13。
- `current_ref` / `previous_ref`：UT-S41-14、ST-S41-04。
- 视图新增字段与 status schema：UT-S41-15、ST-S41-04。

## 六、晋级与审批字段测试（environment-promotion-approval）

> 覆盖场景 `core-S41-environment-registry.md`「晋级与审批字段（environment-promotion-approval）」、EX-41.13～EX-41.16，`spec/environments.md` §2.2、§5.2、§5.4、§7.1、§12，决策 C06～C08、C11。既有 UT-S41-01～UT-S41-15、ST-S41-01～ST-S41-04 除 UT-S41-04 的未知字段样例外不变。测试实现必须写入 OpenLogos reporter，`scenario_id="S41"`；账本记录以直接写入的方式构造，全部在一次性临时项目中执行。guard 对已配置门禁的登记表的判定见 `core-S09-test-cases.md` UT-S09-464、UT-S09-465。

### 单元测试（UT）

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|---------|----------|---------|
| UT-S41-16 | `promote_from` / `require_approval` 校验 | 登记表含 test、staging、prod，staging 与 prod 配置 `deploy`。分别构造：① prod `promote_from: staging`、`require_approval: true`；② prod `promote_from: stage`（未登记）；③ prod `promote_from: 生产`（alias 而非 id）；④ prod `promote_from: prod`；⑤ staging `promote_from: prod` 且 prod `promote_from: staging`（成环）；⑥ test（未配置 `deploy`）写 `require_approval: true`；⑦ prod `require_approval: "yes"`；⑧ prod `promote_from: 3`；⑨ prod 以合法 YAML 转义键写 `"require_\u0061pproval": true`（原文不含字段名字面量）；⑩ prod 以单引号键写 `'promote_from': staging`（原文含字面量） | 加载登记表并执行 `env check` 的校验逻辑 | ①⑩ 无 error、无 `ENV_UNKNOWN_FIELD`；②～⑨ 各报 `ENV_FIELD_INVALID`（`field` 为 `promote_from` 或 `require_approval`，⑤ 对环上两个环境各报一条，⑨ 的原因说明门禁字段须以普通键名书写），登记表判为非法 |
| UT-S41-17 | `approval` 记录的校验与读取 | 账本含：① 合法 `kind=approval`（`approval_id`、40 位 `ref`、`ref_input`、`approver`、`note: null`）；② `ref` 为 7 位短哈希；③ 缺 `approval_id`；④ `approver` 为数字；⑤ 额外未知字段 `reviewer`（其余合法） | 读取账本并投影 | ① ⑤ 被接受（⑤ 的未知字段保留兼容）；②③④ 计入 `corrupt_lines`，不影响其他记录；审批记录不进入 `last_deploy` / `last_smoke`，进入 `env show` 历史 |
| UT-S41-18 | 审批使用推导 | prod 配置 `require_approval: true`；账本依次：对 X 的审批 A1；`ref_requested=X` 的 deploy `result=failed`；`ref_requested=X` 的 deploy `result=unknown`（`deploy_id=D1`）；对 Y 的审批 A2；与 D1 同一 `deploy_id` 的 `result=done`、`reconciled=true`；对 X 的审批 A3。另一序列（成功使用后放弃）：对 X 的审批 B1；`deploy_id=D2`、`ref_requested=X`、`result=done`；同一 D2 的 `result=unknown`、`failure_reason=abandoned` | 读取并投影 `open_approvals` | failed、unknown 之后 A1 仍未使用；D1 补记为 done 后 A1 视为已使用；对 Y 的审批 A2 不因 X 的部署被使用；最终 `open_approvals` 为 A2、A3（按记录顺序），每项含 `approval_id`、`ref`、`approver`、`note`、`recorded_at`；另一序列中 B1 仍为已使用（不因 D2 之后的 abandoned 记录重新有效），`open_approvals` 为空 |
| UT-S41-19 | EnvView 新字段只在配置了门的环境上输出 | prod 配置 `promote_from: staging`、`require_approval: true`，staging 只配置 `deploy`；账本中 staging 有对 X `verified=true` 与对 Y `verified=false` 的 smoke 记录（Y 更晚），prod 有一份未使用审批 | `env list --format json`、`env show prod --format json`、`status --format json` | prod 视图含 `promote_from=staging`、`require_approval=true`、`open_approvals`（一项）与 `promotion={from: staging, candidate_ref: X}`（只认 `verified=true`）；staging 视图不含这四个字段；三条命令同一环境字段一致；`status` 输出通过 `spec/schema/status.schema.json` 校验 |

### 场景测试（ST）

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S41-05 | 未配置门禁零回归与 0.16.4 读取兼容 | 晋级与审批字段；EX-41.15 | 真实 CLI；三种夹具：没有登记表、有登记表但无门、已启用部署执行但无门；另一夹具账本含审批记录 | ① 三种夹具分别执行 `env list` / `env show` / `status` / `deploy-done` / `smoke --format json`；② 以账本读取函数在「只认 0.16.4 字段集」的兼容夹具下读取含审批记录的账本 | ① 输出、退出码与账本字节与引入本提案前的基线逐字一致（不出现 `promote_from`、`require_approval`、`open_approvals`、`promotion`）；② 审批记录计入 `corrupt_lines` 并跳过，不抛出，其余记录照常生效 |

### 覆盖度校验（environment-promotion-approval 增量）

- 两个字段校验（不存在 / alias / 自身 / 成环 / 未配置 deploy / 类型 / 转义键写法）：UT-S41-16。
- `approval` 记录校验：UT-S41-17。
- 审批使用推导（failed / unknown 不使用、reconcile 补记成功后使用、成功使用后 abandon 不撤销、不同 commit 不使用）：UT-S41-18。
- EnvView 新字段与 status schema：UT-S41-19。
- 未配置门禁零回归与旧读取方兼容：ST-S41-05。

## 七、提案默认部署环境测试（proposal-default-environment）

> 覆盖场景 `core-S41-environment-registry.md`「提案默认部署环境（proposal-default-environment）」、EX-41.19～EX-41.24（EX-41.21 的成对夹具见 UT-S41-23），`spec/environments.md` §2.2、§7.2、§13，决策 C01～C09。既有 UT-S41-01～UT-S41-19、ST-S41-01～ST-S41-05 不变。测试实现必须写入 OpenLogos reporter，`scenario_id="S41"`；全部在一次性临时项目中执行。change-writer 的提问行为由 Skill 文本承载，本节以 UT-S41-22 校验根 Skill 与 sync 部署的中文副本含相同规则；真实填写提案的行为不做自动化断言。

### 单元测试（UT）

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|---------|----------|---------|
| UT-S41-20 | `proposal_default_env` 校验 | 登记表含 test、staging、prod（aliases 含「测试」），staging 与 prod 配置 `deploy`，prod 另配置 `promote_from: staging`、`require_approval: true`。分别构造顶层：① `proposal_default_env: test`；② `proposal_default_env: prod`；③ `proposal_default_env: null`；④ 不写该字段；⑤ `proposal_default_env: stage`（未登记）；⑥ `proposal_default_env: 测试`（alias）；⑦ `proposal_default_env: Test`（大小写不一致）；⑧ `proposal_default_env: 3`；⑨ `proposal_default_env: [test]` | 加载登记表并执行 `env check` 的校验逻辑 | ①～④ 无 error，且不出现 `field=proposal_default_env` 的 `ENV_UNKNOWN_FIELD`（① 指向未配置 `deploy` 的环境、② 指向配置了晋级与审批门禁的环境均为合法配置）；⑤～⑨ 各报一条 `ENV_FIELD_INVALID`（`field=proposal_default_env`，不带 `environment`，⑥⑦ 的原因提示应写环境 id），登记表判为非法 |
| UT-S41-21 | `env list` 输出 | 登记表合法，顶层 `proposal_default_env: test`；另一夹具不写该字段 | `env list --format json` 与文本模式（中、英 locale） | 配置时 data 顶层 `proposal_default_env` 为 `"test"`，文本模式在 test 行后标注「（提案默认）」/「(proposal default)」，其他环境行不标注；未配置时 data 不含 `proposal_default_env` 键，文本输出无标注；两种夹具下 `env show test --format json`、`env check --format json` 的 data 与 `status --format json` 均不含 `proposal_default_env` |
| UT-S41-22 | change-writer 含默认环境规则与必须提问的负例（default-deploy-env-and-spec-debt 修改） | 读取根 `skills/change-writer/SKILL.md` 与 `skills/deployment-designer/SKILL.md`；在一次性中文（`locale: zh`）临时项目中执行 `openlogos sync`，读取其部署的 `logos/skills/change-writer/SKILL.md` 与 `logos/skills/deployment-designer/SKILL.md` | 按章节提取澄清协议的部署规则与 Step 5.1 | change-writer 写明：需要部署时先读 `openlogos env list --format json`，目标环境确定后读 `openlogos env show <id> --format json` 的 `environment.deploy`、`current_ref`，不解析登记表原文；用户指定优先，其次 `proposal_default_env`（`source: policy`），无默认时维持必问；四种必须提问的负例逐条在场——agent 方式 `plan_section` 在已合并部署方案中缺失、配置了 `deploy` 但 `current_ref` 为 null 且无首次部署失败处置、未配置 `deploy` 且已合并方案无回滚步骤（不以 `current_ref` 推导 CLI 回滚）、既无 `smoke.command` 也无默认 dispatcher；配置了适用默认环境时新提案默认需要部署（纯文档、纯规格类提案也一样），用户在本次需求中明确说「这次不部署」或指定环境时优先、change-writer 自己认为不必部署不构成覆盖（default-deploy-env-and-spec-debt 修改，D16）；默认值不构成执行或发布授权；不得自行写入该字段。deployment-designer 写明只在用户明确指定时写入 `proposal_default_env`。sync 部署的两个副本与根文件逐字节一致（英文版 `SKILL.en.md` 不含澄清协议，不在本用例范围） |
| UT-S41-23 | `env show` 输出实际部署引用（成对夹具） | 三份登记表除下列差异外逐字节相同（同一默认环境 prod、同一账本、同一其他配置）：① prod `deploy: {mode: agent, plan_section: 生产环境发布步骤}`，夹具已合并部署方案含同名章节；② prod `deploy: {mode: agent, plan_section: 不存在的章节}`；③ prod `deploy: {mode: script, script: deploy/prod.sh}`；另有 test 未配置 `deploy` | 分别执行 `env show prod --format json`；执行 `env show test --format json` | ① ② 的 `environment.deploy.mode` 均为 `agent`，`plan_section` 分别等于各自登记表所写的标题（两份输出可区分），据此在夹具部署方案中查验：① 有同名章节、② 没有；③ `environment.deploy.script` 为 `deploy/prod.sh`；test 的 `environment` 不含 `deploy` 键，与引入前一致；三份输出均不含命令字段与密钥值 |

### 场景测试（ST）

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S41-06 | 默认环境端到端与未配置零回归、0.16.5 读取兼容 | 提案默认部署环境：字段校验、`env list` 输出；EX-41.19、EX-41.24② | 真实 CLI；夹具 A：没有登记表；夹具 B：有登记表但未写该字段，且所有环境都未配置 `deploy`；夹具 C：写有合法 `proposal_default_env`；夹具 D：写有指向未登记环境的 `proposal_default_env`，并存在活跃提案 | ① A、B 分别执行 `env list` / `env show` / `env check` / `status` / `deploy-done` / `smoke --format json`；② C 执行 `env check`、`env list --format json`；③ D 执行 `env check`、`deploy-done --env test`、`smoke --env test`；④ 以「只认 0.16.5 顶层字段集」的兼容夹具加载 C 的登记表 | ① 输出、退出码与账本字节与引入本提案前的基线逐字一致；② `env check` 退出码 0，`env list` 含 `proposal_default_env`；③ `env check` 报 `ENV_FIELD_INVALID`（`field=proposal_default_env`），`deploy-done` 与 `smoke` 报 `ENV_REGISTRY_INVALID`、零副作用（不写 marker、不写账本、不运行 `smoke.command`）；④ 只产生一条 `ENV_UNKNOWN_FIELD`（`field=proposal_default_env`），其余结果与 ② 一致 |

### 覆盖度校验（proposal-default-environment 增量）

- 字段校验（合法 / null / 缺省 / 未登记 / alias / 大小写 / 类型；指向有门禁或无 `deploy` 的环境合法）：UT-S41-20、ST-S41-06。
- `env list` 输出与其他命令不输出 `proposal_default_env`：UT-S41-21。
- `env show` 输出实际部署引用、成对夹具可区分已合并章节存在与否：UT-S41-23。
- change-writer 与 deployment-designer 规则及四种负例：UT-S41-22。
- 未配置零回归、非法时 fail-closed、0.16.5 读取兼容：ST-S41-06。

## 八、按模块的环境归属测试（module-scoped-env-smoke）

> 覆盖场景 `core-S41-environment-registry.md`「按模块的环境归属（module-scoped-env-smoke）」，功能规格 §2.98.1～§2.98.5、§2.98.8，`spec/environments.md` §2.3、§8、§14.1～§14.4，决策 C01，proposal-r1 F1、F2。既有 UT-S41-01～UT-S41-23、ST-S41-01～ST-S41-06 不变，作为零回归守护。测试实现必须写入 OpenLogos reporter（`logos/resources/verify/test-results.jsonl`），测试名包含对应 ID，`scenario_id="S41"`。
>
> **夹具 MM**：`mktemp -d` 一次性 git 项目，`logos-project.yaml` 登记 `core`（launched，不声明 `deployment_gates`）与 `team`（initial，`deployment_gates.team.environments: [team-prod]`）；登记表 `logos/environments.yaml` 含 `test`、`prod`、`team-prod`（别名 `Team-Production`），`team-prod` 配置 `deploy`（script，夹具内记录型脚本）；smoke 规格为 `core-smoke-test-cases.md`、`team-smoke-test-cases.md` 与全局 `shared-smoke-test-cases.md`；`smoke.command` 与 `smoke.modules.team.command` 为两个记录型 runner（把被调用的模块、`OPENLOGOS_SMOKE_MODULE`、`OPENLOGOS_SMOKE_ENV` 写入项目外一次性调用日志，并为各自模块用例写结果）。**夹具 S1**：单模块项目带同一登记表；**夹具 M0**：同 MM 但不写任何 `deployment_gates` 与 `smoke.modules`。「零回归基准」为修改前（0.16.9）CLI 对同一输入的实测输出，入库为夹具，不在测试内复述。

### 单元测试（UT）

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|---------|----------|---------|
| UT-S41-24 | 启用判定先于解析 | S1、M0、MM；另备「只配置 `smoke.modules.team`、无任何 `deployment_gates`」与「只有 `deployment_gates.team.environments: []`」两个变体 | 调用启用判定函数 | S1、M0、空数组变体为未启用；MM、只配置 `smoke.modules` 变体为启用；未启用时不读取登记表解析结果 |
| UT-S41-25 | E(m) 解析与未声明 / 引用失效区分 | MM；变体：team 声明 `[Team-Production]`（别名大小写不同）、`[team-prod, team-production-old]`（后者未登记）、`environments` 缺失、`[]`；core 与 team 都声明 `team-prod`（共享） | 调用 E(m) 解析函数 | 别名按 §3 解析为 `team-prod`；含未登记项时该模块标为「引用失效」并列出失效项，不从声明中剔除；缺失与 `[]` 为「未声明」；共享环境的归属列表含两个模块 |
| UT-S41-26 | 目标模块与部署上下文 | MM；四种提案状态：无活跃提案、core 活跃提案、team 活跃提案；共享环境变体 | 函数层输入：`--env team-prod`、`--env TEAM-PRODUCTION`、`--env prod`、不传 `--env` | core 提案 + team-prod → 目标 team、版本上下文；team 提案 + team-prod → team、提案上下文；core 提案 + 不传 → core、提案上下文；无提案 + 不传 → 不限定模块；无提案 + prod（不属于任何模块）→ 不限定模块；共享环境 + core 提案 → core、提案上下文 |
| UT-S41-27 | env list / show 的 `modules` | MM、M0、S1 | `env list --format json`、`env show team-prod --format json` | MM 下 team-prod 条目 `modules: ["team"]`、prod `[]`；M0、S1 输出与零回归基准逐字节相同（不含 `modules`）；`env check` 输出不变 |
| UT-S41-28 | 引用失效不降级（proposal-r1 F1） | MM 变体：team 声明的别名 `Team-Production` 已从登记表删除（或拼错为 `team-prd`），E(team) 全部失效；`team-prod` 配置 `require_approval: true`；team 有活跃提案处于 ready-to-deploy | 分别执行 `deploy-done --env team-prod`、`smoke --env team-prod`、`deploy --env team-prod`；再在 core 活跃提案下执行 core 的 `deploy-done` | 三条 team 命令均报 `ENV_GATE_REFERENCE_UNKNOWN`（退出码 1，`details.module=team`、`invalid_references` 列出失效项），提案目录、账本与 `DEPLOY_DONE` 字节不变，部署脚本未运行；不得出现按「未声明」落标成功；core 的 `deploy-done` 不受影响照常落标；`env check` 仍报该错误码 |
| UT-S41-29 | Skill 多模块口径 | 读取根 `skills/change-writer/SKILL.md`、`skills/deployment-designer/SKILL.md`，以及在一次性中文临时项目 `openlogos sync` 后的 `logos/skills/` 副本 | 文本断言 | change-writer 含「`proposal_default_env` 只在其环境条目的 `modules` 含提案模块时采用」与「提案模块没有声明任何环境时……目标环境照旧询问」；deployment-designer 含「多模块项目……须在 `deployment_gates.<module>.environments` 声明」「未声明环境的模块按没有登记表处理」「`ENV_GATE_REFERENCE_UNKNOWN`」；副本与根文件对应段落一致 |

### 场景测试（ST）

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S41-07 | 按模块环境归属端到端与未启用零回归 | Step 1～8 | 真实 CLI（构建产物）；夹具 S1、M0、MM | ① S1、M0 上依次执行 `deploy-done --env test`、`smoke --env test`、`env list`、`env show test`；② MM 上 core 活跃提案执行 `deploy-done`（不传 `--env`）与 `smoke`；③ MM 上 core 活跃提案执行 `deploy-done --env team-prod`；④ MM 上 team 活跃提案执行 `deploy-done --env prod` 与不传 `--env` | ① 退出码、输出与 JSON 与零回归基准逐字节相同；② 均成功，`DEPLOY_DONE.environment` 为 null，未写部署账本；③ `ENV_MODULE_MISMATCH`、零写入；④ 依次 `ENV_MODULE_MISMATCH`（`module_environments=["team-prod"]`）与 `ENV_REQUIRED`，均零写入 |

### 覆盖度校验（module-scoped-env-smoke 增量）

- 启用条件：UT-S41-24、ST-S41-07 ①。
- E(m) 解析、别名、未声明与引用失效区分：UT-S41-25。
- 目标模块与部署上下文：UT-S41-26。
- env list / show `modules`：UT-S41-27。
- 引用失效拒绝且不降级（F1）：UT-S41-28。
- Skill 口径：UT-S41-29。
- 未声明模块按无登记表、归属校验：ST-S41-07 ②～④。

## 人工验收字段测试（smoke-manual-acceptance）

> 覆盖场景 `core-S41-environment-registry.md`「人工验收字段（smoke-manual-acceptance）」与 EX-41.25～EX-41.30，功能规格 §2.107.3、§2.107.7、§2.107.11，`spec/environments.md` §5.2、§5.4、§15.2。全部用例在 `mktemp -d` 一次性项目中构造，测试代码写入 OpenLogos reporter，`scenario_id="S41"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S41-30 | 合法字段通过校验 | `prod.manual_acceptance: {enabled: true, regression: [ST-S01-05, SMOKE-core-901]}`；`test` 不写该字段 | `env check --format json` | 无问题；`prod` 的 EnvView 含 `manual_acceptance.enabled=true` 与 regression；`test` 不出现该键 |
| UT-S41-31 | 结构非法 | 分别写 `enabled: "yes"`、`regression: SMOKE-core-1`、`regression: [TODO-1]`、`regression: [ST-S01-05, ST-S01-05]`、`manual_acceptance: true` | `env check` | 每种都报 `ENV_FIELD_INVALID`（`field` 指向具体子项），登记表按非法处理；`smoke --env prod` 与 `accept` fail-closed（`ENV_REGISTRY_INVALID`） |
| UT-S41-32 | 未知子键只警告 | `manual_acceptance: {enabled: true, owner: qa}` | `env check` | `ENV_UNKNOWN_FIELD` 警告（`field=manual_acceptance.owner`），登记表合法 |
| UT-S41-33 | 转义键拒绝 | `"manual_acceptance": {enabled: true}` | `env check` | `ENV_FIELD_INVALID`（`field=manual_acceptance`） |
| UT-S41-34 | 不构成受门环境 | 未配置 `deploy` 的 `test` 写 `manual_acceptance: {enabled: true}`；活跃提案满足 deploy-done 前置 | `deploy-done --env test` | 照常成功，不报 `DEPLOY_DONE_GATED_ENV`；EnvView 不出现 `promote_from` / `require_approval` / `open_approvals` |
| UT-S41-35 | 账本 manual 行校验 | 账本含：合法 manual 行；`result=fail` 且 `note` 为空的行；`case_id: "X-1"` 的行；`evidence: "a.png"`（非数组）的行 | 读取账本 | 合法行进入历史；其余三行计入 `corrupt_lines` 并跳过；manual 行不改变 `last_deploy`、`current_ref`、`previous_ref` |
| UT-S41-36 | 账本 pending 行校验 | 合法 pending 行；`result=pending` 但 `verified=true` 的行；`result=pending` 缺 `manual_pending` 的行 | 读取账本 | 合法行进入 `last_smoke`（`result=pending`）；其余两行计入 `corrupt_lines` |
| UT-S41-37 | 旧读取方兼容（契约断言） | 含 manual 行与 pending 行的账本 | 用 0.16.24 的校验函数快照读取（夹具内嵌旧实现的判定表） | 两类行计入 `corrupt_lines`、不崩溃；新版读取同一账本 `corrupt_lines=0` |
| UT-S41-38 | 过期推导影响已验证集合 | `staging` 有 D 的 `verified=true`、`manual_passed=true` 记录，其后有 D 的 manual 行 | 读取账本 | `staging` 的已验证 commit 集合与晋级候选不含 D 的 ref；更早的未过期记录仍在 |
| UT-S41-39 | status 中的 EnvView | UT-S41-30 夹具，`prod` 最近 smoke 为 pending | `status --format json` | `environments[].manual_acceptance.waiting` 与 `env show` 一致；`status.schema.json` 校验通过 |

### 场景测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| ST-S41-08 | 真实 CLI：未配置字段的登记表零变化 | 既有 S41 ST 夹具 | `env list` / `env show` / `env check` / `status` 的 JSON | 与引入前逐字一致 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|------|---------|
| 字段校验（修订 Step 2） | UT-S41-30、UT-S41-31、UT-S41-32、UT-S41-33 |
| 账本读取扩展（修订 Step 16） | UT-S41-35、UT-S41-36、UT-S41-37、UT-S41-38 |
| 环境视图新增字段（修订 Step 17） | UT-S41-30、UT-S41-39、ST-S41-08 |
| EX-41.25 | UT-S41-31 |
| EX-41.26 | UT-S41-33 |
| EX-41.27 | UT-S41-34 |
| EX-41.28 | UT-S41-37 |
| EX-41.29 | UT-S41-38 |
| EX-41.30 | `core-S09-test-cases.md` UT-S09-497 |

### 自动化与证据要求

- 账本夹具逐行写入一次性项目，不读写本仓账本。
- 全部用例写 OpenLogos reporter，测试名含对应 ID。
