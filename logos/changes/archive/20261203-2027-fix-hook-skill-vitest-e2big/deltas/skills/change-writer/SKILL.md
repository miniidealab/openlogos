## REMOVED — S39：按触达目标形成规格闭包（baseline-on-touch）

按触达目标规格闭包于 0.15.0 整体废止（`spec/baseline-closure.md`「废止说明」）：change-lint 不再发射 `baseline_closure_*` 码，proposal 中的 `baseline_closure` 块被忽略。本节要求写闭包块、P==T==D 对账与逐区域确认红线，与规范矛盾，整节删除（fix-hook-skill-vitest-e2big，Team openlogos #21）。其中不依赖规格闭包、仍然有效的写作规则——effective view、non-Markdown 整文件控制行、单一 delta、完成纪律与 CREATE 完整度——移入下方新增的「Step 6 补充五」（评审 delta-r1 F3）。

## MODIFIED — S39 场景 CREATE canonical 模板与结构 lint 收据 > 强制适用

delta 新建场景文档（目标场景文档不存在、以 `## ADDED` 产出完整文档）时，Step 6 写该 Delta 必须应用本节。按触达目标规格闭包已于 0.15.0 废止（`spec/baseline-closure.md`），不再作为本节的适用条件。专业 scenario-architect 只返回内容与检查结论，当前 change-writer 仍持有 canonical delta 文件所有权。

## ADDED — Step 6 补充五：delta 写作通则（effective view、整文件控制行与单一 delta）

> 本节收录原「S39：按触达目标形成规格闭包」一节中不依赖规格闭包、至今仍然有效的写作规则（fix-hook-skill-vitest-e2big，评审 delta-r1 F3）；规格闭包本身已于 0.15.0 废止（`spec/baseline-closure.md`「废止说明」，其「保留不变」一条明确保留 non-Markdown 整文件 delta 的控制行协议）。

### effective view

每个目标开始写 delta 之前读取：

```text
已合并 target + 当前 change 同 target 的唯一 delta = effective view
```

不得叠加其它 change、archive 或 baseline-seed staging。读取 effective view 前必须先通过 seed journal 恢复门；恢复失败时不得读取可能半新的标准 resources/index，也不得以「seed 证据不可用」降级继续写 proposal/tasks/delta。

建议顺序：需求/feature → 架构/场景 → API/DB → 测试/编排 → 部署/smoke → 根 specs/skills/decision。

### 内容生产与整文件控制行

- scenario：可咨询 scenario-architect，必须有目标、参与者、前后置、Mermaid 时序、步骤、异常/边界、追溯；新建场景文档时按本技能「S39 场景 CREATE canonical 模板与结构 lint 收据」一节。
- API：可咨询 api-designer，只能从 effective scenario 派生，CREATE 必须是完整合法接口规格。`.yaml|.yml|.json` 目标使用整文件最终态：第一行必须是与 canonical target 一致的 `## ADDED — <target>（新文件，整文件）` 或 `## MODIFIED — <target>（整文件替换）` 控制行，其后才是完整 payload；不得再包 Markdown 章节 marker。api 目录下的普通 JSON 见「Step 6 补充四」。
- DB：可咨询 db-designer，按持久化证据生成完整 schema/DDL、约束、索引、迁移/回滚。`.sql` 目标同样使用上述 ADDED/MODIFIED 首行控制行与完整方言 payload，禁止片段 DDL；增量迁移的写法见「Step 6 补充四」。
- tests：可咨询 test-writer；新增或修改的用例有真实 UT/ST ID 与 reporter。
- orchestration：API 适用时咨询 test-orchestrator，含调用链、fixture、断言、cleanup、reporter。

专业 Skill 只返回内容与检查结论，当前 change-writer 保持最终文件写入所有权。**同一 canonical target 只能有一份 delta**：不得让多个 agent 各写一份同目标 delta，也不得为同一目标拆出两份 delta。

### CREATE 完整度

文件非空或「有标题」不算完整；禁止 TODO、占位与「后续补充」。CREATE 是计划模式，不得写 `## CREATE` marker：Markdown CREATE 用 ADDED 章节，API/DB non-Markdown CREATE 用可剥离的 ADDED 首行控制行。writer 必须在交付前验证控制行的 target 与 mode、剥离后 YAML/JSON/OpenAPI 或方言 SQL 的语法，并确认 payload 非空。

### 完成纪律

1. 创建或更新一个 delta 文件；
2. 立即回到 tasks，把该精确条目 `[ ]` 改 `[x]`；
3. 从磁盘读回文件关键片段与 task 勾选；
4. 再处理下一个目标；
5. `[delta]` 全勾后执行项目允许的结构门并交回 merge 授权点。

若当前工作单元明确禁止运行 CLI，则不得违反；应完成等价静态检查，把命令门留给 driver。
