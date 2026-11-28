## ADDED — S13 按清单选测试文件测试（select-eligible-test-files）

> 覆盖场景 `core-S13-verify-results.md`「S13 按清单选测试文件」（Step 1～21、EX-13.81～EX-13.98），功能规格 §2.112，`spec/test-results.md`「按清单选文件的测试入口」，`spec/cli-json-output.md`「`openlogos select-tests --format json`」；需求 AC-SELECT-TESTS-01～12、14、15。既有用例不改：本仓测试入口的选文件（UT-S13-323～326）继续由原用例覆盖。
>
> **清单一律经环境变量给出**：所有用例都通过子进程的 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 提供清单，包括非法、缺省与空数组。
>
> **夹具 SP**（选文件项目）：一次性目录中的 OpenLogos 项目，`logos/logos.config.json` 的 `sourceRoots.test` 为 `["tests"]`。每条用例按需在 `tests/` 下写入文件，文件内容与编号见各用例。除另有说明外，`--include` 为 `*.test.ts`。
>
> **真实 CLI**：单元测试与场景测试都执行本仓构建后的 `cli/dist/index.js`。需要让入口脚本找到 `openlogos` 时，在 `PATH` 最前放一个名为 `openlogos` 的转发脚本，指向这份构建产物；不使用本机全局安装的 CLI。
>
> **入口与模板原文**：场景测试中的入口脚本、vitest 配置函数、vitest runner、vitest 配置的接法、`conftest.py` 筛选代码、TypeScript 与 Python reporter，都从本仓 `spec/test-results.md` 对应小节的代码块中取出原文。只替换入口开头的项目配置常量（原测试命令、`INCLUDE`、`EXCLUDE`、结果文件路径）与 vitest 配置中交给配置函数的项目原有收集配置（`include`、`exclude`、`includeSource`、`dir`、`typecheck`），并给 reporter 的函数加上导出。不在测试里另写一份等价实现。reporter 取修改后的模板：经入口启动时只追加、不清空；Python 模板从测试函数本名提取编号。
>
> **vitest 的隔离**：场景测试中的 vitest 使用缺省的按文件隔离，不关闭隔离，不改成单线程共享模块。
>
> **执行哨兵**：夹具中的每条用例在测试体的第一行向项目外的目录写一个以自己名字命名的文件。「某条用例没有启动」指对应的哨兵文件不存在，不从测试框架或 CLI 的输出推断。
>
> **加载哨兵**：需要证明某个测试文件没有被加载时，在该文件的模块顶层（任何用例与分组之外）写一个以文件命名的哨兵文件。「没有被加载」指这个文件不存在。
>
> **启动记录**：需要核对测试进程实际收到了什么时，把入口的原测试命令配置为一个记录型程序：每次被启动就向项目外追加一条记录，内容为收到的参数数组，以及环境变量 `OPENLOGOS_SELECTED_TEST_FILES`、`OPENLOGOS_TEST_RESULTS_RESET` 的原文（不存在时记为缺失）与此刻结果文件的行数；需要时再以相同参数与环境转交真实的测试框架。「测试进程没有被启动」指启动记录不存在。
>
> **vitest**：使用本仓 `cli/node_modules` 中已安装的 vitest，作为被入口启动的测试框架。
>
> **pytest**：ST-S13-61 真实执行 pytest，解释器的定位方式与验收环境检查 `pytest-available`（`scripts/check-pytest-available.mjs`）相同：依次尝试 `python3`、`python`。pytest 不可用时该用例失败，不写跳过；验收环境要求由 verify 在执行任何用例之前预检。
>
> 原因代码、文件列表与编号列表为精确比较；`detail` 不作断言。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S13-327 | 按完整字面量匹配，输出恰好覆盖清单的文件 | §2.112.4、§2.112.6、Step 5～8、AC-SELECT-TESTS-01、02 | 夹具 SP：`a.test.ts` 含 `UT-X01-1`；`b.test.ts` 只含 `UT-X01-12`；`c.test.ts` 含 `UT-X01-2`；`d.test.ts` 含 `xUT-X01-1`、`UT-X01-1-b`、`UT-X01-1_c` 而不含独立的 `UT-X01-1` | ① 清单 `["UT-X01-1"]`；② 清单 `["UT-X01-1","UT-X01-2","UT-X01-1"]`。各执行 `select-tests --include '*.test.ts' --format json` | ① `narrowed=true`、`reason=null`、`detail=null`，`files` 恰为 `["tests/a.test.ts"]`，`missing_ids=[]`；② `files` 恰为 `["tests/a.test.ts","tests/c.test.ts"]`（升序），`eligible_ids` 为 `["UT-X01-1","UT-X01-2"]`（去重、升序）；退出码都是 0；标准输出只有一行 JSON，可整体解析 |
| UT-S13-328 | 识别 Python 命名约定的下划线写法及其边界 | §2.112.4、AC-SELECT-TESTS-03 | 夹具 SP：`test_a.py` 只有函数 `test_UT_S01_01_detect_project_name`；`test_b.py` 只有函数 `test_UT_S01_02_other`；`test_c.py` 含 `xUT_S01_01` 与 `UT_S01_012`，不含独立的 `UT_S01_01`。三个文件都没有连字符写法的编号，也没有编号注释 | ① 清单 `["UT-S01-01"]`，`--include 'test_*.py'`；② 清单 `["UT-S01-03"]`，同样的参数 | ① `narrowed=true`，`files` 恰为 `["tests/test_a.py"]`；② `narrowed=false`，`reason="ids_not_found"`，`missing_ids=["UT-S01-03"]` |
| UT-S13-329 | 多个测试目录与 `--include` / `--exclude` | §2.112.1、§2.112.3、Step 6 | `sourceRoots.test` 为 `["tests","e2e"]`；`tests/a.test.ts` 与 `e2e/b.spec.ts` 都含 `UT-X01-1`；`tests/a.manual.test.ts` 也含 `UT-X01-1`；`tests/sub/c.test.ts` 含 `UT-X01-2` | ① 清单 `["UT-X01-1"]`，`--include '*.test.ts' --include '*.spec.ts' --exclude '*.manual.test.ts'`；② 同一清单，只给 `--include '*.test.ts'`；③ 清单 `["UT-X01-2"]`，`--include 'tests/sub/**'` | ① `files` 恰为 `["e2e/b.spec.ts","tests/a.test.ts"]`；② `files` 恰为 `["tests/a.manual.test.ts","tests/a.test.ts"]`；③ `files` 恰为 `["tests/sub/c.test.ts"]` |
| UT-S13-330 | 快照与夹具含同一编号时只输出测试文件 | §2.112.3、AC-SELECT-TESTS-04 | 夹具 SP：`tests/a.test.ts`、`tests/__snapshots__/a.test.ts.snap`、`tests/fixtures/baseline.json` 三个文件都含 `UT-X01-1` | 清单 `["UT-X01-1"]`，`--include '*.test.ts'` | `files` 恰为 `["tests/a.test.ts"]` |
| UT-S13-331 | 没有给 `--include` 时不收窄 | §2.112.3、§2.112.5、EX-13.84、AC-SELECT-TESTS-05 | 夹具 SP：`a.test.ts` 含 `UT-X01-1` | 清单 `["UT-X01-1"]`，`select-tests --format json`（不带 `--include`） | `narrowed=false`，`reason="include_missing"`，`files=[]`，`eligible_ids=["UT-X01-1"]`；退出码 0 |
| UT-S13-332 | 没有清单的各种形态都不收窄 | §2.112.2、EX-13.81、AC-SELECT-TESTS-05、08 | 夹具 SP：`a.test.ts` 含 `UT-X01-1` | 变量分别为：未设置；空串；`not json`；`{"a":1}`；`"UT-X01-1"`；`["UT-X01-1",1]`；`["UT-X01-1",""]`。各执行 `select-tests --include '*.test.ts' --format json` | 七种情形都是 `narrowed=false`、`reason="no_eligible_list"`、`eligible_ids=null`、`files=[]`、`missing_ids=[]`；退出码 0 |
| UT-S13-333 | 空清单是已收窄且文件为空，不受其他情形影响 | §2.112.2、§2.112.5、EX-13.82、AC-SELECT-TESTS-06 | 夹具 SP：`a.test.ts` 含 `UT-X01-1` | 变量为 `[]`。① 在项目根带 `--include '*.test.ts'`；② 在项目根不带 `--include`；③ 在不属于任何项目的一次性目录中带 `--include '*.test.ts'`。都用 `--format json` | 三臂都是 `narrowed=true`、`reason=null`、`detail=null`、`eligible_ids=[]`、`files=[]`、`missing_ids=[]`，退出码 0 |
| UT-S13-334 | 清单中有找不到的编号时整体不收窄 | §2.112.5、EX-13.87、AC-SELECT-TESTS-05 | 夹具 SP：`a.test.ts` 含 `UT-X01-1` | 清单 `["UT-X01-1","UT-X01-9","UT-X01-8"]` | `narrowed=false`，`reason="ids_not_found"`，`missing_ids=["UT-X01-8","UT-X01-9"]`，`files=[]`（不以找得到的部分收窄）；退出码 0 |
| UT-S13-335 | 测试目录不可用时不收窄；部分目录不存在时照常查找 | §2.112.3、EX-13.85、AC-SELECT-TESTS-05 | 三个项目：① 配置中没有 `sourceRoots.test`；② `sourceRoots.test` 为 `["missing"]`；③ 为 `["tests","missing"]`，`tests/a.test.ts` 含 `UT-X01-1` | 清单 `["UT-X01-1"]`，`--include '*.test.ts'` | ①② `narrowed=false`、`reason="test_roots_unavailable"`；③ `narrowed=true`，`files=["tests/a.test.ts"]` |
| UT-S13-336 | 候选文件读不出时不收窄 | §2.112.5、EX-13.86、AC-SELECT-TESTS-05 | 夹具 SP：`a.test.ts` 含 `UT-X01-1`；`b.test.ts` 去掉读权限。以 root 身份运行或平台不支持去掉读权限时，本用例写平台跳过（`platform-unavailable`，`detail` 写明需要非 root 的 POSIX 权限） | 清单 `["UT-X01-1"]` | `narrowed=false`，`reason="file_unreadable"`，`files=[]`；退出码 0 |
| UT-S13-337 | 跳过依赖目录，不跟随符号链接 | §2.112.3、§2.112.9 | 夹具 SP：`tests/a.test.ts` 含 `UT-X01-1`；`tests/node_modules/pkg/x.test.ts` 与 `tests/.venv/y.test.ts` 含 `UT-X01-1`；项目外的目录中有 `z.test.ts` 含 `UT-X01-1` 与 `UT-X01-2`，`tests/linked` 是指向该目录的符号链接。平台不支持创建符号链接时，符号链接部分写平台跳过 | ① 清单 `["UT-X01-1"]`；② 清单 `["UT-X01-2"]` | ① `files` 恰为 `["tests/a.test.ts"]`；② `narrowed=false`，`reason="ids_not_found"`（只经链接可达的文件不在候选范围内） |
| UT-S13-338 | 在子目录中执行：向上找到项目根，路径相对当前目录 | §2.112.1、§2.112.6、EX-13.93、AC-SELECT-TESTS-07 | 项目的 `sourceRoots.test` 为 `["pkg/tests"]`；`pkg/tests/a.test.ts` 含 `UT-X01-1` | 清单 `["UT-X01-1"]`。① 在项目根执行；② 在 `pkg/` 中执行；③ 在 `pkg/tests/` 中执行 | ① `files=["pkg/tests/a.test.ts"]`；② `files=["tests/a.test.ts"]`；③ `files=["a.test.ts"]` |
| UT-S13-339 | 找不到项目根时不收窄 | §2.112.5、EX-13.83 | ① 一个不在任何 OpenLogos 项目之内的一次性目录；② 项目的 `logos/logos.config.json` 内容不是合法 JSON | 清单 `["UT-X01-1"]`，`--include '*.test.ts' --format json` | 两臂都是 `narrowed=false`、`reason="project_not_found"`；退出码 0；标准输出是可整体解析的信封，不是错误信封 |
| UT-S13-340 | 文本输出、原因的判定顺序与退出码 | §2.112.5、§2.112.6 | 夹具 SP：`a.test.ts` 含 `UT-X01-1`，`b c.test.ts`（文件名含空格）含 `UT-X01-2` | ① 清单 `["UT-X01-1","UT-X01-2"]`，不带 `--format`；② 清单 `["UT-X01-9"]`，不带 `--format`；③ 清单 `[]`，不带 `--format`；④ 变量未设置且不带 `--include`，`--format json`；⑤ `--format xml` | ① 标准输出恰为两行，依次是 `tests/a.test.ts`、`tests/b c.test.ts`，退出码 0；② 标准输出为空，标准错误非空，退出码 0；③ 标准输出为空，退出码 0；④ `reason="no_eligible_list"`（同时成立时取靠前的原因）；⑤ 退出码 2，标准输出为空 |
| UT-S13-341 | 没有显式传入清单的参数 | §2.112.1、EX-13.94、AC-SELECT-TESTS-08 | 夹具 SP：`a.test.ts` 含 `UT-X01-1`；变量未设置 | ① `select-tests --include '*.test.ts' --ids '["UT-X01-1"]' --format json`；② 读取 `select-tests --help` | ① 退出码 2，标准输出为空；② 帮助中只列出 `--include`、`--exclude`、`--format`，没有接收清单的选项 |
| UT-S13-342 | 命令只读 | §2.112.1 | 夹具 SP，含若干测试文件；记录执行前整个项目目录的文件清单、每个文件的内容摘要与修改时间 | 依次以非空清单、空清单、非法清单、找不到的编号执行命令（文本与 JSON 各一次） | 执行后项目目录的文件清单、内容摘要与修改时间都与执行前相同；项目外的临时目录中没有命令留下的文件 |
| UT-S13-343 | Node 入口：没有清单、不收窄、命令不可用与内容过长时执行原测试命令 | §2.112.7、EX-13.81、EX-13.88、EX-13.89、Step 2～4、Step 13～14 | 取模板原文的 Node 入口，原测试命令配置为启动记录程序（不转交测试框架，直接以 0 退出）；夹具 SP：`a.test.ts` 含 `UT-X01-1`；结果文件中预先放一行上一轮留下的记录；除 ③ 外 `openlogos` 为真实 CLI | ① 变量未设置；② 变量为 `not json`；这两臂把 `openlogos` 换成一旦被调用就写标记文件的程序；③ 清单 `["UT-X01-1"]`，`PATH` 中没有 `openlogos`；④ 清单 `["UT-X01-9"]`；⑤ 清单 `["UT-X01-1"]`，`openlogos` 换成输出非 JSON 文字并以 0 退出的程序；⑥ 清单 `["UT-X01-1"]`，`openlogos` 换成以 2 退出的程序；⑦ 清单含足够多的编号且文件都找得到，使要交付的内容超过上限 | 七臂的启动记录都恰有一条：参数恰为原测试命令配置的参数（入口没有追加任何参数），`OPENLOGOS_SELECTED_TEST_FILES` 缺失，`OPENLOGOS_TEST_RESULTS_RESET` 为 `1`，启动时结果文件为零行（上一轮的记录已被入口清空）；①② 标记文件不存在（没有调用命令）；入口退出码都是 0 |
| UT-S13-344 | Node 入口：空清单在调用命令之前处理，命令不可用时照样执行零条 | §2.112.2、§2.112.7、EX-13.82、Step 5～6、AC-SELECT-TESTS-06 | 取模板原文的 Node 入口，原测试命令配置为启动记录程序；结果文件中预先放一行上一轮留下的记录 | 变量为 `[]`。① `openlogos` 换成一旦被调用就写标记文件的程序；② `PATH` 中没有 `openlogos`；③ `openlogos` 换成以 2 退出的程序（模拟不认识该命令的旧版 CLI）；④ `openlogos` 换成输出 `narrowed=false` 的程序。另取模板原文的 Python 入口，以同样的四臂执行（只需要 Python 解释器，不需要 pytest） | 两份入口的四臂都是：入口退出码 0；启动记录不存在（测试进程没有被启动）；结果文件存在且为零行；① 标记文件不存在（没有调用命令） |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S13-59 | 选中文件里清单外的用例不启动：只看叶用例自己的名称（vitest） | §2.112.7、EX-13.95、Step 15～18、AC-SELECT-TESTS-10 | 真实 CLI、真实 vitest；夹具 SP 加 TypeScript reporter 模板原文，vitest 配置按模板接入配置函数与 runner；`a.test.ts`：分组 `describe('UT-X01-1: 组合')` 之下有四条用例——`UT-X01-1: 主用例`、`UT-X01-2: 另一条`、`ST-X27-EX-1: 异常路径`（多段编号）、`普通对照`（名称里没有编号），该分组登记了 `beforeEach`；同一分组内还有子分组 `describe('子组')`，登记了 `beforeAll`，内有 `UT-X01-5: 子组用例`；分组之外另有一条 `UT-X01-4: 独立`；`b.test.ts` 有一条 `UT-X01-3: …`；每条用例写执行哨兵并上报自己的编号（无编号的那条只写哨兵），两个钩子各写自己的哨兵 | ① 清单 `["UT-X01-1"]`，执行入口；② 清单 `["UT-X01-2"]`；③ 清单 `["ST-X27-EX-1"]`；④ 清单 `["UT-X01-5"]`；⑤ 把原样取出的 vitest 配置函数、runner 与 vitest 配置三个文件放进一个 `strict` 的 TypeScript 工程，用本仓安装的 TypeScript 以不输出文件的方式做类型检查 | ① 入口退出码 0；用例的执行哨兵只有 `UT-X01-1`：同一分组下的 `UT-X01-2`、`ST-X27-EX-1`、`普通对照` 都不存在（分组名带 `UT-X01-1` 不使它们被选中），`UT-X01-5`、`UT-X01-4`、`UT-X01-3` 也不存在；子组 `beforeAll` 的哨兵不存在；结果文件恰有一行，`id` 为 `UT-X01-1`、`status` 为 `pass`；② 执行哨兵只有 `UT-X01-2`，结果文件恰有一行 `UT-X01-2`；③ 执行哨兵只有 `ST-X27-EX-1`，结果文件恰有一行 `ST-X27-EX-1`；④ 执行哨兵只有 `UT-X01-5`，子组 `beforeAll` 的哨兵存在，结果文件恰有一行 `UT-X01-5`；⑤ 类型检查退出码 0，没有任何诊断 |
| ST-S13-60 | 已执行的用例额外上报未知编号时 verify 照旧阻断 | §2.112.7、§2.112.8、EX-13.90、AC-SELECT-TESTS-11 | 真实 CLI、真实 vitest；单模块 launched 项目，分层验收开启，测试规格定义 `UT-S01-01`、`UT-S02-01`；`verify.pre_run_command` 指向按模板写的入口；活跃提案使提案集合只含 `UT-S01-01`；`s01.test.ts` 的 `UT-S01-01` 用例通过，并在测试体内额外调用 `reportResult('UT-S99-99', 'pass')` | `openlogos verify --format json` | 入口收到的清单为 `["UT-S01-01"]`；`UT-S02-01` 的哨兵不存在；结果文件中有 `UT-S01-01` 与 `UT-S99-99` 两行（reporter 没有丢弃后者）；`gate.result="FAIL"`，账本一致性的原因含 `unknown_test_result_id` |
| ST-S13-61 | pytest 入口真实执行：编号取自测试函数本名，只启动被请求的用例 | §2.112.4、§2.112.7、EX-13.98、AC-SELECT-TESTS-03、12 | 真实 CLI、真实 pytest（验收环境要求 `check:pytest-available`）；`sourceRoots.test` 为 `["tests"]`；`tests/conftest.py` 为 Python reporter 模板原文加收集阶段筛选代码原文；`tests/test_UT_S01_01.py`（文件名本身带编号）有两个函数 `test_UT_S01_01_target` 与 `test_UT_S01_02_other`；`tests/test_b.py` 只有 `test_UT_S01_03_extra`；各写执行哨兵；文件中都没有连字符写法的编号与编号注释；入口取 Python 入口模板原文；结果文件中预先放一行上一轮留下的记录 | ① 清单 `["UT-S01-01"]`，执行入口；② 清单 `["UT-S01-02"]`，执行入口；③ 变量未设置，执行入口 | ① 入口退出码 0；只有 `UT_S01_01_target` 的哨兵存在，同文件的 `UT_S01_02_other` 与 `test_b.py` 的哨兵都不存在；结果文件恰有一行，`id` 为 `UT-S01-01`（上一轮的记录已清除，没有第二条 `UT-S01-01`）；② 只有 `UT_S01_02_other` 的哨兵存在；结果文件恰有一行，`id` 为 `UT-S01-02`，不是 `UT-S01-01`；③ 三条用例的哨兵都存在；结果文件恰有三行，`id` 为 `UT-S01-01`、`UT-S01-02`、`UT-S01-03` 各一条 |
| ST-S13-62 | 空清单：首片只拥有 SMOKE 用例时，owned 范围的 checkpoint 不启动任何用例 | §2.112.2、§2.112.7、EX-13.82、AC-SELECT-TESTS-06 | 真实 CLI、真实 vitest；项目有一条基线用例 `UT-S01-01`（写执行哨兵）；活跃提案已合并，切片清单的首片只拥有一条 SMOKE 用例，验收范围为 `owned`；`verify.pre_run_command` 指向按模板写的入口；结果文件中预先放一行上一轮留下的 `UT-S01-01` 记录 | 对首片执行切片 checkpoint 的 `openlogos verify --format json`；入口另把收到的清单变量原文记到项目外。分两臂：① `openlogos select-tests` 可用；② 入口的 `PATH` 中 `select-tests` 不可用（转发脚本对该子命令以 2 退出，其余子命令照常） | 两臂都是：入口收到的清单原文为 `[]`；`UT-S01-01` 的哨兵不存在；入口退出码 0；结果文件为零行（上一轮的记录已清除）；verify 的账本一致性原因不含 `result_outside_eligible_scope` |
| ST-S13-63 | 含空格的路径不被拆开，多个文件的结果都保留 | §2.112.7、EX-13.92、EX-13.97、AC-SELECT-TESTS-09、15 | 真实 CLI、真实 vitest（按文件隔离）；夹具 SP 加 TypeScript reporter 模板原文，vitest 配置按模板接入配置函数与 runner：`tests/order flow/checkout (v2).test.ts`（路径含空格与括号）有用例 `UT-X01-1: …`，并在测试体内额外上报一个未知编号 `UT-X99-9`；`tests/plain.test.ts` 有用例 `UT-X01-2: …`；入口取模板原文，原测试命令配置为启动记录程序（记录后转交真实 vitest）；结果文件中预先放一行上一轮留下的记录 | 清单 `["UT-X01-1","UT-X01-2"]`，执行入口 | 启动记录恰有一条：`OPENLOGOS_SELECTED_TEST_FILES` 解析后恰为两个元素，逐一等于 `tests/order flow/checkout (v2).test.ts` 与 `tests/plain.test.ts`；`OPENLOGOS_TEST_RESULTS_RESET` 为 `1`；启动时结果文件为零行。两条用例的哨兵都存在。结果文件恰有三行：`UT-X01-1`、`UT-X99-9`、`UT-X01-2` 各一条——先执行的文件的结果（含未知编号）在后一个文件执行之后仍在。入口退出码 0 |
| ST-S13-64 | 分层收窄的 verify 经模板入口只加载并执行被选中的文件，项目的其他收集配置不使文件集合偏离 | Step 1～21、§2.112.7、§2.112.8、EX-13.96、AC-SELECT-TESTS-01、10、14 | 真实 CLI、真实 vitest；单模块 launched 项目，分层验收开启；测试规格定义 `UT-S01-01`、`UT-S01-02`、`UT-S02-01`、`UT-S03-01`；`verify.pre_run_command` 指向按模板写的入口；vitest 配置按模板接入配置函数与 runner；每条用例写执行哨兵并通过，下列「非目标文件」都在模块顶层写加载哨兵。六种项目配置各建一个项目：**甲（缺省收集）** `sourceRoots.test` 为 `["tests","other"]`，`tests/s01.test.ts`（`UT-S01-01`、`UT-S01-02`）、`tests/s02.test.ts`（`UT-S02-01`）、`other/tests/s01.test.ts`（路径以 `tests/s01.test.ts` 结尾，含 `UT-S03-01`）；**乙（includeSource）** `sourceRoots.test` 为 `["tests"]`，测试文件同甲的前两个，另有不在测试目录中的 `other/tests/s01.test.ts`，内含 `import.meta.vitest` 的源码内测试（`UT-S03-01`），项目的 `includeSource` 匹配它；**丙（dir）** `sourceRoots.test` 为 `["tests"]`，项目的 vitest 配置为 `dir: 'tests'`，测试文件同甲的前两个，另有 `tests/tests/s01.test.ts`（`UT-S03-01`）。**丁（类型测试）** `sourceRoots.test` 为 `["tests"]`，项目的 vitest 配置开启类型测试（`typecheck.enabled: true`，经配置函数给出），测试文件同甲的前两个，另有 `tests/other.test-d.ts`：其中一条类型断言不成立，会使类型测试失败；项目的 `tsconfig.json` 包含测试目录。**戊（类型测试范围带排除项）** 同丁，但类型测试范围为 `['tests/**/*.test-d.ts', '!**/legacy/**']`，且不放会失败的类型测试文件，改放一个通过的 `tests/ok.test-d.ts`；**己（普通测试范围带排除项）** `sourceRoots.test` 为 `["tests"]`，普通测试范围为 `['tests/**/*.test.ts', '!tests/s02.test.ts']`，测试文件同甲的前两个，`tests/s02.test.ts` 写加载哨兵。每个项目的活跃提案都使提案集合恰为 `UT-S01-01` 与 `UT-S02-01` | 每个项目的 vitest 配置另把配置函数的返回值（三条途径各自的范围）写到项目外的文件，供核对 每个项目依次：① 对照——不设置清单直接执行入口；② `openlogos verify --format json`；③ 甲另把提案集合改为只含 `UT-S01-01` 后再执行；④ 甲另声明涉及共享改动（扩大到全量）后再执行 | ① 甲、乙、丙的非目标文件加载哨兵都存在、`UT-S03-01` 的执行哨兵存在（证明该文件在不收窄时确实会被 vitest 收集，夹具有区分力）；丁的入口以非零退出，输出中该类型测试文件被标为失败（证明全量时它会被调度并检出失败）；戊的 `tests/ok.test-d.ts` 被作为类型测试调度；己的 `tests/s02.test.ts` 加载哨兵不存在（项目本来就排除它）；② 甲、乙、丙、丁、戊都是 `gate.result="PASS"`，执行哨兵恰为 `UT-S01-01` 与 `UT-S02-01` 两个（目标文件确实被执行，丙没有因为 `dir` 而漏选），非目标文件的加载哨兵不存在——甲、乙的 `other/tests/s01.test.ts`，丙的 `tests/tests/s01.test.ts`；丁的入口以 0 退出，vitest 的 JSON 报告（`--reporter=json` 写到项目外）中没有 `tests/other.test-d.ts` 这个文件；`layers.outside_result_count` 为 0，没有 `layered_runner_not_narrowed` 警告；戊的入口以 0 退出，配置函数写出的类型测试范围为空数组（被选中的两个普通测试文件没有被写进去），vitest 的 JSON 报告中没有类型测试任务，输出中没有运行类型检查；己的配置函数写出的普通测试范围恰为 `tests/s01.test.ts`（项目排除的 `tests/s02.test.ts` 没有被写回），`tests/s02.test.ts` 的加载哨兵不存在，执行哨兵恰为 `UT-S01-01`，verify 因 `UT-S02-01` 没有结果按未覆盖判 FAIL（不判通过）；六个项目在 ② 中配置函数写出的每条途径的文件集合，都是用同一份原配置在不收窄时实际收集到的该途径文件集合的子集；③ 执行哨兵恰为 `UT-S01-01`，`other/tests/s01.test.ts` 与 `tests/s02.test.ts` 的加载哨兵都不存在；④ 四条用例的执行哨兵都存在，`gate.result="PASS"` |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 1～4（入口解析清单；没有清单时执行原测试命令） | UT-S13-343、ST-S13-61 |
| Step 5～6（空清单：不调用命令，清空结果文件） | UT-S13-344、ST-S13-62 |
| Step 7～12（命令：清单、项目根、候选文件、匹配、输出） | UT-S13-327～342 |
| Step 13～14（不收窄、命令不可用或内容过长时执行原测试命令） | UT-S13-343 |
| Step 15～18（清空结果、按完整路径交付、文件内筛选、只追加上报） | ST-S13-59、ST-S13-61、ST-S13-63、ST-S13-64 |
| Step 19～21（退出码与门禁） | ST-S13-60、ST-S13-64 |
| EX-13.81 | UT-S13-332、UT-S13-343 |
| EX-13.82 | UT-S13-333、UT-S13-344、ST-S13-62 |
| EX-13.83 | UT-S13-339 |
| EX-13.84 | UT-S13-331 |
| EX-13.85 | UT-S13-335 |
| EX-13.86 | UT-S13-336 |
| EX-13.87 | UT-S13-328、UT-S13-334、UT-S13-337 |
| EX-13.88 | UT-S13-343 |
| EX-13.89 | UT-S13-343 |
| EX-13.90 | ST-S13-60 |
| EX-13.91 | 既有的未覆盖判定（§2.109.6）用例覆盖；本提案不改 verify，不新增用例 |
| EX-13.92 | UT-S13-340、ST-S13-63 |
| EX-13.93 | UT-S13-338 |
| EX-13.94 | UT-S13-340、UT-S13-341 |
| EX-13.95 | ST-S13-59 |
| EX-13.96 | ST-S13-64 |
| EX-13.97 | ST-S13-63 |
| EX-13.98 | ST-S13-61 |
| AC-SELECT-TESTS-01～12、14、15 | 01：UT-S13-327、ST-S13-64；02：UT-S13-327；03：UT-S13-328、ST-S13-61；04：UT-S13-329、UT-S13-330；05：UT-S13-331、332、334、335、336；06：UT-S13-333、UT-S13-344、ST-S13-62；07：UT-S13-338；08：UT-S13-332、UT-S13-341；09：ST-S13-63；10：ST-S13-59、ST-S13-64；11：ST-S13-60；12：ST-S13-61；14：ST-S13-64；15：ST-S13-63 |

