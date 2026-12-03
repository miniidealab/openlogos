## ADDED — S13 分层验收简易档：提案级集合、空集合与全量回归提醒（layered-lite-tier）

> 来源变更：layered-lite-tier（openlogos #15；决策 C01～C06）。规则权威见功能规格 §2.118。本节在「S13 分层验收：提案级三层集合」「S13 分层验收的开启与自检（layered-status-enable）」「S13 共享路径的覆盖声明（shared-path-declared-coverage）」之上增加档位。
>
> **与既有小节的关系**：分层开启且使用完整档时，既有小节的步骤与结论不变，只多出「集合为空判 FAIL」（EX-13.153）与新增的输出字段。使用简易档时，既有小节中「声明缺失、非法、无法评估、场景不存在 → 扩大到按模块」的结论不再成立，以本节为准；第 1 级全量的三种情形、共享路径覆盖声明、收窄通道、集合外结果的处理、发布级验收都不变。开关命令的受限与审批见 `core-S09-change-management.md`「S09 分层验收开关的档位参数（layered-lite-tier）」。

### 场景目标

小改动的提案验收只跑受影响的用例：声明没写好也不退回全量，需要时只跑本提案用例；没有任何用例时不放行；agent 交付前能只读地拿到本次要跑的清单；全量回归移到发布前，并随时看得到还欠着几个提案。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| User | 用户、CI 或 AI 代理 | 发起 `openlogos verify`、`openlogos layered status` |
| Agent | AI 代理（code-implementor） | 交付前读取清单并自测 |
| Verify | `openlogos verify` | 提案级验收 |
| Status | `openlogos layered status` | 只读：档位、集合预览、全量回归提醒 |
| Config | `logos/logos.config.json` | `verify.layered.tier`、`proposal_only` |
| Plan | 三层集合计算 | 按档位算出 P、扩大级别与原因（verify、切片状态派生与集合预览共用） |
| Slice | 切片状态派生 | checkpoint 的 eligible 与 pending |
| History | 验收历史中央索引 | 全量回归提醒的数据来源；记录档位 |
| Git | 本地 git | 提案起点、改动文件、提交的祖先关系（只读本地） |
| Runner | 项目的测试入口 | 按注入的清单执行 |
| Report | 验收报告与 JSON 输出 | 档位、范围、空集合原因、全量回归提醒 |

### 前置条件

- 项目已初始化，分层验收已开启（`verify.layered.enabled: true`），命令在项目根执行。
- 简易档经 `openlogos layered enable --lite [--proposal-only]` 写入；配置中没有 `tier` 时为完整档。
- 测试入口按清单选文件时才省时（EX-13.160）。

### 成功后置条件

- 简易档下，提案起点可用、未要求全量的提案，其验收只执行集合内的用例，声明不可用不改变这一点。
- 集合为空的提案没有通过验收，也没有执行任何预跑命令。
- 读取集合预览没有写任何文件。
- 分层开启的每次提案级验收、`layered status` 与 `status` 都给出全量回归提醒；提醒不影响门禁结论。

### 时序图

