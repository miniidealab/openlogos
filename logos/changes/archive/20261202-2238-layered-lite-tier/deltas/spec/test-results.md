## MODIFIED — 开启与关闭

分层验收的开关是 `logos/logos.config.json` 的 `verify.layered.enabled`，缺省为关闭。0.16.32 起用命令修改：

| 命令 | 作用 |
|---|---|
| `openlogos layered enable` | 把开关写为 `true`，档位为完整档（已有的 `tier` 键写为 `"full"`，没有该键则不创建；移除 `proposal_only`） |
| `openlogos layered enable --lite` | 把开关写为 `true`，档位写为简易档（`tier: "lite"`，移除 `proposal_only`）；0.16.37 起 |
| `openlogos layered enable --lite --proposal-only` | 同上，并写入 `proposal_only: true`（只跑本提案用例）；0.16.37 起 |
| `openlogos layered disable` | 把开关写为 `false`，保留 `tier` 与 `proposal_only` |

- `enable` 至多写 `enabled`、`tier`、`proposal_only` 三个字段，`disable` 只写 `enabled`；配置文件其他键的取值与顺序不变；配置已经是目标时不写文件。`--proposal-only` 不带 `--lite` 是用法错误。档位的含义见「分层验收简易档（layered-lite-tier）」。
- 两条命令都要求本项目已用当前 CLI 执行过 `openlogos sync`：审批由项目内的 guard 执行，全局 CLI 升级后项目内仍是旧 guard 时，命令拒绝写入并提示先 sync（`LAYERED_SYNC_REQUIRED`）。刚 `init`、还没有 sync 的项目同样如此。
- `disable` 之后，提案级验收恢复为项目原有的验收范围：配置了按模块限定范围的项目仍按模块执行，没有配置的项目执行全部用例。关闭不等于回到全量。
- `enable` 先做检查，有以下任一问题时拒绝、不写文件：配置文件无法解析为对象；`verify` 或 `verify.layered` 已存在但不是对象；主链路小节有结构问题；主链路用例超过 `main_path_max`。后两项开启后会让 verify 在执行任何测试之前判 FAIL（`main_path_invalid`、`main_path_over_limit`）；它们按**本次请求的目标档位**判断——目标为 `--lite --proposal-only` 时主链路不参与验收，这两项只作为提示给出、不拒绝，改回带主链路的档位时仍会拒绝。这些检查先于对开关当前取值的判断：开关已是 `true` 而主链路小节后来被改坏时，`enable` 同样拒绝，不报告已开启。
- 配置文件受 guard 保护。AI 代理执行这两条命令时，Claude Code 与 Cursor 由宿主对这一次调用弹出原生审批；其他宿主上 AI 不执行，由用户在终端执行（`spec/pretooluse-guard.md`「分层验收开关命令受限」）。不需要为开关立案。
- `verify.layered.shared_paths` 与 `verify.layered.main_path_max` 没有写入命令，仍经提案修改。
- 有活跃提案时**开启**：开关写入造成的配置差异本身不再使该提案的验收扩大到全量，命令不再给出这条提示（0.16.33 起）。开关的变化按普通的验收配置改动处理（见「共享路径的覆盖声明（shared-path-declared-coverage）」）：配置文件没有被 `shared_paths` 列出时列为没有覆盖，未扩大到全量时给出未验证警告；被带覆盖声明的条目列出时并入声明的场景，不给出该警告。提案声明要求全量等其他原因照常生效。有活跃提案时**关闭**：项目配置了按模块限定范围、且关闭后的验收配置与提案起点不同，该提案此后的验收按未分层的规则回落到全量（在提案内提交这次改动也不改变提案起点），命令给出这条提示；改回提案起点的内容后不再回落，也不再提示；没有配置按模块限定范围的项目关闭后本来就执行全部用例，不给这条提示。

## MODIFIED — 接入顺序建议

1. 全局 CLI 升级后，先在本项目执行一次 `openlogos sync`，并重开 Agent 会话。这一步把项目内的 guard 更新为认识开关命令的版本。
2. `openlogos layered status`：确认项目具备开关保护、没有阻塞项。
3. 让测试入口按清单选文件（「按清单选文件的测试入口（select-eligible-test-files）」）。不做这一步，开启后验收照常进行，只是不省时。**简易档同样如此**：`enable --lite` 只写配置，不改项目的测试命令；测试命令直接是 `vitest run`、`pytest` 的存量项目，开启后每次验收仍会启动全部测试文件。
4. 执行 `openlogos layered enable`（完整档）或 `openlogos layered enable --lite`（简易档），并提交配置改动。有没有活跃提案都可以。
5. 做一次提案级验收，再执行 `openlogos layered status` 看入口是否收窄。要确认真的省了时间，看每个测试文件是否被启动（如各测试文件自己留下的执行记录），不要只看门禁 PASS 或报告里的用例数。在已有的活跃提案里开启时，开关的变化本身不会让该提案的验收扩大到全量（0.16.33 起）；该提案因其他原因全量时（如声明 `shared_change: true`），`status` 仍报告无法判断。
6. 不再需要分层收窄时 `openlogos layered disable`，验收恢复为项目原有的范围。

