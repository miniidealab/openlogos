## ADDED — 2.113 分层验收的开启与自检（layered-status-enable）

> 来源变更：layered-status-enable（Team 需求池 openlogos #9 的第 2 件事；决策 C01、C03）。本节新增命令族 `openlogos layered`，并在验收历史记录中增加一个可选摘要。`openlogos verify` 的门禁结论、原因代码、既有 JSON 字段与验收报告都不变；分层验收本身的规则仍以 §2.109 为准。

### 2.113.1 命令与参数

| 命令 | 作用 | 是否写文件 | guard |
|---|---|---|---|
| `openlogos layered status [--format json]` | 报告分层验收的配置、主链路小节、上一次验收的入口是否收窄、就绪问题清单 | 否 | 不受限 |
| `openlogos layered enable [--format json]` | 把 `logos/logos.config.json` 的 `verify.layered.enabled` 写为 `true` | 只写这一个字段 | 受限（§2.113.8） |
| `openlogos layered disable [--format json]` | 把同一字段写为 `false` | 只写这一个字段 | 受限（§2.113.8） |

- 三个子命令都在项目根执行（当前目录下有 `logos/logos.config.json`），与 `openlogos ignore` / `exempt` 相同；有无活跃提案都可执行。
- `openlogos layered` 不带子命令、带未知子命令、带未知选项或 `--format` 取值非法时，把用法写到标准错误并以 1 退出，不写任何文件。
- 命令不提供写 `verify.layered.shared_paths`、`verify.layered.main_path_max` 的途径；这两项仍经提案修改。

### 2.113.2 `status` 报告的内容

`status` 只读，报告五部分与一份就绪问题清单：

1. **CLI 版本**：当前执行的 `openlogos` 版本。
2. **配置**（生效值，由 `normalizeLayeredConfig` 计算，与 verify 使用的值相同）：
   - 是否开启；
   - `main_path_max` 的生效值；
   - `shared_paths` 的生效清单及来源：`default`（配置中没有该字段或取值非法，使用缺省清单）或 `config`（取项目配置，包括空数组）；
   - 取值非法、已按缺省值处理的字段路径。
3. **主链路小节**（`readMainPathSet`，与 verify、change-lint 同一读取）：全项目主链路用例条数、上限、含小节的测试用例文档、结构问题（每项含文档、用例编号、问题代码、行号）。
4. **上一次验收的入口是否收窄**：结论、原因与该次验收的运行编号（§2.113.4）。
5. **开关保护的安装状态**：本项目是否具备开关保护——同步戳为当前版本，且各宿主的 guard 文件与注册入口实际在位（§2.113.8A 的同一检查，`status` 与写命令共用）。不具备时 `enable` / `disable` 会拒绝并要求先 sync；这一项不进就绪问题清单，单独给出结论、原因与涉及的路径。

`verify` 或 `verify.layered` 已存在但不是对象时，配置一栏照常给出按缺省值计算的生效值，并在就绪问题清单中把该字段列为阻塞项（§2.113.3）。

### 2.113.3 配置结构检查与就绪问题清单

`status`、`enable`、`disable` 共用同一个只读检查函数。它直接读取 `logos/logos.config.json` 的原始 JSON，不经 `normalizeVerifyConfig`（后者把非对象的 `verify` 当作空对象，会掩盖类型错误）。

**无法继续的情形**（三个子命令都以 1 退出，错误码 `LAYERED_CONFIG_UNREADABLE`）：配置文件不存在、不是合法 JSON、根不是对象。

**就绪问题清单**的每一项有 `severity`：`blocker`（阻塞项）或 `notice`（提示）。