```mermaid
sequenceDiagram
    participant Agent
    participant User
    participant Status
    participant Verify
    participant Config
    participant Plan
    participant Slice
    participant Git
    participant History
    participant Runner
    participant Report

    Agent->>Status: Step 1 openlogos layered status --format json
    Status->>Config: Step 2 读取档位（tier、proposal_only 的生效值）
    Status->>Plan: Step 3 计算三层集合（与 verify 同一份计算）
    Plan->>Git: Step 4 提案起点与改动文件
    Plan-->>Status: P、扩大级别与原因
    Status->>Slice: Step 5 有切片清单时取当前 eligible 与 pending
    Status-->>Agent: Step 6 plan（eligible_test_ids、pending_test_ids、gate_block）
    Agent->>Runner: Step 7 只运行清单内用例对应的测试（自测，不经 verify）
    User->>Verify: Step 8 openlogos verify
    Verify->>Config: Step 9 读取档位
    Verify->>Plan: Step 10 计算三层集合
    alt 没有活跃提案 / 提案起点不可用 / 声明 shared_change: true
        Plan-->>Verify: 扩大到全量
    else 简易档且声明不可用
        Plan-->>Verify: 不扩大；警告 layered_declaration_not_expanded
    else 完整档且声明不可用
        Plan-->>Verify: 扩大到按模块（既有规则）
    end
    Verify->>Verify: Step 11 环境预检
    alt 未扩大到全量且 P 为空
        Verify->>Report: Step 12 FAIL layered_set_empty（不执行预跑命令）
    else P 不为空
        Verify->>Runner: Step 13 注入清单并执行
        Runner-->>Verify: 结果
        Verify->>Verify: Step 14 核对与门禁判定
    end
    Verify->>History: Step 15 读取全部记录
    Verify->>Git: Step 16 判断提交的祖先关系
    Verify->>Verify: Step 17 计算全量回归提醒（含本次运行）
    Verify->>History: Step 18 写入本次记录（layers 摘要带 tier）
    Verify->>Report: Step 19 报告与 JSON：档位、范围、全量回归提醒
```

### 步骤说明

1. agent 在交付前执行 `openlogos layered status --format json`。命令只读。
2. `status` 读取 `verify.layered` 的生效值：`tier` 缺省 `full`；`proposal_only` 只在 `tier` 为 `lite` 时生效。
3. 分层开启且有活跃提案时，`status` 调用 verify 使用的同一份三层集合计算。
4. 集合计算读取提案起点到工作区的改动文件；起点不可用时按第 1 级扩大到全量，两个档位相同。
5. 有切片清单时，`status` 调用同一份切片状态派生，得到当前 eligible 与 pending。
6. `status` 输出 `plan`：档位、扩大级别及原因、`eligible_test_ids`、`pending_test_ids`、`gate_block`。没有写任何文件。
7. agent 只运行 `plan.eligible_test_ids` 对应的测试作为自测；不为取清单运行 `openlogos verify`。
8. 用户、宿主或 CI 发起 `openlogos verify`（正式验收）。
9. verify 读取档位。
10. verify 计算三层集合：第 1 级全量的三种情形在两个档位下都生效；声明不可用时完整档扩大到按模块，简易档不扩大并给出警告 `layered_declaration_not_expanded`；只跑本提案用例时 P 只取 C。
11. 环境预检照旧，使用本次要执行的命令组。
12. 未扩大到全量且 P 为空时，门禁 FAIL、原因 `layered_set_empty`：不执行预跑命令，不读取结果文件。直接进入 Step 15。
13. P 不为空时注入清单并执行预跑命令；只跑本提案用例时不做主链路结构判定。
14. 核对结果并判定门禁，规则与既有分层验收相同。
15. verify 读取验收历史中央索引的全部记录。
16. verify 经只读本地的 git 调用判断各记录的提交与当前 HEAD、依据记录之间的祖先关系。
17. verify 计算全量回归提醒，把本次运行的结论按同一规则计入。
18. verify 写入本次验收历史记录；`layers` 摘要带 `tier`，记录带本次采集的 `inputs_dirty`（与 Step 17 计算提醒时用的是同一个值）。
19. 报告与 JSON 给出档位、是否只跑本提案用例、验收范围与全量回归提醒；提醒不改变门禁结论与退出码。

### 异常与边界

#### EX-13.146：简易档下声明缺失、未填写、无法评估或引用不存在的场景
- 扩大级别为 `none`；`layers.expansion.reasons` 中没有 `declaration_missing`、`declaration_invalid`、`assessment_unknown`、`scenario_unknown`、`module_scope_unavailable`。
- `layers.declaration` 照常给出状态；`warnings` 有 `layered_declaration_not_expanded`。
- 声明中结构合法且存在的场景照常计入受影响场景。

#### EX-13.147：同一项目改用完整档
- 同样的提案在完整档下按既有规则扩大到按模块；单模块项目即全量，原因含 `module_scope_unavailable`。两个档位的差别只在这一级。

