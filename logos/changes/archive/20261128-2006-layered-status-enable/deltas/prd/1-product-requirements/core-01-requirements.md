## ADDED — S13 分层验收的开启与自检验收补充（layered-status-enable）

> 来源：Team 需求池 openlogos #9「分层验收降低接入门槛」的第 2 件事（第 1 件事 `openlogos select-tests` 已由 select-eligible-test-files 交付）。规则权威见功能规格 §2.113。本补充新增命令族 `openlogos layered`，并在验收历史记录中增加一个可选摘要；不改变 `openlogos verify` 的门禁结论、原因代码与既有 JSON 字段。

### 场景定义

- **触发条件**：项目想用分层验收（§2.109），或已经开启、想知道有没有省时。此前：
  - 开关 `verify.layered.enabled` 在受保护的 `logos/logos.config.json` 里，launched 项目中 AI 直接改会被 guard 拦截，只能为改一个布尔值专门立案，或由用户手改；
  - 开启之前没有命令能列出会让 verify 直接 FAIL 的主链路问题；
  - 开启之后，测试入口是否按清单收窄只出现在单次 verify 的输出里，事后查不到；
  - 生效的 `shared_paths`、`main_path_max` 没有命令能打印。
- **用户价值**：
  - 一条命令开启或关闭分层验收，经宿主审批，不用立案。
  - 开启之前知道项目是否就绪；开启被拒绝时知道要修哪里。
  - 开启之后知道上一次验收的测试入口有没有按清单收窄。
  - RunLogos 等宿主有稳定的 JSON 作为数据来源。
- **优先级**：P2
- **主路径**：`openlogos layered status` 查看是否就绪 → `openlogos layered enable`（宿主审批）→ 做一次提案级验收 → `openlogos layered status` 查看入口是否收窄 → 需要时 `openlogos layered disable`（宿主审批）。

### 定义

| 概念 | 定义 |
|---|---|
| 开关 | `logos/logos.config.json` 的 `verify.layered.enabled` |
| 原有的验收范围 | 不开启分层时 verify 按既有规则确定的范围：配置了按模块限定范围的项目按模块执行，否则为全部用例 |
| 阻塞项 | 开启后会让 verify 在执行任何测试之前判 FAIL，或使配置无法安全写入的问题：`verify` / `verify.layered` 已存在但不是对象、主链路小节写错、主链路超过上限 |
| 提示 | 不影响开启、但值得知道的事项：`verify.layered` 下取值非法已按缺省处理的子字段、上一次验收入口未收窄 |
| 上一次验收 | 验收历史中最近一次提案级 verify，不含切片 checkpoint、发布级验收与 smoke；普通提案的验收与切片提案的最终验收都算 |
| 已收窄 | 上一次验收启动了测试命令、没有扩大到全量、收到了集合内的结果、没有收到集合外的结果 |
| 未收窄 | 上一次验收启动了测试命令、没有扩大到全量、收到了集合外的结果 |
| 无法判断 | 其余情形，附原因 |
| 能审批的宿主 | Claude Code、Cursor |
| 不能审批的宿主 | qoder、workbuddy、zcode（有命令拦截，但不能保证弹出审批）；Codex、OpenCode（没有命令拦截） |

### 验收条件

#### AC-LAYERED-CMD-01：`status` 报告配置、主链路与上一次验收
- **GIVEN** 一个已初始化的项目，配置了若干测试用例文档
- **WHEN** 在项目根执行 `openlogos layered status --format json`
- **THEN** 输出含 CLI 版本；本项目是否具备开关保护（同步戳为当前版本，且各宿主的 guard 文件与注册入口实际在位）及不具备时的原因；是否开启、`main_path_max` 生效值、`shared_paths` 生效清单及其来源（缺省清单或项目配置）、取值非法已按缺省处理的字段；主链路用例条数、上限、含小节的文档、结构问题；上一次验收的入口是否收窄及该次验收的运行编号；就绪问题清单。退出码 0。命令不写任何文件

