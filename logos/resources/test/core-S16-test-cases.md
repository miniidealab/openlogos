# S16: 输出机器可读 JSON — 测试用例

## 一、单元测试用例
| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S16-01 | 解析 format=json | parseFormat | CLI 参数 | --format json | 返回 json |
| UT-S16-02 | `next`/`status --format json` 活跃提案下暴露 `code_required` 布尔字段 | collectStatusData / next 派生 | 存在活跃提案 | `next --format json` | `modules[].active_change.code_required` 存在且类型为 boolean |
| UT-S16-03 | `code_required` 取值等于 `isCodeRequiredForProposal` | isCodeRequiredForProposal | A: 纯文档提案（无 `[code]`、无测试 delta、未声明代码级）；B: 含 `[code]` 或新增 `UT-*` 的代码提案 | 分别 `next --format json` | A: `code_required==false` 且 `next_node.id` ∉ {`code`,`plan-slices`}；B: `code_required==true` |
| UT-S16-04 | 零漂移边界：无活跃提案时不出现 `code_required` | collectStatusData | `initial` 模块或 launched 无活跃提案 | `status --format json` | `modules[].active_change==null`，输出**不含** `code_required` 字段（既有 golden 不漂移） |
| UT-JSON-09 | `collectDetectData` 在可恢复 YAML 损坏下仍返回 launched 生命周期 | collectDetectData | `logos-project.yaml` 前半段 modules 完整，后半段存在语法错误 | detect helper | `project.modules` 存在，`project.lifecycle=launched`，并返回 `yaml_diagnostics.parse_status=recovered` |
| UT-JSON-10 | `collectStatusData` 在可恢复 YAML 损坏下仍返回 modules | collectStatusData | 同上 | status helper | `modules` 存在，`lifecycle=launched`，并返回 `yaml_diagnostics.parse_status=recovered` |
| UT-JSON-11 | `collectVerifyData` 暴露单阶段 pre_run 状态 | collectVerifyData | 配置 pre_run_command | verify helper | `pre_run.mode=pre_run_command`，包含命令状态与 final result_path |
| UT-JSON-12 | `collectVerifyData` 暴露两阶段预跑状态 | collectVerifyData | 配置 regression_command + incremental_command | verify helper | `pre_run.mode=two_phase`，包含阶段命令、合并策略与阶段结果路径 |
| UT-JSON-13 | `collectVerifyData` 暴露覆盖不足诊断 | collectVerifyData | 未配置预跑命令且覆盖不足 | verify helper | `pre_run.mode=none`，包含局部测试诊断与配置建议 |

## 二、场景测试用例
### 2.1 主路径
| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S16-01 | 输出 JSON envelope | Step 1→5 | 传入 json | detect/status/verify --format json | 返回统一 envelope |
| ST-JSON-24 | verify --format json 暴露单阶段 pre_run 状态 | Step 1→5 | 配置 pre_run_command | verify --format json | 返回 `pre_run.mode=pre_run_command`，且 commands 中包含执行状态 |
| ST-JSON-25 | verify --format json 暴露两阶段状态与合并策略 | Step 1→5 | 配置 regression/incremental 命令 | verify --format json | 返回 `pre_run.mode=two_phase`、阶段命令状态、结果路径和合并策略 |

