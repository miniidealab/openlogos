---
title: code-implementor
description: 基于完整规格链严格忠于规格地生成业务代码与测试代码。
---

基于完整规格链（时序图、API YAML、DB DDL、测试用例规格）生成业务代码与测试代码。确保严格忠于规格、嵌入 OpenLogos reporter，并按场景交付闭环批次。

## Phase 与触发条件

- **Phase**：Phase 3 — HOW（实现），Step 4
- **触发条件**：
  - 用户请求代码实现或代码生成
  - 用户提到「Phase 3 Step 4」「实现 S01」「生成代码」
  - 测试用例设计已完成（`logos/resources/test/` 非空）

## 前置条件

- 时序图位于 `logos/resources/prd/3-technical-plan/2-scenario-implementation/`（必需）
- API 规格位于 `logos/resources/api/`（如有）
- DB DDL 位于 `logos/resources/database/`（如有）
- 测试用例规格位于 `logos/resources/test/`（必需）
- `logos/logos-project.yaml` 中含 `tech_stack`（必需）

如果时序图或测试用例缺失，提示用户先完成 Step 1（scenario-architect）与 Step 3a（test-writer）。

## 与 test-writer 和 code-reviewer 的关系

此 Skill 位于三 Skill 链条的中间：

| Skill | 角色 | 类比 |
|-------|------|---------|
| [`test-writer`](/zh/skills/test-writer)（Step 3a） | 设计测试用例**规格文档** —— 定义 UT/ST ID | 出题人 |
| **code-implementor**（Step 4） | 将所有规格转化为**可运行的业务代码与测试代码** | 答题人 |
| [`code-reviewer`](/zh/skills/code-reviewer)（Step 4 之后） | 对照规格审查生成的代码 —— 输出审查报告 | 阅卷人 |

test-writer 不写代码；code-implementor 不设计测试用例；code-reviewer 不修改代码。三者共同构成**设计 → 执行 → 审查**的闭环。

## 它做了什么

1. 加载完整规格上下文（7 类文档）以建立实现基线
2. 确定分批：`initial` 阶段按场景或模块自行规划；`launched` 变更下逐行消费 `slice-planner` 写进 `[code]` 的切片
3. 生成与 API YAML 严格一致的业务代码（路由、状态码、错误码、字段）
4. 生成与 DB DDL 严格对齐的数据访问代码（表名、列名、类型、约束）
5. 生成 ID 与 test-cases.md 完全匹配的测试代码
6. 在测试代码中嵌入 OpenLogos reporter（输出到 `test-results.jsonl`）
7. 每批次后自检以确保忠于规格

## 执行步骤

### Step 1：加载规格上下文

在编写任何代码之前，先阅读这些文档以建立完整上下文：

| 文档 | 路径 | 用途 |
|----------|------|---------|
| 架构 | `prd/3-technical-plan/1-architecture/` | 结构、框架、模式 |
| 时序图 | `prd/3-technical-plan/2-scenario-implementation/` | 实现蓝图 |
| API 规格 | `logos/resources/api/*.yaml` | 端点契约 |
| DB DDL | `logos/resources/database/*.sql` | 数据层契约 |
| 测试用例规格 | `logos/resources/test/*-test-cases.md` | 验证目标 |
| 编排测试 | `logos/resources/scenario/*.json` | 端到端目标（API 项目） |
| 项目配置 | `logos/logos-project.yaml` | 技术栈、依赖 |

### Step 2：规划分批策略（仅 `initial`）

> **适用范围**：本步骤**只适用于 `initial` 阶段**，即首轮从 0 到 1 的开发。此时还没有变更提案和 `tasks.md`，需要由实现者自行分批。
>
> **`launched` 变更下本步骤不适用。** merge 之后，[`slice-planner`](/zh/skills/slice-planner) 已经用六维打分、垂直/横向判别器与删后续证伪门确定了切片，并由 `openlogos slice plan` 写进 `tasks.md` 的 `[code]` 段，每个未勾行就是一片。这一段是唯一事实源。code-implementor **不得重新打分，也不得自行重新分批**，必须按顺序逐行消费 `[code]` 切片：做哪一片、一共几片，一律以 `[code]` 为准。如果觉得切片划分有问题，应停下来请求用 `slice-planner` 重新规划，而不是自己拆分或合并切片。

`initial` 阶段只有大任务才分批：六维（影响范围、行为复杂度、契约变化、测试规模、风险等级、不确定性）评分 8 分及以上。每批都必须**闭环**：

1. **拆分维度**：按场景（S01、S02）或按模块（auth、projects）
2. **批前声明**：列出本批覆盖的 UT/ST 用例 ID，确保可追溯到 `logos/resources/test/*.md`
3. **闭环要求**：每批交付业务代码 + 测试代码 + reporter
4. **禁止延后测试**：禁止「先写完所有业务代码，之后再补测试」

