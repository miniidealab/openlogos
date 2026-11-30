## ADDED — OpenLogos 0.16.34 guard 事后检查排除运行时目录安装态 smoke（SMOKE-core-400～403）

> 这组用例验证本提案 guard-runtime-state-exempt 的修复，已在本机全局安装态中以 0.16.34 的身份生效，并经 `openlogos sync` 进入项目内托管的 guard 引擎副本（功能规格 §2.115；需求 AC-GUARD-RT-08）。完整行为已由仓库内 UT-S09-518～UT-S09-528、ST-S09-221～ST-S09-222 覆盖。
>
> **夹具 `W`**：每条用例在各自的 `mktemp -d` 一次性项目内执行：经全局 `openlogos init`（`--ai-tool claude-code`）建立项目，写入 `logos/logos-project.yaml`（单模块 `core` launched）与一个源码文件 `src/a.ts`，`git init` 并提交（`logos/.runtime/` 不被忽略），再执行一次全局 `openlogos sync` 部署托管的 guard 副本；之后建立 `logos/.runtime/archive-watch/v1/instances/w1.json`（模拟 watcher 的实例文件）。runner 以 hook 输入 JSON 直接调用**项目内**的 `.claude/openlogos/bin/guard-check` 与 `.claude/openlogos/bin/guard-post-check.cjs`，「watcher 写入」以 runner 在两次调用之间改写实例文件模拟。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.34'`，SMOKE-core-400 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本四者相等。
>
> runner 对全局安装态**只读**，不做安装或卸载。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-400 | 安装态版本、制品身份与托管引擎副本 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id；夹具 `W` | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 比较夹具项目内 `.claude/openlogos/bin/guard-post-check.cjs` 与全局包内同名随包文件 | ① `--version` 等于 `0.16.34`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 两者逐字节相同 | 保留失败证据，回流修复；不得写 pass |
| SMOKE-core-401 | 只读命令期间的 watcher 写入不被报告 | 夹具 `W` | PreToolUse（Bash `node --version`）→ 改写 `w1.json` 并新建 `w2.json` → PostToolUse → Stop | 各次调用退出码 0；stdout / stderr 中没有越界报告、没有 blocking error、没有 `restore` 命令；`logos/.openlogos-runtime/pending-reports.jsonl` 中没有 `logos/.runtime/` 下的路径 | 同上 |
| SMOKE-core-402 | 同期受保护文件照常报告，restore 只针对它 | 夹具 `W` | PreToolUse（Bash `node build.js`）→ 改写 `w1.json` 与已跟踪的 `src/a.ts` → PostToolUse | 报告恰含 `src/a.ts` 一项与它的 `restore` 命令；不含 `logos/.runtime/` 下的路径；按该 `restore` 命令执行后 `src/a.ts` 回到执行前字节，`w1.json` 保持改写后的内容 | 同上 |
| SMOKE-core-403 | 运行时目录下的 git 排除文件照常受检 | 夹具 `W`，另执行 `git config core.excludesFile logos/.runtime/excludes` 并建立该文件 | PreToolUse（Bash `node build.js`）→ 改写 `w1.json` 与 `logos/.runtime/excludes` → PostToolUse | 报告恰含 `logos/.runtime/excludes` 一项与它的 `restore` 命令；不含 `w1.json` | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；不联网。
- **不得**触碰本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置与 `logos/resources/`（结果账本除外）、本仓 git 分支与工作区、用户其他仓库、本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；skip 行不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-GUARD-RT-01、02、03、08；功能规格：§2.115。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.34 本机测试环境发布（guard-runtime-state-exempt）」。
- 仓库内对应用例：SMOKE-core-401：UT-S09-518、ST-S09-221；SMOKE-core-402：UT-S09-519、ST-S09-222；SMOKE-core-403：UT-S09-520、ST-S09-222。
- 未在安装态重复的各项：升级前状态的筛选（AC-GUARD-RT-04、05）、事前判定不变（06）、Cursor（07）——判定逻辑与安装方式无关，由 UT-S09-521～528 覆盖。

### 四、自动化与证据要求

- 新增 runner `scripts/smoke-guard-runtime-state-exempt.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行；显式分派 SMOKE-core-400～SMOKE-core-403。
- **目标环境优先判断**：宿主已指定 `OPENLOGOS_SMOKE_ENV` 且不是 `test` 时，先为全部 owned ID 写带原因的显式 skip（`env-not-test`），以成功状态退出。
- **适用窗口**：活跃变更为 `guard-runtime-state-exempt`，或设置了 `OPENLOGOS_GRSE_SMOKE=1`；窗口之外写 skip。环境变量一律使用 `OPENLOGOS_GRSE_` 前缀。
- **部署前置**：先读部署账本中本提案在 test 的最后一条成功 deploy；没有记录时写显式 skip 并携带缺失项。有记录时回执须同一 deploy_id、`result=done`、`candidate_version` 等于源码候选版本与 `APPROVED_VERSION`、`entry_realpath` 为非空绝对路径，任一不符判 fail。有 skip 时不得写 `SMOKE_PASS`。
- **身份前置**：SMOKE-core-400 失败时其余用例不执行，各写一条「身份校验失败、用例未执行」的失败记录。
- **子进程与超时**：全局 CLI、guard 脚本与 git 子进程在独立进程组中运行，每次限时 120 秒；超时、被信号终止、启动错误、非预期退出码、输出无法解析都判该用例 fail，不得重试后写 pass。
- **失败证据**：失败时在清理夹具之前写入每次 hook 调用的输入与完整输出、`pending-reports.jsonl` 原文与相关文件执行前后的 SHA-256。
- **结果写入**：每条用例一条结果记录，字段含 `id/status/timestamp/duration_ms/environment/target_environment/evidence`；**失败不得写 pass**。这组用例都不带 `[manual]` 标记。
