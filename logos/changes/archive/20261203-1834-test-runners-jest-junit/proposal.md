# 变更提案：test-runners-jest-junit
> 来源需求：openlogos #16 v0；openlogos #17 v0

> module: core | created: 2026-12-03

## 变更原因
来源：Team 需求池 openlogos #16（select-tests 与测试入口模板支持 jest）与 #17（Java 测试接入：JUnit 4/5，Maven 与 Gradle）。

分层验收（含简易档）与切片 checkpoint 经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 把用例清单交给测试入口，「按清单选文件的测试入口」（功能规格 §2.112，`spec/test-results.md`）只给出 vitest 与 pytest 的入口模板：

- jest：0.16.31（select-eligible-test-files）起草时包含 jest，后因 jest 的 `-t` 作用在「分组名 + 用例名」的完整名称上、按叶用例筛选需要另一套接法、且仓库内没有可执行验证的条件而收窄掉（§2.112.9 第 6 条）。jest 项目开启分层后仍执行全部测试文件，时间与 token 都省不下来。
- Java：`spec/test-results.md` 只有 TypeScript、Python、Go 的 reporter 模板，Java 项目既没有 OpenLogos reporter（结果写不进 `test-results.jsonl`，verify 无法判定），也无法按清单收窄（`spec/test-results.md`「存量项目怎么才能真的省时」写明 JUnit 没有入口模板、测试仍全量执行）。`skills/code-implementor` 第四步同样写明「模板只覆盖 vitest 与 pytest」。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - `openlogos select-tests`（`cli/src/commands/select-tests.ts`）不识别框架，只按 `--include` / `--exclude` 与 `sourceRoots.test` 找文件，按连字符与下划线两种字面量找编号——jest 文件（`UT-S01-01`）与 Java 方法名（`UT_S01_01_…`）都能直接命中，**命令代码不改**，只在规范中写明 jest 与 Java 的 `--include` 写法与命名约定。
  - Node 入口模板（vitest）的结构（空清单最先处理、只读 JSON、入口清空结果并设 `OPENLOGOS_TEST_RESULTS_RESET=1`、不收窄时执行原命令、长度上限）复用于 jest、Maven、Gradle 三个入口：运行 `openlogos` 的机器必有 Node，Java 项目也用 Node 入口，不另写 shell / Java 入口。
  - TypeScript reporter 模板本就写明适用于 vitest / jest，并已遵守 RESET 规则——jest 不需要新 reporter。
  - pytest 「从测试函数本名提取编号」的规则复用到 Java：从测试方法本名提取编号，不看类名与显示名。
  - JUnit 5 与 JUnit 4（经 Vintage 引擎）都跑在 JUnit Platform 上：结果监听器（`TestExecutionListener`）与按清单筛选（`PostDiscoveryFilter`）两个扩展通过 ServiceLoader 注册，Maven surefire 与 Gradle 共用；接入时按需补齐测试依赖（构建配置中 launcher 须在测试编译期可见、JUnit 4 加 Vintage 引擎、Gradle 测试任务使用 JUnit Platform，见 defaults 与 C03），测试的发现与排除配置不改。
  - 验收环境的命令可用性检查复用既有声明：`verify.requirements.commands` 登记 `java`、`mvn`、`gradle`，缺失时由既有预检（`cli/src/lib/verify-requirements.ts`）以 `verify_env_not_ready` 指出名称，不另写检查脚本（评审 proposal-r1 F5）。
- 为什么不能更小：只给 reporter、不给入口，开启分层的 Java 项目仍全量执行（#17 第 3 条）；只给 jest 的选文件、不做文件内筛选，选中文件里清单外的用例照样执行，切片 checkpoint 会出现集合外结果；jest 的 `-t` 无法按叶用例筛选（0.16.31 删掉 jest 的原因），必须改用「收集完成后按叶用例本名标记跳过」的接法。三者缺一，需求都不成立。
- 本提案主动砍掉的：TestNG、Kotlin 测试（需求明确不做）；不接 JUnit Platform 的 JUnit 4 原生运行方式（surefire-junit4 provider、Gradle `useJUnit()`）——用户选择 JUnit 4 经 Vintage 引擎接入（C03）；jest 多项目（`projects`）配置与已自定义 `testEnvironment` 基类之外环境的项目（同 vitest 模板对 workspace / 自定义 runner 的处理）；按 `pom.xml` / `build.gradle` 自动推断 verify 的测试命令（需求未要求，入口由 code-implementor 生成并写入配置）；`select-tests` 命令本身的改动（现有规则已覆盖）。

