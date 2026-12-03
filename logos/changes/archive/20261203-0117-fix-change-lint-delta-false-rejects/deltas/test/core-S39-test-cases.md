## ADDED — S39 api JSON 与 SQL delta 内容校验分流测试（fix-change-lint-delta-false-rejects）

> 覆盖场景 `core-S39-baseline-on-touch.md`「S39 api JSON 与 SQL delta 的内容校验分流（fix-change-lint-delta-false-rejects）」Step 1～8、EX-39D.1～EX-39D.14，功能规格 §2.119.1～§2.119.6、§2.119.8 与 §2.52.2～§2.52.4；需求 AC-LINT-DELTA-01～12、14。
>
> **两类用例**：
> - **单元用例**（UT-S39-94～UT-S39-112）：直接调用 `validateAndStripNonMarkdownDelta`。需要方言、版本或目标原文的用例在一次性目录里建最小项目：`logos/logos-project.yaml` 的 `tech_stack.database` 按用例给出；目标文件按用例写入 `logos/resources/api/` 或 `logos/resources/database/`。
> - **场景用例**（ST-S39-36～ST-S39-39）：在一次性目录的 launched 夹具项目中执行本仓构建后的 `cli/dist/index.js`，经真实的 `openlogos change`、`change-lint` 与 `merge`。
>
> **固定文本**（下文按名称引用）：
> - 「加列脚本」：
>   ```sql
>   -- migration: change a column; no CREATE TABLE needed
>   -- rollback: remove the added column
>   ALTER TABLE devices ADD COLUMN active INTEGER;
>   ```
> - 「建表文件」：含 `CREATE TABLE devices (…)`、主键、一个约束、一条 `CREATE INDEX`，以及迁移与回滚说明的完整 SQL，能通过 0.16.37 的五项检查。
> - 「版本条件文本 A」：加列脚本的三行，后接一行 `/*!80400 CREATE TABLE device_log (id INTEGER) */;`。
> - 「版本条件文本 B」：迁移与回滚两行注释，后接唯一的语句 `/*!80400 ALTER TABLE devices ADD COLUMN active INTEGER */;`。
>
> 「受理」指返回 `ok: true` 且 `payload` 与控制行之后的原始字节逐字节相等；「拒绝」指返回 `ok: false`，`message` 含用例给出的判词片段。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S39-94 | 未声明 `openapi` 的对象根 JSON 按普通 JSON 受理 | 目标 `logos/resources/api/core-08-traceability.json` 已存在，内容为未声明 `openapi` 的对象 | MODIFY delta，替换内容为带缩进与尾随换行的对象 JSON，没有 `openapi`、`info`、`paths` | 受理；`payload` 与原始字节逐字节相等（缩进与换行保留）；没有留痕 |
| UT-S39-95 | 根不限类型 | 三个目标各自已存在：追溯表、内容为 `{}` 的 schema、任意普通 JSON | ① 替换为 `[{"id":"cmd-1"}]`；② 把 `{}` 替换为 `false`；③ 分别替换为 `true`、`null`、`42`、`"x"` | 全部受理，`payload` 等于原始字节 |
| UT-S39-96 | 含 `paths` 等字段的普通 JSON 不被当成 OpenAPI | 目标现有内容为 `{"paths":["docs/login"]}` | 替换为 `{"paths":["docs/login","docs/logout"]}`；另一臂的替换内容含顶层 `info` 与 `components` 但没有 `openapi` | 两臂都受理；`message` 不出现 OpenAPI 判词 |
| UT-S39-97 | 普通 JSON 的重复键与语法错误拒绝 | 无 | ① 顶层重复键 `{"a":1,"a":2}`；② 数组元素内重复键 `[{"id":1,"id":2}]`；③ 嵌套对象内重复键；④ 尾随逗号；⑤ 单引号字符串 | 五臂都拒绝，`message` 以「JSON 不合法」开头并含解析器给出的原因 |
| UT-S39-98 | 声明了 `openapi` 的 JSON 照旧按 OpenAPI 校验 | 无 | ① 合规的 OpenAPI 3.0 JSON；② `openapi: "2.0"`；③ 声明 3.0.3 但缺 `components.schemas` | ① 受理；② 拒绝，判词「openapi 必须是受支持的 3.0.x 或 3.1.x」；③ 拒绝，判词「components.schemas 必须非空」——三臂结论与判词和改动前相同 |
| UT-S39-99 | 已有 OpenAPI 文件不能靠删掉声明逃过校验 | ① 目标现有内容是声明了 `openapi` 的根对象；② 目标不存在（CREATE）；③ 目标现有内容不是合法 JSON；④ 不传项目根 | 四种情形都提交同一份未声明 `openapi` 的对象 JSON（① 另有一臂提交数组根） | ① 两臂都拒绝，判词含「目标原本是 OpenAPI 文档，替换内容必须保留 openapi 声明」；②③④ 受理 |
| UT-S39-100 | 其他类别的结论不变 | 无 | ① api 目录下不是 OpenAPI 的 `.yaml` 与 `.yml`；② `logos/resources/scenario/` 下根为数组的编排 JSON；③ `spec/schema/x.json` 根为数组；④ 合规的编排 JSON 对象 | ①②③ 拒绝，判词与改动前相同（② 含「根必须是对象」）；④ 受理 |
| UT-S39-101 | 建表 delta 五项检查照旧 | 方言 `postgresql`、`mysql`、`sqlite` 各一轮 | 从「建表文件」依次去掉主键、约束、索引、迁移说明、回滚说明，各成一臂；另有完整一臂 | 缺项各臂拒绝，判词依次为「缺主键」「缺约束」「缺索引」「缺迁移/回滚语义」（后两臂同）；完整一臂的结论与层级和改动前相同 |
| UT-S39-102 | 增量迁移作为新文件受理 | 方言 `postgresql`；CREATE 模式，目标不存在 | ① 加列脚本；② 只有 `CREATE INDEX idx_a ON devices(active);` 加迁移回滚说明；③ 只有 `CREATE UNIQUE INDEX …` 加迁移回滚说明；④ `ALTER TABLE` 与 `CREATE INDEX` 都有 | 四臂都受理，`tier` 为 `syntax`；不出现「缺 CREATE TABLE」「缺主键」「缺约束」「缺索引」 |
| UT-S39-103 | 增量迁移的拒绝条件 | 方言 `postgresql`；CREATE 模式 | ① 只有 `INSERT INTO devices …;` 加迁移回滚说明；② 加列脚本去掉回滚说明；③ 加列脚本去掉迁移说明 | ① 拒绝，判词「缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句」；②③ 拒绝，判词「缺迁移/回滚语义」 |
| UT-S39-104 | 注释与字符串里的关键字不算 | 方言 `postgresql`；CREATE 模式 | ① 加列脚本（`--` 注释里有 CREATE TABLE）；② 加列语句前有块注释 `/* CREATE TABLE x (id int) */`；③ 迁移语句为 `ALTER TABLE t ADD COLUMN note TEXT DEFAULT 'CREATE TABLE';`；④ 确实含 `CREATE TABLE device_log (id INTEGER);` 语句、没有主键，另有 `ALTER TABLE` | ①②③ 按增量迁移受理；④ 拒绝，判词「缺主键」 |
| UT-S39-105 | MySQL 的注释与无版本号可执行注释 | 方言 `mysql`（未声明版本）；CREATE 模式 | ① 把加列脚本的两行注释改用 `#` 开头，首行写有 CREATE TABLE；② 迁移回滚说明加唯一的语句 `/*! ALTER TABLE devices ADD COLUMN active INTEGER */;`；③ 语句里有双引号字符串 `"CREATE TABLE"` 与反引号标识符 | 三臂都按增量迁移受理；② 没有 `version-conditional-statements` 留痕；三臂都带既有的 `adapter-not-implemented` 留痕 |
| UT-S39-106 | 版本条件文本 A 在三种版本下的结论 | 方言 `mysql`；`tech_stack.database` 分别为 `{ type: mysql, version: "8.0" }`、`{ type: mysql, version: "8.4" }`、`mysql` | 三轮都以 CREATE 模式提交版本条件文本 A；另有一轮版本为 `"8.4.2"` | 8.0：受理（增量迁移）；8.4 与 8.4.2：拒绝，判词「缺主键」；未声明：受理，留痕中有一条 `reason` 为 `version-conditional-statements`，`detail` 含 `80400` 与 `CREATE TABLE device_log` |
| UT-S39-107 | 版本条件文本 B 与无法确认的版本 | 同 UT-S39-106 的三种配置；另有 `version: "latest"` 一轮 | ① 提交版本条件文本 B；② 把 B 的 `/*!80400` 改为 `/*M!100500` | ① 8.0 与未声明：拒绝，判词「没有可确认执行的迁移语句」；8.4：受理；`latest`：按未声明处理，拒绝，留痕说明版本无法解析；② 四轮都拒绝（按未声明版本的版本条件语句处理） |
| UT-S39-108 | PostgreSQL 的注释、字符串与语法解析 | 方言 `postgresql`；CREATE 模式 | ① 加列语句前有嵌套块注释 `/* a /* CREATE TABLE x (id int) */ b */`；② 迁移语句的默认值为美元引号字符串 `$tag$CREATE TABLE$tag$`；③ 加列脚本的语句写成 `ALTER TABLE devices ADD COLUMN;`（语法错误） | ①② 按增量迁移受理，`tier` 为 `syntax`；③ 拒绝，判词以「PostgreSQL 语法预检失败」开头 |
| UT-S39-109 | 增量迁移不能整份替换建表文件 | 方言 `postgresql`；目标 `logos/resources/database/schema.sql` 分别为：① 建表文件；② 内容本身是另一份增量迁移；③ 不存在但以 MODIFY 模式调用；④ 建表文件，但 `CREATE TABLE` 只出现在注释里（实为迁移文件） | 四种情形都以 MODIFY 模式提交加列脚本；另有一臂对 ① 提交修改后的完整建表文件 | ① 拒绝，判词含「目标是建表文件，替换内容必须是完整后态」与「新建独立的迁移文件」；② 受理；③ 拒绝（读不到目标原文按建表文件处理）；④ 受理；完整建表文件一臂受理。全程目标文件字节不变（入口不写文件） |
| UT-S39-112 | 目标的建表语句只在版本条件注释里；目标原文由调用方给出 | 方言 `mysql`；目标 `schema.sql` 的内容为迁移回滚说明加唯一的语句 `/*!80400 CREATE TABLE devices (id INT PRIMARY KEY) */;`。版本分别为未声明、`"8.0"`、`"8.4"` | ① 三种版本下都以 MODIFY 模式提交加列脚本；② 未声明版本时以 CREATE 模式把加列脚本作为新文件 `migration-001.sql` 提交；③ 磁盘上的目标是声明了 `openapi` 的 JSON，但调用时传入的目标原文为 `{}`，提交 `false`；④ 反过来：磁盘上是 `{}`，传入的目标原文声明了 `openapi`，提交 `false` | ① 未声明与 8.4：拒绝，判词含「目标是建表文件」；8.0：受理（该建表语句在 8.0 上不执行，目标不算建表文件）；三轮目标文件字节都不变；② 受理；③ 受理（按传入的原文判断）；④ 拒绝，判词含「替换内容必须保留 openapi 声明」 |
| UT-S39-110 | SQLite 增量迁移降级留痕 | 方言 `sqlite`；本机有 `sqlite3` 与把 `PATH` 置空两轮 | ① CREATE 模式提交加列脚本；② CREATE 模式提交建表文件 | ① 两轮都受理，`tier` 为 `structure`，留痕 `reason` 为 `incremental-migration`、`dialect` 为 `sqlite`、`detail` 含「未执行 sqlite 隔离执行预检」，没有调用 `sqlite3`；② 有 `sqlite3` 时 `tier` 为 `execution`、没有留痕，`PATH` 置空时为既有的 `adapter-not-installed` 留痕 |
| UT-S39-111 | 多条留痕并存，留痕不改变受理结论 | 方言 `mysql`，未声明版本；CREATE 模式 | 提交版本条件文本 A | 受理；留痕恰有两条：`adapter-not-implemented` 与 `version-conditional-statements`；返回值没有违规信息 |

