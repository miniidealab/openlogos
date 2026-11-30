## ADDED — S13 分层验收的开启与自检（layered-status-enable）

> 来源变更：layered-status-enable（Team 需求池 openlogos #9 的第 2 件事）。规则权威见功能规格 §2.113。本节描述 `openlogos layered status|enable|disable` 三个命令，以及提案级验收向验收历史写入分层摘要的一步；「S13 分层验收：提案级三层集合」中 verify 的集合计算、门禁判定与输出都不变。开关命令的 guard 受限处理见 `core-S09-change-management.md`「S09 分层验收开关命令受限（layered-status-enable）」。

### 场景目标

用户用一条命令了解项目能不能开启分层验收、开启后测试入口有没有按清单收窄，并用一条命令开启或关闭，不必为改一个布尔值立案。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| User | 用户或经宿主审批的 AI 代理 | 发起三个子命令 |
| Layered | `openlogos layered` | 本场景新增的命令族 |
| Check | 只读检查函数 | 读原始配置与主链路小节，给出阻塞项与提示；`status`、`enable`、`disable` 共用 |
| Config | `logos/logos.config.json` | 开关所在的配置文件 |
| Docs | 测试用例文档 | `logos/resources/test/` 下的主链路小节 |
| Verify | `openlogos verify` | 提案级验收；本场景只增加「写入分层摘要」一步 |
| History | 验收历史中央索引 | verify 记录，新增可选字段 `layers` |
| Stamp | 托管资产状态 | `logos/.openlogos-sync.json` 同步戳与项目内的 guard 文件、hook 注册；由 `openlogos sync` 写入 |

### 前置条件

- 项目已初始化，命令在项目根执行。
- `enable` / `disable` 由 AI 代理发起时，已按 S09 的受限命令处理获得宿主审批；由用户在终端发起时不经 guard。
- `enable` / `disable` 要求本项目已用当前 CLI 执行过 `openlogos sync`（EX-13.121）。

### 成功后置条件

- `status`：没有写任何文件；输出五部分内容与就绪问题清单。
- `enable`：`verify.layered.enabled` 为 `true`，配置文件其他键的取值与顺序不变；原本已开启时文件未被写入。
- `disable`：`verify.layered.enabled` 为 `false`，其他内容不变；原本未开启时文件未被写入。
- 项目的托管资产不是当前 CLI 的版本时，`enable` 与 `disable` 都没有写文件。
- 分层开启且完成的提案级验收，其历史记录带 `layers` 摘要。

### 时序图

```mermaid
sequenceDiagram
    participant User as 用户 / AI 代理
    participant Layered as openlogos layered
    participant Check as 只读检查
    participant Config as logos.config.json
    participant Docs as 测试用例文档
    participant Verify as openlogos verify
    participant History as 验收历史

    User->>Layered: Step 1: layered status
    Layered->>Check: Step 2: 读取原始配置，检查 verify / verify.layered 的类型
    Check->>Config: Step 3: 读取并解析
    Check->>Docs: Step 4: 读取主链路小节，核对结构与上限
    Check-->>Layered: Step 5: 生效配置、主链路、阻塞项与提示
    Layered->>History: Step 6: 读取中央索引，选最近一次提案级验收
    Layered->>Layered: Step 7: 判读这一条：已收窄 / 未收窄 / 无法判断
    Layered-->>User: Step 8: 输出五部分（含托管资产状态）与就绪问题清单，退出码 0

    User->>Layered: Step 9: layered enable（AI 发起时已经宿主审批）
    Layered->>Check: Step 10: 确认托管资产为当前版本，再做同一检查
    alt 托管资产不是当前版本
        Layered-->>User: Step 10a: 提示先执行 openlogos sync，以 1 退出，不写文件
    else 有阻塞项
        Layered-->>User: Step 11: 列出阻塞项，以 1 退出，不写文件
    else 已经开启
        Layered-->>User: Step 12: 说明已开启，以 0 退出，不写文件
    else 可以开启
        Layered->>Config: Step 13: 只把 verify.layered.enabled 写为 true（原子替换）
        Layered-->>User: Step 14: 输出结果与提示，以 0 退出
    end

    User->>Verify: Step 15: 提案级验收
    Verify->>Verify: Step 16: 计算提案集合，注入清单，执行并判定（既有步骤，不变）
    Verify->>History: Step 17: 写历史记录，附 layers 摘要
    User->>Layered: Step 18: layered status
    Layered-->>User: Step 19: 上一次验收的入口是否收窄，带运行编号

    User->>Layered: Step 20: layered disable（AI 发起时已经宿主审批）
    Layered->>Check: Step 21: 确认托管资产为当前版本，再只检查配置结构
    alt 本来未开启
        Layered-->>User: Step 22: 说明未开启，以 0 退出，不写文件
    else 已开启
        Layered->>Config: Step 23: 只把 verify.layered.enabled 写为 false
        Layered-->>User: Step 24: 输出结果与提示，以 0 退出
    end
```

