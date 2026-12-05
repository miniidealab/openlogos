<!-- OPENLOGOS:BEGIN -->
# AI Assistant Instructions

This project follows the **OpenLogos** methodology.
Read `logos/logos-project.yaml` first to understand the project resource index.

## Project Context
- Config: `logos/logos.config.json`
- Resource Index: `logos/logos-project.yaml`

## ⚠️ 语言策略（最高优先级）

本项目的文档语言为 **中文**（配置于 `logos/logos.config.json` → `locale: "zh"`）。

**你的所有输出——包括生成的文档、代码注释、回复消息——必须使用中文。**
即使 Skill 文件使用其他语言编写，你的输出也必须是中文。
违反此规则将导致产出不可用。

## Methodology Rules
1. Never write code without first completing the design documents
2. Follow the Why → What → How progression
3. All API designs must originate from scenario sequence diagrams
4. All code changes must have corresponding API orchestration tests
5. Use the Delta change workflow for iterations (see logos/changes/ directory)
6. All generated test code must include an OpenLogos reporter (see logos/spec/test-results.md)

## Interaction Guidelines
When the user's request is vague or they ask "what should I do next":
1. Scan `logos/resources/` to determine the current project phase
2. Suggest the specific next step based on what's missing
3. Provide a ready-to-use prompt the user can directly say
4. Never start generating documents without confirming key information

Phase 检测逻辑（检测到对应阶段时，**必须先读取** Skill 文件并按其步骤执行）：
- `logos/resources/prd/1-product-requirements/` 为空 → Phase 1 → **读取 `logos/skills/prd-writer/SKILL.md` 并按其步骤执行**
- 需求存在但 `2-product-design/` 为空 → Phase 2 → **读取 `logos/skills/product-designer/SKILL.md` 并按其步骤执行**
- 设计存在但 `3-technical-plan/1-architecture/` 为空 → Phase 3 Step 0 → **读取 `logos/skills/architecture-designer/SKILL.md` 并按其步骤执行**
- 架构存在但 `3-technical-plan/2-scenario-implementation/` 为空 → Phase 3 Step 1 → **读取 `logos/skills/scenario-architect/SKILL.md` 并按其步骤执行**
- 场景存在但 `logos/resources/api/` 为空 → Phase 3 Step 2 → **读取 `logos/skills/api-designer/SKILL.md` 和 `logos/skills/db-designer/SKILL.md` 并按其步骤执行**
- API / DB 设计完成后但 `3-technical-plan/3-deployment/` 为空 → Phase 3 Step 3 → **读取 `logos/skills/deployment-designer/SKILL.md` 并按其步骤执行**
- 部署方案存在但 `logos/resources/test/` 为空 → Phase 3 Step 4a → **读取 `logos/skills/test-writer/SKILL.md` 并按其步骤执行**（如需部署需同时设计 smoke）
- 测试用例存在但 `logos/resources/scenario/` 为空 → Phase 3 Step 4b → **读取 `logos/skills/test-orchestrator/SKILL.md` 并按其步骤执行**（仅 API 项目）
- 编排测试存在但 `logos/resources/implementation/` 为空 → Phase 3 Step 5 → **读取 `logos/skills/code-implementor/SKILL.md` 并按其步骤执行**（完成后可用 `logos/skills/code-reviewer/SKILL.md` 进行代码审查）
- 代码已生成但 `logos/resources/verify/acceptance-report.md` 不存在 → Phase 3 Step 6（运行测试后 `openlogos verify`）
- 部署完成但 `smoke-report.md` / `SMOKE_PASS` 缺失 → Phase 3 Step 8（`openlogos smoke`，人类确认点）

文件命名规范（模块前缀）：
- 所有设计文档遵循 `<module>-<序号>-<类型>.md` 格式，初始项目默认使用 `core-` 前缀
- 场景实现文件：`<module>-SXX-<slug>.md`（如 `core-S01-cli-init.md`）
- 测试用例文件：`<module>-SXX-test-cases.md`（如 `core-S01-test-cases.md`）
- 场景编号全局唯一，由 `logos-project.yaml` 的 `scenario_counter.next_id` 维护，严禁不同模块从 S01 重新开始
- 多模块状态：`openlogos status` 聚合展示所有模块（in-progress 置顶）；`openlogos next` 单模块直接建议，多模块并列列出，无 in-progress 时提示 `module add`

