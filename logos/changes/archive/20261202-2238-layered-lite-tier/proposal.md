# 变更提案：layered-lite-tier

> 来源需求：openlogos #15 v0

> module: core | created: 2026-12-03

## 变更原因
来源：Team 需求池 openlogos #15「verify 简易分层验收：提案验收只跑受影响用例，全量回归移到发布前」。2026-12-02 用户转达 WorkBuddy + OpenLogos 用户的总结会反馈：「对项目做一些功能修改的时候，依据 Openlogos 的流程，会把全部的测试用例都跑一次，大家觉得这样会消耗比较多的 token」。用户补充：token 与时间都是成本，两者都要考虑。

**现象。** 这些用户目前都没有开启分层验收，每个提案的验收都是全量。0.16.27 起的分层验收（功能规格 §2.109）本来就是为此设计的，但对他们几乎用不上：
- **默认关闭。** `verify.layered.enabled` 缺省为 `false`。
- **声明一缺就退回全量。** 提案的「受影响场景」段缺失、仍为 `pending`、写成 `unknown` 或引用了不存在的场景时，范围扩大到「按模块」（§2.109.7 第 2 级）；单模块项目或没有声明模块 `paths` 的项目按模块就是全量（`module_scope_unavailable`）。这类用户的项目大多只有一个 `core` 模块，声明只要没填成 `assessed` 就等于全量。
- **集合为空时没有兜底。** 声明可用、`scenarios: []`、没有 delta 触及的场景、没有本提案用例也没有主链路时，三层集合为空。当前代码（`cli/src/lib/layered-verify.ts` `computeLayeredPlan`）照常返回空集合，不判失败。
- **agent 还会自己跑全量。** `skills/code-implementor/SKILL.md` 的交付前自测只在切片 `owned` 范围下收窄；与分层开关无关，开了分层 agent 仍会在会话里自跑基线回归。
- **没有人提醒全量回归。** 提案级报告只有一句「提案级通过不等于可以发布」，看不出离上一次全量通过已经积累了多少未回归的提案。

**用户 2026-12-02 定下的方向。** 在现有分层验收上增加一个「简易档」：提案验收只跑受影响的用例，全量回归移到发布前。具体要求见需求 #15 正文与本提案「决策澄清」。jest 与 JUnit（Maven / Gradle）的测试入口适配是另外两条需求（#16、#17），不在本提案内。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - **三层集合计算**（`cli/src/lib/layered-verify.ts` `computeLayeredPlan`，§2.109.5～§2.109.7）：本提案用例 C、受影响场景 AS（声明 / delta 触及 / 共享路径覆盖三种来源）、主链路 MP 已经算好，verify 与切片状态派生共用。简易档只改其中两处：声明导致的第 2 级扩大不再生效；可选只取 C。第 1 级（没有活跃提案、提案起点不可用、`shared_change: true`）原样保留。不另写一套集合计算。
  - **收窄通道**（`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`）与集合外结果的处理（§2.109.8）：原样复用，不新增 runner 约定。
  - **执行前判 FAIL 的出口**（`main_path_invalid` / `main_path_over_limit`，§2.109.10：不执行预跑命令、`result_source: "none"`）：空集合判 FAIL 走同一出口与同一优先级位置。
  - **开关命令与保护**（`openlogos layered enable|disable`，§2.113；guard 受限命令 `layered-enable` / `layered-disable`，`spec/pretooluse-guard.md`「分层验收开关命令受限」）：简易档作为 `enable` 的参数，沿用同一受限类别、同一宿主原生审批、同一托管资产检查，不新增命令与类别。
  - **测试入口接入与诊断**（`openlogos select-tests`、`spec/test-results.md`「按清单选文件的测试入口」的入口模板、`layered status` 对入口是否收窄的判读，§2.112、§2.113.5）：存量项目开启简易档后要真正省时，靠的是这套既有接入步骤，本提案不新增接入机制，只把它写进存量项目的验收路径。
  - **切片的当前可执行集合**（`cli/src/lib/test-slice-manifest.ts` 的 `eligible` 与 `pending`）：交付前自测的清单取自这份既有计算，不另算。
  - **验收历史**（§2.104、§2.113.5）：中央索引 `logos/resources/verify/history/` 已记录每次运行的级别（`level`）、提案 slug、门禁结论、时间、提交号与平台，且随仓库入库；发布级查询（`verify --release --check`）已按具体提交与平台判断证据。「当前代码线上有几个提案还没有被发布级通过覆盖」直接从中读出，不另建账本。
  - **发布级验收与发布门禁**（`verify --release`、`require_release_pass`，§2.109.11、§2.116）：全量回归与硬约束都用现有能力，简易档只加提醒。
