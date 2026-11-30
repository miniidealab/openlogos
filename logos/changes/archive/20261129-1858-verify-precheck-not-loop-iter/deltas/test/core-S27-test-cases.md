## ADDED — 八、环境与分层问题不计入修复迭代（verify-precheck-not-loop-iter）

> 来源变更：verify-precheck-not-loop-iter（Team #11）。规则权威见功能规格 §2.117；需求 AC-LOOP-PRECHECK-01～10。用例实现必须包含精确 ID，并由 OpenLogos reporter 写入结果。
>
> **夹具**：沿用本文件的临时项目方式。launched 单模块 `core`、guard 有活跃提案，implement loop 激活（builtin `max_iters:30` 或 overlay `set-loop` 指定较小的 `max_iters`）。
> - **环境预检**：用 `verify.requirements` 声明一个环境变量并在执行时不设置它，触发 `verify_env_not_ready`。另两种预检原因分别用未声明的验收标准（`acceptance_requirement_undeclared`）和非法的 `verify.requirements`（`verify_requirements_invalid`）触发。
> - **用例分层错误**：复用 `cli/test/s13-verify-skip-classification.test.ts` 的夹具。环境预检须通过（不声明缺失的环境变量），让一条用例位于当前提案的严格判定集合内，并为它写入一条没有合法平台原因的 skip 结果、无失败用例，由此触发 `case_tier_mismatch`。
> - **账本状态**：可直接预写 `LOOP_ITERS` 构造轮次；凡断言「verify 是否追加」的用例都真实执行 `openlogos verify`，并比较执行前后账本字节。
> - **验收历史**：可预写中央索引 `logos/resources/verify/history/<run_id>.json` 与提案运行目录 `logos/changes/<slug>/verify-runs/<run_id>/record.json` 构造。
> - **写入失败**：用不可写的目录模拟中央索引写入失败。

### 8.1 单元测试用例

