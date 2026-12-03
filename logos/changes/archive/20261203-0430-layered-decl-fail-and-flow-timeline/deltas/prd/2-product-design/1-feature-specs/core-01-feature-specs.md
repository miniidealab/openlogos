## MODIFIED — 2.109.7 扩大规则

只扩大，不缩小。按下表判断；命中的原因全部记录。扩大不是失败，不改变门禁结论。

| 级 | 扩大到 | 条件 | 原因代码 |
|---|---|---|---|
| 1 | 全量 | 没有活跃提案 | `no_active_change` |
| 1 | 全量 | 声明的共享标志为真（§2.109.4；不要求声明 `usable`） | `shared_change_declared` |

- **提案缺陷不扩大，判失败**（layered-decl-fail-and-flow-timeline，§2.120）：提案起点不可用（不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达、差异计算失败，§2.96.6 的同一判定）与声明不可用（`missing`、`invalid`、`unknown`、`scenario_unknown`）不再扩大，分别以 `layered_base_ref_unavailable`、`layered_declaration_unusable` 在执行预跑命令之前判 FAIL（§2.109.10）。共享标志为真时按上表扩大到全量，不判这两种失败。完整档与简易档相同。
- **不再产生的原因代码**：`base_ref_unavailable`、`declaration_missing`、`declaration_invalid`、`assessment_unknown`、`scenario_unknown`、`module_scope_unavailable`（0.16.39 起），以及 `shared_path_changed`（shared-path-declared-coverage 起）。JSON schema 的枚举保留这些取值，供读取历史记录。
- **不再扩大的情形**（shared-path-declared-coverage）：改动文件命中 `shared_paths`、两份共享验收配置文件的相关字段变化，都不扩大；按 §2.114.2、§2.114.4 并入覆盖场景或给出警告。
- **全量**：验收集合为全部不带 `[manual]` 的 UT/ST，与分层未开启时相同。`layers.expansion.level` 为 `"full"`。
- **没有按模块一级**：原第 2 级（声明不可用时扩大到按模块，§2.114.6 的分层口径模块范围）已删除，`layers.expansion.level` 不再出现 `"module"`。
- 都未命中时 `level` 为 `"none"`，P 按 §2.109.6。

## MODIFIED — 2.109.10 主链路约束与门禁原因

只在分层开启的提案级验收中进入门禁；分层未开启时只由 change-lint 以警告给出。

1. **执行预跑命令之前**：主链路小节、声明与提案起点在环境预检之前读取（§2.109.8）；环境预检（§2.106.5）通过之后、执行任何预跑命令之前判定：
   - 提案起点不可用，且声明的共享标志不为真 → `layered_base_ref_unavailable`（layered-decl-fail-and-flow-timeline，§2.120.2）；
   - 声明不可用（`missing`、`invalid`、`unknown`、`scenario_unknown`），且共享标志不为真 → `layered_declaration_unusable`（§2.120.1）；
   - 主链路小节有结构错误 → `main_path_invalid`；
   - MP 的大小超过 `main_path_max` → `main_path_over_limit`；
   - 未扩大到全量，且提案集合 P 为空 → `layered_set_empty`（layered-lite-tier，§2.118.4；完整档与简易档都适用）。

   命中任一即判 FAIL：不执行预跑命令、不读取结果文件，验收历史 `result_source` 为 `"none"`，验收报告写明原因：起点不可用时写明起点原因与处理办法；声明不可用时写明声明状态与具体问题；主链路时逐条列出结构错误或上限与实际数量；集合为空时写明三层各自为空的情况与补救办法。多项同时命中时按 `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` 取第一个。简易档且只跑本提案用例（§2.118.3）时不判定主链路两项。此时若已合并提案的测试变更集无效，`gate.reason` 取 `test_change_set_invalid`，其余问题仍在 `layers` 中列出。