### 2.2 异常路径
| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-JSON-21 | detect --format json 在局部损坏 YAML 下仍暴露 launched 模块 | Step 1→5 | `logos-project.yaml` 部分损坏但 `modules` 可恢复 | detect --format json | `project.modules[0].lifecycle=launched`，`project.lifecycle=launched`，`yaml_diagnostics.parse_status=recovered` |
| ST-JSON-22 | status --format json 在局部损坏 YAML 下仍暴露 launched 模块 | Step 1→5 | 同上 | status --format json | `modules[0].lifecycle=launched`，`lifecycle=launched`，`yaml_diagnostics.parse_status=recovered` |
| ST-JSON-23 | detect/status --format json 在无法恢复 YAML 时返回诊断 | Step 1→5 | `logos-project.yaml` 整体损坏，无法恢复任何模块信息 | detect/status --format json | 返回明确 `yaml_diagnostics.parse_status=error` 与错误摘要，不得静默回退为“看起来正常” |
| ST-JSON-26 | verify --format json 在覆盖不足且无预跑配置时返回诊断 | Step 1→5 | 未配置预跑命令且结果不完整 | verify --format json | `pre_run.mode=none`，`diagnostics` 与 `suggestions` 可供 RunLogos 展示 |

## 三、覆盖度校验
- [x] format=json envelope：已覆盖（UT-S16-01 / ST-S16-01）
- [x] `code_required` 契约字段（存在性 / 取值 / 零漂移边界）：已覆盖（UT-S16-02 / UT-S16-03 / UT-S16-04）
- [x] detect/status 容错：已覆盖（UT-JSON-09 / UT-JSON-10 / ST-JSON-21 / ST-JSON-22 / ST-JSON-23）
- [x] verify 单阶段 pre_run 状态：已覆盖（UT-JSON-11 / ST-JSON-24）
- [x] verify 两阶段状态与合并策略：已覆盖（UT-JSON-12 / ST-JSON-25）
- [x] verify 覆盖不足诊断：已覆盖（UT-JSON-13 / ST-JSON-26）

## 四、golden characterization 归属（机器可读 JSON 契约锚点）

`cli/test/golden-baseline.test.ts` 在录制 `status` / `next --format json` 快照时，同时**表征**
S16（输出机器可读 JSON）所定义的通用信封与 data schema 现状行为——golden 快照本身就是 S16
JSON 契约的字节级实例。

归属说明：
- 该 golden 测试**表征**（characterize）S16 现状 JSON 输出，而非定义新契约；本切片
  （flow-engine-foundation）应**全部通过**。
- 其作用是在后续 flow 派生切换切片（切片 B）时，作为"JSON 输出 1:1 不漂移"的等价锚点——
  若派生切换改变了 `--format json` 的字段或结构，golden 快照将立即失败。
- golden 测试不替代 S16 既有 UT/ST 用例，二者并存：S16 用例验证信封/字段契约定义；
  golden 快照锁定整段 JSON 的字节级等价。

## 五、contract 版本握手与 schema 发布测试（contract-self-description）

> 覆盖 D1（status/next data 顶层 `contract` 版本握手、版本-schema 一一映射）与 C7（发布 JSON Schema、prepack 打包与包内容验证、未知枚举保守语义的契约文档化）。验收边界按 D9：本节只验**生产者契约**；「未知 major/未知枚举 → 保守模式」的消费方行为验收归 runlogos R5 提案。按 D8 主动破例声明：data 顶层新增 `contract` 打破「data 顶层逐字节不变」→ 全部 9 个 golden 基线快照随本变更重拍属预期。本节用例编号顺延既有最大编号（UT-S16-04 / ST-S16-01）。用例实现必须写入 OpenLogos reporter，测试名包含对应 ID 供 verify 抽取。

