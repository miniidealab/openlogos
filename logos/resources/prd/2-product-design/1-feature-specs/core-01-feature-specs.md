# core-01-feature-specs

## 一、核心能力列表

1. 初始化 OpenLogos 项目（全新项目）。
2. 已有项目接入 OpenLogos（`adopt`，执行完整基础设施初始化，只跳过 Initial 文档门禁，完成后直接进入首个 change）。
3. 同步 AI 工具资产与资源索引。
4. 查看阶段进度与下一步建议。
5. 创建、合并、归档变更提案。
6. 执行 verify 与 smoke。
7. 切换 launched 生命周期。
8. 管理模块注册表。
9. 解析 SQL 注释与输出 JSON。
10. 预执行 verify 的回归与增量测试，并输出机器可读预跑状态。
11. 标准化 verify / smoke 沙箱执行策略，降低测试命令误写工作区风险。
12. 初始化 / 接入时生成 Reference 默认分类目录。
13. 标记部署完成（`deploy-done`，受控写入 `DEPLOY_DONE` marker）。
14. 查看与解析 flow 编排（`flow show`，加载内置模板、解析项目 overlay、查看 raw / resolved flow，支持 `--format json`）。
15. 实时观测派生研发状态（`watch`，轮询 `collectStatusData` 派生数据、初始快照 + 仅变化时流式输出，只读）。
16. next 自动跳过可跳人类确认点（`next --auto`，skip-gate，最小 A 方案 + `GATE_AUTO_PASSED` 审计留痕）。
17. 收尾 M2 三个轻量预留项（`flow` 编排）：loop 退出 gate 的 `skippable` 可经 overlay 覆盖、fan-out 聚合阈值 `coverage_threshold`、loop 内 fan-out 收敛语义为整组收敛。
18. 把 `cmd:` 谓词放开到 launched 的 `verify` / `deploy` / `smoke` 三个 gate，支持外部命令/CI，保持 per-field、budget 与不写 marker 约束。
19. 存量项目逆向建种子基线（`brownfield-adopter`）：**仅由用户/宿主显式选择**的 eager seed 加速器；产出带 `## 逆向基线来源`、`verified:false` 的 system-map/场景候选，经 journal 事务提交。它不是 adopt 后默认步骤，不替代正式规格闭包；未终结 journal 无法恢复时仍是资源读取硬错误。
20. feature 功能分组层（`add-feature-model`）：在 module 与 scenario 之间引入可选 feature 分组，含 counter/index/list/backfill 与存量兼容。
21. 按触达目标形成规格闭包（S39）：proposal 持久化 `touched_scenario_ids + targets[]`，已有目标 MODIFY、缺失目标 CREATE、不适用 SKIP、未决 AMBIGUOUS；一目标一 task/一最终态 delta，不要求独立基线或 JIT 确认。

## 二、规格边界
### 2.1 CLI 交互
- 所有命令必须支持明确的成功与失败输出。
- `--format json` 结果必须稳定可解析。

### 2.2 AI 资产
- `AGENTS.md`、`CLAUDE.md`、Skills 和插件模板必须由 `sync`/`init`/`launch` 维护。
- OpenLogos 官方方法论技能与项目 / 产品 / 仓库专属技能必须使用可区分的命名空间或目录边界。
- OpenLogos 托管资产只能刷新 OpenLogos 自身拥有的内容；用户在托管范围外维护的项目技能、项目插件、项目指令和自定义 hook 不得被整合进 OpenLogos 官方命名空间。
- 兼容历史 `.codex-plugin` 与 `.agents/skills` 项目时，CLI 可以保留旧资产或迁移 OpenLogos 自有资产，但不得把未知项目技能重命名为 `openlogos:<skill>`。

### 2.2b Skill 命名空间与目录边界

#### Codex
- 推荐结构为 repo marketplace + 多插件目录：`.agents/plugins/marketplace.json` 注册 `openlogos` 插件，OpenLogos 方法论技能位于该插件自己的 `skills/` 内。
- `openlogos` 插件命名空间只承载 OpenLogos 官方方法论技能，例如 `openlogos:prd-writer`、`openlogos:change-writer`、`openlogos:code-implementor`。
- 项目专属技能必须使用项目自己的插件命名空间，例如 `adcn:release-guard`，或作为明确的 repo-scoped local skill 暴露；不得进入 OpenLogos 插件后形成 `openlogos:release-guard`。
- `openlogos init/sync --ai-tool codex` 必须能兼容历史 `.codex-plugin/` 与 `.agents/skills/` 布局：对 OpenLogos 自有技能可迁移或刷新，对未知项目技能只保留和诊断，不吸收、不改名。

#### Claude Code
- OpenLogos 官方 Claude 插件只承载 OpenLogos 方法论技能和 OpenLogos hook / guard。
- 项目专属技能推荐放在 `.claude/skills/<skill>/SKILL.md`，或打包成项目独立 Claude 插件。
- 项目独立 Claude 插件必须使用项目命名空间；不得把项目专属技能放入 OpenLogos 插件的 `plugin/skills` 后使其表现为 `/openlogos:*`。
- `CLAUDE.md` 的 Active Skills / 插件说明必须把 OpenLogos 方法论技能与项目专属技能分组描述，避免 AI 把项目规则误判为 OpenLogos 通用规则。

#### 生成与同步策略
- `init` 首次生成时创建 OpenLogos 官方资产边界，不覆盖已有项目专属技能。
- `sync` 刷新时只替换 OpenLogos managed block 和 OpenLogos 托管插件资产。
- `launch` 更新 launched 规则时不得改变项目专属技能所属命名空间。
- 对无法判断归属的 skill，CLI 必须保守处理为项目专属资产，并输出诊断或保留说明。

### 2.2c 兼容与迁移策略
- 已存在 `.codex-plugin/` 的项目继续可用；新版本同步时应优先生成 repo marketplace 结构，并保留历史入口作为兼容兜底或迁移来源。
- 已存在 `.agents/skills/<name>/SKILL.md` 的项目中，OpenLogos 只能刷新与官方技能名完全匹配且处于 OpenLogos 托管范围内的文件；其它 skill 视为项目资产。
- 生成的 `AGENTS.md` / `CLAUDE.md` 必须包含命名空间边界说明：OpenLogos 技能用于方法论流程，项目技能用于当前仓库规则，两者冲突时按更具体的项目规则处理，但不得改变 OpenLogos 流程门禁。
- 对多 AI 工具项目，Codex、Claude Code、OpenCode、Cursor 看到的 OpenLogos 方法论规则应一致，但各宿主的项目专属技能目录按宿主约定保留。

### 2.3 变更管理
- 活跃 guard 存在时，新变更必须被阻止。
- merge 前必须先有 proposal 和 tasks。

### 2.4 资源索引
- 新文档与关键文档必须通过 `resource_index` 可发现。

### 2.5 提案级部署决策
- `proposal.md` 的 `## 部署影响` 是每个提案的部署决策入口，必须明确是否需要部署、是否需要 smoke、部署原因、影响环境、数据迁移与回滚要求。
- `tasks.md` 的 `[deploy]` section 是部署执行任务入口，只能在提案声明需要部署时存在。
- `openlogos status`、`openlogos next` 和 RunLogos 面板必须优先使用提案级部署决策；模块级 `deployment_required` / `smoke_required` 只作为缺少提案级决策时的兼容默认值。
- `openlogos status --format json` 必须额外输出 `deployment_progress` 与 `deployment_document`，其中 `deployment_progress` 仅统计当前提案 `tasks.md` 的 `[deploy]` section，`deployment_document` 必须指向当前提案 `tasks.md`。
- `deployment_progress` 建议结构为 `{ checked, total, percent, status, label }`，其中 `status` 取值为 `pending` / `done` / `empty` / `unavailable`。
- `deployment_document` 建议结构为 `{ path, name, exists }`，并保留 `path` 便于降级诊断。
- 文档-only、规格-only、索引修正类提案若声明无需部署，verify PASS 后必须直接建议 archive，不展示部署执行按钮或 smoke 按钮。
- 代码运行时、打包产物、发布脚本、插件模板或官网构建受影响的提案若声明需要部署，verify PASS 后必须进入部署授权流程。
- 当 `proposal.md` 与 `tasks.md` 冲突时，CLI 必须在 status / next 中给出警告，并阻止“无需人工确认的自动部署”。
- 冲突状态必须通过 `deployment_decision_conflict=true` 显式暴露，作为 CLI 和 RunLogos 的阻断信号；冲突未修正前不得展示 deploy、smoke 或 archive 作为主动作。

### 2.5a plan gate 待消费态与任务执行进度分层

`ready-to-delta` 是 proposal/tasks 已完成后的 plan 出口等待态，不是任务规划失败态。CLI、AI driver 与 RunLogos 面板必须把以下三类状态分开展示和消费：

1. **计划资料状态**：`proposal.md` 是否脱模板、`tasks.md` 是否脱模板、是否存在结构化 section。该状态决定 plan 是否 ready。
2. **plan gate 状态**：`proposal_step=ready-to-delta` 且 `PLAN_APPROVED` 不存在时，表示 plan gate 待人工批准或由 `next --auto` 消费。
3. **任务执行进度**：`tasks.md` 中 `[delta]` / `[deploy]` checkbox 的完成数，只表示后续执行进度；例如 `0/8` 是“8 个 delta 尚未写”，不是“任务规划 0% 完成”。

展示规则：

- 半自动模式下，`ready-to-delta` 应显示为“方案已完成，等待批准后写 delta”。
- 全自动模式下，driver 看到 `ready-to-delta` 后应调用或消费 `next --auto` 的 `plan-exit` 结果；若同次响应返回 `gate_auto_passed=true` 与 `next_node.id=="write-delta"`，应继续派发 `delta-writing`，不得停在 plan gate。
- 若 `proposal.md` 或 `tasks.md` 仍为模板，才可展示为“任务规划未完成”；该状态必须由模板识别字段或 `proposal_step=writing` 支撑，不得由 checkbox 统计推导。
- `tasks_execution_done < tasks_execution_total` 只影响 delta/deploy 执行清单，不得把 `plan_ready=true` 回退为失败。

### 2.6 bootstrap: adopted 行为约束

- `adopt` 命令生成的 `logos-project.yaml` 中，模块 `bootstrap` 为 `adopted`、`lifecycle` 直接为 `launched`。
- `bootstrap: adopted` 表示完整基础设施已初始化、Initial 文档完整性被接入流程豁免；**不表示必须先逆向建立全库 seed**。后续由普通 change 按触达场景形成规格闭包。
- adopted 模块不要求 Phase 1、Phase 2 和 Phase 3-0 目录预先齐全；status 仍可显示 Initial 豁免，但该展示不得被解释为永久跳过本次 change 实际适用的场景/API/DB/测试目标。
- adopt 可继续写兼容枚举 `baseline_seed_state: required`，但 CLI/driver 不得仅因 `required|partial` 自动派发 `brownfield-adopter`。用户/宿主显式选择 eager seed 时才运行 S33；恢复门确认无未终结 journal 或已成功恢复后，三态都允许直接创建 change。
- 无活跃提案且恢复门通过时，next 的 `required`、安全 `partial`、`seeded` 主动作均为 `openlogos change <slug>`；seed 状态/coverage 只作旁路机器信息。安全 partial 指 open run/未提交 staging；未终结 `prepared|committing` journal 必须先恢复，失败硬报 `baseline_commit_in_progress`，禁止读取半新 resources/index。
- `launch` 对 adopted+launched 模块的 Initial 文档门禁豁免保持；历史 `bootstrap: skipped` 按 adopted 兼容读取，新项目只写 adopted。
- provenance 继续由文档 `## 逆向基线来源` 承载，缺章节的旧文档保守标 `unknown|legacy-unclassified`；S39 不写 `verified:true`/confirmed_*，不产 JIT advisory 或 baseline warning。

### 2.7 verify 预执行模型

- `openlogos verify` 必须在读取 JSONL 前处理 verify 预执行配置。
- 旧字段 `verify.pre_run_command` 保持兼容：配置后按单阶段全量测试执行。
- 新字段 `verify.regression_command` 与 `verify.incremental_command` 用于两阶段模型：回归测试先执行，增量测试后执行。
- 两阶段结果必须可合并，最终验收仍只读取一个逻辑结果集合；重复用例 ID 以最后一次结果生效。
- `verify.result_path` 表示最终合并结果路径；`verify.regression_result_path` 和 `verify.incremental_result_path` 可用于阶段化结果文件，避免第二阶段 reporter 清空第一阶段结果。
- 若配置 `verify.sandbox_mode` 且存在预跑命令，预跑命令必须通过统一沙箱执行器运行。
- 未配置任何预跑命令时，verify 仍保持兼容可执行，但覆盖不足时必须输出清晰诊断和修复建议。
- **预跑命令失败进入门禁**（verify-smoke-guard-fixes-0-15-20，决策 C01）：单阶段 `pre_run_command`，或两阶段中任一段命令，以非零状态退出时，本次 verify 门禁一律 FAIL（判据与原因优先级见 §2.75.1）。不再输出「Continuing verify with existing results.」之类继续沿用旧结果的提示——命令异常退出后，结果文件可能是运行器回滚出的上一份完好账本，也可能恰好完整全通过，两者都不能证明本次测试跑通。账本一致性、未覆盖等既有诊断照常计算与输出，不因预跑失败被隐藏。
- **预跑命令输出尾部**（决策 C02）：仅 `--format json` 时截获每段预跑命令的 stdout / stderr，在 `pre_run.commands[]` 对应条目给出 `stdout_tail` / `stderr_tail`：各取末尾最多 80 行且不超过 8 KiB（先按行截取再按字节截断，截断落在完整 UTF-8 字符边界），去除 ANSI 控制序列，不做内容脱敏。截获不得因输出量大而提前终止子进程，不得改变子进程退出码；沙箱执行与非沙箱执行同一口径。文本模式保持把输出实时打到终端，不截获。`acceptance-report.md` 只记录失败阶段与退出码，**不写入**任何命令输出内容（报告会进 git，测试输出可能含任意内容）。

### 2.8 init / sync / adopt 预跑配置补齐
- `openlogos init` 与 `openlogos adopt` 应识别常见测试栈并写入合理的 verify 预跑配置。
- Node 项目优先读取 `package.json` 的 `test` 脚本；若检测到 Vitest/Jest，可建议或写入 `npm test` / `npx vitest run` / `npx jest`。
- Python 项目优先识别 pytest，Go 项目使用 `go test ./...`，Rust 项目使用 `cargo test`。
- `openlogos sync` 应对旧项目补齐缺失的 verify 预跑配置；无法推断时输出 TODO，不应静默跳过。
- 自动补齐不得覆盖用户已有的 `pre_run_command`、`regression_command` 或 `incremental_command`。
- `init` / `adopt` / `sync` 可补齐推荐的 `verify.sandbox_mode=auto`、`verify.sandbox_root` 与 `verify.sandbox_deny_workspace_write=true`，但不得覆盖用户已有沙箱配置。

### 2.9 verify / smoke 沙箱执行策略
- `openlogos verify` 与 `openlogos smoke` 必须支持沙箱执行策略，配置入口位于 `logos.config.json` 的 `verify` 与 `smoke` 节点。
- 新增配置字段：
  - `sandbox_mode`: `"off"` / `"auto"` / `"always"`
  - `sandbox_root`: 沙箱工作根目录，默认建议 `/private/tmp`
  - `sandbox_deny_workspace_write`: 是否禁止命令写入仓库工作区，默认建议 `true`
- 未配置 `sandbox_mode` 的历史项目按 `"off"` 处理，保持兼容。
- `auto` 模式优先启用沙箱；若环境不支持隔离，可降级执行，但必须在文本和 JSON 输出中告警。
- `always` 模式必须强制隔离；无法创建沙箱、无法回收结果文件或检测到非白名单工作区写入时，命令必须失败。
- 沙箱执行结束后，CLI 只允许回收配置声明的结果文件：
  - verify: `result_path`、`regression_result_path`、`incremental_result_path`
  - smoke: `result_path`
- **白名单回收采用定点采集，不依赖快照 diff（fix-sandbox-node-modules-write-audit）**：copy-back 对白名单声明的每个路径在沙箱副本内定点检查（存在即拷回原 workspace），不再以「变更检测 diff ∩ 白名单」为回收前提。因此白名单路径即使位于任何审计豁免目录（如 `node_modules/**`）之下也照常回收——**白名单回收优先于豁免**，「豁免路径从不回收」仅指白名单之外的豁免路径；快照跳过与结果回收互不影响，不得出现结果文件静默丢失。
- 沙箱诊断必须进入 JSON 输出，供 RunLogos / CI 判断是否展示降级告警或失败原因。
- **symlink 隔离与运行期写保护不变量（fix-sandbox-node-modules-write-audit，先于依赖目录豁免生效）**：
  - **复制时拓扑（启动前）**：workspace 复制进沙箱时必须保持 symlink 的原始目标字面量（等价 `verbatimSymlinks` 语义），禁止把相对链接改写为指向原 workspace 的绝对路径（Node `cpSync` 默认行为会如此改写，实测穿透写入直接落在原 workspace）。复制完成后必须执行 realpath containment 校验：沙箱 workspace 内可达的每个 symlink，其解析目标必须仍位于沙箱 workspace 内。存在逃逸链接时按「无法隔离」处理：`always` 模式命令失败；`auto` 模式降级为非隔离执行并告警。逃逸链接**不得进入依赖目录豁免**。
  - **运行期不可逃逸（核心不变量）**：沙箱命令执行期间，子进程经沙箱内任何路径——**包括运行期新建或改写（retarget）的 symlink**——都不得写入原 workspace。启动前的一次性静态扫描不满足本不变量（命令可在通过校验后新建逃逸链接再写入，命令后快照又跳过 `node_modules`，事后检查无法挽回已发生的写入），必须由**在写入发生前阻断**的可执行机制保证：沙箱执行器须通过 OS 级文件系统写保护运行子进程——macOS 以 `sandbox-exec` 等机制拒绝对原 workspace 子树的 `file-write*`，Linux 以 mount namespace 将原 workspace 只读绑定（`bwrap` / `unshare` 等价机制），或其他能达成同等「文件系统层无法写入原 workspace」效果的策略。
  - **能力分层（复用「无法启用写入保护」既有语义）**：运行期写保护机制在当前平台/环境不可用时，视为「无法启用写入保护」——`always` 模式命令必须失败并说明原因与修复建议；`auto` 模式可继续沙箱复制执行，但必须输出告警（`sandbox.status=warn`）并披露残留风险（运行期动态 symlink 逃逸不可阻断）。写保护在位时，运行期经任意链接写入原 workspace 的尝试在文件系统层被拒绝，原 workspace 保持字节不变。
- **依赖目录豁免（fix-sandbox-node-modules-write-audit）**：
  - 写入审计的保护目标是原 workspace 的规格与源码资产；沙箱副本内命中依赖目录匹配规则的路径视为沙箱内一次性依赖目录，**不参与**非白名单写入判定。典型来源：pnpm 11 将 `verifyDepsBeforeRun` 默认值改为 `install`，`pnpm <script>` 在沙箱副本内检测到依赖状态不一致后自动 install/repair，重写 `node_modules/.bin/*`。
  - **匹配规则（精确路径段边界）**：对沙箱内相对路径先做规范化并统一分隔符（Windows `\` 归一为 `/`），仅当至少一个**完整路径段严格等于** `node_modules` 时才命中豁免（如 `node_modules/.bin/x`、`packages/a/node_modules/y`）；**禁止**子串、前缀或后缀匹配——`src/node_modules-cache/**`、`vendor/my-node_modules/**`、`node_modules.txt` 等近似名称一律不豁免，仍按非白名单写入判定。
  - 该豁免为沙箱执行器**内置固定规则**，不是项目可配置白名单。语义上区分两个概念：**白名单** = 允许写入并定点回收到 workspace（仍仅含配置声明的结果文件）；**豁免** = 不参与写入审计；白名单优先于豁免（见上「白名单回收定点采集」）。不得开放项目级通用 allow-path 配置。
  - 基线快照与命令后快照的文件遍历**直接跳过**命中豁免规则的目录，豁免由跳过天然达成，同时消除大型 `node_modules` 的两次全量遍历开销；白名单结果文件的回收不受跳过影响（定点采集）。
  - **可观测性（信息级通道）**：JSON 输出的 `sandbox` 对象新增**可选字段 `infos: string[]`**（additive、向后兼容，`diagnostics` 语义保持「问题诊断」不变）。启用隔离且 `sandbox_deny_workspace_write=true` 且沙箱副本内存在命中豁免规则的目录时，向 `sandbox.infos` 追加一条固定信息级说明（依赖目录为沙箱内一次性目录，不参与写入审计，不会回收到工作区）。该说明**不得**写入 `sandbox.diagnostics`，**不得**被 verify 复制进 `pre_run.diagnostics`；文本输出以信息标识（`ℹ️`）渲染且全程只展示一次，不得使用 `⚠️`；`sandbox.status` 不因 infos 置 `warn` / `fail`。`spec/cli-json-output.md` 同步补充 `sandbox.infos` 字段定义。
  - **语义边界不变**：豁免规则之外的非白名单写入判定一字不改——`always` 仍失败、`auto` 仍告警；`sandbox_mode=off` 与未配置项目的历史行为不变。

### 2.7A verify 结果账本一致性硬门

`openlogos verify` 在读取 `verify.result_path` 后，必须先把 JSONL 结果归一化为一个可信的逻辑结果集合，再计算覆盖率、通过率、AC 追溯和 Gate。

规则如下：

1. **解析与去重**
   - JSONL 每行必须是对象；
   - 同一 `id` 多次出现时，最后一条合法记录生效；
   - 非法行不得被静默计入通过或覆盖，必须进入一致性诊断。
2. **schema 校验**
   - `id` 必须存在并可对应到 `logos/resources/test/**/*.md` 中的自动化 `UT-*` / `ST-*` 用例；
   - `[manual]` 用例不接受自动化 JSONL 结果；
   - `status` 只能为 `pass` / `fail` / `skip`；
   - `fail` 结果必须携带 `error`。
3. **skip 语义**
   - `skip` 表示该用例在本轮测试中被显式处理，但因当前环境、外部依赖、部署目标或平台能力限制未实际执行；
   - `skip` 计入 `executed_count`、`skipped_count` 和覆盖率分子；
   - `skip` 不计入 `failed_count`，不得单独触发 Gate FAIL；
   - 报告必须继续展示 `skipped_count` 与 `skipped_cases`，避免环境性跳过被隐藏。
4. **统计不变量**
   - `executed_count` 等于去重后的合法自动化结果数；
   - `passed_count + failed_count + skipped_count == executed_count`；
   - `executed_count <= defined_count`；
   - `pass_rate_pct` 按 `(passed_count + skipped_count) / executed_count` 计算；
   - 若 `failed_count == 0`，则 `passed_count + skipped_count == executed_count` 且 `pass_rate_pct == 100`。
5. **Gate 判据**
   - 只有 schema 合法、统计自洽、无失败、无未覆盖、checklist 完成、AC 追溯完成时才能 PASS；
   - 合法 skip 不阻塞 PASS；
   - 任一一致性错误都必须使 `gate.result="FAIL"`；
   - `gate.reason` 应优先返回 `result_ledger_inconsistent`，并通过结构化字段列出具体原因。

该硬门用于阻断被历史行、未定义 ID、非法 status 或 reporter 污染撑大的结果账本。RunLogos / CI 可继续信任 `openlogos verify` 的 Gate 作为权威结论，不需要复制内部统计逻辑。

### 2.10 Reference 默认分类目录
- `openlogos init` 与 `openlogos adopt` 创建标准目录结构时，必须保证 `logos/resources/reference/` 下存在以下子目录：`requirement/`、`todolist/`、`code/`、`image/`、`temp/`、`note/`。
- 每个 Reference 子目录必须写入 `.gitkeep`，保证空目录可以被版本控制保留。
- `init` 与 `adopt` 应复用同一套标准目录定义，避免新项目初始化与已有项目接入产生目录差异。
- `sync` 不负责回填 Reference 子目录；本能力限定在首次初始化或首次接入时生效。

### 2.11 deploy-done 受控落标命令

- `openlogos deploy-done` 是部署完成状态的唯一推荐落标入口，用于替代 AI 直接手写 `logos/changes/<slug>/DEPLOY_DONE`。
- 命令只标记“部署已完成”，不得执行实际部署动作；build、push、ssh、npm publish、Cloudflare deploy 等仍属于部署方案和人类确认点。
- 命令必须支持：
  - `openlogos deploy-done`
  - `openlogos deploy-done --env staging`
  - `openlogos deploy-done --env staging --ref <git revision>`（environment-registry：声明这次已完成部署的实际版本）
  - `openlogos deploy-done --format json`
- 命令成功前必须校验：
  - 当前目录存在 `logos/logos.config.json`
  - `logos/.openlogos-guard` 指向有效活跃提案
  - 活跃提案存在 `VERIFY_PASS` 且不存在 `VERIFY_FAIL`
  - 提案部署决策无冲突，且 `deployment_required=true`
  - `tasks.md` 存在 `[deploy]` section 且至少有一个部署任务
  - `logos/resources/verify/deployment-report.md` 已存在
  - （environment-registry）存在 `logos/environments.yaml` 时：登记表合法（否则 `ENV_REGISTRY_INVALID`）；必须传 `--env`（否则 `ENV_REQUIRED`）且能按 id / alias 解析（否则 `ENV_UNKNOWN`）
  - （environment-registry）传入 `--ref` 时可经 `git rev-parse <revision>^{commit}` 解析为 commit（否则 `ENV_REF_UNRESOLVED`）
- 命令成功后必须：
  - 将当前提案 `tasks.md` 的 `[deploy]` section 任务勾选为 `[x]`
  - 写入 `logos/changes/<slug>/DEPLOY_DONE`：内容为单行 JSON `{deploy_id, environment, ref, ref_source, recorded_at}`（格式见 `spec/environments.md` §4.1；未传 `--env` 时 `environment` 为 null，未传 `--ref` 时 `ref` 为 null、`ref_source` 为 `unknown`）；重跑时整体重写
  - 传入 `--env` 时向本机账本 `logos/.openlogos-runtime/deployments.jsonl` 追加一行 deploy 记录（`spec/environments.md` §5）；调用时 HEAD 只作为 `observed_head` 观察信息，不作为部署版本
  - 清理同一提案中旧的 `SMOKE_PASS` 和 `SMOKE_FAIL`
  - 根据 `smoke_required` 输出下一步：需要 smoke 时提示 `openlogos smoke --env <env>`，无需 smoke 时提示 `openlogos archive <slug>`
- 命令失败时不得产生部分状态更新；特别是不得只写 marker 而未勾选 `[deploy]` 任务。环境解析与 `--ref` 解析在任何写入之前完成，失败时不勾选、不写 marker、不写账本。
- 没有 `logos/environments.yaml` 的项目，命令输出与退出码与引入环境登记前逐字一致（`DEPLOY_DONE` 内容格式与账本是文件层面的新增）；有登记表时 JSON 输出新增 `deployment` 对象（见 `spec/cli-json-output.md`「deploy-done / smoke / status 环境字段」）。

#### 2.11.1 消费侧收口（`DEPLOY_DONE` 的唯一 writer 与全部读者）

`DEPLOY_DONE` 是「部署已完成」的**唯一权威事实**，`openlogos deploy-done` 是其**唯一 writer**。本小节把该事实的消费侧收口固化，杜绝「写者漏跑 → 读者不设防 → 缺口沉默扩散」的事故路径：

| 消费者 | 消费方式 | 缺 `DEPLOY_DONE` 时的行为 |
|---|---|---|
| `openlogos smoke` | 前置 fail-closed 校验（见 §2.67.1） | 拒绝执行、不写任何 smoke marker、提示 `openlogos deploy-done` |
| `openlogos archive` | 链条 fail-closed 校验（见 §2.67.2） | 需部署提案拒绝归档、不移动目录、不删 guard |
| `openlogos status` | 只读派生 + 矛盾对账投影（见 §2.67.3） | 停在 `ready-to-deploy`；有矛盾下游证据时挂 `state_inconsistency` |
| `openlogos next` | 只读派生 + 矛盾对账引导（见 §2.67.3） | 建议部署授权；有矛盾下游证据时显式给出补救命令 |

不变量：**任何消费者都不得写 `DEPLOY_DONE`**——不得 auto-heal、不得推断「既然 smoke 过了那部署一定完成了」而代写。消费者只能拒绝（fail-closed）或点名（对账投影）。

### 2.12 flow show 查看与解析 flow 编排
- `openlogos flow show` 是 flow 编排的只读查看入口；它**只读取与解析**，不写文件、不改派生状态，本切片也不接入 `status` / `next` 的派生（零行为变更）。
- **加载内置模板**：CLI 从**包内** `spec/flow/<lifecycle>.yaml` 读取内置 flow 模板。该路径复用 `cli/package.json` prepack 已打包的根 `spec/`，不新增打包资产，避免出现"内置模板双源头漂移"。加载器需兼容 dev / test / prepack 三种运行路径的解析。
- **解析 overlay**：若项目存在 `logos/flow/<lifecycle>.yaml`，按 `extends: builtin:<X>@vN` 引用基线，并以 `skip` / `add` / `modify` / `reorder` 四种操作做按 node id 的 strategic-merge：
  - `skip`：按 `target` node id 跳过节点。
  - `add`：在 `after` / `before` 指定 node id 处插入新节点。
  - `modify`：对 `target` node id 深合并 `set` 中给出的字段。
  - `reorder`：把 `target` node id 移动到 `after` / `before` 指定位置。
- **版本校验**：`extends` 的 `@vN` 表示内置模板内容版本。当 `@vN` 与内置模板不一致时，必须在 `warnings[]` 输出 `FLOW_VERSION_MISMATCH` 告警，提示 overlay 可能引用了已变更或删除的 node id；告警不阻断解析。
- **schema 校验**：加载与解析时执行基础 schema 校验（顶层结构、node 必填字段、overlay 操作合法性、target node id 存在性）。校验失败时输出 `FLOW_SCHEMA_INVALID` 并退出，不输出半成品 flow。
- **查看模式**：
  - 默认（无 `--resolved`）：展示内置 raw flow，不应用任何项目 overlay。
  - `--resolved`：展示基线 + overlay 合并后的生效流程。
  - `--lifecycle <initial|launched>`：指定查看的 flow；缺省时按当前项目状态推断。
- `--format json`：以通用 JSON envelope 输出机器可读结构，`command` 为 `"flow show"`；data schema 与错误 envelope 详见 `spec/cli-json-output.md`。
- 错误边界：内置模板或指定 lifecycle 缺失输出 `FLOW_NOT_FOUND`；项目未初始化输出 `PROJECT_NOT_INITIALIZED`。

### 2.13 watch 实时观测派生状态
- `openlogos watch` 是 `status` 的实时版：轮询 `collectStatusData`（与 `status` 同一派生数据源），把一次性快照变成实时流。它是**只读命令**，不写任何文件、不推进状态、不接入 `status` / `next` 的写副作用。
- **机器契约（须锁定）**：
  - **启动先输出一次初始快照**；之后**仅在派生状态变化时**输出。
  - **变化判定** = 相邻两次 `collectStatusData` 的 `data` 深比较（深相等则不输出）。
  - 每条输出携带递增**事件序号 `seq`** 与 `timestamp`；`data` 与 `openlogos status` 的 `data` 同构。
- **`--interval`**：轮询间隔，默认 2 秒（2000ms）。
- **`--module` 继承**：watch 继承 `--module` 过滤，派生与变化判定仅针对该模块，与 `openlogos status --module <id>` 的派生数据一致。
- **`--format`**：`--format json` 输出每条一行的 JSON 流（详见 `spec/cli-json-output.md` 的 watch 流契约）；文本模式按"初始快照 → 变化时重渲染"展示。
- **退出**：Ctrl-C / SIGINT 优雅退出，整个运行期间无任何写副作用。
- **错误边界**：项目未初始化输出 `PROJECT_NOT_INITIALIZED` 并以非零退出码退出，不进入轮询循环。

### 2.14 next --auto 自动跳过可跳人类确认点（skip-gate）
- **半 / 全自动两档语义**：
  - **半自动（无 `--auto`）= 手动 / 默认**：所有人类确认点（4 道可跳门 + `verify` / `smoke` / `archive` / `git push` 红线步骤）行为**完全不变**，逐一人工确认。
  - **全自动（`--auto`）= 无人值守 = standing run-scoped 授权**：用户选 `--auto` 即**一次性授权该提案全链路自动跑到底**——同时放行（a）4 道可跳 flow 门，与（b）代码**已绿之后**的 4 样「盖章 / 发布」红线步骤 `verify` / `smoke` / `archive` / `git push`。
- **skip-gate（可跳 flow 门）部分**：`openlogos next --auto` 在 `next` 的派生基础上引入 **auto 模式**（skip-human-gate）：仅作用于 `next` 现有人类停顿点对应的 launched flow gate，引擎仍只派生"此 gate 可跳 + 当前 auto → 视为通过"，是否进入 auto 由宿主决定（A 架构）。
- **gate 范围（对照 `spec/flow/launched.yaml`）**：
  - **plan 出口 gate（`human`, `skippable:true`）→ 对应 `ready-to-delta`（gate_id `plan-exit`）**：auto 下放行（仅审计、不推进状态）。
  - **spec 出口 gate（`human`, `skippable:true`）→ 对应 `ready-to-merge`（gate_id `spec-exit`，由原 propose 出口改）**：auto 下放行。
  - **slice 出口 gate（`human`, `skippable:true`）→ 对应 `ready-to-implement`（gate_id `slice-exit`，批准 merge 后由 slice-planner 划定的 `[code]` 切片）**：auto 下放行（仅审计、不推进状态——切片划定后仍需宿主逐片实现）。
  - **deliver 入口 gate（`human`, `position:entry`, `skippable:true`）→ 对应 `ready-to-deploy`（gate_id `deliver-entry`）**：auto 下**放行**（部署目标可能是测试环境而非生产；放行依据 = 本次响应 `gate_auto_passed=true`，历史审计行不构成授权）。
  - **`gate:implement:loop-exhausted`（默认 `skippable:false`）**：达上限退出门，auto 下**仍卡住**（守住未收敛大功能；除非 overlay 覆盖 `exhausted_gate.skippable`）。**这是任何模式（含 `--auto`）都不放行的硬红线**——绝不自动发布未通过测试的代码。
  - **`smoke` 节点无对应 gate**：`ready-to-smoke` 不在 skip-gate 机制内，但在全自动 standing 授权的盖章/发布放行范围内（见下「绿后盖章/发布红线」）。
- **绿后盖章/发布红线（`verify` / `smoke` / `archive` / `git push`）的 `--auto` 自动执行**：这 4 样**均无对应可跳 flow gate**、不经 `gate_id` 走 skip-gate，而是由全自动 `--auto` 的 **standing run-scoped 授权**放行。前提**均为代码已通过 `verify`**（全自动发布的是已验证成果）。
  - `verify` / `smoke` / `archive`：由 AI 宿主在 `--auto` 授权下亲自调用对应 `openlogos` 命令，约束它们的是「生成进 AGENTS.md / CLAUDE.md 的指令文本」——指令文本新增 `--auto` 例外授权后，宿主知道自己处于全自动即自行运行。
  - `git push`：**无需任何 marker / guard 改动**——`plugin/bin/guard-check` 的安全白名单本就含 `^git push`，PreToolUse guard 从不拦截 `git push`。故全自动下 `git push` 是否执行**纯由指令文本承载**：与 `verify` / `smoke` / `archive` 同理，指令文本新增 `--auto` 例外授权后宿主自行执行；半自动下指令文本不含该例外、宿主须等人类明确授权（guard 在两档下行为相同、不参与该约束）。
- **放行边界明确排除 `loop-exhausted`**：全自动放行**只**覆盖代码已绿之后的 `verify` / `smoke` / `archive` / `git push`；**不**覆盖 `gate:implement:loop-exhausted`（未收敛 / 未绿代码）。后者现有默认 `skippable:false` + overlay 单点 opt-in 逻辑**完整保留、一字不改**，是「全自动只发布已验证成果」的前提守门人。
- **`GATE_AUTO_PASSED` 审计语义（护栏）**：
  - 文件 = 活跃提案目录下的 **JSONL 审计日志**（`logos/changes/<slug>/GATE_AUTO_PASSED`）。
  - 每次 auto 放行**总是追加一行** `{gate_id, proposal_step, timestamp}`（不去重、不覆盖）。
  - **纯审计、不改变派生**：默认 `next`（无 `--auto`）与 `status` **忽略**该文件；**历史审计行不构成对部署等动作的授权**，放行依据是本次 `--auto` 响应的 `gate_auto_passed=true`。
- **`git push` 不依赖任何 marker（护栏）**：guard 安全白名单本就放行 `git push`，本能力**不引入** `AUTO_MODE` 之类运行域 marker、不改 guard；`git push` 的两档差异完全由指令文本承载。其它写入操作（`>` / `sed -i` / `mv` / `rm` 等）仍按 PreToolUse guard 原规则与文件路径白名单判定，不受 `--auto` 影响。
- **R2 安全闸不变**：仍卡在未完成 overlay 节点时不放行——本能力不触碰该不变量。
- **默认 `next`（无 `--auto`）不因 `--auto`/`GATE_AUTO_PASSED` 改变任何 gate 或红线行为**；`--auto` 是纯 opt-in 能力。

### 2.15 overlay 驱动 status/next/watch 派生

**目标**：派生引擎从「只读内置 flow」升级为「读 resolved flow（内置 + 项目 overlay 合并）」，
让 overlay 真正驱动 `status`/`next`/`watch`，而非仅 `flow show --resolved` 可见。

**边界（按 lifecycle）**：
- **initial**：overlay `skip`/`add`/`modify`/`reorder` 四操作**全部生效**（initial 派生由 flow 顺序构建 phase plan）。
- **launched**：仅 `add` / `modify` 生效；**builtin `skip` / `reorder` 不生效**——launched 派生由 marker/section 判定、
  **非 order 驱动**，本切片不重写状态机；派生入口检测到即报 `FLOW_SCHEMA_INVALID`（**fail loud，不静默**）。
  `modify` 对**经 flow 读取的 marker 名**生效；`section_complete:*` 的 tag 由代码侧固定读取，**本切片不承诺经 modify 覆盖**。

**overlay-added 节点的呈现**：`op:add` 节点无 phase key / proposal_step，经 node 级视图
（`modules[].overlay_nodes` / `modules[].current_node`）承载；参与 current 选取与 next 建议。
launched current 落 overlay-added 节点时 `proposal_step` = 前序最近 builtin step（无前序则 `writing`）。

**校验**：
- overlay-add 节点须带可求值的 `done_when`/`produces` 组合（谓词上下文见 flow-spec §9/§10；`marker:`/`section_complete:*` 仅 launched）；不满足 → `FLOW_SCHEMA_INVALID`。
- `op:modify` 禁止覆盖 `id`（结构性错误）。

**不变量**：**无 overlay 文件时 resolved==builtin，派生与机器输出逐字节不变**（golden 零漂移）；
node 级新字段仅在存在 overlay-added 节点 / 当前节点为 overlay-added 时输出。

**不在本规格**：`cmd:` 谓词、loop 真迭代、测试绿收敛（属后续切片）。

### 2.16 cmd: 谓词（命令退出码作完成信号）

**目标**：点亮 flow `done_when`/`fail_when` 的 `cmd:<command>` 谓词，让 overlay-add 节点的完成判定由命令退出码决定（如 `npm test`、`gh pr checks`）。

**边界（决策 A/B）**：
- **仅 overlay-ADDED 节点**可用；`op:modify` 把 builtin 节点 done_when 改成 `cmd:` → `FLOW_SCHEMA_INVALID`（modify-cmd-on-builtin 留后续）。
- **禁止同节点 `done_when` 与 `fail_when` 均为 `cmd:`** → `FLOW_SCHEMA_INVALID`。

**执行**：
- **仅 `next` 执行命令**（shell 执行、cwd=项目根、两级可配超时 ≥1s、exit 0=done、非 0/超时=未 done、捕获 stdout/stderr 不外泄且容量受限、信任委托宿主）。
- `status` / `watch` **不执行**，cmd 节点态 = **`pending`**。
- **瞬态不持久化**：exit 0 仅本次 next 续推，不写 marker，下次 next 重新求值；**每次 next 至多执行 1 个 cmd（budget=1）**。
- **求值顺序**：先 `fail_when:cmd`（exit 0 → failed）再 `done_when:cmd`。

**错误分界**：命令不存在（shell exit 127/9009）= 非 0 → success envelope；shell 起不来 = `FLOW_CMD_SPAWN_FAILED` error envelope。

**不变量**：内置零 `cmd:`、无 cmd 项目派生逐字节不变（golden 零漂移）。**不在本规格**：loop 真迭代、测试绿收敛、modify-cmd-on-builtin。

### 2.17 implement loop 真迭代派生（A 被动派生）

**目标**：把 implement（code/verify）子流程的 `loop { until: tests_green, max_iters }` 从退化环（仅解析、不驱动）点亮为**真迭代派生**——OpenLogos 只派生「第几轮 / 是否收敛 / 是否升级 gate」，不自驱动跑测试（**A 被动派生**）。

**激活边界（仅 overlay）**：
- builtin `initial.yaml` / `launched.yaml` 的 implement subflow 保持 `loop: { until: tests_green, max_iters: 1 }`（**golden 零漂移**）。
- 仅当项目 overlay 通过 op `set-loop`（`subflow: implement` + `set: { max_iters: >1 }`）把 resolved loop 的 `max_iters` 改为大于 1 时，才进入真迭代派生；`set` 字段仅允许 `max_iters` / `until`（`until` 缺省沿用 `tests_green`）。
- **initial 多模块**为本切片已知不支持项：即便 overlay 写了 `max_iters>1` 也**不激活**（不写账本、不输出 `loop_state`、派生退化为旧行为）——verify 是项目级单次测试运行，无法把一次 run 归属到某模块的 loop。
- initial（单模块）与 launched 两条 implement 走**同一套** loop 派生引擎，仅在激活处生效。

**派生语义（读账本，A 被动）**：
- 迭代计数来源 = `openlogos verify` 在 loop 激活时追加的 `LOOP_ITERS` 账本（append-only JSONL，与 `GATE_AUTO_PASSED` 同理念）；未激活时 verify **不写账本**（零副作用）。
- `iteration` = `LOOP_ITERS`（按当前 module 过滤后）的行数（已完成的 verify 轮次）。
- `converged` = 最后一行 `result == "pass"`（tests_green）。
- `escalated` = `iteration >= max_iters && !converged`。
- status / watch / next 只**读账本展示或派生措辞**，**绝不执行测试**。

**implement 出环以 `converged` 为准（覆盖内节点 done_when）**：
- loop 激活时，implement subflow 的出环（done）以 `loop_state.converged` 为准，**覆盖其内节点（含 verify）各自的 `done_when`**。
- 尤其 initial 的 verify 节点 `done_when: file:logos/resources/verify/acceptance-report.md`，而 `openlogos verify` 无论 PASS / FAIL 都会写该报告——必须被 `converged` 覆盖，否则首次 FAIL 也会被误判为 done。
- **未收敛（`!converged`）时，status / watch / next 一律不得把当前推进到后续 subflow（deliver / deploy / launch / archive）**——当前节点钉在 implement 内的 verify。
- launched 的 verify `done_when: marker:VERIFY_PASS` 本就 FAIL-safe（仅 PASS 时点亮），与本规则一致。

**next 派生措辞（消费 `loop_state`）**：
- 未收敛 & `iteration < max_iters` → 「继续迭代（第 `iteration`/`max_iters` 轮未绿 → 让 working_agent 修复后重跑 `openlogos verify`）」。
- 未收敛 & `escalated`（达上限）→ 升级人类确认点：「已达迭代上限 `max_iters` 仍未绿 → 继续迭代 / 调整方案 / 放弃」。
- 收敛 → 出环，续推到下一节点（deliver / archive）。

**达上限升级 = loop 退出 human gate（本切片不可 overlay 覆盖）**：
- `escalated` 时派生为 implement subflow 的**退出 gate（human）**，`skippable` 本切片**固定 `false`**（`exhausted_gate.skippable` 的 overlay 覆盖留独立切片）。
- gate_id（确定性）= `gate:<subflow_id>:loop-exhausted`（如 `gate:implement:loop-exhausted`）。
- **next `--auto` 行为**：escalated 时输出 `gate_id` + `skippable: false`，**照常阻塞、不 auto-pass、不写 `GATE_AUTO_PASSED`**（与现有 deploy gate `skippable:false` 在 auto 下行为一致）。
- 「继续迭代」= 人类把 `max_iters` 调大（overlay `set-loop`）→ `iteration >= max_iters` 不再成立 → `escalated` 自动解除；或直接修到测试绿（`converged`）出环。**gate 本身不重置计数**。

**与既有能力正交**：
- 与 `cmd:` 谓词（S26）正交：loop 真迭代押**测试绿**（verify 的 PASS/FAIL），不依赖 `cmd:` 退出码。
- 与 `next --auto`（S24）正交：auto 仅对可跳 gate 放行，escalated 的 `skippable:false` gate 在 auto 下仍卡。
- 「是否达上限」**只由 `loop_state.escalated` + `next --auto` 的 `gate_id`/`skippable` 表达**，**不新增 `proposal_step` 枚举值**（launched loop 未收敛时仍为 `ready-to-verify` / `verify-failed` 等既有值），保持 JSON 兼容。

**`loop_state` 挂载（仅激活时输出，否则省略 → golden 零漂移）**：
- 有 `modules[]` 的项目挂 `modules[].loop_state`（按模块）；legacy 无 `modules[]` 才回退顶层 `loop_state`。
- `next` 同步挂 `next.modules[].loop_state`、顶层仅 legacy fallback；`watch.data`（与 status 同构）继承同样挂载规则。
- `loop_state` 字段：`subflow_id` / `until` / `max_iters` / `iteration` / `converged` / `escalated`。

**不变量**：无激活项目（含**所有** golden fixture）→ `status` / `next` / `watch` 输出**逐字节不变**。**不在本规格**：`exhausted_gate.skippable` 的 overlay 覆盖、auto 放行非收敛代码进入交付（语义危险，留独立切片）。

### 2.18 next 暴露 next_node 编排提示（A 被动派生）

**目标**：让 `openlogos next` 输出**最终建议处理的真实 flow 节点**的**编排提示对象 `next_node`**——把 `CLAUDE.md` 散文里的「该用哪个 skill / 哪个 agent / 要不要跑脚本」变成**机器可读的声明**，宿主据此真正照「乐谱」编排。仍是 **A 被动派生**：OpenLogos 只声明、不解释、不校验、不驱动；执行与授权由宿主权限模式决定。

**范围边界（仅 next）**：本能力**只在 `openlogos next` 暴露 `next_node`**；`status` / `watch` 本切片不动（守其 golden 零漂移，是否镜像留后续切片）。

**总定义（最终建议处理节点）**：`next_node` = 取自 **resolved flow（含 overlay）** 的「本次 `next` 响应**最终建议处理的真实 flow 节点**」的 hints。**默认 = 当前前沿节点**；R3（cmd 续推）/ R4（auto 放行）/ R5（命令级建议）/ R7（loop 阻塞）是对这个默认的**例外**（见下各条）。

**字段（全套编排提示）**：

```jsonc
"next_node": {
  "id": "code",
  "name": "代码实现",
  "subflow_id": "implement",
  "skill": "code-implementor",
  "working_agent": null,
  "review_agent": null,
  "pre_script": null,
  "post_script": null,
  "dispatch": {
    "idempotent": true,
    "timeout_seconds": 3600,
    "artifacts_hint": ["logos/resources/verify/test-results.jsonl"]
  }
}
```

- `id` / `name` / `subflow_id` 为 `string`；`skill` / `working_agent` / `review_agent` / `pre_script` / `post_script` 为 **`string | null`**——这 5 个字段**固定存在**、用 `null` 表示无绑定（如 verify / deploy / smoke 由 CLI 驱动、`skill` 为 `null`）。消费方**不得**把 `skill` 当作必有 `string`。
- 5 个 hint 字段均为**不透明标签**：OpenLogos 不解释、不校验、不驱动；如何映射到真实 agent、是否执行 script 由宿主权限模式决定（A 架构，与既有信任边界一致）。
- builtin 模板里 `working_agent` / `review_agent` / `pre_script` / `post_script` 多为 `null`（留用户 overlay 填），`skill` 多已填（prd→prd-writer、code→code-implementor…）。
- **派发契约 `dispatch` / `requires_reviewed`（contract-self-description 新增）**：每个 `next_node` **恒带完整** `dispatch: {"idempotent": bool, "timeout_seconds": int, "artifacts_hint": string[]}`；节点可另声明 `requires_reviewed: string[]`（driver 的 priorReviewNode 本地映射表退化为消费该声明）。权威数据源 = flow 节点定义（内置模板逐节点人工声明，**不从 produces/done_when 推导**）；显式声明则以声明为准；resolved flow 派生把节点元数据透传进 `next_node`——`next_node.dispatch` 恒为完整对象，无二义分支。
- **overlay-add 未声明 `dispatch` 时的保守默认**：`{idempotent:false, timeout_seconds: defaults.dispatch.timeout_seconds, artifacts_hint: []}`；`artifacts_hint: []` ＝「产物未知」契约语义：消费方不得据此判死，只能升级观察。flow 文件顶层新增 `defaults: {dispatch: {timeout_seconds: 900}}`（唯一默认值源（fallback）；overlay 可覆盖；resolved 物化进每节点，输出层不再有第二处默认）。flow 文件 schema `version: 1` 保持不变（字段为向后兼容扩展）。
- **内置节点声明基准**：内容产出/评审节点（write-proposal、write-tasks、write-delta、plan-slices、review 类、code）idempotent:true；一次性落盘/执行节点（apply-merge、deploy、archive 类）idempotent:false；verify/smoke 命令节点 idempotent:true。timeout_seconds：默认 900，code/implement 类 3600，deploy 类 1800。artifacts_hint 写该节点的具体产物提示（如 `["proposal.md"]`、`["logos/resources/**","SPEC_MERGED"]`）。apply-merge 声明 `requires_reviewed: ["proposal","delta"]`。

**默认前沿节点解析（无 R3/R4/R5/R7 例外时，A 被动派生，复用既有映射）**：
1. **overlay-added 当前节点**（`current_node` 存在）→ 直接取该节点；
2. **launched builtin** → `STEP_TO_CURRENT_BUILTIN[proposal_step]` → builtin 节点 id；
3. **initial builtin** → `current_phase` → builtin 节点 id（用显式新增的 `PHASE_KEY_TO_NODE_ID` 映射，**不得**拿正向表 `NODE_TO_PHASE_KEY` 反查）；

再从 **resolved flow** 按 id 取该节点的完整 hints。故 overlay `modify code set:{review_agent: my-reviewer}` 会**如实反映**为 `next_node.review_agent = "my-reviewer"`（overlay 重绑 agent 是关键价值）。

**挂载位置（与 `current_node` / `loop_state` 同构）**：有 `modules[]` → `modules[].next_node`；legacy 无 modules → 顶层 `next_node`。

**【R3】与 cmd 瞬态求值的关系（指向本次响应「最终建议处理」的节点）**：`next` 会先执行当前 pending cmd 再续推，故 `next_node` **指向本次响应最终建议处理的节点**，**不是**刚被求值且已 done 的 cmd 节点：
- **cmd done（exit 0）→ 续推**：`next_node` = 续推后落到的节点（已 done 的 cmd 节点**不**作为 next_node）。
- **cmd 失败 / 超时**：节点仍未完成，`next_node` = 该 cmd 节点（指向需重跑的节点）。
- **budget=1 遇第二个 cmd**：`next_node` = 第二个 pending cmd 节点。

**【R4】与 `--auto` auto-pass 的关系**：为避免「机器字段 next_node 仍指放行前节点、action 却已 proceed」的不一致：
- **`gate_auto_passed === true`（gate 已自动放行）→ 省略 `next_node`**——放行后宿主应走 gate 的 command，下一个待处理节点要等放行落地后重新 `next` 派生。
- 非放行的 `--auto`（gate 不可跳、仍阻塞）与无 `--auto` 时，`next_node` 按当前前沿节点正常输出。

**【R7】与 loop 阻塞态的关系**：loop 未收敛时前沿钉在 verify，但 next 的 action 实际是「让 working_agent 修复后重跑 verify」（修代码，不是跑 verify）。为避免 action 与 next_node 不一致：
- **loop 阻塞、未达上限（继续迭代）**：`next_node` = **loop 工作节点**（含 overlay 重绑的 `skill` / `working_agent`）；`verify` 是 CLI 驱动的度量节点（`skill` 为 null），不作 next_node。工作节点取法：① 若当前有 overlay-added `current_node` 仍优先（按总定义解析）；② 否则取 resolved flow 中 **`id == "code"` 且未 `skipped`** 的节点（不依赖「第一个」，兼容 overlay `reorder`）；③ 若 `code` 缺失 / 被 overlay `skip` → **省略 `next_node`**（loop 仍有效，宿主读 `loop_state`）。该省略分支仅适用于合法 resolved flow（如 initial）；launched 对 builtin `code` 的 `skip` / `reorder` 在 S25 派生入口已 `FLOW_SCHEMA_INVALID`，根本走不到此处。
- **loop 达上限（`escalated` → `gate:implement:loop-exhausted` human gate）**：**省略 `next_node`**（同 R4，人类确认点、无可派发节点；宿主读 `loop_state.escalated`）。
- 非阻塞（`iteration=0` / 已收敛 / 无 loop）：`next_node` 按当前前沿节点正常输出（如 `verify`）。
- 与 `loop_state` 字段并存、互补：`loop_state` 给环状态，`next_node` 给「这一轮该派发哪个节点的 skill/agent」。

**【R5】缺省规则（仅指向真实 flow node，命令级建议一律省略）**：`next_node` **仅当当前建议指向一个真实 flow 节点时输出**；以下「命令级建议」（非某 flow node）一律**省略 `next_node`**：
- `all_done`（流程走完）；
- launched 或 adopted **无 active proposal** → 建议 `openlogos change <slug>`；恢复门通过后的 `required`、安全 `partial`、`seeded` 共用此分支，不存在独立 `add-baseline-docs` fixture；
- `openlogos launch` 等其它命令级提示；
- `--auto` gate 已放行（见 R4）。

**与既有能力正交**：`next_node` 与 cmd（S26）/ loop（S27）/ `--auto`（S24）的现有字段**正交、互不覆盖机器字段**——cmd/loop/auto 各自的字段照常输出，`next_node` 只额外声明「该派发哪个节点的编排提示」。

**golden（有意打破零漂移、须复核 diff）**：本切片是 feature、为 next 新增输出字段，对有当前节点的项目（builtin 节点恒有 skill 等）新增 `next_node` → `next --json` 快照随之更新。必须在**干净基线**上重新 baseline `golden-baseline.test.ts` 并**逐项复核 snapshot diff**，确认**唯一变化是新增 `next_node`**，无其它字段漂移（`status` / `watch` / `flow show` 快照必须不变）。contract-self-description 在此基础上**主动破例**，golden 复核改按**提案级差异白名单**（不再沿用本切片历史的局部零漂移锚）：全部输出允许 `contract`；活跃提案允许 `active_change.step_meta`/`facts`；launched 活跃提案用例 5/6/8/9 **允许且要求** pre-implement `loop_state` 缺席（C2 收紧的必然差异）；`next_node` 允许新增 `dispatch`/`requires_reviewed`（破 R8 八字段锚，next golden 用例 2/6 重拍）；`flow show` 允许新增顶层 `defaults` 与逐节点 `dispatch`/`requires_reviewed`。白名单之外才要求逐字节不漂移。

**不变量**：无当前节点（命令级建议 / R4 放行 / R7 省略分支）时 `next_node` 省略。`status` / `watch` 输出在**本切片（S28）范围内**不因 `next_node` 新增而变；contract-self-description 起按上方提案级差异白名单复核（`contract`/`step_meta`/`facts`/`loop_state` 缺席属声明内差异，不算漂移）。

### 2.19 M2 预留收尾：loop 退出 gate 可跳 + fan-out 阈值 + loop 内整组收敛（A 被动派生）

**目标**：一次性收掉 `spec/flow-spec.md §13` 边界表 M2 列里三个轻量预留项——A·loop 达上限退出 gate 的 `skippable` 可经 overlay 覆盖、B·fan-out 聚合阈值、C·loop 内 fan-out 收敛语义定死。三项全部 **overlay / 字段 opt-in**，builtin 模板零变更，仍是 **A 被动派生**：OpenLogos 只声明、不解释、不自驱动；执行与授权由宿主权限模式决定。契约细节见 `spec/flow-spec.md`（§6/§7/§10.4/§12.2/§13）与 `spec/cli-json-output.md`（§3.9/§11.1/§9）。

#### 2.19.A loop 退出 gate 的 `skippable` 可 overlay 覆盖（高危 opt-in）

**边界**：S27 把 loop 达上限的退出 human gate（`gate:<subflow>:loop-exhausted`，如 `gate:implement:loop-exhausted`）的 `skippable` 固定为 `false`；本能力让它可经 overlay 覆盖。
- **overlay 入口**：`set-loop` 的 `set` 白名单由 `max_iters` / `until` 扩为 `max_iters` / `until` / `exhausted_gate`；`exhausted_gate` 子结构**仅允许 `{ skippable: boolean }`**。
- **派生语义（被动）**：`loop_state` **仅当 overlay 显式写了 `exhausted_gate` 时**才输出机器字段 **`exhausted_skippable`**（= resolved loop 的 `exhausted_gate.skippable`）；**未写则省略该字段、消费方按 `false` 处理**（既有 S27 激活-loop 的 `loop_state` JSON 不新增字段 → 真零漂移）；未激活 loop 时整个 `loop_state` 省略。
- **`next --auto` 行为**：
  - **`exhausted_skippable !== true`（默认）**：`escalated` 时输出 `gate_id` + `skippable:false`，`--auto` **照常阻塞、不 auto-pass、不写 `GATE_AUTO_PASSED`**（与 deliver 入口 gate `skippable:false` 在 auto 下一致，S27 不变）。
  - **`exhausted_skippable === true`（高危 opt-in）**：`escalated` 时 `--auto` **自动放行**该退出 gate——输出 `gate_id = gate:<subflow>:loop-exhausted`、`skippable:true`、`gate_auto_passed:true`，向活跃提案的 `GATE_AUTO_PASSED` JSONL **追加审计行**，action 转 proceed（**放行未收敛代码进入后续 subflow、无人值守**）。这是用户在 overlay 显式声明的「达上限即放行」语义，OpenLogos 据 overlay 被动派生、不自行决策授权。
- **安全红线**：`skippable:true` 是高危能力（自动放行未通过测试的代码）；默认 `false`，须用户显式在 overlay 写 `exhausted_gate.skippable: true` 才生效。OpenLogos 只声明「此 gate 可跳 + 当前 auto → 视为通过」，是否真正进入 auto、放行落地由宿主权限模式决定。
- **错误处理**：`set` 出现非白名单 key、或 `exhausted_gate` 内含 `skippable` 以外的 key、或 `skippable` 非布尔 → `FLOW_SCHEMA_INVALID`（fail loud，不静默保留、不出现在 resolved flow）。
- **不变量**：未写 `exhausted_gate`（含 builtin）→ `loop_state` 省略 `exhausted_skippable` 键、auto 下行为同 S27 → golden 零漂移（无论 loop 是否激活，输出逐字节不变）；`proposal_step` 枚举不新增（达上限仍只由 `loop_state.escalated` / `exhausted_skippable` + `--auto` 的 `gate_id`/`skippable`/`gate_auto_passed` 表达）。

#### 2.19.B fan-out 聚合阈值 `coverage_threshold`

**边界**：fan-out 节点新增可选字段 **`coverage_threshold`**（float，`0 < x <= 1`），**仅对 `done_when: all_present` 的 fan-out 节点合法**；**设在非 `all_present` 或无 `for_each`（非 fan-out）的节点 → `FLOW_SCHEMA_INVALID`（fail loud）**。
- **派生语义**：done 判定由「全部就绪」放宽为 `covered / total >= coverage_threshold` 即判该 fan-out 节点 **done**。
- **缺省等价 `all_present`**：不写 `coverage_threshold` = 阈值 `1.0`（要求 100% 覆盖），行为与现状 1:1。
- **`total == 0` 维持现状**：仍按 `all_present` 现状处理（视为未 done），阈值不改变此边界。
- **覆盖度对象不变**：`{ total, covered, missing }` 结构不变；机器输出仅在**显式设置 `coverage_threshold` 时**于 `flow show` 节点带该字段——**未设置则整键省略、绝不输出 `null`**（写 `null` 亦 normalize 为 absent），以保 `flow show` 零漂移；`status` / `watch` / `next` **不新增字段**，其 `scenario_coverage` 结构不变、`done` 在设置阈值时按阈值判定。
- **错误处理（fail loud）**：`coverage_threshold` 越界（≤0 或 >1）/ 非数 → `FLOW_SCHEMA_INVALID`；**设在非 `done_when: all_present` 或非 fan-out（无 `for_each`）节点 → 同样 `FLOW_SCHEMA_INVALID`**（不静默忽略、不告警）。
- **不变量**：builtin 模板不写 `coverage_threshold` → 行为与 `all_present` 1:1 → golden 零漂移。

#### 2.19.C loop 内 fan-out 收敛语义定死 = 整组收敛

**边界（决策定死）**：loop（implement 子流程）内若含 fan-out 节点，**采用「整组收敛」**——
- loop 的收敛裁判仍是**测试绿**（S27 `until: tests_green`）；fan-out 节点按各自 `all_present` / `coverage_threshold`（见 2.19.B）独立完成。
- **不引入 per-instance 迭代**：不为单实例各自计 `iteration`、不新增字段、不留悬空 schema。
- builtin loop 仅 `implement`（code/verify，无 fan-out）；fan-out-in-loop 只可能由用户 overlay 把 fan-out 节点加进 implement——此时同样整组收敛。
- **不变量**：无新增字段、无 builtin 变更 → golden 零漂移。该项关闭 §13「每实例迭代 vs 整组收敛」预留。

### 2.20 cmd: 放开到 verify/deploy/smoke gate（modify-cmd-on-builtin，A 被动派生）

**目标**：收掉 `spec/flow-spec.md §13` 边界表 M2 列**最后一项** `modify-cmd-on-builtin`——把 S26 仅限 overlay-add 节点的 `cmd:` 谓词放开到 **launched 的 `verify` / `deploy` / `smoke` 三个 gate 节点**，使这些门禁可接外部命令 / CI。语义采用 **per-field 独立求值**（cmd 字段 live 重评瞬态、非 cmd 字段照常，`fail_when` 优先于 `done_when` 不变）+ **不写 marker**，仍是 **A 被动派生**：OpenLogos 只声明门禁形态、不自驱动跑命令、不写状态，执行与授权由宿主权限模式决定。cmd 执行语义整体复用 S26（`spawn(shell)`、两级超时、64KiB drain、`exit 0`=谓词命中【按字段：`done_when` 命中为 done、`fail_when` 命中为 failed】、命令输出不进契约、信任边界委托宿主）。契约细节见 `spec/flow-spec.md`（§9.2 放开范围 / §10.3 modify 边界 + per-field 求值 / §12 launched 检测 cmd-aware + loop 正交 / §13 关闭最后一项）与 `spec/cli-json-output.md`（§3.8 cmd_gate / (g)(h) 求值结果 / next_node R3）。

#### 2.20.A 范围：仅 verify / deploy / smoke 三个 launched gate（精确白名单，决策 B）

**边界**：overlay `modify` 可把 **`verify`** / **`deploy`** / **`smoke`** 节点的 `done_when`（`verify` / `smoke` 另含 `fail_when`）改为 `cmd:<command>`；其它 builtin 节点经 modify 改 `done_when` / `fail_when` 到 `cmd:` → **`FLOW_SCHEMA_INVALID`（fail loud）**。
- **白名单为精确 `(节点, 字段)`**：
  - `verify.done_when` ✅ / `verify.fail_when` ✅
  - `smoke.done_when` ✅ / `smoke.fail_when` ✅
  - `deploy.done_when` ✅ / **`deploy.fail_when` ❌ → `FLOW_SCHEMA_INVALID`**（deploy builtin **无 `fail_when`**，本切片不为 deploy 引入 `fail_when:cmd`）。
  - 其它任意 `(节点, 字段)` 改 cmd: → `FLOW_SCHEMA_INVALID`。
- **其它 builtin 节点**（initial 全部；launched 的 `write-proposal` / `write-delta` / `generate-merge-prompt` / `apply-merge` / `code` / `archive`）改 cmd: 仍 fail loud——它们承载 OpenLogos 内部状态（proposal_package / section / marker），cmd: 无意义。
- **沿用 S26 决策 B**：同节点 `done_when` 与 `fail_when` **不得均为 cmd:** → `FLOW_SCHEMA_INVALID`（仅 verify / smoke 适用）；混合（一 cmd 一 marker）按字段独立求值（见 2.20.B）。
- **空命令非法**：`cmd:`（命令为空或纯空白）→ `FLOW_SCHEMA_INVALID`（沿用 S26 cmd 谓词校验）。

#### 2.20.B per-field 独立求值 + frontier 观察语义（live 重评、不写 marker）

**核心规则 = 「逐字段按谓词类型独立判定 + 非 cmd 字段先解析、cmd 字段只在前沿节点求值」**，`fail_when` 优先于 `done_when` 不变：
- **cmd: 字段（live 重评、瞬态、不持久化）**：`status` / `watch` **不执行 cmd**，该 cmd 字段视为 **unknown**；`next` 求值该字段 cmd（**budget=1，与 S26 overlay-add cmd 共享预算**，按 flow 顺序先到先求值），exit 0 命中、非 0 / 超时未命中（不崩溃）。
- **非 cmd: 字段（marker: 等，行为不变）**：仍按原谓词求值，`status` / `watch` / `next` 一致，与今天逐字节相同。
- **`next` 对 cmd 字段求值不写 marker**：cmd 字段每次 `next` 重评，`next` 不写 `VERIFY_PASS` / `DEPLOY_DONE` / `SMOKE_PASS` / `*_FAIL`（A 被动派生：`next` 不改项目状态）。现有 `openlogos verify` / `deploy-done` / `smoke` 命令的 marker 写入行为**完全不变**（照常可跑、照常写各自 marker，不禁止 / 不告警）；这些 marker 只在仍为 marker: 谓词的字段上参与判定。

**status / watch 节点态（不执行 cmd，按序短路）**：
1. 非 cmd `fail_when` 命中（如 `marker:VERIFY_FAIL` 存在）→ **failed**；
2. 否则 非 cmd `done_when` 命中（如 `marker:VERIFY_PASS` 存在）→ **done**；
3. 否则 该节点尚有**未求值的 cmd 字段** → **pending**（cmd 字段视为 unknown，**不**因此把已被非 cmd 字段解析的节点也判 pending）；
4. 否则 → active。

**next（执行 cmd，budget=1）= 仅对前沿（pending）节点求值其 cmd 字段**：上面第 1/2 步已解析为 done / failed 的节点**非前沿**，next **不**为其跑命令；前沿节点按 fail > done：`fail_when:cmd` 先（exit 0 → failed），未命中再 `done_when`（cmd exit 0 → done；marker → 按存在性）。

| 节点字段组合 | marker 状态 | status/watch | next 行为 |
|---|---|---|---|
| `done_when:cmd` + `fail_when:marker:VERIFY_FAIL` | VERIFY_FAIL 存在 | failed | —（已 failed，不跑 cmd）|
| 同上 | VERIFY_FAIL 不存在 | pending | 求值 `done_when:cmd` → exit 0 推进、非 0 / 超时停门前 |
| `done_when:marker:VERIFY_PASS` + `fail_when:cmd` | VERIFY_PASS 存在 | done | —（已 done、非前沿，**不**跑 `fail_when:cmd`）|
| 同上 | VERIFY_PASS 不存在 | pending | 求值 `fail_when:cmd` → exit 0 failed；未命中仍停门前（done_when marker 缺失）|
| `done_when:cmd`（deploy）| — | pending | 求值 `done_when:cmd` → exit 0 推进、非 0 / 超时停门前 |

> 含义：`done_when:marker + fail_when:cmd` 的 cmd 失败检查是「等待门禁期间的 fail-fast」（marker 未到时生效），marker 一到即 done、不再被 cmd 推翻——这是 frontier 模型的明确取舍。

**proposal_step「停门前」与「推进过门」**（live 重评的派生结果）：
- **cmd 未命中**（status/watch 恒未求值；next `done_when:cmd` 非 0 / 超时）→ proposal_step 停在该 gate **门前**：`verify` → `ready-to-verify`；`deploy` → `ready-to-deploy`；`smoke` → `ready-to-smoke`。
- **`next` 中 `done_when:cmd` exit 0** → 该 gate 本次 done → proposal_step **推进过门**（**仅本次 envelope 的瞬态合成态**，不写 marker，下一次 `status` 回到门前态——有意的 next/status 不一致）。
- **`next` 中 `fail_when:cmd` exit 0** → 该 gate 本次 failed → proposal_step = `verify-failed` / `smoke-failed`（瞬态失败态、非推进；deploy 无 `fail_when:cmd`）。

#### 2.20.C 检测 cmd-aware + 机器契约（cmd_gate）

**检测层改造（cmd-aware）**：
- `extractLaunchedMarkers`（`flow-derive.ts`）：`verify` / `deploy` / `smoke` 的 `done_when` / `fail_when` 若为 `cmd:` → **不抽 marker 名**，改标记为「cmd gate」（对 cmd: 不再抛错，返回 cmd 描述符）；marker: 字段路径**完全不变**。
- `detectProposalStepViaFlow`：新增**可选 cmd-eval 入参**（来自 `next` 对 builtin gate 的 cmd 求值结果）。无入参（`status` / `watch`）→ 对未被非 cmd 字段解析的前沿 cmd gate 视为 unknown（→ pending / 停门前），**非 cmd 字段已把节点解析为 done / failed 的照常输出、不停门前、不输出 pending**（见 2.20.B frontier）；有入参（`next`）→ 仅对前沿节点按 exit code 判 done / failed / 未过。
- **marker: 路径不变 → golden 零漂移**：无 overlay 项目 detection / status / next / watch 逐字节不变。

**机器契约**（详见 `spec/cli-json-output.md`）：
- **新增 JSON 字段 `cmd_gate`**（承载 builtin gate，与 `loop_state` 同构挂载）：当当前前沿是 verify / deploy / smoke 且其 cmd 字段仍 pending（status/watch 恒未求值；next 中 cmd 非 0/超时/未命中，**或因 budget=1 被前序 cmd 耗尽而未求值**）时，输出 `cmd_gate = { node_id, field, command, timeout_seconds }`。
  - **挂载位置**：有 `modules[]` → **`modules[].cmd_gate`**（与 `active_change` 平级、不挂其下，因 `next` 的 module item 里 `active_change` 是字符串而非对象）；legacy 无 `modules[]` → 回退顶层 `cmd_gate`；`next` 的 base data 同步挂 `next.modules[].cmd_gate`。消费方先读 `modules[].*`、缺则读顶层（与 `loop_state` / `current_node` 一致）。
  - `current_node` **维持只给 overlay-add**（§3.6 约束不变）；builtin cmd gate 由 **`cmd_gate` + `proposal_step`（停门前）** 共同表达。
  - **仅有 cmd gate（overlay modify）时出现、否则整字段省略 → golden 零漂移**。
- **next 的 cmd 执行结果复用 §3.8(c)**：`cmd_node_id` / `cmd_predicate_field` / `cmd_exit_code` / `cmd_timed_out` / `cmd_satisfied`——这些字段已按"被求值的 cmd 节点 id"定义、天然支持 builtin 节点 id（如 `cmd_node_id:"verify"`），无需新增；内部 `pending_cmd` 载荷扩展为可指向 builtin gate（供 next 执行器取命令，**仅内部、不在 JSON 契约**）。
- **next 的 `proposal_step` 是瞬态合成态（落契约）**：`next` 中 `done_when:cmd` exit 0 → 本次 envelope 的 `proposal_step` 显示推进过门，但不写 marker → 下一次 `status` 回到门前态；须在 `spec/cli-json-output.md` 明确「`next` envelope 门后态据 cmd 求值合成、`status` / `watch` 反映持久化前沿」。
- **`next_node` R3 扩展到 builtin cmd gate**：builtin cmd 命中续推 → `next_node` 指向续推后节点；cmd 失败 / 超时 → 指向该 builtin gate 节点。明确 `cmd_gate.node_id` / `cmd_satisfied` / `next_node` / `proposal_step` 的瞬态关系。

#### 2.20.D 与 loop（S27/S29）正交 + 其它 builtin fail loud

- **禁止「激活 loop（implement 的 `set-loop max_iters>1`）+ `verify` 的 `done_when` 或 `fail_when` 任一为 cmd:」并存** → **`FLOW_SCHEMA_INVALID`**（resolved 校验时即报，两者同 overlay 可静态检测）。**严格版**：不区分 done / fail 字段，verify 任一字段带 cmd 即与激活 loop 互斥（最安全、零边角）。原因：loop 出环只看 `LOOP_ITERS` 末轮 pass（账本由 `openlogos verify` 写），而 cmd gate 的 `next` 不写账本 / marker，激活 loop 时 cmd exit 0 也无法出环 → fail-loud 隔离。
- `deploy` / `smoke` 在 `deliver` 子流程、无 loop → 无此冲突；S30 不触碰 loop 收敛逻辑。
- **不变量**：builtin 三模板的 verify / deploy / smoke 仍是 marker: → 无 overlay 项目 detection / status / next / watch / flow show 逐字节零漂移；cmd-gate 仅经 overlay `modify` opt-in 激活。

#### 2.21 根目录 AI 指令文件合并策略

`AGENTS.md` 与 `CLAUDE.md` 是用户可自主维护的项目级 AI 指令文件。`init` / `init --ai-tool` / `adopt` / `sync` / `launch` 负责维护 OpenLogos 指令，但只能维护 OpenLogos 托管片段，不得整文件覆盖用户配置。

规则：
- OpenLogos 生成内容必须包裹在 `<!-- OPENLOGOS:BEGIN -->` 与 `<!-- OPENLOGOS:END -->` 之间。
- 已有完整 marker 时，仅替换 marker 内内容；marker 外内容原样保留。
- 无 marker 且文件为旧版纯 OpenLogos 模板时，可迁移为带 marker 的托管内容。
- 无 marker 且文件包含用户自定义内容时，保留原文并追加 OpenLogos 托管片段。
- marker 不完整时必须 fail loud，不得猜测边界覆盖。
- 写入前必须识别 `AGENTS.md` / `CLAUDE.md` 的大小写变体（如 `agents.md`、`claude.md`），复用既有真实路径合并，避免大小写不敏感文件系统上的误覆盖。
- 所有入口必须复用同一套 helper，保证 `init`、`adopt`、`sync`、`launch` 行为一致。

### 2.22 implement loop 默认激活切片循环（change-flow-redesign）

本节在 2.17（implement loop 真迭代派生）基础上扩展：**内置 launched `implement` 子流程默认激活切片循环**（`loop.until: code_slices_green`、`max_iters: 30`），不再依赖 overlay；2.17 中"builtin 保持 `max_iters:1`、`loop_state` 仅激活时输出、golden 零漂移"对 launched implement 的约束据此修订——launched 下 `slice_state` 常驻输出、golden 基线主动重拍；**`loop_state` 不再常驻输出**，其挂出时机由 contract-self-description 主动破例收紧（见下「`loop_state` 挂出时机」）。其它 builtin（`initial.yaml` implement）仍 `max_iters:1`、initial 多模块不激活（沿用 2.17）。

- **切片清单来源**：`tasks.md` 的 `[code]` section **由 merge 后的 `slice` 子流程（`slice-planner`，见 2.25）写定**，不再由 plan 段 `change-writer` 在 merge 前产出。implement loop 只**消费** `[code]`、不重新分批；循环与收敛逻辑不变。
- **切片清单**：`tasks.md` `[code]` section 的顶层切片 checkbox = 顶层切片。缩进 checkbox = 所属父切片内部子任务；它不是新的顶层切片，不参与 `slice_state.total` 的计数。
- **完成判定**：父切片完成必须同时满足父切片 checkbox 已勾选，且该父切片下所有缩进子任务 checkbox 均已勾选。父切片已勾但子任务未全勾时，该父切片仍视为未完成。
- **收敛**：`code_slices_green` = `section_complete:code ∧ tests_green`——`[code]` 顶层切片与全部缩进子任务 checkbox 全勾 且 末轮全量 verify 绿才出环（重新主张被 loop 覆盖的 `code` 节点 `done_when`）；**空 `[code]` 退化为 `tests_green`**。FAIL-safe 落每个判定入口。
- **派生**：`next` 选第一个未完成切片，`next_node` 钉 `code` 并带 `slice` 子提示（"建哪片"，非"修哪片"）；机器字段 `slice_state {total, done, current, remaining}`。若当前切片存在缩进子任务 checkbox，额外输出 `slice_state.current_children`、`slice_state.current_unchecked_children`，并在 `next_node.slice_children` 中同步暴露，供宿主提示词携带当前切片内部子任务清单。`LOOP_ITERS` 可带 `slice` 维度。
- **兼容性**：无缩进子任务 checkbox 的既有 `[code]` 切片行为不变；缩进普通 bullet 仍只是说明文字，不进入子任务完成判定；initial 多模块仍不输出 `slice_state`。
- **边界**：OpenLogos 只派生状态与机器字段，不自动勾选父切片或子任务 checkbox，不替代宿主/Agent 的代码实现、测试执行和任务勾选动作。
- **无人值守**：`next --auto` 逐片推进；达 `max_iters` 未达成 → `gate:implement:loop-exhausted`（`skippable:false`），默认不自动放行未完成大功能。verify 始终跑全量回归，从模型层杜绝局部绿全局红。
- **`loop_state` 挂出时机（contract-self-description 收紧，主动破例打破「launched 下 `loop_state` 常驻输出」不变量）**：挂出 **iff** `code_required ∧ spec_complete ∧ slices_planned ∧ slices_approved`（与 facts 同一份计算）；否则省略字段。`ready-to-implement`（切片已规划、待 slice-exit 批准）**不挂**；docs-only（code_required=false）**永不挂**。缺席态语义：`loop_state` 缺席 = implement 未进入，消费方走 next 驱动普通推进，不得进入 loop 分支——现役 driver 对缺席态本就走普通推进，只改 CLI 即消灭 loop 劫持整类假死。spec 阶段/切片未规划的 launched 活跃提案 golden 快照（用例 5/6/8/9）随之重拍。
- **`loop_state.activated_at`（审计）**：新增 `activated_at`（ISO 8601），读自结构化 SLICES_APPROVED；旧空 marker → 省略该字段。SLICES_APPROVED marker 由「空文件」升级为结构化内容：消费 slice-exit 时原子写入一次，JSON 单行：`{"schema":"openlogos/slices-approved@1","approved_at":"<ISO 8601>"}`；已存在不重写（重复 `next --auto` 不刷新）；兼容读旧空文件（视为已批准、无时间戳）。同一磁盘状态永远派生同一 JSON，不破坏 A 被动派生确定性。
- **`slice_state` 常驻口径不变**（激活判据与 loop_state 分别写明）：`slice_state` 是切片规划进度的展示面、不触发 driver loop 分支，维持现状不收紧。

### 2.23 AI 宿主 SessionStart guard 范围注入（Codex / openlogos-phase）

OpenLogos 在 AI 宿主的 SessionStart / phase context 注入中，必须把“active change proposal 的范围”解释为当前提案工作流阶段允许修改的文件集合，而不是 `proposal.md` 单个文件。

**事实源**：
- SessionStart 入口必须优先执行 `openlogos status --format json` 并读取结构化状态。
- 顶层 `data.active_change` 与 `data.proposal_step` 可直接使用；多模块场景下如顶层缺失或需要模块归属，必须读取 `data.modules[].active_change.slug` / `data.modules[].active_change.proposal_step`。
- 只有在 `status --format json` 不可用或缺少结构化字段时，才回退读取 `logos/.openlogos-guard` 中的 `activeChange`；回退文案不得收窄到 `proposal.md`，必须提示以 `openlogos status` / `openlogos next` 为准。

**阶段化允许范围**：
- `writing`：允许填写 `logos/changes/<slug>/proposal.md` 与 `logos/changes/<slug>/tasks.md`。
- `ready-to-delta`：提示方案待批准；在用户批准或 `next --auto` 消费 plan gate 后，进入 delta 产出。
- `delta-writing`：允许写入 `logos/changes/<slug>/deltas/**`，并同步更新 `logos/changes/<slug>/tasks.md` 的 `[delta]` 勾选状态；不得直接修改 `logos/resources/**` 或源码。
- `ready-to-merge`：不得继续改主规格或源码；提示用户明确授权 `openlogos merge <slug>`。
- `merge-generated`：允许按 `logos/changes/<slug>/MERGE_PROMPT.md` 合并主规格，并在完成后写入 `SPEC_MERGED`。
- `coding` / `ready-to-verify` / `verify-failed`：允许按 `[code]` section 修改源码、测试、OpenLogos reporter 与必要快照，并同步更新 `tasks.md`；`openlogos verify` 仍是人类确认点。
- `verify-passed` / `deploy-done` / `smoke-passed`：提示归档确认点，不自动执行 `openlogos archive <slug>`。
- `ready-to-deploy` / `ready-to-smoke`：提示部署或 smoke 的人类确认点，不自动执行部署、`openlogos smoke` 或归档。

**文案约束**：
- 禁止输出 `Only modify files within the scope of logos/changes/<slug>/proposal.md` 这类会把提案范围误读成单文件路径的句子。
- active guard 存在时，文案应使用“current active change proposal and current proposal step”描述边界，并列出当前阶段的具体允许路径。
- 无 guard 时仍保持强约束：launched 项目在修改源码前必须先运行 `openlogos change <slug>` 创建提案。

**兼容性**：
- `guard-check` 继续作为粗粒度安全门：launched 且无 guard 时阻断源码写入，有 guard 时放行，由 SessionStart 上下文和 OpenLogos 流程约束进一步限定阶段范围。
- 不改变 `openlogos status` / `openlogos next` 的既有 JSON 契约，只消费现有字段。

### 2.24 smoke runner 覆盖强制规则

#### 2.24.1 目标
当提案新增或修改 `logos/resources/test/smoke/*.md` 时，OpenLogos 必须把 smoke 用例从规格层推进到可执行验收层。新增 `SMOKE-*` ID 不能只存在于 Markdown 表格中；code 阶段必须同步交付 smoke runner、reporter 和 `smoke.command` / dispatcher 接入，确保部署后 `openlogos smoke` 不因 runner 缺失产生 uncovered。

#### 2.24.2 code 阶段规则
- change-writer 生成 `[code]` 切片时，若本提案新增或修改 smoke 用例，切片描述必须显式包含 smoke runner/reporter/dispatcher 交付物。
- test-writer 生成 smoke 用例时，必须同步在后续 code 任务中加入以下要求：
  - 实现或更新 smoke runner，例如 `scripts/smoke-<change>.sh`、`scripts/smoke-<change>.mjs` 或项目等效入口。
  - smoke runner 必须写入 `logos/resources/verify/smoke-results.jsonl`，每行一个 `{ id, status, ... }` JSONL 结果。
  - 每个新增 `SMOKE-*` 用例 ID 至少有一条真实执行结果；禁止伪造未执行的 PASS。
  - 若项目使用 `logos.config.json.smoke.command`，必须确保该 command 能执行新增 runner，或由统一 dispatcher 自动发现并执行。
- code-implementor 执行 `[code]` 切片前必须列出本片覆盖的 UT/ST/SMOKE 用例 ID；若存在新增 `SMOKE-*`，本片交付物必须包含 smoke runner/reporter。
- `[code]` 切片只有在业务代码、UT/ST、OpenLogos verify reporter、smoke runner/reporter/dispatcher 接入均完成后才能勾选。

#### 2.24.3 CLI 覆盖预检
CLI 应提供 smoke 覆盖预检能力，供 `openlogos verify`、code completion gate 或 RunLogos driver 在 code 阶段结束前调用：

1. 读取活跃提案的 delta 或已合并规格，找出本提案新增或修改的 `logos/resources/test/smoke/*.md`。
2. 提取新增或受影响的 `SMOKE-*` 用例 ID。
3. 读取 `logos/resources/verify/smoke-results.jsonl` 或 `logos.config.json.smoke.result_path` 指向的结果文件。
4. 检查 `logos.config.json.smoke.command` 是否存在，且能运行统一 dispatcher 或包含本提案 smoke runner。
5. 对新增 smoke 用例计算 defined/executed 覆盖关系；若存在未覆盖 ID，不允许 code 阶段被标记为完成。

#### 2.24.4 诊断码
smoke 覆盖预检和 `openlogos smoke --format json` 应为 RunLogos 暴露可机器识别诊断：

| 诊断码 | 触发条件 | 建议 |
|---|---|---|
| `smoke_runner_missing` | 新增 `SMOKE-*` 用例，但未发现对应 `scripts/smoke-*`、统一 dispatcher 注册或等效 runner | 在 `[code]` 切片中实现 runner 并接入 dispatcher |
| `smoke_reporter_missing` | runner 存在，但未写入 `smoke-results.jsonl` 或写入路径与 `smoke.result_path` 不一致 | 使用 OpenLogos smoke reporter 写入配置声明的 result path |
| `smoke_cases_uncovered` | `smoke-results.jsonl` 中缺少新增 `SMOKE-*` ID 的执行结果 | 运行或修复 smoke runner，直到所有新增 ID 有真实结果 |

#### 2.24.5 统一 smoke dispatcher
推荐为项目配置统一 smoke dispatcher，例如：

```json
{
  "smoke": {
    "command": "node scripts/run-smoke.js",
    "result_path": "logos/resources/verify/smoke-results.jsonl"
  }
}
```

dispatcher 至少应支持：
- 自动发现 `scripts/smoke-*.sh`、`scripts/smoke-*.mjs` 或项目声明的等效 runner。
- 在每次执行前按项目策略清空或隔离 `smoke-results.jsonl`，避免旧结果伪装覆盖。
- 将 runner exit code、失败用例和未覆盖用例传递给 `openlogos smoke` 的 JSON 输出。
- 可按活跃提案只运行相关 runner；若无法归属，则运行全部 canonical smoke runner。

### 2.25 slice 子流程：merge 后独立切片规划环节（split-slice-planner-stage）

把"划分 `[code]` 切片"从 `change-writer` 的 plan 段（merge 前）剥离为**独立 flow 子流程 `slice` + 独立 skill `slice-planner`**，并挪到 **spec-complete 之后、implement 之前**。`change-writer` 的 plan 段（`write-tasks`）从此只产 `[delta]`/`[deploy]`、不再决定 `[code]` 切片。

- **flow 子流程 `slice`（`when: code_required`）**：置于 `merge` 与 `implement` 之间；节点 `plan-slices`（`skill: slice-planner`，`produces: tasks.md` 的 `[code]`，`done_when: tasks_code_filled`）；出口为人类门 `slice-exit`（`type: human`, `skippable: true`）。纯文档提案（无 `[code]` 产出，`when: code_required` 为假）整段跳过。
- **spec-complete 前置**：所有代码提案进入 `plan-slices` 前都必须完成 spec-complete。含 `[delta]` 提案以真实合并后的 `SPEC_MERGED` / `MERGED` 为信号；无 `[delta]` 的纯代码提案必须通过 no-delta `openlogos merge <slug>` 写入 `SPEC_MERGED`，不得仅凭 `delta_required==false` 直接空过到切片规划。
- **no-delta `SPEC_MERGED` 内容**：无 delta 时写入 JSON 或等价可解析内容，至少包含 `type:"no_delta_spec_complete"`、`reason`、`completed_at`。已有空 marker 仍可兼容读取，但新写入必须带审计内容。
- **驻留态 `spec-complete-required`**：代码提案缺少 spec-complete marker 时，`next/status` 必须停在 `spec-complete-required` 或输出等价诊断 `reason:"no_delta_spec_marker_missing"`，提示执行 no-delta merge，不得返回 `next_node.id=="plan-slices"`。
- **测试 ID 门禁 `test-id-required`**：spec-complete 已完成但无法解析本提案所需真实 `UT-*` / `ST-*` / `SMOKE-*` ID 时，`next/status` 必须停在 `test-id-required` 或输出等价诊断 `reason:"code_change_requires_real_test_ids"`，不得派发 `slice-planner`。
- **驻留态 `ready-to-implement`（label「切片待批准」）**：spec-complete 完成且测试 ID 已稳定后、`[code]` 切片循环开始前，提案停在 `ready-to-implement`，由 `slice-planner` 在 `plan-slices` 节点产出 `[code]`，切片写定后停在 `slice-exit` 门待批准；批准后进入 `coding`。
- **唯一事实源**：切几片、每片做什么，**只在 `slice-planner` 用六维打分 + 删后续证伪门决定一次**；下游 `code-implementor` 只逐片消费、不再重复打分、不再自行分批。
- **输入**：已完成 spec-complete 的 `proposal.md` 变更范围 + 已落入 `logos/resources/prd/` 的架构/场景/功能规格 + 已合并的 `logos/resources/test/*-test-cases.md` 的**真实** `UT-Sxx-..`/`ST-Sxx-..`/`SMOKE-*` ID。**禁止用占位 ID 切片**。

### 切片算法

1. **六维打分（是否大任务）**：按影响范围 / 行为复杂度 / 契约变化 / 测试规模 / 风险等级 / 不确定性六维打分；0-7 分 = 非大任务 → 单切片；≥8 分 = 大任务 → 进入垂直拆分尝试。
2. **垂直/横向判别器（选切片轴）**：给每片起名后看名字落在哪类。片名是层 / 文件 / 工种时必须重切；片名是端到端能力线 / 场景 / 独立子模块闭环时才合格。
3. **删后续证伪门**：拟好 N 片后逐片自问：(a) 删掉后续切片只做当前片，全量 `openlogos verify` 能绿吗？(b) 当前片是否端到端可观察？任一为否即向前合并。逐片结论必须写入 `[code]` 开头。

**唯一交付物**：`tasks.md` 的 `## [code]` section。它包含删后续结论、真实测试 ID 标注、业务代码 + 测试 + reporter + 必要 fixture/golden 的闭环要求。`slice-planner` 不产 `proposal.md`、不产 `[delta]`、不写业务代码。

### 2.26 GUI 项目提案阶段前置 UI/UX 原型确认（proposal-ui-ux-first）

**目标**：对已 `launched` 的 **GUI 产品项目**（网站 / 桌面应用 / 移动 App），把 UI/UX 确认**前移到「批准提案」门**——在提案阶段就产出界面原型，使用户在批准提案时（**面板已渲染原型的前提下**）连界面一起确认，避免「批准后自动实现才发现界面不对」的高成本返工。**复用现有 `plan-exit`（批准方案）门，不新增门态、不新增确认标记、不新增 `ui/` 目录。** 非 GUI 项目（纯 CLI / API / Skills）整个特性不启用、流程零改动。

本节只定义 openlogos 侧的**功能规格边界（契约）**；driver 侧的 producer dispatch / 面板原型渲染 / provenance 写入归 runlogos 关联 change `ui-ux-first-panel`，本节不含其实现。

#### 2.26.1 原型作为 page-design delta 产出（不新增 `ui/` 目录）

- 判定「本次动了界面」后，change-writer 在**提案阶段**用 `ui-ux-pro-max` 设计系统产出界面原型，**原型直接作为 page-design delta** 写入 `logos/changes/<slug>/deltas/prd/2-product-design/2-page-design/<模块>-NN-<slug>.html`。`<模块>` 为项目已登记的模块 id：新原型通常用提案所属模块的前缀，更新其他模块已有的原型时用该模块的前缀（§2.119.7）。
- 原型为**裸 HTML**（可直接 iframe 渲染），须覆盖本次变更的**关键几屏 + 各交互状态**（如空态 / 加载 / 正常 / 错误 / 边界态）。
- `design-system.json`（ui-ux-pro-max 令牌）作为**审计产物**留在提案目录 `logos/changes/<slug>/`，供追溯「原型出自设计系统」；它不是 page-design delta、不落入 resources。
- **不新增 `ui/` 目录、复用现有 delta 路径映射**：原型走**现有 delta 路径**——面板已用 `readDir(deltas/**/*)` 列出可直接渲染；`deltas/prd/**` → `logos/resources/prd/**` 的现有路径映射仍复用（原型落入原型图文件夹，先例 `core-03-release-page-prototype.html`）。但原型落盘**不经由 merge 拷贝步骤**（不复用 `scanDeltas` 拷贝原型资产），而由**专用事务落盘入口 `commitVerifiedPrototypes()`** 完成：**严格模式下先重算并校验 hash，再原子提交**；**merge-executor 绝不触碰原型资产**。
- `proposal.md` 保持 markdown 结构不变，避免打断 CLI / runlogos 对 proposal 的解析。

#### 2.26.2 UI/UX 变更声明段（proposal.md 内机器可读声明）

- `openlogos change` 为已 `launched` 的 **GUI 项目**生成的 `proposal.md` 模板注入一节「UI/UX 变更声明」，机器可读地声明本次动没动界面 + 原型页清单：
  - `ui_impact`：布尔，声明本次是否触及界面。它是「本次动没动界面」的**权威意图源（单一事实源）**。
  - `design_system_mode`：枚举 `generated | fallback`，机器可读地声明原型出自 ui-ux-pro-max 设计系统（`generated`）还是通用风格降级兜底（`fallback`），见 2.26.10 与 2.26.7 的对账口径。
  - **声明页清单（结构化记录，非「页面名 → 文件」的自由文本）**：一个数组，每一条为一个页面记录，字段：
    - `id`：清单内**唯一**标识（用于稳定引用该页）。
    - `prototype`：预期原型文件的 **basename**，形如 `<模块>-NN-<slug>.html`——`<模块>` 必须是 `logos/logos-project.yaml` 中已登记的模块 id（不限于提案所属模块；读不到模块清单时只接受 `core`，见 §2.119.7）、**仅允许 basename**（禁止 `..`、禁止任何子目录分隔符）、扩展名**必须为 `.html`**、在全清单内**唯一**。
    - `description`：该页 / 屏幕的用途描述（人读）。
  - **对账按精确 basename 集合比较**：以「声明清单的 `prototype` basename 集合」对比「`2-page-design/` 下实际原型文件的 basename 集合」，**重复、额外、缺失任一情况均判失败**。
  - `PLAN_APPROVED` 的 `pages` 与 `hashes` **复用同一 basename 作为键**（`hashes` 的键即各页 `prototype` basename），三方对账全程以该 basename 键对齐。
- **仅 GUI 项目注入该段**；非 GUI 项目（`product_type` 非 GUI 类）不注入，特性不启用。
- 该声明段是下游 `flow-derive` / guard / 面板 / checker 的**唯一意图事实源**：不引入第二处判定，避免 `ui_impact` 与文件存在性各说各话。
- **缺段 = 安全默认 `ui_impact:false` + lint 警告（口径合流，fix-ui-declaration-source-skew-and-missing-degate）**：消费侧 `parseUiUxDeclaration` 对缺段本就定义「安全默认 `ui_impact:false`」；change-lint L7 对 GUI 项目缺段报**警告**（`ui_declaration_missing`，不进入 merge 准入违规集合）并按同一安全默认派生 `ui_impact:false`（语义细则见 §2.83）。产出侧规则不变：GUI 项目的 producer **严禁删除**脚手架生成的声明段（`skills/change-writer/SKILL.md` §Step 6 补充二 ①）；声明段**在场但**损坏或 `ui_impact` 非布尔仍 fail-closed 违规。

#### 2.26.3 「动没动界面」三层判定（plan 阶段执行、去循环依赖）

- **判定主体与时机**：判定在 **plan 阶段由 change-writer 执行**（非 merge 后、非扫描 delta 内容）。
- **判定依据**：**提案意图 + 项目 `product_type` + `tasks.md` 已规划的 `[delta]` 目标**，**而非扫描尚不存在的 delta 文件内容**（在 plan 阶段无 delta 可扫，「先 delta 还是先原型」构成循环依赖，故废除「扫 delta 内容兜底」表述）。
- **三层落地**：
  1. change-writer 依 `product_type` 与提案意图**声明** `ui_impact`。
  2. **自检**：`tasks.md` 的 `[delta]` 目标是否命中 `2-page-design/`，或命中**含交互变更**的 feature-specs；命中即**强制判为「动了界面」**（`ui_impact:true`）。
  3. **可选多 agent 复核**：默认**关**，可由 driver 派发。
- 据此判定后再产出原型，全链路无循环依赖。
- **判定容错优先流程平滑**：作为增益功能，判错代价可控（顶多多画一次或退回重设），不追求绝对严谨。

#### 2.26.4 复用 `plan-exit` 批准门与「批准即 UI 确认」的前提

- **看界面不是一道新关卡**：它挂在「批准提案」这一现有动作上，**复用现有 `plan-exit`（批准方案）门——不新增门态、不新增确认标记文件**。
- 原型产出是 **plan 节点门前的普通内容生成**，授权状态与「写 `proposal.md` / `tasks.md`」**完全相同**（不新增授权、不新增门）；唯一人类确认点仍是 `plan-exit`。
- **「批准 == UI 已确认」这一等价仅当面板实际渲染了原型时成立**（F4）：
  - **渲染面板**：用户批准提案 / 启动全自动 / 让 driver 进下一步，即构成 **UI 视觉确认**；面板在批准时记录「已展示原型」provenance（`ui_prototype_rendered` + `pages` + `hashes`）。
  - **旧面板（不渲染，仅把 `.html` 按文本列出）**：该批准**只是普通方案批准、不构成 UI 视觉确认**；方法论**不宣称 UI 已确认**，给出 **advisory 提示但不阻断**（延续「不阻断」立场）。这是既有批准事件上的溯源属性，**不是新门 / 新确认标记文件**。
- **过渡期指引**：建议 runlogos 渲染升级**先于** GUI 团队依赖本前移价值发布；未升级前用户可直接打开原型 `.html` 自行确认。
- **原型任务勾选不构成离开 plan（fix-prototype-plan-approval-state）**：`tasks.md` 的 `[delta]` checkbox 只表示执行进度，**不是批准记录**。GUI 模块 `ui_impact:true`、`deltas/` 下**仅有** `2-page-design/*.html` 原型、且 `PLAN_APPROVED` 不存在时，无论原型任务是零勾选、部分勾选还是全部勾选（含 `[delta]` 只规划原型且已全部勾选的合法计划），`proposal_step` 均为 `ready-to-delta`（plan 出口门前），**不得**派生为 `delta-writing` 或 `ready-to-merge`；`plan_state` 按 `spec/cli-json-output.md` 既有派生规则输出 `plan_approved=false`、`plan_gate_pending=true`。
  - **离开 plan 只有两条途径**：plan-exit 被消费并写入 `PLAN_APPROVED`（`next --auto` 自动消费，或渲染面板批准），或出现非原型规格 delta（既有 ordering 例外，见 `spec/flow-spec.md`「ordering 例外与 flow-derive 判据」）。
  - **批准之后沿用既有完成语义**：`[delta]` 未全部完成为 `delta-writing`，全部完成为 `ready-to-merge`。
  - **不受影响的范围**：非 GUI 模块或 `ui_impact:false`（判据逐字节不变，含「`[delta]` 已勾但零 delta 文件」仍为 `delta-writing`）；`[delta]` 零勾选分支；含非原型 delta 的提案；位于 `[delta]` 判定之前的合并 / 验收 / 部署等阶段。`plan_approved` 的投影口径（`PLAN_APPROVED` 存在或已离开 `ready-to-delta`）不变。

#### 2.26.5 plan 阶段写入 allowlist（仅放行原型路径）

- plan-exit 门**前**，写入范围**显式放行且仅放行** `deltas/prd/2-product-design/2-page-design/*.html` 这一原型路径；其余 `deltas/**` 在 plan 阶段仍**禁止写入**。
- 该 allowlist 与「plan→spec→code 时序」「SessionStart `writing` / `ready-to-delta` 分支的 GUI + `ui_impact` 例外文案」三者**口径一致**：仅 GUI 项目 + 本次触及 UI 时允许在 plan 阶段产出 page-design 原型 delta，其余 delta 仍禁于 plan 阶段。

#### 2.26.6 producer dispatch 契约（契约由 openlogos 定，实现归 runlogos）

- driver 在 plan 节点、当判定「动了界面」（`ui_impact:true`）时，**派发 change-writer 在 plan-exit 前产出逐页原型** 的 dispatch 契约由 **openlogos spec 定义**；**driver 实现归 runlogos 关联 change `ui-ux-first-panel`**（本节不含实现）。
- **producer 责任 = 优先调用 ui-ux-pro-max（`generated`，产逐页原型 + `design-system.json` 令牌）；不可用（如 Python3 缺失）时按 fallback 契约兜底**（`fallback`，产通用风格逐页原型、**不产令牌**、填非空 `design_system_fallback_reason`），见 2.26.7 / 2.26.10。**不得**因渲染 / 令牌能力缺失而无条件卡死或强求令牌。
- 该 change 为**必须交付的关联件（非可选）**：本特性核心视觉确认价值 = openlogos 契约 **且** runlogos 实现，二者缺一即不成立。

#### 2.26.7 收敛判定（done_when：逐页非空 + 令牌 + 三方对账）

- 原型节点收敛条件**按 `design_system_mode` 分档**（fail closed：缺字段 / 非法值一律判 fail）：
  - `generated`：UI/UX 变更声明段**声明的每一个页面**在 `2-page-design/` 下都有**对应的非空原型文件**、声明清单 basename 集合 == 产出文件 basename 集合，**且**提案目录存在**合法非空**的 `design-system.json`（ui-ux-pro-max 令牌）。不是「至少存在一个文件」的弱收敛。
  - `fallback`（降级兜底）：仍要求**逐页非空** + 声明清单 == 产出文件一致；**不要求 `design-system.json`**（降级不产令牌），但**必须**在声明段填写**非空** `design_system_fallback_reason`（如「Python3 缺失」）。满足即收敛通过，**不阻塞**。降级模式下**禁止伪造设计系统令牌**（不得写占位 / 伪造的 `design-system.json`）。
  - **其它取值 / 缺 `design_system_mode` / `generated` 却无合法令牌 → fail closed**（判未收敛，advisory）。
- **完整 ground truth（三方对账）**——权威三元组必须一致：
  1. `proposal.md` 声明段的 `ui_impact` + **声明页清单**；
  2. `2-page-design/` 下实际产出的原型文件；
  3. merge 落盘 / 面板渲染的对象。
  **声明清单 == 产出文件** 为完整性判据；不一致 = 节点未收敛（advisory）。
- **producer 交付责任与残差（如实标注）**：producer = change-writer（driver 派发），**优先调用 ui-ux-pro-max 产出逐页非空原型 + 令牌（`generated`）；不可用（如 Python3 缺失）时按 fallback 契约产通用风格逐页非空原型、不产令牌、填非空降级原因（`fallback`）**；该责任由 change-writer skill + UT/ST + 验收执行与校验。**残差**：`generated` 支下「HTML 是否*真出自* ui-ux-pro-max」除 `design-system.json` 令牌可追溯外**无法纯机器证明**，属既有 acceptance 口径下的**荣誉制 + 令牌追溯**限制（如实记录、非遗漏）；`fallback` 支不产令牌，依 `design_system_mode: fallback` 如实标注为降级产物。

#### 2.26.8 「批准即确认」的 provenance 契约与防漂移（仅 `ui_impact:true` 有意义）

- **载体与向后兼容**：provenance 落在 **`PLAN_APPROVED` marker 的可选 JSON body**。`PLAN_APPROVED` **存在性语义完全不变**——存在即门已过、**空 marker 仍合法**；provenance 是**可选叠加字段**，缺失 / 空 body ⇒ 安全默认「不宣称 UI 已确认」。即 `PLAN_APPROVED` 是「存在性 marker + 可选 provenance body」的**向后兼容超集**，非破坏性重定义。
- **body 结构**：`{ ui_prototype_rendered: true, pages: [...], hashes: { "<file>": "<sha256>" } }`——记录**批准时刻**确认的原型文件清单与逐文件内容 hash。
- **防批准后漂移（阻断，非仅 advisory）**：下游（merge / implement）**重算 hash 比对**；任一不匹配（原型在批准后漂移）⇒ **该 UI 确认作废，且对 `ui_impact:true` 变更阻断其交付前进**。阻断方式**复用现有 `plan-exit` 门的「批准内容变更即批准失效」完整性语义**（原型 hash 变了 → 批准过期 → 必须**重新批准**才能继续），**不新增门**。
- **判定分支**：`ui_prototype_rendered:true` 且 **hash 全匹配** = UI 已确认、放行；**hash 失配** = 确认作废 + 阻断（重批前不前进）；缺失 / false（旧面板 / 未渲染，非漂移）= 不宣称 UI 已确认、记 advisory、不阻断。
- **适用范围**：仅 `ui_impact:true` 提案要求这些字段有意义；`ui_impact:false` 不涉及。

#### 2.26.9 严格性以「持久化批准记录」为键，绝不因会话 capability 缺失降级（F4 R7 红线）

- **模式选择（plan-exit 之前）** 才读会话 capability（runlogos 写的 `logos/.session-capabilities.json`，例 `{"ui_prototype_render": true}`）：就绪 → 渲染确认模式（要求 provenance + hash）；缺失 → 降级模式（不 claim UI 确认、advisory 不阻断）。这是该 capability 文件的**唯一**合法用途。
- **强制语义（plan-exit 之后：merge / 落盘 / 落盘后复核）一律以持久化 `PLAN_APPROVED` provenance 为键，不再读 session capability**：
  - **批准记录含 UI provenance**（`ui_prototype_rendered:true` + `pages` + `hashes`，即曾走渲染确认路径）⇒ **所有 merge / 落盘 / 落盘后复核入口永久 fail closed**：`hashes` 必须存在且完好、逐文件重算匹配；缺失 / 损坏 / 失配一律拒绝（非零退出、不生成 `MERGE_PROMPT`、不写 resources、不写 `SPEC_MERGED`）。**当前会话 capability 文件缺失 / 过期 / 被清理一律不得降级**——「曾渲染确认」的证据已固化在批准记录里，易失会话态无权推翻它。
  - **批准记录明确为 legacy/degraded、或旧空 marker 且无任何「曾渲染确认」证据** ⇒ 才走 F3 向后兼容 advisory 放行（不要求 `hashes`、不阻断）。
  - 判据由 `ui_impact` **与 `PLAN_APPROVED` 内容**共同决定；提示前 / 落盘时 / 落盘后三处**一致按此**，杜绝三处复用同一「capability 缺失即降级」错误分支而一致放行。

#### 2.26.10 Python3 降级（不阻塞）

- ui-ux-pro-max 依赖 Python3；**Python3 缺失时以通用风格兜底并在提案标注「未走设计系统」**，**不阻塞、不报错**。
- **机器可读降级声明**：降级时声明段写 `design_system_mode: fallback` + **非空** `design_system_fallback_reason`（如「Python3 缺失」）。据此，checker **不再对降级产物强制要求 `design-system.json`**——从而消解「降级不产令牌、却强制要 `design-system.json` → 永远卡死」的矛盾。
- 降级产出的原型仍作为 page-design delta 落盘：满足**逐页非空** + **声明清单 basename 集合 == 产出文件 basename 集合**即收敛通过、**不阻塞**；缺 `design-system.json` 令牌追溯属预期（对账时依 `design_system_mode: fallback` 如实标注为降级产物），**不判 fail**。
- **fail closed 边界**：`design_system_mode` 缺失 / 取非法值，或 `generated` 却无合法非空 `design-system.json`，或 `fallback` 却缺 `design_system_fallback_reason` ——一律判 fail（不放行）；**禁止在降级模式伪造设计系统令牌**。

### 2.27 存量项目逆向建种子基线（brownfield-adopter）

#### 2.27.1 目标

存量项目 `adopt` 接入后直接进入首个普通 change，由 S39 按本次触达的 feature/scenario 形成需求、场景、API/DB 与测试闭包；不要求先建立全项目种子基线。`brownfield-adopter` 继续作为用户或宿主**显式选择**的 eager seed 加速器，只生成可验证的现状快照，不能替代正式规格闭包。存量代码 grandfather 豁免，不要求回头符合 spec。

#### 2.27.2 唯一 producer 边界（adopt 只初始化，AI driver 才逆向扫描）

- `openlogos adopt` **只做确定性本地初始化**，可为兼容既有消费者写入 `baseline_seed_state: required`；它不启动 Codex/Claude/RunLogos、不选模型、不授代码库读取范围、不产逆向内容，完成后的默认主动作是 `openlogos change <slug>`。
- 逆向扫描的**唯一 producer 是 AI 会话/driver**，但只在用户或宿主显式选择 eager seed 后派发 `brownfield-adopter`；`required|partial` 状态本身不得触发自动派发。producer 写 run staging，经 `openlogos baseline-seed commit` 由 CLI 计算并写 `partial|seeded`；producer 不直接改 YAML、不直接写目标目录。
- **能力降级**：CLI-only、`--ai-tool other`、非交互 CI 或 AI 能力缺失时，可输出显式 seed 的可复制旁路提示并保持兼容状态，但仍必须允许直接创建 change，绝不声称基线已建立。
- **失败原子性**：adopt 初始化与可选逆向扫描解耦。尚未进入 commit journal 的扫描失败保持当前 `required|partial`、允许重试、不回滚已初始化的 `logos/`；未提交 staging 不进入 effective view。若存在未终结 journal，则必须先在模块锁内恢复；无法恢复时硬报 `baseline_commit_in_progress`，不得读取 resources/index/coverage 或继续 change。
- JSON `status` 的正常成功契约仍可把 `baseline_coverage.state` 映射为 `required|partial|seeded`；恢复门通过后这三态都只作旁路信息，不改变无提案时的 change 主动作。

#### 2.27.3 种子基线内容（只含可验证事实，不写 PRD）
- 产物 = system-map（模块图 / 入口 / 依赖）+ **场景候选清单**（启发式逆向），只含可从代码忠实验证的事实。
- **不写 PRD / 意图类文档**（意图无法从代码忠实还原）。
- 每份产物含具名章节 `## 逆向基线来源`，内含 `candidates[]` 注册表（一文档可含 N 个候选）：每候选 `key` / `state`（active|tombstone|retired）/ `verified: false` / `aliases[]` / `superseded_by[]` / 审计字段；`provenance` 为**派生值**（由 `verified` + `state` 推出，非独立存储），不构成第二个真相源。

#### 2.27.4 provenance 权威载体 = 文档内具名章节（非 YAML frontmatter）
- 权威载体是文档内**具名章节** `## 逆向基线来源`，因为它是 `MODIFIED` delta 可原子寻址/替换的单位。
- `logos-project.yaml` 为**派生索引**，携 `source_hash` + 生成时间，只读该章节；索引缺失/过期/解析失败时降级输出 `unknown`/`stale`，不输出貌似精确的百分比。

#### 2.27.6 覆盖率：tombstone 分母法（不虚增）
- 规范键 `key = <module>::<sha256(normalize(anchor))[:12]>`（hash 形式，可读 slug 只进 `anchor`/`display`）；候选携 `aliases[]`（重命名/移动不新建）、`superseded_by[]`（合并/拆分旧键留存并 tombstone）、扫描器版本升级经事件日志 migration map 继承旧 key。分母 = `active ∪ tombstone`、`retired` 不计入；零分母报 `n/a`。详见架构 `core-06-provenance-data-model`。
- **分母 = 存活候选 ∪ 未经人工确认的 tombstone**；重扫删除/合并的候选转 tombstone 仍留分母，仅人工确认的废弃/合并事件才移出。**分子 = module 下 `human-verified` 候选数**。`coverage = human_verified / (存活 + 未确认 tombstone)`。⇒ 无人工动作分母不缩小，百分比不因删除上升。
- `status --format json` 另单独输出 `human_verified_delta`，禁止把分母波动解读为新增人工确认。

#### 2.27.7 存量迁移保守
- 存量 provenance 迁移**保守逐产物**：缺 `## 逆向基线来源` 章节的既有文档标 `unknown`/`legacy-unclassified`（不降级人工文档、不虚构逆向基线），无产物不创建 provenance；迁移幂等、写前备份、失败可恢复、旧版 CLI 忽略未知字段。这是持久化元数据迁移。

#### 2.27.8 种子状态提交协议：`openlogos baseline-seed`（CLI 唯一写入入口，两阶段 staging，F7）
`baseline_seed_state` 的**唯一合法写入路径**是新增 CLI 命令 `openlogos baseline-seed`——AI/driver/skill **绝不直接改 YAML、也不直接把产物写入目标 `logos/resources/`**，只经此命令让 CLI 校验后原子写状态与目标文件。采**两阶段 staging** 结构，消除「begin 在产物存在前索要内容 hash」的自相矛盾：

- **`openlogos baseline-seed begin --module <id> --manifest <path> [--format json]`**：扫描开始时 producer 提交**逻辑产物计划**（**不含内容 hash**，因产物字节此刻尚未生成）：`{ module, expected: [ { kind, target_path, candidate_keys:[...] } ] }`。CLI 对计划做 schema 与安全校验后签发 `run_id`、创建 run 私有 staging 目录 `logos/resources/verify/baseline-seed-runs/<run_id>/staging/` 并持久化 run 记录，返回 `run_id`。校验规则（不满足即非零退出、拒绝）：
  - **必需 kind 集合**：`expected` 至少覆盖 `system-map` 与 `scenario-candidates` 两类（防「少报单项 manifest → 误 seeded」）；`kind` 取受控枚举。
  - **路径安全**：`target_path` 必须为**项目根相对路径**且位于允许的逆向基线目录（`logos/resources/` 下约定基线区），**拒绝**绝对路径、`..`、符号链接逃逸、重复路径。
  - **不改写现有状态**：`begin` **不下调** `baseline_seed_state`——`partial` 保留至新 run 首次有效 commit（仅 `adopt` 写初值 `required`、`commit` 写 `partial`/`seeded`）；同模块此前未完成 run 标 `superseded`。
- **`openlogos baseline-seed commit --module <id> --run-id <id> [--format json]`**：Skill 已把产物写入该 run 的 **staging** 后调用。CLI 对 **staged 实际字节**逐项校验：内容 sha256、`## 逆向基线来源`/`candidates[]` schema 合法、**staged `candidates[]` 的 key 集合与 manifest 该项 `candidate_keys` 逐项一致**、路径安全复检。分类 `committed`/`missing`/`invalid`；仅当**必需 kind 齐全且全部 expected 合法**时，才把 staged 文件**原子提交**到 `target_path` 并写 `baseline_seed_state: seeded`；**≥1 合法但未全/必需 kind 不齐 → `partial`（不提交不完整集合为权威）；0 → 保持当前状态**。CLI 是唯一状态写入者。
- **`openlogos baseline-seed status --module <id> [--format json]`**：只读当前 run、staging 进度与状态，供恢复/重试决策。

**完整性权威**：`seeded` 仅在必需 kind 齐全且 manifest 全部 expected 合法时成立——单产物 manifest、少报 manifest、单文件落盘**均不得**被判「全部完成」。**多文件崩溃一致性（commit journal + 恢复门，见架构 §4.4）**：`commit` 跨多个目标文档 + 派生索引 + `baseline_seed_state` YAML，经持久化 journal `prepared→committing→committed`（**状态最后写**、journal 阶段/进度自身原子写）在**模块级事务锁**下提交。`committing` 期间物理目标可能半新，故**不对直接按路径读取的人工/Skill 宣称原子可见**；而以**恢复门**保证机器一致性：`status`/`next`/覆盖率重算/index 扫描/派生器在读目标或算覆盖率前必须取模块锁 + 检测未终结 journal → **先恢复**、否则返回 `baseline_commit_in_progress`（`verify` 删除软告警后已不读基线候选、不参与恢复门） 且不把当前集合当权威（即便 prior 曾 `seeded` 也不复用）。恢复按每目标 on-disk hash 与 journal old/new 重判态：`prepared`→回滚、`committing`+staging 完好→前滚补齐、`committing`+staging 缺失→按 backup 回滚；`seeded` 当且仅当完整新集合 + 索引在盘。**幂等/并发/恢复**：同 `run_id` 重复 commit 依 staging + journal 重算、结果一致、不重复计数；`stale`（被 superseded）/未知 run_id/路径逃逸/`candidate_keys` 不匹配拒绝（非零退出 + `error` 码 `stale_run`/`unknown_run`/`path_escape`/`candidate_key_mismatch`/`missing_required_kind`）；同模块并发 run 由锁互斥；**带未终结 journal 的 run 持恢复优先权，新 `begin` 必须先在锁内跑其恢复再 supersede**。**退出码/JSON envelope**：协议错误非零退出；成功（含 `partial`）退出 0，JSON `{ ok, run_id, module, baseline_seed_state, committed, missing, invalid }`。

#### 2.27.9 `partial` 恢复态契约 + 与活跃提案的优先级（next/status 行为，F8）

`partial` 是可选 eager seed 的**持久化恢复态**（扫描中断后保留、用户可重试），必须有确定且唯一的用户可见行为；但它不是 change 前置门，也不得成为 adopted 项目的默认主动作：

- **展示**：`status`/`next` 可在人读补充说明中显示「可选现状扫描尚未完成」，JSON `baseline_coverage.state=partial`、`incomplete=true`；不得把覆盖率或 seed 恢复写成唯一下一步。
- **与提案前沿的优先级**：
  - **无活跃提案**（无 guard）：主 `action`/`next_node` 指向 `openlogos change <slug>`。可提交 open run 时，`commit --run-id <id>`；无可提交 run 时，重新 `begin`，二者都只作为结构化 `baseline_coverage.recovery`/`optional_action` 非阻断诊断。
  - **有活跃提案**（guard 存在）：`next` 主 `action`/`next_node`/`proposal_step` 保持该提案真实前沿；partial 恢复同样只作旁路 advisory，不改写前沿、不阻断 change。
- **`incomplete` 字段 shape（稳定不分叉）**：`baseline_coverage` 正常出现时 `incomplete` **恒存在为布尔**——`state==partial` 时 `true`，`required`/`seeded` 时 `false`（不省略）；`partial` 下不得用已落盘候选当最终分母算精确百分比。
- **重新 begin 不回退 partial**：从 `partial` 重新 `begin` 只创建新 run（旧 run `superseded`），`baseline_seed_state` 保留 `partial`，直到新 run 首次有效 `commit` 才转 `partial`/`seeded`；不因 `begin` 回退到 `required`。
- **未终结事务不是 partial 成功分支**：`prepared`/`committing` 等 journal 必须在同一模块锁内、任何 resources/index/coverage 读取前先恢复。无法安全前滚或回滚时非零返回 `baseline_commit_in_progress`，不输出正常 seed/coverage/action，也不得运行 legacy 状态派生 helper。
- **边界**：安全 `partial + 索引 stale`（`freshness=stale` 且 `incomplete=true`，主动作仍为 change）、安全 `partial + 无产物`（可选引导重跑，状态仍 `partial`）、安全 `partial + 活跃提案`（proposal 前沿为主）、`重试成功 → seeded`、`重试再失败且未进入 journal → 保持 partial`。`status`/`next` 对同一安全 `partial` 的状态与诊断必须一致。

#### 2.27.10 扫描侧候选采信：alias-aware canonical 重算（provenance-scan-canonical-recompute）

修复 issue「provenance 扫描器把指南文档里的示例章节当真实候选」。provenance 读侧（`## 逆向基线来源` 扫描器）此前仅以 `key.startsWith("<module>::")` 前缀采信候选，与写侧 `baseline-seed`（§2.27.8 的 `key === candidateKey(module, anchor)` 重算校验）强度不对齐，导致文档/教学示例里"语法真、语义假"的编造候选被当成真实 provenance 迹象。

- **采信判据收紧为 canonical 重算（与写侧对齐）**：扫描器采信一候选，当且仅当 `key === candidateKey(module, anchor)` **或** `key === candidateKey(module, alias)`（任一 `alias ∈ aliases[]`）。格式合法但 hash 失配的编造/示例 key 不再被采信。
- **必须 alias-aware**：`aliases[]` 语义是旧 anchor、改名后 `key` 保持稳定（见 §2.27 与架构 core-06 §三 身份继承）。故判据取「当前 anchor ∪ aliases 任一可重算命中」，以保留改名继承 / tombstone / superseded 的合法候选；单用当前 anchor 会误杀。
- **读侧全链一致受益**：`feature-backfill` 候选查询、`buildBaselineCoverage` 覆盖率分母/新鲜度均按此不变量过滤——含 `## 逆向基线来源` 示例章节的文档（如存入 `reference/` 的官方指南）不再让 `feature-backfill` 对 `core` 硬报错，也不再让幽灵候选进覆盖率分母或把 freshness 打成 stale。
- **零新约定、不改结构**：不新增 `candidates[]` 字段、不改覆盖率口径、不改 provenance 派生；合法基线项目行为逐字节不变。

#### 2.27.11 legacy 缺省语义三入口统一 + sync 迁移落盘（baseline-seed-legacy-default-unify）

legacy adopted 项目（`bootstrap: adopted` 且 YAML 无 `baseline_seed_state`）在 `next`、`status` 与 `baseline-seed` 三入口继续使用一个缺省状态裁决，但该裁决只允许在 journal 恢复门成功后的**正常路径**执行；不可恢复事务不属于“缺省状态”分支。

**统一缺省派生规则（唯一裁决，废除 `unknown` 第三态）**：

```text
effectiveBaselineSeedState(root, moduleId, explicit) → { state, legacy }
  explicit 存在            → { state: explicit, legacy: false }
  缺省（legacy）：
    有候选 ∧ 有安全 open run → { state: partial,  legacy: true }
    有候选 ∧ 无 open run     → { state: seeded,   legacy: true }
    无候选                   → { state: required, legacy: true }
```

- **恢复门先于 helper**：调用方必须先在模块锁内检查并恢复 `prepared|committing` journal。只有不存在未终结 journal或已成功恢复，才可调用 `effectiveBaselineSeedState`、扫描候选/open run、读取 resources/index/coverage。无法前滚或回滚时非零返回 `baseline_commit_in_progress` 通用 error envelope；只可携最小安全 module/run/journal 诊断，不输出正常 `modules[]`、`baseline_seed_state`、coverage、action 或 suggestion，也不得猜测枚举。
- **单一事实源**：恢复成功后，该 helper 是 `next`、`status`、`baseline-seed` 状态机唯一的 legacy 缺省权威；禁止本地 `?? 'required'`、私有 `effectiveAdoptedState` 等第二套规则。`legacy:true` 仅表示 YAML 尚未落盘。
- **候选/open run 判定**：“有候选”是 `scanModuleCandidates` 对已合并权威文档扫描的合法候选数大于 0；“有安全 open run”是同模块存在 `status:open` 的 run record 且无未终结 commit journal。staging 内容不作为已合并候选。
- **读锁纪律**：helper 的文档与 run 读取必须与恢复门处于同一模块锁区间，或复用外层已持锁上下文，防止门检查后锁外读取形成 TOCTOU。
- **正常路径无 `unknown`**：恢复成功的正常成功 envelope 中，`baseline_seed_state` 只取 `required|partial|seeded`；`required` 与安全 `partial` 都不阻断 change，显式 seed 只作旁路可选动作。
- **sync 迁移落盘**：`openlogos sync` 仅在恢复门成功后，对 adopted（含历史 `skipped` 兼容读取）且无字段的模块调用该 helper，并把显式枚举与派生依据写入 `logos-project.yaml`/changes。已有显式值不覆盖；历史布尔迁移保持；迁移幂等、写前备份。恢复失败不扫描、不迁移、不写 YAML。
- **status JSON 边界**：正常成功时 adopted 模块恒输出 `modules[].baseline_seed_state`；不可恢复 journal 时只返回上述错误 envelope，恒输出契约不适用。

### 2.28 status / next 机器契约自描述（contract 版本握手 / step_meta / facts，contract-self-description）

**目标**：让 `status` / `next` 的机器契约**自描述**——driver 需要的阶段语义与确定性事实由 CLI 权威输出为结构化字段，消灭消费方的本地世界模型（本地步骤枚举表、私有 marker/文件解析、重投安全 allowlist）。拍板原则：宁慢勿错杀——多等 5 分钟看门狗远好于误杀健康 run，一切措辞与设计冲突以此裁决。

**contract 版本握手**：

- status/next 的 `data` 顶层新增 `"contract": {"version": "1.0.0"}`（语义化契约版本，独立于 CLI 版本）。
- SemVer 规则：**major** = 必填字段删除/改义、闭合枚举语义变化（含移除值）、既有字段挂出判据变更；**minor** = 向后兼容扩展（新增可选字段、闭合枚举新增值）；**patch** = 不改形态与语义的澄清。
- 版本-schema 一一映射：`spec/schema/status.schema.json`、`spec/schema/next.schema.json`（内嵌契约版本号，随 npm prepack 打包）；响应 `contract.version` 与打包 schema 版本一致，CI 校验。
- 消费方约定（规范性引用，验收归 runlogos R5）：未知 major / 缺 `contract` 字段 → 保守模式（仅 next 驱动普通推进 + 看门狗，启发式判定降级为仅观察）；契约内任何枚举遇未知值 → 保守分支。

**step_meta 与步骤注册表**：

- `modules[].active_change.step_meta = {"phase", "kind"}`；`phase ∈ pre-implement|implement|post-implement`；`kind ∈ produce|gate|command-required|residency`。
- 唯一铸造点 = `cli/src/lib/step-registry.ts`（收敛 `detectProposalStep` 与 `detectProposalStepViaFlow` 双镜像及 status/next 覆盖点）；CI lint：字面量赋 proposal_step 不经注册表 → 测试失败。
- 全量注册表（**不新增 proposal_step 枚举值**）：

| proposal_step | phase | kind |
|---|---|---|
| writing | pre-implement | produce |
| ready-to-delta | pre-implement | gate |
| delta-writing | pre-implement | produce |
| ready-to-merge | pre-implement | gate |
| merge-generated | pre-implement | command-required |
| spec-complete-required | pre-implement | command-required |
| test-id-required | pre-implement | residency |
| ready-to-implement | pre-implement | residency |
| coding | implement | produce |
| ready-to-verify | implement | command-required |
| verify-failed | implement | residency |
| verify-passed | post-implement | residency |
| ready-to-deploy | post-implement | gate |
| deploy-done | post-implement | residency |
| ready-to-smoke | post-implement | command-required |
| smoke-passed | post-implement | residency |
| smoke-failed | post-implement | residency |
| implementing（旧兼容） | implement | produce |
| in-progress（旧兼容） | implement | produce |

- `step_meta` 不构成第二枚举——phase/kind 为小闭合枚举，且契约明文规定消费方遇未知值必须走保守分支。

**facts 权威事实块**：

- `modules[].active_change.facts = {"spec_complete", "slices_planned", "slices_approved", "code_required", "has_delta_tasks", "verify_pass"}`（全布尔，仅活跃提案时输出）。
- CLI 权威计算：spec_complete = SPEC_MERGED/MERGED 在场；slices_planned = tasks.md `[code]` 含真实脱占位条目；slices_approved = SLICES_APPROVED marker 在场；code_required / has_delta_tasks 沿现行判定；verify_pass = VERIFY_PASS marker。单一事实源在 CLI，driver 的自读/私有解析降级为低版本 fallback。
- facts 与 `loop_state` 激活判据**同源**（同一份计算，不允许两处实现），driver 可直接从 facts 读出「implement 是否已进入」。

**golden 与不变量破坏声明（主动破例）**：新增 `data` 顶层 `contract` 对象打破「data 顶层逐字节不变（golden 零漂移）」——全部 9 个 golden 基线快照重拍，破坏性集中在此、随大版本发布；`active_change` 新增 `step_meta` / `facts` 走 `spec/cli-json-output.md` 既有可控扩展口径（仅有活跃提案的 golden 重拍，无活跃提案项目零漂移）。

**验收边界**：本项目只验**生产者契约**——注册表/step_meta/schema 三方同步；`pre-implement 步骤不输出 loop_state` 的反面锚（漂移注入 `x-future-step` 生产者一致性测试）；`contract.version` 与打包 schema 一致。消费方保守模式 / 零误杀 / suspect 可逆态验收归 runlogos R5 提案；双向契约测试是跨仓总方案完成定义。

### 2.29 feature 功能分组层（add-feature-model）

在 module（部署/生命周期单元，粗）与 scenario（单一时序，细）之间引入**可选的 feature（功能）分组层**，补上缺失的轻量组织/导航层，并接回已有的 `2-product-design/1-feature-specs/` 文档。

- **定位**：feature 只承担组织/导航语义（把场景聚成能力域），**不复制** module 的 lifecycle/deployment/product_type/baseline 重语义；feature **归属单一 module**（子分组、不跨 module）。
- **范式（AI 维护、CLI 只读）**：`feature_counter.next_id`、`features[]`、`scenario.feature` 由 AI 维护（比照 `scenario_counter`：读→用作 F0X→+1 写回），CLI 不新建取号机制。
- **模型字段**：`features[]` 元素 `{id, name, module, spec?}`；`feature_counter.next_id`；`scenario.feature?`。ID 项目全局唯一、格式 `F0X`（>99 进位三位）；`spec` = feature-specs 文档序号（如 `core-01`，无 `.md`/无锚点），目标缺失视为未链接。
- **计数器冲突恢复（两步式，无歧义）**：`allocated = max(configured_next_id, max(existing)+1)`，用 `allocated` 创建，持久化 `feature_counter.next_id = allocated + 1`（例：已有 F05 + next_id=3 → F06、持久化 7、下次 F07）。
- **CLI 能力边界**：
  - `openlogos feature list [--module <id>] [--format json]`：只读列出各 module 下 feature 桶及成员列表；未注册 module → 错误码 `MODULE_NOT_FOUND`；空列表 → `features:[]` 退出码 0。
  - `openlogos feature-backfill [--module <id>] [--format json]`：复刻 `openlogos index` 范式——CLI 只生成回填 prompt（打包场景清单 + 现有 feature-specs 文档 + 当前 yaml）写入 `logos/feature-backfill-prompt.md`，**不改 yaml**；由 AI 语义聚类回写；幂等、只补未分组、非强制。
  - `status`/`next` 输出条件（回应 delta-F10）：**省略 `features` 当且仅当**该 module 既无注册 feature（`features[]` 中 module==本 module）**且**其下无任何场景带 `feature` 键。**只要**有 ≥1 个注册 feature**或**有 ≥1 个场景带 `feature` 键（含未知/跨 module 悬空引用）即**输出**：列出每个注册 feature（空成员 `scenarios:[]`），末位 `__ungrouped__`（当且仅当有未归属/降级场景）。因此显式写了未知/跨 module 引用的场景**一定**出现在 `__ungrouped__`，不会因"无注册 feature"被省略丢失。
  - **条件版本（回应 delta-F1=B）**：全响应无任何 `features`（纯 pre-feature 项目）时 `contract.version` **保持 `1.0.0`**、输出**逐字节完全不变（含版本字段）**；任一 module 输出 `features` 时响应 `contract.version=1.1.0`。`features` 出现 ⟺ `1.1.0`；`1.0.0` 响应永不含 `features`。
  - `feature list`（专用分组视图，回应 delta-F10）：无 legacy golden、不受零漂移约束——对每个 module 始终展示全部注册 feature（空成员 `[]`）+ `__ungrouped__`（当该 module 有未归属/降级场景）；module 有场景但无注册 feature 时返回 `[{__ungrouped__}]`（非 `[]`）。`features:[]` 仅用于**真正空 module**（无注册 feature 且无场景成员）。
- **空 feature 展示（回应 delta-F4）**：合法模型允许先登记 F01 再逐步归属；此时 F01 成员为空但**必须保留**、输出 `scenarios:[]`（不过滤）。status/next 与 feature list 对**已输出**的 feature 集合一致；差异仅在 status/next 为保零漂移对纯 pre-feature 项目省略字段，而 feature list 始终展示分组。
- **feature_counter 缺失语义（回应 delta-F7）**：`feature_counter` 或其 `next_id` 缺失时（存量首次回填的主输入），`configured_next_id = feature_counter?.next_id ?? 1`，再执行两步式冲突恢复 `allocated = max(configured_next_id, max(existing)+1)`。首次回填从 `F01` 开始。
- **五条不变量**：① feature 完全可选（纯 pre-feature 项目**逐字节完全等同今天，含 `contract.version` 保持 1.0.0**，双向 CLI 兼容）；② 混合态合法（"未分组"桶）；③ 不承担 lifecycle/deployment；④ 归属降级（`scenario.feature` 缺失/未知/跨 module 三态一律入所属 module 的"未分组"桶，不报错、不阻断；**不**类比 `scenario.module` 的兜底行为，也不改动它）；⑤ 契约条件版本 minor（`contract.version` **仅在响应含 `features` 时** `1.1.0`，否则保持 `1.0.0`；两版 schema 并存、`features`⟺`1.1.0`，见 2.28 / `spec/cli-json-output.md`）。
- **存量迁移（A + B）**：A 惰性可选（升级零改动、按需回填）；B 一键回填（`feature-backfill` 生成 prompt、AI 回写、幂等）；迁移永不被 `launch`/`verify` 强制。

### 2.29.1 feature-backfill 纳入逆向候选（feature-backfill-brownfield）

接回 `add-feature-model`（2.29）与 `brownfield-adopter`（2.27）之间的断链。原 `feature-backfill` 只以顶层 `scenarios[]` 为输入，而 S33 逆向产出的场景候选存于 `## 逆向基线来源` 章节 + `baseline_index`（未进 `scenarios[]`），导致逆向接入的存量项目在 feature 侧看不见、也无从聚类。

**方案 A（读侧扩展 + AI 回写登记，CLI 仍只生成 prompt）**：

- **读侧扩展(场景候选唯一查询,回应 F1)**：`feature-backfill` 生成 prompt 时,除 `scenarios[]` 外**只纳入逆向"场景候选"**。因 `BaselineCandidate` 无 `kind` 字段、`scanModuleCandidates` 会混入 system-map 候选,故权威筛选 = 读**已提交 run manifest** 的 `kind==scenario-candidates → target_path`,只取这些文档 `## 逆向基线来源` 的 `candidates[]`,筛选谓词**固定为 `state=="active" && verified==false`**（`verified:true` 候选**排除**,不纳入、不计数);run 历史缺失/迁移项目按目标类型/命名约定回退,仍不可定类则走降级(不静默计 0)。纳入项全部 `verified:false`,prompt 中**如实标注**"逆向候选 · 未进 scenarios[] · provenance verified:false"。
- **提交恢复门(回应 F2)**：`feature-backfill` 是新的基线机器消费者,候选筛选/计数/prompt 构造**全部在 `withRecoveredReadLocks` 同一读锁临界区内**完成（检测/恢复 `prepared`/`committing` journal);无法取锁/恢复 → `--format json` 错误码 `BASELINE_COMMIT_IN_PROGRESS`、非零退出、**不写/不覆盖** prompt。无 `--module` 按 `modules[]` 顺序取多 module 锁。
- **AI 回写职责(scenario 取号契约,回应 F3)**（prompt 指令）：对 `scenarios[]` 已有场景 + 逆向候选一并聚类;对逆向候选**登记为新场景**——复用 scenario 全局取号（`spec/module-naming-convention.md`）:`configured_next_id = scenario_counter.next_id ?? 1`、`allocated = max(configured_next_id, max(existing S)+1)`,按确定顺序逐个分配唯一 `SXX`、持久化 `next_id = 最后分配+1`;每场景写 `{id, name:<候选 anchor/display>, module:<候选所属 module>, feature:F0X}`;feature 取号沿用 2.29 `feature_counter`。**不改动候选 provenance `verified` 状态**。
- **输出契约(必填字段,回应 F4)**：`feature-backfill --format json` 的 `data` **必含** `baseline_candidates_total`（integer ≥0,键恒在场):**最终写入 prompt 的场景候选数**（kind+module+state+去重全部过滤后)。"向后兼容"指响应**新增该键**,而非可省略;消费方据此区分"零候选"与"旧实现无键"。
- **`--module` 口径(回应 F5)**：传 `--module` 只纳入该 module 候选、未注册 module → `MODULE_NOT_FOUND`(与 `feature list` 一致);无 `--module` 按 `modules[]` 顺序聚合全项目;`baseline_candidates_total` 恒等于过滤后最终纳入数。

**必须守住的不变量（逐条）**：

1. **导航 ≠ 可信度（核心红线）**：把逆向候选登记进 `scenarios[]` 只是导航/分组注册，**绝不**赋予 provenance `verified:true`。`## 逆向基线来源` 的 `verified:false` 仍是权威；S33 覆盖率 `coverage = human_verified /（存活 ∪ 未确认 tombstone)` 完全不变、不虚增。
2. **status/next 零漂移不变**：status/next 仍**只读 `scenarios[]`**（不直接读逆向候选）。非存量项目、以及 AI 尚未回写前的存量项目，输出逐字节不变、条件版本沿用 2.28（无 features → `1.0.0`）；**不**让 status/next 直接吞逆向候选（否则 adopted 项目会凭空长出 `features`、破坏零漂移）。
3. **CLI 只读 + 生成 prompt 不变**：`feature-backfill` 不取号、不改 yaml、不启动 AI；登记 `scenarios[]` + feature 由 AI 按 prompt 回写。
4. **非存量项目零改动**：无 `baseline_index` / 无逆向候选时行为与今天一致（`baseline_candidates_total=0`、prompt 无候选段）。
5. **不改 merge / provenance 协议**：不引入双有序 delta、不嵌套 change、不扩展 provenance schema。

**与 2.27 的桥接关系**：S33 负责"逆向出场景候选 + 追踪可信度"；本扩展负责"把这些候选组织成 feature 分组供导航"。两者操作不同结构（provenance 章节 vs `scenarios[]`）、互不改写对方语义。

### 2.29.2 feature-backfill 错误可诊断性：触发文件路径 + 失败分类（provenance-scan-canonical-recompute）

扩展 §2.29.1：`feature-backfill` 报 `BASELINE_PROVENANCE_INVALID` 时，错误 message / JSON envelope 附上判定为 provenance 的**触发文件相对路径清单**与失败原因**分类**，把「只报模块名、需源码级逐环节排查」降为一眼定位。

- **`paths[]`**：本次判定为 provenance 迹象、导致失败的文件相对项目根路径清单（确定性排序）。
- **`reason` 分类**：`unparseable`（权威/约定目标 `## 逆向基线来源` 坏 fenced YAML）| `unclassifiable-evidence`（有 provenance/baseline_index 迹象但无 committed run manifest 且无约定命名文件、不可定类）。
- 该增强为**向后兼容**（错误 envelope 新增字段，不改错误码语义、不改退出码、不改「不写/不覆盖 prompt」红线）。与 §2.27.10 的 canonical 采信配合：真正因编造/示例 key 产生的假迹象在采信阶段即被排除、不再进入本错误路径；进入本路径的必是真实坏结构或真不可定类，`paths[]` 直接指向问题文件。

### 2.30 change-lint 计划产物左移硬检查（S35）

#### 命令形态

`openlogos change-lint [--slug <slug>] [--format json]`

- **独立顶层命令**（F4 碰撞裁决记录：`openlogos change lint` 子命令形态被否决——CLI 现行解析把 `change` 后首个非 flag 参数当 slug，该字节序列的既有含义是「创建 slug 为 `lint` 的提案」，子命令形态会改变 S09 公开行为且使 slug 为 `lint` 的提案无法创建；顶层命令零碰撞、S09 零改动）。
- 无 `--slug` → 取 guard 活跃提案；无活跃提案且未给 slug → 操作错误（`no_active_proposal`，exit 1）。
- **slug 词法**：`[a-z0-9][a-z0-9-]*`；拒绝空值、路径分隔符、`.`、`..`、绝对路径；解析后做 realpath containment 校验（目标必须落在 `logos/changes/` 内，symlink 逃逸同拒，`slug_invalid` / `slug_not_found`）。历史不合词法的提案目录走只读兼容口径：目录直查存在即可 lint，仍过 containment。
- **模块归属解析（module-aware 判据的唯一权威，含 L7）**：经共享 proposal-context resolver 解析——①首选 `proposal.md` 头部 `> module: <id>`（持久事实源）；②仅当该头缺失**且** guard 的 `activeChange` 等于本 slug 时，回退 guard 的 `module` 字段；③两者同时在场且冲突时以 proposal.md 头为准；④仍无法解析出模块、或解析出的模块不存在于 `logos-project.yaml` → 操作错误 `module_unresolved`（exit 1，命令未完成检查，fail-closed，不得静默按非 GUI 跳过）。

#### 检查项矩阵

| # | 检查 | 共享判据 | 生效阶段 |
|---|------|---------|---------|
| L1 | tasks.md 结构可解析（≥1 个 `## [tag]` 标题） | `parseTaskSections` 非 null | 恒生效 |
| L2 | 需代码的提案有 `## [code]` 标题（空段占位合法） | `isCodeRequiredForProposal` × section 在场判定 | 恒生效 |
| L3 | 分阶段测试证据模型 | 共享结构化 test-id evaluator | 恒生效（仅 code_required 提案） |
| L4 | `.md` delta 含 ADDED/MODIFIED/REMOVED 段标记且脱模板骨架 | 共享 `validateMarkdownDelta` | 仅对已存在 delta 文件 |
| L5 | 部署决策一致性（proposal × tasks `[deploy]` 互证）+ 部署方案覆盖（声明需要部署的提案须更新部署方案或引用已合并章节，§2.90） | `resolveProposalDeploymentDecision` conflict 判定 + `evaluateDeploymentPlanCoverage` | 恒生效 |
| L6 | delta 路径合法性（正交双结论） | 共享 delta 分类器（lint 读 `lintValidity`） | 仅对已存在 delta 文件 |
| L7 | GUI 项目 ui_impact 声明结构合法 + `ui_impact:true` 逐页对账。**强度分级（§2.83）**：缺段（`ui_declaration_missing`）为**警告** + 派生 `ui_impact:false` 安全默认；段在场但损坏（`ui_declaration_unparsable`）与 `ui_impact` 非布尔（`ui_impact_not_boolean`）仍 fail-closed 违规 | `evaluateUiPrototype` 纯 evaluator；模块经 proposal-context resolver 解析，`product_type ∈ {web,desktop,mobile}` 激活 | 仅 GUI 项目 |

#### L3 分阶段测试证据模型

**证据等级的阶段分类函数（唯一、可判定；输入 = marker 与 tasks.md 的机器事实，无命令参数）**：

| 优先序 | 输入事实 | 证据等级 |
|--------|---------|---------|
| 1 | `SPEC_MERGED` / `MERGED` marker 存在 | **slice 级**：证据集合**限定到本提案（proposal-scoped）**——曾有测试 delta 的提案，把本提案 `deltas/test/**` 的相对路径逐一映射到对应 `logos/resources/test/**` 目标文件，**只读取这些目标文件**的结构化 ID 列；无测试 delta 的纯代码提案**只能**凭合法复用清单。**禁止扫描 `logos/resources/test/` 全目录**——项目全局的无关既有 ID 不构成本提案证据（否则成熟项目任何提案 merge 后都会假通过）。lint 与 flow-derive `test-id-required` 同判据同结论 |
| 2 | 无 merged marker，`[delta]` section 存在且其任务**全部勾选** | **spec-complete 级**：必须能从**本提案**已产出的 `deltas/test/` 文件的结构化 ID 列、或经校验复用清单解析到具体 ID；`[delta]` 任务文字中的 `deltas/test/` 规划字样**不再充当证据**（防「全勾但测试 delta 实际缺失」假通过） |
| 3 | 无 merged marker，`[delta]` section 存在且未全部勾选 | **plan 级**：证据 (a) `[delta]` 任务规划了 `deltas/test/` 目标，或 (b) 合法复用声明 |
| 4 | 无 merged marker，无 `[delta]` section（纯代码提案） | **plan 级**（证据仅 (b) 复用声明或已存在 `deltas/test/` 文件），直至 no-delta merge 写入 `SPEC_MERGED` 进入 slice 级 |

**`[delta]` 勾选度的计数基（防延后非 delta 任务降级证据等级）**：上表第 2/3 档的「勾选度」**仅统计 delta 产出条目**——任务文字含 `deltas/` 目标路径的 checkbox 项；不含 `deltas/` 路径的条目（如「merge 时同步更新元数据」类 merge-time 工作）**不参与计数**。producer 规范（change-writer）同时要求：`[delta]` section 只含一文件一任务的 delta 产出 checkbox，非 delta / merge-time 工作不得以 checkbox 形式写入 `[delta]`（以说明文字或独立小节承载）。双保险缺一即防：即便 producer 违规混入非 delta checkbox，分类函数也不会把「全部真实 delta 已落盘」的提案压回 plan 级、从而绕过 spec-complete 级的测试 delta 实物校验（UT-S35-09a 反例锚定）。

**复用声明固定语法（producer/parser 互操作契约，可整块复制）**——`proposal.md` 中标题**精确**为 `## 复用测试 ID` 的小节，正文为列表，每行一条：

```markdown
## 复用测试 ID

- UT-S09-02 — 覆盖 unknown 目录忽略回归
- ST-S30-04 — 覆盖 cmd-gate 端到端路径
- SMOKE-core-12 — 覆盖部署后命令可见性
```

解析规则：每行 `- <ID> — <一句话用途>`；ID 必须**精确存在于已合并** `logos/resources/test/` 规格的**表格结构化 ID 列（首列）**——散文、覆盖清单或说明文字中提及的 token **不构成存在性**（防「仅散文提及」伪装成已定义用例）；允许 UT/ST/SMOKE 混合；同一 ID 重复 → 该项违规；存在任一非法项（语法不符或 ID 不存在）→ **逐项各报一条** `code_change_requires_real_test_ids` violation（`path` 指向 proposal.md，`message` 含该行原文），合法项不因此失效但小节整体不判过，直至全部合法。

**ID 闭合文法（兼容基线 + 减法拒绝，权威 parser 单点承载）**：
- **兼容基线 = 现行宽语法的锚定整串版（含点号收紧）**：`^(UT|ST|SMOKE)-[A-Za-z0-9]+(?:-[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*)*$`——与生产 `TEST_CASE_ID_PATTERN` 同构、整串锚定，且**点号仅允许作段内分隔**（如 `01.1`）：候选以 `.` 开头/结尾或含空 dot 段（如 `xx.`、`a..b`）不构成合法 ID——否则尾随点号会使末段变成 `xx.`、绕过占位黑名单的整段精确匹配。**不收窄形态**：现行语料中的 `ST-S01-EX-adopt`、`UT-S05-bootstrap-01`、`UT-S05-B01`、`UT-JSON-09`、`ST-JSON-21`、`UT-S09-110a-neg`、多段后缀及含连字符 module 的 `SMOKE-<module>-NN` 全部继续合法（模块命名规范「小写字母+连字符」兼容）。
- **减法拒绝（仅以下两类，在基线之上叠加）**：①候选含 `*`、`?`、方括号或其它未被基线消费的尾部字符 → 整候选拒绝；②最末段为 `xx`/`XX`/`NN`/`TBD`/`TODO`（大小写不敏感）→ 拒绝。
- 大小写敏感；token 边界 = 空白、行首尾、反引号、中英文标点（`-` 与 `.` 除外）；**候选首尾的点号按边界标点先行剥除**（句末点号不是 ID 组成部分：`见 UT-S09-02.` 采信为 `UT-S09-02`；`UT-S99-xx.` 规范化为 `UT-S99-xx` 后仍命中占位黑名单）；候选必须整串匹配（`match[0] === 候选全串`，前缀命中不采信）。
- **corpus compatibility 回归（实现前置）**：从当前全部 `logos/resources/test/*.md` 表格首列构建语料回归夹具，既有全部已定义 ID（含非数字尾段形态）必须继续被 parser 接受——flow-derive 换用 parser 后**零合法提案回归**。
- 文法以架构文档指定的共享 parser（`parseTestCaseIds`）单点实现，lint / flow-derive / merge 一律经它——**新 ID 的判定不依赖「已合并语料中存在」**（新 ID 按文法判形 + 从测试 delta 结构化 ID 列读取），复用 ID 才要求存在性（且仅认结构化 ID 列）。

#### L6 正交双结论

共享分类器对每个 delta 条目返回两个正交结论：`mergeDisposition`（`mergeable` / `ignored`——与现行 merge 消费行为逐字节一致，**零改动**）与 `lintValidity`（`valid` / `explicitly_ignored`〔`reference` 具名保留〕/ `invalid`〔unknown 目录、越界目标、symlink 逃逸、根下直放、**非常规 symlink 目标**（解析后非普通文件亦非目录，如 FIFO/socket——与现行 merge 的 `isFile()` 过滤零漂移，恒不消费、恒不预读）〕）。merge 只读前者，lint 只读后者并对 `invalid` 报 `delta_path_invalid`；根级 symlink 与根级普通文件同判（分类器对任何文件系统输入不得崩溃）。

#### 输出

- **人读**（默认，无 `--format json`）：逐项 ✓/✗ + PASS/FAIL 摘要；每个 ✗ 给「缺什么 / 在哪补 / 补成什么样（含示例）」三段式 fix_hint；操作错误输出 `Error [<code>]: <message>` 到 stderr。**默认模式不输出 JSON。**
- **`--format json`**：遵守通用信封（见 `spec/cli-json-output.md` §3.15）；检查完成（无论 pass）→ stdout success envelope；操作错误 → stderr error envelope。
- **exit code**（两种格式一致）：0 = 全过；2 = 有违规；1 = 操作错误。

#### 授权语义

只读、非人类确认点、任何角色任何阶段可跑；不写 marker、不改变任何 step/gate 派生。只读红线为**项目级**：运行前后整个项目根（含 `logos/.openlogos-guard`、marker、`logos-project.yaml`、verify 账本）零写入。

### 2.31 Windows 外部归档 watcher 握手协议

**目标与门控**：Windows 不允许在目录 watcher 持句柄时 rename 目录，导致外部 `openlogos archive` 遇活跃监听时 EPERM。本协议让 CLI 在 rename 前与监听方完成有界握手以释放句柄。**仅在 `process.platform === 'win32'` 启用**；macOS/Linux 不创建/读取/监听任何协议文件、不增加等待，直接走既有 archive 路径。

**发现判据（存在即协商，无版本探测）**：CLI 读取 `logos/.runtime/archive-watch/v1/` 下实例租约，只把「未过期 + projectId 匹配 + capabilities 含 prepare」的租约纳入 ACK 快照。会写租约的新版 RunLogos 才可见；未装/未运行/旧版（不写租约）一律不出现，天然退化为 rename 快路径。

**协议对象**（`openlogos.archive-watch/v1`；JSON 用 UTF-8、同目录临时文件写入后原子 rename；未知字段忽略、未知主版本拒绝）：
- **实例租约** `instances/<instanceId>.json`：`protocol`/`instanceId`/`pid`/`projectId`(realpath 不可逆哈希)/`startedAt`/`heartbeatAt`/`expiresAt`/`capabilities`。RunLogos 周期续租，退出/切项目时删租约。PID 仅辅助诊断，不替代租约与 projectId 校验。
- **准备请求** `requests/<requestId>/prepare.json`：`requestId`/`projectId`/`slug`/`cliPid`/`createdAt`/`deadlineAt`/`expectedInstances`(稳定屏障)/`mode`。CLI 写请求前须完成项目根 realpath、slug 语法、live change 路径与 guard 校验。
- **实例 ACK** `requests/<requestId>/acks/<instanceId>.json`：`status` 至少 `released|failed|ignored`，只有 released 满足屏障；failed 必带稳定 reason。ACK 不得含用户文件内容/绝对路径/命令输出全文。
- **CLI 结果** `requests/<requestId>/result.json`：`status` 至少 `archived|not-archived|inconsistent|cancelled`，附 `archivePathHint`(仅相对名)/`exitCode`。RunLogos 收到后须以磁盘真相(live/archive/guard)决定恢复或换表。

**archive 状态机（Windows 分支）**：
1. 既有归档资格与授权校验；失败不创建 prepare。
2. 解析 runtime 目录，清理过期请求与租约。
3. 快照匹配项目且未过期的活跃实例。
4. **快照为空 → 走既有 rename 快路径，不引入等待**（runtime 缺失即空快照、非错误）。
5. 快照非空 → 原子写 prepare，轮询 ACK 直到全 released / 任一 failed / deadline。
6. 失败或超时 → fail-closed：不 rename、不更新 guard；写 cancelled/not-archived result，返回稳定错误码。
7. 全 released → 执行既有 archive 事务；无论成败在 finally 尽力写 result。
8. 以 live/archive/guard 三态裁决；「命令报错但磁盘已归档」调和为成功并标记 `reconciledFromDisk`。
9. result 保留短 TTL 供迟到消费者读取，再幂等清理；清理失败不反转归档结果。

**去递归（无全局逃生开关）**：RunLogos spawn CLI 时注入仅对子进程可见的一次性 `OPENLOGOS_ARCHIVE_WATCH_PREPARED=<token>` 声明「宿主已协调」。CLI 仅在 token 结构有效、cwd/projectId 与绑定项目一致、slug 一致、未过期时跳过外部握手；不提供长期全局开关。

**稳定错误码（不新增 stdout JSON envelope）**：archive 保持纯文本输出；握手失败以稳定错误码 + 非零退出码返回，机器可读细节写进 result.json：`ARCHIVE_WATCH_PREPARE_FAILED`/`ARCHIVE_WATCH_ACK_TIMEOUT`/`ARCHIVE_WATCH_INSTANCE_FAILED`/`ARCHIVE_WATCH_STATE_INCONSISTENT`（登记于 `spec/cli-json-output.md` §6.1）。

**runtime 目录**：`logos/.runtime/archive-watch/v1/`。根 `.gitignore` 已忽略 `/logos/`，天然不入库。协议路径须由 CLI 提供确定性解析函数并附兼容测试向量，供 RunLogos 复用同一算法。

**并发/崩溃/安全**：同一 projectId+slug 仅一个请求在途（重复共享结果或返回 archive-in-flight）；RunLogos 以 requestId+instanceId 幂等、同一 token 只恢复一次；CLI 崩溃致 result 缺失时 RunLogos 在 deadline/租约过期后重读磁盘三态；RunLogos 崩溃或 ACK 丢失时 CLI 等到 deadline 后拒绝 rename；协议目录拒绝 symlink 越界，slug/requestId/instanceId 严格白名单；日志只记项目哈希/slug/requestId/实例数/耗时/状态/稳定 reason。

**实现边界**：本仓只实现 CLI 消费端；RunLogos 协议端（pause watcher、写 ACK、读 result 恢复）不在本仓。CLI 先行、RunLogos 未配套期间快照恒空 → 走快路径、无回归。

### 2.32 生命周期变更影响分类（impact，S36）

> 提案原文规划为 §2.31；因 win32-archive-watcher-handshake 已先行合入 §2.31，本节顺延为 §2.32，内容不变。

#### 命令形态（双输入模式）

`openlogos impact --base <rev> --head <rev> [--format json]`
`git diff --no-relative --name-status -z <base> <head> | openlogos impact --stdin [--prefix <dir/>] [--format json]`

- **`--base/--head` 模式**：CLI 内部取得变更字节流（要求当前目录处于 git 仓库环境），修订解析走**唯一的安全路径**（见下「修订参数安全」）；git 不可用、非 git 仓库、修订不可解析或 `git diff` 非零退出 → 操作错误 `IMPACT_GIT_DIFF_FAILED`（非零退出；`--format json` 时 stderr error envelope）。
- **`--stdin` 模式**：直接消费管道输入的同格式（`--name-status -z`）字节流，**完全不依赖 git**，供 CI 平台已有 changed paths 的场景。可选 `--prefix <dir/>` 声明路径坐标前缀（见下「路径坐标系」）。
- **参数校验**：`--stdin` 与 `--base`/`--head` 互斥；`--prefix` 仅 `--stdin` 模式合法（与 `--base`/`--head` 并存亦非法）；两组皆缺、或 `--base`/`--head` 只给其一、或 `--stdin` 模式下 stdin 读取失败（I/O 层无法取得输入）→ 操作错误 `IMPACT_INPUT_INVALID`。注意区分：**取不到输入**是操作错误（非零退出）；**取到了字节流但内容不可解析**是判定完成、结论 fail-closed（`lifecycle_only: false`，exit 0，见下）。
- 默认输出人类可读文本（摘要 + 分类清单）；`--format json` 输出机器契约。两模式、两格式下判定逻辑同一套纯函数：**同一（字节流, 前缀）输入逐字段结论一致**（git 模式的自动前缀等价于 `--stdin` + 显式 `--prefix`）。

#### 修订参数安全（防 Git 选项注入，只读红线的前置条件）

`--base` / `--head` 的值即使经 `execFile` 参数数组传递（不经 shell），Git 仍会把 `-` 开头的值解析为选项（如 `--output=<path>` 会令 `git diff` 写文件——真实写入口）。因此规定**三层防线**，任何实现不得绕过：

1. **词法拒绝**：值为空、或以 `-` 开头（option-like）→ 直接 `IMPACT_INPUT_INVALID`，**不把该值传给任何 git 进程**、不交给 Git 猜测。
2. **修订解析隔离**：对 base / head 分别执行 `git rev-parse --verify --end-of-options <rev>^{commit}` 解析为**完整十六进制 commit OID**（兼容 SHA-1/SHA-256）；解析失败 → `IMPACT_GIT_DIFF_FAILED`。
3. **diff 只收规范化 OID 且显式中和 relative 配置**：`git diff --no-relative --name-status -z <base_oid> <head_oid>` 的位置参数只允许上一步产出的十六进制 OID，杜绝任何用户原值到达 diff 进程；**必须显式携带 `--no-relative`**——仓库/用户配置 `diff.relative=true` 时，Git 会把输出路径裁剪为当前目录相对并静默过滤当前目录外的变更，破坏坐标系不变量（见下节），显式命令行开关是覆盖任意 repo/user config 的中和手段。

只读红线因此覆盖**项目内与项目外**：命令全程不因参数值产生任何文件系统写入（ST 以项目内/项目外双哨兵锚定）。

#### 路径坐标系（OpenLogos 项目根对齐，monorepo 兼容）

Git 的 `--name-status` 输出始终相对 **git top-level**；而 OpenLogos 只要求命令在含 `logos/logos.config.json` 的项目根运行，项目根可以位于 monorepo 子目录（如 `/repo/packages/app`）。两个坐标系显式对齐：

- **分类坐标 = OpenLogos 项目根相对路径**。分类前先把输入路径按**已验证的项目前缀**剥除：
  - `--base/--head` 模式：CLI 经 `git rev-parse --show-prefix` 自动取得项目根相对 git top-level 的前缀（项目根即 top-level 时为空前缀）。
  - `--stdin` 模式：由调用方经 `--prefix <dir/>` 显式提供同一前缀；缺省 = 空前缀（输入字节流已是项目根相对）。
- **前缀剥除按路径段边界**：`packages/app/logos/changes/x` 在前缀 `packages/app/` 下剥为 `logos/changes/x` 再查契约表；`packages/app-evil/**` 不命中前缀。
- **项目前缀外的路径不静默丢弃**：直接归 `external` class（non-lifecycle），照常计入 `files[]` 与 `non_lifecycle_paths`——不得用 `--relative` 之类手段让它们从判定中消失。
- **输出坐标 = 原始输入路径**：`files[].path` / `files[].old_path` / `non_lifecycle_paths` 一律保留未剥前缀的原始路径（与输入字节流可直接对照）；前缀剥除仅发生在分类内部。
- **取流配置中和（不变量守卫）**：git 模式取流命令**必须显式携带 `--no-relative`**，以中和仓库/用户配置 `diff.relative=true`——该合法配置等价于启用相对模式，会把路径改写为当前目录相对并**静默裁掉当前目录外的变更**，同时破坏「输出始终为 git top-level 坐标」与「项目前缀外路径不静默丢弃」两条不变量，并使 git 模式无法与消费完整原始字节流的 `--stdin` 模式逐字段一致。仅在文档禁止 `--relative` 不足以覆盖配置来源，必须落在命令行开关上并由 ST 对抗配置档锚定（ST-S36-10⑤）。`--stdin` 模式由调用方保证字节流为 top-level 坐标（示例统一带 `--no-relative`）。

#### 路径语义契约 v1（只声明确定安全的集合，其余不背书）

版本化常量 `PATH_CLASSES_V1` 内置于 `cli/src/lib/impact-classify.ts`，权威文字声明落根 `spec/change-impact.md`（本提案随 delta 一并产出）与本节，三处同源维护、代码与规范一致。下表的匹配对象是**剥除项目前缀后的项目根相对路径**：

| class | 集合 | 语义 |
|-------|------|------|
| `lifecycle` | `logos/.openlogos-guard`（精确文件）；`logos/changes/**`（含 `archive/**`）；`logos/resources/verify/**`；`logos/.runtime/**` | OpenLogos 官方背书：纯生命周期簿记，确定不进入可部署制品 |
| `project` | `logos/**` 下上述之外的一切（含 `resources/database/**`、`logos.config.json`、`resources/prd/**` 等） | 项目自决：可能进入制品或影响 verify/smoke，OpenLogos 不越界背书 |
| `external` | 项目前缀外的一切，以及项目内 `logos/` 之外的一切 | 项目业务域，OpenLogos 完全不判断 |

- 前缀匹配按**路径段边界**判定：`logos/changes/x` 命中，`logos/changes-evil/x`、`logos/changesfoo` 不命中；`logos/.openlogos-guard` 为精确文件匹配。
- 路径以 `/` 分隔（git 原生输出形态）为准；`-z` 分隔规避引号转义与特殊字符文件名问题。

#### 判定规则（全部 fail-closed）

- **只按路径前缀分类**：完全不依赖 rename 配对结果、时间戳归档目录名与 marker 文件名——空 marker 被 Git exact-content rename 检测任意配对（如 `VERIFY_PASS -> SMOKE_PASS`）不影响结论。
- **状态覆盖**：A / M / D（单路径）；R / C（携相似度后缀如 `R100`，双路径）——R/C 必须**新旧路径双侧均为 `lifecycle`** 才算 lifecycle，任一侧越界即该文件非 lifecycle。
- **fail-closed 兜底**：未知状态字母（T / U / X 等）、字节流解析失败（截断记录、字段数不符）、空 diff、空输入，一律判定完成且 `lifecycle_only: false`，并在 `reasons` 给出原因。空 diff 不判 true——CI 语境下空区间多为 sha 传参错误，宁可多构建一次。
- **结论**：`lifecycle_only === true` 当且仅当变更集非空、全部记录解析成功、且每个文件（R/C 含双侧）均为 `lifecycle` class。
- **`lifecycle_only` 是唯一决策字段**：`operations`（如从「guard 删除 + changes 移入 archive」推断出 `archive`）、`changes`（涉及的提案 slug 列表）、`reasons` 仅辅助展示，CI 不得据其做部署决策；退出码也不编码判定结论（判定完成一律 exit 0，无论真假），CI 不得以退出码替代 `lifecycle_only`。

#### 输出契约（版本化、只增不改，字段命名遵守 §1.1 snake_case）

`--format json` 走 `spec/cli-json-output.md` §1.2 通用信封（`command: "impact"`），data 部分（登记于 `spec/cli-json-output.md` §3.16，本提案随 delta 一并产出）：

```jsonc
{
  "schema_version": "openlogos-change-impact.v1",
  "lifecycle_only": false,
  "files": [
    { "status": "R", "path": "logos/changes/archive/20260801-x/proposal.md", "old_path": "logos/changes/x/proposal.md", "class": "lifecycle" },
    { "status": "M", "path": "cli/src/index.ts", "old_path": null, "class": "external" }
  ],
  "non_lifecycle_paths": ["cli/src/index.ts"],
  "operations": ["archive"],
  "changes": ["x"],
  "reasons": ["non-lifecycle path: cli/src/index.ts"]
}
```

- **全部公开字段为 snake_case**（`spec/cli-json-output.md` §1.1「字段命名：snake_case」）：`schema_version` / `lifecycle_only` / `files[]`（`status` / `path` / `old_path` / `class`）/ `non_lifecycle_paths` / `operations` / `changes` / `reasons`。**命名回归红线**：data 递归键集合必须恰为本契约声明的键，不得出现未声明键（防实现内部 camelCase 类型名泄漏到 stdout，测试锚定）。
- `files[]`：逐文件 `status`（规范化单字母 A/M/D/R/C）/ `path`（新路径，原始输入坐标）/ `old_path`（仅 R/C，其余 `null`）/ `class`（该文件归并结论：R/C 取双侧中更不安全的一侧）。
- `non_lifecycle_paths`：导致 `lifecycle_only: false` 的越界路径清单（原始输入坐标，确定性排序）；fail-closed 兜底触发时可为空、原因见 `reasons`。
- **只增不改**：schema 字段只增不改；破坏性变更须升 `openlogos-change-impact.v2` 并保留 v1 过渡期。
- **exit code**：0 = 判定完成（`lifecycle_only` 真假皆 0）；非零 = 操作错误（`IMPACT_GIT_DIFF_FAILED` / `IMPACT_INPUT_INVALID`，stderr error envelope / stderr 文本）。

#### 授权语义与非目标

- 只读命令、非人类确认点，任何角色任何阶段可跑；不写任何项目文件、marker、guard，**也不得因参数值写项目外任何路径**（修订参数安全三层防线是该红线的实现前提）。
- 非目标：不替项目判断业务源码 / Dockerfile / 部署配置是否影响制品（`project` / `external` 类的部署语义归项目自决）；不改变 archive / merge / verify 任何现有行为与输出；不给 archive 新增 stdout JSON envelope；不修改任何 marker 内容（规避「逐字节等价」契约兼容风险，§2.31 亦不受影响）。
- 文档建议 CI 侧 pin 住 CLI 版本，避免隐式升级引入判定行为变化；暂缓 archive 落盘 manifest 形态（只覆盖 archive 单次操作，回答不了任意 `base..head` 区间问题，`impact` 已完整覆盖其场景）。

### 2.33 delta 条目守恒门与 archive 审计定位（S37）

> 来源变更：merge-conservation-archive-audit（社区 RFC issue #12）。位于 §2.32（S36 impact）之后。

#### 2.33.1 守恒判据（形式化定义，按结构化归属）

对每个目标为**带稳定 ID 条目规格**的 `.md` delta 文件，**逐触及章节**做集合对账：

```
对每个被 MODIFIED / REMOVED / REMOVED-ITEMS 锚定的主文档章节 sec：
  违规集合(sec) = sec 的既有结构化 ID 集合
               − delta 中锚定 sec 的真实最终章节（唯一命中的目标根标题 + MODIFIED 块正文）的结构化 ID 集合
               − 锚定 sec 的 REMOVED-ITEMS 块点名 ID 集合
               −（sec 被整节 REMOVED 时：sec 全部既有 ID，视为随章节显式删除）
要求：每个 sec 的违规集合 == ∅
```

- **结构化归属（防散文绕过）**：ID 的「存在」与「保留」都只认**结构位置**——测试 ID 只从测试表 **ID 首列单元格**抽取；场景 ID 只从 `## SXX:` 形态章节标题与场景总览 / 场景地图表**行首列**抽取；节号只从**标题行**抽取。散文提及、非 ID 列单元格、代码围栏内引用一律**不计入**——在正文里写一句「SMOKE-core-03 已删除」不构成保留，也不构成显式删除。
- **逐章节对账（防跨节背书）**：保留必须发生在 **ID 原所在章节**锚定的块内；A 章节的 MODIFIED 块中出现 B 章节的 ID，不为 B 章节的删除背书。
- **根标题属于最终结构**：`MODIFIED` 控制行不进入最终文档，但它唯一解析出的目标根标题会原位保留。因此 retained 的结构化抽取输入必须等价于真实合并结果：先用命中的 heading level/text 重建根标题，再拼接 MODIFIED 正文。正文无需也不得为了过门重复 `### S10`、`### D12` 或 `### 2.3`。
- **违规判定**：违规集合中每个 ID 产生一条 `delta_implicit_id_removal` violation（含缺失 ID、所属章节锚、fix_hint：「补回该章节 MODIFIED 块的结构条目，或用锚定该章节的 REMOVED-ITEMS 块点名」）。
- **反向校验**：REMOVED-ITEMS 点名的 ID 不属于其锚定章节的既有结构化 ID 集合 → `delta_removed_unknown_id`（含拼写不存在与「点名了别的章节的 ID」两种形态）。
- **新文件跳过**：目标主文档不存在（delta 创建全新文档）时跳过守恒——无既有条目可保。
- **ADDED 块**：不触及既有章节、不产生守恒义务（纯新增天然守恒）。

#### 2.33.2 章节锚与唯一定位（fail-closed）

- 段标记的标题部分是**章节锚**，支持两种形态：
  - **单段锚**：`## MODIFIED — 二、冒烟测试用例`——仅当该标题在目标主文档中**唯一**时合法；
  - **标题路径锚**：`## MODIFIED — 四、smoke runner 覆盖强制规则发布后冒烟用例 > 二、冒烟测试用例补充`——以 ` > ` 连接父级到目标级标题，用于目标标题在文档中重复时唯一定位（真实语料：`core-smoke-test-cases.md` 中 `### 二、冒烟测试用例补充` 重复 7 次，分属不同父章节）。
- **解析规则（确定性，禁止猜测）**：锚在目标主文档中解析到 **0 个或 ≥2 个**章节 → fail-closed，产生 `delta_section_anchor_unresolvable` violation（诊断区分 not-found / ambiguous 与候选位置列表）；判据**不得**取第一个命中、不得合并同名章节、不得按 delta 内容反猜目标。
- 该定位规则同时约束三方：change-lint L8、`openlogos merge` 消费点、merge-executor 应用 delta 时的人工定位（歧义即暂停询问，与「冲突时询问」原则一致）。
- **安全重建规则**：只有锚唯一命中后，才可使用目标文档中的 `hit.level + hit.text` 重建 retained 根标题；不得从单段锚或标题路径锚字符串直接扫描 ID，因为父路径或标题散文可能提及其它 ID。锚 0 命中或多命中时仍只报 `delta_section_anchor_unresolvable`，不建立任何 retained 根标题。
- **最小豁免边界**：重建只证明目标根标题自身仍在最终章节中；原章节内嵌 `SXX`/`DXX`/编号标题、测试表 ID 与带身份场景表行仍按原结构位置逐项对账，缺失时照常报 `delta_implicit_id_removal`。

#### 2.33.3 ID 模式注册表（单点维护）

守恒覆盖的 ID 类别由统一注册表定义，注册表是唯一事实源，**严禁在注册表外散落第二份 ID 正则**：

| 类别 | 文法 | 结构化抽取位置 |
|------|------|----------------|
| 测试 ID | `UT-*` / `ST-*` / `SMOKE-*`，token 判形复用既有 `parseTestCaseIds` 权威 parser | 测试用例表 **ID 首列单元格**（结构识别对齐既有 `extractStructuredTestIds` 模式，先认结构位置、再用 parser 判形） |
| 场景 ID | `SXX`（如 `S05`、`S37`） | `## SXX:` / `### SXX` 形态**章节标题**；场景总览 / 场景地图表**行首列** |
| 功能规格节号 | 完整编号 token：`N(.N)*` 多级数字 + 可选**直接单字母后缀**或**末级点分单字母**（等价 `N(?:\.N)*(?:[A-Za-z]|\.[A-Za-z])?`；覆盖 `2.33`、`2.29.1`、`2.29.2`、`2.2b`、`2.2c`、`2.5a`、`2.7A`、`2.13.1`、`2.19.A`、`2.19.B`、`2.19.C`、`2.20.A`、`2.20.B`、`2.20.C`、`2.20.D` 等既有全部形态） | **标题行**（`### <编号> <标题>` 与 `§<编号>` 引用形态）；**完整 token 即 ID**——`2.29.1` 与 `2.29.2` 是不同 ID、二者均不坍缩为 `2.29`；`2.2b` 与 `2.2c` 不同 ID；`2.19.A` 与 `2.19.B` 不同 ID、均不坍缩为 `2.19` |
| 版本号 / 散文小数排除 | — | 节号只从标题行抽取，`0.13.21`、散文中的 `1.5` 等天然不入集合；标题行外的 `§N.NN` 引用视为散文提及、不计入保留 |

- **兼容语料回归（强制）**：实现须先从当前全部受管规格（feature-specs / cli-experience / requirements / test / smoke 等）的标题生成兼容语料，闭合文法必须识别语料中全部既有编号标题；逐个删除任一标题须产生守恒违规（corpus 回归锚定，防文法漏形态）。
- 注册表扩展（未来新增 ID 类别，如决策记录 `DXX`）只改注册表一处，判据函数零改动。
- **残差（如实标注）**：仅「结构化 ID 条目内部的无编号散文」不在机器门内——删散文与改写散文机器不可分，而改写正是 `MODIFIED` 的正当用途；散文所在章节的整体消失仍被章节级 ID（`SXX` / 节号）守恒抓住，最严重的条目级 / 章节级丢失形态均在门内。散文的「不得隐式删除」保留为 spec 契约与 change-writer / merge-executor 行为规范。

#### 2.33.4 显式删除的两种形态（REMOVED 语义零改动）

| 意图 | 写法 | merge 执行语义 |
|------|------|----------------|
| 删除整个章节 | `## REMOVED — <唯一章节锚>`，块内说明删除原因（建议同时列出该节 ID 供审计） | **既有语义不变**：删除锚定章节全节；该节全部既有结构化 ID 视为随章节显式删除，守恒不再另行要求点名 |
| 删除章节内部分条目 | `## MODIFIED — <唯一章节锚>`（携带删除后剩余的**全量**内容）**+** `## REMOVED-ITEMS — <同一章节锚>`（逐行点名被删 ID：`- <ID> — <删除原因>`） | **REMOVED-ITEMS 是纯声明性标记**：merge / merge-executor **不据其执行任何编辑**——物质变更完全由 MODIFIED 块的整节替换完成；REMOVED-ITEMS 仅作为守恒判据的点名采信来源与审计记录 |

- 这样设计使「部分删除」**无需新的合并操作语义**：整节替换（MODIFIED）本就确定性地物化了删除结果，REMOVED-ITEMS 只回答「这些 ID 的消失是否显式授权」。`ADDED / MODIFIED / REMOVED` 三标记基本语义保持零改动（提案非目标成立）。
- 约束：REMOVED-ITEMS 块必须与同锚 MODIFIED 块**成对出现**（有点名而无对应 MODIFIED → 点名无物质载体，判 `delta_implicit_id_removal` 的对偶缺陷，fix_hint 提示补 MODIFIED 块）；点名行固定语法每行 `- <ID> — <删除原因>`，仅散文提及不构成点名。
- L4（段标记与脱模板）扩展承认 `REMOVED-ITEMS` 为合法段标记；仅含 REMOVED-ITEMS 而无 ADDED/MODIFIED/REMOVED 的 delta 仍判非法（无物质变更载体）。

#### 2.33.5 两道点数

| 道次 | 执行者 | 时机 | 拦截目标 | 失败后果 |
|------|--------|------|----------|----------|
| 事前点数（主门） | 确定性 CLI（`cli/src/lib/change-lint.ts` 单点判据） | change-lint L8（产出点）与 `openlogos merge`（消费点，打包调用同一函数） | delta 写错（隐式删除 / 锚不可解析 / 点名越界） | lint exit 2；merge 拒绝生成 MERGE_PROMPT（与模板骨架拒绝同级、非零退出） |
| 事后点数（兜底自检） | merge-executor（AI） | 合并落盘后、写 `SPEC_MERGED` 前 | delta 合法但 AI 合并执行出错 | 报告差异并暂停，不写 `SPEC_MERGED` |

事后点数公式（按结构化口径逐文档清点）：合并后主文档实际结构化 ID 集合 == 合并前 − REMOVED 整节 ID − REMOVED-ITEMS 点名 + delta 新增。

- 遵守既有不变量：lint 与 merge **共享同一批判据函数**（单一事实源，严禁第二份判据）。
- 新增 violation code `delta_implicit_id_removal`、`delta_removed_unknown_id`、`delta_section_anchor_unresolvable` 扩册进 `ChangeLintViolationCode` 闭合枚举（详见 `spec/cli-json-output.md` §3.15）。
- 零回归：L1–L7 行为、合法 delta 的 merge 消费行为、三标记基本语义均不变。

#### 2.33.6 archive 审计定位（audit-only 契约）

- **提案一旦归档，其内容仅供审计**：`logos/changes/archive/` 不是任何规格内容的事实源。
- **resources 自足性**：所有「当前有效」的规格内容必须存在于 `logos/resources/`（方法论规范在根 `spec/`、Skill 在根 `skills/`）；任何流程、Skill、CLI 均不得依赖读取 archive 内容。
- **可删除**：archive 过期后可整体或部分删除，删除不得损失任何当前有效信息；`MERGE_PROMPT.md` 等纯派生物由「全部可删」覆盖，无需单独分类。
- 守恒门（2.33.1–2.33.5）是本契约的机器保障：条目退出 resources 只能显式发生并留有 REMOVED / REMOVED-ITEMS 记录，「resources 自足」从口号变为可验证性质。
- 权威文字声明落 `spec/change-management.md` 与 `spec/directory-convention.md`（随本提案 delta 产出）。



### 2.34 决策记录沉淀能力（S38）

> 来源变更：decision-record-capability（社区 RFC issue #12 补充观察）。位于 §2.33（S37 守恒门与 archive 审计定位）之后。承接 §2.33.3 预留的「未来新增 ID 类别，如决策记录 `DXX`，只改注册表一处」。

#### 2.34.0 两阶段 bootstrap（delta-r1 F1）

`deltas/decisions/` 是**尚未注册**的 delta 类别：现行 `cli/src/lib/delta-classify.ts` 的 `DELTA_TO_RESOURCE` 与合法类别白名单仅含 `prd/api/database/scenario/test/spec/skills`，对 `deltas/decisions/` 判 `delta_path_invalid`、`openlogos merge` 在生成 `MERGE_PROMPT` 前即拒绝。而注册该类别属代码改动、只能在 merge 后实现（先规格后代码）。因此：

- **本能力（S38）本身不产 `deltas/decisions/` 记录**——本案先合并能力规格，并在 `[code]` 注册 `decisions` 类别（`delta-classify.ts` / `flow-derive.ts` / `proposal-lifecycle.ts` 的 `MERGE_SUPPORTED_DELTA_DIRS(_FOR_UI)`）与索引扫描（§2.34.1）。
- **首条 dogfood 决策记录 `core-D01-*` 由后续变更**在类别注册上线后产出——届时 `deltas/decisions/` 已是合法可 merge 类别，端到端 dogfood 才成立。

#### 2.34.1 沉淀位置、命名与 resource_index（顶层 decisions/ + 全局 DXX）

- **目录**：顶层 `logos/resources/decisions/`（与 `prd/`、`api/`、`test/`、`database/` 平级）。决策跨 Why / What / How 三层通用，单一顶层目录使 AI 与人只需检索一处——直接回应 issue #12「决策理由检索率最低、需先知道 slug 才找得到」。**不置于** `prd/1-product-requirements/` 下（决策不限需求层）。
- **命名**：`<module>-DXX-<slug>.md`（如 `core-D01-decision-record-capability.md`），遵循既有模块前缀惯例。
- **resource_index 扫描器扩展（delta-r1 F3，需代码）**：现行 `cli/src/lib/sync-resource-index.ts` 的 `scanCandidateFiles()` 逐项扫描 `prd/api/database/test/scenario/verify/implementation`，**不含 `decisions`**；`inferResourceDesc()` 亦无决策记录规则。故本能力**必须扩展统一扫描器**：`scanCandidateFiles()` 纳入 `logos/resources/decisions/`，`inferResourceDesc()` 增 `<module>-DXX-*.md` 的内容化 desc 规则。扩展后 `openlogos index` / `sync` 才能发现新决策记录并生成内容化描述并进入 `resource_index`。**不得**声称「既有机制自动收录、无需新增扫描」。

#### 2.34.2 决策记录文档结构（标准 ADR 变体）

每条决策记录至少含下列章节：

| 章节 | 内容 |
|------|------|
| 状态 | `proposed` / `accepted` / `superseded by DYY` |
| 背景 | 面临什么问题、什么约束 |
| 决策 | 拍板的结论（一句话可引用） |
| 理由 | 为什么选它——含关键论据与实证 |
| 备选方案 | 被否掉的选项 + 否掉原因 |
| 影响面 | 该决策约束哪些规格 / 代码 / 流程 |
| 来源 | 产生该决策的提案 slug + 相关 issue 链接 |

#### 2.34.3 升格判据（与「变更原因」分工）

「变更原因」是 proposal 每案必填的**叙述性动机**，留在 proposal / archive，**不机械复制进 resources**——否则把 issue #12 实测的 archive 检索污染（72–87% 命中在 archive）原样搬进 resources。决策记录是**少数**值得长期复盘的**拍板**，满足任一即升格：

1. 立了未来变更必须遵守的**不变量 / 约束**；
2. 在**真实备选之间**做了取舍，且被否选项将来可能被重新提出（记下理由以免反复争论）；
3. **跨多个规格 / 组件**。

**一句话测试**：「读合并后的规格本身，能否还原这个 why？」——能→不升格；规格只说 what、而 why 与被否方案会随 proposal 归档丢失→才升格。明确**不升格**：bug 修复、机械重构、发版 bump、trivial 改动。该判据写入 `skills/change-writer/SKILL.md` 作为产出指引。

#### 2.34.4 DXX 分配与所有权（delta-r1 F2/F5）——merge-executor 在 apply 时定号

- **分配公式（全局唯一，闭合；delta-r2 F5：基准只含已落盘、不含本批）**：`base = max(configured_next_id ?? 1, max(logos/resources/decisions/ 中【已落盘】DXX，空集按 0) + 1)`——**基准只从【已落盘】记录取最大值，绝不把本批 `deltas/decisions/` 待落盘 DXX 纳入 max**。本提案候选按**不依赖待分配 DXX 的稳定顺序**（文件名 slug 声明序）排列，第 `i` 条（**0 基**）`expected_i = base + i`；校验每条「文件名 DXX == 标题 DXX == `expected_i`」、与既有资源或本提案内**重复即拒绝**（阻断）；全部 apply 成功后持久化 `next_id = base + 候选数`（= 全部已落盘 DXX 之最大 + 1）。仅递增 `next_id`、或把本批候选纳入 max，均不能保证唯一——前者遇 stale/缺失 counter 但已有决策文件会重复分配，后者会把首条合法记录（拟号 D01）算成 D02 后自拒（故基准取 `next_id` 与「已落盘最大 +1」较大者、且排除本批）。
- **事务所有者 = merge-executor（不是 `openlogos merge`）**：`openlogos merge` 只校验 delta + 生成 `MERGE_PROMPT` / `MERGE_PROMPT_GENERATED`；**实际落盘、分配 DXX、持久化 `decision_counter.next_id = max(全部已落盘 DXX) + 1`、更新 `resource_index`** 均由 **merge-executor 在 apply 时**、于同一提交内完成，最后写 `SPEC_MERGED`。这与现行 `scenario_counter` / `feature_counter` 一致（「AI 维护、CLI 不取号、仅读取侧解析」，见 `project-yaml.ts`）——故 `project-yaml.ts` 只**读取侧解析** `decision_counter`，**不新增 CLI 取号 helper**（不引入第二套计数逻辑）。
- **失败语义**：apply 冲突 / 失败 / 用户中止时**回滚**（不提前消耗编号，避免「计数器已前移、决策不存在」半状态）；重跑幂等（同一 delta 集重复 apply 得同一 DXX 分配与同一 `next_id`）。
- **不含「已确定的设计决策」章节的提案，全流程行为与现状完全一致（零回归、零负担）**；决策记录走既有 `deltas/ → merge → merge-executor apply` 通道，**不新增 `openlogos decision` CLI 命令**。

#### 2.34.5 change-lint 决策记录提示（warning 级，不阻断门；契约见 cli-json-output §3.15）

- `openlogos change-lint` 新增检查：proposal 含「已确定的设计决策」章节，但 `tasks.md` `[delta]` 无 `deltas/decisions/` 产出任务时，产出 **warning 级**提示（code `decision_record_section_without_delta`）。
- **warning 不改变 exit code、不阻断 plan / spec 门**（区别于 L1–L8 的 violation）。理由：「本次变更是否立下值得记录的决策」是**判断题、非机器可判定事实**；硬门会逼着不需要 ADR 的变更硬写噪音、或用主观标准卡住流程。对比 S37 守恒门可为 violation（「有没有隐式删 ID」是机器可判定的结构事实），本项性质不同，故取 warning。
- **机器契约唯一事实源 = `spec/cli-json-output.md` §3.15（delta-r1 F4）**：`change-lint --format json` 的 `data.warnings[]` 字段的**出现 / 省略规则、item 闭合字段、稳定排序、与 `pass` / exit code 的正交关系、warning 与 violation 并存时的 envelope** 均由 §3.15 权威定义（本提案含 `deltas/spec/cli-json-output.md` MODIFIED）。为保「零回归 / 零漂移」：**`warnings` 仅在非空时出现，否则整个字段省略**（无决策 warning 时输出与现状逐字节一致，锚定 UT-S38-03）。`warnings[]` 不进 `ChangeLintViolationCode` 闭合枚举（§3.15 的失败性语义纯净）。

#### 2.34.6 守恒保护与 superseded 生命周期（S37 联动）

- **`DXX` 纳入 S37 守恒门 ID 模式注册表**（§2.33.3 已预留：注册表扩展只改一处、判据函数零改动）：决策记录条目（决策记录文档标题 / 首列结构位置携带的 `DXX`）受隐式删除保护——删除必须走显式 `REMOVED`（删整条记录）或同锚 `MODIFIED` + `REMOVED-ITEMS` 点名，否则 `delta_implicit_id_removal`。
- **推翻 / 替代**：新决策推翻旧决策时**不删除**旧记录，改其「状态」为 `superseded by DYY`（用 `MODIFIED` 携整条剩余全量、仅改状态字段——`DXX` 在结构位置保留、守恒通过），并由新记录在「来源 / 关联」引用旧 `DXX`。决策历史因此完整留在 `logos/resources/decisions/` 活文档内、可检索、**不依赖 archive**——与 §2.33.6 audit-only 契约一致。

#### 2.34.7 零回归与非目标

- 不追溯为存量已归档提案补写决策记录（项目可自行按价值挑选沉淀，走正常提案）。
- 不强制所有提案产出决策记录（无「已确定的设计决策」章节 → 全流程零改动）。
- 不实现 archive 保留策略 / `archive --prune`（issue #12 请求 2，团队已在该 issue 回应中暂缓；与本能力正交）。
- 既有 L1–L8 检查、merge / merge-executor / archive 对无决策章节提案的行为、`ADDED / MODIFIED / REMOVED` 三标记语义均不变。

## 三、功能验收摘要

### S01
初始化后必须生成完整目录、配置和 AI 指令文件；其中 `logos/resources/reference/` 必须默认包含 `requirement/`、`todolist/`、`code/`、`image/`、`temp/`、`note/` 子目录。若根目录已存在 `AGENTS.md` / `CLAUDE.md` 或大小写变体，OpenLogos 必须按 managed block 合并策略写入自身托管片段，保留用户自定义配置。

### S05
next 必须输出最可执行建议，而不是多条并列建议；存在活跃提案时，next 必须优先读取提案级部署决策。无需部署的提案在 verify PASS 后建议 archive；需要部署的提案在 verify PASS 后建议由用户明确授权部署；部署决策冲突时建议修正 proposal / tasks，不建议部署、smoke 或归档。

### S08
sync 必须同时处理 AI 资产和资源索引。刷新 `AGENTS.md` / `CLAUDE.md` 时只能替换 OpenLogos 托管片段，不得覆盖托管片段外用户内容。

### S09
change/merge/archive 必须构成闭环；提案填写阶段必须同步形成部署影响判断。`proposal.md` 声明无需部署时，`tasks.md` 不得出现 `[deploy]` section；声明需要部署时，必须有 `[deploy]` section，并在 delta 阶段补齐部署方案与 smoke 影响。AI 生成 proposal/tasks 后必须先做一致性自检，自检失败不得进入 delta-writing。

**Windows 外部归档 watcher 握手（win32-archive-watcher-handshake）**：在 Windows 上，`openlogos archive` 在 rename 前必须与所有「未过期、projectId 匹配、capabilities 含 prepare」的活跃 RunLogos 实例完成有界文件协议握手，等其释放监听句柄后再 rename（详见 §2.31）。握手只负责释放句柄，不改变归档资格、授权、verify、smoke、guard 删除时机、归档目录命名等既有规则。快照为空（未装/未运行/未监听）时走既有 rename 快路径、不引入等待；ACK 超时、实例 failed、遇不可协调监听者（旧版持句柄致 EPERM、capabilities 不足、未知高版本）均 fail-closed：不 rename、不动 guard、不自动重试。**非 Windows 平台完全不启用本协议。**

#### S09 openlogos change 模块归属解析（fail-closed，issue #17）

`openlogos change <slug>` 创建提案时确定归属模块 `moduleId`（写入 `.openlogos-guard.module` 与 `proposal.md` 头 `> module:`）。解析走**确定性决策表**，无 core 时 **fail-closed**、不隐式回退首模块：

| # | 条件 | 行为 | 输出 / 退出码 |
|---|------|------|--------------|
| 1 | 传入 `--module <id>` 且 id ∈ `modules[]` | 归属该模块 | `归属模块：<id>`；exit 0 |
| 2 | 传入 `--module <id>` 且 id ∉ `modules[]` | 拒绝 | `模块不存在` + 合法清单；exit 1 |
| 3 | 未传 `--module`，`modules` 恰 1 个 | 自动归属该模块 | `归属模块：<id>（自动挂靠，当前只有一个模块）`；exit 0 |
| 4 | 未传 `--module`，多模块且存在 `id: core` | 默认归属 `core` | `归属模块：core（默认挂靠 core，可用 --module <id> 指定其他模块）`；exit 0 |
| 5 | 未传 `--module`，多模块且**无** `id: core` | **fail-closed 拒绝** | 错误 + 可选模块清单 + 重试命令；**非零退出** |

**关键不变量**：

- **文案与实际一致**：第 4 行 `change.moduleDefault` 文案里的「归属模块：{module}」与括号内语义必须指同一模块——修正原实现「`{module}` 插 `modules[0]`、括号却写默认 core」的不一致（该不一致仅在无 core 的多模块下出现，因为原逻辑第 5 类也落到该文案）。
- **不选 `modules[0]`**：第 5 类不得回退 `modules[0]`；YAML `modules[]` 数组顺序不承载归属语义。
- **单模块归属「该模块」（非固定 core）**：第 3 类归属 `modules[0]` 当且仅当**恰有一个模块**——归属其唯一 id（可能非 `core`），不得硬编码返回 `core`。
- **原子失败**：第 2、5 类拒绝必须在**建目录 / 写 proposal / tasks / deltas / guard 之前**完成——解析失败即退出，不残留半成品（对齐既有「已存在提案 / guard 冲突」的前置校验位置）。
- **可运行的重试命令（第 5 类，无字面 `<id>`）**：错误输出为**每个合法 module id 各生成一条以【实际 slug】 + 该 id 组成的完整可执行命令**，按 `modules[]` 声明顺序列出——**不得**输出含字面 `<id>` 占位符的单条命令（占位符不是合法 id，且 shell 可能把 `<...>` 当重定向，用户仍须手工替换，违背「可运行」验收）。文案 `en` / `zh` 两套并存（`i18n.ts` 开放字符串键，缺任一 key 运行时会直接显示 key 名）：

  ```text
  # zh
  Error: 当前项目包含多个模块且未配置 core，无法推断变更归属。
  请任选一个模块重试：
    openlogos change staging-executor-bootstrap-pipeline --module portal-identity
    openlogos change staging-executor-bootstrap-pipeline --module portal-crm
    …（覆盖全部合法 module id，按 modules[] 顺序）
  # en
  Error: this project has multiple modules and no `core`; cannot infer change ownership.
  Retry with one of:
    openlogos change staging-executor-bootstrap-pipeline --module portal-identity
    …
  ```

**零回归**：第 1、3、4 三条正确路径的输出与退出码与本次修复前**逐字节一致**；单模块 / 显式 `--module` / 多模块含 core 的既有行为不变。若未来需项目级默认，另评估显式 `default_module` 配置，不复用数组顺序隐式语义（见决策记录 `core-D01-change-module-fail-closed`）。

### S11
status 必须显示阶段进度、活跃变更、提案级部署决策、部署进度摘要和下一步建议。JSON 输出必须暴露部署决策字段、部署进度摘要和任务文档入口，供 RunLogos 面板判断是否展示部署按钮、smoke 按钮和归档按钮。`deployment_decision_conflict=true` 时必须展示为阻塞态。

### S13
verify 必须关联测试用例与运行结果，并负责在读取结果前触发配置的测试预跑命令。若配置了 `regression_command` 与 `incremental_command`，verify 必须按顺序执行并合并结果；若配置了 `verify.sandbox_mode`，预跑命令必须通过沙箱执行器运行，并在 JSON 输出中暴露 `sandbox` 诊断：写入审计豁免沙箱内一次性依赖目录（规范化后存在完整路径段严格等于 `node_modules`，见 §2.9 依赖目录豁免），豁免仅产生 `sandbox.infos` 信息级说明、不改变 `sandbox.status`、不进入 `pre_run.diagnostics`；沙箱复制与执行必须满足 §2.9 symlink 隔离与运行期写保护不变量——启动前逃逸链接按无法隔离处理，运行期由 OS 级写保护在写入发生前阻断（含运行期新建/改写的链接），写保护不可用时 `always` 失败、`auto` 告警降级；白名单结果文件采用定点采集回收，位于 `node_modules` 下亦不丢失。若覆盖不足且无预跑配置，必须诊断可能只运行了局部测试，并给出配置建议。若活跃提案新增或修改 smoke 用例，verify 或 code completion gate 还必须执行 smoke 覆盖预检，提前发现 smoke runner/reporter 缺失，避免问题延迟到部署后暴露。

### S14
launch 必须检查验收、部署和 smoke 门禁。切换 launched 后重新生成 AI 指令与策略时，只能更新 OpenLogos 托管片段，必须保留用户已有根指令配置。

### S15
SQL 注释解析必须保留表与字段元数据。

### S16
JSON 输出必须与文本输出共享同一事实源。`openlogos verify --format json` 必须暴露预跑命令执行状态、阶段结果路径、合并策略、沙箱执行状态、覆盖不足诊断与修复建议，供 RunLogos 展示，不要求客户端复刻测试编排逻辑。`openlogos smoke --format json` 必须暴露 smoke 门禁指标与沙箱执行状态。

### S17
模块增删改必须同步 YAML 与引用。

**YAML 解析错误分层与写路径防护（fix-module-cmd-yaml-error-handling）**：
- **统一读取路径**：`module` 命令族（list / add / rename / remove / set-product-type）读取 `logos-project.yaml` 必须走 `lib/project-yaml` 的恢复读取（严格解析失败时 AST 恢复 + `yaml_diagnostics`），与 `status` / `next` / `verify` / `feature` 同一口径；禁止本地简化读取把解析异常静默折叠为空对象。
- **错误分层，禁止折叠**：解析失败且无法恢复出 modules → 独立错误码 `PROJECT_YAML_UNPARSABLE`（附解析器原始错误与行号），绝不折叠为 `MODULE_NOT_FOUND`；`MODULE_NOT_FOUND` 仅在「yaml 正常解析或已恢复出 modules，且 modules 中确实没有该 id」时使用。恢复态（`parse_status: recovered`）下 `module list` 正常返回恢复出的 modules，JSON envelope 附可选 `yaml_diagnostics` 字段（口径与 `status` 一致）。
- **降级态写防护（数据不摧毁不变量）**：本次读取走过恢复路径或解析失败时，写命令一律拒绝写回，报独立错误码 `PROJECT_YAML_DEGRADED_WRITE_REFUSED` 并提示先修复 yaml；任何降级态下写命令执行前后 `logos-project.yaml` 文件字节必须保持不变——绝不把恢复态或空对象序列化落盘。

### S18
resource_index 必须能反向索引当前真相源。

### S19
smoke 必须验证部署后环境的最小可用链路，但只在提案级 `smoke_required: true` 且部署完成后进入。部署进度摘要仅能来自 `tasks.md` 的 `[deploy]` section，不能把 `[code]` section 误当作部署进度。若配置了 `smoke.sandbox_mode` 且存在 `smoke.command`，CLI 必须通过沙箱执行器运行 smoke 命令，并在文本与 JSON 输出中暴露沙箱诊断；沙箱写入审计豁免沙箱内一次性依赖目录（规范化后存在完整路径段严格等于 `node_modules`，见 §2.9 依赖目录豁免，与 verify 共享同一执行器语义），豁免说明走 `sandbox.infos` 信息级通道；symlink 隔离与运行期写保护不变量（含能力分层）与白名单定点采集回收同样适用。若 smoke 用例来自当前提案新增或修改，`openlogos smoke` 必须能区分 runner 缺失、reporter 缺失与用例 uncovered，并在 JSON 中暴露诊断码。

### S20
adopt 后必须生成完整 `logos/` 目录、`logos.config.json`、`logos-project.yaml`、`AGENTS.md`、`CLAUDE.md`、`logos/spec/` 和所选 AI tools 的 Skills / 插件 / 命令资产；生成的模块标记为 `bootstrap: adopted` 与 `lifecycle: launched`；`logos/resources/reference/` 必须默认包含 `requirement/`、`todolist/`、`code/`、`image/`、`temp/`、`note/` 子目录；同时应为可识别测试栈写入 verify 预跑配置与推荐沙箱配置，无法推断时输出 TODO。若存量项目已有 `AGENTS.md` / `CLAUDE.md` 或大小写变体，adopt 必须合并写入 OpenLogos 托管片段并保留用户自定义配置。`status` 必须将 Initial 文档基线显示为「已跳过（存量项目接入）」；`next` 必须输出补文档引导；`launch` 必须豁免 Initial 文档门禁。目录已存在 `logos/logos.config.json` 时必须拒绝重复执行并报错。历史 `bootstrap: skipped` 项目必须保持兼容。

### S21
`deploy-done` 必须让 `VERIFY_PASS → ready-to-deploy → ready-to-smoke/deploy-done` 的状态流转由 CLI 统一管理。`DEPLOY_DONE` 与 `[deploy]` 任务勾选必须保持同步；重新部署后必须清理旧 smoke 结论。

### S22
`flow show` 必须能从包内内置模板加载 raw flow，并在 `--resolved` 时正确应用项目 overlay 的 `skip` / `add` / `modify` / `reorder` 四种操作（按 node id strategic-merge）。`@vN` 版本不匹配必须告警而非静默；overlay schema 非法必须报错而非输出半成品。`--format json` 必须暴露 `lifecycle`、`resolved`、`flow`、`overlay_applied`、`builtin_version`、`warnings[]`。本能力**不得改变** `status` / `next` 既有行为。

### S23
`watch` 必须以 `status` 同一派生数据源（`collectStatusData`）实时输出：**启动先输出一次初始快照**，之后**仅在 `data` 深比较发生变化时**输出，每条携带 `seq` / `timestamp`；必须继承 `--module`；`--interval` 默认 2s；`--format json` 输出 JSON 流，文本模式变化时重渲染；Ctrl-C 优雅退出；全程只读无副作用；项目未初始化报 `PROJECT_NOT_INITIALIZED`。

### S24
`next --auto` 必须只对 launched 现有人类停顿点对应 gate 生效：可跳门 `ready-to-delta`（`plan-exit`）/ `ready-to-merge`（`spec-exit`）/ `ready-to-implement`（`slice-exit`）/ `ready-to-deploy`（`deliver-entry`）均 `skippable:true`、auto 下放行并向 `GATE_AUTO_PASSED` JSONL 追加 `{gate_id, proposal_step, timestamp}`；`gate:implement:loop-exhausted`（默认 `skippable:false`）保持人类停顿；`ready-to-smoke` 不涉及。plan 门与 slice 门放行均仅审计、不推进状态。部署放行依据为本次响应 `gate_auto_passed=true`，历史审计行不构成授权。重复 `--auto` 必须追加多行（不去重）。**默认 `next`（无 `--auto`）与 `status` 必须忽略 `GATE_AUTO_PASSED`、绝不因其越过 gate**，由 golden 锁定 auto/gate 字段。

### S25
overlay 必须真正驱动派生：**initial** 四操作经 `status`/`next` 生效；**launched** 仅 `add`/`modify` 生效，builtin `skip`/`reorder` 派生入口 fail loud（`FLOW_SCHEMA_INVALID`）。overlay-added 节点经 `overlay_nodes`/`current_node` 承载；**无 overlay 时新字段省略、默认派生 golden 零漂移**。

### S26
`cmd:` 谓词必须仅作用于 overlay-add 节点（builtin modify-cmd → `FLOW_SCHEMA_INVALID`），禁同节点双 cmd；**仅 `next` 执行**（exit 0→done 瞬态续推、非 0/超时→active+结果字段、budget=1），`status`/`watch` 显示 `pending` 不执行；命令不存在=非 0、shell 起不来=`FLOW_CMD_SPAWN_FAILED`；无 cmd 项目 golden 零漂移。

### S27
implement loop 真迭代在 overlay `set-loop`（`max_iters>1`）**或 builtin launched 默认激活**（`implement` 默认 `max_iters:30` + `until:code_slices_green`，见 2.22）时生效；`initial.yaml` implement 仍 `max_iters:1`、initial 多模块不激活。激活时 `openlogos verify` 追加 `LOOP_ITERS` 账本，派生 `loop_state`（`iteration`/`converged`/`escalated`）；`iteration` 按当前 module 过滤计数、`converged` 按 `until` 判定（`tests_green` = 末轮 pass；`code_slices_green` = `section_complete:code ∧ tests_green`）、`escalated`=`iteration>=max_iters && !converged`。loop 激活时 implement 出环以 `converged` 为准、覆盖内节点 `done_when`；未收敛时 `status`/`next`/`watch` 一律不得推进到 deliver/deploy/launch/archive。next 在未收敛&未达上限时提示继续迭代，达上限 escalated 时升级 human gate（`gate_id=gate:implement:loop-exhausted`、`skippable` 默认 `false` 可 overlay 覆盖、不新增 `proposal_step`），收敛后出环续推。status / watch 只读展示 `loop_state`、不执行测试。

### S28
`openlogos next` 必须新增 `next_node` 编排提示对象，取自 **resolved flow（含 overlay）** 的「本次 next 响应**最终建议处理的真实 flow 节点**」的 hints（`id`/`name`/`subflow_id` + `skill`/`working_agent`/`review_agent`/`pre_script`/`post_script`，后 5 个固定存在、`string|null`、不透明标签、A 被动不执行）。默认 = 当前前沿节点（三路解析：overlay `current_node` / launched `STEP_TO_CURRENT_BUILTIN[step]` / initial `current_phase`→`PHASE_KEY_TO_NODE_ID`，禁用正向表反查）；overlay `modify` 重绑 agent 必须如实反映。挂载与 `current_node`/`loop_state` 同构（`modules[].next_node` / legacy 顶层）。例外：**R3** cmd done 续推→指向续推后节点（非已 done cmd）、cmd 失败/超时→指向 cmd 节点、budget=1→第二个 pending cmd；**R4** `gate_auto_passed===true`（--auto 放行）→省略；**R7** loop 阻塞未达上限→指向工作节点（overlay current_node 优先；否则 `id=code` 未 skipped，非 verify；`code` 缺失/被 skip→省略，仅合法 resolved flow；launched builtin skip 在 S25 已 FLOW_SCHEMA_INVALID）/ escalated 达上限→省略；**R5** 命令级建议（all_done / 无 active proposal→`change <slug>` / 补 baseline / launch）→省略。与 cmd（S26）/ loop（S27）/ `--auto`（S24）正交、互不覆盖机器字段。**仅 next 暴露，`status`/`watch` 不动**；本切片有意为 next 新增字段并重新 baseline `golden-baseline.test.ts`，复核 diff 仅 `next_node`。

### S29
M2 预留收尾必须一次性收掉 3 个轻量项，全部 overlay/字段 opt-in、builtin 模板零变更、golden 零漂移、A 被动派生不变：
- **A·loop 退出 gate 可跳**：`set-loop` 的 `set` 白名单必须扩为 `max_iters`/`until`/`exhausted_gate`，`exhausted_gate` 仅允许 `{skippable:boolean}`；派生 `loop_state.exhausted_skippable`（= resolved loop 的 `exhausted_gate.skippable`；**仅当 overlay 写了 `exhausted_gate` 时输出，否则省略、按 `false` 处理**）。`next --auto` 在 `escalated` 且 `exhausted_skippable===true` 时必须自动放行退出 gate（`gate_id=gate:<subflow>:loop-exhausted`、`skippable:true`、`gate_auto_passed:true`、追加 `GATE_AUTO_PASSED` 审计行、action 转 proceed，放行未收敛代码无人值守）；默认 `false` 时必须固定阻塞、不 auto-pass、不写审计（S27 不变）。高危 opt-in，须用户显式声明；OpenLogos 只声明，执行/授权由宿主权限模式决定。`set` 非白名单 key / `exhausted_gate` 非法 key / `skippable` 非布尔 → `FLOW_SCHEMA_INVALID`。`proposal_step` 枚举不新增。
- **B·fan-out 聚合阈值**：fan-out 节点必须支持可选字段 `coverage_threshold`（float `0<x<=1`，仅 `done_when: all_present` 节点有效，非法/越界/非数 → `FLOW_SCHEMA_INVALID`）；`covered/total >= coverage_threshold` 即判该 fan-out 节点 done；缺省（不写）等价 `all_present`（阈值 1.0、100% 覆盖）；`total==0` 维持现状（未 done）。覆盖度对象 `{total,covered,missing}` 不变；机器输出仅在显式设置时带该字段。
- **C·loop 内 fan-out 收敛语义定死 = 整组收敛**：loop（implement）内含 fan-out 时必须整组收敛——收敛裁判仍是测试绿（`until: tests_green`），fan-out 节点按各自 `all_present`/`coverage_threshold` 独立完成；不引入 per-instance 迭代、不新增字段、不留悬空 schema。关闭 §13「每实例迭代 vs 整组收敛」预留。
- 三项与 loop 真迭代（S27）、`next --auto`（S24）、fan-out 覆盖派生（S22/S25）正交、互不覆盖既有机器字段；builtin 不写任何新字段/overlay → `status`/`next`/`watch`/`flow show` golden 逐字节零漂移。

### S30
`cmd:` 谓词必须放开到 launched 的 `verify` / `deploy` / `smoke` 三个 gate，且仅这三个、按精确 `(节点, 字段)` 白名单：`verify.done_when` / `verify.fail_when` / `smoke.done_when` / `smoke.fail_when` / `deploy.done_when` 经 overlay `modify` 改 cmd: 合法；`deploy.fail_when`（deploy builtin 无 fail_when）及其它任意 builtin 节点 / 字段改 cmd: → `FLOW_SCHEMA_INVALID`；同节点双 cmd（沿用 S26 决策 B）、空命令均 `FLOW_SCHEMA_INVALID`。求值必须 **per-field 独立**（cmd 字段 live 重评、瞬态、不写 marker，非 cmd 字段照常，`fail_when` 优先 `done_when` 不变）+ **frontier**：`status` / `watch` 不执行 cmd，节点态按序短路（非 cmd `fail_when` 命中 → failed；否则非 cmd `done_when` 命中 → done；否则尚有未求值 cmd 字段 → pending；否则 active），cmd 未命中时 proposal_step 停门前（`ready-to-verify` / `ready-to-deploy` / `ready-to-smoke`）；`next` 仅对前沿节点求值 cmd（budget=1、与 S26 共享、`fail_when:cmd` 先于 `done_when:cmd`），`done_when:cmd` exit 0 → 本次推进过门（瞬态合成态、不写 marker、下次 status 回门前——有意的 next/status 不一致）、`fail_when:cmd` exit 0 → 瞬态 `verify-failed` / `smoke-failed`、非 0 / 超时 → 停门前。机器契约必须新增 `cmd_gate`（`{node_id, field, command, timeout_seconds}`，挂 `modules[].cmd_gate` 与 active_change 平级、legacy 回退顶层、仅 cmd gate 时出现）承载 builtin gate；next 的 cmd 求值结果复用 §3.8(c)（`cmd_node_id` 支持 builtin id）；`next_node` R3 扩到 builtin cmd gate（命中续推→续推后节点、失败/超时→该 gate 节点）。检测层 `extractLaunchedMarkers` / `detectProposalStepViaFlow` 必须 cmd-aware（cmd: 不抽 marker 名、next 可传 cmd-eval 入参），marker: 路径完全不变。必须与 loop 正交：激活 loop（`set-loop max_iters>1`）+ verify 任一字段为 cmd: 并存 → `FLOW_SCHEMA_INVALID`（fail loud）。cmd 执行语义整体复用 S26。builtin 三模板仍 marker: → 无 overlay 项目 detection / status / next / watch / flow show golden 逐字节零漂移。收掉 §13 M2 最后一项 modify-cmd-on-builtin。

### S31
launched `implement` 默认以切片循环推进：切片来自 `tasks.md` `[code]` 的顶层 checkbox，缩进 checkbox 是所属切片的内部子任务。收敛 = 全部父切片勾选 ∧ 全部子任务 checkbox 勾选 ∧ 末轮测试绿（`code_slices_green`），空 `[code]` 退化 `tests_green`。`next` 透出当前未完成切片（`next_node.slice` + `slice_state`），并在存在子任务时同步透出 `slice_state.current_children`、`slice_state.current_unchecked_children` 与 `next_node.slice_children`；`verify` 全量回归并追加可带 `slice` 的 `LOOP_ITERS`；达 `max_iters:30` 未达成升级 `gate:implement:loop-exhausted`（`skippable:false`）。切片提示语义为"下一个未完成切片"，回归修复目标由全量 verify 输出决定、归宿主判。initial 多模块不支持。若切片对应的规格变更新增或修改 smoke 用例，该切片必须同步完成 smoke runner/reporter/dispatcher 接入后才能勾选。

### S32

launched 含代码提案在 spec-complete 后必须进入独立的 `slice` 子流程（`when: code_required`）：`plan-slices` 节点由 `slice-planner` 对**已完成 spec-complete 的规格 + 真实 `UT/ST/SMOKE` ID**划分 `[code]` 切片，内置六维打分 + 垂直/横向判别器 + 删后续证伪门 + 逃生口。纯代码提案无 `[delta]` 时不进入 `write-delta`，但必须通过 no-delta merge 写入 `SPEC_MERGED` 后才可进入 `plan-slices`。缺 spec-complete 或缺真实测试 ID 时，`next/status` 必须返回结构化阻塞，不得派发 `slice-planner`。

### S33

S33 是用户或宿主显式选择的 eager seed 能力，不是 `adopt` 后默认节点。`adopt` 可写兼容初值 `baseline_seed_state: required`，但 AI 会话/driver 不得仅因 `required|partial` 自动派发；显式选择后才由 `brownfield-adopter` 生成 system-map 与场景候选（每份含 `## 逆向基线来源`、`candidates[]`、`verified:false`），再经 `openlogos baseline-seed commit` 由 CLI 事务提交并计算 `partial→seeded`。恢复门通过后 required、安全 partial、seeded 三态均允许直接创建 change；未终结 journal 无法恢复时先于任何正常状态派生硬报 `baseline_commit_in_progress`。CLI 本身不启动 AI、不声称基线已建立；seed 只作 S39 证据定位加速器，不能替代正式规格闭包。覆盖率的 tombstone 计数与保守 provenance 迁移规则保持。

### S34
feature 是 module 与 scenario 之间的**可选轻量分组层**：由 AI 维护 `feature_counter`/`features[]`/`scenario.feature`，CLI 只读消费。`status`/`next` 输出 `features` 当且仅当 module 有 ≥1 个注册 feature **或**有 ≥1 个场景带 `feature` 键（每个注册 feature，空成员为 `scenarios:[]`，末位 `__ungrouped__` 仅当有未归属/降级场景）；仅在 module 既无注册 feature 且无场景带 `feature` 键时省略字段——**未知/跨 module 引用一定进入 `__ungrouped__`、不被省略（delta-F10）**。`feature list` 为专用分组视图，module 有场景无注册 feature 时返回 `[{__ungrouped__}]`，`[]` 仅用于真正空 module。`openlogos feature list` 只读呈现分组与成员列表 `scenarios:[{id,name}]`（成员列表与 phase 无关，不复用依附 phase 的 `scenario_coverage`）；未注册 module 报 `MODULE_NOT_FOUND`。`openlogos feature-backfill` 只生成 AI 回填 prompt（打印 `prompt_path`）、不改 yaml、幂等；缺 `feature_counter.next_id` 时默认 `?? 1`（首次回填从 F01 起）。**feature-backfill 纳入逆向候选（feature-backfill-brownfield，见 2.29.1）**：生成 prompt 时复用 S33 provenance 只读入口一并纳入逆向场景候选（标注 verified:false / 未进 scenarios[]），AI 回写时登记进 `scenarios[]` 并分配 feature 但**不改 provenance verified**；`--format json` 增 `baseline_candidates_total`；status/next 仍只读 `scenarios[]`、adopted 项目回写前零漂移。`scenario.feature` 缺失/未知/跨 module 三态一律降级为"未分组"、不报错。**条件版本（delta-F1=B）**：`modules[].features` 属 minor 扩展；`contract.version` 仅在响应含 `features` 时升 `1.1.0`，纯 pre-feature 响应保持 `1.0.0`、**逐字节完全不变**；两版 schema 并存、`features`⟺`1.1.0`。

## 自动 driver 完成回报韧性

### 功能目标

OpenLogos 的 CLI JSON 输出、验收报告与测试 reporter 必须共同形成可被 RunLogos driver 消费的证据链。driver 在收到 agent 的完成回报后，应能基于 OpenLogos 输出判断该回报属于局部完成、需补 artifact、需 repair、需重派，还是必须 hard block。

### 完成回报状态

OpenLogos / driver 的完成回报校验至少区分以下结果：

| 状态 | 含义 | 建议下一步 |
|---|---|---|
| `slice_done` | 当前切片的业务代码、UT/ST、reporter、必要 fixture/golden 已满足 | 继续下一切片或全量 verify |
| `slice_done_global_verify_failed` | 当前切片局部完成，但全量 verify 仍失败 | 派生 repair / code，携带失败测试 |
| `slice_incomplete` | 当前切片合同未满足 | 重派当前切片或补缺失项 |
| `invalid_done_claim` | agent 声明与磁盘事实明显不符 | 要求更正 artifacts 或重派 |
| `no_progress` | 无产物、无测试、无状态推进 | 消耗 retry 预算，必要时升级 |

### 失败原因枚举

`claimed-done-but-unverified` 不应作为唯一失败码。机器输出应细分为：

- `artifact-missing`
- `artifact-out-of-scope`
- `focused-tests-missing`
- `reporter-missing`
- `global-verify-failed`
- `driver-cannot-validate-artifacts`
- `no-progress`

### 结构化 block

block / escalated 必须包含：

```json
{
  "reason": "global-verify-failed",
  "failed_tests": ["UT-S05-10c"],
  "validated_artifacts": ["cli/src/commands/next.ts"],
  "missing_artifacts": [],
  "suggested_next_node": "code",
  "human_action_required": false
}
```

`human_action_required=false` 表示无人值守模式可继续派 repair / code。只有需要人类判断产品取舍、授权高危门、或硬红线不可自动跨越时，该字段才为 `true`。

### 兼容要求

- 半自动模式仍保留人类确认点，不因本能力自动执行 merge / verify / deploy / smoke / archive。
- `next --auto` 模式下，用户已有 standing 授权；可恢复失败应尽量进入自动 repair，而不是直接 hard block。
- `gate:implement:loop-exhausted` 仍是硬红线，不因本能力默认放行未通过测试的代码。

## 2.37 切片感知 verify 与 manifest 自动恢复

### 2.37 切片感知 verify 与 manifest 自动恢复

### 2.37.1 双层权威输入

多切片代码提案使用两层、职责不同的机器事实：

1. `SPEC_MERGED.test_change_set` 由 OpenLogos `merge-apply` 在规格原子提交时生成，schema 为 `openlogos/test-change-set@1`，权威声明本提案真实新增/修改集合 C、删除集合 R 及正式测试 target 的 before/after identity。
2. `TEST_SLICE_MANIFEST.json` 由 `slice-planner` 在 spec-complete 后原子写入，schema 仍为 `openlogos/test-slice-manifest@1`，只负责把 C 唯一分配到已规划代码切片。

change set 先于 slice manifest 校验。slice-planner、verify 和宿主均不得从 Delta、Git 历史或 `tasks.md` 自行推断 C；`tasks.md` 只用于切片生成输入与人读展示。

`openlogos/test-change-set@1` 顶层精确字段为 `schema`、`change`、`module`、`source`、`changed_test_ids`、`removed_test_ids`、`targets`、`sha256`。`source` 固定为 `semantic-before-after-diff`；`targets[]` 精确包含 `target_path`、`before_sha256`、`after_sha256`。数组去重并按 ASCII 排序，payload hash 排除自身字段且不含时间戳。

### 2.37.2 语义差异与集合公式

设：

- `D`：已合并测试规格中全部非 manual 测试 ID；
- `C`：已校验 change set 的 `changed_test_ids`，即本提案新增或规范化定义真实变化的 ID；
- `R`：已校验 change set 的 `removed_test_ids`；
- `O`：slice manifest 中全部 `owned_test_ids` 的并集；
- `B = D − C`：未被本提案修改的基线回归集合；
- `P`：已有 PASS checkpoint 的切片集合；
- `A`：按 manifest 顺序第一个没有 PASS checkpoint 的 attempted slice；
- `owned(X)`：切片集合 X 拥有的测试 ID 并集。

必须先满足：

```text
O = C
C ∩ R = ∅
∀i≠j: owned(slice_i) ∩ owned(slice_j) = ∅
```

同 ID 前后规范化记录相同则留在 B；不同则进入 C。新增进入 C；删除只进入 R；跨 target 迁移视为修改。`MODIFIED` Delta 中原样携带测试行不构成 C。

当 `A` 存在时，`mode=slice-checkpoint`，eligible 按 manifest 冻结的验收范围 `verify_scope`（§2.101）分支；缺该字段的旧 manifest 按 `baseline`：

```text
verify_scope = baseline:
  eligible_test_ids = B ∪ owned(P) ∪ owned({A})
verify_scope = owned:
  eligible_test_ids = owned(P) ∪ owned({A})
pending_test_ids    = C − owned(P) − owned({A})      # 两种范围相同
```

`owned` 范围下基线 B 不进入 eligible：既不计入分母，也不计 uncovered；基线回归由 final 统一承担。pending 的定义与两种范围无关。

当不存在 `A` 且 `[code]` 顶层及子任务全部完成时，`mode=final`：`eligible_test_ids=D`、`pending_test_ids=[]`。不存在 `A` 但任务未完成属于状态不一致，保守诊断且不得写最终通过。

### 2.37.3 结构化测试定义

只解析 authority 区域内具有表头与分隔行、首个逻辑单元格为「canonical UT/ST/SMOKE ID + 可选 manual 标记」（`[manual]` / `[manual/<平台>]`，S13 认可形态，fix-table-test-id-manual-marker）的 Markdown 数据行；标记的判定与剥离复用 manual 标记语法权威单点，剥离后的**裸 ID 为该行身份**。围栏代码、HTML 注释、普通散文与示例字符串不构成定义；escaped pipe 和 inline-code pipe 必须按逻辑单元格处理。

规范化记录由 target 路径、列身份、列顺序和有序单元格语义组成。**manual 标记属于定义语义而非身份**：同一裸 ID 的标记增删或平台变化构成修改（进入 C），不产生新身份、不得被解释为删除加新增。LF/CRLF、表格对齐、单元格外围空白和测试行顺序差异不构成修改；列身份、列顺序、内部文本、代码、前置、输入或期望变化均构成修改。任一前态/后态全局重复 ID（按裸 ID 判定）、非法 UTF-8 或不可唯一解析表格在首写前失败。

### 2.37.4 checkpoint Gate

- checkpoint 只按 `eligible_test_ids` 计算 covered/uncovered/pass/fail/skip；`pending_test_ids` 单独呈现，不进入分母或 reporter。
- checkpoint 执行任何预跑命令前，除既有 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 外再注入 `OPENLOGOS_VERIFY_SLICE_SCOPE=baseline|owned`（取 manifest 冻结值，旧 manifest 为 `baseline`）；final 不注入该变量。runner 只能输出 eligible 内的结果，`owned` 范围下输出基线 ID 同样判 `result_outside_eligible_scope`。
- `owned` 范围下 checkpoint 照常写共用验收报告（标明验收范围），但**不写、不改**多模块项目各 initial 模块的模块验收报告（§2.99.5 按完整 U(m) 统计，只验收 owned 时会把基线误报为未覆盖）；`baseline` 范围与 final 照旧写模块验收报告。
- PASS 向 `SLICE_CHECKPOINTS.jsonl` 追加绑定 slice manifest 哈希的事实，不写 `VERIFY_PASS`；等价 PASS 幂等。
- FAIL 写 `VERIFY_FAIL` 与带稳定 `attempted_slice_id` 的 `LOOP_ITERS`；repair 锁定同一 slice。
- checkpoint PASS 后清除该切片失败态，下一次选择新的首个未通过切片。

### 2.37.5 final Gate

final 保持既有全量定义、合法状态、去重、一致性和 100% 覆盖要求。final PASS 才写 `VERIFY_PASS` 并允许进入 deliver；final FAIL 不得把缺失结果改列 pending。

### 2.37.6 恢复与阻塞分层

change set 有效而 slice manifest 缺失、schema 非法或 fingerprint 漂移时，保持既有恢复态：

- `reason` 为 `test-slice-manifest-missing|invalid|stale`；
- `next_node.id=plan-slices`、`skill=slice-planner`；
- recovery 只重建 manifest，保留 `[code]`、checkbox、批准与有效 checkpoint；
- 不写 `VERIFY_FAIL`、`LOOP_ITERS` 或 checkpoint。

change set 缺失、未知 schema、payload hash/target identity 失配时，不得派 `plan-slices`。输出 `manifest_status=invalid`、`reason=test-slice-manifest-invalid`、精确 `test-slice-change-set-*` violation 与 `human_action_required=true`，runner/Gate/loop/checkpoint 均零副作用。slice-planner 无权伪造 merge 前态。

### 2.37.7 机器输出与单一入口

`verify --format json` 继续输出 `verify_mode`、`attempted_slice_id`、`eligible_test_ids`、`pending_test_ids`、manifest 与 checkpoint 摘要；status/next 暴露同源 `slice_verification_state`。所有命令必须调用同一 change-set reader 与 slice-state 派生函数，命令层不得直接扫描 Delta 或解析 marker 建立第二套算法。

### 2.37.8 兼容边界

- 单切片或无需代码的历史提案继续按既有 final 全量语义。
- 已有合法 final `VERIFY_PASS` 的 legacy marker 不因升级回退。
- `type=no_delta_spec_complete` 且确无 mergeable delta 时可信派生 `C=[]、R=[]`。
- 旧活跃 marker 无可信 before snapshot 时保守阻塞，迁移必须另立带可信快照的流程。
- 未知 change-set 或 slice-manifest 主版本均 fail-closed，不得自动覆盖。
- 没有 `verify_scope` 字段的旧 manifest 一律按 `baseline` 处理，判定实质身份与升级前逐字节相同，在途提案的已确认 checkpoint 不因升级失效（§2.101.4）。
- 用例数小于 `verify.slice_scope_threshold` 或配置为 `baseline` 的项目，checkpoint 集合、Gate 与报告与引入 §2.101 前一致，仅多注入 `OPENLOGOS_VERIFY_SLICE_SCOPE=baseline`。
- RunLogos 的 invalid manifest 消费与 recovery 生产接线不在本功能内改变。

## 2.38 公共 AI Tool Adapter Registry 与 ZCode 功能规格

### 2.38.1 目标与边界

本功能把 AI 工具集成从命令内条件分支改为能力驱动注册表。注册表负责“支持哪些宿主、各宿主能做什么、资产从哪里来、如何部署”；`init`、`adopt`、`sync`、`launch` 只负责选择 Adapter、组织事务和呈现结果。

本功能只定义本地 CLI、文件资产和 Hook 子进程协议，不引入远程 API、数据库或后台服务。

### 2.38.2 Adapter 合同

每个 Adapter 至少暴露以下不可变元数据和操作：

```ts
interface AiToolAdapter {
  id: AiToolId;
  aliases: readonly string[];
  displayName: string;
  capabilities: {
    instructions: boolean;
    skills: boolean;
    commands: boolean;
    agents: boolean;
    plugin: boolean;
    sessionStart: boolean;
    preToolUse: boolean;
  };
  resolveInstructionTarget(context: DeployContext): InstructionTarget | null;
  planAssets(context: DeployContext): readonly ManagedAsset[];
  deploy(context: DeployContext): DeployResult;
}
```

- `id` 是持久化到 `logos.config.json.aiTool` 的规范值；ZCode 的规范值为 `zcode`。
- `aliases` 只用于输入归一化，不得写回配置；不同 Adapter 的规范值和别名在大小写归一化后必须全局唯一。
- `capabilities` 是调用方分支的唯一依据。新增宿主不得要求修改四个生命周期命令的宿主名称判断。
- `planAssets` 必须先给出精确目标、所有权、冲突策略与内容哈希；全部预检通过后 `deploy` 才能写入，避免半部署。
- `DeployResult` 必须逐资产报告 `created | updated | unchanged | preserved | blocked`，供中英文输出和测试断言复用。

### 2.38.3 Registry 与配置语义

1. Registry 是 Adapter 实例的唯一注册点，并提供 `parse`、`expand`、`get`、`listDeployable` 四类查询。
2. `aiTool` 继续兼容字符串或字符串数组。解析时去重并保持首次出现顺序；空数组按既有 Cursor 默认语义处理。
3. `all` 在查询时展开为 Registry 内 `deployable=true` 的 Adapter 稳定序列；`other` 不进入展开结果。
4. `all` 不得与其它值形成第二种含义；数组含 `all` 时结果等同单独 `all`，再按稳定序去重。
5. 未知值返回结构化错误和支持值列表；任何入口不得私自回退。

### 2.38.4 ZCode 插件与指令布局

OpenLogos 的 ZCode 模板为独立随包资产，推荐结构如下：

```text
zcode-plugin-template/
├── .zcode-plugin/plugin.json
├── skills/<openlogos-skill>/SKILL.md
├── commands/<openlogos-command>.md
├── agents/<openlogos-agent>.md
└── hooks/
    ├── hooks.json
    └── runtime.mjs
```

- `.zcode-plugin/plugin.json` 是首选清单；不得只依赖 `.claude-plugin/plugin.json` 兼容回退。
- `hooks/hooks.json` 使用标准自动发现位置，不在 manifest 中重复声明同一路径。
- 插件 Hook 以 `${ZCODE_PLUGIN_ROOT}` 定位 runtime，并允许 ZCode 提供的 `CLAUDE_PLUGIN_ROOT` 兼容变量；长期状态不得写入安装目录。
- 根 `AGENTS.md` 是 ZCode 工作区指令入口。OpenLogos 只维护固定 marker 内片段，片段外用户内容逐字节保留。
- OpenLogos 方法论 Skills、Commands 与 Agents 属 OpenLogos 插件；用户自建 ZCode 插件和 `~/.zcode` 全局资产不属于同步范围。

### 2.38.5 Hook runtime 合同

共享 Node.js runtime 只实现两类领域能力：

1. `SessionStart`：读取项目根、资源索引、active guard 与 proposal step，输出 `hookSpecificOutput.hookEventName="SessionStart"` 和非空 `additionalContext`。上下文必须包含 module、slug、当前阶段和精确可写范围；读取失败时输出诊断且不得虚构阶段。
2. `PreToolUse`：把 camelCase/snake_case 输入归一化为 `{ cwd, toolName, toolInput, toolUseId }`，调用同一个 guard 决策器，再映射为 ZCode `permissionDecision`。放行返回 `allow`；阻断返回 `deny`、非空 `permissionDecisionReason` 并以退出码 2 结束。

输入只从 stdin 读取一行 JSON，stdout 只允许协议 JSON，诊断写 stderr。JSON 解析失败、事件名不匹配、路径无法规范化、项目状态解析失败或决策器异常均按 deny 处理；不得让“非 0 但可恢复的 Hook 失败”成为绕过门禁的路径。

### 2.38.6 生命周期行为

| 入口 | ZCode 行为 | 事务边界 |
|---|---|---|
| `init` | 解析 `zcode`/`all`，生成配置、根指令和完整插件资产 | 预检全部目标后写入；冲突零覆盖 |
| `adopt` | 在存量项目中合并指令并部署插件 | 保留既有 `.zcode`、用户插件和 marker 外内容 |
| `sync` | 刷新 OpenLogos 托管资产与当前 lifecycle 文案 | 全部成功后才刷新 sync 版本戳 |
| `launch` | 生成 launched 指令并刷新插件内 Skills/Commands/Agents/Hooks | normal/adopted 门禁保持既有语义；重复执行幂等 |

### 2.38.7 兼容、不变量与错误体验

- 现有四个宿主的规范值、别名、目标路径、配置合并、输出 key 和 `all` 之外行为必须由回归测试锁定。
- Adapter 只拥有 OpenLogos 托管资产；用户资产永不通过“未知文件清理”删除。
- 项目级 ZCode Hook 配置当前不执行，因此团队 guard 必须随插件分发；CLI 不得生成看似成功但不会运行的工作区 Hook 配置。
- Hook 配置在 session 启动时快照，资产刷新后的成功提示必须要求用新 session 验证，不宣称旧 session 已热更新。
- ZCode 客户端不可用不影响仓库内 UT/ST，但 staging smoke 必须标记为未满足，不能用合同测试冒充真实宿主验证。

### 2.38.8 验收摘要

- S01：`zcode` 与 `all` 解析、完整资产、冲突保护、双语输出和随包模板通过。
- S08：幂等刷新、用户资产保留、版本戳成功时机和旧配置兼容通过。
- S09：SessionStart 阶段上下文、PreToolUse allow/deny、exit 2 与 fail-closed 通过。
- S14：launched 资产刷新和既有宿主零漂移通过。
- S20：存量资产保护、配置持久化和后续 change 可达性通过。

## 2.39 Qoder 薄 Adapter 与原生插件功能规格

### 2.39.1 目标与边界

本功能在既有 `AiToolAdapterRegistry`、`ManagedAssetTransaction`、`SessionContextService` 与 `GuardDecisionService` 上增加 Qoder 薄 Adapter。共享层继续拥有宿主选择、资产事务和 OpenLogos 方法论事实；Qoder 层只拥有插件布局、事件字段、stdout/stderr 与退出码映射。

本功能仅涉及本地 CLI、文件资产和 Hook 子进程协议，不新增远程 API、数据库或后台服务。

### 2.39.2 Qoder capability 与 Registry 语义

- 规范 id：`qoder`；display name：`Qoder`；输入别名不得与现有 Adapter 规范值/别名冲突。
- capability 至少声明 `instructions=true`、`skills=true`、`commands=true`、`agents=true`、`plugin=true`、`sessionStart=true`、`preToolUse=true`。
- 标量/数组解析持久化规范 id；`all` 按 Registry 稳定序新增 Qoder，排除 `other`，去重规则不变。
- 历史配置未选择 Qoder 时不得自动部署；未知值继续返回结构化错误与 Registry 派生的支持列表。

### 2.39.3 原生插件布局

随包模板采用：

```text
qoder-plugin-template/
├── .qoder-plugin/plugin.json
├── skills/<openlogos-skill>/SKILL.md
├── commands/<openlogos-command>.md
├── agents/<openlogos-agent>.md
└── hooks/
    ├── hooks.json
    └── runtime.mjs
```

- `.qoder-plugin/plugin.json` 至少包含合法、稳定的 `name`，版本与 npm 包版本同源；其它元数据和组件声明必须符合 Qoder Plugin Reference。
- 未在 manifest 显式声明的组件由约定目录自动发现；同一路径不得同时以两种方式注册造成重复加载。
- Hook 命令以 `"${QODER_PLUGIN_ROOT}"/hooks/runtime.mjs <event>` 或等价 argv-safe 方式定位 runtime；不得硬编码安装路径。
- 根 `AGENTS.md` 只维护完整 `OPENLOGOS:BEGIN/END` 片段。Qoder settings、其它插件和未知组件不属于 OpenLogos owner。

### 2.39.4 Hook runtime 合同

Qoder 官方事件的公共输入为 snake_case。Adapter 对 `session_id`、`transcript_path`、`cwd`、`hook_event_name` 及事件特有字段执行类型、长度与冲突校验：

1. `SessionStart` 读取 `source`，调用共享上下文服务，stdout 输出一条 JSON：`hookSpecificOutput.hookEventName="SessionStart"` 且 `additionalContext` 非空；exit 0。
2. `PreToolUse` 读取 `tool_name`、`tool_input`，必要时保留 `tool_use_id`，规范化路径后调用共享 guard 服务。
3. allow 输出 `permissionDecision="allow"` 并 exit 0；deny 输出 `permissionDecision="deny"`、非空 `permissionDecisionReason`，同时 exit 2。
4. stdout 只含协议 JSON；诊断写 stderr。非法 JSON、缺字段、未知潜在写工具、项目根/状态解析失败和决策异常必须走显式 deny + exit 2。
5. 其它非零退出在 Qoder 中是非阻断错误，因此不得作为安全失败实现。

### 2.39.5 生命周期行为

| 入口 | Qoder 行为 | 提交条件 |
|---|---|---|
| `init` / `init --ai-tool qoder` | 规划 initial 根指令与完整插件 | 所有目标预检、暂存、读回成功 |
| `adopt --ai-tool qoder` | 直接规划 adopted + launched 变体 | 存量用户资产 preserved，冲突零覆盖 |
| `sync` | 刷新托管资产和当前 lifecycle 文案 | 全部 Adapter 成功后写同步版本戳 |
| `launch` | 刷新 launched Skills/Commands/Agents/Hooks | 全部 Adapter 成功后提交 lifecycle |

### 2.39.6 CLI/IDE 隔离与缓存边界

- 本案以 Qoder CLI 文档、协议和真实 CLI smoke 为验收权威；不得假定 Qoder IDE 暴露完全相同的 Hook 输出结构。
- 插件/Hook 配置刷新后以新 CLI session 验证。`SessionStart` 是指导上下文，不是授权凭据。
- 同一旧 session 内的每次 PreToolUse 仍重新读取磁盘状态并即时收紧；不得缓存 active slug 或 `proposal_step`。

### 2.39.7 错误与兼容体验

- owner 冲突、残缺 marker、非法 manifest/hooks、tarball 缺资产或读回失败均在全局成功前阻断并给出精确路径。
- 结果逐资产区分 `created|updated|unchanged|preserved|blocked`；失败不打印总成功，不写版本戳/lifecycle。
- Claude Code、OpenCode、Codex、Cursor、ZCode 的配置、资产计划和输出结构由 golden/结构化清单回归锁定。

### 2.39.8 验收摘要

- S01：qoder/all 解析、capability、随包模板、冲突保护和原子初始化。
- S08：托管刷新、用户资产保留、回滚、版本戳与幂等。
- S09：SessionStart、PreToolUse allow/deny、exit 2、每次重读与 fail-closed。
- S14：launched 刷新、提交顺序、幂等和既有宿主零漂移。
- S20：存量项目安全接入、配置持久化与 change 可达性。

## 2.40 WorkBuddy 薄 Adapter、记忆隔离与原生插件功能规格

### 2.40.1 目标与边界

本功能在既有 `AiToolAdapterRegistry`、托管资产事务、会话上下文服务和 guard 决策服务之上增加 WorkBuddy 薄 Adapter。共享层拥有宿主选择、资产事务和 OpenLogos 方法论事实；Adapter 只映射 WorkBuddy 插件布局、事件字段、工具名、stdout/stderr 与退出码。

WorkBuddy 原生记忆不属于 Adapter 数据源或写入目标。功能仅涉及本地 CLI、文件资产和 Hook 子进程协议，不新增远程 API、数据库或后台服务。

### 2.40.2 WorkBuddy capability 与 Registry 语义

- 规范 id 为 `workbuddy`，display name 为 `WorkBuddy`；不发明 `codebuddy` 等持久化别名。
- capability 声明 `instructions=true`、`skills=true`、`commands=true`、`agents=true`、`plugin=true`、`sessionStart=true`、`preToolUse=true`。
- 标量/数组解析持久化规范 id；`all` 按稳定顺序增加 WorkBuddy 并排除 `other`。
- 历史配置未选择 WorkBuddy 时不得自动部署；未知值返回 Registry 派生的结构化错误和支持列表。

### 2.40.3 原生插件布局与所有权

随包模板采用：

```text
workbuddy-plugin-template/
├── .workbuddy-plugin/plugin.json
├── skills/<openlogos-skill>/SKILL.md
├── commands/<openlogos-command>.md
├── agents/<openlogos-agent>.md
└── hooks/
    ├── hooks.json
    └── runtime.mjs
```

- manifest 的 identity 稳定且版本与 npm 包版本同源；`0.13.28` tarball 必须包含所有声明资产。
- 组件使用约定目录或合法声明，禁止同一路径重复注册；Hook 配置只放在 `hooks/hooks.json`。
- Hook 命令使用 `${CODEBUDDY_PLUGIN_ROOT}` 以 argv-safe 方式定位 runtime。
- OpenLogos 仅拥有自身插件 identity 与托管片段；settings、其它 identity 插件、未知文件及用户资产不在清理范围。

### 2.40.4 静态指令、会话上下文与原生记忆

1. 静态项目指令承载稳定方法论和命令说明，不承载随提案变化的授权状态。
2. SessionStart 从磁盘重新读取项目索引、guard、active slug 与 `proposal_step`，输出非空 `additionalContext`。
3. WorkBuddy 原生记忆由宿主和用户独占。OpenLogos 不探测内容、不注入记忆、不清空或迁移记忆，也不以记忆存在与否决定写入权限。
4. SessionStart 失败不得虚构状态；PreToolUse 的实时磁盘决策始终高于静态指令和会话上下文。

### 2.40.5 Hook runtime 合同

Runtime 从 stdin 读取单个 JSON 事件，stdout 只输出协议 JSON，诊断写 stderr：

1. `SessionStart` 校验事件字段，调用共享上下文服务，输出 `hookSpecificOutput.hookEventName="SessionStart"` 和非空 `additionalContext`，成功 exit 0。
2. `PreToolUse` 归一化 CLI 的 `Write`/`Edit`/`Bash` 与桌面端 `write_to_file`/`replace_in_file`/`execute_command` 等工具名，以及 snake_case/camelCase 输入字段。
3. allow 输出 `permissionDecision="allow"` 并 exit 0；deny 输出 `permissionDecision="deny"`、非空 reason 并 exit 2。
4. 非法 JSON、缺字段、未知潜在写工具、路径规范化失败、状态矛盾或决策异常均显式 deny；其它非零退出不得冒充安全阻断。

### 2.40.6 生命周期行为

| 入口 | WorkBuddy 行为 | 提交条件 |
|---|---|---|
| `init` | 解析 `workbuddy`/`all`，规划 initial 指令和完整插件 | 全部目标预检、暂存、读回成功 |
| `adopt` | 合并存量指令并部署 adopted + launched 插件 | 用户 settings、插件、项目资产和记忆 preserved |
| `sync` | 刷新托管资产与当前 lifecycle 文案 | 全部 Adapter 成功后写同步版本戳 |
| `launch` | 刷新 launched Skills/Commands/Agents/Hooks | 全部 Adapter 成功后提交 lifecycle |

### 2.40.7 兼容、探测与错误体验

- WorkBuddy 5.3.5+ 是 staging 最低版本；部署前必须探测版本、插件发现和扩展 Hook capability，不能只凭文件存在判定支持。
- Plugin/Hook 刷新后以新 session 验证；旧 session 不承诺热加载。
- owner 冲突、非法 manifest/hooks、tarball 缺资产或读回失败均在总成功前阻断，输出精确路径、回滚状态和未提交事实。
- 既有宿主的配置、资产计划与输出结构由回归测试锁定；合同测试不能替代真实 WorkBuddy smoke。

### 2.40.8 验收摘要

- S01：workbuddy/all 解析、capability、随包模板、冲突保护和原子初始化。
- S08：托管刷新、用户资产与记忆保留、回滚、版本戳和幂等。
- S09：SessionStart、PreToolUse 工具名归一化、allow/deny、exit 2、每次重读与 fail-closed。
- S14：launched 刷新、提交顺序、幂等及既有宿主零漂移。
- S20：存量项目安全接入、配置持久化、记忆零写入和 change 可达性。

## 2.41 TRAE capability BLOCKED 与 non-deployable 功能规格

### 2.41.1 目标

本功能只把 TRAE 国际版/CN 的真实能力结论固化为产品负向契约：没有双客户端 fail-closed hard guard 证据时，Registry、生命周期入口和资产事务均不得把 TRAE 当作可部署宿主。本节不定义 Adapter 实现。

### 2.41.2 能力 Profile

| 能力 | 当前状态 | 产品处理 |
|---|---|---|
| Rules | 支持静态上下文 | 软控制；不构成授权或注册依据 |
| Skills | 支持项目 Skills | 不创建 OpenLogos 托管 Skills |
| 自定义 Agent | 支持宿主 Agent | 宿主/用户所有；不创建 OpenLogos Agent |
| MCP | 支持客户端扩展 | 不能约束已绕过 Hook 的内置写工具 |
| Commands/插件 | 未证明等价稳定合同 | 不发明 manifest、identity 或安装协议 |
| 原生记忆 | 存在不透明宿主状态 | 禁止读取、写入、迁移或用于授权 |
| 写入前 Hook | 有功能迹象但真实 deny 失败 | **BLOCKED**；不建立 normalizer 或 wrapper |

### 2.41.3 Registry 与生命周期行为

- Registry 不登记 `trae`，不提供 alias/capability 占位；`all`、帮助与交互列表只包含现有七个 deployable 宿主。
- `init`、`adopt`、`sync`、`launch` 不出现 TRAE 名称分支，不规划 `.trae/**`、Agent、Rules、Skills、Hooks、MCP 或记忆资产。
- 显式 `trae` 输入返回 Registry 派生的未知/不支持错误，在任何目标写入之前结束；不得借错误处理生成部分资产。
- 未选择 TRAE 的历史配置和既有七宿主执行结果保持字节及顺序兼容。

### 2.41.4 所有权和安全体验

1. `.trae/` 下已有文件、用户/工作区 settings、账号、Rules、Skills、Agents、Commands、MCP、记忆和未知文件均视为外部资产。
2. OpenLogos 不探测记忆正文，不自动切换 `enabled_folders` 等用户信任状态，不通过提示词或人工确认模拟 hard guard。
3. 客户端日志、Hook stdin、退出语义与目标哈希共同构成 capability 证据；仅有文档、UI、文件存在或二进制字符串不算 PASS。

### 2.41.5 重新评估矩阵

未来独立提案须同时覆盖受支持的国际版和 CN：真实内置写/编辑/命令工具、allow/deny、工作区内外、`..`、绝对路径、symlink、未知潜在写工具、非法/超限事件、解析失败、runtime 缺失、状态矛盾与超时。每个拒绝都必须在目标变化前返回非空理由，并由目标 SHA-256 不变证明 fail-closed；任一客户端失败即保持 non-deployable。

### 2.41.6 验收摘要

- S01：Registry、帮助和交互列表不含 TRAE，七宿主顺序不变。
- S08：`all` 不展开 TRAE，显式输入不产生 `.trae/**` 托管资产。
- S09：共享 guard 不存在 TRAE normalizer，软控制不得被标记为 hard guard。
- 部署：目标版本 `0.13.29` 的条件 staging 路径因 BLOCKED 取消，不执行 smoke 或公开发布。

## 2.42 TRAE 本地候选制品负向验证功能规格

### 2.42.1 产品状态与术语

`local-isolated deployment` 表示将 OpenLogos CLI `0.13.29` 候选 tarball 安装到一次性本地环境；它不表示部署 TRAE Adapter。无论部署和负向 smoke 是否通过，TRAE 的产品状态都保持 `non-deployable / hard guard BLOCKED`，Registry、`all`、帮助和交互选择均不得出现 `trae`。

### 2.42.2 输入与输出合同

| 项目 | 合同 |
|---|---|
| 候选制品 | `OPENLOGOS_TRAE_LOCAL_TARBALL`；真实 npm tarball，包名正确，版本精确 `0.13.29`，SHA-256 可追溯 |
| 回滚制品 | `OPENLOGOS_TRAE_ROLLBACK_TARBALL`；真实 npm tarball，版本精确 `0.13.28`，SHA-256 可追溯且可离线安装 |
| 环境 | `local-isolated`；一次性 prefix、HOME、npm cache、workspace 和 evidence root |
| 被测入口 | 仅允许解析到候选/回滚 tarball 安装 prefix 的 `openlogos`；禁止全局 CLI、workspace link 和源码直跑 |
| 结果 | deployment report、smoke JSONL、脱敏命令证据、文件清单与 SHA-256；不得包含凭据或记忆正文 |

### 2.42.3 用户流程

1. 用户明确授权本地部署后，执行者完成 build/test/pack，并核验候选 tarball 身份。
2. 执行者创建一次性环境，安装 `0.13.29`，核验 CLI 入口、版本、清单和隔离边界。
3. 执行 S01/S08 最小安装态检查，确认显式 TRAE 首写前拒绝、`all` 七宿主和 `.trae/**` 零新增/零改动。
4. 在同一 prefix 安装 `0.13.28` 核验回滚，再恢复 `0.13.29` 并重跑最小检查。
5. 部署证据完整后才允许标记 `DEPLOY_DONE --env local-isolated`；获得独立 smoke 授权后执行 SMOKE-core-124～SMOKE-core-129。

### 2.42.4 所有权与隔离体验

- 一次性环境内的 prefix、HOME、cache、workspace、日志和哈希证据由本次部署拥有，可按保留策略清理。
- 真实用户 HOME、全局 npm、仓库工作区外项目、TRAE settings/账号/信任状态/Rules/Skills/Agents/Hooks/MCP/记忆均是外部资产，禁止读取性探测或修改。
- runner 只在合成 fixture 中预置 `.trae/**` 边界样本并比较不透明哈希；不得复制真实用户内容。
- TRAE 应用版本只能作为既有只读背景事实记录，runner 不启动客户端、不触发内置写工具，也不修改 `enabled_folders`。

### 2.42.5 失败语义

下列任一情况必须 fail loud，且不得写成功 marker：环境不是 `local-isolated`；tarball 缺失或版本/SHA 不符；入口逃逸到 prefix 外；发现 workspace link/源码入口；显式 `trae` 产生任何写入；`all` 不等于既有七宿主；`.trae/**` 或用户边界哈希变化；smoke ID 缺失/skip；回滚或候选恢复失败；试图公开发布。

错误输出须指出失败阶段、预期/实际版本、脱敏路径类别与证据位置。它不得建议用户安装付费 TRAE 能力、启用信任开关，或把软控制升级为 hard guard。

### 2.42.6 兼容与验收

- 既有七个 deployable Adapter 的规范值、顺序、资产计划、哈希与结果分类保持不变。
- 版本元数据统一提升到 `0.13.29`，但不新增 `trae` 代码分支、模板或插件 identity。
- SMOKE-core-124～SMOKE-core-129 全部 pass 只证明候选制品的负向排除合同与本地可回滚性；不改变 D06 重新开启门槛。
- 不授权 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 `git push`。

### 2.43.1 产品目标

把“proposal/tasks 是否完成”从多个布尔函数和 Agent 文案收敛为一个版本化产品能力。用户只需处理最终问题列表或批准门，不再辨别 lint、status、next 哪一个结论可信。

### 2.43.2 PlanPackageEvaluation 视图

统一视图至少包含：

| 字段 | 语义 |
|---|---|
| `schema` | 固定 `openlogos/plan-package-evaluation@1` |
| `contract_version` | 完成合同版本，独立于 CLI semver |
| `ready` | 当前 plan 前沿是否满足批准门前全部完成条件 |
| `proposal.filled` | locale canonical proposal 是否完整 |
| `tasks.plan_filled` | `[delta]/[deploy]` 是否完成 plan 规划 |
| `tasks.code_required` | merge 后是否需要 slice-planner |
| `tasks.code_slices_filled` | merge 后真实 `[code]` 切片是否已写入 |
| `issues[]` | 稳定、可定位、可修复的问题集合 |

### 2.43.3 locale-aware proposal 体验

- section registry 以 `reason/type/scope/deployment/summary/clarification` 语义 ID 管理中文、英文标题。
- 必需章节必须唯一、正文非空、无模板占位；变更类型、部署字段与 clarification 必须合法。
- Agent 可保留额外“核心设计”等详细章节，但不得用其替换 canonical `summary`。
- 用户看到的问题按文件、行号与 section 呈现，避免仅显示“请继续完善”。

### 2.43.4 tasks 三态与 scaffold

- launched scaffold 的 `[delta]` 条目仍是必须替换的计划模板。
- 需要代码时 scaffold 生成空 `## [code]` 标题，不生成 `实现代码变更`。
- plan 阶段 `[code]` 下出现 checkbox 返回 `tasks_code_entry_before_spec_complete`。
- spec-complete 前 `tasks_plan_filled` 决定 plan gate；spec-complete 后 `tasks_code_slices_filled` 决定 `plan-slices/slice-exit`，两者不得复用同一布尔量。

### 2.43.5 L0 与状态一致性

在无 Delta、无 `PLAN_APPROVED` 且无更高优先级错误的 plan 前沿：

```text
change-lint.data.pass
  == change-lint.data.plan_package.ready
  == status.modules[].plan_state.plan_ready
  == (next.modules[].proposal_step == "ready-to-delta")
```

任一消费者输出的 issue code、path、section 与修复建议必须同源；文本层可本地化，但机器字段不可漂移。

### 2.43.6 producer 完成与宿主边界

- change-writer 读取并填充 CLI scaffold，不整体自由重建结构。
- 写入后从磁盘读回，先运行 change-lint，再运行 next；两者不收敛时继续修复，禁止报告“方案可批准”。
- `next_node.dispatch.completion` 提供命令与期望值；RunLogos 只消费声明，不复制标题、正则或状态机。
- OpenLogos 不管理宿主 WorkUnit 重试次数、UI 或用户可见合并文案。

### 2.43.7 资产一致性体验

- 根 `skills/change-writer/` 是权威源；插件副本只能由构建生成。
- `openlogos/asset-manifest@1` 绑定 package version、plan contract version、模板与 Skill hash。
- `.openlogos-sync.json` 记录 `cliVersion`、`syncedAt`、`planContractVersion`、`managedAssetsHash`。
- 确认过期时只读命令仍可观测，但 producer dispatch 明确要求 `openlogos sync` 并重开 Agent session。

### 2.43.8 兼容与验收摘要

- 新 JSON 字段只增不改；旧消费方可忽略。
- 已越过 plan 的历史提案不回退，writing 中旧提案只诊断不自改。
- 中英文、合法/非法模板、四方一致、零写副作用、构建/安装/cache/sync hash 与回滚均需 UT/ST/smoke 覆盖。

### 2.43.9 merge-apply 历史测试 ID 自举收敛

- test change set 的 after 侧保持严格唯一；任何重复 ID 立即阻断。
- before 侧允许同一 ID 暂存多个历史定义，只用于差异计算，不写入 marker；after 保留该 ID 时，只要其 canonical 定义匹配任一 before 候选即视为未变。
- before 的某 ID 在 after 完全消失时只产生一个 removed ID；before 重复不会让 changed/removed 集合重复。
- before 的历史歧义表行按行跳过候选匹配；after 修复后的对应 ID 因无可靠旧候选而保守计入 changed。
- 该兼容仅允许“坏 before → 唯一 after”单向收敛，不允许唯一 before 退化为重复 after，也不放宽表结构、UTF-8、target identity 或事务回滚门。

## 2.44.8 公共消费者合同完成补充


### 功能目标与价值

让 Agent 和 RunLogos 只消费一个自足的 merge transaction 投影，删除“知道 OpenLogos 内部目录才能工作”的隐性前提。

### Content slot descriptor

`content_slots.items[]` 按 `slot_id` 稳定排序，每项包含：

- `slot_id`、opaque `target_ref`；
- 项目根相对 `staging_path`，固定在当前 slug 的隔离写域；
- `required`、`content_encoding=utf8-raw`、`max_bytes`；
- `write_protocol=atomic-rename` 与当前 `submitted_sha256|null`。

Agent 仅能在 staging path 的同目录临时文件写完后原子 rename；RunLogos 等 WorkUnit quiescent 后调用 `submit-content`。CLI 必须验证 file 参数与声明路径字节等价，不能接受任意宿主临时文件。

### 无环 receipt

`payload_paths = changed_paths ∪ created_paths`；receipt 内 `final_hashes` 与 payload_paths 一一对应。`commit_paths` 在 payload_paths 基础上加入公共 `MERGE_RECEIPT.json` 与 `SPEC_MERGED`。receipt 不保存自身或 marker 文件 hash；completed projection 外层 `artifact_hashes` 计算并冻结这两个协议制品的文件 SHA-256。

`receipt_sha256` 对排除自身字段后的 canonical receipt payload 求 hash。校验必须满足：

`paths(final_hashes) ∩ paths(artifact_hashes) = ∅`

`paths(final_hashes) ∪ paths(artifact_hashes) = commit_paths`

### Abort 体验

abort 只在 collecting、ready、sealed 可见。成功后固定为 failed/aborted，清理 content、staging、backup 和未开始 apply 的 journal，不产生正式 payload、receipt 或 marker。重复 abort 是无写入幂等重放；status 返回同一 aborted_at；recover 与其它动作拒绝。

### 验收与非目标

安装态 schema、CLI contract、双语 Skill 与 golden 必须同源。RunLogos 不读取内部文件、不重算 closure、不维护 action 转移表。本补充不改变 Plan completion 合同或 UI。

## 2.44.9 OpenLogos 0.14.1 本地全局 patch 候选交付

### 功能目标与边界

把仓库当前实现冻结为单一、可验证、可回滚的 `@miniidealab/openlogos@0.14.1` 本地候选，并让本机全局 `openlogos` 入口实际解析到该制品。本能力只推进 package/candidate identity，不改变 0.14.0 已建立的 merge transaction 公共协议、Plan Package 合同或用户项目数据格式。

当前候选身份由以下事实共同组成，任一漂移都必须判为失败：

- `cli/package.json` 与 `cli/package-lock.json` 根包版本；
- Claude、Codex、ZCode、Qoder、WorkBuddy 五类随包插件 manifest 版本；
- prepack 生成的 `cli/asset-manifest.json` 版本与文件 hash；
- 代表当前 candidate 的运行时常量、证据校验器、UT/ST golden 与 smoke runner 期望版本；
- npm tarball 文件名、解包后 package metadata、入口文件和 SHA-256；
- 新 shell 解析到的全局命令路径、realpath 与 `openlogos --version`。

描述“0.14.0 breaking cutover”的历史注释、错误文案、兼容 fixture、既有规格与归档证据不是当前 identity，不得通过全仓机械替换改写。

### 制品生成与自检

1. 在 `cli/` 先完成全量测试和 TypeScript 构建，再运行真实 `npm pack`；prepack 必须重新生成 asset manifest，并把当前根 `skills/`、`spec/` 和五类插件模板打入 tarball。
2. 打包完成后读取 npm pack JSON、tarball 解包清单和 package metadata，验证包名精确为 `@miniidealab/openlogos`、版本精确为 `0.14.1`、bin 指向 `dist/index.js`，并记录大小、文件数和 SHA-256。
3. 五类插件 manifest 与 asset manifest 的版本必须全部为 `0.14.1`；manifest 中记录的受管文件 hash 必须能从 tarball 字节重算。
4. candidate 证据读取器必须接受版本、schema/contract hash、tarball hash 和入口事实完整且同源的 0.14.1 证据；0.14.0 旧证据、旧 tarball hash、缺字段或混合版本必须 fail-closed。

### 本地全局安装与回滚

部署前必须冻结当前全局 0.14.0 的命令路径、realpath、npm prefix、package root 和固定回滚来源。优先从当前已安装 package root 生成并校验本地 0.14.0 回滚 tarball，避免把可变网络下载作为唯一恢复路径。

安装只能使用本次冻结的 0.14.1 tarball 绝对路径。安装后必须启动新 shell，重新解析 `command -v openlogos` 与 realpath，并读取全局 package/plugin/asset manifest；仓库源码入口、`npm link`、旧 shell hash/cache 或只改文件名的 tarball 均不构成成功部署。

安装、自检或 smoke 任一步失败时，立即用冻结的 0.14.0 制品恢复，并验证入口与版本回到同一旧制品。恢复失败必须保留诊断并阻断 `DEPLOY_DONE`，不得留下 package 0.14.1、插件 0.14.0 等混合资产。

### 安装态验收与 reporter

- UT-S19-22 校验所有当前 identity 源的 0.14.1 一致性，并区分应保留的 0.14.0 历史语义。
- UT-S19-23 校验旧 candidate/旧 hash/混合版本拒绝、公开发布命令隔离和 0.14.0 回滚命令构造。
- ST-S19-15 在隔离 npm prefix 中执行真实 `pack → install → self-check → rollback → restore`，使用 OpenLogos reporter 写入 `logos/resources/verify/test-results.jsonl`。
- 部署后的 SMOKE-core-157～159 必须由统一 dispatcher 发现真实 runner，并向 `logos/resources/verify/smoke-results.jsonl` 逐 ID 写结果；缺失、skip、fail、重复矛盾或 candidate 归属漂移均不得写 `SMOKE_PASS`。

### 公开发布隔离

本地 candidate 调用图不得包含 `npm publish`、dist-tag 修改、`git tag`、GitHub Release、官网/Cloudflare 部署或 `git push`。本节只授权生成本地 tarball 与覆盖本机 npm 全局安装；任何远程发布仍需独立提案与明确授权。

## 2.47 项目 YAML 结构化写入、内置版本单一权威与降级告警

### 2.47.1 功能目标与职责边界

本功能收口两处「写入端各自猜测权威事实形态」造成的缺陷：`logos-project.yaml` 的资源索引补录用正则拼接文本，flow overlay 的 `extends` 用字面量复制内置版本号。两者都以「写者自带一份对权威的猜测」为形态，因此都要求把猜测换成对唯一权威的读取——前者读 YAML 文档树，后者读 loader 版本映射。

职责边界：本功能只改写入端与降级呈现，不改变资源索引的扫描规则与 desc 推断规则，不改变 overlay 的四种操作语义与版本告警的判定条件，也不改变机器通道既有字段结构。

### 2.47.2 资源索引结构化写入

补录必须经 YAML 文档树完成：解析 → 定位或创建 `resource_index` 节点 → 追加条目 → 序列化写回，过程中保留注释与既有键序。禁止在写回路径上出现按 `conventions:` 之类的锚点做文本拼接的分支。

必须覆盖的三种既有形态与期望产出：

| 目标当前形态 | 期望产出 |
|---|---|
| `resource_index: []`（空 flow sequence） | 转为承载条目的 block sequence，条目挂在该键下 |
| `resource_index:`（空 block） | 直接在该键下追加条目 |
| 键缺失 | 创建 `resource_index` 键后追加条目，不影响其它顶层键位置 |

后置判据是**产物可被 CLI 捆绑的 YAML 解析器无异常解析**，而不是「产物包含某段字符串」。既有条目、其它顶层键与注释逐项守恒；已收录路径不重复追加；重复执行不产生键序或注释漂移。写回失败时不留半成品，目标文件字节保持原样。

同一约束适用于 `logos-project.yaml` 的其它程序化写者（合并事务的元数据写入、决策计数器写入）：它们统一消费同一套结构化读写入口，其中决策计数器的插入锚不得再假定 `resource_index` 只以空 block 形态出现。

### 2.47.3 降级可见性与处置归属

`logos-project.yaml` 解析失败后，恢复器只抢救 `modules` / `scenarios` / `deployment_gates`，`resource_index` 等未列入恢复范围的字段被丢弃。此时：

- `status` 与 `next` 的人类可读输出必须打印可见告警，内容至少包含解析状态（`recovered` / `error`）与未被恢复的字段名（至少含 `resource_index`），并指向 `openlogos index` 这一重建入口；
- 机器通道的诊断字段语义与结构不变，人类可读通道与机器通道对同一状态的判断必须一致；
- 健康项目的输出逐字节不变，不得因本功能新增任何常态输出；
- CLI **不自动改写**用户已损坏的文件。降级的处置权归人：原索引条目已随解析失败丢失，任何自动重建都会用规则推断的 desc 覆盖人工撰写的条目且不可回滚。

### 2.47.4 内置模板内容版本的单一权威

内置模板内容版本的唯一权威是 loader 维护的版本映射。所有消费者一律读取该映射：

- overlay 写入端把 `extends` 组装为 `builtin:<lifecycle>@<映射值>`，产物中不得出现字面量版本号；
- 版本不匹配告警的判定端读取同一映射，写入端与判定端因此不可能失同步；
- 方法论规格文档不得复制版本枚举，只描述「唯一来源是 loader 映射」；
- 测试断言引用该映射，不得把某个具体版本号固化进 fixture 或期望值。

自检判据：CLI 新写出的 overlay 经 overlay 解析后 `warnings` 不含版本不匹配告警。

### 2.47.5 存量 overlay 的有条件迁移

同步命令遇到内容版本落后的存量 overlay 时按引用可解析性分流：

- 该 overlay 引用的**全部** node id 在新版本内置模板中仍可解析 → 自动提升 `extends` 至当前映射值并在输出中提示已迁移；用户自定义的 overlay 操作原样保留；
- 存在任一失效 node id → 保持原 `extends` 不变，继续产生版本不匹配告警。

这条判据的作用是把告警重新对准它本来的对象：「真的引用了已删除节点、需要人工复核的老 overlay」。迁移是幂等的，重复同步对已是当前版本的 overlay 为 no-op。

### 2.47.6 兼容、失败与发布边界

- 命令集、phase、classification 与公共 JSON envelope 的字段结构零变化；overlay 四操作语义与版本告警判定条件零变化。
- 资源索引的扫描范围与 desc 推断规则零变化。
- package / plugin / asset identity 统一提升为本地 candidate `0.14.5`；全局 `0.14.4` 作为固定回滚制品，不允许同 semver 不同字节。
- 不执行 npm publish、dist-tag、Git tag、GitHub Release、官网发布或 git push。

### 2.47.7 验收与追溯

- UT：UT-S08-43～46、UT-S09-275～278、UT-S11-75～77。
- ST：ST-S08-30～31、ST-S09-108、ST-S11-44。
- 安装态：SMOKE-core-169。
- 需求：AC-YAMLW-01～08；场景：S08、S09、S11；架构：§三十八。

## 2.48 归档事务只读寻址与 smoke 不适用显式声明

### 2.48.1 功能目标与职责边界

本功能收口两件事：让**已终结变更的事务重新可读**，以及让**环境不具备变成可审计的账本条目**。两者的共同点是——某个真实存在的事实此前没有出口：前者是归档后事务不可寻址，后者是不适用被静默吞掉。

职责边界：只放开读取路径与补写记录，不改变事务状态机、不新增写入口、不改动 smoke 门禁的判定公式，也不改动 `skip` 的既有统计口径（该口径已在 S19 合并生效，本功能只要求实现遵守它）。

### 2.48.2 归档提案的只读寻址

事务身份解析按固定顺序定位提案目录，命中即止：

| 顺序 | 查找位置 | 命中后的动作许可 |
|---|---|---|
| 1 | `logos/changes/<slug>` | 读写皆可（既有行为，零回归） |
| 2 | `logos/changes/archive/<时间戳>-<slug>` | **仅只读动作** |

规则：

- slug 来源不变：显式 `--slug` 优先，否则读活跃 guard 的 `activeChange`。归档查找只在第 1 步未命中时启用。
- 归档目录按 `<时间戳>-<slug>` 后缀匹配；同一 slug 命中多个归档目录时 fail-closed 并要求显式消歧，不得取第一个。
- 命中归档提案时，只读动作（`status`）正常返回；写动作（`submit-content` / `seal` / `apply` / `recover` / `abort`）一律拒绝，给出稳定 classification，且不触碰事务文件、receipt 与任何 marker。
- **查找逻辑单点**：只存在一个实现，runner、跨仓工具与其它消费方一律调用它，不得复制第二套目录拼接规则；也不得通过改写 guard 指向已归档提案来「绕」出可读性。

### 2.48.3 一次性用例的可重放终态判据

迁移 / 恢复类 smoke 用例（其被测对象是一次性的外部事务）必须以**终态可重放**为判据：

- 判据表述为「该事务处于 completed 且 receipt 与 slot 集合自洽」，而不是「该事务当前处于某个中间相位」；
- 用例必须能寻址到目标事务本身（经 `--slug` 显式定位），而不是依赖它恰好挂在活跃 guard 下；
- 目标事务已完成时走幂等重放：只读核对身份、相位、slot 计数与 receipt 摘要即通过，不重复提交、不重新 seal/apply、不新建事务；
- 禁止把会被消费掉的中间状态（missing slot、collecting 相位）写成通过的必要条件——那会让用例在被测能力正常工作之后反而永久失败。

### 2.48.4 环境不具备的显式声明

runner 判定自身无法执行真实断言时（缺第三方宿主客户端、缺历史候选制品、缺必需 env），必须：

1. 为其**全部** owned 用例写 `status: "skip"` 记录，而不是只写一条或一条不写；
2. 在记录中携带机器可读的不适用原因（缺失项名称，如具体 env 名或制品名），供 `smoke-report.md` 与 JSON 审计；
3. 以成功状态退出——不适用不是失败；
4. **禁止**静默零记录退出，**禁止**以伪造 `pass` 填补覆盖，**禁止**把真实失败降级为 skip。

这不是新语义：S19 已合并的口径规定 runner 对每个用例写 `pass|fail|skip`，且 skip 表示「当前环境缺少部署目标、外部依赖或平台能力」。本节把该要求从「应当」收紧为实现必须遵守的硬约束，并明确「全部 owned 用例」与「携带原因」两点。

### 2.48.5 门禁判定不放宽

`isPass` 的既有判据不放宽——存在 fail 即 FAIL，存在 uncovered 即 FAIL，runner / reporter / dispatcher 诊断与 sandbox 失败仍可致 FAIL。本功能不为容忍环境缺口而修改这些判据；它改变的是**账本的完整性**：不适用的用例从「没有记录」变成「有 skip 记录且带原因」，于是 uncovered 只剩下真正该跑而没跑的那些。

**本提案变更用例的 skip 是必要证据缺失**（0.15.19 `deploy-plan-gate-release-0-15-19` 的 code 评审修复引入，verify-smoke-guard-fixes-0-15-20 补入规格）：当前活跃提案新增或修改的 `SMOKE-*` 用例（`changed_cases`）以 `status:"skip"` 结束时，smoke 门禁 FAIL，`gate.reason` 为 `required_cases_skipped`，并在 JSON `required_skipped_cases` 与 `smoke-report.md` 中逐条列出 `{id, detail}`。缺回滚制品、缺必需 env 之类可补齐的环境缺口不能冒充通过。

**平台不可执行例外**（决策 C03，用户 2026-09-09 裁定「在 mac 平台肯定跑不了 windows 的用例，这块直接 skip 就好了」）：结果记录可携带机器可读的 `reason_code`。本提案变更用例的 skip 同时满足 `reason_code === "platform-unavailable"` 且 `detail` 为非空字符串（说明需要的平台，如 `requires win32`）时，按有效跳过放行，不计入 `required_skipped_cases`，而在 JSON `platform_skipped_cases` 与 `smoke-report.md` 的独立小节中单独列出 `{id, detail}`，供人审计。其余 skip（无 `reason_code`、`reason_code` 为其他值、`detail` 缺失或为空）仍判 `required_cases_skipped`。是否「当前平台不可执行」由 runner 声明，CLI 只核对声明是否完整，不自行推断。

**原因优先级**：`failed_cases` → 覆盖预检诊断码（`smoke_runner_missing` / `smoke_reporter_missing` / `smoke_cases_uncovered`）→ `required_cases_skipped` → `incomplete_coverage`。

**不受影响的范围**：非本提案用例的 skip 口径不变（计入 `executed_count` 与有效通过，不计入 failed / uncovered，不得单独导致 FAIL）；无活跃提案或提案无 smoke 变更时，`required_skipped_cases` 与 `platform_skipped_cases` 均不出现。

### 2.48.6 兼容、失败与发布边界

- 命令集、phase、classification 与公共 JSON envelope 的字段结构零变化。
- 未归档提案的解析行为、事务状态机与 skip 统计口径零回归。
- package / plugin / asset identity 统一提升为本地 candidate `0.14.6`；全局 `0.14.5` 作为固定回滚制品。
- 不执行 npm publish、dist-tag、Git tag、GitHub Release、官网发布或 git push。

### 2.48.7 验收与追溯

- UT：UT-S09-279～282、UT-S19-29～32。
- ST：ST-S09-109、ST-S19-18。
- 安装态：SMOKE-core-170（并复核 SMOKE-core-168）。
- 需求：AC-TXADDR-01～05、AC-SMOKE-NA-01～04；场景：S09、S19；架构：§三十九。

## 2.49 资源索引候选范围与描述推断锚定

### 2.49.1 功能目标与职责边界

本功能修正资源索引的**输入端**：哪些磁盘文件构成候选集合，以及每个候选路径应被描述成什么。前次变更已把索引的**写入端**定案为结构化 AST 写入，本功能不触碰写入方式，也不改变索引条目的结构。

三条缺陷有共同形状：**判据比它应当覆盖的范围更宽或更窄**——候选范围宽到把事务工作区当规格文档，路径判据宽到让嵌套路径冒充权威，而描述规则又窄到认不出 CLI 自己定义的产出物。

### 2.49.2 候选集合的排除规则

`logos/resources/verify/` 的目录语义是**运行产物与报告**，二者层级不同：

| 层级 | 内容 | 是否进候选集合 |
|---|---|---|
| 顶层文件 | `acceptance-report.md`、`smoke-report.md` 等验收/冒烟报告 | ✅ 收录 |
| 子目录 | 事务工作区（`baseline-seed-runs/<run>/{staging,resolved,backup}/`）、证据包（`*-evidence/`）、部署制品（`deployment-artifacts/`） | ❌ 一律排除 |

规则按**结构**划线而非枚举目录名：顶层是报告、子目录是产物。新增的证据目录因此自动被排除，不需要每次再改一次判据。

其余扫描根（`prd/`、`api/`、`database/`、`test/`、`scenario/`、`decisions/`、`implementation/`、`spec/`）的递归行为不变。

**该排除不是新约束**：`logos/spec/baseline-closure.md` 已明文禁止 baseline-seed staging 进入 effective view，而 `resource_index` 正是喂给 AI 的资源视图。本功能是让实现符合既有规范。

### 2.49.3 路径判据的起始锚

全部描述推断规则的路径判据必须从项目根锚定。未锚定时，嵌套路径中内嵌的那段权威路径会整体命中权威规则：

```
logos/resources/verify/baseline-seed-runs/<run>/resolved/logos/resources/prd/3-technical-plan/1-architecture/core-system-map.md
                                                        └────────── 未锚定时这一段整体命中架构规则 ──────────┘
```

后果是快照被贴上与权威文档**逐字相同**的描述，AI 从索引上无法分辨哪个是权威。

因此：**规则只匹配从项目根开始的规范路径**。这条要求独立于 §2.49.2 的排除范围——即便将来某个内部目录被有意放行，也不允许嵌套路径冒充权威文档的描述。归档、备份、临时拷贝同理。

### 2.49.4 kind 与描述规则的对齐

baseline-seed 定义了四个 kind（`system-map`、`scenario-candidates`、`dependency-map`、`entry-points`），其中前两个是必需 kind。描述规则必须能识别每个 kind 的规范产出路径。

场景实现目录此前只认 `SXX-` 命名，而 `scenario-candidates` 按方法论定义就是「尚未分配 SXX 的候选清单」，本就不该有 `SXX-`。因此该目录需要**按目录的兜底规则**：

- `SXX-` 文档：沿用既有的场景时序图描述（不变）；
- 非 `SXX-` 文档：兜底为场景实现目录的语义描述，覆盖该目录下的全部合法 kind，而不是只为单个文件名开洞。

**对齐由测试锚定**：每个 kind 的规范产出路径都必须能推断出非空描述。这条锚是防漂移的机制——kind 集合与描述规则分处两个模块，没有机器判据就会像本次一样再次失配。

### 2.49.5 既有条目不被改写

本功能只改候选集合与描述推断，**不改写任何既有 `resource_index` 条目**。修复后污染不再新增，但此前已被收录的快照条目仍在原处；它们的删除属于对用户正式文档的改写，处置权归人（可手工删除或用 `openlogos index` 重建）。

理由与既有的降级处置一致：CLI 无法区分「污染条目」与「人工特意添加的条目」，自动剔除会删除用户文档中的既有行。

### 2.49.6 兼容、失败与发布边界

- 命令集、公共 JSON envelope 字段结构、索引条目结构与写入方式零变化。
- 其余扫描根的递归行为、`SXX-` 文档的既有描述、幂等与守恒语义零回归。
- package / plugin / asset identity 统一提升为本地 candidate `0.14.7`；全局 `0.14.6` 作为固定回滚制品。
- 不执行 npm publish、dist-tag、Git tag、GitHub Release、官网发布或 git push。

### 2.49.7 验收与追溯

- UT：UT-S08-47～50。
- ST：ST-S08-32～33。
- 安装态：SMOKE-core-171。
- 需求：AC-RIDX-01～07；场景：S08；架构：§四十。

## 2.51 merge 合规判定单点与门禁可满足性保障

### 2.51.1 功能目标与职责边界

本功能不新增门禁、不改变任何一道门的判据内容，只做三件事：让准入点采信完整结论、让判据的多种读法从单一权威派生、让「门在其阶段可满足」这件事有可执行的失败信号。

架构 §四十一.4 已冻结「一个判据只能有一个实现」。此前识别的三种分裂形态是「权威 helper 被绕过」「同一常量各列一份」「投影只有冻结没有锚」。本功能补上**第四种形态**：

> **消费方自建缩水副本**——权威判据存在、也确实被调用了，但消费方只采信它的一部分结论。

这一形态比前三种更隐蔽：调用链看上去是对的，`runChangeLint` 确实跑了，日志里也有它的结果；分裂藏在**结果被怎样使用**这一步。

### 2.51.2 merge 准入判据

`merge` 对提案合规性的判定**等于** `change-lint` 的完整结论：

| 维度 | 此前 | 此后 |
|---|---|---|
| 是否运行预检 | 仅当提案带 `baseline_closure` 声明或 `[MODIFY]`/`[CREATE]` 任务标记 | 无条件运行 |
| 采信哪些违规 | 只保留 `BASELINE_CLOSURE_VIOLATION_CODES` 共 9 个码 | 全部违规 |
| 阻断条件 | 过滤后非空 | `violations` 非空 |
| 与 `merge-apply` 路径的关系 | 判据不同 | 逐字同源 |

**可预测性契约**：用户在 merge 前运行 `openlogos change-lint`，即可完全预知 merge 的准入结果。不存在「lint 红而 merge 绿」或反向的情形。这是简化带来的直接收益——此前用户无法靠 lint 判断能否 merge，只能试。

### 2.51.3 门禁阶段可满足性的可执行保障

架构 §四十一.1 已冻结「门禁的前置条件必须在该门所处状态下可满足」。但该不变量至今只是架构文字，没有任何自动手段能发现它被违反——plan 门死锁能长期潜伏正源于此。

本功能把它变成可执行断言：**对每一道门，构造该门所处阶段的合法最小提案，断言其通过**。

「合法最小提案」的含义是：只包含该阶段按流程定义应当存在的产物，不多不少。例如 merge 阶段的最小提案含完整 proposal/tasks 与全部 delta、不含 `[code]` 切片；plan 阶段的最小提案不含任何 delta。

这条断言的价值不在于验证当前 11 道门（它们都已核对为可满足），而在于**新增门禁时立刻给出失败信号**。没有它，一道在自己阶段不可能过的门可以静默存在很久，直到有人被它卡死。

### 2.51.4 收紧不等于误伤

准入收紧会拒绝更多提案。「误伤」特指提案本身合规却过不了，它只有两个来源：

| 来源 | 判定方法 | 本次结论 |
|---|---|---|
| 门在其阶段不可满足 | 逐门核对该阶段应有的产物是否足以满足其前置 | 10 道门全部可满足；其中 L8 本就是为 merge 前这一刻设计的 |
| 门依赖作者控制不了的外部状态 | 逐门核对其读取范围是否超出提案目录 | 仅 L8 读当前主文档；单活跃提案模型下无并发提案能改动同一章节 |

因此收紧后被拒绝的提案，都是真的不合规。这一结论由 §2.51.3 的可执行断言持续保障，而非一次性人工核对。

### 2.51.5 诊断的可归因要求

阻断必须让用户知道**改哪个文件的哪一处**。两条硬要求：

1. **逐条输出**：每条违规单独打印 `code`、路径、具体字段与 `fix_hint`；禁止只给「L1-L9 未全过」这类聚合结论。
2. **点名具体对象**：诊断中必须出现导致失败的实体本身——测试 ID、文件路径、字段名、章节锚。禁止「为空、非法或不在某集合中」这类无法定位的措辞。

反面教材是历史上的两处：围栏多命中时静默返回空集，用户只看到一条指向错误位置的诊断，而无从知道真实原因是围栏被多算了一个；以及对测试 ID 的诊断只说「不在 effective test view」而不说是哪一个。

### 2.51.6 YAML 围栏提取的唯一判据

全部 YAML 围栏提取器共用 `markdown-scan` 的 fence-aware 掩码，不得自建裸正则——裸正则对含嵌套围栏的文档会比 fence-aware 多命中一个围栏。

**多命中不得静默降级**：任一提取器在候选数不为 1 时，必须产出点名的诊断，说明命中了几处、分别在哪；不得静默返回空集或取第一个命中。

### 2.51.7 测试 ID 语法的唯一权威与具名读法

语法与其读法从单一模块派生，对外提供三种**具名**读法：

| 读法 | 用途 | 与权威语法的关系 |
|---|---|---|
| 结构化判定 | `test-change-set` / `test-slice-manifest` 判断字符串是否为合法测试 ID | 完整语法 |
| 表格首列提取 | 从测试规格表格提取 ID | 完整语法 + 行首锚定；**容忍并剥离首格可选 manual 标记**（`[manual]` / `[manual/<平台>]`，S13 不变量 1 认可形态），提取结果恒为**裸 ID** |
| 正文扫描 | `automation-diagnostic` 在散文中查找 ID 提及 | 完整语法减去 SMOKE（正文提及 SMOKE 不构成用例引用） |

**读法不同是正当的，各自定义不是。** 本次消除的是四份独立演化的定义，不是读法差异本身。

**首格唯一语义（fix-table-test-id-manual-marker）**：「ID 表首格 = 裸 ID + 可选 manual 标记」是表格首列读法的**唯一语义**。标记的判定与剥离复用 manual 标记语法权威（`MANUAL_MARKER_RE`）单点；表格首列提取及其全部消费——语义变更集的定义解析入口（`SPEC_MERGED.test_change_set` 生成路径，合同 §2.37.3 同步修订）、已定义验证 ID 提取、切片清单 `spec_target` 校验——统一到同一「首格 → 裸 ID」解析，同一首格不得再存在宽严不一的第二份读法。**统一的只是解析层，不是输出集合**：各消费方在裸 ID 之上仍按既有语义筛选资格——verify 的已定义验证集合仍经同源 manual 判定排除 manual 行（含切片模式的 `eligible_test_ids` 派生），SMOKE 恒不进 verify 可选集（§2.82.4）；非法首格照常拒绝——既有被拒形态零放宽（详见 §2.82）。

**语法放宽以接纳现存 ID**：已合并规格中 11 个 `UT-JSON-*` / `ST-JSON-*` 此前不被结构化读法接纳，对它们的改动绕过切片归属、也不进 verify 可选集。放宽后这些用例从「静默不可见」变为「被覆盖」。不改名——删除已合并规格中的表格首列 ID 正是条目守恒要拦的形态。

**语法与数据的一致性锚**：断言已合并测试规格中**每一个 ID 表数据行**都能被表格首列读法提取出被权威语法接纳的裸 ID（含带 manual 标记的首格）——**静默跳过即失败**。这是本节唯一能防止同类缺陷复发的机制——原始缺陷不是正则写错了，而是**没人检查正则与真实数据是否还对得上**；而「提取不出的行不进断言集合」的静默跳过正是同一缺陷的第二形态（fix-table-test-id-manual-marker 补盲区，见 §2.82.3）。

### 2.51.8 安装态候选 runner 的留痕普遍要求

依赖历史制品的安装态 runner，在制品缺失时必须写显式 skip 并携带缺失项。这是既有契约，本次把它从「个别 runner 遵守」提升为**对全部已注册候选 runner 的普遍要求**，并加元测试断言每个注册项都实现了它。

不加元测试的后果已经发生过：三个历史 runner 因缺该契约而硬失败，使**任何后续提案的 Gate 3.8 被永久拉黑**——与被测能力毫无关系。

### 2.51.9 兼容、失败与发布边界

- 既有提案的 `change-lint` 判定逐字不变；变化只在 `merge` 是否采信其完整结论。
- 语法放宽只增不减：不存在此前被接纳、此后被拒绝的 ID。
- package / plugin / asset identity 统一提升为本地 candidate `0.14.9`；全局 `0.14.8` 作为固定回滚制品。
- 不执行 npm publish、dist-tag、Git tag、GitHub Release、官网发布或 git push。

### 2.51.10 验收与追溯

- UT：UT-S05-51、UT-S09-283～286、UT-S13-65～66、UT-S19-33、UT-S32-50～51、UT-S35-127～131。
- ST：ST-S05-23、ST-S09-110、ST-S13-18、ST-S19-19、ST-S32-17、ST-S35-24。
- 安装态：SMOKE-core-173。
- 需求：AC-MERGEGATE-01～11；场景：S05、S09、S13、S19、S32、S35；架构：§四十一.6。

## 2.52 SQL delta 的分层校验与能力缺失降级

### 2.52.1 功能目标与职责边界

本功能不放宽任何既有校验，只做三件事：把「结构完整度」与「方言真实性」两层分开；让方言层按本机可用适配器路由；让不可用变成**可留痕的降级**而非交付阻断。

要解决的形状是：**环境能力的缺失被当成了校验失败**。适配器未实现（PostgreSQL / MySQL）与未安装（`sqlite3` 二进制缺失）是同一件事的两种表现，都不是提案的缺陷。

### 2.52.2 两层判据的职责划分

| 层 | 判据 | 与方言的关系 | 不可用时 |
|---|---|---|---|
| 结构完整度 | 建表 delta：`CREATE TABLE` / 主键 / 约束 / 索引 / 迁移回滚语义五项；增量迁移 delta：至少一条 `ALTER TABLE` 或 `CREATE [UNIQUE] INDEX` 语句，加迁移回滚语义（§2.119.2） | 要求的项目与方言**无关**；识别可执行语句时注释与字符串按方言剔除（§2.119.3） | 不存在「不可用」——纯文本判定 |
| 方言真实性 | 语法解析或隔离执行 | 相关，需对应适配器 | 降级为跳过并留痕 |

结构层永远执行。此前的实现已经是这样——报错逐级前进（`缺 CREATE TABLE` → `缺主键` → … → `适配器不可用`）本身就证明了这一点。本功能只是让第二层在不可用时不再阻断。

**结构层按 delta 的种类区分（fix-change-lint-delta-false-rejects）**：可执行语句中有 `CREATE TABLE` 的是建表 delta，五项照旧；没有的是增量迁移 delta，只要求迁移语句与迁移回滚语义，不要求建表、主键、约束与索引。种类的判定、可执行语句的识别、增量迁移不能整份替换建表文件的限制，见 §2.119.2～§2.119.4。上一段的报错次序只适用于建表 delta。

### 2.52.3 方言路由表

| 方言 | 实际执行层级 | 适配器 | 强度 |
|---|---|---|---|
| SQLite（建表 delta） | 结构 + **隔离执行**（`BEGIN` → payload → 计数 → `ROLLBACK`） | `sqlite3` 二进制 | 最强：真执行 |
| SQLite（增量迁移 delta） | 结构；不做隔离执行，降级留痕（§2.119.5） | 不调用 | 仅结构 |
| PostgreSQL | 结构 + **语法解析** | libpg_query 的 WASM 编译产物 | 权威语法级 |
| MySQL | 结构 | 无 | 仅结构 |
| 任意方言但适配器不可用 | 结构 | 无 | 仅结构 |

**层级不对称是有意的，且必须在输出中可见。** PostgreSQL 得到的是语法级校验而非执行级——它不会发现「引用了不存在的表」这类只有执行才能发现的问题。规格明说这一点，好过让用户以为三种方言得到了同等强度的保证。

**MySQL 为何不接解析器**：现有唯一候选（`node-sql-parser`）实测对合法的 MySQL 分区表与 PG 生成列误拦（9 通过 / 2 误拦），且安装体积 89 MB。用它等于把「完全阻断」换成「随机阻断」——对用户是更糟的体验。等出现不会误拦合法 SQL 的权威解析器再补。

**SQLite 的增量迁移为何不执行（fix-change-lint-delta-false-rejects）**：隔离执行用的是空的内存库，增量迁移修改的表在其中不存在，执行必然失败。这是校验方式的限制，不是提案的缺陷，按 §2.52.4 的降级通道留痕（`reason` 为 `incremental-migration`）。PostgreSQL 的语法解析不依赖表是否存在，对两种 delta 都照常执行；MySQL 两种 delta 都只有结构层。

### 2.52.4 降级留痕契约

降级不得静默。留痕至少含三项：

1. **降级原因**——适配器未实现，还是未安装；
2. **缺失项**——具体缺什么（方言名 / 二进制名）；
3. **实际执行到的层级**——「已完成结构检查 5/5，未执行 postgresql 隔离执行预检」。

这与 S19 已冻结的 smoke「不适用留痕」契约同形：**能力不具备时留下可归因的痕迹，而不是让「不适用」与「没跑」在结果里同形**。

**留痕原因的取值（fix-change-lint-delta-false-rejects 起为四种）**：

| `reason` | 含义 | 缺失项 `missing` |
|---|---|---|
| `adapter-not-implemented` | 该方言的适配器尚未实现 | 方言名 |
| `adapter-not-installed` | 适配器未安装或无法加载 | 二进制名或包名 |
| `incremental-migration` | 增量迁移 delta 依赖已有表，SQLite 不在空库里执行它（§2.119.5） | 空 |
| `version-conditional-statements` | MySQL 项目没有声明目标版本，带版本号的可执行注释里的语句没有计入分流（§2.119.3） | `tech_stack.database.version` |

后两种同样只留痕、不阻断，进 `warnings`（§2.52.7）；`detail` 分别写明未执行隔离执行预检、列出取决于版本的语句。同一份 delta 同时命中多种时各留一条。

### 2.52.5 层级自述要求

> **不得以「层级不足」冒充「已通过该层级」。**

只做了结构检查，就不能表述为「SQL 校验通过」而不加限定。判定结果必须携带其实际层级，消费方据此如实呈现。

这条与架构 §四十一.4 第三形态「冻结不是锚」同理：**证明力弱的东西不能声称成了强的**。哈希冻结不能冒充一致性锚，结构检查同样不能冒充方言校验。

### 2.52.6 绝不跨方言冒充

任何方言的 payload 都不得送入其它方言的校验器。这是原实现的正确意图，本功能完整保留：

- PostgreSQL / MySQL payload **绝不**进入 sqlite 执行路径；
- 降级时是**不执行**方言层，而非用别的方言执行；
- 不存在「用 SQLite 兜底」这一路径。

既有 `UT-S39-27`（用例名「不冒充通过」）锁的正是这个意图，但实现方式是「必须硬失败」。本功能将其改写为正向断言，保住意图而移除阻断。

### 2.52.7 留痕的输出通道

降级留痕经 `change-lint` 的既有 `warnings` 通道输出：

- **不计入 violations**，不影响 L9 通过与否；
- `warnings` 非空才出现，为空时字段整体省略（零漂移）；
- 三个消费方（change-lint、merge、baseline-apply）对同一 payload 与方言得到同一层级结论与同一留痕。

### 2.52.8 新增运行时依赖的边界

引入的 WASM 解析器**只做本地语法解析**：不建立网络连接、不接触凭据、不执行 SQL、不连接数据库实例；解析输入仅为提案自带的 delta payload。与 SQLite 分支的 `spawnSync` 真执行相比攻击面更小——不落盘、不起进程、不需数据库。

部署阶段须从解包 tarball 核验：随包分发、可加载、无 postinstall 脚本、体积增量在预期内。

### 2.52.9 兼容、失败与发布边界

- 判定结果只可能从「失败」变为「通过 + 留痕」，不会有反向变化；结构检查的判定逐字不变。
- package / plugin / asset identity 统一提升为本地 candidate `0.14.10`；全局 `0.14.9` 作为固定回滚制品。
- 不执行 npm publish、dist-tag、Git tag、GitHub Release、官网发布或 git push。

### 2.52.10 验收与追溯

- UT：UT-S39-59～UT-S39-64、UT-S35-132～UT-S35-133。
- ST：ST-S39-28、ST-S35-25。
- 安装态：SMOKE-core-174。
- 需求：AC-SQLGATE-01～09；场景：S35、S39；架构：§四十二。

## 2.54 机器读取命令的并发语义与读锁有界重试

### 功能目标

消除并发纯只读命令之间的 `baseline_commit_in_progress` 假阳性：读者之间靠既有排他锁**串行化**、靠**有界重试**吸收毫秒级读临界区的碰撞；`baseline_commit_in_progress` 只在「写事务确实在飞行且预算内等不到锁」或「journal 不可恢复」时出现。

### 2.54.1 读者串行化 + 有界重试（不重造共享读锁）

- 模块级事务锁保持**排他**语义与 `linkSync` O_EXCL 仲裁不变（架构 §4.4 锁权威逐字保留）；不引入 reader 计数或共享读锁协议。
- 三个读路径入口——`withBaselineReadLock`、`withRecoveredReadLocks`、`readGate`——的锁获取由「一次尝试立即失败」改为「有界指数退避重试」：
  - 默认总预算 **2000ms**；
  - 退避序列 **25 / 50 / 100 / 200 / 400ms**，此后每次封顶 400ms，直至预算耗尽；
  - 等待为**同步阻塞**实现（如 `Atomics.wait`），不引入 async 侵入、不改变三入口的同步函数签名；
  - **预算与时钟可注入**，测试不依赖真实墙钟。
- 预算内取到锁 → 走既有恢复门四步逻辑，行为与无竞争时逐字段一致。
- 预算耗尽仍被占用 → 维持现状返回/抛出 `baseline_commit_in_progress`。

### 2.54.2 `baseline_commit_in_progress` 的收窄语义

- 错误码名称、JSON error envelope 结构、非零退出行为**全部不变**；变化仅为出现条件收窄：
  - 收窄前：任何时刻锁被占（含另一个只读命令的毫秒级读临界区）；
  - 收窄后：写事务确实在飞行且读者预算内等不到锁，或 journal 不可恢复。
- 属兼容收敛：原本假阳性失败的并发只读调用改为成功，下游消费者（RunLogos 面板等）无需适配；对该错误的既有「瞬时可恢复」处理只会更少触发。

### 2.54.3 写路径与硬门不变量

- `begin` / `commit` 的锁获取保持 **fail-fast**（`run_locked` / `baseline_commit_in_progress` 立即返回）：writer-writer 竞争是真实互斥冲突，等待只会掩盖上层编排问题；「同模块新 `begin` 使旧 run superseded」的显式语义不变。
- 死锁回收协议（marker 仲裁、孤儿检测、原子替换）一字不动。
- 不可恢复 journal 的硬门零回退：读者即使经重试取到锁，前滚与回滚均失败时仍硬报 `baseline_commit_in_progress`，不读半新集合、不派生正常投影。

### 2.54.4 覆盖范围

- 所有经读取门的机器读取入口同等受益：`status`、`next`、覆盖率重算、resource-index 扫描、S39 EvidenceScanner 等复用同一 `acquireLock` 重试入口，不得由各消费者复制各自的重试分支。
- `status` 单次执行含多个读锁区间；每个区间独立适用同一重试语义。

### 功能验收

- AC-READLOCK-01～08（见需求文档「并发只读命令可用性与读锁 reader 竞争假阳性修复」）。
- 测试：UT-S33-56～UT-S33-60、ST-S33-10、UT-S11-78～UT-S11-79、ST-S11-45、UT-S20-41～UT-S20-42；安装态：SMOKE-core-177。

## 2.57 勘误提案的 deployment/smoke 散文订正通道

### 功能目标

为 docs-only 勘误提案开一条**受控**的 deployment/smoke 维度散文订正通道，消除「已知错误文本只能滞留等待下一个真实部署提案搭车」的方法论缺口（`errata-single-slice-recovery-semantics` 范围裁剪说明记录的缺口②），同时保持「部署/冒烟的实质变更必须绑定部署决策」的原则不被稀释。

### 2.57.1 适用条件与机器判据

proposal 明确无需部署（`deployment_required=false`）时，deployment/smoke 维度 target 仍可为 `MODIFY`，当且仅当以下判据**全部**满足（全部机器可判，无自由裁量）：

| # | 判据 | 判定口径 |
|---|---|---|
| 1 | 目标为既有文件 | mode=`MODIFY`；`CREATE` 一律拒绝 |
| 2 | 纯散文订正形态 | 该 delta 仅含 `MODIFIED` 块；出现 `ADDED` / `REMOVED` / `REMOVED-ITEMS` 任一块即拒绝（不新增版本节/用例/部署步骤，不删除任何章节或条目） |
| 3 | 结构化 ID 守恒相等 | S37 守恒口径下，合并前后目标文件的结构化 ID 集合**完全相等**（零删除且零新增——比一般 MODIFY 的「显式删除可授权」更严） |

- 判据 2/3 在 delta 在场后由 change-lint L9 与 merge 准入**同源**校验；plan 阶段（delta 未产出）按 target 声明放行到既有 plan 流程，delta 阶段收口。
- `[deploy]` section 一致性检查不变：无需部署的提案仍禁止 `[deploy]` section。

### 2.57.2 fail-closed 边界

- 判据任一不满足 → 按既有 fail-closed 语义拒绝（lint exit 2 / merge 不生成合并指令），violation 携带 `code`/`path`/`message`/`fix_hint` 可归因；不降级为 warning、不静默放行。
- 例外**只放宽 disposition 准入**，不豁免任何其它门：段标记、锚唯一定位、S37 守恒、模板占位、路径映射等既有检查逐字生效。

### 2.57.3 与部署绑定原则的关系

- 原则保留：deployment/smoke 的**实质变更**（新增版本节、增删用例/步骤、改变部署行为描述）仍必须发生在 `deployment_required=true` 的提案中——判据 2/3 从构造上排除了实质变更形态。
- 例外最小：通道只覆盖「订正与既有权威语义相矛盾的散文」这一种形态；其正确性基准是既有已合并权威（如 §2.55.3、根规范），不引入新裁决面。
- 被否方案：维持硬绑、勘误继续顺延搭车——被否原因是已知错误文本的滞留窗口不可控（实证滞留两个提案周期），且「文本与实现矛盾」本身就是规格作为唯一事实源的完整性缺陷。

### 2.57.4 兼容与合同

- change-lint / merge 的 violation 合同 schema 零变化；例外为解除误拒的兼容放宽，只放行此前被拒的合法勘误形态，不收紧任何既有行为，消费方无需适配。
- 判定实现于既有闭包 evaluator 单点，change-lint L9 与 merge 准入同源消费（架构单一权威门原则）。

### 功能验收

- AC-ERRATA-01～05（见需求文档「勘误提案的 deployment/smoke 散文订正通道」）。
- 测试：UT-S39-65～67、ST-S39-29；安装态：SMOKE-core-180；回归锚：既有 L9 用例、SMOKE-core-176/178/179。

## 2.59 Cursor 三件套补齐：原生 Skills、hooks 合并写入与部分强度门禁

### 2.59.1 目标与边界

本功能在既有 `AiToolAdapterRegistry`、托管资产事务、会话上下文服务和 guard 决策服务之上，把 Cursor 从降级档（`assets: ['agents']`，`.cursor/rules/*.mdc` 转换）补齐为三件套宿主。共享层拥有宿主选择、资产事务和 OpenLogos 方法论事实；Cursor Adapter 只映射 Cursor 原生 Agent Skills 布局、`.cursor/hooks.json` 协议字段、事件名与退出码。

功能仅涉及本地 CLI、文件资产和 hook 子进程协议，不新增远程 API、数据库或后台服务。OpenLogos 不接入 Cursor `preToolUse`：IDE 与 CLI 共享同一 `.cursor/hooks.json`，实际部署的事件只有 `CURSOR_HOOK_EVENTS` 列出的几种，文件编辑在 IDE 与 CLI 上都只有 `afterFileEdit` 事后报告，不承诺事前阻断（guard-versioned-content-scope C11 更正；IDE preToolUse 接线另行立案）。

### 2.59.2 Cursor capability 与 Registry 语义

- 规范 id 保持 `cursor`，display name `Cursor`；不新增别名。
- capability 声明 `assets: ['agents', 'plugin', 'hooks']`，且显式声明 `instructions=true`、`skills=true`、`commands=true`、`agents=true`、`sessionStart=true`、**`preToolUse=false`**。
- **capability honesty 不变量（D09）**：capabilities 声明必须与宿主实测能力一致；`preToolUse=false` 是对 cursor-agent CLI hook 事件子集的如实表达，任何消费方（生命周期入口、RunLogos driver、smoke 验收）不得把 cursor 的写入门禁按完整强度对待。
- 标量/数组/`all` 解析行为不变：`all` 按 Registry 稳定顺序包含 `cursor` 并排除 `other`；未知值继续返回结构化错误。
- 空 `aiTool` 数组的既有 Cursor 默认语义保持不变。

### 2.59.3 原生资产布局与所有权

随包模板采用：

```text
cursor-plugin-template/
├── skills/<openlogos-skill>/SKILL.md          # 方法论 Skills（模型自动发现）
├── commands/<openlogos-command>/SKILL.md      # disable-model-invocation: true，显式 /<name> 触发
├── agents/change-reviewer.md                  # Cursor subagent
└── hooks/
    ├── hooks.json                             # OpenLogos 托管条目模板
    └── runtime.mjs                            # 共享 Node.js hook runtime 的 cursor 接线
```

部署目标与所有权：

- Skills → `.cursor/skills/<name>/SKILL.md`；frontmatter `name` 必须与目录名一致，`description` 非空；commands 形式的 Skills 额外携带 `disable-model-invocation: true`。
- subagent → Cursor 约定的项目级 agents 目录。
- hooks → `.cursor/hooks.json` 合并写入（见 2.59.4）。
- OpenLogos 只拥有自身托管的 Skills 目录、subagent 文件和 hooks 托管条目；用户自有 rules、skills、hooks、settings 与未知文件一律保留。

### 2.59.4 hooks.json 合并写入策略

`.cursor/hooks.json` 是用户与多方共享的配置文件，不适用整目录事务替换：

1. 文件不存在时创建 `{"version": 1, "hooks": {...}}` 并写入托管条目。
2. 文件存在时解析 JSON，只增改 OpenLogos 托管条目（以托管 command 路径识别），保留其它条目与未知字段；写回前后用户条目字节级不变。
3. 文件不可解析时 fail loud，报告精确路径，不覆盖、不清空。
4. 幂等：重复 `init`/`sync`/`launch` 不产生重复条目；卸载/回滚只移除托管条目。

托管条目：`sessionStart`（阶段上下文注入）、`beforeShellExecution`（shell 写入门禁与 Bash 事后检查拍快照）、`afterShellExecution`（Bash 事后检查对比，见 §2.87.11）、`afterFileEdit`（编辑事后检测）。实际部署哪些事件由 `cli/src/lib/cursor-adapter.ts` 的 `CURSOR_HOOK_EVENTS` 决定，模板 `plugin-cursor/hooks/hooks.json` 必须与之同步；只改模板不会部署新事件。

### 2.59.5 sessionStart 上下文注入

- 复用共享 SessionContextService：只从项目磁盘事实生成 module、active change、`proposal_step`、可写范围和下一确认点；输出不构成授权。
- cursor 接线负责把共享输出转换为 Cursor hook stdout JSON 契约；CLI 不可用或项目未初始化时静默返回空对象。
- 新 session 生效；已有会话不承诺热刷新。

### 2.59.6 部分强度写入门禁

- `beforeShellExecution`：每次调用重新读取 guard 与提案状态，复用共享 GuardDecisionService 的同一决策逻辑；deny 时输出 `permission: "deny"` 与非空原因并阻断。git 判据生效时，同时调用事后检查引擎 `snapshot` 拍快照（§2.87.11）；对保护范围变更命令返回 `permission: "ask"`（§2.88.6）。
- `afterShellExecution`：调用事后检查引擎 `check` 对比快照，发现未立案的受保护变化时反馈；反馈渠道以真实宿主实测为准（§2.87.11）。
- `afterFileEdit`：对越界编辑产出事后检测报告（提示违反变更管理的路径与当前提案范围），不能预先阻断宿主原生编辑——这是 OpenLogos 未接入 Cursor `preToolUse` 的既定边界，IDE 与 CLI 相同，不视为缺陷。
- 异常 fail-closed：无 guard 文件、越界路径、输入解析失败、决策服务异常时，shell 路径一律 deny，编辑路径一律产出报告。
- 用户可观察输出（CLI 反馈、根规范、AGENTS.md 托管段）必须如实表述「Cursor 侧（IDE 与 CLI）均为部分强度：shell 事前判定 + 事后检查，文件编辑事后报告」，不得声称 IDE 侧经 `preToolUse` 完整硬拦。

### 2.59.7 托管 .mdc → Skills 迁移

- `sync`/`launch`/`adopt` 部署 Skills 成功后，清理 OpenLogos 托管的 `.cursor/rules/<skill-name>.mdc` 与 `openlogos-policy.mdc`；清理清单由 OpenLogos Skill 名单派生，不做通配删除。
- 用户自有 `.cursor/rules/` 文件（名字不在托管名单内）一律保留。
- 迁移与 Skills 部署在同一次刷新内完成；失败回滚时既不留半套 Skills，也不提前删除 `.mdc`。
- CLI 反馈明确报告迁移结果（清理了哪些托管 `.mdc`）。

### 2.59.8 回归与兼容

- Claude Code、OpenCode、Codex、ZCode、Qoder、WorkBuddy 的配置、资产计划和输出结构由 golden/结构化清单回归锁定，不受本功能影响。
- 未选择 cursor 的项目不部署任何新资产；历史 cursor 项目在下一次 `sync` 时完成 Skills 迁移。
- npm 随包校验覆盖 cursor-plugin-template：源码存在但制品缺失任一声明资产时构建/预检失败。

## 2.61 reopen 后 test change set 提案级前滚合并

### 2.61.1 问题与语义升格

0.14.19 及以前，`SPEC_MERGED.test_change_set` 的 changed/removed 由**当前事务**的语义 before/after diff 计算。completed 事务经受控 `reopen` 重合并时，未被修正的目标幂等重放（before==after）贡献零变化——首轮引入的测试 ID 从 `changed_test_ids` 系统性丢失，下游 `owned ⊆ changed` 校验令任何切片都不能 own 本提案真实新增的 ID（violation `test-slice-test-id-unknown`），切片规划被迫单切。

本特性把该字段语义升格为**提案级累计事实**：「本提案引入/修改/删除了哪些测试 ID」。schema `openlogos/test-change-set@1`、消费接口与校验规则全部不变。

### 2.61.2 前滚合并规则（核心 writer 内部）

触发条件：提案目录存在 `MERGE_REOPENS.jsonl` 且其中至少一行的 `old_transaction_id` 在 `merge-transactions/` 有对应 `<id>.receipt.json`。

合并算法（按 `MERGE_REOPENS.jsonl` 行序，即重开时序，从最早的归档 receipt 依次前滚到当前事务）：

```text
初始：changed = ∅, removed = ∅
对每个事实源 t（归档 receipt 按时序在前，当前事务快照 diff 最后）：
  changed = (changed ∖ t.removed) ∪ t.changed
  removed = (removed ∖ t.changed) ∪ t.removed
```

- changed 取前滚并集，removed 后写胜出；两集合恒不相交（算法保证，落盘前仍执行既有 overlap 校验）。
- `targets` 数组与 before/after hash 保持**当前事务**快照，不合成历史 hash；`sha256` 按前滚后 payload 重算。
- 前滚实现在 seal/apply 共用的唯一构建点（`buildMergePreflight`）：sealed preflight 的 `test_change_set_sha256` 与 apply 落盘的 `SPEC_MERGED.test_change_set` 同源一致。

### 2.61.3 边界与 fail-closed

| 情形 | 行为 |
|---|---|
| 无 `MERGE_REOPENS.jsonl` | 不前滚，行为与 0.14.19 逐字节一致 |
| 留痕行指向的 receipt 不存在（如 abort 归档无 receipt） | 该行不参与前滚（abort 祖先从未产生已合并事实） |
| receipt 存在但 `test_change_set` 为 null（无测试目标） | 该祖先贡献空集，前滚继续 |
| receipt 的 change/module/source 与当前提案身份失配 | fail-closed：稳定分类 `internal_failure` 族的前滚专用错误信息，seal/apply 拒绝，不静默跳过 |
| 留痕文件或 receipt 损坏不可解析 | fail-closed 拒绝，携带损坏路径；不猜测、不降级为快照 diff |
| 历史已固化的 `SPEC_MERGED` | 不迁移、不重写；新语义只作用于修复后发生的 apply |

### 2.61.4 权威与消费边界（authority: test-change-set.proposal-scope）

- 唯一 writer 不变：merge 事务 apply（`applyBaselineClosureBatch` 原子落盘）；前滚只发生在该 writer 内部。
- 消费者（`readTestChangeSet` / `validateTestChangeSet` / 切片校验 / slice-aware verify / slice-planner）只认当前 `SPEC_MERGED.test_change_set`；**禁止**读取归档事务/receipt 并集裁决、从 delta 或 Git 推导、手改 marker、把 `runner_selectors` 当归属权威（forbidden fallbacks）。
- 归档事务与 receipt 对消费者保持 audit-only——前滚是核心路径的受控读取，非消费者通道。

### 2.61.5 验收

- UT-S09-309～312、ST-S09-118～119（前滚规则、失配 fail-closed、无留痕不变、preflight 同源、全链与链式 reopen）。
- UT-S32-69～70、ST-S32-23（前滚后 owned⊆changed 通过、removed 后写胜出、reopen 后多切片全链成立）。
- SMOKE-core-191（安装态全链 + 固定 0.14.19 对照复现空 change set，防断言空转）。

## 2.62 Claude guard hook 项目根定位、fail-closed 与 sync 补齐

### 2.62.1 问题

Claude Code 执行 hook 时以**会话 cwd** 解析相对命令与相对路径。0.14.20 及以前存在三层缺陷（bug report 复核全部成立）：

| # | 缺陷 | 后果 |
|---|---|---|
| ① | hook 注册 command 为相对路径 `.claude/openlogos/bin/guard-check`（SessionStart 同族同病） | 非项目根 cwd 会话每次工具调用报 `No such file or directory`——刷屏且 guard 静默失效 |
| ② | guard-check 内部判定全部相对 cwd（第一步找 `logos/logos.config.json` 不存在即 `exit 0`） | 即使修好①，非根 cwd 静默 fail-open，比刷错误更隐蔽 |
| ③ | guard 资产只在 init/adopt 部署，sync 零涉及、asset-manifest 无条目 | guard 功能前 init 的存量项目永久无硬闸；与 directory-convention 「init/sync 自动部署」承诺背离 |

### 2.62.2 hook 注册形态与幂等迁移（缺陷①）

- `mergeClaudePreToolUseGuard` 及 SessionStart 同函数族写入的 command 形态统一为 `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/guard-check`（SessionStart 为 `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/openlogos-phase`）。这两条 bash 脚本型命令的形态受 §2.105.3 约束：bash 下直接执行脚本，PowerShell 下不得成功求值。
- 幂等去重判据：新旧写法都命中，且只在托管分组内、按封闭表识别（§2.105.4，fix-claude-hook-windows-powershell-fallback 取代原“command 字符串精确匹配、跨分组计数”的口径）：
  - 托管分组内已有现行形态条目 → 不动；
  - 托管分组内只有封闭表中的历史形态条目（相对路径等）→ 就地升级为现行形态（迁移，不并存）；
  - 托管分组内皆无 → 追加标准分组与现行形态条目（用户分组里出现的同名命令不计入）。
- 用户自有的其它 hooks 条目字节不变（既有合并保真语义保持）。

### 2.62.3 guard-check 工作目录收敛与 fail-closed（缺陷②）

脚本在读取 stdin 之后、一切文件判定之前收敛工作目录：

```bash
if [ -n "${CLAUDE_PROJECT_DIR:-}" ]; then
  cd "$CLAUDE_PROJECT_DIR" || { printf '{"reason":"openlogos guard: 无法进入 CLAUDE_PROJECT_DIR"}'; exit 2; }
elif [ ! -f "logos/logos.config.json" ]; then
  printf '{"reason":"openlogos guard: CLAUDE_PROJECT_DIR 缺失且 cwd 非项目根，fail-closed"}'; exit 2
fi
```

- 变量在场：`cd` 后按项目根判定；`cd` 失败 fail-closed。
- 变量缺失（旧版 Claude Code 兼容窗口）：cwd 恰为项目根 → 按 cwd 判定（与 0.14.20 行为一致）；否则 fail-closed exit 2 + 可读诊断——**禁止静默放行**。
- `cd` 之后既有判定逻辑零改动：lifecycle 判定、`logos/.openlogos-guard`、PLAN_APPROVED/plan 阶段 page-design 例外、`BASH_SAFE_PATTERNS` 白名单、Edit/Write 绝对路径 realpath 归一化全部语义自洽。
- 注意「非 OpenLogos 项目放行」分支的语义边界：只有**确认处于某项目根**（变量或 cwd 事实）且该根无 `logos/logos.config.json` 时才 `exit 0`；「不知道项目根在哪」不属于该分支。

### 2.62.4 sync 托管 guard 资产（缺陷③）

- guard 资产两件套纳入 `openlogos sync` 托管资产面：
  1. `plugin/bin/guard-check` → `.claude/openlogos/bin/guard-check`（bin 落盘，asset-manifest 登记版本化哈希，与 skills/AGENTS.md 同一机制——哈希漂移即刷新）；
  2. `.claude/settings.json` 的 PreToolUse hook 注册（复用 §2.62.2 的幂等迁移语义）。
- 触发条件与既有托管资产一致：仅 Claude Code 适配项目（settings.json / .claude 面存在或 config ai-tool 含 claude-code）；非 Claude 宿主项目不受影响。
- 存量项目升级 CLI 后一次 `openlogos sync` 即补齐硬闸；重复 sync 幂等零重复。

### 2.62.5 验收

- UT-S01-137～138、ST-S01-30（注册形态、幂等迁移、init 端到端）。
- UT-S08-59～60、ST-S08-37（sync 资产面、存量补齐、端到端幂等）。
- UT-S09-313～314、ST-S09-120（fail-closed、子目录 cwd 判定一致性、端到端拦截/放行）。
- 既有 guard 行为回归：白名单、plan 阶段例外、exit 2 reason 四要素等由既有用例锚定不变。

## 2.63 OpenLogos 0.14.21 候选内容与发布验收

### 2.63.1 候选内容清单（零新增语义）

`@miniidealab/openlogos@0.14.21` 相对 0.14.20 的全部行为差异即已合并入仓的 guard hook 三项修复（§2.62，提案 `fix-claude-guard-hook-project-dir-and-sync-deploy`）：

| # | 内容 | 生效面 |
|---|---|---|
| ① | hook 注册 `$CLAUDE_PROJECT_DIR` 形态 + 新旧幂等迁移 | init/adopt 新项目与 sync 触达的存量项目 |
| ② | guard-check 工作目录收敛 + fail-closed | 安装态脚本随包字节 |
| ③ | guard 资产纳入 sync 托管资产面（asset-manifest 版本化哈希） | 存量项目一次 sync 补齐硬闸 |

### 2.63.2 发布验收口径

- **身份**：UT-S19-38 tripwire 钉 `LOCAL_RELEASE_CANDIDATE_VERSION=0.14.21`/`ROLLBACK=0.14.20` 与全源一致。
- **安装态行为**：SMOKE-core-192 承载——guard 全链（子目录 cwd 拦截/放行、fail-closed）、存量项目 sync 补齐实测、固定 0.14.20 fail-open 对照（防断言空转）、roundtrip 无混装。
- **发布边界**：仅本机全局；部署与 smoke 各为独立人类确认点；矩阵失败停止部署回实现，全局异常按固定 0.14.20 tarball 回滚。

## 2.64 guard 管辖边界与阻断 reason 双通道输出（含 0.14.22 候选发布验收）

### 2.64.1 管辖边界：guard 只管辖项目根之内（缺陷①修复）

`plugin/bin/guard-check` 的 `is_whitelisted_path` 在白名单前缀匹配**之前**先判管辖：

- **判定位置与规则**：python3/node 归一化产出 `rel_path` 后，`rel_path` 为 `..` 或以 `../` 开头 → 目标在项目根之外 → **放行**（return 0，不进入白名单匹配）；bash 兜底分支（python3/node 均不可用）对绝对路径先判是否位于 `$(pwd)/` 之下，不在则放行。
- **语义**：guard 的保护目标是**本项目源码的变更可追溯性**；项目根之外的写入（用户级 `~/.claude/projects/**` 记忆文件、其他仓库、系统临时目录）归宿主权限系统判定，guard 不拦截。Bash 写入命令的重定向目标判定复用同一函数，随之获得同一边界。
- **不变量**：项目根之内的判定逐项不变——lifecycle 判定、`logos/.openlogos-guard` 存在性、`WHITELIST_PREFIXES` 前缀表、`BASH_SAFE_PATTERNS`/`BASH_WRITE_PATTERNS`、plan 阶段原型 allowlist、exit 2 阻断合同均保持。

### 2.64.2 阻断 reason 双通道输出（缺陷②修复）

Claude Code 对 PreToolUse hook 的 exit 2 **读取 stderr** 展示拦截原因；stdout JSON 仅旧协议向后兼容。因此：

- `block()` 必须双通道：stdout 保留 `{"reason":"..."}` JSON 原样不变；同时以 `printf '%b\n' "$msg" >&2` 把 reason 可读文本写入 stderr。
- Step 0 两处 fail-closed（`CLAUDE_PROJECT_DIR` 不可进入 / 变量缺失且 cwd 非项目根）同样在既有 stdout JSON 之外补 stderr 诊断输出。
- **不变量**：任何阻断路径不得出现「exit 2 但 stderr 为空」；stdout JSON 的结构与字面内容不因本修复改变。

### 2.64.3 OpenLogos 0.14.22 候选内容与发布验收

`@miniidealab/openlogos@0.14.22` 相对 0.14.21 的全部行为差异即本节两处修复（提案 `fix-guard-check-external-path-and-stderr`）：

| # | 内容 | 生效面 |
|---|---|---|
| ① | is_whitelisted_path 管辖边界（项目外路径放行） | 安装态脚本随包字节 |
| ② | block() 与 Step 0 fail-closed 阻断 reason 双通道（stderr + stdout JSON） | 安装态脚本随包字节 |

发布验收口径：

- **身份**：UT-S19-39 tripwire 钉 `LOCAL_RELEASE_CANDIDATE_VERSION=0.14.22`/`ROLLBACK=0.14.21` 与全源一致。
- **安装态行为**：SMOKE-core-193 承载——guard 两处修复全链（项目外写放行、项目内拦截 stderr 含指引且 stdout JSON 不变、fail-closed stderr 可见）、固定 0.14.21 对照（复现项目外误拦截与 "No stderr output"，防断言空转）、roundtrip 无混装。
- **发布边界**：仅本机全局；部署与 smoke 各为独立人类确认点；矩阵失败停止部署回实现，全局异常按固定 0.14.21 tarball（sha256 `ac173f5f…c285f`）回滚。

## 2.66 guard-check Bash 写命令路径提取与逐路径管辖判定（含 0.14.24 候选发布验收）

### 2.66.1 问题：管辖边界合同对 Bash 写命令结构性不可达

0.14.22（§2.64）把管辖边界接进了 `is_whitelisted_path`，但 `plugin/bin/guard-check` Bash 分支的消费口径使该合同对 `rm`/`cp`/`mv`/`mkdir`/`touch`/`chmod`/`chown` 类命令不可达：

1. 命令命中 `BASH_WRITE_PATTERNS`（`^rm `、`^cp `、`^mv `、`^mkdir`、`^touch ` 等）即 `NEEDS_BLOCK=1`；
2. `WRITE_TARGET` **只在 `>`/`>>` 重定向形态下提取**，上述命令从不提取路径实参；
3. `WRITE_TARGET` 为空 → 跳过 `is_whitelisted_path`（含管辖边界判定）→ **无条件 block**。

生产实证（2026-09-06，runlogos 仓 launched 无提案）：`rm -rf <session scratchpad 路径>`、`cp <项目外→项目外>` 均被拦——目标全在项目根之外，按合同应放行。

### 2.66.2 路径提取与逐路径管辖判定规则

**路径提取**（仅对命中 `BASH_WRITE_PATTERNS` 的结构化单命令形态生效）：

| 命令族 | 提取范围 |
|---|---|
| `rm` / `mkdir` / `touch` / `chmod` / `chown` | 跳过以 `-` 开头的选项 flag 后的**全量实参** |
| `cp` / `mv` | 跳过选项 flag 后的**全量实参（含源与目标）** |
| `>` / `>>` 重定向 | 既有 `WRITE_TARGET` 提取保持不变 |

**逐路径管辖判定**：每个提取出的路径逐一走既有 `is_whitelisted_path`（含 0.14.22 管辖边界 + `WHITELIST_PREFIXES` 白名单判定）：

- **全部路径均在项目根之外或白名单内** → 放行（exit 0）；
- **任一路径在项目根之内且非白名单** → 维持拦截（`block()` 双通道 stderr 指引保持）。

**解析不出 fail-closed（保守臂）**：命令含变量展开（`$VAR`）、命令替换（`$(…)`/反引号）、管道或复合形态（`|`、`&&`、`;`）等**解析不出确定路径实参**时，维持现行无条件拦截，不放宽；`BASH_SAFE_PATTERNS`（含 `^git push`）先于写模式判定，优先级不变。

**三运行时一致**：路径提取产物交给既有 `is_whitelisted_path`，其 python3 归一化 / node 归一化 / bash 兜底三条路径对同一路径**同判**；提取逻辑本身不因运行时可用性改变结果。

**不变量（安全面零放宽）**：项目根之内的拦截/放行逐项不变——`WHITELIST_PREFIXES`、`BASH_SAFE_PATTERNS`/`BASH_WRITE_PATTERNS` 模式表、拦截文案、stderr 双通道、plan 阶段原型 allowlist、exit 2 阻断合同均保持；硬闸保护面（本项目源码）零收窄。

### 2.66.3 OpenLogos 0.14.24 候选内容与发布验收

`@miniidealab/openlogos@0.14.24` 相对 0.14.23 的全部行为差异即本节修复（提案 `fix-guard-check-bash-write-target-jurisdiction`）：

| # | 内容 | 生效面 |
|---|---|---|
| ① | Bash 写命令路径提取（rm/cp/mv/mkdir/touch/chmod/chown 实参级） | 安装态 guard-check 随包字节 |
| ② | 逐路径管辖判定（全外放行 / 任一内且非白名单拦截 / 解析不出 fail-closed） | 安装态 guard-check 随包字节 |

发布验收口径：

- **身份**：UT-S19-41 tripwire 钉 `LOCAL_RELEASE_CANDIDATE_VERSION=0.14.24`/`ROLLBACK=0.14.23` 与全源一致。
- **安装态行为**：SMOKE-core-195 承载——Bash 写命令管辖判定全链（全外路径 `rm`/`cp` 放行、任一项目内非白名单路径拦截且 stderr 含指引、解析不出维持拦截、项目内拦截与安全白名单零回归）、固定 0.14.23 对照（复现全外路径误拦截，防断言空转）、roundtrip 无混装。
- **发布边界**：仅本机全局；部署与 smoke 各为独立人类确认点；矩阵失败停止部署回实现，全局异常按固定 0.14.23 tarball（sha256 `de042d28…07a5b`）回滚。

## 2.67 生命周期命令 fail-closed 与状态对账（含 0.14.25 候选发布验收）

### 2.67.0 问题：单点漏标经三处不设防放大为长期僵死

20260907 事故（提案 `fix-guard-check-bash-write-target-jurisdiction`，runlogos 面板僵死复盘）：部署与 smoke 全部实际完成，但执行 Agent 漏跑 `openlogos deploy-done`，`DEPLOY_DONE` 缺失。三处防线依次失效——

1. **smoke 不设防**：S19「smoke 前置依赖 deploy-done」章节早已强制要求四项前置（提案声明需 smoke、部署决策无冲突、`DEPLOY_DONE` 存在、`[deploy]` 全勾），但 `cli/src/commands/smoke.ts` 完全没有该校验，smoke 照常执行并写入 `SMOKE_PASS`——**规格已定、实现缺失**。
2. **archive 不设防**：`cli/src/commands/archive.ts` 不检查 `VERIFY_PASS` / `DEPLOY_DONE` / `SMOKE_PASS`，带缺口的提案被成功归档，缺陷被固化进归档记录。
3. **派生沉默停滞**：`flow-derive` 在 `DEPLOY_DONE` 缺失时永远停在 `ready-to-deploy`，`SMOKE_PASS` 等下游强证据永不被评估；面板长期显示「请执行部署任务」，无任何对账线索。

本节按「fail-closed 收口 + 对账自愈投影」两层修复：让漏标造不出来，即使因历史或旁路已存在也藏不住。

### 2.67.1 smoke 前置 fail-closed 校验（实现对齐 S19 既有规格）

`openlogos smoke` 在执行 `smoke.command` **之前**完成前置校验，四项全满足才放行：

| # | 前置 | 不满足时的错误码 |
|---|---|---|
| ① | 提案声明需要 smoke（`smoke_required=true`） | `SMOKE_NOT_REQUIRED` |
| ② | 提案部署决策无冲突（`deployment_decision_conflict=false`） | `SMOKE_DEPLOY_DECISION_CONFLICT` |
| ③ | `DEPLOY_DONE` 存在 | `SMOKE_DEPLOY_NOT_DONE` |
| ④ | `tasks.md` 的 `[deploy]` section 已全部勾选 | `SMOKE_DEPLOY_TASKS_INCOMPLETE` |

判定顺序固定 ①→②→③→④，命中即停并只报第一个错误码（错误确定性，便于机器消费与 golden 锚定）。

**fail-closed 语义（强制）**：拒绝时**不执行 `smoke.command`、不写 `SMOKE_PASS` / `SMOKE_FAIL`、不生成 `smoke-report.md`、不追加 `smoke-results.jsonl`**——零副作用。错误以稳定错误码信封写 stderr 并非零退出（`--format json` 走 `spec/cli-json-output.md` §6 通用错误 envelope），message 必须携带**一条可直接执行的补救命令**：③ 与 ④ 均指向 `openlogos deploy-done`（④ 附「先补齐 `[deploy]` 任务」）。

**禁止 auto-heal（红线）**：smoke 检测到缺标时**不得自动补写 `DEPLOY_DONE`**。auto-heal 会绕过半自动模式下 `deploy-done` 的人类确认点语义，并把「人真的确认过部署完成」与「机器推断部署完成」混为同一事实，掩盖遗漏本身。

**零回归边界**：四项前置全满足时，既有 sandbox 执行、runner / reporter 覆盖预检、gate 判定与 `gate.reason` 取值、skip 统计口径、`--auto` 下 `auto_execute` 信号逐项不变；本节只在既有流程**最前面**加了一道门。

### 2.67.2 archive 链条 fail-closed 校验

`openlogos archive <slug>` 在移动提案目录**之前**校验完成链条：

| # | 条件 | 适用范围 | 不满足时的错误码 |
|---|---|---|---|
| ① | `VERIFY_PASS` 存在且 `VERIFY_FAIL` 不存在 | 全部提案 | `ARCHIVE_VERIFY_NOT_PASSED` |
| ② | `DEPLOY_DONE` 存在 | 仅 `deployment_required=true` 的提案 | `ARCHIVE_DEPLOY_NOT_DONE` |
| ③ | `SMOKE_PASS` 存在且 `SMOKE_FAIL` 不存在 | 仅 `deployment_required=true` 且 `smoke_required=true` 的提案 | `ARCHIVE_SMOKE_NOT_PASSED` |

判定顺序固定 ①→②→③，命中即停。

**fail-closed 语义（强制）**：拒绝时**不移动提案目录、不删除 `logos/.openlogos-guard`、不产生任何部分状态更新**。`openlogos archive` 保持**纯文本命令**（不新增 stdout JSON envelope），以稳定错误码文本写 stderr 并非零退出，携补救命令：① → `openlogos verify`；② → `openlogos deploy-done`；③ → `openlogos smoke`。

**零回归边界**：无需部署的提案链条只到 ①，`VERIFY_PASS` 后照常归档；`deployment_decision_conflict=true` 时 archive 本就不得作为主动作（`spec/change-management.md`「提案级部署决策优先级」第 6 条），语义不变；Windows 归档握手协议（`ARCHIVE_WATCH_*`）在链条校验通过后才进入，顺序为「链条校验 → 握手 → rename」。

### 2.67.3 status / next 的 `state_inconsistency` 只读对账投影

**触发条件（全部成立）**：活跃提案存在、`proposal_step` 派生停在 `ready-to-deploy`（即 `DEPLOY_DONE` 缺失）、且发现至少一项**矛盾的下游证据**：

- `SMOKE_PASS` 在场；
- `SMOKE_FAIL` 在场；
- `tasks.md` 的 `[deploy]` section 已全部勾选。

**投影内容**：挂在 `modules[].active_change.state_inconsistency`（legacy 单模块输出可回退顶层 `state_inconsistency`），三字段齐备：

```jsonc
{
  "kind": "deploy_done_missing_with_downstream_evidence",
  "evidence": ["smoke_pass_marker_present", "deploy_tasks_all_checked"],
  "remediation": "openlogos deploy-done"
}
```

`evidence` 为**按固定顺序**去重输出的证据枚举（`smoke_pass_marker_present` → `smoke_fail_marker_present` → `deploy_tasks_all_checked`），保证同一磁盘事实下输出稳定可 golden。

**next 的人读引导**：命中投影时，`next` 的 detail 文案在既有部署授权引导之后**追加一行**显式对账建议，点明矛盾事实与补救命令（`openlogos deploy-done`），不再沉默重复「请执行部署任务」。

**只读不变量（强制）**：

1. **不落盘、不缓存**——每次 `status` / `next` 调用即时派生，无新鲜度问题、无 shadow source。
2. **不改 `proposal_step` 派生本身**——`ready-to-deploy` 仍是 `ready-to-deploy`，投影是旁挂说明，不是状态跃迁。
3. **不写任何 marker**——尤其不写 `DEPLOY_DONE`；投影只点名，落标仍只能由 `openlogos deploy-done` 完成。
4. **零漂移**——一致状态下字段**不出现**（不是输出 `null`），既有 golden 逐字不变。
5. `watch` 复用 `collectStatusData`，自动继承该投影，无需单独实现。

### 2.67.4 与 D12 不变量的对应

本节三小节共同兑现 D12「生命周期命令 fail-closed 与显式对账不变量」：**生命周期命令（smoke/archive 等）必须 fail-closed 校验其上游事实标记；status/next 检测到矛盾事实时必须显式输出对账建议，不得沉默停滞**。被否备选「smoke 检测到缺标时自动补写 `DEPLOY_DONE`（auto-heal）」的否决理由见决策记录。

### 2.67.5 OpenLogos 0.14.25 候选内容与发布验收

`@miniidealab/openlogos@0.14.25` 相对 0.14.24 的全部行为差异即本节修复（提案 `fix-deploy-done-leak-failclosed-selfheal`）：

| # | 内容 | 生效面 |
|---|---|---|
| ① | smoke 前置 fail-closed 校验（四项前置 + 零副作用 + 补救命令） | 安装态 `openlogos smoke` |
| ② | archive 链条 fail-closed 校验（VERIFY_PASS / DEPLOY_DONE / SMOKE_PASS） | 安装态 `openlogos archive` |
| ③ | `state_inconsistency` 只读对账投影 + next 对账引导 | 安装态 `openlogos status` / `next` / `watch` |
| ④ | S21 场景文档补齐（规格闭包，无运行时行为） | 仓库规格 |

发布验收口径：

- **身份**：UT-S19-45 tripwire 钉 `LOCAL_RELEASE_CANDIDATE_VERSION=0.14.25` / `LOCAL_RELEASE_ROLLBACK_VERSION=0.14.24` 与全源一致。
- **安装态行为**：SMOKE-core-196 承载——fail-closed 拒绝矩阵（缺标 smoke 拒绝、`[deploy]` 未全勾 smoke 拒绝、缺 `VERIFY_PASS` / 缺 `DEPLOY_DONE` / 缺 `SMOKE_PASS` 的 archive 拒绝且零副作用）、对账投影在场、补标后全链放行、固定 0.14.24 对照（复现 smoke 照常写 `SMOKE_PASS`、archive 照常成功、无投影字段，防断言空转）、roundtrip 无混装。
- **发布边界**：仅本机全局；部署与 smoke 各为独立人类确认点；矩阵失败停止部署回实现，全局异常按固定 0.14.24 tarball 回滚。

## 2.68 切片规划单条受控写入口（slice plan）

### 2.68.0 问题：六动作事务为不存在的并发写付费

切片事务把「写一次切片规划」拆成 `submit-content`（×2 slot）→ `seal` → `apply` 共 6 次 CLI 往返，用 slot 双哈希与 staging 保证「多方并发写 `[code]` 与 manifest 的原子性」。但实际写入方只有**一个顺序执行的 AI**，且 `tasks.md` 与 `TEST_SLICE_MANIFEST.json` 均受 git 跟踪——误写 `git checkout` 即回滚。实测某提案的 `apply` 曾因 `task_text` 与 `[code]` 条目非逐字一致而拒绝一次，该拒绝不保护任何用户可感知价值。

### 2.68.1 命令合同

```
openlogos slice plan --file <slices.json> [--format json]
```

**输入**：结构化 `slices.json`，为切片数组，每项固定含 `slice_id`、`task_text`、`owned_test_ids`、`runner_selectors`、`spec_targets`（字段与既有 manifest 的 `slices` 逐字一致，不新造 schema）。

**行为**（单次调用内顺序完成，无中间相位）：

1. 校验结构化输入：非空数组；`slice_id` 提案内唯一且为 kebab-case；`task_text` 非空；`owned_test_ids` / `runner_selectors` / `spec_targets` 非空；`owned_test_ids` 中每个 ID 存在于已合并测试规格。
2. 写 `tasks.md` 的 `[code]` 段（整段替换，`[delta]` / `[deploy]` 段与其勾选状态字节恒等；`[code]` 段内条目的勾选状态按 §2.68.5 逐条目保留）。
3. 写 `TEST_SLICE_MANIFEST.json`（temp + 原子 rename）。
4. 依**刚写出的** `tasks.md` 自算 `task_fingerprint`，依 `spec_targets` 算 `spec_fingerprint`——写入者与指纹计算者同一方、同一时刻，漂移窗口从构造上消失。

**幂等**：同一 `slices.json` 重复执行得到同一 `[code]` 与同一 manifest；重新规划直接重跑本命令，不需要「重开」通道。恢复（manifest 失效）与重划（划分本身要改）也走同一条命令，区别只在 `slices.json` 内容是否变化。

**失败零副作用**：任一校验不通过即非零退出并报稳定错误码，`tasks.md` 与 `TEST_SLICE_MANIFEST.json` 均不被修改。

### 2.68.2 结构化事实源的生成权归属（强制）

**流程判断必须使用结构化数据；非结构化文本只用于展示给用户。**

`owned_test_ids` 是 `verify` 计算 `eligible` 集合的输入，属流程判断数据，因此：

- **不得**改从 `tasks.md` 的 `[code]` 段散文解析——实测该解析会把正文中「被提及」而非「被拥有」的测试 ID 一并算入（某提案实测解析得 23 个 ID，而结构化 manifest 为 21 个，多出的两个在正文里是「转历史锚」这类叙述性提及），使 `eligible` 多算并以缺结果误红。
- 结构化产物的**生成权留在 CLI**：AI 产出结构化 `slices.json`，由 `slice plan` 校验后写入；AI 不直接写 `TEST_SLICE_MANIFEST.json`。

### 2.68.3 保留不变（零回归边界）

| 保留项 | 说明 |
|---|---|
| `verify` 的 `slice-checkpoint` 增量验收 | 按 manifest 冻结的验收范围收窄：`baseline` 范围 `eligible = baseline ∪ 已确认切片 ∪ 本次切片`，`owned` 范围 `eligible = 已确认切片 ∪ 本次切片`（§2.101）；收窄实际执行（`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`）不变——「每个切片实现后能单独通过验收」是产品能力 |
| `TEST_SLICE_MANIFEST.json` / `SLICE_CHECKPOINTS.jsonl` | 结构化事实源，保留 |
| `deriveSliceVerificationState` / `appendSliceCheckpoint` / manifest 读写 | 结构化数据层，一行不动 |
| `slice_state` / `code_slices_green` / `slice-exit` | 切片循环能力，保留 |
| `slice-planner` 六维打分与删后续证伪门 | 切片划分方法论不变，只是产物经 `slice plan` 落盘 |

### 2.68.4 降级项

`task_fingerprint` / `spec_fingerprint` 保留计算与输出，其 **stale 判定由阻塞降级为警告**——呼应「任何审计产物都不得出现在流程分支的条件里」；指纹继续作为可观察诊断。

### 2.68.5 恢复与重划语义（checkbox 保留）

**问题**：`[code]` 段是整节替换，旧 body 被丢弃。manifest 中途失效（missing / invalid / stale）时按 `next` 指引重跑 `slice plan`，会把已完成切片的 `[x]` 冲回 `[ ]`——实现进度丢失，而丢失的正是 verify 前沿赖以判断「做到哪了」的事实。

**行为**：`slice plan` 写 `[code]` 段时**逐 `slice_id` 决定勾选状态**：

| 情形 | 该条目写为 |
|---|---|
| 新输入中该 `slice_id` 的 `task_text` 与旧值**逐字相等** | 沿用旧 `[code]` 段中该条目的勾选状态 |
| `task_text` 与旧值不等 | `- [ ]`（未勾选） |
| 该 `slice_id` 为新增（旧值不存在） | `- [ ]`（未勾选） |

旧值取自在盘旧 `TEST_SLICE_MANIFEST.json` 的 `slice_id → task_text` 映射；旧 manifest 缺失或不可解析（manifest missing 的恢复正是此形态）时，退化为直接在旧 `[code]` 段中查找同文本条目——判据仍是同一条「文本逐字相等才保留」。

**为什么判据是 `task_text` 逐字相等**：它是可构造判定——内容没变则既有进度仍然可信；内容变了则该片要做的事已不同、旧进度不再可信，重置为未勾选是安全侧。

**为什么不设开关**：把「是否保留进度」交给调用方（如 `--recover`），调用方传错即静默丢进度，属根规范 `spec/test-slice-manifest.md` §2.2 明令禁止的「以纪律、约定或生产者自查替代构造保证」；同理也不允许以「Agent 记得手工把勾选补回来」兜底。保留必须由写入者自身构造性完成。

**零回归边界**：初次规划没有旧 `[code]` 条目与旧 manifest，规则天然无副作用——**既有 `slices.json` 输入零改动即得与 0.15.0 逐字一致的行为**，因此不需要区分「初次」与「恢复」两种调用形态，命令面与输入结构均无破坏性变更。

**写域边界**：本规则只作用于 `tasks.md` 的 `[code]` 段。`SLICES_APPROVED`（slice-exit 门产物）与 `SLICE_CHECKPOINTS.jsonl`（`verify` 账本）**不被 `slice plan` 触碰**；重划后 manifest 的 `sha256` 变化，旧划分的 checkpoint 按根规范 §6 自然不被采信。

## 2.69 merge 直接合并（一次调用完成）

### 2.69.0 问题：36 次往返保护一个不存在的并发场景

合并事务把「把 N 个 delta 合进主文档」拆成 N×3 + 3 次 CLI 往返，用 slot 双哈希与 staging 保证多方并发写的原子性。实际写入方只有**一个顺序执行的 AI**，且 `logos/resources/` 受 git 跟踪。2026-09-07 三向死锁（`reopen` 拒 / `abort` 拒 / `merge` 认为已完成）即该外壳的直接产物。

### 2.69.1 命令合同

```
openlogos merge <slug> [--format json]
```

**行为**（单次调用内顺序完成，无中间相位）：

1. 解析提案的 `[delta]` 目标集与 canonical target 映射，做既有的 P==T==D 与路径合法性校验。
2. 逐目标读取 delta 与当前主文档，调 `composeOpenLogosMarkdown` 合成最终字节——该引擎内部执行章节锚唯一定位、标题层级 rebase 与 `verifyAgentMaterialOutcome` 物质结果复验，任一不符即在写入任何文件前失败。
3. 全部目标合成完毕后，交 `applyBaselineClosureBatch` **一次性原子落盘**（temp + fsync + rename，失败整批回滚）。
4. 末步写 `SPEC_MERGED`，含结构化 `test_change_set` 字段（由 `buildTestChangeSet` + `forwardMergeTestChangeSets` 构建）与合并基线 `merge_baseline`（§2.69.2）。合并基线在第 2 步合成时逐目标采集，与 `SPEC_MERGED` 同批落盘。

**失败语义**：任一步失败即整批回滚，主文档保持合并前字节；错误信息附 `git checkout logos/resources/` 作为回滚点提示。**该合同对整个 merge 出口成立——任一内部错误（含 `test-change-set` 族及任何未来新增的内部错误类）均映射为稳定错误码 + 状态声明 + 后续动作指引 + 非零退出，绝不裸抛 Node 未捕获异常堆栈**：失败出口为**默认兜底**（catch-all）而非默认放行，错误类自带的 `code` 原样进入错误码位、诊断不降级（§2.84.3）。

**状态声明按已确认阶段分档，不是固定文案**：上述「保持合并前字节」适用于**准备阶段失败**与**已确认整批回滚**两档；提交完成后的失败（如 `committed` 之后的私有材料清理异常）、回滚未完成、或阶段无法从结构化事实确定时，**不得**声明保持旧字节或未写 `SPEC_MERGED`，须如实报告可能已提交并指引核对实际状态（§2.84.3 三档表）。判据只认控制流位置与落盘原语的结构化返回，禁止从 message 文本反推。不再有 `recover` / `abort` / `reopen` 出路——**因为不再有需要出路的中间态**。

**已合并后再次调用**（merge-amend-merged-change 改写原「重新合并」段）：`SPEC_MERGED` 在场时，命令先计算当前 delta 摘要（§2.69.4 摘要算法）并与 `merge_baseline.delta_digest` 比较：

- **相同** → 如实返回 `already-merged`，零写入、零事实变化（幂等）；
- **不同** → 执行**增量修正**（§2.69.4），仍是同一次调用、同一道准入、同一个原子落盘原语；
- **`SPEC_MERGED` 无 `merge_baseline`**（本版之前合并的旧标记，含 legacy `MERGED`）且 delta 有变化无从判定 → 拒绝（`MERGE_AMEND_BASELINE_MISSING`），不从 git 历史回推。

原「`git checkout logos/resources/` 回到合并前、修正 delta 后重跑」的指引作废：合并后规格通常已被提交，`git checkout` 恢复不了任何内容；删除 `SPEC_MERGED` 再合并属于手工改流程事实，并会把 `test_change_set` 缩小为只剩新一轮。增量修正是已合并提案修正规格的**唯一正式路径**。

### 2.69.2 SPEC_MERGED 结构（结构化事实源，零回归）

marker 去掉三个事务字段（`transaction_id` / `seal_sha256` / `receipt_sha256`），保留并扩展：

| 字段 | 说明 |
|---|---|
| `type` | `merge_complete` |
| `completed_at` | ISO 时间戳；首次合并时间，增量修正不改写 |
| `started_at` | ISO 时间戳（flow-marker-timestamps，§2.124.3 新增，可选）；写入本记录的那次 `openlogos merge` 命令的开始时刻，首次合并（有无 delta）写入，增量修正不改写；本版之前的记录没有该字段 |
| `test_change_set` | **结构化事实源**，schema 与内容口径逐字段不变；增量修正时按「合并前 → 修正后」整体重算后替换（§2.69.4） |
| `merge_baseline` | 合并基线（merge-amend-merged-change 新增），增量修正的唯一可信 before 来源，结构见下 |
| `amendments` | 增量修正记录数组，首次合并为 `[]`，每次成功修正追加一条 |

`merge_baseline` 结构：

```jsonc
{
  "schema": "openlogos/merge-baseline@1",
  "delta_digest": "sha256:<hex>",          // 最后一次成功合并/修正所用 delta 的摘要（§2.69.4 算法）
  "targets": [                              // 已应用目标集：最后一次成功合并/修正实际写入的 canonical target，按 path 升序
    {
      "path": "logos/resources/test/core-S09-test-cases.md",
      "mode": "MODIFY",                     // 该目标被本提案**首次**触及时的模式，此后修正不改写
      "before": {                           // mode=CREATE 时为 null（合并前不存在）
        "sha256": "<hex>",                  // 合并前实际字节的 sha256
        "git_blob": "<hex>" | null          // 合并前实际字节经 `git hash-object -w` 写入对象库所得 id；非 git 仓库或写入失败为 null
      },
      "after_sha256": "<hex>",              // 最后一次成功合并/修正后的字节 sha256
      "after": {                            // merged-target-protection（§2.123.1）新增，可选；旧记录缺失
        "git_blob": "<hex>" | null          // 最后一次成功合并/修正写入的字节经 `git hash-object -w` 所得 id；非 git 仓库或写入失败为 null
      }
    }
  ]
}
```

`amendments[]` 每项：`{ amended_at, previous_delta_digest, delta_digest, targets_recomposed[], targets_added[], targets_restored[], invalidated_markers[] }`（路径数组按升序；`invalidated_markers` 为本次实际清除的标记文件名）。merged-target-protection（§2.123）起可选追加 `drift: { adopted[], restored[], patches[] }`：本次自动采用的漂移目标、按 delta 写回的漂移目标与生成的补丁路径（升序）。

**采集口径**：

- `before` 取**合并时实际读到的字节**，而不是任何提交中的版本——合并前工作区有未提交规格修改时，blob 仍是真实 before。`git hash-object -w` 写入的是内容寻址对象，不改工作区、索引与引用；失败（非 git 仓库、对象库不可写）时 `git_blob` 记 `null`，**首次合并照常成功**，只是该提案日后无法增量修正。
- 已应用目标集只含 canonical target，不含 `logos/logos-project.yaml` 等 metadata 与原型资产（原型由 `commitVerifiedPrototypes` 落盘，§2.69.4 边界）。
- no-delta `SPEC_MERGED` 同样写 `merge_baseline`（`targets: []`，`delta_digest` 为空集摘要）。

`test_change_set` 被 `verify`（eligible 与覆盖判定）、`change-lint`、`test-slice-manifest`（切片验证状态）三处消费——**流程判断使用结构化数据**，故它不随事务删除，消费方读取行为零改动；新增字段对既有消费方透明。

### 2.69.3 保留不变

`lib/markdown-section-authority.ts`（合并引擎与物质结果复验）、`lib/test-change-set.ts`、`lib/baseline-apply.ts` 的 `applyBaselineClosureBatch`（原子落盘原语）逐行保留——删的是外壳，不是引擎与原语。

### 2.69.4 已合并提案的增量修正

> 来源变更：merge-amend-merged-change（proposal r1 评审 F1–F4 修订后版本）。实证：2026-09-19 runlogos 提案 `degate-driver-block-sites-with-observation` 删标记重合并后 `changed_test_ids` 27 → 2 → 0 → 0；2026-10-08 OpenLogos 提案 `fix-prototype-plan-approval-state` 因已合并、无处落盘，五轮评审空转后 review-blocked。

#### 2.69.4.1 触发与 delta 摘要

增量修正由 `openlogos merge <slug>` 在 `SPEC_MERGED` 在场且「当前 delta 摘要 ≠ `merge_baseline.delta_digest`」时自动执行，无新参数、无新子命令、无新标记文件（决策 C01 默认）。semi 下 merge 仍是人类确认点，增量修正同属 merge，不新增确认点。

**delta 摘要算法**（OpenLogos 唯一定义，宿主只消费、不自算）：枚举提案 `deltas/` 下全部常规文件（递归，排除 `.gitkeep`），取相对 `deltas/` 的 POSIX 路径，按 UTF-16 码元升序排序；对每个文件拼接 `<路径>\0<内容 sha256 小写 hex>\n`，对拼接结果求 sha256，记为 `sha256:<hex>`。空集摘要即空字节串的 sha256。

#### 2.69.4.2 目标集三类与合成起点

当前 delta 按首次合并同一派生（§2.71 目标集由 delta 文件派生）得到当前目标集 `C`；`merge_baseline.targets` 为上次已应用目标集 `P`。

| 类别 | 判定 | 合成起点 | 落盘模式 |
|---|---|---|---|
| 重修 | `P ∩ C` | 基线 before：首次 MODIFY 取 `before` 字节；首次 CREATE 取「不存在」（按 CREATE 语义合成） | `MODIFY`（目标此刻存在） |
| 新增 | `C − P` | 当前主文档字节（存在即 MODIFY 语义）或「不存在」（CREATE 语义） | 按磁盘事实 `MODIFY` / `CREATE` |
| 撤回 | `P − C` | 首次 MODIFY：直接写回基线 before 字节；首次 CREATE：**不支持**，见边界 ④ | `MODIFY` |

新增目标在本次修正中采集基线（同 §2.69.2 采集口径）；撤回目标从已应用目标集移除；重修目标的 `mode` 与 `before` 永远保持首次触及时的值。CREATE 目标重修不改 `resource_index`（已登记），新增 CREATE 目标按既有 metadata 规则登记。

#### 2.69.4.3 执行顺序（校验全部前置于事实变化与写入）

1. 读 `SPEC_MERGED`，计算当前 delta 摘要；相同即返回 `already-merged`。
2. 校验基线在场；按上表分类 `C` / `P`；检查边界 ①～⑤，任一命中即拒绝。
3. **漂移核对**：`P` 中每个目标当前字节 sha256 必须等于 `after_sha256`。
4. **基线读回**：对重修与撤回的首次 MODIFY 目标，经 `git cat-file blob <git_blob>` 读回字节并以 `before.sha256` 复核。
5. **准入**：以「待应用修正」上下文执行与 change-lint 同源的 preflight（§2.69.4.4）。
6. **合成**：重修与新增目标经 `composeOpenLogosMarkdown` 从各自起点合成并做物质结果复验；撤回目标字节即基线 before。`test_change_set` 以 `buildTestChangeSet` 对 `P ∪ C` 中全部测试目标按「基线 before（新增目标取当前字节，CREATE 取不存在）→ 修正后字节」整体重算，`forwardMergeTestChangeSets` 祖先保持为空——各轮改动天然包含在整体 diff 中，不需要前滚。
6a. **预期前态预检**（merged-target-protection，§2.123.6）：在触碰任何标记之前，只读核对每个待写目标与每个自动采用目标（`drift.adopted`）的当前 sha256 是否仍等于各自的预期前态（待写目标为分类 / 制作补丁时读到的字节，自动采用目标为新合成结果）。任一不符即以 `MERGE_AMEND_DRIFT_CHANGED`（`stage: "before-write"`、`markers_touched: false`）拒绝，零写入、零副作用。
7. **验收事实失效**：读取并在内存备份后清除失效集合中在场的标记（§2.69.4.5）。本步自身失败（部分标记删除失败）时规格尚未写入、确属修正前字节，按备份恢复已清除的标记后以档 A 失败退出。
8. **原子落盘**：全部重修 / 新增 / 撤回目标、必要的 metadata 与改写后的 `SPEC_MERGED`（`MODIFY`）交 `applyBaselineClosureBatch` 一次提交。merged-target-protection 起原语接受预期前态与只读复核项（§2.123.6）：逐目标写入前复核预期前态，全部写入后、提交 `SPEC_MERGED` 前复核自动采用目标；其余仍只使用既有 prepared `CREATE` / `MODIFY` 写入。
9. 第 8 步失败时，**只有**原语返回 `ok:false` 且 `rolled_back === true`（档 B：已确认规格与 `SPEC_MERGED` 整批回到修正前字节）才按备份恢复第 7 步清除的标记；`ok:false` 且 `rolled_back !== true`（含 journal 已 committed 后清理失败、恢复判为 `committed`，以及回滚未完成），或错误从原语内部直接逃出（档 C），**一律保持标记缺失**、不恢复，按 §2.84.3 档 C 如实报告——禁止以「返回失败」本身推断旧态，禁止声称规格为旧字节，保留既有恢复材料与人工核对指引。

9a. **第 8 步中的前态复核不符**（第 6a 步之后才发生的变化，`MERGE_AMEND_DRIFT_CHANGED`；`markers_touched` 取第 7 步实际删除的标记数是否大于零，`invalidated_markers` 为第 7 步实际清除、本次结束时仍缺失的标记（升序）；它只描述标记，与目标是否回滚无关，调用前没有在场标记时恒为 `[]`，即使 `unconfirmed` 非空；目标状态以 `stage`、`rolled_back`、`unconfirmed` 为准；评审 delta-r4 F1）：
   - 尚未写入任何规格目标（`stage: "before-write"`）：规格与 `SPEC_MERGED` 确认为修正前字节，按备份恢复第 7 步清除的标记；`invalidated_markers` 即恢复失败的标记。
   - 已写入部分目标（`stage: "partial-commit"`）：按 §2.123.6 第 2 条恢复已写目标；全部确认回滚时按备份恢复第 7 步清除的标记，否则这些标记保持缺失；`invalidated_markers` 按上述定义给出。

第 1～6a 步失败时零写入、零事实变化（档 A）。不调用 `resetCodeSection`，不改 `tasks.md` 的 `[code]` 段。

#### 2.69.4.4 准入：「待应用修正」上下文（merge 与 change-lint 同判）

既有 change-lint 以 `hasSpecCompleteMarker` 为阶段闸，在 `SPEC_MERGED` 在场时冻结整文件路由的受理与内容校验、跳过 ADDED 锚合成后唯一性、测试后态重复 ID（§2.85.3）、列数欠债继承（§2.86.3）与 L8 条目守恒——这对「成功合并后不拿 after 重放 delta」是正确的，但增量修正必须对新的 delta 重新执行这些依赖前态的检查。

共享准入 evaluator 新增**待应用修正上下文**：输入每个目标的可信 before（即 §2.69.4.2 的合成起点）、目标模式与拟合成 after，按首次合并同等口径执行上述检查。

- **判定条件**：`SPEC_MERGED` 在场、含 `merge_baseline`、当前 delta 摘要 ≠ `merge_baseline.delta_digest`。此时 change-lint 与 merge 都进入该上下文，结论逐项一致（同一 evaluator、同一合成器、同一 `buildTestChangeSet`）。
- **摘要相同或无基线**：change-lint 保持既有「合并完成后不重放」语义，逐字不变。
- 边界 ①～⑤ 与漂移、基线可读性属于 merge 执行前提而非 delta 内容合法性，不进入 change-lint violations；宿主经 `status` 的 `spec_amend.blocked_reason`（§2.69.4.6）提前读取。
- 不另抄一套检查，不临时删除或改写完成标记。

#### 2.69.4.5 验收与交付事实失效

非幂等修正改变了已验收的规格，依赖旧规格的完成事实随之失效。失效集合复用 verify 失败时的既有清除集合（`VERIFY_PASS` / `DEPLOY_DONE` / `SMOKE_PASS` / `SMOKE_FAIL`），另加 `VERIFY_FAIL`：

- 修正成功后提案回到待 verify；归档门（§2.67.2）与 flow 推导读取标记存在性的逻辑不改，标记缺失即自然拒绝归档、回退前沿。需要部署的提案须重新部署与 smoke。
- **顺序「先清后写」**：清除发生在全部校验与合成之后、原子落盘之前。**恢复的唯一条件是「已确认旧规格」**：第 7 步自身失败（尚未写规格），或落盘原语返回 `ok:false` 且 `rolled_back === true`。档 C（`rolled_back !== true`、原语抛错逃逸、状态无法确认）时规格可能已是修正后字节或半新半旧，被清标记**保持缺失**，提案须重新验收。若恢复本身失败，如实点名未恢复的标记——此时规格已确认为旧字节、标记缺失，只多出一次重新验收。任一路径都不会出现「新规格（或状态不可确认的规格）配旧通过事实」。
- 幂等 `already-merged` 与第 7 步之前的任何拒绝路径不清除标记。第 7 步之后发生的 `MERGE_AMEND_DRIFT_CHANGED` 按 §2.69.4.3 第 9a 步恢复标记，以 `markers_touched`（是否实际删除过标记）与 `invalidated_markers`（实际清除、结束时仍缺失的标记）如实报告（merged-target-protection，§2.123.6）。
- `[code]` 段、`SLICES_APPROVED`、`TEST_SLICE_MANIFEST.json` 与切片 checkpoint 不在失效集合内；切片清单是否失效交给既有 `spec_fingerprint` 新鲜度判据。保留代码任务不等于保留验收结论。

#### 2.69.4.6 拒绝边界（写入前、零副作用）

| # | 条件 | 错误码 | `spec_amend.blocked_reason` | 手工处理指引 |
|---|---|---|---|---|
| ① | `SPEC_MERGED` 无 `merge_baseline`（旧标记，含 legacy `MERGED`） | `MERGE_AMEND_BASELINE_MISSING` | `baseline-missing` | 另立新提案承载修正；不从 git 历史回推（决策 C02 默认） |
| ② | `git_blob` 为 null、对象不可读或读回 sha256 ≠ `before.sha256` | `MERGE_AMEND_BASELINE_UNREADABLE` | `baseline-unreadable` | 点名目标；另立新提案或人工恢复后另立提案 |
| ③ | `P` 中目标当前 sha256 ≠ `after_sha256`，且该目标的漂移不可采用（§2.123.2：当前字节 ≠ 以基线 before 或空前态 + 当前 delta 重新合成的字节） | `MERGE_AMEND_DRIFT` | `drift` | 点名不可采用的漂移文件；可采用的漂移自动采用、不触发本条；显式 `--restore-drift` 按 §2.123.3 存补丁后按 delta 写回；仍不做三方合并 |
| ④ | 撤回类中存在首次 CREATE 的目标 | `MERGE_AMEND_CREATE_WITHDRAW` | `create-withdraw` | 点名目标；删除文件与 `resource_index` 条目需另立提案 |
| ⑤ | `deltas/prd/2-product-design/2-page-design/` 下原型资产相对上次合并有变化 | `MERGE_AMEND_PROTOTYPE_UNSUPPORTED` | `prototype-changed` | 原型落盘走 `commitVerifiedPrototypes` 与 provenance 校验，不在增量修正能力内 |

检查顺序 ① → ④ → ⑤ → ③ → ②，命中即停。已归档提案不在活跃目录，沿用 `MERGE_NO_ACTIVE_CHANGE`，归档后的修改照旧另立新提案。

#### 2.69.4.7 输出与修正记录

成功后 `SPEC_MERGED` 更新 `merge_baseline`（`delta_digest`、已应用目标集、各目标 `after_sha256`）、替换 `test_change_set`，并向 `amendments` 追加一条记录；`completed_at` 不变。`merge --format json` 的 `result` 取 `merged`（首次）/ `amended`（增量修正）/ `already-merged`（幂等），附 `delta_digest`、`targets` 与 `invalidated_markers`（契约见 `spec/cli-json-output.md`「openlogos merge 直接合并输出合同」）。

#### 2.69.4.8 非目标

- 不做三方合并。主文档漂移只按 §2.123 处理：可采用的自动采用，其余经显式 `--restore-drift` 存补丁后按 delta 写回，补丁去留交给评审。
- 不新增 `reopen` / `amend` 子命令或新标记文件，不恢复已删除的事务外壳。
- 不支持撤回首次 CREATE 的目标，不扩展落盘原语的删除能力。
- 不对旧标记做自动修正或迁移。
- 不处理已归档提案。

## 2.70 lint-specs 独立规格结构检查

### 2.70.0 为什么必须同批提供

seal preflight 承担了规格结构检查（重复 ID、表格列数），它曾发现同一测试 ID 被两个用例共用、导致一个验收结果被长期静默覆盖。减法方案 B 类第二项明确要求为其提供廉价替代，否则「这类污染会无声累积」。因此本能力与事务删除**同批落地**，不留真空窗口。

### 2.70.1 命令合同

```
openlogos lint-specs [--format json]
```

检查 `logos/resources/test/` 下全部测试规格（**递归**，含 `smoke/` 等子目录——此前仅扫顶层，`smoke/` 子目录整体逃过结构检查，fix-table-test-id-manual-marker 修复）：

| 检查项 | 判据 |
|---|---|
| 重复 ID | 同一 `UT-*` / `ST-*` / `SMOKE-*` 在表格首列出现多次（首格剥离可选 manual 标记后按裸 ID 判重） |
| 表格列数 | 同一表格内各行管道分隔列数一致 |
| ID 格式 | 首格 = 裸 ID + 可选 manual 标记（`[manual]` / `[manual/<平台>]`，S13 认可形态）；剥离标记后的裸 ID 须被权威锚定读法接纳——合法 manual 行不报 `invalid_test_id` |

**不参与任何门（强制）**：`merge` / `verify` / `archive` / `change-lint` 均不因本命令结论而阻断。它是用户主动运行的只读诊断工具，呼应「任何审计产物都不得出现在流程分支的条件里」。发现问题时非零退出并逐条列出位置，供人判断。

**三处表格读法的归属澄清（§2.84.1，避免把「不参与任何门」误读为「该语义无门」）**：行级列数一致这一语义在流程中共有三个作用点，**判据同源单点、扫描集合与强度各自不同**：

| 作用点 | 作用对象 | 扫描集合 | 强度 |
|---|---|---|---|
| 本命令 `table_column_mismatch` | 已合并基线 `logos/resources/test/**` | **全部表格**（不限 ID 表） | 只读诊断，**不参与任何门**（本节上文） |
| `change-lint` L4 `delta_test_table_column_mismatch` | `deltas/test/**` 的 delta | 结构化 ID 表数据行 | 违规（exit 2），入 merge 准入（§2.84.2） |
| `test-change-set-ambiguous-table` | 合并后态 | 首格为合法测试 ID 的 ID 表数据行 | fail-closed 后态守门（§2.84.6 逐字不变） |

「本命令不参与任何门」说的是**本命令的结论**不进流程分支，**不等于**该语义在别处无门——同语义在 delta 侧由 L4 前移拦截、在后态由 `test-change-set` 守门。三者的列数判定复用同一纯函数单点，不得各立一份宽严不一的实现（§2.84.1）；本命令自身的扫描集合、诊断文案与强度定位**逐字不变**。

## 2.71 merge 目标集由 delta 文件派生

### 2.71.0 问题：两份数据必然对不上

合并需要「把哪些 delta 合进哪些主文档」这个集合。此前它有两个来源：作者在 `proposal.md` 手工枚举的 `baseline_closure.targets`，和 `deltas/` 目录里真实存在的文件。两份数据不可能自动一致，于是需要 P==T==D 三方对账去发现不一致——而不一致正是手工枚举本身带来的。

对账还不够，因为计划是在 plan 阶段写的、目标事实是在 merge 时刻的：计划说 CREATE 而目标已被外部创建，就是「模式漂移」，需要又一道检查。

### 2.71.1 判据

merge 的目标集 = `deltas/` 下**可 merge delta 的无逻辑投影**：

| 步骤 | 判据 | 复用 |
|---|---|---|
| 枚举 | `classifyProposalDeltas` 的 `mergeDisposition === 'mergeable'` | 与 change-lint L6 同源 |
| 映射 | `canonicalTargetFromDeltaPath`：delta 相对路径 → 唯一 canonical target | 既有判据，逐行保留 |
| 模式 | 目标文件存在即 `MODIFY`，缺失即 `CREATE`，在 merge 执行时按磁盘事实判定 | 新 |

**merge 不读 `proposal.md` 的任何 YAML 声明。** 存量 `baseline_closure` 块被忽略而非报错。

### 2.71.2 失效面随之消失

| 原失败类型 | 现状 |
|---|---|
| `baseline_closure_malformed`（schema/排序/证据组合） | 不存在——没有可写错的声明 |
| `baseline_closure_target_missing`（触达场景四维不全） | 不存在——不需要枚举触达场景 |
| `delta_target_unplanned` / `delta_target_duplicate` | 不存在——delta 即计划，无从不一致 |
| 模式漂移（plan 后目标被外部创建） | 不存在——模式在 merge 时刻按事实判定 |

### 2.71.3 保留的 fail-closed

路径不可映射为 canonical target 的 delta（越界、`..`、未知类别目录），必须在写入任何文件前整体失败并点名该文件；`logos/resources/` 零改动。该判据与 change-lint L6 同源，不新增第二份。

## 2.72 章节锚的序数消歧与重复标题检查

### 2.72.0 问题：重复标题使章节永久不可寻址

delta 的章节锚按**标题文本**定位。当同一文档内存在两处文本完全相同的标题时，锚必然解析为 ambiguous；锚解析器只支持祖先路径消歧（`父级 > 子节`），而重复项的祖先链通常相同——于是**该章节以 delta 机制无法寻址**，既改不了也删不掉。

这不是假想。lite-cut1b 至 2b 三刀中撞到四次：`spec/cli-json-output.md`、`spec/change-management.md`、`spec/authority-closure.md` 与功能规格 §2.35 各有一处字节相同的重复 `## ` 标题（历史 ADDED delta 在正文里重复了控制块标题所致）。三次靠「改锚到唯一子节」绕过，代价是留下一批清不掉的空标题壳；一次因唯一可寻址的上级是 1675 行的 H1 而直接放弃。

### 2.72.1 序数后缀

章节锚支持**可选**序数后缀：

```
## REMOVED — <标题> [2]
## MODIFIED — <父级标题> > <子节标题> [1]
```

| 情形 | 判定 |
|---|---|
| 无后缀、同名候选恰 1 处 | 命中该处（与既有行为逐字节一致） |
| 无后缀、同名候选 ≥2 处 | `ambiguous`，诊断点名各候选行号（与既有行为一致） |
| 有后缀 `[n]`、同名候选 ≥ n | 按**文档顺序**命中第 n 处（1 基） |
| 有后缀 `[n]`、同名候选 < n | `not_found`，诊断说明实际候选数 |
| 有后缀但候选恰 1 处且 n=1 | 命中该处 |

序数在**同名候选集合内**计数，与文档中其它标题无关；候选集合先经路径锚过滤（若锚含 ` > `），再按序数选取。

**兼容性**：不带后缀的锚行为完全不变——本能力只增不改。

### 2.72.2 lint-specs 增加重复标题检查

`openlogos lint-specs` 增加第四个检查项 `duplicate_heading`：同一文件内出现两处及以上**文本完全相同**的标题即报告，逐条列出各出现行号。

重复标题的后果（章节不可寻址）比重复 ID 更严重却更隐蔽——重复 ID 会让一个验收结果被静默覆盖，重复标题会让一整节永久失去可维护性。与其余检查项一致，本项**不参与任何门**，仅供人判断。

### 2.72.3 追溯

- 测试：UT-S09-342～343、ST-S09-141、UT-S35-136。

## 2.73 L8 条目守恒降级为警告

### 2.73.0 判据与强度的分离

L8 检查「delta 的 MODIFIED 块是否隐式删除了目标章节的既有结构化 ID」。判据本身有价值——它确实能发现无意的删除——但把它做成**阻断门**的成本高于收益：

- 守恒的真正判据是「删掉的 ID 是否还有测试在跑」，那是**运行期事实**，由 `openlogos verify` 的孤儿结果检查天然覆盖：规格删了 ID 而测试还在跑，verify 判 result ledger 不一致。
- L8 的静态对账对区间引用（`UT-S05-47～UT-S05-50` 这类散文写法）等形态会产生误报，本次减法中多次拦下并无问题的 delta。

### 2.73.1 强度调整

| 码 | 调整后 |
|---|---|
| `delta_implicit_id_removal` | **警告**——出现在 `warnings`，不计入 violations、不影响退出码 |
| `delta_removed_unknown_id` | **警告**——同上 |
| `delta_section_anchor_unresolvable` | **保持违规**（见下） |

`merge` 不再因条目守恒拒绝合并；诊断内容与定位精度**逐字不变**，只改变严重度分级。

### 2.73.2 为什么 anchor-unresolvable 不降级

它不是守恒判断而是**定位失败**：锚解析不到章节时，`composeOpenLogosMarkdown` 在合成阶段必然 fail-closed。把它降级只会让用户更晚、在更差的位置（merge 中途而非 lint 时）看到同一个错误，没有任何收益。

### 2.73.3 追溯

- 测试：UT-S37-41、ST-S37-11、UT-S35-137。

## 2.74 三处能力的形态订正：门 → 警告 / 文档

### 2.74.0 划线原则

减法方案 §5 的裁定：评审、部署、smoke、UI 原型、baseline seed、决策澄清是**产品能力，一个都不删**；它们的问题不是「存在」，而是被实现成了**阻断门 + 状态机 + 审计判据**。正确的减法是能力保留、形态从「门」改成「步骤」。

本节记录三处形态订正的判据。三者的共同点：被删的都不是能力，而是「机器替人做它判不了的判断」这一层。

### 2.74.1 决策澄清：判定 → 文档

| 维度 | 订正前 | 订正后 |
|---|---|---|
| 提案模板 | 生成「## 决策澄清」小节 | **不变** |
| change-writer 填写 | 按 `openlogos/clarification@1` 填写 | **不变**（格式沿用，作为写作约定） |
| 机器解析 | `evaluateProposalClarification` 全量校验 | 不解析 |
| 对 plan 完成度 | schema 非法 → `proposal_clarification_invalid` → plan 不完成 | 无影响 |
| status/next 输出 | `plan_state.clarification` 携带 pending/complete | 不发射该字段 |

**为什么**：「作者是否想清楚了」不是机器能判的。契约实际拦下的是 `id` 不匹配 `C\d+`、`source` 不在三值枚举、`affects` 不是字符串数组这类**字段形态**问题——本次减法自身在 lite-cut2a 就被它拦过一次，改的全是形态。而小节的真实价值（记录取舍供后来者理解）不依赖任何校验。

### 2.74.2 UI provenance：阻断门 → 警告

| 维度 | 订正前 | 订正后 |
|---|---|---|
| 原型产出（`write-ui-prototype` 节点） | 保留 | **不变** |
| `check-ui-prototype` / `check-ui-hash-match` 命令 | 保留 | **不变**（用户主动运行的诊断） |
| `verify-ui-provenance` overlay 节点 | flow 中的 `done_when` 门 | 移除该节点 |
| merge 前置 hash 门 | 失配即 fail-closed 拒绝合并 | 打印告警后继续 |

**为什么**：原型 hash 对账要防的是「批准后原型漂移」——这是**审计性质的观察**。按 §10「任何审计产物都不得出现在流程分支的条件里」，它应当可查、可导出、可给用户看，但不参与放行。漂移本身仍会被 `check-ui-hash-match` 如实报告。

### 2.74.3 baseline seed 恢复门：硬阻塞 → 隔离并继续

| 情形 | 订正前 | 订正后 |
|---|---|---|
| journal 可前滚 | 自动前滚 | **不变** |
| journal 可回滚 | 自动回滚 | **不变** |
| journal 损坏/不可恢复 | 抛 `baseline_commit_in_progress`，只读消费者一并阻塞 | 隔离留存该 journal（重命名为 `<run>.commit-journal.corrupt-<时间戳>.json`）、打印告警并继续 |
| 读锁被其它活进程持有 | 返回 `inProgress` | **不变**（真实瞬态条件，不是审计判据） |

**为什么这样安全**：这道门保护的读者是 ClosureEvaluator 与 EvidenceScanner——防它们读到半新半旧的资源树。**两者已随 lite-cut2b 的 L9 删除**。当前 merge 的目标集由 `deltas/` 派生、模式按磁盘事实即时判定，部分播种的资源树天然被正确处理：已落盘的目标判 MODIFY、未落盘的判 CREATE，两种都对。继续为一个不存在的读者维持硬阻塞是纯粹的成本。

**为什么隔离而非删除**：损坏的恢复指令是事故现场。留存成本接近零，事后可复盘；直接删除会让同类问题无法归因。

### 2.74.4 追溯

- 测试：UT-S09-344～346、ST-S09-142～143。

## 2.75 verify 判定层收敛为「执行结果 + ID 覆盖」

### 2.75.0 问题：声明覆盖了事实

`openlogos verify` 此前有三层同时参与 Gate：

| 层 | 内容 | 性质 |
|---|---|---|
| Layer1 | 测试规格「三、覆盖度校验」清单的勾选项 | **作者在设计期写下的自我断言** |
| Layer2 | 测试执行结果（pass/fail/skip） | 机器观察到的事实 |
| Layer3 | AC → 用例 → 结果的人工追溯矩阵 | **人工维护的对照表** |

Layer1 与 Layer3 都是「人声称覆盖了」，Layer2 与 ID 覆盖检查是「机器看到确实跑了」。让前者参与放行，等于让声明覆盖事实——这与减法方案 §10「任何审计产物都不得出现在流程分支的条件里」是同一条判据。

### 2.75.1 收敛后的 Gate 判据

Gate 通过当且仅当四项同时成立：

| 判据 | 含义 |
|---|---|
| **预跑命令全部成功** | 配置了预跑命令时，单阶段 `pre_run_command` 或两阶段每一段均以零状态退出；未配置任何预跑命令时本项恒成立（verify-smoke-guard-fixes-0-15-20，决策 C01） |
| 账本一致性 | 结果账本自洽（无重复记录、计数与集合相符） |
| 零失败 | 无 `status:"fail"` 的用例 |
| **零未覆盖** | **规格声明的 ID 集合 ⊆ 测试结果中出现的 ID 集合** |

第四项即方案 §11 B 类第一项要保住的能力，**完整保留**：规格声明 10 个用例、只实现 3 个、那 3 个绿了——仍判 FAIL 并逐个点名未覆盖 ID。规格驱动的核心价值由它承载。

第一项补的是「测试真的跑通」这条前提：预跑命令异常退出时，结果文件可能是运行器回滚出的上一份完好账本（RunLogos `scripts/run-vitest.js` 的既有行为），也可能恰好完整全通过——前者被误报为 `result_ledger_inconsistent`，后者直接 PASS，两者都把真实失败藏了起来。

**`gate.reason` 取值优先级**（FAIL 时取第一个命中者），**按预跑命令是否失败分两支**（delta r1 F1）：

- **预跑命令（任一段）非零退出时**：
  1. `failed_cases`——账本中存在失败用例（比命令失败更具体、可直接定位）；
  2. `pre_run_failed`——否则一律取此值；此时 `result_ledger_inconsistent` 与 `incomplete_coverage` 通常是命令失败的后果，不作为主原因。
- **预跑命令全部成功或未配置任何预跑命令时**：保持修改前的既有顺序逐字不变——`result_ledger_inconsistent` → `failed_cases` → `incomplete_coverage`。账本不自洽时账本本身不可信，既有实现以它为主原因，本提案不改变这一点。

主原因之外的诊断（`consistency`、`uncovered_cases`、`pre_run.commands[]` 的退出码与输出尾部）照常输出，不被隐藏。预跑命令成功或未配置时，判定与输出（含 `gate.reason`）与修改前逐字一致——包括「失败用例与账本不一致并存」这一组合仍取 `result_ledger_inconsistent`。

### 2.75.2 随之移除

- Layer1 覆盖度校验清单的解析与 `checklist_incomplete` 判定
- Layer3 AC 追溯矩阵的构建与 `ac_trace_incomplete` 判定
- 二者在 `acceptance-report.md` 中的输出段与 JSON envelope 中的 `checklist` / `ac_trace` 字段

**为什么连报告一并删**：留着报告段而不参与判定，等于留一份没人负责维护的追溯表——它会随规格漂移而失真，反而误导读者。测试规格中的「三、覆盖度校验」小节与 AC 追溯行作为**文档**保留，供人阅读。

### 2.75.3 追溯

- 测试：UT-S13-67～68、ST-S13-19。

## 2.76 OpenLogos 0.15.0 候选内容与打包验收

### 2.76.0 版本性质

0.15.0 是**破坏性版本**，不做兼容层。相对 0.14.25 的契约变更：

| 面 | 变更 |
|---|---|
| 命令 | `merge transaction *` 全族与 `merge-apply` 删除；`merge <slug>` 一次调用完成；新增 `slice plan --file`、`lint-specs` |
| change-lint | 检查项 11 → 9（L0～L8）；违规码 52 → 37；L8 降为警告 |
| JSON 投影 | 不再发射 `data.merge_transaction` / `data.baseline_closure` / `data.authority_closure` / `plan_state.clarification` / `checklist` / `ac_trace` |
| 契约版本 | 实际只发射 `1.0.0` / `1.1.0` / `1.3.0`；`1.2.0` 与 `1.4.0` 永不发射，superset schema 仍文档化（消费方按未知值保守处理） |
| flow | GUI overlay 移除 `verify-ui-provenance` 节点 |
| 提案文档 | `baseline_closure` / `authority_impact` 两个 YAML 块取消；「决策澄清」小节保留为纯文档 |

### 2.76.1 打包与验收边界

**只打包与隔离验证，不做本机全局安装**——减法方案 §13 保险条款：全局保持 0.14.25 直到 runlogos 侧改造完成，任何时刻只有一个项目处于施工中。

不包含 npm publish、dist-tag、Git tag、GitHub Release、官网部署或 `git push`。

### 2.76.2 追溯

- 测试：UT-S19-46、ST-S19-22、SMOKE-core-197～199。

## 2.77 切片 checkpoint 的身份绑定

### 2.77.0 问题：一个时间戳作废整本账本

切片增量验收的账本 `SLICE_CHECKPOINTS.jsonl` 里，每条 PASS 用 `manifest_sha256` 标明「这条通过属于哪一份切片划分」。0.15.1 及之前，该值取 `TEST_SLICE_MANIFEST.json` **整份文件字节**的 SHA-256——而 manifest 里有一个 `generated_at: <ISO 时间戳>`。

实证（2026-09-09，隔离临时项目，安装态 0.15.1）：规划两片 → 勾选切片1 → 删除 manifest → 以**同一份 `slices.json`** 恢复重跑，逐字 diff 前后两份 manifest：

```
7c7
<   "generated_at": "2026-09-09T02:36:23.870Z",
---
>   "generated_at": "2026-09-09T02:36:23.943Z",
```

只差 73 毫秒的一个时间戳，其余字节全同（`task_fingerprint` 也未变——它只哈希 `[code]` 条目文本与层级，不含勾选状态）。但文件哈希变了，切片1 的 PASS 不再被采信，前沿回到切片1。

这直接推翻了两条已生效的承诺：根规范 `spec/test-slice-manifest.md` §9「恢复模式……保留 `[code]` 文本/顺序/checkbox、`SLICES_APPROVED` 和 checkpoint，仅重建 manifest」——账本文件保留了，但全部不被采信，「保留」名存实亡；以及 S32 的 AC-SLICE-RECOVER-06「恢复后已完成切片不重跑」。

**它同时是一条已被本规格明文禁止的形态**：§2.68.4 与 `spec/cli-json-output.md`「指纹语义（降级为观察）」规定**无判定价值的审计字段不得出现在流程分支的条件里**，而 `generated_at` 正是这样的字段——纯时间戳，其变化不携带任何关于「划分是否改变」的信息。

> 该禁令**不涵盖**两个 fingerprint 计入身份。被禁的是把指纹的 stale **漂移诊断**升格为独立阻塞门；身份回答的是「某条已落盘 PASS 属不属于当前划分」，两者问的不是同一件事。角色区分见 §2.77.1 与 `spec/cli-json-output.md`「指纹语义（降级为观察）」。

**附带损失**：§2.4「重划后旧 checkpoint 不得冒充新划分的收敛证据」在旧绑定下虽然成立，但成立的原因是时间戳——**输入完全没变的空转重跑也会作废账本**，这条不变量因此不具判别力。

### 2.77.1 身份定义

checkpoint 绑定 manifest 的**判定实质**，而非其文件字节：

```
identity = SHA-256( 规范化 JSON( schema, change, module, slices, task_fingerprint, spec_fingerprint ) )
```

- `slices` 逐字段、**保序**参与（顺序是划分的一部分）。
- **排除 `generated_at`**：纯时间戳，判定价值为零。
- `spec_fingerprint` **计入**：切片所依赖的已合并规格变了，此前的通过就不再是对当前规格的证据，账本理应作废。

`TEST_SLICE_MANIFEST.json` 的 schema、字段与 `generated_at` **一律不变**；`generated_at` 继续作为审计字段存在，只是退出流程判定。

### 2.77.2 三类情形的期望行为

| 情形 | 身份 | 账本 | 用户可观察结果 |
|---|---|---|---|
| 恢复重跑（§2.68.5 / 根规范 §2.3，输入逐字未变） | 不变 | 已确认切片继续被采信 | 前沿停在首个未确认切片，已完成切片不重跑 |
| 重划（根规范 §2.4，`slices` 变更） | 变化 | 旧划分的 PASS 全部落空 | 前沿回到第一片，符合「划分变了、旧绿不作数」 |
| 规格重合并（`spec_fingerprint` 变化） | 变化 | 账本作废 | 同上 |

前两行是一对互为反例的判据：绑定必须让恢复保住账本、让重划作废账本，两者缺一即说明绑错了对象。

### 2.77.3 混合账本与兼容读

checkpoint 行 schema 升至 `openlogos/slice-checkpoint@2`；账本 append-only，历史行不改写、不重写、不清空。读取按**行自身的 `schema`** 分派：`@2` 行比对 §2.77.1 的身份，`@1` 行比对旧的 manifest 文件字节哈希（语义逐字不变），未知主版本保守不采信且不中断。新写入一律 `@2`。

不做按行兼容读的后果是确定的：升级瞬间全部在途提案的已确认切片一次性作废，等于用一轮全量重跑换一个本不需要代价的修复。

### 2.77.4 零回归边界

| 保留项 | 说明 |
|---|---|
| `TEST_SLICE_MANIFEST.json` schema 与字段 | `openlogos/test-slice-manifest@1` 不变，`generated_at` 保留 |
| `openlogos slice plan` 命令面与输出 | 输入结构、五个 `data` 字段、稳定错误码、零副作用逐条不变 |
| `verify` 的 `slice-checkpoint` 增量验收 | 收窄分母与收窄执行的算法不变，只是确认集合的判据换了绑定对象 |
| 等价 PASS 幂等 | `slice_id + manifest_sha256 + eligible_test_ids_sha256 + PASS` 重试不重复追加，规则不变 |
| `SLICES_APPROVED` / `[code]` 勾选保留 | 不在本次改动范围内，行为不变 |

### 2.77.5 追溯

- 根规范：`spec/test-slice-manifest.md` §2.3、§2.4、§6.1～§6.3、§8、§11；JSON 契约：`spec/cli-json-output.md`「指纹语义（降级为观察）」。
- 场景：`core-S32`（切片规划与增量验收），不新增场景编号。

## 2.78 slice plan 写入侧 fail-closed 与判据单点化

### 2.78.0 问题：写入口的判据是一份按事故增量长出来的副本

根规范 `spec/test-slice-manifest.md` §10 要求「先写同目录临时文件，fsync/关闭后**校验**，再原子 rename」，§2.2.1 要求「产出非法」与「写盘失败」走同一条处置路径。实现（0.15.2 及之前）三处偏离：

1. `writeTestSliceManifestAtomic()` 是「写 → fsync → close → rename」，**校验那一步不存在**，函数内注释还把违规固化为设计（「写入侧只保证原子替换；完整校验由 `deriveSliceVerificationState` 完成」）。
2. 写入口**有**校验，但在别处：`parseSlicesInput()` 检查 `slice_id` 格式与重复、四个字段非空、`owned_test_ids` 在已合并测试规格中真实存在——唯独 `spec_targets` 只校验「非空字符串数组」，不校验读取侧硬要求的 `logos/resources/test/` 前缀。
3. `tasks.md` 先以普通 `writeFileSync` 提交、manifest 后写——manifest 非法时 `tasks.md` 已被改写且无从恢复。

真正的形态不是「忘了校验」，而是**写入口维护着一份判据副本，且这份副本按事故增量生长**：有人踩过幽灵 `owned_test_ids`，就补上那一条；没人踩过 `spec_targets` 前缀，就一直没有。而完整判据（`deriveSliceVerificationState`，每条违规带 `fix_hint`）就在它**已经 import 的同一个文件**里。

**实测后果链**（RunLogos 2026-09-10）：Agent 按 SKILL 字面描述把全部 merge 目标填进 `spec_targets` → `slice plan` 报成功、两产物落盘 → Agent 据此报 `done` → 下游 `next` 判 `test-slice-manifest-invalid` 并给出 4 条带 `fix_hint` 的精确违规 → 驱动只看到前沿未推进，发出 `blocked(no-progress)` 且 `detail` 为 `null`。**精确诊断在传递中丢失，一个当轮可自愈的输入错误升级成停点。**

### 2.78.1 判据单点化（写入侧即读取侧）

`slice plan` 的合法性判定**只有一份判据**：读取侧的 `deriveSliceVerificationState()`。

| 层 | 归属 | 内容 |
|---|---|---|
| 纯输入形状检查 | 保留在写入口 | 输入 JSON 可解析、`slices` 为非空数组——这些是「连产物都构造不出来」的前置，不构成第二套判据 |
| 结构 / 归属 / ID 真实性 / 路径前缀 | **一律交读取侧 validator** | `slice_id` 唯一与词法、四字段非空、`task_text` 非空、`owned_test_ids` 归属与真实性、`spec_targets` 路径前缀与越界，逐条由同一函数判定 |

**禁止在写入口保留与读取侧重叠的手抄检查**，无论其当下是否与读取侧等价。只补一条 `spec_targets` 前缀检查是治标：副本的形态没变，下一条新增判据同一个缺陷原样回来。这与「围栏提取单点」「测试 ID 语法单点」是同一条结论的第三次应用。

### 2.78.2 落盘顺序与拒绝态（fail-closed）

**行为**（替代 §2.68.1 步骤 2～3 的落盘次序，其余步骤不变）：

1. 构造新 `tasks.md` 全文（`[code]` 段整段替换，checkbox 按 §2.68.5 逐条目保留）与新 `TEST_SLICE_MANIFEST.json`，**各写入同目录临时文件**并 fsync/关闭；
2. 以 `deriveSliceVerificationState()` 对**这一对即将生效的产物**整体判定（判定输入是临时文件内容，不是在盘旧字节）；
3. 判定为 `valid`（或判定器按设计不适用，即 `null`）→ 两个临时文件逐一原子 rename 为正式产物；
4. 判定为 `invalid` / `unsupported` → 删除临时文件、非零退出：`tasks.md` 与 `TEST_SLICE_MANIFEST.json` **字节均不变**，旧有效文件不被覆盖。

`stale` 不阻塞落盘（§2.68.4：指纹漂移是观察，不进流程分支）；本次调用刚自算的指纹本就不会 stale，该分支只在兼容读中出现。

### 2.78.3 退出码与输出契约

| 退出码 | 含义 | 输出 |
|---|---|---|
| 0 | 规划成功，两产物已落盘 | 既有五个 `data` 字段与人读摘要，逐字不变 |
| **2** | **产物非法被拒，顶层错误码为 `SLICE_PLAN_ARTIFACT_INVALID`**：validator 给出负面结论，且违规不属于下一行列出的三类归属 / 重号违规 | stderr 错误信封；逐条列出 violations，**原样保留 `code` / `path` / `message` / `fix_hint`**，顺序稳定；人读模式为「缺什么 / 在哪补 / 补成什么样」三段式；`--format json` 时结构化数组位于信封根的 `violations` |
| 1 | **产物非法被拒，顶层错误码为 `SLICE_PLAN_DUPLICATE_SLICE_ID` 或 `SLICE_PLAN_UNKNOWN_TEST_ID`**：validator 的违规含 `test-slice-id-duplicate`（前者），或含 `test-slice-test-id-unknown` / `test-slice-test-id-missing` / `test-slice-test-id-duplicate`（后者，包括本提案变更用例无人认领或被重复认领） | 同上一行：stderr 错误信封，违规明细同样原样位于信封根的 `violations` |
| 1 | 操作错误，没有违规明细：`SLICE_PLAN_NO_ACTIVE_CHANGE`（无活跃提案、提案目录或 `tasks.md` 缺失、`--slug` 指向的不是活跃提案（§2.110））、`SLICE_PLAN_INPUT_INVALID`（`--file` 不存在或不可读、输入非合法 JSON 或缺必需字段）、`SLICE_PLAN_VERIFY_SCOPE_AMBIGUOUS`、`SLICE_PLAN_VERIFY_SCOPE_CONFIG_INVALID` | stderr 错误信封，只有 `error.code` 与 `error.message` |

**读取规则**（verify-scope-fields-and-slice-module 按现行实现改正本表，行为不变；delta-r2 F4、delta-r3 F4）：

- 退出码由顶层错误码决定：只有 `SLICE_PLAN_ARTIFACT_INVALID` 为 2，其余错误码一律为 1。顶层码的映射顺序为：违规含 `test-slice-id-duplicate` → `SLICE_PLAN_DUPLICATE_SLICE_ID`；否则含三类用例 ID 违规之一 → `SLICE_PLAN_UNKNOWN_TEST_ID`；否则 → `SLICE_PLAN_ARTIFACT_INVALID`。
- 任何拒绝在 `--format json` 时都走 stderr 的错误信封，stdout 没有输出。违规明细的路径统一为相对信封根的 `violations`（与 `command`、`error` 同级），不在 `data` 下、也不在 `error` 下；没有违规明细时该键不出现。
- 消费方先看 `error.code` 分派，需要明细时读信封根的 `violations`；不要以「退出码是否为 2」判断有没有违规明细。

退出码分级与 `change-lint` 的对应关系：0 为全过；2 为产物非法（`SLICE_PLAN_ARTIFACT_INVALID`）；1 包含操作错误，以及上表第三行两类保留了专用顶层码的产物非法。对只判断「是否非零」的既有消费方**零影响**。

**违规明细不得折叠为一句摘要。** 它们已经带着 `fix_hint`，是 Agent 当轮自愈的全部所需；折叠即等于把可自愈的失败升级为停点——这正是 §2.78.0 后果链第 5 步的成因。

### 2.78.4 零回归边界

| 保留项 | 说明 |
|---|---|
| 命令面与输入结构 | `openlogos slice plan --file <slices.json> [--format json]`，`slices.json` 五字段逐字不变 |
| 合法输入的行为 | 凡能通过下游校验的产出，写入时同样通过——**合法路径零行为变化**，成功输出逐字节不变 |
| §2.68.5 checkbox 保留 | `task_text` 逐字相等判据不变；校验前置不改变保留算法 |
| `SLICES_APPROVED` / `SLICE_CHECKPOINTS.jsonl` | 仍不被 `slice plan` 触碰 |
| manifest schema | `openlogos/test-slice-manifest@1` 与全部字段不变（含 `generated_at`） |

**单向收紧**：凡写入时被拒的产出，在下游本就会被判废；差别只是失败点从「下游拒绝 + 宿主判 no-progress」提前到「命令非零退出 + Agent 当轮可改」。在途提案中已落盘的非法 manifest 不被改写，重跑时按新判据拒绝并给出明细。

### 2.78.5 追溯

- 根规范：`spec/test-slice-manifest.md` §2.2 / §2.2.1 / §10。
- 场景：`core-S32`（切片规划），不新增场景编号。
- 相关节：§2.68（`slice plan` 命令合同）、§2.77（checkpoint 身份绑定）。

## 2.79 change-lint 阻塞理由自检全覆盖与可达性一致性锚

### 2.79.0 问题：8 条阻塞理由只有 1 条有自检入口

`ProposalBlockReason` 共 8 条，`change-lint` 只覆盖 1 条：

| 阻塞理由 | 订正前 change-lint |
|---|---|
| `code_change_requires_real_test_ids` | 覆盖（L3） |
| `no_delta_spec_marker_missing` | 未覆盖 |
| `test-slice-manifest-missing` | 未覆盖 |
| `test-slice-manifest-invalid` | 未覆盖 |
| `test-slice-manifest-stale` | 未覆盖 |
| `test-slice-manifest-unsupported` | 未覆盖 |
| `test-slice-assignment-ambiguous` | 未覆盖 |
| `slice-task-state-inconsistent` | 未覆盖 |

后果：Agent 完成 `plan-slices` 后**没有任何入口可以自查产物是否合规**，只能报完成、等下游 `next` 拒绝。而 `change-lint` 的既有定位正是「计划产物左移硬检查」——阻塞理由不接进来，左移就只做了 1/8。

### 2.79.1 新增检查项 L9：下游阻塞理由预检

| # | 检查 | 共享判据 | 生效阶段 |
|---|------|---------|---------|
| L9 | 当前提案是否处于任一 `ProposalBlockReason` 阻塞态 | 与 `next` / `status` **同一单点**（`deriveSliceVerificationState` 及提案生命周期 deriver），lint 不新建判据 | 恒生效；各理由按其自身激活条件判定 |

**语义**：L9 回答的问题是「如果我现在报完成，下游会不会拒绝我」。它调用与 `next` / `status` 完全相同的推导函数，把当前会触发的阻塞理由逐条映射为 lint 结果：

- 判据由被复用的 deriver 独占——**lint 不得自建第二套阻塞判定**（同 §2.78.1 的结论，方向相反的同一条边界）；
- 违规明细**原样带出** validator 的 `code` / `path` / `message` / `fix_hint`，不折叠；
- 某理由在当前阶段不成立时不报告——例如 delta 未产完时 `SPEC_MERGED` 缺失是正常进度，不是缺陷。L9 只在 deriver 判定其确实阻塞时发声。

**强度分级**：`test-slice-manifest-stale` 出现在 `warnings`（与 §2.68.4「stale 由阻塞降级为警告」一致，不改退出码）；其余 7 条为 violation，命中即 exit 2。

### 2.79.2 一致性锚：阻塞理由 × 自检入口可达性

新增一条**机器检查**：枚举 `ProposalBlockReason` 全集，断言每一条都能被至少一个自检入口（`change-lint` 或对应写入口）检出；新增理由而未接线时该断言挂红。

- 这是 S35 已验证形态的第二次应用。S35 的「语法 × 数据一致性锚」结论是「原始缺陷不是正则写错了，而是没人检查正则与真实数据是否还对得上」；本条把同一个锚从「语法 × 数据」扩展到「**阻塞理由 × 自检入口**」。
- **不新增任何需要作者手工声明或填写的门。** 反例已有定论：`authority-closure` 因「要求人工预测谁裁决事实并逐字段闭合，属于让人做机器该做的事」在 0.15.0 被整体废止，其废止理由明确记载它「在起草阶段反复拦截作者本身而从未拦下真实的权威设计缺陷」。把本条写成一道要作者自觉满足的 lint 门，就是重犯刚删掉的错。
- 被否决的替代：①在 `change-lint` 增加「本提案是否为新判据提供了自检入口」检查——要求作者自我声明，重蹈覆辙；②只写进 CONTRIBUTING / AGENTS 作为约定——无执行力，与 SKILL 写错却无人发现是同一形态。

### 2.79.3 零回归边界

| 保留项 | 说明 |
|---|---|
| L0～L8 既有检查 | 判据、强度分级与输出格式逐条不变（含 §2.73 的 L8 降级为警告） |
| 命令面与授权语义 | `openlogos change-lint [--slug] [--format json]`；只读、非人类确认点、项目级零写入红线不变 |
| 退出码 | 0 全过 / 2 有违规 / 1 操作错误，不变 |
| `next` / `status` / `verify` | 判定行为零改动——L9 是同一 deriver 的**第二个消费者**，不改变其结论 |

### 2.79.4 追溯

- 场景：`core-S35`（change-lint 左移硬检查）、`core-S32`（切片规划）。
- 相关节：§2.30（change-lint 检查项矩阵与输出契约）、§2.73（L8 强度分级）、§2.78（写入侧 fail-closed）。

## 2.80 ADDED 标题保真（raw/normalized 分离）

### 2.80.0 问题：定位坐标被当成了落盘内容

`parseDeltaBlocks` 把章节锚存成 `stripInlineCode(rawAnchor)`——这对**定位**是必需的，它让 `` `X` `` 与 `X` 等价匹配。但 `composeOpenLogosMarkdown` 的 `ADDED` 分支又拿这份剥离结果去做**新章节的标题**，而 `stripInlineCode` 是整段删除行内代码、不是脱反引号，于是标题里的 `` `x` `` 段落在落盘时消失。

两处已合并的真实损坏（被吞内容无法从落盘文本反推，须回溯归档 delta 取原文）：

| 目标文件 | delta 里写下的 | 落盘的 | 发生时间 |
|---|---|---|---|
| `spec/change-management.md` | ``Delta `RENAMED` op：章节标题更名`` | `Delta  op：章节标题更名` | 2026-09-11 |
| `spec/cli-json-output.md` | ``3.17 `state_inconsistency` 对账投影字段…`` | `3.17  对账投影字段…` | 2026-09-07 |

### 2.80.1 修法：数据结构上分离两种形式

`DeltaBlock` 同时携带两个字段，用途互不越界：

| 字段 | 内容 | 用途 |
|---|---|---|
| `anchor` | `stripInlineCode(rawAnchor)` 后的规范化文本 | **定位**：锚匹配、序数解析、多写者判重 |
| `rawAnchor` | 原始锚文本，逐字保留 | **产出**：`ADDED` 发射的新章节标题 |

`RENAMED` 的新标题取块正文原文（本就不经规范化），与本节同一条边界。定位路径逐字不变——既有全部锚的匹配语义零改动。

### 2.80.2 复验：补上那道从来没有过的检查者

既有 `verifyAgentMaterialOutcome` 对 `ADDED` 的后置条件是「锚在 final 中唯一命中」。锚与落盘标题被**同一个函数**剥离，两边必然相等——该复验对标题损坏天然盲，这正是两次损坏静默通过的原因。

新增后置条件：**`ADDED` 落盘章节的标题必须与 delta 中写下的原始锚末段逐字相等**。比较用原始形式，不经 `stripInlineCode`——检查者与被检查者不得共用同一条规范化管道（架构 §51.2）。

### 2.80.3 零回归边界

| 保留项 | 说明 |
|---|---|
| 锚匹配语义 | `stripInlineCode` 在定位侧行为逐字不变；已合并规格中依赖 `` `X` `` ↔ `X` 等价的锚继续生效 |
| 不含行内代码的 `ADDED` | `rawAnchor === anchor`，落盘结果逐字节不变 |
| `MODIFIED` / `REMOVED` / `REMOVED-ITEMS` | 不产出标题，不受影响 |
| 已损坏的两处标题 | 由本提案的 `RENAMED` delta 就地修复，不做全仓推测性批量替换（信息已丢失，只能逐个回溯原文） |

## 2.81 升版确定性动作

### 2.81.0 问题：把确定性变换交给纪律

发布流程要求把版本号同步到 **8 处身份载体**（`cli/package.json`、lockfile 根包、`cli/asset-manifest.json`、5 份随包 plugin manifest）外加 `local-release-candidate.ts` 的候选/回滚常量。其中 `asset-manifest.json` 有一个陷阱：它的 `payloadHash` 是对**含 `version` 字段的整个 payload** 求的 SHA-256，手改 `version` 后必须**重算**该派生值。

0.15.4 部署实测：按清单手改 9 处后复跑 `npm test`，得到 **12 个文件 72 条失败**，全部是 `asset manifest payload hash 不匹配`。该中间态在 0.15.3 那次同样存在，只是当时没有「升版后复跑 `npm test`」这条通则（0.15.4 新立），`npm pack` 的 `prepack` 顺手重算了 manifest，于是这条红从未被看见。

### 2.81.1 升版收敛为一条确定性动作

提供仓库内脚本（`cli/scripts/bump-version.mjs`），单次执行完成：

1. 读当前版本（不接受版本字面量以外的输入歧义），计算目标版本；
2. 一次写全部 8 处身份载体 + `LOCAL_RELEASE_CANDIDATE_VERSION` / `LOCAL_RELEASE_ROLLBACK_VERSION`；
3. **调用既有生成器重算 `cli/asset-manifest.json`**——派生值由生成器产出，不由人手写；
4. 输出逐项变更清单（文件 → 旧值 → 新值）供复核；
5. 幂等：对已是目标版本的仓库重复执行，结果字节不变。

**`asset-manifest.json` 自此只由生成器写**，任何手改都是违规路径。

### 2.81.2 守卫：manifest 自洽性必须有独立失败信号

新增元测试断言 `cli/asset-manifest.json` 的 `payloadHash` 等于其 payload 现算值。它的价值不在「发现 hash 错了」——下游 sync 路径本来就会红——而在**诊断形态**：一条点名字段的失败，取代 12 个文件 72 条连锁红。

这与 §2.78「判据单点化」同理：失败点越靠近根因，修复越不依赖运气。

### 2.81.3 零回归边界

- `asset-manifest.json` 的 schema、字段与生成算法**不变**，只是写入者收敛为生成器；
- 既有 `prepack` 链路不变（它本就调用同一生成器）；
- 升版脚本是**仓库私有流程**，不进 `openlogos` 命令面（发布是本仓的事，不是用户项目的能力）。

## 2.82 表格首列读法统一容忍 manual 标记与首格可提取性前移

### 2.82.0 问题：同一首格三份宽严不一的读法，错误爆在无法自修的节点

下游项目实测缺陷（tools.top · runlogos 全自动驱动 · 2026-09-13）：smoke delta 按规格既有约定（S13 认可的首格形态）写 `SMOKE-core-14 [manual]`，merge 后进入 plan-slices 时 `openlogos slice plan` 报 `SLICE_PLAN_UNKNOWN_TEST_ID` 构造性拒绝——切片层的表格首列提取读法（`TABLE_TEST_ID_RE`）要求首格恰为裸 ID，带 manual 标记即整行不匹配，`owned_test_ids` 逐个被判「未在 spec_target 中定义」。此时 delta 已出该节点写权限范围、merge 门已过，执行 agent 有明确修复方案也无法动手——错误发生在**无法自修的节点**，且晚于本可拦截它的一切阶段。

根因是架构 §四十一.2 / §四十一.4 违例——同一产物（ID 表首格）存在多份宽严不一的读法：

| 读法所在 | 对首格 manual 标记的态度 |
|---|---|
| verify 单元格读法（`TABLE_CELL_ID_RE`） | 接受 `ID [manual]` / `ID [manual/<平台>]`（S13 不变量 1） |
| 切片/提取层表格首列读法（`TABLE_TEST_ID_RE`） | 要求首格恰为裸 ID，带标记整行不匹配（静默跳过） |
| `lint-specs` 首格判定（锚定读法 `isTestId`） | 同样不容忍标记，且扫描不递归、`smoke/` 整体漏扫 |

### 2.82.1 首格唯一语义与实现单点

「ID 表首格 = 裸 ID + 可选 manual 标记（`[manual]` / `[manual/<平台>]`，大小写不敏感）」确立为表格首列读法的唯一语义，实现收敛到测试 ID 语法权威（`test-id.ts`）单点，复用既有 `MANUAL_MARKER_RE`：

- 表格首列提取读法**容忍并剥离** manual 标记，提取结果恒为**裸 ID**；
- **语义变更集的定义解析入口同步统一（关键消费方）**：`SPEC_MERGED.test_change_set` 由结构化定义扫描（`scanTestDefinitionCandidates`）生成——该入口的首格合同随 §2.37.3 修订为「裸 ID + 可选 manual 标记，裸 ID 为身份、标记属定义语义」。切片归属集合 C 来自该变更集而非 delta 重新推断（§2.37.1），漏掉此入口则 manual ID 不进 `changed_test_ids`、归属对账在写入侧仍报「owned_test_ids 含非本提案变更 ID」——统一必须覆盖到这里才能兑现主目标；**不得通过放宽结构化 ID 字段或伪造变更集绕过**；
- `extractTableTestIds` 的其余消费（`extractChangedTestIds` / `extractDefinedVerificationIds` / 切片清单 `spec_target` 校验）随之统一到同一首格解析；
- **统一的是解析层，不是输出集合**：各消费方在裸 ID 之上仍按既有规则筛选资格——`extractDefinedVerificationIds` 与 verify 的 defined/`eligible_test_ids` 派生仍经同源 manual 判定排除 manual 行、恒排除 SMOKE（§2.82.4）；
- `lint-specs` 首格判定同步容忍标记，不再对合法 manual 行误报 `invalid_test_id`（§2.70.1）；
- **非法首格照常拒绝**：散文首格、占位尾段（黑名单）、通配等既有被拒形态零放宽。

修复后 `SMOKE-core-XX [manual]` 形态的规格无需任何改写即可通过 `slice plan`——含真实合并生成变更集、启用切片验证（多切片）后的归属对账（`O = C`）全链路，本类停点从此不发生。

### 2.82.2 change-lint 首格可提取性前移检查（归入 L4 delta 形态族）

对 `deltas/test/**` 的 `.md` delta，其 ADDED / MODIFIED 块内**测试 ID 表数据行**的首格若既非「裸 ID + 可选 manual 标记」形态（即表格首列读法提取不出合法裸 ID）→ 违规码 `delta_test_table_id_unextractable`（进 violations，exit 2），message 点名文件、行号与首格原文。

- **归入 L4（delta 形态类）**：与段标记 / 模板骨架检查同族——都是「delta 形态是否合法」；违规码进入 change-lint 闭合码表（注册表单点，闭合断言以权威码表为源）。
- **判据同源**：与表格首列提取读法共用同一单点实现，不新建第二份正则。
- **识别口径**：复用既有结构化 ID 表识别规则——首列表头为 `ID`、`用例 ID`、`用例ID`（及其既有大小写/空白语义，对齐 proposal-lifecycle 结构化提取口径）的表格数据行均参与判定，**不得缩小扫描集合**（否则既有规格常用的 `用例 ID` 表头形态会整表绕过前移检查）；散文、非 ID 表、代码围栏内引用不参与。
- **价值（错误前移到可自修节点）**：write-delta 节点下 delta 文件在 agent 写权限范围内、change-lint 在其命令白名单内——同类形态问题在该节点暴露即由 agent 自行修正闭环，不产生停点、不需要人。

### 2.82.3 一致性锁补盲区（行级扩展）

原一致性锚（UT-S35-131）只断言「被提取出的首列 ID 都被权威语法接纳」——对不匹配的行提取端**静默跳过**，带 manual 标记的行根本不进入被断言的集合，漂移不触发回归锁。扩展为：已合并测试规格中**每一个 ID 表数据行**都必须能被表格首列读法提取出被权威语法接纳的裸 ID；**静默跳过即失败**，断言失败信息点名文件、行号与首格原文。消除「提取不到的行不进断言集合」的漂移通道。

行级断言的语料与枚举口径（缺一即退化为摆设）：

- **语料 = 真实已合并规格**：递归读取实际 `logos/resources/test/**`（含 `smoke/` 子目录），不得以隔离夹具替代——只跑隔离样本无法对日后新增的真实规格形态报警；隔离夹具仅作为断言实现自身的正反例。
- **枚举独立于提取结果**：数据行的枚举判据（结构化 ID 表的表头识别 + 数据行定位）必须独立于「该行 ID 是否提取成功」，先枚举、再逐行调用权威读法判定——否则又回到「提取不出的行不进集合」的同一盲区。

### 2.82.4 不变式：verify 的 manual 排除语义逐字不变

提取容忍标记 ≠ 改变 manual 判据。verify 层「manual 行排除出 defined/executed」的判据单一事实源与判定结果**逐字不变**（UT-S13-70/72 既有锁不动）；SMOKE 仍不进 verify 可选集。manual 判据仍只认首格标记（S13 不变量 1），本节零触碰。

该不变式对**切片模式同样成立**：`extractDefinedVerificationIds` 在统一提取之上必须继续经同源 manual 判定排除 manual 行（仅过滤 smoke 目录与非 UT/ST 前缀不够——放宽共享提取而不加 manual 过滤，会把带标记 UT/ST 送进切片的 `eligible_test_ids`，`mode=slice-checkpoint` / `final` 下 verify 直接以该集合为 defined，人工用例变成 uncovered 或被入账接纳）。§2.37.2 的 `D`（全部非 manual 测试 ID）定义不变；manual 结果入账仍被拒绝（`manual_test_result_id`）。

### 2.82.5 追溯

- 来源变更：fix-table-test-id-manual-marker（下游 tools.top 实测缺陷，2026-09-13）。
- 场景：S35「表格首列 manual 标记统一读法与首格可提取性前移」。
- 功能规格关联：§2.51.7（读法权威）、§2.37.3（语义变更集首格合同）、§2.70.1（lint-specs）。
- 测试：UT-S35-142～UT-S35-147、ST-S35-28。
- 代码（以合并后规格为准）：`cli/src/lib/test-id.ts`、`cli/src/lib/test-change-set.ts`、`cli/src/lib/test-slice-manifest.ts`、`cli/src/commands/verify.ts`（defined/eligible 派生的 manual 过滤边界）、`cli/src/commands/lint-specs.ts`、`cli/src/commands/change-lint.ts`。

## 2.83 UI 声明段判定源统一与缺段降门

### 2.83.0 问题：同一判定的两个事实源 + 拦截时点错位

「项目是否 GUI」此前存在两个事实源：change-lint L7 按 `logos-project.yaml` 的 `product_type ∈ {web,desktop,mobile}` 激活并要求声明段在场（缺段 `ui_declaration_missing` fail-closed 拒绝 merge）；而 producer（change-writer agent）按变更语义与 `tech_stack` 观感自由裁量——desktop 项目里语义偏 CLI 的提案被判「非 GUI」，整篇重写 `proposal.md` 时把脚手架已生成的声明段删掉。两源必然漂移，且 merge 是 producer 已出环的节点：20260914 全自动 run 实测确定性硬停等人（重驱复撞、需人工补段），停点零信息增量——被拦提案的声明段若在场，其值必然是 `ui_impact: false`。

拦截时点亦无收益：缺段拦截的真实保护对象是「GUI 变更漏做原型确认」，但原型渲染确认发生在 **plan-exit**（§2.26.4 proposal-ui-ux-first 合同），merge 时点拦截为时已晚、拦下也无法追溯补渲染；而 `parseUiUxDeclaration` 本就定义「缺段 → `ui_impact:false` 安全默认」（消费侧语义早已收敛），缺段阻断保护不了任何下游判定。

### 2.83.1 强度分级：缺段降为警告 + 派生安全默认

| 形态 | 码 | 调整后强度 |
|---|---|---|
| 声明段缺失 | `ui_declaration_missing` | **警告**——出现在 `warnings`（含 `code` / `message` / `fix_hint`，fix_hint 指引补回脚手架声明段），不计入 violations、不影响退出码、**不进入 merge 准入违规集合** |
| 段在场但 fenced YAML 缺失 / 损坏 / 非对象 | `ui_declaration_unparsable` | **保持违规**（fail-closed，诊断逐字不变） |
| `ui_impact` 非布尔 | `ui_impact_not_boolean` | **保持违规**（fail-closed，诊断逐字不变） |

- **派生安全默认**：缺段时消费侧派生 `ui_impact:false`，与 §2.26.2 既有「缺段安全默认」口径合流；`ui_impact:true` 的逐页对账仅在声明结构合法且值为 `true` 时进行，判据逐字不变。
- **warnings 通道复用既有契约**：`--format json` 走 `data.warnings[]`（`spec/cli-json-output.md` §3.15 语义——非空才出现、为空整字段省略、不进 `ChangeLintViolationCode` 闭合枚举的失败性语义、与 `pass` / exit code 正交），无缺段项目输出零漂移。
- **merge 准入只看 violations**：S09 已冻结「准入判据 = change-lint 完整结论」，violations 集合不因 warning 变化——仅缺段警告的提案 merge 照常放行。先例：§2.73（L8 条目守恒降级为警告）、SQL 校验降级留痕 warnings 通道（§2.52.7）。

### 2.83.2 为什么缺段可降而「在场但写坏」不可降

- **缺段**：拦截无收益（保护对象在 plan-exit、消费语义已收敛为安全默认，见 §2.83.0），阻断的全部产出是无人值守链路的硬停。降为警告后即便未来某个 agent 再犯删段，流程也只警告放行而非硬停。
- **在场但写坏**（fenced YAML 缺失 / 损坏 / 非对象、`ui_impact` 非布尔）：这是**真歧义**——写了但机器读不出意图，安全默认无从谈起；且脚手架已提供合法骨架，写坏必有因。fail-closed 逐字保留。

### 2.83.3 producer 侧判定源统一（矛盾源头消除，主刀）

change-writer 的 GUI 判定**唯一依据 = `logos-project.yaml` 的 `product_type`**，与 L7 同源（模块归属经同一 proposal-context resolver 语义）；agent 不得按提案语义、变更内容或 `tech_stack` 观感自由裁量项目类型；GUI 模块**严禁删除**脚手架生成的「UI/UX 变更声明」段（本次不动界面就保留段并如实写 `ui_impact: false`）。规则落 `skills/change-writer/SKILL.md` §Step 6 补充二 ①（本提案同批修订，「判错代价可控」句删除）。本节的降门是纵深防线：**规则是不删段，降门只是删了之后的兜底**。

### 2.83.4 零回归边界（不变式）

| 保持不变 |
|---|
| `ui_impact` 权威意图源（单一事实源）合同（§2.26.2） |
| `ui_impact:true` 逐页对账（声明清单 basename 集合 == 产出文件 basename 集合）与 `design_system_mode` 判据（§2.26.7）逐字不变 |
| 非 GUI 项目 L7 不激活（零输出、零警告） |
| `module_unresolved` fail-closed（exit 1，不得静默按非 GUI 跳过） |
| proposal-ui-ux-first 的 plan-exit 原型渲染确认合同（§2.26.4～§2.26.9）零改动 |
| L1–L6、L8、L9 判据与强度零改动 |

### 2.83.5 追溯

- 来源变更：fix-ui-declaration-source-skew-and-missing-degate（openlogos 仓自身 · runlogos 全自动驱动实测事故，2026-09-14；audit run `drv-mu0svxrh-64i2`，blocked `merge-failed`）。
- 场景：S35「L7 缺段警告化与 warning 输出通道」。
- 先例：§2.73（L8 条目守恒降级为警告）、§2.52.7（SQL 校验降级留痕的 warnings 通道）、lite-cut3a「阻断门改警告 / 文档」。
- 测试：UT-S35-148～UT-S35-152、ST-S35-29。
- 代码（以合并后规格为准）：`cli/src/lib/ui-first.ts`（`analyzeUiDeclarationStructure` 消费侧分级）、`cli/src/lib/change-lint.ts`（L7 违规 / 警告通道）、`cli/src/commands/change-lint.ts` 与 merge 准入消费点。

## 2.84 行级形态判据同源前移与 merge 内部错误稳定失败语义

### 2.84.0 问题：被宣告「不参与任何门」的判据，在 merge 内部构成无预检硬门

本仓实测缺陷（RunLogos · 全自动 driver · 2026-09-14 · 安装态 0.15.8）：提案 `fix-panel-refresh-identity-shared-mounting` 两轮评审 PASS、spec-exit 门自动通过，driver 执行 `openlogos merge` 退 1 硬停（audit run `drv-mu1d875x-7ooq`，blocked `merge-failed` / `exit-nonzero`）。真病灶是 delta 文件 `deltas/test/S10-test-cases.md` 的 UT-S10-187 行少写一个 `|`（该行 5 格 ≠ 表头 6 格）。

`openlogos change-lint --slug <slug>` 报 **PASS（10/10）**，而 merge 的合规预检就是同一个 `runChangeLint`——预检说没问题，merge 却在 `buildTestChangeSet` 阶段抛 `test-change-set-ambiguous-table`。判据分裂是结构性的：

| 实现 | 作用对象 | 判定集合 | 是否入门 |
|---|---|---|---|
| `table_column_mismatch`（`lint-specs`） | 已合并基线 `logos/resources/test/**` | **全部表格**的全部数据行 | §2.70.1 明文「不参与任何门」 |
| L4 首格可提取性（`findUnextractableTestTableRows`） | delta 的 ID 表数据行 | 只校验**首格**，不校验列数 | 入门（change-lint / merge 预检） |
| `test-change-set-ambiguous-table` | **合并后态** | 首格为合法测试 ID 的数据行，列数须等于表头 | 事实上的硬门，但**无预检对应物** |

同一语义（行级列数一致）三处实现、宽严不一。被宣告「不参与任何门」的判据，实际上在 merge 内部构成一道**没有预检、没有诊断、没有前移**的硬门——违反 S35 不变量 3（语法唯一、读法具名）与不变量 5（门禁可满足性），属架构 §四十一.4 违例。

尤其刺眼的是：L4 的 `findUnextractableTestTableRows` 逐行遍历的正是同一批 ID 表数据行，且**已经算出了 `headers.length`**，却只校验首格、不校验列数——与 §2.82 修的是同一张表、同一个函数、同一类「下游门比上游预检严」，只差一列之遥。§2.82.0 已把这类形态的代价写清楚：「错误爆在无法自修的节点」。本节修的是同族的另一半。

同批暴露的第二、三层缺陷：

- **失败裸抛**：`TestChangeSetBuildError extends Error` 而非 `MergeDirectError`，`runDirectMerge` 的 catch 只映射 `MergeDirectError`、其余一律 `throw e`。该错误逃到进程顶层，输出 Node 未捕获异常堆栈——既无 `Error: merge 失败（<code>）` 稳定前缀，也无「保持合并前字节」与 `git checkout logos/resources/` 回滚点，§2.69.1 明文失败语义对 test-change-set 整族**当前不成立**，且形态上对任何未来新增的非 `MergeDirectError` 内部错误同样不成立（**默认放行裸抛**，而非默认兜底）。
- **诊断不可归因**：错误消息给的是 `logos/resources/test/S10-test-cases.md:771`——**合并后态**行号，而该文件在磁盘上只有 741 行。人与 agent 都无法定位：既不知道是后态行号，也不知道对应哪个 delta 文件的哪一行。违反 S35「诊断可归因要求」。

事实澄清（非缺陷）：抛点位于准备阶段、`applyBaselineClosureBatch` 之前，故**零残留**——主文档保持合并前字节、未写 `SPEC_MERGED`。原子性本身没破，破的是失败**语义的可读性**。

### 2.84.1 行级形态判据的唯一语义与实现单点

「**ID 表数据行的列数须等于表头列数**」确立为行级形态判据的唯一语义，实现收敛到共享单点，三处消费方**同源派生，不留第二份判据**：

| 消费方 | 作用对象 | 派生方式 | 强度 |
|---|---|---|---|
| `change-lint` L4 族 | delta 的 ID 表数据行（write-delta 节点） | 调用同一判据，**扫描集合与后态对齐** | 违规（exit 2），入 merge 准入 |
| `test-change-set` | 合并后态的 ID 表数据行 | 判据基准（口径逐字不变） | fail-closed（后态守门） |
| `lint-specs` | 已合并基线 `logos/resources/test/**` | 调用同一判据 | 只读诊断，§2.70.1 不参与任何门 |

**单点覆盖「判据 + 前移侧扫描集合」，不只覆盖最后那次整数比较**（delta-r1 F1）。把整数比较抽成共享纯函数而让两侧各自决定「哪些行进入比较」，等于把分裂从判据挪到集合——未进入比较的行照样在后态被拒，前移承诺落空。因此：

- **前移侧（`change-lint`）的表格与数据行枚举以后态 `scanTestDefinitionCandidates` 为准逐项对齐**，三处对齐点缺一不可：

  | 对齐项 | 后态既有口径（基准） | 前移侧此前口径（盲点） |
  |---|---|---|
  | 表格识别 | 表头行 + 分隔行；表头列数 == 分隔列数、列数 ≥ 2、无空表头格；**不限表头措辞** | 额外要求表头首格匹配 `TEST_ID_HEADER_RE`——表头为「编号 / 操作 / 断言」一类的表整表绕过 |
  | 数据行边界 | 自分隔行下一行起，至**空行或掩码行**为止 | 至**不含管道符的行**为止——数据行只剩一个裸 ID 时提前收束、该行漏扫 |
  | 行身份 | 首格剥离 manual 标记后为合法测试 ID 的行 | 同（此项本已一致） |

- **集合只扩大、不新拒**：前移侧扩大的部分**恰为此前已被后态拒绝的形态**——不新增任何「后态接纳而预检拒绝」的组合，既有被接纳的 delta 形态零收紧（净效果仍是同一形态更早被拒、错误更可读）。
- **§2.82.2 首格可提取性检查的适用集合逐字不变**：它继续只作用于 `TEST_ID_HEADER_RE` 表头族。**两个检查在 L4 内使用不同集合是刻意的**——首格检查若随之扩大，会把后态接纳的散文表首格新判为违规（新拒后态接纳的形态，违反上一条）。
- **`lint-specs` 定位逐字不变**：继续覆盖已合并基线的**全部表格**（不收窄为 ID 表，否则是零回归破坏），强度仍为只读诊断。
- **判据函数为纯函数**：入参为表头单元格数与数据行单元格数（或等价的行切片），无 IO、无路径语义，故三处可零代价共享；前移侧的枚举同样由与后态共享的具名扫描实现派生，不另写一份遍历。

### 2.84.2 change-lint 行级列数一致前移检查（归入 L4 delta 形态族）

对 `deltas/test/**` 的 `.md` delta，其 ADDED / MODIFIED 块内的**测试定义表**（按 §2.84.1 与后态对齐的枚举口径识别），新增两条 L4 违规——二者合起来覆盖后态 `test-change-set-ambiguous-table` 的**全部触发形态**：

| 违规码 | 触发形态 | 对应后态抛点 |
|---|---|---|
| `delta_test_table_column_mismatch` | 首格剥离 manual 标记后为合法测试 ID 的数据行，其列数 ≠ 表头列数 | 数据行列数不一致 |
| `delta_test_table_duplicate_header` | 表格的表头单元格去重后数量 < 表头列数（表头重复） | 表头重复 |

- **为什么两条一起前移**：后态**同一个错误码**由这两个形态触发。若只前移列数一侧，一致性锁就只能定义在「列数子族」上——而「哪些形态属于列数子族」本身又成了一份需要人工维护的第二判据，正是本节要消除的分裂形态。按**错误码**定义锁边界，可穷举、无模糊地带（delta-r1 F1）。
- **归入 L4（delta 形态类）**：与段标记 / 模板骨架 / §2.82.2 首格可提取性同族——都是「delta 形态是否合法」；两个违规码进入 change-lint 闭合码表（注册表单点，闭合断言以权威码表为源），不新增独立命令、不新增 L 层。
- **message 可归因**：`delta_test_table_column_mismatch` 点名 **delta 文件路径**、**delta 内行号**、**表头列数**与**本行列数**，并附首格 ID；`delta_test_table_duplicate_header` 点名 delta 文件路径、**表头行的 delta 内行号**与重复出现的表头文本——足以直接定位到要改的那一处。
- **与首格检查的关系**：三检查同族但正交——首格非法走 `delta_test_table_id_unextractable`（§2.82.2，适用集合逐字不变），首格合法而列数不一致走 `delta_test_table_column_mismatch`，表头重复走 `delta_test_table_duplicate_header`。**同一行不重复报列数码与首格码**（首格非法时该行不再判列数，因其根本不构成 ID 行）；表头重复与行级列数可同表并存，各自点名各自的行。
- **对目标既有欠债按 §2.86 继承判定过滤**（fix-inherited-test-debt-merge-block）：`delta_test_table_column_mismatch` 对有前态的目标，以与 merge 同一合成器求得的后态调用 §2.86.3 的同一继承判定——delta 中列数不一致行的三元组在后态被判原样继承（含 MODIFIED 整节替换原样携带的欠债行）则不报，超出前态次数的同字节副本与任何新增或改动的列数不一致行照报；错误码、message、delta 内行号定位与 fix_hint 不变，CREATE 目标（无前态）行为不变。**阶段边界**：本检查因依赖合并前态，复用 `hasSpecCompleteMarker` 完成标记闸——`SPEC_MERGED` 在场时不重放、不回退到旧的只扫 delta 片段的严格扫描（§2.86.3，delta-r1 F1）。`delta_test_table_duplicate_header` 不在宽容范围、不依赖前态，逐字不变（含阶段行为）。
- **价值（错误前移到可自修节点）**：write-delta 节点下 delta 文件在 agent 写权限范围内、`change-lint` 在其命令白名单内——本类形态在该节点暴露即由 agent 当场修正闭环，**不产生停点、不需要人**。此前它要烧掉一整轮全自动 run 才停在 merge，且停在 agent 已出写权限范围的节点。

### 2.84.3 merge 失败出口改为默认兜底（绝不裸抛）

`runDirectMerge` 的失败出口由「**默认放行**未登记错误类」改为「**默认兜底**」：任何逃出 `mergeDirect` 的错误一律映射为稳定失败形态，不再存在「未登记的错误类 ⇒ 裸堆栈」这条通道。

稳定失败形态（四要素，缺一不可）：

| 要素 | 内容 |
|---|---|
| 稳定前缀与错误码 | `Error: merge 失败（<code>）：<message>` |
| 状态声明 | **按已确认阶段分档**，见下表——不是一句固定文案 |
| 后续动作指引 | 与状态档对应的核对 / 回滚指引 |
| 退出码 | 非零（`process.exit(1)`） |

**状态声明必须由结构化事实派生，不得无条件断言「零残留」（delta-r1 F2）。** 「所有抛点都在写入前或既有回滚路径上」这个前提**不成立**：`applyBaselineClosureBatch` 在 `journal.phase = 'committed'` 落盘后才调 `removePrivateArtifacts` 清理私有材料，该清理若失败，其 catch 内的恢复函数在**已无 journal** 的分支会再次尝试同一清理并二次抛出，成为逃出 `mergeDirect` 的普通内部错误——此时主文档已是**新字节**、`SPEC_MERGED`（它就在同一原子批内以 CREATE 落盘）**已在场**。对这种错误输出「保持合并前字节，未写 SPEC_MERGED」是与磁盘事实相反的断言，比裸堆栈更有害：它会把「已提交 + 清理残留」误导成「什么都没发生，改完重跑即可」，而按该指引重跑会撞上「`SPEC_MERGED` 已存在」的前置拒绝。

| 状态档 | 结构化判据（唯一事实源） | 状态声明与指引 |
|---|---|---|
| A · 未提交 | 失败发生在调用落盘原语**之前**（目标集解析、合成、`buildTestChangeSet` 等准备阶段） | `logos/resources/ 保持合并前字节，未写 SPEC_MERGED。` + `回滚点：git checkout logos/resources/；修正 delta 后重跑 openlogos merge <slug>。` |
| B · 已回滚 | 落盘原语返回 `ok:false` **且** `rolled_back === true` | 同 A 的字节声明，并注明「落盘中途失败、已整批回滚」 |
| C · 已提交或状态不可确认 | 落盘原语返回 `ok:false` 且 `rolled_back !== true`；**或**错误从原语内部直接逃出（含 `committed` 之后的清理失败） | **禁止**声明保持旧字节 / 未写 marker。如实报告：主文档可能已是合并后字节、`SPEC_MERGED` 可能已写入、提案目录下可能残留私有事务材料；指引 `git status` / `git diff logos/resources/` 核对实际状态，检查 `SPEC_MERGED` 是否在场，并保留原始诊断原文 |

- **默认档为 C（fail-safe）**：无法从结构化事实确定阶段时**默认报告不可确认**，而不是默认报告干净。兜底的是错误的**可读性**，不是对磁盘状态的乐观假设。
- **判据源只认结构化数据**：阶段由控制流位置与落盘原语的结构化返回（`ok` / `rolled_back`）判定，**禁止**从错误 message 文本反向推断状态——对齐 §2.69.2「流程判断使用结构化数据」与 `test-change-set` preflight 归因既有禁令。
- **同批订正既有硬编码断言**：`mergeDirect` 现有的 `MERGE_APPLY_FAILED` 无条件拼接「主文档已回滚至合并前字节」，在 `rolled_back === false` 时同样为假——改为按同一状态档派生，不保留第二处硬编码结论。
- **错误码位不降级**：`MergeDirectError` 与 `TestChangeSetBuildError` 的 `code` 字段**原样进入**错误码位（后者如 `test-change-set-ambiguous-table`）；既无 `code` 字段的未知错误类使用稳定兜底码，并附原始 `message` 与错误类名，诊断信息不丢。
- **这是补齐而非新增语义**：§2.69.1 早已明文「任一步失败即整批回滚……错误信息附 `git checkout logos/resources/` 作为回滚点提示」。本节让该合同对**整个 merge 出口**成立，而非只对已登记的一个错误类成立；同时把该合同中「整批回滚」这一**事实前提**从隐含假设改为**逐次确认**。
- **不改落盘原语行为**：本节不重做原子落盘机制——`applyBaselineClosureBatch` 的准备、提交、回滚与清理时序逐行不变；改的只是失败出口**如何描述已经发生的事**，不得把未知或已提交状态包装成已确认零残留。
- **不吞诊断**：兜底映射后进程以非零码退出，stderr 承载全部可归因信息——CLI 的 stderr 是下游自动化唯一可得的病灶来源，裸堆栈 + 无错误码 = 下游零诊断。

#### 增量修正路径的状态声明（verify-smoke-guard-fixes-0-15-20）

上表三档的声明与指引是按**首次合并**措辞的（「保持合并前字节，未写 SPEC_MERGED」「回滚点：git checkout logos/resources/」）。增量修正（§2.69.4）发生在 `SPEC_MERGED` 已在场、合并后规格通常已提交之后，套用首次合并文案会给出错误且危险的指引：此时规格是上次合并后的样子，照着执行 `git checkout logos/resources/` 会丢掉所有未提交的规格改动，在主文档漂移被拒的场景下正好抹掉需要人工核对的那份修改（决策 C05）。

失败报告据「本次是增量修正」这一结构化事实（由修正路径在抛出前附于错误对象，不从 message 文本或磁盘 marker 反推）改用修正专用文案。**分档判据与上表完全相同**（阶段戳 + 落盘原语 `rolled_back`），只换措辞：

| 状态档 | 结构化判据 | 修正路径的状态声明与指引 |
|---|---|---|
| A · 未进入修正写入 | `prepare` 阶段：拒绝边界 `MERGE_AMEND_*`、合成 / 准入 / `buildTestChangeSet` 失败、清除验收标记阶段失败且已按备份恢复 | 「未进入修正写入，已合并的规格与 `SPEC_MERGED` 保持本次修正前的状态。」+ 按错误码的核对指引（如漂移：人工核对点名文件后另立新提案；基线缺失：另立新提案） |
| B · 已确认整批回滚 | 落盘原语返回 `ok:false` **且** `rolled_back === true` | 「修正落盘失败，已确认整批回滚，规格恢复为修正前状态，`SPEC_MERGED` 原记录保留。」+ 如实说明被清除的验收 / 交付标记已按备份恢复，或点名恢复失败的标记并提示重新 verify |
| C · 可能已提交或不可确认 | `rolled_back !== true`，或错误自原语内部逃出（含 journal 已 committed 后清理失败） | 「可能已提交本次修正或状态不可确认：主文档可能已是修正后字节，`SPEC_MERGED` 可能已改写（含新的 delta 摘要与修正记录），被清除的验收 / 交付标记未恢复，须重新 verify。」+ 要求先以 `git status`、`git diff logos/resources/` 与 `SPEC_MERGED` 的 `amendments` 核对，再决定是否重跑；保留恢复材料 |

- **档 C 禁止确定性断言**：不得出现「已合并状态未变」「未执行修正」「已恢复修正前状态」「保持合并前字节」之类与磁盘可能相反的表述。
- **任何修正路径都不再附 `git checkout logos/resources/`**：包括错误 message 末尾的回滚点提示与状态声明后的指引。
- **原始诊断不降级**：稳定前缀 `Error: merge 失败（<code>）：<message>`、错误码位（含 `MERGE_AMEND_*`）、非零退出与 `--format json` 的错误 envelope 保持；修正专用文案只替换状态声明与后续动作指引。
- **首次合并的文案逐字不变**（上表三档）。

### 2.84.4 诊断可归因：后态行号口径标注与 delta 侧归属

- **口径标注**：`test-change-set` 族错误消息中的行号标注为**合并后态**行号（如 `logos/resources/test/core-S10-test-cases.md:771（合并后态行号）`），消除「照着磁盘文件找不到该行」的误导——该文件磁盘上只有 741 行。
- **delta 侧归属**：merge 层在兜底映射时补出 delta 侧归属——点名**产生该行的 delta 文件与其 delta 内行号**。归属由合并前已知的 delta → canonical target 映射与该 delta 的行级扫描得出；**归属无法确定时不得伪造**，降级为「仅后态行号 + 已标注口径」并显式说明未能归因，不得静默省略。
- **可归因优先级**：有 delta 侧归属时以 delta 侧为主诊断（那是可自修的实体），后态行号作为佐证并列输出。

### 2.84.5 一致性锁（防再分裂）

新增元测试断言：**凡 `test-change-set` 会以 `test-change-set-ambiguous-table` 或 `test-change-set-duplicate-id` 在合并后态拒绝的 delta 形态，`change-lint` 必先报出对应违规**。

**锁的后态拒绝集合限定为本提案引入或改动的歧义 / 重复**（§2.86，fix-inherited-test-debt-merge-block）：目标文件中原样继承的既有欠债（按 §2.86.1 计次预算判定的列数不一致行、多重集相等的重复 ID）两侧均放行——后态不拒、预检不报；本提案引入或改动的欠债两侧均拒绝。两侧调用同一继承判定，锁的「两侧结论逐夹具一致」在新边界上照常成立。**唯一已知例外**：目标既有表头重复 + 纯 ADDED（§2.86.1 已知残差）——预检不报而后态拒绝；该形态不纳入双向比对夹具集合、单列为残差回归臂（断言后态仍拒绝），不得借此放宽锁的其余部分。

- **锁的边界按错误码定义（可穷举）**：覆盖 `test-change-set-ambiguous-table` 的**全部**触发形态——数据行列数不一致、表头重复，对应前移侧 `delta_test_table_column_mismatch` 与 `delta_test_table_duplicate_header`（§2.84.2）；以及 `test-change-set-duplicate-id` 的**全部**触发形态——单目标内重复、触及目标间重复，对应前移侧 `delta_test_id_duplicate`（§2.85，lint-modified-sibling-section-collision 扩入）。按码定义而非按「形态族」描述，边界无模糊地带。
- **明确不在锁内（有正当理由，非遗漏）**：`test-change-set-target-duplicate` / `-overlap` 属目标集合层面的身份类判定，不由单个 delta 的后态决定。`test-change-set-duplicate-id` 此前亦以「需合并后态全局视角、在单个 delta 片段上不可判定」为由排除——该理由已被 §2.85 证伪：lint 侧对**同一目标集合**以同一合成器可求得与 merge 逐字相同的后态，判据同源调用即可判定，不存在假阳性来源。
- **双向比对**：合成夹具集合对每个形态同时构造 delta 形态与其合并后态，一侧喂 `change-lint`、一侧喂 `buildTestChangeSet`，断言两侧结论逐夹具一致；**任一侧单独收紧即失败**。夹具须含 §2.84.1 三处对齐点各自的反例（非 `TEST_ID_HEADER_RE` 表头、数据行不含管道符导致提前收束、表头重复），以及 §2.85 的两类 duplicate-id 形态（单目标内：整篇吞并兄弟章节、同一目标两章节各自新增同 ID、新增 ID 与保留章节既有 ID 重复；触及目标间：两个 test delta 各自新增同 ID、章节 CREATE 目标与 MODIFY 目标同 ID、**Markdown 整文件 CREATE 的 payload 内自身重复**、**整文件 CREATE 与章节 MODIFY 跨目标重复**）和 §2.85.4 的合法下沉反例（必须两侧均通过），以及 §2.86 的继承形态——**两侧均通过**：目标既有列数不一致行 + 纯 ADDED、目标既有重复 ID + 纯 ADDED、同表 MODIFIED 只改合法行并原样携带欠债行（整节替换携带）、前态多份相同欠债数量不变或减少；**两侧均拒绝**：改动欠债行本身、新增同字节副本使次数超出前态、新增与既有 ID 重复、改动既有重复 ID 中的一条。
- **落点**：这是 S35 不变量 5（门禁可满足性）在**表级 / 行级形态族与后态 ID 身份族**上的具体落点——不再允许出现「预检全绿而 merge 必炸」的组合。
- **不得放宽断言本身**：发现漂移时的修复方向是把两侧判据与枚举口径重新收敛到单点，**不得**收窄对本提案引入或改动内容的扫描、也不得削弱锁来消红。§2.86 对原样继承欠债的宽容不是收窄：它由唯一继承判定定义、两侧共用，且被判原样继承的内容在前态本就被同口径跳过或照收。

### 2.84.6 非目标与零回归边界

**明确非目标：不放宽 `test-change-set` 对本提案引入或改动内容的后态判据。** 不把本提案写入的列数不一致行降级为「告警跳行」——跳行会让该行的测试 ID 静默掉出 `changed_test_ids`，下游切片归属对账将误报「owned_test_ids 含非本提案变更 ID」，与 §2.82.0 记载的事故同族。正确处置是**把错误前移到可自修节点**，而不是放宽后态。

**边界订正（§2.86，fix-inherited-test-debt-merge-block）**：目标文件中**原样继承**的既有欠债不属本条非目标——该行在前态本就被 `allowAmbiguousRows` 同口径跳过、从未进入 before 映射，后态同样跳过不会让任何 ID 掉出 `changed_test_ids`（§2.86.2）。判定由 §2.86 唯一继承判定承担，计次预算保证新增同字节副本不能借用既有豁免。

| 保持不变 |
|---|
| `test-change-set` 后态判据对本提案引入或改动内容的强度、扫描口径与拒绝形态（fail-closed，逐字不变）；`allowAmbiguousRows` 等既有历史基线兼容开关语义零改动。前移侧向后态**对齐**，不反向改动后态；对原样继承欠债的宽容见 §2.86，由唯一继承判定两侧共用 |
| `SPEC_MERGED.test_change_set` 的 schema 与内容口径逐字不变；`verify` / `change-lint` / `test-slice-manifest` 三处消费行为零改动（§2.69.2） |
| `lint-specs` 的扫描集合（全部表格、递归含 `smoke/`）、`table_column_mismatch` 的诊断文案与「不参与任何门」定位（§2.70.1） |
| §2.82.1 首格唯一语义、§2.82.2 首格可提取性前移检查**及其适用集合**（`TEST_ID_HEADER_RE` 表头族，不随列数检查扩大）、§2.82.4 verify 的 manual 排除语义 |
| `applyBaselineClosureBatch` 的准备 / 提交 / 回滚 / 清理时序逐行不变——本节不重做原子落盘机制，只改失败出口如何**描述**已发生的事（§2.84.3） |
| merge 成功路径零漂移：stdout、`SPEC_MERGED` 内容与 `--format json` 契约逐字节不变 |
| 既有被接纳的 delta 形态零收紧：前移侧集合只**扩大**，扩大部分恰为此前已被后态拒绝的形态；不新增任何「后态接纳而预检拒绝」的组合 |

### 2.84.7 追溯

- 来源变更：fix-merge-preflight-parity-and-bare-throw（RunLogos 全自动 driver 实测事故，2026-09-14；audit run `drv-mu1d875x-7ooq`，blocked `merge-failed`）。
- 场景：S35「行级形态判据前移与预检-门一致性锁」、S09「merge 内部错误的稳定失败语义」。
- 功能规格关联：§2.82（同族前一半：首格读法统一与前移）、§2.69.1（失败语义合同）、§2.70.1（lint-specs 定位）、§2.51（merge 合规判定单点与门禁可满足性）、§2.37.1～§2.37.3（变更集与切片归属）。
- 先例：§2.82.2（判据前移到 write-delta 节点）、§2.78（写入侧 fail-closed 与判据单点化）。
- 测试：UT-S35-153～UT-S35-158、ST-S35-30；UT-S09-351～UT-S09-354、ST-S09-145。
- 代码（以合并后规格为准）：`cli/src/lib/change-lint.ts`（L4 行级列数检查与闭合码表）、`cli/src/lib/test-change-set.ts`（后态判据同源派生与行号口径标注）、`cli/src/commands/merge.ts`（`runDirectMerge` 默认兜底映射、状态档派生与 delta 侧归属）、`cli/src/lib/merge-direct.ts`（`MERGE_APPLY_FAILED` 硬编码状态断言订正）、`cli/src/lib/baseline-apply.ts`（仅结构化返回的阶段事实读取，时序不改）、`cli/src/commands/change-lint.ts`（新码的 L 层映射）、`cli/src/commands/lint-specs.ts`（列数判据同源派生）。
- 发布：判据只在安装态对宿主生效，本提案归档后须另立 `release-0-15-9` 发版提案按 §2.81 升版（发布动作不在本提案内执行）。

## 2.85 后态测试 ID 重复判据的同源前移

### 2.85.0 问题：合法下沉 + 兄弟章节保留 = 后态 ID 必然重复，而 lint 零信号

本仓外部实测缺陷（RunLogos · 全自动 driver · 2026-10-02 · token-agent 项目 · 安装态 0.15.15；缺陷报告 `logos/resources/reference/BUGREPORT-merge-modified-sibling-section-collision-untriaged.md`）：提案 `model-import-native-rust` 评审第 3 轮 PASS、`spec-exit` 门自动放行，driver 执行 `openlogos merge` 在合成期抛 `test-change-set-duplicate-id：UT-S09-01` 退 1（audit run `drv-muqfnr6p-fola`，blocked `merge-failed`）。`change-lint` 此前 **PASS（10/10）**。

触发 delta 的形态：`deltas/test/core-S09-test-cases.md` 只有一个 `## MODIFIED — S09: 模型导入 — 测试用例` 块，正文把整份文档抄了一遍——正文内含 `## 一、单元测试用例` … `## 四、追溯` 四个与锚**同级**的标题，而 canonical 文档正是由这五个并列 H2 组成。写 delta 的 agent 把「S09 章节」理解成了「整份文档」。

合成器对该 delta 的每一步都是**正确的**：

| 步骤 | 合成器行为 | 依据 |
|---|---|---|
| 切块 | 只在 `## ADDED / MODIFIED / REMOVED / REMOVED-ITEMS / RENAMED` 控制行处切块，正文里的 `## 一、` 不结束块——整份 delta 是一个块 | `parseDeltaBlocks` |
| 定位 | 锚 `S09: …` 的替换范围 = 自该标题起到下一个 `level <= 2` 的标题止，即仅导言节 | `parseMarkdownHeadings` 的章节范围定义 |
| 下沉 | 正文最浅标题层级 2 不深于锚层级 2，整体下沉一级：`## 一、` → `### 一、`，`### 1.1` → `####` | `rebaseDeltaBodyHeadings`（相对子标题写法，有实现与测试支持） |
| 替换 | 导言节被「整份文档的降级副本」替换；原 `## 一、…## 四、` 原样保留 | MODIFIED 整节替换语义 |

于是合成后态里 42 个 UT/ST 用例各出现两次，`scanTestDefinitionCandidates` 扫到第二条 `UT-S09-01` 即 fail-closed。**错的是 delta，不是合成器**——「替换范围止于下一个同级标题」与「相对子标题下沉」都是被依赖的合法语义。

lint 侧为什么零信号：L8 守恒按锚章节范围对账，导言节本身无 ID，自然 PASS；L4 行级 / 表级形态只看 delta 自身的表格形状，每一行都合法；`ADDED` 锚唯一性只管 ADDED。整条前移链上没有任何判据看过「合成后态的 ID 集合」。这与 §2.84.0 记载的事故同族：**被宣告「需后态视角、不可前移」的判据，在 merge 内部构成一道没有预检的硬门**，且停在 agent 已出写权限范围的节点——S35 不变量 5「不允许存在 `change-lint` 全绿而 `merge` 必然失败的组合」被违反。

**标题形态不是判据（proposal r1 评审修正）**。本节初版拟以「MODIFIED 正文含与锚同级标题、且目标范围外存在同层级同名标题」为硬违规。评审以两个已运行反例证伪：① **跨父链同名**——锚 `模块甲 > 行为`（H3）正文含 `### 事件与最终态交互`，目标 `模块乙` 下恰有同名 H3，合成器正确生成 H4 子节、后态 ID 无重复；② **同父链同名但不同 ID**——目标含 `## 导言` 与 `## 单元测试`（定义 `UT-S09-01`），MODIFIED 导言正文合法新增 `## 单元测试` 相对子节（定义 `UT-S09-02`），合成器下沉为 `### 单元测试`，后态两 ID 唯一、merge 成功。二者与事故形态只差「新增 ID 是否与保留章节重复」——标题同名不等于内容误吞，更不等于后态 ID 重复。以标题形态为硬判据会新增「后态接受、预检拒绝」的组合，违反 §2.84.1「前移侧集合只扩大、扩大部分恰为后态已拒形态」。**真实失败只有一个：合成后态的测试 ID 重复。前移的必须是它本身。**

### 2.85.1 判据：lint 侧同输入、同合成器、同 `buildTestChangeSet`

`change-lint` 在 L4 对本提案触及的 **test 目标集合**重放 merge 的后态判据，结论必然与 merge 逐字一致：

| 要素 | 内容 | 同源依据 |
|---|---|---|
| 目标集合 | 本提案全部 `deltas/test/**` 的 `.md` delta 所映射的 canonical 目标——**章节路由**（MODIFY / CREATE）与**合法的 Markdown 整文件 CREATE** 均纳入；封装不合法的整文件 delta 归其自有判据（`non_markdown_delta_invalid`）、不纳入 | 与 `merge-direct` 送入 `buildTestChangeSet` 的集合同一口径（`category === 'test'` 或路径前缀 `logos/resources/test/`；merge 侧 Markdown 整文件经封装校验剥离后同样推入 tests，**整文件与章节目标互相查重**） |
| before | 目标存在 → 合并前字节；不存在 → `null` | 与 merge 逐字同 |
| after（章节路由） | `composeOpenLogosMarkdown(before ?? '', delta, exists ? 'MODIFY' : 'CREATE')` | 与 merge 同一合成器、同一 mode 判定（ADDED 锚唯一性前移已用此路径，§2.84.1 同源原则） |
| after（整文件 CREATE） | 以既有封装校验器 `validateAndStripNonMarkdownDelta` 剥离首行控制行后的 payload 为后态字节 | 与 merge 同一校验与剥离实现；整文件协议本身零改动 |
| 判据 | 对集合调用**同一** `buildTestChangeSet`（纯函数、无 IO），捕获其 `TestChangeSetBuildError` | 后态判据**零改动**，lint 只是多了一个调用方 |
| 认领 | `code === 'test-change-set-duplicate-id'` → 对涉事 delta 各报一条 `delta_test_id_duplicate`；其余码不认领（见 §2.85.3） | 「只认领自身失败」（ADDED 锚先例） |

- **按集合、不逐目标**：`test-change-set-duplicate-id` 有两种触发形态——单目标内重复（`scanTestDefinitionCandidates`）与**触及目标间**重复（`collectAfter`）。逐目标单独调用会漏掉后者，使一致性锁无法按码整族定义。
- **合成因他因失败的目标不纳入集合、归各自判据**：锚不可解析、RENAMED 形态非法等已由既有码报出，本判据对该目标跳过；集合中其余目标照常判定。
- **CREATE 目标纳入，整文件不从 ID 检查集合排除**：新建的 test 规格（章节 ADDED 或 Markdown 整文件 CREATE）与既有目标同 ID、或整文件 payload 内自身重复，同样会在 merge 后态被拒——整文件通道只校验封装、路径、类别与 payload 形态，**没有**内容层的 ID 判据；前移侧若按通道排除整文件，目标集合就小于 merge，锁按码整族的承诺落空。通道闸只作用于需要章节锚与 `hit` 的**诊断信号**（§2.85.3）。
- **不另写标题解析、不另造 ID 身份规则**：ID 身份、表格枚举、manual 标记剥离全部沿用 `test-change-set` 既有单点；本节不定义任何新的「什么算一个 ID」。

### 2.85.2 违规码登记与诊断契约

新增 L4 族违规码 `delta_test_id_duplicate`，按 §2.84.2 同一方式进入 `change-lint` 闭合码表（`CHANGE_LINT_VIOLATION_CODES` L4 组，与 `delta_test_table_column_mismatch` / `delta_test_table_duplicate_header` 并列）；不新增独立命令、不新增 L 层、不改检查项标识集合与总数。层归属由 `pushViolation` 当场登记（S35「违规层归属单点」），不从 code 反推。

**为什么是新码而非复用**：后态 ID 重复既不是锚定位失败（复用 `delta_section_anchor_unresolvable` 会让同一码横跨三种语义、fix_hint 无法稳定），也不是表级 / 行级形态（`delta_test_table_*` 三码各有精确触发形态，§2.84.5 的锁按码定边界）。runlogos 对 lint 违规码不做白名单（错误码原样保真进 `canonicalReason`），新码无下游契约风险。

**message 可归因**（四项缺一不可）：

| 项 | 内容 |
|---|---|
| 后态目标与行号 | canonical 目标路径 + 重复 ID 在后态中的两处行号，**标注「合并后态行号」**（§2.84.4 口径）；触及目标间重复则点名两个目标路径 |
| 重复 ID | 裸 ID（剥离 manual 标记后的身份） |
| delta 侧归属 | 该 ID 在涉事 delta 内的行号；delta 内多次出现时逐行列出，不臆造。**写入 message 文本**，不新增公开 JSON 字段——`violations[]` 的公开键集合（`code` / `path` / `message` / `fix_hint` + 可选 `flow_reason`）逐字不变，验收从 message 解析行号 |
| 诊断信号（可选项） | 涉事 delta 存在 MODIFIED 块、其正文含与锚**同父链同级同名**的标题时，追加：「疑似整篇改写吞并兄弟章节「X」——MODIFIED 的替换范围止于下一个同级标题，正文已被下沉嵌入锚章节、原章节保留」 |

诊断信号的判定（**只丰富 message，不参与判定、不单独构成违规、不产 warning**）：涉事 delta 的 MODIFIED 块正文 ATX 标题 h（围栏感知，复用 `authorityScan` / `parseMarkdownHeadings`）满足 `h.level <= hit.level`，且目标存在标题 t 使 `t.text === h.text`、`t.path.slice(0, -1)` 深等于 `hit.path.slice(0, h.level - 1)`、t 位于 `[hit.line, hit.endLine)` 之外；RENAMED 折算复用既有 `mapAnchorText` 单点。评审反例①（跨父链）不命中信号但违规照报（若后态确有重复）；反例②（同父链不同 ID）命中信号但后态无重复、不报——信号与判定正交。

**fix_hint 固定两条修复路径**：① 为每个被改写的同级章节各写一个 `## MODIFIED — <章节标题>` 块，只携带该章节自己的正文（整篇改写多章节文档的正确写法）；② 若确为新增条目，删去或改名重复 ID。

### 2.85.3 三条边界（沿 ADDED 锚唯一性先例逐条适用）

| 边界 | 规则 | 理由 |
|---|---|---|
| 通道闸 | **只作用于诊断信号与章节合成，不作用于 ID 检查集合**：合法 Markdown 整文件 CREATE 的 payload 与章节目标的合成后态一起交同一 `buildTestChangeSet`；整文件 delta 没有章节锚与 `hit`，故不参与「同父链同级同名」诊断信号的判定；封装不合法的整文件 delta 归 `non_markdown_delta_invalid`、不纳入集合 | 整文件通道只校验封装与 payload 形态、无内容层 ID 判据，其 ID 重复在 merge 侧同样由 `buildTestChangeSet` 拒绝——前移集合必须与之同一口径（§2.85.1） |
| 阶段边界 | **只在 `SPEC_MERGED` 之前执行，合并完成后不重放**；判别口径取既有 spec-complete 完成标记（含 legacy 形态），不得以「目标是否已含该 ID」自行推断阶段。**唯一例外：修正待应用**（`SPEC_MERGED` 含 `merge_baseline` 且当前 delta 摘要 ≠ 已合并摘要，§2.69.4.4）时，以合并基线为可信 before 照常执行——该例外对 ADDED 锚唯一性、整文件路由受理、§2.86.3 列数欠债继承与 L8 条目守恒等全部同型阶段闸统一适用 | 合并后目标已含新 ID、原 delta 仍在场，拿当前文件当 before 重合成必然重复，一次成功的合并被倒挂成失败——与 L8 守恒、ADDED 锚判据的 post-merge 处理同型、取同一个完成标记判据。修正待应用时 before 取自合并基线而非当前文件，不存在该倒挂；不执行则修正会跳过首次合并同等的准入 |
| 只认领自身失败、不双报 | `buildTestChangeSet` 抛 `test-change-set-ambiguous-table` 时本码**不报**（已由按 §2.86 同一继承判定过滤后的 `delta_test_table_column_mismatch` / `_duplicate_header` 在同一轮 L4 覆盖）；`-overlap` / `-target-duplicate` / `-invalid-utf8` 不认领；合成因锚不可解析等他因失败归各自判据 | 同一事实不由两个判据双报；锁边界按码定义，本码只对应 `duplicate-id`。§2.86 之后后态只剩本提案引入或改动的歧义行，它们均落在 delta 片段内，必被同轮 L4 行级 / 表级码报出——不认领的前提对目标既有欠债同样成立 |

### 2.85.4 零回归边界

**明确非目标：不改合成语义、不放宽后态判据、不以标题形态设门。**

| 保持不变 |
|---|
| `composeOpenLogosMarkdown` / `composeSections` 的替换范围定义（止于下一个同级或更高级标题）、`rebaseDeltaBodyHeadings` 的相对子标题下沉与 `verifyAgentMaterialOutcome` 的 MODIFIED 锚唯一性复验——逐字不改；评审反例①②、「正文仅含更深子标题」与「序数锚 `[n]` 下正文重复根标题」等合法写法在 lint 侧零该码、merge 侧照常成功。**普通锚下正文重复根标题不是合法写法**：下沉后同名 H2/H3 并存，合成器既有复验以「MODIFIED 章节身份不守恒」拒绝——该失败归合成器自有出口，本码不报、不为让其通过而放宽复验 |
| `test-change-set` 后态判据对本提案引入或改动内容的强度、扫描口径、ID 身份规则与拒绝形态（fail-closed，逐字不变）；`allowDuplicateIds` / `allowAmbiguousRows` 等历史基线兼容开关语义零改动。前移侧向后态**对齐**，不反向改动后态；目标既有、原样继承的重复 ID 按 §2.86 多重集判据放行，本码不再为之报出 |
| `SPEC_MERGED.test_change_set` 的 schema 与内容口径逐字不变；`verify` / `test-slice-manifest` 消费行为零改动 |
| `change-lint` 检查项标识集合与总数、`--format json` 字段集合与排序、`PASS` / `FAIL` 文案、warning 通道、既有全部违规码的触发形态 |
| `openlogos merge` 的准入判定仍等于 `runChangeLint` 完整结论（§2.51.2）——本码进 violations 即预检拒绝，merge 侧不另写判据；merge 成功路径 stdout、`SPEC_MERGED` 内容、`--format json` 契约逐字节不变 |
| 既有被接纳的 delta 形态零收紧：前移侧集合只**扩大**，扩大部分恰为此前已被后态以 `test-change-set-duplicate-id` 拒绝的形态；不新增任何「后态接纳而预检拒绝」的组合（UT-S35-198 / UT-S35-199 双向比对锁定） |
| 非 test 目标的整篇改写（如 skills / 场景文档被降级嵌套）：无稳定 ID、merge 不失败，不属「前移既有失败」，不在本判据内；由 change-writer 写作规范承担（残差如实记录） |

### 2.85.5 追溯

- 来源变更：lint-modified-sibling-section-collision（缺陷报告 `logos/resources/reference/BUGREPORT-merge-modified-sibling-section-collision-untriaged.md`；RunLogos audit run `drv-muqfnr6p-fola`，blocked `merge-failed`；proposal r1 评审 F1 修正判据方向）。
- 场景：S35「后态测试 ID 重复判据的同源前移」。
- 功能规格关联：§2.84（同族前一半：表级 / 行级形态前移与一致性锁，§2.84.5 锁边界据本节扩展）、§2.84.4（后态行号口径）、§2.82.2（判据前移到 write-delta 节点的先例）、§2.51（merge 准入判定单点）、§2.73（L8 守恒降级后 lint 侧的违规 / 警告分层）。
- 写作规范：`spec/change-management.md` `deltas/ 目录`、`skills/change-writer/SKILL.md` 守恒写作规范（MODIFIED 替换范围定义与逐章节拆块写法）。
- 测试：UT-S35-196～UT-S35-201、ST-S35-36。
- 代码（以合并后规格为准）：`cli/src/lib/change-lint.ts`（L4 分支新增目标集合收集、同源合成与 `buildTestChangeSet` 调用、新码登记、诊断信号）、`cli/src/lib/test-change-set.ts`（零改动，仅新增调用方）、`cli/src/lib/markdown-section-authority.ts`（零改动）。
- 发布：判据只在安装态对宿主生效，本提案归档后须另立发版提案按 §2.81 升版（发布动作不在本提案内执行）。

## 2.86 后态对目标既有测试欠债的继承口径

### 2.86.0 问题：前态宽松、后态整文件严格——欠债被「继承」给碰到该文件的提案

本仓外部实测缺陷（RunLogos · 全自动 driver · 2026-10-05 · 安装态 0.15.15，2026-10-05 以 0.15.16 复核仍复现；缺陷报告 `runlogos/logos/resources/reference/BUGREPORT-merge-legacy-table-debt-blocks-unrelated-proposal.md`，run `drv-muuiqcpr-8jmu`）：提案 `fix-baseline-scenario-doc-replenish-dispatch` 对 `core-S68-test-cases.md` 只有一个**纯 ADDED** 块、自身表格全部合规，`change-lint` PASS（10/10）、评审 PASS、`spec-exit` 自动放行，`openlogos merge` 却在合成期退 1：

```
Error: merge 失败（test-change-set-ambiguous-table）：test-change-set-ambiguous-table：logos/resources/test/core-S68-test-cases.md:82（合并后态行号）
  delta 侧归属：未能确定（logos/resources/test/core-S68-test-cases.md）——不臆造行号；请按上述合并后态行号在对应 delta 中人工比对
```

合并后态第 82 行**不是 delta 内容，而是目标文件原文**：该表表头 4 列，ST-S68-05 / ST-S68-06 两行 5 列，由宿主仓一次未经 merge 的「补录」提交直接写入 canonical。宿主全库 `openlogos lint-specs` 另有同类既有欠债：列数不一致 8 处、同文件重复 ID 16 个。任何提案只要给这些文件写 delta——哪怕只是纯 ADDED——都会复现。

病灶是同一函数内两侧口径不对称：

| 侧 | 扫描调用 | 列数不一致行 | 同文件 / 跨目标重复 ID |
|---|---|---|---|
| 前态（`collectBefore`） | `scanTestDefinitionCandidates(..., allowDuplicateIds=true, allowAmbiguousRows=true)` | 跳过 | 照收（多条记录） |
| 后态（`collectAfter` / `scanTestDefinitions`） | `(false, false)`，扫描**整个目标文件** | 抛 `test-change-set-ambiguous-table` | 抛 `test-change-set-duplicate-id` |

前态宽松说明设计上已承认既有欠债存在，后态却没有对等口径，且不区分哪些行由本提案写入。lint 侧同样失守：§2.84.2 的 L4 列数检查只扫 delta 片段（看不到目标既有行，纯 ADDED 时 PASS），而 MODIFIED 整节替换必须原样携带的欠债行又会被它拦下——两种形态下预检与 merge 都不一致，§2.84.5「凡后态以 ambiguous-table 拒绝、预检必先报」对既有欠债不成立。merge 失败报告的 delta 侧归属只在 delta 内找违规行，违规行在目标原文中，恒为「未能确定」。

### 2.86.1 判据：原样继承的欠债与本提案引入的欠债

**原样继承**定义为「合并后态中、与合并前态逐字节可一一对应的欠债」，以字节为准，不看位置、不看语义：

| 欠债形态 | 身份键 | 原样继承判据 | 否则 |
|---|---|---|---|
| 列数不一致的 ID 表数据行（首格剥离 manual 标记后为合法测试 ID，列数 ≠ 表头列数） | 三元组（目标路径、表头单元格序列、行单元格序列） | 以前态同键出现次数为**匹配预算**，后态同键记录一对一消费：后态同键次数 **≤** 前态同键次数 → 该键全部记录为原样继承（允许欠债减少） | 后态同键次数超出前态 → 该键**全部**记为本提案引入（同字节副本之间不可区分，不臆断哪一条是新增） |
| 重复测试 ID（单目标内或触及目标间） | 裸 ID | 该 ID 在后态的全部记录（目标路径、列身份、单元格语义）与前态全部记录**按字节多重集相等** → 原样继承 | 任何一条不同、多一条或少一条 → 按本提案改动处理 |

- **原样继承的列数不一致行**：后态与前态同口径**跳过**——不进 ID 映射、不参与重复 ID 判定与变更集计算。
- **原样继承的重复 ID**：取首条记录参与变更集比较（多重集相等保证首条必在前态记录中，该 ID 不进 `changed_test_ids`）。
- **跨目标重复 ID** 同样按多重集判定：前态记录取本次目标集合全部目标的合并前字节，两处（或多处）记录均原样继承才放行。
- **本提案引入或改动的一切欠债照旧严格**：新增列数不一致行、改动既有欠债行的任一单元格、新增同字节副本使次数超出、新增与既有 ID 重复的行、改动既有重复 ID 中的任一条——均按原码 fail-closed。
- **作用范围按码限定**：只作用于 `test-change-set-ambiguous-table` 的**列数不一致形态**与 `test-change-set-duplicate-id`。表头重复（`ambiguous-table` 的表头形态）不在宽容范围、照旧严格——宿主 `lint-specs` 实测欠债只有列数不一致与重复 ID 两类，未观测到既有表头重复，不预先造机制；`-target-duplicate` / `-overlap` / `-invalid-utf8` 不变。**已知残差（如实记录）**：目标既有表头重复的表 + 本提案纯 ADDED 时，L4 `delta_test_table_duplicate_header` 只扫 delta 片段、看不到目标表头，预检通过而后态仍以 `ambiguous-table` 拒绝——与本节修复前的列数形态同构。该形态在宿主未观测到，本提案不处理；一旦出现，按本节同一方式（以表身份键计次、两侧共用）另立提案扩入。
- **CREATE 目标**（无前态）：匹配预算为零、前态记录为空，行为与现状逐字相同。

### 2.86.2 变更集结论不变

宽容不改变 `changed_test_ids` / `removed_test_ids` 对任何原样继承形态的结论：

- 列数不一致行在前态本就被跳过、不进 before 映射；后态同口径跳过后也不进 after 映射——该行 ID 既不 changed 也不 removed，与「本提案没碰它」的事实一致。
- 若本提案把欠债行**修正**为合规行：前态无该记录、后态有合规记录 → 进 `changed_test_ids`，与现状一致（修正本就是变更）。
- 原样继承的重复 ID：多重集相等 ⇒ 后态首条与某条前态记录逐字节相同 ⇒ 不进 `changed_test_ids`；ID 在后态仍在场 ⇒ 不进 `removed_test_ids`。
- 不会把与本提案无关的欠债 ID 拉进 `changed_test_ids`、迫使切片去跑这些测试（C01 否决方案 A 的核心代价）。

`SPEC_MERGED.test_change_set` 的 schema 与字段逐字不变。

### 2.86.3 实现单点：一处继承判定，后态构建器与 L4 共用

继承判定在 `cli/src/lib/test-change-set.ts` **只实现一处**（纯函数、无 IO）：输入同一目标的前态与后态字节，返回后态中各列数不一致行的继承归属（按 §2.86.1 计次预算），并提供重复 ID 的多重集比较。两个消费方共用，**禁止第二份判定**：

| 消费方 | 接入方式 | 结论 |
|---|---|---|
| 后态构建器 `buildTestChangeSet`（`collectAfter` / 后态扫描） | 后态扫描调用继承判定：原样继承的列数不一致行跳过、原样继承的重复 ID 取首条；其余照旧抛原码 | merge 合成期与 §2.85 lint 同源调用自动一致；`merge-direct` 与 `:422` 复核路径不改调用形态 |
| change-lint L4 `delta_test_table_column_mismatch`（§2.84.2） | 对有前态的目标，以与 merge 同一合成器求得的后态调用继承判定：delta 中列数不一致行的三元组在后态被判原样继承则**不报**，否则照报 | 错误码、message、delta 内行号定位与 fix_hint 逐字不变；CREATE 目标预算为零、行为不变 |
| change-lint §2.85 `delta_test_id_duplicate` | 不改——经同一 `buildTestChangeSet` 自动生效 | 只剩本提案引入或改动的重复 |

**阶段边界（delta-r1 F1）**：L4 列数检查接入继承判定后，首次**依赖合并前态**。合并前态只在 `SPEC_MERGED` 之前可得（lint 侧前态读取与后态合成本就位于 spec-complete 完成标记闸内），合并完成后目标已是合并后字节、再拿它当 before 重合成会撞上「ADDED 章节已存在或不唯一」。因此 `delta_test_table_column_mismatch` 复用既有 `hasSpecCompleteMarker` 阶段边界（含 legacy 形态，与 §2.85.3 阶段边界、L8 守恒、ADDED 锚判据取同一完成标记判据）：**合并完成后不重放，也不回退到旧的只扫 delta 片段的严格列数扫描**——否则同一提案成功合并后再次 lint，原样携带的欠债会因失去继承判定结果而被重新报出，无关欠债重新成为本提案的阻断项。判据不得以「目标是否已含该行」自行推断阶段；不新增持久化快照、不改合成器。仍独立于前态的 L4 检查（`delta_test_table_duplicate_header`、`delta_test_table_id_unextractable`）保持原合同、不受此闸影响。

L4 此前「只扫 delta 片段」的设计在本节下暴露两类误判：纯 ADDED 时看不到目标欠债（预检 PASS、merge 必炸），MODIFIED 整节替换时把必须原样携带的欠债行当作本提案引入（预检误拦）。接入继承判定后两类均消失，且所需前态与合成后态在 lint 侧已就绪（ADDED 锚唯一性与 §2.85 已用同一路径），不新增 IO。

### 2.86.4 零回归边界

| 保持不变 |
|---|
| `openlogos lint-specs` 的扫描集合、输出与退出码——继续只读报出全部既有欠债（可观测性不因宽容而丢失） |
| `SPEC_MERGED.test_change_set` 的 schema、字段与内容口径；`verify` / `test-slice-manifest` 消费行为 |
| 合成器 `composeOpenLogosMarkdown` / `composeSections` / `rebaseDeltaBodyHeadings` 逐字不改——欠债与合成无关 |
| 违规码集合、`change-lint` 检查项标识集合与总数、`--format json` 字段集合；`delta_test_table_duplicate_header` 与 `delta_test_table_id_unextractable` 的触发形态 |
| 任何本提案引入或改动的欠债形态：两侧仍以原码拒绝（零放宽） |
| 无既有欠债的目标：前态无歧义行、无重复 ID，匹配预算为零，两侧结论逐字节等于现状 |
| merge 失败报告（`merge-failure-report`）的归因逻辑：本节之后原样继承的欠债不再导致失败，失败只剩本提案引入的形态、其 delta 侧归属照常可得 |

**明确非目标**：① 不在 `lint-specs`、verify 或 archive 门上对既有欠债 fail-closed；② 不一次性清理宿主全库欠债（宿主仓另立提案）；③ 不改 runlogos 侧行为。

### 2.86.5 追溯

- 来源变更：fix-inherited-test-debt-merge-block（缺陷报告 `runlogos/logos/resources/reference/BUGREPORT-merge-legacy-table-debt-blocks-unrelated-proposal.md`；RunLogos run `drv-muuiqcpr-8jmu`；决策 C01 用户选择方案 B；proposal r1 评审 F1 补 L4 接入、F2 补计次预算）。
- 场景：S09「test-change-set 的捕获集变化」、S35「后态测试 ID 重复判据的同源前移」。
- 功能规格关联：§2.84.2（L4 列数检查按本节过滤）、§2.84.5（锁的拒绝集合限定为本提案引入或改动的内容）、§2.84.6 与 §2.85.4（「不放宽后态判据」限定为不放宽对本提案引入或改动内容的判据）、§2.85.3（不双报理由）、§2.37.1～§2.37.3（变更集与切片归属）、§2.70.1（lint-specs 定位）。
- 测试：S35 与 S09 测试规格「继承口径」新增节（UT-S35-202～UT-S35-215、ST-S35-37；UT-S09-382～UT-S09-384、ST-S09-151）。
- 代码（以合并后规格为准）：`cli/src/lib/test-change-set.ts`（新增继承判定单点并接入后态扫描）、`cli/src/lib/change-lint.ts`（L4 列数检查复用同一判定）；`cli/src/lib/merge-direct.ts`、`cli/src/commands/lint-specs.ts` 零改动。
- 发布：判据只在安装态对宿主生效，本提案归档后须另立发版提案按 §2.81 升版（发布动作不在本提案内执行）。

## 2.87 guard 以版本控制内容为保护对象

### 2.87.0 问题：按命令文字猜测写入目标，两头失准

修改前 guard 对 Bash 的判定依据是命令文字（`BASH_SAFE_PATTERNS` 先判放行、`BASH_WRITE_PATTERNS` 命中预备拦截、解析不出即阻断）。runlogos（launched、无提案）只读复现：`npm ci`、`mkdir -p dist/x` 被阻断；`cd <根> && sed -i … src/a.js`、`echo x > src/a.js`、`node -e` 写源码、`find src -delete`、`python3 x.py`、`git stash pop` 被放行。每补一条模式就多一处误拦或漏拦。

立案的目的是让「会进入版本控制的代码与规格」的变更可追溯。本节把判据改为「是否改动了受保护内容」：Edit / Write 事前按路径判定，Bash / PowerShell 以执行前后的内容对比为准。

术语：

| 术语 | 含义 |
|---|---|
| 受保护内容 | launched、无活跃提案时，写入需要立案的内容（§2.87.2） |
| 执行记录 | 一次 Bash / PowerShell 调用的快照与生命周期状态 |
| 待报告项 | 已发现、尚未送达 AI 的变化 |
| 宿主审批 | 保护范围变更命令经宿主对这一次实际工具调用弹出的原生审批、由用户批准（§2.88.6） |
| 不可豁免项 | guard 自有状态、保护范围来源、git 元数据；先于白名单与 exempt 判定（§2.87.2） |

### 2.87.1 适用前提与回落

新判据（以 git 为基准的保护对象 + Bash 事后检查）同时满足以下条件才生效：

1. `logos/logos-project.yaml` 中至少一个模块为 launched；
2. 不存在 `logos/.openlogos-guard`（无活跃提案）；
3. 项目根位于 git 工作树内（`git rev-parse --is-inside-work-tree` 为 `true`），且 git 可执行。

条件 1 或 2 不满足时，guard 行为与修改前一致（无 launched 模块不拦截；有活跃提案时按 `proposal_step` 收窄、plan 阶段原型 allowlist 逻辑不变）；保护范围变更命令的宿主审批（§2.88.6）在任何提案状态下都生效。

条件 3 不满足（非 git 仓库、git 不可用、git 调用失败）时**回落**：沿用修改前的 Bash 判定顺序（`BASH_SAFE_PATTERNS` 安全白名单先判、`BASH_WRITE_PATTERNS` 写入模式与路径提取、解析不出即阻断）与 Edit / Write 的白名单判定；回落时不拍快照、不做事后检查。以下四处保守修改在**两种模式**（git 判据与回落）下都生效：

| # | 保守修改 | 依据 |
|---|---|---|
| 1 | `.gitignore` 不在硬编码白名单内 | C14 |
| 2 | 不可豁免项（`logos/.openlogos-runtime/`、保护范围来源、git 元数据）受保护，先于白名单与 exempt 判定 | §2.87.2 第 2～4 步 |
| 3 | exempt 从配置读取（字段缺省用内置默认，配置损坏视为 `[]`），取代 R-REF / R-STAGING 硬编码 | §2.88.1 |
| 4 | 保护范围变更命令按宿主审批处理 | §2.88.6 |

四处修改只会让判定更保守（或与旧硬编码等价），回落不会因 git 异常而放宽。

### 2.87.2 受保护判定顺序

`is_protected(rel_path)` 对路径按下表顺序判定，先命中先返回。第 2～4 步是**不可豁免项**，先于硬编码白名单与 exempt：位于白名单目录或 exempt 目录内也照样受保护。

| 序 | 规则 | 结论 | 来源 |
|---|---|---|---|
| 1 | 路径归一化后位于项目根之外 | 不保护 | 既有管辖边界（§2.64） |
| 2 | guard 自有状态：位于 `logos/.openlogos-runtime/` 下 | 保护（Edit / Write 恒阻断；Bash 能确定目标时恒阻断） | 防止篡改执行记录与待报告项 |
| 3 | 保护范围来源：任意层级 `.gitignore`；git 目录下的 `info/exclude`；位于项目根内的 `core.excludesFile` 指向的文件；`logos/logos.config.json`（即使被 git 忽略） | 保护 | C14 |
| 4 | git 元数据：git 目录（`.git/`，以及 `git rev-parse --absolute-git-dir` / `--git-common-dir` 位于项目根内时的对应目录）下的路径 | 保护 | 防止改写 git 配置、钩子绕过 |
| 5 | 命中硬编码白名单 `WHITELIST_PREFIXES`（`logos/changes/`、`.claude/` 等；`.gitignore` 已移出） | 不保护 | 既有白名单 |
| 6 | 命中 `guard.exempt`（字段缺省为内置默认；配置损坏视为 `[]`） | 不保护 | C02、§2.88.1 |
| 7 | 位于 `logos/resources/` 下 | 保护（无论是否被 git 忽略） | C07 |
| 8 | 已被 git 跟踪（`git ls-files --error-unmatch -- <path>` 成功） | 保护 | C01 |
| 9 | 被 git 忽略（`git check-ignore -q -- <path>` 成功）且未跟踪 | 不保护 | C01 |
| 10 | 其余（未跟踪、未被忽略的新文件 / 新目录） | 保护 | C01 |

`logos/logos.config.json` 承载 `guard.exempt` / `guard.unversioned`，若可被直接改写，AI 可先把 `src/` 加进 exempt 再写代码，因此与忽略规则来源同等保护；CLI 受限子命令经宿主审批（§2.88.6）后写入它，按独立 openlogos 调用更新基线（§2.87.5）。exempt 的语法同样拒绝第 2～4 步的路径（§2.88.2）。

路径归一化、管辖边界与符号链接防逃逸复用既有 `is_whitelisted_path` 的实现，不另建归一化。目录目标（如 `mkdir` 的实参）按目录路径本身判定：目录不存在时，第 9 步以 `git check-ignore` 对该路径的结论为准。非 git 回落时第 4 步只按 `.git/` 前缀判定，第 7～10 步不适用（§2.87.1）。

边界示例（项目 `.gitignore` 含 `/logos/*`、`dist/`，`dist/app.dmg` 已被强制入库）：

| 路径 | `guard.exempt` | 命中 | 结论 |
|---|---|---|---|
| `/tmp/x.log` | 缺省 | 1 | 不保护 |
| `logos/.openlogos-runtime/guard-records/a.json` | 缺省 | 2 | 保护 |
| `.gitignore`、`packages/web/.gitignore` | 缺省 | 3 | 保护 |
| `docs/.gitignore` | `["docs/"]` | 3 | 保护（exempt 目录内仍受保护） |
| `.claude/.gitignore` | 缺省 | 3 | 保护（白名单目录内仍受保护） |
| `logos/logos.config.json`（被 `/logos/*` 忽略） | `["logos/"]` | 3 | 保护（exempt 目录内仍受保护） |
| `.git/info/exclude` | 缺省 | 3 | 保护 |
| `.git/config`、`.git/hooks/pre-commit` | 缺省 | 4 | 保护 |
| `logos/changes/foo/proposal.md` | 缺省 | 5 | 不保护 |
| `.claude/settings.json` | 缺省 | 5 | 不保护 |
| `logos/resources/reference/note.md` | 缺省 | 6 | 不保护 |
| `logos/resources/reference/note.md` | 显式 `[]` 后配置损坏 | 7 | 保护（损坏视为 `[]`） |
| `logos/resources/verify/baseline-seed-runs/r1/staging/a.md` | 缺省 | 6 | 不保护 |
| `logos/resources/prd/x.md`（被 `/logos/*` 忽略） | 缺省 | 7 | 保护 |
| `dist/app.dmg`（被忽略但已跟踪） | 缺省 | 8 | 保护 |
| `src/a.ts`（已跟踪） | 缺省 | 8 | 保护 |
| `dist/a.txt`（被忽略、未跟踪） | 缺省 | 9 | 不保护 |
| `src/new.ts`（未跟踪、未被忽略） | 缺省 | 10 | 保护 |

### 2.87.3 Edit / Write / MultiEdit / NotebookEdit：事前判定

- 新判据生效时，按目标路径调用 `is_protected`：保护 → exit 2，stderr 与 stdout JSON 双通道输出变更管理指引（既有 `block()` 合同）；不保护 → exit 0。
- 有活跃提案时的 `proposal_step` 收窄、plan 阶段原型 allowlist 不变。
- 目标路径解析失败（`file_path` / `notebook_path` 缺失）维持既有 fail-closed。

### 2.87.4 Bash / PowerShell：事前轻判

事前只保留「一眼可判」的拦截，其余交给事后检查：

| 形态 | 事前结论 |
|---|---|
| 保护范围变更命令（`openlogos exempt add|remove`、`openlogos ignore add|remove`） | 按 §2.88.6：`permission_mode` 为 `default` / `acceptEdits` 时返回 `permissionDecision: ask` 交宿主审批，其他情况 exit 2 |
| 能从命令中确定写入目标：既有重定向目标提取（`>`、`>>`），`rm` / `cp` / `mv` / `mkdir` / `touch` / `chmod` / `chown` 的路径实参提取（§2.66.2 规则） | 任一目标 `is_protected` 为真 → exit 2；全部不保护 → 放行并照常拍快照 |
| 可识别的独立 git / openlogos 调用（§2.87.5） | 放行，按 §2.87.5 处理基线 |
| 解析不出写入目标（变量展开、命令替换、管道、复合形态、脚本、`node -e` 等） | 放行，由事后检查兜底 |
| 命中只读命令清单（`ls`、`cat`、`grep`、`git status` 等）且无重定向、无复合形态 | 放行，可跳过拍快照（仅性能优化，不改变判定结果） |

`BASH_SAFE_PATTERNS` 在新判据下只保留为「不需要拍快照的只读命令」清单，不再作为放行依据；「解析不出即阻断」不再生效。回落时两者恢复原语义（§2.87.1）。

### 2.87.5 豁免的独立调用（git / openlogos）

**切段规则**（C10、C13 共用）：

1. 在引号外按 `&&`、`||`、`;` 切段；
2. 任一处出现引号外的 `|`、`>`、`<`、`$(`、反引号、`(`、`)`、单独的 `&`、`<<` → 不是独立调用；
3. 每段首词只能是 `git`、`openlogos` 或 `cd`，且 `cd` 段之外至少有一段 `git` 或 `openlogos`；git 与 openlogos 混合也算独立调用。

**处理**：

- 独立调用不报告变化。
- 没有未关闭执行记录时，不拍快照、不做对比。
- 存在未关闭执行记录时，调用前执行 `snapshot --rebase-only`、调用后执行 `check --rebase-only`：求出本次调用改动的路径，只把这些路径在**所有**未关闭记录中的基线更新为调用后内容，其余路径的基线不动。
- 不满足切段规则的调用不享受豁免，按普通 Bash 拍快照并对比；git / openlogos 段造成的变化无法与其他段分开，反馈附加提示「请把 git / openlogos 操作拆成单独的调用后重试」。
- 保护范围变更命令（§2.88.6）先经宿主审批，再按本节处理。

**引擎 `restore` 的独立调用**（R9a，与 C13 同等对待）：

- 形态：允许 `cd <目录> &&` 前缀，`node "<引擎路径>" restore <record_id> -- <path>` 必须是唯一的非 `cd` 段，且引擎路径须等于已部署的托管路径（Claude Code 下 `$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs` 及其展开后的绝对路径，Cursor 下 `.cursor/hooks/openlogos-guard-post.cjs`）。
- 处理：不报告变化；只把被恢复路径在所有未关闭记录中的基线改回被恢复记录中的执行前状态，并清除该路径的去重条目；其他路径不受影响。
- 与其他命令组成复合调用（如 `node "…/guard-post-check.cjs" restore r1 -- src/a.js && echo x > other`）、或引擎路径不是托管路径时，不享受此豁免，按普通 Bash 拍快照并对比。

示例：

| 命令 | 结论 |
|---|---|
| `git checkout feature-x` | 独立调用：放行，不报告 |
| `cd /repo && git pull --rebase` | 独立调用：放行，不报告 |
| `git add -A && git commit -m "x"` | 独立调用：放行，不报告 |
| `openlogos sync` | 独立调用：放行，不报告（托管区块、`.gitattributes` 的写入不计为未立案改动） |
| `git status && node modify-source.js` | 非独立：拍快照对比，`src/` 变化被报告并提示拆分 |
| `git diff > src/a.ts` | 非独立（引号外 `>`）：事前即可确定目标 `src/a.ts` 受保护 → exit 2 |
| `git apply $(cat p.txt)` | 非独立（`$(`）：拍快照对比 |
| `openlogos sync && node modify-source.js` | 非独立：拍快照对比 |
| `git stash pop &` | 非独立（单独 `&`）：拍快照对比 |
| `node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore toolu_01AbC -- src/new.ts` | 独立 restore 调用：不报告，`src/new.ts` 基线改回执行前状态 |
| `node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore toolu_01AbC -- src/a.js && echo x > other` | 非独立：拍快照对比 |
| `node /tmp/guard-post-check.cjs restore toolu_01AbC -- src/a.js` | 非托管引擎路径：拍快照对比 |

### 2.87.6 执行记录与内容级快照（C09）

**执行记录**存放在 `logos/.openlogos-runtime/guard-records/<record_id>.json`，`record_id` 为宿主调用标识（`tool_use_id`）；缺失时为 `anon-<时间戳>-<随机>` 并标记 `anonymous: true`。字段：

| 字段 | 含义 |
|---|---|
| `id`、`anonymous` | 记录标识；是否缺少调用标识 |
| `generation` | 记录代际，每次更新加一（§2.87.10a） |
| `host`、`session_id` | 宿主（`claude-code` / `cursor`）与创建会话 |
| `command` | 调用的命令原文 |
| `background`、`background_task_id` | 是否后台调用；后台任务标识（由 PostToolUse 返回） |
| `created_at` | 创建时刻 |
| `head`、`index_tree` | 执行前 `HEAD` 提交与索引树的 oid（辅助信息） |
| `tracked_baseline` | 执行前每个已跟踪文件引用的原始字节基线 `raw_oid`（来自原始字节基线缓存） |
| `entries` | 其余快照条目 `{path: {exists, type, mode, digest, raw_oid?, recoverable}}`，`type` 取 `file` / `symlink` / `dir`；`digest` 为原始字节摘要，`mode` 为权限位 |
| `closed` | 是否已关闭 |

**快照覆盖范围**：

| 类别 | 内容 |
|---|---|
| 已跟踪文件 | 全部已跟踪文件，干净与否都有原始字节基线（经原始字节基线缓存，见下） |
| 工作区其余 | 未跟踪且未被忽略的文件、`logos/resources/` 下被忽略且非 exempt 的文件 |
| 保护范围来源 | 任意层级 `.gitignore`、git 目录 `info/exclude`、项目根内的 `core.excludesFile`、`logos/logos.config.json`（每次必录） |
| git 元数据 | git 目录（`git rev-parse --absolute-git-dir`，以及位于项目根内的 `--git-common-dir`）中的 `config`、`info/` 下全部文件、`hooks/` 下全部文件；`core.hooksPath` 指向项目根内且未跟踪的目录同样纳入 |

git 元数据**不采集**（git 自身或引擎写入、变化频繁）：`objects/`、`refs/`、`logs/`、`index`、`HEAD`、`ORIG_HEAD`、`FETCH_HEAD`、`MERGE_*`、`packed-refs`、`*.lock`、`modules/` 下的对象库。引擎的 `git hash-object -w` 只写 `objects/`，因此不会自报。独立 git 调用（如 `git config …`）造成的元数据变化按 §2.87.5 只更新基线。

**原始字节基线缓存**（`logos/.openlogos-runtime/raw-baseline.json`）：

- 每个已跟踪文件对应 `{stat: {size, mtime_ns, ino, ctime_ns}, raw_oid}`，另记缓存写入时刻。
- 首次建立时全量计算：`git hash-object -w --no-filters --stdin-paths`。没有内容转换的文件，其 `raw_oid` 与索引中的 blob 相同，不额外占用对象库。
- 之后只对 stat 签名变化的文件重算；mtime 不早于缓存记录时刻的条目一律重算（racy 规避）。
- 快照为每个已跟踪文件引用缓存中的 `raw_oid`，作为执行前基线。
- 合法写入（提案期间、独立 git / openlogos 调用、提案边界）之后，按 §2.87.5 / §2.87.8 / §2.87.9 更新缓存与基线。

**按原始字节摘要与留存**：

- 摘要一律取原始字节：`git hash-object --no-filters`，不经过 `core.autocrlf`、clean filter 等过滤。
- 快照条目（脏文件、未跟踪文件、被忽略规格、保护范围来源、git 元数据）用 `git hash-object -w --no-filters --stdin-paths` 批量写入对象库，得到 `raw_oid`，`recoverable: true`。
- 单文件上限 5 MiB；超限或无法读取的条目只记摘要，`recoverable: false`。
- 允许按 stat 签名（size、mtime_ns、ino、ctime_ns）复用上一份记录的摘要；mtime 不早于该签名记录时刻的条目必须重算，防止同一时间粒度内的二次写入漏检。

不比较 `git status` 文本：同一脏文件被再次覆盖后 `git status` 输出不变，只比状态列表会漏检，也无法回滚。不按过滤后内容留存或比较：`core.autocrlf=true` 的 CRLF 文件或配置了 clean filter 的文件，过滤后的 blob 既无法逐字节还原执行前内容，也可能掩盖变化（clean filter `tr a-z A-Z` 下 `hello` 改为 `HELLO`，过滤后 diff 为空）。

### 2.87.7 变化判定与反馈内容

**变化判定**：以原始字节为准，以下均计为变化——新增、删除、类型变化（如普通文件换成符号链接）、原始字节摘要变化。

- 快照条目：执行后取原始字节摘要与执行前比较。
- 已跟踪文件：执行后对 stat 签名变化的已跟踪文件重算原始字节摘要，与执行前的 `tracked_baseline` 比较；不依赖过滤后的 `git diff` / `git status` 决定是否检查，过滤后的比较只作为「是否脏」的辅助信息。
- 只有落在受保护内容（§2.87.2）内的变化才计入报告。

**「执行前已有」的判定**：只要存在未关闭记录，以最早一个未关闭记录为基线；之后出现的受保护变化不会被新快照吸收为既有改动。执行前已存在、本次未再改动的受保护改动不计入。

**去重（只针对同一变化事件）**：

- 去重键为 `(path, raw_digest, 事件签名)`，存于 `logos/.openlogos-runtime/reported.jsonl`。事件签名取变化被观测时文件的 `(ino, ctime_ns)`；文件已删除时取 `"absent"` 加观测序号。
- 同一事件只报一次；反复检查同一未变化的状态不重复报告。
- 以下情况清除该路径的去重条目，使同一内容再次出现时能重新报告：
  1. 检查点观测到该路径回到基线（已恢复）；
  2. 该路径基线被合法更新（独立 git / openlogos 调用的 rebase、提案边界）；
  3. 该路径出现新的事件签名（再次被写入，即使内容相同，ctime 也会变）。

| 序列 | 报告次数 |
|---|---|
| 修改为 X → 检查 → 不恢复 → 再检查三次 | 1 |
| 修改为 X → 报告 → 恢复 → 检查 → 再次修改为 X → 检查 | 2 |
| 修改为 X → 报告 → 再次写入相同内容 X（ctime 变化）→ 检查 | 2 |
| 修改为 X → 报告 → 独立 `git restore src/a.js` → 再次修改为 X | 2 |

**反馈**（exit 2；stderr 为可读文本，Claude Code 宿主同时在 stdout 输出 `{"reason": "..."}`）包含：

1. 变化文件列表，每项标注变化类型（新增 / 删除 / 修改 / 类型变化）；
2. 归因：本次调用；或未结束的后台调用（列出命令原文）；或无法归因；
3. 可恢复条目的恢复命令：统一为 `node "<引擎路径>" restore <record_id> -- <path>`（§2.87.7a），不给出 shell 重定向或 git 检出命令；`recoverable: false` 或执行前后形态不支持自动恢复的条目标明「不可自动恢复」；
4. 下一步：回滚上述变化，或运行 `openlogos change <slug>` 立案后再修改；
5. 无法归因时写明「可能来自未结束的后台调用或用户手动修改，需向用户确认，请勿自行回滚」，且不给出「请回滚」的要求。

引擎路径：Claude Code 下为 `$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs`，Cursor 下为 `.cursor/hooks/openlogos-guard-post.cjs`。

反馈模板（Claude Code，归因到本次调用）：

```
⛔ 变更管理拦截：项目处于 launched 生命周期，但没有活跃的变更提案，本次命令改动了受版本控制保护的内容。

变化文件：
  修改  src/a.js
  新增  src/new.ts

恢复命令（恢复前会校验文件仍为本次命令执行后的状态，不一致则拒绝恢复）：
  node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore toolu_01AbC -- src/a.js
  node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore toolu_01AbC -- src/new.ts

请回滚上述变化，或先运行 `openlogos change <slug>` 创建变更提案后再修改。
```

guard 不自动执行恢复。

### 2.87.7a 恢复（引擎 `restore` 子命令）

`restore <record_id> -- <path>` 把一个路径恢复为该记录的执行前状态（执行前状态取该记录中的基线：快照条目或 `tracked_baseline`）。

**前置校验**：当前状态（是否存在、文件类型、原始字节摘要）必须与该报告记录的「执行后状态」完全一致；不一致（例如之后又被用户修改）→ 拒绝恢复，只报告差异，退出码 1。

**恢复动作**（按执行前状态与当前状态区分）：

| 执行前 | 当前 | 动作 |
|---|---|---|
| 普通文件 | 普通文件 / 符号链接 / 不存在 | 在同一目录写临时文件 `.<name>.openlogos-restore-<pid>`，写入 `raw_oid` 的原始字节、设置原权限位、fsync，再 `rename` 替换目录项；目录项本身被替换，当前是符号链接时不会沿链接写入，链接目标不被改写 |
| 普通文件 | 目录 | 拒绝自动恢复，只报告 |
| 符号链接 | 任意非目录 | 在同一目录创建指向原目标的临时链接，再 `rename` 替换目录项 |
| 不存在 | 普通文件 / 符号链接 | 删除目录项 |
| 不存在 | 目录 | 拒绝自动恢复，只报告 |
| 任意 | `recoverable: false` | 拒绝自动恢复，只报告 |

- 干净的已跟踪文件同样以原始字节基线 `raw_oid` 恢复，不使用 git 检出：smudge 不保证还原原始字节。
- 恢复本身不产生新报告：独立调用形态的 `restore` 按 §2.87.5 豁免（R9a），不报告变化，只把被恢复路径在所有未关闭记录中的基线改回被恢复记录中的执行前状态，并清除该路径的去重条目；即使被恢复的是未跟踪文件（`restore` 调用自己的快照记下的是违规后内容），这次调用本身与之后的检查都不报告。与其他命令组成的复合调用不享受此豁免。
- 输出：成功时 `✓ restored <path>`，退出 0；拒绝时说明原因（当前状态与执行后状态不一致 / 形态不支持），退出 1。

### 2.87.8 执行记录生命周期（C12）

| 事件 | 动作 |
|---|---|
| PreToolUse（Bash / PowerShell，非豁免、非只读） | `snapshot`：创建执行记录 |
| PreToolUse（任意工具） | 补查：对所有未关闭记录做对比，新发现写入待报告项；**不阻断当前工具调用本身** |
| PostToolUse / PostToolUseFailure（同一标识、非后台调用） | 最终对比 → 送达 → 关闭记录 |
| PostToolUse（后台调用，返回后台任务标识） | 对比 → 送达；记录 `background_task_id`，保持打开 |
| 宿主工具结果确认后台任务已结束（查询输出显示已完成、失败或被终止，或终止工具成功） | 最终对比 → 送达 → 关闭记录 |
| Stop | 对所有未关闭记录对比并送达待报告项；**非后台记录**（含被拒绝、被其他 hook 拦下、出错的前台调用留下的记录）做最终对比后**关闭**；后台记录按下一行处理 |
| Stop，输入含有效的后台任务现状 `background_tasks`（fix-guard-background-record-never-closed） | 对**本会话**（记录的 `session_id` 等于本次输入的 `session_id`）、已回填 `background_task_id` 的后台记录：标识不在现状数组中 → 最终对比 → 送达 → 关闭记录；标识仍在数组中 → 保持打开，不读取条目的 `status` |
| 任一持锁检查点（PreToolUse 补查、PostToolUse、PostToolUseFailure、Stop、SessionStart），记录建立超过 7 天且不属于当前会话 | 最终对比 → 按该检查点的既有渠道送达或写入待报告项 → 关闭记录（超期关闭） |
| SessionStart | 接管所有未关闭记录继续对比，待报告项注入会话上下文；除上一行的超期关闭外**不关闭记录** |
| 会话结束（含 `/clear`、切换会话） | 不做任何清理（不注册 SessionEnd） |
| 无调用标识的结束事件 | 只触发对比，不关闭任何记录 |

规则：

- **关闭只凭宿主给出的执行结束证据**，唯一例外是超期关闭（见下）。补查时暂未发现变化、会话结束都不是结束证据；Stop 本身对后台记录不是结束证据，只有它携带的后台任务现状才是。
- **Stop 的后台任务现状**（fix-guard-background-record-never-closed）：`background_tasks` 是宿主在 Stop 输入中给出的、仍在进行中的任务清单，每个条目带任务 `id`。判定只看成员关系：现状有效且记录的 `background_task_id` 不等于其中任何条目的 `id`，才视为该任务已结束。不读取条目的 `status`，也不沿用查询类工具结果的状态词表。
  - **现状有效**：字段存在且是数组，且每个条目都是带非空字符串 `id` 的对象（空数组有效，表示没有进行中的任务）。字段缺失、不是数组、或任一条目不合上述形态时，整个现状视为无效，本规则不关闭任何记录。
  - **只处理本会话**：Stop 输入缺少 `session_id`、记录的 `session_id` 与之不同、记录未回填 `background_task_id`、记录是匿名记录，均不适用本规则。
  - 字段名、条目形态，以及条目 `id` 与后台调用 PostToolUse 返回的后台任务标识是否同值，以实施时采集的 Claude Code 真实 Stop 输入核实；核实不成立时不得实现本规则，回到提案重新决定。
- **超期关闭**（fix-guard-background-record-never-closed）：记录的 `created_at` 距当前时间**超过** 7 天（恰好 7 天不算），且不属于当前会话（记录的 `session_id` 与本次 hook 输入的 `session_id` 不同，或记录没有 `session_id`），在任一持锁检查点做最终对比后关闭。适用于全部未关闭记录，含未回填标识的后台记录与匿名记录。hook 输入缺少 `session_id` 时无法判断归属，本次检查点不做超期关闭（SessionStart 的 `session_id` 由 phase launcher 转发，见 §2.87.10）；CLI 的 `boundary-start` / `boundary-end` 不做超期关闭。阈值为引擎内常量，不进 `logos.config.json`；时间取引擎的可注入时钟。
- 两条新规则的关闭动作与既有关闭一致：持锁、最终对比、新发现按事件渠道当场送达或写入待报告项、写墓碑后删除记录。
- **迟到的结束事件**：照常做最终对比后关闭，已报告的变化不重复报。
- **匿名记录**不按「最近一次」猜测关联，无法被任何结束事件关闭，持续参与对比；非后台的匿名记录在 Stop 时关闭，其余只能由超期关闭收掉。
- **基线只在两种情况下更新**：独立 git / openlogos 调用（只更新它改动的路径，§2.87.5）；提案结束边界（§2.87.9）。
- 关闭记录时写入墓碑 `guard-records/<id>.closed` 并删除记录（§2.87.10a）；被它独占引用的对象库条目由 git 自身的 gc 回收，不另建清理。
- 有活跃提案时，各检查点只维护记录（关闭、去重），不报告变化。

### 2.87.9 提案边界（C12）

提案起止边界由 CLI 在写入和删除 guard 文件时固定，不推迟到之后的检查：

| 时刻 | 引擎调用 | 效果 |
|---|---|---|
| `openlogos change` 写入 `logos/.openlogos-guard` 之前 | `boundary-start` | 对所有未关闭记录做一次对比，尚未报告的变化写入 `pending-reports.jsonl`；提案期间不丢弃，之后的检查照常送达 |
| `openlogos archive` 删除 `logos/.openlogos-guard` 之前 | `boundary-end` | 所有未关闭记录的基线整体更新为当时内容；提案期间的写入不报告，也不会在归档后被误报 |
| 归档之后 | 无 | 检查只做对比、不再更新基线；归档后、首次检查前的后台写入照样被发现 |

- 引擎不存在（未部署 Claude / Cursor 资产的项目）时跳过，不阻断 change / archive。
- guard 文件不经 CLI 被创建或删除（如手动删除）时边界缺失：不补做基线更新，按原基线对比，提案期间的改动以「需向用户确认」各报告一次，宁可多报，不静默吸收。

### 2.87.10 送达渠道（Claude Code）

| 发现时机 | 送达方式 |
|---|---|
| 归因到本次调用（该调用的 PostToolUse / PostToolUseFailure） | 该结束事件以 exit 2 直接反馈 |
| 补查（PreToolUse、Stop、SessionStart）发现 | 写入 `pending-reports.jsonl`；在下一次 Bash / PowerShell 的 PostToolUse / PostToolUseFailure 或 Stop 时以 exit 2 送达；SessionStart 把待报告项注入会话上下文 |
| Stop 送达后无新的未送达项 | exit 0；`stop_hook_active` 不导致重复送达 |

hook 注册（`.claude/settings.json`，幂等合并；三条事后检查命令使用 `${CLAUDE_PROJECT_DIR}` 占位符，PreToolUse / SessionStart 形态与托管识别见 §2.105）：

| 事件 | matcher | 命令 |
|---|---|---|
| PreToolUse | 既有条目不变 | `guard-check`（内部对 Bash / PowerShell 调用 `snapshot`，对任意工具做补查） |
| PostToolUse | `Bash|PowerShell|BashOutput|TaskOutput|KillShell|TaskStop` | `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check` |
| PostToolUseFailure | `Bash|PowerShell` | 同上 `check` |
| Stop | — | 同上 `check --stop` |
| SessionStart | 既有 phase launcher | 内部调用 `check --session-start` 并把待报告项并入注入上下文；launcher 把宿主交给它的 SessionStart 输入（stdin JSON）原样经 stdin 转交引擎，引擎从中取 `session_id` 用于超期关闭的当前会话判断（fix-guard-background-record-never-closed） |

后台任务相关的工具名与 tool_response 中后台任务标识、结束状态字段以实施时 Claude Code 真实 hook 输入核实；matcher 中写入不存在的工具名无副作用。

事后检查引擎为单一实现 `plugin/bin/guard-post-check.cjs`（Node，CommonJS），子命令 `snapshot`、`check`、`restore`、`boundary-start`、`boundary-end`；由 guard-check、Claude hooks、Cursor runtime 与 CLI 的 change / archive 共用，随资产 manifest 分发到 `.claude/openlogos/bin/guard-post-check.cjs`，Cursor 侧以同一份字节分发到 `.cursor/hooks/openlogos-guard-post.cjs`。运行时目录 `logos/.openlogos-runtime/` 下：

| 路径 | 内容 |
|---|---|
| `state.lock` | 项目级锁（§2.87.10a） |
| `guard-records/<id>.json`、`guard-records/<id>.closed` | 执行记录；关闭墓碑 |
| `raw-baseline.json` | 已跟踪文件的原始字节基线缓存（§2.87.6） |
| `pending-reports.jsonl` | 待报告项 |
| `pending-spill/<pid>-<时间戳>.json` | 拿不到锁时溢写的待报告项 |
| `reported.jsonl` | 同一变化事件的去重表（§2.87.7） |
| `untrack-<时间戳>.lst` | `ignore add` 生成的待移出文件清单（§2.88.5） |

该目录由 `.gitignore` 托管区块固定忽略（§2.88.3），且属于不可豁免项（§2.87.2 第 2 步）。

**SessionStart 的会话标识转发**（fix-guard-background-record-never-closed）：`plugin/bin/openlogos-phase` 在 hook（JSON）模式下，在启动任何子进程之前读取一次自身 stdin 并保存，调用引擎 `check --session-start` 时把保存的内容原样写入引擎 stdin（修改前固定传入空输入，引擎拿不到 `session_id`）。stdin 是终端、为空、读取失败或不是 JSON 对象时照常调用引擎并传入空输入：SessionStart 的接管、对比与待报告项注入不受影响，只是本次不做超期关闭，由之后第一个带 `session_id` 的检查点回收。`--plain` 模式不读取 stdin、不调用引擎，行为不变。Windows 下 launcher 自行渲染阶段信息、不调用引擎（既有行为），超期关闭同样落到之后的检查点。launcher 不解析、不改写、不记录该输入的其他字段。

### 2.87.10a 共享状态的并发与中断合同

多个 hook 进程（并发的 PostToolUse、后台调用的补查、CLI 的 change / archive）共享运行时目录，须满足：

| 机制 | 规则 |
|---|---|
| 项目级锁 | `logos/.openlogos-runtime/state.lock`，以 `O_CREAT|O_EXCL` 创建，内容 `{pid, host, acquired_at}`。执行记录、待报告项、去重表、原始字节基线缓存、基线更新等一切状态变更都在锁内进行。等锁最多 5 秒；持锁超过 30 秒且持有进程已不存在视为过期锁，可以打破 |
| 原子落盘 | 每个状态文件先写同目录临时文件 `*.tmp-<pid>-<rand>`，再 `rename` 覆盖；读取时忽略 `*.tmp-*`，过期临时文件在下次持锁时清理 |
| 记录代际 | 每个执行记录带 `generation`，更新时在锁内比对，代际落后的写入丢弃 |
| 墓碑 | 关闭记录时写入 `guard-records/<id>.closed`（保留到下一次会话开始后清理）；之后对该 id 的迟到写入看到墓碑即丢弃，已关闭的记录不会被复活 |
| PreToolUse 拿不到锁 | 本次调用按「整体状态采集失败」处理，即按非 git 回落判定（更保守，§2.87.1） |
| PostToolUse / PostToolUseFailure / Stop 拿不到锁 | 把待报告项以 `O_EXCL` 写入 `pending-spill/<pid>-<时间戳>.json`；下次持锁时合并进 `pending-reports.jsonl` 后删除，报告不丢失 |
| 中断 | 多文件更新（如对多个记录做 rebase）中途中断，只会留下部分记录仍是旧基线，结果是**多报而不是漏报** |

方向性保证：任何锁超时、进程被 kill、写入中断，都只会导致多报、延迟送达或更保守的判定，不会导致受保护变化被静默吸收。

| 场景 | 预期 |
|---|---|
| 8 个并发 PostToolUse 写入不同变化 | 全部送达，无丢失、无重复 |
| 记录关闭后，持有旧代际的进程迟到写入 | 被墓碑拦下，记录不复活 |
| 写状态文件途中被 kill | 残留 `*.tmp-*` 被忽略，状态文件仍可读 |
| 持锁进程已退出且锁超过 30 秒 | 锁被打破，后续操作正常 |
| Stop 时锁被长期占用 | 报告进入 `pending-spill/`，之后合并送达 |

### 2.87.11 Cursor 分层能力（C11）

分两层声明，不宣称与 Claude Code 完全一致：

| 层 | 承诺 |
|---|---|
| 保护对象 | 与 Claude Code 一致：同一路径、同一 git 状态给出相同的「是否受保护」结论，两侧使用同一组测试向量（路径 + git 状态 → 是否受保护） |
| 文件编辑 | IDE 与 CLI 均为 `afterFileEdit` 事后报告，不承诺事前阻断 |
| Shell 事前 | `beforeShellExecution`：能事前确定的受保护写入 deny；保护范围变更命令返回 `permission: "ask"`（§2.88.6）；同时调用引擎 `snapshot` |
| Shell 事后 | 新增 `afterShellExecution`：runtime 新模式 `shell-after` 调用引擎 `check` |
| 反馈渠道 | 能否注入 agent、能否以退出码阻断后续，以真实宿主实测为准；测不出即降级为事后报告，并在 `spec/cursor-plugin.md` 中声明 |

接线：`cli/src/lib/cursor-adapter.ts` 的 `CURSOR_HOOK_EVENTS` 增加 `afterShellExecution`；模板 `plugin-cursor/hooks/hooks.json` 新增 `"afterShellExecution": [{ "type": "command", "command": "node .cursor/hooks/openlogos-runtime.cjs shell-after" }]`。快照用宿主输入中的调用标识关联（以实测为准，候选为 `generation_id` + 命令文本哈希）；拿不到可靠标识时创建匿名记录，不猜测关联，生命周期同 §2.87.8。

更正：删除「Cursor IDE 经同一 hooks.json 获得完整 preToolUse 硬拦」的说法（`cli/src/lib/cursor-adapter.ts` 托管文案、`spec/pretooluse-guard.md` Cursor 适配合同表格的 preToolUse 行、`spec/cursor-plugin.md` 相应表述、§2.59.1 / §2.59.6）。

### 2.87.12 其他宿主

- qoder / workbuddy / zcode：沿用各自按 `proposal_step` 收窄的保守模型，本案不改；若其现有判定会放行保护范围变更命令，在 `spec/pretooluse-guard.md`「已知限制」中如实写明。
- codex / opencode：无写入拦截，不涉及。

### 2.87.13 已知覆盖限制与残余风险

| 限制 | 表现 | 处理 |
|---|---|---|
| 宿主始终不报告结束的后台任务（脱离会话的守护进程、缺少调用标识的调用），记录不属于当前会话 | 记录保留到建立超过 7 天后的下一个检查点，随后超期关闭 | 期间的受保护变化以「需向用户确认」各报告一次，不静默放过；超期关闭后，该进程之后的写入不再归到任何记录，只会在下一次调用建立快照时被当作执行前已有内容 |
| 属于当前会话、又拿不到可信结束证据的后台记录（Stop 输入没有有效的后台任务现状，或记录未回填后台任务标识） | 不保证 7 天内关闭：该会话仍在使用或被恢复期间一直保留 | 换到另一个会话后适用超期关闭；不为这类记录另设关闭依据 |
| git 自身触发的钩子（如 pre-commit 改写文件） | 改动归属该 git 调用 | 作为残余风险写入规范，不报告 |
| 独立 git / openlogos 调用执行期间，后台对同一路径的并发写入 | 随基线更新一起被吸收 | 作为残余风险写入规范 |
| 事后检查发现的是已发生的写入 | 写入已落盘 | 内容级快照保证可恢复；超限或不可读条目标明不可自动恢复 |
| 手动创建 / 删除 guard 文件 | 提案边界缺失 | 宁可多报，按「需向用户确认」报告 |
| 有意对抗的 agent（如修改白名单内 `.claude/` 的 hook 注册或 guard 脚本） | guard 可被绕过 | 威胁模型声明：guard 防的是 AI 无意或惯性越界，不防有意对抗；C14 的保证范围是「在宿主会弹出审批的模式下，保护范围变更必须经用户在宿主界面批准」 |
| 宿主在 `bypassPermissions` / `dontAsk` 下对 `ask` 静默放行、非交互模式按 `defer` 处理 | `ask` 不能证明用户批准 | 这些模式下受限命令直接 exit 2（§2.88.6） |

### 2.87.14 与既有规格的关系

| 既有规格 | git 判据下 | 回落下 |
|---|---|---|
| §2.66.2「解析不出 fail-closed（保守臂）」与「`BASH_SAFE_PATTERNS` 先于写模式判定」 | 取代：解析不出事前放行、事后兜底；只读清单仅用于跳过快照。路径提取规则保留，用于事前轻判（§2.87.4） | 原样生效 |
| §2.64 管辖边界与阻断 reason 双通道输出 | 保留，为判定顺序第 1 步 | 原样生效 |
| R-REF / R-STAGING 硬编码豁免 | **取代**：迁入 `guard.exempt` 内置默认值（§2.88.1） | **同样取代**（四处保守修改之 3） |
| 硬编码白名单中的 `.gitignore` | **取代**：移出白名单，按保护范围来源保护 | **同样取代**（四处保守修改之 1） |
| 白名单 / exempt 先于一切项目内判定 | **取代**：不可豁免项先判（§2.87.2 第 2～4 步） | **同样取代**（四处保守修改之 2） |

断言「`.gitignore` 白名单放行」「R-REF / R-STAGING 硬编码」的旧用例在两种模式下结论都已改变，须改写断言，不再作为回落回归锚；其余旧用例仍作为回落回归锚。

### 2.87.15 追溯

- 来源变更：guard-versioned-content-scope（决策 C01、C05、C06、C07、C09、C10、C11、C12、C13）。
- 需求：「guard 以版本控制内容为保护对象需求」。
- 场景：S09 变更管理（launched 无提案时的判定时序）、S08 同步（hook 注册、Cursor `afterShellExecution`、引擎分发）。
- 根规范：`spec/pretooluse-guard.md`、`spec/cursor-plugin.md`。
- 代码（以合并后规格为准）：`plugin/bin/guard-check`、`plugin/bin/guard-post-check.cjs`、`cli/src/commands/change.ts`、`cli/src/commands/archive.ts`、`cli/src/commands/init.ts`、`plugin-cursor/hooks/runtime.cjs`、`plugin-cursor/hooks/hooks.json`、`cli/src/lib/cursor-adapter.ts`。

## 2.88 版本管理范围配置：两张清单、托管区块与人类确认

### 2.88.0 问题：「不需要立案」的路径没有用户入口，且两种语义被混在一起

修改前，「哪些路径不需要立案」散落在 guard 硬编码白名单与内置豁免（R-REF / R-STAGING）中，用户无法调整；init 从不维护 `.gitignore`。以 git 为基准后，依赖与产物目录未被忽略时仍会被拦截。同时「不入库」与「入库但不需立案」语义不同：`logos/resources/reference/` 在 runlogos 与本仓都有已入库、跨会话共享的文件，若靠 `.gitignore` 放行会让它们从仓库消失。

### 2.88.1 两张清单与配置

单一事实源为 `logos/logos.config.json`：

```json
"guard": {
  "unversioned": ["node_modules/", "dist/"],
  "exempt": ["logos/resources/reference/", "logos/resources/verify/baseline-seed-runs/*/staging/"]
}
```

| 字段 | 语义 | 对 guard 的作用 | 渲染 |
|---|---|---|---|
| `guard.unversioned` | 不入库的忽略模式 | 间接：经 `.gitignore` 托管区块使路径被 git 忽略，按 §2.87.2 第 9 步不保护 | 渲染进 `.gitignore` 托管区块 |
| `guard.exempt` | 入库但写入不需立案的路径 | 直接：§2.87.2 第 6 步 | 不渲染 |

guard 读取 `guard.exempt` 时区分两种情况：

| 情况 | 判定 | exempt 取值 |
|---|---|---|
| **字段缺省**：`guard` 或 `guard.exempt` 不存在 | 正常 | 内置默认（上例两条，与原 R-REF / R-STAGING 等价） |
| **显式写出**（包括空数组 `[]`） | 正常 | 以写出内容为准，用户可删除默认项 |
| **配置损坏**：`logos.config.json` 无法解析，或 `guard` 不是对象、`guard.exempt` 不是字符串数组 | stderr 警告 | 视为 `[]`，不豁免任何路径 |
| 单个条目非法（§2.88.2） | stderr 警告 | 跳过该条目，其余照常 |

- 配置损坏不回落为内置默认：显式 `guard.exempt: []` 之后配置损坏，`logos/resources/reference/x.md` 仍受保护。
- `guard.exempt` 缺省时，`exempt add` 与 `exempt remove` 都先把内置默认物化为显式数组再修改；条目被删光后写入显式 `[]`，不回落内置默认。
- `guard.unversioned` 缺省等同空数组。
- 两份清单内去重、保持插入顺序。

### 2.88.2 条目语法与校验

| 清单 | 合法形式 | 拒绝 |
|---|---|---|
| `exempt` | 项目根相对路径，`/` 分隔；以 `/` 结尾表示目录及其全部后代（按完整路径段匹配），否则为单个文件；`*` 只匹配**一个**路径段，且被匹配的段须满足 `^[A-Za-z0-9][A-Za-z0-9._-]*$` | 绝对路径；含 `..`、`.` 或空段；含 `\`；空串；`/`；单独 `*`；以 `logos/.openlogos-runtime/` 开头；指向忽略规则来源（任意层级 `.gitignore`、`.git/info/exclude`）；位于 `.git/` 下或等于 `.git/`；等于 `logos/logos.config.json`——exempt 不能把它们移出保护 |
| `unversioned` | 单行 gitignore 模式 | 空串；含换行；以 `#` 或 `!` 开头；含 `..` 段 |

匹配示例（`exempt`）：

| 条目 | 路径 | 是否命中 |
|---|---|---|
| `logos/resources/reference/` | `logos/resources/reference/a/b.md` | 命中 |
| `logos/resources/reference/` | `logos/resources/reference-old/a.md` | 不命中（完整段匹配） |
| `logos/resources/verify/baseline-seed-runs/*/staging/` | `logos/resources/verify/baseline-seed-runs/r-01/staging/x.md` | 命中 |
| `logos/resources/verify/baseline-seed-runs/*/staging/` | `logos/resources/verify/baseline-seed-runs/a/b/staging/x.md` | 不命中（`*` 只匹配一段） |
| `logos/resources/verify/baseline-seed-runs/*/staging/` | `logos/resources/verify/baseline-seed-runs/.hidden/staging/x.md` | 不命中（段须以字母或数字开头） |
| `docs/CHANGELOG.md` | `docs/CHANGELOG.md` | 命中 |
| `docs/CHANGELOG.md` | `docs/CHANGELOG.md.bak` | 不命中 |

配置文件中已存在的非法条目：guard 判定时跳过该条目并警告（不扩大豁免，§2.88.1）；CLI 子命令读取时以退出码 1 报告并零写入，提示用户手工修正。

### 2.88.3 `.gitignore` 托管区块

区块格式：

```
# >>> openlogos managed >>>
# 由 openlogos 维护，请用 `openlogos ignore` 修改；区块外内容不会被改动
logos/.openlogos-runtime/
<guard.unversioned 条目，每行一条，按配置顺序>
# <<< openlogos managed <<<
```

| 规则 | 说明 |
|---|---|
| 固定条目 | 只有 `logos/.openlogos-runtime/`；`logos/.openlogos-guard` 是否入库保持各项目现状，不纳入托管区块 |
| 位置 | 只处理项目根 `.gitignore`；无区块时追加到文件末尾（前面补一个空行）；文件不存在时新建仅含区块的文件 |
| 区块外 | 逐字节不变 |
| 行尾 | 沿用文件现有风格：首个换行为 CRLF 则整个区块用 CRLF，否则用 LF |
| 损坏 | 出现多个起始标记、多个结束标记、或只有起始没有结束标记 → fail loud（exit 1），零写入，提示用户手工修复 |
| 幂等 | 渲染结果与现有内容相同 → 不写盘 |
| 写入方 | 只有经宿主审批的 `openlogos ignore add|remove`、按配置重渲染的 `openlogos sync`、以及 init / adopt（§2.88.7）；AI 直接用 Edit / Bash 修改 `.gitignore` 或 `logos/logos.config.json` 属于受保护写入 |

### 2.88.4 `ignore` / `exempt` 子命令行为

```
openlogos ignore add <pattern...>     openlogos exempt add <path...>
openlogos ignore remove <pattern...>  openlogos exempt remove <path...>
openlogos ignore list [--format json] openlogos exempt list [--format json]
```

| 情形 | 行为 | 退出码 |
|---|---|---|
| 参数全部合法，含新条目 | 追加新条目、写盘 | 0 |
| `add` 的条目已存在 | 提示「已存在」，该条目不写 | 0 |
| `remove` 的条目不存在 | 提示「不存在」 | 0 |
| 任一参数非法 | 逐个点名非法参数与原因，**整批**不写 | 1 |
| 缺少参数 / 未知动作 | 输出用法 | 1 |
| `logos.config.json` 缺失或不可解析 | 报错 | 1 |
| 托管区块损坏（仅 `ignore` add / remove） | 报错，配置与 `.gitignore` 均不写 | 1 |

- `guard.exempt` 缺省时，`exempt add` 与 `exempt remove` 都先把内置默认物化为显式数组再修改；删光后写显式 `[]`，不回落内置默认。
- 固定运行时条目 `logos/.openlogos-runtime/`：`ignore add` 它 → 提示「已固定在托管区块中」，不写盘，退出 0；`ignore remove` 它 → 按参数非法处理，退出 1、零写入；`ignore list` 只列 `guard.unversioned`，不列固定条目。
- `ignore` add / remove 同时写 `logos.config.json` 与托管区块：先写配置，后写区块；区块写失败时把配置回滚为写入前的字节，整体表现为零写入。
- `list --format json` 的数据部分为 `{"entries":[{"value":"dist/","source":"config"}]}`；`exempt` 的内置默认项 `source` 为 `default`，显式写出后为 `config`。
- 非 git 仓库：命令照常读写配置与托管区块；`ignore add` 跳过已跟踪统计，并提示「当前目录不在 git 仓库中，guard 新判据不生效」。
- CLI 本身不做审批：用户在终端自行执行（含 Claude Code 中的 `! <命令>`）时直接生效；AI 发起时由 guard 交宿主审批（§2.88.6）。

### 2.88.5 已跟踪文件提示

`ignore add` 写入成功后，对每个新增模式在 git 仓库内按 gitignore 语义列出被该模式命中的已跟踪文件：`git ls-files -z -ci --exclude=<pattern>`。

数量 > 0 时，输出数量、至多 5 个示例路径，以及**按实际匹配文件生成**的移出命令（不把模式本身放进 pathspec，避免 gitignore 语义与 pathspec 语义不一致，如 `/build/`、`*.pyc`）：

| 匹配文件数 | 提示命令 |
|---|---|
| ≤ 20 | `git --literal-pathspecs rm --cached -- <路径1> <路径2> …`，每个路径按 POSIX 单引号转义（`'` 写作 `'\''`） |
| > 20 | CLI 把 NUL 分隔的文件列表写入 `logos/.openlogos-runtime/untrack-<时间戳>.lst`，提示 `git --literal-pathspecs rm --cached --pathspec-file-nul --pathspec-from-file=logos/.openlogos-runtime/untrack-<时间戳>.lst` |

- **不代为执行**；这些文件在移出版本控制前继续受保护（§2.87.2 第 8 步先于第 9 步）。
- `--literal-pathspecs` 保证含空格、`*`、`?`、`[` 的文件名按字面匹配；执行提示命令后恰好移出匹配文件，其他文件不变。
- 示例：模式 `*.pyc` 命中 `a/x.pyc`、`b c/y.pyc`、`lit*.pyc` 三个已跟踪文件时，提示 `git --literal-pathspecs rm --cached -- 'a/x.pyc' 'b c/y.pyc' 'lit*.pyc'`。
- 统计失败（git 调用异常）不影响本次写入结果，只输出「无法统计已跟踪文件」的警告，退出码仍为 0。

### 2.88.6 保护范围变更的人类确认（C14）

**受限命令**：`openlogos exempt add|remove`、`openlogos ignore add|remove`（`list` 不受限）。在任何提案状态下都受限（有活跃提案时同样需要审批），git 判据与回落两种模式下都生效。

**原则**：确认必须来自宿主对**这一次实际工具调用**的原生审批。guard 不采信 AI 在对话中的自述，也不使用任何可被普通工具调用伪造的本地授权文件。

**形态约束**：受限命令必须是独立调用，只允许 `cd <目录> &&` 段前缀，且一条调用中只能有一个受限 openlogos 段；与其他命令组成的复合形态一律 exit 2。

**Claude Code**（PreToolUse，按 hook 输入的 `permission_mode`）：

| `permission_mode` | 处理 |
|---|---|
| `default`、`acceptEdits` | stdout 输出 `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"该命令会改变 guard 的保护范围（<命令原文>），需要您确认后执行"}}`，exit 0；宿主弹出审批，用户批准则执行，拒绝则不执行 |
| `bypassPermissions`、`dontAsk`、`auto`、`plan` | exit 2 阻断 |
| 字段缺失、未知值、非交互运行 | exit 2 阻断 |

依据：Claude Code 官方 hooks 文档说明 `ask` 在 `bypassPermissions` / `dontAsk` 下静默放行、在非交互模式下按 `defer` 处理，这些情况下 `ask` 不能证明用户批准；实施时以真实宿主再核实。

阻断 reason（stderr 与 stdout JSON 双通道）：「当前权限模式（<mode>）下宿主不会弹出确认，无法证明由用户批准。请让用户在终端用 `! <命令原文>` 自行执行，或切换到默认权限模式后重试；不要用对话中的口头同意替代。」复合形态的 reason 见 CLI 交互设计「S40: 版本管理范围配置 — 交互规格」S40-3。

| 情形 | 结论 |
|---|---|
| `default` 模式下 AI 执行 `openlogos exempt add src/` | 返回 `ask`，宿主弹出审批 |
| 用户在审批中批准 | 命令执行，按独立 openlogos 调用处理（§2.87.5） |
| 用户在审批中拒绝 | 命令不执行 |
| `bypassPermissions` / `auto` 模式下同一命令 | exit 2，提示用户用 `!` 自行执行或切换模式 |
| `permission_mode` 字段缺失 | exit 2 |
| AI 在对话中自述「用户已同意」 | 不影响判定 |
| 伪造的本地文件或 hook 输入片段 | 不起作用（guard 不读取任何授权文件） |
| `cd /repo && openlogos exempt add x/ && npm test` | exit 2（复合形态） |
| 用户在终端执行或 Claude Code 中用 `! openlogos exempt add x/` | 不经 guard，直接生效 |

**`--auto` / 无人值守**：通常运行在 `bypassPermissions` / `auto` / 非交互模式下，受限命令被阻断，不另设机制。

**Cursor**：`beforeShellExecution` 对受限命令返回 `{"permission":"ask","user_message":"…","agent_message":"…"}`。宿主在自动运行模式下是否仍弹出审批以真实宿主实测为准；实测不能保证弹出时改为 deny，并在 `spec/cursor-plugin.md` 写明。

**其他宿主**：不能保证人机审批的一律阻断。qoder / workbuddy / zcode 本案不改，其现有判定若放行受限命令，在 `spec/pretooluse-guard.md`「已知限制」中如实写明。

### 2.88.7 init / adopt 技术栈建议忽略（C04）

| 技术栈 | 识别依据（复用 init 项目探测） | 建议条目 |
|---|---|---|
| Node | 项目根存在 `package.json` | `node_modules/`、`dist/`、`build/`、`coverage/` |
| Python | 项目根存在 `pyproject.toml`、`requirements.txt` 或 `setup.py` | `__pycache__/`、`.venv/`、`*.pyc` |
| Rust | 项目根存在 `Cargo.toml` | `target/` |

规则：

- 只建议尚未被忽略的条目：在 git 仓库内以 `git check-ignore -q -- <代表路径>` 判断（目录条目以其目录路径、`*.pyc` 以 `x.pyc` 为代表路径），已被忽略的不列出；非 git 仓库时以条目是否已出现在 `.gitignore` 中为准。
- 多个技术栈同时命中时合并去重，按上表顺序列出。
- 交互环境（stdin 为 TTY）：列出整份建议清单，一次性确认 `[Y/n]`，直接回车算接受；接受则整份写入 `guard.unversioned` 与托管区块，拒绝则一条都不写。`--locale` / `--ai-tool` 参数不跳过此问。
- 非交互环境（无 TTY）：不写入建议条目，只输出可复制的 `openlogos ignore add <条目...>` 命令。
- `logos/.openlogos-runtime/` 不经询问直接写入托管区块并告知（无论交互与否）。
- 托管区块损坏时：init / adopt 在首次写入任何文件之前失败（exit 1），点名 `.gitignore` 与损坏原因，提示手工修复后重试；不留下半套初始化产物。

### 2.88.8 sync 重渲染

- `openlogos sync` 读取 `guard.unversioned`，按 §2.88.3 重渲染托管区块；结果相同则不写盘。
- 托管区块损坏（或配置中存在非法 `guard.unversioned` 条目）时：`.gitignore` 零写入并点名报错，其余同步步骤照常完成，最终退出码 1，并提示「sync 部分完成」。
- sync 只按配置当前内容渲染，不改写 `logos/logos.config.json`。
- sync 是独立 openlogos 调用，事后检查不报告其写入（§2.87.5）。

### 2.88.8a 托管指令中的非方法论文件例外

`init` / `sync` / `launch` 生成的 AGENTS.md / CLAUDE.md 托管指令（「变更管理」段的行为约束）中，「唯一例外：纯 typo 修复、`.gitignore`/`README.md` 等非方法论文件」改为不再包含 `.gitignore`：

zh：

```
- 唯一例外：纯 typo 修复、`README.md` 等非方法论文件；`.gitignore` 与 `logos/logos.config.json` 属于 guard 保护范围配置，需调整忽略或免立案路径时，使用 `openlogos ignore` / `openlogos exempt`：宿主会弹出审批，由用户批准；宿主不弹审批的权限模式下，请用户在终端用 `! <命令>` 自行执行
```

en：

```
- Only exception: pure typo fixes, `README.md` and other non-methodology files; `.gitignore` and `logos/logos.config.json` define guard's protection scope — to change ignored or exempt paths, use `openlogos ignore` / `openlogos exempt`: the host asks the user to approve the call; in permission modes where the host does not prompt, ask the user to run `! <command>` in the terminal
```

指令文本与 guard 判定保持一致：指令不得把 guard 会阻断的写入描述为可直接修改。

### 2.88.9 追溯

- 来源变更：guard-versioned-content-scope（决策 C02、C03、C04、C13、C14；defaults）。
- 需求：「版本管理范围配置（ignore / exempt 与 init 建议忽略）需求」。
- CLI 交互设计：「S40: 版本管理范围配置 — 交互规格」「S01 / S20: 技术栈建议忽略 — 交互规格」。
- 场景：S40 版本管理范围配置（新增）、S01 初始化、S20 存量接入、S08 同步。
- 根规范：`spec/logos.config.schema.json`（`guard.unversioned` / `guard.exempt`）、`spec/pretooluse-guard.md`（保护范围变更的宿主审批）。
- 代码（以合并后规格为准）：新增 `ignore` / `exempt` 命令、`cli/src/index.ts` 注册与帮助、`cli/src/commands/init.ts`、`cli/src/commands/adopt.ts`、sync 链路。

## 2.89 Claude Code 项目回复语言设置托管

### 2.89.0 问题：语言约束只停留在会话上下文里

OpenLogos 约束 AI 输出语言的两处机制——`generatePolicyMdc` 按 `locale` 生成的 CLAUDE.md / AGENTS.md「语言策略」段、SessionStart hook 输出的 `Language Policy` 一行——都是会话上下文中的普通文字。长会话发生上下文压缩后，压缩摘要不一定保留这条规则，回复语言随之漂移（runlogos 实测：一次压缩后英文回复占多数，每轮注入的 CLAUDE.md 没能拉回）。

Claude Code 的官方设置 `language` 会在每轮系统提示词中生成 `# Language` 一节，不进对话历史、不受压缩影响。OpenLogos 已在 `deployClaudeCodePlugin(root, locale)` 链路里幂等合并项目 `.claude/settings.json` 的 hooks，`locale` 在该处已可用，但从未写入 `language`。

### 2.89.1 取值映射与事实源

| 项目 `locale`（`logos/logos.config.json`） | 写入 `.claude/settings.json` 顶层 `language` |
|---|---|
| `zh` | `"chinese"` |
| `en` | `"english"` |

- 项目 `locale` 是唯一事实源，与 CLAUDE.md 语言策略段、SessionStart 语言提示同源；不读取用户系统区域。
- OpenLogos **托管值集合**固定为 `{"chinese", "english"}`，按字符串精确比较（区分大小写）；`"Chinese"` 等不在集合内的写法一律视为自定义值。
- 两种 locale 都写（决策 C01）：语言策略对 zh / en 对称，只写 zh 会让 en 项目里用中文提问的开发者得到中文回复。

### 2.89.2 合并规则

在合并项目 `.claude/settings.json` 的同一处按下表处理顶层键 `language`（决策 C02、C03）：

| # | 现状 | 处理 | 是否写盘 |
|---|---|---|---|
| 1 | 文件不存在 | 随既有骨架一起创建：SessionStart hook 骨架创建之后，同一轮合并写入 `language` | 是 |
| 2 | 文件合法、无 `language` 键 | 写入当前 locale 的映射值（追加为顶层末尾键） | 是 |
| 3 | `language` 等于当前 locale 的映射值 | 不动 | 否 |
| 4 | `language` 是托管值集合中的另一个值 | 按当前 locale 更新（覆盖 `logos.config.json` 改了 locale 的情况） | 是 |
| 5 | `language` 是其它值（含不在集合内的字符串、非字符串值如数字或 `null`） | 保留不动，并输出一行自定义值提示（见 §2.89.4） | 否 |
| 6 | 文件不是合法 JSON，或顶层不是对象 | 沿用 `mergeClaudeSettings` 既有容错：原样保留文件、跳过合并，不抛错，其余同步步骤照常 | 否 |

保真与幂等口径：

- 只在发生变更时写文件；写回方式与 hook 合并相同，按 §2.105.4「写回方式」做最小文本编辑：键缺失时只在顶层对象末尾插入 `"language": "<映射值>"` 成员（连同必要的分隔逗号，缩进与换行风格取自相邻顶层成员）；需要更新时只替换既有 `language` 值的字符串字面量。不把 settings.json 解析后整文件重新序列化（fix-claude-hook-windows-powershell-fallback，评审 delta-r2 F3）。
- 写入 `language` 不改变其它 JSON 字段的值、不改变用户 hook 条目及其相对顺序；既有托管 hook（SessionStart / PreToolUse / PostToolUse / PostToolUseFailure / Stop）仍按 §2.62.2 与既有事后检查 hook 合并规则维护。
- 首次写入 `language` 时，`language` 片段之外的字节（含其它键的缩进、紧凑格式与用户 hook 条目的 Unicode 转义写法）一律不变；与同一次 init / sync 中的 hook 合并叠加后，最终文件同样只在托管片段与 `language` 片段上与原文不同。
- 没有其它待同步变化时，重复运行 `init` / `sync` 不写盘，`.claude/settings.json` 字节不变。

### 2.89.3 部署位置：恒部署路径

- `language` 合并必须位于 Claude 资产的**恒部署路径**内，与 `deployClaudeGuardAssets` 中 SessionStart / PreToolUse / 事后检查 hook 的合并同属一轮，**不得**放在 commands 幂等 skip（`.claude/commands/openlogos/` 已有文件即提前返回）之后——否则存量项目的 `sync` 永远走不到这一步。
- 执行顺序：SessionStart 合并（负责创建骨架）→ PreToolUse 合并 → 事后检查 hook 合并 → `language` 合并。实现可新增 `mergeClaudeLanguageSetting(root, locale)`，或扩展既有合并函数接收 `locale`；以本节语义为准。
- 适用命令与 Claude 资产部署一致：`init`、`adopt`、`sync`、`launch` 以及 `init` 追加 AI 工具目标，全部经 `deployAiToolAssets` → `deployClaudeCodePlugin(root, locale)` 生效；仅当 AI 工具包含 `claude-code` 时执行，非 Claude 宿主项目不触碰 `.claude/settings.json`。
- 只写项目共享设置 `.claude/settings.json`；不读写 `.claude/settings.local.json`，不写用户级 `~/.claude/settings.json`。

### 2.89.4 输出

- 规则 1～4、6 不新增输出行；写入或更新是否发生，计入既有 Claude hooks 更新结果（`hooksUpdated`）。
- 规则 5 每次运行输出一行提示（按项目 locale，`<值>` 为该值的 JSON 序列化）：

zh：

```
  ℹ 项目 .claude/settings.json 的 language 为自定义值 <值>，未改动
```

en：

```
  ℹ Project .claude/settings.json language is a custom value <value>; left unchanged
```

- 该提示不受 commands 幂等 skip 影响，也不改变退出码。

### 2.89.5 生效边界

- Claude Code 的设置优先级中，项目本地设置、命令行参数与托管策略设置可以覆盖项目共享设置。OpenLogos 只写项目共享设置、不覆盖更高优先级配置；效果限定于未被更高优先级配置覆盖的情形。
- 「已写入项目默认值」与「宿主当前采用该值」是两件事：单元 / 场景测试证明前者；后者在发布确认时于没有更高优先级语言覆盖的隔离项目中，经已安装 CLI 执行 sync 后人工确认一次（中文、英文分支各一次），记录 Claude Code 版本。
- `language` 设置大大加强约束但不能保证百分之百遵守；长会话仍建议定期 `/clear` 或新开会话。

### 2.89.6 零回归边界

- CLAUDE.md / AGENTS.md 的「语言策略」段（`generatePolicyMdc`）与 SessionStart hook 的 `Language Policy` 提示保持不变。
- 既有 hooks 合并语义（新旧 command 迁移、matcher 校正、用户条目保真、损坏 JSON 跳过）保持不变。
- guard 对 `.claude/settings.json` 的保护口径不变（§2.87.2 受保护判定表中该文件仍为「不保护」）。
- 其它 AI 工具（Codex、OpenCode、Cursor、ZCode、Qoder、WorkBuddy）的资产部署不受影响。

### 2.89.7 验收

- UT-S08-79～UT-S08-83（写入与骨架创建、托管值跟随、自定义值保留并提示、损坏容错、幂等与恒部署路径）。
- ST-S08-42～ST-S08-43（zh 存量项目真实 sync 端到端、locale 切换后 sync 跟随与自定义值保留）。

### 2.89.8 追溯

- 来源变更：sync-claude-response-language（决策 C01、C02、C03）。
- 需求：「Claude Code 项目回复语言设置托管需求」。
- 场景：S08「S08 sync 合并 Claude Code 项目回复语言设置时序」；init / adopt / launch 经同一部署链路生效。
- 关联规格：§2.62（Claude hook 注册形态与 sync 托管 guard 资产）、§2.87（guard 受保护判定）。
- 代码（以合并后规格为准）：`cli/src/commands/init.ts`（`deployClaudeCodePlugin` / `deployClaudeGuardAssets` 链路、i18n 提示文案）。

## 2.90 change-lint L5 部署方案覆盖

### 2.90.0 问题：部署方案缺失到部署节点才暴露

L5 原先只核对「proposal 部署声明 × tasks `[deploy]` 段在场」。提案 `sync-claude-response-language` 声明「是否需要部署：是」、`[deploy]` 段非空，但 `[delta]` 里没有更新部署方案的任务，已合并部署方案 `core-01-deployment-plan.md` 也没有对应发布章节。L5 照常通过，规格、代码、验收一路走完，直到 RunLogos run `drv-mv0catr7-71m7` 的 deploy 节点，部署 Agent 才因「部署方案未声明版本、制品、隔离验证与回滚步骤」三次拒绝执行。此时规格已合并，OpenLogos 没有重开已合并提案的入口，只能收尾归档、另立发布提案。

部署方案写清楚和需求写清楚是同等的提案义务：需要部署的提案，必须在提案阶段说明按哪份部署方案部署。本节把这条义务变成 L5 的机器判定，在提案阶段由写提案的一方补齐。

### 2.90.1 适用范围

- 判定只在 `resolveProposalDeploymentDecision` 返回 `deployment_decision_source = 'proposal'` 且 `deployment_required = true` 时进行，即 `proposal.md`「部署影响」段明确写了「是否需要部署：是」。
- 其余情形一律判为「不适用」，不产生新违规：proposal 声明无需部署；部署影响段缺失或无法解析，按 `tasks` / `module-default` / `legacy-fallback` 回退得出的决策（历史提案）。
- 「部署决策冲突」（`deployment_decision_conflict`）的判定、message 与 fix_hint 逐字不变（决策 C03）。两项判定互相独立：声明需要部署但缺 `[deploy]` 段的提案，冲突与覆盖问题各报一条。
- 部署影响段字段解析沿用既有中文字段解析器（`- <字段>：<值>`，全角或半角冒号）。它只识别中文字段名，因此 en 模板提案的部署决策本就走回退路径，本判定同样不适用，与既有部署决策解析的覆盖面一致。

### 2.90.2 两种满足方式

满足以下任一即为「已覆盖」（决策 C02）：

**(a) 本提案更新部署方案（delta 覆盖）**，满足其一即可：

1. `tasks.md` 的 `[delta]` section 中至少有一条 checkbox 条目（勾选与否不限），文字含路径片段 `deltas/prd/3-technical-plan/3-deployment/`。其它 section（如 `[deploy]`）出现该路径不算。
2. 提案目录 `deltas/prd/3-technical-plan/3-deployment/` 下至少有一个被共享 delta 分类器判为 `mergeable` 的文件。判定复用 L6 的同一分类器：越界、symlink 逃逸、非常规文件等不算。

**(b) 引用已合并部署章节（引用覆盖）**：`proposal.md`「部署影响」段写一行

```markdown
- 部署方案依据：<已合并部署方案中的章节标题>
```

解析与定位规则：

- 值先去首尾空白；若整体被一对 `「」` 或一对反引号包裹，去掉这一层包裹。值为空视为未声明。
- 在 `logos/resources/prd/3-technical-plan/3-deployment/` 下全部 `.md` 文件（不递归子目录）中查找标题，标题收集复用既有共享标题扫描（与 delta 锚解析同一实现，代码围栏内的 `#` 行不算标题）。标题文字（去掉 `#` 前缀与首尾空白）与值**逐字相等**才算命中，大小写与全半角都不做归一。
- 恰好命中 1 处 → 引用已解析；命中 0 处 → `not_found`；命中 2 处及以上 → `ambiguous`（例如「回滚策略」这类在多个版本章节中重复的小标题，应改写为所在版本章节的标题）；字段在部署影响段出现 2 次及以上 → `duplicate`。
- 部署方案目录不存在时，任何引用都按 `not_found` 处理，不报操作错误。

### 2.90.3 结论与违规码

`evaluateDeploymentPlanCoverage` 的结论（`status`）只有以下取值：

| status | 条件 | L5 违规 |
|---|---|---|
| `not_applicable` | 不满足 §2.90.1 的适用条件 | 无 |
| `covered_by_delta` | 满足 (a)（此时不再解析「部署方案依据」，该行可写任意说明文字） | 无 |
| `covered_by_reference` | 不满足 (a)，声明了「部署方案依据」且引用已解析 | 无 |
| `reference_unresolved` | 不满足 (a)，声明了「部署方案依据」但未解析（`not_found` / `ambiguous` / `duplicate`） | `deployment_plan_reference_unresolved` |
| `missing` | 不满足 (a)，且未声明「部署方案依据」 | `deployment_plan_missing` |

判定顺序固定为先 (a) 后 (b)：本提案自己更新了部署方案时，部署方案以本提案的 delta 为准，「部署方案依据」一行只是给人看的说明，不参与判定（本提案 `deploy-plan-gate-release-0-15-19` 即此形态）。只有不更新部署方案、靠引用沿用已合并章节时，引用才必须逐字解析。两个违规码互斥，同一提案最多报其中一个。

L5 推送的违规（`path` 均为提案的 `proposal.md` 相对路径）：

| code | message | fix_hint |
|---|---|---|
| `deployment_plan_missing` | `proposal.md 声明需要部署，但本提案既未更新部署方案，也未说明沿用哪一节已合并部署方案` | `二选一：在 tasks.md 的 [delta] 增加一条部署方案任务，如「- [ ] 产出 delta 文件到 \`deltas/prd/3-technical-plan/3-deployment/<模块>-01-deployment-plan.md\` — 新增本次发布章节」；或在 proposal.md「部署影响」写「- 部署方案依据：<已合并部署方案中的章节标题>」` |
| `deployment_plan_reference_unresolved` | `部署方案依据「<值>」<原因>`；原因为 `在 logos/resources/prd/3-technical-plan/3-deployment/ 中找不到同名标题`、`命中 <N> 处标题，无法确定指哪一节` 或 `在部署影响段出现了 <N> 次` | `把「部署方案依据」改为已合并部署方案中逐字存在且唯一的章节标题（通常是版本发布章节的 ## 标题），只写一行；或删除该行，改为在 [delta] 增加部署方案任务` |

人读输出中，L5 通过时的 ✓ 行文字保持不变；违规时按既有三段式（缺什么 / 在哪补 / 补成什么样）展开，示例见 CLI 交互设计 §2.42。

### 2.90.4 实现单点与消费方

- **唯一判定**：`cli/src/lib/proposal-lifecycle.ts` 新增 `evaluateDeploymentPlanCoverage(root, proposalDir, decision)`，与既有部署决策解析放在一处，返回 `{ status, reference, reference_problem, hits }`。它只读，不写任何文件；部署方案文件不可读时按既有口径报操作错误 `artifact_unreadable`（exit 1）。
- **L5（change-lint）**：调用上述判定并按 §2.90.3 推送违规，不自行解析 tasks、delta 或部署方案。
- **Plan Package（status / next / flow）**：`evaluatePlanPackage` 对**非历史提案**（无 `PLAN_APPROVED` / `SPEC_MERGED` / `MERGED` / `VERIFY_PASS` 等历史 marker）消费同一判定，与既有 `tasks_deployment_conflict` 的投影方式同构：
  - `missing` → tasks 问题 `tasks_deployment_plan_missing`：`path` 为 `tasks.md`，`section_id: delta`，`expected: 部署方案 delta 任务或部署方案依据`，message 为「需要部署的提案没有说明按哪份部署方案部署。」，fix_hint 为「在 [delta] 增加部署方案任务，或在 proposal.md「部署影响」写「- 部署方案依据：<已合并部署方案中的章节标题>」。」；
  - `reference_unresolved` → proposal 问题 `proposal_deployment_plan_reference_unresolved`：`path` 为 `proposal.md`，`section_id: deployment`，`actual` 为引用值，message 与 fix_hint 同 §2.90.3 中 `deployment_plan_reference_unresolved` 的对应文字。
  
  因此对非历史提案，change-lint 的 L5 违规与 `plan_package.ready=false` 同时成立，`next` 不会在 lint 失败时给出 `ready-to-delta`（评审 F1）。
- **change-lint 中的聚合口径（delta 评审 F5）**：change-lint 的 L0 沿用既有规则，把 Plan Package 的全部 issues 逐条推为 L0 违规，**不对上述两个新问题码做过滤或去重**。因此非历史提案的同一缺口在 change-lint 中出现两条违规：L0（Plan Package 投影）与 L5（覆盖判定），`violations.length` 与人读末行「N 项违规」都按两条计。这与既有部署冲突同时报 L0 `tasks_deployment_conflict` 与 L5 `deployment_decision_conflict` 的方式相同。两条都来自同一个 `evaluateDeploymentPlanCoverage` 结论，不存在一条报、一条不报的情形；历史提案只有 L5 一条（见下条）。
- **历史提案**：Plan Package 按既有规则对历史提案不追加问题、不回退前沿（S35 EX-10.1）；change-lint 的 L5 恒生效，仍会报出。这与既有 `deployment_decision_conflict` 的投影边界一致。已越过 plan 的进行中提案可在部署影响段补「部署方案依据」或（merge 前）补部署方案 delta 来消除违规。

### 2.90.5 零回归边界

- 无需部署的提案、按回退路径得出部署决策的历史提案：L5 输出与退出码逐字不变。
- `deployment_decision_conflict` 的判定条件、message 与 fix_hint 逐字不变。
- L5 通过时人读 ✓ 行文字与 JSON 中的既有字段不变；只在违规时新增两个违规码与两个 Plan Package 问题码（均为新增，不改既有码语义）。
- 其它检查项（L1～L4、L6～L8 及 warning）不受影响；change-lint 只读红线不变（运行前后项目根零写入）。

### 2.90.6 已知边界（如实记录）

- **生产方规则尚未同步（评审 F2）**：`skills/change-writer/SKILL.md` 与 `spec/tasks-spec.md` 仍写着「需要部署时必须产出部署方案 delta」，没有提到 (b)。本提案不改这两处，(b) 目前只由 L5 的 fix_hint 告知写提案的一方。两条路径对 L5 都合格；生产方规则与根规范的口径统一，以及提案模板是否增加「部署方案依据」字段，另立提案处理。在此之前，评审方不应以「未产出部署方案 delta」为由否决一个引用已解析的提案。
- **只判「有没有说明」，不判「说明得对不对」**：引用的章节是否真的适用于本次发布，仍由提案评审与部署执行方确认。
- **不检测 `[deploy]` 任务中的跨仓库操作**：通用判定困难、误报风险高；部署方案通则写明「不改写其他仓库」，由评审把关。
- **en 模板提案不覆盖**：原因见 §2.90.1 最后一条。

### 2.90.7 验收

- UT-S35-216～UT-S35-224（缺方案报违规、delta 任务与 delta 文件两种覆盖、引用解析与三种未解析形态、不适用与冲突回归、Plan Package 投影一致、历史提案边界、只读与操作错误、判定单点）。
- ST-S35-38～ST-S35-39（以 `sync-claude-response-language` 原始提案为夹具的事故端到端、CLI 人读与 JSON 输出及 next 投影）。
- 安装态：SMOKE-core-224。

### 2.90.8 追溯

- 来源变更：deploy-plan-gate-release-0-15-19（决策 C02、C03；评审 F1、F2）。
- 事故：RunLogos run `drv-mv0catr7-71m7` deploy 节点三次拒绝；来源提案 `sync-claude-response-language`。
- 相关节：§2.30（change-lint 检查项矩阵与输出契约）、§2.43（Plan Package 统一完成合同）。
- CLI 交互设计：§2.42「change-lint L5 部署方案覆盖违规体验」。
- 场景：S35「L5 部署方案覆盖判定」。
- 代码（以合并后规格为准）：`cli/src/lib/proposal-lifecycle.ts`、`cli/src/lib/change-lint.ts`、`cli/src/lib/plan-package.ts`。

## 2.91 verify / smoke 沙箱复用与增量同步

> 来源变更：verify-sandbox-reuse-0-16-1（决策 C01～C05）。本节在 §2.9「verify / smoke 沙箱执行策略」之上新增**复用模式**；§2.9 的隔离不变量（symlink 拓扑与 realpath containment、运行期 OS 写保护与能力分层、非白名单写入审计、白名单定点回收、依赖目录豁免、`sandbox.infos` 信息通道）在复用模式下**逐条照旧生效**，本节只替换「建沙箱 → 复制工作区 → 删沙箱」三步。

### 2.91.1 背景与目标

一次性沙箱每次执行都 `mkdtemp` 随机目录、`cpSync` 全量复制工作区（默认不保留 mtime）、执行后 `removeTree`。构建工具（cargo fingerprint / dep-info、tsc `.tsbuildinfo`、vite 等）的增量机制依赖「路径稳定、mtime 保真、产物留存」三个条件，一次性沙箱三者全破，导致每次 verify / smoke 都全量重编；8 GB 级工作区还要每次整份复制再整份删除。

复用模式的目标是**恢复构建工具自身的增量条件**，而不是由 CLI 或 AI 判断哪些包需要重编：是否重编始终由项目自己的构建工具按其依赖图决定，verify 门禁的判定逻辑不变。

### 2.91.2 配置

`verify` 与 `smoke` 节点各新增两个可选字段（字段定义的权威文本见 `spec/test-results.md`「沙箱复用配置」）：

| 字段 | 类型 | 默认 | 语义 |
|---|---|---|---|
| `sandbox_reuse` | boolean | `true` | 仅在 `sandbox_mode` 为 `auto` / `always` 时生效；`false` 时走一次性临时沙箱，行为与引入本节前逐字一致 |
| `sandbox_cache_paths` | string[] | `[]` | 工作区相对路径；声明的路径归沙箱所有，跨运行留存，同步时既不从工作区复制也不删除 |

- 默认值在**读取时**补齐；`openlogos sync` / `init` **不**向配置写入这两个字段。
- `sandbox_mode=off` 时两个字段不起作用，行为不变。

### 2.91.3 持久沙箱身份与工作区世代

- **项目目录**：`<sandbox_root>/openlogos-cli-sandbox-reuse-<项目根 realpath 的 SHA-256 前 16 位十六进制>/`。同一项目的 verify 各阶段与 smoke 共用；不同项目互不相干。
- 项目目录下：
  - `lock/`：世代锁记录（§2.91.6）。
  - `ws-<世代号>/`：工作区世代，含 `workspace/`（工作区镜像，命令的 cwd）与 `sync-manifest.json`（同步清单，§2.91.4）。运行写保护 profile 等执行器私有文件写在世代目录内、`workspace/` 之外。
- 运行结束**不删除**当前世代。项目目录位于项目根之内时按「无法创建沙箱」处理（`auto` 降级为非隔离执行并告警，`always` 失败），与一次性沙箱复制进自身子目录失败的口径一致。

### 2.91.4 镜像同步规则

每次命令执行前，把工作区镜像同步到当前世代的 `workspace/`：

1. **遍历**：对工作区逐项 `lstat`（不跟随 symlink），跳过 `sandbox_cache_paths` 命中的路径（§2.91.5）。
2. **普通文件——跳过复制必须有内容一致性依据，元数据只作快速筛选**：
   - 每次同步完成后，以「临时文件 + 原子 rename」写入 `sync-manifest.json`：`schema` 版本、清单写入时刻，以及逐个普通文件的**两侧 stat 指纹**——工作区源文件与沙箱副本各一份，均含 `dev`、`ino`、`size`、`mtime`（纳秒）、`ctime`（纳秒）、`mode`。
   - 下次同步时，某文件**仅当**两侧当前指纹都与清单记录逐项相等，**且**两侧 `ctime` 均早于「清单写入时刻 − 2 秒」（racy 判定，排除粗粒度时间戳文件系统上的同刻改写），才视为未变并跳过。
   - 其余情况——任一侧指纹不同、处于 racy 窗口、清单缺失 / 损坏 / `schema` 不符 / 不含该文件——两侧均存在时一律**判定内容**：大小不同直接判为不同，大小相同则**逐字节比较**；不同才复制，相同则不重写字节（见下「元数据整定」）。沙箱侧不存在时直接复制。`reuse.content_compared` 计入的正是「两侧均存在、未能凭指纹跳过而判定内容」的文件数。
   - 依据：`ctime` 由内核在内容写入与元数据写入（含 `utimes` 恢复 mtime）时更新，用户态无法回设。「工作区等长改写并保留 mtime」与「上轮命令在沙箱副本中等长改写并恢复 mtime」两种情形都会改变 `ctime`，必然进入内容比较。
   - 复制：先写同目录临时文件，再原子 rename 到目标。
   - **元数据整定（内容同步之后、对每个参与判定或复制的普通文件执行）**：内容相同的文件不重写字节、不更换 inode；但只要副本的 `mode` 或 `mtime` 与源文件不同，就对已 `lstat` 确认为普通文件的副本**原位**恢复（`chmod` 设为源 `mode`、`utimes` 设为源 `mtime`），不经由 symlink。整定完成后才采集副本的最终 stat 指纹写入清单。只有内容与应镜像的元数据（`mode`、`mtime`）都已一致时才完全不动。因此上轮命令只改权限（如 `chmod +x`）或只改 mtime（如 `touch`）的副本，下一轮都被还原为工作区的权限与 mtime，且 inode 不变、字节不重写。
3. **symlink**：按原始目标字面量重建（与 `cpSync` 的 `verbatimSymlinks` 同语义）；目标字面量相同则不动。
4. **目录**：缺失则创建；权限位与工作区一致。
5. **删除多余**：沙箱中存在而工作区没有的条目（不在缓存路径内）一律删除。
6. **类型不一致**（文件 / 目录 / symlink 互变）：先删除沙箱侧条目再按工作区类型创建。
7. **不跟随 symlink**：同步自上而下处理，每一级先 `lstat` 校验；删除与写入都不经由沙箱侧既有 symlink 到达别处，递归删除不跟随链接。
8. **特殊文件**（socket、FIFO、设备）：与一次性沙箱 `cpSync` 的失败口径一致，按「无法创建沙箱」处理。
9. 同步中途失败：按「无法创建沙箱」处理；由于清单只在同步完成后写入，下次同步对不一致的条目自然进入内容比较，同步自愈。

同步只对命令可见的输入负责，不改变任何门禁判据。verify 在执行前把结果文件清空（§2.7），清空后的状态经同步进入沙箱；结合 §2.91.6 的「旧写入者存活检查」（只有确认上一轮命令进程组已空、且不存在带该世代运行标记的存活进程的世代才可复用），上次运行及其后代写出的结果不会被回收为本次结果。

### 2.91.5 缓存路径

- `sandbox_cache_paths` 每项是工作区相对路径，规范化后命中的条目及其子树**归沙箱所有**：同步时不从工作区复制、不删除，跨运行留存；首次运行时从空开始（不从工作区复制初值）。典型取值：Rust 项目的 `target`、`src-tauri/target`。
- **非法项被忽略并输出诊断**（写入 `sandbox.diagnostics`，`sandbox.status` 至少为 `warn`），该路径按普通镜像路径处理：绝对路径；规范化后含 `..`；为空或等于项目根；与任一白名单结果路径（verify：`result_path`、`regression_result_path`、`incremental_result_path`、`logos/resources/verify/acceptance-report.md`；smoke：`result_path`）**相同、为其祖先或为其后代**——防止旧结果文件跨运行留存后被回收。
- **缓存路径不豁免写入审计**：命令对缓存路径的写入按非白名单写入审计（`auto` 告警、`always` 失败），与一次性沙箱同口径；不开放项目级通用 allow-path（沿用 §2.9 依赖目录豁免的既有决策）。
- 缓存路径内的内容同样参与启动前逃逸 symlink 扫描。

### 2.91.6 世代锁与并发

- **记录**：`lock/gen-<12 位补零世代号>`，内容为 JSON `{token, pid, ws}`，`ws` 是**本世代实际使用的工作区世代目录名**；释放标记为 `lock/gen-<世代号>.released`（内容 `{token, ws, pgid, run_tag}`）或 `lock/gen-<世代号>.tainted`（内容 `{token, ws, pgid, run_tag, reason}`）。当前锁 = 最大世代号的记录。
- **先定目标、再发布（目标世代与锁记录原子绑定）**：读出最大世代号 N 并按下文判定得出本轮分支后，**在发布锁记录之前**确定本轮目标工作区世代：`reused` 取 `gen-N` 记录的 `ws`；`created` / `recovered` / `fresh` 取新名 `ws-<N+1 的 12 位补零号>`。把含该目标 `ws` 的完整记录写入临时文件，再以 `link()` 原子创建 `gen-<N+1>`——目标已存在即失败，内容与排他创建同时生效，不存在「已创建未写完」窗口。同号竞争只有一方成功；失败方重读后按占用处理。**只有发布成功后**才创建 / 清空 / 同步目标世代目录，或删除被 fresh 替换的旧世代；发布后不再改写锁记录，`released` / `tainted` 标记中的 `ws` 必须等于记录的 `ws`。
- **目标世代目录缺失**（`reused` 时目录已被用户删除）：按空目录全量同步，`state` 记为 `created`，锁记录 `ws` 不变。
- **发布后、同步完成前中断**（CLI 被杀）：该世代未释放、持有者 pid 不存在，下次按判定 4 处理——新建世代，半成品目标世代若已存在则列入 `abandoned`，不会从不一致的记录恢复错误目标。
- **已用世代号永久占位**：任何锁记录（`gen-<N>`、`gen-<N>.released` 与 `gen-<N>.tainted`）在 CLI 中都不删除、不复用、不压缩。持有过期观察的延迟申请者只能命中已存在的编号而失败，不会凭旧观察进入持久工作区。只有用户确认无进程使用后手动删除整个项目目录，锁记录才随之清除。
- **判定**（以最大世代 N 为准）：
  1. 不存在任何记录 → 获取 `gen-1`，新建工作区世代（`created`）。
  2. `gen-N.released` 存在，且发布前对其目标世代复查「旧写入者存活检查」通过（见下）→ 获取 `gen-<N+1>`，沿用 `gen-N` 记录的工作区世代（`reused`）。复查不通过或无法完成 → 按判定 5 处理。
  3. 未释放，且记录不可解析、`pid` 存活或 `pid` 探测报错（无法确认）→ **不同步、不删除**，本次退回一次性临时沙箱（`busy-fallback`）。
  4. 未释放，且 `pid` 确认不存在（持有者非正常退出）→ 获取 `gen-<N+1>`，**新建空的工作区世代全量同步**（`recovered`）。旧世代中可能仍有父进程退出后存活的测试 / 编译后代在写，CLI 绝不对旧世代同步、改写或删除；旧世代列入 `sandbox.reuse.abandoned`，由用户确认无进程使用后手动清理。旧后代只会写进被弃用的世代，不会进入本轮的基线、审计与回收。
  5. `gen-N.tainted` 存在（上一轮命令正常结束，但旧写入者存活检查未通过或无法完成），或判定 2 的复查不通过 → 获取 `gen-<N+1>`，新建空的工作区世代全量同步（`recovered`），旧世代列入 `abandoned`，处理与判定 4 相同。
- **旧写入者存活检查（进程组 + 运行标记，复用与删除的唯一安全事实）**：复用模式下，执行器把命令置于**独立进程组**（POSIX `setsid` / `detached` 语义，`pgid` 即命令 shell 的 pid），并把 CLI 收到的 SIGINT / SIGTERM / SIGHUP 转发给该进程组，终端中断行为与一次性沙箱一致；同时向命令环境注入**运行标记** `OPENLOGOS_SANDBOX_RUN=<目标世代目录绝对路径的 SHA-256 前 16 位>`（`run_tag`）。进程的初始环境块由子进程继承，脱离进程组（`setsid`、Node `spawn(..., {detached:true})`、double-fork 守护化）不会去掉它。某世代的检查**通过**当且仅当两项同时成立：
  1. `kill(-pgid, 0)` 报告该进程组已无成员；
  2. 运行标记扫描找不到任何仍存活、初始环境含该世代 `run_tag` 的进程——macOS 以 `ps -E -ww -A -o pid=,command=` 读取同用户进程的初始环境，Linux 读取 `/proc/<pid>/environ`；扫描只匹配完整的 `OPENLOGOS_SANDBOX_RUN=<run_tag>` 片段。
  - 命令主进程退出、写入审计与回收完成后执行检查：通过 → 写 `released`（记录 `pgid`、`run_tag`）；不通过或任一项无法完成（探测 / 扫描报错）→ **不杀进程、不删除目录**，写 `tainted`；本轮结果照常按本轮规则回收（写入者均属本轮命令），下一轮按判定 5 新建世代，旧世代保留并列入 `abandoned`。
  - 下一轮在发布锁记录前对 `released` 世代**复查同一检查**（判定 2），覆盖「释放后才启动或才被调度」的旧后代；`--fresh-sandbox` 删除旧世代也以同一复查为唯一条件（§2.91.7）。
  - 执行器不终止命令留下的后台进程，避免改变用户命令的运行语义；需要它们退出的项目应在测试脚本内自行清理。
- **释放**：只由持有者在命令结束、写入审计、白名单定点回收与旧写入者存活检查**全部完成后**，以排他创建 `gen-<本世代号>.released` 或 `gen-<本世代号>.tainted` 标记（二者互斥，只写其一）。释放从不删除任何锁记录，旧持有者因此无法使新持有者的锁失效。持有者被强杀则不释放，下次按判定 4 处理。
- **无法复用的环境**（`state=unsupported`，退回一次性临时沙箱，`sandbox.infos` 给出一条信息级说明，不影响 `sandbox.status`）：`sandbox_root` 所在文件系统不支持 `link()`（如 exFAT）；当前平台不具备进程组探测或运行标记扫描能力（如 Windows）——此时无法完成旧写入者存活检查，为避免每轮都弃用世代累积磁盘，直接不复用。
- **威胁模型边界**：检查覆盖命令的全部后代，包括脱离进程组的后台进程与守护进程——它们仍带着继承来的运行标记。唯一不覆盖的是**以清空或改写后的环境重新 exec、刻意隐藏来源**的同用户进程；这类进程同样可以在任何沙箱模式下直接改写真实工作区的结果文件，verify 从未、也无法以文件系统手段防御，属于验收器之外的威胁模型。普通测试与构建工具启动的后台进程都在检查范围内，验收结论不依赖用户事后关闭复用。

### 2.91.7 `--fresh-sandbox`

- `openlogos verify` 与 `openlogos smoke` 新增参数 `--fresh-sandbox`。目标世代按「先定目标、再发布」取新名 `ws-<N+1>` 并写入锁记录，发布成功后**新建空的工作区世代**并全量同步（缓存路径从空开始），`reuse.state=fresh`；下一轮普通运行读到的 `gen-<N+1>.ws` 即该新世代，直接复用。
- 被替换的上一世代**仅当**其最后一次释放为 `released` 且发布前复查「旧写入者存活检查」通过（与判定 2 同一安全事实：进程组已空且无带该世代运行标记的存活进程）时才删除，删除发生在新锁记录发布成功之后；`tainted`、未释放（判定 4、5）或复查不通过时保留并列入 `abandoned`。锁被占用或无法确认时与普通运行一样退回一次性沙箱，绝不删除他人或旧写入者正在使用的世代。
- `sandbox_reuse=false` 或 `sandbox_mode=off` 时该参数无效果，不报错。

### 2.91.8 可观测性

- JSON 的 `sandbox` 对象新增可选字段 `reuse`（`sandbox_mode=off` 时不出现），字段定义见 `spec/cli-json-output.md`「verify / smoke `sandbox.reuse` 沙箱复用字段」：`{ enabled, state, dir, generation, copied, removed, content_compared, sync_ms, abandoned }`，`state ∈ created | reused | recovered | fresh | busy-fallback | unsupported | disabled`。
- verify 多阶段（回归 + 增量）时，`sandbox.reuse` 取最后一次执行阶段的值。
- 文本输出在沙箱摘要下经 `sandbox.infos` 通道以 `ℹ️` 输出一行复用摘要（状态、世代目录、复制 / 删除 / 内容比较数、同步耗时）；存在 `abandoned` 时另起一行列出路径并提示确认无进程使用后手动清理。复用摘要不影响 `sandbox.status`，不进入 `sandbox.diagnostics` 与 `pre_run.diagnostics`。
- `sandbox.root` 在复用模式下为当前世代目录。

### 2.91.9 零回归边界

- `sandbox_mode=off`：行为与输出逐字不变，不出现 `reuse`。
- `sandbox_reuse=false`：走一次性临时沙箱，除新增 `reuse: {enabled:false, state:"disabled", …}` 外，行为与输出逐字不变。
- `busy-fallback` / `unsupported`：一次性临时沙箱的全部行为（含收尾清理与清理失败降级告警）照旧。
- 门禁判据、结果账本一致性、预跑失败判定、smoke 门禁定义均不变。

### 2.91.10 实现映射

| 能力 | 主要代码路径 | 主要测试路径 |
|---|---|---|
| 持久沙箱、镜像同步、世代锁、`reuse` 数据 | `cli/src/lib/sandbox.ts` | `cli/test/s13-sandbox-reuse.test.ts` |
| 新配置字段归一化 | `cli/src/lib/verify-config.ts` | `cli/test/s13-sandbox-reuse.test.ts` |
| `--fresh-sandbox` 透传、`reuse` 合并与文本渲染 | `cli/src/commands/verify.ts`、`cli/src/commands/smoke.ts`、`cli/src/index.ts`、`cli/src/i18n.ts` | `cli/test/s13-sandbox-reuse.test.ts`、`cli/test/s19-sandbox-reuse.test.ts` |

### 2.91.11 验收与追溯

- 场景：S13「S13 沙箱复用与增量同步时序」EX-3.5～EX-3.12；S19「smoke 沙箱复用」。
- 测试：UT-S13-89～UT-S13-100、ST-S13-25、UT-S19-57；安装态 SMOKE-core-239～SMOKE-core-241。
- 根规范：`spec/cli-json-output.md`「verify / smoke `sandbox.reuse` 沙箱复用字段」；`spec/test-results.md`「沙箱复用配置」。

## 2.92 Linux 运行标记扫描中环境不可读进程的判定

> 来源变更：fix-sandbox-reuse-linux-liveness（决策 C01、C02）。本节补充 §2.91.6「旧写入者存活检查」第 2 项（运行标记扫描）在 Linux 上的判据；§2.91 既有条款不改，macOS 判定不变。

### 2.92.1 背景

Linux 以 `/proc/<pid>/environ` 读取进程初始环境。不可转储（non-dumpable）进程的 environ 对同用户也不可读（EACCES），典型来源是 Chromium / Electron 的沙箱渲染进程（主动 `PR_SET_DUMPABLE=0`）、exec 过不可读（如仅可执行权限）二进制的进程。若把这类进程一律判为「无法完成扫描」，机器上只要存在一个，每次释放都写 `tainted`，复用在 Linux 上基本失效，且每轮累积一份被弃用世代。0.16.1 公开发布的 Linux 干净克隆预演实测：51 次 `tainted` 中 44 次为此原因。

### 2.92.2 判据

扫描范围仍为**与 CLI 同用户**的进程。对每个进程：

1. 读取 environ 成功：按 §2.91.6 匹配完整的 `OPENLOGOS_SANDBOX_RUN=<run_tag>` 片段。
2. 读取 environ 报 ENOENT / ESRCH（进程已退出）：跳过。
3. 进程属主不是 CLI 用户：跳过；属主读取报 ENOENT / ESRCH 视为已退出跳过，其他错误判**无法完成扫描**。
4. 同用户、仍存活但 environ 不可读（EACCES / EPERM 等）：读取 `/proc/<pid>/stat` 第 22 字段（`starttime`，系统启动以来的时钟滴答），换算为秒（除以 `USER_HZ`，Linux 用户态 ABI 固定为 100）：
   - 启动时刻 **早于**「本世代命令启动时刻 − 1 秒」→ 不可能是本世代命令的后代（任一后代必在命令启动之后创建），**跳过**；
   - 启动时刻不早于该阈值 → 判**无法完成扫描**；
   - stat 读取报 ENOENT / ESRCH → 视为已退出，跳过；
   - stat 可读但第 20 字段 `num_threads` 为 0 → 进程已被回收（见下文），视为已退出，跳过；
   - stat 其他读取失败、字段缺失或无法解析 → 判**无法完成扫描**。
   - 没有可用的命令启动时刻（见 2.92.4）→ 判**无法完成扫描**（与修复前一致）。

「无法完成扫描」的后果不变：释放写 `tainted`，或发布前复查不通过、`--fresh-sandbox` 不删除旧世代（§2.91.6、§2.91.7）。本判据只排除可证明无关的进程，不放宽「无法确认即不复用」的语义。1 秒容差覆盖时钟滴答粒度与读取先后顺序。

**`num_threads` 为 0 即已被回收**（来源变更 release-0-16-2 决策 C08）：内核生成 `/proc/<pid>/stat` 时，`num_threads` 只有在锁住进程的 sighand 后才填入实际值，否则保持 0；进程被父进程回收（release_task）时 sighand 被置空。读取方在回收前已取得该进程、回收后才生成 stat，就会得到启动时刻正常而 `num_threads` 为 0 的内容。存活进程至少有 1 个线程，未回收的僵尸进程同样为 1（实测），因此 0 只出现在「已被回收」的瞬间，与 ENOENT / ESRCH 同属已退出——它不再有线程，不可能继续写入沙箱世代。线程级 stat（`/proc/<pid>/task/<tid>/stat`，用于线程组退出确认）读到 `num_threads` 为 0 时同样视为该线程已退出。并发负载下（全量测试、构建中大量短命子进程）此竞态可稳定触发：docker `node:20` 非 root 紧循环 40 秒内约 71.7 万次成功读取中 991 次为 0；把它判为「无法解析」会让释放误写 `tainted`（release-0-16-2 门 ③ CI 中 UT-S13-97 即因此失败）。

### 2.92.3 命令启动时刻

- 执行器在启动命令**之前**读取 `/proc/uptime` 第一个字段（秒，系统启动以来），作为本世代命令启动时刻；读取失败时该次运行视为没有可用的命令启动时刻。
- 只在 Linux 记录；其他平台不读取、不记录。

### 2.92.4 随释放记录传递

- 释放记录（`gen-<N>.released` / `gen-<N>.tainted`）新增字段 `command_started_uptime`（数字，秒；仅 Linux 写入）。
- 命令结束后的存活检查使用本次记录的命令启动时刻；下一轮发布前对 `released` 世代的复查、`--fresh-sandbox` 的删除条件，使用该世代释放记录中的 `command_started_uptime`。
- 记录缺该字段（旧版写入，或非 Linux 写入）时，没有可用的命令启动时刻，environ 不可读的同用户进程按无法完成扫描处理。该保守口径只影响旧记录对应的那一轮复查，下一次释放即写入新字段。
- 系统重启后 uptime 归零：此后所有存活进程的启动时刻都小于重启前写入的 `command_started_uptime`，按 2.92.2 第 4 条会被跳过。这是正确的——旧世代命令的后代不可能跨越重启存活，重启后不存在旧写入者。

### 2.92.5 零回归边界

- macOS：仍经 setuid 的 `/bin/ps -E` 读取同用户进程初始环境，判定不变。
- Linux 上 environ 可读的进程、其他用户的进程、已退出竞态：判定不变。
- 释放记录新增字段只在持久沙箱内部使用，不属 `spec/cli-json-output.md` 的 JSON 合同；`sandbox.reuse` 输出不变。

### 2.92.6 实现映射与追溯

| 能力 | 主要代码路径 | 主要测试路径 |
|---|---|---|
| Linux 扫描的启动时刻判据 | `cli/src/lib/sandbox-reuse.ts`（`scanProcEnvironment`、`checkOldWriters`） | `cli/test/s13-sandbox-reuse.test.ts` |
| 命令启动时刻记录与随释放记录传递 | `cli/src/lib/sandbox.ts`、`cli/src/lib/sandbox-reuse.ts`（`releaseGeneration`、`acquireGeneration`） | `cli/test/s13-sandbox-reuse.test.ts` |
| 已被回收进程（stat `num_threads` 为 0）视为已退出 | `cli/src/lib/sandbox-reuse.ts`（`parseProcStat`、`scanProcEnvironment`、线程组退出确认） | `cli/test/s13-sandbox-reuse.test.ts` |

- 场景：S13 EX-3.13（情形 ① 跳过；② 容差内或启动时刻不可读按保守口径；③ 脱组后代；④ 旧记录）。
- 测试：UT-S13-101、UT-S13-102、UT-S13-103、ST-S13-26。

## 2.93 环境登记表与部署账本

> 来源变更：environment-registry（决策 C01～C08）。权威格式与判据见 `spec/environments.md`；本节描述用户可见行为。场景：S41（新增）、S21、S19、S11。

### 2.93.1 登记表

- 项目可在 `logos/environments.yaml` 登记环境：`schema_version: 1` 与 `environments` 数组，每项含 `id`（必填，`^[a-z0-9][a-z0-9-]*$`）、`name`（必填）、`tier`（必填，`dev | test | staging | prod`）、`aliases`、`description`、`health`、`version`、`secrets`（只写环境变量名）。id 与 alias 不区分大小写全局唯一。
- 文件不存在表示未启用环境管理，环境相关命令与 `openlogos change` 脚手架的既有行为不变（英文「Deployment Impact」解析自 0.16.45 起生效，与是否启用环境管理无关，见 §2.125.3）；文件存在但非法时相关命令 fail-closed（`ENV_REGISTRY_INVALID`），`status` 不崩溃并输出 `environment_registry_error`。
- 未知字段只警告（`ENV_UNKNOWN_FIELD`）。环境项可选的 `deploy` 字段声明部署执行方式（来源变更 environment-deploy，§2.94）：只允许引用仓库内脚本与 CI 工作流、不承载命令字符串（D13），由 `env check` 与 `deploy` 校验，非法时按登记表非法处理。
- 环境项可选的 `promote_from`（上游环境 id）与 `require_approval`（布尔）声明晋级顺序与审批门禁（来源变更 environment-promotion-approval，§2.95）：只在配置了 `deploy` 的环境上合法；`promote_from` 只接受登记表中已存在的环境 id（不接受 alias），不得指向自身，各环境之间不得成环；两个字段须以普通键名书写（不得用 YAML 转义等写法，否则 CLI 认定的门禁可能逃过 guard 识别）；非法时 `env check` 与 `deploy` 以 `ENV_FIELD_INVALID` / `ENV_REGISTRY_INVALID` 拒绝。
- 登记表由 deployment-designer 按部署方案产出，RunLogos 或人可直接编辑；它属于 `guard.exempt` 内置默认，修改不需立案（决策 C07）。例外：只要任一环境配置了 `promote_from` 或 `require_approval`，该文件就是门禁策略来源，不再适用默认豁免或 `guard.exempt`、不以活跃提案放行，AI 对它的直接修改与删除须经宿主原生审批由人批准（来源变更 environment-promotion-approval，决策 C11，§2.95.5）。`openlogos init` 不默认生成该文件。
- `deployment_gates.<module>.environments` 保留原语义，登记表存在时由 `env check` 校验其引用均已登记。
- 登记表顶层可选的 `proposal_default_env: <环境 id>` 声明**提案默认部署环境**（来源变更 proposal-default-environment，决策 C01、C05）：必须为字符串且等于登记表中某个环境的 `id`（不接受 alias，大小写须一致），非法时 `env check` 以 `ENV_FIELD_INVALID`（`field=proposal_default_env`）报告、登记表按非法处理。对所指环境的其他配置不加限制：所指环境可以未配置 `deploy`，也可以配置 `promote_from` / `require_approval`，部署时照常经过既有晋级与审批检查。缺省或 `null` 表示未配置：`env` 命令的输出与 `openlogos change` 写出的两份脚手架与此前相同（AC-DEFAULT-DEPLOY-02）；英文「Deployment Impact」解析的变化与本字段无关，未配置时同样生效，`status` 中已有英文提案的 `deployment_decision_source`、`smoke_required` 可能随之变化（§2.125.3、AC-DEFAULT-DEPLOY-05）。
- **对提案的作用**（决策 C02、C07，D15；自 default-deploy-env-and-spec-debt 起由 D16 修订，§2.125）：change-writer 经 `env list --format json` 取得默认环境，再经 `env show <id> --format json` 取得其实际部署引用与 `current_ref`，不解析登记表原文。配置了该字段（按模块区分启用时该环境属于提案模块）的项目，新提案默认需要部署到该环境，纯文档、纯规格类提案也不例外；用户在本次需求中明确说「这次不部署」或指定其他目标环境时按用户原话（`source: user`，不部署的理由写入「部署原因」），change-writer 自己的判断不构成覆盖。没有覆盖时以该环境为部署目标（`source: policy`），不再逐案询问目标环境；部署方式、回滚与 smoke 证据仍逐项判断，只有已合并部署方案、登记表 `deploy`、账本 `current_ref`（仅对配置了 `deploy` 的环境作为 CLI 回滚依据）与 smoke 命令配置覆盖实际情况时才免问，缺项合并一次提问。`openlogos change` 写脚手架时据此预填「部署影响」与 `[deploy]` 段（§2.125.1）。默认值不构成部署执行或发布授权。
- **修改方式**（决策 C03、C08）：`proposal_default_env` 不受 guard 保护，登记表照旧适用内置默认豁免，人或 RunLogos 可直接编辑、不需立案；它不改变已配置门禁时登记表的既有保护（environment-promotion-approval 决策 C11）。AI（deployment-designer、change-writer）不得自行写入、修改或删除该字段，只在用户明确指定环境时写入。

### 2.93.2 `--env` 解析

- 无登记表：`--env` 为自由标签，行为不变。
- 有登记表：先按 id、再按 alias 不区分大小写解析为 id；解析不到报 `ENV_UNKNOWN`；`deploy-done` / `smoke` 未传 `--env` 报 `ENV_REQUIRED`；两者都列出可用 id、退出码 1、零副作用。不做单环境默认推断。

### 2.93.3 部署版本与 `DEPLOY_DONE`

- `deploy-done --ref <revision>` 声明本次部署的实际版本，CLI 解析为完整 commit；未传则版本未知（`ref=null`），不以调用时 HEAD 代替；无法解析报 `ENV_REF_UNRESOLVED`。
- `DEPLOY_DONE` 改为单行 JSON `{deploy_id, environment, ref, ref_source, recorded_at}`，存在即部署完成的语义不变。

### 2.93.4 smoke 环境一致性与证据

- 存在活跃提案时，前置检查按 `DEPLOY_DONE` 内容分三类：旧空格式放行但 `deploy_env_confirmed=false`；合法新格式与本次 `--env` 不一致时，**登记表存在**报 `SMOKE_ENV_MISMATCH`，登记表不存在则不拒绝、只记 `deploy_env_confirmed=false`；非空损坏报 `SMOKE_DEPLOY_MARKER_INVALID`（无论有无登记表），恢复须重新执行 `deploy-done`。拒绝时不运行 `smoke.command`、不写 smoke marker、不写账本。
- `SMOKE_DEPLOY_MARKER_INVALID` 在 `--format json` 下除 `code`、`message` 外带结构化问题列表（来源变更 fix-environment-registry-review-gaps，决策 C01）：内容非法时 `error.details.problems` 为问题字段名数组；`DEPLOY_DONE` 无法读取（如被目录替代、权限不足）时 `problems` 为 `["unreadable"]`，并以 `error.details.reason` 给出 I/O 原因。`message` 文本与文本模式输出不变。
- 没有活跃提案时 smoke 照常执行既有流程（既有行为），不读 `DEPLOY_DONE`、不写提案标记；部署执行未启用时也不写账本，行为与引入部署执行前逐字一致。
- **部署身份核对**（来源变更 environment-deploy，决策 C15）：**部署执行已启用**（登记表中至少一个环境配置了 `deploy`，或账本中已有 `openlogos deploy` 写出的记录，`spec/environments.md` §1）且传入 `--env` 时，smoke 以账本中该环境最近一条部署记录为当前部署身份；未启用时不做此核对。存在活跃提案而 `DEPLOY_DONE` 的 `deploy_id` 与之不同（提案落标之后该环境又被部署过，如版本通道发布）时，报 `SMOKE_DEPLOY_SUPERSEDED` 并零副作用拒绝，不改写提案标记，提示在提案通道重新部署；无活跃提案时部署身份取自该账本记录，smoke 记录照常写入账本（`slug` 为 null），版本未确认（`ref` 为 null）时不算已验证。
- 有登记表且传入 `--env` 时，`smoke.command` 进程（含沙箱内）可读到 `OPENLOGOS_SMOKE_ENV=<id>`；runner 在结果行写 `target_environment` 声明实际验证的环境。声明不一致 → 门禁 FAIL（`SMOKE_ENV_EVIDENCE_MISMATCH`）、写 `SMOKE_FAIL`；缺少声明 → 门禁按既有判据，但该次结果不算已验证。

### 2.93.5 本机部署账本与已验证判据

- 账本 `logos/.openlogos-runtime/deployments.jsonl` 只由 `deploy-done --env`、`deploy`（来源变更 environment-deploy，§2.94）、`approve`（来源变更 environment-promotion-approval，§2.95）与 `smoke --env` 写入；不进 git、不同步（单机，决策 C02）。**正常路径只追加**：两个写入方共用同一把账本锁（运行态目录下的锁文件），每次在锁内追加一整行。**写入失败时只撤销本次写入**：追加中途失败只截掉本次写出的残片；本次已追加、后续步骤失败时，按整行原文移除本次那一行，其他记录逐字节保留（来源变更 fix-environment-registry-review-gaps，决策 C02、C03）。
- **写入顺序**：`deploy-done` 与 `smoke` 都是先追加账本、最后写提案标记（`DEPLOY_DONE`；`SMOKE_PASS` / `SMOKE_FAIL`），因此标记在场即蕴含对应账本记录已写入。
  - `smoke` 账本追加失败（含账本锁等待超时）时：不写、不改任何 smoke 标记，以错误 `SMOKE_LEDGER_WRITE_FAILED`（退出码 1）结束，不以未捕获异常退出。
  - `smoke` 账本已写、随后标记阶段失败（写目标标记失败，或目标标记已写成、删除对侧标记失败）时：按执行前快照把 `SMOKE_PASS` / `SMOKE_FAIL` 恢复到原有存在性与原始内容，撤销本次账本行，同样以 `SMOKE_LEDGER_WRITE_FAILED` 结束；恢复动作本身失败时如实报告恢复未完成及未恢复的位置，不声称已完整恢复。
  - `deploy-done` 写入失败时按快照恢复 tasks.md、旧 smoke 标记、旧 `DEPLOY_DONE`，本次追加过账本时再撤销本次账本行，以 `DEPLOY_DONE_WRITE_FAILED` 结束；未传 `--env`（不写账本）时同样执行快照与恢复。
  - smoke 未传 `--env`，或部署执行未启用且无活跃提案时不写账本，也不做本次新增的 smoke 标记快照与恢复，行为不变。`deploy-done` 不受此例外影响：无论是否传入 `--env`、有无登记表，都保留既有的 tasks.md / 旧 smoke 标记 / 旧 `DEPLOY_DONE` 快照与失败恢复，只在本次没有追加账本时跳过账本补偿。
- smoke 记录的 `ref` 继承所依据的部署记录；`verified=true` 当且仅当结果通过、环境证据为 declared、本次实际运行了 `smoke.command` 产生新结果（`fresh_results=true`）、部署环境已确认、ref 非 null。未运行命令而只汇总已有结果文件时（结果可能属于上一代部署）不算已验证。环境视图与后续晋级判断只认 `verified=true`。
- 读取时顺序扫描完整账本，按环境保留最近 deploy、最近 smoke 与最近 20 条历史；按 kind 校验必需字段、类型、枚举与 `verified` 一致性，不合格的行整行跳过并计数，不覆盖之前的有效状态。
- **部署记录扩展**（来源变更 environment-deploy，决策 C06）：`deploy` 写出的记录另含通道、执行方式、请求版本与已确认版本（未确认时 `ref` 为 null）、回滚信息、耗时、CI 运行身份与回报值、失败原因与日志路径；`result` 可为 `done` / `failed` / `unknown`，版本通道记录的 `slug` 为 null；同一 `deploy_id` 的多条记录以最后一条为准。`current_ref` 改为最近一条成功部署的已确认版本（成功但未确认时为 null，不沿用更早版本）；新增 `previous_ref` 为再往前最近一条成功且版本已确认、与当前不同的版本，基于完整账本计算，是回滚的唯一依据。账本追加以临时文件原子替换，账本末行缺换行时拒绝追加。
- **审批记录**（来源变更 environment-promotion-approval，决策 C07）：`openlogos approve` 写入 `kind=approval` 的记录，含 `approval_id`、绑定的 40 位 commit（`ref`）、用户给出的原始写法、`approver`（git 用户名与邮箱，只作展示、不作身份认证）与 `note`。审批在该环境出现一条请求版本等于该 commit、`result=done` 的部署记录后视为已使用；使用单向，之后对同一部署的 `--abandon` 或补记不撤销；从未成功时 failed / unknown 不使用审批；该推导在读取账本的同一次扫描中完成，不写额外的消费记录。deploy 记录另含可选字段 `approval_id`、`promoted_from`、`promotion_override_reason`。0.16.4 及更早的读取方会把审批记录计为坏行并跳过。

### 2.93.6 查询命令与 status 视图

- `openlogos env list`：全部环境与 `current_ref`、`previous_ref`、`deploy_mode`、`deploy_in_progress`、`last_deploy`、`last_smoke`（后三个新增字段来源变更 environment-deploy，只在部署执行已启用时输出；未启用时视图字段与原来逐字一致）；无登记表返回空数组。配置了 `promote_from` 或 `require_approval` 的环境另输出 `promote_from`、`require_approval`、`open_approvals`（未使用的审批）与 `promotion`（`{from, candidate_ref}`，`candidate_ref` 为上游环境最近一条已验证 smoke 记录的版本），来源变更 environment-promotion-approval，只在该环境配置了任一字段时输出，未配置的项目输出逐字不变。
- 登记表配置了 `proposal_default_env` 时，`env list --format json` 的 data 顶层输出 `proposal_default_env`（环境 id），文本模式在该环境行后标注「（提案默认）」/「(proposal default)」；未配置时不输出该键；`env show`、`env check` 与 `status` 不输出该字段（来源变更 proposal-default-environment，决策 C06）。
- `openlogos env show <id|alias>`：单个环境配置与最近 20 条历史。该环境配置了 `deploy` 时，`--format json` 的 `environment` 另含经校验的 `deploy` 配置（脚本、工作流、方案章节等实际引用，不含命令与密钥值），供提案阶段读取部署依据；未配置 `deploy` 时输出不变（来源变更 proposal-default-environment）。
- `openlogos env check [<id|alias>] [--probe]`：校验格式、冲突、`deployment_gates` 引用、`promote_from` 引用与成环、密钥变量名是否存在（只报名字）；`--probe` 时 GET `health` / `version`（超时 5 秒）。
- 三个命令只读、不要求活跃提案、支持 `--format json`；无登记表时 `show` / `check` 报 `ENV_REGISTRY_NOT_FOUND`。
- `status --format json` 在有登记表时新增 `environments` 与 `environment_ledger`；`status` 不发起网络请求。RunLogos 环境面板只消费这些 JSON 字段。
- 命令文案走 i18n，中英文都要提供。

### 2.93.7 兼容性

- 无登记表项目：`deploy-done`、`smoke`、`status` 输出与退出码逐字不变；唯一例外是非空损坏的 `DEPLOY_DONE` 改为拒绝 smoke（旧版 CLI 只写空文件，不受影响）。合法 marker 记录的环境标签与 smoke `--env` 不一致时不拒绝。
- 旧空 `DEPLOY_DONE` 与不写 `target_environment` 的旧 runner 继续可用，只是不产出已验证事实。
- 已显式配置 `guard.exempt` 的项目不自动获得登记表豁免，需经保护范围命令手动添加。

### 2.93.8 实现映射与追溯

| 能力 | 主要代码路径 | 主要测试路径 |
|---|---|---|
| 登记表解析、校验与 `--env` 解析 | `cli/src/lib/environments.ts` | `cli/test/s41-environments.test.ts` |
| 账本读写与视图投影 | `cli/src/lib/environments.ts` | `cli/test/s41-environments.test.ts`、`cli/test/s11-*.test.ts` |
| `env list / show / check` | `cli/src/commands/env.ts`、`cli/src/index.ts` | `cli/test/s41-env-command.test.ts` |
| `deploy-done --env / --ref` 与 marker 内容 | `cli/src/commands/deploy-done.ts` | `cli/test/s21-deploy-done.test.ts` |
| smoke 前置分类、环境注入与证据判定 | `cli/src/lib/lifecycle-gate.ts`、`cli/src/commands/smoke.ts`、`cli/src/lib/sandbox.ts` | `cli/test/s19-*.test.ts` |
| status 环境视图 | `cli/src/commands/status.ts` | `cli/test/s11-*.test.ts` |
| guard 内置默认豁免 | `cli/src/lib/guard-scope-config.ts` 与 guard hook 运行时 | `cli/test/s41-*.test.ts`、guard 既有测试 |

- 场景：S41（新增）、S21、S19、S11。
- 测试：UT-S41-01～UT-S41-11、ST-S41-01～ST-S41-03；UT-S21-12～UT-S21-19、ST-S21-05；UT-S19-58～UT-S19-67、ST-S19-25～ST-S19-27；UT-S11-96～UT-S11-100、ST-S11-52。

## 2.94 环境部署执行（openlogos deploy）

> 来源变更：environment-deploy（决策 C01～C13、C15，D13）。权威格式与判据见 `spec/environments.md` §11；本节描述用户可见行为。场景：S42（新增）、S41、S21、S19。

### 2.94.1 命令与前置

- `openlogos deploy --env <id|alias> [--ref <revision>] [--rollback] [--channel proposal|version] [--force-promote "<理由>"] [--dry-run] [--format json]` 按登记表中该环境的 `deploy` 配置执行部署；agent 方式另有 `--complete <deploy_id> --result done|failed`，agent 与 ci 方式共用 `--abandon <deploy_id>` 与 `--reconcile`。
- 先分流再检查：`--complete`、`--abandon`、`--reconcile` 是处理未决记录的操作，只要求登记表合法、`--env` 可解析、该环境存在对应的未决记录（`deploy_id` 匹配），通道、版本与运行身份都取自未决记录，不做「环境未被占用」检查、不需要 `--ref`、不触发新部署，没有活跃提案时同样可用。
- 部署操作的前置：登记表存在且合法、`--env` 可解析（不做单环境默认推断）、该环境配置了 `deploy`、项目是 git 仓库、该环境没有进行中的部署、晋级检查与审批检查通过（来源变更 environment-promotion-approval，§2.95；在版本解析之后、密钥检查之前）、声明的密钥变量名全部存在于进程环境（只报名字）、脚本或 CI 可用。任一不满足即零执行、零写入。晋级与审批在取得环境锁后、执行或登记未决记录之前还会重读账本再判定一次（§2.95.3）。
- `--dry-run` 完成全部前置检查并输出将要执行的内容（通道、请求 commit、脚本或工作流、参数展开、调度 ref），不建工作树、不执行、不写任何文件。deployment-designer 在设计阶段以 `env check` 与 `deploy --dry-run` 自验证，不做真实部署。

### 2.94.2 三种执行方式

- **script**：执行仓库内受 guard 保护的部署脚本，默认在请求 commit 的隔离工作树中运行（部署 v1.0.4 时执行的是 v1.0.4 自带的脚本）；工作树里没有依赖与构建产物，脚本需自行安装与构建。`workdir: in-place` 只在 HEAD 等于请求 commit 且工作区干净时允许。脚本以参数数组直接执行、不经 shell，超时后终止整个进程树。
- **ci**：触发 GitHub Actions 工作流（`gh` 调用 dispatch 接口并取得本次运行身份），按运行身份轮询到出结果；GitLab 等其他 CI 通过仓库内的触发脚本与状态脚本接入。CI 结论为 success 记成功，其余记失败，观察超时记「结果未知」。
- **agent**：沿用由 AI 按部署方案执行，但改为两段式——开始时登记一条未决记录并返回 `awaiting-agent`，AI 执行完毕后以 `--complete` 写入结果；结果同样进账本，`mode=agent` 让查看方能区分「CLI 执行」与「AI 自报」。
- 登记表只引用脚本路径与工作流名，不承载可执行命令（D13）；改变部署实际执行的内容必须修改受保护的脚本或工作流，从而必须立案。

### 2.94.3 版本、通道与部署报告

- 账本区分请求版本与已确认部署版本：script 方式在请求 commit 中执行即确认；ci 方式只认该次运行回报的实际部署提交（GitHub Actions 以固定名称的 artifact `openlogos-deploy-result` 回报 `deployed_ref`），回报缺失或与请求版本不同时记为版本未知，并给出警告；运行的 `headSha`、`workflow_ref` 与 inputs 都不构成证据。
- **提案通道**：提案处于 ready-to-deploy 时默认使用。执行前只检查能否部署（活跃提案、verify 通过、部署决策、`[deploy]` 任务、报告输出位置可写），**不要求部署报告已存在**；script / ci 方式执行结束后由 CLI 按实际结果追加本次部署报告，成功后沿用 `deploy-done` 的写入路径（勾选 `[deploy]`、清理旧 smoke 标记、写账本、最后写 `DEPLOY_DONE`），flow 与宿主无需改动。失败只记账本，不勾选、不写 `DEPLOY_DONE`。
- **版本通道**：不依附提案，直接把一个 tag 或 commit 部署到指定环境，必须给出 `--ref`；账本记录的 `slug` 为 null。
- 部署成功但记录失败时明确报告「已部署」与未能写入的记录，提示补记，不让已发生的部署无迹可查。

### 2.94.4 回滚

- `openlogos deploy --env <id> --rollback` 重新部署该环境上一个成功且版本已确认的 ref（`previous_ref`），恒走版本通道，账本记 `rollback` 与回滚前版本；没有可回滚版本时报错且零执行。回滚到更早的版本直接用 `--ref`。

### 2.94.5 并发、日志与密钥

- 同一环境同时只允许一次部署。script 方式以本地锁占用，进程退出后可回收；ci 方式触发前先写未决记录，此后占用不随本地进程退出而解除，直到确认远程终态——`--reconcile` 按运行身份补记结果，`--abandon` 显式放弃。
- 完整输出写入运行态目录的部署日志；JSON 只带末尾 80 行或 8 KiB。日志与输出中已声明密钥的值替换为 `***`。密钥只从进程环境读取，CLI 不读本地密钥文件；RunLogos 从钥匙串注入，其他宿主由用户自行 export。

### 2.94.6 与 deployment-designer / deployment-executor 的分工

- deployment-designer 的产物改为：部署方案（含「部署脚本审阅摘要」，供愿意看的人看，不设门）+ 仓库内的部署脚本（默认 `deploy/`）+ 登记表 `deploy` 条目；仓库已有可用的 GitHub Actions 部署工作流时优先配置 ci 方式，并要求工作流回报 `openlogos-deploy-result`。
- deployment-executor 在目标环境配置了 script / ci 时调用 `openlogos deploy --env <id> --format json`，不再手工执行方案步骤，失败如实上报、不手工兜底；agent 方式走开始 / 完成两段式；未配置 `deploy` 的环境保留 `deploy-done --env --ref` 原用法。
- 两个 skill 的插件副本由构建脚本重新生成，asset-manifest 同时登记二者。

### 2.94.7 兼容性

- 部署执行未启用的项目（没有登记表，或登记表中没有任何 `deploy` 且账本中没有 `openlogos deploy` 写出的记录），既有命令的输出、写入与行为逐字不变——smoke 无活跃提案时不写账本、环境视图不出现部署执行字段；`deploy-done`、`DEPLOY_DONE` 格式、flow 节点与 smoke 前置检查不变。
- 账本 deploy 记录只做加法扩展，旧记录原样有效；0.16.3 的读取方会把失败 / 未知记录、`slug` 为 null 的记录计为坏行并跳过，单机升级后即消失。
- 晋级顺序与审批门禁见 §2.95（来源变更 environment-promotion-approval）；未配置 `promote_from` / `require_approval` 的环境，`openlogos deploy` 不额外设门、行为不变。

### 2.94.8 实现映射与追溯

| 能力 | 主要代码路径 | 主要测试路径 |
|---|---|---|
| deploy 命令、前置与通道 | `cli/src/commands/deploy.ts`、`cli/src/index.ts` | `cli/test/s42-*.test.ts` |
| 共用执行函数（超时、进程树清理、流式输出、环境变量注入、密钥遮盖） | `cli/src/lib/deploy-runner.ts` | `cli/test/s42-*.test.ts` |
| CI 适配（GitHub Actions 预设与脚本适配） | `cli/src/lib/deploy-ci.ts` | `cli/test/s42-*.test.ts`（替身 `gh`） |
| 登记表 `deploy` 字段、账本扩展与 `previous_ref` | `cli/src/lib/environments.ts` | `cli/test/s41-*.test.ts` |
| 提案通道复用的写入函数 | `cli/src/commands/deploy-done.ts`（导出既有函数，行为不变） | `cli/test/s21-*.test.ts`、`cli/test/s42-*.test.ts` |
| smoke 部署身份核对 | `cli/src/commands/smoke.ts` | `cli/test/s19-*.test.ts` |
| 环境视图新增字段 | `cli/src/commands/env.ts`、`cli/src/commands/status.ts` | `cli/test/s41-*.test.ts`、`cli/test/s11-*.test.ts` |
| skill 分发链 | `scripts/build-plugin-skills.sh`、`cli/scripts/build-asset-manifest.mjs` | asset-manifest 与插件副本一致性测试 |

## 2.95 环境晋级与部署审批

> 来源变更：environment-promotion-approval（决策 C01～C11，D14）。权威格式与判据见 `spec/environments.md` §12；本节描述用户可见行为。场景：S43（新增）、S42、S41、S21、S09。

### 2.95.1 晋级顺序（`promote_from`）

- 环境配置 `promote_from: <上游环境 id>` 后，把 commit X 部署到该环境前，账本中必须存在上游环境对 X 的一条 `verified=true` smoke 记录；不要求 X 是上游的当前版本（上游已部署更新版本后，仍可把上一个已验证版本补发到生产）。只校验直接上游，链条的每一跳由各自环境的 `promote_from` 保证。
- 不满足时以 `DEPLOY_PROMOTION_UNVERIFIED` 零执行、零写入结束，details 给出上游当前版本与可晋级的候选版本。
- 确需越过时用 `--force-promote "<理由>"`：理由必须非空，只能用于配置了 `promote_from` 的环境，不能与 `--rollback` 同用（均为 `DEPLOY_ARGS_CONFLICT`）；越过时本次 deploy 记录写入 `promotion_override_reason` 留痕。
- `--rollback` 不做晋级检查（回滚目标是本环境曾成功部署过的版本），但仍需审批。

### 2.95.2 审批（`require_approval` 与 `openlogos approve`）

- 环境配置 `require_approval: true` 后，部署 commit X 前必须有人执行过 `openlogos approve --env <id|alias> --ref <revision> [--note <文字>] [--format json]`，否则以 `DEPLOY_APPROVAL_REQUIRED` 零执行、零写入结束，错误与 details 给出可直接执行的审批命令原文。
- `approve` 把版本解析为 40 位 commit 后写入账本一条审批记录；同一环境同一 commit 已有未使用的审批时幂等返回既有 `approval_id`、不写新行（查重与追加在同一个账本锁内完成，并发执行只写一条）。`approve` 只接受配置了 `require_approval: true` 的环境。
- 部署只认绑定同一环境、同一 commit 且尚未被使用的审批；该版本成功部署一次即视为已使用（单向，之后对同一部署的 `--abandon` 或补记不撤销），再次部署需要重新审批；failed / unknown 不使用审批。对其他 commit 的审批不能放行 X。不提供撤销命令与过期时间，误批最多放行这一个 commit 一次。
- `approver` 取 git 用户名与邮箱，只作展示；审批的可信度来自宿主原生审批（§2.95.5），本机 CLI 不做身份认证与多人会签。

### 2.95.3 检查位置与并发

- 两项检查在版本解析之后、密钥与脚本 / CI 检查之前进行；`--dry-run` 同样执行，通过时在 plan 中给出将使用的 `approval_id` 与晋级依据，不写任何文件。
- 锁外的检查只用于提前报错：取得环境锁之后、执行 script / 触发 ci / 登记未决记录之前，CLI 重读账本再判定一次，确认审批仍未被使用；若已被其他部署用掉，以同样的错误码零执行结束并要求重新审批。因此两个并发部署不能共用同一审批，一次审批只放行一次发布。
- agent 方式在开始时完成两项检查，未决记录携带 `approval_id`、`promoted_from` 与 `promotion_override_reason`，`--complete --result done` 写出的记录带上这些字段并使用该审批；`--complete` / `--abandon` / `--reconcile` 不重新检查。

### 2.95.4 `--auto` 硬停点与绕道封堵

- 目标环境要求审批而该版本未获审批，或晋级检查未通过，是继 `loop-exhausted` 之后第二条任何模式都不自动放行的硬停点：`--auto` 的 standing 授权不覆盖审批与晋级越过，部署停在「等待审批」或「晋级未满足」，人批准之后宿主重新驱动即可继续，不新增恢复机制。
- deployment-executor 遇 `DEPLOY_APPROVAL_REQUIRED` / `DEPLOY_PROMOTION_UNVERIFIED` 停止并报告，任何模式下不得自行审批、不得加 `--force-promote`、不得换环境或版本、不得改用手工部署或 `deploy-done`。生成的 AGENTS.md / CLAUDE.md 硬红线条目同步写入这一例外。
- `deploy-done --env` 指向配置了任一门的环境时以 `DEPLOY_DONE_GATED_ENV` 零写入拒绝，提示改用 `openlogos deploy`；未配置门的环境 `deploy-done` 行为不变。

### 2.95.5 AI 不能自批、不能越过、不能改门（D14）

- `openlogos approve` 与带 `--force-promote` 的 `openlogos deploy` 加入 guard 的受限命令清单，与 `openlogos ignore|exempt add|remove` 走同一套宿主原生审批：Claude Code 在 `default` / `acceptEdits` 下由宿主对这一次调用弹出审批；其他模式、字段缺失、非交互运行与复合命令形态一律阻断，提示用户在终端以 `! <命令原文>` 自行执行或经 RunLogos 界面执行。不使用任何本地凭据文件证明「人批过」。
- 已配置门禁的登记表是门禁策略来源（guard 以字段名或反斜杠字符保守识别）：不再适用默认豁免或 `guard.exempt`、不以活跃提案放行；AI 对它的直接修改（Edit / Write、可识别写目标的 shell 写入）与删除 / 移动同样须经宿主原生审批，否则阻断，因此未经人批准无法「先关掉门再部署」。未配置门禁的登记表保持现有豁免。shell 命令「是否写入登记表」的文本识别按命令段判定、重定向只认目标为登记表（§2.126，guard-readonly-registry-access 起）：只读取登记表的命令不因同一命令中与登记表无关的重定向或命令名被拒；无法可靠判定时沿用整条命令的保守识别。
- 宿主 driver（如 RunLogos 全自动模式）不得代替用户批准上述宿主审批。

### 2.95.6 视图与兼容性

- EnvView 在配置了任一门的环境上新增 `promote_from`、`require_approval`、`open_approvals`、`promotion.candidate_ref`，供 RunLogos 做审批入口与「晋级到生产」按钮；`status.schema.json` 覆盖这些字段。
- 未配置两个字段的项目（含没有登记表、有登记表但无门、已启用部署执行但无门），所有命令的输出、写入与行为逐字不变。已写了这两个字段的项目此前只得 `ENV_UNKNOWN_FIELD` 警告，升级后开始生效。

### 2.95.7 实现映射与追溯

| 能力 | 主要代码路径 | 主要测试路径 |
|---|---|---|
| 两个字段校验与环检测、审批记录读取与使用推导、EnvView 新字段 | `cli/src/lib/environments.ts`、`cli/src/commands/env.ts`、`cli/src/commands/status.ts` | `cli/test/s41-*.test.ts`、`cli/test/s43-*.test.ts` |
| `approve` 命令 | `cli/src/commands/approve.ts`、`cli/src/index.ts` | `cli/test/s43-*.test.ts` |
| 晋级与审批检查、取锁后复核、`--force-promote`、deploy 记录新字段 | `cli/src/commands/deploy.ts` | `cli/test/s43-*.test.ts` |
| `deploy-done` 受门拒绝 | `cli/src/commands/deploy-done.ts` | `cli/test/s43-*.test.ts` |
| guard 受限命令与已配置门禁的登记表保护 | `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs` | `cli/test/s09-*.test.ts` |
| 生成指令硬红线条目 | `cli/src/commands/init.ts` | `cli/test/s43-*.test.ts` |

- 场景：S43（新增）、S42、S41、S21、S09；测试：`core-S43-test-cases.md` 全部用例与 `core-S41-test-cases.md`、`core-S09-test-cases.md` 中 environment-promotion-approval 新增用例；决策：D14。

## 2.96 按模块限定 verify 范围

> 来源变更：module-scoped-verify（决策 C01、C02；review F1、F2 处置）。权威格式与判据见 `spec/test-results.md`「按模块限定 verify 范围的运行约定（module-scoped-verify）」、`spec/test-slice-manifest.md` §7、`spec/cli-json-output.md` 与 `spec/schema/verify.schema.json`（`scope`）、`spec/logos-project.md` §modules、`spec/change-management.md`（guard `baseRef`）；本节描述用户可见行为。场景：S13（「S13 按模块限定范围的 verify」子场景）。

### 2.96.1 配置

- **模块代码目录**：`logos/logos-project.yaml` 的 `modules[]` 新增可选字段 `paths`，为 glob 字符串数组，相对项目根、以 `/` 分隔，支持 `**`（跨路径段）、`*`（段内）、`?`。不得以 `/` 开头、不得含 `..` 段、不得为空串。缺省或空数组表示该模块未声明代码目录。一个文件可以同时命中多个模块，命中者全部计入。
- **模块测试命令**：`logos/logos.config.json` 新增可选 `verify.modules.<模块 id>`，含 `pre_run_command` / `regression_command` / `incremental_command`，与项目级同名字段同语义、同互斥与兼容规则。三者都缺省视为该模块未配置模块级命令，使用项目级命令。`<模块 id>` 未在 `logos-project.yaml` 登记时给出诊断警告 `verify_module_unknown` 并忽略该项，不影响门禁。

### 2.96.2 启用条件（先于范围计算，review F1）

按顺序取第一条成立的：

1. 传入 `openlogos verify --all` → 全量，`scope.mode` 为 `"all"`，`modules` 为全部已登记模块。
2. 项目只有一个模块，或没有任何模块声明非空 `paths` → **未启用**：走现有全量流程，不计算范围、不过滤用例与结果、只用项目级命令；verify JSON 不输出 `scope`，验收报告不出现「范围」行，与引入本能力前逐字节一致。这一条不看代码改动是否为空：纯规格提案的改动文件集合为空，不能靠「归不到模块就回落」兜底。
3. 其余情况进入范围计算（§2.96.3），得到 `"module"` 或 `"fallback-full"`。

只给部分模块声明 `paths` 的项目视为已启用；未声明 `paths` 的模块仍可经提案归属或 delta 前缀进入范围，但不会有代码文件归到它。

### 2.96.3 范围 M 的计算（C01）

M = 提案归属模块 ∪ delta 目标前缀模块 ∪ 改动文件归属模块。

- **提案归属模块**：与 change-lint 同源的提案模块解析（`resolveProposalModuleContext`）。没有活跃提案时回落全量（`no_active_change`）。
- **delta 目标前缀模块**：活跃提案 `deltas/**` 下每个 delta 文件名的 `<module>-` 前缀，按已登记模块 id 最长匹配。不带已登记模块前缀的 delta 不贡献模块，其合并目标的影响由改动文件分类判定。
- **改动文件集合**：guard 的 `baseRef` 到工作区的差异，包括已提交与未提交的改动（重命名取旧、新两个路径，删除取原路径），以及未跟踪且未被忽略的文件。被 `.gitignore` 忽略的文件不计。
- **改动文件分类**（review F2，不按 `logos/` 目录前缀整体跳过），按顺序取第一条成立的：
  1. **流程产物**不参与判定。复用既有路径契约 `PATH_CLASSES_V1`（`cli/src/lib/impact-classify.ts`）的 lifecycle 集合：`logos/.openlogos-guard`，以及 `logos/changes/`、`logos/resources/verify/`、`logos/.runtime/` 下的文件。提案目录中的 delta 已按目标前缀计入 M。
  2. **共享验收配置** `logos/logos.config.json`、`logos/logos-project.yaml`：按字段判断（§2.96.3.1）。相关字段或未列出的字段有变化、或无法判断 → 回落全量（`shared_config_changed`），因为它们决定测试命令与模块范围本身；只有无关字段变化 → 该文件不参与后续分类（不进入第 3、4 条，不会被判 `unmapped_file`），范围照常计算。
  3. `logos/resources/` 下文件名带已登记模块前缀（`<module>-`，最长匹配）的**规格文件** → 计入该模块（依据 `source: "spec"`），与 delta 前缀同口径。
  4. **其余文件**（含 `logos/` 下的其他内容，如 `logos/tools/**`）按 `modules[].paths` 归属（依据 `source: "path"`）；一个模块也命中不了 → 回落全量（`unmapped_file`）。
- **起点不可用 → 回落全量**：guard 没有 `baseRef`（旧版 CLI 创建的提案）为 `base_ref_missing`；项目不是 git 仓库为 `not_git_repository`；`baseRef` 不可达（如历史被改写）为 `base_ref_unreachable`；差异计算失败为 `diff_failed`。
- **`paths` 非法**（以 `/` 开头、含 `..` 段、空串或非字符串）→ 回落全量（`module_paths_invalid`）。宁可多跑，不因拼写错误少跑。
- 回落全量时范围为全部已登记模块，命令选择与用例核对都按全部模块执行（§2.96.4）。这与「未启用」不同：会输出 `scope`，并可能执行多个模块级命令。

#### 2.96.3.1 共享验收配置按字段判断（verify-scope-fields-and-slice-module）

> 来源变更：verify-scope-fields-and-slice-module（openlogos #4；proposal-r1 F1、proposal-r2 F1 处置）。0.16.27 及之前，这两个文件相对提案起点有任何差异即回落全量；合并规格时写入的 `resource_index`、宿主写回的 `driver` 等都会触发。本节把判定细化到顶层字段。按模块限定范围（本节所属 §2.96.3）与分层验收（§2.109.7）共用同一判断。

**字段清单**（由 CLI 固定，项目不可配置）：

| 文件 | 相关字段（变化即回落） | 无关字段（变化不回落） |
|---|---|---|
| `logos/logos-project.yaml` | `modules` | `project`、`tech_stack`、`scenario_counter`、`feature_counter`、`decision_counter`、`features`、`scenarios`、`release_workflows`、`deployment_gates`、`resource_index`、`conventions`、`baseline_index` |
| `logos/logos.config.json` | `verify`、`smoke`、`sourceRoots`、`guard` | `name`、`description`、`locale`、`aiTool`、`agents`、`driver`、`branch_sync`、`maxOpenTabs`、`modules`、`fileModules` |

- 两列都没有列出的顶层字段（如 `logos.config.json` 的 `documents`、`flow`，以及今后新增的字段）按相关字段处理：清单漏更新时多跑，不会少跑。
- `verify` 与 `smoke` 是验收实际读取的字段；`sourceRoots` 与 `guard` 当前不被 verify 读取，按保守口径列为相关。
- 不在顶层字段内部再细分：`modules` 中任何取值变化（含模块名称）都算相关字段变化。

**适用前提**：字段比较只发生在相应范围机制已启用、并且已经进入改动文件分类之后。

- 按模块限定范围：§2.96.2 判定为启用，且两个文件之一出现在改动文件集合中（流程产物豁免之后）。
- 分层验收：工作区 `logos/logos.config.json` 可读且 `verify.layered.enabled` 为 `true`，存在活跃提案且提案起点可用（§2.109.7）。
- 两个范围机制各自判断是否启用，互不影响：

  | 工作区的情形 | 按模块限定范围（`scope`） | 分层验收（`layers`） |
  |---|---|---|
  | 没有 `logos/logos.config.json` | verify 以 `PROJECT_NOT_INITIALIZED` 退出，两者都不输出 | 同左 |
  | `logos/logos.config.json` 无法解析 | 是否启用只看 `logos-project.yaml`；已启用时照常进入分类 | 读不到 `verify.layered`，按未开启处理，不输出 `layers` |
  | `logos/logos-project.yaml` 缺失或解析不出模块 | 未启用，不输出 `scope` | 是否开启只看 `logos.config.json`；已开启时照常进入分类 |

  某个机制未启用时，它的入口行为与引入前相同，不输出它的字段；这不影响另一个已启用的机制（delta-r1 F1）。

**字段比较的触发条件**（delta-r2 F1、delta-r3 F1）——对每个机制、每个文件分别判断，唯一条件是：

> 该机制已按既有规则取得改动文件集合，**且集合包含这个文件**。

条件成立时对该文件做字段比较，它**只贡献自己的那一份原因或明细**；条件不成立时，该文件不做比较、不贡献任何原因或明细。无论哪种情况，都不改变同一机制按其他规则给出的结果：

1. **先于改动集合的既有结果原样保留。** 按模块限定范围（§2.96.3 的既有顺序）：`paths` 非法（`module_paths_invalid`）→ 没有活跃提案（`no_active_change`）→ 不是 git 仓库（`not_git_repository`）→ guard 缺 `baseRef`（`base_ref_missing`）→ `baseRef` 不可达（`base_ref_unreachable`）→ 差异计算失败（`diff_failed`）。分层验收（§2.109.7）：`no_active_change`、`base_ref_unavailable`。以上任一成立时没有改动集合，不读取两个文件的任何一侧内容，原因中没有由这两个文件贡献的部分——即使此时工作区的文件已经损坏。
2. **文件不在改动集合内时不比较。** 两侧都没有该文件、或两侧字节相同，都属于不在集合内。例如提案起点与工作区都没有 `logos/logos-project.yaml`：该文件不贡献任何原因或明细。
3. **其他来源的原因照常给出。** 改动集合中的其他文件仍按各自的规则处理：分层验收中命中 `shared_paths` 的文件（如依赖锁文件）照常产生 `shared_path_changed` 并在 `detail` 中点名，提案声明的共享标志照常产生 `shared_change_declared`，声明缺失等照常产生第 2 级原因；按模块限定范围中归不到模块的文件照常产生 `unmapped_file`。配置文件未命中，只是 `detail` 中没有它，不是「没有任何原因」。

例：分层已开启，提案起点与工作区都没有 `logos/logos-project.yaml`，`logos/logos.config.json` 两侧相同，提案只改了 `package-lock.json` → 扩大到全量，原因 `shared_path_changed`，`detail` 含 `package-lock.json`，不含这两个配置文件。

**比较口径**：

1. 取两侧原文。**提案起点一侧**：guard `baseRef` 提交中该文件的内容；项目根位于 git 仓库的子目录时，按项目根相对路径读取（与改动文件集合 `--relative` 的口径一致），不得读到仓库根下的同名文件。**工作区一侧**：磁盘上的当前内容。
2. 两侧各自**严格解析**：`logos.config.json` 按 JSON，`logos-project.yaml` 按 YAML；没有任何语法错误才算通过（YAML 的重复键同样算错误）。
3. 两侧都通过且顶层都是对象时，取两侧顶层键的并集，逐个比较取值：一侧有、另一侧没有，算变化；都有时按取值深度比较——对象不看键的顺序，数组看元素顺序，标量按解析后的值比较。空白、注释、引号写法不影响结果。
4. 变化的键中只要有相关字段或未列出的字段，该文件即为「相关变化」；变化的键全部是无关字段（或没有变化的键）时为「无关变化」。

**无法判断时按整文件变化处理**（按条件判定，不按情形枚举）：某一范围机制已启用、并已进入某个文件的变化分类时，该文件任一侧的原文不存在、读取失败、不能严格解析或顶层不是对象，即视为「相关变化」。规则对两个文件、两个机制相同。

- 提案起点中没有该文件（提案期间新增）、`git` 读取失败，属于「不存在」「读取失败」。
- **严格解析与恢复解析的分工**：`readProjectYaml` 在 YAML 有语法错误时会尽量恢复出 `modules`（`parse_status: "recovered"`），该结果继续只用于判断模块范围是否启用（§2.96.2）；字段比较只使用严格解析的结果。因此工作区 `logos-project.yaml` 有语法错误（如重复一个顶层键）但仍能恢复出多个声明了 `paths` 的模块时，模块范围照常启用并进入分类，该文件因不能严格解析而回落全量——即使分层验收没有开启。

**原因与 `detail`**：原因代码不变（按模块限定范围 `shared_config_changed`，分层验收 `shared_path_changed`）。`detail` 逐个文件写明：

| 情形 | `detail` 中该文件的写法 |
|---|---|
| 相关字段或未列出的字段有变化 | `<路径>（<字段>、<字段>…）`，字段按字典序，只列相关字段与未列出的字段，不列同时变化的无关字段。例：`logos/logos.config.json（smoke、verify）` |
| 提案起点一侧无法判断 | `<路径>（提案起点中的内容<原因>）`，原因为 `不存在`、`读取失败`、`无法解析`、`顶层不是对象` 之一 |
| 工作区一侧无法判断 | `<路径>（工作区中的内容<原因>）`，原因同上 |

两个文件都命中时用 `、` 连接，`logos/logos.config.json` 在前。只有无关变化时不产生该原因。JSON 字段与 schema 的枚举不变。

**与 `verify.layered.shared_paths` 的关系**：项目在 `shared_paths` 中显式列出这两个文件之一（glob 命中该路径）时，分层验收对该文件按路径命中处理——任何差异都扩大到全量，`detail` 只写路径。缺省清单不含这两个文件。按模块限定范围不读取 `shared_paths`。

**实现映射**：`cli/src/lib/verify-scope.ts`（判断函数，供 `resolveVerifyScope` 与 `computeLayeredPlan` 共用）、`cli/src/lib/layered-verify.ts`。追溯：需求 AC-VERIFY-FIELD-01～07；测试 UT-S13-275～293、ST-S13-52～54。

### 2.96.4 执行与核对

- **命令选择与去重**：按 `logos-project.yaml` 中的模块顺序，对范围内每个模块，有 `verify.modules.<id>` 就用它，否则用项目级命令。三个命令字段取值完全相同的模块合并为一个命令组，只执行一次，按首次出现的顺序执行。命令组内部沿用现有的两阶段优先规则（review F4）：`regression_command`、`incremental_command` 任一存在，就按 regression → incremental 执行已配置的阶段，同组的 `pre_run_command` 作为兼容配置记为跳过（`status: "skipped"`）；两阶段命令都不存在时才执行 `pre_run_command`。模块级命令组与回落使用的项目级命令组同一规则。
- **执行结果**：所有命令组都执行完再判定。任一命令非零退出 → 既有 `pre_run_failed` 门禁失败；`pre_run.commands[]` 每条记录新增 `modules`（该命令组服务的模块 id），诊断点名失败的模块。
- **结果收集**：每个阶段执行前清空其结果文件、执行后收集内容，全部命令组的内容按既有同 ID 去重全序规则合并——与现有两阶段合并同一机制。
- **环境变量**：每条命令执行时注入 `OPENLOGOS_VERIFY_MODULES`（该命令组服务的模块 id，逗号分隔）。`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 照旧注入，取值为与范围求交后的集合，runner 可据此只执行范围内用例。未启用时不注入新变量。
- **用例归属**：测试规格文件按文件名 `<module>-` 前缀（已登记模块 id 最长匹配）归属模块。前缀在范围内的计入；不带已登记模块前缀的测试规格视为全局用例，始终计入。本提案修改的测试用例（`test_change_set` 的变更集合）一律计入范围，防止切片 owned / pending 用例被范围裁掉（`spec/test-slice-manifest.md` §7.1）。verify 的用例提取与切片 manifest 的用例提取同一口径。
- **切片感知**：baseline、confirmed、attempted、eligible 都先与范围内用例求交，再按既有切片规则计算（`spec/test-slice-manifest.md` §7）。
- **范围外结果**：ID 属于范围外模块用例的结果行被忽略（ID 不属于任何已定义用例的结果行不在此列，照旧按结果账本一致性判为未定义）：不判未定义（unknown）、不判 outside_eligible、不计入任何统计，只计入 `scope.out_of_scope_result_count`。runner 沿用全量执行、只靠 eligible 收窄结果时，范围外模块的偶发失败也不会阻断本提案。
- `"all"` 与 `"fallback-full"` 模式下范围内用例即全部用例，`out_of_scope_result_count` 为 0。

### 2.96.5 `openlogos verify --all`（C02）

- 不计算范围，按全部模块执行与核对，`scope.mode` 为 `"all"`；命令选择同 §2.96.4。
- 不改变 `VERIFY_PASS`、`VERIFY_FAIL`、`LOOP_ITERS` 等标记语义。提案 verify 一律按范围执行；archive 不要求做过全量 PASS，发版前或排查时由人手动执行 `--all`。

### 2.96.6 提案起点 `baseRef`

- `openlogos change <slug>` 写 guard 时，若项目是已有提交的 git 仓库，写入 `baseRef`（当时 `HEAD` 的 40 位提交号）；非 git 或尚无提交时不写该字段。
- 目前只有 `openlogos change`（含 `openlogos next` 问即建时对它的调用）写 guard；它因提案已存在等原因拒绝创建时不重写 guard，已有 `baseRef` 原样保留。今后新增的 guard 写入者（含宿主）必须保留已有 `baseRef`。
- 旧 guard 缺字段时，只在模块范围已启用的项目里有影响：回落全量（`base_ref_missing`）。
- 检查 `baseRef` 与计算差异只读本地对象库、有时限（§2.111）：`baseRef` 的提交对象本地不存在、或检查它的调用超过时限时，回落全量（`base_ref_unreachable`）；提交在但差异计算读不到所需的文件内容、或收集改动文件的调用超过时限时，回落全量（`diff_failed`）。两种情形都不从远端取回对象。

### 2.96.7 JSON 与报告

- verify JSON `data` 顶层新增 `scope`，只在启用或传 `--all` 时输出：
  - `mode`：`"module"`、`"all"` 或 `"fallback-full"`；
  - `modules`：范围内模块 id，按 `logos-project.yaml` 顺序；
  - `reasons`：`mode` 为 `"module"` 时逐条给出 `{ module, source, ref }`（`source` 为 `proposal`、`delta`、`spec`、`path` 之一，`ref` 为提案 slug、delta 路径或改动文件路径），其余模式为空数组；
  - `fallback_reason`：`"fallback-full"` 时为 `{ code, detail }`（`code` 为 `no_active_change`、`base_ref_missing`、`not_git_repository`、`base_ref_unreachable`、`diff_failed`、`shared_config_changed`、`unmapped_file`、`module_paths_invalid` 之一，`detail` 写明具体文件或原因，如 `unmapped_file` 的首个文件与总数），否则为 `null`；
  - `out_of_scope_result_count`：被忽略的范围外结果行数。
- 只新增字段、不改既有字段；`pre_run.commands[].modules` 同样只在启用或 `--all` 时输出。不读取 `scope` 的消费方（如 RunLogos）照常工作。
- 验收报告 Summary 表新增一行「范围 / Scope」，如 `module（portal-web）`、`all`、`fallback-full（unmapped_file：scripts/release.sh 等 3 个文件）`；未启用时不出现该行。

### 2.96.8 非目标与追溯

- 非目标：不按模块限定 smoke；不做模块间依赖图；不在 archive 前强制全量；不改造已有项目的配置。
- 需求：`core-01-requirements.md`「S13 按模块限定 verify 范围验收补充」。
- 场景：`core-S13-verify-results.md`「S13 按模块限定范围的 verify」。
- 测试：`core-S13-test-cases.md`「S13 按模块限定 verify 范围测试」——启用条件 UT-S13-104、105；范围计算 UT-S13-106～113；用例与结果 UT-S13-114、115；执行 UT-S13-116、117；切片 UT-S13-118；JSON 与报告 UT-S13-119；配置诊断 UT-S13-120；`baseRef` UT-S13-121；端到端 ST-S13-27～32。smoke：SMOKE-core-280～284。

## 2.97 guard 按模块生命周期判定

> 来源变更：module-lifecycle-guard（决策 C01、C02；proposal r1 评审 F1 处置）。权威判据见 `spec/pretooluse-guard.md`「按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）」，持久化指令生成见 `spec/agents-md.md`「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」，字段语义见 `spec/logos-project.md` §modules（`paths`）、§scenarios（`module`）；本节描述用户可见行为。场景：S09（「S09-H 混合生命周期项目中 initial 模块免提案写入」子场景）。

### 2.97.1 术语

- **混合生命周期项目**：`logos/logos-project.yaml` 的 `modules[]` 中至少一个模块为 `lifecycle: launched`，且至少一个模块为 `lifecycle: initial`。
- **initial 归属文件**：按 §2.97.2 归属到至少一个模块，且归属的模块全部为 `lifecycle: initial` 的文件。只有显式写为 `initial` 的模块计入；`lifecycle` 缺省或为其他值的模块不构成豁免。
- 全部模块 initial 的项目、没有 initial 模块的项目，不进入本节的按文件判定，行为与修改前一致（§2.97.8）。

### 2.97.2 文件归属顺序

判定对象为 guard 既有归一化后的项目根相对路径。按顺序取第一条成立的：

1. **不可豁免项**（guard 自有状态 `logos/.openlogos-runtime/`、保护范围来源、git 元数据、已配置门禁的环境登记表）：不参与归属，沿用既有判定。即使位于某个 initial 模块的 `paths` 内（如 `team/.gitignore`）也不豁免。
2. **既有流程产物与白名单**（硬编码白名单 `WHITELIST_PREFIXES`、`guard.exempt`，以及 `logos/resources/verify/`）：不参与归属，按现行规则判定。
3. **共享配置** `logos/logos.config.json`：不参与归属，按 launched 保护（它同时是不可豁免的保护范围来源）。`logos/logos-project.yaml` 属于既有白名单，规则不变。
4. **前缀规格**：`logos/resources/**` 下文件名以 `<module>-` 开头、`<module>` 为已登记模块 id 的文件，归该模块；多个 id 都能匹配时取最长者（与 `cli/src/lib/verify-scope.ts` 的 `prefixModule` 一致，`core-api-01.md` 归 `core-api` 而非 `core`）。
5. **API 规格**：`logos/resources/api/` 下文件名匹配 `S<数字>-*.yaml` 或 `S<数字>-*.yml` 的文件，取 `S<数字>` 在 `scenarios[]` 中的同 id 场景，归该场景的 `module`（场景未写 `module` 时为 `core`）。场景未登记、或其 `module` 不是已登记模块时，本步不产生归属，继续第 6 步。
6. **按 `paths`**：其余文件（含 `logos/resources/` 下不带已登记前缀的文件）按 `modules[].paths` 的 glob 匹配，命中的模块全部计入。glob 语义与 `verify-scope.ts` 的 `globToRegExp` 相同：`**` 跨段、`*` 段内、`?` 单个非 `/` 字符，整串匹配。非法条目（非字符串、空串、以 `/` 开头、含 `..` 段）不参与匹配，不影响同模块的其他条目。
7. 第 4～6 步得到归属集合 H。H 非空且其中每个模块都是 `lifecycle: initial` → **initial 归属文件**；H 为空（未归属）或含任何非 initial 模块（跨模块）→ 按 launched 保护。

与 0.16.8 按模块 verify 同一套归属口径，语义方向相反：verify 归不到时「宁多跑」回落全量；guard 归不到时「宁拦」按 launched 保护。

**目录目标**（如 `rm -rf team/src`，review delta-r1 F3）：目录本身不是不可豁免项、其下不含不可豁免项，并且其下**每个受 guard 保护的现存后代**都是 initial 归属文件时，才按 initial 归属处理。git 判据生效时，受保护后代复用事后检查的候选采集枚举，包括已跟踪文件、未跟踪未忽略文件，以及**被 git 忽略但仍受保护**的 `logos/resources/` 规格与忽略规则来源；被忽略且不受保护的依赖、产物不影响结论。非 git 回落时枚举其下全部现存文件。枚举失败时不按 initial 归属处理。目录不存在或为空时按目录路径本身归属。

**yaml 不可读**：`logos/logos-project.yaml` 缺失、无法解析或 `modules` 不是数组时，不做按文件判定；项目级判定保持修改前的行为。

### 2.97.3 Edit / Write / MultiEdit / NotebookEdit

在保护范围变更审批、已配置门禁的登记表检查与 guard 自有状态检查之后、活跃提案检查之前判定：

- 全部模块 initial → 放行（既有）。
- 目标是 initial 归属文件 → 放行。**有无活跃提案、活跃提案处于哪个 `proposal_step`（含 plan 阶段未批准、delta-writing、ready-to-merge）都放行**——initial 模块文件不在任何提案的管辖内。
- 其余 → 沿用既有判定（有活跃提案按该宿主的提案期规则；无活跃提案按受保护判定），结论与修改前同一宿主、同一 `proposal_step` 相同。本节不新增阻断（review delta-r1 F2）：Claude Code 有活跃提案时只在 plan 阶段收窄本提案的 delta，其余路径放行；Qoder / WorkBuddy / ZCode 按各自 `proposal_step` 表收窄。因此「initial 模块文件不受提案范围限制」在 Qoder / WorkBuddy / ZCode 上表现为由 deny 变为放行，在 Claude Code 上结论不变。

### 2.97.4 Bash / PowerShell 与事后检查

- **git 判据生效**：事前「可确定写入目标」一步中，initial 归属的目标不计为受保护；事后检查不报告仅涉及 initial 归属文件的变化。同一次调用里只要有一个目标或变化不是 initial 归属且受保护，就按既有规则阻断或报告，且只列出那些文件。
- **有活跃提案**：提案期判定对 initial 归属目标不适用收窄。
- **非 git 回落**：逐段、逐路径判定时，initial 归属的路径视为放行；解析不出写入目标的命令仍按既有规则阻断。
- 引擎 `plugin/bin/guard-post-check.cjs` 的 `protectVerdict` 与 Claude 侧 bash `is_protected` 共用同一归属规则；Cursor 直接复用引擎。

### 2.97.5 各宿主同判（C02）

Claude Code（`plugin/bin/guard-check`）、Cursor（`plugin-cursor/hooks/runtime.cjs`）、Qoder（`plugin-qoder/hooks/runtime.cjs`）、WorkBuddy（`plugin-workbuddy/hooks/runtime.cjs`）、ZCode（`plugin-zcode/runtime/hook-runtime.js`）与事后检查引擎各自实现 §2.97.2，不新增 hook、不新增判定阶段。新增共享测试向量 `plugin/test-vectors/guard-module-lifecycle.json`：每条向量给出 yaml 夹具、路径与期望的归属结论（`initial` / `launched` / `unattributed` / `cross` / `not-applicable`），全部运行时以同一份向量校验。

### 2.97.6 SessionStart 提示按模块

`plugin/bin/openlogos-phase` 与 `plugin-codex/session-start.sh` 在混合生命周期项目中，除既有项目级提示外，追加按模块的一段：

- 每个 initial 模块一行：模块 id、「按 Phase 推进，无需变更提案」、豁免范围（`<id>-` 前缀规格；`paths` 列表，未声明时写明「代码仍需提案」）；
- 每个 launched 模块一行：模块 id、「变更须先立案」。

全部 initial、全部 launched 项目注入文本不变。

### 2.97.7 持久化 AI 指令按模块（review F1）

`init`、`init --ai-tool`、`sync`、`launch`、`adopt` 写入的变更管理条款按项目的**生命周期视图**生成：`initial`（无 launched 模块）、`launched`（无 initial 模块）、`mixed`（混合生命周期项目）。视图由同一个读取 `logos-project.yaml` 的 helper 得出；`launch` 按「目标模块已切换为 launched」后的状态计算。

`mixed` 视图的文字 = 既有 launched 文字，并做以下修改（AGENTS.md / CLAUDE.md 托管段、ZCode / Qoder / WorkBuddy / Cursor 宿主指令段、Cursor policy 规则同口径）：

1. 新增「按模块生命周期豁免」小节，逐个列出 initial 模块：豁免的前缀规格（`logos/resources/**` 下 `<id>-` 前缀文件、该模块场景的 `logos/resources/api/SXX-*.yaml`）与 `paths` 列表（未声明时写明「代码仍需提案」），说明这些文件按 Phase 推进、无需提案，其他模块有活跃提案时也不受该提案范围限制；同时归属 launched 模块的文件除外。
2. 「无 guard 文件 → 禁止修改」「有 guard 文件 → 只能在该提案范围内修改」「修改代码前确认 guard 存在」等条款，限定为 launched 模块文件、共享配置与未归属文件。
3. 不可豁免项、保护范围配置（`openlogos ignore` / `exempt`）、环境门禁与硬红线条款原样保留。

`initial`、`launched` 视图的文字与修改前逐字节一致。Skills 部署、宿主资产部署等其他按「是否存在 launched 模块」分支的逻辑不变。不新增配置字段或指令文件。

### 2.97.8 兼容性

- 全部 initial 的项目：项目级「全部放行」不变。
- 没有 initial 模块的项目：判定结果、SessionStart 文本与指令文字不变。
- 混合生命周期项目：仅 initial 归属文件由拦截变为放行，其指令中的变更管理条款随之按模块限定。
- 不改任何文件格式，只读 `modules[].lifecycle`、`modules[].paths` 与 `scenarios[].module`。

### 2.97.9 非目标与追溯

- 非目标：不改 plan 阶段 allowlist 的宿主口径不一致；不新增 lifecycle 切换命令；不新增场景编号；不 npm publish。
- 需求：`core-01-requirements.md`「guard 按模块生命周期判定需求」（AC-GUARD-MOD-01～10）。
- 场景：`core-S09-change-management.md`「S09-H 混合生命周期项目中 initial 模块免提案写入」。
- 测试：UT-S09-467～UT-S09-480、ST-S09-206～ST-S09-209；smoke：SMOKE-core-285～SMOKE-core-288。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.9 本机测试环境发布（module-lifecycle-guard）」。

## 2.98 按模块区分环境与 smoke

> 来源变更：module-scoped-env-smoke（决策 C01、C02；proposal-r1 F1、F2 处置）。权威规范见 `spec/environments.md` §14（并 §2.3、§8）、`spec/cli-json-output.md`「smoke / env / next 按模块区分增量」、`spec/test-results.md`「按模块限定 smoke 范围的运行约定」、`spec/logos.config.schema.json`（`smoke.modules`）；本节描述用户可见行为。场景：S41、S19、S21、S42 各自的「按模块」子场景。

### 2.98.1 配置

- **环境归属**：沿用 `logos/logos-project.yaml` 的 `deployment_gates.<module>.environments`（按 id 或别名），它同时是「环境属于哪个模块」的唯一来源（C01）。登记表 `logos/environments.yaml` 格式不变，不新增 `module` 字段。
- **模块 smoke 命令**：`logos/logos.config.json` 新增可选 `smoke.modules.<id>`，字段 `command`、`result_path`、`report_path` 与项目级同语义，未写的字段回落项目级；沙箱字段沿用项目级。`<id>` 未登记时警告 `smoke_module_unknown` 并忽略。

### 2.98.2 启用条件（先于任何解析）

按顺序取第一条成立的：① 项目只有一个模块 → 未启用；② 没有任何模块声明非空 `environments`，且没有任何 `smoke.modules.<id>` → 未启用；③ 其余启用。未启用时 `deploy-done`、`smoke`、`deploy`、`env`、`next` 的判定与输出与现在一致（§2.98.7 除外），JSON 不输出 `scope` 与 `modules`。openlogos 本仓库是单模块项目，不受影响。

### 2.98.3 环境集合 E(m) 与引用失效（proposal-r1 F1）

- E(m) = `deployment_gates.<m>.environments` 逐项解析到登记表环境 id 的集合。
- **未声明**只指 `environments` 缺失或为空数组。
- **引用失效**：声明含任一解析不了的项（别名已删除、拼错）。目标模块属于此类时，`deploy-done`、`smoke`、`deploy` 在执行与任何写入之前报 `ENV_GATE_REFERENCE_UNKNOWN`（退出码 1，点名模块与失效引用），不降级为未声明、不忽略失效项；其他模块的失效引用不影响当前命令。`env check` 照旧报告。

### 2.98.4 目标模块与部署上下文（proposal-r1 F2）

1. `--env` 解析出的环境恰好属于一个模块 m 的 E(m) → 目标模块 m；
2. 否则有活跃提案取提案模块（`resolveProposalModuleContext`），无活跃提案不限定模块（全项目口径）。

- **提案上下文**：存在活跃提案且目标模块等于提案模块，沿用提案前置、`DEPLOY_DONE` 与提案标记。
- **版本上下文**：目标模块不等于提案模块或没有活跃提案：不套用活跃提案前置，不读写 `DEPLOY_DONE` / `SMOKE_PASS` / `SMOKE_FAIL`，部署身份取账本中该环境最近一条 deploy 记录，smoke 只追加账本 smoke 行（slug 为 null），使用目标模块的 smoke 命令与用例。

### 2.98.5 各命令行为（启用时）

- **E(m) 非空**：`--env` 必须属于 E(m)，否则 `ENV_MODULE_MISMATCH`（退出码 1，零写入，列出 E(m)）；不传 `--env` 仍 `ENV_REQUIRED`；不做「只有一个环境就默认选它」的推断；受门环境规则不变。
- **未声明环境的模块**（如 runlogos 的 core）：`deploy-done` / `smoke` 按「没有登记表」原逻辑——`--env` 可选、只作标签，不写部署账本、不做环境证据门禁与部署身份核对。`--env` 指向另一模块已声明的环境时：`deploy-done`（只服务提案）报 `ENV_MODULE_MISMATCH`；`smoke` 按环境归属路由到声明该环境的模块、进入其版本上下文执行，不报错，与 core 是否已落标无关（delta-r1 F1）。
- **deploy 通道**：活跃提案处于 ready-to-deploy 且（未启用或 `--env` ∈ E(提案模块)）→ 提案通道，否则版本通道；提案模块未声明环境时默认恒为版本通道；显式 `--channel proposal` 而环境不属于提案模块 → `ENV_MODULE_MISMATCH`。版本通道部署不读写任何提案文件。
- **env list / show**：环境条目新增 `modules`（声明了该环境的模块 id）。

### 2.98.6 smoke 用例范围与命令

- **独立 smoke 模块**（smoke-scope-isolated-modules，决策 C01；proposal-r1 F1）：已登记模块在 `smoke.modules.<m>` 中显式配置了有效的非空 `command`，即 smoke 时实际执行该模块自己的命令（`scope.command_source="module"`）。只写 `result_path` / `report_path`、空对象或缺省 `command` 的模块仍执行项目级 runner，不是独立模块；`smoke.modules` 中未登记的 id 照旧警告 `smoke_module_unknown` 并忽略，也不是独立模块。
- 目标模块为 m 时，最终应覆盖集合 S（规格文件归属按已登记模块 id 最长匹配的文件名前缀判定）：
  - m 是独立模块：S = `m-` 前缀规格 ∪ C；
  - m 不是独立模块：S = 全部 smoke 规格 − 前缀属于**其他独立模块**的规格 ∪ C。
  - 不带任何已登记模块前缀的规格只计入非独立模块。独立模块的 smoke 规格必须带模块前缀，否则不会进入该模块的范围。
  - 没有任何独立模块时（含只配置了路径覆盖），每个模块的 S 都是全部规格加 C。
- C 为提案上下文下本提案新增或修改的 smoke 用例（可属其他模块前缀或不带前缀），版本上下文下 C 为空，不读取无关活跃提案的变更用例（delta-r1 F2）。不限定模块时为全部用例。
- 命令：`smoke.modules.<m>` 存在则用其字段（缺省回落项目级），否则项目级；注入 `OPENLOGOS_SMOKE_MODULE=<m>`（不限定模块时不注入）；runner 覆盖诊断只按实际所用命令判定。
- 覆盖与结果过滤用同一个 S：已定义但不在 S 中的结果行忽略不计，计数进 `scope.out_of_scope_result_count`；S 内的结果一律保留——属于其他模块前缀或不带前缀的变更用例 pass 满足覆盖、fail 阻断、缺结果仍 uncovered；非独立模块范围内的不带前缀用例同样参与判定，其 fail 不得被当作范围外结果忽略；未定义 ID 照旧判定。
- JSON 顶层新增可选 `scope`（`mode`、`module`、`context`、`reasons`、`fallback_reason`、`out_of_scope_result_count`、`command_source`），启用时输出；目标模块为独立模块时 `scope.reasons` 另含 `isolated_module`（可选取值的增加，字段集合不变）；smoke 报告 Summary 新增「范围」行。

### 2.98.7 next --auto 带 --env（与是否启用无关）

`next --auto` 为 smoke 生成 `auto_execute.command` 时（`ready-to-smoke`），活跃提案 `DEPLOY_DONE` 记录了 `environment` → `openlogos smoke --env <environment>`；旧空格式、`environment` 为 null 或读取失败 → `openlogos smoke`。复用 `readDeployDoneMarker`，不新增 marker。RunLogos driver 自己拼 `--env` 的逻辑与此兼容。

### 2.98.8 Skill 口径

- **change-writer**：启用时 `proposal_default_env` 只在其环境属于提案模块 E(m) 时采用为目标环境（`source: policy`）；提案模块未声明环境时「影响环境」写自由文本、目标环境照旧询问；E(m) 非空但不含默认值时照旧询问，选项只列 E(m)。
- **deployment-designer**：多模块项目产出或更新登记表时，须同时在 `deployment_gates.<module>.environments` 声明归属，并提示未声明的模块按无登记表处理、引用失效会被拒绝。

### 2.98.9 订正与兼容

- **订正 §2.96 的一处说法**：module-scoped-verify 的非目标写「不按模块限定 smoke（smoke 已有按提案归属的 runner 配置）」，括号内说法在代码中没有对应实现；按模块限定 smoke 由本节提供。
- 未启用项目零改动；登记表、`DEPLOY_DONE`、账本与 smoke 结果文件格式不变；新增配置字段全部可选；新错误码 `ENV_MODULE_MISMATCH` 只在启用的项目上出现。

### 2.98.10 追溯

- 需求：`core-01-requirements.md`「S41/S19/S21/S42 按模块区分环境与 smoke 验收补充」。
- 场景：`core-S41-environment-registry.md`「按模块的环境归属」、`core-S19-smoke-gate.md`「按模块限定 smoke」、`core-S21-deploy-done-marker.md`「按模块的环境校验」、`core-S42-environment-deploy.md`「按环境归属的部署通道」。
- 测试：UT-S41-24 起、ST-S41-07 起、UT-S19-74 起、ST-S19-30 起、UT-S21-20 起、UT-S42-26 起；smoke：SMOKE-core-289 起。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.10 本机测试环境发布（module-scoped-env-smoke）」。

## 2.99 多模块项目按模块的阶段报告

> 来源变更：module-scoped-phase-reports（决策 C01、C02；proposal-r1 F1、F2、F3 处置）。权威规范见 `spec/flow-spec.md` §9、`spec/test-results.md`「多模块项目的模块验收报告与模块冒烟报告（module-scoped-phase-reports）」、`spec/environments.md` §14.9、`spec/directory-convention.md`；本节描述用户可见行为。场景：S11、S13、S14、S19、S21、S42 各自的「模块报告」子场景。

### 2.99.1 适用范围

- 只在**多模块项目**（`logos-project.yaml` 登记了两个及以上模块）中、且只对 `lifecycle: initial` 的模块写入与读取模块报告。
- 单模块项目继续只写、只认共用的 `acceptance-report.md` / `deployment-report.md` / `smoke-report.md`，派生与 launch 判定不变。
- launched 模块继续看提案标记（`VERIFY_PASS` / `DEPLOY_DONE` / `SMOKE_PASS`），不写模块报告。
- 共用报告在任何项目中都照旧写入，内容不因模块报告而变化；写入时机自 verification-history 起统一为最终门禁之后（§2.104.5），模块报告仍在共用报告最后一次写入之后写出。

### 2.99.2 报告路径与格式

| 阶段 | 模块报告路径 | 格式 |
|---|---|---|
| phase.3-6 验收 | `logos/resources/verify/<m>-acceptance-report.md` | 与共用验收报告相同（标题、Summary 表、失败 / 跳过 / 未覆盖清单），只按 m 的用例子集统计；Summary 表新增「模块 / Module」行写 m |
| phase.3-7 部署 | `logos/resources/verify/<m>-deployment-report.md` | 与共用部署报告相同的标题与段落；每次成功部署追加一段，不覆盖既有内容 |
| phase.3-8 冒烟 | `logos/resources/verify/<m>-smoke-report.md` | 与共用冒烟报告相同，只按本次 m 的应覆盖用例统计；Summary 表新增「模块 / Module」行写 m |

验收与冒烟模块报告每次写入整份覆盖；部署模块报告只追加。文件名前缀与其他阶段的 `<module>-` 前缀约定一致（`spec/module-naming-convention.md`）。

- **保留路径**（delta-r1 F1）：多模块项目中，`logos/resources/verify/<id>-acceptance-report.md`、`<id>-deployment-report.md`、`<id>-smoke-report.md`（`<id>` 为任一已登记模块）是模块报告的保留路径，**只由本节的模块报告 writer 写入**。共用报告 writer 不得写入保留路径：配置的 `smoke.report_path` 或 `smoke.modules.<id>.report_path`（含模块级覆盖与回落到项目级后的取值）解析为任一保留路径时，smoke 把共用报告改写到默认路径 `logos/resources/verify/smoke-report.md`，并在 `diagnostics` 中给出警告 `smoke_report_path_reserved`（点名配置项与原路径），不影响门禁；smoke JSON 的 `report_path` 为实际写入的默认路径。验收与部署的共用报告路径固定，不会碰撞。单模块项目不设保留路径，配置路径照旧生效。
- **原子发布**（delta-r1 F2）：CLI 写入或追加任何模块报告时，先在同目录写完整的临时文件，再以重命名替换正式路径；追加时临时文件内容为「旧内容 + 新段落」。写入过程中失败只留下临时文件（文件名不匹配保留路径），正式路径保持写入前的状态。

### 2.99.3 完成判据（单一判定）

- **验收、冒烟**：模块报告是普通文件，Summary 表中「模块 / Module」行的值等于目标模块 m，且首列为 `**Gate 3.5**`（验收）或 `**Gate 3.8**`（冒烟）的行，值恰为 `**PASS**`。文件缺失、不是普通文件、读不了、没有 Summary 表、缺「模块」行或其值不是 m（如被共用报告 writer 写入、内容属于另一模块）、没有 Gate 行、Gate 为 FAIL，都不算完成。只读这两行，不做全文匹配——失败用例的错误信息里出现 `PASS` 字样不影响结论。
- **部署**：模块部署报告是**普通文件且非空**即完成。同名目录、指向目录的链接、0 字节文件都不算。CLI 只在部署成功并落账后、以原子发布写出它（§2.99.2、§2.99.7），首次发布失败不会在正式路径留下残留，所以存在本身就是成功凭据。
- 这三条判定由同一个函数实现，供 status / next / watch 的 phase 派生（`deriveModulePhaseProgressViaFlow`）、overlay 派生（`flow-overlay-derive` 的 `file:` 谓词）、旧派生 `deriveModulePhaseProgress`（仅测试期等价断言）与 launch 共用。

### 2.99.4 前沿门与 fallback-skip

对多模块项目中的 initial 模块：

1. 先求非报告阶段（phase.3-6 / 3-7 / 3-8 以外）的 done / skipped；
2. 计算 fallback-skip（「已完成 phase 之前的空 phase 标 skipped」）时，**只用非报告阶段作锚点**：三个报告阶段即使已满足判据，也不会让前面的空阶段被标 skipped；
3. 再按顺序求三个报告阶段：满足 §2.99.3 判据，**且**其前面的每个阶段都已 done 或 skipped，才判 done。

效果：模块还在前期阶段时，别的模块触发的 verify 为它写下的 Gate PASS 验收报告不会让它跳阶段，current phase 不漂移。`when` 为假（如 `deployment_required: false`）的阶段照旧标 skipped，算作「已跳过」。顶层 `phases[]` 的派生不变（扫整个目录）。单模块项目的派生与 fallback-skip 不变。

### 2.99.5 verify 写模块验收报告（proposal-r1 F3）

- **覆盖的模块**：范围未启用、`--all`、`fallback-full` 时为全部已登记模块；`module` 模式时为范围 M。其中每个 initial 模块 m 写一份模块验收报告。未被覆盖的模块，已有模块报告保持不动。
- **m 的用例子集 U(m)**：文件判据与范围 M={m} 时的 `testFileInScope` 相同——m 前缀测试规格中的用例，加上不带已登记模块前缀的测试规格中的用例（功能规格 §2.96.4「用例归属」）。本提案的变更用例只在属于这些规格时计入，属于其他模块前缀规格的变更用例归那个模块。U(m) 为空时不写 m 的报告。
- **统计**：Defined / Executed / Passed / Failed / Skipped / Uncovered 只按 U(m) 计；手工用例排除规则与共用报告相同。
- **模块 Gate**：同时满足以下条件才为 PASS：
  1. U(m) 内零失败、零未覆盖；
  2. **预跑命令**：`pre_run.commands[]` 中带 `modules` 的命令组非零退出，只计入它服务的模块；不带 `modules` 的命令（范围未启用时的项目级命令）非零退出，计入每个被覆盖模块；
  3. **无法按用例或命令组归属的运行级拒绝**——结果账本不自洽、未定义结果 ID、沙箱判定失败（`sandbox.status=fail`）、切片核验失败——计入每个被覆盖模块。
- 因此「一个模块的失败不影响另一模块报告的 Gate」只对能可靠归属的失败成立：模块各有独立命令组时，A 组非零退出不影响 B；共享 runner 非零退出时所有模块都 FAIL。
- **写入时机**：在全部门禁（含沙箱改判）裁决之后、verify 输出最终结果之前写入；verify 在算出 Gate 之前就中止（如 `NO_TEST_CASES`）时不写任何模块报告。
- verify JSON、`VERIFY_PASS` / `VERIFY_FAIL` 与共用报告不变。

### 2.99.6 smoke 写模块冒烟报告

- **目标模块确定**（`resolveTargetModule` 为 `mode: module`，含提案上下文与版本上下文）且目标模块 t 为 initial 模块：写 `<t>-smoke-report.md`，用例子集为本次 S(t)（§2.98.6），Gate 与本次 smoke 的 Gate 3.8 相同。
- **未启用按模块区分**（§2.98.2）：项目级 smoke 的应覆盖用例就是全部规格，为每个 initial 模块各写一份，内容即项目级结果，「模块」行写各自的 id。
- **已启用、但本次不限定模块**（`scope.mode=project`）：不写任何模块冒烟报告，避免用项目级命令的结果覆盖模块命令的结果。
- 目标模块为 launched 模块时不写。smoke 在算出 Gate 之前就以错误退出时不写。PASS 与 FAIL 都写，与共用冒烟报告一致；`SMOKE_PASS` / `SMOKE_FAIL` 与账本行不变。
- **写入次序**（delta-r1 F1）：模块冒烟报告在共用报告的最后一次写入（含环境证据收尾按最终结论重写共用报告）之后写入，Gate 取最终结论。共用报告不会写入保留路径（§2.99.2），因此即使配置的 `report_path` 与本模块的模块报告同名，最终落在该路径上的也只有模块报告 writer 的内容。
- **路径碰撞不越权**：core（launched）提案的 smoke 即使配置了 `smoke.report_path: logos/resources/verify/team-smoke-report.md`，也只会把共用报告写到默认路径并给出 `smoke_report_path_reserved` 警告；`team-smoke-report.md` 保持不动，team 不因 core 的 PASS 完成 phase.3-8。

### 2.99.7 部署写模块部署报告（proposal-r1 F1、F2）

模块部署报告是**本模块一次成功部署的完成凭据**，只在成功边界发布：

- **何时写**：部署的目标模块 t（`resolveTargetModule`；`deploy-done` 为提案模块）为 initial 模块，且同时满足：
  1. 部署结果为成功（`result=done`）；
  2. 本次必要记录全部提交成功——提案通道为共用报告追加成功且 `DEPLOY_DONE` / `[deploy]` 勾选 / 账本写入成功；版本通道为账本写入成功。
- **哪些命令写**（CLI 统一处理，与通道无关）：`openlogos deploy`（script / ci，含 `--reconcile` 补记、`--rollback`）、`openlogos deploy --complete <id> --result done`（agent）、`openlogos deploy-done`。版本通道成功同样写——这是 initial 模块最常见的部署方式（没有本模块提案，或另一模块有活跃提案），不依赖共用报告的追加分支。
- **段落内容**：script / ci 与共用报告同一段落格式（本次结果、版本、日志位置、输出尾部）；agent 完成与 `deploy-done` 没有 CLI 执行输出，段落写部署 id、环境、通道、方式、版本及来源、结果、记录时间。
- **何时不写**：`DEPLOY_FAILED`、`DEPLOY_RESULT_UNKNOWN`、still-running、`--abandon`、dry-run，以及部署执行成功但记录提交失败（`DEPLOY_RECORD_FAILED`）。提案通道下共用报告照旧按实际结果追加诊断段，不受影响。
- **原子发布**：按 §2.99.2 先写临时文件再替换；首次创建与后续追加都如此。
- **写入失败**：记录已提交、模块报告发布失败（含正式路径被同名目录占用）时，命令以 `DEPLOY_RECORD_FAILED` 退出，`details.module_report_path` 指明路径；已提交的账本与标记不回滚。
  - **首次发布失败**（此前没有合格的模块部署报告）：正式路径上没有可被判据接受的文件（同名目录不满足「普通文件」），阶段保持未完成；修复写入问题后重新执行同一部署命令。
  - **已有成功报告时追加失败**：旧报告原样保留，仍是此前那次成功部署的完成凭据，阶段保持完成；本次部署只缺模块报告中的一段记录，以账本为准，需要补记时修复后重新执行同一部署命令。
- **deployment-executor**：经上述 CLI 命令完成的部署不手写模块部署报告。只有 CLI 不参与记录时（没有登记表或目标环境未配置 `deploy`，且该 initial 模块没有活跃提案、无法执行 `deploy-done`），才由 Skill 在部署**成功后**写 `<m>-deployment-report.md`；失败只写共用报告或部署记录中的失败摘要，不写模块报告。
- 目标模块为 launched 模块，或不限定模块时，不写模块部署报告。

### 2.99.8 launch 前置

- 多模块项目的 initial 模块：验收读 `<m>-acceptance-report.md`、冒烟读 `<m>-smoke-report.md`（均按 §2.99.3 只读 Gate 行），部署看 `<m>-deployment-report.md` 是否存在；是否要求部署与冒烟仍按 `moduleDeploymentRequired` / `moduleSmokeRequired`。只有共用报告、没有模块报告时拒绝，错误信息点名缺失的模块报告路径。
- 单模块项目的 launch 判定不变（读共用报告）。

### 2.99.9 写入白名单与沙箱

verify 与 smoke 的报告写入允许路径扩展到对应模块报告（`logos/resources/verify/<m>-acceptance-report.md`、`<m>-smoke-report.md`），沙箱规则其余部分不变。

### 2.99.10 兼容与非目标

- 多模块项目中 initial 模块此前在 phase.3-6 必然卡死；本变更后要靠模块报告推进。已有的共用报告不迁移、不回填，需要的模块重跑一次 verify / 部署 / smoke 即可（C01）。
- launch 对多模块 initial 模块改认模块报告；runlogos 的 team 需重跑一次 verify 与 smoke（C01 已写明）。
- CLI JSON 字段集合不变（status `phase_progress` 的取值随判据变化，结构不变）；不新增命令参数；不新增错误码（模块报告写入失败复用 `DEPLOY_RECORD_FAILED`）；smoke `diagnostics` 新增警告取值 `smoke_report_path_reserved`，只在多模块项目的配置报告路径落在保留路径时出现。
- 非目标：不改单模块项目「报告存在即完成」的语义；不给 JSON 增加模块报告字段；不为 launched 模块写模块报告；不 npm publish。

### 2.99.11 追溯

- 需求：`core-01-requirements.md`「S11/S13/S14/S19/S21/S42 多模块 initial 模块按模块阶段报告验收补充」。
- 场景：`core-S11-status-progress.md`「initial phase 派生（flow-derive）与两套 legacy done 语义」、`core-S13-verify.md`「多模块项目写模块验收报告」、`core-S14-launch-lifecycle.md`「多模块 initial 模块的 launch 前置」、`core-S19-smoke-gate.md`「多模块项目写模块冒烟报告」、`core-S21-deploy-done-marker.md` 与 `core-S42-environment-deploy.md`「initial 模块的模块部署报告」。
- 测试：UT-S11-101 起、ST-S11-53 起、UT-S13-122 起、ST-S13-33 起、UT-S14-22 起、ST-S14-27 起、UT-S19-90 起、ST-S19-33 起、UT-S21-23 起、UT-S42-29 起、ST-S42-09 起；smoke：SMOKE-core-298 起。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.12 本机测试环境发布（module-scoped-phase-reports）」。

## 2.100 提案分支同步主分支：同步处置清单与登记表合并

> 来源变更：branch-sync-generated-files（决策 C01；proposal-r1 F1～F4 处置）。权威规范见 `spec/branch-sync.md`；JSON 形态见 `spec/cli-json-output.md`「`openlogos branch sync|status --format json`」；本节描述用户可见行为。场景：S44。

### 2.100.1 命令与适用范围

- 新增命令组 `openlogos branch`，两个子命令：`sync`（把主分支同步进当前分支）与 `status`（只读：当前分支、主分支、共同起点、落后与领先的提交数）。它与既有的 `openlogos sync`（重新生成 AI 指令文件）无关。
- 两个命令在项目根运行，不要求存在活跃提案；只调用本机 git，不联网、不推送、不拉取、不创建分支与合并请求。主分支的引用是否最新由调用方负责。
- 都支持 `--base <ref>` 与 `--format json`。

### 2.100.2 主分支的确定

依次取：`--base` 参数；`logos.config.json` 的 `branch_sync.base_branch`；远端 `origin` 的默认分支。前面的来源给出了引用就不再回落。三者都没有或引用解析不到提交时报 `BRANCH_BASE_UNRESOLVED`，提示用 `--base` 指定；两条分支没有共同起点时报 `BRANCH_NO_MERGE_BASE`。

### 2.100.3 同步处置清单

同步时一律取主分支版本的文件集合。只收**重新验收就会整份重写**的文件。

- **内置项**：共用验收报告；多模块项目中各已登记模块的验收报告；测试结果账本（`verify.result_path`）；配置了的回归与增量结果路径。这些路径直接取自 verify 既有的路径解析，不另行定义。
- **项目追加项**：`logos.config.json` 的 `branch_sync.replace_paths`，用于项目自己写进验收目录、每次验收整份重写的文件。条目必须位于 `logos/resources/verify/` 之下，写法与 `guard.exempt` 的条目语法一致（`/` 结尾表示目录，`*` 独占一段）。
- **不进清单、也不能经任何配置进入清单的文件（保护路径）**：基线运行目录（每次运行的 staging、resolved、backup、commit-journal、run.json）、基线事件账本、部署报告（共用与各模块）。内置项与追加项合成清单后统一校验：任何来源的路径与它们重叠——包括 `verify.result_path`、`verify.regression_result_path`、`verify.incremental_result_path` 指向这些位置——都报 `BRANCH_SYNC_CONFIG_INVALID` 并点名来源配置项，同步不执行。verify 对这些配置的处理不变。
- **不进清单的其他文件**：部署制品与证据包、冒烟结果与报告。

不进清单的文件按普通文件交给 git 合并，CLI 不替换也不删除。两条分支各自独有的基线运行位于不同目录，同步后都保留；两条分支把同一次基线运行的同一个文件改成了不同内容时，CLI 把它报告为剩余冲突，不自动取舍。

清单只供同步使用。verify 沙箱的写入白名单不读清单，配置 `branch_sync.replace_paths` 不会让测试进程多出任何可写路径。

处置规则（只处理被 git 跟踪的文件，未跟踪或被忽略的同名文件不动；主分支跟踪了同一路径时同步在发起合并前拒绝，见 §2.100.6）：

| 主分支上 | 本分支上 | 处置 |
|---|---|---|
| 有 | 有或无 | 取主分支的内容 |
| 无 | 有 | 删除 |

### 2.100.4 登记表合并

`logos/logos-project.yaml` 在两条分支上都改过时，CLI 对照共同起点的版本逐条合并，不采用 git 的文本合并结果。

- **按键合并的列表**：`modules`、`features`、`scenarios` 以 `id` 为键，`resource_index` 以 `path` 为键。

  | 情形 | 结果 |
  |---|---|
  | 只有一边新增 | 保留该条目 |
  | 只有一边修改 | 取修改后的值 |
  | 只有一边删除，另一边没动 | 保留删除 |
  | 两边做了相同的改动 | 取其一 |
  | 一边删除、另一边修改 | 冲突 |
  | 两边改成不同内容 | 冲突 |
  | 两边新增键相同而内容不同的条目 | 冲突 |

- **计数器**：`scenario_counter`、`feature_counter`、`decision_counter` 的 `next_id` 取两边较大者；两边都推进过时在结果中提示可能重号。CLI 不检测、不修正重号。
- **其余顶层字段**：按整个值比较，只有一边改动时取改动的一边，两边改动不同为冲突。
- **资源索引的描述**：人工写的描述是条目内容的一部分，原样保留；CLI 不重新生成已有条目的描述。条目合并完成后调用既有的索引补录，只为磁盘上存在而索引中没有的文件补一条，不改写、不删除已有条目（含指向自动扫描范围之外文件的登记项）。
- **全有或全无**：出现任何冲突时 CLI 不写回登记表，把它列入剩余冲突并逐条点名所在字段与键；没有冲突时以本分支的版本为底稿写回，保留注释与排版，主分支新增的条目追加在所属列表末尾。
- 只有一边改过登记表时沿用 git 的结果；任一版本缺失或无法解析时不做条目合并，git 报告了冲突就列入剩余冲突。

### 2.100.5 与基线事务的关系

同步会改写登记表，基线事务也写这个文件。发起合并之前，CLI 先取得每个模块既有的事务锁，**持锁之后**再检查有没有未终结或损坏的基线提交记录：拿不到锁，或存在这样的记录时，以 `baseline_commit_in_progress` 拒绝并提示先完成恢复，不做任何改动。先取锁后检查，是为了不让基线进程在检查与取锁之间写下未终结的记录而不被发现。持锁期间 CLI 还会重新确认 HEAD、主分支提交与工作区状态没有变化。`branch sync` 自己不执行恢复。锁持有到命令结束。

### 2.100.6 拒绝执行的情形

以下情形 `branch sync` 拒绝执行，工作区、索引、分支指向与提案标记都不变：

| 情形 | 错误码 |
|---|---|
| 不是 OpenLogos 项目根 | `PROJECT_NOT_INITIALIZED` |
| 不在 git 仓库内或 git 不可用 | `BRANCH_NOT_GIT_REPO` |
| 有进行中的合并、变基、拣选、回退或二分查找 | `BRANCH_OPERATION_IN_PROGRESS` |
| 已跟踪的文件有未提交改动 | `BRANCH_WORKTREE_DIRTY` |
| 主分支无法确定 / 没有共同起点 | `BRANCH_BASE_UNRESOLVED` / `BRANCH_NO_MERGE_BASE` |
| `branch_sync` 配置非法，或清单中任何来源的路径与保护路径重叠 | `BRANCH_SYNC_CONFIG_INVALID` |
| 拿不到模块锁，或持锁检查时基线事务未终结 | `baseline_commit_in_progress` |
| 主分支新增的路径在工作区已被未跟踪或被忽略的文件占用 | `BRANCH_UNTRACKED_COLLISION` |
| git 因其他原因拒绝发起合并 | `BRANCH_SYNC_MERGE_FAILED` |

未入库文件的占用由 CLI 在发起合并前自行检查并列出路径，快进与不快进都适用。git 在真正的合并中会直接覆盖被忽略的本地文件（`--no-overwrite-ignore` 只在快进时生效），而这些内容被覆盖后中止合并也找不回来，所以不能等合并之后再处理。

合并发起之后中途失败（替换文件、写回登记表、清除标记或提交时出错）：CLI 中止本次合并，回到同步前，报 `BRANCH_SYNC_FAILED` 并说明是否已恢复。

### 2.100.7 结果与退出码

| 结果 | 含义 | 退出码 |
|---|---|---|
| 已同步（`synced`） | 主分支已同步进来并完成提交，工作区干净。本分支没有自己的提交、且主分支上未归档提案目录下没有被跟踪的验收与交付标记时为纯快进；否则为一个合并提交（被跟踪标记的删除在其中） | 0 |
| 已是最新（`up-to-date`） | 本分支已包含主分支；不产生提交、不清除标记、不取锁 | 0 |
| 仍有冲突（`conflicts`） | 清单内文件与登记表已按规则处理，还有别的冲突；合并现场保留 | 2 |

拒绝执行与中途失败的退出码为 1。

结果为「仍有冲突」时，CLI 列出每个剩余冲突的路径、类别（登记表、配置、规格、验收目录记录、提案、其他）与原因，不修改这些文件中的冲突内容。调用方解决后自行完成提交，或以 `git merge --abort` 放弃；合并进行期间再次执行 `branch sync` 会被拒绝。登记表条目冲突与基线运行文件分歧在 git 索引中不一定呈现为未合并，是否还有冲突以本命令的结果为准。

### 2.100.8 验收与交付标记失效

只要同步引入了主分支的提交（已同步或仍有冲突），CLI 清除本分支上每个未归档提案的 `VERIFY_PASS`、`VERIFY_FAIL`、`DEPLOY_DONE`、`SMOKE_PASS`、`SMOKE_FAIL`（与增量修正使用同一份失效清单），在结果中列出并提示重新验收。已是最新时不清除。

### 2.100.9 `branch status`

只读输出当前分支（HEAD 分离时为空）、主分支及其来源、共同起点、落后与领先的提交数。不修改文件、不取锁、不检查工作区是否干净、不预测冲突。

### 2.100.10 兼容与非目标

- 不执行这两个命令的项目行为不变；既有命令的输出、退出码与写入范围不变。
- **不改 verify 沙箱的写入白名单**，不改 verify 的任何行为。
- 不处理规格文档与代码的冲突；不统一发号；不创建分支、工作目录与合并请求；不推送、不拉取。
- 不把验收产物改为不入库。

### 2.100.11 追溯

- 需求：「S44: 提案分支同步主分支：生成文件与登记表」（S44-AC-01～S44-AC-17）。
- 规范：`spec/branch-sync.md`（配置项契约见 §4.8；`spec/logos.config.schema.json` 的 `branch_sync` 定义随实现交付）；`spec/cli-json-output.md`「`openlogos branch sync|status --format json`」。
- 架构：「五十六、提案分支同步：同步处置清单与登记表合并」；场景：`core-S44-branch-sync-generated-files.md`；交互设计：「S44: 提案分支同步主分支 — 交互规格」。
- 测试：`core-S44-test-cases.md`。

## 2.101 切片 checkpoint 验收范围（verify_scope）

> 来源变更：slice-verify-efficient-mode（决策 C01、C02、C03；proposal-r1 F1 处置）。权威格式见 `spec/test-slice-manifest.md` §2.3、§2.4、§3、§6.1、§7，`spec/test-results.md`「切片 checkpoint 的结果集合与 pending 语义」，`spec/cli-json-output.md`「status/next slice_verification_state」与「openlogos slice plan 输出合同」；本节描述用户可见行为。场景：S13「S13 切片 checkpoint 的 owned 验收范围」、S32「S32 切片规划冻结验收范围时序」。

### 2.101.1 问题

§2.37.2 的 checkpoint 集合把基线回归集 B（本提案未修改的全部既有用例）放进每一片的 eligible。用例规模大的项目里 B 占 eligible 的绝大部分（实测 4 个切片的 eligible 为 9640～9660 个，而各片 owned 只有 2～26 个），多切片提案的大半时间花在反复回归同一批既有用例上；这些回归在 final 还会再全量跑一次，checkpoint 阶段的基线回归只是把发现回归的时间点提前。用例规模小的项目基线回归几乎没有成本，现行做法仍然合适。

### 2.101.2 配置

`logos/logos.config.json` 的 `verify` 节点新增两个可选字段（本节为其权威定义；`spec/logos.config.schema.json` 的 `verify` 节点未限制额外属性，两字段不会被 schema 拒绝，schema 补录另案处理，取值合法性由 CLI 在 `slice plan` 判定路径上校验）：

| 字段 | 取值 | 缺省 | 含义 |
|---|---|---|---|
| `verify.slice_scope` | `auto` / `baseline` / `owned` | `auto` | `auto`：按用例数与阈值判定；`baseline`：保持现行行为（每片回归基线）；`owned`：不论用例数一律只验收 owned |
| `verify.slice_scope_threshold` | 正整数 | `1000` | `auto` 时的判定阈值 |

`auto` 的判定：`openlogos slice plan` 落盘那一刻已合并测试规格中已定义的非 manual UT/ST 用例数（集合 D 的大小，不与模块范围求交）大于等于阈值取 `owned`，否则取 `baseline`。判定只发生在「新划分」时（§2.101.3）。需要判定而两字段取值非法（`slice_scope` 不在枚举内、`slice_scope_threshold` 不是正整数）时，`slice plan` 以 `SLICE_PLAN_VERIFY_SCOPE_CONFIG_INVALID`（exit 1，点名配置项与取值）拒绝且两产物零改写；沿用与账本恢复路径不读配置，不受非法配置影响，恢复入口保持可达。

### 2.101.3 冻结与判定（`openlogos slice plan`）

验收范围在 `slice plan` 落盘时写进 manifest 的 `verify_scope`（`baseline` 或 `owned`），此后用例数变化、配置变化本身都不改变已冻结的范围。因为首次规划、自动恢复与重划是同一个命令（`spec/test-slice-manifest.md` §2.3、§2.4），`slice plan` 按以下顺序决定写入值，取第一条成立的：

| 情形 | 写入的 `verify_scope` | `verify_scope_source` |
|---|---|---|
| 在盘旧 manifest 可解析、其 `verify_scope` 合法或缺省，且新输入的 `slices` 与旧 manifest 的 `slices` 逐项相等（同一划分的幂等重跑、invalid / stale 的自动恢复） | 沿用旧值；旧值缺省时为 `baseline` 并显式写出 | `retained` |
| 在盘旧 manifest 可解析，但 `slices` 不相等（真正重划） | 按当前配置与用例数判定（§2.101.2） | `decided` |
| 旧 manifest 缺失、不可解析或 `verify_scope` 取值非法（manifest missing / invalid 的自动恢复） | 从 checkpoint 账本恢复：用本次将写出的判定实质分别按 `baseline` 与 `owned` 计算候选身份，与 `SLICE_CHECKPOINTS.jsonl` 中 `openlogos/slice-checkpoint@2` 的 PASS 行比对（只读，不写账本）。恰好一个候选命中 → 采用该值 | `recovered` |
| 同上，两个候选都命中 | 拒绝写入：错误码 `SLICE_PLAN_VERIFY_SCOPE_AMBIGUOUS`（exit 1），`tasks.md` 与 manifest 零改写；不得按当前配置择一 | — |
| 同上，两个候选都不命中（当前划分没有任何已确认切片，无进度可保） | 按当前配置与用例数判定 | `decided` |

「`slices` 逐项相等」与重划判据同源：比较的是即将写出的 `slices` 数组与旧 manifest 的 `slices` 数组（逐字段、保序），不比较 `generated_at` 或指纹。`@1` 账本行按文件字节绑定，无法被重建的 manifest 命中，不参与恢复。

### 2.101.4 身份与兼容

manifest 判定实质身份（`spec/test-slice-manifest.md` §6.1）只在 `verify_scope = owned` 时把该字段加入哈希输入；`baseline` 与字段缺省按现行公式计算，与升级前逐字节相同。因此：

- 升级不使任何在途提案的已确认 checkpoint 失效；旧 manifest 被同一划分重跑补写 `verify_scope: "baseline"` 后身份不变。
- 同一划分的 `baseline` 与 `owned` 两份 manifest 身份不同，PASS checkpoint 不会跨范围冒充。

### 2.101.5 checkpoint 行为

- 集合：`owned` 范围 `eligible = owned(P) ∪ owned({A})`，`baseline` 范围不变（§2.37.2）；pending 两者相同。final 的集合（`eligible = D`）、100% 覆盖、一致性与 `VERIFY_PASS` 写入规则全部不变，作为唯一的全量回归门。
- 注入：checkpoint 预跑前注入 `OPENLOGOS_VERIFY_SLICE_SCOPE`（§2.37.4）；宿主的 runner 可据此只运行覆盖 eligible 的测试文件。ID 到测试文件的映射由各项目 runner 自行决定，OpenLogos 不消费 `runner_selectors`。
- 报告：共用验收报告的 checkpoint 摘要新增「验收范围」行（`baseline` / `owned`）；`owned` 时注明「基线回归由 final 承担」。`owned` 范围的 checkpoint 不写、不改模块验收报告（§2.37.4）。
- 与模块范围（§2.96）叠加：`owned` 范围下 eligible 不含 B，与范围 S 求交后仍为 `owned(P) ∪ owned({A})`（变更测试 C 始终在 S 内）。

### 2.101.6 机器输出

- `status` / `next` 的 `slice_verification_state` 新增 `verify_scope`：manifest 有效时为其冻结值（缺省为 `baseline`），manifest 缺失 / 非法 / 不适用时为 `null`。
- `openlogos slice plan` 成功输出新增 `verify_scope` 与 `verify_scope_source`（`retained` / `recovered` / `decided`）；文本摘要新增一行「验收范围」。既有五个 `data` 字段的语义与取值不变。

### 2.101.7 非目标

- 不改 final：仍跑全量、仍要求 100% 覆盖。
- 不按全量耗时自动判定范围（耗时随机器负载波动）；不按「触达场景的全部既有用例」划范围（大场景上等于近全量）。
- 不新增 CLI 参数；不改 checkpoint 账本格式与采信规则。
- 宿主侧 runner 选文件、派发提示词与代码评审顺序归 RunLogos 提案 `driver-efficient-verify-mode`。

## 2.102 企业知识沉淀与场景引用（S45）

> 来源变更：enterprise-knowledge-base（决策 C01～C06；proposal-r1 F1～F5、r2 F1/F4、r3 F4 处置）。需求见 `core-01-requirements.md`「S45: 企业知识沉淀与场景引用」；场景见 `core-S45-enterprise-knowledge.md`；目录约定见 `spec/directory-convention.md`「logos/resources/knowledge/」；change-lint 机器契约见 `spec/cli-json-output.md` §3.15。

### 2.102.1 问题

规格链（需求 → 产品设计 → 场景 → API/DB → 测试）只承载「本次要做什么」，没有承载「企业既有、必须遵守的规则」的一等资源。`logos/resources/reference/` 只是素材堆放区：无编号、不可引用、Skill 不读取；`logos/resources/decisions/` 记录的是本项目研发中的设计取舍，不是外部既定的事实与约束。结果是 AI 设计的流程「看起来对、实际违规」，规则下一次迭代即丢失，规则变化时无法反查受影响场景。

### 2.102.2 资源与目录

| 位置 | 内容 | 写入方式 |
|---|---|---|
| `logos/resources/knowledge/<module>-KXX-<slug>.md` | 提炼后的知识条目（规格资源，受 guard 保护） | `openlogos knowledge apply`（无需活跃提案，§2.103）；或提案内 `deltas/knowledge/` → `openlogos merge`；initial 项目也可直接写 |
| `logos/resources/knowledge/TAGS.md` | 标签表（标签、别名、说明；§2.103.6） | 只经 `openlogos knowledge apply` |
| `logos/resources/knowledge/.tags-enabled` | 标签表启用标记（§2.103.6） | 只经 `openlogos knowledge apply`，此后不删除 |
| `logos/resources/knowledge/INDEX.md` | 总索引，落盘条目的派生视图（§2.103.7） | `openlogos knowledge apply` / `openlogos knowledge index` |
| `logos/resources/reference/knowledge/` | 企业原始资料（制度原文、接口说明等） | 直接写入（`reference/` 为 guard 默认豁免目录，不经 delta）；或经 `openlogos knowledge apply` 候选目录的 `sources/` 复制（显式 `guard.exempt` 不含 `reference/` 的项目只能用此方式） |

- 新 delta 类别 `knowledge` 映射 `deltas/knowledge/ → logos/resources/knowledge/`，与既有类别一起维护在 `DELTA_TO_RESOURCE`、两处合并类别白名单与 `classifyCanonicalTargetCategory`（类别名 `knowledge`）中。
- 原始资料与条目都进入 git 仓库（决策 C05）。AI 写入原文时必须提示「原文将随仓库 push 扩散，push 前请确认可公开范围」。
- `openlogos init` 创建 `logos/resources/knowledge/` 与 `logos/resources/reference/knowledge/` 两个空目录。
- `TAGS.md`、`.tags-enabled`、`INDEX.md` 不是知识条目，不参与 KXX 编号、条目结构校验与 S37 守恒注册，不进入有效知识视图与 `resource_index`（来源变更 knowledge-direct-intake）。

### 2.102.3 条目结构

每个条目是一份 Markdown 文档，固定结构如下：

````markdown
# K03：退款审批规则

## 元数据

```yaml
type: rule                 # rule | term | external-system | compliance | process
scope: module              # global | module
module: core               # scope=module 时必填
tags: [退款, 审批]
status: active             # active | deprecated
source:
  - path: logos/resources/reference/knowledge/finance-refund-policy-v3.md
    version: v3（2026-10）
```

## 规则

| ID | 规则 | 状态 | 例外 |
|---|---|---|---|
| K03-R1 | 单笔退款金额大于 5000 元时必须经财务二审 | active | 无 |
| K03-R2 | 退款原路返回，不得退到其他账户 | active | 原支付渠道已注销时转人工处理 |

## 说明
（背景、术语定义、外部系统现状等自由文本）
````

- **身份**：条目 ID 以文件名中的 `KXX` 为准，H1 标题以同一 `KXX` 开头；规则 ID 是「规则」表首列中以本条目 `KXX-` 为前缀的 `KXX-Rn`。
- **type**：只有 `type=rule` 的条目要求「规则」表，且每条规则必须可判定（能回答「某个设计是否违反它」）。`term`、`external-system`、`compliance`、`process` 条目可以只有「说明」，场景用条目级 `KXX` 引用。
- **scope**：`global` 的条目在任意模块的设计中都被加载；`module` 的条目只在 `module` 字段所指模块中加载。
- **status**：条目级 `status` 与规则行的「状态」列取值都只有 `active` / `deprecated`。
- 条目结构不含本体建模字段（决策 C02）。
- **结构有效性**：条目满足以下全部条件才是**有效条目**（该清单为穷尽判据，设计加载与合并准入共用）：①H1 以文件名中的同一 KXX 开头；②有「元数据」节且其中 YAML 可解析；③`type`、`scope`、`status` 齐全且取值合法，`scope=module` 时 `module` 非空；④`tags` 是非空的字符串列表；⑤`source` 是非空列表，每项有 `path` 与 `version`：`path` 为仓库相对路径（不以 `/` 开头、不含 `..`），规范化并解析真实路径（含 symlink）后必须落在 `logos/resources/reference/knowledge/` 之内，且指向该目录下存在的普通文件（路径归属判定复用 `canonical-target.ts` 的 `existingPathContained` / `contained`），`version` 为非空字符串；⑥`type=rule` 时有「规则」表，且表中**每一行**首列都是以本条目 KXX 为前缀的 `KXX-Rn`、「状态」列为 `active` 或 `deprecated`——混入错误前缀或格式不符的行即整个条目无效（不是只忽略该行）。本提案新增或修改的条目不满足时判 violation `knowledge_entry_invalid`（诊断点名缺失项），合并被拒。已合并的存量条目不满足时，仍以文件路径与 KXX 进入视图，参与重号判定与诊断，但**不是有效引用目标**：场景引用它判 `knowledge_reference_unknown`，`message` 注明「目标条目结构无效」；Skill 加载时同样不把它作为依据。

### 2.102.4 编号与唯一性

- **定号时机**：KXX 在编写 delta 时由 writer 确定，写入文件名与标题，不设计数器。取「有效知识视图中最大 KXX + 1」，统计含 `deprecated` 条目；条目内新规则取「本条目最大 Rn + 1」，统计含 `deprecated` 规则。
- **规划期预定**：用户在规划阶段已提供、尚未形成 delta 的资料，由 change-writer 在 `tasks.md` 的 `[delta]` 中规划对应 `deltas/knowledge/` 任务并预定 KXX；进入规格编写时按该 ID 引用。
- **唯一性**：有效知识集合内两个文件使用同一 KXX，或同一条目内重复 Rn，判 violation `knowledge_id_duplicate`，列出两个来源路径，该 ID 的任何引用都拒绝解析（既不按 unknown 也不按存在处理）。修复方式：在合并前把本提案新增的条目显式重编号，并同步改写本提案内的引用。

### 2.102.5 退役：不删除、不复用、不改写

- **不删除**：已合并的条目与规则不允许物理删除。针对已合并条目的 `REMOVED`、`REMOVED-ITEMS`，改变已合并条目文件名中的 KXX，以及已合并的条目或规则在合成结果中消失（含 `MODIFIED` 漏抄规则行的隐式删除），判 violation `knowledge_removal_forbidden`。本提案自己新增、尚未合并的条目不受限，可在合并前自由删除或重编号。
- **退役**：条目退役把元数据 `status` 改为 `deprecated`；规则退役把规则行「状态」列改为 `deprecated`。文件名、KXX、KXX-Rn 原样保留并继续占号，因此「最大号 + 1」永不重新分配已用编号。
- **冻结**：合并准入时对照当前已生效版本（见 §2.102.6）与候选后态。冻结范围：
  - **退役条目**（元数据 `status: deprecated`）：整个条目冻结——H1 标题、「元数据」、「规则」表的全部行、「说明」节正文（术语与外部系统条目被 `KXX` 引用时，其定义就在这里）都必须与已生效版本逐字一致。
  - **退役规则**（规则行「状态」为 `deprecated`）：该规则行的「规则」「状态」「例外」三列都必须与已生效版本逐字一致；同条目其他 `active` 规则不受影响。
  - 重新激活或改写上述任一内容判 violation `knowledge_retired_id_mutated`，诊断给出 ID、已生效版本路径与 delta 路径。新的业务规则一律使用新 ID。
- **修订**：仍为 `active` 的规则允许 `MODIFIED` 作为同一规则的修订（如阈值 5000 → 8000）。语义已变成另一条规则时，Skill 规定必须新开 ID 并退役旧 ID。
- 退役条目或规则仍被引用只产生 warning `knowledge_reference_deprecated`。

### 2.102.6 有效知识视图

有效知识视图是当前提案视角下知识条目的候选后态。它沿用 change-lint 既有的合并阶段判定（与依赖前态的其他检查同一套 `priorStateOf` 语义、与 merge 准入同判），按提案所处阶段计算，不把已应用的 delta 重放到已落盘文档上：

| 阶段 | 判定 | 合成前态 | 候选后态 | 禁止删除 / 退役冻结的比较对象 |
|---|---|---|---|---|
| 首次合并前 | 提案无 `SPEC_MERGED` | 当前磁盘上的 `logos/resources/knowledge/` | 前态叠加 `deltas/knowledge/` 每个目标的唯一有效 delta | 当前磁盘（即已生效版本） vs 候选后态 |
| 已合并、无待应用修正 | 有 `SPEC_MERGED`，delta 摘要与已合并摘要相同（或无合并基线） | 不合成 | 直接读已落盘文档（delta 已应用，不重放） | 不比较（无待写入内容） |
| 待应用修正 | 有 `SPEC_MERGED`、有合并基线且 delta 摘要 ≠ 已合并摘要 | 现有合并基线（`resolvePendingAmendContext` 的 `beforeOf`） | 合并基线叠加修正后的 delta，目标集合与 `merge-amend` 的重组 / 新增 / 恢复集合一致（含撤回 MODIFY 时恢复基线内容；恢复目标即使已没有任何 delta 文件、甚至 `deltas/knowledge/` 已被删除，也纳入比较） | 当前磁盘上已生效的知识 vs 候选后态（不退回合并基线比较，避免漏掉首次合并已生效的退役） |

- 首次合并时整文件 ADDED 的条目，在「已合并、无待应用修正」阶段直接读落盘文档，不会因重放从 CREATE 变成 MODIFY；同一提案后续对它的修正按「待应用修正」以合并基线计算，校验出的后态与 `merge-amend` 实际写入一致。

- Skill 设计时加载与 change-lint 引用解析**共用**这一视图，所以同一提案内新录入的条目可被同批新场景引用，merge 准入（`openlogos merge` 写入前执行的 change-lint）不被阻断。
- 有效场景视图 = 场景文档的候选后态，用于引用解析与退役告警。
- 有效场景视图按同一阶段规则计算。
- 视图只叠加当前提案的 delta，不叠加其他提案、archive 或 baseline staging。

### 2.102.7 场景引用

场景文档新增可选章节 `## 适用业务约束`，固定为表格：

| 引用 | 作用位置 | 说明 | 例外 |
|---|---|---|---|
| K03-R1 | Step 4「提交退款」；EX-12.2 | 金额大于 5000 元时走财务二审分支 | 无 |
| K05 | Step 2「计算结算日」 | 「结算日」按银行清算日历取值 | 无 |

- 首列是 `KXX`（条目级）或 `KXX-Rn`（规则级）引用；两种引用走同一校验入口。
- 「例外」列记录用户裁决的本次例外及理由（见 §2.102.9）；没有例外写「无」。
- 场景与知识的关联以场景侧为唯一事实源，知识条目不反写场景列表。

### 2.102.8 Skill 加载规则

| Skill | 加载时机 | 产出要求 |
|---|---|---|
| prd-writer | 写需求与验收条件前 | 验收条件涉及规则时写明依据的 `KXX` / `KXX-Rn` |
| product-designer | 写功能规格与交互前 | 交互与规则冲突时列出冲突并停下询问 |
| scenario-architect | Step 1 加载场景上下文时 | 场景文档写「适用业务约束」章节；时序与异常分支体现被引用规则 |
| change-writer | 事实扫描时；用户提供新资料时 | 冲突写入 `clarification@1` 未决队列；只提供资料时经 `knowledge apply` 直接录入、不立案；知识修订须与场景同批生效时规划 `deltas/knowledge/` 任务并预定 KXX；原文写入 `reference/knowledge/`（或候选 `sources/`）并提示扩散风险；退役或修订规则前用 `knowledge refs` 查看影响面 |
| test-writer | 设计 UT / ST 前 | 从场景引用的 `KXX-Rn` / `KXX` 派生用例，在用例描述中标注知识来源 |

- **录入入口不受「无知识则跳过」影响**：Skill 先判断本轮用户是否提供了待沉淀的企业资料。提供了就进入录入分支——即使项目还没有 `logos/resources/knowledge/`、`logos/resources/reference/knowledge/` 与 `deltas/knowledge/`（如升级前就已 launched 的存量项目首次录入）。默认走直接录入（§2.103）：在项目根之外新建一次性候选目录，写入完整条目、需要变更的 `TAGS.md` 与原文（`sources/`），运行 `openlogos knowledge apply <候选目录>`，按输出逐条修正后重跑直到通过；新编号取 `openlogos knowledge list` 中最大 KXX（含 `deprecated`）+ 1，视图为空时为 K01。只有知识修订必须与场景修改同批生效时，才由 change-writer 规划知识 delta 并预定编号（§2.103.5）。initial 项目也默认使用 apply。录入完成后再加载。只有「项目没有任何知识条目、本提案没有知识 delta、且本轮用户没有提供资料」时才跳过加载。
- 加载方式：运行 `openlogos knowledge list --module <当前模块> [--tag <标签>]`（有效知识视图的元数据，含活跃提案知识 delta，§2.103.8），按 `scope` 与 `tags` 筛选，再用 `openlogos knowledge show <KXX>` 读取命中条目的合成后全文（§2.103.8；不沿 `list` 返回的 `path` 直接读 delta）。标签取自 `TAGS.md`（含别名）。`INDEX.md` 只供人阅读，不作为设计时的筛选依据（它不含活跃提案的知识 delta）。不依赖 `resource_index` 的 desc，不引入语义检索。
- 视图中存在 `knowledge_id_duplicate` 时，Skill 不得解析该 ID，先提示用户修复重号；结构无效的条目不作为依据，先提示用户补齐元数据。

### 2.102.9 冲突裁决

需求或设计与某条规则冲突时，AI 不硬阻断、不静默取舍（决策 C04）：

1. change-writer 把冲突写入 proposal 的 `clarification@1` 未决队列，一次只问一个决定；
2. prd-writer / product-designer / scenario-architect 在产出中列出冲突（规则 ID、冲突点、可选处理）并停下询问；
3. 用户裁决「本次例外」时，在场景「适用业务约束」的「例外」列记录理由；裁决「规则已过时」时，按 §2.102.5 规划知识 delta（修订或退役后新开 ID）。

不新增门禁，不新增 flow 节点。

### 2.102.10 change-lint 校验

| 检查 | 范围 | 结果 |
|---|---|---|
| 引用不存在 | 本提案触及的场景目标中「适用业务约束」的引用 | violation `knowledge_reference_unknown`（诊断给出场景文件与行） |
| 引用已退役 | 同上，以及引用本提案退役条目 / 规则的有效场景 | warning `knowledge_reference_deprecated`（不改退出码） |
| 编号重复 | 本提案触及知识时的完整有效知识集合；以及本提案场景引用到的 ID | violation `knowledge_id_duplicate` |
| 删除已合并条目 / 规则 | 本提案 `deltas/knowledge/` | violation `knowledge_removal_forbidden` |
| 退役 ID 被改写 | 本提案 `deltas/knowledge/` 的候选后态对照已生效版本 | violation `knowledge_retired_id_mutated` |
| 条目结构无效 | 本提案新增或修改的条目；`deltas/knowledge/` 下的 `TAGS.md` / `INDEX.md` / `.tags-enabled` | violation `knowledge_entry_invalid` |
| 条目标签不在标签表（标签表已启用，§2.103.6） | 本提案新增或修改的条目 | violation `knowledge_tag_unknown`；被引用的目标条目标签不在表中时按引用不存在报 `knowledge_reference_unknown` |
| 标签表已启用但词表丢失（§2.103.6） | 本提案场景中的每一处知识引用；本提案每个知识 delta | violation `knowledge_tags_missing` |
| 存在未完成的知识录入事务（§2.103.4） | L10 启用时 | violation `knowledge_apply_incomplete` |

- 各检查的前态与候选后态按 §2.102.6 的阶段规则计算；「已合并、无待应用修正」阶段只做引用解析与重号，不比较删除与冻结。
- L10 的启用条件：本提案有 `deltas/knowledge/`，或本提案场景 delta 含「适用业务约束」章节，或提案处于待应用修正阶段且修正目标集合（`merge-amend` 的重组 / 新增 / 恢复三类）含 `logos/resources/knowledge/` 下的目标——撤回最后一个知识 delta、删除空的 `deltas/knowledge/` 目录后，被恢复为合并基线内容的知识目标仍在恢复集合中，照常比较当前已生效版本与候选后态。三者都不满足时 L10 不执行，change-lint 输出与升级前一致。
- 恢复目标没有对应的 delta 文件，其诊断的 `path` 使用实际恢复的规范目标路径（`logos/resources/knowledge/<module>-KXX-<slug>.md`）。
- KXX 与 KXX-Rn 纳入 S37 条目守恒 ID 注册表，作用范围限 `logos/resources/knowledge/` 下的文档；场景文档中引用表首列的 KXX 不作为场景文档自身的条目 ID。
- 条目有效性与标签表三态与 `openlogos knowledge apply` 共用同一判据（§2.103.11，来源变更 knowledge-direct-intake）；L10 的启用条件与检查范围不因此扩大。

### 2.102.11 合并与登记

- 提案通道：知识条目经现行 `openlogos merge`（`mergeDirect`）与场景、`resource_index` 的 CREATE 登记、`SPEC_MERGED` 同批一次原子提交；不新增落盘事务，merge-executor 职责不变（只读复核与交接）。合并后 `INDEX.md` 不自动刷新，由 `openlogos knowledge index` 刷新（§2.103.5）。
- 直接录入通道：`openlogos knowledge apply` 自身完成校验与原子写入（§2.103.4），不经 merge、不写 `SPEC_MERGED`；录入的条目由 `openlogos sync` / `index` 补录进 `resource_index`（来源变更 knowledge-direct-intake 修订：原「不新增 `openlogos knowledge` 命令」由其决策 C04 推翻）。
- `openlogos sync` / `openlogos index` 的资源索引扫描纳入 `logos/resources/knowledge/`，使 initial 阶段直接写入与 apply 录入的条目也能补录进 `resource_index`；只收录规范命名的条目文件，不收录 `TAGS.md`、`INDEX.md`、`.tags-enabled`。
- 新场景 S45 在规格合并提交时登记进 `logos/logos-project.yaml` 的 `scenarios[]`（module `core`、feature `F04`），`scenario_counter.next_id` 推进到 46。

### 2.102.12 非目标

- 不做语义检索 / 向量库，不接入外部知识源。
- 不持久化规则 → 场景反向索引（`openlogos knowledge refs` 实时计算，§2.103.9）；不做 `openlogos impact` 按规则反查。
- 不提供 knowledge-curator 自动提炼 Skill。
- 不支持物理删除已合并的知识条目或规则；不做保密分级与加密存储。
- change-lint 不对全仓既有场景做引用全量扫描，只校验本提案触及的范围（§2.102.10）；全库扫描由只读的 `openlogos knowledge check` 承担（§2.103.10）。
- 不把知识目录加入 guard 豁免、不支持文件工具直写；不自动合并同义标签；不提供 git pre-commit 钩子（来源变更 knowledge-direct-intake）。

### 2.102.13 追溯

- 需求：「S45: 企业知识沉淀与场景引用」S45-AC-01～S45-AC-25（S45-AC-14～S45-AC-25 的增量规则见 §2.103）。
- 场景：`core-S45-enterprise-knowledge.md`。
- 架构：「五十七、企业知识资源：类别注册、有效知识视图与引用校验」。
- 测试：`core-S45-test-cases.md`；安装态 smoke：SMOKE-core-318～SMOKE-core-320、SMOKE-core-321～SMOKE-core-323。

## 2.103 企业知识直接录入、强拦截与检索辅助（S45 增量，knowledge-direct-intake）

> 来源变更：knowledge-direct-intake（决策 C01～C06；proposal-r1 F1～F5、r2 F2/F3、r3 F3 处置）。需求见 `core-01-requirements.md`「S45: 企业知识沉淀与场景引用」S45-AC-14～S45-AC-25；场景见 `core-S45-enterprise-knowledge.md` Step 12～19；JSON 契约见 `spec/cli-json-output.md`「`openlogos knowledge` 命令组」。本节是 §2.102 的增量：条目结构、编号、退役与引用语义不变，只新增不经提案的录入通道、标签表、总索引与检索辅助。

### 2.103.1 问题与边界

S45 首版只能经提案链（立案 → 决策澄清 → delta → merge → verify → archive）录入知识。知识条目是设计输入资料，录入本身不改变任何场景、接口或代码，却与业务规格变更承担同样的流程成本；条目增多后也只能逐个读元数据筛选，没有总索引、没有反查，`tags` 是自由文本。

本节的边界：

- **知识目录保持受保护**。不把 `logos/resources/knowledge/` 加入 guard 豁免，不支持用文件工具直写；唯一免立案写入口是 `openlogos knowledge apply`（决策 C01，review r1 F2）。
- **写入前强拦截**。apply 在落盘前校验整个候选批次，任一判据不通过即零写入（决策 C02）；所有宿主结论一致，不依赖宿主的写后回滚能力（决策 C06 的宿主差异因此消失，其兜底部分适用于人工编辑）。
- **提案通道保留**。`deltas/knowledge/` 与 change-lint L10 照常可用，用于「知识修订必须与场景修改同批生效」。

### 2.103.2 命令总览

| 命令 | 作用 | 写入 | 需要活跃提案 |
|---|---|---|---|
| `openlogos knowledge apply <候选目录> [--format json]` | 校验并录入一批条目、标签表与原文 | 是（知识目录、原文目录） | 否 |
| `openlogos knowledge apply --init-tags [--format json]` | 不带新条目，只启用（或重新初始化）标签表 | 是 | 否 |
| `openlogos knowledge apply --recover [--format json]` | 只恢复上一次被中断的录入事务（§2.103.4「事务」），不录入新内容 | 是（回滚未完成的事务） | 否 |
| `openlogos knowledge index [--format json]` | 重新生成 `INDEX.md` | 是（仅 `INDEX.md`） | 否 |
| `openlogos knowledge check [--format json]` | 全库诊断 | 否 | 否 |
| `openlogos knowledge list [--module <m>] [--tag <t>] [--format json]` | 输出有效元数据（含活跃提案知识 delta） | 否 | 否 |
| `openlogos knowledge show <KXX> [--format json]` | 输出一个条目在有效知识视图中的合成后全文（含活跃提案知识 delta） | 否 | 否 |
| `openlogos knowledge refs <KXX|KXX-Rn> [--format json]` | 反查引用 | 否 | 否 |

- 各命令须在项目根执行（与其他 openlogos 命令相同）；`logos/logos.config.json` 不存在时退出码 2。
- initial 与 launched 项目都可用；initial 项目仍可直接写知识目录（§2.102.2），但 Skill 默认使用 apply。

### 2.103.3 候选目录

```text
<候选目录>/
├── <module>-KXX-<slug>.md     # 0～n 个完整条目文件：新建，或整文件替换同名已录入条目
├── TAGS.md                    # 可选：完整标签表，整文件替换
└── sources/                   # 可选：原文，复制到 logos/resources/reference/knowledge/<同名文件>
    └── <文件名>
```

- **位置**：Skill 默认在项目根之外新建一次性临时目录（如系统临时目录下 `mktemp -d` 的结果）。guard 规范「管辖边界」规定项目根之外的写入不受 guard 管辖，因此任何 `guard.exempt` 配置（包括显式 `[]`）下都能写入候选（review r2 F2）。apply 也接受项目内路径（如 `reference/` 仍豁免时），但不接受位于 `logos/resources/knowledge/` 之内的路径。
- **允许的内容**：只有上述三类。条目文件名必须满足 §2.102.3 的规范命名（`^[a-z][a-z0-9-]*-K\d+-[^/]+\.md$`）；`sources/` 下只允许普通文件、不含子目录。出现其他文件或目录、symlink、`INDEX.md`、`.tags-enabled`，或既无条目、无 `TAGS.md`、无原文又未带 `--init-tags` → `knowledge_apply_input_invalid`。
- **原文**：目标 `logos/resources/reference/knowledge/<文件名>` 已存在且字节相同 → 视为无变化；已存在而字节不同 → `knowledge_apply_input_invalid`（提示用新文件名，如 `-v4`，旧版原文继续被旧条目的 `source` 指向）。
- **与活跃提案的冲突**（review delta-r1 F2）：存在活跃提案，且该提案尚未合并或处于待应用修正阶段（§2.102.6）时，以下任一情况 → `knowledge_apply_conflict`，提示改在提案内修改、改用其他编号，或等提案合并后再录入：
  - 其 `deltas/knowledge/`（含待应用修正的恢复集合）中有与某个候选条目同名的目标；
  - 候选条目的 KXX 已被该提案有效知识视图中另一个文件名的条目占用，或某条候选规则的 `KXX-Rn` 在该视图中属于另一个文件——即在「apply 后的磁盘条目 + 该提案知识 delta」（按 §2.102.6 阶段规则合成，见判据 6）上出现重号。
  没有活跃提案，或提案已合并且无待应用修正时，提案视图等于磁盘，不另行检查。
- apply 不删除候选目录；清理由调用方负责。

### 2.103.4 apply 的校验与写入

**前态与候选后态**：

```text
before        = 当前磁盘 logos/resources/knowledge/ 中的条目、TAGS.md 与 .tags-enabled（已接受内容）
before_state  = 标签表三态(before)                                    # §2.103.6
after_entries = before 的条目按文件名用候选条目新增或整文件替换
after_tags    = 候选 TAGS.md                                           # 显式提供时整表替换
                ?? 磁盘 TAGS.md                                         # enabled
                ?? (before_state ∈ {从未启用, 已启用但词表丢失} 且（首次启用或带 --init-tags）时，按 §2.103.6 由 after_entries 与 proposal_view 中的条目生成的表)
                # before_state = 已启用但词表丢失、既无候选 TAGS.md 又无 --init-tags → 判据 2 拒绝，不计算后态
after_sources = 磁盘 logos/resources/reference/knowledge/ ∪ 候选 sources/
proposal_view = 活跃提案尚未合并或待应用修正时：after_entries 按 §2.102.6 叠加该提案 deltas/knowledge/；否则等于 after_entries
```

**判据**（全部在写入前执行，任一不通过即整批拒绝）：

| # | 检查 | 范围 | 不通过时的 code |
|---|---|---|---|
| 1 | 输入合法 | 候选目录（§2.103.3） | `knowledge_apply_input_invalid` / `knowledge_apply_conflict` |
| 2 | 词表可用 | `before_state = 已启用但词表丢失` 且候选不含 `TAGS.md`、也未带 `--init-tags` | `knowledge_tags_missing` |
| 3 | 结构有效 | 每个候选条目，按 §2.102.3 六条判据；`source.path` 在 `after_sources` 上判定存在与归属 | `knowledge_entry_invalid` |
| 4 | 标签表格式 | `after_tags`（§2.103.6） | `knowledge_tags_invalid` |
| 5 | 标签判据 | ① 每个候选条目的每个标签都在 `after_tags` 中；② `after_tags` 与前态词表不同时（含 `never` / `missing` 恢复到 `enabled`），每个**应保留**的非候选条目——范围是 `after_entries` 与 `proposal_view`（含只存在于活跃提案知识 delta 中的条目）；前态为 `enabled` 时指标签原本都被旧表覆盖的条目，前态为 `never` / `missing` 时指全部结构有效的条目——的每个标签仍在 `after_tags` 中 | `knowledge_tag_unknown`（`path` 为未被覆盖的条目） |
| 6 | 编号唯一 | `after_entries` 全集：同一 KXX 对应两个文件，或同一条目内重复 Rn；另在 `proposal_view` 上执行同一检查，只由提案 delta 引起的重号按判据 1 报 `knowledge_apply_conflict` | `knowledge_id_duplicate` / `knowledge_apply_conflict` |
| 7 | 禁止删除 | 被替换的已录入条目：`before` 中存在的 `KXX-Rn` 在候选中消失 | `knowledge_removal_forbidden` |
| 8 | 退役冻结 | 被替换的已录入条目：`before` 中为 `deprecated` 的条目或规则，按 §2.102.5 的冻结范围逐字比较 | `knowledge_retired_id_mutated` |
| 9 | 受影响引用 | 按**配对视图**比较（review delta-r2 F5）：① 磁盘场景文档的引用，前态在 `before` 知识上解析、后态在 `after_entries` + `after_tags` 上解析；② 有未合并或待应用修正的活跃提案时，该提案场景 delta（按 §2.102.6 合成的候选场景）的引用，前态在「`before` 叠加该提案知识 delta」上解析、后态在 `proposal_view` + `after_tags` 上解析。前态能解析到有效条目的引用，后态必须仍能解析。`before_state = 已启用但词表丢失` 时，前态的「能解析」按不含标签判据的结构有效性判定，因此恢复后的词表必须让两类引用都重新有效 | `knowledge_reference_unknown`（`path` 为磁盘场景文件或提案场景 delta） |

- 判据 7、8 的比较对象是 `before`（本次 apply 前已接受的内容，即当前生效版本），**不是 git HEAD**；两次 apply 之间不需要提交（review r1 F4）。
- 新增条目的 KXX 取 `after_entries` 中最大 KXX（含 `deprecated`）+ 1 由 Skill 负责；apply 不自动改号，只校验唯一性。
- warning（不改结论）：`knowledge_tag_synonym`（§2.103.6）。
- **事务**（全部判据通过后；review delta-r1 F1）：写入复用 baseline-on-touch 的批次提交与恢复原语（`cli/src/lib/baseline-apply.ts` 的 `applyBaselineClosureBatch` / `recoverBaselineClosureApply`），不另造回滚协议。原语改为接受「事务存储目录」参数，知识录入使用 `logos/.openlogos-runtime/knowledge-apply/`（不入版本控制）：
  0. **排他边界**（review delta-r2 F1）：apply（含 `--init-tags`、`--recover`）与 index 在做任何事之前，先取得项目级排他锁 `logos/.openlogos-runtime/knowledge-apply.lock`，持有到「恢复 → 读取前态 → 校验 → 提交（或回滚）」全部结束才释放。锁复用 baseline-seed 的提交锁原语（`cli/src/lib/baseline-seed-txn.ts` 的 `acquireLock` / `releaseLock`：以 link 原子发布含 pid 与 token 的持有者身份，持有者进程仍存活时不抢占，仅在持有者进程已死时经独立 marker 仲裁回收），原语改为接受锁路径参数。锁被存活进程持有时，等待至多 30 秒（每 200 毫秒重试）；仍未取得 → 退出码 2，`knowledge_apply_busy`，不做任何恢复或写入。因此只有在持有者已退出后，事务日志才可能被恢复，正在提交的录入不会被另一进程回滚。
  1. **恢复先行**：取得锁后，apply 与 index 先恢复上一次未完成的事务（整批回滚到执行前字节、删除新建文件与目录）；恢复失败 → 退出码 2，`knowledge_apply_recover_failed`，本次不录入。
  2. **准备**：按「原文 → 条目 → `TAGS.md` → `.tags-enabled`（不存在时）→ `INDEX.md`」生成写入集合，逐个写入私有 staging 并持久化；已存在目标复制 backup 并核对哈希；写出 `prepared` 事务日志。
  3. **提交**：日志切到 `committing` 后逐个目标在重命名前核对当前哈希仍等于准备时的旧哈希（防并发覆盖），重命名后核对新哈希，每个目标完成即更新日志；全部完成后日志切到 `committed` 并清理私有产物。
  4. **失败**：提交中任一步出错立即按日志整批回滚。回滚成功 → `result="write_failed"`、`rolled_back=true`，项目文件与执行前一致；回滚本身失败 → `result="write_failed"`、`rolled_back=false`，`errors[]` 含 `knowledge_apply_recover_failed`，事务日志保留，提示运行 `openlogos knowledge apply --recover`。
  5. **进程中断**（如在条目与 `TAGS.md` 之间被杀）：事务日志留在 `committing`，锁的持有者进程已死。下一次 apply / index / `apply --recover` 回收锁后先整批回滚；回滚完成前（以及另一进程正持锁提交期间），`knowledge check` 报 error `knowledge_apply_incomplete`，`knowledge list` / `show` / `refs` 拒绝输出（退出码 1，`knowledge_apply_incomplete`），change-lint L10 启用时报 violation `knowledge_apply_incomplete`，`status` / `next` 文本提示运行 `openlogos knowledge apply --recover`——任何读取方都不会把半写入的状态当作已接受内容。
  6. **读取在同一排他边界内取快照**（review delta-r3 F1）：`knowledge check`、`list`、`show`、`refs`、change-lint L10（含 `openlogos merge` 写入前的准入）以及 `status` / `next` 的知识提示，在读取知识目录（条目、`TAGS.md`、`.tags-enabled`、`INDEX.md`）与原文目录**之前**取得同一把 `knowledge-apply.lock`，持有到全部知识读取完成（视图、校验与引用解析所需的内容都已读入内存）才释放——复用 baseline-seed 读锁区间的模式（`baseline-seed-txn.ts` 的 `withBaselineReadLock` / `withRecoveredReadLocks`，change-lint 已以此包裹 seed 读取），取锁用同一有界退避重试（`acquireReadLockWithRetry` 的策略），原语按锁路径参数化。因此一次读取要么完全在某次提交之前、要么完全在其之后，不会读到跨越提交的旧新混合视图。
     - 读锁区间内发现未完成的事务日志（持有者已死）：读取方**不恢复**，保持现行只读诊断——`check` 报 error `knowledge_apply_incomplete`，`list` / `show` / `refs` 拒绝输出（退出码 1），L10 报 violation `knowledge_apply_incomplete`，`status` / `next` 提示运行 `openlogos knowledge apply --recover`；`message` 写「上一次录入被中断」。
     - 退避预算内取不到锁（另一个录入正在提交）：同样以 `knowledge_apply_incomplete` 拒绝，`message` 写「另一个录入正在进行，请稍后重试」；不输出任何视图数据。
     - 不触及知识的命令与提案（L10 不启用、`status` / `next` 在没有知识条目与 `TAGS.md` 时）不取该锁，行为与升级前一致。
  7. **merge 写入知识**：`openlogos merge`（含修正合并）的写入集合包含 `logos/resources/knowledge/` 下的目标时，准入与写入同样在该锁内进行，与直接录入互斥。
  成功后输出写入文件清单。
- **退出码**：0 已写入（或无变化）；1 校验不通过（零写入）或存在未完成事务而命令只读；2 用法错误、项目根不正确、写入失败（`rolled_back` 区分是否已恢复）、恢复失败或排他锁忙（`knowledge_apply_busy`）。
- `--format json` 输出见 `spec/cli-json-output.md`「`openlogos knowledge` 命令组」。

### 2.103.5 与提案通道的关系

| 情形 | 通道 |
|---|---|
| 只提供资料，没有需求变更 | `knowledge apply`（无需立案） |
| 有需求变更，且新知识可以先于需求生效 | 先 `knowledge apply` 录入，再立案并在场景中引用（推荐） |
| 知识修订必须与场景修改同批生效（如退役旧规则、同时改写引用它的场景） | 提案内 `deltas/knowledge/`，经 `openlogos merge` 原子落盘 |

- **提案通道的原文**（review delta-r1 F4）：项目 `guard.exempt` 仍含 `logos/resources/reference/` 时，原文可直接写入 `reference/knowledge/`；不含时（如显式 `guard.exempt: []`），把原文放进一个**只含 `sources/`** 的候选目录，运行 `openlogos knowledge apply <候选目录>` 写入原文目录（不写任何条目），知识条目仍由提案的 `deltas/knowledge/` 与场景同批合并。只含 `sources/` 的批次不触发标签表启用，也不改写 `INDEX.md` 之外的知识文件（`INDEX.md` 因内容不变而不写）。
- 提案内知识 delta 只能是条目文件；`deltas/knowledge/` 下出现 `TAGS.md`、`INDEX.md` 或 `.tags-enabled` → change-lint `knowledge_entry_invalid`（`message`：标签表与索引只能经 `openlogos knowledge apply` / `index` 维护）。提案条目需要的新标签先用 apply 加入 `TAGS.md`。
- `openlogos merge` 合并知识 delta 后，`INDEX.md` 不自动刷新；`knowledge check` 报 `knowledge_index_stale`，由 AI 运行 `openlogos knowledge index` 刷新（不阻断合并与验收）。

### 2.103.6 标签表 `TAGS.md` 与三态

**格式**：

```markdown
# 知识标签表

| 标签 | 别名 | 说明 |
|---|---|---|
| 退款 | 退货退款、refund | 订单退款与退货退款 |
| 结算 | settlement | 结算日、对账 |
```

- 首个表格为标签表，表头首列为「标签」、第二列为「别名」；「别名」可为空，多个别名以 `、` 或 `,` 分隔。
- **规范化**：比较前对标签与别名做首尾去空白、Unicode NFKC 与 ASCII 小写。
- **格式错误**（`knowledge_tags_invalid`）：没有标签表或表头不符；某行「标签」为空；两行标签规范化后相同；某个别名等于另一行的标签或别名。
- **疑似同义**（warning `knowledge_tag_synonym`）：两行标签或别名在规范化后再去除空白、`-`、`_` 后相同；只提示，由人类负责人决定是否合并（决策 C03）。
- **标签判据**：条目的每个标签规范化后必须等于表中某行的标签或别名。条目可以直接使用别名；`knowledge list --tag` 按行（标签 + 全部别名）匹配。

**三态**（apply、`knowledge check`、`knowledge list`、`knowledge index` 与 change-lint L10 共用，由 `knowledge-view.ts` 统一计算；review r2 F3、r3 F3）：

| 状态 | 判定 | 有效性判据 |
|---|---|---|
| 从未启用（`never`） | `TAGS.md` 不存在，且启用标记 `logos/resources/knowledge/.tags-enabled` 不存在，且 git HEAD 中没有 `logos/resources/knowledge/TAGS.md`（非 git 项目只看前两项） | §2.102.3 原判据，不套用标签判据；升级前的合法条目照常可被引用 |
| 已启用（`enabled`） | `TAGS.md` 存在（启用标记缺失时由下一次 apply 补写） | §2.102.3 判据 + 标签判据 |
| 已启用但词表丢失（`missing`） | `TAGS.md` 不存在，但启用标记存在或 git HEAD 中有 `TAGS.md` | apply 拒绝（除非本批带 `TAGS.md` 或 `--init-tags`）；`knowledge index` 拒绝；`knowledge check` 报 error；L10 对本提案引用知识的每一处与本提案的知识 delta 报 `knowledge_tags_missing` |

- **启用**：只经受控命令。`before_state = never` 时的任一次 apply（含 `--init-tags`；只含 `sources/` 的批次除外）把「全部有效条目（`after_entries` 与 `proposal_view` 中结构有效者）与候选 `TAGS.md` 中出现的标签」并集生成初始 `TAGS.md`：候选带 `TAGS.md` 时以它为基础，缺少的标签逐行补入（「说明」写「初始化自既有条目」）；不带时整表生成。同批写入启用标记 `.tags-enabled`（内容为启用时间与 CLI 版本），此后任何命令都不删除它。启用那一刻所有既有有效条目都在表内，不会失效。
- **从 `missing` 恢复**（review delta-r1 F5）：两种方式，都在同一候选后态上执行判据 3～9，全部通过才写入并回到 `enabled`：
  - **带 `--init-tags`**（不带候选 `TAGS.md`）：`after_tags` 由 `after_entries` 与 `proposal_view` 中全部结构有效条目的标签生成（与首次启用同一规则；只存在于活跃提案知识 delta 中的条目的标签同样入表），并以 warning 列出本次由条目反推进表的标签，提示负责人复核；
  - **带候选 `TAGS.md`**：以候选整表为 `after_tags`，判据 5 ② 要求它覆盖 `after_entries` 与 `proposal_view` 中全部结构有效条目的标签，判据 9 要求词表丢失前可解析的磁盘引用与活跃提案引用全部重新有效；漏掉任一现存条目的标签即 `knowledge_tag_unknown`，整批拒绝、零写入。
  - 两者都写入（必要时补写）启用标记。
- `enabled` 状态下 `--init-tags` 不改任何文件，输出「标签表已启用」，退出码 0。
- `TAGS.md`、`.tags-enabled`、`INDEX.md` 不是知识条目，不参与 KXX 编号、条目结构校验与 S37 守恒注册。

### 2.103.7 总索引 `INDEX.md`

```markdown
<!-- 由 openlogos knowledge index 生成，请勿手工编辑 -->
# 企业知识索引

标签表：已启用（logos/resources/knowledge/TAGS.md）

| ID | 标题 | type | scope | module | tags | status | 规则（active/全部） | 文件 |
|---|---|---|---|---|---|---|---|---|
| K01 | 退款审批规则 | rule | module | core | 退款、审批 | active | 2/2 | core-K01-refund-approval.md |
| K02 | 结算日定义 | term | global | — | 结算 | active | 0/0 | core-K02-settle-day.md |
```

- 是落盘条目的派生视图：按 KXX 数值升序，同号按文件名；结构无效的条目照常列出，status 列写「结构无效」；标签表行写当前三态（从未启用 / 已启用 / 已启用但词表丢失）。
- 生成内容是条目的确定性函数，不含时间戳；同一磁盘状态两次生成逐字节相同。
- 由 apply 与条目同批生成，或由 `openlogos knowledge index` 单独刷新。`missing` 状态下 `knowledge index` 拒绝（退出码 1，`knowledge_tags_missing`），刷新索引不能把状态变回「从未启用」。
- **过期**：`knowledge check` 在内存中重新生成并与磁盘比对，不一致或文件缺失（有条目时）→ warning `knowledge_index_stale`。过期**不**作为任何写入的拦截条件（review r1 F1）。
- `INDEX.md` 只供人阅读与无提案时的快速查阅；设计时筛选用 `knowledge list`（§2.103.8）。

### 2.103.8 有效元数据列表 `knowledge list`

- 数据来源：§2.102.6 的有效知识视图——落盘条目叠加活跃提案 `deltas/knowledge/`（未合并：叠加；已合并无修正：直接读落盘；待应用修正：合并基线叠加修正后的 delta）。没有活跃提案时等于落盘条目。
- 每个条目输出：`id`、标题、`path`、来源（`resources` / `delta`）、`type`、`scope`、`module`、`tags`、`status`、active 规则数 / 全部规则数、`valid` 与问题清单（结构无效、标签不在表中等）。
- `--module <m>`：保留 `scope=global` 与 `module=<m>` 的条目。`--tag <t>`：保留标签（按 §2.103.6 的行，含别名）命中的条目；`t` 不在标签表中时按规范化后的字面量匹配。两者同时给出取交集。
- 已退役条目照常列出（`status=deprecated`），由 Skill 按 §2.102.8 只作背景。
- **读取正文用 `knowledge show`**（review delta-r1 F3）：`openlogos knowledge show <KXX>` 输出该条目在同一有效知识视图中的**合成后全文**（落盘条目叠加本提案对它的 MODIFIED 后的完整 Markdown，复用 change-lint 的 `candidateMarkdownAfter`，与合并结果逐字节一致），以及规则行解析结果、`valid`、`problems` 与来源路径。`list` 返回的 `path` 只作来源与诊断，Skill 不得沿 `path` 直接读取 delta 文件——只修改了「元数据」的 MODIFIED delta 不含原有规则。KXX 不存在 → 退出码 1（`knowledge_reference_unknown`）；重号 → 退出码 1（`knowledge_id_duplicate`，列出各来源）。
- 这保证「只存在于本提案 delta 的 K12」与「delta 使已落盘条目首次命中当前模块或标签」两种情况都出现在筛选结果中（review r1 F5）。

### 2.103.9 反查 `knowledge refs`

- 参数必须匹配 `^K\d+(-R\d+)?$`，否则退出码 2。
- 扫描有效场景视图（磁盘场景文档；有活跃提案时按 §2.102.6 叠加其场景 delta）中「适用业务约束」表的首列：
  - 查询 `KXX`：返回引用 `KXX` 本身（条目级）与引用其任一 `KXX-Rn`（规则级）的行；
  - 查询 `KXX-Rn`：返回引用该规则（规则级）与引用 `KXX`（条目级）的行，条目级结果单独标注。
- 每条结果：场景文件、行号、引用文本、作用位置、例外、引用级别、来源（`resources` / `delta`）。另输出目标在有效知识视图中的解析状态（`active` / `deprecated` / `unknown` / `invalid` / `duplicate`）。
- 实时计算，不持久化反向索引；没有引用时返回空列表，退出码 0。

### 2.103.10 全库诊断 `knowledge check`

只读。检查项：

| 检查 | 级别 | code |
|---|---|---|
| 每个落盘条目的结构有效性（§2.102.3） | error | `knowledge_entry_invalid` |
| 重号 | error | `knowledge_id_duplicate` |
| 标签表格式（`enabled` 时） | error | `knowledge_tags_invalid` |
| 条目标签不在表中（`enabled` 时） | error | `knowledge_tag_unknown` |
| 标签表三态为 `missing` | error | `knowledge_tags_missing` |
| 全部磁盘场景文档中的悬空引用（不存在、结构无效或标签不在表中的目标） | error | `knowledge_reference_unknown` |
| 以 git HEAD 为辅助基准：HEAD 中存在的条目或规则在磁盘上消失、HEAD 中已退役的内容在磁盘上被改写（人工编辑绕过 apply 时出现） | error | `knowledge_removal_forbidden` / `knowledge_retired_id_mutated` |
| 引用退役条目或规则 | warning | `knowledge_reference_deprecated` |
| 索引过期或缺失 | warning | `knowledge_index_stale` |
| 疑似同义标签 | warning | `knowledge_tag_synonym` |
| 存在未完成的录入事务（§2.103.4「事务」第 5 条） | error | `knowledge_apply_incomplete` |

- 非 git 项目跳过 HEAD 辅助比较，输出 `head_compare: unavailable` 并在文本中注明。
- 退出码：0 无 error；1 有 error；2 用法错误或项目根不正确。
- 只诊断，不阻断与本次无关的提案；合并准入仍只由 L10 按本提案范围判定（§2.103.11）。

### 2.103.11 change-lint L10 的增量

- **条目有效性**：L10 解析引用时使用与 apply 相同的条目有效性与标签表三态——`enabled` 时标签不在表中的条目不是有效引用目标（`knowledge_reference_unknown`，`message` 注明「目标条目标签不在标签表」），本提案新增或修改的条目使用表外标签报 `knowledge_tag_unknown`；`never` 时沿用 §2.102.3；`missing` 时本提案场景中每一处知识引用与本提案每个知识 delta 报 `knowledge_tags_missing`。
- **范围不扩大**：L10 的启用条件与检查范围不变（§2.102.10），只检查本提案触及的知识与场景；全库悬空引用、过期索引、疑似同义标签由 `knowledge check` 负责。没有知识条目、从未启用标签表的项目输出不变。
- **未完成的录入事务与读锁**：L10 启用时，知识读取在 `knowledge-apply.lock` 读锁区间内进行（§2.103.4「事务」第 6 条）；区间内有未完成的事务日志，或退避预算内取不到锁，报 `knowledge_apply_incomplete`（`path` 为事务存储目录 `logos/.openlogos-runtime/knowledge-apply/`，`message` 区分「已中断」与「正在进行」），不在半写入或跨提交的状态上解析引用。
- **新增 violation code**：`knowledge_tag_unknown`、`knowledge_tags_missing`、`knowledge_apply_incomplete`（进入 `ChangeLintViolationCode` 闭合枚举，见 `spec/cli-json-output.md` §3.15「change-lint 企业知识检查」）。

### 2.103.12 guard 边界

- `logos/resources/knowledge/` 在 launched、无活跃提案时仍是受保护内容：Edit / Write / MultiEdit 与可确定目标的 shell 写入照常被拦截，阻断提示增加「录入企业知识请使用 `openlogos knowledge apply`」。
- `openlogos knowledge apply` / `index` 以独立 openlogos 调用（允许 `cd` 前缀段）执行时，适用 `spec/pretooluse-guard.md`「独立 git / openlogos 调用豁免」：其写入不被事后检查报告。与其他命令组成复合调用时不享受豁免，按普通调用处理。不新增 guard 引擎规则，不新增内置默认豁免。
- 候选目录位于项目根之外时不受 guard 管辖；位于项目内时按现行规则判定（`reference/` 豁免保留时可写）。

### 2.103.13 状态提示与提案骨架

- `openlogos status` 与 `openlogos next` 的**文本**输出：存在知识条目或 `TAGS.md` 时，按 `knowledge check` 的同一判据（不含 HEAD 辅助比较）计算；有 error、三态为 `missing`、索引过期或存在未完成的录入事务时追加一行：`企业知识：<N> 条；<问题摘要>，运行 openlogos knowledge check 查看`。没有问题时不输出该行。两者的 `--format json` 输出不变（契约版本不变、golden 零漂移），机器消费方调用 `openlogos knowledge check --format json`。
- `openlogos change <slug>` 生成的提案骨架在既有 `deltas/prd`、`deltas/api`、`deltas/database`、`deltas/scenario` 之外新增 `deltas/knowledge/`。

### 2.103.14 兼容性

- 条目文件格式、S45 的 delta 通道、change-lint 既有 code 与字段均不变；新增 code 只扩充闭合枚举。
- 升级后未运行过 apply 的项目处于 `never` 状态，行为与 0.16.17 一致（除提案骨架多一个空目录）。
- 有效知识视图、`knowledge list` / `refs` / `check` 与资源索引扫描（`openlogos sync` / `index`，§2.102.11）都只把规范命名的条目文件当作条目：`TAGS.md`、`INDEX.md` 与 `.tags-enabled` 不进入视图、不登记 `resource_index`。
- 回滚到 0.16.17 后：旧版视图读入 `TAGS.md`、`INDEX.md` 时取不到 KXX，不参与重号与引用解析，也不属于任何提案的新增或修改条目，因此不产生知识诊断；旧版资源索引扫描可能把这两个文件登记进 `resource_index`，重新升级后由人工删除登记即可。已录入的条目仍可被旧版校验与引用。

### 2.103.15 追溯

- 需求：「S45: 企业知识沉淀与场景引用」S45-AC-02、S45-AC-12、S45-AC-14～S45-AC-25。
- 场景：`core-S45-enterprise-knowledge.md` Step 12～19、EX-45.12～EX-45.21。
- 架构：「57.6 直接录入与强拦截」。
- 测试：`core-S45-test-cases.md` UT-S45-21～UT-S45-43、ST-S45-06～ST-S45-10；安装态 smoke：SMOKE-core-321～SMOKE-core-323。

## 2.104 验收历史留存与查询（S13 / S19，verification-history）

> 来源变更：verification-history（决策 C01～C04；proposal-r1 F1～F5、proposal-r2 F1/F2/F4、proposal-r3 F2 处置）。需求见 `core-01-requirements.md`「S13/S19 验收历史留存与追溯要求」；场景见 `core-S13-verify-results.md`「验收历史留存与查询时序（verification-history）」、`core-S19-smoke-gate.md`「smoke 验收历史留存（verification-history）」；留存约定见 `spec/test-results.md`「验收历史留存（verification-history）」；JSON 契约见 `spec/cli-json-output.md`「`openlogos history` 命令组与 verify / smoke 的 history 字段（verification-history）」。本节只新增历史留存与查询，最新报告、结果文件与 PASS / FAIL 标记的路径、格式与流程判断不变。

### 2.104.1 问题与边界

- verify 每次运行清空 `verify.result_path`（缺省 `logos/resources/verify/test-results.jsonl`）并重写 `acceptance-report.md`；smoke 每次清空有效 `result_path`（缺省 `smoke-results.jsonl`）并重写有效 `report_path`（缺省 `smoke-report.md`）。切片 checkpoint、失败后修复重跑都会抹掉上一次结果；提案标记是空文件；部署账本只有带环境的 smoke 摘要。
- 本节新增「每次运行一条、不覆盖」的历史，并提供查询命令。**不回填**本版本之前的运行；**不改**部署账本结构；CLI **不执行任何 git 操作**。

### 2.104.2 三层数据

| 层 | 位置 | 内容 | 写入条件 | 随 git |
|---|---|---|---|---|
| ① 中央索引 | `logos/resources/verify/history/<run_id>.json` | 只含结构化字段白名单（§2.104.3），不含任何自由文本 | 每次进入执行的运行（含无活跃提案、含早退） | 是（由使用者提交，§2.104.8） |
| ② 提案完整记录 | `logos/changes/<slug>/verify-runs/<run_id>/` | `record.json`（与①同字段）、`results.jsonl`（本次实际采集的结果）、`report.md`（本次最终报告快照，报告未产生时缺省） | 有活跃提案时 | 随提案文件夹 |
| ③ 本机原文 | `logos/.openlogos-runtime/verify-runs/<run_id>/` | `report.md` 与 `results-raw.jsonl`（被剥除的自由文本字段，按用例 ID 对应） | 有活跃提案且 `verify.history.raw_in_proposal: false` 时 | 否（受管 `.gitignore` 已排除） |

- `verify.history.raw_in_proposal`（布尔，缺省 `true`，决策 C04）：`true` 时②的 `results.jsonl` 为完整结果（含 `error`、`detail`、`evidence` 等全部字段），`report.md` 写在②；`false` 时②的 `results.jsonl` 只保留结构化字段 `id`、`status`、`scenario`、`timestamp`、`duration_ms`、`environment`、`target_environment`，其余字段与报告快照写到③。
- 没有活跃提案时只写①，`proposal` 为 null，不写②③。
- smoke 的结果行同样适用：`detail`、`error`、`evidence`、`not_applicable_reason` 属自由文本。

### 2.104.3 中央索引字段（白名单）

`schema: "openlogos/verification-run@1"`，闭合字段：

| 字段 | 说明 |
|---|---|
| `run_id` | `<UTC 时间戳 YYYYMMDDTHHMMSSmmmZ>-<kind>-<6 位小写十六进制随机>`，全局唯一，同时是文件名 |
| `kind` | `"verify"` \| `"smoke"` |
| `started_at` / `finished_at` | ISO 8601 UTC |
| `outcome` | `"completed"`（到达最终门禁）\| `"aborted"`（进入执行后早退） |
| `gate` | `{ "result": "PASS" \| "FAIL" \| null, "reason": string \| null }`，取同一次调用的最终判定；`aborted` 时 `result` 为 null |
| `error_code` | 早退时沿用的既有错误码；`completed` 时为 null |
| `proposal` | `{ "slug": string, "run_dir": "verify-runs/<run_id>" }` 或 null；`run_dir` 是提案目录内相对位置，不含归档日期或绝对路径。发布级验收恒为 null |
| `module_scope` | 本次有效模块范围（模块 id 升序数组；未启用按模块区分时为 null） |
| `verify_mode` / `attempted_slice_id` | verify 的 `"slice-checkpoint"` \| `"final"` \| null 与对应切片 id；smoke 为 null |
| `environment` / `deploy_id` | smoke 的目标环境与核对的 deploy_id；verify 为 null |
| `counts` | `{ defined, executed, passed, failed, skipped, uncovered }`，早退时只填已取得的项、其余为 null；`result_source` 为 `"none"` 时各项为 null |
| `failed_ids` / `skipped_ids` / `uncovered_ids` | 用例 ID 数组，按 ID 字典序；`result_source` 为 `"none"` 时为空数组 |
| `flaky_ids` | 可选。verify 判为偶发的用例 ID 数组（§2.108），按 ID 字典序；0.16.26 起的 verify 记录恒写入，没有偶发时为空数组；smoke 记录不写。这些用例计入 `counts.passed`，不在 `failed_ids` 中（verify-flaky-rerun） |
| `level` | 可选。`"proposal"` \| `"release"`（§2.109）；0.16.27 起的 verify 记录恒写入；smoke 记录不写（layered-verification） |
| `platform` | 可选。运行所在平台 `<process.platform>-<process.arch>`；0.16.27 起的 verify 记录恒写入；smoke 记录不写（layered-verification） |
| `result_source` | `"executed"`（本次调用执行了预跑 / 两阶段命令或 smoke 命令）\| `"reused"`（只读取既有结果文件）\| `"none"`（verify 环境预检类原因判 FAIL，或分层验收的主链路结构 / 规模检查在执行前判 FAIL，既未执行命令也未读取结果；§2.106.5、§2.109.10） |
| `commit` | `{ "head": string \| null, "dirty": boolean \| null }`，非 git 项目为 null。发布级验收的 `head` 是执行前固定的提交号（§2.109.11），不在收尾时重新读取 |
| `cli_version` | 产生该记录的 CLI 版本 |
| `raw_location` | `"proposal"` \| `"local"` \| `"none"`（无活跃提案时；发布级验收恒为 `"none"`） |

中央索引**不得**包含 runner `detail`、断言 `error`、命令输出、报告正文或任何其他自由文本。

读取兼容：0.16.24 起的读取方接受 `result_source` 的三个取值；更早版本的读取方把含 `"none"` 的记录当作损坏记录跳过并提示（既有「损坏的历史文件在查询时被跳过」规则），不影响其他记录。`flaky_ids` 缺失时读取方按空数组处理；该字段存在但不是字符串数组时按损坏记录处理。0.16.26 之前的读取方忽略该字段，照常读取记录。`level` 缺失时读取方按 `"proposal"` 处理，`platform` 缺失时按 null 处理；`level` 存在但不是两个取值之一、或 `platform` 存在但不是字符串时按损坏记录处理。0.16.27 之前的读取方忽略这两个字段。

### 2.104.4 一次运行的边界

- **起点**：命令通过用法、配置与前置拒绝检查后，在执行第一个预跑 / 两阶段命令、运行 smoke 命令或开始读取结果文件之前开启一次运行（生成 run_id、获取结果路径运行锁，§2.104.6）。
- **终点**：①正常收尾——在同一次调用的**最终门禁**处写历史：verify 在 smoke 覆盖预检（`applySmokePrecheck`）与沙箱裁决之后，smoke 在沙箱失败改判与环境证据改判之后；②早退——进入执行后以既有错误信封退出时（verify：未配置预跑且结果文件不存在的 `NO_TEST_RESULTS`、缺少可验收用例定义的 `NO_TEST_CASES`；smoke：结果文件不存在且本提案没有变更 smoke 用例的 `NO_SMOKE_RESULTS`、没有 smoke 用例规格的 `NO_SMOKE_CASES`），写 `outcome: "aborted"` 的记录，沿用既有错误码与退出码，已取得的计数与证据照写，报告字段缺省。
- **不记录**：用法错误、`logos/logos.config.json` 缺失、guard 拒绝、结果路径运行锁冲突（§2.104.6）等进入执行前的拒绝。
- 每次运行恰好一条记录；切片 checkpoint 与 final 各算一次运行。

### 2.104.5 共用报告的写出时机

- 共用 `acceptance-report.md` 改为在最终门禁（含 smoke 覆盖预检改判）之后写出一次；共用 smoke 报告改为在最终门禁（沙箱失败改判与环境证据改判之后）由同一份最终数据经既有渲染逻辑写出一次。两者路径与格式不变。
- 与现状的差异只出现在「smoke 覆盖预检把 verify 门禁改判 FAIL」「沙箱失败把 smoke 门禁改判 FAIL 且无环境登记表」两种情况：报告由错误的 PASS 变为与命令结果一致的 FAIL。
- 报告由同一次调用的最终数据**只渲染一次**，得到的字节保留在本次进程内存中，分别写入共用报告路径与报告快照（②或③的 `report.md`）；**不得**从共用报告路径回读快照——共用报告路径可被另一次运行覆盖（例如两个模块的 `result_path` 不同、`report_path` 都回落到同一项目级路径，运行锁互不冲突）。多模块项目的模块报告（§2.99）写出时机不变，不进快照。
- 结果文件已存在但为空或缺用例结果时（如 smoke 命令运行后未写任何行、预跑失败后结果为空）不属于早退：照常到达最终门禁，按未覆盖 / 失败判定，记录 `outcome: "completed"`。

### 2.104.6 结果路径运行锁

- **锁集合**：一次运行实际会截断或读取的全部有效结果路径——verify 的 `result_path`、`regression_result_path`、`incremental_result_path`（按模块命令组解析后的实际值）；smoke 按项目级与 `smoke.modules.<id>` 覆盖解析后的有效 `result_path`。统一解析为真实路径（不存在的文件按最近已存在祖先解析后拼接）。
- **获取**：在首个截断或读取之前，按路径排序一次性获取全部锁，全有或全无；锁文件位于 `logos/.openlogos-runtime/result-locks/<sha256(真实路径)>.lock`，记录持有进程 pid 与开始时间；持有进程已不存在的锁视为过期并回收。
- **冲突**：任一路径已被其他运行持有时，后到的命令以 `RESULT_PATH_BUSY` 拒绝（退出码 2），释放本次已获取的锁，不截断、不改写任何结果文件，不写历史。只读取既有结果（`result_source: "reused"`）的运行同样参加。
- **释放**：历史写入结束（或早退写入结束）后释放全部锁；进程异常退出时由过期回收处理。

### 2.104.7 写入失败与诊断

- 历史任一层写入失败时，在 history 元数据（正常门禁为 `data.history`，早退为 `error.details.history`，§2.104.10）中置 `write_status: "failed"` 并给出 `write_error: { code: "verification_history_write_failed", layer, path }`，文本输出给出一行警告；**门禁结论、退出码、PASS / FAIL 标记均不受影响**。
- 历史由 CLI 主进程在结果采集之后写入，不经过沙箱，测试 runner 无权写历史目录。

### 2.104.8 纳入版本控制

- CLI 只写文件，不 `git add`、不提交。verify / smoke 的文本输出与 JSON `data.history`（§2.104.10）给出本次写入的中央索引路径与提案运行目录。
- **历史路径未被忽略**（下游项目常态）：新文件出现在 `git status` 中；有活跃提案时由流程中的验收报告提交一并暂存 `logos/resources/verify/history/`，没有活跃提案时由用户在下一次提交中暂存。
- **历史路径被忽略规则命中**（如本仓 `.gitignore` 的 `/logos/resources/*`）：新文件不出现在 `git status` 中、普通 `git add` 会漏掉；有活跃提案时流程提交以 `git add -f` 暂存，没有活跃提案时由用户按输出给出的路径执行 `git add -f`，或自行调整忽略规则。OpenLogos 不修改 `.gitignore`。
- 按运行各写一个文件：不同分支各自验收产生的文件互不重名，普通 Git 合并即保留两边记录。

### 2.104.9 提案运行记录目录的边界

- `verify-runs/` 只由 verify / smoke 写入；不属于 delta，不参与 change-lint、merge、计划指纹（plan / task / spec fingerprint）、`proposal_step` 派生与切片状态派生。
- `openlogos archive` 整目录移动时随提案一起进入 `logos/changes/archive/<日期>-<slug>/verify-runs/`，不改写中央索引。

### 2.104.10 查询命令

- `openlogos history list [--kind verify|smoke] [--slug <slug>] [--result pass|fail|aborted] [--module <id>] [--limit <n>] [--format json]`：读取中央索引，按 `started_at` 倒序列出；`--result aborted` 匹配 `outcome: "aborted"`；`--module` 匹配 `module_scope` 含该模块的记录；`--limit` 缺省 20。
- `openlogos history show <run_id> [--format json]`：给出该次中央索引字段，并按 run_id 依次在 `logos/changes/<slug>/verify-runs/<run_id>/` 与 `logos/changes/archive/*-<slug>/verify-runs/<run_id>/` 精确查找完整记录、在 `logos/.openlogos-runtime/verify-runs/<run_id>/` 查找本机原文；找到即给出完整记录位置与报告快照，找不到时仍返回中央索引字段，并以 `full_record: "unavailable"` / `raw: "unavailable"` 标明（例如重新克隆、提案文件夹不入库）。同名提案的新运行 run_id 不同，不会被认成旧记录。
- 损坏的中央索引文件（非 JSON 或缺必填字段）在查询时被跳过，并在 `warnings` 中给出 `verification_history_corrupt`（点名文件）。
- `history show` 的 run_id 不存在：错误信封 `error.code = "HISTORY_RUN_NOT_FOUND"`，退出码 1。
- history 元数据 `{ run_id, index_path, run_dir, raw_location, write_status: "written" | "failed", write_error? }` 的位置：verify / smoke 到达最终门禁时在成功信封 `data.history`；进入执行后早退时沿用既有错误信封（stderr、既有错误码与退出码不变），经 `makeErrorEnvelope` 的扩展字段放在 `error.details.history`（该错误已有 `details` 时作为其中的 `history` 键追加）；进入执行前被拒绝时不出现。`RESULT_PATH_BUSY` 同样使用错误信封 `error.code`。

### 2.104.11 兼容性

- `acceptance-report.md`、`smoke-report.md`（含模块级 `report_path` 覆盖）、两份结果文件的路径与格式不变；内容只在 §2.104.5 两种改判情况下与现状不同。
- `VERIFY_PASS` / `VERIFY_FAIL` / `SMOKE_PASS` / `SMOKE_FAIL`、`LOOP_ITERS`、切片 checkpoint、部署账本与 status / next 的派生不变。
- 同一结果路径的并发运行由静默互相截断改为后到者以错误信封 `error.code = "RESULT_PATH_BUSY"` 拒绝。
- 既有早退错误的通道、错误码、`message` 与退出码不变，只在 `error.details` 中新增 `history`。
- 未配置 `verify.history` 的项目按缺省（`raw_in_proposal: true`）运行，无需迁移。

### 2.104.12 追溯

- 需求：「S13/S19 验收历史留存与追溯要求」。
- 场景：S13「验收历史留存与查询时序（verification-history）」EX-13H.1～EX-13H.10；S19「smoke 验收历史留存（verification-history）」EX-19H.1～EX-19H.5。
- 架构：「五十八、验收历史留存与查询」。
- 测试：UT-S13-141～UT-S13-156、ST-S13-38～ST-S13-39；UT-S19-100～UT-S19-107、ST-S19-34；SMOKE-core-326～SMOKE-core-327。

## 2.105 Windows Git Bash 前提、PowerShell 宿主与托管识别封闭表（fix-claude-hook-windows-powershell-fallback）

> 来源变更：fix-claude-hook-windows-powershell-fallback（决策 C01～C06；评审 proposal-r1 F1～F5 处置）。需求见「Windows Git Bash 前提与 PowerShell 宿主需求」；架构见 52.5 第 5、7 条；场景见 `core-S01-cli-init.md`「S01 Claude hook 托管识别封闭表与 Git Bash 前提提示时序」、`core-S08-sync-ai-tools.md`「S08 sync 按封闭表迁移 Claude hook 时序」、`core-S09-change-lifecycle.md`「S09 PowerShell 宿主下的 Claude hook 行为」「S09 SessionStart 阶段注入的项目根收敛时序」；规范见 `spec/pretooluse-guard.md`「hook 注册形态（规范性）」。本节取代 §2.62.2、§2.87.10 中与命令形态、托管识别相关的旧口径。

### 2.105.1 问题

Claude Code 在 Windows 上用 Git Bash 执行 shell 形式的 hook，找不到 Git Bash 时改用 PowerShell（2.1.120 起 Git for Windows 为可选）。官方 hooks 文档（2026-11-26 读取）：Windows 无 Git Bash 时，shell 形式的 PreToolUse hook 失败（退出码不是 0 或 2）会阻断该动作，宿主提示 Git Bash 未找到；SessionStart 等事件的失败不阻断；在 bash 宿主上，命令启动失败默认不阻断。0.16.22 及以前：

| # | 缺陷 | 后果 |
|---|---|---|
| ① | 三条事后检查命令用裸 `$CLAUDE_PROJECT_DIR`，靠 bash 展开 | PowerShell 宿主上展开为空，路径退化为盘符根，每次会话报 `MODULE_NOT_FOUND: C:\.claude\openlogos\bin\guard-post-check.cjs` |
| ② | 没有任何地方告诉用户“缺少 Git Bash” | 用户只看到 PreToolUse 的 `ParserError` 与全部写入被阻断 |
| ③ | 托管识别按 command 字符串相等或含路径子串、跨分组计数 | 用户手工改成的 exec 写法与 sync 追加条目并存；用户分组里出现托管命令时不再追加标准分组，Write 等工具可能失去门禁；引用托管脚本路径的用户命令可能被当作托管条目改写 |
| ④ | openlogos-phase 按进程 cwd 读取 `logos/logos.config.json` | 从项目子目录开的会话输出 `Not an OpenLogos project`，阶段注入失效（与平台无关） |

PreToolUse 注册命令 `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/guard-check` 不在缺陷之列：bash 宿主上它直接执行 guard-check、不依赖 node（node 不可执行时走 Python 回退）；PowerShell 宿主上它产生 `ParserError`，宿主据此阻断，即 fail-closed（2.1.332 实机证据）。

### 2.105.2 注册表

项目级 `.claude/settings.json`（init / adopt / sync 写入）：

| 事件 | matcher | command | 本节变化 |
|---|---|---|---|
| PreToolUse | `Edit\|Write\|MultiEdit\|NotebookEdit\|Bash\|PowerShell` | `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/guard-check` | 不变 |
| SessionStart | （无） | `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/openlogos-phase` | 不变 |
| PostToolUse | `Bash\|PowerShell\|BashOutput\|TaskOutput\|KillShell\|TaskStop` | `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check` | 占位符改为带花括号 |
| PostToolUseFailure | `Bash\|PowerShell` | `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check` | 同上 |
| Stop | （无） | `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check --stop` | 同上 |

- 一律采用 shell 字符串形式（`type: "command"` + `command`），不采用 command/args（exec）形式（C01）。
- 插件 `plugin/hooks/hooks.json` 不变。

### 2.105.3 注册命令形态约束（规范性）

1. **node 类 hook**（事后检查引擎）：只用 Claude Code 自行处理的 `${CLAUDE_PROJECT_DIR}` 占位符定位脚本，不得使用裸 `$VAR`；命令中只出现 `node`、双引号包裹的脚本路径与纯文本参数。
2. **bash 脚本型 hook**（guard-check、openlogos-phase）：
   - bash 下必须直接执行脚本，不经 node 或其它解释器中转，使门禁入口不依赖 node；
   - PowerShell 下必须无法成功求值：不得写成整体加引号的单个字符串（如 `"${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-check"`，PowerShell 会把它当作字符串表达式求值并以 0 退出，等于放行）。现行写法在 PowerShell 下产生 `ParserError` 并以非 0 退出，宿主据此阻断 PreToolUse；SessionStart 失败不阻断会话。
3. 不给托管条目加 `onFailure`、`shell`、`args` 等字段（C02）。

### 2.105.4 托管识别封闭表（规范性）

一个 hook 对象是 OpenLogos 托管条目，当且仅当它同时满足：

1. 所在事件与分组属于托管分组：
   - PreToolUse：分组 matcher 为现行 `Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell` 或历史 `Edit|Write|Bash`；
   - SessionStart、Stop：分组无 matcher；
   - PostToolUse、PostToolUseFailure：分组内含下表本事件的完整调用即为托管分组（这两个事件的完整调用由 `node` + 引擎路径 + `check` 子命令组成，用户不会以逐字相同的完整调用另作他用）。matcher 的处理见下文「matcher 校正与混合分组」。
2. hook 对象与下表本事件的某一行完全相同：只含 `type: "command"` 与 `command`（exec 行另含 `args`），不含其它字段；shell 字符串形式逐字比较 `command`；exec 形式逐个比较 `command` 与 `args` 元素，`args` 元素中的 `\` 视同 `/`。

| 事件 | 现行行 | 历史行 |
|---|---|---|
| PreToolUse | `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/guard-check` | `.claude/openlogos/bin/guard-check` |
| SessionStart | `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/openlogos-phase` | `.claude/openlogos/bin/openlogos-phase` |
| PostToolUse / PostToolUseFailure | `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check` | `node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" check`；exec：`command` 为 `node`，`args` 为 `["${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs", "check"]` |
| Stop | 现行行附 ` --stop` | 两条历史行各附 `--stop`（exec 行在 `args` 末尾追加 `"--stop"`） |

**宿主等价行**（fix-hook-skill-vitest-e2big，第三类条目，只有 SessionStart 有）：RunLogos 注册的 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`（RunLogos 在 `openlogos sync` 之后把 SessionStart 整段改写为它，launcher 文件由 RunLogos 复制进项目，OpenLogos 不部署它）。

- **识别**：位于 SessionStart 的无 matcher 分组，hook 对象只含 `type: "command"` 与 `command`，`command` 与上面的命令全文逐字相同；**并且** `<项目根>/.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是一个存在的普通文件。四项缺一，该条目按用户条目处理（例如没有 RunLogos 的克隆：launcher 行随 `settings.json` 入库，而 launcher 文件被 `.gitignore` 忽略）。
- **不改写**：宿主等价行不参与「托管条目改写为现行行」，字节不变。
- **收敛时优先保留**：SessionStart 中存在宿主等价行时，它就是该事件保留的那一条托管条目（位于它所在的位置），其余托管条目（现行行、历史行）删除，因此变空的分组整组删除；不受「保留第一条的位置」约束。存在多条宿主等价行时保留第一条。
- 存在宿主等价行时，SessionStart 视为已注册，不追加标准分组。

迁移规则：

- 托管条目（宿主等价行除外）改写为现行行：整个 hook 对象替换为 `{ "type": "command", "command": <现行命令> }`，exec 形式的 `args` 一并移除。
- 同一事件的多条托管条目收敛为一条，保留第一条的位置（SessionStart 存在宿主等价行时保留宿主等价行，见上）；该事件的托管分组中没有托管条目时，追加标准分组。
- 不满足上述条件的条目一律是用户条目，字节与相对顺序不变。例如：只匹配 `Edit` 的分组里的 `node audit.cjs "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-check"`；只匹配 `Edit` 的分组里逐字相同的 guard-check 命令（不计入“已有门禁”，标准分组照常追加）；launcher 文件不存在时 RunLogos 注册的 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`；带 `timeout` 等附加字段的条目；未收录的手工写法。
- 封闭表只收录本仓已知写法与上面的宿主等价行。RunLogos 实机上 PreToolUse / SessionStart 的其它手工写法未取得原文，不收录，按用户条目保留。
- 重复执行零 diff；settings.json 不可解析或顶层不是对象时零写入（既有语义）。

matcher 校正与混合分组（评审 delta-r1 F1）：

- **纯托管分组**（分组内只有托管条目）的 matcher 不是现行值时，就地校正为现行值；PreToolUse 历史 `Edit|Write|Bash` 分组同理原地升级，不新增第二个分组。保持 UT-S01-145、UT-S08-75 的既有校正语义。
- **混合分组**（托管条目与用户条目同组）的 matcher 不是现行值时，不改动该分组的 matcher：原分组保留原 matcher 与全部用户条目，只把托管条目从中移出，并入该事件的标准分组（matcher 为现行值、只含托管条目的分组；不存在时紧接原分组之后新建）。原分组因此变空时整组删除。移动之后再执行“多条收敛为一条”。
- 混合分组的 matcher 已是现行值时，不移动，只就地改写其中的托管条目。
- 目的：用户条目的触发范围不因迁移而扩大或缩小。例如 PostToolUse 中只匹配 `Bash` 的分组依次含旧版事后检查命令与用户的 `node audit.cjs`：迁移后，`Bash` 调用仍会触发用户的 `audit.cjs`，PowerShell 调用不会触发；事后检查命令只在标准分组中出现一次，`Bash` 与 PowerShell 调用都会触发它。

写回方式（评审 delta-r1 F3）：

- 迁移以对原文的**最小文本编辑**写回：只替换托管 hook 对象所在的原文区间；删除被收敛或移出的托管 hook 对象、因此变空的分组及其必要的分隔逗号；改写需要校正的 matcher 字符串；插入新的标准分组或 hook 对象。托管片段之外的字节（含用户条目的 Unicode 转义写法、紧凑或展开格式、缩进、键顺序、换行风格）一律不变。
- 新插入片段的缩进与换行风格取自相邻元素；没有相邻元素时取文件既有的缩进单位，无法判定时用两个空格。
- 不得把 settings.json 解析后整文件重新序列化写回；没有任何改动时不写文件。settings.json 不存在、需要新建时，整文件生成不受此限。
- 本条约束 init / adopt / sync 对 `.claude/settings.json` 的**全部**写回：PreToolUse、SessionStart、PostToolUse、PostToolUseFailure、Stop 的 hook 合并，以及 §2.89.2 的回复语言设置合并（评审 delta-r2 F3 取消原先对语言合并的豁免）。同一次命令中多个步骤先后改写时，每一步都在上一步写回后的原文上做最小文本编辑；最终文件只在托管 hook 片段与 `language` 片段上与命令执行前不同。

### 2.105.5 Git Bash 前提检查与提示（C03、C04）

Windows（`process.platform === 'win32'`）上，`init` / `adopt` / `sync` 在完成 Claude Code 资产部署后检查 Claude Code 能否找到 Git Bash。检查实现为纯函数，平台、环境变量、文件存在判断与 git 调用均由参数注入。按顺序，任一命中即视为可找到：

1. 环境变量 `CLAUDE_CODE_GIT_BASH_PATH` 非空、指向存在的文件，且文件名（不区分大小写）为 `bash.exe` 或 `sh.exe`。指向其它现存文件（如误设为 `git.exe`）时视为本项未命中并继续后续检查，因为 Claude Code 同样不会采用这类值（评审 delta-r1 F4）；
2. 运行 `git --exec-path`：以 shell 方式调用（PATH 上的 git 可能是 `.cmd` 包装，如 `WindowsApps\git.cmd`，见架构 52.5 第 4 条），超时 5 秒；输出去掉首尾空白、把 `/` 规范为 `\`，以 `\mingw64\libexec\git-core`、`\mingw32\libexec\git-core` 或 `\clangarm64\libexec\git-core` 结尾时去掉该后缀得到安装根；`<安装根>\bin\bash.exe` 存在即命中；不存在时记下安装根供提示使用；git 不存在、调用失败、超时或输出不符合上述后缀，都视为本项未命中；
3. `%ProgramFiles%\Git\bin\bash.exe` 存在。

三项都未命中时输出警告；非 Windows 不做检查。

- **输出通道**：警告只写 stderr；stdout 上 init / adopt / sync 既有的人类可读输出与退出码保持既有语义（警告不阻断命令）。init、adopt、sync 不支持 `--format json`，本变更不为它们新增输出协议（评审 delta-r1 F5）。
- **文案**（中文 locale；英文 locale 输出等价英文）：
  1. `⚠ OpenLogos 写入门禁依赖 Git Bash，但 Claude Code 在本机可能找不到 Git Bash：Claude Code 会改用 PowerShell 执行 hook，并阻断全部写入。`
  2. 记下了安装根时：`检测到的 git 安装根 <安装根> 下没有 bin\bash.exe，它可能是 MinGit 类精简发行版（如 Codex 等工具自带的 git）。`
  3. `出路：运行 winget install --id Git.Git -e，或从 https://git-scm.com/download/win 下载安装 Git for Windows；Git Bash 已装在别处时，把环境变量 CLAUDE_CODE_GIT_BASH_PATH 设为其 bash.exe 路径。完成后开新的 Claude Code 会话。`
- 检查只是近似 Claude Code 自身的查找逻辑，误报或漏报都只影响这条警告，不影响门禁。

### 2.105.6 openlogos-phase 项目根收敛（C06）

`plugin/bin/openlogos-phase` 在读取 `logos/logos.config.json` 之前：

1. `CLAUDE_PROJECT_DIR` 非空且可进入：`cd` 至该目录，之后既有逻辑不变；
2. `CLAUDE_PROJECT_DIR` 非空但无法进入：JSON 模式输出 `{"systemMessage":"OpenLogos: cannot enter CLAUDE_PROJECT_DIR; phase context not injected"}`，`--plain` 模式输出等价文本，exit 0；
3. 变量缺失：维持按 cwd 判定的既有行为（cwd 无配置时输出 `Not an OpenLogos project`）。

与 guard-check Step 0 同一写法；SessionStart 不阻断会话，因此不使用 exit 2。stdin 读取与引擎 `check --session-start` 转发（§Claude Code hook 注册与引擎分发「会话输入转发」）不受影响。

### 2.105.7 兼容性

- macOS / Linux / 标准 Git for Windows：三条事后检查命令由 bash 展开 `${CLAUDE_PROJECT_DIR}`，行为不变；PreToolUse / SessionStart 命令与 guard 判定不变。
- 混合版本团队：`.claude/settings.json` 通常提交进仓库。仍用旧版 CLI 的成员执行 sync 时，旧 CLI 认不出新写法，会再追加一条旧形态事后检查条目；新版 sync 能把它收敛回一条。缓解措施（提示团队统一升级）由后续发布提案负责。

### 2.105.8 验收

- UT-S01-147～149、ST-S01-34（init 写入形态、封闭表识别、Git Bash 前提提示、端到端）。
- UT-S08-84～89、ST-S08-44～45（sync 迁移、分组识别、前提提示、混合分组、最小文本编辑写回、端到端、windows-latest 真实 CLI 警告）。
- UT-S09-489、ST-S09-218～220（openlogos-phase 项目根收敛、bash 宿主无 node 时的门禁入口、windows-latest PowerShell 执行、子目录会话阶段注入）。
- 断言旧事后检查命令形态的既有用例随本节改写：UT-S01-145、UT-S08-75。

## 2.106 verify 自足：用例分类、环境预检与跳过分类（verify-self-sufficient-cases）

> 来源变更：verify-self-sufficient-cases（Team 需求池 openlogos #2；决策 C01、C02、C03；评审 proposal-r1 F1～F5、proposal-r2 F3/F5 处置）。需求见 `core-01-requirements.md`「verify 自足与用例分类需求（verify-self-sufficient-cases）」AC-VERIFY-SELF-01～12；场景见 `core-S13-verify-results.md`「S13 verify 自足：环境预检与跳过分类」、`core-S09-change-management.md`「S09 提案验收标准段」、`core-S35-change-lint.md`「S35 验收标准段检查」；格式与运行约定的权威见 `spec/test-results.md`。§2.7A「skip 语义」原文不变，本节为其补充例外；§2.48 的 smoke 跳过规则不变。

### 2.106.1 问题

| # | 现状 | 后果 |
|---|---|---|
| ① | 「自动用例」没有准入门槛：test-writer 3c 只对 ST 列出终端、跨窗口、视觉、硬件四类人工情形 | 每个版本都要人准备证据的用例被写成自动用例，再靠外部证据索引补交（markdown6 约 600 条，证据核对脚本 686 行） |
| ② | verify 只在统计时去掉人工 ID（`verify.ts` 统计集合），预跑命令整条执行，reporter 结束后才过滤 | 已标人工的用例仍可能被启动，等待输入或弹出确认框 |
| ③ | 没有任何地方声明自动用例依赖哪些环境 | 环境缺失时只看到一片失败或 skip，分不清是代码坏了还是机器没准备好，driver 会派修复 agent 去修修不好的问题 |
| ④ | UT/ST 的 `skip` 计为有效通过 | 自动用例因环境没准备好写一行 skip 即可通过 verify，没有任何证据 |
| ⑤ | proposal 没有写验收环境与人工事项的位置；生成的 AGENTS.md / CLAUDE.md 对整份 `logos.config.json` 写「不得直接修改」 | 用户批准方案时看不出要亲手做什么；实现代理没有写 `verify.requirements` 的合法途径 |

### 2.106.2 分类定义（只对 UT/ST）

1. **判据**：保留预装的机器环境，换一个待验版本（新的提交或制品），移除上一版本的结果与人工证据后，verify 命令能自行产生适用于新版本的证据 → **不需要人参与**；否则 → **需要人参与**。
2. 机器自动签发、采集或获取的证据可用于自动验收；每个版本都要人重新准备的证据（例如带制品摘要的外部证据索引）归入需要人参与。
3. 一次性准备机器（安装 Docker、JDK、编译器等）不算人参与，但必须按 §2.106.4 声明并可由机器检查。
4. 标记沿用首格 `[manual]` / `[manual/<平台>]`（S13 不变量 1 的声明位与语法不变）；`[manual/<平台>]` 语义为「需要人参与，且在该平台上执行」。verify 对人工 ID 的既有处理不变：不计入 defined / executed，结果中出现即 `manual_test_result_id`。
5. SMOKE 的人工标记及其读取、待验与记录规则不在本节，由 openlogos #3 交付；本节不改 SMOKE 的任何读取与判定。

### 2.106.3 人工用例不被测试入口启动

- 项目的 verify 预跑命令（`pre_run_command` / `regression_command` / `incremental_command`，含 `verify.modules.<id>` 命令组）必须在**调度前**排除人工用例的测试代码：沿用项目已有的测试分组、独立文件命名或独立入口（如 vitest `exclude`、pytest marker 反选）。verify 不新增注入变量，也不据结果推断某用例是否被启动。
- 验收以哨兵用例证明：已标人工的用例一旦被启动就写哨兵文件；普通最终 verify 完成后，自动用例有结果、哨兵文件不存在。
- 人工用例的测试代码可以保留在仓库里，供人工验收时用独立入口启动。

### 2.106.4 环境要求声明

`logos/logos.config.json`：

```json
{
  "verify": {
    "requirements": {
      "env": ["DB_URL"],
      "commands": ["docker"],
      "checks": [{ "name": "db-ready", "command": "node scripts/check-db.mjs" }]
    },
    "modules": {
      "backend": { "requirements": { "commands": ["mvn"] } }
    }
  }
}
```

| 字段 | 类型 | 满足条件 |
|---|---|---|
| `env` | 字符串数组（变量名） | 变量存在且值非空 |
| `commands` | 字符串数组（命令名，不含路径与参数） | 能在 `PATH` 上解析到可执行文件 |
| `checks` | `{name, command}` 数组；`name` 唯一、匹配 `^[A-Za-z0-9][A-Za-z0-9._-]*$` | 以 shell 执行 `command`，限时 60 秒内退出码为 0 |

- **生效集合（先按模块确定，再合并；评审 delta-r1 F3）**：
  1. 按模块范围未启用（单模块，或无模块声明非空 `paths`）时，生效集合即项目级 `verify.requirements`。
  2. 启用时，先沿用既有命令组选择（`selectVerifyCommandGroups`）得到本次**实际执行的**命令组；对这些命令组服务的每个模块 m 求 E(m)（覆盖范围内、但三个命令字段全空且项目级也无命令而被选择器跳过的模块，不在其列，其模块级要求不检查；评审 delta-r2 F3）：`env`、`commands` 为项目级与 `verify.modules.<m>.requirements` 的并集；`checks` 以项目级为底，m 的模块级同名 check **只替换 m 自己的**那一项。
  3. 合并各 E(m)：`env`、`commands` 取并集；`checks` 中名称与命令都相同的项合并为一项，归属模块取并集；名称相同但命令不同的项**分别执行**，各自记录归属模块，诊断按 `{name, modules}` 区分。未被覆盖或未被任何实际执行的命令组服务的模块，其要求不检查。
  4. 「实际执行的命令组」只用于选择**模块级**要求（评审 delta-r3 F3）。本次没有任何预跑命令执行（未配置预跑命令、只读取既有结果）时，模块级要求一律不检查，但显式声明的**项目级**要求仍照常预检，缺项即在读取任何结果文件之前判 `verify_env_not_ready`，不得凭旧账本通过；结构校验与验收标准对账照常执行。
- 字段缺省视为空；结构非法（类型不符、`name` 重复或非法）时按配置错误报 `verify_requirements_invalid`，门禁 FAIL，不执行预跑命令。
- 不过滤未声明的环境变量：沙箱照旧继承调用时的环境（`cli/src/lib/sandbox.ts`）。
- **执行环境（评审 delta-r1 F2）**：
  - `env` 按预跑命令将继承的环境判定。
  - `commands` 按同一环境的 `PATH` 解析。
  - `checks` 经与预跑命令**同一个沙箱执行器**（`runSandboxedCommand`）执行，规则如下：
    - 沿用 `verify.sandbox_mode` / `sandbox_root` / `sandbox_deny_workspace_write` 与沙箱复用配置；
    - 工作目录为（沙箱工作副本中的）项目根，与预跑命令一致；
    - 写回白名单为空：沙箱隔离生效时，检查命令对工作副本的写入不回收到源工作区；
    - 注入 `OPENLOGOS_VERIFY_MODULES` 为该 check 的归属模块（未启用模块范围时不注入）。
  - 隔离失败时遵循既有沙箱模式规则：`always` 以既有沙箱诊断判 FAIL、不执行预跑；`auto` 按既有规则降级。
  - **无隔离时的保证（评审 delta-r2 F2）**：`sandbox_mode: off`，或 `auto` 降级后，检查命令与预跑命令一样直接在源工作区的项目根执行，**不承诺源工作区保护**。因此检查命令必须是只读的——只读取环境、文件或服务状态，不创建、不修改文件（`spec/test-results.md`、test-writer 3c 同步要求）。verify 在 JSON（`data.requirements.isolation: "sandboxed" | "unisolated"`）与验收报告中如实标注本次检查是否隔离；源工作区保护只在 `isolation: "sandboxed"` 时成立。
  - 检查命令只执行一次，不因并发命令组重复执行。
- 平台限定用例的前置工具写成 `checks`，其触发条件必须与用例的完整适用条件同源（同一判定）：适用条件任一不成立时 check 直接通过、用例写平台跳过，避免一条用例的前置工具挡住整轮预跑。

### 2.106.5 验收标准对账与环境预检

执行顺序（任何预跑命令之前，按序执行，前一步失败不再执行后一步）：

1. **配置合法性**：`verify_requirements_invalid`（§2.106.4）。
2. **验收标准对账**：有活跃提案且其 proposal「验收标准」段的「自动验收环境要求」列出条目时，每个条目 `env:<名>` / `command:<名>` / `check:<名>` 必须出现在生效集合的对应字段中；缺任一项 → `acceptance_requirement_undeclared`，诊断逐项点名。无活跃提案、无该段或该字段为「无」时不对账。
3. **环境预检**：逐项检查生效集合；缺任一项 → `verify_env_not_ready`，诊断逐项列出 `{kind: "env"|"command"|"check", name, detail}`。`env` 只写变量名，**不得**写变量值；check 失败时 `detail` 只写退出码或「超时」，不写命令输出。

任一步失败时：

- 门禁 FAIL，`gate.reason` 为该诊断码，标记文件按既有 FAIL 处理；
- **不执行任何预跑命令**，不截断、也不读取任何结果文件，上次留下的账本不成为本轮证据；
- 共用验收报告写明原因与缺失项，计数显示为「未执行」；
- 受影响的模块验收报告按 §2.106.7A 改写为 FAIL；
- 验收历史记一条 `outcome: "completed"`、`result_source: "none"`、门禁 FAIL 的记录：
  - `counts` 各项为 null，`failed_ids` / `skipped_ids` / `uncovered_ids` 为空数组；
  - 报告快照的落点沿用既有留存策略（§2.104，评审 delta-r2 F5）：无活跃提案时只写中央索引，不写快照；有活跃提案且 `verify.history.raw_in_proposal` 为 `true`（缺省）时，提案完整记录写 `record.json` 与 `report.md`；为 `false` 时，提案完整记录只写结构化的 `record.json`，`report.md` 写本机原文目录；
  - 任何情况下都不写本轮 `results.jsonl` / `results-raw.jsonl`，不复制上次留下的结果文件（字段定义见 §2.104.3 的修改）。

三步全部通过或均不适用时，进入既有预跑流程。

JSON（`--format json`）新增 `data.requirements`：`{ declared: {env, commands, checks}, acceptance_entries: [...], missing_declarations: [...], missing_environment: [...] }`；未声明任何要求且无对账条目时该字段缺省。

### 2.106.6 跳过分类

1. **结果字段**：UT/ST 结果行新增可选字段 `reason_code`（string）与 `detail`（string），旧记录原样有效。
2. **平台跳过**：`status:"skip"` 且 `reason_code === "platform-unavailable"` 且 `detail` 为非空字符串（说明需要的平台或执行条件，如 `requires win32`）——判据与 §2.48 逐字同源。
3. **严格判定集合**（评审 delta-r1 F4、delta-r2 F4）：活跃提案 `SPEC_MERGED.test_change_set.changed_test_ids` 中的 UT/ST ID，经正式读取器（`readTestChangeSet`，与 verify 范围读取同源）取得。按读取状态分三种：
   - **尚未 merge**（无活跃提案，或活跃提案没有 `SPEC_MERGED`）：严格集合为空，只出警告不收紧；
   - **读取器判有效**：取其 `changed_test_ids`；读取器认可的合法空集（如 `no_delta_spec_complete` 且确无 mergeable Delta）即为空集；
   - **已有 `SPEC_MERGED` 但读取器判无效**（缺 change set、摘要不符、schema 不支持等，`spec/test-slice-manifest.md` §13.3）：拒绝采信、不推导为空集，报完整性诊断 `test_change_set_invalid`（`detail` 带读取器给出的原因码），门禁 FAIL，本次不得产生最终 PASS。

   切片 checkpoint 模式下与本次可计入集合（eligible）求交，pending 用例没有结果仍为合法状态（既有规则不变）。
4. 严格集合内的 skip：平台跳过放行，计入 `platform_skipped_cases`（`{id, detail}`）并在报告单独列出；其余 skip（无 `reason_code`、取其他值、`detail` 缺失或为空）计入 `tier_mismatch_cases`（`{id, reason_code?, detail?}`），门禁 FAIL，`gate.reason = "case_tier_mismatch"`，`fix_hint` 为「准备好环境并声明到 verify.requirements，或改标 `[manual]`」。
5. 严格集合外（存量）与无活跃提案时的非平台 skip：口径按 §2.7A 不变（计入 executed 与有效通过），另出警告 `unclassified_skipped_cases`（列出 ID），不改变门禁结论与退出码。
6. 统计不变量与 `skipped_count` / `skipped_cases` 口径不变；`platform_skipped_cases`、`tier_mismatch_cases`、`unclassified_skipped_cases` 都是 `skipped_cases` 的子集。

### 2.106.7 门禁原因优先级

在 §2.75.1 两支优先级之前，先取 §2.106.5 的预检类原因：

1. `verify_requirements_invalid` → `acceptance_requirement_undeclared` → `verify_env_not_ready`（此三者命中时不执行预跑，下列各项不计算）；
1A. `test_change_set_invalid`（§2.106.6 第 3 条；预跑与统计照常执行，其余诊断照常输出，但门禁以它为主原因，不得产生最终 PASS）；
2. 预跑命令非零退出时：`failed_cases` → `case_tier_mismatch` → `pre_run_failed`；
3. 预跑命令全部成功或未配置时：`result_ledger_inconsistent` → `failed_cases` → `case_tier_mismatch` → 其余既有原因（`incomplete_coverage` 等）相对顺序不变。

主原因之外的诊断照常输出。

### 2.106.7A 模块验收报告（评审 delta-r1 F1）

多模块项目的 initial 模块验收报告（`spec/test-results.md`「多模块项目的模块验收报告与模块冒烟报告」）会被 `launch` 当作完成证据，新拒绝原因必须进入模块 Gate，不能只写进共用报告：

- **预检类原因**（`verify_requirements_invalid`、`acceptance_requirement_undeclared`、`verify_env_not_ready`）：
  - 归属规则：
    - 项目级要求缺失，或对账失败、结构非法：计入本次覆盖的每个 initial 模块；
    - 只属于某些模块的 check 失败：计入该 check 的归属模块；未被计入的覆盖模块，模块 Gate 也为 FAIL，原因是「本次未执行测试」（预检失败时没有任何模块的结果可判定）。
  - 预检失败时，本次覆盖的每个 initial 模块的报告都整份改写为 FAIL：「模块」行照常，Gate 行为 FAIL，正文写明原因、缺失项与「本次未执行测试」，不读取旧账本计算子集统计。旧的 PASS 报告因此被撤销。
- **`test_change_set_invalid`**：无法按用例归属，计入本次覆盖的每个 initial 模块（同既有「切片核验失败」口径）。
- **`case_tier_mismatch`**：按用例归属计入。`tier_mismatch_cases` 中属于 U(m) 的 ID 使模块 m 的 Gate 为 FAIL，不属于的模块不受影响。
- 未被本次覆盖的模块，已有报告保持不动（既有规则）；切片 checkpoint 下模块报告的写入边界不变。
- `launch` 的完成判据（只读「模块」行与 Gate 行）不变；上述改写保证受影响模块不能再凭旧 PASS 报告通过上线检查。

### 2.106.8 proposal「验收标准」段

`openlogos change` 的 proposal 脚手架在「决策澄清」与「变更概述」之间生成：

```markdown
## 验收标准
- 自动验收环境要求：[无 / `env:<变量名>`、`command:<命令名>`、`check:<检查名>` 条目，即预期写入 verify.requirements 的配置差异]
- 平台限定用例：[无 / 用例 ID 与适用平台或执行条件]
- 需要人参与的验收：[无 / 人工验收事项与执行环节]
```

（en locale 段名 `Acceptance Criteria`，三个字段 `Automated verification requirements` / `Platform-limited cases` / `Human-involved acceptance`。）

- 三个字段的取值：「无」，或具体内容。「自动验收环境要求」的具体内容必须由一个及以上反引号条目组成，条目形如 `env:<名>` / `command:<名>` / `check:<名>`（名称规则同 §2.106.4），条目后可跟说明文字。
- 「需要人参与的验收」在 openlogos #3 落地前用文字写明事项与预期执行环节，不产生机器判定。
- 本段是**非 canonical 段**（不进 `PLAN_SECTION_REGISTRY`）：缺段时 change-lint 只出警告 `acceptance_criteria_missing`（进 `warnings`、不计违规、不改退出码，与 UI/UX 声明段降级后的口径一致）；段在场时，字段缺失、为空、仍为占位文字，或环境要求条目格式非法，报违规 `acceptance_criteria_invalid` 并给出 `fix_hint`（详见 S35「S35 验收标准段检查」）。

### 2.106.9 配置差异的交付与生成指令口径

- 分工：change-writer 在「验收标准」记录预期配置差异；test-writer 补齐具体要求；merge 后的 `[code]` 实现任务在活跃提案内写入 `logos/logos.config.json` 的 `verify.requirements`（guard 对该文件在有活跃提案时按提案范围处理）；verify 按 §2.106.5 对账。
- 生成的 AGENTS.md / CLAUDE.md「保护范围配置」条款（`spec/agents-md.md`）改为与 guard 同口径：`.gitignore`、`.git/info/exclude` 与 `logos.config.json` 的 `guard` 字段决定保护范围，不得直接修改，走 `openlogos ignore|exempt`；`logos.config.json` 其他字段（如 `verify.requirements`）在已立案且属于当前提案范围时由实现任务直接修改。

### 2.106.10 兼容性

- 未声明 `verify.requirements`、活跃提案验收标准未列环境要求条目、测试变更集内没有 skip 的项目：verify 的判定、`gate.reason` 与退出码与引入前一致；新增的只有可能出现的 `unclassified_skipped_cases` 警告。
- 结果账本只新增可选字段；`spec/logos.config.schema.json` 只新增可选字段 `verify.requirements` 与 `verify.modules.<id>.requirements`。
- 验收历史的 `result_source` 新增取值 `"none"`（§2.104.3 修改），JSON 契约同步见 `spec/cli-json-output.md`「共用对象：run」；模块验收报告新增两类 FAIL 归属（§2.106.7A），文件格式与 `launch` 判据不变。
- smoke（含 §2.48 跳过规则、覆盖预检、结果格式）全部不变。
- 本仓：ST-S08-45、ST-S09-219、ST-S19-35、ST-S19-36、ST-S19-37 在非 Windows 上写平台跳过；ST-S13-26 的适用条件（Linux、非 root、沙箱复用能力可用，复用能力取自 `detectLivenessCapability`）抽成单一判定，用例跳过条件与本仓 `verify.requirements.checks` 中的 `linux-nondump-cc` 共用。

### 2.106.11 验收

UT-S13-157 起、ST-S13-40 起（verify）；UT-S09-490 起（脚手架）；UT-S35-225 起（change-lint）；UT-S08-90 起（生成指令）；安装态 SMOKE-core-338 起。

## 2.107 冒烟阶段人工验收（smoke-manual-acceptance）

> 来源变更：smoke-manual-acceptance（Team 需求池 openlogos #3；决策 C01、C02、C03；评审 proposal-r1 F1～F6、proposal-r2 F3/F6 处置）。权威格式与判据见 `spec/environments.md` §15（字段、账本 `kind=manual` 记录、待验收清单、`openlogos accept`、门禁与标记、过期规则），`spec/test-results.md`「`[manual]` 标记用例」「Smoke 结果与覆盖预检」，`spec/pretooluse-guard.md`（受限命令与登记表保护），`spec/cli-json-output.md`（JSON 契约）；本节描述用户可见行为。场景：S46（新增）、S19、S41、S05、S09。配套需求：RunLogos #34。

### 2.107.1 问题

- 0.16.24 起 `[manual]` UT/ST 不进 verify（§2.106.2），但没有环节要求执行和记录它们。
- SMOKE 没有人工标记。`extractSmokeIdsFromContent` 只认首格恰好等于 SMOKE ID 的行，整份文件没有匹配行时退回全文扫描，所以带 `[manual]` 的 SMOKE 会随文件内容时有时无。
- proposal「验收标准 → 需要人参与的验收」只是文字（§2.106.8），部署、smoke、归档都不检查。
- 不部署的提案里新增的人工用例，没有机制带到下一次发布时验收。

### 2.107.2 人工用例与 SMOKE 人工标记

- **人工用例**：已合并测试规格（`logos/resources/test/**/*.md`）中首格为「裸 ID + `[manual]` 或 `[manual/<平台>]`」的 UT、ST、SMOKE 行，首格读法与 §2.82 同一正则（`MANUAL_MARKER_RE`）。判据与 §2.106.2 相同：保留预装的机器环境、换一个待验版本后，仍要人亲手做的，就是需要人参与。
- **SMOKE 读取**：
  - 首格为 `SMOKE-<…> [manual]` 或 `[manual/<平台>]` 的行，计入「文件存在表格用例行」。因此整份文件只有人工行时也不触发全文回退扫描。
  - 人工 SMOKE 不计入自动 defined 集合，不要求 runner，不计 uncovered，不进入 `changed_case_ids` 的必要证据判定（§2.48）。
  - 结果文件出现人工 SMOKE ID 时门禁 FAIL，诊断 `manual_smoke_result_id`，与 UT/ST 的 `manual_test_result_id` 同源。
  - 未带标记的行，读法与引入前逐字一致。
- verify 对 UT/ST `[manual]` 的排除语义（§2.82.4、§2.106.2）逐字不变。

### 2.107.3 登记表字段 `manual_acceptance`

```yaml
environments:
  - id: prod
    deploy: { mode: ci, provider: github-actions, workflow: release.yml }
    manual_acceptance:
      enabled: true
      regression: [ST-S01-05, SMOKE-core-12]
```

- 可选。缺省，或 `enabled` 为 `false`，即关闭。`enabled` 必须为布尔；`regression` 缺省为空数组，非空时每项必须是 `UT-` / `ST-` / `SMOKE-` 前缀、首格 ID 格式合法的字符串。违反时 `env check` 报 `ENV_FIELD_INVALID`，登记表按非法处理。
- 字段名必须以普通键名书写（转义键按 `ENV_FIELD_INVALID` 拒绝），规则与 `promote_from` / `require_approval` 相同（`spec/environments.md` §12.1）。这保证 guard 能按字段名识别。
- 字段不要求环境配置了 `deploy`；也**不**使环境成为受门环境（§2.95、`spec/environments.md` §12.1），不影响 `deploy-done` 与审批。
- **开关保护**：登记表任一环境写了 `manual_acceptance` 键，该登记表即按「已配置门禁的登记表」受 guard 保护（§2.95.5）。AI 的直接修改与删除须经宿主原生审批，无人值守时阻断。

### 2.107.4 待验收清单 P(E, D)

环境 E、当前部署 D：与 smoke 部署身份核对（`spec/environments.md` §4.2）同一身份，即 E 在账本中**最近一条** deploy 记录（任意 `result`）。D 的版本为 R（该记录的 `ref`）。D 的结果不是 `done` 时为「未确认」：清单无法确定，accept 拒绝，不退回更早的成功部署（评审 delta-r1 F4）。

1. **基线 B**：账本中 E 的、`deploy_id` **不等于 D** 的部署里，最近一条**未过期**（§2.107.7）的人工验收通过 smoke 记录（`manual_passed=true`）的 `ref`。D 自己的通过记录不作为 D 的基线，因此 D 通过前后 P(E, D) 不变，通过后仍能对清单中任一用例更正结果（评审 delta-r1 F2）。
2. **增量**：R 版本测试规格中的人工用例行，满足以下任一条件即计入：在 B 版本不存在；或在 B 版本存在，但去掉首尾空白后行内容不同。规格行按 `git show <commit>:<path>` 读取，规格文件集合取 `git ls-tree -r <commit> logos/resources/test`。
3. **首次开启（C02）**：B 不存在（E 从未通过人工验收）时，增量 = R 版本全部人工用例。
4. **回归用例**：并上 E 的 `regression`。每个 ID 在 R 版本上解析：开启的环境中，任一 ID 在 R 版本不存在或不是人工用例，进入 `regression_unresolved`，门禁不能通过（§2.107.6）；关闭的环境只出警告 `manual_regression_unknown`。
5. **目标版本必须确认且可读（评审 proposal-r1 F2、delta-r1 F4）**：D 未确认、R 为 null（如 CI 未回报实际部署提交，`spec/environments.md` §11.4），或 R 的对象在本地不可读（如浅克隆）时，不退回工作区：
   - 开启的环境，清单无法确定，原因 `manual_scope_unresolved`，提示取得 R 的提交（如 `git fetch --unshallow`）后重跑；
   - 关闭的环境，只出同名警告，不列清单。
6. **基线不可读**：B 有记录但对象不可读时，按 B 不存在处理，取全部人工用例（只多验、不漏验），并出警告 `manual_baseline_unavailable`。
7. 工作区与 HEAD 只作观察信息，不参与 P 的计算。

累积语义：不部署的提案合并后，它的规格进入下一次部署的版本 R，因此自动进入 P，不需要额外记账。

### 2.107.5 记录命令 `openlogos accept`

```
openlogos accept --env <id|alias> --deploy <deploy_id> --case <ID>[,<ID>…] --result pass|fail [--note <文字>] [--evidence <路径>]… [--format json]
```

- `--case` 可重复，也可以用逗号分隔；一次调用记录的多条用例必须是同一结果。
- `--result fail` 必须带非空 `--note`（否则 `ACCEPT_NOTE_REQUIRED`）；`pass` 时 `--note` 可选。
- `--evidence` 可重复，记录路径原文，只检查路径是否存在，不存在时出警告 `accept_evidence_missing`，不拒绝。
- **前置**（任一失败即零写入，退出码 1）：
  - 项目已初始化；
  - 登记表存在（`ENV_REGISTRY_NOT_FOUND`）且合法（`ENV_REGISTRY_INVALID`）；
  - `--env` 必填（`ENV_REQUIRED`）并可解析（`ENV_UNKNOWN`）；
  - `--deploy`、`--case`、`--result` 必填且取值合法（`ACCEPT_ARGS_INVALID`）；
  - E 开启了人工验收（`ACCEPT_NOT_ENABLED`）；
  - 部署身份与确认状态不作为前置，按下方锁内核对的顺序判定。
- **判定顺序与锁内核对（评审 proposal-r1 F1、delta-r2 F4）**：锁外预检与锁内复核用同一顺序，取第一个失败项，任一失败都整批零写入：
  1. 身份：E 没有任何 deploy 记录 → `ACCEPT_NO_DEPLOYMENT`；`--deploy` 不等于 E 最近一条 deploy 记录的 `deploy_id` → `ACCEPT_DEPLOY_CHANGED`，即使两次部署是同一提交；
  2. 确认状态：该记录未确认 → `ACCEPT_DEPLOYMENT_UNCONFIRMED`；
  3. 清单可确定：P(E, D) 无法确定 → `ACCEPT_CASE_NOT_PENDING`（`reason=scope_unresolved`）；
  4. 清单成员：任一 `--case` 不在 P(E, D) 中 → `ACCEPT_CASE_NOT_PENDING`，并列出不在清单中的 ID。

  锁外预检只用于提前报错；取得追加所用的账本锁后重读账本，按同一顺序复核，全部通过才追加。

  身份核对沿用 `spec/environments.md` §11.1 未决记录操作「给出的 `deploy_id` 必须等于记录的 `deploy_id`」的先例。
- **写入**：为每个用例追加一条 `kind=manual` 账本记录，字段为 `deploy_id`、`ref`、`case_id`、`result`、`note`、`evidence`、`recorder`。`recorder` 取 git 用户，只作展示。同一部署同一用例重复记录时，以最后一条为准。
- **撤销已有通过**：见 §2.107.7。
- `accept` 是 guard 受限命令（§2.107.10）。

### 2.107.6 smoke 门禁

**自动阶段（评审 proposal-r1 F4）**：
- 存在自动用例时，按既有规则判定；缺结果文件仍报 `NO_SMOKE_RESULTS`。
- 自动用例数为零但存在人工用例时，自动阶段视为空通过：不要求 runner 与结果文件，不报 `NO_SMOKE_RESULTS` / `NO_SMOKE_CASES`；配置了 `smoke.command` 时照常运行。
- `NO_SMOKE_CASES` 只在既没有自动用例也没有人工用例时报出。
- 全人工项目的 smoke 记录没有结果行，`env_evidence=missing`、`verified=false`，不能作为晋级依据；需要晋级的项目须至少有一条自动 smoke 用例。

**人工阶段（E 开启，且自动阶段 PASS）**，按顺序取第一条成立的：

| 条件 | gate.result | gate.reason |
|---|---|---|
| 清单无法确定（§2.107.4 第 5 条） | FAIL | `manual_scope_unresolved` |
| `regression_unresolved` 非空 | FAIL | `manual_regression_unresolved` |
| P 中任一用例在 D 上的最后结果为 `fail` | FAIL | `manual_cases_failed` |
| P 中用例在 D 上的最后结果全部为 `pass`（含 P 为空） | PASS | null |
| 其余（有未记录的用例） | PENDING | `manual_acceptance_pending` |

- **锁内复核（评审 proposal-r2 F3）**：取得账本锁后、追加 smoke 记录前，重读 D 的 manual 记录并重新判定人工阶段；锁外判定只用于提前报告，与 §2.95.3 审批锁内复核同一做法。因此账本中任何 PASS 记录之前的 manual 记录，都已被这条 PASS 采纳。
- **FAIL / PASS**：账本与标记写入照旧（`spec/environments.md` §5.1）；PASS 时 smoke 记录带 `manual_passed=true`。
- **PENDING 是一次门禁结论（评审 proposal-r1 F6）**：
  - 账本追加 smoke 记录：`result=pending`、`verified=false`，带 `deploy_id` 与 `manual_pending`。`manual_pending` 是在同一次锁内读取时 P 中仍无 D 记录的用例 ID（评审 proposal-r2 F6）。
  - 提案通道清除旧的 `SMOKE_PASS` / `SMOKE_FAIL`，沿用先账本后标记与快照恢复，不写新标记；版本通道只写账本。
  - 退出码与 FAIL 相同（1）。
- 重跑 smoke 会重新执行自动用例；人工结果按 `deploy_id` 保留，不需要重新记录。

**关闭时**（含没有登记表的项目）：
- 门禁结论只由自动阶段决定。
- 报告与 JSON 列出「未执行的人工用例」：R 版本相对 E 上一次部署版本（`previous_ref`）新增或内容有变化的人工用例，再加上 `regression`。E 没有上一次部署时，列 R 版本全部人工用例。
- 这些用例会在开启环境的 P 中自然累积。

### 2.107.7 结论过期（评审 proposal-r1 F3、proposal-r2 F3）

一次 PASS 结论只采纳在它之前记录的人工结果。

- **账本侧**：E 的一条 `manual_passed=true` smoke 记录，其后出现同一环境、同一 `deploy_id` 的 manual 记录时即**过期**。过期记录不作为基线 B，也不作为晋级依据：§2.95.1 的晋级判定与晋级候选只认未过期的 `verified=true` 记录。
- **提案通道**：活跃提案 `DEPLOY_DONE` 的 `deploy_id` 等于 D 时，`accept` 在追加账本后删除 `SMOKE_PASS`（先账本后标记；删除失败时撤销本次账本行，并以 `ACCEPT_LEDGER_WRITE_FAILED` 结束）。
- **archive 以账本为准再核对一次**：标记只是投影，交错执行时可能被并发的 smoke 重跑写回，也可能由同一提案此前部署的 smoke 在重新部署之后写回（评审 delta-r1 F1）。因此 `DEPLOY_DONE` 的环境 E 开启了人工验收（即使该部署 D 没有任何 manual 记录），或账本中存在 D 的 manual 记录时，archive 除 `SMOKE_PASS` 外还要求：D 自己的最近一条 smoke 记录为 `pass`（E 开启时还须 `manual_passed=true`），且其后没有 D 的 manual 记录；其他部署的记录不算。不满足时以 `ARCHIVE_SMOKE_NOT_PASSED` 拒绝，`details.reason` 为 `smoke_pass_expired`。
- next / status 把同一情况派生为「需要重跑 smoke」，不派生为可归档。
- E 未开启人工验收且 D 没有 manual 记录时，archive 与 next / status 的判据逐字不变。

### 2.107.8 等待人工验收的派生

- 等待状态只保存在账本，不新增提案标记。
- 以「环境 + 当前 `deploy_id`」（当前部署即最近一条 deploy 记录）匹配该环境最近一条 smoke 记录：`result=pending` 即为等待人工验收；当前部署被更新的部署取代后，旧 pending 不再生效。
- **剩余清单** = 该记录的 `manual_pending` 减去该记录之后同一部署 manual 记录覆盖的用例。只读账本、不读 git。多次重跑仍等待时，不会把已记录的用例重新列为待验。
- **提案通道**：活跃提案已部署、没有 `SMOKE_PASS` / `SMOKE_FAIL`，且 `DEPLOY_DONE` 的环境与 `deploy_id` 对应的最近 smoke 记录为 `pending` 时，`next` / `status` 驻留态为 `awaiting-manual-acceptance`（标签「等待人工验收」）：
  - 剩余非空：建议列出剩余用例与 `openlogos accept --env <E> --deploy <deploy_id> --case …` 原文，注明需要人执行；`auto_execute=false`，`--auto` 不放行。
  - 剩余为空：建议重跑 `openlogos smoke --env <E>`；`--auto` 下 driver 可重新驱动。
- **版本通道**：`env show` / `env list` / `status` 的环境视图给出同样的剩余清单。两个通道重启后都能恢复。

### 2.107.9 `--auto` 硬停点

- 「等待人工验收」且剩余清单非空，是继 `loop-exhausted`、部署审批 / 晋级（§2.95.4）之后的又一条硬停点：任何模式、含 `--auto`，都不自动放行。
- AI 不得执行 `openlogos accept`，不得修改 `manual_acceptance` 来关闭人工验收。
- 人记录后，宿主重新驱动 smoke 即可继续，不新增恢复机制或 flow 节点。
- 生成的 AGENTS.md / CLAUDE.md 硬红线与 `spec/change-management.md` 同步写入本条。

### 2.107.10 guard

- `openlogos accept`（任何参数形态，含 `--help`）加入受限命令清单，与 `openlogos approve` 同一宿主原生审批路径：
  - Claude Code `default` / `acceptEdits` 下由宿主对这一次调用弹出审批；
  - 其他模式、字段缺失、非交互运行与复合命令形态（含 `bash -c "…"` 内嵌）一律阻断，提示用户在终端以 `! <命令原文>` 自行执行，或经 RunLogos 界面执行。
- 宿主 driver 不得代替用户批准。
- qoder / workbuddy / zcode 适配层不能保证可靠的原生审批：在生命周期与安全命令的任何提前放行之前，对含 `openlogos accept` 的命令一律拒绝，initial 与 launched 结论相同（评审 delta-r1 F3）。
- 「已配置门禁的登记表」识别字段新增 `manual_acceptance`（§2.107.3）。

### 2.107.11 JSON 契约

- `openlogos smoke --format json`：
  - `gate.result` 新增 `PENDING`；
  - `gate.reason` 新增 `manual_scope_unresolved` / `manual_regression_unresolved` / `manual_cases_failed` / `manual_acceptance_pending`；
  - 新增 `data.manual_acceptance = {enabled, deploy_id, baseline_ref, pending[], passed[], failed[{id, note}], remaining[], regression_unresolved[], unexecuted[], warnings[]}`。开启时 `unexecuted` 为空数组；关闭时 `pending` / `passed` / `failed` / `remaining` 为空数组。
  - 没有任何人工用例且未配置该字段时，`data.manual_acceptance` 为 `{enabled:false, …, unexecuted:[]}`。
- `openlogos accept --format json`：`{environment, deploy_id, recorded[{case_id, result}], remaining[], expired_pass, warnings[]}`。`expired_pass` 表示本次追加前 D 是否已有未过期的通过记录（两种通道相同；提案通道另删除 `SMOKE_PASS`）。
- EnvView（`env show` / `env list` / `status`）：
  - 只在配置了 `manual_acceptance` 的环境上新增 `manual_acceptance = {enabled, regression, waiting: {deploy_id, remaining[]} | null}`；
  - `last_smoke.result` 可为 `pending`。
- `next --format json`：新增驻留态 `awaiting-manual-acceptance`，`auto_execute=false`（剩余为空时为重跑 smoke 的建议）。
- 完整字段见 `spec/cli-json-output.md`；`spec/schema/status.schema.json`（EnvView、`last_smoke.result`）与 `spec/schema/next.schema.json`（驻留态）同步。smoke、accept、env 的 JSON 没有独立 schema 文件，以 `spec/cli-json-output.md` 为准。

### 2.107.12 与既有规则的关系

- §2.106.8「需要人参与的验收在 openlogos #3 落地前用文字写明事项」由本节取代：change-writer 在该字段写出人工用例 ID，以及将在哪个开启人工验收的环境执行（尚无开启环境时，写明累积到下一次开启的环境）。
- `spec/test-results.md`「`[manual]` 标记用例」中「SMOKE 部分由 openlogos #3 交付」的过渡说明删除。
- §2.48 的平台跳过、必要证据判定只作用于自动 SMOKE；人工 SMOKE 的平台限定沿用 `[manual/<平台>]`，不新增跳过原因。

### 2.107.13 兼容性

- 未配置 `manual_acceptance` 且没有人工用例的项目：smoke、env、next、status、archive 的输出、写入与退出码与引入前一致。唯一新增是 smoke JSON 中值为默认的 `data.manual_acceptance`，以及报告中「未执行的人工用例 0 条」行；后者只在存在人工用例时出现。
- 有人工 UT/ST 但未开启人工验收的项目：门禁结论不变，报告新增「未执行的人工用例 N 条」。
- 账本只新增 `kind=manual` 记录、smoke 记录的 `result=pending` 取值与可选字段 `manual_passed` / `manual_pending`，旧记录原样有效。0.16.24 及更早的读取方把 manual 行与 pending 行计为坏行并跳过，单机升级后即消失。
- 此前 test-writer 禁止给 SMOKE 写 `[manual]`，存量项目没有人工 SMOKE 行；未带标记的 SMOKE 行读法逐字不变。

### 2.107.14 实现映射与追溯

| 能力 | 主要代码路径 | 主要测试路径 |
|---|---|---|
| SMOKE 首格读法、人工集合、`manual_smoke_result_id` | `cli/src/lib/smoke-coverage.ts`、`cli/src/commands/smoke.ts` | `cli/test/s19-*.test.ts` |
| `manual_acceptance` 字段校验、账本 manual 行与 pending 行的读写与校验、过期推导、EnvView 字段 | `cli/src/lib/environments.ts`、`cli/src/commands/env.ts`、`cli/src/commands/status.ts` | `cli/test/s41-*.test.ts`、`cli/test/s46-*.test.ts` |
| 待验收清单计算（两个 commit 间规格行对比） | `cli/src/lib/manual-acceptance.ts`（新增） | `cli/test/s46-*.test.ts` |
| `accept` 命令 | `cli/src/commands/accept.ts`（新增）、`cli/src/index.ts` | `cli/test/s46-*.test.ts` |
| smoke 空自动阶段、人工阶段、锁内复核、`PENDING` 落账与旧标记清除 | `cli/src/commands/smoke.ts` | `cli/test/s19-*.test.ts`、`cli/test/s46-*.test.ts` |
| archive 账本核对、晋级只认未过期记录 | `cli/src/lib/lifecycle-gate.ts`、`cli/src/commands/archive.ts`、`cli/src/commands/deploy.ts` | `cli/test/s46-*.test.ts` |
| `awaiting-manual-acceptance` 驻留态 | `cli/src/lib/flow-derive.ts`、`cli/src/commands/next.ts`、`cli/src/commands/status.ts` | `cli/test/s05-*.test.ts` |
| guard 受限命令与开关字段保护 | `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs`、`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js` | `cli/test/s09-*.test.ts` |
| 生成指令硬红线 | `cli/src/commands/init.ts` | `cli/test/s08-*.test.ts` |
| JSON schema | `spec/schema/status.schema.json`、`spec/schema/next.schema.json` | `cli/test/s46-*.test.ts`、`cli/test/s05-*.test.ts` |

- 场景：S46（新增）、S19、S41、S05、S09。测试：`core-S46-test-cases.md` 全部用例，以及 `core-S19-test-cases.md`、`core-S41-test-cases.md`、`core-S05-test-cases.md`、`core-S09-test-cases.md`、`core-S08-test-cases.md` 中 smoke-manual-acceptance 新增用例；安装态 SMOKE-core-342 起。

## 2.108 verify 失败用例复跑与偶发判定（verify-flaky-rerun）

> 来源变更：verify-flaky-rerun（openlogos #6；决策 C01～C03）。需求见 `core-01-requirements.md`「verify 失败用例复跑与偶发判定需求（verify-flaky-rerun）」。

### 2.108.1 问题

verify 把预跑命令产生的每个失败用例都当作真失败。负载导致的偶发失败因此触发一轮修复与重新验收；项目的替代做法是把用例放进自带的剔除清单，等于放弃验证。分层验收的每晚全量还会把偶发失败写成阻断发布的缺陷。

### 2.108.2 配置

`logos/logos.config.json`：

```jsonc
"verify": {
  "rerun_failed": {
    "enabled": true,     // 缺省 true
    "max_cases": 10      // 缺省 10，正整数
  }
}
```

- 整个对象可省略，省略等价于缺省值。
- `enabled` 不是布尔、`max_cases` 不是正整数，或 `rerun_failed` 不是对象时：非法项按缺省值处理，`warnings` 增加 `rerun_config_invalid` 并指出字段；不因此改变门禁结论。
- 只有项目级配置，不提供 `verify.modules.<id>` 下的覆盖。

### 2.108.3 触发条件

预跑命令全部执行完、结果读取并归一化之后、门禁计算之前，按下列顺序判断，命中第一条即不复跑，并把对应取值写入 `rerun.skipped_reason`：

| 顺序 | 情形 | `skipped_reason` |
|---|---|---|
| 1 | 环境预检类原因命中（§2.106.5），未执行预跑 | `precheck_failed` |
| 2 | `enabled` 为 false | `disabled` |
| 3 | 本次没有执行任何预跑命令（未配置，或只读取既有结果） | `no_command` |
| 4 | `test_change_set_invalid` 命中（§2.106.6 第 3 条） | `gate_blocked` |
| 5 | 归一化结果中没有 `status:"fail"` 的规格内 UT/ST | `no_failed_cases` |
| 6 | 复跑集合（§2.108.4）大小超过 `max_cases` | `too_many_failures` |
| 7 | 需要复跑的命令组，其首跑执行环境全部无法继续使用（§2.108.5 第 4 条） | `sandbox_unavailable` |

第 1～6 条在复跑前判定；第 7 条在执行复跑时判定。都未命中时执行复跑，`rerun.attempted` 为 true、`skipped_reason` 为 null。只有部分命令组的执行环境不可用时，其余命令组照常复跑，`attempted` 为 true，不可用的命令组在 `rerun.commands[]` 中单独标出（§2.108.9）。

第 5 条包含「预跑命令非零退出，但测试入口把结果账本回滚成了上一份完好结果」的形态（S13 EX-9.1）：verify 看不到失败用例，无从复跑，门禁照旧为 `pre_run_failed`。

### 2.108.4 复跑集合

复跑集合 R = 归一化结果中 `status:"fail"` 的用例 ∩ 规格中定义的 UT/ST ∩ 本轮应执行集合。

- 本轮应执行集合：切片 checkpoint 为本轮 eligible（§2.101）；启用模块范围时为范围内用例（§2.96）；其余为全部规格内 UT/ST。
- SMOKE、未知 ID、`[manual]` 用例不进入 R。
- R 按用例 ID 字典序排列后使用。

### 2.108.5 执行

1. **快照**：复跑前，verify 保存首跑的归一化结果，包括：
   - 每个用例 ID 的生效记录，以及该生效记录的**来源**（产生它的命令组与阶段，见第 2 条）；
   - 首跑中按本轮范围与既有规则应计入一致性检查的诊断——典型为非法行（`spec/test-results.md` 归一化规则第 6 条）的行号与原因。这些诊断随快照保留到最终门禁，不因复跑期间结果文件被清空或覆盖而消失（§2.108.6）。
2. **确定来源并选命令组**：首跑的每个命令组、每一段（单阶段的 `pre_run_command`，两阶段的 `regression_command` / `incremental_command`，启用模块范围时各模块命令组的各段）结束时，verify 都单独采集该次输出——两阶段共用 `result_path` 时同样逐段清空、逐段采集（既有行为）。因此每条有效记录都有确定的来源。同一 ID 在多个来源出现时（`spec/test-results.md` 允许跨阶段重复），按既有去重规则选出生效记录，并保留该生效记录的来源。
   - R 内每个用例只分派给其生效记录的来源，在该来源复跑一次；不向其他阶段或命令组分派。
   - 只再执行至少分派到一个用例的来源。
   - 来源无法确定的用例（防御性规则，正常不会出现）不复跑，维持失败。
3. **注入变量**（只对复跑生效，复跑结束后恢复）：
   - `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`：分派给该来源的 R 子集（JSON 数组）；
   - `OPENLOGOS_VERIFY_RERUN=1`；
   - 首跑时注入的其余变量（`OPENLOGOS_VERIFY_MODULES`、`OPENLOGOS_VERIFY_SLICE_SCOPE` 等）保持首跑取值。
4. **执行环境**：与首跑同一个执行环境，不重新创建、不重新准备依赖；沙箱写入白名单、超时与输出截获规则与首跑相同，隔离要求不放宽。
   - 首跑在沙箱副本内执行：复跑在同一副本内执行。为此，首跑所用副本须保留到本次复跑决策结束——一次性副本（`sandbox_reuse: false`，或持久沙箱被占用、不支持复用时退回的一次性副本）推迟删除：R 求出后，没有分派到用例的命令组副本立即删除，分派到用例的在其复跑结束后删除；持久副本在此期间保持本次占用。
   - 首跑在工作区执行（`sandbox_mode: off`，或既有规则下未使用沙箱）：复跑也在工作区原地执行。
   - 同一副本确实无法继续使用（目录已不存在或已被重置、本次占用无法保持等）：该命令组不复跑，不新建副本、不退回工作区执行；分派给它的用例维持失败，`error` 取首跑记录的，诊断说明首跑执行环境不可用。分派到用例的命令组全部不可用时，`rerun.attempted=false`、`skipped_reason="sandbox_unavailable"`（§2.108.3 第 7 条）。
5. **采集**：每次复跑执行前，verify 清空该来源对应的结果路径；执行结束后立即采集该路径，与首跑的逐段采集方式相同。这次采集即该来源的复跑输出。
6. 每个命令组最多复跑一次。复跑命令的退出码如实记录。

### 2.108.6 结果合并与偶发判定

复跑结束后，verify 以首跑快照为底合并：

- **R 之外的用例**：一律取首跑快照中的记录。复跑期间测试入口清空、覆盖结果文件，或写入了 R 之外的记录，都不改变这些用例的结论。
- **R 之内的用例**，只看**其来源**本次复跑采集（§2.108.5 第 5 条）中该 ID 的有效记录；同一次采集内同一 ID 有多条时，按既有去重规则选一条：
  - 为 `pass` → 该用例最终计为通过，并列入偶发用例；
  - 为 `fail` → 维持失败，`error` 取复跑记录的；
  - 为 `skip`，或该次采集中没有该 ID 的有效记录 → 维持失败，`error` 取首跑记录的，并在诊断中说明复跑未产生通过结果。
- 「新记录」以采集边界判定：出现在该来源复跑采集中的记录即为新记录，**不比较 timestamp**。复跑记录不写 timestamp、只精确到秒或与首跑同刻，都不影响采信；复跑没有任何输出时，分派给该来源的用例全部维持失败。

**一致性诊断不被复跑抹掉**：首跑快照中的一致性诊断原样保留到最终门禁；复跑采集中的非法行同样计入诊断（注明来自复跑）。偶发判定不抵消这些诊断——首跑账本有非法行时，即使 R 内用例全部判为偶发、合并后没有失败与未覆盖、命令组改判为通过，门禁仍按既有优先级为 `result_ledger_inconsistent`，验收报告保留非法行原因，不写 `VERIFY_PASS`。

合并后的有效记录与保留的一致性诊断共同构成本次 verify 的最终结果，后续的统计、一致性检查、跳过分类（§2.106.6）与门禁都以它为输入。写回 `result_path` 时写入合并后的有效记录，并按原文保留首跑与复跑中计入诊断的非法行，使之后只读取既有结果的 verify 得出相同的一致性结论。

### 2.108.7 命令组状态

- 首跑命令组非零退出，且该命令组对应的 R 子集非空、复跑命令零退出、子集内用例全部判为偶发 → 该命令组在门禁中按通过计。
- 其余情况，命令组状态取首跑的——包括因首跑执行环境不可用而未执行复跑的命令组（§2.108.5 第 4 条）：首跑零退出的仍按通过计，首跑非零退出的仍按失败计，不因 `sandbox_unavailable` 另行改判。
- `pre_run.commands[]` 中的 `status` 与 `exit_code` 始终是首跑的事实，不改写；改判结果记在 `rerun.commands[]`（§2.108.9）。

残余风险：首跑的非零退出若还有用例失败之外的原因（例如某个测试文件崩溃），这条改判会放过它。由既有检查兜底——崩溃的测试文件会留下未覆盖用例（`incomplete_coverage`）或不自洽的账本（`result_ledger_inconsistent`）。

### 2.108.8 门禁

复跑不新增门禁原因，只改变既有优先级（§2.75.1、§2.106.7）的输入：

- 「预跑命令是否非零退出」取 §2.108.7 改判后的命令组状态；
- 「失败用例」取 §2.108.6 合并后的结果。

因此：仍有失败用例时照旧 `failed_cases`；全部变为偶发且命令组改判为通过时，进入「预跑命令全部成功」一支，按其余判据继续。

门禁 PASS 且存在偶发用例时：`warnings` 增加 `flaky_cases_present`，`VERIFY_PASS` 照常写入。门禁 FAIL 时偶发用例照常列出，不加该警告。

### 2.108.9 输出

**JSON**（`verify --format json` 的 `data`，字段定义见 `spec/cli-json-output.md`）：

- `rerun`：0.16.26 起恒输出。`attempted`、`skipped_reason`、`max_cases`、`requested_ids`（R）、`commands[]`（每个分派到用例的命令组：阶段、模块、分派的用例、首跑退出码、复跑退出码、改判后状态；因首跑执行环境不可用而未复跑时，该项仍保留，复跑退出码为 null，并标出 `sandbox_unavailable`，改判后状态取首跑的命令组状态）。
- `flaky_cases[]`：每项 `{ id, module, first_error }`；为空时不出现。`first_error` 取首跑记录的 `error`，没有则为 null。

**验收报告**：存在偶发用例时，`acceptance-report.md` 增加「偶发用例」小节，逐条列出用例 ID、所属模块与首跑错误摘要，并注明「首跑失败、同一沙箱内复跑通过；请确认不是首次运行改变了环境」。报告不写命令输出（EX-9.5 不变）。多模块项目的模块验收报告按用例所属模块各自列出。

**文本模式**：门禁结论之后输出偶发用例清单与同一句提示。

**验收历史**：中央索引记录新增 `flaky_ids`（§2.104.3）。偶发用例计入 `counts.passed`，不计入 `counts.failed`，不进入 `failed_ids`。

### 2.108.10 与既有规则的关系

- **项目自带的剔除清单**：是项目测试入口写出的 skip，用例不执行，不受本节影响。
- **跳过分类（§2.106.6）**：在合并后的结果上进行；R 内用例复跑记录为 skip 时已按 §2.108.6 维持失败，不进入跳过分类。
- **切片 checkpoint**：复跑发生在 checkpoint 判定之前；偶发用例按通过计入 checkpoint。
- **结果路径运行锁（§2.104.6）**：复跑在同一把锁内进行。
- **smoke**：不受影响。

### 2.108.11 兼容性

- 首跑没有失败用例的 verify：除新增 `rerun` 字段外，输出、门禁与退出码不变。
- 升级后「首跑失败、复跑通过」由 FAIL 变为带警告的 PASS（C03，默认开启）；`enabled: false` 恢复 0.16.25 的行为。
- JSON 只新增字段与警告码；历史记录只新增可选字段。

### 2.108.12 验收

AC-VERIFY-RERUN-01～13；测试 `core-S13-test-cases.md`（UT-S13-180 起、ST-S13-44 起）；安装态 smoke SMOKE-core-347 起。

## 2.109 分层验收：主链路、受影响场景、提案级与发布级（layered-verification）

> 来源变更：layered-verification（openlogos #5；决策 C01～C06）。需求见 `core-01-requirements.md`「verify 分层验收需求（layered-verification）」。设计依据：`runlogos` 仓库 `logos/resources/reference/layered-verification-design.md`。

### 2.109.1 两级验收

| 级别 | 命令 | 回答什么 | 验收集合 |
|---|---|---|---|
| 提案级 | `openlogos verify` | 改动做对了，而且没有破坏核心吗 | 分层开启：本提案用例 ∪ 受影响用例 ∪ 主链路用例；未开启：与引入前相同 |
| 发布级 | `openlogos verify --release` | 产品整体可以交付吗 | 全部不带 `[manual]` 的 UT/ST，恒为全量 |

切片 checkpoint（§2.101）仍属提案级之内。三者逐层包含：切片 ⊂ 提案 ⊂ 发布。

### 2.109.2 配置

`logos/logos.config.json`：

```jsonc
"verify": {
  "layered": {
    "enabled": false,        // 缺省 false
    "tier": "full",          // 缺省 "full"；"full"（完整档）| "lite"（简易档，§2.118）
    "proposal_only": false,  // 缺省 false；只在 tier 为 "lite" 时生效（§2.118.3）
    "main_path_max": 50,     // 缺省 50，正整数
    "shared_paths": [        // 缺省如下；glob，语法同 modules[].paths（§2.96.1）；条目也可以是带覆盖声明的对象（§2.114.1）
      "**/package.json", "**/package-lock.json", "**/pnpm-lock.yaml", "**/yarn.lock",
      "**/Cargo.toml", "**/Cargo.lock", "**/go.mod", "**/go.sum",
      "**/pyproject.toml", "**/requirements*.txt"
    ]
  }
}
```

- 整个对象可省略，省略等价于缺省值。配置了 `shared_paths` 时以配置值**替换**缺省清单（可以写空数组）。
- `shared_paths` 标出共享文件。提案的改动命中它时**不扩大到全量**：条目带覆盖声明时并入声明的场景，否则给出警告（§2.114.2）。
- `logos/logos.config.json` 与 `logos/logos-project.yaml` 是共享验收配置，按字段判断（§2.96.3.1）：相关字段或未列出的字段有变化、或无法判断时给出警告，不扩大到全量；只有无关字段变化时不警告。这一判断不依赖 `shared_paths`（写空数组时照常生效）；项目在 `shared_paths` 中列出这两个文件之一时，该文件与其他共享路径同样处理（§2.114.4）。
- `tier` 决定提案级验收的档位（layered-lite-tier）：`full` 即本节及 §2.109.3～§2.109.10 的现行规则；`lite` 按 §2.118 改变扩大规则。`proposal_only` 为 `true` 且 `tier` 为 `lite` 时，提案集合只含本提案用例（§2.118.3）；`tier` 不是 `lite` 时该字段不生效，也不给出警告。两个字段经 `openlogos layered enable` 的参数写入（§2.113.6）。
- `layered` 不是对象、`enabled` 不是布尔、`tier` 不是 `"full"` / `"lite"`、`proposal_only` 不是布尔、`main_path_max` 不是正整数、`shared_paths` 不是数组时：非法项按缺省值处理，`warnings` 增加 `layered_config_invalid` 并指出字段；不因此改变门禁结论。`shared_paths` 是数组时逐项校验：不合法的条目单独处理并指出条目位置，不影响其他条目（§2.114.1）。
- 只有项目级配置。发布级验收不读取 `enabled`、`tier` 与 `proposal_only`。

### 2.109.3 主链路小节

主链路标记写在测试用例文档（`logos/resources/test/**/*-test-cases.md`）内的独立小节，**不写在用例表首格**（C05）。小节由一个标题行和其下的列表组成；例如在标题「主链路用例」之下写：

```markdown
- UT-S13-01 — verify 读取结果并给出门禁
- ST-S13-02
```

- **标题**：二级或三级标题，文本恰为 `主链路用例` 或 `Main Path Cases`（前后空白不计）。一个文档至多一个；出现多个属结构错误。
- **正文**：到下一个同级或更高级标题为止。只读取列表项（`-` 或 `*` 开头）；列表项以一个用例 ID 开头，ID 之后的文字是说明，不参与判定。小节内的其他文字忽略。
- **可列的用例**：本文档用例表中已定义、且首格不带 `[manual]` 的 UT/ST。
- **主链路集合 MP** = 全部测试用例文档主链路小节所列用例的并集。它属于规格，与分层开关无关；只有分层开启时才参与验收范围与门禁。
- **结构错误**（逐条记录，供 §2.109.10 与 change-lint 使用）：

  | 代码 | 情形 |
  |---|---|
  | `undefined_id` | 列表项的 ID 不在本文档的用例表中 |
  | `manual_case` | 所列用例首格带 `[manual]` |
  | `not_ut_st` | 所列 ID 是 SMOKE 或其他非 UT/ST 形态 |
  | `duplicate_id` | 同一 ID 在同一小节出现多次 |
  | `duplicate_section` | 同一文档有多个主链路小节 |
  | `item_without_id` | 列表项不以用例 ID 开头 |

- 既有读取方不受影响：小节在用例表之外，0.16.26 及更早的 CLI 与各项目的 reporter 都不把列表项当作用例定义。

### 2.109.4 提案的「受影响场景」段

`openlogos change` 的脚手架在「验收标准」之后生成「受影响场景」段（en：`Affected Scenarios`），内容为一个 fenced YAML：

```yaml
schema: openlogos/affected-scenarios@1
assessment: pending          # pending（脚手架占位）| assessed | unknown
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios: []                # 每项 { id: "S13", reason: "<为什么受波及>" }
```

- `assessment`：`assessed` 表示已逐个评估，`scenarios` 即结论（可以为空数组，表示除本提案自身触及的场景外没有其他受影响场景）；`unknown` 表示无法评估；`pending` 是未填写。
- `shared_change`：`true` 表示作者要求本次提案级验收执行全部用例。依赖的新增、升级或移除，以及构建、运行或测试配置的改动，不必因此写 `true`——这些文件由 verify 按改动文件处理（§2.114.5）。
- `scenarios[].id`：`S` 加数字的场景编号；`reason` 非空。同一编号不得重复。
- **场景存在**的判定：已合并资源中存在该编号的场景文档（`prd/3-technical-plan/2-scenario-implementation/*-SXX-*.md`）或测试用例文档（`test/*-SXX-test-cases.md`），或本提案的 delta 中有该编号的同类文件。
- 该段不进 canonical 必填章节（`PLAN_SECTION_REGISTRY` 不变）。段缺失不是错误——0.16.27 之前创建的提案没有它——verify 按「评估不可用」处理（§2.109.7）。
- 声明在「批准方案」时随方案一起由人审视。实现过程中发现影响面扩大时，更新该段。
- **声明的可用性**（verify 与 change-lint 同一判定）：

  | 状态 | 条件 |
  |---|---|
  | `usable` | 段在场、YAML 可解析、`schema` 正确、`assessment: assessed`、`shared_change` 为布尔、`scenarios` 每项合法且场景都存在 |
  | `missing` | 段不存在 |
  | `invalid` | YAML 缺失或损坏、字段缺失或类型不对、`assessment` 为 `pending` 或其他非法值、`reason` 为空、编号重复 |
  | `unknown` | 结构合法且 `assessment: unknown` |
  | `scenario_unknown` | 结构合法但有不存在的场景编号 |

  不论状态如何，下面两项只要能读出就独立采信（只扩大不缩小）：
  - **共享标志**：YAML 可解析且 `shared_change` 是布尔值 `true` 时，视为作者要求全量——即使 `assessment` 是 `unknown`、`pending`，或 `scenarios` 有错。
  - **已识别场景**：`scenarios` 中结构合法（`id` 是场景编号形态、`reason` 非空）且场景存在的项。状态为 `scenario_unknown`、`unknown` 或 `invalid` 时，这些项仍然计入受影响场景。

### 2.109.5 受影响场景与受影响用例

- **场景与用例文档的对应**：测试用例文档 `<module>-SXX-test-cases.md` 属于场景 SXX（场景编号全局唯一）。文件名中没有场景编号的测试用例文档不属于任何场景。
- **受影响场景集合 AS** = 声明中的已识别场景（来源 `declared`；声明 `usable` 时即全部 `scenarios`，§2.109.4）∪ 本提案 delta 触及的场景（来源 `delta`）。
  - delta 触及分两类文件判断，提案已合并时仍以 `deltas/` 下的文件为起点：
    - **场景文档**：提案目录 `deltas/prd/3-technical-plan/2-scenario-implementation/` 下文件名含 `-SXX-` 的文件，SXX 即被触及。只看文件名，不看内容。
    - **测试用例文档**：提案目录 `deltas/test/` 下的 `<module>-SXX-test-cases.md`，只有这份文档的用例有变化时 SXX 才被触及，判断方法见下面「测试用例文档的用例变化」。
  - 同一场景既有场景文档 delta、又有没改用例的测试用例文档 delta 时，因场景文档而被触及。
  - 同一场景两种来源（`declared`、`delta`）都有时，两种都记录。
- **测试用例文档的用例变化**（fix-delta-touched-by-case-change）：
  1. **前提**：活跃提案已有 `SPEC_MERGED`，且测试变更集有效（§2.106.6 的三态取 `valid`）。提案未合并、或测试变更集无效时，`deltas/test/` 下每一份 `<module>-SXX-test-cases.md` 都按文件名记为触及。这是范围计算内部的回退，命令对外的响应沿用既有出口、优先级不变：
     - 变更集无效、提案不是多切片提案：门禁以 `test_change_set_invalid` 判 FAIL（§2.106.6、§2.106.7），输出的 `layers.affected.scenarios` 中可见按文件名并入的场景（本轮没有结果账本或没有用例定义时，既有的早退出口不输出 `layers`，同样不变）；
     - 变更集无效、提案是多切片提案：仍由切片清单暂停出口先行返回（`test-slice-manifest-invalid`、`human_action_required: true`、退出码 2），输出中没有 `gate` 与 `layers`，零推进；本节不改变这一提前返回。
  2. **逐份文档判断**：对每一份文档，取它在合并基线（`SPEC_MERGED.merge_baseline`，§2.69.2）中对应目标的合并前内容，与工作区当前内容比较；比较使用构建测试变更集的同一套用例行比较（§2.69.1），输入只有这一份文档。结果中有任何一条新增、修改或删除，即这份文档的用例有变化。
     - 合并基线记录该目标首次被本提案触及时为新建（`CREATE`）的，合并前内容为空，文档中定义的每条用例都算新增。
  3. **不使用的依据**：整个提案汇总的 `changed_test_ids` / `removed_test_ids`；用例编号中的场景号；编号当前定义在哪份文档。原因：
     - 用例编号可以不含场景号（如 `UT-JSON-09`），删除后从编号看不出原属哪份文档；
     - 把一条用例从文档 A 原样移到文档 B 时，汇总结果只把它记为修改，不记为删除，按编号现在的位置只能归到 B。
     逐份比较下，这两种情形都是「A 少了一条」，A 所属场景被触及；移动时 B 多了一条，B 所属场景同样被触及。
  4. **各份文档互不影响**：一份文档的用例有变化，不会让同一提案中其他没有用例变化的文档也被触及。
  5. **无法判断时按文件名触及**（只对这一份文档，其他文档照常判断）：
     - `SPEC_MERGED` 中没有合法的合并基线（合并基线引入之前的 CLI 合并的提案）；
     - 合并基线中找不到这份文档对应的目标；
     - 合并前内容读不回，或读回内容的 sha256 与基线记录不一致；
     - 工作区当前文件不存在，或其 sha256 与基线记录的合并后 sha256 不一致；
     - 比较过程报错（如文档中有重复 ID、表格列数无法判定）。
  6. 不为「有 delta 文件但未被触及」的场景输出任何字段、原因代码或提示；`layers.affected.scenarios` 的结构与来源取值不变。
  7. **「未被触及」只决定场景有没有 `delta` 来源，不决定它的用例是否执行**。未被触及的场景，其用例仍可能因为其他规则进入验收集合：场景被声明；用例属于本提案用例或主链路用例；触发了扩大规则（§2.109.7）——例如声明 `shared_change: true` 时集合扩大到全量，未被触及场景的全部自动化用例照常执行。「该场景其余用例不在集合内」只在声明可用、没有任何扩大、且这些用例不属于其他层时成立。
- **与声明、主链路层的关系**：
  - 声明中的场景照常计入（来源 `declared`），与 delta 改没改用例无关。只改测试用例文档的非用例内容、又希望回归整个场景时，在「受影响场景」段声明它。
  - 新列入「主链路用例」小节的用例属于主链路层（§2.109.6），每次提案级验收都执行；只改主链路小节的提案，新列入的用例仍然被验收。主链路小节写错或超限仍按 §2.109.10 在执行预跑命令之前判 FAIL。
- **受影响用例 A** = AS 中每个场景的测试用例文档里全部首格不带 `[manual]` 的 UT/ST。场景没有测试用例文档时贡献为空。
- **`openlogos change-lint` 不随之变化**：判断「声明引用的场景是否存在」（§2.109.4）时，提案 `deltas/` 下出现过该场景的场景文档或测试用例文档即算存在，仍只看文件名。

### 2.109.6 提案级验收集合

分层开启、存在活跃提案、且未扩大到全量时：

**P = C ∪ A ∪ MP**

- **C（本提案用例）**：经校验的 `SPEC_MERGED.test_change_set` 中的 UT/ST（§2.106.6 的同一读取结果）。提案尚未合并时为空集；变更集无效时照旧由 `test_change_set_invalid` 处理。
- **A（受影响用例）**：§2.109.5；评估不可用时按 §2.109.7 第 2 级取值。
- **MP（主链路用例）**：§2.109.3。
- 三层有重叠时去重；P 按用例 ID 字典序使用。
- **提案集合 P 与本次执行集合 E 是两个集合**：
  - final 验收：E = P。
  - 切片 checkpoint：E = 本次 checkpoint 的 eligible（§2.109.9），它是 P 的子集，不含尚未轮到的本提案用例（pending）。
- E 是本次 verify 的「已定义」集合：注入测试入口的清单、统计、未覆盖、失败复跑的复跑集合（§2.108.4）都以 E 为准。P 之外的已定义用例不计未覆盖；P 之内、E 之外的用例（checkpoint 的 pending）按既有 checkpoint 规则处理（§2.109.8）。

### 2.109.7 扩大规则

只扩大，不缩小。按下表判断；命中的原因全部记录。扩大不是失败，不改变门禁结论。

| 级 | 扩大到 | 条件 | 原因代码 |
|---|---|---|---|
| 1 | 全量 | 没有活跃提案 | `no_active_change` |
| 1 | 全量 | 声明的共享标志为真（§2.109.4；不要求声明 `usable`） | `shared_change_declared` |

- **提案缺陷不扩大，判失败**（layered-decl-fail-and-flow-timeline，§2.120）：提案起点不可用（不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达、差异计算失败，§2.96.6 的同一判定）与声明不可用（`missing`、`invalid`、`unknown`、`scenario_unknown`）不再扩大，分别以 `layered_base_ref_unavailable`、`layered_declaration_unusable` 在执行预跑命令之前判 FAIL（§2.109.10）。共享标志为真时按上表扩大到全量，不判这两种失败。完整档与简易档相同。
- **不再产生的原因代码**：`base_ref_unavailable`、`declaration_missing`、`declaration_invalid`、`assessment_unknown`、`scenario_unknown`、`module_scope_unavailable`（0.16.39 起），以及 `shared_path_changed`（shared-path-declared-coverage 起）。JSON schema 的枚举保留这些取值，供读取历史记录。
- **不再扩大的情形**（shared-path-declared-coverage）：改动文件命中 `shared_paths`、两份共享验收配置文件的相关字段变化，都不扩大；按 §2.114.2、§2.114.4 并入覆盖场景或给出警告。
- **全量**：验收集合为全部不带 `[manual]` 的 UT/ST，与分层未开启时相同。`layers.expansion.level` 为 `"full"`。
- **没有按模块一级**：原第 2 级（声明不可用时扩大到按模块，§2.114.6 的分层口径模块范围）已删除，`layers.expansion.level` 不再出现 `"module"`。
- 都未命中时 `level` 为 `"none"`，P 按 §2.109.6。

### 2.109.8 执行与核对

- **收窄通道**：`level` 为 `"none"` 或 `"module"` 时，verify 在执行预跑命令前注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`=E（JSON 数组，字典序；final 时即 P，checkpoint 时为当前 eligible），执行结束后恢复。变量格式与切片 checkpoint 的既有约定相同，不新增变量。提案级 final 验收不注入 `OPENLOGOS_VERIFY_SLICE_SCOPE`；checkpoint 照旧注入。`level` 为 `"full"` 时的注入行为与引入前相同。
- **测试入口的义务**：收到 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 时按清单选择要执行的测试文件。verify 无法强制这一点：测试入口照旧执行全量时门禁仍然正确，只是不省时。项目开启分层的前置条件是其测试入口按清单选文件，且不以 `OPENLOGOS_VERIFY_SLICE_SCOPE` 为条件。
- **集合外的结果**：
  - 属于已定义用例但**不在 P 内**的结果行：不采信、不计入统计、不判 `result_outside_eligible_scope`，只计数为 `layers.outside_result_count`。该计数大于 0 时 `warnings` 增加 `layered_runner_not_narrowed`。这个警告只能发现「执行并上报了集合外用例」的测试入口；执行了集合外文件但过滤了上报的测试入口，verify 无从得知。
  - 切片 checkpoint 中**在 P 内但不在 E 内**的结果行（即 pending 用例被提前上报）：既有的 checkpoint 越界判定不变，计入 `outside_eligible_result_ids` 并判 `result_outside_eligible_scope`。pending 用例没有结果是正常的，不计未覆盖。
  - **`owned` 范围的 checkpoint 完全沿用既有越界规则**：上面第一条「P 之外只计数」只适用于 final 验收与 `baseline` 范围的 checkpoint。`owned` 范围下，E 之外的任何已定义用例的结果行——无论在不在 P 内——都计入 `outside_eligible_result_ids` 并判 `result_outside_eligible_scope`，`layers.outside_result_count` 恒为 0，不给出 `layered_runner_not_narrowed`。
  - 未定义的 ID 照旧按账本一致性判定。
  - **结果行与命令退出状态是两份证据**：忽略集合外的结果行不改变命令组的状态。测试入口因集合外用例失败而非零退出时，没有集合内的失败可供复跑改判（§2.108.7），门禁照旧为 `pre_run_failed`。
- **启用了按模块限定范围（§2.96）时的命令组**：
  - `level` 为 `"none"`：执行「P 中用例所属模块」的命令组；P 中有不带已登记模块前缀的用例文档中的用例时，执行全部模块的命令组。
  - `level` 为 `"module"`：执行 §2.96 范围 M 的命令组，加上 MP 与 AS 中用例所属模块的命令组。
  - `level` 为 `"full"`：与 §2.96 回落全量时相同。
  - 每条命令仍注入 `OPENLOGOS_VERIFY_MODULES`；`data.scope` 照旧输出 §2.96 的计算结果。
- **先定命令组，再做环境预检**：主链路小节、声明、P、扩大级别与本次要执行的命令组，都在环境预检之前以只读方式算出。环境预检（§2.106.4）与执行使用**同一组**命令组及其服务的模块：分层因主链路或已识别场景多带出的模块，其环境要求同样被预检；最终不执行的模块不参与预检。门禁原因优先级不变（环境预检类原因仍排在最前）。
- **失败复跑（§2.108）**：复跑集合与 E 求交；其余规则不变。

### 2.109.9 切片 checkpoint

分层开启时：

- `verify_scope` 为 `owned`：不变（已确认切片与本片的 owned 用例）；集合、注入与越界判定都与分层未开启时相同（§2.109.8）。
- `verify_scope` 为 `baseline`：eligible =（基线部分）∪ 已确认切片的 owned ∪ 本片的 owned，其中**基线部分**由「全部非本提案用例」改为「(A ∪ MP) 去掉尚未轮到的本提案用例（pending）」。扩大到全量时基线部分与引入前相同；扩大到按模块时 A 取 §2.109.7 第 2 级算出的值——即「模块范围内用例 ∪ 已识别场景与 delta 触及场景的用例」，模块范围之外的已识别场景同样保留在基线部分。
- 冻结在切片清单中的 `verify_scope` 取值与判定规则（§2.101）不变；`OPENLOGOS_VERIFY_SLICE_SCOPE` 的取值不变。
- final verify 即提案级验收，执行集合 E 等于 P。
- checkpoint 的执行集合 E 即上面的 eligible：注入、已定义集合、复跑都取它；`layers.total` 仍输出提案集合 P，`layers.execution` 输出 E。pending 用例的越界判定不变（§2.109.8）。
- 三层集合只在一处计算，verify 与切片状态派生共用。

### 2.109.10 主链路约束与门禁原因

只在分层开启的提案级验收中进入门禁；分层未开启时只由 change-lint 以警告给出。

1. **执行预跑命令之前**：主链路小节、声明与提案起点在环境预检之前读取（§2.109.8）；环境预检（§2.106.5）通过之后、执行任何预跑命令之前判定：
   - 提案起点不可用，且声明的共享标志不为真 → `layered_base_ref_unavailable`（layered-decl-fail-and-flow-timeline，§2.120.2）；
   - 声明不可用（`missing`、`invalid`、`unknown`、`scenario_unknown`），且共享标志不为真 → `layered_declaration_unusable`（§2.120.1）；
   - 主链路小节有结构错误 → `main_path_invalid`；
   - MP 的大小超过 `main_path_max` → `main_path_over_limit`；
   - 未扩大到全量，且提案集合 P 为空 → `layered_set_empty`（layered-lite-tier，§2.118.4；完整档与简易档都适用）。

   命中任一即判 FAIL：不执行预跑命令、不读取结果文件，验收历史 `result_source` 为 `"none"`，验收报告写明原因：起点不可用时写明起点原因与处理办法；声明不可用时写明声明状态与具体问题；主链路时逐条列出结构错误或上限与实际数量；集合为空时写明三层各自为空的情况与补救办法。多项同时命中时按 `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` 取第一个。简易档且只跑本提案用例（§2.118.3）时不判定主链路两项。此时若已合并提案的测试变更集无效，`gate.reason` 取 `test_change_set_invalid`，其余问题仍在 `layers` 中列出。
2. **不得偶发（执行之后）**：MP 中的用例被 §2.108 判为偶发（首跑失败、复跑通过）时，不按偶发放行：门禁 FAIL，原因 `main_path_flaky`。该用例仍列在 `flaky_cases` 中，并列入 `layers.main_path.flaky_ids`；不写 `VERIFY_PASS`。报告提示：修复该用例，或把它移出主链路。
3. **原因优先级**（分层开启的提案级验收；其余取值的相对顺序不变）：

   环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` → `main_path_flaky` → 预跑失败一支（`failed_cases` / `case_tier_mismatch` / `pre_run_failed`）→ `result_ledger_inconsistent` → `failed_cases` → `case_tier_mismatch` → `incomplete_coverage`。

发布级验收不检查主链路约束，也不判这两种提案缺陷。

### 2.109.11 发布级验收

`openlogos verify --release [--format json]`

- **前置条件**（按顺序检查；不满足即以错误信封拒绝，退出码 2，不获取运行锁、不执行任何命令、不写历史、不产生发布级结论）：

  | 顺序 | 条件 | 错误码 |
  |---|---|---|
  | 1 | 项目是 git 仓库，且 HEAD 可解析为提交 | `RELEASE_VERIFY_NOT_GIT` |
  | 2 | 工作区干净：`git status --porcelain` 中，除 lifecycle 路径（`spec/change-impact.md` 的 `lifecycle` 类）之外没有任何条目（含未跟踪文件） | `RELEASE_VERIFY_DIRTY`（`details.paths` 列出至多 20 条） |
  | 3 | 配置了可执行的测试命令（`pre_run_command`、两阶段命令，或任一模块命令组） | `RELEASE_VERIFY_NO_COMMAND` |

  发布级不支持只读取既有结果：没有命令时拒绝，磁盘上已有的结果文件不能充当证据。
- **提交身份在执行前固定**：前置条件通过后、执行任何命令（含环境预检的检查命令）之前，解析当前 HEAD 的完整提交号 R。发布级报告、JSON、验收历史共用 R，不在收尾时重新读取 HEAD。
- **执行范围**：全部首格不带 `[manual]` 的 UT/ST。不读取 `verify.layered.enabled`；不计算模块范围（命令组选择等同 `--all`，§2.96.5）；不进入切片模式；不注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 与 `OPENLOGOS_VERIFY_SLICE_SCOPE`，并清除父进程中的同名变量。有没有活跃提案结论相同。
- **沿用**：环境预检（§2.106.4～§2.106.5，取项目级与全部模块的要求）、沙箱（§2.91）、结果路径运行锁（§2.104.6）、失败复跑与偶发判定（§2.108）。
- **跳过一律严格判定**：发布级的严格判定集合（§2.106.6）是全部不带 `[manual]` 的 UT/ST，不依赖活跃提案与测试变更集。集合内的 skip：
  - 平台跳过（`reason_code: "platform-unavailable"` 且 `detail` 非空）→ 允许，列入 `platform_skipped_cases` 与发布级报告；
  - 其余 skip（没有原因，或原因不是平台跳过）→ `case_tier_mismatch`，门禁 FAIL。

  发布级不存在「未分类跳过只警告」的情形：没有说明平台原因的 skip 不能构成有效的发布级通过。
- **不触碰**：提案目录中的任何标记与账本（`VERIFY_PASS`、`VERIFY_FAIL`、`DEPLOY_DONE`、`SMOKE_PASS`、`SLICE_CHECKPOINTS.jsonl`、`LOOP_ITERS`）、共用验收报告 `acceptance-report.md`、模块验收报告、提案完整记录目录。smoke 覆盖预检不执行。结果文件 `result_path` 照常被本次全量结果覆盖。
- **收尾复核**：最终门禁之前再次读取 HEAD 与工作区状态。HEAD 不等于 R，或工作区已不干净 → 门禁 FAIL，原因 `release_commit_changed`（优先于其他原因）；历史记录的提交号仍是 R。
- **门禁**：除 `release_commit_changed` 外，判据与原因优先级同引入前的全量 verify。退出码与 `gate.result` 一致。

### 2.109.12 发布级结论的查询

`openlogos verify --release --check [--commit <sha>] [--format json]`

- 只读：不执行命令、不获取运行锁、不写任何文件；不要求工作区干净。
- **目标提交**：`--commit` 给出时解析为完整提交号（可以是缩写；解析失败报 `RELEASE_CHECK_COMMIT_INVALID`，退出码 2）；缺省为当前 HEAD（不是 git 仓库时报 `RELEASE_VERIFY_NOT_GIT`）。
- **当前平台**：`<process.platform>-<process.arch>`，例如 `darwin-arm64`。
- **有结论的发布级运行**：验收历史中 `kind=verify`、`level=release`、`outcome=completed`、`result_source=executed` 的记录。环境预检类原因判 FAIL 的运行（`result_source=none`）不是结论：它不推翻此前的结论，也不算通过。
- **判定**：在「目标提交 + 当前平台」下取最近一次有结论的发布级运行（按 `started_at`，同刻按 `run_id`）：

  | 情形 | `valid` | `reason` | 退出码 |
  |---|---|---|---|
  | 该运行 `gate.result` 为 PASS | true | null | 0 |
  | 该运行 `gate.result` 为 FAIL | false | `latest_failed` | 1 |
  | 该提交在当前平台没有结论，但在其他平台有 | false | `other_platform_only` | 1 |
  | 该提交没有任何结论，但其他提交有 | false | `other_commit_only` | 1 |
  | 没有任何有结论的发布级运行 | false | `no_conclusive_run` | 1 |

- 提交变了即作废：结论只对记录中的提交号有效。同一提交先 PASS 后 FAIL 判无效，先 FAIL 后 PASS 判有效。
- 多个平台是否都有有效结论，由调用方按 `platform` 自行聚合（`history list --level release --commit <sha>`）。

### 2.109.13 报告与文本输出

- **提案级报告**（`logos/resources/verify/acceptance-report.md`）：
  - 分层未开启：字节与引入前相同。
  - 分层开启：Summary 增加一行「级别 / Level」，取值「提案级（分层）/ proposal (layered)」；新增小节「验收范围 / Verification Scope」，列出本提案用例数、受影响场景清单（含来源）与受影响用例数、主链路用例数、合计、扩大级别与原因、集合外结果行数；并注明「提案级通过不等于可以发布；发布前须有该提交的发布级全量结论」。
  - 主链路约束判 FAIL 时，写明原因与明细；在执行前判 FAIL 的，计数显示「未执行」。
- **发布级报告**（`logos/resources/verify/release/acceptance-report.md`）：独立文件，每次发布级运行覆盖。Summary 含「级别 / Level：发布级（全量）/ release (full)」、提交号 R、平台；其余小节同全量 verify 的报告。`release_commit_changed` 时写明收尾时的 HEAD 与工作区状态。
  - 该路径放在独立子目录，不与模块验收报告 `<module>-acceptance-report.md` 同形（模块名可以合法地叫 `release`）。它纳入报告保留路径集合：`result_path`、阶段结果路径或 smoke 路径配置落在其上时，按既有保留路径规则改写并提示；沙箱写入白名单包含它。
- **文本模式**：门禁结论行带级别；提案级（分层）通过时追加一行「提案级通过不等于可以发布」；发布级输出提交号与平台。
- 报告不写命令输出（EX-9.5 不变）。

### 2.109.14 JSON 与验收历史

字段定义见 `spec/cli-json-output.md`「verify 分层验收与发布级验收（layered-verification）」。

- `data.level`：`"proposal"` | `"release"`，0.16.27 起恒输出。
- `data.layers`：只在分层开启的提案级验收输出，含三层各自的计数与 ID、受影响场景及来源、声明状态、扩大级别与原因、主链路上限与问题、集合外结果行数。
- `data.release`：只在发布级验收输出，含 `commit`、`platform`、收尾复核结果。
- `gate.reason` 新增 `main_path_invalid`、`main_path_over_limit`、`main_path_flaky`、`release_commit_changed`。
- `warnings` 新增 `layered_runner_not_narrowed`、`layered_config_invalid`。
- 验收历史中央索引新增可选字段 `level`、`platform`（§2.104.3）。发布级记录的 `proposal` 为 null、`raw_location` 为 `"none"`、`verify_mode` 与 `module_scope` 为 null、`commit.head` 为 R、`commit.dirty` 为 false。
- `openlogos history list` 新增筛选 `--level proposal|release` 与 `--commit <sha>`（前缀匹配 `commit.head`）。

### 2.109.15 兼容性与已知限制

- 分层未开启、且不使用 `--release` 的项目：验收范围、门禁、报告、退出码与 0.16.26 相同；JSON 只多出 `level: "proposal"`，历史记录只多出 `level`、`platform`。
- 主链路小节与受影响场景段对旧版 CLI 是普通文本，不影响其行为。
- 0.16.27 之前创建的提案没有「受影响场景」段：分层开启时按 `declaration_missing` 扩大，不报错。
- **0.16.29 起的行为变化**（fix-delta-touched-by-case-change）：分层开启的项目上，已合并提案的测试用例文档 delta 没有改动任何用例时，对应场景不再因 delta 计入受影响场景，提案级验收集合相应变小。以下情形与 0.16.28 相同：场景文档的 delta；提案声明的场景；提案未合并；测试变更集无效；没有合并基线或无法逐份文档判断。JSON 字段、来源取值与原因代码没有变化。
- **已知限制**：声明的受影响场景是写提案时的评估。实现过程中改到声明之外的场景，verify 无法从代码差异发现（仓库中没有代码文件到场景的对应关系，C01）。缓解：delta 触及的场景自动并入；共享改动扩大到全量；发布级全量兜底。
- **已知限制**：只改测试用例文档中不属于任何用例的内容（主链路小节、覆盖说明、追溯表）时，该场景不会自动并入。认为需要回归整个场景时由提案声明；发布级全量兜底。
- **省时取决于测试入口**（§2.109.8）。本仓的 vitest 入口按 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 过滤用例；RunLogos 的测试入口需要配套适配，属 RunLogos 的需求。

### 2.109.16 实现映射与追溯

| 能力 | 位置 |
|---|---|
| 配置 `verify.layered` | `cli/src/lib/verify-config.ts`、`spec/logos.config.schema.json` |
| 主链路小节读取与结构错误 | 新模块（供 verify 与 change-lint 共用） |
| 受影响场景声明读取与可用性 | 新模块（供 verify 与 change-lint 共用） |
| 三层集合与扩大规则 | 新模块（供 verify 与切片状态派生共用）；复用 `cli/src/lib/verify-scope.ts` |
| 提案级执行、门禁、报告 | `cli/src/commands/verify.ts` |
| 切片 checkpoint 的基线部分 | `cli/src/lib/test-slice-manifest.ts` |
| 发布级验收与查询 | `cli/src/commands/verify.ts`、`cli/src/index.ts`（参数） |
| 历史字段与筛选 | `cli/src/lib/verification-history.ts`、`cli/src/commands/history.ts` |
| 提案脚手架 | `cli/src/commands/change.ts` |
| change-lint 检查 | `cli/src/lib/change-lint.ts` |
| 发布级报告保留路径 | `cli/src/lib/module-phase-report.ts` |

追溯：AC-VERIFY-TIER-01～22；场景 S13、S09、S35、S32 的本提案新增小节；测试 UT-S13-217 起、ST-S13-48 起、UT-S09-504 起、UT-S35-231 起、UT-S32-118 起；安装态 smoke SMOKE-core-352 起。

## 2.110 切片规划的目标提案与模块（verify-scope-fields-and-slice-module）

> 来源变更：verify-scope-fields-and-slice-module（openlogos #7；proposal-r1 F2 处置）。`spec/test-slice-manifest.md` 规定切片清单的 `change` 与 `module` 对应活跃 guard；合并时写入 `SPEC_MERGED.test_change_set` 的模块、verify 读取切片状态时比对的模块都取自 guard。0.16.27 及之前，`openlogos slice plan` 在读取测试变更集、校验清单、写出清单三处把模块写死为 `core`，提案登记在其他模块时写出的清单被 verify 判 `test-slice-manifest-invalid`。

### 2.110.1 目标提案必须是活跃提案

`openlogos slice plan` 在读取输入、暂存 `tasks.md` 与切片清单**之前**确定目标提案：

| 调用 | guard | 结果 |
|---|---|---|
| 不传 `--slug` | 有 `activeChange` | 目标为 `activeChange`（行为不变） |
| 不传 `--slug` | 没有 guard 或没有 `activeChange` | `SLICE_PLAN_NO_ACTIVE_CHANGE`（行为不变） |
| `--slug X` | `activeChange` 等于 `X` | 目标为 `X` |
| `--slug X` | `activeChange` 不等于 `X`，或没有 guard、guard 无法解析 | `SLICE_PLAN_NO_ACTIVE_CHANGE`，message 写明 `X` 不是活跃提案并给出当前活跃提案（没有时写明没有） |

拒绝时退出码 1，`--format json` 时 stderr 输出错误信封；目标提案的 `tasks.md` 与 `TEST_SLICE_MANIFEST.json` 保持原内容（逐字节不变），不留临时文件。提案目录不存在、缺 `tasks.md` 的既有拒绝不变。

不为非活跃提案另找模块来源（例如读取 `proposal.md` 的 `> module:` 头）：清单随后要被 verify 以活跃 guard 比对，为非活跃提案写出的清单不会被采信。

### 2.110.2 模块解析一次，三处共用

目标确认后解析模块。**提案模块取值规则**只有一份，即合并时写入测试变更集所用的规则（`moduleFromGuard`，`cli/src/lib/merge-direct.ts`）：

- guard 指向该提案且 `module` 去掉首尾空白后非空 → 取去掉首尾空白后的值；
- guard 指向该提案但没有 `module` 字段，或其值为空白（旧版 CLI 创建的提案）→ `core`。

这一个值用于：

1. 读取并校验 `SPEC_MERGED.test_change_set`（期望的 `module`）；
2. 校验暂存的切片清单（期望的 `module`）；
3. 写出切片清单的 `module` 字段。

三处不得各自取值。提案登记在 `core` 时，写出的 `tasks.md` 与清单与 0.16.27 相同（清单的 `generated_at` 除外）。

**读取侧使用同一取值规则**（delta-r1 F2）。verify 中以下三处此前直接使用 guard 的原始 `module` 字符串，改为同一规则取值，使写入与读取对同一个 guard 得到同一个模块：

- 切片状态派生比对切片清单 `module` 时的期望值（`cli/src/commands/verify.ts`）；
- 读取本提案变更用例时比对测试变更集 `module` 的期望值（`cli/src/lib/verify-scope.ts` 的 `readChangedTestIdsForScope`）；
- 门禁读取「严格跳过」所依据的本提案变更用例时比对测试变更集 `module` 的期望值（`cli/src/lib/verify-skip-classification.ts` 的 `readStrictSkipSet`，delta-r2 F2）。该处单独读取 guard，不修正时清单与 pending 都已正确，门禁仍会以 `test_change_set_invalid` 判 FAIL。

规则按条件表述，不以上面的清单为限：`openlogos verify` 一次运行中，凡是以活跃提案的模块作为期望值去读取切片清单或测试变更集的位置，都必须经同一个取值函数（`moduleFromGuard`）得到该值，不得直接使用 guard 文件中的原始字符串。实现时以全仓检索 `readTestChangeSet`、`deriveSliceVerificationState` 的调用点为准逐个核对；`change-lint`、`status`、`next` 等以 `proposal.md` 头或 `logos-project.yaml` 的模块 id 为期望值的调用点不在此列。

否则 guard 的 `module` 带首尾空白时，`slice plan` 写出去掉空白的值，verify 却拿带空白的原值严格比较，清单在 `$.module` 被拒。guard 的 `module` 不带空白时，读取侧的行为与引入前相同。

### 2.110.3 兼容性与追溯

- 不新增错误码、参数与 JSON 字段；`SLICE_PLAN_NO_ACTIVE_CHANGE` 的触发条件增加一种（§2.78.3）。
- 此前以 `--slug` 为非活跃提案规划切片的调用改为失败。那种调用写出的清单本来就不被 verify 采信。
- 实现映射：`cli/src/commands/slice.ts`（写入侧）、`cli/src/commands/verify.ts`、`cli/src/lib/verify-scope.ts` 与 `cli/src/lib/verify-skip-classification.ts`（读取侧的模块取值）。追溯：需求 AC-VERIFY-FIELD-08～10；场景 `core-S32-slice-planning.md`「S32 切片规划的目标提案与模块」；测试 UT-S32-126～134；`spec/test-slice-manifest.md`、`spec/cli-json-output.md`。

## 2.111 验收期间的 git 调用只读本地（verify-git-local-only）

> 来源变更：verify-git-local-only（Team 需求池 openlogos #8；决策 C01、C02）。对应需求「S13 验收期间的 git 调用只读本地验收补充」AC-VERIFY-LOCAL-01～09。本节不新增原因代码、JSON 字段与配置项。

### 2.111.1 适用范围与调用方边界

- **适用**：`openlogos verify` 自己启动的 git 子进程，提案级、发布级（`--release`）与发布查询（`--release --check`）都在内：
  - 判断项目是否 git 仓库；
  - 检查提案起点提交是否存在（§2.96.6）；
  - 收集改动文件：差异计算与列出未跟踪文件（§2.96.3）；
  - 读取提案起点中的共享验收配置文件内容（§2.96.3.1）；
  - 读取合并基线记录的合并前内容，及为此枚举本地对象（§2.109.5）；
  - 发布级验收与发布查询中的全部 git 调用，含解析 `--commit` 指定的提交（§2.109.11、§2.109.12）；
  - 提案级验收为验收历史读取提交号与工作区状态（§2.104.3）。发布级验收不在写历史时重新读取，见 §2.111.5。
- **不适用**：
  - 测试命令（`verify.pre_run_command` 等）自己执行的 git；
  - `openlogos smoke`、merge、deploy、branch sync 及其他命令的 git 调用；
  - `openlogos smoke` 写历史记录时读取提交号与工作区状态的调用——它与 verify 共用同一个读取函数，该函数及其时限不变（§2.111.5）。

### 2.111.2 三项约束

适用范围内的每一个 git 子进程都同时满足：

1. **不连接远端、不取回对象**：把传输协议白名单置空（环境变量 `GIT_ALLOW_PROTOCOL` 为空串），并设置禁用按需取回的开关（`GIT_NO_LAZY_FETCH=1`）。
   - 识别该开关的 Git（2.45 起）：缺对象时直接以读不到对象失败，不启动取回。
   - 不识别该开关的 Git：可能启动一个 fetch 子进程，但在建立传输之前即被白名单拒绝。
   - 仓库或用户配置中放行某种协议（如 `protocol.file.allow=always`）不改变上述结果：环境变量给出的白名单优先。
2. **不弹出凭据或终端提示**：`GIT_TERMINAL_PROMPT=0`。
3. **有时限**：每次调用单独计时，超过即终止该子进程并按该调用失败处理。
   - 没有既有时限的调用，缺省 60 秒；
   - 已有时限的调用保留原值：发布级验收与发布查询的 git 调用 60 秒；为验收历史读取提交号 10 秒、读取工作区状态 30 秒。
   - 「终止」指子进程确实退出：调用返回时该子进程已不存在，不遗留仍在等待的 git 进程。
   - 时限没有用户配置项。执行入口保留一个仅供测试使用的时限覆盖，用于在不等待 60 秒的情况下验证真实的超时终止。

三项约束通过一个共用的执行入口实现，适用范围内的调用都经它执行；`affected-scenarios.ts` 读取合并前内容时自行设置开关的写法改为调用这个入口，行为不变（§2.109.5，含不识别该开关的 Git 上按本地对象清单逐个判断）。

### 2.111.3 可观测结果的口径

「不连接远端」以下面两条为准，二者都必须成立：

- 没有与任何远端建立传输（远端一侧没有收到请求）；
- 本地对象库没有新增对象（松散对象与 pack 都没有新增）。

「是否出现过 fetch 子进程」不是判据：不识别 `GIT_NO_LAZY_FETCH` 的 Git 上，缺对象时会出现一个被启动又被拒绝的 fetch 子进程，这符合本节的约束。测试对这两类观测分开断言。

### 2.111.4 调用失败后的结果

缺的对象不同、调用方不同，落入的既有结果不同；本节不改变任何一种。（shared-path-declared-coverage 修改了第三行「分层验收」一列：只读不到共享验收配置在提案起点的内容时不再扩大到全量。）

| 失败的调用 | 失败方式 | 按模块限定范围（§2.96） | 分层验收（§2.109.7） |
|---|---|---|---|
| 检查提案起点提交 | 提交对象本地不存在；或调用超过时限 | 回落全量，`base_ref_unreachable`；不再执行差异计算 | 扩大到全量，`base_ref_unavailable` |
| 收集改动文件（差异计算、列出未跟踪文件） | 起点提交在，但读不到所需的文件内容；或调用超过时限；或其他失败 | 回落全量，`diff_failed` | 扩大到全量，`base_ref_unavailable` |
| 读取提案起点中的共享验收配置文件内容 | 读不到内容；或调用超过时限 | 按整文件变化处理（§2.96.3.1「无法判断」），回落全量，`shared_config_changed` | 不扩大。此时改动文件集合已经取得，该文件按「无法判断」记为没有覆盖（`layers.shared_paths.uncovered`，`kind` 为 `verify_config`，说明为 `<文件>（提案起点中的内容读取失败）`），给出未验证警告（§2.114.4）。该文件被 `shared_paths` 列出时不做这次读取 |
| 读取合并前内容 | 本地读不到；或调用超过时限 | —— | 该测试用例文档按文件名记为 delta 触及（§2.109.5） |

- **超时按失败的那一次调用归类**：原因代码与该调用其他失败方式相同。起点提交实际存在、但检查它的调用先超时时，原因是 `base_ref_unreachable`，不是 `diff_failed`。
- **发布查询**（`openlogos verify --release --check --commit <sha>`）：`--commit` 指定的提交本地解析不出（含本地不存在该提交对象、调用超过时限）时，照旧以 `RELEASE_CHECK_COMMIT_INVALID` 拒绝，退出码 2。该入口只查询既有结论，不回落、不执行任何用例。
- **发布级验收**（`openlogos verify --release`）本来就执行全量，没有「回落」；其 git 调用失败时的拒绝与结论按 §2.109.11 既有规则。
- **说明文字**：
  - 因本地缺少对象而失败时，`detail` 在既有文字之后写明「本地缺少对象，验收不从远端取回」；
  - 因超过时限而失败时，`detail` 写明超时与时限秒数；
  - 原因代码不变。读取提案起点配置内容失败时沿用 §2.96.3.1 既有的 `<路径>（提案起点中的内容读取失败）`。
- **门禁**：回落或扩大只改变验收集合，本身不直接置 FAIL，也不保证 PASS。门禁按最终集合与既有的门禁规则判定，原因优先级不变（§2.106.7、§2.109.10）。
  - 其他门禁条件都满足、没有优先级更高的原因时：全部通过则 PASS；原本不在集合内、因扩大而执行的用例失败时，按 `failed_cases` 判 FAIL。
  - 同时存在优先级更高的原因时（如测试变更集无效、主链路用例偶发），`gate.reason` 取那个原因，与没有回落时相同。
  - 测试入口因用例失败而非零退出、且结果中有可采信的失败记录时，原因是 `failed_cases`，不是 `pre_run_failed`；只有命令失败而看不到可采信的失败记录时才按 `pre_run_failed`。这条既有区分（`spec/test-results.md`「测试入口的义务」第 2 条）不因回落或扩大改变。

### 2.111.5 验收历史与 smoke

- 读取提交号与工作区状态的函数由 verify 与 smoke 的历史记录共用，带 10 秒、30 秒时限。**该函数不改。**
- **提案级验收**写历史记录时，先经共用执行入口（保留 10 秒、30 秒时限）读出提交快照，再把快照传给历史记录；不经由那个共用函数的缺省读取。这只替换原本使用缺省读取的提案级路径。
- **发布级验收**的历史记录继续使用运行开始时固定的提交（§2.109.11）：前置检查固定提交 A 并传给历史记录，收尾另行复核 HEAD 与工作区（任一有变化即按既有发布门禁判 `release_commit_changed`）。写历史时**不重新读取**提交号——测试期间 HEAD 变为 B 时，这次运行仍然记在 A 上。本节只让发布级的前置检查与收尾复核这些 git 调用经共用执行入口执行（既有 60 秒时限不变），不改变提交归属。
- smoke 写历史记录时继续使用该函数的缺省读取：环境变量、时限与结果都和 0.16.29 相同。

### 2.111.6 兼容性与已知限制

- 所需对象在本地齐全、有关调用都在时限内正常完成的仓库：验收范围、原因、执行的命令与用例、门禁结论与 0.16.29 相同；原有条件允许缩小范围时照常缩小。传输与提示两项约束对不需要远端的读取没有可见影响。
- 对象齐全但调用超过时限：0.16.29 的范围计算没有时限，会一直等到调用完成；0.16.30 起到时终止，并按 §2.111.4 表中**该调用所在的那一行**处理。这是对象齐全时唯一的一类行为差异。
  - 检查提案起点提交、或收集改动文件的调用超时：回落或扩大到全量；
  - 读取提案起点中的共享验收配置内容超时：无法证明只有无关字段变化，按整文件变化处理——按模块限定范围回落全量（`shared_config_changed`），分层验收不扩大，把该文件列入未验证警告（0.16.33 起，§2.114.4；此前为扩大到全量）；
  - 读取某份测试用例文档的合并前内容超时：只有那一份文档按文件名记为 delta 触及，其他文档照常比较，其他场景仍可排除——不触发全量。
- 部分克隆且本地缺对象的仓库：0.16.29 及之前会联网取回后按范围验收；0.16.30 起不联网，按 §2.111.4 处理：缺提案起点提交或计算改动文件所需的内容时回落或扩大到全量；只缺共享验收配置在提案起点的内容时，按模块限定范围回落全量，分层验收列入未验证警告（0.16.33 起）。
- **已知限制**：不识别 `GIT_NO_LAZY_FETCH` 的 Git 上靠传输协议白名单拦截。这条路径只在 Git 2.48.1 上以「只设白名单、不设该开关」的方式验证过，没有在真实的旧版 Git 上执行。
- **已知限制**：部分克隆下想保持按范围验收，需要先让提案起点的提交与相关文件内容在本地齐全；verify 不代为取回。

### 2.111.7 实现映射与追溯

- 共用执行入口：`cli/src/lib/` 下新增的只读 git 执行模块（三项约束在此一处实现）。
- 调用方：`cli/src/lib/verify-scope.ts`（缺省执行器与失败说明）、`cli/src/lib/affected-scenarios.ts`、`cli/src/commands/verify-release.ts`、verify 写历史记录的调用处。
- 不改：`cli/src/lib/verification-history.ts` 的提交读取函数、`cli/src/commands/smoke.ts`、`cli/src/lib/merge-baseline.ts`、`cli/src/lib/test-change-set.ts`。
- 需求：AC-VERIFY-LOCAL-01～09。场景：`core-S13-verify-results.md`「S13 验收期间的 git 调用只读本地（verify-git-local-only）」。测试：`core-S13-test-cases.md`（UT-S13-309～322、ST-S13-57、58）。

## 2.112 按清单选测试文件（select-eligible-test-files）

> 来源变更：select-eligible-test-files（Team 需求池 openlogos #9 的第 1 件事；proposal-r1 F1～F6、proposal-r2 F2、delta-r1 F1～F5、delta-r2 F3、F4、delta-r3 F3、F4、delta-r4 F3）。对应需求「S13 按清单选测试文件验收补充」AC-SELECT-TESTS-01～15。本节新增一个只读命令与一套测试入口模板；不改 `openlogos verify` 的行为、JSON 字段与原因代码，不改本仓自己的测试入口。reporter 不按清单过滤结果；reporter 模板只为配合入口改两处（§2.112.7）。

### 2.112.1 命令与参数

```text
openlogos select-tests --include <glob> [--include <glob> …] [--exclude <glob> …] [--format json]
```

- 作用：读取 verify 注入的用例清单，在项目的测试目录中找出含清单内用例编号的测试文件，输出这些文件的路径。命令只读：不写任何文件，不启动测试框架，不联网。
- `--include <glob>`：候选测试文件的文件名范围，可重复。没有给出时不收窄（§2.112.5）。
- `--exclude <glob>`：从候选中排除的文件，可重复，优先于 `--include`。
- `--format json`：输出结构化结果（§2.112.6）。缺省为文本输出。
- **不提供显式传入清单的参数。** 清单只从环境变量读取（§2.112.2）；调试与测试给子进程设置同一变量。
- 执行位置：不要求在项目根执行。命令从当前目录逐级向上查找 `logos/logos.config.json`，找到的那一级即项目根。其他命令对执行位置的既有要求不变。

glob 语法：`*` 匹配除 `/` 外的任意字符，`**` 可跨目录，`?` 匹配单个字符。模式中不含 `/` 时与文件名比较，含 `/` 时与相对项目根的路径（以 `/` 分隔）比较。

### 2.112.2 清单来源：三种情形

清单取自环境变量 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，即分层验收、切片 checkpoint 与失败复跑共用的那一个（§2.109.8、`spec/test-results.md`「测试入口的义务」）。

| 情形 | 判定 | 命令的结果 | 测试入口应做的事 |
|---|---|---|---|
| 没有清单 | 变量未设置、为空串、不是合法 JSON、不是数组、含非字符串或空字符串元素 | 不收窄，原因 `no_eligible_list` | 不调用命令，执行原测试命令 |
| 空清单 | 变量是合法的空数组 `[]` | 已收窄，文件列表为空 | 不调用命令，不启动测试框架，把结果文件清空为零行，以 0 退出 |
| 非空清单 | 变量是元素均为非空字符串的非空数组 | 按 §2.112.3～§2.112.5 选文件 | 只加载选中的文件，并在文件内按清单筛选（§2.112.7） |

入口自己解析清单，判定规则与命令相同。前两种情形不依赖命令：命令缺失、是不认识 `select-tests` 的旧版 CLI、或执行失败时，空清单照样执行零条。

空清单是合法的执行集合，表示本轮要执行零条。例如切片的首片只拥有 SMOKE 用例、项目另有基线 UT 时，`owned` 范围的执行集合为空（§2.109.8）。把它当作「没有清单」会启动全量，并让基线用例的结果被判 `result_outside_eligible_scope`。

清单中重复的编号按一个处理。

清单最先判定。读到空清单即返回已收窄、文件为空，不再查找项目根与候选文件，也不受 `--include` 是否给出的影响：执行零条不需要知道文件在哪里。

### 2.112.3 候选文件范围

先限定可运行的测试文件，再在其中查找编号。

- **目录**：`logos/logos.config.json` 的 `sourceRoots.test` 列出的目录，相对项目根，递归遍历。
- **跳过的目录**：`node_modules`、`.git`、`.venv`、`venv`、`__pycache__`。
- **符号链接**：不跟随，链接本身不作为候选。
- **文件**：匹配任一 `--include`、且不匹配任何 `--exclude` 的普通文件。
- 快照、夹具、数据文件不匹配项目的 `--include`，即使内容中有用例编号也不会被选中。
- 项目按文件名区分人工用例文件时（如 `*.manual.test.ts`），用 `--exclude` 排除（`spec/test-results.md`「人工用例不得被测试入口启动」）。测试入口原有的人工用例排除方式——框架配置中的排除项、pytest 的 `-m "not manual"` 等——保持不变。

下列情况候选范围无法确定，不收窄：没有给 `--include`；没有配置 `sourceRoots.test` 或其为空；所列目录都不存在。

### 2.112.4 匹配规则

对清单内的每个编号，在候选文件的内容中查找它的两种写法，出现任一种即选中该文件：

| 写法 | 例 | 前面不得紧挨 | 后面不得紧挨 |
|---|---|---|---|
| 原样（连字符） | `UT-S01-01` | 字母、数字、下划线、连字符 | 字母、数字、下划线、连字符 |
| 下划线（把连字符换成下划线） | `UT_S01_01` | 字母、数字 | 数字 |

- 连字符写法的边界保证 `UT-S13-1` 不命中 `UT-S13-12`。
- 下划线写法对应 `spec/test-results.md` 的 Python 命名约定：`test_UT_S01_01_detect_project_name` 中的编号前后都紧挨下划线，后面可以接字母。它的边界与 Python reporter 模板的提取规则一致，由模板提取并归一化得到的编号，都能按这种写法被找到。
- 下划线写法可能多选，例如函数名在编号之后还接着以下划线分隔的数字。多选的文件里清单外的用例在运行前被筛掉（§2.112.7），不影响结果。
- 按字面量查找，不解析任何语言的语法，不区分代码与注释。不要求为了能被找到而在测试文件中另写编号注释。
- 文件按 UTF-8 文本读取。

### 2.112.5 不收窄的情形

| 原因代码 | 情形 |
|---|---|
| `no_eligible_list` | 没有清单（§2.112.2） |
| `project_not_found` | 从当前目录向上找不到 `logos/logos.config.json`，或该文件无法解析 |
| `include_missing` | 没有给 `--include` |
| `test_roots_unavailable` | 没有配置 `sourceRoots.test`、其为空，或所列目录都不存在 |
| `file_unreadable` | 候选范围内有目录或文件读不出 |
| `ids_not_found` | 清单中至少有一个编号在全部候选文件里都找不到 |

- 按表中自上而下的顺序判定，取第一个成立的原因。空清单在 `no_eligible_list` 之后、其余各项之前判定，成立时直接返回已收窄（§2.112.2），不落入后面的任何一项。
- 不收窄时退出码为 0，文件列表为空，标准错误写明原因；JSON 中 `narrowed` 为 `false` 并给出原因。
- 不收窄时测试入口执行原测试命令，所以这些情形都是多跑，不是少跑。
- 空清单不属于不收窄。
- `ids_not_found` 取整体不收窄而不是只跑找得到的那部分：找不到的编号可能是运行时拼出来的，注册它的文件无法确定。

### 2.112.6 输出与退出码

**JSON（`--format json`）**：`data` 的字段见 `spec/cli-json-output.md`「`openlogos select-tests --format json`」。

| 字段 | 含义 |
|---|---|
| `narrowed` | 是否收窄。`true` 时测试入口只应启动 `files` 中的文件；`files` 为空表示不启动任何文件 |
| `reason` | 不收窄的原因代码；已收窄时为 `null` |
| `detail` | 对原因的说明文字；已收窄时为 `null` |
| `eligible_ids` | 读到的清单，去重、升序；没有清单时为 `null` |
| `files` | 选中的文件路径，相对于执行命令时的当前目录，以 `/` 分隔，升序；不收窄时为 `[]` |
| `missing_ids` | 在候选文件中找不到的编号，升序；仅 `ids_not_found` 时非空 |

**文本（缺省）**：每行一个选中的文件路径，与 `files` 相同；不收窄或文件列表为空时标准输出为空，原因写到标准错误。文本输出只供人查看：

- 它无法区分「已收窄但文件为空」与「不收窄」；
- 用未加引号的 `$(...)` 把它接到命令行上，会拆开含空格的路径。

测试入口一律读取 JSON。

**退出码**：

| 退出码 | 情形 |
|---|---|
| 0 | 已收窄（含文件列表为空）；不收窄 |
| 2 | 参数错误：未知选项、`--format` 取值非法 |

### 2.112.7 测试入口模板

模板原文见 `spec/test-results.md`「按清单选文件的测试入口」。入口是一个脚本，项目的 verify 测试命令（`verify.pre_run_command` 等）指向它。入口按下面的顺序决定做什么：

1. 入口自己解析 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`（§2.112.2）。没有清单：执行原测试命令，不调用选文件命令。
2. 空清单：不调用选文件命令，不启动测试框架；把结果文件清空为零行；以 0 退出。这一步在调用命令之前，所以不受命令是否可用的影响。
3. 非空清单：以参数数组执行 `openlogos select-tests … --format json`。命令不存在、非零退出、输出无法整体解析为 JSON，或 `narrowed` 不为 `true`、`files` 为空：执行原测试命令。
4. `narrowed` 为 `true` 且 `files` 非空：按完整路径把 `files` 交给测试框架，并启用文件内筛选。
5. 第 4 步交给测试框架的路径与过滤表达式合计超过保守上限（Windows 为 30000 个字符，其余平台为 200000 个字符）时：执行原测试命令。
6. 第 4 步的收窄启动被系统以 `E2BIG` 拒绝时（上限按字符数估计，不等于各系统的真实限制，例如 Linux 上单个环境字符串最多 128 KiB），Node 入口（vitest）去掉选中文件变量，执行一次原测试命令；其余启动错误以 1 退出（fix-hook-skill-vitest-e2big，与 jest、Maven / Gradle 入口相同）。

入口的退出码是测试框架的退出码。

**结果文件由入口清空。** 每次启动测试框架之前（原测试命令与收窄两种情形都一样），入口把结果文件清空为零行，并给测试进程设置 `OPENLOGOS_TEST_RESULTS_RESET=1`；reporter 模板见到它就只追加、不清空。原因：vitest 缺省按文件隔离执行，每个测试文件各有一份 reporter 模块，各自在首次上报时清空，后一个文件会抹掉前一个文件的结果。空清单时没有任何上报，同样由入口清空。

**按完整路径限定文件**，路径不经 shell 拼接，含空格的路径保持为一项：

| 框架 | 交付方式 |
|---|---|
| vitest | 位置参数是子串过滤——只给 `tests/a.test.ts` 也会加载 `other/tests/a.test.ts`——不能用来限定文件。入口把路径数组以 JSON 放进环境变量 `OPENLOGOS_SELECTED_TEST_FILES`；项目的 vitest 配置经模板的配置函数给出收集范围。项目原有的 `exclude` 照常生效 |
| pytest | 路径作为位置参数 |

vitest 有三条互相独立的收集途径，配置函数在收窄时对每一条都取「原来会收集到的文件与选中文件的交集」，以精确路径写回（glob 特殊字符按字面量处理）；只约束其中一条不够：

| 途径 | 配置 | 不约束的后果 |
|---|---|---|
| 普通测试 | `include` | —— |
| 源码内测试 | `includeSource` | 匹配的源码内测试文件被追加进来，清单外的文件被加载 |
| 类型测试 | `typecheck.include`（未配置时为 vitest 的缺省范围） | 开启类型测试时，清单外的类型测试文件照常被调度，其中的失败使只请求目标用例的运行非零退出 |

- 路径按 vitest 实际收集目录（`dir`，缺省为根目录）换算：`include` 等相对于 `dir` 解释。项目配置了 `dir: 'tests'` 时，原样写入 `tests/a.test.ts` 会收集到 `tests/tests/a.test.ts`，而漏掉目标文件。
- **不变量**：每条途径收窄后的文件集合，都是它原来会收集到的文件集合的子集。原来哪一条途径都不收集的文件，不会因为被选中而进入任何一条。
- 「原来会收集到的文件」由配置函数实际枚举得到：使用 vitest 发现测试文件的同一个实现（tinyglobby，vitest 的直接依赖）、同一个收集目录、同样的选项，不另写 glob 判断。只判断「路径是否匹配模式列表中的任一项」是不够的——vitest 把模式列表里以 `!` 开头的项当作排除，按「任一项匹配」判断会把被排除的文件、以及只因为匹配了排除项以外的写法而本不属于该途径的文件写回去。
  - `typecheck.include` 为 `['test/**/*.test-d.ts', '!**/legacy/**']` 时，被选中的普通测试文件不属于类型测试，不进入类型测试的范围，不启动类型检查；
  - `include` 为 `['test/**/*.test.ts', '!test/asset-manifest.test.ts']` 时，被排除的那个文件即使被选中也不写回。
- 交给配置函数的 `exclude` 与 `typecheck.exclude` 在枚举时生效并原样返回；没有交给它时枚举只跳过 `node_modules` 与 `.git`，项目真正的 `exclude` 仍由 vitest 应用，结果相同。
- 取不到该实现或枚举出错时，配置函数原样返回项目的收集配置，全部文件照常收集。
- 未收窄时三条途径都保持项目原来的配置。
- 选中的文件不在收集目录之内、或不属于任何一条途径时不会被收集；全部如此时 vitest 以非零退出，按 §2.109.8 既有规则计入退出状态。
- 类型测试不经过 runner，不做叶用例筛选；它不执行测试体，不上报结果。

**文件内筛选在运行之前完成**，清单外的用例不启动；判断只看叶用例自己的名称，不看分组名与文件路径：

| 框架 | 做法 |
|---|---|
| vitest | 不使用用例名过滤参数 `-t`：它作用在「各层分组名 + 用例名」拼成的完整名称上，分组名带清单内编号时，组内的其他用例——以别的编号命名的、多段编号的、没有编号的——都会被连带选中。模板提供一个 vitest runner，在收集完成之后、任何用例与钩子运行之前，取每条叶用例自己名称中的第一个编号，不在清单内的与名称里没有编号的一律标记为不运行；整组都不运行时该组的 `beforeAll` / `afterAll` 也不运行。runner 与配置函数的原文以 TypeScript `strict` 做类型检查没有诊断，可以纳入项目的类型检查。runner 只在本次已收窄（环境中有 `OPENLOGOS_SELECTED_TEST_FILES`）时筛选 |
| pytest | 模板的 `conftest.py` 注册选项 `--openlogos-eligible-only`，入口在第 4 步加上它。带这个选项时，收集阶段取出每个用例的编号，取消选择不在清单内的用例。编号只从测试函数本名提取，不看文件路径、类名与参数化后缀；reporter 模板用同一个函数取编号，筛选与上报同源 |

- vitest runner 识别编号使用 OpenLogos 既有的 UT/ST 编号语法（`cli/src/lib/test-id.ts` 的验收扫描读法）：`UT-` 或 `ST-` 之后是一段或多段以连字符相连的字母数字，如 `UT-S01-01`、`ST-S27-EX-1`、`UT-JSON-3`。
- 文件内筛选只在第 4 步启用。执行原测试命令时不筛选。
- **reporter 不按清单丢弃结果。** 已执行的用例上报什么，verify 就收到什么。已执行的用例上报了测试规格中不存在的编号、或人工用例的编号时，verify 照旧判 `unknown_test_result_id` / `manual_test_result_id`。
- **reporter 模板的两处修改**（`spec/test-results.md`「AI 生成 reporter 代码模板」）：
  - TypeScript 与 Python 模板：环境中有 `OPENLOGOS_TEST_RESULTS_RESET=1` 时不清空结果文件，只追加；没有时行为与原来相同。
  - Python 模板：编号从测试函数本名提取，原来从完整的 nodeid 提取。`tests/test_UT_S01_01.py::test_UT_S01_02_other` 原来被记成 `UT-S01-01`，现在是 `UT-S01-02`。
  - 这两处只影响此后按模板生成的 reporter；已有项目的 reporter 不会被改写。
- 模板开头有一段「项目配置」：原测试命令、`--include` 与 `--exclude`、结果文件路径。项目只改这一段。
- 入口与测试框架之间的两个环境变量（`OPENLOGOS_TEST_RESULTS_RESET`、`OPENLOGOS_SELECTED_TEST_FILES`）只在入口启动的测试进程中存在；verify 不读取也不设置它们，`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 这条通道不变。

### 2.112.8 与 verify 的关系

- verify 不变：不检查测试入口是否收窄，不读取本命令的输出。
- **漏选不会被当成通过**：清单内的用例没有结果时，verify 按未覆盖判 FAIL（§2.109.6）。选文件或筛选出错只会多跑或误报失败。
- **越界上报照旧判定**：`owned` 范围的切片 checkpoint 中，清单外的已定义用例被上报时仍判 `result_outside_eligible_scope`（§2.109.8）。按模板接入后，清单外的用例不启动，也就不上报。
- **退出状态照常计入**：入口因任何原因非零退出时，按 §2.109.8 既有规则处理。
- 发布级验收不注入清单（§2.109.11），入口走第 1 步，执行全部用例。

### 2.112.9 已知限制

1. **运行时拼出的编号**：源码里没有该编号任一种写法的完整字面量时，这个编号找不到，整体不收窄（`ids_not_found`）。
2. **字面量只出现在不注册它的文件里**：某个编号只出现在注释或共享清单所在的候选文件中，而真正注册它的文件里没有字面量时，该用例不会被执行，verify 按未覆盖判 FAIL。不会误判通过。处理办法是在注册它的文件里写出完整编号。
3. **名称里不带编号的用例**：文件内筛选依赖用例名（pytest 为函数名）中带编号。名称不带编号、在测试体内自行上报编号的用例，收窄时不会被启动；其编号在清单内时 verify 按未覆盖判 FAIL。处理办法是把编号写进用例名。分组名带编号不能代替：vitest 只看叶用例自己的名称。
4. **模块级代码仍会执行**：选中文件的导入与全局准备代码照常执行。它失败并使测试命令非零退出时，按 §2.109.8 既有规则处理。
5. **经符号链接才能到达的测试文件**不在候选范围内。只有它注册的编号找不到时整体不收窄；该编号的字面量另外出现在别的候选文件中时，按第 2 条处理。
6. **本节的模板只覆盖 vitest 与 pytest**：jest 与 Java（JUnit，Maven / Gradle）的模板见 §2.122（test-runners-jest-junit）。入口模板的 Windows 分支没有在本仓执行验证：Windows 上全局命令是 `.cmd`，入口经 shell 启动它，这时传入的只有项目配置中的 glob，不含测试文件路径。
7. **vitest 项目没有按模板修改配置时**，选中的文件与叶用例筛选都不生效：全部测试文件被加载并执行。结论仍由 verify 按既有规则判定，不会误判通过。项目的 `include`、`exclude`、`includeSource`、`dir`、`typecheck` 必须经配置函数给出。vitest 的 workspace / `projects` 多项目配置、已有自定义 runner 的项目不在模板范围内。
8. **不经入口直接运行测试框架**、且按文件隔离执行多个测试文件时，reporter 仍会各自清空结果文件。
9. 本命令不理解任何测试框架的注册语法。本仓自己的测试入口（`cli/test/eligible-file-selection.ts`）按语法树判断，能处理运行时拼出的用例名，继续使用，不改用本命令。
10. **类型测试的工程级检查**：类型测试由 TypeScript 对整个工程做检查。选中的文件里有类型测试时，未选中文件中的类型错误仍会使 vitest 非零退出；没有选中任何类型测试时不运行类型检查。只会多报失败，不会漏报。

### 2.112.10 实现映射与追溯

- 命令实现：`cli/src/commands/` 下新增 `select-tests`，在 `cli/src/index.ts` 注册；帮助文字在 `cli/src/i18n.ts`。
- 不改：`cli/src/commands/verify.ts`、`cli/vitest.config.ts`、`cli/test/eligible-file-selection.ts`、`cli/test/openlogos-reporter.ts`。
- 验收环境：`scripts/check-pytest-available.mjs` 与 `logos/logos.config.json` 的 `verify.requirements.checks` 中的 `pytest-available`（`spec/test-results.md`「写入责任」）。
- 需求：AC-SELECT-TESTS-01～15。场景：`core-S13-verify-results.md`「S13 按清单选测试文件（select-eligible-test-files）」。规范：`spec/test-results.md`「按清单选文件的测试入口」、`spec/cli-json-output.md`「`openlogos select-tests --format json`」。测试：`core-S13-test-cases.md`（UT-S13-327～344、ST-S13-59～64）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-380～384）。

## 2.113 分层验收的开启与自检（layered-status-enable）

> 来源变更：layered-status-enable（Team 需求池 openlogos #9 的第 2 件事；决策 C01、C03）。本节新增命令族 `openlogos layered`，并在验收历史记录中增加一个可选摘要。`openlogos verify` 的门禁结论、原因代码、既有 JSON 字段与验收报告都不变；分层验收本身的规则仍以 §2.109 为准。

### 2.113.1 命令与参数

| 命令 | 作用 | 是否写文件 | guard |
|---|---|---|---|
| `openlogos layered status [--format json]` | 报告分层验收的配置与档位、主链路小节、上一次验收的入口是否收窄、就绪问题清单、本次验收集合预览、全量回归提醒 | 否 | 不受限 |
| `openlogos layered enable [--lite [--proposal-only]] [--format json]` | 把 `logos/logos.config.json` 的 `verify.layered.enabled` 写为 `true`，并按参数写入档位（§2.113.6） | 至多写 `enabled`、`tier`、`proposal_only` 三个字段 | 受限（§2.113.8） |
| `openlogos layered disable [--format json]` | 把 `verify.layered.enabled` 写为 `false` | 只写这一个字段，保留 `tier` 与 `proposal_only` | 受限（§2.113.8） |

- 三个子命令都在项目根执行（当前目录下有 `logos/logos.config.json`），与 `openlogos ignore` / `exempt` 相同；有无活跃提案都可执行。
- `openlogos layered` 不带子命令、带未知子命令、带未知选项或 `--format` 取值非法时，把用法写到标准错误并以 1 退出，不写任何文件。
- `--lite` 与 `--proposal-only` 只是 `enable` 的参数（layered-lite-tier）：`--proposal-only` 不带 `--lite`、或这两个参数出现在 `status` / `disable` 上，都按用法错误处理（写到标准错误、以 1 退出、不写任何文件）。
- 命令不提供写 `verify.layered.shared_paths`、`verify.layered.main_path_max` 的途径；这两项仍经提案修改。

### 2.113.2 `status` 报告的内容

`status` 只读，报告七部分与一份就绪问题清单：

1. **CLI 版本**：当前执行的 `openlogos` 版本。
2. **配置**（生效值，由 `normalizeLayeredConfig` 计算，与 verify 使用的值相同）：
   - 是否开启；
   - 档位 `tier` 的生效值，以及 `proposal_only` 的生效值（`tier` 不是 `lite` 时恒为 `false`）；
   - `main_path_max` 的生效值；
   - `shared_paths` 的生效清单及来源：`default`（配置中没有该字段或取值非法，使用缺省清单）或 `config`（取项目配置，包括空数组）；
   - 取值非法、已按缺省值处理的字段路径。
3. **主链路小节**（`readMainPathSet`，与 verify、change-lint 同一读取）：全项目主链路用例条数、上限、含小节的测试用例文档、结构问题（每项含文档、用例编号、问题代码、行号）。
4. **上一次验收的入口是否收窄**：结论、原因与该次验收的运行编号（§2.113.4）。
5. **开关保护的安装状态**：本项目是否具备开关保护——同步戳为当前版本，且各宿主的 guard 文件与注册入口实际在位（§2.113.8A 的同一检查，`status` 与写命令共用）。不具备时 `enable` / `disable` 会拒绝并要求先 sync；这一项不进就绪问题清单，单独给出结论、原因与涉及的路径。
6. **本次验收集合预览**（`plan`，layered-lite-tier）：分层开启且有活跃提案时，给出此刻运行提案级 verify 将执行的用例清单、档位、扩大级别及原因（§2.118.7）。只读：不执行预跑命令，不写验收历史与切片 checkpoint。
7. **全量回归提醒**（`release_debt`，layered-lite-tier）：分层开启时，给出当前代码线、当前平台上还没有被发布级通过覆盖的提案（§2.118.8）。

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

**目标档位**（layered-lite-tier）：由参数决定——不带参数为完整档（`tier: "full"`，不只跑本提案用例）；`--lite` 为简易档；`--lite --proposal-only` 为简易档且只跑本提案用例。`--proposal-only` 不带 `--lite` 是用法错误（§2.113.1）。

**前置检查**（按顺序，任一不满足即以 1 退出，配置文件字节与修改时间不变）：

1. 配置文件存在、是合法 JSON、根是对象；否则 `LAYERED_CONFIG_UNREADABLE`。
2. 本项目的托管资产是当前 CLI 的版本（§2.113.8A）；否则 `LAYERED_SYNC_REQUIRED`，提示先在本项目执行 `openlogos sync`。
3. §2.113.3 的检查按**目标档位**没有阻塞项；否则 `LAYERED_NOT_READY`，输出全部阻塞项，并提示先修正。目标为简易档且只跑本提案用例时，`main_path_invalid` 与 `main_path_over_limit` 不是阻塞项，改作提示列在输出的 `notices` 中（§2.118.6）；其他目标档位下它们仍是阻塞项。

**阻塞项优先于「已开启」**：三项检查都在判断开关当前取值之前进行。开关已经是 `true`、但主链路小节后来被改坏（或配置结构有误）时，`enable` 仍以 1 退出并列出阻塞项（`LAYERED_NOT_READY`），不报告「已开启」；文件不写。只有三项检查都通过，才进入下面的写入规则。已是简易档且只跑本提案用例的项目改回带主链路的档位（`enable` 或 `enable --lite`）时，同样先按目标档位过这三项检查。

主链路用例为 0 条时允许开启，输出提示 `main_path_empty`：提案级验收集合只含本提案用例与受影响用例。目标为只跑本提案用例时不给这条提示。

**写入规则**：

- 至多写三个字段：`verify.layered.enabled` 写为 `true`；目标为简易档时 `tier` 写为 `"lite"`，目标为完整档时配置中已有 `tier` 键则写为 `"full"`、没有该键则不创建（缺省即完整档）；目标为只跑本提案用例时 `proposal_only` 写为 `true`，否则移除 `proposal_only` 键（本来没有则不动）。因此此前没有档位字段的项目执行不带参数的 `enable`，写入结果与 0.16.36 相同，只有 `enabled` 变化。
- `verify` 或 `verify.layered` 不存在时创建，新键追加在所属对象的末尾。`enabled` 原值不是布尔时直接改为 `true`；`tier`、`proposal_only` 原值非法时同样直接改为目标值。
- `verify.layered` 的其他字段、配置文件的其他键及其顺序与取值不变。文件按两空格缩进重新序列化，以原子替换写入（`atomicWriteFile`），与 `ignore` / `exempt` 相同。
- 前置检查通过、且配置已是目标（`enabled` 为 `true`，`tier` 的生效值等于目标档位，`proposal_only` 的生效值等于目标）时不写文件，以 0 退出并说明已开启（`changed: false`）。已开启、没有 `tier` 字段的项目执行不带参数的 `enable` 属于这一情形（缺省即完整档）。
- 写入失败时以 1 退出（`LAYERED_WRITE_FAILED`），原文件字节不变。

**成功后的提示**（`hints`）：

| 代码 | 何时给出 | 内容 |
|---|---|---|
| `runner_must_select_files` | 每次写入成功（含只改档位） | 测试入口要按清单选文件才省时：见 `openlogos select-tests` 与 `spec/test-results.md`「按清单选文件的测试入口」；开启后第一次提案级验收会给出入口是否收窄，用 `openlogos layered status` 查看 |
| `main_path_empty` | 主链路用例为 0 条 | 见上 |

`enable` 不给出 `active_change_next_verify_full`（shared-path-declared-coverage 起取消）：验收配置变化不再使分层验收扩大到全量（§2.114.4），在活跃提案中开启时，开关写入造成的配置差异本身不会使该提案的验收扩大到全量；其他全量原因（如提案声明 `shared_change: true`）照常生效。

`enable` 不检查测试入口是否已经适配：未开启时 verify 不注入清单，无从观察入口的行为。

### 2.113.7 `disable`

- **前置检查**（按顺序）：配置文件存在、是合法 JSON、根是对象（否则 `LAYERED_CONFIG_UNREADABLE`）；本项目的托管资产是当前 CLI 的版本（§2.113.8A，否则 `LAYERED_SYNC_REQUIRED`）；`verify` 与 `verify.layered` 若已存在必须是对象（否则 `LAYERED_NOT_READY`，输出 `verify_not_object` 或 `layered_not_object`）。不做主链路检查：关闭不会让 verify 因主链路判 FAIL。
- **写入规则**：只把 `verify.layered.enabled` 写为 `false`，其他内容不动，写入方式与 `enable` 相同。`enabled` 原值不是布尔时改为 `false`。
- **不写文件的情形**（以 0 退出，`changed: false`，说明当前未开启）：`verify` 不存在、`verify.layered` 不存在、`verify.layered` 中没有 `enabled`、或 `enabled` 已是 `false`。
- **成功后的提示**：`layered_narrowing_off`（分层收窄已关闭，提案级验收恢复为项目原有的验收范围）；`active_change_next_verify_full`（该提案此后的验收会因验收配置变化回落到全量）在以下条件同时成立时给出：有活跃提案；写入之后 `logos/logos.config.json` 中影响验收的内容与该提案起点相比确有差异（与 verify 判断共享验收配置变化用的是同一比较，`compareSharedVerifyConfig`，§2.96.3.1）；项目的按模块限定范围已启用（§2.96.2 第 3 条）。关闭后走未分层的验收，§2.96 仍会因该差异回落到全量（`shared_config_changed`）。关闭使配置回到提案起点的内容时不给；未启用按模块限定范围的项目不给（关闭后本来就是全部用例，由 `layered_narrowing_off` 说明）。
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

## 2.114 共享路径的覆盖声明（shared-path-declared-coverage）

> 来源变更：shared-path-declared-coverage（决策 C01、C03、C04）。本节修订分层验收（§2.109）遇到共享文件与验收配置改动时的处理：不再扩大到全量。§2.109.2、§2.109.4、§2.109.7、§2.111.4、§2.111.6、§2.113.6、§2.113.7 已随本变更修改；§2.109.5、§2.109.8、§2.109.9、§2.109.13、§2.109.14、§2.113.2 中与本节不一致之处以本节为准。未开启分层验收时的按模块限定范围（§2.96）不变。

用户的取舍：提案级验收以效率为先，尽量不跑全量；共享文件与验收配置改动的全量把关交给发布级验收（§2.109.11）。

### 2.114.1 条目形态与逐项校验

`verify.layered.shared_paths` 的每一项取下面两种形态之一：

```jsonc
"shared_paths": [
  "**/package.json",                                       // 字符串：共享路径，没有覆盖声明
  { "path": "infra/router.toml", "covered_by": ["S13"] },  // 对象：共享路径 + 覆盖它的场景
  { "path": "**/pnpm-lock.yaml" }                          // 对象但没有 covered_by：等同字符串形态
]
```

- `path`：glob，合法性与字符串形态相同（§2.96.1：非空字符串、不以 `/` 开头、不含 `..` 段）。
- `covered_by`：非空数组，每项是场景编号（`S` 加数字），不重复。含义是「这个路径下的文件被改动时，执行这些场景的自动化用例即视为已针对性验证」。
- 对象中的其他键忽略。
- 缺省清单的条目都是字符串形态，没有覆盖声明。

**逐项校验**（取代此前「任一条目不合法即整表回到缺省清单」）：

| 情形 | 处理 | `invalid` 中记录的字段路径 |
|---|---|---|
| `shared_paths` 不是数组 | 使用缺省清单，来源为 `default` | `verify.layered.shared_paths` |
| 条目是合法字符串，或 `path` 合法且 `covered_by` 合法（或没有 `covered_by`）的对象 | 保留 | — |
| 对象的 `path` 合法、`covered_by` 不合法（不是数组、空数组、含非场景编号、有重复） | 按没有覆盖声明的同一路径保留 | `verify.layered.shared_paths[<i>].covered_by` |
| 对象的 `path` 缺失或不合法 | 丢弃该条目 | `verify.layered.shared_paths[<i>].path` |
| 条目既不是字符串也不是对象，或是不合法的字符串 | 丢弃该条目 | `verify.layered.shared_paths[<i>]` |

- `<i>` 是条目在配置数组中的下标（从 0 起）。`invalid` 非空时 `warnings` 照旧给出 `layered_config_invalid`，`fields` 列出上述路径；不改变门禁结论。
- `shared_paths` 是数组时来源恒为 `config`，即使有条目被丢弃或全部被丢弃（此时生效清单为空）。
- 一个条目写错不影响其他条目：其余条目的路径与覆盖声明照常生效。
- 归一化结果（`normalizeLayeredConfig`）：`sharedPaths` 仍是生效路径的字符串数组（按配置顺序）；新增 `sharedPathEntries`，每项 `{ path, coveredBy }`，没有覆盖声明时 `coveredBy` 为空数组。

### 2.114.2 命中后的判定

前提：分层开启、有活跃提案、提案起点可用（否则按 §2.109.7 第 1 级扩大到全量，本节不适用）。

对改动文件集合（`baseRef` → 工作区，§2.96.3 的同一集合，流程产物除外）中的每个文件逐个判断：

1. 取该文件匹配到的全部条目。一条也没有匹配：该文件是两份共享验收配置文件之一时按 §2.114.4；否则不属于共享路径，本节不处理。
2. 把匹配到的条目的 `covered_by` 取并集，逐个场景检查是否**接得住**：工作区 `logos/resources/test/` 下有该场景的测试用例文档（`<module>-SXX-test-cases.md`），且其中至少有一条首格不带 `[manual]` 的 UT/ST。
   - 接不住的记为「不可用的声明」：`{ path, scenario, reason }`，`path` 是声明它的条目的 glob，`reason` 为 `scenario_not_found`（没有该场景的测试用例文档）或 `no_automated_cases`（有文档但没有自动化用例）。
3. 接得住的场景非空：该文件**有覆盖**，这些场景并入受影响场景（§2.114.3）。
4. 接得住的场景为空（匹配到的条目都没有覆盖声明，或声明的场景都接不住）：该文件**没有覆盖**，不并入任何额外用例，记入警告（§2.114.7）。

要点：

- 同一文件同时匹配带声明与不带声明的条目时，按有覆盖处理，不再警告。
- 各文件互不影响：一个文件没有覆盖，不取消另一个文件的覆盖；也不使整体扩大。
- **任何情形都不因命中 `shared_paths` 而扩大到全量。** 原因代码 `shared_path_changed` 不再产生。
- 声明写错（场景不存在、没有自动化用例）不扩大到全量：否则删掉声明反而跑得更少，规则自相矛盾。

### 2.114.3 覆盖场景并入验收集合

- 受影响场景集合 AS（§2.109.5）增加一种来源：**AS = 声明中的已识别场景（`declared`）∪ 本提案 delta 触及的场景（`delta`）∪ 被改动的共享路径声明的、接得住的覆盖场景（`shared_path`）**。同一场景有多种来源时全部记录，顺序为 `declared`、`delta`、`shared_path`。
- 受影响用例 A、提案集合 P = C ∪ A ∪ MP、执行集合 E、清单注入、集合外结果的处理、失败复跑都按 §2.109.5～§2.109.8 既有规则，以新的 AS 为输入；主链路照常并入。
- 命令组（§2.109.8）：覆盖场景的用例属于 P 与 AS，按既有规则带出其所属模块的命令组。
- 切片 checkpoint（§2.109.9）：算法不变——`baseline` 范围的基线部分仍是「(A ∪ MP) 去掉尚未轮到的本提案用例」，即从更新后的 P 中取非本提案用例，再并入已确认切片与本片的 owned 用例。A 因覆盖场景而扩充，其用例随之进入基线部分；主链路用例照常在内。`owned` 范围不变。
- 发布级验收不读取 `shared_paths` 与覆盖声明（§2.109.11 不变）。

### 2.114.4 验收配置的变化

两份共享验收配置文件 `logos/logos.config.json`、`logos/logos-project.yaml`：

| 情形 | 处理 |
|---|---|
| 没有被 `shared_paths` 的任何条目匹配，按字段判断（§2.96.3.1）为相关变化或无法判断 | 不扩大；该文件记为**没有覆盖**，种类 `verify_config`，说明文字沿用 §2.96.3.1 的写法（如 `logos/logos.config.json（verify）`） |
| 没有被匹配，只有无关字段变化 | 不扩大、不警告，与此前相同 |
| 被 `shared_paths` 的条目匹配 | 与其他共享路径同样按 §2.114.2 处理（不做字段比较）：有覆盖时并入场景，没有覆盖时记入警告，种类 `shared_path` |

- **读不到提案起点中的内容**：改动文件集合已经取得、只有读取该配置文件在提案起点的内容失败或超时，属于「无法判断」，记为没有覆盖（`verify_config`，说明为 `<文件>（提案起点中的内容读取失败）`），不扩大。检查提案起点提交、收集改动文件的调用失败或超时，属于提案起点不可用，照旧以 `base_ref_unavailable` 扩大到全量。两种失败按发生在哪一次调用区分（§2.111.4 已随本变更修改）。
- 此前「相关字段变化即扩大到全量」与「被 `shared_paths` 显式列出时任何差异都扩大」两条都取消。
- 这包括验收配置中会改变「执行哪些用例、怎么执行」的字段（测试命令、结果路径、模块划分、分层开关、共享路径清单本身）。verify 按**工作区当前配置**执行；配置改错导致的漏测由发布级验收发现。

### 2.114.5 仍然扩大到全量的情形与 `shared_change` 的含义

§2.109.7 第 1 级只剩三类：没有活跃提案（`no_active_change`）、提案起点不可用（`base_ref_unavailable`）、提案声明 `shared_change: true`（`shared_change_declared`）。

`shared_change` 的效力不变（为真即全量，只要能读出就采信），含义收窄为**作者要求本次提案级验收执行全部用例**：

- 写 `true`：改了被多个场景共用的基础代码、公共函数、中间件或数据模型，且说不清波及哪些场景；或作者出于其他理由希望本次全量（例如评估后认为某次依赖升级风险高）。
- **不再因为下列情形写 `true`**：依赖的新增、升级或移除；构建、运行或测试配置的改动。这些文件由 verify 按改动文件识别，按 §2.114.2、§2.114.4 处理。
- 同步修订四处的文字：§2.109.4、`spec/change-management.md`「提案的『受影响场景』段」、change-writer Skill（`skills/change-writer/SKILL.md` 与 `SKILL.en.md`）、`openlogos change` 脚手架中该字段的注释。脚手架注释改为：zh `# 写 true 表示要求本次提案级验收执行全部用例`；en `# true = run every case in this proposal's verify`。脚手架的其余内容不变。
- 既有提案中已写 `true` 的照旧全量。

### 2.114.6 第 2 级的模块范围

声明为 `missing`、`invalid`、`unknown`、`scenario_unknown` 时仍扩大到按模块（§2.109.7 第 2 级）。分层计划为此使用**分层口径的模块范围**，与 §2.96.3 的区别只有两处：

1. 两份共享验收配置文件不参与：不做字段比较，不产生 `shared_config_changed`（相关变化按 §2.114.4 记入警告）。
2. 命中 `shared_paths`（生效清单中任一条目）的改动文件，归不到任何模块时不计入未归属文件，不产生 `unmapped_file`；能按 `modules[].paths` 归到模块的照常计入该模块。

其余规则与 §2.96.3 相同：提案归属模块、delta 目标前缀模块、规格文件前缀、`paths` 归属；其他未归属文件、`paths` 非法、提案起点不可用等照旧使模块范围不可用。

- 分层口径的模块范围可用：`level` 为 `"module"`，A =「该范围内各模块的全部自动化用例 ∪ AS 中各场景的用例」。AS 含 `shared_path` 来源的场景，跨模块的照常保留。该范围与 `data.scope` 自身的结果不同时，由 `layers.expansion.modules` 给出（§2.114.7）。
- 不可用（§2.96 未启用，或因上述两处之外的原因回落）：`level` 为 `"full"`，追加 `module_scope_unavailable`，与此前相同。
- `level` 为 `"module"` 时的命令组：分层口径模块范围的命令组，加上 MP 与 AS 中用例所属模块的命令组。
- `data.scope` 照旧输出 §2.96 自身的计算结果，可能显示 `fallback-full`（如 `shared_config_changed`）；分层开启时实际执行的范围以 `layers` 为准——这与 `level` 为 `"none"` 时二者并列的既有情形相同。

对照（多模块项目，模块 A、B 都声明了 `paths`；提案属于 A，声明 `assessment: unknown`、`shared_change: false`）：

| 改动 | 执行集合 | 级别 |
|---|---|---|
| ① 只改模块 A 的普通文件 | 模块 A 的自动化用例 ∪ AS 场景用例 ∪ C ∪ MP，记为 E₁ | 按模块 |
| ② 在 ① 之上，再改 `logos/logos.config.json` 的测试命令，或再改一个没有覆盖声明、未归属任何模块的共享文件 | 等于 E₁；多一条警告 | 按模块 |
| ③ 在 ① 之上，再改一个未归属任何模块、覆盖声明指向模块 B 的场景 SXX 的共享文件 | 等于 E₁ ∪ SXX 的自动化用例；模块 B 其余用例不执行 | 按模块 |
| ④ 在 ① 之上，再改一个未归属任何模块、也不命中 `shared_paths` 的文件 | 全量 | 全量（`module_scope_unavailable`） |

「执行集合相同」只对没有引入新覆盖用例的 ② 成立。

### 2.114.7 输出、警告与报告

字段定义见 `spec/cli-json-output.md`「verify 共享路径的覆盖声明（shared-path-declared-coverage）」。

- `layers.affected.scenarios[].sources` 新增取值 `"shared_path"`。
- `layers.shared_paths`（可选）：`{ covered, uncovered, unusable_declarations }`。
  - `covered[]`：`{ file, scenarios }`，有覆盖的改动文件与并入的场景；
  - `uncovered[]`：`{ file, kind, detail }`，没有覆盖的改动文件；`kind` 为 `shared_path` 或 `verify_config`；
  - `unusable_declarations[]`：`{ path, scenario, reason }`（§2.114.2）。
  - 三个数组都为空时整个键不出现；提案起点不可用或没有活跃提案时不出现。各数组按 `file`（或 `path`、`scenario`）字典序。
- `layers.expansion.modules`（可选）：只在 `level` 为 `"module"`、且分层口径的模块范围与 `data.scope` 自身的结果不同时出现（`data.scope.mode` 不是 `"module"`，或其 `modules` 与分层口径的范围不同）。典型情形是 `data.scope` 因验收配置变化或命中共享路径的未归属文件回落到全量，而分层仍按模块。二者相同时不出现：模块范围读 `data.scope.modules`，`layers.expansion` 与 0.16.32 相同。
- `warnings` 新增：
  - `layered_shared_change_unverified`：`uncovered` 非空且 `level` 不是 `"full"` 时给出，`files` 列出这些文件。含义：这些改动没有被针对性验证，由发布级验收覆盖。
  - `layered_coverage_declaration_unusable`：`unusable_declarations` 非空时给出，`declarations` 列出各项。
  - 两个警告都不改变门禁结论与退出码。`level` 为 `"full"` 时全部用例都执行，不给出前一个。
- 扩大原因代码 `shared_path_changed` 不再产生；消费方应继续容忍旧记录中的该取值。
- **验收报告**「验收范围」小节增加「共享路径改动」：有覆盖的文件及并入的场景、没有覆盖的文件（注明「没有被针对性验证，由发布级验收覆盖」）、不可用的声明。三者都为空时不出现这一段。受影响场景清单的来源一栏可出现 `shared_path`。
- 提案没有改动任何共享路径与验收配置时，verify 的 JSON 与报告和 0.16.32 相同（不出现上述新增内容）。
- 验收历史的 `layers` 摘要（§2.113.5）不变。

### 2.114.8 `openlogos layered` 的随动

- `status` 的配置一栏新增 `shared_path_coverage`：生效清单中带覆盖声明的条目，每项 `{ path, covered_by }`，按配置顺序；没有时为空数组。`shared_paths`（字符串数组）与 `shared_paths_source` 不变。`invalid_fields` 可出现 §2.114.1 的条目级路径，就绪问题清单照旧把每个非法字段列为提示（`layered_field_invalid`），不构成阻塞。文本输出在共享路径清单中标出各条目的覆盖场景。
- `status` 不检查覆盖声明的场景是否接得住；该检查在 verify 命中时进行。
- 开关命令的提示 `active_change_next_verify_full` 按方向分别规定（§2.113.6、§2.113.7 已修改）：
  - `enable`：取消。开启后走分层验收，验收配置变化不再使其扩大：在活跃提案中开启时，开关写入造成的配置差异本身不会触发全量。该提案的下一次验收是否收窄仍取决于其他规则——声明可用、`shared_change: false`、提案起点可用时按分层收窄；提案声明要求全量、提案起点不可用等情形照常全量。开关的变化是对配置文件的一次普通改动，其明细与警告不另立规则，按 §2.114.4、§2.114.7 处理：配置文件没有被 `shared_paths` 匹配时记为没有覆盖（`verify_config`）；被带接得住的覆盖声明的条目匹配时记为有覆盖并并入声明的场景，没有未验证警告；提案起点不可用时没有 `layers.shared_paths`。
  - `disable`：保留，给出条件为「写入成功、有活跃提案、写入后的验收配置与提案起点确有差异（`compareSharedVerifyConfig`，既有比较）、且项目的按模块限定范围已启用（§2.96.2 第 3 条）」。关闭后走未分层的验收，§2.96 仍会因该差异回落到全量。未启用模块范围的项目关闭后本来就是全部用例，由 `layered_narrowing_off` 说明，不给这条提示。

### 2.114.9 全量验收的去处

- 共享文件与验收配置改动的全量验收由发布级验收承担：`openlogos verify --release` 对固定提交执行全部用例（§2.109.11），结论可用 `openlogos verify --release --check --commit <sha>` 查询（§2.109.12）。
- 建议由 CI 或宿主按日对主干执行发布级验收，并在发布前确认目标提交有发布级通过的结论。CLI 不提供调度；把发布级结论设为环境晋级的前置条件不在本变更内。

### 2.114.10 兼容性与已知限制

- **默认行为改变**：已开启分层验收的项目升级到 0.16.33 后，不改配置也会受影响——改动缺省清单中的依赖清单与锁文件、验收配置的相关字段，不再使提案级验收扩大到全量，只给出警告。
- 字符串形态的条目含义不变；verify 输出的既有字段不改名、不改类型，退出码与门禁原因不变。
- **旧版 CLI**：0.16.32 及更早的版本读到任何对象形态的条目（即使对新版完全合法）都会丢弃整张自定义清单、回到缺省清单。此时缺省清单内的路径命中即全量（多跑），项目自定义的路径不再被识别（少跑，且没有针对该文件的提示）。因此：
  - 使用对象形态条目要求参与该项目验收的 CLI 均不低于 0.16.33；
  - 回滚 CLI 之前，先把对象条目改回字符串形态。
- 已知限制：
  1. **没有覆盖的改动在提案级没有针对性验证**：只由本提案用例、声明的场景与主链路把关，回归要到下一次发布级验收才会被发现；发布级验收目前既没有调度，也不是部署的前置条件。
  2. **覆盖声明由人维护**：声明写少了同样漏测，verify 无从发现。
  3. **验收配置改错**时，提案级验收在改错后的范围上执行，可能在错误的范围上通过。
  4. `status` 不校验覆盖声明的场景是否存在（§2.114.8）。

### 2.114.11 实现映射与追溯

- 配置归一化：`cli/src/lib/verify-config.ts`（`normalizeLayeredConfig`）。
- 分层计划：`cli/src/lib/layered-verify.ts`（命中判定、来源、`shared_paths` 明细、第 2 级）；分层口径的模块范围：`cli/src/lib/verify-scope.ts`（未开启分层时的计算不变）。
- 输出与报告：`cli/src/commands/verify.ts`；schema `spec/schema/verify.schema.json`（`sources` 枚举新增 `shared_path`，随代码更新）。
- 开关命令与 `status`：`cli/src/commands/layered.ts`、`cli/src/lib/layered-check.ts`。
- 脚手架注释：`cli/src/i18n.ts`；填报规则：`skills/change-writer/SKILL.md`、`SKILL.en.md`。
- 需求：AC-SHARED-COV-01～18。场景：`core-S13-verify-results.md`「S13 共享路径的覆盖声明（shared-path-declared-coverage）」（EX-13.125～145）。规范：`spec/test-results.md`「共享路径的覆盖声明」、`spec/cli-json-output.md`「verify 共享路径的覆盖声明」、`spec/change-management.md`「提案的『受影响场景』段」。测试：`core-S13-test-cases.md`（UT-S13-370～394、ST-S13-75～80，及随本变更修改的既有用例）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-393～399）。

## 2.115 guard 事后检查排除 OpenLogos 运行时目录（guard-runtime-state-exempt）

> 来源变更：guard-runtime-state-exempt（Team 需求池 openlogos #10，转自 RunLogos 需求 #21；决策 C01）。本节补充 §2.87「guard 以版本控制内容为保护对象」的事后检查：OpenLogos 自己的运行时目录 `logos/.runtime/` 下的普通文件不再被报告为越界写入。受保护判定（§2.87.2）、事前判定（§2.87.3、§2.87.4）与按模块生命周期的目录归属判定（§2.97）都不变。

### 2.115.1 问题

archive-watch 在 Windows 上把协议文件写在 `logos/.runtime/archive-watch/v1/`（`cli/src/lib/archive-watch.ts`；`spec/workflow.md` 中 archive-watch 一节）。这个目录不在托管 `.gitignore` 区块里，一般项目也不会忽略它，于是其中的文件在受保护判定中落到第 10 步「未被忽略的新文件」而受保护。

事后检查把命令执行期间受保护内容的变化都归到这一次命令头上。后台 watcher 恰好在只读命令执行期间写入时，用户得到越界报告与 `restore` 建议；照做会把 watcher 的协议文件改回旧内容，破坏 archive 的跨进程握手。`logos/.openlogos-runtime/` 没有这个问题：它被托管区块固定忽略，事后检查也不采集它。

### 2.115.2 筛选对象

**OpenLogos 运行时状态**：项目根相对路径等于 `logos/.runtime`，或以 `logos/.runtime/` 开头。判定方式与 `logos/.openlogos-runtime` 的既有排除相同，只按字面路径，不按「以 `.runtime` 结尾」等模式扩展。

**例外（优先于筛选）**：同时属于下列任一类的路径不被筛去，按 §2.87 原规则采集与报告：

- 保护范围来源：任意层级名为 `.gitignore` 的文件、git 目录下的 `info/exclude`、`git config core.excludesFile` 指向且位于项目根之内的文件（受保护判定第 3 步的同一识别，不含 `logos/logos.config.json`，它不在该目录下）；
- git 元数据（受保护判定第 4 步的同一识别）。

例：项目把 `core.excludesFile` 配置为 `logos/.runtime/excludes`。同一次命令期间 watcher 改写 `logos/.runtime/archive-watch/v1/instances/a.json`、命令本身改写 `logos/.runtime/excludes`：前者不报告，后者照常报告并给出 `restore` 建议。

### 2.115.3 作用的环节

筛选作用于事后检查**消费**候选与比对结果的各处，不作用于候选的采集：

| 环节 | 处理 |
|---|---|
| 新建执行记录时的快照（扫描当前受保护状态） | 从扫描得到的受保护状态中筛去运行时状态；不为它们写入内容级快照条目 |
| 执行记录比对（PostToolUse、补查、Stop、shell 结束） | 比对取「执行前基线与当前状态」的路径并集时筛去运行时状态。升级前建立、仍未关闭的执行记录，其基线可能含这些路径，同样筛去 |
| 待报告项入队 | 筛去运行时状态，不写入待报告项与去重表；保存去重表时清除其中已有的运行时状态条目 |
| 待报告项送达（SessionStart 渲染已有队列、Stop、shell 结束时的送达） | 送达前筛去；升级前已在队列中的运行时状态项不再送达，也不给 `restore` 建议；同批的其他项照常送达 |
| 溢出项（拿不到状态锁时写入 `pending-spill/` 的项）的合并与送达 | 合并与送达时同样筛去 |

- 被筛去的项从队列中移除时不产生新的报告。
- **去重表**（`reported.jsonl`）：持锁读取并保存去重表时，一并清除运行时状态的条目（升级前旧引擎可能写下的）；保护范围来源与 git 元数据的条目不受影响，其余条目原样保留并照旧参与去重。文件格式不变（delta-r1 F2）。
- **快速返回之前的清理**（delta-r2 F2）：事后检查（PostToolUse、shell 结束）与 Stop 在「没有未关闭执行记录、没有待报告项与溢出项」时会在取状态锁之前直接返回。在这条快速返回之前，先以文本包含 `logos/.runtime` 预检 `reported.jsonl`：命中时取状态锁、解析并清除运行时状态条目后再返回（只清理，不比对、不报告、不改变退出码）；未命中时照旧直接返回。取锁时反复短等待，直到本进程取锁完成清除或观察到持锁方已清除，最长为过期锁判定时限加常规等锁时限（期间持锁方死亡则过期锁被回收）。**竞争时的优先级**（code-r2 F4）：状态锁合同优先于「本次命令结束时完成清理」——存活进程持锁超过最长等待时，不在锁外改写去重表，本次以 0 结束、不阻断，并在 stderr 说明清理延至之后的检查点；持锁方释放后的下一次持锁保存（含下一次快速返回之前的清理）完成清除。Bash 只读命令免快照、无未关闭记录时免补查的行为不变——升级后只剩旧去重条目的项目，第一次任意命令结束时即完成清理。
- **只用已解析的 git 上下文**（code-r2 F1）：持锁操作中的筛除（溢出项合并、去重表保存、送达前筛选）只使用该操作开始时已成功解析的 git 上下文，不在操作中途重新查询。取不到 git 上下文时不做任何筛除：去重条目原样保留；溢出项含运行时目录路径时整批溢出文件原样保留、不并入待报告队列。之后取得上下文的持锁操作再按例外规则判定，保护范围来源与 git 元数据（含项目内 `core.hooksPath`）不因 git 查询暂时失败而被删除。
- 状态文件（执行记录、待报告项、去重表、原始字节基线缓存、溢出项）的格式不变，不做一次性迁移；筛选与清除只在持锁读取与写入时生效。
- **不作用的环节**：共用候选采集器（`collectCandidates`）不排除运行时状态，因为它同时服务于混合生命周期项目的事前目录归属判定（§2.97.4，`mlgGitOpts.enumerate`）与 Cursor 的事前 shell 判定。这两处的输入保持完整，结论与引入前相同。

### 2.115.4 不改变的部分

- 受保护判定（§2.87.2）的十步顺序与结论：`logos/.runtime/` 下的文件仍按原步骤判定（通常为第 10 步受保护）。
- Edit / Write / MultiEdit / NotebookEdit 的事前判定：文件工具对 `logos/.runtime/` 的直接写入照旧按受保护判定处理。
- Bash / PowerShell 事前轻判中「可确定写入目标」的判定（§2.87.4 第 6 步）。
- 按模块生命周期的目录归属判定（§2.97）：模块归属判定段（module-ownership v1）在引擎、Cursor、Qoder、WorkBuddy、ZCode 运行时与 `plugin/bin/guard-check` 中逐字节相同，本节不改它。
- Cursor `afterFileEdit` 的事后检测（单文件编辑报告，不经执行记录）。
- `logos/.openlogos-runtime/` 的既有处理、托管 `.gitignore` 区块、`restore` 子命令本身、反馈格式与退出码。

同一次命令期间，运行时状态之外的受保护变化照常报告并给出 `restore` 建议；筛选不掩盖其他路径。

### 2.115.5 宿主覆盖

- Claude Code：PostToolUse、Stop、SessionStart 经事后检查引擎（`plugin/bin/guard-post-check.cjs`，项目内托管副本 `.claude/openlogos/bin/guard-post-check.cjs`），sync 后生效。
- Cursor：`afterShellExecution` 调用同一引擎，同样生效。
- qoder / workbuddy / zcode 没有事后检查，不受影响。

### 2.115.6 兼容性与已知限制

- 只少报告一类误报；不新增输出字段、错误码或退出码。
- 项目在 sync 之前仍使用旧的托管副本，误报照旧；sync 之后，连同升级前已排队的项一起不再送达。
- 已知限制：
  1. 事后检查不再观察 `logos/.runtime/` 下普通文件被 AI 经 Bash 改写的情形（如伪造 archive-watch 的请求或实例文件）。文件工具的直接写入与可确定目标的 Bash 写入仍由事前判定处理。
  2. 筛选只覆盖 `logos/.runtime/`。其他工具或进程在项目内的后台写入仍会按原规则被归到当时的命令头上。

### 2.115.7 实现映射与追溯

- 引擎：`plugin/bin/guard-post-check.cjs`——新增运行时状态判定（复用受保护判定第 3、4 步的既有识别作为例外），作用于扫描结果（`scanProject` 产出的受保护状态）、执行记录比对（含旧基线的路径并集）、待报告项的入队与送达、溢出项合并（`mergeSpills`）。`collectCandidates` 与模块归属判定段不改。
- 需求：AC-GUARD-RT-01～08。场景：`core-S09-change-management.md`「S09 guard 事后检查排除 OpenLogos 运行时目录（guard-runtime-state-exempt）」（EX-9.46～56）。规范：`spec/pretooluse-guard.md`「OpenLogos 运行时状态的事后筛选（guard-runtime-state-exempt）」与修改后的「已知覆盖限制」。测试：`core-S09-test-cases.md`（UT-S09-518～528、ST-S09-221～222）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-400～403）。

## 2.116 部署前要求发布级验收通过（release-gate-and-shared-coverage）

> 来源变更：release-gate-and-shared-coverage（Team 需求池 openlogos #12；决策 C01、C02、C05）。本节在 §2.95「环境晋级与部署审批」之外新增第三道部署门禁：进入受门环境的提交须先有发布级验收 PASS。格式与判据的权威定义见 `spec/environments.md` §16，发布级验收本身见 `spec/test-results.md`「发布级验收的运行约定」。

### 2.116.1 问题

0.16.33（共享路径的覆盖声明，§2.114）起，提案级验收遇到共享文件与验收配置的改动不再扩大到全量，全量回归由发布级验收承担。但发布级验收不在任何流程节点上：既不是部署前置，也没有调度，一个只跑了提案级验收的提交可以直接部署到生产。

### 2.116.2 字段

- 登记表环境条目新增布尔字段 `require_release_pass`，与 `promote_from`、`require_approval` 同属门禁字段：只在配置了 `deploy` 的环境上合法，须以普通键名书写（§2.95、`spec/environments.md` §12.1 的同一规则）。
- 写为 `true` 的环境是受门环境；`require_release_pass: false` 本身不使环境成为受门环境。
- 不合法时 `env check` 与 `deploy` 均按 `ENV_FIELD_INVALID` / `ENV_REGISTRY_INVALID` 处理。

### 2.116.3 判据

- 请求提交在**本机平台**上有有效的发布级结论且为 PASS。判据直接复用 `openlogos verify --release --check --commit <提交>` 的实现（`evaluateReleaseCheck`）：只看有结论的发布级运行；同一提交、同一平台以最近一次为准；平台标识与 `--check` 相同。
- 不满足时以 `DEPLOY_RELEASE_UNVERIFIED` 零执行、零写入结束，details 给出原因：
  - `no_conclusive_run`：没有任何有结论的发布级运行；
  - `latest_failed`：请求提交在本机平台上最近一次发布级结论为 FAIL；
  - `other_platform_only`：请求提交只有其他平台的发布级结论；
  - `other_commit_only`：只有其他提交的发布级结论。
- details 同时给出请求提交、平台、最近一次相关运行（没有时为 null）与需执行的命令 `openlogos verify --release`（须在请求提交上、工作区干净时执行）。

### 2.116.4 检查位置、顺序与并发

- 位置与 §2.95.3 相同：版本解析之后、密钥与脚本 / CI 检查之前做锁外检查，只用于提前报错；取得环境锁之后、执行 script / 触发 ci / 登记未决记录之前重新判定一次。
- 同一环境配置多道门时依次做：晋级检查 → 发布级验收检查 → 审批检查，任一失败即停。审批放在最后，避免为没有通过全量回归的提交请人审批。
- `--dry-run` 执行锁外检查，通过时 plan 给出将依据的 `release_run_id`；不取环境锁、不做锁内复核、不写任何文件。
- `--rollback` 不做本项检查：回滚目标是本环境曾成功部署过的版本。
- agent 方式在开始时完成本项检查，未决记录携带 `release_run_id`；`--complete` / `--abandon` / `--reconcile` 不重新检查。

### 2.116.5 留痕

- 受门环境的 deploy 记录新增可选字段 `release_run_id`：本次通过本项检查所依据的发布级运行；未写 `require_release_pass: true`、`--rollback` 时为 null。未写本字段的环境，记录与输出不出现该字段。
- EnvView 在环境条目写有 `require_release_pass` 时新增同名布尔字段。

### 2.116.6 不能越过与 `--auto`

- 不提供越过开关；`--force-promote` 只越过晋级检查，不越过本项。紧急情况下在该提交上补跑一次发布级验收即可满足门禁。
- `deploy-done --env` 对写有 `require_release_pass: true` 的环境以 `DEPLOY_DONE_GATED_ENV` 拒绝（受门环境的既有规则）。
- `--auto` 下本项未通过时部署停在「发布级验收未满足」：AI 在任何模式下都不得修改登记表关闭门禁、换环境或版本、改用手工部署或 `deploy-done`。满足本项的唯一方式是请求提交上的发布级验收 PASS；执行 `openlogos verify --release` 按 verify 既有的授权规则处理（半自动下经用户授权，`--auto` 下属于 standing 授权覆盖的 verify）。
- guard 把 `require_release_pass` 与 `promote_from`、`require_approval`、`manual_acceptance` 同等识别为门禁字段：出现该字段名的登记表是门禁策略来源，AI 对它的修改与删除须经宿主原生审批。

### 2.116.7 发布级运行的依赖（C05）

- `openlogos verify --release` 执行测试命令时，向其环境注入 `OPENLOGOS_VERIFY_LEVEL=release`；提案级运行不注入，命令环境与引入前逐字一致。
- 项目可据此在发布级运行中做提案级不做的准备。本仓 `cli/package.json` 的 `pretest` 在该变量为 `release` 时先在 `cli/` 执行 `npm ci`：锁文件变化后工作目录仍是旧依赖时，本次运行改用按锁文件安装的依赖；安装失败则 `pretest` 非零退出、测试命令失败，本次发布级运行不能得到 PASS。

### 2.116.8 本仓的接入（C02）

本仓 prod 启用本门禁，并把核验装进两条不经过 CLI 的实际发布入口；细节见部署方案「本仓 prod 发布（release-gate-and-shared-coverage）」。

- **配置来源**：`logos/` 不入库，本仓门禁与共享路径清单写在入库的 `scripts/repo-release-policy.json`（prod 的 `deploy`（agent 方式）、`require_release_pass: true`、发布平台 `release_platform`、`verify.layered.shared_paths: []`）。`node scripts/release-gate.mjs apply` 把声明应用到本机 `logos/environments.yaml` 与 `logos/logos.config.json`：先核对两个文件，只有两者都可应用时才写入（任一冲突则两个文件都不改写）；缺失则补齐；已有值冲突时报错退出；从不删除或削弱门禁。唯一的例外是一次性迁移：`shared_paths` 与声明中记录的本仓旧清单（0.16.34 及之前本机使用的 11 项字符串清单）逐项完全相同时，替换为空清单；其他自定义清单仍按冲突报错（delta-r1 F1）。
- **发布准备**：`release-gate.mjs preflight` 核对实际调用的全局 CLI 能识别该字段（`env show prod --format json` 输出 `require_release_pass: true`），否则失败并提示先升级 CLI。
- **固定提交**：版本文件提交后取完整 SHA；在该 SHA、工作区干净时取得发布级 PASS；经 `openlogos deploy --env prod` 过门后进入 `awaiting-agent`。过门有两种合法通道（release-0-16-52 决策 C12）：
  - **版本通道**：没有活跃提案时，执行 `openlogos deploy --env prod --channel version --ref <SHA>`，未决记录的 `channel` 为 `version`、`slug` 为 null。
  - **提案通道**：发布在唯一活跃提案（发布提案）内进行、该提案处于 ready-to-deploy 时，执行 `openlogos deploy --env prod`（缺省即提案通道，HEAD 即该 SHA），未决记录的 `channel` 为 `proposal`、`slug` 为该提案。`--complete --result done` 时由 CLI 为该提案写 `DEPLOY_DONE`，提案随后在提案上下文中执行 smoke 与归档。

  `release-gate.mjs tag --commit <SHA> --tag vX.Y.Z` 读取 prod 未决记录，只受理下列两种：`channel` 为 `version`；或 `channel` 为 `proposal` 且 `slug` 非空、等于 `logos/.openlogos-guard` 的 `activeChange`。两种都要求 `mode` 为 `agent`、`ref_requested` 等于要打 tag 的 SHA、该 SHA 在发布平台上有发布级 PASS，三项核对与通道无关。未决记录缺失或无法解析、通道不是这两种、提案通道时 guard 缺失、无法解析或 `activeChange` 与 `slug` 不一致时，非零退出、不创建 tag，提示写明两种合法通道。通过时在同一 SHA 上创建注释 tag，说明中嵌入该 SHA 的发布级运行记录（`openlogos history show` 的 JSON）；`--complete` 记账时未决记录的 `ref_requested` 须等于 tag 指向的 SHA。

  CI 失败时按 npm 的实际发布结果处理（delta-r1 F4、delta-r2 F4）：
  - 确认版本未发布（含 `check-tag` 失败，以及 `npm publish` 命令本身失败而 registry 确认没有该版本）：以 `--result failed` 结束本次部署，保留原 tag 与失败记录，不删除、不复用；重试按新 patch 版本，从版本文件提交、发布级验收与过门重新开始。
  - 确认已发布但 publish job 未成功（registry 已接受包、客户端未收到成功响应，下游因依赖被跳过）：不结束本次部署，保留未决记录、原 tag 与冻结制品，不重跑 publish，交由人决定后续处置。
  - 确认已发布、只是下游的 Windows 验证或分发失败：不结束本次部署，保留原 tag、SHA 与制品，重试同一版本未完成的验证与分发，不重新发布 npm；全部成功后以同一 `deploy_id` 记账。
  - 发布结果未知：先按既有来源核验流程确认状态。
- **npm 入口**：`publish.yml` 在 `npm publish` 之前执行 `release-gate.mjs check-tag`：从 tag 说明取出运行记录，用本次构建产物中的 `evaluateReleaseCheck` 判定 `github.sha` 在 `release_platform` 上为 PASS；不满足时该步骤失败，后续发布步骤不执行。`check-tag` 只读 tag，与过门通道无关。
- **官网入口**：`website` 的部署脚本改为 `release-gate.mjs deploy-website --commit <SHA>`：先以 `openlogos verify --release --check --commit <SHA>` 核对本机发布级 PASS，再在该 SHA 的隔离检出（`git worktree add --detach`）中安装依赖、构建并上传，工作区中未提交的修改不会进入产物；没有 PASS 时不构建、不上传（delta-r1 F2）。只发布官网时一律经版本通道 `openlogos deploy --env prod --channel version --ref <SHA>` 过门（提案通道只用于 npm、Release 与官网一起发布的完整流程），上传结束后按实际结果以 `--complete <deploy_id> --result done|failed` 关闭未决记录（delta-r1 F3）。
- **证据的性质**：tag 说明中的运行记录用于发现漏跑或跳过发布级验收的发布，不防有意伪造（同 S43「不拦截 AI 直接运行部署脚本」的威胁模型）。提案通道的受理只多核对一项 guard 与未决记录的提案名一致，不改变这一威胁模型。

### 2.116.9 兼容性

- 未写 `require_release_pass` 的项目，所有命令的输出、写入与行为与引入前逐字一致。
- 账本只新增 deploy 记录的一个可选字段，旧记录原样有效。
- 已写了该字段的项目此前只得 `ENV_UNKNOWN_FIELD` 警告，升级后开始生效；在旧版 CLI 上该字段不生效，接入方须在发布准备中核对 CLI 版本（本仓见 §2.116.8）。

### 2.116.10 实现映射与追溯

| 能力 | 主要代码路径 | 主要测试路径 |
|---|---|---|
| 字段校验、EnvView 新字段 | `cli/src/lib/environments.ts`、`cli/src/commands/env.ts`、`cli/src/commands/status.ts` | `cli/test/s43-*.test.ts` |
| 发布级验收检查、锁内复核、deploy 记录与 JSON 新字段 | `cli/src/commands/deploy.ts`（复用 `cli/src/commands/verify-release.ts` 的 `evaluateReleaseCheck`） | `cli/test/s43-*.test.ts` |
| `deploy-done` 受门拒绝 | `cli/src/commands/deploy-done.ts` | `cli/test/s43-*.test.ts` |
| guard 门禁字段识别 | `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs` | `cli/test/s43-*.test.ts` |
| 生成指令硬红线条目、部署技能说明 | `cli/src/commands/init.ts`、`skills/deployment-executor/SKILL.md`、`skills/deployment-designer/SKILL.md` | `cli/test/s43-*.test.ts` |
| 发布级运行注入 `OPENLOGOS_VERIFY_LEVEL`、本仓 pretest 按锁文件安装 | `cli/src/commands/verify.ts`、`cli/package.json` | `cli/test/s13-*.test.ts` |
| 本仓发布入口与配置声明 | `scripts/repo-release-policy.json`、`scripts/release-gate.mjs`、`.github/workflows/publish.yml`、`website/package.json`、`RELEASING.md` | `cli/test/s43-*.test.ts` |

- 场景：S43、S42、S41、S21、S13、S09；测试：`core-S43-test-cases.md` 中 release-gate-and-shared-coverage 新增用例；需求：AC-REL-GATE-01～11。另见 `core-S13-test-cases.md` 中 release-gate-and-shared-coverage 新增用例。

## 2.117 环境与分层问题不计入修复迭代（verify-precheck-not-loop-iter）

> 来源变更：verify-precheck-not-loop-iter（Team 需求池 openlogos #11；决策 C01、C02）。本节修订 §2.37「implement loop 真实迭代」的计次口径：明确哪些 Gate FAIL 不计入正式修复迭代，并配套修订活跃提案的收敛与升级判定。规范权威见 `spec/flow-spec.md`「loop 计数」「收敛公式」、`spec/test-slice-manifest.md` §7、`spec/cli-json-output.md`「`LOOP_ITERS` 免计次原因与验收历史字段 `formal_final_before`」。

### 2.117.1 问题

`openlogos verify` 收尾时不区分失败原因，只要 Gate FAIL 就向 `LOOP_ITERS` 追加一行 fail。环境预检拒绝（预检失败分支不提前退出、照常走到收尾）与用例分层错误也因此计入正式迭代。修复预算按账本行数计算，到 `max_iters` 即升级为 `gate:implement:loop-exhausted`：只剩最后一次预算时遇到环境未就绪，驱动即使没有派任何修复，用户补好环境重新驱动也会先停在这道硬红线上。这四种原因要靠准备环境、声明验收要求或改标用例解决，修复 Agent 改代码消除不了。

### 2.117.2 适用范围

- **只适用于活跃提案的循环账本**：launched 模块、guard 有活跃提案时写入提案目录的 `logos/changes/<slug>/LOOP_ITERS`。
- **initial 项目不改**：initial 的项目级账本 `logos/resources/verify/LOOP_ITERS` 照旧对任何 Gate FAIL 追加 fail 行。initial 没有逐次的失败标记，免计次会让旧的 pass 行把本次失败判为已收敛，需另行设计出环依据，不在本节范围。
- **发布级运行不变**：`openlogos verify --release` 本来就不写 `LOOP_ITERS`。

### 2.117.3 免计次原因

活跃提案的提案级 verify 判 Gate FAIL、`gate.reason` 为下列之一时，**不向 `LOOP_ITERS` 追加行**：

| `gate.reason` | 含义 | 解决方式 |
|---|---|---|
| `verify_env_not_ready` | 已声明的验收环境未就绪 | 准备环境 |
| `acceptance_requirement_undeclared` | 用例要求的验收标准未写进配置 | 在 `verify.requirements` 声明 |
| `verify_requirements_invalid` | `verify.requirements` 配置非法 | 修正配置 |
| `case_tier_mismatch` | 用例分层错误 | 准备环境并声明，或改标 `[manual]` |
| `layered_base_ref_unavailable` | 分层开启时提案起点不可用（layered-decl-fail-and-flow-timeline，§2.120.2） | 重新验收、取回起点提交，或关闭分层验收 |

- 前三种即 `verify.ts` 既有的 `PRECHECK_REASONS`。
- `layered_declaration_unusable` 与 `layered_set_empty` 一样照常计次：它们靠修改提案解决，是修复迭代的一部分。
- 其余 Gate FAIL（含 `failed_cases`、`pre_run_failed`、`test_change_set_invalid`）与 PASS 照常按引入前的规则追加。用例失败与分层错误同时存在时 `gate.reason` 为 `failed_cases`（既有优先级），照常计次。
- 不回溯清理既有账本中已被误计的行；账本 append-only，账本格式不变。

### 2.117.4 不变的部分

本次免计次的运行，以下行为与引入前相同：

- Gate 结论与 `gate.reason`；
- 写 `VERIFY_FAIL`，清除 `VERIFY_PASS`、`DEPLOY_DONE`、`SMOKE_PASS`、`SMOKE_FAIL`（`VERIFY_FAIL` 的内容改为本次 `run_id`，见 §2.117.7；各读取方只判断该文件是否存在，不受影响）；
- 验收报告、verify `--format json` 输出；
- 验收历史记录（另带 §2.117.7 的 `formal_final_before`）；
- 切片 checkpoint 的尝试记录（§2.117.6）。

### 2.117.5 收敛与升级分开判定

少写一行账本后，`loop_state` 的两个结论要分别依据不同的事实，否则旧的 PASS 会把本次失败判为已收敛，或本次被删除的标记会把已收敛的循环判为耗尽：

```text
formal_converged =                                  # 正式收敛：只读计入预算的正式验收结果
  末行判绿路径：LOOP_ITERS（按 module）末行 result == "pass"（及该路径既有的勾选条件）
  切片 final 路径：manifest 有效 ∧ 全部切片已确认（verify_mode 为 final）∧ [code] 全部勾选
                  ∧ formal_final_result == "pass"   # 见 §2.117.7
exit_eligible =                                     # 本次结果未撤销出环资格
  末行判绿路径：提案目录没有 VERIFY_FAIL
  切片 final 路径：提案目录有 VERIFY_PASS ∧ 没有 VERIFY_FAIL
converged = formal_converged ∧ exit_eligible
escalated = iteration ≥ max_iters ∧ ¬formal_converged
```

- **末行判绿路径**：`until: tests_green`；`until: code_slices_green` 时 `[code]` 为空且无需代码的退化路径，以及有切片但无 manifest 的兼容路径。
- **切片 final 路径**：`until: code_slices_green`、有切片且有切片验收状态。
- **典型序列**：
  - 先 PASS、再预检 FAIL：账本末行仍为 pass，但有 `VERIFY_FAIL`，`converged=false`；补齐环境重新验收 PASS 后出环。
  - 账本为 fail、pass 且已达 `max_iters`，再遇预检 FAIL：`converged=false`、`escalated=false`，停在可重验状态。
  - 最近一次正式验收为 FAIL 且已达上限：`escalated=true`，之后的预检 FAIL 不改变耗尽状态。
- initial 项目不使用本节，保持 `converged` 与 `escalated` 的既有公式。

### 2.117.6 切片 checkpoint

当前尝试切片 A 的 checkpoint verify 以免计次原因 FAIL 时：

- `SLICE_CHECKPOINTS.jsonl` 照常追加 A 的 FAIL 尝试记录（审计）；
- 已确认集合只由 PASS 记录决定，因此不变，下一次 `attempted_slice_id` 仍为 A；
- `LOOP_ITERS` 不追加；之后 A 的真实测试失败照常追加 `verify_mode=slice-checkpoint`、`attempted_slice_id=A`。

### 2.117.7 正式 final 结果的取证与 `formal_final_before`

切片模式下 final PASS 不追加 `LOOP_ITERS` 行，正式 final 结果平时就由 `VERIFY_PASS` 的有无表示；问题只出在免计次的 FAIL 会删除 `VERIFY_PASS`。因此验收历史只用来补回「被本次免计次 FAIL 撤销的那份通过资格」，不取代 `VERIFY_PASS`。证据通过 `VERIFY_FAIL` 中记录的 `run_id` 绑定到撤销它的那一次运行：

```text
formal_final_result =
  ① 提案目录存在 VERIFY_PASS                                     → "pass"
  ② 否则，提案目录存在 VERIFY_FAIL，其内容是一个 run_id，且两处历史中
     有该 run_id 的免计次记录、formal_final_before 为 "pass" | "fail" → 取该值
  ③ 否则                                                         → "fail"
```

- **`VERIFY_FAIL` 的内容**：免计次的 verify 写 `VERIFY_FAIL` 时，文件内容为本次 `run_id`（单行，末尾换行）。其他 FAIL 照旧写空文件；PASS 照旧删除它。各读取方只判断文件是否存在。
- **两处历史**：中央索引 `logos/resources/verify/history/<run_id>.json` 与提案运行目录 `logos/changes/<slug>/verify-runs/<run_id>/record.json`。两处写的是同一份记录，任一处可读即可；记录须属于本提案（`proposal.slug`）、`kind=verify`、`outcome=completed`、`level=proposal`，损坏记录视为不存在。
- **证据何时失效**：② 只采信与当前 `VERIFY_FAIL` 指认的那次运行匹配的记录。
  - 之后的真实 FAIL 把 `VERIFY_FAIL` 改写为空文件，真实 PASS 删除它。
  - 分支同步（`openlogos branch sync`）与增量修正（`openlogos merge --amend`）按既有契约一并清除 `VERIFY_PASS` 与 `VERIFY_FAIL`（`AMEND_INVALIDATED_MARKERS`）。
  - 这些情况下 ② 都不再成立，判定回到引入前的公式。
  - 同步之后再遇免计次 FAIL、而两处历史都写入失败时，新的 `VERIFY_FAIL` 指认的是本次运行，找不到对应记录，按 ③ 判 fail。同步前的旧记录不会重新生效。
- **连续免计次 FAIL**：第二次免计次 FAIL 时 `VERIFY_PASS` 已不存在，按 ② 取上一次运行记录中的值，写入本次记录，结果逐次传递。

**写入顺序**：免计次的 verify 依次执行以下三步：

1. 写本次验收历史（中央索引与提案运行目录，带 `formal_final_before`）；
2. 写 `VERIFY_FAIL`（内容为本次 `run_id`）；
3. 撤销 `VERIFY_PASS` 与下游标记。

各中断点的结果：

- **第 1 步之前中断**：标记未动，重试时按同一规则重新算出相同的值。
- **第 1 步之后、第 2 步之前中断**：`VERIFY_PASS` 仍在、没有 `VERIFY_FAIL`，判定与本次运行之前相同；重试时同样按顺序执行。
- **第 2 步之后、第 3 步之前中断**：`VERIFY_PASS` 与 `VERIFY_FAIL` 同时存在。按 ① `formal_final_result="pass"`，预算保留中断前的正式结果（`escalated` 不因此为 true）；切片 final 路径的出环资格要求没有 `VERIFY_FAIL`，因此 `converged=false`。重试后两个标记恢复一致。
- 撤销通过标记之前，持久证据已经落盘。

**`formal_final_before`**：

- 中央索引记录的新增可选字段，取值为 `"pass"` | `"fail"` | `null`。
- 只写在活跃提案、提案级、`outcome=completed` 且以免计次原因 FAIL 的 verify 记录上。
- 值为本次 verify 撤销 `VERIFY_PASS` 之前（第 1 步写入时）按上面规则算出的 `formal_final_result`；读取出错、无法得出时为 `null`（读取方按 ② 不成立处理）。
- 其他 verify 记录、发布级记录、`aborted` 记录与 smoke 记录不写该字段。
- 字段存在而取值不在上述三者之内时，该记录按损坏处理（`verification_history_corrupt`）。
- §2.104.3 的中央索引白名单相应增加这一可选字段；`schema` 标识不变，读取方遇到没有该字段的记录照常读取，旧读取方忽略该字段。`history list` / `history show` 原样返回。

**已知边界**：免计次运行的两处历史同时写入失败时，verify 仍写 `VERIFY_FAIL`（内容为本次 `run_id`）并撤销 `VERIFY_PASS`（本次 Gate FAIL 必须阻止出环）。撤销前的结果随之丢失，按 ③ 保守判 fail。此时 verify 已按既有规则报告 `verification_history_write_failed`。

### 2.117.8 兼容性

- 账本格式、`loop_state` 字段集合、verify JSON、退出码不变；验收历史只多一个可选字段。
- 没有免计次 FAIL 的提案，`converged` / `escalated` 与引入前一致：
  - 末行判绿路径：末行为 pass 时 `VERIFY_FAIL` 已被该次 PASS 清除。
  - 切片 final 路径：`VERIFY_FAIL` 不指认免计次运行（空文件或不存在），`formal_final_result` 只由 `VERIFY_PASS` 的有无决定，与引入前的公式相同；分支同步、增量修正清除标记后同样如此。出环资格新增的「没有 `VERIFY_FAIL`」在正常运行中与引入前一致，因为 verify 写其中一个标记时总会删除另一个。
- 发布级运行、initial 项目、没有活跃提案的 verify 行为逐字不变。

### 2.117.9 实现映射与追溯

| 能力 | 主要代码路径 | 主要测试路径 |
|---|---|---|
| 免计次判定、`formal_final_before` 计算与写入 | `cli/src/commands/verify.ts`（`appendLoopIter` 调用前按 `gate.reason` 判断；复用 `PRECHECK_REASONS`） | `cli/test/s27-*.test.ts` |
| 收敛与升级分开判定、切片 final 取证 | `cli/src/lib/flow-loop-derive.ts` | `cli/test/s27-*.test.ts` |
| 合并两处历史来源、新增可选字段的读写校验 | `cli/src/lib/verification-history.ts` | `cli/test/s27-*.test.ts` |
| 免计次运行的写入顺序、`VERIFY_FAIL` 写入 `run_id` | `cli/src/commands/verify.ts`（测试专用中断点 `OPENLOGOS_TEST_VERIFY_STOP_BEFORE_MARKERS`：设置时写完历史即退出，生产路径不设置） | `cli/test/s27-*.test.ts` |

- 场景：S27（S13、S31 在 S27 中说明）；测试：`core-S27-test-cases.md`「八、环境与分层问题不计入修复迭代」；需求：AC-LOOP-PRECHECK-01～10。

## 2.118 分层验收简易档与全量回归提醒（layered-lite-tier）

> 来源变更：layered-lite-tier（Team 需求池 openlogos #15；决策 C01～C06）。需求见 `core-01-requirements.md`「verify 分层验收简易档需求（layered-lite-tier）」。本节在分层验收（§2.109）上增加档位，并新增空集合门禁、只读的集合预览与全量回归提醒。§2.109.2、§2.109.7、§2.109.10、§2.113.1、§2.113.2、§2.113.6 已随本变更修改；§2.109.6、§2.109.9、§2.109.13、§2.109.14、§2.113.3、§2.113.5、§2.113.8、§2.113.9、§2.113.11 中与本节不一致之处以本节为准。分层未开启时的行为不变。

用户的取舍：小改动的提案验收以省 token、省时间为先，只跑受影响的用例；全量回归移到发布前，由发布级验收（§2.109.11）承担。

### 2.118.1 档位

| 档位 | 配置 | 提案集合 P | 受影响场景 |
|---|---|---|---|
| 完整档 | `tier: "full"`（缺省） | C ∪ A′ ∪ MP | 只纳入有 delta 的场景与共享路径覆盖的场景（§2.121.3） |
| 简易档 | `tier: "lite"` | C ∪ MP | 不评估（§2.121.2） |

- 档位只在 `verify.layered.enabled` 为 `true` 时起作用，只影响提案级验收（含切片 checkpoint）。发布级验收恒为全量，不读取档位。
- 自 0.16.40（layered-two-tier-scope）起只有这两个档位：`proposal_only` 不再生效，执行集合只由 `tier` 决定（§2.121.5）。0.16.37～0.16.39 的第三种组合「简易档，只跑本提案用例（P = C）」已删除。
- 三层集合仍在 `computeLayeredPlan` 一处计算；档位决定 P 取哪几层、是否评估受影响场景。verify、切片状态派生与集合预览（§2.118.7）共用同一份计算。

### 2.118.2 简易档的集合与扩大规则

- **全量只剩两种**：没有活跃提案（`no_active_change`）、声明 `shared_change: true`（`shared_change_declared`）时，简易档与完整档一样扩大到全量，只跑本提案用例时也不例外。
- **提案缺陷判失败**（layered-decl-fail-and-flow-timeline，§2.120）：提案起点不可用（`layered_base_ref_unavailable`）与声明不可用（`layered_declaration_unusable`）在执行预跑命令之前判 FAIL，与完整档相同。0.16.37 中「起点不可用仍为全量」「声明不可用不扩大、给出警告 `layered_declaration_not_expanded`」两条规则自 0.16.39 起不再适用，该警告不再产生。
- **A 的取值**：恒按 §2.109.5 计算，AS 的三种来源（`declared`、`delta`、`shared_path`）都计入。命中 `shared_paths` 而没有覆盖声明的改动文件照常给出警告（§2.114.2）。
- **主链路**：有主链路小节时 MP 并入 P；没有小节时 MP 为空，不判 FAIL。小节写错或超过上限仍按 §2.109.10 在执行预跑命令之前判 FAIL（写了就要写对）。
- **与完整档的关系**：自 0.16.39 起两个档位的提案集合、扩大规则与门禁原因相同；档位只决定 `proposal_only` 是否生效，以及报告级别标签（§2.118.9）。
- 收窄通道、集合外结果的处理、命令组的选取与环境预检（§2.109.8）不变。

### 2.118.3 只跑本提案用例

- 未扩大到全量时 **P = C**。A 与 MP 不并入 P，也不进入执行集合。
- `layers.affected` 与 `layers.main_path` 照常输出计算结果（场景及来源、用例 ID、条数），供人了解本次没有回归的范围；`layers.total` 与 `layers.execution` 只含 C。
- **不做主链路判定**：`main_path_invalid`、`main_path_over_limit` 不判 FAIL，`layers.main_path.problems` 照常列出；`main_path_flaky` 不适用（主链路用例不在执行集合内，本提案用例同时列在主链路小节时也不按主链路判偶发）。
- 扩大到全量时与其他档位相同：验收集合为全部自动化用例；主链路判定同样不做。
- C 的来源不变：经校验的 `SPEC_MERGED.test_change_set`。提案尚未合并时 C 为空，按 §2.118.4 判 FAIL。

### 2.118.4 集合为空

- **判据**：分层开启（完整档或简易档）的提案级验收，扩大级别不是 `full`，且提案集合 P 为空。扩大到全量与分层未开启时不适用。
- **结论**：门禁 FAIL，`gate.reason` 为 `layered_set_empty`。与主链路结构类原因走同一出口（§2.109.10 第 1 条）：环境预检通过之后、执行任何预跑命令之前判定；不执行预跑命令、不读取结果文件；验收历史 `result_source` 为 `"none"`；不写 `VERIFY_PASS`。
- **优先级**：环境预检类原因 → `test_change_set_invalid` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` → 其余既有顺序。
- **报告**：写明原因，列出三层各自的条数（都为 0，或只跑本提案用例时 C 为 0），并提示补救办法：为本次改动补充或修改测试用例；或在提案「受影响场景」段声明受波及的场景；确实要跑全部用例时声明 `shared_change: true`。
- **切片 checkpoint** 同样按 P 判定，不按本次执行集合 E 判定。
- **计次**：`layered_set_empty` 不属于免计次原因（§2.117.3），活跃提案上照常追加 `LOOP_ITERS`——它要靠补用例或补声明解决，是修复迭代的一部分。
- **不依赖结果账本**（评审 delta-r1 F2）：空集合属于执行前阻断，与主链路结构类原因、环境预检类原因走同一分支——本轮不读取结果文件，因此「没有结果账本」（`NO_TEST_RESULTS`）与「没有用例定义」（`NO_TEST_CASES`）两个早退出口都不适用；这两个出口只在需要读取结果时生效。从未生成过结果文件的项目第一次验收，与已有旧结果文件的项目，得到相同的门禁结论（`layered_set_empty`）、相同的验收报告与相同的历史来源（`result_source: "none"`）；已有的结果文件字节不变，不存在的结果文件不被创建。
- **对完整档的影响**（C06）：此前完整档下 P 为空时照常执行并可能通过；0.16.37 起改判 FAIL。

### 2.118.5 切片 checkpoint

- `verify_scope` 为 `owned`：不受档位影响。
- `verify_scope` 为 `baseline`：基线部分仍是「(A ∪ MP) 去掉 pending」（§2.109.9），A 按 §2.118.2 取值——简易档下声明不可用时不扩大到按模块。只跑本提案用例时基线部分为空，eligible = 已确认切片的 owned ∪ 本片的 owned。扩大到全量时基线部分与分层未开启时相同。
- final verify 的执行集合 E 等于 P。
- 冻结在切片清单中的 `verify_scope` 及其判定规则（§2.101）不变。档位不冻结进切片清单：每次 verify 读取当时的配置。

### 2.118.6 `enable` 的档位参数与开启前自检

- 参数与写入规则见 §2.113.6。`disable` 只写 `enabled: false`，保留 `tier` 与 `proposal_only`；之后不带参数的 `enable` 把保留的 `tier` 写回 `"full"` 并移除 `proposal_only`，要恢复简易档须重新带 `--lite`。
- **主链路两项的级别随档位变化**。§2.113.3 的清单中 `main_path_invalid` 与 `main_path_over_limit`：

  | 判断方 | 依据的档位 | 只跑本提案用例 | 其他 |
  |---|---|---|---|
  | `enable` 的前置检查 | 本次请求的目标档位 | `notice` | `blocker` |
  | `status` 的就绪问题清单 | 配置中的实际档位（生效值；未开启时同样读取保留的 `tier` 与 `proposal_only`） | `notice` | `blocker` |

  - 级别降为 `notice` 时，该项的 `code`、定位字段与说明不变，排在提示一组、按 §2.113.3 的既有顺序位于 `layered_field_invalid` 之前。
  - `status` 的 `readiness.ready` 按实际档位的阻塞项计算。
  - 配置结构类阻塞项（`verify_not_object`、`layered_not_object`）与开关保护检查（§2.113.8A）不随档位变化。
- **`layered_field_invalid`** 的适用字段增加 `verify.layered.tier` 与 `verify.layered.proposal_only`。
- **输出**：`enable` 的 `data` 增加 `tier`、`proposal_only`（写入后的生效值）与 `previous_tier`、`previous_proposal_only`（写入前配置中的原值；字段不存在或取值非法时为 `null`）。`disable` 的 `data` 增加 `tier`、`proposal_only`（保留在配置中的生效值）。
- **提示**：`runner_must_select_files` 在每次写入成功时给出，三种目标档位都一样——开启只写配置，不改项目的测试命令，测试入口没有按清单选文件时不省时（§2.118.11）。

### 2.118.7 本次验收集合预览（`plan`）

`openlogos layered status` 新增只读的 `plan`，回答「此刻运行提案级 `openlogos verify` 会执行哪些用例」。

- **何时给出**：分层开启且有活跃提案时为对象；分层未开启、或没有活跃提案时为 `null`（没有活跃提案时 verify 为全量，没有提案集合可预览）。
- **内容**：

  | 字段 | 含义 |
  |---|---|
  | `active_change` | 活跃提案的 slug |
  | `tier`、`proposal_only` | 生效的档位 |
  | `verify_mode` | `null`（没有切片清单）、`"slice-checkpoint"` 或 `"final"`，与此刻运行 verify 的取值相同 |
  | `attempted_slice_id`、`verify_scope` | 当前切片与切片清单冻结的范围；没有切片清单时为 `null` |
  | `expansion` | 扩大级别与原因，同 `layers.expansion` |
  | `total_count` | 提案集合 P 的条数 |
  | `eligible_test_ids` | 本次执行集合 E（字典序）：没有切片清单或 final 时即 P；checkpoint 时为当前 eligible |
  | `pending_test_ids` | 后续切片尚未轮到的本提案用例；没有切片清单或 final 时为空数组 |
  | `gate_block` | 此刻运行 verify 会在执行预跑命令之前判 FAIL 的原因：`test_change_set_invalid`、`layered_base_ref_unavailable`、`layered_declaration_unusable`、`main_path_invalid`、`main_path_over_limit`、`layered_set_empty` 之一，按 §2.109.10 的优先级取第一个；没有时为 `null` |
  | `available`、`reason` | 清单能否算出。切片清单无效等使 verify 提前返回、算不出执行集合时 `available` 为 `false`，`reason` 给出原因代码（如 `test-slice-manifest-invalid`），两个 ID 数组为 `null` |

- **与 verify 一致**：`plan` 调用 verify 使用的同一份集合计算（`computeLayeredPlan`）与同一份切片状态派生（`deriveSliceVerificationState`）；在配置、提案文件与工作区都没有变化的前提下，随后执行的 `openlogos verify` 的 `layers.execution.ids` 与 `plan.eligible_test_ids` 相同，`gate.reason` 与非 `null` 的 `plan.gate_block` 相同。
- **扩大级别不覆盖清单**：
  - 没有切片清单的提案扩大到全量时，`eligible_test_ids` 就是全部自动化用例。
  - 有切片清单的提案即使扩大级别为 `full`（如声明 `shared_change: true`），checkpoint 的 `eligible_test_ids` 仍只含当前切片可执行的集合：`owned` 范围下是已确认切片与本片的 owned 用例；`baseline` 范围下另加基线部分。后续切片的用例留在 `pending_test_ids`。全量回归由全部切片完成后的 final verify 承担。
- **`gate_block` 非 `null` 时**：`eligible_test_ids` 照常给出能算出的集合，但此刻运行 verify 不会执行它；agent 应先按 `gate_block` 修正提案（或按提示处理提案起点），不以该清单自测代替修正。
- **只读**：不执行预跑命令与任何测试；不做环境预检（`gate_block` 不含环境预检类原因）；不写验收历史、`SLICE_CHECKPOINTS.jsonl`、`VERIFY_PASS` / `VERIFY_FAIL`、`LOOP_ITERS` 与任何其他文件；git 调用只读本地（§2.111）。
- **用途**：agent 交付前自测的清单来源（§2.118.11）。它不是验收证据，不能代替 `openlogos verify`。

### 2.118.8 全量回归提醒（`release_debt`）

提案验收变窄后，提醒「当前代码线上还有几个提案没有被发布级通过覆盖」。只提醒，不改变任何门禁结论与退出码。

**针对的范围**：当前 HEAD 所在代码线（HEAD 提交及其全部祖先）与当前平台（`<process.platform>-<process.arch>`）。按提交的覆盖关系计算，不按全仓时间。

**数据来源**：验收历史中央索引（`readAllRuns`，§2.104），不另建账本。

**计算**：

1. **依据记录 R**：发布级记录中，同时满足「有效的发布级结论为 PASS（与 §2.109.12 同一判定：该提交在该平台上最近一条有结论的发布级记录为 PASS）」「平台等于当前平台」「提交等于当前 HEAD 或是其祖先」的记录里，开始时间最新的一条。没有时 R 不存在。
2. **提案级通过记录**：`kind` 为 `verify`、`level` 为 `proposal`、`outcome` 为 `completed`、门禁 PASS、`proposal` 不为 null、`verify_mode` 不是 `slice-checkpoint` 的记录。切片 checkpoint 的通过不算提案通过。
3. **先筛后选**：对每个提案 slug，先筛出当前代码线上的提案级通过记录（`commit.head` 等于当前 HEAD 或是其祖先），再从中取开始时间最新的一条记为 r。另一分支上同一 slug 的记录即使更晚，也不参与选择。
4. **归类**：
   - 一条当前代码线上的记录都没有（各记录的 `commit.head` 为 null、本地没有该提交对象，或都不是 HEAD 的祖先）→ 该提案计入 `unattributed`，不计入未覆盖数。
   - R 存在，且 r 的提交是 R 的提交的严格祖先 → 已覆盖。
   - R 存在，且 r 的提交号与 R 相同 → 看 r 的 `inputs_dirty`（见下「业务工作区状态」）：为 `false` 时已覆盖；为 `true` 时未覆盖（那次验收的业务改动没有进入该提交，发布级验收没有执行到它）；为 `null` 或记录没有该字段（0.16.37 之前的记录）时无法确认，按未覆盖处理，并把该提案列入 `unconfirmed`。
   - 其余 → 未覆盖。R 不存在时，当前代码线上的提案全部未覆盖。
5. **结果**：`count`（未覆盖的提案数）、`slugs`（未覆盖的提案，字典序）、`unconfirmed`（`slugs` 中因业务工作区状态无法确认而计入的提案，字典序）、`unattributed`（字典序）、`release_commit`（R 的提交；R 不存在时为 null）、`release_run_id`（R 的运行编号或 null）、`platform`、`head`。

**业务工作区状态 `inputs_dirty`**（评审 delta-r1 F4）。覆盖判断不使用验收历史既有的 `commit.dirty`：它由 `git status --untracked-files=no` 得出，不含未跟踪的新文件，却把本次 verify 自己更新的受版本控制的验收产物算作改动，与发布级验收对「工作区干净」的定义不同。改为采集与发布级验收**同一口径**的状态：

- **定义**：工作区中存在不属于 lifecycle 路径的改动——已跟踪文件的改动（含暂存）或未跟踪且未忽略的文件——即为 `true`；否则为 `false`。lifecycle 路径（提案目录、验收产物、guard 状态）不计。与发布级验收前置检查用的是同一个判定函数（`readDirtyPaths`，§2.109.11），不另写一份。
- **采集**：0.16.37 起，每次提案级 verify（不论是否开启分层）在采集提交快照的同一时刻采集一次，写入验收历史记录的可选顶层字段 `inputs_dirty`（`true` | `false` | `null`；不是 git 仓库或 git 调用失败时为 `null`）。发布级记录与 smoke 记录不写。
- **同一份证据**：verify 计算本次提醒时，本次运行的 `inputs_dirty` 就是即将写入历史的这个值；此后 `layered status` 与 `status` 从历史读到的是同一个值。
- **读取校验**：字段存在时必须是布尔或 `null`，否则该记录按损坏记录处理。没有该字段的旧记录照常读取，在提交号与 R 相同时按「无法确认」处理（见上）。旧记录不改写。
- 两个方向的例子：业务工作区干净、只有受版本控制的验收报告被本次 verify 更新 → `inputs_dirty` 为 `false`，同一提交上的发布级通过覆盖它；唯一的业务改动是一个未跟踪的新源码文件 → `inputs_dirty` 为 `true`，同一提交上此前的发布级通过不覆盖它。

**无法计算**：整项为 `null`，另以 `release_debt_reason` 写明原因：

| `release_debt_reason` | 情形 |
|---|---|
| `not_git_repository` | 项目不是 git 仓库，或 HEAD 不能解析为提交 |
| `ancestry_unavailable` | 判断祖先关系的 git 调用失败或超时 |
| `layered_disabled` | 分层未开启（只在 `openlogos layered status` 中出现；其余三处此时不输出该字段） |

可以计算时 `release_debt_reason` 为 `null`。

**祖先关系的判断**：只读本地的 git 调用（§2.111 的约束）；提交对象在本地不存在时，按「不在当前代码线上」处理，不算调用失败。同一提交只判断一次。

**在哪里给出**（都要求分层开启，任一档位）：

| 位置 | 形式 |
|---|---|
| `openlogos verify`（提案级）JSON | `data.layers.release_debt`、`data.layers.release_debt_reason` |
| 提案级验收报告 | 小节「全量回归提醒 / Full Regression Reminder」 |
| `openlogos layered status` | `data.release_debt`、`data.release_debt_reason`；文本输出一段 |
| `openlogos status` | `data.release_debt`、`data.release_debt_reason`；文本输出一行 |

- **verify 中的取值包含本次运行**：本次运行的结论先于验收历史写入算出，计算时把本次运行按同一规则计入（本次为提案级、非 checkpoint 且门禁 PASS 时，本提案有一条提交为当前 HEAD、`inputs_dirty` 为本次采集值的记录）。
- **文字**：`count` 大于 0 时写「当前代码线（<平台>）有 N 个提案尚未被发布级验收覆盖：<slugs>；依据的发布级提交 <短提交号>。发布前请执行 `openlogos verify --release`。」R 不存在时把依据一句换成「当前代码线在本平台尚无发布级通过记录」。`count` 为 0 时写「当前代码线上的提案都已被发布级验收覆盖」。`unconfirmed` 非空时另起一句列出，并说明这些提案的验收记录无法确认当时的业务工作区是否干净，重新做一次提案级验收或在更新的提交上做发布级验收即可消除。`unattributed` 非空时另起一句列出，并说明这些提案的验收提交不在当前代码线上。无法计算时写明原因。
- 读取验收历史遇到损坏的记录时沿用既有告警 `verification_history_corrupt`，损坏的记录不参与计算。
- 需要硬约束的项目沿用部署前的发布级验收门禁（`require_release_pass`，§2.116）；本提醒不替代它。

### 2.118.9 报告、JSON 与验收历史

字段定义见 `spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」。

- **验收报告**（提案级，分层开启）：
  - 「级别 / Level」：完整档仍为「提案级（分层）/ proposal (layered)」；简易档为「提案级（简易）/ proposal (lite)」。
  - 「验收范围 / Verification Scope」增加「档位」与「只跑本提案用例：是 / 否」；简易档下声明不可用时写明本次没有按声明扩大范围；只跑本提案用例时，受影响场景与主链路的条数标注「未执行」。
  - 新增小节「全量回归提醒 / Full Regression Reminder」（§2.118.8）。
  - `layered_set_empty` 时按 §2.118.4 写明原因与补救办法，计数显示「未执行」。
- **verify JSON**：`data.layers` 增加 `tier`、`proposal_only`、`release_debt`、`release_debt_reason`；`gate.reason` 新增 `layered_set_empty`；`warnings` 新增 `layered_declaration_not_expanded`。完整档下新增字段同样输出（`tier: "full"`、`proposal_only: false`）。
- **验收历史**：`layers` 摘要（§2.113.5）增加 `tier`（`"full"` | `"lite"`）。0.16.37 起写入 `layers` 摘要的记录恒带 `tier`；读取时没有 `tier` 的记录按 `"full"` 处理，存在但取值非法时该记录按既有规则视为损坏。`schema` 标识不变，旧记录不改写。另新增可选顶层字段 `inputs_dirty`（§2.118.8「业务工作区状态」），0.16.37 起提案级 verify 记录恒写入。
- **`openlogos layered status`**：`config` 增加 `tier`、`proposal_only`；`last_run.summary` 增加 `tier`；顶层增加 `plan`、`release_debt`、`release_debt_reason`。
- **`openlogos status`**：分层开启时 `data` 增加 `release_debt`、`release_debt_reason`，文本输出增加一行提醒；分层未开启时字段与文字都不出现，输出与引入前相同。
- **文本模式的 verify**：门禁结论行的级别按档位显示；提案级通过时在「提案级通过不等于可以发布」之后追加全量回归提醒的一句。

### 2.118.10 guard 提示与生成指令

- **受限范围不变**：`openlogos layered enable` 的任何参数形态（含 `--lite`、`--proposal-only`）都属于既有类别 `layered-enable`（§2.113.8）；各宿主的处理、`next --auto` 不覆盖的规则都不变。不新增受限类别。
- **审批提示按档位区分**（Claude Code 的 `permissionDecisionReason`，Cursor 同文；权威文案见 `spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」）：
  - `enable --lite`：「该命令会开启分层验收的简易档（提案级验收将只执行本提案、已识别受影响场景与主链路用例；受影响场景声明缺失或无效时不再扩大范围，全量回归须在发布前用 openlogos verify --release 完成）（<命令原文>），需要您确认后执行」；
  - `enable --lite --proposal-only`：「该命令会开启分层验收的简易档并只跑本提案用例（提案级验收将只执行本提案用例，不含受影响场景与主链路用例，全量回归须在发布前用 openlogos verify --release 完成）（<命令原文>），需要您确认后执行」；
  - 不带 `--lite` 的 `enable`（含只带 `--proposal-only` 的用法错误形态）与 `disable`：既有文字不变。
- 档位按命令文本中是否出现独立的 `--lite`、`--proposal-only` 参数判断，与参数顺序无关。
- 不能保证审批的宿主的拒绝提示不变。
- **生成指令**：「分层验收开关」一段补充简易档的两条命令，权威文案见 `spec/agents-md.md`「分层验收开关的生成指令」；三种生命周期视图都生成，只出现一次。

### 2.118.11 交付前自测与存量项目接入

- **交付前自测**（`skills/code-implementor/SKILL.md`）：分层开启（任一档位）时，agent 交付前只运行 `plan.eligible_test_ids` 对应的测试，不自跑全量。
  - 清单从 `openlogos layered status --format json` 读取。不得为取得清单运行 `openlogos verify`：那是正式验收，会写验收历史，并可能形成切片 checkpoint。
  - 自测始终以 `plan.eligible_test_ids` 为准，扩大级别只是说明信息（§2.118.7）。
  - 范围以用例为单位，不以测试文件为单位（评审 delta-r1 F3）：清单内外的用例可以同在一个测试文件。技能要求优先经已按清单选文件的测试入口执行（入口在选中文件后还会筛掉清单外的用例，§2.109.8「测试入口的义务」）；手动执行时用框架能精确定位单条用例的选择器（如 pytest 的完整 node ID）；框架没有可靠的单条用例选择器时（如 vitest），只有文件内全部用例都在清单内才可整文件执行，否则先接入入口。
  - **已接入的入口也要先确认本轮会收窄**（评审 delta-r2 F3）：入口模板在选不出文件时执行原测试命令（`openlogos select-tests` 返回 `narrowed: false`，如 `ids_not_found`；命令不可用；选中文件的路径总长超过上限），此时全部文件与用例都会启动，文件内筛选不生效。这一回退对正式 verify 是可接受的（门禁仍正确，只是不省时，§2.109.8），规则不变；对交付前自测不可接受。技能要求在执行入口之前，以同一份清单与入口配置的同一组 `--include` / `--exclude` 执行只读的 `openlogos select-tests --format json`：`narrowed` 为 `true` 且 `files` 非空才执行入口；否则不执行入口，改用单条用例选择器，或报告原因代码与找不到的编号并停止这次自测。本变更不修改入口模板与 `select-tests` 的行为。
  - `plan.available` 为 `false` 或 `gate_block` 不为 `null` 时，先解决所指的问题，不改用全量自测绕过。
  - 分层未开启（`plan` 为 `null`）时，技能的既有自测规则不变。
- **存量项目接入**：`enable`（任一档位）只写配置。测试命令直接运行测试框架、没有接入按清单选文件入口的项目，开启后门禁结论正确，但测试仍全部执行、不省时。
  - 接入沿用既有机制：`openlogos select-tests` 与 `spec/test-results.md`「按清单选文件的测试入口」的入口模板；`openlogos layered status` 的「上一次验收的入口是否收窄」（§2.113.4）指出入口是否已收窄。本变更不新增接入机制，也不让 `enable` 改写项目的测试命令。
  - 验收与 smoke 的路径：直接运行框架的存量项目 → 开启 → 观测到全部测试文件被启动、`status` 报告未收窄 → 按入口模板接入 → 以每个测试文件各自留下的执行记录证明只启动了被选中的用例。门禁 PASS 与报告中的用例数不作为节省的证据。

### 2.118.12 兼容性与已知限制

- 未开启分层的项目：verify、status 的输出与引入前相同。
- 完整档的项目：扩大规则不变；多出「集合为空判 FAIL」（§2.118.4）与新增的输出字段、全量回归提醒。
- 配置只新增可选字段，旧配置原样有效；验收历史与 JSON 只新增可选字段，旧记录与旧读取方不受影响。
- `tier`、`proposal_only` 属于 `logos/logos.config.json` 中影响验收的字段：在活跃提案中改动它们，按共享验收配置的既有规则给出警告，不扩大到全量（§2.114.4）。
- 已知限制：
  1. **节省取决于测试入口**：见 §2.118.11。jest 与 JUnit（Maven / Gradle）项目没有入口模板（openlogos #16、#17），门禁结论正确但测试仍全量执行。
  2. **起点不可用的项目仍为全量**：非 git 项目、guard 缺 `baseRef` 的旧提案开启简易档后不省时。
  3. **简易档漏掉的回归要到发布级才发现**：声明不可用时未被识别的受影响场景不回归；只跑本提案用例时同场景的既有用例也不回归。
  4. **全量回归提醒的近似**：提案级通过记录的提交号是 R 的提交的严格祖先时按已覆盖处理，即使那次验收的 `inputs_dirty` 为 `true`，也不核对那些改动最终是否进入了 R。提交号与 R 相同的情形不做这种近似，按 `inputs_dirty` 判断；0.16.37 之前的记录没有该字段，在这一情形下按未覆盖并列入 `unconfirmed`。提醒只依据本机可读的验收历史与本地 git 对象。
  5. **`plan` 不含环境预检**：环境未就绪时 verify 会以环境预检类原因判 FAIL，`plan` 不反映。
  6. Codex / OpenCode 没有命令拦截（§2.113.11 既有限制）。

### 2.118.13 实现映射与追溯

| 能力 | 主要代码路径 |
|---|---|
| `tier`、`proposal_only` 的读取与校验 | `cli/src/lib/verify-config.ts`（`normalizeLayeredConfig`）、`spec/logos.config.schema.json` |
| 按档位的扩大规则与 P 的构成、空集合判定 | `cli/src/lib/layered-verify.ts`（`computeLayeredPlan`） |
| `layered_set_empty` 出口、`layers` 新字段、报告 | `cli/src/commands/verify.ts` |
| 切片 checkpoint 的基线部分 | `cli/src/lib/test-slice-manifest.ts`（取值来自同一份集合计算，不另算） |
| `layers` 摘要的 `tier`、历史字段 `inputs_dirty` 的读写校验、全量回归提醒的计算 | `cli/src/lib/verification-history.ts`；`inputs_dirty` 的采集复用 `cli/src/commands/verify-release.ts` 的 `readDirtyPaths`，由 `cli/src/commands/verify.ts` 写入 |
| `enable --lite [--proposal-only]`、按档位的自检、`plan`、`status` 的档位与提醒 | `cli/src/commands/layered.ts`、`cli/src/lib/layered-check.ts` |
| `openlogos status` 的全量回归提醒 | `cli/src/commands/status.ts` |
| 审批提示按档位区分 | `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs` 及各宿主 guard 副本 |
| 生成指令、帮助与提示文字 | `cli/src/commands/init.ts`、`cli/src/i18n.ts` |
| 交付前自测口径 | `skills/code-implementor/SKILL.md` 及技能插件副本 |

- 需求：AC-LAYERED-LITE-01～18。
- 场景：`core-S13-verify-results.md`「S13 分层验收简易档：提案级集合、空集合与全量回归提醒（layered-lite-tier）」、`core-S09-change-management.md`「S09 分层验收开关的档位参数（layered-lite-tier）」、`core-S11-status.md`「S11 status 的全量回归提醒（layered-lite-tier）」。
- 规范：`spec/test-results.md`「分层验收简易档（layered-lite-tier）」、`spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」、`spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」、`spec/agents-md.md`「分层验收开关的生成指令」。
- 测试：`core-S13-test-cases.md`「S13 分层验收简易档测试（layered-lite-tier）」（UT-S13-399～438、ST-S13-81～90）、`core-S09-test-cases.md`「S09 分层验收开关的档位参数测试（layered-lite-tier）」（UT-S09-529～541）、`core-S11-test-cases.md`「S11 status 全量回归提醒测试（layered-lite-tier）」（UT-S11-116～120、ST-S11-55）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-412～421）。

## 2.119 准入检查对合法 delta 的受理修正（fix-change-lint-delta-false-rejects）

> 来源变更：fix-change-lint-delta-false-rejects（Team 需求池 openlogos #19、#18；决策 C01～C07）。需求见 `core-01-requirements.md`「change-lint 合法 delta 误拒修复需求（fix-change-lint-delta-false-rejects）」。本节修正三处把合法 delta 拒在合并之前的判据。三处都只是把写死的判据换成按内容或按项目事实判断：错误码、输出字段、命令与参数都不变；以前通过的 delta 结论不变。

`change-lint`、`merge` 与 baseline 应用共用同一个整文件校验入口 `validateAndStripNonMarkdownDelta`，本节 2.119.1～2.119.6 的规则在三处同时生效，不存在「lint 通过、merge 拒绝」。

### 2.119.1 api 类别 JSON 的分流

canonical target 在 `logos/resources/api/` 下、后缀为 `.json` 的整文件 delta，按下表决定校验方式：

| 情形 | 校验 |
|---|---|
| 替换内容的根是对象，且有 `openapi` 字段 | 按 OpenAPI 校验，与 0.16.37 相同（版本号须为 3.0.x 或 3.1.x，官方 schema、operationId、本地引用、鉴权 / 兼容 / 错误语义） |
| 其余（根对象没有 `openapi` 字段，或根不是对象） | 普通 JSON：只做重复键预检与严格 JSON 语法两层 |

普通 JSON 的两层：

1. **重复键预检**：YAML 1.2 duplicate-aware 解析（`JSON.parse` 接受重复键且后者覆盖前者，所以必须前置这一道），任意层级的重复键都拒绝，包括数组元素内的对象。
2. **严格 JSON 语法**：`JSON.parse` 成功。

根不限类型：对象、数组、字符串、数字、布尔、`null` 都受理。数组是追溯表的自然表示；布尔值本身是合法的 JSON Schema（把 `{}` 改成 `false` 表示拒绝所有值）。通过后返回剥离控制行之后的**原始字节**，不重排、不重新序列化。

**不按字段推断 OpenAPI 身份**：不因出现 `paths`、`info`、`components` 等字段而把一份 JSON 当成 OpenAPI。普通追溯表完全可能有这些字段。

**一条防绕过规则**：整文件替换（MODIFY）时读取目标原文（取值见 §2.119.4「目标原文的取值」：本提案第一次触及该目标之前的内容）；它能解析为根对象且有 `openapi` 字段的，替换内容也必须是声明了 `openapi` 的根对象，否则以 `non_markdown_delta_invalid` 拒绝，判词为「目标原本是 OpenAPI 文档，替换内容必须保留 openapi 声明」。目标原文读不到或解析不了时不适用这一条（新建文件同样不适用）。

**不变的部分**：

- `.yaml` / `.yml` 目标一律按 OpenAPI 校验。
- 编排 JSON（`logos/resources/scenario/**`）与受控根 JSON Schema（`spec/schema/*.json`）仍要求根为对象，校验层级不变。
- 首行控制标记、路径一致、payload 形态（非空、无残留标记、无模板骨架）三层对所有情形照常执行。

实现上把「重复键预检 + 严格语法」抽成不限根类型的一层；OpenAPI、编排 JSON 与受控根 JSON Schema 在它之上各自加「根须为对象」，普通 JSON 直接采用它的结果。

### 2.119.2 SQL delta 按可执行语句分两种

`logos/resources/database/**` 下 `.sql` 的整文件 delta，先识别可执行语句，再分两种：

| 种类 | 判定 | 结构层要求 |
|---|---|---|
| 建表 delta | 可执行语句中有 `CREATE TABLE` | 五项全部照旧：建表、主键、约束、索引、迁移与回滚语义（§2.52.2） |
| 增量迁移 delta | 可执行语句中没有 `CREATE TABLE` | 至少一条 `ALTER TABLE` 或 `CREATE [UNIQUE] INDEX` 语句；迁移与回滚语义一项照旧。不要求建表、主键、约束与索引 |

两类语句都没有的 delta 仍被拒绝，判词为「缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句」。

「迁移与回滚语义」一项仍对原文判断，说明可以写在注释里。主键、约束、索引三项对建表 delta 的判断口径不变。

### 2.119.3 可执行语句的识别

判定只看可执行语句：注释与字符串里出现 `CREATE TABLE` 等字样不影响判定。注释与字符串按项目方言识别——方言即 §2.52 已用的 `logos-project.yaml` 的 `tech_stack.database`。

| 方言 | 当作注释剔除 | 不参与识别的字符串与标识符 |
|---|---|---|
| 三种方言共有 | `--` 到行尾；`/* … */` 块注释 | 单引号字符串 |
| SQLite | 同上 | 另有双引号、反引号与方括号标识符 |
| PostgreSQL | 块注释可嵌套 | 另有双引号标识符、美元引号字符串（`$tag$ … $tag$`） |
| MySQL | 另有 `#` 到行尾 | 另有双引号字符串、反引号标识符 |

**MySQL 可执行注释**里的语句分两种参与分流：

- **无条件**：无版本号的 `/*! … */`，其中的 SQL 任何版本都执行，按普通语句参与识别。
- **版本条件**：带版本号的 `/*!NNNNN … */`，其中的 SQL 只在服务器版本不低于 NNNNN 时执行。是否参与取决于项目声明的目标版本：
  - `tech_stack.database` 为对象且写有 `version`（如 `8.0`、`8.0.36`）时按它比较。达到门槛的按普通语句参与识别；低于门槛的当作注释剔除。只写主次版本号的，按该次版本的第 0 个修订比较。
  - 没有声明版本（只有方言名）时，不断言这些语句会执行，也不断言不会执行：分流只依据无条件语句；版本条件内的语句不计入建表判定，也不能充当增量迁移所需的迁移语句。`warnings` 中留一条痕（`reason` 为 `version-conditional-statements`，§2.52.4），列出这些取决于版本的语句，提示声明 `tech_stack.database.version` 或改为无条件语句。
- MariaDB 专用的 `/*M! … */` 只在 MariaDB 上执行，而项目方言不区分 MySQL 与 MariaDB，一律按「没有声明版本的版本条件语句」处理。

因此没有声明版本时，唯一的迁移语句若只出现在版本条件注释内，按「没有可确认执行的迁移语句」拒绝。判断只比较版本号文本，不连接数据库。

`tech_stack.database.version` 是本节新增的读取点，可选；不写时按「没有声明」处理，现有项目不受影响。版本写了却无法解析为数字版本号的，同样按「没有声明」处理并在留痕中说明。

### 2.119.4 增量迁移不能整份替换建表文件

整文件协议把控制行之后的字节写成目标文件的全部内容，所以增量迁移的受理还要看目标：

| 模式 | 目标现有内容 | 增量迁移 delta |
|---|---|---|
| 新建（CREATE） | 不存在 | 受理 |
| 整份替换（MODIFY） | 可执行语句中有 `CREATE TABLE` | 以 `non_markdown_delta_invalid` 拒绝，判词为「目标是建表文件，替换内容必须是完整后态；增量迁移请新建独立的迁移文件」 |
| 整份替换（MODIFY） | 有 `CREATE TABLE`，但只出现在是否执行无法确认的版本条件注释里 | 按建表文件处理，同上拒绝 |
| 整份替换（MODIFY） | 确认没有会执行的 `CREATE TABLE`（本身是迁移文件） | 受理：可以整份修订为另一份增量迁移 |
| 整份替换（MODIFY） | 调用方按「目标原文的取值」应当给出原文却没有给出（调用缺陷，或目标文件在判断模式之后被移走） | 按建表文件处理，拒绝 |

建表 delta 的受理不看目标，与现在相同。

**两次判断的方向不同**。同一套识别规则（§2.119.3）用在两处，遇到「是否执行无法确认」的版本条件语句时取相反的保守方向：

| 判断 | 无法确认的版本条件语句 | 理由 |
|---|---|---|
| 替换内容（新迁移）里有没有可确认执行的迁移语句 | 不算数 | 不能把可能不执行的语句当作已满足要求 |
| 目标原文是不是建表文件 | 其中的 `CREATE TABLE` 算数，目标按建表文件保护 | 目标版本上它可能正是唯一的建表定义，被整份覆盖后无法恢复 |

「无法确认」指 MySQL 项目没有声明 `tech_stack.database.version`（或版本无法解析）时的 `/*!NNNNN … */`，以及任何情况下的 `/*M! … */`。声明了版本时两处都按版本判断：达到门槛的条件建表语句算数，低于门槛的不算。例如只登记了 MySQL 方言的项目，现有 `schema.sql` 用 `/*!80400 CREATE TABLE devices (id INT PRIMARY KEY) */;` 建表：用一条 `ALTER TABLE` 整份替换它会被拒绝，原文件字节不变；把同一条 `ALTER TABLE` 作为新的迁移文件提交则受理。

**目标原文的取值**。「目标原文」指本提案第一次触及该目标之前的内容。取值**按目标逐个判断**，看合并基线里有没有这条路径的记录，不按「提案是否合并过」一刀切：

| 该目标在合并基线中的记录 | 模式 | 目标原文 |
|---|---|---|
| 没有记录——提案从未合并过，或提案合并过但这次修正才第一次触及这条路径 | 按磁盘判断：目标存在为 MODIFY，不存在为 CREATE | MODIFY 时为磁盘上此刻的目标文件；CREATE 时没有原文 |
| 有记录，首次模式为 MODIFY | MODIFY | 基线为它保存的首次合并之前的字节（读取时照常核验） |
| 有记录，首次模式为 CREATE | CREATE | 没有原文，按新建处理 |
| 有记录，首次模式为 MODIFY，但保存的字节读不出或核验不过 | — | 无法确定。**不回读磁盘**（磁盘上是上次合并写入的内容）：`merge` 照既有处理以 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝；`change-lint` 照既有处理对该目标跳过依赖目标原文的两项判断（原本声明 `openapi`、原本是建表文件），其余检查照常 |

这是合并基线既有的按目标取前态的机制（`cli/src/lib/merge-baseline.ts` 的前态读取与 `cli/src/lib/merge-amend.ts` 的修正计划），本节直接复用，不另立规则、不新增快照。「没有记录」一行覆盖了修正时才第一次触及的路径：首次合并只改了 API 追溯表，修正时才提交对已有迁移文件的整份修订——原文取磁盘上的迁移文件，按 2.119.4 的表受理；修正时才提交对已有 OpenAPI 文件的替换——原文取磁盘上的 OpenAPI 文件，删掉声明仍被拒绝。

这样「直接提交最终 delta」与「先合并、再修正为同一份最终 delta」得到相同的结论与相同的最终字节：目标原是普通 JSON `{}`，首次合并把它改成 OpenAPI 文档，随后修正为布尔 schema `false`——修正按原文 `{}` 判断，受理；首次合并之前就是 OpenAPI 文档或建表文件的目标，修正时仍受保护。校验入口由调用方传入模式与目标原文，自己不再判断该读磁盘还是读基线；`change-lint` 与 `merge`（首次合并与修正）、baseline 应用都按上表取值。

目标原文只读文本，不执行历史 DDL。

### 2.119.5 SQLite 上的增量迁移

SQLite 的方言层是在空的内存库里执行 delta，并要求执行后至少有一张用户表和一个索引（§2.52.3）。增量迁移依赖已有的表，在空库里必然失败，所以：

- 增量迁移 delta 在 SQLite 上**不做隔离执行**，结构层通过后按 §2.52.4 的降级通道留痕：`reason` 为 `incremental-migration`（§2.52.4），`tier` 为 `structure`，`detail` 写明「增量迁移依赖已有表，未执行 sqlite 隔离执行预检」。留痕进 `warnings`，不进 `violations`（§2.52.7）。
- **公开输出不变**：`reason`、`tier` 是校验入口返回的内部字段。`change-lint --format json` 的 `warnings[]` 每项仍恰含 `code`、`message`、`fix_hint` 三个字段（`spec/cli-json-output.md`「change-lint warnings[]」），不新增字段；两种新原因沿用既有的 `code: sql_dialect_precheck_skipped`，原因从 `message` 读出——`message` 的格式不变：`<delta 路径>：<detail>（缺失：<missing>；已执行层级：<tier>）`，缺失项为空时写「无」。`fix_hint` 按原因给出：`incremental-migration` 为「增量迁移依赖已有的表，无法在空库中执行；结构检查已全部通过，本条不阻断交付」；`version-conditional-statements` 为「在 logos-project.yaml 的 tech_stack.database 声明 version，或把这些语句改为无条件语句；本条不阻断交付」。同一份 delta 命中多种原因时各有一条。
- 建表 delta 的隔离执行与「至少一张表、一个索引」的要求不变。
- PostgreSQL 的语法解析对两种 delta 都照常执行（解析不依赖表是否存在）；MySQL 照常按「适配器未实现」降级。

不采用「先载入已合并的全部 DDL 再执行」：已合并的 SQL 文件之间的顺序与可重复执行性没有约定，执行它们会把别的文件的问题算到本提案头上。

### 2.119.6 判词

错误码不变，仍为 `non_markdown_delta_invalid`。本节新增或改动的判词：

| 情形 | 判词 |
|---|---|
| 目标原本声明 `openapi`，替换内容没有 | 目标原本是 OpenAPI 文档，替换内容必须保留 openapi 声明 |
| 普通 JSON 有重复键或语法错误 | JSON 不合法：<解析器给出的位置与原因> |
| 既无建表语句也无迁移语句 | 缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句 |
| 没有声明版本，迁移语句只在版本条件注释内 | 没有可确认执行的迁移语句：迁移语句只出现在取决于服务器版本的注释内 |
| 用增量迁移整份替换建表文件 | 目标是建表文件，替换内容必须是完整后态；增量迁移请新建独立的迁移文件 |

建表 delta 的「缺主键」「缺约束」「缺索引」「缺迁移/回滚语义」与 OpenAPI 的各条判词不变。

### 2.119.7 页面原型文件名按已登记模块校验

原型 basename 的格式由 `core-NN-<slug>.html` 改为 `<模块>-NN-<slug>.html`：

- `<模块>` 必须是 `logos/logos-project.yaml` 中已登记的模块 id。提案所属模块不再是唯一合法前缀，所以归属 `core` 的提案可以声明并产出 `mobile-01-app-prototype.html`。
- 模块清单取全部已登记模块，不区分模块的 `product_type` 与生命周期；更新哪个模块的原型由提案的「UI/UX 变更声明」负责。
- 判定函数拿不到模块清单（文件缺失、解析失败或没有登记任何模块）时只接受 `core` 前缀，与 0.16.37 相同。这是判定函数一层的兜底。完整的 `openlogos change-lint` 在 `logos-project.yaml` 无法解析时到不了这一步：它先要从同一份文件解析提案归属模块，失败即以操作错误 `module_unresolved` 退出（exit 1，既有行为，不变），不完成检查。
- 其余规则不变：仅 basename，禁止路径分隔符与 `..`；`NN` 为数字；slug 只含小写字母、数字与连字符；扩展名 `.html`；清单内唯一；声明清单的 basename 集合与页面目录产出文件的 basename 集合必须一致。

规则在以下环节同时生效，取自同一个判定函数：

| 环节 | 位置 |
|---|---|
| 声明检查 | `change-lint` L7 |
| 原型对账 | `check-ui-prototype`（`prototype_basename_invalid`、`prototype_extra`、`prototype_missing`） |
| 批准记录 | `PLAN_APPROVED` 的 `pages` 与 `hashes` 键、`verify-ui-provenance` |
| 落盘 | `commitVerifiedPrototypes()`：按 basename 落入 `logos/resources/prd/2-product-design/2-page-design/` |

`prototype_basename_invalid` 的提示由「期望 core-NN-<slug>.html」改为列出可用前缀，例如「期望 <模块>-NN-<slug>.html，可用模块前缀：core、mobile」。错误码不变。guard 的 plan 阶段写入白名单（`deltas/prd/2-product-design/2-page-design/*.html`）本就不限前缀，不改。

其他文档中写作 `core-NN-<slug>.html` 的示例，指提案所属模块为 `core` 时的常见写法；规则以本小节为准。

### 2.119.8 技能同步

产出与合并这两类 delta 的技能引用本节，不各写一份规则：

| 技能 | 修订 |
|---|---|
| `skills/api-designer/SKILL.md` | `.json` 目标按是否声明 `openapi` 分流；未声明的不要求完整 OpenAPI；已有 OpenAPI 文件的替换内容必须保留声明 |
| `skills/db-designer/SKILL.md` | 独立迁移文件可以新建或整份修订，只需迁移语句与迁移回滚说明；修改已有建表文件须保留完整后态；SQLite 上增量迁移不在空库执行 |
| `skills/merge-executor/SKILL.md` | 整文件协议的类别校验：api JSON 与 database SQL 按本节分流 |
| `skills/change-writer/SKILL.md` | 原型 basename 写法；两类 delta 的写法 |

### 2.119.9 兼容性与已知限制

- **只放宽、不收紧**：0.16.37 下通过的 delta 在本版结论相同；本版新受理的是 2.119.1、2.119.2、2.119.7 所列的三类。唯一新增的拒绝是 2.119.4 的「用增量迁移整份替换建表文件」——这种 delta 在 0.16.37 下本来就因缺建表而被拒，结论未变，只是判词更具体。
- **SQLite 增量迁移只有结构层保证**：不执行，所以发现不了「引用了不存在的列」这类问题。留痕里写明这一点。
- **MySQL 没有声明版本时偏严**：只写在版本条件注释里的迁移语句不算数。需要它算数就声明 `tech_stack.database.version`。
- **回退到 0.16.37**：三类 delta 重新被拒；已经合并落盘的文件不受影响。
- **不涉及**：api 目录下的 YAML；非 OpenAPI JSON 的内容 schema；原型文件的子目录与其他扩展名。

### 2.119.10 实现映射与追溯

| 规则 | 位置 |
|---|---|
| 2.119.1 | `cli/src/lib/non-markdown-delta.ts`：不限根类型的 JSON 解析层、api JSON 分流、按调用方传入的目标原文判断 |
| 2.119.4「目标原文的取值」 | 调用方传入目标原文：`cli/src/lib/change-lint.ts`（L4，已按合并基线恢复首次模式）、`cli/src/lib/merge-direct.ts` 与 `cli/src/lib/merge-amend.ts`（修正路径已按首次合并前的字节重算目标）、`cli/src/lib/baseline-apply.ts` |
| 2.119.5 的公开输出 | `cli/src/lib/change-lint.ts`：降级记录到 `warnings[]` 的投影（`fix_hint` 按原因） |
| 2.119.2～2.119.5 | 同文件：可执行语句识别（按方言）、`validateSqlStructure`、`validateSql` 的 SQLite 分支；`resolveProjectDatabaseDialect` 旁新增版本读取 |
| 2.119.7 | `cli/src/lib/ui-first.ts` 的 `isValidPrototypeBasename`；调用方 `cli/src/commands/check-ui-prototype.ts`、`cli/src/lib/ui-provenance.ts`、`cli/src/lib/change-lint.ts` |

- 需求：AC-LINT-DELTA-01～AC-LINT-DELTA-16。
- 场景：`core-S39-baseline-on-touch.md`「S39 api JSON 与 SQL delta 的内容校验分流（fix-change-lint-delta-false-rejects）」、`core-S35-change-lint.md`「S35 合法 delta 的受理修正（fix-change-lint-delta-false-rejects）」、`core-S09-change-lifecycle.md`「S09 页面原型文件名按已登记模块校验（fix-change-lint-delta-false-rejects）」。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.38 本机测试环境发布（fix-change-lint-delta-false-rejects）」。

## 2.120 分层验收不再因提案缺陷扩大范围；批准方案时间（layered-decl-fail-and-flow-timeline）

> 来源变更：layered-decl-fail-and-flow-timeline（Team 需求池 openlogos #20、#14；决策 C01～C05）。需求见 `core-01-requirements.md`「分层验收声明与起点不可用判失败、批准方案时间需求（layered-decl-fail-and-flow-timeline）」。§2.109.7、§2.109.10、§2.117.3、§2.118.2、§2.118.7 已随本变更修改；§2.109.4、§2.109.6、§2.109.9、§2.109.13、§2.109.14、§2.114.5、§2.114.6、§2.118.1、§2.118.5、§2.118.12 中与本节不一致之处（「声明不可用扩大到按模块」「起点不可用扩大到全量」「按模块限定范围不可用时扩大到全量」「简易档声明不可用不扩大」）以本节为准。分层未开启时的行为、发布级验收不变。

用户的取舍：分层模式下，提案自身的缺陷要被指出并修正，不以多跑用例掩盖（「分层模式下任何情况都不应回退全量，回退全量不解决问题」）。

### 2.120.1 声明不可用判失败

- **判据**：分层开启的提案级验收（final 与切片 checkpoint），提案「受影响场景」声明的状态为 `missing`、`invalid`、`unknown` 或 `scenario_unknown`（§2.109.4 的同一判定，verify 与 change-lint 同源），且声明的共享标志不为真。
- **结论**：门禁 FAIL，`gate.reason` 为 `layered_declaration_unusable`，走 §2.109.10 第 1 条的执行前出口：环境预检通过之后、执行任何预跑命令之前判定；不执行预跑命令、不读取结果文件；验收历史 `result_source` 为 `"none"`；不写 `VERIFY_PASS`，切片 checkpoint 不写本片的 PASS。
- **具体问题**：`layers.declaration` 给出 `status` 与 `detail`——`invalid` 时 `detail` 为各问题以「；」连接，`scenario_unknown` 时为「不存在的场景：」加编号，`missing` 与 `unknown` 时为 `null`。
- **报告**：小节「受影响场景声明不可用 / Affected Scenarios Declaration Unusable」写明原因代码、声明状态、具体问题与修正办法：
  - `missing`：在提案中补「受影响场景」段（脚手架格式见 §2.109.4）；
  - `invalid`：按列出的问题修正；
  - `unknown`：逐个评估后改为 `assessment: assessed`；说不清波及范围时声明 `shared_change: true`；
  - `scenario_unknown`：删除或更正列出的场景编号。
- **已识别场景照常计算**：`layers.affected.scenarios` 照常列出已识别场景与 delta 触及场景，供修正时参考；它们不会被执行。
- 两个档位的结论、原因代码与报告相同。

### 2.120.2 提案起点不可用判失败

- **判据**：分层开启、有活跃提案，`resolveProposalChangedFiles`（§2.96.6）返回 `not_git_repository`、`base_ref_missing`、`base_ref_unreachable` 或 `diff_failed`，且声明的共享标志不为真。
- **结论**：门禁 FAIL，`gate.reason` 为 `layered_base_ref_unavailable`，走同一执行前出口。
- **起点原因**：`layers.base_ref` 为 `{ code, detail }`，`code` 取上面四者之一，`detail` 沿用 §2.96.6 与 §2.111 的说明文字（含超时、本地缺对象等证据）。起点可用、或没有活跃提案时该键不出现。
- **处理办法**（报告小节「提案起点不可用 / Proposal Base Unavailable」按 `code` 给出）：
  - `diff_failed`：重新验收；持续失败时检查本地仓库状态；
  - `base_ref_unreachable`：先取回该提交（如 `git fetch`），验收本身不从远端取回对象（§2.111）；
  - `base_ref_missing`、`not_git_repository`：本提案无法分层验收，关闭分层验收（`openlogos layered disable`，按宿主审批规则执行）后再验收，或声明 `shared_change: true`。
- **不改写 guard、不连接远端**。
- 起点不可用时没有改动文件：`layers.shared_paths` 不出现；C、已识别场景与 delta 触及场景照常计算。

### 2.120.3 共享标志优先

声明的共享标志为真（§2.109.4 的独立采信：YAML 可解析且 `shared_change` 是布尔值 `true`，不要求声明 `usable`）时，按 §2.109.7 扩大到全量（`shared_change_declared`），不判 §2.120.1 与 §2.120.2 的失败。作者主动要求全量时，不需要起点与场景清单。

### 2.120.3A 判失败时 `layers` 的取值

- `layers.expansion.level` 为 `"none"`，`reasons` 为空数组。
- `layers.changed`、`layers.affected`、`layers.main_path`、`layers.total` 照常给出能算出的结果；`layers.execution` 与 `layers.total` 相同（未执行）。
- `layers.declaration`、`layers.base_ref` 按 §2.120.1、§2.120.2。

### 2.120.4 计次与优先级

- 优先级见 §2.109.10：环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`。起点与声明在主链路与空集合之前：它们不成立时集合本身不可信。
- `layered_base_ref_unavailable` 免计次（§2.117.3）；`layered_declaration_unusable` 照常计次。

### 2.120.5 change-lint 的提示

`affected_scenarios_missing`、`affected_scenarios_unknown` 仍为警告（不计违规、不改退出码、不挡 merge）——change-lint 不读取分层开关，分层未开启的项目不应被拦。提示文字改为：

- `affected_scenarios_missing`：「缺少『受影响场景』段；分层验收开启时，提案级验收将判 FAIL（layered_declaration_unusable）」；
- `affected_scenarios_unknown`：「受影响场景声明为『无法评估』（assessment: unknown）；分层验收开启时，提案级验收将判 FAIL。请逐个评估后改为 assessed，说不清波及范围时声明 shared_change: true」。

### 2.120.6 档位

0.16.39 起两个档位的扩大规则与门禁原因曾一度相同。自 0.16.40（layered-two-tier-scope，§2.121）起：§2.120.1～§2.120.4 的两种判失败只适用于完整档；简易档不评估受影响场景，不读声明与提案起点，不判这两种失败，提案集合为 C ∪ MP。`openlogos layered enable --lite`、配置字段 `tier` 与 `layered status` 的输出结构不变；`--proposal-only` 删除。

### 2.120.7 批准方案时间（`PLAN_APPROVED.approved_at`）

- `openlogos next --auto` 消费 plan-exit 门（`ready-to-delta`）时，`PLAN_APPROVED` 不存在则写入一行 JSON：

  ```json
  {"schema":"openlogos/plan-approved@1","approved_at":"<ISO 8601>"}
  ```

  `approved_at` 取写入时刻（`new Date().toISOString()`）。
- `PLAN_APPROVED` 已存在（旧版写入的空文件、渲染面板写入的 UI provenance body）时不改写。
- **读取方不变**：`PLAN_APPROVED` 的存在性仍是 plan-exit 已过的状态源；`readPlanApproved` 对该 body 读出 `present: true`、`empty: false`，没有 `ui_prototype_rendered`，`classifyProvenance` 判 `legacy`——与空文件相同，merge 前 UI provenance 走 advisory 分支，不进严格事务门。
- **用途**：Team 按远端提交中的流程标记还原提案阶段时间线，「写规格」阶段的开始时间取 `PLAN_APPROVED.approved_at`。
- 单独使用 OpenLogos CLI 时，只有首次消费 plan-exit（`next --auto`）会创建带时间的标记；其他写入方（RunLogos 渲染面板写入的原型确认记录、driver 补写）按 §2.124.1 的内容约定同样带 `approved_at`，CLI 随后遇到这些已有标记时保留其字节。人工推进且没有其他写入方的提案没有 `PLAN_APPROVED`，与此前相同。
- **内容约定**（flow-marker-timestamps）：`approved_at` 与可选 `requested_at` 是所有写入方都须遵守的 `PLAN_APPROVED` 内容约定，带原型确认信息的写入与改写保留规则见 §2.124.1～§2.124.2；本节 `next --auto` 的写入行为不变。

### 2.120.8 兼容性与已知限制

- 已开启分层验收的项目（含本仓、RunLogos）：声明不可用或提案起点不可用的提案，0.16.38 及之前扩大范围后可能通过，0.16.39 起判 FAIL。
- 不是 git 仓库、或 guard 缺 `baseRef` 的提案在分层开启时无法通过提案级验收，只能关闭分层验收或声明 `shared_change: true`；openlogos 没有重写 `baseRef` 的命令。
- 验收历史中旧记录的 `expansion.reasons`（含按模块的原因代码）与 `warnings` 中的 `layered_declaration_not_expanded` 原样有效，读取方不受影响。
- 渲染面板（RunLogos）写入的 UI provenance body 由写入方按 §2.124.1 的内容约定带 `approved_at`（RunLogos 提案 plan-approved-record-approved-at）；openlogos 自身带原型确认信息的写入分支自 0.16.44 起同样带时间（§2.124.2）。

### 2.120.9 实现映射与追溯

| 规则 | 位置 |
|---|---|
| 2.120.1～2.120.3A | `cli/src/lib/layered-verify.ts` `computeLayeredPlan`：删除第 2 级与简易档的不扩大分支；`mainPathBlock` 增加两个原因与优先级；`layers.base_ref` |
| 2.120.1～2.120.4 | `cli/src/commands/verify.ts`：`preRunGateBlock`、报告小节（`renderLayeredScopeSection`）、免计次集合、删除 `layered_declaration_not_expanded` 警告 |
| 2.118.7 | `cli/src/commands/layered.ts`：`plan.gate_block` 取值 |
| 2.120.5 | `cli/src/lib/change-lint.ts` 两条警告文字 |
| 2.120.6 | `cli/src/commands/init.ts` 生成指令中简易档一句 |
| 2.120.7 | `cli/src/lib/ui-provenance.ts` `writePlanApprovedMarker`（调用方 `cli/src/commands/next.ts` `writePlanApproved`） |
| JSON | `spec/schema/verify.schema.json`：`gate.reason` 枚举、`layers.base_ref` |

- 需求：AC-LAYERED-STRICT-01～12、AC-PLAN-APPROVED-AT-01～03；修改 AC-LAYERED-LITE-01、04、05。
- 场景：`core-S13-verify-results.md`「S13 分层验收：声明不可用与提案起点不可用判失败（layered-decl-fail-and-flow-timeline）」；`core-S09-change-lifecycle.md`、`core-S09-change-management.md`、`core-S35-change-lint.md` 的对应修改。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.39 本机测试环境发布（layered-decl-fail-and-flow-timeline）」。

## 2.121 分层验收两档：简易档只跑本提案与主链路，完整档只执行有 delta 的场景（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（Team 需求池 openlogos #22；决策 C01～C05）。需求见 `core-01-requirements.md`「分层验收两档语义纠正需求（layered-two-tier-scope）」。§2.118.1、§2.120.6 已随本变更修改；§2.109.5、§2.109.6、§2.109.9、§2.113.1、§2.113.3、§2.113.6、§2.114.2、§2.118.2～§2.118.7、§2.118.9、§2.118.10、§2.120.1～§2.120.4 中与本节不一致之处以本节为准。分层未开启时的行为、发布级验收不变。

用户的取舍（2026-12-03）：「分层验收就两个模式：简易版和完整版。简易版就是只跑『本提案 + 主链路』，完整版会把相关场景用例跑一遍」；「写提案时就应该只声明真正受影响的场景，不应该把没有相关 delta 的场景也算进来」。

### 2.121.1 两个档位

| 档位 | 提案集合 P | 受影响场景 | 声明与提案起点 |
|---|---|---|---|
| 简易档（`tier: "lite"`） | C ∪ MP | 不评估 | 不读取；不判 §2.120.1、§2.120.2 的失败 |
| 完整档（`tier: "full"`，缺省） | C ∪ A′ ∪ MP | A′ 只取有 delta 的场景与共享路径覆盖的场景 | 照 §2.120：不可用时判失败，`shared_change: true` 时全量 |

- C、MP 的定义与来源不变：C 为经校验的 `SPEC_MERGED.test_change_set`；MP 为测试规格「主链路用例」小节的用例（§2.109.3），独立收集。
- 没有活跃提案时两档都扩大到全量（`no_active_change`），同 0.16.39。
- 集合为空（§2.118.4）、主链路结构错误与超限（§2.109.10）、`test_change_set_invalid` 的执行前判定两档都照常适用。

### 2.121.2 简易档

- **集合**：有活跃提案时 P = C ∪ MP。`layers.expansion` 为 `{level: "none", reasons: []}`；声明（包括 `shared_change: true`）不影响简易档的集合。需要全量时改用完整档并声明 `shared_change: true`，或执行 `openlogos verify --release`。
- **不评估受影响场景**：有活跃提案时 `layers.affected` 为 `{count: 0, ids: [], scenarios: []}`；`layers.declaration` 为 `{status: "not_evaluated", detail: null}`（`not_evaluated` 为新增取值）。验收报告「验收范围」写明「简易档不评估受影响场景，相关场景由完整档或发布级验收覆盖」。
- **不读声明与提案起点**：简易档的分层选集不读取 `proposal.md` 的「受影响场景」段，不调用 `resolveProposalChangedFiles`（§2.96.6），不计算改动文件。因此：
  - 不判 `layered_declaration_unusable` 与 `layered_base_ref_unavailable`；
  - `layers.base_ref`、`layers.shared_paths` 不出现；
  - 不给出 `layered_shared_change_unverified`、`layered_coverage_declaration_unusable` 两条警告。
- **执行前原因**：只剩 `test_change_set_invalid` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`（P 为空：本提案没有用例且没有主链路用例）。主链路问题恒为阻塞，原「只跑本提案用例」下降为提示的规则（§2.118.3、§2.118.6）随之删除。
- **集合预览与提案名**：`openlogos layered status` 的 `plan` 以 guard 的 `activeChange` 取活跃提案名（提案目录存在时），不再为取名调用 `resolveProposalChangedFiles`。未启用按模块限定范围时，简易档的预览与正式验收都不发出提案起点差异的 git 调用。

### 2.121.3 完整档

- **A′ 的取值**：AS 中 `sources` 含 `delta` 或 `shared_path` 的场景的全部自动化用例。
  - `delta`：本提案 delta 改到该场景的场景文档，或新增、修改、删除了该场景测试用例文档中的用例（§2.109.5 的既有判定不变）。
  - `shared_path`：项目在 `verify.layered.shared_paths` 中为被本提案改动的文件配置的覆盖场景（§2.114.3）。改动命中该路径时，即使本提案没有该场景的 delta 也整场纳入——这是用户确认的唯一例外（C03）：覆盖声明由项目在提案之前配置，不是提案作者的声明。
- **只来自声明的场景**（`sources` 恰为 `["declared"]`）：在 `layers.affected.scenarios` 中照常列出，用例不并入 `layers.affected.ids`，不额外纳入 P。同一场景中属于本提案（C）或主链路（MP）的用例照常经 C、MP 入选执行。报告在「验收范围」中单列这些场景，写「该声明未额外纳入用例」，不写「本次未执行」。
- **其余规则不变**：§2.120 的两种判失败、`shared_change: true` 与没有活跃提案时的全量、共享路径没有覆盖时的警告（§2.114.2）、改动文件与起点的读取。

### 2.121.4 切片 checkpoint

- `verify_scope` 为 `baseline`：基线部分为「本档位的 P 去掉本提案用例，再去掉 pending」——简易档即 MP 去掉 pending；完整档即 A′ ∪ MP 去掉 pending。扩大到全量时基线部分与分层未开启时相同。
- `verify_scope` 为 `owned`：不受档位影响。
- final verify 的执行集合 E 等于 P。

### 2.121.5 删除 `--proposal-only` 与旧字段的兼容

- **参数**：`openlogos layered enable` 不再接受 `--proposal-only`。该参数出现在任何 `openlogos layered` 子命令上都是用法错误（退出码与既有用法错误相同，不写文件），错误信息说明该参数已删除。
- **写入**：`openlogos layered enable --lite` 写入 `enabled: true`、`tier: "lite"`，并删除残留的 `proposal_only` 键；不带参数的 `enable` 写回 `tier: "full"` 并删除该键（同既有规则）；`disable` 只写 `enabled: false`，不动其他键。
- **读取**：`proposal_only` 在任何档位都不生效，执行集合只由 `tier` 决定。字段为 `true` 时，verify 与 `layered status` 给出警告 `layered_proposal_only_ignored`（`{code, ids: [], tier}`，`tier` 为实际档位），文本写明「旧字段 proposal_only 已忽略，本次按<实际档位>执行」。旧配置中该字段只在 `tier: "lite"` 时生效，因此用过它的项目都按简易档执行；`tier: "full"` 或缺省时照旧是完整档。字段取值非法时只给这条警告，不再给 `layered_config_invalid`。
- **输出兼容**：`layers.proposal_only`、`layered status` 的 `config.proposal_only` 与 `plan.proposal_only` 保留、恒为 `false`；验收历史的 `layers` 摘要不变。`layered_field_invalid`（§2.118.6）不再检查 `verify.layered.proposal_only`。

### 2.121.6 与按模块限定范围并存

简易档对声明与起点的免读只针对分层选集。按模块限定范围（§2.96）按 §2.96.2 的既有顺序照旧计算：

1. 传入 `--all`：直接取全部已登记模块（`data.scope.mode` 为 `"all"`），不读提案起点、不回落；
2. 未传 `--all`、且项目登记了多于一个模块且至少一个模块声明了非空 `modules[].paths`（与是否配置 `verify.modules` 的模块命令无关）：读取提案起点，起点不可用时按既有规则回落（`data.scope.mode` 为 `"fallback-full"`）；
3. 其余情况（单模块，即使配置了 `verify.modules.core`；或没有任何模块声明 `paths`）：未启用，不计算模块范围、不读提案起点、没有 `data.scope`。

模块范围只决定 `data.scope`、命令组与 `owned` checkpoint 的范围内用例，不改变简易档的集合，不判失败。命令组：未传 `--all` 时简易档取 P 中用例所属模块的命令组；传入 `--all` 时为全部已登记模块，沿用既有规则。`plan.eligible_test_ids` 与正式验收的执行集合一致。

### 2.121.7 change-lint 的提示

- 新增警告 `affected_scenarios_without_delta`：「受影响场景」段可用（`assessment: assessed`），且 `scenarios` 中有场景不在本提案 delta 触及的场景之内时给出，`scenarios` 列出这些编号。不计违规、不改退出码、不挡 merge。
- 「delta 触及」与 verify 共用同一条规则（§2.109.5）：改了该场景的场景文档；或逐份测试用例文档比较前后的用例行，有用例被新增、修改或删除。只改主链路小节、覆盖说明、追溯表、导言的测试用例文档不算触及。共用的是这条逐文档比较规则，不是某个函数的回退行为：
  - change-lint 在三个阶段都按用例行比较：首次合并前，用 L4 已有的合成后态测试文档与合成前字节（与 L4 测试 ID 检查同一次合成）；`SPEC_MERGED` 之后，用已合并的测试变更集；修正待应用时，用合并基线叠加修正后 delta 的有效视图。
  - verify 侧的 `layeredDeltaTouchedScenarioIds` 保留既有的回退：提案尚未合并、测试变更集无效或无法逐份文档判断时，有这份文档的 delta 即并入（§2.109.5，UT-S13-303 不变）。
  - 因此同一份「只新增主链路小节」的测试 delta，在合并前 change-lint 判为未触及并给出警告（UT-S35-248），verify 在未合并时仍按文件名并入（UT-S13-303）；合并之后两侧一致。
- 提示文字：「受影响场景声明中的 <编号> 没有本提案的 delta：完整档不会为它额外执行用例，简易档不评估受影响场景。只声明有 delta 的场景；确实受波及而没有改动规格或测试时，补对应的 delta，或声明 `shared_change: true`」。

### 2.121.8 指引、提示与报告

- **生成指令**（`spec/agents-md.md`「分层验收开关的生成指令：简易档」）：简易档只执行本提案用例与主链路用例；完整档另执行有 delta 的受影响场景；不再出现 `--proposal-only`。layered-status-enable 规定的那一段逐字不变。
- **guard 审批提示**（`spec/pretooluse-guard.md`「分层验收开关的档位参数」）：`enable --lite` 的提示写明简易档的范围；删除 `--proposal-only` 的提示分支——命令中出现该参数时按带不带 `--lite` 选择提示，由 CLI 报告用法错误。受限类别 `layered-enable` 不变。
- **change-writer 技能**：「受影响场景」段只声明有 delta 的场景；说明简易档不使用该段决定集合，完整档只执行有 delta 的场景。
- **报告**：级别标签不变（完整档「提案级（分层）」、简易档「提案级（简易）」）；「只跑本提案用例」一行删除；简易档写「简易档不评估受影响场景」；完整档单列只来自声明的场景。

### 2.121.9 兼容性与已知限制

- 已开启简易档的项目（含本仓）：提案级验收不再执行受影响场景的用例，回归更多依赖主链路与发布级验收。
- 已开启完整档的项目：只来自声明的场景不再整场执行；需要回归它们时补对应 delta，或声明 `shared_change: true`。
- 简易档的提案在声明写坏、起点不可用时不再判失败；完整档仍判失败。
- 验收历史中旧记录的 `layers` 摘要原样有效。

### 2.121.10 实现映射与追溯

| 规则 | 位置 |
|---|---|
| 2.121.1～2.121.4 | `cli/src/lib/layered-verify.ts` `computeLayeredPlan`：按档位取 P；简易档跳过声明、起点与受影响场景；完整档 A′ 按来源过滤 |
| 2.121.2 集合预览 | `cli/src/commands/verify.ts` `previewLayeredPlan`：以 guard 的 `activeChange` 取名 |
| 2.121.5 | `cli/src/lib/verify-config.ts`（`normalizeLayeredConfig`）、`cli/src/lib/layered-check.ts`、`cli/src/commands/layered.ts`、`cli/src/index.ts`；`spec/logos.config.schema.json` |
| 2.121.2、2.121.3 报告与 JSON | `cli/src/commands/verify.ts`；`spec/schema/verify.schema.json`（`declaration.status` 新增 `not_evaluated`） |
| 2.121.7 | `cli/src/lib/change-lint.ts` |
| 2.121.8 | `cli/src/commands/init.ts`、`plugin/bin/guard-check` 及各宿主 guard 副本、`skills/change-writer/SKILL.md` |

- 需求：AC-LAYERED-TWO-TIER-01～12；修改 AC-LAYERED-LITE-03、06。
- 场景：`core-S13-verify-results.md`「S13 分层验收两档（layered-two-tier-scope）」；`core-S09-change-management.md`、`core-S35-change-lint.md`、`core-S32-slice-planning.md` 的对应各节。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.40 本机测试环境发布（layered-two-tier-scope）」。

## 2.122 按清单选文件扩展到 jest 与 JUnit（test-runners-jest-junit）

> 来源变更：test-runners-jest-junit（Team 需求池 openlogos #16、#17；决策 C01～C04）。需求见 `core-01-requirements.md`「按清单选文件扩展到 jest 与 JUnit 需求（test-runners-jest-junit）」。本节扩展 §2.112 的入口模板范围；§2.112.7 中「模板覆盖 vitest 与 pytest」及 §2.112.9 第 6 条与本节不一致之处以本节为准。`openlogos select-tests` 命令（§2.112.1～§2.112.6）不变。

### 2.122.1 范围

| 框架 | 入口 | 文件内筛选 | 结果上报 |
|---|---|---|---|
| jest | Node 入口：收窄时把选中文件的真实路径以 `--runTestsByPath` 交给 jest | jest 测试环境：收集完成后按叶用例本名标记跳过 | TypeScript reporter 模板（既有） |
| JUnit 5、经 Vintage 引擎的 JUnit 4（Maven / Gradle） | Node 入口：始终执行项目原测试命令，不传类或方法参数；收窄时只经环境变量启用过滤器 | JUnit Platform 发现后过滤器：按测试方法本名的编号筛选 | JUnit Platform 结果监听器（新增） |

模板原文见 `spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」。不做：TestNG、Kotlin 测试、不接 JUnit Platform 的原生 JUnit 4 运行方式（RunListener、surefire-junit4、Gradle `useJUnit()`）、jest `projects` 多项目配置。

### 2.122.2 共同规则

§2.112.7 的入口规则对三个新入口同样适用：

1. 入口自己解析 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`。没有清单：执行原测试命令。
2. 空清单：不调用选文件命令，不启动测试框架或构建工具；把结果文件清空为零行；以 0 退出。
3. 非空清单：以参数数组执行 `openlogos select-tests … --format json`。命令不可用、`narrowed` 不为 `true` 或 `files` 为空：执行原测试命令。
4. 已收窄：jest 把选中文件交给 jest；Java 入口不传文件或类。两者都把选中文件以 JSON 放进 `OPENLOGOS_SELECTED_TEST_FILES`，它的存在表示本次已收窄，文件内筛选据此启用。
5. 一次启动的完整负载——作为参数传入的路径与经 `OPENLOGOS_SELECTED_TEST_FILES` 传入的文件列表——合计超过保守上限（Windows 30000 个字符，其余平台 200000 个字符）：执行原测试命令（评审 delta-r1 F5）。
6. 每次启动测试框架之前入口清空结果文件一次，并设置 `OPENLOGOS_TEST_RESULTS_RESET=1`；reporter 见到它只追加。
7. reporter 不按清单丢弃结果。

三个入口都是 Node 脚本：运行 `openlogos` 的机器必有 Node。

### 2.122.3 jest：选文件

- 入口把每个选中文件换成真实路径（解析符号链接后），作为独立参数交给 `--runTestsByPath`：jest 只加载这些文件，并仍以自己的发现规则（`testMatch` / `testRegex`、`testPathIgnorePatterns`）检查，被项目忽略的文件不会被加载。不用位置参数的路径正则（评审 delta-r1 F3）：jest 以忽略大小写的方式编译它，在区分大小写的文件系统上，只选 `tests/a.test.js` 也会加载 `tests/A.test.js`，其模块顶层代码会执行。
- 选中但不在 jest 发现范围内的文件不会被加载；全部如此时 jest 以「没有找到测试」非零退出，按 §2.109.8 既有规则计入退出状态。
- 原测试命令中不能带测试路径、`-t` / `--testNamePattern`。

### 2.122.4 jest：文件内筛选

- 不用 `-t`：它作用在「分组名 + 用例名」的完整名称上，分组名带清单内编号时会连带选中组内其他用例（这是 0.16.31 没有提供 jest 模板的原因）。
- 模板提供一个 jest 测试环境，扩展项目原来的测试环境（缺省 `jest-environment-node`，模板常量可改为 `jest-environment-jsdom` 等）。基类兼容两种导出形态：jest 28 起测试环境模块以 `TestEnvironment`（与 `default`）导出构造函数，jest 27 直接导出构造函数（评审 delta-r1 F4）；取不到构造函数时在加载时报错。在 jest-circus 的 `run_start` 事件——收集完成之后、任何用例与钩子运行之前——遍历用例树：叶用例自己名称中的第一个编号（OpenLogos 的 UT/ST 编号语法，同 vitest runner）不在清单内的、名称中没有编号的，标记为跳过；其下已没有要运行的用例的分组整组跳过，它的 `beforeAll` / `afterAll` 也不运行。`test.todo` 保持原样；`test.each` 按格式化后的名称判断。
- **文件级环境声明**（评审 delta-r1 F1）：jest 优先使用测试文件头部 `@jest-environment` 指定的环境，指向原生环境的文件不经过模板，收窄时其中清单外的用例照样执行。接入时逐个处理：与 `BASE_ENVIRONMENT` 相同的冗余声明删除；确实需要不同环境的，另复制一份模板并把 `BASE_ENVIRONMENT` 改为该环境，文件头改为指向它。
- 只在已收窄时筛选。
- 结果上报沿用 TypeScript reporter 模板；jest 缺省按文件隔离执行，结果文件由入口清空一次（§2.112.7）。
- 需要 jest-circus（jest 27 起的缺省测试运行器）。

### 2.122.5 Java：编号约定

- 编号写在测试方法本名里，用下划线形态（`UT_S01_01_detectProjectName`、`test_UT_S01_01_…`）。编号前不能紧跟字母或数字（`testUT_S01_01` 不识别），与 `select-tests` 的下划线规则（§2.112.4）一致。
- 编号形态与 Python 模板相同：`(UT|ST)_S<两位数字>_<两到三位数字>`，取方法名中的第一个，下划线换回连字符。
- 不看类名、`@DisplayName` 与参数化后的显示名。
- `select-tests` 的 `--include` 写成测试类的文件名 glob（如 `*Test.java`、`*Tests.java`）；`sourceRoots.test` 应含测试源码根（如 `src/test/java`）。

### 2.122.6 Java：结果监听器

- 一个 JUnit Platform `TestExecutionListener`，放在测试源码中，经 ServiceLoader 注册（`META-INF/services/org.junit.platform.launcher.TestExecutionListener`）。JUnit 5 与经 Vintage 引擎的 JUnit 4 用例都经过它。
- 测试模板方法（参数化、重复测试、测试工厂）是带方法编号的容器：它自身的失败与中止——例如 `@TestFactory` 在生成动态用例时抛错，此时可能一个调用都还没有——归入该编号（评审 delta-r1 F2）；正常完成的容器不单独贡献结果，由它生成的各次调用上报。
- 成功记 `pass`，失败记 `fail`（异常文字写 `error`），假设不成立与 `@Disabled` 记 `skip`（原因写 `detail`）。方法本名里提取不出编号的用例不上报。
- 同一编号在一次测试计划中的多次调用（参数化、重复测试）合并为一行，在测试计划结束时写出：任一次失败即 `fail`，否则任一次通过即 `pass`，否则 `skip`。verify 对同一编号只取最新一行（`spec/test-results.md`「归一化规则」），逐次各写一行会让后一次的通过掩盖前一次的失败。
- 测试计划开始时清空结果文件；`OPENLOGOS_TEST_RESULTS_RESET=1` 时只追加。
- 结果路径为模板常量（缺省 `logos/resources/verify/test-results.jsonl`，相对于测试进程的工作目录，单模块项目即项目根）。

### 2.122.7 Java：按清单筛选

- 一个 JUnit Platform `PostDiscoveryFilter`，经 ServiceLoader 注册（`META-INF/services/org.junit.platform.launcher.PostDiscoveryFilter`），只在已收窄时生效；清单由不依赖第三方库的最小 JSON 字符串数组解析读取，不是合法的非空字符串数组时不筛选。
- **按描述符的来源判断，不按「测试 / 容器」类型。** 来源为方法（`MethodSource`）的描述符——普通测试方法，以及 `@ParameterizedTest`、`@RepeatedTest`、`@TestFactory` 这类在发现阶段表现为容器、执行阶段才生成调用的测试模板方法——一律按方法本名的编号筛选，清单外与没有编号的排除。模板方法被排除后其调用不会生成，方法体一次也不执行。
- 类、`@Nested` 嵌套类与引擎根这类结构容器放行；其下已没有测试时由 JUnit Platform 剪掉，类级的 `@BeforeAll` 不运行。
- 编号提取与结果监听器使用同一个函数。

### 2.122.8 Java：Maven 与 Gradle 入口

- 一个 Node 入口同时适用于 Maven 与 Gradle，只有原测试命令常量不同。
- **不向构建工具传类或方法参数。** surefire 的 `-Dtest` 优先于项目自己的 `includes` / `excludes`，会启动 POM 中已排除的类；Gradle 的 `--tests` 同样改变测试选择。入口始终执行项目原测试命令，项目原有的测试发现与排除规则就是上界，收窄只发生在过滤器里、在这个上界之内。代价：构建工具仍编译并发现全部测试类，省下的是清单外用例的执行时间。
- **Gradle 的原测试命令必须带 `--rerun`**（Gradle 7.6 起支持），收窄与执行原测试命令两个分支相同。清单经环境变量传入、结果文件也不是测试任务的输出，不带它时 Gradle 可能判定测试任务已是最新而跳过执行，留下入口刚清空的空结果。Maven surefire 每次都执行，不需要额外参数。
- Windows 上 `mvn` / `gradle` 是 `.cmd` / `.bat`，入口经 shell 启动它们；传入的只有项目配置中的常量，不含测试文件路径。

### 2.122.9 Java：接入前提

1. 测试任务使用 JUnit Platform：Maven surefire 2.22 及以上在类路径上有 Platform 引擎时自动使用；Gradle 测试任务配置 `useJUnitPlatform()`，从原生 JUnit 4 迁移的项目把 `useJUnit()` 改为 `useJUnitPlatform()`。
2. `junit-platform-launcher` 在测试编译与运行类路径上都可见（监听器与过滤器在测试编译期就引用它的类型）：Maven 以 `test` scope 声明；Gradle 以 `testImplementation` 声明，不能只用 `testRuntimeOnly`；版本经 `junit-bom` 与项目现有 JUnit 对齐。
3. JUnit 4 项目另加 `junit-vintage-engine`（运行时即可），JUnit 4 用例经它在 Platform 上运行（决策 C03）。
4. 三个类（结果监听器、发现后过滤器、清单解析）放进测试源码，两个注册文件放进测试资源；测试的发现与排除配置不改。
5. 接入时按需补齐上述依赖与构建配置；两个扩展经 ServiceLoader 注册，不需要在构建脚本中登记。

### 2.122.10 code-implementor

code-implementor 技能第四步按项目的测试框架生成入口：jest 项目生成 Node 入口、jest 测试环境并修改 jest 配置的 `testEnvironment`；Maven / Gradle 的 Java 项目生成 Node 入口、结果监听器、发现后过滤器、清单解析与两个注册文件，并按 §2.122.9 补齐测试依赖与测试任务配置；把 verify 的测试命令指向入口。

### 2.122.11 已知限制

1. 三个入口的 Windows 分支没有在本仓执行验证。
2. jest：`projects` 多项目配置、`testRunner` 不是 jest-circus 的项目不在模板范围内；文件头 `@jest-environment` 指向原生环境、未按 §2.122.4 处理的文件，收窄时不筛选。模板在 jest 27 与 jest 30 上执行验证。
3. Java 编号只识别 `UT_S01_01` 这类形态（同 Python）；`UT-JSON-3`、`ST-S27-EX-1` 这类编号无法写进方法名。
4. Java 收窄不减少编译与类发现，只减少执行。
5. Gradle 7.6 以下不支持 `--rerun`，不在模板范围内。
6. 多模块 Maven / Gradle 项目：测试进程的工作目录是各模块目录，监听器的结果路径常量须改为指向项目根的相对路径；各模块的结果只有经入口启动才能全部保留。
7. Gradle `maxParallelForks` 大于 1 时，多个测试进程各自开始测试计划，只有经入口启动（只追加）才能保留全部结果。

### 2.122.12 实现映射与追溯

- 规范：`spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」（模板原文）、「按清单选文件的测试入口（select-eligible-test-files）」导言与已知限制、「分层验收简易档 > 存量项目怎么才能真的省时」。
- 技能：`skills/code-implementor/SKILL.md`、`SKILL.en.md` 第四步。
- 不改：`cli/src/commands/select-tests.ts`、`cli/src/commands/verify.ts`。
- 验收环境：`logos/logos.config.json` 的 `verify.requirements.commands` 登记 `java`、`mvn`、`gradle`；cli 开发依赖加入 jest。
- 需求：AC-TEST-RUNNERS-01～13。场景：`core-S13-verify-results.md`「S13 按清单选文件：jest 与 JUnit（test-runners-jest-junit）」。测试：`core-S13-test-cases.md`「S13 按清单选文件：jest 与 JUnit 测试（test-runners-jest-junit）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.41 jest 与 JUnit 入口安装态 smoke」。

## 2.123 合并目标保护与漂移自愈（merged-target-protection）

> 来源变更：merged-target-protection（openlogos #26；决策 C01～C10）。需求见「合并目标保护需求」（AC-MERGED-TARGET-01～13）；场景见 S09「合并目标漂移的拦截与自愈」。本节修改 §2.69.2（合并基线新增 `after.git_blob`、修正记录新增 `drift`）、§2.69.4.3 与 §2.69.4.5（预期前态预检与标记恢复）、§2.69.4.6（拒绝边界 ③ 只针对不可采用的漂移）与 §2.69.4.8；与本节不一致处以本节为准。

### 2.123.1 合并后内容

- 首次合并与每次增量修正成功时，`merge_baseline.targets[]` 每一项按本次写入的字节记 `after_sha256`，并以 `git hash-object -w` 写入对象库、记 `after.git_blob`。只写对象库，不改工作区、索引与引用；失败时记 `null`，合并照常成功。
- 自动采用的漂移目标（§2.123.2）：`after.git_blob` 记该目标当前字节（即新合成结果）。
- 读回时以 `after_sha256` 复核，不符视为不可用。

### 2.123.2 漂移分类（merge 与 status 同一只读判定）

漂移指合并目标的当前字节 sha256 ≠ `after_sha256`。分类先看当前 delta 摘要是否等于记录摘要，再决定需要读取哪些字节（评审 delta-r1 F3）：

- **摘要已变**：对每个漂移目标，以「基线 before（首次 MODIFY，读回并复核）或空前态（首次 CREATE）+ 当前 delta」经 `composeTargetBytes` 重新合成。当前字节等于合成字节：**可采用**；否则：**不可采用**。首次 MODIFY 的基线 before 不可读时无法合成，该目标计为不可采用（列入 `drift_blocked`，拒绝边界仍按 §2.69.4.6 的既有顺序先命中 ③）；随后的 `--restore-drift` 需要写回新合成结果，在 ② 以 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝。
- **摘要未变**：不重新合成、不读基线 before；漂移目标一律**不可采用**（以未变的 delta 合成的结果就是合并后内容，当前字节与之不同）。写回需要的是合并后内容，按 §2.123.5 的来源顺序取得。

`openlogos merge` 与 `status` 的 `spec_amend` 投影（§2.123.7）调用同一实现。

### 2.123.3 merge 的漂移处理

| 情形 | 不带选项 | 带 `--restore-drift` |
|---|---|---|
| 无漂移，delta 摘要 = 记录摘要 | `already-merged`，零写入 | 同左 |
| 无漂移，摘要已变 | 增量修正，`amended` | 同左（与不带选项相同） |
| 全部漂移可采用，摘要已变 | 增量修正，`amended`；可采用目标不写入、计入 `drift.adopted` | 同左 |
| 存在不可采用的漂移，摘要已变 | `MERGE_AMEND_DRIFT`（零副作用；message 提示 `--restore-drift`） | `drift-restored`：为不可采用的目标制作补丁（§2.123.4），再与本次修正同一事务按 delta 写回；可采用目标照常采用 |
| 存在漂移，摘要未变 | `already-merged`，零写入（摘要短路，与既有行为相同；`status` 的 `drift_blocked` 列出漂移目标） | `drift-restored`：制作补丁后写回合并后内容 |

摘要未变时漂移必然不可采用：以未变的 delta 重新合成的字节即合并后内容，当前字节与之相同就不算漂移。

- `--restore-drift` 在 delta 摘要短路之前处理；delta 摘要未变时，不可采用的目标写回合并后内容（§2.123.5 的来源顺序；四种来源都不可用时以 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝、零副作用），摘要变化时写回新合成结果（只需要基线 before 或空前态，合并后内容只用于制作补丁，不可得时不拒绝）。
- 发生写回时：结果为 `drift-restored`；验收与交付标记的失效集合与增量修正相同（`AMEND_INVALIDATED_MARKERS`）；`amendments` 追加一条，`drift` 记 `adopted`、`restored`、`patches`。
- 写回目标的预期前态为制作补丁时读到的 sha256（§2.123.4）。

### 2.123.4 补丁

- 路径：`<提案目录>/reviews/drift/<修正序号>/<目标路径>.<直接改动后内容 sha256 前 12 位>.patch`；修正序号为本次修正追加后在 `amendments` 中的序号（从 1 起）。同名文件已存在时不覆盖（同名即同一内容，直接复用）。
- 内容：合并后内容（§2.123.5）到当前内容的统一差异；合并后内容不可得，或任一侧不能无损表示为文本差异（非合法 UTF-8、含 NUL，或 git 给出二进制差异提示）时，存一行说明（以 `# openlogos drift snapshot` 开头）加当前内容原字节，去掉首行即逐字节取回直接改动（评审 code-r1 F3）。
- 修正记录 `drift.patches` 逐目标引用补丁路径。

### 2.123.5 合并后内容的来源顺序

合并后内容只在两处使用：摘要未变时作为 `--restore-drift` 的写回内容；任何时候作为补丁的差异起点（§2.123.4）。前一种来源可用即不再往下：

1. `after.git_blob`，读回后以 `after_sha256` 复核；
2. 当前 delta 摘要等于记录摘要时，以 `composeTargetBytes` 重建（首次 MODIFY 用可读且复核通过的基线 before，首次 CREATE 用空前态），命中 `after_sha256` 才采信；基线 before 不可读时跳过本步，不因此拒绝；
3. git 暂存区与 HEAD 中该路径哈希等于 `after_sha256` 的版本；
4. 都不可用：
   - 摘要未变、需要写回：以 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝（零副作用），message 说明合并后内容的四种来源都不可用；
   - 摘要已变：写回用新合成结果，不需要合并后内容；补丁存当前内容全文，`drift-restored` 照常返回。

不为旧记录回填 `after.git_blob`。

### 2.123.6 写回的前态核对与部分提交

提交顺序（与 §2.69.4.3 第 6a～9a 步一致，评审 delta-r2 F1）：清除验收标记之前，先对全部待写目标与自动采用目标做一次只读预检；预检通过后才清除标记，再交落盘原语。落盘原语（`cli/src/lib/baseline-apply.ts`）接受调用方给出的预期前态，准备写入与提交时都与之比对。错误结果的标记字段（评审 delta-r4 F1）：`markers_touched` 取第 7 步实际删除的标记数是否大于零（预检拒绝恒为 `false`；落盘中发现时，调用前没有在场标记也为 `false`）；`invalidated_markers` 为第 7 步实际清除、本次结束时仍缺失的标记（升序）；它只描述标记，与目标是否回滚无关，调用前没有在场标记时恒为 `[]`，即使 `unconfirmed` 非空；目标状态以 `stage`、`rolled_back`、`unconfirmed` 为准。**零副作用**当且仅当 `stage: "before-write"` 且 `markers_touched: false`（预检拒绝恒属此类）。



1. **首个目标写入之前**发现不符（含落盘原语准备阶段发现目标出现、被删除或在备份时被重新保存，评审 code-r1 F5）：停止整次写回、零写入、保留新内容，返回 `MERGE_AMEND_DRIFT_CHANGED`，`data.stage: "before-write"`，`data.changed_targets` 列出目标；合并记录不变。预检发现时标记未被触碰（`markers_touched: false`）、零副作用；落盘中发现时（例如只有自动采用目标、在发布 `SPEC_MERGED` 前被再次保存）按备份恢复第 7 步清除的标记，`markers_touched` 与 `invalidated_markers` 按上述定义给出。
2. **已写入部分目标后**，后一个目标在提交前发生变化：不写该目标；对已写入且当前仍等于本次写入字节的目标逐个回滚到写入前字节；当前字节既非写入前也非本次写入的目标不动，不中止其余回滚；`SPEC_MERGED` 不写入，修正记录保持原样。
   - 所有已写目标都确认回到写入前：按备份恢复第 7 步清除的标记；恢复失败的标记保持缺失并列入 `invalidated_markers`（评审 delta-r3 F1，复用 `cli/src/lib/merge-amend.ts` 逐项收集恢复失败标记的机制）。
   - 任一已写目标无法确认回到写入前：第 7 步清除的标记保持缺失（调用前没有在场标记时无标记可失效）；清理落盘事务之前，把该目标写入前的字节（调用前的直接改动）另存到 `<提案目录>/reviews/drift/rescued/<时间戳>/<目标路径>`，`data.rescued` 逐项给出 `{ target, path }`；另存失败时保留落盘事务的私有材料，不清理（评审 code-r1 F2）。
   - 返回 `MERGE_AMEND_DRIFT_CHANGED`，`data.stage: "partial-commit"`，`data` 列出 `changed_targets`、`rolled_back`、`unchanged_external`、`unconfirmed`、`markers_touched` 与 `invalidated_markers`（定义见上）。本分支恒不是零副作用（已写入过目标），消费方以 `stage`、`rolled_back`、`unconfirmed` 判断目标状态，以 `invalidated_markers` 判断标记状态，不得以空清单推断目标已回滚（评审 delta-r1 F1、delta-r4 F1）。
3. **自动采用的目标提交前复核**（评审 delta-r1 F4）：被采用、不写入的目标（`drift.adopted`）同样以分类时读到的字节 sha256（即新合成结果）作为预期前态交给落盘原语。全部写入完成之后、写 `SPEC_MERGED` 之前逐个只读复核；任一不符时不写 `SPEC_MERGED`、不改动该目标（保留新编辑），按第 2 条恢复已写目标与处理标记，返回 `MERGE_AMEND_DRIFT_CHANGED`（`changed_targets` 含该目标；本次没有写入任何目标时为 `stage: "before-write"`，否则为 `stage: "partial-commit"`；两者都发生在清除标记之后，按 §2.69.4.3 第 9a 步处理标记，`markers_touched` 与 `invalidated_markers` 按上述定义给出；评审 delta-r3 F1、delta-r4 F1）。合并记录不会发布与磁盘不符的采用结果。

### 2.123.7 status 的 spec_amend 投影

- `blocked_reason` 的 `drift` 只在存在不可采用的漂移时给出；全部漂移可采用且其余准入条件满足时 `pending` 按摘要判定、`blocked_reason: null`。
- 新增字段 `drift_adoptable: string[]` 与 `drift_blocked: string[]`（升序；无漂移时均为 `[]`），在 `pending` 为 `false` 时同样给出，用于提示「合并目标已漂移」。
- `openlogos status` 文本输出在有漂移时给出一行提示，点名目标与处理办法。

### 2.123.8 guard 的合并目标判定

- 生效条件：活跃提案存在 `SPEC_MERGED`，且提案尚未归档。
- 目标清单：只取 `SPEC_MERGED.merge_baseline.targets[].path`；`SPEC_MERGED` 不可解析或没有 `merge_baseline` 时本规则不生效（不因此拒绝）。
- 判定：
  - Claude Code（`plugin/bin/guard-check`）与 ZCode / Qoder / WorkBuddy 运行时（`decideGuard`）：Edit / Write / MultiEdit / NotebookEdit 的目标路径（按既有路径归一化）属于目标清单时拒绝，原因给出对应的 delta 文件路径并说明由增量合并落盘。delta 路径按 delta 类别表（`cli/src/lib/delta-classify.ts` 的 `DELTA_TO_RESOURCE`，与 merge 计划中目标与 delta 的对应关系同源）反向映射：取资源根为目标路径前缀的最长类别，把该前缀换成 `logos/changes/<slug>/deltas/<类别>`（如 `logos/resources/test/core-S01-test-cases.md` → `logos/changes/<slug>/deltas/test/core-S01-test-cases.md`，`spec/demo.md` → `logos/changes/<slug>/deltas/spec/demo.md`）；不得直接在目标路径前加 `deltas/`（评审 delta-r1 F5）。
  - Bash 写入：不在事前判定；Claude Code 的事后检查（`guard-post-check.cjs`）在 Bash 之后报告漂移的合并目标与处理办法。
  - Cursor：没有 preToolUse，在既有 `afterFileEdit` / `afterShellExecution` 事后报告中提示漂移的合并目标。
- CLI 自身的 `merge` / `archive` 不经工具调用，不受影响。本规则与既有 guard 规则按「先拒绝者生效」组合，不放宽任何既有拒绝。

### 2.123.9 生成指令与技能

- 生成指令（`spec/agents-md.md`「合并后改规格只改 delta 的生成指令」）与 change-writer、merge-executor、code-implementor 技能写明：合并之后，合并目标只改本提案 `deltas/` 下对应的 delta，由增量合并落盘；漂移时的处理见本节。

### 2.123.10 实现映射与追溯

- `cli/src/lib/merge-baseline.ts`（`after.git_blob` 采集与读回）、`merge-direct.ts`、`merge-amend.ts`（漂移分类、`--restore-drift`、补丁）、`baseline-apply.ts`（预期前态、自动采用目标的提交前复核与部分提交恢复）、`cli/src/commands/merge.ts`、`cli/src/commands/status.ts`。
- `plugin/bin/guard-check`、`plugin/bin/guard-post-check.cjs`、`plugin-zcode/runtime/hook-runtime.js`、`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-cursor/hooks/runtime.cjs`。
- 需求 AC-MERGED-TARGET-01～13；场景 S09 EX-9.69～EX-9.76；测试 UT-S09-554～567、ST-S09-224、UT-S11-121。

## 2.124 流程标记的时间字段（flow-marker-timestamps）

> 来源：Team 需求池 openlogos #24 及其 2026-12-03 补充评论（决策 C01～C07）。需求 AC-PLAN-APPROVED-AT-04～05、AC-SPEC-MERGED-START-01～03、AC-FLOW-MARKER-TIME-01。本节修订 §2.120.7（`PLAN_APPROVED` 内容约定）并补充 §2.69.2（`SPEC_MERGED.started_at`）。

Team 按远端提交中的流程标记还原提案时间线：批准方案开始取 `PLAN_APPROVED.requested_at`，写规格开始取 `PLAN_APPROVED.approved_at`，合并规格开始取 `SPEC_MERGED.started_at`。本节把这些时间定为两个标记的内容约定。不回填存量标记（C01）。

### 2.124.1 `PLAN_APPROVED` 的内容约定

适用于所有写入方（openlogos、RunLogos 渲染面板与 driver、第三方宿主）：

| 字段 | 约定 |
|---|---|
| `approved_at` | **必带**。批准时刻，UTC ISO 8601（可被 `parseStrictTimestampMs` 解析，带时区） |
| `requested_at` | 可选。进入等待批准方案的时刻，同一格式；写入方拿不到确切时刻时省略 |
| 其他字段 | 不变：`schema`（openlogos 自动批准写 `openlogos/plan-approved@1`）、UI provenance 的 `ui_prototype_rendered` / `pages` / `hashes` |

- **改写或升级已有标记**：保留其中合法的 `approved_at`，以及合法且不晚于最终 `approved_at` 的 `requested_at`；不满足时 `requested_at` 不写。改写前按已有标记的读取结果分三种：
  - **文件不存在**：无旧时间，照常写入。
  - **已读出但内容无效**（空文件、非 JSON、不是 JSON 对象）：无旧时间，照常写入。
  - **文件存在但读取失败**（如 `EACCES`、`EISDIR` 等 I/O 错误）：**不写入**，保留原文件字节，向调用方报告失败（原文件可能含合法时间，按无旧时间覆盖会丢失真实批准记录）。
- **已有标记缺时间**：由该标记的写入方在其批准事件中补写；不得在非批准时刻对已有标记补当前时间（否则恢复时刻会被记成批准时刻）。
- **读取方不变**：存在性仍是 plan-exit 已过的状态源；空文件与不带时间的 body 仍合法；`readPlanApproved` / `classifyProvenance` 只看 UI 字段，时间字段不影响 `full` / `partial` / `legacy` 判定。

### 2.124.2 openlogos 的两条写入路径

- **`next --auto` 消费 plan-exit**（唯一生产调用，`next.ts` `writePlanApproved` → `writePlanApprovedMarker(dir)`）：行为不变（§2.120.7）。标记不存在时写 `{"schema":"openlogos/plan-approved@1","approved_at":"<ISO 8601>"}`；已存在时文件字节不变。`PLAN_APPROVED` 一旦存在，派生即离开 `ready-to-delta`，openlogos 不会对已有标记再执行批准。openlogos 不写 `requested_at`（C02），由 RunLogos driver 在放行成功后按 §2.124.1 补写。
- **带原型确认信息的写入**（`writePlanApprovedMarker(dir, provenance)`，openlogos 内无生产调用，按函数契约）：写入 `{ui_prototype_rendered, pages, hashes, approved_at[, requested_at]}`——`approved_at` 沿用已有标记中的合法值，否则取写入时刻；`requested_at` 按 §2.124.1 的保留规则；不写 `schema`。已有标记读取失败时抛出错误、写入次数为零（§2.124.1 第三种）。
- **与 RunLogos 写入方的跨仓边界**：RunLogos `plan-provenance.js` 写原型确认记录时，已有标记读取失败返回 `read-failed`、不写入（两侧相同）；已有标记已是有效的原型确认记录时返回 `existing-body`、跳过写入并保留原字节（此时旧 `approved_at` / `requested_at` 无论是否合法都原样保留，本仓带原型确认信息的写入则会按 §2.124.1 改写）。只有 driver 实际覆盖、进入 `mergeExistingTimes` 时，才与本仓的保留规则比较：已有合法 `approved_at` 时两侧相同（沿用该 `approved_at`，保留合法且不晚于它的 `requested_at`）；已有 `approved_at` 不合法时，RunLogos 直接采用本次 body、旧 `requested_at` 不保留，本仓仍保留合法且不晚于新 `approved_at` 的旧 `requested_at`。经 RunLogos 覆盖的这类标记可能没有等待批准的起点，Team 时间线的「批准方案」开始显示为未知；本提案按本仓行为验收，不改 RunLogos。

### 2.124.3 `SPEC_MERGED.started_at`

- **写入时机**：安装版首次合并——有可合并 delta 与没有 delta 的纯代码提案——都经 `runDirectMerge` → `mergeDirect` 写 `type: "merge_complete"` 记录（§2.69.2）。`started_at` 加在这份记录上，与 `completed_at`、`test_change_set`、`merge_baseline` 同在一份记录、随规格同一事务落盘。
- **取值**：写入该记录的那次 `openlogos merge` 命令开始执行的时刻（命令入口、任何检查之前取一次时钟，传入 `mergeDirect`）。`completed_at` 仍在准备记录时另取一次时钟。两者是两次独立采样，不得把准备记录时的同一个时刻同时赋给两个字段；`started_at` ≤ `completed_at`，正常的快速合并两值可以相同。时钟只在测试中可注入，用于确定性地验证两次采样分别来自命令入口与记录准备阶段。准备记录时若 `completed_at` 早于 `started_at`（系统校时回拨），在准备阶段以 `MERGE_CLOCK_REGRESSED` 拒绝：零写入（不写规格、不写 `SPEC_MERGED`），可直接重跑（code-r1 F1）。
- **时间归属按事务提交结果**：
  - 准入拒绝、落盘失败且确认整批回滚：不留下 `SPEC_MERGED`；下一次成功落盘的命令取其自身开始时刻。
  - 记录已随规格提交落盘、但提交后清理失败而非零退出（§2.84.3 档 C）：已落盘记录中的 `started_at` 归属那次命令；之后以相同 delta 重跑为 `already-merged`，不改写。
- **已合并后的调用**：`already-merged` 不写；增量修正与 `--restore-drift` 以旧记录展开后覆盖少数字段，`started_at` 与 `completed_at` 一样沿用首次合并的值，旧记录没有时不补。
- **旧回归测试模式**（`NODE_ENV=test` 且 `OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY=1`）写的 `type: "no_delta_spec_complete"` 不在本约定内，不改；安装版永不走该路径。
- **读取方**：`started_at` 可选，本版之前的记录没有它；`verify`、`change-lint`、`test-slice-manifest`、`status` 不读取它。

### 2.124.4 UT-S09-541 基准修正（独立追溯，C07）

上一版本（0.16.43）在生成指令「行为约束」新增「合并之后改规格」一条，UT-S09-541 与 0.16.36 基准比较时未把它列为允许差异。修正：比较前除去简易档一段外，再去掉「合并之后改规格」一条（中英文同一定位方式），不改 `test/golden/` 下的 0.16.36 基准。该项不挂在 #24 的验收条件下，切片规划时单列首片。

### 2.124.5 实现映射与追溯

| 规则 | 位置 |
|---|---|
| 2.124.1～2.124.2 | `cli/src/lib/ui-provenance.ts` `writePlanApprovedMarker`（带 provenance 的分支；时间校验复用 `parseStrictTimestampMs`） |
| 2.124.3 | `cli/src/commands/merge.ts`（命令入口取开始时刻、传入直接合并）；`cli/src/lib/merge-direct.ts`（`merge_complete` 记录加 `started_at`） |
| 2.124.4 | `cli/test/s09-layered-tier-switch.test.ts` |
| JSON | `spec/cli-json-output.md`「SPEC_MERGED 结构（结构化事实源）」 |

- 需求：AC-PLAN-APPROVED-AT-04～05、AC-SPEC-MERGED-START-01～03、AC-FLOW-MARKER-TIME-01。
- 场景：`core-S09-change-lifecycle.md`「S09 放行『批准方案』门时写入批准时间」（修改）与「S09 合并写入开始时间（flow-marker-timestamps）」。
- 规范：`spec/flow-spec.md`、`spec/change-management.md`、`spec/cli-json-output.md`。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.44 本机测试环境发布（flow-marker-timestamps）」。

## 2.125 提案默认环境即默认部署与规格欠账（default-deploy-env-and-spec-debt）

> 来源：Team 需求池 openlogos #28、#29（决策 C01～C11）。需求「提案默认环境即默认部署与规格欠账需求」AC-DEFAULT-DEPLOY-01～07。决策 D16 取代 D15 中「只决定部署到哪里、不决定是否部署」一条；本节修订 §2.93.1「对提案的作用」。

### 2.125.1 脚手架预填（`openlogos change`）

- 写 `proposal.md` 与 `tasks.md` 之前，按提案模块读取**适用的提案默认环境**：登记表存在且合法、配置了 `proposal_default_env`；按模块区分（`spec/environments.md` §14）启用时，该环境须属于提案模块的环境集合。任一不满足即「无适用默认环境」。
- 有适用默认环境 `<id>` 时：
  - `proposal.md`「部署影响」预填：中文「是否需要部署：是」「影响环境：<id>」，「部署原因」为带 `<id>` 的占位说明（提示：已配置提案默认环境，默认部署；本次不部署时改为「否」并写明理由）；英文「Deployment required: yes」「Affected environments: <id>」与对应占位。其余字段与既有模板相同。
  - `tasks.md` 在 `## [code]` 之后写出 `## [deploy]` 段与一条任务：按已合并部署方案部署到 `<id>`（中英文各一套措辞）。
- 无适用默认环境时两份模板与本版之前**逐字相同**；登记表非法不使 `change` 失败（由既有命令按 fail-closed 处理）。
- 实现：`cli/src/commands/change.ts` 读取登记表与模块归属后，把 `<id>` 或 null 传给 `cli/src/i18n.ts` 的 `proposalTemplate` / `tasksTemplate`。

### 2.125.2 部署决定的优先顺序（change-writer）

各模式（含 `--auto`）相同：

1. 用户在本次需求中明确说了目标环境或「这次不部署」：按用户原话（`source: user`）；「这次不部署」时把用户给出的理由写进「部署原因」，最终 `proposal.md` 为「否」、`tasks.md` 移除预填的 `[deploy]` 段；改选其他目标环境时，同步改写「影响环境」、「部署原因」与 `[deploy]` 段中任务的目标环境，不得留下指向默认环境的待执行部署任务（部署一致性检查只比较部署开关与 `[deploy]` 段是否存在，不比较目标环境），并对选定环境逐项核对部署依据。
2. 没有用户明确覆盖、有适用默认环境：默认需要部署到该环境（`source: policy`），纯文档、纯规格类提案也不例外。
3. change-writer 自己认为不需要部署（如只改文档）不构成覆盖：沿用第 2 步，不生成待用户确认的问题、不阻塞批准方案。
4. 无适用默认环境：按变更内容判断是否部署，与本版之前相同。

部署方式、回滚、smoke 证据与发布授权的依据核对不变（§2.93.1）；默认部署不构成部署执行授权或公开发布授权。

### 2.125.3 部署决定解析支持英文

- 流程派生与 change-lint L5 共用的部署决定解析（`cli/src/lib/proposal-lifecycle.ts` `parseProposalDeploymentDecision`）在中文「部署影响」之外，识别英文章节 `## Deployment Impact` 与字段 `Deployment required`、`Smoke required`、`Deployment reason`：取值 `yes` / `no`（大小写不敏感，允许括注），字段重复或取值不合法时与中文同样视为不可解析。字段名与取值约定复用 `cli/src/lib/plan-package-contract.ts` 的双语约定。中文行为逐字不变。
- 两种语言下：是 / yes + 非空 `[deploy]` → 需要部署、无冲突；否 / no + 无 `[deploy]` → 不需要部署、无冲突；否 / no + 非空 `[deploy]` → `deployment_decision_conflict`，由既有一致性门（L5）阻断。
- **兼容性变化**：升级前已存在的英文提案中明确填写的部署与冒烟决定自本版起生效，与是否配置提案默认环境无关。此前读不到英文声明，有 `[deploy]` 任务时回退为「需要部署」（来源 tasks）并取模块默认的冒烟要求；本版起按提案字段，例如已通过 verify、`[deploy]` 任务已勾选、`Smoke required: no` 的提案写入 `DEPLOY_DONE` 后 `proposal_step` 为 `deploy-done` 而非 `ready-to-smoke`，归档门不再要求冒烟；`status` 输出中该提案的 `deployment_decision_source` 与 `smoke_required` 随之变化。写入 CHANGELOG 接入提示。

### 2.125.4 `VERIFY_PROPOSAL_BUSY` 登记

`openlogos verify` 的免计次运行（环境预检失败、用例分层错误；来源变更 verify-precheck-not-loop-iter，0.16.36）需要持有模块事务锁；等待超时时以 `VERIFY_PROPOSAL_BUSY` 退出（错误 envelope `details.retryable: true`，验收历史记一条 `outcome: aborted`、`error_code: VERIFY_PROPOSAL_BUSY`），不计入活跃提案的修复迭代、不写本次的 `VERIFY_PASS` / `VERIFY_FAIL`；共用验收报告可能已被本次预检报告覆盖，不保证原样（取锁在写报告之后）。行为自 0.16.36 起已存在，本提案只把它登记进 `spec/cli-json-output.md` 的 verify 错误码。

### 2.125.5 S09 场景 EX 编号规则

- S09 的异常编号 EX-9.N 在 `core-S09-change-lifecycle.md` 与 `core-S09-change-management.md` 之间**唯一**：新编号取两份文档合计的最大值 + 1（本提案起为 EX-9.80）。两份文档开头附近的小节写明该规则（lifecycle：「proposal_step 判定来源（flow-derive）」；management：「参与方」）。
- 既有的 23 个重复编号（EX-9.37～9.50、EX-9.66～9.74）不重新编号；测试用例文档中引用它们而未写明场景文档的，在所在章节导语补一句「本节引用的 EX-9.x 指 `<场景文档>`」，不改用例表格行。验收：以同一编号集合扫描 `logos/resources/test/` 全部测试用例文档（含 `smoke/`），引用所在行或所在章节未写明场景文档的为零。

### 2.125.6 配套发布条件（RunLogos）

RunLogos 环境管理面板保存默认环境前的确认文案（`src/renderer/i18n/locales/zh.json`、`src/renderer/components/environment-panel.js` 中「不决定提案是否需要部署：纯文档、纯规格类提案仍判为无需部署」）须同期改为新语义，由 RunLogos 侧立项交付；本节只记录版本依赖。已按旧提示配置默认环境的项目：升级后新建提案默认部署到该环境，已有提案不会因默认环境被改为需要部署；删除 `proposal_default_env` 即恢复逐案判断。

### 2.125.7 实现映射与追溯

| 规则 | 位置 |
|---|---|
| 2.125.1 | `cli/src/commands/change.ts`、`cli/src/i18n.ts`（`proposalTemplate`、`tasksTemplate`） |
| 2.125.2 | `skills/change-writer/SKILL.md`「部署决定与提案默认部署环境」、`skills/deployment-designer/SKILL.md`「提案默认部署环境」 |
| 2.125.3 | `cli/src/lib/proposal-lifecycle.ts`（部署决定解析） |
| 2.125.4 | `spec/cli-json-output.md`（verify 错误码） |
| 2.125.5 | 两份 S09 场景文档与测试用例文档的章节导语 |

- 决策：D16（新）、D15（superseded by D16）、D04（例外段修订）。
- 需求：AC-DEFAULT-DEPLOY-01～07。
- 场景：`core-S09-change-lifecycle.md`「S09 提案脚手架按提案默认环境预填部署影响（default-deploy-env-and-spec-debt）」；`core-S41-environment-registry.md`「提案默认部署环境」。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.45 本机测试环境发布（default-deploy-env-and-spec-debt）」。

## 2.126 已配置门禁登记表的 shell 文本识别收窄（guard-readonly-registry-access）

> 来源：Team 需求池 openlogos #30（提案决策 C01～C05）。修订 §2.95.5 中「可识别写目标的 shell 写入」的识别口径；规范权威见 `spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」中的「已配置门禁的环境登记表」。

### 2.126.1 背景与适用范围

- 环境登记表 `logos/environments.yaml` 出现门禁字段（`promote_from` / `require_approval` / `manual_acceptance` / `require_release_pass`）或反斜杠字符时视为已配置门禁（识别方法不变）。此时 guard 对 Bash / PowerShell 命令用两道识别拦截写入，任一命中即拒绝：
  - **① 文本识别**：本节修订对象。
  - **② 引擎识别**：事后检查引擎解析出的可确定写入目标为登记表。本节不改。
- 本版之前的文本识别 ① 为「命令原文含登记表文件名，且整条命令任意位置含写入信号（写类命令名或任一 `>`）」。因此 `grep -n x logos/environments.yaml 2>/dev/null`、`openlogos env show test 2>&1 | head; grep -n x logos/environments.yaml`、`cat logos/environments.yaml > /tmp/out` 这类只读取登记表的命令也被拒绝。
- 适用实现：Claude Code `plugin/bin/guard-check`（`gated_registry_check` 的 Bash / PowerShell 分支）与 Cursor `plugin-cursor/hooks/runtime.cjs`（`gatedRegistryShellVerdict`），两者同一判据。qoder / workbuddy / zcode 对登记表没有 shell 文本写入判定，不在范围内。
- 不变的部分：门禁识别（字段名与反斜杠）、Edit / Write / MultiEdit / NotebookEdit 的审批判定、引擎识别 ②、拒绝文案（含「部署门禁配置受保护」）与退出码、未配置门禁时的判定。

### 2.126.2 文本识别的判定步骤

命令原文记为 C；「登记表文件名」沿用既有匹配：`environments.yaml` 后接行尾或非 `.`、字母、数字、`_`、`-` 的字符。「去引号文本」指去掉单 / 双引号字符与转义符（Bash 反斜杠、PowerShell 反引号）后的文本，用于防止 `environments.y"a"ml` 这类引号拆开的写法逃过匹配。

本节按词的角色判定，不把普通参数当作命令或重定向（delta-r1 F2）：一段命令由**命令词**、**普通参数**与**重定向**（操作符加目标）组成。只读命令的搜索词、模式串等普通参数里即使出现写类命令名或 `>`，也不算写入信号，例如 `grep -F 'cp' 登记表`、`grep -F 'x > logos/environments.yaml' 登记表`。凡是参数会被当作命令再执行、或无法确定词的角色的情形，都归入第 2 步的保守回退。

1. **不涉及登记表**：C 的原文与去引号文本都不含登记表文件名 → 文本识别不命中。
2. **保守回退**：出现以下任一情形时，按本版之前的整条命令规则判定（C 含登记表文件名且原文任意位置含写入信号即命中），只会多拦：
   - 引号不闭合，或按下述规则无法完成切段；
   - 命令含 heredoc 或 here-string（Bash `<<`、`<<-`、`<<<`；PowerShell `@'…'@`、`@"…"@`），且登记表文件名出现在其正文中。不区分正文喂给谁：喂给解释器（python、node、ruby、perl、bash、sh、pwsh 等）的脚本可能写入登记表，`cat <<EOF | bash` 这类间接执行也一样，外层无法证明只读；
   - 登记表文件名出现在命令替换（Bash `$(…)`、反引号；PowerShell `$(…)`）或进程替换（`<(…)`、`>(…)`）中；
   - **写入去向无法确定**（delta-r2 F2）：先按第 3～5 步的词角色找出写入候选，不要求已知目标是登记表；任一写入候选的去向含变量展开（`$`）、命令替换、通配（`*`、`?`、`[`）或 `~`，就无法确定写到哪里。写入候选有两种：
     - 输出重定向：任一输出重定向操作符记号（第 3 步，含 `<>`），无论其目标是什么，看该目标；
     - 写类命令：命令词属于第 5 步写类命令名清单的段，看该段的全部参数。

     重定向目标为 `$null` 时不算。例如 `F=logos/environments.yaml; echo x > $F`：第 1 步已判定命令含登记表文件名，第二段的输出重定向目标为 `$F`、无法确定，进入回退并命中。第 5 步只对去向可确定的写入候选判断是否指向登记表；
   - **会把参数当作命令执行的命令**：任一段的命令词属于下列清单。这时参数或标准输入可能是另一条命令，按词的角色判定会漏判，例如 `sh -c 'cp /tmp/x 登记表'`、`echo "x > 登记表" | sh`、`find … -exec rm {} +`：
     - shell 与解释器：`sh`、`bash`、`zsh`、`dash`、`ksh`、`fish`、`python`、`python3`、`node`、`ruby`、`php`、`osascript`、`pwsh`、`powershell`、`cmd`；
     - 执行包装：`eval`、`source`、`.`、`exec`、`command`、`builtin`、`env`、`sudo`、`doas`、`nohup`、`time`、`timeout`、`nice`、`xargs`、`find`、`parallel`、`watch`；
     - PowerShell：`Invoke-Expression`、`iex`、`Invoke-Command`、`icm`、`Start-Process`、`ForEach-Object`、`%`、`Where-Object`、`?`；
   - **引号外的分组或复合结构**：Bash 的 `(`、`)`、`{`、`}`，或位于命令位置的 `if`、`then`、`else`、`elif`、`while`、`until`、`for`、`do`、`case`、`function`；PowerShell 的 `(`、`)`、`{`、`}`。这些结构里命令词的位置无法按第 5 步可靠确定。
3. **识别记号**：按宿主 shell（Claude Code 的 `tool_name` 为 Bash 或 PowerShell；Cursor 按 `platform`，win32 为 PowerShell，其他为 Bash）识别引号、转义与完整的重定向操作符。重定向操作符整体作为一个记号，不参与切段：
   - Bash：`>`、`>>`、`>|`、`&>`、`&>>`、`N>`、`N>>`、`N>|`、`>&N`、`N>&M`、`<>`；
   - PowerShell：`>`、`>>`、`N>`、`*>`、`N>&1`。

   引号内的 `>` 不是重定向操作符。
4. **切段**：以引号外的顶层控制操作符切段：
   - Bash：`;`、`&&`、`||`、`|`、`|&`、单独的 `&`、换行；
   - PowerShell：`;`、`&&`、`||`、`|`、换行。

   heredoc 正文（到结束标记为止）不按命令切段。
5. **按段判定**：段内的词按角色区分：
   - **命令词**：跳过开头的变量赋值（`NAME=value`）与 PowerShell 调用操作符 `&` 之后的第一个词。
   - **重定向目标**：紧跟在重定向操作符之后的词。
   - **普通参数**：其余的词。

   到这一步，所有写入候选的去向都已可确定（否则已在第 2 步回退）。有以下任一写入信号即命中：
   - **写类命令名**：命令词去掉引号与路径前缀后（大小写不敏感）属于既有清单，且该段的去引号文本含登记表文件名。登记表文件名可以出现在任一参数中，不区分源与目标。既有清单：`rm`、`mv`、`cp`、`install`、`ln`、`rsync`、`touch`、`truncate`、`tee`、`sed`、`perl`、`awk`、`gawk`、`ed`、`ex`、`dd`、`chmod`、`chown`、`unlink`，以及 PowerShell 的 `Remove-Item`、`Set-Content`、`Add-Content`、`Out-File`、`New-Item`、`Copy-Item`、`Move-Item`、`Rename-Item`、`Clear-Content` 与别名 `ri`、`del`、`erase`、`sc`、`ac`、`ni`、`rni`、`clc`。
   - **写向登记表的重定向**：某个输出重定向操作符（第 3 步的记号，含 `<>`）的目标去引号后以登记表文件名结尾。目标为 `/dev/null`、`$null`、`NUL`、`&N` 等流合并或丢弃形态，或为其他文件时不算。
6. 各段都不命中 → 文本识别不命中，结论交由引擎识别 ② 与其余既有检查。

**Bash 且引擎可用时**：切段、词与重定向记号可以取共享 Bash 解析器的结果（`plugin/bin/guard-post-check.cjs` 的 `parseShell`，它已区分词与重定向、把 `>|` 识别为单个操作符并跳过 heredoc 正文）。但结论必须与 guard 自带的同口径记号化一致，以 §2.126.4 的共用测试向量验收。解析失败时按第 2 步保守回退。

### 2.126.3 各模式下生效的识别

| 模式 | 文本识别 ① | 引擎识别 ② |
|---|---|---|
| Claude Code Bash，引擎可用 | 本节规则 | 照旧 |
| Claude Code Bash，引擎不可用 | 本节规则 | 不调用 |
| Claude Code PowerShell（`tool_name=PowerShell`） | 本节规则（PowerShell 记号） | 不调用 |
| Cursor `beforeShellExecution`，非 win32 | 本节规则 | 照旧（`writeTargets`） |
| Cursor `beforeShellExecution`，win32 | 本节规则（PowerShell 记号） | 不调用 |

引擎识别 ② 不总是可用，因此文本识别 ① 自身必须拦住全部既有拦截形态（UT-S09-465、UT-S09-466）以及 §2.126.4 新增的拦截形态。

### 2.126.4 判定示例（共用测试向量）

下表中「登记表」指 `logos/environments.yaml`，且登记表已配置门禁。

| 命令 | 结论 | 依据 |
|---|---|---|
| `grep -n proposal_default_env 登记表 2>/dev/null` | 放行 | `2>` 目标为 `/dev/null` |
| `cat 登记表 > /tmp/out` | 放行 | 重定向目标不是登记表 |
| `openlogos env show test 2>&1 \| head; grep -n x 登记表` | 放行 | 写入信号与登记表不在同一段 |
| `cat 登记表 \| grep x 2>&1` | 放行 | 流合并不算写入 |
| `Get-Content 登记表 2>$null`（PowerShell） | 放行 | `$null` 为丢弃 |
| `Get-Content 登记表 \| Select-String x`（PowerShell） | 放行 | 无写入信号 |
| `grep -F 'cp' 登记表` | 放行 | `cp` 是普通参数，命令词是 `grep` |
| `grep -F 'x > logos/environments.yaml' 登记表` | 放行 | 引号内的 `>` 不是重定向操作符 |
| `cat /tmp/x > 登记表`、`cat /tmp/x >> 登记表`、`printf x >\| 登记表` | 拒绝 | 重定向目标为登记表；`>\|` 不被竖线切开 |
| `cp /tmp/x 登记表 && echo ok` | 拒绝 | 命令词为写类命令名，同段含登记表 |
| `sed -n p 登记表` | 拒绝（已知多拦） | 命令词为写类命令名，不区分是否带就地写选项 |
| `cp 登记表 /tmp/x` | 拒绝（已知多拦） | 命令词为写类命令名，不区分登记表是源还是目标 |
| `sh -c 'cp /tmp/x 登记表'`、`find logos -name environments.yaml -exec rm {} +` | 拒绝 | 保守回退：命令词会把参数当作命令执行 |
| `Set-Content 登记表 x`、`"x" > 登记表`、`"x" *> 登记表`（PowerShell） | 拒绝 | 写类命令名或重定向目标为登记表 |
| UT-S09-465 / UT-S09-466 既有形态（`sed -i`、`echo x > 登记表`、`rm`、`mv`、绝对路径与带引号的可执行路径、`cp … logos/environments.y"a"ml`） | 拒绝 | 去引号文本命中 |
| `F=logos/environments.yaml; echo x > $F` | 拒绝 | 保守回退：输出重定向的目标 `$F` 无法确定，命令含登记表文件名（引擎可用与不可用结论相同） |
| heredoc 正文提到登记表（如 `python3 - <<'EOF'` 正文读取登记表，或 `cat <<EOF \| bash` 正文写登记表），且命令含任一写入信号 | 拒绝（已知限制） | 保守回退：heredoc 正文 |
| `echo $(cat 登记表) > /tmp/x` | 拒绝（已知多拦） | 保守回退：命令替换中出现登记表 |
| `echo "x > 登记表" \| sh` | 拒绝 | 保守回退：另一段命令词 `sh` 会把标准输入当作命令执行 |
| `(Get-Content 登记表) -replace 'a','b' \| Set-Content 登记表`（PowerShell） | 拒绝 | 命令词为写类命令名（另含分组，回退结论相同） |

Claude Code 与 Cursor 对同一命令、同一 shell 类型的结论必须相同。Cursor 的结论以 `beforeShellExecution` 的最终结果为准，包括活跃提案下的其他既有检查。

### 2.126.5 已知限制

- heredoc / here-string 正文提到登记表时按整条命令保守判定：只读的解释器脚本也可能被拒。只读查询请用 §2.126.4 中判为放行的方式，或 `openlogos env show`；修改登记表走 Edit / Write 的宿主原生审批。
- 命令词为 `sed` / `awk` / `perl` 且同段含登记表时，即使不带就地写选项也按写入拒绝；命令词为 `cp` / `rsync` / `install` 且同段含登记表时，登记表作为复制源也按写入拒绝。
- 命令中有会把参数当作命令执行的命令（shell、解释器、`xargs`、`find` 等）或分组结构且提到登记表时，按整条命令保守判定，只读用法也可能被拒。
- Cursor 在活跃提案下的通用 shell 判定曾把解释器正文中的比较符当作重定向（与登记表无关，Team 需求 openlogos #33），已由 §2.128 修复；本节的登记表文本识别不受其影响。
- 写入目标在命令文本中完全不出现登记表文件名的写法（如变量拼接文件名、解释器内部构造路径），仍属 `spec/pretooluse-guard.md`「已知覆盖限制」第 4、7 条。

### 2.126.6 实现与测试位置

| 内容 | 实现 | 测试 |
|---|---|---|
| Claude Code 文本识别（Bash / PowerShell，引擎可用与不可用） | `plugin/bin/guard-check` 的 `gated_registry_check` | `cli/test/s09-*.test.ts`（UT-S09-579～582、ST-S09-227） |
| Cursor 文本识别（darwin / win32） | `plugin-cursor/hooks/runtime.cjs` 的 `gatedRegistryShellVerdict` | 同上（UT-S09-583） |
| 共用测试向量 | 测试夹具中的一份向量清单，两宿主共用 | UT-S09-584 |

托管副本（`.claude/openlogos/bin/guard-check`、Cursor 插件副本）随 `openlogos sync` 部署，asset-manifest 随包重算。

## 2.127 随包资产自动重建与合并产物入库（bundle-assets-and-decision-sync）

> 来源：Team 需求池 openlogos #31、#32（提案决策 C01～C08）。本节不改变 `openlogos merge` 的合并语义与既有 JSON 字段，只新增规格提交清单、决策计数器对齐与 OpenLogos 自身仓库的随包资产生成步骤。

### 2.127.1 背景

- **随包资产过期（#31）**：
  - 随包清单 `cli/asset-manifest.json` 只在升版脚本中重算；升版后再改随包文件（如 `cli/src/i18n.ts` 编译出的 `dist/i18n.js`、`plugin/bin/guard-check`），清单哈希过期，要到验收时才以「asset hash 不匹配」失败。
  - 插件技能副本 `plugin/skills/*/SKILL.md` 由 `scripts/build-plugin-skills.sh` 手工生成。8 个副本早已与源技能不一致，brownfield-adopter、slice-planner 没有副本；既有用例 UT-S42-17 只校验 deployment-designer、deployment-executor。
- **合并产物未入库（#32）**：
  - `.gitignore` 的 `/logos/resources/*` 排除整个规格目录，合并新写出的文件不会随规格提交入库。D03、D05、D13、D14 四份决策记录与 S41～S46 六份场景文档从未进入版本库。
  - `openlogos merge` 把 `deltas/decisions/` 当普通类别直写，不更新 `logos/logos-project.yaml` 的 `decision_counter.next_id`；本仓计数器停在 13，已落盘到 D16。

### 2.127.2 规格提交清单（`openlogos merge`）

合并成功时，文本输出与 `--format json` 都给出本次的**规格提交清单**（JSON 字段 `commit_paths`，项目根相对路径、升序去重），并给出一条可直接执行的 `git add -f -- <清单>` 提示。

- **清单来源**（只取本次合并实际落盘的结果，不扫描工作区；delta-r2 F2）：
  1. 既有 `targets`：`merged`、`amended`、`drift-restored` 三种写盘结果一律从本次实际写入的 `targets` 开始。`amended` 的 `targets` 已是重修、新增、撤回三类之并集；`drift-restored` 的 `targets` 含按 delta 写回的漂移目标，以及同一次合并新写出的目标；
  2. 本次自动采用的漂移目标（`drift.adopted`，不写入、不在 `targets` 中）；
  3. 内容实际变化的 `logos/logos-project.yaml`（资源索引或决策计数器任一变化）；
  4. 本次已成功落盘的原型产物。
- **既有字段不变**：`targets`、`amend`、`drift` 的语义与取值不变。
- **持久化**：清单与合并结果在同一原子批次落盘——首次合并写入 `SPEC_MERGED` 顶层 `commit_paths`；增量修正与 `--restore-drift` 写入该次 `amendments` 记录的 `commit_paths`。同时持久化逐路径摘要 `commit_digests`（`{ path: sha256 }`，delta-r2 F3）：清单中的合并目标复用合并基线的 `after_sha256`；没有基线摘要的路径（`logos/logos-project.yaml`、增量修正撤回写回的目标、原型产物）按本次落盘的字节计算。
- **重试取回**：`already-merged` 时 `targets` 仍为 `[]`，`commit_paths` 取最近一次成功合并持久化的清单（最后一条带 `commit_paths` 的 `amendments` 记录，没有则取顶层）。旧的 `SPEC_MERGED`（本版之前写出，没有 `commit_paths`）返回 `[]`，不回推。
- **合并后被编辑的提示**：重试取回时，清单中**每个路径**（含项目索引、撤回文件与原型产物）若当前内容的 SHA-256 与持久化的 `commit_digests` 不同（文件已不存在也算），逐项输出「该文件在合并后已被编辑，请核对合并版本」（JSON：`commit_paths_edited`，升序），清单本身不变。没有 `commit_digests` 的路径不判定、不列入。
- **入库约定**：合并完成后的规格提交只按 `commit_paths` 以 `git add -f -- <清单>` 暂存（被 `.gitignore` 排除的新规格文件也入库），再提交规格文档；不执行无路径参数的 `git add -u` / `git add .`，避免把清单外的无关修改或删除带入规格提交（delta-r2 F4）。确需一并提交的其他已跟踪文件（如提案目录内的记录），逐一以 `git add -u -- <path>` 指定。不改 `.gitignore`。`spec/change-management.md` 与 `openlogos init` / `sync` 生成的 AI 指令文件第 5 步同口径。

### 2.127.3 决策计数器对齐

- **计算时机**：合并准备阶段生成 `logos/logos-project.yaml` 新字节（资源索引）时一并计算，不在合并批次提交后另写 YAML。
- **算法**：`next_id = max(当前值, 合并后将落盘的最大 DXX + 1)`。「合并后将落盘」= 已落盘的 `logos/resources/decisions/<module>-DXX-*.md` 加上本次 `deltas/decisions/` 写出的记录。只升不降；当前值缺失时按 1 计。
- **原子性**：计数器与资源索引合成同一份 YAML 字节，随 `SPEC_MERGED` 同批原子落盘；批次失败时三者同时不变，重试时一并重算。
- **无决策 delta 时**：计数器落后于已落盘最大编号时随该次合并一并前移；不落后时 YAML 不因计数器变化。
- **写法**：复用 `cli/src/lib/decision-record.ts` 的计数器原地更新逻辑（块存在则原地替换、缺字段则插入），不接入 `applyDecisionRecords` 的 journal 事务，决策编号仍由 delta 文件名给出。
- 增量修正路径同样对齐。

### 2.127.4 随包资产生成步骤（OpenLogos 自身仓库）

- **唯一生成步骤**：新增 `cli/scripts/build-bundled-assets.mjs`，依次执行：
  1. `scripts/build-plugin-skills.sh`，重建全部插件技能副本；
  2. `cli/scripts/build-asset-manifest.mjs --source repo`，重算随包清单。
- **调用入口**：开发构建 `npm run build` 与测试编译（`cli/test/global-setup.ts`，`npm test` 与 `openlogos verify` 的 `pre_run_command` 都经过它）在 `tsc` 之后都调用该步骤。
- **两种模式**：
  - **写入模式**（本地开发默认）：直接覆盖与生成结果不同的派生文件。
  - **校验模式**：只比对、不写入。触发条件，任一成立即进入：
    - 环境变量 `OPENLOGOS_BUNDLED_ASSETS_MODE=check`。这是验收入口的**显式选择**（delta-r3 F1）：本仓验收的预跑命令改为 `cd cli && node scripts/test-with-assets-check.mjs`，由命令本身携带，不依赖验收走的是持久沙箱、一次性沙箱（含 busy-fallback 与关闭复用）还是不隔离运行，也不依赖宿主是否设置其他变量。
      - **跨 shell 的启动方式**（delta-r5 F1）：verify 以宿主默认 shell 执行预跑命令（Windows 为 `cmd.exe`），`VAR=value 命令` 这类 POSIX 环境赋值前缀在 `cmd.exe` 中无法执行。因此入库命令只用各 shell 都支持的 `cd cli && node <脚本>` 形式；由新增的包装脚本 `cli/scripts/test-with-assets-check.mjs` 在 Node 内设置 `OPENLOGOS_BUNDLED_ASSETS_MODE=check`，再以 `process.execPath` 启动 `cli/node_modules/vitest/vitest.mjs run`（与 `npm test` 的 `vitest run` 等价），透传附加参数（开头的 `--` 略去），以子进程的退出码退出。外层命令不依赖 Bash，也不依赖 npm 在 Windows 上的 `.cmd` 解析；
      - **入库来源**（delta-r4 F1）：本机 `logos/logos.config.json` 受 `.gitignore` 排除，不入库；已入库的来源是发布策略声明 `scripts/repo-release-policy.json` 的 `verify.pre_run_command`，干净检出由 `node scripts/release-gate.mjs apply` 按它生成本机配置。新命令写进该声明，契约用例 UT-S43-25 的期望随之更新。
      - **已有检出的迁移**：声明新增 `legacy_pre_run_command: "cd cli && npm test"`（沿用声明中 `legacy_shared_paths` 的做法）。`release-gate.mjs apply` 发现本机 `verify.pre_run_command` 恰好等于旧默认值时，迁移为新命令并报告「把本仓旧测试入口迁移为显式资产校验入口」；本机配置为其他自定义命令时不改写，报告提示手工加入 `OPENLOGOS_BUNDLED_ASSETS_MODE=check`；本机配置没有测试命令时按声明补齐新命令。CHANGELOG 接入提示写明已有检出执行一次 `node scripts/release-gate.mjs apply`；
    - 环境变量 `CI` 存在（CI 的 `npm test`）；
    - 附加信号：持久验收沙箱注入的 `OPENLOGOS_SANDBOX_RUN`（`cli/src/lib/sandbox-reuse.ts` 的 `RUN_TAG_ENV`），或发布级验收注入的 `OPENLOGOS_VERIFY_LEVEL`。这两个只是兜底，验收的校验模式以显式选择为准，不能单靠它们。

    `OPENLOGOS_BUNDLED_ASSETS_MODE=write` 显式选择写入模式，仅在以上条件都不成立时生效；其他取值报错退出。派生文件与生成结果不一致时以非零退出，列出不一致的文件，并给出修复命令 `cd cli && npm run build`，避免自动改好后掩盖漏提交。
- **清单生成器的输入来源**：`build-asset-manifest.mjs` 必须显式指定来源，未传参数时报错退出。
  - `--source repo`：只读仓库源文件与本次编译结果，忽略 `cli/claude-plugin-template/` 等打包暂存目录。
  - `--source package`：只读包内暂存副本并校验；在 prepack 复制资产之后使用。
- **调用方迁移**：
  - 生成步骤与 `cli/scripts/bump-version.mjs` 都传 `--source repo`，prepack 传 `--source package`。
  - 升版脚本的同版本重试保持版本载体零改写，但仍以 `--source repo` 重算一次清单，纠正上次在「版本已写、摘要未重算」处中断留下的旧摘要。
- **Node.js 版本**：生成步骤涉及的脚本以 `dirname(fileURLToPath(import.meta.url))` 定位脚本目录，不使用 Node.js 20.11 起才有的 `import.meta.dirname` / `import.meta.filename`；普通构建在 `package.json` 声明的最低版本 Node.js 18 上可运行。
- **一次性补齐**：本提案按生成脚本重建全部插件技能副本（刷新 8 个过期副本、补齐 brownfield-adopter 与 slice-planner），UT-S42-17 的校验范围扩展到全部副本。
- **插件副本的来源规则**（以生成脚本为准，delta-r2 F5）：默认语言为英文，技能目录有 `SKILL.en.md` 时取它，否则取 `SKILL.md`；源文件首行为 `---`（自带头部）时原样复制，否则注入 `name` 与 `description` 头部再接源文件全文；多文件技能（ui-ux-pro-max）整目录复制。所有比对插件副本的校验（UT-S42-17、UT-S08-105、SMOKE-core-458）都按此规则确定应对照的源文件。

### 2.127.5 本仓一次性补齐

- 把 `decision_counter.next_id` 写回 17（D16 + 1），随代码提交。
- 以 `git add -f` 把 D03、D05、D13、D14 四份决策记录与 S41～S46 六份场景文档入库，随代码提交。

### 2.127.6 不做的

- 不改 `.gitignore`：参考资料与验收产物不应入库。
- 不给通用的 `openlogos verify` 加随包资产预检：随包清单只存在于 OpenLogos 自身仓库。
- 不把 `applyDecisionRecords` 的 journal 与取号重排接入 CLI merge。

### 2.127.7 实现与测试位置

| 内容 | 实现 | 测试 |
|---|---|---|
| 规格提交清单与持久化、重试取回 | `cli/src/commands/merge.ts`、`cli/src/lib/merge-direct.ts`、`cli/src/lib/merge-amend.ts` | UT-S09-585～587、UT-S09-590、ST-S09-228 |
| 决策计数器对齐 | `cli/src/lib/merge-direct.ts`（项目元数据字节）、`cli/src/lib/decision-record.ts`（复用） | UT-S09-588、UT-S09-589 |
| 指令文件第 5 步 | `cli/src/commands/init.ts` | UT-S09-591 |
| 随包资产生成步骤 | `cli/scripts/build-bundled-assets.mjs`、`cli/scripts/build-asset-manifest.mjs`、`cli/scripts/bump-version.mjs`、`cli/package.json`、`cli/test/global-setup.ts`、`scripts/repo-release-policy.json`、`scripts/release-gate.mjs`（旧默认测试入口迁移）、`cli/scripts/test-with-assets-check.mjs`（跨 shell 的验收预跑入口） | UT-S08-102～110、ST-S08-46 |

## 2.128 Cursor 活跃提案下的 shell 重定向识别（cursor-heredoc-redirect-parse）

> 来源：Team 需求池 openlogos #33（提案决策 C02～C06）；由 guard-readonly-registry-access（Team #30）提案评审 proposal-r1 F1 发现。规范权威见 `spec/pretooluse-guard.md`「Cursor hooks 部分强度门禁适配合同 > 事件字段归一化」中 `beforeShellExecution` 一条。本节只改 Cursor 在有活跃提案时对 shell 命令「是否有重定向、重定向写向哪里」的识别；提案范围判定、各阶段规则、安全白名单与拒绝文案不变。

### 2.128.1 背景

- Cursor 的 `beforeShellExecution` 在有活跃提案时必经 `decideShellLegacy`（`plugin-cursor/hooks/runtime.cjs`）。它以文本模式 `SHELL_WRITE_PATTERNS`（含 ` > `、` >> `）判断是否写入，再以正则 `/ >{1,2} *([^ ]+)/` 从整段命令文本中取第一个「重定向目标」，并以项目根为基准解析。
- 这两步不区分 heredoc 正文、引号内文字与真正的 shell 重定向。本仓 `ready-to-delta` 阶段执行下面的只读脚本时，`0)` 被当作目标路径交给提案范围判定而被拒绝：

  ```
  python3 - <<'EOF'
  label = "x"
  print(len(label) > 0)
  EOF
  ```

- 同一正则还只判第一个目标（`python3 gen.py > deltas/ok.md 2> src/x` 的第二个目标不判定），不识别不带空格的重定向（`python3 gen.py >src/x`），也不考虑命令的执行目录与命令中的 `cd`。
- Claude Code 在有活跃提案时对 Bash 照常放行（`plugin/bin/guard-check` 的活跃提案分支），不受此问题影响。

### 2.128.2 适用范围

- **适用**：Cursor `beforeShellExecution`，launched 项目、有活跃提案（`logos/.openlogos-guard` 存在）、平台非 win32、命令未命中安全白名单、事后检查引擎可用（下称「解析器路径」）。
- **不适用、逐条不变**：
  - 无活跃提案时的判定（git 判据下的事前轻判、非 git 回落的既有 shell 判定）；
  - initial 生命周期的放行；
  - win32 下的 PowerShell 分支 `decideWindowsShell`；
  - 先于本判定的受限命令（C14）、已配置门禁的环境登记表（§2.126）与 guard 自有状态检查；
  - Claude Code、qoder、workbuddy、zcode 的判定。
- **安全白名单优先**：命中 `SHELL_SAFE_PATTERNS`（如 `^echo `、`^cat `、`^python3 -c`）的命令照旧直接放行，不进入以下判定（与 `spec/pretooluse-guard.md`「Windows shell 输入的判定顺序」中「非 win32 维持白名单先判」一致）。`echo x > src/a` 在 plan 阶段放行是既有行为，本节不改。

### 2.128.3 写入信号

解析器路径以共享 Bash 解析器（事后检查引擎 `guard-post-check.cjs` 导出的 `parseShell` / `writeTargets`，Cursor 部署副本为 `.cursor/hooks/openlogos-guard-post.cjs`）识别三类写入信号：

**(a) 输出重定向**：`parseShell` 全部段（含命令替换与子 shell 内部段）中输出类的重定向。heredoc 正文与引号内文字不产生输出重定向。`SHELL_WRITE_PATTERNS` 中的 ` > `、` >> ` 两项在解析器路径下不再按文本匹配。

**(b) 不能按字面忽略的 heredoc 正文**：逐个 heredoc 判定，接收方与可疑文本绑定到同一份正文。

1. **正文的界定**：与 Bash 及 `parseShell` 的 heredoc 跳过规则相同——同一行的多个 heredoc 按出现顺序排队，从该行之后逐行读取，到与定界符相同的行为止；`<<-` 先去掉行首制表符再比较。实现可复用 Cursor 运行时 `grsTokenize` 已有的正文读取。
2. **接收方**：带该 heredoc 的段（接收正文的命令），以及其后以 `|` 相连的同一管道各段（`parseShell` 段的 `sep` 为 `|` 表示与前一段相连）。以换行、`;`、`&&`、`||`、`&` 与该管道分隔的其他段不是接收方。
3. **正文可能由 shell 执行**：接收方中任一段的命令词为 `sh`、`bash`、`zsh`、`dash`、`ksh`、`fish`、`eval`、`source`、`.`。接收方无法确定时同样按可能由 shell 执行处理：
   - 接收方中任一段的命令词含变量或通配、缺失，或为会把参数当命令执行的包装命令（`env`、`sudo`、`doas`、`exec`、`command`、`builtin`、`nohup`、`time`、`timeout`、`nice`、`xargs`）；
   - 带该 heredoc 的段位于命令替换或子 shell 内部。
4. 某个 heredoc 满足下列任一条件即 (b) 成立：
   - 定界符未加引号（`parseShell` 标定界符词 `quoted` 为假，含 `<<EOF` 与 `<<\EOF`），且它自己的正文含 `$(` 或反引号——正文可能被宿主 shell 执行命令替换；
   - 它的正文可能由 shell 执行（第 3 项），且它自己的正文命中修复前的 ` > ` 或 ` >> ` 文本模式。

   两项都只看该 heredoc 自己的正文；其他 heredoc 的正文与正文之外的命令文本不参与匹配。
5. 不满足 (b) 的正文按字面数据处理，其中的比较符不贡献信号，例如：引号定界符且交给非 shell 命令的正文；未引号定界符但自身不含 `$(` 与反引号、且交给非 shell 命令的正文；交给 shell、但自身既不含 ` > ` / ` >> ` 文本、也不属于第 4 项第一种情形的正文。

**(c) 其余写入模式**：`SHELL_WRITE_PATTERNS` 去掉 ` > `、` >> ` 两项后，照旧按整条命令文本匹配，含 heredoc 正文（如 `writeFileSync`、`mkdirSync`、`sed -i`、`| tee`）。

### 2.128.4 目标的解析基准

- **命令执行目录**只取 hook 输入的 `cwd`（非空字符串）。`cwd` 缺失时执行目录无法确定；`workspace_roots` 只用于既有的项目根定位，不作为执行目录——同一工作区可以从项目根或提案子目录启动命令，只给工作区根的事件无法区分二者。
- **有效工作目录**：从执行目录出发，按 `writeTargets` 的规则推进——命令中的 `cd` 段改变其后相对目标的基准；`cd` 的参数无法确定（含变量、`-` 等）后，其后的相对目标无法确定。
- **归类**：每个输出重定向目标归入三类之一：
  - **项目内**：可确定、解析为绝对路径后（与项目根同按 realpath 比较）位于项目根之内；
  - **项目根之外**：可确定且位于项目根之外，含 `/dev/null`；
  - **无法确定**：目标含变量、命令替换、通配或 `~`；或目标为相对路径而执行目录、有效工作目录无法确定。
- 绝对路径目标不受执行目录影响。
- 项目根定位不变：`cwd`，否则 `workspace_roots` 第一项，否则进程目录，向上查找 `logos/logos.config.json`。

### 2.128.5 判定顺序

| 步骤 | 条件 | 结论 |
|---|---|---|
| ① | 命中安全白名单；或项目为 initial 生命周期 | 放行（不变） |
| ② | 存在项目内目标，且其中任一按提案范围判定（`decidePathScope`）不允许 | 拒绝，原因中的目标路径为该目标（相对项目根） |
| ③ | 存在无法确定的输出重定向目标，或 (b) 成立 | 既有阶段规则：`writing` / `ready-to-delta` / `delta-writing` / `ready-to-merge` 拒绝，其他阶段放行 |
| ④ | 存在项目内目标（此时都已允许） | 放行；与修复前「有重定向目标时只判重定向」相同，不因同一命令中的 (c) 改变结论 |
| ⑤ | 只有 (c) | 既有阶段规则 |
| ⑥ | 没有任何写入信号，或只有项目根之外的目标 | 放行 |

- 项目根之外的目标不判定，依据 `spec/pretooluse-guard.md`「管辖边界（项目根之外路径放行，规范性）」。
- 拒绝时输出格式、退出码与原因字段（active change、proposal_step、允许范围、目标路径、下一步动作）不变。
- 放行时，git 判据生效且命令非只读时照常调用引擎 `snapshot`（不变）。

示例（本仓、活跃提案 `<slug>` 处于 `ready-to-delta`，`cwd` 为项目根，未特别说明时）：

| 命令 | 结论 | 依据 |
|---|---|---|
| 上文 #33 原例 | 放行 | 无输出重定向；引号定界符正文交给 `python3`，(b) 不成立；(c) 不命中 |
| 原例后另起一行 `bash --version` | 放行 | `bash --version` 不是该 heredoc 的接收方 |
| `python3 - <<'PY'`（正文 `print(2 > 1)`）后接 `bash <<'SH'`（正文 `:`） | 放行 | 交给 bash 的正文自身不含 ` > `；Python 正文不参与 |
| `python3 gen.py "a > b"` | 放行 | 引号内的 `>` 不是重定向 |
| 原例的定界符行改为 `python3 - <<'EOF' > logos/changes/<slug>/tasks.md` | 放行 | 项目内目标为当前提案 `tasks.md`，plan 阶段允许 |
| 同上，`cwd` 为 `logos/changes/<slug>`，目标写作相对的 `tasks.md` | 放行 | 以执行目录解析为当前提案 `tasks.md` |
| 同上，`cwd` 缺失、只有 `workspace_roots` | 拒绝 | 相对目标无法确定，③ 阶段规则 |
| `python3 gen.py >src/x`、`python3 gen.py > logos/changes/<slug>/tasks.md 2> src/x` | 拒绝 | `src/x` 为项目内目标且不在 plan 阶段范围 |
| `python3 gen.py > /tmp/out 2>/dev/null` | 放行 | 只有项目根之外的目标 |
| `python3 - <<'EOF' \| bash`（正文 `print("echo x > src/a")`）、`bash <<'EOF'`（正文 `echo x > src/a`） | 拒绝 | 正文交给 shell 且含 ` > `，③ |
| `python3 - <<EOF`（正文含 `$(date > src/z)`） | 拒绝 | 未引号定界符且正文含 `$(`，③ |
| `node - <<'EOF'`（正文 `require('fs').writeFileSync('a', 'b')`） | 拒绝 | (c) 命中 `writeFileSync`，⑤ |
| `echo x > src/a`、`cat <<'EOF' \| bash`（正文 `echo x > src/a`）、`cd $D && python3 gen.py > tasks.md` | 放行 | 以 `echo `、`cat `、`cd ` 开头，命中安全白名单直接返回，不进入 ②～⑥（① 不变） |

同样的命令在 `coding` 等实现阶段：② 仍按提案范围判定项目内目标（实现阶段范围宽，通常允许），③、⑤ 放行。

### 2.128.6 引擎不可用时的兼容回退

- **适用**：引擎找不到、加载失败，或 `parseShell` / `writeTargets` 抛出异常。
- **结论**：`decideShellLegacy` 与修复前逐字相同——` > ` / ` >> ` 文本信号；`/ >{1,2} *([^ ]+)/` 取第一个目标，并以项目根为基准解析。
- **该分支保留修复前的全部已知缺口**：
  - #33 原例仍被误拦；
  - 只判第一个重定向目标；
  - 不识别不带空格的重定向；
  - 不考虑执行目录与 `cd`；
  - 项目根之外的目标被拒。
- 它的覆盖面可能小于解析器路径，**不承诺「只会多拦」**。
- 拒绝原因同样按修复前取值：有活跃提案时不附 `openlogos sync` 补齐提示；该提示只在无活跃提案的非 git 回落中追加，不变。

### 2.128.7 已知限制

- 非 shell 解释器在脚本内部构造的写入，不再因正文偶然含 ` > ` 而被拦，如 Python 的 `os.system("echo x > f")`。这与解释器执行脚本文件（`python3 gen.py`）时脚本内部的写入一样，修复前也只在正文碰巧含 ` > ` 时被拦（`open(f, 'w')` 本就放行），并非事前轻判的有效覆盖。
- (b) 对「正文可能由 shell 执行」按命令词判断：`python3 -c 'import os; os.system(...)'` 这类经解释器再调用 shell 的写法不在识别范围内。
- 同一命令中可确定的重定向目标都被允许时放行，不再看其他写入模式（④，修复前即如此）；混合写命令的阶段策略另行讨论，不在本节范围。
- 安全白名单命令（以 `echo `、`cat `、`cd ` 等开头）不经本节判定（①，修复前即如此）：`cat <<'EOF' | bash` 的正文、`cd … && … > 目标` 的重定向都不会被识别。

### 2.128.8 实现与测试位置

| 内容 | 实现 | 测试 |
|---|---|---|
| 解析器路径与写入信号 (a)(b)(c) | `plugin-cursor/hooks/runtime.cjs` 的 `decideShellLegacy`（新增解析器路径选项）、`decideShell` 活跃提案分支（传入 hook 输入的 `cwd`） | UT-S09-592～596 |
| 执行目录与目标归类 | 同上；复用共享引擎 `parseShell` / `writeTargets`（只调用、不修改） | UT-S09-597 |
| 引擎不可用的兼容回退 | 同上；旧版（0.16.47）输出固化为基线夹具 `cli/test/fixtures/cursor-redirect-baseline-0.16.47.json`，由 `cli/test/fixtures/gen-cursor-redirect-baseline.mjs` 在具备该提交的检出中生成 | UT-S09-598 |
| 不适用范围逐条不变 | 同上；对照同一基线夹具 | UT-S09-599 |
| 端到端 hook 入口 | 同上 | ST-S09-229 |
| 安装态 | 随包 `cursor-plugin-template/hooks/runtime.cjs`，经 `openlogos sync` 部署为 `.cursor/hooks/openlogos-runtime.cjs` | SMOKE-core-460～461 |

## 2.129 delta 正文标题重定位越界报违规与新建文档写法（delta-heading-depth-guidance）

> 来源：Team 需求池 openlogos #35、#36（提案决策 C01～C05）。机器契约见 `spec/cli-json-output.md`「change-lint 正文标题重定位越界（L4，delta-heading-depth-guidance）」；场景见 `core-S35-change-lint.md`「S35 正文标题重定位越界（delta-heading-depth-guidance）」。本节不改标题重定位规则，只改越界时的报告方式与 change-writer 的新建文档写法。

### 2.129.1 背景

- 章节 delta 的正文标题在合成时按重定位规则调整级别（§2.129.2）。规则算出的级别超过 H6 时，`rebaseDeltaBodyHeadings`（`cli/src/lib/markdown-section-authority.ts`）直接抛出异常，章节合成 `composeSections` 的 `ADDED` 与 `MODIFIED` 两处都不捕获；其余合成失败都以结构化结果返回，唯独这一种抛出。
- change-lint 的 L4「`ADDED` 锚合成后唯一性」前移点调用同一合成，异常冒出 `runChangeLint`，`openlogos change-lint` 以 exit 1 退出、没有 JSON 信封；merge 的准入判定就是 `runChangeLint`，同样崩溃。
- 只含 `MODIFIED` 的 delta 不进入该前移点：lint 通过，merge 的合成阶段才以 `MERGE_DELTA_INVALID` 拒绝。
- change-writer 的 S39 场景模板要求 `## ADDED — <真实标题>` 段内第一行再写 `# SXX：场景名称`。两者文字相同时合成出两个同名章节，change-lint 报 `delta_section_anchor_unresolvable`；技能也没有说明正文标题会被下沉，作者照搬已有需求文档用 `#####` 写验收条件的写法就越界。

### 2.129.2 重定位规则（不变）

- 段标题级别：顶层 `ADDED` 为 H2；带父章节的 `ADDED`（锚为 `父 > 子`）为父章节级别加一，最大 H6；`MODIFIED` 为目标章节在主文档中的级别。
- 正文最浅标题不深于段标题下一级时，正文全部标题整体下沉，使最浅标题落在段标题下一级，其余标题保持相对层级；正文最浅标题已经更深时不动。代码围栏内的伪标题不参与。
- 由此，正文从最浅到最深的标题层级跨度不能超过「6 − 段标题级别 − 1」：顶层 `ADDED` 段最多相差 3 级；段标题为 H6 时正文不能有标题。
- 整体上提正文标题不能消除越界：上提多少级，最浅标题就被多补回多少级，跨度不变。例：顶层 `ADDED` 正文 H2、H6 落到 H3、H7；整体上提为 H1、H5 仍落到 H3、H7；保留 H2、只把 H6 上提为 H5，落到 H3、H6。
- 修改一个 H5 章节时，正文单独一个 H3 会合法落到 H6；正文同时含 H3 与 H4，H4 落到 H7，越界。
- H6 章节下不能新增子章节：带父章节的 `ADDED` 其父章节为 H6 时，新增标题封顶为 H6、与父章节同级，路径锚的父子关系不成立。正文含标题时先报 `delta_heading_too_deep`；正文改为加粗后仍按既有规则报 `delta_section_anchor_unresolvable`。新增章节应挂到 H5 或更浅的父章节下。

### 2.129.3 越界的结构化失败

- `rebaseDeltaBodyHeadings` 不再抛出。越界时返回结构化结果：按标题在正文中的出现顺序取第一个越界的标题，带上它的文本、原级别与重定位后的级别。
- `composeSections` 把它作为合成失败返回，与其余合成失败同一返回方式；失败带区分字段（越界与其余合成失败分开）、段的 op 与锚，以及上述标题信息。合成在第一个失败处停止。
- `composeOpenLogosMarkdown` 遇到该失败照旧抛出，消息保持「Delta 正文标题重定位超出 H1-H6：<标题文本>」前缀；`merge-direct` 照旧把它报为 `MERGE_DELTA_INVALID`，作为 lint 之后的最后一道防线。
- `verifyAgentMaterialOutcome` 中对 `MODIFIED` 正文的重定位读取同一结构化结果，结论不变。

### 2.129.4 change-lint 违规 `delta_heading_too_deep`

- **登记**：新增违规码 `delta_heading_too_deep`，进入 `CHANGE_LINT_VIOLATION_CODES` 的 L4 组；不新增检查层，不改检查项标识集合与总数，层归属由 `pushViolation` 当场登记。不带 `flow_reason`。
- **进入条件**：与 L4「`ADDED` 锚合成后唯一性」前移点相同——
  - 章节通道的 `.md` delta（整文件封装与封装不合法的 delta 不进入）；
  - 按逐目标前态判定未冻结且可读：未合并取磁盘事实；已合并且有待应用修正时取合并基线、照常判定；delta 摘要与已合并摘要相同或基线不可读时冻结、不重放；
  - `RENAMED` 块形态合法。

  不另设「提案未合并」条件。
- **适用的段**：`ADDED` 与 `MODIFIED`，不论 delta 中有没有 `ADDED` 段。
- **每份 delta 至多一条**，指向合成时第一个越界的段。
- **字段**：`path` 为 delta 路径；`message` 写明段的 op、锚、越界标题的文本、原级别与重定位后的级别；`fix_hint` 写明 §2.129.2 的规则与层级跨度上限，并给出改法：
  - 保留最浅标题的级别，只把过深的小节上提，缩小层级跨度（整体上提无效）；
  - 或把过深的标题改成加粗段落标题；
  - 段标题已是 H6 时，正文标题改为普通段落或加粗文字；
  - 新建整篇文档可改用 Markdown 整文件封装（首行 `## ADDED — <目标路径>（新文件，整文件）`），正文标题原样落盘。
- **不双报**：同一份 delta 越界时，`ADDED` 锚唯一性不再报 `delta_section_anchor_unresolvable`；§2.85 的 test 目标后态照旧不纳入集合。其余检查照常进行，其他违规照常报出。
- **合并**：merge 的准入判定等于 change-lint 的完整结论，按既有「change-lint 未通过」路径拒绝（exit 1，`--format json` 时 stderr 错误信封码 `MERGE_ADMISSION_REJECTED`）：新建目标不存在、已有目标内容不变、不写本次合并的成功标记（`SPEC_MERGED`）。准入前既有的 `[code]` 自动重置照旧执行，不在本节范围。

### 2.129.5 change-writer 的新建文档写法

change-writer 技能（`skills/change-writer/SKILL.md` Step 6）写明新建整篇 Markdown 文档的两种合法写法，需求文档、场景实现、测试用例等新建 `.md` 均适用：

| 写法 | 形态 | 标题 | 适用 |
|---|---|---|---|
| 整文件封装 | 首行 `## ADDED — <目标路径>（新文件，整文件）`，其后为文档最终字节 | 原样落盘，不重定位 | 要沿用已有文档的标题层级，如需求文档以 `#####` 写验收条件 |
| 章节 `ADDED` | 一个 `## ADDED — <文档标题>` 段，段标题即文档标题 | 按 §2.129.2 重定位：正文最浅标题浅于 H3 时整体下沉到 H3，正文标题最多相差 3 级 | 层级较浅的文档 |

- 章节写法下，段内不得再写与段标题同名的标题。
- S39 场景模板（「S39 场景 CREATE canonical 模板与结构 lint 收据」）按章节写法修正：场景编号与名称只写在 `ADDED` 段标题里，正文从 `## 场景目标` 写起。
- 英文技能 `skills/change-writer/SKILL.en.md` 的 Step 6 补同一条标题层级规则。

### 2.129.6 不变的部分

- 重定位规则本身；未越界 delta 的合成结果、change-lint 与 merge 的结论。
- 不自动截断或改写过深的标题。
- `delta_section_anchor_unresolvable` 对同名章节的判定；Markdown 整文件封装只在新建目标时受理。
- change-lint 的信封、violation 字段、排序与 exit code 三分流。

### 2.129.7 实现与测试位置

- 代码：`cli/src/lib/markdown-section-authority.ts`（`rebaseDeltaBodyHeadings`、`composeSections`、`verifyAgentMaterialOutcome`、`evaluateAddedAnchorUniqueness`），`cli/src/lib/change-lint.ts`（L4 判定与违规码登记）。
- 技能：`skills/change-writer/SKILL.md`、`skills/change-writer/SKILL.en.md` 及其随包副本。
- 测试：`core-S35-test-cases.md`「S35 正文标题重定位越界测试（delta-heading-depth-guidance）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.49 正文标题重定位越界安装态 smoke（SMOKE-core-462～463）」。

## 2.130 外部环境定义（external-env-definition）

> 来源：Team 需求池 openlogos #34 第 1 项（提案决策 C00、C02～C08）。规则权威见 `spec/environments.md` §17；机器契约见 `spec/cli-json-output.md`「外部环境定义（external-env-definition）」；场景见 `core-S41-environment-registry.md`「外部环境定义（external-env-definition）」；生成指令的硬红线见 `spec/agents-md.md` 与 `core-S08-sync-ai-tools.md`。

### 2.130.1 背景

- RunLogos Team 改为按版本发布（runlogos 仓库 `logos/resources/reference/team-versioned-release-discussion.md`）：环境由 Team 定义，部署与冒烟由 Team 绑定的执行机在版本分支上执行；部署脚本、参数、冒烟用例仍从仓库读取；门禁由 Team 判定。
- CLI 此前只从仓库登记表（`logos/environments.yaml`）读环境。执行机要按 Team 的定义部署，只能改写工作区文件，既污染版本分支，又会被已配置门禁的登记表保护拦住。
- OpenLogos CLI 开源，必须能脱离 Team 使用：本能力是通用的「外部环境定义」输入，不依赖 Team。

### 2.130.2 用户可见行为

- 执行机设置环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，值为一份 JSON 外部定义文件的绝对路径（格式见 §17.3）。之后 `env`、`deploy`、`deploy-done`、`smoke`、`approve`、`accept`、`status` 等全部命令按合并后的环境工作。
- 外部定义只能写环境的 id、显示名、tier、别名、说明、health 与版本地址、密钥变量名；部署配置与门禁字段写进外部定义即判非法。
- 合并（§17.4）：
  - 两边都有的环境，治理字段取外部、部署配置取仓库，仓库上的门禁对它不生效；
  - 只在外部的环境加入，但没有部署配置；
  - 只在仓库的环境原样保留，门禁照旧；
  - 提案默认部署环境与按模块的环境归属只取仓库，外部别名改不动模块归属；
  - 部署脱敏取两份密钥名的并集。
- 外部定义非法时命令拒绝执行，不回落为只用仓库定义（§17.6）：文件读不了或格式不对报 `ENV_EXTERNAL_INVALID`；字段非法时 `env check` 逐条列出并标明来源，其余命令报 `ENV_REGISTRY_INVALID`。
- 留痕（§17.7）：`env list` / `env show` 标出每个环境的来源、外部文件摘要与目标指纹；来自外部定义的部署，其账本记录与部署报告写明来源、文件摘要与目标指纹，且以首次受理时为准。
- 账本互认（§17.8）：晋级、审批消耗、当前版本与回滚只采信来源相容的记录；同一环境 id 改指另一目标（目标指纹不同）后，从新目标的第一次部署重新建立历史。

### 2.130.3 门禁口径与防绕过

- **方案 A（决策 C00，用户选定）**：外部定义不带部署审批、晋级、发布级验收、人工验收；这些门禁由派发方在派发前把关，CLI 不接受外部凭证。使用仓库登记表、未提供外部定义的本地流程，门禁照旧、不放松。
- **防绕过（决策 C02，用户选定）**：
  - 全程留痕（§2.130.2 最后两条）；
  - `openlogos init` / `sync` 生成的 AI 指令新增硬红线：AI 在任何模式（含 `--auto`）都不得设置或提供外部环境定义，不得借此改变部署目标或绕过门禁；
  - 不改各宿主的 guard。

### 2.130.4 不变的部分

- 未设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 时，全部命令的行为与输出逐字不变。
- 仓库登记表的格式、校验与门禁规则；`deploy` 只引用仓库内受保护的脚本与工作流（§9 D13）。
- 不写入、不改写工作区内的登记表。

### 2.130.5 不在范围内

- 版本分支组装（#34 第 2 项）、执行机调度、版本流水线、权限与密钥自检（归 RunLogos Team）。
- 外部门禁凭证（方案 B）。

### 2.130.6 实现与测试位置

- 代码：`cli/src/lib/environments.ts`（外部定义读取、校验、合并、目标指纹与账本互认），`cli/src/lib/module-env-scope.ts`（模块归属先按仓库解析），`cli/src/commands/env.ts`、`deploy.ts`、`deploy-done.ts`、`approve.ts`（来源留痕与错误码），`cli/src/commands/init.ts`（生成指令硬红线）。
- 测试：`core-S41-test-cases.md`「外部环境定义测试（external-env-definition）」、`core-S08-test-cases.md`「生成指令『外部环境定义』硬红线测试用例（external-env-definition）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.50 外部环境定义安装态 smoke（SMOKE-core-464～465）」。

## 2.131 把分支合入当前分支（branch-integrate）

> 来源：Team 需求池 openlogos #34 第 2 项（提案决策 C02～C10；proposal-r1～r4 处置）。规则权威见 `spec/branch-sync.md` §12；机器契约见 `spec/cli-json-output.md`「`openlogos branch integrate --format json`」；场景见 `core-S44-branch-sync-generated-files.md`「把分支合入当前分支（branch-integrate）」。

### 2.131.1 背景

- RunLogos Team 改为按版本发布（runlogos 仓库 `logos/resources/reference/team-versioned-release-discussion.md`）。执行机从主分支拉出 `release/<版本号>`，按归档时间从早到晚，逐个合入研发勾选的已归档提案分支。真正的冲突退回负责研发。
- 既有 `openlogos branch sync`（§2.100）只定义「把主分支同步进提案分支」，清单内的生成文件一律取主分支版本。组装方向相反，直接用 `git merge` 时：
  - 验收报告与测试结果账本几乎每次都冲突；
  - 两边都推进过的计数器可能被合成错误的值；
  - 执行机拿不到结构化的冲突结果；
  - 也看不出分支历史中是否夹带了别的提案、归档之后是否还有未验收的提交。
- OpenLogos CLI 开源，本能力是通用的分支合入，不依赖 Team。

### 2.131.2 命令与用户可见行为

- 新增 `openlogos branch integrate <ref> [--expect-proposal <slug>]... [--abort-on-conflict] [--format json]`。在目标分支（当前 HEAD，通常是版本分支）上，把来源分支 `<ref>` 合入。
- `<ref>` 必填，不读 `branch_sync.base_branch`，也不读远端默认分支。
- 结果有三种：
  - 「已合入」：退出码 0，完成合并提交或快进；
  - 「已是最新」：退出码 0，零改动；
  - 「仍有冲突」：退出码 2，列出剩余冲突的路径、类别与原因，不给内容。
- 前置条件、模块事务锁与恢复门、未入库文件的占用检查、中途失败回退，与 `branch sync` 相同，错误码也相同。
- JSON 结果给出来源与目标、引入的已归档提案、被处置的生成文件、登记表状态与计数器、剩余冲突、被清除的标记与是否已中止。

### 2.131.3 来源检查

发起合并之前只读 git，任一不满足即以 `BRANCH_SOURCE_NOT_INTEGRABLE` 拒绝，零改动：

| 原因 | 何时 |
|---|---|
| `active-proposal` | 来源分支中有未归档的提案目录 |
| `no-archived-proposal` | 来源分支没有引入任何已归档提案 |
| `unexpected-proposal` | 给出名单时，引入了名单外的提案（例如被移出版本的提案随返修分支的历史回来） |
| `missing-expected-proposal` | 给出名单时，名单中的提案既不在目标分支已归档，也不由本次引入 |
| `unverified-tail` | 最后一个引入提案的归档提交之后，来源分支还有任何改动 |

- 「归档提交」是首次添加该提案归档目录的提交，事后编辑归档文档不推进它。
- 目标分支已包含来源分支时，只核对名单中的提案是否都已在目标分支归档，全部到位才返回「已是最新」。

### 2.131.4 生成文件与登记表

- 处置清单与 `branch sync` 相同（验收报告、模块验收报告、测试结果账本、配置的回归与增量结果、`branch_sync.replace_paths`）。处置改为三方：
  - 只有来源分支改过的，照常合入，例如来源提案新增的模块验收报告；
  - 两边都改且不同时，取目标分支版本。
- 版本的结论以发布级验收报告 `logos/resources/verify/release/acceptance-report.md` 为准；测试结果账本由发布级验收整份覆盖。
- 登记表沿用三方条目合并：以目标分支为底稿，计数器取较大者，两个提案取了同一编号而内容不同时报冲突，交给负责研发处理。

### 2.131.5 冲突、中止与标记

- 默认保留合并现场，由调用方解决后提交或放弃。目标分支上未归档提案的验收与交付标记被清除。
- 带 `--abort-on-conflict` 时，收集完冲突立即中止，工作区、索引与分支指向回到合入前，标记一律不动，结果带 `aborted: true`。执行机无人值守时用这一方式，把版本分支留在干净状态再退回提案。

### 2.131.6 调用约定（规范写明，CLI 不执行）

- **退回后的返修**：负责研发在原提案分支上新建修正提案，用 `openlogos branch sync --base release/<版本号>` 同步并解决冲突，通过修正提案的提案级验收，归档、提交、推送并报告修正提案名。执行机再次合入时，名单同时给出原提案与修正提案。
- **版本分支合回主分支**：不使用本命令。固定已部署且生产冒烟通过的提交 S：
  1. 主分支 HEAD 必须等于 S 或是 S 的祖先，否则停止、不打标签，交回版本流程；
  2. 执行 `git merge --ff-only S`；
  3. 核对 HEAD 等于 S；
  4. 版本标签打在 S 上。

### 2.131.7 不变的部分与不在范围内

- `branch sync` 与 `branch status` 的行为、输出与退出码不变（用法提示多列出 `integrate`）。不新增配置项。
- 不做一次合入多个分支、合入后重新生成报告、登记表之外的编号碰撞检测、拉分支、推送、拉取、打标签与合回主分支命令。

### 2.131.8 实现与测试位置

- 代码：`cli/src/lib/branch-sync.ts`（`runBranchIntegrate`，与 `runBranchSync` 共用前置检查、锁、占用检查、登记表合并、标记清除、冲突收集与失败回退；新增来源检查、三方清单处置与中止）；`cli/src/commands/branch.ts`（子命令、参数与输出）；`cli/src/i18n/` 中 zh/en 文案。
- 测试：`core-S44-test-cases.md`「五、分支合入测试（branch-integrate）」UT-S44-29～42、ST-S44-06～09；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.51 分支合入安装态 smoke（SMOKE-core-466～467）」。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.51 本机测试环境发布（branch-integrate）」。

## 2.132 Antigravity CLI 与 Pi Coding Agent 的接入、守卫及诊断

### 2.132.1 工具与资产（补充 §2.38）

`--ai-tool antigravity`、`--ai-tool pi` 分别对应 agy 和 pi。注册表在 workbuddy 后依次加入两端。原菜单 1～9 保留，新增 10 和 11。all 按注册顺序展开可部署项，不含 other。历史显式数组按首现去重，不当作 all。未指定工具的默认选择不变。不按命令名前缀猜测工具。对未知配置在写前报错。

| 对象 | 落盘范围 | 规则 |
|---|---|---|
| 共用 | AGENTS.md 的 OPENLOGOS 区块、`.agents/skills/<技能名>/`、`.agents/openlogos/` 内的公共运行文件和归属清单 | 按项目和规范相对路径去重，保留技能相对依赖。不得覆盖同名用户技能。 |
| Antigravity | `.agents/hooks.json` 的 openlogos 条目、`.agents/openlogos/antigravity.cjs` | 只合并 SessionStart 和 PreToolUse 托管处理器，保留禁用选择。 |
| Pi | `.pi/extensions/openlogos.ts` | 仅在项目扩展目录安装薄入口。不改 Pi 的 settings、授信、账户或全局扩展。 |

新建和追加使用 init，存量首次接入使用 adopt，sync 按已配置集合更新，launch 按目标生命周期刷新。选中两端时同一目标只规划一次。先验证包、路径、归属与配置，再提交全部文件。冲突、回读不一致或提交失败要给出路径，恢复受影响文件，最后才提交生命周期与同步戳。已安装的相同版本仍核对资产内容。

### 2.132.2 会话和权限（补充 §2.88.6、§2.113.8）

首次信任、项目规则加载、守卫回调和工具审批分别判定。会话开始时给出模块、提案、阶段、允许范围与下一确认点。启动上下文不得缓存写入权限。恢复、重新加载或改变工作目录后重新绑定。同一会话切换提案、审批或归档时，下一次调用即适用新范围。

对文件和 shell 共用 `spec/pretooluse-guard.md` 的范围规则。可判定的只读操作保留。无法判定的潜在写入、提案状态矛盾、越界及守卫内部错误均明确拒绝。手动模式保留流程确认点，自动授权仍受强制门禁约束。两端均拒绝 AI 修改 ignore/exempt、开关分层验收、代审批或代记录人工验收。分层开关的安装自检检查新入口、注册内容与运行文件，沿用 §2.113.8A 的失败顺序和原因。

### 2.132.3 可观测性

用户可在独立终端查询 status，即使项目扩展根本没有启动也能提醒。仅配置了新宿主时增加 `data.host_guards`，未配置的宿主不返回。每端分别给出安装结论、当前会话状态、稳定原因和可否无人值守，详见 S11、S16 与 `spec/cli-json-output.md`。诊断失败不阻断既有项目状态查询。

D09 要求按实测声明。已安装、仅启动、实际处理过写前检查和允许无人值守是不同结论。只有版本和运行模式有真机证据、入口和运行资产匹配、当前实例具有有效写前证据且异常仍阻断时才可能允许。初始无合格版本时两端一律为 false。Antigravity 普通项目 Hook 异常时可能继续执行，必须显示此限制。Pi 授信不代替逐次审批。禁止用派发业务请求来探测。诊断只供调度预检，不产生授权。