### 步骤说明

1. **User** 执行 `openlogos layered status`（Step 1）。命令只读，有无活跃提案都可执行。
2. **Check** 直接读取配置文件的原始 JSON（Step 2、3）。文件不存在、不是合法 JSON 或根不是对象时，命令以 1 退出（EX-13.99）。`verify` 或 `verify.layered` 已存在但不是对象时记为阻塞项（EX-13.100、EX-13.101）；`verify.layered` 下取值非法的子字段记为提示，生效值按缺省处理（EX-13.119）。
3. **Check** 读取全部测试用例文档的主链路小节（Step 4），判据与 verify 的 `main_path_invalid`、`main_path_over_limit` 相同：结构问题逐个记为阻塞项（EX-13.102），条数超过生效上限记为阻塞项（EX-13.103）。
4. **Check** 返回生效配置（是否开启、`main_path_max`、`shared_paths` 及其来源、非法字段）、主链路信息与清单（Step 5）。
5. **Layered** 读取验收历史中央索引，按开始时间倒序取第一条提案级、非切片 checkpoint 的 verify 记录（Step 6）。普通提案的记录（`verify_mode` 为 `null`）与切片提案的最终验收都算（EX-13.116）；checkpoint、发布级与 smoke 记录不算（EX-13.117）；损坏的记录被跳过并给出警告（EX-13.118）。
6. **Layered** 只判读选中的这一条（Step 7），顺序见功能规格 §2.113.4：没有记录、已中止、没有摘要、没有启动测试命令、只读了旧结果、扩大到全量时为无法判断（EX-13.108～EX-13.112、EX-13.115）；否则集合外有结果即未收窄（EX-13.114），集合外为 0 且集合内有结果为已收窄，两者都为 0 为无法判断（EX-13.113）。不向更早的记录回退（EX-13.109）。
7. **Layered** 输出报告并以 0 退出（Step 8）。结论为未收窄时清单多一项提示。
8. **User** 执行 `openlogos layered enable`（Step 9）。**Layered** 先确认本项目的托管资产是当前 CLI 的版本：同步戳为 `current`，项目内的 guard 文件与随包副本一致、hook 注册存在；不满足时提示先执行 `openlogos sync`，以 1 退出，不写文件（Step 10、10a、EX-13.121）。然后调用同一检查。有阻塞项时列出并以 1 退出，文件字节不变（Step 11）；列出的阻塞项与 `status` 的阻塞项逐项相同。这几项检查都先于对开关当前取值的判断：开关已是 `true` 而有阻塞项时同样以 1 退出（EX-13.122）。
9. 检查全部通过、且开关已是 `true` 时，不写文件，以 0 退出（Step 12、EX-13.105）。
10. 否则 **Layered** 只把 `verify.layered.enabled` 写为 `true`（Step 13）：缺失的 `verify`、`verify.layered` 被创建，其他键的取值与顺序不变，原子替换。写入失败时以 1 退出，原文件不变（EX-13.107）。成功后输出提示（Step 14）：测试入口需要按清单选文件；主链路为 0 条时的提示（EX-13.104）；有活跃提案时，该提案的下一次验收会扩大到全量——开关所在的 `verify` 配置相对提案起点发生了变化，在同一提案内再提交也不改变这一点（EX-13.123）。要在开启后立即看到收窄的验收，应先开启并提交，再建立提案。
11. **User** 做一次提案级验收（Step 15）。**Verify** 的集合计算、清单注入、执行与判定不变（Step 16）。
12. **Verify** 写历史记录时，分层开启且 `outcome` 为 `completed` 的提案级记录附 `layers` 摘要（Step 17）：扩大级别、执行集合条数、集合内收到结果的用例数、集合外结果行数。未开启的验收、发布级验收、中止的运行与 smoke 不写。
13. **User** 再次执行 `status`（Step 18、19），得到这次验收的结论与运行编号。
14. **User** 执行 `openlogos layered disable`（Step 20）。**Layered** 同样先确认托管资产为当前版本（EX-13.121），再只检查配置结构（Step 21），不看主链路。开关不存在或已是 `false` 时不写文件，以 0 退出（Step 22、EX-13.106）；否则只把它写为 `false`（Step 23、24），提示分层收窄已关闭、提案级验收恢复为项目原有的验收范围。原有的范围不一定是全量：配置了按模块限定范围的项目仍按模块执行（EX-13.124）。
15. 命令不带子命令、带未知子命令或选项有误时输出用法，以 1 退出（EX-13.120）。

