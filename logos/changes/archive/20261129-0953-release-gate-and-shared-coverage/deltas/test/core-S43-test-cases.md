## ADDED — S43 部署前要求发布级验收通过测试（release-gate-and-shared-coverage）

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