2. **不得偶发（执行之后）**：MP 中的用例被 §2.108 判为偶发（首跑失败、复跑通过）时，不按偶发放行：门禁 FAIL，原因 `main_path_flaky`。该用例仍列在 `flaky_cases` 中，并列入 `layers.main_path.flaky_ids`；不写 `VERIFY_PASS`。报告提示：修复该用例，或把它移出主链路。
3. **原因优先级**（分层开启的提案级验收；其余取值的相对顺序不变）：

   环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` → `main_path_flaky` → 预跑失败一支（`failed_cases` / `case_tier_mismatch` / `pre_run_failed`）→ `result_ledger_inconsistent` → `failed_cases` → `case_tier_mismatch` → `incomplete_coverage`。

发布级验收不检查主链路约束，也不判这两种提案缺陷。

## MODIFIED — 2.117.3 免计次原因

活跃提案的提案级 verify 判 Gate FAIL、`gate.reason` 为下列之一时，**不向 `LOOP_ITERS` 追加行**：

| `gate.reason` | 含义 | 解决方式 |
|---|---|---|
| `verify_env_not_ready` | 已声明的验收环境未就绪 | 准备环境 |
| `acceptance_requirement_undeclared` | 用例要求的验收标准未写进配置 | 在 `verify.requirements` 声明 |
| `verify_requirements_invalid` | `verify.requirements` 配置非法 | 修正配置 |
| `case_tier_mismatch` | 用例分层错误 | 准备环境并声明，或改标 `[manual]` |
| `layered_base_ref_unavailable` | 分层开启时提案起点不可用（layered-decl-fail-and-flow-timeline，§2.120.2） | 重新验收、取回起点提交，或关闭分层验收 |

- 前三种即 `verify.ts` 既有的 `PRECHECK_REASONS`。
- `layered_declaration_unusable` 与 `layered_set_empty` 一样照常计次：它们靠修改提案解决，是修复迭代的一部分。
- 其余 Gate FAIL（含 `failed_cases`、`pre_run_failed`、`test_change_set_invalid`）与 PASS 照常按引入前的规则追加。用例失败与分层错误同时存在时 `gate.reason` 为 `failed_cases`（既有优先级），照常计次。
- 不回溯清理既有账本中已被误计的行；账本 append-only，账本格式不变。

## MODIFIED — 2.118.2 简易档的集合与扩大规则

- **全量只剩两种**：没有活跃提案（`no_active_change`）、声明 `shared_change: true`（`shared_change_declared`）时，简易档与完整档一样扩大到全量，只跑本提案用例时也不例外。
- **提案缺陷判失败**（layered-decl-fail-and-flow-timeline，§2.120）：提案起点不可用（`layered_base_ref_unavailable`）与声明不可用（`layered_declaration_unusable`）在执行预跑命令之前判 FAIL，与完整档相同。0.16.37 中「起点不可用仍为全量」「声明不可用不扩大、给出警告 `layered_declaration_not_expanded`」两条规则自 0.16.39 起不再适用，该警告不再产生。
- **A 的取值**：恒按 §2.109.5 计算，AS 的三种来源（`declared`、`delta`、`shared_path`）都计入。命中 `shared_paths` 而没有覆盖声明的改动文件照常给出警告（§2.114.2）。
- **主链路**：有主链路小节时 MP 并入 P；没有小节时 MP 为空，不判 FAIL。小节写错或超过上限仍按 §2.109.10 在执行预跑命令之前判 FAIL（写了就要写对）。
- **与完整档的关系**：自 0.16.39 起两个档位的提案集合、扩大规则与门禁原因相同；档位只决定 `proposal_only` 是否生效，以及报告级别标签（§2.118.9）。
- 收窄通道、集合外结果的处理、命令组的选取与环境预检（§2.109.8）不变。

## MODIFIED — 2.118.7 本次验收集合预览（`plan`）

`openlogos layered status` 新增只读的 `plan`，回答「此刻运行提案级 `openlogos verify` 会执行哪些用例」。

- **何时给出**：分层开启且有活跃提案时为对象；分层未开启、或没有活跃提案时为 `null`（没有活跃提案时 verify 为全量，没有提案集合可预览）。
- **内容**：

  | 字段 | 含义 |
  |---|---|
  | `active_change` | 活跃提案的 slug |
  | `tier`、`proposal_only` | 生效的档位 |
  | `verify_mode` | `null`（没有切片清单）、`"slice-checkpoint"` 或 `"final"`，与此刻运行 verify 的取值相同 |
  | `attempted_slice_id`、`verify_scope` | 当前切片与切片清单冻结的范围；没有切片清单时为 `null` |
  | `expansion` | 扩大级别与原因，同 `layers.expansion` |
  | `total_count` | 提案集合 P 的条数 |
  | `eligible_test_ids` | 本次执行集合 E（字典序）：没有切片清单或 final 时即 P；checkpoint 时为当前 eligible |
  | `pending_test_ids` | 后续切片尚未轮到的本提案用例；没有切片清单或 final 时为空数组 |
  | `gate_block` | 此刻运行 verify 会在执行预跑命令之前判 FAIL 的原因：`test_change_set_invalid`、`layered_base_ref_unavailable`、`layered_declaration_unusable`、`main_path_invalid`、`main_path_over_limit`、`layered_set_empty` 之一，按 §2.109.10 的优先级取第一个；没有时为 `null` |
  | `available`、`reason` | 清单能否算出。切片清单无效等使 verify 提前返回、算不出执行集合时 `available` 为 `false`，`reason` 给出原因代码（如 `test-slice-manifest-invalid`），两个 ID 数组为 `null` |

- **与 verify 一致**：`plan` 调用 verify 使用的同一份集合计算（`computeLayeredPlan`）与同一份切片状态派生（`deriveSliceVerificationState`）；在配置、提案文件与工作区都没有变化的前提下，随后执行的 `openlogos verify` 的 `layers.execution.ids` 与 `plan.eligible_test_ids` 相同，`gate.reason` 与非 `null` 的 `plan.gate_block` 相同。
- **扩大级别不覆盖清单**：
  - 没有切片清单的提案扩大到全量时，`eligible_test_ids` 就是全部自动化用例。
  - 有切片清单的提案即使扩大级别为 `full`（如声明 `shared_change: true`），checkpoint 的 `eligible_test_ids` 仍只含当前切片可执行的集合：`owned` 范围下是已确认切片与本片的 owned 用例；`baseline` 范围下另加基线部分。后续切片的用例留在 `pending_test_ids`。全量回归由全部切片完成后的 final verify 承担。
- **`gate_block` 非 `null` 时**：`eligible_test_ids` 照常给出能算出的集合，但此刻运行 verify 不会执行它；agent 应先按 `gate_block` 修正提案（或按提示处理提案起点），不以该清单自测代替修正。
- **只读**：不执行预跑命令与任何测试；不做环境预检（`gate_block` 不含环境预检类原因）；不写验收历史、`SLICE_CHECKPOINTS.jsonl`、`VERIFY_PASS` / `VERIFY_FAIL`、`LOOP_ITERS` 与任何其他文件；git 调用只读本地（§2.111）。
- **用途**：agent 交付前自测的清单来源（§2.118.11）。它不是验收证据，不能代替 `openlogos verify`。

## ADDED — 2.120 分层验收不再因提案缺陷扩大范围；批准方案时间（layered-decl-fail-and-flow-timeline）

> 来源变更：layered-decl-fail-and-flow-timeline（Team 需求池 openlogos #20、#14；决策 C01～C05）。需求见 `core-01-requirements.md`「分层验收声明与起点不可用判失败、批准方案时间需求（layered-decl-fail-and-flow-timeline）」。§2.109.7、§2.109.10、§2.117.3、§2.118.2、§2.118.7 已随本变更修改；§2.109.4、§2.109.6、§2.109.9、§2.109.13、§2.109.14、§2.114.5、§2.114.6、§2.118.1、§2.118.5、§2.118.12 中与本节不一致之处（「声明不可用扩大到按模块」「起点不可用扩大到全量」「按模块限定范围不可用时扩大到全量」「简易档声明不可用不扩大」）以本节为准。分层未开启时的行为、发布级验收不变。

用户的取舍：分层模式下，提案自身的缺陷要被指出并修正，不以多跑用例掩盖（「分层模式下任何情况都不应回退全量，回退全量不解决问题」）。

### 2.120.1 声明不可用判失败

- **判据**：分层开启的提案级验收（final 与切片 checkpoint），提案「受影响场景」声明的状态为 `missing`、`invalid`、`unknown` 或 `scenario_unknown`（§2.109.4 的同一判定，verify 与 change-lint 同源），且声明的共享标志不为真。
- **结论**：门禁 FAIL，`gate.reason` 为 `layered_declaration_unusable`，走 §2.109.10 第 1 条的执行前出口：环境预检通过之后、执行任何预跑命令之前判定；不执行预跑命令、不读取结果文件；验收历史 `result_source` 为 `"none"`；不写 `VERIFY_PASS`，切片 checkpoint 不写本片的 PASS。
- **具体问题**：`layers.declaration` 给出 `status` 与 `detail`——`invalid` 时 `detail` 为各问题以「；」连接，`scenario_unknown` 时为「不存在的场景：」加编号，`missing` 与 `unknown` 时为 `null`。
- **报告**：小节「受影响场景声明不可用 / Affected Scenarios Declaration Unusable」写明原因代码、声明状态、具体问题与修正办法：
  - `missing`：在提案中补「受影响场景」段（脚手架格式见 §2.109.4）；
  - `invalid`：按列出的问题修正；
  - `unknown`：逐个评估后改为 `assessment: assessed`；说不清波及范围时声明 `shared_change: true`；
  - `scenario_unknown`：删除或更正列出的场景编号。
- **已识别场景照常计算**：`layers.affected.scenarios` 照常列出已识别场景与 delta 触及场景，供修正时参考；它们不会被执行。
- 两个档位的结论、原因代码与报告相同。

### 2.120.2 提案起点不可用判失败

- **判据**：分层开启、有活跃提案，`resolveProposalChangedFiles`（§2.96.6）返回 `not_git_repository`、`base_ref_missing`、`base_ref_unreachable` 或 `diff_failed`，且声明的共享标志不为真。
- **结论**：门禁 FAIL，`gate.reason` 为 `layered_base_ref_unavailable`，走同一执行前出口。
- **起点原因**：`layers.base_ref` 为 `{ code, detail }`，`code` 取上面四者之一，`detail` 沿用 §2.96.6 与 §2.111 的说明文字（含超时、本地缺对象等证据）。起点可用、或没有活跃提案时该键不出现。
- **处理办法**（报告小节「提案起点不可用 / Proposal Base Unavailable」按 `code` 给出）：
  - `diff_failed`：重新验收；持续失败时检查本地仓库状态；
  - `base_ref_unreachable`：先取回该提交（如 `git fetch`），验收本身不从远端取回对象（§2.111）；
  - `base_ref_missing`、`not_git_repository`：本提案无法分层验收，关闭分层验收（`openlogos layered disable`，按宿主审批规则执行）后再验收，或声明 `shared_change: true`。
- **不改写 guard、不连接远端**。
- 起点不可用时没有改动文件：`layers.shared_paths` 不出现；C、已识别场景与 delta 触及场景照常计算。

### 2.120.3 共享标志优先

声明的共享标志为真（§2.109.4 的独立采信：YAML 可解析且 `shared_change` 是布尔值 `true`，不要求声明 `usable`）时，按 §2.109.7 扩大到全量（`shared_change_declared`），不判 §2.120.1 与 §2.120.2 的失败。作者主动要求全量时，不需要起点与场景清单。

### 2.120.3A 判失败时 `layers` 的取值

- `layers.expansion.level` 为 `"none"`，`reasons` 为空数组。
- `layers.changed`、`layers.affected`、`layers.main_path`、`layers.total` 照常给出能算出的结果；`layers.execution` 与 `layers.total` 相同（未执行）。
- `layers.declaration`、`layers.base_ref` 按 §2.120.1、§2.120.2。

### 2.120.4 计次与优先级

- 优先级见 §2.109.10：环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`。起点与声明在主链路与空集合之前：它们不成立时集合本身不可信。
- `layered_base_ref_unavailable` 免计次（§2.117.3）；`layered_declaration_unusable` 照常计次。

