## MODIFIED — AC-LAYERED-LITE-01：未开启或使用完整档的项目行为不变
- **GIVEN** 一个项目，`verify.layered.enabled` 为 `false`（或缺省），或为 `true` 且 `tier` 缺省或为 `full`
- **WHEN** 执行 `openlogos verify`，提案集合不为空
- **THEN** 未开启时不输出 `layers`，验收范围与 0.16.36 相同；完整档下的验收集合、门禁结论与原因代码与简易档相同（0.16.39 起两个档位的集合规则一致，见「分层验收声明与起点不可用判失败、批准方案时间需求」）
- **AND** 配置中写了 `proposal_only: true` 而 `tier` 不是 `lite` 时，该字段不生效

## MODIFIED — AC-LAYERED-LITE-04：声明不可用时不扩大
- **GIVEN** 简易档已开启，一个有两个场景的单模块项目，活跃提案的起点可用，「受影响场景」段缺失、未填写、写成 `unknown` 或引用了不存在的场景，且没有声明 `shared_change: true`
- **WHEN** 执行 `openlogos verify`
- **THEN** 不扩大范围，也不按「本提案用例 + 已识别场景」验收：在执行任何预跑命令之前判 FAIL，`gate.reason` 为 `layered_declaration_unusable`（0.16.39 起，取代 0.16.37 的「不扩大、只给警告 `layered_declaration_not_expanded`」）
- **AND** 输出照常给出声明的状态与具体问题
- **AND** 同一项目改用完整档时结论相同，不再扩大到按模块

## MODIFIED — AC-LAYERED-LITE-05：仍为全量的三种情形
- **GIVEN** 简易档已开启（含 `proposal_only`）
- **WHEN** 没有活跃提案；或提案声明 `shared_change: true`
- **THEN** 验收集合为全部自动化用例，扩大级别为 `full`，原因代码分别为 `no_active_change`、`shared_change_declared`，与完整档相同
- **AND** 提案起点不可用（不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达或差异计算失败）且没有声明 `shared_change: true` 时，不再扩大到全量，在执行预跑命令之前判 FAIL，`gate.reason` 为 `layered_base_ref_unavailable`（0.16.39 起；标题沿用原名，三种情形中的「提案起点不可用」已改判失败）

## ADDED — 分层验收声明与起点不可用判失败、批准方案时间需求（layered-decl-fail-and-flow-timeline）

> 来源：Team 需求池 openlogos #20「分层验收：『受影响场景』声明不可用时直接失败，不再扩大验收范围」、#14「流程标记不入库，Team 研发进度无法还原 openlogos 提案的阶段时间线」（决策 C01～C05）。规则权威见功能规格 §2.120。本补充改变已开启分层验收的项目在两类提案缺陷下的门禁结论，并让 `openlogos next --auto` 写入的 `PLAN_APPROVED` 带批准时间。分层验收未开启的项目、发布级验收的结论不变。

### 场景定义

- **触发条件**：
  - 分层验收开启后，提案的「受影响场景」声明不可用（缺段、结构无效、`assessment: unknown`、引用不存在的场景）时，完整档扩大到按模块，单模块项目即全量；简易档不扩大，只给警告。提案起点不可用时两个档位都扩大到全量。扩大不修复问题，也不要求人修复：多跑几分钟到十几分钟后验收通过，声明仍然是坏的。RunLogos 提案 layered-narrow-keep-unmapped-ids（RunLogos #56）评审时用户裁定：「分层模式下任何情况都不应回退全量，回退全量不解决问题」。
  - Team 按远端提交中的流程标记还原提案的阶段时间线；`openlogos next --auto` 放行「批准方案」门时写入的 `PLAN_APPROVED` 是空文件，任何项目都还原不出「写规格」阶段的开始时间。
- **用户价值**：
  - 提案自身的缺陷在验收时被指出并要求修正，不被多跑的用例掩盖；验收范围只由提案的声明决定。
  - 修正办法写在报告里，改好声明后重新验收即可。
  - Team 能显示每个提案「写规格」阶段从何时开始。
- **主路径**：提案进入验收 → verify 读取声明与提案起点 → 任一不可用且未声明 `shared_change: true` 时，在执行预跑命令之前判 FAIL 并给出具体问题 → 作者修正声明（或按提示处理起点）→ 重新验收按声明的范围执行。

### 定义

| 概念 | 定义 |
|---|---|
| 声明不可用 | 提案「受影响场景」段的状态为 `missing`、`invalid`、`unknown` 或 `scenario_unknown`（功能规格 §2.109.4） |
| 提案起点不可用 | 不是 git 仓库（`not_git_repository`）、guard 缺 `baseRef`（`base_ref_missing`）、`baseRef` 本地不可达（`base_ref_unreachable`）、差异计算失败或超时（`diff_failed`）（§2.96.6 的同一判定） |
| 提案级验收 | 分层开启、有活跃提案时的 `openlogos verify`，含切片 checkpoint 与 final；不含 `openlogos verify --release` |
| 批准时间 | `PLAN_APPROVED` 中的 `approved_at`，ISO 8601 时间 |

