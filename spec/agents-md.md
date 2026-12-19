# AGENTS.md 生成规范

> 版本：0.3.0
>
> 本文档定义 AGENTS.md 的内容结构、生成规则和多平台适配机制。AGENTS.md 是面向 AI 助手的指令文件，让 AI 工具打开项目就知道该遵循什么规范。

## 概述

AGENTS.md 放在项目根目录。当 AI 工具（Cursor、Claude Code、OpenCode 等）打开项目时，自动读取此文件，了解项目遵循的规范和工作方式。

## 内容结构

```markdown
# AI Assistant Instructions

This project follows the **OpenLogos** methodology.
Read `logos/logos-project.yaml` first to understand the project resource index.

## Project Context
- Config: `logos/logos.config.json`
- Resource Index: `logos/logos-project.yaml`
- Tech Stack: [从 logos-project.yaml 读取]

## Methodology Rules
1. Never write code without first completing the design documents
2. Follow the Why → What → How progression
3. All API designs must originate from scenario sequence diagrams
4. All code changes must have corresponding API orchestration tests
5. Use the Delta change workflow for iterations (see logos/changes/ directory)
6. All generated test code must include an OpenLogos reporter
7. Deployment is a human confirmation point; AI must not deploy without explicit authorization
8. If deployment is required, smoke tests must be designed with the test plan and run via `openlogos smoke` after deployment
9. For launched-project change proposals, deployment and smoke decisions must be made at proposal level. A module-level deployment gate is only a default and must not force deploy/smoke for a proposal that explicitly does not require deployment.

## Document Edit Verification
[Fixed locale-specific paragraph — re-read from disk after Markdown/text spec edits]

## Interaction Guidelines
When the user's request is vague or they ask "what should I do next":
1. Scan `logos/resources/` to determine the current project phase
2. Suggest the specific next step based on what's missing
3. Provide a ready-to-use prompt the user can directly say
4. Never start generating documents without confirming key information

Phase detection logic:
- `logos/resources/prd/1-product-requirements/` is empty → suggest Phase 1 (prd-writer)
- requirements exist but `2-product-design/` is empty → suggest Phase 2 (product-designer)
- design exists but `3-technical-plan/1-architecture/` is empty → suggest Phase 3 Step 0 (architecture-designer)
- architecture exists but `3-technical-plan/2-scenario-implementation/` is empty → suggest Phase 3 Step 1 (scenario-architect)
- scenarios exist but `logos/resources/api/` is empty → suggest Phase 3 Step 2 (api-designer + db-designer)
- API/DB exists but `3-technical-plan/3-deployment/` is empty → suggest Phase 3 Step 3 (deployment-designer)
- deployment plan exists but `logos/resources/test/` is empty → suggest Phase 3 Step 4a (test-writer)
- test cases exist but `logos/resources/scenario/` is empty → suggest Phase 3 Step 4b (test-orchestrator, API projects only)
- orchestration tests exist but `logos/resources/implementation/` is empty → suggest Phase 3 Step 5 (code-implementor)
- code generated but `logos/resources/verify/acceptance-report.md` is missing or verify has not passed → suggest Phase 3 Step 6 (`openlogos verify`)
- verify passed but deployment is required and `deployment-report.md` is missing → suggest Phase 3 Step 7 (deployment-executor, human confirmation required)
- deployment done but `smoke-report.md` / `SMOKE_PASS` is missing → suggest Phase 3 Step 8 (`openlogos smoke`)
- smoke passed → suggest `openlogos launch`

Step 5 execution rules (large tasks):
1. Large implementation can be split by scenario/module, but each batch must be closed-loop
2. Each batch must include business code + UT/ST test code + OpenLogos reporter
3. Before generating code, list the UT/ST case IDs covered in this batch and keep IDs aligned with `logos/resources/test/*.md`
4. Do not postpone all tests to the final batch

Deployment rules:
1. AI must not run deployment commands unless the user explicitly authorizes deployment
2. AI must read `logos/resources/prd/3-technical-plan/3-deployment/` before deployment
3. Deployment completion must be followed by `openlogos smoke`
4. Initial modules can be launched only after verify, deployment, and smoke gates pass, unless explicitly marked as not requiring deployment

## Active Skills
[根据 `logos.config.json` 的 `aiTool` 字段动态生成，并按 OpenLogos 方法论技能与项目专属技能分组]

当 aiTool = "cursor" 时，列出 `.cursor/skills/` 下部署的 OpenLogos 原生 Agent Skills：
- `skills/prd-writer` — `.cursor/skills/prd-writer/SKILL.md`
- `skills/product-designer` — `.cursor/skills/product-designer/SKILL.md`
- ...（共 13 项，另含 `disable-model-invocation: true` 的 OpenLogos 显式命令 Skills 与 change-reviewer subagent）

生成内容必须包含固定的 guard 强度说明行：Cursor 下写入门禁为部分强度（`beforeShellExecution` 事前判定 shell 写入 + `afterShellExecution` 事后检查 shell 写入 + `afterFileEdit` 编辑事后检测）；OpenLogos 未接入 `preToolUse`，cursor-agent CLI 与 Cursor IDE 的文件编辑均为事后报告，不得声称 IDE 获得 preToolUse 硬拦（guard-versioned-content-scope C11）。历史 `.cursor/rules/*.mdc` 托管清单已由 Skills 取代，不再生成。

当 aiTool = "claude-code" 或 "other" 时，列出 `logos/skills/` 下部署的 OpenLogos 方法论 `SKILL.md` 文件：
- `skills/prd-writer` — `logos/skills/prd-writer/SKILL.md`
- `skills/product-designer` — `logos/skills/product-designer/SKILL.md`
- ...（共 13 项）

若项目存在 `.claude/skills/<skill>/SKILL.md`，生成内容必须单独列为“项目专属 Skills”，并说明它们属于当前仓库规则，不属于 OpenLogos 官方方法论插件；不得把它们描述成 `/openlogos:*` 能力。

当 aiTool = "codex" 时：
- **兼容模式**：继续保留 `AGENTS.md` + OpenLogos managed block。
- **原生插件模式（推荐）**：通过 `.agents/plugins/marketplace.json` 加载 `openlogos` 插件；OpenLogos 方法论技能显示为 `openlogos:<skill-name>`；项目专属技能必须位于项目自己的插件命名空间或明确的 repo-scoped local skill 中。

当 aiTool = "opencode" 时：
- **兼容模式**：继续使用 `AGENTS.md` + `logos/skills/*/SKILL.md`
- **原生插件模式（推荐）**：通过 `opencode.json` 的 `plugin` 字段或 `.opencode/plugins/` 加载 OpenLogos 插件；`AGENTS.md` 作为兜底指令保留

## Conventions
- [从 logos-project.yaml 的 conventions 段读取]
- When writing Markdown files that contain triple-backtick code blocks inside other code blocks, use 4-backtick fences (````) for the outer block
```

`createAgentsMd`（`cli/src/commands/init.ts`）在 **Interaction Guidelines** 与 **Active Skills**（若存在）之间插入 **Document Edit Verification** 固定段落：每次写入或修改 Markdown / 文本类规格后，须从磁盘读回修改片段并展示原文；禁止仅以概括性文字作为唯一交付；纯 typo 可仅展示受影响行或等价 diff。文案随 `locale`（`zh` / `en`）切换。

