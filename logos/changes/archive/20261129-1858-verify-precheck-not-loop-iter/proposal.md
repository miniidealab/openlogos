# 变更提案：verify-precheck-not-loop-iter

> module: core | created: 2026-11-30

## 变更原因
来源：Team 需求池 openlogos #11「verify 环境预检失败与用例分层错误被计入正式修复迭代，补好环境后可能直接撞上 loop-exhausted」。

- **病灶**：`cli/src/commands/verify.ts` 收尾处 `if (!release) appendLoopIter(root, data.gate.result === 'PASS', sliceVerification);` 不区分失败原因。gate.reason 为 `verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid`（环境预检拒绝，预检失败分支不提前退出、照常走到这里）或 `case_tier_mismatch`（用例分层错误）时，仍向提案目录的 `LOOP_ITERS` 追加一行 fail。
- **后果**：正式循环状态按账本行数计迭代（`cli/src/lib/flow-loop-derive.ts`），到 `max_iters` 即升级为 `gate:implement:loop-exhausted`。只剩最后一次预算时遇到环境未就绪，即使驱动没有派任何修复，用户补好环境重新驱动也会先停在 loop-exhausted 硬红线上。这四种原因不是代码问题，修复 Agent 改不了，计入正式迭代只会白白消耗修复预算。
- **规格与实现不一致**：`spec/flow-spec.md`「loop 计数」写的是「只有 checkpoint/final 的真实 Gate FAIL 追加 `LOOP_ITERS`」，但「真实」没有定义，实现把环境与分层问题也算了进去。
- **复现**：在启用自愈循环的提案中声明一个 `verify.requirements.env` 变量且不设置，执行 `openlogos verify`，提案目录 `LOOP_ITERS` 新增一行 fail。0.16.35 仍如此。RunLogos 已在 driver 侧（RunLogos #35）对这四种原因停下、不派修复，但正式账本归 openlogos 所有，driver 不写也不回滚。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - `verify.ts` 已有 `PRECHECK_REASONS`（三种环境预检拒绝原因），并据此决定预检拒绝时不写其他产物；直接复用这一集合，再加上 `case_tier_mismatch`。
  - `LOOP_ITERS` 的写入只有 `appendLoopIter` 一处；在调用前按 gate.reason 判断即可，不动账本格式、读取与 `flow-loop-derive.ts` 的计数逻辑。
- 为什么不能更小：
  - 只在 driver 侧不派修复（RunLogos #35 已做）——正式账本仍会多一行，预算照样被消耗。
  - 只排除三种环境预检原因、不含 `case_tier_mismatch`——用例分层错误同样要靠准备环境或改标 `[manual]` 解决，修复 Agent 改不了代码来消除它，需求原文要求一并排除。
- 本提案主动砍掉的：
  - 回溯清理既有账本中已被误计的行：账本 append-only，且无法事后可靠区分；需要时由用户重置提案循环。
  - 扩大到 `pre_run_failed`、`test_change_set_invalid` 等其他原因：它们可能源于代码或测试本身，判断不了时按真实失败计次更安全。
  - 新增「环境未就绪」计数或单独的账本：需求只要求不计入正式迭代，不需要新状态。

## 变更类型
设计级（不新增命令、输出字段与账本格式，只修订 `LOOP_ITERS` 的计次口径：明确哪些 Gate FAIL 不计入正式迭代）

## 变更范围
- 影响的需求文档：`core-01-requirements.md` 新增「S27 环境与分层问题不计入修复迭代验收补充」（新前缀 AC-LOOP-PRECHECK）
- 影响的功能规格：`core-01-feature-specs.md` 新增 §2.117「环境与分层问题不计入修复迭代（verify-precheck-not-loop-iter）」；规范 `spec/flow-spec.md`「loop 计数」修订「真实 Gate FAIL」的含义并补充提案路径的出环条件；`spec/test-slice-manifest.md` checkpoint FAIL 的写入条款补四种停因例外；`spec/cli-json-output.md` §13 `LOOP_ITERS` 账本说明何时不追加
- 影响的业务场景：S27 循环迭代（新增小节与 EX）；S13 验收（verify 收尾不追加账本的条件）、S31 代码切片循环（checkpoint / final 的计次）在 S27 中说明，不另立场景
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无（非 API 项目）；单元与场景测试 `core-S27-test-cases.md` 新增 UT-S27-41 起、ST 用例；部署方案新增 0.16.36 节，安装态 smoke 新增本次用例