#### AC-LAYERED-CMD-02：就绪问题清单区分阻塞项与提示
- **GIVEN** 项目的主链路小节有结构问题，且 `verify.layered.main_path_max` 取值非法
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** 主链路问题列为阻塞项，带文档、用例编号、行号与问题代码；非法子字段列为提示；`ready` 为 `false`；退出码仍为 0

#### AC-LAYERED-CMD-03：`status` 的阻塞项与 `enable` 的拒绝原因一致
- **GIVEN** 配置根对象合法，其中 `verify` 是字符串，主链路小节合法
- **WHEN** 先执行 `openlogos layered status --format json`，再执行 `openlogos layered enable --format json`
- **THEN** `status` 把 `verify` 列为阻塞项；`enable` 以 1 退出，列出的阻塞项与 `status` 的阻塞项代码与字段路径相同；配置文件字节不变

#### AC-LAYERED-CMD-04：普通提案的验收作为依据
- **GIVEN** 分层已开启；一个没有切片清单的普通提案做了一次未扩大到全量的提案级验收
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** 测试入口按清单收窄（集合外结果行数为 0）时结论为已收窄；照旧执行全量（集合外结果行数大于 0）时结论为未收窄，并在清单中给出提示；两种结论都带该次验收的运行编号

#### AC-LAYERED-CMD-05：只判读最近一次，不回退到更早的记录
- **GIVEN** 连续两次提案级验收：第一次收窄且集合外为 0；第二次因共享改动扩大到全量
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** 结论为无法判断，原因为该次扩大到全量，运行编号是第二次的；不返回第一次的已收窄

#### AC-LAYERED-CMD-06：没有启动测试命令或只读了旧结果时无法判断
- **GIVEN** 最近一次提案级验收是以下之一：主链路小节写错、在执行前判 FAIL；只读取了已有的结果文件
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** 结论都是无法判断，原因分别为没有启动测试命令、只读取了已有结果；不因集合外计数为 0 而报告已收窄

#### AC-LAYERED-CMD-07：集合外有结果即未收窄
- **GIVEN** 最近一次提案级验收启动了测试命令、未扩大到全量
- **WHEN** 该次集合内收到 0 个用例的结果、集合外收到 1 行结果；另一情形为两者都是 0
- **THEN** 前者结论为未收窄（与该次 verify 的警告 `layered_runner_not_narrowed` 一致）；后者结论为无法判断，原因为没有收到任何结果

#### AC-LAYERED-CMD-08：切片 checkpoint、发布级验收与 smoke 不作依据
- **GIVEN** 历史中最近的记录依次是 smoke、发布级验收、切片 checkpoint，更早有一条普通提案的验收
- **THEN** `status` 判读的是那条普通提案的验收

#### AC-LAYERED-CMD-09：验收历史的摘要可选且向后兼容
- **GIVEN** 分层开启的提案级验收、未开启的验收、发布级验收、smoke 各一次；另有一条 0.16.32 之前的 verify 记录
- **THEN** 只有分层开启且完成的提案级验收记录带 `layers` 摘要（扩大级别、执行集合条数、集合内收到结果的用例数、集合外结果行数）；其余记录没有该字段，照常被读取；最近一次是没有摘要的记录时，`status` 报告无法判断并说明原因；verify 的 JSON 输出与验收报告不变

#### AC-LAYERED-CMD-10：`enable` 前置检查不通过时拒绝且不写文件
- **GIVEN** 以下任一：配置文件不存在或无法解析为对象；`verify` 或 `verify.layered` 已存在但不是对象；主链路小节有结构问题；主链路用例超过上限
- **WHEN** 执行 `openlogos layered enable`
- **THEN** 以 1 退出；列出问题并提示先修正；配置文件字节不变

#### AC-LAYERED-CMD-11：`enable` 只写一个字段
- **GIVEN** 配置文件含其他键与 `verify.layered` 的其他字段，分层未开启，没有阻塞项
- **WHEN** 执行 `openlogos layered enable`
- **THEN** `verify.layered.enabled` 为 `true`；其他键的取值与顺序不变；`verify` 或 `verify.layered` 原先不存在时被创建；`enabled` 原值不是布尔时改为 `true`；退出码 0；输出提示测试入口需要按清单选文件才省时