### 场景测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| ST-S39-36 | 真实 CLI：普通 JSON 的受理与落盘 | launched 夹具项目；`logos/resources/api/` 下已有 `core-07-local-contracts.json`（JSON Schema，内容 `{}`）、`core-08-traceability.json`（数组根）与 `core-09-paths.json`（含 `paths` 字段），都没有 `openapi` | 建提案，三份整文件替换 delta：`false`、多一个元素的数组、多一项的 `paths`；运行 `openlogos change-lint --format json`，再 `openlogos merge` | lint exit 0、无违规；merge exit 0 并写出 `SPEC_MERGED`；三个目标文件的字节分别等于各 delta 控制行之后的字节 |
| ST-S39-37 | 真实 CLI：同一份加列脚本，新建可合并、替换建表文件被拒 | launched 夹具项目，`tech_stack.database: postgresql`；`logos/resources/database/schema.sql` 为建表文件，记录其 SHA-256 | 臂 A：提案以 `deltas/database/migration-001-add-active.sql`（ADDED，加列脚本）新建迁移文件，lint 后 merge；臂 B（另一个同样的夹具）：提案以 `deltas/database/schema.sql`（MODIFIED，加列脚本）整份替换，lint 后 merge | 臂 A：lint exit 0，merge exit 0，迁移文件落盘且字节等于脚本，`schema.sql` 的 SHA-256 不变；臂 B：lint exit 2，违规为 `non_markdown_delta_invalid`、判词含「新建独立的迁移文件」；merge 非零退出、没有 `SPEC_MERGED`，`schema.sql` 的 SHA-256 不变 |
| ST-S39-38 | 技能指引、lint 与 merge 三处结论一致 | 两个同源的 launched 夹具项目（除方言外完全相同，都已有建表文件，都没有合并过提案）：`S` 的 `tech_stack.database` 为 `sqlite`，`M` 为 `mysql`（未声明版本）；读取本仓根 `skills/api-designer/SKILL.md`、`skills/db-designer/SKILL.md`、`skills/merge-executor/SKILL.md`、`skills/change-writer/SKILL.md` | ① 断言四份技能都有引用功能规格 §2.119 的分流小节，且 api-designer 的 MODIFY 条款不再无条件要求「payload 是完整 OpenAPI」、merge-executor 的 api JSON 第 2 条与 database SQL 条款含普通 JSON 与增量迁移的分支、db-designer 写明迁移文件不在空库执行；② 在夹具 `S` 中按这些指引写出一份普通追溯表（数组根）与一份独立的迁移（加列脚本，ADDED 到 `migration-001-add-active.sql`），先断言迁移目标文件不存在，再经 `change-lint` 与 `merge`；③ 在夹具 `M` 中提交同样的两份 delta，同样先断言迁移目标文件不存在，再经 `change-lint` 与 `merge` | ① 断言成立；② lint exit 0，`warnings` 中有一条 `code` 为 `sql_dialect_precheck_skipped`、`message` 含「未执行 sqlite 隔离执行预检」的提示，`violations` 为空；merge exit 0，两个目标文件落盘且字节等于 delta 正文，原建表文件字节不变；③ 夹具 `M`：技能指引不要求解析器；lint exit 0、`violations` 为空，`warnings` 中有一条 `sql_dialect_precheck_skipped`、`message` 含「适配器尚未实现」；merge exit 0、报告的本次处理目标数为 2（不是 `already-merged`），迁移文件从不存在变为字节等于加列脚本。②③ 各自独立合并，互不复用对方的合并结果 |
| ST-S39-39 | 真实 CLI：直接提交最终 delta 与先合并再修正，结论与最终字节相同 | 两个相同的 launched 夹具项目，`tech_stack.database: postgresql`；`logos/resources/api/core-07-local-contracts.json` 内容为 `{}`，`logos/resources/database/migration-000.sql` 为一份增量迁移，另有声明了 `openapi` 的 `core-api.json` 与建表文件 `schema.sql` | 臂 A（直接）：提案把 `core-07-local-contracts.json` 整份替换为 `false`、把 `migration-000.sql` 整份替换为另一份增量迁移，lint 后 merge。臂 B（修正）：提案先把前者替换为合规的 OpenAPI 文档、把后者替换为完整的建表文件并 merge；随后把两份 delta 改成臂 A 的内容，再次 lint 并经修正路径 merge。臂 C（对照）：已合并的提案把 `core-api.json` 的 delta 修正为 `false`、把 `schema.sql` 的 delta 修正为加列脚本。臂 D（修正时才第一次触及的路径，另两个夹具）：提案第一次合并只含对 `core-08-traceability.json` 的替换；D1 随后在提案里新增 `deltas/database/migration-000.sql`（MODIFIED，另一份增量迁移），再次 lint 并经修正路径 merge；D2 随后新增 `deltas/api/core-api.json`（MODIFIED，未声明 `openapi` 的对象），再次 lint 与 merge | 臂 A 与臂 B 的 lint 都 exit 0、merge 都 exit 0，两个目标文件的最终字节在两臂中逐字节相同（`false` 与那份增量迁移）；臂 C 的 lint exit 2，两条 `non_markdown_delta_invalid`，判词分别含「替换内容必须保留 openapi 声明」与「新建独立的迁移文件」，修正不落盘；臂 D1 的 lint exit 0、merge exit 0，`migration-000.sql` 的字节等于新的增量迁移（合并基线里没有这条路径的记录，原文按磁盘上的迁移文件判断）；臂 D2 的 lint exit 2，`non_markdown_delta_invalid` 的判词含「替换内容必须保留 openapi 声明」，merge 非零退出，`core-api.json` 的 SHA-256 不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 1～4（api JSON 的解析层与分流） | UT-S39-94～UT-S39-100、ST-S39-36 |
| Step 5～6（方言、版本与可执行语句识别） | UT-S39-104～UT-S39-108 |
| Step 0（目标原文的取值） | UT-S39-112、ST-S39-39 |
| Step 7（建表与增量迁移、目标原文、方言层） | UT-S39-101～UT-S39-103、UT-S39-109～UT-S39-112、ST-S39-37 |
| Step 8（原始字节与留痕） | UT-S39-94、UT-S39-110、UT-S39-111、ST-S39-36 |
| EX-39D.1 | UT-S39-97 |
| EX-39D.2、EX-39D.12（JSON 一侧） | UT-S39-99 |
| EX-39D.3 | UT-S39-96 |
| EX-39D.4 | UT-S39-95 |
| EX-39D.5 | UT-S39-104、UT-S39-105 |
| EX-39D.6 | UT-S39-105 |
| EX-39D.7 | UT-S39-106、UT-S39-107 |
| EX-39D.8、EX-39D.9 | UT-S39-103 |
| EX-39D.10、EX-39D.11、EX-39D.12（SQL 一侧） | UT-S39-109、ST-S39-37 |
| EX-39D.13 | UT-S39-110、ST-S39-38 |
| EX-39D.15 | UT-S39-112、ST-S39-39 |
| EX-39D.17 | 既有的合并基线不可读用例（`MERGE_AMEND_BASELINE_UNREADABLE`，本次不改）；ST-S39-39 臂 B 证明基线可读时不回读磁盘 |
| EX-39D.18 | ST-S39-39（臂 D1、D2） |
| EX-39D.16 | UT-S39-112 |
| EX-39D.14 | UT-S39-102、UT-S39-108 |
| AC-LINT-DELTA-01 | UT-S39-94、ST-S39-36 |
| AC-LINT-DELTA-02 | UT-S39-95、UT-S39-96、ST-S39-36 |
| AC-LINT-DELTA-03 | UT-S39-97 |
| AC-LINT-DELTA-04 | UT-S39-98、UT-S39-99 |
| AC-LINT-DELTA-05 | UT-S39-100 |
| AC-LINT-DELTA-06 | UT-S39-101 |
| AC-LINT-DELTA-07 | UT-S39-102、UT-S39-103、ST-S39-37 |
| AC-LINT-DELTA-08 | UT-S39-104 |
| AC-LINT-DELTA-09 | UT-S39-105 |
| AC-LINT-DELTA-10 | UT-S39-106、UT-S39-107 |
| AC-LINT-DELTA-11 | UT-S39-109、UT-S39-112、ST-S39-37 |
| AC-LINT-DELTA-12 | UT-S39-110、ST-S39-38 |
| AC-LINT-DELTA-14 | ST-S39-38 |
| AC-LINT-DELTA-16 | UT-S39-112、ST-S39-39 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。
- 不连接任何数据库。UT-S39-110 中「没有调用 `sqlite3`」以把 `PATH` 置空后结论不变为证；需要真实 `sqlite3` 的一臂在本机没有该二进制时按既有的降级结论断言，不跳过。
- PostgreSQL 语法解析使用仓库已有的解析器依赖；解析器不可用时按既有的降级结论断言，不跳过。
- 「原始字节」以 Buffer 逐字节比较；「目标文件字节不变」以 SHA-256 比较。
- 留痕的 `reason`、`tier` 只在直接调用校验入口的单元用例中断言；经 CLI 的场景用例只断言公开的 `warnings[]`（`code`、`message`、`fix_hint`），不读取其他字段。
- 场景用例在一次性目录中执行真实 CLI，不读写本仓的 `logos/` 与工作区；一次性目录在用例结束时删除。真实 `merge` 的子进程环境不带入测试进程的内部变量。
- ST-S39-38 读取的是本仓根 `skills/` 下的权威技能文件，不读 `logos/skills/` 的副本。
