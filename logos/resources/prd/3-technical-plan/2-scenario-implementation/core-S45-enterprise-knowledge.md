# S45：企业知识沉淀与场景引用

> 模块：core｜来源：需求「S45: 企业知识沉淀与场景引用」、提案 `enterprise-knowledge-base`（决策 C01～C06；proposal-r1 F1～F5、r2 F1/F4、r3 F4 处置）｜规则权威：功能规格 §2.102

## 场景目标

企业内部既有的业务规则、术语、外部系统约束与合规要求，会决定场景的主路径与异常分支，却不是任何一次需求的内容。本场景把用户提供的企业资料沉淀为有编号的知识条目（`logos/resources/knowledge/<module>-KXX-<slug>.md`），让 AI 在设计时按场景加载并引用（`KXX` / `KXX-Rn`），把需求与规则的冲突交给用户裁决，并拦下写错的引用、重复的编号、对已录入条目的删除与对退役 ID 的改写。

录入有两条通道：**直接录入**（默认，Step 12～19）——只提供资料时不立案，`openlogos knowledge apply` 在落盘前校验整批、不通过零写入，通过则条目、原文、标签表与总索引同批写入；**提案通道**（Step 1～11）——知识修订必须与场景修改同批生效时，经 `deltas/knowledge/` 与 `openlogos merge` 原子落盘。条目增多后，设计时用 `openlogos knowledge list` 按模块与标签筛选（含活跃提案的知识 delta），用 `openlogos knowledge refs` 反查引用，用 `openlogos knowledge check` 做全库诊断。

## 参与者

- **用户**：提供企业资料；裁决需求与规则的冲突；作为人类负责人把关标签表；授权 merge。
- **AI（设计类 Skill）**：在项目外临时目录准备候选批次并运行 `knowledge apply`，按输出修正；需要与场景同批生效时由 change-writer 规划知识 delta 并预定编号；prd-writer、product-designer、scenario-architect、test-writer 用 `knowledge list` 加载条目，在产出中写明依据与引用。
- **OpenLogos CLI**：`knowledge apply` 校验并原子写入；`knowledge index` / `list` / `refs` / `check` 提供索引、筛选、反查与诊断；change-lint 基于有效知识视图校验提案；`openlogos merge` 原子落盘提案通道的知识；`openlogos sync` / `index` 补录资源索引；`openlogos status` / `next` 在知识检查有问题时提示；`openlogos init` 创建目录。
- **有效知识视图**（`knowledge-view.ts`）：已接受条目叠加当前提案知识 delta 的最终状态，以及标签表三态与含标签判据的条目有效性，供 Skill、knowledge 命令组与 change-lint 共用。
- **guard**：知识目录保持受保护，拦截文件工具直写；独立的 openlogos 调用写入不报告。

## 前置条件

- 项目已初始化（`logos/logos.config.json` 存在），命令在项目根执行。
- 直接录入（Step 12～19）：不需要活跃提案，也不需要修改 `guard.exempt`；已安装的 CLI 含 `openlogos knowledge` 命令组。
- 提案通道（Step 1～11）：launched 项目有活跃变更提案（guard 文件存在），知识条目经 `deltas/knowledge/` 进入正式规格；已安装的 CLI 已注册 `knowledge` delta 类别。
- initial 项目两条通道都可用，也可直接写 `logos/resources/knowledge/`。

## 成功后置条件

- 原始资料位于 `logos/resources/reference/knowledge/`，知识条目位于 `logos/resources/knowledge/`，条目 `source` 以仓库相对路径指向原文。
- 场景文档的「适用业务约束」章节按 `KXX` / `KXX-Rn` 引用条目，写明作用位置与例外。
- 直接录入成功后，条目、原文、`TAGS.md`、启用标记 `.tags-enabled` 与重新生成的 `INDEX.md` 出自同一次 apply；录入失败时项目文件逐字节不变。
- 提案通道合并后，条目、场景、`resource_index` 登记与 `SPEC_MERGED` 在同一次原子提交中出现。
- 任一通道下都没有重号、没有对已录入条目的删除、退役 ID 未被改写；标签表已启用时条目标签都在表中。

