## ADDED — OpenLogos 0.16.35 本机测试环境发布（release-gate-and-shared-coverage）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与本仓发布声明的应用、安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.35`**：这是本提案批准的交付版本（需求 AC-REL-GATE-11）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.34`、提交 `85b9494` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.34` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次部署成功、期间无其他部署时，为提交 `85b9494`（0.16.34） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`85b9494`，0.16.34）只是观测值。

### 部署目标与授权边界

把部署前要求发布级验收通过的门禁装进本机全局安装态（功能规格 §2.116）：

- 登记表新增门禁字段 `require_release_pass`；写为 `true` 的环境，`openlogos deploy` 在部署前要求请求提交在本机平台上有发布级验收 PASS，否则以 `DEPLOY_RELEASE_UNVERIFIED` 零执行停下。
- `openlogos verify --release` 向测试命令注入 `OPENLOGOS_VERIFY_LEVEL=release`。
- 未写该字段的项目行为逐字不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C04）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.35 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；本仓 prod 的新发布流程见下节，本提案不执行 prod 发布。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求；本仓已声明的 `linux-nondump-cc`、`pytest-available` 不变。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署；`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.34`；`npm view @miniidealab/openlogos@0.16.35 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-REL-GATE-11、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.35`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.35]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：登记表门禁字段 `require_release_pass`，部署前要求请求提交有发布级验收 PASS（`DEPLOY_RELEASE_UNVERIFIED`）；`openlogos verify --release` 向测试命令注入 `OPENLOGOS_VERIFY_LEVEL=release`。
   - **升级提示**：未写该字段的项目不受影响；要启用时，确认实际执行部署的 CLI 不低于 0.16.35（`openlogos env show <id> --format json` 输出 `require_release_pass`）。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.35`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：本提案的 UT-S43-15～UT-S43-27、ST-S43-05～ST-S43-07、UT-S13-395～UT-S13-398；S43、S42、S41 既有的环境门禁、部署执行与登记表用例；S13 既有的发布级验收用例（`verify --release`、`--check`）；S09 中已配置门禁的登记表保护用例；asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`，按通用方案第七节读回回执与账本：全局 `--version` 等于 `0.16.35` 且等于回执 `candidate_version` 与源码候选版本；入口 realpath 与 SHA-256 等于回执；记录候选 tarball 与回滚制品的路径与 SHA-256、回执的 `previous_version` 与 `previous_entry_sha256`；部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。读回 `logos/spec/environments.md` 等受托管的规范与根 `spec/` 同名文件逐字节一致；受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **应用本仓发布声明**：执行 `node scripts/release-gate.mjs apply` 与 `node scripts/release-gate.mjs preflight`；读回 `openlogos env show prod --format json` 含 `require_release_pass: true`、`deploy.mode` 为 `agent`，`openlogos layered status --format json` 的 `shared_paths` 为空清单。此后本仓 `deploy-done --env prod` 将被拒绝，prod 发布改按下节执行。
4. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
5. 经授权执行 `openlogos smoke --env test`，覆盖：本次行为用例「OpenLogos 0.16.35 部署前要求发布级验收通过安装态 smoke」与通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.35`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.34 后本仓登记表中的 `require_release_pass` 只得 `ENV_UNKNOWN_FIELD` 警告、不生效，prod 发布前 `release-gate.mjs preflight` 会失败，须先重新部署 0.16.35 再发布。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后重新部署并重跑 smoke。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；本机 `logos/environments.yaml` 与 `logos/logos.config.json` 只经 `release-gate.mjs apply` 按入库声明修改。

### 追溯

- 需求：AC-REL-GATE-01～AC-REL-GATE-11；功能规格：§2.116；决策：C01、C02、C04、C05。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.35 部署前要求发布级验收通过安装态 smoke」。

## ADDED — 本仓 prod 发布（release-gate-and-shared-coverage）

> 本节是本仓登记表 prod 条目 `deploy.plan_section` 所指的部署方案，适用于 0.16.35 及之后本仓的每一次 prod 发布（npm 公开发布、GitHub Release 与官网）。来源变更：release-gate-and-shared-coverage（决策 C02，功能规格 §2.116.8）。各版本的公开发布方案在本节的步骤之内写本次差异，不再重复本节。

### 配置来源

- 本仓 `logos/` 不入库。prod 门禁与共享路径清单写在入库的 `scripts/repo-release-policy.json`：prod 的 `deploy`（`mode: agent`，`plan_section` 为本节标题）、`require_release_pass: true`、发布平台 `release_platform`（本机为 `darwin-arm64`）、`verify.layered.shared_paths: []`。
- `node scripts/release-gate.mjs apply` 把声明应用到本机 `logos/environments.yaml` 与 `logos/logos.config.json`：先核对两个文件，两者都可应用时才写入，任一冲突则两个文件都不改写；缺失则补齐；已有冲突值时报错退出；从不删除或削弱门禁。修改声明本身须经提案。
- **一次性迁移**：声明中记录本仓旧清单（0.16.34 及之前本机 `verify.layered.shared_paths` 的 11 项：根 `package-lock.json`，`website/**` 与 `examples/**` 下的 `package.json`、`package-lock.json`、`pnpm-lock.yaml`、`Cargo.toml`、`Cargo.lock`）。本机清单与它逐项完全相同时，`apply` 把它替换为空清单；其他自定义清单按冲突报错。

### 发布步骤

1. **发布准备**：确认没有活跃提案（`logos/.openlogos-guard` 不存在）。执行 `node scripts/release-gate.mjs apply` 与 `node scripts/release-gate.mjs preflight`；preflight 失败（全局 CLI 不能识别 `require_release_pass`）时先升级 CLI，不继续。
2. **版本文件**：按 `RELEASING.md` 更新版本号、CHANGELOG 并提交；取得完整 SHA（`git rev-parse HEAD`），之后不再改动工作区。
3. **发布级验收**：在该 SHA、工作区干净时执行 `openlogos verify --release`，须 Gate PASS。`pretest` 据 `OPENLOGOS_VERIFY_LEVEL=release` 先按锁文件 `npm ci`。半自动下执行前须经用户授权。
4. **过门**：执行 `openlogos deploy --env prod --channel version --ref <SHA>`。`DEPLOY_RELEASE_UNVERIFIED` 时回到第 3 步，不得改配置、换版本或改用 `deploy-done`；通过后得到 `awaiting-agent` 与 `deploy_id`，核对未决记录的 `ref_requested` 等于该 SHA。
5. **打 tag**：执行 `node scripts/release-gate.mjs tag --commit <SHA> --tag vX.Y.Z`，在同一 SHA 上创建注释 tag，说明中嵌入该 SHA 的发布级运行记录。
6. **推送 tag**（人类确认点）：`git push origin vX.Y.Z`。`publish.yml` 依次执行 `npm ci`、`npm test`、构建、版本核对，再执行 `release-gate.mjs check-tag`；不合格时失败、不执行 `npm publish` 及之后的 GitHub Release 与官网发布。
7. **记账**：全部发布任务（npm 发布、Windows 双源就绪检查、GitHub Release 与官网分发）成功后执行 `openlogos deploy --env prod --complete <deploy_id> --result done`。CI 失败时先按 npm 的实际发布结果判定本次版本 V 的现场状态，再按「失败处置」的对应分支处理；只有确认 V 未发布时才以 `--result failed` 结束本次部署。
8. **只改官网的发布**：同样先完成第 1～3 步（对该 SHA 取得发布级 PASS），再经第 4 步过门并记下 `deploy_id`；执行 `node scripts/release-gate.mjs deploy-website --commit <SHA>`（`website` 的 `npm run deploy` 调用同一命令）：核对该 SHA 的发布级 PASS，在该 SHA 的隔离检出中安装依赖、构建并上传，未提交的修改不会进入产物。上传结束后按实际结果执行 `openlogos deploy --env prod --complete <deploy_id> --result done` 或 `--result failed`，关闭 prod 的未决记录。

### 失败处置

- 发布级验收失败：修复后重新提交、重新取得 SHA，从第 3 步重来；不复用旧 SHA 的 PASS。
- CI 失败，按 npm 的实际发布结果分三种（delta-r2 F4）：
  - **确认 V 未发布**（`check-tag`、`npm ci`、`npm test`、构建、版本校验或 `npm publish` 之前任一步失败，且 registry 中没有 V）：以 `--result failed` 结束本次部署；保留原 tag 与失败记录，不删除、不复用；按新 patch 版本从第 2 步重新开始（版本文件提交 → 发布级验收 → 过门取得新的 `deploy_id` → 新 tag）。
  - **确认 V 已发布、只是下游失败**（npm 已发布 V，Windows 双源就绪检查、GitHub Release 或官网分发失败）：不结束本次部署，未决记录保持占用 prod；保留原 tag、SHA 与冻结制品，按「公开 tag 发布的 Windows 公网升级就绪门」的「制品交接和恢复」重试同一次工作流中失败的任务（Windows 验证与未完成的分发，复用已发布的版本与同源制品，不重新执行 `npm publish`）；全部成功后以同一 `deploy_id` 执行 `--complete --result done`。重试仍无法完成时，未决记录保持占用，由人决定后续处置，不以新 patch 代替 V 的分发。
  - **发布结果未知**：不结束本次部署、不开新 patch，按既有 registry 与来源证明核验流程确认 V 的状态后，归入上面两种之一。
- 官网上传失败：已按第 8 步以 `--result failed` 关闭未决记录；修复后从第 2 步重新开始。
- 放弃本次发布（过门后、推送 tag 或上传之前）：`openlogos deploy --env prod --abandon <deploy_id>`。

### 明确不做

- 不在 CI 中执行发布级验收、不做定时调度、不做跨平台结论互认。
- tag 说明中的运行记录用于发现漏跑或跳过发布级验收的发布，不防有意伪造。
