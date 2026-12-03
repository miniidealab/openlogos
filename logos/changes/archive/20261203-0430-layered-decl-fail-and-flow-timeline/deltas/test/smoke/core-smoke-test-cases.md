## ADDED — OpenLogos 0.16.39 分层验收判失败与批准时间安装态 smoke（SMOKE-core-429～434）

> 这组用例验证本提案 layered-decl-fail-and-flow-timeline 已在本机全局安装态中以 0.16.39 的身份生效（功能规格 §2.120；需求 AC-LAYERED-STRICT-12）。完整行为已由仓库内 UT-S13-439～UT-S13-450、ST-S13-91、ST-S13-92、改写的 S13 分层用例与 UT-S24-37～UT-S24-41、ST-S24-16 覆盖；这里只在安装态重复用户最直接感知的路径：声明或起点有问题时验收直接失败且不执行测试，修正后按声明的范围执行；`next --auto` 写入批准时间。
>
> **夹具 `L`**（分层项目）：每条用例在各自的 `mktemp -d` 一次性项目内执行。
> - **项目**：经全局 `openlogos init`（`--ai-tool claude-code`）建立单模块 `core` 项目并 launch；三份测试规格 `core-S01-test-cases.md`、`core-S02-test-cases.md`、`core-S03-test-cases.md` 各含两条 UT，S03 另含一条主链路用例；测试命令是按 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 只执行清单内用例、并为每条执行过的用例追加一行调用记录的小程序，结果经 reporter 写入结果文件，全部 pass。
> - **分层**：经全局 `openlogos sync` 后执行全局分层开启命令（简易档用例带 `--lite`），配置提交。
> - **git**：`git init` 并提交全部内容，工作区干净。
>
> **夹具 `L-prop`**：夹具 `L` 经全局 `openlogos change <slug>` 建立活跃提案，「受影响场景」段为 `assessment: assessed`、`shared_change: false`、`scenarios: []`，在 `deltas/test/core-S01-test-cases.md` 新增一条用例，经全局 `openlogos merge <slug>`（断言退出码 0 与 `SPEC_MERGED`）；之后按用例改动 `proposal.md` 的该段或 guard。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.39'`，SMOKE-core-429 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.39` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-429 | 安装态版本与制品身份 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 读取全局包内 `skills/change-writer/SKILL.md` | ① `--version` 等于 `0.16.39`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 技能含「这一段写坏了，验收会直接失败」 | 停止后续完成流程，保留证据，按部署方案回退或回流修复 |
| SMOKE-core-430 | 声明缺失判失败，补声明后按声明执行（完整档与简易档） | 两个夹具 `L-prop`：① 完整档；② 简易档；两者都删去「受影响场景」段 | ① 全局 `openlogos verify --format json`，读调用记录；② 补回段（`assessment: assessed`、`scenarios: [S02]`）后再次执行 | 两档 ① 都 `gate.reason="layered_declaration_unusable"`、`layers.declaration.status="missing"`，调用记录为空，`acceptance-report.md` 含「受影响场景声明不可用」；② `gate.result="PASS"`、`layers.expansion.level="none"`，调用记录恰为 S01、S02 的用例与主链路用例 | 同上 |
| SMOKE-core-431 | 声明无效、无法评估、引用不存在的场景都判失败 | 夹具 `L-prop`（简易档）；声明分三臂：① `scenarios` 项缺 `reason`；② `assessment: unknown`；③ `scenarios: [S02, S99]` | 每臂全局 `openlogos verify --format json`；另对 ② 执行全局 `openlogos change-lint --format json` | 三臂 `gate.reason="layered_declaration_unusable"`，`declaration.status` 依次为 `invalid`、`unknown`、`scenario_unknown`，③ 的 `detail` 含 S99；调用记录为空；② 的 change-lint 退出码 0，`warnings` 含 `affected_scenarios_unknown` | 同上 |
| SMOKE-core-432 | 起点提交本地不存在判失败，声明全量时照常执行 | 夹具 `L-prop`（简易档）；把 guard 的 `baseRef` 改为本地不存在的提交号 | ① 全局 `openlogos layered status --format json` 与 `openlogos verify --format json`；② 声明改为 `shared_change: true` 后再次 verify | ① `plan.gate_block` 与 `gate.reason` 都是 `layered_base_ref_unavailable`，`layers.base_ref.code="base_ref_unreachable"`，调用记录为空，提案目录 `LOOP_ITERS` 没有新增行；② `layers.expansion.level="full"`、原因 `shared_change_declared`，调用记录含全部自动化用例 | 同上 |
| SMOKE-core-433 | 没有活跃提案仍全量；分层未开启的项目不受影响 | ① 夹具 `L`（没有活跃提案）；② 夹具 `L` 关闭分层后建立提案并删去「受影响场景」段（经 merge） | 各执行全局 `openlogos verify --format json`，读调用记录 | ① `layers.expansion.level="full"`、原因 `no_active_change`，调用记录含全部自动化用例；② 输出没有 `layers`，调用记录非空，`gate.result="PASS"` | 同上 |
| SMOKE-core-434 | `next --auto` 放行「批准方案」门写入批准时间 | 夹具 `L` 经全局 `openlogos change <slug>` 建立提案，`proposal.md` 与 `tasks.md` 填成 plan 就绪的形态（`[delta]` 未勾选、没有 delta 文件） | ① 全局 `openlogos next --auto --format json`；② 读取 `PLAN_APPROVED`；③ 全局 `openlogos status --format json` | ① `gate_auto_passed=true`，派生为 `delta-writing`；② 解析为 JSON，`schema="openlogos/plan-approved@1"`，`approved_at` 是落在 ① 执行期间的 ISO 8601 时间；③ `plan_state.plan_approved=true` | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；不联网。
- **不得**触碰以下对象：本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置与 `logos/logos-project.yaml`；本仓 `logos/resources/`（结果账本除外）、本仓 git 分支、tag 与工作区；本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；skip 行不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-LAYERED-STRICT-01～05、09、10、11、12，AC-PLAN-APPROVED-AT-01、03；功能规格：§2.120。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.39 本机测试环境发布（layered-decl-fail-and-flow-timeline）」。
- 仓库内对应用例：
  - SMOKE-core-430：UT-S13-228、UT-S13-401、UT-S13-403、ST-S13-81；
  - SMOKE-core-431：UT-S13-229～231、UT-S13-404、UT-S35-236；
  - SMOKE-core-432：UT-S13-232、UT-S13-439、UT-S13-442、UT-S13-446、ST-S13-92；
  - SMOKE-core-433：UT-S13-233、UT-S13-447；
  - SMOKE-core-434：UT-S24-37、UT-S24-40。
