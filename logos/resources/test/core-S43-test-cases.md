# core-S43: 环境晋级与部署审批测试用例

> 场景：S43 环境晋级与部署审批｜决策：C01～C11，D14｜来源变更：environment-promotion-approval｜格式权威：`spec/environments.md` §12
> 全部测试代码必须写入 OpenLogos reporter（`logos/resources/verify/test-results.jsonl`，见 `logos/spec/test-results.md`），测试名包含对应 ID，`scenario_id="S43"`。全部用例在 `mktemp -d` 一次性临时 git 项目中构造：登记表含 test、staging、prod，staging 与 prod 配置 `deploy.mode: script`（部署脚本只向一次性「发布目录」写文件），prod 配置 `promote_from: staging` 与 `require_approval: true`（个别用例另行说明）；上游 smoke 记录以真实 `openlogos smoke --env staging` 产生或直接写入账本构造。guard 相关用例见 `core-S09-test-cases.md` UT-S09-461～UT-S09-466、ST-S09-205。

## 一、单元测试（UT）

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|---------|----------|---------|
| UT-S43-01 | 晋级未验证零执行零写入 | staging 账本：对 X 无 smoke 记录；另一用例只有对 X 的 `verified=false` smoke；第三用例只有对 Y 的 `verified=true` smoke | `deploy --env prod --ref X --format json` | 三例均 `DEPLOY_PROMOTION_UNVERIFIED`、退出码 1；`details` 含 `environment=prod`、`promote_from=staging`、`requested`（X 的 commit）、`upstream_current_ref`、`upstream_candidate_ref`（第三例为 Y）；部署脚本未运行、项目全部文件与运行态目录前后 SHA-256 一致 |
| UT-S43-02 | 上游曾验证即可晋级 | staging 账本：对 X `verified=true`，之后部署并验证 Y（`current_ref=Y`）；prod 已有对 X 的未使用审批 | `deploy --env prod --ref X --format json` | 晋级检查通过，部署成功；deploy 记录 `promoted_from=staging`、`promotion_override_reason=null` |
| UT-S43-03 | `--force-promote` 留痕越过与参数冲突 | staging 未验证 X；prod 有对 X 的未使用审批；test 未配置 `promote_from` | ① `deploy --env prod --ref X --force-promote "hotfix 已人工验证"`；② `--force-promote ""`；③ `deploy --env staging --ref X --force-promote "r"`（staging 未配置 `promote_from`）；④ `deploy --env prod --rollback --force-promote "r"`；⑤ `deploy --env prod --reconcile --force-promote "r"` | ① 成功，记录 `promotion_override_reason="hotfix 已人工验证"`、`promoted_from=null`；②～⑤ 均 `DEPLOY_ARGS_CONFLICT`、零执行 |
| UT-S43-04 | 审批缺失与审批后部署 | staging 已验证 X；prod 无审批 | ① `deploy --env prod --ref X --format json`；② `approve --env prod --ref X --note "发版窗口" --format json`；③ 再次 `deploy --env prod --ref X --format json` | ① `DEPLOY_APPROVAL_REQUIRED`，`details.approve_command` 等于 `openlogos approve --env prod --ref <X 的 40 位 commit>`，零执行零写入；② 账本新增一条 `kind=approval`（`ref` 为 X 的 40 位 commit、`ref_input` 为原写法、`note="发版窗口"`），JSON `created=true`；③ 成功，deploy 记录 `approval_id` 等于 ② 的 `approval_id` |
| UT-S43-05 | 审批的使用、幂等与 commit 绑定 | staging 已验证 X、Y；prod 对 X 有审批 A | ① 部署 X 成功后 `env show prod`；② 再次 `deploy --env prod --ref X`；③ 对 Y 执行 `approve` 后部署 X；④ 对 X 连续两次 `approve` | ① `open_approvals` 不含 A；② `DEPLOY_APPROVAL_REQUIRED`；③ 仍 `DEPLOY_APPROVAL_REQUIRED`（对 Y 的审批不放行 X）；④ 第二次返回与第一次相同的 `approval_id`、`created=false`，账本只多一行 |
| UT-S43-06 | 失败与结果未知不使用审批，成功使用不可撤销 | staging 已验证 X；prod 对 X 有审批 A；部署脚本：① 以 3 退出；② 另一用例 prod 为 ci 方式、替身 `gh` 观察超时；③ 另一用例 prod 为 agent 方式，`--complete --result done` 落账后注入删除未决记录失败（未决记录保留） | 执行部署后 `env show prod`；②中随后 `--reconcile`（远程已成功） | ① `DEPLOY_FAILED`，A 仍在 `open_approvals`，再次部署（脚本改为成功）使用 A；② `DEPLOY_RESULT_UNKNOWN`，A 仍未使用；`--reconcile` 补记 done 后 A 视为已使用；③ 随后 `--abandon <deploy_id>` 解除占用（账本追加 abandoned 记录），A 仍为已使用、不在 `open_approvals`，再次 `deploy --env prod --ref X` 报 `DEPLOY_APPROVAL_REQUIRED` |
| UT-S43-07 | 并发部署不能共用同一审批 | staging 已验证 X；prod 只有对 X 的一份审批 P | 进程内调用部署 A，在既有 `beforeAcquire` 注入点暂停；期间以真实 CLI 完成部署 B（成功、使用 P）；恢复 A | A 以 `DEPLOY_APPROVAL_REQUIRED` 零执行结束（部署脚本只被 B 运行一次）；账本只有 B 的一条 `approval_id=P` 的成功记录；agent 方式同样交错时 A 不登记未决记录、未决记录只属于 B |
| UT-S43-08 | 并发 approve 只写一条 | prod 无审批 | 在账本锁临界区注入点让两个 `approve --env prod --ref X` 交错执行 | 账本只多一条 `approval` 记录，两个调用返回同一 `approval_id`（一个 `created=true`、一个 `created=false`） |
| UT-S43-09 | 回滚与 dry-run | prod 先后成功部署 R1、R2（均经晋级与审批）；staging 从未验证 R1 以外的版本 | ① `deploy --env prod --rollback`（无对 R1 的未使用审批）；② 对 R1 `approve` 后再 `--rollback`；③ 另一用例未审批时 `deploy --env prod --ref X --dry-run`；④ 已审批时 `--dry-run` | ① `DEPLOY_APPROVAL_REQUIRED`（不报晋级错误）；② 成功、`rollback=true`；③ `DEPLOY_APPROVAL_REQUIRED`、零写入；④ 退出码 0、`status=dry-run`，`plan.approval_id` 为该审批、`plan.promotion` 给出 `{from: staging, verified_ref}`；③④ 项目全部文件与运行态目录前后一致，审批未被使用 |
| UT-S43-10 | agent 方式携带审批身份 | prod 改为 `deploy.mode: agent`；staging 已验证 X；prod 对 X 有审批 A | ① 未审批的 Y：`deploy --env prod --ref Y`；② `deploy --env prod --ref X`；③ `--complete <deploy_id> --result done` | ① `DEPLOY_APPROVAL_REQUIRED`（或晋级错误），不登记未决记录；② `awaiting-agent`，未决记录含 `approval_id=A`、`promoted_from=staging`；③ 写出的 `mode=agent` 记录带 `approval_id=A`，A 视为已使用；`--complete` 不重新检查（期间删除 staging 的 smoke 记录不影响 ③） |
| UT-S43-11 | `deploy-done` 对受门环境拒绝 | 活跃提案处于 ready-to-deploy；prod 配置了门，test 未配置门；另一夹具 prod 只写 `require_approval: false` | ① `deploy-done --env prod --ref HEAD --format json`；② `deploy-done --env test --ref HEAD`；③ `require_approval: false` 夹具下 `deploy-done --env prod` | ① `DEPLOY_DONE_GATED_ENV`、退出码 1，tasks.md、smoke 标记、`DEPLOY_DONE` 与账本字节不变；② ③ 与引入前行为一致（成功落标） |
| UT-S43-12 | `approve` 前置拒绝 | 分别构造：无登记表；登记表非法；未传 `--env`；`--env` 解析不到；test 未配置 `require_approval`；`--ref nosuch`；未传 `--ref` | `approve --env … --ref … --format json` | 依次 `ENV_REGISTRY_NOT_FOUND`、`ENV_REGISTRY_INVALID`、`ENV_REQUIRED`、`ENV_UNKNOWN`、`APPROVAL_NOT_REQUIRED`、`ENV_REF_UNRESOLVED`、`APPROVAL_REF_REQUIRED`，退出码 1，账本字节不变 |
| UT-S43-13 | 生成指令硬红线条目 | 中、英两种 locale 的一次性项目 | `openlogos init` 后读取生成的 AGENTS.md / CLAUDE.md | 硬红线条目均包含「目标环境要求审批而该版本未获审批，或晋级检查未通过」的语义（中英文各自措辞），且说明任何模式（含 `--auto`）都不自动放行、不得自行审批或越过 |
| UT-S43-14 | 未配置门禁零回归 | 三种夹具：没有登记表；有登记表但无门；已启用部署执行但无门 | 执行 `env list`、`env show`、`status`、`deploy`（版本通道）、`deploy-done`、`smoke` 的 `--format json` | 输出、退出码与账本字节与引入本提案前的基线逐字一致；未出现 `promote_from`、`require_approval`、`open_approvals`、`promotion`、`approval_id`、`promoted_from`、`promotion_override_reason` |