#### 消费 `[code]` 切片（`launched`）

- 每个未勾选的 `[code]` 行是一片：该片的业务代码、UT/ST 测试（行尾标注的 ID）与 reporter 一并交付。
- **宿主逐片注入时**（`openlogos next` 返回 `next_node.slice`），本轮只实现这一片。
- **没有逐片注入时**（手动执行、没有 driver），在本次会话内把**全部**未勾切片实现完（每片仍各自闭环），再交给 verify。不要做完第一行就停下等待一个不会到来的下一轮。
- 变更有两片及以上且存在 `TEST_SLICE_MANIFEST.json` 时，`openlogos verify` 执行**切片 checkpoint**：基线回归 + 已确认切片的测试 + 当前切片的测试，后续切片的测试为 pending；最后一片完成后执行全量最终验收。详见 [测试切片清单](/zh/specs/test-slice-manifest)。
- 该片测试与回归都通过后才勾选该片。不要改写 `[code]` 文本或 manifest。

### Step 3：生成业务代码

遵循时序图 Step 序列，并坚持：

**API 忠实度** —— 路由路径、HTTP 方法、请求/响应字段、状态码与错误格式必须与 API YAML 定义完全一致。

**DB 忠实度** —— 表名、列名、类型与约束必须与 DDL 匹配。多表写入必须使用事务。所有查询都必须参数化。

**异常处理** —— 时序图中的每个 EX 情况都需要对应的错误处理分支。不允许空 catch 块。多步骤失败需要补偿/回滚。

### Step 4：生成测试代码

**测试 ID 契约**：测试代码中的 ID 必须与 `test-cases.md` 完全匹配 —— `UT-S01-01` 原样使用，不得重命名或缩写。这些 ID 构成跨阶段契约：test-cases.md → 测试代码 → test-results.jsonl → acceptance-report.md。

**OpenLogos Reporter**：每个测试文件都按 `logos/spec/test-results.md` 模板嵌入 reporter。输出：`logos/resources/verify/test-results.jsonl`，JSONL 格式。先建共享 reporter 文件，再写测试用例。使用规范当前的模板：设置了 `OPENLOGOS_TEST_RESULTS_RESET=1` 时 reporter 只追加，由测试入口在每次框架运行之前清空一次结果文件（按文件隔离执行时不再互相抹掉结果）；Python reporter 只从测试函数本名提取用例编号。Java（JUnit）项目不在测试方法里调用 reporter——由注册的结果监听器上报每个方法的结果。

#### 按清单选文件的测试入口

分层验收与切片 checkpoint 把本次要执行的用例经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 交给测试命令。测试入口不收窄时门禁结论仍然正确，但每次都执行全量。在创建 reporter 的同一批里（0.16.31 起）：

1. 按 `logos/spec/test-results.md` 的模板创建入口，只改模板开头的常量（原测试命令、`INCLUDE`、`EXCLUDE`、结果文件路径）：
   - **vitest**——Node 入口（如 `scripts/run-tests.mjs`），加上模板的配置函数与 runner，接入 `vitest.config.ts`；
   - **pytest**——Python 入口（如 `scripts/run_tests.py`），并把收集阶段筛选加进放 reporter 的 `conftest.py`；
   - **jest**（0.16.41 起）——Node 入口以 `--runTestsByPath` 交付真实路径，并把模板的 jest 测试环境设为 `testEnvironment`；
   - **Maven / Gradle 上的 JUnit 5，或经 Vintage 引擎的 JUnit 4**（0.16.41 起）——结果监听器、发现后过滤器与清单解析三个类及其 ServiceLoader 注册；`junit-platform-launcher` 在测试编译期可见；不带 `-Dtest` / `--tests`，Gradle 命令必须带 `--rerun`。
2. 把 verify 的测试命令（`pre_run_command`，或 `regression_command` / `incremental_command`、`verify.modules.<id>` 命令组）指向入口。
3. 遵守模板的规则：入口只读取 `openlogos select-tests --format json` 的结果并按完整路径交付文件；清单为空数组表示执行零条（不启动框架，清空结果文件）；选中文件里清单外的用例按叶用例自己的编号筛掉；**reporter 不按清单丢弃结果**；命令不可用或不收窄时执行原测试命令。
4. 用例名（测试函数或方法名）必须以自己的用例编号开头（`it('UT-S01-01: …')`、`def test_UT_S01_01_…`、`void UT_S01_01_…()`），否则收窄时不会被启动。
5. 项目已有自己的按清单选文件实现时保留它。其他技术栈（Go、TestNG、Kotlin、vitest workspace、jest `projects`、自定义 runner）测试命令保持原样。

### Step 5：自检

每批次后，验证：

