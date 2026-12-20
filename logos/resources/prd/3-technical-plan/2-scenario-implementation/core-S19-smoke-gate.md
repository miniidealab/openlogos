# S19: 执行部署后 smoke 门禁 — 时序图

```mermaid
sequenceDiagram
    participant U as User
    participant C as OpenLogos CLI
    participant P as Proposal Workspace
    participant X as Sandbox Executor
    participant S as Smoke Runner

    U->>C: Step 1: openlogos smoke --env staging
    C->>P: Step 2: 读取活跃提案部署决策、tasks.md 和 DEPLOY_DONE
    C->>C: Step 3: 校验 proposal.md 与 [deploy] section 是否冲突
    alt 提案需要 smoke 且已部署
        C->>X: Step 4: 通过沙箱执行 smoke.command
        X->>S: Step 5: 运行 smoke
        S-->>X: Step 6: 写入 smoke-results.jsonl
        X-->>C: Step 7: 回收结果与沙箱诊断
        C->>C: Step 8: 读取 smoke 用例与结果
        C->>C: Step 9: 计算覆盖度和门禁
        C-->>U: Step 10: 写入 smoke-report.md 并输出 Gate
    else 提案无需 smoke、未部署或部署决策冲突
        C-->>U: Step 4: 输出门禁不满足、无需 smoke 或冲突说明
    end
```

## 步骤说明
1. **用户授权运行 smoke**：半自动（无 `--auto`）下由用户**明确授权**运行；全自动（`--auto`）下由 `--auto` 建立的 **standing run-scoped 授权**放行，宿主 driver 自动运行 `openlogos smoke`（约束其行为的指令文本已新增 `--auto` 例外授权），放行事件向活跃提案目录的 `GATE_AUTO_PASSED` 追加审计行。无论哪档，下文前置门禁均照常校验。
2. **CLI** 读取提案级部署决策、`tasks.md` 和 `DEPLOY_DONE`。
3. **CLI** 先校验 `proposal.md` 与 `[deploy]` section 是否冲突；冲突时不得进入 smoke。
4. **CLI** 只有在 `smoke_required: true` 且 `DEPLOY_DONE` 存在时才继续；`deployment_progress` 仅用于展示，不替代 `DEPLOY_DONE` 门禁。
5. **Smoke Runner** 根据 `smoke.sandbox_mode` 决定是否通过沙箱执行。
6. **Sandbox Executor** 只回收 `smoke.result_path` 与 `smoke.report_path`，并返回沙箱诊断。
7. **CLI** 读取用例与结果。
8. **CLI** 判断 smoke 门禁。
9. **CLI** 输出报告并暴露沙箱状态。

## --auto 全自动下的 smoke 自动运行（standing 授权）

`openlogos smoke` 是「代码已绿之后」由 CLI 驱动的盖章/发布类红线步骤之一，**非 flow gate**。其 `--auto` 行为按两档区分：

- **半自动（无 `--auto`）**：smoke 维持**人类确认点**——必须由用户明确授权后才运行 `openlogos smoke`，行为完全不变。
- **全自动（`--auto`）**：用户选 `--auto` 即对该提案建立 standing run-scoped 授权，宿主 driver **自动运行** `openlogos smoke`，无需逐步人工接入；每次放行向 `logos/changes/<slug>/GATE_AUTO_PASSED` 追加审计行（append-only，是审计、非状态源）。

**边界（强制保留）**：
- `--auto` 仅移除「人工确认运行 smoke」这一步，**不放松任何 smoke 前置门禁**：仍必须满足 `VERIFY_PASS`、`DEPLOY_DONE`、`[deploy]` 全勾、`smoke_required:true`，且 runner / reporter / dispatcher 覆盖检查与 sandbox 隔离判定一字不改。前置不满足时 `--auto` 同样不进入 smoke。
- smoke PASS 只能来自真实执行结果；`--auto` 不得为满足覆盖率追加伪造 PASS。
- smoke 不在 `loop-exhausted` 守门范围内；4 样红线（verify/smoke/archive/git push）的 standing 授权放行**不含**未收敛代码退出门。

## 异常用例
### EX-4.1: 缺少 smoke 用例
- **触发条件**：`logos/resources/test/smoke/` 没有用例。
- **期望响应**：输出错误并退出。

### EX-2.1: 提案无需 smoke
- **触发条件**：活跃提案声明 `smoke_required: false`。
- **期望响应**：不要求运行部署后 smoke，下一步应允许 archive。

### EX-3.1: 部署决策冲突
- **触发条件**：`proposal.md` 与 `tasks.md` 的部署结论不一致。
- **期望响应**：输出冲突警告并拒绝进入 smoke。

### EX-4.2: smoke sandbox always 无法隔离
- **触发条件**：`smoke.sandbox_mode=always`，但当前环境无法创建沙箱。
- **期望响应**：`openlogos smoke` 失败，输出沙箱根目录、失败原因和修复建议；不得写入通过标记。

### EX-4.3: smoke 命令写入仓库非白名单路径
- **触发条件**：`smoke.sandbox_deny_workspace_write=true`，`smoke.command` 写入仓库根目录中的非白名单路径（规范化后存在完整路径段严格等于 `node_modules` 的写入不参与本判定，见 EX-4.4；近似名称目录如 `src/node_modules-cache/**` 仍参与本判定）。
- **期望响应**：`always` 模式下 smoke FAIL；`auto` 模式下若无法阻断写入必须输出 `sandbox.status=warn`，并给出改用 `always` 的建议。

### EX-4.4: 沙箱内依赖准备写入（依赖目录豁免）
- **触发条件**：`smoke.sandbox_deny_workspace_write=true`，`smoke.command` 仅写入沙箱副本内命中豁免规则的路径——规范化并统一分隔符后存在完整路径段严格等于 `node_modules`（含 monorepo 嵌套形态如 `packages/a/node_modules/**`）。典型来源：pnpm 11 `verifyDepsBeforeRun=install` 在沙箱副本内自动 install/repair，重写 `node_modules/.bin/*`。
- **期望响应**：任一沙箱模式下均不判为非白名单写入——`always` 不因此 FAIL，`auto` 不因此 warn；`sandbox.infos` 输出一条固定信息级豁免说明，`sandbox.diagnostics` 不含该说明，文本输出以 `ℹ️` 渲染一次；`sandbox.status` 不因此改变；白名单之外的豁免路径不回收到原 workspace，快照遍历直接跳过；`smoke.result_path` 即使位于 `node_modules` 下仍被定点采集回收。沙箱执行器为 verify / smoke 共享，豁免语义、symlink 隔离与运行期写保护不变量（启动前逃逸按无法隔离处理，运行期新建/改写链接由 OS 级写保护在写入发生前阻断，写保护不可用时按能力分层 `always` 失败 / `auto` 告警，见 S13 EX-3.4）与白名单定点采集回收均与 S13 一致（见功能规格 §2.9）。豁免规则之外的非白名单写入判定不变（仍按 EX-4.3 处理）。

## smoke 前置依赖 deploy-done

`openlogos smoke` 只能在部署完成状态明确后运行。部署完成状态由 `openlogos deploy-done` 写入的 `DEPLOY_DONE` 与已全勾的 `[deploy]` section 共同表达。

smoke 的前置校验必须保持：
- 提案声明需要 smoke。
- 提案部署决策无冲突。
- `DEPLOY_DONE` 存在。
- `[deploy]` section 已全部勾选。

`openlogos smoke` 不得替代 `openlogos deploy-done` 写入部署完成 marker；如果缺少 `DEPLOY_DONE`，应提示先完成部署并执行 `openlogos deploy-done`。

重新执行 `openlogos deploy-done` 会清理旧的 `SMOKE_PASS` / `SMOKE_FAIL`，因此 smoke 结果只对应最近一次确认完成的部署。

### 前置校验的可验收契约（fail-closed 固化）

上述四项前置在 20260907 事故前只有行为描述、无实现与可验收断言——`cli/src/commands/smoke.ts` 完全没有该校验，导致缺 `DEPLOY_DONE` 时 smoke 照常执行并写入 `SMOKE_PASS`（规格已定、实现缺失）。本节把它升格为**可验收的 fail-closed 契约**。

**判定时机**：在执行 `smoke.command` 之前、进入 sandbox 之前完成，属主时序 Step 3 与 Step 4 之间的门。

**判定顺序与错误码**（固定 ①→②→③→④，命中即停，只报第一个错误码）：

| # | 前置 | 错误码 | 补救命令 |
|---|---|---|---|
| ① | `smoke_required=true` | `SMOKE_NOT_REQUIRED` | 无需 smoke，直接 `openlogos archive <slug>` |
| ② | `deployment_decision_conflict=false` | `SMOKE_DEPLOY_DECISION_CONFLICT` | 先修正 `proposal.md` / `tasks.md` 部署决策 |
| ③ | `DEPLOY_DONE` 存在 | `SMOKE_DEPLOY_NOT_DONE` | `openlogos deploy-done` |
| ④ | `[deploy]` section 全勾 | `SMOKE_DEPLOY_TASKS_INCOMPLETE` | 补齐 `[deploy]` 任务后 `openlogos deploy-done` |

**零副作用（强制）**：拒绝时不执行 `smoke.command`、不进入 sandbox、不写 `SMOKE_PASS` / `SMOKE_FAIL`、不生成 `smoke-report.md`、不追加 `smoke-results.jsonl`。错误信封写 stderr 并非零退出（`--format json` 走 `spec/cli-json-output.md` §6 通用错误 envelope），message 必须含上表对应的补救命令。

**禁止 auto-heal（红线）**：缺 `DEPLOY_DONE` 时 smoke **不得自动补写** `DEPLOY_DONE`——那会绕过半自动模式下 `deploy-done` 的人类确认点语义，并把「人确认过部署完成」与「机器推断部署完成」混为同一事实。smoke 只能拒绝，不能代写。

**两档模式语义不变**：前置校验只关命令自身的上游事实，不新增人类确认点。半自动下 smoke 仍需人类授权；`--auto` 下 standing 授权照常放行执行，但**放行的是"运行 smoke 这个动作"，不是"跳过前置门"**——前置不满足时 `--auto` 同样 fail-closed 拒绝。

**零回归边界**：四项前置全满足时放行，既有 sandbox 执行、runner / reporter 覆盖预检、gate 判定与 `gate.reason` 取值、skip 统计口径、`auto_execute` 信号逐项不变。

#### EX-19.5: 缺 DEPLOY_DONE 的 smoke 请求
- **触发条件**：活跃提案 `smoke_required=true`、部署决策无冲突，但 `DEPLOY_DONE` 不存在（人或 Agent 漏跑 `openlogos deploy-done`）。
- **期望响应**：`SMOKE_DEPLOY_NOT_DONE` 写 stderr 并非零退出，message 含 `openlogos deploy-done`。
- **副作用**：零——`smoke.command` 未执行、无 smoke marker、无报告、无 JSONL 追加。

#### EX-19.6: `[deploy]` 未全勾的 smoke 请求
- **触发条件**：`DEPLOY_DONE` 存在（历史或旁路写入），但 `tasks.md` 的 `[deploy]` section 仍有未勾条目。
- **期望响应**：`SMOKE_DEPLOY_TASKS_INCOMPLETE` 拒绝，提示补齐部署任务后执行 `openlogos deploy-done`。
- **副作用**：零。

### 与 archive 链条校验的关系

smoke 门是链条的中段，archive 链条校验（S09）是末端兜底：即使 smoke 因历史版本或旁路被绕过，`openlogos archive` 仍会在需部署且需 smoke 的提案上要求 `DEPLOY_DONE` + `SMOKE_PASS`，缺一即 fail-closed 拒绝归档。两道门叠加构成纵深防御——本次事故中两道门同时缺席，才让缺口一路走到归档。

## smoke runner / reporter / dispatcher 覆盖检查

`openlogos smoke` 在执行 `smoke.command` 后，读取 smoke 用例与结果时必须同时检查 runner 覆盖来源：

```mermaid
sequenceDiagram
    participant C as OpenLogos CLI
    participant D as Smoke Dispatcher
    participant S as Smoke Runner
    participant R as smoke-results.jsonl

    C->>D: Step 4a: 执行 smoke.command
    D->>S: Step 4b: 自动发现并运行 scripts/smoke-* runner
    S-->>R: Step 4c: 写入每个 SMOKE-* ID 的真实执行结果
    C->>R: Step 8a: 读取 smoke.result_path
    C->>C: Step 8b: 对比 defined / executed / newly_changed IDs
    alt 全部覆盖且无失败
        C-->>C: Step 9: Gate PASS
    else runner/report/uncovered 缺失
        C-->>C: Step 9: Gate FAIL + 诊断码
    end
```

### runner 接入要求

- `smoke.command` 可以直接执行单个 runner，也可以执行统一 dispatcher。
- 推荐 dispatcher 自动发现 `scripts/smoke-*.sh`、`scripts/smoke-*.mjs` 或项目声明的等效 runner。
- runner 必须使用配置声明的 `smoke.result_path` 写入 JSONL；不得写入硬编码路径后让 CLI 读取不到。
- runner 对每个实际执行的 smoke case 写入 `{ "id": "SMOKE-...", "status": "pass"|"fail"|"skip", ... }`。
- smoke PASS 只能来自真实执行结果；禁止为了满足覆盖率直接追加伪造 PASS。
- **环境不具备时必须写 skip，禁止静默零记录退出**：runner 自检发现缺第三方宿主客户端、缺历史候选制品或缺必需 env 时，必须为其**全部** owned 用例写 `status:"skip"` 记录并以成功状态退出。零记录退出会让「不适用」与「该跑没跑」在账本上同形，两者都只能表现为 uncovered。
- **skip 必须携带不适用原因**：记录中给出机器可读的缺失项（具体 env 名或制品名），供 JSON 与 `smoke-report.md` 审计；不得只写 `skip` 而不说明为何不适用。
- **一次性迁移 / 恢复类用例以终态为判据**：其被测对象是会被消费掉的外部事务，判据必须表述为「目标事务处于 completed 且 receipt 自洽」并经 `--slug` 显式寻址，不得要求目标处于某个会被消费的中间相位，也不得依赖它恰好挂在活跃 guard 下。

### Gate 判定补充
- defined 来自 `logos/resources/test/smoke/*.md`。
- executed 来自 `smoke.result_path`。
- uncovered = defined 中不存在于 executed 的 ID。
- 若 uncovered 包含当前提案新增或修改的 smoke ID，`gate.reason` 应优先表达为 `smoke_cases_uncovered`，并保留 `uncovered_cases` 列表。
- 若没有结果文件或结果文件为空，诊断应区分为 `smoke_reporter_missing`。
- 若 `smoke.command` 缺失、没有 dispatcher 或无法发现 runner，诊断应区分为 `smoke_runner_missing`。
- **默认 dispatcher 下零 runner（fix-smoke-runner-discovery-overflow）**：本提案新增或修改了 smoke 用例，`smoke.command` 是默认 dispatcher（`scripts/run-smoke.js`），而项目根 runner 搜索发现不到任何 runner 时，同样报 `smoke_runner_missing`（`runner_paths` 为空数组），不得因命令「是 dispatcher」就判为可达。这是上一条「无法发现 runner」在默认 dispatcher 下的落实，不新增诊断码。本提案没有新增或修改 smoke 用例时，不做此判定，结果不变。

### runner 发现的遍历规则（fix-smoke-runner-discovery-overflow）

适用范围：CLI 覆盖预检的**项目根 runner 搜索**（`verify` 的 `smoke_precheck` 与 `smoke` 的覆盖预检共用），以及仓内默认 dispatcher `scripts/run-smoke.js` 的 runner 发现。两处遵守同一规则：

