## ADDED — OpenLogos 0.16.38 准入检查受理修正安装态 smoke（SMOKE-core-422～428）

> 这组用例验证本提案 fix-change-lint-delta-false-rejects 已在本机全局安装态中以 0.16.38 的身份生效（功能规格 §2.119；需求 AC-LINT-DELTA-15）。完整行为已由仓库内 UT-S39-94～UT-S39-112、ST-S39-36～ST-S39-39、UT-S35-240～UT-S35-244、ST-S35-40、UT-S09-542～UT-S09-548、ST-S09-223 覆盖；这里只在安装态重复用户最直接感知的路径：以前被拒的三类 delta 现在受理，对照的不合规 delta 仍被拒。
>
> **夹具 `D`**（两模块项目）：每条用例在各自的 `mktemp -d` 一次性项目内执行。
> - **项目**：经全局 `openlogos init`（`--ai-tool claude-code`）建立，写入 `logos/logos-project.yaml`：登记 `core`（`product_type: desktop`）与 `mobile`（`product_type: mobile`）两个 launched 模块，`tech_stack.database` 按用例给出（缺省 `postgresql`）；再执行一次全局 `openlogos sync`。
> - **已合并规格**：`logos/resources/api/core-07-local-contracts.json`（内容 `{}`）、`core-08-traceability.json`（数组根）、`core-09-paths.json`（含 `paths` 字段），都没有 `openapi`；`logos/resources/api/core-api.json` 为合规的 OpenAPI 3.0 文档；`logos/resources/database/schema.sql` 为能通过五项检查的建表文件；`logos/resources/prd/2-product-design/2-page-design/mobile-01-app-prototype.html` 已存在。
> - **git**：`git init` 并提交全部内容，工作区干净。
>
> **夹具 `D-prop`**：夹具 `D` 经全局 `openlogos change <slug>` 建立归属 `core` 的活跃提案，`proposal.md` 与 `tasks.md` 填成除本用例关注点之外都能通过 lint 的形态；delta 文件由用例给出。需要合并的用例由 runner 执行全局 `openlogos merge <slug>`，并断言退出码与 `SPEC_MERGED` 是否存在。
>
> **固定文本**：
> - 「加列脚本」：两行 `--` 注释分别写明迁移与回滚，其中迁移一行含「no CREATE TABLE needed」，后接唯一的语句 `ALTER TABLE devices ADD COLUMN active INTEGER;`。
> - 「缺主键的建表脚本」：含 `CREATE TABLE device_log (id INTEGER);`、一个约束、一条 `CREATE INDEX` 与迁移回滚说明，没有主键。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.38'`，SMOKE-core-422 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.38` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-422 | 安装态版本与制品身份 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 读取全局包内 `skills/api-designer/SKILL.md` 与 `skills/db-designer/SKILL.md` | ① `--version` 等于 `0.16.38`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 两份技能分别含「S39 delta 模式补充：api 目录下的普通 JSON」与「S39 delta 模式补充：独立迁移文件」小节标题 | 停止后续完成流程，保留证据，按部署方案回退或回流修复 |
| SMOKE-core-423 | api 目录下的普通 JSON 被受理并按原始字节落盘 | 夹具 `D-prop`：三份整文件替换 delta——`core-07-local-contracts.json` 替换为 `false`、`core-08-traceability.json` 替换为多一个元素的数组、`core-09-paths.json` 替换为多一项的 `paths` | ① 全局 `openlogos change-lint --slug <slug> --format json`；② 全局 `openlogos merge <slug>`；③ 读取三个目标文件 | ① 退出码 0，没有 `non_markdown_delta_invalid`；② 退出码 0，提案目录有 `SPEC_MERGED`；③ 三个目标文件的字节分别等于各 delta 控制行之后的字节 | 同上 |
| SMOKE-core-424 | 声明了 openapi 的文档照旧校验，已有 OpenAPI 文件不能靠删掉声明逃过 | 两个夹具 `D-prop`：① `deltas/api/core-api.json` 的替换内容声明 `openapi: "2.0"`；② 同一目标的替换内容是未声明 `openapi` 的对象 | 各运行全局 `openlogos change-lint --slug <slug> --format json`，再运行全局 `openlogos merge <slug>` | 两个夹具的 lint 都以退出码 2 报 `non_markdown_delta_invalid`：① 判词含「3.0.x 或 3.1.x」，② 判词含「替换内容必须保留 openapi 声明」；merge 都非零退出、没有 `SPEC_MERGED`，`core-api.json` 的 SHA-256 不变 | 同上 |
| SMOKE-core-425 | 增量迁移作为新文件被受理，原建表文件不动 | 夹具 `D-prop`：`deltas/database/migration-001-add-active.sql`（ADDED）内容为加列脚本；记录 `schema.sql` 的 SHA-256 | ① 全局 `openlogos change-lint --slug <slug> --format json`；② 全局 `openlogos merge <slug>`；③ 读取迁移文件与 `schema.sql` | ① 退出码 0，没有违规（注释里的 CREATE TABLE 字样没有触发建表检查）；② 退出码 0，有 `SPEC_MERGED`；③ 迁移文件字节等于加列脚本，`schema.sql` 的 SHA-256 不变 | 同上 |
| SMOKE-core-426 | 建表缺主键仍被拒；增量迁移不能整份替换建表文件 | 两个夹具 `D-prop`：① `deltas/database/new-tables.sql`（ADDED）为缺主键的建表脚本；② `deltas/database/schema.sql`（MODIFIED）内容为加列脚本 | 各运行全局 `openlogos change-lint --slug <slug> --format json`，再运行全局 `openlogos merge <slug>` | 两个夹具的 lint 都以退出码 2 报 `non_markdown_delta_invalid`：① 判词含「缺主键」，② 判词含「新建独立的迁移文件」；merge 都非零退出、没有 `SPEC_MERGED`；`schema.sql` 的 SHA-256 不变，`new-tables.sql` 没有落盘 | 同上 |
| SMOKE-core-427 | SQLite 项目的增量迁移降级留痕 | 夹具 `D-prop`，`tech_stack.database: sqlite`：`deltas/database/migration-001-add-active.sql`（ADDED）内容为加列脚本 | 全局 `openlogos change-lint --slug <slug> --format json` | 退出码 0；`violations` 为空；`warnings` 中恰有一条 `code` 为 `sql_dialect_precheck_skipped` 的提示，`message` 含 delta 路径、「未执行 sqlite 隔离执行预检」与「已执行层级：structure」；该项只有 `code`、`message`、`fix_hint` 三个字段。本机有无 `sqlite3` 结论相同 | 同上 |
| SMOKE-core-428 | 其他已登记模块前缀的原型被受理，未登记前缀仍被拒 | 两个夹具 `D-prop`，「UI/UX 变更声明」`ui_impact: true`、`design_system_mode: fallback` 并填有原因：① 声明并在页面目录产出 `mobile-01-app-prototype.html`（非空）；② 声明并产出 `tablet-01-home.html` | 各运行全局 `openlogos check-ui-prototype` 与全局 `openlogos change-lint --slug <slug> --format json` | ① 对账退出码 0；lint 没有 `prototype_basename_invalid` 与 `prototype_extra`；② 对账非零退出，错误码 `prototype_basename_invalid`，提示含「可用模块前缀」与 `core`、`mobile`；lint 以退出码 2 报同一错误码 | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；不联网，不连接任何数据库。
- **不得**触碰以下对象：
  - 本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置与 `logos/logos-project.yaml`；
  - 本仓 `logos/resources/`（结果账本除外）、本仓 git 分支、tag 与工作区；
  - 用户其他仓库（包括发现本问题的 markdown6）、本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；skip 行不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-LINT-DELTA-01、02、04、07、08、11、12、13、15；功能规格：§2.119。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.38 本机测试环境发布（fix-change-lint-delta-false-rejects）」。
