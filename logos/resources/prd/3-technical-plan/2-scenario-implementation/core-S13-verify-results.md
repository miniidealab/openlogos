# S13: 运行测试验收并生成报告 — 时序图

```mermaid
sequenceDiagram
    participant U as User
    participant C as OpenLogos CLI
    participant X as Sandbox Executor
    participant T as Test Runner
    participant R as Result Merger

    U->>C: Step 1: openlogos verify
    C->>C: Step 2: 读取 verify 配置与 sandbox 配置
    alt regression/incremental configured
        C->>X: Step 3a: 通过沙箱执行 regression_command
        X->>T: Step 3b: 运行回归测试
        T-->>X: Step 3c: 写入回归结果
        X-->>C: Step 3d: 回收回归结果与沙箱诊断
        C->>X: Step 4a: 通过沙箱执行 incremental_command
        X->>T: Step 4b: 运行增量测试
        T-->>X: Step 4c: 写入增量结果
        X-->>C: Step 4d: 回收增量结果与沙箱诊断
        C->>R: Step 5: 合并两阶段 JSONL
        R-->>C: Step 6: 写入 result_path
    else pre_run_command configured
        C->>X: Step 3: 通过沙箱执行 pre_run_command
        X->>T: Step 4: 运行测试
        T-->>X: Step 5: 写入 test-results.jsonl
        X-->>C: Step 6: 回收结果与沙箱诊断
    else no pre-run configured
        C->>C: Step 3: 跳过预跑，保留兼容
    end
    C->>C: Step 7: 读取测试用例与结果
    C->>C: Step 8: 计算覆盖度、通过率、AC 追溯与沙箱状态
    C-->>U: Step 9: 写入 acceptance-report.md 并输出 Gate / 诊断
```

## 步骤说明

1. **用户**执行 `openlogos verify`。
2. **CLI** 读取 `logos.config.json` 的 `verify` 配置，包括预跑命令、结果路径与 `sandbox_mode`。
3. **CLI** 若检测到 `regression_command` 或 `incremental_command`，进入两阶段模型；若仅检测到 `pre_run_command`，走旧兼容路径；若都不存在，直接读取现有结果。
4. **Sandbox Executor** 根据 `sandbox_mode` 决定是否隔离执行：
   - `off`：保持历史行为。
   - `auto`：优先沙箱执行，无法隔离时降级并告警。
   - `always`：无法隔离或检测到非白名单写入时失败。
   - 复制 workspace 时保持 symlink 原始目标字面量，复制后执行 realpath containment 校验，存在逃逸链接按「无法隔离」处理；命令执行期间以 OS 级写保护（如 macOS `sandbox-exec` 拒写原 workspace 子树 / Linux mount namespace 只读绑定）保证运行期新建或改写的 symlink 也无法写入原 workspace，写保护不可用时按能力分层处理（见 EX-3.4 与功能规格 §2.9 symlink 隔离与运行期写保护不变量）。
   - 写入审计豁免沙箱内一次性依赖目录：规范化并统一分隔符后，存在**完整路径段严格等于** `node_modules` 的写入不参与非白名单判定，快照遍历直接跳过该目录（见 EX-3.3 与功能规格 §2.9）；近似名称（如 `node_modules-cache`）不豁免。
5. **测试运行器**写入阶段结果。阶段结果路径可由 `regression_result_path` / `incremental_result_path` 指定。
6. **Sandbox Executor** 只回收配置声明的结果文件，回收采用**定点采集**（对每个白名单路径在沙箱副本内存在即拷回，不依赖快照 diff），白名单路径位于豁免目录下亦照常回收；并返回沙箱诊断，依赖目录豁免生效时向 `sandbox.infos` 附一条信息级说明，不改变 `sandbox.status`、不进入 `pre_run.diagnostics`。
7. **结果合并器**将回归与增量结果合并到 `result_path`。同一用例 ID 多次出现时，按最新 `timestamp` 去重后生效（完整全序规则见「verify 结果账本一致性预检 → 规则」第 3 条；该 ID 存在任一缺失/非法时间戳时，整组退回文件行序 last-wins，等价旧行为）。
8. **CLI** 读取测试规格和合并后的结果。
9. **CLI** 计算验收指标，输出 PASS/FAIL，并在覆盖不足、预跑失败或沙箱失败时输出诊断。Gate 判据为四项（功能规格 §2.75.1）：**预跑命令全部成功**、账本一致、零失败、零未覆盖。单阶段 `pre_run_command` 或两阶段任一段非零退出时一律 FAIL，`gate.reason` 在账本含失败用例时取 `failed_cases`、否则取 `pre_run_failed`；预跑命令全部成功或未配置时保持既有顺序「`result_ledger_inconsistent` → `failed_cases` → `incomplete_coverage`」逐字不变。主原因之外的诊断照常输出（EX-9.1～EX-9.3、EX-9.6）。不再提示「Continuing verify with existing results.」。`--format json` 时 `pre_run.commands[]` 各条目附有界输出尾部 `stdout_tail` / `stderr_tail`（末尾最多 80 行、不超过 8 KiB、去除 ANSI 控制序列；截获不中断子进程、不改退出码，EX-9.4）；文本模式保持实时输出、不截获；`acceptance-report.md` 只记失败阶段与退出码，不写命令输出（EX-9.5）。

## 异常用例
### EX-4.1: 缺少测试结果
- **触发条件**：结果文件不存在。
- **期望响应**：输出错误并退出。

### EX-2.1: 两阶段与 pre_run_command 同时配置
- **触发条件**：`verify.pre_run_command` 与 `verify.regression_command` / `verify.incremental_command` 同时存在。
- **期望响应**：优先执行两阶段模型；在文本和 JSON 输出中标记 `pre_run_command` 被兼容保留但未执行。

### EX-5.1: 第二阶段清空第一阶段结果
- **触发条件**：增量测试 reporter 清空默认 `result_path`。
- **期望响应**：CLI 通过阶段化结果路径、临时快照或等价机制保留回归阶段结果，并在合并后写入最终 `result_path`。

### EX-3.1: sandbox always 无法隔离
- **触发条件**：`verify.sandbox_mode=always`，但当前环境无法创建沙箱。
- **期望响应**：verify FAIL，输出沙箱根目录、失败原因和修复建议；不得继续读取旧结果伪装通过。

### EX-3.2: 预跑命令写入仓库非白名单路径
- **触发条件**：`verify.sandbox_deny_workspace_write=true`，预跑命令写入仓库根目录中的非白名单路径（规范化后存在完整路径段严格等于 `node_modules` 的写入不参与本判定，见 EX-3.3；近似名称目录如 `src/node_modules-cache/**` 仍参与本判定）。
- **期望响应**：`always` 模式下 verify FAIL；`auto` 模式下若无法阻断写入必须输出 `sandbox.status=warn`，并给出改用 `always` 的建议。

### EX-3.3: 沙箱内依赖准备写入（依赖目录豁免）
- **触发条件**：`verify.sandbox_deny_workspace_write=true`，预跑命令仅写入沙箱副本内命中豁免规则的路径——规范化并统一分隔符后存在完整路径段严格等于 `node_modules`（含 monorepo 嵌套形态如 `packages/a/node_modules/**`）。典型来源：pnpm 11 `verifyDepsBeforeRun=install` 在沙箱副本内自动 install/repair，重写 `node_modules/.bin/*`。
- **期望响应**：任一沙箱模式下均不判为非白名单写入——`always` 不因此 FAIL，`auto` 不因此 warn；`sandbox.infos` 输出一条固定信息级豁免说明（依赖目录为沙箱内一次性目录，不参与写入审计，不会回收到工作区），`sandbox.diagnostics` 与 `pre_run.diagnostics` 不含该说明，文本输出以 `ℹ️` 渲染一次；`sandbox.status` 不因此改变；白名单之外的豁免路径不回收到原 workspace，快照遍历直接跳过；白名单结果文件即使位于 `node_modules` 下仍被定点采集回收。豁免规则之外的非白名单写入判定不变（仍按 EX-3.2 处理）。

### EX-3.4: 沙箱副本内 symlink 逃逸（启动前拓扑 + 运行期动态逃逸）
- **触发条件（启动前）**：workspace 复制进沙箱后，沙箱 workspace 内存在解析目标位于沙箱之外（含原 workspace）的 symlink——例如 monorepo 的 `node_modules/pkg -> ../packages/pkg` 被复制语义改写为指向原 workspace 的绝对路径，或项目本身含绝对目标外链。
- **期望响应（启动前）**：逃逸链接按「无法隔离」处理：`always` 模式下命令失败，输出逃逸链接路径与修复建议；`auto` 模式下降级为非隔离执行并告警（`sandbox.status=warn`）。逃逸链接不进入依赖目录豁免；复制必须保持内部相对链接的相对语义，保证内部链接不构成逃逸。
- **触发条件（运行期）**：预跑命令在通过启动前校验之后，于沙箱内（含 `node_modules` 下）**新建**指向沙箱外的 symlink，或把已通过校验的内部链接 **retarget** 到原 workspace，再经该链接写入。install/repair 类命令重建依赖 symlink 属正常行为，本情形不限于恶意构造。
- **期望响应（运行期）**：由 OS 级运行期写保护在**写入发生前**阻断（文件系统层拒绝对原 workspace 子树的写入）——任一模式下原 workspace 必须保持字节不变，写入尝试失败由命令自身报错体现；不得以依赖目录豁免静默通过。运行期写保护机制不可用时按能力分层处理：`always` 模式命令失败并说明「无法启用运行期写保护」；`auto` 模式继续沙箱执行但 `sandbox.status=warn` 并披露残留风险。仅命令后复查不满足本用例——写入已发生则无法挽回。

### EX-8.1: 覆盖不足且无预跑配置
- **触发条件**：未配置任何预跑命令，且存在未覆盖用例。
- **期望响应**：verify FAIL，输出覆盖不足列表，同时提示可能只运行了局部测试，并建议配置 `verify.pre_run_command`、`verify.regression_command` 或启用 verify 沙箱以隔离完整测试执行。

### EX-9.1: 单阶段预跑命令失败且账本被回滚为旧的完整结果

- **触发条件**：`verify.pre_run_command` 以非零状态退出；测试运行器在失败后把 `result_path` 回滚为上一份完好账本（RunLogos `scripts/run-vitest.js` 的既有行为，2026-10-06、2026-10-09 两次事故形态），或账本恰好完整、全部通过。
- **期望响应**：Gate FAIL，`gate.reason` 为 `pre_run_failed`（修改前分别误报为 `result_ledger_inconsistent` 或直接 PASS）；`pre_run.commands[0]` 如实记录 `status:"fail"` 与 `exit_code`；账本一致性与未覆盖诊断照常输出，不作为主原因。
- **副作用**：`acceptance-report.md` 记录失败阶段 `pre_run` 与退出码，不写命令输出；不写 `VERIFY_PASS`。

### EX-9.2: 预跑命令失败且账本含失败用例

- **触发条件**：预跑命令非零退出，结果账本中存在 `status:"fail"` 的用例。
- **期望响应**：Gate FAIL，`gate.reason` 仍为 `failed_cases`（更具体、可直接定位），`failed_cases` 照常列出；`pre_run.commands[]` 如实记录该段失败。账本同时不自洽时仍取 `failed_cases`（预跑失败分支），`consistency` 照常输出。
- **副作用**：同 EX-9.1。

### EX-9.3: 两阶段中任一段失败

- **触发条件**：`regression_command` 或 `incremental_command` 任一段以非零状态退出（另一段成功或未配置）。
- **期望响应**：与单阶段同一判据——Gate FAIL，原因按 §2.75.1 优先级取值；`pre_run.commands[]` 中失败段 `status:"fail"`、成功段 `status:"pass"`，两段结果照常合并到 `result_path`。
- **副作用**：报告记录失败的阶段名（`regression` / `incremental`）与退出码。

### EX-9.4: 预跑命令输出超过截获上限

- **触发条件**：`--format json` 下预跑命令输出远超 80 行或 8 KiB（含 ANSI 控制序列），或在沙箱中执行。
- **期望响应**：子进程完整运行至自然结束，不因输出量被提前终止；退出码如实记录；`stdout_tail` / `stderr_tail` 只保留末尾最多 80 行且不超过 8 KiB，截断落在完整 UTF-8 字符边界，ANSI 控制序列被去除。沙箱与非沙箱执行同一口径。
- **副作用**：无；输出全文不落盘。

### EX-9.5: 命令输出不进入验收报告

- **触发条件**：任一预跑命令失败，或 `--format json` 截获了输出尾部。
- **期望响应**：`acceptance-report.md` 只含失败阶段与退出码，不含 `stdout_tail` / `stderr_tail` 或任何命令输出片段；文本模式下命令输出实时打到终端，不被截获。
- **副作用**：无。

### EX-9.6: 预跑成功时失败用例与账本不一致并存

- **触发条件**：预跑命令全部以零状态退出（或未配置任何预跑命令），结果账本既含 `status:"fail"` 的规格用例，又不自洽（如含未知 ID 或计数不符）。
- **期望响应**：保持既有优先级，`gate.reason` 为 `result_ledger_inconsistent`（与修改前逐字一致），`failed_cases` 与 `consistency` 照常输出；本提案的新优先级只在预跑命令失败时生效。
- **副作用**：无。

## verify 结果账本一致性预检

在 Step 7 读取测试用例与结果之后、Step 8 计算验收指标之前，`openlogos verify` 必须执行结果账本一致性预检：

```mermaid
sequenceDiagram
    participant C as OpenLogos CLI
    participant S as Test Specs
    participant R as test-results.jsonl
    participant G as Gate Calculator

    C->>S: Step 7a: 读取已定义自动化 UT/ST ID 与 manual ID
    C->>R: Step 7b: 逐行解析 JSONL
    C->>C: Step 7c: 按 id 依 timestamp 去重全序规则归一化合法候选结果
    C->>C: Step 7d: 校验 status、unknown ID、manual ID 与统计不变量
    alt 账本自洽
        C->>G: Step 8: 计算覆盖率、有效通过率、AC 追溯与 Gate
    else 账本不自洽
        C-->>G: Step 8: Gate FAIL，reason=result_ledger_inconsistent
    end
```

### 规则

1. `status` 只能为 `pass`、`fail`、`skip`；其它值必须进入一致性错误，不得计入 PASS。
2. 结果 ID 必须属于已定义自动化用例；未定义 ID 和 `[manual]` ID 都必须进入一致性错误。
3. 同一用例 ID 多条记录按最新 `timestamp` 去重（取代旧「文件行序 last-wins」，属 contract-self-description 主动语义变更），全序规则（`timestamp` 是可选字段，必须消除歧义）：
   1. 逐条严格解析 `timestamp`（ISO 8601，时区归一为绝对时刻）；非法格式按「缺失」处理；
   2. 该 ID 全部合法 → 绝对时刻最新优先；同刻（含异时区同刻）→ 文件行序后者优先；
   3. 该 ID 存在任一缺失/非法 → 整组退回文件行序 last-wins（等价旧行为，不做时间猜测——不对不完整证据做时间猜测，对齐宁慢勿错杀原则，也保证旧 reporter 产物零行为变化）。
4. 去重后的统计必须满足 `passed + failed + skipped == executed` 和 `executed <= defined`。守恒不变量（executed≤defined 等，既有 `consistency` 契约不变）在去重后计算。
5. `skip` 是合法的环境性跳过结果，计入 executed / covered / skipped，并在报告中展示，但不作为失败结果。
6. 通过率必须使用有效通过数计算：`pass_rate_pct = round((passed + skipped) / executed * 100)`。
7. 当 `failed == 0` 时，`passed + skipped` 必须等于 `executed`；否则说明存在幽灵结果，Gate 必须 FAIL。
8. Gate PASS 条件为：一致性通过、无 fail、无 uncovered、checklist 完成、AC 追溯完成。合法 skip 不得单独导致 `skipped_cases` 失败。
9. 一致性错误优先级高于覆盖率 / AC 追溯的普通失败诊断，因为结果账本不可信时覆盖率和通过率都不可作为放行依据。

### 诊断

- `invalid_test_result_json`：JSONL 行不可解析或不是对象。
- `invalid_test_result_schema`：缺少 `id` / `status`，或 `fail` 缺少 `error`。
- `invalid_test_result_status`：`status` 不属于 `pass` / `fail` / `skip`。
- `unknown_test_result_id`：结果 ID 不在自动化测试规格中。
- `manual_test_result_id`：结果 ID 对应 `[manual]` 用例。
- `result_count_mismatch`：统计守恒不成立。
- `executed_exceeds_defined`：执行数大于定义数。

## EX-7.1: 结果账本统计不自洽

- **触发条件**：去重后的结果集合出现 `passed + failed + skipped != executed`、`executed > defined`，或 `failed=0 && passed + skipped != executed`。
- **期望响应**：verify FAIL，`gate.reason` 为 `result_ledger_inconsistent` 或等价具体错误码；JSON 输出包含 `consistency.ok=false` 与具体不变量失败原因；不得写入 `VERIFY_PASS`。

## EX-7.2: JSONL 含非法结果状态

- **触发条件**：某条结果记录的 `status` 不是 `pass`、`fail` 或 `skip`。
- **期望响应**：verify FAIL，诊断 `invalid_test_result_status`；该记录不得被算作通过、失败或跳过，也不得让 Gate PASS。

## EX-7.3: JSONL 含未定义或 manual 用例 ID

- **触发条件**：结果记录 ID 不存在于自动化测试规格，或对应 `[manual]` 用例。
- **期望响应**：verify FAIL，诊断 `unknown_test_result_id` 或 `manual_test_result_id`，并列出相关 ID；不得因为 defined 用例均 pass 就忽略额外污染结果。

## EX-7.4: 合法 skip 不阻塞 verify Gate

- **触发条件**：已定义自动化用例全部被覆盖，其中部分结果为 `status:"skip"`，且无 `fail`、无 unknown ID、无 manual ID、无 schema 错误。
- **期望响应**：verify PASS；`skipped_count` 与 `skipped_cases` 正常展示；`pass_rate_pct` 为 100；不得返回 `gate.reason="skipped_cases"`。

## EX-7.5: 同一用例 ID 多条记录按 timestamp 去重

- **背景**：contract-self-description（C6）将同 ID 去重从「文件行序 last-wins」改为「按最新 `timestamp` 去重」。守恒不变量在去重后计算，既有 `consistency` 契约不变。
- **触发条件与期望响应**（测试必须覆盖混合情况）：
  1. **乱序追加**：该 ID 全部记录时间戳合法、但文件行序与时间顺序不一致 → 按绝对时刻比较取最新记录生效；
  2. **异时区同刻**：不同时区表示的同一绝对时刻（如 `2026-07-17T10:00:00+08:00` 与 `2026-07-17T02:00:00Z`）→ 视为同刻，文件行序后者优先；
  3. **缺失+合法混排**：该 ID 存在任一缺失 `timestamp` 的记录 → 该 ID 整组退回文件行序 last-wins（等价旧行为，旧 reporter 产物零行为变化）；
  4. **非法格式**：`timestamp` 存在但非合法 ISO 8601 → 按「缺失」处理，同上整组退回文件行序 last-wins。
- **副作用**：去重仅决定同 ID 的生效候选；一致性校验、守恒不变量与 Gate 规则在去重后照常计算，不因去重规则变化而放宽。

## smoke 覆盖预检步骤

在 Step 7 读取测试用例与结果之后、Step 8 计算验收指标之前，`openlogos verify` 或 code completion gate 应增加 smoke 覆盖预检：

```mermaid
sequenceDiagram
    participant C as OpenLogos CLI
    participant P as Proposal Workspace
    participant S as Smoke Specs
    participant R as Smoke Results

    C->>P: Step 7a: 读取活跃提案 delta / merged spec
    C->>S: Step 7b: 提取新增或修改的 SMOKE-* ID
    C->>R: Step 7c: 读取 smoke.result_path
    C->>C: Step 7d: 校验 runner / reporter / dispatcher 覆盖
    alt 新增 smoke ID 全部可执行
        C->>C: Step 8: 继续计算 verify Gate
    else runner 或 reporter 缺失
        C-->>P: Step 8: 输出 smoke 覆盖诊断并阻止 code 完成
    end
```

### 规则
1. 预检只针对当前提案新增或修改的 smoke 用例；历史未执行 smoke 用例仍由部署后 `openlogos smoke` 统一判定。
2. 新增 smoke 用例 ID 来自 `logos/changes/<slug>/deltas/test/smoke/*.md`，merge 后也可从 `logos/resources/test/smoke/*.md` 与变更范围推导。
3. 若新增 `SMOKE-*` ID 没有对应执行结果，且无法发现 runner/dispatcher 接入证据，预检必须返回失败诊断。
4. 预检不得伪造 `SMOKE_PASS` / `SMOKE_FAIL`，不得替代部署后 `openlogos smoke`。

### 诊断
- `smoke_runner_missing`：找不到当前提案新增 smoke 用例对应 runner 或 dispatcher 注册。
- `smoke_reporter_missing`：runner 存在但没有写入 `smoke.result_path`。
- `smoke_cases_uncovered`：结果文件存在但缺少新增 `SMOKE-*` ID。

## verify 结果与 reporter 证据分层

### 目标

`openlogos verify` 的结果必须支持自动 driver 区分局部切片证据与全量回归结论。focused tests / reporter pass 证明某个切片的指定测试已执行通过；acceptance report 的全量失败证明仍需要 repair。二者不是互斥关系。

### 时序补充

```mermaid
sequenceDiagram
    participant A as Agent
    participant R as Reporter
    participant V as openlogos verify
    participant D as Driver

    A->>R: 写入本片 UT/ST pass 记录
    D->>V: 运行全量 verify
    V-->>D: 输出 failed_tests 与 acceptance report
    alt 本片 reporter pass 且全量 verify failed
        D-->>D: 标记 slice_done_global_verify_failed
        D-->>A: 派发 repair / code，附 failed_tests
    else reporter / focused tests 缺失
        D-->>A: 重派当前切片或补 reporter
    else 全量 verify pass
        D-->>D: 进入后续流程
    end
```

### 规则

- `test-results.jsonl` 中存在本片要求的 test ID 且均 pass 时，可作为本片 focused tests 通过证据。
- acceptance report 中存在失败用例时，应输出 `global-verify-failed` 与失败用例列表。
- 本片 focused tests pass + global verify failed 时，不得输出 `claimed-done-but-unverified`。
- verify JSON / report 应为 driver 暴露足够字段，避免 driver 解析自然语言报告。

### 异常路径

- reporter 缺失对应 test ID：输出 `reporter-missing` 或 `focused-tests-missing`。
- acceptance report 失败但没有失败测试列表：输出 `global-verify-failed` 并附 `driver-cannot-validate-artifacts` 或等价诊断，提示补充结构化失败证据。

## verify 诊断与后续前沿传播边界

`openlogos verify --format json` 可以在本次验收失败时输出 `automation_diagnostic`，包括 `global-verify-failed`、失败测试列表、缺失 reporter、缺失 focused tests 等结构化原因。该诊断用于解释 verify 结果，并为实现/验证闭环中的 repair 提供输入。

verify 诊断不得无条件传播到后续 `status` / `next` 的所有前沿。传播规则如下：

1. 若当前活跃提案仍处于 plan/spec/merge/slice 未完成前沿，历史 verify 诊断只能作为只读背景信息或被省略，不得覆盖当前前沿。
2. 若当前活跃提案处于 `coding`、`ready-to-verify` 或 `verify-failed`，且存在本轮切片 artifacts、reporter 与 focused tests 证据，`global-verify-failed` 可以驱动 repair/code。
3. 若失败证据属于上一提案、上一轮已离开的 flow 阶段或过期 acceptance report，`status` / `next` 不得把它提升为当前提案的 `suggested_next_node:"code"`。

该边界不削弱 verify 本身的诊断能力；它只限制诊断在非当前前沿中的跨阶段抢占。

## 切片 checkpoint 与 final verify 时序

### 目标

在多切片实现期只验收当前可交付集合，并在全部切片通过后执行最终全量验收；任何模式都不得伪造未来测试结果。

### 参与者

- 用户或自动化宿主
- OpenLogos CLI
- SliceVerificationService
- 测试 runner / OpenLogos reporter
- manifest、checkpoint、marker 与 loop 账本

### 前置条件

- 活跃 launched 提案已完成 spec-complete 与切片规划。
- `TEST_SLICE_MANIFEST.json` 有效；若无效则转 S28/S32 恢复路径。
- 测试规格中的 UT/ST/SMOKE ID 已定稿。

```mermaid
sequenceDiagram
    actor Caller as 用户/宿主
    participant CLI as openlogos verify
    participant SV as SliceVerificationService
    participant Runner as 测试 runner
    participant State as manifest/checkpoint/marker/loop

    Caller->>CLI: verify [--format json]
    CLI->>SV: 加载并校验 manifest + checkpoint
    alt 仍有未确认切片
        SV-->>CLI: mode=slice-checkpoint, attempted, eligible, pending
        CLI->>Runner: 以 runner_selectors 执行 eligible 测试
        Runner-->>CLI: reporter JSONL
        alt eligible 全覆盖且通过
            CLI->>State: 追加 slice PASS checkpoint
            CLI->>State: 清除本 slice 的 VERIFY_FAIL
            CLI-->>Caller: checkpoint PASS，不写 VERIFY_PASS
        else eligible 真实失败
            CLI->>State: 写 VERIFY_FAIL + LOOP_ITERS(attempted_slice_id)
            CLI-->>Caller: checkpoint FAIL，repair 锁定同一 slice
        end
    else 所有切片已确认且任务完成
        SV-->>CLI: mode=final, eligible=全部定义, pending=[]
        CLI->>Runner: 执行全量测试
        Runner-->>CLI: reporter JSONL
        alt 全量通过
            CLI->>State: 写 VERIFY_PASS，清 VERIFY_FAIL
            CLI-->>Caller: final PASS
        else 全量失败
            CLI->>State: 写 VERIFY_FAIL + final LOOP_ITERS
            CLI-->>Caller: final FAIL
        end
    end
```

### 步骤说明

1. verify 在运行任何测试前校验 manifest 和 fingerprint。
2. 服务以有效 PASS checkpoint 恢复 attempted slice，不读取“下一未勾 checkbox”决定身份。
3. checkpoint 运行基线回归、已确认切片与 attempted slice；未来切片只进入 pending。
4. CLI 按 eligible 集合执行既有结果合法性、去重、覆盖和通过率硬门。
5. checkpoint PASS 仅追加检查点；final PASS 才写最终 marker。

### 异常与边界

- manifest 缺失/可恢复失效：测试不启动，转 `plan-slices`，不写失败事实。
- reporter 出现 pending ID：视为结果越界并失败，不把它吸收入 eligible。
- checkbox 已勾但 checkpoint 未通过：attempted identity 保持不变。
- checkpoint 重试得到相同 PASS：幂等，不追加重复有效事实。
- final 发现任何未覆盖 ID：全量失败，绝不改列 pending。

### 追溯

- 需求：S13/S16/S27/S31 多切片验收边界。
- 规格：功能规格 §2.37；`spec/test-slice-manifest.md`。
- 测试：UT-S13-56～UT-S13-64、ST-S13-15～ST-S13-17。

## S13 权威测试 ID 语法放宽后的 defined 集合与覆盖度口径

### 场景目标

明确测试 ID 语法放宽后，verify 的 `defined` / `eligible` / `pending` 集合如何变化，以及覆盖度判据为何不因分母变大而放宽。

### 参与者与前置条件

| 别名 | 组件 | 说明 |
|---|---|---|
| V | `openlogos verify` | 验收门 |
| E | `extractDefinedVerificationIds` | 从已合并测试规格提取可验收 ID |
| G | 测试 ID 语法权威 | 表格首列读法的唯一来源 |

前置：已合并测试规格中存在 11 个 `UT-JSON-*` / `ST-JSON-*` 表格首列 ID（全部在 `core-S16-test-cases.md`）。

### 集合变化时序

```mermaid
sequenceDiagram
    participant V as verify
    participant E as extractDefinedVerificationIds
    participant G as 测试 ID 语法权威

    V->>E: Step 1: 求 defined 集合
    E->>G: Step 2: 以表格首列读法逐文件提取（排除 smoke/ 目录）
    G-->>E: Step 3: 放宽后的语法接纳 JSON 系 ID
    E-->>V: Step 4: defined 集合较此前增加 11 项
    V->>V: Step 5: eligible = defined 减去未确认切片的 pending
    V->>V: Step 6: 覆盖度 = executed ∩ eligible / eligible
```

**Step 4 的变化方向只增不减**：不存在此前进入 defined、此后被排除的 ID。

**Step 6 的判据不变**：覆盖度与通过率的公式、100% 的门槛、`failed==0` 的要求全部保持。分母变大意味着**这 11 个用例此后必须真实执行并报告**——它们对应的测试代码本就存在（`cli/test/s16-json-output.test.ts` 引用 37 处），此前只是没被计入统计。

### 为何这是修复而非加严

这些用例一直在跑、也一直在通过，只是 verify 看不见它们：

| | 此前 | 此后 |
|---|---|---|
| 测试代码是否执行 | 是 | 是 |
| 是否计入 defined | **否** | 是 |
| 改动是否受切片归属约束 | **否** | 是 |
| 缺失时是否被 verify 发现 | **否** | 是 |

所以放宽语法不是把标准降低，而是**把一批一直在暗处的用例纳入统计口径**。若其中某条实际未被执行，verify 会立刻报为未覆盖——那是它本就该被发现的状态。

### 不变量

1. `defined` 集合的提取判据只有一处，即权威语法的表格首列读法。
2. 语法放宽只增不减；ID 一旦进入 defined 集合，不得因语法调整而静默移出。
3. 覆盖度与通过率的判据不因分母变化而放宽。
4. `smoke/` 目录仍被排除在 `defined` 之外——smoke 由独立的 Gate 3.8 统计。

### 异常与边界

- 放宽后某 JSON 系 ID 未被任何测试报告：verify 判其未覆盖并阻断，这是正确行为。
- 该批 ID 无场景号，不影响切片归属——归属以切片的 `owned_test_ids` 为准，不依赖 ID 中的场景编号。

### 追溯

- 需求：AC-MERGEGATE-08、AC-MERGEGATE-09。
- 功能规格：§2.51.7；架构：§四十一.6.1。
- 测试：UT-S13-65～UT-S13-66、ST-S13-18。

