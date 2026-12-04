## ADDED — OpenLogos 0.16.43 本机测试环境发布（merged-target-protection）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.43`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.42`、提交 `41c96891` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.42` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `41c96891`（0.16.42） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `41c96891`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.42。此时要回到 0.16.42 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 41c968910681a0053bab656624fbab820f160ca8`），并在部署记录中写明。

### 部署目标与授权边界

把合并目标保护与漂移自愈装进本机全局安装态（功能规格 §2.123，Team #26）：合并基线存合并后内容、可采用漂移自动采用、`merge --restore-drift` 存补丁后按 delta 写回、写回前态核对与部分提交恢复、`status` 的 `spec_amend` 漂移分类，以及 guard 对合并目标的拒绝与事后报告。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.43 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.42`；`npm view @miniidealab/openlogos@0.16.43 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.43`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.43]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：合并记录为每个合并目标存合并后内容（`after.git_blob`）。
   - **Changed**：已合并提案的 delta 修改后，若主文档被直接改成与新 delta 合并结果逐字相同的内容，`openlogos merge` 自动采用、不再以 `MERGE_AMEND_DRIFT` 拒绝；`status` 的 `spec_amend` 同判，新增 `drift_adoptable` / `drift_blocked`（#26）。
   - **Added**：`openlogos merge <slug> --restore-drift`：把 delta 之外的直接改动存为提案目录 `reviews/drift/` 下的补丁，再按 delta 写回，结果为 `drift-restored`；写回时目标再被保存则返回 `MERGE_AMEND_DRIFT_CHANGED`（#26）。
   - **Added**：Claude Code、ZCode、Qoder、WorkBuddy 的 guard 在提案合并后、归档前拒绝直接写合并目标；Bash 写入与 Cursor 编辑事后报告（#26）。
   - **接入提示**：使用前在项目执行一次 `openlogos sync` 更新 guard、生成指令与技能副本。升级前已合并的提案没有 `after.git_blob`，需要还原时按功能规格 §2.123.5 的顺序取合并后内容。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案新增的用例：UT-S09-554～567、ST-S09-224、UT-S11-121；
  - 既有的增量修正用例（S09「已合并提案的增量修正」一组）与 S11「已合并提案的增量修正只读投影」一组；拒绝边界 ③ 语义变化后，断言「任何漂移都拒绝」的既有用例按 §2.69.4.6 修订期望；
  - guard 既有用例（Claude Code `guard-check` 与 ZCode / Qoder / WorkBuddy / Cursor 运行时）与生成指令既有用例（UT-S08-97～UT-S08-100、UT-S09-540、UT-S09-541、UT-S13-450）；
  - 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.43`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执（`candidate_entry_sha256`）；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/spec/` 与根 `spec/` 的同名文件逐字节一致；`logos/skills/` 中 change-writer、merge-executor、code-implementor 与根 `skills/` 的同名文件逐字节一致；
   - 根 `CLAUDE.md`、`AGENTS.md` 的托管段在「保护范围配置」一条之后多出「合并之后改规格」一条，其余不变；
   - 项目内 guard 副本含合并目标判定；本仓 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.43 合并目标保护安装态 smoke（SMOKE-core-449～451）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.43`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.42 之后，guard 不再拒绝直接写合并目标，`--restore-drift` 不可用；已写入 `SPEC_MERGED` 的 `after` 与 `drift` 字段被旧版本忽略，旧版本遇漂移照旧拒绝。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**。重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移：`SPEC_MERGED` 只新增可选字段，旧记录照常可读。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改本仓 `logos/logos-project.yaml`；不改 RunLogos。

### 追溯

- Team 需求：openlogos #26；功能规格：§2.123、§2.69.2、§2.69.4.6、§2.69.4.8；决策：C01～C10。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.43 合并目标保护安装态 smoke（SMOKE-core-449～451）」。
