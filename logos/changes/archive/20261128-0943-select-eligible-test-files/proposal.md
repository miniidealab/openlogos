# 变更提案：select-eligible-test-files

> module: core | created: 2026-11-28

## 变更原因
来源：Team 需求池 openlogos #9「分层验收降低接入门槛：通用的选文件命令 + 开启与自检命令」的第 1 件事。第 2 件事（`openlogos layered status|enable`）另立提案，不在本提案内。

分层验收（0.16.27 起，功能规格 §2.109）与切片 checkpoint 都把「本次要执行的用例清单」通过环境变量 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 交给项目的测试命令。规范要求测试入口「收到清单就按清单选文件」（`spec/test-results.md`「分层验收 > 测试入口的义务」第 2 条），但没有提供任何现成做法：

- **清单里是用例编号，测试框架只认测试文件。**「用例编号 → 测试文件」这一步由各项目自己写。本仓为此写了 `cli/test/eligible-file-selection.ts`（380 多行，针对 vitest 与本仓目录）；RunLogos 写了三个文件，写死了它自己的目录与结果记录方式。别的项目都拿不走。
- **不做这一步，分层开启后一分钟不省。** 门禁结论仍然正确（集合外的结果不采信），但测试命令照旧执行全量。
- **新项目生成出来就不带收窄。** `spec/test-results.md` 的 reporter 模板和 code-implementor 技能都没有提到这份清单：模板生成的测试入口不选文件，也不在文件内按清单筛选用例，清单外的用例照常执行并上报。后者在 `owned` 范围的切片 checkpoint 里会被判 `result_outside_eligible_scope`（§2.109.8）。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 清单的传递通道已有：`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`（JSON 字符串数组），分层验收、切片 checkpoint、失败复跑共用。本提案不新增变量，不改 verify。
  - 测试目录已有配置：`logos/logos.config.json` 的 `sourceRoots.test`。CLI 目前只在 `status` / `detect` 里原样输出它，没有命令按它找文件；本提案的命令是第一个按它找文件的使用者。
  - 本仓的 `cli/test/eligible-file-selection.ts` 能选文件，但它解析 TypeScript 语法树、只认 vitest 的注册写法，换一种语言或框架就不能用，不能直接提成通用命令。可以复用的是它的两条安全规则：清单中有编号在任何文件里都找不到时不收窄；拿不准时多选不少选。
  - 漏选的后果已有门禁兜住：清单内的用例没有结果时 verify 按未覆盖判 FAIL（§2.109.6：统计与未覆盖以本次执行集合为准）。所以选文件选错只会多跑或误报失败，不会让没跑的用例被当成通过。
- 为什么不能更小：
  - 只写文档、让各项目照着自己实现：现状就是这样，结果是每个项目各写一套。
  - 只出命令、不改模板与技能：新项目生成的测试入口仍然不会调用它。
  - 只选文件、文件内不筛选：选中的文件里往往同时有清单外的用例，它们照常执行并上报，在 `owned` 范围的 checkpoint 里会判失败。
  - 文件内的筛选放在运行之前，不放在 reporter 里（proposal-r1 F1）：reporter 在写结果前按清单丢弃，会把已经执行的用例上报的未知编号、人工用例编号一并丢掉，verify 的 `unknown_test_result_id` / `manual_test_result_id` 检查就收不到它们。运行前筛选有现成手段：vitest 在收集完成后按叶用例名标记不运行（模板提供 runner），pytest 在收集阶段按 reporter 模板的编号提取规则取消选择。reporter 因此不按清单过滤，已执行的用例上报什么，verify 就收到什么。
