## MODIFIED — OpenLogos 0.15.20 verify / smoke / guard 修复与 merge 增量修正安装态 smoke（SMOKE-core-226～230） > 三、追溯与覆盖

- 功能规格：§2.7、§2.75.1、§2.48.5、§2.84.3「增量修正路径的状态声明」、§2.69.4。
- 根规范：`spec/pretooluse-guard.md`「Bash 非 git 回落的复合命令逐段判定」。
- 场景：S13 EX-9.1、S19 EX-19.7 / EX-19.8、S09-F EX-9F.32～EX-9F.38、S09 EX-9.47、S11「已合并提案的增量修正只读投影」。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.15.20 发布方案（verify / smoke / guard 修复与 merge 增量修正，本地全局）」。
- 验收标准映射（来源提案 verify-smoke-guard-fixes-0-15-20）：1、2 → SMOKE-core-227；4 → SMOKE-core-228；5 → SMOKE-core-229；6 → SMOKE-core-230 ④；7 → SMOKE-core-226。merge 增量修正 → SMOKE-core-230 ①～③。
- 仓库内对应用例：UT-S13-81～UT-S13-88、ST-S13-23～ST-S13-24、UT-S19-51～UT-S19-56、ST-S19-23～ST-S19-24、UT-S09-448～UT-S09-458、ST-S09-202～ST-S09-204；版本身份 `UT-S19-46` / `UT-S19-49`。
- EX 编号说明（default-deploy-env-and-spec-debt，功能规格 §2.125.5）：本节（含章节导语）引用的 EX-9.x 均指 `core-S09-change-lifecycle.md`「S09 已合并提案的增量修正时序」；S09 的 EX 编号在两份场景文档中曾各取一组，引用时以此为准。

## MODIFIED — OpenLogos 0.16.15 guard 后台记录收敛与 merge 基线写入安装态 smoke（SMOKE-core-312～314） > 三、追溯与覆盖

- 场景：S09-F Step 63→64（SMOKE-core-314 ①～③）、Step 29 与 Step 65、EX-9F.46（SMOKE-core-314 ④⑤）；S09「S09 已合并提案的增量修正时序」Step 1～4、EX-9.46（SMOKE-core-313）。需求：`core-01-requirements.md`「guard 以版本控制内容为保护对象需求」AC-GUARD-VCS-08、AC-GUARD-VCS-29。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.15 本机测试环境发布（release-0-16-15）」。
- 仓库内对应用例：UT-S09-488（对应 SMOKE-core-312 的 merge 写法检查）；ST-S09-217（对应 SMOKE-core-313）；ST-S09-210、ST-S09-214、ST-S09-216（对应 SMOKE-core-314）。
- EX 编号说明（default-deploy-env-and-spec-debt，功能规格 §2.125.5）：本节（含章节导语）引用的 EX-9.x 均指 `core-S09-change-lifecycle.md`「S09 已合并提案的增量修正时序」；S09 的 EX 编号在两份场景文档中曾各取一组，引用时以此为准。

## ADDED — OpenLogos 0.16.45 提案默认环境即默认部署安装态 smoke（SMOKE-core-454～455）

> 这组用例验证本提案 default-deploy-env-and-spec-debt 已在本机全局安装态中以 0.16.45 的身份生效。完整行为已由仓库内 UT-S09-573～578、ST-S09-226 覆盖；这里只在安装态重复用户最直接感知的路径：全局 CLI 的 `openlogos change` 按提案默认环境预填部署，英文提案的部署决定被一致性检查识别。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.45'`，SMOKE-core-454 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.45` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载；全部写入只在 `mktemp -d` 一次性项目与项目外临时目录内进行，结束即删除。环境变量一律使用 `OPENLOGOS_DDE_` 前缀。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-454 | 安装态版本、制品身份与随包内容 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 读取全局包内 `spec/environments.md` §13.1、`spec/cli-json-output.md`、`skills/change-writer/SKILL.md` | ① `--version` 等于 `0.16.45`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ §13.1 写明「新提案默认需要部署到这个环境」，`cli-json-output.md` 含 `VERIFY_PROPOSAL_BUSY`，change-writer「部署决定与提案默认部署环境」不含「默认值不参与」 | 记录命令、输出与路径；判 fail 并停止其余用例 |
| SMOKE-core-455 | 全局 CLI 的脚手架预填与英文部署决定 | 两个一次性 git 项目：甲以全局 `openlogos init dde-a --locale zh --ai-tool claude-code` 建立，乙以 `--locale en` 建立；两者都直接把 `logos/logos-project.yaml` 的 `lifecycle` 设为 `launched`（不执行 launch），写入合法登记表（含 test 环境与 `proposal_default_env: test`），建测试规格登记 `UT-S01-01` 后初始提交 | 甲：① `openlogos change dde-a`，读取 `proposal.md`、`tasks.md`；② 删除登记表中的 `proposal_default_env` 后 `openlogos change dde-a2`（另一提案前先删 guard 或改为新项目）读取模板。乙：③ `openlogos change dde-b` 读取模板；④ 把「Deployment required」改为 `no`、「Deployment reason」写明理由并补齐其余字段，保留预填 `[deploy]`，执行 `openlogos change-lint --format json`；⑤ 删除 `[deploy]` 段后再执行 | ① 「是否需要部署：是」「影响环境：test」，`tasks.md` 含 `## [deploy]`；② 模板为「是 / 否」占位、无 `[deploy]` 段；③ 「Deployment required: yes」「Affected environments: test」，含 `## [deploy]`；④ 部署一致性判冲突、退出码 2；⑤ 部署一致性无违规 | 同上，另保留一次性项目中的 `proposal.md`、`tasks.md` 副本 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除。
- **不得**触碰：本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置、本仓登记表与 `logos/logos-project.yaml`；本仓 `logos/resources/`（结果账本除外）、本仓 `.claude/settings.json`、本仓 git 分支、tag 与工作区；本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有实际执行的结果行才带 `target_environment="test"`；skip 行与被前置失败阻断的行不声明 `target_environment`。

### 三、追溯与覆盖

- Team 需求：openlogos #28、#29；功能规格：§2.125；决策 D16。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.45 本机测试环境发布（default-deploy-env-and-spec-debt）」。
- 仓库内对应用例：SMOKE-core-454：UT-S09-578；SMOKE-core-455：UT-S09-573、UT-S09-574、UT-S09-575、ST-S09-226。

### 四、自动化与证据要求

- runner 为 `scripts/smoke-default-deploy-env.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行，显式分派 SMOKE-core-454～455；入口探测、子进程限时（120 秒，`OPENLOGOS_DDE_SMOKE_CHILD_TIMEOUT_MS` 只能缩短）、严格时间判定与执行记录口径沿用 0.16.44 runner（`scripts/smoke-flow-marker-timestamps.js`）。
- 入口判断次序与此前各版安装态 runner 相同：宿主指定的 `OPENLOGOS_SMOKE_ENV` 不是 `test` 时写显式 skip；适用窗口为活跃变更是本提案或 `OPENLOGOS_DDE_SMOKE=1`；没有本提案在 test 的成功部署记录时写显式 skip，有记录而回执与候选不符时判 fail。
- 身份用例 SMOKE-core-454 失败时，其余用例不执行，各写一条失败记录（不声明目标环境）。
