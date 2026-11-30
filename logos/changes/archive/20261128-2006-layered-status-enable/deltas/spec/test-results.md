## ADDED — 分层验收的开启与自检（layered-status-enable）

> 来源变更：layered-status-enable（功能规格 §2.113）。本节补充「分层验收（layered-verification）」的开启、关闭与自检方式，以及「验收历史留存（verification-history）」中央索引的一个可选字段。分层验收的集合计算、门禁原因与测试入口的义务不变；命令的 JSON 输出见 `spec/cli-json-output.md`「`openlogos layered` 命令组」。

### 开启与关闭

分层验收的开关是 `logos/logos.config.json` 的 `verify.layered.enabled`，缺省为关闭。0.16.32 起用命令修改：

| 命令 | 作用 |
|---|---|
| `openlogos layered enable` | 把开关写为 `true` |
| `openlogos layered disable` | 把开关写为 `false` |

- 两条命令都只写这一个字段，配置文件其他键的取值与顺序不变；开关已经是目标值时不写文件。
- 两条命令都要求本项目已用当前 CLI 执行过 `openlogos sync`：审批由项目内的 guard 执行，全局 CLI 升级后项目内仍是旧 guard 时，命令拒绝写入并提示先 sync（`LAYERED_SYNC_REQUIRED`）。刚 `init`、还没有 sync 的项目同样如此。
- `disable` 之后，提案级验收恢复为项目原有的验收范围：配置了按模块限定范围的项目仍按模块执行，没有配置的项目执行全部用例。关闭不等于回到全量。
- `enable` 先做检查，有以下任一问题时拒绝、不写文件：配置文件无法解析为对象；`verify` 或 `verify.layered` 已存在但不是对象；主链路小节有结构问题；主链路用例超过 `main_path_max`。后两项开启后会让 verify 在执行任何测试之前判 FAIL（`main_path_invalid`、`main_path_over_limit`）。这些检查先于对开关当前取值的判断：开关已是 `true` 而主链路小节后来被改坏时，`enable` 同样拒绝，不报告已开启。
- 配置文件受 guard 保护。AI 代理执行这两条命令时，Claude Code 与 Cursor 由宿主对这一次调用弹出原生审批；其他宿主上 AI 不执行，由用户在终端执行（`spec/pretooluse-guard.md`「分层验收开关命令受限」）。不需要为开关立案。
- `verify.layered.shared_paths` 与 `verify.layered.main_path_max` 没有写入命令，仍经提案修改。
- 有活跃提案时改变开关、使验收配置与提案起点不同，该提案此后的验收按验收配置变化扩大到全量（既有规则；在提案内提交这次改动也不改变提案起点）。命令只在写入后的配置与提案起点确有差异时给出这条提示；改回提案起点的内容后不再扩大，也不再提示。要在开启后马上得到一次收窄的验收，应先开启并提交，再建立提案。

### 自检

`openlogos layered status` 只读、不受 guard 限制，报告：

1. CLI 版本，以及本项目是否具备开关保护：同步戳为当前版本，且各宿主的 guard 文件与注册入口实际在位。这与开关命令写入前做的是同一个检查，不具备时开关命令会要求先 sync，`status` 给出同样的原因；
2. 生效的配置：是否开启、`main_path_max`、`shared_paths` 清单及其来源（缺省清单或项目配置）、取值非法已按缺省值处理的字段；
3. 主链路小节：全项目条数、上限、含小节的文档、结构问题；
4. 上一次验收的测试入口是否收窄；
5. 就绪问题清单：阻塞项（`enable` 会拒绝的问题）与提示。

`status` 与 `enable` 用同一个检查：`status` 列出的阻塞项就是 `enable` 拒绝时列出的项。

### 「入口是否收窄」怎么判定

测试入口有没有按清单收窄，verify 只能从结果文件观察：收到了集合之外的已定义用例的结果，就是没有收窄（「分层验收（layered-verification） > 测试入口的义务」，警告 `layered_runner_not_narrowed`）。`status` 把最近一次的观察读出来：

- **判读哪一次**：验收历史中最近一次提案级 verify。普通提案的验收与切片提案的最终验收都算；切片 checkpoint、发布级验收与 smoke 不算。只判读这一次，不向更早的记录回退。
- **什么时候能判读**：该次验收开启了分层并已完成、确实启动了测试命令（`result_source` 为 `executed`）、没有扩大到全量。
- **结论**：

  | 该次集合外结果行数 | 该次集合内收到结果的用例数 | 结论 |
  |---|---|---|
  | 大于 0 | 任意 | 未收窄 |
  | 0 | 大于 0 | 已收窄 |
  | 0 | 0 | 无法判断 |

- 不能判读时结论是无法判断，并给出原因：没有提案级验收记录、该次已中止、该次没有分层摘要、该次没有启动测试命令、该次只读取了已有结果、该次扩大到全量。
- 「已收窄」的准确含义是「该次验收没有收到集合外的结果」。执行了集合外的测试文件、但没有上报其结果的入口不会被发现。

### 验收历史的 `layers` 摘要

「验收历史留存（verification-history） > 三层数据与字段边界」的中央索引记录（`openlogos/verification-run@1`）新增一个可选字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `layers` | object，可选 | 分层验收的摘要，只供 `openlogos layered status` 判读入口是否收窄 |
| `layers.expansion_level` | `"none"` \| `"module"` \| `"full"` | 该次的扩大级别 |
| `layers.execution_count` | 非负整数 | 该次执行集合的条数 |
| `layers.inside_result_count` | 非负整数 | 执行集合内收到结果的用例数，按用例编号去重 |
| `layers.outside_result_count` | 非负整数 | 集合外结果行数，与 verify 输出的 `layers.outside_result_count` 相同 |

- **谁写**：0.16.32 起，分层开启、提案级、已完成（`outcome: "completed"`）的 verify 记录。普通提案、切片 checkpoint、最终验收都写。
- **谁不写**：未开启分层的 verify、发布级 verify、中止的运行（`outcome: "aborted"`）、smoke。
- 执行前判 FAIL 的记录（`result_source: "none"`）照常写入，两个结果计数为 0；它不能说明入口的行为，由读取方按 `result_source` 排除。
- **读取**：字段存在时四个子字段都必须存在且取值合法，否则该记录按损坏处理（`verification_history_corrupt`）。没有该字段的记录照常读取。
- `schema` 标识不变，旧记录不改写；0.16.32 之前的 CLI 读取时忽略该字段。
- 摘要不含用例编号清单，不改变历史记录的入库规则。verify 的 JSON 输出与验收报告不变。

### 接入顺序建议

1. 全局 CLI 升级后，先在本项目执行一次 `openlogos sync`，并重开 Agent 会话。这一步把项目内的 guard 更新为认识开关命令的版本。
2. `openlogos layered status`：确认项目具备开关保护、没有阻塞项。
3. 让测试入口按清单选文件（「按清单选文件的测试入口（select-eligible-test-files）」）。不做这一步，开启后验收照常进行，只是不省时。
4. 在没有活跃提案时执行 `openlogos layered enable`，并提交配置改动。
5. 之后建立的提案做提案级验收，再执行 `openlogos layered status` 看入口是否收窄。在已有的活跃提案里开启时，该提案的验收会扩大到全量，`status` 报告无法判断。
6. 不再需要分层收窄时 `openlogos layered disable`，验收恢复为项目原有的范围。
