## ADDED — S27 环境与分层问题不计入修复迭代（verify-precheck-not-loop-iter）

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
