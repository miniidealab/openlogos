# 变更提案：fix-change-lint-delta-false-rejects
> 来源需求：openlogos #19 v0；openlogos #18 v0

> module: core | created: 2026-12-03

## 变更原因
来源：Team 需求 openlogos #19、#18（均为 Bug，发现于 markdown6 提案 device-login-limit，openlogos CLI 0.16.36；0.16.37 未改动相关代码）。三类合法 delta 被 `openlogos change-lint` 判为违规，提案内没有合规写法，合并被卡住。

**问题一（#19）：`deltas/api/*.json` 一律按 OpenAPI 校验。**
- 现象：对 `logos/resources/api/` 下已有的非 OpenAPI JSON（例如本机命令的 JSON Schema、追溯表）写整文件替换 delta，`change-lint` 报 `non_markdown_delta_invalid`：「openapi 必须是受支持的 3.0.x 或 3.1.x」，exit 2。
- 位置：`cli/src/lib/non-markdown-delta.ts` 的 `validateAndStripNonMarkdownDelta`——只要 canonical target 在 `logos/resources/api/` 下且后缀为 `.yaml` / `.yml` / `.json`，就调用 `validateOpenApi`。
- 后果：这类文件一旦要改就过不了检查，只能放弃更新。

**问题二（#19）：`deltas/database/*.sql` 强制要求建表。**
- 现象：只含 `ALTER TABLE … ADD COLUMN …` 与 `CREATE INDEX …` 的迁移 delta，报「缺 CREATE TABLE」；补上建表后又依次要求主键、约束、索引。
- 位置：同文件的 `validateSqlStructure`，五项关键字检查对所有 SQL delta 一律生效。SQLite 项目另有一层：`validateSqliteByExecution` 在空的内存库里执行 payload，并要求执行后至少有一张用户表和一个索引——只改已有表的迁移在空库里必然失败。
- 后果：给已有表加列、加约束、加索引是最常见的增量变更，现在只能加一张用不到的表来凑。

**问题三（#18）：跨模块提案无法更新其他模块已有的页面原型。**
- 现象：归属 `core` 模块的提案同时改了手机端界面，需要更新已有的 `mobile-01-app-prototype.html`。在「UI/UX 变更声明」里声明该文件，报 `prototype_basename_invalid`（期望 `core-NN-<slug>.html`）；不声明但放进 `deltas/prd/2-product-design/2-page-design/`，报 `prototype_extra`。两条规则互斥。
- 位置：`cli/src/lib/ui-first.ts` 的 `BASENAME_RE` 写死前缀 `core-`；`check-ui-prototype`、`ui-provenance` 都经 `isValidPrototypeBasename` 使用它。
- 后果：只能放弃更新，手机端原型与规格脱节。而项目的文件命名规范本就是 `<module>-<序号>-<类型>`，`core-` 只是初始项目的默认前缀。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - api 类别的 JSON：复用编排 JSON 校验器底层的两层——重复键预检（YAML 1.2 duplicate-aware parser）与严格 JSON 语法——不新写解析器。但不能直接调用 `validateOrchestrationJson`：它在解析成功后还要求根是对象（`duplicateAwareObject` 的 `asRecord` 判定），数组形式的追溯表会被拒（评审 proposal-r1 F4）。数组与布尔 schema（`false`）同理（评审 proposal-r2 F4）。做法是把「重复键 + 严格语法」抽成不限根类型的一层，非 OpenAPI 分支直接采用它的结果、不再加根类型限制，对象根的要求留给确实需要对象的调用方（OpenAPI、编排 JSON、受控根 JSON Schema），它们的结论不变。
  - SQL：`validateSqlStructure` 的五项与 §2.52 的方言层（SQLite 隔离执行、PostgreSQL 语法解析、MySQL 降级留痕）全部保留；降级留痕通道（§2.52.4 的 `degradation`，进 `warnings`）已存在，SQLite 上无法在空库执行的增量迁移复用它，不新增输出字段。
  - 原型命名：模块清单已有读取入口（`registeredModules` / `moduleIdsOf`，读 `logos/logos-project.yaml`），用它替换写死的 `core`；「声明清单 == 产出文件」的对账、路径穿越检查、`commitVerifiedPrototypes()` 落盘入口都不动。
  - 查过有没有绕过办法：三类问题都没有合规写法（见「变更原因」），所以不能只靠文档说明解决。
