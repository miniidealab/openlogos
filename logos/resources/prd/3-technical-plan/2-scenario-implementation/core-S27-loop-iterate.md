# S27：implement loop 真实迭代与预算隔离

### 场景目标

使 implement loop 只为当前 attempted slice 的真实验收失败计次；正常 checkpoint 推进、未来切片 pending 和 manifest 恢复均不消耗代码 repair budget。

### 参与者

- working Agent
- OpenLogos `next/status/verify`
- SliceVerificationService
- `LOOP_ITERS` 与 checkpoint 账本
- RunLogos 编排器

### 前置条件

- launched 提案已通过 slice-exit，implement loop 激活。
- manifest 有效，或可经 S28/S32 恢复。
- `max_iters` 与不可绕过的 `gate:implement:loop-exhausted` 保持既有配置。

### 后置条件

- 每条失败迭代可追溯到稳定 slice；所有切片 checkpoint 与 final 均通过后 loop 收敛。
- 可恢复规划事件不改变 loop iteration。

```mermaid
sequenceDiagram
    participant Host as RunLogos/用户
    participant Next as openlogos next
    participant Agent as working Agent
    participant Verify as openlogos verify
    participant Ledger as checkpoint + LOOP_ITERS

    Host->>Next: 查询当前动作
    Next-->>Host: code + attempted_slice_id
    Host->>Agent: 实现/修复该 slice
    Agent-->>Host: 代码、测试、reporter 已落盘
    Host->>Verify: 执行 checkpoint
    alt manifest 需恢复
        Verify-->>Host: plan-slices recovery（不计次）
    else checkpoint PASS
        Verify->>Ledger: 追加 PASS checkpoint（不追加失败迭代）
        Verify-->>Host: 推进下一 slice
    else eligible 真实失败
        Verify->>Ledger: LOOP_ITERS + attempted_slice_id
        Verify-->>Host: repair 同一 slice
    end
    loop 直到所有切片 checkpoint PASS
        Host->>Next: 重算当前 slice
    end
    Host->>Verify: final 全量 verify
    Verify-->>Host: PASS 后 loop converged
```

### 步骤

1. `next` 从 manifest/checkpoint 派生 attempted slice 并交给 Agent。
2. Agent 只交付该 slice 的业务代码、测试代码与 reporter。
3. checkpoint PASS 记录切片完成，正常前移，不作为 repair 失败计次。
4. checkpoint FAIL 才追加失败迭代，后续 `next_node` 继续指向同一 slice。
5. 全部 checkpoint 通过且任务完成后执行 final；final PASS 使 `code_slices_green=true`。

### 异常与边界

- pending 数量大于零不是失败，不得增加 iteration。
- 缺 manifest、stale fingerprint 的自动恢复使用独立有界重试，不写 `LOOP_ITERS`。
- checkbox 先勾选但 checkpoint 未过时，attempted slice 不前移。
- 同一 slice 连续失败逐次计数，达到 `max_iters` 后仍触发不可自动放行的人类门。
- final 失败属于真实回归失败，可计入 loop，但 `attempted_slice_id=null`、`verify_mode=final`。

### 追溯

- 需求：S27、S31。
- 规格：功能规格 §2.37.3～§2.37.5；`spec/flow-spec.md`。
- 测试：UT-S27-33～UT-S27-40、ST-S27-11～ST-S27-13。

## S27 环境与分层问题不计入修复迭代（verify-precheck-not-loop-iter）

> 来源变更：verify-precheck-not-loop-iter（Team #11）。规则权威见功能规格 §2.117。本节补充 S27 的计次与收敛：S13 verify 收尾的账本追加条件、S31 切片 checkpoint / final 的计次在此一并说明，不另立场景。

### 场景目标

环境预检拒绝与用例分层错误不消耗活跃提案的修复预算；本次失败不被旧的 PASS 判为已收敛，也不因被删除的标记把已收敛的循环判为耗尽；补好环境后可以直接再验，真实失败照常计次。

### 参与者

- 用户 / RunLogos 编排器
- OpenLogos `verify`（环境预检、用例分层判定、Gate、账本与标记写入）
- OpenLogos `status` / `next`（`loop_state` 派生）
- `LOOP_ITERS`、`SLICE_CHECKPOINTS.jsonl`、`VERIFY_PASS` / `VERIFY_FAIL`
- 验收历史（中央索引与提案运行目录）

### 前置条件

- launched 模块、有活跃提案，implement loop 已激活。
- 提案声明了 `verify.requirements` 或存在分层要求不满足的用例。

### 后置条件

- 免计次 FAIL 后：`LOOP_ITERS` 字节不变；`VERIFY_FAIL` 存在；验收历史记录带 `formal_final_before`；`loop_state.iteration` 不变，`converged=false`，`escalated` 只由正式结果决定。
- 补齐环境重新验收后按真实结果计次与出环。

