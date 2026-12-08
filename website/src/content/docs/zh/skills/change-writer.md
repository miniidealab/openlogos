---
title: change-writer
description: 编写带影响分析与决策澄清的变更提案，规划 [delta] / [deploy] 任务，编写 delta，并通过 change-lint 交付门。
---

协助编写变更提案——分析变更影响范围，填写结构化的 `proposal.md` 与分阶段的 `tasks.md`，编写 delta 文件，并确保在报告完成前全部通过 `openlogos change-lint`。

## Phase 与触发条件

- **Phase**：跨阶段（Delta 工作流——`write-proposal`、`write-tasks`、`write-delta` 节点）
- **触发条件**：
  - 用户已运行 `openlogos change <slug>` 并希望协助填写提案
  - 用户描述了修改、新增或移除某个场景/功能的需求
  - 用户提到「变更提案」「迭代」「需求变更」

## 前置条件

1. 项目已初始化（`logos/logos.config.json` 存在）
2. 变更提案目录已存在（`logos/changes/<slug>/`），且 guard 指向它
3. `logos/resources/` 中的主文档可读

如前置条件未满足，用户须先运行 `openlogos change <slug>`。

## 它做了什么

1. 理解用户意图的变更（改什么、为什么、涉及哪些场景）
2. 先查事实——项目索引、规格、代码、配置——只向用户询问仓库答不出的问题
3. 扫描 `logos/resources/` 识别完整的受影响范围，确定变更类型
4. 在 CLI 模板上原地填写 `proposal.md`，含部署影响、决策澄清、验收标准与受影响场景
5. 规划 `tasks.md`：只写 `[delta]` 与 `[deploy]`；`[code]` 保持空标题
6. GUI 项目且变更触及界面时，在计划阶段产出 UI 原型
7. 方案批准后编写 delta
8. 每个交付点运行 `openlogos change-lint`，只有 exit 0 才报告完成

## 变更类型与传播

| 变更类型 | 最少需要更新的内容 |
|-------------|------------------------|
| 需求级 | 全链路：需求 → 设计 → 架构 → API/DB → 测试 → 代码 |
| 设计级 | 原型 + 场景 + API/DB + 测试 + 代码 |
| 接口级 | API/DB + 测试 + 代码 |
| 代码级修复 | 代码 + 重新验收 |

## 影响分析范围

1. **需求文档**（`prd/1-product-requirements/`）——场景定义
2. **产品设计**（`prd/2-product-design/`）——功能规格与原型
3. **技术方案**（`prd/3-technical-plan/`）——架构、时序图、部署方案
4. **API 文档**（`api/`）——受影响的接口
5. **DB 文档**（`database/`）——受影响的表结构
6. **测试用例**（`test/`）——受影响的测试用例
7. **编排测试**（`scenario/`）——受影响的编排文件

## proposal.md

`openlogos change` 会写出完整模板。请**在模板上原地逐段填写**——整篇重写会静默丢失章节。必填章节（change-lint L0 检查）为变更原因、变更类型、变更范围、部署影响、变更概述与决策澄清；模板还带有可选的「最小实现论证」与「UI/UX 变更声明」块。

### 决策澄清（`clarification@1`）

「决策澄清」章节记录只能由人拍板的取舍。在其 `openlogos/clarification@1` 块中填写五类影响——`data`、`compatibility`、`security_privacy`、`public_release`、`external_commitment`——每类给出 `status: none | required` 与基于事实或政策的非空 `reason`。

- 只问仓库答不出的问题，一次只问一个决定，并把用户的回答记入 `decisions`。
- **部署与公开发布是两个独立决定。** 部署来自「部署影响」章节（目标环境、方式、回滚、smoke 证据）。同意部署不等于同意 npm 发布、打 tag、Release 或 `git push`，反之亦然。
- 该块是写给评审者的记录，不是硬门，也不替代 `plan-exit` 的方案批准。

### 部署影响

「无需部署」即不写 `[deploy]` 分节，任何地方都不写部署任务。「需要部署」即写 `[deploy]` 分节，并在 `[delta]` 中更新部署方案——或引用一节已合并的部署方案。change-lint L5 检查两者一致。

### 提案默认部署环境（`proposal_default_env`）

项目的[环境登记表](/zh/specs/environments) `logos/environments.yaml` 顶层写有 `proposal_default_env` 时，它是你事先做出的决定：**新提案默认需要部署到该环境**（0.16.45 起；多模块项目中只对拥有该环境的模块生效）。Skill：

