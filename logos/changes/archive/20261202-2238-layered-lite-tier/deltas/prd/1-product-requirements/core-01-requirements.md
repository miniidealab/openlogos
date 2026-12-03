## ADDED — verify 分层验收简易档需求（layered-lite-tier）

> 来源：Team 需求池 openlogos #15「verify 简易分层验收：提案验收只跑受影响用例，全量回归移到发布前」（决策 C01～C06）。规则权威见功能规格 §2.118。本补充在分层验收（§2.109）上增加一个可选档位，并补上空集合门禁、只读的集合预览与全量回归提醒。未开启分层验收的项目行为不变；使用完整档的项目只多出「集合为空判 FAIL」一条（C06）。

### 场景定义

- **触发条件**：用户反馈，对项目做小改动时按流程每个提案都跑全部测试用例，token 与时间消耗都偏高。这些项目都没有开启分层验收，原因是现有分层验收对它们几乎用不上：
  - 提案的「受影响场景」段缺失或没写好时，范围扩大到按模块；单模块项目按模块就是全量。
  - agent 交付前自测与分层开关无关，开启分层后仍会在会话里自跑全量。
  - 算出的验收集合为空时不判失败，「没跑任何用例就通过」。
  - 提案验收变窄后，没有任何地方提示离上一次全量通过已经积累了多少提案。
- **用户价值**：
  - 一条命令开启简易档：提案验收只跑本提案用例、已识别受影响场景的用例与主链路用例，声明没写好也不退回全量。
  - 需要更省时可以只跑本提案用例。
  - 没有任何用例时验收不通过，必须补用例或声明场景。
  - agent 交付前自测只跑本次集合内的用例，清单可以只读取得。
  - 随时看得到当前代码线上还有几个提案没有被发布级通过覆盖。
- **优先级**：P1
- **主路径**：`openlogos layered status` 查看是否就绪 → 按「按清单选文件的测试入口」接入测试入口 → `openlogos layered enable --lite`（宿主审批）→ 提案推进：agent 交付前从 `openlogos layered status --format json` 读清单并自测 → `openlogos verify` 只执行集合内用例 → 报告与 `openlogos status` 给出全量回归提醒 → 发布前 `openlogos verify --release`。

### 定义

| 概念 | 定义 |
|---|---|
| 档位 | `logos/logos.config.json` 的 `verify.layered.tier`：`full`（完整档，缺省）或 `lite`（简易档）。只在分层开启时起作用 |
| 只跑本提案用例 | `verify.layered.proposal_only`（布尔，缺省 `false`）；只在简易档下生效 |
| 本提案用例 C、受影响场景 AS、受影响用例 A、主链路用例 MP、提案集合 P | 沿用 §2.109.5、§2.109.6 的定义 |
| 声明不可用 | 提案「受影响场景」段的状态为 `missing`、`invalid`、`unknown` 或 `scenario_unknown`（§2.109.4） |
| 提案起点不可用 | 不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达或差异计算失败（§2.96.6 的同一判定） |
| 集合为空 | 分层开启、未扩大到全量，且提案集合 P 没有任何用例 |
| 集合预览 | `openlogos layered status --format json` 的 `plan`：此刻运行提案级 verify 将执行的用例清单，只读 |
| 当前代码线 | 当前 HEAD 提交及其全部祖先提交 |
| 当前平台 | `<process.platform>-<process.arch>`，与发布级验收记录的平台同一取法 |
| 全量回归提醒 | 当前代码线、当前平台上，有过提案级通过、但还没有被发布级通过覆盖的提案数及其依据 |
| 存量项目 | 测试命令直接运行测试框架（如 `vitest run`、`pytest`）、没有接入按清单选文件入口的项目 |

### 验收条件

#### AC-LAYERED-LITE-01：未开启或使用完整档的项目行为不变
- **GIVEN** 一个项目，`verify.layered.enabled` 为 `false`（或缺省），或为 `true` 且 `tier` 缺省或为 `full`
- **WHEN** 执行 `openlogos verify`，提案集合不为空
- **THEN** 验收集合、扩大规则、门禁结论、原因代码与 0.16.36 相同：未开启时不输出 `layers`；完整档下声明不可用仍扩大到按模块
- **AND** 配置中写了 `proposal_only: true` 而 `tier` 不是 `lite` 时，该字段不生效

