# 变更提案：layered-status-enable

> module: core | created: 2026-11-28

## 变更原因
来源：Team 需求池 openlogos #9「分层验收降低接入门槛：通用的选文件命令 + 开启与自检命令」的第 2 件事。第 1 件事（`openlogos select-tests` 与测试入口模板）已由 select-eligible-test-files 交付（0.16.31，已归档）。

分层验收（0.16.27 起，功能规格 §2.109）在一个项目上能不能用、用了有没有省时，现在既开不了、也看不到：

- **开启只能手工改受保护的配置文件。** 开关是 `logos/logos.config.json` 的 `verify.layered.enabled`。这个文件是 guard 的不可豁免项（`spec/pretooluse-guard.md`「保护范围来源受保护」）：launched 项目里 AI 直接改它会被拦截，只能为「把一个布尔值改成 true」专门立案（本仓 2026-11-28 的 enable-layered-verify 提案就是这样开启的），或者让用户自己打开文件手改。
- **开启之前无法知道项目是否就绪。** 分层开启后，主链路小节写错（`main_path_invalid`）或超过上限（`main_path_over_limit`）会让 verify 在执行任何测试之前判 FAIL（§2.109.10）；未开启时这些问题只在 `openlogos change-lint` 里以警告出现。没有一个命令能在开启之前把它们列出来。
- **开启之后无法知道有没有省时。** 测试入口是否按清单收窄，只体现在单次 verify 输出的 `layers.outside_result_count` 与警告 `layered_runner_not_narrowed` 里（§2.109.8）。验收历史不保存这两项（中央索引字段见 `spec/test-results.md`「验收历史」），事后查不到；用户只能翻当次的验收报告正文。
- **当前生效的配置看不到。** `shared_paths` 配置后是替换缺省清单（§2.109.2），`main_path_max`、非法项按缺省值处理等规则都只在 verify 内部生效，没有命令把生效值打印出来。