| `severity` | `code` | 情形 | 定位 |
|---|---|---|---|
| `blocker` | `verify_not_object` | `verify` 已存在但不是对象（字符串、数组、数字、布尔、`null`） | `field: "verify"` |
| `blocker` | `layered_not_object` | `verify.layered` 已存在但不是对象 | `field: "verify.layered"` |
| `blocker` | `main_path_invalid` | 主链路小节有结构问题，每个问题一项 | `file`、`id`、`line`、`problem`（`undefined_id` \| `manual_case` \| `not_ut_st` \| `duplicate_id` \| `duplicate_section` \| `item_without_id`） |
| `blocker` | `main_path_over_limit` | 主链路用例条数超过生效上限 | `detail` 给出条数与上限 |
| `notice` | `layered_field_invalid` | `verify.layered` 是对象，其下 `enabled`、`main_path_max` 或 `shared_paths` 取值非法、已按缺省值处理，每个字段一项 | `field`，如 `"verify.layered.main_path_max"` |
| `notice` | `runner_not_narrowed` | 上一次验收的结论为「未收窄」（§2.113.4） | `detail` 给出运行编号 |

规则：

- `main_path_invalid` 与 `main_path_over_limit` 的判据与 verify 的同名门禁原因相同（§2.109.10）：未开启时它们只是 change-lint 的警告，开启后会让 verify 在执行任何测试之前判 FAIL，因此列为阻塞项。
- `verify` 不是对象时，`verify.layered` 无从读取，不再报 `layered_not_object`；主链路检查照常进行，上限取缺省值。
- 没有阻塞项即可以开启（`ready: true`）。有任一阻塞项时 `enable` 必然拒绝，且列出的阻塞项与 `status` 的阻塞项逐项相同（`code`、`field`、`file`、`id`、`line`、`problem` 一致）。
- `disable` 只使用其中配置结构的两项（`verify_not_object`、`layered_not_object`），不看主链路。
- 清单排序固定：阻塞项在前、提示在后；同类按上表顺序，`main_path_invalid` 各项按文档路径、行号升序。

### 2.113.4 上一次验收的入口是否收窄

结论有三种：`narrowed`（已收窄）、`not_narrowed`（未收窄）、`unknown`（无法判断）。

**选哪一条记录**。`status` 只判读一条记录：

1. 读取验收历史中央索引（`readAllRuns`，按 `started_at` 倒序，同一时刻按 `run_id` 倒序）。
2. 取第一条同时满足以下条件的记录：`kind` 为 `verify`；`level` 为 `proposal`；`verify_mode` 不是 `slice-checkpoint`。
3. `verify_mode` 为 `null`（没有切片清单的普通提案）与 `final`（切片提案的最终验收）都算。不要求记录带 `layers`，不按扩大级别预先过滤。
4. 不向更早的记录回退：选中的这一条无法判读时，结论就是「无法判断」，不拿更早的观测代替。

切片 checkpoint 的记录不用作依据：`owned` 范围下集合外结果行数恒为 0（§2.109.8），不能说明入口的行为。发布级验收不注入清单（§2.109.11），smoke 记录与测试入口无关，都不参与选取。

**怎么判读这一条**。按下表自上而下，取第一个成立的：

| 顺序 | 条件 | 结论 | `reason` |
|---|---|---|---|
| 1 | 没有选中任何记录 | `unknown` | `no_proposal_run` |
| 2 | `outcome` 为 `aborted` | `unknown` | `run_aborted` |
| 3 | 记录没有 `layers` 摘要（该次验收未开启分层，或记录产生于 0.16.32 之前） | `unknown` | `no_layers_summary` |
| 4 | `result_source` 为 `none`（没有启动测试命令，如主链路小节写错、环境预检失败在执行前判 FAIL） | `unknown` | `not_executed` |
| 5 | `result_source` 为 `reused`（只读取了已有的结果文件） | `unknown` | `results_reused` |
| 6 | 扩大级别为 `full` | `unknown` | `expanded_to_full` |
| 7 | 集合外结果行数大于 0 | `not_narrowed` | `null` |
| 8 | 集合外结果行数为 0，集合内收到结果的用例数大于 0 | `narrowed` | `null` |
| 9 | 集合外结果行数为 0，集合内收到结果的用例数为 0 | `unknown` | `no_results` |

