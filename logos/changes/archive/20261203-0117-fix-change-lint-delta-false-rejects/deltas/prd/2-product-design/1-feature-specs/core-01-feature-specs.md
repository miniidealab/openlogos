## MODIFIED — 2.52.2 两层判据的职责划分

| 层 | 判据 | 与方言的关系 | 不可用时 |
|---|---|---|---|
| 结构完整度 | 建表 delta：`CREATE TABLE` / 主键 / 约束 / 索引 / 迁移回滚语义五项；增量迁移 delta：至少一条 `ALTER TABLE` 或 `CREATE [UNIQUE] INDEX` 语句，加迁移回滚语义（§2.119.2） | 要求的项目与方言**无关**；识别可执行语句时注释与字符串按方言剔除（§2.119.3） | 不存在「不可用」——纯文本判定 |
| 方言真实性 | 语法解析或隔离执行 | 相关，需对应适配器 | 降级为跳过并留痕 |

结构层永远执行。此前的实现已经是这样——报错逐级前进（`缺 CREATE TABLE` → `缺主键` → … → `适配器不可用`）本身就证明了这一点。本功能只是让第二层在不可用时不再阻断。

**结构层按 delta 的种类区分（fix-change-lint-delta-false-rejects）**：可执行语句中有 `CREATE TABLE` 的是建表 delta，五项照旧；没有的是增量迁移 delta，只要求迁移语句与迁移回滚语义，不要求建表、主键、约束与索引。种类的判定、可执行语句的识别、增量迁移不能整份替换建表文件的限制，见 §2.119.2～§2.119.4。上一段的报错次序只适用于建表 delta。

## MODIFIED — 2.52.3 方言路由表

| 方言 | 实际执行层级 | 适配器 | 强度 |
|---|---|---|---|
| SQLite（建表 delta） | 结构 + **隔离执行**（`BEGIN` → payload → 计数 → `ROLLBACK`） | `sqlite3` 二进制 | 最强：真执行 |
| SQLite（增量迁移 delta） | 结构；不做隔离执行，降级留痕（§2.119.5） | 不调用 | 仅结构 |
| PostgreSQL | 结构 + **语法解析** | libpg_query 的 WASM 编译产物 | 权威语法级 |
| MySQL | 结构 | 无 | 仅结构 |
| 任意方言但适配器不可用 | 结构 | 无 | 仅结构 |

**层级不对称是有意的，且必须在输出中可见。** PostgreSQL 得到的是语法级校验而非执行级——它不会发现「引用了不存在的表」这类只有执行才能发现的问题。规格明说这一点，好过让用户以为三种方言得到了同等强度的保证。

**MySQL 为何不接解析器**：现有唯一候选（`node-sql-parser`）实测对合法的 MySQL 分区表与 PG 生成列误拦（9 通过 / 2 误拦），且安装体积 89 MB。用它等于把「完全阻断」换成「随机阻断」——对用户是更糟的体验。等出现不会误拦合法 SQL 的权威解析器再补。

**SQLite 的增量迁移为何不执行（fix-change-lint-delta-false-rejects）**：隔离执行用的是空的内存库，增量迁移修改的表在其中不存在，执行必然失败。这是校验方式的限制，不是提案的缺陷，按 §2.52.4 的降级通道留痕（`reason` 为 `incremental-migration`）。PostgreSQL 的语法解析不依赖表是否存在，对两种 delta 都照常执行；MySQL 两种 delta 都只有结构层。

## MODIFIED — 2.52.4 降级留痕契约

降级不得静默。留痕至少含三项：

1. **降级原因**——适配器未实现，还是未安装；
2. **缺失项**——具体缺什么（方言名 / 二进制名）；
3. **实际执行到的层级**——「已完成结构检查 5/5，未执行 postgresql 隔离执行预检」。

这与 S19 已冻结的 smoke「不适用留痕」契约同形：**能力不具备时留下可归因的痕迹，而不是让「不适用」与「没跑」在结果里同形**。

**留痕原因的取值（fix-change-lint-delta-false-rejects 起为四种）**：

