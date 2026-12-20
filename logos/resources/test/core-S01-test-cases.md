# S01: 初始化 OpenLogos 项目 — 测试用例


## 一、单元测试用例
### 1.1 初始化前置校验
| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S01-01 | 读取 package.json 项目名 | 初始化逻辑 | 存在 package.json | 项目目录 | 返回目录名或 package 名 |
| UT-S01-02 | 已安装项目应拒绝重复初始化 | 初始化逻辑 | 已存在 `logos/logos.config.json` | init | 返回错误 |
| UT-S01-03 | 可识别测试栈时写入 verify.pre_run_command | 初始化逻辑 | 存在可识别测试脚本或框架配置 | init | 写入可执行的全量测试预跑命令 |
| UT-S01-04 | 无法推断测试命令时输出 TODO | 初始化逻辑 | 无可识别测试脚本或框架配置 | init | 保留 `verify.result_path`，并输出补齐提示 |
| UT-S01-45 | 合并写入已有 AGENTS.md / CLAUDE.md | 根指令文件写入 helper | 目标文件存在且包含用户自定义内容，无 OpenLogos marker | init | 保留原内容并追加 `OPENLOGOS:BEGIN` / `OPENLOGOS:END` 托管片段 |
| UT-S01-46 | 已有完整 managed block 时只替换托管片段 | 根指令文件写入 helper | 文件含完整 OpenLogos marker，marker 外有用户内容 | init / init --ai-tool | marker 内内容更新，marker 外内容不变 |
| UT-S01-47 | 不完整 marker fail loud | 根指令文件写入 helper | 文件只含 begin 或只含 end marker | init | 返回错误，不覆盖文件 |
| UT-S01-48 | 大小写变体复用既有路径 | 根指令文件写入 helper | 存在 `agents.md` / `claude.md` 小写文件 | init | 复用既有真实路径合并内容，不创建重复大小写入口 |

## 二、场景测试用例

### 2.1 主路径
| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S01-01 | 全新项目初始化 | Step 1→9 | 空目录 | 执行 init | 生成全部基础文件；`logos/resources/reference/` 下包含 `requirement/`、`todolist/`、`code/`、`image/`、`temp/`、`note/` 子目录；`AGENTS.md` / `CLAUDE.md` 包含 OpenLogos managed block |
| ST-S01-03 | 可识别测试栈时写入 verify 预跑配置 | Step 1→9 | 空目录且存在可识别测试脚本 | 执行 init | `logos.config.json` 写入 `verify.pre_run_command` 或等价全量测试命令 |
| ST-S01-04 | init 保留已有用户根指令文件 | Step 7→8 | 无 `logos/logos.config.json`，预置含用户内容的 `AGENTS.md` / `CLAUDE.md` | 执行 init | 用户内容仍存在；OpenLogos managed block 被追加；无整文件覆盖 |
| ST-S01-05 | init --ai-tool 保留用户根指令文件 | Step 7→8 | 已初始化项目，根指令文件 marker 外有用户内容 | 执行 `openlogos init --ai-tool codex` | 目标工具资产补齐；OpenLogos managed block 更新；用户内容仍存在 |


### 2.2 异常路径
| ID | 描述 | 覆盖 EX | 前置条件 | 触发条件 | 预期结果 |
|----|------|--------|---------|---------|---------|
| ST-S01-02 | 项目已初始化 | EX-2.1 | 存在 config | 再次 init | 退出并报错 |
| ST-S01-EX-adopt | logos/ 已存在时提示改用 adopt | EX-2.2 | 存在 logos/logos.config.json 且存在 package.json | 执行 init | 退出并报错；输出提示建议改用 openlogos adopt |
| ST-S01-EX-03 | 无法推断测试命令时输出 TODO | EX-5.1 | 无可识别测试脚本或框架配置 | 执行 init | 成功创建基础文件，但输出 verify 预跑配置补齐提示 |
| ST-S01-EX-04 | 不完整 managed block 阻止覆盖 | EX-8.1 | 预置只含 `OPENLOGOS:BEGIN` 的 `AGENTS.md` | 执行 init | 失败并提示修复 marker；原文件内容不变 |


## 三、覆盖度校验
- [x] init 主路径：已覆盖（ST-S01-01）
- [x] Reference 默认子目录生成：已覆盖（ST-S01-01）
- [x] 重复初始化拒绝：已覆盖（UT-S01-02 / ST-S01-02）
- [x] 可识别测试栈写入 verify 预跑配置：已覆盖（UT-S01-03 / ST-S01-03）
- [x] 无法推断时输出 TODO：已覆盖（UT-S01-04 / ST-S01-EX-03）
- [x] 用户根指令文件保留：已覆盖（UT-S01-45 / UT-S01-46 / ST-S01-04 / ST-S01-05）
- [x] 大小写变体保护：已覆盖（UT-S01-48）
- [x] 不完整 marker fail loud：已覆盖（UT-S01-47 / ST-S01-EX-04）

## 四、Codex / Claude Skill 命名空间边界测试补充