- 为什么不能更小：
  - 只改缺省值（把 `enabled` 缺省改成 `true`）：声明缺失仍退回全量，单模块项目一分钟不省；还会让所有项目在不知情时缩小验收范围。
  - 只放宽第 2 级扩大、不做空集合 FAIL：放宽后空集合更容易出现（声明随手写 `scenarios: []`），没有用例也能通过，等于没有验收。
  - 只改 CLI、不改 code-implementor：verify 省下的时间会被 agent 交付前自跑的全量抵掉，客户最在意的 token 照旧消耗。
  - 不做全量回归提醒：提案验收变窄以后，「发布前自己验收」全靠自觉，最容易被遗忘。
- 本提案主动砍掉的：
  - **jest、JUnit（Maven / Gradle）测试入口适配**：另立需求 #16、#17（用户 2026-12-02 同意拆分）。本提案对 vitest / pytest 项目已能生效。
  - **把提醒做成门禁**：默认只提醒不拦截；需要硬约束的项目沿用现有 `require_release_pass`。
  - **简易档下的「只跑本提案用例」同时带上主链路或声明场景**：用户要求的就是「只跑本提案用例」，开了它集合即为 C。
  - **自动推断代码文件到场景的映射**：沿用 layered-verification C01 的裁定，不做。
  - **smoke 分层**：冒烟仍按现有规则执行。
  - **改动缺省值**：`enabled` 仍缺省 `false`，`tier` 缺省 `full`，未开启或用完整档的项目行为不变。

## 变更类型
需求级（新增用户可见的配置与命令参数「分层验收简易档」、新的门禁原因「集合为空」与全量回归提醒；贯穿需求、功能规格、架构、场景、根规范、配置 schema、技能、生成指令、guard 提示、测试用例、部署方案与 smoke。不涉及 API / DB）

## 变更范围
> 与 `tasks.md` 的 `[delta]` 目标一一对应。

- 影响的需求文档：`core-01-requirements.md` 新增「verify 分层验收简易档需求（layered-lite-tier）」，验收条件 AC-LAYERED-LITE-01 起。
- 影响的功能规格：`core-01-feature-specs.md`
  - 新增 §2.118「分层验收简易档与全量回归提醒」；
  - 修改 §2.109.2（`verify.layered` 新增 `tier`、`proposal_only`）、§2.109.7（扩大规则按档位区分）、§2.109.10（新增执行前门禁原因 `layered_set_empty`）；
  - 修改 §2.113.1、§2.113.6（`enable` 新增 `--lite`、`--proposal-only`；开启前自检按目标档位判断主链路两项）、§2.113.2（status 报告档位、全量回归提醒与只读的「本次验收集合预览」`plan`）。
- 影响的技术架构：`core-01-architecture-overview.md` 第六十节新增「60.8 简易档」。
- 影响的业务场景：
  - `core-S13-verify-results.md`：新增「S13 分层验收简易档：提案级集合、空集合与全量回归提醒」；
  - `core-S09-change-management.md`：修改分层验收开关一节（`enable --lite` / `--proposal-only` 与 guard 提示）；
  - `core-S11-status.md`：新增「S11 status 的全量回归提醒」。