| `reason` | 含义 | 缺失项 `missing` |
|---|---|---|
| `adapter-not-implemented` | 该方言的适配器尚未实现 | 方言名 |
| `adapter-not-installed` | 适配器未安装或无法加载 | 二进制名或包名 |
| `incremental-migration` | 增量迁移 delta 依赖已有表，SQLite 不在空库里执行它（§2.119.5） | 空 |
| `version-conditional-statements` | MySQL 项目没有声明目标版本，带版本号的可执行注释里的语句没有计入分流（§2.119.3） | `tech_stack.database.version` |

后两种同样只留痕、不阻断，进 `warnings`（§2.52.7）；`detail` 分别写明未执行隔离执行预检、列出取决于版本的语句。同一份 delta 同时命中多种时各留一条。

## MODIFIED — 2.26.1 原型作为 page-design delta 产出（不新增 `ui/` 目录）

- 判定「本次动了界面」后，change-writer 在**提案阶段**用 `ui-ux-pro-max` 设计系统产出界面原型，**原型直接作为 page-design delta** 写入 `logos/changes/<slug>/deltas/prd/2-product-design/2-page-design/<模块>-NN-<slug>.html`。`<模块>` 为项目已登记的模块 id：新原型通常用提案所属模块的前缀，更新其他模块已有的原型时用该模块的前缀（§2.119.7）。
- 原型为**裸 HTML**（可直接 iframe 渲染），须覆盖本次变更的**关键几屏 + 各交互状态**（如空态 / 加载 / 正常 / 错误 / 边界态）。
- `design-system.json`（ui-ux-pro-max 令牌）作为**审计产物**留在提案目录 `logos/changes/<slug>/`，供追溯「原型出自设计系统」；它不是 page-design delta、不落入 resources。
- **不新增 `ui/` 目录、复用现有 delta 路径映射**：原型走**现有 delta 路径**——面板已用 `readDir(deltas/**/*)` 列出可直接渲染；`deltas/prd/**` → `logos/resources/prd/**` 的现有路径映射仍复用（原型落入原型图文件夹，先例 `core-03-release-page-prototype.html`）。但原型落盘**不经由 merge 拷贝步骤**（不复用 `scanDeltas` 拷贝原型资产），而由**专用事务落盘入口 `commitVerifiedPrototypes()`** 完成：**严格模式下先重算并校验 hash，再原子提交**；**merge-executor 绝不触碰原型资产**。
- `proposal.md` 保持 markdown 结构不变，避免打断 CLI / runlogos 对 proposal 的解析。

## MODIFIED — 2.26.2 UI/UX 变更声明段（proposal.md 内机器可读声明）

- `openlogos change` 为已 `launched` 的 **GUI 项目**生成的 `proposal.md` 模板注入一节「UI/UX 变更声明」，机器可读地声明本次动没动界面 + 原型页清单：
  - `ui_impact`：布尔，声明本次是否触及界面。它是「本次动没动界面」的**权威意图源（单一事实源）**。
  - `design_system_mode`：枚举 `generated | fallback`，机器可读地声明原型出自 ui-ux-pro-max 设计系统（`generated`）还是通用风格降级兜底（`fallback`），见 2.26.10 与 2.26.7 的对账口径。
  - **声明页清单（结构化记录，非「页面名 → 文件」的自由文本）**：一个数组，每一条为一个页面记录，字段：
    - `id`：清单内**唯一**标识（用于稳定引用该页）。
    - `prototype`：预期原型文件的 **basename**，形如 `<模块>-NN-<slug>.html`——`<模块>` 必须是 `logos/logos-project.yaml` 中已登记的模块 id（不限于提案所属模块；读不到模块清单时只接受 `core`，见 §2.119.7）、**仅允许 basename**（禁止 `..`、禁止任何子目录分隔符）、扩展名**必须为 `.html`**、在全清单内**唯一**。
    - `description`：该页 / 屏幕的用途描述（人读）。
  - **对账按精确 basename 集合比较**：以「声明清单的 `prototype` basename 集合」对比「`2-page-design/` 下实际原型文件的 basename 集合」，**重复、额外、缺失任一情况均判失败**。
  - `PLAN_APPROVED` 的 `pages` 与 `hashes` **复用同一 basename 作为键**（`hashes` 的键即各页 `prototype` basename），三方对账全程以该 basename 键对齐。
