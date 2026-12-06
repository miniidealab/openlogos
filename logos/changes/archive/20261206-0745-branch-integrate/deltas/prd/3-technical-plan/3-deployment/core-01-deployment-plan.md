## ADDED — OpenLogos 0.16.51 本机测试环境发布（branch-integrate）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、部署前检查与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.51`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.50`、提交 `9874d288` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.50` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `9874d288`（0.16.50） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时依据上一批部署记录（deploy eb322447）得到的 `test.current_ref` 为 `9874d2886156111cb7582500a5482c35c15c7019`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.50。此时要回到 0.16.50 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 9874d2886156111cb7582500a5482c35c15c7019`），并在部署记录中写明。
>
> **本次部署不使用外部环境定义**：沿用 0.16.50 方案的规定。部署前只做存在性检查 `test -z "${OPENLOGOS_EXTERNAL_ENVIRONMENTS+x}"`，部署记录只写检查结论；检查不通过时停止本次部署并报告，不得清除或改写该变量后继续。

### 部署目标与授权边界

把 `openlogos branch integrate`（功能规格 §2.131、`spec/branch-sync.md` §12，Team #34 第 2 项）装进本机全局安装态。本次不改生成指令，不需要各项目执行 `openlogos sync`。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，提案决策 C01）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.51 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交；`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认合并后的规格、切片代码与验收报告都已提交、工作区干净。
   - 合并后的规格按本次 `openlogos merge` 给出的规格提交清单 `commit_paths` 以 `git add -f -- <清单>` 暂存；
   - 验收历史以 `git add -f -- logos/resources/verify/history/<本提案的记录>` 暂存；
   - 不执行无路径参数的 `git add -u` / `git add .`。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.50`；`npm view @miniidealab/openlogos@0.16.51 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.51`，一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。升版后再改随包文件时，执行 `cd cli && npm run build`。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.51]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：`openlogos branch integrate <ref>`——在版本分支上把已归档的提案分支合入当前分支：
     - 合并前检查来源分支（未归档提案、引入的已归档提案、`--expect-proposal` 名单、归档之后的未验收改动），不满足即以 `BRANCH_SOURCE_NOT_INTEGRABLE` 拒绝；
     - 生成文件按三方处置，两边都改时取当前分支；
     - 登记表逐条三方合并，计数器取较大者；
     - 剩余冲突以结构化结果给出，退出码 2；`--abort-on-conflict` 中止合并并保留原有标记（#34）。
   - **Changed**：`openlogos branch` 的用法提示列出 `integrate`；`branch sync`、`branch status` 行为不变。

### 部署前检查

部署前的 verify 负责提案级回归，脚本不跑测试。本仓已开启分层验收（简易档），升版后、部署前只做以下检查，不另行裸跑全量 `npm test`：

- **构建与制品**：`cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`。`npm run build` 之后工作区不应再有派生文件变化；若有，提交后再部署。
- **提案测试**：交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试（本提案用例 UT-S44-29～42、ST-S44-06～09 与主链路用例）。`plan.gate_block` 不为空时先按它修正提案。然后由 `openlogos verify` 给出提案级 PASS。
- **全量回归**：需要发布级全量证据时，按 verify 的授权规则另行运行 `openlogos verify --release`。test 环境未配置 `require_release_pass`，本次部署不以它为前置。

### 部署与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.51`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`；
   - 本次账本记录不带 `environment_source` 等外部来源字段。
2. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
3. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.51 分支合入安装态 smoke（SMOKE-core-466～467）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.51`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：不改任何既有文件格式，不新增配置项。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不在本仓执行 `openlogos branch integrate`、不创建或改动本仓分支；安装态 smoke 只在一次性仓库中操作。

### 追溯

- Team 需求：openlogos #34（第 2 项）。
- 规格依据：功能规格 §2.131；`spec/branch-sync.md` §12；`spec/cli-json-output.md`「`openlogos branch integrate --format json`」；提案决策 C01～C10。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.51 分支合入安装态 smoke（SMOKE-core-466～467）」。