## 二、场景测试（ST）

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S43-01 | staging → prod 晋级与审批全链路 | S43 Step 1～12；EX-43.1、EX-43.3 | 真实 CLI；tag `v1`；staging 与 prod 配置如前置 | ① `deploy --env prod --ref v1`；② `deploy --env staging --ref v1` 后 `smoke --env staging`（runner 写 `target_environment`）；③ `deploy --env prod --ref v1`；④ `approve --env prod --ref v1`；⑤ `deploy --env prod --ref v1`；⑥ `env show prod --format json` | ① `DEPLOY_PROMOTION_UNVERIFIED`；② smoke `verified=true`；③ `DEPLOY_APPROVAL_REQUIRED`；④ 写入审批；⑤ 成功，记录 `approval_id`、`promoted_from=staging`；⑥ `current_ref` 为 v1 的 commit、`open_approvals` 为空、`promotion.candidate_ref` 为 v1 的 commit |
| ST-S43-02 | 上游已前进时补发已验证版本 | EX-43.2 | ST-S43-01 结束状态；tag `v2` | ① staging 部署并验证 v2；② `approve --env prod --ref v2`、部署 v2；③ `approve --env prod --ref v1`、`deploy --env prod --ref v1` | ① ② 成功；③ 晋级检查通过（staging 曾验证 v1）、部署成功，`current_ref` 回到 v1 |
| ST-S43-03 | `--auto` 停点与审批后续跑 | S43 Step 7～11；EX-43.9 | 一次性项目中活跃提案处于 ready-to-deploy，部署方案目标为 prod；以 deployment-executor 的部署调用序列模拟宿主驱动（`permission_mode=bypassPermissions`） | ① 执行 `deploy --env prod --format json`；② 以 guard-check 判定 `openlogos approve --env prod --ref HEAD`（bypassPermissions）；③ 用户在终端执行 `approve`；④ 重新执行 ① | ① `DEPLOY_APPROVAL_REQUIRED`，`next` 仍停在 ready-to-deploy（未写 `DEPLOY_DONE`）；② guard exit 2；③ 写入审批；④ 成功并写 `DEPLOY_DONE`，`next` 进入 ready-to-smoke |
| ST-S43-04 | 改门绕道被封堵 | EX-43.10、EX-43.11 | prod 配置了门；`permission_mode=bypassPermissions`；存在活跃提案 | ① 以 guard-check 判定 Edit `logos/environments.yaml`（删去 `require_approval`）；② 判定 Bash `rm logos/environments.yaml`；③ `deploy-done --env prod --ref HEAD`；④ `deploy --env prod --ref X`（未审批） | ① ② guard exit 2，登记表字节不变；③ `DEPLOY_DONE_GATED_ENV`；④ `DEPLOY_APPROVAL_REQUIRED`；全过程无部署脚本运行、无 `DEPLOY_DONE` |

