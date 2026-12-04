## MODIFIED — 2.112.9 已知限制

1. **运行时拼出的编号**：源码里没有该编号任一种写法的完整字面量时，这个编号找不到，整体不收窄（`ids_not_found`）。
2. **字面量只出现在不注册它的文件里**：某个编号只出现在注释或共享清单所在的候选文件中，而真正注册它的文件里没有字面量时，该用例不会被执行，verify 按未覆盖判 FAIL。不会误判通过。处理办法是在注册它的文件里写出完整编号。
3. **名称里不带编号的用例**：文件内筛选依赖用例名（pytest 为函数名）中带编号。名称不带编号、在测试体内自行上报编号的用例，收窄时不会被启动；其编号在清单内时 verify 按未覆盖判 FAIL。处理办法是把编号写进用例名。分组名带编号不能代替：vitest 只看叶用例自己的名称。
4. **模块级代码仍会执行**：选中文件的导入与全局准备代码照常执行。它失败并使测试命令非零退出时，按 §2.109.8 既有规则处理。
5. **经符号链接才能到达的测试文件**不在候选范围内。只有它注册的编号找不到时整体不收窄；该编号的字面量另外出现在别的候选文件中时，按第 2 条处理。
6. **本节的模板只覆盖 vitest 与 pytest**：jest 与 Java（JUnit，Maven / Gradle）的模板见 §2.122（test-runners-jest-junit）。入口模板的 Windows 分支没有在本仓执行验证：Windows 上全局命令是 `.cmd`，入口经 shell 启动它，这时传入的只有项目配置中的 glob，不含测试文件路径。
7. **vitest 项目没有按模板修改配置时**，选中的文件与叶用例筛选都不生效：全部测试文件被加载并执行。结论仍由 verify 按既有规则判定，不会误判通过。项目的 `include`、`exclude`、`includeSource`、`dir`、`typecheck` 必须经配置函数给出。vitest 的 workspace / `projects` 多项目配置、已有自定义 runner 的项目不在模板范围内。
8. **不经入口直接运行测试框架**、且按文件隔离执行多个测试文件时，reporter 仍会各自清空结果文件。
9. 本命令不理解任何测试框架的注册语法。本仓自己的测试入口（`cli/test/eligible-file-selection.ts`）按语法树判断，能处理运行时拼出的用例名，继续使用，不改用本命令。
10. **类型测试的工程级检查**：类型测试由 TypeScript 对整个工程做检查。选中的文件里有类型测试时，未选中文件中的类型错误仍会使 vitest 非零退出；没有选中任何类型测试时不运行类型检查。只会多报失败，不会漏报。

## ADDED — 2.122 按清单选文件扩展到 jest 与 JUnit（test-runners-jest-junit）

> 来源变更：test-runners-jest-junit（Team 需求池 openlogos #16、#17；决策 C01～C04）。需求见 `core-01-requirements.md`「按清单选文件扩展到 jest 与 JUnit 需求（test-runners-jest-junit）」。本节扩展 §2.112 的入口模板范围；§2.112.7 中「模板覆盖 vitest 与 pytest」及 §2.112.9 第 6 条与本节不一致之处以本节为准。`openlogos select-tests` 命令（§2.112.1～§2.112.6）不变。

### 2.122.1 范围

| 框架 | 入口 | 文件内筛选 | 结果上报 |
|---|---|---|---|
| jest | Node 入口：收窄时把选中文件的真实路径以 `--runTestsByPath` 交给 jest | jest 测试环境：收集完成后按叶用例本名标记跳过 | TypeScript reporter 模板（既有） |
| JUnit 5、经 Vintage 引擎的 JUnit 4（Maven / Gradle） | Node 入口：始终执行项目原测试命令，不传类或方法参数；收窄时只经环境变量启用过滤器 | JUnit Platform 发现后过滤器：按测试方法本名的编号筛选 | JUnit Platform 结果监听器（新增） |

