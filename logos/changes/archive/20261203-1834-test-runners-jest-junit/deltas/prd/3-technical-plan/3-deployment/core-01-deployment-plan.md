## ADDED — OpenLogos 0.16.41 本机测试环境发布（test-runners-jest-junit）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.41`**：这是本提案批准的交付版本（需求 AC-TEST-RUNNERS-13）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.40`、提交 `8ae7c8a3` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.40` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `8ae7c8a3`（0.16.40） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `8ae7c8a3`、`previous_ref` 为 `8e39600b`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.40。此时要回到 0.16.40 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 8ae7c8a3bfc9f6498955e21b0b04d845ba3c38f1`），并在部署记录中写明。

### 部署目标与授权边界

把「按清单选文件扩展到 jest 与 JUnit」装进本机全局安装态（功能规格 §2.122）：随包分发的 `spec/test-results.md` 新增 jest 与 JUnit（Maven / Gradle）的入口与 reporter 模板，code-implementor 技能第四步为这两类项目生成入口。`openlogos select-tests` 与 verify 的行为不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C04）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.41 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：`logos/logos.config.json` 的 `verify.requirements.commands` 含 `java`、`mvn`、`gradle`（本机已有 Java 17、Maven 3.9、Gradle 9.9）；cli 开发依赖含 jest。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.40`；`npm view @miniidealab/openlogos@0.16.41 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-TEST-RUNNERS-13、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.41`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.41]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：按清单选文件的测试入口支持 jest（Node 入口 + jest 测试环境，按叶用例本名筛选）与 Java（JUnit 5、经 Vintage 引擎的 JUnit 4；JUnit Platform 结果监听器与发现后过滤器，Maven / Gradle 共用的 Node 入口）；code-implementor 技能为 jest、Maven、Gradle 项目生成入口与配套文件。
   - **接入提示**：Java 项目须让 `junit-platform-launcher` 在测试编译期可见，Gradle 原测试命令须带 `--rerun`（Gradle 7.6 起）；使用前先在项目执行一次 `openlogos sync` 更新技能与规范副本。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案新增的用例：S13「按清单选文件：jest 与 JUnit 测试」（UT-S13-458～469、ST-S13-94～98）；
  - S13 既有的「按清单选测试文件测试」（UT-S13-327～344、ST-S13-59～64）与 S08 的技能托管副本用例；
  - 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.41`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执（`candidate_entry_sha256`）；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/spec/test-results.md` 与根 `spec/` 的同名文件逐字节一致；`logos/skills/code-implementor/` 与根 `skills/` 的同名文件逐字节一致；
   - 根 `CLAUDE.md`、`AGENTS.md` 的托管段不变；本仓 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原（Team #23）。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.41 jest 与 JUnit 入口安装态 smoke（SMOKE-core-441～445）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.41`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.40 之后，全局包内的规范与技能不再含 jest 与 JUnit 的模板；已按模板接入的项目文件不受影响。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**。重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改本仓 `logos/logos-project.yaml`。

### 追溯

- 需求：AC-TEST-RUNNERS-01～AC-TEST-RUNNERS-13；功能规格：§2.122；决策：C01～C04。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.41 jest 与 JUnit 入口安装态 smoke（SMOKE-core-441～445）」。
