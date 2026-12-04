## ADDED — OpenLogos 0.16.46 已配置门禁登记表只读命令放行安装态 smoke（SMOKE-core-456～457）

> 这组用例验证本提案 guard-readonly-registry-access 已在本机全局安装态中以 0.16.46 的身份生效。完整行为由仓库内 UT-S09-579～584、ST-S09-227 覆盖；这里只在安装态重复用户最直接感知的路径：全局 CLI `openlogos sync` 部署到一次性项目的 guard 副本，对 Team #30 的原始误拒命令放行，对写入登记表的命令仍然拒绝。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.46'`。SMOKE-core-456 断言它与以下三者相等：全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）。只有关系式相等而版本不是 `0.16.46` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。全部写入只在 `mktemp -d` 一次性项目与项目外临时目录内进行，结束即删除；对写入登记表的命令只做 hook 判定，不执行。环境变量一律使用 `OPENLOGOS_GRA_` 前缀。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-456 | 安装态版本、制品身份与随包内容 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 从入口 realpath 向上定位包根（含 `package.json` 且 `name` 为 `@miniidealab/openlogos`），读取包根下 `spec/pretooluse-guard.md` 的「保护范围变更的宿主原生审批（C14）」；按包根 `asset-manifest.json` 登记的路径 `claude-plugin-template/bin/guard-check` 读取随包 guard（打包时源码 `plugin/` 被复制为 `claude-plugin-template/`，包内没有 `plugin/bin/`） | ① `--version` 等于 `0.16.46`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 规范含「保守回退」与「普通参数」字样；随包 guard 存在、清单登记的 SHA-256 与文件一致。它的行为以 SMOKE-core-457 的结论为准 | 记录命令、输出与路径；判 fail 并停止其余用例 |
| SMOKE-core-457 | 全局 CLI sync 部署的 guard 对只读命令放行、写入仍拒绝 | 一次性 git 项目：以全局 `openlogos init gra --locale zh --ai-tool claude-code` 建立，直接把 `logos/logos-project.yaml` 的 `lifecycle` 设为 `launched`（不执行 launch）；写入已配置门禁的合法登记表（`test` 环境含 `require_release_pass: true`，`proposal_default_env: test`）；执行全局 `openlogos sync` 后初始提交 | 以项目内 `.claude/openlogos/bin/guard-check` 为 hook（`tool_name=Bash`，`permission_mode=default`）逐条判定：① `grep -n proposal_default_env logos/environments.yaml 2>/dev/null`；② `openlogos env show test 2>&1 \| head -3; grep -n x logos/environments.yaml`；③ `cat logos/environments.yaml > <项目外临时文件>`；④ `printf x >\| logos/environments.yaml`；⑤ `sed -i '' 's/true/false/' logos/environments.yaml`；⑥ `tool_name=PowerShell` 判定 `"x" *> logos/environments.yaml`。①放行后在项目根实际执行一次 | ①～③ 宿主可直接执行：exit 0，stdout 不含 `permissionDecision`，stderr 为空；① 实际执行输出含 `proposal_default_env: test`；④～⑥ exit 2，stderr 含「部署门禁配置受保护」；全程登记表 SHA-256 不变 | 同上，另保留一次性项目中的登记表与 hook 输入、输出副本 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除。
- **不得**触碰：
  - 本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置、本仓登记表与 `logos/logos-project.yaml`；
  - 本仓 `logos/resources/`（结果账本除外）、本仓 `.claude/settings.json`；
  - 本仓 git 分支、tag 与工作区；
  - 本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有实际执行的结果行才带 `target_environment="test"`；skip 行与被前置失败阻断的行不声明 `target_environment`。

### 三、追溯与覆盖

- Team 需求：openlogos #30；功能规格：§2.126、§2.95.5；场景：S09 EX-9.83、EX-9.84（`core-S09-change-management.md`）。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.46 本机测试环境发布（guard-readonly-registry-access）」。
- 仓库内对应用例：SMOKE-core-456 对应 UT-S09-584；SMOKE-core-457 对应 UT-S09-579、UT-S09-581、ST-S09-227。

### 四、自动化与证据要求

- runner 为 `scripts/smoke-guard-readonly-registry.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行，显式分派 SMOKE-core-456～457。以下沿用 0.16.45 runner（`scripts/smoke-default-deploy-env.js`）：
  - 入口探测；
  - 子进程限时：120 秒，`OPENLOGOS_GRA_SMOKE_CHILD_TIMEOUT_MS` 只能缩短；
  - 严格时间判定与执行记录口径。
- 入口判断次序与此前各版安装态 runner 相同：
  1. 宿主指定的 `OPENLOGOS_SMOKE_ENV` 不是 `test` 时，写显式 skip；
  2. 适用窗口为：活跃变更是本提案，或 `OPENLOGOS_GRA_SMOKE=1`；
  3. 没有本提案在 test 的成功部署记录时写显式 skip；有记录而回执与候选不符时判 fail。
- 身份用例 SMOKE-core-456 失败时，其余用例不执行，各写一条失败记录（不声明目标环境）。
