## ADDED — OpenLogos 0.16.36 环境与分层问题不计入修复迭代安装态 smoke（SMOKE-core-408～411）

> 这组用例验证本提案 verify-precheck-not-loop-iter 已在本机全局安装态中以 0.16.36 的身份生效（功能规格 §2.117；需求 AC-LOOP-PRECHECK-10）。完整行为已由仓库内 UT-S27-41～UT-S27-58、ST-S27-14～ST-S27-16 覆盖。
>
> **夹具 `LP`**：每条用例在各自的 `mktemp -d` 一次性项目内执行。
> - **项目**：经全局 `openlogos init`（`--ai-tool claude-code`）建立，写入 `logos/logos-project.yaml`（单模块 `core` launched）。
> - **活跃提案**：`logos/changes/lp-fixture/`，`logos/.openlogos-guard` 指向该提案与模块 `core`。夹具须让 implement loop 真实进入，并走以账本末行判绿的兼容路径：
>   - **需要代码**：`tasks.md` 含 `## [code]` 段，一条已勾选的切片；
>   - **已完成规格**：有 `PLAN_APPROVED` 与 `SPEC_MERGED`，`SPEC_MERGED` 内容为 `{"type":"no_delta_spec_complete"}`（读取器认可的无 delta 完成回执，写法同 `cli/test/s31-code-slice-loop.test.ts` 的 ST-S31-EX-2），提案目录不含任何可合并的 delta（无 `deltas/` 目录）。普通回执缺少 `test_change_set` 会被判 `test_change_set_invalid`，不得使用。这样不生成切片清单、不进入 manifest 切片验收；
>   - **已规划并批准切片**：有 `SLICES_APPROVED`；
>   - **账本**：提案目录 `LOOP_ITERS` 预写一行 `result=fail`。
> - **验收配置**：`logos/logos.config.json` 的 `verify.requirements` 声明一个环境变量 `OPENLOGOS_LP_ENV`。`pre_run_command` 是用例自建的小程序：读取一次性目录中的控制文件，经 OpenLogos reporter 为项目测试规格中定义的唯一用例写一条 `pass` 或 `fail` 结果。
> - **git**：`git init` 并提交，工作区干净。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.36'`，SMOKE-core-408 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本四者相等。
>
> runner 对全局安装态**只读**，不做安装或卸载。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-408 | 安装态版本与制品身份 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算 | ① `--version` 等于 `0.16.36`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致 | 停止后续完成流程，保留证据，按部署方案回退或回流修复 |
| SMOKE-core-409 | 循环已激活，环境未就绪不追加账本 | 夹具 `LP`；执行环境中不设置 `OPENLOGOS_LP_ENV` | ① 全局 `openlogos status --format json`；② 记录 `LOOP_ITERS` 的 SHA-256 → 全局 `openlogos verify --format json` → 再次记录 SHA-256 与行数，读取本次验收历史记录 → `status` | ① 本提案的 `loop_state` 存在，`iteration=1`、`converged=false`（不存在即判 fail，说明夹具没有进入循环）；② Gate FAIL、`gate.reason=verify_env_not_ready`；`LOOP_ITERS` 前后 SHA-256 一致、仍为 1 行，`loop_state.iteration=1`；提案目录有 `VERIFY_FAIL`；本次中央索引记录带 `formal_final_before`，取值为 `"pass"` / `"fail"` / `null` 之一，且与提案运行目录 `record.json` 一致 | 同上 |
| SMOKE-core-410 | 真实用例失败照常追加 | SMOKE-core-409 结束后的同一项目；设置 `OPENLOGOS_LP_ENV`，控制文件指定 `fail` | 全局 `openlogos verify --format json` → 读取 `LOOP_ITERS` → 全局 `openlogos status --format json` | Gate FAIL、`gate.reason=failed_cases`；账本为 2 行，新增行 `result=fail`、`iter` 为 2；本次历史记录不带 `formal_final_before`；`status` 的 `loop_state.iteration=2` | 同上 |
| SMOKE-core-411 | 补齐环境后 PASS 照常追加并实际出环 | SMOKE-core-410 结束后的同一项目；设置 `OPENLOGOS_LP_ENV`，控制文件指定 `pass` | 全局 `openlogos verify --format json` → 全局 `openlogos status --format json` | Gate PASS；账本为 3 行，新增行 `result=pass`、`iter` 为 3；`VERIFY_FAIL` 被清除、写 `VERIFY_PASS`；`status` 中 `loop_state` 存在且 `iteration=3`、`converged=true`、`escalated=false`，提案前沿离开 implement | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；不联网。
- **不得**触碰以下对象：
  - 本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置；
  - 本仓 `logos/resources/`（结果账本除外）、本仓 git 分支、tag 与工作区；
  - 用户其他仓库、本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；skip 行不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-LOOP-PRECHECK-01、02、04、07、10；功能规格：§2.117。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.36 本机测试环境发布（verify-precheck-not-loop-iter）」。
- 仓库内对应用例：
  - SMOKE-core-409：UT-S27-41、UT-S27-56；
  - SMOKE-core-410：UT-S27-45；
  - SMOKE-core-411：UT-S27-47、ST-S27-14。
- 未在安装态重复的各项：其他三种原因（AC-LOOP-PRECHECK-01）、上限情形（03、05）、切片 final 与历史取证（06、07 的写入失败分支）、切片 checkpoint（08）、initial 与发布级（09）。这些判定逻辑与安装方式无关，由 UT-S27-42～UT-S27-61、ST-S27-15、ST-S27-16 覆盖。

### 四、自动化与证据要求

- **runner**：新增 `scripts/smoke-verify-precheck-not-loop-iter.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行；显式分派 SMOKE-core-408～SMOKE-core-411。
- **目标环境优先判断**：宿主已指定 `OPENLOGOS_SMOKE_ENV` 且不是 `test` 时，先为全部 owned ID 写带原因的显式 skip（`env-not-test`），以成功状态退出。
- **适用窗口**：活跃变更为 `verify-precheck-not-loop-iter`，或设置了 `OPENLOGOS_VPNL_SMOKE=1`；窗口之外写 skip。环境变量一律使用 `OPENLOGOS_VPNL_` 前缀（夹具内声明的 `OPENLOGOS_LP_ENV` 除外）。
- **部署前置**：
  - 先读部署账本中本提案在 test 的最后一条成功 deploy；没有记录时写显式 skip 并携带缺失项。
  - 有记录时，回执须满足：同一 deploy_id、`result=done`、`candidate_version` 等于源码候选版本与 `APPROVED_VERSION`、`entry_realpath` 为非空绝对路径；任一不符判 fail。
  - 有 skip 时不得写 `SMOKE_PASS`。
- **身份前置与依赖**：
  - SMOKE-core-408 失败时其余用例不执行，各写一条「身份校验失败、用例未执行」的失败记录。
  - SMOKE-core-410、411 依次依赖前一条的项目；前一条失败时后续判 fail 并注明未执行。
- **子进程与超时**：全局 CLI 与 git 子进程在独立进程组中运行，每次限时 120 秒；超时、被信号终止、启动错误、非预期退出码、输出无法解析都判该用例 fail，不得重试后写 pass。
- **失败证据**：失败时在清理夹具之前写入每次 CLI 调用的参数与完整输出、`LOOP_ITERS` 与验收历史记录的内容，以及执行前后的 SHA-256。
- **结果写入**：每条用例一条结果记录，字段含 `id/status/timestamp/duration_ms/environment/target_environment/evidence`；**失败不得写 pass**。这组用例都不带 `[manual]` 标记。