#### EX-13.148：简易档下提案起点不可用
- 不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达或差异计算失败时，扩大到全量，原因 `base_ref_unavailable`；只跑本提案用例时也一样。
- 与 EX-13.146 用同一个两场景项目对照：起点可读且缺声明时只执行选中的用例；起点不可用时执行全部用例。

#### EX-13.149：简易档下没有活跃提案或声明 `shared_change: true`
- 扩大到全量，原因分别为 `no_active_change`、`shared_change_declared`，与完整档相同。

#### EX-13.150：只跑本提案用例
- 未扩大到全量时 P = C；`layers.total` 与 `layers.execution` 只含本提案用例。
- `layers.affected`、`layers.main_path` 照常输出计算结果；报告中这两层标注「未执行」。
- 共享路径改动没有覆盖声明时照常给出警告。

#### EX-13.151：只跑本提案用例时主链路小节写错或超限
- 不判 `main_path_invalid`、`main_path_over_limit`；问题仍列在 `layers.main_path.problems`。
- 本提案用例同时列在主链路小节、首跑失败复跑通过时，按普通偶发处理，不判 `main_path_flaky`。

#### EX-13.152：简易档下没有主链路小节
- MP 为空，不判 FAIL；P = C ∪ A。小节存在但写错或超限时仍在执行预跑命令之前判 FAIL（只跑本提案用例除外）。

#### EX-13.153：集合为空
- 分层开启（两个档位）、未扩大到全量、P 为空：门禁 FAIL，原因 `layered_set_empty`；不执行预跑命令，`summary` 各计数为 0，验收历史 `result_source` 为 `none`，不写 `VERIFY_PASS`。
- 报告写明三层各自为空，并提示补充用例、声明受影响场景，或声明 `shared_change: true`。
- 结果文件不存在时同样判 `layered_set_empty` 并写报告与验收历史，不以 `NO_TEST_RESULTS` 中止，也不创建结果文件；已有的结果文件字节不变。
- 活跃提案上照常追加 `LOOP_ITERS`（不属于免计次原因）。