### 2.120.5 change-lint 的提示

`affected_scenarios_missing`、`affected_scenarios_unknown` 仍为警告（不计违规、不改退出码、不挡 merge）——change-lint 不读取分层开关，分层未开启的项目不应被拦。提示文字改为：

- `affected_scenarios_missing`：「缺少『受影响场景』段；分层验收开启时，提案级验收将判 FAIL（layered_declaration_unusable）」；
- `affected_scenarios_unknown`：「受影响场景声明为『无法评估』（assessment: unknown）；分层验收开启时，提案级验收将判 FAIL。请逐个评估后改为 assessed，说不清波及范围时声明 shared_change: true」。

### 2.120.6 档位

两个档位的提案集合、扩大规则与门禁原因自此相同。`tier` 只决定 `proposal_only` 是否生效与报告级别标签；`openlogos layered enable --lite`、配置字段与 `layered status` 输出不变。

### 2.120.7 批准方案时间（`PLAN_APPROVED.approved_at`）

- `openlogos next --auto` 消费 plan-exit 门（`ready-to-delta`）时，`PLAN_APPROVED` 不存在则写入一行 JSON：

  ```json
  {"schema":"openlogos/plan-approved@1","approved_at":"<ISO 8601>"}
  ```

  `approved_at` 取写入时刻（`new Date().toISOString()`）。