### 4.1 单元测试用例补充
| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S01-49 | Codex init 生成 repo marketplace 的 OpenLogos 插件命名空间 | Codex 插件初始化 | 空目录，选择 `--ai-tool codex` | init | 生成 `.agents/plugins/marketplace.json` 与 `openlogos` 插件条目；OpenLogos 官方 skill 位于 `openlogos` 插件内 |
| UT-S01-50 | Codex init 不吸收项目专属 `.agents/skills` | Codex Skill 归属判定 | 预置 `.agents/skills/release-guard/SKILL.md` | init | `release-guard` 不进入 `openlogos` 插件；无 `openlogos:release-guard` 描述 |
| UT-S01-51 | Codex init 兼容历史 `.codex-plugin` | Codex 兼容迁移 | 预置历史 `.codex-plugin/plugin.json` | init | 历史入口不被破坏；新 OpenLogos marketplace 资产生成或刷新；未知文件不被覆盖 |
| UT-S01-52 | Claude Code init 保留 `.claude/skills` 项目技能 | Claude Skill 边界 | 预置 `.claude/skills/release-guard/SKILL.md` | init | 项目技能原样保留；OpenLogos 官方插件不包含该 skill |
| UT-S01-53 | 生成指令分组展示 OpenLogos 与项目专属 Skills | 指令生成 | 同时存在 OpenLogos skill 与项目 skill | init | `AGENTS.md` / `CLAUDE.md` 将两类 skill 分组；项目 skill 不被描述为 OpenLogos 官方能力 |

### 4.2 场景测试用例补充
| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S01-06 | Codex 初始化生成 OpenLogos marketplace 且保留项目插件 | Step 8→11 | 空目录预置 `.agents/plugins/adcn/skills/release-guard/SKILL.md` | 执行 `openlogos init demo --ai-tool codex` | `openlogos` 插件生成；`adcn` 项目插件保留；marketplace 同时包含两类条目 |
| ST-S01-07 | Codex 初始化不把项目 skill 暴露成 OpenLogos skill | Step 8→11 | 空目录预置 `.agents/skills/release-guard/SKILL.md` | 执行 `openlogos init demo --ai-tool codex` | 输出诊断说明项目 skill 归属；生成资产中不存在 `openlogos:release-guard` |
| ST-S01-08 | Claude 初始化保留项目专属 `.claude/skills` | Step 8→11 | 空目录预置 `.claude/skills/release-guard/SKILL.md` | 执行 `openlogos init demo --ai-tool claude-code` | `.claude/skills/release-guard/SKILL.md` 内容不变；`CLAUDE.md` 分组说明项目 skill |

### 4.3 覆盖度校验补充
- [x] Codex repo marketplace 生成：已覆盖（UT-S01-49 / ST-S01-06）
- [x] Codex 项目 skill 不进入 OpenLogos 命名空间：已覆盖（UT-S01-50 / ST-S01-07）
- [x] 历史 `.codex-plugin` 兼容：已覆盖（UT-S01-51）
- [x] Claude `.claude/skills` 项目技能保留：已覆盖（UT-S01-52 / ST-S01-08）
- [x] 指令分组展示命名空间边界：已覆盖（UT-S01-53）

## S01 ZCode 初始化与 Adapter Registry 测试

### 单元测试

| ID | 验证点 | 输入/前置 | 预期结果 |
|---|---|---|---|
| UT-S01-100 | ZCode 参数解析 | `--ai-tool zcode` | 解析为稳定 id `zcode` 并写入配置 |
| UT-S01-101 | `all` 展开 | Registry 注册既有宿主与 ZCode | 结果包含 ZCode、无重复且顺序稳定 |
| UT-S01-102 | Registry 唯一性 | 重复 id、未知 id、合法 Adapter | 重复/未知显式报错；合法集合可枚举 |
| UT-S01-103 | 能力清单 | 读取 ZCode capability manifest | 声明 init/sync/launch/adopt、AGENTS、plugin、hooks |
| UT-S01-104 | 模板完整性 | 遍历随包 ZCode 模板 | manifest、Skills、Commands、Agents、hooks 与 runtime 均存在可解析 |
| UT-S01-105 | AGENTS 自包含 | 生成 ZCode 根指令片段 | 不依赖子目录 AGENTS、include 或 CLAUDE.md 运行时读取 |
| UT-S01-106 | owner 冲突保护 | 目标已有不同 owner 文件 | 初始化预检失败且不覆盖用户文件 |
| UT-S01-107 | 双语结果 | locale 分别为 zh/en | 安装、保留、冲突和新 session 提示均使用配置语言 |

### 场景测试

| ID | 场景 | 操作序列 | 预期结果 |
|---|---|---|---|
| ST-S01-15 | ZCode 完整初始化 | 对空项目执行 init 并选择 zcode | 配置、插件、指令、AGENTS 托管片段和 Hooks 一次性生成；模板来自 npm 包 |
| ST-S01-16 | `all` 初始化回归 | 选择 all，连续执行资产规划 | ZCode 与既有四宿主均部署；各宿主目标互不覆盖，第二次计划无语义差异 |
| ST-S01-17 | 冲突时整体回滚 | 预置用户同名插件/不完整 marker 后初始化 | 非零退出；logos、配置和全部 Adapter 目标保持执行前状态；报告精确冲突路径 |