### 5.1 单元测试用例补充

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S16-05 | status/next envelope data 顶层 contract 字段（初始 1.0.0） | D1 contract 握手 | 任意 fixture（initial / launched、有无活跃提案均取样） | `status --format json` 与 `next --format json` | 两命令 `data.contract` 恒在场且等于 `{"version":"1.0.0"}`；`version` 为合法 SemVer 字符串，独立于 envelope 顶层的 CLI 版本串（两者可不同） |
| UT-S16-06 | contract.version 与打包 schema 版本一一映射 | D1 版本-schema 映射 | `spec/schema/status.schema.json`、`spec/schema/next.schema.json` 内嵌契约版本号 | 读取响应 `contract.version` 与两份 schema 内嵌版本比对 | 三者完全一致（均为 `1.0.0`）；构造失配（改任一 schema 内嵌版本）→ 该 CI 校验测试失败 |
| UT-S16-07 | schema 随 npm prepack 打包 + 包内容验证 | C7 schema 发布 | 执行 `npm pack`（或等价 prepack 流程） | 检查 pack 产物文件清单并用打包 schema 校验真实输出 | 产物包含 `spec/schema/status.schema.json` 与 `spec/schema/next.schema.json`；解析真实 `status`/`next --format json` 的 envelope 后，**以 `output.data` 作为 schema 校验实例**通过对应 schema（两份 schema 的校验对象 = data 对象，非整份 envelope；含 `step_meta`、`dispatch` 必填字段）；另行断言 envelope 外层结构含 `command`/`version`/`timestamp`/`data` 四字段 |
| UT-S16-08 | 未知枚举保守语义在契约中文档化 | C5 未知值语义 | 已发布的两份 schema 与 `spec/cli-json-output.md` 契约文本 | 静态断言测试 | schema 对闭合枚举字段（`step_meta.phase`/`step_meta.kind` 等）附带「消费方遇未知值必须按保守分支处理」的契约描述；`artifacts_hint: []` ＝「产物未知，消费方不得据此判死、只能升级观察」语义在契约中明文可查；任一措辞缺失 → 测试失败 |
| UT-S16-09 | non-Markdown 整文件 delta 合并后产物机器校验 | F11 合并协议（skills/merge-executor） | 按合并协议应用 `deltas/spec/schema/*.json` 与 `deltas/spec/flow/*.yaml` 整文件 delta | 检查合并产物 | 目标 `spec/schema/status.schema.json`、`spec/schema/next.schema.json` 存在且可直接 `JSON.parse`，文件任意位置不含 `## MODIFIED`/`## ADDED` 标记行；目标 `spec/flow/*.yaml` 可被 YAML 解析且首行非标记行；构造「标记行未剥离」的坏产物 → 校验必须失败 |

### 5.2 场景测试用例补充

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S16-02 | schema 发布与契约版本一致性端到端 | Step 1→5 | launched 活跃提案 fixture | `npm pack` → 从 pack 产物取 schema → 执行 `status --format json` 与 `next --format json` → 解析 envelope 取 `data` → 用产物内 schema 逐一校验 `data` 实例 | 两命令的 **`output.data`** 均通过打包 schema 校验（校验对象 = data，另行断言 envelope 外层 `command`/`version`/`timestamp`/`data` 结构）；`data.contract.version` 与产物内两份 schema 内嵌版本一致（`1.0.0`）；本用例只验生产者侧字段与打包完整性，不验消费方保守模式（归 runlogos R5） |

### 5.3 覆盖度校验补充

- [ ] envelope data 顶层 contract 字段（初始 1.0.0）：UT-S16-05
- [ ] contract.version 与打包 schema 版本一致性：UT-S16-06、ST-S16-02
- [ ] schema 发布 / prepack 包内容验证：UT-S16-07、ST-S16-02
- [ ] 未知枚举保守语义契约文档化：UT-S16-08
- [ ] non-Markdown 整文件 delta 合并后产物可解析且无标记行：UT-S16-09

## 六、切片验收 JSON 与 Schema 测试

> 以下用例实现必须把精确 ID 写入测试名，并通过 OpenLogos reporter 产出结果。

### 6.1 单元测试用例补充