## 三、测试数据与断言要求

- 发布目录、运行态目录与隔离工作树都在一次性临时目录内；用例结束后删除。
- 「零执行」以发布目录无痕迹取证；「零写入」以项目全部文件与运行态目录前后 SHA-256 比对取证。
- 确定性交错（UT-S43-07、UT-S43-08）使用进程内注入点暂停一方、以真实 CLI 进程执行另一方，不依赖时序竞争。
- 审批与部署记录以账本中的结构化字段断言，不解析人类可读文案；中英文案各至少覆盖一个错误码。
- guard 判定以真实 `plugin/bin/guard-check` 脚本与构造的 PreToolUse 输入执行，不访问真实宿主。

## 四、覆盖度校验

- 验收 1（两个字段校验）：UT-S41-16（细节）、ST-S43-01。
- 验收 2（晋级未验证 / 曾验证即可）：UT-S43-01、UT-S43-02、ST-S43-02。
- 验收 3（`--force-promote` 与参数冲突）：UT-S43-03。
- 验收 4（审批缺失与审批后部署）：UT-S43-04、ST-S43-01。
- 验收 5（审批使用、幂等、commit 绑定、failed / unknown 不使用、成功使用不可撤销）：UT-S43-05、UT-S43-06；读取口径细节见 UT-S41-18。
- 验收 6（回滚与 dry-run）：UT-S43-09。
- 验收 7（agent 方式）：UT-S43-10。
- 验收 8（guard 受限命令）：ST-S43-03；细节见 UT-S09-461～UT-S09-463、UT-S09-466。
- 验收 9（`deploy-done` 受门拒绝）：UT-S43-11、ST-S43-04。
- 验收 10（未配置门禁零回归与视图）：UT-S43-14；细节见 UT-S41-19、ST-S41-05。
- 验收 11（指令与 skill）：UT-S43-13。
- 验收 12（并发与 approve 幂等）：UT-S43-07、UT-S43-08。
- 验收 13（门禁配置受人确认保护）：ST-S43-04；细节见 UT-S09-464、UT-S09-465、ST-S09-205。
- `approve` 前置拒绝：UT-S43-12。

## S43 部署前要求发布级验收通过测试（release-gate-and-shared-coverage）