- **仅 GUI 项目注入该段**；非 GUI 项目（`product_type` 非 GUI 类）不注入，特性不启用。
- 该声明段是下游 `flow-derive` / guard / 面板 / checker 的**唯一意图事实源**：不引入第二处判定，避免 `ui_impact` 与文件存在性各说各话。
- **缺段 = 安全默认 `ui_impact:false` + lint 警告（口径合流，fix-ui-declaration-source-skew-and-missing-degate）**：消费侧 `parseUiUxDeclaration` 对缺段本就定义「安全默认 `ui_impact:false`」；change-lint L7 对 GUI 项目缺段报**警告**（`ui_declaration_missing`，不进入 merge 准入违规集合）并按同一安全默认派生 `ui_impact:false`（语义细则见 §2.83）。产出侧规则不变：GUI 项目的 producer **严禁删除**脚手架生成的声明段（`skills/change-writer/SKILL.md` §Step 6 补充二 ①）；声明段**在场但**损坏或 `ui_impact` 非布尔仍 fail-closed 违规。

## ADDED — 2.119 准入检查对合法 delta 的受理修正（fix-change-lint-delta-false-rejects）

> 来源变更：fix-change-lint-delta-false-rejects（Team 需求池 openlogos #19、#18；决策 C01～C07）。需求见 `core-01-requirements.md`「change-lint 合法 delta 误拒修复需求（fix-change-lint-delta-false-rejects）」。本节修正三处把合法 delta 拒在合并之前的判据。三处都只是把写死的判据换成按内容或按项目事实判断：错误码、输出字段、命令与参数都不变；以前通过的 delta 结论不变。

`change-lint`、`merge` 与 baseline 应用共用同一个整文件校验入口 `validateAndStripNonMarkdownDelta`，本节 2.119.1～2.119.6 的规则在三处同时生效，不存在「lint 通过、merge 拒绝」。

### 2.119.1 api 类别 JSON 的分流

canonical target 在 `logos/resources/api/` 下、后缀为 `.json` 的整文件 delta，按下表决定校验方式：

| 情形 | 校验 |
|---|---|
| 替换内容的根是对象，且有 `openapi` 字段 | 按 OpenAPI 校验，与 0.16.37 相同（版本号须为 3.0.x 或 3.1.x，官方 schema、operationId、本地引用、鉴权 / 兼容 / 错误语义） |
| 其余（根对象没有 `openapi` 字段，或根不是对象） | 普通 JSON：只做重复键预检与严格 JSON 语法两层 |

普通 JSON 的两层：

1. **重复键预检**：YAML 1.2 duplicate-aware 解析（`JSON.parse` 接受重复键且后者覆盖前者，所以必须前置这一道），任意层级的重复键都拒绝，包括数组元素内的对象。
2. **严格 JSON 语法**：`JSON.parse` 成功。

根不限类型：对象、数组、字符串、数字、布尔、`null` 都受理。数组是追溯表的自然表示；布尔值本身是合法的 JSON Schema（把 `{}` 改成 `false` 表示拒绝所有值）。通过后返回剥离控制行之后的**原始字节**，不重排、不重新序列化。

**不按字段推断 OpenAPI 身份**：不因出现 `paths`、`info`、`components` 等字段而把一份 JSON 当成 OpenAPI。普通追溯表完全可能有这些字段。

**一条防绕过规则**：整文件替换（MODIFY）时读取目标原文（取值见 §2.119.4「目标原文的取值」：本提案第一次触及该目标之前的内容）；它能解析为根对象且有 `openapi` 字段的，替换内容也必须是声明了 `openapi` 的根对象，否则以 `non_markdown_delta_invalid` 拒绝，判词为「目标原本是 OpenAPI 文档，替换内容必须保留 openapi 声明」。目标原文读不到或解析不了时不适用这一条（新建文件同样不适用）。

**不变的部分**：

- `.yaml` / `.yml` 目标一律按 OpenAPI 校验。
- 编排 JSON（`logos/resources/scenario/**`）与受控根 JSON Schema（`spec/schema/*.json`）仍要求根为对象，校验层级不变。
- 首行控制标记、路径一致、payload 形态（非空、无残留标记、无模板骨架）三层对所有情形照常执行。

