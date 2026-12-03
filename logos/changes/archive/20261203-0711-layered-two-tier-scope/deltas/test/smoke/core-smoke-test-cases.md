## ADDED — OpenLogos 0.16.40 分层验收两档安装态 smoke（SMOKE-core-435～440）

> 这组用例验证本提案 layered-two-tier-scope 已在本机全局安装态中以 0.16.40 的身份生效（功能规格 §2.121；需求 AC-LAYERED-TWO-TIER-12）。完整行为已由仓库内 S13「分层验收两档测试」与随本变更修改的 S13 / S09 / S32 用例、S09「分层验收开关两档测试」、S35「声明了却没有 delta 的受影响场景测试」覆盖；这里只在安装态重复用户最直接感知的路径：简易档只执行本提案与主链路用例、不因声明或起点判失败；完整档只纳入有 delta 的场景；`--proposal-only` 删除；change-lint 新警告。
>
> **夹具 `L`**（分层项目）：每条用例在各自的 `mktemp -d` 一次性项目内执行。
> - **项目**：经全局 `openlogos init`（`--ai-tool claude-code`）建立单模块 `core` 项目并 launch；三份测试规格 `core-S01-test-cases.md`、`core-S02-test-cases.md`、`core-S03-test-cases.md` 各含两条 UT；S03 的主链路小节列出 UT-S03-01，S02 的主链路小节列出 UT-S02-01；测试命令是按 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 只执行清单内用例、并为每条执行过的用例追加一行调用记录的小程序，结果经 reporter 写入结果文件，全部 pass。
> - **分层**：经全局 `openlogos sync` 后执行全局分层开启命令（简易档用例带 `--lite`），配置提交。
> - **git**：`git init` 并提交全部内容，工作区干净。
>
> **夹具 `L-prop`**：夹具 `L` 经全局 `openlogos change <slug>` 建立活跃提案，「受影响场景」段为 `assessment: assessed`、`shared_change: false`、`scenarios: [S02]`（S02 没有 delta），在 `deltas/test/core-S01-test-cases.md` 新增一条用例 UT-S01-03，经全局 `openlogos merge <slug>`（断言退出码 0 与 `SPEC_MERGED`）；之后按用例改动 `proposal.md` 的该段或 guard。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.40'`，SMOKE-core-435 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.40` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-435 | 安装态版本与制品身份 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 读取全局包内 `skills/change-writer/SKILL.md` | ① `--version` 等于 `0.16.40`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 技能含「只声明有 delta 的场景」 | 停止后续完成流程，保留证据，按部署方案回退或回流修复 |
| SMOKE-core-436 | 简易档只执行本提案用例与主链路用例 | 夹具 `L-prop`（简易档） | ① 全局 `openlogos verify --format json`，读调用记录；② 删去「受影响场景」段后再次执行；③ 恢复该段，把 guard 的 `baseRef` 改为本地不存在的提交号后再次执行 | 三次都 `gate.result="PASS"`；调用记录都恰为 {UT-S01-03、UT-S02-01、UT-S03-01}（本提案用例与两条主链路用例），UT-S01-01、UT-S01-02、UT-S02-02、UT-S03-02 未执行；`layers.declaration.status="not_evaluated"`、`layers.affected.count=0`；③ 没有 `layers.base_ref` | 同上 |
| SMOKE-core-437 | 完整档只纳入有 delta 的场景；共享路径覆盖的场景没有 delta 也整场执行 | 夹具 `L-prop`（完整档）的变体：初始提交另有 `core-S04-test-cases.md`（UT-S04-01、UT-S04-02，无主链路小节）与文件 `infra/router.toml`，并在建立提案之前提交 `verify.layered.shared_paths: [{"path":"infra/**","covered_by":["S04"]}]`；本提案没有 S04 的任何 delta，提案期间修改 `infra/router.toml` | 全局 `openlogos verify --format json`，读调用记录与 `acceptance-report.md` | `gate.result="PASS"`；调用记录恰为 {UT-S01-01、UT-S01-02、UT-S01-03、UT-S02-01、UT-S03-01、UT-S04-01、UT-S04-02}：S01 整场（有 delta）、S04 整场（共享路径覆盖）、两条主链路用例；UT-S02-02、UT-S03-02 未执行；`layers.affected.scenarios` 中 S02 的来源恰为 `["declared"]`、S04 的来源含 `shared_path`；报告含「该声明未额外纳入用例」 | 同上 |
| SMOKE-core-438 | `--proposal-only` 已删除；残留字段在三种档位配置下只给警告、不改执行集合 | ① 夹具 `L`（简易档）；②～④ 三份夹具 `L-prop`，配置的 `verify.layered` 分别为 `{"enabled":true,"tier":"lite","proposal_only":true}`、`{"enabled":true,"tier":"full","proposal_only":true}`、`{"enabled":true,"proposal_only":true}`（缺省档位），建立提案之前提交 | ① 在夹具 `L` 中执行全局 `openlogos layered enable --lite --proposal-only --format json`，读取配置；②～④ 各执行全局 `openlogos verify --format json`，读调用记录 | ① 退出码 1，标准输出为空，标准错误含 `--proposal-only` 已删除的说明，配置文件字节不变；② 调用记录恰为 {UT-S01-03、UT-S02-01、UT-S03-01}，S01 的既有用例 UT-S01-01 未执行；③④ 调用记录都恰为 {UT-S01-01、UT-S01-02、UT-S01-03、UT-S02-01、UT-S03-01}，含不属于本提案、也不在主链路的 S01 既有用例 UT-S01-01；②～④ `warnings` 都含 `layered_proposal_only_ignored`，`tier` 依次为 `"lite"`、`"full"`、`"full"`；`layers.proposal_only=false` | 同上 |
| SMOKE-core-439 | change-lint 提示声明了却没有 delta 的场景 | 夹具 `L-prop`（简易档） | 全局 `openlogos change-lint --format json` | 退出码 0，`warnings` 含一项 `code="affected_scenarios_without_delta"`，`scenarios` 恰为 `["S02"]` | 同上 |
| SMOKE-core-440 | 没有活跃提案仍全量；分层未开启的项目不受影响 | ① 夹具 `L`（简易档，没有活跃提案）；② 夹具 `L` 关闭分层后建立提案（经 merge） | 各执行全局 `openlogos verify --format json`，读调用记录 | ① `layers.expansion.level="full"`、原因 `no_active_change`，调用记录含全部自动化用例；② 输出没有 `layers`，调用记录非空，`gate.result="PASS"` | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；不联网。
- **不得**触碰以下对象：本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置与 `logos/logos-project.yaml`；本仓 `logos/resources/`（结果账本除外）、本仓 git 分支、tag 与工作区；本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；skip 行不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-LAYERED-TWO-TIER-01～03、05、06、10、12；功能规格：§2.121。
- 区分错误实现的输入：SMOKE-core-437 用「共享路径覆盖、没有 delta」的 S04 与「只来自声明」的 S02 两种来源区分 A′ 的取法；SMOKE-core-438 用同一条不属于本提案、也不在主链路的既有用例 UT-S01-01，区分残留 `proposal_only` 在简易档、显式完整档与缺省档位下的结果。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.40 本机测试环境发布（layered-two-tier-scope）」。
- 仓库内对应用例：
  - SMOKE-core-436：UT-S13-402～405、UT-S13-451；
  - SMOKE-core-437：UT-S13-452、UT-S13-453、UT-S13-454；
  - SMOKE-core-438：UT-S09-550、UT-S13-455；
  - SMOKE-core-439：UT-S35-245；
  - SMOKE-core-440：UT-S13-407、UT-S13-447。