## 部署影响
- 是否需要部署：是
- 部署原因：计次逻辑在全局 CLI 的 verify 中，装进本机全局后各项目的循环才不再误计
- 影响环境：测试（本机全局，登记表 `proposal_default_env: test`）
- 是否涉及数据迁移：否
- 是否需要回滚预案：是
- 是否需要 smoke：是

## UI/UX 变更声明

```yaml
ui_impact: false            # 本次是否触及界面（GUI 项目才有意义）
design_system_mode: generated   # generated | fallback（fallback 时须填 design_system_fallback_reason）
design_system_fallback_reason: ""
pages: []                   # 每项 {id, prototype: core-NN-<slug>.html, description}
```

## 决策澄清

```yaml
schema: openlogos/clarification@1
mode: adaptive
status: complete
impacts:
  data:
    status: none
    reason: LOOP_ITERS 账本格式不变，不迁移、不回溯清理既有行
  compatibility:
    status: none
    reason: 只是少追加一类账本行；Gate 结论、VERIFY_FAIL 标记、JSON 输出、验收历史与报告不变；真实用例失败照常计次
  security_privacy:
    status: none
    reason: 不涉及权限、凭据与 guard 判定
  public_release:
    status: none
    reason: 只部署到本机 test 环境，不 npm publish、不打 tag
  external_commitment:
    status: none
    reason: 不新增对外接口或输出字段
decisions:
  - id: C01
    category: compatibility
    source: policy
    question: 哪些 Gate FAIL 不计入正式修复迭代
    choice: "适用范围限于活跃提案的循环账本（launched 模块、提案目录下的 LOOP_ITERS）：gate.reason 为 verify_env_not_ready、acceptance_requirement_undeclared、verify_requirements_invalid（环境预检拒绝）或 case_tier_mismatch（用例分层错误）时，verify 不向提案的 LOOP_ITERS 追加行；其余 Gate FAIL（含 failed_cases、pre_run_failed 等）与 PASS 照常追加。initial 项目的循环账本保持现有计次（proposal-r1 F1：initial 没有逐次失败标记，免计数会让旧的 pass 行把本次失败当作已收敛）。出环判定配套修订：提案路径上凡以账本末行 pass 判绿（tests_green，及 code_slices_green 的无切片回退路径），另须提案目录没有 VERIFY_FAIL——本次未计入的 FAIL 照常写 VERIFY_FAIL，先 PASS 后预检 FAIL 时不会出环。升级判定与出环判定分开（proposal-r2 F1）：是否升级为 loop-exhausted 只依据最近一次计入预算的正式验收结果（iteration ≥ max_iters 且「正式收敛」为假）：以账本末行判绿的路径取 LOOP_ITERS 末行是否 pass；切片 final 路径取验收历史中最近一次正式 final 的结果，并沿用既有的 manifest 有效与切片全部勾选条件（proposal-r3 F1：不读 VERIFY_PASS，因为免计次的预检失败会删除它；proposal-r4 F1：也不读 LOOP_ITERS 的 final 行，因为切片 final PASS 不写账本行）。取证规则（proposal-r5 F1、delta-r1 F1/F2、delta-r2 F1/F2）：切片 final 的 formal_final_result 依次判定——提案目录有 VERIFY_PASS 为 pass；否则 VERIFY_FAIL 的内容是一个 run_id，且中央索引 logos/resources/verify/history/<run_id>.json 或提案运行目录 logos/changes/<slug>/verify-runs/<run_id>/record.json 中有该次本提案免计次记录时取其 formal_final_before；否则为 fail。免计次的 verify 写 VERIFY_FAIL 时内容为本次 run_id，其他 FAIL 照旧写空文件、PASS 删除它，分支同步与 merge --amend 一并清除 VERIFY_PASS 与 VERIFY_FAIL——证据只绑定到撤销通过资格的那一次运行，其余情况判定回到引入前的公式。formal_final_before 是本提案新增的历史记录字段，只写在免计次运行的 verify 记录上，值为 \"pass\" | \"fail\" | null，是撤销 VERIFY_PASS 之前按同一规则算出的结果。写入顺序：免计次的 verify 先写两处历史，再写 VERIFY_FAIL（本次 run_id），最后撤销 VERIFY_PASS；切片 final 路径的出环要求有 VERIFY_PASS 且无 VERIFY_FAIL，因此中断留下两个标记时预算保留中断前的结果、但不出环。已知边界：免计次运行的两处历史同时写入失败时撤销前的结果丢失，按 fail 保守判定，此时 verify 已按既有规则报告 verification_history_write_failed。出环另须本次结果没有撤销出环资格：以账本末行判绿的路径须无 VERIFY_FAIL，切片 final 路径须有 VERIFY_PASS 且无 VERIFY_FAIL（预检失败照常删除前者、写入后者）——正式账本原已收敛、仅因本次预检失败暂停出环时停在可重验状态（converged=false、escalated=false），补齐环境重新验收 PASS 后出环；最后一次正式失败已耗尽预算时照旧为耗尽。切片 checkpoint（proposal-r1 F2）：SLICE_CHECKPOINTS.jsonl 照常追加本片的 FAIL 尝试记录（审计），确认集合与下一次 attempted_slice_id 不变，只是不追加 LOOP_ITERS。Gate 结论、VERIFY_FAIL 标记、报告、JSON 输出与验收历史照常写出。"
    reason: "需求 #11 原文范围；这四种原因靠准备环境、声明要求或改标用例解决，修复 Agent 改代码消除不了，计入正式迭代只会消耗预算并可能直接卡在 loop-exhausted 硬红线"
    scope: "cli/src/commands/verify.ts 的 LOOP_ITERS 追加（限活跃提案）；cli/src/lib/flow-loop-derive.ts 的提案路径出环与升级判定（末行判绿另须无 VERIFY_FAIL；切片 final 升级依据读 cli/src/lib/verification-history.ts 的验收历史——合并中央索引与提案运行目录 record.json，免计次运行的 verify 记录新增 formal_final_before 字段）；spec/flow-spec.md「loop 计数」与收敛判定、spec/test-slice-manifest.md checkpoint FAIL 写入条款、spec/cli-json-output.md §13、功能规格 §2.117、S27"
    rejected: "回溯清理已误计的行——账本 append-only、无法可靠区分；把 pre_run_failed 等也排除——可能源于代码问题，判断不了时按真实失败计次；initial 项目同样免计数——initial 无逐次失败标记，需另行设计出环依据，不在本提案范围；在账本中写带「不计数」标记的行——改变账本格式与计数逻辑，范围更大"
  - id: C02
    category: deployment
    source: policy
    question: 本提案是否部署、部署到哪个环境、怎么部署、怎么回滚、以什么为 smoke 证据
    choice: 部署到 test（登记表 proposal_default_env）；部署方式为登记表 test.deploy（mode script，scripts/deploy-local.mjs），提案通道执行 openlogos deploy --env test；回滚按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」——脚本失败时以本次回执记录的部署前安装态为准，成功落账后显式回滚以执行时 env show test 的 previous_ref 为准（规划时观测到 test 的 current_ref 为 1e3ff752，即 0.16.35，仅为观测值）；smoke 证据为 logos.config.json 的 smoke.command（node scripts/run-smoke.js）经 openlogos smoke --env test 的实际运行结果
    reason: env list 的 proposal_default_env 为 test；计次逻辑在全局 CLI 中
    scope: "[deploy] 段、部署方案与 smoke 用例 delta、升版 0.16.36；不含 npm publish / tag"
    rejected: 不部署——其他项目的循环仍会误计
unresolved: []
defaults:
  - "不计入的本次运行（活跃提案）：loop_state.iteration 与 escalated 不变；仅剩一次预算时，环境停点前后正式迭代数相同，补齐环境后可以再验，之后真实失败照常计次。"
  - "升级与出环分开判定：escalated = iteration ≥ max_iters 且「正式收敛」为假，「正式收敛」只读正式验收结果（末行判绿路径取 LOOP_ITERS 末行；切片 final 路径：有 VERIFY_PASS 为 pass，否则按 VERIFY_FAIL 中记录的 run_id 取该次免计次记录的 formal_final_before，另须 manifest 有效与切片全部勾选），不读 VERIFY_FAIL；出环须「正式收敛」且本次结果未撤销出环资格（末行判绿路径无 VERIFY_FAIL，切片 final 路径有 VERIFY_PASS 且无 VERIFY_FAIL）。切片 final 上限情形：账本已达上限（例如此前 final FAIL 耗尽预算行数）、切片全部勾选、随后真实 final 验收 PASS（不追加账本行，账本行数不变、最后一条 final 行仍是旧 FAIL），再遇预检 FAIL（VERIFY_PASS 被删）→ converged=false、escalated=false，补齐环境重新 final PASS 后出环；最后一次正式 final FAIL 已耗尽预算时保持耗尽。历史写入失败情形：旧正式 final PASS 之后，一次真实 final FAIL 使预算达上限而中央索引漏写 → 从提案运行目录的 record.json 识别这次更新的 FAIL，escalated=true；验收历史中没有正式 final 记录、真实 final PASS 留有 VERIFY_PASS 时遇预检 FAIL → 免计次运行记录 formal_final_before=\"pass\"，converged=false、escalated=false，可重验。上限情形一：账本 fail、pass 且已达 max_iters，再遇预检 FAIL → converged=false、escalated=false，停在可重验，补齐环境重新验收 PASS 后出环。上限情形二：最后一次正式 FAIL 已耗尽预算 → escalated=true，之后的预检 FAIL 不改变耗尽状态。"
  - "出环判定：本次未计入的 FAIL 照常写 VERIFY_FAIL；提案路径以账本末行 pass 判绿时另须无 VERIFY_FAIL，因此「先 PASS、再预检 FAIL」不会出环，补齐环境重新验收 PASS 后 VERIFY_FAIL 被清除、按既有规则出环。code_slices_green 有切片时仍以 VERIFY_PASS 与切片勾选为准（FAIL 已删除 VERIFY_PASS）。"
  - "切片 checkpoint：SLICE_CHECKPOINTS.jsonl 照常追加本片 FAIL 尝试记录；该记录不改变确认集合，下一次 attempted_slice_id 仍是本片；LOOP_ITERS 行数不变；同片之后真实测试失败照常计次。"
  - "initial 项目：循环账本的计次与出环判定与引入前一致（本提案不改）。"
  - "发布级运行本来就不写 LOOP_ITERS，不受影响。"
  - "新增编号：功能规格 §2.117、UT-S27-41 起，需求验收条件新前缀 AC-LOOP-PRECHECK；目标版本 0.16.36（升版前 cli/package.json 应为 0.16.35 且 registry 中不存在 0.16.36）。"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:                   # 每项 { id: "S13", reason: "<为什么受波及>" }
  - id: S27
    reason: LOOP_ITERS 计次与 loop-exhausted 升级属于循环迭代场景
  - id: S13
    reason: verify 收尾的账本追加与环境预检、用例分层的 gate.reason 判定
  - id: S31
    reason: 代码切片循环的 checkpoint / final 计次走同一处追加
```

