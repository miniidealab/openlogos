## MODIFIED — 3. 类别语法与最低校验（强制）

**spec/flow YAML**：duplicate-key fail-closed 的 YAML parse 通过，并继续通过 flow schema/normalize 校验。

**spec/schema JSON**：duplicate-key-aware JSON parse 通过，并继续通过对应 JSON Schema meta-schema/项目约束；普通 `JSON.parse` 的 last-wins 不能替代重复键检查。

**API YAML/YML/JSON**：

1. YAML 用 duplicate-key fail-closed parser；JSON 用 duplicate-key-aware parser；
2. 先分流（功能规格 §2.119.1）：YAML/YML 目标、以及根对象声明了 `openapi` 字段的 JSON 目标是 OpenAPI 文档，剥离后的根对象必须是 OpenAPI 3.0.x/3.1.x，包含合法 `openapi`、`info`、`paths`（或该版本允许的等价公开边界）与适用 components；其余 JSON 目标是**普通 JSON**，只要求没有重复键且是合法 JSON，根可以是对象、数组或标量，第 3 条不适用。不按 `paths` 等字段推断 OpenAPI 身份。整文件替换时，目标原文（本提案第一次触及该目标之前的内容）声明了 `openapi` 的，替换内容必须保留声明；
3. OpenAPI 文档通过项目选定的 OpenAPI validator，operationId/引用可解析；CREATE 还执行 baseline-closure 的非空 operation/schema/error/auth/兼容追踪完整度；
4. 任一 parse/schema/ref/完整度错误报 `non_markdown_delta_invalid` 或 `create_target_incomplete`，不得落盘。

**database SQL**：

1. 方言来自已合并架构/`logos-project.yaml tech_stack.database`；方言**缺失、冲突或未知**时，plan 应为 AMBIGUOUS，apply 侧 fail-closed `non_markdown_delta_invalid`。方言已确定但该方言**没有解析或执行适配器**（功能规格 §2.52.3 的方言路由表：MySQL 只有结构层；任何方言在适配器未安装时同样只有结构层）不是拒绝理由：结构检查通过即受理，并保留「适配器尚未实现 / 未安装」的降级提示（§2.52.4）；
2. 方言层按 §2.52.3 的路由执行，**只在该路由有解析或执行适配器时**要求相应检查：有语法解析适配器的（PostgreSQL），payload 必须被该方言 parser 完整消费，拒绝尾随不可解析字节；没有适配器的不要求解析，也不得用通用字符串检查冒充语法通过、不得改用别的方言的校验器。空文件与占位骨架在任何方言下都拒绝；
3. 先按可执行语句分两种（功能规格 §2.119.2、§2.119.3；注释与字符串按方言剔除后再识别）：有 `CREATE TABLE` 语句的是**建表 delta**，没有的是**增量迁移 delta**；
4. 建表 delta：有隔离执行适配器时（SQLite），在临时空库/事务内执行完整 DDL 并回滚；至少 SQLite CREATE/MODIFY E2E 必须真实执行。没有执行适配器时按第 2 条的路由处理，结构层的五项检查始终执行。CREATE 继续检查表/字段、主外键、约束、索引、迁移/回滚与场景/API 追踪完整度；
5. 增量迁移 delta：至少一条 `ALTER TABLE` 或 `CREATE [UNIQUE] INDEX` 语句，并有迁移/回滚语义；不要求建表、主外键、约束与索引。可以新建，也可以整份修订已有的迁移文件；**整份替换时，目标原文（本提案第一次触及该目标之前的内容）含建表语句、或没有目标原文时拒绝**（`non_markdown_delta_invalid`）；目标原文里是否执行无法确认的条件建表语句也算建表语句。SQLite 上不在空库执行，按降级留痕受理（留痕进 warnings，不是失败）；PostgreSQL 照常做语法解析；MySQL 结构检查通过即受理并保留适配器未实现的提示；
6. 以上结论由 CLI 的校验入口给出，merge-executor 不自行放宽或收紧：入口受理的照常落盘，入口拒绝的不得落盘。