> 覆盖场景 `core-S43-environment-promotion-approval.md`「S43 部署前要求发布级验收通过」Step 1～13、EX-43.15～EX-43.26，功能规格 §2.116，`spec/environments.md` §16；需求 AC-REL-GATE-01～10（AC-REL-GATE-11 由安装态 smoke 覆盖；AC-REL-GATE-09 的级别变量另见 `core-S13-test-cases.md`「S13 发布级运行的级别变量测试」）。
>
> **夹具 RG**：`mktemp -d` 一次性临时 git 项目（单模块 core launched）；登记表含 test 与 prod，两者 `deploy.mode: script`（部署脚本只向一次性「发布目录」写文件），prod 写 `require_release_pass: true`（个别用例另行说明）；`logos.config.json` 的测试命令是用例自建的记录型小程序，按用例需要通过或失败，经 OpenLogos reporter 写结果。发布级运行记录以真实 `openlogos verify --release` 产生；需要「其他平台」「其他提交」的用例直接写入验收历史构造。
>
> **本仓发布入口的取证**：`scripts/release-gate.mjs` 的用例在一次性仓库副本中执行，用记录型替身代替发布动作（npm publish、wrangler 部署命令）与全局 CLI，断言替身的调用次数；不做真实发布、不联网。

### 一、单元测试（UT）

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|---------|----------|---------|
| UT-S43-15 | 字段校验与受门环境 | 夹具 RG 的登记表变体：① prod 写 `require_release_pass: true`；② 写为字符串 `"true"`；③ 写在未配置 `deploy` 的环境上；④ 以双引号转义键 `"require_release_pass": true` 书写；⑤ 只写 `require_release_pass: false` 而无其他门禁 | `env check --format json`、`env show prod --format json`、`deploy-done --env prod --ref HEAD` | ① 通过，EnvView 含 `require_release_pass: true`，`deploy-done` 以 `DEPLOY_DONE_GATED_ENV` 拒绝；② ③ ④ `ENV_FIELD_INVALID`（`field=require_release_pass`），`deploy` 以 `ENV_REGISTRY_INVALID` 拒绝；⑤ 通过，不是受门环境，`deploy-done` 行为与引入前一致；均不产生 `ENV_UNKNOWN_FIELD` |
| UT-S43-16 | 没有有效发布级 PASS 时零执行零写入 | 夹具 RG；四个变体：① 验收历史没有发布级运行；② X 在本机平台上先 PASS 后 FAIL；③ X 只有其他平台的 PASS；④ 只有其他提交 Y 的 PASS | `deploy --env prod --ref X --format json`；另执行 `verify --release --check --commit X --format json` | 均 `DEPLOY_RELEASE_UNVERIFIED`、退出码 1；`details.reason` 依次为 `no_conclusive_run`、`latest_failed`、`other_platform_only`、`other_commit_only`，与 `--check` 输出的 `reason` 相同；`details` 含 `environment`、`requested`、`platform`、`latest_run_id`（②为 FAIL 运行，其余为 null）、`verify_command`；部署脚本未运行，项目全部文件与运行态目录前后 SHA-256 一致 |
| UT-S43-17 | 有 PASS 时照常部署并留痕 | 夹具 RG；X 在本机平台上最近一次发布级运行为 PASS（run R）；test 未写该字段 | `deploy --env prod --ref X --format json`；`deploy --env test --ref X --format json`；`env show prod --format json` | prod 成功，`data.release_run_id=R`，账本 deploy 记录 `release_run_id=R`；test 成功，输出与记录都不含 `release_run_id`；`env show prod` 的 `history[]` 中该记录带 `release_run_id` |
| UT-S43-18 | 锁内复核 | 夹具 RG；X 有 PASS；进程内注入点在锁外检查通过后、取得环境锁之前暂停部署 A | 暂停期间写入一条 X 在本机平台上的 FAIL 发布级运行，再放行 A | A 以 `DEPLOY_RELEASE_UNVERIFIED`（`latest_failed`）结束；部署脚本未运行；环境锁已释放；账本无新增 deploy 记录 |
| UT-S43-19 | 与晋级、审批的顺序；dry-run、回滚与 agent 方式 | 夹具 RG 变体：prod 同时配置 `promote_from: test`、`require_release_pass: true`、`require_approval: true`；agent 变体 prod `deploy.mode: agent` | ① X 未在 test 验证、无 PASS、未审批时部署；② test 已验证 X、无 PASS、未审批；③ 已验证、有 PASS、未审批；④ `deploy --env prod --ref X --dry-run`（三项满足）；⑤ 成功部署后对 Y 部署再 `--rollback`（Y 之后的 X 无 PASS 记录被删除）；⑥ agent 方式部署，随后写入 X 的 FAIL 运行，再 `--complete <id> --result done` | ① `DEPLOY_PROMOTION_UNVERIFIED`；② `DEPLOY_RELEASE_UNVERIFIED`；③ `DEPLOY_APPROVAL_REQUIRED`；④ `plan.release_run_id` 为 PASS 运行，未取环境锁、未写任何文件；⑤ 回滚不检查发布级验收，记录 `release_run_id=null`；⑥ 进入 `awaiting-agent`，未决记录含 `release_run_id`，`--complete` 不重新检查、写出带 `release_run_id` 的 done 记录 |
| UT-S43-20 | 不能越过 | 夹具 RG；prod 同时配置 `promote_from: test` 与 `require_release_pass: true`；X 无 PASS | `deploy --env prod --ref X --force-promote "紧急"` | `DEPLOY_RELEASE_UNVERIFIED`；`--force-promote` 只越过晋级检查；`deploy` 没有可越过本检查的参数（帮助输出与参数解析中不存在） |
| UT-S43-21 | guard 保护写有该字段的登记表 | 一次性项目；登记表只含 `require_release_pass: true` 一种门禁字段；另一夹具登记表没有任何门禁字段 | 以真实 `plugin/bin/guard-check` 与 Cursor runtime 判定：Edit 删去该字段（`permission_mode=default` 与 `bypassPermissions` 各一次）、Bash `sed -i` 改写该文件；无门禁夹具上 Edit 加入该字段 | 有该字段时：Claude Code `default` 返回 `permissionDecision: ask`，`bypassPermissions` exit 2，Bash 写入 exit 2，Cursor 对可确定写入的 shell 命令 deny，登记表字节不变；无门禁夹具的首次加入按 `guard.exempt` 放行 |
| UT-S43-22 | 未写本字段零回归 | 三种夹具：没有登记表；有登记表但无任何门禁；已启用部署执行、只有 `promote_from` / `require_approval` | 执行 `env list`、`env show`、`env check`、`status`、`deploy`（版本通道）、`deploy-done`、`smoke` 的 `--format json` | 输出、退出码与账本字节与引入本提案前的基线逐字一致；不出现 `require_release_pass`、`release_run_id`、`DEPLOY_RELEASE_UNVERIFIED` |
| UT-S43-23 | npm 入口：check-tag 核验 tag 携带的证据 | 一次性仓库副本，`scripts/repo-release-policy.json` 声明 `release_platform`；提交 X；替身「发布动作」记录调用次数；变体：① 轻量 tag；② 注释 tag 但说明无运行记录；③ 运行记录的 commit 为 Y；④ 平台不等于 `release_platform`；⑤ 结论 FAIL；⑥ X 在 `release_platform` 上 PASS 的运行记录 | 依次执行 `node scripts/release-gate.mjs check-tag --tag vT --commit X`，成功时再调用替身发布动作（模拟 `publish.yml` 中「核验 → 发布」的顺序） | ①～⑤ 非零退出并输出原因，替身发布动作调用 0 次；⑥ 退出 0，替身调用 1 次；判定使用构建产物中的 `evaluateReleaseCheck` |
| UT-S43-24 | 官网入口：从已核验 SHA 的隔离检出构建 | 一次性仓库副本；官网上传命令替换为记录型替身（记录被上传目录的文件清单与 SHA-256）；变体：① 本机对 X 没有发布级 PASS；② X 有 PASS；③ X 有 PASS，随后在工作区编辑一个官网源文件且不提交 | 执行 `node scripts/release-gate.mjs deploy-website --commit X`（`website` 的 `npm run deploy` 调用同一命令，另以它执行一次 ③） | ① 非零退出，输出原因与 `verify_command`，未构建、替身上传调用 0 次；② 替身上传调用 1 次；③ 替身上传调用 1 次，上传内容与 ② 逐字节相同、不含未提交的修改；隔离检出在结束后被移除 |
| UT-S43-25 | 声明入库、apply 与旧清单迁移 | 一次性副本：① 从本仓干净检出复制（`logos/` 下没有 `environments.yaml`、`logos.config.json` 无 `shared_paths`）；② `shared_paths` 为本仓旧的 11 项清单、prod 未配置门禁；③ `shared_paths` 为本仓旧清单，prod 已写 `require_release_pass: false`；④ `shared_paths` 为另一份自定义清单；⑤ 已与声明一致 | `node scripts/release-gate.mjs apply`（② 连续运行两次），随后 `openlogos env show prod --format json` 与 `openlogos layered status --format json` | ①：prod 含 `deploy`（agent）与 `require_release_pass: true`，`shared_paths` 为空清单且来源为 config；②：第一次迁移为空清单并补齐 prod 门禁，第二次不写任何文件；③：报错退出 1，两个文件字节都不变（门禁冲突时旧清单也不迁移）；④：报错退出 1，两个文件字节都不变；⑤：不写任何文件 |
| UT-S43-26 | preflight 识别旧版 CLI | 一次性副本已 apply；两个 CLI 替身：旧版的 `env show prod --format json` 不输出 `require_release_pass`，新版输出 `true` | 以各替身为 PATH 上的 `openlogos` 执行 `node scripts/release-gate.mjs preflight` | 旧版：非零退出，提示先升级到不低于 0.16.35 的 CLI；新版：退出 0 |
| UT-S43-27 | 固定 SHA：deploy 版本通道、tag 与未决记录同一提交 | 两份初始状态相同的一次性副本 A、B：已 apply，没有活跃提案；提交 X 在本机平台上有 PASS；prod 为 agent 方式 | 副本 A：① `openlogos deploy --env prod --ref X --format json`（不带 `--channel`）。副本 B：② `openlogos deploy --env prod --channel version --ref X --format json`；③ `node scripts/release-gate.mjs tag --commit X --tag vT`；④ 对无 PASS 的提交 Z 执行 ③ | ① ② 都选中版本通道、进入 `awaiting-agent`，未决记录 `ref_requested` 均等于 X 的 40 位 commit、带 `release_run_id`（缺省通道判定不因本门禁改变）；③ 生成指向 X 的注释 tag，说明中的运行记录可被 `check-tag` 判定为 PASS；④ 非零退出、不创建 tag |
| UT-S43-28 | 只发布官网后关闭未决记录 | 一次性副本已 apply；X 有 PASS；官网上传为记录型替身，变体 ① 成功、② 失败 | `deploy --env prod --channel version --ref X` 得 `deploy_id` → `release-gate.mjs deploy-website --commit X` → 按结果 `deploy --env prod --complete <deploy_id> --result done|failed` → 再对 X 执行一次 `deploy --env prod --channel version --ref X` | ① 账本 done 记录；② 账本 failed 记录；两者之后 `logos/.openlogos-runtime/deploy-pending/prod.json` 不存在，再次部署进入 `awaiting-agent`，未出现 `DEPLOY_IN_PROGRESS` |
| UT-S43-29 | CI 失败后按发布结果恢复 | 一次性副本已 apply；本地 tag，不推送；替身工作流按 `publish.yml` 的任务顺序记录「npm 发布」「Windows 验证」「分发」各自的调用次数与目标版本，并可按任务指定成败 | ① npm 发布之前失败：版本 1.0.1 提交得 X → `verify --release` → 过门得 D1 → `tag --commit X --tag v1.0.1` → 替身工作流在 npm 发布之前失败 → `--complete D1 --result failed`；版本 1.0.2 提交得 Y → 同样流程得 D2 → 替身工作流全部成功 → `--complete D2 --result done`。② npm 已发布、下游失败：版本 1.0.3 提交得 Z → 在 Z 上执行 `verify --release` 并取得 PASS → 过门得 D3 → `tag v1.0.3` → 替身工作流 npm 发布成功、Windows 验证失败 → 只重试失败的任务（Windows 验证与分发）成功 → `--complete D3 --result done` | ①：`v1.0.1` 仍指向 X，账本有 D1 的 failed 记录；`v1.0.2` 指向 Y，D2 ≠ D1，账本有 D2 的 done 记录；对已结束的 D1 再执行 `--complete` 以 `DEPLOY_PENDING_NOT_FOUND` 拒绝。②：Windows 验证失败后 prod 未决记录仍为 D3、未写 failed 记录；1.0.3 的 npm 发布动作总计 1 次；重试后分发指向 1.0.3、`v1.0.3` 仍指向 Z；账本只有 D3 的一条 done 记录，没有新的 patch 版本与 `deploy_id` |