Step 5 执行规则（大任务）：
1. 大任务可按场景/子模块分批实现，但每一批必须闭环
2. 每一批必须同时包含：业务代码 + UT/ST 测试代码 + OpenLogos reporter
3. 输出代码前，先列出本批覆盖的 UT/ST 用例 ID，并确保与 `logos/resources/test/*.md` 对齐
4. 不允许将全部测试推迟到最终批次统一补写

Step 5 分批执行提示词（可直接复用）：
- `请按 Phase 3 Step 5 执行本次实现。若任务较大可分批，但每批必须同时交付：（1）业务代码，（2）对应 UT/ST 测试代码，（3）写入 logos/resources/verify/test-results.jsonl 的 OpenLogos reporter。输出代码前请先列出本批覆盖的 UT/ST 用例 ID。`

## 文档修改后的验证（强制）

每次**写入或修改** Markdown / 文本类规格文档（例如 `logos/resources/`、`logos/changes/`、`logos/spec/` 或项目根 `spec/` 下的 `.md`，以及根目录 `AGENTS.md` / `CLAUDE.md`）后：

1. **必须**用当前环境可用的方式**从磁盘重新读取**本次修改涉及的片段（例如 Read 工具、或终端 `sed` / `rg`），向用户展示**文件中的实际原文**（可省略无关段落并标注 `...`）。
2. **禁止**仅以自然语言概括「已改为……」作为唯一交付物，而不附带可对照的原文佐证。
3. **例外**：纯 typo 或单字符标点修改时，至少读回**受影响的那一行**，或展示等价的 diff 片段。

**目的**：避免工具声称已保存、但实际未落盘或路径错误导致内容「丢失」而不自知。


## Active Skills
**重要**：当你识别到当前 Phase 后，必须先读取对应的 Skill 文件（使用上方 Phase 检测逻辑中指定的路径），按 Skill 中定义的步骤逐步执行。不要跳过 Skill 文件直接生成内容。

### OpenLogos 方法论 Skills
- `logos/skills/project-init/SKILL.md` — 项目初始化与结构搭建
- `logos/skills/prd-writer/SKILL.md` — 需求文档编写
- `logos/skills/product-designer/SKILL.md` — 产品设计与原型
- `logos/skills/ui-ux-pro-max/SKILL.md` — UI/UX 设计智能（67 风格 / 96 调色板 / 57 字体配对 / 25 图表 / 13 技术栈）。Phase 2 处理 GUI 类产品（Web / Mobile / Desktop）设计时由 product-designer 自动调用。
- `logos/skills/architecture-designer/SKILL.md` — 技术架构与技术选型
- `logos/skills/scenario-architect/SKILL.md` — 业务场景建模与时序图
- `logos/skills/api-designer/SKILL.md` — OpenAPI 规格设计
- `logos/skills/db-designer/SKILL.md` — 数据库 Schema 设计
- `logos/skills/deployment-designer/SKILL.md` — 部署方案与 smoke 策略设计（Step 3）
- `logos/skills/test-writer/SKILL.md` — 单元测试 + 场景测试用例设计（Step 4a）
- `logos/skills/test-orchestrator/SKILL.md` — API 编排测试设计（Step 4b，仅 API 项目）
- `logos/skills/code-implementor/SKILL.md` — 基于规格链的代码与测试代码生成（Step 5）
- `logos/skills/code-reviewer/SKILL.md` — 代码审查与规范检查
- `logos/skills/change-writer/SKILL.md` — 变更提案编写与影响分析
- `logos/skills/slice-planner/SKILL.md` — merge 后 [code] 切片规划：六维打分 + 垂直/横向判别器 + 删后续证伪门（launched 变更下 [code] 切片的唯一事实源）
- `logos/skills/deployment-executor/SKILL.md` — verify 通过后的人类确认部署执行
- `logos/skills/merge-executor/SKILL.md` — 通过 MERGE_PROMPT.md 执行 Delta 合并

### 项目专属 Skills
- `.claude/skills/<skill>/SKILL.md` 中的项目技能保持项目归属，不会进入 OpenLogos 官方插件或 `logos/skills/`；如存在，请按项目语义单独调用和维护。

## ⛔ 变更管理（强制执行）

### Guard 机制
本项目使用 `logos/.openlogos-guard` 锁文件来追踪活跃变更。
- **有 guard 文件** → 可以修改代码，但 **只能在该提案范围内** 修改
- **无 guard 文件** → **禁止修改任何源代码**，必须先运行 `openlogos change <slug>`