- 本提案主动砍掉的：
  - **把本仓自己的测试入口换成新命令**：本仓的实现按语法树判断，能处理动态生成的用例名，比按字面量找更准；本仓的测试也不能依赖全局安装的 CLI。保持不动。
  - **理解各测试框架的注册语法**（判断某个文件注册的用例名是否都是字面量）：这正是本仓那 380 行在做的事，无法对所有语言通用。改为按字面量找，并用「找不到就不收窄」和 verify 的未覆盖判定兜底。
  - **由命令直接启动测试框架**（`--exec` 之类）：各项目的测试命令千差万别，命令只输出选中的文件，由测试入口启动测试框架。
  - **显式传入清单的参数**（proposal-r1 F6）：调试与测试给子进程设置 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 即可覆盖合法、非法、缺省、空数组各种输入，与 verify 走同一条通道；不另设参数，也就不需要定义它与环境变量同时出现时谁优先。
  - **让 reporter 按清单过滤结果**：见上一段「文件内的筛选放在运行之前」。reporter 模板只为配合入口改两处（delta-r1 F1、F2）：经入口启动时不再自行清空结果文件；Python 模板从测试函数本名提取编号。
  - **`openlogos layered status|enable`**：#9 的第 2 件事，要动受保护的配置写入方式，评审面不同，另立提案。
  - **verify 检查测试入口是否真的收窄了**：属于第 2 件事里 `status` 要报告的内容。

## 变更类型
需求级（新增一个 CLI 命令与一组验收条件，贯穿需求、功能规格、场景、根规范、技能、测试用例、部署方案与 smoke。不涉及 API / DB，不改 verify 的行为与 JSON 结构）

## 变更范围
> 与 `tasks.md` 的 `[delta]` 目标一一对应。

- 影响的需求文档：`logos/resources/prd/1-product-requirements/core-01-requirements.md`
  - 新增「S13 按清单选测试文件验收补充（select-eligible-test-files）」：场景定义、验收条件（新编号前缀，在 delta 中定稿）、非目标、已知限制。
- 影响的功能规格：`logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md`
  - 新增 §2.112「按清单选测试文件（select-eligible-test-files）」：命令与参数、清单来源（缺省、空清单、非空清单三种情形）、候选文件范围、匹配规则（连字符与下划线两种写法）、不收窄的情形、输出与退出码、与 verify 的关系、已知限制、实现映射。
- 影响的技术架构：无（新增一个只读命令，不新增组件）。
- 影响的业务场景：`logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S13-verify-results.md`
  - 新增「S13 按清单选测试文件（select-eligible-test-files）」：时序、步骤、异常与边界（EX-13.81 起）。
- 影响的根规范：
  - `spec/test-results.md`：「分层验收 > 测试入口的义务」第 2 条补充通用做法；新增「按清单选文件的测试入口」模板（vitest 的 Node 入口脚本、配置函数与 runner，pytest 的入口脚本与 `conftest.py` 收集阶段筛选）：读取命令的 JSON 输出，按完整路径把选中的文件交给测试框架（vitest 经环境变量与配置函数，pytest 经参数），运行前在文件内按叶用例的编号筛选，空清单时不调用命令、不启动测试框架，结果文件由入口在每次框架运行之前清空一次。「AI 生成 reporter 代码模板」中的 reporter 不改；
  - `spec/cli-json-output.md`：新增该命令的 JSON 输出。
- 影响的 Skill：`skills/code-implementor/SKILL.md`——创建共享 reporter 的步骤与交付自检中加入：按模板生成测试入口（调用选文件命令、运行前在文件内按清单筛选、空清单时不启动测试框架），并把 verify 的测试命令指向该入口。
- 影响的测试用例：`logos/resources/test/core-S13-test-cases.md` 新增一节（UT-S13-327 起、ST-S13-59 起）。
- 影响的部署方案：`logos/resources/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` 新增「OpenLogos 0.16.31 本机测试环境发布」。
- 影响的 smoke 用例：`logos/resources/test/smoke/core-smoke-test-cases.md` 新增 0.16.31 安装态 smoke（SMOKE-core-380 起）。
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无（CLI 项目，`skip_phases` 含 api / scenario）
- 影响的代码（merge 后由 slice-planner 划分，这里只列范围）：
  - 新增命令实现与 `cli/src/index.ts` 中的注册、帮助文字（`cli/src/i18n.ts`）；
  - `cli/test/` 下对应测试；`scripts/` 下 0.16.31 的 smoke runner；升版 0.16.31 与 `CHANGELOG.md`；
  - 验收环境要求（proposal-r2 F2）：新增 `scripts/check-pytest-available.mjs`，并在 `logos/logos.config.json` 的 `verify.requirements.checks` 中加入 `pytest-available`；`.github/workflows/ci.yml` 与 `publish.yml` 在执行 `npm test` 之前安装 Python 与 pytest，使 pytest 场景测试在 CI 中同样真实执行；
  - 技能与规范的托管副本（`plugin/skills/`、`logos/skills/`、`logos/spec/` 等）按既有同步机制更新。

