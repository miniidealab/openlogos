# Delta 变更管理规范

> 版本：0.3.0
>
> 本文档定义 OpenLogos 的 Delta 变更管理机制。每次功能迭代或 Bug 修复，先创建变更提案，审核通过后再合并回主文档。确保变更过程可追溯、可审核、可回滚。

## 核心原则

1. **不直接修改主文档**：每次变更先在 `logos/changes/` 中创建提案
2. **影响分析先行**：在 `proposal.md` 中明确变更范围和部署影响
3. **按需传播**：不是每次都全链路更新，只更新受影响的环节
4. **部署可追溯**：需要部署的提案必须产出部署 delta、部署任务和冒烟测试方案
5. **归档留痕**：变更完成后归档，保留完整历史
6. **guard 互斥**：同一时间只允许一个活动提案；存在活动 guard 时，必须阻止新的 `openlogos change`

## 目录结构

```
project-root/
└── logos/
    ├── resources/                    # 主文档（当前已生效的"真相"）
    │
    └── changes/                      # 变更提案工作区
        ├── add-remember-me/          # 一个变更提案
        │   ├── proposal.md           # 变更说明
        │   ├── tasks.md              # 实现任务清单
        │   └── deltas/               # 增量修改（Delta）
        │       ├── prd/
        │       ├── api/
        │       ├── database/
        │       └── scenario/
        │
        └── archive/                  # 已完成变更的历史归档
            └── add-remember-me/
```

> `logos/.openlogos-guard` 是活动提案锁文件。只要它指向 `logos/changes/` 下一个未归档提案，`openlogos change` 就必须拒绝创建新的提案，直到当前提案被 `openlogos archive` 归档后释放锁。

## 文件规范

### proposal.md

变更说明文档。**其形态的唯一来源是脚手架**：`openlogos change <slug>` 由
`proposalTemplate`（`cli/src/i18n.ts`）在磁盘上写出完整的 `proposal.md`，章节集合随 CLI 版本演进。
**其必填判据的唯一来源是 change-lint**：canonical 必填章节由 `PLAN_SECTION_REGISTRY`
（`cli/src/lib/plan-package-contract.ts`）经 L0 执行，UI/UX 声明段由 L7 执行。

**本规范不复述章节清单。** 章节是否必填不由文档决定；文档里再抄一份清单，只会与脚手架、与判据三方漂移，
而漂移会被 lint 掩盖到某个不设门的段丢失为止。要知道当前的章节集合，读脚手架产物或跑
`openlogos change-lint`，不要查本节。

同理，填写方式也只有一条规则：**在脚手架产物上原地逐段填写，禁止整篇重写**。脚手架含不由 lint 强制的段
（当前为「最小实现论证」），整篇重写会静默丢失它们。填写要点见 `skills/change-writer/SKILL.md`
Step 4 与 §canonical scaffold 保真。

`## 部署影响` 是人工审核依据。CLI 的部署状态判断以 `tasks.md` 的 `[deploy]` section 和提案目录标记文件为准，不解析自由文本作为唯一依据。

`## 部署影响` 同时也是提案级部署决策入口。CLI 应从该章节解析结构化决策，并与 `tasks.md` 的 `[deploy]` section 交叉校验：
- `是否需要部署：否` 时，不得创建 `[deploy]` section；verify PASS 后下一步为 archive。
- `是否需要部署：是` 时，必须创建 `[deploy]` section，并在 delta 阶段补齐部署方案影响；verify PASS 后下一步为人类确认部署。
- `是否需要 smoke：是` 只在已部署后生效；smoke 仍由 `openlogos smoke` 独立执行。
- 旧提案缺少结构化部署影响时，CLI 可回退到 `[deploy]` section 与模块级默认值，但必须标注兼容来源。

### tasks.md

实现任务清单，使用结构化 section 格式，每个 section 对应提案流程中的一个阶段。完整格式规范见 `spec/tasks-spec.md`。

```markdown
# 实现任务

## [delta] 规格变更
- [ ] 产出 delta 文件到 deltas/prd/1-product-requirements/ — 更新需求文档
- [ ] 产出 delta 文件到 deltas/api/ — 更新 API YAML

## [code] 代码实现
- [ ] 实现 src/xxx 中的业务逻辑
- [ ] 编写对应测试

## [deploy] 部署任务
- [ ] 按部署方案部署到 staging
- [ ] 确认迁移、配置、服务启动和回滚预案
```

Section 标记规则：
- `## [delta]` — delta 文档产出任务，该 section 全部勾选后可进入 `ready-to-merge`
- `## [code]` — 代码实现任务，直接修改源文件，不产出 delta
- `## [deploy]` — 部署执行任务，只能在 verify PASS 后、人类明确确认后执行
- 纯代码提案可只有 `[code]` section（无 `[delta]`），CLI 会直接跳过 delta-writing 阶段
- 不需要部署的提案不得创建 `[deploy]` section
- 旧格式（无 section 标记）向后兼容，降级为全局勾选判断

> **注意**：`openlogos verify` 和 `openlogos smoke` 是独立 CLI 操作节点，不应写入 tasks.md 作为可勾选任务。tasks.md 只追踪 delta、代码和部署执行任务。

### deltas/ 目录

增量修改文件，使用标记格式：

```markdown
## ADDED — [新增内容标题]
[新增的完整内容]

## MODIFIED — [修改内容标题]
[修改后的完整内容，替换主文档中同名章节]

## REMOVED — [删除内容标题]
[说明删除原因；删除锚定章节全节，建议同时列出该节 ID 供审计]

## REMOVED-ITEMS — [被删条目所在章节锚]
[纯声明性标记：逐行点名被删 ID（- <ID> — <删除原因>）；merge 不据其执行编辑]
```

**条目守恒契约（S37，merge-conservation-archive-audit）**：

- `MODIFIED` 是**整章节替换**——块内容必须携带该章节**全量**应保留正文；目标章节根标题由章节锚唯一解析后原位保留，正文不得为满足守恒而重复根标题；**不得隐式删除既有条目**。
- **`MODIFIED` 的替换范围（lint-modified-sibling-section-collision）**：自锚标题起，到目标文档中**下一个同级或更高级标题**止——**不是整份文档**。正文内与锚同级或更浅的标题不会替换兄弟章节，而是被合成器**合法下沉**为锚章节的子节（相对子标题写法）；原兄弟章节原样保留。整篇改写含多个同级章节的文档时，**每个章节各写一个 `MODIFIED` 块**，只携带该章节自己的正文。凡因此导致合成后态**测试 ID 重复**，由 `openlogos change-lint` L4 以 `delta_test_id_duplicate` fail-closed 拒绝——lint 侧对本提案触及的 test 目标集合以同一合成器求后态、调用同一 `buildTestChangeSet`，与 merge 合成期的 `test-change-set-duplicate-id` **逐字同判据**（merge 准入预检同源）；标题同名本身不是违规。
- **最终章节结构是 retained 的计算对象**：目标侧 existing 从命中的根标题开始抽取；MODIFIED 侧 retained 必须用目标命中的真实 heading level/text 重建同一根标题，再拼接块正文抽取。对于 `## S10 ...`、`## D12：...`、`## 2.3 ...`，控制锚已保留根标题身份，不得误报根 ID 被删除。
- **安全重建边界**：只有锚唯一命中后才可使用目标 `hit.level` / `hit.text`；禁止从 anchor 字符串扫描 ID，因为标题路径父级或散文 token 可能形成保留伪证。锚 0 命中或多命中继续 fail-closed，不构造 retained 根标题。
- **最小豁免**：根标题重建只证明该根标题自身仍在最终文档中。原章节内嵌标题、测试表 ID、场景表行及其表身份仍须逐结构位置保留；真正缺失时照常报 `delta_implicit_id_removal`。
- **带稳定 ID 的条目**（测试 ID `UT-*` / `ST-*` / `SMOKE-*`、场景 ID `SXX`、决策 ID `DXX`、多级节号含字母后缀，由 ID 模式注册表统一定义）的显式删除有两种形态，`REMOVED` 基本语义零改动：
  1. **删整节**：`REMOVED — <唯一章节锚>`，删除锚定章节全节；该节全部既有结构化 ID 视为随章节显式删除。
  2. **删部分条目**：`MODIFIED — <章节锚>`（携带删除后剩余的全量内容）**成对搭配** `REMOVED-ITEMS — <同一章节锚>`（逐行点名被删 ID）。REMOVED-ITEMS 是**纯声明性标记**——物质变更由 MODIFIED 的整节替换完成，merge / merge-executor 不据 REMOVED-ITEMS 执行任何编辑，它只作为守恒判据的点名采信来源与审计记录。
- **章节锚唯一定位（fail-closed）**：段标记标题即章节锚，目标标题在主文档中重复时必须用**标题路径锚**（父级到目标级以 ` > ` 连接）；锚解析到 0 个或 ≥2 个章节一律 fail-closed（`delta_section_anchor_unresolvable`），禁止取第一个命中、合并同名章节或按内容反猜。
- **结构化归属**：守恒计数只认结构位置（标题中的 SXX/DXX/节号、测试表 ID 首列、场景表行首列及表身份）；散文提及、非 ID 列单元格、代码围栏引用不构成「保留」也不构成「点名」；保留与点名必须归属 ID 原所在章节，跨章节引用不背书。
- 机器门：`openlogos change-lint` L8 与 `openlogos merge` 打包调用**同一守恒判据**——逐触及章节对账，既有结构化 ID 凡未在同锚真实最终章节中保留、未被同锚 REMOVED-ITEMS 点名、也未随整节 REMOVED 删除者判 `delta_implicit_id_removal`；点名 ID 不属于锚定章节判 `delta_removed_unknown_id`。lint exit 2 报红、merge 拒绝生成 MERGE_PROMPT（与模板骨架拒绝同级）。目标主文档不存在（全新文档）时跳过守恒。L4 段标记检查承认 `REMOVED-ITEMS` 为合法标记（仅含 REMOVED-ITEMS 而无物质变更块的 delta 仍非法）。
- merge-executor 合并落盘后须做**事后点数**自检：合并后主文档实际结构化 ID 集合 == 合并前 − REMOVED 整节 ID − REMOVED-ITEMS 点名 + 新增；不符即报告并暂停、**不写 `SPEC_MERGED`**（见 `skills/merge-executor/SKILL.md`）。
- 残差：无稳定 ID 的散文内容不在机器门内，其「不得隐式删除」为写作契约；散文所在章节的整体消失仍被章节级 ID 守恒抓住。

Delta 文件的目录结构映射主文档目录：
- `deltas/prd/` → 对应 `logos/resources/prd/` 的变更
- `deltas/api/` → 对应 `logos/resources/api/` 的变更
- `deltas/database/` → 对应 `logos/resources/database/` 的变更
- `deltas/scenario/` → 对应 `logos/resources/scenario/` 的变更
- `deltas/test/` → 对应 `logos/resources/test/` 的变更
- `deltas/spec/` → 对应项目根目录 `spec/` 的方法论规范变更
- `deltas/skills/` → 对应**项目根目录 `skills/`** 的 Skill 文档变更（权威目标）；`logos/skills/` 是 merge 后由既有同步机制从根 `skills/` 再生成的 dogfood 副本，**不得作为该类 delta 的直接合并目标**

部署方案 delta 使用 `deltas/prd/3-technical-plan/3-deployment/`，合并目标为 `logos/resources/prd/3-technical-plan/3-deployment/`。

`openlogos merge` 会递归扫描上述目录，保留子目录映射。例如 `deltas/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` 会合并到 `logos/resources/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md`。

## 变更工作流

> **核心原则（两档模式）**：`openlogos merge`、`openlogos verify`、部署执行、`openlogos smoke`、`openlogos archive` 和 `git push` 在**半自动 / 手动模式（无 `--auto`）**下是人类确认点——AI 可提醒、解释、准备命令；未经用户明确授权不得执行，不得在"顺手完成流程""按流程走完"等隐式场景中自动触发；用户以明确请求或 slash command 授权时可代为执行。在**全自动 / 无人值守模式（`openlogos next --auto`）**下，用户选择 `--auto` 即构成对该提案全链路的 **standing run-scoped 授权**：上述确认点中**代码已绿之后的盖章 / 发布动作**——`verify`、部署执行、`smoke`、`archive`、`git push`——以及可跳 flow 门（含 merge 的 `spec-exit`）**自动放行执行**，每次放行向 `GATE_AUTO_PASSED` 追加审计行。standing 授权**不覆盖**部署审批（`openlogos approve`）、晋级越过（`--force-promote`）与已配置门禁的环境登记表的修改，这三类动作只能由人经宿主原生审批产生（来源变更 environment-promotion-approval，D14，见下第 3 条）。
>
> **无人值守模型（统一）**：launched flow 中的人类停顿点按性质分三类，`--auto` 区别对待：
>
> 1. **可跳 flow 门**（`plan` 出口 `plan-exit` 批准方案、`spec` 出口 `spec-exit` 审 delta + 授权合并、`slice` 出口 `slice-exit` 切片待批准、`deliver` 入口 `deliver-entry` 部署执行，均 `skippable:true`）：`--auto` 自动放行（既有行为不变）；放行依据是**本次 `--auto` 响应的 `gate_auto_passed=true`**（live 决策），每次放行写 `GATE_AUTO_PASSED`（append-only 审计、历史审计行不构成对后续动作的授权）。
> 2. **代码已绿后的盖章 / 发布红线步骤**（`verify`、`smoke`、`archive`、`git push`——非 skip-gate flow 门，由 CLI / 宿主 driver 驱动）：`--auto` 下由 **standing run-scoped 授权**自动执行（选择 `--auto` 即授权至 `archive`），每次执行写 `GATE_AUTO_PASSED` 审计行。其中 `git push` **无需任何 marker / guard 改动**——PreToolUse guard 的 Bash 命令安全白名单本就放行 `git push`（`^git push` 在 guard-check 的安全模式内），guard 从不拦截 `git push`；唯一约束是生成的指令文本（AGENTS.md/CLAUDE.md）：全自动下指令文本授权 AI 自动 push，半自动 / 手动下指令文本要求人工确认。
> 3. **硬红线（任何模式、含 `--auto` 都绝不自动放行）**：`gate:implement:loop-exhausted`（达迭代上限仍未过测试的未收敛 / 未绿代码）。其默认 `skippable:false`、即使 `--auto` 也照常阻塞、仅 overlay `set-loop` 的 `set.exhausted_gate.skippable:true` 可单点 opt-in 放行——这套逻辑**完整保留、一字不改**。放行未收敛代码与「全自动发布的是已验证成果」的前提直接相悖，故 `loop-exhausted` 是该前提的守门人，永不纳入全自动放行。
>    另一条硬红线（来源变更 environment-promotion-approval，决策 C03，D14）：**目标环境要求审批（`require_approval: true`）而该版本未获审批，或晋级检查（`promote_from`）未通过**。`openlogos deploy` 以 `DEPLOY_APPROVAL_REQUIRED` / `DEPLOY_PROMOTION_UNVERIFIED` 零执行结束，部署停在「等待审批」或「晋级未满足」；`--auto` 不放行，AI 在任何模式下都不得自行执行 `openlogos approve`、不得加 `--force-promote`、不得换环境或版本、不得改用手工部署或 `deploy-done`（`deploy-done --env` 对受门环境以 `DEPLOY_DONE_GATED_ENV` 拒绝），也不得修改已配置门禁的登记表来关闭门禁（guard 以宿主原生审批或阻断处理，见 `spec/pretooluse-guard.md`）。人批准（审批写入账本）后宿主重新驱动即可继续，不新增恢复机制、flow 节点、门或 marker。未配置这两道门的环境不受本条影响。
>
> **默认 / 手动模式（无 `--auto`）行为完全不变**：merge / verify / 部署执行 / smoke / archive / git push 全部停在对应人类确认点等明确授权（部署目标可能是测试环境而非生产，故 deliver 门纳入可跳门）。**R2 安全闸保留**：仍卡在未完成 overlay 节点时，任何放行（含可跳门）都不触发。
>
> **规格驱动代码**：代码实现必须在规格合并进主文档之后才能开始，不允许基于 delta 草稿直接写代码。