### 变更流程
1. 运行 `openlogos change <slug>` 创建提案（自动写入 guard 文件）
2. 使用 change-writer Skill 填写 `proposal.md` + `tasks.md`
3. **等待用户确认后** 再开始产出 delta
4. delta 产出完成后提醒用户明确授权运行 `openlogos merge <slug>`
5. merge 完成后 AI 自动 commit 规格文档（告知用户，无需确认）：按 `openlogos merge` 给出的规格提交清单强制入库（`git add -f -- <清单>`，被 `.gitignore` 排除的新规格也要入库），不执行无路径参数的 `git add -u` / `git add .`
6. 按合并后的规格实现代码，完成后 AI 自动 commit 代码（告知用户，无需确认）
7. 提醒用户明确授权运行 `openlogos verify` 验收
8. 如存在 `[deploy]` section，验收通过后提醒用户明确授权 AI 按部署方案执行部署
9. 部署完成后提醒用户明确授权运行 `openlogos smoke`
10. verify 通过且无部署任务，或部署完成且 smoke 通过后，提醒用户明确授权运行 `openlogos archive <slug>`（自动删除 guard 文件）
11. archive 完成后 AI 自动 commit 归档（告知用户，无需确认）
12. 提醒用户确认是否执行 `git push`（人类确认点）

**两档授权语义（半自动 / 全自动）：**
- **半自动 / 手动模式（默认，无 `--auto`）**：`openlogos merge`、`openlogos verify`、部署执行、`openlogos smoke`、`openlogos archive` 和 `git push` 是人类确认点。AI 未经用户明确授权不得自行执行；用户明确要求执行（包括使用对应 slash command）时，AI 可以代为执行。不得在"顺手完成流程"、"按流程走完"等隐式场景中自动触发。
- **全自动 / 无人值守模式（`openlogos next --auto`）**：用户选择 `--auto` 即构成对该提案全链路的 standing 授权——AI driver 被授权**自动执行** verify、部署、smoke、archive、git push（以及可跳 flow 门 plan/spec/slice/deliver），无需逐步人类确认。`git push` 无需额外机制（PreToolUse guard 安全白名单本就放行）。
- **硬红线（任何模式、含 `--auto` 都不放行）**：达迭代上限仍未过测试的未收敛代码（`gate:implement:loop-exhausted`）——全自动也照常阻塞，**绝不放行未通过测试的代码**。
- **硬红线（任何模式、含 `--auto` 都不放行）**：目标环境要求审批而该版本未获审批，或晋级检查未通过（`DEPLOY_APPROVAL_REQUIRED` / `DEPLOY_PROMOTION_UNVERIFIED`）——部署停在「等待审批」或「晋级未满足」，由人审批后重新驱动即可继续。AI 不得自行执行 `openlogos approve`、不得加 `--force-promote` 越过晋级、不得换环境或版本、不得改用手工部署或 `deploy-done`，也不得修改已配置门禁的 `logos/environments.yaml` 来关闭门禁。
- **硬红线（任何模式、含 `--auto` 都不放行）**：目标环境要求发布级验收（`require_release_pass: true`）而该提交在本机平台上没有发布级 PASS（`DEPLOY_RELEASE_UNVERIFIED`）——部署停在「发布级验收未满足」，没有越过参数，`--force-promote` 也不越过它。AI 不得修改 `logos/environments.yaml` 的 `require_release_pass` 来关闭门禁、不得换环境或版本、不得改用手工部署或 `deploy-done`，也不得伪造或编辑发布级运行记录。满足它只能靠该提交上真实通过的 `openlogos verify --release`（按 verify 的授权规则执行），通过后宿主重新驱动即可继续。
- **硬红线（任何模式、含 `--auto` 都不放行）**：冒烟阶段「等待人工验收」且仍有未记录的人工用例（smoke `gate.result=PENDING` / `manual_acceptance_pending`，驻留态 `awaiting-manual-acceptance`）——人工验收结果只能由人记录。AI 不得执行 `openlogos accept`（任何参数形态），不得修改 `logos/environments.yaml` 的 `manual_acceptance` 来关闭人工验收，也不得为人工用例伪造 smoke 结果；人在终端或 RunLogos 界面记录后，宿主重新驱动 `openlogos smoke` 即可继续。
- **硬红线（任何模式、含 `--auto` 都不放行）**：外部环境定义只能由派发部署任务的执行机（如 RunLogos Team 的执行机）提供——它覆盖的环境不再执行仓库登记表上的门禁。AI 不得设置或修改环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，不得生成、修改或替换外部环境定义文件，也不得借此改变部署目标或绕过审批、晋级、发布级验收与人工验收；需要按外部定义部署时，由执行机在派发时提供，AI 只按已提供的定义执行。

