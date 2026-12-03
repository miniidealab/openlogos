## ADDED — change-lint 合法 delta 误拒修复需求（fix-change-lint-delta-false-rejects）

> 来源：Team 需求池 openlogos #19「change-lint 把非 OpenAPI 的 api JSON 和只加列的 SQL 迁移 delta 判为无效，提案无法合并」、#18「change-lint 拒绝跨模块提案更新其他模块的页面原型（只接受 core-NN 前缀）」（决策 C01～C07）。规则权威见功能规格 §2.119。本补充只修正三处准入判据：以前被拒的合法 delta 现在受理，以前通过的 delta 结论不变；不新增命令、参数、配置项与错误码。

### 场景定义

- **触发条件**：markdown6 的提案 device-login-limit（openlogos CLI 0.16.36）在合并前被 `openlogos change-lint` 的三条判词卡住，提案内没有合规写法：
  - 为 `logos/resources/api/` 下已有的非 OpenAPI JSON（本机命令的 JSON Schema、追溯表）写整文件替换 delta，报「openapi 必须是受支持的 3.0.x 或 3.1.x」。
  - 只含 `ALTER TABLE … ADD COLUMN …` 与 `CREATE INDEX …` 的 SQL 迁移 delta，报「缺 CREATE TABLE」；补上建表后又依次要求主键、约束、索引。
  - 归属 `core` 模块的提案需要更新已有的手机端原型 `mobile-01-app-prototype.html`：声明它报 `prototype_basename_invalid`，不声明又报 `prototype_extra`。
- **用户价值**：
  - api 目录下不是 OpenAPI 的 JSON 可以正常更新。
  - 给已有表加列、加约束、加索引的迁移可以作为独立文件合并，不必为过检查加一张用不到的表。
  - 跨模块的提案可以更新其他模块已有的页面原型，原型不再与规格脱节。
- **不变的部分**：
  - 声明了 `openapi` 的文档、api 目录下的 YAML、含建表语句的 SQL，校验与现在相同。
  - 原型文件名仍只允许 basename、扩展名 `.html`、清单内唯一，声明清单与产出文件必须一致。
  - 错误码仍是 `non_markdown_delta_invalid`、`prototype_basename_invalid`、`prototype_extra`。
- **主路径**：用户或 AI 按技能指引写出 delta → `openlogos change-lint` 受理 → `openlogos merge` 以同一结论落盘。

### 验收条件

以下「受理」指 `openlogos change-lint` 不因该 delta 报违规，且 `openlogos merge` 对同一份 delta 给出相同结论并把控制行之后的原始字节写入目标；「拒绝」指 `change-lint` 以所述错误码报违规（exit 2），`merge` 不落盘。

#### AC-LINT-DELTA-01：未声明 openapi 的 api JSON 只查重复键与语法

- **GIVEN** 项目的 `logos/resources/api/` 下已有一份未声明 `openapi` 字段的 JSON，提案为它写整文件替换 delta，替换内容同样未声明 `openapi`、没有重复键、语法合法
- **WHEN** 运行 `change-lint` 与 `merge`
- **THEN** 受理；目标文件的字节等于 delta 控制行之后的原始字节，没有重排或重新序列化

#### AC-LINT-DELTA-02：根不限类型，含 paths 字段的普通 JSON 不被当成 OpenAPI

- **GIVEN** 三份未声明 `openapi` 的 api JSON delta：根为数组的追溯表（如 `[{"id":"cmd-1"}]`）；把已有 schema `{}` 整份替换为布尔 schema `false`；含顶层 `paths` 字段的追溯表（如把 `{"paths":["docs/login"]}` 更新为多一项）
- **WHEN** 运行 `change-lint` 与 `merge`
- **THEN** 三份都受理，目标文件字节等于替换内容的原始字节

#### AC-LINT-DELTA-03：重复键与语法错误仍拒绝

- **GIVEN** 未声明 `openapi` 的 api JSON delta 含重复键（包括数组元素内的重复键），或不是合法 JSON
- **WHEN** 运行 `change-lint`
- **THEN** 以 `non_markdown_delta_invalid` 拒绝，并指出位置