## 部署影响
- 是否需要部署：是
- 部署原因：新增的是 CLI 命令，装进本机全局 CLI 后，其他项目的测试入口才能调用；登记表配置了 `proposal_default_env: test`。升版到 0.16.31 以区分新旧安装态
- 影响环境：`test`（登记表 `proposal_default_env`，本机 npm 全局安装态）；不 npm publish、不打 tag
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」：脚本失败时自动回装回滚制品；成功落账后需要回滚时执行 `openlogos deploy --env test --rollback`，回滚目标以执行时 `openlogos env show test` 返回的 `previous_ref` 为准。写提案时观测到 test 的 `current_ref` 为 `fd2b067`（0.16.30），仅为规划时的观测值）
- 是否需要 smoke：是（安装态 smoke 在一次性项目中证明：安装态版本、部署回执与源码候选版本一致且等于 0.16.31；有清单时命令输出恰好覆盖清单的测试文件，同样含该编号的快照与夹具文件不在输出中；没有清单、清单中有找不到的编号时不收窄；空清单时入口不启动测试框架；按模板写的测试入口在 `openlogos verify` 分层收窄时只执行被选中的文件，选中文件里清单外的用例没有启动，路径含空格的测试文件照常执行）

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
    reason: 命令只读，不写任何文件；不改结果文件、验收历史与标记的格式
  compatibility:
    status: none
    reason: 新增命令，不改既有命令、参数、JSON 字段与原因代码；verify 的行为不变。reporter 模板改两处（经入口启动时只追加、不清空；Python 模板从测试函数本名提取编号），没有入口时的清空行为不变；模板的改动与新增的测试入口模板只影响此后新生成的项目，已有项目的测试入口不会被改写；模板在没有清单时执行原测试命令，行为与现在相同
  security_privacy:
    status: none
    reason: 只读取项目测试目录下候选测试文件的内容做字面量匹配，输出文件路径；不联网、不外传
  public_release:
    status: none
    reason: 只部署到本机 test 环境，不 npm publish、不打 tag
  external_commitment:
    status: none
    reason: 新增的命令名与参数在公开发布前都可以调整；本提案不公开发布
decisions:
  - id: C01
    category: deployment
    source: policy
    question: 本提案是否部署、部署到哪个环境、怎么部署、怎么回滚、以什么为 smoke 证据
    choice: 部署到 test（登记表 proposal_default_env）；部署方式为登记表 test.deploy（mode script，scripts/deploy-local.mjs），提案通道执行 openlogos deploy --env test；回滚按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」——脚本失败时以本次回执记录的部署前安装态为准，成功落账后显式回滚以执行时 env show test 的 previous_ref 为准（规划时观测到 test 的 current_ref 为 fd2b067，即 0.16.30，仅为观测值）；smoke 证据为 logos.config.json 的 smoke.command（node scripts/run-smoke.js）经 openlogos smoke --env test 的实际运行结果
    reason: env list 的 proposal_default_env 为 test，test 的 deploy_mode 为 script、current_ref 非空；已合并部署方案有通用章节；新增的 CLI 命令需要装进全局才能被其他项目使用
    scope: "[deploy] 段、部署方案与 smoke 用例 delta、升版 0.16.31；不含 npm publish / tag"
    rejected: 不部署——其他项目的测试入口调用不到这个命令