## 生成规则

### 数据来源

AGENTS.md 的内容从以下文件中自动提取：

| 字段 | 来源 |
|------|------|
| Tech Stack | `logos-project.yaml` → `tech_stack` |
| Active Skills | `logos.config.json` → `aiTool` 字段决定路径前缀 + 扫描项目中已部署的 Skills |
| Conventions | `logos-project.yaml` → `conventions` |
| Methodology Rules | 固定内容（OpenLogos 核心规则） |

### 核心规则（固定内容）

以下规则在所有 OpenLogos 项目中一致，不可自定义：

1. Never write code without first completing the design documents
2. Follow the Why → What → How progression
3. All API designs must originate from scenario sequence diagrams
4. All code changes must have corresponding API orchestration tests
5. Use the Delta change workflow for iterations
6. All generated test code must include an OpenLogos reporter (see spec/test-results.md)
7. Deployment is a human confirmation point; AI must not deploy without explicit authorization
8. If deployment is required, smoke tests must be designed and run via `openlogos smoke` after deployment
9. For launched-project change proposals, deployment and smoke decisions must be made at proposal level. A module-level deployment gate is only a default and must not force deploy/smoke for a proposal that explicitly does not require deployment.
10. After editing Markdown / text specs, re-read from disk and show excerpts to the user (see 「文档修改后的验证」生成段)

### Skill 命名空间生成规则

OpenLogos 生成的 AI 指令必须明确区分：

| 类型 | 归属 | Codex 表达 | Claude Code 表达 | 说明 |
|------|------|------------|------------------|------|
| OpenLogos 方法论技能 | OpenLogos 官方 | `openlogos:<skill>` | OpenLogos 官方插件 / `logos/skills/*` | 只表达 OpenLogos 方法论流程 |
| 项目专属技能 | 当前仓库或产品团队 | `<project-plugin>:<skill>` 或 repo-scoped local skill | `.claude/skills/<skill>` 或项目独立插件 | 表达当前仓库工程、发布、业务规则 |

生成规则：
1. `openlogos` 命名空间只用于 OpenLogos 官方方法论技能。
2. 未知来源或用户自建 skill 默认视为项目专属技能。
3. `AGENTS.md` / `CLAUDE.md` 可引用项目专属技能位置，但不得把项目专属技能归入 OpenLogos 官方插件。
4. 若项目技能与 OpenLogos 方法论规则都适用，项目技能可补充更具体的工程约束，但不得绕过 OpenLogos 的设计、Delta、verify、deploy、smoke 门禁。

### 提案级部署门禁生成规则

AGENTS.md / CLAUDE.md 的变更管理段必须强调：
- `proposal.md` 的 `## 部署影响` 是活跃提案的部署决策入口。
- 不需要部署的提案不得创建 `[deploy]` section。
- verify PASS 且无需部署时，应提醒用户明确授权执行 `openlogos archive <slug>`。
- 只有提案级需要部署时，才在 verify PASS 后提醒用户明确授权部署。
- 只有提案级需要 smoke 且部署完成后，才提醒用户明确授权执行 `openlogos smoke`。

### 托管片段合并规则

`AGENTS.md` / `CLAUDE.md` 是项目根目录的用户可编辑指令文件。OpenLogos 只能维护自身生成的托管片段，不得整文件覆盖用户在托管片段之外写入的项目规则、工具偏好、权限约束或团队约定。

OpenLogos 生成内容必须包裹在固定 marker 内：

```markdown
<!-- OPENLOGOS:BEGIN -->
[OpenLogos generated instructions]
<!-- OPENLOGOS:END -->
```

写入规则：

1. 若目标文件不存在，创建文件，内容为 OpenLogos 托管片段。
2. 若目标文件存在且包含完整 marker，只替换 `OPENLOGOS:BEGIN` 与 `OPENLOGOS:END` 之间的内容，保留 marker 外所有用户内容及其相对顺序。
3. 若目标文件存在但没有 marker，且内容与旧版本 OpenLogos 生成模板等价，则迁移为带 marker 的托管文件。
4. 若目标文件存在但没有 marker，且包含任何用户自定义内容，则保留原文，并在文件末尾追加 OpenLogos 托管片段；不得整文件覆盖。
5. 若目标文件存在不完整 marker（只有 begin 或只有 end），写入必须 fail loud，提示用户修复或备份文件；不得猜测边界后覆盖。
6. 写入前必须按大小写不敏感方式查找同目录下的既有变体，例如 `agents.md`、`Agents.md`、`claude.md`、`Claude.md`。若存在大小写变体，应复用既有真实文件路径进行合并，避免在 macOS 默认大小写不敏感文件系统上误覆盖用户文件，或在大小写敏感文件系统上生成重复指令入口。
7. `init`、`init --ai-tool`、`adopt`、`sync`、`launch` 必须复用同一个合并写入 helper，确保所有入口具备一致的保留行为。

### 生成时机

- `openlogos init`：初始化项目时首次生成；若根目录已存在 `AGENTS.md` / `CLAUDE.md` 或大小写变体，必须按「托管片段合并规则」保留用户内容。
- `openlogos init --ai-tool <tool>`：为已初始化项目补齐目标 AI 工具时刷新托管片段；不得覆盖托管片段外用户内容。
- `openlogos adopt`：接入已有项目时生成 OpenLogos 基础设施；若已有项目已经维护 `AGENTS.md` / `CLAUDE.md`，必须合并写入 OpenLogos 托管片段。
- `openlogos sync`：手动触发重新生成（当项目配置变化时，同时重新部署 Skills 并刷新 Active Skills 段）；只替换 OpenLogos 托管片段。
- `openlogos launch`：切换 launched 生命周期后刷新变更管理规则；只替换 OpenLogos 托管片段。按目标模块切换后的状态计算生命周期视图，launch 后仍有 initial 模块时生成 `mixed` 文字。
- `project-init` Skill：AI 初始化项目时生成，行为应与 CLI 托管片段策略一致。
- 以上 CLI 入口的变更管理条款统一按生命周期视图（`initial` / `launched` / `mixed`）生成，视图由同一 helper 读取 `logos-project.yaml` 得出，见「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」。

## 多平台适配

不同 AI 工具使用不同的指令文件名和 Skill / 插件目录，但 OpenLogos 方法论技能与项目专属技能的边界必须一致：