- 为什么不能更小：
  - 三处都是同一类问题——准入检查把合法的 delta 拒在合并之前——且都由同一个提案撞出来，合成一个提案一起修；每处改动只是把一个写死的判据换成按内容或按项目事实判断，不新建机制、不新增配置项、不新增错误码。
  - 不能只改 `change-lint`：`merge` 与 baseline 应用共用同一个校验入口，只改一处会出现「lint 过了、merge 又拒」。
- 本提案主动砍掉的：
  - 不整体放松 SQL 结构检查：含建表语句的 delta 仍查主键、约束、索引与迁移回滚语义（C02）；增量迁移不能用来整份替换已有的建表文件（C07）。
  - 不用顶层 `paths` 之类的字段去猜一份 JSON 是不是 OpenAPI：普通追溯表完全可能有 `paths` 字段，猜测会新增误拒（评审 proposal-r1 F2，C01）。
  - 不为 SQLite 增量迁移搭「先载入已合并的全部 DDL 再执行」的基线库：已合并的 SQL 文件之间的顺序与可重复执行性没有约定，贸然执行会把别的文件的问题算到本提案头上；本次按降级留痕处理，另行评估（C03）。
  - 不给 api 目录下的 YAML 开同样的口子：需求只涉及 JSON；YAML 在 api 目录下按约定就是 OpenAPI（C01）。
  - 不为非 OpenAPI JSON 引入 JSON Schema 元校验：文件种类不止 JSON Schema（还有追溯表），强加一种 schema 等于换一种方式误拦。
  - 不放开原型文件的子目录、扩展名与任意前缀：只接受项目已登记模块的前缀。
  - 不顺带做 #14 提到的 `PLAN_APPROVED` 补写 `approved_at`：与本次无关。

## 变更类型
需求级（修正三处准入判据，改变 `change-lint` / `merge` 对合法 delta 的受理结论，并为此新增一组验收条件 AC-LINT-DELTA；涉及需求验收条件、功能规格、场景、方法论规范与技能文档、测试用例、部署方案与 smoke。不涉及本项目的 API / DB，不改技术架构）

## 变更范围
> 与 `tasks.md` 的 `[delta]` 目标一一对应。

- 影响的需求文档：`core-01-requirements.md` 新增「change-lint 合法 delta 误拒修复需求（fix-change-lint-delta-false-rejects）」，验收条件用新前缀 AC-LINT-DELTA。
- 影响的功能规格：`core-01-feature-specs.md`
  - 新增 §2.119「准入检查对合法 delta 的受理修正」（三项规则、兼容性与实现映射）；
  - 修改 §2.52.2（结构层按「建表 delta」与「增量迁移 delta」区分五项的适用）、§2.52.3（方言路由表补增量迁移一行：SQLite 降级留痕）、§2.52.4（留痕原因新增 `incremental-migration` 与 `version-conditional-statements` 两种）；
  - 修改 §2.26.1、§2.26.2（原型 basename 由 `core-NN-<slug>.html` 改为 `<已登记模块>-NN-<slug>.html`）。
- 影响的技术架构：无（不改模块边界与数据流，只改判据取值）。
- 影响的业务场景：
  - `core-S39-baseline-on-touch.md`：「non-Markdown 整文件协议的适用类别与派生结论」的内容校验层级表——api 类别的 JSON 分两种、database 类别的 SQL 分两种；
  - `core-S35-change-lint.md`：L4 对上述两类 delta 的结论，新增异常分支；
  - `core-S09-change-lifecycle.md`：UI/UX 原型对账一节的 basename 规则。
