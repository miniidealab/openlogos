## ADDED — S35 合法 delta 受理修正测试（fix-change-lint-delta-false-rejects）

> 覆盖场景 `core-S35-change-lint.md`「S35 合法 delta 的受理修正（fix-change-lint-delta-false-rejects）」Step 1～8、EX-35D.1～EX-35D.5，功能规格 §2.119、§2.52.4、§2.52.7；需求 AC-LINT-DELTA-01、04、07、11～13。校验入口自身的分支由 `core-S39-test-cases.md`「S39 api JSON 与 SQL delta 内容校验分流测试」覆盖，basename 判定由 `core-S09-test-cases.md`「S09 页面原型文件名按已登记模块校验测试」覆盖；这里只验证 `change-lint` 如何消费它们的结论。
>
> **夹具 `LD`**：一次性目录中的 launched 项目。
> - `logos/logos-project.yaml` 登记 `core`（`product_type: desktop`）与 `mobile`（`product_type: mobile`）两个模块，`tech_stack.database` 按用例给出（缺省 `sqlite`）。
> - `logos/resources/api/` 下已有未声明 `openapi` 的 `core-08-traceability.json` 与声明了 `openapi` 的合规 `core-api.json`；`logos/resources/database/schema.sql` 为能通过五项检查的建表文件；`logos/resources/prd/2-product-design/2-page-design/mobile-01-app-prototype.html` 已存在。
> - 活跃提案归属 `core`，`proposal.md` 与 `tasks.md` 已填成除本用例关注点之外都能通过 lint 的形态。
>
> 单元用例调用 `runChangeLint`（或等价的库入口）并读取结构化结果；场景用例执行本仓构建后的 `cli/dist/index.js change-lint --slug <提案> --format json`。「加列脚本」同 `core-S39-test-cases.md` 的定义。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S35-240 | L4 不再因普通 JSON 与增量迁移报违规 | 夹具 `LD`，方言 `postgresql` | 提案含两份整文件 delta：`deltas/api/core-08-traceability.json`（MODIFIED，数组根）与 `deltas/database/migration-001-add-active.sql`（ADDED，加列脚本） | L4 通过；`violations` 中没有 `non_markdown_delta_invalid`；结果为 PASS |
| UT-S35-241 | 留痕进 `warnings`，不改变门禁结论 | 夹具 `LD`，方言 `sqlite`；另一轮方言 `mysql` 且未声明版本 | sqlite 轮：`deltas/database/migration-001-add-active.sql` 为加列脚本；mysql 轮：同一文件为加列脚本后接 `/*!80400 CREATE TABLE device_log (id INTEGER) */;` | 两轮都 PASS（exit 0）、`violations` 为空；`warnings` 每项恰含 `code`、`message`、`fix_hint` 三个字段，`code` 都是 `sql_dialect_precheck_skipped`。sqlite 轮恰有一条：`message` 含 delta 路径、「未执行 sqlite 隔离执行预检」与「已执行层级：structure」，`fix_hint` 含「无法在空库中执行」。mysql 轮恰有两条：一条 `message` 含「适配器尚未实现」，另一条 `message` 含 `80400` 与 `CREATE TABLE device_log`、`fix_hint` 含 `tech_stack.database` 与 `version` |
| UT-S35-242 | 对照的不合规 delta 仍报原错误码 | 夹具 `LD`，方言 `postgresql`；五臂各用独立夹具 | ① `deltas/api/core-api.json`（MODIFIED）声明 `openapi: "2.0"`；② 同一目标替换为未声明 `openapi` 的对象；③ `deltas/database/new-tables.sql`（ADDED）含 `CREATE TABLE` 语句但没有主键；④ `deltas/database/schema.sql`（MODIFIED）内容为加列脚本；⑤ `deltas/api/core-08-traceability.json` 含重复键 | 五臂都 FAIL，各有一条 `non_markdown_delta_invalid`，判词依次含「3.0.x 或 3.1.x」「替换内容必须保留 openapi 声明」「缺主键」「新建独立的迁移文件」「JSON 不合法」；层号仍为 L4 |
| UT-S35-243 | L7 按已登记模块校验原型文件名 | 夹具 `LD`；「UI/UX 变更声明」`ui_impact: true` | ① 声明 `mobile-01-app-prototype.html`；② 声明 `tablet-01-home.html`；③ 把 `logos/logos-project.yaml` 改为无法解析后声明 `mobile-01-app-prototype.html`，经真实 CLI 运行 `change-lint --format json` | ① L7 通过；② 违规 `prototype_basename_invalid`，提示含「可用模块前缀」与 `core`、`mobile`；③ exit 1，stderr 错误信封的错误码为 `module_unresolved`，stdout 没有 lint 结果（没有 L7 的结论）——清单损坏时完整命令到不了 L7，拿不到清单时只接受 `core` 的兜底由 `core-S09-test-cases.md` UT-S09-545 在判定函数一层验证 |
| UT-S35-244 | 三类 delta 同现时各自独立判定 | 夹具 `LD`，方言 `postgresql` | 提案同时含：受理的数组根追溯表、被拒的「加列脚本整份替换 `schema.sql`」、声明未登记前缀 `tablet-01-home.html` | FAIL；违规恰为一条 `non_markdown_delta_invalid`（指向 `schema.sql`）与一条 `prototype_basename_invalid`；追溯表的 delta 不在违规中 |