| 工具 | 指令文件 | OpenLogos Skills 部署位置 | 项目专属 Skills 推荐位置 | 处理方式 |
|------|---------|--------------------------|--------------------------|---------|
| **Cursor** | `AGENTS.md`（原生支持） | `.cursor/skills/<skill>/SKILL.md`（原生 Agent Skills，含 `disable-model-invocation` 显式命令与 change-reviewer subagent） | 用户自有 `.cursor/skills/` 与 `.cursor/rules/` | `init` / `sync` 自动部署 OpenLogos Skills 与 hooks 托管条目，清理历史托管 `.mdc`（用户资产保留），并通过 managed block 合并根指令文件 |
| **Claude Code** | `CLAUDE.md` | `logos/skills/*/SKILL.md` 或 OpenLogos 官方 Claude 插件 | `.claude/skills/<skill>/SKILL.md` 或项目独立 Claude 插件 | `init` / `sync` 自动部署 OpenLogos 托管资产；项目技能单独分组，不归入 `/openlogos:*` |
| **Codex** | `AGENTS.md` | `.agents/plugins/openlogos/skills/*` | `.agents/plugins/<project-plugin>/skills/*` 或 repo-scoped local skill | `init` / `sync` 自动维护 repo marketplace 的 `openlogos` 条目；项目插件条目原样保留 |
| **OpenCode（兼容模式）** | `AGENTS.md` | `logos/skills/*/SKILL.md` | 项目自有 OpenCode 插件或规则 | `init` / `sync` 自动部署，并通过 managed block 合并根指令文件 |
| **OpenCode（原生插件模式）** | `opencode.json` + `.opencode/plugins/` | 插件内置/按需加载 | 项目自有 `.opencode/plugins/` | 由插件负责命令桥接与会话注入，`AGENTS.md` 作为兜底 |
| **GitHub Copilot** | `.github/copilot-instructions.md` | 规划中 | 规划中 | Phase 1.5 |

`openlogos sync` 命令会同时生成所有需要的指令文件，确保不同 AI 工具看到的 OpenLogos 托管片段一致。对于 OpenCode 原生插件模式，`sync` 仍保留 `AGENTS.md` 作为降级路径，避免插件不可用时流程中断。

根目录指令文件可能已存在用户自定义规则。OpenLogos 在任何入口下都只能更新自身 managed block 和自身插件资产，不能覆盖用户在 block 外的内容，也不能把用户项目专属 Skill 吸收到 OpenLogos 官方命名空间。

## 与 logos-project.yaml 的关系

| 文件 | 格式 | 受众 | 内容 |
|------|------|------|------|
| `logos-project.yaml` | 结构化 YAML | AI + 工具 | 资源索引、技术栈、约定 |
| `AGENTS.md` | 自然语言 Markdown | AI 助手 | 行为指令、规则、Skill 列表 |

两者互补：AGENTS.md 引导 AI 去读 logos-project.yaml，logos-project.yaml 提供结构化数据。

## ZCode 指令与 Skill 命名空间生成规则

### ZCode 指令入口

- 当 `aiTool` 为 `zcode`，或 `all` 经 Registry 展开包含 ZCode 时，OpenLogos 必须维护项目根现有大小写真实路径的 `AGENTS.md`。
- ZCode 运行时只以用户级 `~/.zcode/AGENTS.md` 与工作区根 `AGENTS.md` 的组合为前提；OpenLogos 生成内容不得依赖子目录 AGENTS 扫描、include 指令或 CLAUDE.md 持续读取。
- 根 AGENTS 中的 OpenLogos 内容必须自包含：项目索引入口、语言策略、Why→What→How、Delta/guard、测试 reporter、verify/deploy/smoke/archive/push 确认点均在完整 managed block 中表达。

### 托管片段与用户内容保护

1. ZCode 复用既有 `OPENLOGOS:BEGIN` / `OPENLOGOS:END` 合并 helper，不新增第二套 marker。
2. 无 marker 的用户 AGENTS 原文保留，并在末尾追加托管片段；完整 marker 只替换内部；不完整 marker fail loud。
3. `init`、`init --ai-tool zcode`、`adopt`、`sync`、`launch` 必须调用同一合并实现，大小写变体检测和原子回滚语义一致。
4. `.zcode/config.json`、用户级 AGENTS、托管 marker 外内容不是 OpenLogos owner，任何入口不得覆盖。
5. 生成文本语言由 `logos.config.json.locale` 决定；用户原文不翻译、不格式化。

### ZCode Skills/Commands/Agents 分组

| 类型 | OpenLogos 归属与位置 | AGENTS 展示规则 |
|---|---|---|
| 方法论 Skills | OpenLogos ZCode plugin 的 `skills/<name>/SKILL.md` | 列在“OpenLogos 方法论 Skills”，使用插件可发现名称与实际路径 |
| Commands | plugin 的 `commands/<name>.md` | 列出用户可调用名称、用途和所需确认点，不伪装成 Skill |
| Agents | plugin 的 `agents/<name>.md` | 仅列出真实随包 Agent；不得生成不存在的角色 |
| 项目专属能力 | 当前仓库或其它 ZCode plugin | 单独列为“项目专属”，保留原命名空间，不纳入 OpenLogos owner |

`openlogos` identity/命名空间只表示 OpenLogos 随包方法论资产。未知来源、用户创建或其它 plugin 中的 Skill/Command/Agent 一律视为项目/用户资产，sync 不复制、不重命名、不删除。

### 生命周期生成

- initial：说明完成 Why→What→How 设计与测试规格后才能实现，并展示初始化阶段可用的 OpenLogos 能力。
- launched 无 guard：明确禁止修改源码，下一动作是创建 change。
- launched 有 guard：按磁盘 `proposal_step` 输出精确阶段范围；delta-writing 仅允许当前提案 `deltas/**` 和对应 `tasks.md`，ready-to-merge 停止写 delta。
- adopted + launched：与 launched 指令一致，不因存量接入降低 guard；下一主路径仍可直接 change。
- mixed（混合生命周期项目）：在 launched 指令基础上列出 initial 模块的豁免范围，并把「无 guard 禁止修改」与提案范围限定为 launched 模块文件、共享配置与未归属文件，见「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」。
- launch/sync 后提示 ZCode 开启新 session 获取新指令和 Hook 配置快照；不得声称现有 session 已热更新。

### 一致性与验证

- Registry 为 ZCode AGENTS 生成的唯一入口，禁止在 init/sync/launch/adopt 各自拼接宿主分支。
- AGENTS 中列出的资产必须与 tarball 内 ZCode plugin 清单一致；缺文件、重复 identity 或非法 frontmatter 阻断部署。
- 自动化测试覆盖用户内容保留、大小写变体、不完整 marker、双语、initial/launched/adopted 与 `all`。
- staging smoke 必须由真实 ZCode 新 session 读取根 AGENTS，并确认方法论资产和项目专属资产没有混入同一 owner。

## Qoder CLI 静态记忆与插件资产生成规则

### Qoder 指令入口

- 当 `aiTool=qoder` 或 `all` 展开包含 Qoder 时，OpenLogos 必须维护工作区根现有大小写真实路径的 `AGENTS.md`。
- Qoder CLI 默认把项目 `AGENTS.md` 作为静态记忆；OpenLogos 托管片段必须自含项目索引、语言策略、Why→What→How、delta/guard、reporter 和人类确认点。
- OpenLogos 不修改用户级 `~/.qoder/AGENTS.md`、项目 `AGENTS.local.md`、`.qoder/rules/**/*.md` 或自定义 `context.fileName` 配置；这些均属于用户/项目 owner。
- 虽然 Qoder 可按访问路径补充加载子目录记忆，OpenLogos 关键方法论约束不得依赖先访问特定子目录才生效。

### 托管片段与用户内容保护