- 影响的 API：无（`core` 模块 `skip_phases` 含 `api`）
- 影响的 DB 表：无（`skip_phases` 含 `database`）
- 影响的编排测试：无（同上，无 API）
- 影响的方法论规范：
  - `spec/test-results.md`：「分层验收（layered-verification）」新增简易档小节；「分层验收的开启与自检」补充 `--lite`；
  - `spec/cli-json-output.md`：verify `data.layers` 新增 `tier`、`release_debt`；`gate.reason` 新增 `layered_set_empty`；`layered status` 与 `status` 新增对应字段，`layered status` 另新增只读的 `plan`（本次验收集合预览）；`layered enable` 新参数；
  - `spec/pretooluse-guard.md`：「分层验收开关命令受限」的确认提示按档位区分；
  - `spec/agents-md.md`：「分层验收开关的生成指令」补充简易档命令；
  - `spec/logos.config.schema.json`（属 `[code]`，随规格列出）：`verify.layered.tier`、`verify.layered.proposal_only`。
- 影响的技能：`skills/code-implementor/SKILL.md`（分层开启时交付前自测不跑全量；清单从只读的 `openlogos layered status --format json` 取得，不为取清单运行 `openlogos verify`）。
- 影响的测试规格：`core-S13-test-cases.md`、`core-S09-test-cases.md`、`core-S11-test-cases.md` 追加用例（编号在 delta 阶段按各文档现有最大号续编）。
- 影响的部署方案与 smoke：`core-01-deployment-plan.md` 新增「OpenLogos 0.16.37 本机测试环境发布（layered-lite-tier）」；`core-smoke-test-cases.md` 追加安装态 smoke。
- 影响的代码：
  - `cli/src/lib/verify-config.ts`、`spec/logos.config.schema.json`：新字段读取与校验；
  - `cli/src/lib/layered-verify.ts`：按档位的集合与扩大规则、空集合判定、报告标签；
  - `cli/src/commands/verify.ts`：`layered_set_empty` 出口、`layers.tier`、`release_debt`、报告；
  - `cli/src/lib/verification-history.ts`：`layers` 摘要记录档位；读取全量回归提醒；
  - `cli/src/commands/layered.ts`、`cli/src/lib/layered-check.ts`：`enable --lite [--proposal-only]`、按目标档位的开启前自检、status 档位、提醒与只读的集合预览 `plan`；
  - `cli/src/commands/status.ts`：全量回归提醒；
  - `plugin/bin/guard-check` 及各宿主 guard 副本：确认提示按档位区分；
  - 生成指令模板、`cli/src/i18n.ts`、技能插件副本；
  - 升版 0.16.37、CHANGELOG、安装态 smoke runner。