- `PLAN_APPROVED` 已存在（旧版写入的空文件、渲染面板写入的 UI provenance body）时不改写。
- **读取方不变**：`PLAN_APPROVED` 的存在性仍是 plan-exit 已过的状态源；`readPlanApproved` 对该 body 读出 `present: true`、`empty: false`，没有 `ui_prototype_rendered`，`classifyProvenance` 判 `legacy`——与空文件相同，merge 前 UI provenance 走 advisory 分支，不进严格事务门。
- **用途**：Team 按远端提交中的流程标记还原提案阶段时间线，「写规格」阶段的开始时间取 `PLAN_APPROVED.approved_at`。
- 只有经 `next --auto` 放行的提案带该时间；人工推进（不经 `next --auto`）的提案没有 `PLAN_APPROVED`，与此前相同。

### 2.120.8 兼容性与已知限制

- 已开启分层验收的项目（含本仓、RunLogos）：声明不可用或提案起点不可用的提案，0.16.38 及之前扩大范围后可能通过，0.16.39 起判 FAIL。
- 不是 git 仓库、或 guard 缺 `baseRef` 的提案在分层开启时无法通过提案级验收，只能关闭分层验收或声明 `shared_change: true`；openlogos 没有重写 `baseRef` 的命令。
- 验收历史中旧记录的 `expansion.reasons`（含按模块的原因代码）与 `warnings` 中的 `layered_declaration_not_expanded` 原样有效，读取方不受影响。
- 渲染面板（RunLogos）写入的 UI provenance body 不含 `approved_at`；由 RunLogos 侧补充。