- 第 7 行不看集合内收到多少：集合外的结果行本身就证明入口没有按清单收窄。集合内为 0、集合外为 1 时结论是「未收窄」，与该次 verify 给出的警告 `layered_runner_not_narrowed` 一致。
- 三种结论都带选中记录的运行编号与开始时间；第 1 行没有记录，运行编号为 `null`。
- 结论为 `not_narrowed` 时，就绪问题清单增加一项提示 `runner_not_narrowed`。
- **措辞**：`narrowed` 的文字输出写作「上一次验收没有收到集合外的结果」。沿用 §2.109.8 的已知限制：执行了集合外的测试文件、但没有上报其结果的测试入口，verify 无从得知，`status` 同样会报告 `narrowed`。

### 2.113.5 验收历史的 `layers` 摘要

验收历史中央索引的 verify 记录新增可选字段 `layers`：

```jsonc
"layers": {
  "expansion_level": "none",       // "none" | "module" | "full"，取 verify data.layers.expansion.level
  "execution_count": 7,            // 本次执行集合 E 的条数，取 data.layers.execution.count
  "inside_result_count": 7,        // E 内收到结果的用例数（按用例编号去重）
  "outside_result_count": 0        // 取 data.layers.outside_result_count
}
```

- **写入条件**：分层开启的提案级 verify，`outcome` 为 `completed` 的记录（普通提案、切片 checkpoint 与最终验收都写）。未开启分层的 verify、发布级 verify、`aborted` 记录与 smoke 记录不写。
- 执行前判 FAIL 的记录（`result_source: "none"`）照常写入，三个计数中 `inside_result_count` 与 `outside_result_count` 为 0；是否可判读由 §2.113.4 按 `result_source` 决定。
- **读取校验**：字段存在时必须是对象，`expansion_level` 取上述三个值之一，三个计数为非负整数；不满足时该记录按既有规则视为损坏（warning `verification_history_corrupt`），不参与选取。字段不存在的记录照常读取。
- `schema` 标识不变（`openlogos/verification-run@1`）。0.16.32 之前的读取方忽略该字段，照常读取记录。旧记录不改写。
- 摘要只进中央索引与提案完整记录中的同一份运行记录；verify 的 JSON 输出与验收报告不变。

### 2.113.6 `enable`

**前置检查**（按顺序，任一不满足即以 1 退出，配置文件字节与修改时间不变）：

1. 配置文件存在、是合法 JSON、根是对象；否则 `LAYERED_CONFIG_UNREADABLE`。
2. 本项目的托管资产是当前 CLI 的版本（§2.113.8A）；否则 `LAYERED_SYNC_REQUIRED`，提示先在本项目执行 `openlogos sync`。
3. §2.113.3 的检查没有阻塞项；否则 `LAYERED_NOT_READY`，输出全部阻塞项，并提示先修正。

**阻塞项优先于「已开启」**：三项检查都在判断开关当前取值之前进行。开关已经是 `true`、但主链路小节后来被改坏（或配置结构有误）时，`enable` 仍以 1 退出并列出阻塞项（`LAYERED_NOT_READY`），不报告「已开启」；文件不写。只有三项检查都通过，才进入下面的写入规则。

主链路用例为 0 条时允许开启，输出提示 `main_path_empty`：提案级验收集合只含本提案用例与受影响用例。

**写入规则**：

- 只把 `verify.layered.enabled` 写为 `true`。
- `verify` 或 `verify.layered` 不存在时创建，新键追加在所属对象的末尾。`enabled` 原值不是布尔时直接改为 `true`。
- `verify.layered` 的其他字段、配置文件的其他键及其顺序与取值不变。文件按两空格缩进重新序列化，以原子替换写入（`atomicWriteFile`），与 `ignore` / `exempt` 相同。
- 前置检查通过、且 `enabled` 已经是 `true` 时不写文件，以 0 退出并说明已开启（`changed: false`）。
- 写入失败时以 1 退出（`LAYERED_WRITE_FAILED`），原文件字节不变。

**成功后的提示**（`hints`）：