| ID | 描述 | 前置条件 | 操作 | 预期结果 |
|---|---|---|---|---|
| UT-S27-41 | 环境未就绪不追加且其余产物不变 | 活跃提案、loop 激活，账本 1 行 fail，提案目录有 `VERIFY_PASS` 与 `DEPLOY_DONE` | 未设置已声明的环境变量，执行 `verify --format json` | Gate FAIL、`gate.reason=verify_env_not_ready`；`LOOP_ITERS` 字节不变；写 `VERIFY_FAIL`，`VERIFY_PASS`、`DEPLOY_DONE` 被清除；报告、JSON 与验收历史照常写出 |
| UT-S27-42 | 验收标准未声明不追加 | 同 UT-S27-41 的项目 | 触发 `acceptance_requirement_undeclared` | 同 UT-S27-41 的账本与标记断言，`gate.reason=acceptance_requirement_undeclared` |
| UT-S27-43 | 要求配置非法不追加 | 同上 | 触发 `verify_requirements_invalid` | 同上，`gate.reason=verify_requirements_invalid` |
| UT-S27-44 | 用例分层错误不追加；同时有失败按真实失败计次 | 活跃提案、loop 激活、环境预检通过，用例 X 在当前提案的严格判定集合内；账本 1 行 fail | ① 为 X 写一条无合法平台原因的 skip、无失败用例 → verify；② 保留 X 的 skip，另为一条用例写 fail 结果 → verify | ① `gate.reason=case_tier_mismatch`（不是 `verify_env_not_ready`），`tier_mismatch_cases` 含 X，账本字节不变；② `gate.reason=failed_cases`，`tier_mismatch_cases` 仍含 X，账本恰好追加一行 fail |
| UT-S27-45 | 真实失败与 PASS 照常计次 | `until: tests_green` 的活跃提案 | 依次触发 `failed_cases`、`pre_run_failed`、PASS 三次 verify | 账本依次追加 fail、fail、pass 三行，`iter` 连续 |
| UT-S27-46 | 只剩一次预算时环境停点不耗尽 | `max_iters:3`，账本 2 行 fail | ① 环境未就绪 verify → `next --format json`；② 设置环境变量后制造真实失败 verify → `next` | ① `iteration=2`、`escalated=false`，前沿不是 `gate:implement:loop-exhausted`；② `iteration=3`、`escalated=true`，前沿为 `gate:implement:loop-exhausted` |
| UT-S27-47 | 先 PASS、再预检 FAIL、修复环境后重新验收 | `until: tests_green`，`max_iters:5`，账本末行 pass、提案目录无 `VERIFY_FAIL` | ① 环境未就绪 verify → `status`；② 设置环境变量后 PASS verify → `status` | ① 账本不变、有 `VERIFY_FAIL`，`converged=false`、`escalated=false`、iteration 不变，前沿不出环；② 追加 pass 行、`VERIFY_FAIL` 被清除，`converged=true` |
| UT-S27-48 | 上限情形一：正式已收敛时暂停在可重验 | `until: tests_green`，`max_iters:2`，账本为 fail、pass | ① 环境未就绪 verify → `next`；② 设置环境后 PASS verify → `next` | ① `iteration=2`、`converged=false`、`escalated=false`，不给出 `gate:implement:loop-exhausted`；② `converged=true`，出环 |
| UT-S27-49 | 上限情形二：正式失败已耗尽时保持耗尽 | `max_iters:2`，账本为 fail、fail | 环境未就绪 verify → `next --auto` | 账本不变；`escalated=true`，前沿为 `gate:implement:loop-exhausted`（`skippable:false`），不写 `GATE_AUTO_PASSED` |
| UT-S27-50 | 切片 checkpoint 保留尝试记录 | 有效 manifest，切片 S1 已确认，当前尝试 S2；账本 0 行 | ① checkpoint 环境未就绪 verify；② `next`；③ 设置环境后让 S2 真实失败 verify | ① `SLICE_CHECKPOINTS.jsonl` 追加一条 S2 的 FAIL 记录，`LOOP_ITERS` 不变；② 确认集合仍为 {S1}，`attempted_slice_id=S2`；③ 账本追加一行 `verify_mode=slice-checkpoint`、`attempted_slice_id=S2` |
| UT-S27-51 | 切片 final 上限：final PASS 后预检 FAIL 可重验 | 有效 manifest、全部切片已确认并勾选，`max_iters:2`，账本 2 行 fail（最后一行为 `verify_mode=final`） | ① 真实 final PASS verify；② 环境未就绪 verify；③ 设置环境后 final PASS verify；每步后 `status` | ① 账本行数不变、验收历史新增 final PASS 记录、`converged=true`；② `VERIFY_PASS` 被删，本次记录 `formal_final_before="pass"`，`converged=false`、`escalated=false`；③ `converged=true` |
| UT-S27-52 | 切片 final 对照：正式 final 失败已耗尽 | 同 UT-S27-51，但最近一次正式 final 记录为 FAIL，无 `VERIFY_PASS` | 环境未就绪 verify → `status` | 本次记录 `formal_final_before="fail"`；`escalated=true` |
| UT-S27-53 | 中央索引漏写更新的 FAIL 时由提案运行目录识别 | 有效 manifest、全部切片已确认并勾选，`max_iters:2`；中央索引有一条较早的正式 final PASS | 中央索引不可写时真实 final FAIL verify（账本达上限）→ `status` | verify JSON 的 `history.write_status=failed`；提案运行目录有本次记录；`escalated=true`，没有被较早的 PASS 判为收敛 |
| UT-S27-54 | 无历史时 `formal_final_before` 保留撤销前的结果 | 有效 manifest、全部切片已确认并勾选，`max_iters:2`，账本 2 行 fail，两处验收历史均没有本提案记录，提案目录有 `VERIFY_PASS` | 环境未就绪 verify → `status` | 本次记录 `formal_final_before="pass"`；`VERIFY_PASS` 被删；`converged=false`、`escalated=false` |
| UT-S27-55 | 没有免计次记录时只看 `VERIFY_PASS` | 同 UT-S27-54 的切片状态，两处验收历史均为空或最新记录为真实 final | ① 有 `VERIFY_PASS` 时 `status`；② 无 `VERIFY_PASS`、有 `VERIFY_FAIL` 时 `status` | ① `converged=true`；② `escalated=true`；与引入前公式结果一致 |
| UT-S27-56 | `formal_final_before` 的写入范围与校验 | 活跃提案 | ① 真实失败、PASS、发布级 verify 各一次；② 环境未就绪 verify；③ 预写一条 `formal_final_before:"maybe"` 的记录后 `history list` | ① 三条记录都没有该字段；② 记录带该字段，取值为 `"pass"` / `"fail"` / `null` 之一，中央索引与提案运行目录 `record.json` 一致，`VERIFY_FAIL` 内容为该记录的 `run_id`（① 中真实失败写的 `VERIFY_FAIL` 为空文件）；③ 该记录按 `verification_history_corrupt` 告警并跳过；没有该字段的旧记录照常读取 |
| UT-S27-57 | initial 项目计次与收敛不变 | initial 单模块，overlay `set-loop` 激活，账本末行 pass | 环境未就绪 verify → `status` | initial 账本追加一行 fail（与引入前一致），`converged=false`；记录不带 `formal_final_before` |
| UT-S27-58 | 发布级运行与无活跃提案不受影响 | ① 活跃提案；② 无活跃提案的 launched 项目 | ① 环境未就绪时 `verify --release`；② 环境未就绪时 verify | ① 不写 `LOOP_ITERS`、不写 `formal_final_before`；② 不写任何账本、记录不带 `formal_final_before`；两者 Gate 与 JSON 与引入前一致 |
| UT-S27-59 | 分支同步使历史证据失效 | 有效 manifest、全部切片已确认并勾选，`max_iters:2`，账本 2 行 fail；随后真实 final PASS（历史有该 PASS 记录、提案目录有 `VERIFY_PASS`） | 复制两份相同状态：A 执行一次环境未就绪 verify；B 执行一次确实引入新提交的 `openlogos branch sync`，`status` 后再令两处历史目录均不可写、执行一次环境未就绪 verify；每步后 `status` | 两者都 `converged=false`，都须重新验收；A：`escalated=false`（免计次豁免）；B：同步后 `VERIFY_PASS` 与 `VERIFY_FAIL` 被清除，`escalated=true`，与引入前判定一致；随后的免计次 verify 报告 `verification_history_write_failed`，`VERIFY_FAIL` 内容为本次 `run_id`，仍为 `escalated=true`，同步前的免计次记录不重新生效 |
| UT-S27-60 | 写入顺序：写完历史、改标记之前中断后重试 | 同 UT-S27-54（两处历史为空、有 `VERIFY_PASS`、已达上限） | ① 设置测试中断点 `OPENLOGOS_TEST_VERIFY_STOP_BEFORE_MARKERS` 执行环境未就绪 verify；② 检查磁盘；③ 不设中断点再执行同一 verify → `status` | ① 进程在写完两处历史后退出；② 两处已有带 `formal_final_before="pass"` 的记录，`VERIFY_PASS` 仍在、尚无 `VERIFY_FAIL`；③ 新记录 `formal_final_before="pass"`，`VERIFY_PASS` 被删、`VERIFY_FAIL` 内容为新记录的 `run_id`，`converged=false`、`escalated=false` |
| UT-S27-61 | 双标记中断：重试前读取状态 | 有效 manifest、全部切片已确认并勾选，`max_iters:2`，账本 2 行 fail；预写本提案一条免计次记录 R（`formal_final_before="pass"`），提案目录同时有 `VERIFY_PASS` 与内容为 R 的 `run_id` 的 `VERIFY_FAIL`（模拟写完 `VERIFY_FAIL`、撤销 `VERIFY_PASS` 之前中断） | ① 重试前 `status`；② 执行同一环境未就绪 verify → `status` | ① `converged=false`、`escalated=false`；② `VERIFY_PASS` 被删、`VERIFY_FAIL` 内容为新记录的 `run_id`，新记录 `formal_final_before="pass"`，仍为 `converged=false`、`escalated=false` |