#### AC-LAYERED-CMD-12：已开启、已同步且没有阻塞项时零写入
- **GIVEN** `verify.layered.enabled` 已是 `true`；项目具备开关保护（AC-LAYERED-CMD-19 的检查通过）；AC-LAYERED-CMD-10 所列的前置检查全部通过（没有阻塞项）
- **WHEN** 执行 `openlogos layered enable`
- **THEN** 不写文件（字节与修改时间不变），退出码 0，说明已开启
- **AND** 阻塞项优先于「已开启」：项目具备开关保护、开关已是 `true`、但主链路小节后来被改坏时，按 AC-LAYERED-CMD-10 以 1 退出并列出阻塞项（与 `status` 的阻塞项一致），不报告已开启；文件同样不写，字节与修改时间不变
- **AND** 同步检查优先于以上两者：开关已是 `true`、项目不具备开关保护（如全局 CLI 升级后尚未 sync）时，按 AC-LAYERED-CMD-19 以 1 退出并要求先 sync，不以 0 退出；同时还有主链路问题时仍只报告需要同步，不列阻塞项；文件不写

#### AC-LAYERED-CMD-13：主链路为 0 条时允许开启
- **GIVEN** 全项目没有主链路用例，没有阻塞项
- **WHEN** 执行 `openlogos layered enable`
- **THEN** 写入成功，并提示提案级验收集合只含本提案用例与受影响用例

#### AC-LAYERED-CMD-14：`disable` 只写一个字段，未开启时零写入
- **GIVEN** 分层已开启
- **WHEN** 执行 `openlogos layered disable`
- **THEN** `verify.layered.enabled` 为 `false`，其他内容不变，退出码 0，提示分层收窄已关闭、提案级验收恢复为项目原有的验收范围；提示不把它说成全量
- **AND** 项目配置了按模块限定范围时：关闭并提交后新建一个只改其中一个模块的提案，其验收仍只执行该模块的用例，与提示相符
- **AND** `verify.layered` 不存在或 `enabled` 已是 `false` 时再次执行：不写文件，退出码 0，说明当前未开启
- **AND** 配置无法解析、`verify` 或 `verify.layered` 不是对象时：以 1 退出，字节不变；主链路小节写错不妨碍关闭

#### AC-LAYERED-CMD-15：能审批的宿主上经宿主原生审批执行
- **GIVEN** Claude Code 会话，AI 发起 `openlogos layered enable` 或 `openlogos layered disable`
- **THEN** 权限模式为 `default` / `acceptEdits` 且为独立调用时，guard 交宿主对这一次调用弹出审批，提示文字说明该命令会开启或关闭分层验收（关闭的提示写「恢复为项目原有的验收范围」，不写全量）；其他权限模式、字段缺失、非交互运行、复合形态或内嵌形态一律阻断，提示用户在终端自行执行；有无活跃提案、任何生命周期下结论相同
- **AND** `openlogos layered status` 不受限
- **AND** Cursor 上同口径；既有受限命令（`ignore`、`exempt`、`approve`、`accept`、带 `--force-promote` 的 `deploy`）的结论与提示不变

#### AC-LAYERED-CMD-16：不能审批的宿主上 AI 不能执行开关
- **GIVEN** AI 经 qoder、workbuddy 或 zcode 发起 `openlogos layered enable` 或 `openlogos layered disable`
- **THEN** 适配层拒绝，提示用户在终端执行；initial 生命周期的项目同样拒绝；配置文件不变
- **AND** `openlogos layered status` 不被这条规则拒绝