#### AC-LINT-DELTA-04：声明了 openapi 的文档照旧按 OpenAPI 校验；已有 OpenAPI 文件不能靠删掉声明逃过

- **GIVEN** 两种情形：① 替换内容的根对象声明了 `openapi` 但不合规；② 目标文件现有内容声明了 `openapi`，替换内容没有声明
- **WHEN** 运行 `change-lint`
- **THEN** 两种都以 `non_markdown_delta_invalid` 拒绝；① 的判词与 0.16.37 相同，② 的判词说明目标原本是 OpenAPI 文档、替换内容必须保留 `openapi` 声明

#### AC-LINT-DELTA-05：YAML、编排 JSON 与受控根 JSON Schema 的结论不变

- **GIVEN** api 目录下不是 OpenAPI 的 YAML / YML delta；根为数组的编排 JSON delta（`logos/resources/scenario/`）；根为数组的 `spec/schema/*.json` delta
- **WHEN** 运行 `change-lint`
- **THEN** 三者都仍被拒绝，判词与 0.16.37 相同

#### AC-LINT-DELTA-06：含建表语句的 SQL delta 五项检查照旧

- **GIVEN** SQL delta 含 `CREATE TABLE` 语句
- **WHEN** 运行 `change-lint`
- **THEN** 仍依次检查建表、主键、约束、索引、迁移与回滚语义，缺任一项以 `non_markdown_delta_invalid` 拒绝；方言层（SQLite 隔离执行、PostgreSQL 语法解析、MySQL 降级留痕）与 0.16.37 相同

#### AC-LINT-DELTA-07：增量迁移作为新文件被受理

- **GIVEN** 一份新建的 SQL delta，不含 `CREATE TABLE` 语句，含至少一条 `ALTER TABLE` 或 `CREATE [UNIQUE] INDEX` 语句，并写有迁移与回滚说明
- **WHEN** 运行 `change-lint` 与 `merge`
- **THEN** 受理，不要求建表、主键、约束与索引；项目中已有的建表文件字节不变
- **AND** 既不含建表语句、也不含 `ALTER TABLE` 与 `CREATE [UNIQUE] INDEX` 语句的 delta，或缺迁移与回滚说明的增量迁移，仍被拒绝

#### AC-LINT-DELTA-08：按可执行语句判定，注释与字符串里的关键字不算

- **GIVEN** 一份新建的加列迁移，注释里写有「no CREATE TABLE needed」，可执行语句只有一条 `ALTER TABLE`
- **WHEN** 运行 `change-lint`
- **THEN** 按增量迁移受理，不进入建表五项检查
- **AND** 确实含 `CREATE TABLE` 语句却缺主键的 delta 仍报「缺主键」

#### AC-LINT-DELTA-09：注释按项目的数据库方言识别

- **GIVEN** 项目方言为 MySQL：① 加列迁移的 `#` 注释里写有 CREATE TABLE 字样；② 唯一的迁移语句写在无版本号的可执行注释 `/*! ALTER TABLE … */` 里
- **WHEN** 运行 `change-lint`
- **THEN** ① 按增量迁移受理；② 该语句被识别为迁移语句，按增量迁移受理

#### AC-LINT-DELTA-10：MySQL 带版本号的可执行注释按声明的目标版本判断

- **GIVEN** 同一份文本：一条无条件的 `ALTER TABLE` 加列语句，加一条 `/*!80400 CREATE TABLE device_log (id INTEGER) */`
- **WHEN** 项目分别声明数据库版本 8.0、声明 8.4、没有声明版本
- **THEN** 声明 8.0：按增量迁移受理；声明 8.4：按建表 delta 检查并因缺主键被拒；没有声明：按增量迁移受理，`warnings` 中另有一条 `sql_dialect_precheck_skipped` 提示，`message` 列出取决于版本的语句
- **AND** 唯一的 `ALTER TABLE` 写在 `/*!80400 … */` 内时：声明 8.0 与没有声明版本都因没有可确认执行的迁移语句被拒，声明 8.4 时受理
- **AND** 判断只比较版本号文本，不连接数据库

