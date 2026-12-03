## MODIFIED — non-Markdown 整文件协议的适用类别与派生结论

**API / DB / 编排 canonical target 不是 Markdown 章节文档**：其 delta 首行为控制标记、正文即最终字节，由 `validateAndStripNonMarkdownDelta` 做标记校验与剥离后整文件落盘。该协议与闭包规划无关，逐行保留；其在 change-lint 中的挂载点由 L9 迁至 **L4（delta 段标记与脱模板）**。

**适用判据是 canonical target 的语义类别，不是文件后缀、也不是 `deltas/` 一级目录名**。判据取 `classifyCanonicalTargetCategory(targetPath)` 的结果，落在 `api` / `database` / `orchestration` 三者之一即走整文件通道；其余类别**默认**走 Markdown 章节合成，但在「新建 Markdown 文档」这一动作下另有一条**按首行显式封装**的受理路径（见本文档「S39 Markdown 新建文档的整文件协议与显式封装分流」）。后缀不参与判定——`logos/resources/api/*.json` 与 `logos/resources/scenario/*.json` 同为 `.json` 却属不同类别、走不同的内容校验；一级目录名同样不参与——它只是路径映射的输入，映射结论才是判据。

**该类别集合恰有一处定义**：导出常量 `NON_MARKDOWN_CATEGORIES`（归属 `canonical-target.ts`，与 `classifyCanonicalTargetCategory` 同文件，因其值域即该函数的值域子集）。**merge 合成侧的通道选择与 change-lint 准入侧的 L4 判定均从该常量派生**，任一侧复述字面量即为违规。依据 S35「语法唯一、读法具名」不变量 3：只共享最后那次比较、各自决定进入比较的集合，等同于把分裂从判据挪到集合——类别白名单正是「进入比较的集合」。

**编排 JSON 的内容校验层级**（`orchestration` 类别，`logos/resources/scenario/**`）：

| 层 | 判据 | 强度 |
|---|---|---|
| marker | 首行 `## ADDED\|MODIFIED — <canonical target>（新文件，整文件\|整文件替换）`，op 与 mode 一致 | 拒绝 |
| 路径一致 | marker 声明 target 与 canonical target 逐字相等（不漂移） | 拒绝 |
| payload 形态 | 剥离 marker 后非空、无残留控制 marker、无模板/TODO 骨架 | 拒绝 |
| JSON 语法 | 严格 `JSON.parse`，根须为对象 | 拒绝 |
| 重复键 | YAML 1.2 duplicate-aware 预检（`JSON.parse` 接受重复 key，故须前置一道） | 拒绝并点名位置 |

**不套用 OpenAPI 3.x schema、也不套用受控根 JSON Schema**——编排文件不是 OpenAPI 文档，强加 schema 会把一次修复变成一次格式收紧。通过上述五层后返回的即是**剥离 marker 后的原始 payload 字节**，不做任何重排或重新序列化。

**类别集合与校验入口是两件必须同批的事**：`validateAndStripNonMarkdownDelta` 的入口分派按 canonical target 前缀受理，此前只认 `logos/resources/api/**` 的 YAML/YML/JSON、`logos/resources/database/**` 的 `.sql`、受控根 `spec/schema/*.json`，其余一律落拒绝分支。故只把 `orchestration` 加进类别集合而不打通入口受理范围，故障只会从合成阶段的「缺少物质控制段」平移为校验器的类别拒绝，仍然不可合并。**登记该入口的受理范围与 `NON_MARKDOWN_CATEGORIES` 同源**：类别集合里有的类别，入口必须有对应的受理分支与校验层级定义。

**新增 delta 类别时该集合须同批评估**：凡新增一个 canonical target 类别（或把既有类别下的目标改为非 Markdown 形态），必须同批判定它属于整文件通道还是章节合成通道，并同批补齐三处——`NON_MARKDOWN_CATEGORIES` 的成员、校验入口的受理分支、该类别的内容校验层级表。与 S35「新增 delta 类别时免计层级表须同批扩充」同构：**默认落入哪一侧都是错的**，未经评估的沉默默认会在下游以「没有任何合法 delta 形态」的形式爆发。