#### EX-13.154：集合为空与其他执行前原因同时成立
- 优先级：环境预检类原因 → `test_change_set_invalid` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`。

#### EX-13.155：扩大到全量时集合为空的判定不适用
- 扩大到全量、或分层未开启时不判 `layered_set_empty`；这两种情形下「没有结果账本」「没有用例定义」的既有早退出口照旧。
- 判 `layered_set_empty` 时不读取结果文件，这两个早退出口不适用：结果文件不存在与已有旧结果文件时结论相同（EX-13.153）。

#### EX-13.156：切片 checkpoint 的基线部分
- `baseline` 范围：基线部分取「(A ∪ MP) 去掉 pending」，A 按档位取值——简易档下声明不可用不扩大；只跑本提案用例时基线部分为空。
- `owned` 范围：不受档位影响。
- 集合为空按提案集合 P 判定，不按 checkpoint 的执行集合判定。

#### EX-13.157：集合预览与正式验收一致
- 配置、提案文件与工作区没有变化时，`plan.eligible_test_ids` 与随后 verify 的 `layers.execution.ids` 相同。
- 读取 `plan` 前后，验收历史、`SLICE_CHECKPOINTS.jsonl`、`VERIFY_PASS` / `VERIFY_FAIL`、`LOOP_ITERS` 与结果文件都没有变化。

#### EX-13.158：多切片提案的集合预览
- 两片各有一个新增用例、从没有任何验收历史开始：第一片的 `plan.eligible_test_ids` 不含第二片的用例，第二片的用例在 `pending_test_ids`。
- `owned` 范围且提案声明 `shared_change: true`（扩大级别 `full`）时，第一片的清单仍只有第一片的 owned 用例；全量只在 final verify 执行。
- 全部切片确认后 `verify_mode` 为 `final`，清单等于 P（扩大到全量时为全部自动化用例）。

#### EX-13.159：集合预览不可用或会在执行前判 FAIL
- 分层未开启或没有活跃提案：`plan` 为 `null`。
- 切片清单无效等使执行集合算不出：`plan.available` 为 `false`，`reason` 给出原因，两个 ID 数组为 `null`。
- 此刻运行 verify 会以 `test_change_set_invalid`、`main_path_invalid`、`main_path_over_limit` 或 `layered_set_empty` 判 FAIL 时，`plan.gate_block` 给出该原因；`plan` 不含环境预检。

#### EX-13.160：存量项目没有接入按清单选文件的入口
- 测试命令直接运行测试框架：开启简易档后门禁结论正确，但全部测试文件都被启动；上报了集合外结果时 verify 给出 `layered_runner_not_narrowed`，`layered status` 报告入口未收窄。
- 按 `spec/test-results.md`「按清单选文件的测试入口」接入后，只有被选中用例所在的测试文件被启动；`layered status` 报告入口已收窄。
- 证据是每个测试文件各自留下的执行记录，不是门禁 PASS 或报告中的用例数。

#### EX-13.161：全量回归提醒——当前代码线在本平台没有发布级通过记录
- `release_commit` 为 null；当前代码线上有过提案级通过的提案全部计入未覆盖；文字说明尚无发布级通过记录。

#### EX-13.162：全量回归提醒——发布级通过覆盖了部分提案
- 提案级通过记录的提交等于依据记录的提交或是其祖先：已覆盖。提交在依据记录之后：未覆盖。
- 提案级记录的提交号与依据记录相同：按该记录的 `inputs_dirty` 判断——`false` 已覆盖，`true` 未覆盖，`null` 或没有该字段时未覆盖并列入 `unconfirmed`。
- `inputs_dirty` 与发布级验收用同一口径（未跟踪且未忽略的文件算改动，验收产物等 lifecycle 路径不算），由提案级 verify 在采集提交快照时采集并写入验收历史；不使用既有的 `commit.dirty`。

#### EX-13.163：全量回归提醒——另一分支或另一平台的记录
- 另一分支上不包含该提案提交的发布级通过，不消除当前代码线上的未覆盖。
- 另一平台的发布级通过不计入。
- 另一分支上同一提案较晚的提案级通过不参与选择：先筛出当前代码线上的记录，再取最近一次。
- 一条当前代码线记录都没有的提案计入 `unattributed`，不计入未覆盖数。

#### EX-13.164：全量回归提醒无法计算
- 不是 git 仓库或 HEAD 不能解析：`release_debt` 为 null，`release_debt_reason` 为 `not_git_repository`。
- 判断祖先关系的 git 调用失败或超时：`ancestry_unavailable`。
- 两种情形下门禁结论与退出码都不受影响。

#### EX-13.165：切片 checkpoint 的通过不算提案通过
- 计算全量回归提醒时，`verify_mode` 为 `slice-checkpoint` 的记录不作为提案级通过记录；提案的 final verify 通过后才计入。

#### EX-13.166：档位字段取值非法
- `tier` 不是 `full` / `lite`、`proposal_only` 不是布尔：按缺省值处理，`warnings` 有 `layered_config_invalid` 并指出字段；不改变门禁结论。
- `proposal_only: true` 而 `tier` 不是 `lite`：不生效，不告警。

#### EX-13.167：旧验收历史记录没有档位
- `layers` 摘要没有 `tier` 的记录按 `full` 读取；`tier` 存在但取值非法的记录按损坏记录处理。

#### EX-13.168：存量项目升级
- 未开启分层的项目：输出与引入前相同。
- 已开启、配置中没有 `tier` 的项目：按完整档；扩大规则不变，多出空集合判定与新增字段。

### 追溯

- 需求：AC-LAYERED-LITE-01、03～08、10～13、16、17。
- 功能规格：§2.118.1～§2.118.5、§2.118.7～§2.118.9、§2.118.11；修改 §2.109.2、§2.109.7、§2.109.10、§2.113.2。
- 规范：`spec/test-results.md`「分层验收简易档（layered-lite-tier）」、`spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」。
- 测试：`core-S13-test-cases.md`「S13 分层验收简易档测试（layered-lite-tier）」（UT-S13-399～438、ST-S13-81～90）。