| ID | 描述 | 前置条件 | 输入 | 预期输出 |
|---|---|---|---|---|
| UT-S16-10 | checkpoint verify 字段完整 | 有效 3 切片 manifest，第2片 attempted | `verify --format json` | `verify_mode=slice-checkpoint`、attempted 非空、eligible/pending 互斥且排序稳定、manifest/checkpoint 对象完整 |
| UT-S16-11 | final 字段约束 | 全部 checkpoint 与任务完成 | `verify --format json` | `verify_mode=final`、`attempted_slice_id=null`、pending=[]、eligible=全部定义 ID |
| UT-S16-12 | pending 与 uncovered 分离 | checkpoint 缺未来片结果 | JSON 输出 | pending 含未来 ID，uncovered 不含；coverage 分母等于 eligible 长度 |
| UT-S16-13 | missing 恢复动作完整 | 多切片提案缺 manifest | `next --format json` | reason=`test-slice-manifest-missing`；plan-slices 的 8 hint 字段与 dispatch 三字段齐全 |
| UT-S16-14 | invalid/stale/unsupported 枚举分流 | 三类 manifest fixture | status/next | invalid/stale 可恢复派发；unsupported 保守阻塞、不覆盖 |
| UT-S16-15 | status/next 状态同源 | 同一磁盘 checkpoint 状态 | 分别取两命令 data | `slice_verification_state` 逐字段同义，无独立算法漂移 |
| UT-S16-16 | 1.1.0 Schema 正反例 | 打包 status/next/verify schema | 校验合法对象，再删除/错型关键字段 | 合法 data 全部通过；checkpoint attempted=null、final pending 非空、dispatch 缺字段等反例失败 |
| UT-S16-17 | legacy 可省略新增对象 | 单切片、docs-only、已越过 final 三 fixture | status/next/verify JSON | 兼容路径可省略 slice 状态且通过 1.1.0 schema，不被误派恢复 |

### 6.2 场景测试用例补充

| ID | 描述 | 覆盖步骤 | 操作序列 | 预期结果 |
|---|---|---|---|---|
| ST-S16-03 | checkpoint→final JSON 状态序列 | S16/S13 | 三切片逐轮调用 status/next/verify 并保存 data | attempted、confirmed、eligible、pending 按 checkpoint 稳定演进；final 归零 pending；每份 data 过随包 schema |
| ST-S16-04 | RunLogos 只靠 JSON 完成恢复 | S16/S28 | consumer 不读文件，仅消费 missing action 派发恢复并重调 next | 可完成恢复并取得 code/verify 前沿；无 Markdown 解析或私有 Gate 判断 |

### 6.3 覆盖度校验

- [ ] verify mode 与集合字段：UT-S16-10～UT-S16-12、ST-S16-03
- [ ] 恢复动作与枚举：UT-S16-13、UT-S16-14、ST-S16-04
- [ ] 同源派生与 schema：UT-S16-15、UT-S16-16
- [ ] legacy：UT-S16-17

## status/next 错误 envelope 与瞬态码验收测试用例

> 承接上一节中与合并事务无关的两条：status/next 的失败路径一律结构化报码、瞬态码集合与合同版本绑定。ID 沿用不变（UT-S16-40 / UT-S16-41），仅脱离事务语境独立成节。测试实现必须写入 OpenLogos reporter。

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S16-40 | 失败路径结构化错误码枚举 | 枚举 status/next 既有失败路径（flow 配置错误、baseline 读锁、guard/提案状态损坏等）逐一断言 stderr error envelope 携带稳定 error.code，无一路径纯文本退化 |
| UT-S16-41 | 瞬态码集合稳定 | 瞬态类错误码集合（含 baseline_commit_in_progress）与合同版本绑定；集合快照回归，增删未走合同版本即红 |

### 自动化与证据要求

- 错误路径枚举用例维护「失败路径 → 期望 error.code」注册表，新增失败路径必须登记，防单路径退化。
- 每个用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S16"`；失败不得写 pass。

## 非零退出码下 envelope 完整输出测试