## 时序图

**提案通道（Step 1～11）**

```mermaid
sequenceDiagram
    participant U as 用户
    participant CW as change-writer
    participant SK as 设计类 Skill
    participant KV as 有效知识视图
    participant CL as change-lint
    participant MG as openlogos merge

    U->>CW: Step 1: 提供企业资料
    CW->>CW: Step 2: 原文写入 reference/knowledge/（不豁免时经只含 sources/ 的 knowledge apply），提示 push 扩散风险
    CW->>KV: Step 3: 读取最大 KXX（含 deprecated），预定新编号
    CW->>CW: Step 4: 产出 deltas/knowledge/<module>-KXX-<slug>.md
    SK->>KV: Step 5: 按模块 / scope / tags 读取元数据并加载命中条目
    alt 需求或设计与规则冲突
        SK->>U: Step 6: 列出冲突，作为待决问题请用户裁决
        U-->>SK: 裁决（遵守 / 本次例外 / 规则需更新）
    end
    SK->>SK: Step 7: 场景「适用业务约束」按 KXX / KXX-Rn 引用并写明作用位置
    CL->>KV: Step 8: 引用解析、重号、禁止删除、退役冻结校验
    alt 校验失败
        CL-->>CW: violation（含 ID 与来源路径），修复后重跑
    end
    U->>MG: Step 9: 授权 openlogos merge
    MG->>CL: Step 10: 写入前 change-lint 准入
    MG->>MG: Step 11: 知识条目与场景、索引登记、SPEC_MERGED 一次原子提交
```

**直接录入（Step 12～19）**

```mermaid
sequenceDiagram
    participant U as 用户
    participant AI as 设计类 Skill
    participant TMP as 项目外候选目录
    participant KA as openlogos knowledge apply
    participant KV as 有效知识视图
    participant FS as 知识目录 / 原文目录
    participant KQ as knowledge list / refs / check

    U->>AI: Step 12: 提供企业资料（无需求变更，不立案）
    AI->>KQ: Step 13: knowledge list 取最大 KXX 与现有标签，写入候选条目、TAGS.md、sources/
    AI->>TMP: Step 13: 候选批次写到项目根之外的一次性目录
    AI->>KA: Step 14: openlogos knowledge apply <候选目录>
    KA->>KV: Step 15: 构建 before（已接受内容）与 after，判定标签表三态，执行判据 1～9
    alt 任一判据不通过
        KA-->>AI: Step 16: 逐条原因，退出码 1，零写入
        AI->>TMP: 修正候选后回到 Step 14
    else 全部通过
        KA->>FS: Step 17: 原子写入 sources → 条目 → TAGS.md → .tags-enabled → INDEX.md
        KA-->>AI: 写入清单，退出码 0
    end
    AI->>KQ: Step 18: 设计时 knowledge list 筛选、knowledge show 读取合成后全文、knowledge refs 反查，场景按 KXX / KXX-Rn 引用
    U->>KQ: Step 19: knowledge check 全库诊断；status / next 在有问题时提示
```

## 步骤说明

**提案通道（Step 1～11）**：知识修订必须与场景修改同批生效时使用；只提供资料时改走直接录入。