### 异常与边界

#### EX-13.99：配置文件不存在或无法解析
- **触发条件**：`logos/logos.config.json` 不存在、不是合法 JSON，或根不是对象。
- **期望响应**：三个子命令都以 1 退出，错误码 `LAYERED_CONFIG_UNREADABLE`。
- **副作用**：无。

#### EX-13.100：`verify` 不是对象
- **触发条件**：`verify` 已存在，值为字符串、数组、数字、布尔或 `null`。
- **期望响应**：`status` 退出码 0，清单含阻塞项 `verify_not_object`（`field: "verify"`），配置一栏给出缺省生效值；`enable` 与 `disable` 以 1 退出（`LAYERED_NOT_READY`），阻塞项相同。
- **副作用**：配置文件字节不变。

#### EX-13.101：`verify.layered` 不是对象
- **触发条件**：`verify` 是对象，`verify.layered` 已存在但不是对象。
- **期望响应**：同 EX-13.100，阻塞项为 `layered_not_object`（`field: "verify.layered"`）。
- **副作用**：配置文件字节不变。

#### EX-13.102：主链路小节写错
- **触发条件**：任一测试用例文档的主链路小节有结构问题（未定义的编号、人工用例、非 UT / ST、重复编号、重复小节、列表项没有编号）。
- **期望响应**：`status` 每个问题列一项阻塞项 `main_path_invalid`，带文档、编号、行号与问题代码；`enable` 以 1 退出并列出相同的项，提示先修正。`disable` 不受影响。
- **副作用**：`enable` 不写文件。

#### EX-13.103：主链路超过上限
- **触发条件**：主链路用例条数大于生效的 `main_path_max`。
- **期望响应**：`status` 列出阻塞项 `main_path_over_limit`，说明条数与上限；`enable` 以 1 退出。`disable` 不受影响。
- **副作用**：`enable` 不写文件。

#### EX-13.104：主链路为 0 条
- **触发条件**：全项目没有主链路用例，没有阻塞项。
- **期望响应**：`enable` 写入成功，提示 `main_path_empty`：提案级验收集合只含本提案用例与受影响用例。
- **副作用**：开关写为 `true`。

#### EX-13.105：已经开启时执行 `enable`
- **触发条件**：`verify.layered.enabled` 已是 `true`，项目具备开关保护（EX-13.121 的检查通过），没有阻塞项。
- **期望响应**：以 0 退出，说明已开启，`changed` 为 `false`。
- **副作用**：不写文件，字节与修改时间不变。

#### EX-13.106：未开启时执行 `disable`
- **触发条件**：`verify` 不存在、`verify.layered` 不存在、其中没有 `enabled`，或 `enabled` 已是 `false`。
- **期望响应**：以 0 退出，说明当前未开启，`changed` 为 `false`。
- **副作用**：不写文件。

#### EX-13.107：写入失败
- **触发条件**：前置检查通过，原子替换时写入失败（如目录不可写）。
- **期望响应**：以 1 退出，错误码 `LAYERED_WRITE_FAILED`。
- **副作用**：原配置文件字节不变，不留下临时文件。

#### EX-13.108：没有任何提案级验收记录
- **触发条件**：验收历史为空，或只有 smoke、发布级验收与切片 checkpoint 的记录。
- **期望响应**：结论 `unknown`，`reason` 为 `no_proposal_run`，运行编号为 `null`。
- **副作用**：无。