### 自动化与证据要求

- UT/ST 均须自动化，不标记 `[manual]`。
- 测试必须从构建后包目录或 `npm pack --dry-run` 等价清单读取模板，避免只验证源码树。
- 实现测试时必须内嵌 OpenLogos reporter，将每个用例的 `id`、`status`、`duration_ms`、`timestamp`、`scenario: "S01"` 追加到 `logos/resources/verify/test-results.jsonl`；失败记录必须含 `error`。
- ST-S01-17 必须比较执行前后文件快照，不能只断言退出码。

## S01 Qoder 初始化、Registry 与随包资产测试

### 单元测试

| ID | 验证点 | 输入/前置 | 预期结果 |
|---|---|---|---|
| UT-S01-108 | qoder 参数解析 | `--ai-tool qoder` | 解析为规范 id 并持久化，不写 alias |
| UT-S01-109 | all 新展开 | Registry 含既有宿主和 Qoder | 结果稳定包含 qoder、排除 other、无重复 |
| UT-S01-110 | capability 合同 | 读取 Qoder Adapter | instructions/skills/commands/agents/plugin/sessionStart/preToolUse 全为 true |
| UT-S01-111 | 原生 manifest | 解析 `.qoder-plugin/plugin.json` | 路径正确、name 稳定、版本同源、JSON 合法 |
| UT-S01-112 | 约定组件完整性 | 遍历构建后 Qoder 模板 | Skills/Commands/Agents/Hooks/runtime 均存在且可解析，无重复声明 |
| UT-S01-113 | QODER_PLUGIN_ROOT 安全 | 模板路径含空格/元字符 | Hook command 仍将 runtime 作为单一路径解析 |
| UT-S01-114 | 用户 owner 冲突 | 同名不同 identity/未知文件/残缺 marker | 全量预检 blocked，任何目标不被覆盖 |
| UT-S01-115 | 双语逐资产反馈 | locale=zh/en，结果含各状态 | key/路径/ID 稳定，文案按 locale，新 session 提示存在 |

### 场景测试

| ID | 场景 | 操作序列 | 预期结果 |
|---|---|---|---|
| ST-S01-18 | Qoder 完整初始化 | 对空项目以 tarball CLI 执行 init qoder | 配置、AGENTS、manifest、Skills、Commands、Agents、Hooks/runtime 原子生成并读回一致 |
| ST-S01-19 | all 加法回归 | 选择 all 并连续执行两次资产规划 | Qoder 与既有五宿主均在稳定顺序；第二次计划无语义漂移 |
| ST-S01-20 | 冲突整体回滚 | 预置不同 identity plugin/残缺 marker 后初始化 | 非零退出；配置、logos、所有 Adapter 目标与用户哈希保持执行前状态 |

### 自动化与证据要求

- 全部 UT/ST 自动化，不允许 `[manual]`；模板断言必须读取构建后包或 `npm pack --dry-run` 等价清单。
- ST-S01-20 比较执行前后完整目录快照和用户文件 SHA-256，不能只断言退出码。
- 测试内嵌 OpenLogos reporter，将本节每个 ID 的 `id`、`status`、`duration_ms`、`timestamp`、`scenario: "S01"` 追加到 `logos/resources/verify/test-results.jsonl`；失败含 `error`。
- reporter 写入失败必须使对应测试失败，不能吞掉或延后补写。

## WorkBuddy 初始化测试用例

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S01-116 | `workbuddy` 参数解析 | 返回唯一规范 id，大小写策略与 Registry 一致，不接受虚构别名 |
| UT-S01-117 | `all` 稳定展开 | 在 Qoder 后包含 WorkBuddy，排除 `other`，无重复 |
| UT-S01-118 | capability 声明 | instructions/skills/commands/agents/plugin/sessionStart/preToolUse 均为 true |
| UT-S01-119 | 插件资产规划 | 精确包含 manifest、Skills、Commands、Agents、hooks.json、runtime |
| UT-S01-120 | 插件命令与协议静态校验 | 使用 `CODEBUDDY_PLUGIN_ROOT`，Hook 不写入 frontmatter，不重复注册 |
| UT-S01-121 | `0.13.28` tarball 清单 | 真实打包结果包含全部 WorkBuddy 模板与 runtime，版本同源 |
| UT-S01-122 | owner/marker 冲突预检 | 首个写入前 blocked，精确报告冲突路径，不覆盖用户资产 |
| UT-S01-123 | 原生记忆和用户资产排除 | settings、其它插件、未知文件、原生记忆均不进入 ManagedAsset 写计划 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S01-21 | `init --ai-tool workbuddy` 成功 | 配置、指令、完整插件原子落盘并读回；结果逐资产可审计 |
| ST-S01-22 | `init --ai-tool all` 与重复执行 | WorkBuddy 稳定包含；第二次收敛为 unchanged，既有宿主结果零漂移 |
| ST-S01-23 | 冲突/模板缺失失败 | 总事务回滚，无半初始化；用户 settings、插件和原生记忆前后证据一致 |