## 变更类型
需求级（新增一组需求验收条件与功能规格 §2.122，扩展 §2.112 的入口模板范围；交付物以规范模板、技能与验证为主，CLI 命令代码不改）

## 变更范围
- 影响的需求文档：`logos/resources/prd/1-product-requirements/core-01-requirements.md` — 新增「按清单选文件扩展到 jest 与 JUnit 需求（test-runners-jest-junit）」，验收条件前缀 AC-TEST-RUNNERS；修改「按清单选测试文件需求」已知限制中 jest 一条
- 影响的功能规格：`logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` — 新增 §2.122（声明 §2.112.7 中与本节不一致之处以本节为准）；修改 §2.112.9 第 6 条
- 影响的业务场景：`core-S13-verify-results.md` — 新增「S13 按清单选文件：jest 与 JUnit（test-runners-jest-junit）」小节（步骤与 EX-13.186 起）
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的方法论规范：`spec/test-results.md` — 新增「按清单选文件的测试入口：jest 与 JUnit」一节（jest 入口与 jest 测试环境、Java 结果监听器、Java 发现后过滤器、Java 清单解析、Maven / Gradle 共用入口与「JUnit 的接法」）；修改「按清单选文件的测试入口」导言、做法概览与已知限制、「存量项目怎么才能真的省时」
- 影响的技能：`skills/code-implementor/SKILL.md` 与 `SKILL.en.md` — 第四步为 jest、Maven、Gradle 项目生成入口，Java 项目生成 reporter 与筛选器
- 影响的测试规格：`core-S13-test-cases.md`（新增 UT-S13-458 起、ST-S13-94 起）；安装态 smoke `core-smoke-test-cases.md`（SMOKE-core-441 起）
- 影响的部署方案：`core-01-deployment-plan.md` — 新增「OpenLogos 0.16.41 本机测试环境发布（test-runners-jest-junit）」
- 影响的代码：`cli/package.json` 开发依赖增加 jest；仓库内验证用的夹具与测试（`cli/test/`）；`select-tests` 命令代码不改；本仓 `logos/logos.config.json` 的 `verify.requirements.commands` 增加 `java`、`mvn`、`gradle`

## 部署影响
- 是否需要部署：是
- 部署原因：jest 与 Java 的入口模板、reporter 模板写在随包分发的 `spec/test-results.md`，code-implementor 技能随 `openlogos sync` 分发；全局 CLI 升到 0.16.41 后用户项目才能拿到
- 影响环境：测试（本机 test 环境）
- 是否涉及数据迁移：否
- 是否需要回滚预案：是
- 是否需要 smoke：是

## UI/UX 变更声明

```yaml
ui_impact: false            # 本次是否触及界面（GUI 项目才有意义）
design_system_mode: generated   # generated | fallback（fallback 时须填 design_system_fallback_reason）
design_system_fallback_reason: ""
pages: []                   # 每项 {id, prototype: core-NN-<slug>.html, description}
```

## 决策澄清