- 未在安装态重复的各项：切片 checkpoint 的基线部分（AC-LAYERED-TWO-TIER-07）、与按模块限定范围并存（08）、集合预览的取数（09）、生成指令与 guard 提示（11）。这些与安装方式无关，由仓库内用例覆盖。

### 四、自动化与证据要求

- **runner**：新增 `scripts/smoke-layered-two-tier-scope.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行；显式分派 SMOKE-core-435～SMOKE-core-440。
- **目标环境优先判断**：宿主已指定 `OPENLOGOS_SMOKE_ENV` 且不是 `test` 时，先为全部 owned ID 写带原因的显式 skip（`env-not-test`），以成功状态退出。
- **适用窗口**：活跃变更为 `layered-two-tier-scope`，或设置了 `OPENLOGOS_LTT_SMOKE=1`；窗口之外写 skip。环境变量一律使用 `OPENLOGOS_LTT_` 前缀。
- **部署前置**：先读部署账本中本提案在 test 的最后一条成功 deploy；没有记录时写显式 skip 并携带缺失项。有记录时，回执须满足：同一 deploy_id、`result=done`、`candidate_version` 等于源码候选版本与 `APPROVED_VERSION`、`entry_realpath` 为非空绝对路径；任一不符判 fail。有 skip 时不得写 `SMOKE_PASS`。
- **身份前置与依赖**：SMOKE-core-435 失败时其余用例不执行，各写一条「身份校验失败、用例未执行」的失败记录。其余用例各自建立夹具，互不依赖。
- **子进程与超时**：全局 CLI 与 git 子进程在独立进程组中运行，每次限时 120 秒；超时、被信号终止、启动错误、非预期退出码、输出无法解析都判该用例 fail，不得重试后写 pass。
- **判定依据**：「只执行哪些用例」以调用记录中的用例清单为证；不以退出码或报告中的用例数单独推断。
- **失败证据**：失败时在清理夹具之前写入每次 CLI 调用的参数与完整输出、`proposal.md` 与 guard 内容、调用记录。
- **部署前自查**：runner 的用例分派函数可在部署前以本仓构建后的 CLI 入口试跑 SMOKE-core-436～440（不写结果文件）；SMOKE-core-435 依赖真实的全局安装包，部署后才可执行。
- **结果写入**：每条用例一条结果记录，字段含 `id/status/timestamp/duration_ms/environment/target_environment/evidence`；**失败不得写 pass**。这组用例都不带 `[manual]` 标记。
