## MODIFIED — 场景 CREATE 结构完整性生产门与合并纵深防御 > 生产端完成条件

当 delta 新建场景文档（目标场景文档不存在、以 `## ADDED` 产出完整文档）时，change-writer 必须按 `skills/change-writer/SKILL.md`「S39 场景 CREATE canonical 模板与结构 lint 收据」生成 canonical 文档（fix-hook-skill-vitest-e2big：按触达目标规格闭包已于 0.15.0 废止，不再作为条件）。文件在场、task 已勾选或 Agent 自报 done 均不是完成证据；全部 Delta 产出后必须在项目根执行：

```bash
openlogos change-lint --slug <active-change> --format json
```

只有命令 exit 0 且 JSON `data.pass=true` 时，write-delta producer 才可报告规格完成。交付报告应携 slug、实际执行时间、exit code 与 `pass:true` 摘要；该摘要是本轮执行收据，不新增 marker 或生命周期事实源。exit 2 时必须消费 `violations[].code/path/message/fix_hint`，只修当前提案内被指向的 Delta，重跑直至通过；exit 1 先修复命令环境。