- 影响的 API：无（`core` 模块 `skip_phases` 含 `api`）
- 影响的 DB 表：无（`skip_phases` 含 `database`）
- 影响的编排测试：无（同上，无 API）
- 影响的方法论规范与技能：
  - `skills/change-writer/SKILL.md`：原型 basename 写法（跨模块时用目标模块的前缀）、api 目录下非 OpenAPI JSON 与增量迁移 SQL 的 delta 写法；其余提到 `core-NN-<slug>.html` 的技能与规范在 delta 阶段逐处核对后一并更新。
  - `skills/api-designer/SKILL.md`：MODIFY / CREATE 小节「payload 是完整 OpenAPI」的强制条款改为按是否声明 `openapi` 分流（评审 proposal-r1 F5）；
  - `skills/db-designer/SKILL.md`：MODIFY 小节「整文件最终态、保留未变更结构」与输出小节「CREATE 还需通过表/键/约束/索引完整度」「SQLite 夹具强制真实执行」三处条款，补上独立迁移文件的规则与 SQLite 增量迁移的降级；
  - `skills/merge-executor/SKILL.md`：non-Markdown 整文件章节中 api JSON 第 2 条（根对象必须是 OpenAPI）与 database SQL 第 3、4 条（空库执行、CREATE 完整度）同步修订。
  - 三份技能与 `change-writer` 引用同一套分流规则（功能规格 §2.119），不各写一份。
  - `spec/proposal-ui-ux-first.md`：新增「17. 原型文件名的模块前缀」，写明 basename 规则，并说明本规范与 `spec/flow-spec.md`、`spec/pretooluse-guard.md`、`spec/change-management.md` 中 `core-NN-<slug>.html` 的示例均可替换为已登记的模块 id（delta 阶段逐处核对的结果：这三份规范只在示例里出现该写法，不另出 delta）。
- 影响的测试规格：`core-S39-test-cases.md`、`core-S35-test-cases.md`、`core-S09-test-cases.md` 追加用例（编号在 delta 阶段按各文档现有最大号续编）。
- 影响的部署方案与 smoke：`core-01-deployment-plan.md` 新增「OpenLogos 0.16.38 本机测试环境发布（fix-change-lint-delta-false-rejects）」；`core-smoke-test-cases.md` 追加安装态 smoke。
- 影响的代码：
  - `cli/src/lib/non-markdown-delta.ts`：api 类别 JSON 的分流（含不限根类型的重复键 + 严格语法一层）；SQL 按可执行语句（按项目方言剔除注释与字符串；MySQL 版本条件注释按 `tech_stack.database.version` 判断，未声明时不计入并留痕）区分建表与增量迁移；整份替换时读取目标原文判断「原本声明 `openapi`」「原本是建表文件」；SQLite 增量迁移降级；
  - `cli/src/lib/ui-first.ts`、`cli/src/commands/check-ui-prototype.ts`、`cli/src/lib/ui-provenance.ts`、`cli/src/lib/change-lint.ts`：原型 basename 按已登记模块校验，提示文字随之修改；
  - `cli/src/i18n.ts` 中相关提示（如有）；升版 0.16.38、CHANGELOG、安装态 smoke runner。

## 部署影响
- 是否需要部署：是
- 部署原因：`change-lint` 与 `merge` 是 CLI 产品代码，只有装进本机全局 CLI，被卡住的 markdown6 提案（以及其他用全局 CLI 推进的项目）才能用上；登记表配置了 `proposal_default_env: test`。升版到 0.16.38 以区分新旧安装态
- 影响环境：`test`（登记表 `proposal_default_env`，本机 npm 全局安装态）；不 npm publish、不打 tag、不 push
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」：脚本失败时自动回装回滚制品；成功落账后 `openlogos deploy --env test --rollback` 回到 test 当前版本。规划时观测到 test 的 `current_ref` 为 `e81507aa`，即 0.16.37；该版本的同一提案部署过两次，执行回退前以 `openlogos env show test` 的 `previous_ref` 为准）
- 是否需要 smoke：是（安装态 smoke 在一次性项目中用全局 CLI 证明：
  - api 目录下非 OpenAPI JSON（对象根与数组根各一份，其中一份含 `paths` 字段）的整文件替换 delta、作为新文件的加列加索引 SQL 迁移 delta（注释里写有 CREATE TABLE 字样）、其他已登记模块前缀的原型文件，`change-lint` 不再报违规，`merge` 结论一致且原建表文件字节不变；
  - 对照：声明了 `openapi` 字段却不合规的 JSON、把已有 OpenAPI 文件替换成不声明 `openapi` 的 JSON、含建表语句却缺主键的 SQL、用同一份加列脚本整份替换已有建表文件、未登记前缀的原型文件，仍被拒绝；
  - 安装态版本与制品身份为 0.16.38）