#### AC-LAYERED-CMD-17：生成指令按宿主能力说明做法，任何生命周期都有
- **GIVEN** `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md，项目生命周期分别为 initial、launched、mixed
- **THEN** 三种项目的生成结果都含一段说明，且只出现一次：开启或关闭分层验收不需要立案；在 Claude Code 与 Cursor 中直接执行命令并经宿主审批；在其他宿主中 AI 不得执行，请用户在终端执行；查看状态用 `openlogos layered status`。中英文各一份；既有的「保护范围配置」条目文字不变；重复 sync 零变化

#### AC-LAYERED-CMD-19：项目的 guard 不是当前版本时拒绝写入
- **GIVEN** 全局 CLI 已升级，一个此前初始化的项目还没有重新 sync：项目内的 guard 是旧版本，不认识开关命令
- **WHEN** 在该项目执行 `openlogos layered enable` 或 `openlogos layered disable`
- **THEN** 以 1 退出，提示先在本项目执行 `openlogos sync`；配置文件字节与修改时间不变
- **AND** `openlogos layered status` 照常执行，并报告项目不具备开关保护，给出的原因与涉及的路径和 `enable` 拒绝时给出的相同
- **AND** 同步戳有效、但某个宿主的注册入口缺失或 guard 文件被改动时（Claude Code、Cursor，以及 Qoder、WorkBuddy、ZCode 的插件注册），`status` 同样报告不具备开关保护，`enable` / `disable` 同样拒绝；`status` 不会在这种状态下显示可以直接开启
- **AND** 执行 `openlogos sync` 之后：项目内的 guard 对这两条命令按 AC-LAYERED-CMD-15 交宿主审批，命令可以执行
- **AND** 从未 sync 过的项目（包括刚 `init` 的项目）、guard 文件被改动或注册条目缺失的项目同样拒绝

#### AC-LAYERED-CMD-18：进入本机全局安装态
- **GIVEN** 本提案部署到 `test` 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.32`，与部署回执、源码候选版本一致；全局 CLI 在一次性项目中可执行三个子命令，并能在普通提案的提案级验收之后报告已收窄与未收窄

### 非目标

- 提供 `shared_paths`、`main_path_max` 的写入命令。这两项决定哪些改动扩大到全量、主链路上限是多少，仍经提案修改。
- `enable` 检查测试入口是否已经适配。未开启时 verify 不注入清单，无从观察。
- 把 `openlogos select-tests` 并入 `layered` 命令族。
- 改变 qoder / workbuddy / zcode 对 `ignore` / `exempt` / `approve` 的既有判定。
- 为 Codex / OpenCode 新建命令拦截机制。
- RunLogos 的入口（显示状态、按钮调用开启命令），另行提出。
- 官网文档页，公开发布时统一补。

### 已知限制

- Codex / OpenCode 没有命令拦截，AI 在这两个宿主上执行开关命令不会被工具层阻止，只由生成指令约束。
- 「已收窄」的含义是「上一次验收没有收到集合外的结果」。执行了集合外的测试文件、但没有上报其结果的测试入口，verify 无从得知，`status` 同样报告已收窄。
- `status` 只判读最近一次提案级验收。最近一次扩大到全量、只读了旧结果或没有启动测试命令时报告无法判断；要得到结论需要再做一次未扩大到全量的提案级验收。
- 入口没有按清单选文件时，开启后验收照常进行，只是不省时。
- 全局 CLI 升级后，每个项目第一次使用开关命令之前要先执行一次 `openlogos sync`；这项检查只确认项目内的 guard 是当前版本，不代替宿主审批。
- 关闭分层后恢复的是项目原有的验收范围，不一定是全量：配置了按模块限定范围的项目仍按模块执行。
- `enable` / `disable` 写入时配置文件按两空格缩进重新序列化，键的顺序与取值不变。

### 追溯

- 功能规格：§2.113。
- 场景：`core-S13-verify-results.md`「S13 分层验收的开启与自检（layered-status-enable）」、`core-S09-change-management.md`「S09 分层验收开关命令受限（layered-status-enable）」。
- 规范：`spec/cli-json-output.md`「`openlogos layered` 命令组」、`spec/test-results.md`「分层验收的开启与自检」、`spec/pretooluse-guard.md`「分层验收开关命令受限」、`spec/cursor-plugin.md` §8、`spec/agents-md.md`「分层验收开关的生成指令」。
- 测试：`core-S13-test-cases.md`（UT-S13-345～369、ST-S13-65～74）、`core-S09-test-cases.md`（UT-S09-507～517）、`core-S08-test-cases.md`（UT-S08-97～100）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-385～392）。