实现上把「重复键预检 + 严格语法」抽成不限根类型的一层；OpenAPI、编排 JSON 与受控根 JSON Schema 在它之上各自加「根须为对象」，普通 JSON 直接采用它的结果。

### 2.119.2 SQL delta 按可执行语句分两种

`logos/resources/database/**` 下 `.sql` 的整文件 delta，先识别可执行语句，再分两种：

| 种类 | 判定 | 结构层要求 |
|---|---|---|
| 建表 delta | 可执行语句中有 `CREATE TABLE` | 五项全部照旧：建表、主键、约束、索引、迁移与回滚语义（§2.52.2） |
| 增量迁移 delta | 可执行语句中没有 `CREATE TABLE` | 至少一条 `ALTER TABLE` 或 `CREATE [UNIQUE] INDEX` 语句；迁移与回滚语义一项照旧。不要求建表、主键、约束与索引 |

两类语句都没有的 delta 仍被拒绝，判词为「缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句」。

「迁移与回滚语义」一项仍对原文判断，说明可以写在注释里。主键、约束、索引三项对建表 delta 的判断口径不变。

### 2.119.3 可执行语句的识别

判定只看可执行语句：注释与字符串里出现 `CREATE TABLE` 等字样不影响判定。注释与字符串按项目方言识别——方言即 §2.52 已用的 `logos-project.yaml` 的 `tech_stack.database`。

| 方言 | 当作注释剔除 | 不参与识别的字符串与标识符 |
|---|---|---|
| 三种方言共有 | `--` 到行尾；`/* … */` 块注释 | 单引号字符串 |
| SQLite | 同上 | 另有双引号、反引号与方括号标识符 |
| PostgreSQL | 块注释可嵌套 | 另有双引号标识符、美元引号字符串（`$tag$ … $tag$`） |
| MySQL | 另有 `#` 到行尾 | 另有双引号字符串、反引号标识符 |

**MySQL 可执行注释**里的语句分两种参与分流：

- **无条件**：无版本号的 `/*! … */`，其中的 SQL 任何版本都执行，按普通语句参与识别。
- **版本条件**：带版本号的 `/*!NNNNN … */`，其中的 SQL 只在服务器版本不低于 NNNNN 时执行。是否参与取决于项目声明的目标版本：
  - `tech_stack.database` 为对象且写有 `version`（如 `8.0`、`8.0.36`）时按它比较。达到门槛的按普通语句参与识别；低于门槛的当作注释剔除。只写主次版本号的，按该次版本的第 0 个修订比较。
  - 没有声明版本（只有方言名）时，不断言这些语句会执行，也不断言不会执行：分流只依据无条件语句；版本条件内的语句不计入建表判定，也不能充当增量迁移所需的迁移语句。`warnings` 中留一条痕（`reason` 为 `version-conditional-statements`，§2.52.4），列出这些取决于版本的语句，提示声明 `tech_stack.database.version` 或改为无条件语句。
- MariaDB 专用的 `/*M! … */` 只在 MariaDB 上执行，而项目方言不区分 MySQL 与 MariaDB，一律按「没有声明版本的版本条件语句」处理。

因此没有声明版本时，唯一的迁移语句若只出现在版本条件注释内，按「没有可确认执行的迁移语句」拒绝。判断只比较版本号文本，不连接数据库。

`tech_stack.database.version` 是本节新增的读取点，可选；不写时按「没有声明」处理，现有项目不受影响。版本写了却无法解析为数字版本号的，同样按「没有声明」处理并在留痕中说明。

### 2.119.4 增量迁移不能整份替换建表文件

整文件协议把控制行之后的字节写成目标文件的全部内容，所以增量迁移的受理还要看目标：

| 模式 | 目标现有内容 | 增量迁移 delta |
|---|---|---|
| 新建（CREATE） | 不存在 | 受理 |
| 整份替换（MODIFY） | 可执行语句中有 `CREATE TABLE` | 以 `non_markdown_delta_invalid` 拒绝，判词为「目标是建表文件，替换内容必须是完整后态；增量迁移请新建独立的迁移文件」 |
| 整份替换（MODIFY） | 有 `CREATE TABLE`，但只出现在是否执行无法确认的版本条件注释里 | 按建表文件处理，同上拒绝 |
| 整份替换（MODIFY） | 确认没有会执行的 `CREATE TABLE`（本身是迁移文件） | 受理：可以整份修订为另一份增量迁移 |
| 整份替换（MODIFY） | 调用方按「目标原文的取值」应当给出原文却没有给出（调用缺陷，或目标文件在判断模式之后被移走） | 按建表文件处理，拒绝 |

