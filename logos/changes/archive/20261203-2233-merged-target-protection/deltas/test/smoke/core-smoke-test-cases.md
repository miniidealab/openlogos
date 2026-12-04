## ADDED — OpenLogos 0.16.43 合并目标保护安装态 smoke（SMOKE-core-449～451）

> 这组用例验证本提案 merged-target-protection 已在本机全局安装态中以 0.16.43 的身份生效。完整行为已由仓库内 UT-S09-554～567、ST-S09-224、UT-S11-121 覆盖；这里只在安装态重复用户最直接感知的路径：全局 CLI 的 merge 自动采用可采用的漂移、以 `--restore-drift` 存补丁后按 delta 写回；按全局包初始化的项目中 guard 拒绝直接写合并目标。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.43'`，SMOKE-core-449 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.43` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载；全部写入只在 `mktemp -d` 一次性项目与项目外临时目录内进行，结束即删除。环境变量一律使用 `OPENLOGOS_MTP_` 前缀。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-449 | 安装态版本、制品身份与随包内容 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 读取全局包内 `spec/pretooluse-guard.md`、`spec/agents-md.md`、`skills/change-writer/SKILL.md`、`skills/merge-executor/SKILL.md`、`skills/code-implementor/SKILL.md` | ① `--version` 等于 `0.16.43`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ guard 规范含「合并目标判定（merged-target-protection，规范性）」一节，生成指令规范含「合并后改规格只改 delta 的生成指令」一节，三份技能都含「合并之后改规格只改 delta」一节 | 记录命令、输出与路径；判 fail 并停止其余用例 |
| SMOKE-core-450 | 全局 CLI 的 merge 自动采用与 `--restore-drift` | 一次性 git 项目，全局 `openlogos init --ai-tool claude-code` 建立并 launch；以全局 CLI 建立一个修改根 `spec/demo.md` 的提案并执行 `merge`，此后提案目录写入 `VERIFY_PASS` | ① 读 `SPEC_MERGED`；② 改该目标的 delta，把 `spec/demo.md` 直接改成新合成结果，读 `status --format json` 后执行 `merge --format json`；③ 再次修改该目标的 delta，并把 `spec/demo.md` 直接改为含 delta 之外内容，执行 `merge --format json`；④ 执行 `merge --restore-drift --format json`；⑤ 再执行一次 ④；⑥ delta 不改，只把 `spec/demo.md` 直接改动一行，读 `status --format json` 后执行 `merge --format json` | ① 目标有 `after.git_blob`，`git cat-file -p` 读回字节的 sha256 等于 `after_sha256`；② `spec_amend.blocked_reason` 为 null、`drift_adoptable` 含 `spec/demo.md`；merge 为 `amended`、`drift.adopted` 含该目标；③ 非零退出、`MERGE_AMEND_DRIFT`，message 含 `--restore-drift`，文件字节不变；④ `drift-restored`，主文档等于 ③ 的 delta 的新合成结果，`drift.patches` 所列补丁存在且含 ③ 的直接改动，`VERIFY_PASS` 已清除；⑤ `already-merged`、零写入；⑥ `spec_amend.pending: false`、`blocked_reason: null`、`drift_blocked` 含 `spec/demo.md`；merge 成功、`already-merged`、零写入，文件保留直接改动 | 同上，另保留一次性项目中的 `SPEC_MERGED` 与补丁副本 |
| SMOKE-core-451 | 按全局包初始化的项目中 guard 拒绝直接写合并目标 | 同 SMOKE-core-450 合并后的一次性项目（项目内 guard 由全局包 init 生成） | 以 PreToolUse hook 输入 JSON 调用项目内 guard：① Write `spec/demo.md`；② Write 本提案 `deltas/spec/demo.md`；③ 删除 `SPEC_MERGED` 后再 Write `spec/demo.md` | ① 退出码 2，原因逐字含 `logos/changes/<slug>/deltas/spec/demo.md` 与 `openlogos merge`；② 不因本规则拒绝；③ 不因本规则拒绝 | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除。
- **不得**触碰以下对象：本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置与 `logos/logos-project.yaml`；本仓 `logos/resources/`（结果账本除外）、本仓 `.claude/settings.json`、本仓 git 分支、tag 与工作区；本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；skip 行不声明 `target_environment`。

### 三、追溯与覆盖

- Team 需求：openlogos #26；功能规格：§2.123。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.43 本机测试环境发布（merged-target-protection）」。
- 仓库内对应用例：
  - SMOKE-core-449：UT-S09-565；
  - SMOKE-core-450：UT-S09-554、UT-S09-555、UT-S09-556、UT-S09-557、UT-S11-121；
  - SMOKE-core-451：UT-S09-562。

### 四、自动化与证据要求

- runner 为 `scripts/smoke-merged-target-protection.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行，显式分派 SMOKE-core-449～451。
- 入口判断次序与此前各版安装态 runner 相同：宿主指定的 `OPENLOGOS_SMOKE_ENV` 不是 `test` 时写显式 skip；适用窗口为活跃变更是本提案或 `OPENLOGOS_MTP_SMOKE=1`；没有本提案在 test 的成功部署记录时写显式 skip，有记录而回执与候选不符时判 fail。
- 子进程在独立进程组中运行，每次限时 120 秒（`OPENLOGOS_MTP_SMOKE_CHILD_TIMEOUT_MS` 只能缩短），超时、信号、启动错误与非预期退出码都判 fail，不重试；失败记录保留每条命令的参数与完整输出。
- 身份用例 SMOKE-core-449 失败时，其余用例不执行，各写一条失败记录。