1. **按顺序判断是否需要部署**（各模式含 `--auto` 相同）：你明确说「这次不部署」→ 不部署，把你的理由写进部署原因，并移除 `openlogos change` 预填的 `[deploy]` 段；你指定了另一个环境 → 部署到该环境，并改写预填的 `[deploy]` 任务；有适用的默认环境 → 需要部署，**纯文档、纯规格类提案也不例外**——Skill 自己认为不必部署不构成覆盖，也不会把它变成待确认的问题；没有适用的默认环境 → 按变更内容判断，纯文档、纯规格类变更仍判为无需部署。
2. **只读结构化事实**：先用 `openlogos env list --format json` 取 `proposal_default_env`，再用 `openlogos env show <id> --format json` 取该环境的 `deploy` 配置、`current_ref`、`promote_from` 与 `require_approval`，不解析登记表原文。
3. **确定目标环境**：你在本次需求中明确说了目标（含「这次不部署」）就按你的原话（`source: user`）；否则取 `proposal_default_env`（`source: policy`），**不再询问**；没有默认值、没有登记表或登记表不合法时照旧询问。提案「影响环境」写环境 id。
4. **逐项核对部署方式、回滚与 smoke 证据**，依据只认已合并规格与登记表配置（如 `deploy` 引用的脚本或工作流、`current_ref` 存在时可用 `openlogos deploy --rollback` 回滚、已配置 smoke 命令）；本提案自己新写的部署方案不算依据。仍缺的项合并为一次提问——四项都有依据时，整条部署决定零提问。
5. **注明门禁**：环境 `require_approval: true` 时，提案注明部署会停在等待审批；配置了 `promote_from` 时，注明需先在上游以同一 commit 通过 smoke。不会为避开门禁而改选环境。

默认值不构成授权：它让「需要部署」成为默认决定，但不授权执行部署，也不构成公开发布授权。change-writer 不写入、不修改、不删除 `proposal_default_env`；需要修改时请直接编辑登记表（不需立案）。

### 验收标准

模板的「验收标准」段（位于「决策澄清」与「变更概述」之间）让用户在批准方案时看到本次验收需要什么。三个字段都要填写，没有就写「无」：

- **自动验收环境要求**——预期写入 `verify.requirements` 的条目：`` `env:<变量名>` ``（只写名字）、`` `command:<命令名>` ``、`` `check:<检查名>` ``（说明检查什么、什么条件下才要求）。条目来自 [`test-writer`](/zh/skills/test-writer)。写下条目即意味着要有 `[code]` 任务把它们写入 `logos/logos.config.json`——否则 verify 以 `acceptance_requirement_undeclared` 判 FAIL，规划切片时不要漏掉这项。
- **平台限定用例**——只在特定平台、执行身份或平台能力下执行的用例 ID 与条件。条件成立却缺工具的情形写成 `check:` 条目，不属于平台限定。
- **需要人参与的验收**——本次新增或修改的 `[manual]` UT / ST / SMOKE 用例 ID，以及它们将在哪个 `manual_acceptance.enabled: true` 的环境的冒烟阶段执行（或写明「累积到下一次开启人工验收的环境」）。test-writer 建议列为每次发布必跑的回归用例也写在这里，由你决定；change-writer 不修改登记表的 `manual_acceptance.regression`。

缺段只警告（`acceptance_criteria_missing`）；字段缺失、为空、仍是占位或条目格式非法报违规 `acceptance_criteria_invalid`。

### 受影响场景

「受影响场景」段（位于「验收标准」之后）是一个 fenced YAML 块（`schema: openlogos/affected-scenarios@1`），回答：本提案的 delta 波及了哪些已有场景？它随方案一起审视。

- **只声明有 delta 的场景**——本提案改了该场景的场景文档，或新增、修改、删除了其测试用例文档中的用例。每个场景一条：`id`（如 `S13`）与具体的 `reason`，点名改了什么、该场景哪里依赖它。只改代码带来的影响不写进来。
- **`assessment`**：逐个评估后写 `assessed`（`scenarios: []` 也是合法结论）。不要用 `unknown` 表达「拿不准」——分层验收完整档下它会让验收判 FAIL。留着脚手架的 `pending` 会报违规。
- **`shared_change: true`** 要求本次提案级验收执行全部用例（只在完整档生效）：改了共用模块且说不清波及范围，或改动风险高。依赖升级、构建或测试配置改动不必写——verify 会按改动文件自己识别。
- **档位**：简易档不读这一段；完整档纳入有 delta 的场景与 `verify.layered.shared_paths` 覆盖的场景，声明不可用时在执行任何测试之前判 FAIL（`layered_declaration_unusable`）。两种档位下都要写对——项目随时可能切换档位。
- **change-lint**：`affected_scenarios_missing` / `affected_scenarios_unknown` / `affected_scenarios_without_delta` 是警告（也要处理）；`pending`、结构非法、理由为空、编号重复或场景不存在报违规 `affected_scenarios_invalid`。交付前同时查看 `openlogos layered status --format json` 的 `plan.gate_block`。
- 提案改动核心流程时，在提案中一并提出主链路用例是否需要调整，由用户在批准方案时决定。