## S13 人工用例判据的声明位与一致性判据的输入

### 场景目标

本节把两件事各自钉到一个判据上：**「某 ID 是不是人工用例」只看标记的声明位**，
**「账本是否自洽」只看精确计数**。前者此前有两套读法，后者此前消费的是舍入后的展示值，
两者叠加使一个零失败、100% 覆盖的下游提案被 Gate 3.5 拒收。

### 参与者与前置条件

| 别名 | 组件 | 说明 |
|---|---|---|
| V | `openlogos verify` | 验收门与统计器 |
| M | manual 判定 | 判断某表格行是否声明为人工用例 |
| C | 计数一致性判据 | `buildVerifyCountMismatches` 一族 |
| R | 验收报告渲染 | `acceptance-report.md` 的 Summary |

前置：已合并测试规格中存在一条**首格干净、描述列含裸 `[manual]` 字面量**的自动化用例
（典型情形：「manual 标记排除」这条能力自己的元用例），且其结果已按正常路径写入账本。

### 判定时序

```mermaid
sequenceDiagram
    participant V as verify
    participant M as manual 判定
    participant C as 一致性判据
    participant R as 报告渲染

    V->>M: Step 1: 逐行求「是否人工用例」
    M->>M: Step 2: 只读首格中 ID 之后的标记（[manual] / [manual/<平台>]）
    Note over M: 描述列等叙述文本一律不参与判定
    M-->>V: Step 3: 同一集合供 defined / executed / passed / uncovered 共用
    V->>C: Step 4: 送入精确计数（covered、defined、passed、failed、skipped、executed）
    C->>C: Step 5: 以计数比较判自洽，不读 coverage_pct / pass_rate_pct
    C-->>V: Step 6: 矛盾时点名两个相互矛盾的计数器取值与来源
    V->>R: Step 7: coverage_pct / pass_rate_pct 仅用于展示
```

**Step 2 的方向只收不放**：收敛后被排除的集合是收敛前的**子集**——原先因整行匹配而被误排除的
用例回到统计口径内，真人工用例的判定逐字不变。

**Step 5 与 Step 7 的分工是本节的要点**：判定消费事实，展示消费格式化后的值；
一旦判定去读展示值，`Math.round` 就会把「差一条未覆盖」这种自洽状态塌缩成矛盾。

### 为何这是修复而非加严

被误排除的那条用例一直在跑、也一直在通过，只是统计口径把它当人工用例丢掉了：

| | 此前 | 此后 |
|---|---|---|
| 测试代码是否执行 | 是 | 是 |
| 是否计入 `defined` | 视判据而定（两套读法互相矛盾） | 是（单一判据） |
| 是否计入 `executed` | **否**（被整行匹配排除） | 是 |
| 是否计入 `passed` | 是（该计数器不过滤） | 是 |
| Gate 结论 | ❌ 账本自相矛盾 | 按真实通过率判定 |

所以收敛判据不是降低标准，而是**让四个计数器数同一件事**。

### 不变量

1. **声明位唯一**：人工用例的标记只在测试用例表**首格** ID 之后声明；其余列出现的标记字面量是
   叙述文本，不参与判定。
2. **判定单一事实源**：`defined` / `executed` / `passed` / `skipped` / `uncovered` 与报告渲染
   消费同一个判定函数；任一计数器自带一套读法即为回归。
3. **只收不放**：收敛后的人工集合必须是收敛前的子集；不得有任何原先计入统计的 ID 被新判据排除。
4. **一致性判据只消费精确计数**：覆盖与通过的自洽判定用计数比较；把展示精度改成任意位数
   都不得改变任何判定结论。
5. **判定强度零放宽**：结果含未定义 ID 或人工 ID、真实计数不等、存在未覆盖用例，
   这些情形仍按既有诊断码判 FAIL。
6. **矛盾必须可自证**：报告内部矛盾时，诊断点名两个相互矛盾的计数器**取值与来源**，
   不得只给一个笼统结论——否则 CLI 自身的算术分叉会被归咎于下游账本。

### 异常与边界

#### EX-7.6: 首格干净、描述列含裸标记字面量

- **触发条件**：某自动化用例首格为纯 ID，描述列出现裸 `[manual]` 字面量。
- **期望响应**：该 ID 正常计入 `defined` 与 `executed`，`passed + failed + skipped == executed`；
  Gate 按真实通过率判定，不产出任何计数矛盾诊断。
- **副作用**：无。

#### EX-7.7: 覆盖差一条而真实覆盖率四舍五入为 100%

- **触发条件**：`covered == defined - 1` 且 `defined` 足够大（真实覆盖率 ≥ 99.5%）。
- **期望响应**：判 `uncovered_count == 1` 并逐个点名，**不得**产出
  `coverage_full_with_uncovered`——那条判据的输入必须是计数而非舍入后的百分比。
- **副作用**：无；展示仍可显示 100%（展示与判定分离）。

#### EX-7.8: 真人工用例的判定不得被收敛波及

- **触发条件**：首格带 `[manual]` 或 `[manual/<平台>]`。
- **期望响应**：仍被排除在 `defined` 与 `executed` 之外；若其 ID 出现在结果中，
  仍按既有 `manual_test_result_id` 判 FAIL。
- **副作用**：无。

#### EX-7.9: 修复未进入安装态

- **触发条件**：仓内源码已修，但本机全局安装态仍是旧版本。
- **期望响应**：安装态 smoke 判 FAIL——下游消费的是安装态，源码修好不等于阻塞解除。
- **副作用**：无；回滚为重装上一版本。

### 追溯

- 需求：`AC-VERIFY-MANUAL-01～04`、`AC-VERIFY-COUNT-01～03`。
- 同源章节：本文档 >「verify 结果与 reporter 证据分层」、
  >「S13 权威测试 ID 语法放宽后的 defined 集合与覆盖度口径」。
- 测试：`core-S13-test-cases.md`（UT-S13-69 起、ST-S13-20 起）；
  部署后 smoke：`core-smoke-test-cases.md`（SMOKE-core-208 起）。

## S13 沙箱复用与增量同步时序

> 来源变更：verify-sandbox-reuse-0-16-1（决策 C01～C05）；功能规格 §2.91。本节细化 S13 主时序 Step 3～6 中「Sandbox Executor」在 `sandbox_reuse` 生效时的内部步骤；主时序其余步骤、门禁判据与 EX-3.1～EX-3.4、EX-9.x 不变。

### 场景目标

`verify.sandbox_mode` 为 `auto` / `always` 且 `verify.sandbox_reuse` 未设为 `false` 时，预跑命令在**每项目一份的持久沙箱**中执行：路径稳定、mtime 保真、构建产物留存，让项目构建工具的增量编译生效；隔离不变量与一次性沙箱逐条相同。

### 参与者

- **CLI**：`openlogos verify`。
- **Sandbox Executor**：`runSandboxedCommand`。
- **Lock**：持久沙箱项目目录下的 `lock/` 世代锁记录。
- **Workspace Generation**：当前工作区世代 `ws-<世代号>/`（`workspace/` + `sync-manifest.json`）。
- **Test Runner**：项目的预跑命令及其构建工具。

### 时序

```mermaid
sequenceDiagram
    participant C as OpenLogos CLI
    participant X as Sandbox Executor
    participant L as Lock (lock/gen-*)
    participant W as Workspace Generation
    participant T as Test Runner

    C->>X: Step R1: 执行预跑命令（sandbox_reuse 生效，可带 --fresh-sandbox）
    X->>X: Step R2: 定位项目目录 <sandbox_root>/openlogos-cli-sandbox-reuse-<hash16>/，校验其不在项目根内
    X->>L: Step R3: 读最大世代 N 并判定分支，在发布前确定本轮目标世代 ws
    alt N 已 released 且旧写入者存活检查复查通过，且未带 --fresh-sandbox
        X->>L: Step R4a: 记录 {token,pid,ws=gen-N.ws} 经 link() 排他创建 gen-<N+1>（reused）
    else 无记录 / N 未释放且 pid 确认不存在 / N 已 tainted / 复查不通过 / 带 --fresh-sandbox
        X->>L: Step R4b: 记录 {token,pid,ws=ws-<N+1>} 经 link() 排他创建 gen-<N+1>（created / recovered / fresh）
    else N 未释放且 pid 存活 / 无法确认，或 link() 失败
        X-->>C: Step R4c: 退回一次性临时沙箱（busy-fallback），按既有一次性流程执行
    else 文件系统不支持 link() / 平台无进程组探测或运行标记扫描
        X-->>C: Step R4d: 退回一次性临时沙箱（unsupported）
    end
    X->>W: Step R5: 发布成功后建立目标世代：新名则新建空目录；fresh 且旧世代 released 并复查通过才删除旧世代，否则列入 abandoned
    X->>W: Step R6: 镜像同步（ctime 指纹 + racy 判定，否则逐字节比较；跳过缓存路径；删除多余）
    X->>W: Step R7: 原子写入 sync-manifest.json
    X->>W: Step R8: 逃逸 symlink 扫描（含缓存路径）、建立运行期写保护、拍基线快照
    X->>T: Step R9: 在 workspace/ 中以独立进程组（pgid）并注入运行标记 OPENLOGOS_SANDBOX_RUN 执行命令，转发中断信号
    T-->>X: Step R10: 写入结果文件与构建产物；主进程退出
    X->>X: Step R10a: 旧写入者存活检查——kill(-pgid, 0) 探测进程组 + 扫描带本世代运行标记的存活进程
    X->>W: Step R11: 写入审计、白名单定点回收到原工作区
    X->>L: Step R12: 检查通过 → 排他创建 gen-<本号>.released；不通过 / 无法完成 → 排他创建 gen-<本号>.tainted
    X-->>C: Step R13: 返回命令结果与 sandbox（含 reuse）
```

### 步骤说明

1. **R1**：两阶段模型下回归、增量两段各走一次本时序；第二段命中第一段刚释放的世代（`reused`）。
2. **R2**：项目目录名取项目根 realpath 的 SHA-256 前 16 位十六进制；位于项目根内时按「无法创建沙箱」处理（EX-3.10）。
3. **R3～R4**：世代锁规则见功能规格 §2.91.6。目标世代在发布前确定并随锁记录一起原子发布，`gen-<N+1>.ws` 即本轮实际使用的世代；发布后不再改写锁记录。已用世代号永久占位，锁记录在 CLI 中从不删除、不复用、不压缩；获取以 `link()` 排他创建成功为准。
4. **R5**：目录操作只在发布成功后进行。`--fresh-sandbox` 删除旧世代的条件与 `reused` 判定同一（`released` 且旧写入者存活检查复查通过），否则保留并列入 `abandoned`（EX-3.9）。发布后、同步完成前中断时，下次按「未释放且 pid 确认不存在」新建世代（EX-3.7）。
5. **R6～R7**：同步规则见功能规格 §2.91.4，内容同步后对 `mode`、`mtime` 不一致的副本原位整定（不重写字节、不换 inode），整定后才记录指纹。verify 已在 R1 之前清空结果文件，清空状态经同步进入沙箱；只复用旧写入者存活检查通过（进程组已空且无带该世代运行标记的存活进程）的世代，上次运行及其后代写出的结果不会被回收为本次结果（EX-3.7、EX-3.8）。
6. **R8～R11**：与一次性沙箱完全相同——逃逸 symlink 按「无法隔离」处理（EX-3.4，持久世代内残留的同样适用），运行期写保护按能力分层，非白名单写入（含缓存路径内的写入）`auto` 告警、`always` 失败，依赖目录豁免不变，白名单定点回收不变。
7. **R9～R12**：命令置于独立进程组并注入运行标记，CLI 收到的 SIGINT / SIGTERM / SIGHUP 转发给该组。主进程退出后做旧写入者存活检查：通过写 `released`；进程组仍有成员（如关闭继承 stdio 的后台进程）、扫描到带运行标记的存活进程（如 `setsid` / `detached` 脱组的后台进程）或无法完成检查写 `tainted`，不杀进程、不删目录，下一轮新建世代（EX-3.7）。命令失败、审计失败也照此释放；CLI 被强杀则不释放，下次运行按「未释放且 pid 确认不存在」新建世代。
8. **R13**：`sandbox.reuse` 字段见 `spec/cli-json-output.md`「verify / smoke `sandbox.reuse` 沙箱复用字段」；复用摘要经 `sandbox.infos` 以 `ℹ️` 输出一行，不影响 `sandbox.status`。

### 异常用例

#### EX-3.5: 等长改写且 mtime 被保留

- **触发条件**：① 工作区源文件被等长改写，mtime 与权限保持不变（如保留时间戳的恢复 / 复制）；② 上轮命令在沙箱副本中等长改写源文件并恢复其 mtime。
- **期望响应**：两种情形下该文件的 `ctime` 均已变化，与同步清单不符，必然进入逐字节内容比较并以工作区内容覆盖；本轮命令读到的是工作区的实际内容。仅凭大小 + mtime 跳过复制的实现在此必红。

#### EX-3.6: 两个进程竞争同一世代

- **触发条件**：① 两个进程同时读到同一个「未释放且持有者已死」的最大世代 N 并交错获取；② 三方交错：A 读到已释放的世代 N 后暂停于 `link()` 前，B 取得并释放 N+1，C 取得 N+2 并运行，随后恢复 A。
- **期望响应**：① 至多一方 `link(gen-<N+1>)` 成功，另一方 `busy-fallback`；② A 的 `link(gen-<N+1>)` 命中已存在编号而失败，按占用退回一次性沙箱；任何时刻同一工作区世代至多一个持有者；`lock/` 下已用编号的记录全部保留；旧持有者的释放不能使新持有者的锁失效。

#### EX-3.7: 旧写入者跨轮残留

- **触发条件**：① 上一轮 CLI 被超时强杀或单独终止，其测试 / 编译子进程仍在旧世代内写入，锁未释放、持有者 pid 已不存在；② 上一轮命令主进程正常退出，但启动了后台进程——②a 关闭继承 stdio、仍在命令进程组内；②b 以 `setsid` / Node `spawn(..., {detached:true, stdio:"ignore"})` 并 `unref` 脱离进程组——该进程在下一轮清空结果之后、回收之前向结果路径写入旧的全 pass 账本；③ 发布锁记录后、目标世代同步完成前 CLI 被杀。
- **期望响应**：① 上一世代未释放且 pid 确认不存在；② 上一轮主进程退出后的旧写入者存活检查不通过——②a 进程组仍有成员，②b 进程组已空但运行标记扫描命中脱组后代——释放写为 `tainted`；若后代在释放时尚未被调度、释放后才出现，下一轮发布前的复查同样命中；③ 同 ①。三者本轮均以新世代号获取锁，锁记录 `ws` 即新建的空工作区世代，全量同步（`recovered`），对旧世代不同步、不改写、不删除；旧世代（③ 中若半成品目录已存在）列入 `sandbox.reuse.abandoned` 并在文本输出提示确认无进程使用后手动清理；旧写入者写出的结果只落在旧世代，不会被回收为本轮结果——② 中本轮命令不写结果时，门禁必须 FAIL。执行器不终止残留进程。

#### EX-3.8: 上轮结果文件残留在沙箱

- **触发条件**：上一轮命令在沙箱中写过结果文件；本轮命令异常，未写任何结果。
- **期望响应**：verify 预先清空的结果文件经同步覆盖沙箱副本，回收得到的是空结果；门禁按空结果判定（如 `pre_run_failed` / `incomplete_coverage`），不会因旧结果而 PASS。

#### EX-3.9: `--fresh-sandbox` 与占用 / 非正常退出

- **触发条件**：带 `--fresh-sandbox` 执行 verify，分别处于：锁已释放；锁被存活进程持有；上一轮非正常退出且后代仍在写。
- **期望响应**：锁已释放（`released` 且旧写入者存活检查复查通过）→ 锁记录 `ws` 写为新世代名后发布，新建空世代全量同步，发布成功后删除被替换的旧世代，`state=fresh`，下一轮普通运行读到的锁记录 `ws` 即该新世代并 `reused`；锁被占用 → `busy-fallback`，不删除任何世代；非正常退出、`tainted` 或复查不通过 → 新建空世代，旧世代保留并列入 `abandoned`。

#### EX-3.10: 无法复用的环境

- **触发条件**：① 持久沙箱项目目录位于项目根之内；② `sandbox_root` 所在文件系统不支持 `link()`（如 exFAT），或当前平台不具备进程组探测或运行标记扫描能力（如 Windows）；③ 工作区含 socket / FIFO 等特殊文件。
- **期望响应**：① 与 ③ 按「无法创建沙箱」处理（`auto` 降级为非隔离执行并告警，`always` 失败），与一次性沙箱口径一致；② 退回一次性临时沙箱（`state=unsupported`）并在 `sandbox.infos` 给出信息级说明，`sandbox.status` 不因此改变。

#### EX-3.11: 非法缓存路径

- **触发条件**：`verify.sandbox_cache_paths` 含绝对路径、含 `..`、为空或项目根，或与任一白名单结果路径相同 / 为其祖先 / 为其后代（如 `logos/resources/verify`）。
- **期望响应**：该项被忽略，`sandbox.diagnostics` 点名该项与原因，`sandbox.status` 至少为 `warn`；该路径按普通镜像路径同步，结果文件不会跨运行留存。合法缓存路径照常生效。

#### EX-3.12: 关闭复用与关闭沙箱

- **触发条件**：① `verify.sandbox_reuse=false`；② `verify.sandbox_mode=off`。
- **期望响应**：① 走一次性临时沙箱，行为与引入复用前逐字一致，仅 `sandbox.reuse` 为 `{enabled:false, state:"disabled", …}`；② 行为与输出逐字不变，不出现 `sandbox.reuse`；两者下 `--fresh-sandbox` 无效果、不报错。

### 追溯

- 功能规格：§2.91（复用）、§2.9（隔离不变量）、§2.7（结果文件清空与预跑失败判定）。
- 测试：UT-S13-89～UT-S13-100、ST-S13-25。
- 根规范：`spec/cli-json-output.md`「verify / smoke `sandbox.reuse` 沙箱复用字段」；`spec/test-results.md`「沙箱复用配置」。

## S13 Linux 运行标记扫描与环境不可读进程

> 来源变更：fix-sandbox-reuse-linux-liveness（决策 C01、C02）；功能规格 §2.92。本节细化「S13 沙箱复用与增量同步时序」Step R9～R12 中旧写入者存活检查在 Linux 上的判定，时序其余步骤不变。

### 步骤补充

1. **R9 之前**：执行器在 Linux 上读取 `/proc/uptime` 记录本世代命令启动时刻（§2.92.3）。
2. **R10a**：运行标记扫描遇到同用户、environ 不可读的存活进程时，读取其 `/proc/<pid>/stat` 启动时刻，早于「命令启动时刻 − 1 秒」即跳过，否则判无法完成扫描（§2.92.2）。
3. **R12**：释放记录写入 `command_started_uptime`；下一轮 R3 对 `released` 世代的复查与 `--fresh-sandbox` 删除条件使用该值；旧记录缺该字段时按保守口径处理（§2.92.4）。

### 异常用例

#### EX-3.13: Linux 上存在环境不可读的同用户进程

- **触发条件**：Linux 上与 CLI 同用户的进程中存在不可转储进程（`/proc/<pid>/environ` 读取 EACCES），分四种情形：① 该进程的启动时刻早于「本世代命令启动时刻 − 1 秒」（如早已运行的 Electron 沙箱渲染进程）；② 该进程在命令启动前不足 1 秒内启动（处于容差内），或其启动时刻无法读取；③ 该进程由本世代命令启动并脱离命令进程组，命令退出后仍存活；④ 上一轮释放记录缺 `command_started_uptime`（旧版写入），本轮复查时存在情形 ① 的进程。
- **期望响应**：① 该进程被跳过，存活检查通过，释放写 `released`，下一轮 `reused`；② 按保守口径判无法完成扫描，释放写 `tainted`，下一轮 `recovered`——容差保护不得为通过而放宽；③ 进程组探测已空，运行标记扫描对该后代判无法完成扫描（原因点名其 pid），释放写 `tainted`，下一轮 `recovered`，旧世代列入 `abandoned`，不删除；④ 本轮复查判不通过，新建世代（`recovered`），本次释放写入新字段后，后续轮次恢复 `reused`。macOS 不出现本情形（经 setuid `/bin/ps` 读取）。

### 追溯

- 功能规格：§2.92、§2.91.6。
- 测试：UT-S13-101、UT-S13-102、ST-S13-26。

## S13 按模块限定范围的 verify

> 来源变更：module-scoped-verify（决策 C01、C02；review F1、F2 处置）。功能规格 §2.96；规范 `spec/test-results.md`「按模块限定 verify 范围的运行约定（module-scoped-verify）」、`spec/test-slice-manifest.md` §7、`spec/cli-json-output.md`（`scope`）。

### 场景目标

一个仓库按模块承载多个子系统时，提案 verify 只执行、只核对受本提案影响的模块（及全局）测试，跨模块改动覆盖每个受影响的模块；判断不了归属时回落全量，不降级测试门。未启用模块范围的项目（单模块，或没有任何模块声明 `paths`）行为完全不变。

### 参与者

- 用户或自动化宿主（RunLogos driver）
- OpenLogos CLI（`openlogos change`、`openlogos verify`）
- 范围计算（ScopeResolver）：读取 `logos-project.yaml`、guard、提案 delta 与 git 差异
- 测试 runner 与 OpenLogos reporter（按模块命令执行）
- 切片服务（SliceVerificationService）与结果账本

### 前置条件

- 项目已登记多个模块；至少一个模块在 `modules[].paths` 声明了代码目录（否则走「未启用」分支）。
- 活跃提案由新版 `openlogos change` 创建，guard 记有 `baseRef`；项目为 git 仓库。
- 测试规格文件按 `<module>-SXX-test-cases.md` 命名；可选地为部分模块配置 `verify.modules.<id>` 命令。

### 成功后置条件

- 只执行了范围内模块的测试命令（相同命令组只执行一次），只核对范围内模块与全局测试规格中的用例；范围外结果被忽略并计数。
- verify JSON `data.scope` 记录范围、每个模块进入范围的依据与回落原因；验收报告 Summary 有「范围」行。
- 门禁结论（PASS / FAIL）、`VERIFY_PASS` / `VERIFY_FAIL` / `LOOP_ITERS` 语义与现有一致。

### 时序图

```mermaid
sequenceDiagram
    actor Caller as 用户/宿主
    participant Change as openlogos change
    participant CLI as openlogos verify
    participant Scope as ScopeResolver
    participant Git as git
    participant Runner as 模块测试命令/reporter
    participant SV as SliceVerificationService

    Caller->>Change: Step 1: change <slug>
    Change->>Git: Step 2: rev-parse HEAD
    Change-->>Caller: Step 3: guard 写入 activeChange + baseRef
    Caller->>CLI: Step 4: verify [--all] [--format json]
    CLI->>Scope: Step 5: 判断启用条件（--all / 单模块或无 paths / 进入计算）
    alt 未启用
        Scope-->>CLI: Step 6a: disabled（不计算范围）
        CLI->>Runner: Step 7a: 执行项目级命令（现有流程）
    else --all
        Scope-->>CLI: Step 6b: mode=all，modules=全部
    else 进入范围计算
        Scope->>Git: Step 6c: diff --name-status baseRef + 未跟踪文件
        Git-->>Scope: Step 7c: 改动文件集合
        Scope->>Scope: Step 8c: 流程产物豁免 → 共享配置按字段判断 → 规格前缀 → paths 归属
        Scope-->>CLI: Step 9c: mode=module（M、reasons）或 fallback-full（fallback_reason）
    end
    CLI->>SV: Step 10: baseline / eligible 与范围内用例求交
    CLI->>Runner: Step 11: 按命令组执行（注入 OPENLOGOS_VERIFY_MODULES、收窄后的 eligible）
    Runner-->>CLI: Step 12: 各阶段结果，按同 ID 规则合并
    CLI->>CLI: Step 13: 忽略范围外结果，计算门禁
    CLI-->>Caller: Step 14: 报告（含 scope 与「范围」行）、marker 与 LOOP_ITERS
```

### 步骤说明

