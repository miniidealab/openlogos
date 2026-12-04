## MODIFIED — S09 分层验收开关的档位参数测试（layered-lite-tier） > 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S09-529 | 带 `--lite` 的开启命令交宿主审批，提示写明简易档 | launched 项目；`permission_mode` 为 `default`，另一臂为 `acceptEdits` | Bash `openlogos layered enable --lite`；另有一臂带 `cd /repo && ` 前缀；另有一臂为 `openlogos layered enable --lite --format json` | 全部 stdout `permissionDecision: "ask"`、exit 0；reason 含简易档提示与命令原文，不含「只跑本提案用例」；类别仍为 `layered-enable` |
| UT-S09-530 | 带已删除的 `--proposal-only` 时按有无 `--lite` 选择提示，与参数顺序无关（layered-two-tier-scope 修改） | 同 UT-S09-529 | `openlogos layered enable --lite --proposal-only`；`openlogos layered enable --proposal-only --lite`；`openlogos layered enable --format json --proposal-only --lite` | 全部返回 `ask`；reason 为简易档提示（layered-two-tier-scope 起的新文案，见「S09 分层验收开关两档测试」）与命令原文，不含「只跑本提案用例」；三条命令的提示文字除命令原文外相同 |
| UT-S09-531 | 不带 `--lite` 的形态与关闭命令沿用既有提示 | `default` 模式 | `openlogos layered enable`；`openlogos layered enable --proposal-only`；`openlogos layered enable --lite=1`；`openlogos layered enable --liter`；`openlogos layered disable`；`openlogos layered disable --lite` | 前四条返回 `ask`，reason 含既有开启提示，不含「简易档」；后两条返回 `ask`，reason 为既有的关闭提示；六条都按受限命令处理 |
| UT-S09-532 | 新参数不构成放行理由 | `permission_mode` 分别为 `bypassPermissions`、`dontAsk`、`auto`、`plan`、缺失；另在 `default` 模式下给出复合与内嵌形态 | 各模式：`openlogos layered enable --lite`、`openlogos layered enable --lite --proposal-only`；`default` 模式：`openlogos layered enable --lite && openlogos verify`、`bash -c "openlogos layered enable --lite --proposal-only"`；另 `openlogos layered status --format json` | 其他权限模式下全部 exit 2，阻断提示为既有文字；复合与内嵌形态 exit 2，不返回 `ask`；`layered status` 不受限 |
| UT-S09-533 | Cursor 同口径（layered-two-tier-scope 修改） | Cursor `beforeShellExecution` 输入 | `openlogos layered enable --lite`；`openlogos layered enable --lite --proposal-only`；`openlogos layered enable`；`openlogos layered enable --lite && openlogos verify` | 前三条返回 `permission: "ask"`，`user_message` 依次含简易档提示（新文案）、简易档提示（新文案，不含「只跑本提案用例」）、既有开启提示，并含命令原文；复合形态返回 deny |
| UT-S09-534 | qoder / workbuddy / zcode 对带新参数的命令同样拒绝 | 三个适配层（`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js`）；三种项目：launched 无活跃提案、launched 有活跃提案、initial | 每个适配层、每种项目各执行：`openlogos layered enable --lite`；`openlogos layered enable --lite --proposal-only --format json`；`bash -c "openlogos layered enable --lite"`；`openlogos layered status --format json` | 前三条在全部组合中都返回拒绝，提示含「本宿主无法保证原生审批」与「请在终端执行」；initial 项目不因提前放行而通过；`layered status` 不被这条规则拒绝 |
| UT-S09-535 | 开启简易档：写入与输出；`--proposal-only` 不再写入（layered-two-tier-scope 修改） | 夹具 LP，没有 `verify.layered`；分两臂 | ① `layered enable --lite`；② `layered enable --lite --proposal-only`；各读取并解析配置 | ① 退出码 0，`enabled=true`、`changed=true`、`tier="lite"`、`proposal_only=false`，`previous_enabled=null`、`previous_tier=null`、`previous_proposal_only=null`，`hints` 含 `runner_must_select_files`，配置的 `verify.layered` 恰为 `{"enabled":true,"tier":"lite"}`；顶层键与 `verify` 内既有键的顺序、`zzz_marker` 与 `verify.result_path` 的取值不变；文件为两空格缩进的合法 JSON；② 退出码 1，标准输出为空，标准错误说明 `--proposal-only` 已删除并含用法；配置文件字节与修改时间不变 |
| UT-S09-536 | 只改档位、写回完整档、不创建档位键、已是目标时零写入（layered-two-tier-scope 修改） | 夹具 LP，分五臂设置 `verify.layered`：① `{"enabled":true}`；② `{"enabled":true,"tier":"lite","proposal_only":true}`；③ `{"enabled":true,"tier":"lite"}`；④ 没有 `verify.layered`；⑤ `{"enabled":true,"tier":"lite"}` | ① `layered enable --lite`；② `layered enable`；③ `layered enable --lite --proposal-only`；④ `layered enable`；⑤ 连续两次 `layered enable --lite` | ① `changed=true`、`previous_tier=null`，配置 `tier` 为 `"lite"`，`hints` 含 `runner_must_select_files`；② `changed=true`、`previous_tier="lite"`、`previous_proposal_only=true`，配置为 `{"enabled":true,"tier":"full"}`（`proposal_only` 键被移除）；③ 退出码 1，标准输出为空，标准错误说明 `--proposal-only` 已删除，配置文件字节不变；④ `changed=true`，配置的 `verify.layered` 恰为 `{"enabled":true}`，没有 `tier` 键；⑤ 两次都 `changed=false`，文件字节与修改时间不变 |
| UT-S09-537 | 参数用法错误 | 夹具 LP，`verify.layered` 为 `{"enabled":true,"tier":"lite"}` | ① `layered enable --proposal-only`；② `layered disable --lite`；③ `layered status --proposal-only`；④ `layered enable --lite --unknown` | 四条退出码 1，标准输出为空，标准错误含用法；配置文件字节与修改时间不变 |
| UT-S09-538 | 关闭保留档位，之后不带参数的开启写回完整档（layered-two-tier-scope 修改） | 夹具 LP，`verify.layered` 为 `{"enabled":true,"tier":"lite","proposal_only":true}` | ① `layered disable`，读取配置；② `layered status`；③ `layered enable`，读取配置 | ① `enabled=false`、`changed=true`，输出 `tier="lite"`、`proposal_only=false`；配置为 `{"enabled":false,"tier":"lite","proposal_only":true}`（`disable` 不动其他键）；② `config.enabled=false`、`config.tier="lite"`、`config.proposal_only=false`，`warnings` 含 `layered_proposal_only_ignored`；③ 配置为 `{"enabled":true,"tier":"full"}` |
| UT-S09-539 | 开启前自检：主链路两项在两个档位下都是阻塞项（layered-two-tier-scope 修改） | 夹具 LP，没有 `verify.layered`；分两臂：甲——`verify.layered.main_path_max` 为 `1`、主链路小节列出两条用例；乙——主链路小节另列出未定义的 `UT-S01-99` | 每臂依次执行：① `layered enable --lite`；② `layered status`；③ `layered enable`；另取同一问题的项目，配置设为 `{"enabled":false,"tier":"lite","proposal_only":true}` 后执行 ④ `layered status` | ①③ 退出码 1，`error.code="LAYERED_NOT_READY"`，`details.blockers` 含主链路问题项（甲为一项 `main_path_over_limit`，乙为一项 `main_path_invalid` 并带 `file`、`line`、`problem`），`severity` 为 `blocker`，配置文件字节不变；② `readiness.ready=false`，同一项为 `blocker`；④ `readiness.ready=false`，该项为 `blocker`（残留的 `proposal_only` 不使它降为提示） |
| UT-S09-540 | 生成指令含简易档一段，三种生命周期视图、中英文都有（layered-two-tier-scope 修改） | 一次性目录中分别建立 initial、launched、mixed 三种项目，`locale` 分别为 `zh` 与 `en` | 执行 `openlogos sync`，读取 AGENTS.md 与 CLAUDE.md | 六种组合的两份文件都逐字含 `spec/agents-md.md`「分层验收开关的生成指令：简易档（layered-lite-tier）」规定的对应语言一段；该段紧跟既有的分层验收开关一段（之间只有一个空行），位于「openlogos CLI 规则」一节末尾；每份文件中恰好出现一次；段内含 `openlogos layered enable --lite`、`plan.eligible_test_ids` 与 `openlogos verify --release`，不含 `--proposal-only` |
| UT-S09-541 | 既有段落与其余文字不变，重复 sync 零变化（flow-marker-timestamps 修改） | UT-S09-540 的 launched、`zh` 项目；另取由 0.16.36 生成的同一项目的 AGENTS.md 作为基准 | ① 比较新生成结果与基准；② 再执行一次 `openlogos sync`，比较文件字节 | ① 去掉 0.16.43（merged-target-protection）在「行为约束」新增的「合并之后改规格」一条后，差异恰为新增的简易档一段及其前的一个空行；既有的分层验收开关一段逐字不变；0.16.36 基准文件（`test/golden/s09-instructions-0.16.36-launched-zh.*`）不改；② 两份文件字节不变 |

