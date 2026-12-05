## ADDED — OpenLogos 0.16.49 本机测试环境发布（delta-heading-depth-guidance）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、部署前检查、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.49`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.48`、提交 `9bceeaa8` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.48` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `9bceeaa8`（0.16.48） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时依据上一批部署记录（deploy daf06a60）得到的 `test.current_ref` 为 `9bceeaa8aa47086117e8ccd20ffebc5221cce57b`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.48。此时要回到 0.16.48 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 9bceeaa8aa47086117e8ccd20ffebc5221cce57b`），并在部署记录中写明。

### 部署目标与授权边界

把 change-lint 的正文标题重定位越界违规（功能规格 §2.129，Team #35）与 change-writer 的新建文档写法（Team #36）装进本机全局安装态。CLI 修复随全局包立即生效；技能随包的 `skills/change-writer/` 与插件模板分发，各项目执行 `openlogos sync` 后才换上新技能。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，提案决策 C01）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.49 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交；`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认合并后的规格、切片代码与验收报告都已提交、工作区干净。
   - 合并后的规格按本次 `openlogos merge` 给出的规格提交清单 `commit_paths` 以 `git add -f -- <清单>` 暂存；
   - 验收历史以 `git add -f -- logos/resources/verify/history/` 暂存；
   - 不执行无路径参数的 `git add -u` / `git add .`。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.48`；`npm view @miniidealab/openlogos@0.16.49 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.49`，一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。合并后根 `skills/change-writer/` 变化，执行 `cd cli && npm run build`，随包资产生成步骤会重建插件技能副本并重算清单。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.49]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：delta 正文标题按重定位规则下沉后超过 H6 时，`openlogos change-lint` 与 `openlogos merge` 以未捕获异常退出（#35）。现在报 L4 违规 `delta_heading_too_deep`（exit 2），写明越界的段、标题与级别并给出改法；merge 按 change-lint 未通过拒绝。只含 `MODIFIED` 的越界 delta 也在 lint 阶段报出。
   - **Changed**：change-writer 技能写明正文标题的重定位规则（顶层 `ADDED` 段正文标题最多相差 3 级）与新建整篇文档的两种写法（整文件封装、章节 `ADDED`）；S39 场景模板不再在段内重复 `ADDED` 标题（#36）。
   - **接入提示**：升级后在各项目执行 `openlogos sync`，更新 change-writer 技能。

### 部署前检查

部署前的 verify 负责提案级回归，脚本不跑测试。本仓已开启分层验收（简易档），升版后、部署前只做以下检查，不另行裸跑全量 `npm test`：

- **构建与制品**：`cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`。`npm run build` 会执行随包资产生成步骤，之后工作区不应再有派生文件变化；若有，提交后再部署。
- **提案测试**：交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试（本提案用例 UT-S35-251～259、ST-S35-41～42 与主链路用例）。`plan.gate_block` 不为空时先按它修正提案。然后由 `openlogos verify` 给出提案级 PASS（部署前置第 1 条）。
- **全量回归**：需要发布级全量证据时，按 verify 的授权规则另行运行 `openlogos verify --release`。test 环境未配置 `require_release_pass`，本次部署不以它为前置。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.49`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期读回：
   - `logos/skills/change-writer/SKILL.md` 与根 `skills/change-writer/SKILL.md` 逐字节一致；
   - `logos/spec/cli-json-output.md` 与根 `spec/cli-json-output.md` 逐字节一致；
   - 根 `CLAUDE.md`、`AGENTS.md` 只随指令模板变化（本提案不改模板，预期不变）；
   - `.claude/settings.json` 与 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.49 正文标题重定位越界安装态 smoke（SMOKE-core-462～463）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.49`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：
  1. 先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对；
  2. 再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装；
  3. 回退后在本仓执行 `openlogos sync`，恢复 0.16.48 的技能副本。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：只改 change-lint 的违规报告与技能文本，不改任何持久化结构。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改标题重定位规则与 Markdown 整文件通道的受理条件；不改本机的环境登记表；不改 RunLogos。

### 追溯

- Team 需求：openlogos #35、#36。
- 规格依据：功能规格 §2.129；`spec/cli-json-output.md`「change-lint 正文标题重定位越界（L4，delta-heading-depth-guidance）」；提案决策 C01～C05。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.49 正文标题重定位越界安装态 smoke（SMOKE-core-462～463）」。