#### AC-LAYERED-LITE-02：`enable --lite` 写入档位
- **GIVEN** 一个已 sync、没有阻塞项的项目
- **WHEN** 执行 `openlogos layered enable --lite`
- **THEN** `verify.layered.enabled` 为 `true`、`tier` 为 `"lite"`，配置中没有 `proposal_only`；其他键及其顺序与取值不变
- **AND** 执行 `openlogos layered enable --lite --proposal-only` 时另写入 `proposal_only: true`
- **AND** 简易档项目执行不带参数的 `openlogos layered enable` 时，`tier` 写回 `"full"` 并移除 `proposal_only`；此前没有档位字段的项目执行同一命令时只有 `enabled` 变化，不新增 `tier` 键
- **AND** `--proposal-only` 不带 `--lite` 时按用法错误以 1 退出，不写文件
- **AND** `openlogos layered disable` 只把 `enabled` 写为 `false`，保留 `tier` 与 `proposal_only`
- **AND** 配置已经是本次请求的档位时不写文件，以 0 退出

#### AC-LAYERED-LITE-03：简易档的提案集合
- **GIVEN** 简易档已开启，活跃提案的起点可用、声明可用且未要求全量
- **WHEN** 执行 `openlogos verify`
- **THEN** 提案集合为「本提案用例 ∪ 受影响场景的自动化用例 ∪ 主链路用例」，与完整档在同一条件下的集合相同；受影响场景的三种来源（声明、delta 触及、共享路径覆盖声明）都计入
- **AND** 没有主链路小节时集合不含主链路层，不因此判 FAIL；主链路小节写错或超过上限时仍在执行预跑命令之前判 FAIL

#### AC-LAYERED-LITE-04：声明不可用时不扩大
- **GIVEN** 简易档已开启，一个有两个场景的单模块项目，活跃提案的起点可用，「受影响场景」段缺失、未填写、写成 `unknown` 或引用了不存在的场景
- **WHEN** 执行 `openlogos verify`
- **THEN** 扩大级别为 `none`，只执行本提案用例、delta 触及场景与声明中已识别场景的用例、主链路用例；另一个场景的用例不执行
- **AND** 输出照常给出声明的状态，并给出警告，说明声明不可用、本次没有按它扩大范围
- **AND** 同一项目改用完整档时，范围扩大到按模块（单模块项目即全量）

#### AC-LAYERED-LITE-05：仍为全量的三种情形
- **GIVEN** 简易档已开启（含 `proposal_only`）
- **WHEN** 没有活跃提案；或提案起点不可用；或提案声明 `shared_change: true`
- **THEN** 验收集合为全部自动化用例，扩大级别为 `full`，原因代码与完整档相同
- **AND** 用 AC-LAYERED-LITE-04 的同一个项目对照：起点可读且缺声明时只执行选中的用例，起点不可用时执行全部用例

#### AC-LAYERED-LITE-06：只跑本提案用例
- **GIVEN** 简易档已开启且 `proposal_only` 为 `true`，活跃提案未扩大到全量
- **WHEN** 执行 `openlogos verify`
- **THEN** 提案集合只含本提案用例；受影响场景与主链路的用例不执行
- **AND** 主链路小节写错或超过上限时不判 FAIL
- **AND** 输出仍列出受影响场景及其来源，供人了解本次没有回归的范围

#### AC-LAYERED-LITE-07：集合为空判 FAIL
- **GIVEN** 分层已开启（简易档或完整档），活跃提案未扩大到全量，提案集合没有任何用例
- **WHEN** 执行 `openlogos verify`
- **THEN** 门禁 FAIL，原因 `layered_set_empty`；不执行任何预跑命令、不读取结果文件；报告写明原因，并提示补充或修改测试用例，或在「受影响场景」段声明场景
- **AND** 不写 `VERIFY_PASS`
- **AND** 结果文件不存在（项目从未生成过结果）与已有旧结果文件两种情况下，门禁原因、验收报告与验收历史的结果来源都相同；不以「没有测试结果」中止
- **AND** 扩大到全量时与分层未开启时不适用这一条

#### AC-LAYERED-LITE-08：切片 checkpoint 的基线部分
- **GIVEN** 简易档已开启，一个多切片提案，切片清单的范围为 `baseline`
- **WHEN** 执行某一片的 checkpoint
- **THEN** 基线部分按简易档的受影响用例与主链路用例计算；声明不可用时不扩大
- **AND** `proposal_only` 为 `true` 时基线部分为空，只验收已确认切片与本片的 owned 用例
- **AND** 范围为 `owned` 的清单不受档位影响

#### AC-LAYERED-LITE-09：开启前自检按目标档位判断主链路
- **GIVEN** 一个主链路用例条数超过上限（或主链路小节写错）的项目
- **WHEN** 执行 `openlogos layered enable --lite --proposal-only`
- **THEN** 开启成功，主链路问题作为提示给出，不拒绝
- **AND** 之后执行 `openlogos layered enable --lite` 或不带参数的 `openlogos layered enable` 时被拒绝并列出主链路问题，配置文件不变
- **AND** `openlogos layered status` 按配置中的实际档位给出主链路两项是阻塞项还是提示