1. **不进入目录符号链接**：遍历用不跟随链接的目录项类型判断（`readdirSync(dir, { withFileTypes: true })`）。目录项是符号链接时，仅当其目标是普通文件才收为 runner 候选；目标是目录（包括指向项目外的构建产物、发行目录）则不进入。真实目录照常递归。
2. **忽略名单不变**：按目录名忽略 `.git`、`node_modules`、`dist`、`logos`，不新增按名称猜测的条目。
3. **结果逐项累加**：遍历把同一个结果数组传入递归、逐项追加，不把子树结果展开成函数参数。遍历阶段收集的文件数量不受函数参数个数上限约束，与项目文件总数无关。最终返回的仍是按路径与名称筛选、排序去重后的 runner 列表，返回数量不随输入规模变化。
4. **读不了的子目录跳过**：子目录因权限等原因无法枚举时跳过、继续遍历其余目录，不新增诊断码。遍历过程中出现的错误不得使 `verify` / `smoke` 崩溃。
5. **命名规则与执行顺序不变**：CLI 预检仍收路径含 `scripts/` 且文件名匹配 `smoke-*.{sh,js,mjs,cjs,ts}` 的文件；dispatcher 仍按自身扩展名规则（`smoke-*.{sh,js,mjs,cjs}`）、排除自身并按路径排序执行。
6. **一次 verify 只扫描一次项目根**：`verify` 在汇总验收数据时计算一次覆盖预检结果，后续门禁判定直接使用该结果，不再重新发现 runner；输出的 `runners`、诊断与切片 checkpoint 豁免判定不变。

**不适用范围**：读取本提案新增 smoke 用例清单（遍历 `logos/changes/<slug>/deltas/test/smoke` 下的 Markdown）**保持既有行为**——跟随目录链接、不吞枚举错误。放在链接子目录里的新增用例照常计入 `changed_case_ids`，避免用例被漏读后预检提前放行。

**兼容性**：不含目录链接的项目，`runners` 列表与修复前一致。放在链接目录里的 runner 不再被预检发现，也不再被默认 dispatcher 执行；`smoke.command` 直接写出该 runner 路径时仍照常执行。若提案因此报 `smoke_runner_missing`，把 runner 移回仓内即可。

### 与 deploy-done 的关系
本检查不改变 S19 的前置门禁：仍必须先满足 `VERIFY_PASS`、`DEPLOY_DONE`、`[deploy]` 全勾和 `smoke_required=true`。runner 覆盖检查只负责判断 smoke 用例是否真的执行，不替代部署完成状态。

### 异常与边界

#### EX-19.25：项目内有指向大型构建产物的目录链接

- **触发条件**：项目目录内有指向大型构建产物的目录符号链接，或真实存在的超宽目录。参照形态为 markdown6：`release/mobile` 链接到外置盘的发行目录，约 90.8 万个文件；另有两个 Rust 构建目录 `src-tauri/target`，合计约 32 万个文件。
- **期望响应**：`openlogos verify` 与 `openlogos smoke` 正常完成，`--format json` 输出可解析的信封，退出码与结果一致。项目根 runner 搜索与默认 dispatcher 都不进入目录链接，链接目录内的 `scripts/smoke-*` 不出现在 `runners` 中，也不被 dispatcher 执行；仓内 runner 照常发现、执行并写出本轮结果。单个真实目录下文件数超过函数参数个数上限时，runner 发现正常返回。
- **副作用**：只读文件系统，不写任何持久数据；不进入链接目录，读取面只会缩小。

## smoke skip 统计口径

`openlogos smoke` 读取 `smoke-results.jsonl` 时，`status:"skip"` 表示 smoke runner 已显式处理该用例，但当前环境缺少部署目标、外部依赖或平台能力，无法执行真实断言。

结果记录字段（skip 时）：`{ "id": "SMOKE-...", "status": "skip", "detail": "<机器可读的不适用原因>", "reason_code": "<可选原因码>" }`。`detail` 给出缺失项（具体 env 名、制品名或所需平台）；`reason_code` 可选，当前唯一被门禁识别的取值为 `platform-unavailable`（当前平台不能执行该用例，如只能在 Windows 上运行的用例在 macOS 上执行）。

统计规则（全部 skip 适用）：

- skip 计入 `executed_count` 和 `skipped_count`；
- skip 对应的 `SMOKE-*` 不再计入 uncovered；
- skip 不计入 `failed_count`；
- `pass_rate_pct` 按有效通过数计算：`round((passed_count + skipped_count) / executed_count * 100)`；
- `skipped_cases` 必须继续在 JSON 和 `smoke-report.md` 中展示，供用户审计环境性跳过。

**必要用例的 skip（本提案变更用例）**：当前活跃提案新增或修改的 `SMOKE-*` 用例（`changed_cases`）是本次交付的必要证据，它们以 skip 结束即证据缺失：

- 默认判 Gate FAIL，`gate.reason` 为 `required_cases_skipped`，JSON `required_skipped_cases` 与 `smoke-report.md` 逐条列出 `{id, detail}`。缺回滚制品、缺必需 env 等可补齐的环境缺口不能冒充通过（0.15.19 code 评审修复引入，本节补入规格）。
- **平台不可执行例外**：skip 记录同时满足 `reason_code === "platform-unavailable"` 且 `detail` 为非空字符串时，按有效跳过放行，不计入 `required_skipped_cases`，改列入 JSON `platform_skipped_cases` 与 `smoke-report.md` 的「平台不可执行」独立小节（用户 2026-09-09 裁定：当前平台跑不了的用例 skip 即终态）。是否不可执行由 runner 声明，CLI 只核对声明是否完整。
- 非本提案用例（不在 `changed_cases` 内）的 skip 口径不变：不得单独导致 smoke Gate FAIL，有无 `reason_code` 均不影响。

Gate 判定边界：

- 只要存在 `fail`，smoke Gate 必须 FAIL；
- 只要存在 uncovered，smoke Gate 必须 FAIL；
- runner / reporter / dispatcher 覆盖诊断仍可使 Gate FAIL；
- 本提案变更用例存在非平台不可执行的 skip，smoke Gate 必须 FAIL；
- sandbox failure 仍可使 Gate FAIL；
- `VERIFY_PASS`、`DEPLOY_DONE`、`[deploy]` 全勾和 `smoke_required=true` 等前置门禁不因 skip 语义而放松。

`gate.reason` 优先级：`failed_cases` → 覆盖预检诊断码（`smoke_runner_missing` / `smoke_reporter_missing` / `smoke_cases_uncovered`）→ `required_cases_skipped` → `incomplete_coverage`。

该口径与 verify 对非必要用例保持一致：skip 是可见的有效通过，不是未覆盖，也不是失败；本提案的必要用例只在平台不可执行时允许以 skip 收尾。

### EX-19.7: 本提案用例因平台不可执行而 skip
- **触发条件**：`changed_cases` 内的用例结果为 `status:"skip"`，`reason_code:"platform-unavailable"`，`detail` 非空（如 `requires win32`）。
- **期望响应**：该用例不导致 FAIL；出现在 `platform_skipped_cases` 与报告的「平台不可执行」小节；其余判据全部满足时 Gate PASS。
- **副作用**：无。

### EX-19.8: 本提案用例 skip 缺原因码或 detail 为空
- **触发条件**：`changed_cases` 内的用例结果为 skip，且 `reason_code` 缺失，或 `reason_code` 为 `platform-unavailable` 但 `detail` 缺失 / 为空字符串。
- **期望响应**：Gate FAIL，`gate.reason` 为 `required_cases_skipped`（无更高优先级原因时），该用例列入 `required_skipped_cases`。
- **副作用**：无。

### EX-19.9: 本提案用例 skip 携带其他原因码
- **触发条件**：`changed_cases` 内的用例结果为 skip，`reason_code` 为 `platform-unavailable` 以外的任意值（如 `missing-artifact`）。
- **期望响应**：同 EX-19.8，判 `required_cases_skipped`；未知原因码不被视为平台不可执行。
- **副作用**：无。

### EX-19.10: 平台不可执行与环境缺口并存
- **触发条件**：同一次 smoke 中，一条本提案用例以 `platform-unavailable` skip，另一条以缺制品 skip。
- **期望响应**：Gate FAIL（`required_cases_skipped`）；`required_skipped_cases` 只含缺制品那条，`platform_skipped_cases` 只含平台不可执行那条，两者互不混入。
- **副作用**：无。

## auto_execute：`--auto` 下 ready-to-smoke 的自动执行信号（auto-execute-redline-steps）

`next --auto` 在 `proposal_step==ready-to-smoke`（`DEPLOY_DONE` 在场、smoke_required=true）且未被阻塞时，输出 `auto_execute:true` + `command="openlogos smoke"`，`action`/`detail` 改为「auto: 自动执行 smoke」措辞，供无人值守 driver 自动运行 smoke。`openlogos smoke` 命令本身逻辑、smoke 门禁前置判定、smoke FAIL 硬阻塞均不变。半自动（无 `--auto`）下仍是人类确认点、不置 `auto_execute`。详见 `core-S24-auto-gate.md` 的 auto_execute 节与 `spec/cli-json-output.md` §11.2。

## `local-isolated` TRAE 负向 Smoke 门禁时序

### 目标

S19 接受字符串环境 `local-isolated`，但只为当前提案调度 OpenLogos `0.13.29` 候选 tarball 的负向 runner。它不将 TRAE 注册为 deployable，也不启动真实 TRAE 写工具。smoke 与部署仍是两个独立的人类确认点。

### 主时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as OpenLogosSmokeCommand
    participant P as ProposalWorkspace
    participant D as SmokeDispatcher
    participant R as TraeLocalNegativeRunner
    participant J as SmokeReporter
    U->>C: openlogos smoke --env local-isolated
    C->>P: 读取 proposal、tasks 与 DEPLOY_DONE
    P-->>C: smoke_required=true + deploy 完成 + 环境匹配
    C->>D: 运行配置的 smoke.command
    D->>R: 发现并执行 SMOKE-core-124～129
    R->>R: 校验 tarball / 隔离 / init / sync / 回滚证据
    R->>J: 逐 ID 追加真实 JSONL 结果
    J-->>C: 返回结果、审计链与诊断
    C->>C: 校验覆盖、状态、环境和证据
    C-->>U: 写 smoke-report.md；Gate PASS 或 FAIL