> 覆盖需求「S16: 非零退出码下 JSON envelope 完整输出要求」与场景 S16「非零退出时 JSON envelope 排空后退出」EX-2.6；来源变更 fix-json-output-flush-before-exit。
>
> **夹具口径**：一律以 `child_process.spawn` 启动真实 CLI 子进程，`stdio[1]='pipe'`（不得用文件重定向或 `execSync` 的内部缓冲替代，二者不经管道缓冲边界，无法复现截断），收集 stdout 全部 chunk 直至 `close` 事件后再拼接解析。夹具须把 envelope 撑到 **> 64KB**（macOS 管道缓冲 65536 字节，Linux 默认同量级），并在断言前先断言「stdout 字节数 > 65536」，防夹具不够大导致用例空过。
>
> 测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S16"`。

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S16-42 | verify Gate FAIL 管道完整输出 | 构造使 Gate 非 PASS 且 envelope > 64KB 的 fixture（大量失败用例结果）；spawn `verify --format json` 经管道读到 EOF：stdout 字节数 > 65536、`JSON.parse` 成功、`command="verify"`、`data.gate.result !== "PASS"`；退出码为 1 |
| UT-S16-43 | verify 切片 manifest 暂停管道完整输出 | 构造 manifest 非 valid 且 `slice_verification_state` 足以使 envelope > 64KB 的 fixture（大量 violations）；spawn `verify --format json`：`JSON.parse` 成功、`data.reason` 与 `data.slice_verification_state` 齐全；退出码为 2（`test-slice-manifest-unsupported` / `test-slice-assignment-ambiguous` 原因另断言为 1）；stdout 只含一份 envelope（暂停后不再执行后续判定、不输出第二份 JSON） |
| UT-S16-44 | smoke 非零退出管道完整输出 | 两臂：① 无 smoke 结果文件但存在变更用例；② 有结果但 Gate 非 PASS；各自使 envelope > 64KB。spawn `smoke --format json`：`JSON.parse` 成功、`command="smoke"`；退出码均为 1；臂 ① stderr 不含文本错误 `No smoke results found`（JSON 模式不再落入文本分支） |
| UT-S16-45 | 立即 `process.exit` 截断必红对照 | 独立最小脚本子进程：输出同样 > 64KB 的 JSON 后立即 `process.exit(1)`，经管道读取断言 **收到字节数 < 实际写出字节数且 `JSON.parse` 抛错**；同一脚本改为 `process.exitCode = 1` 自然退出，断言字节数完整、`JSON.parse` 成功、退出码为 1。该对照证明夹具确实跨越管道缓冲边界，若对照臂未截断（平台缓冲更大）须以加大输出量重试而非放行 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S16-05 | 管道消费方在 FAIL / 暂停时拿到完整 envelope 并分流 | S16 EX-2.6 | launched 项目 fixture，可切换为 verify Gate FAIL、verify manifest 暂停、smoke Gate FAIL 三种状态，各自 envelope > 64KB | 模拟消费方：依次以管道 spawn 三种状态下的 `verify|smoke --format json`，读至 EOF 后 `JSON.parse`，按 `data` 与退出码分流 | 三次均解析成功、无 `invalid-json` 分支；退出码依次为 1 / 2 / 1；verify Gate FAIL 臂可从 `data` 取得全部失败用例明细（条数与 fixture 构造的失败数一致，证明尾部未丢） |

### 覆盖度校验

- [ ] verify Gate FAIL 管道完整输出：UT-S16-42、ST-S16-05
- [ ] verify manifest 暂停管道完整输出与退出码语义：UT-S16-43、ST-S16-05
- [ ] smoke 两个非零退出点管道完整输出：UT-S16-44、ST-S16-05
- [ ] 截断反模式必红对照：UT-S16-45

## CLI 退出时管道输出完整排空测试