1. **用户** 把企业资料（制度原文、接口说明、术语表等）交给 AI，可以在提出需求时一并提供。
2. **change-writer** 把原始资料写入 `logos/resources/reference/knowledge/`：项目 `guard.exempt` 仍含 `logos/resources/reference/` 时直接写入（目录不存在时先创建，不经 delta）；不含时（如显式 `guard.exempt: []`）把原文放进项目根之外一个只含 `sources/` 的候选目录，运行 `openlogos knowledge apply <候选目录>` 写入原文（不写条目），条目仍经本提案的知识 delta 与场景同批合并。这一步是录入入口，项目还没有任何知识目录时同样执行，不受「无知识则跳过加载」影响，并提示「原文将随仓库 push 扩散，push 前请确认可公开范围」。
3. **change-writer** 在有效知识视图上取最大 KXX（含 `deprecated` 条目）+ 1 作为新条目编号（视图为空时为 K01）；对既有条目新增规则时取该条目最大 Rn（含 `deprecated` 规则）+ 1。规划阶段即在 `tasks.md` 的 `[delta]` 中写入对应知识 delta 任务并预定编号。
4. **change-writer** 按条目模板产出 `deltas/knowledge/<module>-KXX-<slug>.md`，条目必须结构有效：H1 以 KXX 开头，首节「元数据」给出合法的 `type`、`scope`、`module`、`tags`、`status`、`source`；`type=rule` 的条目以「规则」表列出 `KXX-Rn`，每条可判定。修订既有条目用 `MODIFIED`；退役用把状态改为 `deprecated` 表达，不删除。
5. **设计类 Skill** 在有效知识视图（按合并阶段计算的候选后态：未合并时为磁盘条目叠加本提案知识 delta，已合并且无待应用修正时直接读落盘条目，待应用修正时以合并基线叠加修正后的 delta）上读取每个条目的元数据，按当前模块、`scope`（`global` 对任意模块生效）与 `tags` 筛选，再读取命中条目全文。视图中存在重号时不解析该 ID，先提示修复。
6. **设计类 Skill** 发现需求或设计与规则冲突时不硬阻断、不静默取舍：change-writer 写入 `clarification@1` 未决队列，其余 Skill 列出冲突（规则 ID、冲突点、可选处理）并停下询问。
7. **scenario-architect** 在场景文档的「适用业务约束」章节逐条引用：`KXX-Rn` 引用单条规则，`KXX` 引用整个条目（术语、外部系统说明），写明作用于哪一步或哪个异常分支；用户裁决「本次例外」时在「例外」列记录理由。test-writer 从被引用的规则派生 UT / ST 用例并标注知识来源。
8. **change-lint** 基于有效知识视图校验本提案触及的范围：引用不存在 → `knowledge_reference_unknown`；引用已退役 → warning `knowledge_reference_deprecated`；编号重复 → `knowledge_id_duplicate`；删除已生效条目或规则 → `knowledge_removal_forbidden`；已退役 ID 被重新激活或改写 → `knowledge_retired_id_mutated`；本提案新增或修改的条目结构无效 → `knowledge_entry_invalid`。
9. **用户** 审阅 delta 后明确授权执行 `openlogos merge <slug>`。
10. **openlogos merge** 在写入前执行 change-lint 准入；任一 violation 即拒绝合并，不写任何文件。
11. **openlogos merge** 以 `mergeDirect` 把知识条目与场景、`resource_index` 的 CREATE 登记、`SPEC_MERGED` 一次原子提交；规格合并提交时同步登记新场景与推进计数器（本提案为 S45 与 `scenario_counter.next_id=46`）。

**直接录入（Step 12～19，默认）**