### 二、场景测试（ST）

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S43-05 | 门禁全链路 | S43 Step 2～9；EX-43.15 | 真实 CLI；夹具 RG，prod 为 agent 方式；测试命令可通过 | ① `deploy --env prod --ref HEAD`；② `verify --release`；③ `deploy --env prod --ref HEAD`；④ `deploy --env prod --complete <id> --result done`；⑤ `env show prod --format json` | ① `DEPLOY_RELEASE_UNVERIFIED`（`no_conclusive_run`）；② Gate PASS，验收历史新增发布级运行 R；③ `awaiting-agent`，未决记录 `release_run_id=R`；④ 成功，账本 done 记录 `release_run_id=R`；⑤ `current_ref` 为 HEAD |
| ST-S43-06 | `--auto` 停点与补跑后续跑 | S43 Step 5～6；EX-43.21 | 一次性项目中活跃提案处于 ready-to-deploy，部署方案目标为 prod（script 方式，写有 `require_release_pass: true`）；以 deployment-executor 的部署调用序列模拟宿主驱动（`permission_mode=bypassPermissions`） | ① `deploy --env prod --format json`；② 以 guard-check 判定 Edit 删去 `require_release_pass`；③ `deploy-done --env prod --ref HEAD`；④ 执行 `verify --release`；⑤ 重新执行 ① | ① `DEPLOY_RELEASE_UNVERIFIED`，未写 `DEPLOY_DONE`，`next` 仍停在 ready-to-deploy；② guard exit 2，登记表字节不变；③ `DEPLOY_DONE_GATED_ENV`；④ PASS；⑤ 成功并写 `DEPLOY_DONE`，`next` 进入 ready-to-smoke |
| ST-S43-07 | 本仓发布流程（替身发布动作） | S43 Step 1、3、12～13；EX-43.22～EX-43.24 | 从本仓干净检出复制出的一次性副本，已构建 CLI；发布动作与官网部署命令为记录型替身；没有活跃提案 | ① `release-gate.mjs apply` 与 `preflight`；② 提交版本文件得 SHA；③ `verify --release`；④ `deploy --env prod --channel version --ref <SHA>`；⑤ `release-gate.mjs tag --commit <SHA> --tag vT`；⑥ 按 `publish.yml` 的步骤顺序执行 `check-tag` 与替身发布；⑦ `deploy --env prod --complete <id> --result done`；⑧ 新提交 W 不跑发布级验收直接执行官网部署脚本 | ① 通过；④ `awaiting-agent`，`ref_requested` 等于 SHA；⑤ tag 指向 SHA；⑥ 替身发布调用 1 次；⑦ 成功；⑧ 替身上传调用 0 次 |

