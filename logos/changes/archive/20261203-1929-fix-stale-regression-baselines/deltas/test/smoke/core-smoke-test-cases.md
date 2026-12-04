## MODIFIED — OpenLogos 0.16.30 验收期间 git 调用只读本地安装态 smoke（SMOKE-core-375～379）

> 这组用例验证本提案 verify-git-local-only 的修正，已在本机全局安装态中以 0.16.30 的身份生效（功能规格 §2.111；需求 AC-VERIFY-LOCAL-09）。完整行为已由仓库内 UT-S13-309～UT-S13-322、ST-S13-57、ST-S13-58 覆盖。安装态取证：装上的是本次批准的 0.16.30；全局 CLI 在一次性项目中，本地缺文件内容、缺起点提交、发布查询提交不存在三种情形下都没有连接远端、对象库不变，并各自落入既有结果；回落后门禁按实际结果判定；对象齐全时范围与结果不变。
>
> **夹具 `G`（分层）**：每条用例在各自的 `mktemp -d` 一次性 git 项目内执行，经全局 `openlogos init` 建立项目后写入：
> - 单模块 `core` launched，`verify.layered.enabled: true`；
> - 已合并测试规格：`core-S01-test-cases.md`（UT-S01-01、02）、`core-S02-test-cases.md`（UT-S02-01、02）、`core-S03-test-cases.md`（UT-S03-01、02，含「主链路用例」小节，列出 UT-S03-01）；另有已跟踪的源码文件 `src/core.ts`；
> - `verify.pre_run_command` 指向夹具内的记录型脚本：每次被执行时在项目外追加一行调用记录（收到的清单、实际执行的用例 ID）；收到清单时只执行、只上报清单内的用例；按剧本决定每条用例写 pass 或 fail，缺省全部 pass；
> - 全部内容提交后，经全局 `openlogos change <slug>` 建立活跃提案（guard 带 `baseRef`），声明 `assessment: assessed`、`shared_change: false`，`scenarios` 为 S02（由夹具函数写成含 `id` 与非空 `reason` 的对象），并在提案目录写入一份 S02 的场景文档 delta（`deltas/prd/3-technical-plan/2-scenario-implementation/core-S02-fixture.md`），使 S02 同时是本提案 delta 触及的场景（分层验收按文件名判定，功能规格 §2.109.5；0.16.40 起完整档只纳入有 delta 或共享路径覆盖的场景，只来自声明的场景不再并入，§2.121.3）；提案期间修改 `src/core.ts`。
> - 缺省提案集合为 UT-S02-01、UT-S02-02、UT-S03-01；UT-S01-01、UT-S01-02、UT-S03-02 在集合之外。
>
> **远端与远端接入记录**：项目外的一个本机裸仓库持有项目的全部对象并允许按对象取回；项目把它登记为远端，只配置 URL 与取回过滤器，并显式配置 `protocol.file.allow=always`。远端一侧每收到一次请求就在项目外的记录文件追加一行。每条用例都先执行对照步骤（不加保护、直接读取同一个缺失对象，记录中出现条目且对象被取回），证明记录有区分力；随后恢复缺失状态、清空记录，再执行全局 CLI。对照步骤失败判该用例 fail。
>
> **对象库快照**：松散对象与 pack 目录的文件清单；「对象库不变」指全局 CLI 执行前后快照相同。
>
> **git 调用记录**：执行全局 CLI 时把一个记录型的 `git` 包装放在 `PATH` 最前，每次被调用时在项目外追加一行（参数），再转交真实的 git。用于确认某个 git 调用有没有发生。
>
> **版本**：本次批准的目标版本是 `0.16.30`（需求 AC-VERIFY-LOCAL-09）。runner 中把它写成唯一的常量 `APPROVED_VERSION = '0.16.30'`，SMOKE-core-375 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.30` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-375 | 安装态版本与制品身份 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算 | ① `--version` 等于 `0.16.30`，并等于本次成功部署回执中的 `candidate_version` 与源码候选版本；入口无 workspace link，回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不抛错 | 保留读取结果；回流部署，不继续后续用例的通过判定 |
| SMOKE-core-376 | 本地缺文件内容时不连接远端，扩大到全量后按实际结果判定 | 夹具 `G`；删除 `src/core.ts` 在提案起点中的内容对象。两臂：① 全部 pass；② 提案集合之外的 UT-S03-02 实际会失败，其余全部 pass。两臂都没有其他门禁原因 | 每臂执行全局 `openlogos verify --format json`；读取远端接入记录、对象库快照与调用记录 | 两臂：远端接入记录为空；对象库不变；`layers.expansion.level="full"`，原因含 `base_ref_unavailable`，其 `detail` 含 `diff_failed` 与「本地缺少对象，验收不从远端取回」；入口执行了全部 6 条用例。① 退出码 0，`gate.result="PASS"`；② 退出码 1，`gate.result="FAIL"`、`gate.reason="failed_cases"` | 保留信封、远端接入记录、对象库快照与调用记录；回流实现 |
| SMOKE-core-377 | 本地缺起点提交对象时不连接远端，判为起点不可达 | 夹具 `G`；把 guard 的 `baseRef` 改为只存在于远端、本地没有的一个提交号 | 全局 `openlogos verify --format json`；读取远端接入记录、对象库快照、git 调用记录与调用记录 | 远端接入记录为空；对象库不变；`layers.expansion.level="full"`，原因含 `base_ref_unavailable`，其 `detail` 含 `base_ref_unreachable`、不含 `diff_failed`；git 调用记录中有检查该起点提交的调用，没有以该起点为参数的差异计算（`diff`）调用；入口执行了全部 6 条用例；退出码 0，`gate.result="PASS"` | 同上 |
| SMOKE-core-378 | 发布查询指定的提交本地不存在时不连接远端并照旧拒绝 | 夹具 `G` 去掉活跃提案，全部内容已提交、工作区干净；取一个只存在于远端的提交号 | 全局 `openlogos verify --release --check --commit <该提交号> --format json`；读取远端接入记录、对象库快照与调用记录 | 远端接入记录为空；对象库不变；退出码 2，stderr 错误信封 `error.code="RELEASE_CHECK_COMMIT_INVALID"`；测试入口没有被调用 | 同上 |
| SMOKE-core-379 | 对象齐全时验收范围与结果不变 | 夹具 `G`，登记了远端但不删除任何对象；全部 pass | 全局 `openlogos verify --format json`；读取远端接入记录与调用记录 | 退出码 0，`gate.result="PASS"`；`layers.expansion.level="none"`；入口实际执行的用例恰为 UT-S02-01、UT-S02-02、UT-S03-01；远端接入记录为空 | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；远端是本机裸仓库，不配置网络远端、不联网。
- **不得**触碰以下对象：本仓活跃提案；本仓 `logos/resources/`（结果账本除外）；本仓运行态目录与账本；本仓的 git 分支、工作区、对象库与配置；本仓登记表；用户其他仓库（包括 runlogos）；本机全局 prefix；用户级 git 配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；目标不是 test 的 skip 行与窗口之外的 skip 行，都不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-VERIFY-LOCAL-01、02、03、05、06、09；功能规格：§2.111。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.30 本机测试环境发布（verify-git-local-only）」。
- 仓库内对应用例：
  - SMOKE-core-376：UT-S13-310、UT-S13-315、ST-S13-58；
  - SMOKE-core-377：UT-S13-311；
  - SMOKE-core-378：UT-S13-312；
  - SMOKE-core-379：UT-S13-318。
- 未在安装态重复的三项，及其理由：
  - 调用超过时限（AC-VERIFY-LOCAL-04）：安装态要等满 60 秒才能触发，且需要替换 git 才能制造等待；由仓库内 UT-S13-314（超时后的分支）与 UT-S13-321（短时限下真实子进程被终止）覆盖；
  - 不识别禁用取回开关的 Git（AC-VERIFY-LOCAL-07）：本机全局只有一个 Git 版本，无法在安装态切换；由 UT-S13-313 以不设置该开关的方式覆盖，且没有在真实旧版 Git 上执行；
  - smoke 历史记录不变与不弹提示（AC-VERIFY-LOCAL-08）：由 UT-S13-317、UT-S13-319 覆盖。

### 四、自动化与证据要求

- 新增 runner `scripts/smoke-verify-git-local-only.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行。runner 显式分派 SMOKE-core-375～SMOKE-core-379，不得依靠通配发现后无条件 PASS。
- **目标环境优先判断**：沿用通用安装态 runner 的入口判断。宿主已指定 `OPENLOGOS_SMOKE_ENV` 且不是 `test` 时，runner 首先为全部 owned ID 写带原因的显式 skip（原因 `env-not-test`，缺失项 `OPENLOGOS_SMOKE_ENV=test`），skip 行不声明 `target_environment`，随即以成功状态退出，不再判断提案窗口与部署回执。
- **适用窗口**：活跃变更为 `verify-git-local-only`，或设置了 `OPENLOGOS_VGL_SMOKE=1`。窗口之外，为全部 owned ID 写 skip，不声明 `target_environment`。环境变量一律使用 `OPENLOGOS_VGL_` 前缀。
- **部署前置**：先读部署账本中本提案在 test 的最后一条成功 deploy。没有记录时写显式 `skip`，并携带缺失项。有记录时，要求源码候选版本可读，且回执满足以下全部条件，任一不符判 fail：同一 deploy_id；`result=done`；`candidate_version` 等于源码候选版本，且等于 `APPROVED_VERSION`（`0.16.30`）；`entry_realpath` 为非空绝对路径。有 skip 时不得写 `SMOKE_PASS`。
- **子进程与超时**：全局 CLI 子进程在独立进程组中运行，每次限时 120 秒；到时对整个进程组强制终止，判 fail。
- **判定方式**：按预期退出码与输出通道判定。要求解析信封的步骤一律以 `--format json` 调用，并对 `stdout.trim()` 整体 `JSON.parse`（错误信封在 stderr 时同样整体解析）。以下情况都判该用例 fail，不得重试后写 pass：超时、被信号终止、启动错误、非预期退出码、信封无法整体解析、对照步骤未能证明远端接入记录有区分力。「远端有没有收到请求」读远端接入记录，「对象库有没有新增」比较快照，「某个 git 调用有没有发生」读 git 调用记录，「实际执行了哪些用例」读调用记录，都不从 CLI 输出推断。
- **失败证据**：行为用例失败时，在清理夹具之前把每条全局 CLI 命令的完整 stdout 与 stderr（含失败的 `init`）、远端接入记录原文、git 调用记录原文、执行前后的对象库快照与逐次调用记录写入该用例的失败证据；文件不存在时明确记录缺失。
- **结果写入**：写入 smoke reporter，每条用例只有一条结果记录，字段含 `id/status/timestamp/duration_ms/environment/target_environment/evidence`；**失败不得写 pass**。
- 这组用例都不需要人参与，不带 `[manual]` 标记。
- 完成后运行 smoke 覆盖预检，确认 SMOKE-core-375～SMOKE-core-379 均被 runner 覆盖。

