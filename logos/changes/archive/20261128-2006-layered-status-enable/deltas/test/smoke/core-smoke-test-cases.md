## ADDED — OpenLogos 0.16.32 分层验收开启与自检安装态 smoke（SMOKE-core-385～392）

> 这组用例验证本提案 layered-status-enable 新增的命令族，已在本机全局安装态中以 0.16.32 的身份生效（功能规格 §2.113；需求 AC-LAYERED-CMD-18）。完整行为已由仓库内 UT-S13-345～UT-S13-369、ST-S13-65～ST-S13-74 覆盖。安装态取证：装上的是本次批准的 0.16.32；全局 CLI 在一次性项目中报告未开启的状态，主链路小节写错或配置结构错误时 `status` 列出问题、`enable` 拒绝且不写文件，合法时 `enable` / `disable` 只改一个字段，开启后在没有切片清单的普通提案上做提案级验收，`status` 能报告已收窄与未收窄。
>
> **夹具 `Q`（分层项目）**：每条用例在各自的 `mktemp -d` 一次性项目内执行，经全局 `openlogos init` 建立项目、再执行一次全局 `openlogos sync`（使托管资产为当前版本，开关命令的前置）后写入：
> - 单模块 `core` launched；`logos/logos.config.json` 中没有 `verify.layered`，另加一个键 `zzz_marker`（在 `verify` 之后）与 `verify.result_path`，用于核对其他键的取值与顺序；
> - 已合并测试规格：`core-S01-test-cases.md`（UT-S01-01、UT-S01-02，含「主链路用例」小节，列出 UT-S01-01）、`core-S02-test-cases.md`（UT-S02-01、UT-S02-02）、`core-S03-test-cases.md`（UT-S03-01）。
>
> **夹具 `V`（可验收）**：在 `Q` 之上：
> - `verify.pre_run_command` 指向 runner 写入一次性项目的测试入口。入口有两种，由用例选定：**收窄入口**读取 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，只为清单内的用例写通过结果；**全量入口**不读清单，为全部已定义用例写通过结果。两种入口都先清空结果文件，并把收到的清单变量原文记到项目外；
> - 用 runner 直接写配置的方式把 `verify.layered.enabled` 设为 `true`（SMOKE-core-390、391 的前置；开关命令本身由 SMOKE-core-388 验证），与其余内容一起提交；
> - 之后经全局 `openlogos change <slug>` 建立活跃提案（**不合并、没有切片清单**），声明 `assessment: assessed`、`shared_change: false`，`scenarios` 为 S02（由夹具函数写成含 `id` 与非空 `reason` 的对象）；提案期间修改一个不匹配缺省 `shared_paths` 的源码文件；
> - 缺省提案集合为 UT-S01-01、UT-S02-01、UT-S02-02；UT-S01-02 与 UT-S03-01 在集合之外。
>
> **测试入口不是被测对象**：它只决定上报哪些用例的结果。被测的是全局 `openlogos verify` 写入的历史摘要与全局 `openlogos layered status` 的判读。
>
> **字节不变**：指命令执行前后 `logos/logos.config.json` 的 SHA-256 相同；「零写入」另核对修改时间不变。
>
> **版本**：本次批准的目标版本是 `0.16.32`（需求 AC-LAYERED-CMD-18）。runner 中把它写成唯一的常量 `APPROVED_VERSION = '0.16.32'`，SMOKE-core-385 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.32` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。runner 直接执行全局 CLI，不经 AI 工具调用，guard 不介入；受限命令的判定由仓库内 UT-S09-507～517 覆盖。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-385 | 安装态版本、制品身份与命令在位 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 执行全局 `openlogos layered --help` | ① `--version` 等于 `0.16.32`，并等于本次成功部署回执中的 `candidate_version` 与源码候选版本；入口无 workspace link，回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 退出码 0，帮助中列出 `status`、`enable`、`disable` | 保留失败证据，回流修复；不得写 pass |
| SMOKE-core-386 | 未开启的项目：`status` 报告配置、主链路与空清单 | 夹具 `Q` | 在项目根执行全局 `openlogos layered status --format json`；执行前后记录项目内全部文件的清单与哈希 | 退出码 0，标准输出可整体解析；`cli_version="0.16.32"`；`managed_assets.ok=true`、`sync_stamp="current"`；`config.enabled=false`、`main_path_max=50`、`shared_paths_source="default"`、`invalid_fields=[]`；`main_path.count=1`、`limit=50`、`files` 恰为 `["logos/resources/test/core-S01-test-cases.md"]`、`problems=[]`；`last_run.result="unknown"`、`reason="no_proposal_run"`、`run_id=null`；`readiness.ready=true`、`items=[]`；项目内没有文件被创建或修改 | 同上 |
| SMOKE-core-387 | 有阻塞项时 `status` 列出问题，`enable` 以相同的项拒绝且不写文件 | 夹具 `Q`，分两臂：① 把 S01 的主链路小节改为另列出未定义的 `UT-S01-99`；② 主链路小节合法，把配置中的 `verify` 改为字符串 `"npm test"` | 每臂依次执行全局 `openlogos layered status --format json`、`openlogos layered enable --format json` | 两臂 `status` 退出码 0、`readiness.ready=false`；① 的阻塞项恰为一项 `code="main_path_invalid"`，`file` 为 S01 的文档，`problem="undefined_id"`，`id="UT-S01-99"`，`line` 为正整数；② 的阻塞项恰为一项 `code="verify_not_object"`、`field="verify"`；两臂 `enable` 都以 1 退出，标准错误的错误信封 `error.code="LAYERED_NOT_READY"`，`details.blockers` 与同臂 `status` 的阻塞项逐项相同（`severity`、`code`、`field`、`file`、`id`、`line`、`problem`）；配置文件字节不变 | 同上 |
| SMOKE-core-388 | `enable` 只写一个字段，重复执行零变化 | 夹具 `Q` | ① 全局 `openlogos layered enable --format json`；② 读取并解析配置；③ 再执行一次同一命令；④ 全局 `openlogos layered status --format json` | ① 退出码 0，`enabled=true`、`changed=true`、`previous_enabled=null`，`hints` 含 `runner_must_select_files`；② 解析后与写入前相比只多出 `verify.layered`（值为 `{"enabled": true}`）；顶层键顺序不变，`zzz_marker` 与 `verify.result_path` 的取值不变，`layered` 在 `verify` 内的末尾；项目内没有残留临时文件；③ 退出码 0，`changed=false`，配置文件字节与修改时间不变；④ `config.enabled=true` | 同上 |
| SMOKE-core-389 | `disable` 只写回 `false`，重复执行零变化 | SMOKE-core-388 的步骤 ① 执行后的同一种项目（本用例自建，先执行一次全局 `openlogos layered enable`） | ① 全局 `openlogos layered disable --format json`；② 读取并解析配置；③ 再执行一次同一命令；④ 全局 `openlogos layered status --format json` | ① 退出码 0，`enabled=false`、`changed=true`、`previous_enabled=true`，`hints` 含 `layered_narrowing_off`；不带 `--format` 再对另一份同样的项目执行一次，文本输出含「恢复为项目原有的验收范围」、不含「全量」；② 解析后只有 `verify.layered.enabled` 变为 `false`，其他键的取值与顺序不变；③ 退出码 0，`changed=false`，配置文件字节与修改时间不变；④ `config.enabled=false` | 同上 |
| SMOKE-core-390 | 普通提案的提案级验收后报告已收窄 | 夹具 `V`，收窄入口 | ① 全局 `openlogos verify --format json`；② 全局 `openlogos layered status --format json`；③ 全局 `openlogos history list --kind verify --format json` | ① 验收完成，`layers.expansion.level` 不是 `full`，`layers.outside_result_count=0`，`warnings` 不含 `layered_runner_not_narrowed`；入口收到的清单恰为 UT-S01-01、UT-S02-01、UT-S02-02；记 `data.history.run_id` 为 H；② `last_run.result="narrowed"`、`reason=null`、`run_id` 等于 H，`summary.expansion_level` 等于 ① 的扩大级别，`summary.execution_count=3`、`inside_result_count=3`、`outside_result_count=0`；清单不含 `runner_not_narrowed`；③ 编号为 H 的记录 `verify_mode=null`、`level="proposal"`、`result_source="executed"`，带 `layers` 且四个子字段与 ② 的 `summary` 相同 | 同上 |
| SMOKE-core-391 | 普通提案的提案级验收后报告未收窄 | 夹具 `V`，全量入口 | ① 全局 `openlogos verify --format json`；② 全局 `openlogos layered status --format json` | ① `warnings` 含 `layered_runner_not_narrowed`，`layers.outside_result_count=2`（UT-S01-02、UT-S03-01 两行）；记 `data.history.run_id` 为 H；② `last_run.result="not_narrowed"`、`reason=null`、`run_id` 等于 H，`summary.outside_result_count=2`；`readiness.items` 含一项 `severity="notice"`、`code="runner_not_narrowed"`；`readiness.ready=true` | 同上 |
| SMOKE-core-392 | 存量项目：未同步或注册缺失时开关命令拒绝、`status` 报告同一原因，同步后可用；已开启而主链路失效时 `enable` 以阻塞项为准 | 夹具 `Q`，分三臂（第 ③ 臂：保持同步戳有效，先执行一次全局 `openlogos layered enable` 使开关为 `true`，再从 `.claude/settings.json` 删去 guard 的 PreToolUse 托管条目；对它依次执行全局 `openlogos layered status --format json`、`openlogos layered enable --format json`，预期 `status` 的 `managed_assets.ok=false`、`reason="hook_not_registered"`、`sync_stamp="current"`，`enable` 以 1 退出、`error.code="LAYERED_SYNC_REQUIRED"`、`details.reason="hook_not_registered"`，没有 `changed` 为 `false` 的成功信封，配置文件字节与修改时间不变）。前两臂：① 把 `logos/.openlogos-sync.json` 的 `managedAssetsHash` 改为另一个值，并把 `.claude/openlogos/bin/guard-check` 换成不认识 `layered` 命令的替身（模拟全局 CLI 升级前初始化的项目）；② 保持已同步，先执行一次全局 `openlogos layered enable`，再把 S01 的主链路小节改为另列出未定义的 `UT-S01-99` | ① 依次执行全局 `openlogos layered status --format json`、`openlogos layered enable --format json`、`openlogos layered disable --format json`、`openlogos sync`、`openlogos layered status --format json`、`openlogos layered enable --format json`；② 依次执行全局 `openlogos layered status --format json`、`openlogos layered enable --format json` | ① 第一次 `status` 退出码 0，`managed_assets.ok=false`、`reason="stamp_stale"`、`sync_stamp="stale"`；`enable` 与 `disable` 都以 1 退出，错误信封 `error.code="LAYERED_SYNC_REQUIRED"`、`details.reason="stamp_stale"`，`details.paths` 与 `status` 的 `managed_assets.paths` 相同，配置文件字节与修改时间不变；sync 成功后项目内的 `guard-check` 不再是替身（内容含 `layered-enable` 的识别），第二次 `status` 的 `managed_assets.ok=true`，`enable` 退出码 0、`changed=true`；② `status` 的 `config.enabled=true`、`ready=false`，阻塞项为一项 `main_path_invalid`；`enable` 以 1 退出，`error.code="LAYERED_NOT_READY"`，`details.blockers` 与 `status` 的阻塞项逐项相同，配置文件字节与修改时间不变 | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；不联网，不在一次性项目里安装依赖。
- **不得**触碰以下对象：本仓活跃提案；本仓 `logos/logos.config.json`（不在本仓执行 `layered enable` / `disable`）；本仓 `logos/resources/`（结果账本除外）；本仓验收历史、运行态目录与账本；本仓的 git 分支、工作区与配置；本仓登记表；用户其他仓库（包括 runlogos）；本机全局 prefix；用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；目标不是 test 的 skip 行与窗口之外的 skip 行，都不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-LAYERED-CMD-01、02、03、04、09、10、11、12、14、18、19；功能规格：§2.113。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.32 本机测试环境发布（layered-status-enable）」。
- 仓库内对应用例：
  - SMOKE-core-386：UT-S13-345；
  - SMOKE-core-387：UT-S13-348、UT-S13-349；
  - SMOKE-core-388：UT-S13-352、UT-S13-353；
  - SMOKE-core-389：UT-S13-355、UT-S13-356；
  - SMOKE-core-390：UT-S13-357、ST-S13-65；
  - SMOKE-core-391：ST-S13-66；
  - SMOKE-core-392：UT-S13-367、UT-S13-368、ST-S13-73（插件宿主的注册缺失由 UT-S13-369 覆盖，安装态只取 Claude Code 一个宿主）。
- 未在安装态重复的各项，及其理由：
  - 无法判断的各原因、只判读最近一次不回退、集合内外都为 0（AC-LAYERED-CMD-05、06、07）与 checkpoint 不作依据（AC-LAYERED-CMD-08）：判读逻辑与安装方式无关，由 UT-S13-360～363、ST-S13-67、68、70 覆盖；
  - 主链路为 0 条时的提示（AC-LAYERED-CMD-13）：由 UT-S13-350 覆盖；
  - guard 受限与各宿主的处理（AC-LAYERED-CMD-15、16）：runner 不经 AI 工具调用，无法在安装态制造宿主审批；由 UT-S09-507～517 覆盖，sync 之后项目内 guard 对开关命令返回审批由 ST-S13-73 覆盖；
  - 在活跃提案中开启时当次扩大到全量、关闭后按模块范围验收、提案内往返后回执不报全量：由 ST-S13-71、ST-S13-72、ST-S13-74 覆盖；
  - 生成指令（AC-LAYERED-CMD-17）：由 UT-S08-97～100 覆盖，部署后的本仓 sync 读回另作核对（部署方案「部署、sync 与部署后检查」第 2 条）。

### 四、自动化与证据要求

- 新增 runner `scripts/smoke-layered-status-enable.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行。runner 显式分派 SMOKE-core-385～SMOKE-core-392，不得依靠通配发现后无条件 PASS。
- **目标环境优先判断**：沿用通用安装态 runner 的入口判断。宿主已指定 `OPENLOGOS_SMOKE_ENV` 且不是 `test` 时，runner 首先为全部 owned ID 写带原因的显式 skip（原因 `env-not-test`，缺失项 `OPENLOGOS_SMOKE_ENV=test`），skip 行不声明 `target_environment`，随即以成功状态退出，不再判断提案窗口与部署回执。
- **适用窗口**：活跃变更为 `layered-status-enable`，或设置了 `OPENLOGOS_LSE_SMOKE=1`。窗口之外，为全部 owned ID 写 skip，不声明 `target_environment`。环境变量一律使用 `OPENLOGOS_LSE_` 前缀。
- **部署前置**：先读部署账本中本提案在 test 的最后一条成功 deploy。没有记录时写显式 `skip`，并携带缺失项。有记录时，要求源码候选版本可读，且回执满足以下全部条件，任一不符判 fail：同一 deploy_id；`result=done`；`candidate_version` 等于源码候选版本，且等于 `APPROVED_VERSION`（`0.16.32`）；`entry_realpath` 为非空绝对路径。有 skip 时不得写 `SMOKE_PASS`。
- **子进程与超时**：全局 CLI 与入口子进程在独立进程组中运行，每次限时 120 秒；到时对整个进程组强制终止，判 fail。子进程的环境中不继承 runner 自身的 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`。
- **判定方式**：按预期退出码与输出通道判定。成功输出对 `stdout.trim()` 整体 `JSON.parse`；`enable` 被拒绝时对 `stderr.trim()` 整体解析错误信封。以下情况都判该用例 fail，不得重试后写 pass：超时、被信号终止、启动错误、非预期退出码、信封无法整体解析、夹具 `V` 的验收扩大到了全量（此时无法区分收窄与未收窄，属夹具失效；夹具 `V` 因此先开启并提交，再建立提案）。「有没有写文件」读配置文件的 SHA-256 与修改时间；「入口收到了什么清单」读入口记下的原文；都不从 CLI 的文本输出推断。
- **失败证据**：行为用例失败时，在清理夹具之前把每条全局 CLI 命令的完整 stdout 与 stderr（含失败的 `init` 与 `change`）、配置文件执行前后的原文、入口记下的清单原文、结果文件原文、中央索引中相关历史记录的原文写入该用例的失败证据；文件不存在时明确记录缺失。
- **结果写入**：写入 smoke reporter，每条用例只有一条结果记录，字段含 `id/status/timestamp/duration_ms/environment/target_environment/evidence`；**失败不得写 pass**。
- 这组用例都不需要人参与，不带 `[manual]` 标记。
- 完成后运行 smoke 覆盖预检，确认 SMOKE-core-385～SMOKE-core-392 均被 runner 覆盖。