#### EX-13.109：最近一次验收扩大到全量
- **触发条件**：最近一次提案级验收的扩大级别为 `full`；此前有过收窄且集合外为 0 的记录。
- **期望响应**：结论 `unknown`，`reason` 为 `expanded_to_full`，运行编号是最近这一次的；不返回更早那次的已收窄。
- **副作用**：无。

#### EX-13.110：最近一次验收没有分层摘要
- **触发条件**：最近一次提案级验收的记录没有 `layers`：该次未开启分层，或记录产生于 0.16.32 之前。
- **期望响应**：结论 `unknown`，`reason` 为 `no_layers_summary`，带该记录的运行编号。
- **副作用**：无。

#### EX-13.111：最近一次验收没有启动测试命令
- **触发条件**：最近一次提案级验收的 `result_source` 为 `none`（主链路小节写错或超限、环境预检失败，在执行前判 FAIL）。
- **期望响应**：结论 `unknown`，`reason` 为 `not_executed`；不因摘要中集合外计数为 0 而报告已收窄。
- **副作用**：无。

#### EX-13.112：最近一次验收只读取了已有的结果文件
- **触发条件**：最近一次提案级验收的 `result_source` 为 `reused`。
- **期望响应**：结论 `unknown`，`reason` 为 `results_reused`。
- **副作用**：无。

#### EX-13.113：启动了命令但集合内外都没有结果
- **触发条件**：`result_source` 为 `executed`，未扩大到全量，集合内收到结果的用例数为 0，集合外结果行数为 0。
- **期望响应**：结论 `unknown`，`reason` 为 `no_results`。
- **副作用**：无。

#### EX-13.114：集合内没有结果但收到集合外的结果
- **触发条件**：`result_source` 为 `executed`，未扩大到全量，集合内为 0，集合外大于 0。
- **期望响应**：结论 `not_narrowed`，清单含提示 `runner_not_narrowed`；与该次 verify 的警告 `layered_runner_not_narrowed` 一致。
- **副作用**：无。

#### EX-13.115：最近一次验收已中止
- **触发条件**：最近一次提案级验收的 `outcome` 为 `aborted`。
- **期望响应**：结论 `unknown`，`reason` 为 `run_aborted`。
- **副作用**：无。

#### EX-13.116：普通提案的记录作为依据
- **触发条件**：最近一次提案级验收来自没有切片清单的普通提案，记录的 `verify_mode` 为 `null`，带 `layers` 摘要。
- **期望响应**：照常判读，按集合外结果行数给出已收窄或未收窄。
- **副作用**：无。

#### EX-13.117：切片 checkpoint 的记录不作依据
- **触发条件**：最近的记录是切片 checkpoint（`verify_mode` 为 `slice-checkpoint`），更早有一条最终验收或普通提案的验收。
- **期望响应**：跳过 checkpoint，判读更早那条提案级验收；发布级验收与 smoke 记录同样被跳过。
- **副作用**：无。

#### EX-13.118：历史记录损坏
- **触发条件**：中央索引中有无法解析的文件，或 `layers` 字段不符合约定（不是对象、扩大级别取值非法、计数不是非负整数）。
- **期望响应**：该记录按既有规则视为损坏，不参与选取；`status` 的 `warnings` 含 `verification_history_corrupt` 与文件路径；按其余记录判读。
- **副作用**：无，不修复、不删除损坏的文件。

#### EX-13.119：`verify.layered` 的子字段取值非法
- **触发条件**：`verify.layered` 是对象，`enabled` 不是布尔、`main_path_max` 不是正整数，或 `shared_paths` 不是合法的 glob 数组。
- **期望响应**：`status` 的配置一栏给出缺省生效值，非法字段列入 `invalid_fields`，清单中每个字段一项提示 `layered_field_invalid`；不构成阻塞项。`enable` 可以执行，`enabled` 原值不是布尔时直接改为 `true`，其他非法子字段原样保留。
- **副作用**：`enable` 只改 `enabled`。

#### EX-13.120：用法错误
- **触发条件**：`openlogos layered` 不带子命令、带未知子命令、带未知选项，或 `--format` 取值非法。
- **期望响应**：用法写到标准错误，以 1 退出。
- **副作用**：无。