```
1. 创建变更提案（CLI）
   └── openlogos change {slug}
   └── 生成 logos/changes/{slug}/proposal.md + tasks.md + deltas/
   └── 写入 logos/.openlogos-guard，锁定当前活动提案

2. AI 辅助填写提案（change-writer Skill）
   └── AI 分析影响范围，填写 proposal.md 和 tasks.md（plan 段只产 [delta]/[deploy]，不划分 [code] 切片）
   └── 等待用户确认提案内容后，才开始产出 delta

3. 按 tasks.md 逐项产出 Delta 文件（各阶段 Skill）
   └── 每完成一项任务，将增量变更写入 deltas/ 对应子目录
   └── AI 每完成一项任务后，立即将 tasks.md 中该项从 [ ] 更新为 [x]
   └── 对应 proposal_step: delta-writing

4. 审核变更提案
   └── 团队/自审 proposal.md 和 delta 文件
   └── delta 任务全部勾选且存在可合并 delta 后，对应 proposal_step: ready-to-merge

5. 开启合并事务（CLI）【人类确认点；--auto 下 spec-exit 门自动放行】
   └── openlogos merge {slug}
   └── 校验 deltas/（守恒 L8、模板骨架等）后创建合并事务 MERGE_TRANSACTION.json（phase: collecting）
   └── 成功后置条件二分（跨仓合同）：no-delta 提案当场写 SPEC_MERGED、前沿即进；
       有 delta 提案创建（或幂等返回既有非终态 / 终态归档让位后重建）事务——
       exit 0 + 事务在盘且 phase 合法 = 本跳成功，前沿推进 merge-generated、停在 apply 前为合法中间态
   └── 对非终态事务重跑 merge 幂等返回现状，不重复创建
   └── legacy 测试模式（NODE_ENV=test + 内部开关）仍生成 MERGE_PROMPT.md / MERGE_PROMPT_GENERATED，仅供 0.13.x 合同回归；生产路径不产生这两个文件

6. AI 执行合并（merge-executor Skill）
   └── merge-executor 按事务合同逐 slot 提交最终内容：
       openlogos merge transaction submit-content → seal → apply
   └── apply 原子落盘主文档（logos/resources/）、metadata 与 receipt，并由事务最后写入 SPEC_MERGED，
       表示“主规格已合并，可以开始切片规划/代码实现”
   └── 合并完成后，AI 自动 commit 规格文档变更（告知用户，无需确认）
   └── commit message 格式：docs({slug}): merge spec deltas

7. 切片规划（slice-planner Skill）【slice 出口 slice-exit 为人类确认点；无人值守 --auto 下可放行】
   └── 前置 auto-reset（enforce-slice-stage-ordering）：进入本步骤前，CLI 已在「进入 slice 段」的确定性动作上自动清理任何提前填充的 [code]——有 delta 提案于 openlogos merge 时、纯代码提案于 plan 门放行（写 PLAN_APPROVED）时，把 [code] 重置为占位并把旧内容备份到提案目录 CODE_AUTORESET（append-only jsonl，可追溯）；故 slice-planner 恒从空 [code] 开始划分。清理幂等、不阻断流程、无人值守自愈（见 spec/flow-spec.md §12.7）
   └── 仅当提案 code_required（tasks.md 有非空 [code] section）时进入；纯文档提案整段跳过，直接进入步骤 8/9
   └── slice-planner 以已合并的规格 + 真实 UT/ST 测试 ID 为输入，逐片过「删后续证伪门」划分 [code] 切片
   └── [code] 切片为「唯一事实源」，下游 code-implementor 忠实逐片消费、不重新分批
   └── 对应 proposal_step: ready-to-implement
   └── slice 出口「切片待批准」门：默认/手动模式须人类确认后进入实现；无人值守 --auto 模式自动放行 slice-exit（写 SLICES_APPROVED marker + 追加 GATE_AUTO_PASSED 审计行），放行后前移到 coding

8. 实现代码（code-implementor Skill）
   └── 按合并后的主文档与 slice-planner 写定的 [code] 切片，逐片实现业务代码 + 测试代码 + OpenLogos reporter
   └── 代码实现完成后，AI 自动 commit 代码变更（告知用户，无需确认）
   └── commit message 格式：feat/fix({slug}): implement changes

9. 运行验收（CLI）【人类确认点；--auto 下 standing 授权自动运行】
   └── 用户运行 openlogos verify，生成验收报告
   └── 无人值守 --auto 模式：由 standing 授权自动运行 verify，写 GATE_AUTO_PASSED 审计
   └── 验收通过（PASS）→ 继续步骤 10
   └── 验收失败（FAIL）→ 修复代码后重新运行，不需要重走 merge 流程
   └── ⛔ 若 loop 激活且达上限仍未收敛（loop-exhausted），--auto 照常阻塞、绝不放行未绿代码（硬红线）

10. 部署执行（如需要）【人类确认点；无人值守 --auto 下可经 deliver 门自动放行】
   └── 仅当 VERIFY_PASS 存在、提案级 `是否需要部署：是` 且 tasks.md 有 [deploy] section 时进入
   └── 默认/手动模式：用户必须明确授权 AI 执行部署
   └── 无人值守 --auto 模式：deliver 入口门 skippable:true，openlogos next --auto 自动放行该门，以本次响应 gate_auto_passed=true 为本次部署的放行依据（追加 GATE_AUTO_PASSED 审计行；历史审计行不构成后续授权），AI 据此执行本次部署
   └── AI 必须读取合并后的部署方案文档和 [deploy] section
   └── 部署完成后生成 logos/resources/verify/deployment-report.md
   └── 部署完成后写入 logos/changes/{slug}/DEPLOY_DONE
   └── 部署失败时不得写入 DEPLOY_DONE，应输出失败点和回滚建议

11. 运行部署后冒烟测试（CLI）【人类确认点；--auto 下 standing 授权自动运行】
   └── 仅当提案级 `是否需要 smoke：是` 且 DEPLOY_DONE 存在时运行 openlogos smoke
   └── 默认/手动模式：AI 未经明确授权不得自动运行 smoke
   └── 无人值守 --auto 模式：由 standing 授权自动运行 openlogos smoke（写 GATE_AUTO_PASSED 审计）；前置门禁（VERIFY_PASS / DEPLOY_DONE / [deploy] 全勾 / smoke_required）与 sandbox/runner 覆盖判定均不变
   └── openlogos smoke 读取 smoke 结果并生成 logos/resources/verify/smoke-report.md
   └── 冒烟通过写入 SMOKE_PASS
   └── 冒烟失败写入 SMOKE_FAIL
   └── SMOKE_PASS 后才能归档提案；无需 smoke 的提案在部署完成后可归档

12. 归档变更（CLI）【人类确认点；--auto 下 standing 授权自动归档】
   └── openlogos archive {slug}
   └── 默认/手动模式：AI 未经明确授权不得自动归档
   └── 无人值守 --auto 模式：由 standing 授权自动 archive（写 GATE_AUTO_PASSED 审计）
   └── 将 logos/changes/{slug}/ 移入 logos/changes/archive/
   └── 若当前 guard 指向该提案，则删除 logos/.openlogos-guard
   └── 归档完成后，AI 自动 commit 归档变更（告知用户，无需确认）
   └── commit message 格式：chore({slug}): archive change proposal

13. 推送到远端（Git）【人类确认点；--auto 下由 standing 授权自动 push】
    └── 默认/手动模式：AI 提示用户确认是否执行 git push，未获授权不得自动推送
    └── 无人值守 --auto 模式：archive 完成后由 standing 授权自动 push（写 GATE_AUTO_PASSED 审计）
    └── git push 无需任何 marker / guard 改动：PreToolUse guard 安全白名单本就放行 git push，唯一约束是指令文本，全自动放开即可
```

**merge 中间态与前沿推进（fix-merge-flow-transaction-contract）**：有 delta 提案在步骤 5 成功后、步骤 6 apply 完成前，`SPEC_MERGED` 尚未落盘、前沿停在 `apply-merge` 节点——这是**合法中间态**，宿主不得判失败；`proposal_step` 于开事务后即推进 `merge-generated`（权威事实 = `MERGE_TRANSACTION.json` 在盘，见 `spec/flow-spec.md` 与架构「四十七」），`status` / `next` 在活跃事务在场时必挂 `data.merge_transaction` 只读投影供分流（契约见 `spec/cli-json-output.md`）。

### commit 粒度规则

| 变更类型 | commit 策略 |
|---------|------------|
| 需求级 / 设计级变更 | 至少 3 个 commit：规格（Step 6）+ 代码（Step 8）+ 归档（Step 12） |
| 接口级变更 | 至少 2 个 commit：规格+代码合并（Step 6 / 8）+ 归档（Step 12） |
| 代码级修复 | 至少 2 个 commit：代码（Step 8）+ 归档（Step 12） |

## 变更传播规则

不是每次变更都需要全链路更新。根据变更类型决定影响范围：

| 变更类型 | 最少需要更新 | 说明 |
|---------|------------|------|
| 需求级变更 | 全链路 + 部署影响分析 | 需求变了，所有下游都可能受影响 |
| 设计级变更 | 原型 + 场景 + API/DB + 编排 + 代码 + 部署影响分析 | 需求不变，实现方案调整 |
| 接口级变更 | API/DB + 编排 + 代码 + 部署影响分析 | 设计不变，接口细节调整 |
| 部署级变更 | 部署方案 + smoke 用例 + `[deploy]` 任务 | 发布平台、环境变量、迁移、回滚、健康检查变化 |
| 代码级修复 | 代码 + 重新验收 + 部署影响分析 | Bug 修复，不涉及设计变更时仍需判断是否需要重新部署 |

## 提案级部署决策优先级

部署与 smoke 的判断顺序如下：
1. 活跃提案存在时，优先读取 `proposal.md` 的 `## 部署影响`。
2. `tasks.md` 的 `[deploy]` section 是部署执行任务的结构化证据，必须与 `proposal.md` 一致。
3. `logos-project.yaml` 的模块级 `deployment_required` / `smoke_required` 是 Initial 阶段和历史提案的默认值，不得覆盖活跃提案的明确决策。
4. 文档-only 或规格-only 提案声明无需部署时，即使模块默认需要部署，verify PASS 后也直接建议 archive。
5. 部署决策缺失或冲突时，CLI 应输出警告，并采用保守策略：不自动部署，等待用户修正提案。
6. `deployment_decision_conflict=true` 时，deploy、smoke、archive 均不得作为主动作；用户必须先修正 `proposal.md` 或 `tasks.md`。

## Git 集成

- 每个变更提案对应一个 Git 分支：`change/{change-name}`
- 分支合并时，`logos/changes/{change-name}/` 同步移入 `logos/changes/archive/`
- 重大变更在文档顶部的"最后更新"时间戳中标注

### 归档定位：audit-only（S37，merge-conservation-archive-audit）

**提案一旦归档，其内容仅供审计（audit-only）**：

- `logos/changes/archive/` **不是任何规格内容的事实源**。当前有效的一切规格必须自足于 `logos/resources/`（方法论规范在根 `spec/`、Skill 在根 `skills/`）。
- **任何流程、Skill、CLI 均不得依赖读取 archive 内容**（现状即「archive 只写不读」，本条将其固化为红线）。
- **archive 过期后可整体或部分删除**，删除不得损失任何当前有效信息；`MERGE_PROMPT.md` 等纯派生物由「全部可删」覆盖，无需单独分类。清理动作由项目按需自行执行，OpenLogos 不强制保留期。
- 条目守恒门（见「deltas/ 目录」节）是本契约的机器保障：内容退出 resources 只能显式发生（整节 REMOVED 或 REMOVED-ITEMS 逐 ID 点名）并留有记录，故删除 archive 不产生「唯一事实源」损失。

### commit 时机与 message 规范

AI 在以下三个节点自动提交（告知用户，无需确认）：

| 节点 | commit message 格式 | 包含内容 |
|------|-------------------|---------|
| merge 完成后（Step 6） | `docs({slug}): merge spec deltas` | logos/resources/ 下的规格文档变更 |
| 代码实现完成后（Step 7） | `feat/fix({slug}): implement changes` | 业务代码 + 测试代码 |
| archive 完成后（Step 11） | `chore({slug}): archive change proposal` | logos/changes/archive/ 归档文件 |