### 8.2 场景测试用例

| ID | 描述 | 覆盖步骤 | 操作序列 | 预期结果 |
|---|---|---|---|---|
| ST-S27-14 | 只剩一次预算的环境停点到出环 | S27 主路径 + EX-S27-PRECHECK-05 | `until: tests_green`、`max_iters:2`，第一次真实失败 → 环境未就绪 verify → `next` → 补齐环境 → 修复后 PASS → `next` | 全程不出现 `gate:implement:loop-exhausted`；账本为 fail、pass 两行；最终 `converged=true` |
| ST-S27-15 | 切片 checkpoint 环境停点不污染预算 | S27 + S31 + EX-S27-PRECHECK-07 | 两片提案：S1 checkpoint PASS → S2 checkpoint 环境未就绪 → 补齐环境 → S2 PASS → final PASS | `LOOP_ITERS` 始终为空；`SLICE_CHECKPOINTS.jsonl` 含 S2 的 FAIL 尝试与 PASS；最终 `converged=true` |
| ST-S27-16 | 切片 final 上限下的环境停点与历史写入失败 | S27 + EX-S27-PRECHECK-06/08 | 有效 manifest、全部切片已确认并勾选，`max_iters:2`，账本 2 行 fail：真实 final PASS → 环境未就绪 verify → `status` → 补齐环境 final PASS → `status`；再在中央索引不可写时制造一次真实 final FAIL → `status` | 环境停点后 `converged=false`、`escalated=false`；补齐后 `converged=true`；中央索引漏写的 FAIL 由提案运行目录识别，最终 `escalated=true` |

### 8.3 覆盖度校验

- [ ] 四种原因不追加且其余产物不变：UT-S27-41～UT-S27-44
- [ ] 真实失败与 PASS 照常计次：UT-S27-44、UT-S27-45
- [ ] 只剩一次预算：UT-S27-46、ST-S27-14
- [ ] 末行判绿路径的出环与上限情形：UT-S27-47～UT-S27-49
- [ ] 切片 checkpoint 尝试记录：UT-S27-50、ST-S27-15
- [ ] 切片 final 取证与 `formal_final_before`：UT-S27-51～UT-S27-56、ST-S27-16
- [ ] 证据失效与写入顺序：UT-S27-59～UT-S27-61
- [ ] initial 项目、发布级与无活跃提案不变：UT-S27-57、UT-S27-58
