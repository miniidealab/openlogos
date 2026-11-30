## MODIFIED — 7. verify 模式与集合

有效 PASS checkpoint 对应的切片集合为 `P`；按 manifest 顺序第一个不在 P 的切片为 A：

```text
A exists:
  mode = slice-checkpoint
  eligible = B ∪ owned(P) ∪ owned(A)      # verify_scope = baseline（含缺省）
  eligible = owned(P) ∪ owned(A)          # verify_scope = owned
  pending = C − owned(P) − owned(A)

A absent and code section complete:
  mode = final
  eligible = D
  pending = ∅
```

`verify_scope` 取 manifest 冻结值（§3），缺省为 `baseline`。`owned` 范围下基线 B 不在 eligible：不计入分母、不计 uncovered；基线回归由 final 承担，final 的集合与硬门不随范围变化。checkpoint 执行预跑命令前注入 `OPENLOGOS_VERIFY_SLICE_SCOPE=<verify_scope>`（与 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 一起）；final 不注入该变量。

checkpoint 对 eligible 执行既有 100% 覆盖、合法状态、去重和通过率 Gate。PASS 追加 checkpoint、不写 `VERIFY_PASS`；FAIL 写 `VERIFY_FAIL` 与 `LOOP_ITERS{verify_mode:"slice-checkpoint",attempted_slice_id:A}`。final 保持全量硬门，只有 PASS 写 `VERIFY_PASS`。

**环境与分层停因例外（verify-precheck-not-loop-iter）**：活跃提案的 checkpoint 或 final 以 `gate.reason` 为 `verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid` 或 `case_tier_mismatch` 判 FAIL 时，照常写 `VERIFY_FAIL`；checkpoint 照常向 `SLICE_CHECKPOINTS.jsonl` 追加 A 的 FAIL 尝试记录（审计），但**不写** `LOOP_ITERS`。FAIL 尝试记录不进入 P，确认集合与下一次 A 不变；之后 A 的真实测试失败照常写 `LOOP_ITERS{verify_mode:"slice-checkpoint",attempted_slice_id:A}`。final 以这些原因 FAIL 时同样不写 `LOOP_ITERS`，本次验收历史记录带 `formal_final_before`（功能规格 §2.117.7）。

pending 不是 reporter status，不生成结果、不进入 uncovered。runner 输出 pending ID 时返回 `result_outside_eligible_scope`；`owned` 范围下输出基线 ID 同样返回 `result_outside_eligible_scope`。

### 7.1 与模块范围求交（module-scoped-verify）

多模块项目启用按模块限定 verify 范围时（启用条件与范围 M 的计算见功能规格 §2.96），上述集合先与**范围内用例集** `S` 求交，再进入 checkpoint / final 判定：

```text
D_M = D 中定义在「文件名前缀 ∈ M 的测试规格」或「不带已登记模块前缀的全局测试规格」里的 ID
S   = D_M ∪ C
B_S = B ∩ S

A exists:
  mode = slice-checkpoint
  eligible = B_S ∪ owned(P) ∪ owned(A)    # verify_scope = baseline（含缺省）
  eligible = owned(P) ∪ owned(A)          # verify_scope = owned（C ⊆ S，求交不改变结果）
  pending = C − owned(P) − owned(A)

A absent and code section complete:
  mode = final
  eligible = D ∩ S
  pending = ∅
```

- **变更测试始终在范围内**：本提案修改的测试 `C` 无条件并入 `S`。测试 delta 的文件名前缀本就会把其模块计入 M，这一条用来保证即使出现前缀与 M 不一致的情况，`owned`、`confirmed`、`attempted` 与 `pending` 也不会被范围裁掉；`O = C` 等 §5 不变量不变。
- **范围外结果**：结果行 `id ∈ D − S` 时既不进入 eligible 判定，也不返回 `result_outside_eligible_scope`，而是按 `spec/test-results.md`「按模块限定 verify 范围的运行约定」忽略，计入 verify JSON 的 `scope.out_of_scope_result_count`。`result_outside_eligible_scope` 只用于范围内、但不在本次 eligible 中的 ID（如 pending）。
- **注入**：`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 注入求交后的 eligible。
- **未启用或 `scope.mode` 为 `all` / `fallback-full`**：`S = D`，上式退化为本节开头的原始公式，行为与引入前一致。
- manifest、checkpoint ledger 与 fingerprint 的格式不因模块范围改变（`verify_scope` 是验收范围，不是模块范围）。范围 M 不写入 manifest，每次 verify 按当时的改动重新计算。因此同一 manifest 下，前后两次 checkpoint 的范围可以不同；已采信的 checkpoint 不因后续范围变化而重新判定。