## tasks.md

```markdown
# 实现任务

## [delta] 规格变更
- [ ] 产出 delta 文件到 deltas/prd/1-product-requirements/ — 更新 S0x 验收条件
- [ ] 产出 delta 文件到 deltas/prd/3-technical-plan/2-scenario-implementation/ — 更新 S0x 时序图
- [ ] 产出 delta 文件到 deltas/api/ — 更新 API YAML
- [ ] 产出 delta 文件到 deltas/test/ — 新增 S0x 测试用例

## [code] 代码实现

## [deploy] 部署执行
- [ ] 按部署方案部署到预发环境
```

- `## [delta]`——每个 delta 文件一个任务。全部勾选 → `ready-to-merge`
- `## [code]`——**计划阶段只保留空标题**，不写任何 `- [ ]` 切片行。merge 之后由 [`slice-planner`](/zh/skills/slice-planner) 通过 `openlogos slice plan --file <slices.json>` 写入切片。提前填写的切片会被 `openlogos merge` 重置并备份到 `CODE_AUTORESET`。
- 纯代码修复保留空的 `## [code]` 标题、没有 `[delta]`。它们在切片前仍要执行 no-delta `openlogos merge <slug>`（写入 `type:"no_delta_spec_complete"` 的 `SPEC_MERGED`）。
- 代码变更需要新增或复用测试时，必须给出真实的 `UT-*` / `ST-*` / `SMOKE-*` ID——通过测试 delta，或在 proposal 中用 `## 复用测试 ID` 小节列出已合并规格中存在的 ID。`UT-Sxx-xx` 之类占位会被拒绝；没有真实 ID 时 `next` / `status` 停在 `test-id-required`。
- 严格区分 delta 任务与代码任务。

## GUI 项目：提案阶段的 UI 原型

对已 launched 的 GUI 产品（网站、桌面应用、移动 App），当变更触及界面时，Skill 在 UI/UX 变更声明中设 `ui_impact: true`，并在 `plan-exit` **之前**产出原型——让用户批准方案时连界面一起确认，而不是实现后才发现界面不对。

- 原型是裸 HTML，作为页面设计 delta 写入 `deltas/prd/2-product-design/2-page-design/<module>-NN-<slug>.html`，`pages` 中声明的每个页面各一份。
- `design_system_mode: generated` 时，[`ui-ux-pro-max`](/zh/skills/ui-ux-pro-max) 的设计令牌保存在提案目录的 `design-system.json`；`fallback`（如 Python 3 不可用）需填写 `design_system_fallback_reason`，且不产令牌文件。
- 内部检查器 `openlogos check-ui-prototype` 对账声明与产出（声明页面 == 产出文件，逐页非空）。
- 即使是非 GUI 项目也不要删掉 UI/UX 声明段，保留 `ui_impact: false` 即可。非 GUI 项目整步跳过。

## 交付门：`openlogos change-lint`

每个交付点——`proposal.md` + `tasks.md` 完成后、全部 delta 完成后——在项目根目录运行：

```bash
openlogos change-lint
```

- **exit 0**——Skill 唯一可以报告「完成」并交回控制权的状态
- **exit 2**——按每条违规的「缺什么 / 在哪补 / 补成什么样」逐条修复，重跑直到 exit 0
- **exit 1**——操作错误（无活跃提案、slug 非法），修复环境后重跑

change-lint 只读，运行无需授权。通过它**不等于**授权合并——delta 完成后，Skill 只报告「可以合并」，等待用户明确授权 `openlogos merge`。详见 [`openlogos change-lint`](/zh/cli/change-lint)。

## 编写 delta