### 自动化与证据要求

- UT 必须从真实模板目录或真实 `npm pack --json` 结果取证，不得用手写清单冒充制品覆盖。
- ST 使用隔离临时 HOME/workspace，并保存配置、托管资产、用户资产和原生记忆边界的前后哈希。
- 每个用例必须通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，至少包含 `test_id`、`scenario_id="S01"`、`status`、`duration_ms`、`evidence`；失败不得写 pass。

## TRAE non-deployable 初始化负向测试

### 单元测试

| ID | 测试点 | 前置/输入 | 关键断言 |
|---|---|---|---|
| UT-S01-124 | Registry 排除 TRAE | 枚举全部 Adapter 规范值、别名和 capability | 不含 `trae`/TraeCode 占位；现有七宿主规范值与稳定顺序不变 |
| UT-S01-125 | `all` 稳定展开 | 解析 `--ai-tool all` | 只含 Claude Code、OpenCode、Codex、Cursor、ZCode、Qoder、WorkBuddy；排除 `other` 与 TRAE，无重复 |
| UT-S01-126 | 支持列表一致性 | 生成帮助、交互选项与结构化支持列表 | 三者均由 Registry 派生且不展示 TRAE；既有七宿主顺序一致 |
| UT-S01-127 | 显式 TRAE fail loud | 解析 `trae` 及大小写/猜测别名 | 返回未知/不支持错误与原始输入；不映射成 `other`，不产生资产计划 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S01-24 | `init --ai-tool trae` 被拒绝 | 首个目标写入前失败；配置、工作区与既有 `.trae/**` 哈希不变；错误列出真实支持值且说明 non-deployable |
| ST-S01-25 | `init --ai-tool all` 七宿主回归 | 只部署现有七宿主，目标顺序与历史 golden 一致；不创建 `.trae/**`、TRAE Agent/Rules/Skills/Hooks/MCP 或记忆资产 |

### 自动化与证据要求

- 测试必须枚举真实 `AiToolAdapterRegistry` 和真实 init 资产计划，不用手写支持数组代替断言。
- ST 使用隔离临时 HOME/workspace，并对配置、全部目标及预置 `.trae/owned-by-user.txt` 记录前后 SHA-256。
- 每个用例通过 OpenLogos reporter 向 `logos/resources/verify/test-results.jsonl` 追加 `test_id`、`scenario_id="S01"`、`status`、`duration_ms`、`evidence`；失败不得写 pass。

## TRAE 候选 tarball 安装态初始化测试

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|---|---|---|---|---|---|
| UT-S01-128 | 本地负向 init runner 的制品与排除合同 | S01 候选 tarball 安装态初始化时序 | 提供真实 `0.13.29` tarball；一次性 root 含 prefix/HOME/workspace/evidence 与合成 TRAE fixture | 分别注入正确制品、错误版本、prefix 外入口、`trae` 和 `all` 执行结果 | 正确制品只接受 prefix 内入口；`trae` 非零且零写入；`all` 精确七宿主且无 `.trae/**` 变化；错误版本/入口/集合/哈希均 fail loud |

### 场景测试

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|---|---|---|---|---|---|
| ST-S01-26 | 真实 `0.13.29` tarball 的初始化排除闭环 | 候选安装 → 显式 TRAE 拒绝 → `all` 七宿主 → 边界审计 | 候选 tarball 已校验并安装到一次性 prefix；fixture 预置合成 `.trae/**`、settings、账号占位、`enabled_folders` 和不透明记忆 | 解析 tarball 内 CLI；记录前态；执行 `init --ai-tool trae`；执行独立 workspace 的 `init --ai-tool all`；比较写入审计、支持集合、目标树与哈希 | CLI 版本为 0.13.29 且 realpath 位于 prefix；显式 TRAE 在首次写入前失败；`all` 只部署稳定七宿主；TRAE fixture 清单/SHA-256 不变；reporter 写入真实结果 |

### 自动化、证据与覆盖

- 测试必须执行打包后 CLI 或对 runner 进行可验证的进程级合同测试；不得用手写支持数组或“模板不存在”作为唯一证据。
- reporter 向 `logos/resources/verify/test-results.jsonl` 追加 `test_id`、`scenario_id="S01"`、`status`、`duration_ms`、候选 tarball SHA-256、CLI 入口类别和脱敏 evidence；失败不得写 pass。
- [x] 真实候选制品与隔离入口：UT-S01-128、ST-S01-26。
- [x] 显式 TRAE 首写前拒绝：UT-S01-128、ST-S01-26。
- [x] `all` 七宿主与 TRAE 用户边界零触达：UT-S01-128、ST-S01-26。