| 代码 | 何时给出 | 内容 |
|---|---|---|
| `runner_must_select_files` | 每次写入成功 | 测试入口要按清单选文件才省时：见 `openlogos select-tests` 与 `spec/test-results.md`「按清单选文件的测试入口」；开启后第一次提案级验收会给出入口是否收窄，用 `openlogos layered status` 查看 |
| `main_path_empty` | 主链路用例为 0 条 | 见上 |
| `active_change_next_verify_full` | 有活跃提案，且本次写入之后，`logos/logos.config.json` 中影响验收的内容与该提案起点相比确有差异（与 verify 判断共享验收配置变化用的是同一比较，`compareSharedVerifyConfig`，§2.96.3.1） | 该提案此后的验收会因验收配置变化扩大到全量。只凭「有活跃提案且写了文件」不给出：写入后的内容恢复为提案起点的内容时（如起点显式为 `false`，提案内先开启再关闭），verify 不会因此扩大，命令也不给这条提示 |

`enable` 不检查测试入口是否已经适配：未开启时 verify 不注入清单，无从观察入口的行为。

### 2.113.7 `disable`

- **前置检查**（按顺序）：配置文件存在、是合法 JSON、根是对象（否则 `LAYERED_CONFIG_UNREADABLE`）；本项目的托管资产是当前 CLI 的版本（§2.113.8A，否则 `LAYERED_SYNC_REQUIRED`）；`verify` 与 `verify.layered` 若已存在必须是对象（否则 `LAYERED_NOT_READY`，输出 `verify_not_object` 或 `layered_not_object`）。不做主链路检查：关闭不会让 verify 因主链路判 FAIL。
- **写入规则**：只把 `verify.layered.enabled` 写为 `false`，其他内容不动，写入方式与 `enable` 相同。`enabled` 原值不是布尔时改为 `false`。
- **不写文件的情形**（以 0 退出，`changed: false`，说明当前未开启）：`verify` 不存在、`verify.layered` 不存在、`verify.layered` 中没有 `enabled`、或 `enabled` 已是 `false`。
- **成功后的提示**：`layered_narrowing_off`（分层收窄已关闭，提案级验收恢复为项目原有的验收范围）；`active_change_next_verify_full` 的给出条件与 `enable` 相同——有活跃提案，且写入之后的验收配置与该提案起点相比确有差异。关闭使配置回到提案起点的内容时不给。
- **「原有的验收范围」不等于全量**：关闭分层后 verify 仍按项目既有规则确定范围。项目配置了按模块限定范围（§2.96）时，只改一个模块的提案仍可以只执行该模块的命令组与用例；没有配置时才是全部用例。命令的提示、审批文案与文档都不得把关闭说成「回到全量」。

### 2.113.8 受限命令与各宿主的处理

`enable` 与 `disable` 写的是受保护的配置文件（`spec/pretooluse-guard.md`「保护范围来源受保护」），并且改变提案级验收实际执行的用例范围。它们加入 guard 的受限命令，不需要为此立案。CLI 自身不做审批。

| 宿主 | 处理 |
|---|---|
| Claude Code（`plugin/bin/guard-check`） | 与 `ignore` / `exempt` 同一条路径：任何 lifecycle、任何提案状态下都受限；只接受独立调用（允许 `cd <目录> &&` 前缀），复合形态与 `bash -c` / `eval` 内嵌一律阻断；`permission_mode` 为 `default` / `acceptEdits` 时返回 `ask`，其他模式、字段缺失、未知值与非交互运行阻断，提示用户在终端以 `! <命令原文>` 执行 |
| Cursor（`plugin-cursor/hooks/runtime.cjs`） | `beforeShellExecution` 返回 `ask`，复合形态 deny；与既有受限命令同口径 |
| qoder / workbuddy / zcode | 不能保证弹出审批。适配层在 `decideGuard` 的任何提前放行（initial 生命周期、安全命令判定、initial 模块归属）之前拒绝，判定位置与人工验收记录命令相同；有无活跃提案、任何生命周期下结论相同 |
| Codex / OpenCode | 没有写入拦截，工具层无法拒绝，只由生成指令约束（§2.113.9、§2.113.11） |