> 覆盖需求「S16: CLI 退出时管道输出完整排空要求」与场景 S16「非零退出时 JSON envelope 排空后退出 > CLI 入口统一设置阻塞写」EX-2.7、EX-2.8；来源变更 fix-cli-exit-truncates-piped-output。
>
> **夹具口径**：一律以 Node `child_process.spawn` 启动真实 CLI 子进程（默认 stdio 为 socketpair，macOS 下 8192 字节即截断），收集 stdout / stderr 全部 chunk 直至 `close` 事件后再拼接解析；不得用文件重定向或 `execSync` 的内部缓冲替代。输出量须超过 65536 字节，同时跨越 8KB 与 64KB 两种边界，断言前先断言「收到字节数 > 65536」，防夹具不够大导致空过。
>
> **平台口径**：截断对照沿用 UT-S16-45：对照臂载荷有限三档重试，仅 darwin 必须证明截断，其他平台（如 Windows 管道同步写）对照臂完整输出不判失败；修复后的完整输出与退出码在所有支持平台断言。进程树 / 进程组断言仅在 POSIX 执行。
>
> 测试实现必须写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S16"`。

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S16-46 | change-lint 大量违规时 JSON 完整 | 构造违规足以使 envelope > 65536 字节的活跃提案 fixture；spawn `change-lint --format json` 读至 EOF：字节数 > 65536、`JSON.parse` 成功、违规条数与 fixture 一致；退出码为 2 |
| UT-S16-47 | merge preflight 违规时 stderr 完整 | 构造 preflight 违规使 stderr > 65536 字节的 fixture；spawn `merge <slug>` 读 stderr 至 EOF：违规条数与 fixture 一致、末条违规存在（尾部未丢）；退出码为 1 |
| UT-S16-48 | text 模式代表性大输出非零退出完整 | 选取一个 text 格式输出 > 65536 字节后非零退出的代表性分支；spawn 读至 EOF：收到字节数等于写出字节数（以末尾哨兵行校验）；退出码与原语义一致 |
| UT-S16-49 | 不支持 `setBlocking` 的句柄与 TTY 保持原状 | `ensureBlockingStdio()` 对无 `_handle` / 无 `setBlocking` 的桩句柄、`setBlocking` 抛错的桩句柄均不抛错、不影响后续写出；`isTTY=true` 的桩句柄不被调用 `setBlocking`；文件重定向下 spawn CLI 输出完整、退出码不变；`withAsyncStdio` 只切换被 `ensureBlockingStdio` 记录的句柄（TTY 桩句柄不被切为异步） |
| UT-S16-50 | 平台条件化截断必红对照 | 最小脚本：输出 JSON 后立即 `process.exit(2)`，载荷 200000 / 2000000 / 8000000 三档，未截断则加大重试；darwin 上必须出现「收到字节数 < 写出字节数且 `JSON.parse` 抛错」；其他平台未截断时断言输出完整可解析、退出码为 2；同一脚本在入口先调用 `ensureBlockingStdio()` 后所有平台断言字节数完整、`JSON.parse` 成功、退出码为 2 |
| UT-S16-51 | deploy script 模式暂缓读取时超时仍终止进程树 | POSIX；部署脚本持续回显 > 65536 字节并派生孙进程后长时间运行；父进程 spawn `deploy`（text 模式）且暂缓读取 stdout / stderr；断言 CLI 在 `timeout_sec` 加有限宽限内完成超时处理，孙进程已被终止（进程树清理）；随后恢复读取，最终结论输出完整、退出码与超时语义一致 |
| UT-S16-52 | deploy 暂缓读取时 SIGINT / SIGTERM 仍完成清理 | POSIX；同 UT-S16-51 夹具，部署运行中、父进程暂缓读取时分别向 CLI 发 SIGINT、SIGTERM；断言 CLI 在有限时间内以 130 退出、部署进程组已被终止 |
| UT-S16-53 | watch 暂缓读取时 SIGINT 仍及时退出 | 父进程 spawn `watch` 且暂缓读取，快照输出累计 > 65536 字节后发 SIGINT；断言 CLI 在有限时间内以 0 退出 |
| UT-S16-54 | `withAsyncStdio` 嵌套深度计数状态序列 | 以可观测桩句柄记录 `setBlocking` 调用序列：外层进入 → `false`；内层进入 → 无调用；内层结束 → 无调用、无排空等待（句柄仍非阻塞）；最外层结束 → 排空后 `true`；内层抛错路径同样不提前恢复；最外层排空期间有新区间进入 → 放弃本次恢复、句柄保持非阻塞 |
| UT-S16-55 | ci 模式 script provider 嵌套区间下外层观察超时仍推进 | POSIX；`deploy` ci 模式 provider=script，触发脚本与状态脚本每次调用都回显 > 65536 字节，状态脚本持续返回未完成；父进程暂缓读取；断言内层 `runDeployScript` 返回后句柄仍为非阻塞（经测试钩子观测）、外层在 `timeout_sec` 加有限宽限内以 `ci-observe-timeout` 结束，最外层结束后才恢复阻塞；恢复读取后最终结论完整、退出码与既有语义一致 |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S16-06 | 模拟 RunLogos driver 依次读取 change-lint 与 merge 的大输出并分流 | S16 EX-2.7 | launched 项目 fixture，活跃提案违规足以使 change-lint envelope 与 merge preflight stderr 各自 > 65536 字节 | 模拟 driver：以 Node `spawn` 依次运行 `change-lint --format json` 与 `merge <slug>`，各读至 EOF；前者 `JSON.parse`，后者按行解析违规清单，按退出码分流 | change-lint 解析成功、无 `lint-unparsed` 分支、退出码 2；merge 违规清单条数与 fixture 一致、退出码 1；两次均不再出现 8192 字节截断 |