**Markdown 文档类别的扩展入口在语义类别的补集上**：`.md` 目标能否走整文件通道，判据仍然**先看语义类别**——语义类别落在 `NON_MARKDOWN_CATEGORIES` 内的目标（`logos/resources/api/**`、`logos/resources/database/**`、`logos/resources/scenario/**`）即使后缀是 `.md` 也**不受理**为 Markdown 整文件，仍落各自类别的格式契约或校验入口的拒绝分支。换言之扩展的是该集合的**补集**，不是它本身；三类既有整文件行为逐字不变。这条与上文「后缀不参与判定」并不冲突：后缀不能**替代**类别，只能在类别已经判定为 Markdown 文档之后再作一道附加条件。

**api 类别 JSON 与 database 类别 SQL 的内容校验按内容分流（fix-change-lint-delta-false-rejects）**：同一类别下的目标不都是同一种文件，内容校验层级按替换内容与目标原文决定。

| 类别与后缀 | 情形 | 内容校验 |
|---|---|---|
| api `.json` | 根是对象且有 `openapi` 字段 | OpenAPI 校验（不变） |
| api `.json` | 其余（根不限类型） | 重复键预检 + 严格 JSON 语法；整份替换时目标原本声明 `openapi` 的拒绝 |
| api `.yaml` / `.yml` | 全部 | OpenAPI 校验（不变） |
| database `.sql` | 可执行语句中有 `CREATE TABLE`（建表 delta） | 结构层五项 + 方言层（不变） |
| database `.sql` | 没有（增量迁移 delta） | 至少一条 `ALTER TABLE` 或 `CREATE [UNIQUE] INDEX` 语句 + 迁移回滚语义；整份替换时目标是建表文件或读不到的拒绝；SQLite 不做隔离执行并留痕 |

注释与字符串按项目方言识别后再判定可执行语句。时序、不变量与异常见本文档「S39 api JSON 与 SQL delta 的内容校验分流（fix-change-lint-delta-false-rejects）」，规则权威见功能规格 §2.119。上文编排 JSON 的层级表不变，「根须为对象」只适用于编排 JSON、OpenAPI 与受控根 JSON Schema。

## ADDED — S39 api JSON 与 SQL delta 的内容校验分流（fix-change-lint-delta-false-rejects）

> 来源变更：fix-change-lint-delta-false-rejects（Team 需求池 openlogos #19；决策 C01～C03、C07）。规则权威见功能规格 §2.119.1～§2.119.6；需求 AC-LINT-DELTA-01～12。

### 场景目标

让整文件校验入口对两类合法 delta 给出受理结论：api 目录下不是 OpenAPI 的 JSON，以及只修改已有表的 SQL 增量迁移。校验入口由 `change-lint`、`merge` 与 baseline 应用共用，所以三处结论一致。

### 参与者与前置条件

| 参与者 | 职责 |
|---|---|
| 提案作者（用户或 AI） | 按技能指引写出整文件 delta |
| 校验入口 `validateAndStripNonMarkdownDelta` | 校验首行控制标记、按类别做内容校验、返回剥离控制行后的原始字节 |
| 调用方（`change-lint` L4、`merge` 合成与修正、baseline 应用） | 传入 delta 内容、模式（CREATE / MODIFY）、canonical target、项目根，以及 MODIFY 时的目标原文 |
| 项目文件 | `logos/logos-project.yaml`（方言与可选的版本） |
| 合并基线 | 提案已合并过时，记录各目标的首次模式与首次合并之前的字节 |

前置条件：delta 的首行控制标记、路径一致与 payload 形态三层已通过（既有规则，不变）。

### 主时序

```mermaid
sequenceDiagram
    participant C as 调用方（lint / merge / baseline）
    participant V as 校验入口
    participant P as 项目文件

    C->>C: Step 0: 按目标取模式与目标原文：基线无记录读磁盘；有记录取首次模式与合并前字节
    C->>V: Step 1: delta 内容、模式、canonical target、项目根、目标原文
    V->>V: Step 2: 首行控制标记、路径一致、payload 形态（既有三层）
    alt api 目录下的 .json
        V->>V: Step 3: 不限根类型的解析：重复键预检 + 严格 JSON 语法
        alt 根是对象且有 openapi 字段
            V->>V: Step 4a: 按 OpenAPI 校验（不变）
        else 其余
            opt 模式为 MODIFY
                V->>V: Step 4b: 目标原文是否为声明了 openapi 的根对象
            end
            V->>V: Step 4c: 目标原本声明 openapi 则拒绝，否则受理
        end
    else database 目录下的 .sql
        V->>P: Step 5: 读取方言与可选的版本
        V->>V: Step 6: 按方言剔除注释与字符串，识别可执行语句
        alt 有 CREATE TABLE 语句（建表 delta）
            V->>V: Step 7a: 结构层五项 + 方言层（不变）
        else 没有（增量迁移 delta）
            V->>V: Step 7b: 至少一条 ALTER TABLE 或 CREATE [UNIQUE] INDEX 语句，且有迁移回滚语义
            opt 模式为 MODIFY
                V->>V: Step 7c: 按同一规则识别目标原文是否有建表语句（无法确认是否执行的条件建表语句算有）
            end
            V->>V: Step 7d: 目标是建表文件或没有目标原文则拒绝；否则进入方言层
            V->>V: Step 7e: SQLite 不执行并留痕；PostgreSQL 语法解析；MySQL 降级
        end
    end
    V-->>C: Step 8: 受理（原始字节、层级、留痕）或拒绝（判词）
```

