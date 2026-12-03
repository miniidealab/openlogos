## ADDED — OpenLogos 0.16.37 分层验收简易档安装态 smoke（SMOKE-core-412～421）

> 这组用例验证本提案 layered-lite-tier 已在本机全局安装态中以 0.16.37 的身份生效（功能规格 §2.118；需求 AC-LAYERED-LITE-18）。完整行为已由仓库内 UT-S13-399～UT-S13-438、ST-S13-81～ST-S13-90、UT-S09-529～UT-S09-541、UT-S11-116～UT-S11-120、ST-S11-55 覆盖；这里只在安装态重复用户最直接感知的路径。
>
> **夹具 `T`**（两场景项目）：每条用例在各自的 `mktemp -d` 一次性项目内执行。
> - **项目**：经全局 `openlogos init`（`--ai-tool claude-code`）建立，写入 `logos/logos-project.yaml`（单模块 `core` launched），再执行一次全局 `openlogos sync` 部署托管的 guard 副本。
> - **已合并测试规格**：`core-S01-test-cases.md`（UT-S01-01、UT-S01-02）、`core-S02-test-cases.md`（UT-S02-01、UT-S02-02）；除另有说明外没有主链路小节。
> - **测试入口**：`verify.pre_run_command` 指向 runner 自建的记录型入口——每次被启动就向项目外追加一条记录（收到的 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 原文与实际执行的用例 ID），收到清单时只执行、只上报清单内的用例，否则执行全部用例；结果经 OpenLogos reporter 写入。「入口没有被启动」指这份记录不存在。
> - **git**：`git init` 并提交全部内容，工作区干净。除另有说明外没有 `verify.layered`。
>
> **夹具 `T-prop`**：夹具 `T` 先按用例给出的方式开启分层并提交，再经全局 `openlogos change <slug>` 建立活跃提案：`deltas/test/core-S01-test-cases.md` 新增 UT-S01-03 并经全局 `openlogos merge` 写入 `SPEC_MERGED`（本提案用例为 UT-S01-03，delta 触及场景 S01）；merge 之前删去 `proposal.md` 的「受影响场景」段（缺段即声明不可用；`openlogos merge` 对缺段只警告，对未填写的脚手架占位 `assessment: pending` 会拒绝合并，所以不保留占位）；runner 断言 merge 退出码为 0 且提案目录有 `SPEC_MERGED`，不满足时依赖本夹具的用例判 fail；提案期间另改一个源码文件。
>
> **夹具 `T-vitest`**（存量项目）：夹具 `T` 的项目，但已合并测试规格只定义两条用例——`core-S01-test-cases.md` 的 UT-S01-01 与 `core-S02-test-cases.md` 的 UT-S02-01；测试文件为真实的 vitest 测试 `tests/a.test.ts`（UT-S01-01）与 `tests/b.test.ts`（UT-S02-01），每个文件在模块加载时向项目外的记录文件追加一行自己的文件名；`verify.pre_run_command` 直接是 `node` 加本仓 `cli/node_modules` 中的 vitest 入口文件与 `run`（没有接入按清单选文件的入口，全部测试文件都被加载）；vitest 按文件隔离执行，模板的 reporter 会各自清空结果文件、后一个文件抹掉前一个文件的结果，因此接入前的对照组按规范「清空策略」配置 vitest 的 `globalSetup`：每轮开始时清空结果文件一次并设置 `OPENLOGOS_TEST_RESULTS_RESET=1`，两个文件的 reporter 都只追加；reporter 取一次性项目中由全局 `openlogos init` 部署的 `logos/spec/test-results.md` 的模板代码块原文。找不到 vitest 入口文件或模板代码块时相关用例 fail，并在失败证据中写明缺失的路径。
>
> **开关命令的执行**：runner 以子进程直接执行全局 `openlogos layered …`，不经 AI 工具调用，guard 不介入；guard 的提示由 SMOKE-core-421 以 hook 输入单独验证。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.37'`，SMOKE-core-412 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.37` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-412 | 安装态版本、制品身份与新参数在位 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 执行全局 `openlogos layered --help` | ① `--version` 等于 `0.16.37`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 退出码 0，帮助含 `--lite` 与 `--proposal-only` | 停止后续完成流程，保留证据，按部署方案回退或回流修复 |
| SMOKE-core-413 | 未开启与完整档的验收范围与 0.16.36 一致 | 分两臂：① 夹具 `T-prop` 但不开启分层；② 夹具 `T-prop`，以不带参数的全局 `openlogos layered enable` 开启 | 每臂全局 `openlogos verify --format json`，读入口记录；② 另读取配置 | ① 输出没有 `layers`；入口执行全部五条用例；② 配置的 `verify.layered` 恰为 `{"enabled": true}`（没有 `tier` 键）；`layers.tier="full"`；`layers.declaration.status="missing"`；`layers.expansion.level="full"`，原因含 `declaration_missing` 与 `module_scope_unavailable`；入口执行全部五条用例 | 同上 |
| SMOKE-core-414 | 简易档：声明不可用只执行选中的用例，起点不可用仍为全量 | 夹具 `T-prop`，以全局 `openlogos layered enable --lite` 开启 | ① 读取配置；② 全局 `openlogos verify --format json`，读入口记录；③ 删除 guard 中的 `baseRef` 后再次 verify，读入口记录 | ① `verify.layered` 为 `{"enabled": true, "tier": "lite"}`；② 退出码 0，`gate.result="PASS"`；`layers.tier="lite"`，`layers.declaration.status="missing"`，`level="none"`；入口收到的清单恰为 UT-S01-01、UT-S01-02、UT-S01-03，S02 的两条用例未执行；`warnings` 含 `layered_declaration_not_expanded`；③ `level="full"`，原因含 `base_ref_unavailable`，入口执行全部五条用例 | 同上 |
| SMOKE-core-415 | 只跑本提案用例 | 夹具 `T-prop`，以全局 `openlogos layered enable --lite --proposal-only` 开启 | ① 读取配置；② 全局 `openlogos verify --format json`，读入口记录 | ① `verify.layered` 另有 `"proposal_only": true`；② `gate.result="PASS"`；`layers.proposal_only=true`；入口收到的清单恰为 `["UT-S01-03"]`；`layers.affected.scenarios` 仍列出 S01 | 同上 |
| SMOKE-core-416 | 集合为空判 FAIL，不执行预跑命令；结果文件存在与否结论相同 | 夹具 `T`，以 `--lite` 开启并提交；建立活跃提案，只含一份非测试文档的 delta 并 merge，声明 `assessment: assessed`、`shared_change: false`、`scenarios: []`；分两臂：① 项目中从未生成过结果文件；② 结果文件中预先放一行上一轮留下的记录 | 每臂全局 `openlogos verify --format json`；读入口记录、结果文件、提案目录、`acceptance-report.md` 与 `openlogos history list --kind verify --format json` | 两臂都是带 `gate` 的完整响应（不是 `NO_TEST_RESULTS` 错误信封），退出码非 0 且相同；`gate.result="FAIL"`、`gate.reason="layered_set_empty"`；入口没有被启动；提案目录没有 `VERIFY_PASS`；报告写明原因并含补充用例与声明受影响场景的提示；该次历史记录 `result_source="none"`；① 结果文件仍不存在；② 结果文件字节不变 | 同上 |
| SMOKE-core-417 | 集合预览与正式验收一致，读取不写文件 | SMOKE-core-414 同样的项目（本用例自建），尚未执行过 verify；记录项目内全部文件的清单与哈希 | ① 全局 `openlogos layered status --format json`；② 再次记录文件清单与哈希；③ 全局 `openlogos verify --format json` | ① `plan.tier="lite"`、`plan.available=true`、`plan.gate_block=null`，`plan.eligible_test_ids` 恰为 UT-S01-01、UT-S01-02、UT-S01-03；② 与读取前逐项相同（没有验收历史记录、没有结果文件变化），入口没有被启动；③ `layers.execution.ids` 与 ① 的清单相同 | 同上 |
| SMOKE-core-418 | 主链路超限的项目按目标档位开启 | 夹具 `T`，S01 的测试规格加「主链路用例」小节并列出两条用例，配置 `verify.layered` 为 `{"main_path_max": 1}` | ① 全局 `openlogos layered enable --lite --proposal-only --format json`；② 全局 `openlogos layered status --format json`；③ 全局 `openlogos layered enable --lite --format json`；④ 读取配置 | ① 退出码 0，`changed=true`，`notices` 含一项 `main_path_over_limit`；② `readiness.ready=true`，该项 `severity="notice"`；③ 退出码 1，`error.code="LAYERED_NOT_READY"`，`details.blockers` 含 `main_path_over_limit`；④ 配置仍为只跑本提案用例（`tier: "lite"`、`proposal_only: true`） | 同上 |
| SMOKE-core-419 | 存量 vitest 项目：接入前全部测试文件被启动且两边的结果都保留，接入后只启动选中的文件 | 夹具 `T-vitest`（接入前的对照组带清空一次的 `globalSetup`），以 `--lite` 开启并提交；建立只触及 S01 的活跃提案（`deltas/test/core-S01-test-cases.md` 新增 UT-S01-03 并 merge，对应的测试写在 `tests/a.test.ts`；声明 `assessment: assessed`、`shared_change: false`、`scenarios: []`；提案集合为 UT-S01-01、UT-S01-03） | ① 全局 `openlogos verify --format json`，读记录文件与结果文件；② 全局 `openlogos layered status --format json`；③ 按部署到项目内的 `logos/spec/test-results.md`「按清单选文件的测试入口」加入 Node 入口、vitest 配置函数、vitest runner 并按「vitest 配置的接法」修改配置，把 `pre_run_command` 指向入口，去掉对照组的 `globalSetup`；清空记录文件；④ 全局 `openlogos verify --format json`，读记录文件与结果文件；⑤ 全局 `openlogos layered status --format json` | ① `gate.result="PASS"`；记录文件含 `a.test.ts` 与 `b.test.ts`；结果文件同时有集合内的 UT-S01-01、UT-S01-03 与集合外的 UT-S02-01 的结果行；`layers.outside_result_count=1`，`warnings` 含 `layered_runner_not_narrowed`；② `last_run.result="not_narrowed"`；④ `gate.result="PASS"`；记录文件只有 `a.test.ts`；结果文件只有 UT-S01-01、UT-S01-03 的结果行；⑤ `last_run.result="narrowed"`、`last_run.summary.tier="lite"`。①④ 的 `layers.total.ids` 相同 | 同上 |
| SMOKE-core-420 | 报告与 status 给出档位与全量回归提醒 | SMOKE-core-414 同样的项目（本用例自建），工作区干净 | ① 全局 `openlogos verify --format json`，读 `acceptance-report.md`；② 全局 `openlogos status --format json` 与 `openlogos status`；③ 全局 `openlogos layered status --format json` | ① `layers.release_debt.count=1`，`slugs` 恰为本提案，`unconfirmed=[]`，`release_commit=null`，`release_debt_reason=null`；该次验收历史记录带 `inputs_dirty=false`；报告的级别为「提案级（简易）」，有「全量回归提醒」小节并含 `openlogos verify --release`；② JSON 的 `release_debt` 与 ① 相同；文本有一行提醒并含本提案的 slug；③ `config.tier="lite"`，`release_debt` 与 ① 相同；三条命令的退出码都为 0 | 同上 |
| SMOKE-core-421 | 部署到项目内的 guard 按档位给出审批提示 | 夹具 `T`（已 sync）；runner 先断言 `.claude/openlogos/bin/guard-check` 与全局包内 `claude-plugin-template/bin/guard-check` 逐字节一致 | 以 hook 输入 JSON（`permission_mode: "default"`）依次调用项目内的 `guard-check`，命令分别为 `openlogos layered enable --lite`、`openlogos layered enable --lite --proposal-only`、`openlogos layered enable`；另以 `permission_mode: "bypassPermissions"` 调用第一条 | 前三次 stdout `permissionDecision: "ask"`、exit 0；reason 依次含「开启分层验收的简易档」「并只跑本提案用例」与既有的「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）」，前两条都含 `openlogos verify --release`，各含命令原文；第四次 exit 2；配置文件字节在四次调用前后不变 | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；不联网（vitest 取自本仓 `cli/node_modules`）。
- **不得**触碰以下对象：
  - 本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置——**包括不在本仓执行任何开关命令**；
  - 本仓 `logos/resources/`（结果账本除外）、本仓 git 分支、tag 与工作区；
  - 用户其他仓库、本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；skip 行不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-LAYERED-LITE-01、02、04～07、09、10、13、14、16、17、18；功能规格：§2.118。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.37 本机测试环境发布（layered-lite-tier）」。