1. 复用既有 `OPENLOGOS:BEGIN` / `OPENLOGOS:END` 合并 helper，不新增 Qoder 专用 marker。
2. 无 marker 时保留用户原文并追加完整片段；完整 marker 只替换内部；残缺、交错或重复 marker fail loud。
3. init/adopt/sync/launch 调用同一合并与事务实现，大小写变体和回滚语义一致。
4. 用户级/本地 AGENTS、Qoder rules、settings、其它插件和 marker 外内容永不进入 OpenLogos 删除/格式化计划。
5. 托管文本语言来自 `logos.config.json.locale`；用户原文不翻译、不重排。

### Qoder Skills、Commands、Agents 分组

| 类型 | OpenLogos 位置 | AGENTS 展示规则 |
|---|---|---|
| 方法论 Skills | Qoder plugin `skills/<name>/SKILL.md` | 列为“OpenLogos 方法论 Skills”，名称/描述与真实资产一致 |
| Commands | plugin `commands/**/*.md` | 列可调用名称、用途和人类确认点，不伪装成 Skill |
| Agents | plugin `agents/*.md` | 只列真实随包 Agent，不生成不存在角色 |
| 项目/用户能力 | `.qoder/rules/**`、其它插件或仓库资产 | 独立分组并保留原 owner，不由 sync 重命名/删除 |

### 生命周期内容

- initial：强调完成 Why→What→How 与测试规格后才能实现。
- launched 无 guard：禁止源码/规格写入，下一主动作是创建 change。
- launched 有 guard：按磁盘 `proposal_step` 给出精确范围；delta-writing 仅当前提案 deltas/tasks，ready-to-merge 停止写 delta。
- adopted + launched：与 launched 一致，不因存量接入降低 guard；可直接进入 change。
- mixed（混合生命周期项目）：在 launched 内容基础上列出 initial 模块的豁免范围，禁源码 / 规格写入与提案范围限定为 launched 模块文件、共享配置与未归属文件，见「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」。
- sync/launch 后提示通过新 Qoder CLI session 或受支持的 memory refresh 读取新静态记忆/插件快照；不得声称更新 AGENTS 等同 hard guard。

### 一致性与验证

- Registry 是 Qoder AGENTS/插件资产生成的唯一入口，生命周期命令不拼接 Qoder 分支。
- AGENTS 列表、plugin manifest 与 tarball 实际组件集合必须一致；缺失、额外、重复 identity 或非法 frontmatter 阻断预检。
- 自动化覆盖用户内容保留、大小写、残缺 marker、zh/en、initial/launched/adopted、qoder/all 与规则/本地记忆不被修改。
- staging 由真实 Qoder CLI 新 session 读取根 AGENTS，并证明静态记忆只提供指导，PreToolUse Hook 独立执行硬门禁。

### 权威参考

- Qoder CLI Memory：`https://docs.qoder.com/cli/memory`
- Qoder Plugin Reference：`https://docs.qoder.com/cli/plugins-reference`

## WorkBuddy 静态指令、会话上下文与原生记忆边界

### 指令入口与三层职责

当 `aiTool=workbuddy` 或 `all` 展开包含 WorkBuddy 时，OpenLogos 按 Adapter capability 部署静态项目指令和原生插件资产。三类上下文必须分离：

| 层 | 内容 | 是否可授权写入 |
|---|---|---:|
| 静态项目指令 | 项目索引、语言、Why→What→How、Delta/guard、确认点 | 否 |
| SessionStart | 从磁盘派生的 lifecycle、slug、`proposal_step`、范围与下一动作 | 否 |
| PreToolUse | 每次调用重新读取磁盘并作 allow/deny | 是，唯一 hard guard |

`AGENTS.md`、`CODEBUDDY.md` 或宿主可读取的等价静态指令只能作为指导；任何文件名差异由 WorkBuddy Adapter/能力探测封装，不得改变 OpenLogos 方法论内容或被当作 hard guard。

### 托管片段与用户内容保护

1. 复用既有 `OPENLOGOS:BEGIN` / `OPENLOGOS:END` 合并 helper；完整 marker 只替换内部，无 marker 保留用户原文后追加，残缺/交错/重复 marker fail loud。
2. init/adopt/sync/launch 调用同一事务实现，大小写真实路径、locale 和回滚语义一致。
3. OpenLogos 只维护自身托管片段和插件 identity；WorkBuddy settings、其它插件、项目自有指令/资产和未知文件不得格式化、重命名或删除。
4. sync/launch 后提示启动新 WorkBuddy session 获取插件与 SessionStart 快照，不宣称旧会话已热刷新。

### Skills、Commands 与 Agents 分组

| 类型 | OpenLogos 位置 | 展示规则 |
|---|---|---|
| 方法论 Skills | WorkBuddy plugin `skills/<name>/SKILL.md` | 列真实随包名称与用途，保持 OpenLogos owner |
| Commands | plugin `commands/<name>.md` | 列调用名称和人类确认点，不伪装成 Skill |
| Agents | plugin `agents/<name>.md` | 只列真实随包 Agent，不生成不存在角色 |
| 项目/用户能力 | 其它插件、项目资产 | 单独分组，保留原 owner，不由 sync 吸收 |

### 原生记忆边界

- WorkBuddy 原生记忆由宿主和用户独占。OpenLogos 不读取正文、不生成条目、不清空、迁移、导入或导出记忆。
- 原生记忆不得成为 lifecycle、active slug、`proposal_step` 或 allowlist 的事实源，也不得作为身份、授权或 smoke 成功凭据。
- 自动化与 staging 只能保留不透明的前后证据证明“未触碰”，不得把记忆内容复制进日志、reporter 或提案产物。
- 静态指令或 SessionStart 与原生记忆冲突时，PreToolUse 基于当前磁盘状态的决策优先。

### 一致性与验证

- Registry 是 WorkBuddy 指令与插件资产生成的唯一入口；生命周期命令不得拼接宿主分支。
- 静态清单、plugin manifest 与 `0.13.28` tarball 实际组件必须一致；缺失、重复 identity 或非法 frontmatter/Hook 配置阻断预检。
- UT/ST 覆盖用户内容保留、marker、zh/en、initial/launched/adopted、workbuddy/all 与记忆零写入。
- 混合生命周期项目中，静态指令的变更管理条款按 `mixed` 视图生成（列出 initial 模块豁免范围、禁令限定为 launched 模块文件、共享配置与未归属文件），见「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」。
- staging 由真实 WorkBuddy 5.3.5+ 新 session 证明静态指令和组件可用，同时由 PreToolUse 独立证明 hard guard。

### 权威参考

- WorkBuddy Plugins：`https://www.codebuddy.cn/docs/workbuddy/Plugins`
- CodeBuddy Plugin Technical Reference：`https://www.codebuddy.cn/docs/cli/plugins-reference`
- WorkBuddy Memory：`https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Memory`

## Cursor 原生 Skills、hooks 托管条目与部分强度门禁生成规则

当 `aiTool` 含 `cursor` 时，`init` / `adopt` / `sync` / `launch` 除生成 `AGENTS.md` managed block 外，还托管以下资产（完整契约见 `spec/cursor-plugin.md`）：