## 变更概述
活跃提案的 verify 在判定 Gate FAIL 后，如果原因是环境预检拒绝（`verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid`）或用例分层错误（`case_tier_mismatch`），不再向提案的 `LOOP_ITERS` 追加迭代行；真实用例失败等其他原因照常计次。为了不让此前的 PASS 行把本次失败当成已收敛，提案路径上以账本末行判绿时另须没有 `VERIFY_FAIL`；是否升级为预算耗尽只依据最近一次计入预算的正式验收结果（切片 final 路径取验收历史中最近一次正式 final 的结果——final PASS 不写账本行，`VERIFY_PASS` 又会被预检失败删除），所以最后一次正式迭代通过后遇到预检失败只会暂停在可重验状态；切片 checkpoint 的 FAIL 尝试记录照常保留。initial 项目不改。这样环境没准备好不会消耗修复预算，也不会让只剩一次预算的循环直接卡在 loop-exhausted，补好环境后可以再验。

Gate 结论、`VERIFY_FAIL` 标记、报告、JSON 输出与验收历史都不变，账本格式不变、不回溯清理。规格上把 `spec/flow-spec.md`「只有真实 Gate FAIL 追加 `LOOP_ITERS`」中的「真实」写清楚。随本提案升版 0.16.36 并部署到本机 test。