12. **用户** 提供企业资料，没有提出需求变更（或新知识可以先于需求生效）。不需要立案，不需要修改 `guard.exempt`。
13. **AI** 运行 `openlogos knowledge list` 读取有效知识视图的元数据与标签表，新条目编号取最大 KXX（含 `deprecated`）+ 1（视图为空时为 K01），修订既有条目时新规则取该条目最大 Rn + 1。在项目根之外新建一次性候选目录，写入：完整条目文件（新建，或整文件替换已录入条目）；需要新增标签时写入完整 `TAGS.md`（含原有全部行）；原文放在 `sources/` 下（项目保留 `reference/` 豁免时也可直接写原文目录）。条目的 `source.path` 指向 `logos/resources/reference/knowledge/<原文文件名>`。
14. **AI** 在项目根运行 `openlogos knowledge apply <候选目录>`（独立调用，不与其他命令组合）。
15. **knowledge apply** 先取得项目级排他锁（另一个录入正在进行时等待，仍忙则以 `knowledge_apply_busy` 退出），再恢复上一次未完成的录入事务，再以磁盘上已接受的内容为 `before`，按文件名叠加候选得到 `after`，判定标签表三态（从未启用 / 已启用 / 已启用但词表丢失），对 `before` / `after` 执行判据 1～9：输入合法、词表可用、结构有效、标签表格式、标签判据、编号唯一、禁止删除、退役冻结（对照 `before`，不对照 git HEAD）、受影响引用仍可解析；有未合并的活跃提案时，另在「apply 后磁盘 + 该提案知识 delta」上检查同名目标与 KXX / `KXX-Rn` 占用。
16. **knowledge apply** 任一判据不通过时整批拒绝：输出每条问题的 code、路径与修复提示，退出码 1，项目文件一个字节都不写。AI 按提示修正候选后回到 Step 14。
17. **knowledge apply** 全部通过时复用批次提交与恢复原语，以事务按「原文 → 条目 → `TAGS.md` → `.tags-enabled`（首次启用时）→ `INDEX.md`」写入（私有 staging 与 backup、事务日志、提交前旧哈希核对），输出写入清单，退出码 0。首次 apply 时从全部有效条目与候选的标签生成初始 `TAGS.md` 并写入启用标记。新条目立即对后续加载与引用生效。
18. **设计类 Skill** 用 `openlogos knowledge list --module <模块> [--tag <标签>]` 筛选（含活跃提案的知识 delta），用 `openlogos knowledge show <KXX>` 读取命中条目在同一视图中的合成后全文（不直接读 delta 文件），再按 Step 6～7 处理冲突与引用；退役或修订规则前用 `openlogos knowledge refs <KXX|KXX-Rn>` 查看引用它的场景。提案内的引用照常由 Step 8 的 change-lint 校验，标签表已启用时表外标签的条目不是有效引用目标。
19. **用户或 AI** 运行 `openlogos knowledge check` 做全库诊断（结构、重号、标签、三态、全部场景的悬空引用、索引过期、疑似同义标签，git 项目另以 HEAD 为辅助基准报出人工编辑造成的删除与退役改写）；`openlogos status` / `openlogos next` 在检查有 error、词表丢失或索引过期时追加提示。提案通道合并后由 AI 运行 `openlogos knowledge index` 刷新索引。

## 异常与边界

### EX-45.1：引用的知识不存在
- **触发条件**：场景「适用业务约束」引用的 `KXX` 或 `KXX-Rn` 在有效知识视图中不存在（拼写错误、未规划知识 delta）。
- **期望响应**：change-lint violation `knowledge_reference_unknown`，诊断给出场景文件、行与引用文本；merge 准入拒绝。
- **副作用**：无写入。

### EX-45.2：引用已退役的条目或规则
- **触发条件**：引用的条目或规则状态为 `deprecated`，包括本提案刚退役、而未改动的场景仍在引用。
- **期望响应**：warning `knowledge_reference_deprecated`，走独立 warnings 通道，不改退出码、不阻断 merge。
- **副作用**：无。

### EX-45.3：编号重复
- **触发条件**：两个分支各自新增 `core-K01-refund.md` 与 `core-K01-customer-id.md` 后先后进入同一视图，或同一条目内两行都是 `K01-R1`。
- **期望响应**：change-lint violation `knowledge_id_duplicate`，列出两个来源路径；该 ID 的引用拒绝解析；Skill 设计时读取同样报出。修复方式是合并前把本提案新增条目显式重编号并同步改写本提案内的引用。
- **副作用**：无写入。

### EX-45.4：删除已合并的条目或规则
- **触发条件**：`deltas/knowledge/` 对已合并条目写 `REMOVED` / `REMOVED-ITEMS`，或改变已合并条目文件名中的 KXX。
- **期望响应**：change-lint violation `knowledge_removal_forbidden`，提示改为把状态标为 `deprecated`；本提案新增、尚未合并的条目不受限。
- **副作用**：无写入。