RunLogos 计划在此基础上加一个入口（显示分层验收状态、按钮调用开启命令），需要一个稳定的 JSON 输出作为数据来源。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 受保护配置的写入方式已有先例：`openlogos ignore add|remove` / `openlogos exempt add|remove`（`cli/src/commands/scope.ts`）。CLI 自己不做审批，guard 把它们识别为受限命令，交给宿主对这一次调用弹出原生审批（`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」），批准并执行后按独立 openlogos 调用更新基线。本提案的开启命令沿用同一条路径：在 guard 的受限命令识别里加一个分支，不新建审批机制、凭据文件或标记。
  - 配置的读取与归一化已有：`normalizeLayeredConfig`（`cli/src/lib/verify-config.ts`）给出 `enabled`、`main_path_max`、生效的 `shared_paths` 与非法字段列表。`status` 直接复用它计算生效值。它不能单独充当开启前的检查：`verify` 不是对象时，上游的 `normalizeVerifyConfig` 把它当作空对象，`verify.layered` 随之视为缺失，非法字段列表为空（评审 proposal-r1 F5）。因此配置结构的检查另写一个只读函数，直接读原始 JSON，由 `status`、`enable`、`disable` 共用。
  - 主链路小节的读取与校验已有：`readMainPathSet` 与 `readMainPathLimit`（`cli/src/lib/main-path.ts`），verify 与 change-lint 都在用。`status` 与 `enable` 的前置检查复用它，结论与 verify 一致。
  - 「入口是否收窄」的判据已有：verify 的 `layers.outside_result_count`（§2.109.8）。缺的是保存：验收历史中央索引没有这个字段。本提案在历史记录里加一个可选的结构化摘要，`status` 先按既有的历史时间排序（`readAllRuns`，`cli/src/lib/verification-history.ts`）定位最近一次提案级验收，再结合该记录已有的 `result_source`、`outcome` 判读这一条；不解析验收报告正文。
  - 配置文件的原子写入已有：`atomicWriteFile`（`cli/src/lib/gitignore-managed-block.ts`），`ignore` / `exempt` 在用。
- 为什么不能更小：
  - 只做 `status`、不做 `enable`：开启仍要立案或手改，需求的主要痛点没有解决，RunLogos 的按钮也没有可调用的命令。
  - 只做 `enable`、不做 `status`：开启之前不知道主链路小节是否合法，开启之后不知道入口是否收窄；RunLogos 的入口没有数据可显示。
  - `enable` 不经 guard 受限命令、直接放行：`logos/logos.config.json` 是保护范围来源，开启分层会缩小提案级验收实际执行的用例范围，属于降低验收强度的配置变化，不能让 AI 不经用户确认就改。
  - 只做开启、不做关闭：开启后发现测试入口没有收窄、或分层带来问题时，只能回到「立案或手改受保护文件」的老路，RunLogos 的入口也只能开不能关（用户决定 C03）。
  - `disable` 不经审批：关闭虽然让验收恢复为项目原有的范围、方向上更保守，但同样是 AI 写受保护的配置文件；C14 的不变量是「`logos.config.json` 只由经审批的受限子命令写入」，不按写入方向区分。
  - 三个适配层（qoder / workbuddy / zcode）不加拒绝、沿用 `ignore` / `exempt` 的口径（起草稿的方案，评审 proposal-r1 F3 指出后改）：这三个宿主不能保证弹出审批，initial 项目的调用还会被直接放行（如 `plugin-qoder/hooks/runtime.cjs` 的 `decideGuard`）。生成指令若写「直接执行、由宿主审批」，AI 在这些宿主上会不经用户确认就开启分层，与 C01「由宿主弹审批」的前提不符。已有先例可复用：人工验收记录命令在这三个适配层的任何提前放行之前一律拒绝（`manualAcceptDenial`，来源 smoke-manual-acceptance）。本提案在同一位置加入 `layered enable` / `layered disable`，不新建机制。
  - `status` 不保存历史摘要、只报告配置与主链路：需求明确要求报告「上一次验收的入口是否收窄」，这是判断分层有没有省时的唯一依据。
- 本提案主动砍掉的：
  - **`shared_paths`、`main_path_max` 的写入命令**：这两项决定哪些改动扩大到全量、主链路上限是多少，改动它们需要结合项目结构判断，应当经提案评审；`enable` / `disable` 只写 `enabled` 一个字段。
  - **`enable` 检查测试入口是否已经适配**：未开启时 verify 不注入收窄清单，无从观察入口的行为。`enable` 只在输出中提示「开启后第一次提案级验收会给出入口是否收窄」，由 `status` 事后报告。
  - **把 `openlogos select-tests` 并入 `layered` 命令族**：0.16.31 已部署并写进规范模板，改名要同步改模板与已生成的测试入口，没有收益。
  - **qoder / workbuddy / zcode 适配层对 `ignore` / `exempt` 的既有口径**：这三个适配层不实现保护范围变更的宿主原生审批（`spec/pretooluse-guard.md`「已知覆盖限制」第 5 条），本提案不改它们对 `ignore` / `exempt` / `approve` 的判定。只为 `layered enable` / `layered disable` 加拒绝，理由见上一组的「三个适配层不加拒绝」。
  - **Codex / OpenCode 的命令拦截**：这两个宿主没有写入拦截（`spec/pretooluse-guard.md`「非 Claude 宿主」），本提案不为它们新建拦截机制，只让生成指令如实写明「不得由 AI 执行，请用户在终端执行」，并记为已知限制。
  - **RunLogos 的入口**：属 RunLogos 的需求，另行提出。
  - **官网文档页**：不随本提案更新，公开发布时统一补。

## 变更类型
需求级（新增一个 CLI 命令族与一组验收条件，贯穿需求、功能规格、场景、根规范、测试用例、部署方案与 smoke；guard 的受限命令清单新增一项，三个不能审批的适配层对开关命令提前拒绝；验收历史中央索引新增一个可选字段。不涉及 API / DB，不改 verify 的门禁结论与既有 JSON 字段）

## 变更范围
> 与 `tasks.md` 的 `[delta]` 目标一一对应。

- 影响的需求文档：`logos/resources/prd/1-product-requirements/core-01-requirements.md`
  - 新增「S13 分层验收的开启与自检验收补充（layered-status-enable）」：场景定义、验收条件（新编号前缀，在 delta 中定稿）、非目标、已知限制。
- 影响的功能规格：`logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md`
  - 新增 §2.113「分层验收的开启与自检（layered-status-enable）」：命令与参数、`status` 报告的四部分内容与就绪问题清单（阻塞项与提示两类）、`status` / `enable` / `disable` 共用的配置结构检查、「入口是否收窄」的三种结论、选取最近一次提案级验收的规则与各「无法判断」原因、验收历史的 `layers` 摘要字段、`enable` 的前置检查与写入规则、`disable` 的写入规则、受限命令与各宿主的审批或拒绝、输出与退出码、已知限制、实现映射。
- 影响的技术架构：无（新增一个命令，复用既有的配置读取、主链路读取、验收历史与 guard 受限命令路径，不新增组件）。
- 影响的业务场景：
  - `logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S13-verify-results.md`：新增「S13 分层验收的开启与自检（layered-status-enable）」：时序、步骤、异常与边界（EX-13.99 起）。
  - `logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S09-change-management.md`：新增「S09 分层验收开关命令受限（layered-status-enable）」：`openlogos layered enable` 与 `openlogos layered disable` 加入受限命令，在 Claude Code 与 Cursor 上与 `ignore` / `exempt` 同一条宿主原生审批路径；在 qoder / workbuddy / zcode 上与人工验收记录命令同一位置提前拒绝（含 initial 项目）；`layered status` 不受限；异常与边界（EX-9.37 起）。
- 影响的根规范：
  - `spec/pretooluse-guard.md`：受限命令清单新增 `openlogos layered enable` 与 `openlogos layered disable`，各自的审批提示文案；`layered status` 不受限。「已知覆盖限制」第 5 条的例外新增 `openlogos layered enable` / `disable`：qoder / workbuddy / zcode 在任何提前放行之前拒绝，提示用户在终端执行；并写明 Codex / OpenCode 无写入拦截、只靠生成指令约束。
  - `spec/cursor-plugin.md`：Cursor `beforeShellExecution` 的受限命令清单同步新增。
  - `spec/cli-json-output.md`：新增 `layered status`、`layered enable` 与 `layered disable` 的 JSON 输出；验收历史记录新增可选字段 `layers`。
  - `spec/test-results.md`：「分层验收（layered-verification）」补充开启方式与自检命令；「验收历史」中央索引字段表新增可选的 `layers`。
  - `spec/agents-md.md`：生成指令「openlogos CLI 规则」一节末尾追加（initial、launched、mixed 三种视图都生成，评审 delta-r1 F2）：开启或关闭分层验收不需要立案，按宿主能力分两种写法（Claude Code / Cursor 执行命令并经宿主审批；其他宿主不得由 AI 执行，请用户在终端执行）；中英文各一份。
- 影响的 Skill：无。
- 影响的测试用例：
  - `logos/resources/test/core-S13-test-cases.md` 新增一节（UT-S13-345 起、ST-S13-65 起）。
  - `logos/resources/test/core-S09-test-cases.md` 新增一节（UT-S09-507 起）：guard 对 `openlogos layered enable` / `disable` 各形态的识别与审批 / 阻断，`layered status` 放行；qoder / workbuddy / zcode 三个适配层对这两条命令的提前拒绝（launched 与 initial 项目各一），`layered status` 与既有命令的判定不变。
  - `logos/resources/test/core-S08-test-cases.md` 新增（UT-S08-97 起）：生成的 AGENTS.md / CLAUDE.md 含新增的说明（含不能审批的宿主由用户在终端执行），中英文各一份。
- 影响的部署方案：`logos/resources/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` 新增「OpenLogos 0.16.32 本机测试环境发布（layered-status-enable）」。
- 影响的 smoke 用例：`logos/resources/test/smoke/core-smoke-test-cases.md` 新增 0.16.32 安装态 smoke（SMOKE-core-385 起）。
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无（CLI 项目，`skip_phases` 含 api / scenario）
- 影响的代码（merge 后由 slice-planner 划分，这里只列范围）：
  - 新增命令实现（`cli/src/commands/layered.ts`）与 `cli/src/index.ts` 中的注册、帮助文字（`cli/src/i18n.ts`）；
  - `cli/src/lib/verification-history.ts` 与 `cli/src/commands/verify.ts`：分层开启的提案级验收在历史记录中写入 `layers` 摘要，读取时校验；
  - `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs`：受限命令识别新增分支与提示文案；
  - `plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js`：在人工验收记录命令的提前拒绝位置加入 `layered enable` / `layered disable`；
  - `cli/src/commands/init.ts`：生成指令新增的一句，中英文各一份；本仓 `AGENTS.md` / `CLAUDE.md` 经 `openlogos sync` 重新生成；
  - `cli/test/` 下对应测试；`scripts/` 下 0.16.32 的 smoke runner；升版 0.16.32 与 `CHANGELOG.md`；
  - 规范的托管副本（`logos/spec/` 等）按既有同步机制更新。

## 部署影响
- 是否需要部署：是
- 部署原因：新增的是 CLI 命令，装进本机全局 CLI 后，其他项目与 RunLogos 才能调用；登记表配置了 `proposal_default_env: test`。升版到 0.16.32 以区分新旧安装态
- 影响环境：`test`（登记表 `proposal_default_env`，本机 npm 全局安装态）；不 npm publish、不打 tag
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」：脚本失败时自动回装回滚制品；成功落账后需要回滚时执行 `openlogos deploy --env test --rollback`，回滚目标以执行时 `openlogos env show test` 返回的 `previous_ref` 为准。写提案时观测到 test 的 `current_ref` 为 `fe0e4ad`（0.16.31），仅为规划时的观测值）
- 是否需要 smoke：是（安装态 smoke 在一次性项目中证明：安装态版本、部署回执与源码候选版本一致且等于 0.16.32；未开启的项目 `layered status` 报告未开启与主链路小节条数；主链路小节写错时 `status` 列出问题、`enable` 拒绝且配置文件字节不变；合法时 `enable` 只把 `verify.layered.enabled` 写为 true、其他字段不变，重复执行零变化；`disable` 只把它写回 false，重复执行零变化；开启后在一个没有切片清单的普通提案上跑提案级验收，测试入口按清单收窄时 `status` 报告已收窄，照旧执行全量时报告未收窄，两种结论都带该次验收的运行编号）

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
    reason: status 只读；enable 只把 logos/logos.config.json 的 verify.layered.enabled 写为 true，不迁移、不删除任何数据。验收历史记录新增的 layers 是可选字段，旧记录不改写，旧版 CLI 读取时忽略未知字段
  compatibility:
    status: none
    reason: 新增命令，不改既有命令、参数、退出码与原因代码；verify 的门禁结论与既有 JSON 字段不变；验收历史的 schema 标识不变，只多一个可选字段；guard 只多识别一条受限命令，既有受限命令的判定不变；qoder / workbuddy / zcode 只多拒绝本提案新增的两条命令，对既有命令的判定不变
  security_privacy:
    status: required
    reason: 新增一条经宿主审批写入受保护配置文件的命令，且开启分层会缩小提案级验收实际执行的用例范围，属于保护与验收强度相关的选择，须由用户决定写入方式；不能保证弹出审批的宿主上不允许 AI 执行（评审 proposal-r1 F3）
  public_release:
    status: none
    reason: 只部署到本机 test 环境，不 npm publish、不打 tag
  external_commitment:
    status: none
    reason: 新增的命令名、参数与 JSON 字段在公开发布前都可以调整；本提案不公开发布
decisions:
  - id: C01
    category: security_privacy
    source: user
    question: 开启分层验收要改受保护的 logos/logos.config.json，这次写入以什么方式获得用户确认
    choice: "与 openlogos ignore / exempt 同一套做法——命令只改 verify.layered，由 guard 识别为受限命令，交宿主对这一次调用弹出原生审批，不用为开个开关专门立案。用户原文（Team 需求 openlogos #9）：「enable 经配置写口只改 verify.layered，和 openlogos ignore / exempt 同一套做法，由宿主弹审批，不用为开个开关专门立案。」"
    reason: 用户在需求中已明确写入方式；该路径已有规范（spec/pretooluse-guard.md「保护范围变更的宿主原生审批（C14）」）与实现，不采信对话中的口头同意，无人值守模式下保持阻断
    scope: "openlogos layered enable / disable 的 guard 识别（plugin/bin/guard-check、plugin-cursor/hooks/runtime.cjs）、spec/pretooluse-guard.md 与 spec/cursor-plugin.md 的受限命令清单、生成指令中的说明；layered status 只读、不受限。评审 proposal-r1 F3 后补充（起草方按 choice 的前提「由宿主弹审批」推定，非用户原话）：不能保证弹出审批的 qoder / workbuddy / zcode 在适配层提前拒绝这两条命令，由用户在终端执行"
    rejected: 维持立案或手工编辑——即需求要解决的现状；不经审批直接放行——AI 可以不经用户确认缩小验收范围
  - id: C03
    category: product
    source: user
    question: 是否同时提供关闭分层验收的命令 openlogos layered disable
    choice: "提供。用户原文（2026-11-28 方案评审）：「需要提供disable」"
    reason: 开启后发现入口未收窄或分层带来问题时，需要同样不立案的退路；RunLogos 入口也需要可开可关
    scope: "openlogos layered disable 命令、guard 受限识别、规格 / 测试 / smoke 的对应条目；与 enable 同一写入方式与审批路径"
    rejected: 只提供 enable、关闭由用户手改或走提案——起草稿的方案，用户否决
  - id: C02
    category: deployment
    source: policy
    question: 本提案是否部署、部署到哪个环境、怎么部署、怎么回滚、以什么为 smoke 证据
    choice: 部署到 test（登记表 proposal_default_env）；部署方式为登记表 test.deploy（mode script，scripts/deploy-local.mjs），提案通道执行 openlogos deploy --env test；回滚按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」——脚本失败时以本次回执记录的部署前安装态为准，成功落账后显式回滚以执行时 env show test 的 previous_ref 为准（规划时观测到 test 的 current_ref 为 fe0e4ad，即 0.16.31，仅为观测值）；smoke 证据为 logos.config.json 的 smoke.command（node scripts/run-smoke.js）经 openlogos smoke --env test 的实际运行结果
    reason: env list 的 proposal_default_env 为 test，test 的 deploy_mode 为 script、current_ref 非空；已合并部署方案有通用章节；新增的 CLI 命令需要装进全局才能被其他项目与 RunLogos 调用
    scope: "[deploy] 段、部署方案与 smoke 用例 delta、升版 0.16.32；不含 npm publish / tag"
    rejected: 不部署——其他项目与 RunLogos 调用不到这两个命令
unresolved: []
defaults:
  - "命令名：`openlogos layered status`、`openlogos layered enable` 与 `openlogos layered disable`，前两个取自需求原文的「形如」，`disable` 按用户决定 C03 增加。三个子命令都要求在项目根执行（与 `ignore` / `exempt` 相同），都支持 `--format json`。`layered` 不带子命令或带未知子命令时输出用法并以 1 退出。"
  - "`status` 的内容（只读、不受限、有无活跃提案都可执行）：① CLI 版本；② 配置——是否开启、`main_path_max` 生效值、`shared_paths` 生效清单及其来源（缺省清单或项目配置）、取值非法已按缺省处理的字段；③ 主链路小节——全项目条数、上限、含小节的测试用例文档、结构问题（与 verify 的 `main_path_invalid` / `main_path_over_limit` 同一判据）；④ 上一次验收的入口是否收窄。另给出一个就绪问题清单，每项标明是阻塞项还是提示。阻塞项与 `enable` 的前置检查是同一个只读函数的同一份结果（评审 proposal-r1 F5）：`verify` 已存在但不是对象、`verify.layered` 已存在但不是对象、主链路小节写错、主链路超过上限——有任一阻塞项时 `enable` 必然拒绝，且给出相同的原因代码与字段路径。提示不影响开启：`verify.layered` 下取值非法、已按缺省值处理的子字段（`enabled`、`main_path_max`、`shared_paths`），以及入口未收窄。没有阻塞项即可以开启。`status` 的退出码：配置文件不存在、无法解析或根不是对象时为 1；其余情况恒为 0（含有阻塞项时），是否就绪由调用方读清单判断。`verify` 或 `verify.layered` 类型错误时，配置一栏照常给出按缺省值计算的生效值，并在清单中把该字段列为阻塞项。"
  - "「入口是否收窄」的数据来源：验收历史中央索引的 verify 记录新增可选字段 `layers`（摘要：扩大级别、本次执行集合的条数、集合内收到结果的用例数、集合外结果行数），只在分层开启的提案级验收写入；未开启、发布级验收与 smoke 记录不写。"
  - "选哪一条记录（评审 proposal-r1 F1、F4）：`status` 只判读一条——按既有的历史时间排序（`readAllRuns`，开始时间倒序），取最近一条 `kind` 为 verify、`level` 为 proposal、`verify_mode` 不是 slice-checkpoint 的记录。`verify_mode` 为 null（没有切片清单的普通提案）与 final（切片提案的最终验收）都算；不要求带 `layers`，也不按扩大级别预先过滤。不向更早的记录回退：最近一次无法判读时，不拿更早的观测当作上一次的结果。切片 checkpoint 的记录不用作依据，`owned` 范围下集合外结果行数恒为 0（§2.109.8），不能说明入口的行为。"
  - "怎么判读这一条（评审 proposal-r1 F2、F4，proposal-r2 F2）：先检查记录本身——带 `layers`、`outcome` 为 completed、`result_source` 为 executed（本次调用确实启动了测试命令）、扩大级别不是全量；任一不满足即「无法判断」。都满足后分两步：第一步，集合外结果行数大于 0 即报告「未收窄」（等同当次的 `layered_runner_not_narrowed`），不看集合内收到多少——集合外的结果行本身就证明入口没有按清单收窄，集合内为 0、集合外为 1 时同样是「未收窄」，与 verify 当次的警告一致。第二步，集合外结果行数为 0 时才看集合内：至少收到一条结果报告「已收窄」，一条都没有收到报告「无法判断」。「无法判断」都给出原因：没有任何符合条件的验收记录；该次验收没有分层摘要（当时未开启分层，或记录产生于 0.16.32 之前）；该次扩大到全量；该次没有启动测试命令（`result_source` 为 none，如主链路小节写错、环境预检失败在执行前判 FAIL，或 `outcome` 为 aborted）；该次只读取了已有的结果文件（`result_source` 为 reused）；该次启动了测试命令但集合内与集合外都没有收到任何结果。三种结论与每种原因都带该次验收的运行编号（没有记录时为空），JSON 中以原因代码表达，代码名在 delta 中定稿。"
  - "「已收窄」沿用 §2.109.8 的已知限制：执行了集合外的测试文件、但没有上报其结果的测试入口，verify 无从得知，`status` 同样会报告「已收窄」。`status` 的文字与规格都写明这一点，结论表述为「上一次验收没有收到集合外的结果」。"
  - "`enable` 的前置检查（任一不满足即以 1 退出，配置文件字节不变）：`logos/logos.config.json` 存在且能解析为对象；`verify` 与 `verify.layered` 若已存在必须是对象；主链路小节没有结构问题且条数不超过上限——否则开启后下一次 verify 会在执行任何测试之前 FAIL，命令列出问题并提示先修正。后三项就是 `status` 就绪问题清单的阻塞项，由同一个只读函数算出，`enable` 输出的原因代码与字段路径与 `status` 相同；`disable` 复用其中配置结构的部分。主链路用例为 0 条时允许开启并给出提示（提案级验收集合只含本提案用例与受影响用例）。"
  - "`enable` 的写入：只把 `verify.layered.enabled` 写为 true；`verify.layered` 的其他字段、配置文件的其他键及其顺序保持不变；`verify` 或 `verify.layered` 不存在时创建；`enabled` 原值不是布尔时直接改为 true。写入方式与 `ignore` / `exempt` 相同（两空格缩进的 JSON，原子替换）。已经开启时不写文件，以 0 退出并说明已开启。成功后提示：测试入口需要按清单选文件才省时（指向 `openlogos select-tests` 与 `spec/test-results.md` 的入口模板）；有活跃提案时，该提案的下一次验收会因验收配置变化扩大到全量（§2.96.3.1 既有规则）。"
  - "guard（Claude Code 与 Cursor）：`openlogos layered enable` 与 `openlogos layered disable` 归入与 `ignore` / `exempt` 相同的受限命令处理——任何 lifecycle、任何提案状态下都受限；只接受独立调用（允许 `cd` 前缀段），复合形态阻断；Claude Code 在 `default` / `acceptEdits` 下返回 ask，其他权限模式、字段缺失与非交互运行阻断，提示用户在终端以 `! <命令原文>` 执行。审批提示文案单独写：「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例），需要您确认后执行」；`disable` 为「该命令会关闭分层验收（提案级验收将恢复为项目原有的验收范围），需要您确认后执行」（评审 delta-r1 F4：关闭后配置了按模块限定范围的项目仍按模块执行，不承诺全量）。`openlogos layered status` 不受限。`openlogos next --auto` 的 standing 授权不覆盖它（C14 既有规则）。"
  - "`disable` 的写入（用户决定 C03）：只把 `verify.layered.enabled` 写为 false，其他内容不动，写入方式与 `enable` 相同；不做主链路检查（关闭不会让 verify 因主链路 FAIL）。配置文件必须存在且能解析为对象，`verify` / `verify.layered` 若已存在必须是对象，否则以 1 退出、字节不变。`verify.layered` 不存在、或 `enabled` 已是 false 时不写文件，以 0 退出并说明当前未开启；`enabled` 原值不是布尔时改为 false。成功后提示：分层收窄已关闭，提案级验收恢复为项目原有的验收范围（不写成全量，评审 delta-r1 F4）；有活跃提案时，该提案的下一次验收按验收配置变化扩大到全量。"
  - "写入前确认项目内的 guard 是当前版本（评审 delta-r1 F1）：审批由项目内经 init / sync 部署的 guard 执行，全局 CLI 升级后尚未重新 sync 的项目里仍是不认识这两条命令的旧 guard。`enable` 与 `disable` 因此在写入前检查本项目的托管资产——同步戳（`logos/.openlogos-sync.json`，复用 `deriveManagedAssetsDiagnostic`）为 current，且本项目各宿主的 guard 文件与随包副本一致、hook 注册条目存在；不满足时以 1 退出（`LAYERED_SYNC_REQUIRED`）、配置文件字节不变，提示在本项目执行 `openlogos sync`。这项检查只确认安装状态，不代替宿主审批。它是一个只读函数，`status` 与写命令共用（评审 delta-r2 F1）：`status` 报告同一结论、原因与路径，同步戳有效而注册缺失或 guard 文件被改动时同样报告不具备开关保护；注册入口的检查覆盖 Claude Code、Cursor，以及 Qoder / WorkBuddy / ZCode 插件 `hooks/hooks.json` 的注册。字节校验覆盖各宿主的全部 hook 运行文件，不只是注册指向的入口（评审 delta-r3 F1）：Qoder 与 WorkBuddy 的入口 `hooks/runtime.mjs` 只是加载同目录的 `hooks/runtime.cjs`，开关判定在后者里，两个文件都要校验；清单取自适配器已列出的模板必备文件。"
  - "检查顺序与退出码（评审 delta-r1 F5）：`enable` 依次检查配置可读、托管资产为当前版本、没有阻塞项，全部通过后才看开关当前取值。开关已是 true 而主链路小节后来被改坏时，以 1 退出并列出阻塞项，不报告已开启；两种情形都不写文件。同步检查排在阻塞项之前（评审 delta-r2 F5）：开关已是 true 而项目尚未同步时返回 `LAYERED_SYNC_REQUIRED`，同时有主链路问题时也只报告需要同步。"
  - "开启的时机（评审 delta-r1 F3）：在活跃提案中开启或关闭，验收配置相对提案起点发生变化，该提案此后的验收扩大到全量，`status` 对这些验收报告无法判断。要在开启后得到收窄的验收，先开启并提交，再建立提案；测试与 smoke 的夹具按这个顺序搭建，在活跃提案中开启的情形单列用例断言扩大到全量。「下一次验收会扩大到全量」这条提示只在写入后的验收配置与提案起点确有差异时给出（评审 delta-r2 F4，复用 verify 的 `compareSharedVerifyConfig`）；提案内先开启再关闭、配置回到起点内容时不给。"
  - "不能审批的宿主（评审 proposal-r1 F3）：qoder / workbuddy / zcode 三个适配层在 `decideGuard` 的任何提前放行（含 initial 生命周期、安全命令判定、initial 模块归属）之前，凡命令文本中出现 `openlogos layered enable` 或 `openlogos layered disable`（独立、复合、`bash -c` / `eval` 内嵌，任何参数形态）一律拒绝，提示「本宿主无法保证原生审批，请在终端执行」；有无活跃提案、任何生命周期下结论相同。实现位置与人工验收记录命令的提前拒绝相同。`openlogos layered status` 不在拒绝之列，照各适配层既有规则判定。这三个适配层对 `ignore` / `exempt` / `approve` 的既有判定不改。Codex / OpenCode 没有写入拦截，无法在工具层拒绝，只由生成指令约束，记为已知限制。"
  - "生成指令：AGENTS.md / CLAUDE.md「openlogos CLI 规则」一节末尾追加（该节在 initial、launched、mixed 三种生命周期视图中都生成；Codex / OpenCode 只靠这段文字约束，initial 项目不能缺，评审 delta-r1 F2；「保护范围配置」条目的既有文字不变）——开启或关闭分层验收不需要为此立案；在 Claude Code 与 Cursor 中直接执行 `openlogos layered enable` / `openlogos layered disable`，由宿主弹出原生审批、用户批准后执行，guard 提示当前权限模式不会弹出审批时请用户在终端自行执行；在其他宿主（Qoder、WorkBuddy、ZCode、Codex、OpenCode 等）中宿主不会弹出审批，AI 不得执行这两条命令，请用户在终端自行执行；任何宿主都不得以对话中的口头同意替代。查看状态用 `openlogos layered status`，不受限。中英文各一份，经 `openlogos sync` 生效；具体措辞在 delta 中定稿。"
  - "新增编号：功能规格 §2.113、EX-13.99、EX-9.37、UT-S13-345、ST-S13-65、UT-S09-507、UT-S08-97、SMOKE-core-385 起，需求验收条件使用新前缀；具体条数与前缀在 delta 中定稿。"
  - "目标版本固定为 0.16.32，分两个时点检查：① 升版之前——cli/package.json 应为 0.16.31 且 registry 中不存在 0.16.32，任一不符即停下，不升版、不自行改取其他版本，交回用户决定；② 部署时——源码版本、候选包、部署回执与全局安装态都应为 0.16.32，任一不符即视为部署不符合方案。"
```

