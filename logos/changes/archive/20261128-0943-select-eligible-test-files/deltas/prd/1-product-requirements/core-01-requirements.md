## ADDED — S13 按清单选测试文件验收补充（select-eligible-test-files）

> 来源：Team 需求池 openlogos #9「分层验收降低接入门槛」的第 1 件事。规则权威见功能规格 §2.112。本补充新增一个只读命令与一套测试入口模板，不改变 `openlogos verify` 的任何行为、原因代码与 JSON 字段。#9 的第 2 件事（`openlogos layered status|enable`）不在本补充内。

### 场景定义

- **触发条件**：分层验收或切片 checkpoint 把本次要执行的用例清单经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 交给项目的测试命令。清单里是用例编号，测试框架只认测试文件；「编号 → 文件」这一步此前由各项目自己写，新项目生成的测试入口也不带这一步。不做这一步，测试命令照旧执行全量。
- **用户价值**：
  - 项目用一条命令加一份模板就能让测试入口按清单收窄，不必自己写选文件逻辑。
  - 新项目生成出来的测试入口自带收窄。
  - 收窄拿不准时一律不收窄：只会多跑，不会少跑。
- **优先级**：P2
- **主路径**：测试入口调用 `openlogos select-tests --include <glob> --format json`，把返回的文件逐项交给测试框架，并在运行前按清单筛掉这些文件里清单外的用例。

### 定义

| 概念 | 定义 |
|---|---|
| 清单 | 环境变量 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 的值，JSON 字符串数组 |
| 没有清单 | 变量未设置、为空串、不是合法 JSON、不是数组、含非字符串或空字符串元素 |
| 空清单 | 变量是合法的空数组，表示本轮要执行零条 |
| 候选文件 | `sourceRoots.test` 所列目录下，匹配 `--include`、不匹配 `--exclude` 的普通文件 |
| 收窄 | 命令给出了本轮应启动的文件集合（可以为空）。不收窄时测试入口执行原测试命令 |
| 原测试命令 | 项目接入之前使用的测试命令，执行全部用例 |
| 文件内筛选 | 运行之前，在选中的文件里只保留清单内的用例，其余不启动 |

