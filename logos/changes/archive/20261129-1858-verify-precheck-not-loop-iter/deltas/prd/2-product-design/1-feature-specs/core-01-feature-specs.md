## ADDED — 2.117 环境与分层问题不计入修复迭代（verify-precheck-not-loop-iter）

> 来源变更：verify-precheck-not-loop-iter（Team 需求池 openlogos #11；决策 C01、C02）。本节修订 §2.37「implement loop 真实迭代」的计次口径：明确哪些 Gate FAIL 不计入正式修复迭代，并配套修订活跃提案的收敛与升级判定。规范权威见 `spec/flow-spec.md`「loop 计数」「收敛公式」、`spec/test-slice-manifest.md` §7、`spec/cli-json-output.md`「`LOOP_ITERS` 免计次原因与验收历史字段 `formal_final_before`」。

### 2.117.1 问题

`openlogos verify` 收尾时不区分失败原因，只要 Gate FAIL 就向 `LOOP_ITERS` 追加一行 fail。环境预检拒绝（预检失败分支不提前退出、照常走到收尾）与用例分层错误也因此计入正式迭代。修复预算按账本行数计算，到 `max_iters` 即升级为 `gate:implement:loop-exhausted`：只剩最后一次预算时遇到环境未就绪，驱动即使没有派任何修复，用户补好环境重新驱动也会先停在这道硬红线上。这四种原因要靠准备环境、声明验收要求或改标用例解决，修复 Agent 改代码消除不了。

### 2.117.2 适用范围

- **只适用于活跃提案的循环账本**：launched 模块、guard 有活跃提案时写入提案目录的 `logos/changes/<slug>/LOOP_ITERS`。
- **initial 项目不改**：initial 的项目级账本 `logos/resources/verify/LOOP_ITERS` 照旧对任何 Gate FAIL 追加 fail 行。initial 没有逐次的失败标记，免计次会让旧的 pass 行把本次失败判为已收敛，需另行设计出环依据，不在本节范围。
- **发布级运行不变**：`openlogos verify --release` 本来就不写 `LOOP_ITERS`。

### 2.117.3 免计次原因

活跃提案的提案级 verify 判 Gate FAIL、`gate.reason` 为下列之一时，**不向 `LOOP_ITERS` 追加行**：

| `gate.reason` | 含义 | 解决方式 |
|---|---|---|
| `verify_env_not_ready` | 已声明的验收环境未就绪 | 准备环境 |
| `acceptance_requirement_undeclared` | 用例要求的验收标准未写进配置 | 在 `verify.requirements` 声明 |
| `verify_requirements_invalid` | `verify.requirements` 配置非法 | 修正配置 |
| `case_tier_mismatch` | 用例分层错误 | 准备环境并声明，或改标 `[manual]` |

- 前三种即 `verify.ts` 既有的 `PRECHECK_REASONS`。
- 其余 Gate FAIL（含 `failed_cases`、`pre_run_failed`、`test_change_set_invalid`）与 PASS 照常按引入前的规则追加。用例失败与分层错误同时存在时 `gate.reason` 为 `failed_cases`（既有优先级），照常计次。
- 不回溯清理既有账本中已被误计的行；账本 append-only，账本格式不变。

### 2.117.4 不变的部分

本次免计次的运行，以下行为与引入前相同：

- Gate 结论与 `gate.reason`；
- 写 `VERIFY_FAIL`，清除 `VERIFY_PASS`、`DEPLOY_DONE`、`SMOKE_PASS`、`SMOKE_FAIL`（`VERIFY_FAIL` 的内容改为本次 `run_id`，见 §2.117.7；各读取方只判断该文件是否存在，不受影响）；
- 验收报告、verify `--format json` 输出；
- 验收历史记录（另带 §2.117.7 的 `formal_final_before`）；
- 切片 checkpoint 的尝试记录（§2.117.6）。

### 2.117.5 收敛与升级分开判定

少写一行账本后，`loop_state` 的两个结论要分别依据不同的事实，否则旧的 PASS 会把本次失败判为已收敛，或本次被删除的标记会把已收敛的循环判为耗尽：