### 验收条件

#### AC-LAYERED-STRICT-01：声明不可用判 FAIL
- **GIVEN** 分层验收已开启（完整档与简易档各一次），活跃提案的起点可用，提案没有声明 `shared_change: true`
- **WHEN** 提案「受影响场景」段分别为缺段、结构无效（如 `assessment: pending`、`reason` 为空、编号重复）、`assessment: unknown`、引用了不存在的场景，执行 `openlogos verify`
- **THEN** 门禁 FAIL，`gate.reason` 为 `layered_declaration_unusable`；不执行任何预跑命令、不读取结果文件，验收历史 `result_source` 为 `"none"`，不写 `VERIFY_PASS`
- **AND** `layers.declaration.status` 为对应状态；结构无效时 `detail` 列出每个问题，引用不存在的场景时列出这些编号
- **AND** 验收报告写明具体问题，并提示修正「受影响场景」段后重新验收；说不清波及范围时声明 `shared_change: true`
- **AND** 两个档位的结论、原因代码与报告相同

#### AC-LAYERED-STRICT-02：修正声明后按声明的范围验收
- **GIVEN** AC-LAYERED-STRICT-01 中判 FAIL 的提案
- **WHEN** 把声明改为合法的 `assessment: assessed`，再次执行 `openlogos verify`
- **THEN** 不再判 `layered_declaration_unusable`；提案集合按本提案用例、受影响场景与主链路计算，扩大级别为 `none`

#### AC-LAYERED-STRICT-03：提案起点不可用判 FAIL
- **GIVEN** 分层验收已开启，提案没有声明 `shared_change: true`
- **WHEN** 提案起点分别为：guard 缺 `baseRef`；`baseRef` 指向本地不存在的提交；差异计算失败；项目不是 git 仓库，执行 `openlogos verify`
- **THEN** 门禁 FAIL，`gate.reason` 为 `layered_base_ref_unavailable`；不执行任何预跑命令，验收历史 `result_source` 为 `"none"`
- **AND** 输出给出起点的具体原因代码与明细；报告按原因给出处理办法：差异计算失败或超时时重新验收；`baseRef` 本地不可达时先取回该提交（验收本身不从远端取回）；不是 git 仓库或缺 `baseRef` 时关闭分层验收后再验收
- **AND** 不连接远端、不改写 guard

#### AC-LAYERED-STRICT-04：声明要求全量时不判这两种失败
- **GIVEN** 分层验收已开启，提案声明 `shared_change: true`（声明的其他部分可以不可用，共享标志能读出即可）
- **WHEN** 声明不可用，或提案起点不可用，执行 `openlogos verify`
- **THEN** 扩大到全量，原因 `shared_change_declared`，执行全部自动化用例；不判 `layered_declaration_unusable` 与 `layered_base_ref_unavailable`

#### AC-LAYERED-STRICT-05：不变的部分
- **GIVEN** 分别为：没有活跃提案且分层已开启；`openlogos verify --release`；分层验收未开启
- **WHEN** 执行 verify
- **THEN** 第一种照常扩大到全量（`no_active_change`）；第二种照常为全量发布级验收；第三种不输出 `layers`，范围与此前相同

#### AC-LAYERED-STRICT-06：不再按模块扩大
- **GIVEN** 分层验收已开启的任一项目
- **WHEN** 执行任意提案级验收
- **THEN** `layers.expansion.level` 只取 `"none"` 或 `"full"`，不出现 `"module"`；`layers.expansion.reasons` 只取 `no_active_change`、`shared_change_declared`；不再给出警告 `layered_declaration_not_expanded`

#### AC-LAYERED-STRICT-07：切片 checkpoint 同样判定
- **GIVEN** 有切片清单的提案，分层验收已开启
- **WHEN** 声明不可用或提案起点不可用时执行切片 checkpoint
- **THEN** 与 final 相同地在执行预跑命令之前判 FAIL，原因代码相同，不写本片的 PASS checkpoint

