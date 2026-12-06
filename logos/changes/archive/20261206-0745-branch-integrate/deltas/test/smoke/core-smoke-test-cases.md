## ADDED — OpenLogos 0.16.51 分支合入安装态 smoke（SMOKE-core-466～467）

> 这组用例验证本提案 branch-integrate 已在本机全局安装态中以 0.16.51 的身份生效。完整行为由仓库内 UT-S44-29～42、ST-S44-06～09 覆盖。这里只在安装态重复用户最直接感知的路径：
> - 随包规范含 §12；
> - 全局 CLI 在一次性仓库中完成一次合入、一次冲突中止与一次来源检查拒绝。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.51'`。SMOKE-core-466 断言它与以下三者相等：全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）。只有关系式相等而版本不是 `0.16.51` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。全部写入只在 `mktemp -d` 一次性仓库与项目外临时目录内进行，结束即删除。环境变量一律使用 `OPENLOGOS_BI_` 前缀。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-466 | 安装态版本、制品身份与随包规范 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id，回执 `ref` 等于账本 `ref_requested` | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 从入口 realpath 向上定位包根（含 `package.json` 且 `name` 为 `@miniidealab/openlogos`），读取包根 `asset-manifest.json` 并以包内校验器重算；③ 读取包内 `spec/branch-sync.md`，与部署请求提交（账本 `ref_requested`）中的 `spec/branch-sync.md` 比较 | ① `--version` 等于 `0.16.51`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 等于入口 realpath；② 包名正确，校验器不报不一致；③ 两者逐字节一致，且含「## 12. 把分支合入当前分支（branch-integrate）」一节 | 记录命令、输出与路径；判 fail 并停止其余用例 |
| SMOKE-core-467 | 全局 CLI 合入、冲突中止与来源检查拒绝 | 一次性 git 仓库：以全局 `openlogos init bi --locale zh` 建立，另写一行内容的 `docs/shared.md`，一起提交到 `main`；从 `main` 分出 `release/1.0.0`、`p/a`、`p/b`、`p/c`：`p/a` 把 `docs/shared.md` 改成 `a`，再在下一次提交中入库归档 `logos/changes/archive/20261206-0900-a/`；`p/b` 把同一行改成 `b`，再入库归档 `20261206-0910-b/`；`p/c` 提交未归档的 `logos/changes/c/proposal.md` | 在 `release/1.0.0` 上依次执行：① `openlogos branch integrate p/a --expect-proposal a --abort-on-conflict --format json`；② `openlogos branch integrate p/b --expect-proposal b --abort-on-conflict --format json`；③ `openlogos branch integrate p/c --format json`；④ 每步之后读取 HEAD、`git status --porcelain` | ① exit 0，`result=integrated`，`introduced_proposals=["a"]`；② exit 2，`result=conflicts`，`aborted=true`，`data.conflicts` 含 `docs/shared.md`，HEAD 等于 ① 之后的 HEAD；③ exit 1，错误信封 `error.code=BRANCH_SOURCE_NOT_INTEGRABLE`、`details.reason=active-proposal`；④ 每步之后工作区干净 | 同上，另保留一次性仓库的 `git log --all --oneline` 与三次命令的 stdout / stderr 与退出码 |

### 二、执行边界

- 全部读写只在一次性仓库、项目外临时目录与受控临时目录内进行，结束即删除；失败时先把证据写入结果行，再清理。
- **不得**触碰：
  - 本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置、本仓登记表与 `logos/logos-project.yaml`；
  - 本仓 `logos/resources/`（结果账本除外）、本仓 `.claude/settings.json`；
  - 本仓 git 分支、tag 与工作区，不在本仓执行 `openlogos branch` 的任何子命令；
  - 本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有实际执行的结果行才带 `target_environment="test"`；skip 行与被前置失败阻断的行不声明 `target_environment`。

### 三、追溯与覆盖

- Team 需求：openlogos #34（第 2 项）；功能规格：§2.131；需求：S44-AC-27；场景：S44「把分支合入当前分支（branch-integrate）」EX-44.19、EX-44.25。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.51 本机测试环境发布（branch-integrate）」。
- 仓库内对应用例：SMOKE-core-467 对应 UT-S44-31、UT-S44-38、ST-S44-06、ST-S44-07。

### 四、自动化与证据要求

- runner 为 `scripts/smoke-branch-integrate.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行，显式分派 SMOKE-core-466～467。以下沿用 0.16.50 runner（`scripts/smoke-external-env-definition.js`）：
  - 入口探测、包名核验与部署身份核验（回执 ref 与账本 `ref_requested` 一致）；
  - 子进程限时：120 秒，`OPENLOGOS_BI_SMOKE_CHILD_TIMEOUT_MS` 只能缩短；
  - 严格时间判定；
  - 失败证据写入方式。
- 子进程环境沿用 0.16.50 runner 的清理规则（含删除继承的 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`）；一次性仓库的 git 身份以子进程环境变量 `GIT_AUTHOR_NAME` 等设置，不读写用户级 git 配置。
- 入口判断次序与此前各版安装态 runner 相同：
  1. 宿主指定的 `OPENLOGOS_SMOKE_ENV` 不是 `test` 时，写显式 skip；
  2. 适用窗口为：活跃变更是本提案，或 `OPENLOGOS_BI_SMOKE=1`；
  3. 没有本提案在 test 的成功部署记录时写显式 skip；有记录而回执与候选不符时判 fail。
- 身份用例 SMOKE-core-466 失败时，SMOKE-core-467 不执行，写一条失败记录（不声明目标环境）。
- 两条用例不限平台：只调用全局 CLI、本机 git 与读取文件。
