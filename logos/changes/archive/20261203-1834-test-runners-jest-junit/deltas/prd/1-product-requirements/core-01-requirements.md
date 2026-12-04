## MODIFIED — S13 按清单选测试文件验收补充（select-eligible-test-files） > 已知限制

- 用例编号在运行时拼出、源码里没有完整字面量时，整体不收窄。
- 某个编号的字面量只出现在不注册它的候选文件中时，该用例不会被执行，verify 按未覆盖判 FAIL，不会误判通过。
- 用例名里不带编号、在测试体内自行上报的用例，收窄时不会被启动；其编号在清单内时 verify 按未覆盖判 FAIL。分组名带编号不能代替用例名带编号。
- vitest 项目没有按模板修改配置时，选中的文件与叶用例筛选都不生效，全部测试文件照常被加载并执行；结论仍由 verify 按既有规则判定。
- vitest 的 workspace / `projects` 多项目配置、已有自定义 runner 的项目不在模板范围内。
- 类型测试由 TypeScript 对整个工程做检查：选中的文件里有类型测试时，未选中文件中的类型错误仍会使运行失败；只会多报，不会漏报。
- 选中文件的模块级代码仍会执行。
- 本补充的模板只覆盖 vitest 与 pytest；jest 与 Java（JUnit，Maven / Gradle）的模板见「按清单选文件扩展到 jest 与 JUnit 需求（test-runners-jest-junit）」。其他框架的项目保留原测试命令，或直接调用命令自行编写入口。

## ADDED — 按清单选文件扩展到 jest 与 JUnit 需求（test-runners-jest-junit）

> 来源：Team 需求池 openlogos #16「select-tests 与测试入口模板支持 jest」、#17「Java 测试接入：JUnit 4/5（Maven 与 Gradle）的 reporter、选文件与入口模板」（决策 C01～C04）。规则权威见功能规格 §2.122。本补充把「S13 按清单选测试文件验收补充（select-eligible-test-files）」的入口模板扩展到 jest 与 Java；`openlogos select-tests` 命令与 vitest、pytest 的模板不变。

### 场景定义

- **触发条件**：
  - 分层验收（含简易档）与切片 checkpoint 经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 把用例清单交给测试入口，但入口模板只有 vitest 与 pytest。jest 项目开启分层后仍执行全部测试文件；0.16.31 起草时包含 jest，因 jest 的 `-t` 作用在含分组名的完整名称上、且仓库内没有验证条件而收窄掉。
  - Java 项目没有 OpenLogos reporter，结果写不进 `test-results.jsonl`，也无法按清单收窄。
- **用户价值**：
  - jest 项目只加载选中的测试文件、只执行清单内的用例。
  - Java 项目能把 JUnit 结果交给 verify，并在分层验收与切片 checkpoint 中只执行清单内的测试方法。
  - code-implementor 为这两类项目直接生成入口与配套文件。
- **主路径**：code-implementor 按测试框架生成入口与配套文件 → verify 的测试命令指向入口 → 分层验收或切片 checkpoint 注入清单 → 入口调用 `openlogos select-tests` 判定是否收窄 → jest 只加载选中文件、按叶用例本名跳过清单外用例；Java 执行项目原测试命令、由过滤器按方法本名的编号排除清单外用例 → reporter 写结果 → verify 判定。

### 定义

| 概念 | 定义 |
|---|---|
| jest 测试环境 | 模板提供的 jest 测试环境，扩展项目原测试环境，在 jest-circus 的 `run_start` 事件中按叶用例本名标记跳过 |
| 结果监听器 | 模板提供的 JUnit Platform `TestExecutionListener`，经 ServiceLoader 注册，写 `test-results.jsonl` |
| 发现后过滤器 | 模板提供的 JUnit Platform `PostDiscoveryFilter`，经 ServiceLoader 注册，已收窄时按测试方法本名的编号排除清单外方法 |
| 测试模板方法 | `@ParameterizedTest`、`@RepeatedTest`、`@TestFactory` 等在发现阶段表现为容器、执行阶段才生成调用的测试方法 |
| 上界 | 项目原测试命令本来会发现并执行的测试；Java 入口的收窄只发生在上界之内 |

### 验收条件

#### AC-TEST-RUNNERS-01：jest 入口按三种清单行事
- **GIVEN** jest 项目按模板接入入口与测试环境
- **WHEN** 分别以没有清单、空清单 `[]`、找得全的非空清单、含找不到编号的清单运行入口
- **THEN** 没有清单与找不全时执行原测试命令；空清单时不启动 jest，结果文件为零行，以 0 退出；找得全时只加载选中的测试文件

#### AC-TEST-RUNNERS-02：jest 按叶用例本名筛选
- **GIVEN** 选中文件中，分组名带清单内编号、组内另有以别的编号命名与没有编号的用例；另一个分组只含清单外用例且有 `beforeAll`；另有一个文件头声明了 `@jest-environment` 的文件，已按接入步骤指向模板环境；项目分别使用 jest 27（测试环境模块直接导出构造函数）与 jest 30
- **WHEN** 已收窄运行
- **THEN** 只有名称中第一个编号在清单内的叶用例执行；分组名带编号不会连带选中组内其他用例；只含清单外用例的分组整组跳过，其 `beforeAll` 不运行；带文件级环境声明的文件同样被筛选；两个 jest 版本结论相同

#### AC-TEST-RUNNERS-03：jest 不越出项目原有的发现范围
- **GIVEN** 含清单编号的文件被 jest 的 `testPathIgnorePatterns` 排除；在区分大小写的文件系统上，选中文件旁另有仅大小写不同的测试文件
- **WHEN** 已收窄运行
- **THEN** 被忽略的文件不被加载、其用例不执行；仅大小写不同的文件不被加载（模块顶层代码不执行）