- 仓库内对应用例：
  - SMOKE-core-413：UT-S13-401、ST-S13-90；
  - SMOKE-core-414：UT-S13-403～UT-S13-405、ST-S13-81、ST-S13-82、UT-S09-535；
  - SMOKE-core-415：UT-S13-411、ST-S13-83；
  - SMOKE-core-416：UT-S13-416、ST-S13-84；
  - SMOKE-core-417：UT-S13-424、ST-S13-85；
  - SMOKE-core-418：UT-S09-539；
  - SMOKE-core-419：ST-S13-87；
  - SMOKE-core-420：UT-S13-438、UT-S11-117、UT-S11-120；
  - SMOKE-core-421：UT-S09-529～UT-S09-531。
- 未在安装态重复的各项：多切片提案的集合预览与 checkpoint 基线部分（AC-LAYERED-LITE-08、10 的切片分支）、全量回归提醒的多分支与多平台情形（12）、技能文字（11）、生成指令（15）、Cursor 与 qoder / workbuddy / zcode 的判定（14 的其余宿主）。这些与安装方式无关，由仓库内用例覆盖；生成指令的实际内容在部署后的本仓 `openlogos sync` 读回中核对。

### 四、自动化与证据要求

- **runner**：新增 `scripts/smoke-layered-lite-tier.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行；显式分派 SMOKE-core-412～SMOKE-core-421。
- **目标环境优先判断**：宿主已指定 `OPENLOGOS_SMOKE_ENV` 且不是 `test` 时，先为全部 owned ID 写带原因的显式 skip（`env-not-test`），以成功状态退出。
- **适用窗口**：活跃变更为 `layered-lite-tier`，或设置了 `OPENLOGOS_LLT_SMOKE=1`；窗口之外写 skip。环境变量一律使用 `OPENLOGOS_LLT_` 前缀。
- **部署前置**：
  - 先读部署账本中本提案在 test 的最后一条成功 deploy；没有记录时写显式 skip 并携带缺失项。
  - 有记录时，回执须满足：同一 deploy_id、`result=done`、`candidate_version` 等于源码候选版本与 `APPROVED_VERSION`、`entry_realpath` 为非空绝对路径；任一不符判 fail。
  - 有 skip 时不得写 `SMOKE_PASS`。
- **身份前置与依赖**：SMOKE-core-412 失败时其余用例不执行，各写一条「身份校验失败、用例未执行」的失败记录。其余用例各自建立夹具，互不依赖。
- **子进程与超时**：全局 CLI、git 与 vitest 子进程在独立进程组中运行，每次限时 120 秒（SMOKE-core-419 的 verify 限时 300 秒）；超时、被信号终止、启动错误、非预期退出码、输出无法解析都判该用例 fail，不得重试后写 pass。
- **判定依据**：「执行了哪些用例」读入口记录；SMOKE-core-419 的「启动了哪些测试文件」只读各测试文件留下的记录文件，不以门禁 PASS 或用例数代替。
- **失败证据**：失败时在清理夹具之前写入每次 CLI 调用的参数与完整输出、入口记录与记录文件的内容、配置文件内容，以及执行前后的文件清单与哈希。
- **结果写入**：每条用例一条结果记录，字段含 `id/status/timestamp/duration_ms/environment/target_environment/evidence`；**失败不得写 pass**。这组用例都不带 `[manual]` 标记。