## 验收标准
- 自动验收环境要求：无（新增用例在一次性目录中自建项目，只需要 node、git 与本仓已构建的 CLI；guard 用例沿用 S09 既有用例的运行方式。本仓已声明的 `linux-nondump-cc`、`pytest-available` 不变，不新增条目）
- 平台限定用例：无
- 需要人参与的验收：无（宿主是否真的弹出审批由 guard 输出的 `permissionDecision: ask` 与阻断结果以自动用例核对，与 `ignore` / `exempt` / `accept` 的既有验收方式相同；不能审批的宿主以适配层的拒绝结果核对，至少覆盖一个 initial 项目）
- 评审 proposal-r1 要求必须有用例的情形：没有切片清单的普通提案，集合外结果行数为 0 与大于 0 各一（F1）；主链路小节写错在执行前判 FAIL、只读取已有结果文件，两者都报告「无法判断」（F2）；启动了测试命令且未扩大到全量时，集合内 0、集合外 1 报告「未收窄」，两者均为 0 报告「无法判断」（proposal-r2 F2）；支持审批的宿主返回 ask，不能审批的宿主在 initial 项目中拒绝（F3）；连续两次提案级验收「先收窄、后全量」，报告「无法判断：该次扩大到全量」并带第二次的运行编号（F4）；`verify` 为字符串且主链路合法时，`status` 把 `verify` 列为阻塞项，`enable` 以相同原因拒绝且配置文件字节不变（F5）

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 本次是否涉及共享代码、配置或依赖
scenarios:                   # 每项 { id: "S13", reason: "<为什么受波及>" }
  - id: S40
    reason: guard 的受限命令识别（plugin/bin/guard-check 的 classify_scope_command、plugin-cursor/hooks/runtime.cjs 的同名判定）新增 layered enable / disable 分支，openlogos ignore / exempt 的识别与审批走同一段代码
  - id: S43
    reason: openlogos approve 与 deploy --force-promote 的受限识别与上一项是同一个函数，新增分支后须确认它们的类别与提示不变
  - id: S46
    reason: openlogos accept 的受限识别同样在该函数内，新增分支后须确认其类别与提示不变；qoder / workbuddy / zcode 三个适配层中它的提前拒绝位置新增 layered enable / disable 的判断，须确认原有拒绝结论与提示不变
  - id: S19
    reason: 验收历史记录的构造与读取校验（cli/src/lib/verification-history.ts）由 verify 与 smoke 共用，新增可选字段 layers 后须确认 smoke 记录不写该字段、读取照常通过
