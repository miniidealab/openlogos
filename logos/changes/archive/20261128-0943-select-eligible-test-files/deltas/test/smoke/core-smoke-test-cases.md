## ADDED — OpenLogos 0.16.31 按清单选测试文件安装态 smoke（SMOKE-core-380～384）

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
> - 全部内容提交后，经全局 `openlogos change <slug>` 建立活跃提案，声明 `assessment: assessed`、`shared_change: false`，`scenarios` 为 S02（由夹具函数写成含 `id` 与非空 `reason` 的对象）；提案期间修改一个源码文件；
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