1. **原生 Agent Skills**：`.cursor/skills/<skill>/SKILL.md`，frontmatter `name` 与目录名一致、`description` 非空；OpenLogos 显式命令 Skills 额外携带 `disable-model-invocation: true`；change-reviewer 以 Cursor subagent 部署。
2. **hooks 托管条目**：向 `.cursor/hooks.json` 合并写入 `sessionStart`、`beforeShellExecution`、`afterShellExecution`、`afterFileEdit` 四条 OpenLogos 托管条目（以 `cli/src/lib/cursor-adapter.ts` 的 `CURSOR_HOOK_EVENTS` 为准）；只增改托管条目、保留用户条目与未知字段；文件不可解析时 fail loud 零写入。
3. **托管 `.mdc` 迁移**：历史 `.cursor/rules/<skill>.mdc` 与 `openlogos-policy.mdc` 在 Skills 部署成功后同次执行内清理；清理清单由 OpenLogos Skill 名单静态派生，用户自有 rules 一律保留。
4. **guard 强度如实呈现**：AGENTS.md 托管段与 CLI 反馈必须声明 Cursor 下写入门禁为部分强度（`beforeShellExecution` 事前判定 shell 写入 + `afterShellExecution` 事后检查 shell 写入 + `afterFileEdit` 编辑事后检测）；OpenLogos 未接入 `preToolUse`，IDE 与 CLI 的文件编辑均只承诺事后报告，不得声称 Cursor IDE 获得完整 `preToolUse` 硬拦，也不得把 Cursor 表述成与 claude-code 等价（capability honesty，D09；guard-versioned-content-scope C11）。
5. **边界**：OpenLogos 只拥有自身托管 Skills 目录、subagent 文件与 hooks 托管条目；用户 `.cursor/**` 其余内容在任何入口下不读改删。
6. **混合生命周期项目**：Cursor 宿主指令段与 `generatePolicyMdc` 生成的 policy 规则按 `mixed` 视图生成变更管理条款，见「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」；部分强度声明不变。

## 变更管理例外文件清单与保护范围配置（guard-versioned-content-scope）

生成的指令文件（AGENTS.md / CLAUDE.md 托管段，以及各宿主等价的托管指令）中「⛔ 变更管理 → 行为约束 → 唯一例外」一条，必须与 guard 的保护判定保持一致（`spec/pretooluse-guard.md`「版本控制内容保护与事后检查（规范性）」，决策 C14；verify-self-sufficient-cases 评审 proposal-r2 F5 收窄第 2、3 条的适用范围）：

1. 「可不经提案直接修改的非方法论文件」示例**不再包含 `.gitignore`**；示例保留 `README.md` 等仍在硬编码白名单内的文件。
2. 同一段追加一行：`.gitignore`、`.git/info/exclude` 与 `logos/logos.config.json` 的 `guard` 字段决定 guard 的保护范围，不得直接修改；需要忽略或豁免路径时，直接执行 `openlogos ignore add|remove …` 或 `openlogos exempt add|remove …`（`list` 不受限），由宿主对这次命令弹出原生审批、用户批准后执行；若 guard 提示当前权限模式下宿主不会弹出审批，请用户在终端用 `! <命令原文>` 自行执行，或切换到默认权限模式后重试，不得以对话中的口头同意替代审批。`logos/logos.config.json` 的其他字段（如 `verify.requirements`）只在已立案且属于当前提案范围时，由实现任务直接修改。
3. 中英文模板同口径；en 文案：`` `.gitignore`, `.git/info/exclude` and the `guard` field of `logos/logos.config.json` define the guard's protection scope and must not be edited directly. To ignore or exempt a path, run `openlogos ignore add|remove …` or `openlogos exempt add|remove …` directly (`list` is unrestricted); the host will show its native approval prompt for that command and it runs only after the user approves. If the guard reports that the current permission mode will not show an approval prompt, ask the user to run `! <command>` in the terminal or switch to the default permission mode and retry; a verbal "yes" in the conversation never replaces the approval. Other fields of `logos/logos.config.json` (such as `verify.requirements`) may be edited directly by the implementation task only when a change proposal is active and the edit is within its scope. ``
4. 生成时机与托管片段合并规则沿用本规范既有「托管片段合并规则」「生成时机」，`openlogos sync` 后存量项目的托管段同步更新，用户段外内容不动。
5. 第 2、3 条与 guard 同口径的依据：guard 对 `logos/logos.config.json` 的不可豁免保护在有活跃提案时按提案范围处理（`spec/pretooluse-guard.md`「受保护判定」第 3、4 步说明）；指令不得比 guard 更严到让实现任务无法交付提案承诺的配置（如 proposal「验收标准」列出、须写入 `verify.requirements` 的环境要求），也不得放宽 `guard` 字段只能经受限命令修改的约束。

## 混合生命周期项目的变更管理条款生成（module-lifecycle-guard）

来源变更 module-lifecycle-guard（决策 C01、C02；proposal r1 评审 F1）。guard 在混合生命周期项目中按文件归属的模块生命周期判定（`spec/pretooluse-guard.md`「按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）」）。生成的持久化指令必须与之同口径：否则 hook 已放行 initial 模块文件，AI 读到的磁盘指令仍要求先立案，两套规则相反。

### 生命周期视图

所有生成入口通过同一个 helper 读取 `logos/logos-project.yaml`，得到三种视图之一：

| 视图 | 条件 | 变更管理条款 |
|---|---|---|
| `initial` | 没有 `lifecycle: launched` 的模块；yaml 缺失或不可解析 | 既有 initial 文字，逐字节不变 |
| `launched` | 至少一个 launched 模块，且没有显式 `lifecycle: initial` 的模块 | 既有 launched 文字，逐字节不变 |
| `mixed` | 至少一个 launched 模块，且至少一个显式 `lifecycle: initial` 的模块 | 本节规则 |

- 入口：`openlogos init`、`init --ai-tool <tool>`、`sync`、`adopt`、`launch` 都用该 helper，不得各自推导。`launch` 按「目标模块已切换为 launched」后的状态计算：launch 后仍有 initial 模块即为 `mixed`，否则为 `launched`。`adopt` 按其写入后的 yaml 计算。
- 视图只决定指令文字。Skills 部署、宿主资产部署等其他按「是否存在 launched 模块」分支的逻辑，继续使用原布尔值，不受影响。

### `mixed` 视图的文字

适用于 AGENTS.md / CLAUDE.md 托管段、ZCode / Qoder / WorkBuddy / Cursor 宿主指令段（`createZCodeAgentsInstruction`、`createQoderAgentsInstruction`、`createWorkBuddyAgentsInstruction`、`createCursorAgentsInstruction`）与 Cursor policy 规则（`generatePolicyMdc`），中英文同口径。以既有 launched 文字为基础：

1. **新增「按模块生命周期豁免（initial 模块）」小节**，位于 Guard 机制说明之后。逐个列出 initial 模块：
   - 模块 id；
   - 豁免的规格：`logos/resources/**` 下 `<id>-` 前缀文件，以及 `scenarios[]` 中 `module` 为该模块的场景对应的 `logos/resources/api/SXX-*.yaml`；
   - 豁免的代码：该模块的 `paths` 列表；未声明 `paths` 时写明「代码仍需提案」。

   并说明：这些文件按 Phase 推进，无需变更提案；其他模块有活跃提案时，也不受该提案范围限制。同时归属 launched 模块的文件不在豁免之列。
