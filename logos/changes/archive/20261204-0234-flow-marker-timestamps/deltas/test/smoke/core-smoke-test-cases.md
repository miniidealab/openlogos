## ADDED — OpenLogos 0.16.44 流程标记时间字段安装态 smoke（SMOKE-core-452～453）

> 这组用例验证本提案 flow-marker-timestamps 已在本机全局安装态中以 0.16.44 的身份生效。完整行为已由仓库内 UT-S24-42～46、UT-S09-568～571、ST-S09-225 覆盖；这里只在安装态重复 Team 时间线直接依赖的路径：全局 CLI 的 `next --auto` 首次批准写 `approved_at`，`merge` 首次合并（有无 delta）写 `started_at`。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.44'`，SMOKE-core-452 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.44` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载；全部写入只在 `mktemp -d` 一次性项目与项目外临时目录内进行，结束即删除。环境变量一律使用 `OPENLOGOS_FMT_` 前缀。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-452 | 安装态版本、制品身份与随包内容 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 读取全局包内 `spec/flow-spec.md`、`spec/cli-json-output.md` | ① `--version` 等于 `0.16.44`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ `flow-spec.md` 的「plan 门放行写入的 `PLAN_APPROVED` 内容」一节含「写入方内容约定」，`cli-json-output.md` 的「SPEC_MERGED 结构（结构化事实源）」含 `started_at` | 记录命令、输出与路径；判 fail 并停止其余用例 |
| SMOKE-core-453 | 全局 CLI 写入批准时间与合并开始时间 | 两个独立的一次性 git 项目甲、乙，各按下文「夹具准备」进入 launched 并建立提案：甲的 slug 为 `fmt-a`，乙的 slug 为 `fmt-b` | 甲：① 记录 t0 后执行 `openlogos next --auto --format json`，读取 `logos/changes/fmt-a/PLAN_APPROVED`；② 写入 `deltas/prd/1-product-requirements/core-01-requirements.md`（一个 `## ADDED —` 段）并勾选 `[delta]`，执行 `openlogos merge fmt-a --format json`，读取 `logos/changes/fmt-a/SPEC_MERGED`；③ delta 不变再次执行 `openlogos merge fmt-a --format json`。乙：④ 记录 t1 后执行 `openlogos merge fmt-b --format json`，读取 `logos/changes/fmt-b/SPEC_MERGED` | ① 退出码 0、`proposal_step` 派生为 `delta-writing`；`PLAN_APPROVED` 为一行 JSON，`schema=="openlogos/plan-approved@1"`，`approved_at` 为带时区的 ISO 8601 且不早于 t0；② 退出码 0、`result=="merged"`，`SPEC_MERGED.type=="merge_complete"`，`approved_at` ≤ `started_at` ≤ `completed_at`；③ `result=="already-merged"`，`SPEC_MERGED` 字节不变；④ 退出码 0、`result=="merged"`，`SPEC_MERGED.type=="merge_complete"`、`merge_baseline.targets` 为 `[]`，t1 ≤ `started_at` ≤ `completed_at` | 同上，另保留一次性项目中的 `PLAN_APPROVED` 与 `SPEC_MERGED` 副本 |

**SMOKE-core-453 夹具准备**（沿用 0.16.43 安装态 runner `scripts/smoke-merged-target-protection.js` 的一次性项目做法）：

1. 在 `mktemp -d` 目录中以全局 CLI 执行 `openlogos init fmt-<甲|乙> --locale zh --ai-tool claude-code`。
2. 不执行 `openlogos launch`（单模块 initial 项目的 launch 要求已有验收 PASS，一次性项目不具备）：直接把临时目录内 `logos/logos-project.yaml` 的 `lifecycle` 改为 `launched`。
3. 建立测试规格：写入 `logos/resources/test/core-S01-test-cases.md`，含一个用例表，表格 ID 列登记具体用例 `UT-S01-01`（与 0.16.43 runner 的 `mergedProject` 相同）。
4. `git init`、`git add -A`、`git commit` 建立初始提交。
5. 甲：执行 `openlogos change fmt-a`，把 `logos/changes/fmt-a/proposal.md` 写成已脱模板的内容（含 `## 复用测试 ID` 小节，一行 `- UT-S01-01 — 回归覆盖`），`tasks.md` 写为 `## [delta]` 下一条未勾选的需求文档 delta 任务加空 `## [code]`；不写 delta、不写 `PLAN_APPROVED`（此时 `proposal_step` 为 `ready-to-delta`）。
6. 乙：执行 `openlogos change fmt-b`，`proposal.md` 写成已脱模板的内容（同样含 `## 复用测试 ID` 小节引用 `UT-S01-01`），`tasks.md` 只有空 `## [code]`；写入 `logos/changes/fmt-b/PLAN_APPROVED` 为 `{}`（与 0.16.43 runner 的合并夹具相同）。
7. 全部命令显式带对应 slug；甲的重跑沿用 `fmt-a`。

两份提案都有空 `## [code]`，CLI 判定需要代码；第 3、5、6 步提供合并准入要求的测试 ID 证据（复用已合并测试规格中的 `UT-S01-01`），否则 `merge` 会以 `code_change_requires_real_test_ids` 拒绝。乙仍是无 delta 提案。

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除。
- **不得**触碰以下对象：本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置与 `logos/logos-project.yaml`；本仓 `logos/resources/`（结果账本除外）、本仓 `.claude/settings.json`、本仓 git 分支、tag 与工作区；本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；skip 行不声明 `target_environment`。

### 三、追溯与覆盖

- Team 需求：openlogos #24；功能规格：§2.124。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.44 本机测试环境发布（flow-marker-timestamps）」。
- 仓库内对应用例：
  - SMOKE-core-452：随包规范的读回（无对应仓库用例，身份核对沿用通用方案）；
  - SMOKE-core-453：UT-S24-37、UT-S09-568、UT-S09-569、ST-S09-225。

### 四、自动化与证据要求

- runner 为 `scripts/smoke-flow-marker-timestamps.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行，显式分派 SMOKE-core-452～453。
- 入口判断次序与此前各版安装态 runner 相同：宿主指定的 `OPENLOGOS_SMOKE_ENV` 不是 `test` 时写显式 skip；适用窗口为活跃变更是本提案或 `OPENLOGOS_FMT_SMOKE=1`；没有本提案在 test 的成功部署记录时写显式 skip，有记录而回执与候选不符时判 fail。
- 子进程在独立进程组中运行，每次限时 120 秒（`OPENLOGOS_FMT_SMOKE_CHILD_TIMEOUT_MS` 只能缩短），超时、信号、启动错误与非预期退出码都判 fail，不重试；失败记录保留每条命令的参数与完整输出。
- 身份用例 SMOKE-core-452 失败时，其余用例不执行，各写一条失败记录。