### 三、测试数据与断言要求

- 发布目录、运行态目录、仓库副本与隔离工作树都在一次性临时目录内；用例结束后删除。
- 「零执行」以发布目录与替身调用记录无痕迹取证；「零写入」以项目全部文件与运行态目录前后 SHA-256 比对取证。
- 「其他平台」的运行记录直接写入验收历史，平台取一个不等于 `<process.platform>-<process.arch>` 的值；本机平台的运行以真实 `verify --release` 产生。
- 确定性交错（UT-S43-18）使用进程内注入点暂停一方，不依赖时序竞争。
- 结论读 `--format json` 的字段、账本与替身调用记录，不解析人类可读文案；中英文案各至少覆盖一次 `DEPLOY_RELEASE_UNVERIFIED`。
- guard 判定以真实 `plugin/bin/guard-check` 与 `plugin-cursor/hooks/runtime.cjs` 执行，不访问真实宿主。
- 用例不读写本仓的配置文件、验收历史、结果文件与活跃提案；`scripts/release-gate.mjs` 的用例只在仓库副本中运行，不创建本仓 tag、不推送。
- 每条用例经 OpenLogos reporter 写入 `logos/resources/verify/test-results.jsonl`，测试名包含对应 ID，`scenario_id="S43"`。

### 四、覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 1 | UT-S43-25、UT-S43-26、ST-S43-07 |
| Step 2 | UT-S43-15 |
| Step 3 | ST-S43-05、ST-S43-07（级别变量另见 S13） |
| Step 4～5 | UT-S43-16、UT-S43-17、UT-S43-19、ST-S43-05 |
| Step 6 | ST-S43-06 |
| Step 7 | UT-S43-19 |
| Step 8 | UT-S43-18 |
| Step 9 | UT-S43-17、UT-S43-19、ST-S43-05 |
| Step 10 | UT-S43-15、ST-S43-06 |
| Step 11 | UT-S43-21、ST-S43-06 |
| Step 12 | UT-S43-23、UT-S43-27、UT-S43-29、ST-S43-07 |
| Step 13 | UT-S43-24、UT-S43-28、ST-S43-07 |
| EX-43.15～EX-43.17 | UT-S43-16、ST-S43-05 |
| EX-43.18 | UT-S43-18 |
| EX-43.19 | UT-S43-15 |
| EX-43.20 | UT-S43-15、ST-S43-06 |
| EX-43.21 | ST-S43-06 |
| EX-43.22 | UT-S43-23 |
| EX-43.23 | UT-S43-24、ST-S43-07 |
| EX-43.24 | UT-S43-26 |
| EX-43.25 | `core-S13-test-cases.md` UT-S13-398 |
| EX-43.26 | UT-S43-28、UT-S43-29 |
| AC-REL-GATE-01～10 | 01：UT-S43-15；02：UT-S43-16；03：UT-S43-17；04：UT-S43-18；05：UT-S43-19；06：UT-S43-20、ST-S43-06；07：UT-S43-21；08：UT-S43-22；09：UT-S13-395～398；10：UT-S43-23～29、ST-S43-07 |