2. **限定既有禁令**：「无 guard 文件 → 禁止修改」「有 guard 文件 → 只能在该提案范围内修改」「修改代码前确认 guard 存在且在提案范围内」「发现 bug 时只输出分析、不直接修改」各条，适用对象写为「launched 模块的文件、共享配置（如 `logos/logos.config.json`）与归不到任何模块的文件」。不得保留不加限定的「禁止修改任何源代码」。
3. **原样保留**：唯一例外清单、保护范围配置（`openlogos ignore` / `exempt` 与宿主原生审批）、两档授权语义、环境门禁与硬红线、提案级部署门禁各段。
4. initial 视图中「存在任何 launched 模块 → 必须先创建变更提案，再修改任何代码或文档」一句不出现在 `mixed` 文字中。

豁免信息来自 yaml，`modules[].lifecycle`、`paths` 或 `scenarios[].module` 变化后，由下一次 `sync` 重写托管段；生成器只读这些字段，不写入。

### 一致性与验证

- 指令文字与 guard 判定同一归属口径；判定以每次 PreToolUse 重读磁盘为准，指令只提供指导。
- 自动化覆盖：三种视图 × `agents` / `claude` target × zh / en；四个宿主指令段与 Cursor policy；`initial`、`launched` 视图与修改前逐字节一致；`mixed` 视图在「无活跃提案」与「其他模块有活跃提案」两种项目状态下，sync 后读回的托管段都明确允许 initial 模块文件、仍要求 launched / 共享 / 未归属文件立案、且不含覆盖 initial 模块的全局禁令。
- 托管片段合并规则、生成时机与用户内容保护沿用本规范既有各节。

## 两档授权语义的「等待人工验收」硬红线条目（smoke-manual-acceptance）

> 来源变更：smoke-manual-acceptance（功能规格 §2.107.9；沿用 D14）。本节规定 `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md 托管段「两档授权语义」中新增的一条硬红线。既有两条硬红线（`gate:implement:loop-exhausted`；部署审批 / 晋级的 `DEPLOY_APPROVAL_REQUIRED` / `DEPLOY_PROMOTION_UNVERIFIED`）原样保留，新条目紧随部署审批条目之后。

### 生成规则

1. 生成位置：「⛔ 变更管理（强制执行）→ 两档授权语义」的硬红线列表末尾，在部署审批条目之后。生命周期为 `initial` 时，该段整段不生成，本条也不生成；`mixed` 视图按「混合生命周期项目的变更管理条款生成」与其他硬红线一起生成。
2. zh 文案（逐字）：

   ```markdown
   - **硬红线（任何模式、含 `--auto` 都不放行）**：冒烟阶段「等待人工验收」且仍有未记录的人工用例（smoke `gate.result=PENDING` / `manual_acceptance_pending`，驻留态 `awaiting-manual-acceptance`）——人工验收结果只能由人记录。AI 不得执行 `openlogos accept`（任何参数形态），不得修改 `logos/environments.yaml` 的 `manual_acceptance` 来关闭人工验收，也不得为人工用例伪造 smoke 结果；人在终端或 RunLogos 界面记录后，宿主重新驱动 `openlogos smoke` 即可继续。
   ```

3. en 文案（逐字）：

   ```markdown
   - **Hard red line (never auto-passed in ANY mode, including `--auto`)**: the smoke stage is "awaiting manual acceptance" with unrecorded manual cases (smoke `gate.result=PENDING` / `manual_acceptance_pending`, stage `awaiting-manual-acceptance`) — manual acceptance results can only be recorded by a human. AI must never run `openlogos accept` (in any form), edit `manual_acceptance` in `logos/environments.yaml` to turn manual acceptance off, or fabricate smoke results for manual cases; once a human records the results in a terminal or the RunLogos UI, the host re-drives `openlogos smoke` to continue.
   ```

4. 托管段的其余文字（含 Guard 机制、变更流程、行为约束、保护范围配置）逐字不变。重复执行 `sync` 零变化。

### 一致性与验证

- 生成结果由 `core-S08-test-cases.md`（UT-S08-93 起）断言：中英两份文案逐字出现在托管段的硬红线列表中，位于部署审批条目之后；`initial` 生命周期不出现；重复 `sync` 零变化。
- 与 `spec/change-management.md`「冒烟阶段人工验收硬红线（smoke-manual-acceptance）」同口径。

## 分层验收开关的生成指令（layered-status-enable）

> 来源变更：layered-status-enable（决策 C01、C03；评审 proposal-r1 F3、delta-r1 F2；功能规格 §2.113.9）。本节规定 `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md 托管段「openlogos CLI 规则」一节末尾新增的一段。

### 为什么放在「openlogos CLI 规则」一节

Codex / OpenCode 没有命令拦截，这段指令是它们在分层验收开关上唯一的约束（`spec/pretooluse-guard.md`「分层验收开关命令受限（layered-status-enable）」）。「保护范围配置」条目只在 `launched`、`mixed` 视图的变更管理条款中生成，`initial` 视图没有它；把说明挂在那里，initial 项目的 AI 就收不到这条指令。「openlogos CLI 规则」一节在 `initial`、`launched`、`mixed` 三种生命周期视图中都生成，因此放在这里。

### 生成规则

1. **生成位置**：「⚠️ openlogos CLI 规则」（en：`openlogos CLI Rule`）一节的末尾，在该节既有的代码块之后另起一段。三种生命周期视图都生成，每份文件中恰好出现一次。
2. zh 文案（逐字）：

   ```markdown
   开启或关闭分层验收（`logos/logos.config.json` 的 `verify.layered.enabled`）不需要立案，也不要直接编辑配置文件：在 Claude Code 与 Cursor 中直接执行 `openlogos layered enable` / `openlogos layered disable`，由宿主对这次命令弹出原生审批、用户批准后执行；guard 提示当前权限模式下宿主不会弹出审批时，请用户在终端自行执行，不得以对话中的口头同意替代。在其他宿主（Qoder、WorkBuddy、ZCode、Codex、OpenCode 等）中宿主不会弹出审批，AI 不得执行这两条命令，请用户在终端自行执行。命令提示需要先同步时，先在本项目执行 `openlogos sync`。查看状态用 `openlogos layered status`（不受限）。
   ```

3. en 文案（逐字）：

   ```markdown
   Turning layered verification (`verify.layered.enabled` in `logos/logos.config.json`) on or off does not need a change proposal, and the config file must not be edited directly: in Claude Code and Cursor, run `openlogos layered enable` / `openlogos layered disable` directly; the host shows its native approval prompt for that command and it runs only after the user approves. If the guard reports that the current permission mode will not show an approval prompt, ask the user to run the command in a terminal; a verbal "yes" in the conversation never replaces the approval. In any other host (Qoder, WorkBuddy, ZCode, Codex, OpenCode, etc.) no approval prompt is shown, so AI must not run these two commands — ask the user to run them in a terminal. If the command reports that a sync is required, run `openlogos sync` in this project first. Use `openlogos layered status` (unrestricted) to inspect the state.
   ```

