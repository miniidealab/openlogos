## ADDED — OpenLogos 0.16.49 正文标题重定位越界安装态 smoke（SMOKE-core-462～463）

> 这组用例验证本提案 delta-heading-depth-guidance 已在本机全局安装态中以 0.16.49 的身份生效。完整行为由仓库内 UT-S35-251～259、ST-S35-41～42 覆盖；这里只在安装态重复用户最直接感知的路径：
> - 随包的 change-writer 技能就是本次提交的版本，含新写法；
> - 全局 CLI 对 #35 原例报违规而不崩溃、merge 拒绝，改用整文件封装后受理。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.49'`。SMOKE-core-462 断言它与以下三者相等：全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）。只有关系式相等而版本不是 `0.16.49` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。全部写入只在 `mktemp -d` 一次性项目与项目外临时目录内进行，结束即删除。环境变量一律使用 `OPENLOGOS_DHD_` 前缀。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-462 | 安装态版本、制品身份与随包 change-writer 技能 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 从入口 realpath 向上定位包根（含 `package.json` 且 `name` 为 `@miniidealab/openlogos`），读取包根 `asset-manifest.json` 并以包内校验器重算；③ 读取包内 `skills/change-writer/SKILL.md` 与 `skills/change-writer/SKILL.en.md`，与本仓部署请求提交（账本记录的 ref）中的同名文件（`git show <ref>:skills/change-writer/SKILL.md`、`git show <ref>:skills/change-writer/SKILL.en.md`）比较；④ 在包内中文技能中取「canonical 输出模板」一节的模板围栏 | ① `--version` 等于 `0.16.49`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 两组文件逐字节一致；中文技能含「正文标题层级与新建整篇文档（delta-heading-depth-guidance）」一节，英文技能含「Body heading levels and new whole documents」一节；④ 模板围栏内第一个标题为 `## 场景目标`，围栏内没有 H1 标题 | 记录命令、输出与路径；判 fail 并停止其余用例 |
| SMOKE-core-463 | 全局 CLI 对 #35 原例报违规而不崩溃 | 一次性 git 项目：以全局 `openlogos init dhd --locale zh` 建立；直接把 `logos/logos-project.yaml` 中模块的 `lifecycle` 设为 `launched`；初始提交；执行 `openlogos change dhd-demo`，再把提案 `proposal.md` 与 `tasks.md` 写成 change-lint 可通过的最小形态（填实各 canonical 段、`[delta]` 只登记下述一个文件、不含 `[deploy]` 段并声明无需部署），写入 delta 之前先跑一次 `openlogos change-lint --slug dhd-demo --format json`，断言 exit 0 且 `data.pass=true` 作为夹具自检（不通过判 fail 并注明夹具问题，delta-r1 F3）；然后在提案 `deltas/prd/1-product-requirements/core-02-new.md` 写入 #35 原例（首行 `## ADDED — 某需求文档`，正文 `# 某需求文档`、一段文字、`##### 正常：登录成功`、一段文字），并在 `tasks.md` 的 `[delta]` 登记该文件 | ① `openlogos change-lint --slug dhd-demo --format json`；② `openlogos merge dhd-demo --format json`；③ 把该 delta 改为整文件封装（首行 `## ADDED — logos/resources/prd/1-product-requirements/core-02-new.md（新文件，整文件）`，正文不变）后再跑 `openlogos change-lint --slug dhd-demo --format json` | ① exit 2；stdout 可解析为 success envelope，`data.violations` 含 `delta_heading_too_deep`，其 `path` 指向该 delta；stderr 不含未捕获异常堆栈；② exit 1，stderr 含 `[delta_heading_too_deep]` 与 `MERGE_ADMISSION_REJECTED`；`logos/resources/prd/1-product-requirements/core-02-new.md` 不存在，提案目录无 `SPEC_MERGED`；③ exit 0、`data.pass=true`、`data.violations` 为空（证明整文件封装确实被受理，而不只是两个违规码消失） | 同上，另保留一次性项目中的 delta、三次命令的 stdout / stderr 与退出码 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；失败时先把证据写入结果行，再清理。
- **不得**触碰：
  - 本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置、本仓登记表与 `logos/logos-project.yaml`；
  - 本仓 `logos/resources/`（结果账本除外）、本仓 `.claude/settings.json`；
  - 本仓 git 分支、tag 与工作区；
  - 本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有实际执行的结果行才带 `target_environment="test"`；skip 行与被前置失败阻断的行不声明 `target_environment`。

### 三、追溯与覆盖

- Team 需求：openlogos #35、#36；功能规格：§2.129；需求：AC-LINT-HEAD-08；场景：S35 EX-35H.1、EX-35H.8（`core-S35-change-lint.md`）。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.49 本机测试环境发布（delta-heading-depth-guidance）」。
- 仓库内对应用例：SMOKE-core-462 对应 UT-S35-259；SMOKE-core-463 对应 UT-S35-251、UT-S35-258、ST-S35-41。

### 四、自动化与证据要求

- runner 为 `scripts/smoke-delta-heading-depth.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行，显式分派 SMOKE-core-462～463。以下沿用 0.16.48 runner（`scripts/smoke-cursor-heredoc-redirect.js`）：
  - 入口探测与部署身份核验（回执 ref 与账本 `ref_requested` 一致）；
  - 子进程限时：120 秒，`OPENLOGOS_DHD_SMOKE_CHILD_TIMEOUT_MS` 只能缩短；
  - 严格时间判定；
  - 失败证据：命令轨迹，夹具文件副本在清理前写入。
- 入口判断次序与此前各版安装态 runner 相同：
  1. 宿主指定的 `OPENLOGOS_SMOKE_ENV` 不是 `test` 时，写显式 skip；
  2. 适用窗口为：活跃变更是本提案，或 `OPENLOGOS_DHD_SMOKE=1`；
  3. 没有本提案在 test 的成功部署记录时写显式 skip；有记录而回执与候选不符时判 fail。
- 身份用例 SMOKE-core-462 失败时，SMOKE-core-463 不执行，写一条失败记录（不声明目标环境）。
- 两条用例不限平台：只调用全局 CLI 与读取文件，不依赖宿主 shell 语义。
