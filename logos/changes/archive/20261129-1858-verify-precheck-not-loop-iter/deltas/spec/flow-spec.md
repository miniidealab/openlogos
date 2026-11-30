## MODIFIED — loop 计数

- 只有 checkpoint/final 的真实 Gate FAIL 追加 `LOOP_ITERS`。
- **「真实 Gate FAIL」不含环境与分层原因（verify-precheck-not-loop-iter，仅活跃提案账本）**：活跃提案的提案级 verify 判 Gate FAIL、`gate.reason` 为 `verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid`（环境预检拒绝）或 `case_tier_mismatch`（用例分层错误）时，不追加提案目录的 `LOOP_ITERS`；Gate 结论、`VERIFY_FAIL` 与下游标记的清除、报告、JSON 与验收历史照常写出。其余 Gate FAIL（含 `failed_cases`、`pre_run_failed`）照常追加；用例失败与分层错误同时存在时 `gate.reason` 为 `failed_cases`，照常追加。initial 项目级账本不适用本条，仍对任何 Gate FAIL 追加。规则权威见功能规格 §2.117。
- checkpoint 行必须携 `verify_mode=slice-checkpoint` 与非空 `attempted_slice_id`。
- manifest recovery、pending、checkpoint PASS 不增加 iteration。
- 免计次原因的 checkpoint FAIL 照常追加本片的 FAIL 尝试记录（`spec/test-slice-manifest.md` §7），不增加 iteration；确认集合与下一次 `attempted_slice_id` 不变。
- checkpoint PASS 之后的新切片拥有独立 repair 归属；`max_iters` 的既有总上限语义保持不变，但诊断同时输出当前 slice 的失败次数。
- final FAIL 可追加 `verify_mode=final`、`attempted_slice_id=null`。

## MODIFIED — 收敛公式

```text
all_slice_checkpoints_green = every(manifest.slices has current-hash PASS checkpoint)
final_green = latest final verify result is PASS
code_slices_green = section_complete:code ∧ all_slice_checkpoints_green ∧ final_green
```

checkpoint PASS 不再直接等同 `tests_green`；只有 final PASS 可以令 implement loop 出环。`VERIFY_PASS` 缺失时即使所有切片 checkpoint 已通过也不得进入 deliver。

**活跃提案的收敛与升级分开判定（verify-precheck-not-loop-iter）**：免计次的 Gate FAIL 不写账本，因此活跃提案的 `loop_state` 按下式派生（本式对活跃提案优先于 §12 中以「账本末行 pass」直接作为 `converged` 的通用表述；initial 项目保持既有公式）：

```text
formal_converged =
  末行判绿路径（until=tests_green；code_slices_green 的空 [code] 退化路径与无 manifest 兼容路径）：
    LOOP_ITERS（按 module）末行 result == "pass" ∧ 该路径既有的 [code] 勾选条件
  切片 final 路径（code_slices_green、有切片且有切片验收状态）：
    manifest_status == valid ∧ verify_mode == final ∧ [code] 全部勾选 ∧ formal_final_result == "pass"
exit_eligible =
  末行判绿路径：提案目录不存在 VERIFY_FAIL
  切片 final 路径：提案目录存在 VERIFY_PASS ∧ 不存在 VERIFY_FAIL
converged = formal_converged ∧ exit_eligible
escalated = iteration ≥ max_iters ∧ ¬formal_converged
```

- `formal_final_result`：
  - ① 提案目录存在 `VERIFY_PASS` → `"pass"`；
  - ② 否则，提案目录存在 `VERIFY_FAIL`、其内容为一个 `run_id`，且中央索引 `logos/resources/verify/history/<run_id>.json` 或提案运行目录 `logos/changes/<slug>/verify-runs/<run_id>/record.json` 中有该 `run_id` 的本提案免计次记录（`kind=verify`、`outcome=completed`、`level=proposal`，`formal_final_before` 为 `"pass"` / `"fail"`）→ 取该值；
  - ③ 否则 → `"fail"`。
  - 免计次的 verify 写 `VERIFY_FAIL` 时内容为本次 `run_id`。其他 FAIL 照旧写空文件，PASS 删除它；分支同步与 `merge --amend` 一并清除 `VERIFY_PASS` 与 `VERIFY_FAIL`。这些情况下 ② 都不再成立，判定回到引入前的公式。
- `formal_final_before` 由免计次的 verify 在撤销 `VERIFY_PASS` 之前按同一规则算出，写入本次历史记录（`spec/cli-json-output.md`「`LOOP_ITERS` 免计次原因与验收历史字段 `formal_final_before`」）。**写入顺序**：免计次的 verify 依次执行三步，中断后重试仍能读到撤销前的结果：
  1. 写两处历史；
  2. 写 `VERIFY_FAIL`（内容为本次 `run_id`）；
  3. 撤销 `VERIFY_PASS` 与下游标记。
- 第 2 步之后、第 3 步之前中断，会同时留下 `VERIFY_PASS` 与 `VERIFY_FAIL`：按 ① 预算保留中断前的正式结果，切片出环资格因 `VERIFY_FAIL` 存在而不成立。
- 正式账本已收敛、仅因本次免计次 FAIL 失去出环资格时，`converged=false`、`escalated=false`，停在可重验状态，补齐环境重新验收 PASS 后出环。最近一次正式结果为 FAIL 且 `iteration ≥ max_iters` 时 `escalated=true`，之后的免计次 FAIL 不改变耗尽状态。
- 没有免计次 FAIL 的提案，上式与引入前的结果一致。`gate:implement:loop-exhausted` 的不可自动放行规则不变。