### 覆盖度校验

- [ ] change-lint JSON 完整：UT-S16-46、ST-S16-06
- [ ] merge stderr 完整：UT-S16-47、ST-S16-06
- [ ] text 模式大输出完整：UT-S16-48
- [ ] 不支持 `setBlocking` 的句柄与 TTY 保持原状：UT-S16-49
- [ ] 平台条件化截断必红对照：UT-S16-50
- [ ] 运行期异步区间保留 deploy 超时与中断、watch 中断语义：UT-S16-51、UT-S16-52、UT-S16-53
- [ ] 嵌套异步区间仅最外层恢复阻塞：UT-S16-54、UT-S16-55

## S16 守卫 JSON 兼容性和最小披露（antigravity-pi-adapters）

| 用例 ID | 用例名称 | 前置条件 | 操作步骤 | 预期结果 | 需求追溯 |
|---|---|---|---|---|---|
| UT-S16-56 | 按选择投影 | 准备历史配置、单端、双端和 all | 序列化正常、原有恢复及错误响应，比较现有契约基线 | 未选和原失败分支没有新字段。正常分支仅含配置内的新宿主，每端一次，旧字段及类型不变 | AC-AP-07 |
| UT-S16-57 | 拒绝矛盾的成功信号 | 穷举原因优先级并准备缺字段、字符串真值、未知枚举和错误宿主样本 | 核对生产端输出及契约示例消费者的严格判断 | 只接受目标宿主 current、checked、ready 与布尔真全部一致的组合。所有缺失或矛盾输入均不接受 | AC-AP-07 |
| ST-S16-56 | 命令输出及隐私 | 准备一端异常、一端仅加载的项目，在夹具中放入可识别的模拟对话与标识 | 执行 status --format json，解析完整标准输出并检查两条输出流 | 仅有一个合法 JSON 结果，退出状态遵循原命令。两端各有稳定原因，任一输出流均无原始关联值、工具参数、凭据或对话 | AC-AP-07 |

在每个用例独立的临时项目中执行，ST 使用构建后的 CLI 或实际部署到夹具的入口。固定输入和时钟，不连接账号或改动真实用户配置。每条用例通过 OpenLogos reporter 按表内编号写入 `logos/resources/verify/test-results.jsonl`，断言失败必须记为失败，结束后清理夹具。