### 步骤说明

0. 模式与目标原文由调用方**按目标逐个**给出，复用合并基线既有的按目标取前态的机制（功能规格 §2.119.4「目标原文的取值」）：
   - 合并基线里没有这条路径的记录（提案从未合并过，或修正时才第一次触及它）：按磁盘判断模式，MODIFY 时原文为磁盘上此刻的目标文件；
   - 有记录、首次模式为 MODIFY：原文为基线保存的首次合并之前的字节，不取上次合并写入的结果；
   - 有记录、首次模式为 CREATE：没有原文，按新建处理；
   - 有记录但保存的字节读不出或核验不过：无法确定，不回读磁盘，按既有处理（EX-39D.17）。
1. 调用方另传入项目根，用于读取方言与版本。入口自己不判断该读磁盘还是读基线。
2. 首行控制标记、路径一致、payload 形态三层对所有类别照常执行。
3. api JSON 先过不限根类型的解析层：重复键预检（任意层级，含数组元素内）与严格 JSON 语法。这一层失败即拒绝。
4. 分流只看替换内容：根是对象且有 `openapi` 字段的按 OpenAPI 校验；其余是普通 JSON，根可以是对象、数组或标量。不按 `paths` 等字段推断。普通 JSON 在 MODIFY 时另看目标原文：它是声明了 `openapi` 的根对象时拒绝。
5. SQL 的方言取 `tech_stack.database`（既有）；`tech_stack.database` 为对象且有 `version` 时另取版本，只用于 MySQL 版本条件注释的判断。
6. 可执行语句的识别按功能规格 §2.119.3：注释与字符串按方言剔除；MySQL 无版本号的 `/*! … */` 里的语句照常参与；带版本号的按声明的版本判断，没有声明版本时不计入并留痕。
7. 建表 delta 走既有路径。增量迁移 delta 的结构层只要求迁移语句与迁移回滚语义；MODIFY 时目标原文有建表语句（含是否执行无法确认的条件建表语句）、或没有目标原文的，拒绝；其余进入方言层，SQLite 不做隔离执行、留痕后受理。
8. 受理时返回剥离控制行后的原始字节，不重排、不重新序列化；留痕随结果返回，由调用方写入 `warnings`。

### 不变量

1. **三处同源**：`change-lint`、`merge`、baseline 应用的结论取自同一次判定，不各自复述规则。
2. **只读目标原文**：判断「目标原本声明 `openapi`」「目标是建表文件」只读取目标原文的文本，不执行历史 DDL，不连接数据库。
2a. **目标原文按目标取、与合并次数无关**：同一份最终 delta，直接提交与「先合并别的内容、再修正为它」得到相同的受理结论与相同的最终字节。
2b. **保护目标偏严、认可迁移偏严**：是否执行无法确认的版本条件语句，在判断替换内容时不算迁移语句，在判断目标原文时算建表语句。
3. **不推断身份**：是不是 OpenAPI 只看 `openapi` 字段；是不是建表只看可执行语句。
4. **原始字节**：受理后的字节等于控制行之后的字节。
5. **其他类别不变**：api 目录下的 YAML、编排 JSON、受控根 JSON Schema、Markdown 整文件的校验层级不变；编排 JSON 与受控根 JSON Schema 仍要求根为对象。

### 异常与边界

#### EX-39D.1：普通 JSON 有重复键或语法错误

拒绝，判词指出解析器给出的位置。数组元素内的重复键同样拒绝。

#### EX-39D.2：把已有 OpenAPI 文件替换成不声明 openapi 的 JSON