```

### 前置门禁

1. 活跃提案必须声明 `deployment_required=true`、`smoke_required=true`，且 `[deploy]` 全部勾选。
2. `DEPLOY_DONE` 必须属于 `local-isolated`，并关联本次 `0.13.29` 候选 tarball SHA-256；缺失或环境不匹配时拒绝调度。
3. `OPENLOGOS_TRAE_LOCAL_TARBALL` 与 `OPENLOGOS_TRAE_ROLLBACK_TARBALL` 必须存在，并分别解析为版本精确的 `0.13.29` 与 `0.13.28` 真实 tarball。
4. dispatcher 必须发现覆盖 SMOKE-core-124～SMOKE-core-129 的 runner；缺失 runner/reporter 时不得将其它历史结果补位。

### 结果与失败路径

- 每个结果至少含 `id`、`status`、`timestamp`、`duration_ms`、`environment="local-isolated"`、候选/回滚 tarball SHA-256 和脱敏 evidence；status 只允许按真实执行写入。
- 任一 ID 缺失、skip、fail、重复矛盾、环境不匹配、制品 SHA 不匹配或证据链不完整，Gate 为 FAIL 并写 `SMOKE_FAIL`，不得写 `SMOKE_PASS`。
- runner 若尝试访问真实 HOME、全局 npm、仓库外用户项目、真实 `.trae/**`、TRAE 账号/记忆，或启动客户端/内置写工具，立即失败。
- wrapper 直调、项目 Hook 文件存在、Rules/MCP 软拒绝、客户端 UI 或人工确认不能作为 hard guard 结果；出现此类证据时报告 capability 误判。
- 公开发布命令不属于 runner 调用图；若检测到 publish/tag/release/官网部署意图，门禁失败。

### 追溯

- 单元测试：UT-S19-10、UT-S19-11。
- 场景测试：ST-S19-09。
- Smoke：SMOKE-core-124～SMOKE-core-129。

## OpenLogos 0.14.0 全局 candidate 与 RunLogos 后验门

### 场景目标

在 verify 通过后，用真实打包并安装到本机全局的 OpenLogos `0.14.0` 验证 transaction 合同，再把同一 candidate 交给 RunLogos 做跨仓 E2E；源码态或 mock 不能冒充部署后 smoke。

### 参与者与前置条件

- 部署执行者：按已授权部署方案构建/安装/回滚；
- 全局 OpenLogos：实际被 shell 解析的 candidate；
- OpenLogos smoke runner/reporter：逐 ID 记录安装态结果；
- RunLogos：后续真实跨仓消费者。

前置条件：`VERIFY_PASS` 有效、部署任务获得明确授权、0.13.31 命令路径/版本/安装来源和回滚命令已记录、0.14.0 tarball 与 SHA-256 已冻结。

### 成功后置条件

- 新 shell 的 `command -v openlogos` 指向目标全局安装，`openlogos --version` 精确为 `0.14.0`；
- 随包 merge transaction schema、双语 merge-executor Skill、contract hash/golden 与源码候选一致；
- 安装态 smoke 全部 PASS 并产生 OpenLogos reporter 结果；
- RunLogos 可只通过全局命令路径调用同一 candidate；
- 失败时可恢复 0.13.31 且不留下错误版本或半安装状态。

### 主时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant D as Deployment Executor
    participant N as npm global
    participant O as global openlogos 0.14.0
    participant S as Smoke Runner
    participant R as RunLogos
    U->>D: Step 1: 明确授权部署
    D->>D: Step 2: 记录 0.13.31 回滚事实并核对 tarball hash
    D->>N: Step 3: npm install -g 0.14.0 tarball
    N-->>D: Step 4: 全局命令路径
    D->>O: Step 5: version/help/schema/contract self-check
    O-->>D: Step 6: 0.14.0 + frozen contract
    D->>S: Step 7: openlogos smoke
    S->>O: Step 8: 真实 transaction 场景
    S-->>D: Step 9: reporter PASS
    D-->>R: Step 10: 冻结 candidate path/hash/contract facts
    R->>O: Step 11: 后续跨仓 E2E
```

### 步骤说明

1. 部署是独立人类确认点；plan 批准和 verify 不自动授权部署。
2. 在覆盖全局命令前保存可复制回滚事实，不能只记录版本字符串。
3. 安装真实 `npm pack` tarball，不用仓库内 `node dist` 或 symlink 冒充。
4. 在新 shell 解析命令，排除 shell hash/cache 指向旧版本。
5. 验证版本、命令面、随包 schema/Skill 与 contract hash。
6. 任一不一致立即失败，不进入 RunLogos。
7. smoke 只在 DEPLOY_DONE 与部署任务完成后执行。
8. runner 覆盖 CREATE、MODIFY、mixed、no-delta、validator retry、status 只读、崩溃恢复和 response-lost。
9. 每个 SMOKE ID 写真实 reporter 结果，不以手工结论替代。
10. 冻结绝对命令路径、tarball SHA-256、schema hash 和 contract hash供 RunLogos 使用。
11. RunLogos 不得改用源码路径或 mock。

### 异常与边界

#### EX-MT-19-1：全局版本或路径不符
- **触发条件**：命令仍指向旧安装、版本不是 0.14.0 或 tarball hash 不匹配。
- **期望响应**：部署/smoke 失败，不向 RunLogos声明 candidate ready；按方案回滚。
- **副作用**：记录诊断与回滚结果。

#### EX-MT-19-2：随包合同漂移
- **触发条件**：schema/Skill/contract hash 与源码冻结值不同或 `merge-transaction --help` 缺失。
- **期望响应**：candidate 无效，禁止 RunLogos 接入。
- **副作用**：恢复 0.13.31 或保留隔离诊断环境。

#### EX-MT-19-3：RunLogos 绕过 candidate
- **触发条件**：下游使用源码相对路径、mock、预造 receipt 或手工 target。
- **期望响应**：跨仓验收无效，不能进入完成/归档判定。
- **副作用**：OpenLogos 已完成 smoke 事实不被篡改。

#### EX-MT-19-4：出现公开发布命令
- **触发条件**：部署调用图包含 npm publish、tag、release、官网部署或 push。
- **期望响应**：立即阻断；本机全局部署授权不扩张为公开发布授权。
- **副作用**：不得执行公开命令。

### 追溯

- 部署方案：0.14.0 本机全局 candidate。
- 测试：UT-S19-12～UT-S19-18、ST-S19-10～ST-S19-13、SMOKE-core-141～SMOKE-core-150。

## S19 修正 candidate 与双 slug smoke 交接


### 主路径

```mermaid
sequenceDiagram
    participant P as Pack/Install
    participant O as OpenLogos 全局 CLI
    participant R as RunLogos
    participant M as 原主 worktree
    participant F as Follow-up worktree
    P->>O: 安装修正后 0.14.0 candidate
    O->>O: schema/hash/abort/staging/receipt 自检
    O-->>R: 冻结全局入口与新双 hash
    R-->>M: OPENLOGOS_RUNLOGOS_VERIFY_COMMAND
    M->>M: 重跑旧 SMOKE-core-150 并归档旧 slug
    F->>F: 运行 SMOKE-core-151+ 并归档 follow-up
```

### 门禁

- 旧 candidate tarball/schema/contract hash 必须显式标为失效。
- 新 candidate 必须从真实 npm tarball 安装，不得用源码入口、workspace link 或 mock。
- SMOKE-core-150 仍只属于旧 slug；新 smoke ID 不覆盖或伪造其结果。
- 两个 worktree 分别维护自己的 VERIFY/DEPLOY/SMOKE marker 和报告。
- RunLogos 命令必须覆盖声明 staging、abort、completed commit_paths/final/artifact hashes 和 response-lost。
- 任一失败保留对应 slug 的 SMOKE_FAIL，不得借另一 worktree 的 PASS 归档。

## S19 0.14.1 本地全局 patch 候选分支

### 场景目标

在不触发公开发布的前提下，把已通过 verify 的仓库当前实现打成真实 0.14.1 npm tarball、安装到本机全局入口，并在部署后用同一制品执行最小 smoke；任一阶段失败都能恢复到冻结的 0.14.0，而不会留下混合版本或伪造成功证据。

### 参与者

- **用户（U）**：分别授权本地全局部署与部署后 smoke。
- **部署执行者（D）**：冻结旧版本事实、构建制品、安装、自检、回滚并生成部署报告。
- **npm 全局环境（N）**：承载实际 shell 命令入口和全局 package root。
- **全局 OpenLogos（O）**：从真实安装包运行版本、资产和 merge transaction 合同检查。
- **Smoke Runner（S）**：执行 SMOKE-core-157～159 并通过 reporter 写入真实结果。

### 前置条件

- 活跃提案为 `release-0-14-1-local`，规格与实现已完成，`VERIFY_PASS` 有效。
- 用户已明确授权部署到本机 npm 全局环境，但未授权任何公开发布动作。
- 当前全局命令为 0.14.0，命令路径、realpath、npm prefix、package root 和可复制回滚来源可读取。
- 0.14.1 package/candidate identity 已同步，CLI 全量测试与构建通过。

### 成功后置条件

- 新 shell 解析的全局命令、package、五类插件 manifest、asset manifest 和 candidate 证据均精确为 0.14.1，并绑定同一 tarball SHA-256。
- 部署报告记录部署前 0.14.0、0.14.1 candidate、安装命令、自检、回滚点与未解决风险。
- 获得独立 smoke 授权后，SMOKE-core-157～159 全部真实 PASS，结果归属于同一 candidate；公开发布副作用为零。
- 任一步失败时全局入口恢复为冻结的 0.14.0，或显式停在恢复失败状态且不写 `DEPLOY_DONE` / `SMOKE_PASS`。

### 主时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant D as 部署执行者
    participant N as npm全局环境
    participant O as 全局OpenLogos
    participant S as SmokeRunner
    U->>D: Step 1: 明确授权本机全局部署0.14.1
    D->>N: Step 2: 读取并冻结0.14.0入口与回滚来源
    D->>D: Step 3: 运行test、build、npm pack并记录SHA-256
    D->>N: Step 4: 从固定tarball安装0.14.1
    N-->>D: Step 5: 返回新shell命令路径与package root
    D->>O: Step 6: 校验version、插件、asset manifest与candidate证据
    O-->>D: Step 7: 返回0.14.1安装态自检结果
    D-->>U: Step 8: 写部署报告并等待独立smoke授权
    U->>S: Step 9: 明确授权运行本地全局smoke
    S->>O: Step 10: 执行SMOKE-core-157至159并写reporter
    S-->>U: Step 11: 输出Gate与0.14.0回滚恢复证据
```

### 步骤说明

1. **用户**只授权把当前仓库 candidate 部署到本机 npm 全局环境；授权不包含 publish、tag、release、官网部署或 push。
2. **部署执行者**在覆盖入口前读取全局 0.14.0 的命令路径、realpath、npm prefix 和 package root，并从当前已安装包生成或确认固定的本地回滚 tarball。
3. **部署执行者**依次执行 CLI 全量测试、TypeScript 构建和真实 `npm pack`，从 pack JSON 与解包字节核验包名、0.14.1 版本、bin、五类插件、asset manifest、文件数、大小和 SHA-256。身份不符时进入 EX-3.2。
4. **部署执行者**只从已冻结的 0.14.1 tarball 绝对路径执行全局安装，不使用 workspace link 或仓库源码入口。
5. **npm 全局环境**在新 shell 中返回重新解析后的命令路径与 package root；若入口仍指向旧缓存、link 或 prefix 外路径，进入 EX-5.1。
6. **部署执行者**调用全局 OpenLogos 校验 `--version`、package/plugin/asset manifest、schema/contract hash 与 candidate 证据；任一混合版本或旧证据进入 EX-6.1。
7. **全局 OpenLogos**返回与同一 0.14.1 tarball SHA-256 绑定的安装态事实。
8. **部署执行者**生成部署报告；自检全部通过才允许调用 `openlogos deploy-done --env local-global`，随后停在独立 smoke 授权点。
9. **用户**另行明确授权运行部署后 smoke；plan 批准、verify 或部署授权均不能替代本步骤。
10. **Smoke Runner**通过统一 dispatcher 调用已安装的绝对全局入口，执行 SMOKE-core-157～159，并逐 ID 写入 `smoke-results.jsonl`。任一结果或归属异常进入 EX-10.1。
11. **Smoke Runner**向用户输出 Gate；回滚演练必须完成 `0.14.1 → 0.14.0 → 0.14.1` 并验证每一步入口、版本与 SHA，最终保持 0.14.1。

### 异常与边界

#### EX-3.2：0.14.1 tarball 身份不一致

- **触发条件**：Step 3 的 package version、文件名、bin、插件/asset manifest、解包清单或 SHA-256 任一不一致。
- **期望响应**：停止安装并报告精确漂移项；不修改本机全局环境，不写部署成功标记。
- **副作用**：仅保留本次打包产物与诊断，当前全局 0.14.0 不变。

#### EX-5.1：全局入口未切换到目标制品

- **触发条件**：Step 5 的新 shell 仍解析到旧 cache、workspace link、仓库源码入口或目标 npm prefix 之外的命令。
- **期望响应**：判定部署失败，清理 shell cache 后重查；仍不一致则使用冻结制品恢复 0.14.0。
- **副作用**：不得继续 smoke，不写 `DEPLOY_DONE`。

#### EX-6.1：安装态资产或 candidate 证据漂移

- **触发条件**：Step 6 发现 package、任一插件、asset manifest、schema/contract hash 或 candidate version 混用 0.14.0/0.14.1，或证据缺字段、hash 不同源。
- **期望响应**：fail-closed，恢复冻结的 0.14.0 并验证入口/版本；恢复失败时显式阻塞。
- **副作用**：保留脱敏诊断，不写部署或 smoke 成功标记。

#### EX-10.1：smoke 结果不完整或副作用越界

- **触发条件**：Step 10 任一 SMOKE-core-157～159 缺失、skip、fail、重复矛盾、candidate 归属漂移，或调用图出现公开发布动作。
- **期望响应**：Smoke Gate FAIL，写失败报告但不写 `SMOKE_PASS`；必要时恢复 0.14.0。
- **副作用**：禁止 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署与 git push。

### 派生边界与追溯

- API/RPC/消息边界：无；全部交互为本机 CLI 子进程、npm package 与文件证据。
- 持久化边界：只写 npm 全局 package、提案部署报告、`DEPLOY_DONE`（通过受控命令）和 smoke JSONL/报告；无数据库。
- 需求：S19-AC-01～S19-AC-04。
- 测试：UT-S19-22、UT-S19-23、ST-S19-15、SMOKE-core-157～SMOKE-core-159。

## S19 环境不具备的显式 skip 与一次性用例的终态重放

### 场景目标

已合并的「smoke runner / reporter / dispatcher 覆盖检查」与「smoke skip 统计口径」两节已经规定：runner 对每个用例写 `pass|fail|skip`，且 skip 表示当前环境缺少部署目标、外部依赖或平台能力。**规格是对的，问题在实现没有遵守**——依赖第三方宿主或历史制品的 runner 在环境不具备时静默退出且零记录，使「不适用」与「该跑没跑」在账本上完全同形。

本节补齐两条时序：runner 判定不适用时如何留痕，以及一次性迁移 / 恢复类用例如何以终态重放为判据。

### 参与者与前置条件

| 别名 | 组件 | 说明 |
|------|------|------|
| D | Smoke Dispatcher | 发现并调度 runner |
| S | Smoke Runner | 判定自身可执行性并写结果 |
| R | `smoke-results.jsonl` | 本轮账本（每轮清空重建） |
| C | OpenLogos CLI | 读账本、判 Gate |

前置：`VERIFY_PASS`、`DEPLOY_DONE`、`[deploy]` 全勾与 `smoke_required=true` 等既有门禁不因本节放松。

### 不适用留痕时序

```mermaid
sequenceDiagram
    participant D as Smoke Dispatcher
    participant S as Smoke Runner
    participant R as smoke-results.jsonl
    participant C as OpenLogos CLI

    D->>S: Step 1: 调度 runner（按需注入 env / 制品路径）
    S->>S: Step 2: 自检可执行性（宿主客户端 / 历史制品 / 必需 env）
    alt 环境具备
        S->>S: Step 3a: 执行真实断言
        S-->>R: Step 4a: 为每个 owned ID 写 pass 或 fail
    else 环境不具备
        S->>S: Step 3b: 归因到具体缺失项
        S-->>R: Step 4b: 为**全部** owned ID 写 skip + 不适用原因
        S-->>D: Step 5b: 以成功状态退出（不适用不是失败）
    end
    C->>R: Step 6: 读账本
    C->>C: Step 7: skip 计入 executed、不计入 uncovered、不计入 failed
    C-->>C: Step 8: 按既有公式判 Gate（判据不放宽）
```

### 一次性用例的终态重放时序

迁移 / 恢复类用例的被测对象是会被消费掉的外部事务。判据必须是终态，而非中间相位：

```mermaid
sequenceDiagram
    participant S as Smoke Runner
    participant CLI as 全局 openlogos
    participant T as 目标事务

    S->>CLI: Step 1: merge transaction status --slug <目标提案 slug>
    CLI->>T: Step 2: 经单点解析器定位（活跃或已归档）
    alt 已 completed 且 receipt 自洽
        T-->>S: Step 3a: 终态投影
        S->>S: Step 4a: 幂等重放核对（身份 / 相位 / slot 计数 / receipt 摘要）
        S-->>S: Step 5a: 判 pass，不重复提交、不重新 seal/apply、不新建事务
    else 处于可推进的中间相位
        S->>S: Step 4b: 按用例定义推进并核对
    else 无法寻址或身份漂移
        S-->>S: Step 4c: 判 fail 并给出稳定归因，不 abort、不新建事务
    end
```

### 不变量

- **全部 owned ID 留痕**：不适用时不得只写一条或一条不写；每个 owned 用例都要有 skip 记录。
- **原因可读**：skip 记录携带机器可读的缺失项（具体 env 名或制品名），供 JSON 与 `smoke-report.md` 审计。
- **三态不混用**：不适用不是通过（禁止伪造 pass），真实失败不是不适用（禁止降级为 skip）。
- **判据不放宽**：`isPass` 公式与 skip 统计口径均不变；本节只补全账本完整性。
- **终态优先**：一次性用例以「completed 且 receipt 自洽」为通过判据；不得把会被消费的中间相位写成必要条件。
- **显式寻址**：一次性用例必须经 `--slug` 定位目标事务，不得依赖它恰好挂在活跃 guard 下。

### 异常与边界

| 编号 | 触发条件 | 处理 |
|---|---|---|
| EX-S19-NA-1 | runner 环境不具备 | 全部 owned ID 写 skip + 原因，成功退出；不得静默零记录 |
| EX-S19-NA-2 | runner 真实断言失败 | 写 fail，Gate 仍 FAIL；不得降级为 skip |
| EX-S19-NA-3 | 目标事务已 completed | 走幂等重放核对判 pass；不重复提交或新建事务 |
| EX-S19-NA-4 | 目标事务无法寻址或身份漂移 | 判 fail 并稳定归因；不得改写 guard 或新建事务绕过 |

### 追溯

- 需求：AC-SMOKE-NA-01～04。
- 功能规格：§2.48.3～§2.48.5。
- 架构：§三十九.2。
- 测试：UT-S19-29～UT-S19-32、ST-S19-18；安装态 SMOKE-core-170（并复核 SMOKE-core-168）。

## S19 候选 runner 留痕契约的普遍化与元测试

### 场景目标

把「环境不具备时写显式 skip」从个别 runner 的实现细节，提升为**对全部已注册安装态候选 runner 的普遍要求**，并用元测试防止新增 runner 遗漏。

### 缺陷背景

依赖历史制品的 runner（`SMOKE-core-168` / `169` / `170`）早于留痕契约，缺候选或回滚 tarball 时经 `requiredFile()` 直接抛错、记 `fail`。

这些 tarball 只在各自提案的部署窗口内存在，之后必然缺失。因此**任何后续提案的 Gate 3.8 都会被这三条永久拉黑**——与被测能力毫无关系，也与该提案是否正确毫无关系。

已有的「不适用留痕时序」规格是对的，`scripts/lib/smoke-not-applicable.mjs` 的原语也是对的，缺的是**让规格覆盖到每一个 runner 的机制**：现有 `UT-S19-29`～`UT-S19-31`、`ST-S19-18` 只验证留痕原语本身的行为，不验证「每个 runner 都真的调用了它」。

### 参与者与前置条件

| 别名 | 组件 | 说明 |
|---|---|---|
| R | `scripts/run-smoke.js` | runner 注册表（`hostArtifacts` / `globalMutatingRunners` / `globalCandidateRunners`） |
| S | 安装态候选 runner | 依赖固定 tarball 的 runner |
| P | `smoke-not-applicable` | 留痕原语 |
| T | 契约元测试 | 断言注册表中每项都实现该契约 |

### 元测试时序

```mermaid
sequenceDiagram
    participant T as 契约元测试
    participant R as run-smoke 注册表
    participant S as 候选 runner 源码

    T->>R: Step 1: 读取 globalCandidateRunners 的全部注册项
    loop 每个已注册 runner
        T->>S: Step 2: 读取该 runner 源码
        T->>T: Step 3: 断言其调用了 requireEnvOrSkip
        T->>T: Step 4: 断言 --self-test 契约不被守卫挡住
    end
    T-->>T: Step 5: 任一注册项未实现契约即失败，并列出文件名
```

**判据落在注册表而非目录扫描**：候选 runner 的权威清单是 `run-smoke.js` 的注册项。以目录通配发现会把非候选 runner 也卷进来，且新增 runner 若忘记注册，元测试反而发现不了——那是另一类缺陷，由既有的覆盖预检负责。

### 不变量

1. **普遍要求**：`globalCandidateRunners` 中每一项都必须实现留痕契约，无例外名单。
2. **skip 是诚实的未覆盖**，不是通过：写 skip 的用例不计入 passed，只计入 executed 与 skipped。
3. **契约不得以放宽 Gate 判据替代**：Gate 3.8 的 `failed==0 && uncovered==0 && diagnostics==0` 公式不变。
4. **自检契约不受守卫约束**：`--self-test` 类只读查询在缺制品时仍须正常输出声明。

### 异常与边界

- 新增候选 runner 未实现契约：元测试失败并点名文件，实现前不得合入。
- runner 已实现契约但注册项缺失：属覆盖预检的职责，不由本元测试负责。
- 历史制品重新可得时：runner 自动从 skip 转为真实断言，无需改代码。

### 追溯

- 需求：AC-MERGEGATE-10。
- 功能规格：§2.51.8；架构：§四十一.6.2。
- 测试：UT-S19-33、ST-S19-19。

## S19 切片重划的安装态覆盖（support-slice-replan-on-completed-plan）

### 场景目标

在**已安装的全局包**上证明重划全链真实可走：`completed` → `reopen` → 提交不同划分 → seal/apply → `completed`，且新划分完全替换旧划分、留痕可审计。

### 为何必须走安装态

被修的缺口位于已发布的 0.14.14 全局 CLI（`completed` 无出边）；重划涉及动作准入、留痕、归档、marker 作废与产物整体替换的**多步组合**，任何一步在源码级被无声退化都会让出口重新消失。零回归对照（0.14.14 上 `reopen` 必须被拒、锁死现场复现）也只有安装态能构造。

### 覆盖要求

1. 新增 `SMOKE-core-179`：安装态构造 spec-complete 临时提案 → 首次规划 apply 达 `completed` → `reopen --reason` → 断言进入 `collecting`、`SLICE_REPLANS.jsonl` 留痕含旧 `transaction_id`、旧事务已归档、`[code]`/manifest 暂保旧值 → 提交**不同**划分 → seal/apply → `completed`，断言两产物完全为新划分、无旧残留、`manifest_sha256` 已变化。
2. 同一 runner 回归：未执行 `reopen` 的 `completed` 行为与 0.14.14 一致（submit-content 仍被拒）；0.14.12/0.14.14 既有能力不回退。
3. **零回归对照**：同一 `reopen` 步骤打到固定 `0.14.14` 上**必须被拒**（动作不可用），且 completed 后 submit-content/abort 被拒的锁死现场复现——否则断言空转，必须重写用例而非放行部署。
4. 已批准分支（`SLICES_APPROVED` 在场需确认、确认后作废 marker）不在安装态覆盖——smoke 约束禁止夹具手工创建 marker，该分支由 UT-S32-65 在进程内覆盖。

### 留痕契约

- 修复版 runner 在 `scripts/run-smoke.js` **三处注册表逐表登记**（`hostArtifacts` / `globalMutatingRunners` / `globalCandidateRunners`），具备 `--self-test` 只读入口自述 ids / 版本 / 所需 env。
- 缺 candidate / 回滚 tarball 时经 `requireEnvOrSkip` 写显式 `skip` 并携带缺失项，禁止静默零记录退出。
- 结果写入 `smoke-results.jsonl` 唯一一条 `SMOKE-core-179` 记录。
- **证伪门**：摘掉三处注册中的任意一处，元用例（UT-S19-37）必须变红。

### 不变量

- runner 不执行 `npm publish`、dist-tag、Git tag、GitHub Release、官网部署或 git push。
- 全部关键断言穿过公开 `openlogos slice transaction` 命令；不得手工写 `[code]` 段、manifest 或删除/改名事务文件构造前提。

### 追溯

- 需求：AC-REPLAN-09；功能规格：§2.56；架构：§四十四。
- 测试：UT-S19-37；安装态：SMOKE-core-179；回归：SMOKE-core-176、SMOKE-core-178。

## OpenLogos 0.14.21 guard 修复候选发布时序

### 场景目标

把已入仓的 guard hook 三项修复冻结为唯一 `0.14.21` tarball，经隔离矩阵（含 guard 全链、存量项目 sync 补齐实测与 0.14.20 fail-open 对照）与回滚演练后覆盖本机全局，并以 SMOKE-core-192 完成正式 smoke。

### 参与者

- **用户**：部署与 smoke 两个独立确认点的授权者。
- **OpenLogos CLI 构建链**：身份 bump、build、npm pack。
- **隔离 prefix / SMOKE-core-192 runner**：安装态验收执行者。
- **本机全局 prefix**：部署目标。

### 前置条件

guard 修复已合并入仓且 `openlogos verify` PASS（fix-claude-guard-hook-project-dir-and-sync-deploy 已归档）。

### 成功后置条件

全局 `openlogos --version` 精确 `0.14.21`，identity 全同源；SMOKE-core-192 pass、`SMOKE_PASS` 在场；存量项目可经 `openlogos sync` 补齐硬闸。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant B as 构建链
    participant M as 隔离矩阵（SMOKE-core-192 runner）
    participant G as 本机全局 prefix
    U->>B: Step 1: 授权部署
    B->>B: Step 2: 0.14.21 身份 bump → build → npm pack（冻结 SHA-256）
    B->>M: Step 3: 一次性 prefix 安装固定 tarball
    M->>M: Step 4: guard 全链 + 存量 sync 补齐实测 + 0.14.20 fail-open 对照 + roundtrip
    M-->>B: Step 5: 矩阵 PASS（对照必须复现旧缺陷，否则空转 FAIL）
    B->>G: Step 6: 同一 SHA-256 tarball 覆盖全局，新 shell 复核 identity
    U->>G: Step 7: 独立授权 openlogos smoke（SMOKE-core-192 正式记账）
```

### 步骤说明

1. **用户** 明确授权部署（与 smoke 分离的两个确认点）。
2. **构建链** 同步候选身份全链并真实 `npm pack`，任何重新 pack 产生新 candidate identity。
3. **runner** 在 `mktemp -d` 一次性 prefix 从绝对入口执行，杜绝 workspace link。
4. **矩阵** 四类核心断言：init 新项目 hook `$CLAUDE_PROJECT_DIR` 形态与子目录 cwd 拦截/放行；变量缺失且 cwd 非根 fail-closed；存量项目（无 guard-check/仅旧 SessionStart）sync 后硬闸齐备且旧条目迁移、重复 sync 幂等；`0.14.20→0.14.21` roundtrip。
5. **对照**：固定 0.14.20 上同一子目录 cwd 无提案改码必须静默放行（缺陷复现）。
6. **全局覆盖** 后 identity 复核全同源 0.14.21。
7. **smoke** 独立授权，写唯一 SMOKE-core-192 记录。

### 异常与边界

#### EX-53.1：隔离矩阵失败
- **触发条件**：任一矩阵断言红。
- **期望响应**：停止部署、回实现、重新 verify/build/pack；不得为过矩阵伪造 settings/guard 产物。
- **副作用**：全局不受影响。

#### EX-53.2：对照空转
- **触发条件**：0.14.20 上子目录 cwd 场景也被拦截。
- **期望响应**：判 FAIL 并重写矩阵，而非放行部署。
- **副作用**：无。

#### EX-53.3：全局覆盖后行为异常
- **触发条件**：identity 漂移或 guard 行为异常。
- **期望响应**：按固定 0.14.20 tarball 回滚并复核 identity 全回 0.14.20。
- **副作用**：回滚留痕于部署报告。

### 追溯

- 需求：OpenLogos 0.14.21 guard 修复候选发布需求。
- 测试：UT-S19-38、SMOKE-core-192。

## OpenLogos 0.14.22 guard 修复候选发布时序

### 场景目标

把 guard-check 两处修复（管辖边界、阻断 stderr 可见性）冻结为唯一 `0.14.22` tarball，经隔离矩阵（含两处修复全链与 0.14.21 缺陷复现对照）与回滚演练后覆盖本机全局，并以 SMOKE-core-193 完成正式 smoke。

### 参与者

- **用户**：部署与 smoke 两个独立确认点的授权者。
- **OpenLogos CLI 构建链**：身份 bump、build、npm pack。
- **隔离 prefix / SMOKE-core-193 runner**：安装态验收执行者。
- **本机全局 prefix**：部署目标。

### 前置条件

两处修复已合并入仓且 `openlogos verify` PASS（提案 fix-guard-check-external-path-and-stderr 代码切片完成）。

### 成功后置条件

全局 `openlogos --version` 精确 `0.14.22`，identity 全同源；SMOKE-core-193 pass、`SMOKE_PASS` 在场；存量项目可经 `openlogos sync` 刷新 guard-check 字节（runlogos 本地热修转正）。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant B as 构建链
    participant M as 隔离矩阵（SMOKE-core-193 runner）
    participant G as 本机全局 prefix
    U->>B: Step 1: 授权部署（C01）
    B->>B: Step 2: 0.14.22 身份 bump → build → npm pack（冻结 SHA-256）
    B->>M: Step 3: 一次性 prefix 安装固定 tarball
    M->>M: Step 4: guard 两处修复全链 + 0.14.21 缺陷复现对照 + roundtrip
    M-->>B: Step 5: 矩阵 PASS（对照必须复现旧缺陷，否则空转 FAIL）
    B->>G: Step 6: 同一 SHA-256 tarball 覆盖全局，新 shell 复核 identity
    U->>G: Step 7: 独立授权 openlogos smoke（SMOKE-core-193 正式记账）
```

### 步骤说明

1. **用户** 明确授权部署（与 smoke 分离的两个确认点；C01 用户决策原文「请帮我本机全局部署，升级到 0.14.22」）。
2. **构建链** 同步候选身份全链（`LOCAL_RELEASE_CANDIDATE_VERSION=0.14.22`、`ROLLBACK=0.14.21`）并真实 `npm pack`，任何重新 pack 产生新 candidate identity。
3. **runner** 在 `mktemp -d` 一次性 prefix 从绝对入口执行，杜绝 workspace link。
4. **矩阵** 三类核心断言：launched 无提案时写项目根之外路径（`~/.claude` 形态与其他仓库绝对路径）放行 exit 0；写项目内源码拦截 exit 2 且 stderr 含变更管理指引、stdout JSON 结构不变（Step 0 fail-closed 同验 stderr）；`0.14.21→0.14.22` roundtrip 无混装。
5. **对照**：固定 0.14.21 上同场景必须复现项目外**误拦截**与拦截时 **stderr 为空**（缺陷复现，防断言空转）。
6. **全局覆盖** 后 identity 复核全同源 0.14.22。
7. **smoke** 独立授权，写唯一 SMOKE-core-193 记录。

### 异常与边界

#### EX-57.1：隔离矩阵失败
- **触发条件**：任一矩阵断言红。
- **期望响应**：停止部署、回实现、重新 verify/build/pack；不得为过矩阵伪造 guard 输出或跳过对照。
- **副作用**：全局不受影响。

#### EX-57.2：对照空转
- **触发条件**：0.14.21 上项目外场景也放行、或拦截时 stderr 也非空。
- **期望响应**：判 FAIL 并重写矩阵，而非放行部署。
- **副作用**：无。

#### EX-57.3：全局覆盖后行为异常
- **触发条件**：identity 漂移或 guard 行为异常。
- **期望响应**：按固定 0.14.21 tarball（sha256 `ac173f5f…c285f`）回滚并复核 identity 全回 0.14.21。
- **副作用**：回滚留痕于部署报告。

### 追溯

- 需求：OpenLogos 0.14.22 guard 修复候选发布需求。
- 测试：UT-S19-39、SMOKE-core-193。

## OpenLogos 0.14.23 next 问即建候选发布时序

### 场景目标

把 next 问即建修复（initial-plan 事务 ensure + `slice_transaction` 投影输出）冻结为唯一 `0.14.23` tarball，经隔离矩阵（含 ensure 全链与 0.14.22 无投影缺陷复现对照）与回滚演练后覆盖本机全局，并以 SMOKE-core-194 完成正式 smoke。

### 参与者

- **用户**：部署与 smoke 两个独立确认点的授权者。
- **OpenLogos CLI 构建链**：身份 bump、build、npm pack。
- **隔离 prefix / SMOKE-core-194 runner**：安装态验收执行者。
- **本机全局 prefix**：部署目标。

### 前置条件

问即建修复已合并入仓且 `openlogos verify` PASS（提案 fix-next-ensure-initial-plan-slice-transaction 代码切片完成）。

### 成功后置条件

全局 `openlogos --version` 精确 `0.14.23`，identity 全同源；SMOKE-core-194 pass、`SMOKE_PASS` 在场；runlogos 全自动链路经全局 CLI 刷新后新提案首达 plan-slices 不再死锁。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant B as 构建链
    participant M as 隔离矩阵（SMOKE-core-194 runner）
    participant G as 本机全局 prefix
    U->>B: Step 1: 授权部署（C01）
    B->>B: Step 2: 0.14.23 身份 bump → build → npm pack（冻结 SHA-256）
    B->>M: Step 3: 一次性 prefix 安装固定 tarball
    M->>M: Step 4: next ensure 全链 + 0.14.22 无投影对照 + roundtrip
    M-->>B: Step 5: 矩阵 PASS（对照必须复现旧缺陷，否则空转 FAIL）
    B->>G: Step 6: 同一 SHA-256 tarball 覆盖全局，新 shell 复核 identity
    U->>G: Step 7: 独立授权 openlogos smoke（SMOKE-core-194 正式记账）
```

### 步骤说明

1. **用户** 明确授权部署（与 smoke 分离的两个确认点；C01 用户决策「捆绑发布 0.14.23 + 全局部署 + smoke」）。
2. **构建链** 同步候选身份全链（`LOCAL_RELEASE_CANDIDATE_VERSION=0.14.23`、`ROLLBACK=0.14.22`）并真实 `npm pack`，任何重新 pack 产生新 candidate identity。
3. **runner** 在 `mktemp -d` 一次性 prefix 从绝对入口执行，杜绝 workspace link。
4. **矩阵** 核心断言：安装态构造 ready-to-implement 提案（spec-complete、`[code]` 标题在场切片未填）→ `next --format json` 携带 `slice_transaction` 投影（`origin=initial-plan`、`content_slots.required=2`）且 `TEST_SLICE_TRANSACTION.json` 落盘 → 重跑 `next` 幂等（`transaction_id` 不变）→ `submit-content` 续用同一事务不重建；`0.14.22→0.14.23` roundtrip 无混装。
5. **对照**：固定 0.14.22 上同场景必须复现 `next` 输出**无 `slice_transaction` 字段**且事务文件**不落盘**（缺陷复现，防断言空转）。
6. **全局覆盖** 后 identity 复核全同源 0.14.23。
7. **smoke** 独立授权，写唯一 SMOKE-core-194 记录。

### 异常与边界

#### EX-60.1：隔离矩阵失败
- **触发条件**：任一矩阵断言红。
- **期望响应**：停止部署、回实现、重新 verify/build/pack；不得为过矩阵伪造 next 输出或跳过对照。
- **副作用**：全局不受影响。

#### EX-60.2：对照空转
- **触发条件**：0.14.22 上同场景 `next` 也输出投影或事务文件也落盘。
- **期望响应**：判 FAIL 并重写矩阵，而非放行部署。
- **副作用**：无。

#### EX-60.3：全局覆盖后行为异常
- **触发条件**：identity 漂移或 next ensure 行为异常。
- **期望响应**：按固定 0.14.22 tarball（sha256 `0bdcefb3…83ac1`）回滚并复核 identity 全回 0.14.22。
- **副作用**：回滚留痕于部署报告。

## OpenLogos 0.14.24 guard Bash 管辖判定候选发布时序

### 场景目标

把 guard-check Bash 写命令路径提取与逐路径管辖判定修复冻结为唯一 `0.14.24` tarball，经隔离矩阵（含全外路径放行/项目内拦截矩阵与 0.14.23 误拦缺陷复现对照）与回滚演练后覆盖本机全局，并以 SMOKE-core-195 完成正式 smoke。

### 参与者

- **用户**：部署与 smoke 两个独立确认点的授权者。
- **OpenLogos CLI 构建链**：身份 bump、build、npm pack。
- **隔离 prefix / SMOKE-core-195 runner**：安装态验收执行者。
- **本机全局 prefix**：部署目标。

### 前置条件

Bash 写命令路径提取与逐路径管辖判定修复已合并入仓且 `openlogos verify` PASS（提案 fix-guard-check-bash-write-target-jurisdiction 代码切片完成）。

### 成功后置条件

全局 `openlogos --version` 精确 `0.14.24`，identity 全同源；SMOKE-core-195 pass、`SMOKE_PASS` 在场；存量项目经 `openlogos sync` 刷新 guard-check 字节后，无提案期项目外 `rm`/`cp` 等写命令不再被误拦。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant B as 构建链
    participant M as 隔离矩阵（SMOKE-core-195 runner）
    participant G as 本机全局 prefix
    U->>B: Step 1: 授权部署（C01）
    B->>B: Step 2: 0.14.24 身份 bump → build → npm pack（冻结 SHA-256）
    B->>M: Step 3: 一次性 prefix 安装固定 tarball
    M->>M: Step 4: Bash 管辖判定矩阵 + 0.14.23 误拦对照 + roundtrip
    M-->>B: Step 5: 矩阵 PASS（对照必须复现旧缺陷，否则空转 FAIL）
    B->>G: Step 6: 同一 SHA-256 tarball 覆盖全局，新 shell 复核 identity
    U->>G: Step 7: 独立授权 openlogos smoke（SMOKE-core-195 正式记账）
```

### 步骤说明

1. **用户** 明确授权部署（与 smoke 分离的两个确认点；C01 用户决策「捆绑 0.14.24 + 全局部署 + smoke」）。
2. **构建链** 同步候选身份全链（`LOCAL_RELEASE_CANDIDATE_VERSION=0.14.24`、`ROLLBACK=0.14.23`）并真实 `npm pack`，任何重新 pack 产生新 candidate identity。
3. **runner** 在 `mktemp -d` 一次性 prefix 从绝对入口执行，杜绝 workspace link。
4. **矩阵** 核心断言：安装态 launched 无提案项目下驱动随包 guard-check——全外路径 `rm -rf`/`cp <外→外>` → exit 0 放行；任一项目内非白名单路径（含混合形态 `cp <外> <内>`）→ exit 2 且 stderr 含指引、stdout JSON 结构不变；解析不出形态（变量展开/命令替换/管道复合）→ exit 2 维持拦截；项目内白名单/安全白名单/重定向判定零回归；`0.14.23→0.14.24` roundtrip 无混装。
5. **对照**：固定 0.14.23 上同一全外路径 `rm`/`cp` 场景必须复现 **exit 2 误拦截**（缺陷复现，防断言空转）。
6. **全局覆盖** 后 identity 复核全同源 0.14.24。
7. **smoke** 独立授权，写唯一 SMOKE-core-195 记录。

### 异常与边界

#### EX-62.1：隔离矩阵失败
- **触发条件**：任一矩阵断言红。
- **期望响应**：停止部署、回实现、重新 verify/build/pack；不得为过矩阵伪造 guard 输出或跳过对照。
- **副作用**：全局不受影响。

#### EX-62.2：对照空转
- **触发条件**：0.14.23 上同一全外路径写命令也放行（exit 0）。
- **期望响应**：判 FAIL 并重写矩阵，而非放行部署。
- **副作用**：无。

#### EX-62.3：全局覆盖后行为异常
- **触发条件**：identity 漂移或 guard 判定行为异常（误拦复发或安全面放宽）。
- **期望响应**：按固定 0.14.23 tarball（sha256 `de042d28…07a5b`）回滚并复核 identity 全回 0.14.23。
- **副作用**：回滚留痕于部署报告。

### 追溯

- 需求：OpenLogos 0.14.24 候选发布需求。
- 测试：UT-S19-41；smoke：SMOKE-core-195。

## OpenLogos 0.14.25 生命周期 fail-closed 候选发布时序

### 场景目标

把生命周期命令 fail-closed 收口（smoke 前置校验、archive 链条校验）与 `state_inconsistency` 对账投影冻结为唯一 `0.14.25` tarball，经隔离矩阵（含拒绝矩阵、对账投影、补标后放行与 0.14.24 缺陷复现对照）与回滚演练后覆盖本机全局，并以 SMOKE-core-196 完成正式 smoke。

### 参与者

- **用户**：部署与 smoke 两个独立确认点的授权者。
- **OpenLogos CLI 构建链**：身份 bump、build、npm pack。
- **隔离 prefix / SMOKE-core-196 runner**：安装态验收执行者。
- **本机全局 prefix**：部署目标。

### 前置条件

smoke 前置校验、archive 链条校验与 `state_inconsistency` 投影已合并入仓、代码切片完成且 `openlogos verify` PASS（提案 `fix-deploy-done-leak-failclosed-selfheal`）。

### 成功后置条件

全局 `openlogos --version` 精确 `0.14.25`，identity 全同源；SMOKE-core-196 pass、`SMOKE_PASS` 在场；本机任何项目上缺 `DEPLOY_DONE` 时 smoke 与 archive 均 fail-closed 拒绝，孤儿 `SMOKE_PASS` 状态下 `status` / `next` 输出对账投影与补救命令。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant B as 构建链
    participant M as 隔离矩阵（SMOKE-core-196 runner）
    participant G as 本机全局 prefix
    U->>B: Step 1: 授权部署（C01）
    B->>B: Step 2: 0.14.25 身份 bump → build → npm pack（冻结 SHA-256）
    B->>M: Step 3: 一次性 prefix 安装固定 tarball
    M->>M: Step 4: fail-closed 拒绝矩阵 + 对账投影 + 补标后放行 + 0.14.24 缺陷对照 + roundtrip
    M-->>B: Step 5: 矩阵 PASS（对照必须复现旧缺陷，否则空转 FAIL）
    B->>G: Step 6: 同一 SHA-256 tarball 覆盖全局，新 shell 复核 identity
    U->>G: Step 7: 独立授权 openlogos smoke（SMOKE-core-196 正式记账）
```

### 步骤说明

1. **用户** 明确授权部署（与 smoke 分离的两个确认点；C01 用户决策「发 0.14.25 并本机部署」）。
2. **构建链** 同步候选身份全链（`LOCAL_RELEASE_CANDIDATE_VERSION=0.14.25`、`ROLLBACK=0.14.24`）并真实 `npm pack`，任何重新 pack 产生新 candidate identity。
3. **runner** 在 `mktemp -d` 一次性 prefix 从绝对入口执行，杜绝 workspace link。
4. **矩阵** 核心断言（全部在一次性临时项目内构造，不触碰本仓与用户其它项目）：
   - **smoke 拒绝**：构造 `VERIFY_PASS` + 需部署需 smoke 但缺 `DEPLOY_DONE` 的提案 → `openlogos smoke` 非零退出、错误码 `SMOKE_DEPLOY_NOT_DONE`、提示含 `openlogos deploy-done`，且 `SMOKE_PASS` / `smoke-report.md` / `smoke-results.jsonl` 均未产生；`[deploy]` 未全勾场景 → `SMOKE_DEPLOY_TASKS_INCOMPLETE`。
   - **archive 拒绝**：缺 `VERIFY_PASS` → `ARCHIVE_VERIFY_NOT_PASSED`；需部署缺 `DEPLOY_DONE` → `ARCHIVE_DEPLOY_NOT_DONE`；需 smoke 缺 `SMOKE_PASS` → `ARCHIVE_SMOKE_NOT_PASSED`；三者均不移动目录、不删 guard。
   - **对账投影**：构造孤儿状态（`SMOKE_PASS` 在场、`DEPLOY_DONE` 缺失）→ `status --format json` 的 `active_change.state_inconsistency` 三字段齐备；`next` 人读引导含 `openlogos deploy-done`。
   - **补标后放行**：执行 `openlogos deploy-done` 后重跑 → smoke 进入正常执行路径、archive 链条通过、投影字段消失。
   - **零回归**：无需部署提案 `VERIFY_PASS` 后 archive 照常成功；一致状态下 `status` / `next` 输出无 `state_inconsistency` 字段。
   - `0.14.24→0.14.25` roundtrip 无混装。
5. **对照**：固定 0.14.24 上重放缺标场景，**必须复现缺陷**——smoke 照常执行并写 `SMOKE_PASS`、archive 照常成功、`status` / `next` 无投影字段（防断言空转）。
6. **全局覆盖** 后 identity 复核全同源 0.14.25。
7. **smoke** 独立授权，写唯一 SMOKE-core-196 记录。

### 异常与边界

#### EX-63.1：隔离矩阵失败
- **触发条件**：任一矩阵断言红（拒绝未生效、副作用未清零、投影缺字段、补标后未放行）。
- **期望响应**：停止部署、回实现、重新 verify/build/pack；不得为过矩阵伪造 marker 或跳过对照。
- **副作用**：全局不受影响。

#### EX-63.2：对照空转
- **触发条件**：0.14.24 上缺标场景也被拒绝（旧版本就有该门）。
- **期望响应**：判 FAIL 并重写矩阵，而非放行部署。
- **副作用**：无。

#### EX-63.3：全局覆盖后行为异常
- **触发条件**：identity 漂移，或 fail-closed 误伤（前置满足却被拒绝）、投影漂移（一致状态下仍输出字段）。
- **期望响应**：按固定 0.14.24 tarball 回滚并复核 identity 全回 0.14.24。
- **副作用**：回滚留痕于部署报告。

### 追溯

- 需求：OpenLogos 0.14.25 候选发布需求。
- 功能规格：§2.67.5。
- 测试：UT-S19-45；smoke：SMOKE-core-196。

## smoke 沙箱复用

> 来源变更：verify-sandbox-reuse-0-16-1（决策 C01～C05）；功能规格 §2.91。

### 规则

1. `smoke.command` 经与 verify 同一个沙箱执行器运行，`smoke.sandbox_mode` 为 `auto` / `always` 且 `smoke.sandbox_reuse` 未设为 `false` 时，按 S13「S13 沙箱复用与增量同步时序」Step R1～R13 执行；世代锁、镜像同步、缓存路径、隔离不变量与 verify 完全相同。
2. smoke 与 verify 使用**同一个**持久沙箱项目目录（按项目根 realpath 定位），共享工作区世代与构建产物；二者并发时由世代锁互斥，后到者 `busy-fallback`。
3. `smoke.sandbox_cache_paths` 独立于 `verify.sandbox_cache_paths` 读取；非法项判定中的白名单结果路径取 smoke 的 `result_path`。两份配置不一致时，各自在本次运行中按自己的清单同步——被一方声明为缓存、另一方未声明的路径，在未声明方运行时按普通镜像路径同步（会被工作区覆盖或删除），因此建议两边保持一致。
4. `openlogos smoke --fresh-sandbox` 语义与 verify 相同（S13 EX-3.9）。
5. smoke JSON 的 `sandbox` 对象带 `reuse` 字段（`sandbox_mode=off` 时不出现），文本输出经 `sandbox.infos` 以 `ℹ️` 输出一行复用摘要；smoke 门禁定义、必要用例 skip 判定与 `SMOKE_PASS` / `SMOKE_FAIL` 写入规则不变。
6. 被超时强杀的 smoke 不释放世代锁；下次 verify / smoke 按 S13 EX-3.7 新建世代，旧世代列入 `abandoned`，不再在 `sandbox_root` 下每次累积新的一次性目录。

### 追溯

- 功能规格：§2.91；场景：S13「S13 沙箱复用与增量同步时序」EX-3.5～EX-3.12。
- 测试：UT-S19-57。

## smoke 环境一致性、环境证据与部署账本（environment-registry）

> 来源变更：environment-registry（决策 C04、C05、C06）。格式权威：`spec/environments.md` §3、§4.2、§5、§6。本节落实需求「S19 本地部署后负向 Smoke 要求」中已有的「smoke 只能在存在同环境 `DEPLOY_DONE` 后执行」，并补上「smoke 实际验证了该环境」的证据链。既有前置（「smoke 前置依赖 deploy-done」）、沙箱、覆盖检查与 skip 口径不变，本节判定排在它们之后。
>
> 增量修正（来源变更 fix-environment-registry-review-gaps，决策 C01、C02）：`SMOKE_DEPLOY_MARKER_INVALID` 在 JSON 下带 `error.details`；写入顺序改为与 `deploy-done` 一致的「先追加账本、后写 smoke 标记」，新增账本追加失败（EX-19.20）与标记阶段失败（EX-19.21）两条异常分支。

### 时序

```mermaid
sequenceDiagram
    participant U as 用户或 deployment-executor
    participant C as OpenLogos CLI
    participant F as environments.yaml
    participant M as DEPLOY_DONE
    participant S as 沙箱执行器
    participant R as smoke runner
    participant L as deployments.jsonl

    U->>C: Step S1: openlogos smoke --env prod
    C->>C: Step S2: 既有前置（smoke 需求、部署决策、DEPLOY_DONE 存在、[deploy] 全勾）
    C->>F: Step S3: 登记表存在则校验并解析 --env
    C->>M: Step S4: 读取 DEPLOY_DONE 并分三类
    C->>S: Step S5: 运行 smoke.command（注入 OPENLOGOS_SMOKE_ENV=prod）
    S->>R: Step S6: 执行 runner
    R-->>C: Step S7: 结果行（target_environment）
    C->>C: Step S8: 既有门禁判据 + 环境证据判定
    C->>L: Step S9: 存在活跃提案且传入 --env 时先追加 smoke 记录（ref 继承 DEPLOY_DONE）
    C->>C: Step S10: 再写 SMOKE_PASS 或 SMOKE_FAIL（账本已写时先快照两种标记，失败按快照恢复）
    C-->>U: Step S11: 输出门禁结论与环境证据
```

### 步骤说明

1. **用户或 deployment-executor** 经授权执行 `openlogos smoke --env <id|alias>`。
2. **CLI** 先执行既有前置：存在活跃提案时做既有 fail-closed 提案前置；没有活跃提案时（既有行为允许）跳过提案前置，后续不读 `DEPLOY_DONE`、`deploy_env_confirmed=false`、不写账本。
3. **CLI** 登记表存在时：非法报 `ENV_REGISTRY_INVALID`；未传 `--env` 报 `ENV_REQUIRED`；解析不到报 `ENV_UNKNOWN`。
4. **CLI** 存在活跃提案时读取 `DEPLOY_DONE`：0 字节或只含空白 → 旧空格式，放行且 `deploy_env_confirmed=false`；合法 JSON 对象 → 环境一致则 `deploy_env_confirmed=true`，不一致时**登记表存在**报 `SMOKE_ENV_MISMATCH`、登记表不存在则放行且未确认，`environment` 为 null 则放行且未确认；非空损坏 → `SMOKE_DEPLOY_MARKER_INVALID`（点名问题字段，无论有无登记表；JSON 下 `error.details.problems` 为问题字段名数组）；文件存在但无法读取 → 同一错误码，`error.details.problems` 为 `["unreadable"]` 并带 `error.details.reason`（I/O 原因），不按旧空格式放行。拒绝路径不运行命令、不写 smoke marker、不写账本。
5. **CLI** 配置了 `smoke.command`（或默认 dispatcher）时先清空结果文件再运行（既有行为），本次 `fresh_results=true`；登记表存在且传入 `--env` 时把 `OPENLOGOS_SMOKE_ENV=<id>` 传入子进程，沙箱内执行同样可读到。未运行命令时既有门禁直接汇总结果文件中已有的行，`fresh_results=false`。
6. **smoke runner** 执行用例。
7. **smoke runner** 在结果行写 `target_environment`，声明实际验证的环境 id。
8. **CLI** 先按既有判据得出门禁结论，再判定环境证据：任一行声明不一致 → `env_evidence=mismatch`，登记表存在时门禁 FAIL、原因 `SMOKE_ENV_EVIDENCE_MISMATCH`；全部声明一致 → `declared`；存在缺失或无结果行 → `missing`（门禁不变，兼容旧 runner）。
9. **CLI** 存在活跃提案且传入 `--env` 时先追加 smoke 记录：`deploy_id`、`ref` 取自 `DEPLOY_DONE`（旧空格式为 null），不读 HEAD；`verified` 仅在 `result=pass`、`env_evidence=declared`、`fresh_results=true`、`deploy_env_confirmed=true`、`ref` 非 null 时为 true。无活跃提案时不写账本。 账本追加在两个写入方共用的账本锁内进行；追加失败（含锁等待超时）时不写、不改任何 smoke 标记，以 `SMOKE_LEDGER_WRITE_FAILED` 结束（EX-19.20）。
10. **CLI** 再写 `SMOKE_PASS` 或 `SMOKE_FAIL`（仍为空文件），并删除对侧旧标记。本次已写账本时，变更标记前先快照两种标记的存在性与原始内容；标记阶段任一步失败按快照恢复并撤销本次账本行（EX-19.21）。未写账本时标记写入失败仍按既有行为静默跳过。
11. **CLI** 输出门禁结论；登记表存在时 JSON 输出含 `environment_evidence` 对象。

### 异常与边界

#### EX-19.11：部署环境与 smoke 环境不一致
- **触发条件**：登记表存在，`DEPLOY_DONE.environment=test`，本次 `--env prod`。
- **期望响应**：`SMOKE_ENV_MISMATCH`，退出码 1。无登记表时同样的标签不一致不拒绝，门禁与退出码不变，仅 `deploy_env_confirmed=false`（见 EX-19.17）。
- **副作用**：登记表存在时无（不运行命令、不写 marker、不写账本）。

#### EX-19.12：`DEPLOY_DONE` 非空损坏
- **触发条件**：内容被截断为非法 JSON、不是对象、缺字段或字段类型非法。
- **期望响应**：`SMOKE_DEPLOY_MARKER_INVALID`，点名问题字段：message 文本列出问题，`--format json` 下另带 `error.details.problems`（问题字段名数组）；恢复须重新执行 `deploy-done --env <id> [--ref <revision>]`。`DEPLOY_DONE` 存在但无法读取（被目录替代、权限不足、检查后消失）时同样拒绝，`error.details.problems` 为 `["unreadable"]`，`error.details.reason` 为 I/O 原因。
- **副作用**：无；CLI 不按存在性猜测、不自愈。

#### EX-19.13：旧空 `DEPLOY_DONE` 或 `environment` 为 null
- **触发条件**：marker 为旧版写出的空文件，或合法 JSON 但未记录环境。
- **期望响应**：放行，门禁按既有判据；账本 `deploy_env_confirmed=false`、`verified=false`。
- **副作用**：正常写 smoke marker 与账本。

#### EX-19.14：结果声明的环境与目标不一致
- **触发条件**：参数与 marker 都为 prod，runner 结果行声明 `target_environment: test`。
- **期望响应**：门禁 FAIL（`SMOKE_ENV_EVIDENCE_MISMATCH`），写 `SMOKE_FAIL`，账本 `env_evidence=mismatch`、`verified=false`。
- **副作用**：写 `SMOKE_FAIL` 与账本。

#### EX-19.15：旧 runner 不声明环境
- **触发条件**：结果行不含 `target_environment`。
- **期望响应**：门禁按既有判据（可写 `SMOKE_PASS`）；账本 `env_evidence=missing`、`verified=false`。
- **副作用**：正常写 marker 与账本。

#### EX-19.16：部署后 HEAD 改变或部署版本未知
- **触发条件**：部署时 `--ref R1`，smoke 时 HEAD 已为 R2；或部署时未传 `--ref`。
- **期望响应**：smoke 记录 `ref=R1`（`observed_head=R2` 仅观察）；部署未传 `--ref` 时 `ref=null`、`verified=false`。
- **副作用**：无额外副作用。

#### EX-19.17：无登记表
- **触发条件**：项目不存在 `logos/environments.yaml`。
- **期望响应**：不注入 `OPENLOGOS_SMOKE_ENV`，输出与退出码不变；合法 marker 的环境标签与 `--env` 不一致时不拒绝，只记 `deploy_env_confirmed=false`；`env_evidence` 仍以原始标签计算并写入账本（存在活跃提案且传入 `--env` 时），但 `mismatch` 不改变门禁。唯一行为差异是非空损坏 marker 被拒绝（EX-19.12）。
- **副作用**：仅文件层面新增（账本）。

#### EX-19.18：未运行 smoke 命令、只汇总已有结果
- **触发条件**：未配置 `smoke.command` 且无默认 dispatcher；结果文件中留有上一代部署（如 R1）的通过结果且 `target_environment` 与本次一致；当前 `DEPLOY_DONE` 为重新部署的 R2。
- **期望响应**：门禁按既有判据汇总（可写 `SMOKE_PASS`）；账本 smoke 记录 `fresh_results=false`、`verified=false`，`ref=R2` 但不构成「R2 已在该环境验证」。
- **副作用**：正常写 smoke marker 与账本。

#### EX-19.19：无活跃提案

- **触发条件**：没有 `logos/.openlogos-guard`，执行 `smoke --env <x>`。
- **期望响应**：既有流程照常执行，输出与退出码与引入前一致（登记表存在时环境解析规则照常生效）；不读 `DEPLOY_DONE`、不写提案标记。部署执行未启用（`spec/environments.md` §1）时 `deploy_env_confirmed=false`、`verified=false`，与引入前一致。部署执行已启用时按「smoke 部署身份核对（environment-deploy）」以账本中该环境最近一条 deploy 记录为部署身份：该记录 `result=done` 时 `deploy_env_confirmed=true`，`verified` 按既有规则计算（`ref` 为 null 时不成立）；没有 deploy 记录时 `deploy_id`、`ref` 为 null、`deploy_env_confirmed=false`。
- **副作用**：部署执行未启用时不写账本，不伪造 `slug`、`deploy_id`、`ref`；部署执行已启用时追加 `slug` 为 null 的 smoke 记录（来源变更 environment-deploy，决策 C15）。

#### EX-19.20：账本追加失败
- **触发条件**：存在活跃提案且传入 `--env`，门禁已得出结论；追加账本 smoke 行失败——账本锁被其他进程占用超过等待上限（5 秒），或账本文件不可写、被目录占据等。
- **期望响应**：错误 envelope `SMOKE_LEDGER_WRITE_FAILED`，退出码 1；`error.details` 含 `reason`（失败原因）与 `gate_result`（本次门禁结论），`message` 说明已按门禁结论写出的 `smoke-report.md` 仍保留；不以未捕获异常退出。
- **副作用**：`SMOKE_PASS` / `SMOKE_FAIL` 与执行前逐字一致（不写、不删）；账本无本次的行或残片（追加中途失败的残片在锁内截掉）；`smoke-report.md` 可能已按本次结论写出。

#### EX-19.21：账本已写、标记阶段失败
- **触发条件**：本次 smoke 行已追加；随后写目标标记失败，或目标标记已写成、删除对侧旧标记失败（例如运行前有旧 `SMOKE_FAIL`、本次 PASS，`SMOKE_PASS` 写成但删除 `SMOKE_FAIL` 遇 EACCES；反向同理）。
- **期望响应**：按执行前快照恢复两种标记——删除本次新建的标记、写回被删或被改的旧标记——并按整行原文撤销本次账本行，以 `SMOKE_LEDGER_WRITE_FAILED`（退出码 1）结束，`error.details.rollback` 为 `complete`。恢复动作逐项捕获：任一项恢复失败时仍输出同一结构化错误，`rollback` 为 `incomplete`，`rollback_problems` 点名未恢复的位置及原因，不让二次异常逃逸、不声称已完整恢复。
- **副作用**：恢复完成时两种标记的存在性与内容和执行前逐字一致，账本中其他记录（含其他写入方在此期间追加的记录）逐字节保留；恢复未完成时现场以 `rollback_problems` 为准，需人工处理。

### 追溯

- 需求：S19 验收条件（environment-registry 新增项）、「S19 本地部署后负向 Smoke 要求」同环境要求。
- 功能规格：§2.93.4、§2.93.5；规范：`spec/environments.md` §4.2、§5、§6、§8，`spec/cli-json-output.md`「`openlogos smoke`」；`spec/test-results.md`「Smoke 结果与覆盖预检」。
- 测试：UT-S19-58～UT-S19-67、ST-S19-25～ST-S19-27；增量修正（fix-environment-registry-review-gaps）：UT-S19-68～UT-S19-71、ST-S19-28。

## smoke 部署身份核对（environment-deploy）

> 来源变更：environment-deploy（决策 C15）。格式权威：`spec/environments.md` §4.2「部署身份核对」、§5.1、§5.2。版本通道（S42）让环境的当前部署不再只由提案落标决定：提案落标之后该环境可能又被发布了其他版本，若仍以提案的 `DEPLOY_DONE` 作为 smoke 的部署身份，会给旧 `deploy_id` / `ref` 附上新结果的验证事实。本节修订「smoke 环境一致性、环境证据与部署账本（environment-registry）」的 Step 2、Step 4 与 Step 9，其余步骤、沙箱、覆盖检查与 skip 口径不变。**本节全部新增行为只在部署执行已启用时生效**（`spec/environments.md` §1：登记表中至少一个环境配置了 `deploy`，或账本中已有 `openlogos deploy` 写出的记录）；未启用的项目 smoke 的读取、输出与账本写入与引入前逐字一致（review delta-r1 F3）。

### 步骤修订

- **Step 2 修订**：没有活跃提案时跳过提案前置、不读 `DEPLOY_DONE`；部署执行已启用且传入 `--env` 时，部署身份改为取自账本（见 Step 4b）。
- **Step 4a（新增，排在 Step 4 的三类分类之后）**：部署执行已启用、传入 `--env` 且存在活跃提案、`DEPLOY_DONE` 为合法新格式时，CLI 读取账本中该环境最近一条 deploy 记录（任意 `result`；同一 `deploy_id` 取最后一条）。该记录存在且其 `deploy_id` 不等于 `DEPLOY_DONE.deploy_id` 时报 `SMOKE_DEPLOY_SUPERSEDED`（退出码 1，`details` 给出 marker 与账本最新记录的 `deploy_id`、`ref`、通道与结果），不运行 `smoke.command`、不写结果、不写标记、不写账本、不改写 `DEPLOY_DONE`。旧空格式 marker 或该环境没有 deploy 记录时不做此核对。
- **Step 4b（新增）**：部署执行已启用、传入 `--env` 且没有活跃提案时，CLI 以该账本记录为部署身份：`deploy_id`、`ref` 取自记录，`deploy_env_confirmed` 在记录 `result=done` 时为 true；没有记录时三者分别为 null、null、false。
- **Step 9 修订**：存在活跃提案时 smoke 记录的 `deploy_id`、`ref` 取自 `DEPLOY_DONE`（经 Step 4a 已确认与账本最新记录一致）；没有活跃提案且部署执行已启用时取自 Step 4b，追加 `slug` 为 null 的 smoke 记录，只写账本、不写任何提案标记（没有标记阶段）。`verified` 规则不变。

### 异常与边界

#### EX-19.22：提案部署身份已被后续部署取代
- **触发条件**：当前提案已把 prod 部署为 R1（`DEPLOY_DONE.deploy_id=d1`），之后经 `openlogos deploy --env prod --ref R2` 版本通道部署 R2（账本最新记录 `deploy_id=d2`），再执行 `smoke --env prod`。
- **期望响应**：`SMOKE_DEPLOY_SUPERSEDED`，退出码 1；消息提示在提案通道重新部署后再执行 smoke。
- **副作用**：零副作用——不运行 `smoke.command`、不写 `SMOKE_PASS` / `SMOKE_FAIL`、不写账本、不改写 `DEPLOY_DONE`。

#### EX-19.23：后续部署失败或结果未知
- **触发条件**：提案落标后，同一环境又有一次 `result=failed` 或 `unknown` 的部署。
- **期望响应**：同 EX-19.22。失败或结果未知的部署可能已部分改变环境，不能证明环境仍运行提案部署的版本。
- **副作用**：同 EX-19.22。

#### EX-19.24：无活跃提案、版本未确认
- **触发条件**：无活跃提案，账本中 prod 最近一条 deploy 记录 `result=done`、`ref=null`（CI 版本未确认），执行 `smoke --env prod`，runner 全部声明 prod 并通过。
- **期望响应**：门禁 PASS，`environment_evidence.deploy_env_confirmed=true`、`ref=null`、`verified=false`、`ledger_written=true`。
- **副作用**：追加 `slug` 为 null 的 smoke 记录；不写提案标记。

### 追溯

- 需求：「S42: 按环境执行部署与回滚」验收条件「smoke 部署身份被取代」。
- 功能规格：§2.93.4；规范：`spec/environments.md` §4.2、§5.1、§5.2、§8；`spec/cli-json-output.md`「smoke / env / status 部署字段增量（environment-deploy）」。
- 测试：UT-S19-72、UT-S19-73、ST-S19-29。

## 按模块限定 smoke（module-scoped-env-smoke）

> 来源变更：module-scoped-env-smoke（决策 C01；proposal-r1 F2）。权威定义见 `spec/environments.md` §14.3、§14.5～§14.7，`spec/test-results.md`「按模块限定 smoke 范围的运行约定」，功能规格 §2.98。本节在既有前置门、环境一致性与部署身份核对之前插入「目标模块与部署上下文」判定，并订正 `--auto` 的 smoke 命令文本。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| D | 用户 / AI driver | 执行 `openlogos smoke --env <id>` |
| CLI | `openlogos smoke` | 判启用 → 定目标模块与上下文 → 选用例与命令 → 执行 → 判定 |
| P | 活跃提案目录 | `DEPLOY_DONE` / `SMOKE_PASS` / `SMOKE_FAIL` |
| L | 部署账本 | 环境最近一条 deploy 记录、smoke 记录 |
| X | smoke 命令 | `smoke.modules.<m>.command` 或项目级 `smoke.command` |

### 时序

```mermaid
sequenceDiagram
    participant D as 用户或 AI driver
    participant CLI as openlogos smoke
    participant P as 活跃提案目录
    participant L as 部署账本
    participant X as smoke 命令

    D->>CLI: Step 1: smoke --env team-prod
    CLI->>CLI: Step 2: 启用判定，未启用则走既有流程
    CLI->>CLI: Step 3: 目标模块，team-prod 唯一属于 team 则取 team
    alt 目标模块等于活跃提案模块
        CLI->>P: Step 4a: 提案上下文，既有前置与 DEPLOY_DONE 分类
    else 目标模块不同于提案模块或无活跃提案
        CLI->>L: Step 4b: 版本上下文，取该环境最近 deploy 记录作为部署身份，不读提案标记
    end
    CLI->>CLI: Step 5: 应覆盖用例按目标模块是否为独立 smoke 模块确定，team 配置了独立命令则只取 team 前缀规格，选 smoke.modules.team 或项目级命令
    CLI->>X: Step 6: 清空结果文件后执行，注入 OPENLOGOS_SMOKE_MODULE=team 与 OPENLOGOS_SMOKE_ENV
    X-->>CLI: Step 7: 结果行
    CLI->>CLI: Step 8: 只保留应覆盖集合 S 内的结果，其余已定义 ID 忽略并计数，按 S 判定覆盖与门禁
    alt 提案上下文
        CLI->>L: Step 9a: 追加账本 smoke 行
        CLI->>P: Step 10a: 写 SMOKE_PASS 或 SMOKE_FAIL
    else 版本上下文
        CLI->>L: Step 9b: 只追加账本 smoke 行，slug 为 null，不写任何提案标记
    end
    CLI-->>D: Step 11: 输出 JSON，顶层带 scope
```

### 步骤说明

1. **Step 2**：启用条件见 `spec/environments.md` §14.1；未启用时本节全部步骤不发生，行为逐字节不变。
2. **Step 3**：`--env` 唯一属于模块 m 时目标模块为 m；未传 `--env`、环境不属于任何模块或为共享环境时，有活跃提案取提案模块，无活跃提案不限定模块（全部用例、项目级命令）。目标模块声明含失效引用时在此拒绝，`ENV_GATE_REFERENCE_UNKNOWN`。
3. **Step 4a**：提案上下文沿用既有四项前置（smoke 需求、部署决策、`DEPLOY_DONE`、`[deploy]` 全勾）、`DEPLOY_DONE` 分类与部署身份核对。
4. **Step 4b**（proposal-r1 F2）：版本上下文不套用活跃提案前置——core 有未部署的活跃提案时，team 版本部署后的 smoke 不会因 core 缺 `DEPLOY_DONE` 被 `SMOKE_DEPLOY_NOT_DONE` 拒绝；部署身份与无活跃提案分支同一规则。
5. **Step 5～6**：用例范围与命令选择见 `spec/environments.md` §14.5；runner 覆盖诊断只按实际所用命令判定。
6. **Step 5、8**（delta-r1 F2；smoke-scope-isolated-modules C01）：独立 smoke 模块指在 `smoke.modules.<m>` 中显式配置了有效非空 `command` 的已登记模块（`scope.command_source="module"`）；只写 `result_path` / `report_path`、空对象或缺省 `command` 的模块不是独立模块（proposal-r1 F1）。目标模块 m 为独立模块时 S = `m-` 前缀规格 ∪ C；否则 S = 全部 smoke 规格 − 其他独立模块前缀规格 ∪ C，不带前缀的规格只计入非独立模块。C 在提案上下文为本提案新增或修改的 smoke 用例（可属其他模块前缀或不带前缀），在版本上下文为空（不读取无关活跃提案的变更用例）。覆盖与结果过滤用同一个 S：已定义但不在 S 中的结果计入 `scope.out_of_scope_result_count` 并忽略；S 内结果全部保留——其他模块前缀的变更用例 pass 满足覆盖、fail 阻断、缺结果 uncovered；未定义 ID 照旧判定。
7. **Step 9b**：版本上下文不读不写 `DEPLOY_DONE` / `SMOKE_PASS` / `SMOKE_FAIL`，活跃提案的 `proposal_step` 保持不变。
8. **未声明环境的目标模块**（如 core）：按无登记表原逻辑，`--env` 可选、只作标签，不做环境证据门禁与部署身份核对，不写账本。core 提案下 `smoke --env team-prod` 不属于此类：Step 3 已按环境归属把目标模块定为 team，进入版本上下文（delta-r1 F1）。

### 订正：`--auto` 的 smoke 命令

前文「`--auto` 下宿主 driver 自动运行 `openlogos smoke`」细化为：`next --auto` 在 `ready-to-smoke` 生成的 `auto_execute.command`，于活跃提案 `DEPLOY_DONE` 记录了 `environment` 时为 `openlogos smoke --env <environment>`；旧空格式、`environment` 为 null 或读取失败时为 `openlogos smoke`。与是否启用按模块区分无关（`spec/environments.md` §14.7）。

### 异常与边界

- **模块不确定**：`scope.mode=project`，`fallback_reason` 取 `no_env_no_proposal`、`env_unattributed` 或 `env_shared`，用全部用例与项目级命令。
- **smoke.modules 未登记的模块 id**：警告 `smoke_module_unknown`，忽略该项，不影响门禁。
- **模块未配置 smoke.modules**：用项目级命令；该模块不是独立模块，应覆盖用例为全部规格扣除其他独立模块前缀规格（加 C），不带前缀的规格照旧计入（smoke-scope-isolated-modules）。
- **core 有活跃提案、team 版本部署后 smoke**：见 Step 4b、9b；core 的阶段与全部标记不变。
- **环境不属于目标模块**：`ENV_MODULE_MISMATCH`，零副作用。
- **独立模块与不带前缀的规格**（smoke-scope-isolated-modules）：runlogos 形态项目中 team 配置了独立命令、core 没有，`logos/resources/test/smoke/` 另有不带模块前缀的 core 发布 smoke 规格。team smoke 只覆盖 `team-` 前缀规格（加 C），不被这些发布规格拖成 uncovered；core smoke 覆盖全部规格扣除 `team-` 前缀规格，发布规格照旧计入，不漏测。独立模块自己的 smoke 规格须带模块前缀。
- **只配置路径覆盖的模块**（proposal-r1 F1）：`smoke.modules.core` 只写 `report_path` / `result_path` 或为空对象时 core 仍执行项目级 runner、不是独立模块，不带前缀的发布用例照旧计入其 S，项目 runner 输出的 fail 阻断门禁，不得被当作范围外结果忽略。

### 追溯

- 规范：`spec/environments.md` §14.3、§14.5～§14.7；`spec/cli-json-output.md`「smoke / env / next 按模块区分增量」；`spec/test-results.md`「按模块限定 smoke 范围的运行约定」。
- 测试：`core-S19-test-cases.md`「按模块限定 smoke 与 next 带 --env 测试」（UT-S19-74 起、ST-S19-30 起）；smoke：SMOKE-core-289 起。

## 多模块项目写模块冒烟报告（module-scoped-phase-reports）

> 来源变更：module-scoped-phase-reports（决策 C01）。判据见功能规格 §2.99.3、§2.99.6，`spec/test-results.md`「多模块项目的模块验收报告与模块冒烟报告（module-scoped-phase-reports）」，`spec/environments.md` §14.9。本节在「按模块限定 smoke（module-scoped-env-smoke）」时序的门禁判定之后、输出之前插入模块冒烟报告的写入；目标模块与上下文、应覆盖集合 S 的计算不变。

### 场景目标

多模块项目中，smoke 在写共用 `smoke-report.md` 之外，为能确定归属的 initial 模块写 `<m>-smoke-report.md`，让 initial 模块凭本模块的冒烟结论离开 phase.3-8；不能确定归属时不写，避免用项目级命令的结果覆盖模块命令的结果。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| D | 用户 / AI driver | 执行 `openlogos smoke [--env <id>]` |
| CLI | `openlogos smoke` | 定目标模块 → 执行 → 判定 → 写共用报告与模块报告 |
| FS | `logos/resources/verify/` | `smoke-report.md` 与 `<m>-smoke-report.md` |

### 前置条件

- `logos-project.yaml` 登记了两个及以上模块，其中至少一个为 `lifecycle: initial`。
- smoke 能执行到 Gate 3.8 判定。

### 成功后置条件

- 下述三种情形之一成立时写出（整份覆盖）对应的模块冒烟报告，Summary 含「模块」行，Gate 与本次 Gate 3.8 相同；共用报告、`SMOKE_PASS` / `SMOKE_FAIL`、账本行与修改前一致。

### 时序图

```mermaid
sequenceDiagram
    participant D as 用户或 AI driver
    participant CLI as openlogos smoke
    participant FS as logos/resources/verify/

    D->>CLI: Step 1: smoke --env team-prod
    CLI->>CLI: Step 2: 按既有流程定目标模块与上下文、计算 S、执行命令、判定 Gate 3.8
    CLI->>FS: Step 3: 写共用 smoke-report.md（不变）
    alt 按模块区分未启用
        CLI->>FS: Step 4a: 为每个 initial 模块写 m-smoke-report.md（内容即项目级结果）
    else 已启用且目标模块确定为 initial 模块 t
        CLI->>FS: Step 4b: 写 t-smoke-report.md（用例子集为本次 S(t)）
    else 已启用但不限定模块，或目标模块为 launched
        CLI->>CLI: Step 4c: 不写任何模块冒烟报告
    end
    CLI-->>D: Step 5: 输出结果（JSON 字段集合不变）
```

### 步骤说明

1. **用户或 AI driver** 执行 `openlogos smoke --env team-prod`。
2. **CLI** 按既有流程确定目标模块与上下文（`resolveTargetModule`）、计算应覆盖集合 S、执行命令并判定 Gate 3.8。判定之前就以错误退出时，后续步骤都不发生。
3. **CLI** 按既有规则写共用 `smoke-report.md`。
4. **CLI** 写模块冒烟报告：
   - 按模块区分未启用（`spec/environments.md` §14.1）：项目级 smoke 的应覆盖用例就是全部规格，为每个 initial 模块各写一份，内容即项目级结果，「模块」行写各自的 id；
   - 已启用且目标模块确定（`scope.mode=module`，提案上下文或版本上下文）为 initial 模块 t：写 `<t>-smoke-report.md`，统计按本次 S(t)；
   - 已启用但本次不限定模块（`scope.mode=project`），或目标模块为 launched 模块：不写。
5. **CLI** 输出结果；PASS 与 FAIL 都写模块报告，与共用报告一致。
6. **保留路径与写入次序**（delta-r1 F1）：Step 3 写共用报告前，若配置的 `smoke.report_path` 或目标模块的 `smoke.modules.<id>.report_path`（覆盖或回落后的取值）解析为任一已登记模块的模块报告路径，共用报告改写到默认路径 `logos/resources/verify/smoke-report.md` 并给出警告 `smoke_report_path_reserved`；环境证据收尾对共用报告的重写同样落在该实际路径。Step 4 的模块报告在共用报告最后一次写入之后、以原子发布写入，Gate 取最终结论。

### 异常与边界

#### EX-MR.1：已启用但回落项目级

- **触发条件**：team 配置了 `smoke.modules.team.command`（已启用）；执行 `openlogos smoke`，未传 `--env` 且无活跃提案（`fallback_reason=no_env_no_proposal`）。
- **期望响应**：只写共用报告；`team-smoke-report.md` 若已存在，内容与修改时间不变。
- **副作用**：无。

#### EX-MR.2：目标模块为 launched 模块

- **触发条件**：core（launched）提案执行 `smoke`，目标模块为 core。
- **期望响应**：不写 `core-smoke-report.md`；core 继续看 `SMOKE_PASS` / `SMOKE_FAIL`。
- **副作用**：无。

#### EX-MR.3：Gate 3.8 FAIL

- **触发条件**：team 版本上下文 smoke，S(team) 中有用例 fail。
- **期望响应**：写出 `team-smoke-report.md`，Gate 行为 FAIL；team 停在 phase.3-8。
- **副作用**：无。

#### EX-MR.5：配置的报告路径指向其他模块的模块报告

- **触发条件**：core（launched）提案执行 `smoke`，`smoke.report_path` 配置为 `logos/resources/verify/team-smoke-report.md`；team 已完成 3-6、3-7，自己的 smoke 尚未通过；core 的 Gate 3.8 为 PASS。
- **期望响应**：共用报告写到 `logos/resources/verify/smoke-report.md`，`diagnostics` 含 `smoke_report_path_reserved`；`team-smoke-report.md` 不被创建或改写；team 停在 phase.3-8，`launch team` 被拒绝。
- **副作用**：无。

#### EX-MR.6：模块级 report_path 与本模块的模块报告同名

- **触发条件**：`smoke.modules.team.report_path` 为 `logos/resources/verify/team-smoke-report.md`，执行 `smoke --env team-prod`。
- **期望响应**：共用报告改写到默认路径并给出 `smoke_report_path_reserved`；`team-smoke-report.md` 只含模块报告 writer 写入的内容（「模块」行为 team）。
- **副作用**：无。

#### EX-MR.4：判定前就被拒绝

- **触发条件**：`ENV_MODULE_MISMATCH`、`ENV_GATE_REFERENCE_UNKNOWN`、部署身份核对失败等在 Gate 判定前退出的错误。
- **期望响应**：不写共用报告之外的任何模块报告（共用报告按既有规则处理）。
- **副作用**：无。

### 追溯

- 需求：「S11/S13/S14/S19/S21/S42 多模块 initial 模块按模块阶段报告验收补充」AC-MOD-REPORT-05。
- 功能规格：§2.99.2、§2.99.3、§2.99.6。
- 测试：UT-S19-90 起、ST-S19-33 起；smoke：SMOKE-core-298 起。

## smoke 验收历史留存（verification-history）

### 目标

让每一次进入执行的 `openlogos smoke` 都留下一条不会被覆盖的历史，共用 smoke 报告与历史都取自同一份最终门禁数据。规则权威见功能规格 §2.104；verify 侧时序见 `core-S13-verify-results.md`「验收历史留存与查询时序（verification-history）」。

### 参与者

- 用户或自动化宿主
- OpenLogos CLI（`openlogos smoke`）
- ResultPathLock、smoke runner、VerificationHistory
- 沙箱回收、环境证据与部署账本

### 前置条件

- 项目已初始化；smoke 配置可解析；本次命令已通过用法、配置、环境与部署身份核对等前置检查（未通过时不开启运行、不留历史）。

### 时序图

```mermaid
sequenceDiagram
    actor Caller as 用户/宿主
    participant CLI as openlogos smoke
    participant Lock as ResultPathLock
    participant Runner as smoke runner
    participant Gate as 门禁判定
    participant Hist as VerificationHistory

    Caller->>CLI: smoke [--env <id>] [--format json]
    CLI->>CLI: Step 1 前置检查（拒绝则退出，不记录）
    CLI->>Lock: Step 2 开启运行：获取有效 result_path（含模块级覆盖）的锁
    alt 冲突
        CLI-->>Caller: RESULT_PATH_BUSY（退出 2，不记录）
    else 已持有
        opt 配置了 smoke 命令
            CLI->>Runner: Step 3 截断结果并运行（result_source=executed）
            Runner-->>CLI: smoke-results.jsonl
        end
        alt 早退（NO_SMOKE_RESULTS / NO_SMOKE_CASES）
            CLI->>Hist: Step 4a outcome=aborted，沿用既有错误信封并附 error.details.history
            CLI->>Lock: 释放
        else 可判定
            CLI->>Gate: Step 5 用例统计 → 沙箱失败改判 → 环境证据改判
            Gate-->>CLI: 最终门禁
            CLI->>CLI: Step 6 由最终数据渲染报告字节（一次，留在内存），写共用 smoke 报告、SMOKE_PASS/FAIL、部署账本 smoke 摘要
            CLI->>Hist: Step 7 outcome=completed（环境、deploy_id、计数、失败用例；报告快照用同一份内存字节）
            CLI->>Lock: Step 8 释放
            CLI-->>Caller: 门禁结论 + data.history
        end
    end
```

### 步骤说明

1. **Step 1～2**：进入执行前的拒绝（含环境不属于模块、部署身份核对失败）不留历史；锁集合为按项目级与 `smoke.modules.<id>` 覆盖解析后的有效 `result_path`。
2. **Step 3**：运行了 smoke 命令时 `result_source=executed`；未配置命令、只汇总既有结果时为 `reused`。
3. **Step 5～6**：`collectSmokeData` 不再提前写共用报告；共用报告在沙箱失败改判与环境证据改判之后由同一份最终数据经既有渲染逻辑渲染一次，字节留在内存中写入共用报告路径，报告快照使用同一份字节、不从共用路径回读（两个模块的 `result_path` 不同而 `report_path` 相同时，共用路径可能被另一次运行覆盖），路径与格式不变；`SMOKE_PASS` / `SMOKE_FAIL` 与部署账本 smoke 摘要按既有规则写入。
4. **Step 7**：中央索引只写结构化字段（`environment`、`deploy_id`、计数、失败 / 跳过用例 ID 等）；runner 的 `detail`、`error`、`evidence`、`not_applicable_reason` 属自由文本，默认随完整记录写入提案运行目录，`verify.history.raw_in_proposal=false` 时只写本机原文目录。

### 异常与边界

#### EX-19H.1: 无环境登记表时沙箱失败改判
- 用例全部通过，没有环境登记表，沙箱回收中另一项白名单产物校验失败，门禁改判 FAIL。
- 命令结果、共用 smoke 报告与历史都是 FAIL（修正前共用报告会停留在 PASS）。

#### EX-19H.2: 无结果或无用例早退
- 触发条件限定为既有早退路径，以**采集时**结果文件的状态与本提案变更 smoke 用例集合为准：采集时结果文件不存在且本提案没有变更 smoke 用例（`NO_SMOKE_RESULTS`）——既包括未配置 `smoke.command` 且文件本就不存在，也包括配置了命令、runner 执行后预创建的空文件被删除或替换失败而不复存在；或没有 smoke 用例规格（`NO_SMOKE_CASES`）。
- 写 `outcome=aborted` 记录，沿用既有 stderr 错误信封、错误码与退出码，`error.details.history` 给出历史元数据。
- 不属于早退：smoke 命令运行后未写任何结果行、采集时预创建的空文件仍在，照常到达门禁，按未覆盖判 FAIL，记 `completed`；结果文件不存在但本提案有变更 smoke 用例时，沿用既有带门禁数据的返回路径，同样记 `completed`。

#### EX-19H.5: 不同结果路径、相同报告路径的并发
- 两个模块各自配置不同的 `smoke.modules.<id>.result_path`，`report_path` 都回落到同一项目级路径，两次 smoke 同时运行（运行锁互不冲突）。
- 每次运行的报告快照与其中央索引结论一致（快照取自本次内存字节）；共用报告路径的最终内容为最后一次写出的报告——即使某次运行写完共用报告后、写快照前，共用报告已被另一次运行覆盖，该次的快照仍是它自己的报告。

#### EX-19H.3: 复用既有结果
- 未配置 smoke 命令，只汇总既有结果文件。
- 记录的 `result_source` 为 `reused`。

#### EX-19H.4: runner 自由文本
- runner 在 `detail` 中输出了敏感内容。
- 中央索引不含该内容；默认出现在提案运行目录的完整记录中；关闭 `raw_in_proposal` 后只出现在本机原文目录。

### 追溯

- 需求：「S13/S19 验收历史留存与追溯要求」。
- 规格：功能规格 §2.104；架构「五十八、验收历史留存与查询」。
- 测试：UT-S19-100～UT-S19-107、ST-S19-34。

## Windows 公开版原地升级与入口核验

### 场景目标

用户能从已安装的旧版升级，并在新 CMD 键入 `openlogos --version` 时看到目标版本。公开源、镜像和命令入口各有独立证据。

### 操作时序

1. 用户从官网下载可审阅的 Windows 升级脚本并显式执行，传入公告版本。脚本解析本机 npm 与全局 prefix，用 npm 官方源安装精确版本，并检查该 prefix 的 OpenLogos 启动脚本及实际版本。
2. 读取机器及当前用户 Path，按 Windows 的顺序组成新进程环境，执行 CMD 的入口和版本检查。旧入口遮蔽时，在写入前模拟将 npm prefix 移到用户 Path 前方。模拟仍受系统级优先入口或当前目录影响时输出实际入口及可直接调用的目标入口。
3. 模拟成功时持久化当前用户 Path，保留其他目录、环境变量引用及其相互顺序。通知 Windows 环境变更，在重新读出持久化值的新进程中复核实际裸命令与版本。复核失败时恢复 Path 原值。
4. 发布后分别读官方 registry 与 npmmirror 的目标版本及 tarball，记录可下载状态。镜像滞后时继续提供官方源的确定版本命令，可调用镜像现有的同步服务。

### 验收证据

- Windows CI 用真实 npm 和 CMD 验证一次性旧版安装位置上的升级、旧入口遮蔽、用户级修复与无写入的不可修复分支。
- 公网 smoke 核对官方包、官网脚本与真实 Windows 升级证据。镜像状态单独记录供公告使用。

## S19 SMOKE 人工标记读取与人工判定接入（smoke-manual-acceptance）

> 来源变更：smoke-manual-acceptance（决策 C01、C02；proposal-r1 F2～F6、proposal-r2 F3/F6 处置）。规则权威见功能规格 §2.107、`spec/environments.md` §15、`spec/test-results.md`「Smoke 结果与覆盖预检」。人工验收的完整场景见 S46；本节只说明 S19 门禁在哪些地方接入、哪些地方不变。

### 首格读法与人工集合

- `extractSmokeIdsFromContent` 的首格读法容忍人工标记：首格为 `SMOKE-<…> [manual]` 或 `SMOKE-<…> [manual/<平台>]` 的行与裸 ID 行同样计为「表格用例行」，正则与 UT/ST 同源（`MANUAL_MARKER_RE`）。整份文件只要有一行表格用例（含人工行），就不再退回全文扫描。
- 读取输出两份集合：自动集合（裸 ID 行）进入既有 defined / covered / uncovered 计算与 §2.24 runner 覆盖预检；人工集合不计入 defined，不要求 runner，不进入 `changed_case_ids` 的必要证据判定（§2.48），只交给人工阶段（S46）。
- 结果文件中出现人工集合里的 ID 时，门禁 FAIL，诊断 `manual_smoke_result_id`。

### 门禁顺序

```mermaid
sequenceDiagram
    participant S as openlogos smoke
    participant C as smoke-coverage
    participant M as manual-acceptance（S46）
    participant L as 部署账本

    S->>C: Step 1: 读取规格 → 自动集合 + 人工集合
    alt 自动集合非空
        S->>S: Step 2a: 既有判定（NO_SMOKE_RESULTS / 覆盖 / 平台跳过 / 环境证据 / 沙箱）
    else 自动集合为空且人工集合非空
        S->>S: Step 2b: 空自动阶段，视为 PASS（不要求 runner 与结果文件）
    else 两者都为空
        S->>S: Step 2c: NO_SMOKE_CASES（既有）
    end
    alt 自动阶段 FAIL，或环境未开启人工验收
        S->>L: Step 3a: 按既有规则落账与写标记；关闭时报告列出「未执行的人工用例」
    else 自动阶段 PASS 且环境开启人工验收
        S->>M: Step 3b: 计算 P(E, D)
        S->>L: Step 4: 取锁，重读 D 的 manual 行，复核人工阶段
        S->>L: Step 5: 追加 smoke 行（fail / pass+manual_passed / pending+manual_pending）
        S->>S: Step 6: 写 SMOKE_FAIL / SMOKE_PASS；PENDING 只清除两种旧标记（版本通道不写标记）
    end
```

1. **smoke-coverage** 读取 smoke 规格，分出自动集合与人工集合（Step 1）。
2. **openlogos smoke** 判定自动阶段：自动集合非空时规则逐字不变；只有人工用例时视为空通过；两者都为空时仍报 `NO_SMOKE_CASES`（Step 2）。
3. **openlogos smoke** 在自动阶段 FAIL 或环境未开启人工验收时，按既有规则落账与写标记；关闭时在报告与 JSON 中列出「未执行的人工用例」（Step 3a）。
4. **openlogos smoke** 在自动阶段 PASS 且环境开启人工验收时，取得 S46 的待验收清单，进入账本锁复核人工阶段，追加对应 smoke 行，并按结论写或清除标记（Step 3b～6）。

### 标记与账本

- PASS / FAIL 沿用 `spec/environments.md` §5.1 的「先账本、后标记」与快照恢复；PASS 时 smoke 记录带 `manual_passed=true`。
- PENDING 追加 `result=pending`、`verified=false` 的 smoke 记录，带 `deploy_id` 与 `manual_pending`（锁内读取时仍无记录的用例）。提案通道清除旧的 `SMOKE_PASS` / `SMOKE_FAIL`，同样先账本后标记、失败恢复；版本通道只写账本。不新增任何提案标记。
- PENDING 的退出码与 FAIL 相同（1）；JSON `gate.result` 为 `PENDING`。
- 锁内复核：取得账本锁后、追加 smoke 行前，重读 D 的 manual 行并重新判定人工阶段；锁外判定只用于提前报告。

### 不变的部分

- 未配置人工验收且没有人工用例的项目：读法、覆盖、平台跳过、环境证据、沙箱改判、写入顺序、退出码逐字不变。
- 有人工 UT/ST 但未开启人工验收：门禁结论不变，报告新增「未执行的人工用例 N 条」。
- `verified` 的判定（`spec/environments.md` §5.3）不变；pending 行恒为 `verified=false`；全人工项目没有结果行，`verified=false`。

### 异常与边界

#### EX-19.26：整份文件只有人工行
- **触发条件**：某 smoke 规格文件只有 `| SMOKE-core-901 [manual] | … |` 一行表格用例，正文另提到 SMOKE-core-902。
- **期望响应**：不触发全文回退；SMOKE-core-901 进入人工集合，SMOKE-core-902 不被当作用例。
- **副作用**：无。

#### EX-19.27：人工 SMOKE 被写入结果
- **触发条件**：`smoke-results.jsonl` 含人工集合中的 ID。
- **期望响应**：门禁 FAIL，诊断 `manual_smoke_result_id`。
- **副作用**：写 `SMOKE_FAIL` 与 `result=fail` 的 smoke 记录。

#### EX-19.28：有自动用例但缺结果
- **触发条件**：自动集合非空、人工集合非空，结果文件不存在。
- **期望响应**：仍报 `NO_SMOKE_RESULTS`，不进入人工阶段。
- **副作用**：按既有早退处理。

#### EX-19.29：PENDING 写入时标记清除失败
- **触发条件**：PENDING 已追加账本，删除旧 `SMOKE_PASS` 时失败。
- **期望响应**：按快照恢复两种标记，并撤销本次账本行，以 `SMOKE_LEDGER_WRITE_FAILED` 结束。
- **副作用**：账本与标记回到调用前状态。

### 追溯

- 功能规格：§2.107.2、§2.107.6；场景：S46；测试：`core-S19-test-cases.md`（UT-S19-127 起、ST-S19-40 起）。

## 按「目标环境」列筛选冒烟用例（smoke-filter-by-target-env，Team #38）

### 规则与表头解析

1. **列识别**：扫描 `logos/resources/test/smoke/**/*.md` 中的 Markdown 表格时，检查每个表格的表头行（紧邻分隔行或首行）：单元格去首尾空白、反引号与粗体标记后，精确匹配 `目标环境` 或大小写不敏感匹配 `target environment` / `target_environment` 时，将该列记为当前表格的目标环境列。离开当前表格（遇到非 `|` 开头行）即重置列索引，防止跨表泄漏。
2. **多环境与通配**：读取自动 SMOKE 用例行（`parseSmokeFirstCell` 命中且非 `[manual]`）对应目标环境列单元格，去反引号与空白后按 `,`、`、`、`，`、`/` 拆分词元。缺列、空值、或包含通配词（`*`、`all`、`全部`、`所有`、`所有环境`、`不限`、`通用`、`-`、`—`、`无`、`none`、`n/a`，大小写不敏感）时视为**不限定环境（通用用例）**，对所有环境生效；否则记录该用例声明的目标环境词元集合。全文正则回退（无表格用例行）所得 ID 同样视为通用用例。
3. **环境匹配（别名归一化）**：
   - 未传 `--env`（无解析出的 `targetEnv`）时不做环境筛选，保留全部自动用例。
   - 传入 `--env` 且确定 `targetEnv` 时：若存在环境登记表，调用 `resolveEnvironment(environments, token)` 将用例词元归一化为 canonical id 并与 `targetEnv` 比较（词元未命中登记表时退回大小写不敏感精确比对）；若无环境登记表，则直接与 `targetEnv` 做大小写不敏感精确比对。任一词元命中或为通用用例即保留。
4. **消费点与模块范围正交**：
   - **单模块与多模块统一**：多模块启用按模块限定时，先按 `resolveSmokeCaseSet` 算出模块归属集合，再与当前目标环境适用集合取交集（`模块集合 ∩ 环境集合`）；未启用按模块限定时直接以环境适用集合为应覆盖集合 S。
   - **结果行与环境证据**：已定义但不在最终应覆盖集合 S 中的结果行（如旧 runner 输出的其他环境 skip 行）经既有 `filterScopedResults` 归为范围外忽略，不计入 failed/uncovered，也不污染 `evaluateEnvEvidence`；未定义 ID 仍保留原样判定。
   - **提案变更用例检查**：`openlogos smoke` 调用 `checkSmokeCoverage` 时传入当前目标环境与登记表，仅要求适用于当前目标环境的本提案变更 smoke 用例有执行结果；`openlogos verify` 调用 `checkSmokeCoverage` 不传目标环境，仍做全量检查。
   - **空集合与人工用例**：`NO_SMOKE_CASES` 与 `emptyAutoStage` 以当前目标环境筛选后的适用自动用例集合判定；人工 SMOKE（`[manual]`）的跨环境累积语义保持不变。

### 异常与边界

#### EX-19.30：多环境规格中某环境无任何适用自动用例
- **触发条件**：`logos/resources/test/smoke/` 中所有自动 SMOKE 用例均声明为 `production`，无通用用例，且无人工用例；执行 `openlogos smoke --env staging`。
- **期望响应**：筛选后适用自动用例集合为空，fail-closed 以 `NO_SMOKE_CASES` 退出（不误判 0/0 PASS）。
- **副作用**：写 aborted 历史，不写 `SMOKE_PASS`。

#### EX-19.31：旧 runner 为非目标环境用例输出无 target_environment 的 skip 行
- **触发条件**：规格定义 `SMOKE-staging-01`（`staging`）与 `SMOKE-prod-01`（`production`）；在 `staging` 下运行，runner 为 `SMOKE-staging-01` 输出 `pass`（`target_environment: "staging"`），同时为 `SMOKE-prod-01` 输出 `skip`（省略 `target_environment`）。
- **期望响应**：`SMOKE-prod-01` 归为范围外忽略，不计入 `executed`/`skipped`/`missing_case_ids`；`defined_count=1`、`passed_count=1`、`coverage_pct=100`、`env_evidence="declared"`、Gate PASS。
- **副作用**：按正常 PASS 落账。

#### EX-19.32：同一提案新增多环境 smoke delta，在预发冒烟
- **触发条件**：本提案 `deltas/test/smoke/` 同时新增 `SMOKE-staging-01`（`staging`）与 `SMOKE-prod-01`（`production`）；预发冒烟只执行 `SMOKE-staging-01`。
- **期望响应**：`checkSmokeCoverage` 的 `changed_case_ids` 仅保留 `SMOKE-staging-01`，不因 `SMOKE-prod-01` 缺结果报 `smoke_cases_uncovered`，Gate PASS。
- **副作用**：按正常 PASS 落账。

### 追溯

- 来源需求：Team `openlogos #38`；决策：C02、C03、C04；测试：`core-S19-test-cases.md`（UT-S19-138～143、ST-S19-42～44）；安装态冒烟：`core-smoke-test-cases.md`（SMOKE-core-480）。