push 是独立的人类确认点（Step 12），AI 必须等待用户明确授权后才执行。


### 决策记录沉淀（S38，decision-record-capability）

**目的**：把设计决策的**理由**从「只活在 archive 的 proposal 变更原因里」沉淀为 `logos/resources/decisions/` 下可检索的活文档。archive 归档后仅供审计、可删除（S37），若决策理由只活在 proposal 里则归档即失联；决策记录使「为什么这样设计」成为当前有效规格的一部分。

**「变更原因」与「决策记录」分工（升格判据）**：
- **变更原因**：`proposal.md` 每案必填的叙述性动机，留在 proposal / archive，**不机械复制进 resources**。
- **决策记录**：`logos/resources/decisions/` 下**少数**值得长期复盘的拍板。满足任一即升格——① 立了未来变更必须遵守的不变量 / 约束；② 在真实备选间取舍且被否项可能被重提；③ 跨多个规格 / 组件。一句话测试：「读合并后的规格本身能否还原这个 why？」能→不升格；会丢 why 与被否方案→才升格。bug 修复 / 机械重构 / 发版 bump / trivial 不升格。

**两阶段 bootstrap（delta-r1 F1）**：`deltas/decisions/` 是尚未注册的 delta 类别，现行 `delta-classify.ts` 会判 `delta_path_invalid`、`openlogos merge` 拒绝创建合并事务（legacy 测试模式下为拒绝生成 `MERGE_PROMPT`）；注册该类别属代码、只能 merge 后实现。故引入本能力的变更**先合并能力规格 + 在代码注册 `decisions` 类别与索引扫描**，**首条真实决策记录由后续变更**在注册上线后产出。

**流程接入（不强制、零负担、走既有 delta 通道；落盘所有者 = merge-executor）**：
1. change-writer 在 `proposal.md` 新增**可选**「已确定的设计决策」章节（每条含**拟定** `DXX`、决策一句话、理由摘要——拟定号不硬编，最终号由 merge-executor 按公式定）。
2. 含该章节的提案，`tasks.md` `[delta]` 必须规划 `deltas/decisions/<module>-DXX-<slug>.md` 决策记录 delta。
3. **`openlogos merge` 只校验 delta（含 `decisions` 类别合法性、S37 守恒 L8）+ 创建合并事务（legacy 测试模式为生成 `MERGE_PROMPT` / `MERGE_PROMPT_GENERATED`）——不写资源、不改计数器**。
4. **merge-executor 在 apply 时**（同一提交内）：按分配公式定号——`base = max(configured_next_id ?? 1, max(【已落盘】DXX，空集=0)+1)`（**基准只含已落盘、不纳入本批待落盘 DXX**，delta-r2 F5），候选按稳定序第 `i` 条 `expected_i = base + i`，校验「文件名==标题==`expected_i`」、拒重复 → 落盘决策记录到 `logos/resources/decisions/` → 持久化 `decision_counter.next_id = base + 候选数`（对齐 `scenario_counter` / `feature_counter` 的 AI 维护语义）→ 更新 `resource_index`（内容化 desc 由 `sync-resource-index.ts` 扩展扫描器生成）→ 事后 ID 点数自检通过后写 `SPEC_MERGED`。失败回滚（不提前消耗编号）、重试幂等。详见 `skills/merge-executor/SKILL.md`。
5. **不含该章节的提案，全流程行为与现状完全一致（零回归、零负担）**；**不新增 `openlogos decision` CLI 命令**。

**change-lint 提示（warning 级，不阻断门）**：proposal 含「已确定的设计决策」章节但 `[delta]` 无 `deltas/decisions/` 任务时，`openlogos change-lint` 产 warning（`decision_record_section_without_delta`），走独立 `warnings[]` 通道、**不改 exit code、不进 `ChangeLintViolationCode` 闭合枚举**；契约见 `spec/cli-json-output.md` §3.15（`warnings` 仅非空时出现、否则省略）。「是否值得记决策」是判断题、非机器可判定事实，故取 warning 而非 violation。

**守恒与 superseded 生命周期（承 S37 守恒门）**：`DXX` 纳入条目守恒门 ID 模式注册表，决策记录条目删除必须显式（`REMOVED` 删整条 / 同锚 `MODIFIED` + `REMOVED-ITEMS` 点名）。推翻旧决策**不删除**，用 `MODIFIED` 携整条剩余全量、仅把「状态」改为 `superseded by DYY` 并由新记录引用旧 `DXX`——决策历史留在 `logos/resources/decisions/` 活文档内、可检索、不依赖 archive。

**非目标**：不追溯为存量已归档提案补写决策记录；不强制所有提案产出决策记录；不实现 archive 保留策略 / `archive --prune`（issue #12 请求 2，团队已暂缓）。

## MERGE_PROMPT.md 文件规范

> **legacy 范围（fix-merge-flow-transaction-contract）**：自 0.14.x 起本节仅适用于 **legacy 测试模式**（`NODE_ENV=test` + 内部开关，供 0.13.x 合同回归）；生产路径的 `openlogos merge` 走合并事务（`MERGE_TRANSACTION.json` → submit-content → seal → apply），**不生成本节文件**。守恒 / 模板骨架等校验失败时生产路径同样拒绝创建事务（错误文案中「拒绝生成 MERGE_PROMPT」在事务语义下等价于「拒绝创建合并事务」）。

`openlogos merge` 命令（legacy 测试模式）自动生成的指令文件，结构如下：

```markdown
# Merge Instruction

## 变更提案
- 提案名称：{slug}
- 提案目录：logos/changes/{slug}/

## 提案内容
[从 proposal.md 中读取的完整内容]

## 需要合并的 Delta 文件

### 1. {delta-relative-path}
- Delta 文件：`logos/changes/{slug}/deltas/{category}/{relative-file}`
- 目标目录：`{target-dir}/`
- 操作：读取 delta 中的 ADDED / MODIFIED / REMOVED 标记，合并到目标目录中对应的主文档

## 执行要求
1. 逐个 Delta 文件处理，每处理完一个报告修改摘要
2. 对于 ADDED 标记：在主文档的指定位置插入新内容
3. 对于 MODIFIED 标记：替换主文档中同名章节的内容
4. 对于 REMOVED 标记：从主文档中删除对应章节
5. 保持主文档的原有格式和风格
6. 如果主文档有"最后更新"时间戳，同步更新
7. 所有变更完成后，列出修改清单
8. 所有变更合并完成后，自动执行 git commit（告知用户，无需确认）：
   `git add -A && git commit -m "docs({slug}): merge spec deltas"`
9. 写入 `logos/changes/{slug}/SPEC_MERGED`
   然后提示用户：按更新后的规格实现代码；代码完成后运行 `openlogos verify`；如有 `[deploy]` section，验收通过后由用户明确授权部署，再运行 `openlogos smoke`；最后明确授权执行 `openlogos archive {slug}`。
```

## CLI 命令

```bash
# 创建变更提案
openlogos change add-remember-me

# 生成合并指令（由 AI 执行实际合并）
openlogos merge add-remember-me

# 归档已完成的变更
openlogos archive add-remember-me
```

## AI Skills 集成

- **change-writer**：在 `openlogos change` 后使用，辅助填写 proposal.md 和 tasks.md
- **merge-executor**：在 `openlogos merge` 后使用——生产路径按合并事务合同逐 slot 提交最终内容（submit-content → seal → apply，`SPEC_MERGED` 由事务写入）；legacy 测试模式读取 MERGE_PROMPT.md 执行实际合并

## no-delta spec-complete

纯代码提案（无 `[delta]` section）不进入 `write-delta`，但仍必须完成 spec-complete。spec-complete 的统一入口为：

```bash
openlogos merge <slug>
```

当提案没有 delta 文件时，`merge` 执行 no-op merge：

1. 不生成 `MERGE_PROMPT.md`；
2. 不修改主规格；
3. 写入 `logos/changes/<slug>/SPEC_MERGED`；
4. marker 内容标明 `type:"no_delta_spec_complete"`、`reason` 与 `completed_at`；
5. 已存在 `SPEC_MERGED` 时幂等返回。

### 生命周期位置

```text
plan → spec-complete(no-delta merge) → slice → implement → deliver → close
```

对于无 `[delta]` 的纯代码提案：

- `delta_required=false` 表示跳过 `write-delta`；
- `SPEC_MERGED` 表示 spec-complete 已完成；
- 缺 `SPEC_MERGED` 时，`next/status` 返回 `spec-complete-required`；
- spec-complete 后若缺真实测试 ID，`next/status` 返回 `test-id-required`；
- 只有两者满足后，才允许进入 `plan-slices`。

### 责任边界

- OpenLogos CLI 负责写入 no-delta `SPEC_MERGED`、派生前沿与诊断。
- `slice-planner` 负责保持严格前置，不绕过 marker 与真实测试 ID。
- RunLogos 等宿主只按 `next/status` 派发，不自行越级调用 `slice-planner`。

## 机器契约版本握手与消费方保守模式（contract-self-description）

`openlogos status` / `openlogos next` 的机器 JSON 输出是 runlogos 等 AI driver 判定推进 / 阻塞 / 终态的**判死依赖契约**。为消灭「driver 本地缓存的世界模型过期 → 弱信号误杀健康 run」整类问题，变更管理规范在此确立契约版本握手与消费方保守模式约定。

### 两个语境的显式区分（不推翻既有结论）

本规范「GUI 项目提案阶段前置 UI/UX 原型确认（proposal-ui-ux-first）」章节曾判定：runlogos 面板对 delta 路径下 `.html` 原型的 iframe 渲染「接口仅为『delta 路径下的 `.html` 文件』，无需版本握手」。**该结论在其原语境下继续成立、本章节不推翻它**。两个语境按消费方式区分：

- **文件路径接口（无需握手）**：面板渲染原型消费的是「约定目录下存在哪些 `.html` 文件」这一文件系统事实，接口面 = 路径约定本身，无结构化字段语义可漂移；误读的最坏后果是渲染缺失，不产生不可逆终态——无需版本握手。
- **status/next 机器契约（需要握手）**：driver 判死逻辑消费的是结构化 JSON 字段的**语义**（`proposal_step`、`step_meta`、`facts`、`loop_state`、`next_node.dispatch` 等），字段增删或挂出判据变更会使旧消费方的本地假设静默失效，误判后果是不可逆终态（误杀健康 run）——必须版本握手。

两者并存、互不覆盖。判断某接口是否需要握手，以「消费方是否依赖字段语义做不可逆决策」为准，而非一刀切。

### contract 版本握手（D1）

- status/next 的 `data` 顶层输出 `"contract": {"version": "1.0.0"}`（语义化契约版本，独立于 CLI 版本演进；与 envelope 既有 `version`＝CLI 版本串、flow 文件整数 schema `version` 是三个不同事物）。此前无 `contract` 字段的历史输出视为「0.x 前契约时代」。
- SemVer 规则：**major** = 必填字段删除/改义、闭合枚举语义变化（含移除值）、既有字段挂出判据变更；**minor** = 向后兼容扩展（新增可选字段、闭合枚举新增值）；**patch** = 不改形态与语义的澄清。
- 版本-schema 一一映射：`spec/schema/status.schema.json`、`spec/schema/next.schema.json` 内嵌契约版本号，随 npm prepack 打包；响应 `contract.version` 必须与打包 schema 版本一致，CI 校验。

### 消费方（driver）保守模式约定（规范性引用，验收归 runlogos R5）

- driver 声明自己支持的 contract major 区间。
- 遇**未知 major** / **缺 `contract` 字段** → 进**保守模式**：仅按 next 驱动普通推进 + 看门狗，一切启发式判定（本地步骤枚举、错误串、正则、屏幕启发式）降级为**仅观察**，不得据此产生不可逆终态。
- 契约内任何枚举字段（如 `step_meta.phase` / `step_meta.kind`）遇**未知值** → 按**保守分支**处理；CLI 按 minor 规则新增枚举值不再构成对旧 driver 的破坏。
- 拍板原则（宁慢勿错杀）：多等 5 分钟看门狗远好于误杀健康 run；真死可以重新点一下，假死会让用户弃用全自动能力。一切措辞与设计冲突以此裁决。

### 验收边界（D9）

openlogos 仓（生产者侧）验收范围 = **生产者契约**：`contract` 字段在场、注册表/step_meta/schema 三方同步、`pre-implement 步骤不输出 loop_state` 的反面锚（漂移注入 x-future-step 生产者一致性测试）、响应 `contract.version` 与打包 schema 一致。**消费方保守模式 / 零误杀 / suspect 可逆态的行为验收归 runlogos 仓 R5 提案**（以本仓发布的新生产者夹具喂旧/现役消费者做韧性测试）；「双向契约测试全绿」是跨仓总方案的完成定义，不是本仓单仓完成判据。

## GUI 项目提案阶段前置 UI/UX 原型确认（proposal-ui-ux-first）

对已 `launched` 的 **GUI 产品项目**（网站 / 桌面应用 / 移动 App），变更管理在**提案阶段（plan 阶段）就前置产出界面原型**，使用户在「批准提案」这一现有动作上（面板已渲染原型的前提下）连界面一起确认，把 UI/UX 纠偏从"全自动实现期"提前到"提案批准门"。

本特性**不新增门态、不新增确认标记文件、不新增 `ui/` 目录**：原型**复用现有 delta 路径映射**（`deltas/prd/**→resources/prd/**`）与现有批准门；但原型资产的实际落盘**不经 merge-executor 的整份合并路径**，而由 `openlogos merge` 内新增的专用事务落盘实现 `commitVerifiedPrototypes()` 统一执行——它是所有 `ui_impact` 原型资产的**唯一落盘入口**（无第二条绕过它的原型落盘路径）。但这**不等于 driver 不变**——面板对原型的 producer dispatch / 渲染 / provenance 写入是本特性核心价值的必要实现，归 runlogos 协同 change（见「跨仓交付闭环与发布顺序」）。非 GUI 项目（纯 CLI / API / Skills）整个特性不启用，变更流程零改动。

### 原型作为 page-design delta（不新增目录 / 门态 / 标记）

GUI 项目在提案阶段判定「本次动了界面」时，**原型直接作为 page-design delta** 写入：

```text
deltas/prd/2-product-design/2-page-design/core-NN-<slug>.html
```

