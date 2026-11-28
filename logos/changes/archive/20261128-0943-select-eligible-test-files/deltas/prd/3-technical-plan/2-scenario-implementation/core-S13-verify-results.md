## ADDED — S13 按清单选测试文件（select-eligible-test-files）

> 来源变更：select-eligible-test-files（Team 需求池 openlogos #9 的第 1 件事）。规则权威见功能规格 §2.112。本节描述测试入口在 verify 预跑命令内部按清单收窄的过程；「S13 分层验收：提案级三层集合」与切片 checkpoint 中 verify 自身的步骤不变。

### 场景目标

verify 把本次执行集合交给项目的测试命令之后，测试入口用一条只读命令把用例编号换成测试文件，只启动这些文件里清单内的用例。拿不准时执行原测试命令。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| Verify | `openlogos verify` | 注入清单、执行预跑命令、读取结果并判定门禁；本场景不改它 |
| Entry | 测试入口 | 项目的预跑命令指向的脚本，按 `spec/test-results.md`「按清单选文件的测试入口」模板编写 |
| Select | `openlogos select-tests` | 只读命令：读清单、找文件、输出结果 |
| FS | 项目文件 | `logos/logos.config.json` 与 `sourceRoots.test` 下的文件 |
| Framework | 测试框架 | vitest / pytest |
| Reporter | reporter | 把已执行用例的结果写入结果文件；本场景不改它 |

### 前置条件

- 项目已初始化，配置了 `sourceRoots.test`。
- 项目的 verify 测试命令指向测试入口；入口的「项目配置」写明原测试命令、`--include`、`--exclude` 与结果文件路径。

### 成功后置条件

- 已收窄时：只有选中的文件被测试框架加载，其中只有清单内的用例被启动；结果文件含这些用例上报的全部内容，多个文件的结果都在。
- 不收窄时：原测试命令被执行，执行的用例与接入之前相同。
- 空清单时：没有任何用例被启动，结果文件为零行。
- 命令没有写任何文件；结果文件只由入口清空、由 reporter 追加。

### 时序图

```mermaid
sequenceDiagram
    participant Verify as openlogos verify
    participant Entry as 测试入口
    participant Select as openlogos select-tests
    participant FS as 项目文件
    participant Framework as 测试框架
    participant Reporter as reporter

    Verify->>Entry: Step 1: 执行预跑命令（环境中带用例清单，或不带）
    Entry->>Entry: Step 2: 解析清单（没有清单 / 空清单 / 非空清单）
    alt 没有清单
        Entry->>FS: Step 3: 清空结果文件
        Entry->>Framework: Step 4: 执行原测试命令
    else 空清单
        Entry->>FS: Step 5: 清空结果文件
        Entry-->>Verify: Step 6: 以 0 退出，不调用命令，不启动测试框架
    else 非空清单
        Entry->>Select: Step 7: select-tests --include … --format json（参数数组）
        Select->>Select: Step 8: 解析清单
        Select->>FS: Step 9: 向上查找项目根，读取 sourceRoots.test
        Select->>FS: Step 10: 遍历测试目录，按 include / exclude 得到候选文件
        Select->>FS: Step 11: 读取候选文件，按两种写法查找清单内编号
        Select-->>Entry: Step 12: narrowed、reason、files、missing_ids
        alt 命令失败、输出无法解析、不收窄，或内容过长
            Entry->>FS: Step 13: 清空结果文件
            Entry->>Framework: Step 14: 执行原测试命令
        else 已收窄且 files 非空
            Entry->>FS: Step 15: 清空结果文件
            Entry->>Framework: Step 16: 按完整路径交付 files，并启用文件内筛选
            Framework->>Framework: Step 17: 只加载选中的文件；运行前按叶用例的编号筛掉清单外的用例
        end
    end
    Framework->>Reporter: Step 18: 已执行的用例上报结果（只追加）
    Framework-->>Entry: Step 19: 退出码
    Entry-->>Verify: Step 20: 以测试框架的退出码退出
    Verify->>Verify: Step 21: 读取结果文件，按既有规则判定门禁
```

### 步骤说明