#### AC-LAYERED-LITE-10：只读的集合预览
- **GIVEN** 分层已开启，有活跃提案
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** 输出 `plan`：档位、是否只跑本提案用例、扩大级别及原因、此刻运行提案级 verify 将执行的用例清单；清单与随后执行的 `openlogos verify` 的执行集合相同
- **AND** 命令不执行预跑命令，不写验收历史、切片 checkpoint 与任何文件
- **AND** 多切片提案的清单只含当前切片可执行的用例，后续切片尚未实现的用例单独列出、不在清单内；扩大级别为 `full`、范围为 `owned` 时同样如此
- **AND** 分层未开启或没有活跃提案时 `plan` 为 `null`

#### AC-LAYERED-LITE-11：交付前自测只跑集合内的用例
- **GIVEN** 分层已开启的项目，agent 按 code-implementor 技能实现一个提案或一个切片
- **WHEN** 交付前自测
- **THEN** 技能要求从 `openlogos layered status --format json` 的 `plan` 读取清单，只运行清单内用例对应的测试，不自跑全量；不得为取得清单运行 `openlogos verify`
- **AND** 自测始终以清单为准，扩大级别不覆盖清单
- **AND** 自测的范围以用例为单位：清单内的用例与清单外的用例（如后续切片的用例）写在同一个测试文件时，技能要求经已接入的测试入口执行，或用框架能精确定位单条用例的选择器执行，不得以整文件执行代替；实际只有清单内的用例被执行
- **AND** 已接入的测试入口在选不出文件时会改为执行原测试命令（如清单内用例的编号在运行时拼出）。技能要求在执行入口之前先用只读的 `openlogos select-tests --format json` 确认这一轮会收窄；不会收窄时不执行入口，改用单条用例选择器，或报告具体原因并停止这次自测。这种情形下清单外的用例（含后续切片的用例）始终没有被启动。正式 verify 的既有回退规则不变
- **AND** 分层未开启时技能的既有自测规则不变

#### AC-LAYERED-LITE-12：全量回归提醒按提交覆盖关系计数
- **GIVEN** 分层已开启的 git 项目，验收历史中有若干提案级与发布级记录
- **WHEN** 计算全量回归提醒
- **THEN** 依据记录取「当前平台、门禁 PASS、提交等于当前 HEAD 或是其祖先」的发布级记录中最新的一条
- **AND** 对每个提案，先筛出当前代码线上的提案级 PASS 记录，再取最近一次；它的提交等于依据记录的提交或是其祖先时算已覆盖，否则算未覆盖
- **AND** 该提案级记录的提交号与依据记录相同时，按那次验收采集的业务工作区状态判断：业务工作区干净算已覆盖；有业务改动算未覆盖；无法确认（0.16.37 之前的记录）算未覆盖并单独标出
- **AND** 业务工作区状态与发布级验收用同一口径：未跟踪且未忽略的文件算改动，verify 自己更新的验收产物不算。业务工作区干净、只有受版本控制的验收报告被 verify 更新时，同一提交上的发布级通过消除该提案的未覆盖；唯一的业务改动是未跟踪的新源码文件时，同一提交上此前的发布级通过不消除
- **AND** 一条当前代码线记录都没有的提案单独列出，不计入未覆盖数
- **AND** 另一分支上不包含该提案提交的发布级 PASS、另一平台的发布级 PASS，都不消除当前代码线上的未覆盖；另一分支上同一提案较晚的提案级 PASS 也不消除
- **AND** 当前代码线在本平台没有发布级 PASS 时，当前代码线上的提案全部算未覆盖，并说明尚无发布级通过记录
- **AND** 不是 git 仓库或祖先关系无法计算时不给出计数，并说明原因

#### AC-LAYERED-LITE-13：全量回归提醒的展示
- **GIVEN** 分层已开启（任一档位）
- **THEN** 提案级验收报告、`openlogos verify --format json`、`openlogos layered status` 与 `openlogos status` 都给出全量回归提醒：未覆盖的提案数与名称、依据的发布级提交与平台，并提示用 `openlogos verify --release` 做全量回归
- **AND** 提醒不改变门禁结论与退出码
- **AND** 分层未开启时四处都不出现

#### AC-LAYERED-LITE-14：guard 的确认提示按档位区分
- **GIVEN** Claude Code 或 Cursor 中，AI 发起 `openlogos layered enable --lite` 或 `openlogos layered enable --lite --proposal-only`
- **THEN** 仍按分层开关的受限命令交宿主审批；审批提示写明将开启的是简易档、提案验收会执行哪些用例、声明不可用时不再扩大范围、全量回归须在发布前完成；带 `--proposal-only` 时写明只执行本提案用例
- **AND** 不带 `--lite` 的 `enable` 与 `disable` 的提示文字不变
- **AND** 不能保证审批的宿主（qoder、workbuddy、zcode）对带新参数的命令同样拒绝

