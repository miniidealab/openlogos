## MODIFIED — S32 分层开启时切片 checkpoint 基线部分测试（layered-verification） > 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S32-118 | baseline 范围的基线部分为有 delta 的受影响场景 ∪ 主链路（layered-two-tier-scope 修改） | §2.109.9、Step 1～5、§2.121.4 | 夹具 LS；切片清单 `verify_scope: baseline`；`verify.layered.enabled: true` | `verify --format json` | `eligible_test_ids` = {UT-S03-01} ∪ {UT-S90-01、02}；不含只来自声明的 S02 的用例、S01 的用例与 UT-S03-02；`pending_test_ids=["UT-S90-03"]`；入口收到的清单等于 eligible（不是提案集合），`SLICE_SCOPE="baseline"`；`layers.execution.ids` 等于 eligible，`layers.total.ids` 为提案集合（含 UT-S90-03，不含 S02 的用例）；`layers.affected.scenarios` 中 S02 的来源恰为 `["declared"]`；`summary.defined_count` 等于 eligible 的条数；入口没有上报 UT-S90-03，`uncovered_cases` 为空，checkpoint PASS |
| UT-S32-119 | owned 范围与分层无关，越界规则不变 | §2.109.8、EX-32.33 | 夹具 LS；`verify_scope: owned`；分层开启。① 入口按清单执行；② 入口零退出、UT-S90-01、02 都 pass，另外上报一条提案集合之外的基线用例 UT-S01-01（pass） | `verify --format json`，读取 `SLICE_CHECKPOINTS.jsonl` | ① `eligible_test_ids=["UT-S90-01","UT-S90-02"]`，入口收到的清单与之相同，与分层未开启时一致，checkpoint PASS；② `consistency.outside_eligible_result_ids` 含 UT-S01-01，原因含 `result_outside_eligible_scope`，`gate.result="FAIL"`，checkpoint 记为 FAIL；`layers.outside_result_count=0`，没有 `layered_runner_not_narrowed` |
| UT-S32-120 | 分层未开启时与引入前一致 | EX-32.34 | 夹具 LS；`verify_scope: baseline`；`enabled: false` | `verify --format json` | 基线部分为全部非本提案用例；输出与引入前 golden 一致（`level` 除外） |
| UT-S32-121 | 扩大时 checkpoint 随之扩大 | EX-32.35 | 夹具 LS；`verify_scope: baseline`；分层开启；声明改为 `shared_change: true` | `verify --format json` | 基线部分为全部非本提案用例；`layers.expansion.level="full"`，原因 `shared_change_declared` |
| UT-S32-122 | 受影响场景中的 pending 用例不提前进入 | EX-32.36 | 夹具 LS；`verify_scope: baseline`；分层开启；声明追加 S90 | `verify --format json` | UT-S90-03 仍在 `pending_test_ids`，不在 eligible 中 |
| UT-S32-124 | pending 被提前上报仍按 checkpoint 规则判越界 | §2.109.8、EX-32.36、EX-13.54 | 夹具 LS；`verify_scope: baseline`；分层开启；入口改为忽略清单。① 只额外上报 pending 的 UT-S90-03；② 只额外上报提案集合之外的 UT-S01-01 | `verify --format json` | ① `consistency.outside_eligible_result_ids` 含 UT-S90-03，原因含 `result_outside_eligible_scope`，checkpoint FAIL；`layers.outside_result_count=0`；② 不判越界，`outside_result_count=1`，警告 `layered_runner_not_narrowed`，checkpoint 按 eligible 判定为 PASS |
| UT-S32-125 | 多模块 baseline checkpoint：声明不可用判失败，只来自声明的模块外场景不纳入（layered-two-tier-scope 修改） | §2.109.9、§2.120.1、EX-32.35、AC-LAYERED-STRICT-06、07、§2.121.4 | 多模块夹具（同 S13 的 LV-mod：`core`、`backend`、`web` 各有命令组，主链路在 `core-S03`），活跃提案有切片清单、`verify_scope: baseline`、当前切片拥有 `backend-S05` 的一条本提案用例、`backend-S05` 另有一条 pending 的本提案用例；代码只改动 `backend/**`；分层开启。分三臂：① 声明 `scenarios: [S07, S99]`（S07 属 `web`，S99 不存在）；② 声明 `scenarios: [S07]`；③ 声明 `shared_change: true`、`scenarios: []` | 每臂 `verify --format json`；读取各入口的调用记录与 `SLICE_CHECKPOINTS.jsonl` | ① `gate.reason="layered_declaration_unusable"`、`layers.declaration.status="scenario_unknown"`，任何入口都没有被调用；② `layers.expansion.level="none"`、`reasons=[]`；S07 的来源恰为 `["declared"]`，`web-S07` 的用例不在 `layers.execution.ids` 中、没有被执行；delta 触及的 `backend-S05` 的基线用例、主链路用例与本片 owned 在其中，`backend` 其他场景（`backend-S06`）的用例不在；pending 的本提案用例不在；`core`、`backend` 两个命令组被执行，`web` 没有被执行；`gate.result="PASS"`；③ `level="full"`，`web` 的基线用例进入清单并被执行，pending 仍不进入，`gate.result="PASS"`、检查点记 PASS；③ 的夹具中 `UT-S07-01` 失败时 `gate.reason="failed_cases"`、检查点记 FAIL |
| UT-S32-123 | checkpoint 同样受主链路约束 | EX-32.37 | 夹具 LS；分层开启；① `main_path_max: 1`、主链路共 2 条；② UT-S03-01 首跑 fail、复跑 pass | `verify --format json`，读取 `SLICE_CHECKPOINTS.jsonl` | ① 入口未被调用，`gate.reason="main_path_over_limit"`；② `gate.reason="main_path_flaky"`；两种情形 checkpoint 记为 FAIL，切片不计入已确认 |

## ADDED — S32 两档下切片 checkpoint 的基线部分测试（layered-two-tier-scope）

> 覆盖场景 `core-S32-slice-planning.md`「S32 两档下切片 checkpoint 的基线部分（layered-two-tier-scope）」（Step 1～5、EX-32.43、EX-32.44），功能规格 §2.121.4；需求 AC-LAYERED-TWO-TIER-07。完整档的基线部分与只来自声明的场景由本变更修改的 UT-S32-118、UT-S32-125 覆盖。
>
> **夹具 LS**：同「S32 分层开启时切片 checkpoint 基线部分测试（layered-verification）」，另在初始提交时为 `core-S90-test-cases.md` 之外的 `core-S01-test-cases.md` 准备一份本提案 delta：修改 UT-S01-02 的预期输出文字（S01 为 delta 触及场景，UT-S01-02 为本提案用例）。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S32-135 | 简易档的基线部分只有主链路用例 | §2.121.4、EX-32.43、AC-LAYERED-TWO-TIER-07 | 夹具 LS；切片清单 `verify_scope: baseline`；`verify.layered` 为 `{"enabled":true,"tier":"lite"}`；slice-a 另拥有 UT-S01-02 | 第一片的 checkpoint：`verify --format json`，读调用记录 | `eligible_test_ids` 恰为 {UT-S01-02、UT-S03-01、UT-S90-01、UT-S90-02}；S01 的其余既有用例（UT-S01-01、03）与 S02 的用例都不在其中、没有被执行；`pending_test_ids=["UT-S90-03"]`；`layers.affected.scenarios=[]`；同一夹具改用完整档时 eligible 另含 UT-S01-01、UT-S01-03 |