AC-REL-GATE-11（进入本机全局安装态）由安装态 smoke 覆盖：`core-smoke-test-cases.md`「OpenLogos 0.16.35 部署前要求发布级验收通过安装态 smoke」。

## S43 发布提案内经提案通道打 tag 测试（release-0-16-52）

> 覆盖场景 `core-S43-environment-promotion-approval.md`「S43 部署前要求发布级验收通过」Step 12（`release-gate.mjs tag` 在未决记录的同一 SHA 上创建注释 tag）、EX-43.22；功能规格 §2.116.8「固定提交」的提案通道（release-0-16-52 决策 C12）。版本通道的既有约束仍由 UT-S43-27 覆盖，本节不改它。
>
> **夹具 RP**：一次性仓库副本，构造方式与 `cli/test/s43-release-entries.test.ts` 既有的 S43 临时副本相同（复用其副本构造）：复制 `scripts/release-gate.mjs`，副本内的 `scripts/repo-release-policy.json` 只在副本中改写两项——`release_platform` 设为当前测试平台（`<process.platform>-<process.arch>`），`verify.pre_run_command` 设为只写一条最小测试结果的本地小程序（不启动本仓 Vitest 全套，避免递归执行本用例）；`cli/dist` 与 `cli/node_modules` 链接本仓构建产物。本仓入库的生产策略（`release_platform: darwin-arm64`）不改。随后执行 `release-gate.mjs apply`（prod 为 agent 方式、`require_release_pass: true`）。副本内有活跃提案 P：guard 的 `activeChange` 为 P，提案已合并、验收通过、`tasks.md` 有 `[deploy]` 段，处于 ready-to-deploy，`logos/resources/verify/deployment-report.md` 已存在。提交 X 在本机平台上有真实 `verify --release` 产生的发布级 PASS；另一提交 Y 也有 PASS。发布动作一律不执行：只创建本地 tag，不推送、不联网。
>
> **被测 CLI 启动器**（delta-r2 F1）：`release-gate.mjs` 通过系统 shell 从 PATH 查找 `openlogos`，夹具在一次性替身目录内按宿主生成指向本次构建产物（`process.execPath` + 本仓 `cli/dist/index.js`）的启动器：
> - POSIX：无扩展名的 `openlogos`，可执行位 0755；
> - Windows：`openlogos.cmd`（`@echo off` 后以绝对路径调用 node 与入口并透传 `%*`），写法同 `cli/test/s19-windows-public-upgrade.test.ts` 的 Windows 命令入口。
>
> 两种启动器都先向替身目录的调用日志追加一行（含本次的全部参数），再启动 CLI。子进程的 PATH 用 Node 的 `path.delimiter` 把替身目录拼在原 PATH 之前（不硬编码冒号）。本用例只需要这一个启动器，不需要 npm、npx 替身。