## UI/UX 变更声明

```yaml
ui_impact: false            # 本次是否触及界面（GUI 项目才有意义）
design_system_mode: generated   # generated | fallback（fallback 时须填 design_system_fallback_reason）
design_system_fallback_reason: ""
pages: []                   # 每项 {id, prototype: core-NN-<slug>.html, description}
```

## 决策澄清

```yaml
schema: openlogos/clarification@1
mode: adaptive
status: complete
impacts:
  data:
    status: none
    reason: 不改任何持久化数据与文件格式；只改 delta 准入检查的结论
  compatibility:
    status: required
    reason: 三处都是放宽受理范围——以前被拒的 delta 现在通过；以前通过的 delta 结论不变。放宽的边界需要确认（C01～C04），其中 SQLite 增量迁移从「必然失败」变为「结构检查通过、执行预检降级留痕」
  security_privacy:
    status: none
    reason: 原型 basename 仍禁止路径分隔符与 `..`，只放开已登记模块的前缀；不新增写入路径，不改 guard
  public_release:
    status: none
    reason: 只部署到本机 test 环境，不 npm publish、不打 tag
  external_commitment:
    status: none
    reason: 不改命令、参数与 JSON 输出字段；不新增错误码
decisions:
  - id: C01
    category: product
    source: user
    question: api 目录下的 JSON 何时按 OpenAPI 校验
    choice: "只在根对象声明了 openapi 字段时按 OpenAPI 校验；没有该字段的 JSON 只查重复键与严格 JSON 语法，根不限类型——对象、数组与标量（如布尔 JSON Schema 的 true / false）都受理，通过后返回原始字节。一条防绕过：整文件替换时目标文件现有内容声明了 openapi 字段的，替换内容也必须声明。不按 paths 等字段推断 OpenAPI 身份。YAML / YML 不变，仍一律按 OpenAPI 校验"
    reason: "需求 #19 的期望原文：「api 类别下的 JSON 只在声明了 openapi 字段时按 OpenAPI 校验，其余只查 JSON 语法与重复键」；用户 2026-12-03 确认立案。防绕过一条为 change-writer 补充，避免把已有 OpenAPI 文件的 openapi 字段删掉就能逃过校验。评审 proposal-r1 F2：原方案另有「有顶层 paths 却不声明 openapi 的拒绝」，会误拒含 paths 字段的普通追溯表，已删除；F4（r1、r2）：数组是追溯表的自然表示，布尔值是合法的 JSON Schema（如把 {} 改为 false 以拒绝所有值），根不限类型"
    scope: "功能规格 §2.119、S39 内容校验层级表；cli/src/lib/non-markdown-delta.ts"
    rejected: "按文件名白名单区分——项目里的文件名不可预知；对非 OpenAPI JSON 套 JSON Schema 元校验——文件种类不止一种，会换一种方式误拦；按顶层 paths 推断 OpenAPI 身份——普通追溯表也可能有 paths 字段；直接调用编排 JSON 校验器——它要求根是对象"
  - id: C02
    category: product
    source: user
    question: SQL delta 的结构检查放宽到什么程度
    choice: "按可执行 SQL 语句分两种（先按项目已确定的方言剔除注释与字符串字面量，再识别语句；方言即 §2.52 已用的 tech_stack.database）。含 CREATE TABLE 语句的为建表 delta：五项检查全部照旧。不含 CREATE TABLE 语句的为增量迁移 delta：必须至少含一条 ALTER TABLE 或 CREATE [UNIQUE] INDEX 语句，并保留「迁移 / 回滚语义」一项（这一项照旧可以写在注释里）；不要求建表、主键、约束与索引。两类语句都不含的仍拒绝。增量迁移 delta 的受理另受 C07 限制"
    reason: "分析需求池时向用户提出两种范围并说明倾向「建表时仍查主键与索引、只加列时不查」，用户 2026-12-03 回复「好的,立案吧」；校验不整体放松"
    scope: "功能规格 §2.52.2、§2.119；validateSqlStructure"
    rejected: "只要含 ALTER TABLE 就整体放行——建表又顺手改表的 delta 会漏掉主键检查；完全取消结构检查——超出需求；对全文做关键字匹配——注释里出现 CREATE TABLE 两个词就会把合法的加列迁移送进建表检查（评审 proposal-r1 F3）；不分方言地剔除注释——MySQL 的 # 行注释会漏剔，/*! … */ 里会被执行的语句会被误删（评审 proposal-r2 F3）；把带版本号的 /*!NNNNN … */ 一律当作会执行——低于门槛的服务器并不执行其中的语句，会把合法加列迁移判成建表，或把实际不执行的迁移当成已满足（评审 proposal-r3 F3）"
  - id: C07
    category: compatibility
    source: default
    question: 增量迁移 delta 能不能整份替换已有的 SQL 文件
    choice: "分目标判断。新建文件（CREATE）：可以是增量迁移。整份替换（MODIFY）：目标文件现有内容含 CREATE TABLE 语句的，替换内容必须仍是建表 delta（完整后态、五项照旧），增量迁移片段以 non_markdown_delta_invalid 拒绝，提示改为新建独立的迁移文件；目标文件现有内容本身是增量迁移（不含 CREATE TABLE 语句）的，可以整份修订为另一份增量迁移。读不到目标原文时按建表文件处理（偏严）。判断只读目标文件的文本，不执行历史 DDL"
    reason: "评审 proposal-r1 F1：整文件协议把控制行之后的字节写成目标文件的全部内容，若允许用一条 ALTER TABLE 整份替换 schema.sql，原建表语句会从正式规格消失；db-designer 既有契约要求 MODIFY 保留未变更结构、交付整文件最终态"
    scope: "功能规格 §2.52.2、§2.119、S39；validateAndStripNonMarkdownDelta（已有 mode 与项目根参数，可读目标原文）"
    rejected: "不区分目标——会放行覆盖建表文件的迁移片段；禁止一切对迁移文件的 MODIFY——写错的迁移文件无法订正"
  - id: C03
    category: compatibility
    source: default
    question: SQLite 项目的增量迁移 delta 怎么过隔离执行预检（空库里没有被修改的表）
    choice: "增量迁移 delta 在 SQLite 上不做隔离执行，结构检查通过后按既有降级通道留痕（进 warnings，写明「增量迁移依赖已有表，未执行 sqlite 隔离执行预检」），层级自述为 structure；建表 delta 的隔离执行与「至少一张表、一个索引」的要求不变。PostgreSQL 的语法解析对两种 delta 都照常执行；MySQL 照常降级"
    reason: "空库执行 ALTER TABLE 必然失败，不处理的话 SQLite 项目仍然过不了；降级留痕是 §2.52 已有的处理方式，不新增机制"
    scope: "功能规格 §2.52.3、§2.119；validateSql / validateSqliteByExecution"
    rejected: "先载入已合并的全部 DDL 再执行——已合并文件之间的顺序与可重复执行性没有约定，会把别的文件的问题算到本提案头上；另行评估"
  - id: C04
    category: product
    source: user
    question: 原型文件名接受哪些前缀
    choice: "接受 <模块>-NN-<slug>.html，其中模块必须是 logos/logos-project.yaml 中已登记的模块 id；提案所属模块不再是唯一合法前缀。读不到模块清单时只接受 core（与现状相同）。其余规则不变：仅 basename、禁止路径分隔符与 ..、扩展名 .html、清单内唯一、声明清单与产出文件一致"
    reason: "需求 #18 的建议原文：「原型命名按项目已有模块前缀（logos-project.yaml 的模块列表）校验，而不是只认提案所属模块」；用户 2026-12-03 确认立案"
    scope: "功能规格 §2.26、§2.119、S09；cli/src/lib/ui-first.ts 及其三个调用方"
    rejected: "接受任意前缀——拼错的模块名会被当成新文件落盘；只在声明里放开、落盘仍限 core——两处规则会再次互斥"
  - id: C05
    category: deployment
    source: policy
    question: 本提案是否部署、部署到哪个环境、怎么部署、怎么回滚、以什么为 smoke 证据
    choice: "部署到 test（登记表 proposal_default_env）；部署方式为登记表 test.deploy（mode script，scripts/deploy-local.mjs），提案通道执行 openlogos deploy --env test；升版 0.16.38；回滚按已合并部署方案「本机测试环境脚本部署」，显式回退目标以执行时 env show test 的 previous_ref 为准；smoke 证据为安装态 smoke 在一次性项目中对三类 delta 的受理与对照拒绝"
    reason: "env list 的 proposal_default_env 为 test；change-lint 与 merge 在全局 CLI 中，被卡住的项目用的是全局 CLI"
    scope: "[deploy] 段、部署方案与 smoke 用例 delta、升版 0.16.38；不含 npm publish / tag"
    rejected: "不部署——被卡住的 markdown6 提案用不上"
  - id: C06
    category: product
    source: user
    question: 本提案的范围边界
    choice: "#19 与 #18 合并为一个提案；#16（jest）、#17（Java）、#14（流程标记入库）不在内"
    reason: "用户 2026-12-03 在需求池分析后回复「好的,立案吧」，分析中的建议即两条合并立案"
    scope: "本提案"
    rejected: "两条分开立案——都由同一个提案撞出、都是准入误拒，分开要多走一轮部署"
unresolved: []
defaults:
  - "建表与增量迁移的判定只看可执行语句，注释与字符串按项目方言识别后剔除，再识别 CREATE TABLE、ALTER TABLE、CREATE [UNIQUE] INDEX。三种方言都剔除 -- 行注释、/* */ 块注释与单引号字符串。MySQL 另外：# 到行尾是注释；双引号字符串与反引号标识符里的内容不参与识别；可执行注释分两种，见下一条。PostgreSQL 另外：块注释可嵌套；美元引号字符串（$tag$ … $tag$）里的内容不参与识别。注释或字符串里出现这些词不影响判定。「迁移 / 回滚语义」一项照旧对原文（含注释）判断。主键、约束、索引三项对建表 delta 的判断口径不变。"
  - "MySQL 可执行注释里的语句分「无条件」与「版本条件」两种参与分流。无版本号的 /*! … */：其中的 SQL 任何版本都执行，按无条件语句参与识别。带版本号的 /*!NNNNN … */：其中的 SQL 只在服务器版本不低于 NNNNN 时执行，是否参与取决于项目声明的目标版本——tech_stack.database 为对象且写有 version（如 8.0、8.0.36）时按它比较：达到门槛的按无条件语句参与识别，低于门槛的当作注释剔除；没有声明版本（只有方言名）时不断言它们会执行，也不断言不会执行：分流只依据无条件语句，版本条件内的语句不计入建表判定、也不能充当增量迁移所需的迁移语句，并在 warnings 中留一条痕，列出这些取决于版本的语句、提示声明 tech_stack.database.version 或改为无条件语句。因此没有声明版本时，唯一的迁移语句若只出现在版本条件注释内，按「没有可确认执行的迁移语句」拒绝。MariaDB 专用的 /*M! … */ 只在 MariaDB 上执行，而项目方言不区分 MySQL 与 MariaDB，一律按「未声明版本的版本条件语句」处理（不计入分流、留痕）。判断只比较版本号文本，不连接数据库。"
  - "非 OpenAPI JSON 通过校验后返回剥离控制行后的原始字节，不重排、不重新序列化（与编排 JSON 同）。根不限类型：直接采用抽出的通用解析结果（重复键预检 + 严格 JSON 语法），对象、数组、标量都受理；任意层级（含数组元素内）的重复键同样拒绝。编排 JSON、OpenAPI 与受控根 JSON Schema 仍要求根为对象，结论不变。"
  - "原型前缀的模块清单取 logos/logos-project.yaml 的全部已登记模块，不区分模块的 product_type 与生命周期：更新哪个模块的原型由提案声明负责。"
  - "三处的错误码与输出字段都不变：仍是 non_markdown_delta_invalid、prototype_basename_invalid，只改触发条件与提示文字（提示里的「期望 core-NN-<slug>.html」改为列出可用前缀）。"
  - "delta 评审 r1 后补充的四条细则（F1、F2、F4、F5）：① 判断目标是不是建表文件时，是否执行无法确认的版本条件建表语句算建表语句（保护目标偏严），与判断新迁移时这类语句不算数的方向相反；② 「目标原文」指本提案第一次触及该目标之前的内容——按目标逐个取：合并基线里没有这条路径的记录时读磁盘（含修正时才第一次触及的路径），有记录时取基线保存的合并前字节，使直接提交最终 delta 与先合并再修正的结论相同；③ 降级留痕的 reason、tier 是校验入口的内部字段，change-lint 的 warnings 仍只有 code、message、fix_hint 三个字段，新原因沿用 sql_dialect_precheck_skipped；④ logos-project.yaml 无法解析时完整的 change-lint 仍先以 module_unresolved 退出，「只接受 core」只是判定函数一层的兜底。"
  - "不改 guard 的 plan 阶段写入白名单（已是 deltas/prd/2-product-design/2-page-design/*.html，不限前缀）。"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed
shared_change: false
scenarios:
  - id: S39
    reason: 整文件 delta 的校验入口 validateAndStripNonMarkdownDelta 改变对 api 类别 JSON 与 database 类别 SQL 的结论，merge 合成与 baseline 应用都经过它
  - id: S35
    reason: change-lint 的 L4 调用同一个校验入口，L7 的原型声明检查调用 isValidPrototypeBasename
  - id: S09
    reason: UI/UX 原型对账（check-ui-prototype）、批准时的 provenance 与 merge 的原型落盘都按 basename 规则判断
```

