## ADDED — OpenLogos 0.16.42 本机测试环境发布（fix-hook-skill-vitest-e2big）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.42`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.41`、提交 `8dc963b6` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.41` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `8dc963b6`（0.16.41） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `8dc963b6`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.41。此时要回到 0.16.41 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 8dc963b6ec8a232e5cbe0a9916bbb5641569f123`），并在部署记录中写明。

### 部署目标与授权边界

把三处修复装进本机全局安装态：SessionStart 托管识别封闭表的宿主等价行（功能规格 §2.105.4，Team #23）、change-writer 技能与变更管理规范去掉已废止的规格闭包要求（Team #21）、vitest 入口模板的 E2BIG 回退（功能规格 §2.112.7，Team #25）。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.42 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.41`；`npm view @miniidealab/openlogos@0.16.42 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.42`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.42]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：`openlogos sync` / `init` 不再在 RunLogos 改写过的 `.claude/settings.json` 中重复追加 SessionStart hook——launcher 文件在场时，RunLogos 的 `openlogos-phase-launcher.cjs` 条目被认作已注册的托管入口，已重复的条目收敛为一条；launcher 文件不在场时行为不变（#23）。
   - **Fixed**：change-writer 技能删除已于 0.15.0 废止的「按触达目标形成规格闭包」一节，场景 CREATE 模板与变更管理规范的适用条件改为「delta 新建场景文档」（#21）。
   - **Fixed**：vitest 入口模板在收窄启动被系统以 E2BIG 拒绝时执行一次原测试命令，与 jest、Maven / Gradle 入口一致（#25）。
   - **接入提示**：使用前在项目执行一次 `openlogos sync` 更新技能与规范副本；已按旧模板生成的 vitest 入口不会被自动改写，可按新模板补上 E2BIG 回退那一行。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案新增的用例：UT-S01-150、UT-S08-101、UT-S09-553、UT-S13-470；
  - 修改说明的 UT-S01-148，以及 S01、S08 既有的 Claude hook 封闭表用例（UT-S01-145、UT-S01-147～149、ST-S01-34、UT-S08-60、UT-S08-75 与「sync 按封闭表迁移 Claude hook」一组）；
  - S13 既有的「按清单选测试文件测试」（UT-S13-327～344、ST-S13-59～64）与「按清单选文件：jest 与 JUnit 测试」（UT-S13-458～469、ST-S13-94～98）；
  - 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.42`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执（`candidate_entry_sha256`）；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/spec/` 与根 `spec/` 的同名文件逐字节一致；`logos/skills/change-writer/` 与根 `skills/` 的同名文件逐字节一致；
   - **#23 的实机读回**：本仓 `.claude/settings.json` 的 SessionStart 只有 RunLogos launcher 一条（launcher 文件在场），sync 不再追加第二条；该文件中按封闭表历史行迁移产生的其它改动（如 `$CLAUDE_PROJECT_DIR` 改为 `${CLAUDE_PROJECT_DIR}`）属于既有迁移，随部署记录一起提交，**不再**整文件还原；
   - 根 `CLAUDE.md`、`AGENTS.md` 的托管段不变；本仓 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.42 hook 宿主等价行、技能与 vitest 入口安装态 smoke（SMOKE-core-446～448）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.42`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.41 之后，`sync` 会重新在 RunLogos 改写过的项目中追加重复的 SessionStart 条目，技能恢复旧文字；已同步到项目的文件不随回退改变。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**。重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改本仓 `logos/logos-project.yaml`；不改 RunLogos。

### 追溯

- Team 需求：openlogos #21、#23、#25；功能规格：§2.105.4、§2.112.7；决策：C01～C04。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.42 hook 宿主等价行、技能与 vitest 入口安装态 smoke（SMOKE-core-446～448）」。