## MODIFIED — OpenLogos 0.16.31 按清单选测试文件安装态 smoke（SMOKE-core-380～384）

> 这组用例验证本提案 select-eligible-test-files 新增的命令与测试入口模板，已在本机全局安装态中以 0.16.31 的身份生效（功能规格 §2.112；需求 AC-SELECT-TESTS-13）。完整行为已由仓库内 UT-S13-327～UT-S13-344、ST-S13-59～ST-S13-64 覆盖。安装态取证：装上的是本次批准的 0.16.31；全局 CLI 在一次性项目中按清单给出恰好的测试文件，拿不准时不收窄，空清单时给出零个文件；用全局 CLI 部署到项目里的模板原文写成的测试入口，在分层收窄的 `openlogos verify` 下只执行被选中文件里清单内的用例。
>
> **夹具 `P`（选文件）**：每条用例在各自的 `mktemp -d` 一次性项目内执行，经全局 `openlogos init` 建立项目后写入：
> - `logos/logos.config.json` 的 `sourceRoots.test` 为 `["tests"]`；
> - `tests/s01.test.ts`：两条用例，名称分别以 `UT-S01-01:`、`UT-S01-02:` 开头；
> - `tests/order flow/s02.test.ts`（目录名含空格）：两条用例 `UT-S02-01:`、`UT-S02-02:`；
> - `tests/s03.test.ts`：一条用例 `UT-S03-01:`；
> - `other/tests/s01.test.ts`（路径以 `tests/s01.test.ts` 结尾，位于 `sourceRoots.test` 之外，但符合 vitest 的发现规则）：模块顶层写一个**加载哨兵**文件，内有一条不带编号的用例；
> - `tests/s01.test.ts` 中两条用例放在同一个分组 `describe('UT-S01-01: 组合')` 之下，组内另有一条名称里没有编号的用例（只写执行哨兵 `S01-NOID`，不上报）；
> - `vitest.config.ts`：按模板接入配置函数与 runner，项目原有收集配置为缺省的 `include`；
> - `tests/__snapshots__/s01.test.ts.snap` 与 `tests/fixtures/baseline.json`：内容中含 `UT-S01-01` 与 `UT-S02-01`；
> - `tests/test_py_a.py`：只有函数 `test_UT_S04_01_alpha`；`tests/test_py_b.py`：只有函数 `test_UT_S04_02_beta`。两个文件没有连字符写法的编号，只用于选文件，不执行；
> - 每条 TypeScript 用例在测试体第一行向项目外的目录写一个以自己编号命名的**执行哨兵**文件，然后经 reporter 上报自己的编号并通过。
>
> **夹具 `L`（分层）**：在 `P` 之上：
> - 单模块 `core` launched，`verify.layered.enabled: true`；
> - 已合并测试规格：`core-S01-test-cases.md`（UT-S01-01、02，含「主链路用例」小节，列出 UT-S01-01）、`core-S02-test-cases.md`（UT-S02-01、02）、`core-S03-test-cases.md`（UT-S03-01）；Python 文件与对应编号不写入测试规格；
> - 全部内容提交后，经全局 `openlogos change <slug>` 建立活跃提案，声明 `assessment: assessed`、`shared_change: false`，`scenarios` 为 S02（由夹具函数写成含 `id` 与非空 `reason` 的对象），并在提案目录写入一份 S02 的场景文档 delta（`deltas/prd/3-technical-plan/2-scenario-implementation/core-S02-fixture.md`），使 S02 同时是本提案 delta 触及的场景（分层验收按文件名判定，功能规格 §2.109.5；0.16.40 起完整档只纳入有 delta 或共享路径覆盖的场景，只来自声明的场景不再并入，§2.121.3）；提案期间修改一个源码文件；
> - 缺省提案集合为 UT-S01-01、UT-S02-01、UT-S02-02；UT-S01-02 与 UT-S03-01 在集合之外。其中 UT-S01-02 与集合内的 UT-S01-01 在同一个文件里。
>
> **模板来源**：测试入口、vitest 配置函数、vitest runner、vitest 配置与 TypeScript reporter 都取自一次性项目中由全局 `openlogos init` 部署的 `logos/spec/test-results.md`——「按清单选文件的测试入口」之下的「Node 入口（vitest）」「vitest 配置函数」「vitest runner」「vitest 配置的接法」，与「AI 生成 reporter 代码模板 > TypeScript (vitest / jest)」五个小节的代码块原文。smoke runner 只替换入口开头的项目配置常量并给 reporter 的函数加上导出，不另写等价实现。取不到这五个代码块时该用例 fail。vitest 使用缺省的按文件隔离。
>
> **测试框架**：入口的原测试命令配置为 `node` 加本仓 `cli/node_modules` 中的 vitest 入口文件，避免在一次性项目里联网安装。它只是被入口启动的框架，不是被测对象。找不到该文件时相关用例 fail，并在失败证据中写明缺失的路径。
>
> **启动记录**：需要核对测试进程实际收到了什么时，原测试命令配置为一个记录型程序：每次被启动就向项目外追加一条记录（收到的参数数组，环境变量 `OPENLOGOS_SELECTED_TEST_FILES` 与 `OPENLOGOS_TEST_RESULTS_RESET` 的原文，此刻结果文件的行数），再以相同参数与环境转交上面的 vitest。「测试框架没有被启动」指启动记录不存在。
>
> **清单**：SMOKE-core-381～383 由 runner 经子进程的 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 给出；SMOKE-core-384 的清单由全局 `openlogos verify` 注入，runner 不设置。
>
> **版本**：本次批准的目标版本是 `0.16.31`（需求 AC-SELECT-TESTS-13）。runner 中把它写成唯一的常量 `APPROVED_VERSION = '0.16.31'`，SMOKE-core-380 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.31` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。这组用例不需要 pytest。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-380 | 安装态版本、制品身份与命令在位 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 执行全局 `openlogos select-tests --help` | ① `--version` 等于 `0.16.31`，并等于本次成功部署回执中的 `candidate_version` 与源码候选版本；入口无 workspace link，回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 退出码 0，帮助中列出 `--include`、`--exclude`、`--format`，没有接收清单的选项 | 保留失败证据，回流修复；不得写 pass |
| SMOKE-core-381 | 有清单时输出恰好覆盖清单的测试文件 | 夹具 `P` | ① 清单 `["UT-S01-01","UT-S02-01"]`，在项目根执行全局 `openlogos select-tests --include '*.test.ts' --format json`；② 同一清单，在 `tests/` 目录中执行同一命令；③ 清单 `["UT-S04-01"]`，在项目根以 `--include 'test_*.py'` 执行 | 三步退出码都是 0，标准输出可整体解析；① `narrowed=true`、`reason=null`，`files` 恰为 `["tests/order flow/s02.test.ts","tests/s01.test.ts"]`，不含快照与夹具文件，`missing_ids=[]`；② `files` 恰为 `["order flow/s02.test.ts","s01.test.ts"]`；③ `files` 恰为 `["tests/test_py_a.py"]`（按下划线写法找到，`test_py_b.py` 不在其中） | 同上 |
| SMOKE-core-382 | 拿不准时不收窄 | 夹具 `P` | 各执行全局 `openlogos select-tests --format json`：① 不设置清单变量，带 `--include '*.test.ts'`；② 清单 `["UT-S01-01","UT-S09-99"]`，带 `--include '*.test.ts'`；③ 清单 `["UT-S01-01"]`，不带 `--include`；④ 清单 `["UT-S01-01"]`，带 `--include '*.test.ts'`，在项目外的一次性目录中执行 | 四步退出码都是 0，`narrowed=false`，`files=[]`；`reason` 依次为 `no_eligible_list`、`ids_not_found`、`include_missing`、`project_not_found`；② 的 `missing_ids` 恰为 `["UT-S09-99"]` | 同上 |
| SMOKE-core-383 | 空清单时入口不启动测试框架，命令不可用时也一样 | 夹具 `P`，加按模板写的入口与 reporter；每一步之前都在结果文件中放一行上一轮留下的记录；原测试命令配置为启动记录程序 | ① 清单 `[]`，执行全局 `openlogos select-tests --include '*.test.ts' --format json`；② 清单 `[]`，执行入口；③ 清单 `[]`，以不含 `openlogos` 的 `PATH` 执行入口（`node` 仍可用） | ① `narrowed=true`、`reason=null`、`eligible_ids=[]`、`files=[]`；②③ 都是：入口退出码 0；启动记录不存在（测试框架没有被启动）；全部执行哨兵都不存在；结果文件存在且为零行 | 同上 |
| SMOKE-core-384 | 分层收窄的 verify 经模板入口只加载选中的文件、只执行其中清单内的用例，多个文件的结果都保留 | 夹具 `L`，`verify.pre_run_command` 指向按模板写的入口；原测试命令配置为启动记录程序（记录后转交 vitest）；入口另把收到的清单变量原文记到项目外；结果文件中预先放一行上一轮留下的记录 | 全局 `openlogos verify --format json`；读取入口记下的清单、启动记录、执行哨兵、加载哨兵与结果文件 | 退出码 0，`gate.result="PASS"`；入口收到的清单恰为 UT-S01-01、UT-S02-01、UT-S02-02；启动记录恰有一条：`OPENLOGOS_SELECTED_TEST_FILES` 解析后恰为两个元素，逐一等于 `tests/order flow/s02.test.ts` 与 `tests/s01.test.ts`（含空格的路径是一个元素，`tests/s03.test.ts` 不在其中），`OPENLOGOS_TEST_RESULTS_RESET` 为 `1`，启动时结果文件为零行；执行哨兵恰为 UT-S01-01、UT-S02-01、UT-S02-02 三个——UT-S01-02 与名称里没有编号的那条用例，同 UT-S01-01 同文件、同在名称带 `UT-S01-01` 的分组之下，它们的哨兵（含 `S01-NOID`）都不存在；UT-S03-01 的哨兵不存在；`other/tests/s01.test.ts` 的加载哨兵不存在；结果文件恰有这三个编号的记录各一条（两个文件的结果都在）；`layers.outside_result_count` 为 0，没有 `layered_runner_not_narrowed` 警告 | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；不联网，不在一次性项目里安装依赖。
- **不得**触碰以下对象：本仓活跃提案；本仓 `logos/resources/`（结果账本除外）；本仓运行态目录与账本；本仓的 git 分支、工作区与配置；本仓登记表；用户其他仓库（包括 runlogos）；本机全局 prefix；用户级配置。本仓 `cli/node_modules` 只读取，不修改。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；目标不是 test 的 skip 行与窗口之外的 skip 行，都不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-SELECT-TESTS-01、03、04、05、06、07、09、10、13、14、15；功能规格：§2.112。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.31 本机测试环境发布（select-eligible-test-files）」。
- 仓库内对应用例：
  - SMOKE-core-381：UT-S13-327、UT-S13-328、UT-S13-330、UT-S13-338；
  - SMOKE-core-382：UT-S13-331、UT-S13-332、UT-S13-334、UT-S13-339；
  - SMOKE-core-383：UT-S13-333、UT-S13-344、ST-S13-62；
  - SMOKE-core-384：ST-S13-59、ST-S13-63、ST-S13-64。
- 未在安装态重复的三项，及其理由：
  - pytest 入口的真实执行（AC-SELECT-TESTS-12）：安装态 smoke 不要求目标环境有 pytest；由仓库内 ST-S13-61 在声明了 `check:pytest-available` 的验收环境中覆盖；
  - 已执行用例上报未知编号时 verify 照旧阻断（AC-SELECT-TESTS-11）：verify 未改，由 ST-S13-60 覆盖；
  - 清单非空而命令输出无法解析、非零退出或内容过长时入口执行原测试命令：需要替换全局命令才能制造，由 UT-S13-343 覆盖。

### 四、自动化与证据要求

- 新增 runner `scripts/smoke-select-eligible-test-files.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行。runner 显式分派 SMOKE-core-380～SMOKE-core-384，不得依靠通配发现后无条件 PASS。
- **目标环境优先判断**：沿用通用安装态 runner 的入口判断。宿主已指定 `OPENLOGOS_SMOKE_ENV` 且不是 `test` 时，runner 首先为全部 owned ID 写带原因的显式 skip（原因 `env-not-test`，缺失项 `OPENLOGOS_SMOKE_ENV=test`），skip 行不声明 `target_environment`，随即以成功状态退出，不再判断提案窗口与部署回执。
- **适用窗口**：活跃变更为 `select-eligible-test-files`，或设置了 `OPENLOGOS_SETF_SMOKE=1`。窗口之外，为全部 owned ID 写 skip，不声明 `target_environment`。环境变量一律使用 `OPENLOGOS_SETF_` 前缀。
- **部署前置**：先读部署账本中本提案在 test 的最后一条成功 deploy。没有记录时写显式 `skip`，并携带缺失项。有记录时，要求源码候选版本可读，且回执满足以下全部条件，任一不符判 fail：同一 deploy_id；`result=done`；`candidate_version` 等于源码候选版本，且等于 `APPROVED_VERSION`（`0.16.31`）；`entry_realpath` 为非空绝对路径。有 skip 时不得写 `SMOKE_PASS`。
- **子进程与超时**：全局 CLI 与入口子进程在独立进程组中运行，每次限时 120 秒；到时对整个进程组强制终止，判 fail。子进程的环境中不继承 runner 自身的 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`：每一步都显式设置或显式删除该变量。
- **判定方式**：按预期退出码与输出通道判定。要求解析信封的步骤一律以 `--format json` 调用，并对 `stdout.trim()` 整体 `JSON.parse`。以下情况都判该用例 fail，不得重试后写 pass：超时、被信号终止、启动错误、非预期退出码、信封无法整体解析、模板代码块取不到、vitest 入口文件找不到、夹具中 `other/tests/s01.test.ts` 在不收窄时未被 vitest 发现（对照步骤：不设置清单执行一次入口，其加载哨兵应存在，否则夹具无区分力）。「用例有没有启动」读执行哨兵，「文件有没有被加载」读加载哨兵，「测试框架有没有被启动、收到了什么」读启动记录，「入口收到了什么清单」读入口记下的原文，都不从 CLI 或测试框架的输出推断。
- **失败证据**：行为用例失败时，在清理夹具之前把每条全局 CLI 命令与入口的完整 stdout 与 stderr（含失败的 `init`）、入口记下的清单原文、启动记录原文、执行哨兵与加载哨兵目录的文件清单、结果文件原文写入该用例的失败证据；文件不存在时明确记录缺失。
- **结果写入**：写入 smoke reporter，每条用例只有一条结果记录，字段含 `id/status/timestamp/duration_ms/environment/target_environment/evidence`；**失败不得写 pass**。
- 这组用例都不需要人参与，不带 `[manual]` 标记。
- 完成后运行 smoke 覆盖预检，确认 SMOKE-core-380～SMOKE-core-384 均被 runner 覆盖。

## MODIFIED — OpenLogos 0.16.33 共享路径覆盖声明安装态 smoke（SMOKE-core-393～399）

> 这组用例验证本提案 shared-path-declared-coverage 对分层验收的修订，已在本机全局安装态中以 0.16.33 的身份生效（功能规格 §2.114；需求 AC-SHARED-COV-18）。完整行为已由仓库内 UT-S13-370～UT-S13-394、ST-S13-75～ST-S13-80 覆盖。安装态取证：装上的是本次批准的 0.16.33；全局 CLI 在一次性项目中，改动没有覆盖声明的共享文件时不扩大到全量并给出警告，有覆盖声明时声明场景的用例进入清单并被执行，声明的场景不存在时不扩大并指明该声明，一条写错的条目不影响另一条声明，改动验收配置的相关字段时不扩大并给出警告，提案声明要求全量时仍执行全部用例，`openlogos layered status` 显示覆盖声明。
>
> **夹具 `G`（分层项目）**：每条用例在各自的 `mktemp -d` 一次性 git 项目内执行，经全局 `openlogos init` 建立项目、再执行一次全局 `openlogos sync` 后写入：
> - 单模块 `core` launched；
> - 已合并测试规格：`core-S01-test-cases.md`（UT-S01-01、UT-S01-02，含「主链路用例」小节，列出 UT-S01-01）、`core-S02-test-cases.md`（UT-S02-01、UT-S02-02）、`core-S03-test-cases.md`（UT-S03-01）、`core-S08-test-cases.md`（UT-S08-01、UT-S08-02）；
> - 仓库根有 `package.json`、`infra/router.toml`、`other/x.txt` 与一个源码文件 `src/a.txt`；
> - `verify.pre_run_command` 指向 runner 写入一次性项目的测试入口：读取 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，只为清单内的用例写通过结果（没有清单时为全部已定义用例写通过结果）；先清空结果文件，并把收到的清单变量原文与实际写出结果的用例记到项目外；
> - `logos/logos.config.json` 的 `verify.layered` 由 runner 直接写为 `{"enabled": true, "shared_paths": <各用例指定>}`，与其余内容一起提交；
> - 之后经全局 `openlogos change <slug>` 建立活跃提案（**不合并、没有切片清单**），「受影响场景」段由夹具函数写为 `assessment: assessed`、`shared_change: false`、`scenarios` 为 S02（含 `id` 与非空 `reason`），并在提案目录写入一份 S02 的场景文档 delta（`deltas/prd/3-technical-plan/2-scenario-implementation/core-S02-fixture.md`），使 S02 同时是本提案 delta 触及的场景（分层验收按文件名判定，功能规格 §2.109.5；0.16.40 起完整档只纳入有 delta 或共享路径覆盖的场景，只来自声明的场景不再并入，§2.121.3）；提案期间修改 `src/a.txt`，再加各用例指定的改动。
> - 缺省提案集合为 UT-S01-01、UT-S02-01、UT-S02-02；UT-S01-02、UT-S03-01、UT-S08-01、UT-S08-02 在集合之外，全量为 7 条。
>
> **测试入口不是被测对象**：它只决定上报哪些用例的结果。被测的是全局 `openlogos verify` 的集合计算、输出与警告，以及全局 `openlogos layered status` 的展示。
>
> **版本**：本次批准的目标版本是 `0.16.33`（需求 AC-SHARED-COV-18）。runner 中把它写成唯一的常量 `APPROVED_VERSION = '0.16.33'`，SMOKE-core-393 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.33` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。runner 直接执行全局 CLI，不经 AI 工具调用，guard 不介入；runner 不执行分层开关命令，开关由直接写配置设定。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-393 | 安装态版本、制品身份与覆盖声明的展示 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id；夹具 `G`，`shared_paths` 为 `["**/package.json", {"path":"infra/**","covered_by":["S08"]}]`（不建立提案） | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 在一次性项目根执行全局 `openlogos layered status --format json` | ① `--version` 等于 `0.16.33`，并等于本次成功部署回执中的 `candidate_version` 与源码候选版本；入口无 workspace link，回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 退出码 0，`cli_version="0.16.33"`；`config.shared_paths` 恰为 `["**/package.json","infra/**"]`、`shared_paths_source="config"`；`config.shared_path_coverage` 恰为 `[{"path":"infra/**","covered_by":["S08"]}]`；`invalid_fields=[]` | 保留失败证据，回流修复；不得写 pass |
| SMOKE-core-394 | 没有覆盖声明的共享文件被改动：不扩大到全量，警告指明文件 | 夹具 `G`，`shared_paths` 不写（缺省清单）；提案期间另改根 `package.json` | ① 全局 `openlogos verify --format json`；② 读入口记录；③ 读 `logos/resources/verify/acceptance-report.md` | ① 验收完成、`gate.result="PASS"`；`layers.expansion.level="none"`，`reasons` 中没有 `shared_path_changed`；`layers.shared_paths.uncovered` 恰为一项，`file="package.json"`、`kind="shared_path"`；`warnings` 含 `layered_shared_change_unverified`，其 `files` 恰为 `["package.json"]`；② 入口收到的清单恰为 UT-S01-01、UT-S02-01、UT-S02-02，没有为集合外用例写结果；③ 报告含「共享路径改动」，列出 `package.json` | 同上 |
| SMOKE-core-395 | 有覆盖声明：声明场景的用例进入清单并被执行 | 夹具 `G`，`shared_paths` 为 `[{"path":"infra/**","covered_by":["S08"]}]`；提案期间另改 `infra/router.toml` | ① 全局 `openlogos verify --format json`；② 读入口记录 | ① `layers.expansion.level="none"`；`layers.affected.scenarios` 含 `id="S08"` 且其 `sources` 含 `shared_path`；`layers.shared_paths.covered` 恰为一项，`file="infra/router.toml"`、`scenarios=["S08"]`；`uncovered=[]`；`warnings` 不含 `layered_shared_change_unverified`；② 入口收到的清单恰为 UT-S01-01、UT-S02-01、UT-S02-02、UT-S08-01、UT-S08-02；UT-S01-02 与 UT-S03-01 没有结果 | 同上 |
| SMOKE-core-396 | 声明接不住与写错的条目：不扩大，指明声明与条目位置，其他条目照常生效 | 夹具 `G`，分两臂：① `shared_paths` 为 `[{"path":"infra/**","covered_by":["S99"]}]`，提案期间另改 `infra/router.toml`；② `shared_paths` 为 `[{"path":"other/**","covered_by":"S01"}, {"path":"infra/router.toml","covered_by":["S08"]}]`，提案期间另改 `infra/router.toml` | 每臂全局 `openlogos verify --format json`，读入口记录 | 两臂 `layers.expansion.level="none"`；① `layers.shared_paths.unusable_declarations` 恰为一项，`path="infra/**"`、`scenario="S99"`、`reason="scenario_not_found"`；`uncovered` 恰为 `infra/router.toml`；`warnings` 含 `layered_coverage_declaration_unusable` 与 `layered_shared_change_unverified`；入口收到的清单恰为缺省提案集合（3 条）；② `warnings` 含 `layered_config_invalid`，其 `fields` 恰为 `["verify.layered.shared_paths[0].covered_by"]`；`covered` 恰为 `infra/router.toml` 与 `["S08"]`；入口收到的清单含 UT-S08-01、UT-S08-02 | 同上 |
| SMOKE-core-397 | 验收配置的相关字段变化：不扩大到全量，警告写明文件与字段 | 夹具 `G`，`shared_paths` 不写；提案期间另把 `logos/logos.config.json` 的 `verify.layered.main_path_max` 写为 40（相对提案起点的 `verify` 字段变化，分层仍开启） | ① 全局 `openlogos verify --format json`；② 读入口记录 | ① `layers.expansion.level="none"`；`layers.shared_paths.uncovered` 恰为一项，`file="logos/logos.config.json"`、`kind="verify_config"`、`detail="logos/logos.config.json（verify）"`；`warnings` 含 `layered_shared_change_unverified`；`layers.main_path.limit=40`（按工作区当前配置执行）；② 入口收到的清单恰为缺省提案集合（3 条） | 同上 |
| SMOKE-core-398 | 提案声明要求全量时仍执行全部用例 | 夹具 `G`，`shared_paths` 为 `[{"path":"infra/**","covered_by":["S08"]}]`；提案期间另改 `infra/router.toml` 与根 `package.json`（后者不在生效清单内）；把「受影响场景」段的 `shared_change` 改为 `true` | ① 全局 `openlogos verify --format json`；② 读入口记录 | ① `layers.expansion.level="full"`，`reasons` 含 `shared_change_declared`、不含 `shared_path_changed`；`warnings` 不含 `layered_shared_change_unverified`；`layers.execution.count=7`；② 入口为全部 7 条已定义用例写了结果 | 同上 |
| SMOKE-core-399 | 脚手架对 `shared_change` 的注释为新口径 | 夹具 `G` 的项目（`locale` 为 `zh`），不预置提案 | 全局 `openlogos change sc-smoke`，读取生成的 `proposal.md` | 「受影响场景」段含一行 `shared_change: false`，其注释含「要求本次提案级验收执行全部用例」，不含「是否涉及共享代码、配置或依赖」 | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；不联网，不在一次性项目里安装依赖。
- **不得**触碰以下对象：本仓活跃提案；本仓 `logos/logos.config.json`；本仓 `logos/resources/`（结果账本除外）；本仓验收历史、运行态目录与账本；本仓的 git 分支、工作区与配置；本仓登记表；用户其他仓库（包括 runlogos）；本机全局 prefix；用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；目标不是 test 的 skip 行与窗口之外的 skip 行，都不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-SHARED-COV-01、02、03、04、07、08、10、11、18；功能规格：§2.114。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.33 本机测试环境发布（shared-path-declared-coverage）」。
- 仓库内对应用例：
  - SMOKE-core-393：UT-S13-389；
  - SMOKE-core-394：UT-S13-372、ST-S13-75；
  - SMOKE-core-395：UT-S13-373、ST-S13-76；
  - SMOKE-core-396：UT-S13-376、UT-S13-377；
  - SMOKE-core-397：UT-S13-378、UT-S13-225；
  - SMOKE-core-398：UT-S13-380；
  - SMOKE-core-399：UT-S13-392。
