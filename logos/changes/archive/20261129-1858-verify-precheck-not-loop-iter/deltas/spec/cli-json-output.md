## ADDED — `LOOP_ITERS` 免计次原因与验收历史字段 `formal_final_before`（verify-precheck-not-loop-iter）

> 来源变更：verify-precheck-not-loop-iter（Team #11）。规则权威见功能规格 §2.117。本节补充 §13「`LOOP_ITERS` JSONL 账本 schema」的写入条件，并为验收历史的「共用对象：run」新增一个可选字段；§13 的行 schema、路径、module 来源与状态回退不变。

### 对 §13 写入条件的补充

- **免计次原因**：launched 活跃提案的提案级 verify 判 Gate FAIL、`gate.reason` 为 `verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid` 或 `case_tier_mismatch` 时，**不追加**提案目录 `logos/changes/<slug>/LOOP_ITERS`，与 §13 已列的配置类早退一样不计为一次迭代。与配置类早退不同的是，这类运行照常写 `VERIFY_FAIL`、清除 `VERIFY_PASS` 及下游 `DEPLOY_DONE` / `SMOKE_*`，照常输出 verify JSON、写报告与验收历史。
- **照常追加**：其余 Gate FAIL（含 `failed_cases`、`pre_run_failed`、`test_change_set_invalid`）与 PASS 按 §13 与切片规则追加；用例失败与分层错误同时存在时 `gate.reason` 为 `failed_cases`。
- **不适用**：initial 项目级账本 `logos/resources/verify/LOOP_ITERS` 仍对任何 Gate FAIL 追加；发布级 verify 照旧不写账本。
- **`loop_state` 的派生**：活跃提案的 `converged` / `escalated` 按 `spec/flow-spec.md`「收敛公式」中的「活跃提案的收敛与升级分开判定」派生，`loop_state` 字段集合与 `iteration` 的定义（= 按 module 过滤后的行数）不变。
- 账本行 schema、`iter` 的计算与读取方式不变；不回溯清理既有行。

### 验收历史记录的可选字段 `formal_final_before`

「共用对象：run」新增一个可选字段：

```jsonc
"formal_final_before": "pass"     // 可选；"pass" | "fail" | null
```

- **写入条件**：verify 记录同时满足以下各项时写入，其他 verify 记录、发布级记录、`aborted` 记录与 smoke 记录不写：
  - guard 有活跃提案（`proposal` 非 null）；
  - `level` 为 `"proposal"`、`outcome` 为 `"completed"`；
  - `gate.result` 为 `FAIL`，且 `gate.reason` 属于上节的免计次原因。
- **取值**：本次 verify 撤销 `VERIFY_PASS` 之前算出的正式 final 结果，算法见 `spec/flow-spec.md`「收敛公式」的 `formal_final_result`：
  - 提案目录有 `VERIFY_PASS` 为 `"pass"`；
  - 否则 `VERIFY_FAIL` 的内容指认的 `run_id` 在中央索引或提案运行目录 `record.json` 中有本提案带该字段的免计次记录时，沿用其值；
  - 否则为 `"fail"`；
  - 读取出错、无法得出时为 `null`。
- **写入顺序与标记内容**：免计次的 verify 依次执行三步：
  1. 写本次历史记录（中央索引与提案运行目录）；
  2. 写 `VERIFY_FAIL`，内容为本次 `run_id`（单行）；
  3. 撤销 `VERIFY_PASS` 与下游标记。

  其他 FAIL 照旧写空的 `VERIFY_FAIL`。读取方只判断该标记是否存在，行为不变。
- **校验**：字段存在而取值不是 `"pass"`、`"fail"`、`null` 之一时，该记录按损坏处理（`verification_history_corrupt`）。
- **兼容**：`schema` 标识不变（`openlogos/verification-run@1`）；读取方遇到没有该字段的记录照常读取；0.16.36 之前的读取方忽略该字段。中央索引与提案运行目录 `record.json` 写的是同一份记录。
- `history list` / `history show` 原样返回该字段；verify 的 `data` 不新增字段。