```text
formal_converged =                                  # 正式收敛：只读计入预算的正式验收结果
  末行判绿路径：LOOP_ITERS（按 module）末行 result == "pass"（及该路径既有的勾选条件）
  切片 final 路径：manifest 有效 ∧ 全部切片已确认（verify_mode 为 final）∧ [code] 全部勾选
                  ∧ formal_final_result == "pass"   # 见 §2.117.7
exit_eligible =                                     # 本次结果未撤销出环资格
  末行判绿路径：提案目录没有 VERIFY_FAIL
  切片 final 路径：提案目录有 VERIFY_PASS ∧ 没有 VERIFY_FAIL
converged = formal_converged ∧ exit_eligible
escalated = iteration ≥ max_iters ∧ ¬formal_converged
```

- **末行判绿路径**：`until: tests_green`；`until: code_slices_green` 时 `[code]` 为空且无需代码的退化路径，以及有切片但无 manifest 的兼容路径。
- **切片 final 路径**：`until: code_slices_green`、有切片且有切片验收状态。
- **典型序列**：
  - 先 PASS、再预检 FAIL：账本末行仍为 pass，但有 `VERIFY_FAIL`，`converged=false`；补齐环境重新验收 PASS 后出环。
  - 账本为 fail、pass 且已达 `max_iters`，再遇预检 FAIL：`converged=false`、`escalated=false`，停在可重验状态。
  - 最近一次正式验收为 FAIL 且已达上限：`escalated=true`，之后的预检 FAIL 不改变耗尽状态。
- initial 项目不使用本节，保持 `converged` 与 `escalated` 的既有公式。

### 2.117.6 切片 checkpoint

当前尝试切片 A 的 checkpoint verify 以免计次原因 FAIL 时：

- `SLICE_CHECKPOINTS.jsonl` 照常追加 A 的 FAIL 尝试记录（审计）；
- 已确认集合只由 PASS 记录决定，因此不变，下一次 `attempted_slice_id` 仍为 A；
- `LOOP_ITERS` 不追加；之后 A 的真实测试失败照常追加 `verify_mode=slice-checkpoint`、`attempted_slice_id=A`。

### 2.117.7 正式 final 结果的取证与 `formal_final_before`

切片模式下 final PASS 不追加 `LOOP_ITERS` 行，正式 final 结果平时就由 `VERIFY_PASS` 的有无表示；问题只出在免计次的 FAIL 会删除 `VERIFY_PASS`。因此验收历史只用来补回「被本次免计次 FAIL 撤销的那份通过资格」，不取代 `VERIFY_PASS`。证据通过 `VERIFY_FAIL` 中记录的 `run_id` 绑定到撤销它的那一次运行：

```text
formal_final_result =
  ① 提案目录存在 VERIFY_PASS                                     → "pass"
  ② 否则，提案目录存在 VERIFY_FAIL，其内容是一个 run_id，且两处历史中
     有该 run_id 的免计次记录、formal_final_before 为 "pass" | "fail" → 取该值
  ③ 否则                                                         → "fail"
```

- **`VERIFY_FAIL` 的内容**：免计次的 verify 写 `VERIFY_FAIL` 时，文件内容为本次 `run_id`（单行，末尾换行）。其他 FAIL 照旧写空文件；PASS 照旧删除它。各读取方只判断文件是否存在。
- **两处历史**：中央索引 `logos/resources/verify/history/<run_id>.json` 与提案运行目录 `logos/changes/<slug>/verify-runs/<run_id>/record.json`。两处写的是同一份记录，任一处可读即可；记录须属于本提案（`proposal.slug`）、`kind=verify`、`outcome=completed`、`level=proposal`，损坏记录视为不存在。
- **证据何时失效**：② 只采信与当前 `VERIFY_FAIL` 指认的那次运行匹配的记录。
  - 之后的真实 FAIL 把 `VERIFY_FAIL` 改写为空文件，真实 PASS 删除它。
  - 分支同步（`openlogos branch sync`）与增量修正（`openlogos merge --amend`）按既有契约一并清除 `VERIFY_PASS` 与 `VERIFY_FAIL`（`AMEND_INVALIDATED_MARKERS`）。
  - 这些情况下 ② 都不再成立，判定回到引入前的公式。
  - 同步之后再遇免计次 FAIL、而两处历史都写入失败时，新的 `VERIFY_FAIL` 指认的是本次运行，找不到对应记录，按 ③ 判 fail。同步前的旧记录不会重新生效。
- **连续免计次 FAIL**：第二次免计次 FAIL 时 `VERIFY_PASS` 已不存在，按 ② 取上一次运行记录中的值，写入本次记录，结果逐次传递。