- 未在安装态重复的各项，及其理由：
  - 同一文件的混合匹配、多文件各自判断、没有自动化用例的声明（AC-SHARED-COV-05、06、07 的另一原因）：判定逻辑与安装方式无关，由 UT-S13-374～376 覆盖；
  - 验收配置文件被 `shared_paths` 列出（AC-SHARED-COV-09）：由 UT-S13-291 覆盖；
  - 按模块的三次对比与其余未归属文件（AC-SHARED-COV-12、13）：需要多模块夹具与多个命令组，由 UT-S13-382～385、ST-S13-78 覆盖；
  - 开关命令两个方向的提示（AC-SHARED-COV-14、15）：runner 不执行开关命令（需要先 sync 并涉及审批语义），由 UT-S13-365、ST-S13-71、ST-S13-79、ST-S13-80 覆盖；
  - 输出不变（AC-SHARED-COV-16）、切片 checkpoint 与发布级验收（AC-SHARED-COV-17）：由 UT-S13-381、UT-S13-386、UT-S13-387 覆盖；
  - change-writer Skill 的填报规则文字：由 UT-S13-392 与部署后的本仓 sync 读回核对（部署方案「部署、sync 与部署后检查」第 2 条）。

### 四、自动化与证据要求

- 新增 runner `scripts/smoke-shared-path-coverage.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行。runner 显式分派 SMOKE-core-393～SMOKE-core-399，不得依靠通配发现后无条件 PASS。
- **目标环境优先判断**：沿用通用安装态 runner 的入口判断。宿主已指定 `OPENLOGOS_SMOKE_ENV` 且不是 `test` 时，runner 首先为全部 owned ID 写带原因的显式 skip（原因 `env-not-test`，缺失项 `OPENLOGOS_SMOKE_ENV=test`），skip 行不声明 `target_environment`，随即以成功状态退出，不再判断提案窗口与部署回执。
- **适用窗口**：活跃变更为 `shared-path-declared-coverage`，或设置了 `OPENLOGOS_SPDC_SMOKE=1`。窗口之外，为全部 owned ID 写 skip，不声明 `target_environment`。环境变量一律使用 `OPENLOGOS_SPDC_` 前缀。
- **部署前置**：先读部署账本中本提案在 test 的最后一条成功 deploy。没有记录时写显式 `skip`，并携带缺失项。有记录时，要求源码候选版本可读，且回执满足以下全部条件，任一不符判 fail：同一 deploy_id；`result=done`；`candidate_version` 等于源码候选版本，且等于 `APPROVED_VERSION`（`0.16.33`）；`entry_realpath` 为非空绝对路径。有 skip 时不得写 `SMOKE_PASS`。
- **子进程与超时**：全局 CLI 与入口子进程在独立进程组中运行，每次限时 120 秒；到时对整个进程组强制终止，判 fail。子进程的环境中不继承 runner 自身的 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`。
- **判定方式**：按预期退出码与输出通道判定，成功输出对 `stdout.trim()` 整体 `JSON.parse`。以下情况都判该用例 fail，不得重试后写 pass：超时、被信号终止、启动错误、非预期退出码、信封无法整体解析、夹具建立失败（`init`、`sync`、`change` 任一失败）。「入口收到了什么清单」「为哪些用例写了结果」读入口记下的原文，不从 CLI 的文本输出推断。
- **失败证据**：行为用例失败时，在清理夹具之前把每条全局 CLI 命令的完整 stdout 与 stderr、配置文件原文、提案「受影响场景」段原文、入口记下的清单原文、结果文件原文写入该用例的失败证据；文件不存在时明确记录缺失。
- **结果写入**：写入 smoke reporter，每条用例只有一条结果记录，字段含 `id/status/timestamp/duration_ms/environment/target_environment/evidence`；**失败不得写 pass**。
- 这组用例都不需要人参与，不带 `[manual]` 标记。
- 完成后运行 smoke 覆盖预检，确认 SMOKE-core-393～SMOKE-core-399 均被 runner 覆盖。