模板原文见 `spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」。不做：TestNG、Kotlin 测试、不接 JUnit Platform 的原生 JUnit 4 运行方式（RunListener、surefire-junit4、Gradle `useJUnit()`）、jest `projects` 多项目配置。

### 2.122.2 共同规则

§2.112.7 的入口规则对三个新入口同样适用：

1. 入口自己解析 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`。没有清单：执行原测试命令。
2. 空清单：不调用选文件命令，不启动测试框架或构建工具；把结果文件清空为零行；以 0 退出。
3. 非空清单：以参数数组执行 `openlogos select-tests … --format json`。命令不可用、`narrowed` 不为 `true` 或 `files` 为空：执行原测试命令。
4. 已收窄：jest 把选中文件交给 jest；Java 入口不传文件或类。两者都把选中文件以 JSON 放进 `OPENLOGOS_SELECTED_TEST_FILES`，它的存在表示本次已收窄，文件内筛选据此启用。
5. 一次启动的完整负载——作为参数传入的路径与经 `OPENLOGOS_SELECTED_TEST_FILES` 传入的文件列表——合计超过保守上限（Windows 30000 个字符，其余平台 200000 个字符）：执行原测试命令（评审 delta-r1 F5）。
6. 每次启动测试框架之前入口清空结果文件一次，并设置 `OPENLOGOS_TEST_RESULTS_RESET=1`；reporter 见到它只追加。
7. reporter 不按清单丢弃结果。

三个入口都是 Node 脚本：运行 `openlogos` 的机器必有 Node。

### 2.122.3 jest：选文件

- 入口把每个选中文件换成真实路径（解析符号链接后），作为独立参数交给 `--runTestsByPath`：jest 只加载这些文件，并仍以自己的发现规则（`testMatch` / `testRegex`、`testPathIgnorePatterns`）检查，被项目忽略的文件不会被加载。不用位置参数的路径正则（评审 delta-r1 F3）：jest 以忽略大小写的方式编译它，在区分大小写的文件系统上，只选 `tests/a.test.js` 也会加载 `tests/A.test.js`，其模块顶层代码会执行。
- 选中但不在 jest 发现范围内的文件不会被加载；全部如此时 jest 以「没有找到测试」非零退出，按 §2.109.8 既有规则计入退出状态。
- 原测试命令中不能带测试路径、`-t` / `--testNamePattern`。

### 2.122.4 jest：文件内筛选

- 不用 `-t`：它作用在「分组名 + 用例名」的完整名称上，分组名带清单内编号时会连带选中组内其他用例（这是 0.16.31 没有提供 jest 模板的原因）。
- 模板提供一个 jest 测试环境，扩展项目原来的测试环境（缺省 `jest-environment-node`，模板常量可改为 `jest-environment-jsdom` 等）。基类兼容两种导出形态：jest 28 起测试环境模块以 `TestEnvironment`（与 `default`）导出构造函数，jest 27 直接导出构造函数（评审 delta-r1 F4）；取不到构造函数时在加载时报错。在 jest-circus 的 `run_start` 事件——收集完成之后、任何用例与钩子运行之前——遍历用例树：叶用例自己名称中的第一个编号（OpenLogos 的 UT/ST 编号语法，同 vitest runner）不在清单内的、名称中没有编号的，标记为跳过；其下已没有要运行的用例的分组整组跳过，它的 `beforeAll` / `afterAll` 也不运行。`test.todo` 保持原样；`test.each` 按格式化后的名称判断。
- **文件级环境声明**（评审 delta-r1 F1）：jest 优先使用测试文件头部 `@jest-environment` 指定的环境，指向原生环境的文件不经过模板，收窄时其中清单外的用例照样执行。接入时逐个处理：与 `BASE_ENVIRONMENT` 相同的冗余声明删除；确实需要不同环境的，另复制一份模板并把 `BASE_ENVIRONMENT` 改为该环境，文件头改为指向它。
- 只在已收窄时筛选。
- 结果上报沿用 TypeScript reporter 模板；jest 缺省按文件隔离执行，结果文件由入口清空一次（§2.112.7）。
- 需要 jest-circus（jest 27 起的缺省测试运行器）。