#### AC-LAYERED-LITE-15：生成指令补充简易档命令
- **GIVEN** `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md
- **THEN** 「分层验收开关」一段写明简易档的两条命令（`openlogos layered enable --lite`、`openlogos layered enable --lite --proposal-only`）与完整档命令受同样的限制；三种生命周期视图都有，只出现一次；重复 sync 零变化

#### AC-LAYERED-LITE-16：存量项目接入后才省时
- **GIVEN** 一个测试命令直接是 `vitest run`、没有接入按清单选文件入口的项目，有两个测试文件，各自在被执行时留下一条执行记录
- **WHEN** 开启简易档后做一次只涉及其中一个用例的提案级验收
- **THEN** 门禁结论正确，但两个测试文件都留下了执行记录；`openlogos layered status` 报告入口未收窄；`enable` 的输出给出测试入口须按清单选文件的提示
- **WHEN** 按 `spec/test-results.md`「按清单选文件的测试入口」的入口模板与 vitest 配置接法接入后，再做同一次验收
- **THEN** 只有被选中用例所在的测试文件留下执行记录；`openlogos layered status` 报告入口已收窄
- **AND** `enable` 不改写项目的测试命令

#### AC-LAYERED-LITE-17：报告与验收历史记录档位
- **GIVEN** 简易档下的一次提案级验收
- **THEN** 验收报告的级别为「提案级（简易）」，并写明是否只跑本提案用例；`data.layers.tier` 为 `"lite"`；验收历史的 `layers` 摘要记录档位
- **AND** 没有档位字段的旧历史记录按完整档读取

#### AC-LAYERED-LITE-18：进入本机全局安装态
- **GIVEN** 本提案部署到 `test` 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.37`，与部署回执、源码候选版本一致；全局 CLI 在一次性项目中可开启简易档，并完成 AC-LAYERED-LITE-04～07、09、10、13、16 所述的观测

### 非目标

- jest 与 JUnit（Maven / Gradle）的测试入口适配，另立需求（openlogos #16、#17）。
- 把全量回归提醒做成门禁。需要硬约束的项目沿用部署前的发布级验收门禁（`require_release_pass`）。
- 改动缺省值：`enabled` 仍缺省 `false`，`tier` 缺省 `full`。
- 自动推断代码文件到场景的映射。
- smoke 分层。
- 让 `enable` 改写项目的测试命令，或新增测试入口的接入机制。
- 提供档位之外的 `verify.layered` 字段写入命令。

### 已知限制

- 节省多少取决于测试入口是否按清单收窄。开启只写配置；存量项目要先接入入口，`openlogos layered status` 会指出入口是否已收窄。jest 与 JUnit 项目在对应需求完成前门禁结论正确，但测试仍会全量执行。
- 非 git 项目、guard 缺 `baseRef` 的旧提案开启简易档后仍为全量。
- 简易档下声明不可用时，未被识别的受影响场景不会被回归，要到发布级验收才会发现问题；只跑本提案用例时同场景的既有用例也不回归。
- 全量回归提醒只看本机可读的验收历史与本地 git 对象：提案级记录的提交号是依据记录提交的严格祖先时按已覆盖处理，即使那次验收时有业务改动，也不核对那些改动最终是否进入了被覆盖的提交。0.16.37 之前的验收记录没有业务工作区状态，提交号与依据记录相同时按未覆盖处理。
- Codex / OpenCode 没有命令拦截，开关命令只由生成指令约束（既有限制）。

### 追溯

- 功能规格：§2.118；修改 §2.109.2、§2.109.7、§2.109.10、§2.113.1、§2.113.2、§2.113.6。
- 架构：`core-01-architecture-overview.md`「60.8 简易档」。
- 场景：`core-S13-verify-results.md`「S13 分层验收简易档：提案级集合、空集合与全量回归提醒（layered-lite-tier）」、`core-S09-change-management.md`「S09 分层验收开关的档位参数（layered-lite-tier）」、`core-S11-status.md`「S11 status 的全量回归提醒（layered-lite-tier）」。
- 规范：`spec/test-results.md`「分层验收简易档（layered-lite-tier）」、`spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」、`spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」、`spec/agents-md.md`「分层验收开关的生成指令」。
- 技能：`skills/code-implementor/SKILL.md`。
- 测试：`core-S13-test-cases.md`「S13 分层验收简易档测试（layered-lite-tier）」、`core-S09-test-cases.md`「S09 分层验收开关的档位参数测试（layered-lite-tier）」、`core-S11-test-cases.md`「S11 status 全量回归提醒测试（layered-lite-tier）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.37 分层验收简易档安装态 smoke」。
