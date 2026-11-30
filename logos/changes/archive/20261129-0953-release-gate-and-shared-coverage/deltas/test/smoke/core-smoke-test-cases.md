## ADDED — OpenLogos 0.16.35 部署前要求发布级验收通过安装态 smoke（SMOKE-core-404～407）

> 这组用例验证本提案 release-gate-and-shared-coverage 的门禁已在本机全局安装态中以 0.16.35 的身份生效（功能规格 §2.116；需求 AC-REL-GATE-11）。完整行为已由仓库内 UT-S43-15～UT-S43-27、ST-S43-05～ST-S43-07 与 UT-S13-395～UT-S13-398 覆盖。
>
> **夹具 `RG`**：每条用例在各自的 `mktemp -d` 一次性项目内执行：经全局 `openlogos init`（`--ai-tool claude-code`）建立项目，写入 `logos/logos-project.yaml`（单模块 `core` launched）；`logos/environments.yaml` 含 `prod`，`deploy.mode: script`，脚本只向一次性「发布目录」写一个标记文件，并写 `require_release_pass: true`；`logos/logos.config.json` 的 `pre_run_command` 是用例自建的记录型小程序：记录收到的 `OPENLOGOS_VERIFY_LEVEL`，并经 OpenLogos reporter 为项目测试规格中定义的唯一用例写一条通过结果；`git init` 并提交，工作区干净。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.35'`，SMOKE-core-404 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本四者相等。
>
> runner 对全局安装态**只读**，不做安装或卸载。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-404 | 安装态版本与制品身份 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算 | ① `--version` 等于 `0.16.35`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致 | 停止后续完成流程，保留证据，按部署方案回退或回流修复 |
| SMOKE-core-405 | 门禁已识别 | 夹具 `RG` | 全局 `openlogos env check --format json` 与 `openlogos env show prod --format json` | `env check` 通过且没有 `ENV_UNKNOWN_FIELD`；`env show prod` 的视图含 `require_release_pass: true` | 同上 |
| SMOKE-core-406 | 没有发布级 PASS 时拒绝且零写入 | 夹具 `RG`，没有任何发布级运行 | 记录项目全部文件与运行态目录的 SHA-256 → 全局 `openlogos deploy --env prod --ref HEAD --format json` → 再次记录 SHA-256 | 退出码 1，`error.code=DEPLOY_RELEASE_UNVERIFIED`，`details.reason=no_conclusive_run`，`details.platform` 为本机平台；发布目录没有标记文件；前后 SHA-256 一致 | 同上 |
| SMOKE-core-407 | 发布级验收 PASS 后同一提交可以部署 | SMOKE-core-406 结束后的同一项目 | 全局 `openlogos verify --release --format json` → 全局 `openlogos deploy --env prod --ref HEAD --format json` | `verify --release` Gate PASS，记录型测试命令收到 `OPENLOGOS_VERIFY_LEVEL=release`；`deploy` 成功，`data.release_run_id` 等于该次发布级运行，发布目录出现标记文件，账本 deploy 记录带同一 `release_run_id` | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；不联网。
- **不得**触碰本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置（含本仓 `logos/environments.yaml`）与 `logos/resources/`（结果账本除外）、本仓 git 分支、tag 与工作区、用户其他仓库、本机全局 prefix 与用户级配置；不执行 `scripts/release-gate.mjs` 的 `tag` 与任何推送。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；skip 行不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-REL-GATE-01、02、03、09、11；功能规格：§2.116。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.35 本机测试环境发布（release-gate-and-shared-coverage）」。
- 仓库内对应用例：SMOKE-core-405：UT-S43-15；SMOKE-core-406：UT-S43-16、ST-S43-05；SMOKE-core-407：UT-S43-17、UT-S13-395、ST-S43-05。
- 未在安装态重复的各项：锁内复核、门禁顺序、dry-run、回滚与 agent 方式（AC-REL-GATE-04、05）、不能越过与 `--auto`（06）、guard（07）、零回归（08）、本仓发布入口（10）——判定逻辑与安装方式无关，由 UT-S43-18～UT-S43-27、ST-S43-06、ST-S43-07 覆盖。

### 四、自动化与证据要求

- 新增 runner `scripts/smoke-release-gate-and-shared-coverage.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行；显式分派 SMOKE-core-404～SMOKE-core-407。
- **目标环境优先判断**：宿主已指定 `OPENLOGOS_SMOKE_ENV` 且不是 `test` 时，先为全部 owned ID 写带原因的显式 skip（`env-not-test`），以成功状态退出。
- **适用窗口**：活跃变更为 `release-gate-and-shared-coverage`，或设置了 `OPENLOGOS_RGSC_SMOKE=1`；窗口之外写 skip。环境变量一律使用 `OPENLOGOS_RGSC_` 前缀。
- **部署前置**：先读部署账本中本提案在 test 的最后一条成功 deploy；没有记录时写显式 skip 并携带缺失项。有记录时回执须同一 deploy_id、`result=done`、`candidate_version` 等于源码候选版本与 `APPROVED_VERSION`、`entry_realpath` 为非空绝对路径，任一不符判 fail。有 skip 时不得写 `SMOKE_PASS`。
- **身份前置**：SMOKE-core-404 失败时其余用例不执行，各写一条「身份校验失败、用例未执行」的失败记录。SMOKE-core-407 依赖 SMOKE-core-406 的项目；406 失败时 407 判 fail 并注明未执行。
- **子进程与超时**：全局 CLI 与 git 子进程在独立进程组中运行，每次限时 120 秒；超时、被信号终止、启动错误、非预期退出码、输出无法解析都判该用例 fail，不得重试后写 pass。
- **失败证据**：失败时在清理夹具之前写入每次 CLI 调用的参数与完整输出、记录型测试命令的记录文件与相关文件执行前后的 SHA-256。
- **结果写入**：每条用例一条结果记录，字段含 `id/status/timestamp/duration_ms/environment/target_environment/evidence`；**失败不得写 pass**。这组用例都不带 `[manual]` 标记。