```yaml
schema: openlogos/clarification@1
mode: adaptive
status: complete
impacts:
  data:
    status: none
    reason: 不改结果文件格式（test-results.jsonl 每行 id/status/timestamp 不变）与验收历史；新 reporter 只写既有字段
  compatibility:
    status: none
    reason: 只新增模板与技能说明；vitest、pytest 的入口与 reporter 模板、select-tests 命令行为与 JSON 输出都不变；已有 jest / Java 项目不接入时行为不变
  security_privacy:
    status: none
    reason: 入口沿用既有规则（路径以参数数组传给测试框架、不经 shell 拼接）；不新增网络访问与写入路径
  public_release:
    status: none
    reason: 只部署到本机 test 环境，不 npm publish、不打 tag；公开发布另行决定
  external_commitment:
    status: none
    reason: spec/test-results.md 与 code-implementor 技能只增加 jest、Java 两节，既有模板逐字不变
decisions:
  - id: C01
    category: product
    source: user
    question: "#16（jest）与 #17（JUnit + Maven / Gradle）合成一个提案还是分开"
    choice: "合成一个提案 test-runners-jest-junit，关联 #16、#17；切片按 jest / JUnit + Maven / Gradle 划分"
    reason: "用户 2026-12-03 在提问中选择「合成一个提案（推荐）」；两者共用 select-tests 的命名与 include 约定、入口规则、code-implementor 第四步与安全规则"
    scope: "本提案"
    rejected: "两个提案、先做 jest——流程走两遍，规范与技能的同一节要改两次"
  - id: C02
    category: acceptance
    source: user
    question: "本机没有 Gradle、jest 不在 cli 依赖里，端到端验证怎么处理"
    choice: "cli 开发依赖加入 jest；本机安装 Gradle（已于 2026-12-03 经 Homebrew 装好 9.9.3）；jest、Maven、Gradle 三种入口都在本机端到端验证"
    reason: "用户 2026-12-03 在提问中选择「jest 加为 devDependency，装 Gradle（推荐）」；本机已有 Java 17、Maven 3.9 与本地 Maven 仓库中的 JUnit 4.13 / 5 与 surefire"
    scope: "cli/package.json、package-lock；verify.requirements.commands 登记 java、mvn、gradle；端到端 ST"
    rejected: "Gradle 或 jest 只做静态测试——模板可能写错而验收发现不了，0.16.31 删除 jest 正是因为没有验证条件"
  - id: C03
    category: product
    source: user
    question: "JUnit 4 项目怎么接入"
    choice: "JUnit 4 经 junit-vintage-engine 跑在 JUnit Platform 上，与 JUnit 5 共用同一个结果监听器与按清单筛选的发现后过滤器（两个扩展通过 ServiceLoader 注册，Maven 与 Gradle 通用；接入时按需补齐测试依赖——junit-platform-launcher 在测试编译与运行时都可见，JUnit 4 项目加 junit-vintage-engine；Vintage 接法的前提是测试任务使用 JUnit Platform：Maven surefire 2.22 及以上在类路径上有 Platform 引擎时自动使用它，Gradle 须在 test 任务中配置 useJUnitPlatform()，从原生 JUnit 4 迁移的 Gradle 项目要把 useJUnit() 改为 useJUnitPlatform()，评审 proposal-r2 F3）；不提供原生 JUnit 4（RunListener、surefire-junit4、Gradle useJUnit()）模板"
    reason: "用户 2026-12-03 在提问中选择「经 Vintage 引擎跑在 Platform 上（推荐）」"
    scope: "spec/test-results.md Java 各节、§2.122、code-implementor 技能"
    rejected: "另给一套原生 JUnit 4 模板——模板与验证量约翻倍；两种都给——老项目只能上报、开分层仍全量执行"
  - id: C04
    category: deployment
    source: policy
    question: "本提案是否部署、部署到哪个环境、怎么部署、怎么回滚、以什么为 smoke 证据"
    choice: "部署到 test（登记表 proposal_default_env）；部署方式为登记表 test.deploy（mode script，scripts/deploy-local.mjs），提案通道执行 openlogos deploy --env test --channel proposal；回滚按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」——脚本失败时以本次回执记录的部署前安装态为准，成功落账后显式回滚以执行时 env show test 的 previous_ref 为准（规划时观测到 test 的 current_ref 为 8ae7c8a3，即 0.16.40，仅为观测值）；smoke 证据为 logos.config.json 的 smoke.command（node scripts/run-smoke.js）经 openlogos smoke --env test 的实际运行结果"
    reason: "env list 的 proposal_default_env 为 test；env show test 的 deploy.mode 为 script、current_ref 为 8ae7c8a3bfc9f6498955e21b0b04d845ba3c38f1、previous_ref 为 8e39600b；模板与技能随全局 CLI 分发"
    scope: "[deploy] 段、部署方案与 smoke 用例 delta、升版 0.16.41；不含 npm publish / tag"
    rejected: "不部署——用户项目拿不到新模板"
unresolved: []
defaults:
  - "jest 入口：Node 入口（与 vitest 入口同结构），BASE_COMMAND 为项目原 jest 命令；收窄时把选中文件以 --runTestsByPath 加路径参数数组交给 jest（真实路径，各为一个参数；不用位置参数的路径正则——jest 以忽略大小写方式编译它，评审 delta-r1 F3）；一次启动的完整负载（参数中的路径加环境变量中的文件列表）超过上限时执行原测试命令（评审 delta-r1 F5）；INCLUDE 缺省 '*.test.js'、'*.test.ts'、'*.spec.js'、'*.spec.ts'（按项目改）。"
  - "jest 文件内筛选：模板提供一个 jest 测试环境（扩展项目原测试环境，缺省 jest-environment-node，模板常量可改为 jsdom），基类兼容 jest 27（直接导出构造函数）与 jest 28 起（TestEnvironment / default 导出）两种形态（评审 delta-r1 F4）；测试文件头的 @jest-environment 声明在接入时删除或改为指向包装相应基类的模板环境（评审 delta-r1 F1）；在 jest-circus 的 run_start 事件中遍历用例树，按叶用例自己名称中的第一个 OpenLogos 编号筛选，清单外与没有编号的叶用例标记为跳过、整组跳过的分组不运行钩子；只在 OPENLOGOS_SELECTED_TEST_FILES 存在（已收窄）时生效。不用 -t。"
  - "jest 结果上报：沿用 TypeScript reporter 模板（经入口启动时只追加、不清空）。"
  - "Java 编号约定：从测试方法本名提取第一个编号，方法名写下划线形态（如 UT_S01_01_detectProjectName 或 test_UT_S01_01_detectProjectName），编号前不能紧跟字母或数字（testUT_S01_01 不识别，与 select-tests 的下划线规则一致）；提取后把下划线换回连字符；不看类名与 @DisplayName。"
  - "Java reporter：一个 JUnit Platform TestExecutionListener，经 src/test/resources/META-INF/services/org.junit.platform.launcher.TestExecutionListener 注册；成功记 pass，失败记 fail（error），@Disabled 与假设不成立记 skip（detail）；同一编号在一次测试计划中的多次调用（参数化、重复测试）合并为一行，任一次失败即 fail（verify 对同一编号只取最新一行，逐次各写会让后一次的通过掩盖前一次的失败）；测试模板方法容器自身的失败与中止（如 @TestFactory 生成动态用例时抛错）归入该编号（评审 delta-r1 F2）；测试计划开始时清空结果文件，OPENLOGOS_TEST_RESULTS_RESET=1 时只追加；结果路径缺省 logos/resources/verify/test-results.jsonl（相对于项目根，可由环境变量覆盖）。"
  - "Java 文件内筛选（评审 proposal-r1 F2）：一个 JUnit Platform PostDiscoveryFilter，经 META-INF/services/org.junit.platform.launcher.PostDiscoveryFilter 注册；只在 OPENLOGOS_SELECTED_TEST_FILES 存在时生效。按描述符的来源判断而不按「测试 / 容器」类型：来源为方法（MethodSource）的描述符——普通测试方法，以及 @ParameterizedTest、@RepeatedTest、@TestFactory 等在发现阶段表现为容器的测试模板方法——一律按方法本名的编号筛选，清单外与没有编号的排除（模板方法被排除后其调用不会在执行阶段生成）；来源为类（ClassSource，含 @Nested 嵌套类）与引擎根等结构容器放行，由 Platform 自动剪掉其下已无测试的容器。未收窄时不影响任何执行。"
  - "Maven 与 Gradle 入口（评审 proposal-r1 F1、F4）：Node 入口照常调用 select-tests 判定是否收窄（空清单、找不全、命令不可用、过长的处理与 vitest / pytest 一致），但**不向构建工具传类或方法参数**——不用 -Dtest（surefire 中它优先于项目自身的 includes / excludes，会启动 POM 中已排除的类），也不用 Gradle --tests；始终执行项目原测试命令，项目原有的测试发现与排除规则作为上界，收窄时只经环境变量 OPENLOGOS_SELECTED_TEST_FILES 启用 Platform 过滤器，按编号在上界之内筛选。Gradle 入口在收窄与执行原测试命令两个分支都给测试任务加 --rerun（要求 Gradle 7.6 及以上；入口每次都会清空结果文件，而清单经环境变量传入、结果文件不是测试任务的输出，不加时 Gradle 可能判定任务已是最新而跳过执行，留下空结果）；Maven surefire 每次都执行，无需额外参数。"
  - "新增编号：功能规格 §2.122；需求验收条件前缀 AC-TEST-RUNNERS；S13 EX-13.186 起；测试用例 UT-S13-458、ST-S13-94 起；安装态 smoke 自 SMOKE-core-441 起；目标版本 0.16.41（升版前 cli/package.json 应为 0.16.40）。"
  - "验收环境（评审 proposal-r1 F5）：本仓 verify.requirements.commands 登记 java、mvn、gradle，复用既有命令可用性预检，不新增检查脚本；Maven 与 Gradle 端到端用例在一次性项目中以离线优先（本地 Maven 仓库）运行。"
  - "Java 依赖前提（评审 proposal-r1 F3）：监听器与过滤器放在测试源码中，测试编译期就要引用 org.junit.platform.launcher 的类型，因此 junit-platform-launcher 必须在测试编译与运行类路径上都可见——Maven 以 test scope 声明，Gradle 以 testImplementation 声明（不能只用 testRuntimeOnly），版本与项目现有 JUnit 对齐（经 junit-bom）；JUnit 4 项目另加 junit-vintage-engine（运行时即可）。code-implementor 生成文件时一并补齐这些依赖；端到端夹具从「Jupiter 为 testImplementation、launcher 为 testRuntimeOnly」的常规 Gradle 配置起步，只按规范写明的接入步骤补齐依赖与文件。"
  - "Java 验证要点：同一工作区、不清理构建目录，依次以清单 01、02、02 运行 Gradle 入口，每轮读取刚生成的结果文件核对编号与方法体调用次数（F1）；同一类中普通测试 01 与 @RepeatedTest(2) 的 02，分别单选 01 与 02，断言 02 的方法体调用次数依次为 0 与 2（F2）；POM 显式排除一个含清单编号的类，断言该类方法体从未执行（F4）。"
```