unresolved: []
defaults:
  - "拆分：需求 #9 的两件事分成两个提案，本提案只做选文件命令与模板；`openlogos layered status|enable` 另立提案。起草时按「两件事互相独立、评审面不同」给出，请在批准方案时确认。"
  - "命令名：`openlogos select-tests`。起草时拟定，批准方案时可以改名（例如并入后续的 `openlogos layered` 命令族）；公开发布前改名没有兼容代价。"
  - "清单来源（proposal-r1 F3、F6）：只读取环境变量 OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS，不提供显式传入清单的参数；调试与测试给子进程设置同一变量。分三种情形：① 没有清单——变量未设置、空串、非法 JSON、不是数组、含非字符串元素，命令不收窄，入口执行原测试命令；② 空清单——变量是合法的空数组（例如首个切片只拥有 SMOKE 用例、项目另有基线 UT 时 owned 范围的执行集合为空），表示本轮要执行零条，命令报告已收窄且文件列表为空，入口不启动测试框架，按 spec/test-results.md「清空策略」把结果文件清空为零行后以 0 退出；③ 非空清单——按下面的规则选文件。"
  - "候选文件范围（proposal-r1 F4）：先限定可运行的测试文件，再在其中查找编号。目录取 logos/logos.config.json 的 sourceRoots.test（相对项目根，递归），跳过 node_modules、.git 等依赖与版本库目录，不跟随符号链接；文件由必填参数 --include <glob>（可重复，例如 *.test.ts、test_*.py）限定，--exclude <glob>（可重复）排除项目按文件名区分的人工用例文件（如 *.manual.test.ts，对应 spec/test-results.md「人工用例不得被测试入口启动」）。快照、夹具、数据文件不符合 --include，即使内容里有编号也不会被选中。没有给 --include、没有配置 sourceRoots.test 或目录都不存在时，候选范围无法确定，不收窄。入口原有的人工用例排除方式（框架配置里的 exclude、pytest 的 -m \"not manual\" 等）保持不变。"
  - "匹配规则（proposal-r1 F2）：对清单内每个编号查找两种写法。① 原样（连字符，如 UT-S01-01）：前后不紧挨字母、数字、下划线或连字符，避免 UT-S13-1 命中 UT-S13-12。② 下划线写法（把连字符换成下划线，如 UT_S01_01）：对应 spec/test-results.md 中 Python 的命名约定 test_UT_S01_01_detect_project_name 与 reporter 模板的提取、归一化规则；前面不紧挨字母或数字（允许下划线），后面不紧挨数字（允许下划线与字母）。候选文件内容中出现任一种写法即选中该文件。下划线写法可能多选（例如后面还接着一段数字的函数名），多选的文件里清单外的用例在运行前被筛掉，不影响结果。不解析任何语言的语法，不要求为了能被找到而在测试文件里另写编号注释。"
  - "不收窄的情形（退出码 0、标准错误写明原因、JSON 中给出原因）：没有清单；清单中有任何一个编号在全部候选文件里都找不到；候选范围无法确定；候选文件有读不出的。不收窄时入口执行原测试命令，所以这些情形都是多跑而不是少跑。空清单不属于不收窄。"
  - "输出与入口接线（proposal-r1 F5）：--format json 输出是否收窄、不收窄的原因、文件路径数组（相对于执行命令时的当前目录，升序）、清单内的编号、找不到的编号。模板中的测试入口只读取 JSON，把路径数组逐项作为测试进程的参数（参数数组，不经 shell 拼接），含空格的路径保持为一个参数。缺省的文本输出每行一个路径，只供人查看；规格与模板写明不要用未加引号的 $(...) 把它接到命令行上，那样会拆开含空格的路径。入口是 Node 或 Python 脚本，不依赖 shell 的命令替换，Windows 上写法相同。"
  - "文件内筛选（proposal-r1 F1）：选中的文件里清单外的用例在运行前筛掉，不启动。vitest：模板的 runner 在收集完成后、运行之前按叶用例自己的名称筛选（见下文 delta-r2 的修正）。pytest：模板的 conftest.py 在收集阶段用 reporter 模板已有的编号提取规则取出每个用例的编号，取消选择不在清单内的用例。没有清单时两者都不筛选。reporter 不按清单丢弃结果：已执行的用例上报了未知编号或人工用例编号时，verify 照旧判 unknown_test_result_id / manual_test_result_id。"
  - "执行位置：测试命令常在子目录里执行（如 `cd cli && npm test`）。本命令从当前目录向上查找 logos/logos.config.json 来确定项目根，不要求在项目根执行；其他命令的既有要求不变。"
  - "已知限制（写入规格）：① 用例编号是运行时拼出来的（源码里两种写法的完整字面量都没有）时，该编号找不到，整体不收窄；② 某个编号的字面量只出现在不注册它的候选测试文件里（如注释、共享清单），而真正注册它的文件里没有字面量时，该用例不会被执行，verify 按未覆盖判 FAIL——不会误判通过，处理办法是在注册它的文件里写出完整编号；③ 文件内筛选依赖用例名（或 pytest 的函数名）里带编号：名称里不带编号、在测试体内自行上报编号的用例，有清单时不会被启动，其编号在清单内时 verify 按未覆盖判 FAIL，处理办法是把编号写进用例名；④ 选中文件的模块级代码（导入、全局准备）仍会执行，它失败并使测试命令非零退出时，门禁照旧为 pre_run_failed（§2.109.8 既有规则）。"
  - "reporter 不按清单过滤结果（proposal-r1 F1）。新增测试入口模板：vitest 为 Node 入口脚本加配置函数与 runner，pytest 为入口脚本加 conftest.py 的收集阶段筛选；两者都按上面的清单来源、输出与入口接线、文件内筛选执行。"
  - "delta 评审后的五处修正（delta-r1 F1～F5）：① pytest 的筛选与上报都只从测试函数本名提取编号，文件名、类名里的编号不算，为此修改 Python reporter 模板；② 结果文件由入口在每次框架运行之前清空一次并设置 OPENLOGOS_TEST_RESULTS_RESET=1，reporter 模板见到它只追加——框架按文件隔离执行时各文件的 reporter 各自清空会互相抹掉结果，为此修改 TypeScript 与 Python reporter 模板的清空逻辑；③ vitest 的位置参数是子串过滤，选中的文件改经环境变量 OPENLOGOS_SELECTED_TEST_FILES 与配置片段用作 test.include，在收集阶段按完整路径限定；④ vitest / jest 的用例名过滤作用在含分组名的完整名称上，过滤表达式要求清单内的编号是完整名称中的最后一个编号；⑤ 入口自己解析清单，空数组在调用选文件命令之前处理，命令不可用时照样执行零条。这两个环境变量只在入口与它启动的测试进程之间使用，verify 与测试命令之间仍只有 OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS。其中 ③ 的「配置片段只换 test.include」与 ④ 的「最后一个编号」已被下一条取代。"
  - "delta 第二轮评审后的修正（delta-r2 F3、F4）：① vitest 的文件限定由只换 test.include 改为经配置函数同时约束 include、includeSource 与 dir——include 按 vitest 实际收集目录换算，includeSource 在收窄时置空；② vitest 的文件内筛选不再用 -t（它作用在含分组名的完整名称上），改由模板的 runner 在收集完成后按叶用例自己名称中的第一个编号筛选，编号语法取 OpenLogos 既有的 UT/ST 语法，多段编号与无编号的用例都按自己的名称判断；③ 模板范围收窄为 vitest 与 pytest，不再给出 jest 的写法：jest 的用例名过滤有同样的问题，按叶用例筛选需要另一套接法，本仓没有执行验证它的条件。jest 项目保留原测试命令或直接调用命令自行编写入口。起草时写的是 vitest / jest / pytest，这是范围上的收窄，请在复核时确认。"
  - "delta 第三轮评审后的修正（delta-r3 F3、F4）：① vitest 配置函数对三条收集途径（include、includeSource、typecheck.include）各自取原范围与选中文件的交集，取代上一条的「includeSource 置空」；开启类型测试时未被选中的类型测试文件不再被调度。匹配使用 vitest 自己的 glob 实现。② 模板的 vitest runner 不再调用父类不存在的 onCollected，配置函数与 runner 原文以 TypeScript strict 类型检查没有诊断，并由场景测试核对。"
  - "delta 第四轮评审后的修正（delta-r4 F3）：vitest 配置函数求「原来的范围」时不再用「路径匹配模式列表中任一项」判断，改为用 vitest 发现测试文件的同一个实现（tinyglobby）、同一个收集目录与选项实际枚举，再与选中文件取交集。模式列表里以 ! 开头的排除项与 exclude 因此与 vitest 的效果一致；每条收集途径收窄后的文件集合都是它原集合的子集。"
  - "pytest 场景的验收环境（proposal-r2 F2）：pytest 入口与 conftest.py 收集阶段筛选的场景测试真实启动 pytest，加载 spec/test-results.md 的 Python reporter 模板原文，核对执行哨兵与结果文件里的连字符编号；不用 Node 模拟 pytest 的收集或上报，pytest 不可用时也不写 skip 绕过。为此声明 check:pytest-available（见「验收标准」）。安装态 smoke 只用 Node 的测试入口模板，不要求目标环境有 pytest。"
  - "本仓自己的测试入口（cli/vitest.config.ts 与 cli/test/eligible-file-selection.ts）不改。"
  - "新增编号：功能规格 §2.112、EX-13.81、UT-S13-327、ST-S13-59、SMOKE-core-380 起，需求验收条件使用新前缀；具体条数与前缀在 delta 中定稿。"
  - "目标版本固定为 0.16.31，分两个时点检查：① 升版之前——cli/package.json 应为 0.16.30 且 registry 中不存在 0.16.31，任一不符即停下，不升版、不自行改取其他版本，交回用户决定；② 部署时——源码版本、候选包、部署回执与全局安装态都应为 0.16.31，任一不符即视为部署不符合方案。"
