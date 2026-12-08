## MODIFIED — 本仓 prod 发布（release-gate-and-shared-coverage） > 发布步骤

1. **发布准备**：确认发布环境。下列两种之一成立才继续（release-0-16-52 决策 C12）：
   - 没有活跃提案（`logos/.openlogos-guard` 不存在）；
   - 唯一活跃提案就是本次发布提案，且处于 ready-to-deploy。

   执行 `node scripts/release-gate.mjs apply` 与 `node scripts/release-gate.mjs preflight`；preflight 失败（全局 CLI 不能识别 `require_release_pass`）时先升级 CLI，不继续。
2. **版本文件**：按 `RELEASING.md` 更新版本号、CHANGELOG 并提交；取得完整 SHA（`git rev-parse HEAD`），之后不再改动工作区。
3. **发布级验收**：在该 SHA、工作区干净时执行 `openlogos verify --release`，须 Gate PASS。`pretest` 据 `OPENLOGOS_VERIFY_LEVEL=release` 先按锁文件 `npm ci`。半自动下执行前须经用户授权。
4. **过门**：按第 1 步的情形选择通道（C12）。
   - 没有活跃提案：执行 `openlogos deploy --env prod --channel version --ref <SHA>`（版本通道）。
   - 在发布提案内：HEAD 即该 SHA 时执行 `openlogos deploy --env prod`，缺省即提案通道；未决记录的 `slug` 为该提案。

   `DEPLOY_RELEASE_UNVERIFIED` 时回到第 3 步，不得改配置、换版本或改用 `deploy-done`。通过后得到 `awaiting-agent` 与 `deploy_id`，核对未决记录的 `ref_requested` 等于该 SHA；提案通道还须核对 `channel=proposal`，且 `slug` 等于 guard 的 `activeChange`。
5. **打 tag**：执行 `node scripts/release-gate.mjs tag --commit <SHA> --tag vX.Y.Z`，在同一 SHA 上创建注释 tag，说明中嵌入该 SHA 的发布级运行记录。该命令受理版本通道的未决记录，以及 `slug` 与 guard 活跃提案一致的提案通道未决记录；两者都核对 `mode=agent`、`ref_requested` 与发布级 PASS。
6. **推送 tag**（人类确认点）：`git push origin vX.Y.Z`。`publish.yml` 依次执行 `npm ci`、`npm test`、构建、版本核对，再执行 `release-gate.mjs check-tag`；不合格时失败，不执行 `npm publish` 及之后的 GitHub Release 与官网发布。
7. **记账**：全部发布任务（npm 发布、Windows 双源就绪检查、GitHub Release 与官网分发）成功后，执行 `openlogos deploy --env prod --complete <deploy_id> --result done`。提案通道下 agent 方式要求部署报告已存在，CLI 同时为发布提案写 `DEPLOY_DONE`，随后在提案上下文中执行 `openlogos smoke --env prod`。CI 失败时先按 npm 的实际发布结果判定本次版本 V 的现场状态，再按「失败处置」的对应分支处理；只有确认 V 未发布时才以 `--result failed` 结束本次部署。
8. **只改官网的发布**：同样先完成第 1～3 步（对该 SHA 取得发布级 PASS），再以版本通道 `openlogos deploy --env prod --channel version --ref <SHA>` 过门并记下 `deploy_id`；第 4 步的提案通道只用于完整发布流程（npm、Release 与官网一起发布），只改官网时不使用（delta-r1 F4）；执行 `node scripts/release-gate.mjs deploy-website --commit <SHA>`（`website` 的 `npm run deploy` 调用同一命令）：核对该 SHA 的发布级 PASS，在该 SHA 的隔离检出中安装依赖、构建并上传，未提交的修改不会进入产物。上传结束后按实际结果执行 `openlogos deploy --env prod --complete <deploy_id> --result done` 或 `--result failed`，关闭 prod 的未决记录。