**写入顺序**：免计次的 verify 依次执行以下三步：

1. 写本次验收历史（中央索引与提案运行目录，带 `formal_final_before`）；
2. 写 `VERIFY_FAIL`（内容为本次 `run_id`）；
3. 撤销 `VERIFY_PASS` 与下游标记。

各中断点的结果：

- **第 1 步之前中断**：标记未动，重试时按同一规则重新算出相同的值。
- **第 1 步之后、第 2 步之前中断**：`VERIFY_PASS` 仍在、没有 `VERIFY_FAIL`，判定与本次运行之前相同；重试时同样按顺序执行。
- **第 2 步之后、第 3 步之前中断**：`VERIFY_PASS` 与 `VERIFY_FAIL` 同时存在。按 ① `formal_final_result="pass"`，预算保留中断前的正式结果（`escalated` 不因此为 true）；切片 final 路径的出环资格要求没有 `VERIFY_FAIL`，因此 `converged=false`。重试后两个标记恢复一致。
- 撤销通过标记之前，持久证据已经落盘。

**`formal_final_before`**：

- 中央索引记录的新增可选字段，取值为 `"pass"` | `"fail"` | `null`。
- 只写在活跃提案、提案级、`outcome=completed` 且以免计次原因 FAIL 的 verify 记录上。
- 值为本次 verify 撤销 `VERIFY_PASS` 之前（第 1 步写入时）按上面规则算出的 `formal_final_result`；读取出错、无法得出时为 `null`（读取方按 ② 不成立处理）。
- 其他 verify 记录、发布级记录、`aborted` 记录与 smoke 记录不写该字段。
- 字段存在而取值不在上述三者之内时，该记录按损坏处理（`verification_history_corrupt`）。
- §2.104.3 的中央索引白名单相应增加这一可选字段；`schema` 标识不变，读取方遇到没有该字段的记录照常读取，旧读取方忽略该字段。`history list` / `history show` 原样返回。

**已知边界**：免计次运行的两处历史同时写入失败时，verify 仍写 `VERIFY_FAIL`（内容为本次 `run_id`）并撤销 `VERIFY_PASS`（本次 Gate FAIL 必须阻止出环）。撤销前的结果随之丢失，按 ③ 保守判 fail。此时 verify 已按既有规则报告 `verification_history_write_failed`。

### 2.117.8 兼容性

- 账本格式、`loop_state` 字段集合、verify JSON、退出码不变；验收历史只多一个可选字段。
- 没有免计次 FAIL 的提案，`converged` / `escalated` 与引入前一致：
  - 末行判绿路径：末行为 pass 时 `VERIFY_FAIL` 已被该次 PASS 清除。
  - 切片 final 路径：`VERIFY_FAIL` 不指认免计次运行（空文件或不存在），`formal_final_result` 只由 `VERIFY_PASS` 的有无决定，与引入前的公式相同；分支同步、增量修正清除标记后同样如此。出环资格新增的「没有 `VERIFY_FAIL`」在正常运行中与引入前一致，因为 verify 写其中一个标记时总会删除另一个。
- 发布级运行、initial 项目、没有活跃提案的 verify 行为逐字不变。

### 2.117.9 实现映射与追溯

| 能力 | 主要代码路径 | 主要测试路径 |
|---|---|---|
| 免计次判定、`formal_final_before` 计算与写入 | `cli/src/commands/verify.ts`（`appendLoopIter` 调用前按 `gate.reason` 判断；复用 `PRECHECK_REASONS`） | `cli/test/s27-*.test.ts` |
| 收敛与升级分开判定、切片 final 取证 | `cli/src/lib/flow-loop-derive.ts` | `cli/test/s27-*.test.ts` |
| 合并两处历史来源、新增可选字段的读写校验 | `cli/src/lib/verification-history.ts` | `cli/test/s27-*.test.ts` |
| 免计次运行的写入顺序、`VERIFY_FAIL` 写入 `run_id` | `cli/src/commands/verify.ts`（测试专用中断点 `OPENLOGOS_TEST_VERIFY_STOP_BEFORE_MARKERS`：设置时写完历史即退出，生产路径不设置） | `cli/test/s27-*.test.ts` |

- 场景：S27（S13、S31 在 S27 中说明）；测试：`core-S27-test-cases.md`「八、环境与分层问题不计入修复迭代」；需求：AC-LOOP-PRECHECK-01～10。