#### AC-TEST-RUNNERS-04：Java 结果监听器写结果
- **GIVEN** JUnit 5 项目按模板放入结果监听器并注册
- **WHEN** 运行测试
- **THEN** 每个编号写一行（成功 `pass`、失败 `fail` 附 `error`、假设不成立与 `@Disabled` 为 `skip` 附 `detail`）；参数化与重复测试的多次调用合并为一行，任一次失败即 `fail`；`@TestFactory` 在生成动态用例时抛错（包括第一个动态用例之前）记该编号 `fail` 附 `error`；经入口启动时只追加，否则在测试计划开始时清空

#### AC-TEST-RUNNERS-05：Java 编号取自方法本名
- **GIVEN** 方法名 `UT_S01_01_detectProjectName`、`test_UT_S01_02_x`、`testUT_S01_03`；类名带另一个编号
- **WHEN** 上报与筛选
- **THEN** 前两者分别为 `UT-S01-01`、`UT-S01-02`；`testUT_S01_03` 不识别；类名中的编号不影响判断

#### AC-TEST-RUNNERS-06：清单外的测试模板方法不执行
- **GIVEN** 同一类中有清单内的普通测试 01 与清单外的 `@RepeatedTest(2)` 方法 02
- **WHEN** 已收窄只选 01；再只选 02
- **THEN** 只选 01 时 02 的方法体执行 0 次；只选 02 时执行 2 次，结果为一行 `UT-S01-02`

#### AC-TEST-RUNNERS-07：Maven 入口以项目原有的发现与排除规则为上界
- **GIVEN** POM 的 surefire `excludes` 排除了一个类，该类含清单内编号的方法
- **WHEN** 已收窄运行 Maven 入口
- **THEN** 入口执行项目原测试命令，不传 `-Dtest`；被排除的类的方法体从未执行

#### AC-TEST-RUNNERS-08：Gradle 入口每次都重新执行测试
- **GIVEN** Gradle 项目，同一工作区、不清理构建目录
- **WHEN** 依次以清单 01、02、02 运行 Gradle 入口
- **THEN** 每一轮都执行对应的测试方法，结果文件是本轮的结果（不会因测试任务被判定为最新而留空）

#### AC-TEST-RUNNERS-09：Java 接入前提写明且可行
- **GIVEN** 常规 Gradle 项目（Jupiter 为 `testImplementation`、launcher 为 `testRuntimeOnly`）与 JUnit 4 项目
- **WHEN** 只按规范写明的接入步骤补齐依赖、放入文件
- **THEN** 测试编译成功，结果监听器与过滤器都生效；JUnit 4 用例经 Vintage 引擎同样被上报与筛选

#### AC-TEST-RUNNERS-10：code-implementor 为 jest 与 Java 项目生成入口
- **GIVEN** code-implementor 技能
- **WHEN** 读取第四步
- **THEN** jest 项目生成 Node 入口与 jest 测试环境并修改 jest 配置；Maven / Gradle 项目生成 Node 入口、结果监听器、发现后过滤器、清单解析与注册文件并补齐测试依赖；不再写「模板只覆盖 vitest 与 pytest」

#### AC-TEST-RUNNERS-11：安全规则与 vitest、pytest 一致
- **GIVEN** 三个新入口
- **WHEN** 清单为空、编号找不全、命令不可用、一次启动的完整负载（参数中的路径加环境变量中的文件列表）超过上限
- **THEN** 与 vitest、pytest 入口相同：空清单不启动测试框架；其余情形执行原测试命令；reporter 不按清单丢弃结果

#### AC-TEST-RUNNERS-12：验收环境复用既有命令声明
- **GIVEN** 本仓 `logos/logos.config.json`
- **WHEN** 读取 `verify.requirements.commands`
- **THEN** 含 `java`、`mvn`、`gradle`；不新增检查脚本

#### AC-TEST-RUNNERS-13：进入本机全局安装态
- **GIVEN** 本提案部署到 test
- **WHEN** 读取全局安装态
- **THEN** 版本为 `0.16.41`；全局包内的 `spec/test-results.md` 含 jest 与 JUnit 的模板，与仓库同源；code-implementor 技能含新指引；经全局 CLI 的 jest、Maven、Gradle 入口在一次性项目中按清单收窄

### 非目标

- TestNG、Kotlin 测试；不接 JUnit Platform 的原生 JUnit 4 运行方式。
- jest `projects` 多项目配置；`testRunner` 不是 jest-circus 的项目。
- 修改 `openlogos select-tests` 命令；按 `pom.xml` / `build.gradle` 自动推断 verify 的测试命令。

### 已知限制

- 三个入口的 Windows 分支没有在本仓执行验证。
- Java 编号只识别 `UT_S01_01` 这类形态；`UT-JSON-3`、`ST-S27-EX-1` 这类编号无法写进方法名。
- Java 收窄不减少编译与类发现，只减少执行。Gradle 7.6 以下不在模板范围内。
- 多模块 Maven / Gradle 项目须把结果路径常量改为指向项目根的相对路径。

### 追溯

- 功能规格：§2.122。
- 场景：`core-S13-verify-results.md`「S13 按清单选文件：jest 与 JUnit（test-runners-jest-junit）」。
- 规范：`spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」。
- 技能：`skills/code-implementor/SKILL.md`、`SKILL.en.md` 第四步。
- 测试：`core-S13-test-cases.md`「S13 按清单选文件：jest 与 JUnit 测试（test-runners-jest-junit）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.41 jest 与 JUnit 入口安装态 smoke」。