### 场景测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| ST-S35-40 | 真实 CLI：复现卡住合并的三类 delta，lint 与 merge 结论一致 | 夹具 `LD`，方言 `mysql`（未声明版本）；提案 `tasks.md` 的 `[delta]` 与实际 delta 一致 | 提案含：`deltas/api/core-08-traceability.json`（MODIFIED，普通 JSON）、`deltas/database/migration-001-add-active.sql`（ADDED，加列脚本另加一条 `CREATE INDEX`）、「UI/UX 变更声明」声明并在页面目录产出 `mobile-01-app-prototype.html`（内容与已有文件不同）。先运行 `change-lint --format json`，再运行 `merge` | lint exit 0，`violations` 为空，`warnings` 中有 `adapter-not-implemented` 留痕；merge exit 0 并写出 `SPEC_MERGED`；追溯表与迁移文件落盘且字节等于 delta 正文，`schema.sql` 字节不变，`logos/resources/prd/2-product-design/2-page-design/mobile-01-app-prototype.html` 的字节等于提案里的新原型 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 1～4（L4 消费校验入口的结论与留痕） | UT-S35-240～UT-S35-242 |
| Step 5～7（L7 的 basename 判定与提示） | UT-S35-243 |
| Step 8（输出与退出码） | UT-S35-241、UT-S35-242、ST-S35-40 |
| EX-35D.1 | UT-S35-244 |
| EX-35D.2 | UT-S35-241 |
| EX-35D.3 | UT-S35-242、UT-S35-243 |
| EX-35D.4 | `core-S09-test-cases.md` UT-S09-546 |
| EX-35D.5 | ST-S35-40；`core-S39-test-cases.md` ST-S39-37 |
| EX-35D.6 | UT-S35-243 |
| EX-35D.7 | `core-S39-test-cases.md` ST-S39-39 |
| AC-LINT-DELTA-01、07 | UT-S35-240、ST-S35-40 |
| AC-LINT-DELTA-04、11 | UT-S35-242 |
| AC-LINT-DELTA-12 | UT-S35-241 |
| AC-LINT-DELTA-13 | UT-S35-243、ST-S35-40 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。
- 违规以结构化结果中的错误码、层号与判词片段断言，不比对整段文本输出。
- 降级提示只按公开契约断言：`warnings[]` 每项的 `code`、`message`、`fix_hint`，并断言没有其他字段；校验入口内部的 `reason`、`tier` 由 `core-S39-test-cases.md` 的单元用例断言。
- 场景用例在一次性目录中执行真实 CLI，不读写本仓的 `logos/` 与工作区；真实 `merge` 的子进程环境不带入测试进程的内部变量；一次性目录在用例结束时删除。
- 「字节等于」以 Buffer 逐字节比较或 SHA-256 比较。