## ADDED — OpenLogos 0.16.52 公开发布（release-0-16-52）

> 本节是「本仓 prod 发布（release-gate-and-shared-coverage）」七步在 0.16.52 上的差异，未写到的步骤与失败处置一律按通用节执行。来源提案 release-0-16-52，决策 C01～C12。

### 部署目标、版本与授权

- **公开目标**：登记表 `prod`，包括 npm registry（`@miniidealab/openlogos` 的 `latest`）、GitHub Release 和 Cloudflare Pages 官网 `openlogos.ai`。官网文档与 `/releases` 随同一 tag 的 `.github/workflows/publish.yml` 部署。prod 为 agent 方式，写有 `require_release_pass: true`；未配置 `promote_from`、`require_approval` 与人工验收。无数据迁移。
- **本机目标**：npm 全局。从本地构建的 0.16.51 切换为 registry 上的 0.16.52（C11）。
- **版本固定为 0.16.52**（C01）。0.16.23～0.16.51 均只经 `openlogos deploy --env test` 装在本机全局，registry 均为 E404，不以原号公开，能力并入 0.16.52；既有本机部署记录照常保留。升版、CHANGELOG 章节、英文摘要键、tag、安装与 smoke 均以 0.16.52 为准。本节不自动前滚到其他版本号：确认 0.16.52 未发布而需要新版本时，由用户选定新版本号并修订本提案后重来（C10）。
- **回滚目标**：已公开的 0.16.22（prod 的 `current_ref` 为 `bca7fa49`）。
- **执行授权**（C10）：用户以 `openlogos next --auto` 启动 driver，即对下列动作构成 standing 授权：
  - merge、verify、`verify --release`；
  - 推送 master、推送 `v0.16.52` tag；
  - 在原 publish.yml run 中重试失败的 Windows 或分发 job；
  - smoke、archive 与最终 `git push`。

  下列事项须用户另行决定：
  - 档 D 的 npm dist-tag / deprecate；
  - 0.16.52 确认未发布后改用新版本；
  - 原 run 重试仍无法完成时的后续处置；
  - 0.16.52 已进入 registry 但 publish job 未成功时的后续处置（delta-r1 F3）。

  硬红线不在授权之列：`DEPLOY_RELEASE_UNVERIFIED` 只能靠该 SHA 上真实通过的 `verify --release` 满足，不改登记表、不换版本、不用 `deploy-done` 或 `--force-promote`。

### 发布前置与冻结事实

1. **发布制品已就绪**：本提案规格已合并，代码切片已完成，`openlogos verify` 通过。
   - 升版使用 `node cli/scripts/bump-version.mjs 0.16.52`，由生成器重算 asset manifest；核对 `cli/package.json`、lockfile 根包、插件 manifest、asset manifest 与本机候选常量均为 0.16.52。
   - CHANGELOG 的 `## [0.16.52]` 面向从 0.16.22 升级的用户，汇总 0.16.23～0.16.51 的 Added / Changed / Fixed，并给出升级提示，含各项目执行 `openlogos sync`，以及分层验收、发布级门禁、人工验收、验收环境要求的启用方式。0.16.23～0.16.51 的旧节只在首行补「内容并入 0.16.52」。
   - 官网中英文页面与侧边栏按提案补齐，新增 0.16.52 的英文摘要。
   - `scripts/release-gate.mjs tag` 已按 C12 受理提案通道未决记录，UT-S43-30 通过。