## 验收标准
- 自动验收环境要求：`command:java`、`command:mvn`、`command:gradle`（登记到 `verify.requirements.commands`，由既有命令可用性预检判断）
- 平台限定用例：无（Windows 分支同既有入口模板，不在仓库内执行验证，写入已知限制）
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed
shared_change: false
scenarios:
  - id: S13
    reason: 「按清单选测试文件」属于 S13；本提案新增 S13 场景小节与测试用例，并修改 §2.112 的入口模板范围
```

## 变更概述
扩展「按清单选文件的测试入口」：除 vitest、pytest 外，新增 jest 与 Java（JUnit 5、经 Vintage 引擎的 JUnit 4；Maven 与 Gradle）的模板。jest 项目用 Node 入口加一个 jest 测试环境，收窄时只加载选中文件，并在运行前按叶用例自己的名称筛掉清单外用例；结果仍用 TypeScript reporter。Java 项目新增一个 JUnit Platform 结果监听器（写 `test-results.jsonl`）与一个发现后过滤器（按测试方法本名的编号筛选），都经 ServiceLoader 注册，再配 Maven 与 Gradle 两个 Node 入口：入口只判定是否收窄，始终执行项目原测试命令（Gradle 加 `--rerun`），收窄时经环境变量启用过滤器，在项目原有的测试发现与排除规则之内按编号筛选，不向构建工具传类参数。

安全规则与 vitest、pytest 一致：清单为空不启动测试框架；有编号找不到、命令不可用或路径过长时执行原测试命令；reporter 不按清单丢弃结果。`select-tests` 命令代码不变，规范写明 jest 与 Java 的 `--include` 写法与编号命名约定。code-implementor 技能第四步为 jest、Maven、Gradle 项目生成入口，Java 项目同时生成 reporter 与过滤器。

验证：cli 开发依赖加入 jest，本机已装 Gradle；jest、Maven（JUnit 5 与 JUnit 4 经 Vintage）、Gradle 三种入口都在一次性项目中端到端验证，模板代码由测试从规范逐字抽取，保证规范与验证同源。升版 0.16.41 部署到本机 test，安装态 smoke 自 SMOKE-core-441 起。