## 部署影响
- 是否需要部署：是
- 部署原因：verify、layered、status 与 guard 都是 CLI / 插件产品代码，只有装进本机全局 CLI，用全局 CLI 推进的项目才能用上；登记表配置了 `proposal_default_env: test`。升版到 0.16.37 以区分新旧安装态
- 影响环境：`test`（登记表 `proposal_default_env`，本机 npm 全局安装态）；不 npm publish、不打 tag、不 push
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」：脚本失败时自动回装回滚制品；成功落账后 `openlogos deploy --env test --rollback` 回到 test 当前版本，规划时观测为提交 `18fcf043` 的安装态 0.16.36）
- 是否需要 smoke：是（安装态 smoke 在一次性项目中证明：
  - 未开启分层、或开启完整档时，验收范围与 0.16.36 一致；
  - `layered enable --lite` 后，声明缺失的单模块项目只执行本提案用例与 delta 改到场景的用例，不退回全量；提案起点不可用的同一项目仍为全量；
  - 存量项目路径：从测试命令直接是 `vitest run`、没有接入选文件入口的一次性项目出发，开启简易档后先观测到「门禁结论正确但全部测试文件都被启动」，`layered status` 报告入口未收窄；按 `spec/test-results.md` 的入口模板与 vitest 配置接法接入后再验收，以**每个测试文件各自留下的执行记录**证明只有被选中的用例被启动，`layered status` 报告入口已收窄（不以门禁 PASS 或报告里的 ID 数作为节省的证据）；
  - 交付前自测：`layered status --format json` 的 `plan` 与随后正式 verify 的集合一致，读取它不新增验收历史与切片 checkpoint；
  - 主链路小节超限的项目：`enable --lite --proposal-only` 可以开启，改回带主链路的档位时被拒绝并提示修复；
  - `--proposal-only` 时只执行本提案用例；
  - 集合为空时判 FAIL、不执行预跑命令；
  - 报告与 `status` 给出档位，以及当前代码线、当前平台上「还没有被发布级通过覆盖的提案数」及其依据的发布级提交。）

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
    reason: 验收历史与 JSON 输出只新增可选字段，旧记录原样有效；配置只新增可选字段，不迁移、不改写既有文件
  compatibility:
    status: required
    reason: 「集合为空判 FAIL」同时作用于已开启的完整档，会让当前可能以空集合通过的提案改判 FAIL，属门禁结论变化，已由用户决定（C06：两个档位都适用）；简易档本身为新增可选档位，未开启分层时行为不变
  security_privacy:
    status: none
    reason: 简易档沿用分层开关的受限命令、宿主原生审批与托管资产检查，不新增写入路径，不放宽 guard；只是确认提示文字按档位区分
  public_release:
    status: none
    reason: 只部署到本机 test 环境，不 npm publish、不打 tag；面向 WorkBuddy 用户的公开发布另行决定
  external_commitment:
    status: none
    reason: 只新增可选配置、命令参数与 JSON 可选字段，不改既有字段语义