```

## 变更概述
新增命令族 `openlogos layered`，三个子命令：

- `openlogos layered status`（只读）：报告 CLI 版本、分层验收的生效配置（是否开启、主链路上限、`shared_paths` 生效清单与来源、非法字段）、主链路小节（条数、上限、结构问题）、上一次验收的测试入口是否收窄，并给出就绪问题清单（阻塞项与提示）。「上一次」指最近一次提案级验收（普通提案的验收与切片提案的最终验收都算，切片 checkpoint 不算）；只判读这一条，它没有启动测试命令、只读了旧结果或扩大到全量时报告「无法判断」并说明原因，不回退到更早的记录。`--format json` 的输出供 RunLogos 等宿主直接使用。
- `openlogos layered enable`：先检查配置文件与主链路小节，通过后只把 `logos/logos.config.json` 的 `verify.layered.enabled` 写为 true，其他内容不动；已开启时不写文件。主链路小节写错或超过上限时拒绝开启并列出问题。拒绝的原因与 `status` 清单中的阻塞项出自同一个检查。
- `openlogos layered disable`：只把 `verify.layered.enabled` 写为 false，其他内容不动；本来就未开启时不写文件。

`enable` 与 `disable` 写的是受保护的配置文件，因此都加入 guard 的受限命令，不需要为开启分层专门立案。各宿主的处理：

- Claude Code 与 Cursor：与 `openlogos ignore` / `exempt` 一样，由宿主对这一次调用弹出原生审批，用户批准后执行；当前权限模式不会弹出审批时阻断，由用户在终端自行执行。
- qoder / workbuddy / zcode：不能保证弹出审批，适配层在任何提前放行之前拒绝这两条命令（initial 项目同样拒绝），由用户在终端自行执行。
- Codex / OpenCode：没有写入拦截，只由生成指令约束（已知限制）。

生成的 AGENTS.md / CLAUDE.md 增加一段说明，按上面的宿主能力写：能审批的宿主由 AI 调用命令并经审批，其他宿主由 AI 请用户在终端执行。

为了让 `status` 能回答「入口是否收窄」，分层开启的提案级验收在验收历史记录中多写一个可选的 `layers` 摘要（扩大级别、执行集合条数、集合内收到结果的用例数、集合外结果行数）。verify 的门禁结论、既有 JSON 字段与报告都不变。随本提案升版 0.16.32 并部署到本机 test 环境，安装态 smoke 证明 `status` 的报告、`enable` 的拒绝与写入、`disable` 的写入，以及开启后「已收窄 / 未收窄」两种结论。完成后需求 #9 的两件事全部交付。