## Cursor 三件套初始化测试用例

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S01-129 | cursor capability 声明 | assets 为 ['agents','plugin','hooks']；instructions/skills/commands/agents/sessionStart=true；preToolUse=false（capability honesty） |
| UT-S01-130 | `all` 稳定展开含 cursor | Registry 稳定顺序包含 cursor、排除 `other`、无重复；空数组默认语义不变 |
| UT-S01-131 | Cursor 资产规划 | 精确包含 Skills（含 commands 形式）、change-reviewer subagent、hooks 三托管条目；不含 .mdc 转换产物 |
| UT-S01-132 | SKILL.md frontmatter 校验 | name 与目录一致、description 非空；commands 形式携带 disable-model-invocation: true；非法 frontmatter 部署前失败 |
| UT-S01-133 | hooks.json 创建与合并 | 不存在时创建 version:1；存在时仅增托管条目，用户条目字节不变；不可解析 fail loud 零写入 |
| UT-S01-134 | tarball 清单含 cursor 模板 | 真实打包结果包含全部 cursor-plugin-template 资产，版本同源；缺失即预检失败 |
| UT-S01-135 | 冲突预检 | 目标 Skills 目录含非 OpenLogos 内容或 hooks 托管条目身份冲突时首个写入前 blocked，精确报告路径 |
| UT-S01-136 | 用户资产排除 | 用户 rules/skills/hooks 非托管条目与未知文件不进入写计划；成功输出含固定 guard 部分强度提示行 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S01-27 | `init --ai-tool cursor` 成功 | 配置、指令、Skills、subagent、hooks 托管条目原子落盘并读回；结果逐资产可审计 |
| ST-S01-28 | `init --ai-tool all` 与重复执行 | cursor 稳定包含；第二次收敛为 unchanged，既有宿主结果零漂移 |
| ST-S01-29 | 冲突/模板缺失失败 | 总事务回滚，hooks.json 零写入，无半初始化；用户资产前后哈希一致 |

### 自动化与证据要求

- UT 必须从真实模板目录或真实 `npm pack --json` 结果取证，不得用手写清单冒充制品覆盖。
- ST 使用隔离临时 HOME/workspace，并保存配置、托管资产、用户 `.cursor/**` 资产边界的前后哈希。
- 每个用例必须通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，至少包含 `test_id`、`scenario_id="S01"`、`status`、`duration_ms`、`evidence`；失败不得写 pass。

## Claude hook 项目根形态注册测试用例

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S01-137 | 注册形态 | init 写入的 PreToolUse command 为 `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/guard-check`，SessionStart command 含 `$CLAUDE_PROJECT_DIR`；matcher 与既有结构不变 |
| UT-S01-138 | 幂等与新旧迁移 | 已有新形态 → 重复执行零变化；只有旧相对路径条目 → 升级为新形态且不并存；新旧同时在场（历史异常态）→ 收敛为唯一新形态；用户自有 hooks 条目字节不变 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S01-30 | init 端到端注册 | 真实 `openlogos init --ai-tool claude-code` 后 settings.json 两 hook 均为 `$CLAUDE_PROJECT_DIR` 形态、guard-check bin 在盘；重复 init 后 settings.json 字节级零重复条目 |

### 自动化与证据要求

- 每个用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S01"`；失败不得写 pass。

## init 技术栈建议忽略与 guard 事后检查接线测试用例