decisions:
  - id: C01
    category: product
    source: user
    question: 怎样降低小改动验收的 token 与时间消耗
    choice: "在现有分层验收上增加「简易档」（项目级配置 verify.layered.tier: lite），不另起一套机制：提案级验收集合 = 本提案用例 ∪ 已识别受影响场景（声明 / delta 触及 / 共享路径覆盖）的自动化用例 ∪ 主链路（有就带上，不强制）；声明缺失、invalid、unknown、scenario_unknown 时不扩大到按模块或全量；声明 shared_change: true、没有活跃提案与提案起点不可用（不是 git 仓库、guard 缺 baseRef、baseRef 不可达、差异计算失败）时仍为全量；全量回归移到发布前，用现有 verify --release。开关沿用 layered enable 的受限命令与保护，WorkBuddy 等宿主中 AI 不自行开启。"
    reason: "用户 2026-12-02 原话：「我们是不是可以在openlogos提供一个简易模式,决定是否在验收的时候仅运行收影响的用例,其他都不验收,最后发布的时候再自己验收」；用户确认需求 #15 正文（R1～R3、R6）"
    scope: "功能规格 §2.109.2、§2.109.7、§2.113、新增 §2.118；cli/src/lib/layered-verify.ts、verify-config.ts、commands/layered.ts"
    rejected: "另起一套「简易模式」——两份集合口径要维护、必然漂移；把 enabled 缺省改为 true——单模块项目声明缺失仍是全量，且会让项目在不知情时缩小范围"
  - id: C02
    category: product
    source: user
    question: 简易档是否提供「只跑本提案用例」
    choice: "新增配置 verify.layered.proposal_only（布尔，缺省 false，只在 tier 为 lite 时生效）；开启后提案级集合只含本提案用例 C，不带受影响场景与主链路；经 layered enable --lite --proposal-only 写入"
    reason: "用户 2026-12-02 原话：「增加一个是否只跑本提案用例的配置项」；用户确认需求 #15 R2"
    scope: "§2.109.2、§2.118；verify-config.ts、layered-verify.ts、commands/layered.ts"
    rejected: "缺省就只跑本提案用例——改坏同场景旧行为要到发布才发现；不提供该项——大场景下简易档仍省不了多少时间"
  - id: C03
    category: acceptance
    source: user
    question: 算出的验收集合为空时怎么处理
    choice: "判 FAIL，门禁原因 layered_set_empty：在执行任何预跑命令之前判定（result_source none），报告写明原因并提示补充或修改用例、或在「受影响场景」段声明场景"
    reason: "用户 2026-12-02 原话：「空集合不能算过,必须有用例」；与方法论「所有代码变更都要有对应测试」一致"
    scope: "§2.109.10、§2.118；layered-verify.ts、commands/verify.ts、spec/cli-json-output.md gate.reason"
    rejected: "空集合时回退到按模块或全量——用户明确要求必须有用例，回退会掩盖缺测试"
  - id: C04
    category: product
    source: user
    question: 本提案的范围边界
    choice: "本提案只做简易档本身（#15：开关、集合、不扩大、空集合 FAIL、agent 自测口径、全量回归提醒）；jest 适配（#16）与 JUnit 4/5 + Maven/Gradle 适配（#17）另立提案"
    reason: "用户 2026-12-02 原话：「同意拆分方案,并且都录入需求池」「帮我把第一条立案吧」"
    scope: "本提案；#16、#17 不在内"
    rejected: "三项合一个提案——jest 与 Java 的 reporter / 入口与集合规则评审面不同，合在一起拖慢可先交付给 vitest/pytest 项目的部分"
  - id: C05
    category: deployment
    source: policy
    question: 本提案是否部署、部署到哪个环境、怎么部署、怎么回滚、以什么为 smoke 证据
    choice: "部署到 test（登记表 proposal_default_env）；部署方式为登记表 test.deploy（mode script，scripts/deploy-local.mjs），提案通道执行 openlogos deploy --env test；回滚按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」——脚本失败时以本次回执记录的部署前安装态为准，成功落账后显式回滚以执行时 env show test 的 previous_ref 为准（规划时观测到 test 的 current_ref 为 18fcf043，即 0.16.36，仅为观测值）；smoke 证据为 logos.config.json 的 smoke.command（node scripts/run-smoke.js）经 openlogos smoke --env test 的实际运行结果"
    reason: "env list 的 proposal_default_env 为 test；test 环境 deploy_mode 为 script 且 current_ref 非空；verify、layered、status 与 guard 都在全局 CLI 与插件中"
    scope: "[deploy] 段、部署方案与 smoke 用例 delta、升版 0.16.37；不含 npm publish / tag"
    rejected: "不部署——用全局 CLI 推进的项目用不上"
  - id: C06
    category: compatibility
    source: user
    question: 「集合为空判 FAIL」只作用于简易档，还是同时作用于已开启的完整档
    choice: "两个档位都适用：分层开启（tier 为 lite 或 full）、未扩大到全量且提案集合 P 为空时，verify 在执行预跑命令之前以 layered_set_empty 判 FAIL；扩大到全量与分层未开启时不适用"
    reason: "用户 2026-12-03 原话：「两个档位都适用」；完整档的空集合同样意味着没有任何用例验收这次改动"
    scope: "§2.109.10、§2.118；layered-verify.ts、commands/verify.ts；已开启完整档的项目（本仓、RunLogos）在空集合时改判 FAIL"
    rejected: "只作用于简易档——完整档保留空集合可通过的缺口"