### 行为约束
- **发现 bug/问题时**：只输出分析和修复方案，**禁止直接修改代码**，等待用户决定是否创建变更提案
- **修改代码前**：先确认 guard 文件存在且当前修改在提案范围内
- **唯一例外**：纯 typo 修复（不改变语义）、`README.md` 等非方法论文件
- **保护范围配置**：`.gitignore`、`.git/info/exclude` 与 `logos/logos.config.json` 的 `guard` 字段决定 guard 的保护范围，不得直接修改；需要忽略或豁免路径时，直接执行 `openlogos ignore add|remove …` 或 `openlogos exempt add|remove …`（`list` 不受限），由宿主对这次命令弹出原生审批、用户批准后执行；若 guard 提示当前权限模式下宿主不会弹出审批，请用户在终端用 `! <命令原文>` 自行执行，或切换到默认权限模式后重试，不得以对话中的口头同意替代审批。`logos/logos.config.json` 的其他字段（如 `verify.requirements`）只在已立案且属于当前提案范围时，由实现任务直接修改。
- **合并之后改规格**：提案存在 `SPEC_MERGED` 后，其中记录的合并目标（包括根目录 `spec/`、`skills/` 等，不只 `logos/resources/`）只能改本提案 `deltas/` 下对应的 delta，由增量合并（`openlogos merge <slug>`）落盘；不得直接修改这些主文档。已经直接改过时：与新 delta 合并结果相同的改动由普通 merge 自动采用，其余用 `openlogos merge <slug> --restore-drift` 先存补丁再按 delta 写回。

**违反此规则将破坏项目的变更可追溯性。**

## ⚠️ openlogos CLI 规则

运行任何 `openlogos` 命令之前，**必须先 cd 到项目根目录**（即 `logos/logos.config.json` 所在目录）。
在子目录（如 `src/`、`src-tauri/`）下直接运行会导致 `logos.config.json not found` 错误。

正确写法：
```bash
cd <项目根目录> && openlogos <command>
```

开启或关闭分层验收（`logos/logos.config.json` 的 `verify.layered.enabled`）不需要立案，也不要直接编辑配置文件：在 Claude Code 与 Cursor 中直接执行 `openlogos layered enable` / `openlogos layered disable`，由宿主对这次命令弹出原生审批、用户批准后执行；guard 提示当前权限模式下宿主不会弹出审批时，请用户在终端自行执行，不得以对话中的口头同意替代。在其他宿主（Qoder、WorkBuddy、ZCode、Codex、OpenCode 等）中宿主不会弹出审批，AI 不得执行这两条命令，请用户在终端自行执行。命令提示需要先同步时，先在本项目执行 `openlogos sync`。查看状态用 `openlogos layered status`（不受限）。

分层验收有两个档位。简易档用 `openlogos layered enable --lite` 开启：提案级验收只执行本提案用例与主链路用例，不评估受影响场景。完整档用 `openlogos layered enable` 开启：另执行有 delta 的受影响场景的用例。提案的「受影响场景」段只声明有 delta 的场景；完整档下该段缺失或无效、或提案起点不可用时，提案级验收在执行测试之前直接判失败、不扩大范围：按报告修正后重新验收，说不清波及范围时声明 `shared_change: true`。`openlogos layered enable --lite` 与 `openlogos layered enable` / `openlogos layered disable` 受同样的限制：在 Claude Code 与 Cursor 中由宿主弹出原生审批，在其他宿主中 AI 不得执行、请用户在终端自行执行。分层开启后，交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试，不要自跑全量，也不要为取得清单运行 `openlogos verify`；`plan.gate_block` 不为空时先按它修正提案。全量回归在发布前用 `openlogos verify --release` 完成；`openlogos status` 会提示当前代码线上还有几个提案没有被发布级验收覆盖。

## Conventions
- 遵循 OpenLogos 三层推进模型（Why → What → How）
- 每次变更必须先创建 logos/changes/ 变更提案
<!-- OPENLOGOS:END -->