> 覆盖场景 S01「S01 技术栈建议忽略与 .gitignore 托管区块时序」「S01 guard 事后检查 hook 注册与引擎部署时序」与「S01 Cursor 三件套原子初始化时序」中 `afterShellExecution` / 能力声明的改动；来源变更 guard-versioned-content-scope（决策 C04、C06、C11、C12、C14）。

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S01-139 | 技术栈探测与候选合并 | 只有 `package.json` → 候选为 `node_modules/`、`dist/`、`build/`、`coverage/`；只有 `requirements.txt` 或 `pyproject.toml` → `__pycache__/`、`.venv/`、`*.pyc`；只有 `Cargo.toml` → `target/`；Node + Python 同时存在 → 按 Node → Python 顺序合并且无重复；空目录 → 无候选、不提问 |
| UT-S01-140 | 已忽略条目不再建议（git 仓库） | 真实 git 仓库：`.gitignore` 含 `node_modules/`、`.git/info/exclude` 含 `dist/`、子目录无关规则 → 建议清单只剩 `build/`、`coverage/`；`*.pyc` 以样例路径 `openlogos-probe.pyc` 探测；判定调用为 `git check-ignore -q --no-index`；`dist/` 下已有被跟踪文件且未被忽略时条目保留并附「含 N 个已跟踪文件」 |
| UT-S01-141 | 非 git 仓库按 .gitignore 文本判定 | 无 `.git` 的目录，根 `.gitignore` 含 `node_modules`（无尾斜杠）与 `# dist/` 注释行 → `node_modules/` 视为已忽略，`dist/` 仍建议；输出含「当前目录不在 git 仓库中，guard 新判据不生效」 |
| UT-S01-142 | 接受写入、拒绝不写 | 注入交互回答「接受」（含直接回车）→ `logos.config.json` 的 `guard.unversioned` 等于建议清单且顺序一致，托管区块依次为说明注释、`logos/.openlogos-runtime/`、建议条目；回答「拒绝」→ 配置无 `guard.unversioned` 字段，区块只含运行时目录条目，输出提示可用 `openlogos ignore add` 添加 |
| UT-S01-143 | 运行时目录条目直接写入与区块边界 | ① 无 `.gitignore` → 新建仅含托管区块的文件；② 已有用户内容（CRLF 行尾）→ 区块追加在末尾且前置一个空行，区块使用 CRLF，区块外字节不变；③ 全部候选已被忽略 → 不提问、区块仍写 `logos/.openlogos-runtime/` 并输出告知行；④ `.gitignore` 含两个起始标记或有起无止 → exit 1，项目内零写入（无 `logos/`、`.gitignore` 字节不变）；区块内不含 `logos/.openlogos-guard` |
| UT-S01-144 | 非交互默认不写建议条目 | stdin 非 TTY、传 `--locale zh`：不提问、配置无 `guard.unversioned`、区块只含运行时目录条目；stdout 含建议清单与可直接执行的 `openlogos ignore add node_modules/ dist/ build/ coverage/`（含通配条目时加引号，如 `'*.pyc'`）；init 退出码 0 |
| UT-S01-145 | Claude 事后检查 hook 注册幂等 | init 后 `.claude/openlogos/bin/guard-post-check.cjs` 与随包字节一致；settings.json 中 PostToolUse matcher 为 `Bash\|PowerShell\|BashOutput\|TaskOutput\|KillShell\|TaskStop`、PostToolUseFailure matcher 为 `Bash\|PowerShell`、Stop 无 matcher，command 均为 `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check`（Stop 附 `--stop`）；预置用户自有 PostToolUse / Stop 条目字节与顺序不变；预置 matcher 与当前版本不一致（多出或缺少工具名）的托管条目被就地校正而非新增；重复执行零变化；无 SessionEnd 条目；PreToolUse / SessionStart 条目不变 |
| UT-S01-146 | Cursor 新增 afterShellExecution 与能力声明更正 | `CURSOR_HOOK_EVENTS` 含 `afterShellExecution`；模板 `plugin-cursor/hooks/hooks.json` 事件集合与之相等；init 后 `.cursor/hooks.json` 含 `afterShellExecution` 托管条目（command `node .cursor/hooks/openlogos-runtime.cjs shell-after`）且用户条目不变；`.cursor/hooks/openlogos-guard-post.cjs` 与 `plugin/bin/guard-post-check.cjs` 字节一致；成功输出的能力提示行与托管指令文案均不含「完整 preToolUse 硬拦」/ `Full pre-edit blocking` 一类表述，并说明文件编辑为 `afterFileEdit` 事后报告 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S01-31 | 交互 init：接受、拒绝与已忽略不再建议 | 真实 git 仓库 + `package.json` + 已含 `node_modules/` 的 `.gitignore`，伪 TTY 驱动真实 `openlogos init`：问题只列出 `dist/`、`build/`、`coverage/`；接受后 `git check-ignore` 对三者与 `logos/.openlogos-runtime/x` 均返回已忽略，区块外字节不变；另一份同构夹具回答拒绝，配置无 `guard.unversioned`、区块只含运行时目录条目 |
| ST-S01-32 | 非交互 init 输出提示命令 | 无 TTY 执行真实 `openlogos init --locale zh --ai-tool claude-code`（Node + Python 夹具）：退出码 0；未写建议条目；stdout 的提示命令原样执行（夹具内以人工确认后的同一命令模拟）后，托管区块与配置结果等于交互接受的结果 |
| ST-S01-33 | init 端到端事后检查接线 | 真实 `openlogos init --ai-tool all`：Claude settings.json 含三条托管 hook 且引擎在盘；`.cursor/hooks.json` 含四个托管事件；再次 `init --ai-tool all` 后 settings.json、hooks.json、两份引擎副本字节零变化；用户自有 hooks 条目前后哈希一致 |

### 自动化与证据要求

- 涉及 git 判定的用例使用真实 `git` 创建一次性仓库，不得以手写结果替代 `git check-ignore`；非 git 用例须断言夹具目录确实不在任何 git 工作树内。
- 交互用例通过伪 TTY 或注入问答函数驱动真实 init 流程；非交互用例必须在 stdin 非 TTY 条件下运行并断言该条件。
- 夹具一律在一次性隔离目录内构造，运行前后本仓项目根字节快照相等。
- 每个用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，至少包含 `test_id`、`scenario_id="S01"`、`status`、`duration_ms`、`evidence`；失败不得写 pass。

### 覆盖度校验

- [x] 接受 / 拒绝：UT-S01-142、ST-S01-31。
- [x] 已忽略不再建议：UT-S01-140、UT-S01-141、ST-S01-31。
- [x] 运行时条目直接写入与区块边界：UT-S01-143、ST-S01-31。
- [x] 非交互默认：UT-S01-144、ST-S01-32。
- [x] Claude PostToolUse / PostToolUseFailure / Stop 注册与引擎部署：UT-S01-145、ST-S01-33。
- [x] Cursor `afterShellExecution` 与能力声明更正：UT-S01-146、ST-S01-33。