unresolved: []
defaults:
  - "提案起点不可用（不是 git 仓库、guard 缺 baseRef、baseRef 不可达、差异计算失败）时，简易档与完整档一样保持现行 base_ref_unavailable → 全量，proposal_only 也不例外：起点不可用时算不出改动文件，共享路径改动无从识别；而非 git 项目又无法执行 verify --release（RELEASE_VERIFY_NOT_GIT），没有补跑全量回归的途径。简易档放宽的只有声明导致的第 2 级扩大（proposal-r1 F1）。"
  - "简易档下声明不可用（missing / invalid / unknown / scenario_unknown）不扩大，但 layers.declaration 照常给出状态，并在 warnings 中提示「声明不可用，本次只按本提案用例与 delta 触及场景验收」；声明中结构合法的已识别场景照常计入（§2.109.4 的「只扩大不缩小」读取规则不变）。"
  - "主链路小节在简易档下有就带上；小节写错或超过上限仍按 §2.109.10 判 FAIL（写了就要写对），开启 proposal_only 时主链路不进集合，也不因主链路问题判 FAIL。"
  - "开启前自检按目标档位判断（proposal-r1 F4）：layered enable 以本次请求写入的档位（tier 与 proposal_only）判断 main_path_invalid / main_path_over_limit 是否为阻塞项——目标为 lite 且 proposal_only 时这两项降为提示（notice），不拒绝开启；目标为 full 或不带 proposal_only 的 lite 时仍为阻塞项（LAYERED_NOT_READY）。已是 lite + proposal_only 的项目改回带主链路的档位时同样先过这两项检查。layered status 按配置中的实际档位给出这两项的级别。配置结构类阻塞项与开关保护检查不随档位变化。"
  - "layered enable 不带参数时写 enabled: true、tier: full，并移除 proposal_only；--proposal-only 只能与 --lite 同用，单独出现按用法错误处理；disable 只写 enabled: false，保留 tier 与 proposal_only。"
  - "切片 checkpoint：baseline 范围的基线部分按简易档的 A 与 MP 计算（proposal_only 时基线部分为空，只验收 owned）；owned 范围不变。"
  - "全量回归提醒 release_debt 针对「当前 HEAD 所在代码线 + 当前平台」，按提交覆盖关系计算，不按全仓时间（proposal-r1 F5）。依据记录 R：中央索引中 level 为 release、门禁 PASS、平台等于当前平台、且提交等于当前 HEAD 或是其祖先的记录里最新的一条。对每个有过提案级门禁 PASS 的提案 slug，先筛出当前代码线上的提案级 PASS 记录（提交等于当前 HEAD 或是其祖先），再从中取最近一次记为 r（proposal-r2 F5：先筛后选，另一分支上同一 slug 较晚的记录不参与选择，不能挤掉当前代码线上的欠账）；一条当前代码线上的记录都没有（各记录的提交号为空、本地没有该对象，或都不是 HEAD 的祖先）时，该提案才计入 unattributed、不计入欠账；r 的提交等于 R 的提交或是其祖先时算已覆盖，唯一例外是 r 运行时工作区有未提交改动且提交号与 R 相同（R 要求干净工作区，那次改动不在 R 内），算未覆盖；其余算未覆盖。输出 count（未覆盖的提案数）、slugs、unattributed、依据的 release_commit 与 platform。没有符合条件的 R 时 release_commit 为 null，当前代码线上的提案全部算未覆盖，并提示「当前代码线在本平台尚无发布级通过记录」；不是 git 仓库或祖先关系无法计算时整项为 null 并写明原因。分层开启（任一档位）时在 verify 报告、verify JSON、layered status 与 status 中给出；只提醒，不改变门禁结论与退出码。"
  - "验收报告与验收历史的 layers 摘要记录档位（tier），报告级别标签为「提案级（简易）」；旧记录缺 tier 时按 full 读取。"
  - "交付前自测的清单只读取得（proposal-r1 F2）：openlogos layered status --format json 新增只读字段 plan，给出此刻运行提案级 verify 将执行的用例清单 eligible_test_ids、档位、扩大级别及原因；它与 verify 调用同一份集合计算，不执行预跑命令、不写验收历史、不写切片 checkpoint、不改任何文件。有切片清单的提案，plan.eligible_test_ids 取当前切片的可执行集合（已确认切片与本片的 owned，加本档位应跑的基线部分），不含后续切片尚未实现的用例，后者列在 plan.pending_test_ids；没有切片的提案取提案集合 P。分层未开启或没有活跃提案时 plan 为 null。"
  - "code-implementor：分层开启（任一档位）时，交付前自测只运行 plan.eligible_test_ids 对应的测试，不再自跑全量；清单从 openlogos layered status --format json 读取，不得为取得清单运行 openlogos verify（那是正式验收，会写历史并可能形成 checkpoint）。自测始终以 plan.eligible_test_ids 为准，扩大级别只是说明信息、不覆盖清单：没有切片的提案扩大到全量时，清单本身就是全部用例；有切片的提案即使扩大级别为 full（如声明 shared_change: true），清单仍只含当前切片的可执行集合，后续切片的用例留在 pending_test_ids，全量回归由全部切片完成后的 final verify 承担（proposal-r2 F2）。"
  - "存量项目的接入（proposal-r1 F3）：layered enable（任一档位）只写配置，测试入口没有按清单选文件时门禁结论正确但不省时，这一点不变。enable 的输出与 layered status 继续给出 runner_must_select_files 提示与入口是否收窄的判读；验收与 smoke 以「直接运行框架的存量项目 → 开启 → 按既有入口模板接入 → 以每个测试文件的执行记录证明只启动了选中用例」为路径，不以门禁 PASS 或报告中的 ID 数作为节省的证据。本提案不新增接入机制，也不让 enable 改写项目的测试命令。"
  - "新增编号：功能规格 §2.118、需求验收条件前缀 AC-LAYERED-LITE；目标版本 0.16.37（升版前 cli/package.json 应为 0.16.36）。"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed
shared_change: false
scenarios:
  - id: S13
    reason: 简易档改变 verify 的提案级集合、扩大规则与门禁原因（cli/src/lib/layered-verify.ts、commands/verify.ts），S13 的分层验收、发布级验收与报告都经过这些代码
  - id: S32
    reason: 切片 checkpoint 的 baseline 基线部分取自同一份三层集合计算（§2.109.9），简易档改变其取值
  - id: S09
    reason: layered enable 新增 --lite / --proposal-only，guard 对分层开关的确认提示按档位区分，S09 的分层开关受限命令流程经过它们
  - id: S11
    reason: status 新增全量回归提醒，读取验收历史中央索引
  - id: S08
    reason: sync 生成的指令文件中「分层验收开关」一段补充简易档命令，S08 的生成指令用例检查该段内容
  - id: S43
    reason: UT-S43-25 读取 openlogos layered status --format json 的配置视图，本提案在其中新增档位字段
```

## 变更概述
在分层验收上增加「简易档」。`openlogos layered enable --lite` 写入 `verify.layered.enabled: true` 与 `tier: "lite"`；之后提案级验收只执行本提案用例、已识别受影响场景（声明、delta 触及、共享路径覆盖）的自动化用例，以及主链路用例（有就带上），提案的「受影响场景」声明缺失或没写好时**不再退回按模块或全量**。再加 `--proposal-only` 时只执行本提案用例。没有活跃提案、提案起点不可用（如非 git 项目），或提案声明 `shared_change: true` 时仍为全量。未开启分层或使用完整档的项目行为不变。

算出的验收集合为空时，verify 在执行任何测试之前判 FAIL（`layered_set_empty`），提示补充用例或声明受影响场景，不允许「没跑任何用例就通过」；这一条对完整档同样适用（C06）。验收报告、verify JSON、`layered status` 与 `status` 给出档位，以及当前代码线、当前平台上「有几个提案还没有被发布级通过覆盖」及其依据的发布级提交；全量回归仍用 `openlogos verify --release`，默认只提醒、不拦截。code-implementor 技能同步改为：分层开启时交付前自测只跑本次集合内的用例，不再自跑全量，清单从只读的 `openlogos layered status --format json` 取得，使 token 与时间两项成本一起下降。

已知限制：节省多少取决于测试入口是否按清单收窄。开启简易档只写配置，不改项目的测试命令；仍直接运行 `vitest run` / `pytest` 的存量项目要先按 `spec/test-results.md` 的入口模板接入，`layered status` 会指出入口是否已收窄。vitest / pytest 已有 `openlogos select-tests` 与入口模板；jest（#16）与 JUnit（#17）项目在对应提案完成前，门禁结论正确但测试仍会全量执行。