4. 托管段的其余文字逐字不变：「openlogos CLI 规则」一节的既有文字与代码块、Guard 机制、变更流程、两档授权语义与硬红线、「保护范围配置」条目。`initial` 视图的变更管理文字（「变更管理（自动判断）」）不变；`initial` 视图的生成结果只多出本段。重复执行 `sync` 零变化。
5. 生成时机与托管片段合并规则沿用本规范既有「托管片段合并规则」「生成时机」；`openlogos sync` 后存量项目的托管段同步更新，用户段外内容不动。

### 与 guard 同口径的依据

- 指令按宿主能力分两种写法，与 `spec/pretooluse-guard.md`「分层验收开关命令受限（layered-status-enable）」一致：
  - Claude Code 与 Cursor 的 guard 把这两条命令交宿主原生审批，因此指令让 AI 直接执行；
  - qoder / workbuddy / zcode 的适配层一律拒绝这两条命令，Codex / OpenCode 没有命令拦截，因此指令要求 AI 不执行、请用户在终端执行。指令不得写成「由宿主审批」而让 AI 在不会弹出审批的宿主上直接执行。
- 同一份 AGENTS.md 会被多个宿主读取，文案因此点名宿主，不依赖生成时的 `aiTool`。
- guard 对这两条命令的受限处理不分生命周期，指令同样不分生命周期。
- 「保护范围配置」条目中「`logos/logos.config.json` 的其他字段只在已立案且属于当前提案范围时修改」一句不变；`verify.layered.enabled` 经这两条命令修改是它的例外，`verify.layered` 的其他字段（`shared_paths`、`main_path_max`）仍适用该句。

### 一致性与验证

- 生成结果由 `core-S08-test-cases.md`（UT-S08-97～UT-S08-100）断言：`initial`、`launched`、`mixed` 三种视图的中英文生成结果都逐字含本段，位于「openlogos CLI 规则」一节末尾，每份文件恰好一次；其余文字不变；重复 `sync` 零变化。
- 场景：`core-S09-change-management.md`「S09 分层验收开关命令受限（layered-status-enable）」。

## 分层验收开关的生成指令：简易档（layered-lite-tier）

> 来源变更：layered-lite-tier（决策 C01、C02；功能规格 §2.118.10）；layered-two-tier-scope（决策 C01、C03；功能规格 §2.121.8）。本节补充「分层验收开关的生成指令（layered-status-enable）」：在该节规定的那一段之后，紧接着再生成一段，说明两个档位的范围与全量回归的做法。既有那一段的中英文文案逐字不变。

### 为什么另起一段

- 既有段落的文案由 `core-S08-test-cases.md`（UT-S08-97～UT-S08-100）逐字断言，改写它会让存量项目的托管段出现无关的整段差异。另起一段时，升级后的 `sync` 只在既有段落之后多出一段。
- Codex / OpenCode 没有命令拦截，生成指令是它们唯一的约束；简易档的命令必须被明确点名为同样受限，不能让 AI 以为只有不带参数的形态受限。

### 生成规则

1. **生成位置**：「⚠️ openlogos CLI 规则」（en：`openlogos CLI Rule`）一节的末尾，紧跟「分层验收开关的生成指令（layered-status-enable）」规定的那一段，两段之间空一行。`initial`、`launched`、`mixed` 三种生命周期视图都生成，每份文件中恰好出现一次。
2. zh 文案（逐字；0.16.40 起，layered-two-tier-scope 改为两个档位的说明，删除 `--proposal-only`）：

   ```markdown
   分层验收有两个档位。简易档用 `openlogos layered enable --lite` 开启：提案级验收只执行本提案用例与主链路用例，不评估受影响场景。完整档用 `openlogos layered enable` 开启：另执行有 delta 的受影响场景的用例。提案的「受影响场景」段只声明有 delta 的场景；完整档下该段缺失或无效、或提案起点不可用时，提案级验收在执行测试之前直接判失败、不扩大范围：按报告修正后重新验收，说不清波及范围时声明 `shared_change: true`。`openlogos layered enable --lite` 与 `openlogos layered enable` / `openlogos layered disable` 受同样的限制：在 Claude Code 与 Cursor 中由宿主弹出原生审批，在其他宿主中 AI 不得执行、请用户在终端自行执行。分层开启后，交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试，不要自跑全量，也不要为取得清单运行 `openlogos verify`；`plan.gate_block` 不为空时先按它修正提案。全量回归在发布前用 `openlogos verify --release` 完成；`openlogos status` 会提示当前代码线上还有几个提案没有被发布级验收覆盖。
   ```

3. en 文案（逐字）：

   ```markdown
   Layered verification has two tiers. Turn on the lite tier with `openlogos layered enable --lite`: proposal-level verification runs only this proposal's cases and the main-path cases, without evaluating affected scenarios. Turn on the full tier with `openlogos layered enable`: it also runs the cases of the affected scenarios that have a delta. Declare only the scenarios that have a delta in the proposal's "Affected Scenarios" section; in the full tier, when that section is missing or invalid, or the proposal base is unavailable, proposal-level verification fails before running any test instead of widening the scope: fix it as the report says and verify again, and declare `shared_change: true` when you cannot tell what is affected. `openlogos layered enable --lite` is restricted exactly like `openlogos layered enable` / `openlogos layered disable`: in Claude Code and Cursor the host shows its native approval prompt, and in any other host AI must not run it — ask the user to run it in a terminal. While layered verification is on, pre-delivery self-testing runs only the tests for `plan.eligible_test_ids` from `openlogos layered status --format json`; do not run the full suite yourself, and do not run `openlogos verify` just to obtain the list; when `plan.gate_block` is not null, fix the proposal first. Full regression is done before release with `openlogos verify --release`; `openlogos status` shows how many proposals on the current code line are not yet covered by a release-level pass.
   ```

4. 托管段的其余文字逐字不变，包括「分层验收开关的生成指令（layered-status-enable）」规定的那一段。重复执行 `sync` 零变化。

### 与 guard、技能同口径的依据