### 2.120.9 实现映射与追溯

| 规则 | 位置 |
|---|---|
| 2.120.1～2.120.3A | `cli/src/lib/layered-verify.ts` `computeLayeredPlan`：删除第 2 级与简易档的不扩大分支；`mainPathBlock` 增加两个原因与优先级；`layers.base_ref` |
| 2.120.1～2.120.4 | `cli/src/commands/verify.ts`：`preRunGateBlock`、报告小节（`renderLayeredScopeSection`）、免计次集合、删除 `layered_declaration_not_expanded` 警告 |
| 2.118.7 | `cli/src/commands/layered.ts`：`plan.gate_block` 取值 |
| 2.120.5 | `cli/src/lib/change-lint.ts` 两条警告文字 |
| 2.120.6 | `cli/src/commands/init.ts` 生成指令中简易档一句 |
| 2.120.7 | `cli/src/lib/ui-provenance.ts` `writePlanApprovedMarker`（调用方 `cli/src/commands/next.ts` `writePlanApproved`） |
| JSON | `spec/schema/verify.schema.json`：`gate.reason` 枚举、`layers.base_ref` |

- 需求：AC-LAYERED-STRICT-01～12、AC-PLAN-APPROVED-AT-01～03；修改 AC-LAYERED-LITE-01、04、05。
- 场景：`core-S13-verify-results.md`「S13 分层验收：声明不可用与提案起点不可用判失败（layered-decl-fail-and-flow-timeline）」；`core-S09-change-lifecycle.md`、`core-S09-change-management.md`、`core-S35-change-lint.md` 的对应修改。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.39 本机测试环境发布（layered-decl-fail-and-flow-timeline）」。