1. **用户 / 宿主**执行 `openlogos change <slug>`（时序 Step 1）。
2. **openlogos change** 读取当时 `HEAD`（Step 2），在 guard 中写入 `activeChange` 与 `baseRef`（Step 3）；非 git 或无提交时不写 `baseRef`。
3. **用户 / 宿主**执行 `openlogos verify`（Step 4）。
4. **ScopeResolver** 先判断启用条件（Step 5）：传 `--all` 时直接全量（Step 6b）；单模块或没有任何模块声明 `paths` 时不启用，CLI 按现有流程只执行项目级命令、不输出 `scope`（Step 6a、7a），跳到第 8 步的门禁计算。
5. **ScopeResolver** 取 `baseRef` 到工作区的差异与未跟踪文件（Step 6c、7c），按「流程产物豁免 → 共享验收配置按字段判断（相关变化或无法判断时回落，只有无关变化时该文件不参与后续分类；见「S13 共享验收配置按字段判断」）→ `logos/resources/` 下模块前缀规格归属 → `paths` 归属」分类（Step 8c），与提案归属模块、delta 前缀模块合并为 M（Step 9c）；任一回落条件成立则 `fallback-full`。
6. **SliceVerificationService** 把 baseline、confirmed、attempted、eligible 与范围内用例求交（Step 10）。
7. **CLI** 为范围内模块选出命令组并去重，逐组执行，注入 `OPENLOGOS_VERIFY_MODULES` 与收窄后的 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`（Step 11）；各阶段结果按同 ID 去重全序规则合并（Step 12）。
8. **CLI** 忽略范围外模块用例的结果行并计入 `out_of_scope_result_count`，按既有硬门计算门禁（Step 13），写报告、marker 与 `LOOP_ITERS`（Step 14）。

### 异常与边界

#### EX-10.1: 未启用模块范围的多模块项目上的纯规格提案（review F1）
- **触发条件**：多模块项目没有任何模块声明 `paths`；提案由新版 change 创建（有合法 `baseRef`），只改了某个模块前缀的 delta，改动文件集合为空。
- **期望响应**：不进入范围计算；defined、失败结果处理与命令选择与现有流程一致；JSON 不输出 `scope`，报告无「范围」行。
- **副作用**：无。

#### EX-10.2: 改动文件归不到任何模块
- **触发条件**：模块范围已启用，改动文件中有不属于流程产物、不是共享验收配置、不是带模块前缀规格、也不命中任何 `paths` 的文件。
- **期望响应**：`mode: "fallback-full"`，`fallback_reason.code: "unmapped_file"`，`detail` 给出首个文件与总数；按全部模块执行与核对。
- **副作用**：无。

#### EX-10.3: 共享验收配置被修改（review F2）

- **触发条件**：改动文件含 `logos/logos.config.json` 或 `logos/logos-project.yaml`，且按字段判断为相关变化——相关字段或清单未列出的字段有变化，或任一侧原文无法严格解析（功能规格 §2.96.3.1）。
- **期望响应**：回落全量，`fallback_reason.code: "shared_config_changed"`，`detail` 写明文件与变化的字段（无法判断时写明是哪一侧与原因）。只有无关字段变化时不回落，见「S13 共享验收配置按字段判断」EX-13.57。
- **副作用**：无。

#### EX-10.4: logos/ 下已声明归属的文件被修改（review F2）
- **触发条件**：`core` 的 `paths` 含 `logos/tools/**`，提案修改 `logos/tools/protocol-check.ts`。
- **期望响应**：`core` 进入范围，`reasons` 含 `{ module: "core", source: "path", ref: "logos/tools/protocol-check.ts" }`；只有 `PATH_CLASSES_V1` 的流程产物不参与判定。
- **副作用**：无。

#### EX-10.5: 提案起点不可用

- **触发条件**：guard 缺 `baseRef`、项目不是 git 仓库、`baseRef` 不可达，或差异计算失败。其中：
  - `baseRef` 不可达包含：提交对象本地不存在（即使远端可以提供，也不取回）；检查该提交的调用超过时限。
  - 差异计算失败包含：提交在，但读不到差异计算所需的文件内容（不取回）；收集改动文件的调用超过时限。
- **期望响应**：回落全量，`fallback_reason.code` 依次为 `base_ref_missing`、`not_git_repository`、`base_ref_unreachable`、`diff_failed`。超时按失败的那一次调用归类：检查 `baseRef` 的调用超时为 `base_ref_unreachable`，且不再执行差异计算。本地缺少对象或超时时 `detail` 写明原因（功能规格 §2.111.4）。
- **副作用**：无。不连接远端，不向本地对象库写入。

#### EX-10.6: 模块命令失败
- **触发条件**：范围内某模块的命令组非零退出。
- **期望响应**：其余命令组照常执行；门禁以既有 `pre_run_failed` 失败，`pre_run.commands[]` 的 `modules` 与诊断点名该模块。
- **副作用**：写 `VERIFY_FAIL` 与失败的 `LOOP_ITERS`，与现有预跑失败相同。

#### EX-10.7: 跨模块提案
- **触发条件**：归属 `portal-web` 的提案还改了命中 `core` `paths` 的文件。
- **期望响应**：两个模块都进入范围，两组命令都执行；`reasons` 分别记录 `proposal` / `delta` 与 `path` 依据。
- **副作用**：无。

#### EX-10.8: `--all`
- **触发条件**：用户执行 `openlogos verify --all`。
- **期望响应**：不计算范围，`mode: "all"`，按全部模块执行与核对；未启用项目同样输出 `scope.mode: "all"`。
- **副作用**：marker 与 `LOOP_ITERS` 语义不变；archive 不要求做过 `--all`。

#### EX-10.9: `paths` 非法或 `verify.modules` 引用未登记模块
- **触发条件**：某模块 `paths` 以 `/` 开头、含 `..` 段或为空串；或 `verify.modules` 含未登记的模块 id。
- **期望响应**：前者回落全量（`module_paths_invalid`）；后者给出警告 `verify_module_unknown` 并忽略该项，不影响门禁。
- **副作用**：无。

### 追溯

- 需求：`core-01-requirements.md`「S13 按模块限定 verify 范围验收补充」。
- 功能规格：§2.96。
- 测试：`core-S13-test-cases.md`「S13 按模块限定 verify 范围测试」——UT-S13-104～UT-S13-121、ST-S13-27～ST-S13-32；smoke：SMOKE-core-280～284。

## S13 切片 checkpoint 的 owned 验收范围

### 场景目标

用例规模达到阈值的项目，多切片提案的每次 slice-checkpoint 只验收本片与已通过前序切片的 owned 用例，不再回归基线集 B；所有切片完成后由 final 跑一次全量回归。本子场景是「切片 checkpoint 与 final verify 时序」在 manifest 冻结 `verify_scope: "owned"` 时的分支；`baseline` 范围（含旧 manifest 缺该字段）沿用原时序，行为不变。

### 参与者

- **用户或自动化宿主**：执行 `openlogos verify`，读取 `status` / `next` 的 `slice_verification_state.verify_scope` 调整派发。
- **openlogos verify（CLI）**：读取 manifest 冻结的验收范围，计算 eligible / pending，注入环境变量，执行 Gate 并写报告。
- **SliceVerificationService**（`deriveSliceVerificationState()`）：按 `verify_scope` 分支计算集合，与 status / next 同源。
- **测试 runner / OpenLogos reporter**：据 `OPENLOGOS_VERIFY_SLICE_SCOPE` 与 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 只运行覆盖 eligible 的测试，只输出 eligible 内结果。
- **manifest / checkpoint 账本 / 验收报告**：`TEST_SLICE_MANIFEST.json`、`SLICE_CHECKPOINTS.jsonl`、`acceptance-report.md` 与多模块项目的 `<m>-acceptance-report.md`。

### 前置条件

- 活跃 launched 提案已 spec-complete，`openlogos slice plan` 已按 S32「S32 切片规划冻结验收范围时序」写出有效 manifest，且其 `verify_scope` 为 `owned`。
- 仍有未通过 checkpoint 的切片（存在 attempted slice A），或全部切片已通过且 `[code]` 全部勾选（进入 final）。

### 成功后置条件

- checkpoint：eligible 为 `owned(P) ∪ owned({A})`；基线 ID 不进入分母、不计 uncovered；PASS 追加绑定当前 manifest 身份的 checkpoint 行，不写 `VERIFY_PASS`；共用验收报告标明验收范围；模块验收报告字节不变。
- final：eligible 为全部已定义非 manual 用例 D，100% 覆盖、一致性与 `VERIFY_PASS` 规则与 `baseline` 范围相同，模块验收报告照常写出。

### 时序图

```mermaid
sequenceDiagram
    actor Caller as 用户/宿主
    participant CLI as openlogos verify
    participant SV as SliceVerificationService
    participant Runner as 测试 runner
    participant State as manifest/checkpoint/报告

    Caller->>CLI: Step 1: verify [--format json]
    CLI->>SV: Step 2: 校验 manifest 并读取冻结的 verify_scope（缺省 baseline）
    alt 仍有未确认切片
        SV-->>CLI: Step 3: mode=slice-checkpoint, eligible=owned(P)∪owned(A), pending=C−owned(P)−owned(A)
        CLI->>Runner: Step 4: 注入 OPENLOGOS_VERIFY_SLICE_SCOPE=owned 与收窄后的 OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS，执行预跑
        Runner-->>CLI: Step 5: reporter JSONL（只含 eligible 内结果）
        CLI->>CLI: Step 6: 按 eligible 执行覆盖、合法性、去重与通过率 Gate；基线 ID 结果判 result_outside_eligible_scope
        alt eligible 全覆盖且通过
            CLI->>State: Step 7a: 追加 PASS checkpoint，写共用报告（验收范围 owned），不写模块验收报告
            CLI-->>Caller: Step 8a: checkpoint PASS，不写 VERIFY_PASS
        else eligible 失败或越界
            CLI->>State: Step 7b: 写 VERIFY_FAIL + LOOP_ITERS(attempted_slice_id)，写共用报告，不写模块验收报告
            CLI-->>Caller: Step 8b: checkpoint FAIL，repair 锁定同一切片
        end
    else 所有切片已确认且任务完成
        SV-->>CLI: Step 9: mode=final, eligible=D, pending=[]
        CLI->>Runner: Step 10: 不注入 OPENLOGOS_VERIFY_SLICE_SCOPE，执行全量测试
        Runner-->>CLI: Step 11: reporter JSONL
        CLI->>State: Step 12: 全量 Gate；PASS 写 VERIFY_PASS，写共用报告与模块验收报告
        CLI-->>Caller: Step 13: final PASS / FAIL
    end
```

### 步骤说明

1. **用户或宿主**执行 `openlogos verify`；宿主可先从 `status` / `next` 的 `slice_verification_state.verify_scope` 得知本提案的验收范围。
2. **CLI** 在运行任何测试前校验 manifest，读取冻结的 `verify_scope`；字段缺省按 `baseline`，取值非法时 manifest 判 `test-slice-manifest-invalid`，转 S32 恢复路径，不启动 runner。
3. **SliceVerificationService** 在 `owned` 范围下计算 `eligible = owned(P) ∪ owned({A})`，pending 与 `baseline` 范围相同；启用模块范围时先与范围 S 求交，C 始终在 S 内，结果不变。
4. **CLI** 在执行预跑命令前注入 `OPENLOGOS_VERIFY_SLICE_SCOPE=owned` 与收窄后的 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`；runner 据此只运行覆盖 eligible 的测试，ID 到测试文件的映射由项目 runner 自行决定。
5. **Runner** 通过 OpenLogos reporter 只输出 eligible 内的结果。
6. **CLI** 只按 eligible 执行既有 Gate；基线与 pending ID 的结果一律判 `result_outside_eligible_scope`。
7. **CLI** 在 PASS 时追加 checkpoint 行（身份含 `verify_scope: "owned"`）；PASS 与 FAIL 都写共用验收报告并标明验收范围；`owned` 范围的 checkpoint 不写、不改模块验收报告。
8. **CLI** 返回 checkpoint 结论；checkpoint PASS 不写 `VERIFY_PASS`，FAIL 锁定同一 attempted slice。
9. **SliceVerificationService** 在全部切片确认且 `[code]` 全部勾选时切换为 final，eligible 为 D。
10. **CLI** final 不注入 `OPENLOGOS_VERIFY_SLICE_SCOPE`，执行全量预跑。
11. **Runner** 输出全量结果。
12. **CLI** 以全量 Gate 裁决：100% 覆盖且通过才写 `VERIFY_PASS`；共用与模块验收报告照常写出。基线回归在此处第一次、也是唯一一次被验收。
13. **CLI** 返回 final 结论。

### 异常与边界

#### EX-11.1: owned 范围下 runner 输出基线用例结果
- **触发条件**：runner 未按 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 收窄，输出了基线用例的结果行。
- **期望响应**：既有越界规则不变，以 `result_outside_eligible_scope` 判 checkpoint FAIL，不把基线结果吸收入 eligible。
- **副作用**：写 `VERIFY_FAIL` 与带 `attempted_slice_id` 的 `LOOP_ITERS`，与其他 checkpoint 失败相同。

#### EX-11.2: 旧 manifest 没有 `verify_scope` 字段
- **触发条件**：升级前规划的在途提案，manifest 无 `verify_scope`。
- **期望响应**：按 `baseline` 处理，eligible 含 B，注入 `OPENLOGOS_VERIFY_SLICE_SCOPE=baseline`；判定实质身份与升级前相同，已确认 checkpoint 继续被采信。
- **副作用**：无。

#### EX-11.3: 多模块项目 owned 范围的 checkpoint
- **触发条件**：多模块项目，manifest 冻结为 `owned`，checkpoint 完成 Gate 裁决。
- **期望响应**：共用验收报告照常写；各 initial 模块的 `<m>-acceptance-report.md` 字节与修改时间不变（模块报告按完整 U(m) 统计，只验收 owned 时会把基线误报为未覆盖）。
- **副作用**：无；final 照常写模块验收报告。

#### EX-11.4: 后续切片改坏了前序切片
- **触发条件**：`owned` 范围下切片二的实现使切片一的 owned 用例失败。
- **期望响应**：切片二的 checkpoint eligible 含 `owned(P)`，切片一的用例失败使 checkpoint FAIL，repair 锁定切片二。
- **副作用**：写 `VERIFY_FAIL` 与 `LOOP_ITERS(attempted_slice_id=切片二)`。

#### EX-11.5: final 发现基线回归
- **触发条件**：`owned` 范围下所有切片已通过 checkpoint，final 全量中某个基线用例失败。
- **期望响应**：final FAIL，不得把缺失或失败的基线结果改列 pending；修复目标由失败输出判断。
- **副作用**：写 `VERIFY_FAIL` 与 final `LOOP_ITERS`，不写 `VERIFY_PASS`。

### 追溯

- 需求：`core-01-requirements.md`「S13/S16/S27/S28/S31/S32 多切片验收边界与自动恢复要求」高效模式验收条件。
- 功能规格：§2.37.2、§2.37.4、§2.37.8、§2.101。
- 根规范：`spec/test-slice-manifest.md` §7；`spec/test-results.md`「切片 checkpoint 的结果集合与 pending 语义」。
- 测试：`core-S13-test-cases.md`「S13 切片 checkpoint owned 验收范围测试」——UT-S13-132～UT-S13-140、ST-S13-35～ST-S13-37。

## 验收历史留存与查询时序（verification-history）

### 目标

让每一次进入执行的 `openlogos verify` 都留下一条不会被覆盖的历史，历史与同一次调用的最终门禁、共用验收报告一致，并能在提案归档后按 run_id 查到完整记录。规则权威见功能规格 §2.104。

### 参与者

- 用户或自动化宿主（RunLogos driver）
- OpenLogos CLI（`openlogos verify`、`openlogos history`）
- ResultPathLock（结果路径运行锁）
- 测试 runner / OpenLogos reporter
- VerificationHistory（三层写入与读取）
- 提案目录、中央索引目录与本机运行态目录

### 前置条件

- 项目已初始化；`verify` 配置可解析。
- 有活跃提案时提案目录存在；没有活跃提案时同样适用（只写中央索引）。
- 本次命令已通过用法、配置与前置拒绝检查（未通过时不开启运行、不留历史）。

### 时序图

```mermaid
sequenceDiagram
    actor Caller as 用户/宿主
    participant CLI as openlogos verify
    participant Lock as ResultPathLock
    participant Runner as 测试 runner
    participant Gate as 门禁判定
    participant Hist as VerificationHistory
    participant FS as 报告/中央索引/提案运行目录

    Caller->>CLI: verify [--format json]
    CLI->>CLI: Step 1 用法/配置/前置检查（拒绝则退出，不记录）
    CLI->>Lock: Step 2 开启运行：生成 run_id，按真实路径排序获取全部有效结果路径的锁
    alt 任一路径被占用
        Lock-->>CLI: 冲突
        CLI-->>Caller: RESULT_PATH_BUSY（退出 2，不截断，不记录）
    else 全部获取
        Lock-->>CLI: 已持有
        opt 配置了预跑 / 两阶段命令
            CLI->>Runner: Step 3 截断阶段结果并执行命令
            Runner-->>CLI: reporter JSONL（result_source=executed）
        end
        CLI->>CLI: Step 4 读取结果（未执行命令时 result_source=reused）
        alt 进入执行后早退（NO_TEST_RESULTS / NO_TEST_CASES）
            CLI->>Hist: Step 5a 收尾：outcome=aborted，沿用错误码与已取得的计数
            Hist->>FS: 写中央索引；有活跃提案时写提案运行目录
            CLI->>Lock: 释放
            CLI-->>Caller: 既有错误信封（error.details.history）与既有退出码
        else 结果可判定
            CLI->>Gate: Step 6 覆盖/账本 → smoke 覆盖预检 → 沙箱裁决
            Gate-->>CLI: 最终门禁
            CLI->>FS: Step 7 由最终数据渲染报告字节（一次，留在内存），写共用 acceptance-report.md 与既有标记
            CLI->>Hist: Step 8 收尾：outcome=completed，报告快照用同一份内存字节
            Hist->>FS: 写中央索引（结构化字段）；有活跃提案时写 verify-runs/<run_id>/；raw_in_proposal=false 时原文写本机
            CLI->>Lock: Step 9 释放
            CLI-->>Caller: 门禁结论 + data.history
        end
    end
    Caller->>CLI: Step 10 history list / history show <run_id>
    CLI->>Hist: 读中央索引；按 run_id 查活动/归档提案运行目录与本机原文
    Hist-->>Caller: 历史与完整记录（缺失时标明不可用）
```

### 步骤说明

1. **Step 1**：用法错误、`logos.config.json` 缺失、guard 拒绝等在开启运行前退出，不留历史，行为与修改前一致。
2. **Step 2**：锁集合为 `result_path`、`regression_result_path`、`incremental_result_path` 的有效值（按模块命令组解析），统一解析为真实路径后排序，全有或全无获取。
3. **Step 3～4**：执行了任一预跑 / 两阶段命令时 `result_source=executed`，只读取既有结果时为 `reused`。
4. **Step 5a**：进入执行后的早退（未配置预跑且结果文件不存在的 `NO_TEST_RESULTS`、缺少可验收用例定义的 `NO_TEST_CASES`）写 `outcome=aborted` 记录，报告字段缺省；沿用既有 stderr 错误信封、错误码与退出码，history 元数据放在 `error.details.history`。结果文件存在但为空（如预跑失败）时不是早退，照常到达门禁。
5. **Step 6～7**：共用 `acceptance-report.md` 在全部门禁（含 smoke 覆盖预检改判与沙箱裁决）之后写出一次；`VERIFY_PASS` / `VERIFY_FAIL`、`LOOP_ITERS`、切片 checkpoint 按既有规则写入。
6. **Step 8**：报告快照使用 Step 7 渲染时留在内存的同一份字节，不从共用报告路径回读；中央索引只写结构化白名单字段；有活跃提案时 `verify-runs/<run_id>/` 写 `record.json`、`results.jsonl`、`report.md`；`verify.history.raw_in_proposal=false` 时 `results.jsonl` 去掉自由文本字段，报告快照与被去掉的字段写到 `logos/.openlogos-runtime/verify-runs/<run_id>/`。写入失败只在 history 元数据中置 `write_status: "failed"` 与 `write_error`。
7. **Step 9**：释放全部锁。
8. **Step 10**：`history list` 只读中央索引；`history show` 以 run_id 精确匹配活动或归档提案的运行目录。

### 异常与边界

#### EX-13H.1: smoke 覆盖预检把门禁改判 FAIL
- 用例全部通过，但本提案新增的 smoke 用例缺 runner，`applySmokePrecheck` 把门禁改为 FAIL。
- 共用 `acceptance-report.md`、命令结果与历史的结论都是 FAIL；报告快照与共用报告逐字节一致。

#### EX-13H.2: 复用既有结果
- 未配置预跑命令，两次 verify 读取同一份预先生成的结果文件。
- 两条记录的 `result_source` 都是 `reused`，不冒充重新执行。

#### EX-13H.3: 进入执行后早退
- 未配置预跑且结果文件不存在（`NO_TEST_RESULTS`），或已合并测试规格中没有可验收用例（`NO_TEST_CASES`，预跑可能已执行）。
- 写 `outcome=aborted` 记录，带既有错误码与已取得的计数；报告字段缺省；stderr 错误信封、错误码与退出码不变，`error.details.history` 给出历史元数据。预跑失败但结果文件已被创建（为空）时不属于早退，照常判定为 FAIL 并记 `completed`。用法错误与配置缺失不记录。

#### EX-13H.4: 结果路径冲突
- 另一个 verify 或 smoke 正在运行，且其有效结果路径与本次锁集合有交集（包括只共享 regression / incremental 阶段路径、或对方只读取既有结果）。
- 本次以 `RESULT_PATH_BUSY` 拒绝（退出 2），释放已获取的锁，不截断、不改写任何结果文件，不写历史。

#### EX-13H.5: 历史写入失败
- 中央索引目录不可写或提案运行目录写入失败。
- `data.history.write_status="failed"`，`write_error.code="verification_history_write_failed"` 点名失败层与路径；门禁结论、退出码与标记不受影响。

#### EX-13H.6: 损坏的历史文件
- 中央索引目录中有非 JSON 或缺必填字段的文件。
- `history list` / `show` 跳过它并给出 `verification_history_corrupt` 警告，其余记录照常返回。

#### EX-13H.7: 切片 checkpoint 与 final
- 多切片提案依次执行 checkpoint verify 与 final verify。
- 各留一条记录，`verify_mode` 分别为 `slice-checkpoint`（带 `attempted_slice_id`）与 `final`；checkpoint 重复 PASS 也各留一条（历史记录每次运行，不同于 checkpoint 账本的去重）。

#### EX-13H.8: 没有活跃提案
- 初始开发阶段或两次提案之间执行 verify。
- 只写中央索引，`proposal=null`、`raw_location="none"`；`history show` 注明没有完整记录。

#### EX-13H.9: 归档后与同名新提案
- 提案归档后又新建同名提案并运行 verify。
- 旧 run_id 从 `logos/changes/archive/*-<slug>/verify-runs/<run_id>/` 读到完整记录；新运行 run_id 不同，不会被认成旧记录；中央索引不改写。完整记录在本机缺失时（如重新克隆）返回中央字段并标明 `full_record: "unavailable"`。

#### EX-13H.10: 历史路径被 git 忽略
- 历史目录命中 `.gitignore` 规则。
- 文件照常写入，输出给出路径；由流程提交或用户以 `git add -f` 纳入。CLI 不执行 git 操作。

### 追溯

- 需求：「S13/S19 验收历史留存与追溯要求」。
- 规格：功能规格 §2.104；架构「五十八、验收历史留存与查询」；`spec/test-results.md`「验收历史留存（verification-history）」。
- 测试：UT-S13-141～UT-S13-156、ST-S13-38～ST-S13-39。

## S13 verify 自足：环境预检与跳过分类（verify-self-sufficient-cases）

### 场景目标

让 `openlogos verify` 全程不需要人配合：执行任何预跑命令之前，先确认提案承诺的环境要求已写入配置、本机环境已就绪；测试结束后，本次改动的 UT/ST 只允许平台跳过，不允许「环境没准备好就写 skip」混过门禁。规则权威见功能规格 §2.106；格式见 `spec/test-results.md`「verify 环境要求声明、对账与预检」「verify 跳过分类」。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| Caller | 用户或 RunLogos driver | 发起 verify |
| CLI | `openlogos verify` | 门禁与统计 |
| Cfg | 生效配置 | 未启用模块范围时为项目级 `verify.requirements`；启用时先按覆盖模块求 E(m)（模块级同名 check 只替换本模块），再合并（同名同命令合并、同名异命令分别执行） |
| Prop | 活跃提案 | proposal「验收标准」段；`SPEC_MERGED.test_change_set`（经 `readTestChangeSet` 校验） |
| Env | 预检执行环境 | 预跑命令将继承的环境变量与 `PATH`；检查命令经与预跑命令同一个沙箱执行器执行 |
| Runner | 项目测试入口 + OpenLogos reporter | 在调度前排除 `[manual]` 用例，写结果账本 |
| Gate | 门禁判定 | §2.106.7 优先级 |

### 前置条件

- 项目已初始化，`verify` 配置可解析；本次命令已通过用法与前置拒绝检查。
- 结果路径锁已获取（见本文档「验收历史留存与查询时序」Step 2）。
- 有无活跃提案均适用；无活跃提案时不对账，跳过分类只出警告。

### 成功后置条件

- 预检类原因均未命中时，预跑与门禁按既有流程执行；严格集合内只有平台跳过，平台跳过在 JSON 与报告中单独列出。
- 预检类原因命中时，未执行任何预跑命令，门禁 FAIL 并逐项列出缺失项。

### 时序图

```mermaid
sequenceDiagram
    actor Caller as 用户/宿主
    participant CLI as openlogos verify
    participant Prop as 活跃提案
    participant Cfg as 生效配置
    participant Env as 预检执行环境（沙箱执行器）
    participant Runner as 测试入口/reporter
    participant Gate as 门禁判定

    Caller->>CLI: Step 1: verify [--format json]
    CLI->>Cfg: Step 2: 读取 verify.requirements 与实际执行命令组的模块级要求，校验结构
    alt 结构非法
        CLI-->>Caller: FAIL verify_requirements_invalid（不执行预跑）
    end
    CLI->>Prop: Step 3: 读取「验收标准」的自动验收环境要求条目
    CLI->>Cfg: Step 4: 逐条对账 env:/command:/check: 是否已声明
    alt 有条目未声明
        CLI-->>Caller: FAIL acceptance_requirement_undeclared（点名条目，不执行预跑）
    end
    CLI->>Env: Step 5: 预检变量非空、命令在 PATH、检查命令经沙箱执行器限时退出 0
    alt 有缺失
        CLI-->>Caller: FAIL verify_env_not_ready（只写变量名，不执行预跑、不读结果；模块报告改写 FAIL；历史 result_source=none）
    end
    CLI->>Runner: Step 6: 执行预跑命令（入口已在调度前排除 [manual] 用例）
    Runner-->>CLI: Step 7: 结果账本（UT/ST 可带 reason_code / detail）
    CLI->>Prop: Step 8: 取测试变更集作为严格判定集合
    CLI->>CLI: Step 9: 归一化后对 skip 分类：平台跳过 / 用例分层错误 / 存量未分类
    CLI->>Gate: Step 10: 按 §2.106.7 优先级判定
    Gate-->>Caller: Step 11: 门禁结论、platform_skipped_cases、tier_mismatch_cases、unclassified_skipped_cases 警告
```

### 步骤说明

1. **Caller** 执行 `openlogos verify`（可带 `--format json`）。
2. **CLI** 求生效集合：未启用模块范围时取项目级 `verify.requirements`；启用时先沿用既有命令组选择得到本次实际执行的命令组，只对这些命令组服务的模块 m 求 E(m)（项目级加 `verify.modules.<m>.requirements`，m 的同名 check 只替换 m 自己的），再合并——`env`、`commands` 取并集，名称与命令都相同的 check 合并，名称相同、命令不同的 check 分别执行并记录归属模块。结构非法时以 `verify_requirements_invalid` 判 FAIL，不执行预跑。
3. **CLI** 有活跃提案时读取 proposal「验收标准」段的「自动验收环境要求」；字段为「无」、缺段或无活跃提案时跳过 Step 4。
4. **CLI** 逐条核对 `env:` / `command:` / `check:` 条目是否出现在生效集合对应字段；缺任一项以 `acceptance_requirement_undeclared` 判 FAIL 并点名，不执行预跑。
5. **CLI** 逐项预检：变量（按预跑命令将继承的环境）存在且非空；命令可在同一 `PATH` 解析；检查命令经与预跑命令同一个沙箱执行器执行（同一沙箱模式与复用配置，工作目录为沙箱工作副本中的项目根，写回白名单为空，注入归属模块的 `OPENLOGOS_VERIFY_MODULES`），60 秒内退出 0。缺任一项以 `verify_env_not_ready` 判 FAIL，诊断只写变量名与检查名（check 只写退出码或「超时」，并带归属模块）。本次没有任何预跑命令执行时，Step 5 只检查项目级要求（模块级要求不检查），缺项即在读取结果文件前判 FAIL。无沙箱隔离（`off` 或 `auto` 降级）时检查命令在源工作区运行、不承诺源工作区保护，检查命令须只读，输出标注 `isolation: "unisolated"`。Step 2～5 任一失败：不执行预跑、不截断也不读取结果文件；共用报告计数显示「未执行」；覆盖的 initial 模块报告改写为 FAIL；验收历史记 `result_source: "none"`。
6. **CLI** 执行既有预跑流程；项目测试入口在调度前排除 `[manual]` 用例的测试代码（测试分组、独立文件或独立入口）。
7. **Runner** 通过 reporter 写结果账本；平台限定用例在不适用时写 `reason_code: "platform-unavailable"` 与说明执行条件的 `detail`。
8. **CLI** 经 `readTestChangeSet` 读取活跃提案 `SPEC_MERGED.test_change_set.changed_test_ids`，取其中 UT/ST 作为严格判定集合：尚未 merge 时为空集；读取器判有效时取其集合（含合法空集）；已有 `SPEC_MERGED` 但读取器判无效时报 `test_change_set_invalid`，门禁 FAIL；切片 checkpoint 下与可计入集合求交。
9. **CLI** 对 `status:"skip"` 分类：严格集合内的平台跳过入 `platform_skipped_cases`；严格集合内的其余 skip 入 `tier_mismatch_cases`；严格集合外的非平台 skip 入 `unclassified_skipped_cases`（警告）。
10. **Gate** 按功能规格 §2.106.7 取 `gate.reason`：预检类原因最先；`case_tier_mismatch` 紧随 `failed_cases`。
11. **CLI** 输出门禁结论、`data.requirements` 与三个跳过子集；验收报告单独列出平台跳过与用例分层错误，警告单列。

### 异常与边界

#### EX-13.1：验收标准条目未写入配置
- **触发条件**：活跃提案验收标准列出 `check:db-ready`，生效配置中没有同名 check。
- **期望响应**：门禁 FAIL，`gate.reason="acceptance_requirement_undeclared"`，诊断点名 `check:db-ready`；预跑命令未执行。
- **副作用**：无；验收历史记一条门禁 FAIL 的记录。

#### EX-13.2：环境缺失
- **触发条件**：生效配置声明 `env: ["DB_URL"]` 与 `commands: ["docker"]`，本机两者都缺。
- **期望响应**：门禁 FAIL，`gate.reason="verify_env_not_ready"`，诊断依次列出 `env DB_URL` 与 `command docker`；输出与报告中不出现任何变量值；预跑命令未执行。
- **副作用**：无。

#### EX-13.3：检查命令超时或非零退出
- **触发条件**：`checks` 中某项 60 秒未退出，或以非零状态退出。
- **期望响应**：该项计为缺失，`detail` 为「超时」或退出码；超时的检查进程组被终止；不写检查命令的输出。
- **副作用**：无。

#### EX-13.4：严格集合内的非平台 skip
- **触发条件**：活跃提案新增 UT-S01-90，结果为无原因的 skip。
- **期望响应**：门禁 FAIL，`gate.reason="case_tier_mismatch"`（无失败用例且账本自洽时），`tier_mismatch_cases` 含该 ID 与 fix_hint「准备好环境并声明到 verify.requirements，或改标 `[manual]`」。
- **副作用**：无。

#### EX-13.5：平台跳过缺 detail
- **触发条件**：严格集合内用例写 `reason_code: "platform-unavailable"`，`detail` 为空串或缺失。
- **期望响应**：不按平台跳过放行，按 EX-13.4 判用例分层错误。
- **副作用**：无。

#### EX-13.6：适用平台缺前置工具与平台不适用的区分
- **触发条件**：本仓 ST-S13-26 只在「Linux、非 root、沙箱复用能力可用」时执行并需要 `cc`；`check:linux-nondump-cc` 与用例共用同一适用判定。机器为非 root Linux、没有 `cc`。
- **期望响应**：复用能力不可用时，检查直接通过，用例写平台跳过；复用能力可用时，预检报 `verify_env_not_ready`（缺 `check linux-nondump-cc`），不执行预跑；非 Linux 机器上检查直接通过、用例写平台跳过。
- **副作用**：无。

#### EX-13.7：人工用例不被测试入口启动
- **触发条件**：项目有一条自动用例与一条 `[manual]` 用例，后者的测试代码被启动即写哨兵文件。
- **期望响应**：普通最终 verify 完成，自动用例有结果，哨兵文件不存在；人工 ID 未出现在结果账本中。
- **副作用**：无。

#### EX-13.8：无活跃提案或存量用例
- **触发条件**：无活跃提案时执行 verify；或存量用例写了无原因的 skip。
- **期望响应**：不对账；skip 口径按 §2.7A 不变，门禁结论与退出码不变；输出警告 `unclassified_skipped_cases` 并列出 ID。
- **副作用**：无。

#### EX-13.9：未声明任何要求的零变化
- **触发条件**：未声明 `verify.requirements`，验收标准未列条目，严格集合内没有 skip。
- **期望响应**：判定、`gate.reason` 与退出码与引入前一致；`data.requirements` 缺省。
- **副作用**：无。

#### EX-13.10：模块验收报告不残留旧 PASS
- **触发条件**：双模块项目，两个 initial 模块已有 PASS 模块报告；随后 ① 项目级环境要求缺失；② 环境就绪，但模块 a 的用例子集中有严格集合内的非平台 skip。
- **期望响应**：① 两份模块报告都整份改写为 FAIL（计数「未执行」，写明预检原因），不读取旧账本；② 模块 a 的报告 FAIL（用例分层错误），模块 b 的报告 PASS。两种情形下受影响模块都不能再通过 `launch` 的验收报告检查。
- **副作用**：被改写的模块报告原子替换。

#### EX-13.11：预检失败的验收历史
- **触发条件**：① 首次 verify、从未生成过结果文件、验收标准条目未写入配置；② 上次 verify 留下 PASS 账本，本次环境未就绪。
- **期望响应**：两种情形都写一条 `outcome: "completed"`、`result_source: "none"`、`gate.result: "FAIL"` 的中央索引，计数为 null、ID 数组为空；报告快照按既有留存策略落点——无活跃提案只有中央索引；有活跃提案且 `raw_in_proposal: true` 时在提案完整记录；`raw_in_proposal: false` 时提案完整记录只有结构化 `record.json`、快照在本机原文目录。任何情况下都不写本轮结果文件；② 中旧账本未被截断，也不被复制或引用。
- **副作用**：无。

#### EX-13.12：模块同名检查命令不同
- **触发条件**：模块 a、b 同时被覆盖，各自声明 `db-ready`，命令分别检查各自的数据库；a 的数据库不可用。
- **期望响应**：两条检查都被执行；预检报 `verify_env_not_ready`，缺失项为 `{kind:"check", name:"db-ready", modules:["a"]}`；不因名称相同而漏掉任何一个模块的检查。
- **副作用**：无。

#### EX-13.13：检查命令在沙箱中执行
- **触发条件**：`verify.sandbox_mode: "always"`；某依赖只在宿主工作区存在、沙箱工作副本中不存在；检查命令还会在当前目录写一个临时文件。
- **期望响应**：检查在沙箱工作副本中执行并失败，报 `verify_env_not_ready`，测试入口未启动；源工作区没有出现检查写出的文件，`isolation: "sandboxed"`。沙箱无法隔离时：`always` 按既有规则判 FAIL；`auto` 降级后检查在源工作区运行，`isolation: "unisolated"`，此时不承诺源工作区保护，只读检查执行后源工作区不变。
- **副作用**：无。

#### EX-13.14：已合并提案的测试变更集无效
- **触发条件**：活跃提案已正常 merge（新增 UT-S01-90），随后 `SPEC_MERGED.test_change_set` 的摘要被改坏；UT-S01-90 写无原因 skip，其余用例通过。
- **期望响应**：读取器判无效，不推导为空集；门禁 FAIL，`gate.reason="test_change_set_invalid"`，`detail` 带读取器原因码；不产生最终 PASS。
- **副作用**：无。

#### EX-13.15：被覆盖但没有任何预跑命令的模块
- **触发条件**：`verify --all` 覆盖 a、b；项目级未配置预跑命令，a 有自己的命令组，b 只有模块级要求 `command:b-tool`，本机没有 `b-tool`。
- **期望响应**：既有命令组选择只返回服务 a 的命令组；b 的要求不检查；预检通过，a 的 runner 被启动。另一种情形：项目没有任何预跑命令、已有一份通过的旧账本、显式声明的项目级 `env: ["DB_URL"]` 缺失——预检照常执行并报 `verify_env_not_ready`（点名 `DB_URL`），旧账本不被读取，不得 PASS。
- **副作用**：无。

### 追溯

- 需求：AC-VERIFY-SELF-01～08、AC-VERIFY-SELF-11、AC-VERIFY-SELF-13。
- 功能规格：§2.106.2～§2.106.7A、§2.106.10、§2.104.3（`result_source: "none"`）。
- 同源章节：本文档「verify 结果账本一致性预检」「EX-7.4: 合法 skip 不阻塞 verify Gate」（存量口径不变）、「S13 人工用例判据的声明位与一致性判据的输入」（声明位不变）、「验收历史留存与查询时序（verification-history）」（预检失败照常留存）。
- 测试：`core-S13-test-cases.md`（UT-S13-157 起、ST-S13-40 起）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-338 起）。

## S13 失败用例复跑与偶发判定（verify-flaky-rerun）

### 场景目标

预跑命令跑出失败用例时，verify 先在同一沙箱内把失败的那几条再跑一次，再算门禁：复跑通过的记为偶发并单独列出，复跑仍失败的照常判失败。规则权威见功能规格 §2.108；runner 约定见 `spec/test-results.md`「失败用例复跑与偶发（verify-flaky-rerun）」。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| Caller | 用户或 RunLogos driver | 发起 verify |
| CLI | `openlogos verify` | 判断是否复跑、持有首跑快照、合并结果、门禁与统计 |
| Cfg | 生效配置 | `verify.rerun_failed`（缺省开启、上限 10） |
| Box | 执行环境 | 首跑所用的沙箱副本；`sandbox_mode: off` 时为工作区 |
| Runner | 项目测试入口 + OpenLogos reporter | 按 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 收窄执行并写结果文件 |
| Gate | 门禁判定 | §2.75.1、§2.106.7 优先级，输入取复跑合并后的结果 |
| Hist | 验收历史 | 中央索引记录 `flaky_ids` |

### 前置条件

- 本次命令已通过用法检查与环境预检（§2.106.5），至少执行了一个预跑命令组。
- 结果路径运行锁已获取，复跑在同一把锁内进行。
- 首跑所用的执行环境按 §2.108.5 第 4 条保留到复跑决策结束（一次性沙箱副本推迟删除，持久副本保持本次占用）；确实无法继续使用时走 EX-13.27。

### 成功后置条件

- 复跑集合内的每个用例都有确定结论：偶发，或维持失败。
- 复跑集合之外的用例结论与首跑一致。
- `result_path` 的内容等于合并后的最终结果；JSON、验收报告与验收历史中的偶发清单一致。

### 时序图

```mermaid
sequenceDiagram
    actor Caller as 用户/宿主
    participant CLI as openlogos verify
    participant Cfg as 生效配置
    participant Box as 沙箱（首跑同一副本）
    participant Runner as 测试入口/reporter
    participant Gate as 门禁判定
    participant Hist as 验收历史

    Caller->>CLI: Step 1: verify [--format json]
    CLI->>Box: Step 2: 首跑预跑命令组
    Box->>Runner: 执行测试
    Runner-->>CLI: Step 3: 结果文件（含 fail 记录）与命令退出码
    CLI->>CLI: Step 4: 归一化，求复跑集合 R
    CLI->>Cfg: Step 5: 读取 rerun_failed，按 §2.108.3 判断是否复跑
    alt 不复跑
        CLI->>Gate: 按首跑结果判定，rerun.skipped_reason 给出原因
    else 复跑
        CLI->>CLI: Step 6: 保存首跑快照（生效记录及其来源、一致性诊断）
        CLI->>Box: Step 7: 按生效记录来源分派，同一副本内再执行该来源（清空其结果路径，注入 ELIGIBLE_TEST_IDS=分派子集、RERUN=1）
        Box->>Runner: 只执行分派到的用例
        Runner-->>CLI: Step 8: 该来源的复跑采集与退出码
        CLI->>CLI: Step 9: 以快照为底合并：R 外取首跑，R 内取其来源本次采集的记录；保留一致性诊断
        CLI->>CLI: Step 10: 判定偶发 / 维持失败，改判命令组状态
        CLI->>Gate: Step 11: 以合并结果与改判后的命令组状态判定
    end
    Gate-->>CLI: Step 12: 门禁结论
    CLI->>Hist: Step 13: 写入本次记录（flaky_ids）
    CLI-->>Caller: Step 14: 门禁结论、failed_cases、flaky_cases、rerun、警告
```

### 步骤说明

1. **Caller** 执行 `openlogos verify`。
2. **CLI** 按既有流程在沙箱内执行预跑命令组（单阶段、两阶段或按模块的命令组）。
3. **Runner** 写结果文件；**CLI** 记录每个命令组的退出码。
4. **CLI** 读取并归一化结果，求复跑集合 R = 失败用例 ∩ 规格内 UT/ST ∩ 本轮应执行集合。
5. **CLI** 按 §2.108.3 的顺序判断。命中任一不复跑的情形 → 跳到 Step 11，以首跑结果判定。
6. **CLI** 在内存中保存首跑快照：每个用例的生效记录及其来源（首跑逐段采集得到的命令组与阶段），以及首跑应计入一致性检查的诊断（非法行的行号与原因等）。
7. **CLI** 把 R 内每个用例只分派给其生效记录的来源；对每个分派到用例的来源，在首跑的**同一个执行环境**内再执行一次：执行前清空该来源的结果路径，注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`（分派给该来源的子集）与 `OPENLOGOS_VERIFY_RERUN=1`，其余注入变量保持首跑取值。不重新创建沙箱、不重新准备依赖。
8. **Runner** 只执行集合内用例并写结果文件；**CLI** 在执行结束后立即采集该来源的结果路径，记录复跑退出码。
9. **CLI** 以快照为底合并：R 之外的用例取快照；R 之内的用例只看其来源本次复跑采集中的有效记录（出现在采集中即为新记录，不比较 timestamp），没有记录时维持首跑的失败。首跑与复跑中的非法行计入一致性诊断，不因合并消失。
10. **CLI** 对 R 内每个用例判定：新记录为 pass → 偶发；其余 → 维持失败。命令组首跑非零退出、复跑零退出且其 R 子集全部偶发时，改判为通过。
11. **Gate** 以合并后的结果与改判后的命令组状态，按既有优先级判定。
12. 门禁 PASS 且有偶发用例时，`warnings` 增加 `flaky_cases_present`。
13. **CLI** 把合并后的有效记录写回 `result_path`（按原文保留计入诊断的非法行），写验收报告（含「偶发用例」小节）与验收历史（`flaky_ids`）。
14. **CLI** 输出结论；退出码与 `gate.result` 一致。

### 异常与边界

#### EX-13.16：失败用例数超过上限
- **触发条件**：R 的大小超过 `verify.rerun_failed.max_cases`。
- **期望响应**：不复跑，按首跑判定；`rerun.attempted=false`、`skipped_reason="too_many_failures"`，`requested_ids` 仍列出 R。
- **副作用**：无。

#### EX-13.17：复跑后没有新记录或新记录为 skip
- **触发条件**：测试入口不支持按用例收窄、未执行到该用例，或对该用例写了 skip。
- **期望响应**：该用例维持失败，`error` 取首跑的；诊断说明复跑未产生通过结果。不进入跳过分类。
- **副作用**：无。

#### EX-13.18：测试入口回滚了结果账本
- **触发条件**：首跑命令非零退出，结果文件中没有任何 fail 记录（EX-9.1 形态）。
- **期望响应**：不复跑，`skipped_reason="no_failed_cases"`；门禁照旧 `pre_run_failed`。
- **副作用**：无。

#### EX-13.19：复跑命令自身非零退出
- **触发条件**：复跑的命令组非零退出。
- **期望响应**：R 内用例仍按各自的新记录判定（通过的记偶发）；该命令组不改判，维持首跑的失败状态。若此时已无失败用例，门禁按预跑失败一支取 `pre_run_failed`。
- **副作用**：`rerun.commands[]` 记录首跑与复跑退出码。

#### EX-13.20：复跑期间结果文件被清空或覆盖
- **触发条件**：测试入口启动时清空结果文件，复跑后文件只含 R 内用例的记录。
- **期望响应**：R 之外的用例取首跑快照，统计与覆盖度不变，不出现未覆盖；最终写回的 `result_path` 含全部用例。
- **副作用**：无。

#### EX-13.21：复跑写入了 R 之外的记录
- **触发条件**：测试入口没有收窄，复跑时把全部用例又跑了一遍，其中某条首跑通过的用例这次失败。
- **期望响应**：R 之外的记录不采信，该用例仍计为通过；诊断提示测试入口未按集合收窄。
- **副作用**：无。

#### EX-13.22：切片 checkpoint 与模块范围
- **触发条件**：slice-checkpoint 验收，或启用了按模块限定范围。
- **期望响应**：R 先与本轮 eligible / 范围内用例求交；只复跑服务这些用例的命令组；`OPENLOGOS_VERIFY_SLICE_SCOPE`、`OPENLOGOS_VERIFY_MODULES` 保持首跑取值。偶发用例按通过计入 checkpoint 与模块验收报告。
- **副作用**：无。

#### EX-13.23：两阶段命令
- **触发条件**：配置了 `regression_command` 与 `incremental_command`，失败用例来自其中一段或两段。
- **期望响应**：每个失败用例只在其生效记录所在的阶段复跑一次，只采信该阶段本次复跑的采集。两阶段共用 `result_path`、同一 ID 在两段都出现时（例如 regression pass、incremental fail，生效记录为后者），只向 incremental 分派该 ID；regression 不被再执行，其记录不参与该 ID 的复跑判定。
- **副作用**：无。

#### EX-13.24：配置关闭或非法
- **触发条件**：`enabled: false`；或 `rerun_failed` 取值非法。
- **期望响应**：关闭时不复跑，`skipped_reason="disabled"`，其余输出与 0.16.25 一致；非法项按缺省值处理并输出警告 `rerun_config_invalid`。
- **副作用**：无。

#### EX-13.25：不执行预跑的情形
- **触发条件**：环境预检类原因命中；或未配置预跑命令、只读取既有结果；或 `test_change_set_invalid` 命中。
- **期望响应**：不复跑，`skipped_reason` 分别为 `precheck_failed`、`no_command`、`gate_blocked`；门禁结论与引入前一致。
- **副作用**：无。

#### EX-13.26：首跑账本含非法行
- **触发条件**：首跑结果文件中有无法解析或不合法的行（例如末尾一行坏 JSON），同时有失败用例触发复跑；复跑时测试入口清空结果文件并只写复跑记录。
- **期望响应**：首跑的非法行随快照保留到最终门禁。复跑通过的用例照常列为偶发，但门禁按既有优先级为 `result_ledger_inconsistent`，验收报告保留非法行原因，不写 `VERIFY_PASS`；写回的 `result_path` 按原文保留该非法行。
- **副作用**：无。

#### EX-13.27：首跑执行环境无法继续使用
- **触发条件**：首跑使用的沙箱副本在复跑前已不存在、已被重置，或本次占用无法保持。
- **期望响应**：该命令组不复跑，不新建副本、不退回工作区执行；分派给它的用例维持失败，`error` 取首跑的，诊断说明原因；`rerun.commands[]` 中该项保留，`rerun_exit_code=null`、`skipped_reason="sandbox_unavailable"`，`status_after` 取首跑的命令组状态（不强制为 fail）。全部需要复跑的命令组都不可用时 `rerun.attempted=false`、`skipped_reason="sandbox_unavailable"`；门禁按首跑的命令组状态与结果走既有优先级——首跑非零退出时为 `failed_cases`；首跑零退出时进入「预跑命令全部成功」一支，账本有非法行时主原因为 `result_ledger_inconsistent`，否则为 `failed_cases`。
- **副作用**：一次性副本在决策结束后照常删除。

### 追溯

- 需求：AC-VERIFY-RERUN-01～11、13。
- 功能规格：§2.108、§2.104.3。
- 测试：`core-S13-test-cases.md`（UT-S13-180 起、ST-S13-44 起）。

## S13 分层验收：提案级三层集合（layered-verification）

### 场景目标

分层开启的项目上，`openlogos verify` 的提案级验收只对「本提案用例 ∪ 受影响用例 ∪ 主链路用例」给出结论；评估不可用或涉及共享改动时扩大范围，不缩小。规则权威见功能规格 §2.109.2～§2.109.10、§2.109.13～§2.109.14；测试入口约定见 `spec/test-results.md`「分层验收（layered-verification）」。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| Caller | 用户或 RunLogos driver | 发起 verify |
| CLI | `openlogos verify` | 读取配置、计算集合、注入、核对、门禁、报告 |
| Cfg | 生效配置 | `verify.layered`（缺省关闭、上限 50、共享路径清单） |
| MP | 主链路读取 | 测试用例文档主链路小节 → 集合与结构错误 |
| Decl | 受影响场景声明读取 | 提案「受影响场景」段 → 可用性状态 |
| Scope | 按模块限定范围（§2.96） | 提案起点、改动文件集合、范围内模块 |
| Runner | 项目测试入口 + OpenLogos reporter | 按 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 选择并执行 |
| Gate | 门禁判定 | §2.109.10 的原因优先级 |
| Hist | 验收历史 | 记录 `level: "proposal"`、`platform` |

### 前置条件

- 命令已通过用法检查；`verify.layered.enabled` 为 true。
- 结果路径运行锁已获取。

### 成功后置条件

- 验收集合 P 及其三层来源、扩大级别与原因在 JSON 与验收报告中可见。
- 门禁只依据 P 内的结果；P 之外的已定义用例不计未覆盖。
- 验收报告标明级别为提案级。

### 时序图

```mermaid
sequenceDiagram
    actor Caller as 用户/宿主
    participant CLI as openlogos verify
    participant Cfg as 生效配置
    participant MP as 主链路读取
    participant Decl as 声明读取
    participant Scope as 按模块范围
    participant Runner as 测试入口/reporter
    participant Gate as 门禁判定
    participant Hist as 验收历史

    Caller->>CLI: Step 1: verify [--format json]
    CLI->>Cfg: Step 2: 读取 verify.layered
    CLI->>MP: Step 3: 读取主链路小节（只读）
    MP-->>CLI: Step 4: 集合 MP、结构错误、总数
    CLI->>Decl: Step 5: 读取提案「受影响场景」段（只读）
    Decl-->>CLI: Step 6: 可用性状态、已识别场景、共享标志
    CLI->>Scope: Step 7: 提案起点、改动文件、范围内模块（只读）
    Scope-->>CLI: Step 8: 改动文件集合或不可用原因
    CLI->>CLI: Step 9: 应用扩大规则，得到 P、执行集合 E、扩大级别与本次命令组
    CLI->>CLI: Step 10: 环境预检（对本次命令组服务的模块）
    alt 主链路结构错误或超过上限
        CLI->>Gate: Step 11: 执行前判 FAIL（main_path_invalid / main_path_over_limit）
    else 主链路检查通过
        CLI->>Runner: Step 12: 注入 ELIGIBLE_TEST_IDS=E，执行本次命令组
        Runner-->>CLI: Step 13: 结果文件与退出码
        CLI->>CLI: Step 14: 失败复跑（既有）；统计集合外结果行数
        CLI->>Gate: Step 15: 以 E 为已定义集合判定；主链路用例偶发 → main_path_flaky
    end
    Gate-->>CLI: Step 16: 门禁结论
    CLI->>Hist: Step 17: 写入记录（level、platform）
    CLI-->>Caller: Step 18: 结论、layers、警告、提案级报告
```

### 步骤说明

1. **Caller** 执行 `openlogos verify`。
2. **CLI** 读取 `verify.layered`；非法项按缺省值处理并记警告 `layered_config_invalid`。`enabled` 不为 true 时不进入本场景（EX-13.28）。
3. **CLI** 读取全部测试用例文档的主链路小节。Step 3～9 都是只读计算，发生在环境预检之前。
4. **主链路读取** 返回集合 MP、结构错误清单与总数。
5. **CLI** 读取活跃提案的「受影响场景」段；没有活跃提案时直接到 Step 9（扩大到全量）。
6. **声明读取** 返回状态（`usable` / `missing` / `invalid` / `unknown` / `scenario_unknown`），以及不论状态如何都能独立采信的两项：已识别场景与共享标志。
7. **CLI** 取得提案起点与改动文件集合（§2.96 的同一计算，不要求模块范围已启用）。
8. 起点不可用或差异计算失败时返回原因。
9. **CLI** 应用扩大规则（§2.109.7），得到：扩大级别 `none` / `module` / `full` 与原因清单；提案集合 P；本次执行集合 E（final 时等于 P，切片 checkpoint 时为当前 eligible）；本次要执行的命令组（§2.109.8）。
10. **CLI** 对本次命令组服务的模块做环境预检。未通过时按既有预检类原因收尾，不进入后续步骤——因主链路或已识别场景多带出的模块同样被预检，最终不执行的模块不参与预检。
11. 主链路有结构错误，或总数超过 `main_path_max` → 不执行预跑命令、不读取结果文件，直接判 FAIL；`result_source` 为 `"none"`。已合并提案的测试变更集无效时，原因取 `test_change_set_invalid`。
12. **CLI** 在级别为 `none` 或 `module` 时注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`=E，执行本次命令组；final 验收不注入 `OPENLOGOS_VERIFY_SLICE_SCOPE`。
13. **Runner** 按清单选择并执行，写结果文件。
14. **CLI** 照既有规则做失败复跑（复跑集合与 E 求交）；统计属于已定义用例但不在 P 内的结果行数。
15. **Gate** 以 E 为已定义集合判定。MP 中的用例被判为偶发时原因为 `main_path_flaky`。命令组的退出状态照常计入，不因忽略集合外结果行而改变。
16. 集合外结果行数大于 0 时 `warnings` 增加 `layered_runner_not_narrowed`。
17. **CLI** 写验收历史（`level: "proposal"`、`platform`）。
18. **CLI** 写提案级验收报告（含级别与验收范围小节）与提案标记，输出结论；退出码与 `gate.result` 一致。

### 异常与边界

#### EX-13.28：分层未开启
- **触发条件**：`verify.layered.enabled` 未配置或为 false。
- **期望响应**：不读取主链路小节与受影响场景段；验收范围、门禁、报告、退出码与引入前一致；JSON 只多出 `level: "proposal"`，没有 `layers`。
- **副作用**：无。

#### EX-13.29：没有活跃提案
- **触发条件**：分层开启，没有 guard 或没有活跃提案。
- **期望响应**：扩大到全量，原因 `no_active_change`；主链路约束照常检查。
- **副作用**：无。

#### EX-13.30：声明缺失、非法或无法评估
- **触发条件**：声明状态为 `missing`、`invalid` 或 `unknown`。
- **期望响应**：扩大到按模块，原因分别为 `declaration_missing`、`declaration_invalid`、`assessment_unknown`；模块范围未启用或其自身回落时结果为全量，并追加原因 `module_scope_unavailable`。按模块扩大时，声明中已识别的场景与 delta 触及的场景仍保留在集合内（即使不在范围 M 的模块中），其所属模块的命令组一并执行。门禁结论不因扩大改变。
- **副作用**：无。

#### EX-13.31：声明了不存在的场景
- **触发条件**：`scenarios` 中有不存在的场景编号。
- **期望响应**：同 EX-13.30，原因 `scenario_unknown`，点名该编号。声明中其余存在的场景照常计入（已识别场景），结果是「按模块范围 ∪ 已识别场景 ∪ delta 触及场景」，不小于未写错时的集合。
- **副作用**：无。

#### EX-13.32：涉及共享改动

- **触发条件**：改动文件命中 `shared_paths`；或 `logos/logos.config.json`、`logos/logos-project.yaml` 按字段判断为相关变化（功能规格 §2.96.3.1，含无法判断；只有无关字段变化时不命中）；或声明的共享标志为真——只要 `shared_change: true` 可读出即采信，声明其余部分为 `unknown`、未填写或有错时同样成立。
- **期望响应**：扩大到全量，原因 `shared_path_changed`（列出命中的文件，共享验收配置文件写明字段或原因）或 `shared_change_declared`。
- **副作用**：无。

#### EX-13.33：提案起点不可用

- **触发条件**：不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达，或差异计算失败。`baseRef` 不可达与差异计算失败各自包含本地缺少对象且不取回、调用超过时限两种情形（同 EX-10.5）。
- **期望响应**：扩大到全量，原因 `base_ref_unavailable` 并附具体情形；本地缺少对象或超时时写明。扩大后的集合照常执行并判定门禁。
- **副作用**：无。不连接远端，不向本地对象库写入。

#### EX-13.34：delta 触及的场景未在声明中

- **触发条件**：声明没有 S21，且提案 `deltas/` 中属于下列之一：有 S21 的场景文档；或有 S21 的测试用例文档，并且这份文档的用例有变化（新增、修改或删除），或处于按文件名判断的情形（提案未合并、测试变更集无效、无法逐份文档判断，见 EX-13.66、EX-13.67）。
- **期望响应**：S21 计入受影响场景，来源 `delta`；不报错。测试用例文档的 delta 没有改动用例时不计入，见 EX-13.64。
- **副作用**：无。

#### EX-13.35：主链路超过上限
- **触发条件**：MP 的大小大于 `main_path_max`。
- **期望响应**：FAIL `main_path_over_limit`，报告与 JSON 给出上限与实际数量；测试入口未被调用。
- **副作用**：无。

#### EX-13.36：主链路小节结构错误
- **触发条件**：小节列了未定义 ID、人工用例、SMOKE、重复 ID，或同一文档有多个小节。
- **期望响应**：FAIL `main_path_invalid`，逐条给出文档、ID 与错误代码；测试入口未被调用。与 EX-13.35 同时成立时取本条。
- **副作用**：无。

#### EX-13.37：主链路用例偶发
- **触发条件**：MP 中的用例首跑失败、复跑通过。
- **期望响应**：FAIL `main_path_flaky`；该用例在 `flaky_cases` 与 `layers.main_path.flaky_ids` 中；不写 `VERIFY_PASS`；报告提示修复或移出主链路。同一次运行中非主链路用例的偶发照常按 §2.108 处理。
- **副作用**：无。

#### EX-13.38：测试入口没有收窄
- **触发条件**：测试入口忽略清单，执行并上报了全部用例。
- **期望响应**：P 之外的已定义用例的结果不采信、不计入统计、不判 `result_outside_eligible_scope`；`layers.outside_result_count` 大于 0，警告 `layered_runner_not_narrowed`；门禁按执行集合判定。测试入口执行了集合外文件但没有上报时不告警。命令的退出状态是另一份证据：入口因集合外用例失败而非零退出、又没有集合内失败可供复跑改判时，门禁为 `pre_run_failed`；入口零退出时才可能 PASS。
- **副作用**：无。

#### EX-13.39：与按模块限定范围并存
- **触发条件**：分层开启，且模块范围已启用。
- **期望响应**：未扩大时执行「P 中用例所属模块」的命令组（P 含不带模块前缀的文档中的用例时执行全部命令组）；扩大到按模块时执行范围 M 的命令组，加 MP 与已识别场景、delta 触及场景所属模块的命令组；环境预检针对同一组命令组服务的模块；`data.scope` 照旧输出。
- **副作用**：无。

#### EX-13.40：提案尚未合并规格
- **触发条件**：活跃提案没有 `SPEC_MERGED`。
- **期望响应**：本提案用例为空集；其余两层照常。
- **副作用**：无。

#### EX-13.54：切片 checkpoint 的执行集合
- **触发条件**：分层开启的 slice-checkpoint（`baseline` 范围）。
- **期望响应**：注入的清单、已定义集合与复跑集合都取当前 eligible（提案集合 P 的子集，不含 pending）；`layers.total` 为 P，`layers.execution` 为当前 eligible。pending 用例没有结果是正常的；pending 用例被提前上报时照既有规则判 `result_outside_eligible_scope`；P 之外的已定义用例被上报时只计入 `outside_result_count`。`owned` 范围的 checkpoint 不适用最后一条：当前 eligible 之外的任何已定义用例被上报都判 `result_outside_eligible_scope`。
- **副作用**：无。

#### EX-13.55：多带出的模块缺少环境条件
- **触发条件**：模块范围 M 只有 `backend`，主链路用例在 `core`，`core` 声明了独有的环境要求且未满足。
- **期望响应**：环境预检覆盖 `core`，判 `verify_env_not_ready`；任何命令组都未执行。
- **副作用**：无。

#### EX-13.41：配置非法
- **触发条件**：`layered` 不是对象，或其字段取值非法。
- **期望响应**：非法项按缺省值处理（`enabled` 非法即视为未开启），警告 `layered_config_invalid` 指出字段。
- **副作用**：无。

### 追溯

- 需求：AC-VERIFY-TIER-01～13、AC-VERIFY-TIER-19、AC-VERIFY-TIER-20。
- 功能规格：§2.109.2～§2.109.10、§2.109.13、§2.109.14。
- 测试：`core-S13-test-cases.md`（UT-S13-217 起、ST-S13-48 起）。

## S13 发布级全量验收（layered-verification）

### 场景目标

在确定的提交上实际执行全量并留下与提交号绑定的结论；任何时候都能查询某个提交在当前平台上是否有有效的发布级结论。规则权威见功能规格 §2.109.11、§2.109.12。全量的调度、执行机与发布门不在本场景内。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| Caller | 用户、执行机或宿主 | 发起发布级验收或查询 |
| CLI | `openlogos verify --release` | 前置检查、固定提交号、全量执行、收尾复核、报告 |
| Git | git | 提交号与工作区状态 |
| Runner | 项目测试入口 + OpenLogos reporter | 执行全量 |
| Gate | 门禁判定 | 既有全量判据，加 `release_commit_changed` |
| Hist | 验收历史 | 记录 `level: "release"`、提交号、平台 |

### 前置条件

- 项目已初始化。发布级验收不要求、也不读取活跃提案。

### 成功后置条件

- 验收历史有一条 `level: "release"` 的记录，`commit.head` 为执行前固定的提交号。
- 发布级报告写在 `logos/resources/verify/release/acceptance-report.md`。
- 提案目录中的任何标记与提案级验收报告都没有被改动。

### 时序图

```mermaid
sequenceDiagram
    actor Caller as 用户/执行机
    participant CLI as openlogos verify --release
    participant Git as git
    participant Runner as 测试入口/reporter
    participant Gate as 门禁判定
    participant Hist as 验收历史

    Caller->>CLI: Step 1: verify --release [--format json]
    CLI->>Git: Step 2: 是否 git 仓库、工作区是否干净
    CLI->>CLI: Step 3: 是否配置了可执行的测试命令
    alt 任一前置条件不满足
        CLI-->>Caller: Step 4: 错误信封，退出码 2（不执行、不写历史）
    else 前置条件满足
        CLI->>Git: Step 5: 固定 HEAD 的完整提交号 R
        CLI->>CLI: Step 6: 环境预检（既有）
        CLI->>Runner: Step 7: 执行全部命令组（不注入 ELIGIBLE / SLICE_SCOPE）
        Runner-->>CLI: Step 8: 结果文件与退出码
        CLI->>CLI: Step 9: 失败复跑与偶发判定（既有）
        CLI->>Git: Step 10: 收尾复核 HEAD 与工作区
        CLI->>Gate: Step 11: 全量判定；HEAD≠R 或工作区不干净 → release_commit_changed
        Gate-->>CLI: Step 12: 门禁结论
        CLI->>Hist: Step 13: 写入记录（level=release、commit.head=R、platform）
        CLI-->>Caller: Step 14: 结论与发布级报告
    end
    Caller->>CLI: Step 15: verify --release --check [--commit <sha>]
    CLI->>Hist: Step 16: 取目标提交与当前平台下最近一次有结论的发布级运行
    CLI-->>Caller: Step 17: valid 与原因；退出码 0 / 1
```

### 步骤说明

1. **Caller** 执行 `openlogos verify --release`。
2. **CLI** 检查项目是 git 仓库、HEAD 可解析；检查工作区干净（lifecycle 路径之外没有任何未提交或未跟踪的条目）。
3. **CLI** 检查配置了可执行的测试命令。
4. 任一不满足：`RELEASE_VERIFY_NOT_GIT` / `RELEASE_VERIFY_DIRTY` / `RELEASE_VERIFY_NO_COMMAND`，退出码 2。不获取运行锁、不截断结果文件、不写历史。
5. **CLI** 解析并固定当前 HEAD 的完整提交号 R。
6. **CLI** 做环境预检（项目级与全部模块的要求）。未通过时按既有预检类原因判 FAIL，`result_source` 为 `"none"`——这次运行不是发布级结论。
7. **CLI** 执行全部命令组（命令组选择等同 `--all`）；清除并不注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`、`OPENLOGOS_VERIFY_SLICE_SCOPE`。
8. **Runner** 执行全量并写结果文件。
9. **CLI** 照既有规则做失败复跑与偶发判定；对全部自动化用例严格判定跳过（只接受带平台原因的跳过）。
10. **CLI** 再次读取 HEAD 与工作区状态。
11. **Gate** 以全部不带 `[manual]` 的 UT/ST 为已定义集合判定。HEAD 不等于 R 或工作区不干净时，原因为 `release_commit_changed`，优先于其他原因。
12. 得到门禁结论。
13. **CLI** 写验收历史：`level: "release"`、`commit: { head: R, dirty: false }`、`platform`、`proposal: null`、`raw_location: "none"`。
14. **CLI** 写发布级报告，输出结论；不写任何提案标记，不改写提案级验收报告与模块验收报告，不执行 smoke 覆盖预检。
15. **Caller** 执行 `openlogos verify --release --check`（只读，不要求工作区干净）。
16. **CLI** 解析目标提交（`--commit` 或当前 HEAD），在验收历史中取「目标提交 + 当前平台」下最近一次有结论的发布级运行。
17. **CLI** 输出 `valid`、`reason` 与该运行；`valid` 为 true 时退出码 0，否则 1。

### 异常与边界

#### EX-13.42：工作区不干净
- **触发条件**：有未提交的改动或未跟踪文件（lifecycle 路径除外）。
- **期望响应**：`RELEASE_VERIFY_DIRTY`，`details.paths` 列出至多 20 条；不执行任何命令。
- **副作用**：无。

#### EX-13.43：不是 git 仓库
- **触发条件**：项目不在 git 仓库内，或 HEAD 无法解析（尚无提交）。
- **期望响应**：`RELEASE_VERIFY_NOT_GIT`；不执行任何命令。
- **副作用**：无。

#### EX-13.44：没有测试命令但有旧的全绿结果
- **触发条件**：未配置任何测试命令，`result_path` 上有一份完整且全部通过的结果文件。
- **期望响应**：`RELEASE_VERIFY_NO_COMMAND`；结果文件不被读取、不被改动；随后的 `--check` 不因它给出有效结论。
- **副作用**：无。

#### EX-13.45：运行期间提交变化
- **触发条件**：在提交 A 上启动，收尾时 HEAD 已是提交 B（或工作区出现未提交改动）。
- **期望响应**：FAIL `release_commit_changed`；历史记录的提交号是 A；`--check --commit B` 不命中这次运行。
- **副作用**：无。

#### EX-13.46：存在活跃提案
- **触发条件**：仓库里有活跃提案及其标记。
- **期望响应**：发布级验收照常执行全量；`VERIFY_PASS`、`VERIFY_FAIL`、切片 checkpoint、循环账本、提案完整记录目录、提案级验收报告都保持原样。
- **副作用**：`result_path` 被本次全量结果覆盖。

#### EX-13.47：分层开启或模块范围启用
- **触发条件**：`verify.layered.enabled` 为 true，或项目启用了按模块限定范围。
- **期望响应**：发布级验收仍为全量，不计算三层集合与模块范围，不检查主链路约束。
- **副作用**：无。

#### EX-13.56：全量入口只上报跳过
- **触发条件**：测试入口正常退出，为用例写了没有平台原因的 skip（极端情形是每条用例都是无理由 skip）。
- **期望响应**：发布级对全部自动化用例严格判定跳过：这些用例列入 `tier_mismatch_cases`，门禁 FAIL，原因 `case_tier_mismatch`；随后的 `--check` 返回 `latest_failed`。带平台原因的跳过（`platform-unavailable` 加非空说明）被接受并列入 `platform_skipped_cases`，其余用例通过时门禁 PASS。
- **副作用**：无。

#### EX-13.48：同一提交先通过后失败
- **触发条件**：同一提交、同一平台上先后两次有结论的发布级运行，先 PASS 后 FAIL。
- **期望响应**：`--check` 返回 `valid: false`、`reason: "latest_failed"`，退出码 1。先 FAIL 后 PASS 时 `valid: true`，退出码 0。
- **副作用**：无。

#### EX-13.49：环境预检未通过的运行
- **触发条件**：某次发布级运行因环境预检类原因判 FAIL（`result_source: "none"`）。
- **期望响应**：它不是结论：此前同一提交的 PASS 仍然有效；此前没有结论时 `--check` 返回 `no_conclusive_run`。
- **副作用**：无。

#### EX-13.50：只有其他提交或其他平台的结论
- **触发条件**：目标提交在当前平台没有结论。
- **期望响应**：其他平台有该提交的结论 → `other_platform_only`；只有其他提交的结论 → `other_commit_only`；什么都没有 → `no_conclusive_run`。退出码 1。
- **副作用**：无。

#### EX-13.51：`--commit` 无法解析
- **触发条件**：`--commit` 的值不是当前仓库中的提交。
- **期望响应**：`RELEASE_CHECK_COMMIT_INVALID`，退出码 2。
- **副作用**：无。

#### EX-13.52：结果路径配置落在发布级报告路径上
- **触发条件**：`result_path` 等配置为 `logos/resources/verify/release/acceptance-report.md`。
- **期望响应**：按既有报告保留路径规则改写到默认路径并提示；发布级报告不被结果内容覆盖。
- **副作用**：无。

#### EX-13.53：存在名为 `release` 的模块
- **触发条件**：多模块项目有模块 `release`，其模块验收报告为 `logos/resources/verify/release-acceptance-report.md`。
- **期望响应**：发布级报告在 `release/` 子目录，与模块验收报告是两个文件，互不覆盖；模块完成判定不受影响。
- **副作用**：无。

### 追溯

- 需求：AC-VERIFY-TIER-14～19。
- 功能规格：§2.109.11～§2.109.14、§2.104.3。
- 测试：`core-S13-test-cases.md`（UT-S13-217 起、ST-S13-48 起）。

## S13 共享验收配置按字段判断（verify-scope-fields-and-slice-module）

> 来源变更：verify-scope-fields-and-slice-module（openlogos #4）。规则权威见功能规格 §2.96.3.1；本节细化「S13 按模块限定范围的 verify」Step 8c 与「S13 分层验收：提案级三层集合」的共享改动判定，两处共用同一判断。

### 场景目标

提案期间 `logos/logos.config.json` 或 `logos/logos-project.yaml` 有变化时，verify 只在与验收相关的字段变了、或无法判断时才回落全量，并说明是哪个文件的哪些字段；合并规格写入的资源索引、宿主写回的运行偏好不再触发全量。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| CLI | `openlogos verify` | 发起范围计算，输出 `scope` 或 `layers` |
| Scope | 范围计算 | 按模块限定范围（§2.96.3）或分层验收的扩大规则（§2.109.7） |
| Cmp | 共享配置字段比较 | 取两侧原文、严格解析、比较顶层字段 |
| Git | git | 提供提案起点提交中的文件内容 |
| FS | 工作区文件 | 提供当前文件内容 |

### 前置条件

- 相应范围机制已启用：按模块限定范围经 §2.96.2 判定为启用，或分层验收已开启且存在活跃提案、提案起点可用。
- 改动文件集合（`baseRef` → 工作区）已算出。

### 成功后置条件

- 每个共享验收配置文件得到「相关变化」「无关变化」或「未改动」之一。
- 有相关变化时回落（或扩大到）全量，原因的 `detail` 写明文件与字段；否则范围照常计算，这两个文件不参与后续分类。

### 时序图

```mermaid
sequenceDiagram
    participant CLI as openlogos verify
    participant Scope as 范围计算
    participant Cmp as 共享配置字段比较
    participant Git as git
    participant FS as 工作区文件

    CLI->>Scope: Step 1: 计算本次验收范围
    Scope->>Scope: Step 2: 确认机制已启用，取改动文件集合
    Scope->>Cmp: Step 3: 对改动集合中的共享验收配置文件逐个判断
    Cmp->>Git: Step 4: 读取 baseRef 提交中该文件的内容（项目根相对路径）
    Git-->>Cmp: Step 5: 原文，或不存在 / 读取失败
    Cmp->>FS: Step 6: 读取工作区中该文件的内容
    FS-->>Cmp: Step 7: 原文，或不存在 / 读取失败
    Cmp->>Cmp: Step 8: 两侧严格解析并比较顶层字段
    Cmp-->>Scope: Step 9: 相关变化（字段或原因）/ 无关变化
    Scope-->>CLI: Step 10: 回落或扩大到全量（写明文件与字段），或照常计算范围
```

### 步骤说明

1. **verify** 请求范围计算（Step 1）。
2. **范围计算** 确认相应机制已启用并取得改动文件集合（Step 2）。起点不可用、差异计算失败等既有回落条件在本步按既有规则给出原因并结束，不进入后续步骤。某个机制未启用时，该机制不进入本场景、入口行为与引入前相同，另一个已启用的机制照常进入（EX-13.61）。
3. **范围计算** 把改动集合中属于共享验收配置的文件交给字段比较（Step 3）；流程产物豁免先于本步。分层验收中，被 `shared_paths` 显式列出的文件不交给字段比较，直接按路径命中（EX-13.62）。
4. **字段比较** 从 git 读取提案起点提交中该文件的内容（Step 4、5）。项目根在 git 仓库子目录时按项目根相对路径读取。
5. **字段比较** 读取工作区中该文件的内容（Step 6、7）。
6. **字段比较** 对两侧原文严格解析；都通过且顶层都是对象时，取顶层键的并集逐个比较取值（Step 8）：对象不看键顺序，数组看元素顺序，标量按解析后的值。
7. **字段比较** 返回结论（Step 9）：变化的键中有相关字段或未列出的字段，或任一侧无法判断 → 相关变化，并带上字段名或原因；否则 → 无关变化。
8. **范围计算** 汇总（Step 10）：任一文件为相关变化 → 按模块限定范围回落全量（`shared_config_changed`），分层验收扩大到全量（`shared_path_changed`）；都是无关变化 → 这两个文件不参与后续分类，范围照常计算。

### 异常与边界

#### EX-13.57：只有无关字段变化
- **触发条件**：变化的顶层键全部在无关字段清单中（如 `resource_index`、`scenarios`、`driver`、`description`）。
- **期望响应**：不回落、不扩大；按模块限定范围下该文件不进入规格前缀与 `paths` 归属，不会被判 `unmapped_file`。
- **副作用**：无。

#### EX-13.58：未列出的字段变化
- **触发条件**：变化的顶层键中有清单两列都没有列出的键（如 `documents`、`flow`，或今后新增的字段）。
- **期望响应**：按相关变化处理，`detail` 列出该键。
- **副作用**：无。

#### EX-13.59：只调整写法
- **触发条件**：相关字段的键顺序、空白、注释或引号写法变了，解析后的取值相同。
- **期望响应**：不算变化。数组元素顺序变化算变化。
- **副作用**：无。

#### EX-13.60：进入比较后无法判断
- **触发条件**：任一侧原文不存在、读取失败、不能严格解析或顶层不是对象。包括：提案起点中没有该文件；提案起点中的内容损坏而工作区有效；工作区 `logos-project.yaml` 有语法错误（如重复顶层键）但恢复解析仍得到多个声明了 `paths` 的模块，模块范围照常启用；模块范围已启用而工作区 `logos.config.json` 损坏；分层已开启而工作区 `logos-project.yaml` 损坏。
- **期望响应**：按整文件变化处理，回落或扩大到全量；`detail` 写 `<路径>（提案起点中的内容<原因>）` 或 `<路径>（工作区中的内容<原因>）`。恢复解析的结果只用于判断模块范围是否启用，不用于字段比较。
- **副作用**：无。

#### EX-13.61：配置文件没有被比较
- **触发条件**：下列之一——
  1. 工作区没有 `logos/logos.config.json`；
  2. 工作区 `logos/logos.config.json` 无法解析（分层按未开启）；
  3. 工作区 `logos/logos-project.yaml` 缺失或解析不出模块（模块范围未启用）；
  4. 机制已启用，但没有取得改动文件集合：没有活跃提案、guard 缺 `baseRef`、`baseRef` 不可达、不是 git 仓库、差异计算失败、`paths` 非法；
  5. 已取得改动文件集合，但集合不包含该配置文件（两侧都没有，或两侧相同）。
- **期望响应**：字段比较的唯一触发条件是「该机制已取得改动文件集合，且集合包含该配置文件」（功能规格 §2.96.3.1）。条件不成立时该文件不被比较、不贡献任何原因或明细，其余照旧：
  1. 以 `PROJECT_NOT_INITIALIZED` 退出。
  2. 不输出 `layers`；模块范围是否启用只看 `logos-project.yaml`，已启用且满足触发条件时照常按 EX-13.60 回落并点名该文件。
  3. 不输出 `scope`；分层是否开启只看 `logos.config.json`，已开启且满足触发条件时照常按 EX-13.60 扩大并点名该文件。
  4. 按既有规则给出各自的原因（模块范围为 `base_ref_missing` 等，分层为 `base_ref_unavailable` 等），不读取两个文件的内容。例：多模块项目工作区 `logos.config.json` 损坏且 guard 缺 `baseRef` → `scope.fallback_reason.code` 为 `base_ref_missing`。
  5. 同一机制按其他规则给出的原因照常保留，只是 `detail` 中没有该配置文件。例：分层已开启，两侧都没有 `logos/logos-project.yaml`，`logos/logos.config.json` 两侧相同，提案只改了 `package-lock.json` → 扩大到全量，`shared_path_changed` 的 `detail` 含 `package-lock.json`，不含这两个配置文件。
- **副作用**：无。

#### EX-13.62：`shared_paths` 显式列出共享验收配置文件
- **触发条件**：分层验收已开启，`verify.layered.shared_paths` 的某个 glob 命中 `logos/logos.config.json` 或 `logos/logos-project.yaml`，且该文件在改动集合中。
- **期望响应**：该文件按路径命中处理，任何差异都扩大到全量，`detail` 只写路径。按模块限定范围不读取 `shared_paths`，仍按字段判断。
- **副作用**：无。

#### EX-13.63：两个文件同时相关变化
- **触发条件**：两个文件都判为相关变化。
- **期望响应**：一个原因，`detail` 用 `、` 连接两个文件，`logos/logos.config.json` 在前；每个文件内的字段按字典序。
- **副作用**：无。

### 追溯

- 需求：AC-VERIFY-FIELD-01～07。
- 功能规格：§2.96.3、§2.96.3.1、§2.109.2、§2.109.7。
- 测试：`core-S13-test-cases.md`「S13 共享验收配置按字段判断测试」（UT-S13-275～293、ST-S13-52～54）。

## S13 测试用例文档按用例变化判断 delta 触及（fix-delta-touched-by-case-change）

> 来源变更：fix-delta-touched-by-case-change（决策 C01）。规则权威见功能规格 §2.109.5；本节细化「S13 分层验收：提案级三层集合」中计算受影响场景的一步，其余步骤不变。

### 场景目标

分层验收开启的项目上，提案的 delta 改了测试用例文档时，verify 逐份文档确认其中的用例有没有变化：有变化才把对应场景计入受影响场景。只调整「主链路用例」小节、覆盖说明、追溯表的提案，不再把这些场景的全部用例并入提案级验收集合；删除用例、把用例移到别的文档时，原场景照常并入。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| CLI | `openlogos verify` | 发起提案级验收集合的计算，输出 `layers` |
| Layer | 分层验收的集合计算 | 计算受影响场景集合 AS 与三层合集（§2.109.5、§2.109.6） |
| Touch | delta 触及判断 | 对提案 `deltas/` 下的场景文档与测试用例文档给出被触及的场景 |
| Marker | `SPEC_MERGED` | 提供测试变更集的状态与合并基线（逐目标的合并前内容证据、合并后 sha256） |
| Git | git 对象库 | 按合并基线记录的 blob 读回合并前内容 |
| Compare | 用例行比较 | 构建测试变更集使用的同一套比较，本场景中每次只送入一份文档 |

### 前置条件

- `verify.layered.enabled: true`，存在活跃提案。
- 提案 `deltas/test/` 下至少有一份 `<module>-SXX-test-cases.md`。

### 成功后置条件

- 受影响场景集合中，来源 `delta` 的场景恰为：有场景文档 delta 的场景，加上测试用例文档的用例有变化（或按文件名判断）的场景。
- `layers.affected.scenarios` 的结构与来源取值不变；不读取、不改写任何提案产物。

### 时序图

```mermaid
sequenceDiagram
    participant CLI as openlogos verify
    participant Layer as 集合计算
    participant Touch as delta 触及判断
    participant Marker as SPEC_MERGED
    participant Git as git 对象库
    participant Compare as 用例行比较

    CLI->>Layer: Step 1: 计算提案级验收集合
    Layer->>Touch: Step 2: 请求本提案 delta 触及的场景
    Touch->>Touch: Step 3: 场景文档 delta 按文件名记为触及
    Touch->>Marker: Step 4: 读取测试变更集状态与合并基线
    Marker-->>Touch: Step 5: 状态（未合并 / 有效 / 无效）与基线（可能没有）
    alt 未合并或变更集无效
        Touch->>Touch: Step 6: 每份测试用例文档按文件名记为触及
    else 已合并且变更集有效
        loop 每一份测试用例文档 delta
            Touch->>Marker: Step 7: 取该文档在基线中的目标记录
            Touch->>Git: Step 8: 按记录读回合并前内容并复核 sha256
            Git-->>Touch: Step 9: 合并前内容，或读取失败
            Touch->>Touch: Step 10: 读取工作区当前内容并与基线的合并后 sha256 核对
            alt 任一步无法得到可信内容
                Touch->>Touch: Step 11: 该文档按文件名记为触及
            else 两侧内容可信
                Touch->>Compare: Step 12: 只送入这一份文档的前后内容
                Compare-->>Touch: Step 13: 新增、修改、删除的用例
                Touch->>Touch: Step 14: 有任何一条即记为触及，否则不记
            end
        end
    end
    Touch-->>Layer: Step 15: 被触及的场景集合
    Layer-->>CLI: Step 16: 受影响场景（声明 ∪ delta 触及）与三层合集
```

### 步骤说明

1. **CLI** 进入分层验收的集合计算（Step 1），这是「S13 分层验收：提案级三层集合」中计算受影响场景的一步。
2. **集合计算** 向触及判断请求本提案 delta 触及的场景（Step 2）。
3. **触及判断** 先处理场景文档：`deltas/prd/3-technical-plan/2-scenario-implementation/` 下文件名含 `-SXX-` 的文件，SXX 直接记为触及（Step 3）。
4. **触及判断** 读取 `SPEC_MERGED`：测试变更集的状态（与跳过分类同一读取结果）和合并基线（Step 4、5）。
5. 提案未合并、或测试变更集无效时，`deltas/test/` 下每一份 `<module>-SXX-test-cases.md` 都按文件名记为触及（Step 6），不进入后续步骤（EX-13.67）。
6. 已合并且变更集有效时，对每一份测试用例文档 delta：
   - 取它对应的合并目标在合并基线中的记录（Step 7）；记录为新建（`CREATE`）时合并前内容为空；
   - 按记录的 blob 从 git 对象库读回合并前内容，并以记录的 sha256 复核（Step 8、9）；
   - 读取工作区当前文件，并与记录的合并后 sha256 核对（Step 10）。
7. 任一步得不到可信内容时，这份文档按文件名记为触及（Step 11，EX-13.66）；其他文档继续判断。
8. 两侧内容可信时，把这一份文档的前后内容单独送入用例行比较（Step 12、13）。结果中有新增、修改或删除的用例，即记为触及；一条都没有则不记（Step 14，EX-13.64）。
9. **触及判断** 返回被触及的场景集合（Step 15）；**集合计算** 与声明中的已识别场景取并集，按既有规则得到受影响用例与三层合集（Step 16）。

### 异常与边界

#### EX-13.64：测试用例文档的 delta 没有改动用例
- **触发条件**：提案已合并且测试变更集有效；S21 的测试用例文档可以逐份判断（Step 7～10 都得到可信内容，Step 12、13 的比较成功完成）；这份文档的 delta 只改了「主链路用例」小节、覆盖说明、追溯表、导言等不属于任何用例的内容，比较结果中没有新增、修改或删除的用例；没有 S21 的场景文档 delta。同样的 delta 在无法逐份判断时不属于本条，按 EX-13.66 处理（按文件名记为触及）；提案未合并或测试变更集无效时按 EX-13.67 处理。
- **期望响应**：S21 没有 `delta` 来源。声明了 S21 时照常计入，来源只有 `declared`。新列入「主链路用例」小节的用例作为主链路用例在提案集合内。不输出任何额外字段或提示。
  - S21 的其余用例是否执行由集合的其他规则决定：声明可用、没有任何扩大、这些用例也不属于本提案用例或主链路用例时，它们不在提案集合内；触发扩大规则时（如声明 `shared_change: true` 扩大到全量，EX-13.32）照常进入集合并执行，此时 S21 仍然没有 `delta` 来源。
- **副作用**：无。

#### EX-13.65：删除用例与跨文档移动用例
- **触发条件**：提案已合并且测试变更集有效；① 只从 S21 的文档删除一条用例（编号可以不含场景号，如 `UT-JSON-09`）；② 把一条用例从 S21 的文档原样移到 S22 的文档，编号不变。
- **期望响应**：① S21 计入，来源 `delta`；② S21 与 S22 都计入，来源 `delta`。判断不依赖提案汇总的 `changed_test_ids` / `removed_test_ids`，也不依赖编号中的场景号。
- **副作用**：无。

#### EX-13.66：无法逐份文档判断
- **触发条件**：提案已合并且测试变更集有效，但对某一份测试用例文档：`SPEC_MERGED` 中没有合法的合并基线；基线中找不到该文档对应的目标；合并前内容读不回或 sha256 复核不过；工作区当前文件不存在，或其 sha256 与基线记录的合并后 sha256 不一致；用例行比较报错。
- **期望响应**：这份文档按文件名记为触及，来源 `delta`；同一提案中其他可以判断的文档照常按用例变化判断。不报错，不新增原因代码。
- **副作用**：无；不向 git 对象库写入。

#### EX-13.67：提案未合并或测试变更集无效
- **触发条件**：活跃提案没有 `SPEC_MERGED`；或已有 `SPEC_MERGED` 但测试变更集无效。
- **期望响应**：范围计算把 `deltas/test/` 下每一份 `<module>-SXX-test-cases.md` 都按文件名记为触及。命令对外的响应沿用既有出口：
  - 未合并：输出中这些场景来源 `delta`，本提案用例为空（EX-13.40）。
  - 变更集无效、不是多切片提案：输出中这些场景来源 `delta`；门禁以 `test_change_set_invalid` 判 FAIL（EX-13.14）。本轮没有结果账本或没有用例定义时，既有的早退出口不输出 `layers`，同样不变。
  - 变更集无效、是多切片提案：切片清单暂停出口先行返回——`reason="test-slice-manifest-invalid"`、`human_action_required=true`、退出码 2，输出中没有 `gate` 与 `layers`。本场景不改变这一提前返回的优先级。
- **副作用**：无。多切片提案的暂停出口保持零推进：不启动测试入口，不写入、不推进门禁、循环计数、checkpoint 与验收标记。

#### EX-13.68：同一场景既有场景文档 delta 又有没改用例的测试用例文档 delta
- **触发条件**：提案 `deltas/` 中同时有 S21 的场景文档和 S21 的测试用例文档，后者没有改动用例。
- **期望响应**：S21 因场景文档计入，来源 `delta`。
- **副作用**：无。

#### EX-13.69：同一提案中的文档互不影响
- **触发条件**：同一个已合并提案改了两份测试用例文档，S21 的只改「主链路用例」小节，S22 的既改小节又修改了一条用例；声明只有 S22。
- **期望响应**：S22 计入，来源 `declared` 与 `delta`；S21 不带 `delta` 来源、不计入。S21 新列入的主链路用例在提案集合内并被执行。
- **副作用**：无。

### 追溯

- 需求：AC-VERIFY-TIER-07（修改）、AC-VERIFY-TIER-23～AC-VERIFY-TIER-25。
- 功能规格：§2.109.5、§2.109.15。
- 测试：`core-S13-test-cases.md`（UT-S13-294～UT-S13-308、ST-S13-55、ST-S13-56；多切片提案的暂停出口另见 `core-S32-test-cases.md` 的 UT-S32-48、ST-S32-16）。

## S13 验收期间的 git 调用只读本地（verify-git-local-only）

> 来源变更：verify-git-local-only（Team 需求池 openlogos #8）。规则权威见功能规格 §2.111；本节细化「S13 按模块限定范围的 verify」「S13 分层验收：提案级三层集合」「S13 发布级全量验收」中由 verify 发起的 git 调用，各场景的其余步骤不变。

### 场景目标

`openlogos verify` 自己启动的只读 git 调用不连接远端、不向本地对象库写入、不弹出提示，并且有时限。本地读不到所需对象或调用超时的时候，按失败的那一次调用落入既有的结果，验收照常完成。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| CLI | `openlogos verify` | 提案级验收、发布级验收或发布查询 |
| Scope | 范围计算 | 按模块限定范围（§2.96.3）与分层验收的扩大规则（§2.109.7）共用的提案起点与改动文件判定 |
| Runner | 只读 git 执行入口 | 为每个 git 子进程施加三项约束（§2.111.2） |
| Git | git 子进程 | 只读本地对象库 |
| Remote | 远端仓库 | 可以按需提供对象；本场景中不应收到任何请求 |
| Gate | 门禁 | 按最终验收集合的实际结果判定 |

### 前置条件

- 项目是 git 仓库，存在活跃提案（发布查询与发布级验收不要求活跃提案）。
- 按模块限定范围已启用，或分层验收已开启，或执行的是发布级验收 / 发布查询。

### 成功后置条件

- 远端没有收到请求；本地对象库没有新增对象。
- 验收给出结论：能读到所需对象时与引入前相同；读不到或超时时落入既有的回落、扩大或拒绝。
- 没有任何调用等待超过其时限。

### 时序图

```mermaid
sequenceDiagram
    participant CLI as openlogos verify
    participant Scope as 范围计算
    participant Runner as 只读 git 执行入口
    participant Git as git 子进程
    participant Remote as 远端仓库
    participant Gate as 门禁

    CLI->>Scope: Step 1: 计算验收范围
    Scope->>Runner: Step 2: 检查提案起点提交
    Runner->>Git: Step 3: 启动子进程（禁止传输、禁用取回、不弹提示、计时）
    Git-->>Runner: Step 4: 存在 / 本地不存在 / 超时被终止
    Note over Git,Remote: 任何情况下都不向 Remote 建立传输
    alt 起点提交不可达（本地不存在或超时）
        Runner-->>Scope: Step 5: 失败及原因
        Scope-->>CLI: Step 6: 起点不可达，回落或扩大到全量；不执行差异计算
    else 起点提交存在
        Scope->>Runner: Step 7: 收集改动文件（差异计算、列出未跟踪文件）
        Runner->>Git: Step 8: 启动子进程（同样的约束）
        Git-->>Runner: Step 9: 改动文件 / 读不到文件内容 / 超时被终止
        alt 收集失败
            Runner-->>Scope: Step 10: 失败及原因
            Scope-->>CLI: Step 11: 差异计算失败，回落或扩大到全量
        else 收集成功
            Scope->>Runner: Step 12: 需要时读取起点中的共享验收配置内容、合并前内容
            Runner-->>Scope: Step 13: 内容，或读不到（按各自既有规则处理）
            Scope-->>CLI: Step 14: 验收范围与原因
        end
    end
    CLI->>CLI: Step 15: 执行验收集合内的用例
    CLI->>Gate: Step 16: 按实际结果判定门禁
    CLI->>Runner: Step 17: 提案级：读取提交号与工作区状态，交给验收历史
```

### 步骤说明

1. **CLI** 发起范围计算（Step 1）。
2. **范围计算** 经 **只读 git 执行入口** 检查提案起点提交是否存在（Step 2～4）。执行入口为子进程置空传输协议白名单、设置禁用按需取回的开关、禁止终端提示，并开始计时。
3. 起点提交本地不存在、或这次调用超过时限时，范围计算判为起点不可达（Step 5、6）：按模块限定范围回落全量（`base_ref_unreachable`），分层验收扩大到全量（`base_ref_unavailable`）；**不再执行差异计算**（EX-13.71、EX-13.73）。
4. 起点提交存在时，收集改动文件（Step 7～9）：差异计算与列出未跟踪文件，各自是一次受约束的调用。
5. 差异计算读不到所需的文件内容、或某次调用超过时限时，判为差异计算失败（Step 10、11）：按模块限定范围回落全量（`diff_failed`），分层验收扩大到全量（`base_ref_unavailable`）（EX-13.70、EX-13.74）。
6. 收集成功后，范围计算按需读取提案起点中的共享验收配置文件内容、合并基线记录的合并前内容（Step 12、13），读不到时按各自既有规则处理（EX-13.75）。
7. **CLI** 执行验收集合内的用例（Step 15），**门禁** 按实际结果判定（Step 16）：回落或扩大本身不判 FAIL（EX-13.76）。
8. 提案级验收中，**CLI** 经同一个执行入口读取提交号与工作区状态，把快照交给验收历史（Step 17）；`openlogos smoke` 的历史记录不走这条路径（EX-13.79）。发布级验收不执行这一步：历史记录归属于运行开始时前置检查固定的提交 A；收尾照既有发布门禁复核 HEAD 与工作区（提交变化或工作区有改动都判 `release_commit_changed`，EX-13.45）。前置检查与收尾复核的 git 调用经同一个执行入口，提交归属与门禁都不变（EX-13.80）。
9. 发布查询只执行其中解析提交的一步：`--commit` 指定的提交本地解析不出时照旧拒绝（EX-13.72）。

### 异常与边界

#### EX-13.70：差异计算读不到文件内容
- **触发条件**：本地有提案起点的提交，但缺少差异计算要读的文件内容；远端可以按需提供。
- **期望响应**：不取回。按模块限定范围回落全量，`fallback_reason.code="diff_failed"`；分层验收扩大到全量，原因 `base_ref_unavailable`；`detail` 写明本地缺少对象、验收不从远端取回。
- **副作用**：无。远端没有收到请求，本地对象库没有新增对象。

#### EX-13.71：提案起点的提交对象本地不存在
- **触发条件**：guard 的 `baseRef` 指向的提交对象本地不存在；远端可以提供。
- **期望响应**：不取回。按模块限定范围回落全量，`fallback_reason.code="base_ref_unreachable"`；分层验收扩大到全量，原因 `base_ref_unavailable`。不执行差异计算。
- **副作用**：无。

#### EX-13.72：发布查询指定的提交本地不存在
- **触发条件**：`openlogos verify --release --check --commit <sha>`，该提交本地不存在、远端可以提供；或解析该提交的调用超过时限。
- **期望响应**：以 `RELEASE_CHECK_COMMIT_INVALID` 拒绝，退出码 2。不回落、不执行任何用例、不写任何文件。
- **副作用**：无。远端没有收到请求。

#### EX-13.73：检查提案起点提交的调用超过时限
- **触发条件**：提案起点的提交实际存在，但检查它的调用超过时限。
- **期望响应**：该子进程被终止。结果同 EX-13.71（`base_ref_unreachable` / `base_ref_unavailable`），`detail` 写明超时与时限秒数；不执行差异计算。
- **副作用**：无。

#### EX-13.74：收集改动文件的调用超过时限
- **触发条件**：差异计算或列出未跟踪文件的调用超过时限。
- **期望响应**：该子进程被终止。结果同 EX-13.70（`diff_failed` / `base_ref_unavailable`），`detail` 写明超时与时限秒数。
- **副作用**：无。

#### EX-13.75：读取提案起点中的配置内容或合并前内容失败
- **触发条件**：收集改动文件成功，但读取提案起点中的共享验收配置文件内容、或合并基线记录的合并前内容时读不到，或调用超过时限。
- **期望响应**：都不取回，按各自的既有规则处理，结果不同：
  - 读取提案起点中的共享验收配置内容失败或超时：按整文件变化处理（EX-13.60）——按模块限定范围回落全量（`shared_config_changed`），分层验收扩大到全量（`shared_path_changed`）；
  - 读取合并前内容失败或超时：只有该测试用例文档按文件名记为 delta 触及（EX-13.66），其他文档照常比较，不因此扩大到全量。
- **副作用**：无。

#### EX-13.76：回落之后门禁按实际结果判定
- **触发条件**：因 EX-13.70、EX-13.71、EX-13.73 或 EX-13.74 回落或扩大到全量。
- **期望响应**：回落或扩大只改变验收集合，门禁按最终集合与既有规则、既有原因优先级判定。其他门禁条件都满足、没有优先级更高的原因时：全部自动化用例通过则 `gate.result="PASS"`；原本不在验收集合内、因扩大而执行的用例失败则 `gate.result="FAIL"`、`gate.reason="failed_cases"`。同时存在优先级更高的原因（如主链路用例偶发）时取那个原因。
- **副作用**：按既有规则写验收报告、历史与提案标记。

#### EX-13.77：Git 不识别禁用取回的开关
- **触发条件**：Git 早于 2.45；本地缺少验收要读的对象。
- **期望响应**：传输在建立之前被传输协议白名单拒绝。结果同 EX-13.70、EX-13.71。可能出现一个被启动又被拒绝的 fetch 子进程，不视为连接远端。
- **副作用**：无。远端没有收到请求，本地对象库没有新增对象。

#### EX-13.78：对象齐全
- **触发条件**：验收要读的对象在本地齐全，有关的 git 调用都在时限内正常完成，且原有条件允许缩小范围。
- **期望响应**：验收范围、原因、执行的命令与用例、门禁结论与引入前相同；仍能正常缩小范围。对象齐全但调用超过时限时不属于本条：检查起点提交或收集改动文件超时按 EX-13.73、EX-13.74 处理（全量）；读取起点配置内容或合并前内容超时按 EX-13.75 处理（前者按整文件变化回落或扩大到全量，后者只影响那一份文档）。
- **副作用**：与引入前相同。

#### EX-13.79：smoke 的历史记录
- **触发条件**：`openlogos smoke` 写历史记录。
- **期望响应**：读取提交号与工作区状态的调用不经只读 git 执行入口，环境变量、时限（10 秒、30 秒）与结果和引入前相同。
- **副作用**：与引入前相同。

#### EX-13.80：发布级验收期间 HEAD 发生变化
- **触发条件**：`openlogos verify --release` 在干净的提交 A 上开始，测试执行期间 HEAD 变为 B；或 HEAD 仍为 A，但有已跟踪文件被改写而未提交。
- **期望响应**：与引入前相同（EX-13.45）：历史记录的提交为运行开始时固定的 A，不因写历史而重新读取；收尾复核同时核对 HEAD 与工作区，两种情形都按既有发布门禁判 `release_commit_changed`。前置检查与收尾复核的 git 调用带三项约束。
- **副作用**：与引入前相同。

### 追溯

- 需求：AC-VERIFY-LOCAL-01～AC-VERIFY-LOCAL-08。
- 功能规格：§2.111、§2.96.6。
- 测试：`core-S13-test-cases.md`（UT-S13-309～UT-S13-322、ST-S13-57、ST-S13-58）。

## S13 按清单选测试文件（select-eligible-test-files）

> 来源变更：select-eligible-test-files（Team 需求池 openlogos #9 的第 1 件事）。规则权威见功能规格 §2.112。本节描述测试入口在 verify 预跑命令内部按清单收窄的过程；「S13 分层验收：提案级三层集合」与切片 checkpoint 中 verify 自身的步骤不变。

### 场景目标

verify 把本次执行集合交给项目的测试命令之后，测试入口用一条只读命令把用例编号换成测试文件，只启动这些文件里清单内的用例。拿不准时执行原测试命令。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| Verify | `openlogos verify` | 注入清单、执行预跑命令、读取结果并判定门禁；本场景不改它 |
| Entry | 测试入口 | 项目的预跑命令指向的脚本，按 `spec/test-results.md`「按清单选文件的测试入口」模板编写 |
| Select | `openlogos select-tests` | 只读命令：读清单、找文件、输出结果 |
| FS | 项目文件 | `logos/logos.config.json` 与 `sourceRoots.test` 下的文件 |
| Framework | 测试框架 | vitest / pytest |
| Reporter | reporter | 把已执行用例的结果写入结果文件；本场景不改它 |

### 前置条件

- 项目已初始化，配置了 `sourceRoots.test`。
- 项目的 verify 测试命令指向测试入口；入口的「项目配置」写明原测试命令、`--include`、`--exclude` 与结果文件路径。

### 成功后置条件

- 已收窄时：只有选中的文件被测试框架加载，其中只有清单内的用例被启动；结果文件含这些用例上报的全部内容，多个文件的结果都在。
- 不收窄时：原测试命令被执行，执行的用例与接入之前相同。
- 空清单时：没有任何用例被启动，结果文件为零行。
- 命令没有写任何文件；结果文件只由入口清空、由 reporter 追加。

### 时序图

```mermaid
sequenceDiagram
    participant Verify as openlogos verify
    participant Entry as 测试入口
    participant Select as openlogos select-tests
    participant FS as 项目文件
    participant Framework as 测试框架
    participant Reporter as reporter

    Verify->>Entry: Step 1: 执行预跑命令（环境中带用例清单，或不带）
    Entry->>Entry: Step 2: 解析清单（没有清单 / 空清单 / 非空清单）
    alt 没有清单
        Entry->>FS: Step 3: 清空结果文件
        Entry->>Framework: Step 4: 执行原测试命令
    else 空清单
        Entry->>FS: Step 5: 清空结果文件
        Entry-->>Verify: Step 6: 以 0 退出，不调用命令，不启动测试框架
    else 非空清单
        Entry->>Select: Step 7: select-tests --include … --format json（参数数组）
        Select->>Select: Step 8: 解析清单
        Select->>FS: Step 9: 向上查找项目根，读取 sourceRoots.test
        Select->>FS: Step 10: 遍历测试目录，按 include / exclude 得到候选文件
        Select->>FS: Step 11: 读取候选文件，按两种写法查找清单内编号
        Select-->>Entry: Step 12: narrowed、reason、files、missing_ids
        alt 命令失败、输出无法解析、不收窄，或内容过长
            Entry->>FS: Step 13: 清空结果文件
            Entry->>Framework: Step 14: 执行原测试命令
        else 已收窄且 files 非空
            Entry->>FS: Step 15: 清空结果文件
            Entry->>Framework: Step 16: 按完整路径交付 files，并启用文件内筛选
            Framework->>Framework: Step 17: 只加载选中的文件；运行前按叶用例的编号筛掉清单外的用例
        end
    end
    Framework->>Reporter: Step 18: 已执行的用例上报结果（只追加）
    Framework-->>Entry: Step 19: 退出码
    Entry-->>Verify: Step 20: 以测试框架的退出码退出
    Verify->>Verify: Step 21: 读取结果文件，按既有规则判定门禁
```

### 步骤说明

1. **Verify** 执行预跑命令（Step 1）。分层收窄与切片 checkpoint 时环境中带 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`；发布级验收与未收窄的验收不带。
2. **Entry** 自己解析清单（Step 2），判定规则与命令相同（功能规格 §2.112.2）。
3. 没有清单时，**Entry** 清空结果文件并执行原测试命令（Step 3、4），不调用选文件命令（EX-13.81）。
4. 空清单时，**Entry** 清空结果文件并以 0 退出（Step 5、6）：不调用选文件命令，不启动测试框架。这一步不依赖命令是否可用（EX-13.82）。
5. 非空清单时，**Entry** 以参数数组执行 `openlogos select-tests`（Step 7），`--include` 与 `--exclude` 取自入口的项目配置。
6. **Select** 先解析清单（Step 8），再从当前目录逐级向上查找 `logos/logos.config.json` 确定项目根（Step 9）；找不到或无法解析时不收窄（EX-13.83）。命令被单独调用时，没有清单与空清单在 Step 8 直接返回（EX-13.81、EX-13.82）。
7. **Select** 遍历 `sourceRoots.test` 所列目录得到候选文件（Step 10）：跳过依赖与版本库目录，不跟随符号链接，按 `--include` 与 `--exclude` 过滤。没有给 `--include`、没有可用的测试目录时不收窄（EX-13.84、EX-13.85）；有文件读不出时不收窄（EX-13.86）。
8. **Select** 在候选文件内容中查找清单内每个编号的连字符写法与下划线写法（Step 11）。有编号在全部候选文件中都找不到时不收窄，并列出这些编号（EX-13.87）。
9. **Select** 输出结果并以 0 退出（Step 12）。路径相对于执行命令时的当前目录。
10. 命令不存在、非零退出、输出无法整体解析为 JSON、`narrowed` 不为 `true`，或要交付的内容过长时，**Entry** 清空结果文件并执行原测试命令（Step 13、14、EX-13.88、EX-13.89）。
11. 已收窄且 `files` 非空时，**Entry** 清空结果文件（Step 15），按完整路径把文件交给测试框架并启用文件内筛选（Step 16）：vitest 经环境变量 `OPENLOGOS_SELECTED_TEST_FILES` 交给项目配置中的配置函数与 runner，pytest 用位置参数加 `--openlogos-eligible-only`。含空格的路径保持为一项（EX-13.92）。
12. **Framework** 只加载选中的文件（EX-13.96）：vitest 的普通测试、源码内测试、类型测试三条收集途径各自换成「原来会收集到的文件与选中文件的交集」，原来会收集到的文件用 vitest 自己的文件发现方式枚举，路径按收集目录换算。运行之前按叶用例自己的名称筛掉清单外的用例（Step 17、EX-13.95、EX-13.98）。
13. 每次启动测试框架时 **Entry** 都设置 `OPENLOGOS_TEST_RESULTS_RESET=1`。已执行的用例经 **Reporter** 上报（Step 18）：reporter 只追加、不清空，多个文件的结果都保留（EX-13.97）；不按清单丢弃结果（EX-13.90）。
14. **Entry** 以测试框架的退出码退出（Step 19、20）；**Verify** 读取结果并按既有规则判定门禁（Step 21）。清单内的用例没有结果时按未覆盖判 FAIL（EX-13.91）。

### 异常与边界

#### EX-13.81：没有清单
- **触发条件**：`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 未设置、为空串、不是合法 JSON、不是数组、含非字符串或空字符串元素。
- **期望响应**：入口清空结果文件并执行原测试命令，不调用命令。命令被单独调用时不收窄，`reason="no_eligible_list"`，`eligible_ids` 为 `null`，`files` 为 `[]`，退出码 0。
- **副作用**：入口清空结果文件；命令本身不写文件。

#### EX-13.82：空清单
- **触发条件**：变量是合法的空数组 `[]`。包括选文件命令不可用的情形：命令不存在、是不认识 `select-tests` 的旧版 CLI、或执行失败。
- **期望响应**：入口不调用命令，不启动测试框架，把结果文件清空为零行（上一轮留下的结果被清除），以 0 退出。命令被单独调用时返回 `narrowed=true`、`reason=null`、`eligible_ids=[]`、`files=[]`，不查找项目根，不遍历测试目录；没有给 `--include`、或不在任何项目之内时结果相同。
- **副作用**：入口清空结果文件；命令本身不写文件。

#### EX-13.83：找不到项目根
- **触发条件**：清单非空；从当前目录向上找不到 `logos/logos.config.json`，或该文件无法解析。
- **期望响应**：不收窄，`reason="project_not_found"`，退出码 0。入口执行原测试命令。
- **副作用**：无。

#### EX-13.84：没有给 `--include`
- **触发条件**：清单非空；调用命令时没有任何 `--include`。
- **期望响应**：不收窄，`reason="include_missing"`，退出码 0。
- **副作用**：无。

#### EX-13.85：测试目录不可用
- **触发条件**：没有配置 `sourceRoots.test`、其为空，或所列目录都不存在。
- **期望响应**：不收窄，`reason="test_roots_unavailable"`，退出码 0。所列目录只有一部分不存在时，在存在的目录中照常查找。
- **副作用**：无。

#### EX-13.86：候选范围内有文件读不出
- **触发条件**：遍历测试目录或读取候选文件时有目录或文件读不出。
- **期望响应**：不收窄，`reason="file_unreadable"`，`detail` 写明路径，退出码 0。
- **副作用**：无。

#### EX-13.87：清单中有找不到的编号
- **触发条件**：清单中至少有一个编号的两种写法在全部候选文件里都找不到。
- **期望响应**：不收窄，`reason="ids_not_found"`，`missing_ids` 列出全部找不到的编号，`files` 为 `[]`，退出码 0。不以找得到的那部分收窄。
- **副作用**：无。

#### EX-13.88：命令不可用或输出无法解析
- **触发条件**：清单非空；入口执行 `openlogos select-tests` 时命令不存在、非零退出（含旧版 CLI 不认识该命令）、或标准输出无法整体解析为 JSON。
- **期望响应**：入口清空结果文件并执行原测试命令。清单为空数组时不属于本条，按 EX-13.82 处理。
- **副作用**：入口清空结果文件。

#### EX-13.89：参数过长
- **触发条件**：选中的文件路径与用例名过滤表达式合计超过保守上限（Windows 为 30000 个字符，其余平台为 200000 个字符）。
- **期望响应**：入口清空结果文件并执行原测试命令，不限定文件，不启用文件内筛选。
- **副作用**：入口清空结果文件。

#### EX-13.90：已执行的用例上报了清单外或未定义的编号
- **触发条件**：一条被启动的用例在执行中上报了测试规格里不存在的编号，或人工用例的编号。
- **期望响应**：reporter 照常写出；verify 按既有规则判 `unknown_test_result_id` 或 `manual_test_result_id`，门禁 FAIL。
- **副作用**：无。

#### EX-13.91：清单内的用例没有被选中的文件注册
- **触发条件**：某个清单内编号的字面量只出现在不注册它的候选文件中；或它的用例名不带编号，在收窄时被文件内筛选筛掉。
- **期望响应**：该用例没有结果，verify 按未覆盖判 FAIL，不判通过。
- **副作用**：无。

#### EX-13.92：路径含空格
- **触发条件**：选中的文件路径含空格。
- **期望响应**：入口把它作为一项交给测试框架（vitest 为环境变量中 JSON 数组的一个元素，pytest 为一个参数），测试进程收到的与原路径相等，该文件被加载。
- **副作用**：无。

#### EX-13.93：在子目录中执行
- **触发条件**：测试命令在项目根的子目录中执行（如 `cd cli && npm test`）。
- **期望响应**：命令向上找到项目根；`sourceRoots.test` 按项目根解析；输出的路径相对于当前目录。
- **副作用**：无。

#### EX-13.94：参数错误
- **触发条件**：未知选项（含试图显式传入清单的选项），或 `--format` 取值非法。
- **期望响应**：退出码 2，标准错误给出用法。入口按 EX-13.88 执行原测试命令。
- **副作用**：无。

#### EX-13.95：分组名带清单内的编号
- **触发条件**：vitest 的同一个分组名带清单内的编号（如 `describe('UT-S01-01: 组合')`），组内有以该编号命名的用例，也有以别的编号命名的（`UT-S01-02: …`）、以多段编号命名的（`ST-S27-EX-1: …`）、名称里没有编号的用例。
- **期望响应**：只看叶用例自己的名称。只启动自己名称中第一个编号在清单内的用例；其余三种都不启动，它们的钩子也不运行。
- **副作用**：无。

#### EX-13.96：选中文件的路径是另一个测试文件路径的一部分
- **触发条件**：vitest 项目中 `tests/a.test.ts` 被选中，另有 `other/tests/a.test.ts` 没有被选中。包括四种项目配置：收集范围的模式列表中带以 `!` 开头的排除项；`includeSource` 匹配 `other/tests/a.test.ts` 且它含源码内测试；配置了 `dir: 'tests'` 且另有 `tests/tests/a.test.ts`；开启了类型测试且另有未被选中的类型测试文件。
- **期望响应**：只加载 `tests/a.test.ts`。`other/tests/a.test.ts` 的模块级代码不执行；配置了 `dir` 时加载的是 `tests/a.test.ts` 而不是 `tests/tests/a.test.ts`；未被选中的类型测试文件不被调度，它的失败不影响本次运行的退出码。每条收集途径收窄后的文件集合都是它原来会收集到的文件集合的子集：被选中的普通测试文件不会进入带排除项的类型测试范围，项目以排除项明确排除的文件即使被选中也不被加载。
- **副作用**：无。

#### EX-13.97：多个测试文件依次上报
- **触发条件**：测试框架按文件隔离执行两个以上的测试文件，每个文件各有一份 reporter 模块。
- **期望响应**：入口在启动测试框架之前清空一次结果文件；各文件的 reporter 只追加。全部文件的结果都保留，包括其中一个文件上报的未知编号。
- **副作用**：无。

#### EX-13.98：pytest 的文件名、目录名或类名带编号
- **触发条件**：如 `tests/test_UT_S01_01.py` 中有 `test_UT_S01_01_target` 与 `test_UT_S01_02_other`，清单只含 `UT-S01-01`。
- **期望响应**：编号只从测试函数本名提取。`test_UT_S01_02_other` 的编号是 `UT-S01-02`，被取消选择、不启动；`test_UT_S01_01_target` 以 `UT-S01-01` 上报一次。
- **副作用**：无。

### 追溯

- 需求：AC-SELECT-TESTS-01～AC-SELECT-TESTS-12、AC-SELECT-TESTS-14、AC-SELECT-TESTS-15。
- 功能规格：§2.112。
- 规范：`spec/test-results.md`「按清单选文件的测试入口」、`spec/cli-json-output.md`「`openlogos select-tests --format json`」。
- 测试：`core-S13-test-cases.md`（UT-S13-327～UT-S13-344、ST-S13-59～ST-S13-64）。

## S13 分层验收的开启与自检（layered-status-enable）

> 来源变更：layered-status-enable（Team 需求池 openlogos #9 的第 2 件事）。规则权威见功能规格 §2.113。本节描述 `openlogos layered status|enable|disable` 三个命令，以及提案级验收向验收历史写入分层摘要的一步；「S13 分层验收：提案级三层集合」中 verify 的集合计算、门禁判定与输出都不变。开关命令的 guard 受限处理见 `core-S09-change-management.md`「S09 分层验收开关命令受限（layered-status-enable）」。

### 场景目标

用户用一条命令了解项目能不能开启分层验收、开启后测试入口有没有按清单收窄，并用一条命令开启或关闭，不必为改一个布尔值立案。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| User | 用户或经宿主审批的 AI 代理 | 发起三个子命令 |
| Layered | `openlogos layered` | 本场景新增的命令族 |
| Check | 只读检查函数 | 读原始配置与主链路小节，给出阻塞项与提示；`status`、`enable`、`disable` 共用 |
| Config | `logos/logos.config.json` | 开关所在的配置文件 |
| Docs | 测试用例文档 | `logos/resources/test/` 下的主链路小节 |
| Verify | `openlogos verify` | 提案级验收；本场景只增加「写入分层摘要」一步 |
| History | 验收历史中央索引 | verify 记录，新增可选字段 `layers` |
| Stamp | 托管资产状态 | `logos/.openlogos-sync.json` 同步戳与项目内的 guard 文件、hook 注册；由 `openlogos sync` 写入 |

### 前置条件

- 项目已初始化，命令在项目根执行。
- `enable` / `disable` 由 AI 代理发起时，已按 S09 的受限命令处理获得宿主审批；由用户在终端发起时不经 guard。
- `enable` / `disable` 要求本项目已用当前 CLI 执行过 `openlogos sync`（EX-13.121）。

### 成功后置条件

- `status`：没有写任何文件；输出五部分内容与就绪问题清单。
- `enable`：`verify.layered.enabled` 为 `true`，配置文件其他键的取值与顺序不变；原本已开启时文件未被写入。
- `disable`：`verify.layered.enabled` 为 `false`，其他内容不变；原本未开启时文件未被写入。
- 项目的托管资产不是当前 CLI 的版本时，`enable` 与 `disable` 都没有写文件。
- 分层开启且完成的提案级验收，其历史记录带 `layers` 摘要。

### 时序图

```mermaid
sequenceDiagram
    participant User as 用户 / AI 代理
    participant Layered as openlogos layered
    participant Check as 只读检查
    participant Config as logos.config.json
    participant Docs as 测试用例文档
    participant Verify as openlogos verify
    participant History as 验收历史

    User->>Layered: Step 1: layered status
    Layered->>Check: Step 2: 读取原始配置，检查 verify / verify.layered 的类型
    Check->>Config: Step 3: 读取并解析
    Check->>Docs: Step 4: 读取主链路小节，核对结构与上限
    Check-->>Layered: Step 5: 生效配置、主链路、阻塞项与提示
    Layered->>History: Step 6: 读取中央索引，选最近一次提案级验收
    Layered->>Layered: Step 7: 判读这一条：已收窄 / 未收窄 / 无法判断
    Layered-->>User: Step 8: 输出五部分（含托管资产状态）与就绪问题清单，退出码 0

    User->>Layered: Step 9: layered enable（AI 发起时已经宿主审批）
    Layered->>Check: Step 10: 确认托管资产为当前版本，再做同一检查
    alt 托管资产不是当前版本
        Layered-->>User: Step 10a: 提示先执行 openlogos sync，以 1 退出，不写文件
    else 有阻塞项
        Layered-->>User: Step 11: 列出阻塞项，以 1 退出，不写文件
    else 已经开启
        Layered-->>User: Step 12: 说明已开启，以 0 退出，不写文件
    else 可以开启
        Layered->>Config: Step 13: 只把 verify.layered.enabled 写为 true（原子替换）
        Layered-->>User: Step 14: 输出结果与提示，以 0 退出
    end

    User->>Verify: Step 15: 提案级验收
    Verify->>Verify: Step 16: 计算提案集合，注入清单，执行并判定（既有步骤，不变）
    Verify->>History: Step 17: 写历史记录，附 layers 摘要
    User->>Layered: Step 18: layered status
    Layered-->>User: Step 19: 上一次验收的入口是否收窄，带运行编号

    User->>Layered: Step 20: layered disable（AI 发起时已经宿主审批）
    Layered->>Check: Step 21: 确认托管资产为当前版本，再只检查配置结构
    alt 本来未开启
        Layered-->>User: Step 22: 说明未开启，以 0 退出，不写文件
    else 已开启
        Layered->>Config: Step 23: 只把 verify.layered.enabled 写为 false
        Layered-->>User: Step 24: 输出结果与提示，以 0 退出
    end
```

### 步骤说明

1. **User** 执行 `openlogos layered status`（Step 1）。命令只读，有无活跃提案都可执行。
2. **Check** 直接读取配置文件的原始 JSON（Step 2、3）。文件不存在、不是合法 JSON 或根不是对象时，命令以 1 退出（EX-13.99）。`verify` 或 `verify.layered` 已存在但不是对象时记为阻塞项（EX-13.100、EX-13.101）；`verify.layered` 下取值非法的子字段记为提示，生效值按缺省处理（EX-13.119）。
3. **Check** 读取全部测试用例文档的主链路小节（Step 4），判据与 verify 的 `main_path_invalid`、`main_path_over_limit` 相同：结构问题逐个记为阻塞项（EX-13.102），条数超过生效上限记为阻塞项（EX-13.103）。
4. **Check** 返回生效配置（是否开启、`main_path_max`、`shared_paths` 及其来源、非法字段）、主链路信息与清单（Step 5）。
5. **Layered** 读取验收历史中央索引，按开始时间倒序取第一条提案级、非切片 checkpoint 的 verify 记录（Step 6）。普通提案的记录（`verify_mode` 为 `null`）与切片提案的最终验收都算（EX-13.116）；checkpoint、发布级与 smoke 记录不算（EX-13.117）；损坏的记录被跳过并给出警告（EX-13.118）。
6. **Layered** 只判读选中的这一条（Step 7），顺序见功能规格 §2.113.4：没有记录、已中止、没有摘要、没有启动测试命令、只读了旧结果、扩大到全量时为无法判断（EX-13.108～EX-13.112、EX-13.115）；否则集合外有结果即未收窄（EX-13.114），集合外为 0 且集合内有结果为已收窄，两者都为 0 为无法判断（EX-13.113）。不向更早的记录回退（EX-13.109）。
7. **Layered** 输出报告并以 0 退出（Step 8）。结论为未收窄时清单多一项提示。
8. **User** 执行 `openlogos layered enable`（Step 9）。**Layered** 先确认本项目的托管资产是当前 CLI 的版本：同步戳为 `current`，项目内的 guard 文件与随包副本一致、hook 注册存在；不满足时提示先执行 `openlogos sync`，以 1 退出，不写文件（Step 10、10a、EX-13.121）。然后调用同一检查。有阻塞项时列出并以 1 退出，文件字节不变（Step 11）；列出的阻塞项与 `status` 的阻塞项逐项相同。这几项检查都先于对开关当前取值的判断：开关已是 `true` 而有阻塞项时同样以 1 退出（EX-13.122）。
9. 检查全部通过、且开关已是 `true` 时，不写文件，以 0 退出（Step 12、EX-13.105）。
10. 否则 **Layered** 只把 `verify.layered.enabled` 写为 `true`（Step 13）：缺失的 `verify`、`verify.layered` 被创建，其他键的取值与顺序不变，原子替换。写入失败时以 1 退出，原文件不变（EX-13.107）。成功后输出提示（Step 14）：测试入口需要按清单选文件；主链路为 0 条时的提示（EX-13.104）；有活跃提案时，该提案的下一次验收会扩大到全量——开关所在的 `verify` 配置相对提案起点发生了变化，在同一提案内再提交也不改变这一点（EX-13.123）。要在开启后立即看到收窄的验收，应先开启并提交，再建立提案。
11. **User** 做一次提案级验收（Step 15）。**Verify** 的集合计算、清单注入、执行与判定不变（Step 16）。
12. **Verify** 写历史记录时，分层开启且 `outcome` 为 `completed` 的提案级记录附 `layers` 摘要（Step 17）：扩大级别、执行集合条数、集合内收到结果的用例数、集合外结果行数。未开启的验收、发布级验收、中止的运行与 smoke 不写。
13. **User** 再次执行 `status`（Step 18、19），得到这次验收的结论与运行编号。
14. **User** 执行 `openlogos layered disable`（Step 20）。**Layered** 同样先确认托管资产为当前版本（EX-13.121），再只检查配置结构（Step 21），不看主链路。开关不存在或已是 `false` 时不写文件，以 0 退出（Step 22、EX-13.106）；否则只把它写为 `false`（Step 23、24），提示分层收窄已关闭、提案级验收恢复为项目原有的验收范围。原有的范围不一定是全量：配置了按模块限定范围的项目仍按模块执行（EX-13.124）。
15. 命令不带子命令、带未知子命令或选项有误时输出用法，以 1 退出（EX-13.120）。

### 异常与边界

#### EX-13.99：配置文件不存在或无法解析
- **触发条件**：`logos/logos.config.json` 不存在、不是合法 JSON，或根不是对象。
- **期望响应**：三个子命令都以 1 退出，错误码 `LAYERED_CONFIG_UNREADABLE`。
- **副作用**：无。

#### EX-13.100：`verify` 不是对象
- **触发条件**：`verify` 已存在，值为字符串、数组、数字、布尔或 `null`。
- **期望响应**：`status` 退出码 0，清单含阻塞项 `verify_not_object`（`field: "verify"`），配置一栏给出缺省生效值；`enable` 与 `disable` 以 1 退出（`LAYERED_NOT_READY`），阻塞项相同。
- **副作用**：配置文件字节不变。

#### EX-13.101：`verify.layered` 不是对象
- **触发条件**：`verify` 是对象，`verify.layered` 已存在但不是对象。
- **期望响应**：同 EX-13.100，阻塞项为 `layered_not_object`（`field: "verify.layered"`）。
- **副作用**：配置文件字节不变。

#### EX-13.102：主链路小节写错
- **触发条件**：任一测试用例文档的主链路小节有结构问题（未定义的编号、人工用例、非 UT / ST、重复编号、重复小节、列表项没有编号）。
- **期望响应**：`status` 每个问题列一项阻塞项 `main_path_invalid`，带文档、编号、行号与问题代码；`enable` 以 1 退出并列出相同的项，提示先修正。`disable` 不受影响。
- **副作用**：`enable` 不写文件。

#### EX-13.103：主链路超过上限
- **触发条件**：主链路用例条数大于生效的 `main_path_max`。
- **期望响应**：`status` 列出阻塞项 `main_path_over_limit`，说明条数与上限；`enable` 以 1 退出。`disable` 不受影响。
- **副作用**：`enable` 不写文件。

#### EX-13.104：主链路为 0 条
- **触发条件**：全项目没有主链路用例，没有阻塞项。
- **期望响应**：`enable` 写入成功，提示 `main_path_empty`：提案级验收集合只含本提案用例与受影响用例。
- **副作用**：开关写为 `true`。

#### EX-13.105：已经开启时执行 `enable`
- **触发条件**：`verify.layered.enabled` 已是 `true`，项目具备开关保护（EX-13.121 的检查通过），没有阻塞项。
- **期望响应**：以 0 退出，说明已开启，`changed` 为 `false`。
- **副作用**：不写文件，字节与修改时间不变。

#### EX-13.106：未开启时执行 `disable`
- **触发条件**：`verify` 不存在、`verify.layered` 不存在、其中没有 `enabled`，或 `enabled` 已是 `false`。
- **期望响应**：以 0 退出，说明当前未开启，`changed` 为 `false`。
- **副作用**：不写文件。

#### EX-13.107：写入失败
- **触发条件**：前置检查通过，原子替换时写入失败（如目录不可写）。
- **期望响应**：以 1 退出，错误码 `LAYERED_WRITE_FAILED`。
- **副作用**：原配置文件字节不变，不留下临时文件。

#### EX-13.108：没有任何提案级验收记录
- **触发条件**：验收历史为空，或只有 smoke、发布级验收与切片 checkpoint 的记录。
- **期望响应**：结论 `unknown`，`reason` 为 `no_proposal_run`，运行编号为 `null`。
- **副作用**：无。

#### EX-13.109：最近一次验收扩大到全量
- **触发条件**：最近一次提案级验收的扩大级别为 `full`；此前有过收窄且集合外为 0 的记录。
- **期望响应**：结论 `unknown`，`reason` 为 `expanded_to_full`，运行编号是最近这一次的；不返回更早那次的已收窄。
- **副作用**：无。

#### EX-13.110：最近一次验收没有分层摘要
- **触发条件**：最近一次提案级验收的记录没有 `layers`：该次未开启分层，或记录产生于 0.16.32 之前。
- **期望响应**：结论 `unknown`，`reason` 为 `no_layers_summary`，带该记录的运行编号。
- **副作用**：无。

#### EX-13.111：最近一次验收没有启动测试命令
- **触发条件**：最近一次提案级验收的 `result_source` 为 `none`（主链路小节写错或超限、环境预检失败，在执行前判 FAIL）。
- **期望响应**：结论 `unknown`，`reason` 为 `not_executed`；不因摘要中集合外计数为 0 而报告已收窄。
- **副作用**：无。

#### EX-13.112：最近一次验收只读取了已有的结果文件
- **触发条件**：最近一次提案级验收的 `result_source` 为 `reused`。
- **期望响应**：结论 `unknown`，`reason` 为 `results_reused`。
- **副作用**：无。

#### EX-13.113：启动了命令但集合内外都没有结果
- **触发条件**：`result_source` 为 `executed`，未扩大到全量，集合内收到结果的用例数为 0，集合外结果行数为 0。
- **期望响应**：结论 `unknown`，`reason` 为 `no_results`。
- **副作用**：无。

#### EX-13.114：集合内没有结果但收到集合外的结果
- **触发条件**：`result_source` 为 `executed`，未扩大到全量，集合内为 0，集合外大于 0。
- **期望响应**：结论 `not_narrowed`，清单含提示 `runner_not_narrowed`；与该次 verify 的警告 `layered_runner_not_narrowed` 一致。
- **副作用**：无。

#### EX-13.115：最近一次验收已中止
- **触发条件**：最近一次提案级验收的 `outcome` 为 `aborted`。
- **期望响应**：结论 `unknown`，`reason` 为 `run_aborted`。
- **副作用**：无。

#### EX-13.116：普通提案的记录作为依据
- **触发条件**：最近一次提案级验收来自没有切片清单的普通提案，记录的 `verify_mode` 为 `null`，带 `layers` 摘要。
- **期望响应**：照常判读，按集合外结果行数给出已收窄或未收窄。
- **副作用**：无。

#### EX-13.117：切片 checkpoint 的记录不作依据
- **触发条件**：最近的记录是切片 checkpoint（`verify_mode` 为 `slice-checkpoint`），更早有一条最终验收或普通提案的验收。
- **期望响应**：跳过 checkpoint，判读更早那条提案级验收；发布级验收与 smoke 记录同样被跳过。
- **副作用**：无。

#### EX-13.118：历史记录损坏
- **触发条件**：中央索引中有无法解析的文件，或 `layers` 字段不符合约定（不是对象、扩大级别取值非法、计数不是非负整数）。
- **期望响应**：该记录按既有规则视为损坏，不参与选取；`status` 的 `warnings` 含 `verification_history_corrupt` 与文件路径；按其余记录判读。
- **副作用**：无，不修复、不删除损坏的文件。

#### EX-13.119：`verify.layered` 的子字段取值非法
- **触发条件**：`verify.layered` 是对象，`enabled` 不是布尔、`main_path_max` 不是正整数，或 `shared_paths` 不是合法的 glob 数组。
- **期望响应**：`status` 的配置一栏给出缺省生效值，非法字段列入 `invalid_fields`，清单中每个字段一项提示 `layered_field_invalid`；不构成阻塞项。`enable` 可以执行，`enabled` 原值不是布尔时直接改为 `true`，其他非法子字段原样保留。
- **副作用**：`enable` 只改 `enabled`。

#### EX-13.120：用法错误
- **触发条件**：`openlogos layered` 不带子命令、带未知子命令、带未知选项，或 `--format` 取值非法。
- **期望响应**：用法写到标准错误，以 1 退出。
- **副作用**：无。

#### EX-13.121：项目的托管资产不是当前 CLI 的版本
- **触发条件**：以下任一成立：`logos/.openlogos-sync.json` 不存在（从未 sync，包括刚 `init` 的项目）；同步戳与当前 CLI 的托管资产不一致（全局 CLI 升级后尚未重新 sync 的存量项目）；同步戳无法解析；本项目某个宿主的任一 hook 运行文件缺失或与随包副本不一致——包括注册指向的入口，也包括入口加载的判定脚本（Qoder、WorkBuddy 的入口 `hooks/runtime.mjs` 是当前版本、判定脚本 `hooks/runtime.cjs` 停在升级前版本时同样成立）；某个宿主的注册入口缺失（Claude Code 的 `.claude/settings.json` 条目、Cursor 的 hooks 条目，或 Qoder / WorkBuddy / ZCode 插件 `hooks/hooks.json` 的 `PreToolUse` 注册）。后两种情形下同步戳本身可以是有效的。
- **期望响应**：`enable` 与 `disable` 以 1 退出，错误码 `LAYERED_SYNC_REQUIRED`，`details.reason` 依次为 `stamp_missing`、`stamp_stale`、`stamp_invalid`、`guard_asset_drift`、`hook_not_registered`；提示在本项目执行 `openlogos sync` 并重开 Agent 会话后重试。这项检查先于阻塞项与「已开启」的判断：开关已是 `true`、或同时有主链路问题时，结果仍是 `LAYERED_SYNC_REQUIRED`。`status` 执行同一个只读检查，照常输出、退出码 0，`managed_assets.ok` 为 `false`，`reason` 与 `paths` 和写命令拒绝时的相同；同步戳有效而注册缺失时也是如此，`status` 不会报告可以直接开启。
- **副作用**：配置文件字节与修改时间不变。命令不代为执行 sync。

#### EX-13.122：已经开启、但有阻塞项时执行 `enable`
- **触发条件**：`verify.layered.enabled` 已是 `true`；之后主链路小节被改为引用未定义的用例（或出现其他阻塞项）。
- **期望响应**：阻塞项优先：以 1 退出，错误码 `LAYERED_NOT_READY`，`details.blockers` 与 `status` 的阻塞项逐项相同；不报告「已开启」，不以 0 退出。
- **副作用**：不写文件，字节与修改时间不变。

#### EX-13.123：在活跃提案中开启或关闭
- **触发条件**：项目有活跃提案，提案建立时开关为一个取值，提案期间执行 `enable` 或 `disable` 改变了它。
- **期望响应**：命令照常写入。写入之后的验收配置与提案起点相比确有差异时，提示 `active_change_next_verify_full`，该提案随后的验收因此扩大到全量；开启的情形下该次历史记录的扩大级别为 `full`，`status` 报告 `unknown` / `expanded_to_full`。把配置改动在提案内提交不改变提案起点，结论相同。写入使配置回到提案起点的内容时（提案起点显式为 `false`，提案内先开启、再关闭），第二次写入不给这条提示，随后的验收也不因验收配置扩大：配置了按模块限定范围的项目仍按模块执行。
- **副作用**：按命令写入配置。

#### EX-13.124：关闭后项目按原有范围验收
- **触发条件**：项目有两个声明了路径的模块，配置了按模块限定范围；分层原先开启。执行 `disable` 并提交后，新建一个只改其中一个模块的提案并验收。
- **期望响应**：`disable` 的提示为 `layered_narrowing_off`，文字不出现「全量」；该次验收只执行被改动模块的命令组与用例（既有的模块范围规则），另一个模块的用例不执行；历史记录没有 `layers` 摘要。
- **副作用**：无额外副作用。

### 追溯

- 需求：AC-LAYERED-CMD-01～AC-LAYERED-CMD-14、AC-LAYERED-CMD-19。
- 功能规格：§2.113.1～§2.113.7、§2.113.8A、§2.113.10、§2.113.11。
- 规范：`spec/cli-json-output.md`「`openlogos layered` 命令组」、`spec/test-results.md`「分层验收的开启与自检」。
- 测试：`core-S13-test-cases.md`（UT-S13-345～UT-S13-369、ST-S13-65～ST-S13-74）。

## S13 共享路径的覆盖声明（shared-path-declared-coverage）

> 来源变更：shared-path-declared-coverage（决策 C01、C03、C04）。规则权威见功能规格 §2.114。本节修订「S13 分层验收：提案级三层集合」中共享文件与验收配置改动的处理，以及「S13 分层验收的开启与自检（layered-status-enable）」中开关命令的提示。
>
> **与既有小节的关系**：以下既有条目中「扩大到全量」的结论不再成立，以本节为准——EX-13.32（共享路径改动或验收配置相关变化）、「S13 共享验收配置按字段判断」中分层验收一侧的结论（EX-13.57～EX-13.63 的字段判断方法本身不变，只是相关变化由「扩大」改为「警告」；按模块限定范围一侧不变）、EX-13.123（在活跃提案中开启或关闭）。其余步骤、门禁判定与发布级验收不变。

### 场景目标

提案改了共享文件或验收配置时，提案级验收不再回到全量：有覆盖声明就多跑声明的场景，没有就如实写明这些改动没有被针对性验证；全量交给发布级验收。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| User | 用户、CI 或 AI 代理 | 发起 `openlogos verify`、`openlogos layered` |
| Verify | `openlogos verify` | 提案级验收 |
| Config | `logos/logos.config.json` | `verify.layered.shared_paths` 及其覆盖声明 |
| Plan | 分层计划 | 计算改动文件、命中判定、三层集合与扩大级别（verify 与切片状态派生共用） |
| Scope | 模块范围计算 | 第 2 级使用的分层口径模块范围 |
| Docs | 测试用例文档 | 判断覆盖场景是否接得住，并给出场景的用例 |
| Runner | 项目的测试入口 | 按注入的清单执行 |
| Report | 验收报告与 JSON 输出 | 写明覆盖、未覆盖与不可用的声明 |

### 前置条件

- 项目已初始化，分层验收已开启（`verify.layered.enabled: true`），命令在项目根执行。
- 有活跃提案且提案起点可用；否则按既有规则扩大到全量（EX-13.137）。

### 成功后置条件

- 提案级验收的扩大级别不因共享路径或验收配置改动而变为全量。
- 有覆盖的改动：声明的场景的自动化用例已执行。
- 没有覆盖的改动：输出与报告中有记录，门禁结论不因此改变。

### 时序图

```mermaid
sequenceDiagram
    participant User
    participant Verify
    participant Config
    participant Plan
    participant Scope
    participant Docs
    participant Runner
    participant Report

    User->>Verify: Step 1 openlogos verify
    Verify->>Config: Step 2 读取 verify.layered（逐项校验 shared_paths）
    Config-->>Verify: 生效路径、各条目的覆盖声明、非法字段路径
    Verify->>Plan: Step 3 计算分层计划
    Plan->>Plan: Step 4 取改动文件集合（baseRef → 工作区）
    loop 每个改动文件
        Plan->>Plan: Step 5 匹配共享路径条目；未匹配的验收配置文件做字段判断
        Plan->>Docs: Step 6 声明的场景是否接得住
        Docs-->>Plan: 接得住的场景 / 不可用的声明
        Plan->>Plan: Step 7 记为有覆盖（并入场景）或没有覆盖
    end
    Plan->>Plan: Step 8 读取提案声明；判定扩大级别（第 1 级只剩三类）
    alt 需要按模块
        Plan->>Scope: Step 9 取分层口径的模块范围
        Scope-->>Plan: 模块列表，或不可用及原因
    end
    Plan->>Docs: Step 10 取受影响场景（declared ∪ delta ∪ shared_path）的用例
    Plan-->>Verify: Step 11 提案集合 P、执行集合 E、命令组、覆盖明细
    Verify->>Runner: Step 12 注入清单并执行
    Runner-->>Verify: 结果
    Verify->>Report: Step 13 门禁判定；写 JSON、警告与验收报告
    Report-->>User: Step 14 结论、覆盖与未覆盖的改动
```

### 步骤说明

1. **Step 1**：用户或宿主执行 `openlogos verify`（提案级）。
2. **Step 2**：读取并归一化 `verify.layered`。`shared_paths` 是数组时逐项校验：合法条目保留；`covered_by` 不合法的对象按没有覆盖声明保留路径；`path` 不合法的条目丢弃；每处不合法都记录条目位置。不是数组时使用缺省清单。
3. **Step 3～4**：分层计划取改动文件集合，与按模块限定范围使用同一集合；流程产物不参与。
4. **Step 5**：对每个改动文件，取它匹配到的全部共享路径条目。没有匹配、且文件是两份验收配置之一时，按字段判断：相关变化或无法判断记为没有覆盖（种类为验收配置），只有无关变化时不记录。
5. **Step 6**：把匹配条目的 `covered_by` 取并集，逐个场景判断是否接得住（有测试用例文档且至少一条自动化用例）；接不住的记为不可用的声明并注明原因。
6. **Step 7**：接得住的场景非空 → 有覆盖，这些场景以来源 `shared_path` 进入受影响场景；否则 → 没有覆盖，不并入用例。
7. **Step 8**：读取提案「受影响场景」声明。第 1 级（全量）只在没有活跃提案、提案起点不可用、声明 `shared_change: true` 时成立。
8. **Step 9**：声明为缺失、非法、无法评估或引用了不存在的场景时扩大到按模块，使用分层口径的模块范围：两份验收配置文件不参与，命中共享路径而归不到模块的文件不计入未归属文件。范围不可用时为全量（`module_scope_unavailable`）。
9. **Step 10～11**：受影响用例取三种来源的场景的自动化用例；提案集合 P = 本提案用例 ∪ 受影响用例 ∪ 主链路用例；命令组按既有规则带出这些用例所属的模块。
10. **Step 12**：按既有规则注入清单并执行；集合外结果、失败复跑的处理不变。
11. **Step 13～14**：门禁按既有规则判定。有没有覆盖的改动且未扩大到全量时给出警告 `layered_shared_change_unverified`；有不可用的声明时给出 `layered_coverage_declaration_unusable`；JSON 的 `layers.shared_paths` 与验收报告「共享路径改动」列出明细。警告不改变门禁结论与退出码。

### 异常与边界

#### EX-13.125：没有覆盖声明的共享路径被改动
- **触发**：改动文件命中共享路径，匹配到的条目都没有覆盖声明（如缺省清单中的 `package.json`）。
- **处理**：不扩大、不并入额外用例；该文件列入 `layers.shared_paths.uncovered`（种类 `shared_path`）与警告 `layered_shared_change_unverified`；报告写明没有被针对性验证、由发布级验收覆盖。

#### EX-13.126：有覆盖声明的共享路径被改动
- **触发**：匹配到的条目声明了接得住的场景。
- **处理**：这些场景以来源 `shared_path` 并入受影响场景，其自动化用例进入 P 并执行；文件列入 `covered`；不警告。

#### EX-13.127：同一文件同时匹配带声明与不带声明的条目
- **处理**：按有覆盖处理，声明的场景并入，不为该文件警告。

#### EX-13.128：多个改动文件结论不同
- **处理**：各自判断。有覆盖的并入场景，没有覆盖的列入警告；互不取消，整体不扩大。

#### EX-13.129：声明的场景不存在
- **触发**：`covered_by` 中的场景在工作区测试规格中没有测试用例文档。
- **处理**：记为不可用的声明（`scenario_not_found`），给出 `layered_coverage_declaration_unusable`；该文件若没有其他接得住的场景则按没有覆盖处理。不扩大到全量。

#### EX-13.130：声明的场景没有自动化用例
- **处理**：同 EX-13.129，原因为 `no_automated_cases`。

#### EX-13.131：条目不合法
- **触发**：某条目的 `covered_by` 不合法，或 `path` 不合法，或条目类型不对。
- **处理**：`covered_by` 不合法的按没有覆盖声明保留路径；其余丢弃；`layered_config_invalid` 指出条目位置。其他条目照常生效：另一条有效声明覆盖的文件被改动时，其场景照常执行。

#### EX-13.132：`shared_paths` 不是数组
- **处理**：使用缺省清单，`layered_config_invalid` 指出 `verify.layered.shared_paths`。

#### EX-13.133：验收配置的相关字段变化
- **触发**：`logos/logos.config.json` 或 `logos/logos-project.yaml` 没有被共享路径匹配，按字段判断为相关变化或无法判断（含一侧内容不存在、无法解析；也含改动文件集合已取得、但读取该文件在提案起点的内容失败或超时，说明为「提案起点中的内容读取失败」）。
- **处理**：不扩大；列入 `uncovered`（种类 `verify_config`），说明写明文件与字段或原因；给出未验证警告。verify 按工作区当前配置执行。

#### EX-13.134：验收配置只有无关字段变化
- **处理**：不扩大、不记录、不警告。

#### EX-13.135：验收配置文件被 `shared_paths` 列出
- **处理**：不做字段比较，与其他共享路径同样处理：带覆盖声明时并入场景，不带时列入警告（种类 `shared_path`）。不再「任何差异都扩大」。

#### EX-13.136：提案声明 `shared_change: true`
- **处理**：扩大到全量（`shared_change_declared`）。`layers.shared_paths` 照常给出覆盖明细；全部用例都执行，不给出未验证警告。

#### EX-13.137：没有活跃提案或提案起点不可用
- **触发**：没有活跃提案；或不是 git 仓库、guard 缺提案起点、检查起点提交或收集改动文件的调用失败或超时。只读不到验收配置在提案起点的内容不属于这一条（EX-13.133）。
- **处理**：扩大到全量（`no_active_change`、`base_ref_unavailable`）；无从计算改动文件，输出没有 `layers.shared_paths`。

#### EX-13.138：按模块时多改验收配置或没有覆盖的共享文件
- **触发**：声明为无法评估等，多模块项目；在只改模块 A 文件的基础上，另改验收配置的相关字段，或另改一个没有覆盖声明、未归属任何模块的共享文件。
- **处理**：扩大级别仍为按模块，执行集合与只改模块 A 文件时相同；多一条未验证警告。`data.scope` 仍显示按模块限定范围自身的结果（可能为回落全量），实际执行以 `layers` 为准。

#### EX-13.139：按模块时多改带跨模块覆盖声明的共享文件
- **触发**：同上，另改的共享文件未归属任何模块，覆盖声明指向模块 B 的场景。
- **处理**：扩大级别仍为按模块；执行集合为只改模块 A 文件时的集合加上该场景的自动化用例；模块 B 的命令组被带出，模块 B 其余用例不执行。

#### EX-13.140：按模块时有其他未归属文件
- **触发**：改动中有归不到任何模块、也不命中共享路径的文件；或项目未启用按模块限定范围。
- **处理**：扩大到全量，追加 `module_scope_unavailable`，与此前相同。

#### EX-13.141：在活跃提案中开启分层
- **处理**：`openlogos layered enable` 写入成功，提示中不再有 `active_change_next_verify_full`。开关的变化是对 `logos/logos.config.json` 的一次普通改动，本身不使该提案的验收扩大到全量；它的记录与警告按既有各条处理，不另立规则：配置文件没有被共享路径匹配时按 EX-13.133 记为没有覆盖（种类 `verify_config`），未扩大到全量时给出未验证警告；被共享路径匹配时按 EX-13.135——带接得住的覆盖声明时记为有覆盖、并入声明的场景，没有未验证警告；提案声明 `shared_change: true` 时按 EX-13.136 全量，不给出未验证警告；提案起点不可用时按 EX-13.137 全量，没有明细。声明可用、`shared_change: false`、提案起点可用时，下一次验收按分层收窄。

#### EX-13.142：在活跃提案中关闭分层
- **处理**：关闭后走未分层的验收。项目已启用按模块限定范围、且写入后的验收配置与提案起点有差异时，按模块限定范围因验收配置变化回落到全量，`openlogos layered disable` 给出 `active_change_next_verify_full`；未启用模块范围的项目、或关闭使配置回到提案起点的内容时不给。

#### EX-13.143：切片 checkpoint
- **处理**：算法不变：`baseline` 范围的基线部分是从更新后的提案集合中取非本提案用例（主链路用例照常在内），再并入已确认切片与本片的 owned 用例；覆盖场景的用例因受影响用例扩充而进入；`owned` 范围不变。警告的给出条件与 final 验收相同。

#### EX-13.144：发布级验收
- **处理**：不读取共享路径与覆盖声明，执行全部用例；输出没有 `layers`。

#### EX-13.145：存量项目升级
- **触发**：已开启分层的项目升级到 0.16.33，配置未改。
- **处理**：改动缺省清单中的文件或验收配置的相关字段不再扩大到全量，给出未验证警告。旧记录中的扩大原因 `shared_path_changed` 照常可读。

### 追溯

- 需求：AC-SHARED-COV-01～17。功能规格：§2.114，及随本变更修改的 §2.109.2、§2.109.4、§2.109.7、§2.113.6、§2.113.7。
- 规范：`spec/test-results.md`「共享路径的覆盖声明」、`spec/cli-json-output.md`「verify 共享路径的覆盖声明」、`spec/change-management.md`「提案的『受影响场景』段」。
- 测试：`core-S13-test-cases.md`「S13 共享路径的覆盖声明测试（shared-path-declared-coverage）」（UT-S13-370～394、ST-S13-75～80）。

## S13 分层验收简易档：提案级集合、空集合与全量回归提醒（layered-lite-tier）

> 来源变更：layered-lite-tier（openlogos #15；决策 C01～C06）。规则权威见功能规格 §2.118。本节在「S13 分层验收：提案级三层集合」「S13 分层验收的开启与自检（layered-status-enable）」「S13 共享路径的覆盖声明（shared-path-declared-coverage）」之上增加档位。
>
> **与既有小节的关系**：分层开启且使用完整档时，既有小节的步骤与结论不变，只多出「集合为空判 FAIL」（EX-13.153）与新增的输出字段。使用简易档时，既有小节中「声明缺失、非法、无法评估、场景不存在 → 扩大到按模块」的结论不再成立，以本节为准；第 1 级全量的三种情形、共享路径覆盖声明、收窄通道、集合外结果的处理、发布级验收都不变。开关命令的受限与审批见 `core-S09-change-management.md`「S09 分层验收开关的档位参数（layered-lite-tier）」。

### 场景目标

小改动的提案验收只跑受影响的用例：声明没写好也不退回全量，需要时只跑本提案用例；没有任何用例时不放行；agent 交付前能只读地拿到本次要跑的清单；全量回归移到发布前，并随时看得到还欠着几个提案。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| User | 用户、CI 或 AI 代理 | 发起 `openlogos verify`、`openlogos layered status` |
| Agent | AI 代理（code-implementor） | 交付前读取清单并自测 |
| Verify | `openlogos verify` | 提案级验收 |
| Status | `openlogos layered status` | 只读：档位、集合预览、全量回归提醒 |
| Config | `logos/logos.config.json` | `verify.layered.tier`、`proposal_only` |
| Plan | 三层集合计算 | 按档位算出 P、扩大级别与原因（verify、切片状态派生与集合预览共用） |
| Slice | 切片状态派生 | checkpoint 的 eligible 与 pending |
| History | 验收历史中央索引 | 全量回归提醒的数据来源；记录档位 |
| Git | 本地 git | 提案起点、改动文件、提交的祖先关系（只读本地） |
| Runner | 项目的测试入口 | 按注入的清单执行 |
| Report | 验收报告与 JSON 输出 | 档位、范围、空集合原因、全量回归提醒 |

### 前置条件

- 项目已初始化，分层验收已开启（`verify.layered.enabled: true`），命令在项目根执行。
- 简易档经 `openlogos layered enable --lite [--proposal-only]` 写入；配置中没有 `tier` 时为完整档。
- 测试入口按清单选文件时才省时（EX-13.160）。

### 成功后置条件

- 简易档下，提案起点可用、未要求全量的提案，其验收只执行集合内的用例，声明不可用不改变这一点。
- 集合为空的提案没有通过验收，也没有执行任何预跑命令。
- 读取集合预览没有写任何文件。
- 分层开启的每次提案级验收、`layered status` 与 `status` 都给出全量回归提醒；提醒不影响门禁结论。

### 时序图

```mermaid
sequenceDiagram
    participant Agent
    participant User
    participant Status
    participant Verify
    participant Config
    participant Plan
    participant Slice
    participant Git
    participant History
    participant Runner
    participant Report

    Agent->>Status: Step 1 openlogos layered status --format json
    Status->>Config: Step 2 读取档位（tier、proposal_only 的生效值）
    Status->>Plan: Step 3 计算三层集合（与 verify 同一份计算）
    Plan->>Git: Step 4 提案起点与改动文件
    Plan-->>Status: P、扩大级别与原因
    Status->>Slice: Step 5 有切片清单时取当前 eligible 与 pending
    Status-->>Agent: Step 6 plan（eligible_test_ids、pending_test_ids、gate_block）
    Agent->>Runner: Step 7 只运行清单内用例对应的测试（自测，不经 verify）
    User->>Verify: Step 8 openlogos verify
    Verify->>Config: Step 9 读取档位
    Verify->>Plan: Step 10 计算三层集合
    alt 没有活跃提案 / 提案起点不可用 / 声明 shared_change: true
        Plan-->>Verify: 扩大到全量
    else 简易档且声明不可用
        Plan-->>Verify: 不扩大；警告 layered_declaration_not_expanded
    else 完整档且声明不可用
        Plan-->>Verify: 扩大到按模块（既有规则）
    end
    Verify->>Verify: Step 11 环境预检
    alt 未扩大到全量且 P 为空
        Verify->>Report: Step 12 FAIL layered_set_empty（不执行预跑命令）
    else P 不为空
        Verify->>Runner: Step 13 注入清单并执行
        Runner-->>Verify: 结果
        Verify->>Verify: Step 14 核对与门禁判定
    end
    Verify->>History: Step 15 读取全部记录
    Verify->>Git: Step 16 判断提交的祖先关系
    Verify->>Verify: Step 17 计算全量回归提醒（含本次运行）
    Verify->>History: Step 18 写入本次记录（layers 摘要带 tier）
    Verify->>Report: Step 19 报告与 JSON：档位、范围、全量回归提醒
```

### 步骤说明

1. agent 在交付前执行 `openlogos layered status --format json`。命令只读。
2. `status` 读取 `verify.layered` 的生效值：`tier` 缺省 `full`；`proposal_only` 只在 `tier` 为 `lite` 时生效。
3. 分层开启且有活跃提案时，`status` 调用 verify 使用的同一份三层集合计算。
4. 集合计算读取提案起点到工作区的改动文件；起点不可用时按第 1 级扩大到全量，两个档位相同。
5. 有切片清单时，`status` 调用同一份切片状态派生，得到当前 eligible 与 pending。
6. `status` 输出 `plan`：档位、扩大级别及原因、`eligible_test_ids`、`pending_test_ids`、`gate_block`。没有写任何文件。
7. agent 只运行 `plan.eligible_test_ids` 对应的测试作为自测；不为取清单运行 `openlogos verify`。
8. 用户、宿主或 CI 发起 `openlogos verify`（正式验收）。
9. verify 读取档位。
10. verify 计算三层集合：第 1 级全量的三种情形在两个档位下都生效；声明不可用时完整档扩大到按模块，简易档不扩大并给出警告 `layered_declaration_not_expanded`；只跑本提案用例时 P 只取 C。
11. 环境预检照旧，使用本次要执行的命令组。
12. 未扩大到全量且 P 为空时，门禁 FAIL、原因 `layered_set_empty`：不执行预跑命令，不读取结果文件。直接进入 Step 15。
13. P 不为空时注入清单并执行预跑命令；只跑本提案用例时不做主链路结构判定。
14. 核对结果并判定门禁，规则与既有分层验收相同。
15. verify 读取验收历史中央索引的全部记录。
16. verify 经只读本地的 git 调用判断各记录的提交与当前 HEAD、依据记录之间的祖先关系。
17. verify 计算全量回归提醒，把本次运行的结论按同一规则计入。
18. verify 写入本次验收历史记录；`layers` 摘要带 `tier`，记录带本次采集的 `inputs_dirty`（与 Step 17 计算提醒时用的是同一个值）。
19. 报告与 JSON 给出档位、是否只跑本提案用例、验收范围与全量回归提醒；提醒不改变门禁结论与退出码。

### 异常与边界

#### EX-13.146：简易档下声明缺失、未填写、无法评估或引用不存在的场景
- 扩大级别为 `none`；`layers.expansion.reasons` 中没有 `declaration_missing`、`declaration_invalid`、`assessment_unknown`、`scenario_unknown`、`module_scope_unavailable`。
- `layers.declaration` 照常给出状态；`warnings` 有 `layered_declaration_not_expanded`。
- 声明中结构合法且存在的场景照常计入受影响场景。

#### EX-13.147：同一项目改用完整档
- 同样的提案在完整档下按既有规则扩大到按模块；单模块项目即全量，原因含 `module_scope_unavailable`。两个档位的差别只在这一级。

#### EX-13.148：简易档下提案起点不可用
- 不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达或差异计算失败时，扩大到全量，原因 `base_ref_unavailable`；只跑本提案用例时也一样。
- 与 EX-13.146 用同一个两场景项目对照：起点可读且缺声明时只执行选中的用例；起点不可用时执行全部用例。

#### EX-13.149：简易档下没有活跃提案或声明 `shared_change: true`
- 扩大到全量，原因分别为 `no_active_change`、`shared_change_declared`，与完整档相同。

#### EX-13.150：只跑本提案用例
- 未扩大到全量时 P = C；`layers.total` 与 `layers.execution` 只含本提案用例。
- `layers.affected`、`layers.main_path` 照常输出计算结果；报告中这两层标注「未执行」。
- 共享路径改动没有覆盖声明时照常给出警告。

#### EX-13.151：只跑本提案用例时主链路小节写错或超限
- 不判 `main_path_invalid`、`main_path_over_limit`；问题仍列在 `layers.main_path.problems`。
- 本提案用例同时列在主链路小节、首跑失败复跑通过时，按普通偶发处理，不判 `main_path_flaky`。

#### EX-13.152：简易档下没有主链路小节
- MP 为空，不判 FAIL；P = C ∪ A。小节存在但写错或超限时仍在执行预跑命令之前判 FAIL（只跑本提案用例除外）。

#### EX-13.153：集合为空
- 分层开启（两个档位）、未扩大到全量、P 为空：门禁 FAIL，原因 `layered_set_empty`；不执行预跑命令，`summary` 各计数为 0，验收历史 `result_source` 为 `none`，不写 `VERIFY_PASS`。
- 报告写明三层各自为空，并提示补充用例、声明受影响场景，或声明 `shared_change: true`。
- 结果文件不存在时同样判 `layered_set_empty` 并写报告与验收历史，不以 `NO_TEST_RESULTS` 中止，也不创建结果文件；已有的结果文件字节不变。
- 活跃提案上照常追加 `LOOP_ITERS`（不属于免计次原因）。

#### EX-13.154：集合为空与其他执行前原因同时成立
- 优先级：环境预检类原因 → `test_change_set_invalid` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`。

#### EX-13.155：扩大到全量时集合为空的判定不适用
- 扩大到全量、或分层未开启时不判 `layered_set_empty`；这两种情形下「没有结果账本」「没有用例定义」的既有早退出口照旧。
- 判 `layered_set_empty` 时不读取结果文件，这两个早退出口不适用：结果文件不存在与已有旧结果文件时结论相同（EX-13.153）。

#### EX-13.156：切片 checkpoint 的基线部分
- `baseline` 范围：基线部分取「(A ∪ MP) 去掉 pending」，A 按档位取值——简易档下声明不可用不扩大；只跑本提案用例时基线部分为空。
- `owned` 范围：不受档位影响。
- 集合为空按提案集合 P 判定，不按 checkpoint 的执行集合判定。

#### EX-13.157：集合预览与正式验收一致
- 配置、提案文件与工作区没有变化时，`plan.eligible_test_ids` 与随后 verify 的 `layers.execution.ids` 相同。
- 读取 `plan` 前后，验收历史、`SLICE_CHECKPOINTS.jsonl`、`VERIFY_PASS` / `VERIFY_FAIL`、`LOOP_ITERS` 与结果文件都没有变化。

#### EX-13.158：多切片提案的集合预览
- 两片各有一个新增用例、从没有任何验收历史开始：第一片的 `plan.eligible_test_ids` 不含第二片的用例，第二片的用例在 `pending_test_ids`。
- `owned` 范围且提案声明 `shared_change: true`（扩大级别 `full`）时，第一片的清单仍只有第一片的 owned 用例；全量只在 final verify 执行。
- 全部切片确认后 `verify_mode` 为 `final`，清单等于 P（扩大到全量时为全部自动化用例）。

#### EX-13.159：集合预览不可用或会在执行前判 FAIL
- 分层未开启或没有活跃提案：`plan` 为 `null`。
- 切片清单无效等使执行集合算不出：`plan.available` 为 `false`，`reason` 给出原因，两个 ID 数组为 `null`。
- 此刻运行 verify 会以 `test_change_set_invalid`、`main_path_invalid`、`main_path_over_limit` 或 `layered_set_empty` 判 FAIL 时，`plan.gate_block` 给出该原因；`plan` 不含环境预检。

#### EX-13.160：存量项目没有接入按清单选文件的入口
- 测试命令直接运行测试框架：开启简易档后门禁结论正确，但全部测试文件都被启动；上报了集合外结果时 verify 给出 `layered_runner_not_narrowed`，`layered status` 报告入口未收窄。
- 按 `spec/test-results.md`「按清单选文件的测试入口」接入后，只有被选中用例所在的测试文件被启动；`layered status` 报告入口已收窄。
- 证据是每个测试文件各自留下的执行记录，不是门禁 PASS 或报告中的用例数。

#### EX-13.161：全量回归提醒——当前代码线在本平台没有发布级通过记录
- `release_commit` 为 null；当前代码线上有过提案级通过的提案全部计入未覆盖；文字说明尚无发布级通过记录。

#### EX-13.162：全量回归提醒——发布级通过覆盖了部分提案
- 提案级通过记录的提交等于依据记录的提交或是其祖先：已覆盖。提交在依据记录之后：未覆盖。
- 提案级记录的提交号与依据记录相同：按该记录的 `inputs_dirty` 判断——`false` 已覆盖，`true` 未覆盖，`null` 或没有该字段时未覆盖并列入 `unconfirmed`。
- `inputs_dirty` 与发布级验收用同一口径（未跟踪且未忽略的文件算改动，验收产物等 lifecycle 路径不算），由提案级 verify 在采集提交快照时采集并写入验收历史；不使用既有的 `commit.dirty`。

#### EX-13.163：全量回归提醒——另一分支或另一平台的记录
- 另一分支上不包含该提案提交的发布级通过，不消除当前代码线上的未覆盖。
- 另一平台的发布级通过不计入。
- 另一分支上同一提案较晚的提案级通过不参与选择：先筛出当前代码线上的记录，再取最近一次。
- 一条当前代码线记录都没有的提案计入 `unattributed`，不计入未覆盖数。

#### EX-13.164：全量回归提醒无法计算
- 不是 git 仓库或 HEAD 不能解析：`release_debt` 为 null，`release_debt_reason` 为 `not_git_repository`。
- 判断祖先关系的 git 调用失败或超时：`ancestry_unavailable`。
- 两种情形下门禁结论与退出码都不受影响。

#### EX-13.165：切片 checkpoint 的通过不算提案通过
- 计算全量回归提醒时，`verify_mode` 为 `slice-checkpoint` 的记录不作为提案级通过记录；提案的 final verify 通过后才计入。

#### EX-13.166：档位字段取值非法
- `tier` 不是 `full` / `lite`、`proposal_only` 不是布尔：按缺省值处理，`warnings` 有 `layered_config_invalid` 并指出字段；不改变门禁结论。
- `proposal_only: true` 而 `tier` 不是 `lite`：不生效，不告警。

#### EX-13.167：旧验收历史记录没有档位
- `layers` 摘要没有 `tier` 的记录按 `full` 读取；`tier` 存在但取值非法的记录按损坏记录处理。

#### EX-13.168：存量项目升级
- 未开启分层的项目：输出与引入前相同。
- 已开启、配置中没有 `tier` 的项目：按完整档；扩大规则不变，多出空集合判定与新增字段。

### 追溯

- 需求：AC-LAYERED-LITE-01、03～08、10～13、16、17。
- 功能规格：§2.118.1～§2.118.5、§2.118.7～§2.118.9、§2.118.11；修改 §2.109.2、§2.109.7、§2.109.10、§2.113.2。
- 规范：`spec/test-results.md`「分层验收简易档（layered-lite-tier）」、`spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」。
- 测试：`core-S13-test-cases.md`「S13 分层验收简易档测试（layered-lite-tier）」（UT-S13-399～438、ST-S13-81～90）。

## S13 分层验收：声明不可用与提案起点不可用判失败（layered-decl-fail-and-flow-timeline）

> 来源变更：layered-decl-fail-and-flow-timeline（openlogos #20；决策 C01、C02）。规则权威见功能规格 §2.120。
>
> **与既有小节的关系**：「S13 分层验收：提案级三层集合」「S13 共享路径的覆盖声明（shared-path-declared-coverage）」「S13 分层验收简易档」中「声明缺失、非法、无法评估、场景不存在 → 扩大到按模块 / 不扩大并给出警告」「提案起点不可用 → 扩大到全量」「按模块限定范围不可用 → 扩大到全量」的结论自 0.16.39 起不再成立，以本节为准；简易档小节的 EX-13.146～EX-13.148 由本节 EX-13.169～EX-13.172 取代。没有活跃提案、声明 `shared_change: true`、共享路径覆盖声明、集合为空、主链路、收窄通道、发布级验收都不变。

### 场景目标

分层开启时，提案自身的缺陷（声明不可用、提案起点不可用）在验收时被指出并要求修正，而不是用多跑的用例把它盖住；验收范围只由提案的声明决定。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| User | 用户、CI 或 AI 代理 | 发起 `openlogos verify`、`openlogos layered status`，修正提案 |
| Verify | `openlogos verify` | 提案级验收（final 与切片 checkpoint） |
| Decl | 声明可用性判定 | 读取提案「受影响场景」段，给出状态与具体问题（与 change-lint 同源） |
| Git | 本地 git | 提案起点与改动文件（只读本地） |
| Plan | 三层集合计算 | 算出 P、扩大级别与执行前原因（verify、切片状态派生与集合预览共用） |
| Loop | 修复迭代账本 `LOOP_ITERS` | 决定本次是否计次 |
| Runner | 项目的测试入口 | 只在没有执行前原因时被调用 |
| Report | 验收报告与 JSON 输出 | 原因、具体问题与处理办法 |

### 前置条件

- 项目已初始化，分层验收已开启（完整档或简易档），有活跃提案，命令在项目根执行。

### 成功后置条件

- 声明不可用或提案起点不可用、且未声明 `shared_change: true` 的提案没有通过验收，也没有执行任何预跑命令；报告写明了具体问题与处理办法。
- 修正后的提案按声明的范围验收，没有扩大到按模块或全量。

### 时序图

```mermaid
sequenceDiagram
    participant User
    participant Verify
    participant Plan
    participant Git
    participant Decl
    participant Loop
    participant Runner
    participant Report

    User->>Verify: Step 1 openlogos verify
    Verify->>Plan: Step 2 计算三层集合
    Plan->>Git: Step 3 提案起点到工作区的改动文件
    Plan->>Decl: Step 4 读取「受影响场景」声明
    alt 没有活跃提案 / 共享标志为真
        Plan-->>Verify: 扩大到全量
    else 起点不可用
        Plan-->>Verify: 执行前原因 layered_base_ref_unavailable（带起点原因）
    else 声明不可用
        Plan-->>Verify: 执行前原因 layered_declaration_unusable（带声明状态与问题）
    else 都可用
        Plan-->>Verify: P、扩大级别 none
    end
    Verify->>Verify: Step 5 环境预检
    alt 有执行前原因
        Verify->>Report: Step 6 FAIL（不执行预跑命令、不读结果文件）
        Verify->>Loop: Step 7 起点不可用不计次；声明不可用计次
    else 没有
        Verify->>Runner: Step 8 注入清单并执行
        Runner-->>Verify: 结果
        Verify->>Report: Step 9 门禁判定与报告
    end
    User->>User: Step 10 按报告修正声明或处理起点后重新验收
```

### 步骤说明

1. 用户、宿主或 CI 在分层开启的项目中发起 `openlogos verify`（或切片 checkpoint）。
2. verify 调用三层集合计算；`layered status` 的 `plan` 调用同一份计算，结论一致。
3. 集合计算读取提案起点到工作区的改动文件：不是 git 仓库、guard 缺 `baseRef`、`baseRef` 本地不可达、差异计算失败或超时，都记为起点不可用，不从远端取回对象。
4. 集合计算读取声明：`missing`、`invalid`、`unknown`、`scenario_unknown` 记为声明不可用；共享标志能读出为 `true` 时不论其余部分。
5. 没有活跃提案或共享标志为真时扩大到全量，不判下面两种失败；否则起点不可用、声明不可用依次成为执行前原因；都可用时扩大级别为 `none`，按本提案用例、受影响场景与主链路计算 P。
6. 环境预检照旧。之后有执行前原因时门禁 FAIL：起点在前、声明在后、主链路与空集合再后（`test_change_set_invalid` 仍排在最前）；不执行预跑命令、不读取结果文件，历史 `result_source` 为 `none`；报告写明原因、起点原因或声明状态与具体问题、处理办法。
7. 原因为 `layered_base_ref_unavailable` 时不向 `LOOP_ITERS` 追加行；为 `layered_declaration_unusable` 时照常追加。
8. 没有执行前原因时注入清单并执行预跑命令。
9. 核对结果并判定门禁，规则不变。
10. 用户按报告修正「受影响场景」段（或取回起点提交、关闭分层、声明 `shared_change: true`）后重新验收。

### 异常与边界

#### EX-13.169：声明缺段
- 门禁 FAIL `layered_declaration_unusable`；`layers.declaration.status` 为 `missing`；报告提示补「受影响场景」段。两个档位相同。

#### EX-13.170：声明结构无效或引用不存在的场景
- `invalid`：`layers.declaration.detail` 列出每个问题（如 `assessment` 为 `pending`、`reason` 为空、编号重复）。
- `scenario_unknown`：`detail` 列出不存在的场景编号。
- 两种情形都判 `layered_declaration_unusable`；声明中结构合法且存在的场景照常列在 `layers.affected.scenarios`，但不执行。

#### EX-13.171：声明 `assessment: unknown`
- 判 `layered_declaration_unusable`；报告提示逐个评估后改为 `assessed`，说不清波及范围时声明 `shared_change: true`。

#### EX-13.172：提案起点不可用
- 判 `layered_base_ref_unavailable`；`layers.base_ref.code` 为 `not_git_repository`、`base_ref_missing`、`base_ref_unreachable` 或 `diff_failed`，`detail` 带超时、本地缺对象等证据。
- 处理办法按原因给出：`diff_failed` 重新验收；`base_ref_unreachable` 先取回该提交；`base_ref_missing`、`not_git_repository` 关闭分层验收或声明 `shared_change: true`。
- 不连接远端、不改写 guard；不计入修复迭代。`layers.shared_paths` 不出现。

#### EX-13.173：声明 `shared_change: true`
- 不论声明其余部分与提案起点是否可用，扩大到全量（`shared_change_declared`），执行全部自动化用例，不判这两种失败。

#### EX-13.174：起点与声明同时不可用
- `gate.reason` 为 `layered_base_ref_unavailable`；`layers.declaration` 仍给出声明状态，报告同时列出两类问题。

#### EX-13.175：与其他执行前原因同时成立
- 优先级：环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`。

#### EX-13.176：切片 checkpoint
- 与 final 相同地在执行前判 FAIL，不写本片的 PASS checkpoint；`layered status` 的 `plan.gate_block` 给出同一原因。

#### EX-13.177：不变的情形
- 没有活跃提案：扩大到全量（`no_active_change`）。
- `openlogos verify --release`：全量发布级验收，不判这两种失败。
- 分层未开启：不输出 `layers`，范围与此前相同。

#### EX-13.178：修正后重新验收
- 声明改为合法的 `assessed` 后，扩大级别为 `none`，P 按声明计算；不出现按模块扩大，`layers.expansion.level` 只取 `none` 或 `full`；不再给出 `layered_declaration_not_expanded`。

### 追溯

- 需求：AC-LAYERED-STRICT-01～11。
- 功能规格：§2.120.1～§2.120.4、§2.120.6；修改 §2.109.7、§2.109.10、§2.117.3、§2.118.2、§2.118.7。
- 规范：`spec/test-results.md`「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」、`spec/cli-json-output.md`「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」。
- 测试：`core-S13-test-cases.md`「S13 分层验收声明与起点不可用判失败测试（layered-decl-fail-and-flow-timeline）」。

## S13 分层验收两档（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（openlogos #22；决策 C01～C03）。规则权威见功能规格 §2.121。
>
> **与既有小节的关系**：「S13 分层验收：提案级三层集合」中「声明的场景并入受影响场景」、「S13 分层验收简易档」中「简易档的集合与完整档相同」「只跑本提案用例」、「S13 分层验收：声明不可用与提案起点不可用判失败」中「两个档位相同」的结论，自 0.16.40 起以本节为准。没有活跃提案、主链路、空集合、收窄通道、发布级验收、完整档的两种判失败都不变。

### 场景目标

分层验收只有两个档位：简易档的提案级验收只执行本提案用例与主链路用例；完整档另执行有 delta 的受影响场景。只在声明里写了、却没有任何 delta 的场景不拖长验收。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| User | 用户、CI 或 AI 代理 | 发起 `openlogos verify`、`openlogos layered status` |
| Verify | `openlogos verify` | 提案级验收（final 与切片 checkpoint） |
| Config | `normalizeLayeredConfig` | 读出 `tier`；残留的 `proposal_only` 只产生警告 |
| Plan | 三层集合计算 | 按档位算出 P 与执行前原因（verify、切片状态派生与集合预览共用） |
| Scope | 按模块限定范围（§2.96） | 只决定 `data.scope`、命令组与 owned checkpoint 的范围内用例 |
| Runner | 项目的测试入口 | 收到清单后只执行清单内的用例 |
| Report | 验收报告与 JSON 输出 | 写明本档位的范围 |

### 前置条件

- 项目已初始化，分层验收已开启，有活跃提案，命令在项目根执行。

### 成功后置条件

- 简易档：执行的用例恰为本提案用例与主链路用例；声明与提案起点不影响结论。
- 完整档：执行的用例为本提案用例、有 delta 的场景（及共享路径覆盖的场景）的全部自动化用例与主链路用例；只来自声明的场景没有额外纳入用例。
- 报告与 JSON 如实写明本档位的范围。

### 时序图

```mermaid
sequenceDiagram
    participant User
    participant Verify
    participant Config
    participant Scope
    participant Plan
    participant Runner
    participant Report

    User->>Verify: Step 1 openlogos verify
    Verify->>Config: Step 2 读取 tier（残留 proposal_only 记警告）
    Verify->>Scope: Step 3 按模块限定范围（按 §2.96.2 的既有顺序）
    Verify->>Plan: Step 4 计算三层集合
    alt 简易档
        Plan-->>Verify: Step 5 P = C ∪ MP；受影响场景为空，声明 not_evaluated
    else 完整档
        Plan-->>Verify: Step 6 P = C ∪ A′ ∪ MP；只来自声明的场景列出、不纳入
    end
    Verify->>Verify: Step 7 环境预检与执行前原因
    Verify->>Runner: Step 8 注入清单并执行
    Runner-->>Verify: 结果
    Verify->>Report: Step 9 门禁判定，报告写明本档位的范围
```

### 步骤说明

1. 用户、宿主或 CI 在分层开启的项目中发起 `openlogos verify`（或切片 checkpoint）；`layered status` 的 `plan` 走同一份计算，以 guard 的 `activeChange` 取活跃提案名。
2. 读出 `tier`（缺省 `full`）。配置中残留 `proposal_only` 时不生效，记警告 `layered_proposal_only_ignored`，写明实际档位。
3. 按模块限定范围按 §2.96.2 的既有顺序计算：`--all` 直接取全部模块；多模块且有模块声明 `paths` 时读取提案起点、不可用时回落；否则未启用。它不改变分层选集。
4. 三层集合计算按档位取输入。
5. 简易档：只读 C 与 MP，不读声明、不计算提案起点与改动文件；P = C ∪ MP；`layers.affected` 为空，`layers.declaration.status` 为 `not_evaluated`。
6. 完整档：照旧读取声明、起点与改动文件；声明或起点不可用时按 §2.120 判失败；否则 A′ 只取 `sources` 含 `delta` 或 `shared_path` 的场景，只来自声明的场景列出但不纳入。
7. 环境预检照旧；执行前原因：简易档只剩 `test_change_set_invalid`、主链路结构、主链路超限、空集合；完整档另有起点、声明两项。
8. 没有执行前原因时注入清单并执行预跑命令。
9. 核对结果并判定门禁；报告的「验收范围」写明：简易档「简易档不评估受影响场景，相关场景由完整档或发布级验收覆盖」；完整档单列只来自声明的场景「该声明未额外纳入用例」。

### 异常与边界

#### EX-13.179：简易档、声明写坏或提案起点不可用
- 不判 `layered_declaration_unusable` 与 `layered_base_ref_unavailable`；执行集合与声明可用、起点可用时相同；没有 `layers.base_ref`、`layers.shared_paths`。

#### EX-13.180：简易档、声明 `shared_change: true`
- 不扩大到全量，集合仍为 C ∪ MP。需要全量时改用完整档或执行发布级验收。

#### EX-13.181：完整档、只来自声明的场景含主链路用例
- 该主链路用例经 MP 照常执行，同场景的其余既有用例不执行；报告写「该声明未额外纳入用例」。

#### EX-13.182：完整档、共享路径覆盖的场景没有 delta
- 改动命中项目在 `shared_paths` 中配置的路径时，覆盖场景整场执行（用户确认的唯一例外）。

#### EX-13.183：配置残留 `proposal_only: true`
- 执行集合只由 `tier` 决定；给出警告 `layered_proposal_only_ignored` 并写明实际档位。`tier: "full"` 或缺省时为完整档。

#### EX-13.184：简易档与按模块限定范围并存
- 多模块且有模块声明 `paths`、起点缺失时，模块范围回落 `fallback-full`，简易档集合不变、不判失败；显式 `--all` 时 `data.scope.mode` 为 `all`、不读起点；单模块配置了 `verify.modules.core` 时不读起点、没有 `data.scope`。

#### EX-13.185：简易档、本提案没有用例且没有主链路用例
- 集合为空，按 §2.118.4 判 `layered_set_empty`。

### 追溯

- 需求：AC-LAYERED-TWO-TIER-01～09；功能规格：§2.121。
- 测试：`core-S13-test-cases.md`「S13 分层验收两档测试（layered-two-tier-scope）」。

## S13 按清单选文件：jest 与 JUnit（test-runners-jest-junit）

> 来源变更：test-runners-jest-junit（Team 需求池 openlogos #16、#17）。规则权威见功能规格 §2.122。本节在「S13 按清单选测试文件（select-eligible-test-files）」之上，补充 jest 与 Java（JUnit，Maven / Gradle）项目的测试入口如何收窄；verify 与 `openlogos select-tests` 的步骤不变。

### 场景目标

verify 把本次执行集合交给 jest 或 Java 项目的测试命令之后，测试入口只启动清单内的用例：jest 只加载选中的测试文件并跳过其中清单外的叶用例；Java 在项目原有的测试发现与排除规则之内，由过滤器排除清单外的测试方法。拿不准时执行原测试命令。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| Verify | `openlogos verify` | 注入清单、执行预跑命令、读取结果并判定门禁；本场景不改它 |
| Entry | 测试入口 | jest 或 Maven / Gradle 的 Node 入口，按 `spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit」模板编写 |
| Select | `openlogos select-tests` | 只读命令：读清单、找文件、输出结果 |
| Runner | jest / Maven / Gradle | 测试框架或构建工具 |
| Filter | jest 测试环境 / JUnit Platform 发现后过滤器 | 已收窄时按叶用例或测试方法本名的编号筛选 |
| Reporter | TypeScript reporter / JUnit Platform 结果监听器 | 把已执行用例的结果写入结果文件 |

### 时序图

```mermaid
sequenceDiagram
    participant Verify
    participant Entry
    participant Select
    participant Runner
    participant Filter
    participant Reporter

    Verify->>Entry: Step 1 执行预跑命令，注入 OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS
    Entry->>Entry: Step 2 解析清单：没有清单执行原测试命令；空清单清空结果并以 0 退出
    Entry->>Select: Step 3 select-tests --include … --format json
    Select-->>Entry: Step 4 narrowed 与 files
    Entry->>Entry: Step 5 清空结果文件，设置 OPENLOGOS_TEST_RESULTS_RESET=1 与 OPENLOGOS_SELECTED_TEST_FILES
    Entry->>Runner: Step 6 jest：原命令加 --runTestsByPath 与选中文件的真实路径；Java：项目原测试命令（Gradle 带 --rerun）
    Runner->>Filter: Step 7 收集完成后、运行之前筛选
    Filter-->>Runner: Step 8 清单外与没有编号的叶用例 / 测试方法不启动
    Runner->>Reporter: Step 9 已执行用例的结果
    Reporter-->>Verify: Step 10 结果文件（只追加）
```

### 步骤说明

1. verify 执行项目的预跑命令（指向测试入口），环境中带本次执行集合。
2. 入口自己解析清单：没有清单时执行原测试命令；空清单时不调用命令、不启动测试框架或构建工具，把结果文件清空为零行，以 0 退出。
3. 非空清单：入口以参数数组调用 `openlogos select-tests`，`--include` 为项目的测试文件名 glob（jest 如 `*.test.ts`；Java 如 `*Test.java`）。
4. 命令返回 `narrowed` 与 `files`；命令不可用、不收窄或文件为空时，入口执行原测试命令。
5. 入口清空结果文件一次，设置 `OPENLOGOS_TEST_RESULTS_RESET=1`；已收窄时另设置 `OPENLOGOS_SELECTED_TEST_FILES`（选中文件的 JSON 数组）。
6. jest：原命令加 `--runTestsByPath` 与每个选中文件的真实路径（解析符号链接后，各为一个参数），jest 只加载这些文件并仍按自己的发现规则检查。Java：执行项目原测试命令，不传类或方法参数；Gradle 的原命令带 `--rerun`。一次启动的完整负载（参数中的路径加环境变量中的文件列表）超过上限时执行原测试命令。
7. 收集完成之后、任何用例运行之前，筛选启用（只在已收窄时）：jest 测试环境在 `run_start` 事件中遍历用例树；JUnit Platform 在发现后调用过滤器。
8. jest：叶用例自己名称中的第一个编号不在清单内或没有编号的，标记跳过；整组跳过的分组不运行钩子。Java：来源为方法的描述符（含测试模板方法）按方法本名的编号筛选，结构容器放行，空容器被剪掉。
9. 已执行的用例照常上报；reporter 不按清单丢弃结果。
10. 结果文件只追加；verify 按既有规则核对与判定。

### 异常与边界

#### EX-13.186：jest 分组名带清单内编号
- 组内以别的编号命名与没有编号的用例不被连带执行；只看叶用例自己的名称。

#### EX-13.187：jest 选中文件不在 jest 的发现范围内
- 例如被 `testPathIgnorePatterns` 排除：该文件不被加载。全部选中文件都如此时 jest 以「没有找到测试」非零退出，按 §2.109.8 既有规则计入退出状态；清单内用例没有结果时 verify 按未覆盖判 FAIL。

#### EX-13.192：jest 文件头声明了原生测试环境
- `@jest-environment node` 这类声明优先于配置，文件不经过模板环境，收窄时其中清单外的用例照样执行。接入时把冗余声明删除，或改为指向包装相应基类的模板环境（§2.122.4）。

#### EX-13.193：jest 选中文件旁有仅大小写不同的文件
- 区分大小写的文件系统上，`--runTestsByPath` 按精确路径加载，仅大小写不同的文件不被加载。

#### EX-13.194：@TestFactory 生成动态用例时抛错
- 包括第一个动态用例之前：工厂方法容器自身的失败归入该编号，结果为一行 `fail` 附 `error`。

#### EX-13.188：Java 清单外的测试模板方法
- `@RepeatedTest`、`@ParameterizedTest`、`@TestFactory` 方法不在清单内时整体排除，调用不生成，方法体不执行；在清单内时每次调用都执行，结果合并为一行上报（任一次失败即 `fail`）。

#### EX-13.189：Java 被项目排除的类含清单编号
- 入口不传 `-Dtest` / `--tests`，项目原有的 `excludes` 与 `filter` 照常生效，被排除的类不执行；清单内该编号没有结果，verify 按未覆盖判 FAIL，不会误判通过。

#### EX-13.190：Gradle 连续两次相同或不同的清单
- 原命令带 `--rerun`，每次都执行测试任务，结果文件是本次的结果。

#### EX-13.191：Java 方法名里没有可识别的编号
- 已收窄时该方法被排除；未收窄时照常执行但不上报。

### 追溯

- 需求：AC-TEST-RUNNERS-01～11；功能规格：§2.122。
- 规范：`spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」。

## S13 两款 CLI 的分层验收开关保护自检

### 场景目标

在用户变更分层开关前确认项目中的守卫资产和注册仍有效。

### 参与者

用户、layered 命令、安装检查器、注册表与项目文件。

### 前置条件

用户查询分层状态或本人在终端请求开关变更。

### 成功后置条件

状态查询和写入前检查对相同输入给出相同的安装原因与失败路径，其他门禁保持原判定。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant L as 分层命令
    participant I as 安装检查器
    participant P as 项目
    U->>L: status 或本人请求启用、关闭
    L->>I: 解析工具集合并核对同步戳
    I->>P: 对比运行文件、注册和禁用状态
    I-->>L: 返回安装结论及相对路径
    alt 查询
        L-->>U: 只读展示安装情况
    else 检查不通过
        L-->>U: 拒绝修改并提示修复
    else 安装通过
        L->>L: 继续原开关前置检查
    end
```

### 步骤说明

1. 共用 §2.113.8A 的工具解析和错误优先级。all 展开两端，未选项目不新增检查。
2. Antigravity 核对两种事件、入口、覆盖工具范围、显式启用状态及公共文件。Pi 核对可发现的扩展路径、入口及公共文件，识别明确禁用或缺失。不得执行用户脚本。
3. 安装通过只允许继续原自检。它不证明会话活跃，合法终端操作不要求正在运行客户端。两端 AI 对启用、简易启用、关闭命令一律阻断。

### 异常与边界

#### EX-13.401：同步戳有效但入口已变

运行文件摘要不符走 guard_asset_drift，注册缺失或禁用走 hook_not_registered。两者共存按既有优先级返回。

#### EX-13.402：旧同步戳

先报告 stamp_missing、stamp_stale 或 stamp_invalid。不能只因公共技能存在而跳过。

#### EX-13.403：开关检查失败

配置内容和时间不变。保留原有活跃提案限制及其他宿主的判据。

### 追溯

AC-AP-06，UT-S13-471、UT-S13-472、ST-S13-471。对应功能规格 §2.132 与 `core-S13-test-cases.md`。
