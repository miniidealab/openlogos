## ADDED — S27 环境与分层问题不计入修复迭代验收补充（verify-precheck-not-loop-iter）

> 来源：Team 需求池 openlogos #11「verify 环境预检失败与用例分层错误被计入正式修复迭代，补好环境后可能直接撞上 loop-exhausted」。规则权威见功能规格 §2.117、`spec/flow-spec.md`「loop 计数」「收敛公式」、`spec/test-slice-manifest.md` §7 与 `spec/cli-json-output.md`「`LOOP_ITERS` 免计次原因与验收历史字段 `formal_final_before`」。

### 场景定义

- **触发条件**：活跃提案的 implement loop 已激活，`openlogos verify` 因为环境预检拒绝（`verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid`）或用例分层错误（`case_tier_mismatch`）判 Gate FAIL 时。0.16.35 及之前，这类 FAIL 与真实用例失败一样向提案的 `LOOP_ITERS` 追加一行，消耗修复预算；只剩最后一次预算时，补好环境重新驱动会先停在 `gate:implement:loop-exhausted` 硬红线上。
- **用户价值**：环境没准备好、验收要求没声明或用例分层错误这类修复 Agent 改代码消除不了的问题，不消耗修复预算，也不会让循环误判为耗尽或误判为已收敛；补好环境后可以直接再验，真实失败照常计次。
- **优先级**：P1
- **主路径**：用户在启用自愈循环的提案中执行 `openlogos verify`，预检发现缺少已声明的环境变量，Gate FAIL、写 `VERIFY_FAIL`，`LOOP_ITERS` 不追加；用户补齐环境后重新验收，按真实结果计次与出环。

### 验收条件

#### AC-LOOP-PRECHECK-01：四种原因不追加 `LOOP_ITERS`
- **GIVEN** 活跃提案（launched 模块）的 implement loop 已激活
- **WHEN** `openlogos verify`（提案级，非 `--release`）的 Gate FAIL，`gate.reason` 为 `verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid` 或 `case_tier_mismatch`
- **THEN** 提案目录 `LOOP_ITERS` 字节不变，`loop_state.iteration` 不变；Gate 结论与 `gate.reason`、`VERIFY_FAIL` 的写入与 `VERIFY_PASS` / `DEPLOY_DONE` / `SMOKE_*` 的清除、验收报告、verify JSON 与验收历史记录照常写出，与引入前相同（验收历史记录另带 AC-LOOP-PRECHECK-07 的 `formal_final_before`）

#### AC-LOOP-PRECHECK-02：真实失败与 PASS 照常计次
- **WHEN** Gate FAIL 的原因是其他取值（含 `failed_cases`、`pre_run_failed`、`test_change_set_invalid`），或 Gate PASS
- **THEN** 按引入前的规则追加 `LOOP_ITERS`（切片模式下 checkpoint PASS 与 final PASS 照旧不追加）；用例失败与分层错误同时存在时 `gate.reason` 为 `failed_cases`，照常计次

#### AC-LOOP-PRECHECK-03：只剩一次预算时环境停点不耗尽
- **GIVEN** `iteration = max_iters − 1`，最近一次计入预算的验收为 FAIL
- **WHEN** verify 以四种原因之一 FAIL，随后补齐环境再次 verify
- **THEN** 环境停点前后 `iteration` 相同、`escalated=false`，`next` 不给出 `gate:implement:loop-exhausted`；补齐环境后的那次验收按真实结果计次（真实失败使 `iteration = max_iters` 并照常升级）

#### AC-LOOP-PRECHECK-04：以账本末行判绿的路径不被旧 PASS 放行
- **GIVEN** 活跃提案的收敛以 `LOOP_ITERS` 末行判绿（`until: tests_green`，或 `code_slices_green` 的无切片 / 无 manifest 回退路径），账本末行为 pass
- **WHEN** 随后一次 verify 以四种原因之一 FAIL
- **THEN** 账本不变、提案目录有 `VERIFY_FAIL`，`converged=false`，不出环；补齐环境重新验收 PASS 后 `VERIFY_FAIL` 被清除，按既有规则出环

#### AC-LOOP-PRECHECK-05：升级判定只看正式结果
- **THEN** `escalated = iteration ≥ max_iters ∧ ¬正式收敛`，正式收敛只读计入预算的正式验收结果，不读 `VERIFY_FAIL`；出环（`converged=true`）须正式收敛且本次结果没有撤销出环资格。上限情形一：账本为 fail、pass 且 `iteration = max_iters`，再遇四种原因之一 FAIL → `converged=false`、`escalated=false`，补齐环境重新验收 PASS 后出环。上限情形二：最近一次正式验收为 FAIL 且 `iteration ≥ max_iters` → `escalated=true`，之后的四种原因 FAIL 不改变耗尽状态