```

## 验收标准
- 自动验收环境要求：`check:pytest-available` — pytest 入口的场景测试（按现行 Python 模板命名的两个文件只请求一个编号）要真实执行 pytest 的收集与 reporter 钩子，不以 Node 模拟结果代替（proposal-r2 F2）。检查命令为只读的 Node 脚本 `node scripts/check-pytest-available.mjs`：用与该场景测试相同的方式定位 Python 解释器（依次尝试 `python3`、`python`），执行 `<解释器> -m pytest --version`，退出码为 0 即通过；不限平台，不创建、不修改文件。由本提案 `[code]` 任务写入本仓 `logos/logos.config.json` 的 `verify.requirements.checks`，verify 按 `spec/test-results.md`「写入责任」「执行顺序」对账并预检，缺 pytest 时判 `verify_env_not_ready`，不会把没跑的场景当成通过。其余用例在一次性目录中自建项目与测试文件，只需要 node 与本仓已构建的 CLI。写提案时观测到本机 `python3 -m pytest --version` 失败（未安装 pytest），verify 之前需要先在本机装好 pytest；安装方式由用户决定，本提案不代为安装
- 平台限定用例：无
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 本次是否涉及共享代码、配置或依赖
scenarios:                   # 每项 { id: "S08", reason: "<为什么受波及>" }
  - id: S08
    reason: 修改 skills/code-implementor/SKILL.md 与 spec/test-results.md，sync 场景负责把它们部署为各宿主的托管副本并校验副本与根文件一致
```