## ADDED — 分层验收简易档（layered-lite-tier）

> 来源变更：layered-lite-tier（功能规格 §2.118）。本节补充「分层验收（layered-verification）」的档位、空集合门禁、只读的集合预览与全量回归提醒，并修订「分层验收的开启与自检（layered-status-enable）」中的开关命令。测试入口的义务、结果文件格式、收窄通道与发布级验收都不变。JSON 字段见 `spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」。

### 一句话

简易档让提案验收只跑受影响的用例：声明没写好也不退回全量，需要时只跑本提案用例；全量回归移到发布前，用 `openlogos verify --release`。

### 档位

| 档位 | 命令 | 提案验收执行哪些用例 | 「受影响场景」声明缺失或没写好时 |
|---|---|---|---|
| 完整档（缺省） | `openlogos layered enable` | 本提案用例 ∪ 受影响场景的用例 ∪ 主链路用例 | 扩大到按模块；单模块项目即全量 |
| 简易档 | `openlogos layered enable --lite` | 同上 | 不扩大，给出警告 `layered_declaration_not_expanded` |
| 简易档，只跑本提案用例 | `openlogos layered enable --lite --proposal-only` | 本提案用例 | 不扩大 |

- 配置字段：`verify.layered.tier`（`"full"` | `"lite"`，缺省 `"full"`）、`verify.layered.proposal_only`（布尔，缺省 `false`，只在 `tier` 为 `"lite"` 时生效）。取值非法时按缺省值处理并给出 `layered_config_invalid`。
- 档位只影响提案级验收与切片 checkpoint；发布级验收恒为全量。
- 受影响场景的三种来源（提案声明中已识别的场景、delta 触及的场景、共享路径的覆盖声明）在三种档位下算法相同。只跑本提案用例时它们照常算出并写进输出，只是不执行。
- 主链路小节：简易档下有就带上，没有不判 FAIL；写错或超过上限仍在执行任何测试之前判 FAIL。只跑本提案用例时不做这两项判定。

### 什么时候仍然全量

三种档位都一样：

| 情形 | 原因代码 |
|---|---|
| 没有活跃提案 | `no_active_change` |
| 提案起点不可用：不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达、差异计算失败 | `base_ref_unavailable` |
| 提案声明 `shared_change: true` | `shared_change_declared` |

提案起点不可用时算不出改动文件，共享路径的改动无从识别；而不是 git 仓库的项目也无法执行发布级验收，没有补跑全量回归的途径，所以这一条不随档位放宽。

### 集合为空不放行

分层开启（两个档位都适用）、没有扩大到全量，而算出的验收集合里一条用例都没有时，verify 判 FAIL，原因 `layered_set_empty`：

- 在执行任何预跑命令之前判定，不执行测试命令、不读取结果文件，验收历史 `result_source` 为 `none`。结果文件不存在（项目从未跑过测试）时结论相同，不以「没有测试结果」中止，也不创建结果文件。
- 报告提示补救办法：为本次改动补充或修改测试用例；或在提案「受影响场景」段声明受波及的场景；确实要跑全部用例时声明 `shared_change: true`。
- 完整档此前在这种情况下会照常执行并可能通过，0.16.37 起改判 FAIL。
- 活跃提案上按普通的 Gate FAIL 计入修复迭代。

### 交付前自测的清单：`openlogos layered status` 的 `plan`

agent 交付前自测只跑本次验收会执行的用例。清单从 `openlogos layered status --format json` 的 `plan` 读取：

- `plan.eligible_test_ids` 是此刻运行提案级 `openlogos verify` 将执行的用例；它与 verify 用同一份计算，配置、提案文件与工作区不变时两者相同。
- 多切片提案的清单只含当前切片可执行的用例；后续切片尚未实现的用例列在 `plan.pending_test_ids`，不在清单内。扩大级别为 `full` 时也是这样：扩大级别只是说明信息，不覆盖清单；全量回归由全部切片完成后的 final verify 承担。
- 命令只读：不执行测试命令、不做环境预检、不写验收历史与切片 checkpoint、不改任何文件。
- 不要为了取得清单运行 `openlogos verify`：那是正式验收，会写验收历史，并可能形成切片 checkpoint。
- `plan` 不是验收证据，不能代替 `openlogos verify`。
- 分层未开启或没有活跃提案时 `plan` 为 `null`；`plan.gate_block` 不为 `null` 时，表示此刻运行 verify 会在执行前以该原因判 FAIL。

把清单交给测试入口的方式与 verify 相同：设置环境变量 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 为清单的 JSON 数组后执行项目的测试入口（「按清单选文件的测试入口（select-eligible-test-files）」）。

### 全量回归提醒

分层开启后，提案级验收报告、`openlogos verify --format json`、`openlogos layered status` 与 `openlogos status` 都给出一条提醒：当前代码线、当前平台上，有几个提案有过提案级通过、但还没有被发布级通过覆盖。

- **依据**：验收历史中，当前平台、门禁 PASS、提交等于当前 HEAD 或是其祖先的发布级记录里最新的一条。
- **逐提案判断**：对每个提案先筛出当前代码线上的提案级通过记录，再取最近一次；它的提交等于依据记录的提交或是其祖先时算已覆盖。提交号与依据记录相同时，看那次提案级验收采集的业务工作区状态 `inputs_dirty`：干净算已覆盖，有业务改动算未覆盖，无法确认（0.16.37 之前的记录）算未覆盖并单独标出。`inputs_dirty` 与发布级验收用同一口径：未跟踪且未忽略的文件算改动，verify 自己更新的验收产物不算。
- 另一分支、另一平台的发布级通过不消除当前代码线上的未覆盖；另一分支上同一提案较晚的提案级通过也不消除。
- 一条当前代码线记录都没有的提案单独列出（`unattributed`），不计入未覆盖数。
- 切片 checkpoint 的通过不算提案通过。
- 不是 git 仓库、或祖先关系无法判断时不给计数，并写明原因。
- **只提醒**：不改变门禁结论与退出码。需要硬约束的项目使用部署前的发布级验收门禁（`require_release_pass`）。

消除未覆盖的办法只有一个：在包含这些提案的提交上执行 `openlogos verify --release` 并通过。

### 验收历史的 `layers` 摘要

「分层验收的开启与自检（layered-status-enable） > 验收历史的 `layers` 摘要」的字段增加一项：

| 字段 | 类型 | 说明 |
|---|---|---|
| `layers.tier` | `"full"` \| `"lite"` | 该次验收的档位。0.16.37 起写入 `layers` 摘要的记录恒带该字段；没有该字段的旧记录按 `"full"` 读取，存在但取值非法时该记录按损坏记录处理 |

中央索引记录另增加一个可选顶层字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `inputs_dirty` | boolean \| null，可选 | 该次验收时业务工作区是否有改动：已跟踪文件的改动或未跟踪且未忽略的文件，不含提案目录、验收产物与 guard 状态；与发布级验收的「工作区干净」同一判定。0.16.37 起提案级 verify 记录恒写入（不论是否开启分层），非 git 项目为 `null`；发布级与 smoke 记录不写。存在但不是布尔或 `null` 时该记录按损坏记录处理 |

它只用于全量回归提醒的覆盖判断；既有的 `commit.dirty` 含义不变。`schema` 标识不变，旧记录不改写。

### 存量项目怎么才能真的省时

`openlogos layered enable`（任一档位）只写配置，不改项目的测试命令。测试命令直接运行测试框架的项目，开启后的表现：

| 阶段 | 门禁结论 | 实际启动的测试文件 | `openlogos layered status` |
|---|---|---|---|
| 开启、未接入按清单选文件的入口 | 正确 | 全部 | 入口未收窄（收到了集合外的结果时） |
| 按入口模板接入之后 | 正确 | 只有被选中用例所在的文件 | 入口已收窄 |

- 接入方法见「按清单选文件的测试入口（select-eligible-test-files）」：vitest 用 Node 入口、vitest 配置函数、vitest runner 与配置接法；pytest 用 Python 入口与收集阶段筛选。
- 验证是否省时，看每个测试文件是否被启动——例如让每个测试文件在被执行时各自留下一条执行记录。门禁 PASS 与报告里的用例数不能证明没有多跑。
- jest 与 JUnit（Maven / Gradle）没有入口模板：这类项目门禁结论正确，但测试仍全量执行。

### 升级与兼容

- 未开启分层的项目：行为不变。
- 已开启、配置中没有 `tier` 的项目：按完整档；扩大规则不变，多出「集合为空不放行」与新增的输出字段、全量回归提醒。
- 全局 CLI 升级后，使用开关命令之前照旧先在项目执行一次 `openlogos sync`。