### 2.122.5 Java：编号约定

- 编号写在测试方法本名里，用下划线形态（`UT_S01_01_detectProjectName`、`test_UT_S01_01_…`）。编号前不能紧跟字母或数字（`testUT_S01_01` 不识别），与 `select-tests` 的下划线规则（§2.112.4）一致。
- 编号形态与 Python 模板相同：`(UT|ST)_S<两位数字>_<两到三位数字>`，取方法名中的第一个，下划线换回连字符。
- 不看类名、`@DisplayName` 与参数化后的显示名。
- `select-tests` 的 `--include` 写成测试类的文件名 glob（如 `*Test.java`、`*Tests.java`）；`sourceRoots.test` 应含测试源码根（如 `src/test/java`）。

### 2.122.6 Java：结果监听器

- 一个 JUnit Platform `TestExecutionListener`，放在测试源码中，经 ServiceLoader 注册（`META-INF/services/org.junit.platform.launcher.TestExecutionListener`）。JUnit 5 与经 Vintage 引擎的 JUnit 4 用例都经过它。
- 测试模板方法（参数化、重复测试、测试工厂）是带方法编号的容器：它自身的失败与中止——例如 `@TestFactory` 在生成动态用例时抛错，此时可能一个调用都还没有——归入该编号（评审 delta-r1 F2）；正常完成的容器不单独贡献结果，由它生成的各次调用上报。
- 成功记 `pass`，失败记 `fail`（异常文字写 `error`），假设不成立与 `@Disabled` 记 `skip`（原因写 `detail`）。方法本名里提取不出编号的用例不上报。
- 同一编号在一次测试计划中的多次调用（参数化、重复测试）合并为一行，在测试计划结束时写出：任一次失败即 `fail`，否则任一次通过即 `pass`，否则 `skip`。verify 对同一编号只取最新一行（`spec/test-results.md`「归一化规则」），逐次各写一行会让后一次的通过掩盖前一次的失败。
- 测试计划开始时清空结果文件；`OPENLOGOS_TEST_RESULTS_RESET=1` 时只追加。
- 结果路径为模板常量（缺省 `logos/resources/verify/test-results.jsonl`，相对于测试进程的工作目录，单模块项目即项目根）。

### 2.122.7 Java：按清单筛选

- 一个 JUnit Platform `PostDiscoveryFilter`，经 ServiceLoader 注册（`META-INF/services/org.junit.platform.launcher.PostDiscoveryFilter`），只在已收窄时生效；清单由不依赖第三方库的最小 JSON 字符串数组解析读取，不是合法的非空字符串数组时不筛选。
- **按描述符的来源判断，不按「测试 / 容器」类型。** 来源为方法（`MethodSource`）的描述符——普通测试方法，以及 `@ParameterizedTest`、`@RepeatedTest`、`@TestFactory` 这类在发现阶段表现为容器、执行阶段才生成调用的测试模板方法——一律按方法本名的编号筛选，清单外与没有编号的排除。模板方法被排除后其调用不会生成，方法体一次也不执行。
- 类、`@Nested` 嵌套类与引擎根这类结构容器放行；其下已没有测试时由 JUnit Platform 剪掉，类级的 `@BeforeAll` 不运行。
- 编号提取与结果监听器使用同一个函数。

### 2.122.8 Java：Maven 与 Gradle 入口

- 一个 Node 入口同时适用于 Maven 与 Gradle，只有原测试命令常量不同。
- **不向构建工具传类或方法参数。** surefire 的 `-Dtest` 优先于项目自己的 `includes` / `excludes`，会启动 POM 中已排除的类；Gradle 的 `--tests` 同样改变测试选择。入口始终执行项目原测试命令，项目原有的测试发现与排除规则就是上界，收窄只发生在过滤器里、在这个上界之内。代价：构建工具仍编译并发现全部测试类，省下的是清单外用例的执行时间。
- **Gradle 的原测试命令必须带 `--rerun`**（Gradle 7.6 起支持），收窄与执行原测试命令两个分支相同。清单经环境变量传入、结果文件也不是测试任务的输出，不带它时 Gradle 可能判定测试任务已是最新而跳过执行，留下入口刚清空的空结果。Maven surefire 每次都执行，不需要额外参数。
- Windows 上 `mvn` / `gradle` 是 `.cmd` / `.bat`，入口经 shell 启动它们；传入的只有项目配置中的常量，不含测试文件路径。