```mermaid
sequenceDiagram
    participant Host as 用户/RunLogos
    participant Verify as openlogos verify
    participant Hist as 验收历史（中央索引 + 提案运行目录）
    participant Ledger as LOOP_ITERS + checkpoint
    participant Marker as VERIFY_PASS / VERIFY_FAIL
    participant Next as openlogos status/next

    Host->>Verify: verify（提案级）
    Verify->>Verify: 环境预检 / 用例分层判定 → Gate
    alt Gate FAIL 且 gate.reason ∈ 免计次原因
        opt 切片 checkpoint
            Verify->>Ledger: 追加 A 的 FAIL 尝试记录（确认集合不变）
        end
        Verify->>Marker: 读 VERIFY_PASS / VERIFY_FAIL
        Verify->>Hist: 按 VERIFY_FAIL 指认的 run_id 读记录，算出撤销前的正式 final 结果
        Verify->>Hist: ① 写本次记录（带 formal_final_before）
        Verify->>Marker: ② 写 VERIFY_FAIL（内容为本次 run_id）
        Verify->>Marker: ③ 清除 VERIFY_PASS 及下游标记
        Note over Ledger: LOOP_ITERS 不追加
    else 其余 FAIL 或 PASS
        Verify->>Ledger: 按引入前规则追加（切片 PASS 不追加）
        Verify->>Marker: 按既有规则写标记
        Verify->>Hist: 写本次记录
    end
    Host->>Next: 查询前沿
    Next->>Ledger: iteration = 账本行数
    Next->>Hist: 切片 final 路径无 VERIFY_PASS 时按 VERIFY_FAIL 指认的 run_id 读记录
    Next->>Marker: 出环资格（末行判绿：无 VERIFY_FAIL；切片：有 VERIFY_PASS 且无 VERIFY_FAIL）
    Next-->>Host: converged = 正式收敛 ∧ 出环资格；escalated = 达上限 ∧ ¬正式收敛
```

### 步骤

1. verify 完成环境预检与用例分层判定，得出 Gate 与 `gate.reason`。
2. 切片 checkpoint 模式照常追加本片的 checkpoint 记录（PASS 或 FAIL 尝试）。
3. Gate FAIL 且 `gate.reason` 属于免计次原因（`verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid`、`case_tier_mismatch`）时：
   - 先按功能规格 §2.117.7 算出撤销前的正式 final 结果；
   - 先写本次历史记录（中央索引与提案运行目录，带 `formal_final_before`）；
   - 再写 `VERIFY_FAIL`，内容为本次 `run_id`；
   - 最后清除 `VERIFY_PASS` 等下游标记；
   - 不调用账本追加。
4. 其余情况按引入前规则追加 `LOOP_ITERS` 与写标记。
5. `status` / `next` 派生 `loop_state`：
   - `iteration` 仍为账本行数；
   - 正式收敛只读正式结果，即末行判绿路径的账本末行，或切片 final 路径从验收历史取得的结果；
   - `converged` 另须本次结果未撤销出环资格；
   - `escalated = iteration ≥ max_iters ∧ ¬正式收敛`。

### 异常与边界

- **EX-S27-PRECHECK-01 环境未就绪**（`verify_env_not_ready`）：不计次；补齐环境后再验。
- **EX-S27-PRECHECK-02 验收标准未声明**（`acceptance_requirement_undeclared`）：不计次；在 `verify.requirements` 声明后再验。
- **EX-S27-PRECHECK-03 要求配置非法**（`verify_requirements_invalid`）：不计次；修正配置后再验。
- **EX-S27-PRECHECK-04 用例分层错误**（`case_tier_mismatch`）：不计次；与用例失败同时存在时 `gate.reason` 为 `failed_cases`，照常计次。
- **EX-S27-PRECHECK-05 仅剩一次预算**：免计次 FAIL 前后 `iteration` 相同、`escalated=false`，`next` 不给出 `gate:implement:loop-exhausted`。
- **EX-S27-PRECHECK-06 旧 PASS 之后的免计次 FAIL**：
  - 末行判绿路径：账本末行仍为 pass，但有 `VERIFY_FAIL`，不出环。
  - 切片 final 路径：`VERIFY_PASS` 已被删除，不出环。
  - 已达上限时两条路径都停在可重验状态（`escalated=false`）；最近一次正式结果为 FAIL 时保持耗尽。
- **EX-S27-PRECHECK-07 切片 checkpoint**：保留 A 的 FAIL 尝试记录，确认集合与下一次 `attempted_slice_id` 不变。
- **EX-S27-PRECHECK-08 历史写入失败**：
  - 中央索引漏写时，由提案运行目录的同一份记录识别更新的运行。
  - 免计次运行在写完历史、改标记之前中断：`VERIFY_PASS` 仍在，重试结果相同。
  - 写完 `VERIFY_FAIL`、撤销 `VERIFY_PASS` 之前中断：两个标记同时存在，预算保留中断前的正式结果，切片出环资格不成立（`converged=false`、`escalated=false`），重试后恢复一致。
  - 免计次运行两处同时写入失败属于已知边界，verify 报告 `verification_history_write_failed`。
- **EX-S27-PRECHECK-10 分支同步与增量修正**：清除 `VERIFY_PASS` 与 `VERIFY_FAIL` 后历史证据失效，判定与引入前一致，须重新验收；之后的免计次 FAIL 即使两处历史写入失败，也因 `VERIFY_FAIL` 指认本次运行而不会让旧记录重新生效。
- **EX-S27-PRECHECK-09 initial 项目与发布级运行**：行为不变。

### 追溯

- 需求：AC-LOOP-PRECHECK-01～10。
- 规格：功能规格 §2.117；`spec/flow-spec.md`「loop 计数」「收敛公式」；`spec/test-slice-manifest.md` §7；`spec/cli-json-output.md`「`LOOP_ITERS` 免计次原因与验收历史字段 `formal_final_before`」。
- 测试：`core-S27-test-cases.md`「八、环境与分层问题不计入修复迭代」UT-S27-41～UT-S27-61、ST-S27-14～ST-S27-16。