AC-SELECT-TESTS-13（进入本机全局安装态）由安装态 smoke 覆盖：`core-smoke-test-cases.md`（SMOKE-core-380～384）。

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记。
- **平台**：UT-S13-336 与 UT-S13-337 的符号链接部分在条件不成立时写平台跳过（`reason_code: "platform-unavailable"` 加非空 `detail`）；其余用例不限平台。
- **验收环境**：ST-S13-61 需要可执行的 pytest，对应提案「验收标准」中的 `check:pytest-available`。该检查由 `[code]` 任务写入本仓 `logos/logos.config.json` 的 `verify.requirements.checks`，verify 在执行任何用例之前预检，缺项时判 `verify_env_not_ready`。ST-S13-61 自身不因 pytest 不可用而写跳过。
- **不模拟被测对象**：ST-S13-59～64 中的测试框架是真实的 vitest 或 pytest，入口、筛选代码与 reporter 取自规范中的模板原文。不以另写的程序代替 pytest 的收集、vitest 的文件收集与用例名过滤或 reporter 的写出；vitest 保持缺省的按文件隔离。
- **判定依据**：「用例有没有启动」读执行哨兵；「文件有没有被加载」读加载哨兵；「测试进程有没有被启动、收到了什么」读启动记录；「入口收到了什么清单」读入口记下的变量原文；都不从输出文字推断。
- 一次性目录与项目外的记录文件在用例结束时删除；用例不读写本仓的结果文件与活跃提案。
- 每条用例经 OpenLogos reporter 写入 `logos/resources/verify/test-results.jsonl`。