MODIFY 且目标现有内容是声明了 `openapi` 的根对象时拒绝，判词为「目标原本是 OpenAPI 文档，替换内容必须保留 openapi 声明」。目标读不到或解析不了时不适用。

#### EX-39D.3：含 paths 字段的普通追溯表

不因 `paths`、`info`、`components` 等字段被当成 OpenAPI，按普通 JSON 受理。

#### EX-39D.4：标量根

`false`、`true`、`null`、数字、字符串作为根都受理（如把 `{}` 替换为布尔 schema `false`）。

#### EX-39D.5：注释或字符串里出现建表字样

不影响种类判定：注释里写有 CREATE TABLE、可执行语句只有 `ALTER TABLE` 的 delta 是增量迁移。MySQL 的 `#` 注释同样剔除。

#### EX-39D.6：迁移语句写在 MySQL 无版本号的可执行注释里

`/*! ALTER TABLE … */` 里的语句任何版本都执行，按迁移语句计入。

#### EX-39D.7：MySQL 带版本号的可执行注释

- 声明了版本：达到门槛的语句参与识别，低于门槛的当作注释。同一份文本在不同版本下可以得到不同的种类。
- 没有声明版本：这些语句不计入建表判定，也不能充当迁移语句，留一条 `version-conditional-statements` 的痕。唯一的迁移语句只在其中时拒绝，判词为「没有可确认执行的迁移语句」。

#### EX-39D.8：既无建表语句也无迁移语句

拒绝，判词为「缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句」。

#### EX-39D.9：增量迁移缺迁移或回滚说明

拒绝，判词为「缺迁移/回滚语义」（与建表 delta 同一项）。

#### EX-39D.10：用增量迁移整份替换建表文件

MODIFY 且目标现有内容有建表语句时拒绝，判词提示改为新建独立的迁移文件；原文件不被改动。

#### EX-39D.11：整份修订已有的迁移文件

MODIFY 且目标现有内容本身是增量迁移时受理。

#### EX-39D.12：MODIFY 时读不到目标原文

增量迁移按「目标是建表文件」处理，拒绝；普通 JSON 的防绕过规则不适用，照常受理。

#### EX-39D.15：修正已合并的提案

目标原是普通 JSON `{}`，首次合并把它改成 OpenAPI 文档，随后把 delta 修正为 `false`：目标原文取首次合并之前的 `{}`，受理，最终字节为 `false`。SQL 一侧同理（原是迁移文件，首次合并改成建表文件，修正为另一份增量迁移，受理）。首次合并之前就是 OpenAPI 文档或建表文件的目标，修正时仍被拒绝。

#### EX-39D.17：合并基线里该目标的合并前字节读不出

有记录、首次模式为 MODIFY，但保存的字节读不出或核验不过：不回读磁盘。`merge` 以既有的 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝；`change-lint` 对该目标跳过依赖目标原文的两项判断，其余检查照常。本次不改这两处既有处理。

#### EX-39D.18：修正时才第一次触及的目标

首次合并没有涉及这条路径，合并基线里没有它的记录：按磁盘判断。修正时新增对已有迁移文件的整份修订，原文为磁盘上的迁移文件，受理并落盘；修正时新增对已有 OpenAPI 文件的替换且删掉 `openapi` 声明，原文为磁盘上的 OpenAPI 文件，拒绝。

#### EX-39D.16：目标的建表语句只在无法确认的版本条件注释里

MySQL 项目没有声明版本，现有 `schema.sql` 只用 `/*!80400 CREATE TABLE … */` 建表：用增量迁移整份替换它时按建表文件处理，拒绝，原文件字节不变；同一份迁移作为新文件受理。声明了版本时按版本判断：达到门槛的按建表文件拒绝，低于门槛的该语句不执行、目标不算建表文件。

#### EX-39D.13：SQLite 项目的增量迁移

结构层通过后不做隔离执行，留一条 `incremental-migration` 的痕，层级为 `structure`，受理。本机没有 `sqlite3` 时结论相同（本来就不调用它）。

#### EX-39D.14：PostgreSQL 项目的增量迁移

照常做语法解析；语法错误时拒绝并指出位置；解析器不可用时按既有规则降级。

### 追溯

- 需求：AC-LINT-DELTA-01～AC-LINT-DELTA-12、14、16。
- 功能规格：§2.119.1～§2.119.6，§2.52.2～§2.52.4。
- 测试：`core-S39-test-cases.md`「S39 api JSON 与 SQL delta 内容校验分流测试（fix-change-lint-delta-false-rejects）」。
