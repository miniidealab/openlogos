## ADDED — OpenLogos 0.16.46 本机测试环境发布（guard-readonly-registry-access）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.46`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.45`、提交 `1c8f6531` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.45` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `1c8f6531`（0.16.45） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `1c8f6531`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.45。此时要回到 0.16.45 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 1c8f653153a3ac52505070f34b7e8d9bac2cb551`），并在部署记录中写明。

### 部署目标与授权边界

把已配置门禁登记表的 shell 文本识别收窄装进本机全局安装态（功能规格 §2.126，Team #30）。guard 随全局包分发，经 `openlogos sync` 部署到各项目的 `.claude/openlogos/bin/guard-check` 与 Cursor 插件副本。只有安装新版本并在项目内 sync 后，只读取登记表的命令才不再被误拒。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，提案决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.46 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存（新文件以 `git add -f`），验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.45`；`npm view @miniidealab/openlogos@0.16.46 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.46`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。升版后再改动随包文件（guard 脚本、Cursor 运行时、规范）时，须重新 `npm run build` 并执行 `node cli/scripts/build-asset-manifest.mjs`。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.46]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：登记表配置了部署门禁后，只读取它的 shell 命令（带 `2>/dev/null`、`2>&1`，或把内容重定向到其他文件）不再被 guard 当作写入拒绝。guard 改为先识别引号与完整重定向操作符、再按命令段判定，重定向只在目标为登记表时才算写入。Claude Code 与 Cursor 同口径（#30）。
   - **安全**：所有可确定写入、移动、删除登记表的形态仍被拒绝。heredoc 正文、命令替换中提到登记表，或写入目标含变量、通配时，按整条命令保守拒绝。
   - **接入提示**：升级后须在各项目执行 `openlogos sync`，更新项目内的 guard 副本。

### 源码回归范围

本仓已开启分层验收（简易档），提案级测试职责由 `openlogos verify` 承担，部署脚本不跑测试（delta-r1 F5）。升版后、部署前只做以下检查，不另行裸跑全量 `npm test`：

- **构建与制品**：`cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`，随后执行 `node cli/scripts/build-asset-manifest.mjs` 重算随包清单，确认工作区中 `cli/asset-manifest.json` 与随包文件一致。
- **提案测试**：交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试，包括：
  - 本提案用例 UT-S09-579～584、ST-S09-227；
  - 主链路用例；
  - 本提案验收集合里断言具体版本号、随升版更新期望值的用例。

  `plan.gate_block` 不为空时先按它修正提案。然后由 `openlogos verify` 给出提案级 PASS（部署前置第 1 条）。
- **全量回归**：需要发布级全量证据时（如准备公开发布），按 verify 的授权规则另行运行 `openlogos verify --release`。test 环境未配置 `require_release_pass`，本次部署不以它为前置。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.46`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期读回：
   - `.claude/openlogos/bin/guard-check` 与全局包内的 guard 逐字节一致。定位方法（delta-r1 F1）：从已核验的全局入口 realpath 向上找到包根（含 `package.json` 且 `name` 为 `@miniidealab/openlogos` 的目录），按包根下 `asset-manifest.json` 登记的路径 `claude-plugin-template/bin/guard-check` 读取。打包时源码目录 `plugin/` 被复制为 `claude-plugin-template/`，包内没有 `plugin/bin/`；
   - `logos/spec/pretooluse-guard.md` 与根 `spec/pretooluse-guard.md` 逐字节一致；
   - 根 `AGENTS.md`、`CLAUDE.md`、`.claude/settings.json` 与 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **本仓实测**：sync 后在本仓以 Bash 执行一次 `grep -n proposal_default_env logos/environments.yaml 2>/dev/null`，应不被 guard 拒绝并输出 `proposal_default_env: test`；结果写入部署记录。
4. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
5. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.46 已配置门禁登记表只读命令放行安装态 smoke（SMOKE-core-456～457）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.46`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：
  1. 先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对；
  2. 再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装；
  3. 回退后在本仓执行 `openlogos sync`，使项目内 guard 副本回到 0.16.45。此后只读取登记表的命令恢复为按整条命令判定，即又会被误拒。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：登记表、guard 状态与提案标记的结构不变。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改 RunLogos。

### 追溯

- Team 需求：openlogos #30。
- 规格依据：功能规格 §2.126、§2.95.5；`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」；提案决策 C01～C05。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.46 已配置门禁登记表只读命令放行安装态 smoke（SMOKE-core-456～457）」。