## Claude hook 托管识别封闭表与 Git Bash 前提提示测试用例（fix-claude-hook-windows-powershell-fallback）

> 覆盖场景 S01「S01 Claude hook 托管识别封闭表与 Git Bash 前提提示时序」（Step 1～10、EX-HB-S01-1～5）；功能规格 §2.105.2～§2.105.5；`spec/pretooluse-guard.md`「hook 注册形态（规范性）」。

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S01-147 | init 写入的注册形态 | init 后 settings.json：PostToolUse / PostToolUseFailure 为 `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check`、Stop 附 `--stop`，三条均不含裸 `$CLAUDE_PROJECT_DIR`；PreToolUse 为 `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/guard-check`、SessionStart 为 `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/openlogos-phase`，与本变更前逐字相同；PreToolUse / SessionStart 命令不以 `node` 开头、不是以 `"` 开头并以 `"` 结尾的单个字符串；五条托管条目都只含 `type` 与 `command` 两个字段 |
| UT-S01-148 | 封闭表识别与分组判定 | 预置 settings.json：① PreToolUse 用户分组（matcher `Edit`）含 `node audit.cjs "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-check"` 与逐字相同的现行 guard-check 命令；② SessionStart 含 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`（项目中没有 launcher 文件）；③ PostToolUse 含历史 `"$CLAUDE_PROJECT_DIR/…"` 形态与历史 exec 形态（`args` 中路径用 `\`）各一条；④ 带 `timeout` 字段的托管命令；⑤ PostToolUse 用户分组含 `node audit.cjs ".claude/openlogos/bin/guard-post-check.cjs"`。init 后：①②④⑤ 字节与相对顺序不变（EX-HB-S01-1、EX-HB-S01-2）；标准 PreToolUse 分组（完整 matcher）与 OpenLogos SessionStart 托管条目各存在且唯一；③ 收敛为一条现行形态、`args` 被移除、位置为第一条所在位置；再次 init 零变化（EX-HB-S01-5） |
| UT-S01-149 | Git Bash 前提检查（纯函数） | 注入 `platform`、`env`、`exists`、`runGit`：`platform='darwin'` → 不检查、无警告；win32 下 `CLAUDE_CODE_GIT_BASH_PATH` 指向存在的 `bash.exe`（或 `BASH.EXE`、`sh.exe`）→ 命中；`CLAUDE_CODE_GIT_BASH_PATH` 指向现存的 `git.exe`、`runGit` 返回 MinGit 安装根且 `bin\bash.exe` 不存在、`%ProgramFiles%\Git\bin\bash.exe` 不存在 → 该项不命中、继续探测，最终输出含 MinGit 安装根与 winget 命令的警告；`runGit` 返回 `C:/Users/admin/Documents/Codex/Git/mingw64/libexec/git-core\n` 且 `bin\bash.exe` 不存在 → 未命中并记下安装根 `C:\Users\admin\Documents\Codex\Git`；`mingw32`、`clangarm64` 后缀同理；`%ProgramFiles%\Git\bin\bash.exe` 存在 → 命中；`runGit` 抛错、超时、返回非 0 或输出无已知后缀 → 该项未命中并继续（EX-HB-S01-4）；win32 下 git 以 shell 方式调用（断言调用选项）。三项都未命中时，警告文本含「依赖 Git Bash」、`winget install --id Git.Git -e`、`https://git-scm.com/download/win`、`CLAUDE_CODE_GIT_BASH_PATH` 与开新会话提示；有安装根时另含该路径与 MinGit 提示（EX-HB-S01-3）；英文 locale 输出等价英文 |

### 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S01-34 | init 端到端 | 真实 `openlogos init --ai-tool claude-code` 后五条托管条目为 §2.105.2 现行形态；在 bash 下执行注册的 PostToolUse 命令（`CLAUDE_PROJECT_DIR` 指向项目根），引擎退出码与直接以 node 调用引擎一致；非 Windows 上 stderr 不含 Git Bash 前提警告（Windows 上真实 CLI 的警告输出由 ST-S08-45 在 windows-latest 覆盖）；重复 init 后 settings.json 字节零变化 |

### 自动化与证据要求

- 每个用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S01"`；失败不得写 pass。

## 主链路用例

> 主链路用例是「坏了就等于产品不可用」的核心流程用例（功能规格 §2.109.3）。分层验收开启时，每次提案级验收都执行它们，且不允许偶发。只读取下面的列表项；增删须经提案（enable-layered-verify 首次给出）。

- ST-S01-01 — 全新项目初始化
- ST-S01-02 — 项目已初始化时的处理

## Claude hook 宿主等价行测试用例（fix-hook-skill-vitest-e2big）