1. **Verify** 执行预跑命令（Step 1）。分层收窄与切片 checkpoint 时环境中带 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`；发布级验收与未收窄的验收不带。
2. **Entry** 自己解析清单（Step 2），判定规则与命令相同（功能规格 §2.112.2）。
3. 没有清单时，**Entry** 清空结果文件并执行原测试命令（Step 3、4），不调用选文件命令（EX-13.81）。
4. 空清单时，**Entry** 清空结果文件并以 0 退出（Step 5、6）：不调用选文件命令，不启动测试框架。这一步不依赖命令是否可用（EX-13.82）。
5. 非空清单时，**Entry** 以参数数组执行 `openlogos select-tests`（Step 7），`--include` 与 `--exclude` 取自入口的项目配置。
6. **Select** 先解析清单（Step 8），再从当前目录逐级向上查找 `logos/logos.config.json` 确定项目根（Step 9）；找不到或无法解析时不收窄（EX-13.83）。命令被单独调用时，没有清单与空清单在 Step 8 直接返回（EX-13.81、EX-13.82）。
7. **Select** 遍历 `sourceRoots.test` 所列目录得到候选文件（Step 10）：跳过依赖与版本库目录，不跟随符号链接，按 `--include` 与 `--exclude` 过滤。没有给 `--include`、没有可用的测试目录时不收窄（EX-13.84、EX-13.85）；有文件读不出时不收窄（EX-13.86）。
8. **Select** 在候选文件内容中查找清单内每个编号的连字符写法与下划线写法（Step 11）。有编号在全部候选文件中都找不到时不收窄，并列出这些编号（EX-13.87）。
9. **Select** 输出结果并以 0 退出（Step 12）。路径相对于执行命令时的当前目录。
10. 命令不存在、非零退出、输出无法整体解析为 JSON、`narrowed` 不为 `true`，或要交付的内容过长时，**Entry** 清空结果文件并执行原测试命令（Step 13、14、EX-13.88、EX-13.89）。
11. 已收窄且 `files` 非空时，**Entry** 清空结果文件（Step 15），按完整路径把文件交给测试框架并启用文件内筛选（Step 16）：vitest 经环境变量 `OPENLOGOS_SELECTED_TEST_FILES` 交给项目配置中的配置函数与 runner，pytest 用位置参数加 `--openlogos-eligible-only`。含空格的路径保持为一项（EX-13.92）。
12. **Framework** 只加载选中的文件（EX-13.96）：vitest 的普通测试、源码内测试、类型测试三条收集途径各自换成「原来会收集到的文件与选中文件的交集」，原来会收集到的文件用 vitest 自己的文件发现方式枚举，路径按收集目录换算。运行之前按叶用例自己的名称筛掉清单外的用例（Step 17、EX-13.95、EX-13.98）。
13. 每次启动测试框架时 **Entry** 都设置 `OPENLOGOS_TEST_RESULTS_RESET=1`。已执行的用例经 **Reporter** 上报（Step 18）：reporter 只追加、不清空，多个文件的结果都保留（EX-13.97）；不按清单丢弃结果（EX-13.90）。
14. **Entry** 以测试框架的退出码退出（Step 19、20）；**Verify** 读取结果并按既有规则判定门禁（Step 21）。清单内的用例没有结果时按未覆盖判 FAIL（EX-13.91）。

### 异常与边界

#### EX-13.81：没有清单
- **触发条件**：`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 未设置、为空串、不是合法 JSON、不是数组、含非字符串或空字符串元素。
- **期望响应**：入口清空结果文件并执行原测试命令，不调用命令。命令被单独调用时不收窄，`reason="no_eligible_list"`，`eligible_ids` 为 `null`，`files` 为 `[]`，退出码 0。
- **副作用**：入口清空结果文件；命令本身不写文件。

#### EX-13.82：空清单
- **触发条件**：变量是合法的空数组 `[]`。包括选文件命令不可用的情形：命令不存在、是不认识 `select-tests` 的旧版 CLI、或执行失败。
- **期望响应**：入口不调用命令，不启动测试框架，把结果文件清空为零行（上一轮留下的结果被清除），以 0 退出。命令被单独调用时返回 `narrowed=true`、`reason=null`、`eligible_ids=[]`、`files=[]`，不查找项目根，不遍历测试目录；没有给 `--include`、或不在任何项目之内时结果相同。
- **副作用**：入口清空结果文件；命令本身不写文件。

#### EX-13.83：找不到项目根
- **触发条件**：清单非空；从当前目录向上找不到 `logos/logos.config.json`，或该文件无法解析。
- **期望响应**：不收窄，`reason="project_not_found"`，退出码 0。入口执行原测试命令。
- **副作用**：无。

#### EX-13.84：没有给 `--include`
- **触发条件**：清单非空；调用命令时没有任何 `--include`。
- **期望响应**：不收窄，`reason="include_missing"`，退出码 0。
- **副作用**：无。

#### EX-13.85：测试目录不可用
- **触发条件**：没有配置 `sourceRoots.test`、其为空，或所列目录都不存在。
- **期望响应**：不收窄，`reason="test_roots_unavailable"`，退出码 0。所列目录只有一部分不存在时，在存在的目录中照常查找。
- **副作用**：无。

#### EX-13.86：候选范围内有文件读不出
- **触发条件**：遍历测试目录或读取候选文件时有目录或文件读不出。
- **期望响应**：不收窄，`reason="file_unreadable"`，`detail` 写明路径，退出码 0。
- **副作用**：无。

#### EX-13.87：清单中有找不到的编号
- **触发条件**：清单中至少有一个编号的两种写法在全部候选文件里都找不到。
- **期望响应**：不收窄，`reason="ids_not_found"`，`missing_ids` 列出全部找不到的编号，`files` 为 `[]`，退出码 0。不以找得到的那部分收窄。
- **副作用**：无。

#### EX-13.88：命令不可用或输出无法解析
- **触发条件**：清单非空；入口执行 `openlogos select-tests` 时命令不存在、非零退出（含旧版 CLI 不认识该命令）、或标准输出无法整体解析为 JSON。
- **期望响应**：入口清空结果文件并执行原测试命令。清单为空数组时不属于本条，按 EX-13.82 处理。
- **副作用**：入口清空结果文件。