- **识别范围**：命令文本为 `openlogos layered enable` 或 `openlogos layered disable`，任何参数形态（含 `--help`、`--format json`）。类别名分别为 `layered-enable`、`layered-disable`。`openlogos layered status`、不带子命令的 `openlogos layered` 与未知子命令不受限。
- **审批提示**（Claude Code 的 `permissionDecisionReason`）：
  - `enable`：「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）（<命令原文>），需要您确认后执行」；
  - `disable`：「该命令会关闭分层验收（提案级验收将恢复为项目原有的验收范围）（<命令原文>），需要您确认后执行」。
- **不能审批的宿主的拒绝提示**：「分层验收开关须由用户确认后修改：本宿主无法保证原生审批，`openlogos layered enable` / `disable` 不能经 AI 执行。请在终端执行。」
- 用户批准并执行后，按独立 openlogos 调用更新事后检查的基线（既有规则），不产生受保护内容被改动的报告。
- `openlogos next --auto` 的 standing 授权不覆盖这两条命令（C14 既有规则）。
- 新增分支不改变既有受限类别（`ignore`、`exempt`、`approve`、`--force-promote`、`accept`）的识别结果与提示；qoder / workbuddy / zcode 对 `ignore` / `exempt` / `approve` 的既有判定不改。

### 2.113.8A 开关写入前确认本项目的 guard 已是当前版本

审批由项目内的 hook 执行：`openlogos init` / `sync` 把 guard 部署到项目里（如 `.claude/openlogos/bin/guard-check`）。全局 CLI 升级到 0.16.32 后，尚未重新 sync 的存量项目里仍是旧的 guard，它不认识这两条命令，会按普通的独立 openlogos 调用放行。为了不出现「新 CLI 已能写配置、旧 hook 不拦」的组合，`enable` 与 `disable` 在写入前确认本项目的托管资产是当前 CLI 的版本。

检查两项，都通过才继续：

这项检查是一个只读函数，`status`、`enable`、`disable` 共用：`status` 报告它的结果，`enable` / `disable` 据同一结果决定是否拒绝。同一项目状态下，`status` 给出的结论、原因与路径和写命令拒绝时给出的完全相同。

1. **同步戳**：`deriveManagedAssetsDiagnostic`（`cli/src/lib/asset-manifest.ts`，读取 `logos/.openlogos-sync.json`，与 `openlogos next` 输出的 `managed_assets` 同一判定）的 `status` 为 `current`。`missing`（从未 sync，包括刚 `init` 还没有 sync 的项目）、`stale`、`invalid` 都不通过。
2. **guard 文件与注册入口**：对本项目 `aiTool` 所含、由 init / sync 部署 guard 的每个宿主，逐一确认两件事。**字节校验**：该宿主的全部 hook 运行文件都存在，且各自与本 CLI 随包副本逐字节一致。「全部」指注册指向的入口文件，加上入口加载的、实际执行开关判定的脚本；各宿主的文件划分不同：Cursor 的入口与判定脚本是同一个文件；Qoder 与 WorkBuddy 是两个文件，只校验入口不够——它们的注册指向 `hooks/runtime.mjs`，它只是加载同目录的 `hooks/runtime.cjs`，`decideGuard` 在后者里，入口是当前版本而判定脚本停在升级前版本时，宿主用的仍是旧判据。**注册校验**：让宿主调用入口文件的注册条目存在，且指向该入口。各宿主的检查对象：

   | 宿主 | 字节校验的运行文件（全部） | 注册校验 |
   |---|---|---|
   | Claude Code | `.claude/openlogos/bin/guard-check`、`.claude/openlogos/bin/guard-post-check.cjs` | `.claude/settings.json` 的 PreToolUse 托管条目，指向 `guard-check` |
   | Cursor | `.cursor/hooks/openlogos-runtime.cjs`（入口兼判定脚本：受限命令的事前判定 `decideShell` 就在这个文件里，没有另外加载的判定脚本）、`.cursor/hooks/openlogos-guard-post.cjs`（事后检查引擎） | `.cursor/hooks.json` 的 `beforeShellExecution` 托管条目，指向 `openlogos-runtime.cjs` |
   | Qoder | 项目内已部署插件副本的 `hooks/runtime.mjs`（入口）与 `hooks/runtime.cjs`（判定脚本） | 同一插件 `hooks/hooks.json` 的 `PreToolUse` 注册，指向 `hooks/runtime.mjs` |
   | WorkBuddy | 同上：`hooks/runtime.mjs` 与 `hooks/runtime.cjs` | 同一插件 `hooks/hooks.json` 的 `PreToolUse` 注册，指向 `hooks/runtime.mjs` |
   | ZCode | 项目内已部署插件副本的 `runtime/hook-runtime.js` | 同一插件 `hooks/hooks.json` 的 `PreToolUse` 注册，指向该 runtime |

   运行文件清单取自各宿主适配器已列出的模板必备文件（`cli/src/lib/ai-tool-adapter.ts` 的 `validateQoderTemplate`、`validateWorkBuddyTemplate` 等）与 sync 的部署映射，不另维护一份；今后某个宿主的 hook 拆出新的运行文件时，随清单一起纳入校验。任一运行文件缺失或字节不一致即判不通过（`guard_asset_drift`），`paths` 指明具体是哪个文件。运行文件完整而注册缺失时，宿主不会调用它，同样判不通过（`hook_not_registered`）。定位沿用 sync 的部署映射与注册识别，不另写一套。`aiTool` 只含没有 guard 的宿主（Codex、OpenCode）时只做第 1 项。