- 原型为裸 HTML（关键几屏 + 各状态），由 `ui-ux-pro-max` 设计系统产出；`design-system.json` 作为审计令牌留在提案目录。
- **复用现有 delta 路径映射**：`deltas/prd/2-product-design/2-page-design/*.html` 沿现有 `deltas/prd/**→resources/prd/**` 映射落入原型图文件夹 `logos/resources/prd/2-product-design/2-page-design/`，**不新增 `ui/` 目录**。但原型资产**不经 merge-executor 的整份 create/replace 路径落盘**，而由专用事务落盘入口 `commitVerifiedPrototypes()`（`openlogos merge` 内）统一执行——merge-executor 只应用 markdown 规格 delta，绝不触碰原型资产。这是所有 `ui_impact` 原型资产（含严格与 advisory 两模式）的**唯一落盘入口**。
- `proposal.md` 保持既有 markdown 结构不变，仅注入机器可读的「UI/UX 变更声明」段（见下）；不打断 CLI / runlogos 对 proposal 的解析。
- runlogos 面板已用 `readDir(deltas/**/*)` 列出原型、可直接 iframe 渲染；接口仅为「delta 路径下的 `.html` 文件」，无需版本握手。

### plan 阶段写入 allowlist（F1）

plan-exit 门前，写入范围**显式且仅放行** `deltas/prd/2-product-design/2-page-design/*.html` 这一原型路径；其余 `deltas/**` 在 plan 阶段仍禁止写入。此 allowlist 与 `spec/pretooluse-guard.md`、`spec/flow-spec.md` 的 ordering 例外三者口径一致：SessionStart 上下文 `writing` / `ready-to-delta` 分支的"暂不产出 delta"指令，对 GUI + `ui_impact` 情形加此例外。

### producer 授权链（门前普通生成、无新授权，F2 R2）

原型产出的授权链上无悬空授权、无「谁批准 producer 写」的缺口：

1. **producer（change-writer，driver 派发）**：原型产出是 plan 节点**门前的普通内容生成**，授权状态与「写 `proposal.md` / `tasks.md`」**完全相同**，不新增授权、不新增门；其写入由 guard 的 **plan 阶段 allowlist（仅放行 `2-page-design/*.html`）** 授权，越界路径被 guard 拒。
2. **provenance 写入方（runlogos 面板 / driver）**：批准时写 `PLAN_APPROVED` body，**由用户的批准动作本身授权**（同一次点击），无独立授权。
3. **`--auto`**：`plan-exit`（`skippable:true`）自动放行，producer 仍在门前产原型、provenance 仍记录，无新授权。
4. **hash 比对消费者（下游 merge / implement）**：只读 provenance，无写授权需求。

唯一人类确认点仍是 `plan-exit`。

### ground truth：`ui_impact` 单一事实源 + 三方对账（F1 R4/R5）

- **单一事实源**：`proposal.md`「UI/UX 变更声明」段的 `ui_impact` 是「本次动没动界面」的**权威意图源**；`flow-derive` / guard / 面板**只读这一组事实源**，不引入第二处判定。
- **完整性判据（三方对账）**：权威三元组必须一致——(i) `proposal.md` 声明段的 `ui_impact` + **声明页清单**；(ii) `2-page-design/` 下实际产出的原型文件；(iii) merge 落盘 / 面板渲染的对象。**声明清单 == 产出文件 == merge 目标** 为完整性判据，不一致 = 节点未收敛。
- **可交付 done_when（逐页非空 + 令牌）**：声明段声明的**每一个页面**在 `2-page-design/` 下都有对应的**非空**原型文件，且提案目录存在 `design-system.json`（ui-ux-pro-max 令牌，供追溯）。不再是「至少一个文件」的弱收敛。
- **不可约残差（如实标注）**：「HTML 是否*真出自* ui-ux-pro-max」除 `design-system.json` 令牌可追溯外**无法纯机器证明**，属既有 acceptance 口径下的荣誉制 + 令牌追溯限制，**如实记录、非遗漏**；Python3 缺失时以通用风格兜底并在提案标注「未走设计系统」，不阻塞、不报错。

### 「批准即确认」的前提与 provenance 契约（F3 / F4）

「批准 == UI 已确认」这一等价**仅当面板实际渲染了原型时成立**；在不渲染的旧面板上，批准只是普通方案批准、**不构成 UI 视觉确认**。为把该保证做实而不新增门 / 标记文件，在既有 `plan-exit` 批准记录上叠加 provenance 属性：

**载体与向后兼容（F3）**：provenance 落在 **`PLAN_APPROVED` marker 的可选 JSON body**。`PLAN_APPROVED` 是「存在性 marker + 可选 provenance body」的**向后兼容超集**：

- **存在性语义完全不变**：`PLAN_APPROVED` 存在即门已过，**空 marker 仍合法**，现有空写路径与「仅存在性」读取者不受影响。
- **缺失 / 空 body = 安全默认「不宣称 UI 已确认」**。
- 仅 runlogos 渲染批准路径写 JSON body；仅 UI 确认消费者解析，缺失容忍。
- driver 批准 progress 事件**可镜像但不权威**，判定一律以 `PLAN_APPROVED` 为准。

**body 内容**：批准时刻确认的原型清单与逐文件内容 hash——

```json
{ "ui_prototype_rendered": true, "pages": ["..."], "hashes": { "<file>": "<sha256>" } }
```

**绑定内容 hash、防批准后漂移（F4）**：下游（merge / implement）**重算 hash 比对**——

- `ui_prototype_rendered:true` 且 **hash 全匹配** = UI 已确认、放行。
- **hash 失配**（原型在批准后漂移）= 该 UI 确认**作废**，且对 `ui_impact:true` 变更**阻断其交付前进**（非仅 advisory 放行）。阻断**复用现有 `plan-exit` 门的「批准内容变更即批准失效 → 必须重新批准」完整性语义**，**不新增门**。由此杜绝「确认 vX、实现 vY」。
- 缺失 / false（旧面板 / 未渲染，非漂移）= 不宣称 UI 已确认、记 advisory、不阻断（保留 F3 向后兼容语义：无 provenance ≠ 漂移）。
- 仅 `ui_impact:true` 提案要求这些字段有意义。

### 「动没动界面」判定（主体、时机、去循环依赖，F2）

判定在 **plan 阶段由 change-writer 执行**，依据是**提案意图 + 项目 `product_type` + `tasks.md` 已规划的 `[delta]` 目标**，**而非扫描尚不存在的 delta 文件内容**（后者在 plan 阶段无 delta 可扫、构成「先 delta 还是先原型」循环依赖，已废除）。三层：① 依 `product_type` 与提案意图声明；② 自检 `tasks.md` `[delta]` 目标是否命中 `2-page-design/` 或含交互变更的 feature-specs，命中即强制判为「动了界面」；③ 可选多 agent 复核（默认关，可由 driver 派发）。据此判定后再产出原型，无循环。

### driver 非「不变」（F2）

看界面挂在既有「批准提案」动作上、复用 `plan-exit` 门，故 openlogos 侧**不新增门态 / 标记 / 目录**。但本特性核心价值（plan 门前产原型 + 面板渲染 + 写 provenance + hash 比对）**必然需要 runlogos driver 改动**：producer dispatch、原型渲染、provenance 写入均为 runlogos 的**必要改动**，归 runlogos 协同 change，**不排除、不宣称 driver 不变**。openlogos 侧只定契约、不含这些 driver 实现。

### 跨仓交付闭环与发布顺序

**交付闭环（两仓都必须落地）**：本特性核心价值 = openlogos 契约（本 change：flow 节点 + `ui_impact` flag + 声明段 + provenance 契约 + guard allowlist）**且** runlogos 实现（producer dispatch + 原型渲染 + provenance 写入 + hash 比对）。**二者缺一，核心视觉确认价值即不成立**。

- **具名依赖**：runlogos 关联件登记为具名 change **`ui-ux-first-panel`**（runlogos 仓，待创建），本提案以此 slug 引用、跟踪对齐，**非「默认其存在」**。顺序：openlogos 契约先 merge / 发布 → runlogos 依此实现；runlogos change 是**必须交付的关联件（非可选）**。
- **前置能力门（capability gate，F2 R4）**：runlogos 在批准前声明 `capabilities.ui_prototype_render`；openlogos 侧在 plan-exit **之前**据此选模式——**就绪 → 渲染确认模式**（要求 provenance + hash）；**缺失（旧面板 / CLI-only）→ 降级模式**（不 claim UI 确认、advisory 不阻断）。能力信号经 SessionStart 上下文（源模板 `plugin/bin/openlogos-phase` + `plugin-codex/session-start.sh`）与 `openlogos status` / `next` JSON 的 `capabilities` 字段表面传递；输入通道 = runlogos 会话建立时写 `logos/.session-capabilities.json`（`{"ui_prototype_render": true}`），文件缺失 = 能力缺失（降级）。该文件为 runlogos 私有会话态、`logos/` 下（gitignore）。**provenance 存在性仅作事后一致性校验**。
- **三层指令资产纳入交付（F2 R4）**：运行时行为由三层指令资产驱动，均为交付物，缺一则运行时指令链断——**(L1) skills**：`change-writer` / `product-designer` / `merge-executor` SKILL + checker 命令说明；**(L2) 生成的 AI 指令文件**：`openlogos sync` 重新生成的 `AGENTS.md` / `CLAUDE.md`（承载 UI-first 工作流指令，随发布分发）；**(L3) flow overlay 资产**：方法论 GUI overlay 模板（含 `write-ui-prototype` / `verify-ui-provenance` overlay-add 节点），经 project-init / sync 注入。
- **完整运行时指令链（端到端有序）**：① driver 在 plan 节点判 `ui_impact` 且前置能力就绪 → ② dispatch change-writer（ui-ux-pro-max）产逐页原型 + `design-system.json`（写 `2-page-design/`，guard allowlist 放行）→ ③ overlay-add `write-ui-prototype` 的 `done_when: cmd:openlogos check-ui-prototype`（真实可执行子命令，`<...>` 仅文档示意）富对账通过 → ④ 面板渲染原型、用户批准 → ⑤ 面板 / driver 写 `PLAN_APPROVED` body（`ui_prototype_rendered` + `pages` + `hashes`）→ ⑥ merge 前 `verify-ui-provenance` 的 `done_when: cmd:openlogos check-ui-hash-match` 按三分支重算 hash（见漂移检测点）→ 含 provenance 完好匹配 / legacy advisory 则 done 前进、失配或部分 provenance 则卡未 done。

### 双阶段发布状态（F2 R7）

发布状态与对外宣称边界由验收结果**机器判定**，非人工声称：

- **contract-ready（capability-disabled）**：OpenLogos npm 新版本 + 文档站发布即达此态。**只交付契约**（flow overlay / `ui_impact` flag / 声明段 / provenance 契约 / guard allowlist / 会话入口例外文案 / merge 严格校验代码），**默认降级、不得对外 claim「UI/UX 确认已前移」已启用**。对外宣称边界 = contract-ready。
- **feature-enabled**：**当且仅当** 具名关联 change `ui-ux-first-panel`（runlogos 仓）已部署，且**跨仓端到端 smoke 通过**后达此态，方可 claim UI-first 正式启用。

**跨仓端到端 smoke 完成标准（逐条可判）**：① `ui-ux-first-panel` 已部署且在会话建立时写入 `logos/.session-capabilities.json`（`ui_prototype_render:true`）；② 两个 SessionStart 入口（`plugin/bin/openlogos-phase` + `plugin-codex/session-start.sh`）读取并**一致 surface** 该 capability；③ 面板实际渲染原型并在批准时写入绑定 `pages` / `hashes` 的 `PLAN_APPROVED` provenance；④ merge 严格 hash 校验对批准后漂移的原型**确实拒绝**；⑤ smoke 能**区分** contract-ready 与 feature-enabled 两态。owner = runlogos（`ui-ux-first-panel` 交付方）联合 openlogos 发布；成功标记 = 跨仓 smoke 全绿 → 置 feature-enabled；任一步失败 → 保持 contract-ready 并如实声明「契约就绪、功能未启用（降级）」，**不得 claim feature-enabled**。契约侧 smoke 覆盖补入 `logos/resources/test/smoke/core-smoke-test-cases.md`；跨仓端到端 smoke 由 `ui-ux-first-panel` change 承载并登记为其交付。

**openlogos 可独立发布至 contract-ready**：原型即普通 delta，merge 照常落盘，旧面板仍不崩不阻断；但**核心视觉确认价值须 runlogos 到位并跨仓 smoke 通过才 feature-enabled**。

### F4 R7 红线：严格性以持久化 `PLAN_APPROVED` 为键，绝不因会话 capability 缺失降级

**模式选择**与**强制语义**分离，堵跨会话降级绕过：

- **模式选择（plan-exit 之前）** 才读会话 capability（`.session-capabilities.json`）：就绪 → 渲染确认模式；缺失 → 降级模式。这是该文件的**唯一**合法用途，**绝不**作为批准后的完整性门降级开关。
- **强制语义（plan-exit 之后：merge / 落盘 / 落盘后复核）以持久化 `PLAN_APPROVED` provenance 为键，不再读 session capability**：
  - **批准记录含 UI provenance**（`ui_prototype_rendered:true` + `pages` + `hashes`，即曾走渲染确认路径）⇒ **所有 merge / 落盘 / 落盘后复核入口永久 fail closed**：`hashes` 必须存在且完好、逐文件重算匹配；缺失 / 损坏 / 失配一律拒绝（非零退出、不生成 `MERGE_PROMPT`、不写 resources、不写 `SPEC_MERGED`）。**当前会话 capability 文件缺失 / 过期 / 被清理一律不得降级**——「曾渲染确认」证据已固化在批准记录里，易失会话态无权推翻它。
  - **仅** 批准记录为 legacy/degraded、或旧空 marker 且无任何「曾渲染确认」证据时 ⇒ 才允许 F3 向后兼容 advisory 放行（不要求 `hashes`、不阻断）。此 advisory 放行**经 `check-ui-hash-match` 第三成功分支 `exit 0` 达成**（`verify-ui-provenance` 节点正常 done、merge 可达），**非绕过节点**——故「旧空 marker advisory 不阻断」现是节点内的合法成功路径，不是流程被跳过（见「漂移失效检测点」三分支）。
  - **部分 / 损坏 provenance**（`ui_prototype_rendered:true` 但 `hashes` 缺 / 空）**不得**误判为 legacy 走上一支 ⇒ **fail closed**（拒绝 / 阻断），与含完好 provenance 的失配同等对待。