- 未在安装态重复的各项：执行前原因的优先级（AC-LAYERED-STRICT-08）、切片 checkpoint（07）、多模块下不再按模块扩大（06）、已存在的 `PLAN_APPROVED` 不改写（AC-PLAN-APPROVED-AT-02）。这些与安装方式无关，由仓库内用例覆盖。

### 四、自动化与证据要求

- **runner**：新增 `scripts/smoke-layered-decl-fail-and-flow-timeline.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行；显式分派 SMOKE-core-429～SMOKE-core-434。
- **目标环境优先判断**：宿主已指定 `OPENLOGOS_SMOKE_ENV` 且不是 `test` 时，先为全部 owned ID 写带原因的显式 skip（`env-not-test`），以成功状态退出。
- **适用窗口**：活跃变更为 `layered-decl-fail-and-flow-timeline`，或设置了 `OPENLOGOS_LDF_SMOKE=1`；窗口之外写 skip。环境变量一律使用 `OPENLOGOS_LDF_` 前缀。
- **部署前置**：先读部署账本中本提案在 test 的最后一条成功 deploy；没有记录时写显式 skip 并携带缺失项。有记录时，回执须满足：同一 deploy_id、`result=done`、`candidate_version` 等于源码候选版本与 `APPROVED_VERSION`、`entry_realpath` 为非空绝对路径；任一不符判 fail。有 skip 时不得写 `SMOKE_PASS`。
- **身份前置与依赖**：SMOKE-core-429 失败时其余用例不执行，各写一条「身份校验失败、用例未执行」的失败记录。其余用例各自建立夹具，互不依赖。
- **子进程与超时**：全局 CLI 与 git 子进程在独立进程组中运行，每次限时 120 秒；超时、被信号终止、启动错误、非预期退出码、输出无法解析都判该用例 fail，不得重试后写 pass。
- **判定依据**：「判失败」以 `gate.reason`、调用记录为空与验收报告小节为证；「照常执行」以调用记录中的用例清单为证；不以退出码单独推断。
- **失败证据**：失败时在清理夹具之前写入每次 CLI 调用的参数与完整输出、`proposal.md` 与 guard 内容、调用记录。
- **部署前自查**：runner 的用例分派函数可在部署前以本仓构建后的 CLI 入口试跑 SMOKE-core-430～434（不写结果文件）；SMOKE-core-429 依赖真实的全局安装包，部署后才可执行。
- **结果写入**：每条用例一条结果记录，字段含 `id/status/timestamp/duration_ms/environment/target_environment/evidence`；**失败不得写 pass**。这组用例都不带 `[manual]` 标记。