### EX-45.5：改写已退役的 ID
- **触发条件**：已生效且为 `deprecated` 的 `K01-R2`，被 `MODIFIED` 保留文件名、ID 与结构位置改回 `active`，或改写其「规则」「例外」列；或已退役的条目（含无规则表的术语条目）被改写 H1、元数据、规则行或「说明」中的定义；或待应用修正撤回了首次合并已生效的退役（包括撤回最后一个知识 delta 并删除空的 `deltas/knowledge/` 目录，此时由恢复集合触发校验，诊断 `path` 为恢复的规范目标路径）。
- **期望响应**：change-lint violation `knowledge_retired_id_mutated`，诊断给出 ID、已合并版本路径与 delta 路径；提示新规则使用新 ID。仍为 `active` 的规则用 `MODIFIED` 修订（如阈值调整）放行。
- **副作用**：无写入。

### EX-45.6：跨分支引用
- **触发条件**：分支 A 把最高号 K01（退款规则）改为 `deprecated`；分支 B 基于旧版本新增引用 K01 的退款场景。
- **期望响应**：两分支合并后 K01 仍是原退款条目，B 的引用解析到原条目并告警 deprecated；A 新增的客户编号规则只能取 K02，不会错绑。
- **副作用**：无。

### EX-45.7：需求与规则冲突
- **触发条件**：用户要求「退款一律即时到账」，与 K03-R1（金额大于 5000 元需财务二审）冲突。
- **期望响应**：AI 列出冲突并作为待决问题请用户裁决；不新增门禁。裁决「本次例外」→ 场景「例外」列记录理由；裁决「规则已过时」→ 规划知识 delta 修订或退役后新开 ID。
- **副作用**：proposal 的 `clarification@1` 队列更新。

### EX-45.8：没有知识条目的项目
- **触发条件**：项目没有 `logos/resources/knowledge/`，提案没有 `deltas/knowledge/`，场景 delta 不含「适用业务约束」章节，且用户本轮没有提供企业资料。
- **期望响应**：change-lint、merge、sync 与各 Skill 的行为与升级前一致。
- **副作用**：无。

### EX-45.9：升级前已 launched 的项目首次录入
- **触发条件**：项目在升级前就已 launched，没有 `logos/resources/knowledge/`、`logos/resources/reference/knowledge/`，提案也没有 `deltas/knowledge/`；用户本轮提供了退款制度。
- **期望响应**：Skill 进入录入入口而不是跳过：创建 `reference/knowledge/` 并写原文、提示扩散风险，change-writer 预定 K01 并产出结构有效的知识 delta，同一提案的场景可引用 `K01-R1`；`logos/resources/knowledge/` 由合并创建。
- **副作用**：新增原文文件与知识 delta。

### EX-45.10：条目结构无效
- **触发条件**：本提案新增或修改的条目缺 H1 中的 KXX、缺「元数据」或必填字段（含 `tags`，以及 `source` 的 `path` / `version`——`path` 必须指向 `logos/resources/reference/knowledge/` 内现存的原文文件），`type=rule` 而无规则行或规则表混入格式不符的行（如整文件只有 `# K01：退款规则`）；或场景引用了结构无效的存量条目。
- **期望响应**：change-lint violation `knowledge_entry_invalid`（点名缺失项）；引用结构无效的条目判 `knowledge_reference_unknown` 并注明目标结构无效；merge 准入拒绝。结构无效的存量条目仍保留路径与 KXX 参与重号判定。
- **副作用**：无写入。

### EX-45.11：合并后复跑与待应用修正
- **触发条件**：提案已合并后再次运行 change-lint；或已合并提案的知识 delta 被修改，形成待应用修正。
- **期望响应**：已合并且无待应用修正时直接读落盘条目，不重放已应用的 delta，校验通过；待应用修正时以合并基线计算候选后态，与 `merge-amend` 实际写入一致；禁止删除与退役冻结以当前已生效版本为比较对象。
- **副作用**：无额外写入。

### EX-45.12：录入批次不通过
- **触发条件**：`knowledge apply` 的候选批次中有条目缺「元数据」、两个文件使用同一 KXX、替换已录入条目时漏掉了某条规则行、或某个场景引用的规则在本批之后无法解析。
- **期望响应**：整批拒绝，逐条输出 `knowledge_entry_invalid`、`knowledge_id_duplicate`、`knowledge_removal_forbidden`、`knowledge_reference_unknown` 等 code 与路径，退出码 1；AI 修正后重跑。
- **副作用**：无写入（知识目录、原文目录、`TAGS.md`、`INDEX.md` 逐字节不变）。