#### EX-13.121：项目的托管资产不是当前 CLI 的版本
- **触发条件**：以下任一成立：`logos/.openlogos-sync.json` 不存在（从未 sync，包括刚 `init` 的项目）；同步戳与当前 CLI 的托管资产不一致（全局 CLI 升级后尚未重新 sync 的存量项目）；同步戳无法解析；本项目某个宿主的任一 hook 运行文件缺失或与随包副本不一致——包括注册指向的入口，也包括入口加载的判定脚本（Qoder、WorkBuddy 的入口 `hooks/runtime.mjs` 是当前版本、判定脚本 `hooks/runtime.cjs` 停在升级前版本时同样成立）；某个宿主的注册入口缺失（Claude Code 的 `.claude/settings.json` 条目、Cursor 的 hooks 条目，或 Qoder / WorkBuddy / ZCode 插件 `hooks/hooks.json` 的 `PreToolUse` 注册）。后两种情形下同步戳本身可以是有效的。
- **期望响应**：`enable` 与 `disable` 以 1 退出，错误码 `LAYERED_SYNC_REQUIRED`，`details.reason` 依次为 `stamp_missing`、`stamp_stale`、`stamp_invalid`、`guard_asset_drift`、`hook_not_registered`；提示在本项目执行 `openlogos sync` 并重开 Agent 会话后重试。这项检查先于阻塞项与「已开启」的判断：开关已是 `true`、或同时有主链路问题时，结果仍是 `LAYERED_SYNC_REQUIRED`。`status` 执行同一个只读检查，照常输出、退出码 0，`managed_assets.ok` 为 `false`，`reason` 与 `paths` 和写命令拒绝时的相同；同步戳有效而注册缺失时也是如此，`status` 不会报告可以直接开启。
- **副作用**：配置文件字节与修改时间不变。命令不代为执行 sync。

#### EX-13.122：已经开启、但有阻塞项时执行 `enable`
- **触发条件**：`verify.layered.enabled` 已是 `true`；之后主链路小节被改为引用未定义的用例（或出现其他阻塞项）。
- **期望响应**：阻塞项优先：以 1 退出，错误码 `LAYERED_NOT_READY`，`details.blockers` 与 `status` 的阻塞项逐项相同；不报告「已开启」，不以 0 退出。
- **副作用**：不写文件，字节与修改时间不变。

#### EX-13.123：在活跃提案中开启或关闭
- **触发条件**：项目有活跃提案，提案建立时开关为一个取值，提案期间执行 `enable` 或 `disable` 改变了它。
- **期望响应**：命令照常写入。写入之后的验收配置与提案起点相比确有差异时，提示 `active_change_next_verify_full`，该提案随后的验收因此扩大到全量；开启的情形下该次历史记录的扩大级别为 `full`，`status` 报告 `unknown` / `expanded_to_full`。把配置改动在提案内提交不改变提案起点，结论相同。写入使配置回到提案起点的内容时（提案起点显式为 `false`，提案内先开启、再关闭），第二次写入不给这条提示，随后的验收也不因验收配置扩大：配置了按模块限定范围的项目仍按模块执行。
- **副作用**：按命令写入配置。

#### EX-13.124：关闭后项目按原有范围验收
- **触发条件**：项目有两个声明了路径的模块，配置了按模块限定范围；分层原先开启。执行 `disable` 并提交后，新建一个只改其中一个模块的提案并验收。
- **期望响应**：`disable` 的提示为 `layered_narrowing_off`，文字不出现「全量」；该次验收只执行被改动模块的命令组与用例（既有的模块范围规则），另一个模块的用例不执行；历史记录没有 `layers` 摘要。
- **副作用**：无额外副作用。

### 追溯

- 需求：AC-LAYERED-CMD-01～AC-LAYERED-CMD-14、AC-LAYERED-CMD-19。
- 功能规格：§2.113.1～§2.113.7、§2.113.8A、§2.113.10、§2.113.11。
- 规范：`spec/cli-json-output.md`「`openlogos layered` 命令组」、`spec/test-results.md`「分层验收的开启与自检」。
- 测试：`core-S13-test-cases.md`（UT-S13-345～UT-S13-369、ST-S13-65～ST-S13-74）。