#### AC-LOOP-PRECHECK-06：切片 final 路径的正式结果取自验收历史
- **GIVEN** 有切片且 manifest 有效的活跃提案，全部切片已确认并勾选，`iteration ≥ max_iters`，随后一次真实 final 验收 PASS（切片模式下 final PASS 不追加账本行，账本行数不变）
- **WHEN** 再遇四种原因之一 FAIL（`VERIFY_PASS` 被删除）
- **THEN** `converged=false`、`escalated=false`，可以重新验收；补齐环境重新 final PASS 后出环。对照：最近一次正式 final 为 FAIL 且 `iteration ≥ max_iters` 时保持 `escalated=true`

#### AC-LOOP-PRECHECK-07：正式 final 证据、`formal_final_before` 与写入顺序
- **THEN** 切片 final 路径的正式 final 结果按以下规则取：
  - 提案目录有 `VERIFY_PASS` 时为 pass；
  - 否则 `VERIFY_FAIL` 的内容是一个 `run_id`，且中央索引 `logos/resources/verify/history/<run_id>.json` 或提案运行目录 `logos/changes/<slug>/verify-runs/<run_id>/record.json` 中有该次本提案免计次记录时，取其 `formal_final_before`；
  - 否则为 fail。
- 切片 final 路径的出环要求 `VERIFY_PASS` 存在且 `VERIFY_FAIL` 不存在。
- 免计次运行依次执行三步：写两处历史（带 `formal_final_before`）→ 写内容为本次 `run_id` 的 `VERIFY_FAIL` → 撤销 `VERIFY_PASS`。其他 FAIL 照旧写空的 `VERIFY_FAIL`。具体情形：
  - **无历史中断重试**：验收历史中没有本提案记录、真实 final PASS 留有 `VERIFY_PASS` 时遇四种原因之一 FAIL，该次记录 `formal_final_before="pass"`，`converged=false`、`escalated=false`；在写完历史、改标记之前中断后重试，结果相同。
  - **双标记中断**：写完 `VERIFY_FAIL`、撤销 `VERIFY_PASS` 之前中断时，重试前读取状态为 `converged=false`、`escalated=false`。
  - **中央索引漏写**：一次真实 final FAIL 使 `iteration ≥ max_iters` 而中央索引漏写时，`VERIFY_FAIL` 为空文件，按规则判 fail，`escalated=true`。
  - **分支同步、增量修正**：`openlogos branch sync` 或 `merge --amend` 清除 `VERIFY_PASS` 与 `VERIFY_FAIL` 后，证据失效，`converged` / `escalated` 与引入前一致（已达上限时 `escalated=true`），须重新验收。之后再遇免计次 FAIL 且两处历史均写入失败时，仍为 `escalated=true`，同步前的旧记录不重新生效。

#### AC-LOOP-PRECHECK-08：切片 checkpoint 保留尝试记录
- **GIVEN** 当前尝试切片为 A
- **WHEN** checkpoint verify 以四种原因之一 FAIL
- **THEN** `SLICE_CHECKPOINTS.jsonl` 照常追加 A 的 FAIL 尝试记录；已确认切片集合不变，下一次 `attempted_slice_id` 仍为 A；`LOOP_ITERS` 行数不变；A 之后的真实测试失败照常追加一行（`verify_mode=slice-checkpoint`、`attempted_slice_id=A`）

#### AC-LOOP-PRECHECK-09：initial 项目与发布级运行不变
- **THEN** initial 项目的循环账本计次与收敛判定与引入前逐字一致（四种原因的 FAIL 仍追加 fail 行）；`openlogos verify --release` 照旧不写 `LOOP_ITERS`，其历史记录不带 `formal_final_before`；没有活跃提案时不写 `formal_final_before`

#### AC-LOOP-PRECHECK-10：0.16.36 安装态
- **THEN** 本机全局安装的 OpenLogos 为 0.16.36（本次批准的目标版本）；在一次性项目的活跃提案中，环境未就绪时 verify 不追加 `LOOP_ITERS`、历史记录带 `formal_final_before`，真实用例失败照常追加，补齐环境后 PASS 照常追加
