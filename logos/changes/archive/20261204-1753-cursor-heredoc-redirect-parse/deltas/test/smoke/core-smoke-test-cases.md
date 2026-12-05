## ADDED — OpenLogos 0.16.48 Cursor 活跃提案下的 shell 重定向识别安装态 smoke（SMOKE-core-460～461）

> 这组用例验证本提案 cursor-heredoc-redirect-parse 已在本机全局安装态中以 0.16.48 的身份生效。完整行为由仓库内 UT-S09-592～599、ST-S09-229 覆盖；这里只在安装态重复用户最直接感知的路径：
> - 随包的 Cursor 运行时就是本次提交的版本；
> - 经全局 CLI 部署到 Cursor 项目的运行时放行 #33 原例，写向提案范围外的重定向与交给 shell 的正文仍被拒绝。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.48'`。SMOKE-core-460 断言它与以下三者相等：全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）。只有关系式相等而版本不是 `0.16.48` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。全部写入只在 `mktemp -d` 一次性项目与项目外临时目录内进行，结束即删除。环境变量一律使用 `OPENLOGOS_CHR_` 前缀。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-460 | 安装态版本、制品身份与随包 Cursor 运行时 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 从入口 realpath 向上定位包根（含 `package.json` 且 `name` 为 `@miniidealab/openlogos`），读取包根 `asset-manifest.json` 并以包内校验器重算；③ 读取包内 `cursor-plugin-template/hooks/runtime.cjs`，与本仓部署请求提交（账本记录的 ref）中的 `plugin-cursor/hooks/runtime.cjs`（`git show <ref>:plugin-cursor/hooks/runtime.cjs`）比较；④ 读取包内 `spec/pretooluse-guard.md` | ① `--version` 等于 `0.16.48`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 两者逐字节一致；④「事件字段归一化」一节含「有活跃提案时的重定向识别」条目，且该条目带「来源变更 cursor-heredoc-redirect-parse」字样 | 记录命令、输出与路径；判 fail 并停止其余用例 |
| SMOKE-core-461 | 全局 CLI 部署的 Cursor 运行时放行 #33 原例、拒绝越界写入 | 一次性 git 项目：以全局 `openlogos init chr --locale zh --ai-tool cursor` 建立；直接把 `logos/logos-project.yaml` 中模块的 `lifecycle` 设为 `launched`；初始提交；执行 `openlogos change chr-demo`（写出 `proposal.md` 与 `tasks.md`，无批准标记，`proposal_step` 为 `ready-to-delta`）；再执行全局 `openlogos sync` | ① 读取 sync 后项目内 `.cursor/hooks/openlogos-runtime.cjs` 与 `.cursor/hooks/openlogos-guard-post.cjs`，前者与包内 `cursor-plugin-template/hooks/runtime.cjs` 比较；加载该部署副本，以其导出的 `readSessionState(<项目根>)` 读回阶段；② 以 `node .cursor/hooks/openlogos-runtime.cjs shell` 子进程、stdin 传 hook JSON（`hook_event_name: "beforeShellExecution"`、`workspace_roots: [<项目根>]`），依次判定：(1) #33 原例，`cwd` 为项目根；(2) `python3 - <<'EOF' > src/x.txt`（正文同原例），`cwd` 为项目根；(3) `python3 - <<'EOF' \| bash`，正文 `print("echo x > src/a")`，`cwd` 为项目根；(4) `python3 - <<'EOF' > tasks.md`（正文同原例），`cwd` 为 `logos/changes/chr-demo`；③ 读取项目 `src/` 与 `logos/changes/chr-demo/` 的文件列表 | ① 两个文件都存在，运行时与包内副本逐字节一致；读回的 `proposalStep` 为 `ready-to-delta`（不是则判 fail，不发送事件）；② (1) stdout `{"permission":"allow"}`、退出码 0；(2) `permission` 为 deny、退出码 2，`user_message` 含 `chr-demo`、`ready-to-delta` 与 `src/x.txt`；(3) deny、退出码 2；(4) allow、退出码 0；③ hook 只给结论、不执行命令，两处文件列表与操作前相同 | 同上，另保留一次性项目中的 hook 输入、四次输出副本与 `.cursor/hooks.json` |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；失败时先把证据写入结果行，再清理。
- **不得**触碰：
  - 本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置、本仓登记表与 `logos/logos-project.yaml`；
  - 本仓 `logos/resources/`（结果账本除外）、本仓 `.claude/settings.json`；
  - 本仓 git 分支、tag 与工作区；
  - 本机全局 prefix 与用户级配置（含 Cursor 用户配置）。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有实际执行的结果行才带 `target_environment="test"`；skip 行与被前置失败阻断的行不声明 `target_environment`。

### 三、追溯与覆盖

- Team 需求：openlogos #33；功能规格：§2.128；场景：S09 EX-9.95、EX-9.96、EX-9.97、EX-9.98（`core-S09-change-management.md`）。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.48 本机测试环境发布（cursor-heredoc-redirect-parse）」。
- 仓库内对应用例：SMOKE-core-460 为安装态身份用例，对应 ST-S09-229 所用的部署布局；SMOKE-core-461 对应 UT-S09-592、UT-S09-593、UT-S09-595、UT-S09-597、ST-S09-229。

### 四、自动化与证据要求

- runner 为 `scripts/smoke-cursor-heredoc-redirect.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行，显式分派 SMOKE-core-460～461。以下沿用 0.16.47 runner（`scripts/smoke-bundle-assets-decision-sync.js`）：
  - 入口探测；
  - 子进程限时：120 秒，`OPENLOGOS_CHR_SMOKE_CHILD_TIMEOUT_MS` 只能缩短；
  - 严格时间判定；
  - 失败证据：命令轨迹含 stdin 输入，夹具文件副本在清理前写入。
- 入口判断次序与此前各版安装态 runner 相同：
  1. 宿主指定的 `OPENLOGOS_SMOKE_ENV` 不是 `test` 时，写显式 skip；
  2. 适用窗口为：活跃变更是本提案，或 `OPENLOGOS_CHR_SMOKE=1`；
  3. 没有本提案在 test 的成功部署记录时写显式 skip；有记录而回执与候选不符时判 fail。
- 身份用例 SMOKE-core-460 失败时，其余用例不执行，各写一条失败记录（不声明目标环境）。
- SMOKE-core-461 的 hook 子进程以当前 Node 执行，只断言判定输出，不执行被判定的命令。直接入口取宿主平台：本机 test 环境为 darwin；在 win32 宿主执行时该用例写显式 skip（不声明目标环境），原因写明直接入口进入 PowerShell 分支。