### EX-45.13：两次录入之间没有提交
- **触发条件**：git HEAD 中 `K03-R1` 为 `active`；第一次 apply 把它改为 `deprecated` 并成功；未提交，第二次 apply 把它改回 `active` 或改写其正文。
- **期望响应**：第二次 apply 以 `knowledge_retired_id_mutated` 拒绝；比较对象是第一次 apply 后已接受的内容。
- **副作用**：无写入，磁盘保留第一次生效的退役内容。

### EX-45.14：表外标签
- **触发条件**：标签表已启用，候选条目使用了 `TAGS.md` 中没有的标签（也不是任何别名），且本批没有带上加入该标签的 `TAGS.md`；或候选 `TAGS.md` 删除了仍被某个条目使用的标签。
- **期望响应**：`knowledge_tag_unknown`，整批拒绝；提示把标签加入同批 `TAGS.md` 或改用已有标签 / 别名。本批带上加入该标签的 `TAGS.md` 时通过。规范化后疑似同义的两行只给 warning `knowledge_tag_synonym`。
- **副作用**：拒绝时无写入。

### EX-45.15：升级后首次启用标签表
- **触发条件**：项目在 0.16.17 下已有合法条目（标签为「退款」），没有 `TAGS.md`、启用标记，HEAD 中也没有 `TAGS.md`（从未启用）。
- **期望响应**：启用前沿用 S45 原判据，原有条目照常可被新场景引用；首次 apply（或 `apply --init-tags`）从全部有效条目与候选的标签生成初始 `TAGS.md` 并写入 `.tags-enabled`，启用后没有任何既有条目因标签失效。
- **副作用**：新增 `TAGS.md`、`.tags-enabled`、`INDEX.md`。

### EX-45.16：标签表已启用但词表丢失
- **触发条件**：标签表已启用后，`TAGS.md` 被人工删除（启用标记仍在，或 HEAD 中仍有 `TAGS.md`），之后可能还运行过索引刷新。
- **期望响应**：三态判为「已启用但词表丢失」：apply（未带 `TAGS.md` 或 `--init-tags`）与 `knowledge index` 拒绝并提示恢复，`knowledge check` 报 error `knowledge_tags_missing`，change-lint L10 对本提案的知识引用报 `knowledge_tags_missing`；刷新索引不改变该状态。恢复方式：从 git 恢复 `TAGS.md`；或经 apply 提交完整 `TAGS.md`——它必须覆盖全部结构有效条目的标签、并让词表丢失前可解析的引用重新有效，漏掉任一现存条目的标签即 `knowledge_tag_unknown` 整批拒绝；或 `apply --init-tags` 由现存条目生成词表（warning 列出反推进表的标签）。两种方式都把只存在于活跃提案知识 delta 中的条目及该提案场景对它们的引用计入：恢复后的词表必须覆盖这些条目的标签，提案场景的引用在恢复后仍有效。
- **副作用**：拒绝时无写入。

### EX-45.17：用文件工具直接写知识目录
- **触发条件**：launched、无活跃提案时，AI 用 Edit / Write 或 shell 重定向直接写 `logos/resources/knowledge/` 下的文件。
- **期望响应**：guard 照常拦截，提示录入企业知识请使用 `openlogos knowledge apply`；`openlogos knowledge apply` / `index` 以独立调用写入时不被事后检查报告。
- **副作用**：被拦截的写入不发生。

### EX-45.18：人工编辑留下的问题
- **触发条件**：有人在编辑器里修改知识目录（如把 K03 的标签改为表外标签、删掉一条规则、或改写已退役规则），随后一个场景提案首次引用 `K03`。
- **期望响应**：change-lint L10 只检查本提案范围：对 `K03` 的引用报 `knowledge_reference_unknown`（注明目标条目标签不在标签表），merge 准入拒绝；`knowledge check` 报告全库问题（表外标签、以 HEAD 为辅助基准的删除与退役改写、索引过期 warning）；`status` / `next` 文本提示运行 `knowledge check`。与知识无关的提案不受影响。
- **副作用**：无写入。