- `openlogos layered enable --lite` 属于既有受限类别 `layered-enable`（`spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」），各宿主的处理与不带参数的形态相同；指令因此写「受同样的限制」，不另述一套做法。
- 「只声明有 delta 的场景」与 `skills/change-writer/SKILL.md`「Step 4 补充：『受影响场景』段」一致；写进生成指令，是因为不加载该技能的会话同样可能修改提案。
- 自测口径与 `skills/code-implementor/SKILL.md` 一致：清单取自只读的 `openlogos layered status`，`openlogos verify` 是正式验收、属于人类确认点，不得为取清单而运行。
- `openlogos verify --release` 仍是人类确认点（`verify` 的既有授权规则），指令只说明全量回归放在哪里，不授权 AI 自行执行。

### 一致性与验证

- 生成结果由 `core-S09-test-cases.md`「S09 分层验收开关的档位参数测试（layered-lite-tier）」（UT-S09-540、UT-S09-541）与 `core-S13-test-cases.md`（UT-S13-450）断言：三种视图的中英文生成结果都逐字含本段，紧跟既有的分层验收开关一段，每份文件恰好一次；既有段落与其余文字不变（UT-S08-97～UT-S08-100 继续通过）；重复 `sync` 零变化。

## 合并后改规格只改 delta 的生成指令（merged-target-protection）

> 来源变更：merged-target-protection（openlogos #26；决策 C01）。功能规格 §2.123.9；`spec/change-management.md`「合并目标只经增量合并改动」。

### 生成规则

1. **生成位置**：「⛔ 变更管理（强制执行）」一节「行为约束」列表的末尾，紧跟「保护范围配置」一条（en：「Protection scope」）。`initial`、`launched`、`mixed` 三种生命周期视图都生成，每份文件中恰好出现一次。
2. zh 文案（逐字）：

   ```markdown
   - **合并之后改规格**：提案存在 `SPEC_MERGED` 后，其中记录的合并目标（包括根目录 `spec/`、`skills/` 等，不只 `logos/resources/`）只能改本提案 `deltas/` 下对应的 delta，由增量合并（`openlogos merge <slug>`）落盘；不得直接修改这些主文档。已经直接改过时：与新 delta 合并结果相同的改动由普通 merge 自动采用，其余用 `openlogos merge <slug> --restore-drift` 先存补丁再按 delta 写回。
   ```

3. en 文案（逐字）：

   ```markdown
   - **Changing specs after merge**: once the proposal has `SPEC_MERGED`, the merged targets it records (including root `spec/` and `skills/`, not only `logos/resources/`) may only be changed through the matching delta under this proposal's `deltas/`, written by the incremental merge (`openlogos merge <slug>`); do not edit those main documents directly. If they were edited directly: edits identical to the new delta's merge result are adopted by a plain merge; for the rest, run `openlogos merge <slug> --restore-drift` to save a patch and rewrite from the delta.
   ```

4. 托管段的其余文字逐字不变；重复执行 `sync` 零变化。

### 与 guard、技能同口径的依据

- guard 的合并目标判定见 `spec/pretooluse-guard.md`「合并目标判定」；Codex / OpenCode 没有写入判定，生成指令是它们唯一的约束。
- change-writer、merge-executor、code-implementor 技能写明同一规则。

### 一致性与验证

- 生成结果由 `core-S09-test-cases.md`「S09 合并目标漂移的拦截与自愈测试」（UT-S09-565）断言：三种视图的中英文生成结果都逐字含本条，位于「保护范围配置」一条之后，每份文件恰好一次；重复 `sync` 零变化。

## 两档授权语义的「外部环境定义」硬红线条目（external-env-definition）

> 来源变更：external-env-definition（功能规格 §2.130.3；决策 C02）。本节规定 `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md 托管段「两档授权语义」中新增的一条硬红线。既有硬红线（`gate:implement:loop-exhausted`；部署审批 / 晋级；发布级验收；等待人工验收）原样保留，新条目位于硬红线列表末尾、「等待人工验收」条目之后。

### 生成规则

1. 生成位置：「⛔ 变更管理（强制执行）→ 两档授权语义」的硬红线列表末尾，在「等待人工验收」条目之后。生命周期为 `initial` 时，该段整段不生成，本条也不生成；`mixed` 视图按「混合生命周期项目的变更管理条款生成」与其他硬红线一起生成。
2. zh 文案（逐字）：

   ```markdown
   - **硬红线（任何模式、含 `--auto` 都不放行）**：外部环境定义只能由派发部署任务的执行机（如 RunLogos Team 的执行机）提供——它覆盖的环境不再执行仓库登记表上的门禁。AI 不得设置或修改环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，不得生成、修改或替换外部环境定义文件，也不得借此改变部署目标或绕过审批、晋级、发布级验收与人工验收；需要按外部定义部署时，由执行机在派发时提供，AI 只按已提供的定义执行。
   ```

3. en 文案（逐字）：

   ```markdown
   - **Hard red line (never auto-passed in ANY mode, including `--auto`)**: an external environment definition may only be supplied by the executor that dispatches the deployment task (e.g. a RunLogos Team executor) — environments it covers no longer run the gates in the repository registry. AI must never set or change the `OPENLOGOS_EXTERNAL_ENVIRONMENTS` environment variable, create, edit or replace an external environment definition file, or use one to change a deployment target or bypass approval, promotion, release-level verification or manual acceptance; when a deployment must follow an external definition, the executor supplies it at dispatch time and AI only executes with the definition already provided.
   ```

4. 托管段的其余文字（含 Guard 机制、变更流程、行为约束、保护范围配置）逐字不变。重复执行 `sync` 零变化。

### 一致性与验证

- 生成结果由 `core-S08-test-cases.md`（UT-S08-111 起）断言：中英两份文案逐字出现在托管段的硬红线列表中，位于「等待人工验收」条目之后；`initial` 生命周期不出现；重复 `sync` 零变化。
- 与 `spec/change-management.md`「外部环境定义硬红线（external-env-definition）」同口径。

## Antigravity CLI 与 Pi 共用的项目指令和原生技能

### 工具映射

| 标识 | 根指令 | 技能 | 启动和守卫入口 |
|---|---|---|---|
| antigravity | AGENTS.md | .agents/skills/<技能名>/SKILL.md | .agents/hooks.json 中的 openlogos 条目 |
| pi | AGENTS.md | .agents/skills/<技能名>/SKILL.md | .pi/extensions/openlogos.ts |

根说明沿用既有 OPENLOGOS 标记和生命周期视图。只增改一段，保留文件大小写、用户换行、标记外文字及 RunLogos Team 区块。处理多工具时分别列出安装位置和适用宿主，公共规则只生成一次。单选新宿主不生成其他宿主专用文件。保留 Codex 的 .agents/plugins/openlogos 及 marketplace，独立维护其技能命名空间。

### 技能归属与升级

1. 以随包技能清单选取对应项目语言的内容，生成标准 SKILL.md 并保留引用所需的相对目录。校验 frontmatter 的 name、description、目录和实际文件。两个宿主共享同一份内容，不再各复制一套。
2. 按文件记录相对路径、来源版本与已安装摘要。只托管登记在固定目标范围内且内容可核验的资产。首次碰到用户同名目录时不靠名称或相似内容推断归属。用户技能、项目专有技能与 OpenLogos 技能分组展示，不自动认领。
3. 重复同步仅替换通过归属核对的内容。未知文件保留。出现路径碰撞、破损标记、未知来源、链接重定向或用户手动修改时中止并说明需要核对的路径。不得通过删除目录解决冲突。
4. 用户显式禁用或限制扩展发现时保留其选择，并在安装和诊断中提示。不得写入全局配置、账户、模型、授信目录或权限白名单。

### 指令必须表达的边界

引导用户本人首次授信并核对实际加载。提示用户出现异常时可在独立终端执行 `openlogos status`。项目规则可读、技能可发现、当前会话守卫有效和具体工具获批分开说明。Antigravity 项目 Hook 未运行时可能放行，Pi 项目授信不能替代逐次审批。

按项目当前生命周期生成写入范围、变更流程和人工确认点。两端对受限保护范围命令、分层开关均要求本人在终端操作。保留人工验收、部署审批、晋级、发布级验收和禁止代答的原有约束。静态说明不得承诺当前会话一定受保护。
