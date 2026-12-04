## ADDED — OpenLogos 0.16.45 本机测试环境发布（default-deploy-env-and-spec-debt）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.45`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.44`、提交 `22e28c20` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.44` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `22e28c20`（0.16.44） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `22e28c20`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.44。此时要回到 0.16.44 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 22e28c205132be7663664535a597aca29c0d8a11`），并在部署记录中写明。

### 部署目标与授权边界

把「提案默认环境即默认部署」与规格欠账的修正装进本机全局安装态（功能规格 §2.125，Team #28、#29）：`openlogos change` 按适用的提案默认环境预填「部署影响」与 `[deploy]` 段；部署决定解析支持英文「Deployment Impact」；change-writer / deployment-designer 技能与随包规范按 D16 更新。RunLogos driver 调用的是本机全局 `openlogos`，只有安装后新提案才按新语义生成。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C04）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.45 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。
- **配套发布条件（C11）**：RunLogos 环境管理面板保存默认环境前的确认文案须同期改为「新提案默认部署到该环境」，由 RunLogos 侧立项交付；部署记录写明本仓已交付、面板一侧的交付状态。

### 部署前置与版本

1. 本提案 delta 已 merge（决策记录经 merge-executor 取号为 D16），`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存（新文件以 `git add -f`），验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.44`；`npm view @miniidealab/openlogos@0.16.45 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.45`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.45]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Changed**：配置了 `proposal_default_env` 的项目，新提案默认需要部署到该环境，纯文档提案也一样；用户明确说「这次不部署」时才不部署并写明理由（D16 取代 D15 中「只决定部署到哪里」一条，#28）。`openlogos change` 据此预填「部署影响」与 `[deploy]` 段。
   - **Fixed**：英文提案的「Deployment Impact」（Deployment required / Smoke required / Deployment reason）此前不被流程派生与 change-lint 读取，现与中文同样生效。
   - **Docs**：`VERIFY_PROPOSAL_BUSY` 登记进 `spec/cli-json-output.md`；S09 场景 EX 编号改为跨两份场景文档唯一（#29）。
   - **接入提示**：① 已配置提案默认环境的项目，升级后新建提案默认部署，删除 `proposal_default_env` 即恢复逐案判断；② 升级前已存在的英文提案中明确填写的部署与冒烟决定自本版起生效（例如 `Smoke required: no` 的提案部署后不再进入冒烟步骤）；③ RunLogos 环境面板的确认文案须同期更新（配套版本见 RunLogos 发布说明）。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后、部署前复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`（全量）、`npm run build`。
- 范围包括：
  - 本提案新增的用例：UT-S09-573～578、ST-S09-226；修改的 UT-S41-22（`cli/test/s41-proposal-default-env.test.ts`）；
  - 既有的部署决定与一致性用例（中文「部署影响」解析、change-lint L5、`proposal_step` 部署相关派生）与提案模板基准用例（`proposalTemplate` / `tasksTemplate` 相关）；
  - 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：全局 `--version` 等于 `0.16.45` 且等于回执 `candidate_version` 与源码候选版本；入口 realpath 与 SHA-256 等于回执；记录候选 tarball 与回滚制品的路径与 SHA-256、回执的 `previous_version` 与 `previous_entry_sha256`；部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期读回：`logos/spec/` 与根 `spec/` 的 `environments.md`、`cli-json-output.md` 逐字节一致；`logos/skills/` 中 change-writer、deployment-designer 与根 `skills/` 逐字节一致；根 `AGENTS.md`、`CLAUDE.md`、`.claude/settings.json` 与 `logos/logos.config.json` 不因 sync 改变；受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：本次行为用例「OpenLogos 0.16.45 提案默认环境即默认部署安装态 smoke（SMOKE-core-454～455）」；通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.45`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.44 之后，脚手架不再预填部署、英文「Deployment Impact」重新不被读取。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：登记表结构与提案标记不变。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改 RunLogos。

### 追溯

- Team 需求：openlogos #28、#29；功能规格：§2.125、§2.93.1；决策：D16、D15、D04；提案决策：C01～C11。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.45 提案默认环境即默认部署安装态 smoke（SMOKE-core-454～455）」。