#### AC-LAYERED-STRICT-08：门禁原因的优先级
- **GIVEN** 同一次提案级验收同时命中多项执行前原因
- **WHEN** 执行 `openlogos verify`
- **THEN** 按「环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`」取第一个

#### AC-LAYERED-STRICT-09：修复迭代计次
- **GIVEN** 活跃提案的提案级验收
- **WHEN** 门禁原因为 `layered_base_ref_unavailable`；或为 `layered_declaration_unusable`
- **THEN** 前者不向 `LOOP_ITERS` 追加行（与环境预检类原因相同）；后者照常追加

#### AC-LAYERED-STRICT-10：集合预览给出同一原因
- **GIVEN** 分层验收已开启，活跃提案的声明不可用或起点不可用
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** `plan.gate_block` 分别为 `layered_declaration_unusable`、`layered_base_ref_unavailable`，与随后执行的 `openlogos verify` 的 `gate.reason` 相同；该命令只读，不写任何文件

#### AC-LAYERED-STRICT-11：change-lint 仍只给警告
- **GIVEN** 提案「受影响场景」段缺失，或写成 `assessment: unknown`
- **WHEN** 执行 `openlogos change-lint`
- **THEN** 仍分别给出警告 `affected_scenarios_missing`、`affected_scenarios_unknown`，不计违规、不改退出码；提示文字说明分层验收开启时提案级验收将判 FAIL；`unknown` 的提示另说明说不清波及范围时写 `shared_change: true`

#### AC-PLAN-APPROVED-AT-01：放行「批准方案」门时写入批准时间
- **GIVEN** 活跃提案处于 `ready-to-delta`，`PLAN_APPROVED` 不存在
- **WHEN** 执行 `openlogos next --auto`
- **THEN** `PLAN_APPROVED` 为一行 JSON，含 `schema: "openlogos/plan-approved@1"` 与 `approved_at`（ISO 8601，等于本次放行的时刻，误差在命令执行时长内）
- **AND** 随后 `openlogos status` / `openlogos next` 照常派生为 `delta-writing`，与此前写空文件时相同

#### AC-PLAN-APPROVED-AT-02：已存在的 `PLAN_APPROVED` 不改写
- **GIVEN** `PLAN_APPROVED` 已存在：旧版写入的空文件；或渲染面板写入的 UI provenance body（`ui_prototype_rendered`、`pages`、`hashes`）
- **WHEN** 再次执行 `openlogos next --auto`
- **THEN** 文件字节不变

#### AC-PLAN-APPROVED-AT-03：读取方的判定不变
- **GIVEN** `PLAN_APPROVED` 为 AC-PLAN-APPROVED-AT-01 写入的 JSON
- **WHEN** 读取批准记录（merge 前 UI provenance 判定、`status` 的 `plan_state`）
- **THEN** 批准记录按 `legacy` 处理，与空文件相同；`plan_state.plan_approved` 为 `true`

#### AC-LAYERED-STRICT-12：进入本机全局安装态
- **GIVEN** 本提案部署到 test 环境（本机全局 CLI）
- **WHEN** 在一次性项目中用全局 CLI 执行
- **THEN** 安装态版本为 0.16.39；AC-LAYERED-STRICT-01、03、04、05 与 AC-PLAN-APPROVED-AT-01 的行为在安装态成立

### 取代说明

以下既有验收条件中「声明不可用时扩大到按模块」「提案起点不可用时扩大到全量（`base_ref_unavailable`）」「按模块限定范围不可用时扩大到全量（`module_scope_unavailable`）」的部分，自 0.16.39 起以本节为准：AC-VERIFY-TIER-09；AC-VERIFY-LOCAL-01、02、04 中分层验收一侧的结论（按模块限定范围一侧不变）；AC-SHARED-COV-10 中「提案起点不可用」一项；AC-SHARED-COV-12、13 中分层验收扩大到按模块或全量的部分；AC-LAYERED-LITE-01、04、05 已随本变更修改。

### 非目标

- 不新增修复提案起点的命令（如重写 guard 的 `baseRef`）；报告只给出现有的处理办法。
- 不删除 `verify.layered.tier` 与 `openlogos layered enable --lite`；两个档位的集合规则从此相同，`tier` 只决定 `proposal_only` 是否生效。
- 不把 change-lint 的两条警告升为违规：change-lint 不读取分层开关，分层未开启的项目不应被拦。
- 不改 RunLogos 渲染面板写入的 `PLAN_APPROVED` body。
- 不改分层未开启时按模块限定范围（§2.96）的回落规则。

### 追溯

- 功能规格：§2.120；修改 §2.109.7、§2.109.10、§2.117.3、§2.118.2、§2.118.7。
- 规范：`spec/test-results.md`「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」、`spec/cli-json-output.md` 同名小节、`spec/change-management.md`、`spec/flow-spec.md`、`spec/agents-md.md`。
- 场景：`core-S13-verify-results.md`「S13 分层验收：声明不可用与提案起点不可用判失败」；`core-S09-change-lifecycle.md`、`core-S09-change-management.md`、`core-S35-change-lint.md` 的对应修改。
- 测试：`core-S13-test-cases.md`「S13 分层验收声明与起点不可用判失败测试」、`core-S24-test-cases.md`「S24 批准方案时间测试」、`core-S35-test-cases.md` UT-S35-231 / 236；smoke：SMOKE-core-429 起。
