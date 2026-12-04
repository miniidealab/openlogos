## ADDED — OpenLogos 0.16.42 hook 宿主等价行、技能与 vitest 入口安装态 smoke（SMOKE-core-446～448）

> 这组用例验证本提案 fix-hook-skill-vitest-e2big 已在本机全局安装态中以 0.16.42 的身份生效。完整行为已由仓库内 UT-S01-150、UT-S08-101、UT-S09-553、UT-S13-470 覆盖；这里只在安装态重复用户最直接感知的路径：全局 CLI 的 `sync` 遇到 RunLogos launcher 不再重复追加；全局包内的技能与规范不再要求已废止的规格闭包；按全局包内模板写的 vitest 入口遇到 E2BIG 时回退。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.42'`，SMOKE-core-446 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.42` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载；全部写入只在 `mktemp -d` 一次性项目与项目外临时目录内进行，结束即删除。环境变量一律使用 `OPENLOGOS_FHSV_` 前缀。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-446 | 安装态版本、制品身份与随包内容 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 读取全局包内 `skills/change-writer/SKILL.md`、`spec/change-management.md` 与 `spec/test-results.md` | ① `--version` 等于 `0.16.42`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 技能没有「S39：按触达目标形成规格闭包（baseline-on-touch）」一节，不含 `baseline_closure:`；「S39 场景 CREATE canonical 模板与结构 lint 收据」的「强制适用」以「delta 新建场景文档」为条件；`spec/change-management.md`「生产端完成条件」不含 `baseline_closure`；`spec/test-results.md`「Node 入口（vitest）」代码块与本仓同名小节逐字相同，含 `result.error.code === 'E2BIG'` | 停止后续完成流程，保留证据，按部署方案回退或回流修复 |
| SMOKE-core-447 | 全局 CLI 的 sync 遇到 RunLogos launcher 不再重复追加 | 一次性项目，全局 `openlogos init --ai-tool claude-code` 建立；按 RunLogos 的做法把 `.claude/settings.json` 的 SessionStart 整段改写为 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"` 一条 | 分三臂，每臂执行两次全局 `openlogos sync`：① 写入 launcher 文件；② 写入 launcher 文件，SessionStart 末尾另加一个只含 OpenLogos 现行行的分组；③ 不写 launcher 文件 | ① 两次 sync 后 SessionStart 都只有 launcher 一条；② 第一次 sync 后只剩 launcher 一条，那个分组被删除；③ launcher 行保留，OpenLogos 标准分组被追加且唯一；三臂的第二次 sync 都零变化 | 同上 |
| SMOKE-core-448 | 按全局包内模板写的 vitest 入口遇到 E2BIG 时执行原测试命令 | 一次性 vitest 项目（vitest 取自本仓 `cli/node_modules`，只读链接）；入口取全局包内 `spec/test-results.md`「Node 入口（vitest）」代码块原文，只替换开头的项目配置常量并把 `LENGTH_LIMIT` 调大；原测试命令配置为启动记录程序（记录后转交 vitest） | 清单 `["UT-X01-1"]`；入口环境中另有 6 个各 100,000 字符的填充变量（每个低于 Linux 单个环境字符串 128 KiB 的上限），PATH 上的假 `openlogos select-tests` 返回 `narrowed=true` 与一份 JSON 长度约 600,000 字符的文件列表（输出低于入口读取输出的 1 MiB 缓冲上限；收窄启动的环境合计约 1.2 MB，超过 macOS 1 MiB 总量上限；选中文件变量单个超过 Linux 128 KiB 上限，只有收窄启动携带它） | 入口以 0 退出；启动记录恰有一条，其中没有 `OPENLOGOS_SELECTED_TEST_FILES`；项目的全部测试用例都执行。Windows 上不构造本用例，写带原因的平台跳过 | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除。
- **不得**触碰以下对象：本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置与 `logos/logos-project.yaml`；本仓 `logos/resources/`（结果账本除外）、本仓 `.claude/settings.json`、本仓 git 分支、tag 与工作区；本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；skip 行不声明 `target_environment`。

### 三、追溯与覆盖

- Team 需求：openlogos #21、#23、#25；功能规格：§2.105.4、§2.112.7。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.42 本机测试环境发布（fix-hook-skill-vitest-e2big）」。
- 仓库内对应用例：
  - SMOKE-core-446：UT-S09-553；
  - SMOKE-core-447：UT-S01-150、UT-S08-101；
  - SMOKE-core-448：UT-S13-470。

### 四、自动化与证据要求

- runner 为 `scripts/smoke-fix-hook-skill-vitest-e2big.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行，显式分派 SMOKE-core-446～448。
- 入口判断次序与此前各版安装态 runner 相同：宿主指定的 `OPENLOGOS_SMOKE_ENV` 不是 `test` 时写显式 skip；适用窗口为活跃变更是本提案或 `OPENLOGOS_FHSV_SMOKE=1`；没有本提案在 test 的成功部署记录时写显式 skip，有记录而回执与候选不符时判 fail。
- 子进程在独立进程组中运行，每次限时 120 秒（`OPENLOGOS_FHSV_SMOKE_CHILD_TIMEOUT_MS` 只能缩短），超时、信号、启动错误与非预期退出码都判 fail，不重试；失败记录保留每条命令的参数与完整输出。
- 身份用例 SMOKE-core-446 失败时，其余用例不执行，各写一条失败记录。