- 本补充不新增配置项。verify 与测试命令之间的通道不变，仍只有 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`；模板中的测试入口与它启动的测试进程之间另用两个环境变量传递「结果文件已清空」与「选中的文件」，verify 不读取它们。
- 命令不提供显式传入清单的参数。

### 验收条件

#### AC-SELECT-TESTS-01：有清单时输出恰好覆盖清单的测试文件
- **GIVEN** 项目配置了 `sourceRoots.test`；若干测试文件各含不同的用例编号；清单是其中一部分编号
- **WHEN** 在设置了清单的环境中执行 `openlogos select-tests --include <glob> --format json`
- **THEN** `narrowed` 为 `true`；`files` 恰为含清单内编号的候选文件，升序、相对于当前目录；不含清单内任何编号的文件不在其中；退出码 0

#### AC-SELECT-TESTS-02：编号按完整字面量匹配
- **GIVEN** 清单为 `["UT-S13-1"]`；一个文件只含 `UT-S13-12`，另一个文件含 `UT-S13-1`
- **THEN** 只选中后者

#### AC-SELECT-TESTS-03：识别 Python 命名约定的下划线写法
- **GIVEN** 两个按 `spec/test-results.md` 现行 Python 模板命名的测试文件，函数名分别为 `test_UT_S01_01_…` 与 `test_UT_S01_02_…`；文件中没有连字符写法的编号，也没有为查找而另写的编号注释；清单为 `["UT-S01-01"]`
- **THEN** 只选中前者；`narrowed` 为 `true`

#### AC-SELECT-TESTS-04：只在候选测试文件中查找
- **GIVEN** 同一个编号同时出现在一个测试文件、一个快照文件与一个 JSON 夹具中，三者都在 `sourceRoots.test` 之下；`--include` 只匹配测试文件
- **THEN** `files` 中只有该测试文件
- 用 `--exclude` 排除的文件即使匹配 `--include` 且含清单内编号，也不在 `files` 中

#### AC-SELECT-TESTS-05：拿不准时不收窄
- **GIVEN** 分别为：没有清单（定义中的各种形态）；没有给 `--include`；没有配置 `sourceRoots.test` 或所列目录都不存在；候选范围内有文件读不出；清单中有一个编号在全部候选文件里都找不到
- **THEN** `narrowed` 为 `false`，`files` 为空，`reason` 依次为 `no_eligible_list`、`include_missing`、`test_roots_unavailable`、`file_unreadable`、`ids_not_found`；最后一种情形 `missing_ids` 列出找不到的编号；退出码都是 0

#### AC-SELECT-TESTS-06：空清单表示执行零条
- **GIVEN** 清单是合法的空数组
- **THEN** 命令的 `narrowed` 为 `true`、`files` 为空、`reason` 为 `null`
- 按模板写的测试入口不启动测试框架，把结果文件清空为零行，以 0 退出
- 选文件命令不可用（命令不存在、是不认识该命令的旧版 CLI、执行失败）时，入口对空清单的处理相同：不启动测试框架，结果文件为零行
- 切片的首片只拥有 SMOKE 用例、项目另有基线 UT、验收范围为 `owned` 时，checkpoint 验收不启动任何用例，结果文件为空，不出现 `result_outside_eligible_scope`

#### AC-SELECT-TESTS-07：可以在子目录中执行
- **GIVEN** 当前目录是项目根的一个子目录
- **THEN** 命令向上找到项目根；`files` 中的路径相对于当前目录

#### AC-SELECT-TESTS-08：清单只从环境变量读取
- **THEN** 命令没有显式传入清单的参数；合法、非法、缺省与空数组各种清单都经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 给出

#### AC-SELECT-TESTS-09：含空格的路径不被拆开
- **GIVEN** 两个被选中的测试文件，其中一个的路径含空格
- **WHEN** 按模板写的测试入口启动测试进程
- **THEN** 测试进程实际收到的选中文件恰为两个，与两条原路径逐一相等（vitest 为环境变量中的 JSON 数组，pytest 为参数）

#### AC-SELECT-TESTS-10：选中文件里清单外的用例不启动
- **GIVEN** 同一个测试文件里有清单内与清单外的用例各一条；按模板写的测试入口
- **WHEN** 在设置了清单的环境中执行入口
- **THEN** 清单内的用例被执行并上报；清单外的用例没有启动（以用例启动时写下的哨兵文件为证），也没有结果
- 判断只看叶用例自己的名称。同一个分组之下、分组名带清单内的编号（如 `UT-S01-01: 组合`）、清单只含该编号时：只有自己的名称以 `UT-S01-01` 开头的用例被启动；组内以 `UT-S01-02` 命名的、以多段编号 `ST-S27-EX-1` 命名的、名称里没有编号的用例都没有启动

#### AC-SELECT-TESTS-11：已执行用例上报的错误编号照旧被 verify 阻断
- **GIVEN** 一条清单内的用例通过，并在执行中额外上报一个测试规格里不存在的编号
- **WHEN** 经按模板写的测试入口执行 `openlogos verify`
- **THEN** 门禁 FAIL，账本诊断含 `unknown_test_result_id`
- reporter 模板不按清单丢弃结果

#### AC-SELECT-TESTS-12：pytest 入口真实可用
- **GIVEN** 本机可执行 pytest；两个按现行规范命名的 Python 测试文件各有一条用例；清单只含其中一个编号；使用 `spec/test-results.md` 的 Python reporter 模板与本补充的 pytest 入口模板
- **WHEN** 执行 pytest 入口
- **THEN** 只有被请求的用例启动；结果文件里只有该用例的连字符编号
- 被选中的文件名本身带编号、同文件另有一条以别的编号命名的用例时（`tests/test_UT_S01_01.py` 中的 `test_UT_S01_01_target` 与 `test_UT_S01_02_other`，清单只含 `UT-S01-01`）：后一条没有启动；结果文件里 `UT-S01-01` 只有一条记录，没有任何用例被记成别的用例的编号
- 这一条以真实的 pytest 执行为证，不以其他程序模拟 pytest 的收集或上报；pytest 不可用时验收不通过，不写跳过

#### AC-SELECT-TESTS-13：进入本机全局安装态
- **THEN** 以上行为进入本机全局安装态 0.16.31，并由安装态 smoke 证明：分层收窄的 `openlogos verify` 经按模板写的测试入口只执行被选中文件里清单内的用例
- 目标版本就是 0.16.31：装入的是其他版本号时不算达成

#### AC-SELECT-TESTS-14：只加载选中的文件
- **GIVEN** vitest 项目中有 `tests/a.test.ts` 与 `other/tests/a.test.ts`，后者的路径以前者结尾，且在模块顶层（任何用例之外）写哨兵文件；清单只对应前者中的用例；项目的 vitest 配置已按模板接入配置函数与 runner
- **WHEN** 执行按模板写的测试入口
- **THEN** `other/tests/a.test.ts` 的模块顶层哨兵不存在：它没有被加载
- 项目另配置了 `includeSource` 且它匹配 `other/tests/a.test.ts`（该文件含源码内测试）时结果相同：目标文件中的用例被执行，`other/tests/a.test.ts` 没有被加载
- 项目配置了 `dir: 'tests'`、另有 `tests/tests/a.test.ts` 时：被执行的是 `tests/a.test.ts` 中的用例，`tests/tests/a.test.ts` 没有被加载
- 项目开启了类型测试、另有一个未被选中且会失败的类型测试文件时：收窄的运行不调度它，目标用例执行，入口以 0 退出；不带清单的全量运行照常检出它的失败
- 项目的收集配置带排除模式时，每条收集途径收窄后的文件集合都是它原来会收集到的文件集合的子集：类型测试范围为 `['tests/**/*.test-d.ts', '!**/legacy/**']`、只选中一个普通测试文件时，该文件不进入类型测试，类型检查不启动；普通测试范围以 `!` 明确排除了某个文件时，该文件即使被选中也不被加载
- 模板的 vitest 配置函数与 runner 原文可以通过 TypeScript `strict` 类型检查，没有诊断

#### AC-SELECT-TESTS-15：多个测试文件的结果都保留
- **GIVEN** 被选中的两个测试文件各有清单内的用例；测试框架按文件隔离执行；reporter 为规范中的模板
- **WHEN** 执行按模板写的测试入口
- **THEN** 结果文件中两个文件的结果都在；其中一个文件上报的未知编号在另一个文件执行之后仍然在结果文件中
- 入口启动测试框架之前，上一轮留下的结果已被清空

### 非目标

- `openlogos layered status|enable`（#9 的第 2 件事，另立提案）。
- verify 检查测试入口是否真的收窄了。
- 由命令直接启动测试框架。
- 理解各测试框架的注册语法。
- 把本仓自己的测试入口换成新命令。
- 改写已有项目的测试入口或 reporter。
- 让 reporter 按清单过滤结果。reporter 模板只为配合入口改两处：经入口启动时不清空结果文件；Python 模板从测试函数本名提取编号。

### 已知限制

- 用例编号在运行时拼出、源码里没有完整字面量时，整体不收窄。
- 某个编号的字面量只出现在不注册它的候选文件中时，该用例不会被执行，verify 按未覆盖判 FAIL，不会误判通过。
- 用例名里不带编号、在测试体内自行上报的用例，收窄时不会被启动；其编号在清单内时 verify 按未覆盖判 FAIL。分组名带编号不能代替用例名带编号。
- vitest 项目没有按模板修改配置时，选中的文件与叶用例筛选都不生效，全部测试文件照常被加载并执行；结论仍由 verify 按既有规则判定。
- vitest 的 workspace / `projects` 多项目配置、已有自定义 runner 的项目不在模板范围内。
- 类型测试由 TypeScript 对整个工程做检查：选中的文件里有类型测试时，未选中文件中的类型错误仍会使运行失败；只会多报，不会漏报。
- 选中文件的模块级代码仍会执行。
- 模板只覆盖 vitest 与 pytest。jest 等其他框架的项目保留原测试命令，或直接调用命令自行编写入口。

### 追溯

- 功能规格：§2.112。
- 场景：`core-S13-verify-results.md`「S13 按清单选测试文件（select-eligible-test-files）」。
- 规范：`spec/test-results.md`「分层验收（layered-verification） > 测试入口的义务」「按清单选文件的测试入口」、`spec/cli-json-output.md`「`openlogos select-tests --format json`」。
- 技能：`skills/code-implementor/SKILL.md` Step 4、Step 5。
- 测试：`core-S13-test-cases.md`（UT-S13-327～344、ST-S13-59～64）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-380～384）。
