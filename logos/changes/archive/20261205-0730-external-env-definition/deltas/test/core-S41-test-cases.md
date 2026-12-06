## ADDED — 外部环境定义测试（external-env-definition）

> 覆盖场景 `core-S41-environment-registry.md`「外部环境定义（external-env-definition）」（Step 1～11、EX-41.31～EX-41.40），功能规格 §2.130，`spec/environments.md` §17，`spec/cli-json-output.md`「外部环境定义（external-env-definition）」；需求 AC-ENV-EXT-01～08；Team openlogos #34；提案决策 C00、C03～C08。测试代码写入 OpenLogos reporter，`scenario_id="S41"`。
>
> **夹具 XE**：`mktemp -d` 一次性 launched git 项目，仓库登记表含：
> - `test`：`deploy.mode=script`，脚本 `deploy/ok.sh`（以可执行权限登记进 git，输出固定文字后退出 0）；
> - `prod`：`deploy.mode=script`（同一脚本）、`require_release_pass: true`、`secrets: [REPO_ONLY_TOKEN]`。
>
> 登记表、脚本与夹具文件都在同一次初始提交中。夹具 XE 没有处于 `ready-to-deploy` 的提案，部署类命令按 `spec/environments.md` §11.5 走版本通道：除特别说明外一律显式带 `--channel version --ref HEAD`（指定提交时为 `--ref <提交>`），不依赖默认通道（delta-r1 F3）。需要部署报告的用例另用夹具 XP：在 XE 基础上加一个已通过验收（`VERIFY_PASS`）、`tasks.md` 有 `[deploy]` 任务、`proposal_step` 为 `ready-to-deploy` 的活跃提案，部署命令显式带 `--channel proposal`。
>
> 外部定义文件写在项目之外的临时目录，用例以子进程环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS=<绝对路径>` 传入，不读取本机已有变量。CLI 用例执行本仓构建后的 `cli/dist/index.js`，带 `--format json`；加载与合并用例直接调用 `cli/src/lib/environments.ts` 的导出。全部用例不触碰本仓登记表、账本与活跃提案。

### 单元测试

| ID | 测试点 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|------|---------|------|---------|
| UT-S41-40 | 按环境 id 合并与来源 | Step 3～5、§17.4、AC-ENV-EXT-01 | 夹具 XE；外部定义 `source=runlogos-team`，含 `prod`（新 health、version、`secrets: [EXT_TOKEN]`、`aliases: [生产]`）与 `staging` | ① `env list --format json`；② `env show prod --format json`；③ `env show staging --format json` | ① `test` 的 `source=repo`；`prod` 的 `source=merged`、`aliases` 为外部值；`staging` 的 `source=external`；`prod` 与 `staging` 带 `target_sha256`；data 顶层 `external={path, sha256, source:"runlogos-team"}`，`sha256` 等于文件字节摘要。② `data.environment` 的 `health`、`version`、`secrets` 为外部值，`deploy` 为仓库配置，`source=merged`（列表不输出这三个治理字段，治理字段只在详情中核验，delta-r1 F4）。③ `data.environment` 无 `deploy`，`source=external` |
| UT-S41-41 | 外部定义无法加载 | EX-41.32、§17.6、AC-ENV-EXT-04 | 夹具 XE；六臂：相对路径、文件不存在、损坏 JSON、顶层为数组、`schema` 为其他值、`environments` 为对象 | 每臂分别运行 `env list`、`env check`、`deploy --env test --dry-run`、`approve --env prod`（由测试子进程调用）、`status` | 前四个命令 exit 1，错误信封 `error.code=ENV_EXTERNAL_INVALID`，message 含 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 与路径；`status` exit 0，`environments=[]`、`environment_registry_error.code=ENV_EXTERNAL_INVALID`；各臂运行前后项目文件与账本字节不变 |
| UT-S41-42 | 外部定义字段非法或合并冲突 | EX-41.33、§17.3、§17.6、AC-ENV-EXT-03 | 夹具 XE；臂：外部 `prod` 写 `deploy`；写 `require_release_pass`；写 `manual_acceptance`；写未知字段 `owner`；顶层写 `proposal_default_env`；外部 `staging` 的 alias 为 `test`（与仓库 id 冲突）；外部 tier 为 `qa` | 每臂 `env check --format json` 与 `deploy --env test --dry-run --format json` | `env check` exit 1，数据信封 `data.errors[]` 含 `ENV_FIELD_INVALID`（alias 冲突臂为 `ENV_DUPLICATE_ID_OR_ALIAS`），各项 `source=external`；`deploy` exit 1，错误信封 `error.code=ENV_REGISTRY_INVALID`，message 标明来自外部定义 |
| UT-S41-43 | 外部定义覆盖的环境不执行仓库门禁 | EX-41.34、§17.4 ①、AC-ENV-EXT-02 | 夹具 XE（该提交没有发布级验收记录）；外部定义覆盖 `prod` | ① 不设外部定义 `deploy --env prod --channel version --ref HEAD --dry-run`；② 设外部定义同一命令；③ 仓库 `prod` 改为 `require_approval: true` 与 `manual_acceptance: {enabled: true}` 并提交后，对新 HEAD 重复 ②，并读 `env show prod` | ① exit 1，`DEPLOY_RELEASE_UNVERIFIED`（不是 `DEPLOY_REF_REQUIRED`）；② exit 0，预演通过，plan 不含审批与发布级运行；③ 预演通过，不报 `DEPLOY_APPROVAL_REQUIRED`，`env show` 不出现 `manual_acceptance` |
| UT-S41-44 | 只在外部的环境没有部署配置 | EX-41.35、§17.4 ② | 夹具 XE；外部定义含 `staging` | `deploy --env staging --channel version --ref HEAD --dry-run` | exit 1，按 §11.1 报未配置部署；不写任何文件 |
| UT-S41-45 | 模块归属先按仓库解析 | EX-41.36、§17.4 ⑥、AC-ENV-EXT-05 | 多模块夹具：仓库登记表 `staging`（alias `preview`，带部署配置）与 `prod`；`logos-project.yaml` 中模块 `web` 声明 `environments: [preview]` | 两臂外部定义：① 覆盖 `staging` 且去掉 alias `preview`；② 覆盖 `staging`（无 `preview`）并把 `preview` 给 `prod`。每臂读 `env list` 的 `modules` 与 `deploy --env staging --channel version --ref HEAD --dry-run` 的目标模块，另读 `env check` | 两臂中 `staging` 的 `modules` 均为 `[web]`、`prod` 不含 `web`；部署预演的目标模块为 `web`；`env check` 不报 `ENV_GATE_REFERENCE_UNKNOWN`；另以仓库无此 id、外部有 `canary` 的声明 `environments: [canary]` 核对：按外部规范 id 精确匹配成功，写外部别名则报 `ENV_GATE_REFERENCE_UNKNOWN` |
| UT-S41-46 | 脱敏取两份密钥名的并集 | EX-41.37、§17.4 ⑦、AC-ENV-EXT-06 | 夹具 XE；部署脚本改为输出 `$REPO_ONLY_TOKEN` 与 `$EXT_TOKEN`；子进程环境设两者为固定占位值（不敏感，长度满足 §11.7）；外部定义覆盖 `prod` 且 `secrets: [EXT_TOKEN]`；`prod` 去掉门禁 | `deploy --env prod --channel version --ref HEAD --format json` | 部署日志文件、stdout / stderr 回显与 JSON 输出尾部都不含两个占位值原文，均为遮盖形式 |
| UT-S41-47 | agent 部署来源以首次受理为准 | EX-41.38、§17.7、AC-ENV-EXT-07 | 夹具 XE，`prod` 改为 `deploy.mode=agent` 并去掉门禁；外部定义覆盖 `prod` | ① 发起 `deploy --env prod --channel version --ref HEAD --format json` 登记未决，从输出取得并保存 `data.deploy_id`；② 改写外部文件（改 health）；③ `deploy --env prod --complete <① 的 deploy_id> --result done --format json` | ③ exit 0；同一 `deploy_id` 的未决记录与账本 done 记录中，`environment_source=external`、`external_sha256` 与 `external_target_sha256` 都等于 ① 时文件的值，不等于改写后的值（delta-r1 F5） |
| UT-S41-48 | CI 补记时未设外部定义（来源与遮盖） | EX-41.38、§17.7 | 夹具 XE，`prod` 改为脚本型 CI：`deploy.mode=ci`、`provider=script`，`trigger_script` 与 `status_script` 为 git 跟踪的可执行脚本，`timeout_sec: 2`、`poll_interval_sec: 1`；`status_script` 读取项目外临时目录中的状态开关文件：开关不存在时始终返回运行中、不打印任何变量，开关存在时返回成功并打印一行带固定标签的测试行 `EED-MASK-PROBE=$EXT_ONLY_TOKEN`；`prod` 去掉门禁；外部定义覆盖 `prod` 且 `secrets: [EXT_ONLY_TOKEN]`（仓库条目不声明它）；子进程环境中 `EXT_ONLY_TOKEN` 为固定占位值 | ① 开关不存在时，设外部定义执行 `deploy --env prod --channel version --ref HEAD --format json`，直到观察超时；② 在启动第二个 CLI 进程之前创建状态开关文件；③ 不设外部定义（`EXT_ONLY_TOKEN` 仍在环境中）执行 `deploy --env prod --reconcile --format json` | ① 账本记录为 `result=unknown`、`failure_reason=ci-observe-timeout`，取得 `deploy_id`；同一 `deploy_id` 的未决记录仍在，含 `mask_secret_names`（有 `EXT_ONLY_TOKEN`，只存名称、不含占位值）与三个来源字段；③ 补记写出同一 `deploy_id` 的 done 记录，带 ① 时的三个来源字段；部署日志中**本次补记追加**的片段含 `EED-MASK-PROBE=` 标签且其后为 `***`、不含占位值原文（正向断言日志经过脱敏）；第二个进程的 stdout、stderr 与 JSON `data.output_tail` 不含占位值原文——成功补记不实时回显、`output_tail` 为空字符串属正常，不要求其中出现遮盖文本（delta-r2 F1、delta-r3 F1） |
| UT-S41-49 | `deploy-done` 直接登记外部环境 | §17.7、AC-ENV-EXT-07 | 夹具 XP；外部定义含 `staging` | `deploy-done --env staging` | 账本 deploy 记录带 `environment_source=external`、`external_sha256`、`external_target_sha256`，值为该次解析结果；不设外部定义对 `test` 登记时三个字段都不出现 |
| UT-S41-50 | 同一 id 改指另一目标 | EX-41.39、§17.5、§17.8、AC-ENV-EXT-08 | 夹具 XE；`staging` 只在外部定义中出现，仓库补一个 `staging` 条目提供 `deploy`；外部定义 A 与 B 的 `staging` health 不同 | ① 按 A 以 `--channel version --ref <A1>` 部署提交 A1；② 改为 B，以 `--ref <B1>` 部署 B1，读 `env show staging` 与 `deploy --env staging --rollback --dry-run`；③ 按 B 以 `--ref <B2>` 再部署 B2，重复读取；④ 只改 B 中 `staging` 的 `name` 与 `description` 后读取 | ②：`current_ref=B1`，`previous_ref=null`，回滚预演报 `DEPLOY_ROLLBACK_TARGET_MISSING`；③：`previous_ref=B1`，回滚目标为 B1（不是 A1）；④：结论同 ③（目标指纹不变）；`history` 始终展示全部记录并带来源 |
| UT-S41-51 | 仓库定义与外部定义交替使用 | EX-41.40、§17.8、AC-ENV-EXT-08 | 夹具 XE 增 `staging`（仓库定义，带部署配置）；仓库 `prod` 改为 `promote_from: staging`、`require_approval: true` | ① 以账本夹具写入：`prod` 对提交 P 的审批；外部定义下 `prod` 部署 P 的 done 记录；外部定义下 `staging` 部署 Q 的 done 记录与其 verified smoke；② 不设外部定义，读 `env show prod` 的审批状态并预演 `deploy --env prod --channel version --ref <Q> --dry-run` | 审批仍未使用（外部部署不消耗）；预演报 `DEPLOY_PROMOTION_UNVERIFIED`（外部的 staging 冒烟不作为仓库定义的晋级证据） |
| UT-S41-52 | 目标指纹的计算 | §17.5 | 直接调用指纹函数 | 同一环境条目：① 基准；② 只改 `name`、`aliases`、`description`；③ `secrets` 换顺序并重复一项；④ 改 `health`；⑤ 改 `tier` | ①②③ 指纹相同；④⑤ 与 ① 不同；值等于按 `tier`、`health`、`version`、`secrets` 键序无空白序列化后的 SHA-256（测试内写出期望字符串） |

### 场景测试

| ID | 测试点 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|------|---------|------|---------|
| ST-S41-09 | 真实 CLI：未提供外部定义零变化 | EX-41.31 | 既有 S41 ST 夹具；子进程环境显式删除 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，另一臂设为空字符串 | `env list` / `env show` / `env check` / `status` 的 JSON | 两臂与引入前的输出逐字一致（除 `timestamp` 与信封 `version`）；不出现 `external`、`source`、`target_sha256` |
| ST-S41-10 | 真实 CLI：按外部定义部署并留痕 | Step 1～11、AC-ENV-EXT-01、02 | 夹具 XP（`ready-to-deploy` 的活跃提案）；外部定义覆盖 `prod` | ① `env list`；② `deploy --env prod --channel proposal`；③ `env show prod`；④ 读部署报告、账本、提案 `tasks.md` 与 `DEPLOY_DONE`；⑤ 比较运行前后仓库登记表与工作区 git 状态 | ① `prod` 为 merged、带 `target_sha256`；② exit 0，不因 `require_release_pass` 拒绝；③ `current_ref` 为本次提交，历史中本次记录带三个来源字段；④ 部署报告含「环境来源: external」一行，账本记录带三个字段；提案 `tasks.md` 的 `[deploy]` 任务已勾选，`DEPLOY_DONE` 已写入且其 `deploy_id` 与账本本次记录相同；⑤ 登记表字节不变；工作区的变化恰为提案通道合同约定的写入——CLI 运行态目录、部署报告、提案 `tasks.md` 与 `DEPLOY_DONE`——此外无其他变化（delta-r2 F3） |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 1～8（加载、校验、合并） | UT-S41-40、ST-S41-10 |
| Step 9～11（部署留痕与互认） | UT-S41-47、UT-S41-49、ST-S41-10 |
| EX-41.31 | ST-S41-09 |
| EX-41.32 | UT-S41-41 |
| EX-41.33 | UT-S41-42 |
| EX-41.34 | UT-S41-43、ST-S41-10 |
| EX-41.35 | UT-S41-44 |
| EX-41.36 | UT-S41-45 |
| EX-41.37 | UT-S41-46 |
| EX-41.38 | UT-S41-47、UT-S41-48 |
| EX-41.39 | UT-S41-50、UT-S41-52 |
| EX-41.40 | UT-S41-51 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；外部定义只经子进程环境变量传入，不修改测试进程自身的环境。
- 账本夹具逐行写入一次性项目，不读写本仓账本。
- 全部用例写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S41"`。