### 2.122.9 Java：接入前提

1. 测试任务使用 JUnit Platform：Maven surefire 2.22 及以上在类路径上有 Platform 引擎时自动使用；Gradle 测试任务配置 `useJUnitPlatform()`，从原生 JUnit 4 迁移的项目把 `useJUnit()` 改为 `useJUnitPlatform()`。
2. `junit-platform-launcher` 在测试编译与运行类路径上都可见（监听器与过滤器在测试编译期就引用它的类型）：Maven 以 `test` scope 声明；Gradle 以 `testImplementation` 声明，不能只用 `testRuntimeOnly`；版本经 `junit-bom` 与项目现有 JUnit 对齐。
3. JUnit 4 项目另加 `junit-vintage-engine`（运行时即可），JUnit 4 用例经它在 Platform 上运行（决策 C03）。
4. 三个类（结果监听器、发现后过滤器、清单解析）放进测试源码，两个注册文件放进测试资源；测试的发现与排除配置不改。
5. 接入时按需补齐上述依赖与构建配置；两个扩展经 ServiceLoader 注册，不需要在构建脚本中登记。

### 2.122.10 code-implementor

code-implementor 技能第四步按项目的测试框架生成入口：jest 项目生成 Node 入口、jest 测试环境并修改 jest 配置的 `testEnvironment`；Maven / Gradle 的 Java 项目生成 Node 入口、结果监听器、发现后过滤器、清单解析与两个注册文件，并按 §2.122.9 补齐测试依赖与测试任务配置；把 verify 的测试命令指向入口。

### 2.122.11 已知限制

1. 三个入口的 Windows 分支没有在本仓执行验证。
2. jest：`projects` 多项目配置、`testRunner` 不是 jest-circus 的项目不在模板范围内；文件头 `@jest-environment` 指向原生环境、未按 §2.122.4 处理的文件，收窄时不筛选。模板在 jest 27 与 jest 30 上执行验证。
3. Java 编号只识别 `UT_S01_01` 这类形态（同 Python）；`UT-JSON-3`、`ST-S27-EX-1` 这类编号无法写进方法名。
4. Java 收窄不减少编译与类发现，只减少执行。
5. Gradle 7.6 以下不支持 `--rerun`，不在模板范围内。
6. 多模块 Maven / Gradle 项目：测试进程的工作目录是各模块目录，监听器的结果路径常量须改为指向项目根的相对路径；各模块的结果只有经入口启动才能全部保留。
7. Gradle `maxParallelForks` 大于 1 时，多个测试进程各自开始测试计划，只有经入口启动（只追加）才能保留全部结果。

### 2.122.12 实现映射与追溯

- 规范：`spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」（模板原文）、「按清单选文件的测试入口（select-eligible-test-files）」导言与已知限制、「分层验收简易档 > 存量项目怎么才能真的省时」。
- 技能：`skills/code-implementor/SKILL.md`、`SKILL.en.md` 第四步。
- 不改：`cli/src/commands/select-tests.ts`、`cli/src/commands/verify.ts`。
- 验收环境：`logos/logos.config.json` 的 `verify.requirements.commands` 登记 `java`、`mvn`、`gradle`；cli 开发依赖加入 jest。
- 需求：AC-TEST-RUNNERS-01～13。场景：`core-S13-verify-results.md`「S13 按清单选文件：jest 与 JUnit（test-runners-jest-junit）」。测试：`core-S13-test-cases.md`「S13 按清单选文件：jest 与 JUnit 测试（test-runners-jest-junit）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.41 jest 与 JUnit 入口安装态 smoke」。