- 每个 `.md` delta 使用 `ADDED` / `MODIFIED` / `REMOVED` 段标记，不得残留模板占位。
- `MODIFIED` 块替换到下一个同级或更高级标题为止——改写多个同级章节时每节各写一个块。
- `MODIFIED` 中原样保留未变更的结构化 ID；删除条目用 `REMOVED-ITEMS` 显式点名。
- 标题重复时使用标题路径锚（`父级 > 子级`）或序数锚（`标题 [2]`）。
- 写完后从磁盘读回每个文件，再勾选对应的 `[delta]` 任务。
- **同一目标只能有一份 delta**，按 effective view（已合并目标 + 本提案对它的 delta）书写。

### 正文标题层级

`ADDED` / `MODIFIED` 段的正文标题在合并时会被重定位：正文最浅标题不深于段标题下一级时，全部正文标题整体下沉，使最浅标题恰好落在段标题下一级，相对层级不变。顶层 `## ADDED` 合成为 H2，`父 > 子` 形式的 `ADDED` 为父章节级别加一，`MODIFIED` 为目标章节的级别。最终级别不能超过 H6——顶层 `ADDED` 段的正文标题最多相差 3 级。

越界时 change-lint 报 `delta_heading_too_deep`，merge 同样拒绝。改法：保留最浅标题，只上提过深的小节（整体上提会被重定位补回），或改成加粗段落标题；不要在 H6 章节下 `ADDED` 子章节——挂到 H5 或更浅的父章节下。

### 新建整篇 Markdown 文档

| 写法 | 形态 | 标题 | 适用 |
|------|------|------|------|
| 整文件封装 | 首行 `## ADDED — <目标路径>（新文件，整文件）`（路径逐字等于合并目标），其后是文档最终字节 | 原样落盘 | 需要沿用较深层级的文档（如以 `#####` 写验收条件的需求文档）；只在目标尚不存在时受理 |
| 章节 `ADDED` | 一个 `## ADDED — <文档标题>` 段，段标题即合并后的文档标题 | 按上面的规则重定位 | 层级较浅的文档 |

章节写法下，段内不要再写与段标题同名的标题——合成后出现两个同名章节，锚无法解析（`delta_section_anchor_unresolvable`）。正文直接从第一个小节写起；0.16.49 起场景 CREATE 模板的正文也从 `## 场景目标` 写起。

### 普通 JSON 与 SQL 增量迁移

- `api/` 下未声明 `openapi` 的 `.json`（JSON Schema、追溯表等）是普通 JSON：只查重复键与语法。不要为过检查补 `openapi` / `info` / `paths`；整文件替换已有的 OpenAPI 文件时必须保留 `openapi` 声明。
- `database/` 下给已有表加列、加约束、加索引，写成**独立的新迁移文件**（整文件 `ADDED`）：至少一条 `ALTER TABLE` 或 `CREATE [UNIQUE] INDEX`，并注明迁移与回滚。不要用增量迁移整份替换已有的建表文件。

## 合并之后只改 delta

提案合并之后（存在 `SPEC_MERGED`）、归档之前，所有合并目标——包括根目录 `spec/`、`skills/`——只能改本提案 `deltas/` 下对应的 delta，由增量合并 `openlogos merge <slug>` 落盘。不得直接修改主文档，也不得「delta 与主文档各改一遍」；guard 会拒绝，经 Bash 写入时事后报告。自测需要新内容时，改 delta、等合并落盘后再测。已直接改过的：与新 delta 合并结果逐字相同的由普通 merge 自动采用；其余用 `openlogos merge <slug> --restore-drift` 存为 `reviews/drift/` 下的补丁，再按 delta 写回。

## 产出

| 文件 | 位置 |
|------|----------|
| `proposal.md` | `logos/changes/<slug>/proposal.md` |
| `tasks.md` | `logos/changes/<slug>/tasks.md` |
| Delta 文件 | `logos/changes/<slug>/deltas/**` |
| UI 原型（仅 GUI） | `logos/changes/<slug>/deltas/prd/2-product-design/2-page-design/*.html` |

## 最佳实践

- **高估影响范围**——漏掉一环比反复核对更危险
- **先查事实再提问**——仓库能回答的绝不反问用户
- **即使小变更也走流程**——「只是一行 API」也可能影响测试与代码
- **绝不自行合并**——Skill 停在「可以合并」

## 相关 Skill

- delta 完成后：[`merge-executor`](/zh/skills/merge-executor)——复核、执行并跟进 `openlogos merge`
- 合并后：[`slice-planner`](/zh/skills/slice-planner)——规划 `[code]` 切片

## 区分知识录入和提案变更

单独录入材料使用 `knowledge apply`。行为变更同时涉及知识时，在提案中声明受影响条目并使用 `deltas/knowledge/`，使规则和引用一起校验。