- 判据由 `ui_impact` **与 `PLAN_APPROVED` 内容**共同决定；merge.ts / `check-ui-hash-match` / freshness 三处（提示前 / 落盘时 / 落盘后）**一致按此三分支**分支，杜绝三处复用同一「capability 缺失即降级」错误分支而一致放行、形不成纵深防御。

### freshness 权威校验点在落盘时刻 + 事务门（F1 新循环 / R2 / R3）

`openlogos merge` 是 AI 驱动——`merge.ts` 生成 `MERGE_PROMPT` 后停手，实际落盘由后续 `apply-merge` / merge-executor 完成，「提示生成 → 实际落盘」之间原型仍可漂移。故权威校验点下沉到**落盘时刻**，并升级为事务语义：

- **具名执行入口（单一 owner）**：原型资产落盘由 `openlogos merge` 内的**唯一命名函数** `commitVerifiedPrototypes()`（`cli/src/commands/merge.ts`）执行，是原型落盘的**唯一代码入口**；**merge-executor 绝不触碰原型资产**（只应用 markdown 规格 delta）。
- **进入事务门的判据（按 F4 R7 持久化批准记录分支，非消费时 capability）**：所有 `ui_impact` 原型资产（含严格与 advisory 两模式）**一律经同一入口 `commitVerifiedPrototypes()` 落盘**，无第二条绕过它的原型落盘路径；该入口内部按持久化 `PLAN_APPROVED` provenance 选严 / 宽——`PLAN_APPROVED` 含 UI provenance 时**永久进入严格事务门并 fail closed**（全量校验 staged 字节 hash 匹配才提交，失配即在写入任何文件前 abort），**当前会话 capability 缺失 / 过期 / 被清理一律不得跳过本事务门、不得降级**；**仅** 批准记录为 legacy/degraded、或旧空 marker 且无「曾渲染确认」证据时，才走 F3 advisory 分支——**仍由 `commitVerifiedPrototypes()` 同一入口落盘，只是不做严格 hash 校验**（不进严格事务门、不阻断），**并非由 merge-executor 整份落盘**。**不以消费时 `.session-capabilities.json` 决定严 / 宽或是否进门**。
- **三段事务（verify-all → stage → atomic commit）**：① **全量校验**——落盘任何文件前，对本次全部 ui_impact 原型资产重算 hash 比对 `PLAN_APPROVED.hashes`，任一不符即在写入任何文件前 abort；② **staging**——校验通过的资产先写临时区，**对 staged 副本算 hash**（消除 verify-to-stage 竞态，提交的正是已校验的 staged 字节，无 TOCTOU 窗口）；③ **原子提交**——以原子 rename 逐文件提交，失败即回滚。
- **崩溃恢复（intent journal）**：提交前写 commit journal（`{target, staged, backup}` 清单，落 `logos/changes/<slug>/`）；中途崩溃时下次 `openlogos merge` / 启动检测到残留 journal → 前滚或回滚到一致的全有或全无态，恢复后清 journal。
- **落盘后复核（双保险）**：`apply-merge` 完成后复核 resources 中已落盘原型的 hash == `PLAN_APPROVED.hashes`，不符则阻断流程前进（不进 slice / code）。
- **失败语义（无残留）**：任一阶段失败 ⇒ resources 回到 merge 前状态（无部分落盘、无未获批内容）、`SPEC_MERGED` 不写、流程标记失败并阻断；remediation = 显式重入 plan 刷新 hashes 后重跑。即**全有或全无、失败零残留**。
- **堵直接调用绕过**：hash 校验同时下沉进 `merge()` 命令本身——对 `ui_impact:true` 提案，`merge()` 在扫 delta / 生成 `MERGE_PROMPT` **之前**读 `PLAN_APPROVED.hashes` 并重算原型现值 hash，失配即拒绝 merge（非零退出 + 明确错误，不生成 `MERGE_PROMPT`）。由此无论经 driver 流还是直接 CLI 调用都不可绕过。
- 三处校验点（提示前 = 早失败优化 / 落盘时 = 权威门 / 落盘后 = 双保险）**全部按 F4 R7「持久化 provenance 为键」分支**，不以消费时会话 capability 做严 / 宽开关。

### 整份落盘规则收窄——防静默覆盖（F3）

merge-executor 的「整份 create / replace」**仅**适用于 `2-page-design/` 等资产目录下**非 `ui_impact` 绑定**的原型 / 资产文件类型（`.html` / `.png` / `.svg` 等）；`.md` 规格 / skill delta 缺 `ADDED` / `MODIFIED` / `REMOVED` 段标记时**一律判为非法 delta 并报错停下**，绝不静默整份覆盖主文档。**注意**：本特性引入的 `ui_impact` 原型资产**不走 merge-executor 的整份 create / replace 路径**，一律由 `commitVerifiedPrototypes()` 统一落盘（严格模式做 hash 校验、advisory 模式不做，二者同一入口）；merge-executor 绝不触碰原型资产。

## change-lint 产出点自检（change-lint-shift-left）

### 定位