### EX-45.19：显式 `guard.exempt: []` 的项目
- **触发条件**：launched、无活跃提案，`logos.config.json` 显式写了 `guard.exempt: []`（`reference/` 不再豁免）；用户提供退款制度。
- **期望响应**：候选目录与原文都在项目根之外，原文放 `sources/` 由 apply 复制，录入成功；不需要修改保护配置或立案。不合规的候选同样零写入。
- **副作用**：通过时写入原文、条目、`TAGS.md`、`INDEX.md`。

### EX-45.20：与活跃提案的知识 delta 冲突
- **触发条件**：活跃提案尚未合并，其 `deltas/knowledge/` 中有 `core-K03-refund.md`；同时用 apply 录入同名候选，或录入文件名不同但编号同为 K03（如 `core-K03-other.md`）的候选。
- **期望响应**：两种情况都报 `knowledge_apply_conflict`，提示在提案内修改、改用其他编号，或等提案合并后再录入；提案场景对 K03 的引用不因此变成歧义。
- **副作用**：无写入。

### EX-45.21：写入中途失败或进程中断
- **触发条件**：apply 校验通过后，① 写入第 N 个文件时磁盘写满或权限错误；② 回滚时也失败；③ 进程在条目与 `TAGS.md` 之间被杀；④ 首个 apply 正在提交（停在两个目标之间）时，另一会话运行 `knowledge index` 或 `apply --recover`；⑤ `knowledge list` 已读入一部分条目时，另一会话发起一次合法 apply。
- **期望响应**：① 整批回滚，退出码 2，`knowledge_apply_write_failed`，`rolled_back=true`；② 退出码 2，`rolled_back=false`，另报 `knowledge_apply_recover_failed`，事务日志保留并提示 `openlogos knowledge apply --recover`；③ 事务日志停在 `committing`，回滚完成前 `knowledge check` 报 `knowledge_apply_incomplete`、`list` / `show` / `refs` 拒绝输出、change-lint L10 报 `knowledge_apply_incomplete`、`status` / `next` 提示恢复；下一次 apply / index / `apply --recover` 回收锁后先整批回滚；④ 后来者等待排他锁，首个 apply 在等待期内完成则后来者随后正常执行，超过 30 秒仍忙则以 `knowledge_apply_busy` 退出；两种情况下后来者都不回滚、不改写首个事务的任何字节；⑤ 读取在 `knowledge-apply.lock` 读锁区间内完成，apply 等待读取释放锁后才开始提交，`list` 输出完整的旧版视图，随后的读取看到完整的新版视图；读取方在退避预算内取不到锁时以 `knowledge_apply_incomplete`（正在进行）拒绝、不输出视图。
- **副作用**：① ③ 回滚后项目文件与执行前一致；② 如实保留现场供恢复；④ 首个事务完整提交。

## 追溯

- 需求：「S45: 企业知识沉淀与场景引用」，S45-AC-01～S45-AC-25；功能规格：§2.102、§2.103；架构：「五十七、企业知识资源：类别注册、有效知识视图与引用校验」（含 57.6）。
- 规范：`spec/directory-convention.md`「logos/resources/knowledge/」；`spec/change-management.md`「企业知识 delta 类别与合并准入」；`spec/cli-json-output.md` §3.15 与「`openlogos knowledge` 命令组」；`spec/pretooluse-guard.md`「企业知识目录的免立案录入」。
- 相关场景：S09（变更提案与原子合并）、S05（下一步）、S11（状态）、S18（资源索引补录）、S35（change-lint）、S37（条目守恒门）。
- 测试：`core-S45-test-cases.md`，UT-S45-01～UT-S45-43、ST-S45-01～ST-S45-10；安装态 smoke：SMOKE-core-318～SMOKE-core-323。