2. **补齐发布提交**：部署前确认规格、代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交。取得发布 SHA（`git rev-parse HEAD`），此后到打 tag 为止不再改动工作区。
3. **冻结实际值**：在部署前重新读出并记录：
   - npm `dist-tags`：规划时 `latest=0.16.22`、`old=0.9.8`；
   - `@0.16.52` 的 registry 查询，应为 E404；网络或权限错误不视为 E404；
   - 远端 `v0.16.*` tag，`v0.16.52` 应不存在；
   - `origin/master` 与发布 SHA 的完整提交号及超前数；
   - 本机 `openlogos` 入口 realpath、npm 全局 prefix、`--version`（应为本地构建的 0.16.51）；
   - `openlogos env show prod --format json` 的 `current_ref`、`previous_ref` 与 `deploy_in_progress`（应为 null）。

   冻结值与规划不符时先核对原因；版本或 tag 已占用时停止。
4. **本机回滚制品**：把当前全局 0.16.51 打包为回滚制品，记录绝对路径与 SHA-256，供 C11 切换失败时回装。

### 推 tag 前四道门（C04、C06）

官网构建使用 Node.js `>=22.12.0`，具备 Python 3、`fonttools` 与 `brotli`。CLI 的 Linux 测试与打包使用 Node 20。

1. **门 ① 本地全绿**：
   - 在 `cli/` 执行 `npm run lint`、`npx tsc --noEmit`、`npm run build`；全量测试由第 2 道门和 `verify --release` 承担，本道门不另跑。
   - 在 `website/` 执行 `npm ci`、`npm run build`，确认中英文新页与侧边栏进入构建产物。
   - 执行 `node scripts/release-gate.mjs apply` 与 `preflight`，均须通过。
2. **门 ② Linux 干净克隆全量预演**：同一发布 SHA 供两个容器阶段使用。
   - **CLI 阶段**：使用 Docker `node:20`，安装 `sqlite3`、C 编译器、`python3` 与 `pytest`，以非 root 用户执行。先在容器内以该用户从本仓干净克隆并检出发布 SHA，再在仓库根执行 `node scripts/check-pytest-available.mjs`，确认 pytest 可由该用户执行（proposal-r2 F4）。成功后进入 `cli/`，按 publish.yml 顺序运行 `npm ci` → 全量 `npm test` → `npm run build` → CLI、插件、CHANGELOG 版本一致性校验与 Release 正文提取 → `npm pack`，另执行 `npm run lint` 与 `npx tsc --noEmit`。包内核对：
     - `dist/**/*.js` 均有对应 `cli/src/**/*.ts`，asset manifest 自洽；
     - 包含 `dist/commands/layered.js`、`dist/commands/select-tests.js`、`dist/commands/accept.js`、`dist/commands/verify-release.js` 与 `dist/lib/branch-integrate.js`；
     - Release 正文含「从 0.16.22 升级」指引，且没有「未发布到 npm」。
   - **官网阶段**：使用 Docker `node:22.12.0` 并装齐官网构建依赖，在 `website/` 执行 `npm ci` 与 `npm run build`。预演时 0.16.52 尚未发布，公网 latest 的核对由正式工作流执行。
   - **留存证据**：两个镜像摘要、执行 uid、提交号、工具版本（含 python3 与 pytest）、各步退出码、全量测试与 skip 摘要、包内容与 SHA-256。
   - **停止条件**：缺工具、pytest 探测失败、全量测试失败、包内容不符或官网构建失败，均停止推送。