`openlogos change-lint [--slug <slug>] [--format json]` 是提案计划产物（proposal.md / tasks.md / deltas/**）的**产出点主动硬检查**：把 pre-implement 判据（测试 ID 在场、`[code]` 标题、delta 段标记与脱模板、部署决策一致性、delta 路径合法、GUI 声明结构）从消费点（merge / flow-derive）左移到产出点，在 agent 上下文还热时暴露缺口。

### 授权语义

- **只读、非人类确认点**：任何角色、任何阶段可跑；不写任何文件 / marker / 哈希清单；不改变任何 step/gate 派生；不属于 merge/verify/smoke/archive 等人类确认点序列。
- **产出方硬性交付门（技能侧约定）**：change-writer 在 write-proposal/write-tasks 完成后与 delta 产出完成后、slice-planner 在切片产出完成后，必须运行 change-lint 且 **exit 0 才可交付**；exit 2（检查红）按 violations 逐条修复后重跑；exit 1（操作错误）按 message 排障。该门是产出方的自检纪律，**不是**新增 flow gate。

### 与消费点判据的关系（纵深防御）

- lint 与 merge / flow-derive **共享同一批判据函数**（单一事实源，严禁第二份判据）；lint 只提前暴露，消费点判据全部保留。
- 随本变更生效的两项判据语义收紧（两端同步）：①test-id 采信收紧——占位尾段（`xx`/`TBD`/`TODO` 等）与通配族名（`UT-Sxx-*` 等）不再计入真实测试 ID；②`.md` delta 收紧——除段标记外，模板骨架（占位字面量未替换）也被 merge 拒绝。
- delta 路径检查为正交双结论：merge 消费行为零改动（历史存量兼容通道）；lint 对 `invalid` 路径报违规（新产出交付门）。

### 检查项与退出码（摘要）

L1 tasks 结构可解析 / L2 `[code]` 标题在场 / L3 分阶段测试证据 / L4 delta 段标记+脱模板（承认 `REMOVED-ITEMS` 为合法标记）/ L5 部署决策一致 / L6 delta 路径合法 / L7 GUI 声明结构（`product_type ∈ GUI` 时激活）/ L8 条目守恒（delta 触及带稳定 ID 条目的规格时激活——逐触及章节按**结构化归属**对账：既有结构化 ID 未在同锚新内容保留、未被同锚 `REMOVED-ITEMS` 点名、未随整节 `REMOVED` 删除 → `delta_implicit_id_removal`；点名 ID 不属于锚定章节 → `delta_removed_unknown_id`；章节锚解析到 0 或 ≥2 个目标 → `delta_section_anchor_unresolvable`；ID 类别经 ID 模式注册表统一定义：测试 ID / 场景 `SXX` / 多级节号含字母后缀；全新文档跳过）。exit 0 = 全过；exit 2 = 检查完成有违规（stdout success envelope）；exit 1 = 操作错误（stderr error envelope）。plan 段无 delta 时 L4/L6/L8 空集通过（阶段感知，「产出多少查多少」）。JSON 契约详见 `spec/cli-json-output.md` §3.15。



### merge 消费点守恒拒绝（S37，merge-conservation-archive-audit）

- `openlogos merge` 在生成 `MERGE_PROMPT.md` **之前**打包调用与 change-lint L8 **同一守恒判据函数**（单一事实源，严禁第二份判据）：任一 delta 存在 `delta_implicit_id_removal` / `delta_removed_unknown_id` / `delta_section_anchor_unresolvable` 违规 → **非零退出、不生成 `MERGE_PROMPT.md`、不写任何 marker**，与模板骨架拒绝同级。
- 对唯一命中的 MODIFIED 锚，判据必须先用目标命中的 heading level/text 重建最终根标题再对账。根标题 ID 已由控制锚保留，不要求在正文中重复，不要求用 REMOVED-ITEMS 虚构删除；路径锚父级中的 ID 不参与 retained。
- 修复真实缺失项时，把 ID 补回同锚 MODIFIED 块的原结构位置，或补充锚定该章节的 `REMOVED-ITEMS` 点名行；锚歧义改用标题路径锚（` > ` 连接父级）。不得通过重复 `### S10`、直接扫描 anchor token、错误点名根 ID 或关闭 L8 绕过。
- merge-executor 侧的事后点数要求：合并落盘后按结构化口径清点，主文档实际 ID 集合 == 合并前 − REMOVED 整节 ID − REMOVED-ITEMS 点名 + 新增，不符即报告并暂停、不写 `SPEC_MERGED`（AI 行为规范，详见 `skills/merge-executor/SKILL.md`）。
- 零回归：合法根标题 ID Delta、纯 ADDED、全量 MODIFIED、整节 REMOVED、MODIFIED+REMOVED-ITEMS 成对形态均按既有操作语义消费；内嵌 ID 真删除、锚不可解析与表身份漂移仍 fail-closed。违规码、JSON envelope、稳定排序与 `ADDED / MODIFIED / REMOVED / REMOVED-ITEMS` 基本语义不变。

## Plan 阶段决策澄清协议（openlogos/clarification@1）

> **自 0.15.0 起本节为纯文档约定，不参与任何谓词。** 收缩依据是两条实测事实：
> ① `## 决策澄清` 章节仍是**活结构要求**——change-lint L0 的 canonical 章节清单强制 proposal 含该章节（事实源 `plan-package-contract.ts`），缺章节即 `proposal_required_section_missing`；
> ② 围绕它的**解析与门禁已删**——`evaluateProposalClarification`、schema 校验、完成谓词与 `plan_state.clarification` 输出均于 lite-cut3a 移除（功能规格 §2.74.1「决策澄清：判定 → 文档」）。
> 因此本节按「保留结构、删除判定」收缩：`C-ID` 正则、category 九值枚举、source 枚举与 impact 状态机一并删除——它们描述的是一个不再存在的校验器；把它们留在规范里，就是让作者按一份没有检查者的格式书写。

### 仍然生效的要求

1. **proposal 必须含 `## 决策澄清` 章节**（canonical 章节清单的一员，change-lint L0 强制）。章节缺失或重复即违规。
2. 章节内容用于**记录本次变更中由人做出的关键取舍**：问题是什么、选了什么、为什么、否决了什么。形式不受机器约束——列表、表格或 YAML 均可，历史提案沿用的 `openlogos/clarification@1` YAML 形态可继续使用，但**不再被解析**。
3. 事实优先仍是写作纪律：可从仓库、配置、规格、运行环境查得的事实**不得**反问用户；决策澄清记录的是「仓库答不出、必须由人拍板」的那部分。
4. `plan-exit` 仍是唯一完整方案批准门；决策澄清写没写、写成什么样，都**不构成**批准，也不改变任何 `proposal_step` 派生。

### 已删除的部分（不再执行，历史提案中的残留写法无需回改）

| 曾经的规定 | 现状 |
|---|---|
| `status: pending\|complete` 完成状态机与 fail-closed 判定 | 已删（无解析器求值；完成判定见 `spec/flow-spec.md` 的 plan 完成谓词，其中不含澄清项） |
| `C\d{2}` 形态的 decision ID 正则、category 九值枚举、source 三值枚举 | 已删（无校验器） |
| `impacts.*.status` 五维状态机与「高影响必问」触发表 | 已删（同上；判断由 change-writer 与人共同承担，不再是机器谓词） |
| `plan_state.clarification` 的 status/next 输出 | 已删（契约不再发射该字段） |

**这条收缩本身是一条判据**：规范中的每一条形式约束都应当有检查者；没有检查者的形式约束只会在起草阶段消耗作者、而拦不下任何真实缺陷——`authority-closure` 因同一理由在 0.15.0 被整体废止。

## 切片感知 verify 生命周期与恢复门

### 状态推进

多切片代码提案在 `SPEC_MERGED` 后由 slice-planner 同时产出 `[code]` 与 `TEST_SLICE_MANIFEST.json`。slice-exit 批准后进入 implement；此后每个切片必须先获得有效 PASS checkpoint，最后再通过 final 全量 verify。

```text
plan-slices
  → slice-exit
  → code(slice N)
  → verify(slice-checkpoint N)
     ├─ PASS → code(slice N+1)
     ├─ FAIL → repair(slice N)
     └─ manifest recovery → plan-slices(recover)
  → verify(final)
     ├─ PASS → deliver
     └─ FAIL → repair(final regression)
```

checkpoint PASS 只追加 `SLICE_CHECKPOINTS.jsonl`，不得写最终 `VERIFY_PASS`。final 仅在所有 manifest slice 均有匹配当前 manifest 哈希的 PASS checkpoint、且 `[code]` section 完成时可进入；final PASS 才满足 verify Gate。

### 失败与预算

- `slice-checkpoint` 的 eligible 测试真实失败：写 `VERIFY_FAIL` 与带 `attempted_slice_id` 的 `LOOP_ITERS`，repair 锁定同一切片。
- checkpoint PASS：属于正常推进，不消耗 repair budget。
- 后续切片 pending：不是结果也不是失败，不写 marker/loop 行。
- manifest 缺失、已知版本非法或 fingerprint 漂移：属于可恢复规划状态，不写 `VERIFY_FAIL`、不追加 `LOOP_ITERS`。
- final FAIL：按全量回归失败处理，pending 必须为空。

### 恢复前沿

当多切片 implement 提案没有有效 manifest 时，status/next/verify 必须回到 `plan-slices` 恢复前沿，并输出稳定 reason 与 slice-planner dispatch。恢复只允许重建 manifest，不重置 `SPEC_MERGED`、`SLICES_APPROVED`、`[code]` 文本/checkbox 或有效 checkpoint。完成后重新调用 canonical 状态派生，禁止宿主直接跳到 code/verify。

### 授权与兼容

- 恢复动作是既有实现流程内的可重复内容生产，不新增人类 gate；slice-exit、verify、deploy、smoke、archive、push 的既有授权语义不变。
- 单切片、docs-only 和已越过 final 的 legacy 提案不因缺 manifest 回退。
- 仍处于多切片 implement 的 legacy 提案必须恢复，禁止临时解析 tasks 形成私有事实。
- `gate:implement:loop-exhausted` 仍是任何模式不可自动绕过的硬红线；manifest 恢复预算与其独立。

## 场景 CREATE 结构完整性生产门与合并纵深防御

### 生产端完成条件

当 delta 新建场景文档（目标场景文档不存在、以 `## ADDED` 产出完整文档）时，change-writer 必须按 `skills/change-writer/SKILL.md`「S39 场景 CREATE canonical 模板与结构 lint 收据」生成 canonical 文档（fix-hook-skill-vitest-e2big：按触达目标规格闭包已于 0.15.0 废止，不再作为条件）。文件在场、task 已勾选或 Agent 自报 done 均不是完成证据；全部 Delta 产出后必须在项目根执行：

```bash
openlogos change-lint --slug <active-change> --format json
```

只有命令 exit 0 且 JSON `data.pass=true` 时，write-delta producer 才可报告规格完成。交付报告应携 slug、实际执行时间、exit code 与 `pass:true` 摘要；该摘要是本轮执行收据，不新增 marker 或生命周期事实源。exit 2 时必须消费 `violations[].code/path/message/fix_hint`，只修当前提案内被指向的 Delta，重跑直至通过；exit 1 先修复命令环境。

### canonical 与兼容边界

- producer 新写入固定使用 `## 步骤说明`，且步骤为至少 3 个非空有序列表项。
- evaluator 兼容 `步骤说明`、`主路径步骤`、`主路径`、`主流程`、`正常流程`、`main path` 的精确标题；别名只用于读取，不授权 producer 继续生成多种格式。
- 兼容不 grandfather 旧假阳性：只有散文、围栏、注释或样例关键词的文档必须失败。
- Mermaid、异常/边界、追溯按结构和非空内容验收，不以全文字符串命中替代。

### merge 纵深防御与副作用边界

`openlogos merge <slug>` 继续在任何 `MERGE_PROMPT.md`、资源或状态写入前运行共享 closure evaluator。lint 通过不允许 merge 跳过重检；lint 后 Delta 漂移、目标模式漂移或 parser 异常均 fail-closed。

scenario CREATE 不完整时：

1. merge 返回非零并展示同源 `create_target_incomplete` 诊断；
2. 不生成或覆盖 `MERGE_PROMPT.md`；
3. 不修改 `logos/resources/**`、guard、scenario/decision counter、resource index、`SPEC_MERGED` 或其它 marker；
4. 修复后重新运行 change-lint，并在人工模式下重新到独立 spec-exit/merge 授权点。

### 跨仓边界

本仓修复 CLI evaluator、producer Skill 与规格/测试合同。RunLogos 正常 `write-delta` WorkUnit 的 lint barrier、重派预算、stderr/violation 展示和 triage 分类由独立 companion change `enforce-write-delta-lint-barrier` 承担；不得在本案中声称该宿主能力已经完成。merge 纵深预检无论宿主是否适配都必须保留。

### 单一事实源

launched change 在 plan 前沿的 proposal/tasks 完成语义由 `PlanPackageEvaluator` 唯一持有。CLI scaffold、change-writer、change-lint、status、next 与 flow derive 必须消费同一 locale section registry 和 evaluation；禁止通过自然语言完成声明、checkbox 总数、文件存在或第二套正则旁路。

### proposal canonical 章节

registry 使用稳定语义 ID：`reason`、`type`、`scope`、`deployment`、`summary`、`clarification`。locale 只决定显示标题；必需章节必须唯一、非空、无模板占位，字段必须满足各自共享 evaluator。额外详细章节可存在，但不能替代 canonical 章节。

### tasks 完成分层

- `tasks_plan_filled`：plan 阶段 `[delta]/[deploy]` 已脱模板并与 proposal 一致。
- `tasks_code_required`：本 change 在 spec-complete 后需要切片与代码实现。
- `tasks_code_slices_filled`：merge 后 slice-planner 已写真实 `[code]` 切片。

空 `[code]` 在 plan 阶段是代码必需锚点；plan 阶段任何 `[code]` checkbox 均非法。三个状态不得压缩回一个 `tasks_filled`。

### L0 与等价关系

change-lint 在 L1～L9 前运行 L0。无 Delta、无 `PLAN_APPROVED`、无更高优先级错误的 plan 前沿必须满足：

```text
change-lint.pass
  ⇔ plan_package.ready
  ⇔ status.plan_state.plan_ready
  ⇔ next.proposal_step == ready-to-delta
```

L0 失败 exit 2；文件不可读、解析器故障等操作错误 exit 1。所有消费者共享 issue code/path/section/actual/expected/fix_hint 与稳定排序。

### producer 交付纪律

change-writer 必须填充 CLI scaffold、写后从磁盘读回、运行 change-lint 与 next 双检查。任一未收敛时不得报告 plan 完成。该检查不写 marker，不替代 plan-exit 批准，也不授权 Delta、merge、部署或发布。

### 历史与跨仓边界

已存在 `PLAN_APPROVED|SPEC_MERGED|MERGED|VERIFY_PASS` 的历史提案不因新模板规则回退；writing 中旧提案只诊断、不由只读命令自动修复。OpenLogos 在 dispatch 中声明 completion；RunLogos 独立执行并管理 WorkUnit，禁止复制 Markdown parser 或 proposal_step 规则。

### merge-apply 的历史测试 ID 收敛

当测试规格的 before 基线含历史重复 ID、而 prepared after 已收敛为唯一结构化定义时，test change set 构造必须允许 before 以同 ID 多候选参与语义匹配：after 定义匹配任一候选即视为该 ID 未变；after 不含该 ID 时只记录一次 removed；重编号后的新 ID进入 changed。before 中列数不一致的历史歧义行跳过候选匹配，对应 after 定义保守计入 changed；after 侧仍严格拒绝任何重复或歧义表行。

该规则是单向兼容门，不是重复 ID 豁免：只有 after 全局唯一、表结构明确、UTF-8 合法且事务全部预检通过才可 apply。任何 after 重复或歧义继续在首写前失败，正式 targets、metadata 与 `SPEC_MERGED` 全部保持旧态。

## Completed receipt 驱动的精确规格提交


### 成功谓词

规格 merge 成功必须同时满足 transaction=completed、receipt identity 合法、payload final hashes 合法、外层 artifact hashes 合法、两层 path 并集精确等于 commit_paths，并且 `SPEC_MERGED` 绑定同一 transaction/receipt identity。

### Git 提交

自动规格提交只能执行固定 argv 的 `git add -- <commit_paths...>`，随后核对 staged path 精确相等。不得扫描目录、读取内部 receipt、把 unrelated dirty 加入提交或根据 Delta/tasks 重算提交集合。

### Abort 与恢复

failed/aborted 不产生规格提交；普通 fatal failed 无自动动作；recovery_required 只允许 recover。response-lost 必须先 status/recover，同一 completed receipt 只能形成一次规格提交。

### Stacked change

不同 worktree/slug 分别拥有 guard、marker、verify、deploy、smoke 与 archive 证据。旧 SMOKE-core-150 和 follow-up SMOKE-core-151+ 不得互相顶替。

## 生命周期命令前置链条语义（lifecycle-failclosed-reconciliation）

> 本节把「变更工作流」步骤 11、12 里已隐含的顺序依赖（`SMOKE_PASS` 后才能归档、`DEPLOY_DONE` 存在时才运行 smoke）升格为**命令自身的 fail-closed 前置校验**。20260907 事故证明：只把顺序写在流程说明里，而命令端不设防，一次漏跑 `openlogos deploy-done` 就会让 smoke 照常写 `SMOKE_PASS`、archive 照常归档，缺口被固化进 audit-only 归档记录。

### 不变量

**生命周期命令必须 fail-closed 校验其上游事实标记；`status` / `next` 检测到矛盾事实时必须显式输出对账建议，不得沉默停滞。**（决策记录 D12）

### `openlogos smoke` 前置链条

执行 `smoke.command` 之前校验，顺序 ①→②→③→④，命中即停：

1. 提案声明需要 smoke（`smoke_required=true`）；
2. 提案部署决策无冲突；
3. `DEPLOY_DONE` 存在；
4. `tasks.md` 的 `[deploy]` section 已全部勾选。

不满足即以稳定错误码拒绝（`SMOKE_NOT_REQUIRED` / `SMOKE_DEPLOY_DECISION_CONFLICT` / `SMOKE_DEPLOY_NOT_DONE` / `SMOKE_DEPLOY_TASKS_INCOMPLETE`，见 `spec/cli-json-output.md` §5.5、§6.3），**零副作用**：不执行 `smoke.command`、不写 `SMOKE_PASS` / `SMOKE_FAIL`、不生成报告、不追加结果 JSONL。

### `openlogos archive` 前置链条

移动提案目录之前校验，顺序 ①→②→③，命中即停：

| # | 条件 | 适用范围 | 错误码 |
|---|---|---|---|
| ① | `VERIFY_PASS` 存在且 `VERIFY_FAIL` 不存在 | 全部提案 | `ARCHIVE_VERIFY_NOT_PASSED` |
| ② | `DEPLOY_DONE` 存在 | 仅 `deployment_required=true` | `ARCHIVE_DEPLOY_NOT_DONE` |
| ③ | `SMOKE_PASS` 存在且 `SMOKE_FAIL` 不存在 | 仅 `deployment_required=true` 且 `smoke_required=true` | `ARCHIVE_SMOKE_NOT_PASSED` |

`deployment_required` / `smoke_required` 按「提案级部署决策优先级」解析（活跃提案 `proposal.md` 优先，`tasks.md` `[deploy]` section 为结构化证据，模块级默认值不得覆盖提案的明确决策）。

不满足即拒绝，**零副作用**：不移动提案目录、不删除 `logos/.openlogos-guard`、不建立 Windows 归档握手请求。校验位于握手之前——顺序为「链条校验 → 握手 → rename」。`openlogos archive` 保持纯文本命令，以稳定错误码文本写 stderr 并非零退出。

### 唯一 writer 与禁止 auto-heal

`DEPLOY_DONE` 的唯一 writer 仍是 `openlogos deploy-done`。任何消费者——`smoke`、`archive`、`status`、`next`——都**不得写入或补写**该 marker，也不得由「smoke 已过」反推「部署已完成」。消费者只能拒绝（fail-closed）或点名（对账投影）。

被否备选「smoke 检测到缺标时自动补写 `DEPLOY_DONE`」的否决理由：它绕过半自动模式下 `deploy-done` 的人类确认点语义，并把「人确认过部署完成」与「机器推断部署完成」混为同一事实，掩盖遗漏本身（详见决策记录 D12）。

### 矛盾事实的显式对账

`status` / `next`（及 `watch`）在派生停在 `ready-to-deploy` 且存在矛盾下游证据（`SMOKE_PASS` / `SMOKE_FAIL` 在场，或 `[deploy]` 已全勾）时，必须输出只读投影 `state_inconsistency`（`kind` / `evidence` / `remediation`，契约见 `spec/cli-json-output.md` §3.17），`next` 的人读引导同步给出补救命令 `openlogos deploy-done`。投影不落盘、不缓存、不改 `proposal_step` 派生、不写任何 marker；一致状态下字段不出现。

它治愈两类状态：本次事故遗留的历史僵死提案，以及任何未来因旁路产生的缺口。

### 两档模式语义

前置链条校验只关命令自身的上游事实，**不新增人类确认点**：

- **半自动 / 手动**：`smoke` / `archive` 仍各自停在人类确认点等明确授权；获授权后前置链条照常校验。
- **全自动 `--auto`**：standing 授权放行的是「运行该命令这个动作」，**不跳过前置链条**；链条不满足时同样 fail-closed 拒绝，`GATE_AUTO_PASSED` 审计行不构成对缺口状态的放行依据。这与「自动放行只发生在代码已绿之后」的既有前提一致——链条未闭合时，本就不存在可盖章的成果。
- **硬红线不变**：`gate:implement:loop-exhausted` 在任何模式下仍照常阻塞。

## merge 直接合并与完成谓词（规范性）

`openlogos merge <slug>` 是规格合并的**唯一写入口**，一次调用完成：

1. 解析 `[delta]` 目标集并做 P==T==D 与路径合法性校验（校验全部前置于写入）；
2. 逐 canonical target 经合并引擎合成最终字节，引擎内含章节锚唯一定位与物质结果复验；
3. 全部目标经原子落盘原语一次提交，失败整批回滚；
4. 末步写 `SPEC_MERGED`（含 `test_change_set` 与逐目标合并基线 `merge_baseline`）。

**完成谓词**：`SPEC_MERGED` 在场即 spec-complete。不存在事务相位、receipt 或第二事实源参与该判定——**任何审计产物都不得出现在流程分支的条件里**。

**失败与重来**：合并失败即整批回滚，主文档保持合并前字节，修正 delta 后重跑 `merge`。不提供 reopen / abort / recover——不存在需要出路的中间态。

### 已合并后发现 delta 有误（merge-amend-merged-change）

已合并、尚未归档的提案发现规格写错时，唯一正式路径是**增量修正**：

1. 直接修正本提案 `deltas/` 下的文件（改写、新增或删除 delta），运行 `openlogos change-lint`——修正待应用时 lint 以合并基线为 before 执行与首次合并同等的依赖前态检查，与 merge 同判；
2. 获用户明确授权后重跑 `openlogos merge <slug>`（半自动下 merge 仍是人类确认点；`--auto` 下属 standing 授权范围）。命令比较 delta 摘要：未变则幂等返回 `already-merged`；有变化则从合并基线重新合成、整体重算 `test_change_set`、一次原子落盘并在 `SPEC_MERGED` 追加修正记录；
3. 增量修正成功会清除 `VERIFY_PASS` / `VERIFY_FAIL` / `DEPLOY_DONE` / `SMOKE_PASS` / `SMOKE_FAIL`：须按 `[code]` 实现与新规格对齐后**重新 verify**；需要部署的提案重新部署与 smoke，再进入 archive。`[code]` 段不被重置；
4. merge 完成后照常由 AI 自动 commit 规格文档。

**禁止的旧做法**：不再使用 `git checkout logos/resources/` 回到合并前（规格合并后通常已被提交，该命令恢复不了任何内容）；不得手工删除 `SPEC_MERGED` 再合并（属于手工改流程事实，且会把测试变更集缩小为只剩新一轮）。

**增量修正拒绝时的手工处理**（均在写入前拒绝、零副作用）：

| 拒绝原因 | 处理方式 |
|---|---|
| 旧标记无合并基线（本版之前合并，`MERGE_AMEND_BASELINE_MISSING`） | 不从 git 历史回推；保持本提案现状，另立新提案承载修正 |
| 合并基线不可读或不匹配（`MERGE_AMEND_BASELINE_UNREADABLE`） | 另立新提案承载修正 |
| 主文档已被其他提案或手工修改（`MERGE_AMEND_DRIFT`） | 不做三方合并；由人核对漂移文件后另立新提案 |
| 撤回首次 CREATE 新建的目标（`MERGE_AMEND_CREATE_WITHDRAW`） | 恢复本提案对应 delta 以通过修正，或另立新提案删除该文件及其 `resource_index` 条目 |
| 原型资产变化（`MERGE_AMEND_PROTOTYPE_UNSUPPORTED`） | 原型走 `commitVerifiedPrototypes` 与 provenance 校验，另立新提案 |

已归档提案不支持增量修正，归档后的修改照旧另立新提案。宿主可读 `openlogos status --format json` 的 `modules[].active_change.spec_amend`（`pending` / `blocked_reason`）提前判断，契约见 `spec/cli-json-output.md`。

## Delta RENAMED op：章节标题更名

### 为什么需要第五个 op

现有四个 op 都不能改写标题行：`ADDED` 顶层块**恒发 level 2**（无法产出 H1）、`MODIFIED` 的标题行取自被锚定章节的原标题（正文可换、标题不可换）、`REMOVED` 是整节删除、`REMOVED-ITEMS` 是纯声明。于是「把文档标题从已删机制名改成现名」这类变更在方法论内无路可走，只能越出 delta 手工改——那会让该次变更不可追溯，且限制反复复发。`RENAMED` 一次性解锁这一整类变更。

### 语法

```markdown
## RENAMED — <章节锚>
<新标题文本>
```

- **锚**：与其它 op 同一套定位语义——支持标题路径锚（`父级标题 > 目标标题`）与序数锚（`<标题> [n]`）；命中 0 或多个一律 fail-closed（`delta_section_anchor_unresolvable`）。
- **正文**：块正文**恰好一行**，即新标题文本（不含 `#` 前缀）。多行、空正文、或正文以 `#` 开头一律拒绝。
- **适用层级**：H1–H6，**含文档级 H1**——这是它与其它 op 的关键差别。

### 语义（只做一件事）

| 维度 | `RENAMED` 的行为 |
|---|---|
| 标题文本 | 替换为块正文给出的新文本 |
| 标题层级 | **不变**（沿用原标题行的 `#` 数量；H1 更名后仍是 H1） |
| 章节正文 | **逐字节不变**（`RENAMED` 块不携带正文内容，故不可能顺手改写） |
| 章节位置 | **不变**（区别于 `REMOVED` + `ADDED`：后者会把该节删掉再追加到文末并降级为 H2） |
| 子章节 | 不变（层级与内容均不受影响） |

### 与既有 op 的组合

- 同一 delta 内可与其它 op 共存，按块顺序依次作用于演进中的文档；
- 更名后若还要改该节正文，用**新标题**作为后续 `MODIFIED` 的锚（顺序敏感，与既有多块语义一致）；
- 对同一章节的 `REMOVED` 与 `RENAMED` 是冲突：第二个块必然锚解析失败，由既有 fail-closed 路径拒绝，不新增冲突规则；
- 新标题若与文档中既有标题重复，会破坏后续章节可寻址性——由 `openlogos lint-specs` 的 `duplicate_heading` 在人读侧暴露（该项不参与任何门）。

### 与条目守恒（L8）的关系

`RENAMED` 不增删任何结构化条目（测试表 ID 行、场景表行、编号小节），故**不产生**守恒判定；它也不构成「隐式删除」的载体——正文不在块内，想删也删不掉。这正是把更名做成独立 op、而不是放宽 `MODIFIED` 的理由：op 的粒度与语义对齐，delta 文本才能自证「这节是新的、改了正文、还是只换了名字」。

## Delta op 的标题保真规则

本节适用于**全部**产出章节标题的 op（当前为 `ADDED` 与 `RENAMED`）。

### 规则

> **锚的规范化形式只用于定位，产出的标题一律取原始形式。**

- **定位**：章节锚经 `stripInlineCode` 规范化后匹配——`` `X` `` 与 `X` 等价，这条不变；
- **产出**：`ADDED` 发射的新章节标题取**原始锚文本**（`rawAnchor`），行内代码、反引号与全部排版标记原样保留；`RENAMED` 的新标题取块正文原文，同样不经规范化；
- **对账**：合并后必须校验「delta 里写下的标题 == 落盘的标题」，且该校验**不得复用与产出同一条规范化管道**——否则两边用同一把尺子量，校验恒真。

### 为什么立这条规则

`stripInlineCode` 是**整段删除**行内代码，不是脱掉反引号。`ADDED` 曾用剥离后的锚做标题，于是标题里的 `` `x` `` 段落在落盘时消失，且既有复验（「锚在 final 唯一命中」）对此天然盲——锚与落盘标题被同一函数剥离，必然相等。

两处真实损坏：本文件的「Delta \`RENAMED\` op」与 `spec/cli-json-output.md` 的「3.17 \`state_inconsistency\` 对账投影字段」，分别发生于 2026-09-11 与 2026-09-07，两次都无人发觉。上位原则见架构 §五十一「规范化形式不得充当产出内容」。

### 损坏的不可逆性

被吞内容**无法从落盘文本反推**——信息已丢失，只能回溯归档 delta 取原文。因此这条规则的价值不在修复，在**拦截**：新增实例由「写下的 == 落盘的」对账当场拦下，不再进入主文档。

## guard 文件记录提案起点 baseRef（module-scoped-verify）

> 来源变更：module-scoped-verify。用途：按模块限定 verify 范围时，需要知道「本提案改了哪些文件」（功能规格 §2.96）。

### 字段

`logos/.openlogos-guard` 新增可选字段 `baseRef`：提案创建时 `HEAD` 的 40 位提交号。

```json
{
  "activeChange": "module-scoped-demo",
  "module": "portal-web",
  "createdAt": "2026-10-18T09:00:00.000Z",
  "baseRef": "3d851a71a17c86d081ce9d69adf2ea88331a94fe"
}
```

### 写入

- `openlogos change <slug>` 写 guard 时，若项目是 git 仓库且已有提交，写入 `baseRef`，取值为 `git rev-parse HEAD`。
- 项目不是 git 仓库、或仓库还没有任何提交时，不写该字段，其余字段照旧。
- 其他会重写 guard 的写入者，必须原样保留已有的 `baseRef`，不得改写或删除。
- `baseRef` 不受提案后续提交、rebase 或 merge 影响，始终表示提案开始时的起点。

### 读取与旧 guard

- `baseRef` 只被 verify 的模块范围计算使用：改动文件集合 = `baseRef` 到工作区的差异，包括已提交、未提交与未跟踪（未被忽略）的文件。
- 旧 guard（引入前创建的提案）缺这个字段。只在项目已启用模块范围时有影响：verify 回落全量，`scope.fallback_reason.code = "base_ref_missing"`。未启用模块范围的项目不读取它，行为不变。
- `baseRef` 指向的提交已不存在（例如历史被改写）时同样回落全量，code 为 `base_ref_unreachable`。
- 其他命令（status、next、merge、archive、guard 检查等）不读取 `baseRef`，guard 的锁语义（见「目录结构」）不变。

## 企业知识 delta 类别与合并准入（S45，enterprise-knowledge-base）

> 规则权威：功能规格 §2.102；机器契约：`cli-json-output.md`「change-lint 企业知识检查（L10，S45 enterprise-knowledge-base）」。

### 类别与合并

- `deltas/knowledge/` 是合法 delta 类别，映射 `logos/resources/knowledge/`。它与 `prd/`、`test/`、`decisions/` 等类别走同一条 `openlogos merge`（`mergeDirect`）通道：目标合成、CREATE 目标登记 `resource_index`、写 `SPEC_MERGED`，一次原子提交。知识条目与同一提案的场景、测试规格同批落盘，不存在先后两次提交。
- 不新增落盘事务、不新增 `openlogos knowledge` 命令；merge-executor 的职责不变（授权前只读复核、失败诊断、事后点数与提交交接）。
- 企业原始资料写入 `logos/resources/reference/knowledge/`（guard 默认豁免），不经 delta。

### 编号与有效知识视图

- 知识条目编号在编写 delta 时确定：取有效知识视图中最大 KXX（含 `deprecated`）+ 1；条目内新规则取该条目最大 Rn（含 `deprecated`）+ 1。规划阶段用户已提供的资料，在 `tasks.md` 的 `[delta]` 中规划知识 delta 任务并预定编号。
- **有效知识视图**是当前提案视角下知识条目的候选后态，沿用 change-lint 既有的合并阶段判定：首次合并前 = 当前磁盘叠加 `deltas/knowledge/`；已合并且无待应用修正 = 直接读落盘文档（不重放已应用的 delta）；待应用修正 = 合并基线叠加修正后的 delta（与 `merge-amend` 同一目标集合）。只叠加当前提案，不叠加其他提案、archive 或 baseline staging。设计类 Skill 的加载与 change-lint 的引用解析共用这一视图，因此同一提案新录入的条目可被同批新场景引用。
- **录入入口**：用户在本轮提供企业资料时，即使项目还没有任何知识目录，也先进入录入（创建原文目录、写原文、规划知识 delta 并预定编号），不因「无知识」跳过。

### 合并准入

`openlogos merge` 写入前执行的 change-lint 准入包含 L10 企业知识检查，任一 violation 即拒绝合并、不写任何文件：

1. 场景引用的 `KXX` / `KXX-Rn` 必须在有效知识视图中存在（`knowledge_reference_unknown`）；
2. 有效知识集合内 KXX 与条目内 Rn 必须唯一（`knowledge_id_duplicate`）；
3. 已生效的条目与规则不得删除，包括 `REMOVED`、`REMOVED-ITEMS`、改文件名中的 KXX 与 `MODIFIED` 漏抄（`knowledge_removal_forbidden`）；
4. 已退役的条目整体冻结（含「说明」定义），已退役的规则行冻结「规则」「状态」「例外」三列，不得重新激活或改写（`knowledge_retired_id_mutated`）；比较对象是当前已生效版本；
5. 本提案新增或修改的条目结构必须有效（`knowledge_entry_invalid`）：含合法的 `type` / `scope` / `status`、非空 `tags`、每项带指向 `logos/resources/reference/knowledge/` 内现存原文文件的 `path`（规范化与 symlink 解析后判定归属）与非空 `version` 的 `source`，`type=rule` 时规则表每一行都是本条目的 `KXX-Rn`；结构无效的存量条目不能作为引用目标。

引用 `deprecated` 的条目或规则只产生 warning `knowledge_reference_deprecated`，不阻断合并。L10 的启用条件：本提案有 `deltas/knowledge/`，或本提案场景 delta 含「适用业务约束」章节，或提案处于待应用修正阶段且修正目标集合（`merge-amend` 的重组 / 新增 / 恢复三类）含 `logos/resources/knowledge/` 下的目标——撤回最后一个知识 delta、删除空的 `deltas/knowledge/` 目录后，被恢复为合并基线内容的知识目标仍在恢复集合中，照常比较当前已生效版本与候选后态。三者都不满足时 L10 不执行，change-lint 输出与升级前一致。

### 冲突裁决

需求或设计与企业规则冲突时，不新增门禁：change-writer 把冲突写入 `clarification@1` 未决队列，由用户裁决「遵守 / 本次例外 / 规则需更新」；「本次例外」记录在场景「适用业务约束」的「例外」列，「规则需更新」规划知识 delta（修订仍为 `active` 的规则，或退役后新开 ID）。

## 冒烟阶段人工验收硬红线（smoke-manual-acceptance）

> 来源变更：smoke-manual-acceptance（功能规格 §2.107.9；沿用 D14）。本节补充「变更工作流 → 核心原则（两档模式）→ 无人值守模型」第 3 类硬红线，其余条目不变。

- **第三条硬红线**：冒烟阶段「等待人工验收」，且剩余清单非空。
  - 触发信号：smoke `gate.result=PENDING`、`gate.reason=manual_acceptance_pending`，next / status 驻留态 `awaiting-manual-acceptance`，且 `auto_execute=false`。
  - 任何模式、含 `--auto`，都不自动放行。
- **AI 在任何模式下都不得**：
  - 执行 `openlogos accept`（guard 受限命令，见 `spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」）；
  - 修改 `logos/environments.yaml` 的 `manual_acceptance` 来关闭人工验收（写了该字段的登记表受 guard 保护）；
  - 为人工用例伪造 smoke 结果（`manual_smoke_result_id` 会使门禁 FAIL）。
- **恢复**：人在终端或 RunLogos 界面记录全部结果后，剩余清单为空，next 建议重跑 `openlogos smoke`。这一步属于既有的第 2 类红线步骤（`smoke`），`--auto` 下由 standing 授权重新驱动，半自动下仍需用户授权。不新增恢复机制、flow 节点、门或提案标记。
- **结论过期不是绕道**：通过后若又记录了人工结果，原 `SMOKE_PASS` 过期，archive 以账本核对拒绝（`smoke_pass_expired`），须重跑 smoke。AI 不得手工恢复或保留过期的 `SMOKE_PASS`。
- 未开启人工验收的环境不受本条影响：人工用例只在报告中列出，不阻断。

## 提案的「受影响场景」段（layered-verification）

> 规则权威见功能规格 §2.109.4～§2.109.7 与 §2.120。本节说明该段在变更流程中的位置与责任。

`openlogos change <slug>` 生成的 `proposal.md` 在「验收标准」之后含「受影响场景」段（en：`Affected Scenarios`）。它回答：这次改动除了本提案自己新增或修改的用例之外，还会波及哪些已有场景。

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未填写）| assessed | unknown
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S13
    reason: 修改了 verify 的门禁判定，S13 的结果读取与门禁用例都依赖它
```

- **谁填**：change-writer 在写提案时评估并填写（`skills/change-writer/SKILL.md`「Step 4 补充：『受影响场景』段」）。逐个评估后写 `assessed`；说不清波及范围时写 `shared_change: true`，不猜测。`assessment: unknown` 仍是合法取值，但分层开启时会让提案级验收判 FAIL（0.16.39 起），不作为「无法判断」的写法。
- **谁审**：用户在「批准方案」时随方案一起审视。提案改动核心流程时，同时审视主链路用例是否需要调整。
- **谁检查**：`openlogos change-lint`。缺段与 `unknown` 只警告（提示分层开启时验收将判 FAIL）；未填写（`pending`）、结构非法、理由为空、引用不存在的场景报违规。
- **谁用**：分层开启（`verify.layered.enabled: true`）的项目上，`openlogos verify` 用它确定提案级验收要跑哪些场景的用例。未开启的项目不读取它。
- **声明不可用就判失败，不扩大**（0.16.39 起，layered-decl-fail-and-flow-timeline）：分层开启时，声明缺失、非法、无法评估（`unknown`）或引用不存在的场景，提案级验收在执行任何测试之前判 FAIL（`layered_declaration_unusable`），报告给出具体问题，修正后重新验收；不再扩大到按模块或全量。提案 delta 触及的场景照常自动并入，不依赖声明。声明写了 `shared_change: true` 时扩大到全量——只要能读出就生效，不要求声明的其余部分合法，此时不判失败。实际改动命中共享路径或验收配置时不扩大到全量（0.16.33 起，见下一条与 `spec/test-results.md`「共享路径的覆盖声明（shared-path-declared-coverage）」）。
  - 「delta 触及」的含义：改了该场景的场景文档；或改了该场景测试用例文档中的用例（新增、修改或删除，逐份文档按合并前后的内容判断）。
  - 测试用例文档的 delta 只改「主链路用例」小节、覆盖说明、追溯表等不属于任何用例的内容时，该场景**不会**自动并入。需要回归整个场景时，在本段声明它。
  - 提案尚未合并、测试变更集无效，或无法逐份文档判断时，有这份文档的 delta 即并入。
- **`shared_change` 怎么填**（0.16.33 起，shared-path-declared-coverage）：`true` 表示**作者要求本次提案级验收执行全部用例**。
  - 写 `true`：改了被多个场景共用的基础代码、公共函数、中间件或数据模型，且说不清波及哪些场景；或评估后认为这次改动风险高，希望本次全量。
  - 不必因为下列情形写 `true`：依赖的新增、升级或移除；构建、运行或测试配置的改动。这些文件由 verify 按改动文件识别——项目为该共享路径声明了覆盖场景的，并入这些场景；没有声明的，在输出与报告中写明没有被针对性验证，由发布级验收覆盖。
  - 说得清波及哪些场景时，写 `false` 并把这些场景列入 `scenarios`。
  - `openlogos change` 脚手架对该字段的注释、change-writer 的填报规则与本条一致。0.16.33 之前创建的提案中已写 `true` 的照旧全量。
- **提案起点**：分层开启时，提案起点（guard 的 `baseRef`）不可用同样判 FAIL（`layered_base_ref_unavailable`，0.16.39 起），除非声明了 `shared_change: true`。
- **持续有效**：实现过程中发现影响面扩大，更新该段；verify 每次运行重新读取。声明之外的场景被代码改动波及时，verify 无法从代码差异发现——发布级全量验收是兜底。
- 该段不是 canonical 必填章节；0.16.27 之前创建的提案没有它，在分层未开启的项目中不影响流程推进；分层开启时这类提案的提案级验收判 FAIL，补段后即可验收。

## 发布级验收门禁的硬停点（release-gate-and-shared-coverage）

> 来源变更：release-gate-and-shared-coverage（功能规格 §2.116.6；`spec/environments.md` §16.5）。本节补充「变更工作流 → 核心原则（两档模式）→ 无人值守模型」第 3 类硬红线，其余条目不变。

- **硬停点**：目标环境要求发布级验收（`require_release_pass: true`），而请求提交在本机平台上没有有效的发布级 PASS。
  - 触发信号：`openlogos deploy` 以 `DEPLOY_RELEASE_UNVERIFIED` 零执行结束，部署停在「发布级验收未满足」。
  - 任何模式、含 `--auto`，都不越过：没有越过参数，`--force-promote` 不适用。
- **AI 在任何模式下都不得**：
  - 修改 `logos/environments.yaml` 的 `require_release_pass` 来关闭门禁（写了该字段的登记表受 guard 保护）；
  - 换环境或版本、改用手工部署、改用 `deploy-done`（对受门环境以 `DEPLOY_DONE_GATED_ENV` 拒绝）；
  - 伪造或手工编辑验收历史中的发布级运行记录。
- **恢复**：满足门禁只能靠请求提交上的发布级 PASS。执行 `openlogos verify --release` 属于既有第 2 类红线步骤（`verify`）：`--auto` 下由 standing 授权执行，半自动下仍需用户授权。PASS 后宿主重新驱动 `openlogos deploy` 即可继续；不新增恢复机制、flow 节点、门或提案标记。
- 发布级验收本身不是人工结论：与审批（`openlogos approve`）不同，它不要求人来产生，只要求测试在该提交上真实通过。
- 未写 `require_release_pass` 的环境不受本条影响。

## `PLAN_APPROVED` 的批准时间（layered-decl-fail-and-flow-timeline）

> 规则权威见功能规格 §2.120.7 与 §2.124.1～§2.124.2（flow-marker-timestamps）。本节补充「『批准即确认』的前提与 provenance 契约（F3 / F4）」中的「载体与向后兼容」。

- `openlogos next --auto` 放行 plan-exit 门、`PLAN_APPROVED` 不存在时，写入一行 JSON `{"schema":"openlogos/plan-approved@1","approved_at":"<ISO 8601>"}`，不再写空文件。已存在的 `PLAN_APPROVED`（旧版写入的空文件、渲染面板写入的 provenance body）不改写，openlogos 也不对它补写时间。
- 向后兼容超集不变：存在即门已过；空 marker 仍合法；该 body 没有 `ui_prototype_rendered`，按「不宣称 UI 已确认」处理（provenance 判 `legacy`）。
- `approved_at` 是「写规格」阶段的开始时间，可选的 `requested_at`（进入等待批准方案的时刻）是「批准方案」阶段的开始时间，供 Team 等读取方按远端提交还原提案的阶段时间线。
- **写入方内容约定**（flow-marker-timestamps）：任何写入方（含渲染面板写入 provenance body、RunLogos driver 补写）都必须带 `approved_at`；拿不到确切的 `requested_at` 时省略。改写或升级已有标记时保留其中合法的 `approved_at` 及合法且不晚于它的 `requested_at`，已有标记读取失败时不写入、保留原文件；已有标记缺时间由其写入方在批准事件中补写，不在非批准时刻补当前时间。openlogos 自身带原型确认信息的写入分支同样遵守本约定。

## 提案的「受影响场景」段：只声明有 delta 的场景（layered-two-tier-scope）

> 规则权威见功能规格 §2.121。本节修订「提案的『受影响场景』段（layered-verification）」中「谁用」「谁检查」两条，以及「测试用例文档的 delta 只改不属于任何用例的内容时……需要回归整个场景时，在本段声明它」一句；不一致之处以本节为准。段的格式、填写人、审视时机与 `shared_change` 的含义不变。

- **只声明有 delta 的场景**：`scenarios` 只写本提案 delta 改到其场景文档、或新增 / 修改 / 删除了其测试用例中用例的场景。没有 delta 的场景写进来，验收时也不会为它额外执行用例。
- **两个档位怎么用这一段**：
  - 简易档（`tier: "lite"`）：不读取这一段。提案级验收只执行本提案用例与主链路用例；声明写坏、写了 `shared_change: true`，都不影响简易档的结论。
  - 完整档（`tier: "full"`，缺省）：受影响场景只纳入有 delta 的场景，以及项目在 `verify.layered.shared_paths` 中为被改动文件配置的覆盖场景；只来自声明的场景列在报告里（「该声明未额外纳入用例」），不额外执行。声明不可用仍判 FAIL（`layered_declaration_unusable`），`shared_change: true` 仍全量。
- **需要回归一个没有 delta 的场景时**：分层验收不按声明逐场景回归。确实需要时，在完整档下声明 `shared_change: true`（本次全量），或在发布前执行 `openlogos verify --release`。
- **谁检查**：`openlogos change-lint` 在声明可用时，对声明了却没有 delta 的场景给出警告 `affected_scenarios_without_delta`（不计违规、不改退出码）；其余检查不变。

## 合并目标只经增量合并改动（merged-target-protection）

> 来源变更：merged-target-protection（openlogos #26）。功能规格 §2.123；`spec/pretooluse-guard.md`「合并目标判定」。

1. 提案合并之后、归档之前，`SPEC_MERGED.merge_baseline.targets[].path` 列出的合并目标（包括根目录 `spec/`、`skills/` 等，不只 `logos/resources/`）只能改本提案 `deltas/` 下对应的 delta，由增量合并（`openlogos merge <slug>`）落盘。不得直接修改这些主文档，也不得「delta 与主文档各改一遍」。
2. 自测需要新内容时，以 delta 的修改为准，等增量合并落盘后再测；不要为测试临时改主文档。
3. 已经发生漂移时：
   - 直接改动与新 delta 的合并结果逐字相同：普通 `openlogos merge <slug>` 自动采用；
   - 含 delta 之外的改动：`openlogos merge <slug> --restore-drift` 先把改动存为提案目录 `reviews/drift/` 下的补丁，再按 delta 写回；补丁的去留交给评审处置。
4. 半自动模式下 `merge` 仍是人类确认点；`--restore-drift` 属于同一授权，不另设确认点。

## 合并后的规格提交：按规格提交清单入库（bundle-assets-and-decision-sync）

> 来源：Team 需求池 openlogos #32；功能规格 §2.127.2。本节细化「变更工作流」第 6 步「合并完成后，AI 自动 commit 规格文档变更」与「已合并后发现 delta 有误」中「merge 完成后照常由 AI 自动 commit 规格文档」的做法；提交时机与 commit message 格式不变。

- **为什么要按清单入库**：项目可能以 `.gitignore` 排除 `logos/resources/` 等规格目录。此时合并新写出的文件不会被 `git add -u` 或 `git add .` 带上，提交后远端看不到新的决策记录与场景文档。
- **清单从哪里来**：`openlogos merge` 成功后给出本次的规格提交清单（JSON `commit_paths`）与一条 `git add -f -- <清单>` 提示（`spec/cli-json-output.md`「openlogos merge 规格提交清单」）。清单包括：
  - 合并写出的目标；
  - 撤回时写回原状的目标；
  - 采用或写回的漂移目标；
  - 实际变化的 `logos/logos-project.yaml`（资源索引或决策计数器）；
  - 已落盘的原型产物。
- **怎么提交**：
  1. AI 只按该清单执行 `git add -f -- <清单>`；
  2. 确需一并提交的其他已跟踪文件（如提案目录内的记录），逐一以 `git add -u -- <path>` 指定；
  3. 提交规格文档。

  不执行无路径参数的 `git add -u` / `git add .`：它们会把工作区里与本次合并无关的修改或删除一起带进规格提交。不改 `.gitignore`，也不把清单之外被忽略的文件强制入库。
- **中断后重试**：合并已落盘、尚未暂存时中断，重新执行 `openlogos merge <slug>` 会返回 `already-merged`，并取回同一份清单；按清单暂存即可。清单中有文件在合并后被编辑过时，CLI 逐项提示「请核对合并版本」，AI 应先核对再提交。
- **生成的指令文件**：`openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md 变更流程第 5 步，与本节同口径写明「merge 完成后按 `openlogos merge` 给出的规格提交清单强制入库并提交规格文档」（中英文各一套措辞）。

## 外部环境定义硬红线（external-env-definition）

> 来源变更：external-env-definition（功能规格 §2.130.3；决策 C00、C02）。本节补充「变更工作流 → 核心原则（两档模式）→ 无人值守模型」的硬红线，其余条目不变。规则权威见 `spec/environments.md` §17。

- **背景**：外部环境定义（`OPENLOGOS_EXTERNAL_ENVIRONMENTS`）覆盖的环境，按方案 A 不再执行仓库登记表上的门禁；门禁由派发方在派发前把关。外部定义因此是一条可以关掉本地门禁的入口，只能由派发部署任务的执行机提供。
- **AI 在任何模式（含 `--auto`）下都不得**：
  - 设置或修改环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`（包括在命令前缀、导出语句或子进程环境中设置）；
  - 生成、修改或替换外部环境定义文件；
  - 借外部定义改变部署目标，或绕过审批、晋级、发布级验收与人工验收。
- **允许的情形**：执行机在派发时已在进程环境中提供外部定义，AI 只按已提供的定义执行部署、冒烟等既有步骤；这些步骤的授权仍按两档授权语义判定。
- **机制**：本条由 `init` / `sync` 生成的 AI 指令约束（`spec/agents-md.md`「两档授权语义的『外部环境定义』硬红线条目」），不改各宿主的 guard。每次使用都在环境视图、部署账本与部署报告中留痕（`spec/environments.md` §17.7），事后可追溯。
- 未提供外部定义的项目不受本条影响。
