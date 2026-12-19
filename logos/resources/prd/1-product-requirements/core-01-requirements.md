# OpenLogos 需求文档

> 最后更新：2026-07-21

## 一、产品背景与目标
### 1.1 产品定位
OpenLogos 是一套面向 AI 协作的软件研发方法论、CLI 工具和规范资产集合，用于把 AI 的参与过程约束到 WHY → WHAT → HOW 的标准研发链路中。它既是给人和 AI 共用的研发方法论，也是一个把研发流程本身变成**可编排、可观测、可无人值守推进**的事实源——供 RunLogos、CI 与各类 AI driver 直接消费。

### 1.2 核心目标
1. 让用户能够用统一的阶段与场景语言组织需求、设计、实现与验收。
2. 让 AI 工具在不同宿主环境中遵循同一套方法论与产物格式。
3. 让 OpenLogos 自身也能被 OpenLogos 管理，形成可追溯、可验收、可迭代的标准基线。
4. 让研发流程本身**可编排、可观测、可无人值守自动推进**：用户可用 overlay 增删改流程节点、把门禁接到外部命令（如 CI）、实时观测派生状态，并在 `--auto` 下让 driver 自动跑完全链路——同时以**硬红线守住"未通过测试的代码绝不放行"**（`gate:implement:loop-exhausted` 任何模式都不自动放行）。

### 1.3 目标用户画像
- 维护 OpenLogos CLI 的开发者。
- 使用 Codex、Claude Code、OpenCode、Cursor 的方法论实践者。
- 需要在 AI 时代建立标准研发流程的个人或小团队。
- 用 RunLogos 等编排宿主做**无人值守 / 半自动研发**的团队与 CI 流水线：把 OpenLogos 的 `next` / `status` / `watch` 机器输出当作流程事实源来编排 skill / agent / 脚本。

## 二、用户痛点分析
### P01：AI 直接生成代码，缺少结构化研发过程
因为用户先问”怎么实现”，导致需求、设计、测试与发布顺序被打乱 → 导致 AI 输出不可追溯、难验证 → 造成后续返工和流程失控。

### P02：不同 AI 工具的接入方式不一致
因为不同宿主工具有不同的指令文件、插件、工作区约定和 Skill 命名空间规则 → 导致同一个项目在不同工具下行为不一致 → 造成上下文丢失、维护成本上升，以及 OpenLogos 方法论技能与项目 / 产品 / 仓库专属技能边界混淆。

OpenLogos 必须让 AI 能稳定区分两类能力：
1. **OpenLogos 方法论技能**：由 OpenLogos 官方资产生成和维护，只表达 WHY → WHAT → HOW、Delta、verify、deploy、smoke 等方法论规则。
2. **项目专属技能**：由用户仓库或产品团队维护，只表达当前项目的发布守卫、客户环境操作、业务治理、仓库工程约定等规则，不得被误暴露为 OpenLogos 官方方法论能力。

### P03：已有实现缺少统一的文档真相源
因为仓库早期产物分散在代码、规范、示例和测试中 → 导致 AI 无法快速判断”什么已经完成、下一步该做什么” → 造成阶段判断和交付判断不稳定。

### P04：已有项目无法低摩擦接入 OpenLogos

因为 `openlogos init` 入场路径假设从第零天开始，要求走完 Phase 1→3 全部文档才能进入变更管理模式 → 导致已有代码的用户不知道从哪里开始 → 造成方法论无法落地到存量项目。

`openlogos adopt` 虽可用 `bootstrap: adopted` 跳过 Initial 文档门禁，但历史默认路径仍把一次全项目逆向 seed 当成首次 change 的前置动作。全库 seed 成本随存量规模增长，而且代码事实快照不能还原产品 Why，也不能保证未来真正触达的场景已经拥有完整需求、时序、API/DB 与测试链。若没有 seed 就拒绝 delta，会把用户重新推回独立建基线；若先写“基线 delta”再写“增量 delta”，同一目标又没有合法的双 delta 顺序语义。

因此低摩擦接入的权威路径是：adopt 完成后直接创建首个 change；change-writer 在规划 tasks 时按本次触达的 feature/scenario 建立规格闭包。目标已存在则在唯一 delta 中修改，目标缺失则在唯一 delta 中创建同时包含可证实存量事实与本次增量意图的完整最终态文档。未触达区域不补。全库 baseline-seed 保留为用户显式选择的扫描加速器，不构成 change 前置，也不恢复逐区域 JIT 人工确认。安全 open run/未提交 staging 可排除后继续；但未终结 seed commit journal 必须在 S05 next、S11 status 与 S39 闭包读取任何 resources/index/coverage 前完成恢复，无法恢复硬报 `baseline_commit_in_progress`，不得读取半新集合。

### P05：部署完成状态依赖 AI 手写 marker
因为 `openlogos verify` 和 `openlogos smoke` 都由 CLI 自动写入对应 PASS/FAIL marker，而部署完成后的 `DEPLOY_DONE` 只能依赖 AI 在 skill 步骤中手写 → 导致部署实际成功后仍可能因为 marker 遗漏而卡在 `ready-to-deploy` → 造成后续 smoke、archive 和状态面板无法继续推进。

### P06：无人值守研发被逐门人工确认阻断
因为受控研发链路把 merge / verify / 部署执行 / smoke / archive 都设成人类确认点 → 导致希望无人值守跑完整链路的用户必须逐门等待人工点击、长流程无法一口气自动跑完 → 造成自动化收益打折；而若简单去掉所有门，又会放行未通过测试的代码，突破安全底线。真正的诉求是"可跳的确认点在受控授权下自动放行，但代码未绿这条红线永不跨越"。

### P07：研发流程不可编排、不可观测、无法接外部门禁
因为内置研发流程的节点固定、完成判定内建、派生状态不外露 → 导致用户无法用 overlay 增删改流程节点、无法把门禁交给外部命令（如 `gh pr checks` / 自定义部署校验脚本）的退出码判定、无法实时观测派生状态供面板 / CI 消费，宿主也拿不到"下一步该用哪个 skill / agent / 脚本"的机器字段 → 造成 OpenLogos 难以嵌入既有 CI 与编排宿主，自动化止步于人工读文本、无法被真正编排。

### P08：大功能一次性实现易失败且难自愈
因为大功能若不拆分、一把梭实现 → 导致切错边界、超预算或测试不绿时缺少逐片收敛路径 → 造成实现频繁返工、无人值守下无法自动修复到"全部切片完成且测试绿"。真正的诉求是"先把已合并规格切成良构切片，再逐片实现并迭代到绿，失败可自愈而非整体推倒"。

## 三、场景总览

38 个场景（编号跳号、最高至 S45，`scenario_counter.next_id=46`）按**能力域**分组如下。各域一行点题，说明它主要回应哪些痛点。

### ① 初始化与存量接入
把空目录或存量代码库低摩擦纳入 OpenLogos 治理（回应 P01/P02/P03/P04）。

| 编号 | 场景名称 | 触发条件 | 关联痛点 | 优先级 |
|------|---------|---------|---------|--------|
| S01 | 初始化 OpenLogos 项目 | 首次在空目录接入 | P01/P02/P03 | P0 |
| S20 | 已有项目接入 OpenLogos | 在已有代码库上首次接入；完成后可直接发起首个 change | P04/P02/P03 | P0 |
| S33 | 存量项目逆向建种子基线 | 用户显式选择 eager seed，或宿主把它作为可选扫描加速器时 | P04 | P1 |
| S17 | 管理模块注册表 | 项目分模块演进时 | P03 | P1 |
| S34 | 管理 feature 分组 | 场景增多需按功能域组织、或存量项目需回填 feature | P01/P03 | P1 |

### ② 变更管理生命周期与状态引导

以受控 Delta 流程组织每一次迭代，并随时回答“现在到哪了、下一步做什么”（回应 P01/P03/P04）。

| 编号 | 场景名称 | 触发条件 | 关联痛点 | 优先级 |
|------|---------|---------|---------|--------|
| S09 | 创建、合并、归档变更提案 | 开始一次受控迭代时 | P01/P03 | P0 |
| S14 | 切换到 launched 生命周期 | 首轮交付完成并进入活跃迭代 | P01/P03 | P0 |
| S05 | 查看下一步建议 | 需要快速知道当前该做什么 | P01/P03 | P0 |
| S11 | 查看阶段进度与活跃变更 | 需要确认当前状态 | P03 | P0 |
| S35 | 提案计划产物左移硬检查（change-lint） | 提案产物（proposal/tasks/deltas）产出后交付前 | P01/P06/P07 | P1 |
| S36 | 生命周期变更影响分类（impact） | 下游 CI 需判定一次 push 区间是否仅含生命周期文件变更时 | P07/P03 | P1 |
| S37 | delta 条目守恒门（条目级隐式删除拦截） | 提案 delta 触及带稳定 ID 条目的规格时（lint 产出点 / merge 消费点） | P01/P06/P07 | P1 |
| S38 | 决策记录沉淀能力（决策理由入 resources） | 提案含「已确定的设计决策」章节、需把拍板理由沉淀为可检索活文档时 | P01/P03/P07 | P1 |
| S39 | 提案规划时按触达目标形成规格闭包 | launched change 触达某个功能/场景、需规划 delta 目标时 | P04/P01/P03 | P0 |
| S40 | 版本管理范围配置（ignore / exempt 与 .gitignore 托管区块） | launched 项目需调整「哪些路径不入库 / 入库但不需立案」，或 init / adopt 检测到技术栈需引导忽略依赖与产物目录时 | P01/P03 | P1 |
| S44 | 分支同步与合入：生成文件与登记表 | 提案在自己的分支上推进、主分支已合入别的提案，合并回主分支前需要先同步主分支时；或团队按版本发布，执行机在版本分支上逐个合入已归档的提案分支时（branch-integrate） | P03/P06/P07 | P1 |
| S45 | 企业知识沉淀与场景引用 | 企业有既定的业务规则、术语、外部系统约束或合规要求会影响功能设计，需要把它们沉淀为有编号的知识并在场景设计时引用、遵守时 | P01/P03 | P1 |

### ③ 验收与部署门禁

用可追溯的验收报告与部署 / smoke 门禁守住交付质量（回应 P01/P03/P05）。

| 编号 | 场景名称 | 触发条件 | 关联痛点 | 优先级 |
|------|---------|---------|---------|--------|
| S13 | 运行测试验收并生成报告 | 代码实现完成后 | P01/P03 | P0 |
| S19 | 执行部署后 smoke 门禁 | 已部署到目标环境后 | P01/P03 | P0 |
| S21 | 标记部署完成 | 外部部署已成功，需要推进提案状态 | P03/P05 | P0 |
| S41 | 环境登记与查询 | 项目需要登记研发环境（测试 / 预发 / 生产等）、按环境标记部署与 smoke，或查询「某环境当前跑的是哪个版本」时 | P03/P05/P07 | P1 |
| S42 | 按环境执行部署与回滚 | 需要把某个版本真正部署到登记过的环境（脚本、CI 或 AI 执行）、按版本发布或回滚时 | P01/P05/P07 | P1 |
| S43 | 环境晋级与部署审批 | 需要让某个环境只接收已在上游环境验证过的版本，或要求有人批准后才能部署到该环境（含 `--auto` 下的硬停点）时 | P01/P05/P06 | P1 |
| S46 | 冒烟阶段人工验收 | 项目有需要人参与的用例（`[manual]` 的 UT / ST / SMOKE），需要在某个环境的部署后冒烟验收中由人逐条执行并记录结果，或需要知道还有哪些人工用例没验时 | P01/P03/P06 | P1 |

### ④ AI 资产、资源索引与元数据
维护跨工具一致的 AI 指令资产、可发现的资源索引与结构化元数据（回应 P02/P03）。

| 编号 | 场景名称 | 触发条件 | 关联痛点 | 优先级 |
|------|---------|---------|---------|--------|
| S08 | 同步 AI 工具资产与资源索引 | 配置变更后需要刷新 AI 资产 | P02/P03 | P0 |
| S18 | 同步 resource_index | 文档新增或更新后 | P03 | P0 |
| S15 | 处理 SQL 注释规范 | 需要从 SQL 文件中提取元数据时 | P03 | P1 |

### ⑤ flow 编排引擎（自定义 · 观测 · 接外部门禁）
让内置研发流程可被 overlay 改写、可实时观测、可把门禁接到外部命令退出码（回应 P07）。

| 编号 | 场景名称 | 触发条件 | 关联痛点 | 优先级 |
|------|---------|---------|---------|--------|
| S22 | 查看与解析 flow 编排 | 需要查看内置流程或 overlay 解析后的生效流程时 | P07/P03 | P1 |
| S23 | 实时观测派生研发状态（watch） | 需持续盯派生状态、被外部面板/CI 消费时 | P07/P03 | P1 |
| S25 | overlay 驱动 status/next/watch 派生 | 用 overlay 增删改流程节点并据此推进时 | P07 | P1 |
| S26 | cmd: 谓词在 next 求值 | 想让节点完成判定由命令退出码决定时 | P07 | P1 |
| S30 | cmd: 放开到 verify/deploy/smoke gate | 想让 launched 门禁由外部命令 / CI 退出码判定时 | P07 | P1 |

### ⑥ 无人值守自动化（skip-gate · loop · 切片自愈）
在受控授权下让 driver 自动跳过可跳确认点、迭代到测试绿、逐片实现大功能，且绝不放行未绿代码（回应 P06/P08）。

| 编号 | 场景名称 | 触发条件 | 关联痛点 | 优先级 |
|------|---------|---------|---------|--------|
| S24 | next --auto 自动跳过可跳人类确认点 | 需在受控自动化下越过可跳确认点时 | P06 | P1 |
| S27 | flow loop 真迭代（code-verify 迭代到绿） | 把 implement 子流程改为多轮迭代到测试绿时 | P06/P08 | P1 |
| S29 | M2 预留收尾（loop 退出 gate 可覆盖 / fan-out 阈值 / 整组收敛） | 需放行策略、覆盖率判 done 或明确 loop 内收敛语义时 | P06/P08 | P1 |
| S31 | 代码切片循环（逐片实现到全部完成且绿） | 大功能需逐片实现、无人值守自愈到全绿时 | P08/P06 | P1 |
| S32 | 切片规划环节（merge 后划分 [code] 切片） | merge 完成、需把已合并规格拆成良构切片再实现时 | P08 | P1 |

### ⑦ 机器可读契约（JSON 输出 · 宿主编排）
把状态与“下一节点该用什么”暴露成稳定机器字段，供脚本与编排宿主直接消费（回应 P07/P03）。

| 编号 | 场景名称 | 触发条件 | 关联痛点 | 优先级 |
|------|---------|---------|---------|--------|
| S16 | 输出机器可读 JSON | 需要被脚本或工具消费时 | P07/P03 | P1 |
| S28 | next 暴露 next_node 编排提示 | 宿主需把“下一节点用哪个 skill/agent、要不要跑脚本”当机器字段读取并编排时 | P07 | P1 |

## 四、核心场景详述

### S01: 初始化 OpenLogos 项目
- **触发条件**：用户在空目录中准备创建新项目，或需要把现有目录接入 OpenLogos。
- **用户价值**：一次性生成标准目录、配置、AI 指令文件、基础索引、可执行的 verify 预跑配置，以及可直接归档参考资料的分类目录；同时保护用户在根目录 AI 指令文件中的自主配置不被初始化流程覆盖。
- **优先级**：P0
- **主路径**：CLI 检查初始化状态，生成目录结构与基础配置，尽可能补齐 verify 预跑配置，通过 managed block 合并写入 AI 指令文件，并提示后续从需求文档开始。

#### 验收条件
##### 正常：全新项目初始化
- **GIVEN** 当前目录没有 `logos/logos.config.json`
- **WHEN** 用户执行 `openlogos init my-project`
- **THEN** 生成 `logos/` 标准目录、`logos.config.json`、`logos-project.yaml`、`AGENTS.md` 和 `CLAUDE.md`；若可识别测试栈，还应写入可执行的 `verify.pre_run_command`；`logos/resources/reference/` 下默认生成 `requirement/`、`todolist/`、`code/`、`image/`、`temp/`、`note/` 子目录；根目录 AI 指令文件中的 OpenLogos 内容必须位于 `OPENLOGOS:BEGIN` / `OPENLOGOS:END` 托管片段内；当目标包含 Codex 原生插件时，OpenLogos 方法论技能必须落在 `openlogos` 插件命名空间，项目专属技能不得被初始化流程吸收到 `openlogos` 命名空间；当目标包含 Claude Code 时，OpenLogos 官方插件和 `.claude/skills/` 项目技能边界必须在生成指令中明确。

##### 正常：Codex 初始化生成 OpenLogos repo marketplace 命名空间边界
- **GIVEN** 当前目录没有 `logos/logos.config.json`，且用户选择 `--ai-tool codex` 或 `--ai-tool all`
- **WHEN** 用户执行 `openlogos init`
- **THEN** CLI 生成或维护 Codex repo marketplace 结构，使 OpenLogos 方法论插件使用 `openlogos` 命名空间；若项目已存在 `.agents/skills/<name>/SKILL.md` 之类仓库专属技能，初始化流程不得把这些技能复制进 OpenLogos 插件，也不得使其在 Codex 中显示为 `openlogos:<name>`；生成的指令必须提示项目专属技能应使用项目自己的插件命名空间或明确的 repo-scoped local skill 路径。

##### 正常：Claude Code 初始化不把项目专属 Skill 放入 OpenLogos 插件
- **GIVEN** 当前目录存在项目自定义 `.claude/skills/release-guard/SKILL.md`，且用户选择 `--ai-tool claude-code` 或 `--ai-tool all`
- **WHEN** 用户执行 `openlogos init`
- **THEN** OpenLogos 官方 Claude 插件只包含 OpenLogos 方法论技能；项目自定义技能保留在 `.claude/skills/` 或项目独立 Claude 插件中；生成的 `CLAUDE.md` 不得把项目技能描述为 `/openlogos:*` 能力。

##### 正常：已有用户根指令文件时保留自定义配置
- **GIVEN** 当前目录没有 `logos/logos.config.json`，但已存在 `AGENTS.md` / `CLAUDE.md` 或大小写变体（如 `agents.md` / `claude.md`），且文件包含用户自定义规则
- **WHEN** 用户执行 `openlogos init`
- **THEN** CLI 保留用户原有内容，并追加或刷新 OpenLogos 托管片段；不得整文件覆盖用户内容；不得在大小写敏感文件系统上额外创建重复大小写入口

##### 正常：可识别测试栈时补齐 verify 预跑配置
- **GIVEN** 当前目录存在可识别测试配置或脚本（如 Node/Vitest/Jest、pytest、Go、Cargo）
- **WHEN** 用户执行 `openlogos init`
- **THEN** `logos.config.json` 的 `verify` 配置包含可执行的全量测试预跑命令，确保后续 `openlogos verify` 可先生成完整 `test-results.jsonl`

##### 异常：项目已初始化
- **GIVEN** 当前目录已存在 `logos/logos.config.json`
- **WHEN** 用户再次执行 `openlogos init`
- **THEN** 输出错误并退出，不覆盖已有文件

### S05: 查看下一步建议
- **触发条件**：用户想知道当前阶段最该做什么。
- **用户价值**：减少在阶段之间来回查找的成本，并避免把无需部署的提案误引导到部署流程。
- **优先级**：P0
- **主路径**：CLI 根据资源目录、活动提案、阶段状态和提案级部署决策，输出单一最优建议。

#### 验收条件
##### 正常：未进入变更阶段
- **GIVEN** 项目已初始化但没有活动提案
- **WHEN** 用户执行 `openlogos next`
- **THEN** 输出当前阶段最可执行的下一步建议

##### 正常：已存在活跃变更
- **GIVEN** `logos/.openlogos-guard` 指向一个未归档提案
- **WHEN** 用户执行 `openlogos next`
- **THEN** 输出提案当前步骤与后续动作提示

##### 正常：无需部署提案验收通过
- **GIVEN** 活跃提案 `proposal.md` 声明无需部署，且 `tasks.md` 不存在 `[deploy]` section
- **WHEN** `VERIFY_PASS` 已存在且用户执行 `openlogos next`
- **THEN** 输出下一步为 `openlogos archive <slug>`，不展示部署或 smoke 作为下一步

##### 正常：需要部署提案验收通过（默认/手动）
- **GIVEN** 活跃提案 `proposal.md` 声明需要部署，且 `tasks.md` 存在 `[deploy]` section
- **WHEN** `VERIFY_PASS` 已存在且用户执行 `openlogos next`（无 `--auto`）
- **THEN** 输出部署需要人类明确授权，并提示按部署方案执行部署任务

##### 正常：无人值守 --auto 下部署门自动放行
- **GIVEN** 活跃提案处于 `ready-to-deploy`（deliver 入口门，`skippable:true`）
- **WHEN** 用户执行 `openlogos next --auto`
- **THEN** CLI 视该门为已通过、输出可执行的部署下一步，并向 `GATE_AUTO_PASSED` 追加 `{gate_id:"deliver-entry", proposal_step:"ready-to-deploy", timestamp}`；放行依据为本次响应 `gate_auto_passed=true`，历史审计行不构成后续授权


### S08: 同步 AI 工具资产与资源索引
- **触发条件**：项目配置、AI 工具目标或文档内容变化后需要刷新。
- **用户价值**：让 AI 工具指令、插件、资源索引和 verify 预跑配置保持同步，同时确保用户在根目录 AI 指令文件中的自主配置不会被同步过程覆盖。
- **优先级**：P0
- **主路径**：CLI 同步 `AGENTS.md`、`CLAUDE.md`、插件模板、Skills 与 `resource_index`，并对缺失的 verify 预跑配置进行补齐或诊断；其中根目录 AI 指令文件只能刷新 OpenLogos 托管片段。

#### 验收条件
##### 正常：配置更新后同步
- **GIVEN** `logos.config.json` 或 `logos-project.yaml` 已更新
- **WHEN** 用户执行 `openlogos sync`
- **THEN** 相关 AI 资产与 `resource_index` 被重新生成或补录；`AGENTS.md` / `CLAUDE.md` 仅替换 OpenLogos 托管片段，托管片段外用户内容原样保留；Codex 同步必须保留 OpenLogos 方法论技能与项目专属技能的命名空间边界；Claude Code 同步必须保留 `.claude/skills/` 项目技能和 OpenLogos 官方插件技能的边界。

##### 正常：同步不会把项目专属 Skill 吸入 OpenLogos 命名空间
- **GIVEN** 已初始化项目包含 OpenLogos 官方技能，同时包含用户维护的项目专属 skill
- **WHEN** 用户执行 `openlogos sync`
- **THEN** OpenLogos 只刷新自己托管的插件、hook、指令片段和方法论技能；项目专属 skill 不得被复制到 `plugins/openlogos/`、`.codex-plugin/`、OpenLogos Claude 插件包或任何会形成 `openlogos:<skill>` / `/openlogos:*` 调用语义的位置；若需要分发项目专属 skill，CLI 应保留或提示使用项目自己的插件命名空间。

##### 正常：无 marker 旧文件合并
- **GIVEN** 已初始化项目的 `AGENTS.md` / `CLAUDE.md` 缺少 OpenLogos marker，且包含用户自定义内容
- **WHEN** 用户执行 `openlogos sync`
- **THEN** CLI 不覆盖原文，在文件末尾追加 OpenLogos 托管片段，并输出同步成功结果

##### 正常：旧项目缺失 verify 预跑配置时补齐或提示
- **GIVEN** 已初始化项目缺少 `verify.pre_run_command`、`verify.regression_command` 和 `verify.incremental_command`
- **WHEN** 用户执行 `openlogos sync`
- **THEN** CLI 对可识别测试栈写入默认预跑命令；无法推断时输出明确 TODO，不静默跳过

### S09: 创建、合并、归档变更提案
- **触发条件**：用户需要对已发布项目做受控迭代。
- **用户价值**：把每次变更限定在 proposal/delta/merge/archive 流程中，并在提案级明确是否需要部署；同时让 AI 宿主在已创建 guard 后获得与当前提案阶段一致的写入范围，避免把“提案范围”误解为只能修改 `proposal.md` 单个文件。
- **优先级**：P0
- **主路径**：创建提案、记录部署影响、产出 delta、生成合并指令、合并主规格、按 verify 与部署门禁结果归档提案。

#### 验收条件
##### 正常：创建变更提案
- **GIVEN** 当前没有活动 guard
- **WHEN** 用户执行 `openlogos change baseline-openlogos-docs`
- **THEN** 生成 `proposal.md`、`tasks.md`、`deltas/` 和 guard 文件

##### 正常：提案记录部署决策
- **GIVEN** 用户开始填写变更提案
- **WHEN** AI 或用户完成 `proposal.md` 与 `tasks.md`
- **THEN** `proposal.md` 的 `## 部署影响` 必须记录是否需要部署、是否需要 smoke、部署原因、影响环境和回滚要求

##### 正常：提案资料填写时先完成一致性自检
- **GIVEN** 用户或 AI 正在填写 `proposal.md` 和 `tasks.md`
- **WHEN** `proposal.md` 的 `## 部署影响` 已写入且 `tasks.md` 准备生成
- **THEN** 必须先执行 proposal/tasks 一致性自检；未通过时不得进入 delta-writing，也不得进入下一步建议

##### 正常：部署决策与任务结构一致
- **GIVEN** `proposal.md` 声明无需部署
- **WHEN** 用户查看或推进提案
- **THEN** `tasks.md` 不得包含 `[deploy]` section

##### 正常：AI 宿主 guard 范围随 proposal_step 收敛
- **GIVEN** 项目处于 launched 生命周期且存在 `logos/.openlogos-guard`
- **WHEN** Codex / Claude 等 AI 宿主通过 SessionStart 或等价入口注入 OpenLogos 运行时上下文
- **THEN** 注入文案不得把允许范围固定表述为 `logos/changes/<slug>/proposal.md`；必须按当前 `proposal_step` 表达允许写入范围：`writing` 允许 `proposal.md` 与 `tasks.md`，`ready-to-delta` / `delta-writing` 允许 `deltas/**` 与 `tasks.md`，`ready-to-merge` 只提示明确授权 `openlogos merge <slug>`，`merge-generated` 提示按 `MERGE_PROMPT.md` 合并规格，`coding` 允许按 `[code]` 任务修改代码和测试。

##### 正常：ready-to-delta 不得展示为任务规划失败
- **GIVEN** 活跃提案的 `proposal.md` 与 `tasks.md` 已脱模板，`tasks.md` 含有效 `[delta]` 或 `[deploy]` section，且当前派生 `proposal_step=ready-to-delta`
- **WHEN** 用户、AI driver 或 RunLogos 面板读取 `openlogos status` / `openlogos next` 的文本或 JSON 输出
- **THEN** 必须把该状态展示为“任务规划完成，等待 plan gate 批准或 auto 消费”，不得展示为“任务规划失败”“tasks 未规划完成”或等价失败态
- **AND** `tasks.md` 中 `[delta]` / `[deploy]` checkbox 的 `0/N`、`M/N` 只表示后续 delta/deploy 执行进度，不得作为 proposal/tasks 是否已脱模板或任务规划是否成功的判据
- **AND** `next --auto` 在该状态下若成功消费 `plan-exit`，必须输出可继续派发 `write-delta` 的机器前沿，避免无人值守 driver 停在已经可跳过的 plan gate

##### 异常：部署声明与任务结构冲突
- **GIVEN** `proposal.md` 声明无需部署但 `tasks.md` 存在 `[deploy]` section，或声明需要部署但缺少 `[deploy]` section
- **WHEN** 用户执行 `openlogos status` 或 `openlogos next`
- **THEN** CLI 输出明确警告，并仍以保守策略阻止自动部署

##### 正常：Windows 外部归档无活跃监听时走快路径
- **GIVEN** Windows 平台，用户从外部终端执行 `openlogos archive <slug>`，且 `logos/.runtime/archive-watch/v1/` 不存在或实例租约快照无「未过期且 projectId 匹配」的活跃 RunLogos 实例（未装/未运行/未监听本项目）
- **WHEN** CLI 执行归档
- **THEN** 直接走现有 rename 快路径，不写协议请求、不引入等待；runtime 目录缺失视为正常路径、不作为错误；行为与未引入本协议时一致

##### 正常：与活跃 RunLogos 实例完成握手后归档
- **GIVEN** Windows 平台，快照存在「未过期、projectId 匹配、capabilities 含 prepare」的活跃实例
- **WHEN** 执行 `openlogos archive <slug>`
- **THEN** CLI 先过既有资格/授权校验，再原子写 prepare 并轮询 ACK；仅当全部实例 ACK 为 released 后才 rename；随后尽力写 result；归档命名、guard 删除时机、授权语义不变

##### 异常：握手超时或实例失败
- **GIVEN** Windows 平台，已写 prepare，但 deadline 前未收齐 released 或任一实例 ACK 为 failed
- **WHEN** CLI 等待 ACK
- **THEN** fail-closed：不 rename、不删 guard、不改状态；返回稳定错误码 `ARCHIVE_WATCH_ACK_TIMEOUT`/`ARCHIVE_WATCH_INSTANCE_FAILED` 与脱敏诊断；尽力写 not-archived/cancelled result

##### 异常：遇不可协调的监听者
- **GIVEN** Windows 平台，(a) 旧版 RunLogos 持句柄但不写租约，CLI 走快路径时 rename 抛 EPERM/EACCES/EBUSY；或 (b) 租约可见但 capabilities 不含 prepare、或协议主版本高于本 CLI 认知
- **WHEN** CLI 尝试归档
- **THEN** 均 fail-closed（不 rename、不动 guard、不自动重试）：(a) 提示「可能有旧版 RunLogos 或其他程序正在监听，请升级或关闭后重试」；(b) 提示「检测到能力不足或更高版本的 RunLogos，请升级 openlogos CLI 或关闭该实例」

##### 正常：宿主已协调时跳过外部握手
- **GIVEN** Windows 平台，RunLogos spawn CLI 时注入仅对子进程可见的一次性 `OPENLOGOS_ARCHIVE_WATCH_PREPARED=<token>`
- **WHEN** CLI 执行归档
- **THEN** 仅当 token 结构有效、cwd/projectId 与绑定项目一致、slug 一致、未过期时跳过握手直接 rename；任一不满足则不跳过；无 `--no-watch-handshake` 全局开关

##### 正常：非 Windows 平台不启用握手协议
- **GIVEN** 平台为 macOS 或 Linux
- **WHEN** 执行 `openlogos archive <slug>`
- **THEN** 不创建/读取/监听任何协议文件、不校验 token、不增加等待，沿用原 archive 路径；无论 CLI/RunLogos 版本新旧

##### 正常：openlogos change 模块归属解析（显式 / 单模块 / 多模块含 core）
- **GIVEN** 项目已 launched，用户执行 `openlogos change <slug>`
- **WHEN** 命令需要确定本次提案的归属模块
- **THEN** 按以下确定性规则解析（fail-closed，issue #17）：
  1. **显式 `--module <id>`**：校验该 id 存在于 `logos-project.yaml` 的 `modules[]`——存在则归属该模块，不存在则非零退出并提示合法 module 清单；
  2. **单模块项目**（`modules` 恰 1 个）：自动归属该模块，输出「自动挂靠，当前只有一个模块」；
  3. **多模块且存在 `id: core`**：默认归属 `core`，输出的提示文案必须与实际选中模块（`core`）一致。
- **AND** 归属结果一致写入 `.openlogos-guard` 的 `module` 字段与 `proposal.md` 头 `> module:`，作为 `change-lint` / `status` / `next` / 模块级门禁的持久事实源。

##### 异常：多模块无 core 未传 --module（fail-closed）
- **GIVEN** 项目为**多模块**且 `modules[]` 中**不存在 `id: core`**
- **WHEN** 用户执行 `openlogos change <slug>` 且**未传** `--module`
- **THEN** 命令 **fail-closed**：以**非零退出码**报错，错误信息说明「多模块且未配置 core，无法推断变更归属」，并为**每个合法 module id 各给出一条完整可执行的重试命令**——以**实际 slug** + 该 id 组成 `openlogos change <实际slug> --module <该id>`，按 `modules[]` 声明顺序列出，**输出不含字面 `<id>` 占位符**（占位符非合法 id、不可直接运行）；
- **AND** **绝不静默选择 `modules[0]`**（YAML 数组顺序不承载归属语义）；
- **AND** 失败必须**原子**：不创建 `logos/changes/<slug>/` 目录、不写 `proposal.md` / `tasks.md` / `deltas/`、不写 `.openlogos-guard`——不残留任何半成品；
- **AND** 提示文案不得再出现「实际选中 `modules[0]`、却声称默认挂靠 core」的不一致（修正原 `change.moduleDefault` 文案）。

### S11: 查看阶段进度与活跃变更
- **触发条件**：用户需要确认当前完成到哪一步。
- **用户价值**：快速判断文档、测试、提案和部署状态，并让 RunLogos 面板获得一致的按钮门禁依据。
- **优先级**：P0
- **主路径**：CLI 汇总阶段进度、活跃提案、提案级部署决策、部署进度摘要与下一步建议。

#### 验收条件

##### 正常：显示活跃提案部署决策
- **GIVEN** 存在活跃提案
- **WHEN** 用户执行 `openlogos status`
- **THEN** 状态面板基于提案级 `deployment_required` / `smoke_required` 判断下一步，而不是仅基于模块级部署门禁

##### 正常：JSON 输出暴露部署决策
- **GIVEN** 存在活跃提案
- **WHEN** 用户执行 `openlogos status --format json`
- **THEN** `active_change` 中包含 `deployment_required`、`smoke_required`、`deployment_reason`、`deployment_decision_source`、`deployment_progress` 和 `deployment_document`

##### 正常：部署进度摘要只统计 `[deploy]`
- **GIVEN** 活跃提案的 `tasks.md` 同时包含 `[code]` 与 `[deploy]` section
- **WHEN** 用户执行 `openlogos status --format json`
- **THEN** `deployment_progress` 只统计 `[deploy]` section 的勾选项，且 `deployment_document` 指向当前提案的 `tasks.md`

##### 异常：部署决策冲突阻断流程
- **GIVEN** 活跃提案的 `proposal.md` 与 `tasks.md` 部署结论不一致
- **WHEN** 用户执行 `openlogos status`
- **THEN** 状态面板显示冲突警告，`active_change` 包含 `deployment_decision_conflict=true`，并且不把 deploy / smoke 作为主动作

##### 正常：有环境登记表时输出环境视图（environment-registry）
- **GIVEN** 项目存在合法的 `logos/environments.yaml`，本机账本 `logos/.openlogos-runtime/deployments.jsonl` 记录了各环境的部署与 smoke
- **WHEN** 用户执行 `openlogos status --format json`
- **THEN** 输出顶层 `environments` 数组，每项含 `id`、`name`、`tier`、`current_ref`、`last_deploy`、`last_smoke`，值与账本中该环境的最近记录一致；同时输出 `environment_ledger`（`path`、`corrupt_lines`）；`status` 不发起任何网络请求

##### 正常：低频环境的状态不因其他环境的大量记录而丢失
- **GIVEN** 账本前两行是 prod 的 deploy 与 smoke，之后 test 追加超过 1000 条记录
- **WHEN** 用户执行 `openlogos status --format json`
- **THEN** prod 的 `current_ref`、`last_deploy`、`last_smoke` 仍与其最近记录一致（账本按完整文件顺序扫描，不设全局行数窗口）

##### 正常：没有登记表时输出逐字不变
- **GIVEN** 项目不存在 `logos/environments.yaml`
- **WHEN** 用户执行 `openlogos status` 或 `openlogos status --format json`
- **THEN** 输出与退出码与引入环境登记前逐字一致，不出现 `environments`、`environment_ledger`、`environment_registry_error`

##### 异常：登记表非法或账本有损坏行时不崩溃
- **GIVEN** `logos/environments.yaml` 无法解析或字段非法，或账本存在损坏行
- **WHEN** 用户执行 `openlogos status --format json`
- **THEN** 命令正常完成：登记表非法时 `environments` 为空数组并输出 `environment_registry_error`；账本损坏行被跳过并计入 `environment_ledger.corrupt_lines`

### S13: 运行测试验收并生成报告
- **触发条件**：实现和测试代码完成后需要验收。
- **用户价值**：把测试结果与测试用例规格关联，生成可读报告，并避免局部测试 JSONL 导致的覆盖率误失败；当执行测试命令时，通过沙箱策略降低误写仓库工作区的风险。
- **优先级**：P0
- **主路径**：按配置执行 verify 预跑命令，支持旧的 `pre_run_command` 与新的回归 + 增量两阶段模型；当配置 `verify.sandbox_mode` 时，预跑命令通过沙箱执行器运行，仅回收声明的结果文件；读取合并后的 JSONL 结果和测试用例，计算覆盖度与通过率，写入验收报告。

#### 验收条件
##### 正常：兼容旧的 pre_run_command
- **GIVEN** `logos.config.json` 配置 `verify.pre_run_command`
- **WHEN** 用户执行 `openlogos verify`
- **THEN** CLI 先执行该命令，再读取 `verify.result_path` 中的测试结果

##### 正常：两阶段预跑并合并结果
- **GIVEN** `logos.config.json` 配置 `verify.regression_command` 与 `verify.incremental_command`
- **WHEN** 用户执行 `openlogos verify`
- **THEN** CLI 先执行回归测试，再执行增量测试，并按“同 ID 最后一次结果生效”合并两阶段 JSONL，最终按合并结果计算覆盖度

##### 正常：verify 预跑命令在沙箱中执行
- **GIVEN** `logos.config.json` 配置 `verify.sandbox_mode=auto` 或 `verify.sandbox_mode=always`
- **WHEN** 用户执行 `openlogos verify`
- **THEN** CLI 通过沙箱执行器运行 `pre_run_command` / `regression_command` / `incremental_command`，并在文本与 JSON 输出中展示沙箱模式、根目录、隔离结果和诊断信息

##### 异常：sandbox always 无法隔离
- **GIVEN** `logos.config.json` 配置 `verify.sandbox_mode=always`
- **WHEN** 当前环境无法创建沙箱、无法启用运行期写保护、沙箱副本存在解析目标逃逸沙箱的 symlink，或预跑命令尝试写入仓库非白名单路径（沙箱内一次性依赖目录豁免：规范化后存在完整路径段严格等于 `node_modules` 的写入不参与非白名单判定，见功能规格 §2.9）
- **THEN** `openlogos verify` 失败，输出失败原因、沙箱路径和修复建议，不得伪装为普通测试失败

##### 异常：缺少预跑命令且覆盖不足
- **GIVEN** 项目未配置任何 verify 预跑命令，且 `test-results.jsonl` 覆盖不足
- **WHEN** 用户执行 `openlogos verify`
- **THEN** CLI 输出覆盖不足失败，同时诊断可能只运行了局部测试，并建议配置 `verify.pre_run_command` 或 `verify.regression_command`


### S14: 切换到 launched 生命周期
- **触发条件**：首轮开发完成，项目进入活跃迭代。
- **用户价值**：把流程从首次开发切换到受控变更，并刷新 OpenLogos 变更管理指令，同时保留用户在根目录 AI 指令文件中的自主配置。
- **优先级**：P0
- **主路径**：验证验收与部署门禁后，把模块生命周期标记为 launched，并通过 managed block 合并策略刷新 AI 指令与策略。

#### 验收条件
##### 正常：launch 后保留用户根指令配置
- **GIVEN** 项目满足 launch 门禁，且 `AGENTS.md` / `CLAUDE.md` 已包含用户自定义内容
- **WHEN** 用户执行 `openlogos launch`
- **THEN** 模块生命周期更新为 launched；OpenLogos 托管片段更新为 launched 规则；托管片段外用户内容原样保留

### S15: 处理 SQL 注释规范
- **触发条件**：需要从 SQL 文件提取表和字段注释。
- **用户价值**：让数据库设计能带着注释被工具消费。
- **优先级**：P1
- **主路径**：解析 SQL 文件中的注释标记，输出表和字段元数据。

### S16: 输出机器可读 JSON
- **触发条件**：CI、脚本或其他工具需要消费 CLI 结果。
- **用户价值**：让 `status`、`verify`、`detect` 等命令能被机器稳定解析，并让客户端理解 verify 预跑状态与覆盖不足诊断。
- **优先级**：P1
- **主路径**：CLI 在文本和 JSON 输出之间切换，保持统一 envelope；`verify --format json` 额外输出预跑阶段、命令执行结果、合并策略、诊断和修复建议。

### S17: 管理模块注册表
- **触发条件**：项目需要新增、重命名或移除模块。
- **用户价值**：让多模块项目共享统一索引和阶段判断。
- **优先级**：P1
- **主路径**：修改 `logos-project.yaml` 中的模块注册表并同步跨文件引用。

### S18: 同步 resource_index
- **触发条件**：新增文档或改了文档内容，需要让 AI 再次感知。
- **用户价值**：让资源索引持续反映当前真相源。
- **优先级**：P0
- **主路径**：扫描文档并生成更新建议，补录到 `logos-project.yaml`。

### S19: 执行部署后 smoke 门禁
- **触发条件**：活跃提案已完成部署，且提案级部署决策声明需要 smoke。
- **用户价值**：确认最小可用链路和部署环境可用，同时避免无需部署的提案误进入 smoke；当执行 `smoke.command` 时，通过沙箱策略降低误写仓库工作区的风险。
- **优先级**：P0
- **主路径**：读取提案级 smoke 决策、smoke 用例和结果；当配置 `smoke.sandbox_mode` 且存在 `smoke.command` 时，通过沙箱执行器运行命令，仅回收声明的 smoke 结果文件；生成 smoke 报告并判断是否可继续归档。

#### 验收条件

##### 正常：需要 smoke 时进入 smoke 门禁
- **GIVEN** 活跃提案声明需要部署和 smoke，且部署已完成
- **WHEN** 用户执行 `openlogos status` 或 `openlogos next`
- **THEN** 下一步建议为明确授权执行 `openlogos smoke`

##### 正常：无需 smoke 时直接允许归档
- **GIVEN** 活跃提案声明需要部署但不需要 smoke，且部署已完成
- **WHEN** 用户执行 `openlogos status` 或 `openlogos next`
- **THEN** 下一步建议为 `openlogos archive <slug>`

##### 正常：smoke.command 在沙箱中执行
- **GIVEN** `logos.config.json` 配置 `smoke.command` 与 `smoke.sandbox_mode=auto` 或 `smoke.sandbox_mode=always`
- **WHEN** 用户执行 `openlogos smoke`
- **THEN** CLI 通过沙箱执行器运行 `smoke.command`，并在文本与 JSON 输出中展示沙箱模式、根目录、隔离结果和诊断信息

##### 异常：sandbox always 无法隔离
- **GIVEN** `logos.config.json` 配置 `smoke.sandbox_mode=always`
- **WHEN** 当前环境无法创建沙箱、无法启用运行期写保护、沙箱副本存在解析目标逃逸沙箱的 symlink，或 `smoke.command` 尝试写入仓库非白名单路径（沙箱内一次性依赖目录豁免：规范化后存在完整路径段严格等于 `node_modules` 的写入不参与非白名单判定，见功能规格 §2.9）
- **THEN** `openlogos smoke` 失败，输出失败原因、沙箱路径和修复建议，不得写入通过标记

##### 异常：smoke 与部署环境不一致时拒绝（environment-registry）
- **GIVEN** 项目存在环境登记表，`openlogos deploy-done --env test` 已写入 `DEPLOY_DONE`
- **WHEN** 用户执行 `openlogos smoke --env prod`
- **THEN** CLI 报 `SMOKE_ENV_MISMATCH` 并以退出码 1 结束，不运行 `smoke.command`，不写 `SMOKE_PASS` / `SMOKE_FAIL`，不写账本

##### 异常：DEPLOY_DONE 非空损坏时拒绝
- **GIVEN** `DEPLOY_DONE` 被截断为非空非法 JSON，或字段缺失、类型非法
- **WHEN** 用户执行 `openlogos smoke --env prod`
- **THEN** CLI 报 `SMOKE_DEPLOY_MARKER_INVALID` 并点名问题字段，不运行 `smoke.command`，不写 `SMOKE_PASS` / `SMOKE_FAIL`，不写账本；重新执行 `openlogos deploy-done --env prod` 后恢复正常（无论有无登记表）

##### 正常：旧空 DEPLOY_DONE 兼容放行但不产出已验证事实
- **GIVEN** `DEPLOY_DONE` 为旧版 CLI 写出的空文件，或合法 JSON 且 `environment` 为 null
- **WHEN** 用户执行 `openlogos smoke --env prod`
- **THEN** 不触发环境一致性拒绝，按既有判据得出门禁结论；账本 smoke 记录 `deploy_env_confirmed=false`、`verified=false`

##### 正常：smoke 向 runner 注入目标环境并以结果声明作为证据
- **GIVEN** 项目存在环境登记表，`openlogos deploy-done --env prod --ref <可解析的实际部署版本>` 已完成
- **WHEN** 用户执行 `openlogos smoke --env prod`
- **THEN** `smoke.command` 进程（含沙箱内执行）可读到 `OPENLOGOS_SMOKE_ENV=prod`；结果行全部声明 `target_environment: prod` 且通过时写 `SMOKE_PASS`，账本记录 `env_evidence=declared`、`verified=true`，`ref` 等于部署记录的 ref

##### 异常：结果声明的环境与目标不一致
- **GIVEN** 参数与 `DEPLOY_DONE` 都为 prod，runner 结果行声明 `target_environment: test`
- **WHEN** 用户执行 `openlogos smoke --env prod`
- **THEN** 门禁 FAIL，原因 `SMOKE_ENV_EVIDENCE_MISMATCH`，写 `SMOKE_FAIL`，账本 `env_evidence=mismatch`、`verified=false`

##### 正常：旧 runner 未声明环境时兼容但不算已验证
- **GIVEN** runner 结果行不含 `target_environment`
- **WHEN** 用户执行 `openlogos smoke --env prod`
- **THEN** 门禁按既有判据计算（可写 `SMOKE_PASS`），账本 `env_evidence=missing`、`verified=false`

##### 正常：smoke 记录的版本继承所依据的部署记录
- **GIVEN** HEAD 为 R1 时执行 `openlogos deploy-done --env test --ref R1`，随后 HEAD 变为 R2
- **WHEN** 用户执行 `openlogos smoke --env test`
- **THEN** 账本 smoke 记录 `ref=R1`（`observed_head` 为 R2，仅作观察）；部署未传 `--ref` 时 smoke 记录 `ref=null`、`verified=false`

##### 异常：有登记表时 smoke 环境缺失或未登记
- **GIVEN** 项目存在环境登记表
- **WHEN** 用户执行 `openlogos smoke`（未传 `--env`）或 `openlogos smoke --env <未登记>`
- **THEN** 分别报 `ENV_REQUIRED` / `ENV_UNKNOWN`（退出码 1，列出可用 id），零副作用

##### 正常：没有登记表时 smoke 行为逐字不变
- **GIVEN** 项目不存在 `logos/environments.yaml`，`DEPLOY_DONE` 为空文件或合法 JSON（包括记录的环境标签为 test、本次传入 `--env prod` 的情形）
- **WHEN** 用户执行 `openlogos smoke` 或 `openlogos smoke --env <任意标签>`
- **THEN** 输出与退出码与引入环境登记前一致，不注入 `OPENLOGOS_SMOKE_ENV`；标签不一致不拒绝，账本只记 `deploy_env_confirmed=false`

##### 正常：未运行 smoke 命令时旧结果不能证明新部署已验证
- **GIVEN** 未配置 `smoke.command` 且无默认 dispatcher，结果文件中留有 R1 部署时 `target_environment: prod` 的通过结果；随后执行 `openlogos deploy-done --env prod --ref R2`
- **WHEN** 用户执行 `openlogos smoke --env prod`
- **THEN** 门禁按既有判据汇总已有结果；账本 smoke 记录 `fresh_results=false`、`verified=false`，不形成「R2 已在 prod 验证」的事实

##### 正常：没有活跃提案时 smoke 照常执行
- **GIVEN** 没有 `logos/.openlogos-guard`，项目已有 smoke 用例与结果
- **WHEN** 用户执行 `openlogos smoke --env production`
- **THEN** 输出与退出码与引入环境登记前一致；不读取 `DEPLOY_DONE`、不写账本，不伪造提案或版本信息

### S20: 已有项目接入 OpenLogos

- **触发条件**：用户在已有代码库（有 `package.json` / `Cargo.toml` / `pyproject.toml` 或其他项目文件）的目录中首次接入 OpenLogos，且当前目录没有 `logos/logos.config.json`。
- **用户价值**：用户不需要把存量代码当作全新项目从零推进，但仍能一次性获得完整 OpenLogos 基础设施、AI 工具资产、语言策略、verify 预跑配置、推荐沙箱策略、Reference 分类目录和变更管理入口；已有项目的根目录 AI 指令文件配置必须被保留。接入完成后可直接描述第一个 change，由 S39 只为本次触达场景补齐规格闭包；无需先执行独立全库基线工作。
- **优先级**：P0
- **主路径**：CLI 检测已有项目信息，交互确认项目名、文档语言与 AI 工具，按 `init` 等价能力生成完整基础设施与 Reference 分类目录；推断并写入 verify 预跑配置或输出 TODO；默认写入兼容的沙箱配置建议；模块写入 `bootstrap: adopted` 与 `lifecycle: launched`，并可继续写入兼容枚举 `baseline_seed_state: required`。该枚举只描述显式可选 eager seed 尚未完成，不是 change gate。CLI 通过 managed block 合并写入 AI 指令文件，输出接入报告并把主动作指向创建 `openlogos change <slug>`；用户显式要求预扫全库时才进入 S33。

#### 验收条件
##### 正常：已有项目完整接入
- **GIVEN** 当前目录存在 `package.json`（或其他项目清单文件），且没有 `logos/logos.config.json`
- **WHEN** 用户执行 `openlogos adopt`
- **THEN** CLI 生成与 `init` 同级别的基础设施：`logos/` 标准目录、`logos.config.json`、`logos-project.yaml`、`AGENTS.md`、`CLAUDE.md`、`logos/spec/` 和所选 AI tools 的 Skills / 插件 / 命令资产；`logos/resources/reference/` 下默认生成 `requirement/`、`todolist/`、`code/`、`image/`、`temp/`、`note/` 子目录；`logos-project.yaml` 中模块包含 `bootstrap: adopted` 与 `lifecycle: launched`；`logos.config.json` 包含 `verify.result_path`，并在可推断时包含 verify 预跑配置与推荐沙箱配置；输出接入报告，主动作是创建首个 change

##### 正常：adopt 后直接进入首个 change，S33 为显式可选
- **GIVEN** 当前目录无 `logos/logos.config.json`
- **WHEN** 用户执行 `openlogos adopt`
- **THEN** adopt 在确定性初始化完成时可继续写入 `baseline_seed_state: required` 以兼容既有消费者，但接入报告说明「现在可以直接描述第一个变更，由提案按触达场景补齐规格」；adopt 本身不启动 AI、不声称基线已建立，也不要求 driver 因 `required`/`partial` 自动派发 `brownfield-adopter`。只有用户显式执行 `openlogos baseline-seed` 或宿主显式选择 eager seed 优化时才进入 S33；能力缺失不影响创建 change

##### 正常：接入时保留既有 AI 指令文件
- **GIVEN** 存量项目已有 `AGENTS.md` / `CLAUDE.md` 或大小写变体，且包含用户自定义配置
- **WHEN** 用户执行 `openlogos adopt`
- **THEN** CLI 保留用户自定义配置，并追加或刷新 OpenLogos 托管片段；不得整文件覆盖；不得生成重复大小写入口

##### 正常：语言和 AI 工具选择
- **GIVEN** 用户在无 `logos/` 的存量项目目录中执行 `openlogos adopt`
- **WHEN** 命令进入检测与确认阶段
- **THEN** 用户可以通过交互或 `--locale <en|zh>` 选择文档语言，并通过交互或 `--ai-tool <claude-code|opencode|codex|cursor|other|all>` 选择 AI 工具；生成的 `logos.config.json`、根目录指令文件和 AI 资产必须与选择一致

### S21: 标记部署完成
- **触发条件**：活跃提案已通过 `openlogos verify`，提案声明需要部署，`tasks.md` 存在 `[deploy]` section，且部署动作已由人类明确授权（或无人值守 `--auto` 下经 deliver 门自动放行）并实际完成。
- **用户价值**：把部署完成 marker 从 AI 手写步骤收回到 CLI 受控命令中，避免提案永久停留在 `ready-to-deploy`。
- **优先级**：P0
- **主路径**：用户或 deployment-executor 在部署成功并写入部署报告后执行 `openlogos deploy-done --env <name>`；CLI 校验 guard、`VERIFY_PASS`、部署决策、`[deploy]` section 和部署报告，成功后勾选 `[deploy]` 任务、写入 `DEPLOY_DONE`、清理过期 `SMOKE_PASS/SMOKE_FAIL`，并提示下一步 smoke 或 archive。

#### 验收条件

##### 正常：部署完成后写入受控 marker
- **GIVEN** 活跃提案已存在 `VERIFY_PASS`，`proposal.md` 声明需要部署，`tasks.md` 存在 `[deploy]` section，部署报告已写入
- **WHEN** 用户执行 `openlogos deploy-done --env staging`
- **THEN** CLI 勾选 `[deploy]` section 中的部署任务，写入 `logos/changes/<slug>/DEPLOY_DONE`，并输出下一步建议

##### 正常：部署完成后需要 smoke
- **GIVEN** 提案声明 `是否需要 smoke：是`
- **WHEN** `openlogos deploy-done` 成功
- **THEN** `openlogos status` / `openlogos next` 应进入 `ready-to-smoke`，并提示明确授权运行 `openlogos smoke`

##### 正常：部署完成后无需 smoke
- **GIVEN** 提案声明 `是否需要 smoke：否`
- **WHEN** `openlogos deploy-done` 成功
- **THEN** `openlogos status` / `openlogos next` 应进入 `deploy-done`，并提示可明确授权执行 `openlogos archive <slug>`

##### 正常：重新标记部署完成时清理过期 smoke 结论
- **GIVEN** 活跃提案中存在旧的 `SMOKE_PASS` 或 `SMOKE_FAIL`
- **WHEN** 用户再次执行 `openlogos deploy-done`
- **THEN** CLI 必须清理旧的 smoke marker，避免新部署沿用旧环境的冒烟结论

##### 异常：验收未通过时拒绝落标
- **GIVEN** 活跃提案缺少 `VERIFY_PASS`，或存在 `VERIFY_FAIL`
- **WHEN** 用户执行 `openlogos deploy-done`
- **THEN** CLI 必须失败，不得写入 `DEPLOY_DONE`

##### 异常：部署决策冲突时拒绝落标
- **GIVEN** `proposal.md` 与 `tasks.md` 的 `[deploy]` section 不一致
- **WHEN** 用户执行 `openlogos deploy-done`
- **THEN** CLI 输出冲突原因并失败，不得勾选部署任务或写入 `DEPLOY_DONE`

##### 异常：部署报告缺失时拒绝落标
- **GIVEN** 部署报告 `logos/resources/verify/deployment-report.md` 缺失
- **WHEN** 用户执行 `openlogos deploy-done`
- **THEN** CLI 必须提示先生成部署报告，不得写入 `DEPLOY_DONE`

##### 异常：有登记表时环境未登记或缺失（environment-registry）
- **GIVEN** 项目存在环境登记表
- **WHEN** 用户执行 `openlogos deploy-done --env <未登记>` 或 `openlogos deploy-done`（未传 `--env`）
- **THEN** 分别报 `ENV_UNKNOWN` / `ENV_REQUIRED`（退出码 1，列出可用 id），不勾选 `[deploy]`、不写 `DEPLOY_DONE`、不写账本

##### 正常：别名解析为 id 并写入 marker 与账本
- **GIVEN** 登记表中 `test` 环境的 `aliases` 含「测试」
- **WHEN** 用户执行 `openlogos deploy-done --env 测试 --ref <revision>`
- **THEN** `DEPLOY_DONE` 写入单行 JSON（`deploy_id`、`environment: "test"`、`ref`、`ref_source`、`recorded_at`），并向 `logos/.openlogos-runtime/deployments.jsonl` 追加一行 deploy 记录

##### 正常：部署版本只来自显式声明
- **GIVEN** 当前 HEAD 为 R1
- **WHEN** 用户执行 `openlogos deploy-done --env test --ref R0`（R0 可解析且不同于 HEAD）
- **THEN** `DEPLOY_DONE` 与账本记录 `ref=R0`、`ref_source=explicit`，`observed_head=R1` 仅作观察；未传 `--ref` 时 `ref=null`、`ref_source=unknown`，不以 HEAD 代替

##### 异常：`--ref` 无法解析
- **GIVEN** `--ref` 指向不存在的提交或当前目录不是 git 仓库
- **WHEN** 用户执行 `openlogos deploy-done --env test --ref <revision>`
- **THEN** CLI 报 `ENV_REF_UNRESOLVED`（退出码 1），不勾选 `[deploy]`、不写 `DEPLOY_DONE`、不写账本

##### 正常：没有登记表时输出逐字不变
- **GIVEN** 项目不存在 `logos/environments.yaml`
- **WHEN** 用户执行 `openlogos deploy-done` 或 `openlogos deploy-done --env <任意标签>`
- **THEN** 输出与退出码与引入环境登记前一致；`DEPLOY_DONE` 内容为单行 JSON（`environment` 为原始标签或 null），传入 `--env` 时追加账本

### S22: 查看与解析 flow 编排
- **触发条件**：用户需要查看 OpenLogos 内置的研发流程模板（initial / launched），或查看项目 overlay 合并后的生效流程，以确认编排是否符合预期。
- **用户价值**：把过去散落在 `PHASE_KEYS` / `ProposalStep` 等硬编码里的研发流程，统一为可声明、可查看、可解析的 flow 文件；用户可在不接触代码的前提下看清"内置基线流程"与"自己 overlay 之后的生效流程"差异，为后续派生（status/next）切换打底。
- **优先级**：P1
- **主路径**：CLI 从**包内** `spec/flow/<lifecycle>.yaml` 读取内置 flow 模板；若项目存在 `logos/flow/<lifecycle>.yaml` overlay，则按 `extends: builtin:<X>@vN` + `skip` / `add` / `modify` / `reorder` 四种操作做 node-id strategic-merge，对 `@vN` 版本不匹配告警并做基础 schema 校验，最终输出 resolved flow。`flow show` 默认展示内置 raw flow，`--resolved` 展示 overlay 合并后的生效流程，`--format json` 输出机器可读结构。
- **切片边界**：本场景**零行为变更**——flow 仅被 `flow show` 消费，**不接入** `status` / `next` 的派生逻辑（派生切换属于后续切片）。

#### 验收条件
##### 正常：查看内置 raw flow（initial 阶段项目，默认推断为 initial）
- **GIVEN** 项目处于 **initial 阶段**（所有模块 lifecycle=initial），包内存在 `spec/flow/initial.yaml`
- **WHEN** 用户执行 `openlogos flow show`（缺省 `--lifecycle` 按项目状态推断）
- **THEN** 输出内置 initial flow 的 subflows / nodes / gates 结构，不应用任何项目 overlay

##### 正常：默认 lifecycle 按项目状态推断（launched 项目默认显示 launched）
- **GIVEN** 项目存在 **launched 模块**，包内存在 `spec/flow/launched.yaml`
- **WHEN** 用户执行 `openlogos flow show`（不传 `--lifecycle`）
- **THEN** 默认展示内置 launched flow（而非 initial）；可用 `--lifecycle initial` 显式覆盖查看 initial

##### 正常：查看 overlay 合并后的 resolved flow
- **GIVEN** 项目存在 `logos/flow/initial.yaml`，其中 `extends: builtin:initial@v1` 且包含 `skip` / `add` / `modify` / `reorder` 操作
- **WHEN** 用户执行 `openlogos flow show --resolved`
- **THEN** 输出基线模板与 overlay 合并后的生效 flow，四种操作按 node id 正确生效

##### 正常：输出机器可读 JSON
- **GIVEN** 项目已初始化
- **WHEN** 用户执行 `openlogos flow show --format json`（可叠加 `--resolved`）
- **THEN** 以通用 JSON envelope 输出，`data` 含 `lifecycle`、`resolved`、`flow`（subflows/nodes/gates）、`overlay_applied`、`builtin_version`、`warnings[]`

##### 异常：内置模板或指定 lifecycle 缺失
- **GIVEN** 包内不存在对应 `spec/flow/<lifecycle>.yaml`，或 `--lifecycle` 取值无法解析
- **WHEN** 用户执行 `openlogos flow show`
- **THEN** 输出 `FLOW_NOT_FOUND` 错误并以非零退出码退出，不输出半成品 flow

##### 异常：overlay schema 非法或版本不匹配
- **GIVEN** `logos/flow/<lifecycle>.yaml` 的 overlay 操作不合法（缺字段、未知 op、target node id 不存在），或 `@vN` 与内置模板内容版本不一致
- **WHEN** 用户执行 `openlogos flow show --resolved`
- **THEN** schema 非法时输出 `FLOW_SCHEMA_INVALID` 错误并退出；版本不匹配时在 `warnings[]` 中给出 `FLOW_VERSION_MISMATCH` 告警（不阻断解析，提示用户复核 overlay 是否仍引用有效 node id）

### S23: 实时观测派生研发状态（watch）
- **触发条件**：用户或外部消费者（RunLogos 面板 / CI dashboard）需要持续观察 OpenLogos 派生研发状态，而不必反复手动执行 `openlogos status`。
- **用户价值**：把 `status` 的一次性快照变成实时流——一旦派生状态发生变化即被推送，便于盯进度、驱动外部面板和自动化触发器。
- **优先级**：P1
- **主路径**：CLI 启动 `openlogos watch` 后轮询 `collectStatusData`（`status` 同一派生数据源）；**启动先输出一次初始快照**，之后**仅在派生数据发生变化时**输出；每条输出携带事件序号 `seq` 与 `timestamp`；变化判定为相邻两次派生 `data` 的深比较；继承 `--module` 过滤；`--interval` 默认 2 秒；Ctrl-C / SIGINT 优雅退出。watch **只读**，不写任何文件、不推进任何状态。

#### 验收条件
##### 正常：启动先输出一次初始快照
- **GIVEN** 项目已初始化
- **WHEN** 用户执行 `openlogos watch`
- **THEN** 命令启动后立即输出一次当前派生状态（初始快照），无需等到下一次变化

##### 正常：仅在派生状态变化时输出
- **GIVEN** `openlogos watch` 正在运行且已输出初始快照
- **WHEN** 派生状态在两次轮询之间未发生变化
- **THEN** 不产生新的输出；只有当相邻两次 `collectStatusData` 的 `data` 深比较不相等时才输出新的一条

##### 正常：每条输出携带 seq 与 timestamp
- **GIVEN** `openlogos watch --format json` 正在运行
- **WHEN** 输出初始快照或后续变化事件
- **THEN** 每条 JSON 输出都包含递增的事件序号 `seq` 与 `timestamp`，`data` 与 `openlogos status` 的 `data` 同构

##### 正常：继承 --module 过滤
- **GIVEN** 多模块项目
- **WHEN** 用户执行 `openlogos watch --module core`
- **THEN** 派生与变化判定仅针对该模块，输出与 `openlogos status --module core` 的派生数据一致

##### 正常：Ctrl-C 优雅退出且只读无副作用
- **GIVEN** `openlogos watch` 正在运行
- **WHEN** 用户按 Ctrl-C（SIGINT）
- **THEN** 命令优雅退出、以约定退出码结束；整个运行期间不写入任何文件、不修改任何提案或派生状态

##### 异常：项目未初始化
- **GIVEN** 当前目录没有 `logos/logos.config.json`
- **WHEN** 用户执行 `openlogos watch`
- **THEN** 输出 `PROJECT_NOT_INITIALIZED` 错误并以非零退出码退出，不进入轮询循环

### S24: next --auto 自动跳过可跳人类确认点（skip-gate）
- **触发条件**：在受控自动化（无人值守 / yolo）场景下，用户希望 `openlogos next --auto` 把流程一路自动推进——既越过被声明为可跳的人类确认点，也无人值守地完成代码已绿之后的盖章 / 发布动作。
- **用户价值**：让流程在全自动模式下从方案审批一路跑到 `archive` + `git push`，不在每个可跳确认点或每个发布红线停顿；同时通过审计留痕与保留的未收敛硬红线保证可追溯、只发布已验证成果。
- **优先级**：P1
- **半 / 全自动两档定义**：
  - **半自动（无 `--auto`）= 手动 / 默认**：所有人类确认点行为**完全不变**，逐门、逐红线人工确认（与未引入本能力时一字不差）。
  - **全自动（`--auto`）= 无人值守 / standing run-scoped 授权**：用户选择 `--auto` 即**一次性授权该提案的全链路自动跑到底**。这一档同时放行两类停顿：（1）4 道可跳 flow 门——plan 出口（`ready-to-delta`）、spec 出口（`ready-to-merge`）、slice 出口（`ready-to-implement`）、deliver 入口（`ready-to-deploy`），均 `skippable:true`；（2）代码**已绿之后**的 4 样「盖章 / 发布」红线步骤——`verify`、`smoke`、`archive`、`git push`。
- **保留的硬红线（任何模式、含 `--auto` 都不放行）**：`gate:implement:loop-exhausted`（达迭代上限仍未过测试的**未收敛代码**）。`--auto` 照常阻塞，绝不自动放行未通过测试的代码；现有默认 `skippable:false` + overlay 单点 opt-in 逻辑一字不改。这是「全自动发布的是**已验证**成果」这一前提的守门人。
- **主路径**：用户执行 `openlogos next --auto`；CLI 取当前停顿步对应的 launched flow gate——若其 `skippable:true` 则视为已通过、放行并向活跃提案目录的 `GATE_AUTO_PASSED` JSONL **追加一行** `{gate_id, proposal_step, timestamp}`（append-only、非状态源）。`verify` / `smoke` / `archive` 由 AI 宿主在 `--auto` 的 standing 授权下亲自调用；`git push` **无需任何 marker / guard 改动**——`plugin/bin/guard-check` 的安全白名单本就含 `^git push`、PreToolUse guard 从不拦截 `git push`，全自动下它是否执行纯由生成进 AGENTS.md / CLAUDE.md 的指令文本授权；`loop-exhausted` 门 `skippable:false` 时保持人类停顿。R2 安全闸（仍卡在未完成 overlay 节点则不放行）不变。

> **gate 范围（对照 `spec/flow/launched.yaml`）**：
> - **plan 出口 gate（`human`, `skippable:true`）→ 对应 `ready-to-delta`（gate_id `plan-exit`）**：auto 下放行（仅审计、不推进状态）。
> - **spec 出口 gate（`human`, `skippable:true`）→ 对应 `ready-to-merge`（gate_id `spec-exit`，由原 propose 出口改）**：auto 下放行。
> - **slice 出口 gate（`human`, `skippable:true`）→ 对应 `ready-to-implement`（gate_id `slice-exit`，批准 merge 后由 slice-planner 划定的 `[code]` 切片）**：auto 下放行（仅审计、不推进状态——切片划定后仍需宿主逐片实现）。
> - **deliver 入口 gate（`human`, `position:entry`, `skippable:true`）→ 对应 `ready-to-deploy`（gate_id `deliver-entry`）**：auto 下**放行**（部署目标可能是测试环境；放行依据为本次响应 `gate_auto_passed=true`，历史审计行不构成授权）。
> - **`gate:implement:loop-exhausted`（`skippable:false`，默认）**：达上限退出门，auto 下**仍卡住**（守住未收敛大功能；除非 overlay 显式覆盖 `exhausted_gate.skippable`）。这是任何模式都不放行的硬红线。
> - **`verify` / `smoke` / `archive` / `git push`**：均**无对应可跳 flow gate**，不经 skip-gate 机制；它们是代码已绿之后的「盖章 / 发布」红线步骤，由全自动 `--auto` 的 **standing run-scoped 授权**放行（`verify` / `smoke` / `archive` 由宿主自动调用，`git push` 由 guard 安全白名单本就放行、全自动下纯由指令文本授权）。半自动（无 `--auto`）下这 4 样仍逐一人工确认。

#### 验收条件
##### 正常：可跳 gate 在 auto 下放行并留痕
- **GIVEN** 活跃提案处于 `ready-to-delta`（plan 出口门）、`ready-to-merge`（spec 出口门）、`ready-to-implement`（slice 出口门）或 `ready-to-deploy`（deliver 入口门），均 `skippable:true`
- **WHEN** 用户执行 `openlogos next --auto`
- **THEN** CLI 视该 gate 为已通过、输出合并后的下一动作建议，并向 `GATE_AUTO_PASSED` JSONL 追加一行 `{gate_id, proposal_step, timestamp}`

##### 正常：plan 门 auto 放行仅审计不推进状态
- **GIVEN** 活跃提案处于 `ready-to-delta`
- **WHEN** 用户执行 `openlogos next --auto`
- **THEN** 追加 `{gate_id:"plan-exit", proposal_step:"ready-to-delta", timestamp}`；状态不因审计行前移，仅在首个 delta 产出后进入 `delta-writing`

##### 正常：slice 门 auto 放行仅审计不推进状态
- **GIVEN** 活跃提案处于 `ready-to-implement`（slice 出口门，`[code]` 切片已由 slice-planner 划定）
- **WHEN** 用户执行 `openlogos next --auto`
- **THEN** 追加 `{gate_id:"slice-exit", proposal_step:"ready-to-implement", timestamp}`；状态不因审计行前移，仅在首个 `[code]` 切片实现并使 implement code 节点推进后进入 `coding`

##### 正常：全自动 --auto 一路到底自动执行 verify / smoke / archive / git push
- **GIVEN** 活跃提案在 `--auto`（全自动 / 无人值守 = standing run-scoped 授权）下推进，且代码已通过测试（无 `loop-exhausted`）
- **WHEN** 流程依次到达 `verify`、`smoke`、`archive` 与 archive 后的 `git push`
- **THEN** AI 宿主在 standing 授权下自动调用 `openlogos verify` / `openlogos smoke` / `openlogos archive`，无需逐步人类授权；`git push` 由 PreToolUse guard 安全白名单本就放行、全自动下纯由指令文本授权（无需 marker / guard 改动）；每次可跳门放行向 `GATE_AUTO_PASSED` 追加审计行

##### 正常：半自动（无 --auto）维持逐门 / 逐红线人工确认
- **GIVEN** 用户执行不带 `--auto` 的命令链
- **WHEN** 流程到达任一可跳门或 `verify` / `smoke` / `archive` / `git push` 红线步骤
- **THEN** CLI 行为与未引入本能力时**完全一致**：每个人类确认点都要人工授权；`git push` 仍是人类确认点，约束来自指令文本（半自动下生成的指令文本不含 `--auto` 例外，宿主须等人类明确授权），guard 行为不变、不涉及任何 marker

##### 正常：loop-exhausted 不在全自动放行内（硬红线保留）
- **GIVEN** 活跃提案的 implement loop 达 `max_iters` 仍未收敛（`gate:implement:loop-exhausted`，默认 `skippable:false`）
- **WHEN** 用户执行 `openlogos next --auto`
- **THEN** CLI 仍保持停顿、不放行、不写 `GATE_AUTO_PASSED`（除非 overlay 显式 `exhausted_gate.skippable:true`）——绝不自动发布未通过测试的代码

##### 正常：重复 --auto 总是追加审计行
- **GIVEN** 同一可跳 gate 已被 `--auto` 放行并写过一行审计
- **WHEN** 用户再次对同一停顿点执行 `openlogos next --auto`
- **THEN** `GATE_AUTO_PASSED` JSONL **再追加一行**（不去重、不覆盖）；派生结论不受影响、可安全重跑

##### 正常：默认 next 忽略 GATE_AUTO_PASSED
- **GIVEN** 活跃提案目录已存在 `GATE_AUTO_PASSED` 审计文件，且提案仍处于某个可跳 gate
- **WHEN** 用户执行 `openlogos next`（无 `--auto`）
- **THEN** 输出与未引入 `--auto` 时一致，绝不因 `GATE_AUTO_PASSED` 存在而自动越过 gate

##### 正常：smoke 在全自动下自动运行、在半自动下维持人工授权
- **GIVEN** 活跃提案处于 `ready-to-smoke`（`smoke` 节点无对应可跳 flow gate）
- **WHEN** 用户在全自动 `--auto` 下推进 / 或在半自动（无 `--auto`）下推进
- **THEN** 全自动下 AI 宿主在 standing 授权下自动调用 `openlogos smoke`（不经 skip-gate、不写 `gate_id`）；半自动下输出与默认 `next` 一致（提示明确授权运行 `openlogos smoke`），不自动运行

### S25: overlay 驱动 status/next/watch 派生

- **触发条件**：用户在 `logos/flow/<lifecycle>.yaml` 用 overlay（`skip`/`add`/`modify`/`reorder`）裁剪/扩展内置研发流程后，
  希望 `status` / `next` / `watch` **按裁剪后的流程推进**，而不只是在 `flow show --resolved` 看到结果。
- **价值**：把「可编排」从「可查看」兑现到「可驱动」——是 `cmd:` 谓词（S26）及一切 overlay 自定义节点进入派生的前置。
- **范围边界（按 lifecycle）**：
  - **initial**：overlay 四操作（skip/modify/reorder/add）全部驱动 status/next/watch。
  - **launched**：仅 `add` / `modify` 生效；**builtin `skip` / `reorder` 本切片不生效**（launched 派生 marker 驱动、非 order 驱动），
    派生入口 fail loud（`FLOW_SCHEMA_INVALID`）。其中 `modify` 对**经 flow 读取的 marker 名**生效；
    `section_complete:*` 的 tag 仍由代码侧固定读取，本切片不承诺经 modify 覆盖。
  - overlay-added 节点经 node 级视图（`overlay_nodes` / `current_node`）承载；**无 overlay 时派生逐字节不变**（golden 零漂移）。
  - 不含 `cmd:` 谓词、loop 真迭代（属后续切片）。
- **验收要点**：overlay 四操作经 status/next（不止 flow show）按 lifecycle 边界生效；launched builtin skip/reorder 报错；
  无 overlay 项目 status/next/watch 与内置派生等价。

### S26: cmd: 谓词在 next 求值

- **触发条件**：用户给 overlay-add 节点写 `done_when: "cmd:npm test"`（或 `cmd:gh pr checks`），希望节点完成判定由命令退出码决定，把研发流程接到既有 CI/测试。
- **价值**：flow 节点首次具备「以外部命令为完成信号」的能力，为 M2 切片 2（loop→测试绿收敛）与「嵌入 CI/PR」打底。
- **范围边界（决策 A/B）**：`cmd:` **仅 overlay-add 节点**可用（builtin 经 modify 改 cmd: → 报错）；**禁止同节点 done_when 与 fail_when 均为 cmd:**。
- **执行语义**：**仅 `next` 执行命令**（shell 执行、cwd=项目根、两级可配超时 ≥1s、exit 0=done、非 0/超时=未 done、捕获 stdout/stderr 不外泄、信任委托宿主）；
  `status`/`watch` **不执行**、该节点显示 `pending`。求值**瞬态不持久化**（不写 marker，下次 next 重新求值）；**每次 next 至多执行 1 个 cmd**。
- **验收要点**：next 对 cmd 节点 exit 0→done 续推、非 0/超时→保持 active 并带结果字段；命令不存在=非 0（非 spawn 失败）、shell 起不来=`FLOW_CMD_SPAWN_FAILED`；status/watch 显示 pending 不执行；内置零 cmd→golden 零漂移。

### S27: flow loop 真迭代（code-verify 迭代到测试绿）
- **触发条件**：implement（code/verify）子流程以 loop 推进——`next` / `status` / `watch` 把它派生为「真迭代」（按「第 N/M 轮是否达成收敛、是否达上限升级人类确认点」推进），而非 verify 一次失败即停的退化环。
- **价值**：把一次性 gate（verify 失败即停）升级为现代 agentic loop（generate → verify → fix 迭代到收敛，actor-critic 结构）。严格 **A 被动派生**——OpenLogos 只派生「第几轮 / 是否收敛 / 是否升级 gate」并据此给措辞，**不自驱动跑测试**。
- **激活来源（change-flow-redesign 起）**：① overlay `set-loop`（`max_iters>1`）；② **builtin `launched.yaml` 的 `implement` 默认 `max_iters:30` + `until:code_slices_green`，即默认激活切片循环**（详见 S31）。其它 builtin（`initial.yaml` implement）保持 `max_iters:1`。`until` 枚举为 `tests_green | code_slices_green`。
- **迭代计数来源**：loop 激活时，`openlogos verify` 在算出 gate 结果后追加一行 `LOOP_ITERS` 账本（`{iter, node:"verify", result, module, timestamp}`，append-only）；`iteration` = 该账本按当前 module 过滤后的行数，`converged` 按 `until` 判定，`escalated` = `iteration >= max_iters && !converged`。
- **范围边界**：
  - `until: tests_green` → `converged` = 末行 `result == "pass"`；`until: code_slices_green` → `converged` = `section_complete:code ∧ tests_green`（见 S31）。
  - **达上限升级 = loop 退出 human gate**：`escalated` 时派生为 `gate:implement:loop-exhausted`，`skippable` 默认 `false`、可经 overlay `set-loop` 的 `exhausted_gate.skippable` 覆盖（S29）。
  - **达上限不新增 `proposal_step` 枚举**：launched loop 未收敛时 `proposal_step` 仍为既有值；「是否达上限」只由 `loop_state.escalated` + `next --auto` 的 `gate_id`/`skippable` 表达。
  - **initial 多模块** 即便写了 `max_iters > 1` 也**不激活**（verify 项目级单次、无法归属到某模块的 loop）。
- **验收要点**：
  - 未收敛且未达上限：`next` 输出「loop 第 `iteration`/`max_iters` 轮未达成 → 修复后重跑 `openlogos verify`（继续迭代）」，当前钉在 implement 内 verify、不推进。
  - 达上限：`escalated:true`，`next` 升级人类确认点，`next --auto` 默认仍阻塞（除非 overlay 覆盖 `exhausted_gate.skippable`）。
  - 收敛出环：续推到下一节点。
  - **未收敛不得推进**：loop 激活且 `!converged` 时，verify/implement 视为未完成，所有判定入口由 `loop_state.converged` 覆盖。
  - **status / watch 只读展示** `loop_state`，不执行测试、不写账本、不推进。

### S28: next 暴露 next_node 编排提示

- **触发条件**：宿主（RunLogos 面板 / CI / 编排器）希望 `openlogos next` 不仅给出散文动作建议，还能把「本次最终建议处理的那个 flow 节点」的编排提示（用哪个 skill、派哪个 working/review agent、要不要跑 pre/post script）当作**机器可读字段**直接消费，从而真正照「乐谱」编排，而不必回去读 `CLAUDE.md` 的 Phase→skill 散文映射。
- **价值**：把「判定逻辑从 CLAUDE.md 散文搬进声明式模型」与「next 吐出下一节点 + 用哪个 skill」兑现到机器字段——OpenLogos 当「乐谱 + 指挥」，宿主据声明真正派发 skill/agent、决定是否执行 script。严格 **A 被动派生**——OpenLogos 只声明、不解释、不校验、不驱动、不执行；如何映射到真实 agent、是否执行 script 由宿主权限模式决定（与既有信任边界一致）。
- **优先级**：P1
- **范围边界**：
  - **仅 `next` 暴露 `next_node`**；`status` / `watch` 本切片不动（守其 golden，是否镜像留后续切片）。
  - `next_node` = 取自 **resolved flow（含 overlay）** 的「本次 `next` 响应**最终建议处理的真实 flow 节点**」的 hints，**默认 = 当前前沿节点**；R3/R4/R5/R7 是对该默认的例外（见验收要点）。
  - 字段为不透明标签：`id`/`name`/`subflow_id` 为 `string`；`skill`/`working_agent`/`review_agent`/`pre_script`/`post_script` 为 `string | null`（固定存在、用 `null` 表示无绑定，如 verify/deploy/smoke 的 `skill` 为 `null`）。挂载与 `current_node`/`loop_state` 同构（有 `modules[]`→`modules[].next_node`，legacy→顶层）；无当前真实节点时省略 `next_node`。
  - 本切片**有意**为 `next` 新增输出字段并**重新 baseline** golden 快照——强约束唯一漂移就是 `next_node`，无其它字段回归。
- **验收要点**：
  - **builtin 当前节点输出 hints**：next 取最终建议处理节点（initial 经 `current_phase`→node、launched 经 `proposal_step`→node、overlay-add 经 `current_node`），并从 resolved flow 透出 `next_node` 的 `id`/`name`/`subflow_id`/`skill`/`working_agent`/`review_agent`/`pre_script`/`post_script`。
  - **overlay modify 重绑 agent 如实反映**：overlay `modify code set:{review_agent: my-reviewer}` 后，`next_node.review_agent == "my-reviewer"`（overlay 重绑 agent 是关键价值）；overlay-add 节点输出其自身 hints。
  - **【R3】与 cmd 瞬态求值的关系**：`next_node` 指向本次响应最终建议处理的节点——cmd done(exit 0)续推→指向续推后落到的节点（**不**指向已 done 的 cmd 节点）；cmd 失败/超时→指向该 cmd 节点（需重跑）；budget=1 遇第二个 cmd→指向第二个 pending cmd 节点。
  - **【R4】与 `--auto` auto-pass 的关系**：`gate_auto_passed === true`（gate 已自动放行）→**省略 `next_node`**（放行后宿主应走 gate 的 command，待放行落地后重新 next 派生）；非放行的 `--auto` 与无 `--auto` 时按前沿正常输出。
  - **【R7】与 loop 阻塞态的关系**：loop 阻塞、未达上限（继续迭代）→`next_node` = loop 工作节点（对齐 action「修代码」而非「跑 verify」）：overlay-add `current_node` 仍优先；否则取 resolved flow 中 `id == "code"` 且未 `skipped` 的节点（兼容 reorder）；`code` 缺失/被 overlay skip→**省略**（仅 initial 等合法 resolved flow；launched builtin skip 在 S25 派生入口已 `FLOW_SCHEMA_INVALID`，走不到此省略）。loop 达上限（`escalated` → human gate）→**省略**（同 R4，人类确认点无可派发节点）。与 `loop_state` 并存互补。
  - **【R5】缺省规则**：`next_node` 仅当当前建议指向一个真实 flow 节点时输出；命令级建议一律省略——`all_done`、launched 或 adopted 无 active proposal（journal 恢复门通过后的 `required`、安全 `partial`、`seeded` 均建议 `openlogos change <slug>`）、`openlogos launch` 等命令级提示、`--auto` gate 已放行；三态共用 direct-change 分支，不存在 `add-baseline-docs` fixture。
  - **范围与 golden**：`status` / `watch` 输出不变；`next` 对有当前节点的项目新增 `next_node`，在干净基线上重新 baseline 并逐项复核 diff，确认唯一变化是新增 `next_node`，无其它字段漂移。

### S29: M2 预留收尾（loop 退出 gate 可覆盖 / fan-out 覆盖阈值 / loop 内 fan-out 整组收敛）

- **触发条件**：M2 编排能力已基本成型，用户需要在 overlay 中一次性收掉三个轻量子能力：（A）在受控无人值守下，让 loop 达上限仍未收敛时也能放行；（B）让 fan-out 节点按「覆盖率达阈值」而非「100% 全覆盖」判定 done；（C）当 loop 子流程内含 fan-out 节点时，明确其收敛语义。
- **用户价值**：把 M2 留下的三个语义缺口一次性补齐——loop 退出 gate 的 `skippable` 可被 overlay 覆盖以支持高危无人值守、fan-out 支持覆盖率阈值以适配增量交付、loop 内 fan-out 收敛语义定死为「整组收敛」消除歧义；三项全部 opt-in，对内置模板零侵入。
- **优先级**：P1
- **范围边界**：
  - 三项子能力（A/B/C）全部 **opt-in**：仅当 overlay 显式声明对应字段时生效；builtin `initial.yaml` / `launched.yaml` 模板**零变更** → status/next/watch/flow show 的 golden 快照逐字节不变。
  - **A·loop 退出 gate 的 `skippable` 可 overlay 覆盖**：overlay `set-loop` 的 `set` 白名单在 `max_iters` / `until` 之外新增 `exhausted_gate:{skippable:boolean}`（默认 `false`）；`loop_state` 新增派生字段 `exhausted_skippable`。这是**高危 opt-in**（无人值守放行未通过测试的代码），必须由用户显式声明；OpenLogos **只声明、不执行**——是否真正放行、由谁授权，仍由宿主权限模式决定（严格 A 被动派生，与既有信任边界一致）。
  - **B·fan-out 聚合阈值 `coverage_threshold`**：fan-out 节点新增可选字段 `coverage_threshold`（float，取值 `0 < x <= 1`），**仅对 `done_when: all_present` 的 fan-out 节点有效**；缺省（不写）等价于既有 `all_present` 语义（阈值 1.0，要求 100% 覆盖）。
  - **C·loop 内 fan-out 收敛语义 = 整组收敛**：loop（implement）内含 fan-out 时采用「整组收敛」语义——收敛裁判仍为测试绿（`until: tests_green`），fan-out 节点本身按各自的 `all_present` / `coverage_threshold` 独立完成；**不引入 per-instance（单实例）迭代**、不新增任何字段。
- **主路径**：用户在 `logos/flow/<lifecycle>.yaml` 的 overlay 中按需声明 `exhausted_gate.skippable` 与/或 fan-out 的 `coverage_threshold`；CLI 在解析 overlay 时对新增字段做 schema 校验，并在 `next` / `status` / `watch` 的派生中按上述语义生效（A 影响 `next --auto` 在 escalated 时是否放行、B 影响 fan-out 节点 done 判定、C 固定 loop 内 fan-out 的收敛裁判）。

#### 验收条件
##### 正常：A·overlay 声明 exhausted_gate.skippable 后 next --auto 在 escalated 时放行
- **GIVEN** overlay `set-loop` 写入 `exhausted_gate:{skippable:true}`，loop 已达上限（`escalated`）且仍未收敛
- **WHEN** 用户执行 `openlogos next --auto`
- **THEN** CLI 自动放行未收敛代码：派生 gate `skippable:true`、`gate_auto_passed:true`，向活跃提案目录 `GATE_AUTO_PASSED` 追加一行，并输出 proceed 下一动作建议

##### 正常：A·默认（不写 exhausted_gate）仍固定阻塞
- **GIVEN** overlay 未声明 `exhausted_gate.skippable`（默认 `false`），loop 已达上限（`escalated`）
- **WHEN** 用户执行 `openlogos next --auto`
- **THEN** CLI 照常阻塞、不 auto-pass、不写 `GATE_AUTO_PASSED`（与 S27 行为一致）

##### 异常：A·set 出现非法 key 或 skippable 非布尔
- **GIVEN** overlay `set-loop` 的 `set` 出现非白名单 key，或 `exhausted_gate.skippable` 取值非布尔
- **WHEN** 用户执行 `openlogos flow show --resolved` 或触发派生入口
- **THEN** 输出 `FLOW_SCHEMA_INVALID` 错误并退出，不静默保留、不进 resolved flow

##### 正常：A·未写 exhausted_gate 时 loop_state 省略 exhausted_skippable（保真零漂移）
- **GIVEN** 项目 loop 已激活（`max_iters>1`）但**未经 overlay 声明 `exhausted_gate`**
- **WHEN** 派生 `loop_state`
- **THEN** `loop_state` **不含 `exhausted_skippable` 键**（消费方按 `false` 处理），既有 S27 激活-loop 的 `loop_state` JSON 逐字节不变；builtin/未激活 loop 则整个 `loop_state` 省略

##### 正常：B·coverage_threshold 达阈值即判 fan-out done
- **GIVEN** fan-out 节点（`done_when: all_present`）写入 `coverage_threshold:0.9`，且 `covered/total >= 0.9`
- **WHEN** 用户执行 `openlogos status` / `openlogos next` / `openlogos watch`
- **THEN** 该 fan-out 节点判定为 done；其中 `total == 0` 维持现状（视为未 done）

##### 正常：B·缺省 coverage_threshold 等价 all_present
- **GIVEN** fan-out 节点未写 `coverage_threshold`
- **WHEN** 用户触发派生
- **THEN** 该节点按既有 `all_present`（阈值 1.0，100% 覆盖）语义判定 done，与未引入本字段时一致

##### 异常：B·非法 coverage_threshold（取值非法 或 挂载非法）
- **GIVEN** `coverage_threshold` 取值非 float / 不在 `0 < x <= 1` 区间，**或** 被设在非 `done_when: all_present`、无 `for_each`（非 fan-out）的节点上
- **WHEN** 用户执行 `openlogos flow show --resolved` 或触发派生入口
- **THEN** 输出 `FLOW_SCHEMA_INVALID` 错误并退出（fail loud，不静默忽略、不告警）

##### 正常：C·loop 内 fan-out 按整组收敛
- **GIVEN** loop（implement）子流程内含 fan-out 节点
- **WHEN** 用户触发派生与迭代推进
- **THEN** 收敛裁判为测试绿（`until: tests_green`），fan-out 节点按各自 `all_present` / `coverage_threshold` 独立完成；不做单实例（per-instance）迭代、不新增字段

##### 正常：golden 零漂移
- **GIVEN** A/B/C 三项均为 opt-in 且 builtin 模板未改动（无 overlay 声明对应字段）
- **WHEN** 用户执行 `openlogos status` / `openlogos next` / `openlogos watch` / `openlogos flow show`
- **THEN** 输出逐字节不变，与引入 S29 之前的 golden 快照完全一致

### S30: cmd: 谓词放开到 launched verify/deploy/smoke gate（接外部门禁/CI）

- **触发条件**：项目已 launched，用户希望把 verify / deploy / smoke 三个门禁接到既有 CI / PR 检查或自定义校验脚本上——用 overlay `modify` 把这些 gate 的完成/失败判定从 OpenLogos 内部 marker 改为「外部命令退出码」（`cmd:<command>`），从而把研发流程嵌入既有 CI/PR。
- **用户价值**：把 `cmd:` 谓词从「仅 overlay-add 节点」放开到 launched 的 `verify` / `deploy` / `smoke` 三个真正适合「接外部门禁」的 gate，使门禁可由 `gh pr checks`、部署校验脚本等外部命令的退出码驱动；语义为 live 重评、瞬态不写 marker，状态机不被破坏，且对内置模板零侵入（无 overlay 项目逐字节不变）。
- **优先级**：P1
- **范围边界**：
  - **A·仅放开三个 launched gate（精确 `(节点, 字段)` 白名单）**：overlay `modify` 可把 `verify.done_when` / `verify.fail_when` / `smoke.done_when` / `smoke.fail_when` / `deploy.done_when` 改为 `cmd:<command>`。其它任意 `(节点, 字段)` 改 `cmd:` → `FLOW_SCHEMA_INVALID`。特别地：`deploy.fail_when` 改 `cmd:` → `FLOW_SCHEMA_INVALID`（deploy builtin 无 `fail_when`，本切片不为其引入 `fail_when:cmd`）；initial 全部节点与 launched 的 `write-proposal` / `write-delta` / `generate-merge-prompt` / `apply-merge` / `code` / `archive` 等内部状态节点改 `done_when` / `fail_when` 到 `cmd:` → `FLOW_SCHEMA_INVALID`（它们承载 OpenLogos 内部状态，cmd: 无意义）。
  - **决策 B·禁止同节点双 cmd:**：沿用 S26 决策 B，同一 gate 节点 `done_when` 与 `fail_when` 不得均为 `cmd:` → `FLOW_SCHEMA_INVALID`（仅 verify / smoke 适用）；混合（一 cmd 一 marker）按字段独立求值。空命令（`cmd:` 后无内容）→ `FLOW_SCHEMA_INVALID`。
  - **per-field 独立求值 + frontier（B3）**：一个 gate 节点的 `done_when` / `fail_when` 各自按谓词类型独立判定，`fail_when` 优先于 `done_when` 不变。非 cmd 字段（marker: 等）先解析（`fail` 命中 → failed；否则 `done` 命中 → done），status/watch/next 一致、与今天逐字节相同；仅当节点未被非 cmd 字段解析、且尚有未求值的 cmd 字段时，才在 status/watch 判 `pending`（cmd 字段在 status/watch 视为 unknown、不执行）。`next` 仅对前沿（pending）节点求值其 cmd 字段——已被非 cmd 字段解析为 done/failed 的节点非前沿，next 不为其跑命令。
  - **next 求值（live 重评、不写 marker）**：`next` 求值 cmd 字段（budget=1，与 S26 overlay-add cmd 共享预算，按 flow 顺序先到先求值）——`done_when:cmd` exit 0 → 本次过门推进（瞬态）；`fail_when:cmd` exit 0 → 本次瞬态 failed（非推进，verify→`verify-failed` / smoke→`smoke-failed`）；非 0 / 超时 → 停在门前（不崩溃）。`next` 对 cmd 字段求值不写任何 marker（cmd 字段瞬态、每次重评）；现有 `openlogos verify` / `deploy-done` / `smoke` 命令的 marker 写入行为完全不变（仍照常写各自 marker，只在仍为 marker: 谓词的字段上参与判定）。
  - **F·与 loop 正交**：禁止「激活 loop（implement 的 `set-loop max_iters>1`）+ `verify` 的 `done_when` 或 `fail_when` 任一为 `cmd:`」并存 → `FLOW_SCHEMA_INVALID`（resolved 校验时即报）。`deploy` / `smoke` 在 deliver 子流程、无 loop，无此冲突。
  - cmd 执行语义整体复用 S26（shell 执行、cwd=项目根、两级可配超时、exit 0=命中、命令输出不进契约、信任边界委托宿主）。
- **主路径**：用户在 `logos/flow/<lifecycle>.yaml` 的 overlay 中用 `modify` 把 verify / deploy / smoke 的对应字段改为 `cmd:<command>`；CLI 解析 overlay 时按精确 `(节点, 字段)` 白名单 + 决策 B + loop 正交做 schema 校验（非法即 `FLOW_SCHEMA_INVALID`）；检测层（`extractLaunchedMarkers` / `detectProposalStepViaFlow`）改为 cmd-aware——对 cmd gate 不抽 marker 名而标记为 cmd gate；`status` / `watch` 不执行 cmd、按 frontier 把未解析的 cmd gate 显示为 `pending`（停门前）并输出机器契约 `cmd_gate`；`next` 仅对前沿 cmd gate 求值（budget=1）并据退出码合成本次瞬态门后态，不写 marker。

#### 验收条件
##### 正常：overlay modify 把 launched verify/deploy/smoke 改 cmd: 合法生效
- **GIVEN** 项目已 launched，overlay `modify` 把 `verify.done_when`（或 `verify.fail_when` / `smoke.done_when` / `smoke.fail_when` / `deploy.done_when`）改为 `cmd:<command>`
- **WHEN** 用户执行 `openlogos flow show --resolved`
- **THEN** resolved flow 中该 gate 字段为 cmd gate，不报 `FLOW_SCHEMA_INVALID`；检测层对该字段不抽 marker 名、标记为 cmd gate

##### 异常：非白名单 (节点,字段) 改 cmd: 报错
- **GIVEN** overlay `modify` 把 `deploy.fail_when`、其它 builtin 字段（initial 全部 / launched 的 `write-proposal`/`write-delta`/`generate-merge-prompt`/`apply-merge`/`code`/`archive` 的 `done_when`/`fail_when`）改为 `cmd:`
- **WHEN** 用户执行 `openlogos flow show --resolved` 或触发派生入口
- **THEN** 输出 `FLOW_SCHEMA_INVALID` 错误并退出，不静默保留、不进 resolved flow

##### 异常：同节点双 cmd: 或空命令报错
- **GIVEN** overlay 把同一 gate 节点（verify/smoke）的 `done_when` 与 `fail_when` 均改为 `cmd:`，或某 cmd 字段命令为空（`cmd:` 后无内容）
- **WHEN** 用户执行 `openlogos flow show --resolved` 或触发派生入口
- **THEN** 输出 `FLOW_SCHEMA_INVALID` 错误并退出

##### 异常：激活 loop 与 verify cmd gate 并存报错
- **GIVEN** overlay 同时声明 `implement` 的 `set-loop max_iters>1`（激活 loop）与 `verify` 的 `done_when` 或 `fail_when` 任一为 `cmd:`
- **WHEN** 用户执行 `openlogos flow show --resolved` 或触发派生入口
- **THEN** 输出 `FLOW_SCHEMA_INVALID` 错误并退出（fail loud 隔离，本切片不放开 loop+cmd 并存）

##### 正常：status/watch 不执行 cmd、cmd gate 显示停门前
- **GIVEN** launched 项目某前沿 gate（verify/deploy/smoke）的 cmd 字段未被非 cmd 字段解析
- **WHEN** 用户执行 `openlogos status` 或 `openlogos watch`
- **THEN** CLI 不执行 cmd，该 gate 判为 `pending`、`proposal_step` 停在门前（verify→`ready-to-verify` / deploy→`ready-to-deploy` / smoke→`ready-to-smoke`），并输出 `cmd_gate`（`node_id`/`field`/`command`/`timeout_seconds`）；不写任何 marker

##### 正常：per-field 混合按字段独立求值（fail 优先、非 cmd 字段先解析）
- **GIVEN** 某 gate `done_when: cmd:<检查>` 且 `fail_when: marker:VERIFY_FAIL`（混合）
- **WHEN** `VERIFY_FAIL` 存在时用户触发派生
- **THEN** 节点判为 `verify-failed`（非 cmd 的 `fail_when` 命中、优先于 done）；`VERIFY_FAIL` 不存在时 status `pending`、next 按 `done_when:cmd` 退出码推进

##### 正常：非 cmd 字段已解析的节点 next 不再求值其 cmd 字段（frontier）
- **GIVEN** 某 gate `done_when: marker:VERIFY_PASS` 且 `fail_when: cmd:<检查>`，且 `VERIFY_PASS` 已存在
- **WHEN** 用户执行 `openlogos next`
- **THEN** 该节点已被非 cmd 字段解析为 done、非前沿，next 不求值其 `fail_when:cmd`（不为已 done 节点跑命令）；`VERIFY_PASS` 不存在时该节点为前沿，next 求值 `fail_when:cmd`

##### 正常：next 中 done_when:cmd exit 0 推进过门（瞬态、不写 marker）
- **GIVEN** 某前沿 gate（如 deploy）`done_when: cmd:<命令>`，且该命令退出码为 0
- **WHEN** 用户执行 `openlogos next`
- **THEN** 本次响应该 gate 视为 done、`proposal_step` 推进过门（仅本次 envelope 的瞬态合成态）；不写 marker → 下一次 `openlogos status` 回到门前（如 `ready-to-deploy`），这是有意的 next/status 不一致

##### 正常：next 中 fail_when:cmd exit 0 为瞬态失败（非推进）
- **GIVEN** 某前沿 gate（verify/smoke）`fail_when: cmd:<检查>`，且该命令退出码为 0
- **WHEN** 用户执行 `openlogos next`
- **THEN** 本次响应该 gate 视为 failed、`proposal_step` = `verify-failed` / `smoke-failed`（瞬态失败态、非推进）；不写 marker；deploy 无 `fail_when:cmd`

##### 正常：next 中 cmd 非 0/超时停门前
- **GIVEN** 某前沿 gate 的 `done_when: cmd:<命令>` 退出码非 0 或超时
- **WHEN** 用户执行 `openlogos next`
- **THEN** CLI 不崩溃、该 gate 未命中，`proposal_step` 停在门前；不写 marker，可安全重跑

##### 正常：机器契约 cmd_gate 承载 builtin gate
- **GIVEN** 当前前沿是 verify/deploy/smoke 且其 cmd 字段仍 pending（`status`/`watch` 恒未求值；`next` 中 cmd 非 0/超时/未命中，**或因 budget=1 被前序 cmd 耗尽而未求值**）
- **WHEN** 用户执行 `openlogos status` / `openlogos watch` / `openlogos next --format json`
- **THEN** 输出 `cmd_gate = { node_id, field, command, timeout_seconds }`：有 `modules[]` 时挂 `modules[].cmd_gate`（与 `active_change` 平级、**顶层不输出**）、legacy 无 `modules[]` 才回退顶层 `cmd_gate`；仅存在 cmd gate（overlay modify）时出现，否则整字段省略

##### 正常：golden 零漂移（builtin 仍 marker:，无 overlay 逐字节不变）
- **GIVEN** 三个 launched gate 仍为 builtin 的 `marker:` 谓词（无 overlay modify 到 cmd:）
- **WHEN** 用户执行 `openlogos status` / `openlogos next` / `openlogos watch` / `openlogos flow show`
- **THEN** 输出逐字节不变，与引入 S30 之前的 golden 快照完全一致（不输出 `cmd_gate`、`markerName` / `detectProposalStepViaFlow` 对 marker: 路径行为不变）

### S31: 代码切片循环（implement 默认逐片实现到全部切片完成且测试绿）
- **触发条件**：一个大功能在 implement 阶段无法一次写完，需要逐片实现、无人值守自愈，直到全部 `[code]` 切片完成且测试绿；当单个切片内部需要拆成可验收子项时，允许在父切片下使用缩进 checkbox 表达子任务。
- **用户价值**：一个提案设计一次、切片实现多次；implement loop 逐片闭环 code→verify，靠客观信号（父切片与切片子任务全部勾选 + 测试绿）保质量，靠 `next --auto` 保无人值守。缩进子任务让宿主与 Agent 能在同一个父切片内追踪 bridge、adapter、panel、UT/ST/reporter 等细项，不再被误计为新的顶层切片。
- **优先级**：P1
- **主路径**：内置 launched `implement` 默认激活切片循环（`until: code_slices_green`、`max_iters:30`）。切片清单 = `tasks.md` `[code]` section 的顶层切片 checkbox；缩进 checkbox 是其所属父切片的子任务，只参与该父切片完成判定，不参与 `slice_state.total/done/remaining` 的顶层切片计数。`next` 选第一个未完成切片为当前工作项、`next_node` 钉在 `code` 并带 `slice` 子提示；若当前切片存在缩进子任务 checkbox，同步带 `slice_children` 子提示。`verify` 跑全量回归、追加 `LOOP_ITERS`（可带 `slice`）；全部父切片与所有子任务勾选且末轮测试绿才出环；达 `max_iters` 仍未达成升级 `gate:implement:loop-exhausted`（`skippable:false`）。

#### 验收条件
##### 正常：逐片推进的当前切片提示
- **GIVEN** launched 提案处于 implement，`[code]` 有未完成切片，loop 未收敛、未达上限
- **WHEN** 用户执行 `openlogos next`
- **THEN** `next_node` 指向 `code` 节点并带 `slice` 子提示（第一个未完成顶层 `[code]` 切片标题）；`slice_state` 输出 `{total, done, current, remaining}`。若当前切片下存在缩进子任务 checkbox，`slice_state.current_children` / `slice_state.current_unchecked_children` 与 `next_node.slice_children` 必须包含这些子任务及其勾选状态。

##### 正常：缩进子任务不参与顶层切片计数
- **GIVEN** `[code]` 中存在 2 个顶层切片，每个切片下各有若干缩进 checkbox 子任务
- **WHEN** 用户执行 `openlogos status` 或 `openlogos next --format json`
- **THEN** `slice_state.total == 2`，缩进子任务不得增加顶层切片总数；`remaining` 只按父切片完成状态计算。

##### 正常：全部切片完成且测试绿才出环（FAIL-safe）
- **GIVEN** loop 激活、`until: code_slices_green`
- **WHEN** 派生判定 implement 是否完成
- **THEN** 仅当 `section_complete:code`（所有顶层切片 checkbox 已勾选，且每个父切片下的缩进子任务 checkbox 全部勾选）**且** 末轮测试绿时 `converged=true` 出环；任一不满足则 `converged=false`、不得推进到 deliver/close。

##### 异常：父切片已勾选但子任务未全勾
- **GIVEN** 当前父切片 checkbox 已勾选，但该切片下仍有未勾选缩进子任务 checkbox
- **WHEN** 派生 `slice_state` 或 `code_slices_green`
- **THEN** 该父切片不得计入 `done`，`current` 仍指向该父切片，`current_unchecked_children` 列出未完成子任务，`code_slices_green` 不得收敛。

##### 正常：空 [code] 退化为 tests_green
- **GIVEN** 提案无 `[code]` section 或切片数为 0
- **WHEN** loop 激活（launched 默认）
- **THEN** `code_slices_green` 退化为 `tests_green`（仅末轮绿即收敛），不因无切片把小提案卡死。

##### 正常：达上限升级退出门
- **GIVEN** loop 迭代达 `max_iters` 仍未全部切片绿
- **WHEN** 用户执行 `openlogos next` / `next --auto`
- **THEN** 升级 `gate:implement:loop-exhausted`（`skippable:false`）；`next --auto` 默认仍阻塞、不放行未完成的大功能。

##### 正常：切片提示为"建哪片"非"修哪片"
- **GIVEN** 后做切片打断先做切片、全量 verify 飘红
- **WHEN** 用户执行 `openlogos next`
- **THEN** `slice` 提示仍指向第一个未完成切片（待建或待补子任务）；具体修哪里由全量 verify 失败输出决定、归宿主判（A 被动派生，引擎不代判）。

##### 异常：initial 多模块不支持
- **触发条件**：initial 多模块项目。
- **期望响应**：切片循环不激活（verify 项目级单次、无法归属切片），派生退化为旧行为、不输出 `slice_state`。

### S32: 切片规划环节（merge 后由 slice-planner 划分 [code] 切片）
- **触发条件**：一次含代码产出的变更已 merge（规格 delta 与测试用例已合并、真实 `UT/ST` ID 已定），需要把已合并规格拆成良构 `[code]` 切片，再进入 implement 切片循环。
- **用户价值**：把"切几片、每片做什么"从 plan 段（merge 之前、对未合并草案 + 占位测试 ID 猜切）剥离为 merge 之后的**独立环节**，对**真实规格 + 真实测试 ID**只决定一次；通过六维打分 + 垂直/横向判别器 + 删后续证伪门，杜绝把施工顺序（地基→逻辑→helper→UI）当成切片导致的循环死锁。
- **优先级**：P1
- **主路径**：merge 完成（`SPEC_MERGED` 在场、相关 `logos/resources/prd/` 与 `logos/resources/test/*-test-cases.md` 已合并）后，提案进入 `ready-to-implement` 驻留态；launched flow 的 `slice` 子流程 `plan-slices` 节点由 `slice-planner` 执行——读已合并规格 + 真实 `UT/ST` ID → 六维打分判定是否大任务 → 垂直/横向判别器选切片轴 → 删后续证伪门逐片证伪并写出逐片结论 → 把良构切片写入 `tasks.md` 的 `[code]` section（每条标注真实 `UT-Sxx-..`/`ST-Sxx-..`）→ 停在 `slice-exit` 门（`skippable:true`，`--auto` 可放行）待人类批准；批准后进入 `coding`，由 `code-implementor` 逐片消费、不再重新分批。`slice` 子流程带 `when: code_required`：纯文档提案（无 `[code]` 产出）整段跳过，直接从 merge 续推。

#### 验收条件
##### 正常：merge 后对真实规格与测试 ID 划分良构切片
- **GIVEN** 活跃提案已 merge（`SPEC_MERGED` 在场），规格与测试用例已合并、真实 `UT/ST` ID 已定
- **WHEN** 用户在 `ready-to-implement` 驻留态下按 `slice-planner` 规划切片
- **THEN** `tasks.md` 的 `[code]` section 写入一组垂直、自闭环、无前向依赖的切片，每条标注其覆盖的真实 `UT-Sxx-..`/`ST-Sxx-..`（不再使用占位 ID）

##### 正常：删后续证伪门强制写出逐片结论
- **GIVEN** slice-planner 已拟出 N 片候选
- **WHEN** 逐片自问 (a) 删掉后续片只做该片能否过全量 `openlogos verify`、(b) 该片是否产出一条端到端可观察能力
- **THEN** 任一答"否"的切片向前合并进依赖它的那一片；并把本轮逐片自问的结论（哪几片合并、为何合并）写进 `[code]` section 开头作为决策留痕

##### 正常：横向红旗推倒重切
- **GIVEN** 候选切片命名落在层 / 文件 / 工种（地基 / 读写 / helper / config 接入 / schema / UI 展示单独成片 / 单独写测试 / 单独补 reporter / 单独重拍 golden）
- **WHEN** 垂直/横向判别器命中横向红旗
- **THEN** 该组切片判为横切、推倒重切，改按端到端能力线 / 场景 / 独立子模块完整闭环切分

##### 正常：大任务原子不可拆时走逃生口单片
- **GIVEN** 六维打分 ≥8（大任务）但任何垂直切法都过不了删后续证伪门（能力原子、各部分互相咬死）
- **WHEN** slice-planner 应用逃生口
- **THEN** 保留 1 条切片，并写明"评分达大任务，但 <原因> 不可安全垂直拆分，故单片"，作为合规结果而非偷懒

##### 正常：slice-exit 门待批准与 --auto 放行
- **GIVEN** `[code]` 切片已划定，提案停在 `ready-to-implement`（`slice-exit` 门，`skippable:true`）
- **WHEN** 人类批准（或 `openlogos next --auto` 放行）
- **THEN** 默认/手动模式停下等人确认；`--auto` 视门通过、向 `GATE_AUTO_PASSED` 追加 `{gate_id:"slice-exit", proposal_step:"ready-to-implement", timestamp}`，随后进入 `coding`

##### 正常：纯文档提案跳过 slice 子流程
- **GIVEN** 提案无 `[code]` 产出（纯 docs/delta 提案，`when: code_required` 为假）
- **WHEN** 提案 merge 完成
- **THEN** `slice` 子流程整段跳过，不进入 `ready-to-implement`，直接续推到 implement（切片循环对空 `[code]` 退化为 `tests_green`）

##### 异常：测试 ID 未定时拒绝切片
- **GIVEN** 规格或测试用例尚未合并（真实 `UT/ST` ID 未定）
- **WHEN** 用户尝试在 merge 完成前用占位 ID 划分切片
- **THEN** slice-planner 拒绝切片，提示先完成 merge——切片必须对真实规格 + 真实测试 ID 进行，而非对未合并草案猜切

### S33: 存量项目逆向建种子基线

- **触发条件**：用户显式要求预扫全库/建立现状 seed，或宿主明确选择 eager seed 作为后续证据定位加速器；`baseline_seed_state: required|partial` 本身不得自动触发派发。
- **用户价值**：需要全局扫描加速时，用户可获得一份**种子基线**（现状快照，只含可从代码忠实验证的事实：模块图、入口、依赖、**场景候选清单**），带 provenance 标记且明确 `verified: false`；完全跳过本场景也能由 S39 在每次 change 中按触达范围形成正式规格闭包。
- **优先级**：P1
- **主路径**：用户或宿主显式选择 eager seed → AI 会话/driver 派发 `brownfield-adopter` skill 扫描代码库 → 逐产物写入含具名章节 `## 逆向基线来源` 与 `candidates[]`（`verified: false`、provenance 派生 `reverse-engineered`）的种子基线 → 经 `openlogos baseline-seed`（`begin` → 写 run staging → `commit`）由 CLI 原子提交并计算 `baseline_seed_state`。完成后产物仅作为 S39 的可选证据索引，不能替代需求、时序、API/DB 或测试规格，也不能改变默认 next 的 change 主动作。

#### 验收条件
##### 正常：显式选择后逆向产出种子基线（producer=AI driver，非 CLI）
- **GIVEN** 模块 `bootstrap: adopted`，且用户/宿主明确选择 eager seed
- **WHEN** AI 会话/driver 派发 `brownfield-adopter`
- **THEN** 在 run 私有 staging 中产出只含可验证事实的种子基线（system-map + 场景候选清单）；每份产物含具名章节 `## 逆向基线来源` 与 `candidates[]`（每候选 `verified: false`、provenance 派生 `reverse-engineered`）；**不写 PRD**；产物经 `openlogos baseline-seed commit` 原子提交，由 CLI 依 manifest 计算 `baseline_seed_state`
- **且** `openlogos adopt`（CLI 本身）绝不启动 AI、不产出逆向内容、不声称基线已建立，driver 也不得只因状态为 `required|partial` 自动派发

##### 正常：能力缺失时不伪造且不阻断 change
- **GIVEN** CLI-only / `--ai-tool other` / 非交互 CI / AI 能力缺失
- **WHEN** adopt 完成，或用户尝试显式 seed 但无法派发逆向扫描
- **THEN** 不创建任何伪造 seed；兼容状态可保持 `required`/`partial`，同时明确仍可直接执行 `openlogos change <slug>`。不得把 seed 能力缺失转化为 change、plan、delta 或 merge 前置失败

##### 正常：覆盖率 tombstone 分母不虚增
- **GIVEN** 一组 `verified: false` 的逆向候选（种子基线现状）
- **WHEN** 重扫删除/合并候选或读取覆盖率
- **THEN** 覆盖率**只读已合并主文档**；覆盖率分母采 tombstone 法（存活候选 ∪ 未经确认的 tombstone），删除/合并候选转 tombstone 仍留分母，百分比不因删除上升

##### 异常：存量 provenance 保守迁移不伪造/不降级
- **GIVEN** 老 adopted 项目已有文档但缺 `## 逆向基线来源` 章节
- **WHEN** 迁移回填 provenance 元数据
- **THEN** 该文档标 `unknown`/`legacy-unclassified`，**不自动推断为 `reverse-engineered` 或 `human-verified`**；无产物时不创建任何 provenance；迁移幂等、写前备份、旧版 CLI 忽略未知字段

#### S33 补充：provenance 扫描侧只采信可重算规范键（provenance-scan-canonical-recompute）

修复 issue「provenance 扫描器把指南文档里的示例章节当真实候选」——扫描侧采信强度低于写侧，导致文档示例毒化基线。以下为 S33 逆向建基线能力的补充验收（能力扩展，不新增场景）：

##### 正常：扫描侧只采信可重算规范键，文档示例不毒化基线
- **GIVEN** 一个从未跑过 baseline-seed 的项目（真·非存量，`logos-project.yaml` 无 `scenarios[]/features[]/baseline_index`），其 `logos/resources/`（如 `reference/` 子目录）存有含 `## 逆向基线来源` 示例章节的文档（官方指南/培训材料/bug report 等），示例候选 `key` 格式合法但与 `anchor` 的规范重算值不一致（教学编造 key）
- **WHEN** 运行 `openlogos feature-backfill`（或任何读覆盖率的命令）
- **THEN** 扫描器**不采信**该编造候选（判据 = `key === candidateKey(module, anchor)` 或 `key === candidateKey(module, alias∈aliases)`，与写侧 `baseline-seed` 同强度）；`feature-backfill` 按“真·非存量”成功、`baseline_candidates_total=0`、**不报** `BASELINE_PROVENANCE_INVALID`；覆盖率分母不含该幽灵候选、新鲜度不因该文档改动打成 `stale`

##### 正常：改名继承 / tombstone 合法候选仍被采信（alias-aware）
- **GIVEN** 一个真实基线项目，其某候选经锚点重命名（旧 anchor 入 `aliases[]`、`key` 保持稳定）或已 `tombstone`（`superseded_by` 指向新 key）
- **WHEN** 扫描器采信候选
- **THEN** 该候选因 `key === candidateKey(module, 旧anchor∈aliases)` 仍被采信、不被误杀；合法基线项目的覆盖率数值与新鲜度**逐字节不变**

##### 异常：判定为 provenance 失败时报告触发文件与分类
- **GIVEN** 权威/约定目标 `## 逆向基线来源` 坏 fenced YAML，或有迹象但不可定类
- **WHEN** `feature-backfill` 因此失败
- **THEN** 错误 envelope 附**触发文件相对路径清单** `paths[]` 与失败**分类** `reason`（`unparseable` | `unclassifiable-evidence`），可一眼定位问题文件（不再只报模块名）

### S34: 管理 feature 分组
- **触发条件**：项目场景增多、需要在 module 与 scenario 之间按功能域（feature）组织导航；或存量项目需要把既有平铺场景回填到 feature 分组。
- **用户价值**：补上 module（粗，部署/生命周期单元）与 scenario（细，单一时序）之间缺失的**轻量组织层**，让 `status`/`next` 可按 feature 分组导航，并接回已有的 feature-specs 文档；存量项目零改动即可用、可按需回填。
- **优先级**：P1
- **主路径**：
  1. `openlogos feature list [--module <id>]` 只读查看各 module 下的 feature 分组及其场景成员（未归属场景落入"未分组"桶）。
  2. `openlogos feature-backfill [--module <id>]` 为存量项目生成一份 AI 回填 prompt（打包场景清单 + 现有 feature-specs 文档 + 当前 yaml），由 AI 语义聚类成 `features[]`、分配 `scenario.feature`、维护 `feature_counter` 后回写 `logos-project.yaml`（幂等、只补未分组、非强制）。
  3. `status`/`next` 在 module 下按 feature 分组呈现（含"未分组"桶），feature 缺失即省略、行为等同今天。

#### 验收条件
##### 正常：feature 分组按功能域组织导航
- **GIVEN** `logos-project.yaml` 的 `scenarios[]` 部分场景带 `feature` 归属、`features[]` 已登记
- **WHEN** 用户执行 `openlogos status --format json`
- **THEN** 对应 `modules[].features[]` 按 YAML 声明顺序列出各 feature 及其场景成员列表 `scenarios:[{id,name}]`，无归属场景归入 `id:"__ungrouped__"` 伪 feature（恒末位）

##### 正常：纯 pre-feature 项目逐字节完全一致（含 contract.version，回应 delta-F1）
- **GIVEN** `logos-project.yaml` 无 `features[]`、且无任何场景带 `feature` 字段（纯 pre-feature 项目）
- **WHEN** 用户执行 `openlogos status` / `openlogos next`
- **THEN** `modules[].features` 省略，`data.contract.version` **保持 `1.0.0`**，输出与引入 feature 前**逐字节完全一致**（**含版本字段，无任何差异**），不报错
- **注**：范围锚所有者裁定采**条件版本（B）**——`contract.version` 仅在响应含 `features` 时为 `1.1.0`，纯 pre-feature 响应保持 `1.0.0`，真正满足逐字节一致验收（回应 delta-F1）

##### 正常：feature-backfill 打印生成路径
- **GIVEN** 存量项目场景平铺
- **WHEN** 用户执行 `openlogos feature-backfill`（文本）或 `--format json`
- **THEN** 文本模式 stdout 打印 prompt 路径 `logos/feature-backfill-prompt.md`；`--format json` 的 `data.prompt_path` 等于该路径；`logos-project.yaml` 字节不变

##### 正常：存量项目一键回填生成 prompt
- **GIVEN** 存量项目场景平铺、无 feature 归属
- **WHEN** 用户执行 `openlogos feature-backfill`
- **THEN** 在 `logos/feature-backfill-prompt.md` 生成回填 prompt 并打印路径；命令不改动 `logos-project.yaml`（由 AI 按 prompt 回写）；重复执行幂等覆盖同一 prompt

##### 异常：feature 引用降级不阻断（含无注册 feature 场景，回应 delta-F10）
- **GIVEN** 某场景的 `feature` 缺失、指向未知 feature、或指向跨 module 的 feature（**即使该 module 无任何注册 feature**）
- **WHEN** 用户执行 `openlogos status` / `openlogos feature list`
- **THEN** 该场景一律落入所属 module 的"未分组"（`__ungrouped__`）桶，不报错、不阻断；**只要存在显式 `feature` 键，`modules[].features` 就必须输出该降级桶，绝不因"无注册 feature"被省略**

##### 异常：feature list 指定未注册 module
- **GIVEN** 用户传入不存在的 `--module <id>`
- **WHEN** 用户执行 `openlogos feature list --module <id> --format json`
- **THEN** 走通用错误 envelope，错误码为 `MODULE_NOT_FOUND`，非零退出码

#### S33 补充：legacy 缺省语义三入口统一（baseline-seed-legacy-default-unify）

修复 issue「legacy adopted 项目 `baseline_seed_state` 缺省语义三入口分歧」——`next` / `baseline-seed` 状态机推断 `required`，`status` 独家推断「有候选→`seeded`，无候选→`unknown` 且**不输出字段**」，同一项目在不同命令下呈现两种世界观；下游（runlogos 面板等）按 status JSON 契约 fail-closed，基线入口整体消失。且 `openlogos sync` 的元数据迁移只认旧布尔 `baseline_seed_required`，对「两字段皆无」的早期接入项目空转，status 的 legacy 迁移提示成为空头指引。以下为 S33 逆向建基线能力的补充验收（行为统一，不新增场景）：

##### 正常：三入口缺省语义单一事实源，逐字节一致
- **GIVEN** legacy adopted 模块（`bootstrap: adopted`，`logos-project.yaml` 无 `baseline_seed_state` 字段、也无旧布尔 `baseline_seed_required`），分「有逆向候选 / 无逆向候选」两档
- **WHEN** 分别运行 `openlogos next`、`openlogos status --format json`、`openlogos baseline-seed status --module <id>`
- **THEN** 三入口对该模块给出的有效 `baseline_seed_state` **逐字节一致**，且遵循统一派生规则：explicit 显式值优先；缺省时**有候选且同模块存在 open run record → `partial`**（与状态机「扫描中断」语义对齐）、**有候选无 open run → `seeded`**（候选在场 = 基线事实上建立过）、**无候选 → `required`**；**废除 `unknown` 第三态**（任何入口的任何输出不得出现 `unknown` 状态值）
- **且** 派生规则由**唯一共享 helper** 承载，任何入口不得持有第二份私有缺省规则（本地 `?? 'required'` 一类实现全部废除）
- **且** `required` 态仍为 advisory 引导、不设硬门——不阻断用户直接发起 `openlogos change` 正常迭代

##### 正常：sync 迁移把 legacy 缺省派生值落盘为显式枚举
- **GIVEN** legacy adopted 模块（无 `baseline_seed_state` 字段；`bootstrap: adopted`，含历史 `skipped` 兼容读取）
- **WHEN** 运行 `openlogos sync`
- **THEN** 迁移按统一派生规则计算并把**显式枚举**写入 `logos-project.yaml` 的 `baseline_seed_state`；changes 记录写明派生依据（如 `core: baseline_seed_state 缺省 → required（派生：无逆向候选）`）；已有显式值**不被覆盖**；历史布尔 `baseline_seed_required` 的既有迁移行为不回归；迁移幂等
- **且** 迁移后 legacy 缺省态在该项目物理消亡，运行时派生仅作「迁移尚未执行」的过渡兜底；status 的 legacy 迁移提示（指向 sync）自此真实有效

##### 正常：adopted 模块 status JSON 恒输出 baseline_seed_state（契约收紧）
- **GIVEN** 任意 `bootstrap: adopted` 模块（explicit 或 legacy 缺省；含基线提交进行中 `baseline_commit_in_progress` 降级情形）
- **WHEN** 运行 `openlogos status --format json`
- **THEN** `modules[].baseline_seed_state` **无条件输出**，取值为合法枚举 `required｜partial｜seeded`（explicit 或派生值）；「缺省 → 字段缺失」路径废除；非 adopted 模块行为不变
- **且** 下游按「字段必在」消费（fail-closed 判定自然恢复渲染），旧版下游遇新增字段不受影响（纯增量，向后兼容）

### S34 补充：feature-backfill 纳入逆向候选（feature-backfill-brownfield）

- **触发条件**：存量项目经 `openlogos adopt` + 逆向建基线（S33）产出**场景候选**（存于 `## 逆向基线来源` 章节 + `baseline_index`，未进顶层 `scenarios[]`）；用户希望把这些逆向场景也组织成 feature 分组。
- **用户价值**：接回 S33↔S34 的断链——`feature-backfill` 不再只对 `scenarios[]` 有效，也能帮**逆向接入的存量项目**把逆向场景聚成功能域，使其可按 feature 导航。
- **主路径(方案 A)**：
  1. `openlogos feature-backfill` 生成 prompt 时，除 `scenarios[]` 外**再纳入逆向场景候选**（复用 S33 provenance 只读入口），并**明确标注**"逆向候选 · 未进 scenarios[] · provenance verified:false"。
  2. AI 按 prompt 对已有场景 + 逆向候选一并聚类；对逆向候选，回写时**登记进 `scenarios[]`（导航注册表）并分配 `feature`**——**不改动其 provenance `verified` 状态**（`verified` 本变更后冻结、无升级路径，导航 ≠ 可信度）。
  3. CLI 仍**只生成 prompt、不改 `logos-project.yaml`、幂等**；`--format json` 成功响应的 `data` **必含**非负整数统计 `baseline_candidates_total`（键恒在场，见契约 §1.5）。

#### 验收条件
##### 正常：feature-backfill 只纳入"场景候选"并标注（回应 F1）
- **GIVEN** 存量项目同时有 `system-map` 与 `scenario-candidates` 两类逆向产物，`scenarios[]` 不含这些候选
- **WHEN** 用户执行 `openlogos feature-backfill`
- **THEN** 生成的 `logos/feature-backfill-prompt.md` **只含 scenario-candidates**（经已提交 run manifest `kind==scenario-candidates` 筛出）、不含 system-map 候选，且标注"逆向候选 / verified:false / 未进 scenarios[]"；`--format json` 的 `data.baseline_candidates_total` **键恒在场**且等于**最终写入 prompt 的场景候选数**

##### 正常：非存量项目零改动（回应 F4）
- **GIVEN** 项目无逆向场景候选
- **WHEN** 用户执行 `openlogos feature-backfill`
- **THEN** 行为与 S34 引入时完全一致：prompt 不含逆向候选段，`data.baseline_candidates_total == 0`（**键仍在场**，用于区分"零候选"与"旧实现无键"）

##### 异常：提交进行中不写半新集合（回应 F2）
- **GIVEN** 该 module 基线提交进行中（`prepared`/`committing` journal 无法在读锁内恢复）
- **WHEN** 用户执行 `openlogos feature-backfill`
- **THEN** 命令**不写/不覆盖** `feature-backfill-prompt.md`；`--format json` 返回错误码 `BASELINE_COMMIT_IN_PROGRESS`、非零退出（绝不把半新多文档集合当权威）

##### 异常：索引 stale 重算 / 解析失败报错（回应 F6，唯一行为）
- **GIVEN** ①索引 stale 但权威 `## 逆向基线来源` 章节有效；②权威章节坏 fenced YAML
- **WHEN** 用户执行 `openlogos feature-backfill`
- **THEN** ①读锁内从权威文档重算、命令成功照常纳入；②走错误 envelope、错误码 `BASELINE_PROVENANCE_INVALID`、非零退出、**不写/不覆盖 prompt**（**不得**声称 `baseline_candidates_total=0` 冒充非存量零改动）

##### 红线：CLI 不改 yaml、不动 provenance 可信度、S33 覆盖率不变（回应 F7）
- **GIVEN** 存量项目有场景候选（含 active `verified:false` 与 tombstone 共存）
- **WHEN** 用户执行 `openlogos feature-backfill`（含重复执行、含 `--module` 与全项目）
- **THEN** `logos-project.yaml` 字节不变；各 `## 逆向基线来源` 章节候选 `verified` 状态不变（导航 ≠ 可信度）；**经 S33 正式覆盖率读取入口在命令前后计算,`human_verified` / `denominator` / `tombstones` / `coverage` / `freshness` 深相等**（不触发索引重写或覆盖率副作用）；重复执行幂等覆盖同一 prompt

### S13/S19/S31 smoke runner 覆盖闭环验收补充
#### S13: smoke 覆盖预检
- **GIVEN** 活跃提案新增或修改了 `logos/resources/test/smoke/*.md`，并新增一个或多个 `SMOKE-*` 用例 ID
- **WHEN** code 阶段准备完成或 `openlogos verify` 进行实现完成前检查
- **THEN** CLI 必须检查新增 smoke 用例是否已有对应可执行 smoke runner/reporter 计划或执行结果；若新增 smoke 用例没有任何 runner/reporter 覆盖证据，必须输出明确诊断，不得让提案被误判为完整实现。

#### S19: smoke 用例必须可执行
- **GIVEN** smoke 用例规格中存在 `SMOKE-*` ID
- **WHEN** 用户明确授权执行 `openlogos smoke --format json`
- **THEN** 每个已定义 smoke 用例必须由 `smoke.command`、统一 smoke dispatcher 或等效 runner 写入 `logos/resources/verify/smoke-results.jsonl`；未写入执行结果的用例必须进入 `uncovered_cases`，Gate 3.8 必须失败。

#### S31: code 切片包含 smoke runner 交付物
- **GIVEN** `[code]` 切片对应的规格变更新增或修改了 smoke 用例
- **WHEN** change-writer / code-implementor 生成或执行该 `[code]` 切片
- **THEN** 该切片必须同时包含业务代码、UT/ST、OpenLogos verify reporter，以及 smoke runner/reporter/dispatcher 接入；不得把 smoke runner 留到部署后手工补齐。

#### 异常：新增 smoke 用例未覆盖
- **GIVEN** 当前提案新增了 `SMOKE-*` 用例，但 `smoke-results.jsonl` 没有对应结果，且 `smoke.command` 无法发现会执行该用例的 runner
- **WHEN** 执行 smoke 覆盖预检或部署后 smoke
- **THEN** 输出 `smoke_runner_missing`、`smoke_reporter_missing` 或 `smoke_cases_uncovered` 之一，并列出缺失的 `SMOKE-*` ID。

## 五、约束与边界
### 5.1 技术约束
- 本项目以 CLI、规范文档、插件模板和静态站点为主，不以业务 HTTP API 为主体。
- 当前阶段不引入业务数据库 schema。
- 所有文档必须遵循 `logos/` 目录与模块前缀命名规范。

### 5.2 资源与时间约束
- 需要先补齐文档基线，再考虑代码层调整。
- 受限于现有实现，不能把不存在的业务接口或页面写成既成事实。

### 5.3 “不做”清单
- 不把单个 CLI 选项拆成独立场景。
- 不把 OpenLogos 规范文件重写成与实现无关的抽象概念。
- 不把本项目伪装成传统 Web 应用。
- 不直接修改运行代码作为本次变更目标。
- 不把 OpenLogos 做成通用工作流 / BPM 引擎：flow 编排只服务 WHY→WHAT→HOW 研发链路，不追求表达任意业务流程。
- 不替代 CI 系统本身：`cmd:` 谓词只消费外部命令（如 `gh pr checks`）的退出码把门禁接入既有 CI / 校验脚本，不重造 CI / 流水线引擎。
- 无人值守自动化绝不跨越"代码未绿"红线：可跳确认点在 `--auto` 受控授权下自动放行，但 `gate:implement:loop-exhausted`（未通过测试的代码）在任何模式（含 `--auto`）都不自动放行。

## 自动流程可恢复失败韧性要求

### 背景

OpenLogos 作为可被 RunLogos / CI / AI driver 消费的流程事实源，必须在无人值守执行中区分“可恢复失败”和“必须人工介入的硬阻塞”。当 agent 已产生业务代码、测试代码、OpenLogos reporter 记录或其它可验证产物时，系统不得仅因全量回归仍失败或 artifacts 声明不完整，就把该轮完成回报折叠为“虚报完成”。

### 需求

1. 自动流程必须将以下状态分开表达：
   - 当前切片局部完成；
   - artifacts 声明缺失或越界；
   - 本片 focused tests / reporter 缺失；
   - 全量 verify 失败；
   - driver 无法根据当前契约验证产物；
   - 真正无产物、无状态推进或 agent 执行失败。
2. 当局部切片完成但全量 verify 失败时，系统应进入 repair / code 修复路径，并携带失败用例列表；不得反向否定该切片的局部完成事实。
3. `retry-exhausted` / `loop-exhausted` 只应用于无进展、无产物、达到明确硬红线或多轮无法恢复的场景；不得覆盖“有产物但全量回归失败”的可恢复失败。
4. 任何 block / escalated 输出都必须包含可行动诊断，包括失败原因、缺失 artifact、已验证 artifact、失败测试、建议下一节点和是否需要人类介入。
5. 同一 dispatch 的 artifacts 声明应允许短窗口内更正；如果不能更正，系统也必须返回明确的重新派发或修复指引。

### 验收口径

- RunLogos / 外部 driver 不需要猜测 OpenLogos 内部状态机；仅通过 `next` / `status` / `verify` 的机器输出即可判断下一步是 repair、重派当前切片、补 artifacts、重跑测试，还是人工阻塞。
- 可恢复失败在 `--auto` 模式下应优先继续自动修复闭环；只有 `human_action_required=true` 或不可跳硬红线时才停止。

## 机器契约自描述与防误杀（假死）要求

### 背景

OpenLogos 的 `status` / `next` 机器输出是 RunLogos、CI 与各类 AI driver 的流程事实源。上游（CLI 契约 / agent UI / 世界状态）是开放世界：driver 里每一份「本地缓存的世界模型」（本地步骤枚举表、错误串、正则、屏幕启发式、私有 marker 解析、重投安全 allowlist）必然随 CLI 演进过期。当这些弱信号有权直接产生不可逆终态时，健康 run 会被误判为死亡（假死）——真死可以重新点一下；假死会让用户弃用全自动能力。已坐实的活体案例包括：CLI 从 `writing` 起提前挂出 `loop_state` 导致 no-delta 提案全自动第一跳即被假 `blocked`（loop 劫持），以及 driver 用本地 allowlist 猜「哪类派活重投安全」导致非幂等派发被瞬态歧义秒杀。

根治方向是让**契约自描述（消灭猜）**：driver 需要的每一个判定语义，都必须由 CLI 权威输出为结构化字段，而不是让消费方逆向猜测。

### 拍板原则（最高优先）

宁慢勿错杀：多等 5 分钟看门狗远好于误杀健康 run。一切措辞与设计冲突以此裁决。

### 需求

1. **机器契约必须自描述**：`status` / `next` 的机器输出必须携带足以让消费方判断阶段语义与派发安全性的结构化字段——步骤语义元数据 `step_meta`（phase / kind）、CLI 权威计算的确定性事实块 `facts`、派发节点自描述 `next_node.dispatch`。消费方不得被迫维护本地步骤枚举表、私有 marker/文件解析或重投安全 allowlist。
2. **契约版本握手**：status/next 的 `data` 顶层新增 `"contract": {"version": "1.0.0"}`（语义化契约版本，独立于 CLI 版本）。SemVer 规则：**major** = 必填字段删除/改义、闭合枚举语义变化（含移除值）、既有字段挂出判据变更；**minor** = 向后兼容扩展（新增可选字段、闭合枚举新增值）；**patch** = 不改形态与语义的澄清。版本-schema 一一映射：`spec/schema/status.schema.json`、`spec/schema/next.schema.json`（内嵌契约版本号，随 npm prepack 打包）；响应 `contract.version` 与打包 schema 版本一致，CI 校验。
3. **消费方保守模式原则**（规范性引用，验收归 runlogos R5）：未知 major / 缺 `contract` 字段 → 保守模式（仅 next 驱动普通推进 + 看门狗，启发式判定降级为仅观察）；契约内任何枚举遇未知值 → 保守分支。据此，CLI 新增枚举值或可选字段不再构成对旧 driver 的破坏。
4. **防误杀（假死）**：任何触发 driver 分支的字段（如 `loop_state`）只在其语义真正成立时挂出，缺席态语义 = 普通推进；弱信号（本地枚举、错误串、正则、产物提示不达）不得作为判死依据。特别地，`artifacts_hint: []` ＝「产物未知」契约语义：消费方不得据此判死，只能升级观察。
5. **不新增 `proposal_step` 枚举值**：自描述通过 `step_meta` 等元数据表达，不扩张既有闭合枚举；`step_meta` 的 phase/kind 为小闭合枚举，消费方遇未知值必须走保守分支。

### 验收口径

- `openlogos status --format json` / `openlogos next --format json` 的 `data` 顶层携带 `contract.version`；有活跃提案时 `active_change` 携带 `step_meta` 与 `facts`；`next` 输出的每个 `next_node` 恒带完整 `dispatch` 对象。
- 生产者一致性可被 CI 证伪：注册表/step_meta/schema 三方同步；`pre-implement` 步骤不输出 `loop_state`（漂移注入 `x-future-step` 生产者一致性测试的反面锚）；`contract.version` 与打包 schema 版本一一对应。
- **验收边界**：本项目只验**生产者契约**；「未知 major/未知枚举 → 保守模式」「零误杀」「suspect 可逆态」是消费方行为，其验收归 runlogos 仓 R5 提案；双向契约测试是跨仓总方案完成定义，不是本项目单仓的完成判据。

## S13 verify 结果账本一致性验收补充

### 背景

`openlogos verify` 是 OpenLogos 自动化流程、RunLogos driver 和 CI 消费的权威验收门禁。门禁不能只检查“是否没有失败用例”和“是否覆盖全部定义用例”，还必须证明结果账本本身可信。

部分用例在本机、CI 或部署目标缺失时可以由 reporter 明确标记为 `status:"skip"`。这类 skip 是“已处理但因环境限制未执行”的结果，不等同于未覆盖或失败。它必须在报告中可见，但不应阻塞 verify / smoke 流程。

### 需求

1. `openlogos verify` 必须在计算 PASS / FAIL 前校验 `test-results.jsonl` 的 schema 与统计自洽性。
2. 同一个用例 ID 多次出现时继续采用 last-write-wins；但去重后的每条结果都必须满足：
   - `id` 对应一个已定义、非 `[manual]` 的自动化用例；
   - `status` 只能是 `pass`、`fail` 或 `skip`；
   - `status="fail"` 时必须有可诊断的 `error`。
3. `status="skip"` 的合法结果必须计入 `executed_count`、`skipped_count` 和覆盖率分子；通过率按 `(passed_count + skipped_count) / executed_count` 计算。
4. 以下任一情况必须使 verify Gate 非 PASS，并输出明确诊断：
   - 存在非法 JSONL 行、缺失 `id` / `status`，或 `status` 不在允许枚举内；
   - 存在未定义用例 ID；
   - 存在 `[manual]` 用例 ID 写入自动化 JSONL；
   - `status="fail"` 缺少非空 `error`；
   - `passed_count + failed_count + skipped_count != executed_count`；
   - `executed_count > defined_count`；
   - `failed_count == 0 && passed_count + skipped_count != executed_count`；
   - `pass_rate_pct < 100` 且没有失败结果能解释该差异。
5. 合法 skip 不得单独导致 `gate.result="FAIL"`，也不得返回 `gate.reason="skipped_cases"`；若无失败、无未覆盖、账本一致、checklist 完成且 AC 追溯满足，包含 skip 的 verify 仍必须 PASS。
6. `openlogos smoke` 的通过率展示必须采用同样的有效通过口径，但仍保留 `skipped_count` 与 `skipped_cases` 供用户审计。
7. 结果账本不可信时，`openlogos verify --format json` 必须返回非零退出码，`gate.result` 不得为 `PASS`，`gate.reason` 必须非空。
8. 正常全绿且统计自洽的结果必须保持既有 PASS 行为。

### 验收口径

- 构造 `defined_count=2`、`executed_count=2`、`passed_count=1`、`skipped_count=1`、`failed_count=0`、`uncovered_count=0` 的账本时，verify 必须 PASS，`pass_rate_pct` 必须为 100。
- 构造 `defined_count=1`、`executed_count=2`、`passed_count=1`、`failed_count=0`、`skipped_count=0`、`uncovered_count=0` 的账本时，verify 必须 FAIL。
- 构造包含非法 `status` 的账本时，verify 必须 FAIL，并在 JSON 诊断中暴露非法结果原因。
- 构造包含未定义用例 ID 的账本时，verify 必须 FAIL，并列出未定义 ID。
- 全部已定义自动化用例均 `pass` 且无额外 / 非法结果时，verify 仍 PASS。

## 纯代码提案 no-delta spec-complete 需求

### 背景

纯代码级提案没有 PRD / API / DB / 场景 delta，但仍会进入实现与测试闭环。此类提案若直接跳过规格完成信号，会让下游 `slice-planner` 无法判断规格阶段是否已经定稿，也无法确认真实 UT/ST/SMOKE ID 是否稳定。

### 需求

1. OpenLogos 必须为纯代码提案提供可追踪的 spec-complete 状态。
2. 纯代码提案不得进入 `write-delta`，但必须执行 no-delta merge/spec-complete 后才能进入切片规划。
3. no-delta spec-complete 统一复用 `SPEC_MERGED` marker；marker 内容应能区分真实 delta merge 与 no-delta spec-complete。
4. `next/status` 不得在缺少 spec-complete 信号时把代码提案派到 `plan-slices`。
5. `next/status` 不得在缺少真实 UT/ST/SMOKE ID 时把代码提案派到 `plan-slices`。
6. `slice-planner` 必须保持严格前置：只消费已完成 spec-complete 且测试 ID 已稳定的提案，不得使用占位测试 ID。

### 验收条件

- 无 delta 的纯代码提案执行 `openlogos merge <slug>` 后，提案目录出现 `SPEC_MERGED`，内容包含 `type: "no_delta_spec_complete"`、原因与完成时间。
- 无 delta 的纯代码提案在缺少 `SPEC_MERGED` 时，`openlogos next/status` 返回 `proposal_step: "spec-complete-required"` 或等价结构化诊断，且不返回 `next_node.id=="plan-slices"`。
- 代码提案缺少真实测试 ID 时，`openlogos next/status` 返回 `proposal_step: "test-id-required"` 或等价结构化诊断，且不返回 `next_node.id=="plan-slices"`。
- 已完成 no-delta spec-complete 且真实测试 ID 可解析时，`openlogos next/status` 才允许返回 `ready-to-implement` + `next_node.id=="plan-slices"`。
- 纯文档提案不受本规则误伤；无需代码时仍可跳过 `slice` 子流程。

## S09 GUI 项目提案阶段前置 UI/UX 原型确认

### 背景

对已 `launched` 的 **GUI 产品项目**（网站 / 桌面应用 / 移动 App），当前 UI/UX 原型由 product-designer 在 Phase 2 产出——发生在**提案批准之后、driver 自动实现期间**。用户在 S09「批准提案」门只看到纯文字方案，看不到界面长什么样；等自动化把 UI 做出来才发现不对，导致大量返工，且返工发生在全自动链路里、纠偏成本最高。

核心洞察：把 UI/UX 确认**前移到「批准提案」门**——GUI 项目在提案阶段就产出界面原型，使用户能在批准提案时（面板已渲染原型的前提下）连界面一起确认。看界面**不是一道新关卡**，它挂在现有「批准提案」动作上，复用现有 `plan-exit`（批准方案）门，**不新增门态、不新增确认标记**。

非 GUI 项目（纯 CLI / API / 纯后端服务 / Skills）整个特性不启用，S09 流程零改动。

### 适用范围（判断顺序）

本特性仅对 **GUI 产品项目**且**本次变更确实触及界面**时启用，判定按以下顺序进行：

1. **先判 `product_type` 是否属于 GUI**（网站 / 桌面应用 / 移动 App）。若项目 `product_type` 为纯 CLI / API / 纯后端服务（`service`）/ Skills，则本特性整体不启用，S09 生命周期与提案结构**零改动**，后续判断不再进行。
2. **再判本次变更是否动了界面**（`ui_impact`）。该判定在 **plan 阶段由 change-writer 执行**，依据是**提案意图 + 项目 `product_type` + `tasks.md` 已规划的 `[delta]` 目标**，而非扫描尚不存在的 delta 文件内容（在 plan 阶段无 delta 可扫，扫内容会构成「先 delta 还是先原型」的循环依赖）。当 `tasks.md` 的 `[delta]` 目标命中 `2-page-design/` 或含交互变更的 feature-specs 时，强制判为「动了界面」。
3. 仅当两条同时成立（`product_type∈GUI` 且 `ui_impact:true`）时，本次提案在 plan 阶段前置产出 UI/UX 原型；任一不成立则不产出原型、流程照旧。

作为**增益功能**，判定**容错优先流程平滑**：判错代价可控（顶多多画一次或退回重设），不追求绝对严谨。

### 需求

1. GUI 项目 + `ui_impact:true` 的提案，UI/UX 原型在**提案阶段**就产出，并**作为 page-design delta** 写入 `deltas/prd/2-product-design/2-page-design/`（裸 HTML，关键几屏 + 各状态）；`design-system.json` 作为审计令牌留在提案目录。**不新增 `ui/` 目录、复用现有 delta 路径映射**——原型仍走 `deltas/prd/**` → `logos/resources/prd/**` 的现有路径映射落入原型图文件夹，但**落盘由专用事务落盘入口 `commitVerifiedPrototypes()` 完成**（严格模式下先做 hash 校验，再原子提交）；**merge-executor 绝不触碰原型资产**，原型落盘不经由 merge 拷贝步骤。
2. 复用现有 `plan-exit`（批准提案）门作为 UI 确认，**不新增门态、不新增确认标记**：**在面板已实际渲染原型的前提下**，用户批准提案 / 启动全自动 / 让 driver 进下一步即构成 UI 确认。
3. **「批准即确认」的前提**：「批准 == UI 已确认」这一等价**仅当面板实际渲染了原型时成立**；在不渲染的旧面板上，用户点批准只是普通方案批准、**不构成 UI 视觉确认**。缺渲染证据时方法论**不宣称 UI 已确认**、给出 advisory 提示，但**不阻断**。
4. **降级兜底不阻塞**：Python3 缺失时以通用风格兜底并在提案标注「未走设计系统」，**不阻塞、不报错**。

### 验收口径

- **非 GUI 项目不受影响**：`product_type` 为纯 CLI / API / 纯后端服务（`service`）/ Skills 时，`openlogos change` 生成的提案结构、S09 生命周期与 `plan-exit` 行为与本特性引入前**完全一致**，不注入任何 UI/UX 相关内容。
- **GUI + 动界面 → 提案阶段有原型**：GUI 项目且本次 `ui_impact:true` 时，提案在 `plan-exit` 门前，`deltas/prd/2-product-design/2-page-design/` 下存在与「UI/UX 变更声明」段所声明页面对应的原型文件（作为 page-design delta），供批准前查看。
- **GUI + 不动界面 → 流程照旧**：GUI 项目但本次 `ui_impact:false` 时，不产出原型，`plan-exit` 行为与不启用本特性时一致。
- **复用批准门即 UI 确认（有前提）**：面板已渲染原型时，用户在既有 `plan-exit` 门批准提案即构成 UI 确认，**不出现新的门或新的确认标记文件**；面板未渲染原型（旧面板）时，该批准仅为普通方案批准，方法论给出「未构成 UI 视觉确认」的 advisory，且**不阻断**流程。
- **判定依据正确**：`ui_impact` 判定依据为项目 `product_type` 与 `tasks.md` 已规划的 `[delta]` 目标，而非扫描 delta 文件内容；先 GUI 判定、后动界面判定的顺序可被验证。
- **降级不阻塞**：Python3 缺失场景下，提案仍可产出通用风格原型并标注「未走设计系统」，`openlogos change` 与后续推进**不报错、不卡住**。

## S35: 提案计划产物左移硬检查（change-lint）

**动因**：pre-implement 判据（测试 ID 在场、`[code]` 标题、delta 结构、部署声明一致性等）此前只在消费点（merge / flow-derive / verify）惰性触发。缺口在写提案阶段产生，却要到 merge 之后才被发现——agent 上下文已丢失，无人值守流程停机等人（真实事故：`code_change_requires_real_test_ids` 在 merge 后阻断）。

**场景**：产出方（change-writer / slice-planner / 下游 driver 的 producer agent）完成 proposal.md / tasks.md / deltas 后，运行 `openlogos change-lint [--slug <slug>] [--format json]` 主动自检；检查全过（exit 0）才可交付，检查红（exit 2）按 violations 逐条修复后重跑。

**验收条件**：
1. 七项检查 L1–L7 全部**复用共享判据函数**（与 flow-derive / merge 同一批实现），严禁第二份判据；
2. 独立顶层命令 `change-lint`，与 `openlogos change <slug>`（S09 创建提案）**零命名空间交集**——`openlogos change lint` 的既有含义（创建 slug 为 `lint` 的提案）不变；
3. 双 exit code 契约：0 = 全过；2 = 检查完成但有违规；1 = 操作错误；输出形态随 `--format` 分流（默认人读文本，`--format json` 走通用信封）；
4. violation code 为 23 码闭合注册表（见 `spec/cli-json-output.md` §3.15），仅语义真实重合的条目携带可选 `flow_reason` 映射；
5. 阶段感知：「产出多少查多少」——plan 段无 delta 时 L4/L6 空集通过；L1/L2/L3/L5 自 write-tasks 完成起恒生效；测试证据按 plan / spec-complete / slice 三级阶段分类判定，且证据集合**限定到本提案**（不采信项目全局无关 ID）；
6. 只读命令（**项目级**）：不写任何项目文件、marker、guard、`logos-project.yaml`、verify 账本、哈希清单；运行前后**整个项目根**的文件集合与内容哈希不变（不止提案目录）；
7. lint 不新增 step/gate/marker、不接入 flow 派生；消费点判据保留（纵深防御）。

## S36: 生命周期变更影响分类（impact）

**动因**：来自社区 RFC（issue #9）。下游项目在 launched 生命周期下，CI 依据 Git changed paths 判断一次 push 是否影响可部署制品。一次纯 `openlogos archive` 提交（删除 `logos/.openlogos-guard` + 把 `logos/changes/<slug>/**` 移入带时间戳的 `logos/changes/archive/**`）被 fail-closed 的路径分类器误判为制品变更，重复触发约 482 秒的构建 / migration / rollout / smoke。且生命周期 marker（`MERGE_PROMPT_GENERATED` / `VERIFY_PASS` / `SMOKE_PASS` / `DEPLOY_DONE`）均为空文件，Git exact-content rename 检测会把空 blob 任意配对（如 `VERIFY_PASS -> SMOKE_PASS`），下游无法靠 marker 文件名对应关系识别归档。OpenLogos 此前无任何机器可读的生命周期影响契约，每个项目各自逆向工程 guard / marker / 归档目录结构，易漂移。

**场景**：CI（或宿主脚本）在收到 push 后运行 `openlogos impact --base <rev> --head <rev> [--format json]` 由 CLI 内部安全解析修订并执行 `git diff --no-relative --name-status -z` 取得变更集；或在 CI 平台已有 changed paths 字节流时以管道喂给 `openlogos impact --stdin [--prefix <dir/>]`（完全不依赖 git）。命令按 OpenLogos 官方路径语义契约判定该区间变更是否 lifecycle-only，CI 依 `lifecycle_only` 唯一决策字段决定是否跳过制品构建 / 部署。

**验收条件**：
1. OpenLogos 正式声明**版本化路径语义契约 v1**：lifecycle-only 路径集合 = `logos/.openlogos-guard`、`logos/changes/**`（含 `archive/**`）、`logos/resources/verify/**`、`logos/.runtime/**`；`logos/**` 下其余一切（含 `resources/database/**`、`logos.config.json`）归类 `project`（项目自决，可能进入制品或影响 verify/smoke，OpenLogos 不越界背书）；`logos/` 之外归类 `external`。契约以版本化常量内置于代码，权威文字声明落根 `spec/change-impact.md`（随本提案 delta 产出）与功能规格，同源维护、代码与规范一致。
2. **双输入模式**：`--base <rev> --head <rev>` 模式由 CLI 内部取得 diff 字节流（要求 git 仓库环境）；`--stdin` 模式直接消费管道输入的同格式字节流、完全不依赖 git。两模式对同一（字节流, 前缀）输入必须给出逐字段一致结论。
3. **修订参数安全（防 Git 选项注入）**：`--base`/`--head` 值以 `-` 开头（option-like）或为空一律 `IMPACT_INPUT_INVALID`、不传给任何 git 进程；合法值先经 `git rev-parse --verify --end-of-options <rev>^{commit}` 解析为完整 commit OID，`git diff --no-relative --name-status -z` 位置参数只接收规范化 OID——只读红线覆盖项目内与项目外，命令不得因参数值产生任何文件系统写入。
4. **路径坐标对齐（monorepo 兼容）**：分类按 **OpenLogos 项目根相对路径**判定——`--base/--head` 模式经 `git rev-parse --show-prefix` 自动取得并按段边界剥除项目前缀，`--stdin` 模式由 `--prefix <dir/>` 显式提供（缺省 = 输入已是项目根相对）；项目前缀外路径不静默丢弃、直接归 `external`；输出保留原始输入路径。git 取流**必须显式 `--no-relative`** 中和仓库/用户 `diff.relative=true` 配置（该配置会把路径裁剪为当前目录相对并静默过滤目录外变更，破坏 top-level 坐标与「前缀外不丢弃」不变量），并以对抗配置测试锚定。
5. **判定全部 fail-closed**：只按路径前缀分类，完全不依赖 rename 配对结果、时间戳目录名与 marker 文件名——空 marker 被 Git 乱配对不影响结论；R/C（rename/copy）必须新旧路径双侧均为 lifecycle 才算 lifecycle；覆盖 A/M/D/R/C 五种状态；未知状态字母（T/U/X 等）、解析失败、空 diff、空输入一律 `lifecycle_only: false` 并给出原因。
6. `lifecycle_only` 是**唯一决策字段**；`operations`（如推断出 archive）、`changes`（slug 列表）、`reasons` 为辅助展示信息，文档明确 CI 不得据其做部署决策，也不得以退出码替代 `lifecycle_only` 做决策。
7. **输出契约版本化、只增不改、snake_case**：`--format json` 走通用信封，data 含 `schema_version: "openlogos-change-impact.v1"`、`lifecycle_only`、`files[]`（`status`/`path`/`old_path`/`class`）、`non_lifecycle_paths` 等全 snake_case 字段（遵守 `spec/cli-json-output.md` §1.1）；schema 字段只增不改，破坏性变更须升 v2 并保留 v1 过渡期；data 契约与稳定错误码（`IMPACT_GIT_DIFF_FAILED`、`IMPACT_INPUT_INVALID`）随本提案 delta 登记进根 `spec/cli-json-output.md`（§3.16 与 §6.1 错误码表）。
8. **零行为侵入**：不改变 archive / merge / verify 任何现有行为与输出；不给 archive 新增 stdout JSON envelope；不修改任何 marker 的内容与「逐字节等价」既有契约；命令全程只读、不写任何项目文件。文档同时建议 CI 侧 pin 住 CLI 版本，避免隐式升级引入判定行为变化。


## S37: delta 条目守恒门（条目级隐式删除拦截）

**动因**：来自社区 RFC（issue #12）。一个 launched 项目（133 个已归档提案）实测发现 resources 中的 smoke 规格只剩 12 个用例，而历史编号发到 1–169 号段——一百多个历史用例只存在于 `archive/*/deltas/`。根因是 delta 语义的隐式删除旁路：`MODIFIED = 整章节替换`，AI 产出 MODIFIED 块时若未携带该章节其余未变更条目，merge 忠实替换后旧条目静默消失，全程无任何机器校验兜底（change-lint L1–L7 不查内容守恒）。同时 spec 从未定义 archive 的事实源地位——resources 内容消失后，archive 被动升格为「唯一事实源」，用户无法安全清理归档。设计意图本是「删除必须显式（REMOVED + 说明原因）」，MODIFIED 旁路使之落空。

**场景**：change-writer 产出 delta 后运行 `openlogos change-lint`（产出点，L8），或用户/driver 运行 `openlogos merge <slug>`（消费点）。CLI 对每个目标为带稳定 ID 条目规格的 `.md` delta **逐触及章节、按结构化归属**做守恒对账：锚定章节的既有结构化 ID，凡未在同锚新内容的结构位置保留、未被同锚 `REMOVED-ITEMS` 点名、也未随整节 `REMOVED` 删除者，判为「隐式删除」违规——lint 报红（exit 2）、merge 拒绝生成 MERGE_PROMPT。merge-executor 合并落盘后再做事后点数自检，双保险确保条目只能显式退出 resources。

**验收条件**：
1. **delta 语义收紧（spec 契约，REMOVED 基本语义零改动）**：`MODIFIED` 块不得隐式删除既有条目。显式删除两种形态：删整节走既有 `REMOVED — <唯一章节锚>`（该节 ID 随节显式删除）；删部分条目走 `MODIFIED — <章节锚>`（携带剩余全量）**成对搭配**新增的**纯声明性标记** `REMOVED-ITEMS — <同一章节锚>`（逐行点名 `- <ID> — <删除原因>`；merge 不据其执行编辑，物质变更由 MODIFIED 整节替换完成）。写入 `spec/change-management.md`（随本提案 delta 产出）。
2. **ID 模式注册表（单点维护，结构化归属）**：守恒覆盖的 ID 类别经统一注册表定义，每类含 token 文法 + **结构化抽取位置**双要素——测试 ID（`UT-*` / `ST-*` / `SMOKE-*`，测试表 ID 首列，token 判形复用 `parseTestCaseIds`）、场景 ID（`SXX`，章节标题与场景表行首列）、节号（多级数字 + 可选直接字母后缀或**末级点分字母**的**完整 token**，仅标题行，`2.29.1` ≠ `2.29.2`、`2.2b` ≠ `2.2c`、`2.19.A` ≠ `2.19.B`）；散文提及、非 ID 列单元格、fence 引用不构成保留或点名；从当前全部受管规格标题生成兼容语料做 corpus 回归；严禁在注册表外散落第二份 ID 正则。
3. **章节锚唯一定位（fail-closed）**：段标记章节锚支持单段与标题路径（`父级 > 目标`）两种形态；解析到 0 或 ≥2 个章节一律报 `delta_section_anchor_unresolvable`（诊断区分 not-found / ambiguous 并列候选），禁止取第一个命中、合并同名章节或按内容反猜。
4. **事前点数（主门，确定性 CLI）+ merge 消费点同判据拒绝**：`openlogos change-lint` 新增 L8 守恒检查（逐章节对账报 `delta_implicit_id_removal` / `delta_removed_unknown_id` / `delta_section_anchor_unresolvable`，exit 2；目标主文档不存在时跳过；L4 承认 `REMOVED-ITEMS` 合法标记）；`openlogos merge` 打包调用与 L8 同一判据函数（严禁第二份判据），任一违规即拒绝生成 MERGE_PROMPT（与模板骨架拒绝同级、非零退出）。端到端验收含「部分删除实际应用合并后仅点名条目消失、其余条目逐字节保留」。
5. **事后点数（AI 自检）**：merge-executor 合并落盘后按结构化口径清点主文档实际 ID 集合 == 合并前 − REMOVED 整节 ID − REMOVED-ITEMS 点名 + 新增；不符即报告并暂停、不写 `SPEC_MERGED`（写入 `skills/merge-executor/SKILL.md`）。
6. **archive 审计定位（audit-only）**：提案一旦归档，其内容仅供审计——archive 不是任何规格内容的事实源；`logos/resources/` 必须自足（当前有效规格必须存在于 resources，任何流程 / Skill / CLI 不得依赖读取 archive 内容）；archive 过期后可整体或部分删除，删除不损失任何当前有效信息（含 `MERGE_PROMPT.md` 等纯派生物）。写入 `spec/change-management.md` 与 `spec/directory-convention.md`。
7. **残差如实标注**：仅「结构化 ID 条目内部的无编号散文」不在机器门内（删散文与改写散文机器不可分，改写是 MODIFIED 正当用途）；散文所在章节的整体消失仍被章节级 ID 守恒抓住。
8. **零回归**：既有 L1–L7 行为、merge 对合法 delta 的消费行为、`ADDED / MODIFIED / REMOVED` 三标记基本语义均不变；守恒门是新增拒绝分支（`REMOVED-ITEMS` 为新增纯声明性标记，不引入新的合并操作语义）。新增 3 个 violation code 扩册进 `ChangeLintViolationCode` 闭合枚举（26 码，`spec/cli-json-output.md` §3.15）。
9. **根标题身份按最终章节结构保留**：当 `MODIFIED` 锚唯一命中以稳定 ID 开头的目标根标题（如 `## S10 ...`、`## D12：...`、`## 2.3 ...`）时，控制锚已经保留该根标题身份；L8 必须按“命中的真实根标题 + MODIFIED 正文”计算 retained，不得要求正文重复根标题，也不得误报根 ID 被删除。该豁免只覆盖命中的根标题自身；章节内嵌标题、测试表、场景表等真正消失的既有 ID 仍须逐结构位置报 `delta_implicit_id_removal`。

## S38: 决策记录沉淀能力（决策理由入 resources）

**动因**：来自社区 RFC（issue #12）的补充观察。一个 launched 项目（133 个已归档提案）实测：133 个 proposal **全部**含「变更原因」章节，但只有 4 个含正式「已确定的设计决策」章节；`logos/resources/` 下无任何 ADR / 决策记录类文档。即**设计决策的理由目前只沉淀在 archive 的 proposal 里**——检索率最低（需先知道 slug 才找得到）、却最需要复盘。S37 确立 archive **audit-only** 定位（归档仅供审计、过期可整体删除、不作为任何事实源）后缺口更显性：决策理由若只活在 proposal 里，归档即失联、archive 删除即彻底消失。resources 的「自足性」目前只覆盖规格结论（是什么），不覆盖决策理由（为什么）。

**场景**：change-writer 在提案阶段判断本次变更是否立下值得长期复盘的**拍板决策**（升格判据见验收条件 3）；若有，在 proposal.md 填「已确定的设计决策」章节，并在 `[delta]` 规划 `deltas/decisions/` 决策记录——`openlogos merge` 校验通过后由 **merge-executor 在 apply 时**落入 `logos/resources/decisions/`。决策记录条目化、带全局唯一 `DXX` 编号，纳入 S37 守恒门保护（删除必须显式 `REMOVED` 点名）；推翻旧决策改状态为 `superseded by DYY`（不删除）。由此「为什么这样设计」成为当前有效规格的一部分、可被 AI 与人直接检索，archive 彻底卸下「决策理由唯一载体」负担。

**两阶段 bootstrap（delta-r1 F1）**：`deltas/decisions/` 是尚未注册的 delta 类别（现行 `delta-classify.ts` 判 `delta_path_invalid`），本案先合并能力规格 + 代码注册该类别；**首条 dogfood 决策记录 `core-D01` 由后续变更**在注册上线后产出。

**验收条件**：
1. **沉淀位置、命名与 DXX 唯一性（delta-r1 F5）**：决策记录存于顶层 `logos/resources/decisions/`（与 `prd`/`api`/`test` 平级——决策跨 Why/What/How 三层通用，单一目录使 AI 只需看一处）；文件命名 `<module>-DXX-<slug>.md`；`DXX` 全局唯一，由 `logos/logos-project.yaml` 新增 `decision_counter.next_id` 维护（对齐 `scenario_counter`/`feature_counter` 的「AI 维护、CLI 不取号、仅读取侧解析」语义）。**取号由 merge-executor 在 apply 时按闭合公式执行（delta-r2 F5：基准只含已落盘、不含本批）**：`base = max(configured_next_id ?? 1, max(【已落盘】DXX，空集=0)+1)`——**基准只从 `resources/decisions/` 已落盘记录取 max，绝不纳入本批待落盘 DXX**（否则首条拟号 D01 会被 `max(1,1+1)` 算成 D02 后因「文件名≠allocated」自拒）。本提案候选按稳定序（文件名 slug）排列，第 `i` 条（0 基）`expected_i = base + i`；校验「文件名==标题==`expected_i`」、与既有资源或本提案内重复即拒绝、全部 apply 成功后持久化 `next_id = base + 候选数`。仅递增 next_id、或把本批候选纳入 max，均不能保证唯一。
2. **决策记录文档结构（标准 ADR 变体）**：每条至少含——状态（proposed / accepted / superseded by DYY）、背景、决策（一句话可引用）、理由（含关键论据与实证）、备选方案（被否选项 + 否掉原因）、影响面（约束哪些规格 / 代码 / 流程）、来源（产生该决策的提案 slug + 相关 issue 链接）。
3. **升格判据（与「变更原因」分工，写入 change-writer 指引）**：「变更原因」是每案必填的叙述性动机，留在 proposal、**不机械复制进 resources**（否则把 archive 检索污染搬进 resources）。决策记录是**少数**值得长期复盘的拍板，满足任一即升格：① 立了未来变更必须遵守的**不变量 / 约束**；② 在**真实备选间**做了取舍且被否项将来可能被重提；③ **跨多个规格 / 组件**。一句话测试：「读合并后的规格本身能否还原这个 why？」能→不升格；规格只说 what、why 与被否方案会丢→才升格。bug 修复 / 机械重构 / 发版 bump / trivial 改动不升格。
4. **change-writer 接入 + 落盘所有权（delta-r1 F2；不强制、零负担）**：proposal 模板新增**可选**「已确定的设计决策」章节；含该章节的提案，`[delta]` 必须规划 `deltas/decisions/` 决策记录 delta；**不含该章节的提案全流程行为与现状完全一致（零回归、零负担）**。决策记录走既有 `deltas/ → merge（只校验+生成 MERGE_PROMPT）→ merge-executor apply（实际落盘+取号+持久化计数器+更新索引+SPEC_MERGED，失败回滚/幂等）` 通道，**不新增 `openlogos decision` CLI 命令**。
5. **change-lint warning（Q3，不阻断门；契约见 cli-json-output §3.15，delta-r1 F4）**：proposal 含「已确定的设计决策」章节但 `[delta]` 无 `deltas/decisions/` 任务时，`openlogos change-lint` 产出 **warning 级**提示（走独立 `warnings[]` 通道，不失败、不改 exit code、不进 `ChangeLintViolationCode` 闭合枚举；`warnings` 仅非空时出现、否则省略以保零回归）。理由：「是否值得记决策」是判断题、非机器可判定事实，硬门会逼写噪音或用主观标准卡门；对比 S37 守恒门可为 violation（「有没有隐式删 ID」机器可判定），本项不同故 warning。
6. **守恒与 superseded 联动（S37）**：`DXX` 纳入 S37 守恒门 ID 模式注册表（`ID_PATTERN_REGISTRY` 单点扩册，判据函数零改动，见 §2.33.3 预留），决策记录条目删除必须显式 `REMOVED` / `REMOVED-ITEMS` 点名；推翻旧决策不删除、改状态为 `superseded by DYY` 并由新记录引用——决策历史留在 resources 活文档内、天然可检索、不依赖 archive。
7. **resource_index 收录（delta-r1 F3，需扩展扫描器）**：现行 `cli/src/lib/sync-resource-index.ts` 的 `scanCandidateFiles()` 白名单不含 `decisions`、`inferResourceDesc()` 无 DXX 规则，故必须**扩展统一扫描器**（`scanCandidateFiles()` 纳入 `decisions/`、`inferResourceDesc()` 增 `<module>-DXX-*.md` 内容化 desc 规则），`openlogos index` / `sync` 才能发现新决策记录、生成内容化描述并进入 `resource_index`——直接解 issue #12「需先知道 slug 才找得到」。**不得**声称既有机制自动收录。端到端验收须从「索引无该项」起跑权威 index/sync、断言路径+desc 补入且幂等（ST-S38-06）。
8. **零回归 + 非目标**：不追溯为存量已归档提案补写决策记录（项目自行按价值挑选沉淀、走正常提案）；不强制所有提案产出决策记录；不实现 archive 保留策略 / `archive --prune`（issue #12 请求 2，团队已暂缓，与本能力正交）；不改 `ADDED / MODIFIED / REMOVED` 语义与既有 merge / archive / change-lint 对无决策章节提案的行为。

## S13/S16/S27/S28/S31/S32 多切片验收边界与自动恢复要求

### 用户价值

多切片提案必须允许每一片在其真实交付范围内独立验收，同时继续保留最终全量回归硬门。用例规模达到阈值的项目，切片验收只验收本片及已通过前序切片涉及的用例，基线回归集中到所有切片完成后的 final 一次完成，避免每片反复全量回归同一批既有用例（slice-verify-efficient-mode）。未来切片尚未实现不得被伪装成 pass/skip，也不得被计入当前覆盖率分母。自动化宿主在缺少机器清单时应获得可执行恢复动作，而不是把流程停在无法修复的失败态。

### 验收条件

#### 正常：当前切片 checkpoint 只计算 eligible 测试

- **GIVEN** 活跃提案已由 `slice-planner` 生成有效 `TEST_SLICE_MANIFEST.json`，且仍有未完成切片
- **WHEN** 用户执行 `openlogos verify`
- **THEN** 命令以 `slice-checkpoint` 模式运行；manifest 冻结的验收范围为 `baseline`（含旧 manifest 缺该字段）时，覆盖率分母只包含基线回归、已通过 checkpoint 的切片和本轮 attempted slice 所属测试；为 `owned` 时按下文「高效模式」只包含后两者；后续切片测试列入 `pending_test_ids`，不产生 reporter 结果

#### 正常：checkpoint 通过推进但不伪造最终通过

- **GIVEN** 当前 attempted slice 的 eligible 测试全部覆盖且通过
- **WHEN** checkpoint Gate 收敛
- **THEN** CLI 以稳定 `slice_id` 追加 checkpoint 事实，清除该切片的失败态并允许推进下一片；不得写最终 `VERIFY_PASS`

#### 正常：所有切片完成后执行 final

- **GIVEN** manifest 中所有切片均已有通过 checkpoint，且 `[code]` 顶层与子任务全部勾选
- **WHEN** 用户再次执行 `openlogos verify`
- **THEN** 命令切换为 `final`，以全部已定义非 manual 测试为覆盖率分母并维持 100% 覆盖和一致性硬门；只有 final 通过才写 `VERIFY_PASS`

#### 正常：用例数达到阈值时切片验收只验收涉及的用例（高效模式）

- **GIVEN** 项目 `verify.slice_scope` 为缺省的 `auto`、`verify.slice_scope_threshold` 为缺省的 1000，`openlogos slice plan` 落盘时已定义的非 manual UT/ST 用例数大于等于 1000，manifest 因此冻结 `verify_scope: "owned"`
- **WHEN** 用户执行 `openlogos verify` 且仍有未确认切片
- **THEN** checkpoint 的覆盖率分母只包含已通过 checkpoint 的前序切片与本轮 attempted slice 的 owned 用例，基线回归用例既不进入分母、也不计 uncovered；预跑命令收到 `OPENLOGOS_VERIFY_SLICE_SCOPE=owned` 与收窄后的 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`；runner 输出基线用例结果仍判 `result_outside_eligible_scope`；`status` / `next` 的 `slice_verification_state.verify_scope` 为 `owned`

#### 正常：未达阈值或显式 baseline 时行为不变

- **GIVEN** `slice plan` 落盘时已定义用例数小于阈值，或项目配置 `verify.slice_scope: "baseline"`
- **WHEN** 用户执行 `openlogos verify`
- **THEN** manifest 冻结 `verify_scope: "baseline"`，checkpoint 的集合、注入、报告与 Gate 与引入本能力前一致（仅额外注入 `OPENLOGOS_VERIFY_SLICE_SCOPE=baseline`）；配置 `verify.slice_scope: "owned"` 时不论用例数一律冻结为 `owned`

#### 正常：高效模式下 final 仍跑一次全量

- **GIVEN** manifest 冻结为 `owned`，所有切片均已有通过 checkpoint 且 `[code]` 全部勾选
- **WHEN** 用户再次执行 `openlogos verify`
- **THEN** 以 `final` 模式按全部已定义非 manual 测试计算分母，100% 覆盖、一致性与 `VERIFY_PASS` 写入规则与 baseline 范围完全相同；final 不注入 `OPENLOGOS_VERIFY_SLICE_SCOPE`

#### 正常：验收范围在切片规划时冻结

- **GIVEN** manifest 已冻结某一验收范围
- **WHEN** 提案进行中新增或删除用例使用例数跨过阈值，或项目修改了 `verify.slice_scope` / `verify.slice_scope_threshold`
- **THEN** 已冻结的范围不变，后续切片与前序切片使用同一验收口径，直至真正重划切片

#### 恢复：同一划分重跑与自动恢复保留冻结范围与已确认切片

- **GIVEN** manifest 已冻结为 `owned` 且切片一已通过 checkpoint；随后项目把阈值调高到按当前用例数应判 `baseline`
- **WHEN** manifest 失效（invalid / stale）或被要求幂等重跑，宿主以相同 `slices.json` 重跑 `openlogos slice plan`
- **THEN** 新 manifest 沿用 `verify_scope: "owned"`，判定实质身份不变，切片一继续被采信，前沿停在第二片；`slice plan` 输出 `verify_scope_source: "retained"`。旧 manifest 缺 `verify_scope` 字段时按 `baseline` 沿用并显式写出，身份与升级前相同

#### 恢复：manifest 缺失时从 checkpoint 账本恢复冻结范围

- **GIVEN** `TEST_SLICE_MANIFEST.json` 缺失或不可解析，`SLICE_CHECKPOINTS.jsonl` 中存在属于当前划分的 PASS 行
- **WHEN** 宿主以相同 `slices.json` 重跑 `openlogos slice plan`
- **THEN** CLI 只读账本，按 `baseline` 与 `owned` 两个候选身份比对 PASS 行：恰好一个命中即采用该范围（`verify_scope_source: "recovered"`），已确认切片继续被采信；两个都命中则以 `SLICE_PLAN_VERIFY_SCOPE_AMBIGUOUS` 拒绝写入、两产物零改写；都不命中说明无已确认进度，按当前配置判定（`verify_scope_source: "decided"`）。任何情形都不得静默按当前配置覆盖已确认进度所依据的范围

#### 正常：真正重划按当前配置重新判定

- **GIVEN** manifest 已冻结某一验收范围
- **WHEN** 用户修改 `slices.json` 使切片划分（`slices`）改变后重跑 `openlogos slice plan`
- **THEN** 按当前配置与当时用例数重新判定范围（`verify_scope_source: "decided"`），身份随之变化，旧划分的 checkpoint 不再被采信

#### 正常：高效模式下 checkpoint 不改写模块验收报告

- **GIVEN** 多模块项目，manifest 冻结为 `owned`
- **WHEN** checkpoint verify 完成 Gate 裁决
- **THEN** 共用验收报告照常写出并标明验收范围；各 initial 模块的模块验收报告不写、不改（其按完整用例集统计，只验收 owned 时会误报未覆盖）；final 照常写模块验收报告

#### 异常：真实 eligible 失败锁定同一切片

- **GIVEN** 当前 attempted slice 的 eligible 测试存在失败、非法结果或覆盖不足
- **WHEN** checkpoint Gate 失败
- **THEN** CLI 写入带稳定 `attempted_slice_id` 的失败事实与 `LOOP_ITERS`，repair 仍指向该切片且只消耗该切片预算；checkbox 是否已前移不得改变归属

#### 恢复：缺少或可恢复失效的 manifest

- **GIVEN** 多切片代码提案已完成 spec-complete，但 `TEST_SLICE_MANIFEST.json` 缺失、schema 非法或 fingerprint 漂移且可由既有规格确定性重建
- **WHEN** 用户或宿主调用 `status`、`next` 或 `verify`
- **THEN** OpenLogos 不写 `VERIFY_FAIL`、不追加代码 repair 迭代，输出稳定原因和 `next_node.id=plan-slices`、`skill=slice-planner`、所需 artifacts；RunLogos 等宿主可据此派发 Agent 重建并自动重试

#### 异常：恢复仍存在真实歧义

- **GIVEN** 测试 ID 无法唯一归属切片，或有未知、重复归属且多次恢复仍非法
- **WHEN** 恢复校验运行
- **THEN** 流程以明确诊断保守阻塞，保留既有 `[code]`、checkbox 与 checkpoint，不得静默猜测归属或退回全量误失败

### 非目标

- 不降低 final verify 的全量覆盖要求；高效模式不改变 final 的集合、覆盖与 `VERIFY_PASS` 规则。
- 不按全量耗时自动判定验收范围，不按「触达场景的全部既有用例」划定 checkpoint 范围，不消费 manifest 的 `runner_selectors`。
- 宿主侧 runner 如何把测试 ID 映射到测试文件、派发提示词如何调整，不在本需求内。
- 不为未来测试写 pass/skip 结果。
- 不允许宿主解析 `tasks.md` 建立第二套验收算法。
- 不把本机全局安装授权扩展为 npm publish、Git tag、GitHub Release、官网发布或 push。

## 公共 AI Tool Adapter 与 ZCode 完整宿主集成需求

### 用户价值

OpenLogos 使用者应能像选择 Claude Code、OpenCode、Codex 或 Cursor 一样，在 `init`、`adopt`、`sync` 与 `launch` 中选择 ZCode，并获得同等级的 OpenLogos 指令、Skills、Commands、插件 Hook、阶段上下文和写入门禁。新增宿主不得要求用户理解 OpenLogos 内部的条件分支，也不得改变既有宿主的可观察行为。

### 公共能力要求

1. AI 工具标识必须新增规范值 `zcode`；标量、数组和 `all` 三种配置形态均须支持，`all` 必须稳定展开为所有可部署宿主且不包含 `other`。
2. 工具解析、别名归一化、能力声明、资产来源、部署目标、指令生成和生命周期刷新必须由单一 Adapter Registry 驱动；`init`、`adopt`、`sync`、`launch` 不得继续各自维护宿主枚举分支。
3. 每个 Adapter 必须显式声明是否支持 instructions、skills、commands、agents、plugin、SessionStart 与 PreToolUse；调用方只消费能力，不根据宿主名称推断能力。
4. 现有 `claude-code`、`opencode`、`codex`、`cursor`、`other` 以及历史单值配置必须保持兼容；未知工具仍 fail loud，不得静默回退到 Cursor。

### ZCode 资产与协议要求

1. ZCode 插件必须使用 `.zcode-plugin/plugin.json` 作为首选清单，并提供 `skills/<name>/SKILL.md`、`commands/*.md`、必要的 `agents/*.md` 与自动发现的 `hooks/hooks.json`；不得把项目级 `.zcode/config.json` 当作团队 Hook 分发入口。
2. 根 `AGENTS.md` 继续通过 `OPENLOGOS:BEGIN` / `OPENLOGOS:END` 托管片段维护。ZCode 仅保证读取工作区根 `AGENTS.md`，因此所有关键方法论约束必须在该托管片段内自足，不依赖子目录 AGENTS、`@include` 或 `CLAUDE.md`。
3. SessionStart 与 PreToolUse 必须由插件 Hook 调用宿主无关 Node.js runtime。输入同时接受 ZCode camelCase 与 Claude Code snake_case 别名；输出使用 ZCode `hookSpecificOutput` 协议。
4. PreToolUse 拒绝必须同时返回 `permissionDecision: "deny"` 与非空原因，并以退出码 2 形成阻断捷径；输入非法、项目状态不可判定或 guard 求值异常时必须 fail closed，不能以 Hook 可恢复失败绕过写入门禁。
5. 插件安装目录与用户配置、项目自有 Skills/Commands/Agents 必须分属不同所有权边界；同步只能更新 OpenLogos 托管资产，不得删除、覆盖或吸收用户资产。

### 场景验收条件

#### S01 初始化

- `--ai-tool zcode` 能生成 `logos.config.json`、根 `AGENTS.md` 托管片段、ZCode 插件清单、Skills、Commands、Agents 与 Hooks；输出逐项报告目标路径。
- `--ai-tool all` 包含 ZCode 且重复执行幂等；既有四个宿主的路径、文案和资产字节语义保持兼容。
- 任一托管 marker 不完整或 ZCode 目标路径与用户资产冲突时，初始化在覆盖前失败，并列出冲突路径。

#### S08 同步

- `sync` 依据 Adapter Registry 刷新 ZCode OpenLogos 资产与 launched/initial 指令变体，保留插件目录内非 OpenLogos 文件及根 `AGENTS.md` 托管片段外内容。
- 同步成功后才刷新 `.openlogos-sync.json`；ZCode 资产复制、Hook 配置或原子替换任一步失败时，版本戳保持原值。

#### S09 变更生命周期

- 新 ZCode session 的 SessionStart 能注入当前 module、active change、proposal step 和该阶段可写范围；已有会话不要求热刷新，资产更新后以新 session 验证。
- PreToolUse 对 Write/Edit/Bash 等写入工具执行与现有 guard 相同的 proposal-step allowlist；无 guard、越界目标、路径解析失败和状态解析失败均不得放行。

#### S14 launched 刷新

- `launch` 通过注册表选择 ZCode Adapter，刷新 launched 指令、Skills、Commands、Agents 和插件 Hook；normal/adopted 既有门禁语义不变。
- 已 launched 的 adopted 模块重复执行时幂等收敛，不复制 Hook、不重复注册插件、不改变用户资产。

#### S20 存量接入

- `adopt --ai-tool zcode` 在保留既有根 `AGENTS.md`、`.zcode` 配置与用户插件资产的前提下部署 OpenLogos ZCode 插件，并继续直接引导首个 change。
- 大小写变体、残缺托管 marker、同名非 OpenLogos 插件和不可写目标必须在写入前诊断；失败不得留下半部署插件或伪造接入完成信息。

### 部署与非目标

- 本能力必须经 staging 真实 npm tarball 安装和真实 ZCode 客户端新 session 验证；smoke 覆盖插件发现、Skills/Commands、SessionStart、PreToolUse deny、幂等同步和既有宿主回归。
- 不涉及数据库迁移，不新增 HTTP/RPC/消息 API。
- 本提案不实现 Qoder、TraeCode CLI 或 WorkBuddy，也不授权 npm publish、Git tag、GitHub Release、官网发布或 git push。

## Qoder 完整宿主集成需求

### 用户价值

OpenLogos 使用者应能在 `init`、`adopt`、`sync` 与 `launch` 中选择 Qoder，并获得与现有宿主同等级的根指令、Skills、Commands、Agents、SessionStart 阶段上下文和 PreToolUse 写入硬门禁。接入 Qoder 不得要求用户理解宿主分支，也不得改变未选择 Qoder 的历史配置与既有宿主行为。

### P02 公共宿主能力要求

1. AI 工具规范值新增 `qoder`；标量、数组和 `all` 均须支持，`all` 以 Registry 稳定顺序包含 Qoder 且排除 `other`。
2. Qoder capability 必须显式声明 instructions、skills、commands、agents、plugin、sessionStart、preToolUse；生命周期命令只能按能力消费，不得按宿主名推断。
3. Qoder 模板必须随真实 npm tarball 分发；源码树存在但 tarball 缺失任一声明资产时，构建或部署预检失败。
4. 既有 Claude Code、OpenCode、Codex、Cursor、ZCode 的规范值、目标路径、配置合并与输出契约保持兼容；未知值继续 fail loud。

### Qoder 资产与 Hook 协议要求

1. 插件使用 `.qoder-plugin/plugin.json`，并提供 `skills/<name>/SKILL.md`、`commands/**/*.md`、必要 `agents/*.md`、`hooks/hooks.json` 与共享 Node.js runtime；manifest 与约定目录不得造成同一组件重复加载。
2. Hook 命令通过 `QODER_PLUGIN_ROOT` 定位 runtime。OpenLogos 不覆盖 Qoder 用户 settings、不同 identity 插件、未知文件或根 `AGENTS.md` 托管片段外内容。
3. `SessionStart` 输出合法 `hookSpecificOutput`，其中 `hookEventName` 为 `SessionStart`、`additionalContext` 非空并与当前磁盘状态一致。
4. `PreToolUse` 接收 Qoder 官方 `session_id`、`cwd`、`tool_name`、`tool_input` 等字段；allow 输出 `permissionDecision: "allow"`，deny 输出 `permissionDecision: "deny"`、非空 `permissionDecisionReason` 并以 exit 2 阻断。
5. 非法 JSON、缺失必需字段、未知潜在写工具、路径穿越/symlink 逃逸、状态矛盾或决策异常必须 fail-closed；其它非零退出不得被计为安全阻断成功。

### 场景验收条件

#### S01 初始化

- `--ai-tool qoder` 生成配置、根 AGENTS 托管片段和完整 Qoder 插件资产；`--ai-tool all` 包含 Qoder，重复规划幂等。
- 任一模板缺失、manifest 非法、owner 冲突或 marker 残缺时，在覆盖用户资产前失败并报告精确路径。

#### S08 同步

- `sync` 经 Registry 只刷新 OpenLogos 托管的 Qoder 资产，保留 Qoder settings、用户插件和未知文件。
- 只有全部 Adapter 成功后才刷新 `.openlogos-sync.json`；Qoder 暂存、替换或读回失败时回滚且版本戳不变。

#### S09 变更生命周期

- 新 Qoder CLI session 的 SessionStart 注入 module、active change、`proposal_step`、精确可写范围和下一确认点。
- 每次 PreToolUse 重新读取磁盘事实；delta-writing 只允许当前提案 delta/tasks，ready-to-merge 立即收紧，源码、提案外路径和解析异常均 deny。

#### S14 launched 刷新

- `launch` 经 Registry 刷新 Qoder launched 指令、Skills、Commands、Agents 与 Hooks，全部 Adapter 成功后才提交 lifecycle。
- adopted + launched 重复执行幂等；用户 settings、插件和 AGENTS marker 外内容字节不变。

#### S20 存量接入

- `adopt --ai-tool qoder` 在保留既有 AGENTS、Qoder settings 与非 OpenLogos 插件的前提下部署完整资产，并继续直接引导首个 change。
- 冲突或中途失败不得留下半套 logos、插件、配置或伪造接入完成信息。

### 部署与非目标

- 必须由本提案真实 tarball 与真实 Qoder CLI 新 session 在隔离 staging 验证插件发现、Skills/Commands/Agents、SessionStart、PreToolUse allow/deny、sync/launch 幂等和既有宿主回归。
- 不新增 HTTP/RPC/消息 API，不涉及数据库迁移。
- 不实现 TRAE/TraeCode、WorkBuddy 或其它新宿主；不授权 npm publish、Git tag、GitHub Release、官网/Cloudflare 部署或 `git push`。

## WorkBuddy 完整宿主集成需求

### 用户价值

OpenLogos 使用者应能在 `init`、`adopt`、`sync` 与 `launch` 中选择 WorkBuddy，并获得与既有宿主同等级的指令、Skills、Commands、Agents、SessionStart 上下文和 PreToolUse 写入硬门禁。接入不得要求 OpenLogos 读取或改写 WorkBuddy 原生记忆，也不得改变未选择 WorkBuddy 的历史配置和既有宿主行为。

### P02 公共宿主能力要求

1. AI 工具规范值新增 `workbuddy`；标量、数组和 `all` 均须支持，`all` 按 Registry 稳定顺序包含 WorkBuddy 并排除 `other`。
2. WorkBuddy capability 必须显式声明 instructions、skills、commands、agents、plugin、sessionStart、preToolUse；生命周期入口只消费能力，不得按宿主名推断。
3. WorkBuddy 插件模板及 runtime 必须进入 `0.13.28` 真实 npm tarball；源码存在但制品缺少任何声明资产时，构建或部署预检失败。
4. Claude Code、OpenCode、Codex、Cursor、ZCode、Qoder 的规范值、目标路径、配置合并和输出契约保持兼容；未知工具继续 fail loud。

### WorkBuddy 资产、记忆与 Hook 要求

1. 原生插件使用 `.workbuddy-plugin/plugin.json`，并提供 `skills/`、`commands/`、必要的 `agents/`、`hooks/hooks.json` 与共享 Node.js runtime；Hook 不写入技能 frontmatter。
2. Hook 命令以 `${CODEBUDDY_PLUGIN_ROOT}` 定位 runtime，不虚构 WorkBuddy 专属环境变量，不硬编码用户安装目录。
3. WorkBuddy 原生记忆属于宿主和用户。OpenLogos 不读取、写入、清空、迁移或把它当作授权状态；同步、接入和回滚前后原生记忆必须保持不变。
4. `SessionStart` 只从项目磁盘事实生成 module、active change、`proposal_step`、可写范围和下一确认点，不读取个性化记忆，输出不构成授权。
5. `PreToolUse` 每次调用重新读取 guard 与提案状态。allow 返回 `permissionDecision: "allow"`；deny 返回 `permissionDecision: "deny"`、非空原因并以退出码 2 阻断。
6. OpenLogos 只拥有自身插件 identity 和托管片段；WorkBuddy settings、其它插件、项目自有资产和原生记忆均须保留。

### 场景验收条件

#### S01 初始化

- `--ai-tool workbuddy` 生成配置、托管指令和完整原生插件资产；`--ai-tool all` 包含 WorkBuddy，重复规划幂等。
- 模板缺失、manifest/Hook 非法、owner 冲突或 marker 残缺时，在覆盖用户资产前失败并报告精确路径。

#### S08 同步

- `sync` 只刷新 OpenLogos 托管的 WorkBuddy 资产，保留 settings、其它插件、未知文件和原生记忆。
- 只有全部 Adapter 成功后才刷新 `.openlogos-sync.json`；WorkBuddy 暂存、替换或读回失败时回滚且版本戳不变。

#### S09 变更生命周期

- 新 WorkBuddy session 的 SessionStart 注入当前磁盘状态；已有会话不承诺热刷新。
- PreToolUse 覆盖 CLI 与桌面端潜在写工具别名；无 guard、越界路径、未知潜在写工具、解析失败和决策异常均 fail-closed。

#### S14 launched 刷新

- `launch` 经 Registry 刷新 WorkBuddy launched 指令、Skills、Commands、Agents 与 Hooks；全部 Adapter 成功后才提交 lifecycle。
- adopted + launched 重复执行幂等，用户 settings、插件、项目资产和原生记忆保持不变。

#### S20 存量接入

- `adopt --ai-tool workbuddy` 在保留既有项目指令、settings、用户插件和原生记忆的前提下部署 OpenLogos 插件，并继续引导首个 change。
- 冲突或中途失败不得留下半套配置、插件或伪造接入完成信息。

### 部署与非目标

- 必须使用本提案构建的 `0.13.28` 真实 npm tarball，在隔离 staging 的 WorkBuddy 5.3.5+ 新会话验证插件发现、组件、SessionStart、PreToolUse allow/deny、记忆零写入、幂等与回滚。
- 不新增 HTTP/RPC/消息 API，不涉及数据库迁移，不实现公开发布。
- 本提案不授权 npm publish、Git tag、GitHub Release、官网部署或 `git push`。

## TRAE 国际版/CN non-deployable 需求

### 用户价值与安全底线

OpenLogos 必须如实区分“宿主存在上下文扩展能力”和“宿主可部署 fail-closed hard guard”。在 TRAE 国际版与 CN 未共同证明内置写工具能被项目资产于执行前可靠阻断时，用户不得看到 TRAE 已受支持、可部署或已被 `all` 覆盖的声明，避免软提示被误认为安全边界。

### P02 宿主选择要求

1. `AiToolAdapterRegistry` 不得包含规范 id `trae` 或相关别名；`all` 继续稳定展开现有七个可部署宿主并排除 `other`。
2. CLI 帮助、交互选择、结构化支持列表和未知值错误不得展示 TRAE 为支持项；显式输入 `trae` 必须按未知或不支持宿主 fail loud，且不得写出任何 TRAE 托管资产。
3. 不得创建空 capability、non-deployable 占位 Adapter 或按宿主名写入特殊分支。
4. 既有 Claude Code、OpenCode、Codex、Cursor、ZCode、Qoder、WorkBuddy 的规范值、稳定顺序、配置兼容和资产行为保持不变。

### 能力与所有权要求

1. TRAE Rules、Skills、自定义 Agent 与 MCP 只视为上下文或扩展能力；不能证明内置 `Write`、编辑或命令工具在执行前受 OpenLogos hard guard 控制。
2. TRAE 原生记忆、settings、账号、用户 Rules/Skills/Agents/MCP、Commands 和未知文件归宿主或用户所有。OpenLogos 不读取正文、不写入、不迁移、不清理，也不将其用作授权状态。
3. 不建立 TRAE `PreToolUse` normalizer、wrapper、模板或共享 `GuardDecisionService` 映射；项目 Hook 文件存在、用户人工确认或 MCP 拒绝均不能替代 hard enforcement。

### 真实客户端门禁与重新开启条件

- TRAE 国际版 `3.5.91` 与 CN `3.3.93` 的真实内置写入均在项目 `PreToolUse` 未执行时改变目标字节，当前能力状态为 **BLOCKED**。
- 未来新提案必须让两个受支持客户端在隔离工作区共同通过完整 fail-closed 矩阵，包括 allow、deny、越界、路径穿越、symlink、未知潜在写工具、损坏输入、runtime 缺失、状态矛盾和超时。
- 每个 deny 均须证明：工具没有执行、非空理由可见、目标 SHA-256 不变；项目级 guard 还须在不静默修改用户信任状态的条件下可部署并可靠启用。

### 版本、部署与非目标

- 目标 OpenLogos 版本为 `0.13.29`；本需求只记录不支持结论，不产生 TRAE 代码或制品。
- 因能力门 BLOCKED，不构建或安装用于 TRAE 的 `0.13.29` staging tarball，不触发 `0.13.28` 回滚，不执行 smoke 或公开发布。
- 不新增 HTTP/RPC/消息 API，不涉及数据库或数据迁移。

## TRAE 本地负向部署与 Smoke 需求

### 用户价值与范围

OpenLogos 必须用真实安装制品证明 TRAE non-deployable 合同没有只停留在源码测试。部署对象是 OpenLogos CLI `0.13.29` 候选 npm tarball，而不是 TRAE Adapter；验证环境只能是一次性 `local-isolated`，不得触达真实用户 HOME、全局 npm、真实项目或 TRAE 客户端状态。

### S01 候选安装态初始化要求

1. runner 必须从 `OPENLOGOS_TRAE_LOCAL_TARBALL` 安装版本精确为 `0.13.29` 的真实 tarball，记录包名、版本、清单、大小、SHA-256 和实际 `openlogos` 入口；入口必须解析到一次性 npm prefix。
2. 安装态执行显式 `init --ai-tool trae` 时，必须在配置、logos 目录或任何资产首次写入前以未知/不支持宿主失败；错误支持列表只含既有七宿主。
3. 安装态执行 `init --ai-tool all` 时，只初始化 Claude Code、OpenCode、Codex、Cursor、ZCode、Qoder、WorkBuddy，顺序稳定且不创建 TRAE Adapter、Rules、Skills、Agent、Hook、MCP、记忆或其它 `.trae/**` 资产。
4. 每条负向路径须保存退出码、脱敏 stderr、写入计划摘要和 fixture 前后文件清单/SHA-256；失败不得被 `skip` 或“客户端已安装”替代。

### S08 候选安装态同步要求

1. `sync` 的 `all` 展开、资产计划和结果必须继续只含既有七宿主；不得因发现 TRAE 国际版/CN、登录状态或工作区已有 `.trae/**` 而改变 Registry。
2. 手工配置含 `trae` 时，必须在总事务及版本戳写入前 fail loud，不提交其它宿主的部分同步。
3. 预置的 `.trae/**`、settings、账号占位、`enabled_folders`、Rules、Skills、Agents、Hooks、MCP、原生记忆和未知文件不得进入扫描、计划、暂存、备份、删除或回滚集合；只比较不透明文件清单与 SHA-256，不读取记忆正文。
4. `init` 与 `sync` 的严格配置失败、七宿主成功和用户边界证据须来自 tarball 内 CLI，禁止 workspace link 或源码入口。

### S19 本地部署后负向 Smoke 要求

1. `openlogos smoke --env local-isolated` 只能在该提案 `[deploy]` 全部完成并存在同环境 `DEPLOY_DONE` 后执行；缺失、环境不一致或部署决策冲突均不得产生 `SMOKE_PASS`。
2. dispatcher 必须发现并实际执行 SMOKE-core-124～SMOKE-core-129；每个结果写入合法 JSONL，至少包含 `id`、`status`、`timestamp`、`duration_ms`、`environment="local-isolated"`、候选 tarball SHA-256 和脱敏证据路径。
3. 任一用例缺失、skip、fail、reporter 缺失、审计链不完整或用户边界哈希变化，整个 smoke Gate 为 FAIL。
4. runner 不启动 TRAE 内置写/编辑/命令工具，不重新运行失败的 capability 矩阵；wrapper 直调、文件存在、UI 或软控制均不得被标记为 PASS。

### 制品、回滚与公开副作用要求

- `cli/package.json`、`cli/package-lock.json` 与随包插件 manifest 的候选版本必须一致为 `0.13.29`。
- `OPENLOGOS_TRAE_ROLLBACK_TARBALL` 必须是版本精确为 `0.13.28`、可离线安装且 SHA-256 可追溯的真实 tarball。
- 同一隔离 prefix 必须实际完成 `0.13.29 → 0.13.28 → 0.13.29`；每一步核对版本与入口，最终重新执行最小 TRAE 排除检查。
- 任一 build/test/pack、安装、版本、隔离、回滚或恢复步骤失败，部署失败且不得写 `DEPLOY_DONE`。
- 全流程不得执行 npm publish/dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 `git push`。

### 验收追溯

- S01：UT-S01-128、ST-S01-26、SMOKE-core-124～SMOKE-core-126。
- S08：UT-S08-37、ST-S08-27、SMOKE-core-127～SMOKE-core-128。
- S19：UT-S19-10～UT-S19-11、ST-S19-09、SMOKE-core-124～SMOKE-core-129。

## S32/S39 测试变更 ID 语义差异与持久化要求

### 用户价值

多切片提案的代码切片必须只拥有本次真实新增或修改的测试，不能因为 `MODIFIED` Delta 完整携带历史表格行，就把未变化的基线测试错误提升为本次交付范围。规格合并完成后，即使没有 Git 历史或进程已经重启，OpenLogos 仍应从自身持久化事实得到相同的测试变更集合。

### 集合与所有权要求

设 `D` 为合并后正式测试规格中全部真实 UT/ST/SMOKE ID，`C` 为本次新增或语义修改的 ID，`R` 为本次删除的 ID，`B = D - C` 为未修改基线，`O` 为全部切片 `owned_test_ids` 的并集：

```text
O = C
C ∩ R = ∅
∀i≠j: owned(slice_i) ∩ owned(slice_j) = ∅
```

- 同 ID 前后规范化测试定义相同，必须留在 `B`，不得进入 `C/O`。
- 同 ID 前后定义不同，必须进入 `C`，即使它不是新 ID。
- 后态新增 ID 必须进入 `C`。
- 前态存在而后态不存在的 ID 只进入 `R`；删除项不要求在后态定义，也不得塞入 `O`。
- ID 在正式测试 target 之间迁移视为修改。

### 正常：merge 时固化语义差异

- **GIVEN** `merge-apply` 已校验正式测试 target 的 before 字节与 prepared final 字节
- **WHEN** apply 在任何正式写入前解析并比较两侧结构化测试定义
- **THEN** 生成版本化、稳定排序、带 target identity 与完整性哈希的 `openlogos/test-change-set@1`，并随 `SPEC_MERGED` 在同一事务原子落盘

### 正常：所有消费者同源

- **GIVEN** `SPEC_MERGED.test_change_set` 有效
- **WHEN** `status`、`next`、`change-lint`、测试切片 validator 或 `verify` 计算切片状态
- **THEN** 它们必须从同一 canonical reader 取得 C/R，禁止重新扫描 Delta 出现集合或依赖 Git `HEAD^`

### 事故回归：完整 MODIFIED 不扩大 C

- **GIVEN** 测试 Delta 原样携带 `UT-S10-121`～`UT-S10-128`、`ST-S10-36`～`ST-S10-39`，修改 `UT-S10-129`，并新增 `UT-S10-137`～`UT-S10-140`、`ST-S10-44`
- **WHEN** OpenLogos 计算语义 change set
- **THEN** `C` 必须精确为 `UT-S10-129`、`UT-S10-137`～`UT-S10-140`、`ST-S10-44`；12 个原样历史 ID 均留在 baseline

### 异常：change set 自身不可信

- **GIVEN** change set 缺失、schema 不支持、payload hash 失配或 target after identity 漂移
- **WHEN** 任一切片状态消费者运行
- **THEN** 保守阻塞并输出精确 `test-slice-change-set-*` violation；不得把该状态误派给只能重建 `TEST_SLICE_MANIFEST.json` 的 slice-planner，不得启动 runner、写 Gate/loop/checkpoint 或消耗 repair budget

### 恢复边界

- change set 有效、slice manifest 缺失/非法/漂移时，继续进入既有 `plan-slices` recovery。
- legacy marker 已有合法 final `VERIFY_PASS` 时不因升级回退。
- `type=no_delta_spec_complete` 且磁盘确无 mergeable delta 时，可可信派生 `C=[]、R=[]`。
- 旧活跃 marker 无可信 before snapshot 时不得伪造 change set；迁移需另行明确流程。

### 版本与部署验收

- CLI、lockfile、随包插件 manifest 与真实 tarball 版本统一为 `0.13.30`。
- verify 通过并获得部署授权后，只安装到本机 npm 全局环境；以固定、可校验的 `0.13.29` tarball 回滚并恢复 `0.13.30`。
- 安装态 smoke 必须覆盖事故六 ID、O=C 反例、removed 独立语义、无 Git 重启、篡改拒绝和实际回滚。
- 禁止 `npm publish`、dist-tag、Git tag、GitHub Release、官网部署与 `git push`。

### 非目标

- 不修改 RunLogos 对 invalid/missing/stale manifest 的消费与 recovery 派发。
- 不降低唯一归属、selector、spec target、fingerprint、checkpoint 或 final verify 硬门。
- 不把 Delta 中“出现过”的 ID 当作语义修改证明。

### 用户问题与价值

当 Agent 已写完 proposal/tasks，但模板、Skill、lint 与状态派生使用不同完成判据时，用户会同时看到“检查通过”和“仍在 writing”的矛盾结论。OpenLogos 必须提供一个可由 CLI 独立证明、可精确修复、可供宿主消费的 Plan Package 完成合同，避免用户承担内部收敛成本。

### 需求范围

- **S09** 创建 launched change 时，中文和英文 proposal/tasks scaffold 必须与完成判据同源；需要代码的 plan 只保留空 `[code]` 标题，不生成代码 checkbox。
- **S35** `change-lint` 必须把 Plan Package 完整性作为 L0 硬门，并输出结构化问题。
- **S11** `status` 必须显示与 L0 同源的 ready、tasks 三态与问题列表。
- **S05** `next` 必须只在同一 evaluator 判定 ready 时进入 `ready-to-delta`，并自描述宿主完成检查。
- **S08** `sync` 必须让项目托管 Skill、模板和插件资产携带可核验的合同版本与内容 hash。

### 正常：合法 plan 四方一致

- **GIVEN** 活跃 launched change 尚无 Delta、无 `PLAN_APPROVED`，proposal canonical 章节唯一且非空，tasks 的 `[delta]/[deploy]` 已规划且 `[code]` 为空锚点
- **WHEN** 分别运行 `change-lint --format json`、`status --format json`、`next --format json` 与 flow derive
- **THEN** `change-lint.data.pass=true`、`plan_package.ready=true`、`status.plan_state.plan_ready=true`、`next.proposal_step=ready-to-delta`，且四方完成问题均为空

### 异常：proposal 必需章节非法

- **GIVEN** proposal 缺少、重复、改名、留空或仍含占位的 canonical 章节
- **WHEN** 任一完成消费者求值
- **THEN** plan 不得 ready；问题必须指出 `code/path/section_id/message/fix_hint`，能定位时还应包含 `line/actual/expected`

### 异常：tasks 阶段语义非法

- **GIVEN** plan 阶段仍有模板 checkbox、提前写入 `[code]` 切片，或代码必需提案缺少 `[code]` 标题
- **WHEN** L0 求值
- **THEN** 返回稳定、可操作的问题；不得把空 `[code]` 误判为无需代码，也不得把 plan-ready 与 merge 后 slices-ready 混为一谈

### 正常：宿主可独立验证完成

- **GIVEN** `next_node.dispatch` 指向 proposal/tasks producer
- **WHEN** `next --format json` 输出 dispatch
- **THEN** dispatch 携带 completion command、JSON Pointer 期望和目标 `proposal_step`；宿主无需解析 Markdown 或相信 Agent 自然语言

### 正常：托管资产可核验

- **GIVEN** npm 包、插件、Codex cache 或项目 sync 资产包含 change-writer 与 proposal/tasks 模板
- **WHEN** 构建、安装或 sync 完成
- **THEN** 可通过 package version、plan contract version 与 SHA-256 manifest 证明资产一致；同一 semver 不允许静默对应不同内容

### 兼容与只读要求

- 已存在 `PLAN_APPROVED`、`SPEC_MERGED`、`MERGED` 或 `VERIFY_PASS` 的历史提案不得因新模板规则回退。
- 仍处于 writing 的旧提案按新合同诊断，但 change-lint/status/next 不自动改写内容、写 marker 或代替审批。
- 中英文项目共享语义 section ID 与 issue code，只由 locale 决定 canonical 标题。
- 旧宿主或旧 CLI 无法证明完成时必须保守提示升级/sync，不得自行维护影子 parser。

### 正常：历史重复测试 ID 可在原子合并中收敛

- **GIVEN** 某个被触及测试规格的合并前基线误含同一测试 ID 的多条结构化定义
- **AND** prepared 最终态已把这些定义收敛为全局唯一 ID，且保留定义可与任一历史候选逐字段匹配
- **WHEN** merge-apply 构造语义 before/after test change set
- **THEN** before 重复不得先于 after 校验形成不可修复死锁；匹配保留项视为未变，重编号项按新增 ID 进入 changed 集合
- **AND** before 中无法可靠归一化的历史歧义行不得阻断收敛，但不参与候选匹配，使 after 对应定义保守进入 changed
- **AND** prepared after 仍含重复、歧义表格或非法 UTF-8 时继续 fail-closed，整批零正式写入

### 非目标

- 不在 OpenLogos 实现 RunLogos WorkUnit 自动重试、UI 状态或自然语言裁决。
- 不新增 HTTP API、数据库、第三套宿主 Markdown parser 或隐式审批。
- 本需求不授权部署、smoke、公开发布或 git push。

## S05/S09/S11/S16/S19/S39 消费者合同完成要求


### 用户问题与目标

RunLogos 不能依赖 OpenLogos 内部磁盘结构，也不能自行发明 staging、动作或 Git 提交规则。OpenLogos 必须让公共 0.14.0 CLI 合同足以独立完成内容生产、取消、合并、恢复和精确提交。

### 范围

- S05：next 只给出真实可执行的事务动作。
- S09：Agent 只写 OpenLogos 签发的 staging path；CLI 独占正式写入与提交闭包。
- S11：status 只读公开完整 slot descriptor、终态和 receipt。
- S16：schema/hash/golden JSON 冻结全部消费者字段。
- S19：修正 candidate 必须真实 pack/install/self-check/回滚。
- S39：payload、receipt、marker 与 commit 白名单形成无环闭包。

### 验收条件

1. 每个必需 Agent slot 公开稳定 `slot_id`、opaque `target_ref`、项目根相对 `staging_path`、`content_encoding=utf8-raw`、`max_bytes` 与 `write_protocol=atomic-rename`。
2. `submit-content --slot --file` 仅接受该 slot 的声明 staging path；逃逸、symlink、额外路径、空文件、超限、非法 UTF-8 与 hash 漂移在正式写入前拒绝。
3. completed receipt 公开 change/module/plan/transaction identity、changed/created paths、逐 payload final hash、metadata/test-change-set/SPEC_MERGED 摘要和精确 `commit_paths`。
4. completed projection 的 `artifact_hashes` 覆盖 receipt/marker；它与 receipt 内 `final_hashes` 互斥且并集精确覆盖 `commit_paths`。
5. `abort` 命令与 action 枚举一一对应；成功后 `phase=failed`、`classification=aborted`、动作清空、receipt=null，重复 abort 返回同一 `aborted_at`。
6. 普通 fatal failed 不暴露 abort；仅 recovery_required 可暴露 recover；未知 action/schema/hash 一律 fail closed。
7. 修正后 candidate 保持未公开的 0.14.0 identity，但旧 tarball/schema/contract hash 失效并重新冻结。
8. RunLogos 只凭公共 envelope 完成真实 E2E，不读取内部 receipt/journal，不手工写 target/marker，不预造 completed transaction。

### 非目标

不新增 HTTP API、数据库、页面，不授权 npm publish、tag、GitHub Release、官网发布或 git push。

## S19 0.14.1 本地全局 patch 候选验收要求

### 背景与用户价值

当前仓库已包含 0.14.0 之后完成的 merge transaction 消费者合同修正，但本机全局入口与随包版本身份仍为 0.14.0。用户需要把当前仓库的完整代码和受管资产冻结为真实 `@miniidealab/openlogos@0.14.1` npm tarball，并用该 tarball 替换本机全局安装，以便后续命令实际消费当前实现，而不是继续运行旧候选或仓库源码入口。

本次交付只产生本地 patch candidate，不构成公开发布。成功状态必须由真实 tarball、全局命令解析、版本/资产一致性与可恢复回滚共同证明，不能用改写文件名、`npm link`、`node cli/dist/index.js` 或历史 smoke 结果替代。

### 验收条件

| AC ID | GIVEN | WHEN | THEN |
|---|---|---|---|
| S19-AC-01 | 当前全局 `openlogos` 精确为 0.14.0，仓库 candidate 已完成 0.14.1 版本同步并通过测试与构建 | 从 `cli/` 执行真实 `npm pack` | tarball 的包名、版本、入口、文件清单、SHA-256、五类插件 manifest 与 `asset-manifest.json` 均可追溯到同一 0.14.1 candidate |
| S19-AC-02 | 0.14.1 tarball 身份已经冻结，且部署前 0.14.0 的命令路径、package root、安装来源与可复制回滚制品已经记录 | 从固定 tarball 安装到本机 npm 全局 prefix，并在新 shell 中重新解析命令 | `command -v openlogos` 与 realpath 指向目标全局安装，`openlogos --version`、package/plugin/asset manifest 和 candidate 证据均精确为 0.14.1，不允许 workspace link、源码入口或旧 shell cache |
| S19-AC-03 | 0.14.1 已从真实 tarball 安装到全局环境 | 运行安装态最小 smoke | 版本与制品身份、merge transaction 公共消费者合同和 reporter 结果全部通过；任一 ID 缺失、skip、fail、证据漂移或结果归属错误时不得产生 `SMOKE_PASS` |
| S19-AC-04 | 已保留固定的 0.14.0 回滚来源与 0.14.1 candidate tarball | 安装、自检、smoke 或回滚演练任一步失败，或执行 `0.14.1 → 0.14.0 → 0.14.1` 恢复演练 | 全局入口最终回到明确版本且路径/版本/制品 SHA 一致；失败时停在可诊断状态，不留下混合资产，不执行 npm publish、dist-tag、Git tag、GitHub Release、官网部署或 git push |

### 范围与非目标

- patch candidate 只更新当前 package identity、候选证据与安装态覆盖，不改变 `openlogos/merge-transaction@1`、status/next contract 或用户项目文件格式。
- 0.14.0 中描述 breaking cutover 的历史语义、兼容 fixture 和归档证据保持原样；只有代表“当前 candidate”的版本常量、断言和 runner 更新为 0.14.1。
- 本次不访问 npm registry 进行发布，不创建或推送 tag，不创建 GitHub Release，不部署官网，也不推送 Git 远端。

### 追溯

- 场景：S19 0.14.1 本地全局 patch 候选分支。
- 单元/场景测试：UT-S19-22、UT-S19-23、ST-S19-15。
- 部署后 smoke：SMOKE-core-157、SMOKE-core-158、SMOKE-core-159。

## S08/S09/S11 项目 YAML 结构化写入与降级可见性要求

### 用户问题与价值

`openlogos init` 产出的 `logos-project.yaml` 模板把资源索引写成空 flow sequence（`resource_index: []`），而 `openlogos sync` 的补录步骤按正则在 `conventions:` 前拼接 block sequence 条目。两者相遇即产出无法被任何符合规范的解析器读取的 YAML——包括 CLI 自身捆绑的解析器。这条路径在「init 建项目 → 放入任意可识别文档 → sync」三步内必然触发。

损坏之后 CLI 不报错：解析失败走恢复分支，恢复器只抢救 `modules` / `scenarios` / `deployment_gates`，`resource_index` 整块被丢弃；而降级诊断在人类可读通道几乎无出口，`status` / `next` 的输出与健康项目无法区分。CLI 生成的 `AGENTS.md` / `CLAUDE.md` 明确指示 AI 先读该文件理解资源索引，于是 AI 在索引为空的情况下继续工作，人与 CLI 都收不到任何信号。

同一根因还有第二个投影：GUI 项目的 flow overlay 由 CLI 写入时硬编码内置模板内容版本字面量，与 loader 维护的版本映射失同步，导致 CLI 刚生成的文件立刻被 CLI 自己告警，真告警被稀释到不可用。

用户需要的是：程序化写入项目正式 YAML 后文件必须仍可解析；一旦降级，必须在人看得见的通道说出来；CLI 自己生成的文件不得一出生就触发自己的告警。

### 核心需求

1. 任何程序化写入 `logos-project.yaml` 的路径，写回后的文件必须能被 CLI 捆绑的 YAML 解析器无异常解析；写入端不得按正则猜测目标键的当前 YAML 形态。
2. 资源索引补录必须同时正确处理三种既有形态：空 flow sequence（`resource_index: []`）、空 block（`resource_index:`）与键缺失；三者补录后均须可解析，且既有条目、其它顶层键与注释守恒。
3. 补录保持幂等：已收录路径不重复追加，重复执行不产生键序或注释漂移。
4. `logos-project.yaml` 解析降级（`recovered` 或 `error`）时，`status` 与 `next` 的人类可读输出必须打印可见告警，并点名未被恢复的字段（至少含 `resource_index`）。机器通道既有的诊断字段语义不变。
5. CLI 不得自动改写用户已损坏的 `logos-project.yaml`。降级的处置权归人，CLI 只负责让降级可见并指向重建入口。
6. CLI 写入 flow overlay 时，`extends` 的内容版本必须取自 loader 维护的内置版本映射，不得出现任何字面量版本号；方法论规格文档与测试断言同样不得复制该枚举。
7. 存量 overlay 的内容版本落后时，同步命令在该 overlay 引用的全部 node id 于新版本内置模板中仍可解析的前提下自动提升并提示；任一引用失效则保持原值并保留版本不匹配告警，使该告警重新只指向真正需要人工复核的对象。
8. 修复以新的本地 patch candidate `0.14.5` 交付，当前本机全局 `0.14.4` 是冻结回滚基线；禁止用相同 `0.14.4` 版本号承载不同字节。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-YAMLW-01 | 在真实 `openlogos init` 模板上放入任意可识别文档并执行 `openlogos sync` 后，`logos-project.yaml` 仍可被 CLI 捆绑解析器解析，且新条目以合法 block sequence 形态出现在 `resource_index` 下 |
| AC-YAMLW-02 | 空 flow sequence、空 block 与键缺失三种形态补录后均可解析；既有条目、其它顶层键与注释逐项守恒 |
| AC-YAMLW-03 | 重复执行同步不重复追加已收录路径，且不产生键序或注释漂移 |
| AC-YAMLW-04 | 在解析降级的 `logos-project.yaml` 上执行 `status` 与 `next`，人类可读输出均出现可见告警并点名未恢复字段；健康项目的输出逐字节不变 |
| AC-YAMLW-05 | 在降级项目上执行任何只读命令后 `logos-project.yaml` 字节不变，CLI 不代为改写 |
| AC-YAMLW-06 | CLI 新写出的 flow overlay 经 overlay 解析后不产生版本不匹配告警；产物中不存在字面量内置版本号 |
| AC-YAMLW-07 | 存量落后 overlay 在全部引用可解析时被自动提升且用户自定义 overlay 操作保留；存在失效 node id 时保持原值并继续告警 |
| AC-YAMLW-08 | 固定 `0.14.5` tarball 完成隔离安装与本机全局安装态 smoke，`0.14.4→0.14.5→0.14.4` 往返后各 identity 与 tarball SHA-256 一致 |

### 授权与非目标

- 本节只定义交付合同，不授权 `openlogos merge`、verify、本机全局部署、smoke、archive、公开发布或 git push；每个动作继续使用独立人类确认点。
- 不新增或修改命令、phase、classification 与公共 JSON envelope 的字段结构。
- 不引入自动重建用户资源索引、无条件迁移存量 overlay、或放宽版本不匹配判定来消音告警的做法。

### 追溯

- 场景：S08 同步 AI 工具资产与资源索引、S09 变更生命周期（GUI overlay 注入）、S11 查看阶段进度与活跃变更。
- 测试：UT-S08-43～UT-S08-46、ST-S08-30～ST-S08-31、UT-S09-275～UT-S09-278、ST-S09-108、UT-S11-75～UT-S11-77、ST-S11-44。
- 部署后 smoke：SMOKE-core-169。

## S09/S19 归档事务只读寻址与 smoke 不适用显式声明要求

### 用户问题与价值

`openlogos archive` 把提案目录从 `logos/changes/<slug>` 移动到 `logos/changes/archive/<时间戳>-<slug>`，而 merge transaction 的身份解析只查前者。于是一个已 completed、receipt 齐备、审计价值最高的事务，在归档那一刻起就无法再经公共命令读取：不带 `--slug` 会解析到当前活跃提案的**另一个**事务，带 `--slug` 则直接报「提案不存在」。跨仓对账、事后复核与任何以「终态可重放」为判据的用例都在此断裂。

第一个撞上这堵墙的是 `SMOKE-core-168`。它是常驻 smoke 套件成员，判据钉死在一个具体事务 ID 上；该事务被 apply 并随提案归档后，用例永久失败，且失败原因与其被测能力毫无关系。这与「把易变的外部状态复制进本该稳定的判据」是同一类错误——只不过复制的不是版本号，而是一个会被消费掉的事务 ID。

与此同时，依赖第三方宿主或历史制品的 smoke runner 在环境不具备时**静默退出且不写任何记录**，使「环境不具备所以没跑」与「本该跑却没跑」在账本上完全同形，都表现为 uncovered。已合并的 S19 口径本已规定 runner 要为每个用例写 `pass|fail|skip`、且 skip 表示环境缺少外部依赖——**规格是对的，是实现没有遵守**。

三者叠加，smoke 门禁从「发布前的真实防线」退化为恒红噪声：`SMOKE-core-168` 恒失败、uncovered 恒不为零，Gate 3.8 结构上不可能 PASS。用户需要的是：已终结的变更仍然可被读取与复核，而门禁的红与绿重新反映真实防线状态。

### 核心需求

1. 事务身份的可寻址性不随提案生命周期消失：提案归档后，仍可通过其 slug 只读定位到该提案的事务与 receipt。
2. 归档提案只放行只读动作；`submit-content` / `seal` / `apply` / `recover` / `abort` 等写动作一律 fail-closed 并给出稳定 classification。归档意味着该变更已终结，恢复可读性不得让它重新变成可改写状态。
3. 提案目录的查找逻辑单点收口，消费方（runner、跨仓工具）不得自建第二套查找规则；也不得为读取归档事务而把 guard 指回已归档提案。
4. 一次性迁移 / 恢复类 smoke 用例的判据必须是**可重放的终态断言**，不得要求被测对象处于某个会被消费掉的中间相位。
5. smoke runner 在环境不具备（缺第三方宿主、缺历史制品、缺必需 env）时，必须为其全部 owned 用例写显式 `skip` 记录并携带不适用原因，禁止静默零记录退出，也禁止以伪造 `pass` 填补覆盖。
6. 门禁判据不得为容忍环境缺口而放宽：仍是「存在 fail 即 FAIL、存在 uncovered 即 FAIL」；出路是让不适用变成可审计的 skip，而不是让 uncovered 被接受。
7. 修复以新的本地 patch candidate `0.14.6` 交付，当前本机全局 `0.14.5` 是冻结回滚基线。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-TXADDR-01 | 提案归档后，以其原 slug 只读查询事务，返回的 `transaction_id` 与 `receipt_sha256` 与归档前一致 |
| AC-TXADDR-02 | 未归档提案的解析行为逐字节不变（活跃 guard 与显式 slug 两条既有路径零回归） |
| AC-TXADDR-03 | 对归档提案发起任何写动作均被拒绝，给出稳定 classification，且事务文件与 receipt 字节不变 |
| AC-TXADDR-04 | 提案目录查找逻辑在实现中单点存在；runner 与跨仓消费方不含第二套查找规则 |
| AC-SMOKE-NA-01 | 环境不具备时，runner 为其全部 owned 用例写 `skip` 记录并携带可读的不适用原因；不存在静默零记录退出 |
| AC-SMOKE-NA-02 | 该批用例不再计入 uncovered，且在 JSON 与 `smoke-report.md` 的 `skipped_cases` 中可审计 |
| AC-SMOKE-NA-03 | 真实失败仍判 fail，不得被降级为 skip；伪造 pass 填补覆盖被拒绝 |
| AC-SMOKE-NA-04 | 修复后 `SMOKE-core-168` 由永久失败恢复为可重放通过，Gate 3.8 的结果重新反映真实防线 |
| AC-TXADDR-05 | 固定 `0.14.6` tarball 完成隔离安装与本机全局安装态验证，`0.14.5→0.14.6→0.14.5` 往返后各 identity 与 tarball SHA-256 一致 |

### 授权与非目标

- 本节只定义交付合同，不授权 `openlogos merge`、verify、本机全局部署、smoke、archive、公开发布或 git push；每个动作继续使用独立人类确认点。
- 不新增命令，不改动公共 JSON envelope 的字段结构（`--slug` 与 `skip` 记录均为既有契约要素）。
- 不引入放宽 `isPass`、伪造记录、把 guard 指回已归档提案，或对归档提案开放写动作的做法。

### 追溯

- 场景：S09 变更提案与合并事务生命周期、S19 部署后 smoke 门禁。
- 测试：UT-S09-279～UT-S09-282、ST-S09-109、UT-S19-29～UT-S19-32、ST-S19-18。
- 部署后 smoke：SMOKE-core-170（并复核 SMOKE-core-168）。

## S08 资源索引候选范围与描述推断锚定要求

### 用户问题与价值

`openlogos sync` 重建 `resource_index` 时存在三个互相叠加的缺陷，净效果是：**棕地项目里，CLI 自己要求产出的权威场景文档永远进不了资源索引；而同一份文档在 baseline-seed 事务工作区下的陈旧快照却进了索引，并被描述得与权威文档逐字相同。**

由于 CLI 生成的 `CLAUDE.md` / `AGENTS.md` 明确要求 AI「先读 `logos/logos-project.yaml` 理解资源索引」，这会把 AI 直接导向过期内容，且 AI 从索引上**无法分辨哪个条目是权威**。

三条缺陷各自的性质不同：

1. **候选范围过宽**：`logos/resources/verify/` 被整棵递归，`baseline-seed-runs/<run>/{staging,resolved,backup}/` 这类事务内部工作区连同其中的主文档完整副本一并进入候选集合。这与已合并的 `logos/spec/baseline-closure.md` 冲突——该规范已明文禁止 baseline-seed staging 进入 effective view，而 `resource_index` 正是喂给 AI 的资源视图。
2. **路径判据未锚定**：描述推断规则只有结尾锚、没有起始锚，于是嵌套快照路径中内嵌的那段权威路径会整体命中权威规则，快照因此被贴上与权威文档逐字相同的描述。
3. **权威 kind 无规则**：baseline-seed 把 `scenario-candidates` 定为必需 kind，而场景实现目录的描述规则要求文件名必含 `SXX-`；`scenario-candidates` 按方法论定义就是「尚未分配 SXX 的候选清单」，于是它推断不出描述、永远被跳过。该目录下任何非 `SXX-` 文档同样如此。

用户需要的是：索引里只有权威规格文档，每条描述如实反映其语义，且 CLI 自己定义的产出物一定能被自己的索引识别。

### 核心需求

1. 资源索引的候选集合只包含权威规格文档；事务内部工作区、运行产物与证据包一律不得进入。`logos/resources/verify/` 只收顶层报告文档，其子目录全部排除。
2. 描述推断的路径判据必须从项目根锚定，禁止子串命中。任何嵌套路径（事务工作区、归档、备份、临时拷贝）都不得冒充权威文档的描述。
3. baseline-seed 的每个 kind，其规范产出路径都必须能被描述推断识别；`KIND_ENUM` 与描述规则之间须有测试锚定，防止两者再次漂移。
4. 场景实现目录下的非 `SXX-` 文档必须有兜底描述规则，覆盖该目录的全部合法 kind，而非只为单个文件名开洞。
5. CLI 不得自动删除 `resource_index` 中的既有条目。修复候选范围后污染不再新增；存量条目的处置权归人。
6. 修复以新的本地 patch candidate `0.14.7` 交付，当前本机全局 `0.14.6` 是冻结回滚基线。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-RIDX-01 | `logos/resources/verify/` 的子目录（事务工作区、证据包、部署制品）下的任何文件都不进入候选集合；顶层报告文档仍正常收录 |
| AC-RIDX-02 | 四步复现路径（init → 放两份权威文档 → 放同名 seed 快照 → sync）产出的索引恰含 2 条权威条目、0 条快照条目 |
| AC-RIDX-03 | 每条描述推断规则对权威路径命中、对同名嵌套路径不命中；嵌套路径一律推断为无描述 |
| AC-RIDX-04 | `2-scenario-implementation/` 下的非 `SXX-` 文档（含 `scenario-candidates`）能推断出场景语义的描述，且不被误判为验收报告 |
| AC-RIDX-05 | baseline-seed `KIND_ENUM` 中每个 kind 的规范产出路径均能推断出非空描述；该对齐由测试锚定 |
| AC-RIDX-06 | 既有 `resource_index` 条目在 sync 前后逐字不变，CLI 不代用户删除任何条目 |
| AC-RIDX-07 | 固定 `0.14.7` tarball 完成隔离安装与本机全局安装态验证，`0.14.6→0.14.7→0.14.6` 往返后各 identity 与 tarball SHA-256 一致 |

### 授权与非目标

- 本节只定义交付合同，不授权 `openlogos merge`、verify、本机全局部署、smoke、archive、公开发布或 git push；每个动作继续使用独立人类确认点。
- 不新增命令，不改动公共 JSON envelope 的字段结构。
- 不清理任何项目中既有的过期索引条目，不引入自动剔除机制。
- 不改变资源索引的写入方式（结构化 AST 写入已在前次变更定案），本次只改候选范围与描述推断。

### 追溯

- 场景：S08 同步 AI 工具资产与资源索引。
- 测试：UT-S08-47～UT-S08-50、ST-S08-32～ST-S08-33。
- 部署后 smoke：SMOKE-core-171。

## S05/S35 门禁前置可满足性与规范补救手段可用性要求

### 用户问题与价值

门禁存在一种结构性缺陷：**门禁的前置条件，依赖了该门之后才被允许产出的产物**。当一道门所处状态的定义是「尚未产出任何 delta」，而它的通过条件却要求 delta 已存在时，两个条件不可能同时成立，用户被迫手工伪造 marker 绕过——代价是绕过正常的 gate 派生、丢失审计行，并让下游消费者的输入为空。

2026-09 的 authority closure plan 门死锁即该形态的一个实例（该门已随 L10 一并删除）。缺陷的形状与具体是哪道门无关，因此本节把「门在其所处阶段必须可满足」升格为对**全部门禁**的通用要求，并要求它有可执行的失败信号，而不是靠人逐个复核。

第二个相关问题：规范中列明的补救手段必须在对应校验器里真实可用。规范告诉用户「可以用某小节补救」，而该小节从未接入判定——用户照规范填写也不会被采信，这类文档与实现的背离同样要有回归锁。

### 核心需求

1. **门禁前置条件必须在该门所处状态下可满足**。任何门的通过条件，不得依赖只有通过该门之后才被允许产出的产物。该性质必须由一条遍历门禁全集的断言锁定：为每个阶段构造该阶段的合法最小产物，逐门求判定，任一门在其阶段不可满足即失败并点名是哪道门、哪个阶段。
2. **同类判据只有一个实现**：「是否已完成规格阶段」「合法 marker 名集合」「`proposal_step` 取值集合」各只有一处权威定义，消费方一律调用它，不得内联重写或各列一份。
3. **诊断必须可归因**：每条门禁诊断中须出现导致失败的实体本身（测试 ID / 文件路径 / 字段名 / 章节锚），不得只给「为空、非法或不在」这类无法定位的措辞。
4. 规范中列明的每个补救手段，必须在对应校验器中真实可用。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-PLANGATE-09 | 「该提案是否已完成规格阶段」只有一个判定实现；全部消费方（含 change-lint）对同一提案得到同一结论，legacy `MERGED` 的读法一致 |
| AC-PLANGATE-10 | 每一份对外发布的 schema 中的 `proposal_step` 枚举都由测试锚到唯一注册表；仅靠 sha256 冻结不算锚 |
| AC-PLANGATE-11 | 提案生命周期 marker 的名称只有一处定义；`HISTORICAL_MARKERS` 不得在多处各列一份 |
| AC-MERGEGATE-04 | 门禁全集在其各自阶段均可满足，且该性质由遍历式断言锁定，新增不可满足的门时立刻变红 |

### 授权与非目标

- 本节只定义交付合同，不授权 `openlogos merge`、verify、本机全局部署、smoke、archive、公开发布或 git push；每个动作继续使用独立人类确认点。
- 不新增命令，不改动公共 JSON envelope 的字段结构。
- **不修改** `guard-check` 的 plan 阶段 delta 白名单，**不修改** `flow-spec` §12.4 对 plan 门状态的定义。
- 不引入以手工 marker 绕过 plan-exit 派生的做法。

### 追溯

- 场景：S05 查看下一步建议（`proposal_step` 派生）、S35 提案计划产物左移硬检查（change-lint）。
- 测试：UT-S35-125、UT-S35-126、UT-S35-129、ST-S35-23。

## merge 合规判定单点化与门禁可满足性保障要求

### 用户问题与价值

三处「同一判据存在多份实现」的残余在同一批文件上叠加，共同后果是**判定结果取决于问的是谁**：

1. `merge` 没有复用 `change-lint` 的完整结论，而是抄了一份缩水判据——先用 `closureActive` 决定要不要预检，再用一份 9 个码的白名单过滤违规。于是 `change-lint` 判 FAIL 并点名具体测试 ID 的提案，`merge` 照常放行并写入 `SPEC_MERGED`。同一仓库里另一条 apply 路径（`merge-apply.ts`）的写法是「任一违规即拒绝」——两条准入路径对「这个提案能不能进主规格」给出不同答案。
2. `authority-closure` 是唯一不走 fence-aware 掩码的 YAML 围栏提取器。文档里出现嵌套围栏（如在 markdown 示例块中示意一段 yaml）时，它比其余三处多命中一个围栏，把示意当成重复声明；更严重的是多命中时**静默返回空集**，plan 阶段的 `authority_ref` 容错随之失效，用户只看到一条无法归因的诊断。
3. 测试 ID 语法有四份定义、三种不等价读法。已合并测试规格中 11 个表格首列 ID 不被严格读法接纳——对这些用例的改动**绕过切片归属**，也不进入 verify 的可选集计算。

**收紧准入必然带来新的风险**：让 merge 拒绝更多提案，就可能出现「提案本身没问题却过不了」。这类误伤只有两个来源——门在其所处阶段不可满足，或门依赖提案作者控制不了的外部状态。前者正是本项目已修复过的 plan 门死锁，其能长期潜伏是因为**没有任何自动手段能发现一道门在它自己的阶段不可能过**。因此收紧与防误伤必须同批交付，缺一不可。

### 核心需求

1. **准入判定只有一个实现**：`merge` 对提案合规性的判定必须等于 `change-lint` 的完整结论——无条件运行、不按码过滤、任一违规即拒绝，与 `merge-apply` 路径逐字同源。
2. **阻断必须可归因**：拒绝时逐条输出违规码、文件路径、具体字段与修复指引；禁止只给聚合结论。
3. **诊断必须点名具体对象**：不得输出「为空、非法或不在某集合中」这类无法定位的措辞。
4. **门禁可满足性必须由可执行断言保障**：对每一道门构造「该门所处阶段的合法最小提案」，断言其通过。该保障不得只写在架构文字里。
5. **围栏提取只有一个判据**：全部 YAML 围栏提取器共用同一 fence-aware 掩码；多命中时必须产出可归因诊断，禁止静默降级。
6. **测试 ID 语法只有一个权威**：语法与其具名读法（结构化判定 / 表格首列 / 正文扫描）从单一模块派生；权威语法必须接纳已合并规格中每一个表格首列 ID。
7. **候选 runner 留痕是普遍要求**：全部依赖历史制品的安装态 runner 在环境不具备时必须写显式 skip，并由元测试防止新增 runner 遗漏。
8. 修复以新的本地 patch candidate `0.14.9` 交付，当前本机全局 `0.14.8` 是冻结回滚基线。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-MERGEGATE-01 | `merge` 的准入判定与 `change-lint` 逐字同源：无条件运行、不过滤违规码、任一违规即拒绝；无 `baseline_closure` 信号的提案同样经过预检 |
| AC-MERGEGATE-02 | `merge` 拒绝时逐条输出 `code`、路径、具体字段与 `fix_hint`，不得只给聚合结论 |
| AC-MERGEGATE-03 | 全部门禁诊断点名具体对象（fact_id、测试 ID、文件路径等），不得使用无法定位的笼统措辞 |
| AC-MERGEGATE-04 | 存在可执行的门禁阶段可满足性断言：对每一道门构造该阶段的合法最小提案，断言全部通过；新增在其阶段不可满足的门即失败 |
| AC-MERGEGATE-05 | `merge` 结果可由 `change-lint` 完全预知——同一提案目录下二者结论一致，不存在「lint 红而 merge 绿」或反向情形 |
| AC-MERGEGATE-06 | `authority-closure` 的 YAML 围栏提取改走 fence-aware 掩码，与 `baseline-closure` / `clarification` / `ui-first` 对同一文档得到同一组围栏 |
| AC-MERGEGATE-07 | 围栏或闭包计划多命中时产出可归因诊断，禁止静默返回空集而使 plan 阶段容错失效 |
| AC-MERGEGATE-08 | 测试 ID 语法恰有一处定义，三种读法由其具名派生；已合并规格中每一个表格首列 ID 都被权威语法接纳 |
| AC-MERGEGATE-09 | 此前不可见的 JSON 系 ID 进入 `test-change-set` 捕获集、切片归属与 verify 的 defined 集合，覆盖度判据不放宽 |
| AC-MERGEGATE-10 | 全部安装态候选 runner 在缺制品时写显式 skip；元测试断言每个已注册 runner 都实现该契约 |
| AC-MERGEGATE-11 | 固定 `0.14.9` tarball 完成隔离安装与本机全局安装态验证，`0.14.8→0.14.9→0.14.8` 往返后各 identity 与 tarball SHA-256 一致 |

### 授权与非目标

- 本节只定义交付合同，不授权 `openlogos merge`、verify、本机全局部署、smoke、archive、公开发布或 git push；每个动作继续使用独立人类确认点。
- 不新增命令，不改动公共 JSON envelope 的字段结构。
- **不改名**已合并规格中的 JSON 系测试 ID——删除已合并 ID 正是条目守恒要拦的形态；本次只放宽权威语法以接纳它们。
- 不引入「先告警后阻断」的灰度过渡——那会制造同一判据的两种强度，正是本次要消除的形态。

### 追溯

- 场景：S05 查看下一步建议、S09 变更生命周期（merge 准入）、S13 验收结果、S19 部署后冒烟门、S32 切片规划、S35 提案计划产物左移硬检查。
- 测试：UT-S05-51、ST-S05-23、UT-S09-283～286、ST-S09-110、UT-S13-65～66、ST-S13-18、UT-S19-33、ST-S19-19、UT-S32-50～51、ST-S32-17、UT-S35-127～131、ST-S35-24。
- 部署后 smoke：SMOKE-core-173。

## SQL delta 分层校验与能力缺失降级要求

### 用户问题与价值

`tech_stack.database` 为 `postgresql` 或 `mysql` 的项目，**任何 `.sql` delta 都交付不了**。校验器在五项结构检查全部通过之后，对非 SQLite 方言无条件返回错误：

```
sqlite       ✗ SQLite schema 预检后没有用户表      ← 走到了真执行预检
postgresql   ✗ postgresql SQL parser/隔离执行适配器不可用；拒绝用 SQLite 冒充该方言
mysql        ✗ mysql SQL parser/隔离执行适配器不可用；拒绝用 SQLite 冒充该方言
```

那五项结构检查（`CREATE TABLE` / 主键 / 约束 / 索引 / 迁移回滚语义）与方言无关——报错逐级前进正说明它们已全过，只卡在方言闸门。

**「拒绝用 SQLite 冒充该方言」这个判断本身是对的**：用 SQLite 解析 PostgreSQL DDL 会漏掉方言特性、给出虚假通过。缺陷在于拒绝之后没有留下任何可用路径——既无适配器查找，也无配置或环境逃生通道。

同类缺陷不止一处：**SQLite 项目在缺 `sqlite3` 二进制时同样被判失败**。一处是适配器未实现，一处是适配器未安装，本质相同——**环境能力的缺失变成了交付阻断**。

后果不只是不能交付，还会**诱导污染规格真实性**：`spec/baseline-closure.md` 要求 database 维度必须有 disposition、不能默认 SKIP，于是唯一「能过」的做法是把方言谎报为 `sqlite` 或把维度谎报为 SKIP——正是闭包机制想防止的事。

### 核心需求

1. **结构检查与方言无关且始终执行**。五项最低完整度检查不因方言或适配器可用性而跳过。
2. **能力缺失一律降级，不得阻断**。适配器未实现或未安装时，执行/语法预检降级为跳过，交付照常推进。
3. **降级必须留痕**。留痕含降级原因、缺失项与实际执行到的层级；不得静默通过。
4. **层级必须如实自述**。不得以「层级不足」冒充「已通过该层级」——只做了结构检查就不能表述为已通过语法或执行预检。
5. **绝不用一种方言的校验器冒充另一种**。这是原实现的正确意图，本次必须保住。
6. PostgreSQL 接入权威语法解析器（libpg_query 的 WASM 编译产物），做到零误拦合法 SQL。
7. MySQL 暂不接解析器，走结构检查 + 留痕；直到出现不会误拦合法 SQL 的权威解析器。
8. 修复以新的本地 patch candidate `0.14.10` 交付，当前本机全局 `0.14.9` 是冻结回滚基线。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-SQLGATE-01 | 五项结构检查在全部方言下一致生效，且不因适配器可用性而跳过 |
| AC-SQLGATE-02 | `postgresql` 方言下结构完整的 `.sql` delta 通过校验，不再返回「适配器不可用」 |
| AC-SQLGATE-03 | `mysql` 方言下结构完整的 `.sql` delta 通过校验，并留痕说明未执行语法/执行预检 |
| AC-SQLGATE-04 | `sqlite3` 二进制缺失时，SQLite 项目同样降级为结构检查并留痕，而非判失败 |
| AC-SQLGATE-05 | PostgreSQL payload 经权威解析器校验：合法 PG 特性（生成列、分区表、partial 索引、表达式索引、`COMMENT ON`、`ALTER`）全部通过，语法错误被拒 |
| AC-SQLGATE-06 | 任何方言的 payload 都不会被送入其它方言的校验器——PG/MySQL payload 绝不进入 sqlite 执行路径 |
| AC-SQLGATE-07 | 校验结果如实自述实际执行到的层级；层级不足时不得表述为已通过该层级 |
| AC-SQLGATE-08 | 降级留痕经 `change-lint` 的 `warnings` 通道可见，不计入 violations、不影响 L9 通过与否；`warnings` 为空时字段整体省略 |
| AC-SQLGATE-09 | 固定 `0.14.10` tarball 随包分发解析器且可加载、无 postinstall 脚本；`0.14.9→0.14.10→0.14.9` 往返后各 identity 与 tarball SHA-256 一致 |

### 授权与非目标

- 本节只定义交付合同，不授权 `openlogos merge`、verify、本机全局部署、smoke、archive、公开发布或 git push；每个动作继续使用独立人类确认点。
- 不新增命令，不改动公共 JSON envelope 的字段结构。
- **不接入 MySQL 解析器**：现有唯一候选实测会误拦合法 MySQL 分区表，等于把「完全阻断」换成「随机阻断」。
- **不引入隔离执行预检**（psql 或容器运行时）——那会把环境能力变成交付前提，正是本次要消除的形态。
- 不修改 `spec/baseline-closure.md` 对 database 维度 disposition 的要求。

### 追溯

- 场景：S39 on-touch 基线闭包（non-Markdown delta 校验）、S35 提案计划产物左移硬检查（降级留痕输出）。
- 测试：UT-S39-59～UT-S39-64、ST-S39-28、UT-S35-132～UT-S35-133、ST-S35-25。
- 部署后 smoke：SMOKE-core-174。

## 并发只读命令可用性与读锁 reader 竞争假阳性修复

来源：RunLogos 现场 bug report（runlogos 仓 `logos/resources/reference/runlogos-cli-panel-transient-status-error-wipes-active-change-bug-report.md` 附录 A，2026-09-03，P1）。0.14.12 及之前版本中，`withBaselineReadLock` / `withRecoveredReadLocks` / `readGate` 三个**读路径**入口取的是模块级排他锁（`<module>.commit.lock`），且锁获取对「活进程持锁」立即失败、零等待零重试。两个纯只读命令互相触发 `baseline_commit_in_progress` 假阳性：现场 8 个并发 `openlogos status --format json`（无任何 writer、无未终结 journal）7 个非零退出；本仓 2026-09-03 在 0.14.12 上原样复现（8 并发 7 失败）。`status` 单次执行含多个读锁区间，碰撞窗口成倍放大；一个基线字段派生失败即导致整条 status 不可读。

### 核心需求

1. **并发只读互不致错**：无 writer 在飞行、无未终结 seed commit journal 时，任意并发度的机器读取命令（`status` / `next` 等所有经读取门的入口）必须全部成功，且各自输出与串行执行时一致。
2. **读路径锁获取有界重试**：三个读路径入口——`withBaselineReadLock`、`withRecoveredReadLocks`、`readGate`——的锁获取由「一次尝试立即失败」改为「有界指数退避重试」；默认总预算 2000ms，退避序列 25/50/100/200/400ms 起步、单次封顶 400ms；预算与时钟可注入供测试。
3. **错误码语义收窄而非改写**：`baseline_commit_in_progress` 收窄为「写事务确实在飞行（预算内等不到锁）或 journal 不可恢复」；错误码名称、JSON error envelope 合同、非零退出行为均不变，下游无需适配。
4. **写路径一字不动**：`begin` / `commit` 的锁获取保持 fail-fast（`run_locked` / `baseline_commit_in_progress` 立即返回）；linkSync O_EXCL 仲裁与死锁回收协议逐字保留。
5. **恢复门语义零回退**：预算内取到锁 → 走既有恢复门四步逻辑不变；不可恢复 journal 的硬门（不读半新集合、不派生正常投影）不变。
6. 修复以新的本地 patch candidate `0.14.13` 交付，当前本机全局 `0.14.12` 是冻结回滚基线。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-READLOCK-01 | 无 writer、无未终结 journal 时，8 路并发 `openlogos status --format json` 全部零退出，各输出的 modules/phase/active_change 投影一致；不出现任何 `baseline_commit_in_progress` |
| AC-READLOCK-02 | `withBaselineReadLock` / `withRecoveredReadLocks` / `readGate` 的锁获取具备有界指数退避重试：默认总预算 2000ms、25ms 起步、单次封顶 400ms；预算与时钟可注入 |
| AC-READLOCK-03 | 锁被他者短暂持有、预算内释放时，读者取到锁并走既有恢复门逻辑，输出与无竞争时逐字段一致 |
| AC-READLOCK-04 | writer 真持锁（seed commit 在飞行）且超预算时，读者仍如实返回 `baseline_commit_in_progress`，error envelope 字段与既有合同逐字一致 |
| AC-READLOCK-05 | 写路径 `begin` / `commit` 的锁获取保持 fail-fast，无重试、无等待；死锁回收协议行为不变 |
| AC-READLOCK-06 | 不可恢复 journal 场景下（前滚与回滚均失败），读者即使经重试取到锁仍硬报 `baseline_commit_in_progress`，标准资源读取哨兵为 0（硬门零回退） |
| AC-READLOCK-07 | 版本身份提升为 `0.14.13`，`0.14.12` 冻结为回滚基线；隔离矩阵与本机全局部署完成后各 identity 一致 |
| AC-READLOCK-08 | 安装态并发 smoke（SMOKE-core-177）在 `0.14.13` 全过；同一断言打到固定 `0.14.12` 上必须复现并发假阳性（零回归对照，防断言空转） |

## 勘误提案的 deployment/smoke 散文订正通道

来源：`errata-single-slice-recovery-semantics`（2026-09-04 归档）范围裁剪说明记录的方法论缺口——on-touch 闭包把 deployment/smoke 维度的 delta 权限硬绑 `deployment_required=true`（`spec/baseline-closure.md` §7），docs-only 勘误提案天然无部署，却因此无法订正该两维度规格中与既有权威语义相矛盾的**散文**，已知错误文本只能滞留等待下一个真实部署提案搭车（实证：SMOKE-core-178 步骤⑤与 0.14.14 部署矩阵「终态不堵恢复」行自 0.14.14 实现阶段发现起滞留两个提案周期）。

### 核心需求

1. **受控 errata 例外**：proposal 明确无需部署时，deployment/smoke 维度 target 仍可为 `MODIFY`，当且仅当其 delta 为**纯散文订正**形态——仅含 `MODIFIED` 块（无 `ADDED` / `REMOVED` / `REMOVED-ITEMS` 块），且 S37 结构化 ID 点数合并前后**完全相等**（SMOKE ID 等稳定 ID 零增删）。
2. **fail-closed 边界**：判据任一不满足（`CREATE` 模式、含 `ADDED`/`REMOVED`/`REMOVED-ITEMS` 块、ID 集合变化）即按既有 fail-closed 语义拒绝，violation 可归因（`code`/`path`/`message`/`fix_hint` 齐备），不得静默放行或降级为 warning。
3. **`[deploy]` 一致性不变**：无需部署的提案仍禁止 `[deploy]` section——散文订正不产生任何部署执行任务；部署决策一致性检查（proposal「部署影响」与 tasks 对账）逐字保留。
4. **既有路径零回归**：`deployment_required=true` 提案的 deployment/smoke 维度行为逐项不变；其余维度（requirement/feature/scenario/UT-ST 强制，architecture/API/DB/orchestration 条件）的适用与 SKIP 判定零变化。
5. **判据单点**：例外判定实现于既有闭包 evaluator 单点（change-lint L9 与 merge 准入同源消费），不新建第二套 ID 语法或第二处判定；ID 点数复用 S37 守恒门口径。
6. 修复以新的本地 patch candidate `0.14.16` 交付，当前本机全局 `0.14.15` 是冻结回滚基线。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-ERRATA-01 | docs-only 勘误提案（`deployment_required=false`）携带 deployment/smoke 散文订正 `MODIFY` delta（仅 MODIFIED 块、ID 零增删）时，`change-lint` L9 与 `openlogos merge` 准入均放行 |
| AC-ERRATA-02 | 判据任一不满足（CREATE / 含 ADDED、REMOVED、REMOVED-ITEMS 块 / ID 增删）时 fail-closed 拒绝，violation 含 `code`/`path`/`message`/`fix_hint`；无需部署提案携带 `[deploy]` section 仍按既有一致性检查拒绝 |
| AC-ERRATA-03 | `deployment_required=true` 路径与全部既有维度适用/SKIP 判定零回归 |
| AC-ERRATA-04 | SMOKE-core-178 步骤⑤与 0.14.14 部署矩阵「终态不堵恢复」行订正后与 §2.55.3/根规范 §2.2.1 权威语义一致；两目标文件 SMOKE ID 与部署断言结构化 ID 零增删（S37 守恒） |
| AC-ERRATA-05 | 版本身份提升为 `0.14.16`，`0.14.15` 冻结为回滚基线；全量 `openlogos verify` PASS，安装态 SMOKE-core-180 通过且既有矩阵（SMOKE-core-176/178/179）零回归 |

## Cursor 完整宿主集成（三件套补齐）需求

### 用户价值

OpenLogos 使用者应能在 `init`、`adopt`、`sync` 与 `launch` 中选择 Cursor，并获得与既有三件套宿主同等级的 OpenLogos 指令、原生 Agent Skills、显式命令、change-reviewer subagent、SessionStart 阶段上下文和写入门禁。Cursor CLI（cursor-agent）的 hook 事件为子集，写入门禁的实际强度必须如实声明与呈现，不得为对齐其他宿主而虚标能力。补齐不得改变未选择 Cursor 的历史配置和其他宿主的可观察行为。

### P02 公共宿主能力要求（Cursor 增补）

1. Registry 中 `cursor` 的 capability 由 `assets: ['agents']` 扩为 `assets: ['agents', 'plugin', 'hooks']`，并显式声明 instructions、skills、commands、agents、sessionStart 为 true、`preToolUse: false`（capability honesty：声明必须与宿主实测能力一致）。
2. 生命周期入口只消费能力声明，不得按宿主名推断；`all` 展开继续按 Registry 稳定顺序包含 `cursor` 并排除 `other`。
3. Cursor 插件资产模板必须进入本提案构建的真实 npm tarball；源码存在但制品缺少任何声明资产时，构建或部署预检失败。
4. Claude Code、OpenCode、Codex、ZCode、Qoder、WorkBuddy 的规范值、目标路径、配置合并和输出契约保持兼容；未知工具继续 fail loud。

### Cursor 资产、迁移与 Hook 要求

1. Skills 以 Cursor 原生 Agent Skills 布局部署：`.cursor/skills/<name>/SKILL.md`（frontmatter `name` 与目录名一致），取代历史 `.cursor/rules/*.mdc` 转换产物。
2. OpenLogos commands 以 `disable-model-invocation: true` 的 Skills 形式部署，用户可用 `/<name>` 显式触发；change-reviewer 以 Cursor subagent 形式部署。
3. `sync` / `launch` 幂等清理 OpenLogos 托管的历史 `.cursor/rules/*.mdc`（含 `openlogos-policy.mdc`）；用户自有 rules、skills、hooks 与其它文件必须原样保留。
4. Hook 接线写入 `.cursor/hooks.json`（`version: 1`），采用合并写入：只增改 OpenLogos 托管条目，保留用户既有 hooks；卸载或回滚只移除托管条目。托管事件以 `cli/src/lib/cursor-adapter.ts` 的 `CURSOR_HOOK_EVENTS` 为准（`sessionStart`、`beforeShellExecution`、`afterShellExecution`、`afterFileEdit`），模板 `hooks.json` 与之同步。
5. `sessionStart` hook 只从项目磁盘事实生成 module、active change、`proposal_step`、可写范围和下一确认点，输出不构成授权。
6. 写入门禁为部分强度组合：`beforeShellExecution` 每次调用重读 guard 与提案状态，deny 时以非空原因阻断能事前确定的 shell 写入，并为 Bash 事后检查拍快照；`afterShellExecution` 对比快照，发现未立案的受保护变化时反馈（反馈能否注入 agent、能否阻断后续以真实宿主实测为准，测不出即按事后报告声明）；`afterFileEdit` 对越界编辑产出事后检测报告（不能预先阻断宿主原生编辑）。本案不接入 Cursor preToolUse：IDE 与 CLI 的文件编辑都按 `afterFileEdit` 事后报告声明，不承诺事前阻断；IDE preToolUse 接线另行立案。
7. 面向用户的输出（init/sync/launch 反馈、根规范、AGENTS.md 托管段）必须如实呈现 Cursor 侧 guard（IDE 与 CLI）为部分强度，不得声称与 claude-code 等价，也不得声称 IDE 经同一 `hooks.json` 获得 preToolUse 完整硬拦。

### 场景验收条件

#### S01 初始化

- `--ai-tool cursor` 生成配置、托管指令、`.cursor/skills/` 完整 Skills（含 commands 形式）、change-reviewer subagent 与 `.cursor/hooks.json` 托管条目；`--ai-tool all` 包含 Cursor，重复规划幂等。
- 模板缺失、SKILL.md frontmatter 非法、hooks.json 不可解析或用户条目将被覆盖时，在覆盖用户资产前失败并报告精确路径。

#### S08 同步

- `sync` 只刷新 OpenLogos 托管的 Cursor 资产：Skills、subagent、hooks 托管条目，并清理托管 `.mdc`；用户自有 rules/skills/hooks、未知文件保持不变。
- 只有全部 Adapter 成功后才刷新 `.openlogos-sync.json`；Cursor 资产暂存、替换或读回失败时回滚且版本戳不变。

#### S09 变更生命周期

- 新 Cursor session 的 sessionStart 注入当前磁盘状态；已有会话不承诺热刷新。
- `beforeShellExecution` 对越界 shell 写入 deny 并给出非空原因；`afterFileEdit` 对越界编辑产出检测报告；无 guard、越界路径、解析失败和决策异常均 fail-closed（shell 路径拒绝、编辑路径必报告）。

#### S14 launched 刷新

- `launch` 经 Registry 刷新 Cursor launched 指令、Skills、subagent 与 hooks 托管条目；全部 Adapter 成功后才提交 lifecycle。
- adopted + launched 重复执行幂等，用户 rules/skills/hooks、项目资产保持不变。

#### S20 存量接入

- `adopt --ai-tool cursor` 在保留既有项目指令、用户 rules/skills/hooks 的前提下部署三件套资产并完成托管 `.mdc` 迁移，继续引导首个 change。
- 冲突或中途失败不得留下半套资产（如 Skills 已部署但托管 `.mdc` 未清理、hooks 条目残缺），也不得伪造接入完成信息。

### 部署与非目标

- 必须使用本提案构建的真实 npm tarball，在隔离 staging 以真实 cursor-agent CLI 新会话验证 Skills 发现、显式命令触达、sessionStart 注入、`beforeShellExecution` allow/deny、`afterFileEdit` 检测报告、托管 `.mdc` 迁移、幂等与回滚，并实测记录 CLI hook 事件覆盖面（消解 2026-04 论坛口径时效风险）。
- 不新增 HTTP/RPC/消息 API，不涉及数据库迁移，不实现公开发布。
- 本提案不授权 npm publish、Git tag、GitHub Release、官网部署或 `git push`。

## Claude guard hook 项目根定位与 sync 补齐需求

### 用户价值

`openlogos init` 为 Claude Code 部署的 PreToolUse guard hook（launched 无活跃提案时硬拦 Edit/Write/Bash）必须在**任意会话 cwd** 下可靠生效：用户从项目子目录开会话不应导致 hook 报 `No such file or directory` 刷屏，更不应让 guard 静默失效或静默放行；guard 功能上线之前 init 的存量项目升级 CLI 后运行 `openlogos sync` 必须补齐硬闸——变更纪律不能只剩 SessionStart 提示文本 + AI 自律（来源：`openlogos-claude-guard-hook-project-dir-and-sync-deploy-gap-bug-report.md`，0.14.20 复核三项全部成立）。

### hook 注册形态要求（缺陷①）

1. `init`/`adopt` 写入 `.claude/settings.json` 的 PreToolUse hook command 必须为 `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/guard-check`（Claude Code 官方项目根环境变量）；SessionStart hook 同函数族同步为 `$CLAUDE_PROJECT_DIR` 形态。这两条 bash 脚本型命令在 bash 下直接执行脚本、不依赖 node；在 PowerShell 下无法成功求值，由宿主按失败阻断——不得改为整体加引号、在 PowerShell 下会被当作字符串求值并以 0 退出的写法（fix-claude-hook-windows-powershell-fallback）。
2. 以 node 运行的事后检查 hook（PostToolUse / PostToolUseFailure / Stop）使用 Claude Code 自行处理的 `${CLAUDE_PROJECT_DIR}` 占位符：`node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check`（Stop 附 `--stop`），在 Git Bash 与 PowerShell 宿主下都能定位脚本（fix-claude-hook-windows-powershell-fallback）。
3. 幂等去重必须同时识别新旧写法：重复执行零重复条目；检测到旧条目时升级迁移为现行形态，新旧不并存。托管条目的识别口径为「Windows Git Bash 前提与 PowerShell 宿主需求」规定的封闭表（按事件、托管分组与完整调用形态），封闭表之外的条目一律按用户条目保留。

### guard-check 工作目录收敛要求（缺陷②）

1. `guard-check` 脚本必须在判定前把工作目录收敛到 `$CLAUDE_PROJECT_DIR`；收敛后既有判定逻辑（lifecycle、`logos/.openlogos-guard`、白名单、绝对路径 realpath 归一化）语义逐项不变。
2. `CLAUDE_PROJECT_DIR` 缺失时的兼容回退：cwd 恰为项目根（存在 `logos/logos.config.json`）可按 cwd 判定；否则 **fail-closed**——exit 2 并输出可读诊断，**禁止**静默 `exit 0` 放行。
3. 非项目根 cwd 的会话在正确注册（含 `$CLAUDE_PROJECT_DIR`）下：无提案改码被阻断（exit 2 + reason），有提案在范围内放行——与项目根 cwd 行为逐项一致。

### sync 资产面要求（缺陷③）

1. guard 资产（`guard-check` bin 文件 + PreToolUse hook 注册）纳入 `openlogos sync` 的托管资产面：asset-manifest 登记版本化哈希，与 skills/AGENTS.md 同一机制；升级 CLI 后 sync 即补齐/更新。
2. 存量项目（无 guard-check、无 PreToolUse 段）sync 后：bin 落盘、hook 注册齐备；幂等重跑零重复；旧相对路径条目被迁移。
3. 该要求兑现 `spec/directory-convention.md` 既有「由 init / sync 自动部署」承诺（修复规格-实现背离）。

### 场景验收条件

#### S01 初始化

- init 新项目后 `settings.json` 的 PreToolUse 与 SessionStart command 均含 `$CLAUDE_PROJECT_DIR`；重复 init 零重复条目。

#### S08 同步 AI 工具资产

- 存量项目 sync 后 guard-check 落盘、hook 注册齐备、旧条目迁移、幂等重跑零重复。

#### S09 变更生命周期

- guard-check 在 `CLAUDE_PROJECT_DIR` 缺失且 cwd 非项目根时 fail-closed（exit 2 + 诊断）；子目录 cwd + 变量在场时判定与项目根 cwd 逐项一致。

### 非目标

- 不改变 guard 判定语义（lifecycle/guard 文件/白名单/exit 2 阻断合同不动）；不部署（用户决策 C01，随下一部署窗口发布）；不触及其它宿主（codex/zcode/qoder/workbuddy/cursor）的 hook 机制。

## OpenLogos 0.14.21 guard 修复候选发布需求

### 用户价值

已入仓的 Claude guard hook 三项修复（`$CLAUDE_PROJECT_DIR` 注册形态、guard-check 工作目录收敛 fail-closed、sync 托管 guard 资产）必须发布到本机全局才能生效：非根 cwd 静默 fail-open 与存量项目（含 runlogos）硬闸缺失存在于**已安装的 0.14.20 CLI**，发布 0.14.21 后存量项目一次 `openlogos sync` 即补齐硬闸。

### 候选发布要求（S19）

1. **候选身份链同步**：CLI package/lockfile、全部随包 plugin/资产模板 manifest、package asset manifest、`LOCAL_RELEASE_CANDIDATE_VERSION=0.14.21`、`LOCAL_RELEASE_ROLLBACK_VERSION=0.14.20` 与发布身份 tripwire/golden 全链一致；真实 `npm pack` 冻结唯一 tarball SHA-256。
2. **隔离矩阵（部署前强制）**：一次性 npm prefix 安装固定 tarball，从绝对入口验收——candidate identity 无 workspace link；**guard 全链**（init 新项目 hook 为 `$CLAUDE_PROJECT_DIR` 形态；子目录 cwd 无提案改码被拦 exit 2 + reason、有提案放行；变量缺失且 cwd 非根 fail-closed）；**存量项目 sync 补齐实测**（无 guard-check/仅旧 SessionStart 的项目 sync 后硬闸齐备、旧条目迁移、重复 sync 幂等）；`0.14.20→0.14.21` roundtrip 无混装。
3. **零回归对照（强制）**：同一子目录 cwd 无提案改码场景在固定 `0.14.20` 上必须复现静默放行（fail-open 缺陷本身）；旧版也拦截则矩阵空转，必须重写矩阵而非放行部署。
4. **全局覆盖与 smoke**：矩阵与回滚演练 PASS 且用户授权后覆盖本机全局；新 shell 复核 identity 全同源 `0.14.21`；`openlogos smoke`（SMOKE-core-192）独立授权执行。
5. 回滚制品固定 0.14.20 tarball（SHA-256 `b252cec4465806a4555fa2cc2018fb908fc09f71ba9a198bbd9dd28fec01fcbf`）；回滚自检失败不得覆盖全局。

### 场景验收条件

#### S19 候选发布与 smoke 门禁

- 0.14.21 候选身份全源一致（UT-S19-38 tripwire）；SMOKE-core-192 全链 PASS 且 0.14.20 对照有效；部署与 smoke 各为独立人类确认点。

### 非目标

- 零新增语义（guard 行为合同已由 fix-claude-guard-hook-project-dir-and-sync-deploy 定稿）；不执行 npm publish、Git tag、GitHub Release、官网发布或 git push。

## Claude guard hook 管辖边界与阻断可见性需求

### 用户价值

PreToolUse guard hook 的硬闸必须**只管辖本项目源码**且**拦截时给出可操作原因**：AI 宿主写项目根之外的文件（用户级 `~/.claude/projects/**/memory/*.md` 记忆文件、其他仓库、系统临时目录）不应被本项目的变更纪律误拦——那些路径的权限归宿主自身权限系统；而项目内被拦截时，用户与 AI 必须能看到「请先运行 `openlogos change <slug>`」的指引，而不是 "No stderr output"（来源：runlogos 仓库实际使用发现并本地热修验证，2026-09-06 于 0.14.21 安装版复核两项全部成立）。

### 管辖边界要求（缺陷①）

1. `is_whitelisted_path` 在白名单前缀匹配**之前**先判管辖：目标路径归一化后位于项目根之外（relpath 为 `..` 或以 `../` 开头；bash 兜底分支下绝对路径不在 `$(pwd)/` 之下）→ **放行**，不进入白名单匹配与阻断分支。
2. guard 的保护目标是**本项目源码的变更可追溯性**；项目根之外的写入一律交由宿主权限系统判定，guard 不拦截、不告警。
3. 项目根之内的判定语义逐项不变：lifecycle、`logos/.openlogos-guard` 存在性、白名单前缀表、Bash 安全/写入模式、exit 2 阻断合同均保持。

### 阻断可见性要求（缺陷②）

1. `block()` 阻断时必须**双通道输出**：stdout 保留 `{"reason":"..."}` JSON（旧协议向后兼容），同时把 reason 以可读文本写入 **stderr**（Claude Code 对 PreToolUse hook exit 2 实际读取的通道）。
2. Step 0 两处 fail-closed（`CLAUDE_PROJECT_DIR` 不可进入 / 变量缺失且 cwd 非项目根）同样双通道输出诊断。
3. 任何阻断路径不得出现「exit 2 但 stderr 为空”的形态。

### 场景验收条件

#### S09 变更生命周期

- launched 无提案时：Edit/Write 项目根之外目标（含 `~/.claude` 用户级路径与其他仓库绝对路径）→ exit 0 放行；Edit/Write 项目内源码 → exit 2 且 **stderr 含变更管理指引**、stdout JSON 结构不变。

### 非目标

- 不改变项目根之内的任何判定语义；不触及其它宿主（codex/zcode/qoder/workbuddy/cursor）适配层的输出协议（各自合同独立成文）。

## OpenLogos 0.14.22 guard 修复候选发布需求

### 用户价值

两处 guard-check 修复（管辖边界、阻断 stderr 可见性）必须发布到本机全局才能生效：项目外误拦截与 "No stderr output" 存在于**已安装的 0.14.21 CLI**；发布 0.14.22 后存量项目一次 `openlogos sync` 即刷新 guard-check 字节，runlogos 本地热修同步转正（用户决策 C01：「请帮我本机全局部署，升级到 0.14.22」）。

### 候选发布要求（S19）

1. **候选身份链同步**：CLI package/lockfile、全部随包 plugin/资产模板 manifest、package asset manifest、`LOCAL_RELEASE_CANDIDATE_VERSION=0.14.22`、`LOCAL_RELEASE_ROLLBACK_VERSION=0.14.21` 与发布身份 tripwire/golden 全链一致；真实 `npm pack` 冻结唯一 tarball SHA-256。
2. **隔离矩阵（部署前强制）**：一次性 npm prefix 安装固定 tarball，从绝对入口验收——candidate identity 无 workspace link；**guard 两处修复全链**（launched 无提案写项目外路径放行 exit 0；写项目内源码拦截 exit 2 且 stderr 含指引、stdout JSON 结构不变；Step 0 fail-closed stderr 可见）；`0.14.21→0.14.22` roundtrip 无混装。
3. **零回归对照（强制）**：同一项目外写入场景与项目内拦截场景在固定 `0.14.21` 上必须复现**误拦截**与**stderr 为空**（缺陷本身）；旧版也放行/也有 stderr 则矩阵空转，必须重写矩阵而非放行部署。
4. **全局覆盖与 smoke**：矩阵与回滚演练 PASS 且用户授权后覆盖本机全局；新 shell 复核 identity 全同源 `0.14.22`；`openlogos smoke`（SMOKE-core-193）独立授权执行。
5. 回滚制品固定 0.14.21 tarball（SHA-256 `ac173f5fddff6717bfaf15787ee7ebf9c5029837277e71c20c77370abf5c285f`）；回滚自检失败不得覆盖全局。

### 场景验收条件

#### S19 候选发布与 smoke 门禁

- 0.14.22 候选身份全源一致（UT-S19-39 tripwire）；SMOKE-core-193 全链 PASS 且 0.14.21 对照有效；部署与 smoke 各为独立人类确认点。

### 非目标

- 除两处修复外零新增语义；不执行 npm publish、Git tag、GitHub Release、官网发布或 git push。

## next 对 initial-plan 切片事务的问即建需求

### 用户价值

全自动 driver（如 runlogos）在派发 slice-planner **之前**，写域必须由 `openlogos next` 输出携带的 `slice_transaction` canonical 投影派生（双方已立之约 adopt-openlogos-test-slice-transaction-authority，投影缺失即 fail-closed）；而 0.14.22 的 initial-plan 事务为懒创建——仅在首次 `submit-content` 时「用即建」，`next` 在正常 ready-to-implement 路径既不创建也不输出投影。两条各自成立的契约拼在一起构成鸡生蛋死锁：投影只有 slice-planner 提交内容后才存在，driver 没投影又拒绝派发 slice-planner——任何新提案在全自动流程中**首达 plan-slices 节点必然 blocked**（runlogos 连续 4 个提案实证，每次靠人工代跑 slice-planner 绕过）。事务的「发证时机」必须与消费方的「投影前置」对齐：恢复路径已有正确先例（`next` 的 manifest-recovery 分支 ensure 并输出投影），initial-plan 正常路径需要同构语义。

### 问即建要求（S28 / S32）

1. **触发条件**：模块 `proposal_step == ready-to-implement` 且需要代码（`[code]` 标题在场、切片未填）且提案未归档——即建议节点为 `plan-slices` 的时刻，`next` 必须 ensure initial-plan 切片事务。
2. **无事务** → `createTestSliceTransaction(origin: initial-plan)` 创建后输出 canonical 投影；**已有事务（任意 phase，含 completed / failed）** → 只读投影输出，不重建、不归档、不推进 phase。
3. **投影输出**：`next` 输出在该场景携带 `slice_transaction` 字段，schema 沿用 manifest-recovery 分支既有 `openlogos/test-slice-transaction@1` 投影（仅扩大出现场景，不新增第二事实源）。
4. **失败如实**：事务创建失败时如实反映为「无投影」并携带错误信息，不降级为仅建议节点（避免消费方误以为可自行恢复）。
5. **幂等**：同一状态下重复执行 `next` 不重复创建、投影 `transaction_id` 稳定不变。
6. **用即建降为幂等兜底**：`submit-content` 的按需创建保留（手动流程零回归）——`next` 已建则直接续用同一事务，无事务时仍可用即建；**不新增** `slice transaction open` 子命令。

### 场景验收条件

#### S28 next 建议节点派生

- ready-to-implement 且切片未填时：`next --format json` 的模块项建议节点为 `plan-slices` **且携带 `slice_transaction` canonical 投影**（首达时创建，`origin=initial-plan`、`content_slots.required=2`）；重复执行幂等（`transaction_id` 不变）；事务创建失败时无投影并携错误信息；非 plan-slices 节点（如 delta-writing、coding）不创建事务。

#### S32 切片规划

- initial-plan 事务创建时机前移为 `next` 问即建；`next` 已建后 slice-planner 的 `submit-content` 幂等续用同一事务（不重建、不冲突）；无 `next` 前置的手动 `submit-content` 懒创建路径零回归。

### 非目标

- 不改变事务 schema、slot 契约、seal/apply 判定与 manifest 语义；不改变 manifest-recovery 分支既有行为；消费方（runlogos）契约零改动。

## OpenLogos 0.14.23 候选发布需求

### 用户价值

问即建修复必须发布到本机全局才能生效：已安装的 0.14.22 全局 CLI 的 `next` 仍不输出 initial-plan 投影，runlogos 每个新提案首达 plan-slices 仍死锁需人工绕过；发布 0.14.23 后全自动链路经全局 CLI 刷新即痊愈（用户决策 C01：捆绑发布 0.14.23 + 全局部署 + smoke）。

### 候选发布要求（S19）

1. **候选身份链同步**：CLI package/lockfile、全部随包 plugin/资产模板 manifest、package asset manifest、`LOCAL_RELEASE_CANDIDATE_VERSION=0.14.23`、`LOCAL_RELEASE_ROLLBACK_VERSION=0.14.22` 与发布身份 tripwire/golden 全链一致；真实 `npm pack` 冻结唯一 tarball SHA-256。
2. **隔离矩阵（部署前强制）**：一次性 npm prefix 安装固定 tarball，从绝对入口验收——candidate identity 无 workspace link；**next ensure 全链**（安装态构造 ready-to-implement 提案 → `next --format json` 携 `slice_transaction` 投影且事务文件落盘 → 重跑幂等 → `submit-content` 续用同一事务）；`0.14.22→0.14.23` roundtrip 无混装。
3. **零回归对照（强制）**：同一 ready-to-implement 场景在固定 `0.14.22` 上必须复现**无投影**（`next` 输出不含 `slice_transaction` 且事务文件不落盘——缺陷本身）；旧版也有投影则矩阵空转，必须重写矩阵而非放行部署。
4. **全局覆盖与 smoke**：矩阵与回滚演练 PASS 且用户授权后覆盖本机全局；新 shell 复核 identity 全同源 `0.14.23`；`openlogos smoke`（SMOKE-core-194）独立授权执行。
5. 回滚制品固定 0.14.22 tarball（SHA-256 `0bdcefb37a0743575d44c7645169c0c668bbcaaa22e206e7e209325f8a283ac1`）；回滚自检失败不得覆盖全局。

### 场景验收条件

#### S19 候选发布与 smoke 门禁

- 0.14.23 候选身份全源一致（UT-S19-40 tripwire）；SMOKE-core-194 全链 PASS 且 0.14.22 对照有效；部署与 smoke 各为独立人类确认点。

### 非目标

- 除问即建修复外零新增语义；不执行 npm publish、Git tag、GitHub Release、官网发布或 git push。

## guard-check Bash 写命令路径级管辖判定需求

### 用户价值

0.14.22 立下的管辖边界合同——「guard 只管本项目源码的变更可追溯性，项目根之外的写入交宿主权限系统」——必须对 **Bash 写命令同样成立**。现状是该合同在 `plugin/bin/guard-check` 的 Bash 分支对 `rm`/`cp`/`mv`/`mkdir`/`touch`/`chmod`/`chown` 类命令**结构性不可达**：命令命中 `BASH_WRITE_PATTERNS` 即预备拦截，但 `WRITE_TARGET` 只在 `>`/`>>` 重定向形态下提取，上述命令从不提取路径实参，`WRITE_TARGET` 为空即跳过 `is_whitelisted_path`（含 0.14.22 已修好的管辖边界判定）而**无条件拦截**。生产实证（2026-09-06，runlogos 仓 launched 无提案）：`rm -rf <session scratchpad 路径>`、`cp <项目外→项目外>` 均被误拦——目标全在项目根之外，按合同应放行；日常 AI 会话在无提案期写 scratchpad / 用户级文件被持续误拦，与 0.14.22 合同自相矛盾（来源：runlogos 仓 `logos/resources/reference/openlogos-guard-check-bash-branch-external-path-still-blocked-bug-report.md`）。

### Bash 写命令路径级管辖判定要求

1. **路径提取**：命中 `BASH_WRITE_PATTERNS` 的 `rm`/`cp`/`mv`/`mkdir`/`touch`/`chmod`/`chown` 类命令，跳过以 `-` 开头的选项 flag 后提取**全部路径实参**（`rm`/`mkdir`/`touch`/`chmod`/`chown` 全量实参；`cp`/`mv` 全量实参含源与目标）；既有 `>`/`>>` 重定向目标提取保持不变。
2. **逐路径管辖判定**：每个提取出的路径逐一走既有 `is_whitelisted_path`（含 0.14.22 管辖边界与白名单前缀判定）——**全部路径均在项目根之外或白名单内 → 放行**；**任一路径在项目根之内且非白名单 → 维持拦截**（携既有 stderr 双通道指引）。
3. **解析不出 fail-closed**：含变量展开、命令替换、管道/复合形态等解析不出路径实参的命令，**维持现行无条件拦截**，fail-closed 不放宽；`BASH_SAFE_PATTERNS`（含 `^git push`）优先级不变。
4. **三运行时一致**：python3 归一化、node 归一化与 bash 兜底三条判定路径对同一命令**同判**。
5. **安全面零放宽**：项目根之内的拦截/放行判定逐项不变——白名单前缀表、拦截文案、stderr 双通道、plan 阶段原型 allowlist、exit 2 阻断合同均保持；硬闸保护面（本项目源码）零收窄。

### 场景验收条件

#### S09 变更生命周期

- launched 无提案时：Bash `rm`/`cp`/`mv`/`mkdir`/`touch`/`chmod`/`chown` 命令的**全部路径实参在项目根之外**（含 session scratchpad、用户级 `~/.claude` 形态路径、项目外→项目外的 `cp`）→ exit 0 放行；**任一路径实参在项目根之内且非白名单** → exit 2 拦截且 stderr 含变更管理指引；**解析不出**（变量展开/命令替换/管道复合）→ exit 2 维持现行拦截（fail-closed）。

### 非目标

- 不改变 Edit/Write 分支判定；不改变 `BASH_SAFE_PATTERNS`/`BASH_WRITE_PATTERNS` 模式表本身；不实现完整 shell 解析器（解析不出即保守拦截）；不触及其它宿主（zcode/qoder/workbuddy/cursor）适配层合同。

## OpenLogos 0.14.24 候选发布需求

### 用户价值

Bash 写命令路径级管辖判定修复必须发布到本机全局才能生效：误拦存在于**已安装的 0.14.23 CLI** 随 `openlogos sync` 分发到各项目的 guard-check 托管资产；不发布不部署则存量项目（含 runlogos）继续误拦项目外写入。发布 0.14.24 后存量项目一次 `openlogos sync` 即刷新 guard-check 字节（用户决策 C01：「捆绑 0.14.24 + 全局部署 + smoke」）。

### 候选发布要求（S19）

1. **候选身份链同步**：CLI package/lockfile、全部随包 plugin/资产模板 manifest、package asset manifest、`LOCAL_RELEASE_CANDIDATE_VERSION=0.14.24`、`LOCAL_RELEASE_ROLLBACK_VERSION=0.14.23` 与发布身份 tripwire/golden 全链一致；真实 `npm pack` 冻结唯一 tarball SHA-256。
2. **隔离矩阵（部署前强制）**：一次性 npm prefix 安装固定 tarball，从绝对入口验收——candidate identity 无 workspace link；**Bash 写命令管辖判定全链**（launched 无提案：全外路径 `rm`/`cp` 放行 exit 0；任一项目内非白名单路径拦截 exit 2 且 stderr 含指引；解析不出维持拦截）；`0.14.23→0.14.24` roundtrip 无混装。
3. **零回归对照（强制）**：同一全外路径 `rm`/`cp` 场景在固定 `0.14.23` 上必须复现**误拦截 exit 2**（缺陷本身）；旧版也放行则矩阵空转，必须重写矩阵而非放行部署。
4. **全局覆盖与 smoke**：矩阵与回滚演练 PASS 且用户授权后覆盖本机全局；新 shell 复核 identity 全同源 `0.14.24`；`openlogos smoke`（SMOKE-core-195）独立授权执行。
5. 回滚制品固定 0.14.23 tarball（SHA-256 `de042d28db4e143a0da0e1e4dc63a9169557ac9cc4dde4ead8e8164ccf507a5b`）；回滚自检失败不得覆盖全局。

### 场景验收条件

#### S19 候选发布与 smoke 门禁

- 0.14.24 候选身份全源一致（UT-S19-41 tripwire）；SMOKE-core-195 全链 PASS 且 0.14.23 误拦对照有效；部署与 smoke 各为独立人类确认点。

### 非目标

- 除 Bash 写命令路径级管辖判定修复外零新增语义；不执行 npm publish、Git tag、GitHub Release、官网发布或 git push。

## 生命周期命令 fail-closed 与状态对账需求

### 用户价值

20260907 真实事故（runlogos 面板僵死复盘）暴露：`fix-guard-check-bash-write-target-jurisdiction` 提案在部署与 smoke 全部实际完成后，因执行 Agent 漏跑 `openlogos deploy-done`，`DEPLOY_DONE` 缺失，随后三处防线全部失效——

1. `openlogos smoke` 在 deploy 门未过的状态下照常执行并写入 `SMOKE_PASS`。而 S19「smoke 前置依赖 deploy-done」章节**早已强制要求**「提案声明需 smoke、部署决策无冲突、`DEPLOY_DONE` 存在、`[deploy]` 全勾」为 smoke 前置校验，并要求缺标时提示先执行 `openlogos deploy-done`；实现（`cli/src/commands/smoke.ts`）完全没有该校验，属**规格已定、实现缺失**的缺陷。
2. `openlogos archive` 同样没有链条校验（`cli/src/commands/archive.ts` 不检查 `VERIFY_PASS` / `DEPLOY_DONE` / `SMOKE_PASS`），带着缺口的提案被成功归档，缺陷被永久固化进归档记录。
3. `status` / `next` 的 step 派生在 `DEPLOY_DONE` 缺失时永远停在 `ready-to-deploy`，`SMOKE_PASS` 等下游强证据永远不被评估——矛盾状态（smoke 已过、deploy 未落标）**沉默停滞**，宿主面板长期显示「请执行部署任务」的僵死提示，无任何对账建议，人也看不出到底缺什么。

用户价值是让漏标**造不出来**（fail-closed 收口）、即使因历史或旁路已存在也**藏不住**（对账投影）：单点遗漏不再放大为长期僵死状态，且任何缺口在下一次 `status` / `next` 调用时即被点名并给出一条命令的补救路径。

### smoke fail-closed 前置校验要求（S19）

1. `openlogos smoke` 在执行 `smoke.command` **之前**必须完成前置校验，任一不满足即 fail-closed 拒绝执行：提案声明需要 smoke（`smoke_required=true`）、提案部署决策无冲突、`DEPLOY_DONE` 存在、`tasks.md` 的 `[deploy]` section 已全部勾选。
2. fail-closed 拒绝时**绝不执行 smoke.command、绝不写 `SMOKE_PASS` / `SMOKE_FAIL`、绝不生成 smoke 报告**；以稳定错误码信封写 stderr 并非零退出，`--format json` 下走通用错误 envelope。
3. 错误信息必须给出**一条可直接执行的补救命令**：缺 `DEPLOY_DONE` 提示先完成部署并执行 `openlogos deploy-done`；`[deploy]` 未全勾提示补齐部署任务后执行 `openlogos deploy-done`。
4. **禁止 auto-heal**：`openlogos smoke` 不得在检测到缺标时自动补写 `DEPLOY_DONE`——那会绕过半自动模式下 `deploy-done` 的人类确认点语义并掩盖遗漏事实。
5. 前置全部满足时行为**零回归**：既有 sandbox、runner / reporter 覆盖判定、gate 判定、skip 统计口径与 `--auto` 自动执行信号逐项不变。

### archive 链条校验要求（S09）

1. `openlogos archive <slug>` 在移动提案目录**之前**必须校验完成链条：`VERIFY_PASS` 存在且 `VERIFY_FAIL` 不存在为必备；提案声明需要部署时还须 `DEPLOY_DONE` 存在；提案同时声明需要 smoke 时还须 `SMOKE_PASS` 存在且 `SMOKE_FAIL` 不存在。
2. 任一不满足即 fail-closed 拒绝：**不移动目录、不删除 guard、不产生任何部分状态更新**，以稳定错误码文本写 stderr 并非零退出（archive 保持纯文本命令，不新增 stdout JSON envelope），并给出对应的补救命令。
3. 无需部署的提案链条只到 `VERIFY_PASS`，行为零回归；`deployment_decision_conflict=true` 时 archive 本就不得作为主动作，语义不变。

### 状态对账投影要求（S05 / S11）

1. `status` / `next` 在活跃提案派生停在 `ready-to-deploy`、但发现**矛盾的下游证据**（`SMOKE_PASS` 或 `SMOKE_FAIL` 在场，或 `[deploy]` 已全勾）而 `DEPLOY_DONE` 缺失时，必须在 `active_change` 上输出只读投影 `state_inconsistency`，含矛盾类型（kind）、具体证据清单（evidence）与补救命令（remediation）。
2. `next` 的人类可读引导必须同步显式给出补救建议（`openlogos deploy-done`），不得继续沉默重复「请执行部署任务」。
3. 该投影为**每次调用的即时只读派生**：不落盘、不缓存、不改 `proposal_step` 派生本身、不写任何 marker；一致状态下字段不出现，零漂移。
4. 投影只描述事实矛盾并给建议，**不自动修复**——落标仍只能由 `openlogos deploy-done` 这一唯一 writer 完成。

### S21 场景文档化要求

场景总览已登记 S21（标记部署完成）并链接 `core-S21-deploy-done-marker.md`，但该文件缺失——S21 的时序、异常与追溯从未文档化，是本次事故所涉闭环唯一缺文档的场景。必须补齐完整场景文档：`deploy-done` 受控落标的目标、参与者、前后置条件、Mermaid 时序（verify 校验 → `[deploy]` 勾选同步 → 旧 smoke 标记清理 → 写标）、异常与边界、追溯，并覆盖消费侧（smoke / archive / status / next 如何消费 `DEPLOY_DONE`）。

### 场景验收条件

#### S19 smoke 门禁

- 活跃提案缺 `DEPLOY_DONE` 时 `openlogos smoke` fail-closed 拒绝：非零退出、错误码稳定、提示含 `openlogos deploy-done`，且 `SMOKE_PASS` / `SMOKE_FAIL` 与 smoke 报告均未产生。
- `[deploy]` 未全勾时同样 fail-closed 拒绝并给出补救命令。
- 四项前置全部满足时放行，既有 gate / 覆盖 / sandbox 判定逐项零回归。

#### S09 变更生命周期

- 缺 `VERIFY_PASS` → archive 拒绝；需部署提案缺 `DEPLOY_DONE` → 拒绝；需 smoke 提案缺 `SMOKE_PASS`（或存在 `SMOKE_FAIL`）→ 拒绝；三者均不移动目录、不删 guard。
- 无需部署的提案在 `VERIFY_PASS` 后照常归档（零回归）。

#### S05 下一步建议

- 构造「`SMOKE_PASS` 在场而 `DEPLOY_DONE` 缺失」的孤儿状态：`next` 输出 `state_inconsistency` 投影且人读引导含 `openlogos deploy-done` 补救建议。
- 一致状态下 `next` 输出不含该字段，既有引导逐字不变。

#### S11 状态进度

- 同一孤儿状态下 `status --format json` 的 `modules[].active_change.state_inconsistency` 在场且 `kind` / `evidence` / `remediation` 三字段齐备。
- 一致状态下该字段不出现；`proposal_step` 派生结果在两种状态下均与修复前一致（投影不改派生）。

#### S21 deploy-done 受控落标

- `core-S21-deploy-done-marker.md` 存在且含目标、参与者、前后置条件、Mermaid 时序、步骤说明、异常与边界、追溯；场景总览链接可达。
- `deploy-done` 命令行为零变化（既有校验、`[deploy]` 勾选同步、旧 smoke 标记清理逐项保持）。

### 非目标

- 不改 `openlogos deploy-done` 的命令行为、校验集合与唯一 writer 地位。
- 不实现 auto-heal（smoke 自动补写 `DEPLOY_DONE`）。
- 不改 `proposal_step` 派生本身与 flow 节点定义；不新增 marker、gate、cache 或落盘状态。
- 不给 `openlogos archive` 新增 stdout JSON envelope。

## OpenLogos 0.14.25 候选发布需求

### 用户价值

三处修复均落在 `openlogos smoke` / `openlogos archive` / `status` / `next` 的 CLI 行为上：不发布不部署，本机全局运行的 0.14.25 之前版本将继续带着漏标缺口运行——smoke 仍可在 deploy 门未过时写 `SMOKE_PASS`、archive 仍可归档缺口提案、面板仍会僵死。用户决策 C01：发 0.14.25 并本机全局部署，早上线早止损。

### 候选发布要求（S19）

1. **候选身份链同步**：CLI package/lockfile、全部随包 plugin/资产模板 manifest、package asset manifest、`LOCAL_RELEASE_CANDIDATE_VERSION=0.14.25`、`LOCAL_RELEASE_ROLLBACK_VERSION=0.14.24` 与发布身份 tripwire/golden 全链一致；真实 `npm pack` 冻结唯一 tarball SHA-256。
2. **隔离矩阵（部署前强制）**：一次性 npm prefix 安装固定 tarball，从绝对入口验收——candidate identity 无 workspace link；**fail-closed 拒绝矩阵**（缺 `DEPLOY_DONE` 的 smoke 拒绝、`[deploy]` 未全勾的 smoke 拒绝、缺 `VERIFY_PASS` / 缺 `DEPLOY_DONE` / 缺 `SMOKE_PASS` 的 archive 拒绝）；**对账投影**（孤儿 `SMOKE_PASS` 状态下 `status` / `next` 输出 `state_inconsistency`）；**补标后全链放行**（执行 `openlogos deploy-done` 后 smoke 与 archive 恢复放行）；`0.14.24→0.14.25` roundtrip 无混装。
3. **零回归对照（强制）**：同一缺标场景在固定 `0.14.24` 上必须复现**缺陷本身**——smoke 照常执行并写 `SMOKE_PASS`、archive 照常成功、`status` / `next` 无 `state_inconsistency` 字段；旧版也拒绝则矩阵空转，必须重写矩阵而非放行部署。
4. **全局覆盖与 smoke**：矩阵与回滚演练 PASS 且用户授权后覆盖本机全局；新 shell 复核 identity 全同源 `0.14.25`；`openlogos smoke`（SMOKE-core-196）独立授权执行。
5. 回滚制品固定 0.14.24 tarball 并留痕 SHA-256；回滚自检失败不得覆盖全局。

### 场景验收条件

#### S19 候选发布与 smoke 门禁

- 0.14.25 候选身份全源一致（UT-S19-45 tripwire）；SMOKE-core-196 全链 PASS 且 0.14.24 缺陷对照有效；部署与 smoke 各为独立人类确认点。

### 非目标

- 除生命周期 fail-closed 与状态对账修复外零新增语义；不执行 npm publish、Git tag、GitHub Release、官网发布或 git push。

## 切片规划单条受控写入口要求

### 用户价值

切片事务把「写一次切片规划」拆成 `submit-content`（×2 slot）→ `seal` → `apply` 共 6 次 CLI 往返，每次都是失败机会；实测某提案 apply 曾因 `task_text` 与 `[code]` 条目非逐字一致而拒绝，该拒绝不保护任何用户可感知价值——实际写入方只有一个顺序执行的 AI，且 `tasks.md` 与 manifest 均受 git 跟踪。同时，**切片规划的结构化产物不得改由 AI 自行写入**：流程判断必须使用结构化数据，若把 `owned_test_ids` 改从 `tasks.md` 散文解析，实测会把正文中「被提及」而非「被拥有」的测试 ID 一并算入，使验收 eligible 集合多算并以缺结果误红。

### 验收条件

#### S32 切片规划

- **GIVEN** 活跃提案处于 ready-to-implement 且 `[code]` 未填
- **WHEN** 执行 `openlogos slice plan --file <slices.json>`（`slices.json` 含 `slice_id` / `owned_test_ids` / `runner_selectors` / `spec_targets`）
- **THEN** 命令一次性完成：校验结构化输入 → 写 `tasks.md` 的 `[code]` 段 → 写 `TEST_SLICE_MANIFEST.json` → 依**刚写出的** `tasks.md` 自算 `task_fingerprint`；全过程一次 CLI 往返，无 slot、无 staging、无 seal、无 receipt
- **AND** 结构化产物的生成权在 CLI，不由 AI 直接写入 manifest
- **AND** 重复执行幂等：同一 `slices.json` 重跑得到同一 `[code]` 与同一 manifest

#### S32 校验失败零副作用

- **GIVEN** `slices.json` 结构非法（缺字段、`slice_id` 重复、`owned_test_ids` 含未定义 ID）
- **WHEN** 执行 `openlogos slice plan`
- **THEN** 非零退出并报稳定错误码，`tasks.md` 与 `TEST_SLICE_MANIFEST.json` 均不被修改

### 保留不变（零回归边界）

- `verify` 的 `slice-checkpoint` 增量验收（收窄验收分母与实际执行）逐项不变——「每个切片实现后能单独通过验收」是产品能力，不随事务删除。
- `TEST_SLICE_MANIFEST.json`、`SLICE_CHECKPOINTS.jsonl` 作为结构化事实源保留。
- `slice_state` / `code_slices_green` / `slice-exit` 切片循环能力保留。
- `task_fingerprint` / `spec_fingerprint` 保留，其 stale 判定由阻塞降级为警告。

### 非目标

- 不触及合并事务（`merge transaction` 命令族）与 `openlogos merge`——归后续提案。

## merge 直接合并与规格结构检查要求

### 用户价值

合并事务把「把 N 个 delta 合进主文档」拆成 N×3 + 3 次 CLI 往返（11 目标的提案即 36 次），每次都是失败机会；其保护的「多方并发写同一批文件的原子性」在实际场景中不存在——写入方只有一个顺序执行的 AI，且 `logos/resources/` 受 git 跟踪。2026-09-07 的三向死锁（reopen 拒 / abort 拒 / merge 认为已完成）正是该外壳的产物。

同时，seal preflight 承担的**规格结构检查**（重复 ID、表格列数）是真实价值——它曾发现同一测试 ID 被两个用例共用、验收结果被静默覆盖。删除事务不得连带丢失该能力，故同批提供独立命令替代。

### 验收条件

#### S09 merge 直接合并

- **GIVEN** 活跃提案的 `[delta]` 已全部产出且 change-lint 通过
- **WHEN** 执行 `openlogos merge <slug>`
- **THEN** 命令**一次调用**完成：读 `deltas/` → 逐目标合成最终字节（含物质结果复验）→ 原子落盘全部目标 → 写含 `test_change_set` 的 `SPEC_MERGED`
- **AND** 无 content slot、无 staging、无 seal、无 receipt、无相位机
- **AND** 合并中途任一目标失败即整批回滚，主文档保持合并前字节，并提示 `git checkout logos/resources/` 作为回滚点

#### S09 SPEC_MERGED 结构化字段零回归

- **GIVEN** merge 成功
- **THEN** `SPEC_MERGED` 含 `test_change_set` 结构化字段，其 schema 与内容口径与事务时代逐字段一致；verify / change-lint / test-slice-manifest 三处消费方读取行为零改动

#### S09 规格结构检查独立可用

- **GIVEN** 测试规格中存在重复 ID 或表格列数异常
- **WHEN** 执行 `openlogos lint-specs`
- **THEN** 命令报出重复 ID 与结构问题并非零退出
- **AND** 该命令**不参与任何门**——merge / verify / archive 均不因其结论而阻断；它是用户主动运行的诊断工具

#### S09 已合并提案的增量修正

> 来源变更：merge-amend-merged-change。已合并提案发现规格写错后，原「`git checkout logos/resources/` 回到合并前再重跑」在规格已提交后走不通，「删标记再合并」又会把测试变更集缩小到只剩新一轮（2026-09-19 事故：`changed_test_ids` 27 → 2 → 0 → 0）。本组验收条件定义唯一的正式修正路径。

- **GIVEN** 活跃提案已合并（`SPEC_MERGED` 在场且含合并基线记录），随后修改了 `deltas/` 下的文件
- **WHEN** 执行 `openlogos merge <slug>`
- **THEN** 同一条命令执行**增量修正**，不需要新参数、新子命令或新标记文件：上次合并涉及的目标从「合并前字节」重新合成当前 delta，新增目标以当前主文档为起点，上次涉及、这次已删 delta 的首次 MODIFY 目标恢复为合并前字节
- **AND** 修正后的 `test_change_set` 按「合并前 → 修正后」整体重算，覆盖各轮改动的全部测试 ID，不会缩小为只剩最近一轮
- **AND** 全部目标与改写后的 `SPEC_MERGED` 一次原子落盘，失败整批回滚，状态声明沿用既有三档
- **AND** 不调用 `resetCodeSection`，`tasks.md` 的 `[code]` 段原样保留
- **AND** 当前 delta 与上次合并的 delta 摘要相同时如实返回 `already-merged`（幂等），不改动任何文件、不清除任何事实

#### S09 增量修正的合并基线证据

- **GIVEN** 任一提案首次合并成功
- **THEN** `SPEC_MERGED` 为每个 canonical target 记录可独立校验的合并前证据：首次模式（CREATE / MODIFY）；CREATE 记「不存在」，MODIFY 记合并前**实际字节**的 sha256 与写入 git 对象库的 blob id（合并前工作区有未提交修改时也是真实 before）；以及合并后 sha256 和已应用目标集
- **AND** 增量修正读回合并前字节时以 sha256 复核；读不到（非 git 仓库、对象已被清理）或不匹配即拒绝，不降级为任何推断

#### S09 增量修正的拒绝边界

- **GIVEN** 已合并提案的 delta 已修改，且满足以下任一条件：① `SPEC_MERGED` 没有合并基线记录（本版之前合并的旧标记）；② 合并基线不可读或 sha256 不匹配；③ 上次合并涉及的目标在主文档中已不等于上次记录的合并后 sha256（被其他提案或手工修改过）；④ 首次以 CREATE 新建的目标在当前 delta 中已不再涉及；⑤ 原型资产发生变化
- **WHEN** 执行 `openlogos merge <slug>`
- **THEN** 在任何写入前拒绝，以稳定错误码点名原因与涉及文件，并给出手工处理方式；`logos/resources/`、`SPEC_MERGED` 与提案目录内全部标记零改动
- **AND** 旧标记**一律拒绝**，不从 git 历史回推合并前字节（父提交既可能已含合并结果，也可能早于脏工作区的真实 before）；主文档漂移不做三方合并

#### S09 增量修正与 change-lint 同判

- **GIVEN** 已合并提案的 delta 已修改且合并基线可用（修正待应用）
- **WHEN** 分别执行 `openlogos change-lint` 与 `openlogos merge <slug>`
- **THEN** 两者以合并基线为可信 before，执行与首次合并同等口径的依赖前态检查（整文件封装、ADDED 合成唯一性、测试后态重复 ID、列数欠债继承、条目守恒），结论一致：修正引入条目丢失、重复测试 ID 或非法整文件封装时同判拒绝，合法修正（含首次 CREATE 目标的重修）同判通过
- **AND** delta 摘要与已合并摘要相同时，change-lint 保持既有「合并完成后不重放」语义

#### S09 增量修正使旧验收事实失效

- **GIVEN** 已合并提案已有验收或交付完成事实（`VERIFY_PASS`、`VERIFY_FAIL`、`DEPLOY_DONE`、`SMOKE_PASS`、`SMOKE_FAIL` 任一在场）
- **WHEN** 增量修正成功
- **THEN** 上述标记全部清除，提案回到待 verify；未重新 verify 即执行 `openlogos archive` 被既有归档门拒绝
- **AND** 仅当已确认规格与 `SPEC_MERGED` 整批回到修正前字节（落盘原语返回 `rolled_back === true`，或标记清除阶段失败、规格尚未写入）时，被清除的标记恢复原状；回滚未完成、已提交后清理失败或状态不可确认时标记保持缺失、如实报告不可确认状态；任何中断态只会偏向「需要重新验收」，不会出现新规格或状态不可确认的规格配旧通过事实
- **AND** 幂等 `already-merged` 不清除任何标记

#### S09 宿主可读的增量修正事实

- **GIVEN** 已合并的活跃提案
- **WHEN** 执行 `openlogos status --format json`
- **THEN** `modules[].active_change.spec_amend` 只读投影已合并 delta 摘要、当前 delta 摘要、是否有待应用修正及修正受阻原因；未合并提案不出现该对象
- **AND** `openlogos merge --format json` 以 `result: merged | amended | already-merged` 区分首次合并、增量修正与幂等，并返回本次 delta 摘要、目标清单与被清除的标记
- **AND** 宿主据此判断，不再自行比较 delta 与主文档字节

### 非目标

- 不触及 change-lint 的 L8 / L9 / L10（归后续提案）。
- 不触及 1a 已确立的 `slice plan` 与 slice-checkpoint 增量验收。

## merge 目标集由 delta 文件派生要求

### 用户问题与价值

合并需要知道「把哪些 delta 合进哪些主文档」。此前这个集合来自作者在 `proposal.md` 中手工枚举的闭包计划，与磁盘事实是两份数据，因此需要 P==T==D 三方对账来发现它们不一致——而不一致本身正是手工枚举带来的。

真正可靠的事实源是 `deltas/` 目录本身：作者产出了哪些 delta，就要合并哪些目标。这个集合不需要声明，只需要枚举。

### 核心需求

1. **目标集是 `deltas/` 的无逻辑投影**：每个可 merge 的 delta 文件经唯一的路径映射判据得到唯一 canonical target；merge 不读 `proposal.md` 的任何 YAML 声明。
2. **模式按磁盘事实即时判定**：目标文件存在即 MODIFY、缺失即 CREATE，在 merge 执行时判定。计划与事实分离所导致的「模式漂移」在结构上不再可能发生。
3. **路径非法即 fail-closed**：无法映射为 canonical target 的 delta（越界、`..`、未知类别目录）必须在写入任何文件前整体失败并点名该文件。
4. **存量兼容**：历史提案中已写的 `baseline_closure` 块被忽略而非报错，不做迁移。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-DERIVE-01 | merge 目标集等于 `deltas/` 下可 merge delta 的路径映射结果，逐个一一对应；merge 全程不读取 proposal 的 YAML 声明 |
| AC-DERIVE-02 | 目标存在判 MODIFY、缺失判 CREATE，且在 merge 执行时按磁盘事实判定 |
| AC-DERIVE-03 | 路径不可映射的 delta 在写入前整体失败并点名文件，`logos/resources/` 零改动 |
| AC-DERIVE-04 | 存量 `baseline_closure` 块不产生任何 violation 或 warning |

### 追溯

- 场景：S39 delta→canonical target 派生。
- 测试：UT-S39-68、UT-S39-69、ST-S39-30。

## verify 判定层收敛与 0.15.0 发布要求

### 用户问题与价值

`openlogos verify` 此前让三层同时参与放行：作者在设计期勾选的覆盖度清单、机器观察到的测试执行结果、人工维护的 AC 追溯矩阵。第一层与第三层是「人声称覆盖了」，第二层与 ID 覆盖检查是「机器看到确实跑了」。让声明参与放行，等于让声明覆盖事实。

同时，真正不可替代的那条判据必须留下：**规格声明了哪些用例，就必须都真的跑过**。否则「规格声明 10 个、只实现 3 个、那 3 个绿了」也会判通过，规格驱动的核心价值就没了。

### 核心需求

1. **Gate 判据收敛为三项**：结果账本自洽、零失败、零未覆盖。设计时覆盖度清单与 AC 追溯矩阵不再参与判定，其报告段与 JSON 字段一并移除。
2. **ID 覆盖检查完整保留**：规格声明的 ID 集合必须是测试结果中出现的 ID 集合的子集；未覆盖时判 FAIL 并逐个点名。
3. **文档保留**：测试规格中的「三、覆盖度校验」小节与 AC 追溯行作为文档保留，供人阅读，不被解析。
4. **0.15.0 为破坏性版本**，不做兼容层；以真实 tarball 在一次性隔离 npm prefix 中证明安装态身份与行为。
5. **不做本机全局安装**：全局保持 0.14.25 直到 runlogos 侧改造完成（减法方案 §13 保险条款）。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-VERIFY-LAYER-01 | Gate 判据恰为三项；设计时清单未勾选或 AC 追溯缺链均**不影响** Gate 结论 |
| AC-VERIFY-LAYER-02 | 规格声明 ID 未全部出现在结果中时判 FAIL 并逐个点名；该判据强度与收敛前逐字相同 |
| AC-VERIFY-LAYER-03 | 报告与 JSON envelope 不再含 `checklist` / `ac_trace` 字段与其失败原因码 |
| AC-RELEASE-0150-01 | 隔离 prefix 内 candidate identity 全部来自固定 tarball，无 workspace link |
| AC-RELEASE-0150-02 | 已删除的命令面（`merge transaction *`、`merge-apply`、切片事务）一律非零退出；`merge <slug>` 一次调用完成多目标合并 |
| AC-RELEASE-0150-03 | `change-lint` 为 9 项；`slice plan` 与 `lint-specs` 可用 |
| AC-RELEASE-0150-04 | **本机全局仍为 0.14.25**——部署全程未触碰全局 prefix |

### 追溯

- 场景：S13 消费 verify 结果、S19 发布与安装态 smoke。
- 测试：UT-S13-67～68、ST-S13-19、UT-S19-46、ST-S19-22。
- 部署后 smoke：SMOKE-core-197～199。

## Delta RENAMED op（文档标题更名）需求

### 背景与问题

四个既有 delta op 无一能改写标题行：`ADDED` 顶层恒发 level 2、`MODIFIED` 保留原标题行、`REMOVED` 整节删除、`REMOVED-ITEMS` 是纯声明。因此「文档标题仍写着已删机制名」这类事实错误，在方法论内**无法修正**——唯一出路是越出 delta 手工改，代价是该次变更不可追溯，且限制会随每一轮减法反复复发。

### 用户故事

作为规格文档的维护者，我需要通过 delta 修改某个章节（含文档级 H1）的标题文本，同时保证正文、层级与位置逐字节不变，以便文档命名能跟随机制演进而不脱离变更追溯链。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-RENAMED-01 | delta 支持 `## RENAMED — <章节锚>` 块；块正文恰一行，即新标题文本 |
| AC-RENAMED-02 | 应用后目标章节标题文本被替换，**层级不变**（H1 更名后仍是 H1） |
| AC-RENAMED-03 | 应用后章节正文与子章节**逐字节不变**，章节在文档中的位置不变 |
| AC-RENAMED-04 | 锚定语义与既有 op 同源：支持标题路径锚与序数锚；命中 0 或多个一律 fail-closed 并给出可定位诊断 |
| AC-RENAMED-05 | 块正文非恰一行（空、多行、以 `#` 开头）一律拒绝，且拒绝时目标文档零改写 |
| AC-RENAMED-06 | `change-lint` 接纳含 `RENAMED` 的 delta（不判缺段标记）；`merge` 正确应用；两侧判据同源 |
| AC-RENAMED-07 | `RENAMED` 不增删结构化条目，故不产生条目守恒（L8）判定 |

### 非目标

- 不支持「更名同时改正文」——那是 `RENAMED` + `MODIFIED` 两块的组合，不是一个 op 的职责。
- 不支持在文档中间**插入**新标题（例如为丢失父标题的孤儿小节补回章节头）。该能力仍缺失，属已知边界，不在本次范围内。

## verify 人工用例判据单一事实源与一致性判据输入要求

### 用户问题与价值

下游 RunLogos 一个**零失败、100% 覆盖**的提案被 Gate 3.5 以「result ledger is inconsistent」拒收，
而账本与验收报告各自都是自洽的。排查落到 verify 自身的两处判据：

- **判据分叉**：人工用例（manual）的判定不只看测试用例表**首格**里 ID 之后的标记，
  还对**整行**做 `[manual]` 子串匹配。于是一条**描述列写了裸字面量**的自动化用例被判为人工用例，
  从 `defined` 删除、从 `executed_count` 的结果过滤中排除；而 `passed_count` / `skipped_count`
  不经该过滤——同一屏的两个计数器取自不同集合。
  触发形态毫不刁钻：**「manual 标记排除」这条能力自己的元用例**，描述里必然要写出那个标记。
- **一致性判据消费展示值**：覆盖率先被 `Math.round` 成整数百分比，一致性判据再拿
  `coverage_pct === 100` 去比。`defined` 足够大时（实测 6427），少 1 条未覆盖的真实覆盖率 99.98%
  被舍入成 100，于是「99.98% 覆盖 + 1 条未覆盖」这一**完全自洽**的状态被判为账本矛盾。

两者叠加使下游三条路全红：结果不入账命中前者、结果入账命中后者、改写触发行则破坏
`SPEC_MERGED` 对已合并测试规格的逐字节封印（merge 后无合法编辑入口）。
**下游不存在可用绕行**——判据在 CLI 内，必须在此修。

价值：把「某 ID 是不是人工用例」与「账本是否自洽」这两件事各自收敛到**一个**判据上。
判定认结构位置与事实本身，不认叙述文本，也不认显示形态。

### 核心需求

1. **manual 标记的声明位只在首格**：判定只读测试用例表首格中 ID 之后的标记
   （`[manual]` / `[manual/<平台>]`）。描述列、断言列、备注列中出现的标记字面量是**叙述文本**，
   一律不参与判定——与 change-lint「散文里提及 ID 不算保留」同一原则。
2. **manual 判定单一事实源**：`defined` / `executed` / `passed` / `skipped` / `uncovered` 与报告渲染
   必须消费**同一个**判定函数。任一计数器自带一套读法即为回归。
3. **一致性判据只消费精确计数**：`coverage_full_with_uncovered` /
   `coverage_incomplete_without_uncovered` / `pass_rate_below_100_without_fail` 等判据改用
   覆盖与通过的**计数比较**；`coverage_pct` / `pass_rate_pct` 仅用于展示，**不得**参与任何判定。
4. **既有判定强度零放宽**：真人工用例（首格带标记）仍被排除；未定义 ID 与人工 ID 出现在结果中
   仍判 FAIL；零失败、零未覆盖、账本自洽三项 Gate 判据本身不变。
5. **诊断必须能自证**：报告内部矛盾时，诊断须点名两个相互矛盾的计数器**取值与来源**，
   而不是笼统地报「result ledger is inconsistent」——后者会把 CLI 自身的算术分叉归咎于下游账本
   （实测导致下游约 40 分钟的误方向排查）。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-VERIFY-MANUAL-01 | 首格干净、**描述列含裸标记字面量**的用例被计入 `defined` 与 `executed`，且 `passed + failed + skipped == executed` |
| AC-VERIFY-MANUAL-02 | 首格带 `[manual]` 或 `[manual/<平台>]` 的用例仍被排除；排除集合与收敛前逐字相同 |
| AC-VERIFY-MANUAL-03 | `defined` / `executed` / `passed` / `uncovered` 与报告渲染取自同一判定函数（以同一函数被调用断言，非各自实现） |
| AC-VERIFY-COUNT-01 | `covered == defined - 1` 且 `defined` 足够大时（真实覆盖率 99.5% 以上），**不得**产出 `coverage_full_with_uncovered` |
| AC-VERIFY-COUNT-02 | 一致性判据的输入为精确计数；把 `coverage_pct` / `pass_rate_pct` 改为任意舍入精度都不改变任何判定结论 |
| AC-VERIFY-COUNT-03 | 真实矛盾（如结果含未定义 ID、计数确实不等）仍被判出，判定强度不放宽 |
| AC-VERIFY-MANUAL-04 | 修复进入**本机全局安装态**，并由安装态 smoke 证明（仓内源码修好但安装态未更新不算达成） |

### 非目标

- 不改 CLI 命令面、参数、退出码与 `--format json` 的字段集。
- 不改 Gate 3.5 的三项判据本身，不放宽任何既有拒收条件。
- 不执行 `npm publish` / git tag / GitHub Release（C01 用户裁定：只装本机）。

### 追溯

- 场景：S13（verify 结果账本与一致性校验）。
- 测试：`core-S13-test-cases.md`（UT-S13-69 起、ST-S13-20 起）。
- 部署后 smoke：`core-smoke-test-cases.md`（SMOKE-core-208 起）。
- 来源：下游 RunLogos bug report
  `logos/resources/reference/openlogos-verify-manual-marker-whole-line-count-skew-bug-report.md`。

## S35/S09: 防过度设计的规模信号（变更类型 ↔ delta 层面观测 + 最小实现论证模板段）

**动因**：「防过度设计」三批落地的前两批（下游已归档 `20260919-2315-add-necessity-review-anti-overdesign`、`20260920-0418-observe-necessity-self-release`）产出的全部是**提示词文本与观测字段**——告诉 reviewer 要审必要性、告诉主 agent 驳回要举证。它们依赖 agent 读了并且照做，整套机制**没有一条机器可查、不依赖 agent 自觉的硬信号**。原始诊断 6 条中已收口 5 条，剩下的第 ④ 条只能在上游做：**变更类型形同虚设**——近 30 个提案中声明「代码级修复」的，实际改了 3–8 个 delta、跨 2–4 层规格。该条的两个判据源（`proposal.md` 的「变更类型」、delta 层级）都是 OpenLogos 的产物与判据，下游改不了。

第二条动因：proposal 必须论证「为什么不能更小」这条规矩在下游复盘时立下并确有实效，但它**只存在于那两份 proposal 的正文里**——模板没有这一段，没有任何机制提示下一个提案写它。换一个会话、换一个 agent，这条规矩就丢了。

**场景**：① 产出方运行 `openlogos change-lint` 时，CLI 比对提案声明的变更类型与实际铺开的 delta 规格层，不相称即在既有 `warnings[]` 通道报出，不阻断、不改 exit code；② 用户运行 `openlogos change <slug>` 创建提案时，产出的模板在「变更类型」之前带一段「最小实现论证」提示，要求落笔时先检索既有机制、论证为什么不能更小、写明主动砍掉了什么。

**验收条件**：

1. **观测规则的定性（不是方法论判据的投影）**：变更传播规则（`spec/change-management.md` §变更传播规则）表头为「**最少**需要更新」，给的是**下界**不是上界，因此「实际层超出」**不等于违反方法论**。本能力新增的层面对照表是为拿到诊断④ 的量而**新立的一条观测启发式**，命中只说明「声明类型与实际铺开的规格面不相称，值得看一眼」。warning 的 `message` / `fix_hint` **不得**措辞为「违反方法论」或等价表述。

2. **免计层级表（逐项覆盖分类器全部合法类别）**：按声明类型给出**不计入越界**的 delta 层——

   | 声明类型 | 不计入越界的 delta 层 | 取此界的依据 |
   |---|---|---|
   | 代码级 | `test` | 方法论「代码 + **重新验收**」——重新验收可正当地带回归测试规格；`skills/change-writer` 亦允许代码级提案带 delta |
   | 接口级 | 上述 + `api` / `database` / `scenario` | 传播规则「API/DB + 编排 + 代码」 |
   | 设计级 | 上述 + `prd/2-product-design` / `prd/3-technical-plan` / `spec` / `skills` | 传播规则「原型 + 场景 + API/DB + 编排」；`spec` / `skills` 是方法论自身产物，改它们至少是设计级 |
   | 需求级 | 全部（恒不告警） | 传播规则「全链路」 |
   | 任意级 | `decisions` | 决策留痕是变更自身的元数据、非规格产物，与变更层级正交 |

   类别集合以分类器唯一事实源 `DELTA_TO_RESOURCE` 为准（`prd`/`api`/`database`/`scenario`/`test`/`decisions`/`spec`/`skills` 八类），`prd` 细到子目录（`1-product-requirements` / `2-product-design` / `3-technical-plan`），其余按一级类别；**新增 delta 类别时该表须同批扩充**。

3. **只统计参与合并的有效条目**：实际层级取既有 `classifyProposalDeltas()` 输出中 `mergeDisposition === 'mergeable'` 且 `lintValidity === 'valid'` 的条目。`explicitly_ignored`（reference / 隐藏文件）、`invalid`、未知类别与根下直放文件一律不计入——它们本就不进规格层，计入会把既有 L6 已覆盖的形态二次报成层级越界。

4. **声明类型的解析（既有机制不具备的新增能力，非等价提取）**：既有合法性正则是**包含式**检查（正文出现过任一类型即判合法），实测 `代码级（不涉及设计级或需求级变更）` 与 `设计级 / 代码级` 两种正文都通过，**不能**据以确定声明主体。故拆为两个函数、**共享同一份类型词表**（严禁第二份判据的落实方式是共享词表，不是共享正则）——
   - `isValidChangeType`：逐字节保留既有正则与语义，既有 `proposal_change_type_invalid` 的判定结果**零回归**；
   - `resolveChangeType`：取「变更类型」章节**首个非空行**作为声明主体、剥去其中的全角 `（…）` 与半角 `(…)` 说明文字、在剩余文本上全局匹配类型词，**恰好命中一个**才返回该类型，命中 0 个或 ≥2 个返回 `null`。

5. **`null` 静默**：`resolveChangeType` 返回 `null` 时**不告警**（宁可漏报不误报）。歧义不是缺陷形态，不新增违规码；注意歧义正文本身通过既有包含式合法性检查、**不会**触发 `proposal_change_type_invalid`，故两条通道同时静默——既有检查只覆盖「完全不含类型词」这一种形态。

6. **只走 warning 通道、单向告警**：新增码 `change_type_delta_layer_mismatch` 进 `ChangeLintWarningCode`，**不进** `ChangeLintViolationCode` 闭合枚举、**不改** exit code、**不改** 10/10 门禁计数、**不改**既有任何一条违规码的判据与文案；`warnings` 仍仅非空时出现。只在「实际层超出声明类型的免计集合」方向告警，**反向**（声明高层级而实际改得少）不告警——该形态未观测到，不预先造机制。

7. **提案模板新增「最小实现论证」段（刀二）**：`proposalTemplate` 的 zh / en 两套在「变更类型」之前插入 `## 最小实现论证`，含三个占位提示——先检索既有机制（列出查了什么、为什么不够用）、为什么不能更小、本提案主动砍掉了什么。两套模板须同批改动。

8. **该段不受任何既有检查约束**：**缺段不告警、未填不告警、占位残留不告警**，三者均不影响 lint 结果与 exit code。两重独立原因各自充分——① 既有占位符检查是**枚举特定占位文本**的正则而非泛化 `[...]` 匹配，新段的占位文本不在枚举内（本能力**不**把它加进枚举）；② 该检查只在 canonical 章节白名单循环体内被调用，新段不进白名单。该段是自律提示而非受检约束。

9. **零回归 + 非目标**：不把任一判定做成违规、不新增阻断点或人类门；不把「最小实现论证」列入 canonical 必填章节；不新增命令、配置项、账本或报表；不改 merge / verify / archive 的任何语义；不改 `skills/` 下任何 Skill 文本；不做反向告警；不在零样本期收窄免计层级表（**含本能力自身**——声明设计级而带 `prd/1-product-requirements` delta 的提案会命中该 warning，这是预期行为，收窄与否由观测期数据决定）；不处理「部署级变更」（传播规则表含该类型而合法集合只有四类，该偏差既有且正交）。

## S16: 非零退出码下 JSON envelope 完整输出要求

**动因**：下游 RunLogos driver 以管道读取 `openlogos verify --format json`，Gate FAIL 时 stdout 被截断在管道缓冲边界（RunLogos 侧观测 8192 字节），envelope 不是完整 JSON，driver 只能判 `verify-envelope-invalid-json`，repair prompt 拿不到失败明细（来源：RunLogos `BUGREPORT-slice-repair-successor-done-skips-verify-redispatch-loop.md`，run `drv-muhwbw2v-9soz`）。根因是 CLI 在 `console.log(JSON.stringify(envelope))` 之后**立即** `process.exit(<非零>)`：stdout 为管道时 Node 异步写出，`process.exit` 不等待缓冲排空即终止进程，超出一个管道缓冲的部分被丢弃。只有非零退出分支调用 `process.exit`，因此恰好只有 FAIL / 暂停时截断——而这正是消费方最需要明细的时刻。

**场景**：CI、脚本或 RunLogos 等外部工具以管道（非 TTY、非文件重定向）消费 `openlogos verify --format json` 或 `openlogos smoke --format json` 的 stdout，本次调用以非零退出码结束。

**适用范围**（本要求只约束以下四个 `--format json` 非零退出点）：

| 命令 | 分支 | 退出码 |
|---|---|---|
| `verify` | 切片 manifest 状态暂停（manifest 非 valid / 无 `verify_mode`） | 1（`test-slice-manifest-unsupported` / `test-slice-assignment-ambiguous`）或 2（其余暂停原因） |
| `verify` | 主输出 Gate 非 PASS | 1 |
| `smoke` | 无 smoke 结果文件但存在变更用例 | 1 |
| `smoke` | 主输出 Gate 非 PASS | 1 |

**验收条件**：

##### 正常：verify Gate FAIL 时管道读到完整 envelope
- **GIVEN** 项目状态使 `verify --format json` 的 Gate 非 PASS，且 envelope 序列化后超过一个管道缓冲（> 64KB）
- **WHEN** 消费方以子进程管道读取 `openlogos verify --format json` 的 stdout 直至 EOF
- **THEN** 读到的 stdout 为完整 JSON，`JSON.parse` 成功且 `command="verify"`、`data.gate.result` 与 CLI 判定一致；进程退出码为 1

##### 正常：verify 切片 manifest 暂停时管道读到完整 envelope
- **GIVEN** 活跃切片的测试 manifest 非 valid，`verify` 走暂停分支
- **WHEN** 消费方以子进程管道读取 `openlogos verify --format json` 的 stdout 直至 EOF
- **THEN** stdout 为完整、可解析的 envelope，`data.reason` 与 `data.slice_verification_state` 齐全；退出码与既有语义一致（`test-slice-manifest-unsupported` / `test-slice-assignment-ambiguous` 为 1，其余为 2）；暂停后 verify 不继续执行后续判定逻辑

##### 正常：smoke 非零退出时管道读到完整 envelope
- **GIVEN** `smoke --format json` 走「无结果文件但有变更用例」或「Gate 非 PASS」分支，且 envelope 超过一个管道缓冲
- **WHEN** 消费方以子进程管道读取 `openlogos smoke --format json` 的 stdout 直至 EOF
- **THEN** stdout 为完整、可解析的 envelope（`command="smoke"`）；退出码为 1；「无结果文件」分支在 JSON 模式下不再落入其后的文本错误输出

##### 约束：退出方式与兼容性
1. 上述四个点在 envelope 写出后**不得立即调用 `process.exit`**；改为设置 `process.exitCode = <原退出码>` 并从命令函数返回，由进程在 stdout 排空后自然结束。
2. 退出码**数值与语义不变**；envelope 结构、字段、marker 写入与结果文件**不变**——消费方只会多拿到此前被截掉的尾部字节。
3. 非目标：人类可读（text）输出路径的 `process.exit`、`check-ui-hash-match` 等输出很小且为 exit 0 成功路径的命令，均不在本要求范围内；CLI 全部命令、stdout 与 stderr、任何退出码下的管道输出完整性，由「S16: CLI 退出时管道输出完整排空要求」统一约束（入口设置阻塞写，不新增「输出并退出」helper）。

## guard 以版本控制内容为保护对象需求

### 用户问题与价值

launched 项目在无活跃提案时，用户反馈「改啥都需要立案，非常低效」。用户在 runlogos 准备 1.0.3 正式包时，`npm ci && … && npm run release:mac:local` 被 guard 拦截，最终只能手动执行。用户原话：「guard 更应该关心代码，而不是打包这种事情」；讨论中进一步明确：「只要不动代码/spec，都不应该阻拦」，以及「我认为以git为base，这个逻辑是站得住的」。

根因是 guard 对 Bash 的判定依据是**命令文字**，而不是**命令实际写到了哪里**，结果两头失准（runlogos 托管 guard，launched、无提案，只读复现）：

| 命令 | 修改前结论 | 问题 |
|---|---|---|
| `npm ci`、`mkdir -p dist/x` | 阻断 | 只写不入库的依赖与产物，拦截没有追溯价值 |
| `cd <根> && sed -i … src/a.js`、`ls && rm -rf src`、`echo x > src/a.js` | 放行 | 安全前缀对整条命令匹配，复合命令和重定向绕过写入门禁 |
| `node -e "…writeFileSync('src/a.js')"`、`find src -delete`、`curl -o src/x`、`python3 x.py` | 放行 | 安全前缀先判，或未知命令默认放行 |
| `git stash pop` | 放行 | 被安全前缀截胡，写入模式永远轮不到 |

立案的目的是保证「会进入版本控制的代码与规格」的变更可追溯。git 已经精确记录了哪些内容入库、哪些被改动，guard 应以它为判定基准：不入库的依赖、产物、日志、缓存不再需要立案；原先漏网的复合命令、脚本写源码则必须被发现。

### 核心需求

1. **保护对象**：launched、无活跃提案（无 `logos/.openlogos-guard`）、项目根位于 git 工作树内且 git 可用时，「受保护内容」为：已被 git 跟踪的文件；未被 git 忽略的新文件与新目录；`logos/resources/` 下未被 `guard.exempt` 命中的文件（无论是否被 git 忽略，C07）。此外有三类**不可豁免项**，先于硬编码白名单与 `guard.exempt` 判定，位于任何白名单或 exempt 目录之下都受保护：guard 自有状态 `logos/.openlogos-runtime/`；保护范围来源（任意层级 `.gitignore`、git 目录 `info/exclude`、项目根内的 `core.excludesFile`、`logos/logos.config.json`——即使被 git 忽略，C14）；git 元数据（git 目录下的路径）。写入受保护内容需要先立案。
2. **不保护的内容**（不可豁免项除外）：项目根之外的路径；现有硬编码白名单（`logos/changes/`、`.claude/` 等，唯一变化是 `.gitignore` 移出白名单）；`guard.exempt` 清单内的路径（字段缺省时为 `logos/resources/reference/` 与基线 staging 目录；配置损坏时视为空清单，不豁免任何路径）；被 git 忽略且未被跟踪的路径（`logos/resources/` 下的除外）。
3. **判定顺序固定**：以上规则按固定顺序判定，先命中先返回；被忽略目录下强制入库的已跟踪文件仍受保护，被忽略的规格文件仍受保护。完整顺序以功能规格「2.87 guard 以版本控制内容为保护对象」为准。
4. **Edit / Write / MultiEdit / NotebookEdit 事前判定**：按目标路径判定，受保护即阻断（exit 2，附变更管理指引），否则放行。
5. **Bash / PowerShell 以事后检查为主要防线（C06）**：调用前记录受保护内容的内容级快照，调用结束后对比；成功结束（PostToolUse）与失败结束（PostToolUseFailure）共用同一检查逻辑，命令先写后报错同样被发现。出现新的受保护变化时以 exit 2 反馈给 AI，列出变化文件、归因与恢复命令，要求回滚或先立案。事前只保留能从命令中直接确定写入目标且目标受保护的形态，以及保护范围变更命令的确认核验；解析不出写入目标的命令事前放行，由事后检查兜底。
6. **内容级快照与可恢复（C09）**：快照比较内容而非 `git status` 文本，覆盖全部已跟踪文件（干净文件经项目级原始字节基线缓存获得基线）、未被忽略的未跟踪文件、`logos/resources/` 下被忽略但受保护的规格文件、保护范围来源，以及 git 元数据（git 目录中的 `config`、`info/`、`hooks/`，和项目根内未跟踪的 `core.hooksPath` 目录）；记录存在性、文件类型与**原始字节**摘要（不经 `core.autocrlf`、clean filter 等过滤），变化判定也以原始字节为准。执行前内容按原始字节写入 git 对象库；反馈给出由事后检查引擎执行的恢复命令（`restore` 子命令），它先校验文件当前状态仍等于本次执行后的状态，不一致则拒绝恢复、只报告；恢复按目录项原子替换，不会沿符号链接写入；独立调用形态的 `restore` 不被事后检查报告（复合形态不享受）。guard 不自动执行恢复。
7. **执行记录生命周期（C12）**：快照按调用标识持久化为执行记录，只凭宿主给出的执行结束证据关闭（同一标识的非后台调用结束事件；后台任务被宿主工具结果确认已结束；或 Stop——它表明本回合前台调用已全部结束，因此关闭全部非后台记录，含被拒绝或被其他 hook 拦下的调用），关闭前做最终对比。后台记录另有两条关闭依据（fix-guard-background-record-never-closed）：其一，Stop 时宿主给出的后台任务现状（仍在进行中的任务清单）有效，且其中没有该记录的后台任务标识——只处理本会话、已取得后台任务标识的记录，只看标识是否在清单中，不看清单条目的状态，标识仍在清单中的记录一律保留；其二，记录建立超过 7 天且不属于当前会话，在任一检查点关闭，用于收掉会话退出或崩溃后没有任何后续事件的残留记录。两条依据同样在关闭前做最终对比。会话结束（含 `/clear`、切换会话）不清理记录，由下一会话接管并继续对比。未关闭的记录在之后的每个检查点都参与对比；判断「执行前已有改动」时以最早一个未关闭记录为基线，延迟写入不会被新快照吸收为既有改动。缺少调用标识时不按「最近一次」猜测关联。
8. **提案边界由 CLI 固定（C12）**：`openlogos change` 写入 guard 文件之前，先把所有未关闭记录中尚未报告的变化存为待报告项，提案开始前的后台写入不会混进提案期；`openlogos archive` 删除 guard 文件之前，把所有未关闭记录的基线整体更新为当时内容，提案期间的合法改动不会在归档后被误报。guard 文件被手动创建或删除时边界缺失，按原基线对比，提案期间的改动以「需向用户确认」各报告一次，宁可多报，不静默吸收。
9. **无法归因的变化与去重**：不能唯一归因到某次调用的变化，反馈标明「可能来自未结束的后台调用或用户手动修改，需向用户确认」并列出相关调用；AI 不得自行回滚这类变化。去重只针对同一变化事件：反复检查同一未变化状态只报一次；恢复后再次改为相同内容、或再次写入（即使内容相同），都会重新报告。
10. **git 命令放行（C05）与豁免边界（C10）**：无提案时 git 命令一律放行，包括 `checkout`、`merge`、`rebase`、`stash pop`、`reset --hard`、`checkout -- <文件>`、`restore`；防误删交给宿主权限系统。豁免只适用于可识别的独立 git 调用（各段只能是 git 调用或 `cd`，段间只用 `&&` / `||` / `;` 连接，不含重定向、管道、命令替换、子 shell、后台符、here-doc）；独立 git 调用不报告变化，存在未关闭记录时只把它改动的路径的基线更新为调用后内容。复合调用（如 `git status && node modify-source.js`、`git diff > src/a.ts`）不享受豁免，按普通 Bash 检查，反馈提示把 git 操作拆成单独调用。
11. **CLI 自身写入不误报（C13）**：可识别的独立 openlogos 调用与独立 git 调用同等对待；`openlogos sync` 重渲染托管区块与 `.gitattributes` 不被报告。openlogos 与其他命令组成的复合调用不享受豁免；保护范围变更子命令先经宿主审批（见「版本管理范围配置（ignore / exempt 与 init 建议忽略）需求」）。
12. **保护范围来源与 git 元数据受保护（C14）**：Edit / Write 直接修改 `.gitignore`、`logos/logos.config.json`、`.git/` 下文件被事前阻断；Bash 修改任意层级 `.gitignore`、`.git/info/exclude`、`.git/config`、`.git/hooks/*`、`core.excludesFile` 指向的项目内文件或 `logos/logos.config.json` 被事后检查发现；白名单与 `guard.exempt` 都不能豁免这些路径。`.gitignore` 托管区块只由经宿主审批的 `openlogos ignore` 与按配置重渲染的 `openlogos sync` 写入。
13. **非 git 回落**：项目根不在 git 工作树内或 git 不可用时，沿用修改前的 Bash 判定顺序（安全白名单先判、写入模式、解析不出即阻断）与 Edit / Write 白名单判定，不拍快照、不做事后检查；只有四处保守修改在两种模式下都生效：`.gitignore` 不在白名单内；不可豁免项受保护；exempt 从配置读取（字段缺省用与 R-REF / R-STAGING 等价的默认值，配置损坏时不豁免）；保护范围变更须宿主审批（C14）。
14. **多宿主分层一致（C11）**：保护对象一致——Cursor 与 Claude Code 对同一路径、同一 git 状态给出相同的「是否受保护」结论，共享同一组测试向量。阻断能力只按已接入且实测的事件声明：Cursor 文件编辑（IDE 与 CLI）为 `afterFileEdit` 事后报告，不承诺事前阻断；Bash 经新接入的 `afterShellExecution` 事后检查，反馈渠道以真实宿主实测为准。qoder / workbuddy / zcode 行为不变。
15. **分发**：guard、事后检查引擎与 hook 注册随安装包与 `openlogos sync` 分发；新建项目（init / adopt）与存量项目（sync）都获得新判据。
16. **共享状态可靠**：多个 hook 进程并发更新运行时状态时不丢失、不重复报告；已关闭的记录不会被迟到写入复活；锁超时、进程中断只会导致多报、延迟送达或更保守的判定，不会漏报。

### 已知覆盖限制

- 宿主始终不报告结束的后台任务（脱离会话的守护进程、缺少调用标识的调用），其执行记录若不属于当前会话，在建立超过 7 天后的下一个检查点关闭；期间的受保护变化以「需向用户确认」形式各报告一次，不会静默放过。超期关闭后，该进程之后的写入不再归到任何记录，只会在下一次调用建立快照时被当作执行前已有内容。
- 属于当前会话、又拿不到可信结束证据的后台记录（Stop 输入没有有效的后台任务现状，或记录未取得后台任务标识）不保证在 7 天内关闭：只要该会话仍在使用或被恢复，它就一直保留，换到另一个会话后才适用超期规则。
- git 自身触发的钩子（如 pre-commit 改写文件）归属该 git 调用；独立 git 调用执行期间，后台对同一路径的并发写入会随基线更新一起被吸收。
- 事后检查发现的是已经发生的写入；可恢复性由内容级快照保证，超过大小上限或无法读取的条目只记摘要，反馈中标明不可自动恢复。
- 威胁模型：guard 防的是 AI 无意或惯性越界，不防有意对抗的 agent（例如它可以修改白名单内 `.claude/` 的 hook 注册）。C14 的保证范围是：在宿主会弹出审批的模式下，保护范围变更必须经用户在宿主界面批准。

### 与既有需求的关系

| 既有需求 | 被取代的条款 | git 判据下 | 回落下 |
|---|---|---|---|
| 「guard-check Bash 写命令路径级管辖判定需求」 | 要求 3「解析不出 fail-closed，维持现行无条件拦截」；`BASH_SAFE_PATTERNS` 先判优先级 | 取代：解析不出事前放行、事后检查兜底；只读清单只用于跳过快照 | 原样生效 |
| 「Claude guard hook 管辖边界与阻断可见性需求」 | 管辖边界要求 3「项目根之内的判定语义逐项不变（白名单前缀表、Bash 安全/写入模式）」 | 取代：项目根之内按本需求的保护对象判定；管辖边界与阻断双通道输出保留 | 部分取代：`.gitignore` 移出白名单、不可豁免项先判、exempt 读配置（取代 R-REF / R-STAGING 硬编码）、保护范围变更须宿主审批；其余原样生效 |
| 「Cursor 完整宿主集成（三件套补齐）需求」 | 「IDE 侧共享同一 `hooks.json` 时按宿主能力自然获得 `preToolUse` 完整硬拦」 | 已在该需求的「Cursor 资产、迁移与 Hook 要求」中更正：本案不接入 Cursor preToolUse，IDE 与 CLI 的文件编辑都按 `afterFileEdit` 事后报告声明 | 同左 |

### 验收条件

以下除 AC-GUARD-VCS-16 外，均在 launched、git 仓库、无 `logos/.openlogos-guard` 的条件下，用真实 hook 输入（PreToolUse + PostToolUse / PostToolUseFailure）验证。

| ID | 验收条件 |
|---|---|
| AC-GUARD-VCS-01 | 放行：`npm ci`、`npm run release:*`、`mkdir -p dist/x`、`cmd > dist/build.log`，以及 Edit / Write 写被忽略且未跟踪的 `dist/a.txt`，均不阻断、事后不报告 |
| AC-GUARD-VCS-02 | 放行：`guard.exempt` 内路径（字段缺省时的 `logos/resources/reference/` 与基线 staging；不可豁免项除外）、项目根之外路径、全部 git 命令（含 `checkout`、`merge`、`rebase`、`stash pop`、`reset --hard`） |
| AC-GUARD-VCS-03 | 阻断：Edit / Write 写已跟踪文件或未被忽略的新文件，事前 exit 2 且 stderr 含变更管理指引 |
| AC-GUARD-VCS-04 | 阻断：能从命令中确定写入目标且目标受保护的写法（如 `echo x > src/a.js`、`rm src/a.js`）在 PreToolUse 事前以 exit 2 阻断，不执行；其余写法（`cd <根> && sed -i … src/a.js`、`node -e` 写 `src/`、`python3` 脚本改源码、`find src -delete`）由事后检查以 exit 2 反馈并列出变化文件 |
| AC-GUARD-VCS-05 | 写入后失败：命令先改 `src/a.js` 再以非零退出，经 PostToolUseFailure 同样被发现 |
| AC-GUARD-VCS-06 | 未闭合与延迟写入：PreToolUse 后无结束事件时，下一次 PreToolUse 或 Stop 补查出变化；后台调用在首次补查之后才改 `src/a.js`，记录未被删除，后续检查点仍发现，且不被新快照当作执行前已有改动 |
| AC-GUARD-VCS-07 | 迟到结束事件照常做最终对比后关闭记录，已反馈的变化不重复报；缺少调用标识的结束事件不关闭任何记录 |
| AC-GUARD-VCS-08 | 跨会话：后台调用启动后会话结束（含 `/clear`），记录保留；新会话中后台任务再改 `src/a.js`，新会话的检查仍发现。宿主工具结果确认后台任务结束后关闭记录，之后的手动修改不再归到该记录。后台任务自行结束、没有任何查询或终止类工具调用时，本会话下一次 Stop 的后台任务现状有效且不含该任务标识，记录在最终对比后关闭；标识仍在现状中的记录（无论条目状态为何）、其他会话的记录、未取得后台任务标识的记录、Stop 输入没有有效现状时的全部后台记录，都不因 Stop 关闭 |
| AC-GUARD-VCS-09 | 后台 `npm run dev` 运行中独立执行 `git checkout <分支>` / `git pull`，之后的检查不报告分支切换带来的变化；后台随后再改 `src/a.js`（含 checkout 改过的路径）仍被发现 |
| AC-GUARD-VCS-10 | 提案边界：存在未关闭记录时创建提案、修改代码、归档，归档后的检查不把提案期间的改动报为未立案修改；归档后、首次检查前的后台写入仍被发现；提案开始前未经检查的后台写入存为待报告项，之后仍会反馈，归档不吸收；手动删除 guard 文件时，提案期间的改动以「需向用户确认」各报告一次 |
| AC-GUARD-VCS-11 | 无法归因：未关闭记录期间的用户手动修改，反馈标明需向用户确认、同一变化事件只报一次，不要求 AI 回滚 |
| AC-GUARD-VCS-12 | git 豁免边界：`git status && node modify-source.js`、`git diff > src/a.ts` 不享受豁免——前者由事后检查发现并提示拆分调用，后者因重定向目标可确定且受保护而事前阻断；目标经变量给出（如 `T=src/a.ts; git diff > $T`）时由事后检查发现并提示拆分调用；`cd <根> && git checkout <分支>` 放行且不报变化 |
| AC-GUARD-VCS-13 | 被忽略的规格仍受保护：`logos/resources/` 被 `.gitignore` 忽略时，写入其中非 exempt 文件仍阻断；被忽略目录下已被跟踪的文件写入仍阻断 |
| AC-GUARD-VCS-14 | 内容级对比：执行前已有的受保护改动不因本次命令被计入；本次命令再次修改同一脏文件（`git status` 不变）、删除被忽略的规格文件、把文件换成符号链接，都被发现 |
| AC-GUARD-VCS-15 | 可恢复：反馈中的 `restore` 恢复命令能把脏文件、未跟踪文件、被忽略规格、干净的已跟踪文件逐字节还原为执行前内容（含 `core.autocrlf=true` 下的 CRLF 文件与配置了 clean filter 的文件）；恢复前文件已被后续修改时拒绝恢复、只报告，退出码 1 |
| AC-GUARD-VCS-16 | 回落：非 git 仓库或 git 不可用时，同一组输入的判定结论与修改前一致，仅四处保守修改例外（`.gitignore` 不在白名单、不可豁免项受保护、exempt 读配置、保护范围变更须宿主审批）；回落时不拍快照 |
| AC-GUARD-VCS-17 | CLI 自身写入：无提案时 `openlogos sync` 重渲染托管区块与 `.gitattributes`，事后检查不报告；`openlogos sync && node modify-source.js` 不享受豁免 |
| AC-GUARD-VCS-18 | 保护范围来源受保护：Edit 修改 `.gitignore` 或 `logos/logos.config.json`（含被 git 忽略时）被事前阻断；Bash 向 `.git/info/exclude` 追加条目、用 `node -e` 改写 `logos/logos.config.json` 被事后发现 |
| AC-GUARD-VCS-21 | 不可豁免项先于白名单与 exempt：exempt `docs/` 时 `docs/.gitignore` 受保护；exempt `logos/` 时 `logos/logos.config.json` 受保护；白名单 `.claude/` 下的 `.claude/.gitignore` 受保护；`logos/.openlogos-runtime/` 下文件的 Edit / Write 恒阻断 |
| AC-GUARD-VCS-22 | git 元数据受保护：用 `node -e` 追加 `.git/config`、写入 `.git/hooks/pre-commit`、追加 `.git/info/exclude`，都被事后检查发现；独立 `git config …` 调用不报告 |
| AC-GUARD-VCS-23 | 配置损坏保守处理：显式 `guard.exempt: []` 之后 `logos.config.json` 损坏，`logos/resources/reference/x.md` 仍受保护，stderr 有警告；单个非法条目被跳过并警告 |
| AC-GUARD-VCS-24 | 去重只针对同一变化事件：「修改为 X → 报告 → 恢复 → 再次修改为 X」报告两次；「修改为 X → 不恢复 → 多次检查」只报一次 |
| AC-GUARD-VCS-25 | 干净文件原始字节基线：clean filter（`tr a-z A-Z`）下，执行前干净的 `hello` 被改为 `HELLO`，过滤后 diff 为空，事后检查仍发现；恢复后原始字节为 `hello` |
| AC-GUARD-VCS-26 | 安全恢复：普通文件被换成符号链接后恢复，链接被替换为原文件、链接目标不被改写；删除后恢复还原原文件与权限位；执行前不存在、被新建的文件恢复即删除；普通文件变成目录时拒绝自动恢复；恢复后不产生新报告 |
| AC-GUARD-VCS-27 | 并发与中断：8 个并发 PostToolUse 写入不同变化，全部送达、无丢失、无重复；关闭记录后迟到的旧写入不复活记录；写入途中被 kill，临时文件被忽略、状态可读；过期锁被打破；锁超时时报告进入溢写目录并在之后合并送达 |
| AC-GUARD-VCS-28 | restore 不自报：未跟踪文件被改写后，以独立调用形态执行引擎 `restore`，这次调用本身不产生报告、之后的检查也不报告；`restore … && echo x > other` 等复合形态不享受豁免，按普通 Bash 检查 |
| AC-GUARD-VCS-29 | 后台记录数收敛（fix-guard-background-record-never-closed）：建立超过 7 天且不属于当前会话的未关闭记录（含后台记录、匿名记录、未取得后台任务标识的记录），在任一检查点做最终对比后关闭，关闭前未报告过的变化照常报告一次，关闭后不再出现在「相关未关闭调用」中；几百条这类存量记录在一个检查点内全部关闭。恰好 7 天不关闭。不足 7 天的其他会话记录、属于当前会话的记录（即使已超过 7 天且未取得后台任务标识）不被超期关闭 |
| AC-GUARD-VCS-19 | 多宿主分层：Cursor 与 Claude Code 对共享测试向量的「是否受保护」结论相同；`CURSOR_HOOK_EVENTS` 与部署后的 `.cursor/hooks.json` 都包含 `afterShellExecution`；托管文案与 `cursor-adapter.ts` 不再宣称 IDE preToolUse 硬拦；qoder / workbuddy / zcode 行为不变 |
| AC-GUARD-VCS-20 | 分发：固定新版本 tarball 的随包 guard、事后检查引擎与 hook，经 init 新建项目与 sync 存量项目均通过上述矩阵；安装态 smoke 通过，并保留部署前可回装制品 |

### 非目标

- 不做完整 Shell 解析器：Bash 写入的最终判定交给事后对比，不在命令文字上继续堆规则。
- 不做「轻量提案通道」，不新增「本次跳过 guard」类放行开关：确实改动代码 / 规格的小修改仍需立案。
- 不承担防误删职责：丢弃未提交改动的 git 操作由宿主权限系统把关。
- 本案不接入 Cursor IDE preToolUse，不修改 qoder / workbuddy / zcode 适配层的判定模型。

### 追溯

- 来源变更：guard-versioned-content-scope（决策 C01、C05、C06、C07、C09、C10、C11、C12、C13、C14）。
- 功能规格：「2.87 guard 以版本控制内容为保护对象」。
- 场景：S09 变更管理（launched 无提案时的放行与阻断时序）、S08 同步（hook 注册与资产分发）。
- 根规范：`spec/pretooluse-guard.md`、`spec/cursor-plugin.md`。

## 版本管理范围配置（ignore / exempt 与 init 建议忽略）需求

### 用户问题与价值

修改前，「哪些路径不需要立案」散落在 guard 硬编码的白名单与内置豁免（R-REF / R-STAGING）中，用户无法自行调整；init 也从不帮用户维护 `.gitignore`。在以 git 为基准的新判据下，依赖与产物目录未被忽略时同样会被拦截。

「不需要立案」有两种互不相同的语义：

- **不入库**：依赖、构建产物、缓存，本就不该进仓库，应写进 `.gitignore`。
- **入库但不需立案**：如 `logos/resources/reference/` 下跨会话共享的参考资料，必须留在仓库里，若靠 `.gitignore` 放行会让它们从仓库消失，并诱导用户为绕过 guard 随手忽略。

用户决策：认可拆成两张清单（C02）；「先做子命令吧，后续再去runlogos做入口」（C03）；init / adopt 检测到技术栈后列出建议忽略的目录，用户确认后才写入（C04，方式 A）；保护范围的变更「可以AI问人类是否加，如果人类确认之后AI来执行命令加吗，就不要让人类去执行命令了」（C14）。

### 核心需求

1. **两张清单，单一事实源在 `logos/logos.config.json`**：`guard.unversioned` 为不入库的忽略模式，渲染进 `.gitignore` 托管区块；`guard.exempt` 为入库但写入不需立案的路径。两字段均可选；`guard.exempt` 缺省时使用内置默认（`logos/resources/reference/` 与 `logos/resources/verify/baseline-seed-runs/*/staging/`，即原 R-REF / R-STAGING 语义），显式写出时以写出内容为准，用户可删除默认项。
2. **配置子命令**：OpenLogos 运行时目录为固定条目，不能经 `ignore remove` 移除；新增 `openlogos ignore add|remove|list` 与 `openlogos exempt add|remove|list`。`ignore` 同时维护 `guard.unversioned` 与 `.gitignore` 托管区块，两处写入保持原子（区块写失败时回滚配置）；`exempt` 只维护 `guard.exempt`。条目语法非法、配置不可解析或托管区块损坏时以退出码 1 失败且零写入。
3. **`.gitignore` 托管区块**：以 `# >>> openlogos managed >>>` / `# <<< openlogos managed <<<` 为起止标记；区块内固定包含 OpenLogos 运行时目录 `logos/.openlogos-runtime/`，其后按配置顺序列出 `guard.unversioned` 条目。CLI 只改写标记之间的内容，区块外逐字节不变；重复执行幂等；标记重复或残缺时 fail loud，提示用户手工修复。
4. **已跟踪文件只提示、不代为移出**：`ignore add` 的模式按 gitignore 语义命中已被 git 跟踪的文件时，输出数量、示例，以及按实际匹配文件生成、可直接执行的移出命令（≤ 20 个文件时逐个列出单引号转义的路径并加 `--literal-pathspecs`；更多时写入文件清单并用 `--pathspec-from-file`），由用户自行决定是否执行；这些文件在移出版本控制前继续受保护。
5. **init / adopt 建议忽略（C04）**：检测到技术栈后，列出尚未被忽略的建议条目，对整份清单一次性确认（`[Y/n]`，回车为接受，`--locale` / `--ai-tool` 不跳过此问），确认后才写入 `guard.unversioned` 与托管区块，拒绝则不写；已被忽略的条目不再建议。首批覆盖 Node（`node_modules/`、`dist/`、`build/`、`coverage/`）、Python（`__pycache__/`、`.venv/`、`*.pyc`）、Rust（`target/`）。OpenLogos 自身运行时目录不经询问直接写入托管区块并告知用户。非交互环境不写入技术栈建议条目，只输出可复制的 `openlogos ignore add <条目...>` 命令。托管区块损坏时 init / adopt 在首次写入前失败。
6. **sync 按配置重渲染**：`openlogos sync` 按 `guard.unversioned` 重渲染托管区块，不改写配置；渲染结果与现有内容相同时不写盘。托管区块损坏时 `.gitignore` 零写入并点名报错，其余同步照常完成，最终退出码 1 并提示「sync 部分完成」。
7. **保护范围变更须人类确认，确认后由 AI 执行（C14）**：`openlogos exempt add|remove`、`openlogos ignore add|remove`（`list` 不受限）由 AI 发起时，在任何提案状态下都须经宿主对这一次实际工具调用的原生审批；guard 不采信 AI 在对话中的自述，也不使用可被伪造的本地授权文件。Claude Code 下，`permission_mode` 为 `default` / `acceptEdits` 时 guard 返回 `permissionDecision: ask`，由宿主弹出审批，用户批准即由 AI 执行；`bypassPermissions`、`dontAsk`、`auto`、`plan`、字段缺失或非交互运行时宿主不会弹出审批，一律阻断，并提示用户在终端用 `! <命令>` 自行执行或切换到默认权限模式。复合形态一律阻断。Cursor 下返回 `permission: ask`，能否保证弹出以真实宿主实测为准，不能保证则阻断；其他宿主一律阻断。`--auto` 无人值守通常处于不弹审批的模式，受限命令照常被阻断。用户在终端中自行执行这些命令不受影响。
8. **不另建配置入口**：本案只提供 CLI 子命令；RunLogos 图形化管理入口另行立案。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-GUARD-SCOPE-01 | `openlogos ignore` / `openlogos exempt` 的 add / remove / list 正确读写 `logos.config.json`；add 已存在条目、remove 不存在条目提示后退出 0 且不写盘 |
| AC-GUARD-SCOPE-02 | `ignore` add / remove 只改写 `.gitignore` 托管区块，区块外内容逐字节不变；无区块时追加到文件末尾，无 `.gitignore` 时新建；重复执行幂等 |
| AC-GUARD-SCOPE-03 | 非法条目（绝对路径、含 `..`、空串、`exempt` 中的反斜杠或单独 `*`、`exempt` 指向 `.gitignore` / `.git/info/exclude` / `logos/logos.config.json` / `logos/.openlogos-runtime/` 或 `.git/` 下路径、`ignore` 中以 `#` / `!` 开头或含换行、`ignore remove logos/.openlogos-runtime/`）以退出码 1 拒绝，配置与 `.gitignore` 零写入；托管区块标记重复或残缺时同样退出 1 且零写入 |
| AC-GUARD-SCOPE-04 | `guard.exempt` 缺省时，`exempt add` / `exempt remove` 都先把内置默认物化为显式数组再修改；删除默认项后该路径的写入受保护；删光后写显式 `[]`，不回落内置默认 |
| AC-GUARD-SCOPE-05 | `ignore add` 的模式命中已跟踪文件时，输出数量、至多 5 个示例与按实际匹配文件生成的移出命令，不代为执行；在临时仓库实际执行该命令，恰好移出匹配文件、其他文件不变（覆盖 `/build/`、`*.pyc`、含空格的文件名、含 `*` 的文件名、超过 20 个文件）；移出前这些文件写入仍被阻断 |
| AC-GUARD-SCOPE-06 | `list --format json` 输出每个条目的值与来源（`config` / `default`） |
| AC-GUARD-SCOPE-07 | init / adopt 检测到技术栈时列出尚未被忽略的建议条目，整份一次性确认（回车接受）后写入、拒绝则不写；已被忽略的条目不再建议；无 TTY 时不写、只输出 `openlogos ignore add` 命令；`logos/.openlogos-runtime/` 直接写入托管区块并告知；托管区块损坏时在首次写入前失败 |
| AC-GUARD-SCOPE-08 | `openlogos sync` 按配置重渲染托管区块，内容不变时不写盘，事后检查不报告；托管区块损坏时 `.gitignore` 零写入、其余同步完成、退出码 1 并提示「sync 部分完成」 |
| AC-GUARD-SCOPE-09 | `permission_mode` 为 `default` / `acceptEdits` 时，AI 执行 `openlogos exempt add src/`、`openlogos ignore add src/`，PreToolUse 返回 `permissionDecision: ask`；`bypassPermissions` / `dontAsk` / `auto` / `plan` / 字段缺失时 exit 2 并提示用户用 `!` 自行执行或切换模式；复合形态一律 exit 2；伪造的本地文件不起作用；Cursor 下返回 `permission: ask`（能否弹出以实测为准，不能保证则 deny） |
| AC-GUARD-SCOPE-10 | 非 git 仓库中子命令照常读写配置与托管区块，`ignore add` 跳过已跟踪统计并提示 guard 新判据不生效 |

### 非目标

- 不自动执行 `git rm --cached`；不静默改写用户 `.gitignore` 中技术栈相关的条目或区块外内容。
- 不做 RunLogos 管理界面；不提供绕过宿主审批的保护范围变更方式。
- `logos/.openlogos-guard` 是否入库保持各项目现状，不纳入托管区块。

### 追溯

- 来源变更：guard-versioned-content-scope（决策 C02、C03、C04、C13、C14；defaults 中的托管区块标记、技术栈首批清单、内置 exempt 默认值）。
- 功能规格：「2.88 版本管理范围配置：两张清单、托管区块与人类确认」。
- CLI 交互设计：「S40: 版本管理范围配置 — 交互规格」「S01 / S20: 技术栈建议忽略 — 交互规格」。
- 场景：S40 版本管理范围配置（新增）、S01 初始化、S20 存量接入、S08 同步。

## Claude Code 项目回复语言设置托管需求

### 用户问题与价值

OpenLogos 目前用两处文字约束 AI 的输出语言：CLAUDE.md / AGENTS.md 中按 `locale` 生成的「语言策略（最高优先级）」段，以及 SessionStart hook 注入的 `Language Policy` 一行。两者都是会话上下文里的普通文字，长会话经上下文压缩后会被稀释甚至丢失。

runlogos 项目（`locale: "zh"`）实测：同一个 Claude Code 会话约 69 万 token、发生 3 次上下文压缩，压缩摘要都没有保留「必须用中文」这条规则；其中一次压缩之后，助手英文回复占多数（如某小时中文 5 条 / 英文 25 条），每轮注入的 CLAUDE.md 也没能拉回来。用户为此反复截图追问，一度误判为显示层翻译问题。

Claude Code 提供官方设置 `language`（Claude 回复的首选语言）。设置后，每轮系统提示词都会带一节 `# Language`，它不进对话历史、不会被压缩丢掉，约束力强于上下文文字。但 OpenLogos 目前只托管项目 `.claude/settings.json` 里的 hooks，没有写这个设置——每个中文项目的用户都得自己发现问题并手动配置，大多数人只会觉得「AI 突然不听话了」。

价值：所有由 OpenLogos 管理的 Claude Code 项目，回复语言默认由宿主原生设置约束，与 CLAUDE.md 语言策略、SessionStart 语言提示三者同源于项目 `locale`。

### 核心需求

1. **按 `locale` 写入项目设置**：`openlogos init` / `adopt` / `sync`（以及复用同一部署链路的 `launch`）部署 Claude Code 资产时，往项目 `.claude/settings.json` 写入顶层键 `language`：`locale: zh` → `"chinese"`，`locale: en` → `"english"`。两种 locale 都写（决策 C01）。
2. **托管值跟随、自定义值保留**：键不存在时写入；已存在且等于 OpenLogos 托管值之一（`"chinese"` / `"english"`）时按当前 `locale` 更新；已存在且是其它值时保留不动，并在命令输出中提示一行「项目 language 为自定义值，未改动」（决策 C02）。
3. **容错沿用既有口径**：`.claude/settings.json` 不是合法 JSON 时原样保留文件、跳过合并，与既有 hooks 合并的容错语义一致（决策 C03）。
4. **复用既有合并链路、幂等**：在合并 hooks 的同一条项目设置合并链路内完成，不新建机制；其它 JSON 字段的值与用户 hook 条目顺序保持不变；没有其它待同步变化时重复运行文件字节不变。
5. **只写项目级、只管 Claude Code**：不写用户级 `~/.claude/settings.json`，不读写 `.claude/settings.local.json`；非 Claude Code 适配项目不触碰任何 Claude 设置文件。

### 验收条件

| ID | 验收条件 |
|---|---|
| AC-CLAUDE-LANG-01 | `locale: zh` 项目运行 `openlogos sync` 后，`.claude/settings.json` 含 `"language": "chinese"`；`locale: en` 项目得到 `"english"`；init / adopt 新建的设置文件同样含该键 |
| AC-CLAUDE-LANG-02 | 新增 `language` 时其它 JSON 字段的值及用户 hook 条目顺序不变；既有托管 hook 仍按现行 sync 规则维护 |
| AC-CLAUDE-LANG-03 | 已有 `"language": "japanese"` 时保持不变，命令输出含一行自定义值提示 |
| AC-CLAUDE-LANG-04 | `logos.config.json` 的 locale 从 zh 改为 en 后再 `sync`，`"chinese"` 更新为 `"english"` |
| AC-CLAUDE-LANG-05 | 损坏的 `.claude/settings.json` 原样保留，sync 其余步骤照常完成 |
| AC-CLAUDE-LANG-06 | 没有其它待同步变化时，连续两次 `sync` 第二次 `.claude/settings.json` 字节不变 |

### 生效边界（如实记录）

- 写入的是项目共享设置。Claude Code 的设置优先级中，项目本地设置（`.claude/settings.local.json`）、命令行参数与托管策略设置可以覆盖项目共享设置；OpenLogos 不覆盖这些更高优先级的配置，本需求的效果限定于未被更高优先级配置覆盖的情形。
- 宿主是否实际采用项目级 `language`，在发布确认时于隔离项目中经已安装 CLI 执行 sync 后人工确认一次（中文、英文分支各一次），并记录 Claude Code 版本；不建设新的自动化宿主测试框架。
- `language` 设置大大加强约束，但不能保证百分之百：runlogos 实测加上用户级设置后，同一个超长会话里仍出现过一次英文回复。长会话建议定期 `/clear` 或新开会话。

### 非目标

- 不为 Codex、OpenCode、Cursor、ZCode、Qoder 等其它 AI 工具写入回复语言设置（未确认存在等价设置，有需要另立提案）。
- 不根据用户系统区域推断语言；项目 `locale` 是唯一事实源。
- 不改动 CLAUDE.md 语言策略段与 SessionStart hook 的语言提示；不干预 Claude Code 的上下文压缩。
- 不改变 guard 对 `.claude/settings.json` 的保护口径（该文件仍不在保护范围内）。

### 追溯

- 来源变更：sync-claude-response-language（决策 C01、C02、C03）。
- 功能规格：「2.89 Claude Code 项目回复语言设置托管」。
- 场景：S08「S08 sync 合并 Claude Code 项目回复语言设置时序」；init / adopt 经同一部署链路生效。
- 测试：UT-S08-79～UT-S08-83、ST-S08-42～ST-S08-43。

## S41: 环境登记与查询

> 来源变更：environment-registry（决策 C01～C08）。格式与判据的权威定义见 `spec/environments.md`。

### 场景定义

- **触发条件**：项目需要把研发环境（测试、预发、生产等）作为可定义、可校验、可查询的实体来管理——按环境标记部署与 smoke，查询「某个环境当前跑的是哪个版本、上次 smoke 是否在该环境通过」，或为 RunLogos 环境面板提供数据。
- **用户价值**：环境不再只是一个回显的字符串标签；部署与 smoke 的环境和版本有可信的本机事实，后续 B（部署执行、版本通道、回滚）与 C（晋级与审批）可以在其上判断，RunLogos 只消费 CLI JSON 即可展示环境面板。
- **优先级**：P1
- **主路径**：deployment-designer 按部署方案产出 `logos/environments.yaml`；`deploy-done --env` / `smoke --env` 校验并解析环境、写入 `DEPLOY_DONE` 内容与本机账本；`env list | show | check` 与 `status --json` 只读展示登记表与账本派生的环境视图。

### 验收条件

#### 正常：登记表合法时列出环境与最近状态
- **GIVEN** `logos/environments.yaml` 合法，账本记录了 test 的部署与 smoke
- **WHEN** 用户执行 `openlogos env list --format json`
- **THEN** 输出全部环境（`id`、`name`、`tier`、`aliases`、`current_ref`、`last_deploy`、`last_smoke`）与账本损坏行计数，字段符合 `spec/cli-json-output.md`

#### 正常：按 id 或别名查看单个环境
- **GIVEN** 登记表中 prod 的 `aliases` 含「生产」
- **WHEN** 用户执行 `openlogos env show 生产 --format json`
- **THEN** 输出 prod 的登记表配置、`current_ref`、`last_deploy`、`last_smoke` 与最近 20 条历史（新到旧）

#### 正常：校验登记表并报告问题
- **GIVEN** 登记表存在重复的 id / alias（不区分大小写）、`deployment_gates.<module>.environments` 引用了未登记环境、`secrets` 声明的变量名在当前进程环境中缺失
- **WHEN** 用户执行 `openlogos env check --format json`
- **THEN** 逐条报出 `ENV_DUPLICATE_ID_OR_ALIAS`、`ENV_GATE_REFERENCE_UNKNOWN`、`ENV_SECRET_MISSING` 并以退出码 1 结束；输出只含变量名与是否存在，不含任何密钥值

#### 正常：显式探测健康与版本地址
- **GIVEN** 环境声明了 `health` 与 `version`
- **WHEN** 用户执行 `openlogos env check prod --probe --format json`
- **THEN** CLI 对两个地址发 GET（超时 5 秒），输出状态码与结果；失败或超时报 `ENV_PROBE_FAILED`；不加 `--probe` 时不发起任何网络请求

#### 正常：未知字段只警告
- **GIVEN** 登记表含未定义字段（如后续提案的 `promote_from`）
- **WHEN** 用户执行 `openlogos env check`
- **THEN** 输出 warning `ENV_UNKNOWN_FIELD`，不视为错误

#### 正常：没有登记表
- **GIVEN** 项目不存在 `logos/environments.yaml`
- **WHEN** 用户执行 `openlogos env list` / `env show <x>` / `env check`
- **THEN** `list` 返回空数组（退出码 0）；`show` 与 `check` 报 `ENV_REGISTRY_NOT_FOUND`（退出码 1）

#### 异常：登记表非法
- **GIVEN** `logos/environments.yaml` 无法解析、`schema_version` 不为 1 或必填字段缺失
- **WHEN** 用户执行 `env` 命令、`deploy-done --env` 或 `smoke --env`
- **THEN** 报 `ENV_REGISTRY_INVALID`（退出码 1）；`deploy-done` 与 `smoke` 零副作用，不回落为「未启用登记表」

#### 正常：登记表修改不需立案
- **GIVEN** 项目的 `logos.config.json` 未显式配置 `guard.exempt`
- **WHEN** AI 或 RunLogos 界面 Edit / Write `logos/environments.yaml`
- **THEN** guard 不阻断、事后检查不报警（内置默认豁免，决策 C07）；已显式配置 `guard.exempt` 的项目需经保护范围命令手动添加该路径后才获得同等行为

#### 正常：配置提案默认部署环境（来源变更 proposal-default-environment，决策 C01、C05、C06）

- **GIVEN** 登记表顶层写有 `proposal_default_env: test`，test 是已登记环境的 id
- **WHEN** 用户执行 `openlogos env check` 与 `openlogos env list --format json`
- **THEN** `env check` 无 error、无 `ENV_UNKNOWN_FIELD`；`env list` 的 data 顶层含 `proposal_default_env: "test"`，文本模式在 test 后标注「（提案默认）」；未配置该字段时 data 不含该键，`env check`、`env list`、`env show` 的输出逐字不变（唯一加法见下条：`env show` 对配置了 `deploy` 的环境输出部署配置，与是否配置本字段无关）。兼容保证限于这三个环境命令及其字段：英文提案「Deployment Impact」的解析变化与本字段无关，未配置时 `status` 中已有英文提案的部署决定字段可能变化（default-deploy-env-and-spec-debt，AC-DEFAULT-DEPLOY-05）

#### 正常：查看环境的实际部署引用（proposal delta-r1 F1）
- **GIVEN** 登记表中 prod 配置了 `deploy`（如 `mode: agent`、`plan_section: 生产环境发布步骤`），test 未配置 `deploy`
- **WHEN** 用户或 change-writer 执行 `openlogos env show prod --format json` 与 `openlogos env show test --format json`
- **THEN** prod 的 `environment` 含经校验的 `deploy` 配置，`plan_section` 等于登记表实际所写标题；test 的 `environment` 不含 `deploy` 键，输出与引入前一致；输出不含任何命令与密钥值

#### 正常：默认环境可以配置晋级与审批门禁（决策 C05）
- **GIVEN** `proposal_default_env: prod`，prod 配置了 `promote_from: staging` 与 `require_approval: true`
- **WHEN** 用户执行 `openlogos env check`，随后按提案部署到 prod
- **THEN** `env check` 无 error；部署照常经过既有晋级与审批检查，上游未以同一 commit 通过 smoke 或缺审批时停在 `DEPLOY_PROMOTION_UNVERIFIED` / `DEPLOY_APPROVAL_REQUIRED`

#### 异常：默认环境非法（决策 C05）
- **GIVEN** `proposal_default_env` 指向未登记的环境、写成 alias 或大小写不一致的 id，或值不是字符串
- **WHEN** 用户执行 `env check`、`deploy-done --env`、`smoke --env`、`deploy` 或 `approve`
- **THEN** `env check` 报 `ENV_FIELD_INVALID`（`field=proposal_default_env`）；其余命令按登记表非法（`ENV_REGISTRY_INVALID`）零副作用拒绝；`status` 输出 `environment_registry_error`

#### 正常：需要部署的提案采用默认环境（决策 C02、C07）

- **GIVEN** 登记表配置了 `proposal_default_env: test`（按模块区分启用时 test 属于提案模块），用户在本次需求中没有指定目标环境，也没有说「这次不部署」
- **WHEN** change-writer 填写提案
- **THEN** change-writer 先读取 `openlogos env list --format json`，判定本提案默认需要部署、目标环境取 test（`source: policy`，reason 写明依据），不向用户询问目标环境，纯文档、纯规格类提案同样默认部署（default-deploy-env-and-spec-debt，D16）；再读取 `openlogos env show test --format json` 取得实际部署引用与 `current_ref`，不解析登记表原文；「影响环境」写 `test`；用户在需求中明确指定环境或「这次不部署」时按用户原话；默认值不构成部署执行或发布授权

#### 正常：部署依据不全时只问缺项（决策 C07、C09）
- **GIVEN** 提案采用默认环境，且出现以下任一情况：目标环境为 agent 方式而 `env show` 返回的 `environment.deploy.plan_section` 在已合并部署方案中没有同名章节；目标环境配置了 `deploy` 但 `current_ref` 为 null 且已合并部署方案没有首次部署失败处置；目标环境未配置 `deploy`（即使 `current_ref` 非 null）且已合并部署方案没有该环境的回滚步骤；既未配置 `smoke.command` 也没有默认 dispatcher `scripts/run-smoke.js`；或本提案要实质修改部署方式、回滚或 smoke 中的某项
- **WHEN** change-writer 填写部署决定
- **THEN** 只就缺少依据的项合并一次提问，其余项引用已合并部署方案、登记表 `deploy`、账本 `current_ref` 或 smoke 命令配置；依据齐全时整条部署决定不提问

#### 正常：AI 不自行设置默认环境（决策 C03、C08）
- **GIVEN** deployment-designer 产出或更新登记表，或 change-writer 填写提案
- **WHEN** 用户没有明确指定提案默认部署环境
- **THEN** AI 不写入、不修改、不删除 `proposal_default_env`；该字段不受 guard 保护，人或 RunLogos 可直接编辑登记表，修改不需立案

### 非目标

- 不执行部署（`openlogos deploy`）、不提供版本通道与回滚（提案 B）；不做晋级顺序与审批门禁（提案 C）。
- 不提供 `env add` / `env remove` 写命令：登记表由 RunLogos 或人直接编辑，CLI 只读取与校验。
- 不存储或注入密钥值；不做团队共享的部署状态（决策 C02）。
- `openlogos init` 不默认生成 `logos/environments.yaml`。
- 不做按模块的提案默认部署环境（来源变更 proposal-default-environment，决策 C02）。自 default-deploy-env-and-spec-debt 起，默认值决定新提案默认需要部署（D16，取代 D15 中「不决定是否部署」一条）。
- 不在 change-lint 中校验提案「影响环境」必须是登记表 id；不为 `proposal_default_env` 增加 guard 保护（决策 C03）。

### 追溯

- 规范：`spec/environments.md`、`spec/cli-json-output.md`「`openlogos env list|show|check --format json`」。
- 功能规格：§2.93；架构：「五十三、环境登记表与部署账本」。
- 场景：`core-S41-environment-registry.md`；相关场景 S21、S19、S11。
- 测试：`core-S41-test-cases.md`。
- 决策：`core-D04-deployment-plan-user-decision.md`（例外）、`core-D15-proposal-default-environment.md`（提案默认部署环境）。

## S42: 按环境执行部署与回滚

> 来源变更：environment-deploy（决策 C01～C13、C15，D13）。格式与判据的权威定义见 `spec/environments.md` §11。

### 场景定义

- **触发条件**：用户说「发布到某个环境」「把 v1.0.4 发到生产」「回滚生产」，或提案流程走到部署节点、需要真正执行部署时。
- **用户价值**：部署有确定的「怎么发」——没有流水线的个人和小团队由 OpenLogos 执行仓库内受保护的部署脚本，已有 CI 的团队由 OpenLogos 触发并观察 CI；部署可以按版本进行、可以回滚；每次部署（含失败）都以可信的版本事实进入本机账本，RunLogos 环境面板与后续晋级判断据此展示和决策。
- **优先级**：P1
- **主路径**：deployment-designer 产出部署脚本与登记表 `deploy` 条目并以 `deploy --dry-run` 自验证；提案到达部署节点时 deployment-executor 调用 `openlogos deploy --env <id>`（提案通道），或用户直接 `openlogos deploy --env <id> --ref <tag>`（版本通道）；CLI 执行、记录、写部署报告并落标；`--rollback` 重新部署上一个成功版本。

### 验收条件

#### 正常：script 方式按版本部署
- **GIVEN** 登记表中 prod 配置 `deploy.mode: script`，仓库在 tag `v1.0.4` 含可执行部署脚本，工作区另有未提交改动
- **WHEN** 用户执行 `openlogos deploy --env prod --ref v1.0.4`
- **THEN** 脚本在该 commit 的隔离工作树中运行，读到的 `OPENLOGOS_DEPLOY_REF` 与工作树 HEAD 都等于该 commit；账本追加 `channel=version`、`mode=script`、`result=done`、`slug=null`、`ref` 为该 commit 的记录；`env show prod` 的 `current_ref` 为该 commit；未提交改动没有被部署出去

#### 正常：提案通道首次部署
- **GIVEN** 活跃提案处于 ready-to-deploy、verify 已通过、`[deploy]` 任务齐全，且从未写过部署报告
- **WHEN** deployment-executor 执行 `openlogos deploy --env prod`
- **THEN** 部署正常执行；结束后 CLI 按实际结果追加本次部署报告，勾选 `[deploy]`、写 `DEPLOY_DONE`，账本只多一条记录；随后 `smoke --env prod` 可得到 `verified=true`

#### 异常：可执行性检查不满足
- **GIVEN** 提案通道下 verify 未通过，或环境未配置 `deploy`，或声明的密钥变量缺失
- **WHEN** 执行 `openlogos deploy --env prod`
- **THEN** 以对应错误码拒绝，零执行、零写入；密钥缺失只列变量名

#### 异常：脚本失败或超时
- **GIVEN** 部署脚本非零退出，或运行超过 `timeout_sec`
- **WHEN** 执行部署
- **THEN** 以 `DEPLOY_FAILED` 结束（超时时整个进程树被终止）；账本追加 `result=failed` 记录、`current_ref` 不变；不写 `DEPLOY_DONE`；`details` 含 `failure_reason` 与 `log_path`；日志与输出中已声明密钥的值替换为 `***`

#### 正常：回滚
- **GIVEN** prod 先后成功部署了 R1、R2（版本均已确认）
- **WHEN** 执行 `openlogos deploy --env prod --rollback`
- **THEN** 重新部署 R1，账本记 `rollback=true`、`rollback_from=R2`；没有可回滚版本时报 `DEPLOY_ROLLBACK_TARGET_MISSING` 且零执行

#### 正常 / 异常：ci 方式与版本证据
- **GIVEN** prod 配置 `deploy.mode: ci`、`provider: github-actions`
- **WHEN** 执行部署
- **THEN** 以 dispatch 响应返回的运行身份观察本次运行，不扫描运行列表；结论 success 记 `done`、其余记 `failed`；缺运行身份或观察超时记 `unknown`、环境保持占用；只有运行以 `openlogos-deploy-result` 回报的实际部署提交等于请求版本时才确认 `ref`，回报缺失或不同（例如 checkout 显式检出了另一个 tag）时 `ref` 为 null、不能作为回滚目标、smoke 不能 verified

#### 正常：agent 方式两段式
- **GIVEN** 环境配置 `deploy.mode: agent`
- **WHEN** 执行 `openlogos deploy --env test`，AI 按方案完成后执行 `--complete <deploy_id> --result done`
- **THEN** 开始时返回 `awaiting-agent` 并占用环境；完成时写入 `mode=agent` 记录（提案通道同时写 `DEPLOY_DONE`）；`--abandon` 释放环境

#### 异常：并发与远程仍在运行
- **GIVEN** 同一环境已有进行中的部署，或 CI 远程运行仍在进行而本地观察已超时退出
- **WHEN** 再次执行 `openlogos deploy --env prod`
- **THEN** 报 `DEPLOY_IN_PROGRESS` 且零执行；script 方式持有者进程已退出的遗留锁可回收；ci 方式只能经 `--reconcile`（查到远程已完成）或 `--abandon` 解除占用

#### 正常：dry-run
- **WHEN** 执行 `openlogos deploy --env prod --dry-run`
- **THEN** 覆盖全部前置检查（脚本在目标版本中存在且可执行、密钥齐全、`gh` 可用且已登录），输出将要执行的内容，不建工作树、不执行、不写任何文件

#### 异常：登记表 `deploy` 非法与零回归
- **GIVEN** `deploy` 缺 `mode`、脚本路径越出仓库、`args` 非字符串数组，或出现命令字符串字段
- **WHEN** 执行 `env check` 或 `deploy`
- **THEN** 均拒绝并点名字段；部署执行未启用（没有登记表，或登记表中没有任何 `deploy` 且账本中没有 `openlogos deploy` 写出的记录）的项目，既有命令的输出、写入与行为逐字不变（smoke 无活跃提案时不写账本，环境视图不出现新增字段）

#### 正常：账本读取与视图
- **WHEN** 账本含失败、未知与版本通道记录时执行 `env show` / `status --format json`
- **THEN** 失败与未知记录进入历史但不改变 `current_ref`；`previous_ref` 基于完整账本计算，不受 20 条历史窗口限制；输出新增字段，`status.schema.json` 覆盖环境字段

#### 异常：smoke 部署身份被取代
- **GIVEN** 当前提案已把 prod 部署为 R1，之后经版本通道把 prod 部署为 R2
- **WHEN** 执行 `smoke --env prod`
- **THEN** 报 `SMOKE_DEPLOY_SUPERSEDED` 且零副作用，不改提案标记；部署执行已启用且无活跃提案时，smoke 的部署身份取自账本，`ref` 为 null 时不能 verified；部署执行未启用时 smoke 行为不变

#### 正常：部署 skill 分发
- **THEN** `plugin/skills/` 下两个部署 skill 与源文件一致，`asset-manifest.json` 同时登记二者

### 追溯

- 规范：`spec/environments.md` §11、`spec/cli-json-output.md`「`openlogos deploy --format json`」。
- 功能规格：§2.94；架构：「五十四、环境部署执行器」；决策：D13。
- 场景：`core-S42-environment-deploy.md`；相关场景 S41、S21、S19、S11。
- 测试：`core-S42-test-cases.md`，以及 `core-S41-test-cases.md`、`core-S19-test-cases.md` 中 environment-deploy 新增用例。

## S43: 环境晋级与部署审批

> 来源变更：environment-promotion-approval（决策 C01～C11，D14）。格式与判据的权威定义见 `spec/environments.md` §12。

### 场景定义

- **触发条件**：用户在登记表中为某个环境（通常是生产）配置晋级顺序 `promote_from` 或审批门禁 `require_approval`，随后有人或 AI 要把某个版本部署到该环境时；或用户需要批准某个版本发往该环境时。
- **用户价值**：生产只接收已在上游环境（如预发）以 smoke 验证过的版本；要求审批的环境必须有人对「这个环境 + 这个 commit」点头才能部署；`--auto` 全自动运行遇到这两道门会停下等人，而不是自行越过。审批与越过都写入本机账本，可审计。
- **优先级**：P1
- **主路径**：deployment-designer 在登记表中为环境配置两道门；AI 或用户执行 `openlogos deploy --env prod --ref <版本>`；未满足时 CLI 以结构化错误给出原因与可直接执行的审批命令；用户执行 `openlogos approve --env prod --ref <版本>`（AI 调用时由宿主弹窗请用户批准，无人值守时阻断）；再次部署通过检查并使用该审批。

### 验收条件

#### 正常：登记表配置与校验
- **GIVEN** 登记表中 prod 配置 `deploy`、`promote_from: staging`、`require_approval: true`
- **WHEN** 执行 `openlogos env check`
- **THEN** 通过；`promote_from` 指向不存在的环境、指向自身、各环境之间成环，或两个字段出现在未配置 `deploy` 的环境上，或以 YAML 转义等非普通键名写法书写时，`env check` 与 `deploy` 均以 `ENV_FIELD_INVALID` / `ENV_REGISTRY_INVALID` 拒绝

#### 异常：晋级未验证
- **GIVEN** staging 账本中没有 commit X 的 `verified=true` smoke 记录
- **WHEN** 执行 `openlogos deploy --env prod --ref X`
- **THEN** 以 `DEPLOY_PROMOTION_UNVERIFIED` 零执行、零写入结束，details 给出上游当前版本与候选版本；staging 对 X 有 `verified=true` 记录后（即使 staging 当前已部署更新的 commit Y），晋级检查通过

#### 正常：留痕越过晋级
- **WHEN** 用户执行 `openlogos deploy --env prod --ref X --force-promote "<理由>"`
- **THEN** 越过晋级检查，本次 deploy 记录的 `promotion_override_reason` 等于该理由；理由为空、在未配置 `promote_from` 的环境上使用，或与 `--rollback` 同用时以 `DEPLOY_ARGS_CONFLICT` 拒绝

#### 异常 / 正常：审批缺失与审批后部署
- **GIVEN** prod 配置 `require_approval: true`，X 未获审批
- **WHEN** 执行 `openlogos deploy --env prod --ref X`
- **THEN** 以 `DEPLOY_APPROVAL_REQUIRED` 零执行、零写入结束，details 含可直接执行的 `openlogos approve --env prod --ref <X>`；执行该审批命令后账本新增一条 `approval` 记录（`ref` 为 X 的 40 位 commit），再次部署成功，deploy 记录的 `approval_id` 等于该审批

#### 正常：审批的使用与幂等
- **THEN** X 成功部署一次后 `env show prod` 的 `open_approvals` 不再含该审批，再次部署 X 重新要求审批；部署结果为 failed 或 unknown 时审批不被使用；审批一旦被成功部署使用即不可撤销，成功落账后因未决记录清理失败而对同一部署执行 `--abandon` 也不会让它重新有效；同一环境同一 commit 已有未使用审批时再次 `approve` 幂等返回既有 `approval_id`、不写新行；对其他 commit 的审批不能放行 X

#### 异常：并发部署不能共用同一审批
- **GIVEN** 账本只有 prod / X 的一份未使用审批 P
- **WHEN** 部署 A 通过锁外检查后、取得环境锁之前，部署 B 取得环境锁、成功部署 X 并使用 P
- **THEN** A 取得环境锁后在锁内重读账本，以 `DEPLOY_APPROVAL_REQUIRED` 零执行结束；账本中只有 B 的一条使用 P 的成功记录；两个并发的 `approve --env prod --ref X` 只写出一条 `approval` 记录

#### 正常：回滚、dry-run 与 agent 方式
- **THEN** `--rollback` 不做晋级检查、仍做审批检查；`--dry-run` 执行两项检查，失败时以同样错误码报告、通过时在 plan 中给出将使用的 `approval_id` 与晋级依据，且不写任何文件；agent 方式开始时完成两项检查，不满足时不登记未决记录，满足时未决记录携带 `approval_id` / `promoted_from` / `promotion_override_reason`，`--complete --result done` 写出的记录带上这些字段并使用该审批

#### 异常：AI 不能自批、不能越过、不能改门
- **GIVEN** AI 在 Claude Code 中运行
- **WHEN** AI 调用 `openlogos approve …`、带 `--force-promote` 的 `openlogos deploy …`，或直接修改 / 删除已配置门禁的 `logos/environments.yaml`
- **THEN** 在 `default` / `acceptEdits` 下由宿主弹窗请用户批准这一次调用；在 `bypassPermissions` / `dontAsk` / `auto` / `plan`、字段缺失、非交互运行或复合命令形态下一律阻断（即使存在活跃提案），提示用户在终端以 `! <命令原文>` 自行执行或自行编辑；未配置门禁的登记表与不带 `--force-promote` 的 deploy 判定不变

#### 异常：`--auto` 硬停与绕道
- **GIVEN** `openlogos next --auto` 全自动运行，部署目标环境要求审批而该版本未获审批，或晋级检查未通过
- **THEN** 部署停在「等待审批」或「晋级未满足」，不自动放行；审批写入后宿主重新驱动即可继续；`deploy-done --env prod`（prod 配置了任一门）以 `DEPLOY_DONE_GATED_ENV` 零写入拒绝，不能以「手工部署 + 落标」绕过

#### 正常：未配置门禁零回归
- **GIVEN** 没有登记表、有登记表但无门、已启用部署执行但无门三种项目
- **THEN** `env` / `status` / `deploy` / `deploy-done` / `smoke` 的输出、退出码与账本字节与引入前逐字一致；配置了门的环境 EnvView 输出 `promote_from`、`require_approval`、`open_approvals`、`promotion`，`status.schema.json` 覆盖这些字段

#### 正常：指令与 skill
- **THEN** 生成的 AGENTS.md / CLAUDE.md（中英）硬红线条目包含「目标环境要求审批而未获审批，或晋级检查未通过」；deployment-executor 遇 `DEPLOY_APPROVAL_REQUIRED` / `DEPLOY_PROMOTION_UNVERIFIED` 时停止并报告，任何模式下不得自批、不得 `--force-promote`、不得换环境或版本、不得改用手工部署或 `deploy-done`

### 追溯

- 规范：`spec/environments.md` §12、`spec/cli-json-output.md`「`openlogos approve --format json`」、`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」、`spec/change-management.md` 两档授权与硬红线。
- 功能规格：§2.95；架构：「五十五、环境晋级与审批门」；决策：D14。
- 场景：`core-S43-environment-promotion-approval.md`；相关场景 S41、S42、S21、S19、S09。
- 测试：`core-S43-test-cases.md`，以及 `core-S41-test-cases.md`、`core-S09-test-cases.md` 中 environment-promotion-approval 新增用例。

## S13 按模块限定 verify 范围验收补充

> 来源变更：module-scoped-verify（决策 C01、C02；review F1、F2 处置）。判据的权威定义见功能规格 §2.96 与 `spec/test-results.md`「按模块限定 verify 范围的运行约定（module-scoped-verify）」一节。

### 场景定义

- **触发条件**：一个仓库按 OpenLogos 模块承载多个子系统（如桌面端 `core` 与 Portal 的 `portal-web` / `portal-server`），提案只改其中一部分，但 `openlogos verify` 每次都跑全部模块的用例。
- **用户价值**：只改 Portal 的提案不再被桌面端的全部用例拖慢，也不会被无关模块的偶发失败阻断；跨模块改动（如协议）仍然覆盖到每个受影响的模块。不会因为缩小范围而降级测试门：判断不了归属时回落全量。
- **优先级**：P1
- **主路径**：模块在 `logos-project.yaml` 的 `modules[].paths` 声明代码目录，可在 `logos.config.json` 的 `verify.modules.<id>` 配置自己的测试命令；`openlogos change` 在 guard 中记下提案起点提交 `baseRef`；verify 先判断是否启用模块范围，启用时算出范围 M（提案归属模块、delta 前缀模块、改动文件归属模块的并集），只执行 M 内模块的测试命令，只核对 M 内模块与全局测试规格中的用例；`openlogos verify --all` 手动全量。

### 验收条件

#### 正常：只改一个模块时只验证该模块
- **GIVEN** 项目登记 `core`（`paths: ["src/**"]`）与 `portal-web`（`paths: ["portal-web/**"]`），两者各自配置了 `verify.modules.<id>` 命令；活跃提案归属 `portal-web`，guard 记有 `baseRef`，提案只改了 `portal-web/` 下的代码与 `portal-web-` 前缀的 delta
- **WHEN** 用户执行 `openlogos verify --format json`
- **THEN** 只执行 `portal-web` 的测试命令；只核对 `portal-web-` 前缀与不带已登记模块前缀（全局）的测试规格中的用例；`core` 用例的结果行被忽略、不计入统计；`data.scope` 为 `mode: "module"`、`modules: ["portal-web"]`，`reasons` 列出该模块进入范围的依据

#### 正常：跨模块改动覆盖每个受影响的模块
- **GIVEN** 同上项目，归属 `portal-web` 的提案还修改了 `src/protocol.ts`（命中 `core` 的 `paths`）
- **WHEN** 用户执行 `openlogos verify`
- **THEN** `core` 与 `portal-web` 都进入范围，两个模块的测试命令都执行；`reasons` 中 `core` 的依据为 `source: "path"`、`ref: "src/protocol.ts"`

#### 正常：未启用模块范围的项目行为不变（review F1）
- **GIVEN** 单模块项目；或多模块项目但没有任何模块声明非空 `paths`，且用新版 `openlogos change` 创建了合法 `baseRef`、只改了某个模块前缀 delta 的纯规格提案
- **WHEN** 用户执行 `openlogos verify --format json`
- **THEN** verify 不计算范围、不过滤用例与结果，只用项目级测试命令，defined 集合、失败结果处理与引入本能力前一致；JSON 不输出 `scope`，验收报告不出现「范围」行

#### 异常：改动文件归不到任何模块时回落全量
- **GIVEN** 模块范围已启用，提案修改了 `scripts/release.sh`，它不命中任何模块的 `paths`
- **WHEN** 用户执行 `openlogos verify --format json`
- **THEN** 按全部模块执行测试命令并核对全部用例；`scope.mode` 为 `"fallback-full"`，`scope.fallback_reason.code` 为 `"unmapped_file"`，`detail` 写明首个未归属文件与未归属文件总数

#### 异常：共享验收配置被修改时回落全量（review F2）

- **GIVEN** 模块范围已启用，提案修改了 `logos/logos.config.json` 或 `logos/logos-project.yaml` 中与验收相关的字段（或清单未列出的字段），或者这两个文件之一在提案起点或工作区中的内容无法严格解析
- **WHEN** 用户执行 `openlogos verify`
- **THEN** 回落全量，`fallback_reason.code` 为 `"shared_config_changed"`，`detail` 写明文件与变化的字段（无法解析时写明是哪一侧）
- 只改了与验收无关的字段时不回落。字段清单与完整规则见「S13 共享验收配置按字段判断与切片规划目标校验验收补充（verify-scope-fields-and-slice-module）」

#### 正常：logos/ 下已声明归属的文件照常归属（review F2）
- **GIVEN** `core` 的 `paths` 含 `logos/tools/**`，归属 `portal-web` 的提案修改了 `logos/tools/protocol-check.ts`
- **WHEN** 用户执行 `openlogos verify`
- **THEN** `core` 进入范围；只有流程产物（`logos/.openlogos-guard`，`logos/changes/`、`logos/resources/verify/`、`logos/.runtime/` 下的文件）不参与归属判定

#### 异常：无法确定提案起点时回落全量
- **GIVEN** 模块范围已启用，guard 缺 `baseRef`（旧版 CLI 创建的提案），或项目不是 git 仓库，或 `baseRef` 已不可达
- **WHEN** 用户执行 `openlogos verify`
- **THEN** 回落全量，`fallback_reason.code` 分别为 `"base_ref_missing"`、`"not_git_repository"`、`"base_ref_unreachable"`

#### 正常：手动全量
- **GIVEN** 任意项目（无论是否启用模块范围）
- **WHEN** 用户执行 `openlogos verify --all --format json`
- **THEN** 按全部模块执行测试命令并核对全部用例，`scope.mode` 为 `"all"`；archive 不要求做过 `--all`（决策 C02）

#### 正常：多个模块共用一条命令时只执行一次
- **GIVEN** 范围内的 `portal-web` 与 `portal-server` 都没有配置模块级命令
- **WHEN** 用户执行 `openlogos verify`
- **THEN** 项目级命令只执行一次，执行时环境变量 `OPENLOGOS_VERIFY_MODULES` 为 `portal-web,portal-server`

#### 正常：提案起点在创建提案时记录
- **GIVEN** 项目是已有提交的 git 仓库
- **WHEN** 用户执行 `openlogos change <slug>`
- **THEN** guard 写入 `baseRef`（当时 `HEAD` 的 40 位提交号）；非 git 或尚无提交时不写该字段

### 非目标

- 不按模块限定 smoke（smoke 已有按提案归属的 runner 配置）。
- 不做模块间依赖图（A 依赖 B 时改 B 自动验证 A）：首版靠「归不到模块即回落全量」兜底。
- 不在 archive 前强制全量（决策 C02），只提供 `openlogos verify --all`。
- 不改造已有项目的配置：单模块项目、没有任何模块声明 `paths` 的项目不受影响。

### 追溯

- 规范：`spec/logos-project.md` §modules（`paths`）、`spec/logos.config.schema.json`（`verify.modules`）、`spec/test-results.md`「按模块限定 verify 范围的运行约定（module-scoped-verify）」、`spec/test-slice-manifest.md` §7、`spec/cli-json-output.md` 与 `spec/schema/verify.schema.json`（`scope`）、`spec/change-management.md`（guard `baseRef`）。
- 功能规格：§2.96。
- 场景：`core-S13-verify-results.md`「S13 按模块限定范围的 verify」。
- 测试：`core-S13-test-cases.md`「S13 按模块限定 verify 范围测试」（UT-S13-104～UT-S13-121、ST-S13-27～ST-S13-32）；smoke：SMOKE-core-280～284。

## guard 按模块生命周期判定需求

> 来源变更：module-lifecycle-guard（决策 C01、C02、C03；proposal r1 评审 F1 处置）。判据的权威定义见功能规格 §2.97 与 `spec/pretooluse-guard.md`「按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）」，指令生成见 `spec/agents-md.md`「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」。场景：S09（「S09-H 混合生命周期项目中 initial 模块免提案写入」子场景）。

### 用户问题与价值

2026-10-18 在 runlogos 仓库新增 initial 模块 `team`（RunLogos Team）时复现：`core` 已 launched，`openlogos next` 对 `team` 给出 initial 流程的下一步「对 AI 说『帮我写需求文档』」，但直接写 `logos/resources/prd/1-product-requirements/team-01-*.md` 被 guard 拦截，只能立提案、过 plan-exit、写 delta、再 merge，才能把一份需求文档落盘。用户原话：initial 模块处于「项目开发中」，不应该有 merge。

根因是规格自相矛盾：`spec/logos-project.md` 把生命周期定义为**模块级**（`initial` 关注 phase 推进，`launched` 关注变更提案），guard 却按**项目级**判定——任一模块 launched，整个项目都按 launched 拦截。五个宿主的 PreToolUse 判定、事后检查引擎、SessionStart 提示，以及 `init` / `sync` / `launch` / `adopt` 生成的 AGENTS.md / CLAUDE.md 等持久化指令，全部只有「全局 initial / 全局 launched」两档。

本需求让 guard 按「被写入的文件归属哪个模块」判定：确定只归属 initial 模块的文件，无需活跃提案即可写入；其余文件维持 launched 保护。AI 读到的磁盘指令与 hook 的判定同口径，不再出现「hook 放行、指令禁止」的相反规则。

### 核心需求

1. **文件归属（与 0.16.8 按模块 verify 同口径）**：
   - `logos/resources/**` 下文件名带已登记模块前缀（`<module>-`，取最长匹配的模块 id）的规格文件，归该模块；
   - API 规格 `logos/resources/api/SXX-*.yaml` / `SXX-*.yml` 按 `scenarios[]` 中同 id 场景的 `module` 归属（场景未写 `module` 时为 `core`）；
   - 其余文件按 `modules[].paths` 的 glob 匹配归属，一个文件可同时归属多个模块。
2. **豁免条件**：文件至少归属一个模块，且归属的模块**全部**为 `lifecycle: initial` 时，写入不需要活跃提案，也不受其他模块活跃提案的范围（`proposal_step`）限制。
3. **仍按 launched 保护**：归不到任何模块的文件、同时归属 launched 模块的文件、共享配置（`logos/logos.config.json`），以及既有不可豁免项（guard 自有状态、保护范围来源、git 元数据、已配置门禁的环境登记表）。保护范围变更与部署审批受限命令的处理不变。
4. **initial 模块未声明 `paths`** 时只豁免其前缀规格文件，代码仍按 launched 保护。
5. **既有流程产物与白名单**（`logos/changes/`、`logos/.openlogos-guard`、`logos/logos-project.yaml` 等）按现行规则判定，不参与归属。
6. **Bash 与事后检查同判**：Bash 可确定的写入目标逐路径归属；事后检查不报告仅归属 initial 模块的文件变化；非 git 回落的逐路径判定同样适用。
7. **各宿主同判（C02）**：Claude Code、Cursor、Qoder、WorkBuddy、ZCode 与事后检查引擎对同一路径给出相同的归属结论，以共享测试向量保证。
8. **SessionStart 提示按模块**：混合生命周期项目中，按模块分别给出「按 Phase 推进」或「变更须立案」的提示。
9. **持久化 AI 指令按模块（review F1）**：混合生命周期项目中，`init` / `sync` / `launch` / `adopt` 生成的 AGENTS.md、CLAUDE.md 托管段、ZCode / Qoder / WorkBuddy / Cursor 宿主指令段，以及 Cursor policy 规则中的变更管理条款：
   - 列出 initial 模块及其豁免范围（前缀规格、`paths` 内代码），写明这些文件按 Phase 推进、无需提案；
   - 「无 guard 文件 → 禁止修改」与「有 guard 文件 → 只能在该提案范围内修改」两条限定为 launched 模块文件、共享配置与未归属文件；
   - 无活跃提案、其他模块有活跃提案两种情形都适用；
   - 不可豁免项、保护范围配置与环境门禁条款原样保留。
10. **零改动**：全部模块 initial 的项目、没有 initial 模块的项目，guard 判定结果与生成的指令文字均与修改前一致。不新增配置字段或指令文件。

### 验收条件

#### 正常：initial 模块的前缀规格与 paths 内代码免提案写入
- **GIVEN** 项目登记 `core`（launched，`paths: ["src/**"]`）与 `team`（initial，`paths: ["team/**"]`），无活跃提案
- **WHEN** AI 用 Write 写 `logos/resources/prd/1-product-requirements/team-01-requirements.md` 与 `team/app.ts`
- **THEN** 两次写入均放行（exit 0）；同一时刻写 `src/main.ts`、`logos/resources/prd/1-product-requirements/core-01-requirements.md` 仍被拦截（exit 2）

#### 正常：其他模块有活跃提案时 initial 模块文件不受提案范围限制
- **GIVEN** 同上项目，存在归属 `core` 的活跃提案，`proposal_step` 为 `delta-writing`
- **WHEN** AI 分别在 Claude Code、Qoder、WorkBuddy、ZCode 中用 Write 写 `team/app.ts` 与 `src/main.ts`
- **THEN** `team/app.ts` 在各宿主均放行（Qoder / WorkBuddy / ZCode 修改前按 `delta-writing` 收窄为 deny，现为放行；Claude Code 修改前已放行，结论不变）
- **AND** `src/main.ts` 的结论与修改前同一宿主、同一 `proposal_step` 相同：Claude Code 提案期只在 plan 阶段收窄本提案的 delta，对该路径放行；Qoder / WorkBuddy / ZCode 按 `delta-writing` 收窄 deny。本需求不改变 launched 目标的提案期判定（review delta-r1 F2）

#### 异常：共享、未归属与跨模块文件按 launched 保护
- **GIVEN** 同上项目，无活跃提案；`core` 与 `team` 的 `paths` 同时包含 `shared/**`
- **WHEN** AI 写 `logos/logos.config.json`、`scripts/release.sh`（不命中任何 `paths`）、`shared/protocol.ts`
- **THEN** 三者均按 launched 保护（`logos/logos.config.json` 走既有保护范围规则，其余 exit 2）

#### 异常：不可豁免项不因归属 initial 模块而放行
- **GIVEN** 同上项目，`team` 的 `paths` 为 `["team/**"]`
- **WHEN** AI 写 `team/.gitignore`
- **THEN** 按保护范围来源处理（不可豁免），不因 `team/**` 而放行

#### 正常：API 规格按场景归属
- **GIVEN** `scenarios` 中 `S44` 的 `module` 为 `team`
- **WHEN** AI 写 `logos/resources/api/S44-team-seats.yaml`
- **THEN** 归属 `team`，放行；`S01-*.yaml`（场景归属 `core`）仍拦截

#### 正常：initial 模块未声明 paths
- **GIVEN** `team` 为 initial 且未声明 `paths`
- **WHEN** AI 写 `team-01-requirements.md`（前缀规格）与 `team/app.ts`
- **THEN** 前缀规格放行；`team/app.ts` 归不到模块，按 launched 保护

#### 正常：Bash 与事后检查同判
- **GIVEN** 同上混合项目，无活跃提案，项目为 git 工作树
- **WHEN** AI 执行 `echo x > team/app.ts`、`node -e "require('fs').writeFileSync('team/b.ts','x')"`，以及 `echo x > team/c.ts && echo y > src/main.ts`
- **THEN** 前两条放行，事后检查不报告；第三条因 `src/main.ts` 受保护而被拦截（可确定目标）

#### 正常：各宿主同判
- **GIVEN** 同上项目，以 `aiTool: all` 完成 sync
- **WHEN** 对同一组路径分别以 Claude Code、Cursor、Qoder、WorkBuddy、ZCode 的运行时与事后检查引擎判定
- **THEN** 各运行时对「是否归属 initial 模块」的结论与共享测试向量逐条一致

#### 正常：sync 后持久化指令与 hook 同口径（review F1）
- **GIVEN** 同上混合项目，分别为「无活跃提案」与「`core` 有活跃提案」
- **WHEN** 执行 `openlogos sync` 并读回 AGENTS.md / CLAUDE.md 托管段
- **THEN** 托管段明确允许直接开发 `team-` 前缀规格与 `team/**` 代码；`core` 文件、共享配置与未归属文件仍要求提案；不再出现覆盖 `team` 的全局禁令（如不加限定的「无 guard 文件 → 禁止修改任何源代码」）

#### 正常：SessionStart 按模块提示
- **GIVEN** 同上混合项目
- **WHEN** 新会话触发 SessionStart
- **THEN** 注入的上下文分别列出 `team`（initial，按 Phase 推进）与 `core`（launched，变更须立案）

#### 正常：全 initial 与全 launched 项目零改动
- **GIVEN** 全部模块 initial 的项目；全部模块 launched 的项目
- **WHEN** 执行相同的 guard 判定矩阵、SessionStart 与 `openlogos sync`
- **THEN** 判定结果、注入文本与生成的指令文字与修改前实现逐字节一致

### 验收编号

| 编号 | 验收内容 |
|---|---|
| AC-GUARD-MOD-01 | 混合生命周期项目中，仅归属 initial 模块的前缀规格、API 规格与 `paths` 内代码，Edit / Write / MultiEdit / NotebookEdit 无活跃提案放行 |
| AC-GUARD-MOD-02 | 其他模块有活跃提案时，仅归属 initial 模块的文件不受 `proposal_step` 收窄；launched 目标的提案期结论与修改前同一宿主相同（Claude Code 对非 delta 路径放行，Qoder / WorkBuddy / ZCode 按 `proposal_step` 表收窄），不新增阻断 |
| AC-GUARD-MOD-03 | 共享配置、未归属文件、同时归属 launched 模块的文件按 launched 保护；不可豁免项与受限命令处理不变 |
| AC-GUARD-MOD-04 | initial 模块未声明 `paths` 时只豁免前缀规格；`paths` 非法条目不产生归属 |
| AC-GUARD-MOD-05 | Bash 可确定目标逐路径归属；事后检查不报告仅归属 initial 模块的变化；非 git 回落逐路径同判 |
| AC-GUARD-MOD-06 | Claude Code、Cursor、Qoder、WorkBuddy、ZCode 与事后检查引擎对共享测试向量结论一致 |
| AC-GUARD-MOD-07 | SessionStart（`openlogos-phase`、Codex `session-start.sh`）按模块提示 |
| AC-GUARD-MOD-08 | `init` / `sync` / `launch` / `adopt` 生成的 AGENTS.md、CLAUDE.md、宿主指令段与 Cursor policy 在混合项目中按模块限定变更管理条款，覆盖无活跃提案与其他模块有活跃提案 |
| AC-GUARD-MOD-09 | 全 initial、全 launched 项目的 guard 判定、SessionStart 文本与生成指令与修改前逐字节一致 |
| AC-GUARD-MOD-10 | 分发：0.16.9 经 `openlogos deploy --env test` 装入本机全局，本仓与 runlogos 仓库 sync 后托管 guard 与全局包一致，安装态 smoke 通过 |

### 非目标

- 不改 plan 阶段 allowlist 的宿主口径不一致问题（另行立案）。
- 不新增模块级 lifecycle 切换命令：initial → launched 仍走 `openlogos launch`。
- 不处理本仓 `scenario_counter` 落后问题，本提案不新增场景编号。
- 不新增配置字段或指令文件；不 npm publish。

### 追溯

- 规范：`spec/pretooluse-guard.md`「按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）」及 §判定逻辑、§版本控制内容保护与事后检查；`spec/agents-md.md`「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」；`spec/logos-project.md` §modules（`paths`）、§scenarios（`module`）。
- 功能规格：§2.97。
- 场景：`core-S09-change-management.md`「S09-H 混合生命周期项目中 initial 模块免提案写入」。
- 测试：`core-S09-test-cases.md`「S09 guard 按模块生命周期判定测试」（UT-S09-467～UT-S09-480、ST-S09-206～ST-S09-209）；smoke：SMOKE-core-285～SMOKE-core-288。

## S41/S19/S21/S42 按模块区分环境与 smoke 验收补充

> 来源变更：module-scoped-env-smoke（决策 C01、C02；proposal-r1 F1、F2 处置）。判据的权威定义见 `spec/environments.md` §14，功能规格 §2.98。

### 场景定义

- **触发条件**：一个仓库按 OpenLogos 模块承载多个子系统（如 runlogos 的桌面端 `core` 与 Team 版 `team`），其中一个模块需要环境登记表做部署门禁与部署后 smoke，另一个模块没有登记环境、也不需要这些门禁。
- **用户价值**：Team 可以使用 OpenLogos 的环境登记、部署与 smoke 门禁，而不拖累 core：core 的 `deploy-done` / `smoke` 不再因登记表存在而被 `ENV_REQUIRED` / `ENV_UNKNOWN` 拦住；Team 的 smoke 只覆盖 Team 自己的用例与命令；一个模块的提案不会被记成部署到另一个模块的环境；环境引用写错不会悄悄放松门禁。`next --auto` 生成的 smoke 命令带上 `DEPLOY_DONE` 记录的环境，不再在有登记表的项目上必然 `ENV_REQUIRED`。
- **优先级**：P1
- **主路径**：模块在 `logos-project.yaml` 的 `deployment_gates.<module>.environments` 声明自己用哪些环境、在 `logos.config.json` 的 `smoke.modules.<id>` 配置自己的 smoke 命令；只要有模块声明了其中之一即启用按模块区分；`deploy-done` / `smoke` / `deploy` 按目标模块的环境集合 E(m) 判定，smoke 按目标模块确定应覆盖用例与命令，JSON 顶层新增 `scope`；单模块项目与都没声明的多模块项目行为不变。

### 验收条件

#### 正常：未启用的项目行为不变
- **GIVEN** 单模块项目带登记表；或多模块项目，没有任何模块声明 `deployment_gates.<module>.environments`，也没有 `smoke.modules`
- **WHEN** 执行 `deploy-done`、`smoke`、`deploy`、`env list`、`env show`、`next --format json`
- **THEN** 判定、退出码、输出与 JSON 与引入本能力前逐字节一致（`next --auto` 带 `--env` 的修复除外），JSON 不输出 `scope` 与 `modules`

#### 正常：未声明环境的模块按无登记表处理
- **GIVEN** 登记表存在 `team-prod`；`team` 声明 `environments: [team-prod]`；`core` 未声明；core 有活跃提案处于 ready-to-deploy
- **WHEN** 执行 `openlogos deploy-done`（不传 `--env`），或 `--env local-macos`（未登记）
- **THEN** 落标成功，`DEPLOY_DONE.environment` 为 null 或原始标签，不写部署账本；随后 `openlogos smoke`（不传 `--env`）照常执行；`deploy-done --env team-prod` 则报 `ENV_MODULE_MISMATCH`、零写入；`smoke --env team-prod` 不报错，按环境归属进入 team 的版本上下文（见下文「其他模块有活跃提案时的版本部署与 smoke」）

#### 异常：声明了环境的模块只能用自己的环境
- **GIVEN** 同上，team 有活跃提案
- **WHEN** 执行 `deploy-done --env prod`（另一个已登记、不属于 team 的环境）或不传 `--env`
- **THEN** 分别报 `ENV_MODULE_MISMATCH`（列出 E(team)）与 `ENV_REQUIRED`，均零写入；`--env team-prod` 按既有登记表规则执行（含受门环境拒绝）

#### 异常：环境引用失效不降级（proposal-r1 F1）
- **GIVEN** team 声明的别名 `team-production` 已从登记表删除（或拼错），E(team) 全部失效；`team-prod` 配置了 `require_approval`
- **WHEN** team 有活跃提案时执行 `deploy-done --env team-prod`、`smoke --env team-prod`、`deploy --env team-prod`
- **THEN** 三者均在任何执行与写入前报 `ENV_GATE_REFERENCE_UNKNOWN`（点名模块与失效引用），不得按「未声明」降级通过；core 的命令不受 team 失效引用影响

#### 正常：deploy 默认通道按环境归属
- **GIVEN** core 活跃提案处于 ready-to-deploy，core 未声明环境
- **WHEN** 执行 `openlogos deploy --env team-prod --ref <commit>`（不写 `--channel`）
- **THEN** 走版本通道，不读写 core 提案任何文件；显式 `--channel proposal` 报 `ENV_MODULE_MISMATCH`

#### 正常：其他模块有活跃提案时的版本部署与 smoke（proposal-r1 F2）
- **GIVEN** core 有尚未部署的活跃提案；team 声明 `team-prod`，`smoke.modules.team.command` 已配置
- **WHEN** 执行 `deploy --env team-prod --ref <commit>` 成功后，执行 `smoke --env team-prod`
- **THEN** smoke 目标模块为 team、部署上下文为版本上下文：不套用 core 提案前置、不读写 core 的 `DEPLOY_DONE` / `SMOKE_PASS` / `SMOKE_FAIL`，部署身份取账本中 team-prod 最近一条 deploy 记录，只追加账本 smoke 行（slug 为 null），执行 team 的 smoke 命令、只覆盖 team 用例；core 提案的 `proposal_step` 与全部标记保持不变

#### 正常：smoke 用例与命令按模块
- **GIVEN** smoke 规格有 `core-smoke-test-cases.md`、`team-smoke-test-cases.md` 与全局 `shared-smoke-test-cases.md`；`smoke.modules.team` 配置了非空 `command`（team 为独立 smoke 模块）
- **WHEN** team 提案执行 `smoke --env team-prod`
- **THEN** 应覆盖用例 = team 前缀规格中的 `SMOKE-*`，加上 team 提案自身新增或修改的 smoke 用例（即使属于 core 或不带前缀的规格，其结果保留并参与覆盖与失败判定）；不带前缀的 `shared-smoke-test-cases.md` 与未被本提案触达的 core 用例不计入；执行 team 命令并注入 `OPENLOGOS_SMOKE_MODULE=team`；结果行中这些范围外用例被忽略并计入 `scope.out_of_scope_result_count`；JSON 输出 `scope.mode=module`、`scope.module=team`，`scope.reasons` 含 `isolated_module`

#### 异常：不带前缀的规格只计入非独立模块（smoke-scope-isolated-modules）
- **GIVEN** runlogos 形态的项目：`team` 在 `smoke.modules.team` 配置了非空 `command`（独立 smoke 模块），只有 `team-smoke-test-cases.md`；`core` 没有配置独立命令；`logos/resources/test/smoke/` 另有多份不带任何模块前缀的 core 发布 smoke 规格（如 `official-release-package-1-0-4.md`），其 ID 段不统一
- **WHEN** 分别执行 team 的 `smoke --env team-prod` 与 core 提案的 `smoke`
- **THEN** team 的应覆盖用例只有 `team-` 前缀规格（加本提案变更用例），不带前缀的发布规格不计入，team runner 不产出它们的结果也不会因 uncovered 失败；core 的应覆盖用例 = 全部 smoke 规格扣除 `team-` 前缀规格（加本提案变更用例），不带前缀的发布规格照旧计入，缺结果仍 uncovered、fail 仍阻断——范围与 module-scoped-env-smoke 之前的全量口径一致，不漏测

#### 异常：只配置路径覆盖的模块不是独立模块（smoke-scope-isolated-modules，proposal-r1 F1）
- **GIVEN** 同上项目，`smoke.modules.core` 只写了 `report_path`（或只写 `result_path`、或为空对象），没有 `command`；core 的 smoke 仍执行项目级 runner
- **WHEN** core 提案执行 `smoke`，项目级 runner 输出某条不带前缀发布用例的 `fail`
- **THEN** core 不是独立 smoke 模块：应覆盖用例仍包含不带前缀的发布规格，该 `fail` 进入 `failed_cases` 并阻断门禁，不得被当作范围外结果忽略；`scope.command_source="project"`，`scope.reasons` 不含 `isolated_module`

#### 正常：next --auto 带 --env
- **GIVEN** 活跃提案处于 ready-to-smoke，`DEPLOY_DONE.environment` 为 `test`
- **WHEN** 执行 `openlogos next --auto --format json`
- **THEN** `auto_execute.command` 为 `openlogos smoke --env test`；`DEPLOY_DONE` 为旧空格式或 `environment` 为 null 时为 `openlogos smoke`

### 非目标

- 不给登记表环境条目增加 `module` 字段（C01 否决项）；不新增 `--module` 参数。
- 不做「模块只有一个环境就自动选它」的推断。
- 不改 RunLogos driver；不 npm publish。

### 追溯

- 规范：`spec/environments.md` §2.3、§8、§14；`spec/cli-json-output.md`「smoke / env / next 按模块区分增量」；`spec/test-results.md`「按模块限定 smoke 范围的运行约定」；`spec/logos.config.schema.json`（`smoke.modules`）。
- 功能规格：§2.98。
- 场景：S41「按模块的环境归属」、S19「按模块限定 smoke」、S21「按模块的环境校验」、S42「按环境归属的部署通道」。
- 测试：UT-S41-24 起、ST-S41-07 起、UT-S19-74 起、ST-S19-30 起、UT-S21-20 起、UT-S42-26 起；smoke：SMOKE-core-289 起。

## S11/S13/S14/S19/S21/S42 多模块 initial 模块按模块阶段报告验收补充

> 来源变更：module-scoped-phase-reports（决策 C01、C02；proposal-r1 F1、F2、F3 处置）。判据的权威定义见功能规格 §2.99、`spec/flow-spec.md` §9、`spec/test-results.md`「多模块项目的模块验收报告与模块冒烟报告」、`spec/environments.md` §14.9。

### 场景定义

- **触发条件**：多模块项目（`logos-project.yaml` 登记了两个及以上模块）中，有 `lifecycle: initial` 的模块走到验收（phase.3-6）、部署（phase.3-7）、冒烟（phase.3-8）三个阶段。runlogos 仓库实测（2026-10-24，openlogos 0.16.11）：`core` 已 launched，`team` 为 initial；team 补齐实现清单进入 3-6 后，`openlogos verify`（fallback-full，Gate 3.5 PASS）已覆盖并通过了 team 的全部用例，`openlogos status` 的 team 仍停在 3-6，`openlogos next` 一直提示运行 verify，再跑多少次都不推进。
- **根因**：三个阶段的产物是全项目共用的 `logos/resources/verify/{acceptance,deployment,smoke}-report.md`，多模块派生按 `<module>-` 前缀过滤，永远判为未完成；而改成「共用文件存在即完成」又会让其他模块的报告（如 core 的发布部署报告与冒烟报告）把 team 误判为已部署、已冒烟。`openlogos launch` 也按共用报告放行，有同样的误判。
- **用户价值**：initial 模块凭「属于自己」的报告推进三个阶段并能 launch；其他模块的报告既不会让它推进，也不会让它跳阶段；失败、结果未知或未落账的部署不会被当成完成。
- **优先级**：P1
- **主路径**：verify 覆盖到 initial 模块 m 时按 m 的用例子集额外写 `<m>-acceptance-report.md`；部署目标模块为 initial 模块 t 且部署成功并落账后写 `<t>-deployment-report.md`；smoke 目标模块为 initial 模块 t 时写 `<t>-smoke-report.md`。status / next / watch 与 launch 对多模块 initial 模块只认这三份模块报告；共用报告照旧写入、内容不变。

### 验收条件

#### 正常：模块验收报告 PASS 后离开 3-6
- **GIVEN** runlogos 形态的夹具：`core` launched、`team` initial，team 前 3-5 阶段已完成；共用 `acceptance-report.md` 已存在且 Gate 为 PASS，但没有 `team-acceptance-report.md`
- **WHEN** 先执行 `openlogos status --format json`，再执行一次覆盖 team 的 `openlogos verify`（范围未启用、`all` 或 `fallback-full`）且 team 的用例子集全部通过，随后再执行 `openlogos status`
- **THEN** 第一次 status 中 team 停在 phase.3-6（共用报告不算 team 完成）；verify 写出 `logos/resources/verify/team-acceptance-report.md`，Summary 含「模块」行 `team`、Gate 行为 PASS；第二次 status 中 team 的 phase.3-6 为 done，`openlogos next` 不再提示 team 运行 verify

#### 异常：其他模块的报告不让本模块推进或跳阶段
- **GIVEN** 同上夹具，另有 core 发布留下的共用 `deployment-report.md`、`smoke-report.md`（Gate PASS），以及 `core-deployment-report.md`；team 仍处于 phase.3-1（场景未写完）
- **WHEN** 执行 `openlogos status`；随后一次 fallback-full 的 verify 为 team 写下 Gate PASS 的 `team-acceptance-report.md`，再执行 `openlogos status`
- **THEN** 两次 status 中 team 的 phase.3-7、phase.3-8 都不是 done；第二次 team 的 phase.3-6 也不是 done，phase.3-1～3-5 不因该报告被标为 skipped，current phase 仍为 phase.3-1（三个报告阶段只在前序阶段全部完成或跳过后才算完成，且不作 fallback-skip 的锚点）

#### 异常：模块报告 Gate 为 FAIL 不算完成
- **GIVEN** team 前序阶段已完成；`team-acceptance-report.md`（或 `team-smoke-report.md`）存在，Summary 的 Gate 行为 FAIL，失败用例的错误信息里出现了 `PASS` 字样
- **WHEN** 执行 `openlogos status` 与 `openlogos launch team`
- **THEN** team 停在对应阶段；launch 以验收（或冒烟）未通过拒绝，零写入。判定只读 Summary 表的 Gate 行，不做全文匹配

#### 异常：模块验收的运行级失败不因子集全通过而消失（proposal-r1 F3）
- **GIVEN** 多模块项目，verify 覆盖 core 与 team
- **WHEN** 分别出现：① 项目级共享命令非零退出，结果文件里 team 的用例全部 pass；② team 有独立命令组（`verify.modules.team`）且只有 core 的命令组非零退出；③ verify 沙箱判定失败；④ 结果账本不自洽或含未定义 ID
- **THEN** ① 中 core 与 team 的模块验收报告 Gate 都为 FAIL（无法归属的运行失败计入每个模块）；② 中 team 的报告 Gate 按 team 子集判为 PASS、core 的为 FAIL（有命令组归属的失败只计入该组服务的模块）；③、④ 中所有被覆盖模块的报告 Gate 均为 FAIL；模块报告在全部门禁（含沙箱）裁决之后才写入，不会先写 PASS 再被改判

#### 正常：部署按模块报告推进，版本通道同样生效（proposal-r1 F2）
- **GIVEN** team 声明 `deployment_gates.team.environments: [team-prod]`，`team-prod` 配置了 `deploy.mode: script`；team 已通过 3-6
- **WHEN** 分别在「没有活跃提案」与「core 有活跃提案」两种情形下执行 `openlogos deploy --env team-prod --ref <commit>`（默认走版本通道）且部署成功、账本写入成功
- **THEN** 两种情形都写出 `logos/resources/verify/team-deployment-report.md`（含部署 id、环境、版本、结果），team 的 phase.3-7 为 done；共用 `deployment-report.md` 按既有通道规则不写入；core 提案的任何文件（含 `DEPLOY_DONE`、`tasks.md`）与 `proposal_step` 保持不变

#### 异常：失败、结果未知或未落账的部署不生成模块部署报告（proposal-r1 F1）
- **GIVEN** 同上，team 尚无 `team-deployment-report.md`
- **WHEN** 分别出现：① 部署脚本非零退出（`DEPLOY_FAILED`）；② CI 观察超时（`DEPLOY_RESULT_UNKNOWN`）；③ 部署执行成功但账本或 `DEPLOY_DONE` 写入失败（`DEPLOY_RECORD_FAILED`）
- **THEN** 三种情形都不创建、也不追加 `team-deployment-report.md`，team 停在 phase.3-7；提案通道下共用 `deployment-report.md` 照旧按实际结果追加诊断段；之后一次成功并落账的部署（或 `--reconcile` 补记成功）才写出模块部署报告

#### 异常：配置的报告路径不能越权发布其他模块的凭据（delta-r1 F1）
- **GIVEN** core（launched）、team（initial）；team 已完成 3-6、3-7，自己的 smoke 尚未通过；`smoke.report_path` 配置为 `logos/resources/verify/team-smoke-report.md`，team 配置了独立的 `smoke.modules.team.command`
- **WHEN** core 的活跃提案执行 `openlogos smoke`，Gate 3.8 为 PASS（team 用例不在 core 的应覆盖集合内、未被执行），随后执行 `openlogos status` 与 `openlogos launch team`
- **THEN** 共用报告改写到默认路径 `logos/resources/verify/smoke-report.md`，smoke 输出警告 `smoke_report_path_reserved`；`team-smoke-report.md` 不被创建或改写；team 停在 phase.3-8，launch 被拒绝。即使该路径上已有旧版 CLI 写入的共用格式报告，它没有值为 `team` 的「模块」行，也不被接受

#### 异常：同名目录或发布中断不算已部署（delta-r1 F2）
- **GIVEN** team 尚无合格的 `team-deployment-report.md`；该路径被同名目录占用，或首次发布时临时文件写入中途失败
- **WHEN** `openlogos deploy --env team-prod --ref <commit>` 部署成功、账本写入成功，模块报告发布失败（`DEPLOY_RECORD_FAILED`），随后执行 `openlogos status` 与 `openlogos launch team`
- **THEN** 正式路径上没有可被接受的模块部署报告（同名目录、0 字节文件都不算），team 停在 phase.3-7，launch 拒绝；若此前已有成功的模块部署报告，追加失败时旧报告原样保留，阶段保持完成

#### 正常：冒烟按模块报告推进并可 launch
- **GIVEN** team 已有 Gate PASS 的模块验收报告与模块部署报告；`smoke.modules.team.command` 已配置
- **WHEN** 执行 `openlogos smoke --env team-prod` 且 Gate 3.8 PASS，随后执行 `openlogos launch team`
- **THEN** 写出 `logos/resources/verify/team-smoke-report.md`（「模块」行 `team`、Gate PASS），team 的 phase.3-8 为 done；launch 成功把 team 切为 launched。只有共用报告、没有 team 模块报告时，launch 拒绝并点名缺失的模块报告路径

#### 正常：单模块项目与 launched 模块零回归
- **GIVEN** 单模块 initial 项目；以及多模块项目中的 launched 模块（如 core）
- **WHEN** 执行 verify、smoke、deploy、deploy-done、status、next、launch
- **THEN** 单模块项目只写、只认共用报告，判定与输出与修改前一致（含 launch 对共用报告的既有判定）；launched 模块继续看提案标记（`VERIFY_PASS` / `DEPLOY_DONE` / `SMOKE_PASS`），不写任何模块报告

### 验收编号

| 编号 | 验收内容 |
|---|---|
| AC-MOD-REPORT-01 | 多模块 initial 模块的 phase.3-6 / 3-7 / 3-8 只按 `<m>-acceptance-report.md`（「模块」行为 m 且 Gate PASS）/ `<m>-deployment-report.md`（普通文件且非空）/ `<m>-smoke-report.md`（「模块」行为 m 且 Gate PASS）判定，共用报告与其他模块的报告不计入；模块报告路径为保留路径，配置的 smoke 报告路径落在其上时改写到默认路径并警告 `smoke_report_path_reserved` |
| AC-MOD-REPORT-02 | 三个报告阶段不作 fallback-skip 锚点，只在前序阶段全部 done 或 skipped 后才判 done；phase 派生、overlay 派生与旧派生同一判据 |
| AC-MOD-REPORT-03 | verify 为本次覆盖的每个 initial 模块按其用例子集写模块验收报告；子集为空不写；未覆盖模块的已有报告不动；运行级失败按命令组归属投影，无法归属者计入每个模块；写入在全部门禁裁决之后 |
| AC-MOD-REPORT-04 | 部署目标模块为 initial 模块时，只在部署成功且必要记录提交成功后以原子发布写模块部署报告，提案通道与版本通道一致；失败、结果未知、记录失败均不写；首次发布失败不留可被接受的残留，已有成功报告时追加失败保留旧报告 |
| AC-MOD-REPORT-05 | smoke 目标模块为 initial 模块时写模块冒烟报告；未启用按模块区分时为每个 initial 模块写；已启用但回落项目级时不写 |
| AC-MOD-REPORT-06 | launch 对多模块 initial 模块改认模块报告，Gate 只读 Summary 表 Gate 行，错误信息中的 `PASS` 字样不算通过；单模块项目的 launch 仍按既有判定读共用报告 |
| AC-MOD-REPORT-07 | 单模块项目与 launched 模块零回归；共用报告的写入时机与内容不变 |
| AC-MOD-REPORT-08 | 分发：0.16.12 经 `openlogos deploy --env test` 装入本机全局，本仓 sync 后托管资产与全局包一致，安装态 smoke 通过 |

### 非目标

- 不改单模块项目「报告存在即完成」的派生语义，也不改共用报告的写入时机与内容（含提案通道失败部署照旧追加共用报告）。
- 不给 verify / smoke / deploy 的 JSON 增加模块报告字段；不新增命令参数。
- 不为 launched 模块写模块报告；不迁移、不回填已有报告。
- 不 npm publish；不改 RunLogos driver。

### 追溯

- 规范：`spec/flow-spec.md` §9；`spec/test-results.md`「多模块项目的模块验收报告与模块冒烟报告（module-scoped-phase-reports）」；`spec/environments.md` §14.9；`spec/directory-convention.md`（verify 目录）。
- 功能规格：§2.99。
- 场景：S11「initial phase 派生（flow-derive）与两套 legacy done 语义」、S13「多模块项目写模块验收报告」、S14「多模块 initial 模块的 launch 前置」、S19「多模块项目写模块冒烟报告」、S21「initial 模块的模块部署报告」、S42「initial 模块的模块部署报告」。
- 测试：UT-S11-101 起、ST-S11-53 起、UT-S13-122 起、ST-S13-33 起、UT-S14-22 起、ST-S14-27 起、UT-S19-90 起、ST-S19-33 起、UT-S21-23 起、UT-S42-29 起、ST-S42-09 起；smoke：SMOKE-core-298 起。

## S16: CLI 退出时管道输出完整排空要求

**动因**：20261031 RunLogos 全自动 run 驱动 runlogos-website 提案 `team-account-oauth-license` 时停在 `merge-failed`。RunLogos 以 Node `child_process.spawn` 读取 `openlogos change-lint --format json`；该提案有 23 条违规，envelope 共 12661 字节，driver 只收到 8192 字节，JSON 解析失败，判为 `lint-unparsed`，spec-exit 准入按「lint 不可用」放行进了 merge。根因与「S16: 非零退出码下 JSON envelope 完整输出要求」相同：命令写出输出后立即调用 `process.exit(...)`，stdout / stderr 为管道或 socket 时 Node 在 POSIX 上异步写出，`process.exit` 不等待排空，超出缓冲的部分被丢弃。该反模式遍布 CLI（`cli/src/` 下约 150 处 `process.exit`），前一要求只修了 verify / smoke 四个退出点，本次在 `change-lint`（`process.exit(pass ? 0 : 2)`）复发；`merge` preflight 违规时逐条写 stderr 后 `process.exit(1)` 属同构点。Node `spawn` 默认以 socketpair 连接子进程 stdio，macOS 下截断点为 **8192 字节**，远小于 65536 字节管道缓冲；shell 管道与文件重定向是阻塞写，手工测试无法复现。

**场景**：CI、脚本或 RunLogos 等外部工具以管道或 socket（非 TTY、非文件重定向）读取任一 `openlogos` 命令的 stdout / stderr，本次调用以任意退出码结束。

**适用范围**：CLI 全部命令；stdout 与 stderr；任何退出码；JSON 与 text 两种输出格式。

**验收条件**：

##### 正常：change-lint 大量违规时 JSON envelope 完整
- **GIVEN** 活跃提案存在足以使 `change-lint --format json` 的 envelope 超过 65536 字节的违规
- **WHEN** 消费方以 Node `child_process.spawn` 读取 stdout 直至 EOF
- **THEN** stdout 为完整 JSON，`JSON.parse` 成功、违规条数与 fixture 一致；退出码为 2

##### 正常：merge preflight 违规时 stderr 完整
- **GIVEN** 提案 preflight 违规条目使 stderr 输出超过 65536 字节
- **WHEN** 消费方以 Node `child_process.spawn` 读取 stderr 直至 EOF
- **THEN** stderr 中的违规条数与 fixture 一致、尾部未丢；退出码为 1

##### 正常：text 模式大输出非零退出完整
- **GIVEN** 一个以 text 格式输出超过 65536 字节后非零退出的代表性命令分支
- **WHEN** 消费方以 Node `child_process.spawn` 读取输出直至 EOF
- **THEN** 收到的字节数等于写出字节数；退出码与原语义一致

##### 正常：运行期依赖计时器或信号的区间不被阻塞写冻结
- **GIVEN** 父进程以 spawn 启动 `deploy`（script 模式或 ci 模式 script provider）且暂缓读取 stdout / stderr，部署脚本产生超过 65536 字节回显
- **WHEN** 部署运行超过 `timeout_sec`，或 CLI 收到 SIGINT / SIGTERM
- **THEN** 超时仍在 `timeout_sec` 加有限宽限内终止整个进程树（ci 模式为外层观察超时 `ci-observe-timeout` 按时推进）；中断时仍完成进程组清理并以 130 退出；`watch` 在消费方暂停时 SIGINT 仍及时退出；区间结束后的最终结论输出完整、退出码保留

##### 约束：退出方式、运行期区间与兼容性
1. CLI 入口 `main()` 最先对非 TTY 且支持 `setBlocking` 的 stdout / stderr 句柄设阻塞写，作为一次性命令的默认；各命令的 `process.exit` 调用不迁移。
2. 输出期间依赖计时器或信号处理的运行期区间（`runDeployScript`、deploy ci 执行阶段、watch 常驻期）保持异步写；区间可嵌套，仅最外层区间结束时在事件循环可响应的状态下排空并恢复阻塞，内层结束不改变句柄状态。S42「超过 `timeout_sec` 终止整个进程树」与中断清理语义不变。区间内由信号触发的退出保持原样，中断时尾部回显完整性不在本要求承诺内。
3. 退出码数值与语义不变；输出内容、envelope 结构、超时值与信号处理逻辑不变；「S16: 非零退出码下 JSON envelope 完整输出要求」的四个退出点保持原样。
4. 不支持 `setBlocking` 的句柄（文件重定向）与 TTY 保持原状，设置失败不影响启动与输出。
5. 测试对照的平台口径：截断对照仅在 darwin（POSIX 管道 / socket 异步写）上必须复现；其他平台（如 Windows 管道同步写）对照臂完整输出不判失败；修复后的完整输出与退出码在所有支持平台断言。

## S44: 提案分支同步主分支：生成文件与登记表

> 来源变更：branch-sync-generated-files（决策 C01；proposal-r1 F1～F4 处置）。规则的权威定义见 `spec/branch-sync.md`；JSON 形态见 `spec/cli-json-output.md`「`openlogos branch sync|status --format json`」。

### 场景定义

- **触发条件**：一个提案在自己的分支上推进，主分支在此期间合入了别的提案；用户或宿主（RunLogos）在合并回主分支之前，要先把最新的主分支同步进这条提案分支。
- **用户价值**：两条分支之间的冲突，绝大部分落在工具自己写出的文件上（历史回放：150 对相邻提案里 143 对冲突，其中 142 对含验收报告或测试结果账本的冲突）。这些冲突由 CLI 按规则处理掉，人和 AI 只需面对真正需要判断的规格与代码冲突；宿主能从结构化结果里读到「还剩哪些冲突」。
- **优先级**：P1
- **主路径**：用户或宿主在提案分支的工作目录执行 `openlogos branch sync`；CLI 确定主分支并发起一次不自动提交的 git 合并；同步处置清单内的文件一律取主分支的版本；`logos/logos-project.yaml` 对照两条分支的共同起点逐条合并；没有剩余冲突时完成合并提交，仍有冲突时保留合并现场并列出剩余冲突；同步引入了主分支的新内容，所以清除旧的验收与交付标记，提示重新验收。`openlogos branch status` 只读地给出当前分支、主分支、共同起点与落后的提交数。

### 验收条件

#### S44-AC-01 正常：清单内的文件取主分支版本
- **GIVEN** 提案分支与主分支各自重写过共用验收报告与测试结果账本（均被 git 跟踪），两边内容不同
- **WHEN** 在提案分支执行 `openlogos branch sync`
- **THEN** 这两个文件的内容与主分支逐字节一致，不出现冲突标记；主分支上不存在而本分支上存在的清单内文件被删除；多模块项目中各模块的验收报告、配置的回归与增量结果路径按同样规则处理

#### S44-AC-02 正常：记录既成事实的文件不被替换或删除
- **GIVEN** 提案分支上有一次主分支没有的基线运行（`baseline-seed-runs/<run-id>/` 下的 staging、resolved、backup、commit-journal、run.json 均被跟踪），以及本分支追加过内容的部署报告
- **WHEN** 执行 `openlogos branch sync`
- **THEN** 该基线运行的全部文件仍在、内容与同步前逐字节一致，仍可被 `baseline-seed` 的读取入口读到；部署报告、部署制品与证据包、冒烟结果与报告、基线事件账本按普通文件合并，CLI 不替换也不删除；两条分支对同一次基线运行的同一个文件改成了不同内容时，报告为剩余冲突，不自动取舍

#### S44-AC-03 正常：登记表中单侧的新增、修改、删除都保留
- **GIVEN** 共同起点的登记表含功能分组 F02 与场景 S10；主分支删除了 F02 并修改了 S10 的归属，提案分支没有动这两条、只新增了 F03 与场景 S50
- **WHEN** 执行 `openlogos branch sync`
- **THEN** 合并后的登记表不含 F02，S10 为主分支修改后的值，F03 与 S50 都在；反过来由提案分支删除、主分支新增时结论对称

#### S44-AC-04 异常：登记表的并发改动报冲突、不取舍
- **GIVEN** 以下任一情形：一边删除某条目而另一边修改了它；两边把同一条目改成不同内容；两边新增了键相同而内容不同的条目
- **WHEN** 执行 `openlogos branch sync`
- **THEN** 结果为「仍有冲突」，登记表列在剩余冲突中并点名所在列表与键；CLI 不写回登记表、不提交

#### S44-AC-05 正常：资源索引的人工描述与扫描范围外的登记项保留
- **GIVEN** 资源索引中有一条人工写的描述，以及一条指向自动扫描范围之外文件的登记项；两条分支各自在索引中登记了不同的新文件
- **WHEN** 执行 `openlogos branch sync`
- **THEN** 人工描述逐字保留，扫描范围外的登记项仍在，两边新登记的条目都在；合并后只为磁盘上存在而索引中没有的文件补一条，不改写已有条目

#### S44-AC-06 正常：计数器取两边较大者
- **GIVEN** 共同起点 `scenario_counter.next_id` 为 44，提案分支推进到 45，主分支推进到 46
- **WHEN** 执行 `openlogos branch sync`
- **THEN** 合并后为 46；结果中提示该计数器两边都推进过、可能存在重号；功能与决策计数器同理

#### S44-AC-07 正常：剩余冲突如实列出
- **GIVEN** 除清单内文件与登记表外，两条分支还改了同一份规格文档的同一处
- **WHEN** 执行 `openlogos branch sync`
- **THEN** 清单内文件与登记表照常处理；结果为「仍有冲突」，退出码为 2，合并现场保留（未提交、未中止）；剩余冲突逐个列出路径与类别；CLI 不修改该规格文档中的冲突内容

#### S44-AC-08 异常：前置条件不满足时不做任何改动
- **GIVEN** 以下任一情形：当前目录不是 git 仓库；已跟踪的文件有未提交改动；正处于另一次合并、变基、拣选或回退过程中；主分支无法确定或解析不到提交；两条分支没有共同起点；主分支新增的某个路径在工作区里已被未跟踪或被 git 忽略的本地文件占用
- **WHEN** 执行 `openlogos branch sync`
- **THEN** 以对应错误码拒绝，退出码为 1；工作区（含未入库的本地文件）、索引、分支指向与提案标记都与执行前逐字节一致。未入库文件被占用的情形在发起合并之前就拒绝，对快进与不快进两种方式都成立

#### S44-AC-09 异常：基线事务未终结或拿不到锁时拒绝
- **GIVEN** 某个模块的事务锁被占用，或该模块存在未终结或损坏的基线提交记录——包括同步开始之后、取得锁之前才由基线进程写下的记录
- **WHEN** 执行 `openlogos branch sync`
- **THEN** 以 `baseline_commit_in_progress` 拒绝并提示先完成恢复；不发起合并，不清除标记，不做任何改动。CLI 先取得锁、持锁后再检查提交记录

#### S44-AC-10 异常：中途失败时回到同步前
- **GIVEN** 合并已经发起，随后在替换清单内文件、写回登记表或完成提交时失败
- **WHEN** CLI 处理该失败
- **THEN** 中止本次合并，工作区、索引与分支指向回到同步前；以 `BRANCH_SYNC_FAILED` 报告并说明是否已恢复

#### S44-AC-11 正常：同步后验收与交付结论失效
- **GIVEN** 提案分支上的活跃提案已有 `VERIFY_PASS`（或 `VERIFY_FAIL`、`DEPLOY_DONE`、`SMOKE_PASS`、`SMOKE_FAIL`）
- **WHEN** `openlogos branch sync` 引入了主分支的新提交（结果为「已同步」或「仍有冲突」）
- **THEN** 这些标记被清除，结果中列出被清除的标记并提示重新验收；结果为「已同步」时工作区干净——被 git 跟踪的标记，其删除在本次的合并提交里（此时即使本分支没有自己的提交也不走快进）

#### S44-AC-12 正常：已是最新时零改动
- **GIVEN** 提案分支已经包含主分支的最新提交
- **WHEN** 执行 `openlogos branch sync`
- **THEN** 结果为「已是最新」，退出码为 0；不产生提交，不清除任何标记，文件与索引不变

#### S44-AC-13 正常 / 异常：项目追加的同步处置路径
- **GIVEN** 项目在 `logos.config.json` 的 `branch_sync.replace_paths` 中追加了自己写进验收目录、每次验收整份重写的文件
- **WHEN** 执行 `openlogos branch sync`
- **THEN** 该文件与内置清单中的文件同样取主分支版本；追加的条目落在验收目录之外或写法非法时，以 `BRANCH_SYNC_CONFIG_INVALID` 拒绝，不做任何改动。清单中任何来源的路径落在基线运行目录、基线事件账本或部署报告上时同样拒绝——包括 `verify.result_path`、`verify.regression_result_path`、`verify.incremental_result_path` 指向这些位置；`openlogos verify` 对这些配置的处理不变

#### S44-AC-14 正常：verify 沙箱的写入白名单不变
- **GIVEN** 配置了 `branch_sync.replace_paths` 的项目
- **WHEN** 执行 `openlogos verify`
- **THEN** 沙箱的写入白名单与没有该配置时逐项相同；测试进程写入追加路径仍按既有规则审计

#### S44-AC-15 正常：只读的分支状态
- **WHEN** 执行 `openlogos branch status`
- **THEN** 输出当前分支、主分支及其来源、共同起点、落后与领先的提交数；不修改任何文件、不取锁、不联网

#### S44-AC-16 正常：主分支的确定顺序
- **THEN** 依次取 `--base` 参数、`logos.config.json` 的 `branch_sync.base_branch`、远端的默认分支；三者都没有或解析不到提交时以 `BRANCH_BASE_UNRESOLVED` 拒绝并提示显式指定。命令不拉取远端，主分支是否最新由调用方负责

#### S44-AC-17 正常：机器可读结果
- **THEN** `branch sync` 与 `branch status` 都支持 `--format json`；`branch sync` 的结果给出结果状态、主分支与共同起点、被替换与被删除的文件、登记表的合并情况、剩余冲突清单与被清除的标记，宿主不需要解析人类可读文案即可判断下一步

### 非目标

- 不处理规格文档与代码的冲突，只如实列出。
- 不统一发号：计数器取较大者并提示可能重号，重号的发现与改号不在本场景内。
- 不创建分支与工作目录，不创建合并请求，不推送，不拉取远端。
- 不改变 verify 及其沙箱的行为；不改变验收产物是否入库。
- 不为同步处置清单之外的文件提供任何自动取舍。

### 追溯

- 规范：`spec/branch-sync.md`（配置项契约见 §4.8；`spec/logos.config.schema.json` 的 `branch_sync` 定义随实现交付）；`spec/cli-json-output.md`「`openlogos branch sync|status --format json`」。
- 功能规格：§2.100；交互设计：「S44: 提案分支同步主分支 — 交互规格」；架构：「五十六、提案分支同步：同步处置清单与登记表合并」。
- 场景：`core-S44-branch-sync-generated-files.md`；相关场景 S13（验收产物）、S18（资源索引补录）、S33（基线事务锁与恢复门）、S09（验收与交付标记失效清单）、S16（JSON 输出）。
- 测试：`core-S44-test-cases.md`。

### 分支合入验收条件（branch-integrate）

> 来源：Team 需求池 openlogos #34 第 2 项（提案 branch-integrate，决策 C02～C10）。场景名称在场景总览中改为「分支同步与合入：生成文件与登记表」；本节标题与既有锚点保持不变。规则权威见 `spec/branch-sync.md` §12；JSON 形态见 `spec/cli-json-output.md`「`openlogos branch integrate --format json`」；功能规格 §2.131。

- **触发条件**：团队按版本发布，执行机从主分支拉出版本分支 `release/<版本号>`，按归档时间从早到晚，逐个合入研发勾选的已归档提案分支。
- **用户价值**：
  - 生成文件与登记表的冲突由 CLI 按规则处理；
  - 夹带的提案与未验收的提交在合并前被拒绝；
  - 真正的冲突以结构化结果给出，执行机可以据此把提案退回负责研发。
- **主路径**：在版本分支执行 `openlogos branch integrate <提案分支> --expect-proposal <提案名> --abort-on-conflict --format json`。CLI 先做来源检查，再发起合并、处置生成文件、合并登记表；没有剩余冲突时完成提交，有冲突时中止并列出冲突。

#### S44-AC-18 正常：逐个合入已归档提案分支
- **GIVEN** 版本分支从主分支拉出；提案分支甲、乙都已归档，各自新增了场景并推进了 `scenario_counter.next_id`
- **WHEN** 在版本分支上依次执行 `openlogos branch integrate <甲>`、`openlogos branch integrate <乙>`，各自带上对应的 `--expect-proposal`
- **THEN** 两次结果均为「已合入」，退出码 0；登记表同时含两个提案新增的场景，计数器取较大者；结果列出各自引入的已归档提案；工作区干净。版本分支是来源分支的祖先时为快进，结果的 HEAD 等于来源分支的提交

#### S44-AC-19 正常：生成文件按三方处置
- **GIVEN** 版本分支与提案分支各自重写了共用验收报告与测试结果账本；提案分支另外新增了一份模块验收报告
- **WHEN** 执行 `openlogos branch integrate`
- **THEN** 共用验收报告与测试结果账本取版本分支的内容、不出现冲突标记，并在结果中列为 `kept-target`；新增的模块验收报告照常合入，不被删除

#### S44-AC-20 异常：来源分支不可合入时拒绝
- **GIVEN** 以下任一情形：来源分支有未归档的提案目录；来源分支没有引入任何已归档提案
- **WHEN** 执行 `openlogos branch integrate`
- **THEN** 以 `BRANCH_SOURCE_NOT_INTEGRABLE` 拒绝，原因依次为 `active-proposal`、`no-archived-proposal`；退出码 1；工作区、索引、分支指向与标记都不变

#### S44-AC-21 异常：提案名单不符时拒绝
- **GIVEN** 以下任一情形：
  - 提案 A 被移出版本后，用历史中夹带了 A 的提案分支 B 合入，名单只给 B；
  - 名单给出原提案 B 与修正提案 R，来源分支没有 R 的归档、版本分支也没有
- **WHEN** 执行 `openlogos branch integrate`
- **THEN** 前者以原因 `unexpected-proposal` 拒绝并列出 A；后者以 `missing-expected-proposal` 拒绝并列出 R；退出码 1，零改动。版本分支已含 B、来源分支只新引入 R 时照常合入；版本分支已包含来源分支时，名单中的提案都已在版本分支归档才返回「已是最新」，否则以 `missing-expected-proposal` 拒绝

#### S44-AC-22 异常：归档之后的未验收改动被拒绝
- **GIVEN** 以下任一情形：提案归档之后，又同步了版本分支、解决冲突并提交；或返修了业务代码后，只改了旧归档文档中的文字
- **WHEN** 执行 `openlogos branch integrate`
- **THEN** 以原因 `unverified-tail` 拒绝，结果给出归档点与之后有差异的路径；退出码 1，零改动。按返修流程新建修正提案、验收、归档并提交后，同一分支被受理

#### S44-AC-23 正常：冲突时保留现场或中止
- **GIVEN** 版本分支与提案分支改了同一份规格文档的同一处；版本分支上有未归档提案，带未被 git 跟踪的验收标记
- **WHEN** 分别不带与带 `--abort-on-conflict` 执行 `openlogos branch integrate`
- **THEN** 两次结果都为「仍有冲突」，退出码 2，冲突以路径、类别与原因列出。不带时保留合并现场，标记被清除；带时合并已中止，`aborted` 为 true，HEAD 与索引回到合入前，标记逐字节不变

#### S44-AC-24 正常：机器可读结果
- **THEN** `branch integrate` 支持 `--format json`。结果给出结果状态、是否中止、来源与目标、共同起点、引入的已归档提案、被处置的生成文件、登记表的合并情况、剩余冲突与被清除的标记。执行机不需要解析人类可读文案，即可决定继续组装还是退回提案

#### S44-AC-25 正常：既有命令不变
- **THEN** `branch sync` 与 `branch status` 的行为、JSON 输出与退出码不变；前置条件、模块事务锁、未入库文件占用与中途失败回退在 `branch integrate` 中按同样的错误码执行

#### S44-AC-26 正常：返修流程与合回主分支的约定
- **THEN** `spec/branch-sync.md` §12 写明两项约定：
  - 退回后的返修：修正提案 → 用 `branch sync --base release/<版本号>` 同步并解决冲突 → 提案级验收 → 归档、提交、推送 → 报告修正提案名。
  - 版本分支合回主分支：只把主分支快进到已部署且生产冒烟通过的提交，并在打标签前核对 HEAD。

  CLI 不提供合回主分支的命令。

#### S44-AC-27 正常：进入本机全局安装态
- **WHEN** 本提案部署到本机 test 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.51`，与部署回执、源码候选版本一致；全局 CLI 在一次性仓库中完成一次合入、一次冲突中止与一次来源检查拒绝

#### 追溯（branch-integrate）
- 规范：`spec/branch-sync.md` §12；`spec/cli-json-output.md`「`openlogos branch integrate --format json`」。
- 功能规格：§2.131。场景：`core-S44-branch-sync-generated-files.md`「把分支合入当前分支（branch-integrate）」。
- 测试：`core-S44-test-cases.md`「五、分支合入测试（branch-integrate）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.51 分支合入安装态 smoke（SMOKE-core-466～467）」。

## S45: 企业知识沉淀与场景引用

> 来源变更：enterprise-knowledge-base（决策 C01～C06；proposal-r1 F1～F5、r2 F1/F4、r3 F4 处置）；knowledge-direct-intake（决策 C01～C06；proposal-r1 F1～F5、r2 F2/F3、r3 F3 处置）。规则的权威定义见功能规格 §2.102（条目、引用与提案通道）与 §2.103（直接录入、强拦截与检索辅助）；目录约定见 `spec/directory-convention.md`「logos/resources/knowledge/」；change-lint JSON 见 `spec/cli-json-output.md` §3.15，`openlogos knowledge` 命令组 JSON 见同文件「`openlogos knowledge` 命令组」。

### 场景定义

- **触发条件**：企业内部有既定的业务规则（如「单笔退款超过 5000 元需财务二审」）、术语（如「结算日」的定义）、外部系统约束（如「客户编号由主数据系统统一下发」）或合规要求，它们不是本次需求，却决定场景的主路径与异常分支；用户把这些资料交给 AI，希望 AI 在写需求、做产品设计、建场景与写测试时一并考虑。
- **用户价值**：企业规则从「只活在某次对话或某份需求的一句话里」变成有编号、可引用、可校验的规格资源；只录入资料不需要立案，一条命令即可生效，录入有错时整批拒绝、一个字节不写；AI 设计时按场景检索并遵守，写明依据；条目增多后可按标签与总索引筛选、按规则反查引用它的场景；需求与规则冲突时由用户裁决而不是被 AI 静默取舍；规则引用写错、编号冲突或退役规则被改写时被拦下。
- **优先级**：P1
- **主路径（直接录入，默认）**：用户提供企业资料 → AI 在项目根之外的一次性临时目录写入候选条目、需要新增的标签与原文 → `openlogos knowledge apply` 在落盘前对「已接受内容 + 本批候选」做完整校验 → 通过则条目、原文、`TAGS.md` 与 `INDEX.md` 同批写入，不通过则零写入并逐条报出原因 → 设计时 `openlogos knowledge list` 按模块与标签筛选，场景文档「适用业务约束」章节按 `KXX` / `KXX-Rn` 引用并写明作用位置 → 需求与规则冲突时作为待决问题交用户裁决 → change-lint 校验本提案的引用。
- **提案通道（需求与知识一起改）**：知识修订必须与场景修改同批生效时，仍可在提案中产出 `deltas/knowledge/<module>-KXX-<slug>.md`（编号在编写 delta 时预定；原文在 `reference/` 不豁免的项目中经只含 `sources/` 的 `knowledge apply` 写入），由 change-lint 校验引用、重号、禁止删除、退役 ID 冻结与标签判据，`openlogos merge` 把知识条目与场景、索引登记、完成标记一次原子落盘。

### 验收条件

#### S45-AC-01 正常：知识条目的结构与编号
- **GIVEN** 用户提供一份退款审批制度
- **WHEN** AI 按条目模板提炼
- **THEN** 产出 `logos/resources/knowledge/<module>-KXX-<slug>.md` 形态的条目：首节「元数据」用 YAML 给出 `type`（rule / term / external-system / compliance / process）、`scope`（global / module）、`module`、`tags`、`status`（active / deprecated）与 `source`（原文仓库相对路径与版本）；`type=rule` 的条目以表格列出规则，每行首列为规则 ID `KXX-Rn`，每条规则可判定；KXX 取有效知识视图中最大 KXX（含 deprecated）+ 1（视图为空时为 K01），规则取本条目最大 Rn + 1；本提案新增或修改的条目缺 H1 中的 KXX、缺元数据或必填字段（含 `tags`，以及 `source` 的仓库相对 `path` 与 `version`，`path` 须指向 `logos/resources/reference/knowledge/` 内现存的原文文件）、`type=rule` 而无规则行、或规则表任一行首列不是本条目的 `KXX-Rn` 时，change-lint violation `knowledge_entry_invalid`，结构无效的条目不能作为引用目标

#### S45-AC-02 正常：原始资料同仓存放
- **THEN** 原始资料存入 `logos/resources/reference/knowledge/`，条目 `source` 以仓库相对路径指向原文并注明版本；AI 写入原文时提示「原文将随仓库 push 扩散，push 前请确认可公开范围」。写入方式二选一：项目保留 `reference/` 豁免时可直接写入（目录不存在时由 AI 创建，首次录入同样适用，不因「尚无知识」被跳过）；或放进 `openlogos knowledge apply` 候选目录的 `sources/` 下，由 apply 校验通过后复制（显式 `guard.exempt` 不含 `reference/` 的项目只能用此方式）

#### S45-AC-03 正常：场景按条目或规则引用
- **GIVEN** 有效知识视图中存在规则条目 K03（含 K03-R1）与无规则列表的术语条目 K05
- **WHEN** 设计退款场景
- **THEN** 场景文档的「适用业务约束」章节可用 `K03-R1` 引用单条规则、用 `K05` 引用整个条目，并写明作用于时序图的哪一步或哪个异常分支；两种引用走同一校验入口

#### S45-AC-04 正常：同一提案新录入的知识可被同批场景引用
- **GIVEN** 新规则只存在于本提案的 `deltas/knowledge/`，尚未合并
- **THEN** Skill 设计时加载与 change-lint 引用解析都基于有效知识视图（按合并阶段计算：未合并时叠加本提案 delta，已合并后直接读落盘文档、不重放，待应用修正时以合并基线计算），同批新场景引用该规则时校验通过，merge 准入不被阻断

#### S45-AC-05 正常：Skill 设计时加载并写明依据
- **THEN** prd-writer、product-designer、scenario-architect、change-writer、test-writer 在产出前按模块、`scope` 与 `tags` 读取条目元数据筛选相关条目（`scope=global` 的条目对任意模块生效），在产出中写明依据了哪些 `KXX` / `KXX-Rn`；test-writer 可从被引用的规则派生 UT / ST 用例并标注知识来源

#### S45-AC-06 正常：冲突作为待决问题交用户裁决
- **GIVEN** 需求或设计与某条规则冲突
- **THEN** AI 不硬阻断、不静默取舍：change-writer 写入 `clarification@1` 未决队列，其余 Skill 在产出中列出冲突并停下询问；用户裁决「本次例外」时在场景引用处记录例外理由；不新增门禁

#### S45-AC-07 异常：引用不存在或已废弃
- **THEN** 场景引用的 `KXX` / `KXX-Rn` 在有效知识视图中不存在 → change-lint violation `knowledge_reference_unknown`，诊断给出场景文件与行；引用 `deprecated` 的条目或规则 → warning `knowledge_reference_deprecated`（不改退出码）

#### S45-AC-08 异常：编号重复
- **GIVEN** 两个分支各自新增 `core-K01-refund.md` 与 `core-K01-customer-id.md`，或同一条目内两行都是 `K01-R1`
- **THEN** change-lint violation `knowledge_id_duplicate`（`path` 为本提案涉及的来源，`message` 列出两个来源路径），该 ID 的任何引用都拒绝解析；修复方式是在合并前把本提案的条目显式重编号并同步改写本提案内的引用

#### S45-AC-09 异常：已合并的条目与规则只能退役不能删除
- **THEN** 针对已合并条目的 `REMOVED` / `REMOVED-ITEMS`，或改变已合并条目文件名中的 KXX → violation `knowledge_removal_forbidden`；退役以把条目或规则标为 `deprecated` 表达，ID 原样保留并继续占号，永不重新分配；本提案自己新增、尚未合并的条目可在合并前自由删除或重编号

#### S45-AC-10 异常：退役 ID 冻结
- **GIVEN** `K01-R2` 已合并且为 `deprecated`
- **WHEN** 某提案用 `MODIFIED` 保留文件名、ID 与结构位置，把它改回 `active` 或改写其「规则」「例外」列；或改写已退役条目（含无规则表的术语条目）的标题、元数据、规则行或「说明」中的定义
- **THEN** change-lint violation `knowledge_retired_id_mutated`，诊断给出 ID、已生效版本路径与 delta 路径；比较对象是当前已生效版本，撤回首次合并已生效的退役同样被拦；仍为 `active` 的规则允许 `MODIFIED` 作为同一规则的修订

#### S45-AC-11 边界：跨分支引用不错绑
- **GIVEN** 分支 A 把最高号 K01（退款规则）改为 `deprecated`，分支 B 基于旧版本新增引用 K01 的退款场景
- **THEN** 合并后 K01 仍是原退款条目，B 的引用解析到原条目并告警 deprecated；A 新增的客户编号规则只能取 K02

#### S45-AC-12 边界：提案通道的原子合并与场景登记
- **THEN** 经提案通道（`deltas/knowledge/`）录入的知识条目，经现行 `openlogos merge` 与场景、`resource_index` 登记、`SPEC_MERGED` 同批原子落盘，不新增落盘事务；新场景 S45 在规格合并提交时登记进 `logos-project.yaml` 的 `scenarios[]`（module `core`、feature `F04`），`scenario_counter.next_id` 推进到 46。不经提案的直接录入走 `openlogos knowledge apply`（S45-AC-14），两条通道并存（来源变更 knowledge-direct-intake 修订：原「不新增 `openlogos knowledge` 命令」由决策 C04 推翻）

#### S45-AC-13 边界：零回归
- **THEN** 没有 `logos/resources/knowledge/` 目录、场景不写「适用业务约束」章节的项目，各命令输出与 Skill 行为与升级前一致

#### S45-AC-14 正常：无提案直接录入（knowledge-direct-intake）
- **GIVEN** launched 项目没有活跃提案，用户只提供一份退款制度、没有提出需求变更
- **WHEN** AI 把候选条目（完整条目文件）、需要新增的标签（完整 `TAGS.md`）与原文（`sources/` 下）写到项目根之外的一次性临时目录，运行 `openlogos knowledge apply <候选目录>`
- **THEN** 不需要立案、不需要修改 `guard.exempt`：apply 校验通过后把原文复制到 `logos/resources/reference/knowledge/`、条目写入 `logos/resources/knowledge/`，并同批写入 `TAGS.md` 与重新生成的 `INDEX.md`；新条目立即对后续设计加载与场景引用生效。显式配置 `guard.exempt: []` 的项目结论相同（候选位于项目根之外，不受 guard 管辖）；initial 项目同样可用

#### S45-AC-15 正常：录入批次整体校验，不通过零写入（强拦截）
- **GIVEN** 候选批次中任一条目结构无效、编号重复、删除或改写了已退役内容、使用了标签表之外的标签，或会让某个场景引用变得无法解析
- **THEN** apply 拒绝整个批次，知识目录、原文目录、`TAGS.md` 与 `INDEX.md` 一个字节都不写，逐条输出原因（沿用 S45 的 `knowledge_entry_invalid`、`knowledge_id_duplicate`、`knowledge_removal_forbidden`、`knowledge_retired_id_mutated`、`knowledge_reference_unknown`，以及新增的 `knowledge_tag_unknown` 等），退出码 1；拦截发生在写入之前，任何宿主上的结论相同，不依赖宿主的写后回滚能力。候选条目与未合并活跃提案的知识 delta 同名、或占用了该提案已使用的 KXX / `KXX-Rn` 时同样整批拒绝（`knowledge_apply_conflict`）。录入、索引刷新与恢复在项目级排他锁内进行：另一个录入正在提交时，后来者等待，仍忙则报 `knowledge_apply_busy` 且不触碰前者的事务；校验通过后的写入以事务提交：写入中途失败整批回滚并如实报告回滚是否成功；进程中断后由下一次录入（或 `knowledge apply --recover`）整批回滚，回滚完成前各读取命令与 change-lint 报 `knowledge_apply_incomplete`，不把半写入状态当作已接受内容；各读取命令与 change-lint 在同一把锁内取得知识快照，一次读取要么完全看到某次录入之前的内容、要么完全看到之后的内容，取不到锁时要求稍后重试

#### S45-AC-16 正常：退役与删除以本次写入前的已接受内容为基准
- **GIVEN** `K03-R1` 在 git 上一次提交中为 `active`；第一次 apply 把它改为 `deprecated` 并成功；两次 apply 之间没有提交
- **WHEN** 第二次 apply 把 `K03-R1` 改回 `active` 或改写其正文
- **THEN** 第二次 apply 以 `knowledge_retired_id_mutated` 拒绝且零写入，磁盘上保留第一次生效的退役内容；禁止删除与退役冻结的比较对象始终是本次 apply 前 `logos/resources/knowledge/` 中已接受的内容，而不是 git HEAD

#### S45-AC-17 正常：标签表与别名
- **THEN** `logos/resources/knowledge/TAGS.md` 维护标签、别名与说明，由 AI 起草与日常补充、人类负责人把关；条目的每个标签必须等于表中某个标签或其别名，或在同一批次的 `TAGS.md` 中加入；仍被条目使用的标签不能从表中移除；疑似同义标签（规范化后相同）只给 warning `knowledge_tag_synonym`，不自动合并

#### S45-AC-18 边界：标签表三态与启用
- **THEN** 标签表状态由 apply、`knowledge check`、`knowledge list`、`knowledge index` 与 change-lint L10 共用同一判据：①「从未启用」——`TAGS.md`、启用标记 `logos/resources/knowledge/.tags-enabled` 与 git HEAD 中的 `TAGS.md` 都不存在，沿用 S45 原有效性判定，升级前的合法条目照常可被新场景引用；②「已启用」——`TAGS.md` 存在，一律套用标签判据；③「已启用但词表丢失」——`TAGS.md` 不存在而启用标记或 HEAD 中的 `TAGS.md` 仍在，apply 与 `knowledge index` 拒绝、`knowledge check` 报 error、L10 拒绝本提案对知识的引用，直到恢复。恢复只有两种：`apply --init-tags` 由现存条目（含只存在于活跃提案知识 delta 中的条目）生成词表；或提交完整 `TAGS.md`，它必须覆盖这些条目中全部结构有效条目的标签，并让词表丢失前可解析的引用——包括活跃提案场景对其知识 delta 的引用——重新有效，否则整批拒绝、零写入。首次 apply（或 `apply --init-tags`）从当前全部有效条目与本批候选的标签生成初始 `TAGS.md` 并写入启用标记，启用那一刻没有任何既有条目失效；刷新派生索引不能把状态变回「从未启用」

#### S45-AC-19 正常：总索引同批生成，过期只提示
- **THEN** `logos/resources/knowledge/INDEX.md` 是落盘条目的派生视图（编号、标题、type、scope、module、tags、status、规则数、文件），由 apply 与条目同批生成，也可用 `openlogos knowledge index` 单独刷新；合规新增条目不会因为旧索引落后一版而被拒；人工改动导致索引过期时，`knowledge check` 只给 warning `knowledge_index_stale` 并提示刷新，不作为任何写入的拦截条件

#### S45-AC-20 正常：设计时按有效元数据筛选（knowledge list）
- **GIVEN** ① 退款规则 K12 只存在于本提案的 `deltas/knowledge/`，`INDEX.md` 中没有；② 本提案的知识 delta 把已落盘条目 K04 的 `scope` 或 `tags` 改为首次命中当前模块
- **THEN** `openlogos knowledge list` 输出落盘条目叠加活跃提案知识 delta（按 S45 有效知识视图的阶段规则）后的有效元数据，两种情况下 K12 与 K04 都在按模块 / 标签筛选的结果中；Skill 设计时用它筛选，再用 `openlogos knowledge show <KXX>` 读取同一视图中的合成后全文——K04 的 delta 只修改了「元数据」时，`show` 仍给出 K04 原有的全部规则；`INDEX.md` 只供人阅读与无提案时的快速查阅

#### S45-AC-21 正常：反查引用（knowledge refs）
- **THEN** `openlogos knowledge refs K03` 列出引用 `K03` 或其任一规则的场景，`openlogos knowledge refs K03-R1` 列出引用该规则的场景；每条结果含场景文件、行号、作用位置、例外与引用级别（条目级 / 规则级）；结果实时扫描有效场景视图计算，不持久化反向索引

#### S45-AC-22 正常：全库诊断（knowledge check）
- **THEN** `openlogos knowledge check` 只读地检查全部落盘条目与全部场景：结构有效性、重号、标签判据与标签表格式、标签表三态、全部场景中的悬空引用（error）与对退役内容的引用（warning）、索引过期与疑似同义标签（warning）；git 项目另以 HEAD 为辅助基准报出人工编辑造成的删除与退役改写，非 git 项目跳过并注明；有 error 时退出码 1。它不拦截与本次无关的提案

#### S45-AC-23 异常：用文件工具直接改知识目录
- **GIVEN** launched 项目没有活跃提案
- **WHEN** AI 用 Edit / Write 等文件工具或 shell 重定向直接写 `logos/resources/knowledge/`
- **THEN** 知识目录保持受保护，guard 照常拦截并提示改用 `openlogos knowledge apply`；`knowledge apply` / `knowledge index` 作为独立的 openlogos 调用写入知识目录，不被事后检查报告为越界

#### S45-AC-24 异常：人工编辑留下的问题在引用处被拦截
- **GIVEN** 标签表已启用，有人在编辑器里把结构完整的 K03 的标签改成表外标签（或已启用后删掉了 `TAGS.md`，即使随后刷新了索引）
- **WHEN** 一个场景提案首次引用 `K03`
- **THEN** change-lint L10 拒绝该引用（表外标签：`knowledge_reference_unknown`，注明「目标条目标签不在标签表」；词表丢失：`knowledge_tags_missing`），merge 准入拒绝；L10 只检查本提案触及的知识与场景，全库问题由 `knowledge check` 报告

#### S45-AC-25 边界：状态提示、提案骨架与零回归
- **THEN** `openlogos status` / `openlogos next` 的文本输出在知识检查有 error、标签表处于「已启用但词表丢失」或索引过期时追加一行提示与 `openlogos knowledge check` 指引，JSON 输出不变；`openlogos change <slug>` 生成的提案骨架包含 `deltas/knowledge/`；没有知识条目且从未启用标签表的项目，change-lint、merge、status、next 与各 Skill 的行为与升级前一致

### 非目标

- 不做语义检索 / 向量库，不接入外部知识源（Confluence、MCP 等）。
- 不持久化规则 → 场景的反向索引（`knowledge refs` 实时计算）；不做 `openlogos impact` 按规则反查。
- 不提供 knowledge-curator 自动提炼 Skill（由现有 Skill 按条目模板提炼）。
- 不支持物理删除已合并或已录入的知识条目与规则；不做保密分级与加密存储。
- 不自动合并同义标签；不提供 git pre-commit 钩子。
- 不把知识目录加入 guard 豁免，不支持用文件工具直接写知识目录。
- 不修正 S41～S44 的场景登记补录与 `decision_counter` 漂移。

### 追溯

- 功能规格：§2.102、§2.103；架构：「五十七、企业知识资源：类别注册、有效知识视图与引用校验」（含 57.6）。
- 场景：`core-S45-enterprise-knowledge.md`；相关场景 S09（变更提案与原子合并）、S11（状态）、S05（下一步）、S18（资源索引补录）、S35（change-lint）、S37（条目守恒门）。
- 规范：`spec/directory-convention.md`、`spec/change-management.md`、`spec/cli-json-output.md` §3.15 与「`openlogos knowledge` 命令组」、`spec/pretooluse-guard.md`「企业知识目录的免立案录入」。
- 测试：`core-S45-test-cases.md`；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.17 企业知识安装态 smoke（SMOKE-core-318～320）」与「OpenLogos 0.16.18 企业知识直接录入安装态 smoke（SMOKE-core-321～323）」。

## S13/S19 验收历史留存与追溯要求

> 来源变更：verification-history（决策 C01、C02、C03、C04；proposal-r1 F1～F5、proposal-r2 F1/F2/F4、proposal-r3 F2 处置）。判据的权威定义见功能规格 §2.104、`spec/test-results.md`「验收历史留存（verification-history）」、`spec/directory-convention.md`「验收历史目录（verification-history）」、`spec/cli-json-output.md`「`openlogos history` 命令组与 verify / smoke 的 history 字段（verification-history）」。

### 场景定义

- **触发条件**：用户想追溯某个提案验收时跑了多少用例、哪些失败过、第几轮才通过，或上一次 smoke 失败在哪条用例。现状下 `openlogos verify` 每次运行都清空 `test-results.jsonl`、整篇重写 `acceptance-report.md`，`openlogos smoke` 每次清空 `smoke-results.jsonl`、重写 `smoke-report.md`；提案目录的 `VERIFY_PASS` / `SMOKE_PASS` 是空文件、失败标记在通过后被删除；部署账本只有带环境的 smoke 摘要，没有任何 verify 记录；`acceptance-report.md` 只在流程提交时留下最后一版。
- **用户价值**：每一次进入执行的 verify / smoke 都留下不会被覆盖的历史；跨提案可查结构化结论与失败用例，提案内可查每次运行的完整结果与报告，归档后仍可定位。
- **优先级**：P1
- **主路径**：verify / smoke 在同一次调用的最终门禁收尾处（或进入执行后的早退处）写一条历史：①中央轻量索引 `logos/resources/verify/history/<run_id>.json`，只含结构化字段、覆盖所有运行、随 git 共享；②有活跃提案时，提案文件夹 `logos/changes/<slug>/verify-runs/<run_id>/` 存本次完整结果与报告快照，随 `openlogos archive` 保留；③`verify.history.raw_in_proposal` 设为 `false` 时，报告快照与自由文本字段改存本机 `logos/.openlogos-runtime/verify-runs/<run_id>/`。`openlogos history list` / `openlogos history show <run_id>` 查询历史。

### 验收条件

#### 正常：连续两次 verify 后两轮都可追溯
- **GIVEN** 活跃提案，第一次 verify 有 2 条用例失败（Gate FAIL），修复后第二次 verify 全部通过（Gate PASS）
- **WHEN** 执行 `openlogos history list --slug <slug>` 与 `openlogos history show <第一次的 run_id>`
- **THEN** 列表按时间倒序给出两条记录：较新的 PASS 在前、较早的 FAIL 在后；以第一次 verify 输出的 run_id 查看，详情给出失败用例 ID、各项计数、verify 模式与提交号，并能读到该次的完整结果与报告快照；`acceptance-report.md` 与 `test-results.jsonl` 照旧只反映最近一次运行

#### 正常：smoke 同样留存
- **GIVEN** 活跃提案已部署到 test
- **WHEN** 连续两次执行 `openlogos smoke --env test`
- **THEN** 历史中有两条 smoke 记录，各含目标环境、deploy_id、结论与失败用例 ID；`openlogos history list --kind smoke` 只列出 smoke 记录；`smoke-report.md` 与 `smoke-results.jsonl` 的路径与格式不变

#### 正常：没有活跃提案时只留轻量索引
- **GIVEN** 项目处于初始开发阶段或两次提案之间，没有活跃提案
- **WHEN** 执行一次 verify
- **THEN** 中央索引新增一条记录（`proposal` 为 null），不写任何提案文件夹；`history show` 给出结构化详情并注明本次没有完整记录

#### 正常：归档后仍可定位
- **GIVEN** 提案已执行过两次 verify，随后执行 `openlogos archive`，之后又新建了同名提案并运行一次 verify
- **WHEN** 对归档前的 run_id 执行 `history show`
- **THEN** 详情从归档目录 `logos/changes/archive/<日期>-<slug>/verify-runs/<run_id>/` 读到该次的完整记录；同名新提案的运行不会被当作旧记录；历史文件不被改写

#### 异常：历史与最终结论一致
- **GIVEN** 用例全部通过，但 smoke 覆盖预检发现本提案新增的 smoke 用例缺 runner，把 verify 门禁改判为 FAIL；或 smoke 用例全部通过、没有环境登记表，但沙箱回收校验失败把 smoke 门禁改判为 FAIL
- **WHEN** 查看命令结果、共用报告与该次历史
- **THEN** 三者结论都是 FAIL；共用 `acceptance-report.md` / `smoke-report.md` 都在最终门禁之后由同一份最终数据渲染一次写出，报告快照使用同一份字节、不从可被另一次运行覆盖的共用路径回读

#### 异常：进入执行后的早退也留存
- **GIVEN** verify 进入执行后以既有错误退出（未配置预跑且结果文件不存在 `NO_TEST_RESULTS`、缺少可验收用例定义 `NO_TEST_CASES`）；或 smoke 进入执行后以既有错误退出（结果文件不存在且本提案没有变更 smoke 用例 `NO_SMOKE_RESULTS`、没有 smoke 用例规格 `NO_SMOKE_CASES`）
- **WHEN** 查看历史与命令的错误输出
- **THEN** 有该次的记录，`outcome` 为 `aborted`，带原有错误码与已取得的计数，报告字段缺省；命令照旧以既有错误信封、错误码与退出码退出，并在 `error.details.history` 给出历史文件路径。结果文件存在但为空（如 smoke 命令未写任何行）不属于早退，照常判定并记 `completed`。命令用法错误、`logos.config.json` 缺失等进入执行前的拒绝不留历史

#### 异常：结果来源与并发
- **GIVEN** ① 没有配置预跑命令，两次 verify 读取同一份预先生成的结果文件；② 一次 verify 正在运行，另一个 verify 或 smoke 的有效结果路径（含 verify 的 regression / incremental 阶段路径）与它有交集
- **WHEN** 执行命令并查看历史
- **THEN** ① 两条记录的结果来源都是 `reused`（只读取既有结果），不冒充重新执行；② 后到的命令以明确错误码拒绝，不清空、不改写任何结果文件，只读取既有结果的运行同样参加冲突判定

#### 异常：Git 可见范围
- **GIVEN** 一条失败用例的断言错误与 smoke runner 的 detail 中含敏感占位值
- **WHEN** 检查中央索引、提案文件夹完整记录与本机原文目录
- **THEN** 中央索引不含该值（只含结构化字段）；默认情况下提案文件夹的完整结果与报告快照含该值；`verify.history.raw_in_proposal` 设为 `false` 时，提案文件夹只留去掉自由文本的逐用例结构化结果，该值只出现在本机 `logos/.openlogos-runtime/verify-runs/<run_id>/`

#### 边界：入库责任、写入失败与零回归
- **THEN** CLI 只写文件、不执行 git 操作，verify / smoke 的输出给出本次写入的历史文件路径；历史路径被忽略规则命中时文件照常写入，由流程提交或用户以 `git add -f` 纳入；两个分支各自验收后合并不冲突（按运行各写一个文件）；历史写入失败只给出诊断，不改变门禁结论与退出码；损坏的历史文件在查询时被跳过并提示；`VERIFY_PASS` / `VERIFY_FAIL` / `SMOKE_PASS` / `SMOKE_FAIL` 标记、流程判断、部署账本结构不变；提案文件夹的运行记录目录不影响 change-lint、merge 与计划指纹；本版本之前的运行不回填

### 非目标

- 不保存没有活跃提案时的完整逐用例结果（只留轻量索引）。
- 不对自由文本做内容级脱敏；由 `verify.history.raw_in_proposal` 控制是否随提案保存原文。
- 不做跨运行对比报告、趋势统计或网页展示；不回填历史；不改部署账本结构；CLI 不提交、不暂存任何文件。

### 追溯

- 功能规格：§2.104；架构：「五十八、验收历史留存与查询」。
- 场景：`core-S13-verify-results.md`「验收历史留存与查询时序（verification-history）」、`core-S19-smoke-gate.md`「smoke 验收历史留存（verification-history）」。
- 规范：`spec/test-results.md`、`spec/directory-convention.md`、`spec/cli-json-output.md`、`spec/logos.config.schema.json`（`verify.history.raw_in_proposal`）。
- 测试：`core-S13-test-cases.md`「S13 验收历史留存与查询测试（verification-history）」、`core-S19-test-cases.md`「S19 smoke 验收历史留存测试（verification-history）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.20 验收历史安装态 smoke（SMOKE-core-326～327）」。

## Windows Git Bash 前提与 PowerShell 宿主需求

> 来源变更：fix-claude-hook-windows-powershell-fallback（决策 C01～C06；评审 proposal-r1 F1～F5 处置）。规则权威见功能规格 §2.105、架构 52.5 第 5、7 条、`spec/pretooluse-guard.md`「hook 注册形态（规范性）」。

### 用户价值

Claude Code 2.1.120 起 Git for Windows 改为可选：找不到 Git Bash 时，hook 改由 PowerShell 执行。没有 Git Bash 的 Windows 机器（便携版 git、scoop、Codex 等工具自带的 MinGit）上，OpenLogos 的 bash 脚本型写入门禁无法运行，宿主按失败阻断全部写入（fail-closed）；用户却只看到 `ParserError`，Stop / PostToolUse 每次会话还报 `MODULE_NOT_FOUND`，分不清问题出在哪里。（来源：RunLogos 2026-11-23 Windows 实机 bug report，2026-11-26 同机实测核实；实机 git 为 Codex 自带的 MinGit，不带 bash。）

本需求让用户在 `init` / `sync` 时就得到明确的原因与出路，消除与原因无关的报错，并且不削弱 bash 宿主上既有的门禁。另修复一个与平台无关的缺陷：从项目子目录开的会话收不到 SessionStart 阶段注入。

### Git Bash 前提要求（用户决定 C04）

1. Windows 上以 Git Bash 为 OpenLogos 写入门禁的运行前提。没有 Git Bash 时保持 fail-closed（由宿主阻断写入），不追求不装 Git Bash 也能工作。
2. Windows 上 `init` / `adopt` / `sync` 检查 Claude Code 能否找到 Git Bash；找不到时输出一条警告，不阻断命令。警告须说明：OpenLogos 写入门禁依赖 Git Bash，当前 Claude Code 会阻断全部写入；出路为运行 `winget install --id Git.Git -e` 或从 https://git-scm.com/download/win 安装 Git for Windows，已装在别处时设置 `CLAUDE_CODE_GIT_BASH_PATH`，完成后开新会话。已定位到 git、但其安装根下没有 `bin\bash.exe` 时，写明该安装根，并提示它可能是 MinGit 类精简发行版。
3. 非 Windows，或能找到 Git Bash 时，不输出该警告。

### 门禁入口要求

1. PreToolUse 注册命令不经 node 中转：bash 宿主上 PATH 中没有 node 时，guard-check 照常以 Python 回退解析输入并裁决；node 与 Python 都没有时 fail-closed（exit 2）。
2. PowerShell 宿主上，PreToolUse 注册命令的退出码不得为 0。

### 托管识别要求

1. 只有位于托管分组、且 hook 对象与封闭表某一行完全相同的条目，才算 OpenLogos 托管条目。shell 字符串形式逐字比较 command；command/args 形式逐个比较 command 与 args 元素。
2. 封闭表之外的条目一律视为用户条目，字节与相对顺序不变。用户命令恰好引用托管脚本路径（如 `node audit.cjs "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-check"`），属于用户条目。RunLogos 注册的 SessionStart launcher `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"` 例外（fix-hook-skill-vitest-e2big）：项目中 `<项目根>/.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是存在的普通文件时，它是与 OpenLogos 现行行等价的托管入口（宿主等价行），原样保留，不改写为现行行；同一事件中的其余托管条目收敛掉，不再追加标准分组。launcher 文件不存在时（例如没有 RunLogos 的克隆），它仍是用户条目，标准分组照常追加或保留。
3. 某事件的托管分组中没有托管条目时，追加标准分组；每个托管事件最终各有且只有一条托管条目。
4. 迁移不得改变用户条目的触发范围：托管条目与用户条目同组且 matcher 需要校正时，原分组保留原 matcher 与用户条目，只把托管条目移入标准分组。
5. 迁移以最小文本编辑写回 settings.json，托管片段之外的字节（含用户条目的转义写法与格式）不变，不得整文件重新序列化。同一次 init / sync 中的回复语言设置合并同样以最小文本编辑写回，只插入或替换 `language` 片段；命令结束时，文件只在托管 hook 片段与 `language` 片段上与原文不同。

### SessionStart 项目根收敛要求

openlogos-phase 在读取 `logos/logos.config.json` 之前收敛工作目录：`CLAUDE_PROJECT_DIR` 在场且可进入时切到该目录；在场但无法进入时输出一条说明并 exit 0（SessionStart 不阻断会话）；变量缺失时维持按 cwd 判定的既有行为。

### 场景验收条件

#### S01 初始化

- init 后三条事后检查命令为 `${CLAUDE_PROJECT_DIR}` 形态，PreToolUse / SessionStart 命令不变；用户分组中引用托管脚本路径的命令与 RunLogos 的 launcher 条目原样保留，标准分组存在且唯一；重复 init 零变化。
- Git Bash 前提警告只写 stderr，init 的 stdout 与退出码保持既有语义。
- Windows 上找不到 Git Bash 时，init 输出含 winget 命令的前提警告，命令照常完成。

#### S08 同步 AI 工具资产

- 存量项目中 `"$CLAUDE_PROJECT_DIR"` 形态与已知 exec 写法的事后检查托管条目，各迁移为唯一一条现行形态；首次迁移前后用户条目的原始文本逐字节相同；重复 sync 零 diff。
- 托管条目与用户条目同组时，迁移后用户条目对各工具的触发范围不变。
- Windows 上找不到 Git Bash 时，sync 输出前提警告。

#### S09 变更生命周期

- bash 宿主上，从 sync 生成的 PreToolUse 命令在 PATH 无 node、有 Python 时：launched 无提案的写入被阻断，提案范围内放行；node 与 Python 都没有时 fail-closed。
- PowerShell 下，sync 生成的事后检查命令能运行、不报 `MODULE_NOT_FOUND`；PreToolUse 命令退出码不为 0。
- 会话 cwd 为项目子目录时，SessionStart 输出含该项目名称与活跃提案的阶段上下文，与项目根 cwd 下一致。

### 非目标

- 不引入 node 启动器、不自动探测 bash；不把 guard-check 改写为纯 node；不改 guard-check 与 guard-post-check.cjs 的判定逻辑。
- 不改 PreToolUse / SessionStart 注册命令与插件 `plugin/hooks/hooks.json`；不加 `onFailure` 字段。
- 不改 restore 建议命令文案、不修事后检查对 `logos/.runtime/` 写盘的误判（另行立案）。
- 不改 Codex、Cursor、ZCode、Qoder、WorkBuddy 等其它宿主的 hook 形态，不改 RunLogos 的 `openlogos-phase-launcher.cjs`。
- 不部署、不发布 npm 包；公开发布另行立案。

## verify 自足与用例分类需求（verify-self-sufficient-cases）

> 来源变更：verify-self-sufficient-cases（Team 需求池 openlogos #2；决策 C01、C02、C03；评审 proposal-r1 F1～F5、proposal-r2 F3/F5 处置）。规则权威见功能规格 §2.106、`spec/test-results.md`「需要人参与的用例（`[manual]`）」「verify 环境要求声明、对账与预检」「verify 跳过分类」、`spec/agents-md.md`「变更管理例外文件清单与保护范围配置」。配套需求：RunLogos #35（driver 识别本节诊断码后停机展示，不进入修复循环）；后续需求：openlogos #3（发布前冒烟验收中的人工验收与 SMOKE 人工标记）。

### 场景定义

- **触发条件**：下游项目（典型为 markdown6）有大量 UT/ST 在验收沙箱里跑不了——后端要真实 MySQL、发布与钥匙环要实机，只能由人在外面跑好、再以带制品摘要的外部证据索引交回；RunLogos driver 不提供该索引，每次最终验收都要人手拼证据，任何无关改动都会让证据失效。同时，现行规则把 UT/ST 的 `skip` 计为有效通过，自动用例因环境没准备好写一行 skip 就能过门禁；提案里也看不出本次验收要求什么环境、哪些事要人做。
- **用户价值**：verify 通过即等于在干净环境里由机器真跑过，全程不需要人配合；环境缺失时直接说清缺什么，而不是一片 skip 或失败；用户批准方案时就能看到本次验收的环境要求与人工事项。
- **优先级**：P1
- **主路径**：
  1. test-writer 按「是否需要人参与」把 UT/ST 分为两类，需要人参与的标 `[manual]`，其测试代码不进入默认 verify 入口；不需要人参与的用例所需环境，列成 `env:` / `command:` / `check:` 条目。
  2. change-writer 在 proposal「验收标准」段写出这些条目（预期配置差异），merge 后的 `[code]` 任务在活跃提案内把它们写入 `logos/logos.config.json` 的 `verify.requirements`。
  3. `openlogos verify` 执行任何预跑命令前，先对账（验收标准条目都已写入配置），再预检（环境要求全部满足）；任一失败即 FAIL，不启动测试。
  4. 测试结束后，活跃提案新增或修改的 UT/ST 写了非平台 skip 即 FAIL（用例分层错误）；带平台原因的 skip 放行并单独列出；存量用例的非平台 skip 只出警告。

### 分类定义（只对 UT/ST）

- **不需要人参与**：保留预装的机器环境，换一个待验版本（新的提交或制品），移除上一版本的结果与人工证据后，verify 命令仍能自行产生适用于新版本的证据。由机器自动签发、采集或获取的证据可用于自动验收。
- **需要人参与**：执行中任何一步要人动手（看屏幕、点系统弹窗、插设备、在实机上安装签名包、输入验证码），或每个版本都要人重新准备证据（如带制品摘要的外部证据索引）。标记沿用首格 `[manual]` / `[manual/<平台>]`。
- 一次性把机器准备好（安装 Docker、JDK、编译器等）不算人参与，但必须声明为环境要求并可由机器检查。
- SMOKE 的人工标记及其读取、待验与记录规则不在本需求内，由 openlogos #3 交付。

### 验收条件

#### AC-VERIFY-SELF-01：验收标准列出的环境要求必须写入配置
- **GIVEN** 活跃提案「验收标准」的「自动验收环境要求」列出 `command:mysql-cli`，`logos/logos.config.json` 未声明该项
- **WHEN** 执行 `openlogos verify`
- **THEN** 门禁 FAIL，诊断 `acceptance_requirement_undeclared` 点名 `command:mysql-cli`；不执行任何预跑命令

#### AC-VERIFY-SELF-02：环境未就绪时不启动测试
- **GIVEN** `verify.requirements` 声明了环境变量 `DB_URL`、命令 `docker` 与检查 `db-ready`，本机缺 `DB_URL`
- **WHEN** 执行 `openlogos verify`
- **THEN** 门禁 FAIL，诊断 `verify_env_not_ready` 逐项列出缺失项（只写变量名，不写任何变量值）；不执行任何预跑命令；补齐环境后重跑即正常执行

#### AC-VERIFY-SELF-03：此前未声明要求的项目新增依赖后从正常入口生效
- **GIVEN** 一个此前从未声明环境要求的项目，提案在验收标准中写入 `command:<新依赖>`，`[code]` 任务按提案把它写入 `verify.requirements`
- **WHEN** 从正常入口执行 `openlogos verify`，分别在依赖可用与缺失两种机器上
- **THEN** verify 读到该声明；依赖可用时照常执行预跑命令，依赖缺失时报 `verify_env_not_ready` 并停止预跑

#### AC-VERIFY-SELF-04：本次改动用例的非平台 skip 判用例分层错误
- **GIVEN** 活跃提案新增 UT-S01-90，测试运行写 `{"id":"UT-S01-90","status":"skip"}`（无原因）
- **WHEN** 执行 `openlogos verify`
- **THEN** 门禁 FAIL，诊断 `case_tier_mismatch` 点名 UT-S01-90，并提示「准备好环境并声明到 verify.requirements，或改标 `[manual]`」

#### AC-VERIFY-SELF-05：平台跳过放行并单独列出
- **GIVEN** 活跃提案新增的 ST-S01-30 只在 Windows 上执行，在 macOS 上的结果为 `{"status":"skip","reason_code":"platform-unavailable","detail":"requires win32"}`
- **WHEN** 执行 `openlogos verify`
- **THEN** 不因该 skip 判 FAIL；JSON 与验收报告单独列出该平台跳过及其 `detail`；`detail` 为空或缺失时按 AC-VERIFY-SELF-04 判用例分层错误

#### AC-VERIFY-SELF-06：存量用例只警告
- **GIVEN** 存量用例（不在活跃提案测试变更集内）写了无原因的 skip；或没有活跃提案
- **WHEN** 执行 `openlogos verify`
- **THEN** 门禁结论不因这些 skip 改变；输出警告 `unclassified_skipped_cases` 并逐条列出

#### AC-VERIFY-SELF-07：人工用例不被测试入口启动
- **GIVEN** 项目有一条自动用例与一条已标 `[manual]` 的用例，后者的测试代码一旦被启动就写哨兵文件
- **WHEN** 执行普通最终 verify
- **THEN** verify 完成，自动用例有结果，哨兵文件不存在

#### AC-VERIFY-SELF-08：前置工具检查与用例适用条件同源
- **GIVEN** 本仓 ST-S13-26 只在「Linux、非 root、沙箱复用能力可用」时执行，需要 `cc`；机器为非 root Linux 且没有 `cc`
- **WHEN** 只切换沙箱复用能力后分别执行 verify
- **THEN** 复用能力不可用时预检放行、该用例写平台跳过；可用时预检报 `verify_env_not_ready`；非 Linux 机器上预检放行、该用例写平台跳过

#### AC-VERIFY-SELF-09：提案带验收标准段
- **GIVEN** 用户执行 `openlogos change <slug>`
- **WHEN** 查看生成的 proposal.md 并运行 `openlogos change-lint`
- **THEN** proposal 含「验收标准」段及三个字段：自动验收环境要求、平台限定用例、需要人参与的验收；缺段只出警告不改退出码，段在场但字段缺失、为空或环境要求条目格式非法时报违规

#### AC-VERIFY-SELF-10：生成指令与 guard 规则同口径
- **GIVEN** 用户执行 `openlogos init` 或 `openlogos sync`
- **WHEN** 查看生成的 AGENTS.md / CLAUDE.md「保护范围配置」条款
- **THEN** 条款写明 `.gitignore`、`.git/info/exclude` 与 `logos/logos.config.json` 的 `guard` 字段不得直接修改、走 `openlogos ignore|exempt`；`logos.config.json` 其他字段（如 `verify.requirements`）在已立案且属于当前提案范围时由实现任务直接修改；不再出现对整份 `logos.config.json` 的禁改文案

#### AC-VERIFY-SELF-11：零回归
- **GIVEN** 项目未声明 `verify.requirements`，活跃提案验收标准未列环境要求条目，测试变更集内没有 skip
- **WHEN** 执行 `openlogos verify` 与 `openlogos smoke`
- **THEN** verify 结论、诊断与退出码与引入前一致（新增警告除外）；smoke 的全部判定不变

#### AC-VERIFY-SELF-12：进入本机全局安装态
- **THEN** 以上行为进入本机全局安装态 0.16.24，并由安装态 smoke 证明（仓内源码修好但安装态未更新不算达成）

#### AC-VERIFY-SELF-13：拒绝不留旧放行证据，历史如实记录
- **GIVEN** 双模块项目的两个 initial 模块已有 PASS 模块验收报告，上次 verify 留下 PASS 结果账本
- **WHEN** ① 项目级环境要求缺失时执行 verify；② 环境就绪，但模块 a 的用例中有本次改动用例写了非平台 skip
- **THEN** ① 两份模块报告改写为 FAIL（写明预检原因与「本次未执行测试」），旧账本既不被截断也不计入本轮；验收历史记一条 `result_source: "none"` 的 FAIL；② 模块 a 的报告 FAIL、模块 b 的报告 PASS；受影响模块都不能再凭旧报告通过 `launch` 检查

### 非目标

- 冒烟阶段的人工验收（按环境开关、逐条记录、待验收清单）与 SMOKE 人工标记：openlogos #3。
- 过滤 verify 未声明的环境变量：沙箱照旧继承环境，只做声明 + 预检。
- 按描述关键词猜测用例是否需要人参与：判断交给 test-writer 与评审，机器只检查标记格式、平台跳过原因与配置对账。
- 存量用例一刀切：存量非平台 skip 只警告（C02）。
- 为每条用例加「执行环境」列。

### 追溯

- 功能规格：§2.106。
- 场景：`core-S13-verify-results.md`「S13 verify 自足：环境预检与跳过分类」、`core-S09-change-management.md`「S09 提案验收标准段」、`core-S35-change-lint.md`「S35 验收标准段检查」。
- 规范与 Skill：`spec/test-results.md`、`spec/agents-md.md`、`spec/logos.config.schema.json`（`verify.requirements`）、`skills/test-writer/SKILL.md` 3c、`skills/change-writer/SKILL.md`「验收标准」段。
- 测试：`core-S13-test-cases.md`（UT-S13-157～UT-S13-179、ST-S13-40～ST-S13-43）、`core-S09-test-cases.md`（UT-S09-490 起）、`core-S35-test-cases.md`（UT-S35-225 起）、`core-S08-test-cases.md`（UT-S08-90 起）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-338 起）。

## 冒烟阶段人工验收需求（smoke-manual-acceptance）

> 来源变更：smoke-manual-acceptance（Team 需求池 openlogos #3，收尾总需求 #1；决策 C01、C02、C03；评审 proposal-r1 F1～F6、proposal-r2 F3/F6 处置）。规则权威见功能规格 §2.107、`spec/environments.md` §15、`spec/test-results.md`「`[manual]` 标记用例」、`spec/pretooluse-guard.md`、`spec/cli-json-output.md`。配套需求：RunLogos #34（driver 停机展示待验收用例并提供逐条记录界面）。前置能力：verify-self-sufficient-cases（0.16.24，UT/ST 按「是否需要人参与」分类）。

### 场景定义

- **触发条件**：0.16.24 起，需要人参与的 UT/ST 标 `[manual]` 后不进 verify，但没有任何环节要求执行它们、记录结果；SMOKE 没有人工标记；提案「验收标准」里写的人工事项只是文字；不部署的提案里新增的人工用例，没有机制带到下一次发布时验收。
- **用户价值**：每个人工用例都有确定的执行环境与记录；是否要在某个环境上做人工验收由用户按环境决定；需要验什么由 CLI 自动算出，不靠人记；验收结果只能由人产生，`--auto` 不能代替人。
- **优先级**：P1
- **主路径**：
  1. test-writer 给需要人参与的 UT / ST / SMOKE 标 `[manual]`；用户在登记表中为环境开启人工验收，并可指定每次发布必跑的回归人工用例。
  2. 部署到开启人工验收的环境后，`openlogos smoke` 先跑自动用例；自动部分通过后，算出该环境的待验收清单，停在「等待人工验收」。
  3. 人逐条执行清单中的用例，用 `openlogos accept` 记录通过或失败（失败必须写说明，可附截图或日志路径）。
  4. 全部记录且没有失败后重跑 `openlogos smoke`，写 `SMOKE_PASS`；这次部署的版本成为该环境下次计算清单的基线。
  5. 部署到关闭人工验收的环境时，smoke 只列出「未执行的人工用例 N 条」，不阻断；这些用例累积到下一次开启人工验收的环境。

### 规则

- **人工用例**：已合并测试规格中首格带 `[manual]` / `[manual/<平台>]` 的 UT、ST、SMOKE。SMOKE 的判据与 UT/ST 相同：换一个待验版本后仍要人亲手做的，就是需要人参与。人工 SMOKE 不要求 runner，也不得写入 smoke 结果。
- **按环境开关**：登记表环境条目的 `manual_acceptance.enabled` 决定该环境的冒烟验收是否执行人工用例，缺省为关闭；`manual_acceptance.regression` 列出每次发布必跑的回归人工用例。写了 `manual_acceptance` 的登记表只能由人修改。
- **待验收清单**：以该环境上次人工验收通过时部署的版本为基线，取本次部署版本中新增或内容有变化的人工用例，再加上回归用例。不部署的提案合并后自然进入下一次部署的版本，因此会被带进清单。该环境从未通过人工验收时，清单为全部现有人工用例加回归用例（C02）。本次部署的版本无法确认或在本地读不到时，开启人工验收的环境不能通过，也不推进基线。
- **结果绑定部署**：每条人工结果绑定该环境当前部署的 `deploy_id`；重新部署后旧结果不再计入。记录时必须给出待验清单上的 `deploy_id`，部署已更换时整批不写。
- **只能由人记录**：`openlogos accept` 是 guard 受限命令，与部署审批命令同一机制；AI 不得代记，`--auto` 下「等待人工验收」是硬停点。
- **结论可撤销**：通过后又记录了人工结果（例如把某条更正为失败），原通过结论即失效，必须重跑 smoke，归档也会被拒。

### 验收条件

#### AC-SMOKE-MANUAL-01：SMOKE 人工标记不进自动集合
- **GIVEN** smoke 规格中有 `| SMOKE-core-901 [manual] | … |` 一行，同一文件还有一条自动用例，或整份文件只有这一条人工用例
- **WHEN** 执行 `openlogos smoke`
- **THEN** SMOKE-core-901 不计入自动 defined 集合，不要求 runner，不计 uncovered；整份文件只有人工行时也不触发全文回退扫描；结果文件中出现 SMOKE-core-901 时门禁 FAIL，诊断 `manual_smoke_result_id`

#### AC-SMOKE-MANUAL-02：开启环境在自动部分通过后等待人工验收
- **GIVEN** 环境 `prod` 的 `manual_acceptance.enabled` 为 true，本次部署 D 的清单含 ST-S01-05、SMOKE-core-901，自动用例全部通过
- **WHEN** 执行 `openlogos smoke --env prod`
- **THEN** `gate.result` 为 `PENDING`，原因 `manual_acceptance_pending`；账本追加一条 `result=pending` 的 smoke 记录，列出两条待验用例与 D 的 `deploy_id`；不写 `SMOKE_PASS`，旧的 `SMOKE_PASS` / `SMOKE_FAIL` 被清除；`next` 显示「等待人工验收」与带 `--deploy` 的 `openlogos accept` 命令原文

#### AC-SMOKE-MANUAL-03：全部通过后重跑写通过
- **GIVEN** AC-SMOKE-MANUAL-02 的状态下，人用 `openlogos accept --env prod --deploy <D> --case ST-S01-05,SMOKE-core-901 --result pass` 记录
- **WHEN** 重跑 `openlogos smoke --env prod`
- **THEN** 写 `SMOKE_PASS`，账本 smoke 记录带 `manual_passed=true`；下次部署计算清单时以 D 的版本为基线

#### AC-SMOKE-MANUAL-04：人工用例失败即门禁失败
- **GIVEN** 清单中一条用例记录为 `fail` 并写了说明
- **WHEN** 执行 `openlogos smoke --env prod`
- **THEN** 门禁 FAIL，原因 `manual_cases_failed`，报告列出该用例与说明；`openlogos accept --result fail` 未带 `--note` 时报 `ACCEPT_NOTE_REQUIRED`、不写入

#### AC-SMOKE-MANUAL-05：只能记录清单中的用例与当前部署
- **GIVEN** 环境 `prod` 当前部署为 D2，人手上是 D1 的清单
- **WHEN** 执行 `openlogos accept --env prod --deploy <D1> --case X --result pass`，或 `--case` 中含不在清单里的 ID
- **THEN** 分别报 `ACCEPT_DEPLOY_CHANGED`（即使 D1、D2 部署的是同一提交）或 `ACCEPT_CASE_NOT_PENDING`，整批零写入；D2 结果未知（`unknown`）时，用 D1 的清单记录同样被拒（`ACCEPT_DEPLOY_CHANGED`），用 D2 记录报 `ACCEPT_DEPLOYMENT_UNCONFIRMED`，D2 对账确认为成功后才接受 D2 的清单

#### AC-SMOKE-MANUAL-06：重新部署后旧结果作废
- **GIVEN** D1 上已记录 X 通过，随后重新部署为 D2，X 仍在 D2 的清单中
- **WHEN** 执行 `openlogos smoke --env prod`
- **THEN** X 列为待验，D1 上的记录不计入

#### AC-SMOKE-MANUAL-07：关闭环境只列出、不阻断
- **GIVEN** 环境 `test` 未开启人工验收，本次部署相对上一次部署新增一条人工用例
- **WHEN** 执行 `openlogos smoke --env test`
- **THEN** 门禁结论只由自动用例决定；报告与 JSON 列出「未执行的人工用例 1 条」

#### AC-SMOKE-MANUAL-08：不部署提案的人工用例被累积
- **GIVEN** 提案 A 新增人工用例 X 后归档但没有部署；随后提案 B 部署到开启人工验收的 `prod`，`prod` 上次人工验收通过时的版本不含 X
- **WHEN** 执行 `openlogos smoke --env prod`
- **THEN** 待验收清单含 X

#### AC-SMOKE-MANUAL-09：首次开启取全部现有人工用例
- **GIVEN** 环境 `prod` 从未通过人工验收，当前规格中有 3 条人工用例
- **WHEN** 首次在 `prod` 执行 `openlogos smoke --env prod`
- **THEN** 待验收清单为这 3 条加有效的回归用例

#### AC-SMOKE-MANUAL-10：清单无法确定或回归用例失效时不能通过
- **GIVEN** 开启人工验收的环境，本次部署的版本为 null 或本地读不到；或回归清单中有一个 ID 在已部署版本中不存在
- **WHEN** 执行 `openlogos smoke --env prod`
- **THEN** 分别以 `manual_scope_unresolved`、`manual_regression_unresolved` 判 FAIL，不写 `SMOKE_PASS`，不推进基线；不会退回读取工作区规格；关闭的环境只出警告

#### AC-SMOKE-MANUAL-11：通过后再记录即撤销通过
- **GIVEN** D 已通过人工验收并写了 `SMOKE_PASS`
- **WHEN** 人把其中一条（回归用例或普通用例）更正为失败后直接执行 `openlogos archive`；或另一次 smoke 重跑在更正之后写回了 `SMOKE_PASS`；或提案重新部署为 D2 后，D 的 smoke 才写回 `SMOKE_PASS`
- **THEN** 更正被接受（D 自己的通过不作为 D 的基线，清单不变）；三种情况 archive 都以 `ARCHIVE_SMOKE_NOT_PASSED` 拒绝（`smoke_pass_expired`），D2 须自己完成 smoke 才可归档；该通过记录也不再作为基线与晋级依据

#### AC-SMOKE-MANUAL-12：只有人工用例的项目也能完成人工验收
- **GIVEN** 项目只有一条人工 SMOKE，没有 runner、没有结果文件，环境开启人工验收
- **WHEN** 执行 `openlogos smoke --env prod`、记录结果后重跑
- **THEN** 依次得到 `PENDING` 与 `SMOKE_PASS`，不报 `NO_SMOKE_RESULTS` / `NO_SMOKE_CASES`

#### AC-SMOKE-MANUAL-13：AI 不能代记，`--auto` 不放行
- **GIVEN** AI 代理在会话中执行 `openlogos accept …`（任何参数形态）
- **WHEN** guard 拦截该调用
- **THEN** Claude Code 的 `default` / `acceptEdits` 模式由宿主弹出原生审批；其他模式、非交互与复合命令一律阻断；qoder / workbuddy / zcode 在任何生命周期（含 initial）下一律拒绝；`next --auto` 遇「等待人工验收」且清单仍有未记录用例时不自动放行

#### AC-SMOKE-MANUAL-14：等待状态可从账本恢复
- **GIVEN** 清单为 A、B；记录 A 后重跑 smoke 仍等待 B，再记录 B；有、无活跃提案两种情况
- **WHEN** 重启后执行 `openlogos next` / `openlogos env show prod`
- **THEN** 剩余清单为空，提示重跑 smoke；不会把 A 重新列为待验

### 非目标

- RunLogos 的停机展示与逐条记录界面（RunLogos #34），openlogos 只提供 JSON 契约与命令。
- 人工结果入库或跨机器共享：结果绑定本机账本中的 `deploy_id`。
- 证据文件的内容校验：`--evidence` 只记录路径。
- 按关键词判断用例是否需要人参与。
- 撤销记录的专用命令：同一用例重新记录以最后一条为准。

### 追溯

- 功能规格：§2.107。架构：「五十九、冒烟阶段人工验收：账本 manual 记录与待验收清单」。
- 场景：`core-S46-smoke-manual-acceptance.md`（新增）、`core-S19-smoke-gate.md`「S19 SMOKE 人工标记读取与人工判定接入」、`core-S41-environment-registry.md`「人工验收字段（smoke-manual-acceptance）」、`core-S05-next-guidance.md`「等待人工验收的 next 建议」、`core-S09-change-management.md`「S09 人工验收记录命令受限与开关字段保护」。
- 规范与 Skill：`spec/environments.md` §15、`spec/test-results.md`、`spec/pretooluse-guard.md`、`spec/agents-md.md`、`spec/change-management.md`、`spec/cli-json-output.md`、`skills/test-writer/SKILL.md` 3c、`skills/change-writer/SKILL.md`「验收标准」段。
- 测试：`core-S46-test-cases.md`（UT-S46-01 起、ST-S46-01 起）、`core-S19-test-cases.md`（UT-S19-127 起、ST-S19-40 起）、`core-S41-test-cases.md`（UT-S41-30 起）、`core-S05-test-cases.md`（UT-S05-58 起）、`core-S09-test-cases.md`（UT-S09-493 起）、`core-S08-test-cases.md`（UT-S08-93 起）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-342 起）。

## verify 失败用例复跑与偶发判定需求（verify-flaky-rerun）

> 来源变更：verify-flaky-rerun（Team 需求池 openlogos #6，承接 RunLogos #17 的 openlogos 部分；决策 C01、C02、C03）。规则权威见功能规格 §2.108、`spec/test-results.md`「失败用例复跑与偶发（verify-flaky-rerun）」、`spec/cli-json-output.md`「verify 失败用例复跑与偶发（verify-flaky-rerun）」。配套需求：RunLogos #17（driver 与界面展示偶发清单；RunLogos 的测试入口在失败时保留失败记录）。后续需求：openlogos #5、RunLogos #42 / #43（分层验收，每晚全量依赖本需求避免把偶发失败记成缺陷）。

### 场景定义

- **触发条件**：全量并发负载下，有一类用例失败与代码无关——真实子进程超时、界面端到端用例等待超时、文件事件丢失——单独再跑一次就通过。verify 把它们当成真失败：宿主派一轮修复、再跑一遍全量（RunLogos 一次全量 15～24 分钟）；或者项目把用例放进自己的剔除清单，从此不再验证。
- **用户价值**：偶发失败不再触发一轮修复与重新验收；同时偶发用例不被悄悄记成通过，而是单独列出并留下历史，方便回看同一条用例是否反复偶发、是否其实是真缺陷。
- **优先级**：P1
- **主路径**：
  1. `openlogos verify` 执行预跑命令并读取结果。
  2. 结果中有失败的 UT/ST、数量不超过上限、复跑未关闭时，verify 在同一沙箱内只把这些失败用例再跑一次。
  3. 复跑通过的用例记为「偶发」，从失败中移出；复跑仍失败、被跳过或没有产生新结果的，维持失败。
  4. 仍有失败时门禁 FAIL；全部变为偶发时门禁按其余判据继续，通过时带警告 `flaky_cases_present`。
  5. 偶发用例在 JSON 输出、验收报告与验收历史中单独列出。

### 定义

- **偶发用例**：同一次 verify 调用内，首跑结果为 fail、在同一沙箱内复跑一次结果为 pass 的 UT/ST。
- 偶发不等于没有问题。第一次运行改变了环境、使第二次恰好通过的真缺陷（例如第一次运行创建了所需目录）也会被判为偶发。因此偶发用例必须单独列出并留下历史，不得并入普通通过。
- 只对 UT/ST；SMOKE 不复跑。

### 验收条件

#### AC-VERIFY-RERUN-01：首跑失败、复跑通过记为偶发
- **GIVEN** 预跑命令首跑时 UT-S01-01 失败、其余通过，复跑时 UT-S01-01 通过
- **WHEN** 执行 `openlogos verify`
- **THEN** UT-S01-01 进入 `flaky_cases`，不在 `failed_cases` 中；门禁不因它 FAIL；通过时 `warnings` 含 `flaky_cases_present`；验收报告有「偶发用例」小节
- 测试入口不写 timestamp、timestamp 只精确到秒或两次记录同刻时，结论相同

#### AC-VERIFY-RERUN-02：复跑仍失败照常 FAIL
- **GIVEN** UT-S01-01 首跑与复跑都失败
- **WHEN** 执行 `openlogos verify`
- **THEN** 门禁 FAIL，`gate.reason` 为 `failed_cases`，UT-S01-01 在 `failed_cases` 中

#### AC-VERIFY-RERUN-03：部分偶发、部分失败
- **GIVEN** UT-S01-01、UT-S01-02 首跑都失败，复跑时前者通过、后者失败
- **WHEN** 执行 `openlogos verify`
- **THEN** 门禁 FAIL；`flaky_cases` 只含 UT-S01-01，`failed_cases` 只含 UT-S01-02

#### AC-VERIFY-RERUN-04：复跑没有产生新结果时维持失败
- **GIVEN** 测试入口不支持按用例收窄，复跑后 UT-S01-01 没有新的结果记录，或新记录为 skip
- **WHEN** 执行 `openlogos verify`
- **THEN** UT-S01-01 维持失败，门禁 FAIL；诊断说明复跑未产生该用例的通过结果

#### AC-VERIFY-RERUN-05：首跑通过的用例不因复跑丢失
- **GIVEN** 测试入口在每次启动时清空结果文件；首跑 3 条用例中 1 条失败、2 条通过，复跑只执行失败的那一条并通过
- **WHEN** 执行 `openlogos verify`
- **THEN** 3 条用例都有结果，首跑通过的 2 条仍计为通过，不出现未覆盖

#### AC-VERIFY-RERUN-06：超过上限不复跑
- **GIVEN** 首跑失败用例数超过 `verify.rerun_failed.max_cases`（缺省 10）
- **WHEN** 执行 `openlogos verify`
- **THEN** 不执行复跑，按首跑判定；`rerun.skipped_reason` 为 `too_many_failures`

#### AC-VERIFY-RERUN-07：可关闭
- **GIVEN** `verify.rerun_failed.enabled` 为 `false`
- **WHEN** 首跑有失败用例时执行 `openlogos verify`
- **THEN** 不执行复跑；门禁结论、`failed_cases` 与退出码和 0.16.25 一致

#### AC-VERIFY-RERUN-08：不该复跑的情形不复跑
- **GIVEN** 分别为：环境预检类原因命中；预跑命令失败但结果中没有任何失败用例记录（测试入口回滚了账本）；未配置任何预跑命令；首跑所用的沙箱副本在复跑前已无法继续使用
- **WHEN** 执行 `openlogos verify`
- **THEN** 都不执行复跑（副本不可用时也不新建副本、不退回工作区执行），门禁结论与引入前一致；`rerun.skipped_reason` 给出对应取值

#### AC-VERIFY-RERUN-09：偶发留下历史
- **GIVEN** 一次 verify 判出偶发用例
- **WHEN** 执行 `openlogos history show <run_id> --format json`
- **THEN** 该次记录的 `flaky_ids` 含这些用例 ID；没有偶发的运行该数组为空

#### AC-VERIFY-RERUN-10：切片验收与模块范围下同样生效
- **GIVEN** 切片 checkpoint 或按模块限定范围的 verify，首跑有失败用例
- **WHEN** 执行 `openlogos verify`
- **THEN** 复跑集合为失败用例与本轮应执行集合的交集；只再执行产生这些失败的命令组；同一用例在多个阶段出现时，只在产生其生效失败记录的那一个命令组与阶段复跑一次

#### AC-VERIFY-RERUN-11：零回归
- **GIVEN** 首跑没有失败用例
- **WHEN** 执行 `openlogos verify`
- **THEN** 不执行复跑；门禁结论、诊断与退出码与引入前一致（新增的 `rerun` 字段除外）

#### AC-VERIFY-RERUN-12：进入本机全局安装态
- **THEN** 以上行为进入本机全局安装态 0.16.26，并由安装态 smoke 证明（仓内源码修好但安装态未更新不算达成）

#### AC-VERIFY-RERUN-13：首跑账本问题不因复跑消失
- **GIVEN** 首跑结果文件含一行非法记录，UT-S01-01 首跑失败；复跑时测试入口清空结果文件，只写 UT-S01-01 的通过记录并以 0 退出
- **WHEN** 执行 `openlogos verify`
- **THEN** UT-S01-01 可列入 `flaky_cases`，但门禁 FAIL、`gate.reason` 为 `result_ledger_inconsistent`；验收报告保留非法行原因；不写 `VERIFY_PASS`

### 非目标

- 多次复跑或按通过率判定：只复跑一次。
- 自动把反复偶发的用例放进剔除清单：是否剔除仍由人决定，verify 只留历史。
- 判断失败是否由本次改动引起（与基线对比）：属分层验收后续需求。
- SMOKE 复跑。
- 宿主（RunLogos）界面与 driver 的展示：RunLogos #17。
- 让「失败后回滚结果账本」的测试入口也能复跑：verify 看不到失败用例时无从复跑，由项目测试入口保留失败记录来解决。

### 追溯

- 功能规格：§2.108；§2.104.3（修改）。
- 场景：`core-S13-verify-results.md`「S13 失败用例复跑与偶发判定」。
- 规范：`spec/test-results.md`、`spec/cli-json-output.md`、`spec/logos.config.schema.json`（`verify.rerun_failed`）。
- 测试：`core-S13-test-cases.md`（UT-S13-180 起、ST-S13-44 起）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-347 起）。

## verify 分层验收需求（layered-verification）

> 来源变更：layered-verification（Team 需求池 openlogos #5；决策 C01～C06）。设计依据：`runlogos` 仓库 `logos/resources/reference/layered-verification-design.md`（2026-11-27 与用户定稿，下称「定稿」），本需求是其中 openlogos 负责的部分。规则权威见功能规格 §2.109、`spec/test-results.md`「分层验收（layered-verification）」、`spec/cli-json-output.md`「verify 分层验收与发布级验收（layered-verification）」。配套需求：RunLogos 的测试入口按清单选文件、driver 按三层跑提案验收；Team 的执行机调度、每晚触发、发布门。

### 场景定义

- **触发条件**：大型应用上每个提案的验收都跑全量，成本高（RunLogos 一次全量 15～24 分钟）。现有按模块收窄对单模块项目无效。只为省时间而缩小提案验收，又会让回归逃到发布。
- **用户价值**：提案验收只跑「该跑的那部分」，更快给出结论；全量验收集中到发布前，在确定的提交上给出与提交号绑定的证据。两种结论分开展示，不会把「提案通过」误读成「可以发布」。
- **优先级**：P1
- **红线**（由「绝不放行未通过测试的代码」分成两层，没有放松）：
  - 不合并未通过提案级验收的代码；
  - 不发布未通过发布级全量验收的代码。
- **主路径**：
  1. 研发与产品负责人在测试用例文档中标出主链路用例。
  2. 写提案时评估并声明本次改动的受影响场景，随方案一起批准。
  3. 分层开启的项目上，`openlogos verify` 以「本提案用例 + 受影响用例 + 主链路用例」为验收集合，给出提案级结论。
  4. 发布前（或每晚），在干净的指定提交上执行 `openlogos verify --release`，给出发布级结论。
  5. 调用方用 `openlogos verify --release --check` 查询某个提交是否有有效的发布级结论。

### 定义

| 概念 | 定义 |
|---|---|
| 本提案用例 | 本提案新增或修改的 UT/ST（已合并提案的测试变更集） |
| 受影响场景 | 本次改动波及的已有场景：提案中声明的场景，加上提案 delta 实际触及的场景。delta 触及 = 改了该场景的场景文档，或改了该场景测试用例文档中的用例（新增、修改或删除）；只改测试用例文档里不属于任何用例的内容不算触及，见「S13 测试用例文档按用例变化判断 delta 触及验收补充（fix-delta-touched-by-case-change）」 |
| 受影响用例 | 受影响场景的测试用例文档中全部不需要人参与的 UT/ST |
| 主链路用例 | 「坏了就等于产品不可用」的核心用户路径上的用例；少、快、绝对稳定；是规格的一部分 |
| 全量用例 | 全部不需要人参与的 UT/ST |
| 提案级验收 | 回答「改动做对了，而且没有破坏核心吗」；分层开启时跑三层合集 |
| 发布级验收 | 回答「产品整体可以交付吗」；在指定提交上实际执行全量，结论与提交号绑定 |

- 只对 UT/ST 分层；SMOKE 不在本需求范围内。
- 人工用例（`[manual]`）不属于任何一层，仍在冒烟阶段做人工验收。

### 验收条件

#### AC-VERIFY-TIER-01：主链路用例在用例文档中标出
- **GIVEN** 测试用例文档中有固定标题的小节「主链路用例」，列出本文档中定义的若干 UT/ST
- **WHEN** 读取规格
- **THEN** 这些用例构成主链路集合；用例表首格不需要任何标记，没有该小节的文档没有主链路用例

#### AC-VERIFY-TIER-02：主链路有规模上限
- **GIVEN** 分层已开启，主链路用例总数超过 `verify.layered.main_path_max`（缺省 50）
- **WHEN** 执行 `openlogos verify`
- **THEN** 门禁 FAIL，原因 `main_path_over_limit`，点名上限与实际数量；不执行预跑命令

#### AC-VERIFY-TIER-03：主链路小节写错即拒绝
- **GIVEN** 分层已开启，主链路小节列了本文档未定义的 ID、人工用例或 SMOKE
- **WHEN** 执行 `openlogos verify`
- **THEN** 门禁 FAIL，原因 `main_path_invalid`，逐条点名；不执行预跑命令

#### AC-VERIFY-TIER-04：主链路用例不得靠复跑通过
- **GIVEN** 分层已开启，某条主链路用例首跑失败、复跑通过
- **WHEN** 执行 `openlogos verify`
- **THEN** 不按偶发放行：门禁 FAIL，原因 `main_path_flaky`，提示修复该用例或把它移出主链路；非主链路用例的偶发判定不变

#### AC-VERIFY-TIER-05：提案声明受影响场景
- **GIVEN** 新建提案
- **WHEN** 执行 `openlogos change <slug>`
- **THEN** 提案脚手架含「受影响场景」段，可写明评估结论、是否涉及共享改动，以及逐个场景的编号与理由；该段随方案在「批准方案」时由人审视

#### AC-VERIFY-TIER-06：提案级验收跑三层合集
- **GIVEN** 分层已开启；活跃提案已合并规格，声明了受影响场景 S20；主链路含若干用例
- **WHEN** 执行 `openlogos verify`
- **THEN** 验收集合 = 本提案用例 ∪ S20 的全部自动化用例 ∪ 主链路用例；该集合经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 交给测试入口；门禁只采信集合内的结果；集合之外的已定义用例不计未覆盖；测试命令的退出状态照常计入门禁

#### AC-VERIFY-TIER-07：delta 触及的场景自动并入

- **GIVEN** 声明中没有 S21，提案的 delta 属于下列之一：修改了场景 S21 的场景文档；或提案已合并，delta 新增、修改或删除了 S21 测试用例文档中的用例
- **WHEN** 执行 `openlogos verify`
- **THEN** S21 仍计入受影响场景，来源标为 delta
- 测试用例文档的 delta 没有改动任何用例时不并入，见 AC-VERIFY-TIER-23；提案尚未合并或无法判断时按文件名并入，见 AC-VERIFY-TIER-25

#### AC-VERIFY-TIER-08：共享改动扩大到全量

- **GIVEN** 分别为：改动文件命中依赖清单等共享路径；或两个共享验收配置文件中与验收相关的字段有变化（按字段判断，AC-VERIFY-FIELD-07）；或声明写明涉及共享改动（只要这一项可读出即采信，即使声明的其余部分写了无法评估或有错）
- **WHEN** 执行 `openlogos verify`
- **THEN** 验收集合扩大到全量，JSON 与报告写明扩大原因

#### AC-VERIFY-TIER-09：评估不可用时退回按模块
- **GIVEN** 分别为：提案没有「受影响场景」段；该段结构非法；写了「无法评估」；声明了不存在的场景编号
- **WHEN** 执行 `openlogos verify`
- **THEN** 受影响用例按模块计算（现有按模块限定范围的结果；未启用或其自身回落时为全量），并保留声明中已能识别的场景与 delta 触及的场景，再并上本提案用例与主链路用例；写明原因

#### AC-VERIFY-TIER-10：只扩大不缩小，扩大不是失败
- **GIVEN** 任一扩大情形
- **WHEN** 执行 `openlogos verify`
- **THEN** 验收集合是未扩大时集合的超集；扩大本身不改变门禁结论

#### AC-VERIFY-TIER-11：未开启时零变化
- **GIVEN** `verify.layered.enabled` 未配置或为 `false`
- **WHEN** 执行 `openlogos verify`
- **THEN** 验收范围、门禁结论、验收报告与退出码和引入前一致（新增的 `level` 字段除外）；主链路小节与受影响场景声明不影响验收

#### AC-VERIFY-TIER-12：没有活跃提案时按全量
- **GIVEN** 分层已开启，没有活跃提案
- **WHEN** 执行 `openlogos verify`
- **THEN** 按全量执行提案级验收，写明原因

#### AC-VERIFY-TIER-13：切片验收不超出提案验收
- **GIVEN** 分层已开启，切片 checkpoint 的验收范围为 baseline
- **WHEN** 执行切片 checkpoint
- **THEN** 其基线部分为「受影响用例 ∪ 主链路用例」而不是全量；owned 范围不变；交给测试入口的清单与统计都只含本次 checkpoint 的用例，尚未轮到的本提案用例不提前执行，被提前上报时照旧判越界

#### AC-VERIFY-TIER-14：发布级验收实际执行全量
- **GIVEN** 干净的工作区，配置了测试命令
- **WHEN** 执行 `openlogos verify --release`
- **THEN** 不看分层开关、模块范围、切片与活跃提案，执行全部自动化 UT/ST；没有平台原因的跳过不能构成通过（判 `case_tier_mismatch`），带平台原因的跳过照既有规则接受；不写、不删任何提案标记，不改写提案级验收报告；写独立的发布级报告

#### AC-VERIFY-TIER-15：发布级验收的前置拒绝
- **GIVEN** 分别为：不是 git 仓库；工作区有未提交改动；没有配置可执行的测试命令（即使磁盘上有全绿的旧结果）
- **WHEN** 执行 `openlogos verify --release`
- **THEN** 以错误码拒绝，不执行任何命令，不产生发布级结论

#### AC-VERIFY-TIER-16：结论归属被测试的提交
- **GIVEN** 在提交 A 上启动发布级验收，结束前工作区切到了提交 B
- **WHEN** 验收收尾
- **THEN** 记录的提交号是 A；本次不产生有效通过（原因 `release_commit_changed`）；查询 B 不命中这次结果

#### AC-VERIFY-TIER-17：查询以最近一次结论为准
- **GIVEN** 同一提交、同一平台上先后有两次有结论的发布级运行
- **WHEN** 执行 `openlogos verify --release --check`
- **THEN** 先 PASS 后 FAIL 时退出码 1；先 FAIL 后 PASS 时退出码 0；环境预检未通过的运行不算结论，不推翻此前的结论也不算通过

#### AC-VERIFY-TIER-18：提交变了即作废
- **GIVEN** 提交 A 有通过的发布级结论，当前 HEAD 为提交 B
- **WHEN** 执行 `openlogos verify --release --check`
- **THEN** 退出码 1，说明只有其他提交的结论

#### AC-VERIFY-TIER-19：两级报告分开并标明级别
- **GIVEN** 同一提交上先后完成提案级验收（分层开启）与发布级验收
- **WHEN** 查看报告
- **THEN** 提案级报告标明「提案级」、三层各自的用例数与扩大原因，并注明不等于可以发布；发布级报告在独立路径，标明「发布级」、提交号与平台；两份报告互不覆盖

#### AC-VERIFY-TIER-20：测试入口没有收窄时尽可能可见
- **GIVEN** 分层收窄生效，测试入口执行并上报了集合之外的用例
- **WHEN** 执行 `openlogos verify`
- **THEN** 集合外的结果不采信、不判账本不自洽；JSON 给出集合外结果行数与警告 `layered_runner_not_narrowed`。测试入口执行了集合外的文件但没有上报其结果时，verify 无从得知，不告警

#### AC-VERIFY-TIER-21：写规格时提前发现问题
- **GIVEN** 提案的「受影响场景」段结构非法、仍是占位内容，或引用了不存在的场景；或主链路小节写错、超过上限
- **WHEN** 执行 `openlogos change-lint`
- **THEN** 前者报违规并带修复提示（缺段只警告）；后者给出警告

#### AC-VERIFY-TIER-22：进入本机全局安装态
- **THEN** 以上行为进入本机全局安装态 0.16.27，并由安装态 smoke 证明（仓内源码修好但安装态未更新不算达成）

### 非目标

- 全量的调度与执行机、每晚触发、错过补跑、自动生成缺陷与「阻断发布」标识、发布门、多平台聚合：Team 与 RunLogos。
- 既有回归在当前提案内修复的规则、越界记录：RunLogos。
- 代码文件到场景的机器映射：影响评估在写提案时做（C01）。实现过程中改到声明之外的场景，verify 无法从代码差异发现；由 delta 触及场景自动并入、共享改动扩大到全量、发布级全量兜底三处缓解。
- 测试入口的改造：verify 只传递清单并只采信清单内的结果；项目的测试入口按清单选择要执行的文件，是该项目开启分层的前置条件。
- 自动维护主链路清单：由人和研发共同定义。
- SMOKE 分层；`openlogos impact` 的任何变化；openlogos #4（无关配置变化不回落全量）。

### 追溯

- 功能规格：§2.109；§2.104.3（修改）。
- 架构：「六十、分层验收：验收集合的三层构成与两级证据」。
- 场景：`core-S13-verify-results.md`「S13 分层验收：提案级三层集合」「S13 发布级全量验收」；`core-S09-change-management.md`「S09 提案脚手架的『受影响场景』段」；`core-S35-change-lint.md`「S35 受影响场景声明与主链路小节的结构检查」；`core-S32-slice-planning.md`「S32 分层开启时切片 checkpoint 的基线部分」。
- 规范：`spec/test-results.md`、`spec/cli-json-output.md`、`spec/change-management.md`、`spec/logos.config.schema.json`（`verify.layered`）。
- 测试：`core-S13-test-cases.md`（UT-S13-217 起、ST-S13-48 起）、`core-S09-test-cases.md`（UT-S09-504 起）、`core-S35-test-cases.md`（UT-S35-231 起）、`core-S32-test-cases.md`（UT-S32-118 起）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-352 起）。

## S13 共享验收配置按字段判断与切片规划目标校验验收补充（verify-scope-fields-and-slice-module）

> 来源：Team 需求池 openlogos #4、#7。修订「S13 按模块限定 verify 范围验收补充」中「共享验收配置被修改时回落全量」的判定粒度，并同步「verify 分层验收需求」的共享改动判定；补充切片规划（S32）对目标提案与模块的要求。

### 场景定义

- **触发条件**：
  - 多模块项目或开启分层验收的项目，提案期间 `logos/logos-project.yaml` 或 `logos/logos.config.json` 有了变化。0.16.27 及之前，只要这两个文件相对提案起点有任何差异，验收范围就回落全量。
  - 提案登记在非 `core` 模块，执行 `openlogos slice plan` 规划切片。
- **用户价值**：
  - 合并规格时写入的资源索引、场景清单、计数器，以及宿主写回的运行偏好，不再让整个提案期间的每次验收都跑全量。
  - 真正影响验收的配置变了，仍然回落全量，并说明是哪个文件的哪些字段。判断不了时多跑，不少跑。
  - 非 `core` 模块的提案可以正常使用多切片验收。
- **优先级**：P1
- **主路径**：verify 进入改动文件分类后，对这两个文件各自取提案起点与工作区中的内容，严格解析后逐个比较顶层字段；只有相关字段或清单未列出的字段有变化才回落。`slice plan` 先确认目标提案就是活跃提案，再用该提案的模块写出切片清单。

### 定义

| 文件 | 相关字段（变化即回落） | 无关字段（变化不回落） |
|---|---|---|
| `logos/logos-project.yaml` | `modules` | `project`、`tech_stack`、`scenario_counter`、`feature_counter`、`decision_counter`、`features`、`scenarios`、`release_workflows`、`deployment_gates`、`resource_index`、`conventions`、`baseline_index` |
| `logos/logos.config.json` | `verify`、`smoke`、`sourceRoots`、`guard` | `name`、`description`、`locale`、`aiTool`、`agents`、`driver`、`branch_sync`、`maxOpenTabs`、`modules`、`fileModules` |

- **未列出的字段**：两列都没有列出的顶层字段（例如 `logos.config.json` 的 `documents`、`flow`，以及今后新增的字段）按相关字段处理。
- **比较口径**：比较解析后的取值。键的顺序、空白、注释、引号写法不算变化；数组元素顺序算变化。
- **严格解析**：原文按 JSON / YAML 解析时没有任何语法错误（YAML 的重复键同样算错误）。
- **提案起点**：guard 中的 `baseRef`（与「S13 按模块限定 verify 范围验收补充」同一定义）。

### 验收条件

#### AC-VERIFY-FIELD-01：只改无关字段时不回落
- **GIVEN** 模块范围已启用，提案期间只有 `logos/logos-project.yaml` 的 `resource_index`（或其他无关字段）、`logos/logos.config.json` 的 `driver`（或其他无关字段）有变化
- **WHEN** 用户执行 `openlogos verify --format json`
- **THEN** 不因这两个文件回落；`scope.mode` 为 `"module"`，范围按其余依据照常计算；这两个文件不因为不属于任何模块的 `paths` 而被判 `unmapped_file`

#### AC-VERIFY-FIELD-02：改了相关字段时回落并写明字段
- **GIVEN** 模块范围已启用，提案期间 `logos/logos.config.json` 的 `verify` 与 `smoke` 有变化，或 `logos/logos-project.yaml` 的 `modules` 有变化
- **WHEN** 用户执行 `openlogos verify --format json`
- **THEN** 回落全量，`fallback_reason.code` 为 `"shared_config_changed"`，`detail` 写明文件与变化的字段，如 `logos/logos.config.json（verify、smoke）`

#### AC-VERIFY-FIELD-03：未列出的字段按相关处理
- **GIVEN** 模块范围已启用，提案期间 `logos/logos.config.json` 新增或修改了清单两列都没有列出的顶层字段
- **WHEN** 用户执行 `openlogos verify --format json`
- **THEN** 回落全量，`detail` 写明该字段

#### AC-VERIFY-FIELD-04：只调整写法不算变化
- **GIVEN** 模块范围已启用，提案期间只调整了相关字段的键顺序、空白、注释或引号写法，取值未变
- **WHEN** 用户执行 `openlogos verify --format json`
- **THEN** 不回落

#### AC-VERIFY-FIELD-05：进入比较后无法判断时回落
- **GIVEN** 某一范围机制已启用并已进入这两个文件的变化分类，且其中一个文件在提案起点或工作区中的原文不存在、读取失败、不能严格解析或顶层不是对象。包括：工作区 `logos/logos-project.yaml` 有语法错误，但仍能恢复出多个声明了 `paths` 的模块，模块范围因此照常启用
- **WHEN** 用户执行 `openlogos verify --format json`
- **THEN** 按整文件变化处理，回落全量；`detail` 写明文件、是哪一侧与原因

#### AC-VERIFY-FIELD-06：配置文件只在被比较时贡献原因，其余入口行为与原因不变
- **GIVEN** 分别为：
  1. 工作区没有 `logos/logos.config.json`；
  2. 工作区 `logos/logos.config.json` 无法解析；
  3. 工作区 `logos/logos-project.yaml` 缺失或解析不出模块；
  4. 某机制已启用，但没有取得改动文件集合（没有活跃提案、guard 缺 `baseRef`、`baseRef` 不可达、不是 git 仓库、差异计算失败、`paths` 非法）；
  5. 某机制已取得改动文件集合，但集合不包含某个配置文件（两侧都没有该文件，或两侧相同）
- **WHEN** 用户执行 `openlogos verify --format json`
- **THEN** 依次为：
  1. 以 `PROJECT_NOT_INITIALIZED` 退出，与 0.16.27 相同；
  2. 分层验收按未开启处理，输出中没有 `layers`；模块范围是否启用只看 `logos-project.yaml`，与本条无关；
  3. 模块范围未启用，输出中没有 `scope`；分层验收是否开启只看 `logos.config.json`，与本条无关；
  4. 按既有规则给出各自的原因（如 `base_ref_missing`、`base_ref_unavailable`），不读取这两个文件的内容，原因中没有由它们贡献的部分——即使工作区的这两个文件已经损坏；
  5. 该文件不做字段比较，不贡献任何原因或明细
- **统一的触发条件**：某个机制只在「已取得改动文件集合，且集合包含该配置文件」时才对该文件做字段比较，并按 AC-VERIFY-FIELD-02、03、05 贡献它自己的原因或明细。第 2、3 种情形下，另一个已启用的机制满足该条件时照常回落或扩大并点名该文件
- **不掩盖其他原因**：配置文件未被比较时，只是原因与 `detail` 中没有它；同一机制按其他规则给出的原因照常保留——命中 `verify.layered.shared_paths` 的其他文件（如依赖锁文件）、提案声明的共享标志、声明缺失、归不到模块的文件等。例：分层已开启，提案起点与工作区都没有 `logos/logos-project.yaml`，`logos/logos.config.json` 两侧相同，提案只改了 `package-lock.json` → 扩大到全量，`shared_path_changed` 的 `detail` 含该锁文件，不含这两个配置文件

#### AC-VERIFY-FIELD-07：分层验收使用同一判断
- **GIVEN** 分层验收已开启，提案期间这两个文件有变化
- **WHEN** 用户执行 `openlogos verify --format json`
- **THEN** 只改无关字段时验收集合保持收窄；改了相关字段、未列出的字段，或进入比较后无法判断时，扩大到全量，原因 `shared_path_changed`，`detail` 写明文件与字段。项目在 `verify.layered.shared_paths` 中显式列出这两个文件之一时，该文件按路径命中处理（任何差异都扩大）

#### AC-VERIFY-FIELD-08：切片规划使用提案的模块
- **GIVEN** 多模块项目，活跃提案登记在非 `core` 模块，规格已合并，`tasks.md` 有两个带用例 ID 的切片
- **WHEN** 用户执行 `openlogos slice plan`，随后执行 `openlogos verify --format json`
- **THEN** 写出的切片清单 `module` 等于该提案的模块；verify 不报 `test-slice-manifest-invalid`，进入第一个切片的 checkpoint。写入与读取对 guard 的 `module` 使用同一取值规则（去掉首尾空白，缺失或空白时为 `core`）

#### AC-VERIFY-FIELD-09：目标不是活跃提案时拒绝规划
- **GIVEN** guard 指向提案 A（或没有 guard），用户执行 `openlogos slice plan --slug B`
- **WHEN** 命令执行
- **THEN** 以 `SLICE_PLAN_NO_ACTIVE_CHANGE` 失败，退出码 1；提案 B 的 `tasks.md` 与切片清单保持原内容

#### AC-VERIFY-FIELD-10：core 模块提案与旧 guard 不受影响
- **GIVEN** 活跃提案登记在 `core`；或 guard 指向该提案但没有 `module` 字段（旧版 CLI 创建）
- **WHEN** 用户执行 `openlogos slice plan`
- **THEN** 清单 `module` 为 `core`，写出的内容与 0.16.27 相同（`generated_at` 除外）

### 验收条件索引

| 编号 | 内容 |
|---|---|
| AC-VERIFY-FIELD-01 | 只改无关字段时不回落，也不判未归属文件 |
| AC-VERIFY-FIELD-02 | 改了相关字段时回落，原因写明文件与字段 |
| AC-VERIFY-FIELD-03 | 未列出的字段按相关处理 |
| AC-VERIFY-FIELD-04 | 键顺序、空白、注释、引号写法不算变化 |
| AC-VERIFY-FIELD-05 | 进入比较后任一侧无法严格解析时回落，含 YAML 有错但恢复出模块的情形 |
| AC-VERIFY-FIELD-06 | 配置文件只在「已取得改动集合且集合包含它」时被比较并贡献原因；机制未启用、起点不可用时入口行为与既有原因不变；不掩盖其他共享路径与声明产生的原因 |
| AC-VERIFY-FIELD-07 | 分层验收使用同一判断；`shared_paths` 显式列出时按路径命中 |
| AC-VERIFY-FIELD-08 | 切片清单的模块等于提案的模块 |
| AC-VERIFY-FIELD-09 | `--slug` 指向的不是活跃提案时拒绝，不改任何文件 |
| AC-VERIFY-FIELD-10 | core 模块提案与缺 `module` 的旧 guard 行为不变 |

### 非目标

- 不在顶层字段内部再细分（例如只看 `modules[].paths`）。
- 不提供让项目自行配置相关字段清单的配置项。
- 不新增原因代码与 JSON 字段；只把 `detail` 写细。
- 不调整回落全量之后其他门禁的判定。
- 不支持为非活跃提案规划切片。

### 追溯

- 功能规格：§2.96.3（含「2.96.3.1 共享验收配置按字段判断」）、§2.109.2、§2.109.7、§2.110
- 场景：`core-S13-verify-results.md`「S13 共享验收配置按字段判断」、`core-S32-slice-planning.md`「S32 切片规划的目标提案与模块」
- 测试：UT-S13-275～293、ST-S13-52～54、UT-S32-126～134；SMOKE-core-359～366

## S13 测试用例文档按用例变化判断 delta 触及验收补充（fix-delta-touched-by-case-change）

> 来源：RunLogos 用户 2026-11-28 的现场反馈（决策 C01）。修订「verify 分层验收需求（layered-verification）」中「delta 触及的场景」对测试用例文档的判定：由「提案 `deltas/test/` 下有这份文档」改为「这份文档的用例在合并前后有变化」。规则权威见功能规格 §2.109.5。

### 场景定义

- **触发条件**：分层验收开启的项目，提案的 delta 改了测试用例文档，但没有改其中的用例。典型情形是调整「主链路用例」小节——小节按规则必须写在各场景自己的测试用例文档里，所以一次调整会碰多份文档。0.16.28 及之前，每碰到一份文档，对应场景的全部自动化用例就并入提案级验收集合。
- **现场**：RunLogos 的提案 `expand-main-path-cases` 往 30 份测试用例文档的「主链路用例」小节加条目，其中 29 份没有改任何用例，1 份（S78）同时修改了一条用例并声明了该场景。按旧规则 30 个场景全部并入，提案级验收集合 4950 条，占该项目全部 8525 条的 58%。
- **用户价值**：
  - 只调整主链路清单、覆盖说明、追溯表等不属于任何用例的内容时，提案级验收不再接近全量。
  - 用例确实变了的场景照常并入，包括删除用例和把用例移到别的文档这两种不容易看出来的情形。
  - 判断不了时按旧规则并入，多跑不少跑。
- **优先级**：P1
- **主路径**：提案已合并且测试变更集有效时，verify 对提案 `deltas/test/` 下的每一份 `<module>-SXX-test-cases.md`，各自比较这份文档合并前与当前的用例定义；有新增、修改或删除才把 SXX 记为 delta 触及。

### 定义

| 概念 | 定义 |
|---|---|
| 用例变化 | 一份测试用例文档自己的用例定义在合并前后有新增、修改或删除。比较方式与构建测试变更集相同（按用例行的内容） |
| 逐份文档判断 | 每份测试用例文档只和它自己的合并前内容比较。不使用整个提案汇总的 `changed_test_ids` / `removed_test_ids`，不按用例编号里的场景号归属，也不按编号现在定义在哪份文档归属 |
| 合并前内容 | 合并规格时记录在 `SPEC_MERGED` 合并基线中的该文档合并前字节；本提案新建的文档合并前为空 |
| 无法判断 | 取不到可信的合并前内容，或当前文件已不是合并时写入的内容。此时这份文档按文件名并入 |

- 场景文档（时序、步骤）的 delta 不在本补充范围内：改了就算触及。
- 提案在「受影响场景」段声明的场景不受本补充影响：声明了就计入。
- 主链路层不变：新列入「主链路用例」小节的用例属于主链路层，每次提案级验收都执行。

### 验收条件

#### AC-VERIFY-TIER-23：测试用例文档的 delta 没有改动用例时不并入
- **GIVEN** 分层已开启；提案已合并且测试变更集有效；S21 的测试用例文档**可以逐份判断**——`SPEC_MERGED` 有合并基线且其中有这份文档的目标，合并前内容已读回并复核通过，当前文件与基线记录的合并后内容一致，逐文档比较成功完成；提案的 delta 只修改了这份文档中不属于任何用例的内容（「主链路用例」小节、覆盖说明、追溯表、导言等），比较结果中没有新增、修改或删除的用例；没有 S21 的场景文档 delta，声明中没有 S21
- 上述「可以逐份判断」的任一条件不满足时（没有合并基线、找不到目标、合并前内容读不回、当前文件对不上、比较报错），本条不适用，按 AC-VERIFY-TIER-25 处理：同样是只改清单的 delta，S21 按文件名并入、带 delta 来源。提案未合并或测试变更集无效时同样按 AC-VERIFY-TIER-25
- **WHEN** 执行 `openlogos verify`
- **THEN**：
  1. **判定结果**：S21 没有 delta 来源，不因 delta 计入受影响场景；新列入「主链路用例」小节的用例作为主链路用例在集合内并被执行。这一条只说明 S21 不因这份 delta 被并入，不保证 S21 的其余用例一定不执行。
  2. **正常路径下的集合**：声明可用、没有触发任何扩大规则、S21 的其余用例也不属于本提案用例或主链路用例时，验收集合不含 S21 的其余用例。
  3. **扩大规则照常生效**：同样的 delta 下，声明写明涉及共享改动（`shared_change: true`、`scenarios: []`）时，S21 仍然没有 delta 来源，但验收集合扩大到全量，S21 的其余自动化用例照常执行；声明缺失、非法、无法评估等其他扩大情形同理（AC-VERIFY-TIER-08～10 不变）。

#### AC-VERIFY-TIER-24：逐份文档判断，互不影响
- **GIVEN** 分层已开启；提案已合并且测试变更集有效；分别为：
  1. 同一个提案改了两份测试用例文档：S21 的只改「主链路用例」小节，S22 的既改「主链路用例」小节又修改了一条用例，声明中只有 S22；
  2. 声明为空，提案只从 S21 的文档删除了一条用例，该用例的编号不含场景号（如 `UT-JSON-09`）；
  3. 声明为空，提案把一条用例从 S21 的文档原样移到 S22 的文档，编号不变
- **WHEN** 执行 `openlogos verify`
- **THEN** 依次为：
  1. S22 计入，来源同时有声明与 delta；S21 不带 delta 来源、不计入；S21 新列入的主链路用例在集合内并被执行；
  2. S21 计入，来源 delta；
  3. S21 与 S22 都计入，来源 delta

#### AC-VERIFY-TIER-25：无法判断时按文件名并入
- **GIVEN** 分层已开启；提案的 delta 中有 S21 的测试用例文档；分别为：提案尚未合并；测试变更集无效；`SPEC_MERGED` 中没有合并基线（旧版 CLI 合并的提案）；合并前内容读不回；当前文件与合并时写入的内容不一致
- **WHEN** 执行 `openlogos verify`
- **THEN** 范围计算把 S21 按文件名记为 delta 触及；同一提案中其他可以判断的文档照常按用例变化判断。命令对外的响应沿用各情形既有的出口，本补充不改变任何出口的优先级：
  1. 提案尚未合并；没有合并基线；合并前内容读不回——输出中 S21 在受影响场景内，来源 delta，门禁按既有规则判定。
  2. 测试变更集无效（含合并后正式的测试用例文档被改动，导致变更集的目标哈希对不上），提案**不是**多切片提案——输出中 S21 在受影响场景内，来源 delta；门禁以 `test_change_set_invalid` 判 FAIL。
  3. 测试变更集无效，提案**是**多切片提案——沿用既有的切片清单暂停出口：`reason` 为 `test-slice-manifest-invalid`，`slice_verification_state.human_action_required` 为 true，退出码 2；输出中没有 `gate` 与 `layers`，不启动测试入口，不写入、不推进门禁、循环计数、checkpoint 与验收标记。此时按文件名的回退只是内部计算，不出现在输出中。

#### AC-VERIFY-TIER-26：进入本机全局安装态
- **THEN** 以上行为（AC-VERIFY-TIER-23～25，含 AC-VERIFY-TIER-25 的各种按文件名并入情形与对应出口）进入本机全局安装态 0.16.29，并由安装态 smoke 证明（仓内源码修好但安装态未更新不算达成）
- 目标版本就是 0.16.29：装入的是其他版本号时不算达成。0.16.29 无法使用时，先修订本条、部署方案与 smoke 用例中的目标版本并重新获得批准，再部署

### 非目标

- 场景文档的 delta 按内容判断：场景文档没有可以机器比较的用例行，改了就算触及。
- 合并前按内容预估：合并前没有合并基线，提案级验收也发生在合并之后。
- 改变测试变更集的结构，或新增 JSON 字段、原因代码、报告提示：受影响场景的输出结构与来源标记不变，只是 delta 来源出现的条件变窄。
- change-lint 判断「声明引用的场景是否存在」的口径：仍按文件名，提案 delta 中出现过该场景的文件即算存在。

### 追溯

- 功能规格：§2.109.5、§2.109.15。
- 场景：`core-S13-verify-results.md`「S13 测试用例文档按用例变化判断 delta 触及（fix-delta-touched-by-case-change）」。
- 规范：`spec/test-results.md`「三层集合与扩大」、`spec/change-management.md`「提案的『受影响场景』段（layered-verification）」。
- 测试：`core-S13-test-cases.md`（UT-S13-294～UT-S13-308、ST-S13-55、ST-S13-56）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-367～374）。

## S13 验收期间的 git 调用只读本地验收补充（verify-git-local-only）

> 来源：Team 需求池 openlogos #8（决策 C01、C02）。规则权威见功能规格 §2.111。本补充只约束 `openlogos verify` 自己启动的 git 调用，不改变任何既有的原因代码、JSON 字段与退出方式。

### 场景定义

- **触发条件**：项目的 git 仓库本地缺少一部分对象，由远端按需提供（部分克隆等）。`openlogos verify` 计算验收范围时要读取提案起点的提交与其中的文件内容；0.16.29 及之前，这些读取会让 git 访问远端并把取回的对象写进本地对象库，且没有时限，远端无响应时验收一直挂住。
- **用户价值**：
  - 验收是只读操作：不联网，不改动本地对象库，不会无限等待。
  - 本地读不到所需对象时，验收按既有规则回落或扩大到全量，并说明原因是本地缺少对象。只会多跑，不会少跑。
  - 对象齐全的仓库不受任何影响。
- **优先级**：P2
- **主路径**：verify 启动的每一个只读 git 子进程都禁止远端传输、禁止取回对象、禁止弹出凭据提示，并带时限；调用失败后，按失败的那一次调用落入既有的结果。

### 定义

| 概念 | 定义 |
|---|---|
| 验收期间的 git 调用 | `openlogos verify`（提案级与发布级，含 `--release --check`）自己启动的 git 子进程：判断是否 git 仓库、检查提案起点提交、收集改动文件、读取提案起点中的配置文件内容、读取合并前内容、解析发布查询指定的提交、读取提交号与工作区状态。测试命令自己执行的 git 不在此列 |
| 不连接远端 | 没有与任何远端建立传输，本地对象库没有新增对象。旧版 Git 可能启动一个随即被拒绝的 fetch 子进程，这不算连接远端 |
| 时限 | 每次调用单独计时，超过即终止并按该调用失败处理。没有既有时限的调用缺省 60 秒；已有时限的调用保留原值 |
| 缺失对象的位置 | 本地缺的是提案起点的提交对象，还是起点提交之下的文件内容。位置不同，落入的既有结果不同 |

- 本补充不提供任何配置项。
- `openlogos smoke`、merge、deploy、branch sync 等其他命令的 git 调用不在范围内。

### 验收条件

#### AC-VERIFY-LOCAL-01：缺文件内容时不连接远端，回落或扩大到全量
- **GIVEN** 仓库的远端可以按需提供对象；本地有提案起点的提交，但缺少差异计算要读的文件内容。分别为：按模块限定范围已启用；分层验收已开启
- **WHEN** 执行 `openlogos verify --format json`
- **THEN** 没有与远端建立传输，本地对象库没有新增对象；前者回落全量，`fallback_reason.code` 为 `"diff_failed"`；后者扩大到全量，原因 `base_ref_unavailable`；两者的 `detail` 都写明是本地缺少对象、验收不从远端取回

#### AC-VERIFY-LOCAL-02：缺起点提交对象时不连接远端，判为起点不可达
- **GIVEN** 提案起点的提交对象本地不存在，远端可以提供；按模块限定范围已启用或分层验收已开启
- **WHEN** 执行 `openlogos verify --format json`
- **THEN** 没有与远端建立传输，对象库不变；按模块限定范围回落全量，`fallback_reason.code` 为 `"base_ref_unreachable"`；分层验收扩大到全量，原因 `base_ref_unavailable`；不执行差异计算

#### AC-VERIFY-LOCAL-03：发布查询指定的提交本地不存在时照旧拒绝
- **GIVEN** `--commit` 指定的提交本地不存在，远端可以提供
- **WHEN** 执行 `openlogos verify --release --check --commit <sha> --format json`
- **THEN** 没有与远端建立传输，对象库不变；仍以 `RELEASE_CHECK_COMMIT_INVALID` 拒绝，退出码 2；不回落、不执行任何用例

#### AC-VERIFY-LOCAL-04：调用有时限，超时按失败的那一次调用归类
- **GIVEN** 分别为：检查提案起点提交的调用超过时限（起点提交实际存在）；收集改动文件的调用超过时限
- **WHEN** 执行 `openlogos verify --format json`
- **THEN** 超时的调用被终止，验收继续；前者 `fallback_reason.code` 为 `"base_ref_unreachable"`，且不再执行差异计算；后者为 `"diff_failed"`；分层验收中二者的原因都是 `base_ref_unavailable`；`detail` 都写明超时

#### AC-VERIFY-LOCAL-05：回落之后门禁按实际结果判定
- **GIVEN** 因 AC-VERIFY-LOCAL-01、02 或 04 回落或扩大到全量；其他门禁条件都满足、没有优先级更高的门禁原因（如测试变更集无效、主链路用例偶发）；分别为：全部自动化用例通过；原本不在验收集合内的一条用例失败
- **WHEN** 执行 `openlogos verify --format json`
- **THEN** 前者 `gate.result` 为 `"PASS"`；后者为 `"FAIL"`，`gate.reason` 为 `"failed_cases"`
- 回落或扩大只改变验收集合，本身不直接置 FAIL，也不保证 PASS；门禁按最终集合与既有的门禁规则及原因优先级判定。同时存在优先级更高的原因时（例如一条主链路用例首跑失败、复跑通过），结论取那个原因，与没有回落时相同

#### AC-VERIFY-LOCAL-06：对象齐全的仓库行为不变
- **GIVEN** 验收要读的对象在本地齐全；有关的 git 调用都在各自的时限内正常完成；按模块限定范围已启用或分层验收已开启，且按 0.16.29 的规则本来可以缩小范围
- **WHEN** 执行 `openlogos verify --format json`
- **THEN** 验收范围、原因、执行的命令与用例、门禁结论与 0.16.29 相同；仍能正常缩小范围
- 对象齐全但**检查提案起点提交或收集改动文件**的调用超过时限时不适用本条，按 AC-VERIFY-LOCAL-04 处理：0.16.29 没有时限、会等到调用完成后缩小范围，0.16.30 起到时终止并回落全量
- 其余调用超过时限时，按该调用的既有规则处理：
  - 读取提案起点中的共享验收配置内容超时：无法证明只有无关字段变化，按整文件变化处理——按模块限定范围回落全量（`shared_config_changed`），分层验收扩大到全量（`shared_path_changed`）；
  - 读取某份测试用例文档的合并前内容超时：只有那一份文档按文件名记为 delta 触及，其他场景仍可排除，不因此扩大到全量
- 调用超过时限是本补充引入的唯一一类对象齐全时的行为差异

#### AC-VERIFY-LOCAL-07：不支持禁用取回开关的 Git 上同样不连接远端
- **GIVEN** Git 不识别禁用按需取回的开关（早于 2.45）；本地缺少验收要读的对象
- **WHEN** 执行 `openlogos verify --format json`
- **THEN** 传输在建立之前被拒绝：没有与远端建立传输，对象库没有新增对象，结果与 AC-VERIFY-LOCAL-01、02 相同。可能出现一个被启动又被拒绝的 fetch 子进程，不作为失败依据

#### AC-VERIFY-LOCAL-08：不弹出提示，不影响其他命令
- **THEN** 验收期间的 git 调用不弹出凭据或终端提示；`openlogos smoke` 写历史记录时读取提交号与工作区状态的调用、其时限与结果都和 0.16.29 相同

#### AC-VERIFY-LOCAL-09：进入本机全局安装态
- **THEN** 以上行为进入本机全局安装态 0.16.30，并由安装态 smoke 证明（仓内源码修好但安装态未更新不算达成）
- 目标版本就是 0.16.30：装入的是其他版本号时不算达成

### 非目标

- 换一种不读文件内容的方式计算改动文件，使部分克隆下也不回落。
- 验收前自动取回缺失对象。
- 新增原因代码、JSON 字段或配置项。
- 约束 smoke、merge、deploy、branch sync 等其他命令的 git 调用。

### 已知限制

- 早于 2.45 的 Git 靠传输协议白名单拦截远端访问。这条路径只在 Git 2.48.1 上以「只设白名单」的方式验证过，没有在真实的旧版 Git 上执行。
- 部分克隆且本地缺对象的项目，提案验收会回落到全量；想保持按范围验收，需要先让所需对象在本地齐全。

### 追溯

- 功能规格：§2.111、§2.96.6。
- 场景：`core-S13-verify-results.md`「S13 验收期间的 git 调用只读本地（verify-git-local-only）」。
- 规范：`spec/test-results.md`「三层集合与扩大」、`spec/cli-json-output.md`「verify `scope` 按模块限定范围字段 > 字段」。
- 测试：`core-S13-test-cases.md`（UT-S13-309～UT-S13-322、ST-S13-57、ST-S13-58）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-375～379）。

## S13 按清单选测试文件验收补充（select-eligible-test-files）

> 来源：Team 需求池 openlogos #9「分层验收降低接入门槛」的第 1 件事。规则权威见功能规格 §2.112。本补充新增一个只读命令与一套测试入口模板，不改变 `openlogos verify` 的任何行为、原因代码与 JSON 字段。#9 的第 2 件事（`openlogos layered status|enable`）不在本补充内。

### 场景定义

- **触发条件**：分层验收或切片 checkpoint 把本次要执行的用例清单经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 交给项目的测试命令。清单里是用例编号，测试框架只认测试文件；「编号 → 文件」这一步此前由各项目自己写，新项目生成的测试入口也不带这一步。不做这一步，测试命令照旧执行全量。
- **用户价值**：
  - 项目用一条命令加一份模板就能让测试入口按清单收窄，不必自己写选文件逻辑。
  - 新项目生成出来的测试入口自带收窄。
  - 收窄拿不准时一律不收窄：只会多跑，不会少跑。
- **优先级**：P2
- **主路径**：测试入口调用 `openlogos select-tests --include <glob> --format json`，把返回的文件逐项交给测试框架，并在运行前按清单筛掉这些文件里清单外的用例。

### 定义

| 概念 | 定义 |
|---|---|
| 清单 | 环境变量 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 的值，JSON 字符串数组 |
| 没有清单 | 变量未设置、为空串、不是合法 JSON、不是数组、含非字符串或空字符串元素 |
| 空清单 | 变量是合法的空数组，表示本轮要执行零条 |
| 候选文件 | `sourceRoots.test` 所列目录下，匹配 `--include`、不匹配 `--exclude` 的普通文件 |
| 收窄 | 命令给出了本轮应启动的文件集合（可以为空）。不收窄时测试入口执行原测试命令 |
| 原测试命令 | 项目接入之前使用的测试命令，执行全部用例 |
| 文件内筛选 | 运行之前，在选中的文件里只保留清单内的用例，其余不启动 |

- 本补充不新增配置项。verify 与测试命令之间的通道不变，仍只有 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`；模板中的测试入口与它启动的测试进程之间另用两个环境变量传递「结果文件已清空」与「选中的文件」，verify 不读取它们。
- 命令不提供显式传入清单的参数。

### 验收条件

#### AC-SELECT-TESTS-01：有清单时输出恰好覆盖清单的测试文件
- **GIVEN** 项目配置了 `sourceRoots.test`；若干测试文件各含不同的用例编号；清单是其中一部分编号
- **WHEN** 在设置了清单的环境中执行 `openlogos select-tests --include <glob> --format json`
- **THEN** `narrowed` 为 `true`；`files` 恰为含清单内编号的候选文件，升序、相对于当前目录；不含清单内任何编号的文件不在其中；退出码 0

#### AC-SELECT-TESTS-02：编号按完整字面量匹配
- **GIVEN** 清单为 `["UT-S13-1"]`；一个文件只含 `UT-S13-12`，另一个文件含 `UT-S13-1`
- **THEN** 只选中后者

#### AC-SELECT-TESTS-03：识别 Python 命名约定的下划线写法
- **GIVEN** 两个按 `spec/test-results.md` 现行 Python 模板命名的测试文件，函数名分别为 `test_UT_S01_01_…` 与 `test_UT_S01_02_…`；文件中没有连字符写法的编号，也没有为查找而另写的编号注释；清单为 `["UT-S01-01"]`
- **THEN** 只选中前者；`narrowed` 为 `true`

#### AC-SELECT-TESTS-04：只在候选测试文件中查找
- **GIVEN** 同一个编号同时出现在一个测试文件、一个快照文件与一个 JSON 夹具中，三者都在 `sourceRoots.test` 之下；`--include` 只匹配测试文件
- **THEN** `files` 中只有该测试文件
- 用 `--exclude` 排除的文件即使匹配 `--include` 且含清单内编号，也不在 `files` 中

#### AC-SELECT-TESTS-05：拿不准时不收窄
- **GIVEN** 分别为：没有清单（定义中的各种形态）；没有给 `--include`；没有配置 `sourceRoots.test` 或所列目录都不存在；候选范围内有文件读不出；清单中有一个编号在全部候选文件里都找不到
- **THEN** `narrowed` 为 `false`，`files` 为空，`reason` 依次为 `no_eligible_list`、`include_missing`、`test_roots_unavailable`、`file_unreadable`、`ids_not_found`；最后一种情形 `missing_ids` 列出找不到的编号；退出码都是 0

#### AC-SELECT-TESTS-06：空清单表示执行零条
- **GIVEN** 清单是合法的空数组
- **THEN** 命令的 `narrowed` 为 `true`、`files` 为空、`reason` 为 `null`
- 按模板写的测试入口不启动测试框架，把结果文件清空为零行，以 0 退出
- 选文件命令不可用（命令不存在、是不认识该命令的旧版 CLI、执行失败）时，入口对空清单的处理相同：不启动测试框架，结果文件为零行
- 切片的首片只拥有 SMOKE 用例、项目另有基线 UT、验收范围为 `owned` 时，checkpoint 验收不启动任何用例，结果文件为空，不出现 `result_outside_eligible_scope`

#### AC-SELECT-TESTS-07：可以在子目录中执行
- **GIVEN** 当前目录是项目根的一个子目录
- **THEN** 命令向上找到项目根；`files` 中的路径相对于当前目录

#### AC-SELECT-TESTS-08：清单只从环境变量读取
- **THEN** 命令没有显式传入清单的参数；合法、非法、缺省与空数组各种清单都经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 给出

#### AC-SELECT-TESTS-09：含空格的路径不被拆开
- **GIVEN** 两个被选中的测试文件，其中一个的路径含空格
- **WHEN** 按模板写的测试入口启动测试进程
- **THEN** 测试进程实际收到的选中文件恰为两个，与两条原路径逐一相等（vitest 为环境变量中的 JSON 数组，pytest 为参数）

#### AC-SELECT-TESTS-10：选中文件里清单外的用例不启动
- **GIVEN** 同一个测试文件里有清单内与清单外的用例各一条；按模板写的测试入口
- **WHEN** 在设置了清单的环境中执行入口
- **THEN** 清单内的用例被执行并上报；清单外的用例没有启动（以用例启动时写下的哨兵文件为证），也没有结果
- 判断只看叶用例自己的名称。同一个分组之下、分组名带清单内的编号（如 `UT-S01-01: 组合`）、清单只含该编号时：只有自己的名称以 `UT-S01-01` 开头的用例被启动；组内以 `UT-S01-02` 命名的、以多段编号 `ST-S27-EX-1` 命名的、名称里没有编号的用例都没有启动

#### AC-SELECT-TESTS-11：已执行用例上报的错误编号照旧被 verify 阻断
- **GIVEN** 一条清单内的用例通过，并在执行中额外上报一个测试规格里不存在的编号
- **WHEN** 经按模板写的测试入口执行 `openlogos verify`
- **THEN** 门禁 FAIL，账本诊断含 `unknown_test_result_id`
- reporter 模板不按清单丢弃结果

#### AC-SELECT-TESTS-12：pytest 入口真实可用
- **GIVEN** 本机可执行 pytest；两个按现行规范命名的 Python 测试文件各有一条用例；清单只含其中一个编号；使用 `spec/test-results.md` 的 Python reporter 模板与本补充的 pytest 入口模板
- **WHEN** 执行 pytest 入口
- **THEN** 只有被请求的用例启动；结果文件里只有该用例的连字符编号
- 被选中的文件名本身带编号、同文件另有一条以别的编号命名的用例时（`tests/test_UT_S01_01.py` 中的 `test_UT_S01_01_target` 与 `test_UT_S01_02_other`，清单只含 `UT-S01-01`）：后一条没有启动；结果文件里 `UT-S01-01` 只有一条记录，没有任何用例被记成别的用例的编号
- 这一条以真实的 pytest 执行为证，不以其他程序模拟 pytest 的收集或上报；pytest 不可用时验收不通过，不写跳过

#### AC-SELECT-TESTS-13：进入本机全局安装态
- **THEN** 以上行为进入本机全局安装态 0.16.31，并由安装态 smoke 证明：分层收窄的 `openlogos verify` 经按模板写的测试入口只执行被选中文件里清单内的用例
- 目标版本就是 0.16.31：装入的是其他版本号时不算达成

#### AC-SELECT-TESTS-14：只加载选中的文件
- **GIVEN** vitest 项目中有 `tests/a.test.ts` 与 `other/tests/a.test.ts`，后者的路径以前者结尾，且在模块顶层（任何用例之外）写哨兵文件；清单只对应前者中的用例；项目的 vitest 配置已按模板接入配置函数与 runner
- **WHEN** 执行按模板写的测试入口
- **THEN** `other/tests/a.test.ts` 的模块顶层哨兵不存在：它没有被加载
- 项目另配置了 `includeSource` 且它匹配 `other/tests/a.test.ts`（该文件含源码内测试）时结果相同：目标文件中的用例被执行，`other/tests/a.test.ts` 没有被加载
- 项目配置了 `dir: 'tests'`、另有 `tests/tests/a.test.ts` 时：被执行的是 `tests/a.test.ts` 中的用例，`tests/tests/a.test.ts` 没有被加载
- 项目开启了类型测试、另有一个未被选中且会失败的类型测试文件时：收窄的运行不调度它，目标用例执行，入口以 0 退出；不带清单的全量运行照常检出它的失败
- 项目的收集配置带排除模式时，每条收集途径收窄后的文件集合都是它原来会收集到的文件集合的子集：类型测试范围为 `['tests/**/*.test-d.ts', '!**/legacy/**']`、只选中一个普通测试文件时，该文件不进入类型测试，类型检查不启动；普通测试范围以 `!` 明确排除了某个文件时，该文件即使被选中也不被加载
- 模板的 vitest 配置函数与 runner 原文可以通过 TypeScript `strict` 类型检查，没有诊断

#### AC-SELECT-TESTS-15：多个测试文件的结果都保留
- **GIVEN** 被选中的两个测试文件各有清单内的用例；测试框架按文件隔离执行；reporter 为规范中的模板
- **WHEN** 执行按模板写的测试入口
- **THEN** 结果文件中两个文件的结果都在；其中一个文件上报的未知编号在另一个文件执行之后仍然在结果文件中
- 入口启动测试框架之前，上一轮留下的结果已被清空

### 非目标

- `openlogos layered status|enable`（#9 的第 2 件事，另立提案）。
- verify 检查测试入口是否真的收窄了。
- 由命令直接启动测试框架。
- 理解各测试框架的注册语法。
- 把本仓自己的测试入口换成新命令。
- 改写已有项目的测试入口或 reporter。
- 让 reporter 按清单过滤结果。reporter 模板只为配合入口改两处：经入口启动时不清空结果文件；Python 模板从测试函数本名提取编号。

### 已知限制

- 用例编号在运行时拼出、源码里没有完整字面量时，整体不收窄。
- 某个编号的字面量只出现在不注册它的候选文件中时，该用例不会被执行，verify 按未覆盖判 FAIL，不会误判通过。
- 用例名里不带编号、在测试体内自行上报的用例，收窄时不会被启动；其编号在清单内时 verify 按未覆盖判 FAIL。分组名带编号不能代替用例名带编号。
- vitest 项目没有按模板修改配置时，选中的文件与叶用例筛选都不生效，全部测试文件照常被加载并执行；结论仍由 verify 按既有规则判定。
- vitest 的 workspace / `projects` 多项目配置、已有自定义 runner 的项目不在模板范围内。
- 类型测试由 TypeScript 对整个工程做检查：选中的文件里有类型测试时，未选中文件中的类型错误仍会使运行失败；只会多报，不会漏报。
- 选中文件的模块级代码仍会执行。
- 本补充的模板只覆盖 vitest 与 pytest；jest 与 Java（JUnit，Maven / Gradle）的模板见「按清单选文件扩展到 jest 与 JUnit 需求（test-runners-jest-junit）」。其他框架的项目保留原测试命令，或直接调用命令自行编写入口。

### 追溯

- 功能规格：§2.112。
- 场景：`core-S13-verify-results.md`「S13 按清单选测试文件（select-eligible-test-files）」。
- 规范：`spec/test-results.md`「分层验收（layered-verification） > 测试入口的义务」「按清单选文件的测试入口」、`spec/cli-json-output.md`「`openlogos select-tests --format json`」。
- 技能：`skills/code-implementor/SKILL.md` Step 4、Step 5。
- 测试：`core-S13-test-cases.md`（UT-S13-327～344、ST-S13-59～64）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-380～384）。

## S13 分层验收的开启与自检验收补充（layered-status-enable）

> 来源：Team 需求池 openlogos #9「分层验收降低接入门槛」的第 2 件事（第 1 件事 `openlogos select-tests` 已由 select-eligible-test-files 交付）。规则权威见功能规格 §2.113。本补充新增命令族 `openlogos layered`，并在验收历史记录中增加一个可选摘要；不改变 `openlogos verify` 的门禁结论、原因代码与既有 JSON 字段。

### 场景定义

- **触发条件**：项目想用分层验收（§2.109），或已经开启、想知道有没有省时。此前：
  - 开关 `verify.layered.enabled` 在受保护的 `logos/logos.config.json` 里，launched 项目中 AI 直接改会被 guard 拦截，只能为改一个布尔值专门立案，或由用户手改；
  - 开启之前没有命令能列出会让 verify 直接 FAIL 的主链路问题；
  - 开启之后，测试入口是否按清单收窄只出现在单次 verify 的输出里，事后查不到；
  - 生效的 `shared_paths`、`main_path_max` 没有命令能打印。
- **用户价值**：
  - 一条命令开启或关闭分层验收，经宿主审批，不用立案。
  - 开启之前知道项目是否就绪；开启被拒绝时知道要修哪里。
  - 开启之后知道上一次验收的测试入口有没有按清单收窄。
  - RunLogos 等宿主有稳定的 JSON 作为数据来源。
- **优先级**：P2
- **主路径**：`openlogos layered status` 查看是否就绪 → `openlogos layered enable`（宿主审批）→ 做一次提案级验收 → `openlogos layered status` 查看入口是否收窄 → 需要时 `openlogos layered disable`（宿主审批）。

### 定义

| 概念 | 定义 |
|---|---|
| 开关 | `logos/logos.config.json` 的 `verify.layered.enabled` |
| 原有的验收范围 | 不开启分层时 verify 按既有规则确定的范围：配置了按模块限定范围的项目按模块执行，否则为全部用例 |
| 阻塞项 | 开启后会让 verify 在执行任何测试之前判 FAIL，或使配置无法安全写入的问题：`verify` / `verify.layered` 已存在但不是对象、主链路小节写错、主链路超过上限 |
| 提示 | 不影响开启、但值得知道的事项：`verify.layered` 下取值非法已按缺省处理的子字段、上一次验收入口未收窄 |
| 上一次验收 | 验收历史中最近一次提案级 verify，不含切片 checkpoint、发布级验收与 smoke；普通提案的验收与切片提案的最终验收都算 |
| 已收窄 | 上一次验收启动了测试命令、没有扩大到全量、收到了集合内的结果、没有收到集合外的结果 |
| 未收窄 | 上一次验收启动了测试命令、没有扩大到全量、收到了集合外的结果 |
| 无法判断 | 其余情形，附原因 |
| 能审批的宿主 | Claude Code、Cursor |
| 不能审批的宿主 | qoder、workbuddy、zcode（有命令拦截，但不能保证弹出审批）；Codex、OpenCode（没有命令拦截） |

### 验收条件

#### AC-LAYERED-CMD-01：`status` 报告配置、主链路与上一次验收
- **GIVEN** 一个已初始化的项目，配置了若干测试用例文档
- **WHEN** 在项目根执行 `openlogos layered status --format json`
- **THEN** 输出含 CLI 版本；本项目是否具备开关保护（同步戳为当前版本，且各宿主的 guard 文件与注册入口实际在位）及不具备时的原因；是否开启、`main_path_max` 生效值、`shared_paths` 生效清单及其来源（缺省清单或项目配置）、取值非法已按缺省处理的字段；主链路用例条数、上限、含小节的文档、结构问题；上一次验收的入口是否收窄及该次验收的运行编号；就绪问题清单。退出码 0。命令不写任何文件

#### AC-LAYERED-CMD-02：就绪问题清单区分阻塞项与提示
- **GIVEN** 项目的主链路小节有结构问题，且 `verify.layered.main_path_max` 取值非法
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** 主链路问题列为阻塞项，带文档、用例编号、行号与问题代码；非法子字段列为提示；`ready` 为 `false`；退出码仍为 0

#### AC-LAYERED-CMD-03：`status` 的阻塞项与 `enable` 的拒绝原因一致
- **GIVEN** 配置根对象合法，其中 `verify` 是字符串，主链路小节合法
- **WHEN** 先执行 `openlogos layered status --format json`，再执行 `openlogos layered enable --format json`
- **THEN** `status` 把 `verify` 列为阻塞项；`enable` 以 1 退出，列出的阻塞项与 `status` 的阻塞项代码与字段路径相同；配置文件字节不变

#### AC-LAYERED-CMD-04：普通提案的验收作为依据
- **GIVEN** 分层已开启；一个没有切片清单的普通提案做了一次未扩大到全量的提案级验收
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** 测试入口按清单收窄（集合外结果行数为 0）时结论为已收窄；照旧执行全量（集合外结果行数大于 0）时结论为未收窄，并在清单中给出提示；两种结论都带该次验收的运行编号

#### AC-LAYERED-CMD-05：只判读最近一次，不回退到更早的记录
- **GIVEN** 连续两次提案级验收：第一次收窄且集合外为 0；第二次因共享改动扩大到全量
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** 结论为无法判断，原因为该次扩大到全量，运行编号是第二次的；不返回第一次的已收窄

#### AC-LAYERED-CMD-06：没有启动测试命令或只读了旧结果时无法判断
- **GIVEN** 最近一次提案级验收是以下之一：主链路小节写错、在执行前判 FAIL；只读取了已有的结果文件
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** 结论都是无法判断，原因分别为没有启动测试命令、只读取了已有结果；不因集合外计数为 0 而报告已收窄

#### AC-LAYERED-CMD-07：集合外有结果即未收窄
- **GIVEN** 最近一次提案级验收启动了测试命令、未扩大到全量
- **WHEN** 该次集合内收到 0 个用例的结果、集合外收到 1 行结果；另一情形为两者都是 0
- **THEN** 前者结论为未收窄（与该次 verify 的警告 `layered_runner_not_narrowed` 一致）；后者结论为无法判断，原因为没有收到任何结果

#### AC-LAYERED-CMD-08：切片 checkpoint、发布级验收与 smoke 不作依据
- **GIVEN** 历史中最近的记录依次是 smoke、发布级验收、切片 checkpoint，更早有一条普通提案的验收
- **THEN** `status` 判读的是那条普通提案的验收

#### AC-LAYERED-CMD-09：验收历史的摘要可选且向后兼容
- **GIVEN** 分层开启的提案级验收、未开启的验收、发布级验收、smoke 各一次；另有一条 0.16.32 之前的 verify 记录
- **THEN** 只有分层开启且完成的提案级验收记录带 `layers` 摘要（扩大级别、执行集合条数、集合内收到结果的用例数、集合外结果行数）；其余记录没有该字段，照常被读取；最近一次是没有摘要的记录时，`status` 报告无法判断并说明原因；verify 的 JSON 输出与验收报告不变

#### AC-LAYERED-CMD-10：`enable` 前置检查不通过时拒绝且不写文件
- **GIVEN** 以下任一：配置文件不存在或无法解析为对象；`verify` 或 `verify.layered` 已存在但不是对象；主链路小节有结构问题；主链路用例超过上限
- **WHEN** 执行 `openlogos layered enable`
- **THEN** 以 1 退出；列出问题并提示先修正；配置文件字节不变

#### AC-LAYERED-CMD-11：`enable` 只写一个字段
- **GIVEN** 配置文件含其他键与 `verify.layered` 的其他字段，分层未开启，没有阻塞项
- **WHEN** 执行 `openlogos layered enable`
- **THEN** `verify.layered.enabled` 为 `true`；其他键的取值与顺序不变；`verify` 或 `verify.layered` 原先不存在时被创建；`enabled` 原值不是布尔时改为 `true`；退出码 0；输出提示测试入口需要按清单选文件才省时

#### AC-LAYERED-CMD-12：已开启、已同步且没有阻塞项时零写入
- **GIVEN** `verify.layered.enabled` 已是 `true`；项目具备开关保护（AC-LAYERED-CMD-19 的检查通过）；AC-LAYERED-CMD-10 所列的前置检查全部通过（没有阻塞项）
- **WHEN** 执行 `openlogos layered enable`
- **THEN** 不写文件（字节与修改时间不变），退出码 0，说明已开启
- **AND** 阻塞项优先于「已开启」：项目具备开关保护、开关已是 `true`、但主链路小节后来被改坏时，按 AC-LAYERED-CMD-10 以 1 退出并列出阻塞项（与 `status` 的阻塞项一致），不报告已开启；文件同样不写，字节与修改时间不变
- **AND** 同步检查优先于以上两者：开关已是 `true`、项目不具备开关保护（如全局 CLI 升级后尚未 sync）时，按 AC-LAYERED-CMD-19 以 1 退出并要求先 sync，不以 0 退出；同时还有主链路问题时仍只报告需要同步，不列阻塞项；文件不写

#### AC-LAYERED-CMD-13：主链路为 0 条时允许开启
- **GIVEN** 全项目没有主链路用例，没有阻塞项
- **WHEN** 执行 `openlogos layered enable`
- **THEN** 写入成功，并提示提案级验收集合只含本提案用例与受影响用例

#### AC-LAYERED-CMD-14：`disable` 只写一个字段，未开启时零写入
- **GIVEN** 分层已开启
- **WHEN** 执行 `openlogos layered disable`
- **THEN** `verify.layered.enabled` 为 `false`，其他内容不变，退出码 0，提示分层收窄已关闭、提案级验收恢复为项目原有的验收范围；提示不把它说成全量
- **AND** 项目配置了按模块限定范围时：关闭并提交后新建一个只改其中一个模块的提案，其验收仍只执行该模块的用例，与提示相符
- **AND** `verify.layered` 不存在或 `enabled` 已是 `false` 时再次执行：不写文件，退出码 0，说明当前未开启
- **AND** 配置无法解析、`verify` 或 `verify.layered` 不是对象时：以 1 退出，字节不变；主链路小节写错不妨碍关闭

#### AC-LAYERED-CMD-15：能审批的宿主上经宿主原生审批执行
- **GIVEN** Claude Code 会话，AI 发起 `openlogos layered enable` 或 `openlogos layered disable`
- **THEN** 权限模式为 `default` / `acceptEdits` 且为独立调用时，guard 交宿主对这一次调用弹出审批，提示文字说明该命令会开启或关闭分层验收（关闭的提示写「恢复为项目原有的验收范围」，不写全量）；其他权限模式、字段缺失、非交互运行、复合形态或内嵌形态一律阻断，提示用户在终端自行执行；有无活跃提案、任何生命周期下结论相同
- **AND** `openlogos layered status` 不受限
- **AND** Cursor 上同口径；既有受限命令（`ignore`、`exempt`、`approve`、`accept`、带 `--force-promote` 的 `deploy`）的结论与提示不变

#### AC-LAYERED-CMD-16：不能审批的宿主上 AI 不能执行开关
- **GIVEN** AI 经 qoder、workbuddy 或 zcode 发起 `openlogos layered enable` 或 `openlogos layered disable`
- **THEN** 适配层拒绝，提示用户在终端执行；initial 生命周期的项目同样拒绝；配置文件不变
- **AND** `openlogos layered status` 不被这条规则拒绝

#### AC-LAYERED-CMD-17：生成指令按宿主能力说明做法，任何生命周期都有
- **GIVEN** `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md，项目生命周期分别为 initial、launched、mixed
- **THEN** 三种项目的生成结果都含一段说明，且只出现一次：开启或关闭分层验收不需要立案；在 Claude Code 与 Cursor 中直接执行命令并经宿主审批；在其他宿主中 AI 不得执行，请用户在终端执行；查看状态用 `openlogos layered status`。中英文各一份；既有的「保护范围配置」条目文字不变；重复 sync 零变化

#### AC-LAYERED-CMD-19：项目的 guard 不是当前版本时拒绝写入
- **GIVEN** 全局 CLI 已升级，一个此前初始化的项目还没有重新 sync：项目内的 guard 是旧版本，不认识开关命令
- **WHEN** 在该项目执行 `openlogos layered enable` 或 `openlogos layered disable`
- **THEN** 以 1 退出，提示先在本项目执行 `openlogos sync`；配置文件字节与修改时间不变
- **AND** `openlogos layered status` 照常执行，并报告项目不具备开关保护，给出的原因与涉及的路径和 `enable` 拒绝时给出的相同
- **AND** 同步戳有效、但某个宿主的注册入口缺失或 guard 文件被改动时（Claude Code、Cursor，以及 Qoder、WorkBuddy、ZCode 的插件注册），`status` 同样报告不具备开关保护，`enable` / `disable` 同样拒绝；`status` 不会在这种状态下显示可以直接开启
- **AND** 执行 `openlogos sync` 之后：项目内的 guard 对这两条命令按 AC-LAYERED-CMD-15 交宿主审批，命令可以执行
- **AND** 从未 sync 过的项目（包括刚 `init` 的项目）、guard 文件被改动或注册条目缺失的项目同样拒绝

#### AC-LAYERED-CMD-18：进入本机全局安装态
- **GIVEN** 本提案部署到 `test` 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.32`，与部署回执、源码候选版本一致；全局 CLI 在一次性项目中可执行三个子命令，并能在普通提案的提案级验收之后报告已收窄与未收窄

### 非目标

- 提供 `shared_paths`、`main_path_max` 的写入命令。这两项决定哪些改动扩大到全量、主链路上限是多少，仍经提案修改。
- `enable` 检查测试入口是否已经适配。未开启时 verify 不注入清单，无从观察。
- 把 `openlogos select-tests` 并入 `layered` 命令族。
- 改变 qoder / workbuddy / zcode 对 `ignore` / `exempt` / `approve` 的既有判定。
- 为 Codex / OpenCode 新建命令拦截机制。
- RunLogos 的入口（显示状态、按钮调用开启命令），另行提出。
- 官网文档页，公开发布时统一补。

### 已知限制

- Codex / OpenCode 没有命令拦截，AI 在这两个宿主上执行开关命令不会被工具层阻止，只由生成指令约束。
- 「已收窄」的含义是「上一次验收没有收到集合外的结果」。执行了集合外的测试文件、但没有上报其结果的测试入口，verify 无从得知，`status` 同样报告已收窄。
- `status` 只判读最近一次提案级验收。最近一次扩大到全量、只读了旧结果或没有启动测试命令时报告无法判断；要得到结论需要再做一次未扩大到全量的提案级验收。
- 入口没有按清单选文件时，开启后验收照常进行，只是不省时。
- 全局 CLI 升级后，每个项目第一次使用开关命令之前要先执行一次 `openlogos sync`；这项检查只确认项目内的 guard 是当前版本，不代替宿主审批。
- 关闭分层后恢复的是项目原有的验收范围，不一定是全量：配置了按模块限定范围的项目仍按模块执行。
- `enable` / `disable` 写入时配置文件按两空格缩进重新序列化，键的顺序与取值不变。

### 追溯

- 功能规格：§2.113。
- 场景：`core-S13-verify-results.md`「S13 分层验收的开启与自检（layered-status-enable）」、`core-S09-change-management.md`「S09 分层验收开关命令受限（layered-status-enable）」。
- 规范：`spec/cli-json-output.md`「`openlogos layered` 命令组」、`spec/test-results.md`「分层验收的开启与自检」、`spec/pretooluse-guard.md`「分层验收开关命令受限」、`spec/cursor-plugin.md` §8、`spec/agents-md.md`「分层验收开关的生成指令」。
- 测试：`core-S13-test-cases.md`（UT-S13-345～369、ST-S13-65～74）、`core-S09-test-cases.md`（UT-S09-507～517）、`core-S08-test-cases.md`（UT-S08-97～100）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-385～392）。

## S13 共享路径的覆盖声明验收补充（shared-path-declared-coverage）

> 来源：用户在 0.16.32 部署后提出的优化（2026-11-28）：「在分层验收场景，改了共享文件，是否要将验收扩展到全量的这个逻辑，我觉得可以优化，只要有用例能覆盖这个共享文件就可以，全量的事情放到每天晚上的验收上去」；方案确认时进一步决定「没有指定场景的我们不覆盖，就跳过了，尽量少在提案里面跑全量」「配置的不用到全量，这个最烦，先去掉」。规则权威见功能规格 §2.114。本补充修订「S13 分层验收」中共享文件与验收配置改动的处理；未开启分层验收的项目不受影响。

### 场景定义

- **触发条件**：项目开启了分层验收，提案的改动涉及共享文件（依赖清单、锁文件、公共配置等 `verify.layered.shared_paths` 所列路径）或验收配置（`logos/logos.config.json`、`logos/logos-project.yaml`）。此前：
  - 改动一旦命中共享路径，或验收配置的相关字段有变化，提案级验收就扩大到全部用例，分层收窄失效；
  - 项目知道某个共享文件由哪些场景覆盖，但没有地方写下来；
  - 提案编写指引要求依赖或配置改动一律声明共享改动，照此立案的依赖升级总是全量；
  - 在活跃提案中开启分层，该提案的验收反而扩大到全量。
- **用户价值**：
  - 提案级验收不再因为改了共享文件或验收配置而回到全量。
  - 项目可以为共享路径声明覆盖它的场景，改动时只多跑这些场景。
  - 没有声明的共享改动不被悄悄放过：输出与报告写明哪些改动没有被针对性验证。
  - 作者仍可以明确要求某次提案级验收执行全部用例。
- **优先级**：P2
- **主路径**：项目在 `verify.layered.shared_paths` 中为共享路径写上覆盖场景 → 提案改动该路径下的文件 → `openlogos verify` 把声明的场景并入验收集合并执行，不扩大到全量 → 输出与报告列出被覆盖的文件与并入的场景 → 全量由发布级验收（`openlogos verify --release`）按日或发布前执行。

### 定义

| 概念 | 定义 |
|---|---|
| 共享路径 | `verify.layered.shared_paths` 的生效清单所匹配的文件 |
| 覆盖声明 | 共享路径条目上的 `covered_by`：改动该路径时应执行的场景 |
| 接得住 | 声明的场景在工作区测试规格中有测试用例文档，且至少有一条自动化（不带 `[manual]`）的 UT/ST |
| 有覆盖 | 改动文件匹配到的条目中，至少有一个接得住的覆盖场景 |
| 没有覆盖 | 改动文件命中共享路径但没有任何接得住的覆盖场景；或验收配置的相关字段有变化 |
| 验收配置 | `logos/logos.config.json`、`logos/logos-project.yaml`；「相关字段」按功能规格 §2.96.3.1 |
| 既有基础集合 | 本提案用例 ∪ 提案声明与 delta 触及的受影响场景的用例 ∪ 主链路用例 |
| 要求全量 | 提案「受影响场景」段写 `shared_change: true` |

### 验收条件

#### AC-SHARED-COV-01：共享路径条目可以带覆盖声明
- **GIVEN** 分层开启的项目，`verify.layered.shared_paths` 中既有字符串条目，也有 `{ path, covered_by }` 形态的条目
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** 生效的共享路径清单包含全部合法条目的路径；带覆盖声明的条目另行列出其路径与覆盖场景；没有非法字段

#### AC-SHARED-COV-02：条目逐项校验，写错的条目不影响其他条目
- **GIVEN** `shared_paths` 中一个条目的 `covered_by` 写错，另一个条目为自定义路径声明了场景 S13，提案只改后一个路径下的文件，S13 没有其他入选来源
- **WHEN** 执行 `openlogos verify --format json`
- **THEN** S13 的自动化用例被执行；警告 `layered_config_invalid` 指出写错条目的位置；写错条目的路径仍作为没有覆盖声明的共享路径保留。`path` 不合法的条目被丢弃并同样被指出。`shared_paths` 不是数组时使用缺省清单

#### AC-SHARED-COV-03：没有覆盖声明的共享改动不扩大到全量，并被写明
- **GIVEN** 分层开启、声明可用的提案，改动了一个命中共享路径、没有覆盖声明的文件（如缺省清单中的 `package.json`）
- **WHEN** 执行 `openlogos verify --format json`
- **THEN** 扩大级别为未扩大，验收集合为既有基础集合，不并入额外用例；警告 `layered_shared_change_unverified` 列出该文件；`layers.shared_paths.uncovered` 含该文件；验收报告写明该改动没有被针对性验证、由发布级验收覆盖；门禁结论与退出码不因警告改变

#### AC-SHARED-COV-04：有覆盖声明时并入声明的场景并执行
- **GIVEN** 共享路径条目声明由场景 SXX 覆盖，SXX 不在既有基础集合中；提案改动了该路径下的文件
- **WHEN** 执行 `openlogos verify --format json`
- **THEN** 扩大级别为未扩大；SXX 的全部自动化用例进入验收集合并被执行；`layers.affected.scenarios` 中 SXX 的来源含 `shared_path`；`layers.shared_paths.covered` 含该文件与 SXX；没有 `layered_shared_change_unverified` 警告

#### AC-SHARED-COV-05：同一文件同时匹配带声明与不带声明的条目
- **GIVEN** 一个改动文件同时匹配一个带覆盖声明的条目与一个不带声明的条目
- **WHEN** 执行 `openlogos verify`
- **THEN** 按有覆盖处理：声明的场景并入，不为该文件给出未验证警告

#### AC-SHARED-COV-06：多个改动文件各自判断
- **GIVEN** 提案同时改动一个有覆盖的共享文件与一个没有覆盖的共享文件
- **WHEN** 执行 `openlogos verify`
- **THEN** 前者的覆盖场景并入并执行；后者列入未验证警告；整体不扩大到全量

#### AC-SHARED-COV-07：声明接不住时按没有覆盖处理
- **GIVEN** 条目声明的场景不存在，或存在但没有任何自动化用例
- **WHEN** 提案改动该路径下的文件并执行 `openlogos verify`
- **THEN** 不扩大到全量；警告 `layered_coverage_declaration_unusable` 指明是哪个条目、哪个场景与原因；该文件若因此没有任何接得住的场景，列入未验证警告；同一条目上其余接得住的场景照常并入

#### AC-SHARED-COV-08：验收配置的相关字段变化不扩大到全量
- **GIVEN** 提案改动了 `logos/logos.config.json` 或 `logos/logos-project.yaml` 的相关字段（如测试命令、模块划分），这两份文件没有被 `shared_paths` 列出
- **WHEN** 执行 `openlogos verify --format json`
- **THEN** 不扩大到全量；该文件列入未验证警告，种类为验收配置，并写明文件与字段。只有无关字段变化时不扩大、不警告。改动文件已经取得、只是读不到该文件在提案起点的内容时，同样只列入警告并写明读取失败；取不到提案起点或改动文件清单时按 AC-SHARED-COV-10 全量

#### AC-SHARED-COV-09：验收配置文件被 `shared_paths` 列出时与其他共享路径同样处理
- **GIVEN** `shared_paths` 中列出了 `logos/logos.config.json`
- **WHEN** 提案改动该文件（任何字段）并执行 `openlogos verify`
- **THEN** 带覆盖声明时并入声明的场景；不带时列入未验证警告；都不扩大到全量

#### AC-SHARED-COV-10：仍然扩大到全量的三类情形
- **GIVEN** 分层开启的项目
- **WHEN** 没有活跃提案，或提案起点不可用，或提案声明 `shared_change: true`
- **THEN** 提案级验收执行全部自动化用例，原因分别为 `no_active_change`、`base_ref_unavailable`、`shared_change_declared`；不给出未验证警告

#### AC-SHARED-COV-11：常规依赖升级与作者要求全量各有填报规则
- **GIVEN** 项目的依赖清单由场景 S13 覆盖；同一提案只升级依赖
- **WHEN** 按提案编写指引填写 `shared_change: false` 后验收；再把它改为 `true` 后验收
- **THEN** 前者执行 S13 与既有基础集合；后者执行全部用例。`openlogos change` 脚手架对 `shared_change` 的注释、change-writer 的填报规则与规范文字一致：`true` 表示作者要求全量，依赖与构建、运行、测试配置的改动不必因此写 `true`

#### AC-SHARED-COV-12：评估不可用的提案不被共享改动拖回全量
- **GIVEN** 多模块项目，模块 A、B 都声明了路径；提案属于 A，声明 `assessment: unknown`、`shared_change: false`
- **WHEN** 依次验收三种改动：① 只改模块 A 的普通文件；② 另改验收配置的测试命令，或另改一个没有覆盖声明、未归属任何模块的共享文件；③ 另改一个未归属任何模块、覆盖声明指向模块 B 某场景的共享文件，该场景至少有一条自动化用例不在 ① 的集合中
- **THEN** 三次的扩大级别都是按模块；② 的执行集合与 ① 相同并多一条未验证警告；③ 的执行集合等于 ① 的集合与该场景自动化用例的并集，模块 B 其余用例不执行

#### AC-SHARED-COV-13：其余使模块范围不可用的原因照旧
- **GIVEN** AC-SHARED-COV-12 的项目与提案
- **WHEN** 另改一个未归属任何模块、也不命中共享路径的文件；或项目未启用按模块限定范围
- **THEN** 扩大到全量，原因含 `module_scope_unavailable`

#### AC-SHARED-COV-14：在活跃提案中开启分层，开关的变化本身不触发全量
- **GIVEN** 分层未开启的项目中已有活跃提案
- **WHEN** 执行 `openlogos layered enable`，随后执行 `openlogos verify`
- **THEN** 开启命令不再给出「下一次验收会扩大到全量」的提示；开关写入造成的配置差异本身不作为扩大到全量的原因——这是本条唯一的普遍保证。该差异在输出中如何记录、是否给出未验证警告，与其他验收配置改动相同，按 AC-SHARED-COV-03、08、09、10 处理：配置文件没有被共享路径匹配时记为没有覆盖；被带覆盖声明的共享路径匹配时记为有覆盖并并入声明的场景，不给出未验证警告；提案起点不可用时全量且没有明细；提案声明 `shared_change: true` 时全量且不给出未验证警告。提案声明可用、`shared_change: false`、提案起点可用，且测试入口按清单执行并返回集合内结果时，该次验收未扩大到全量，`openlogos layered status` 报告已收窄

#### AC-SHARED-COV-15：关闭分层后仍会回落全量时保留提示
- **GIVEN** 已启用按模块限定范围的多模块项目，提案起点时分层已开启
- **WHEN** 在活跃提案中执行 `openlogos layered disable`，随后执行 `openlogos verify`
- **THEN** 关闭命令给出提示 `active_change_next_verify_full`；该次验收按未分层的规则因验收配置变化回落到全量。未启用按模块限定范围的项目、没有活跃提案、或关闭后配置与提案起点相同时，不给这条提示

#### AC-SHARED-COV-16：提案没有改动共享路径与验收配置时输出不变
- **GIVEN** 分层开启的提案，改动不涉及共享路径与验收配置
- **WHEN** 执行 `openlogos verify --format json`
- **THEN** 输出中没有 `layers.shared_paths`，没有本补充新增的警告，受影响场景的来源只有 `declared`、`delta`；验收报告没有「共享路径改动」一段

#### AC-SHARED-COV-17：切片 checkpoint 与发布级验收
- **GIVEN** 分层开启的多切片提案，改动了有覆盖声明的共享文件
- **WHEN** 执行 `baseline` 范围的切片 checkpoint、`owned` 范围的切片 checkpoint、发布级验收
- **THEN** `baseline` 范围的基线部分包含覆盖场景的用例；`owned` 范围不变；发布级验收不读取共享路径与覆盖声明，执行全部用例

#### AC-SHARED-COV-18：进入本机全局安装态
- **GIVEN** 本提案的代码已验收通过
- **WHEN** 以 0.16.33 部署到本机测试环境
- **THEN** 全局 `openlogos --version` 为 0.16.33；全局 CLI 在一次性项目中表现出 AC-SHARED-COV-03、04、07、08、10 的行为，`openlogos layered status` 显示覆盖声明

### 非目标

- 不按运行时覆盖率自动推导「文件 → 用例」。
- 不提供调度：按日执行发布级验收由 CI 或宿主负责。
- 不把「该提交有发布级通过结论」设为环境晋级的前置条件（另行提出）。
- 不改未开启分层验收时按模块限定范围的回落规则。
- 不为本仓的共享路径填写覆盖声明，不改本仓配置。

### 已知限制

- 没有覆盖的共享改动与验收配置改动，在提案级只由既有基础集合把关；回归要到下一次发布级验收才会被发现。发布级验收目前没有调度，也不是部署的前置条件。
- 覆盖声明由人维护，写少了同样漏测。
- 默认行为改变影响已开启分层验收的存量项目：升级到 0.16.33 后，不改配置，改动依赖清单、锁文件与验收配置也不再触发全量。
- 0.16.32 及更早的 CLI 遇到对象形态的条目会丢弃整张自定义共享路径清单（缺省清单内的路径多跑，自定义路径少跑且没有提示）。使用对象形态条目要求参与该项目验收的 CLI 均不低于 0.16.33；回滚 CLI 之前先把对象条目改回字符串形态。

## S09 guard 事后检查排除 OpenLogos 运行时目录验收补充（guard-runtime-state-exempt）

> 来源：Team 需求池 openlogos #10「guard 事后检查把 logos/.runtime 写入误算到只读命令，并给出会破坏 watcher 的 restore 建议」（转自 RunLogos 需求 #21；Windows 机 2026-11-23 实测）。规则权威见功能规格 §2.115。

### 场景定义

- **触发条件**：launched 项目在 Claude Code 或 Cursor 中执行命令期间，OpenLogos 的 archive-watch（Windows）在后台写 `logos/.runtime/archive-watch/v1/` 下的协议文件。此前：
  - 这些文件在一般项目中未被忽略，受保护判定为「未被忽略的新文件」；
  - 事后检查把它们的变化归到当时的命令头上，只读命令也得到越界报告与 blocking error；
  - 报告附带 `restore` 建议，照做会把 watcher 的协议文件改回旧内容，破坏 archive 的握手。
- **用户价值**：只读命令不再被误报；不再收到会破坏 watcher 的恢复建议；真正的越界写入照常被发现。
- **优先级**：P1
- **主路径**：sync 到 0.16.34 → 命令执行期间 watcher 写入 `logos/.runtime/` → 事后检查不报告这些变化 → 同期其他受保护变化照常报告。

### 定义

| 概念 | 定义 |
|---|---|
| 运行时状态 | 项目根相对路径等于 `logos/.runtime` 或以 `logos/.runtime/` 开头 |
| 保护范围来源 | 任意层级的 `.gitignore`、git 目录下的 `info/exclude`、`core.excludesFile` 指向的项目内文件 |
| 升级前的状态 | 0.16.34 之前的引擎写下、sync 后仍存在的待报告项、溢出项与未关闭的执行记录 |

### 验收条件

#### AC-GUARD-RT-01：只读命令期间的运行时状态写入不报告
- **GIVEN** launched、无活跃提案的 git 项目，已 sync 到当前引擎
- **WHEN** 执行一条只读命令，期间 `logos/.runtime/archive-watch/v1/instances/` 下有文件被新建、修改或删除
- **THEN** 事后检查不产生报告、不返回 blocking error、不给出 `restore` 建议；待报告队列与去重表中没有这些路径

#### AC-GUARD-RT-02：同期其他受保护变化照常报告
- **GIVEN** 同 AC-GUARD-RT-01
- **WHEN** 同一次命令期间既有运行时状态的写入，又改动了一个已跟踪的源码文件
- **THEN** 只报告源码文件，并给出它的 `restore` 建议；报告与建议中不出现运行时状态的路径

#### AC-GUARD-RT-03：运行时目录下的保护范围来源照常报告
- **GIVEN** 项目把 `core.excludesFile` 配置为 `logos/.runtime/excludes`
- **WHEN** 同一次命令期间 watcher 改写其实例文件，命令本身改写 `logos/.runtime/excludes`
- **THEN** 前者不报告；后者照常报告并给出 `restore` 建议

#### AC-GUARD-RT-04：升级前已排队的运行时状态项不再送达
- **GIVEN** 待报告队列与溢出目录中各预置一条运行时状态项和一条普通受保护文件项（旧引擎写下的格式）
- **WHEN** 当前引擎在 SessionStart、Stop 或 shell 结束时送达
- **THEN** 只送达普通受保护文件项及其 `restore` 建议；运行时状态项不送达、从队列中移除，不产生新的报告。去重表中旧引擎写下的运行时状态条目在下一次持锁保存时被清除，普通条目原样保留并照旧去重；只剩旧去重条目时，任意命令（含免快照的只读命令）结束后即被清除——该命令结束前等待状态锁，最长为过期锁判定时限加常规等锁时限；仅当存活进程持锁超过这一时限时，状态锁合同优先：不在锁外改写去重表，本次以 0 结束并在 stderr 说明延期，清除延至持锁方释放后的下一次持锁保存。无法取得 git 上下文（git 查询失败）时不做筛除：待报告项、溢出项与去重条目原样保留，待之后取得上下文的持锁操作再判定，保护范围来源与 git 元数据（含项目内 `core.hooksPath`）不因此被误删

#### AC-GUARD-RT-05：未关闭的旧执行记录不报告运行时状态
- **GIVEN** 一条升级前建立、仍未关闭的执行记录，其基线含运行时状态与普通受保护文件
- **WHEN** 当前引擎补查或关闭这条记录，期间两者都有变化
- **THEN** 只报告普通受保护文件

#### AC-GUARD-RT-06：事前判定与目录归属结论不变
- **GIVEN** 混合生命周期项目，`logos/.runtime/` 所在目录归属 initial 模块，其中一个受保护文件归属 launched 模块
- **WHEN** 分别对该目录与该文件执行事前判定（Bash 可确定目标、文件工具写入）
- **THEN** 结论与引入前相同；文件工具对 `logos/.runtime/` 下文件的直接写入照旧按受保护判定处理

#### AC-GUARD-RT-07：Cursor 同样生效
- **GIVEN** Cursor 项目
- **WHEN** `afterShellExecution` 期间运行时状态与受保护源码文件都有变化
- **THEN** 只报告源码文件

#### AC-GUARD-RT-08：进入本机全局安装态
- **GIVEN** 本提案代码已验收通过
- **WHEN** 以 0.16.34 部署到本机测试环境
- **THEN** 全局 `openlogos --version` 为 0.16.34；一次性项目 sync 后，项目内托管的事后检查引擎表现出 AC-GUARD-RT-01、02、03 的行为

### 非目标

- 不把 `logos/.runtime/` 加进托管 `.gitignore` 区块。
- 不把 `logos/.runtime/` 升为不可豁免的 guard 自有状态。
- 不迁移 archive-watch 的协议路径。
- 不改受保护判定、事前判定与按模块生命周期的目录归属判定。

### 已知限制

- 事后检查不再观察 `logos/.runtime/` 下普通文件被 AI 经 Bash 改写的情形（如伪造 archive-watch 的请求或实例文件）；文件工具的直接写入与可确定目标的 Bash 写入仍由事前判定处理。
- 只覆盖 `logos/.runtime/`；其他工具或进程在项目内的后台写入仍按原规则归到当时的命令。
- 项目 sync 到新引擎之前，误报照旧。

## S43 部署前要求发布级验收通过验收补充（release-gate-and-shared-coverage）

> 来源：Team 需求池 openlogos #12「环境晋级前要求该提交有发布级验收通过的结论」，为提案 shared-path-declared-coverage（0.16.33）有意留下的后续工作。规则权威见功能规格 §2.116 与 `spec/environments.md` §16；本仓发布入口见部署方案「本仓 prod 发布（release-gate-and-shared-coverage）」。

### 场景定义

- **触发条件**：0.16.33 起，分层验收中共享文件与验收配置的改动在提案级不再扩大到全量，全量回归只由发布级验收（`openlogos verify --release`）承担。但发布级验收既不是部署前置，也没有调度，提案级漏掉的回归可以一路进入生产。用户为某个环境（通常是生产）在登记表中写入 `require_release_pass: true` 后，有人或 AI 要把某个提交部署到该环境时。
- **用户价值**：进入该环境的每个提交都先在本机跑过一次全量回归并 PASS；`--auto` 全自动运行遇到这道门会停下，而不是绕过；不需要人手记着「发布前先跑全量」。
- **优先级**：P1
- **主路径**：用户在登记表中为 prod 写入 `require_release_pass: true`；AI 或用户执行 `openlogos deploy --env prod`；请求提交没有发布级 PASS 时，CLI 以结构化错误给出原因与要执行的命令；在该提交上执行 `openlogos verify --release` 并 PASS 后，再次部署通过检查，部署记录写明所依据的发布级运行。

### 验收条件

#### AC-REL-GATE-01：登记表配置与校验
- **GIVEN** 登记表中 prod 配置了 `deploy` 与 `require_release_pass: true`
- **WHEN** 执行 `openlogos env check`
- **THEN** 通过；`require_release_pass` 不是布尔值、写在未配置 `deploy` 的环境上，或以 YAML 转义等非普通键名写法书写时，`env check` 与 `deploy` 均以 `ENV_FIELD_INVALID` / `ENV_REGISTRY_INVALID` 拒绝；写为 `true` 的环境是受门环境，`require_release_pass: false` 本身不使环境成为受门环境

#### AC-REL-GATE-02：没有发布级 PASS 时零执行停下
- **GIVEN** prod 写有 `require_release_pass: true`，请求提交 X 在本机平台上没有有效的发布级 PASS（没有任何发布级结论、X 最近一次发布级结论为 FAIL、X 只有其他平台的结论，或只有其他提交的结论）
- **WHEN** 执行 `openlogos deploy --env prod --ref X`
- **THEN** 以 `DEPLOY_RELEASE_UNVERIFIED` 结束，退出码 1，零执行、零写入；details 给出原因（`no_conclusive_run` / `latest_failed` / `other_platform_only` / `other_commit_only`）、请求提交、平台、最近一次相关运行（没有时为 null）与需执行的命令 `openlogos verify --release`；判据与 `openlogos verify --release --check --commit X` 相同，两者对同一提交的结论一致

#### AC-REL-GATE-03：有发布级 PASS 时照常部署并留痕
- **GIVEN** X 在本机平台上最近一次有结论的发布级运行为 PASS
- **WHEN** 执行 `openlogos deploy --env prod --ref X`
- **THEN** 通过本项检查，按既有流程部署；本次 deploy 记录与 JSON 输出带 `release_run_id`，等于所依据的发布级运行；未写本字段的环境，deploy 记录与输出不出现 `release_run_id`

#### AC-REL-GATE-04：锁外提前报错、锁内复核
- **WHEN** 部署通过锁外检查后、取得环境锁之前，X 在本机平台上出现一次更新的、结论为 FAIL 的发布级运行
- **THEN** 取得环境锁后、执行脚本 / 触发 CI / 登记未决记录之前重新判定，以 `DEPLOY_RELEASE_UNVERIFIED`（原因 `latest_failed`）零执行结束

#### AC-REL-GATE-05：与晋级、审批的先后与 dry-run、回滚、agent 方式
- **THEN** 同一环境同时配置多道门时，依次做晋级检查、发布级验收检查、审批检查，任一失败即停；`--dry-run` 执行锁外检查，通过时 plan 给出将依据的 `release_run_id`，不取环境锁、不写任何文件；`--rollback` 不做本项检查；agent 方式在开始时完成检查，未决记录携带 `release_run_id`，`--complete` / `--abandon` / `--reconcile` 不重新检查

#### AC-REL-GATE-06：不提供越过开关，`--auto` 下为硬停点
- **THEN** `openlogos deploy` 没有越过本项检查的参数；`--force-promote` 只越过晋级检查，不越过本项；`deploy-done --env` 对写有 `require_release_pass: true` 的环境以 `DEPLOY_DONE_GATED_ENV` 拒绝；`--auto` 下本项未通过时部署停在「发布级验收未满足」，AI 不得以修改登记表、换环境或版本、改用手工部署或 `deploy-done` 绕过；执行 `openlogos verify --release` 以满足本项，按 verify 既有的授权规则处理

#### AC-REL-GATE-07：门禁配置受 guard 保护
- **GIVEN** `logos/environments.yaml` 中出现 `require_release_pass` 字段名
- **WHEN** AI 以 Edit / Write 或可确定写入目标的 Bash 修改或删除该文件
- **THEN** 按「已配置门禁的环境登记表」处理：Claude Code 在 `default` / `acceptEdits` 下由宿主弹出审批，其他模式阻断；与 `promote_from`、`require_approval`、`manual_acceptance` 相同

#### AC-REL-GATE-08：未写本字段零回归
- **GIVEN** 没有登记表，或登记表中没有任何环境写 `require_release_pass`
- **WHEN** 执行 `env list`、`env show`、`env check`、`status`、`deploy`、`deploy-done`、`smoke` 的 `--format json`
- **THEN** 输出、退出码与账本字节与引入前逐字一致；不出现 `require_release_pass`、`release_run_id`、`DEPLOY_RELEASE_UNVERIFIED`

#### AC-REL-GATE-09：发布级运行使用锁文件选出的依赖
- **GIVEN** `openlogos verify --release` 执行测试命令
- **THEN** 测试命令的环境中有 `OPENLOGOS_VERIFY_LEVEL=release`；提案级运行不注入该变量，行为逐字不变。本仓测试命令的前置步骤在该变量为 `release` 时先在 `cli/` 按锁文件执行 `npm ci`：锁文件已变而工作目录仍是旧依赖时，本次运行使用新安装的依赖；安装失败时本次发布级运行不能得到 PASS

#### AC-REL-GATE-10：本仓实际发布入口核验同一提交的证据
- **GIVEN** 本仓 prod 按入库声明 `scripts/repo-release-policy.json` 配置了 `require_release_pass: true`
- **WHEN** 经推送 tag 触发 npm 发布，或执行官网部署脚本
- **THEN** npm 发布工作流在 `npm publish` 之前从注释 tag 说明取出发布级运行记录，判定 tag 指向的提交在声明的发布平台上为 PASS，否则失败且不发布；官网部署从已核验 SHA 的隔离检出构建并上传，工作区中未提交的修改不进入产物，该 SHA 没有本机发布级 PASS 时不构建、不上传；只发布官网时同样经 prod 过门，上传结束后按实际结果关闭未决记录，下一次部署可以取得 prod。CI 失败时按 npm 的实际发布结果恢复：确认未发布（含 `check-tag` 失败）时不删除、不复用原 tag，重试以新 patch 版本取得新的 SHA、`deploy_id` 与 tag；确认已发布、只是下游验证或分发失败时，保留原 tag、SHA 与制品续跑同一版本未完成的任务，npm 不重复发布，完成后以同一 `deploy_id` 记账。发布按固定提交进行：`openlogos deploy --env prod --channel version --ref <SHA>` 的未决记录、发布级运行与 tag 指向同一 SHA。干净检出中经 `node scripts/release-gate.mjs apply` 应用声明后，`env show prod` 显示该门禁已启用、`verify.layered.shared_paths` 为空清单；本机清单与本仓旧清单逐项相同时，`apply` 把它迁移为空清单，再次运行不写文件；任一文件冲突时两个文件都保持原值；全局 CLI 不能识别该字段时，发布准备（`release-gate.mjs preflight`）失败并提示先升级

#### AC-REL-GATE-11：0.16.35 安装态
- **THEN** 本机全局安装的 OpenLogos 为 0.16.35（本次批准的目标版本），在一次性项目中对写有 `require_release_pass: true` 的环境，`env show` 显示该门禁，没有发布级 PASS 时拒绝部署且零写入，执行一次发布级验收 PASS 后同一提交可以部署

## S27 环境与分层问题不计入修复迭代验收补充（verify-precheck-not-loop-iter）

> 来源：Team 需求池 openlogos #11「verify 环境预检失败与用例分层错误被计入正式修复迭代，补好环境后可能直接撞上 loop-exhausted」。规则权威见功能规格 §2.117、`spec/flow-spec.md`「loop 计数」「收敛公式」、`spec/test-slice-manifest.md` §7 与 `spec/cli-json-output.md`「`LOOP_ITERS` 免计次原因与验收历史字段 `formal_final_before`」。

### 场景定义

- **触发条件**：活跃提案的 implement loop 已激活，`openlogos verify` 因为环境预检拒绝（`verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid`）或用例分层错误（`case_tier_mismatch`）判 Gate FAIL 时。0.16.35 及之前，这类 FAIL 与真实用例失败一样向提案的 `LOOP_ITERS` 追加一行，消耗修复预算；只剩最后一次预算时，补好环境重新驱动会先停在 `gate:implement:loop-exhausted` 硬红线上。
- **用户价值**：环境没准备好、验收要求没声明或用例分层错误这类修复 Agent 改代码消除不了的问题，不消耗修复预算，也不会让循环误判为耗尽或误判为已收敛；补好环境后可以直接再验，真实失败照常计次。
- **优先级**：P1
- **主路径**：用户在启用自愈循环的提案中执行 `openlogos verify`，预检发现缺少已声明的环境变量，Gate FAIL、写 `VERIFY_FAIL`，`LOOP_ITERS` 不追加；用户补齐环境后重新验收，按真实结果计次与出环。

### 验收条件

#### AC-LOOP-PRECHECK-01：四种原因不追加 `LOOP_ITERS`
- **GIVEN** 活跃提案（launched 模块）的 implement loop 已激活
- **WHEN** `openlogos verify`（提案级，非 `--release`）的 Gate FAIL，`gate.reason` 为 `verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid` 或 `case_tier_mismatch`
- **THEN** 提案目录 `LOOP_ITERS` 字节不变，`loop_state.iteration` 不变；Gate 结论与 `gate.reason`、`VERIFY_FAIL` 的写入与 `VERIFY_PASS` / `DEPLOY_DONE` / `SMOKE_*` 的清除、验收报告、verify JSON 与验收历史记录照常写出，与引入前相同（验收历史记录另带 AC-LOOP-PRECHECK-07 的 `formal_final_before`）

#### AC-LOOP-PRECHECK-02：真实失败与 PASS 照常计次
- **WHEN** Gate FAIL 的原因是其他取值（含 `failed_cases`、`pre_run_failed`、`test_change_set_invalid`），或 Gate PASS
- **THEN** 按引入前的规则追加 `LOOP_ITERS`（切片模式下 checkpoint PASS 与 final PASS 照旧不追加）；用例失败与分层错误同时存在时 `gate.reason` 为 `failed_cases`，照常计次

#### AC-LOOP-PRECHECK-03：只剩一次预算时环境停点不耗尽
- **GIVEN** `iteration = max_iters − 1`，最近一次计入预算的验收为 FAIL
- **WHEN** verify 以四种原因之一 FAIL，随后补齐环境再次 verify
- **THEN** 环境停点前后 `iteration` 相同、`escalated=false`，`next` 不给出 `gate:implement:loop-exhausted`；补齐环境后的那次验收按真实结果计次（真实失败使 `iteration = max_iters` 并照常升级）

#### AC-LOOP-PRECHECK-04：以账本末行判绿的路径不被旧 PASS 放行
- **GIVEN** 活跃提案的收敛以 `LOOP_ITERS` 末行判绿（`until: tests_green`，或 `code_slices_green` 的无切片 / 无 manifest 回退路径），账本末行为 pass
- **WHEN** 随后一次 verify 以四种原因之一 FAIL
- **THEN** 账本不变、提案目录有 `VERIFY_FAIL`，`converged=false`，不出环；补齐环境重新验收 PASS 后 `VERIFY_FAIL` 被清除，按既有规则出环

#### AC-LOOP-PRECHECK-05：升级判定只看正式结果
- **THEN** `escalated = iteration ≥ max_iters ∧ ¬正式收敛`，正式收敛只读计入预算的正式验收结果，不读 `VERIFY_FAIL`；出环（`converged=true`）须正式收敛且本次结果没有撤销出环资格。上限情形一：账本为 fail、pass 且 `iteration = max_iters`，再遇四种原因之一 FAIL → `converged=false`、`escalated=false`，补齐环境重新验收 PASS 后出环。上限情形二：最近一次正式验收为 FAIL 且 `iteration ≥ max_iters` → `escalated=true`，之后的四种原因 FAIL 不改变耗尽状态

#### AC-LOOP-PRECHECK-06：切片 final 路径的正式结果取自验收历史
- **GIVEN** 有切片且 manifest 有效的活跃提案，全部切片已确认并勾选，`iteration ≥ max_iters`，随后一次真实 final 验收 PASS（切片模式下 final PASS 不追加账本行，账本行数不变）
- **WHEN** 再遇四种原因之一 FAIL（`VERIFY_PASS` 被删除）
- **THEN** `converged=false`、`escalated=false`，可以重新验收；补齐环境重新 final PASS 后出环。对照：最近一次正式 final 为 FAIL 且 `iteration ≥ max_iters` 时保持 `escalated=true`

#### AC-LOOP-PRECHECK-07：正式 final 证据、`formal_final_before` 与写入顺序
- **THEN** 切片 final 路径的正式 final 结果按以下规则取：
  - 提案目录有 `VERIFY_PASS` 时为 pass；
  - 否则 `VERIFY_FAIL` 的内容是一个 `run_id`，且中央索引 `logos/resources/verify/history/<run_id>.json` 或提案运行目录 `logos/changes/<slug>/verify-runs/<run_id>/record.json` 中有该次本提案免计次记录时，取其 `formal_final_before`；
  - 否则为 fail。
- 切片 final 路径的出环要求 `VERIFY_PASS` 存在且 `VERIFY_FAIL` 不存在。
- 免计次运行依次执行三步：写两处历史（带 `formal_final_before`）→ 写内容为本次 `run_id` 的 `VERIFY_FAIL` → 撤销 `VERIFY_PASS`。其他 FAIL 照旧写空的 `VERIFY_FAIL`。具体情形：
  - **无历史中断重试**：验收历史中没有本提案记录、真实 final PASS 留有 `VERIFY_PASS` 时遇四种原因之一 FAIL，该次记录 `formal_final_before="pass"`，`converged=false`、`escalated=false`；在写完历史、改标记之前中断后重试，结果相同。
  - **双标记中断**：写完 `VERIFY_FAIL`、撤销 `VERIFY_PASS` 之前中断时，重试前读取状态为 `converged=false`、`escalated=false`。
  - **中央索引漏写**：一次真实 final FAIL 使 `iteration ≥ max_iters` 而中央索引漏写时，`VERIFY_FAIL` 为空文件，按规则判 fail，`escalated=true`。
  - **分支同步、增量修正**：`openlogos branch sync` 或 `merge --amend` 清除 `VERIFY_PASS` 与 `VERIFY_FAIL` 后，证据失效，`converged` / `escalated` 与引入前一致（已达上限时 `escalated=true`），须重新验收。之后再遇免计次 FAIL 且两处历史均写入失败时，仍为 `escalated=true`，同步前的旧记录不重新生效。

#### AC-LOOP-PRECHECK-08：切片 checkpoint 保留尝试记录
- **GIVEN** 当前尝试切片为 A
- **WHEN** checkpoint verify 以四种原因之一 FAIL
- **THEN** `SLICE_CHECKPOINTS.jsonl` 照常追加 A 的 FAIL 尝试记录；已确认切片集合不变，下一次 `attempted_slice_id` 仍为 A；`LOOP_ITERS` 行数不变；A 之后的真实测试失败照常追加一行（`verify_mode=slice-checkpoint`、`attempted_slice_id=A`）

#### AC-LOOP-PRECHECK-09：initial 项目与发布级运行不变
- **THEN** initial 项目的循环账本计次与收敛判定与引入前逐字一致（四种原因的 FAIL 仍追加 fail 行）；`openlogos verify --release` 照旧不写 `LOOP_ITERS`，其历史记录不带 `formal_final_before`；没有活跃提案时不写 `formal_final_before`

#### AC-LOOP-PRECHECK-10：0.16.36 安装态
- **THEN** 本机全局安装的 OpenLogos 为 0.16.36（本次批准的目标版本）；在一次性项目的活跃提案中，环境未就绪时 verify 不追加 `LOOP_ITERS`、历史记录带 `formal_final_before`，真实用例失败照常追加，补齐环境后 PASS 照常追加

## verify 分层验收简易档需求（layered-lite-tier）

> 来源：Team 需求池 openlogos #15「verify 简易分层验收：提案验收只跑受影响用例，全量回归移到发布前」（决策 C01～C06）。规则权威见功能规格 §2.118。本补充在分层验收（§2.109）上增加一个可选档位，并补上空集合门禁、只读的集合预览与全量回归提醒。未开启分层验收的项目行为不变；使用完整档的项目只多出「集合为空判 FAIL」一条（C06）。

### 场景定义

- **触发条件**：用户反馈，对项目做小改动时按流程每个提案都跑全部测试用例，token 与时间消耗都偏高。这些项目都没有开启分层验收，原因是现有分层验收对它们几乎用不上：
  - 提案的「受影响场景」段缺失或没写好时，范围扩大到按模块；单模块项目按模块就是全量。
  - agent 交付前自测与分层开关无关，开启分层后仍会在会话里自跑全量。
  - 算出的验收集合为空时不判失败，「没跑任何用例就通过」。
  - 提案验收变窄后，没有任何地方提示离上一次全量通过已经积累了多少提案。
- **用户价值**：
  - 一条命令开启简易档：提案验收只跑本提案用例、已识别受影响场景的用例与主链路用例，声明没写好也不退回全量。
  - 需要更省时可以只跑本提案用例。
  - 没有任何用例时验收不通过，必须补用例或声明场景。
  - agent 交付前自测只跑本次集合内的用例，清单可以只读取得。
  - 随时看得到当前代码线上还有几个提案没有被发布级通过覆盖。
- **优先级**：P1
- **主路径**：`openlogos layered status` 查看是否就绪 → 按「按清单选文件的测试入口」接入测试入口 → `openlogos layered enable --lite`（宿主审批）→ 提案推进：agent 交付前从 `openlogos layered status --format json` 读清单并自测 → `openlogos verify` 只执行集合内用例 → 报告与 `openlogos status` 给出全量回归提醒 → 发布前 `openlogos verify --release`。

### 定义

| 概念 | 定义 |
|---|---|
| 档位 | `logos/logos.config.json` 的 `verify.layered.tier`：`full`（完整档，缺省）或 `lite`（简易档）。只在分层开启时起作用 |
| 只跑本提案用例 | `verify.layered.proposal_only`（布尔，缺省 `false`）；只在简易档下生效 |
| 本提案用例 C、受影响场景 AS、受影响用例 A、主链路用例 MP、提案集合 P | 沿用 §2.109.5、§2.109.6 的定义 |
| 声明不可用 | 提案「受影响场景」段的状态为 `missing`、`invalid`、`unknown` 或 `scenario_unknown`（§2.109.4） |
| 提案起点不可用 | 不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达或差异计算失败（§2.96.6 的同一判定） |
| 集合为空 | 分层开启、未扩大到全量，且提案集合 P 没有任何用例 |
| 集合预览 | `openlogos layered status --format json` 的 `plan`：此刻运行提案级 verify 将执行的用例清单，只读 |
| 当前代码线 | 当前 HEAD 提交及其全部祖先提交 |
| 当前平台 | `<process.platform>-<process.arch>`，与发布级验收记录的平台同一取法 |
| 全量回归提醒 | 当前代码线、当前平台上，有过提案级通过、但还没有被发布级通过覆盖的提案数及其依据 |
| 存量项目 | 测试命令直接运行测试框架（如 `vitest run`、`pytest`）、没有接入按清单选文件入口的项目 |

### 验收条件

#### AC-LAYERED-LITE-01：未开启或使用完整档的项目行为不变

- **GIVEN** 一个项目，`verify.layered.enabled` 为 `false`（或缺省），或为 `true` 且 `tier` 缺省或为 `full`
- **WHEN** 执行 `openlogos verify`，提案集合不为空
- **THEN** 未开启时不输出 `layers`，验收范围与 0.16.36 相同；完整档下的验收集合、门禁结论与原因代码与简易档相同（0.16.39 起两个档位的集合规则一致，见「分层验收声明与起点不可用判失败、批准方案时间需求」）
- **AND** 配置中写了 `proposal_only: true` 而 `tier` 不是 `lite` 时，该字段不生效

#### AC-LAYERED-LITE-02：`enable --lite` 写入档位
- **GIVEN** 一个已 sync、没有阻塞项的项目
- **WHEN** 执行 `openlogos layered enable --lite`
- **THEN** `verify.layered.enabled` 为 `true`、`tier` 为 `"lite"`，配置中没有 `proposal_only`；其他键及其顺序与取值不变
- **AND** 执行 `openlogos layered enable --lite --proposal-only` 时另写入 `proposal_only: true`
- **AND** 简易档项目执行不带参数的 `openlogos layered enable` 时，`tier` 写回 `"full"` 并移除 `proposal_only`；此前没有档位字段的项目执行同一命令时只有 `enabled` 变化，不新增 `tier` 键
- **AND** `--proposal-only` 不带 `--lite` 时按用法错误以 1 退出，不写文件
- **AND** `openlogos layered disable` 只把 `enabled` 写为 `false`，保留 `tier` 与 `proposal_only`
- **AND** 配置已经是本次请求的档位时不写文件，以 0 退出

#### AC-LAYERED-LITE-03：简易档的提案集合

- **GIVEN** 简易档已开启，有活跃提案（layered-two-tier-scope 修改）
- **WHEN** 执行 `openlogos verify`
- **THEN** 提案集合为「本提案用例 ∪ 主链路用例」；受影响场景的用例不执行，`layers.affected` 为空，`layers.declaration.status` 为 `not_evaluated`
- **AND** 没有主链路小节时集合只含本提案用例，不因此判 FAIL；主链路小节写错或超过上限时仍在执行预跑命令之前判 FAIL
- **AND** 完整档在同一条件下另执行受影响场景的用例（见「分层验收两档语义纠正需求（layered-two-tier-scope）」）

#### AC-LAYERED-LITE-04：声明不可用时不扩大

- **GIVEN** 简易档已开启，一个有两个场景的单模块项目，活跃提案的起点可用，「受影响场景」段缺失、未填写、写成 `unknown` 或引用了不存在的场景，且没有声明 `shared_change: true`
- **WHEN** 执行 `openlogos verify`
- **THEN** 不扩大范围，也不按「本提案用例 + 已识别场景」验收：在执行任何预跑命令之前判 FAIL，`gate.reason` 为 `layered_declaration_unusable`（0.16.39 起，取代 0.16.37 的「不扩大、只给警告 `layered_declaration_not_expanded`」）
- **AND** 输出照常给出声明的状态与具体问题
- **AND** 同一项目改用完整档时结论相同，不再扩大到按模块

#### AC-LAYERED-LITE-05：仍为全量的三种情形

- **GIVEN** 简易档已开启（含 `proposal_only`）
- **WHEN** 没有活跃提案；或提案声明 `shared_change: true`
- **THEN** 验收集合为全部自动化用例，扩大级别为 `full`，原因代码分别为 `no_active_change`、`shared_change_declared`，与完整档相同
- **AND** 提案起点不可用（不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达或差异计算失败）且没有声明 `shared_change: true` 时，不再扩大到全量，在执行预跑命令之前判 FAIL，`gate.reason` 为 `layered_base_ref_unavailable`（0.16.39 起；标题沿用原名，三种情形中的「提案起点不可用」已改判失败）

#### AC-LAYERED-LITE-06：只跑本提案用例

- **GIVEN** 任一项目（layered-two-tier-scope 修改：`--proposal-only` 已删除）
- **WHEN** 执行 `openlogos layered enable --lite --proposal-only`；或配置中残留 `proposal_only: true` 时执行 `openlogos verify`
- **THEN** 前者按用法错误以 1 退出、不写文件，错误信息说明该参数已删除；后者的执行集合只由 `tier` 决定，`proposal_only` 不生效，并给出警告 `layered_proposal_only_ignored`（见 AC-LAYERED-TWO-TIER-05、06）

#### AC-LAYERED-LITE-07：集合为空判 FAIL
- **GIVEN** 分层已开启（简易档或完整档），活跃提案未扩大到全量，提案集合没有任何用例
- **WHEN** 执行 `openlogos verify`
- **THEN** 门禁 FAIL，原因 `layered_set_empty`；不执行任何预跑命令、不读取结果文件；报告写明原因，并提示补充或修改测试用例，或在「受影响场景」段声明场景
- **AND** 不写 `VERIFY_PASS`
- **AND** 结果文件不存在（项目从未生成过结果）与已有旧结果文件两种情况下，门禁原因、验收报告与验收历史的结果来源都相同；不以「没有测试结果」中止
- **AND** 扩大到全量时与分层未开启时不适用这一条

#### AC-LAYERED-LITE-08：切片 checkpoint 的基线部分
- **GIVEN** 简易档已开启，一个多切片提案，切片清单的范围为 `baseline`
- **WHEN** 执行某一片的 checkpoint
- **THEN** 基线部分按简易档的受影响用例与主链路用例计算；声明不可用时不扩大
- **AND** `proposal_only` 为 `true` 时基线部分为空，只验收已确认切片与本片的 owned 用例
- **AND** 范围为 `owned` 的清单不受档位影响

#### AC-LAYERED-LITE-09：开启前自检按目标档位判断主链路
- **GIVEN** 一个主链路用例条数超过上限（或主链路小节写错）的项目
- **WHEN** 执行 `openlogos layered enable --lite --proposal-only`
- **THEN** 开启成功，主链路问题作为提示给出，不拒绝
- **AND** 之后执行 `openlogos layered enable --lite` 或不带参数的 `openlogos layered enable` 时被拒绝并列出主链路问题，配置文件不变
- **AND** `openlogos layered status` 按配置中的实际档位给出主链路两项是阻塞项还是提示

#### AC-LAYERED-LITE-10：只读的集合预览
- **GIVEN** 分层已开启，有活跃提案
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** 输出 `plan`：档位、是否只跑本提案用例、扩大级别及原因、此刻运行提案级 verify 将执行的用例清单；清单与随后执行的 `openlogos verify` 的执行集合相同
- **AND** 命令不执行预跑命令，不写验收历史、切片 checkpoint 与任何文件
- **AND** 多切片提案的清单只含当前切片可执行的用例，后续切片尚未实现的用例单独列出、不在清单内；扩大级别为 `full`、范围为 `owned` 时同样如此
- **AND** 分层未开启或没有活跃提案时 `plan` 为 `null`

#### AC-LAYERED-LITE-11：交付前自测只跑集合内的用例
- **GIVEN** 分层已开启的项目，agent 按 code-implementor 技能实现一个提案或一个切片
- **WHEN** 交付前自测
- **THEN** 技能要求从 `openlogos layered status --format json` 的 `plan` 读取清单，只运行清单内用例对应的测试，不自跑全量；不得为取得清单运行 `openlogos verify`
- **AND** 自测始终以清单为准，扩大级别不覆盖清单
- **AND** 自测的范围以用例为单位：清单内的用例与清单外的用例（如后续切片的用例）写在同一个测试文件时，技能要求经已接入的测试入口执行，或用框架能精确定位单条用例的选择器执行，不得以整文件执行代替；实际只有清单内的用例被执行
- **AND** 已接入的测试入口在选不出文件时会改为执行原测试命令（如清单内用例的编号在运行时拼出）。技能要求在执行入口之前先用只读的 `openlogos select-tests --format json` 确认这一轮会收窄；不会收窄时不执行入口，改用单条用例选择器，或报告具体原因并停止这次自测。这种情形下清单外的用例（含后续切片的用例）始终没有被启动。正式 verify 的既有回退规则不变
- **AND** 分层未开启时技能的既有自测规则不变

#### AC-LAYERED-LITE-12：全量回归提醒按提交覆盖关系计数
- **GIVEN** 分层已开启的 git 项目，验收历史中有若干提案级与发布级记录
- **WHEN** 计算全量回归提醒
- **THEN** 依据记录取「当前平台、门禁 PASS、提交等于当前 HEAD 或是其祖先」的发布级记录中最新的一条
- **AND** 对每个提案，先筛出当前代码线上的提案级 PASS 记录，再取最近一次；它的提交等于依据记录的提交或是其祖先时算已覆盖，否则算未覆盖
- **AND** 该提案级记录的提交号与依据记录相同时，按那次验收采集的业务工作区状态判断：业务工作区干净算已覆盖；有业务改动算未覆盖；无法确认（0.16.37 之前的记录）算未覆盖并单独标出
- **AND** 业务工作区状态与发布级验收用同一口径：未跟踪且未忽略的文件算改动，verify 自己更新的验收产物不算。业务工作区干净、只有受版本控制的验收报告被 verify 更新时，同一提交上的发布级通过消除该提案的未覆盖；唯一的业务改动是未跟踪的新源码文件时，同一提交上此前的发布级通过不消除
- **AND** 一条当前代码线记录都没有的提案单独列出，不计入未覆盖数
- **AND** 另一分支上不包含该提案提交的发布级 PASS、另一平台的发布级 PASS，都不消除当前代码线上的未覆盖；另一分支上同一提案较晚的提案级 PASS 也不消除
- **AND** 当前代码线在本平台没有发布级 PASS 时，当前代码线上的提案全部算未覆盖，并说明尚无发布级通过记录
- **AND** 不是 git 仓库或祖先关系无法计算时不给出计数，并说明原因

#### AC-LAYERED-LITE-13：全量回归提醒的展示
- **GIVEN** 分层已开启（任一档位）
- **THEN** 提案级验收报告、`openlogos verify --format json`、`openlogos layered status` 与 `openlogos status` 都给出全量回归提醒：未覆盖的提案数与名称、依据的发布级提交与平台，并提示用 `openlogos verify --release` 做全量回归
- **AND** 提醒不改变门禁结论与退出码
- **AND** 分层未开启时四处都不出现

#### AC-LAYERED-LITE-14：guard 的确认提示按档位区分
- **GIVEN** Claude Code 或 Cursor 中，AI 发起 `openlogos layered enable --lite` 或 `openlogos layered enable --lite --proposal-only`
- **THEN** 仍按分层开关的受限命令交宿主审批；审批提示写明将开启的是简易档、提案验收会执行哪些用例、声明不可用时不再扩大范围、全量回归须在发布前完成；带 `--proposal-only` 时写明只执行本提案用例
- **AND** 不带 `--lite` 的 `enable` 与 `disable` 的提示文字不变
- **AND** 不能保证审批的宿主（qoder、workbuddy、zcode）对带新参数的命令同样拒绝

#### AC-LAYERED-LITE-15：生成指令补充简易档命令
- **GIVEN** `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md
- **THEN** 「分层验收开关」一段写明简易档的两条命令（`openlogos layered enable --lite`、`openlogos layered enable --lite --proposal-only`）与完整档命令受同样的限制；三种生命周期视图都有，只出现一次；重复 sync 零变化

#### AC-LAYERED-LITE-16：存量项目接入后才省时
- **GIVEN** 一个测试命令直接是 `vitest run`、没有接入按清单选文件入口的项目，有两个测试文件，各自在被执行时留下一条执行记录
- **WHEN** 开启简易档后做一次只涉及其中一个用例的提案级验收
- **THEN** 门禁结论正确，但两个测试文件都留下了执行记录；`openlogos layered status` 报告入口未收窄；`enable` 的输出给出测试入口须按清单选文件的提示
- **WHEN** 按 `spec/test-results.md`「按清单选文件的测试入口」的入口模板与 vitest 配置接法接入后，再做同一次验收
- **THEN** 只有被选中用例所在的测试文件留下执行记录；`openlogos layered status` 报告入口已收窄
- **AND** `enable` 不改写项目的测试命令

#### AC-LAYERED-LITE-17：报告与验收历史记录档位
- **GIVEN** 简易档下的一次提案级验收
- **THEN** 验收报告的级别为「提案级（简易）」，并写明是否只跑本提案用例；`data.layers.tier` 为 `"lite"`；验收历史的 `layers` 摘要记录档位
- **AND** 没有档位字段的旧历史记录按完整档读取

#### AC-LAYERED-LITE-18：进入本机全局安装态
- **GIVEN** 本提案部署到 `test` 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.37`，与部署回执、源码候选版本一致；全局 CLI 在一次性项目中可开启简易档，并完成 AC-LAYERED-LITE-04～07、09、10、13、16 所述的观测

### 非目标

- jest 与 JUnit（Maven / Gradle）的测试入口适配，另立需求（openlogos #16、#17）。
- 把全量回归提醒做成门禁。需要硬约束的项目沿用部署前的发布级验收门禁（`require_release_pass`）。
- 改动缺省值：`enabled` 仍缺省 `false`，`tier` 缺省 `full`。
- 自动推断代码文件到场景的映射。
- smoke 分层。
- 让 `enable` 改写项目的测试命令，或新增测试入口的接入机制。
- 提供档位之外的 `verify.layered` 字段写入命令。

### 已知限制

- 节省多少取决于测试入口是否按清单收窄。开启只写配置；存量项目要先接入入口，`openlogos layered status` 会指出入口是否已收窄。jest 与 JUnit 项目在对应需求完成前门禁结论正确，但测试仍会全量执行。
- 非 git 项目、guard 缺 `baseRef` 的旧提案开启简易档后仍为全量。
- 简易档下声明不可用时，未被识别的受影响场景不会被回归，要到发布级验收才会发现问题；只跑本提案用例时同场景的既有用例也不回归。
- 全量回归提醒只看本机可读的验收历史与本地 git 对象：提案级记录的提交号是依据记录提交的严格祖先时按已覆盖处理，即使那次验收时有业务改动，也不核对那些改动最终是否进入了被覆盖的提交。0.16.37 之前的验收记录没有业务工作区状态，提交号与依据记录相同时按未覆盖处理。
- Codex / OpenCode 没有命令拦截，开关命令只由生成指令约束（既有限制）。

### 追溯

- 功能规格：§2.118；修改 §2.109.2、§2.109.7、§2.109.10、§2.113.1、§2.113.2、§2.113.6。
- 架构：`core-01-architecture-overview.md`「60.8 简易档」。
- 场景：`core-S13-verify-results.md`「S13 分层验收简易档：提案级集合、空集合与全量回归提醒（layered-lite-tier）」、`core-S09-change-management.md`「S09 分层验收开关的档位参数（layered-lite-tier）」、`core-S11-status.md`「S11 status 的全量回归提醒（layered-lite-tier）」。
- 规范：`spec/test-results.md`「分层验收简易档（layered-lite-tier）」、`spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」、`spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」、`spec/agents-md.md`「分层验收开关的生成指令」。
- 技能：`skills/code-implementor/SKILL.md`。
- 测试：`core-S13-test-cases.md`「S13 分层验收简易档测试（layered-lite-tier）」、`core-S09-test-cases.md`「S09 分层验收开关的档位参数测试（layered-lite-tier）」、`core-S11-test-cases.md`「S11 status 全量回归提醒测试（layered-lite-tier）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.37 分层验收简易档安装态 smoke」。

## change-lint 合法 delta 误拒修复需求（fix-change-lint-delta-false-rejects）

> 来源：Team 需求池 openlogos #19「change-lint 把非 OpenAPI 的 api JSON 和只加列的 SQL 迁移 delta 判为无效，提案无法合并」、#18「change-lint 拒绝跨模块提案更新其他模块的页面原型（只接受 core-NN 前缀）」（决策 C01～C07）。规则权威见功能规格 §2.119。本补充只修正三处准入判据：以前被拒的合法 delta 现在受理，以前通过的 delta 结论不变；不新增命令、参数、配置项与错误码。

### 场景定义

- **触发条件**：markdown6 的提案 device-login-limit（openlogos CLI 0.16.36）在合并前被 `openlogos change-lint` 的三条判词卡住，提案内没有合规写法：
  - 为 `logos/resources/api/` 下已有的非 OpenAPI JSON（本机命令的 JSON Schema、追溯表）写整文件替换 delta，报「openapi 必须是受支持的 3.0.x 或 3.1.x」。
  - 只含 `ALTER TABLE … ADD COLUMN …` 与 `CREATE INDEX …` 的 SQL 迁移 delta，报「缺 CREATE TABLE」；补上建表后又依次要求主键、约束、索引。
  - 归属 `core` 模块的提案需要更新已有的手机端原型 `mobile-01-app-prototype.html`：声明它报 `prototype_basename_invalid`，不声明又报 `prototype_extra`。
- **用户价值**：
  - api 目录下不是 OpenAPI 的 JSON 可以正常更新。
  - 给已有表加列、加约束、加索引的迁移可以作为独立文件合并，不必为过检查加一张用不到的表。
  - 跨模块的提案可以更新其他模块已有的页面原型，原型不再与规格脱节。
- **不变的部分**：
  - 声明了 `openapi` 的文档、api 目录下的 YAML、含建表语句的 SQL，校验与现在相同。
  - 原型文件名仍只允许 basename、扩展名 `.html`、清单内唯一，声明清单与产出文件必须一致。
  - 错误码仍是 `non_markdown_delta_invalid`、`prototype_basename_invalid`、`prototype_extra`。
- **主路径**：用户或 AI 按技能指引写出 delta → `openlogos change-lint` 受理 → `openlogos merge` 以同一结论落盘。

### 验收条件

以下「受理」指 `openlogos change-lint` 不因该 delta 报违规，且 `openlogos merge` 对同一份 delta 给出相同结论并把控制行之后的原始字节写入目标；「拒绝」指 `change-lint` 以所述错误码报违规（exit 2），`merge` 不落盘。

#### AC-LINT-DELTA-01：未声明 openapi 的 api JSON 只查重复键与语法

- **GIVEN** 项目的 `logos/resources/api/` 下已有一份未声明 `openapi` 字段的 JSON，提案为它写整文件替换 delta，替换内容同样未声明 `openapi`、没有重复键、语法合法
- **WHEN** 运行 `change-lint` 与 `merge`
- **THEN** 受理；目标文件的字节等于 delta 控制行之后的原始字节，没有重排或重新序列化

#### AC-LINT-DELTA-02：根不限类型，含 paths 字段的普通 JSON 不被当成 OpenAPI

- **GIVEN** 三份未声明 `openapi` 的 api JSON delta：根为数组的追溯表（如 `[{"id":"cmd-1"}]`）；把已有 schema `{}` 整份替换为布尔 schema `false`；含顶层 `paths` 字段的追溯表（如把 `{"paths":["docs/login"]}` 更新为多一项）
- **WHEN** 运行 `change-lint` 与 `merge`
- **THEN** 三份都受理，目标文件字节等于替换内容的原始字节

#### AC-LINT-DELTA-03：重复键与语法错误仍拒绝

- **GIVEN** 未声明 `openapi` 的 api JSON delta 含重复键（包括数组元素内的重复键），或不是合法 JSON
- **WHEN** 运行 `change-lint`
- **THEN** 以 `non_markdown_delta_invalid` 拒绝，并指出位置

#### AC-LINT-DELTA-04：声明了 openapi 的文档照旧按 OpenAPI 校验；已有 OpenAPI 文件不能靠删掉声明逃过

- **GIVEN** 两种情形：① 替换内容的根对象声明了 `openapi` 但不合规；② 目标文件现有内容声明了 `openapi`，替换内容没有声明
- **WHEN** 运行 `change-lint`
- **THEN** 两种都以 `non_markdown_delta_invalid` 拒绝；① 的判词与 0.16.37 相同，② 的判词说明目标原本是 OpenAPI 文档、替换内容必须保留 `openapi` 声明

#### AC-LINT-DELTA-05：YAML、编排 JSON 与受控根 JSON Schema 的结论不变

- **GIVEN** api 目录下不是 OpenAPI 的 YAML / YML delta；根为数组的编排 JSON delta（`logos/resources/scenario/`）；根为数组的 `spec/schema/*.json` delta
- **WHEN** 运行 `change-lint`
- **THEN** 三者都仍被拒绝，判词与 0.16.37 相同

#### AC-LINT-DELTA-06：含建表语句的 SQL delta 五项检查照旧

- **GIVEN** SQL delta 含 `CREATE TABLE` 语句
- **WHEN** 运行 `change-lint`
- **THEN** 仍依次检查建表、主键、约束、索引、迁移与回滚语义，缺任一项以 `non_markdown_delta_invalid` 拒绝；方言层（SQLite 隔离执行、PostgreSQL 语法解析、MySQL 降级留痕）与 0.16.37 相同

#### AC-LINT-DELTA-07：增量迁移作为新文件被受理

- **GIVEN** 一份新建的 SQL delta，不含 `CREATE TABLE` 语句，含至少一条 `ALTER TABLE` 或 `CREATE [UNIQUE] INDEX` 语句，并写有迁移与回滚说明
- **WHEN** 运行 `change-lint` 与 `merge`
- **THEN** 受理，不要求建表、主键、约束与索引；项目中已有的建表文件字节不变
- **AND** 既不含建表语句、也不含 `ALTER TABLE` 与 `CREATE [UNIQUE] INDEX` 语句的 delta，或缺迁移与回滚说明的增量迁移，仍被拒绝

#### AC-LINT-DELTA-08：按可执行语句判定，注释与字符串里的关键字不算

- **GIVEN** 一份新建的加列迁移，注释里写有「no CREATE TABLE needed」，可执行语句只有一条 `ALTER TABLE`
- **WHEN** 运行 `change-lint`
- **THEN** 按增量迁移受理，不进入建表五项检查
- **AND** 确实含 `CREATE TABLE` 语句却缺主键的 delta 仍报「缺主键」

#### AC-LINT-DELTA-09：注释按项目的数据库方言识别

- **GIVEN** 项目方言为 MySQL：① 加列迁移的 `#` 注释里写有 CREATE TABLE 字样；② 唯一的迁移语句写在无版本号的可执行注释 `/*! ALTER TABLE … */` 里
- **WHEN** 运行 `change-lint`
- **THEN** ① 按增量迁移受理；② 该语句被识别为迁移语句，按增量迁移受理

#### AC-LINT-DELTA-10：MySQL 带版本号的可执行注释按声明的目标版本判断

- **GIVEN** 同一份文本：一条无条件的 `ALTER TABLE` 加列语句，加一条 `/*!80400 CREATE TABLE device_log (id INTEGER) */`
- **WHEN** 项目分别声明数据库版本 8.0、声明 8.4、没有声明版本
- **THEN** 声明 8.0：按增量迁移受理；声明 8.4：按建表 delta 检查并因缺主键被拒；没有声明：按增量迁移受理，`warnings` 中另有一条 `sql_dialect_precheck_skipped` 提示，`message` 列出取决于版本的语句
- **AND** 唯一的 `ALTER TABLE` 写在 `/*!80400 … */` 内时：声明 8.0 与没有声明版本都因没有可确认执行的迁移语句被拒，声明 8.4 时受理
- **AND** 判断只比较版本号文本，不连接数据库

#### AC-LINT-DELTA-11：增量迁移不能整份替换已有的建表文件

- **GIVEN** 项目已有含建表语句的 `schema.sql`，以及同一份加列脚本
- **WHEN** 把脚本作为新迁移文件提交；另把它作为 `schema.sql` 的整文件替换提交
- **THEN** 作为新文件：受理，`schema.sql` 字节不变；作为 `schema.sql` 的替换：以 `non_markdown_delta_invalid` 拒绝，提示改为新建独立的迁移文件
- **AND** 目标本身是迁移文件（不含建表语句）时，可以用另一份增量迁移整份修订
- **AND** MySQL 项目没有声明数据库版本、已有 `schema.sql` 只用 `/*!80400 CREATE TABLE … */` 建表时：用加列脚本整份替换它仍被拒绝，原文件字节不变；同一脚本作为新迁移文件受理

#### AC-LINT-DELTA-12：SQLite 项目的增量迁移降级留痕

- **GIVEN** 项目方言为 SQLite，提案含一份符合 AC-LINT-DELTA-07 的增量迁移
- **WHEN** 运行 `change-lint`
- **THEN** 受理；不在空库里执行这份迁移；`change-lint --format json` 的 `warnings` 中有一条 `code` 为 `sql_dialect_precheck_skipped` 的提示，`message` 写明增量迁移依赖已有表、未执行 sqlite 隔离执行预检、已执行层级为 `structure`；`warnings` 每项仍只有 `code`、`message`、`fix_hint` 三个字段；`violations` 中没有它
- **AND** 同一项目的建表 delta 仍做隔离执行，并要求执行后至少有一张表和一个索引

#### AC-LINT-DELTA-13：其他已登记模块前缀的原型被受理

- **GIVEN** 项目登记了 `core` 与 `mobile` 两个模块，归属 `core` 的提案在「UI/UX 变更声明」里声明 `mobile-01-app-prototype.html` 并在页面目录产出该文件
- **WHEN** 运行 `change-lint`、原型对账与 `merge`
- **THEN** 各环节都受理；原型落入 `logos/resources/prd/2-product-design/2-page-design/mobile-01-app-prototype.html`
- **AND** 未登记前缀（如 `tablet-01-home.html`）、含路径分隔符或 `..` 的名称仍以 `prototype_basename_invalid` 或 `prototype_path_traversal` 拒绝，提示列出可用的模块前缀
- **AND** 判定函数拿不到模块清单时只接受 `core` 前缀；`logos-project.yaml` 无法解析时，完整的 `change-lint` 仍先以 `module_unresolved` 退出（既有行为）

#### AC-LINT-DELTA-14：技能指引与 CLI 结论一致

- **GIVEN** 同一份普通追溯表 JSON 与同一份独立的 SQLite 增量迁移
- **WHEN** 分别按 api-designer、db-designer、change-writer 的指引产出 delta，再经 `change-lint` 与按 merge-executor 的 `merge`
- **THEN** 技能不要求把追溯表写成完整 OpenAPI，也不要求迁移文件建表或在空库执行；lint 与 merge 都受理

#### AC-LINT-DELTA-16：修正已合并的提案时按首次合并前的内容判断

- **GIVEN** 目标原是普通 JSON `{}`；同一提案先把它整份替换为合规的 OpenAPI 文档并合并，随后把 delta 修正为布尔 schema `false` 再次合并
- **WHEN** 对修正后的提案运行 `change-lint` 与 `merge`
- **THEN** 受理，最终字节为 `false`——与不经中间一步、直接提交 `false` 的结论和最终字节相同
- **AND** SQL 一侧同理：目标原是迁移文件，首次合并改成建表文件，随后修正为另一份增量迁移，受理
- **AND** 首次合并之前就是 OpenAPI 文档或建表文件的目标，修正时仍按 AC-LINT-DELTA-04、11 拒绝

#### AC-LINT-DELTA-15：进入本机全局安装态

- **WHEN** 本提案部署到本机 test 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.38`，与部署回执、源码候选版本一致；全局 CLI 在一次性项目中完成 AC-LINT-DELTA-01、02、04、07、08、11、13 的受理与拒绝

## 分层验收声明与起点不可用判失败、批准方案时间需求（layered-decl-fail-and-flow-timeline）

> 来源：Team 需求池 openlogos #20「分层验收：『受影响场景』声明不可用时直接失败，不再扩大验收范围」、#14「流程标记不入库，Team 研发进度无法还原 openlogos 提案的阶段时间线」（决策 C01～C05）。规则权威见功能规格 §2.120。本补充改变已开启分层验收的项目在两类提案缺陷下的门禁结论，并让 `openlogos next --auto` 写入的 `PLAN_APPROVED` 带批准时间。分层验收未开启的项目、发布级验收的结论不变。

### 场景定义

- **触发条件**：
  - 分层验收开启后，提案的「受影响场景」声明不可用（缺段、结构无效、`assessment: unknown`、引用不存在的场景）时，完整档扩大到按模块，单模块项目即全量；简易档不扩大，只给警告。提案起点不可用时两个档位都扩大到全量。扩大不修复问题，也不要求人修复：多跑几分钟到十几分钟后验收通过，声明仍然是坏的。RunLogos 提案 layered-narrow-keep-unmapped-ids（RunLogos #56）评审时用户裁定：「分层模式下任何情况都不应回退全量，回退全量不解决问题」。
  - Team 按远端提交中的流程标记还原提案的阶段时间线；`openlogos next --auto` 放行「批准方案」门时写入的 `PLAN_APPROVED` 是空文件，任何项目都还原不出「写规格」阶段的开始时间。
- **用户价值**：
  - 提案自身的缺陷在验收时被指出并要求修正，不被多跑的用例掩盖；验收范围只由提案的声明决定。
  - 修正办法写在报告里，改好声明后重新验收即可。
  - Team 能显示每个提案「写规格」阶段从何时开始。
- **主路径**：提案进入验收 → verify 读取声明与提案起点 → 任一不可用且未声明 `shared_change: true` 时，在执行预跑命令之前判 FAIL 并给出具体问题 → 作者修正声明（或按提示处理起点）→ 重新验收按声明的范围执行。

### 定义

| 概念 | 定义 |
|---|---|
| 声明不可用 | 提案「受影响场景」段的状态为 `missing`、`invalid`、`unknown` 或 `scenario_unknown`（功能规格 §2.109.4） |
| 提案起点不可用 | 不是 git 仓库（`not_git_repository`）、guard 缺 `baseRef`（`base_ref_missing`）、`baseRef` 本地不可达（`base_ref_unreachable`）、差异计算失败或超时（`diff_failed`）（§2.96.6 的同一判定） |
| 提案级验收 | 分层开启、有活跃提案时的 `openlogos verify`，含切片 checkpoint 与 final；不含 `openlogos verify --release` |
| 批准时间 | `PLAN_APPROVED` 中的 `approved_at`，ISO 8601 时间 |

### 验收条件

#### AC-LAYERED-STRICT-01：声明不可用判 FAIL
- **GIVEN** 分层验收已开启（完整档与简易档各一次），活跃提案的起点可用，提案没有声明 `shared_change: true`
- **WHEN** 提案「受影响场景」段分别为缺段、结构无效（如 `assessment: pending`、`reason` 为空、编号重复）、`assessment: unknown`、引用了不存在的场景，执行 `openlogos verify`
- **THEN** 门禁 FAIL，`gate.reason` 为 `layered_declaration_unusable`；不执行任何预跑命令、不读取结果文件，验收历史 `result_source` 为 `"none"`，不写 `VERIFY_PASS`
- **AND** `layers.declaration.status` 为对应状态；结构无效时 `detail` 列出每个问题，引用不存在的场景时列出这些编号
- **AND** 验收报告写明具体问题，并提示修正「受影响场景」段后重新验收；说不清波及范围时声明 `shared_change: true`
- **AND** 两个档位的结论、原因代码与报告相同

#### AC-LAYERED-STRICT-02：修正声明后按声明的范围验收
- **GIVEN** AC-LAYERED-STRICT-01 中判 FAIL 的提案
- **WHEN** 把声明改为合法的 `assessment: assessed`，再次执行 `openlogos verify`
- **THEN** 不再判 `layered_declaration_unusable`；提案集合按本提案用例、受影响场景与主链路计算，扩大级别为 `none`

#### AC-LAYERED-STRICT-03：提案起点不可用判 FAIL
- **GIVEN** 分层验收已开启，提案没有声明 `shared_change: true`
- **WHEN** 提案起点分别为：guard 缺 `baseRef`；`baseRef` 指向本地不存在的提交；差异计算失败；项目不是 git 仓库，执行 `openlogos verify`
- **THEN** 门禁 FAIL，`gate.reason` 为 `layered_base_ref_unavailable`；不执行任何预跑命令，验收历史 `result_source` 为 `"none"`
- **AND** 输出给出起点的具体原因代码与明细；报告按原因给出处理办法：差异计算失败或超时时重新验收；`baseRef` 本地不可达时先取回该提交（验收本身不从远端取回）；不是 git 仓库或缺 `baseRef` 时关闭分层验收后再验收
- **AND** 不连接远端、不改写 guard

#### AC-LAYERED-STRICT-04：声明要求全量时不判这两种失败
- **GIVEN** 分层验收已开启，提案声明 `shared_change: true`（声明的其他部分可以不可用，共享标志能读出即可）
- **WHEN** 声明不可用，或提案起点不可用，执行 `openlogos verify`
- **THEN** 扩大到全量，原因 `shared_change_declared`，执行全部自动化用例；不判 `layered_declaration_unusable` 与 `layered_base_ref_unavailable`

#### AC-LAYERED-STRICT-05：不变的部分
- **GIVEN** 分别为：没有活跃提案且分层已开启；`openlogos verify --release`；分层验收未开启
- **WHEN** 执行 verify
- **THEN** 第一种照常扩大到全量（`no_active_change`）；第二种照常为全量发布级验收；第三种不输出 `layers`，范围与此前相同

#### AC-LAYERED-STRICT-06：不再按模块扩大
- **GIVEN** 分层验收已开启的任一项目
- **WHEN** 执行任意提案级验收
- **THEN** `layers.expansion.level` 只取 `"none"` 或 `"full"`，不出现 `"module"`；`layers.expansion.reasons` 只取 `no_active_change`、`shared_change_declared`；不再给出警告 `layered_declaration_not_expanded`

#### AC-LAYERED-STRICT-07：切片 checkpoint 同样判定
- **GIVEN** 有切片清单的提案，分层验收已开启
- **WHEN** 声明不可用或提案起点不可用时执行切片 checkpoint
- **THEN** 与 final 相同地在执行预跑命令之前判 FAIL，原因代码相同，不写本片的 PASS checkpoint

#### AC-LAYERED-STRICT-08：门禁原因的优先级
- **GIVEN** 同一次提案级验收同时命中多项执行前原因
- **WHEN** 执行 `openlogos verify`
- **THEN** 按「环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`」取第一个

#### AC-LAYERED-STRICT-09：修复迭代计次
- **GIVEN** 活跃提案的提案级验收
- **WHEN** 门禁原因为 `layered_base_ref_unavailable`；或为 `layered_declaration_unusable`
- **THEN** 前者不向 `LOOP_ITERS` 追加行（与环境预检类原因相同）；后者照常追加

#### AC-LAYERED-STRICT-10：集合预览给出同一原因
- **GIVEN** 分层验收已开启，活跃提案的声明不可用或起点不可用
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** `plan.gate_block` 分别为 `layered_declaration_unusable`、`layered_base_ref_unavailable`，与随后执行的 `openlogos verify` 的 `gate.reason` 相同；该命令只读，不写任何文件

#### AC-LAYERED-STRICT-11：change-lint 仍只给警告
- **GIVEN** 提案「受影响场景」段缺失，或写成 `assessment: unknown`
- **WHEN** 执行 `openlogos change-lint`
- **THEN** 仍分别给出警告 `affected_scenarios_missing`、`affected_scenarios_unknown`，不计违规、不改退出码；提示文字说明分层验收开启时提案级验收将判 FAIL；`unknown` 的提示另说明说不清波及范围时写 `shared_change: true`

#### AC-PLAN-APPROVED-AT-01：放行「批准方案」门时写入批准时间
- **GIVEN** 活跃提案处于 `ready-to-delta`，`PLAN_APPROVED` 不存在
- **WHEN** 执行 `openlogos next --auto`
- **THEN** `PLAN_APPROVED` 为一行 JSON，含 `schema: "openlogos/plan-approved@1"` 与 `approved_at`（ISO 8601，等于本次放行的时刻，误差在命令执行时长内）
- **AND** 随后 `openlogos status` / `openlogos next` 照常派生为 `delta-writing`，与此前写空文件时相同

#### AC-PLAN-APPROVED-AT-02：已存在的 `PLAN_APPROVED` 不改写
- **GIVEN** `PLAN_APPROVED` 已存在：旧版写入的空文件；或渲染面板写入的 UI provenance body（`ui_prototype_rendered`、`pages`、`hashes`）
- **WHEN** 再次执行 `openlogos next --auto`
- **THEN** 文件字节不变

#### AC-PLAN-APPROVED-AT-03：读取方的判定不变
- **GIVEN** `PLAN_APPROVED` 为 AC-PLAN-APPROVED-AT-01 写入的 JSON
- **WHEN** 读取批准记录（merge 前 UI provenance 判定、`status` 的 `plan_state`）
- **THEN** 批准记录按 `legacy` 处理，与空文件相同；`plan_state.plan_approved` 为 `true`

#### AC-LAYERED-STRICT-12：进入本机全局安装态
- **GIVEN** 本提案部署到 test 环境（本机全局 CLI）
- **WHEN** 在一次性项目中用全局 CLI 执行
- **THEN** 安装态版本为 0.16.39；AC-LAYERED-STRICT-01、03、04、05 与 AC-PLAN-APPROVED-AT-01 的行为在安装态成立

### 取代说明

以下既有验收条件中「声明不可用时扩大到按模块」「提案起点不可用时扩大到全量（`base_ref_unavailable`）」「按模块限定范围不可用时扩大到全量（`module_scope_unavailable`）」的部分，自 0.16.39 起以本节为准：AC-VERIFY-TIER-09；AC-VERIFY-LOCAL-01、02、04 中分层验收一侧的结论（按模块限定范围一侧不变）；AC-SHARED-COV-10 中「提案起点不可用」一项；AC-SHARED-COV-12、13 中分层验收扩大到按模块或全量的部分；AC-LAYERED-LITE-01、04、05 已随本变更修改。

### 非目标

- 不新增修复提案起点的命令（如重写 guard 的 `baseRef`）；报告只给出现有的处理办法。
- 不删除 `verify.layered.tier` 与 `openlogos layered enable --lite`；两个档位的集合规则从此相同，`tier` 只决定 `proposal_only` 是否生效。
- 不把 change-lint 的两条警告升为违规：change-lint 不读取分层开关，分层未开启的项目不应被拦。
- 不改 RunLogos 渲染面板写入的 `PLAN_APPROVED` body。
- 不改分层未开启时按模块限定范围（§2.96）的回落规则。

### 追溯

- 功能规格：§2.120；修改 §2.109.7、§2.109.10、§2.117.3、§2.118.2、§2.118.7。
- 规范：`spec/test-results.md`「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」、`spec/cli-json-output.md` 同名小节、`spec/change-management.md`、`spec/flow-spec.md`、`spec/agents-md.md`。
- 场景：`core-S13-verify-results.md`「S13 分层验收：声明不可用与提案起点不可用判失败」；`core-S09-change-lifecycle.md`、`core-S09-change-management.md`、`core-S35-change-lint.md` 的对应修改。
- 测试：`core-S13-test-cases.md`「S13 分层验收声明与起点不可用判失败测试」、`core-S24-test-cases.md`「S24 批准方案时间测试」、`core-S35-test-cases.md` UT-S35-231 / 236；smoke：SMOKE-core-429 起。

## 分层验收两档语义纠正需求（layered-two-tier-scope）

> 来源：Team 需求池 openlogos #22「分层验收两档语义纠正：简易版只跑『本提案 + 主链路』，完整版只把有 delta 的场景计为受影响场景」（决策 C01～C05）。规则权威见功能规格 §2.121。本补充改变已开启分层验收的项目在提案级验收时执行哪些用例：简易档只执行本提案用例与主链路用例；完整档的受影响场景只计入有 delta 的场景（另含项目共享路径覆盖声明的场景）；删除 `--proposal-only`。分层验收未开启的项目、发布级验收的结论不变。

### 场景定义

- **触发条件**：
  - 现行规则下，简易档与完整档的提案集合相同，都是「本提案用例 ∪ 受影响场景用例 ∪ 主链路用例」；`--proposal-only` 又连主链路都不跑。没有一个档位能只跑「本提案 + 主链路」。用户 2026-12-03 指出：「分层验收就两个模式：简易版和完整版。简易版就是只跑『本提案 + 主链路』，完整版会把相关场景用例跑一遍」。
  - 受影响场景包括提案「受影响场景」段声明、却没有任何 delta 的场景，其全部用例也被执行。实测 layered-decl-fail-and-flow-timeline 的提案级验收执行了 1712 条（全项目 3323 条），其中 S08、S27 两个场景只来自声明。用户要求：「写提案时就应该只声明真正受影响的场景，不应该把没有相关 delta 的场景也算进来」。
- **用户价值**：
  - 简易档的提案级验收只跑本提案用例与主链路用例，验收时间与提案规模相称。
  - 完整档只回归真正改动过规格或测试的场景；声明写多了不会拖长验收。
  - 档位只有两个，生成指令、审批提示与报告的说明都只有两种。
- **主路径**：开启分层验收（简易档 `openlogos layered enable --lite`，或完整档 `openlogos layered enable`）→ 提案进入验收 → 简易档执行本提案用例与主链路用例；完整档另执行有 delta 的受影响场景 → 报告写明本档的范围 → 发布前 `openlogos verify --release` 做全量回归。

### 定义

| 概念 | 定义 |
|---|---|
| 简易档 | `verify.layered.tier` 为 `"lite"`：提案集合 P = C ∪ MP |
| 完整档 | `verify.layered.tier` 为 `"full"` 或缺省：提案集合 P = C ∪ A′ ∪ MP |
| 有 delta 的场景 | 本提案 delta 改到该场景的场景文档，或新增、修改、删除了该场景测试用例文档中的用例（`layers.affected.scenarios[].sources` 含 `delta`） |
| 共享路径覆盖的场景 | 项目在 `verify.layered.shared_paths` 中为被本提案改动的文件配置的覆盖场景（`sources` 含 `shared_path`）；完整档按用户确认的唯一例外整场纳入 |
| A′ | 有 delta 的场景与共享路径覆盖的场景的全部自动化用例 |
| 只来自声明的场景 | 在「受影响场景」段声明、`sources` 恰为 `["declared"]` 的场景 |
| 旧字段 `proposal_only` | 0.16.37～0.16.39 的 `verify.layered.proposal_only`；本版起不生效 |

### 验收条件

#### AC-LAYERED-TWO-TIER-01：简易档只执行本提案用例与主链路用例
- **GIVEN** 简易档已开启，有活跃提案；提案在 S01 新增一条用例，声明 `scenarios: [S02]`；S01 另有既有用例；S03 的主链路小节列出 UT-S03-01
- **WHEN** 执行 `openlogos verify`
- **THEN** 按实际执行的用例 ID 核对，恰为本提案用例与主链路用例；S01 的既有用例、S02 的用例都不执行
- **AND** `layers.affected` 的 `count` 为 0、`ids` 与 `scenarios` 为空；`layers.declaration.status` 为 `not_evaluated`、`detail` 为 `null`；`layers.expansion.level` 为 `"none"`
- **AND** 验收报告写明「简易档不评估受影响场景，相关场景由完整档或发布级验收覆盖」

#### AC-LAYERED-TWO-TIER-02：简易档不读声明与提案起点
- **GIVEN** 简易档已开启，有活跃提案
- **WHEN** 提案「受影响场景」段缺失、写成 `unknown`、引用不存在的场景，或声明 `shared_change: true`；或 guard 缺 `baseRef`、`baseRef` 本地不可达、项目不是 git 仓库；执行 `openlogos verify`
- **THEN** 都不判 `layered_declaration_unusable` 与 `layered_base_ref_unavailable`，执行集合与声明可用、起点可用时相同；`shared_change: true` 不使简易档扩大到全量
- **AND** 输出没有 `layers.base_ref` 与 `layers.shared_paths`，不给出 `layered_shared_change_unverified`、`layered_coverage_declaration_unusable`
- **AND** 没有活跃提案时照常全量（`no_active_change`）

#### AC-LAYERED-TWO-TIER-03：完整档只纳入有 delta 的场景
- **GIVEN** 完整档已开启；提案 delta 改到 S01 的测试用例文档，声明 `scenarios: [S02]`；S02 中 UT-S02-01 列在主链路小节，UT-S02-02 不在
- **WHEN** 执行 `openlogos verify`
- **THEN** S01 的全部自动化用例与主链路用例执行；S02 只来自声明，不额外纳入用例：UT-S02-01 经主链路照常执行，UT-S02-02 不执行（按实际执行 ID 核对）
- **AND** `layers.affected.scenarios` 列出 S02、`sources` 为 `["declared"]`，其用例不在 `layers.affected.ids` 中；报告把 S02 列为「该声明未额外纳入用例」，不写「本次未执行」
- **AND** 项目在 `verify.layered.shared_paths` 中为某路径配置了覆盖场景 S08、本提案改动该路径而没有 S08 的 delta 时，S08 整场执行（`sources` 含 `shared_path`）

#### AC-LAYERED-TWO-TIER-04：完整档其余规则不变
- **GIVEN** 完整档已开启
- **WHEN** 声明不可用、提案起点不可用、声明 `shared_change: true`，或没有活跃提案
- **THEN** 与 0.16.39 相同：前两种在执行预跑命令之前分别判 `layered_declaration_unusable`、`layered_base_ref_unavailable`；后两种扩大到全量

#### AC-LAYERED-TWO-TIER-05：删除 `--proposal-only`
- **GIVEN** 任一项目
- **WHEN** 执行 `openlogos layered enable --lite --proposal-only`，或 `--proposal-only` 出现在任何 `openlogos layered` 子命令上
- **THEN** 按用法错误以 1 退出，不写文件，错误信息说明该参数已删除
- **AND** 执行 `openlogos layered enable --lite` 时，配置中残留的 `proposal_only` 键被删除，其他键及其顺序与取值不变

#### AC-LAYERED-TWO-TIER-06：残留的 `proposal_only` 只给警告
- **GIVEN** 配置中有 `proposal_only: true`，提案 delta 触及的场景中有一条既不属于本提案、也不在主链路的既有用例
- **WHEN** 分别在 `tier: "lite"`、`tier: "full"` 与 `tier` 缺省时执行 `openlogos verify` 与 `openlogos layered status`
- **THEN** 执行集合只由 `tier` 决定：`tier: "lite"` 不执行该用例，`tier: "full"` 与缺省执行该用例
- **AND** 三种情形都给出警告 `layered_proposal_only_ignored`，写明旧字段已忽略与实际档位
- **AND** JSON 中 `layers.proposal_only`、`config.proposal_only`、`plan.proposal_only` 保留、恒为 `false`

#### AC-LAYERED-TWO-TIER-07：切片 checkpoint 的基线部分
- **GIVEN** 分层已开启的多切片提案，切片清单的范围为 `baseline`
- **WHEN** 执行某一片的 checkpoint
- **THEN** 基线部分为「本档位的提案集合去掉本提案用例，再去掉尚未轮到的本提案用例」：简易档即主链路用例，完整档即 A′ ∪ MP
- **AND** 范围为 `owned` 的清单不受档位影响

#### AC-LAYERED-TWO-TIER-08：与按模块限定范围并存
- **GIVEN** 简易档已开启
- **WHEN** 分别为：① 项目登记两个模块、都声明了 `paths`、没有配置 `verify.modules`，guard 缺 `baseRef`；② 单模块项目配置了 `verify.modules.core`；③ 同 ①，执行 `openlogos verify --all`
- **THEN** ① 照常计算模块范围并回落 `fallback-full`，简易档集合不变、不判失败；② 不读提案起点，输出没有 `data.scope`；③ 没有起点差异调用，`data.scope.mode` 为 `"all"`、模块清单为全部已登记模块，简易档集合不变
- **AND** 三种情形下 `openlogos layered status` 的 `plan.eligible_test_ids` 与随后正式验收的执行集合相同

#### AC-LAYERED-TWO-TIER-09：集合预览
- **GIVEN** 分层已开启，有活跃提案
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** `plan.active_change` 取自 guard 的活跃提案；简易档且未启用按模块限定范围时，命令不发出提案起点差异的 git 调用；`plan.eligible_test_ids` 与随后 `openlogos verify` 的执行集合相同

#### AC-LAYERED-TWO-TIER-10：change-lint 提示只来自声明的场景
- **GIVEN** 提案「受影响场景」段为 `assessed`，`scenarios` 中有场景没有任何 delta
- **WHEN** 执行 `openlogos change-lint`
- **THEN** 给出警告 `affected_scenarios_without_delta`，列出这些场景编号；不计违规、不改退出码
- **AND** 声明的场景都有 delta 时不给出该警告

#### AC-LAYERED-TWO-TIER-11：指引与提示同步
- **GIVEN** `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md、guard 的审批提示、change-writer 技能
- **THEN** 生成指令的简易档一段写明简易档只执行本提案用例与主链路用例、完整档另执行有 delta 的受影响场景，不再出现 `--proposal-only`；`openlogos layered enable --lite` 的审批提示写明同一范围，不再有 `--proposal-only` 的提示分支；change-writer 技能要求只声明有 delta 的场景
- **AND** 「分层验收开关的生成指令（layered-status-enable）」规定的那一段逐字不变；重复 `sync` 零变化

#### AC-LAYERED-TWO-TIER-12：进入本机全局安装态
- **GIVEN** 本提案部署到 test 环境（本机全局 CLI）
- **WHEN** 在一次性项目中用全局 CLI 执行
- **THEN** 安装态版本为 0.16.40；AC-LAYERED-TWO-TIER-01、02、03、05、06、10 的行为在安装态成立

### 取代说明

以下既有验收条件中与本节不一致的部分，自 0.16.40 起以本节为准：
- AC-LAYERED-LITE-01（完整档与简易档的集合相同）、02（`--proposal-only` 的写入）、04、05（简易档下的判失败与 `shared_change: true`）、08（`proposal_only` 时基线部分为空）、09（以 `--proposal-only` 开启）、10（`plan` 给出「是否只跑本提案用例」）、14（`--proposal-only` 的提示）、15（生成指令中的第二条命令）；AC-LAYERED-LITE-03、06 已随本变更修改。
- AC-LAYERED-STRICT-01（「两个档位的结论相同」改为只适用于完整档）、02（修正后集合中的受影响场景按 A′ 计）、03、04、07、10（只适用于完整档）、06（简易档的 `layers.expansion` 同样只取 `none` / `full`）。
- AC-VERIFY-TIER 与 AC-SHARED-COV 中「声明的场景并入受影响场景」「简易档给出共享路径明细与警告」的部分：完整档只纳入有 delta 与共享路径覆盖的场景，简易档不评估受影响场景。

### 非目标

- 不删除「受影响场景」段，也不改它的格式；完整档仍用它的 `shared_change` 要求全量、仍对不可用的声明判失败。
- 不把「声明了却没有 delta」判为 change-lint 违规。
- 不改主链路的规则（上限、结构检查、偶发不放行）与共享路径覆盖声明本身。
- 不新增配置字段；档位仍用 `verify.layered.tier`。
- 不改发布级验收与分层未开启时的行为。

### 追溯

- 功能规格：§2.121；修改 §2.118.1、§2.120.6。
- 规范：`spec/test-results.md`「分层验收两档（layered-two-tier-scope）」、`spec/cli-json-output.md` 同名小节、`spec/change-management.md`、`spec/agents-md.md`、`spec/pretooluse-guard.md`。
- 场景：`core-S13-verify-results.md`、`core-S09-change-management.md`、`core-S35-change-lint.md`、`core-S32-slice-planning.md` 中的「（layered-two-tier-scope）」各节。

## 按清单选文件扩展到 jest 与 JUnit 需求（test-runners-jest-junit）

> 来源：Team 需求池 openlogos #16「select-tests 与测试入口模板支持 jest」、#17「Java 测试接入：JUnit 4/5（Maven 与 Gradle）的 reporter、选文件与入口模板」（决策 C01～C04）。规则权威见功能规格 §2.122。本补充把「S13 按清单选测试文件验收补充（select-eligible-test-files）」的入口模板扩展到 jest 与 Java；`openlogos select-tests` 命令与 vitest、pytest 的模板不变。

### 场景定义

- **触发条件**：
  - 分层验收（含简易档）与切片 checkpoint 经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 把用例清单交给测试入口，但入口模板只有 vitest 与 pytest。jest 项目开启分层后仍执行全部测试文件；0.16.31 起草时包含 jest，因 jest 的 `-t` 作用在含分组名的完整名称上、且仓库内没有验证条件而收窄掉。
  - Java 项目没有 OpenLogos reporter，结果写不进 `test-results.jsonl`，也无法按清单收窄。
- **用户价值**：
  - jest 项目只加载选中的测试文件、只执行清单内的用例。
  - Java 项目能把 JUnit 结果交给 verify，并在分层验收与切片 checkpoint 中只执行清单内的测试方法。
  - code-implementor 为这两类项目直接生成入口与配套文件。
- **主路径**：code-implementor 按测试框架生成入口与配套文件 → verify 的测试命令指向入口 → 分层验收或切片 checkpoint 注入清单 → 入口调用 `openlogos select-tests` 判定是否收窄 → jest 只加载选中文件、按叶用例本名跳过清单外用例；Java 执行项目原测试命令、由过滤器按方法本名的编号排除清单外用例 → reporter 写结果 → verify 判定。

### 定义

| 概念 | 定义 |
|---|---|
| jest 测试环境 | 模板提供的 jest 测试环境，扩展项目原测试环境，在 jest-circus 的 `run_start` 事件中按叶用例本名标记跳过 |
| 结果监听器 | 模板提供的 JUnit Platform `TestExecutionListener`，经 ServiceLoader 注册，写 `test-results.jsonl` |
| 发现后过滤器 | 模板提供的 JUnit Platform `PostDiscoveryFilter`，经 ServiceLoader 注册，已收窄时按测试方法本名的编号排除清单外方法 |
| 测试模板方法 | `@ParameterizedTest`、`@RepeatedTest`、`@TestFactory` 等在发现阶段表现为容器、执行阶段才生成调用的测试方法 |
| 上界 | 项目原测试命令本来会发现并执行的测试；Java 入口的收窄只发生在上界之内 |

### 验收条件

#### AC-TEST-RUNNERS-01：jest 入口按三种清单行事
- **GIVEN** jest 项目按模板接入入口与测试环境
- **WHEN** 分别以没有清单、空清单 `[]`、找得全的非空清单、含找不到编号的清单运行入口
- **THEN** 没有清单与找不全时执行原测试命令；空清单时不启动 jest，结果文件为零行，以 0 退出；找得全时只加载选中的测试文件

#### AC-TEST-RUNNERS-02：jest 按叶用例本名筛选
- **GIVEN** 选中文件中，分组名带清单内编号、组内另有以别的编号命名与没有编号的用例；另一个分组只含清单外用例且有 `beforeAll`；另有一个文件头声明了 `@jest-environment` 的文件，已按接入步骤指向模板环境；项目分别使用 jest 27（测试环境模块直接导出构造函数）与 jest 30
- **WHEN** 已收窄运行
- **THEN** 只有名称中第一个编号在清单内的叶用例执行；分组名带编号不会连带选中组内其他用例；只含清单外用例的分组整组跳过，其 `beforeAll` 不运行；带文件级环境声明的文件同样被筛选；两个 jest 版本结论相同

#### AC-TEST-RUNNERS-03：jest 不越出项目原有的发现范围
- **GIVEN** 含清单编号的文件被 jest 的 `testPathIgnorePatterns` 排除；在区分大小写的文件系统上，选中文件旁另有仅大小写不同的测试文件
- **WHEN** 已收窄运行
- **THEN** 被忽略的文件不被加载、其用例不执行；仅大小写不同的文件不被加载（模块顶层代码不执行）

#### AC-TEST-RUNNERS-04：Java 结果监听器写结果
- **GIVEN** JUnit 5 项目按模板放入结果监听器并注册
- **WHEN** 运行测试
- **THEN** 每个编号写一行（成功 `pass`、失败 `fail` 附 `error`、假设不成立与 `@Disabled` 为 `skip` 附 `detail`）；参数化与重复测试的多次调用合并为一行，任一次失败即 `fail`；`@TestFactory` 在生成动态用例时抛错（包括第一个动态用例之前）记该编号 `fail` 附 `error`；经入口启动时只追加，否则在测试计划开始时清空

#### AC-TEST-RUNNERS-05：Java 编号取自方法本名
- **GIVEN** 方法名 `UT_S01_01_detectProjectName`、`test_UT_S01_02_x`、`testUT_S01_03`；类名带另一个编号
- **WHEN** 上报与筛选
- **THEN** 前两者分别为 `UT-S01-01`、`UT-S01-02`；`testUT_S01_03` 不识别；类名中的编号不影响判断

#### AC-TEST-RUNNERS-06：清单外的测试模板方法不执行
- **GIVEN** 同一类中有清单内的普通测试 01 与清单外的 `@RepeatedTest(2)` 方法 02
- **WHEN** 已收窄只选 01；再只选 02
- **THEN** 只选 01 时 02 的方法体执行 0 次；只选 02 时执行 2 次，结果为一行 `UT-S01-02`

#### AC-TEST-RUNNERS-07：Maven 入口以项目原有的发现与排除规则为上界
- **GIVEN** POM 的 surefire `excludes` 排除了一个类，该类含清单内编号的方法
- **WHEN** 已收窄运行 Maven 入口
- **THEN** 入口执行项目原测试命令，不传 `-Dtest`；被排除的类的方法体从未执行

#### AC-TEST-RUNNERS-08：Gradle 入口每次都重新执行测试
- **GIVEN** Gradle 项目，同一工作区、不清理构建目录
- **WHEN** 依次以清单 01、02、02 运行 Gradle 入口
- **THEN** 每一轮都执行对应的测试方法，结果文件是本轮的结果（不会因测试任务被判定为最新而留空）

#### AC-TEST-RUNNERS-09：Java 接入前提写明且可行
- **GIVEN** 常规 Gradle 项目（Jupiter 为 `testImplementation`、launcher 为 `testRuntimeOnly`）与 JUnit 4 项目
- **WHEN** 只按规范写明的接入步骤补齐依赖、放入文件
- **THEN** 测试编译成功，结果监听器与过滤器都生效；JUnit 4 用例经 Vintage 引擎同样被上报与筛选

#### AC-TEST-RUNNERS-10：code-implementor 为 jest 与 Java 项目生成入口
- **GIVEN** code-implementor 技能
- **WHEN** 读取第四步
- **THEN** jest 项目生成 Node 入口与 jest 测试环境并修改 jest 配置；Maven / Gradle 项目生成 Node 入口、结果监听器、发现后过滤器、清单解析与注册文件并补齐测试依赖；不再写「模板只覆盖 vitest 与 pytest」

#### AC-TEST-RUNNERS-11：安全规则与 vitest、pytest 一致
- **GIVEN** 三个新入口
- **WHEN** 清单为空、编号找不全、命令不可用、一次启动的完整负载（参数中的路径加环境变量中的文件列表）超过上限
- **THEN** 与 vitest、pytest 入口相同：空清单不启动测试框架；其余情形执行原测试命令；reporter 不按清单丢弃结果

#### AC-TEST-RUNNERS-12：验收环境复用既有命令声明
- **GIVEN** 本仓 `logos/logos.config.json`
- **WHEN** 读取 `verify.requirements.commands`
- **THEN** 含 `java`、`mvn`、`gradle`；不新增检查脚本

#### AC-TEST-RUNNERS-13：进入本机全局安装态
- **GIVEN** 本提案部署到 test
- **WHEN** 读取全局安装态
- **THEN** 版本为 `0.16.41`；全局包内的 `spec/test-results.md` 含 jest 与 JUnit 的模板，与仓库同源；code-implementor 技能含新指引；经全局 CLI 的 jest、Maven、Gradle 入口在一次性项目中按清单收窄

### 非目标

- TestNG、Kotlin 测试；不接 JUnit Platform 的原生 JUnit 4 运行方式。
- jest `projects` 多项目配置；`testRunner` 不是 jest-circus 的项目。
- 修改 `openlogos select-tests` 命令；按 `pom.xml` / `build.gradle` 自动推断 verify 的测试命令。

### 已知限制

- 三个入口的 Windows 分支没有在本仓执行验证。
- Java 编号只识别 `UT_S01_01` 这类形态；`UT-JSON-3`、`ST-S27-EX-1` 这类编号无法写进方法名。
- Java 收窄不减少编译与类发现，只减少执行。Gradle 7.6 以下不在模板范围内。
- 多模块 Maven / Gradle 项目须把结果路径常量改为指向项目根的相对路径。

### 追溯

- 功能规格：§2.122。
- 场景：`core-S13-verify-results.md`「S13 按清单选文件：jest 与 JUnit（test-runners-jest-junit）」。
- 规范：`spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」。
- 技能：`skills/code-implementor/SKILL.md`、`SKILL.en.md` 第四步。
- 测试：`core-S13-test-cases.md`「S13 按清单选文件：jest 与 JUnit 测试（test-runners-jest-junit）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.41 jest 与 JUnit 入口安装态 smoke」。

## 合并目标保护需求（merged-target-protection）

> 来源：Team 需求池 openlogos #26「合并目标保护：合并后主文档漂移的防护与自愈支持」（决策 C01～C10）。规则权威见功能规格 §2.123，以及修改后的 §2.69.2、§2.69.4.6、§2.69.4.8。RunLogos #60「合并目标漂移三级自愈」的第 ②、③ 级以本需求的自动采用与 `--restore-drift` 为前置。

### 场景定义

- **触发条件**：
  - 提案合并之后，合并目标（`SPEC_MERGED.merge_baseline.targets[].path`，包括根目录 `spec/`、`skills/` 等 delta 目标，不只 `logos/resources/`）只能经增量合并改动，但 AI 在处置评审 finding 时可能直接改了主文档。
  - 现在增量合并遇到主文档与合并后 sha256 不符时一律以 `MERGE_AMEND_DRIFT` 拒绝，`status` 的 `spec_amend` 投影也报 `blocked_reason: drift`，宿主随即停下；即使直接改动与新 delta 的合并结果逐字相同、什么都不会丢。
  - `SPEC_MERGED` 只记合并后内容的 sha256，没存内容本身；delta 没变、只有主文档被改时，工具无从还原。
- **用户价值**：
  - 不丢内容的漂移自动通过，不再停下。
  - 有 delta 之外的直接改动时，可以先把改动存成补丁、再按 delta 还原，交给评审决定去留。
  - 在写入发生的那一刻就拦住或报告，AI 当场改正。
- **主路径**：合并时把合并后内容存成 git blob → AI 直接改合并目标时 guard 拒绝或事后报告 → 宿主读 `status` 的 `spec_amend` 投影 → 可采用的漂移由普通 `merge` 自动采用；不可采用的漂移由 `merge --restore-drift` 存补丁、按 delta 写回 → 评审处置补丁。

### 定义

| 概念 | 定义 |
|---|---|
| 合并目标 | 当前提案 `SPEC_MERGED.merge_baseline.targets[].path` 列出的 canonical target |
| 漂移 | 合并目标的当前字节 sha256 不等于 `after_sha256` |
| 可采用的漂移 | 漂移目标的当前字节等于以「基线 before（首次 CREATE 为空前态）+ 当前 delta」重新合成的字节 |
| 合并后内容 | 最后一次成功合并或修正写入该目标的字节；新记录存为 `after.git_blob` |
| 补丁 | 直接改动相对合并后内容的差异，存于提案目录 `reviews/drift/<修正序号>/` |

### 验收条件

#### AC-MERGED-TARGET-01：合并基线存合并后内容
- **GIVEN** git 仓库中的提案
- **WHEN** 首次合并或增量修正成功
- **THEN** `merge_baseline.targets[]` 的每一项都有 `after.git_blob`，读回字节的 sha256 等于 `after_sha256`；非 git 仓库或对象库不可写时为 `null`，合并照常成功；旧记录没有该字段时照常可读

#### AC-MERGED-TARGET-02：可采用的漂移自动采用
- **GIVEN** 已合并提案的 delta 已修改，某合并目标被直接改成与新 delta 合并结果逐字相同的内容，其余准入条件都满足
- **WHEN** 执行不带选项的 `openlogos merge <slug>`
- **THEN** 返回 `amended`；该目标不再被写入，计入修正记录的「已采用漂移」；合并记录的 `after_sha256`、`after.git_blob` 与 delta 摘要更新为本次结果；验收标记按增量修正的规则失效

#### AC-MERGED-TARGET-03：status 投影与 merge 同判
- **GIVEN** 同 AC-MERGED-TARGET-02
- **WHEN** 读取 `openlogos status --format json` 的 `spec_amend`
- **THEN** 全部漂移可采用时 `pending: true`、`blocked_reason: null`；存在不可采用的漂移时 `blocked_reason: "drift"`，并分别列出可采用与不可采用的目标

#### AC-MERGED-TARGET-04：显式还原的三种结果
- **GIVEN** 同一夹具
- **WHEN** 依次执行：无漂移且 delta 摘要未变时带 `--restore-drift`；有不可采用漂移时带 `--restore-drift`；随后再带一次；另一夹具只改 delta、主文档等于上次合并结果时带 `--restore-drift`
- **THEN** 第一次 `already-merged`、零写入；第二次 `drift-restored`，写回目标、生成补丁、验收标记失效、追加一条修正记录；第三次零写入；只改 delta 的夹具返回 `amended`

#### AC-MERGED-TARGET-05：补丁按版本独立保存
- **GIVEN** 同一目标先后两次不同的直接改动
- **WHEN** 各自以 `--restore-drift` 还原
- **THEN** 两份补丁各自保存、互不覆盖，各自的修正记录引用各自的补丁

#### AC-MERGED-TARGET-06：写回以补丁时的前态为准
- **GIVEN** 制作补丁之后、准备写回之前目标又被保存
- **WHEN** 继续执行
- **THEN** 零写入，新保存的内容保留，返回 `MERGE_AMEND_DRIFT_CHANGED` 并点名目标；合并记录不变

#### AC-MERGED-TARGET-07：部分提交时的恢复与验收标记
- **GIVEN** 两个目标 A、B，A 已写入、B 写入前被外部保存
- **WHEN** 提交 B 时发现变化
- **THEN** B 的外部内容保留；A 若仍等于本次写入的内容则回滚到写入前；SPEC_MERGED 不写入；错误结果以 `stage: "partial-commit"` 标明不是零副作用；所有已写目标都回到写入前时按备份恢复验收标记，任一已写目标无法确认回到写入前时验收标记失效；结果列出回滚、外部改动与无法确认的目标，以及本次实际清除、结束时仍缺失的标记（含恢复失败的标记）。标记清单只描述标记：调用前没有验收标记时它为空，即使有目标无法确认回滚；目标是否回滚只看回滚与无法确认的目标清单

#### AC-MERGED-TARGET-07B：自动采用的目标提交前复核
- **GIVEN** 目标 C 的漂移可采用、目标 B 需要写回
- **WHEN** B 写入之后、写合并记录之前 C 被再次保存
- **THEN** C 的新内容保留；不发布把 C 记为已采用的合并记录；B 按部分提交的规则恢复，结果点名 C。只有自动采用目标、没有待写目标时同样复核：变化发生在清除验收标记之前则零副作用；发生在清除之后则恢复标记，结果以 `markers_touched` 标明是否实际删除过标记，并列出恢复失败的标记

#### AC-MERGED-TARGET-08：按摘要是否变化选择必须读取的字节
- **GIVEN** 没有 `after.git_blob` 的旧记录，或基线 before 不可读的记录
- **WHEN** 执行 `--restore-drift`
- **THEN** delta 摘要已变时只需基线 before（或空前态）合成新结果，合并后内容不可得时补丁存当前全文、照常 `drift-restored`；摘要未变时只需合并后内容，按「`after.git_blob` → 以未变 delta 重建（基线 before 不可读时跳过）→ git 暂存区与 HEAD」的顺序取得，基线 before 不可读但有哈希相符的合并后内容时照常还原；四种来源都不可用才以 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝

#### AC-MERGED-TARGET-09：Claude Code guard 拒绝直接写合并目标
- **GIVEN** 活跃提案存在 `SPEC_MERGED`、尚未归档
- **WHEN** AI 以 Edit / Write / MultiEdit / NotebookEdit 写合并目标
- **THEN** guard 拒绝，原因给出按 delta 类别反向映射得到的 delta 文件路径（`logos/resources/test/x.md` 对应 `logos/changes/<slug>/deltas/test/x.md`）并说明由增量合并落盘；写本提案 delta、写非合并目标、提案未合并或已归档时不因本规则拒绝

#### AC-MERGED-TARGET-10：ZCode / Qoder / WorkBuddy 同判
- **GIVEN** 同 AC-MERGED-TARGET-09
- **WHEN** 经 ZCode、Qoder、WorkBuddy 的 PreToolUse 判定写合并目标
- **THEN** 与 Claude Code 的结论相同（共用测试向量）

#### AC-MERGED-TARGET-11：Bash 写入与 Cursor 的事后报告
- **GIVEN** 同 AC-MERGED-TARGET-09
- **WHEN** 经 Bash 写入合并目标，或在 Cursor 中编辑合并目标
- **THEN** 事后检查报告漂移的目标与处理办法（改 delta 并还原，或增量合并时用 `--restore-drift`）

#### AC-MERGED-TARGET-12：生成指令与技能写明规则
- **GIVEN** 任一生命周期视图与语言
- **WHEN** `openlogos init` / `sync` 生成指令，或读取 change-writer、merge-executor、code-implementor 技能
- **THEN** 都写明合并之后只改 delta、由增量合并落盘

#### AC-MERGED-TARGET-13：0.16.43 本机安装态
- **GIVEN** 本提案部署到本机 test
- **WHEN** 执行安装态 smoke
- **THEN** 全局 CLI 为 0.16.43，上述行为在一次性项目中经全局 CLI 成立

## 流程标记时间字段需求（flow-marker-timestamps）

> 来源：Team 需求池 openlogos #24「PLAN_APPROVED 标记统一带批准时间」及其 2026-12-03 补充评论（决策 C01～C07）。规则权威见功能规格 §2.124，以及修改后的 §2.120.7、§2.120.8。AC-PLAN-APPROVED-AT-01～03 不变，继续成立。RunLogos 侧的写入（渲染面板写原型确认信息、driver 写或补写 `requested_at` 与 `approved_at`）由 RunLogos 提案 plan-approved-record-approved-at 负责，不在本需求内。

### 场景定义

- **触发条件**：
  - Team 按远端提交中的流程标记还原提案时间线，要给出「写提案、批准方案、写规格、合并规格」四段时间：批准方案开始取 `PLAN_APPROVED.requested_at`，写规格开始取 `PLAN_APPROVED.approved_at`，合并规格开始取 `SPEC_MERGED.started_at`。
  - `writePlanApprovedMarker` 带原型确认信息的写入只写 `{ui_prototype_rendered, pages, hashes}`、整文件覆盖，不带 `approved_at`，已有时间会被冲掉；规格没有把时间定为所有写入方都须遵守的内容约定。
  - `openlogos merge` 写的 `SPEC_MERGED` 只有 `completed_at`，没有合并开始时刻。
- **用户价值**：以后的提案在 Team 时间线上能显示各阶段的开始时间，不再显示「—」。
- **主路径**：`next --auto` 首次批准写 `approved_at`（既有行为）→ RunLogos driver 补写 `requested_at` 并保留 `approved_at` → `openlogos merge` 首次合并在 `SPEC_MERGED` 写 `started_at` 与 `completed_at` → Team 从远端提交读取。
- **非目标**：不回填存量提案的空 `PLAN_APPROVED` 与缺 `started_at` 的 `SPEC_MERGED`；openlogos 不写 `requested_at`；openlogos 不对已存在的 `PLAN_APPROVED` 补写时间；读取方与派生不变。

### 验收条件

#### AC-PLAN-APPROVED-AT-04：带原型确认信息的写入带批准时间并保留已有时间
- **GIVEN** 调用 `writePlanApprovedMarker(dir, provenance)`，`provenance` 为 `{ui_prototype_rendered, pages, hashes}`
- **WHEN** `dir` 中 `PLAN_APPROVED` 分别为：不存在；空文件；JSON 对象且带合法 `approved_at` 与不晚于它的 `requested_at`；JSON 对象且带合法 `approved_at` 与晚于它的 `requested_at`；JSON 对象但 `approved_at` 不合法；非 JSON 内容；文件存在但读取失败
- **THEN** 写入后的 JSON 含 `provenance` 的三个字段与 `approved_at`；已有合法 `approved_at` 时沿用原值，否则为写入时刻（UTC ISO 8601）；已有合法且不晚于最终 `approved_at` 的 `requested_at` 原样保留，其余情形不写 `requested_at`；不写 `schema` 字段
- **AND** 文件存在但读取失败时不写入：报告失败，原文件字节不变
- **AND** `readPlanApproved` / `classifyProvenance` 对写入结果的判定与不带时间字段时相同

#### AC-PLAN-APPROVED-AT-05：`PLAN_APPROVED` 的内容约定写入规格
- **GIVEN** 方法论规范 `spec/flow-spec.md`、`spec/change-management.md` 与功能规格 §2.124
- **WHEN** 读取 `PLAN_APPROVED` 的内容约定
- **THEN** 约定写明：任何写入方写入时都必须带 `approved_at`（批准时刻，UTC ISO 8601）；可选 `requested_at` 为进入等待批准方案的时刻，拿不到确切时刻时省略；改写或升级已有标记时保留其中合法的 `approved_at` 及与之配对、不晚于它的 `requested_at`；读取方继续接受空文件与不带时间的 body，存在性仍是 plan-exit 已过的状态源
- **AND** 约定写明 openlogos 的 `next --auto` 只在首次批准（标记不存在）时写入，已有标记字节不变（AC-PLAN-APPROVED-AT-02），已有标记缺时间的补写由该标记的写入方在其批准事件中完成

#### AC-SPEC-MERGED-START-01：首次合并写入开始时间
- **GIVEN** 默认环境（未设置任何内部测试开关）中的活跃提案，分两种：有可合并 delta；没有 delta 的纯代码提案
- **WHEN** 执行 `openlogos merge <slug>`，记录执行前时刻 t0
- **THEN** 两种提案都生成 `type: "merge_complete"` 的 `SPEC_MERGED`，含 `started_at`（UTC ISO 8601）；t0 ≤ `started_at` ≤ `completed_at`；`test_change_set` 与 `merge_baseline` 照常存在
- **AND** `started_at` 取自命令入口的时钟采样，`completed_at` 取自记录准备阶段的另一次采样：时钟在两处返回不同时刻时，两个字段分别等于这两个时刻；两次采样相等时合法
- **AND** 第二次采样早于第一次（系统校时回拨）时，命令以 `MERGE_CLOCK_REGRESSED` 非零退出，不写规格与 `SPEC_MERGED`；随后重跑正常合并

#### AC-SPEC-MERGED-START-02：已合并后的再次调用不改写开始时间
- **GIVEN** AC-SPEC-MERGED-START-01 已合并的提案
- **WHEN** ① delta 不变再次执行 `openlogos merge <slug>`；② 修改 delta 后执行增量修正；③ 执行 `openlogos merge <slug> --restore-drift`
- **THEN** ① 结果为 `already-merged`，`SPEC_MERGED` 字节不变；②③ 写回后的 `SPEC_MERGED` 中 `started_at` 与 `completed_at` 都等于首次合并时的值；首次合并时没有 `started_at` 的旧记录在修正后仍没有该字段

#### AC-SPEC-MERGED-START-03：开始时间随事务提交归属
- **GIVEN** 活跃提案的首次合并
- **WHEN** ① 合并被准入检查拒绝，或落盘失败且确认已整批回滚；随后重跑成功；② 记录已随规格提交落盘，但提交后的清理失败、命令以非零退出；随后以相同 delta 重跑
- **THEN** ① 失败的那次不留下 `SPEC_MERGED`，重跑成功后的 `started_at` 为重跑那次命令的开始时刻；② 已落盘记录中的 `started_at` 是那次命令的开始时刻，重跑结果为 `already-merged`，不改写该时间

#### AC-FLOW-MARKER-TIME-01：进入本机全局安装态
- **GIVEN** 本提案部署到 test 环境（本机全局 CLI）
- **WHEN** 在一次性项目中用全局 CLI 执行
- **THEN** 安装态版本为 0.16.44；AC-PLAN-APPROVED-AT-01 与 AC-SPEC-MERGED-START-01 的行为在安装态成立

### 兼容性

- `SPEC_MERGED.started_at` 是可选字段；本版之前写入的记录没有它，读取方必须容忍缺失。
- 旧回归测试模式（`NODE_ENV=test` 且 `OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY=1`）写的 `type: "no_delta_spec_complete"` 标记不在本需求约定内，安装版永不走该路径。

## 提案默认环境即默认部署与规格欠账需求（default-deploy-env-and-spec-debt）

> 来源：Team 需求池 openlogos #28（「提案默认」环境的语义修订）与 #29（规格欠账：VERIFY_PROPOSAL_BUSY 未登记、S09 场景异常编号重复），决策 C01～C11。规则权威见功能规格 §2.125 与修改后的 §2.93.1；决策 D16（取代 D15 中「只决定部署到哪里、不决定是否部署」一条）。RunLogos 环境管理面板的确认文案由 RunLogos 侧配套交付（C11）。

### 场景定义

- **触发条件**：
  - 用户在环境登记表配置了 `proposal_default_env`，意图是「新提案默认要部署到该环境」；现行 D15、change-writer 技能与 `spec/environments.md` §13 却规定默认值不参与是否部署的判断，纯文档提案判为不部署，配置不生效。
  - `openlogos change` 写出的「部署影响」一律是「是 / 否」占位，不看登记表。
  - 部署决定解析只认中文「部署影响」，英文提案写的「不部署」读不到。
  - `VERIFY_PROPOSAL_BUSY` 没有写进 `spec/cli-json-output.md`；S09 两份场景文档之间有 23 个 EX 编号重复。
- **用户价值**：配置了提案默认环境的项目，新提案默认部署、不再被按惯例漏掉；不部署必须写出理由；宿主能按规范识别 BUSY 重试；S09 的 EX 引用可唯一定位。
- **主路径**：`openlogos change` 按提案模块读取默认环境 → 脚手架预填「需要部署」与 `[deploy]` 段 → change-writer 按优先顺序（用户明确指令 → 登记表默认）定稿 → 一致性门按中英文解析部署决定。

### 验收条件

#### AC-DEFAULT-DEPLOY-01：脚手架按默认环境预填
- **GIVEN** 登记表合法、配置了 `proposal_default_env: test`，且（按模块区分启用时）test 属于提案模块
- **WHEN** 执行 `openlogos change <slug>`，项目 `locale` 分别为 `zh`、`en`
- **THEN** `proposal.md`「部署影响」预填「是否需要部署：是」/「Deployment required: yes」与「影响环境：test」/「Affected environments: test」，「部署原因」为带 test 的占位说明（提示不部署时改为否并写明理由）；`tasks.md` 含 `## [deploy]` 段与一条部署到 test 的任务

#### AC-DEFAULT-DEPLOY-02：无适用默认环境时脚手架不变
- **GIVEN** 登记表不存在、非法、未配置 `proposal_default_env`，或按模块区分启用而默认环境不属于提案模块
- **WHEN** 执行 `openlogos change <slug>`
- **THEN** `proposal.md` 与 `tasks.md` 与本版之前的模板逐字相同；命令不因登记表非法而失败

#### AC-DEFAULT-DEPLOY-03：部署决定的优先顺序
- **GIVEN** 配置了适用的提案默认环境
- **WHEN** change-writer 填写提案，分别为：用户明确说「这次不部署」（含 `--auto`）；用户明确指定另一目标环境；用户没有覆盖指令（含 `--auto`）；change-writer 自己认为只改文档不必部署
- **THEN** 依次为：不部署（`source: user`，理由写入「部署原因」，最终 proposal 为否、tasks 不含 `[deploy]`）；部署到用户指定的环境（「影响环境」、「部署原因」与 `[deploy]` 任务的目标同步改为该环境，不留指向默认环境的待执行部署任务）；部署到默认环境（`source: policy`）；部署到默认环境（AI 偏好不构成覆盖，不进入待确认问题）

#### AC-DEFAULT-DEPLOY-04：中英文部署决定一致生效
- **GIVEN** 提案的「部署影响」为中文或英文（`## Deployment Impact`，字段 `Deployment required`、`Smoke required`、`Deployment reason`，取值 yes / no）
- **WHEN** 流程派生与 change-lint 读取部署决定
- **THEN** 两种语言都得到：是 + `[deploy]` → 需要部署、无冲突；否 + 无 `[deploy]` → 不需要部署、无冲突；否 + 非空 `[deploy]` → 冲突、由一致性门阻断；中文行为与本版之前逐字相同

#### AC-DEFAULT-DEPLOY-05：已有英文提案的明确决定自升级起生效
- **GIVEN** 升级前已存在、未配置默认环境的英文提案：`Deployment required: yes`、`Smoke required: no`、一条已勾选的 `[deploy]` 任务，提案已通过 verify、尚无冒烟结果，模块默认要求冒烟
- **WHEN** 升级后派生
- **THEN** 部署决定来源为 proposal、`smoke_required` 为 false；写入 `DEPLOY_DONE` 后 `proposal_step` 为 `deploy-done`（此前为 `ready-to-smoke`）

#### AC-DEFAULT-DEPLOY-06：规格欠账
- **GIVEN** 本提案合并后的规格
- **WHEN** 查阅 `spec/cli-json-output.md` 的 verify 错误码与 S09 两份场景文档
- **THEN** `VERIFY_PROPOSAL_BUSY` 已登记（`retryable: true`，历史记 aborted，不计入修复迭代、不写本次的通过或失败标记；写明共用验收报告可能已被本次预检报告覆盖、不能当作上一次验收的证据）；两份 S09 场景文档写明 EX 编号跨文档唯一、新编号取两份合计最大值 + 1；以 23 个重复编号扫描全部测试用例文档（含 smoke），未写明场景文档的引用为零

#### AC-DEFAULT-DEPLOY-07：进入本机全局安装态
- **GIVEN** 本提案部署到 test 环境（本机全局 CLI）
- **WHEN** 在一次性项目中用全局 CLI 执行
- **THEN** 安装态版本为 0.16.45；AC-DEFAULT-DEPLOY-01、02、04 的行为在安装态成立

### 非目标

- 不改登记表结构、校验与 `env` 命令输出；不改 change-lint 规则（理由由「部署原因」承载）。
- 不重新编号 S09 已有的重复 EX；不改测试用例表格行。
- 不在本仓修改 RunLogos 环境管理面板（C11，由 RunLogos 侧配套交付）。
- 默认部署不构成部署执行授权或公开发布授权。

### 追溯

- 决策：D16（新）、D15（superseded by D16）、D04（例外段修订）。
- 功能规格：§2.125、§2.93.1；规范：`spec/environments.md` §13、`spec/cli-json-output.md`。
- 场景：`core-S09-change-lifecycle.md`「S09 提案脚手架按提案默认环境预填部署影响」、`core-S41-environment-registry.md`「提案默认部署环境」。
- 测试：`core-S09-test-cases.md`「S09 提案默认环境即默认部署测试」、`core-S41-test-cases.md` UT-S41-22。

## delta 正文标题层级需求（delta-heading-depth-guidance）

> 来源：Team 需求池 openlogos #35「change-lint / merge 遇到新建文档 delta 标题过深时直接抛异常崩溃，应报违规」、#36「change-writer 新建文档模板正文重复 ADDED 标题导致锚点不唯一，且未说明标题会降两级」（决策 C01～C05）。规则权威见功能规格 §2.129。本补充让标题过深的 delta 得到可原地修复的违规，并改正 change-writer 的新建文档写法；标题重定位规则本身与未越界 delta 的合成结果不变。

### 场景定义

- **触发条件**：markdown6 的提案 download-only-desktop（openlogos CLI 0.16.48，2026-12-05）新建需求文档、S34 场景实现与 S34 测试用例，三份 delta 都踩中：
  - 需求文档 delta 只有一个 `## ADDED — <标题>` 段，正文照搬已有需求文档的写法，以 `#` 写文档标题、`#####` 写验收条件。`openlogos change-lint` 与 `openlogos merge` 以 exit 1 退出、没有 JSON 信封，错误为「Delta 正文标题重定位超出 H1-H6」。RunLogos 只能判为 lint 不可用或合并失败，看不到原因。
  - 场景实现与测试用例 delta 按 change-writer 的 S39 场景模板写：`## ADDED — <标题>` 下第一行又写同名的 `# <标题>`。合成后出现两个同名章节，change-lint 报 `delta_section_anchor_unresolvable`。
- **用户价值**：
  - 标题写得过深时，作者在 change-lint 里拿到一条普通违规：哪一段、哪个标题、原来几级、下沉后几级，以及照着改就能通过的改法。
  - 按 change-writer 的指引新建整篇文档，一次写对，不再撞上同名章节或标题越界。
- **不变的部分**：
  - 正文标题的重定位规则：正文最浅标题不深于段标题下一级时整体下沉到下一级，其余标题保持相对层级；已经更深的不动。
  - 未越界 delta 的合成结果、change-lint 与 merge 的结论。
  - 同名章节仍按 `delta_section_anchor_unresolvable` 拒绝；Markdown 整文件封装仍只在新建目标时受理。
- **主路径**：作者按 change-writer 指引写新建文档 delta → `openlogos change-lint` 受理，或对越界标题报 `delta_heading_too_deep` → 作者按 `fix_hint` 修改 → change-lint 受理 → `openlogos merge` 落盘。

### 验收条件

以下「报出」指 `openlogos change-lint --format json` 以 exit 2 输出 success envelope，`data.violations` 含所述违规码；「受理」指 change-lint 不因该 delta 报违规。

#### AC-LINT-HEAD-01：标题过深报违规而不崩溃

- **GIVEN** 新建需求文档的 delta 只有一个顶层 `## ADDED — 某需求文档` 段，正文含 `# 某需求文档` 与 `##### 正常：……`
- **WHEN** 运行 `openlogos change-lint --format json`
- **THEN** 报出 `delta_heading_too_deep`，`path` 为该 delta，`message` 写明段的 op 与锚、越界标题的文本、原级别与下沉后的级别，`fix_hint` 给出改法
- **AND** 同一份 delta 不再另报 `delta_section_anchor_unresolvable`，其余检查照常给出结论

#### AC-LINT-HEAD-02：照着修复提示改后受理

- **GIVEN** 顶层 `ADDED` 段正文为 H2、H6 两个标题（下沉后为 H3、H7）
- **WHEN** 把两个标题整体上提为 H1、H5 后运行 change-lint；再改为保留 H2、只把 H6 上提为 H5 后运行
- **THEN** 前者仍报出 `delta_heading_too_deep`（整体上提不改变层级跨度）；后者受理
- **AND** 段标题为 H6 的 `MODIFIED` 正文含任一标题时报出；把这些标题改为加粗文字后受理

#### AC-LINT-HEAD-03：修改已有章节同样检查

- **GIVEN** delta 只有一个 `MODIFIED` 段，目标是 H5 章节，正文同时含 H3 与 H4 标题
- **WHEN** 运行 change-lint 与 merge
- **THEN** change-lint 报出 `delta_heading_too_deep`；merge 以同一结论拒绝，不再出现「lint 通过、merge 才拒绝」

#### AC-LINT-HEAD-04：已合并提案的修正照常检查

- **GIVEN** 提案首次合并时把一个 H5 章节改了名；随后把该 delta 改成以原名为锚的 `MODIFIED`，正文含 H3 与 H4 标题（原名只存在于合并基线）
- **WHEN** 运行 change-lint
- **THEN** 以合并基线为原内容重新合成并报出 `delta_heading_too_deep`
- **AND** delta 与已合并内容相同时不重放检查、不报

#### AC-LINT-HEAD-05：合并拒绝时不改规格

- **GIVEN** 提案含 AC-LINT-HEAD-01 的越界 delta
- **WHEN** 运行 `openlogos merge`
- **THEN** merge 按「change-lint 未通过」拒绝；新建目标不存在、已有目标内容不变、不写 `SPEC_MERGED`

#### AC-LINT-HEAD-06：未越界的 delta 不受影响

- **GIVEN** 正文标题未越界的 `ADDED` / `MODIFIED` delta，含正文最浅标题已深于段标题下一级的写法
- **WHEN** 运行 change-lint 与 merge
- **THEN** 合成结果与结论与修复前相同

#### AC-LINT-HEAD-07：change-writer 的新建文档写法

- **GIVEN** 按 change-writer 技能新建整篇场景实现、需求文档或测试用例文档
- **WHEN** 技能指引作者写 delta
- **THEN** 技能给出两种写法：整文件封装（首行 `## ADDED — <目标路径>（新文件，整文件）`，正文标题原样保留），或章节 `ADDED`（段标题即文档标题，段内不再写同名标题，正文标题从最浅到最深最多相差 3 级）
- **AND** S39 场景模板的正文从 `## 场景目标` 写起；按模板写出的新建场景 delta 经 change-lint 受理
- **AND** 英文技能含同一条标题层级规则

#### AC-LINT-HEAD-08：进入本机全局安装态

- **WHEN** 本提案部署到本机 test 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.49`，与部署回执、源码候选版本一致；包内 change-writer 技能含新写法；全局 CLI 在一次性项目中对 AC-LINT-HEAD-01 的 delta 报出 `delta_heading_too_deep`、merge 拒绝且目标文件不存在，改用整文件封装后 change-lint 以 exit 0、`pass=true` 受理

### 追溯

- 功能规格：§2.129。
- 场景：`core-S35-change-lint.md`「S35 正文标题重定位越界（delta-heading-depth-guidance）」。
- 规范：`spec/cli-json-output.md`「change-lint 正文标题重定位越界（L4，delta-heading-depth-guidance）」。
- 技能：`skills/change-writer/SKILL.md`、`skills/change-writer/SKILL.en.md`。
- 测试：`core-S35-test-cases.md`「S35 正文标题重定位越界测试（delta-heading-depth-guidance）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.49 正文标题重定位越界安装态 smoke（SMOKE-core-462～463）」。

## 外部环境定义需求（external-env-definition）

> 来源：Team 需求池 openlogos #34「支持外部提供的环境定义与『把提案分支合入版本分支』，配合团队版本化发布」的第 1 项（决策 C00、C02～C08）。规则权威见功能规格 §2.130 与 `spec/environments.md` §17。本补充新增一个可选输入；不提供外部定义时，全部命令的行为不变。

### 场景定义

- **触发条件**：RunLogos Team 改为按版本发布，环境由 Team 定义，部署与冒烟由 Team 绑定的执行机在版本分支上执行；部署脚本、参数、冒烟用例仍从仓库读取，门禁由 Team 判定。执行机需要让 OpenLogos CLI 按 Team 的环境定义部署与冒烟，而不改写工作区里的登记表。
- **用户价值**：
  - 执行机只需提供一份外部定义文件，CLI 的全部环境相关命令就按 Team 的定义工作，版本分支不出现与提案无关的改动。
  - 仓库作者的部署脚本、参数、模块归属与本地自用环境不受影响。
  - 每次按外部定义部署都可追溯：来源、文件摘要与目标指纹都有记录。
- **不变的部分**：
  - 不提供外部定义时，全部命令的行为与输出不变。
  - 使用仓库登记表的本地流程，门禁照旧，不放松。
  - OpenLogos CLI 不依赖 Team，可以独立使用。
- **主路径**：执行机设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 指向外部定义文件 → `openlogos env list` 显示合并后的环境与来源 → `openlogos deploy --env <id>` 按合并后的定义部署，账本写明来源 → `openlogos smoke --env <id>` 冒烟。

### 验收条件

以下「外部定义」指 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 所指的 JSON 文件；「仓库登记表」指 `logos/environments.yaml`。

#### AC-ENV-EXT-01：按环境 id 合并

- **GIVEN** 仓库登记表有 `test`（带部署配置）与 `prod`（带部署配置与门禁）；外部定义有 `prod`（新的 health、版本地址与密钥名）与仓库没有的 `staging`
- **WHEN** 运行 `openlogos env list --format json` 与 `openlogos env show <id> --format json`
- **THEN** 列表中 `test` 来源为 repo，`prod` 来源为 merged，`staging` 来源为 external，data 带外部文件的路径、摘要与来源说明；详情中 `prod` 的 health、版本地址与密钥名取外部、部署配置取仓库，`staging` 没有部署配置

#### AC-ENV-EXT-02：外部定义覆盖的环境不执行仓库门禁

- **GIVEN** 仓库登记表的 `prod` 配置了 `require_release_pass: true`，外部定义覆盖 `prod`
- **WHEN** 对同一个已提交版本运行 `openlogos deploy --env prod --channel version --ref HEAD --dry-run`
- **THEN** 不报 `DEPLOY_RELEASE_UNVERIFIED`；不设外部定义时同一命令照旧报 `DEPLOY_RELEASE_UNVERIFIED`

#### AC-ENV-EXT-03：外部定义不得携带部署配置与门禁

- **GIVEN** 外部定义的某个环境写了 `deploy`、`promote_from`、`require_approval`、`require_release_pass`、`manual_acceptance` 之一，或顶层写了 `proposal_default_env`
- **WHEN** 运行 `openlogos env check --format json`
- **THEN** `data.errors[]` 报 `ENV_FIELD_INVALID`，`source` 为 external，退出码 1；`deploy` 等命令报 `ENV_REGISTRY_INVALID` 并拒绝执行

#### AC-ENV-EXT-04：外部定义无法加载时拒绝执行

- **GIVEN** 变量指向相对路径、不存在的文件或损坏的 JSON
- **WHEN** 运行 `env list`、`env check`、`deploy`、`approve` 等读环境的命令
- **THEN** 错误信封的 `error.code` 为 `ENV_EXTERNAL_INVALID`，退出码 1，零副作用；`status` 不崩溃，`environment_registry_error.code` 为 `ENV_EXTERNAL_INVALID`

#### AC-ENV-EXT-05：模块归属不被外部别名改写

- **GIVEN** 多模块项目中，模块声明用仓库别名 `preview` 指向 `staging`；外部定义删去该别名，或把它转给 `prod`
- **WHEN** 查看模块的环境归属并部署
- **THEN** 模块仍归属 `staging`，部署选择的目标模块不变，原声明不失效

#### AC-ENV-EXT-06：脱敏不被削弱

- **GIVEN** 仓库条目声明了密钥名 `A`，外部定义只写了 `B`；部署脚本输出 `A` 与 `B` 的固定占位值
- **WHEN** 执行部署
- **THEN** 部署日志、终端回显与 JSON 尾部中两者都被遮盖

#### AC-ENV-EXT-07：来源以首次受理时为准

- **GIVEN** 按外部定义发起 agent 方式部署后改动外部文件，或 CI 方式发起后不设外部定义再补记；以及 `deploy-done` 直接登记外部环境
- **WHEN** 完成补记或登记
- **THEN** 账本记录的 `environment_source`、`external_sha256`、`external_target_sha256` 是首次受理（或该次登记）时的值

#### AC-ENV-EXT-08：账本记录按来源与目标互认

- **GIVEN** 同一账本中交替使用同 id 的仓库定义与外部定义；以及外部定义先把 `staging` 指向目标 A 并部署 A1，再改指目标 B（目标指纹不同）
- **WHEN** 检查本地审批、晋级证据与回滚候选
- **THEN** 外部部署不消耗本地审批，也不作为仓库定义的晋级证据；B 首次部署后没有回滚候选，第二次部署后只能回到 B1；只改显示名或说明不开启新历史

#### AC-ENV-EXT-09：AI 指令中的硬红线

- **GIVEN** launched 项目
- **WHEN** 运行 `openlogos init` 或 `sync`
- **THEN** 生成的 AGENTS.md / CLAUDE.md 两档授权语义中含「AI 不得设置或提供外部环境定义」的硬红线（中英文），位于既有硬红线之后

#### AC-ENV-EXT-10：进入本机全局安装态

- **WHEN** 本提案部署到本机 test 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.50`，与部署回执、源码候选版本一致；全局 CLI 在一次性项目中完成 AC-ENV-EXT-01、02、04 的合并、门禁与拒绝

### 追溯

- 功能规格：§2.130。
- 场景：`core-S41-environment-registry.md`「外部环境定义（external-env-definition）」、`core-S08-sync-ai-tools.md`「生成指令中的外部环境定义硬红线（external-env-definition）」。
- 规范：`spec/environments.md` §17、`spec/cli-json-output.md`「外部环境定义（external-env-definition）」、`spec/agents-md.md`「两档授权语义的『外部环境定义』硬红线条目」、`spec/change-management.md`「外部环境定义硬红线」。
- 测试：`core-S41-test-cases.md`「外部环境定义测试（external-env-definition）」、`core-S08-test-cases.md`「生成指令『外部环境定义』硬红线测试用例（external-env-definition）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.50 外部环境定义安装态 smoke（SMOKE-core-464～465）」。

## Antigravity CLI 与 Pi Coding Agent 的项目接入和写入保护（P02，需求 #40）

### 用户目标

用户在同一仓库中切换 Google Antigravity CLI（agy）和 Pi Coding Agent（pi）时，能看到相同的 OpenLogos 规则、当前提案、可写范围和下一确认点。用户能查出哪一端尚未加载守卫，RunLogos 能在投递任务前识别不安全的会话。登录、模型、项目授信由用户管理。Agent 面板及派活由 RunLogos #123 处理。

### 接入与更新

| 验收条件 | 用户操作 | 可观察结果 |
|---|---|---|
| AC-AP-01 | S01 新建项目，单选 antigravity 或 pi，追加另一端，另试 all | 两端分别可选，旧菜单编号和旧工具顺序稳定。共享一份根 AGENTS.md 托管区块和一组 .agents/skills 技能，各有独立入口。未选中的旧配置不额外安装。 |
| AC-AP-02 | S20 接入已有代码仓库 | 用户说明、第三方技能、Codex 插件、现有 Hook、扩展及禁用选择保留。身份不明的同名文件或损坏配置导致接入中止，指出路径，不留下半套资产。 |
| AC-AP-03 | S08 升级后连续同步，S14 切换到已上线 | 托管内容按包更新。相同输入不重复注册。切换后按模块实际生命周期提示。任一工具失败，已写目标恢复，配置、生命周期和同步戳保持原状态。 |

### 执行与诊断

| 验收条件 | 用户操作 | 可观察结果 |
|---|---|---|
| AC-AP-04 | S09 首次启动、拒绝信任、信任后重开或恢复会话 | 由本人处理信任。按实际加载情况显示规则、技能、阶段、允许范围和下一确认点。未加载要在安装提示和独立状态查询中可见。Pi 读取说明或获项目信任均不授予工具权限。 |
| AC-AP-05 | S09 在已上线项目中分别尝试原生写入、编辑和命令，创建提案后在同一会话再试 | 未立案时阻止受保护写入并说明原因。立案后仅放行当前提案和阶段允许的操作，拒绝时目标字节不变。只读操作可用。守卫没执行时不得声称已拦截。 |
| AC-AP-06 | S09、S13、S40 遇到确认点、修改保护范围或切换分层验收 | 守卫不能替用户批准。无可靠逐次审批时拒绝受限调用并给出终端提示。开关自检能发现两端入口缺失或漂移。 |
| AC-AP-07 | S11、S16 在同一项目查询不同宿主、启动实例和会话 | 分列安装情况与会话证据，给出失效原因和恢复方法。无匹配、过期、异常、未实测或宿主失效时可能放行，均不可无人值守。不向消费者泄露工具参数和凭据。 |
| AC-AP-08 | 两端分别从实际安装包接入并在真实客户端执行 | 每端留存版本、信任、加载、拒绝与放行、人工取消及异常降级的独立证据。自动协议样本不替代真机结论。 |

追溯到 D06、D09、功能规格 §2.132 和相应场景测试。安装态自动检查使用 SMOKE-core-475、SMOKE-core-476，人工实测使用 SMOKE-core-477、SMOKE-core-478。