#### AC-LINT-DELTA-11：增量迁移不能整份替换已有的建表文件

- **GIVEN** 项目已有含建表语句的 `schema.sql`，以及同一份加列脚本
- **WHEN** 把脚本作为新迁移文件提交；另把它作为 `schema.sql` 的整文件替换提交
- **THEN** 作为新文件：受理，`schema.sql` 字节不变；作为 `schema.sql` 的替换：以 `non_markdown_delta_invalid` 拒绝，提示改为新建独立的迁移文件
- **AND** 目标本身是迁移文件（不含建表语句）时，可以用另一份增量迁移整份修订
- **AND** MySQL 项目没有声明数据库版本、已有 `schema.sql` 只用 `/*!80400 CREATE TABLE … */` 建表时：用加列脚本整份替换它仍被拒绝，原文件字节不变；同一脚本作为新迁移文件受理

#### AC-LINT-DELTA-12：SQLite 项目的增量迁移降级留痕

- **GIVEN** 项目方言为 SQLite，提案含一份符合 AC-LINT-DELTA-07 的增量迁移
- **WHEN** 运行 `change-lint`
- **THEN** 受理；不在空库里执行这份迁移；`change-lint --format json` 的 `warnings` 中有一条 `code` 为 `sql_dialect_precheck_skipped` 的提示，`message` 写明增量迁移依赖已有表、未执行 sqlite 隔离执行预检、已执行层级为 `structure`；`warnings` 每项仍只有 `code`、`message`、`fix_hint` 三个字段；`violations` 中没有它
- **AND** 同一项目的建表 delta 仍做隔离执行，并要求执行后至少有一张表和一个索引

#### AC-LINT-DELTA-13：其他已登记模块前缀的原型被受理

- **GIVEN** 项目登记了 `core` 与 `mobile` 两个模块，归属 `core` 的提案在「UI/UX 变更声明」里声明 `mobile-01-app-prototype.html` 并在页面目录产出该文件
- **WHEN** 运行 `change-lint`、原型对账与 `merge`
- **THEN** 各环节都受理；原型落入 `logos/resources/prd/2-product-design/2-page-design/mobile-01-app-prototype.html`
- **AND** 未登记前缀（如 `tablet-01-home.html`）、含路径分隔符或 `..` 的名称仍以 `prototype_basename_invalid` 或 `prototype_path_traversal` 拒绝，提示列出可用的模块前缀
- **AND** 判定函数拿不到模块清单时只接受 `core` 前缀；`logos-project.yaml` 无法解析时，完整的 `change-lint` 仍先以 `module_unresolved` 退出（既有行为）

#### AC-LINT-DELTA-14：技能指引与 CLI 结论一致

- **GIVEN** 同一份普通追溯表 JSON 与同一份独立的 SQLite 增量迁移
- **WHEN** 分别按 api-designer、db-designer、change-writer 的指引产出 delta，再经 `change-lint` 与按 merge-executor 的 `merge`
- **THEN** 技能不要求把追溯表写成完整 OpenAPI，也不要求迁移文件建表或在空库执行；lint 与 merge 都受理

#### AC-LINT-DELTA-16：修正已合并的提案时按首次合并前的内容判断

- **GIVEN** 目标原是普通 JSON `{}`；同一提案先把它整份替换为合规的 OpenAPI 文档并合并，随后把 delta 修正为布尔 schema `false` 再次合并
- **WHEN** 对修正后的提案运行 `change-lint` 与 `merge`
- **THEN** 受理，最终字节为 `false`——与不经中间一步、直接提交 `false` 的结论和最终字节相同
- **AND** SQL 一侧同理：目标原是迁移文件，首次合并改成建表文件，随后修正为另一份增量迁移，受理
- **AND** 首次合并之前就是 OpenAPI 文档或建表文件的目标，修正时仍按 AC-LINT-DELTA-04、11 拒绝

#### AC-LINT-DELTA-15：进入本机全局安装态

- **WHEN** 本提案部署到本机 test 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.38`，与部署回执、源码候选版本一致；全局 CLI 在一次性项目中完成 AC-LINT-DELTA-01、02、04、07、08、11、13 的受理与拒绝