> 覆盖功能规格 §2.105.4「宿主等价行」、`spec/pretooluse-guard.md`「hook 注册形态（规范性）」；场景 S01 EX-HB-S01-2。用例在 `mktemp -d` 一次性项目中执行，测试代码写入 OpenLogos reporter，`scenario_id="S01"`。

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S01-150 | 封闭表识别宿主等价行 | 预置 settings.json 的 SessionStart，分六臂执行 init：① 只有 launcher 行，且 `.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是存在的普通文件 → SessionStart 字节不变，没有追加 OpenLogos 标准分组；② launcher 行与文件都在，另有一个只含 OpenLogos 现行行的无 matcher 分组（排在 launcher 之前）与一条历史相对路径行 → 收敛为只剩 launcher 一条托管条目，launcher 字节与位置不变，现行行与历史行被删除，因此变空的分组整组删除；③ 只有 launcher 行，launcher 文件不存在 → launcher 行字节不变，OpenLogos 标准分组被追加且唯一；④ launcher 路径是目录而不是普通文件 → 同 ③；⑤ launcher 行带 `timeout` 字段（文件存在）→ 按用户条目处理，同 ③；⑥ launcher 行位于带 matcher 的分组（文件存在）→ 按用户条目处理，同 ③。每臂再次 init 零变化；PreToolUse、PostToolUse、PostToolUseFailure、Stop 的结果与各臂无关 |

### 自动化与证据要求

- 每个用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S01"`；失败不得写 pass。
- launcher 文件只需在场（内容任意），不执行。

## S01 两端初始化及共享技能（antigravity-pi-adapters）

| 用例 ID | 用例名称 | 前置条件 | 操作步骤 | 预期结果 | 需求追溯 |
|---|---|---|---|---|---|
| UT-S01-151 | 工具解析和菜单兼容 | 准备原注册表顺序和菜单基线 | 逐一解析 antigravity、pi、all、重复数组、other、未知字符串和菜单 1～11 | 旧工具语义与编号不变，10 和 11 分别选择新两端。all 在 workbuddy 后依次包含两端且不含 other。数组首次顺序稳定，未知项报错 | AC-AP-01 |
| UT-S01-152 | 共享目标计划及制品预检 | 构造共用技能及两个入口的完整制品副本 | 规划单选、双选、含 Codex 的组合，再删去技能依赖或破坏入口摘要 | 共用目标按路径只出现一次。单端不规划另一端入口。制品缺失和摘要错误在任何写入前失败，不回退到源码 | AC-AP-01、AC-AP-02 |
| ST-S01-151 | 新建与追加选择 | 准备独立空目录、含空格根目录及一份仅配置历史工具的项目 | 分别以 init 选择两端、all，在单端项目重跑 init 追加另一端并再次追加相同端。检查配置、区块及入口 | 两种单选初始只部署对应入口，追加后两端并存。只有一个托管区块，每个技能一个有效 SKILL.md。旧项目未选新端时不产生新入口。提示首次信任，不显示守卫已生效 | AC-AP-01、AC-AP-04 |

在每个用例独立的临时项目中执行，ST 使用构建后的 CLI 或实际部署到夹具的入口。固定输入和时钟，不连接账号或改动真实用户配置。每条用例通过 OpenLogos reporter 按表内编号写入 `logos/resources/verify/test-results.jsonl`，断言失败必须记为失败，结束后清理夹具。

## S01 多宿主 --ai-tool 一次性配置与 sync 幂等（host-guard-status-and-multi-host）

针对 Team 需求 #43 目标 2，新增 `cli/test/s01-multi-host-cli.test.ts`（写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S01"`）。

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S01-153 | `parseAiToolList` 支持逗号分隔、重复传参、去重保序与非法值 fail-closed | Team #43、C03 | 直接调用 `parseAiToolList` | 传入单值 `'antigravity'`、逗号串 `'claude-code,antigravity,pi'`、数组 `['claude-code', 'antigravity,pi', 'antigravity']`、含非法值 `'antigravity,unknown-tool'` 与空串 | 合法输入返回去重保序的 `AiTool[]`；含任一非法项或空输入返回 `null`（绝不静默丢弃） |
| ST-S01-152 | 真实 CLI `init` / `adopt` 一次性配置多宿主并执行 `openlogos sync` 保持守卫资产完整幂等 | Team #43、C03 | 分别准备空目录与存量项目目录，隔离 `HOME`/`USERPROFILE` 与 Codex 个人同步 | 1. 空目录执行 `openlogos init demo --locale zh --ai-tool claude-code,antigravity,pi` 并重复执行两次 `openlogos sync`；2. 存量目录执行 `openlogos adopt --locale zh --ai-tool antigravity --ai-tool pi` 并执行 `openlogos sync`；3. 传入 `--ai-tool antigravity,bad-tool` 验证拒绝 | `logos/logos.config.json` 持久化 `aiTool` 数组；`.agents/hooks.json`、`.agents/openlogos/antigravity.cjs`、`.pi/extensions/openlogos.ts`、`AGENTS.md`（及多宿主含 `claude-code` 时的 `CLAUDE.md`）均完整落盘且两次 `sync` 字节一致；非法工具非零退出且不写配置 |