#### EX-13.89：参数过长
- **触发条件**：选中的文件路径与用例名过滤表达式合计超过保守上限（Windows 为 30000 个字符，其余平台为 200000 个字符）。
- **期望响应**：入口清空结果文件并执行原测试命令，不限定文件，不启用文件内筛选。
- **副作用**：入口清空结果文件。

#### EX-13.90：已执行的用例上报了清单外或未定义的编号
- **触发条件**：一条被启动的用例在执行中上报了测试规格里不存在的编号，或人工用例的编号。
- **期望响应**：reporter 照常写出；verify 按既有规则判 `unknown_test_result_id` 或 `manual_test_result_id`，门禁 FAIL。
- **副作用**：无。

#### EX-13.91：清单内的用例没有被选中的文件注册
- **触发条件**：某个清单内编号的字面量只出现在不注册它的候选文件中；或它的用例名不带编号，在收窄时被文件内筛选筛掉。
- **期望响应**：该用例没有结果，verify 按未覆盖判 FAIL，不判通过。
- **副作用**：无。

#### EX-13.92：路径含空格
- **触发条件**：选中的文件路径含空格。
- **期望响应**：入口把它作为一项交给测试框架（vitest 为环境变量中 JSON 数组的一个元素，pytest 为一个参数），测试进程收到的与原路径相等，该文件被加载。
- **副作用**：无。

#### EX-13.93：在子目录中执行
- **触发条件**：测试命令在项目根的子目录中执行（如 `cd cli && npm test`）。
- **期望响应**：命令向上找到项目根；`sourceRoots.test` 按项目根解析；输出的路径相对于当前目录。
- **副作用**：无。

#### EX-13.94：参数错误
- **触发条件**：未知选项（含试图显式传入清单的选项），或 `--format` 取值非法。
- **期望响应**：退出码 2，标准错误给出用法。入口按 EX-13.88 执行原测试命令。
- **副作用**：无。

#### EX-13.95：分组名带清单内的编号
- **触发条件**：vitest 的同一个分组名带清单内的编号（如 `describe('UT-S01-01: 组合')`），组内有以该编号命名的用例，也有以别的编号命名的（`UT-S01-02: …`）、以多段编号命名的（`ST-S27-EX-1: …`）、名称里没有编号的用例。
- **期望响应**：只看叶用例自己的名称。只启动自己名称中第一个编号在清单内的用例；其余三种都不启动，它们的钩子也不运行。
- **副作用**：无。

#### EX-13.96：选中文件的路径是另一个测试文件路径的一部分
- **触发条件**：vitest 项目中 `tests/a.test.ts` 被选中，另有 `other/tests/a.test.ts` 没有被选中。包括四种项目配置：收集范围的模式列表中带以 `!` 开头的排除项；`includeSource` 匹配 `other/tests/a.test.ts` 且它含源码内测试；配置了 `dir: 'tests'` 且另有 `tests/tests/a.test.ts`；开启了类型测试且另有未被选中的类型测试文件。
- **期望响应**：只加载 `tests/a.test.ts`。`other/tests/a.test.ts` 的模块级代码不执行；配置了 `dir` 时加载的是 `tests/a.test.ts` 而不是 `tests/tests/a.test.ts`；未被选中的类型测试文件不被调度，它的失败不影响本次运行的退出码。每条收集途径收窄后的文件集合都是它原来会收集到的文件集合的子集：被选中的普通测试文件不会进入带排除项的类型测试范围，项目以排除项明确排除的文件即使被选中也不被加载。
- **副作用**：无。

#### EX-13.97：多个测试文件依次上报
- **触发条件**：测试框架按文件隔离执行两个以上的测试文件，每个文件各有一份 reporter 模块。
- **期望响应**：入口在启动测试框架之前清空一次结果文件；各文件的 reporter 只追加。全部文件的结果都保留，包括其中一个文件上报的未知编号。
- **副作用**：无。

#### EX-13.98：pytest 的文件名、目录名或类名带编号
- **触发条件**：如 `tests/test_UT_S01_01.py` 中有 `test_UT_S01_01_target` 与 `test_UT_S01_02_other`，清单只含 `UT-S01-01`。
- **期望响应**：编号只从测试函数本名提取。`test_UT_S01_02_other` 的编号是 `UT-S01-02`，被取消选择、不启动；`test_UT_S01_01_target` 以 `UT-S01-01` 上报一次。
- **副作用**：无。

### 追溯

- 需求：AC-SELECT-TESTS-01～AC-SELECT-TESTS-12、AC-SELECT-TESTS-14、AC-SELECT-TESTS-15。
- 功能规格：§2.112。
- 规范：`spec/test-results.md`「按清单选文件的测试入口」、`spec/cli-json-output.md`「`openlogos select-tests --format json`」。
- 测试：`core-S13-test-cases.md`（UT-S13-327～UT-S13-344、ST-S13-59～ST-S13-64）。