- 仓库内对应用例：
  - SMOKE-core-423：UT-S39-94～UT-S39-96、ST-S39-36；
  - SMOKE-core-424：UT-S39-98、UT-S39-99、UT-S35-242；
  - SMOKE-core-425：UT-S39-102、UT-S39-104、ST-S39-37；
  - SMOKE-core-426：UT-S39-101、UT-S39-109、ST-S39-37、UT-S35-242；
  - SMOKE-core-427：UT-S39-110、UT-S35-241；
  - SMOKE-core-428：UT-S09-546、UT-S35-243。
- 未在安装态重复的各项：修正已合并提案时的目标原文（AC-LINT-DELTA-16）、重复键与语法错误（AC-LINT-DELTA-03）、YAML 与编排 JSON 的不变结论（05）、建表五项的逐项判词（06）、MySQL 的注释与版本条件（09、10）、技能指引与 CLI 的一致性核对（14）、原型的批准记录与合并落盘（13 的后半）。这些与安装方式无关，由仓库内用例覆盖；技能的实际内容在 SMOKE-core-422 与部署后的本仓 `openlogos sync` 读回中核对。

### 四、自动化与证据要求

- **runner**：新增 `scripts/smoke-fix-change-lint-delta-false-rejects.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行；显式分派 SMOKE-core-422～SMOKE-core-428。
- **目标环境优先判断**：宿主已指定 `OPENLOGOS_SMOKE_ENV` 且不是 `test` 时，先为全部 owned ID 写带原因的显式 skip（`env-not-test`），以成功状态退出。
- **适用窗口**：活跃变更为 `fix-change-lint-delta-false-rejects`，或设置了 `OPENLOGOS_FCL_SMOKE=1`；窗口之外写 skip。环境变量一律使用 `OPENLOGOS_FCL_` 前缀。
- **部署前置**：
  - 先读部署账本中本提案在 test 的最后一条成功 deploy；没有记录时写显式 skip 并携带缺失项。
  - 有记录时，回执须满足：同一 deploy_id、`result=done`、`candidate_version` 等于源码候选版本与 `APPROVED_VERSION`、`entry_realpath` 为非空绝对路径；任一不符判 fail。
  - 有 skip 时不得写 `SMOKE_PASS`。
- **身份前置与依赖**：SMOKE-core-422 失败时其余用例不执行，各写一条「身份校验失败、用例未执行」的失败记录。其余用例各自建立夹具，互不依赖。
- **身份用例只断言安装态确实具备的事实**：版本、入口、制品清单与随包分发的技能文件。不以命令的帮助文本作为新行为在位的证据——本提案不新增命令与参数。
- **子进程与超时**：全局 CLI 与 git 子进程在独立进程组中运行，每次限时 120 秒；超时、被信号终止、启动错误、非预期退出码、输出无法解析都判该用例 fail，不得重试后写 pass。
- **判定依据**：「受理」以 lint 的退出码与结构化结果、merge 的退出码与 `SPEC_MERGED`、目标文件字节三者为证；「拒绝」以错误码与判词片段、目标文件的 SHA-256 不变为证，不以文本输出的观感代替。
- **失败证据**：失败时在清理夹具之前写入每次 CLI 调用的参数与完整输出、提案目录下的 delta 与 `proposal.md` 内容、`logos/logos-project.yaml` 内容，以及执行前后的文件清单与哈希。
- **部署前自查**：runner 的用例分派函数可在部署前以本仓构建后的 CLI 入口试跑 SMOKE-core-423～428（不写结果文件）；SMOKE-core-422 依赖真实的全局安装包，部署后才可执行。
- **结果写入**：每条用例一条结果记录，字段含 `id/status/timestamp/duration_ms/environment/target_environment/evidence`；**失败不得写 pass**。这组用例都不带 `[manual]` 标记。
