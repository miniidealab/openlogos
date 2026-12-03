## ADDED — S09 分层验收开关的档位参数测试（layered-lite-tier）

> 覆盖场景 `core-S09-change-management.md`「S09 分层验收开关的档位参数（layered-lite-tier）」Step 1～11、EX-9.57～EX-9.65，功能规格 §2.113.1、§2.113.6、§2.118.6、§2.118.10，`spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」，`spec/agents-md.md`「分层验收开关的生成指令：简易档（layered-lite-tier）」，`spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」；需求 AC-LAYERED-LITE-02、09、14、15。既有用例 UT-S09-507～UT-S09-517、UT-S08-97～UT-S08-100 不改，继续成立。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。
>
> **两类用例**：
> - **guard 用例**（UT-S09-529～UT-S09-534）：以 hook 输入 JSON 调用 `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs` 与 qoder / workbuddy / zcode 三个适配层（与 UT-S09-507～517 同一夹具形态），不执行真实的开关命令。
> - **命令用例**（UT-S09-535～UT-S09-539）：在一次性目录的夹具 LP（同 `core-S13-test-cases.md`「S13 分层验收的开启与自检测试」：单模块项目，S01 含主链路小节并列出 UT-S01-01，配置另有 `zzz_marker` 与 `verify.result_path`）中执行本仓构建后的 `cli/dist/index.js`，夹具建立后先执行一次 `openlogos sync`；命令带 `--format json`。
> - **生成指令用例**（UT-S09-540、UT-S09-541）：在一次性目录中执行真实的 `openlogos init` / `sync`，读取生成的 AGENTS.md / CLAUDE.md。
>
> 下文「简易档提示」指「该命令会开启分层验收的简易档（提案级验收将只执行本提案、已识别受影响场景与主链路用例；受影响场景声明缺失或无效时不再扩大范围，全量回归须在发布前用 openlogos verify --release 完成）」；「只跑本提案用例提示」指「该命令会开启分层验收的简易档并只跑本提案用例（提案级验收将只执行本提案用例，不含受影响场景与主链路用例，全量回归须在发布前用 openlogos verify --release 完成）」；「既有开启提示」指「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）」。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S09-529 | 带 `--lite` 的开启命令交宿主审批，提示写明简易档 | launched 项目；`permission_mode` 为 `default`，另一臂为 `acceptEdits` | Bash `openlogos layered enable --lite`；另有一臂带 `cd /repo && ` 前缀；另有一臂为 `openlogos layered enable --lite --format json` | 全部 stdout `permissionDecision: "ask"`、exit 0；reason 含简易档提示与命令原文，不含「只跑本提案用例」；类别仍为 `layered-enable` |
| UT-S09-530 | 带 `--lite --proposal-only` 的提示写明只跑本提案用例，与参数顺序无关 | 同 UT-S09-529 | `openlogos layered enable --lite --proposal-only`；`openlogos layered enable --proposal-only --lite`；`openlogos layered enable --format json --proposal-only --lite` | 全部返回 `ask`；reason 含只跑本提案用例提示与命令原文；三条命令的提示文字除命令原文外相同 |
| UT-S09-531 | 不带 `--lite` 的形态与关闭命令沿用既有提示 | `default` 模式 | `openlogos layered enable`；`openlogos layered enable --proposal-only`；`openlogos layered enable --lite=1`；`openlogos layered enable --liter`；`openlogos layered disable`；`openlogos layered disable --lite` | 前四条返回 `ask`，reason 含既有开启提示，不含「简易档」；后两条返回 `ask`，reason 为既有的关闭提示；六条都按受限命令处理 |
| UT-S09-532 | 新参数不构成放行理由 | `permission_mode` 分别为 `bypassPermissions`、`dontAsk`、`auto`、`plan`、缺失；另在 `default` 模式下给出复合与内嵌形态 | 各模式：`openlogos layered enable --lite`、`openlogos layered enable --lite --proposal-only`；`default` 模式：`openlogos layered enable --lite && openlogos verify`、`bash -c "openlogos layered enable --lite --proposal-only"`；另 `openlogos layered status --format json` | 其他权限模式下全部 exit 2，阻断提示为既有文字；复合与内嵌形态 exit 2，不返回 `ask`；`layered status` 不受限 |
| UT-S09-533 | Cursor 同口径 | Cursor `beforeShellExecution` 输入 | `openlogos layered enable --lite`；`openlogos layered enable --lite --proposal-only`；`openlogos layered enable`；`openlogos layered enable --lite && openlogos verify` | 前三条返回 `permission: "ask"`，`user_message` 依次含简易档提示、只跑本提案用例提示、既有开启提示，并含命令原文；复合形态返回 deny |
| UT-S09-534 | qoder / workbuddy / zcode 对带新参数的命令同样拒绝 | 三个适配层（`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js`）；三种项目：launched 无活跃提案、launched 有活跃提案、initial | 每个适配层、每种项目各执行：`openlogos layered enable --lite`；`openlogos layered enable --lite --proposal-only --format json`；`bash -c "openlogos layered enable --lite"`；`openlogos layered status --format json` | 前三条在全部组合中都返回拒绝，提示含「本宿主无法保证原生审批」与「请在终端执行」；initial 项目不因提前放行而通过；`layered status` 不被这条规则拒绝 |
| UT-S09-535 | 开启简易档与只跑本提案用例：写入与输出 | 夹具 LP，没有 `verify.layered`；分两臂 | ① `layered enable --lite`；② `layered enable --lite --proposal-only`；各读取并解析配置 | 两臂退出码 0，`enabled=true`、`changed=true`、`tier="lite"`，`previous_enabled=null`、`previous_tier=null`、`previous_proposal_only=null`，`hints` 含 `runner_must_select_files`；① `proposal_only=false`，配置的 `verify.layered` 恰为 `{"enabled":true,"tier":"lite"}`；② `proposal_only=true`，配置另有 `"proposal_only":true`；顶层键与 `verify` 内既有键的顺序、`zzz_marker` 与 `verify.result_path` 的取值不变；文件为两空格缩进的合法 JSON |
| UT-S09-536 | 只改档位、写回完整档、不创建档位键、已是目标时零写入 | 夹具 LP，分五臂设置 `verify.layered`：① `{"enabled":true}`；② `{"enabled":true,"tier":"lite","proposal_only":true}`；③ `{"enabled":true,"tier":"lite"}`；④ 没有 `verify.layered`；⑤ `{"enabled":true,"tier":"lite"}` | ① `layered enable --lite`；② `layered enable`；③ `layered enable --lite --proposal-only`；④ `layered enable`；⑤ 连续两次 `layered enable --lite` | ① `changed=true`、`previous_tier=null`，配置 `tier` 为 `"lite"`，`hints` 含 `runner_must_select_files`；② `changed=true`、`previous_tier="lite"`、`previous_proposal_only=true`，配置为 `{"enabled":true,"tier":"full"}`（`proposal_only` 键被移除）；③ `changed=true`，配置另有 `"proposal_only":true`；④ `changed=true`，配置的 `verify.layered` 恰为 `{"enabled":true}`，没有 `tier` 键；⑤ 两次都 `changed=false`，文件字节与修改时间不变 |
| UT-S09-537 | 参数用法错误 | 夹具 LP，`verify.layered` 为 `{"enabled":true,"tier":"lite"}` | ① `layered enable --proposal-only`；② `layered disable --lite`；③ `layered status --proposal-only`；④ `layered enable --lite --unknown` | 四条退出码 1，标准输出为空，标准错误含用法；配置文件字节与修改时间不变 |
| UT-S09-538 | 关闭保留档位，之后不带参数的开启写回完整档 | 夹具 LP，`verify.layered` 为 `{"enabled":true,"tier":"lite","proposal_only":true}` | ① `layered disable`，读取配置；② `layered status`；③ `layered enable`，读取配置 | ① `enabled=false`、`changed=true`，输出 `tier="lite"`、`proposal_only=true`；配置为 `{"enabled":false,"tier":"lite","proposal_only":true}`；② `config.enabled=false`、`config.tier="lite"`、`config.proposal_only=true`；③ 配置为 `{"enabled":true,"tier":"full"}` |
| UT-S09-539 | 开启前自检按目标档位判断主链路两项 | 夹具 LP，没有 `verify.layered`；分两臂：甲——`verify.layered.main_path_max` 为 `1`、主链路小节列出两条用例；乙——主链路小节另列出未定义的 `UT-S01-99` | 每臂依次执行：① `layered enable --lite --proposal-only`；② `layered status`；③ `layered enable --lite`；④ `layered enable`；⑤ `layered status`（此时配置仍为只跑本提案用例）；另取同一问题的项目，配置设为 `{"enabled":false}` 后执行 ⑥ `layered status` | ① 退出码 0，`changed=true`，`notices` 含主链路问题项（甲为一项 `main_path_over_limit`，乙为一项 `main_path_invalid` 并带 `file`、`line`、`problem`），`severity` 为 `notice`，`hints` 不含 `main_path_empty`；② `readiness.ready=true`，同一项的 `severity` 为 `notice`；③④ 退出码 1，`error.code="LAYERED_NOT_READY"`，`details.blockers` 含该项且 `severity` 为 `blocker`，配置文件字节不变；⑤ 与 ② 相同；⑥ `readiness.ready=false`，该项为 `blocker` |
| UT-S09-540 | 生成指令含简易档一段，三种生命周期视图、中英文都有 | 一次性目录中分别建立 initial、launched、mixed 三种项目，`locale` 分别为 `zh` 与 `en` | 执行 `openlogos sync`，读取 AGENTS.md 与 CLAUDE.md | 六种组合的两份文件都逐字含 `spec/agents-md.md`「分层验收开关的生成指令：简易档（layered-lite-tier）」规定的对应语言一段；该段紧跟既有的分层验收开关一段（之间只有一个空行），位于「openlogos CLI 规则」一节末尾；每份文件中恰好出现一次；段内含 `openlogos layered enable --lite`、`--proposal-only`、`plan.eligible_test_ids` 与 `openlogos verify --release` |
| UT-S09-541 | 既有段落与其余文字不变，重复 sync 零变化 | UT-S09-540 的 launched、`zh` 项目；另取由 0.16.36 生成的同一项目的 AGENTS.md 作为基准 | ① 比较新生成结果与基准；② 再执行一次 `openlogos sync`，比较文件字节 | ① 差异恰为新增的简易档一段及其前的一个空行；既有的分层验收开关一段逐字不变；② 两份文件字节不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 1～4（识别受限类别、按档位选择提示、宿主审批或阻断） | UT-S09-529～UT-S09-534 |
| Step 5～11（解析参数、按目标档位自检、写入与输出） | UT-S09-535～UT-S09-539 |
| 生成指令 | UT-S09-540、UT-S09-541 |
| EX-9.57 | UT-S09-532、UT-S09-534 |
| EX-9.58 | UT-S09-530 |
| EX-9.59 | UT-S09-531、UT-S09-537 |
| EX-9.60～EX-9.62 | UT-S09-539 |
| EX-9.63、EX-9.64 | UT-S09-536 |
| EX-9.65 | UT-S09-538 |
| AC-LAYERED-LITE-02 | UT-S09-535～UT-S09-538 |
| AC-LAYERED-LITE-09 | UT-S09-539 |
| AC-LAYERED-LITE-14 | UT-S09-529～UT-S09-534 |
| AC-LAYERED-LITE-15 | UT-S09-540、UT-S09-541 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。
- guard 用例只调用 guard 入口与适配层，不执行真实的开关命令；提示文字按 `spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」中的文案比对关键片段。
- 命令用例与生成指令用例在一次性目录中执行真实 CLI，不读写本仓的 `logos/logos.config.json`、AGENTS.md 与 CLAUDE.md；一次性目录在用例结束时删除。
- 写入结果以解析后的配置对象与文件字节比较；「不写文件」以字节与修改时间同时不变为准。