不通过时：

- 以 1 退出，错误码 `LAYERED_SYNC_REQUIRED`，`error.details` 给出原因（`stamp_missing` \| `stamp_stale` \| `stamp_invalid` \| `guard_asset_drift` \| `hook_not_registered`）与涉及的路径；
- 配置文件字节与修改时间不变；
- 提示：在本项目执行 `openlogos sync` 并重开 Agent 会话，然后重试。

说明：

- 这项检查只确认安装状态，不代替审批。sync 之后，命令仍要经宿主原生审批（或由用户在终端执行）。
- 检查不区分调用者：用户在终端执行时同样适用，按提示先 sync 即可。
- `status` 执行同一检查但不因此失败：它在输出的 `managed_assets` 中给出结论（`ok`）、原因（`reason`，取值与 `LAYERED_SYNC_REQUIRED` 的 `details.reason` 相同）与涉及的路径，另给出同步戳本身的诊断（`sync_stamp`）。同步戳为 `current` 而 guard 文件被改动或注册条目缺失时，`ok` 为 `false`；调用方据 `ok` 判断项目是否具备开关保护，不单看同步戳。
- 两项同时不通过时，原因取靠前的一项：`stamp_missing`、`stamp_stale`、`stamp_invalid`、`guard_asset_drift`、`hook_not_registered`。

### 2.113.9 生成指令

`openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md「openlogos CLI 规则」一节末尾追加一段，说明分层验收开关的做法，中英文各一份，权威文案见 `spec/agents-md.md`「分层验收开关的生成指令（layered-status-enable）」。该节在 `initial`、`launched`、`mixed` 三种生命周期视图中都生成，因此三种视图都含这段说明：Codex / OpenCode 没有命令拦截，这段说明是它们唯一的约束，initial 项目同样需要。「保护范围配置」条目的既有文字不变。说明的要点：

- 开启或关闭分层验收不需要立案；
- 在 Claude Code 与 Cursor 中，AI 直接执行命令，由宿主弹出原生审批、用户批准后执行；
- 在其他宿主中，AI 不得执行这两条命令，请用户在终端自行执行；
- 查看状态用 `openlogos layered status`，不受限。

### 2.113.10 输出与退出码

| 命令 | 退出码 0 | 退出码 1 |
|---|---|---|
| `status` | 报告已输出（包括有阻塞项、结论为无法判断） | `LAYERED_CONFIG_UNREADABLE`；用法错误 |
| `enable` | 已写入；或前置检查通过且已开启、未写文件 | `LAYERED_CONFIG_UNREADABLE`、`LAYERED_SYNC_REQUIRED`、`LAYERED_NOT_READY`、`LAYERED_WRITE_FAILED`；用法错误 |
| `disable` | 已写入；或本来未开启、未写文件 | 同上 |

- `status` 是否就绪由调用方读清单判断，不以退出码表达。
- `--format json` 时成功输出写到标准输出（一行 JSON 信封），失败输出为错误信封写到标准错误；字段见 `spec/cli-json-output.md`「`openlogos layered` 命令组」。`LAYERED_NOT_READY` 的 `error.details.blockers` 是 §2.113.3 的阻塞项数组。
- 文本输出按四部分加清单分段；阻塞项与提示分别标注；每个阻塞项给出定位与修正方向。文字随 `locale` 输出中文或英文。

### 2.113.11 兼容性与已知限制

- 新增命令，不改既有命令、参数、退出码与原因代码。
- 验收历史只多一个可选字段，旧记录与旧读取方不受影响。
- 已知限制：
  1. **Codex / OpenCode 没有命令拦截**：AI 在这两个宿主上执行 `openlogos layered enable` / `disable` 时不会被工具层阻止，只靠生成指令约束。
  2. **「已收窄」不等于没有多跑**：见 §2.113.4 措辞一条。
  0. **存量项目要先 sync**：全局 CLI 升级后，每个项目在第一次使用开关命令之前都要执行一次 `openlogos sync`（刚 `init` 的项目也一样）；没有 sync 时命令拒绝并提示（§2.113.8A）。对项目外安装、不由 init / sync 部署的 guard 副本，CLI 无从确认其版本。
  3. **只判读最近一次**：最近一次扩大到全量、只读了旧结果或没有启动测试命令时，`status` 报告无法判断；要得到结论，需要再做一次未扩大到全量的提案级验收。
  4. **开启不检查入口**：入口没有按清单选文件时，开启后验收照常通过，只是不省时，由 `status` 事后报告。
  5. **重新序列化**：`enable` / `disable` 写入时配置文件按两空格缩进重新序列化，原文件中非这一格式的空白不保留；键的顺序与取值不变。
  6. qoder / workbuddy / zcode 对 `ignore` / `exempt` / `approve` 的既有覆盖限制不变（`spec/pretooluse-guard.md`「已知覆盖限制」第 5 条）。

### 2.113.12 实现映射与追溯

- 命令实现：`cli/src/commands/layered.ts`，在 `cli/src/index.ts` 注册；帮助文字在 `cli/src/i18n.ts`。
- 历史摘要：`cli/src/lib/verification-history.ts`（记录构造与读取校验）、`cli/src/commands/verify.ts`（写入）。
- guard：`plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs`（受限识别与提示）；`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js`（提前拒绝）。
- 生成指令：`cli/src/commands/init.ts`。
- 复用且不改：`normalizeLayeredConfig`（`cli/src/lib/verify-config.ts`）、`readMainPathSet`（`cli/src/lib/main-path.ts`）、`atomicWriteFile`（`cli/src/lib/gitignore-managed-block.ts`）、`deriveManagedAssetsDiagnostic`（`cli/src/lib/asset-manifest.ts`）。
- 需求：AC-LAYERED-CMD-01～19。场景：`core-S13-verify-results.md`「S13 分层验收的开启与自检（layered-status-enable）」、`core-S09-change-management.md`「S09 分层验收开关命令受限（layered-status-enable）」。规范：`spec/cli-json-output.md`「`openlogos layered` 命令组」、`spec/test-results.md`「分层验收的开启与自检」、`spec/pretooluse-guard.md`「分层验收开关命令受限」、`spec/cursor-plugin.md` §8、`spec/agents-md.md`「分层验收开关的生成指令」。测试：`core-S13-test-cases.md`（UT-S13-345～369、ST-S13-65～74）、`core-S09-test-cases.md`（UT-S09-507～517）、`core-S08-test-cases.md`（UT-S08-97～100）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-385～392）。