建表 delta 的受理不看目标，与现在相同。

**两次判断的方向不同**。同一套识别规则（§2.119.3）用在两处，遇到「是否执行无法确认」的版本条件语句时取相反的保守方向：

| 判断 | 无法确认的版本条件语句 | 理由 |
|---|---|---|
| 替换内容（新迁移）里有没有可确认执行的迁移语句 | 不算数 | 不能把可能不执行的语句当作已满足要求 |
| 目标原文是不是建表文件 | 其中的 `CREATE TABLE` 算数，目标按建表文件保护 | 目标版本上它可能正是唯一的建表定义，被整份覆盖后无法恢复 |

「无法确认」指 MySQL 项目没有声明 `tech_stack.database.version`（或版本无法解析）时的 `/*!NNNNN … */`，以及任何情况下的 `/*M! … */`。声明了版本时两处都按版本判断：达到门槛的条件建表语句算数，低于门槛的不算。例如只登记了 MySQL 方言的项目，现有 `schema.sql` 用 `/*!80400 CREATE TABLE devices (id INT PRIMARY KEY) */;` 建表：用一条 `ALTER TABLE` 整份替换它会被拒绝，原文件字节不变；把同一条 `ALTER TABLE` 作为新的迁移文件提交则受理。

**目标原文的取值**。「目标原文」指本提案第一次触及该目标之前的内容。取值**按目标逐个判断**，看合并基线里有没有这条路径的记录，不按「提案是否合并过」一刀切：

| 该目标在合并基线中的记录 | 模式 | 目标原文 |
|---|---|---|
| 没有记录——提案从未合并过，或提案合并过但这次修正才第一次触及这条路径 | 按磁盘判断：目标存在为 MODIFY，不存在为 CREATE | MODIFY 时为磁盘上此刻的目标文件；CREATE 时没有原文 |
| 有记录，首次模式为 MODIFY | MODIFY | 基线为它保存的首次合并之前的字节（读取时照常核验） |
| 有记录，首次模式为 CREATE | CREATE | 没有原文，按新建处理 |
| 有记录，首次模式为 MODIFY，但保存的字节读不出或核验不过 | — | 无法确定。**不回读磁盘**（磁盘上是上次合并写入的内容）：`merge` 照既有处理以 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝；`change-lint` 照既有处理对该目标跳过依赖目标原文的两项判断（原本声明 `openapi`、原本是建表文件），其余检查照常 |

这是合并基线既有的按目标取前态的机制（`cli/src/lib/merge-baseline.ts` 的前态读取与 `cli/src/lib/merge-amend.ts` 的修正计划），本节直接复用，不另立规则、不新增快照。「没有记录」一行覆盖了修正时才第一次触及的路径：首次合并只改了 API 追溯表，修正时才提交对已有迁移文件的整份修订——原文取磁盘上的迁移文件，按 2.119.4 的表受理；修正时才提交对已有 OpenAPI 文件的替换——原文取磁盘上的 OpenAPI 文件，删掉声明仍被拒绝。

这样「直接提交最终 delta」与「先合并、再修正为同一份最终 delta」得到相同的结论与相同的最终字节：目标原是普通 JSON `{}`，首次合并把它改成 OpenAPI 文档，随后修正为布尔 schema `false`——修正按原文 `{}` 判断，受理；首次合并之前就是 OpenAPI 文档或建表文件的目标，修正时仍受保护。校验入口由调用方传入模式与目标原文，自己不再判断该读磁盘还是读基线；`change-lint` 与 `merge`（首次合并与修正）、baseline 应用都按上表取值。

目标原文只读文本，不执行历史 DDL。

### 2.119.5 SQLite 上的增量迁移

SQLite 的方言层是在空的内存库里执行 delta，并要求执行后至少有一张用户表和一个索引（§2.52.3）。增量迁移依赖已有的表，在空库里必然失败，所以：