- [ ] API 路由与状态码匹配 YAML
- [ ] DB 操作使用 DDL 中的正确名称
- [ ] 多表写入使用事务
- [ ] 所有预先声明的 UT/ST ID 都存在于测试代码中
- [ ] Reporter 已嵌入且输出路径正确
- [ ] 测试入口已创建（模板覆盖的技术栈），verify 的测试命令已指向它；没有清单时结果与原测试命令相同
- [ ] `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 设为某一个用例编号时只有该用例有结果；设为 `[]` 时测试框架不启动、结果文件为零行
- [ ] reporter 中没有按清单过滤结果的代码
- [ ] 新增或修改的 `SMOKE-*` 有写出结果的 smoke runner（无 `smoke_runner_missing` / `smoke_cases_uncovered`）
- [ ] 无硬编码的敏感数据

### Step 6：引导后续步骤

1. 提示用户运行测试（如 `npm test`、`pytest`）
2. 确认 `test-results.jsonl` 已生成
3. 所有批次或切片完成后：引导用户运行 `openlogos verify`（Gate 3.6）
4. 如需代码质量审查：建议使用 [`code-reviewer`](/zh/skills/code-reviewer)

## 产出

| 产出 | 目标位置 |
|--------|-------------|
| 业务代码 | 项目源码树 |
| 测试代码 | 项目测试目录 |
| Reporter | 嵌入测试代码中 |
| JSONL 结果 | `logos/resources/verify/test-results.jsonl`（测试运行时生成） |

此 Skill 不在 `logos/resources/` 下产生文件 —— 代码进入项目源码树；JSONL 在测试运行时产生。

## 最佳实践

- **忠于规格是第一优先级** —— 大多数生产 bug 源自代码与规格之间的细微不一致
- **同一批次内业务代码先于测试代码无妨**，但两者必须在同一批次完成
- **别忘了 reporter** —— 没有 reporter 就无法通过 `openlogos verify` 自动验证
- **不要臆造测试 ID** —— ID 必须来自 test-cases.md，绝不自行创建
- **不要跳过异常处理** —— 时序图中的每个 EX 情况都需要一个代码分支
- **自检比返工便宜** —— 5 分钟的 Step 5 可避免 30 分钟的 code-reviewer 返工
- **批次粒度** —— 一个场景一批是最佳点；一个端点一批则过细

## 分层验收开启时的交付前自测

`verify.layered.enabled` 为 `true` 时（不论档位），交付前自测与验收用同一份清单（0.16.37 起）：

1. 执行 `openlogos layered status --format json`（只读，不受 guard 限制），读取 `data.plan`。`plan.eligible_test_ids` 就是此刻运行 `openlogos verify` 将执行的用例。**不得为取得清单运行 `openlogos verify`**——它是正式验收，也是人类确认点。
2. 只运行清单里的**用例**，不整文件执行、不自跑全量。使用测试入口之前先确认它会收窄：把清单放进 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，以入口的同一组 `--include` / `--exclude` 执行 `openlogos select-tests --format json`。只有 `data.narrowed` 为 `true` 且 `data.files` 非空时才执行入口；否则（如编号在运行时拼出，`reason: ids_not_found` 并给出 `missing_ids`）改用能精确定位单条用例的选择器，或停止并报告原因——不以整文件代替。
3. 不要执行 `plan.pending_test_ids`——那是后续切片的用例，现在必然失败。以清单为准，`plan.expansion.level` 只是说明。
4. `plan.gate_block` 不为空时（`layered_set_empty`、`main_path_invalid`、`main_path_over_limit`、`test_change_set_invalid`），verify 会在执行测试之前判 FAIL——先修正或报告。

不要「保险起见」再跑一遍全量：全量回归在发布前由 `openlogos verify --release` 完成。不要自行执行 `openlogos layered enable` / `disable`。

## 合并之后只改 delta

提案合并之后、归档之前，合并目标（含根目录 `spec/`、`skills/`）只能经本提案 `deltas/` 与增量合并 `openlogos merge <slug>` 修改。不要为测试临时改主文档；改 delta，等合并落盘后再测。已直接改过的：与新 delta 合并结果逐字相同时自动采用，否则用 `openlogos merge <slug> --restore-drift`。

## 相关 Skill

- 上一步：[`test-writer`](/zh/skills/test-writer) / [`test-orchestrator`](/zh/skills/test-orchestrator) —— 设计测试规格
- 下一步：[`code-reviewer`](/zh/skills/code-reviewer) —— 对照规格审查生成的代码

## 按冻结范围执行切片验收

按批准的 `[code]` 顺序实现，每片同时交付代码、归属用例和 OpenLogos reporter。`owned` 模式的 checkpoint 聚焦当前与已确认切片，最终全量回归由 driver 执行。
