## ADDED — OpenLogos 0.16.44 本机测试环境发布（flow-marker-timestamps）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.44`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.43`、提交 `758d8f66` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.43` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `758d8f66`（0.16.43） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `758d8f66`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.43。此时要回到 0.16.43 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 758d8f662ccdbefb33f4c7d727f52fa23d47474d`），并在部署记录中写明。

### 部署目标与授权边界

把流程标记的时间字段装进本机全局安装态（功能规格 §2.124，Team #24）：`openlogos merge` 首次合并（有无 delta）在 `SPEC_MERGED` 写 `started_at`；`writePlanApprovedMarker` 带原型确认信息的写入带 `approved_at` 并保留已有时间；`next --auto` 首次批准写 `approved_at` 的既有行为不变。RunLogos driver 调用的是本机全局 `openlogos`，只有安装后新提案的流程标记才带时间。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C03）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.44 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.43`；`npm view @miniidealab/openlogos@0.16.44 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.44`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.44]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：`openlogos merge` 首次合并（有无 delta）写入的 `SPEC_MERGED` 新增 `started_at`（本次命令开始时刻），增量修正不改写（#24）。
   - **Changed**：`PLAN_APPROVED` 的时间字段定为所有写入方的内容约定：写入必带 `approved_at`，可选 `requested_at`，改写时保留合法的已有时间；`writePlanApprovedMarker` 带原型确认信息的写入带 `approved_at`（#24）。`next --auto` 的写入行为不变。
   - **Fixed**：UT-S09-541 的允许差异补上 0.16.43 新增的「合并之后改规格」一条（仅测试）。
   - **接入提示**：不回填存量提案的时间；读取方须容忍缺失的 `started_at` / `approved_at` / `requested_at`。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后、部署前复跑以下检查，必须全绿（上一版本在部署后才补跑全量，本次须在部署前完成）：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`（全量）、`npm run build`。
- 范围包括：
  - 本提案新增的用例：UT-S24-42～46、UT-S09-568～571、ST-S09-225；修改的 UT-S09-541；
  - 既有的批准时间用例 UT-S24-37～41、ST-S24-16 与 UI provenance 用例（`s09-ui-provenance`）；
  - 既有的合并与增量修正用例（S09「已合并提案的增量修正」一组、merged-target-protection 一组 UT-S09-554～567、ST-S09-224），确认 `SPEC_MERGED` 新增字段不影响摘要短路、漂移分类与修正记录；
  - 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.44`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执（`candidate_entry_sha256`）；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/spec/` 与根 `spec/` 的同名文件逐字节一致（`flow-spec.md`、`change-management.md`、`cli-json-output.md` 随本提案更新）；
   - 根 `CLAUDE.md`、`AGENTS.md` 的托管段不因本提案变化；本仓 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.44 流程标记时间字段安装态 smoke（SMOKE-core-452～453）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.44`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.43 之后，新的 `SPEC_MERGED` 不再带 `started_at`；已写入的 `started_at` 被旧版本忽略，旧版本读取不受影响。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**。重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移：`SPEC_MERGED` 与 `PLAN_APPROVED` 只新增或保留可选字段，旧记录照常可读，不回填。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改本仓 `logos/logos-project.yaml`；不改 RunLogos 与 Team。

### 追溯

- Team 需求：openlogos #24；功能规格：§2.124、§2.69.2、§2.120.7、§2.120.8；决策：C01～C07。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.44 流程标记时间字段安装态 smoke（SMOKE-core-452～453）」。