3. **门 ③ master 快进与 CI**：确认 `origin/master` 是发布 SHA 的祖先，把本地 master 快进到发布 SHA 并推送 master。记录同一提交的 GitHub CI run ID，以及 `Lint & Test`、`Windows regression` 的结论；两者均为 success 才能打 tag。远端已推进且无法快进时停止，保留远端现状。
4. **门 ④ 发布凭据**：以 `miniidealab` 身份执行 `gh secret list`，只检查 `NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 的存在性；缺任一项停止。

### 发布级验收、过门与打 tag（C05、C12）

1. **发布级验收**：在发布 SHA、工作区干净时执行 `openlogos verify --release`，须 Gate PASS，记录 JSON 输出中的运行 ID。可与门 ③ 并行。失败时修复后重新提交、重新取得 SHA，从门 ① 重来，不复用旧 SHA 的结论。
2. **过门**：唯一活跃提案为 `release-0-16-52`、处于 ready-to-deploy、HEAD 为发布 SHA 时，执行 `openlogos deploy --env prod`（提案通道）。核对：
   - `data.status=awaiting-agent`、`data.channel=proposal`；
   - 未决记录的 `slug=release-0-16-52`、`mode=agent`、`ref_requested` 等于发布 SHA、`release_run_id` 等于第 1 步的运行 ID。

   `DEPLOY_RELEASE_UNVERIFIED` 时回到第 1 步。
3. **打 tag**：执行 `node scripts/release-gate.mjs tag --commit <发布 SHA> --tag v0.16.52`，读回 tag 类型为注释 tag、指向发布 SHA、说明中嵌入第 1 步的运行记录。
4. **推送 tag**：`git push origin v0.16.52`，不可逆。

### 发布监视与失败处置（C02、C06）

监视 `v0.16.52` 触发的 publish.yml run，记录 run ID、提交与各 job 结论。流程依次为：

1. `check-tag`、`npm ci`、`npm test`、构建与版本校验；
2. `npm publish --provenance`；
3. 冻结制品后的 Windows 双源就绪检查（windows-latest）；
4. 分发：GitHub Release，生成官网发布数据，并在上传前校验官网 latest。

**成功判据**：同一 run 中 publish、windows-latest 与分发三个 job 全部 success。允许在该 run 内重试失败的 job，复用冻结制品，不重新 `npm publish`。本机补做的官网上传或 Release 不作为成功证据。

失败时，先按 registry 对 0.16.52 的实际查询结果判定现场；网络或权限错误时暂停，直到得到可判定结果。

| 分支 | 触发 | 处置 |
|---|---|---|
| 确认未发布 | publish job 失败，且权威查询确认 registry 中没有 0.16.52。包括 `check-tag`、`npm ci`、`npm test`、构建、版本校验等发布命令之前的步骤失败，也包括 `npm publish` 命令本身失败（如 registry 拒绝）（delta-r1 F3） | 执行 `openlogos deploy --env prod --complete <deploy_id> --result failed` 结束本次部署。保留 `v0.16.52` tag、失败 run 与证据，不删除、不复用。停下，等用户选定新版本号并修订本提案（C10），不自动推下一个 tag。 |
| 已发布、publish job 未成功 | 权威查询确认 registry 已有 0.16.52，但 publish job 未成功（如 registry 已接受包、客户端未收到成功响应），windows-latest 与分发因 `needs` 被跳过 | 不结束本次部署，保留未决记录、`v0.16.52` tag 与冻结制品；不重跑 publish job，也不自动重跑整个 run（会再次提交同一版本）。停下，交由用户决定后续处置（C10），不在本机补做 Release 或官网（delta-r1 F3）。 |
| 已发布、下游失败 | publish job 成功，npm 已有 0.16.52，Windows 双源就绪检查或分发失败 | 不结束本次部署，未决记录保持占用 prod。保留原 tag、SHA 与冻结制品，按「公开 tag 发布的 Windows 公网升级就绪门」的「制品交接和恢复」，在原 run 中重试失败的 job。不在本机执行 `release-gate.mjs deploy-website`、`wrangler pages deploy` 或手工补建 Release。全部成功后，以同一 `deploy_id` 继续「发布后同步」。重试仍无法完成时，未决记录保持占用，交由人决定。 |
| 结果未知 | 无法判定 registry 是否已有 0.16.52 | 不结束部署、不开新版本，未决记录保持占用。按既有 registry 与来源证明核验流程确认状态后，归入上面三种之一。 |

### 回滚（档 D）

公开发布后发现严重缺陷时，经用户另行确认才执行：

- npm 侧：把 `latest` 回指 0.16.22，并 deprecate 0.16.52。
- GitHub：撤销 `v0.16.52` Release 的 latest 状态，并复核当前版本。
- 本机：凭冻结的 SHA-256 校验 0.16.51 回滚制品，用绝对路径回装；如需回到公网版本，从 registry 安装 0.16.22。

已发布的版本与 tag 保留，修复另走新版本。仅官网文档有误时以新版本修复前滚，npm 指针保留。

### 发布后同步、记账与本机切换（C11）

1. **同步官网发布数据**：公网制品核对通过后，在 `website/` 执行 `npm run generate:releases -- --strict`，校验 `website/src/data/releases.json` 的 `latestVersion` 为 0.16.52 并提交。registry 传播未完成时等同步后重新生成。
2. **写部署记录**：在 `logos/resources/verify/deployment-report.md` 追加标题含 `release-0-16-52` 的一节。
   - 节首两行依次为 `public_release_version: 0.16.52`、`public_release_commit: <发布 SHA>`。
   - 正文记录：冻结值、0.16.51 回滚制品 SHA-256、四道门证据、`verify --release` 运行 ID、`deploy_id` 与未决记录核对、tag 说明摘要、publish.yml run 与各 job 结论（含重试），以及 registry tarball SHA-256 与 Release、官网证据。
3. **记账**：执行 `openlogos deploy --env prod --complete <deploy_id> --result done`，核对账本 done 记录的 `ref` 与 `release_run_id`，以及 `release-0-16-52` 目录下的 `DEPLOY_DONE`。
4. **本机全局切换**：从 registry 执行 `npm install -g @miniidealab/openlogos@0.16.52`。
   - 新 shell 确认入口 realpath 在全局安装包内、`--version` 为 0.16.52、包内 asset manifest 自洽并与 registry tarball 同源。
   - 比较随包 guard 模板 `claude-plugin-template/bin/guard-check` 与本仓托管副本 `.claude/openlogos/bin/guard-check` 的 SHA-256；不同则按既有同步机制执行 `openlogos sync` 并读回复核。
   - 安装或身份校验失败时，用绝对路径回装 0.16.51 回滚制品。
   - 此次切换使用 registry 字节，test 环境账本不追加记录，部署记录写明实际 `test.current_ref` 与原因。
5. **执行 smoke**：在提案上下文中执行 `openlogos smoke --env prod`。本次要求的用例（SMOKE-core-468 起及复用用例）全部通过，才认定 smoke 完成。

### 验收历史与提交

- 本仓 `.gitignore` 排除 `logos/resources/*`。验收历史只以 `git add -f -- <具体文件>` 纳入本提案自己产生的记录：
  - 提案级 verify、`verify --release`、smoke 各自写出的记录，运行 ID 取自各自 JSON 输出；
  - 逐个核对记录的 `slug` 为 `release-0-16-52`，或 `commit.head` 为发布 SHA。
- 不对 `logos/resources/verify/history/` 整目录暂存，其中可能存在其他提案未跟踪的本机记录。
- `verify --release` 的记录随发布后的证据提交，不改发布 SHA；注释 tag 使用 `release-gate.mjs` 读取的原始记录。
- 部署报告、`releases.json` 与发布后证据在打 tag 之后另行提交。归档后，master 再快进到归档提交并推送。

### 追溯

- 来源提案 `release-0-16-52`，决策 C01～C12。
- 复用：
  - 「本仓 prod 发布（release-gate-and-shared-coverage）」（本提案修改其第 1、4、5、7 步，按 C12 加入提案通道）；
  - 「公开 tag 发布的 Windows 公网升级就绪门」；
  - 「OpenLogos 0.16.21 公开发布方案（npm / GitHub Release / 官网，含官网文档补齐）」的四道门。
- smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.52 公开发布 smoke（SMOKE-core-468～474）」及其复用用例。
- 测试：`core-S43-test-cases.md`「S43 发布提案内经提案通道打 tag 测试（release-0-16-52）」UT-S43-30。