## 变更概述
修三处「合法 delta 被准入检查拒绝」的问题，都只是把写死的判据换成按内容或按项目事实判断，错误码与输出字段不变。

1. **api 目录下的 JSON**：声明了 `openapi` 字段的按 OpenAPI 校验（不变）；没有声明的只查重复键与 JSON 语法，根不限类型（对象、数组、布尔等都可以）。为防止删掉 `openapi` 字段逃过校验，整文件替换时若目标文件原本声明了 `openapi`，替换内容也必须声明。YAML 不变。
2. **SQL delta**：按可执行语句判断（注释与字符串不算，注释按项目的数据库方言识别）。含建表语句的照旧查五项；不含的视为增量迁移，只要求至少一条 `ALTER TABLE` 或 `CREATE INDEX` 语句，并保留迁移 / 回滚语义。增量迁移可以作为新文件，或用来修订已有的迁移文件，但不能整份替换已有的建表文件。SQLite 项目的增量迁移不在空库里执行，按既有降级通道留痕。
3. **页面原型文件名**：前缀从写死的 `core` 改为项目已登记的任一模块 id，跨模块提案可以更新其他模块的已有原型。

产出与合并这类 delta 的三份技能（api-designer、db-designer、merge-executor）同步修订，与 `change-lint`、`merge` 给出同一结论。

随 0.16.38 部署到本机 test 环境，安装态 smoke 用全局 CLI 证明三类 delta 被受理、对照的不合规 delta 仍被拒绝。