## ADDED — S09 合并写入开始时间测试（flow-marker-timestamps）

> 覆盖场景 `core-S09-change-lifecycle.md`「S09 合并写入开始时间（flow-marker-timestamps）」Step 1～8、EX-9.77～EX-9.79；功能规格 §2.124.3、§2.69.2；`spec/cli-json-output.md`「SPEC_MERGED 结构（结构化事实源）」；需求 AC-SPEC-MERGED-START-01～03。
>
> **夹具 SM**：一次性 git 项目，单模块 core launched，已有合并过的测试规格；活跃提案分两种：甲——`[delta]` 规划并产出一份修改 `logos/resources/test/core-S01-test-cases.md` 的 delta；乙——没有 `[delta]`、只有空 `## [code]` 的纯代码提案。以**默认环境**（不设置 `NODE_ENV=test` 与 `OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY`）执行本仓构建后的 `cli/dist/index.js`，命令带 `--format json`。调用前记录时刻 t0。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-568 | 首次合并写入开始时间：有 delta 与无 delta | Step 1～7、AC-SPEC-MERGED-START-01 | 夹具 SM 甲、乙各一份；外层环境设 `GIT_DIR` / `GIT_WORK_TREE` / `GIT_INDEX_FILE` 指向另一个一次性仓库（含未提交改动） | `openlogos merge <slug>`，读取 `SPEC_MERGED` | 两份都退出码 0、`result: "merged"`；`SPEC_MERGED` 的 `type=="merge_complete"`，`started_at` 与 `completed_at` 都为带时区的 ISO 8601，t0 ≤ `started_at` ≤ `completed_at`；`test_change_set` 与 `merge_baseline` 照常存在（乙的 `merge_baseline.targets` 为 `[]`）；夹具的 git 与 CLI 子进程清除 Git 定位变量，外层仓库的 HEAD 与索引字节不变 |
| UT-S09-569 | 已合并后的再次调用不改写开始时间 | EX-9.79、AC-SPEC-MERGED-START-02 | 夹具 SM 甲经 UT-S09-568 合并，记录 `started_at`、`completed_at` 与文件字节；另取一份把 `SPEC_MERGED` 中 `started_at` 删除后的同一夹具 | ① delta 不变再次 merge；② 修改 delta 后 merge（增量修正）；③ 直接改 `core-S01-test-cases.md` 后 `merge --restore-drift`；④ 在删除 `started_at` 的夹具上修改 delta 后 merge | ① `already-merged`，`SPEC_MERGED` 字节不变；②③ `amended` / `drift-restored`，`started_at` 与 `completed_at` 都等于首次合并的值；④ `amended`，`SPEC_MERGED` 仍没有 `started_at` |
| UT-S09-570 | 准入拒绝后重跑取成功那次的开始时刻 | EX-9.77、AC-SPEC-MERGED-START-03 ① | 夹具 SM 甲，把 delta 改为缺段标记的非法 `.md` | ① merge；② 修正 delta 后记录时刻 t2，再 merge | ① 退出码非零，不存在 `SPEC_MERGED`；② `merged`，t2 ≤ `started_at` ≤ `completed_at` |
| UT-S09-571 | 记录已落盘后命令非零退出：重跑不改写 | EX-9.78、AC-SPEC-MERGED-START-03 ② | 夹具 SM 甲；以测试注入使直接合并在事务提交、`SPEC_MERGED` 落盘之后的清理阶段抛错（只在测试中可用） | ① merge；② 记录 `SPEC_MERGED` 字节后去掉注入，以相同 delta 再次 merge | ① 退出码非零，`SPEC_MERGED` 存在且含 `started_at`（不早于 t0）；② `already-merged`，`SPEC_MERGED` 字节与 ① 之后相同 |
| UT-S09-572 | 开始时间取自命令入口、完成时间另行采样 | §2.124.3、AC-SPEC-MERGED-START-01 | 夹具 SM 甲、乙各一份；以测试注入的时钟（只在测试中可用）驱动 merge 命令入口到直接合并的路径：命令入口取时钟返回 A=`2026-12-04T00:00:00.000Z`，此后时钟推进到 B=`2026-12-04T00:00:05.000Z` 再进入记录准备 | 执行 merge，读取 `SPEC_MERGED` | 两份都 `started_at=="2026-12-04T00:00:00.000Z"`、`completed_at=="2026-12-04T00:00:05.000Z"`；把记录准备阶段的同一时刻同时写入两个字段的实现在此判失败；另以时钟返回 A、A：成功且两字段都为 A；以时钟返回 B、A（完成早于开始）：退出码非零、错误码 `MERGE_CLOCK_REGRESSED`，不存在 `SPEC_MERGED`、规格字节不变，去掉注入后重跑为 `merged` |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S09-225 | 端到端：批准、合并到修正，三个时间的先后 | Step 1～8、AC-PLAN-APPROVED-AT-01、AC-SPEC-MERGED-START-01～02 | 夹具 SM 甲在 `ready-to-delta`（delta 尚未产出、没有 `PLAN_APPROVED`） | ① `openlogos next --auto`；② 产出 delta 并勾选；③ `openlogos merge <slug>`；④ 修改 delta 后再次 merge | ① 写入带 `approved_at` 的 `PLAN_APPROVED`；③ `SPEC_MERGED` 满足 `approved_at` ≤ `started_at` ≤ `completed_at`；④ `amended`，`PLAN_APPROVED` 字节不变，`started_at` 与 `completed_at` 不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| AC-SPEC-MERGED-START-01 | UT-S09-568、UT-S09-572、ST-S09-225 |
| AC-SPEC-MERGED-START-02 | UT-S09-569、ST-S09-225 |
| AC-SPEC-MERGED-START-03 | UT-S09-570、UT-S09-571 |
| EX-9.77～EX-9.79 | UT-S09-570、UT-S09-571、UT-S09-569 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S09"`。
- UT-S09-571 的故障注入与 UT-S09-572 的时钟注入只在测试中可用，不进入 CLI 参数；其余用例在默认环境执行，不设置内部测试开关。