## 变更概述
新增只读命令 `openlogos select-tests`：读取 verify 注入的用例清单（`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`），在 `sourceRoots.test` 下由 `--include` 限定的测试文件中，按用例编号的完整字面量（连字符写法，或 Python 命名约定的下划线写法）找出要执行的文件，以 JSON 给出路径数组。项目的测试入口读取 JSON，把路径逐项作为测试进程的参数，并在运行前按清单筛掉选中文件里清单外的用例，分层验收和切片 checkpoint 就只执行相关的用例。没有清单、清单中有找不到的编号、候选范围无法确定时不收窄，入口执行原测试命令——只会多跑，不会少跑；漏选的用例由 verify 既有的未覆盖判定兜住。清单是合法的空数组时表示本轮执行零条，入口不启动测试框架。

同时在 `spec/test-results.md` 新增测试入口模板、修改 code-implementor 技能：新项目生成的测试入口自带对该命令的调用与运行前筛选。verify 本身、本仓自己的测试入口都不改；reporter 不按清单过滤：已执行的用例上报什么，verify 就收到什么，既有的账本检查照常生效。reporter 模板只为配合入口改两处：经入口启动时不清空结果文件，Python 模板从测试函数本名提取编号。

随本提案升版 0.16.31 并部署到本机 test 环境，安装态 smoke 证明命令的输出、不收窄与空清单的情形，以及按模板写的测试入口在分层收窄时确实只执行被选中文件里清单内的用例。需求 #9 的第 2 件事（`openlogos layered status|enable`）另立提案。