- 增量迁移 delta 在 SQLite 上**不做隔离执行**，结构层通过后按 §2.52.4 的降级通道留痕：`reason` 为 `incremental-migration`（§2.52.4），`tier` 为 `structure`，`detail` 写明「增量迁移依赖已有表，未执行 sqlite 隔离执行预检」。留痕进 `warnings`，不进 `violations`（§2.52.7）。
- **公开输出不变**：`reason`、`tier` 是校验入口返回的内部字段。`change-lint --format json` 的 `warnings[]` 每项仍恰含 `code`、`message`、`fix_hint` 三个字段（`spec/cli-json-output.md`「change-lint warnings[]」），不新增字段；两种新原因沿用既有的 `code: sql_dialect_precheck_skipped`，原因从 `message` 读出——`message` 的格式不变：`<delta 路径>：<detail>（缺失：<missing>；已执行层级：<tier>）`，缺失项为空时写「无」。`fix_hint` 按原因给出：`incremental-migration` 为「增量迁移依赖已有的表，无法在空库中执行；结构检查已全部通过，本条不阻断交付」；`version-conditional-statements` 为「在 logos-project.yaml 的 tech_stack.database 声明 version，或把这些语句改为无条件语句；本条不阻断交付」。同一份 delta 命中多种原因时各有一条。
- 建表 delta 的隔离执行与「至少一张表、一个索引」的要求不变。
- PostgreSQL 的语法解析对两种 delta 都照常执行（解析不依赖表是否存在）；MySQL 照常按「适配器未实现」降级。

不采用「先载入已合并的全部 DDL 再执行」：已合并的 SQL 文件之间的顺序与可重复执行性没有约定，执行它们会把别的文件的问题算到本提案头上。

### 2.119.6 判词

错误码不变，仍为 `non_markdown_delta_invalid`。本节新增或改动的判词：

| 情形 | 判词 |
|---|---|
| 目标原本声明 `openapi`，替换内容没有 | 目标原本是 OpenAPI 文档，替换内容必须保留 openapi 声明 |
| 普通 JSON 有重复键或语法错误 | JSON 不合法：<解析器给出的位置与原因> |
| 既无建表语句也无迁移语句 | 缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句 |
| 没有声明版本，迁移语句只在版本条件注释内 | 没有可确认执行的迁移语句：迁移语句只出现在取决于服务器版本的注释内 |
| 用增量迁移整份替换建表文件 | 目标是建表文件，替换内容必须是完整后态；增量迁移请新建独立的迁移文件 |

建表 delta 的「缺主键」「缺约束」「缺索引」「缺迁移/回滚语义」与 OpenAPI 的各条判词不变。

### 2.119.7 页面原型文件名按已登记模块校验

原型 basename 的格式由 `core-NN-<slug>.html` 改为 `<模块>-NN-<slug>.html`：

- `<模块>` 必须是 `logos/logos-project.yaml` 中已登记的模块 id。提案所属模块不再是唯一合法前缀，所以归属 `core` 的提案可以声明并产出 `mobile-01-app-prototype.html`。
- 模块清单取全部已登记模块，不区分模块的 `product_type` 与生命周期；更新哪个模块的原型由提案的「UI/UX 变更声明」负责。
- 判定函数拿不到模块清单（文件缺失、解析失败或没有登记任何模块）时只接受 `core` 前缀，与 0.16.37 相同。这是判定函数一层的兜底。完整的 `openlogos change-lint` 在 `logos-project.yaml` 无法解析时到不了这一步：它先要从同一份文件解析提案归属模块，失败即以操作错误 `module_unresolved` 退出（exit 1，既有行为，不变），不完成检查。
- 其余规则不变：仅 basename，禁止路径分隔符与 `..`；`NN` 为数字；slug 只含小写字母、数字与连字符；扩展名 `.html`；清单内唯一；声明清单的 basename 集合与页面目录产出文件的 basename 集合必须一致。

规则在以下环节同时生效，取自同一个判定函数：

| 环节 | 位置 |
|---|---|
| 声明检查 | `change-lint` L7 |
| 原型对账 | `check-ui-prototype`（`prototype_basename_invalid`、`prototype_extra`、`prototype_missing`） |
| 批准记录 | `PLAN_APPROVED` 的 `pages` 与 `hashes` 键、`verify-ui-provenance` |
| 落盘 | `commitVerifiedPrototypes()`：按 basename 落入 `logos/resources/prd/2-product-design/2-page-design/` |