### 一、单元测试（UT）

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|---------|----------|---------|
| UT-S43-30 | 发布提案内经提案通道过门、打 tag 与记账 | 夹具 RP，HEAD 为 X；拒绝变体各用一份初始状态相同的副本，在 ① 之后、③ 之前按变体改动：④ 把 guard 的 `activeChange` 改为另一提案 Q；⑤ 删除 guard 文件；⑥ guard 写成无法解析的内容；⑦ 把未决记录的 `mode` 改写为 `script`；⑧ 改为对 Y 执行 ③ | ① `openlogos deploy --env prod --format json`（不带 `--channel`）；② 读取 `logos/.openlogos-runtime/deploy-pending/prod.json`；③ `node scripts/release-gate.mjs tag --commit X --tag vT`；④～⑧ 按变体执行 ③（⑧ 为 `--commit Y`）；⑨ 主路径在 ③ 成功后执行 `node scripts/release-gate.mjs check-tag --tag vT --commit X`；⑩ `openlogos deploy --env prod --complete <deploy_id> --result done --format json` | ① 进入 `awaiting-agent`，`data.channel` 为 `proposal`；② 未决记录 `channel=proposal`、`mode=agent`、`slug=P`、`ref_requested` 等于 X 的 40 位 commit、带 `release_run_id`；③ 退出 0，生成指向 X 的注释 tag `vT`，说明中嵌入 X 的发布级运行记录；④～⑧ 均非零退出、不创建 `vT`，未决记录字节不变，④～⑥ 的输出点名提案通道须与 guard 的活跃提案一致并写明两种合法通道，⑦ 点名 `mode`，⑧ 点名 `ref_requested` 与 Y 不一致；⑨ 退出 0；⑩ 成功，账本 done 记录与未决记录同一 `deploy_id` 且 `release_run_id` 相同，提案 P 目录写出 `DEPLOY_DONE`，`deploy-pending/prod.json` 不存在 |

### 二、测试数据与断言要求

- 仓库副本、验收历史与运行态目录都在一次性临时目录内，用例结束后删除；不读写本仓的配置、guard、验收历史、结果文件与活跃提案，不创建本仓 tag，不推送。
- 拒绝变体以「tag 是否存在」（`git rev-parse --verify --quiet refs/tags/vT`）与未决记录前后 SHA-256 比对取证；结论读退出码、`--format json` 字段、账本与提案目录文件，输出文案只核对关键片段。
- 发布级 PASS 以真实 `openlogos verify --release` 在副本中产生，不手写运行记录；副本的发布平台等于当前测试平台，所以 macOS、Linux 与 Windows 上的全量测试都能走通正向断言，生产平台的限定仍由 UT-S43-23 ④ 与入库策略约束。
- 被测 CLI 同源（delta-r3 F1）：只对 ③ 断言调用日志增长。③ 前后调用日志须有新增行，且新增行包含对 X 的发布级查询参数 `verify --release --check --commit <X 的 40 位 commit>`，证明打 tag 时查询本机 PASS 用的是本次构建产物的启动器，而不是 PATH 上其他位置的全局 CLI。⑨ 的 `check-tag` 不经 PATH 上的 CLI：它从 tag 说明取出运行记录，直接导入副本内的 `cli/dist/commands/verify-release.js` 调用 `evaluateReleaseCheck`，所以不对 ⑨ 断言调用日志，只断言同一注释 tag 对 X 校验退出 0。正向路径须能在没有全局 OpenLogos 的 Windows 上，从同一副本完成 ③ 与 ⑨。
- 每条用例经 OpenLogos reporter 写入 `logos/resources/verify/test-results.jsonl`，测试名包含对应 ID，`scenario_id="S43"`。

### 三、覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 12（提案通道） | UT-S43-30 |
| EX-43.22（tag 门禁拒绝） | UT-S43-30 |
| 功能规格 §2.116.8「固定提交」提案通道（C12） | UT-S43-30 |
