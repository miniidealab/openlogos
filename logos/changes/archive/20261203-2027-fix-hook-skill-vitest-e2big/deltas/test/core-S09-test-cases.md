## ADDED — change-writer 技能不再要求已废止的规格闭包测试（fix-hook-skill-vitest-e2big）

> 覆盖 `skills/change-writer/SKILL.md`、`spec/change-management.md`「场景 CREATE 结构完整性生产门与合并纵深防御」与 `spec/baseline-closure.md`「废止说明」；Team openlogos #21。读取本仓文件与 init 部署到一次性项目的技能副本，测试代码写入 OpenLogos reporter，`scenario_id="S09"`。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-553 | change-writer 技能与变更管理规范不再以 `baseline_closure` 为要求或条件 | `spec/baseline-closure.md`「废止说明」、#21 | 本仓 `skills/change-writer/SKILL.md`、`SKILL.en.md`、`plugin/skills/change-writer/SKILL.md`、`spec/change-management.md`；另以本仓构建的 CLI 在一次性项目中 `init --locale zh` | 读取上述文件与一次性项目的 `logos/skills/change-writer/SKILL.md` | 四份技能文本都没有标题「S39：按触达目标形成规格闭包（baseline-on-touch）」，都不含 `baseline_closure:`、`P==T==D`、「无 JIT 红线」；中文技能「S39 场景 CREATE canonical 模板与结构 lint 收据」一节仍在，其「强制适用」以「delta 新建场景文档」为条件，不含 `baseline_closure`；中文技能新增的「Step 6 补充五：delta 写作通则（effective view、整文件控制行与单一 delta）」一节在，含 `## MODIFIED — <target>（整文件替换）` 与 `## ADDED — <target>（新文件，整文件）` 两种控制行写法与「同一 canonical target 只能有一份 delta」；`spec/change-management.md`「生产端完成条件」不含 `baseline_closure` 与 `baseline-closure.md` §17，并指向该技能一节；一次性项目中的技能副本与本仓 `skills/change-writer/SKILL.md` 逐字节相同 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。