`prototype_basename_invalid` 的提示由「期望 core-NN-<slug>.html」改为列出可用前缀，例如「期望 <模块>-NN-<slug>.html，可用模块前缀：core、mobile」。错误码不变。guard 的 plan 阶段写入白名单（`deltas/prd/2-product-design/2-page-design/*.html`）本就不限前缀，不改。

其他文档中写作 `core-NN-<slug>.html` 的示例，指提案所属模块为 `core` 时的常见写法；规则以本小节为准。

### 2.119.8 技能同步

产出与合并这两类 delta 的技能引用本节，不各写一份规则：

| 技能 | 修订 |
|---|---|
| `skills/api-designer/SKILL.md` | `.json` 目标按是否声明 `openapi` 分流；未声明的不要求完整 OpenAPI；已有 OpenAPI 文件的替换内容必须保留声明 |
| `skills/db-designer/SKILL.md` | 独立迁移文件可以新建或整份修订，只需迁移语句与迁移回滚说明；修改已有建表文件须保留完整后态；SQLite 上增量迁移不在空库执行 |
| `skills/merge-executor/SKILL.md` | 整文件协议的类别校验：api JSON 与 database SQL 按本节分流 |
| `skills/change-writer/SKILL.md` | 原型 basename 写法；两类 delta 的写法 |

### 2.119.9 兼容性与已知限制

- **只放宽、不收紧**：0.16.37 下通过的 delta 在本版结论相同；本版新受理的是 2.119.1、2.119.2、2.119.7 所列的三类。唯一新增的拒绝是 2.119.4 的「用增量迁移整份替换建表文件」——这种 delta 在 0.16.37 下本来就因缺建表而被拒，结论未变，只是判词更具体。
- **SQLite 增量迁移只有结构层保证**：不执行，所以发现不了「引用了不存在的列」这类问题。留痕里写明这一点。
- **MySQL 没有声明版本时偏严**：只写在版本条件注释里的迁移语句不算数。需要它算数就声明 `tech_stack.database.version`。
- **回退到 0.16.37**：三类 delta 重新被拒；已经合并落盘的文件不受影响。
- **不涉及**：api 目录下的 YAML；非 OpenAPI JSON 的内容 schema；原型文件的子目录与其他扩展名。

### 2.119.10 实现映射与追溯

| 规则 | 位置 |
|---|---|
| 2.119.1 | `cli/src/lib/non-markdown-delta.ts`：不限根类型的 JSON 解析层、api JSON 分流、按调用方传入的目标原文判断 |
| 2.119.4「目标原文的取值」 | 调用方传入目标原文：`cli/src/lib/change-lint.ts`（L4，已按合并基线恢复首次模式）、`cli/src/lib/merge-direct.ts` 与 `cli/src/lib/merge-amend.ts`（修正路径已按首次合并前的字节重算目标）、`cli/src/lib/baseline-apply.ts` |
| 2.119.5 的公开输出 | `cli/src/lib/change-lint.ts`：降级记录到 `warnings[]` 的投影（`fix_hint` 按原因） |
| 2.119.2～2.119.5 | 同文件：可执行语句识别（按方言）、`validateSqlStructure`、`validateSql` 的 SQLite 分支；`resolveProjectDatabaseDialect` 旁新增版本读取 |
| 2.119.7 | `cli/src/lib/ui-first.ts` 的 `isValidPrototypeBasename`；调用方 `cli/src/commands/check-ui-prototype.ts`、`cli/src/lib/ui-provenance.ts`、`cli/src/lib/change-lint.ts` |

- 需求：AC-LINT-DELTA-01～AC-LINT-DELTA-16。
- 场景：`core-S39-baseline-on-touch.md`「S39 api JSON 与 SQL delta 的内容校验分流（fix-change-lint-delta-false-rejects）」、`core-S35-change-lint.md`「S35 合法 delta 的受理修正（fix-change-lint-delta-false-rejects）」、`core-S09-change-lifecycle.md`「S09 页面原型文件名按已登记模块校验（fix-change-lint-delta-false-rejects）」。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.38 本机测试环境发布（fix-change-lint-delta-false-rejects）」。
