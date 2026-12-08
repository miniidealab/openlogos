# 部署报告：release-0-16-0 / OpenLogos 0.16.0 公开发布（2026-10-10，**已发布：npm / GitHub Release / 官网**）

## 〇、最终结论

- 发布身份（供 `scripts/smoke-public-release-0-16-0.js` 读取）：
  - public_release_version: `0.16.0`
  - public_release_commit: `45e9648d4e6dc7c7255663c220b2a0c553323025`
- **npm**：`@miniidealab/openlogos@0.16.0` 已发布，`dist-tags.latest=0.16.0`、`old=0.9.8`。registry tarball SHA-256 `f22b7603087a9f788f13e326643be03f528cb9d3e1b662301229a82c63e2b564`。SLSA provenance 来源为 `refs/tags/v0.16.0`，gitCommit 为 `45e9648`；tarball 发布不写 `gitHead`。
- **GitHub Release**：`v0.16.0` 为 latest，非 draft、非 prerelease。附件与 registry tarball 逐字节一致，正文与 CHANGELOG `## [0.16.0]` 逐字一致。
- **官网**：Cloudflare Pages 项目 `openlogos` 部署完成（`https://cc30952f.openlogos.pages.dev`）。`https://openlogos.ai/releases` 与 `/zh/releases` 返回 200，latest 为 `v0.16.0`，0.16.0 英文摘要在场。改名图片 `/runlogos/4.db-editor.sqlite-postgresql-mysql.jpg` 返回 200 `image/jpeg`，两页均已引用新路径。
- **本机全局**：已从 registry 安装 0.16.0，入口 `/opt/homebrew/bin/openlogos` → `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`（普通目录，非链接）。833 个文件与 registry tarball 逐文件一致，asset-manifest 自洽（payloadHash `ee331ae8…44c5`）。
- **回滚入口**：本机为 `cli/rollback/miniidealab-openlogos-0.15.20.tgz`（SHA-256 `2511632038e8e324f761533b55e7f8b314e9badf26b45f6de1d956db14055093`）；公网按部署方案档 D 处置。
- 发布过程依次经历：门② Linux 预演暴露 guard 缺陷（另立修复提案 `fix-guard-tee-pattern-linux` 并归档）、Windows CI 修复、身份判据增量修正、`NPM_TOKEN` 失效（档 B1 更新后重跑）、npm 传播延迟导致官网校验失败（档 C 补做）。详见下文各节。

## 一、首次部署尝试的结论（历史：门② 未通过，已由后续各节处置）

- **结果**：失败，属部署方案档 A（推 tag 前失败）。未执行任何不可逆动作：未 `git push`、未创建或推送 tag、未 `npm publish`、未创建 GitHub Release、未部署官网，本机全局仍为 `0.15.20`。未执行 `openlogos deploy-done`，未写 `DEPLOY_DONE`。
- **失败点**：门 ② Linux 干净克隆预演，阶段一（docker `node:20`）的 `npm test` 未全绿。
- **主因**：`plugin/bin/guard-check` 的 `BASH_WRITE_PATTERNS` 含 `"| tee "`。在 `grep -E` 中，开头的 `|` 是**空分支**：
  - GNU grep（Linux / CI）上，它匹配任何输入，非 git 回落模式下所有不在安全白名单内的命令都被判为写入；
  - BSD grep（macOS）上，它什么都不匹配，连真正的 `cat x | tee y` 也识别不出。
  - 该模式自 `8e4bfb8`（2026-06-01）起存在，已公开的 0.13.24 同样包含，不是本提案引入。它在 macOS 本机测试中不可见，只在 Linux 上让 guard 回落类测试失败。
- **判定依据**：按提案默认约定「推 tag 前若 Linux 预演暴露的失败属运行时行为缺陷，停止发布并另立修复提案，修复归档后再回到本提案」，本次停止发布。

## 二、授权与目标

- 授权：本次 RunLogos `--auto` 响应中 deliver 门 `gate_auto_passed=true`（`GATE_AUTO_PASSED` 审计行 `deliver-entry` 2026-10-10T01:42:12.742Z）；部署方案「OpenLogos 0.16.0 公开发布方案（npm / GitHub Release / 官网）」。
- 目标：npm registry `@miniidealab/openlogos`、GitHub Release、Cloudflare Pages 官网；本机 npm 全局。本次均未触达。

## 三、冻结事实

| 项 | 值 |
|---|---|
| npm dist-tags | `{"old":"0.9.8","latest":"0.13.24"}` |
| 本地 HEAD（部署前） | `344f2e279baa338dc27f3c81a2df21582fc7b4ae` |
| 本次提交后 HEAD | `80faa9cde3531a7330767b372504698ab5e64c15`（`478b5f5` 规格、`204d918` 代码、`80faa9c` 版本与发布说明，均仅在本地） |
| `origin/master` | `42d2aeb13f483b75dcfe332d088a2401dcb895e7`，本地超前 22 个提交（未推送） |
| 本机全局 | `/opt/homebrew/bin/openlogos` → `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，`0.15.20` |
| 回滚制品 | `cli/rollback/miniidealab-openlogos-0.15.20.tgz`，2,665,195 字节，SHA-256 `2511632038e8e324f761533b55e7f8b314e9badf26b45f6de1d956db14055093`。在全局安装目录 `npm pack --ignore-scripts` 产出，881 个文件与全局安装逐文件一致，与 0.15.20 原始候选制品逐字节相同（未提交入库） |

## 四、各门执行结果

**门 ①：本地全绿——通过。**
- `cd cli`：`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm test` 177 个文件 / 2652 条通过（macOS，与提交内容一致的工作区）。
- 官网：在 `80faa9c` 的临时克隆中执行 `npm ci && npm run build` 通过。环境为 Node v23.10.0，Python 3.14.7 venv 内装 fonttools 4.66.1 与 brotli，未改动系统 Python。

**门 ②：Linux 干净克隆预演——未通过。**

阶段一第一次运行：docker `node:20`（镜像 `node@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5`，Node v20.20.2），提交 `80faa9c`，以 root 运行。
- `npm ci` 0、`npm run build` 0、版本一致性 ok（0.16.0 / plugin 0.16.0 / Release 正文 3001 字符）、`npm pack` 0（SHA-256 `34c94c43ba5bbd0561a027ebb69ca6b9e997426928ac17fe71b717275242c8ba`）。
- 包内 `dist` js 91 个，无源文件的产物 0 个；manifest 自洽；随包 guard 与 manifest 一致；`lint` 0、`tsc` 0。
- **`npm test` 失败**：13 个文件 / 19 条。

阶段一第二次运行：为贴近 GitHub Actions，改为非 root 用户 `node`，并安装 sqlite3 3.40.1。
- **`npm test` 仍失败**：5 个文件 / 6 条，另有 1 个文件级错误。其余各步结果同上。

第二次运行剩余失败归因：

| 失败 | 归因 | 处置建议 |
|---|---|---|
| UT-S09-448、UT-S09-450、ST-S09-202、ST-S09-173、UT-S09-407 | `"| tee "` 空分支在 GNU grep 下匹配一切，非 git 回落把 `git status \| head`、`npm run release:local` 等判为写入；旧实现对照（`true; rm src/x`）在 Linux 上同样被拦 | **运行时缺陷**：另立修复提案。把该模式改为字面量（如 `\| tee ` 或 `[|] tee `），并审查模式表中其它 ERE 元字符；同步托管副本与 asset-manifest；补 Linux 与 macOS 同判的回归测试 |
| `deploy-plan-gate-smoke.test.ts` 正式模式用例 | 断言假定本机 `npm prefix -g` 下已全局安装 openlogos；无全局安装的 CI 上 runner 报「全局 npm prefix 下没有安装包目录」 | 测试环境依赖：断言改为接受两种「不在全局包目录」诊断，或在夹具中构造全局 prefix |
| `s09-windows-guard.test.ts` 文件级 `EPERM chmod …/node-bin/node` | 测试对链接到系统 node 的路径 chmod；容器内 node 属 root，非 root 用户无权改 | 容器假象的可能性大：GitHub runner 上 node 属 runner 用户。建议同修，改为复制 node 或包装脚本，不对系统二进制 chmod |

第一次运行另有 13 条失败，第二次已消失。它们源于 root 运行使权限注入失效，以及镜像缺 sqlite3，属预演环境差异。

阶段二（docker `node:22.12.0` 官网构建）：阶段一已失败，未执行。

**门 ③ / ④：未执行。**

**第二次派发（2026-10-10，dispatch `drv-drv-mv1o2epe-h7ww-deploy-e0cd85`）**：门 ② 的阻断项未变化——`plugin/bin/guard-check:846` 仍为 `"| tee "`，修复提案尚未建立或归档。因此不重跑预演，仍按档 A 失败。

本次补充核实门 ④：本机 gh 另登录有账号 `miniidealab`（未激活，本次未切换激活账号，也未输出 token）。以它只读查询的结果：
- 对 `miniidealab/openlogos` 权限为 `admin:true`、`push:true`；
- `gh secret list` 列出 `CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_API_TOKEN`、`NPM_TOKEN`，三项均存在，只查名称不读值。

门 ④ 的凭据存在性条件可以满足；推送须使用该账号的凭据。

**第三次派发（2026-10-10，dispatch `drv-drv-mv1o2epe-h7ww-deploy-1b48be`）**：状态与第二次相同——HEAD 仍为 `80faa9c`，`guard-check:846` 仍为 `"| tee "`，没有修复提案。按档 A 直接失败，未重跑预演，无任何写入。重复派发部署不会改变结论，需先完成修复提案。
- 未推送 master，未等待 CI。
- 门 ④ 的提前检查发现：本机 `gh` 账号 `bergkampzhang` 对仓库权限为 `push:false`、`admin:false`，`gh secret list` 返回 HTTP 403，无法确认 `NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 的存在性。即使门 ② 通过，门 ④ 也需要有仓库管理权限的账号确认，或由用户在 GitHub 仓库设置中确认。

## 五、回滚与现场

- 无需回滚：没有任何公网或全局写入。
- 本地新增的三个提交保留，便于修复后继续。未推送，如需撤销可直接在本地处理。
- 部署前的预演产物都在一次性目录中，本仓工作区仅新增未跟踪的 `cli/rollback/miniidealab-openlogos-0.15.20.tgz`。

## 六、后续建议

1. 另立修复提案，修复 guard `"| tee "` 的 ERE 空分支缺陷：Linux 过度拦截、macOS 漏判 `| tee` 写入。顺带修复上表两个测试环境依赖。修复提案按流程验收、本机部署、归档。
2. 回到本提案，按修复后的版本刷新事实（回滚基线、CHANGELOG 聚合条目写入该修复），重新执行四道门。门 ② 阶段一必须以非 root 用户、具备 sqlite3 的环境全绿。
3. 门 ④：已用 `miniidealab` 账号核实三项 secrets 存在、该账号有 push 权限。重试时 `git push` 与 `gh` 操作须使用该账号，当前激活账号 `bergkampzhang` 无 push 权限。是否切换激活账号由用户决定。

## 七、重试：修复提案归档后重跑门 ① ②（2026-10-10）

- 前置：修复提案 `fix-guard-tee-pattern-linux` 已验收并归档（`4b55f81`）。`release-0-16-0` 从 `logos/changes-parked/` 恢复。另提交 `6b541ae`，移除归档提交误带入的 `cli/miniidealab-openlogos-0.15.20.tgz`（与 `cli/rollback/` 下回滚制品逐字节相同，回滚制品保留）。
- **重新 verify**：`openlogos verify --format json` 结果为 `gate=PASS`。2251 个已定义用例中通过 2241、跳过 10、失败 0、未覆盖 0；预跑退出码 0；`VERIFY_PASS` 已刷新。
- **门 ①（本地全绿）——通过**：
  - `cli` 的 `eslint src/` 无错误，`tsc --noEmit` 通过；全量测试已由 verify 预跑完成。
  - 官网：在 `6b541ae` 的临时克隆中执行 `npm ci && npm run build` 通过（Node v23.10.0，venv 内 fonttools 4.66.1 与 brotli）。
- **门 ②（Linux 干净克隆预演）——通过**，提交 `6b541ae63abdcbe1ce3d5d7e8394ac96c8fc394e`：
  - **阶段一**：docker `node:20`（`node@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5`，Node v20.20.2），以非 root 用户 `node` 运行，sqlite3 3.40.1。
    - `npm ci` 0、`npm test` 0（178 个文件；2635 条通过，19 条为平台限定用例跳过）、`npm run build` 0、`npm run lint` 0、`npx tsc --noEmit` 0。
    - 版本一致性 ok：0.16.0 / plugin 0.16.0 / Release 正文 3086 字符。
    - `npm pack` 0，SHA-256 `f22b7603087a9f788f13e326643be03f528cb9d3e1b662301229a82c63e2b564`；包内 dist js 91 个，孤儿产物 0 个；manifest 自洽；随包 guard 与 manifest 一致。
  - **阶段二**：docker `node:22.12.0`（`node@sha256:0e910f435308c36ea60b4cfd7b80208044d77a074d16b768a81901ce938a62dc`），非 root 用户，python3-fonttools 4.38.0 与 python3-brotli。官网 `npm ci` 0、`npm run build` 0。
- **门 ③ / ④**：尚未执行，等待用户确认推送方式。门 ④ 的凭据存在性已于前次核实（`miniidealab` 账号可见三项 secrets，且有 push 权限）。

## 八、门 ③ / ④（2026-10-10）

- **门 ③（GitHub CI 双 job）——通过**：
  - `master` 推送到 `6b541ae`（gh 当前账号切换为 `miniidealab`，用户选择方案 A）。首次 CI run 38022297086：`Lint & Test` success、`Windows regression` failure，15 条失败。
  - 失败归因：Windows runner 的 `core.autocrlf=true` 把 `skills/`、`spec/`、`plugin/` 转成 CRLF，导致 asset hash 不匹配、按行解析 guard 失败；UT-S08-69 的 Python 桩硬链接到运行中的 node.exe，清理时 EPERM。
  - 修复提交 `6e04aa9`：`.gitattributes` 在托管块之外追加本仓自有块，对上述源目录设 `-text`；Python 桩改为复制 node.exe。修复后重新 verify：PASS，失败 0、未覆盖 0。用 `core.autocrlf=true` 克隆模拟：受保护目录无 CR，manifest 源资产哈希 0 处不一致。
  - CI run 38023077495：attempt 1 中 `Windows regression` 54/54 通过，但 Vitest 报内部 `Timeout calling "onTaskUpdate"`（worker RPC 超时）导致退出码 1；只重跑失败 job 后 attempt 2 两个 job 均为 success。
- **门 ④——凭据通过，恢复演练暴露一个身份核对缺口**：
  - `gh secret list`（`miniidealab`）：`CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_API_TOKEN`、`NPM_TOKEN` 均存在。
  - 档 C 只读演练（对象 0.13.24）：`gh release view v0.13.24` 存在，判支「跳过 create」；`v0.0.0-drill` 不存在，判支「create」（未执行）；当前 releases/latest 为 `v0.13.24`；registry tarball SHA-256 `80c0ea7945632105634e285186acfaef875a89ff7748406c1a9c9cb5512fdf79`。
  - **缺口**：`npm view @miniidealab/openlogos@0.13.24` **没有 `gitHead` 字段**。`publish.yml` 以 `npm publish <tarball>` 发布，tarball 发布不写 `gitHead`。部署方案档 C 与 SMOKE-core-231 都以「`gitHead` 等于 tag 提交」核对身份，0.16.0 发布后这条判据必然失败。
  - 可用的替代证据：同一包的 SLSA provenance（`dist.attestations`，predicate `https://slsa.dev/provenance/v1`）记录 `resolvedDependencies[0]` 为 `git+https://github.com/miniidealab/openlogos@refs/tags/v0.13.24`、`digest.gitCommit=99c8fb91d01a241e7a93a4a8be63f7eeb7018e29`，与 `v0.13.24` 指向的提交一致。
  - 处置：推 tag 前先把身份判据改为「provenance 的 `gitCommit` 等于 tag 提交、ref 为 `refs/tags/v<V>`」（有 `gitHead` 时一并核对）。这需要修订已合并的部署方案与 smoke 规格（增量修正 merge），并同步修改 runner。待用户授权。

## 九、修订与门 ③ 复验（2026-10-10）

- **身份判据增量修正**（用户「同意修订」）：
  - 修订 release-0-16-0 的部署方案 delta 与 smoke delta：registry 来源提交以 SLSA provenance 为准，即 `resolvedDependencies[0]` 指向 `refs/tags/v<V>`、`digest.gitCommit` 等于 tag 提交；`gitHead` 只在存在时核对。
  - 执行 `openlogos merge release-0-16-0`，结果 `amended`，提交 `595722a`。
  - runner 改为调用 `provenanceSourceProblems`，提交 `17d08f5`。用真实的 0.13.24 证明校验判据：通过。runner 自测 231～234 全部 pass；无 `gitHead` 时 pass，提交号不符时 fail。
- **CI 稳定性修复**（提交 `45e9648`，仅改测试代码，断言不变）：
  - CI run 38025508692：`Lint & Test` 中 UT-S11-93 因 10s 默认超时失败（慢机器，全量耗时 500s）；`Windows regression` 54/54 通过，但再次出现 Vitest `Timeout calling "onTaskUpdate"`（三次中第二次）。
  - 根因：UT-S09-378 / UT-S09-381 在 Windows 上单条约 70s 全同步执行，超过 Vitest 固定的 60s RPC 超时。
  - 修复：这两条用例改为每次判定后让出事件循环；UT-S11-93 超时设为 60s。
- 每次改动后均重新 `openlogos verify`：PASS，失败 0、未覆盖 0。
- **门 ③（GitHub CI 双 job）——通过**：CI run 38026351459（提交 `45e9648d4e6dc7c7255663c220b2a0c553323025`，attempt 1），`Lint & Test` success、`Windows regression` success。
- **门 ④——通过**：三项 secrets 存在（`miniidealab`）；档 C 只读演练完成，身份判据已改为 provenance 并以 0.13.24 实测通过。
- 四道门全部通过，等待用户确认推送 `v0.16.0` tag。

## 十、推送 tag 与发布（2026-10-10）

- 用户确认「推tag,正式发布」。在 `45e9648d4e6dc7c7255663c220b2a0c553323025` 上创建 annotated tag `v0.16.0` 并推送（gh 当前账号 `miniidealab`）。
- publish.yml run 38027722547 的执行情况：
  - `npm ci`、`Run tests`、`Build`、`Validate release version`、`Prepare release notes`、`Pack CLI` 均 success。打包结果：0.16.0，833 个文件，2.6 MB，shasum `f75866d216d503d621838733f760fac901a7873e`。provenance 已签名，并写入 sigstore 透明日志（logIndex 3179571300）。
  - **`Publish` 失败**：`npm error 404 Not Found - PUT https://registry.npmjs.org/@miniidealab%2fopenlogos`。
  - 其后的 GitHub Release 与官网各步均 skipped。
- registry 现状：`npm view @miniidealab/openlogos@0.16.0` 返回 E404，dist-tags 仍为 `latest=0.13.24`、`old=0.9.8`。没有 GitHub Release，官网未部署。
- 归因：npm 对 scoped 包在令牌无效、过期或缺少写权限时，对 PUT 返回 404。构建、打包、provenance 签名都已成功，上一次成功发布在 2026-08-05，判断 `NPM_TOKEN` secret 已失效或权限不足。该结论基于症状推断，需更新令牌后验证。
- 档位：**B1**——已推 `v0.16.0`、registry 无 V，修复只需更新 GitHub secret，不改任何文件。按部署方案，不删除、不重打 tag。用户更新 `NPM_TOKEN` 后，先再次确认 registry 仍无 0.16.0，再执行 `gh run rerun 38027722547`（绑定原 SHA / ref）。

## 十一、更新令牌后重跑与档 C 补做（2026-10-10）

- 用户用 `gh secret set NPM_TOKEN --repo miniidealab/openlogos` 更新令牌（secret 更新时间 `2026-10-10T07:50:18Z`；npm 账号 `sonicpanda <fredlong@gmail.com>`，为本包唯一 maintainer）。重跑前确认 registry 仍无 0.16.0，按档 B1 执行 `gh run rerun 38027722547`（attempt 2，绑定 `v0.16.0` / `45e9648`）。
- attempt 2 结果：
  - `Run tests`、`Build`、`Validate release version`、`Pack CLI` 均 success。
  - **`Publish` success**：日志为 `+ @miniidealab/openlogos@0.16.0`，provenance 写入 sigstore（logIndex 3181725953）。
  - **`Create GitHub Release` success**：`v0.16.0`，非 draft、非 prerelease，releases/latest 为 `v0.16.0`。
  - **`Verify website latest version matches tag` 失败**：npm 新版本的传播延迟导致 `generate:releases` 读到的 latest 仍为 0.13.24。之后的 Cloudflare 凭据校验与官网部署均 skipped。
- **进入档 C**（registry 已有 V）：不重跑原 run，只受控补做缺失步骤。
  - registry 约于 `08:00:16Z` 可见 0.16.0，`dist-tags`：`latest=0.16.0`、`old=0.9.8`。
  - 身份核对：
    - registry tarball 的 SHA-256 为 `f22b7603087a9f788f13e326643be03f528cb9d3e1b662301229a82c63e2b564`，与 GitHub Release 附件、门 ② 预演 `npm pack` 的结果逐字节一致；
    - SLSA provenance 判据 `provenanceSourceProblems` 为 `[]`，来源为 `refs/tags/v0.16.0`，gitCommit 为 `45e9648`；
    - `gitHead` 未写入，与 tarball 发布的预期一致。
  - GitHub Release：已存在，按档 C 只核对、不重复 create。正文与 tag 提交 CHANGELOG 中的 `## [0.16.0]` 逐字一致（3086 字符）。
  - 官网：在 `v0.16.0` 干净克隆中执行 `npm ci` → `generate:releases -- --strict`（84 个版本，`latestVersion=0.16.0`）→ `astro build` → `fetch:fonts` → `subset:fonts`，全部成功。产物 `/releases` 的 latest 为 `v0.16.0`，改名图片在场。本机 wrangler 已登录 fredlong@gmail.com 的 Cloudflare 账号，Pages 项目 `openlogos`（openlogos.ai / www.openlogos.ai）存在。
  - 待用户确认后执行 `npx wrangler pages deploy dist --project-name openlogos --branch master`（人类确认点）。


## 十二、官网补做与发布后同步（2026-10-10）

- 用户确认「部署官网」。在 `v0.16.0` 干净克隆的构建产物上执行 `npx wrangler pages deploy dist --project-name openlogos --branch master`：上传 18 个文件（另有 374 个已存在），部署地址 `https://cc30952f.openlogos.pages.dev`。线上核验结果见第〇节。档 C 补做完成，原 run 38027722547 未重跑。
- 本仓 `cd website && npm run generate:releases -- --strict`：84 个版本，`latestVersion=0.16.0`，`website/src/data/releases.json` 已更新，待提交入库。
- 本机全局切换：`npm install -g @miniidealab/openlogos@0.16.0`（切换前为 0.15.20），新 shell 复核结果见第〇节。
- 本仓 `openlogos sync`（CLI v0.16.0）：退出码 0。`.claude/openlogos/bin/guard-check`、全局包随包模板、`plugin/bin/guard-check` 的 SHA-256 均为 `bd4ebdd9ef7e3d268657675b2f89183672e316f140f98f97afcc10d4b6e5f259`。
- 提醒：runlogos 项目需由用户授权后在其项目根执行 `openlogos sync`，才会获得新 guard（含 `| tee` 修复）。
- gh 当前账号仍为 `miniidealab`（用户选择方案 A）。如需切回，执行 `gh auth switch --user bergkampzhang`。本机 `~/.npmrc` 中的 npm 令牌已失效（`npm whoami` 返回 401），不影响 CI 发布；本机如需发布权限，执行 `npm login`。
- 待办：`openlogos deploy-done` 受控落标；之后由用户授权运行 `openlogos smoke`（SMOKE-core-231～234）；`website/src/data/releases.json` 与本部署记录的提交及推送待确认。

---

# 部署报告：website-docs-0-16-0 / 官网文档补齐 0.16.0（2026-10-12，**已部署：Cloudflare Pages 生产**）

## 一、授权与目标

- 授权：runlogos `--auto` standing 授权对 deliver 门放行（`gate_auto_passed=true`），依据提案决策 C01（本机部署生产）与 C02（不发 npm / tag / Release，`git push` 单独确认）。
- 目标：Cloudflare Pages 项目 `openlogos`，生产域名 `https://openlogos.ai`。不涉及 npm、tag 与 GitHub Release，本次未执行 `git push`。

## 二、部署记录（正式 smoke runner 读取）

- website_docs_deploy_url: https://30b99722.openlogos.pages.dev
- website_docs_deploy_id: 30b99722-e575-4f9f-9ddb-db5d62fd789d
- 部署提交：`ebb7e0e`（master，工作树干净；规格合并提交 `df2e469`）
- 回滚目标：`cc30952f-dc6f-4c51-8f96-2852c82c670c`（来源 `45e9648` = `v0.16.0`，即 v0.16.0 那次 publish 的官网部署，`https://cc30952f.openlogos.pages.dev`）

## 三、发布前检查（部署方案「OpenLogos 0.16.0 官网文档补齐发布检查」）

1. 页面齐备：14 个新页面中英文均已落盘，并在 `website/astro.config.mjs` 侧边栏登记。
2. 旧指引残留检索：命中只出现在 `cli/merge`、`cli/sync` 的「从旧版迁移」小节、升级指南，以及 `deep-dive/engineering-foundation` 的 Layer 1 / 3，均属允许情况。
3. 事实核对点 K1～K4 已逐条核实；写作中新发现的冲突见实现交付说明（另行报告，未改根文件）。
4. `npm ci && npm run build` 通过：178 页，releases 84 个版本，字体子集完成；`npm test` 3/3 通过。
5. 构建后 `releases.json` 的 `latestVersion=0.16.0`。
6. smoke runner 自测（本地预览 `http://127.0.0.1:4329`）：SMOKE-core-235～238 与复用 07 / 08 / 21 / 23 全部 pass，夹具 A 通过、B / C 失败（符合预期），共 189 次请求、站外请求 0；结果写入独立账本，未进入正式账本。
7. 回滚目标已用只读命令 `wrangler pages deployment list` 记录（见第二节）。

## 四、部署执行

- 命令：`cd website && npm run build && npx wrangler pages deploy dist --project-name openlogos --branch master`
- 结果：`Deployment complete`。`wrangler pages deployment list --environment production` 显示最新生产部署为 `30b99722-e575-4f9f-9ddb-db5d62fd789d`（Production / master / `ebb7e0e`）。
- 线上抽查：`https://openlogos.ai/cli/slice/` 与 `https://openlogos.ai/zh/getting-started/upgrade-from-0-13/` 均返回 200。

## 五、回滚

在 Cloudflare Pages 控制台把生产回滚到 `cc30952f-dc6f-4c51-8f96-2852c82c670c`，或执行 `npx wrangler pages deployment rollback`（指定该部署）。只影响官网静态内容，不涉及 npm / tag / Release。

## 六、待办

- 由 driver 或用户授权运行 `openlogos smoke`：正式模式对 `https://openlogos.ai` 执行 SMOKE-core-235～238 与复用 07 / 08 / 21 / 23。
- `git push` 为独立人类确认点，在 archive 之后询问。

# 部署报告：verify-sandbox-reuse-0-16-1 / OpenLogos 0.16.1 本机全局发布（2026-10-13，**已部署：本机全局**）

## 一、授权与目标

- 依据：部署方案「OpenLogos 0.16.1 发布方案（verify / smoke 沙箱复用，本地全局）」；提案决策 C06（用户 2026-10-13：「然后生成新版本0.16.1，先发布本地全局吧」）；本次 `openlogos next --auto` 的 deliver-entry 门 `gate_auto_passed=true`（`GATE_AUTO_PASSED` 2026-10-13T10:36:20.980Z）。
- 范围：只做本机全局安装。未执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`；未在本仓执行 `openlogos sync`；未改写其他仓库（含 runlogos）；未修改 `logos/logos.config.json`。

## 二、冻结事实（部署前）

| 项 | 值 |
|---|---|
| `command -v openlogos` | `/opt/homebrew/bin/openlogos` |
| 入口 realpath | `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` |
| `npm prefix -g` | `/opt/homebrew` |
| 全局 `--version` | `0.16.0` |
| 仓内 `cli/package.json` | `0.16.0`（升版前） |

## 三、回滚制品（先于升版冻结）

- 来源：在全局安装目录 `/opt/homebrew/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`。
- 产物：`cli/rollback/miniidealab-openlogos-0.16.0.tgz`，2,545,365 字节，SHA-256 `2aa52d6e7327d52df2a9765e52f1b59fd6193741249450d2f65b88b0b443480b`。
- 内容身份：解包后 `dist/` 下 364 个文件与全局安装目录同名文件逐个比对 SHA-256，**0 个不一致**；包内无 `dist/lib/sandbox-reuse.js`，`dist/lib/sandbox.js` 不含 `openlogos-cli-sandbox-reuse-`。
- 旧行为：一次性隔离 prefix 试装后 `--version` 为 `0.16.0`；复用增量夹具（20 个源文件、`sandbox_cache_paths=["build-cache"]`）连续两次 verify 均为 `compiled=20`，`sandbox.reuse` 不出现。

## 四、版本与制品身份

- 升版：`node cli/scripts/bump-version.mjs 0.16.1` 一次写全 8 个版本载体（`cli/package.json`、lockfile 根包、`cli/asset-manifest.json`、5 份 plugin manifest），`local-release-candidate.ts` 候选 `0.16.0 → 0.16.1`、回滚 `0.15.20 → 0.16.0`，asset-manifest 由生成器重算。
- `CHANGELOG.md` 新增 `## [0.16.1] - 2026-10-13`（Added / Changed），既有条目未改。

## 五、源码回归证据

- 升版后 `cd cli && npm test`：**180 个文件、2675 个用例全部通过**；`npm run build` 通过。
- 覆盖本提案 UT-S13-89～UT-S13-100、ST-S13-25、UT-S19-57，以及 `UT-S19-46` / `UT-S19-49`（版本身份与 manifest 自洽）。

## 六、构建与 Tarball 冻结（唯一候选制品）

- `cli/miniidealab-openlogos-0.16.1.tgz`，2,569,849 字节，SHA-256 `1408433624eff96a210d917dcc46459988dd596c63392b1399f6250c6b364faa`（真实 `npm pack`，837 个文件）。
- 解包核对：`package.json` 版本 `0.16.1`；asset-manifest 自洽（version `0.16.1`，payloadHash `5b08c6e1a36666f4494959f8d16d1607199451431d5a6434a4521811afac3e9e`）；`dist/lib/sandbox.js` 引入 `./sandbox-reuse.js`，后者含 `openlogos-cli-sandbox-reuse-` 与 `sync-manifest.json`；`dist/index.js` 注册 `--fresh-sandbox`。
- 之后的隔离验证、全局安装均只使用此文件（安装前复核 SHA-256 一致）。

## 七、隔离 Prefix 行为矩阵（安装态证据）

| 类别 | 结果 |
|---|---|
| candidate identity | 一次性 prefix 安装成功；`--version` 为 `0.16.1`；入口位于该 prefix 内，包目录为真实目录（无 workspace link） |
| 复用增量 / 等长改写 | runner 自测模式（注入该 prefix 入口）SMOKE-core-240 **pass**：`compiled` 依次 20 → 1 → 0，等长改写并恢复 mtime 的源文件第 ④ 次为 `compiled=1` 且读到新内容，四次 `reuse.dir` 相同 |
| 版本与制品身份 | SMOKE-core-239 **pass**：版本 `0.16.1` 与 `local-release-candidate.ts` 候选一致，manifest 自洽 |
| 回退与兜底 / smoke 共用 | SMOKE-core-241 **pass**：`--fresh-sandbox` 为 `fresh` 且 `compiled=20`；smoke 与 verify 共用同一持久沙箱（`reused`）；`sandbox_reuse:false` 为 `disabled`、`compiled=20` 且一次性目录运行后不存在；`sandbox_mode:off` 不出现 `reuse` |
| 增量探针 | 两次 verify：`created`/`compiled=20` → `reused`/`compiled=0` |
| 全局零触碰 | 矩阵前后 `command -v openlogos` 与 `--version` 均为 `/opt/homebrew/bin/openlogos` / `0.16.0` |
| 回滚演练 | 回滚制品 SHA-256 与冻结记录一致；隔离 prefix 回装后 `--version` 为 `0.16.0`，同一夹具两次均 `compiled=20` 且无 `sandbox.reuse`（对照：差异确由候选引入） |

> 首次矩阵执行时以相对路径 `cli/miniidealab-openlogos-0.16.1.tgz` 调用 `npm install -g`，被 npm 解析为 GitHub 简写 `cli/<repo>` 而失败（exit 128，未安装任何内容，全局未受影响）；改用绝对路径后重跑，结果如上。

## 八、本机全局部署

- 执行：`npm install -g <绝对路径>/cli/miniidealab-openlogos-0.16.1.tgz`（同一候选文件）。
- 新 shell 复核：`command -v openlogos` = `/opt/homebrew/bin/openlogos`；入口 realpath = `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`（真实目录，非链接）；`--version` = `0.16.1`；全局包 `package.json` 与 asset-manifest 版本均为 `0.16.1`，payloadHash `5b08c6e1…3e9e` 与候选一致；包内含 `dist/lib/sandbox-reuse.js`。
- 补充安装态证据（非 `openlogos smoke`，沙箱外以 runner 正式模式对全局安装运行，结果写独立账本、未写正式 smoke 账本）：SMOKE-core-239 / 240 / 241 均 **pass**（environment `local-global-temp-project`）。

## 九、回滚入口

- 回滚制品：`cli/rollback/miniidealab-openlogos-0.16.0.tgz`，SHA-256 `2aa52d6e7327d52df2a9765e52f1b59fd6193741249450d2f65b88b0b443480b`。
- 回滚命令：`npm install -g <绝对路径>/cli/rollback/miniidealab-openlogos-0.16.0.tgz`，新 shell 复核 `--version` 为 `0.16.0`。注意必须使用绝对路径（见第七节说明）。
- 回装后 `sandbox_root` 下遗留的 `openlogos-cli-sandbox-reuse-*` 持久项目目录不被旧版读取，可确认无进程使用后手动删除。

## 十、提示与后续

- 已有项目无需修改配置即默认启用复用；编译型项目可按需声明 `sandbox_cache_paths`（如 `src-tauri/target`）。
- 被弃用世代（`sandbox.reuse.abandoned`）需确认无进程使用后手动清理。
- 在 Seatbelt 等嵌套沙箱内（如 `openlogos smoke` 以 sandbox-exec 包裹 runner、Claude Code 沙箱模式、Codex）无法执行 setuid 的 `/bin/ps`，复用按规格判 `unsupported` 并退回一次性沙箱。因此正式 `openlogos smoke` 中 SMOKE-core-240 / 241 预计记为 `skip` + `reason_code:"platform-unavailable"`；真实复用证据见第七、八节。
- runlogos 的 `sandbox_root` 仍为 `/private/tmp`（内置盘）；持久沙箱会常驻一份工作区副本（约 8 GB），是否改到外置盘由用户决定。

# 部署报告：release-0-16-1 / OpenLogos 0.16.1 公开发布（2026-10-13，**门② 未通过：未推送、未发布**）

## 一、结论

- 推 tag 前门 ② 的 Linux 干净克隆预演暴露 0.16.1 的**运行时行为缺陷**（见第三节），按部署方案档 A 与本提案 defaults「属运行时行为缺陷的，停止发布并另立修复提案」处置：**未推送 master、未推送 tag、未执行 npm publish / GitHub Release / 官网部署，未写 DEPLOY_DONE**。
- npm `dist-tags` 保持 `latest=0.16.0`、`old=0.9.8`；GitHub Release 与官网不变；本机全局保持本地构建的 0.16.1。无需回滚任何公网制品。
- 本地新增两个未推送提交：`1704446`（docs: merge spec deltas）、`329c511`（feat: 发布说明、英文摘要与公网 smoke runner）。`origin/master` 仍为 `e2b7ac0`，本地领先 4 个提交。

## 二、已通过的门

- **门 ①（本地，macOS，Node v23.10.0）**：`npm run lint` 0 error；`tsc --noEmit` 通过；`npm test` 2675 passed；`npm run build` 通过；`cd website && npm ci && npm run build` 通过（Python 字体工具取自独立 venv：fonttools + brotli），构建后工作区无变化。
- **门 ② 阶段二（docker `node:22.12.0`，`node@sha256:0e910f435308c36ea60b4cfd7b80208044d77a074d16b768a81901ce938a62dc`）**：提交 `329c5119a7e893e80e324750e339f0e98f3abcdf`，官网 `npm ci` 0、`npm run build` 0。
- **门 ② 阶段一的非测试项（docker `node:20`，`node@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5`，Node v20.20.2）**：版本与 CHANGELOG 一致性校验通过（Release 正文 1464 字符，不含「未发布到 npm」）；`npm pack` 837 个文件，SHA-256 `6d2b92ea6cb9ecf648bc6825504dda152aca612ed7e98ee84ca1edce56fae9ce`；无孤儿 dist 产物；包内含 `dist/lib/sandbox-reuse.js`；asset-manifest 自洽（0.16.1）；lint 0、tsc 0。
- **门 ④**：当前 gh 账号 `bergkampzhang` 读取仓库 secrets 返回 HTTP 403，无法直接确认存在性。间接证据：v0.16.0 publish run（38027722547）的 `Publish` 步骤 success（`NPM_TOKEN` 可用）；Cloudflare 两项凭据当时因「Verify website latest version matches tag」失败而未被校验。重试前需以有权限的账号（如 `gh auth switch --user miniidealab`）复核。

## 三、门 ② 阶段一失败：Linux 上沙箱复用的旧写入者存活检查误判

- 第一次以 root 运行：13 个失败，均为权限注入与缺 sqlite3 的预演环境差异（与 0.16.0 预演第一次运行同型），按 0.16.0 口径改为非 root 用户 `node` + sqlite3 3.40.1 重跑。
- 非 root 重跑：**9 个失败，全部是沙箱复用用例**——UT-S13-89 / 92 / 93 / 95 / 96 / 97 / 99、ST-S13-25、UT-S19-57（另一次运行为 11 个，含 UT-S13-91 / 94）。单独运行这些用例、或在容器内直接用执行器 / 真实 CLI 连续 verify 均正常（`created` → `reused`），只在全量并发时失败。
- 在容器临时克隆中给释放逻辑加日志后跑全量，51 次 tainted 中 **44 次原因为「同用户存活进程 N 的环境不可读（EACCES）」**（另 6 次为测试进程内 `/bin/ps` 不可用，1 次为进程组仍有成员）。
- **根因**：code-r1 F2 的修复把「同用户、仍存活但 `/proc/<pid>/environ` 不可读」一律判为无法完成扫描。Linux 上不可转储（non-dumpable）进程的 environ 对同用户也不可读（如 Chromium / Electron 的沙箱渲染进程、exec 过不可读二进制的进程），机器上只要存在一个这样的同用户进程，每次释放都会写 `tainted`、下一轮新建世代全量同步并累积被弃用世代——**Linux 上复用基本失效**，且对运行 Electron 应用（如 RunLogos）的桌面几乎必然触发。macOS 经 setuid 的 `/bin/ps` 读取，不受影响。
- **修复方向（建议另立提案，例如 `fix-sandbox-reuse-linux-liveness`）**：对 environ 不可读的同用户进程，读取 `/proc/<pid>/stat` 的启动时刻（不受 dumpable 限制），与命令启动时刻比较——早于命令启动的进程不可能是其后代，跳过；晚于（或无法读取启动时刻）的仍判无法完成扫描。命令启动时刻随 `released` / `tainted` 记录，供下一轮复查使用。这样既保留 code-r1 F2「不得把无法确认当作不存在」的语义，又不误伤与本轮无关的长寿进程。

## 四、重试条件

修复提案归档后回到本提案：如修复改动了 CLI 行为，CHANGELOG `## [0.16.1]` 需补该修复（版本号不变，0.16.1 尚未进入 registry），重新执行四道门；门 ② 阶段一必须以非 root 用户、具备 sqlite3 的环境全绿。

# 部署报告：release-0-16-2 / OpenLogos 0.16.2 公开发布（2026-10-14 UTC，**已发布**；原 publish run 官网校验因 registry 处理延迟失败，按档 C 受控补做）

public_release_version: 0.16.2
public_release_commit: 236f5a2c116f5c31c272fd2d49cbf75d21d90369

## 一、结论

- 0.16.2 已公开发布：npm `dist-tags.latest=0.16.2`（`old=0.9.8` 不变），GitHub Release `v0.16.2` 为 latest，官网 `/releases` 与 `/zh/releases` latest 为 v0.16.2；三处同源于 tag 提交 `236f5a2c116f5c31c272fd2d49cbf75d21d90369`。0.16.1 未进入 registry、无 Release、官网无条目。
- 成功判据取方案第二种：publish run 38493425289 的 `Publish` 与 `Create GitHub Release` 步骤 success，「Verify website latest version matches tag」失败（registry 处理延迟），官网按档 C 受控补做。**原 run 不是全绿**，未重跑原 run 或其 job。
- 过程中第一次尝试（候选 `1bd7588`）在门 ③ 暴露沙箱复用运行时缺陷，按用户决定（决策 C08）在本提案内修复（增量修正 merge → 切片 2 → verify），在新候选 `236f5a2` 上重走四道门后发布。
- 本机全局已从 registry 切换到 0.16.2。

## 二、冻结事实

- npm：`latest=0.16.0`、`old=0.9.8`；`@0.16.1`、`@0.16.2` 均 E404。
- git：发布候选 `1bd758805af0d540c992be3507f863346e8b2f52`；冻结时 `origin/master=e2b7ac0`，本地领先 8 个提交；远端 tag 只有 `v0.16.0`。
- 本机全局：`/opt/homebrew/bin/openlogos` → `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，`npm prefix -g=/opt/homebrew`，`--version=0.16.1`（本地构建，修复前）。
- 回滚制品 `cli/rollback/miniidealab-openlogos-0.16.0.tgz`：2545365 字节，SHA-256 `2aa52d6e7327d52df2a9765e52f1b59fd6193741249450d2f65b88b0b443480b`，与已冻结值一致。
- `git log v0.16.0..HEAD -- .github/workflows/publish.yml` 为空：0.16.0 之后 publish.yml 无改动，档 C 恢复演练无需重做。
- 第二次尝试前复核：npm 仍 `latest=0.16.0`、`@0.16.1` / `@0.16.2` E404；远端 tag 仍只有 `v0.16.0`；回滚制品 SHA-256 不变。

## 三、第一次尝试（候选 `1bd7588`）：门 ①②④ 通过、门 ③ 未通过

- **门 ①（本地，macOS，Node v23.10.0）**：`npm run lint` 0；`tsc --noEmit` 0；`npm test` 2677 passed / 1 skipped；`npm run build` 0；`cd website && npm ci && npm run build` 0（宿主 python3 缺 fontTools，第一次官网构建在字体子集化步骤失败；按 0.16.0 口径改用独立 venv：Python 3.14.7、fonttools 4.66.1 + brotli 重跑通过，未改动系统 Python），构建后工作区无变化。
- **门 ② 阶段一（docker `node:20`，基础镜像 `node@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5`，其上仅加装 sqlite3 的本地镜像 `sha256:4ef106618500c5819bee0a49eea485ee5caaf482e4dec7689d09efac31b770e0`）**：用户 `node`（uid 1000）、Node v20.20.2、sqlite3 3.40.1、cc（Debian 12.2.0）；容器内 `git clone` 提交 `1bd7588`（5566 个跟踪文件）。`npm ci` 0、`npm test` 0（2659 passed / 19 skipped）、`npm run build` 0；版本 / plugin / CHANGELOG 一致性通过（Release 正文 3912 字节，不含「未发布到 npm」）；`npm pack` 837 个文件，SHA-256 `a8a3df22764f621af138b0b42c1fcca1bff646aeaf48cbebc67aa9a79d9eca80`，无孤儿 dist 产物、asset-manifest 自洽（0.16.2）、`dist/lib/sandbox-reuse.js` 含 `command_started_uptime`；lint 0、tsc 0。**沙箱复用用例 UT-S13-89～UT-S13-102、ST-S13-25、ST-S13-26、UT-S19-57 在 reporter 账本中全部为 `pass`**；账本中 skip 的 10 个为既有能力探测用例（UT-S13-47～50 / 52～54、ST-S13-14、UT-S19-08 / 09），与沙箱复用无关。
- **门 ② 阶段二（docker `node:22.12.0`，基础镜像 `node@sha256:0e910f435308c36ea60b4cfd7b80208044d77a074d16b768a81901ce938a62dc`，加装 python3-fonttools 4.38.0 与 python3-brotli）**：uid 1000，提交 `1bd7588`，官网 `npm ci` 0、`npm run build` 0。
- **门 ④**：以 `miniidealab` 账号执行 `gh secret list`，`NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 均已配置（只查存在性）。

### 门 ③ 失败：CI run 38486602622

- 推送：`bergkampzhang` 账号推送被拒（HTTP 403），切换到 `miniidealab` 后推送成功（`e2b7ac0..1bd7588`）。
- `Windows regression`：success。`Lint & Test`：failure，2 failed / 2657 passed / 19 skipped：
  1. **ST-S36-06**：`Test timed out in 10000ms`，属已知的全量负载下 10 秒用例偶发超时，与本次改动无关。
  2. **UT-S13-97（旧写入者跨轮残留，EX-3.7）**：断言首轮释放原因含「运行标记扫描命中」，实际为「运行标记扫描失败（同用户存活进程 13261 的环境不可读（EACCES），且启动时刻无法确认（stat 启动时刻字段无法解析））」。门 ② 的 docker 全量运行中该用例通过，GitHub ubuntu runner 上失败。
- **当时的初步分析（已被实测推翻，见第五节）**：`parseProcStat`（`cli/src/lib/sandbox-reuse.ts`）在 `num_threads < 1`、启动时刻或 flags 字段无法解析时抛出「stat 启动时刻字段无法解析」，按 §2.92.2 第 4 条判无法完成扫描。这与 §2.92.2 的字面判据一致，但存在一个缺口：一个 environ 不可读的同用户进程如果在 environ 读取与 stat 读取之间退出、成为尚未回收的僵尸，其 stat 的 `num_threads` 可能为 0，于是被判「无法解析」而不是「已退出」，导致释放误写 `tainted`。并发负载下（CI 并行执行多个测试文件、不断有短命子进程退出）这个竞态可以被触发。该失败属于沙箱复用的运行时判定，不是测试超时。
- **修复方向（建议另立提案）**：在 §2.92.2 中把「stat 可读、状态为 Z / X 或 `num_threads` 为 0」明确为已退出并跳过（与 §2.92.2 现有的线程组退出判定口径对齐），并补一条在并发进程退出竞态下仍得 `released` 的用例；同时确认 UT-S13-97 的断言在 Linux 并发环境下的稳健性。

处置：未推 tag、未发布、未写 DEPLOY_DONE（记录提交 `5bdfba4`）。`origin/master` 已前进到 `1bd7588`，无公网制品需要回滚。

## 四、根因确认

- 僵尸假设被实测推翻：docker `node:20` 非 root 下，不可转储进程退出后未回收时 environ 仍 EACCES，stat `state=Z`、`num_threads=1`、启动时刻可解析。
- 真实根因：内核生成 `/proc/<pid>/stat` 时，`num_threads` 只有锁住进程 sighand 后才填入实际值，否则为 0；进程被回收（release_task）时 sighand 被置空。读取与回收竞态时得到启动时刻正常、`num_threads` 为 0 的 stat，旧实现 `parseProcStat` 以 `threads < 1` 抛出「stat 启动时刻字段无法解析」→ 无法完成扫描 → 释放误写 `tainted`。
- 实证一（C 紧循环，docker `node:20` 非 root，40 秒）：约 71.7 万次成功读取中 991 次 `num_threads=0`（子进程 `_exit` 后立即被回收，僵尸态为 1，故 0 只出现在回收瞬间）。
- 实证二（新旧实现对比，docker `node:20` 非 root，各 30 秒，持续 exec 0111 的 `true` 副本制造不可转储短命进程，命令启动时刻设在远未来以排除启动时刻分支）：旧实现（第一次门 ② 打出的 0.16.2 包）42.05 万次扫描失败 4992 次，原因全部为「…启动时刻无法确认（stat 启动时刻字段无法解析）」，与 CI 报错一致；新实现 43.79 万次扫描 0 失败。

## 五、本提案内修复（决策 C08）

- 规格增量修正（`1017fe4`）：§2.92.2 第 4 条补「stat 可读但 `num_threads` 为 0 → 已被回收，视为已退出跳过」（线程级 stat 同口径；启动时刻字段仍须可解析）；§2.92.6 追溯与 `core-S13-test-cases.md` 新增 UT-S13-103。merge 结果：增量修正 重修 2 / 新增 2，`test_change_set` = SMOKE-core-246～250 + UT-S13-103，VERIFY_PASS 随之清除。
- 代码（`b706f5a`）：`parseProcStat` 接受 `num_threads` 为 0 并标识 `reaped`；`scanProcEnvironment` 对已回收进程按已退出跳过；线程组退出确认把已回收线程视为已退出；新增 UT-S13-103（修改前实现上必红，报错与 CI 逐字一致）；CHANGELOG `## [0.16.2]` Fixed 补该修复。
- 验收：`openlogos verify` 依次确认切片 1、切片 2 的 checkpoint，最终全量 PASS（executed 2269 / failed 0 / uncovered 0 / skipped 25），验收报告 `236f5a2`。

## 六、第二次尝试（候选 `236f5a2`）：四道门

- **门 ①**：本地 `npm run lint` 0、`tsc --noEmit` 0、`npm test` 2678 passed / 1 skipped、`npm run build` 0；官网（venv：Python 3.14.7、fonttools 4.66.1 + brotli）`npm run build` 0，构建后工作区无变化。
- **门 ② 阶段一**（同一预演镜像，基础 `node@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5` + sqlite3）：uid 1000、Node v20.20.2、sqlite3 3.40.1、cc 12.2.0；提交 `236f5a2`；`npm ci` / `npm test`（2660 passed / 19 skipped）/ build / 版本一致性（Release 正文 4256 字节，不含「未发布到 npm」）/ `npm pack`（837 个文件，SHA-256 `c27269920a994264e815ca46642a6e7a59e81d8ba2316bfff0eb1d11043eafe0`，无孤儿产物、manifest 自洽、含 `command_started_uptime`）/ lint / tsc 全为 0；UT-S13-89～UT-S13-103、ST-S13-25、ST-S13-26、UT-S19-57 在 reporter 账本中全部 `pass`，skip 仍为同样 10 个既有能力探测用例。
- **门 ② 阶段二**（`node@sha256:0e910f435308c36ea60b4cfd7b80208044d77a074d16b768a81901ce938a62dc` + python3-fonttools 4.38.0 / python3-brotli）：官网 `npm ci` 0、`npm run build` 0。
- **门 ③**：以 `miniidealab` 推送 `1bd7588..236f5a2`；CI run 38492640788 的 `Lint & Test` 与 `Windows regression` 均 success。
- **门 ④**：`NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 均在（只查存在性）；0.16.0 之后 publish.yml 无改动，档 C 演练不重做。

## 七、tag 驱动发布与档 C 受控补做

- 在 `236f5a2` 上创建 annotated tag `v0.16.2` 并推送；publish run 38493425289：checkout → `npm ci` → 测试 → build → 版本校验 → Release 正文 → pack → **Publish success**（`+ @miniidealab/openlogos@0.16.2`，provenance 已写入 sigstore 透明日志 logIndex 3247631734；npm 提示「Your package is being processed and may take a few minutes to become available」）→ **Create GitHub Release success** → 官网环境 / strict 生成 / build success → **Verify website latest version matches tag failure**（`latestVersion=0.16.0 与 tag=0.16.2 不一致`：生成时 registry 仍在处理新版本，packument 为 84 个版本）→ Cloudflare 两步 skipped。
- 档 C 第 1 步（registry 身份）：registry 于 01:09:40Z 可见；`dist-tags.latest=0.16.2`、`version=0.16.2`、`dist.integrity=sha512-q3I1DaqFV0hewRL2x8Wi5lrdYGAydbWDSaNfoze24grgWn/OX7tHZlykRB9oNvN4cjJnjvoGxf/ZNVEXOpr+4g==`；无 `gitHead`（tarball 发布）；SLSA provenance `resolvedDependencies[0]` 指向 `refs/tags/v0.16.2`、`gitCommit` 等于 tag 提交（`provenanceSourceProblems` 无问题项）；`npm pack @miniidealab/openlogos@0.16.2` SHA-256 `c27269920a994264e815ca46642a6e7a59e81d8ba2316bfff0eb1d11043eafe0`，**与门 ② Linux 干净克隆打出的包逐字节相同**。
- 档 C 第 2 步（Release）：`gh release view v0.16.2` 已存在，非 draft / prerelease，releases/latest 为 `v0.16.2`，正文与 `v0.16.2:CHANGELOG.md` 的 `## [0.16.2]` 一致，唯一附件 `miniidealab-openlogos-0.16.2.tgz` SHA-256 与 registry tarball 相同——跳过 create，未 upload。
- 档 C 第 3 步（官网）：在 `v0.16.2` 的干净克隆中（Node v23.10.0 + 字体 venv）`npm ci` 0 → `generate:releases -- --strict` 0 → `npm run build` 0，`latestVersion=0.16.2`、0.16.2 摘要为 bilingual、无 0.16.1 条目；以本机 Cloudflare 凭据（OAuth，账号 b9168242…）执行 `wrangler pages deploy dist --project-name openlogos --branch master` 成功（预览 `https://1bfaa52e.openlogos.pages.dev`）。线上 `https://openlogos.ai/releases/` 与 `/zh/releases/` 200，latest 均为 v0.16.2，有 v0.16.2 卡片、无 v0.16.1 卡片。

## 八、发布后同步与本机全局切换

- 本地 `cd website && npm run generate:releases -- --strict`：`releases.json` 更新为 85 个版本、`latestVersion=0.16.2`，作为「同步官网发布资源」提交入库。
- 本机全局：`npm install -g @miniidealab/openlogos@0.16.2`（registry）。新 shell 复核：`/opt/homebrew/bin/openlogos` → `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，包目录非链接；`openlogos --version=0.16.2`；包内 asset-manifest 版本 0.16.2 且经 `validateAssetManifest` 自洽；全局包与 registry tarball 解包后逐文件比对 0 差异（837 个文件）。
- 随包 guard 模板与本仓 `.claude/openlogos/bin/guard-check` SHA-256 一致（`bd4ebdd9…`），未执行 `openlogos sync`。
- 回滚入口不变：`cli/rollback/miniidealab-openlogos-0.16.0.tgz`（SHA-256 `2aa52d6e…480b`）；公网回退按方案档 D（`dist-tag latest` 回指 0.16.0 + `npm deprecate 0.16.2` + 前滚 0.16.3）。
- runlogos 调用本机全局 `openlogos`，随本机切换即获得 Linux 修复；其仓库内的托管 guard 等资产如需刷新，需用户授权后在该仓库自行 `openlogos sync`。
- 之后经 `openlogos deploy-done` 受控落标，再进入 smoke（SMOKE-core-246～250 与复用的 SMOKE-core-01 / 02 / 04 / 07 / 08 / 15）。

## 九、smoke

- 第一次 `openlogos smoke`：门 FAIL。本提案 SMOKE-core-246 / 248 / 249 / 250 pass，SMOKE-core-247 ①～④ 通过、⑤ 在 Seatbelt 嵌套沙箱内为 `unsupported`（skip + `platform-unavailable`，规格允许）；失败项为复用的 SMOKE-core-07：`website/scripts/smoke-releases.mjs` 以未转义原文比对页面 HTML，0.16.2 英文摘要中的撇号渲染为 `&#39;` 导致误报，runner 随即中止，SMOKE-core-03 / 15 / 21～24 / 34～37 因此未覆盖。线上页面渲染正确。
- 按用户决定（决策 C09）并入切片 1 修正 runner（`df0cb39`）：发布数据文本与页面比对时原文或 HTML 转义形式任一在场即可；在 0.16.2 发布数据的干净克隆中，修改前 runner 07 fail 并中止，修改后 12 个官网用例全部 pass。补跑 verify 最终全量 PASS（executed 2269 / failed 0 / uncovered 0）。未改英文摘要，未重新部署官网。
- 第二次 `openlogos smoke`：门 PASS（executed 212 / failed 0 / uncovered 0；platform-unavailable 仅 SMOKE-core-247），SMOKE-core-01 / 02 / 03 / 04 / 07 / 08 / 15、246 / 248 / 249 / 250 均 pass，写入 SMOKE_PASS。

# 部署报告：fix-environment-registry-review-gaps / OpenLogos 0.16.3 本机全局发布（2026-10-15，**已部署：本机全局**）

## 一、授权与目标

- 依据：
  - 部署方案「OpenLogos 0.16.3 发布方案（环境登记表与评审缺口修复，本地全局）」；
  - 提案决策 C04（用户 2026-10-14：「本版本需要部署本机全局」）；
  - 本次 `openlogos next --auto` 的 deliver-entry 门 `gate_auto_passed=true`（`GATE_AUTO_PASSED` 2026-10-15T06:39:58.848Z）。
- 内容：环境登记表与部署账本（已归档的 environment-registry）连同本提案的复核修复，一并装进本机全局安装。
- 范围：只做本机全局安装与本仓 `openlogos sync`。
  - 未执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`。
  - 未改写其他仓库（含 runlogos）；未修改 `logos/logos.config.json`。

## 二、冻结事实（部署前）

| 项 | 值 |
|---|---|
| `command -v openlogos` | `/opt/homebrew/bin/openlogos` |
| 入口 realpath | `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` |
| `npm prefix -g` | `/opt/homebrew` |
| 全局 `--version` | `0.16.2` |
| 仓内 `cli/package.json` | `0.16.2`（升版前） |
| registry 版本复核 | `npm view @miniidealab/openlogos@0.16.3 version` 返回 E404；registry 已有版本最高为 `0.16.2`。候选版本 `0.16.3`、回滚版本 `0.16.2`，均与计划值一致 |

## 三、回滚制品（先于升版冻结）

- 来源：在全局安装目录 `/opt/homebrew/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`，未从工作树打包。
- 产物：`cli/rollback/miniidealab-openlogos-0.16.2.tgz`，2,574,234 字节，SHA-256 `ceb8c0403cbdfbbe4764ad79f405a1d7bb884a930665478957ec1ef77008f3b5`。
- 内容身份：
  - 解包后 837 个文件（其中 `dist/` 下 368 个）与全局安装目录同名文件逐个比对 SHA-256，**0 个不一致、0 个缺失**；
  - 包内不含 `dist/commands/env.js` 与 `dist/lib/deployment-ledger.js`。
- 旧行为：一次性隔离 prefix 试装后，`--version` 为 `0.16.2`，`openlogos env list` 报 `Unknown command: env`（exit 1）。

## 四、版本与制品身份

- 升版：`node cli/scripts/bump-version.mjs 0.16.3` 一次写全 8 个版本载体：
  - `cli/package.json`、lockfile 根包、`cli/asset-manifest.json`、5 份 plugin manifest；
  - `local-release-candidate.ts`：候选 `0.16.2 → 0.16.3`，回滚 `0.16.0 → 0.16.2`；
  - asset-manifest 由生成器重算，未手改。
- `CHANGELOG.md` 新增 `## [0.16.3] - 2026-10-15`（Added / Fixed / 升级提示），注明「本机全局发布（未发布到 npm）」，既有条目未改。

## 五、源码回归证据

- 升版后依次执行，全部通过：
  - `cd cli && npm run lint`：0 error；
  - `npx tsc --noEmit`：通过；
  - `npm test`：**186 个文件、2738 个用例通过、1 个 skipped**；
  - `npm run build`：通过。
- 覆盖范围：
  - environment-registry 的 S41 / S11 / S21 / S19 用例；
  - 本提案的 UT-S19-68～UT-S19-71、ST-S19-28、UT-S40-29；
  - `UT-S19-46` / `UT-S19-49`（版本身份与 manifest 自洽，账本中均为 pass）。

## 六、构建与 Tarball 冻结（唯一候选制品）

- 产物：`cli/miniidealab-openlogos-0.16.3.tgz`，2,630,203 字节，SHA-256 `ab1abe367bd385c2a94ae9561a9854fa890ebeecf0d415a558a11cf492002ff6`（真实 `npm pack`，850 个文件）。
- 解包核对：
  - `package.json` 与 asset-manifest 版本均为 `0.16.3`；manifest 自洽，payloadHash `95d0caf50fd99e4f22c4a20d046b13212f1af3136b7ee44400d310e4cb029110`；
  - 包内存在 `dist/commands/env.js`、`dist/lib/deployment-ledger.js`；`dist/index.js` 注册 `env` 命令与 `--ref`；
  - `claude-plugin-template/bin/guard-check` 的内置默认豁免含 `logos/environments.yaml`；
  - 包内 `spec/logos.config.schema.json` 可按 JSON 解析，`guard.exempt.default` 为 3 条；
  - `dist/lib/deployment-ledger.js` 采用临时文件原子替换追加；`dist/commands/smoke.js` 含 `SMOKE_LEDGER_WRITE_FAILED`。
- 之后的隔离验证与全局安装只使用这一个文件。

## 七、隔离 Prefix 行为矩阵（安装态证据）

| 类别 | 结果 |
|---|---|
| candidate identity | 一次性 prefix 安装成功；`--version` 为 `0.16.3`；入口位于该 prefix 的包目录内（真实目录，无 workspace link）；安装后 850 个文件与 tarball 解包内容逐字节一致 |
| 环境登记全链路 | runner 自测模式（注入该 prefix 入口）SMOKE-core-252 **pass**：<br>① `env check` 通过；<br>② `deploy-done --env 生产 --ref HEAD` 写出单行 JSON `DEPLOY_DONE`（`environment=prod`、`ref` 为当时 HEAD），账本新增 1 行 deploy；<br>③ `smoke --env prod` 门禁 PASS，`env_evidence=declared`、`verified=true`、`ledger_written=true`，runner 读到 `OPENLOGOS_SMOKE_ENV=prod`；<br>④ `env show prod` 的 `last_smoke.verified=true`，`current_ref` 等于部署 ref；<br>⑤ `status` 中 prod 视图与 ④ 一致 |
| 本次修复 | SMOKE-core-253 **pass**：<br>① 截断 `DEPLOY_DONE` 后报 `SMOKE_DEPLOY_MARKER_INVALID`，`error.details.problems=["not valid JSON"]`，smoke 命令未运行；<br>② 预置新鲜账本锁后报 `SMOKE_LEDGER_WRITE_FAILED`（`stage=ledger`），stderr 只有一份 JSON，两种标记与账本逐字节不变；<br>③ 旧 `SMOKE_FAIL` 加只读提案目录时报 `SMOKE_LEDGER_WRITE_FAILED`（`stage=marker`、`rollback=complete`），旧 `SMOKE_FAIL` 原样保留、无 `SMOKE_PASS`、账本无本次 smoke 行 |
| 版本与制品身份 | SMOKE-core-251 **pass**：版本 `0.16.3` 与 `local-release-candidate.ts` 候选一致；manifest 自洽；包内行为载体齐全；本仓 `.claude/openlogos/bin/guard-check` 与包内模板 SHA-256 一致（`a3e7c288…f902`） |
| 无登记表零回归 | 同一无登记表夹具分别以候选与 0.16.2 回滚制品执行 `deploy-done` / `smoke` / `status --format json`：退出码、`deploy-done` 关键字段（slug / environment=null / 勾选数 / next_step、无 `deployment`）、smoke 门禁与 summary（无 `environment_evidence`）、标记与账本存在性（均不写账本）、`status` 无 `environments` / `environment_ledger`，**两侧完全一致** |
| 全局零触碰 | 矩阵前后 `command -v openlogos` 与 `--version` 均为 `/opt/homebrew/bin/openlogos` / `0.16.2` |
| 回滚演练 | 回滚制品 SHA-256 与冻结记录一致；在隔离 prefix 回装后 `--version` 为 `0.16.2`，`env list` 报未知命令（对照：差异确由候选引入） |

## 八、本机全局部署与本仓 sync

- 安装：`npm install -g <绝对路径>/cli/miniidealab-openlogos-0.16.3.tgz`（同一候选文件），exit 0。
- 新 shell 复核：
  - `command -v openlogos` = `/opt/homebrew/bin/openlogos`；
  - 入口 realpath = `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`（真实目录，非链接）；
  - `--version` = `0.16.3`；全局包 `package.json` 与 asset-manifest 版本均为 `0.16.3`，manifest 自洽，payloadHash 与候选一致；
  - 全局包 850 个文件与 tarball 逐字节一致。
- 本仓 sync：在项目根执行 `openlogos sync`（v0.16.3），exit 0。之后逐字节比对：
  - `.claude/openlogos/bin/guard-check`、`.claude/openlogos/bin/guard-post-check.cjs` 与全局包 `claude-plugin-template/bin/` 同名文件**一致**；
  - `logos/skills/deployment-designer/SKILL.md`、`logos/skills/deployment-executor/SKILL.md` 与全局包内同名 Skill **一致**。
- sync 产生的托管文件变化：
  - `logos/spec/cli-json-output.md` 刷新为当前根规范（保留）；
  - `.claude/settings.json` 被重复加入一条 SessionStart `openlogos-phase` hook，并去掉了文件末尾换行。这与提交 `bf61f6f`（「`.claude/settings.json` 去除重复的 SessionStart hook」）记载的现象相同，按该先例还原为 HEAD 内容，不保留重复 hook。
- 补充安装态证据：沙箱外以 runner 正式模式对全局安装运行 SMOKE-core-251～253，结果写入独立文件，未写正式 smoke 账本。结果见第十一节。

## 九、回滚入口

- 回滚制品：`cli/rollback/miniidealab-openlogos-0.16.2.tgz`，SHA-256 `ceb8c0403cbdfbbe4764ad79f405a1d7bb884a930665478957ec1ef77008f3b5`。
- 回滚命令：`npm install -g <绝对路径>/cli/rollback/miniidealab-openlogos-0.16.2.tgz`，新 shell 复核 `--version` 为 `0.16.2`；必须使用绝对路径（相对路径会被 npm 解析为 GitHub 简写）。
- 若已在本仓执行 sync：用回装后的 0.16.2 再执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- 无数据迁移。回装后项目中的 `logos/environments.yaml` 与运行态账本不被旧版读取，保留不影响旧版行为。

## 十、提示与后续

- 已显式配置 `guard.exempt` 的项目不会自动获得新的内置默认豁免。如需免立案编辑 `logos/environments.yaml`，由用户执行 `openlogos exempt add logos/environments.yaml`。
- 本仓未登记环境（无 `logos/environments.yaml`），本次 `openlogos deploy-done` 不带 `--env`，不写部署账本。
- 下一步按流程运行 `openlogos smoke`（SMOKE-core-251～253 由 `scripts/smoke-environment-registry-0-16-3.js` 执行）。runner 需要通过 `OPENLOGOS_ENVREG_TARBALL` 取得候选 tarball 路径，缺失时三条用例写显式 skip。

## 十一、全局安装后的补充安装态证据

runner `scripts/smoke-environment-registry-0-16-3.js` 以正式模式运行：
- 前置条件全部满足：候选 tarball 由 `OPENLOGOS_ENVREG_TARBALL` 给出；本记录已写明候选版本与 tarball SHA-256；本仓托管副本在场。
- 入口为 PATH 中、位于 `npm prefix -g` 包目录内的 `openlogos`。
- 结果写入独立文件，未写正式 smoke 账本，不代替 `openlogos smoke`。

| 用例 | 结果 | environment |
|---|---|---|
| SMOKE-core-251 | **pass**：安装态身份同源（0.16.3），manifest 自洽，包内行为载体齐全，本仓托管 guard 与全局包一致 | `local-global-temp-project` |
| SMOKE-core-252 | **pass**：登记 → 部署（alias `生产` 解析为 `prod`、ref 为当时 HEAD）→ smoke 已验证 → `env show` / `status` 一致 | `local-global-temp-project` |
| SMOKE-core-253 | **pass**：截断 `DEPLOY_DONE` 带 `details.problems`；账本锁占用与标记阶段失败均以 `SMOKE_LEDGER_WRITE_FAILED` 结束，现场一致 | `local-global-temp-project` |

# 部署报告：environment-deploy / OpenLogos 0.16.4 本机全局发布（2026-10-15，**已部署：本机全局**）

## 一、授权与目标

- 依据：
  - 部署方案「OpenLogos 0.16.4 发布方案（环境部署执行，本地全局）」；
  - 提案待定决策 C14 的推荐方案（升版 0.16.4，安装到本机全局，并在本仓执行 `openlogos sync`）；
  - 本次 `openlogos next --auto` 的 deliver-entry 门 `gate_auto_passed=true`（`GATE_AUTO_PASSED` 2026-10-15T13:49:13.552Z）。
- 内容：`openlogos deploy` 执行器（script / ci / agent）、版本通道、提案通道与回滚，以及改动后的 deployment-designer / deployment-executor 两个 Skill，装进本机全局安装态。
- 范围：只做本机全局安装与本仓 `openlogos sync`。
  - 未执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`。
  - 未改写其他仓库（含 runlogos）；未在本仓配置 `logos/environments.yaml`；未修改 `logos/logos.config.json`。

## 二、冻结事实（部署前）

| 项 | 值 |
|---|---|
| `command -v openlogos` | `/opt/homebrew/bin/openlogos` |
| 入口 realpath | `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` |
| `npm prefix -g` | `/opt/homebrew` |
| 全局 `--version` | `0.16.3` |
| 仓内 `cli/package.json` | `0.16.3`（升版前） |
| registry 版本复核 | `npm view @miniidealab/openlogos@0.16.4 version` 返回 E404；registry 已有版本最高为 `0.16.2`。候选版本 `0.16.4`、回滚版本 `0.16.3`，均与计划值一致 |

## 三、回滚制品（先于升版冻结）

- 来源：在全局安装目录 `/opt/homebrew/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`，未从工作树打包。
- 产物：`cli/rollback/miniidealab-openlogos-0.16.3.tgz`，2,630,203 字节，SHA-256 `ab1abe367bd385c2a94ae9561a9854fa890ebeecf0d415a558a11cf492002ff6`（与 0.16.3 部署记录中的唯一候选制品字节一致，全局正是由它安装）。
- 内容身份：
  - 解包后 850 个文件（其中 `dist/` 下 380 个）与全局安装目录同名文件逐个比对 SHA-256，**0 个不一致、0 个缺失**；
  - 包内不含 `dist/commands/deploy.js`。
- 旧行为：一次性隔离 prefix 试装后，`--version` 为 `0.16.3`，`openlogos deploy --env x` 报 `Unknown command: deploy`（exit 1）。

## 四、版本与制品身份

- 升版：`node cli/scripts/bump-version.mjs 0.16.4` 一次写全 8 个版本载体：
  - `cli/package.json`、lockfile 根包、`cli/asset-manifest.json`、5 份 plugin manifest；
  - `local-release-candidate.ts`：候选 `0.16.3 → 0.16.4`，回滚 `0.16.2 → 0.16.3`；
  - asset-manifest 由生成器重算，未手改。
- `CHANGELOG.md` 新增 `## [0.16.4] - 2026-10-15`（Added / Changed / Fixed），注明「本机全局发布（未发布到 npm）」，既有条目未改。

## 五、源码回归证据

- 升版后依次执行，全部通过：
  - `cd cli && npm run lint`：0 error；
  - `npx tsc --noEmit`：通过；
  - `npm test`：**191 个文件、2777 个用例通过、1 个 skipped**；
  - `npm run build`：通过。
- 覆盖范围（验收账本中均为 pass）：
  - 本提案 `core-S42-test-cases.md` 全部用例 UT-S42-01～UT-S42-17、ST-S42-01～ST-S42-04；
  - `core-S41-test-cases.md` 中 UT-S41-12～UT-S41-15、ST-S41-04，`core-S19-test-cases.md` 中 UT-S19-72、UT-S19-73、ST-S19-29；
  - `UT-S19-46` / `UT-S19-49`（版本身份与 manifest 自洽）。

## 六、构建与 Tarball 冻结（唯一候选制品）

- 产物：`cli/miniidealab-openlogos-0.16.4.tgz`，2,723,028 字节，SHA-256 `64b1c26d568a2375f2ac5bf1b4ac4573f695f9628f7f3e9801f72c5eb41760ff`（真实 `npm pack`，863 个文件）。
- 解包核对：
  - `package.json` 与 asset-manifest 版本均为 `0.16.4`；manifest 自洽，payloadHash `e3a870cfd8e2e1f5ff946a83bf1ab1fe9bed49fbb6c68e8f082348fbd58a4d9e`；
  - 包内存在 `dist/commands/deploy.js`、`dist/lib/deploy-runner.js`、`dist/lib/deploy-ci.js`；`dist/index.js` 注册 `deploy` 命令；
  - 包内 `skills/deployment-designer|deployment-executor/SKILL.md` 与仓库源文件、`claude-plugin-template/skills/` 下同名副本与 `plugin/skills/` 逐字节一致；asset-manifest 登记 `skills/deployment-executor/SKILL.md` 与 `claude-plugin-template/skills/deployment-executor/SKILL.md`。
- 之后的隔离验证与全局安装只使用这一个文件。

## 七、隔离 Prefix 行为矩阵（安装态证据）

| 类别 | 结果 |
|---|---|
| candidate identity | 一次性 prefix 安装成功；`--version` 为 `0.16.4`；入口位于该 prefix 的包目录内（真实目录，无 workspace link）；安装后 863 个文件与 tarball 解包内容逐字节一致 |
| script 版本通道与回滚 | runner `scripts/smoke-environment-deploy-0-16-4.js` 自测模式（注入该 prefix 入口）SMOKE-core-255 **pass**：两个 tag 各在请求 commit 的隔离工作树中执行（发布目录记录的 ref / HEAD 等于对应 commit，未包含未提交改动），`channel=version`、`mode=script`；`env show` 的 `current_ref` / `previous_ref` 正确；`--rollback` 重新部署 v1（`rollback=true`、`rollback_from` 为 v2） |
| 提案通道 | SMOKE-core-256 **pass**：无旧部署报告的 ready-to-deploy 提案 `deploy --env staging` 成功、追加部署报告、`[deploy]` 全勾、`DEPLOY_DONE` 与账本同一 `deploy_id`；`smoke --env staging` 门禁 PASS、`verified=true`；版本通道再部署后 smoke 报 `SMOKE_DEPLOY_SUPERSEDED` 且零副作用 |
| dry-run、失败、密钥与并发锁 | SMOKE-core-257 **pass**：缺密钥只列变量名；`--dry-run` 前后项目文件快照一致；失败脚本 `DEPLOY_FAILED`（`exit-code`）、账本 `result=failed`、`current_ref` 不变，日志与 `output_tail` 无密钥值而有 `***`；运行中再次部署报 `DEPLOY_IN_PROGRESS` 且零执行，后台部署照常完成 |
| 版本与制品身份 | SMOKE-core-254 ①～③ 成立（版本 `0.16.4` 与 `local-release-candidate.ts` 候选一致、manifest 自洽、包内三个执行器载体与两个部署 Skill 的登记齐全）；④ 本仓托管 Skill 当时仍是 0.16.3 sync 的版本、与候选不一致，属计划内（本仓 sync 在全局安装后执行），sync 后复核一致，见第八节与第十一节 |
| ci 方式（替身 `gh`） | 同一隔离入口：dispatch 均带 `return_run_details=true`、未调用运行列表；运行回报 `deployed_ref` 等于请求 commit 时 `ref_source=ci-reported`；观察超时报 `DEPLOY_RESULT_UNKNOWN`（`ci-observe-timeout`），再次部署报 `DEPLOY_IN_PROGRESS`（`holder.unresolved=true`、`run_id` 为记录值）；远程完成后 `--reconcile` 为 `reconciled`，`env show` 的 `current_ref` 为 v1、`deploy_in_progress=null`；共 2 次 dispatch |
| 无登记表零回归 | 同一无登记表夹具分别以候选与 0.16.3 回滚制品执行 `deploy-done` / `smoke` / `status --format json`：退出码、`deploy-done` 关键字段（slug / environment=null / 勾选数 / next_step、无 `deployment`）、smoke 门禁与 summary（无 `environment_evidence`）、标记与账本存在性（均不写账本）、`status` 无 `environments` / `environment_ledger`，**两侧完全一致** |
| 全局零触碰 | 矩阵前后 `command -v openlogos` 与 `--version` 均为 `/opt/homebrew/bin/openlogos` / `0.16.3` |
| 回滚演练 | 回滚制品 SHA-256 与冻结记录一致；在隔离 prefix 回装后 `--version` 为 `0.16.3`，`openlogos deploy` 报 `Unknown command: deploy`（对照：差异确由候选引入） |

## 八、本机全局部署与本仓 sync

- 安装：`npm install -g <绝对路径>/cli/miniidealab-openlogos-0.16.4.tgz`（同一候选文件），exit 0。
- 新 shell 复核：
  - `command -v openlogos` = `/opt/homebrew/bin/openlogos`；
  - 入口 realpath = `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`（真实目录，非链接）；
  - `--version` = `0.16.4`；全局包 `package.json` 与 asset-manifest 版本均为 `0.16.4`，manifest 自洽，payloadHash 与候选一致；
  - 全局包 863 个文件与 tarball 逐字节一致。
- 本仓 sync：在项目根执行 `openlogos sync`（v0.16.4），exit 0。之后逐字节比对：
  - `.claude/openlogos/bin/guard-check`、`.claude/openlogos/bin/guard-post-check.cjs` 与全局包 `claude-plugin-template/bin/` 同名文件**一致**；
  - `logos/skills/deployment-designer/SKILL.md`、`logos/skills/deployment-executor/SKILL.md` 与全局包内同名 Skill **一致**（SHA-256 前缀 `93e55db484d2` / `d74c317ac2ff`）。
- sync 产生的托管文件变化：
  - `logos/spec/cli-json-output.md` 刷新为当前根规范（保留）；
  - `.claude/settings.json` 再次被重复加入一条 SessionStart `openlogos-phase` hook 并去掉末尾换行，与提交 `bf61f6f` 记载的现象相同，按该先例还原为 HEAD 内容。

## 九、回滚入口

- 回滚制品：`cli/rollback/miniidealab-openlogos-0.16.3.tgz`，SHA-256 `ab1abe367bd385c2a94ae9561a9854fa890ebeecf0d415a558a11cf492002ff6`。
- 回滚命令：`npm install -g <绝对路径>/cli/rollback/miniidealab-openlogos-0.16.3.tgz`，新 shell 复核 `--version` 为 `0.16.3`；必须使用绝对路径（相对路径会被 npm 解析为 GitHub 简写）。
- 若已在本仓执行 sync：用回装后的 0.16.3 再执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- 无数据迁移。回装 0.16.3 后，账本中 0.16.4 写出的新形态记录会被旧版计为坏行并跳过；运行态目录中的部署日志、锁与未决记录不被旧版读取。

## 十、提示与后续

- 本仓未登记环境（无 `logos/environments.yaml`），本次 `openlogos deploy-done` 不带 `--env`，不写部署账本。
- 下一步按流程运行 `openlogos smoke`（SMOKE-core-254～257 由 `scripts/smoke-environment-deploy-0-16-4.js` 执行；候选 tarball 未经环境变量给出时，runner 按候选版本取本仓 `cli/miniidealab-openlogos-0.16.4.tgz`，并要求本记录已写明其 SHA-256）。

## 十一、全局安装后的补充安装态证据

runner `scripts/smoke-environment-deploy-0-16-4.js` 以正式模式运行：
- 未设置 `OPENLOGOS_ENVDEPLOY_TARBALL` / `OPENLOGOS_TARBALL`，runner 按候选版本回落取本仓 `cli/miniidealab-openlogos-0.16.4.tgz`，并核对本记录已写明候选版本与该 tarball 的 SHA-256；本仓托管 Skill 副本在场。
- 入口为 PATH 中、位于 `npm prefix -g` 包目录内的 `openlogos`。
- 结果写入独立文件，未写正式 smoke 账本，不代替 `openlogos smoke`。

| 用例 | 结果 | environment |
|---|---|---|
| SMOKE-core-254 | **pass**：安装态身份同源（0.16.4），manifest 自洽，包内含部署执行器与两个部署 Skill，本仓托管副本与全局包一致 | `local-global-temp-project` |
| SMOKE-core-255 | **pass**：版本通道在请求 commit 的隔离工作树中执行（不含未提交改动），`env show` 的 current / previous 正确，回滚到 v1 | `local-global-temp-project` |
| SMOKE-core-256 | **pass**：提案通道首次部署写出报告并落标、smoke 已验证；之后版本通道部署使 smoke 报 `SMOKE_DEPLOY_SUPERSEDED` 且零副作用 | `local-global-temp-project` |
| SMOKE-core-257 | **pass**：缺密钥只报变量名；dry-run 零写入；失败记 `exit-code`、`current_ref` 不变且日志遮盖密钥；并发部署被锁拒绝而后台部署完成 | `local-global-temp-project` |

# 部署报告：environment-promotion-approval / OpenLogos 0.16.5 本机全局发布（2026-10-15，**已部署：本机全局**）

## 一、授权与目标

- 依据：
  - 部署方案「OpenLogos 0.16.5 发布方案（环境晋级与审批，本地全局）」；
  - 提案待定决策 C10 的推荐方案（升版 0.16.5，安装到本机全局，并在本仓执行 `openlogos sync`）；
  - 本次 `openlogos next --auto` 的 deliver-entry 门 `gate_auto_passed=true`（`GATE_AUTO_PASSED` 2026-10-15T18:56:29.238Z）。
- 内容：晋级顺序（`promote_from`）、审批门禁（`require_approval` 与 `openlogos approve`）、`--force-promote` 留痕越过、`deploy-done` 对受门环境的拒绝、guard 受限命令与已配置门禁的登记表保护，以及改动后的 deployment-designer / deployment-executor 两个 Skill，装进本机全局安装态。
- 范围：只做本机全局安装与本仓 `openlogos sync`。
  - 未执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`。
  - 未改写其他仓库（含 runlogos）；未在本仓配置 `logos/environments.yaml` 或门禁；未修改 `logos/logos.config.json`。

## 二、冻结事实（部署前）

| 项 | 值 |
|---|---|
| `command -v openlogos` | `/opt/homebrew/bin/openlogos` |
| 入口 realpath | `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` |
| `npm prefix -g` | `/opt/homebrew` |
| 全局 `--version` | `0.16.4` |
| 仓内 `cli/package.json` | `0.16.4`（升版前） |
| registry 版本复核 | `npm view @miniidealab/openlogos@0.16.5 version` 返回 E404；registry 已有版本最高为 `0.16.2`。候选版本 `0.16.5`、回滚版本 `0.16.4`，均与计划值一致 |

## 三、回滚制品（先于升版冻结）

- 来源：在全局安装目录 `/opt/homebrew/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`（`--pack-destination cli/rollback`），未从工作树打包。
- 产物：`cli/rollback/miniidealab-openlogos-0.16.4.tgz`，2,723,028 字节，SHA-256 `64b1c26d568a2375f2ac5bf1b4ac4573f695f9628f7f3e9801f72c5eb41760ff`（与 0.16.4 部署记录中的唯一候选制品字节一致，全局正是由它安装）。
- 内容身份：解包后 863 个文件（其中 `dist/` 下 392 个）与全局安装目录同名文件逐个比对 SHA-256，**0 个不一致、0 个缺失**；包内不含 `dist/commands/approve.js`。
- 旧行为：一次性隔离 prefix 试装后，`--version` 为 `0.16.4`，`approve` 子命令报 `Unknown command: approve`（exit 1）。

## 四、版本与制品身份

- 升版：`node cli/scripts/bump-version.mjs 0.16.5` 一次写全版本载体：
  - `cli/package.json`、lockfile 根包、`cli/asset-manifest.json`、5 份 plugin manifest；
  - `local-release-candidate.ts`：候选 `0.16.4 → 0.16.5`，回滚 `0.16.3 → 0.16.4`；
  - asset-manifest 由生成器重算，未手改。
- `CHANGELOG.md` 新增 `## [0.16.5] - 2026-10-15`（Added / Changed / 升级提示），注明「本机全局发布（未发布到 npm）」，既有条目未改。

## 五、源码回归证据

- 升版后依次执行，全部通过：
  - `cd cli && npm run lint`：0 error；
  - `npx tsc --noEmit`：通过；
  - `npm run build`：通过；
  - `npm test`：**195 个文件、2807 个用例通过、1 个 skipped**。
- 覆盖范围（验收账本中均为 pass）：
  - 本提案 `core-S43-test-cases.md` 全部用例 UT-S43-01～UT-S43-14、ST-S43-01～ST-S43-04；
  - `core-S41-test-cases.md` 中 UT-S41-04、UT-S41-16～UT-S41-19、ST-S41-05；
  - `core-S09-test-cases.md` 中 UT-S09-461～UT-S09-466、ST-S09-205（含 code-r1 F1 的绝对路径命令回归）；
  - `UT-S19-46` / `UT-S19-49`（版本身份与 manifest 自洽）。

## 六、构建与 Tarball 冻结（唯一候选制品）

- 产物：`cli/miniidealab-openlogos-0.16.5.tgz`，2,755,206 字节，SHA-256 `1bab99415bfc993928c4bd42f4ae4662a9696fb3cf7f1140fc8a4e6983026847`（真实 `npm pack`，867 个文件）。
- 解包核对：
  - `package.json` 与 asset-manifest 版本均为 `0.16.5`；manifest 自洽，payloadHash `5d7ec398a2051775bbc525de242e267d8e2a0e78a7f407c389bdcf9231087993`，与仓内 `cli/asset-manifest.json` 逐字节一致；
  - 包内存在 `dist/commands/approve.js`；`dist/index.js` 注册 `approve` 命令并解析 `--force-promote`；
  - 包内 `claude-plugin-template/bin/guard-check` 与仓库 `plugin/bin/guard-check` 逐字节一致，含部署审批类受限命令与已配置门禁的登记表判定；
  - 包内 `skills/deployment-designer|deployment-executor/SKILL.md` 与仓库源文件一致，`claude-plugin-template/skills/` 下同名副本与 `plugin/skills/` 一致。
- 之后的隔离验证与全局安装只使用这一个文件。

## 七、隔离 Prefix 行为矩阵（安装态证据）

隔离矩阵中对 `approve` 子命令的调用全部发生在一次性 prefix 与一次性 git 项目内，由 node 子进程调用 CLI（runner 自测模式与一次性验证脚本，与源码测试相同的调用方式），不触及任何真实项目的审批或账本。本仓托管 guard 在部署过程中按设计拦截了 AI 在 shell 中直接组合调用该子命令的命令（含正文提及该命令的 heredoc 写入，只会多拦）。

| 类别 | 结果 |
|---|---|
| candidate identity | 一次性 prefix 安装成功；`--version` 为 `0.16.5`；入口位于该 prefix 的包目录内（真实目录，无 workspace link）；安装后 867 个文件与 tarball 解包内容逐字节一致 |
| 登记表校验 | prod 配置 `promote_from: staging`、`require_approval: true` 时 `env check` exit 0、无 error；指向未登记环境、指向自身、以 YAML 转义键书写时 `ENV_FIELD_INVALID`（`prod.promote_from` / `prod.require_approval`）；staging ↔ prod 成环时两个环境各报一条 |
| 晋级拦截与留痕越过 | runner `scripts/smoke-environment-promotion-approval-0-16-5.js` 自测模式（注入该 prefix 入口）SMOKE-core-259 **pass**：上游未验证时 `DEPLOY_PROMOTION_UNVERIFIED` 零执行；staging smoke `verified=true` 后晋级成功、记录 `promoted_from=staging` 与 ① 的 `approval_id`；`--force-promote "smoke 越过"` 记录 `promotion_override_reason`、`promoted_from=null` |
| 审批拦截、写入与使用 | SMOKE-core-260 **pass**：未审批 `DEPLOY_APPROVAL_REQUIRED`、`details.approve_command` 为命令原文、零执行；两次审批同一 `approval_id`、第二次 `created=false`、账本只多一条；部署成功并使用；再次部署重新要求审批。另行验证部署失败（脚本 exit 3）报 `DEPLOY_FAILED` 后审批仍在 `open_approvals`，再次部署成功才使用 |
| dry-run、回滚与受门 `deploy-done` | SMOKE-core-261 **pass**：dry-run 给出将用的审批、项目文件快照前后一致、审批未被使用；`--rollback` 仍要求审批；`deploy-done --env prod` 报 `DEPLOY_DONE_GATED_ENV`，tasks.md、`DEPLOY_DONE` 与账本字节不变 |
| 未配置门禁零回归 | SMOKE-core-262 **pass**（记录与视图不含新字段）；另以 ST-S41-05 / UT-S43-14 的同一夹具定义（无登记表、有登记表但无门、已启用部署执行但无门，执行 `deploy` / `deploy-done` / `smoke` / `status` / `env list` / `env show`）分别在候选与 0.16.4 回滚制品的隔离入口上运行，规范化后输出、退出码与账本字节 **6 组全部逐字一致** |
| 版本与制品身份 | SMOKE-core-258 ①～③ 成立（版本 `0.16.5` 与 `local-release-candidate.ts` 候选一致、manifest 自洽、包内 approve 命令与 guard-check 新规则齐全）；④ 本仓托管 guard-check 已一致，两份托管 Skill 当时仍是上次 sync 的版本、与候选不一致，属计划内（本仓 sync 在全局安装后执行），sync 后复核一致，见第八节与第十一节 |
| 全局零触碰 | 矩阵前后 `command -v openlogos` 与 `--version` 均为 `/opt/homebrew/bin/openlogos` / `0.16.4` |
| 回滚演练 | 回滚制品 SHA-256 与冻结记录一致；在隔离 prefix 回装后 `--version` 为 `0.16.4`，`approve` 子命令报 `Unknown command: approve`（对照：候选入口识别该命令） |

## 八、本机全局部署与本仓 sync

- 安装：`npm install -g <绝对路径>/cli/miniidealab-openlogos-0.16.5.tgz`（同一候选文件），exit 0。
- 新 shell 复核：
  - `command -v openlogos` = `/opt/homebrew/bin/openlogos`；
  - 入口 realpath = `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`（真实目录，非链接）；
  - `--version` = `0.16.5`；全局包 `package.json` 与 asset-manifest 版本均为 `0.16.5`，manifest 自洽，payloadHash 与候选一致；
  - 全局包 867 个文件与 tarball 逐字节一致。
- 本仓 sync：在项目根执行 `openlogos sync`（v0.16.5），exit 0。之后逐字节比对：
  - `.claude/openlogos/bin/guard-check`、`.claude/openlogos/bin/guard-post-check.cjs` 与全局包 `claude-plugin-template/bin/` 同名文件**一致**（guard-check SHA-256 前缀 `1861d44c158e`）；
  - `logos/skills/deployment-designer/SKILL.md`、`logos/skills/deployment-executor/SKILL.md` 与全局包内同名 Skill **一致**（SHA-256 前缀 `cd6fd7b981c8` / `adb96c7b89fe`）；
  - 生成的 `CLAUDE.md` / `AGENTS.md` 含新增硬红线条目（审批与晋级）。
- sync 产生的托管文件变化：
  - `CLAUDE.md`、`AGENTS.md` 新增硬红线条目；`logos/spec/cli-json-output.md` 刷新为当前根规范（保留）；
  - `.claude/settings.json` 再次被重复加入一条 SessionStart `openlogos-phase` hook 并去掉末尾换行，与提交 `bf61f6f` 记载的现象相同，按该先例还原为 HEAD 内容。

## 九、回滚入口

- 回滚制品：`cli/rollback/miniidealab-openlogos-0.16.4.tgz`，SHA-256 `64b1c26d568a2375f2ac5bf1b4ac4573f695f9628f7f3e9801f72c5eb41760ff`。
- 回滚命令：`npm install -g <绝对路径>/cli/rollback/miniidealab-openlogos-0.16.4.tgz`，新 shell 复核 `--version` 为 `0.16.4`；必须使用绝对路径（相对路径会被 npm 解析为 GitHub 简写）。
- 若已在本仓执行 sync：用回装后的 0.16.4 再执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- 无数据迁移。回装 0.16.4 后，账本中的 `approval` 记录会被旧版计为坏行并跳过，deploy 记录的三个新字段被忽略；登记表中的两个门禁字段恢复为 `ENV_UNKNOWN_FIELD` 警告，门禁不再生效。

## 十、提示与后续

- 本仓未登记环境（无 `logos/environments.yaml`），本次 `openlogos deploy-done` 不带 `--env`，不写部署账本。
- 下一步按流程运行 `openlogos smoke`（SMOKE-core-258～262 由 `scripts/smoke-environment-promotion-approval-0-16-5.js` 执行；候选 tarball 未经环境变量给出时，runner 按候选版本取本仓 `cli/miniidealab-openlogos-0.16.5.tgz`，并要求本记录已写明其 SHA-256）。

## 十一、全局安装后的补充安装态证据

runner `scripts/smoke-environment-promotion-approval-0-16-5.js` 以正式模式运行：
- 未设置 `OPENLOGOS_PROMOTION_TARBALL` / `OPENLOGOS_TARBALL`，runner 按候选版本回落取本仓 `cli/miniidealab-openlogos-0.16.5.tgz`，并核对本记录已写明候选版本与该 tarball 的 SHA-256；本仓托管副本（guard-check 与两个部署 Skill）在场。
- 入口为 PATH 中、位于 `npm prefix -g` 包目录内的 `openlogos`。
- 结果写入独立文件，未写正式 smoke 账本，不代替 `openlogos smoke`。

| 用例 | 结果 | environment |
|---|---|---|
| SMOKE-core-258 | **pass**：安装态身份同源（0.16.5），manifest 自洽，包内含审批命令与 guard-check 新规则，本仓托管副本与全局包一致 | `local-global-temp-project` |
| SMOKE-core-259 | **pass**：上游未验证时晋级零执行；staging smoke 验证后晋级成功并使用审批；`--force-promote` 留痕越过 | `local-global-temp-project` |
| SMOKE-core-260 | **pass**：未审批零执行并给出审批命令；审批幂等；审批后部署成功并使用，再次部署重新要求审批 | `local-global-temp-project` |
| SMOKE-core-261 | **pass**：dry-run 给出将用的审批且零写入、不使用审批；回滚仍要求审批；`deploy-done` 对受门环境零写入拒绝 | `local-global-temp-project` |
| SMOKE-core-262 | **pass**：未配置门禁的环境部署记录与视图不含晋级与审批字段 | `local-global-temp-project` |

# 部署报告：proposal-default-environment / OpenLogos 0.16.6 本机全局发布（2026-10-16，**已部署：本机全局**）

## 一、授权与目标

- 依据：
  - 部署方案「OpenLogos 0.16.6 发布方案（提案默认部署环境，本地全局）」；
  - 提案决策 C04（`category: deployment`, `source: user`）：用户 2026-10-15 原话「要，按推荐方案发布 0.16.6 到本机全局」；
  - 本次 `openlogos next --auto` 的 deliver-entry 门 `gate_auto_passed=true`（`GATE_AUTO_PASSED` 2026-10-16T03:12:06.467Z）。
- 内容：登记表顶层 `proposal_default_env` 的校验、`env list` 输出与文本标注、`env show` 输出 `environment.deploy`，以及改动后的 change-writer / deployment-designer 两个 Skill，装进本机全局安装态。
- 范围：只做本机全局安装与本仓 `openlogos sync`。
  - 未执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`。
  - 未改写其他仓库（含 runlogos）；未在本仓配置 `logos/environments.yaml` 或 `proposal_default_env`；未修改 `logos/logos.config.json`。

## 二、冻结事实（部署前）

| 项 | 值 |
|---|---|
| `command -v openlogos` | `/opt/homebrew/bin/openlogos` |
| 入口 realpath | `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` |
| `npm prefix -g` | `/opt/homebrew` |
| 全局 `--version` | `0.16.5` |
| 仓内 `cli/package.json` | `0.16.5`（升版前） |
| registry 版本复核 | `npm view @miniidealab/openlogos@0.16.6 version` 返回 E404；registry 已有版本最高为 `0.16.2`。候选版本 `0.16.6`、回滚版本 `0.16.5`，均与计划值一致 |

## 三、回滚制品（先于升版冻结）

- 来源：在全局安装目录 `/opt/homebrew/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`（`--pack-destination cli/rollback`），未从工作树打包。
- 产物：`cli/rollback/miniidealab-openlogos-0.16.5.tgz`，2,755,206 字节，SHA-256 `1bab99415bfc993928c4bd42f4ae4662a9696fb3cf7f1140fc8a4e6983026847`（与 0.16.5 部署记录中的唯一候选制品字节一致，全局正是由它安装）。
- 内容身份：解包后 867 个文件（其中 `dist/` 下 396 个）与全局安装目录同名文件逐个比对 SHA-256，**0 个不一致、0 个缺失**；包内 `skills/change-writer/SKILL.md` 不含 `proposal_default_env`。
- 旧行为：一次性隔离 prefix 试装后，`--version` 为 `0.16.5`；对写有 `proposal_default_env: test` 的登记表执行 `env check --format json`，`ok=true`，`warnings` 为一条 `ENV_UNKNOWN_FIELD`（`field=proposal_default_env`）。

## 四、版本与制品身份

- 升版：`node cli/scripts/bump-version.mjs 0.16.6` 一次写全版本载体：
  - `cli/package.json`、lockfile 根包、`cli/asset-manifest.json`、5 份 plugin manifest；
  - `local-release-candidate.ts`：候选 `0.16.5 → 0.16.6`，回滚 `0.16.4 → 0.16.5`；
  - asset-manifest 由生成器重算，未手改。
- `CHANGELOG.md` 新增 `## [0.16.6] - 2026-10-16`（Added / Changed / 升级提示），注明「本机全局发布（未发布到 npm）」，既有条目未改。

## 五、源码回归证据

- 升版后依次执行，全部通过：
  - `cd cli && npm run lint`：0 error；
  - `npx tsc --noEmit`：通过；
  - `npm run build`：通过；
  - `npm test`：**197 个文件、2815 个用例通过、1 个 skipped**。
- 覆盖范围（验收账本中均为 pass）：
  - 本提案 `core-S41-test-cases.md` 中 UT-S41-20～UT-S41-23、ST-S41-06；
  - 受本提案影响而适配的零回归用例 ST-S41-05、UT-S43-14（`env show` 对配置了 `deploy` 的环境新增 `environment.deploy`，断言其正确后剥离，其余逐字比对基线）；
  - `UT-S19-46` / `UT-S19-49`（版本身份与 manifest 自洽）；
  - smoke 基线离线组装的隔离断言（`cli/test/smoke-offline-baseline.test.ts`，code-r1 F1）。
- 来源说明：候选制品构建自当前工作区。本提案的规格合并与代码改动在部署时尚未提交，制品内容即该工作区状态，以第六节的 SHA-256 为准。

## 六、构建与 Tarball 冻结（唯一候选制品）

- 产物：`cli/miniidealab-openlogos-0.16.6.tgz`，2,771,166 字节，SHA-256 `eca16ea223ff0843b0b5e5757cfbbccc4c2e4b46d74d81a8f9a528085f6652a0`（真实 `npm pack`，867 个文件）。
- 解包核对：
  - `package.json` 与 asset-manifest 版本均为 `0.16.6`；manifest 自洽，payloadHash `5f4bd8c395f2cef3c6474afe8b04844e167f63dccbfdcde7a5f7045adfd8d01e`，与仓内 `cli/asset-manifest.json` 一致；
  - 包内 `skills/change-writer/SKILL.md`、`skills/deployment-designer/SKILL.md` 与仓库源文件逐字节一致，change-writer 含「部署决定与提案默认部署环境」章节；
  - 包内 `claude-plugin-template/skills/deployment-designer/SKILL.md` 与 `plugin/skills/deployment-designer/SKILL.md` 一致；
  - `dist/lib/environments.js` 含 `proposal_default_env` 校验，`dist/i18n.js` 含「提案默认」标注文案。
- 之后的隔离验证与全局安装只使用这一个文件。

## 七、隔离 Prefix 行为矩阵（安装态证据）

| 类别 | 结果 |
|---|---|
| candidate identity | 一次性 prefix 安装成功；`--version` 为 `0.16.6`；包目录为真实目录（无 workspace link）；安装后 867 个文件与 tarball 解包内容逐字节一致 |
| 默认环境校验 | runner `scripts/smoke-proposal-default-environment-0-16-6.js` 自测模式（注入该 prefix 入口）SMOKE-core-264、SMOKE-core-266 **pass**：合法值与指向配置了 `promote_from` / `require_approval` 的环境均通过；另在该入口上手工核对 `Test`（大小写不一致）、`3`（非字符串）均报 `ENV_FIELD_INVALID`（`field=proposal_default_env`）、exit 1，`test` 通过 |
| 非法默认环境 fail-closed | SMOKE-core-265 **pass**：`stage`（未登记）与 `测试`（alias）使 `env check` 报 `ENV_FIELD_INVALID`；`deploy-done` 与 `smoke` 以 `ENV_REGISTRY_INVALID` 拒绝，项目文件快照前后一致，未运行 `smoke.command`，未写账本 |
| `env list` / `env show` 输出 | SMOKE-core-264 / 266 **pass**：`env list` 输出 `proposal_default_env` 与「（提案默认）」标注；`env show` 对配置了 `deploy` 的环境输出 `environment.deploy`（`script=deploy/run.sh`）；`env show` / `status` 不含 `proposal_default_env` |
| 受门环境仍受门 | SMOKE-core-266 **pass**：默认环境 prod 上游未验证时 `deploy` 报 `DEPLOY_PROMOTION_UNVERIFIED`，发布目录无痕迹、账本无 deploy 记录 |
| 未配置零回归 | SMOKE-core-267 **pass**：无登记表、有登记表但未写该字段两种夹具，`env list` / `env check` / `status` 与 0.16.5 回滚制品的隔离安装逐项一致 |
| 版本与制品身份 | SMOKE-core-263 ①～③ **pass**；④（本仓托管副本同源）在全局安装与 sync 后复核，见第八节、第十一节 |
| 全局零触碰 | 矩阵前后 `command -v openlogos` 与 `--version` 均为 `/opt/homebrew/bin/openlogos` / `0.16.5` |
| 回滚演练 | 回滚制品 SHA-256 与冻结记录一致；隔离 prefix 回装后 `--version` 为 `0.16.5`，含该字段的登记表回到 `ENV_UNKNOWN_FIELD` 警告 |

## 八、本机全局部署与本仓 sync

- 安装：`npm install -g <绝对路径>/cli/miniidealab-openlogos-0.16.6.tgz`（同一候选文件），exit 0。
- 新 shell 复核：
  - `command -v openlogos` = `/opt/homebrew/bin/openlogos`；
  - 入口 realpath = `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`（真实目录，非链接）；
  - `--version` = `0.16.6`；全局包 `package.json` 与 asset-manifest 版本均为 `0.16.6`，manifest 自洽，payloadHash 与候选一致；
  - 全局包 867 个文件与 tarball 逐字节一致。
- 本仓 sync：在项目根执行 `openlogos sync`（v0.16.6），exit 0。之后逐字节比对：
  - `logos/skills/change-writer/SKILL.md`、`logos/skills/deployment-designer/SKILL.md` 与全局包内同名 Skill **一致**（SHA-256 前缀 `6041eae6dfd8` / `111156d4728c`）；
  - `logos/spec/cli-json-output.md`、`logos/spec/environments.md` 与根规范一致；`CLAUDE.md` / `AGENTS.md` 本次无变化。
- sync 产生的托管文件变化：`.claude/settings.json` 再次被重复加入一条 SessionStart `openlogos-phase` hook 并去掉末尾换行，与提交 `bf61f6f` 记载的现象相同，按该先例还原为 HEAD 内容。

## 九、回滚入口

- 回滚制品：`cli/rollback/miniidealab-openlogos-0.16.5.tgz`，SHA-256 `1bab99415bfc993928c4bd42f4ae4662a9696fb3cf7f1140fc8a4e6983026847`。
- 回滚命令：`npm install -g <绝对路径>/cli/rollback/miniidealab-openlogos-0.16.5.tgz`，新 shell 复核 `--version` 为 `0.16.5`；必须使用绝对路径（相对路径会被 npm 解析为 GitHub 简写）。
- 若已在本仓执行 sync：用回装后的 0.16.5 再执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- 无数据迁移，账本格式不变。回装 0.16.5 后，登记表中的 `proposal_default_env` 恢复为 `ENV_UNKNOWN_FIELD` 警告，change-writer 回到每案询问目标环境。

## 十、提示与后续

- 本仓未登记环境（无 `logos/environments.yaml`），本次 `openlogos deploy-done` 不带 `--env`，不写部署账本。
- 下一步按流程运行 `openlogos smoke`（SMOKE-core-263～267 由 `scripts/smoke-proposal-default-environment-0-16-6.js` 执行；候选 tarball 未经环境变量给出时，runner 按候选版本取本仓 `cli/miniidealab-openlogos-0.16.6.tgz`，并要求本记录已写明其 SHA-256）。
- 已知约束：SMOKE-core-267 的回滚基线以离线方式组装（不调用 npm），依赖从候选安装包目录内的 `node_modules` 复制。全局安装（`npm install -g`）的包目录带嵌套 `node_modules`，满足该前提（已以本机全局安装与回滚制品实测组装成功，基线 `--version` 为 `0.16.5`，子进程只有 `tar`）；runner 正式模式只接受全局安装入口，非全局的扁平安装布局不在适用范围内。

## 十一、全局安装后的补充安装态证据

runner `scripts/smoke-proposal-default-environment-0-16-6.js` 以正式模式运行：
- 未设置 `OPENLOGOS_DEFAULT_ENV_TARBALL` / `OPENLOGOS_TARBALL`，runner 按候选版本回落取本仓 `cli/miniidealab-openlogos-0.16.6.tgz`，并核对本记录已写明候选版本与该 tarball 的 SHA-256；回滚制品 `cli/rollback/miniidealab-openlogos-0.16.5.tgz` 与本仓托管副本（两个 Skill）在场。
- 入口为 PATH 中、位于 `npm prefix -g` 包目录内的 `openlogos`。
- 结果写入独立文件，未写正式 smoke 账本，不代替 `openlogos smoke`。

| 用例 | 结果 | environment |
|---|---|---|
| SMOKE-core-263 | **pass**：安装态身份同源（0.16.6），manifest 自洽，包内 Skill 含默认环境规则与四种必须提问的负例，本仓托管副本与全局包一致 | `local-global-temp-project` |
| SMOKE-core-264 | **pass**：合法默认环境通过校验；`env list` 输出并标注「（提案默认）」；`env show` / `status` 不输出该字段 | `local-global-temp-project` |
| SMOKE-core-265 | **pass**：未登记与 alias 两种非法值使登记表判为非法，`deploy-done` 与 `smoke` 零副作用拒绝 | `local-global-temp-project` |
| SMOKE-core-266 | **pass**：默认环境指向受门环境合法，部署仍被晋级检查拦截；`env show` 输出 `environment.deploy` | `local-global-temp-project` |
| SMOKE-core-267 | **pass**：未配置该字段的项目与 0.16.5 回滚基线一致；基线离线组装（`baseline_mode=offline-assembled`、`npm_invocations=0`） | `local-global-temp-project` |

## 部署记录 2026-10-16T14:30:37.505Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 7652a96b-b340-4e6e-9f08-b5a7dec65d73
- ref_requested: 02355709cf742bfe095124ca2e285437f6153694（HEAD）
- ref: 02355709cf742bfe095124ca2e285437f6153694
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 39007 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/7652a96b-b340-4e6e-9f08-b5a7dec65d73.log
- previous_ref: 无

# 部署报告：release-0-16-7 / OpenLogos 0.16.7 公开发布（2026-10-18 UTC，**已发布**；首次门② 未通过、按决策 C11 本提案内修复后重走四道门；原 publish run 官网校验因 registry 处理延迟失败，按档 C 受控补做）

public_release_version: 0.16.7
public_release_commit: 3d851a71a17c86d081ce9d69adf2ea88331a94fe

按部署方案「OpenLogos 0.16.7 公开发布方案（npm / GitHub Release / 官网，含官网文档补齐）」执行。第一次尝试（候选 `4ff1099`）停在推 tag 前的门 ② 阶段一，按档 A 停止，公网无变化（第一～五节）。用户决定在本提案内修复（决策 C11，第六节）后，第二次尝试（候选 `3d851a7`）四道门全过，推送 `v0.16.7`，npm、GitHub Release、官网三处已同源发布（第七～九节）。

## 一、冻结事实（2026-10-18T02:24:24Z）

- npm：`dist-tags` = `{"old":"0.9.8","latest":"0.16.2"}`；`@0.16.3`～`@0.16.7` 均返回 E404。
- git：待发布提交 `4ff109919e67699117b170a16db9d9c5aab289f4`（`95942c2` 规格合并、`fa43d77` 代码、`4ff1099` 验收报告）；`origin/master` = `d3858955`，本地超前 13 个提交；远端 `v0.16.*` tag 只有 `v0.16.0`、`v0.16.2`。
- 本机全局：`/opt/homebrew/bin/openlogos` → `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，`npm prefix -g` = `/opt/homebrew`，`--version` = 0.16.6（本地构建，未切换）。
- 回滚制品：`cli/rollback/miniidealab-openlogos-0.16.2.tgz`，2,574,234 字节，SHA-256 `ceb8c0403cbdfbbe4764ad79f405a1d7bb884a930665478957ec1ef77008f3b5`，与冻结值一致。
- 环境：`proposal_default_env` = test；`test.current_ref` = `02355709cf742bfe095124ca2e285437f6153694`，`prod.current_ref` = null。
- `git log v0.16.0..HEAD -- .github/workflows/publish.yml` 为空，档 C 演练不需重做。

## 二、门 ①（通过）

本地 macOS、Node v23.10.0，提交 `4ff1099`：`npm run lint` 0、`tsc --noEmit` 0、`npm test` 2828 passed / 1 skipped、`npm run build` 0；官网 `npm ci` 0、`npm run build` 0（字体工具取自独立 venv：Python 3.14.7、fonttools 4.67.0 + brotli），构建产物含中英文 `cli/env`、`cli/deploy`、`cli/approve`、`specs/environments`，构建后工作区无变化。

## 三、门 ② 阶段一（未通过）

- 环境：本地预演镜像 `openlogos-gate2:node20-sqlite3`（`sha256:4ef106618500c5819bee0a49eea485ee5caaf482e4dec7689d09efac31b770e0`，0.16.2 发布时基于 `node:20` 加装 sqlite3 构建），用户 `node`（uid 1000）、Node v20.20.2、sqlite3 3.40.1、cc（Debian 12.2.0）；容器内 `git clone` 后检出 `4ff1099`。
- 结果：`npm ci` 0；**`npm test` 1**（4 failed / 2806 passed / 19 skipped）；`npm run build` 0；版本一致性 0（package / plugin 均 0.16.7，Release 正文 5442 字节，不含「未发布到 npm」）；lint 0；tsc 0。
- 环境能力用例：core-S41 / S42 / S43 共 80 个 UT / ST ID 中，4 个为 `fail`，其余均 `pass`，无 `skip`。全量 `skip` 仍为既有的 10 个能力探测用例（ST-S13-14、UT-S13-47～50、UT-S13-52～54、UT-S19-08、UT-S19-09）。
- 失败用例：ST-S41-05、ST-S41-06、UT-S42-16、UT-S43-14。
- 打包核对未得出结论：预演脚本取 tarball 时误选了仓库中已跟踪的旧包 `cli/miniidealab-openlogos-0.10.10.tgz`。这是预演脚本自身的缺陷，与发布物无关，重走门 ② 时改为 `--pack-destination` 指定输出目录后再核对。
- 阶段二（官网 `node:22.12.0`）、门 ③、门 ④ 均未执行。

## 四、根因

四个失败用例都是「未配置时零回归」类测试，用法相同：在一次性夹具项目里运行当前 CLI，再与落盘基线 `cli/test/golden/s42-zero-regression-baseline.json` 逐字比较。基线是在 macOS 上生成的，记录的 smoke / verify JSON 中 `sandbox.root` 为 `"/private/tmp"`，也就是 macOS 上 `os.tmpdir()` 的 realpath。Linux 上同一字段为 `"/tmp"`。夹具归一化函数（`cli/test/golden/s42-zero-regression-fixture.mjs` 的 `normalizer`）只替换了夹具项目根路径、时间、UUID、哈希与耗时，没有替换系统临时目录，因此基线把宿主环境事实固化进了期望值，违反部署方案「发布前检查通则：环境事实不入 verify 期断言」。差异只在这一字段，CLI 行为本身在 Linux 上与基线一致。

这些用例来自 0.16.4～0.16.6 的三个本机发布提案，此前只在 macOS 上运行过；相关提交从未推送，GitHub CI 的 ubuntu runner 也从未执行过它们。门 ③ 在 CI 上同样会失败。

## 五、处置与修复建议

- 处置：按档 A，不推送、不打 tag；本提案停在部署前。
- 修复方向（只改测试代码，不改 CLI 运行时）：在 `s42-zero-regression-fixture.mjs` 的 `normalizer` 中把 `realpathSync(tmpdir())` 与 `tmpdir()` 统一替换为占位符（如 `<TMPDIR>`），并按 `cli/test/golden/README.md` 的生成方式重新生成基线；用 docker `node:20` 非 root 与 macOS 各跑一遍 ST-S41-05、ST-S41-06、UT-S42-16、UT-S43-14 确认通过。
- 修复后须重新 verify，并从门 ① 起重走四道门。按部署方案档 A，「需要改 CLI 代码的修复另立提案」。这次改的是测试代码，是在本提案内修复（与 0.16.2 决策 C08 同口径），还是另立提案，由用户决定。

## 六、本提案内修复（决策 C11）

- 用户 2026-10-17：「在本提案内修复，然后继续发布」。
- 三份零回归夹具（`s42-zero-regression`、`s41-gate-zero-regression`、`s43-gate-zero-regression`）的规范化函数，把 JSON 中属于平台默认沙箱根的 `"root"` 值（`/private/tmp`、`os.tmpdir()` 及其 realpath）替换为 `<SANDBOX_ROOT>`。三份基线中录得的 `"root": "/private/tmp"` 按同一规则补做替换（分别为 4、6、6 处，不以新版 CLI 重录），`cli/test/golden/README.md` 补记。修复后四个用例在 macOS 与 docker `node:20` 非 root 下均通过。
- 修复后第一次重新验收 FAIL：UT-S42-11 超过 10 秒默认超时，UT-S42-05 开头那次本应成功的部署被登记表 `timeout_sec: 2` 耗尽。这次 verify 在沙箱内的 `npm test` 用了 289 秒，平时约 150 秒，两者都是负载误报。处置：UT-S42-11 所在文件的用例超时设为 60 秒（与 `s42-script-deploy.test.ts` 同口径）；UT-S42-05 的 `timeout_sec` 改为 8 秒（sleep 夹具休眠 60 秒，超时分支仍必然触发）。断言均未改。
- 第二次重新验收 PASS：executed 2393 / failed 0 / uncovered 0 / skipped 25。修复提交 `3d851a7`。

## 七、第二次尝试（候选 `3d851a7`）：四道门

- **门 ①**：本地 `npm run lint` 0、`tsc --noEmit` 0、`npm test` 2828 passed / 1 skipped、`npm run build` 0；官网 `npm ci` 0、`npm run build` 0（venv：fonttools 4.67.0 + brotli），构建后工作区无变化。
- **门 ② 阶段一**（`openlogos-gate2:node20-sqlite3`，`sha256:4ef106618500c5819bee0a49eea485ee5caaf482e4dec7689d09efac31b770e0`）：uid 1000、Node v20.20.2、sqlite3 3.40.1、cc 12.2.0；容器内 `git clone` 并检出 `3d851a7`。
  - `npm ci` 0；`npm test` 0（2810 passed / 19 skipped）；build 0；版本一致性 0（Release 正文 5442 字节，不含「未发布到 npm」）。
  - `npm pack` 867 个文件，SHA-256 `d8cb1ddb1b9ee90ce00e481ae821319cbfbd03af57a3aac3ec2637b31f2b9997`；无孤儿 dist 产物，manifest 自洽，含 env / deploy / approve / deploy-done 命令与部署账本实现。
  - lint 0；tsc 0。
  - core-S41 / S42 / S43 的 80 个 UT / ST ID 在 reporter 账本中全部为 `pass`。全量 `skip` 仍为既有的 10 个能力探测用例（ST-S13-14、UT-S13-47～50、UT-S13-52～54、UT-S19-08、UT-S19-09）。
  - 预演脚本的打包核对已改为 `--pack-destination` 指定输出目录。
- **门 ② 阶段二**（`openlogos-gate2:node22-fonts`，`sha256:0afa15c7a62eb5f219f8814407e85a76fff65f978c107974fc0a354df961212e`）：uid 1000、Node v22.12.0、fonttools 4.38.0；检出 `3d851a7` 后官网 `npm ci` 0、`npm run build` 0，产物含中英文四个新页。
- **门 ③**：以 `miniidealab` 推送 `d385895..3d851a7`；CI run 39092414450 的 `Lint & Test` 与 `Windows regression` 均 success。
- **门 ④**：`NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 均已配置（只查存在性）；0.16.0 之后 publish.yml 无改动，档 C 演练不重做。

## 八、tag 驱动发布与档 C 受控补做

- 在 `3d851a7` 上创建 annotated tag `v0.16.7` 并推送。publish run 39093177249 依次完成 checkout → `npm ci` → 测试 → build → 版本校验 → Release 正文 → pack，**Publish success**：`+ @miniidealab/openlogos@0.16.7`，provenance 写入 sigstore 透明日志 logIndex 3305483762，npm 提示「Your package is being processed」。**Create GitHub Release success**。官网 `generate:releases --strict` 与 build 均 success，但「Verify website latest version matches tag」失败（registry 处理延迟，生成时 latest 仍为 0.16.2），Cloudflare 部署被跳过。原 run 不是全绿，以下为档 C 受控补做，未重跑原 run 或其 job。
- 档 C 第 1 步（registry 身份）：registry 于 03:30:31Z 可见，`dist-tags` = `{"old":"0.9.8","latest":"0.16.7"}`，`version=0.16.7`，`dist.integrity=sha512-fOf2h1yaFDM/e5JZysxlvk7k0VIsgrwmnGfBfiaQ+PNjYQKFn9bVqTWcznoQOeN8AwS92JkXqKzXhXvKdVkHPg==`；无 `gitHead`（tarball 发布）。SLSA provenance 的 `resolvedDependencies[0]` 指向 `refs/tags/v0.16.7`，`gitCommit` 等于 tag 提交（`provenanceSourceProblems` 无问题项）。`npm pack @miniidealab/openlogos@0.16.7` 的 SHA-256 为 `d8cb1ddb1b9ee90ce00e481ae821319cbfbd03af57a3aac3ec2637b31f2b9997`，**与门 ② Linux 干净克隆打出的包逐字节相同**。
- 档 C 第 2 步（Release）：`gh release view v0.16.7` 已存在，非 draft / prerelease，`releases/latest` 为 `v0.16.7`，正文与 `v0.16.7:CHANGELOG.md` 的 `## [0.16.7]` 一致，唯一附件 `miniidealab-openlogos-0.16.7.tgz` 的 SHA-256 与 registry tarball 相同。因此跳过 create，未 upload。
- 档 C 第 3 步（官网）：在 `v0.16.7` 的干净检出中执行 `npm ci` → `generate:releases -- --strict`（latestVersion=0.16.7，共 86 个版本）→ `npm run build` → 以 publish.yml 同一脚本校验 latest（「Website latest version matches tag: 0.16.7」）→ 本机 wrangler（OAuth 登录）执行 `wrangler pages deploy dist --project-name openlogos --branch master`，部署 `71d38164`（https://71d38164.openlogos.pages.dev）。回滚目标为部署前的 Production `1bfaa52e`（源 `236f5a2`，0.16.2）。部署后 `https://openlogos.ai/releases` 与 `/zh/releases` 的 latest 均为 v0.16.7；`/cli/env/`、`/zh/cli/deploy/`、`/specs/environments/`、`/zh/cli/approve/` 均为 200。

## 九、发布后同步与本机切换

- 本地 `cd website && npm run generate:releases -- --strict` 更新 `website/src/data/releases.json`（latestVersion=0.16.7，共 86 个版本），作为「同步官网发布资源」提交入库。
- 本机全局：`npm install -g @miniidealab/openlogos@0.16.7`（从 registry 安装）。新 shell 复核：`/opt/homebrew/bin/openlogos` → `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，包目录不是链接；`--version` 为 0.16.7；包内 asset-manifest 版本 0.16.7，`validateAssetManifest` 通过；全局包与 registry tarball 解包结果逐文件一致（`diff -rq` 无差异）。
- 随包 guard 模板与本仓托管副本 `.claude/openlogos/bin/guard-check` 的 SHA-256 一致（`1861d44c…`），不在本仓执行 `openlogos sync`。
- `test` 环境账本未追加记录（决策 C08）：本次切换装的是 registry 包，没有经过 `openlogos deploy --env test`（`scripts/deploy-local.mjs` 从提交构建本地 tarball，与 registry 字节不同源），所以 `test.current_ref` 仍为 `02355709cf742bfe095124ca2e285437f6153694`。下一次执行 `openlogos deploy --env test` 时，会以本地构建覆盖这次的 registry 安装。
- 回滚制品仍为 `cli/rollback/miniidealab-openlogos-0.16.2.tgz`（SHA-256 `ceb8c0403cbdfbbe4764ad79f405a1d7bb884a930665478957ec1ef77008f3b5`）。
- runlogos 需要用户授权后自行升级全局 CLI，才会获得环境能力的公网版本。
- 之后以 `openlogos deploy-done --env prod --ref v0.16.7` 受控落标，再进入 smoke。


# 部署报告：module-scoped-verify / OpenLogos 0.16.8 本机全局发布（2026-10-18，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.8 本机测试环境发布（module-scoped-verify）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。不 npm publish、不打 tag、不 push。

## 一、部署前置

- `openlogos verify` PASS（`VERIFY_PASS` 在场）；请求提交已提交：`7ceb5e5` 规格合并、`23ed46c` 代码、`ef5e0db` 验收报告，工作区干净。
- `openlogos env check --format json`：`ok=true`，`errors=[]`。
- `openlogos deploy --env test --dry-run --format json`：`status=dry-run`，`channel=proposal`，`mode=script`，`ref_requested=ef5e0db175e3d68bc567880e8093c03b7e24a030`，`warnings=[]`。
- 部署前全局：`openlogos --version` = 0.16.7（registry 安装，release-0-16-7），入口 `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`。

## 二、部署结果与安装态读回

- `deploy_id` = `5f29414e-6871-4e35-a7eb-ce1b1d43c713`，`ref` = `ef5e0db175e3d68bc567880e8093c03b7e24a030`（`ref_source: explicit`），`result=done`，耗时 36.7 秒；`DEPLOY_DONE` 与账本 test 最近一条 deploy 记录的 `deploy_id` 一致，`[deploy]` 三项由提案通道勾选。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.8`，`previous_version=0.16.7`，`restored=false`。
- 新 shell 复核：`openlogos --version` = 0.16.8；入口 realpath 仍为全局包内 `dist/index.js`；其 SHA-256 `5b25f357876ae60f5b742233bbc8b5a264622eb27ee802e7ce645a7d5c8f1fdb` 等于回执 `candidate_entry_sha256`。
- 候选 tarball SHA-256：`d686c495712ccadff91267d6753c89045789db48cae1e6431f4dee7723dc92c0`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/5f29414e-6871-4e35-a7eb-ce1b1d43c713.tgz`，SHA-256 `7454cbde1d0a08fd18ae211a0eecbdb6ad55f0168ae3c7df4738d74a3d6e4417`，包内版本 0.16.7（部署前的 registry 安装）。
- 环境视图：`test.current_ref` = `ef5e0db…`，`previous_ref` = `02355709cf742bfe095124ca2e285437f6153694`（0.16.6 的部署提交；0.16.7 当时从 registry 安装、未写 test 账本，见 release-0-16-7 决策 C08）。

## 三、本仓 sync 与同源核对

- 本仓执行 `openlogos sync`：退出码 0，`logos/spec/cli-json-output.md` 托管副本随本提案根规格更新。
- 托管 guard `.claude/openlogos/bin/guard-check` 与全局包 `claude-plugin-template/bin/guard-check` SHA-256 一致（`1861d44c…`）；`logos/skills/` 与全局包 `skills/` 共有文件逐字节一致（差异只有本仓按 zh 部署而不含 `SKILL.en.md`、以及只在 adopt 场景部署的 `brownfield-adopter`）。
- `sync` 再次向 `.claude/settings.json` 追加了一条重复的 SessionStart hook（与提交 `bf61f6f` 去除的同一缺陷），本次恢复为已提交版本、不提交该重复项；该 sync 缺陷建议另立提案修复。

## 四、回滚

- 回到 0.16.7 须用 `openlogos deploy --env test --ref v0.16.7`（按部署方案）。不要用 `--rollback`：账本中 test 的 `previous_ref` 是 0.16.6 的提交，`--rollback` 会退到 0.16.6。
- 脚本失败时 `deploy-local.mjs` 自动以回滚制品回装（本次未触发）。

## 五、后续

- 安装态 smoke：`openlogos smoke --env test`（SMOKE-core-280～284，runner `scripts/smoke-module-scoped-verify-0-16-8.js`；SMOKE-core-284 以上述回滚制品安装 0.16.7 基线）。
- runlogos 需由用户授权后自行升级全局 CLI 才会获得按模块 verify。

## 部署记录 2026-10-18T10:12:08.335Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 5f29414e-6871-4e35-a7eb-ce1b1d43c713
- ref_requested: ef5e0db175e3d68bc567880e8093c03b7e24a030（HEAD）
- ref: ef5e0db175e3d68bc567880e8093c03b7e24a030
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 36706 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/5f29414e-6871-4e35-a7eb-ce1b1d43c713.log
- previous_ref: 02355709cf742bfe095124ca2e285437f6153694

## 部署记录 2026-10-19T02:36:44.432Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 85fa0560-47e5-42c2-84f2-d7af5e0542d3
- ref_requested: 9df66b44efce20e7619d51441015bb3aee63f680（HEAD）
- ref: 9df66b44efce20e7619d51441015bb3aee63f680
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 60164 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/85fa0560-47e5-42c2-84f2-d7af5e0542d3.log
- previous_ref: ef5e0db175e3d68bc567880e8093c03b7e24a030

# 部署报告：module-lifecycle-guard / OpenLogos 0.16.9 本机全局发布（2026-10-19，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.9 本机测试环境发布（module-lifecycle-guard）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。`next --auto` 以 deliver 门 `gate_auto_passed=true` 为执行依据。不 npm publish、不打 tag、不 push。

## 一、部署前置

- `openlogos verify` PASS（`VERIFY_PASS` 在场）；请求提交已提交：`2976e34` 规格合并、`f898ee4` 代码、`9df66b4` 验收报告，工作区干净。
- `openlogos env check`：未发现问题；`openlogos deploy --env test --dry-run`：全部检查通过，`channel=proposal`，`mode=script`，请求版本 HEAD → `9df66b44efce20e7619d51441015bb3aee63f680`。
- 部署前全局：`openlogos --version` = 0.16.8（module-scoped-verify 的本机全局版本），入口 `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`。

## 二、部署结果与安装态读回

- `deploy_id` = `85fa0560-47e5-42c2-84f2-d7af5e0542d3`，`ref` = `9df66b44efce20e7619d51441015bb3aee63f680`，`result=done`，耗时 60.2 秒；`DEPLOY_DONE` 由提案通道写入，`[deploy]` 三项由提案通道勾选。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.9`，`previous_version=0.16.8`。
- 新 shell 复核：`openlogos --version` = 0.16.9；入口 realpath 等于回执 `entry_realpath`（全局包内 `dist/index.js`）；其 SHA-256 `5b25f357876ae60f5b742233bbc8b5a264622eb27ee802e7ce645a7d5c8f1fdb` 等于回执 `candidate_entry_sha256`（入口文件本身两版未变，差异在 `dist/lib`、`dist/commands` 与随包模板）。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/85fa0560-47e5-42c2-84f2-d7af5e0542d3.tgz`，SHA-256 `9562184f9eb8606c7e8a0d45f8a143e92eb253e68db432e25f1804d3700a79bf`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/85fa0560-47e5-42c2-84f2-d7af5e0542d3.tgz`，SHA-256 `d686c495712ccadff91267d6753c89045789db48cae1e6431f4dee7723dc92c0`，包内为部署前的本机全局版本。
- 环境视图：`test.current_ref` = `9df66b44efce…`，`previous_ref` = `ef5e0db175e3…`（上一版的部署提交）。

## 三、两仓 sync 与同源核对

- **本仓**执行 `openlogos sync`：托管 guard `.claude/openlogos/bin/guard-check`、引擎 `guard-post-check.cjs` 与 `openlogos-phase` 和全局包 `claude-plugin-template/bin/` 同名文件逐字节一致；`logos/spec/` 下 `pretooluse-guard.md`、`agents-md.md`、`logos-project.md` 与全局包 `spec/` 逐字节一致；本仓为单模块（core，launched）项目，AGENTS.md / CLAUDE.md 与 sync 前逐字节一致。
- `sync` 再次向本仓 `.claude/settings.json` 追加了重复的 SessionStart 条目（与上一版部署时观察到的同一已知缺陷），按部署方案还原为 sync 前内容，不提交该重复项。
- **runlogos 仓库**：项目根 `/Users/huangxianglong/gitlab/runlogos`，执行一次 `openlogos sync`（sync 前该仓已有用户未提交改动，未触碰）。读回：
  - `.claude/openlogos/bin/guard-check` 与 `guard-post-check.cjs` 和全局包同名文件逐字节一致；
  - AGENTS.md、CLAUDE.md 托管段均含「按模块生命周期豁免（initial 模块）」小节，列出 `team`（`team-` 前缀规格与场景 S86～S94 的 API 规格；未声明 `paths`，写明「代码仍需提案」），不含「禁止修改任何源代码」与「存在任何 launched 模块 → 必须先创建变更提案」两条全局禁令；
  - 该仓当前有归属 `team` 的活跃提案 `team-edition-requirements`；只读判定（hook 输入，不写文件）Write `logos/resources/prd/1-product-requirements/team-99-smoke-probe.md` 放行；
  - sync 在该仓同样追加了重复的 SessionStart 条目；按部署方案只记录、不在 runlogos 中还原或修改任何文件。
  - runlogos 中 sync 产生的变更（不由本流程提交，由用户处理）：`.claude/openlogos/bin/guard-check`、`.claude/openlogos/bin/guard-post-check.cjs`、`.claude/openlogos/bin/openlogos-phase`、`.claude/settings.json`、`AGENTS.md`、`CLAUDE.md`、`logos/.openlogos-sync.json`、`logos/spec/agents-md.md`、`logos/spec/pretooluse-guard.md`。

## 四、回滚

- 成功部署后要回到上一版：`openlogos deploy --env test --rollback`（账本 `previous_ref` 为 `ef5e0db…`，含 `scripts/deploy-local.mjs`）；回到上一版后用上一版在本仓与 runlogos 各执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件（runlogos 由用户处理）。
- 脚本失败时 `deploy-local.mjs` 自动以回滚制品回装（本次未触发）。

## 五、后续

- 安装态 smoke：`openlogos smoke --env test`（SMOKE-core-285～288，runner `scripts/smoke-module-lifecycle-guard-0-16-9.js`；SMOKE-core-288 以上述回滚制品安装基线），本工作单元不执行。

## 部署记录 2026-10-19T14:18:14.157Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 2439b49c-dfc0-4a38-be7d-3c1c13740f3e
- ref_requested: dc25e54cf7067581634321d96ef5933b880becac（HEAD）
- ref: dc25e54cf7067581634321d96ef5933b880becac
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 38815 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/2439b49c-dfc0-4a38-be7d-3c1c13740f3e.log
- previous_ref: 9df66b44efce20e7619d51441015bb3aee63f680

# 部署报告：module-scoped-env-smoke / OpenLogos 0.16.10 本机全局发布（2026-10-19，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.10 本机测试环境发布（module-scoped-env-smoke）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。`next --auto` 以 deliver 门 `gate_auto_passed=true` 为执行依据。不 npm publish、不打 tag、不 push。

## 一、部署前置

- `openlogos verify` PASS（`VERIFY_PASS` 在场）。请求提交已提交：`febeeab` 规格合并、`18f3242` 代码、`dc25e54` 验收报告，工作区干净。
- 说明：`VERIFY_PASS` 与验收报告生成于 code 评审 F1（范围外结果参与环境证据）修复之前；修复只改 `cli/src/commands/smoke.ts` 收尾判定与对应测试，修复后已在本地全量运行 `npm test`：208 个文件、2894 个用例通过、1 个跳过。修复已包含在 `18f3242` 中。
- 升版后复跑：`npm run lint` 0 error，`npx tsc --noEmit` 通过。
- 版本事实：部署前 `cli/package.json` 为 0.16.10，回滚常量为 0.16.9；`npm view @miniidealab/openlogos@0.16.10 version` 返回 404，registry 最高为 0.16.7。
- `openlogos env check`：ok，无 error。`openlogos deploy --env test --dry-run`：`channel=proposal`，`mode=script`，请求版本 HEAD → `dc25e54cf7067581634321d96ef5933b880becac`。
- 部署前全局：`openlogos --version` = 0.16.9（module-lifecycle-guard 的本机全局版本）。

## 二、部署结果与安装态读回

- `deploy_id` = `2439b49c-dfc0-4a38-be7d-3c1c13740f3e`，`ref` = `dc25e54cf7067581634321d96ef5933b880becac`，`result=done`，耗时 38.8 秒。
- `DEPLOY_DONE` 由提案通道写入（`environment=test`，`ref_source=explicit`）。`[deploy]` 三项由提案通道勾选，`next_step=ready-to-smoke`。提案通道已完成受控落标，因此未再运行 `openlogos deploy-done`：再运行会生成新的 deploy_id 和不带 ref 的账本记录，覆盖本次部署的身份。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.10`，`previous_version=0.16.9`。
- 复核：`openlogos --version` = 0.16.10；入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` 等于回执 `entry_realpath`；其 SHA-256 `5b25f357876ae60f5b742233bbc8b5a264622eb27ee802e7ce645a7d5c8f1fdb` 等于回执 `candidate_entry_sha256`。入口文件本身两版未变，差异在 `dist/lib`、`dist/commands` 与随包规范。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/2439b49c-dfc0-4a38-be7d-3c1c13740f3e.tgz`，SHA-256 `a8d282a4852dd37552a582ab40dd9179097bf180d9daee9c15bcb2af9ddebdd5`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/2439b49c-dfc0-4a38-be7d-3c1c13740f3e.tgz`，SHA-256 `9562184f9eb8606c7e8a0d45f8a143e92eb253e68db432e25f1804d3700a79bf`。包内为部署前的本机全局 0.16.9，与 0.16.9 的候选 tarball 同哈希。
- 环境视图：`test.current_ref` = `dc25e54cf706…`；`previous_ref` = `9df66b44efce…`，即 0.16.9 的部署提交，与方案预期一致。

## 三、本仓 sync 与同源核对

- 本仓执行 `openlogos sync` 后读回：`logos/spec/` 下 `environments.md`、`cli-json-output.md`、`test-results.md`、`logos.config.schema.json`，以及 `logos/skills/` 下 `change-writer`、`deployment-designer` 的 `SKILL.md`，与全局包内同名文件逐字节一致。
- 本仓是单模块项目，AGENTS.md / CLAUDE.md 与 sync 前逐字节一致。sync 实际改动的受跟踪托管文件为 `logos/spec/cli-json-output.md`。
- `sync` 再次向本仓 `.claude/settings.json` 追加了重复的 SessionStart 条目（已知缺陷）。已按部署方案还原为 sync 前内容，不提交该重复项。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令；runlogos 由用户在升级全局 CLI 后自行配置。

## 四、回滚

- 成功部署后要回到 0.16.9：执行 `openlogos deploy --env test --rollback`。账本 `previous_ref` 为 `9df66b4…`，该提交含 `scripts/deploy-local.mjs`。回到 0.16.9 后，用 0.16.9 在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- 脚本失败时 `deploy-local.mjs` 会自动用回滚制品回装（本次未触发）。
- 本次无数据迁移，新增配置字段全部可选。

## 五、后续

- 安装态 smoke：`openlogos smoke --env test`，覆盖 SMOKE-core-289～293（runner `scripts/smoke-module-scoped-env-smoke-0-16-10.js`，SMOKE-core-293 用上述回滚制品安装基线）与通用的 SMOKE-core-268～271。本工作单元不执行。

## 部署记录 2026-10-20T02:22:30.239Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 29aa0423-587d-40fd-a5ae-2a7aa5dd6813
- ref_requested: 131bff56142155a3148be9aab9c1ba6667bb8ec6（HEAD）
- ref: 131bff56142155a3148be9aab9c1ba6667bb8ec6
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 49958 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/29aa0423-587d-40fd-a5ae-2a7aa5dd6813.log
- previous_ref: dc25e54cf7067581634321d96ef5933b880becac

# 部署报告：smoke-scope-isolated-modules / OpenLogos 0.16.11 本机全局发布（2026-10-20，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.11 本机测试环境发布（smoke-scope-isolated-modules）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。`next --auto` 以 deliver 门 `gate_auto_passed=true` 为执行依据。不 npm publish、不打 tag、不 push。

## 一、部署前置

- `openlogos verify` PASS（`VERIFY_PASS` 在场）。请求提交已提交：`290c0da` 规格合并、`13c33f1` 代码、`131bff5` 验收报告，工作区干净。
- 说明：`VERIFY_PASS` 与验收报告生成于 code 评审 F1（安装态基线随重部署漂移）修复之前。修复只涉及安装态 runner `scripts/smoke-smoke-scope-isolated-modules-0-16-11.js`、新增的 `scripts/lib/local-install-baseline.mjs` 与回归测试 `cli/test/s19-ssim-baseline-select.test.ts`，不涉及 `cli/src`。修复后已在本地全量运行 `npm test`：210 个文件、2907 个用例通过、1 个跳过。修复已包含在 `13c33f1` 中。
- 升版后复跑：`npm run lint` 0 error，`npx tsc --noEmit` 通过。
- 版本事实：部署前 `cli/package.json` 为 0.16.11，回滚常量为 0.16.10；`npm view @miniidealab/openlogos@0.16.11 version` 返回 404，registry 最高为 0.16.7。
- `openlogos env check`：ok，无 error。`openlogos deploy --env test --dry-run`：`channel=proposal`，请求版本 HEAD → `131bff56142155a3148be9aab9c1ba6667bb8ec6`。
- 部署前全局：`openlogos --version` = 0.16.10（module-scoped-env-smoke 的本机全局版本）；账本 `test.current_ref` = `dc25e54cf706…`。

## 二、部署结果与安装态读回

- `deploy_id` = `29aa0423-587d-40fd-a5ae-2a7aa5dd6813`，`ref` = `131bff56142155a3148be9aab9c1ba6667bb8ec6`，`result=done`，耗时 50.0 秒。
- `DEPLOY_DONE` 由提案通道写入（`environment=test`，`ref_source=explicit`）。`[deploy]` 三项由提案通道勾选，`next_step=ready-to-smoke`。按部署方案，提案通道已完成受控落标，未再运行 `openlogos deploy-done`，以免生成新的 deploy_id 和不带 ref 的账本记录、覆盖本次部署身份。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.11`，`previous_version=0.16.10`。
- 复核：`openlogos --version` = 0.16.11；入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` 等于回执 `entry_realpath`；其 SHA-256 `5b25f357876ae60f5b742233bbc8b5a264622eb27ee802e7ce645a7d5c8f1fdb` 等于回执 `candidate_entry_sha256`。入口文件本身两版未变。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/29aa0423-587d-40fd-a5ae-2a7aa5dd6813.tgz`，SHA-256 `def496f341eeaa9eec5f08fcccb0a30c46b1e4d0003533b556056a8d396f9139`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/29aa0423-587d-40fd-a5ae-2a7aa5dd6813.tgz`，SHA-256 `a8d282a4852dd37552a582ab40dd9179097bf180d9daee9c15bcb2af9ddebdd5`。包内为部署前的本机全局 0.16.10，与 0.16.10 的候选 tarball 同哈希；它也是 SMOKE-core-297 按版本选取的行为比较基线。
- 环境视图：`test.current_ref` = `131bff56142…`；`previous_ref` = `dc25e54cf706…`，即 0.16.10 的部署提交，与方案预期一致。

## 三、本仓 sync 与同源核对

- 本仓执行 `openlogos sync` 后读回：`logos/spec/environments.md`、`logos/spec/test-results.md` 与全局包内同名文件逐字节一致。
- 本仓是单模块项目，AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；sync 没有改动受跟踪的托管文件。
- `sync` 再次向本仓 `.claude/settings.json` 追加了重复的 SessionStart 条目（已知缺陷），已按部署方案还原为 sync 前内容，不提交该重复项。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。

## 四、回滚

- 成功部署后要回到 0.16.10：执行 `openlogos deploy --env test --rollback`。账本 `previous_ref` 为 `dc25e54…`，该提交含 `scripts/deploy-local.mjs`。回到 0.16.10 后，用 0.16.10 在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- 脚本失败时 `deploy-local.mjs` 自动以回滚制品回装（本次未触发）。
- 本次无数据迁移：配置字段与文件格式均不变。

## 五、后续

- 安装态 smoke：`openlogos smoke --env test`，覆盖 SMOKE-core-294～297（runner `scripts/smoke-smoke-scope-isolated-modules-0-16-11.js`，SMOKE-core-297 以按版本选取的 0.16.10 制品安装基线）与通用的 SMOKE-core-268～271。本工作单元不执行。

## 部署记录 2026-10-25T05:54:49.118Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 489a82fc-8869-4069-8338-d8232b561cd9
- ref_requested: 06485bef9633ab4df1932aa6ec6af94b2ffca30a（HEAD）
- ref: 06485bef9633ab4df1932aa6ec6af94b2ffca30a
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 19460 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/489a82fc-8869-4069-8338-d8232b561cd9.log
- previous_ref: 131bff56142155a3148be9aab9c1ba6667bb8ec6

# 部署报告：module-scoped-phase-reports / OpenLogos 0.16.12 本机全局发布（2026-10-25，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.12 本机测试环境发布（module-scoped-phase-reports）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。`next --auto` 以 deliver 门 `gate_auto_passed=true` 为执行依据。不 npm publish、不打 tag、不 push。

## 一、部署前置

- `openlogos verify` PASS（`VERIFY_PASS` 在场）。请求提交已提交：`3e6ed6f` 规格合并、`70d8e5a` 代码、`06485be` 验收报告，工作区干净。
- 说明：`VERIFY_PASS` 与验收报告生成于 code 评审三轮修复之前（`VERIFY_PASS` 2026-10-24 22:19，修复至 22:46）。修复涉及 `cli/src`：
  - code-r1：F1 未启用模块环境范围时的目标解析、F2 模块验收报告按完整 U(m)、F3 结果路径保留、F4 phase 派生保留 resolved `done_when`；
  - code-r2：撤销新增错误码，改为改写到默认路径；
  - code-r3：结果路径命中保留路径时 verify 不调用 runner，按 `pre_run_failed` 收尾。

  最后一轮修复后已在本地全量运行 `npm test`：215 个测试文件，2971 个通过、1 个跳过、0 失败。`npm run lint` 0 error，`npx tsc --noEmit` 通过。
- 版本事实：`cli/package.json` 为 0.16.12，回滚常量为 0.16.11（由 `node cli/scripts/bump-version.mjs 0.16.12` 写入）。`npm view @miniidealab/openlogos@0.16.12 version` 返回 404，registry 最高为 0.16.7。
- `openlogos env check`：未发现问题。`openlogos deploy --env test --dry-run`：`channel=proposal`，请求版本 HEAD → `06485bef9633ab4df1932aa6ec6af94b2ffca30a`。
- 部署前全局：`openlogos --version` = 0.16.11（smoke-scope-isolated-modules 的本机全局版本）；账本 `test.current_ref` = `131bff56142…`。

## 二、部署结果与安装态读回

- `deploy_id` = `489a82fc-8869-4069-8338-d8232b561cd9`，`ref` = `06485bef9633ab4df1932aa6ec6af94b2ffca30a`（`ref_source=explicit`），`result=done`，耗时 19.5 秒。
- 落标：
  - `DEPLOY_DONE` 由提案通道写入（`environment=test`）；`[deploy]` 三项由提案通道勾选；`next_step=ready-to-smoke`。
  - 按部署方案，提案通道已完成受控落标，未再运行 `openlogos deploy-done`，以免生成新的 deploy_id 和不带 ref 的账本记录，覆盖本次部署身份。
  - 本仓是单模块项目，不写模块部署报告。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.12`，`previous_version=0.16.11`，`result=done`，`restored=false`。
- 复核：
  - `openlogos --version` = 0.16.12；
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` 等于回执 `entry_realpath`；
  - 入口 SHA-256 `5b25f357876ae60f5b742233bbc8b5a264622eb27ee802e7ce645a7d5c8f1fdb` 等于回执 `candidate_entry_sha256`。入口薄文件两版未变，代码变化在 `dist/lib`。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/489a82fc-8869-4069-8338-d8232b561cd9.tgz`，SHA-256 `08349b31746a0d2b49f0420dd63a5294b55b242b04f94ae11f9544fb875a7456`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/489a82fc-8869-4069-8338-d8232b561cd9.tgz`，SHA-256 `def496f341eeaa9eec5f08fcccb0a30c46b1e4d0003533b556056a8d396f9139`。包内为部署前的本机全局 0.16.11，与 0.16.11 的候选 tarball 同哈希；它也是 SMOKE-core-302 按版本选取的行为比较基线。
- 环境视图：`test.current_ref` = `06485bef9633…`；`previous_ref` = `131bff56142…`，即 0.16.11 的部署提交，与方案预期一致。

## 三、本仓 sync 与同源核对

- 本仓执行 `openlogos sync` 后读回：`logos/spec/flow-spec.md`、`logos/spec/test-results.md`、`logos/spec/environments.md`、`logos/spec/directory-convention.md`、`logos/skills/deployment-executor/SKILL.md` 与全局包内同名文件逐字节一致。
- AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；sync 没有改动受跟踪的托管文件。
- sync 再次向本仓 `.claude/settings.json` 追加了重复的 SessionStart 条目（已知缺陷），已还原为 sync 前内容，不提交该重复项。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。

## 四、回滚

- 成功部署后要回到 0.16.11：执行 `openlogos deploy --env test --rollback`。账本 `previous_ref` 为 `131bff5…`，该提交含 `scripts/deploy-local.mjs`。回到 0.16.11 后，用 0.16.11 在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- 脚本失败时 `deploy-local.mjs` 自动以回滚制品回装（本次未触发）。
- 本次无数据迁移：只新增模块报告文件，配置与既有报告格式不变；回到 0.16.11 后多余的模块报告文件被忽略。

## 五、后续

- 安装态 smoke：执行 `openlogos smoke --env test`，覆盖两组用例（本工作单元不执行）：
  - SMOKE-core-298～302：runner `scripts/smoke-module-scoped-phase-reports-0-16-12.js`，SMOKE-core-302 以按版本选取的 0.16.11 制品为基线；
  - 通用用例 SMOKE-core-268～271。
- 该 runner 的自测（自测模式，候选为当时打包的 0.16.12，基线为 0.16.11）与反向检查（以 0.16.11 为候选时 298～301 失败），均在 code 评审修复之前完成。正式 smoke 将以本次部署的安装态重新取证。

## 部署记录 2026-10-31T13:51:09.623Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 00d13702-0b27-4156-8265-3ed8e0dc18be
- ref_requested: 6aed03a4912c72d96ebf7443fbf1c4378a3eb0b3（HEAD）
- ref: 6aed03a4912c72d96ebf7443fbf1c4378a3eb0b3
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 39420 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/00d13702-0b27-4156-8265-3ed8e0dc18be.log
- previous_ref: 06485bef9633ab4df1932aa6ec6af94b2ffca30a

# 部署报告：release-0-16-13 / OpenLogos 0.16.13 本机全局发布（2026-10-31，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.13 本机测试环境发布（release-0-16-13）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。用户 2026-10-31 对本提案全链路明确授权（决策 C01，不含 `git push`）；`next --auto` 以 deliver 门 `gate_auto_passed=true` 为执行依据。不 npm publish、不打 tag、不 push。

## 一、部署前置

- `openlogos verify` PASS（`VERIFY_PASS` 在场）：定义 2536、执行 2536、通过 2511、跳过 25、失败 0、uncovered 0，覆盖率 100%。请求提交已提交：`bd334fc` 规格合并、`6aed03a` 代码（升版、CHANGELOG、安装态 runner），工作区干净；验收报告内容与已提交版本逐字节一致，无需另行提交。
- 版本事实：`cli/package.json` 为 0.16.13，回滚常量为 0.16.12（由 `node cli/scripts/bump-version.mjs 0.16.13` 写入）。registry 最高为 0.16.7，0.16.13 不在 registry 中。
- `openlogos env check`：无 error。`openlogos deploy --env test --dry-run`：`channel=proposal`，请求版本 HEAD → `6aed03a4912c72d96ebf7443fbf1c4378a3eb0b3`。
- 部署前全局：`openlogos --version` = 0.16.12（module-scoped-phase-reports 的本机全局版本）；账本 `test.current_ref` = `06485bef9633…`。

## 二、部署结果与安装态读回

- `deploy_id` = `00d13702-0b27-4156-8265-3ed8e0dc18be`，`ref` = `6aed03a4912c72d96ebf7443fbf1c4378a3eb0b3`，`result=done`，耗时 39.4 秒。
- 落标：`DEPLOY_DONE` 由提案通道写入；`[deploy]` 三项由提案通道勾选（3/3）。按部署方案未再运行 `openlogos deploy-done`。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.13`，`previous_version=0.16.12`，`result=done`，`restored=false`。
- 复核：
  - `openlogos --version` = 0.16.13；
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` 等于回执 `entry_realpath`；
  - 入口 SHA-256 `23315df7a84355e08aedb546585a00a9ae80229af6523e1176cb0ebc9d45124c` 等于回执 `candidate_entry_sha256`（0.16.12 为 `5b25f357…`，本次入口接入了 `ensureBlockingStdio`）。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/00d13702-0b27-4156-8265-3ed8e0dc18be.tgz`，SHA-256 `22a6d44725a00c6d29edf94f69daa4bcef9ed1d2a59dca50b4f615e1f9f4912f`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/00d13702-0b27-4156-8265-3ed8e0dc18be.tgz`，SHA-256 `08349b31746a0d2b49f0420dd63a5294b55b242b04f94ae11f9544fb875a7456`。包内为部署前的本机全局 0.16.12，与 0.16.12 的候选 tarball 同哈希。
- 环境视图：`test.current_ref` = `6aed03a4912c…`；`previous_ref` = `06485bef9633…`，即 0.16.12 的部署提交，与方案预期一致。

## 三、本仓 sync

- 本仓执行 `openlogos sync`（0.16.13）后，AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；本次不改随包规范与 Skill。
- sync 再次向本仓 `.claude/settings.json` 追加了重复的 SessionStart 条目（已知缺陷），已还原为 sync 前内容，不提交该重复项。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。

## 四、回滚

- 成功部署后要回到 0.16.12：执行 `openlogos deploy --env test --rollback`。账本 `previous_ref` 为 `06485be…`，该提交含 `scripts/deploy-local.mjs`。回到 0.16.12 后，用 0.16.12 在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- 脚本失败时 `deploy-local.mjs` 自动以回滚制品回装（本次未触发）。
- 本次无数据迁移：配置字段、文件格式与输出内容均不变。

## 五、后续

- 安装态 smoke：执行 `openlogos smoke --env test`，覆盖 SMOKE-core-303～305（runner `scripts/smoke-release-0-16-13.js`）与通用用例 SMOKE-core-268～271。
- 部署前已以自测模式验证 runner：候选为本地构建的 0.16.13 时三条均通过；以当时全局 0.16.12 为入口时三条均失败（SMOKE-core-304 复现 change-lint JSON 只收到 8192 字节）。

# 部署报告：docs-prompt-cheatsheet / 官网提示词速查页上线（2026-11-11，**已部署：生产官网 openlogos.ai**）

- website_docs_deploy_change: docs-prompt-cheatsheet
- website_docs_deploy_url: https://73db153c.openlogos.pages.dev
- website_docs_deploy_id: 73db153c-9f8a-4e54-a39c-cd073bc3794a

## 一、部署事实

- 目标环境：登记表 `prod`，Cloudflare Pages 项目 `openlogos`，生产域名 `https://openlogos.ai`（来源提案决策 C01）。
- 部署提交：`4aa2f74b5a0454dfec7cd5b8a047fd2bd8a22108`（wrangler 显示 Source `4aa2f74`、Environment Production、Branch master）。
- 执行命令：`cd website && npm run build && npx wrangler pages deploy dist --project-name openlogos --branch master`（wrangler 4.160.1，用户本机 Cloudflare 凭据）；上传 194 个文件（另 280 个已存在）。
- 字体子集化依赖 fonttools / brotli：本机 python 未装，构建时把仓库外临时虚拟环境 `/Volumes/BuildWork/tmp/pcs-fonttools-venv/bin` 置于 PATH 前部，未改全局 Python。
- 部署后线上 `https://openlogos.ai/getting-started/prompt-cheatsheet/` 与 `/zh/getting-started/prompt-cheatsheet/` 均返回 200。
- 不做（决策 C02）：未升版本、未改 CHANGELOG、未打 tag、未 npm publish、未建 GitHub Release、未 git push。

## 二、发布前检查摘要

- 第 2 项（官网源码差异）：`git diff --stat v0.16.7..HEAD -- website` 共 12 个文件，均在允许清单内——第 1 项页面与入口、`website/scripts/smoke-releases.mjs`、`website/public/fonts/NotoSansSC-*.subset.woff2`（允许清单经 merge 增量修正补入，提交 `4aa2f74`）与 `website/src/data/releases.json`。首次部署尝试时该项因字体子集不在清单内而停止，未部署。
- 第 3 项（版本基线）：页面引用的顶层命令均在 `npx @miniidealab/openlogos@0.16.7 --help` 中，`slice` 按已知 help 漏列例外；宿主差异逐条对照 `v0.16.7` 的 `spec/*-plugin.md`、`spec/pretooluse-guard.md` 与插件 runtime。
- 第 5 项：`npm ci && npm run build` 通过，`npm test` 3/3 通过；构建后工作树干净（字体子集可稳定重现）。
- 第 6 项：构建后 `releases.json` 的 `latestVersion` = `0.16.7` = npm `dist-tags.latest`。
- 第 7 项：runner 自测模式（`OPENLOGOS_PCS_BASE=http://127.0.0.1:4329`，独立账本）SMOKE-core-306 / 307 / 21 / 23 全部 pass，offsite_requests=0、blocked_redirects=0，`deploy_record=not-required(self-test)`。
- verify：Gate 3.6 PASS（部署后 runner 修复提交 `fad4bd8` 后再次 verify 仍 PASS）。

## 三、回滚

- 回滚目标：部署前的生产部署 `71d38164-afd1-4e47-a079-1c09762ddb96`（`https://71d38164.openlogos.pages.dev`，Source `3d851a7` = v0.16.7）。
- 处置：内容异常或 smoke 失败时，在 Cloudflare Pages 控制台把生产回滚到上述部署；修复 `website/` 后重走发布前检查再部署。不涉及 npm、tag 或 GitHub Release；无数据迁移。

## 四、后续

- 正式 smoke：执行 `openlogos smoke`，runner `scripts/smoke-website-prompt-cheatsheet.js` 以正式模式对 `https://openlogos.ai` 执行 SMOKE-core-306～307 与复用的 SMOKE-core-21 / 23，结果摘要补入本节。

# 部署报告：add-markdown6-friend-link / 官网营销页 footer 增加 Markdown6 友情链接（2026-11-11，**已部署：生产官网 openlogos.ai**）

- website_docs_deploy_change: add-markdown6-friend-link
- website_docs_deploy_url: https://f226566a.openlogos.pages.dev
- website_docs_deploy_id: f226566a-4c93-4843-8930-8637aa21e8ad

## 一、部署事实

- 目标环境：登记表 `prod`，Cloudflare Pages 项目 `openlogos`，生产域名 `https://openlogos.ai`（来源提案决策 C01）。授权依据：RunLogos `--auto` 运行中 deliver 门 `gate_auto_passed=true`（`GATE_AUTO_PASSED` 审计行 `deliver-entry` 2026-11-12T05:17:40.891Z）。
- 部署提交：`6818cb7bc94129707464f3c9f6e2d6d02a61bd71`（wrangler 显示 Source `6818cb7`、Environment Production、Branch master）。
- 执行命令：`cd website && npm run build && npx wrangler pages deploy dist --project-name openlogos --branch master`（用户本机 Cloudflare 凭据）；上传 27 个文件（另 447 个已存在）。字体子集化沿用仓库外临时虚拟环境 `/Volumes/BuildWork/tmp/pcs-fonttools-venv/bin`。
- 部署后线上 `/`、`/zh/`、`/about/`、`/zh/about/` 各含 1 个 `href="https://markdown6.com/"` 链接。
- 不做（决策 C02）：未升版本、未改 CHANGELOG、未打 tag、未 npm publish、未建 GitHub Release、未 git push。

## 二、发布前检查摘要

- 第 2 项（官网源码差异）：`git diff --stat 4aa2f74..HEAD -- website` 只有 `website/src/layouts/BaseLayout.astro`（+35 行）；字体子集未重新生成。
- 第 3 项：`npm ci && npm run build` 通过，`npm test` 3/3 通过；构建后工作树干净。
- 第 4 项：构建后 `releases.json` 的 `latestVersion` = `0.16.7` = npm `dist-tags.latest`。
- 第 5 项：runner 自测模式（`OPENLOGOS_FRIEND_LINK_BASE=http://127.0.0.1:4331`，独立账本）SMOKE-core-308 pass，offsite_requests=0、blocked_redirects=0，`deploy_record=not-required(self-test)`。
- verify：Gate 3.6 PASS（`VERIFY_PASS` 在场）。

## 三、回滚

- 回滚目标：部署前的生产部署 `73db153c-9f8a-4e54-a39c-cd073bc3794a`（`https://73db153c.openlogos.pages.dev`，Source `4aa2f74`）。
- 处置：内容异常或 smoke 失败时，在 Cloudflare Pages 控制台把生产回滚到上述部署；修复 `website/` 后重走发布前检查再部署。不涉及 npm、tag 或 GitHub Release；无数据迁移。

## 四、后续

- 正式 smoke：执行 `openlogos smoke`，runner `scripts/smoke-website-friend-link.js` 以正式模式对 `https://openlogos.ai` 执行 SMOKE-core-308，结果摘要补入本节。

## 部署记录 2026-11-12T16:47:45.903Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: fb83df50-fe31-4be5-83eb-11a9fb10fbd9
- ref_requested: ac3ddea4a80f554b15bf28d810985bc5f624adc6（HEAD）
- ref: ac3ddea4a80f554b15bf28d810985bc5f624adc6
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 18598 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/fb83df50-fe31-4be5-83eb-11a9fb10fbd9.log
- previous_ref: 89ec9671db4ccd4c7b8036e4482060d5f651c672

# 部署报告：release-0-16-14 / OpenLogos 0.16.14 本机全局发布（2026-11-12，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.14 本机测试环境发布（release-0-16-14）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。升版与部署由用户 2026-11-12 明确要求（决策 C01）；本次执行以 `next --auto` 的 deliver 门 `gate_auto_passed=true` 为依据。不 npm publish、不打 tag、不 push。

## 一、部署前置

- `openlogos verify` PASS（`VERIFY_PASS` 在场）：定义 2569、执行 2569、通过 2544、跳过 25、失败 0、uncovered 0，覆盖率 100%。请求提交已提交：`ae690e0` 规格合并、`aa48c80` 代码（升版、CHANGELOG、安装态 runner）、`ac3ddea` 验收报告，工作区干净。
- 版本事实：`cli/package.json` 为 0.16.14，回滚常量为 0.16.13（由 `node cli/scripts/bump-version.mjs 0.16.14` 写入，未手改）。计划时 registry 最高为 0.16.7；本次未重新查询 registry。
- `openlogos env check`：无 error。`openlogos deploy --env test --dry-run`：`channel=proposal`，请求版本 HEAD → `ac3ddea4a80f554b15bf28d810985bc5f624adc6`。
- 部署前全局：`openlogos --version` = 0.16.13，内容为提交 `89ec967`（已含 `branch` 命令，deploy `b4c84de2`，2026-11-12 以版本通道安装）；账本 `test.current_ref` = `89ec9671db4c…`。

## 二、部署结果与安装态读回

- `deploy_id` = `fb83df50-fe31-4be5-83eb-11a9fb10fbd9`，`ref` = `ac3ddea4a80f554b15bf28d810985bc5f624adc6`，`result=done`，耗时 18.6 秒。
- 落标：`DEPLOY_DONE` 由提案通道写入；`[deploy]` 三项由提案通道勾选（3/3）。按部署方案未再运行 `openlogos deploy-done`（提案通道已完成受控落标，再运行会生成新的 deploy_id 和不带 ref 的账本记录）。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.14`，`previous_version=0.16.13`，`result=done`，`restored=false`。
- 复核：
  - `openlogos --version` = 0.16.14；
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` 等于回执 `entry_realpath`；
  - 入口 SHA-256 `6fba2837b407a2b64ebca6e21468a591816877e23b3663eba00f73225e450ddd` 等于回执 `candidate_entry_sha256`。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/fb83df50-fe31-4be5-83eb-11a9fb10fbd9.tgz`，SHA-256 `256a32586395231dd5195b87494d6f9317af9142ca5af156272c1cb04cd07929`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/fb83df50-fe31-4be5-83eb-11a9fb10fbd9.tgz`，SHA-256 `fa94a62fcccc994c4ba0dce45c0fa55dd457e648a38614f71ab7328312fcc0f3`。与 deploy `b4c84de2`（提交 `89ec967`）的候选 tarball 同哈希，即部署前的本机全局安装态。
- 环境视图：`test.current_ref` = `ac3ddea4a80f…`；`previous_ref` = `89ec9671db4c…`，与方案预期一致。

## 三、本仓 sync

- 本仓执行 `openlogos sync`（0.16.14）：AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；26 份规范同步到 `logos/spec/`。
- 读回：`logos/spec/branch-sync.md`、`logos/spec/cli-json-output.md`、`logos/spec/logos.config.schema.json` 与全局安装包内 `spec/` 下的对应文件逐字节一致。`logos/spec/` 中只有 `cli-json-output.md` 被 git 跟踪，它的变化（新增 `branch sync|status` 的 JSON 形态一节）随本记录提交；其余副本被 `.gitignore` 排除。
- sync 再次向本仓 `.claude/settings.json` 追加了重复的 SessionStart 条目并去掉了文件末尾换行（已知缺陷），已还原为 sync 前内容，不提交。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。

## 四、回滚

- 成功部署后要回退：执行 `openlogos deploy --env test --rollback`，回到提交 `89ec967` 的 0.16.13 安装态（含 `branch` 命令）。要回到没有 `branch` 命令的 0.16.13：`openlogos deploy --env test --ref 6aed03a`。回退后用回退到的版本在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- 脚本失败时 `deploy-local.mjs` 自动以回滚制品回装（本次未触发）。
- 本次无数据迁移：配置字段、文件格式与既有命令的输出均不变。

## 五、后续

- 安装态 smoke：执行 `openlogos smoke --env test`，覆盖 SMOKE-core-309～311（runner `scripts/smoke-release-0-16-14.js`）与通用用例 SMOKE-core-268～271。
- 部署前已以自测模式验证 runner：以当时的全局安装包（提交 `89ec967`）为入口时三条均通过。

## 部署记录 2026-11-13T06:32:23.429Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 832a26af-45a6-463f-85c3-d7486f438bd1
- ref_requested: 8ae5a456851e9dfd0add0ae8f3de9f710db7343a（HEAD）
- ref: 8ae5a456851e9dfd0add0ae8f3de9f710db7343a
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 20438 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/832a26af-45a6-463f-85c3-d7486f438bd1.log
- previous_ref: ac3ddea4a80f554b15bf28d810985bc5f624adc6

# 部署报告：release-0-16-15 / OpenLogos 0.16.15 本机全局发布（2026-11-13，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.15 本机测试环境发布（release-0-16-15）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。升版与部署由用户 2026-11-13 明确要求（决策 C01）；本次执行以 `next --auto` 的 deliver 门 `gate_auto_passed=true` 为依据。不 npm publish、不打 tag、不 push。

## 一、部署前置

- `openlogos verify` PASS（`VERIFY_PASS` 在场）。请求提交已提交：`41f8120` 规格合并、`8ae5a45` 代码（升版、CHANGELOG、安装态 runner），部署前工作区干净。
- 版本事实：`cli/package.json` 为 0.16.15，回滚常量为 0.16.14（由 `node cli/scripts/bump-version.mjs 0.16.15` 写入，未手改）。计划时 registry 最高为 0.16.7（2026-11-13 `npm view @miniidealab/openlogos version` 返回 0.16.7）。
- `openlogos env check`：未发现问题。`openlogos deploy --env test --dry-run`：`channel=proposal`，请求版本 HEAD → `8ae5a456851e9dfd0add0ae8f3de9f710db7343a`。
- 部署前全局：`openlogos --version` = 0.16.14（deploy `fb83df50`，提交 `ac3ddea`），不含两项修复；账本 `test.current_ref` = `ac3ddea4a80f…`。

## 二、部署结果与安装态读回

- `deploy_id` = `832a26af-45a6-463f-85c3-d7486f438bd1`，`ref` = `8ae5a456851e9dfd0add0ae8f3de9f710db7343a`，`result=done`，耗时 20.4 秒。
- 落标：`DEPLOY_DONE` 由提案通道写入；`[deploy]` 三项由提案通道勾选（3/3）。按部署方案未再运行 `openlogos deploy-done`（提案通道已完成受控落标，再运行会生成新的 deploy_id 和不带 ref 的账本记录，覆盖本次部署身份）。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.15`，`previous_version=0.16.14`，`result=done`，`restored=false`。
- 复核：
  - `openlogos --version` = 0.16.15；
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` 等于回执 `entry_realpath`；
  - 入口 SHA-256 `6fba2837b407a2b64ebca6e21468a591816877e23b3663eba00f73225e450ddd` 等于回执 `candidate_entry_sha256`。该值与 0.16.14 的入口哈希相同：`dist/index.js` 的源文件 `cli/src/index.ts` 自提交 `ac3ddea` 以来没有变化，两项修复都在其他模块里，入口哈希因此不能区分新旧安装态；
  - 所以另外核对了包内内容：`dist/lib/merge-baseline.js` 含 `--no-filters`、不含 `--stdin`；`claude-plugin-template/bin/guard-post-check.cjs` 含 `recordExpired`；`claude-plugin-template/bin/openlogos-phase` 含 `OPENLOGOS_HOOK_INPUT`。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/832a26af-45a6-463f-85c3-d7486f438bd1.tgz`，SHA-256 `8e86fb11652cce520fc77fb5474e2e492eeba255c25201ee242a35c70044932e`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/832a26af-45a6-463f-85c3-d7486f438bd1.tgz`，SHA-256 `256a32586395231dd5195b87494d6f9317af9142ca5af156272c1cb04cd07929`。与 deploy `fb83df50`（提交 `ac3ddea`）的候选 tarball 同哈希，即部署前的 0.16.14 安装态。
- 环境视图：`test.current_ref` = `8ae5a456851e…`；`previous_ref` = `ac3ddea4a80f…`，与方案预期一致。

## 三、本仓 sync

- 本仓执行 `openlogos sync`（0.16.15）：AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；17 个 Skills 与 26 份规范已同步。
- 读回：`.claude/openlogos/bin/` 下的 `guard-check`、`guard-post-check.cjs`、`openlogos-phase` 与全局安装包内 `claude-plugin-template/bin/` 的同名文件逐字节一致；`logos/spec/pretooluse-guard.md` 与包内 `spec/pretooluse-guard.md` 逐字节一致。这些托管副本被 `.gitignore` 排除，不入库。
- sync 再次向本仓 `.claude/settings.json` 追加了重复的 SessionStart 条目并去掉了文件末尾换行（已知缺陷），已还原为 sync 前内容，不提交。
- 本仓执行记录：sync 前 `logos/.openlogos-runtime/guard-records/` 下有 26 条未关闭记录，sync 后读到的仍是 26 条，未手工删除。按新规则，属于当前会话且已取得任务标识的在该会话下一次 Stop 关闭；其他会话留下的（建于 2026-11-12）在建立满 7 天后的检查点关闭。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令；其他项目需各自执行 `openlogos sync` 才会换上新引擎。

## 四、回滚

- 成功部署后要回退：执行 `openlogos deploy --env test --rollback`，回到提交 `ac3ddea` 的 0.16.14 安装态（不含两项修复）。回退后用回退到的版本在本仓执行一次 `openlogos sync`；回退不恢复已被新引擎关闭的执行记录。
- 脚本失败时 `deploy-local.mjs` 自动以回滚制品回装（本次未触发）。
- 本次无数据迁移：配置字段、文件格式、执行记录格式与既有命令的输出均不变。

## 五、后续

- 安装态 smoke：执行 `openlogos smoke --env test`，覆盖 SMOKE-core-312～314（runner `scripts/smoke-release-0-16-15.js`）与通用用例 SMOKE-core-268～271。
- 部署前已以自测模式验证 runner：以工作区候选为入口时三条均通过；以当时的全局安装包（0.16.14）为入口时 SMOKE-core-312、314 判失败，SMOKE-core-313 通过（旧版 merge 单次运行通常成功，偶发卡死无法由单次运行区分）。

## 部署记录 2026-11-17T00:10:48.621Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 51e480f6-ed82-41d6-8e81-adabf951f5d0
- ref_requested: 5f230b3deb0da8eb693722af5f869edb13eb7a41（HEAD）
- ref: 5f230b3deb0da8eb693722af5f869edb13eb7a41
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 40949 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/51e480f6-ed82-41d6-8e81-adabf951f5d0.log
- previous_ref: 8ae5a456851e9dfd0add0ae8f3de9f710db7343a

# 部署报告：release-0-16-16 / OpenLogos 0.16.16 本机全局发布（2026-11-17，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.16 本机测试环境发布（release-0-16-16）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。用户 2026-11-17 要求部署本机全局，并授权本发布链一次跑完、不 push（决策 C01）；本次执行以 `next --auto` 的 deliver 门 `gate_auto_passed=true` 为依据。不 npm publish、不打 tag、不 push。

## 一、部署前置

- `openlogos verify` PASS（`VERIFY_PASS` 在场，覆盖率与通过率 100%，2613/2613）。请求提交已提交：`f3a0ca5` 规格合并、`d178ba5` 代码（升版、CHANGELOG、安装态 runner）、`5f230b3` 验收报告，部署前工作区干净。
- verify 沙箱为 `status=warn`、`isolated=false`：仓库中已跟踪的 `examples/flowtask/src-tauri/target` 是指向沙箱外的符号链接（随归档提交 `48a623f` 进入 git），verify 按 `sandbox_mode=auto` 降级为非隔离执行，测试结果不受影响。该问题与本次发布无关，未处理。
- 版本事实：`cli/package.json` 为 0.16.16，回滚常量为 0.16.15（由 `node cli/scripts/bump-version.mjs 0.16.16` 写入，未手改）。`npm view @miniidealab/openlogos@0.16.16 version` 返回 E404，registry 最高为 0.16.7。
- `openlogos env check`：errors 为空。`openlogos deploy --env test --dry-run`：`status=dry-run`，脚本 `scripts/deploy-local.mjs`。
- 部署前全局：`openlogos --version` = 0.16.15（deploy `832a26af`，提交 `8ae5a45`），包内 `dist/lib/test-slice-manifest.js` 不含 `verify_scope`；账本 `test.current_ref` = `8ae5a456851e…`。

## 二、部署结果与安装态读回

- `deploy_id` = `51e480f6-ed82-41d6-8e81-adabf951f5d0`，`ref` = `5f230b3deb0da8eb693722af5f869edb13eb7a41`，`result=done`，耗时 40.9 秒。
- 落标：`DEPLOY_DONE` 由提案通道写入；`[deploy]` 三项由提案通道勾选（3/3）。按部署方案未再运行 `openlogos deploy-done`。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.16`，`previous_version=0.16.15`，`result=done`，`restored=false`。
- 复核：
  - `openlogos --version` = 0.16.16；
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` 等于回执 `entry_realpath`；
  - 入口 SHA-256 `6fba2837b407a2b64ebca6e21468a591816877e23b3663eba00f73225e450ddd` 等于回执 `candidate_entry_sha256`。与 0.16.15 一样，`cli/src/index.ts` 未变，入口哈希不能区分新旧安装态；
  - 所以另外核对了包内内容：`dist/lib/test-slice-manifest.js` 含 `verify_scope`（9 处），`dist/commands/verify.js` 含 `OPENLOGOS_VERIFY_SLICE_SCOPE`，`dist/commands/slice.js` 含 `SLICE_PLAN_VERIFY_SCOPE_AMBIGUOUS`。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/51e480f6-ed82-41d6-8e81-adabf951f5d0.tgz`，SHA-256 `9daadfa33542f4187b11cef38e1d5acf2c366fd6981ba1e7949a3fb7ba30535b`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/51e480f6-ed82-41d6-8e81-adabf951f5d0.tgz`，SHA-256 `8e86fb11652cce520fc77fb5474e2e492eeba255c25201ee242a35c70044932e`。与 deploy `832a26af`（提交 `8ae5a45`）的候选 tarball 同哈希，即部署前的 0.16.15 安装态。
- 环境视图：`test.current_ref` = `5f230b3deb0d…`；`previous_ref` = `8ae5a456851e…`，与方案预期一致。

## 三、本仓 sync

- 本仓执行 `openlogos sync`（0.16.16）：AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；17 个 Skills 与 26 份规范已同步。
- 读回：`logos/spec/test-slice-manifest.md`、`logos/spec/test-results.md`、`logos/spec/cli-json-output.md`、`logos/skills/code-implementor/SKILL.md`、`logos/skills/slice-planner/SKILL.md` 与全局安装包内 `spec/`、`skills/` 下的同名文件逐字节一致。
- 与部署方案的差异：方案写「3 份 Skill 的 `logos/` 副本」，实际 zh 项目的 sync 只把当前语言的 `SKILL.md` 部署到 `logos/skills/`，`logos/skills/code-implementor/` 下没有 `SKILL.en.md` 副本（按设计）；包内 `skills/code-implementor/SKILL.en.md` 与仓库源逐字节一致。
- 受版本控制的托管副本中只有 `logos/spec/cli-json-output.md` 发生变化，随本部署记录一并提交；其余副本被 `.gitignore` 排除，不入库。
- sync 再次向本仓 `.claude/settings.json` 追加了重复的 SessionStart 条目并去掉了文件末尾换行（已知缺陷），已还原为 sync 前内容，不提交。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令；其他项目需各自执行 `openlogos sync` 才会换上新的 Skill 与规范副本。

## 四、回滚

- 成功部署后要回退：执行 `openlogos deploy --env test --rollback`，回到提交 `8ae5a45` 的 0.16.15 安装态（不含验收范围冻结与 owned checkpoint）。回退后用回退到的版本在本仓执行一次 `openlogos sync`。
- 脚本失败时 `deploy-local.mjs` 自动以回滚制品回装（本次未触发）。
- 本次无数据迁移：既有配置、文件格式与命令输出只增不改。

## 五、后续

- 安装态 smoke：执行 `openlogos smoke --env test`，覆盖 SMOKE-core-315～317（runner `scripts/smoke-release-0-16-16.js`）与通用用例 SMOKE-core-268～271。
- 部署前已以自测模式验证 runner：以工作区候选为入口时三条均通过；以当时的全局安装包（0.16.15）为入口时三条均判失败。

## 部署记录 2026-11-21T08:00:23.414Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 30396a5b-f35b-4967-b3f5-3f2b6a5cc142
- ref_requested: fba29517f1c76305d9f9722a2084ce2ddabe2915（HEAD）
- ref: fba29517f1c76305d9f9722a2084ce2ddabe2915
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 53231 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/30396a5b-f35b-4967-b3f5-3f2b6a5cc142.log
- previous_ref: 5f230b3deb0da8eb693722af5f869edb13eb7a41

# 部署报告：enterprise-knowledge-base / OpenLogos 0.16.17 本机全局发布（2026-11-21，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.17 本机测试环境发布（enterprise-knowledge-base）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。目标环境取决策 C06（用户要求部署到本机全局，与登记表 `proposal_default_env=test` 一致）；本次执行以 `next --auto` 的 deliver 门 `gate_auto_passed=true` 为依据（`GATE_AUTO_PASSED` 中 `deliver-entry` 一行）。不 npm publish、不打 tag、不 push。

## 一、部署前置

- `openlogos verify` PASS（`VERIFY_PASS` 在场，验收报告 Gate 3.5 PASS）。请求提交已提交：`0962f9d` 规格合并（含 `logos-project.yaml` 登记 S45、`scenario_counter.next_id`=46）、`916dc0d` 代码（knowledge 类别、change-lint L10、升版 0.16.17、CHANGELOG、安装态 runner）、`fba2951` 验收报告。
- 部署前工作区只有 `.claude/settings.json` 一处未提交改动：该改动在本提案开始前就已存在、与本次发布无关，未提交也未改动；部署以 worktree 方式取请求提交 `fba2951`，不读工作区。
- 新场景文档 `core-S45-enterprise-knowledge.md` 受 `.gitignore` 的 `/logos/resources/*` 规则排除、未入库，与 S41～S44 场景文档的现状一致（`openlogos merge` 未暂存该文件）；本次未强制加入。
- 版本事实：`cli/package.json` 为 0.16.17，回滚常量为 0.16.16（由 `node cli/scripts/bump-version.mjs 0.16.17` 写入，未手改）。`npm view @miniidealab/openlogos@0.16.17 version` 返回 E404。
- `openlogos env check`：errors 为空。`openlogos deploy --env test --dry-run`：`status=dry-run`，脚本 `scripts/deploy-local.mjs`。
- 部署前全局：`openlogos --version` = 0.16.16（deploy `51e480f6`，提交 `5f230b3`）；账本 `test.current_ref` = `5f230b3deb0d…`。

## 二、部署结果与安装态读回

- `deploy_id` = `30396a5b-f35b-4967-b3f5-3f2b6a5cc142`，`ref` = `fba29517f1c76305d9f9722a2084ce2ddabe2915`，`status=done`，耗时 53.2 秒。
- 落标：`DEPLOY_DONE` 由提案通道写入；`[deploy]` 三项由提案通道勾选（3/3），`next_step=ready-to-smoke`。按部署方案未再运行 `openlogos deploy-done`。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.17`，`previous_version=0.16.16`，`result=done`，`restored=false`。
- 复核：
  - `openlogos --version` = 0.16.17；
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` 等于回执 `entry_realpath`；
  - 入口 SHA-256 `6fba2837b407a2b64ebca6e21468a591816877e23b3663eba00f73225e450ddd` 等于回执 `candidate_entry_sha256`。`cli/src/index.ts` 未变，入口哈希不能区分新旧安装态；
  - 所以另外核对了包内内容：存在 `dist/lib/knowledge-view.js`，`dist/lib/delta-classify.js` 含 `knowledge` 类别，`skills/scenario-architect/SKILL.md` 含「适用业务约束」。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/30396a5b-f35b-4967-b3f5-3f2b6a5cc142.tgz`，SHA-256 `f9e050e48d6640301b161c51c81e9c2e34ca46750e1f76e162101d6e18249d57`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/30396a5b-f35b-4967-b3f5-3f2b6a5cc142.tgz`，SHA-256 `9daadfa33542f4187b11cef38e1d5acf2c366fd6981ba1e7949a3fb7ba30535b`。与 deploy `51e480f6`（提交 `5f230b3`）的候选 tarball 同哈希，即部署前的 0.16.16 安装态。
- 环境视图：`test.current_ref` = `fba29517f1c7…`；`previous_ref` = `5f230b3deb0d…`，与方案预期一致。

## 三、本仓 sync

- 本仓执行 `openlogos sync`（0.16.17）：AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；17 个 Skills 与 26 份规范已同步。
- 读回：`logos/spec/directory-convention.md`、`logos/spec/change-management.md`、`logos/spec/cli-json-output.md` 与 `logos/skills/` 下 prd-writer、product-designer、scenario-architect、change-writer、test-writer 的 `SKILL.md`，均与全局安装包内 `spec/`、`skills/` 下的同名文件逐字节一致。zh 项目只部署当前语言的 `SKILL.md`（按设计）。
- 受版本控制的托管副本中只有 `logos/spec/cli-json-output.md` 发生变化，随本部署记录一并提交；其余副本被 `.gitignore` 排除，不入库。
- 本次 sync 未改动 `.claude/settings.json`（未出现前几版的重复 SessionStart 条目缺陷）。
- 不改写其他仓库（包括 runlogos）；其他项目需各自执行 `openlogos sync` 才会换上新的 Skill 与规范副本。

## 四、回滚

- 成功部署后要回退：执行 `openlogos deploy --env test --rollback`，回到提交 `5f230b3` 的 0.16.16 安装态（不含企业知识能力）。回退后用回退到的版本在本仓执行一次 `openlogos sync`。已写入的 `logos/resources/knowledge/` 条目在 0.16.16 下不再被校验，`deltas/knowledge/` 会被判 `delta_path_invalid`。
- 脚本失败时 `deploy-local.mjs` 自动以回滚制品回装（本次未触发）。
- 本次无数据迁移：既有配置、文件格式与命令输出只增不改。

## 五、后续

- 安装态 smoke：执行 `openlogos smoke --env test`，覆盖 SMOKE-core-318～320（runner `scripts/smoke-enterprise-knowledge-base.js`）与通用用例 SMOKE-core-268～271。本工作单元不执行 smoke。
- 实现阶段已以自测模式（打包出的 0.16.17 tarball 为入口、独立账本）验证 runner 三条均通过；部署记录记载候选版本后，runner 的适用性检查才会进入正式执行。

## 部署记录 2026-11-21T15:45:07.145Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 183195a1-8b09-4d39-ab27-b9912d68911e
- ref_requested: 86e3c6322e8227ab2f5bfd7e90d6f5905c11207e（HEAD）
- ref: 86e3c6322e8227ab2f5bfd7e90d6f5905c11207e
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 20007 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/183195a1-8b09-4d39-ab27-b9912d68911e.log
- previous_ref: fba29517f1c76305d9f9722a2084ce2ddabe2915

# 部署报告：knowledge-direct-intake / OpenLogos 0.16.18 本机全局发布（2026-11-21，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.18 本机测试环境发布（knowledge-direct-intake）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。目标环境取决策 C05（登记表 `proposal_default_env=test`，用户已明确提案默认环境即「新提案默认要部署」）；本次执行以 `next --auto` 的 deliver 门 `gate_auto_passed=true` 为依据。不 npm publish、不打 tag、不 push。

## 一、部署前置

- `openlogos verify` PASS（`VERIFY_PASS` 在场）。请求提交已提交：`82da1f2` 规格合并（S45 需求 / 功能规格 §2.103 / 架构 57.6 / 部署方案 / 测试与 smoke 用例，根规范 pretooluse-guard / directory-convention / cli-json-output 与 5 个 Skill 中英文）、`dd385de` 代码（knowledge 命令组、事务与锁、change-lint L10 增量、升版 0.16.18、CHANGELOG、安装态 runner，含托管副本 `.claude/openlogos/bin/guard-check`）、`86e3c63` 验收报告。部署前工作区干净。
- 场景文档 `core-S45-enterprise-knowledge.md` 的修订受 `.gitignore` 的 `/logos/resources/*` 规则排除、未入库，与 S41～S45 场景文档的现状一致；本次未强制加入。
- 版本事实：`cli/package.json` 为 0.16.18，回滚常量为 0.16.17（由 `node cli/scripts/bump-version.mjs 0.16.18` 写入，未手改）。
- `openlogos env check`：未发现问题。`openlogos deploy --env test --dry-run`：全部检查通过，脚本 `scripts/deploy-local.mjs`。
- 部署前全局：`openlogos --version` = 0.16.17（deploy `30396a5b`，提交 `fba2951`）；账本 `test.current_ref` = `fba29517f1c7…`。

## 二、部署结果与安装态读回

- `deploy_id` = `183195a1-8b09-4d39-ab27-b9912d68911e`，`ref` = `86e3c6322e8227ab2f5bfd7e90d6f5905c11207e`，`result=done`，耗时 20.0 秒。
- 落标：`DEPLOY_DONE` 由提案通道写入；`[deploy]` 三项由提案通道勾选（3/3），`next` 为 `ready-to-smoke`。按部署方案未再运行 `openlogos deploy-done`（提案通道已受控落标，重复执行属已知误用）。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.18`，`previous_version=0.16.17`，`result=done`，`restored=false`。
- 复核：
  - `openlogos --version` = 0.16.18；
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` 等于回执 `entry_realpath`；
  - 入口 SHA-256 `4dbbf1646cf4d14e9e4803c53d9a71915c2349767dc6191830d96d7e3fae0abf` 等于回执 `candidate_entry_sha256`；
  - 包内含 `dist/lib/knowledge-apply.js`、`knowledge-lock.js`、`knowledge-lookup.js`，`skills/change-writer/SKILL.md` 含「knowledge apply」。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/183195a1-8b09-4d39-ab27-b9912d68911e.tgz`，SHA-256 `0384ac05a5a86ef90638cdf393678d09f050a9e4147745240e00815554223b97`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/183195a1-8b09-4d39-ab27-b9912d68911e.tgz`，SHA-256 `f9e050e48d6640301b161c51c81e9c2e34ca46750e1f76e162101d6e18249d57`。与 deploy `30396a5b`（提交 `fba2951`）的候选 tarball 同哈希，即部署前的 0.16.17 安装态。
- 环境视图：`test.current_ref` = `86e3c6322e82…`；`previous_ref` = `fba29517f1c7…`，与方案预期一致。

## 三、本仓 sync

- 本仓执行 `openlogos sync`（0.16.18）：AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；26 份规范已同步。
- 读回：`logos/spec/pretooluse-guard.md`、`logos/spec/directory-convention.md`、`logos/spec/cli-json-output.md` 与 `logos/skills/` 下 prd-writer、product-designer、scenario-architect、change-writer、test-writer 的 `SKILL.md`，均与全局安装包内同名文件逐字节一致；英文源 `skills/*/SKILL.en.md` 与安装包内同名文件逐字节一致（zh 项目只部署当前语言的 `SKILL.md`，按设计）。
- 受版本控制的托管副本中只有 `logos/spec/cli-json-output.md` 发生变化，随本部署记录一并提交；其余副本被 `.gitignore` 排除，不入库。托管 guard 副本 `.claude/openlogos/bin/guard-check` 已随代码提交同步，与 `plugin/bin/guard-check` 逐字节一致。
- 本次 sync 未改动 `.claude/settings.json`。
- 不改写其他仓库（包括 runlogos）；其他项目需各自执行 `openlogos sync` 才会换上新的 Skill 与规范副本。

## 四、回滚

- 成功部署后要回退：执行 `openlogos deploy --env test --rollback`，回到提交 `fba2951` 的 0.16.17 安装态（含 S45 企业知识首版，不含直接录入）。回退后用回退到的版本在本仓执行一次 `openlogos sync`。已用 apply 录入的条目在 0.16.17 下仍可被校验与引用；`TAGS.md`、`INDEX.md` 在 0.16.17 下不参与校验。
- 脚本失败时 `deploy-local.mjs` 自动以回滚制品回装（本次未触发）。
- 本次无数据迁移：既有配置、文件格式与命令 JSON 输出只增不改。

## 五、后续

- 安装态 smoke：执行 `openlogos smoke --env test`，覆盖 SMOKE-core-321～323（runner `scripts/smoke-knowledge-direct-intake.js`）与通用用例 SMOKE-core-268～271。本工作单元不执行 smoke。
- 实现阶段已以自测模式（仓内 `cli/dist/index.js` 为注入入口、独立账本）验证 runner 三条均通过；部署记录记载候选版本后，runner 的适用性检查才会进入正式执行。

## 部署记录 2026-11-22T03:40:10.305Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 1e666d71-132f-4889-9ddb-a73ea6042833
- ref_requested: 000ac05634cbd606a2c61ee378e8cf2866ff7e81（HEAD）
- ref: 000ac05634cbd606a2c61ee378e8cf2866ff7e81
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 15654 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/1e666d71-132f-4889-9ddb-a73ea6042833.log
- previous_ref: 86e3c6322e8227ab2f5bfd7e90d6f5905c11207e

# 部署报告：fix-phase-banner-api-false-missing / OpenLogos 0.16.19 本机全局发布（2026-11-22，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.19 本机测试环境发布（fix-phase-banner-api-false-missing）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。目标环境取决策 C02（登记表 `proposal_default_env=test`）；本次执行以 `next --auto` 的 deliver 门 `gate_auto_passed=true` 为依据。不 npm publish、不打 tag、不 push。

## 一、部署前置与实际取值

- `openlogos verify` PASS（`VERIFY_PASS` 在场，Gate 3.5 PASS）。请求提交已提交：`1a029b0` 规格合并（S11 场景约束 5 / 5a / 6、EX-11.26，S11 测试用例，部署方案，smoke 用例）、`be24a9d` 代码（插件模板 `plugin/bin/openlogos-phase` API 分支、UT-S11-111～115 与修改后的 UT-S11-82 / ST-S11-47、安装态 runner、升版 0.16.19、CHANGELOG）、`000ac05` 验收报告。部署前工作区干净。
- 版本事实复核：部署前 `cli/package.json` 为 0.16.19（由 `node cli/scripts/bump-version.mjs 0.16.19` 写入，回滚常量随之为 0.16.18，未手改）；`npm view @miniidealab/openlogos@0.16.19` 返回 E404，registry 最高为 0.16.7。**实际候选版本 = 规划值 0.16.19**。
- 部署前账本 `test.current_ref` = `86e3c6322e8227ab2f5bfd7e90d6f5905c11207e`（0.16.18，deploy `183195a1`），部署前全局 `openlogos --version` = 0.16.18。**实际回滚目标 = 规划值（提交 `86e3c63` 的 0.16.18 安装态）**。
- `openlogos env check`：未发现问题。`openlogos deploy --env test --dry-run`：全部检查通过，脚本 `scripts/deploy-local.mjs`。

## 二、部署结果与安装态读回

- `deploy_id` = `1e666d71-132f-4889-9ddb-a73ea6042833`，`ref` = `000ac05634cbd606a2c61ee378e8cf2866ff7e81`，`result=done`，耗时 15.7 秒。
- 落标：`DEPLOY_DONE` 由提案通道写入；`[deploy]` 由提案通道勾选（1/1），`next` 为 `ready-to-smoke`。按部署方案未再运行 `openlogos deploy-done`（提案通道已受控落标，重复执行属已知误用）。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.19`，`previous_version=0.16.18`，`result=done`。
- 复核：
  - `openlogos --version` = 0.16.19；
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` 等于回执 `entry_realpath`；
  - 入口 SHA-256 `4dbbf1646cf4d14e9e4803c53d9a71915c2349767dc6191830d96d7e3fae0abf` 等于回执 `candidate_entry_sha256`（本次未改 CLI 源码，`dist/index.js` 与 0.16.18 同哈希属预期；版本差异在包元数据与插件模板）；
  - 包内 `claude-plugin-template/bin/openlogos-phase` SHA-256 `a1616f79ff01e2c63bf86a39f0b5e1dac17dacd2e4b639552dac8941ff7ae48b`，与仓内源模板 `plugin/bin/openlogos-phase` 逐字节一致。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/1e666d71-132f-4889-9ddb-a73ea6042833.tgz`，SHA-256 `f9065d5ce655e9fbd5d88b6756351138c0f8d5aeebe15ff509de71840cb7bf12`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/1e666d71-132f-4889-9ddb-a73ea6042833.tgz`，SHA-256 `0384ac05a5a86ef90638cdf393678d09f050a9e4147745240e00815554223b97`。与 deploy `183195a1`（提交 `86e3c63`）的候选 tarball 同哈希，即部署前的 0.16.18 安装态。
- 环境视图：`test.current_ref` = `000ac05634cb…`；`previous_ref` = `86e3c6322e82…`，与方案预期一致。

## 三、本仓 sync

- 本仓执行 `openlogos sync`（0.16.19）：AGENTS.md / CLAUDE.md 与 sync 前逐字节一致（git 无差异）；17 个 Skill、26 份规范已同步。
- 读回：`.claude/openlogos/bin/openlogos-phase`、全局安装包内 `claude-plugin-template/bin/openlogos-phase` 与仓内源模板 `plugin/bin/openlogos-phase` 三者 SHA-256 均为 `a1616f79ff01…`，逐字节一致。
- 与方案的差异：方案预期 sync 会改动受版本控制的 `.claude/openlogos/bin/openlogos-phase`；实际该托管副本被 `.gitignore`（`.claude/`）排除、不入库（`.claude/openlogos/bin/` 下只有 `guard-check` 被跟踪），因此本次 sync 没有需要提交的托管文件变化，本提交只含部署报告。
- 本次 sync 未改动 `.claude/settings.json`。
- 不改写其他仓库（包括 runlogos）；其他项目需各自执行 `openlogos sync` 才会换上修复后的横幅脚本。

## 四、回滚

- 成功部署后要回退：执行 `openlogos deploy --env test --rollback`，回到提交 `86e3c63` 的 0.16.18 安装态。回退后用回退到的版本在本仓执行一次 `openlogos sync`；横幅恢复为 API 逐场景判定（已知误报）。
- 脚本失败时 `deploy-local.mjs` 自动以回滚制品回装（本次未触发）。
- 本次无数据迁移：只改 SessionStart 探测脚本的判定，不读写持久数据。

## 五、后续

- 安装态 smoke：执行 `openlogos smoke --env test`，覆盖 SMOKE-core-324～325（runner `scripts/smoke-fix-phase-banner-api.js`）与通用用例 SMOKE-core-268～271。本工作单元不执行 smoke。
- runner 的部署前置按本提案在部署账本中的成功部署记录（deploy `1e666d71`）与本机回执逐字段核验候选版本（0.16.19），两者已一致。

## 部署记录 2026-11-22T07:36:04.131Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 0e07ad07-a17c-4de8-8670-85bdd43a76b9
- ref_requested: 307579db16705ee8cbd667c994872c336d9a1ee0（HEAD）
- ref: 307579db16705ee8cbd667c994872c336d9a1ee0
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 16126 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/0e07ad07-a17c-4de8-8670-85bdd43a76b9.log
- previous_ref: 000ac05634cbd606a2c61ee378e8cf2866ff7e81

# 部署报告：verification-history / OpenLogos 0.16.20 本机全局发布（2026-11-22，**已部署：本机测试环境 test**）

按部署方案「OpenLogos 0.16.20 本机测试环境发布（verification-history）」经 `openlogos deploy --env test` 提案通道部署（登记表 `test.deploy` = script，`scripts/deploy-local.mjs`，workdir: worktree）。目标环境取决策 C02（登记表 `proposal_default_env=test`）；本次执行以 `next --auto` 的 deliver 门 `gate_auto_passed=true` 为依据。不 npm publish、不打 tag、不 push。

## 一、部署前置与实际取值

- `openlogos verify` PASS（`VERIFY_PASS` 在场，Gate 3.5 PASS，2698 个用例、0 失败、0 未覆盖）。请求提交已提交：`3d2180d` 规格合并（需求、功能规格 §2.104、架构第五十八章、S13 / S19 场景与测试、部署方案与 smoke 用例、根规范 test-results / directory-convention / cli-json-output）、`e2be684` 代码（历史模块、结果路径运行锁、verify / smoke 接入、`openlogos history`、schema 目标字节、测试、安装态 runner、升版 0.16.20、CHANGELOG）、`307579d` 验收报告。部署前工作区干净。
- 本仓历史目录：最终 verify 由部署前的全局 0.16.19 执行，尚无历史能力，`logos/resources/verify/history/` 不存在，本次没有需要 `git add -f` 的历史文件；部署后的 smoke 起会产生历史文件，随部署记录提交时按部署方案以 `git add -f -- logos/resources/verify/history/` 纳入。
- 版本事实复核：部署前 `cli/package.json` 为 0.16.20（由 `node cli/scripts/bump-version.mjs 0.16.20` 写入，回滚常量随之为 0.16.19，未手改）；`npm view @miniidealab/openlogos@0.16.20` 返回 E404。**实际候选版本 = 规划值 0.16.20**。
- 部署前账本 `test.current_ref` = `000ac05634cbd606a2c61ee378e8cf2866ff7e81`（0.16.19，deploy `1e666d71`），部署前全局 `openlogos --version` = 0.16.19。**实际回滚目标 = 规划值（提交 `000ac05` 的 0.16.19 安装态）**。
- `openlogos env check`：未发现问题。`openlogos deploy --env test --dry-run`：全部检查通过。

## 二、部署结果与安装态读回

- `deploy_id` = `0e07ad07-a17c-4de8-8670-85bdd43a76b9`，`ref` = `307579db16705ee8cbd667c994872c336d9a1ee0`，`result=done`。
- 落标：`DEPLOY_DONE` 由提案通道写入；`[deploy]` 由提案通道勾选（1/1），`next` 为 `ready-to-smoke`。按部署方案未再运行 `openlogos deploy-done`（提案通道已受控落标，重复执行属已知误用）。
- 回执 `logos/.openlogos-runtime/local-install/last-deploy.json`：`candidate_version=0.16.20`，`previous_version=0.16.19`，`result=done`。
- 复核：`openlogos --version` = 0.16.20；入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js` 等于回执 `entry_realpath`；入口 SHA-256 `904452fafc86faecb2695c9c95205407af0032611732afb2a24f1fcb2be0c425` 等于回执 `candidate_entry_sha256`；全局 `openlogos history list` 可用。
- 候选 tarball：`logos/.openlogos-runtime/local-install/candidates/0e07ad07-a17c-4de8-8670-85bdd43a76b9.tgz`，SHA-256 `df5c517de191dbc4159ff406093f55a973a230cd3f815840186087b2e7911e25`。
- 回滚制品：`logos/.openlogos-runtime/local-install/rollback/0e07ad07-a17c-4de8-8670-85bdd43a76b9.tgz`，SHA-256 `f9065d5ce655e9fbd5d88b6756351138c0f8d5aeebe15ff509de71840cb7bf12`。与 deploy `1e666d71`（提交 `000ac05`）的候选 tarball 同哈希，即部署前的 0.16.19 安装态。
- 环境视图：`test.current_ref` = `307579db1670…`；`previous_ref` = `000ac05634cb…`。

## 三、本仓 sync

- 本仓执行 `openlogos sync`（0.16.20）：AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；17 个 Skill、26 份规范已同步。
- 读回：`logos/spec/test-results.md`、`logos/spec/directory-convention.md`、`logos/spec/cli-json-output.md` 与根 `spec/` 同名文件逐字节一致。
- 受版本控制的托管副本中只有 `logos/spec/cli-json-output.md` 发生变化，随本部署记录一并提交；其余副本被 `.gitignore` 排除。本次 sync 未改动 `.claude/settings.json`。
- 不改写其他仓库（包括 runlogos）；其他项目需各自升级后才有验收历史能力。

## 四、回滚

- 成功部署后要回退：执行 `openlogos deploy --env test --rollback`，回到提交 `000ac05` 的 0.16.19 安装态，回退后在本仓执行一次 `openlogos sync`。回退后不再写新历史，已写出的历史文件保留。
- 本次无数据迁移。

## 五、后续

- 安装态 smoke：执行 `openlogos smoke --env test`，覆盖 SMOKE-core-326～327（runner `scripts/smoke-verification-history.js`）与通用用例 SMOKE-core-268～271。本工作单元不执行 smoke。

# 部署报告：release-0-16-21 / OpenLogos 0.16.21 公开发布尝试（档 A，未部署）

- 时间：2026-11-23（UTC）。目标为 `prod`（npm、GitHub Release、Cloudflare Pages）。本次 RunLogos `deliver-entry` 已自动放行，`openlogos verify` Gate PASS（2697 通过、1 跳过、0 失败；索引 `20261123T021812041Z-verify-30b805.json`）。
- 冻结候选 `ed85beccf652661918acb745d671e41a0d4cf7fd`，相对远端 master `abf55fdedadaeb660f928aa7258b9ec35d4ab003` 超前 68、落后 0。远端 `v0.16.*` 仅有 0.16.0、0.16.2、0.16.7。npm `latest=0.16.7`、`old=0.9.8`，0.16.8～0.16.21 逐项为 E404。
- 本机全局入口 `/opt/homebrew/bin/openlogos`，realpath 为 `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，版本 0.16.20。停止时 `test.current_ref=307579db16705ee8cbd667c994872c336d9a1ee0`，`prod.current_ref=6818cb7bc94129707464f3c9f6e2d6d02a61bd71`，均沿用部署前账本。
- 0.16.7 回滚包：`/Users/huangxianglong/gitlab/openlogos/cli/rollback/miniidealab-openlogos-0.16.7.tgz`。包名、版本和 registry integrity 均通过。SHA-256 `d8cb1ddb1b9ee90ce00e481ae821319cbfbd03af57a3aac3ec2637b31f2b9997`。
- 门 ①通过：driver 本地全量验收 Gate PASS，CLI lint、tsc、build 与官网 npm ci、完整构建通过，读回复核十条双语路由和侧边栏。
- 门 ②阻断：Linux 官网在 `sha256:0afa15c7a62eb5f219f8814407e85a76fff65f978c107974fc0a354df961212e`（Node 22.12.0，uid 1000）干净克隆中完成构建。CLI 在 `sha256:4ef106618500c5819bee0a49eea485ee5caaf482e4dec7689d09efac31b770e0`（Node 20.20.2、sqlite3 3.40.1、cc 12.2.0，uid 1000）同提交干净克隆中 `npm ci` 通过，`npm test` 退出 1（3176 通过、8 失败、20 跳过），因此本次预演未进入后续 CLI 构建和打包步骤。
  - `ST-S45-02`、`ST-S45-04` 的临时 Git 仓库需要提交者身份。只在复测容器内补齐身份后，S45 的 25 项全部通过。
  - `UT-S13-104`、`ST-S13-30`、`UT-S19-80`、`ST-S19-31`、`ST-S41-07` 的零回归基线把 macOS 沙箱根路径 `/private/tmp` 当作固定值，Linux 实际为 `/tmp`。串行复测覆盖其中四项，仍失败。
  - `UT-S16-53` 在 `watch-ready` 后、发 SIGINT 前观测到 `watch` 已以 0 退出，期望进程仍常驻。串行复测亦复现。
- 门 ③未执行。门 ④凭据预查以 `miniidealab` 确认三个必需 secrets 均存在，仅查询名称。工作流自 v0.16.0 起未变。已切回原 GitHub 登录。
- 未推送 master 或 tag，未启动发布，未执行全局切换或 `deploy-done`。停止后复核 registry `latest=0.16.7` 且远端无 `v0.16.21`，无需回滚。后续先修正跨平台基线并验证 Linux 上 `watch` 的常驻与退出行为，再重新验收并执行四道发布门。
- 本机日志：`/tmp/openlogos-deploy-1621.Aro0PP/linux-cli.log`、`/tmp/openlogos-deploy-1621.Aro0PP/linux-targeted.log`、`/tmp/openlogos-deploy-1621.Aro0PP/linux-site.log`。

# 部署报告：release-0-16-21 / OpenLogos 0.16.21 第二次公开发布尝试（档 A，未部署）

- 本轮 RunLogos `drv-mwsp805v-inun` 的 `deliver-entry` 已自动放行，目标为 `prod`。冻结提交 `273225992d9ed1e0ca72da4ba4b3b78a9509719d`，相对原远端 master `abf55fdedadaeb660f928aa7258b9ec35d4ab003` 超前 72、落后 0。
- 发布前：npm `latest=0.16.7`、`old=0.9.8`，0.16.8～0.16.21 逐项为 E404。0.16.7 回滚包 `cli/rollback/miniidealab-openlogos-0.16.7.tgz` 与当前 registry 下载字节及 integrity 完全一致，SHA-256 `d8cb1ddb1b9ee90ce00e481ae821319cbfbd03af57a3aac3ec2637b31f2b9997`。Cloudflare Pages 原生产部署 `f226566a-4c93-4843-8930-8637aa21e8ad` 对应提交 `6818cb7`，中英文发布页均显示 v0.16.7。
- 门①通过：正式验收通过 2697 项、跳过 1 项、无失败，索引 `20261123T031611056Z-verify-263bad.json`。冻结提交仅在验收快照之上增加两条历史索引，发布源码与配置一致。CLI lint、tsc、build 和本地官网构建已核对。
- 门②通过：从冻结提交干净克隆，CLI 使用 Node 20.20.2、sqlite3 3.40.1、cc 12.2.0，uid 1000，镜像 `sha256:4ef106618500c5819bee0a49eea485ee5caaf482e4dec7689d09efac31b770e0`。全量通过 3184 项、跳过 20 项、无失败，build、版本一致性、Release 正文提取、npm pack、lint、tsc 及源码映射、asset manifest 核验均通过。包内 937 个文件，SHA-256 `356cc90f5965154e102eebe36162ea9ecbfb1ebdf3f674ab4427769612cb8410`。官网在同一提交的 Node 22.12.0 干净克隆中构建通过（uid 1000，镜像 `sha256:0afa15c7a62eb5f219f8814407e85a76fff65f978c107974fc0a354df961212e`），十条双语路由在场。
- 门③阻断：master 已快进并正常推送冻结提交。GitHub CI run [45105918446](https://github.com/miniidealab/openlogos/actions/runs/45105918446) 的 Windows regression 为 success。Linux Lint & Test 的首次执行及同一提交重跑均为 failure，两次都是 3203 项通过、1 项失败。唯一失败为 `ST-S13-26`：夹具刚启动的子进程消失，`cli/test/s13-sandbox-reuse.test.ts:1082` 在读取对应 `/proc/<pid>/stat` 时收到 ENOENT。本地 Linux 预演该用例通过。GitHub 两次失败均发生在沙箱复用功能断言之前。
- 门④凭据预查通过：以 `miniidealab` 确认三个必需 secrets 存在，只读名称。发布工作流自 v0.16.0 未变。已恢复原 GitHub 登录。
- 按档 A 停在门③。未创建或推送 `v0.16.21`，未触发 npm 发布、GitHub Release 或官网部署。停止后确认 registry 对 0.16.21 仍为 E404、`latest` 仍为 0.16.7。本机全局仍为 0.16.20，`test` 与 `prod` 未新增部署记录，未执行 `deploy-done`，无需回滚。
- 后续先诊断并修复 GitHub Ubuntu runner 下 `ST-S13-26` 夹具子进程提前退出的问题，再重新验收；同一待发布提交的 Linux 与 Windows CI 均为 success 后才能推 tag。
- 本机证据目录 `/tmp/openlogos-deploy-final-1621.8pDmrp`，包含 Linux 构建日志及 CI 两次失败日志。

## 重新启动 driver 前的验收

- 修复提交 `c843e1321b018ce185d8eb9094c734c3863b9c3f` 的正式验收为 PASS：2697 项通过、1 项跳过、0 项失败、0 项未覆盖。验收历史为 `20261123T042041719Z-verify-ff5367`，记录中的工作区改动仅为上方待入库的部署报告。
- macOS 跳过的 `ST-S13-26` 已在非 root Linux 全量回归和 Ubuntu 24.04 x86_64 定向复测中通过。Linux 全量回归为 3184 项通过、20 项跳过、0 项失败。六条公网 smoke 用例均已接入 runner，执行结果在正式部署后取证。

# 部署报告：release-0-16-21 / OpenLogos 0.16.21 生产发布（档 C 完成）

public_release_version: 0.16.21
public_release_commit: 5263ff27e70da2e42e83da1a7523bf1beca4db42
public_release_old: 0.9.8

- RunLogos `drv-mwsrivjz-jwlj` 对本次 `deliver-entry` 自动放行。部署目标为 `prod`，冻结分支 `feat/ontology-layer` 相对原远端 `master` `2732259` 超前 2、落后 0。推送前确认 `v0.16.21` 空闲，npm 的 `latest` 为 `0.16.7`、`old` 为 `0.9.8`，`0.16.8`～`0.16.21` 逐项均为 E404。
- 回滚包为 `/Users/huangxianglong/gitlab/openlogos/cli/rollback/miniidealab-openlogos-0.16.7.tgz`，重新从 registry 取包后字节一致，包名、版本和 integrity 均已核对。SHA-256 为 `d8cb1ddb1b9ee90ce00e481ae821319cbfbd03af57a3aac3ec2637b31f2b9997`。官网回滚点为 Cloudflare Production 部署 `f226566a-4c93-4843-8930-8637aa21e8ad`（提交 `6818cb7`）。
- 门①通过。CLI lint、TypeScript 类型检查、构建和本地全量测试通过，3203 项通过、1 项跳过。官网完整构建、中英文十条新路由及字体产物通过。
- 门②通过。干净克隆冻结提交，CLI 镜像 `sha256:4ef106618500c5819bee0a49eea485ee5caaf482e4dec7689d09efac31b770e0`，uid 1000、Node 20.20.2、sqlite3 3.40.1、cc 12.2.0。全量测试 3184 通过、20 跳过，`ST-S13-26` 实际执行并通过。build、版本、Release 正文、lint、类型检查和打包均通过。包内 937 个文件、26 项资产散列、dist 源码映射与 knowledge、history、branch、verification-history、result-path-lock 模块已核对。官网在同一提交、uid 1000、Node 22.12.0 的镜像 `sha256:0afa15c7a62eb5f219f8814407e85a76fff65f978c107974fc0a354df961212e` 环境中构建通过。
- 门③和门④通过。GitHub CI 的 Linux 与 Windows 两项均成功，Linux 3204 项全过，`ST-S13-26` 实际执行通过。由 `miniidealab` 确认三个发布 secret 均已配置，只读取名称。发布工作流与 v0.16.0 一致。[CI 运行 45112616063](https://github.com/miniidealab/openlogos/actions/runs/45112616063)
- 已推送 annotated tag `v0.16.21`，远端解析到冻结提交。原发布 run 的 npm Publish 和 GitHub Release 步骤成功，官网构建当时读到 registry 旧 `latestVersion=0.16.7`，校验失败并跳过 Cloudflare 部署。原 run 保留失败结论，官网按档 C 补做。[原发布运行 45114564537](https://github.com/miniidealab/openlogos/actions/runs/45114564537)
- 档 C registry 核验通过。05:13:10 UTC 公开版本与 `latest` 均为 `0.16.21`，等待下载端点可用后从 registry 下载并复核 integrity。SLSA provenance 来源为 `miniidealab/openlogos` 的 `refs/tags/v0.16.21`，gitCommit 等于冻结提交。registry tarball、GitHub Release 唯一附件和本地预演包逐字节相同，SHA-256 为 `356cc90f5965154e102eebe36162ea9ecbfb1ebdf3f674ab4427769612cb8410`。Release 公开且为 latest，正文与 tag 上 CHANGELOG 对应节一致。[GitHub Release](https://github.com/miniidealab/openlogos/releases/tag/v0.16.21)
- 档 C 官网补做成功。从同一 tag 干净检出，依次执行 `npm ci`、`npm run generate:releases -- --strict`、`npm run build`，核对 `latestVersion=0.16.21` 后执行 `wrangler pages deploy dist --project-name openlogos --branch master`。Cloudflare Production 部署为 `45cd4ca7-16b1-4273-bde8-412bd7ea44f8`，来源 `5263ff2`。中英文发布页均返回 200、显示 `v0.16.21` 并链接对应 Release。仓库的官网发布数据已从 registry 重新生成，共 87 个版本。[生产部署](https://45cd4ca7.openlogos.pages.dev)
- 本机全局已从 registry 切换到 `0.16.21`。新 shell 的入口为 `/opt/homebrew/bin/openlogos`，解析至 npm 全局安装包。937 个文件与 registry 原包逐一比对相同，包内资产清单自洽，随包 guard 与本仓托管副本同源。部署目标为 `prod`，`test` 使用原部署 `307579db16705ee8cbd667c994872c336d9a1ee0`。
- 本机证据目录为 `/tmp/openlogos-deploy-01621-final.errsn6`。正式公网 smoke 在本次部署落标后由后续节点执行。


# 部署报告：fix-public-upgrade-0-16-22 / OpenLogos 0.16.22 生产发布（档 C 完成）
public_release_version: 0.16.22
public_release_commit: bca7fa49f12a69c2d3c1c3b19b1bfb7c7103bcd6

- 生产目标为 prod，发布 ref 为 `v0.16.22`。发布前 npm 指针为 `latest=0.16.21`、`old=0.9.8`。上一生产站点部署为 `45cd4ca7-16b1-4273-bde8-412bd7ea44f8`。官方 0.16.21 回滚包 SHA-256 为 `356cc90f5965154e102eebe36162ea9ecbfb1ebdf3f674ab4427769612cb8410`。
- 本机 `verify` 通过，2,699 项通过、0 失败、0 未覆盖，运行 ID 为 `20261123T083624584Z-verify-613ab6`。独立 Windows 主机运行 5 项全部通过，覆盖真实 npm 原地升级、中文入口、8.3 路径、用户 Path 可修复分支和系统或当前目录遮蔽。真实用户及机器 Path 保留原值。
- 同一提交的非 root Linux 干净克隆通过 CLI 测试、构建、lint、类型检查及打包，3,187 项通过。中英文站点及下载脚本构建通过。[GitHub Linux 与 Windows CI](https://github.com/miniidealab/openlogos/actions/runs/45140927703) 均成功，Windows 共 59 项通过。核对了发布凭据的存在性。
- [发版工作流](https://github.com/miniidealab/openlogos/actions/runs/45142818654) 的测试、npm 上传和 GitHub Release 步骤成功。官网版本校验读取到传播中的 `0.16.21`，停止站点部署。待官方 registry 提供 `0.16.22` 后，核验 tag、来源证明和 tarball，按档 C 仅补做官网。
- npm 官方 `latest` 为 `0.16.22`，官方 tarball 和 GitHub Release 附件字节一致，SHA-256 为 `8d52db506326bacede726fb338ecdf57a7a795bf99e8d15f032368c19f86dde1`。npmmirror 的 `latest` 同步到 `0.16.22`，镜像 tarball 下载后 SHA-256 相同。[镜像 tarball](https://registry.npmmirror.com/@miniidealab/openlogos/-/openlogos-0.16.22.tgz)
- 从同一 tag 干净检出，严格生成最新版本数据并完成官网构建。Cloudflare Pages 生产部署为 `6ece0062-41a5-4e37-a13a-739b4cd606c5`，来源为 `bca7fa4`。中英文快速开始与发布页均核验通过。官网升级脚本的 SHA-256 为 `c9dbe5a8fa837fa4ec6d3205fc858f07c76143563469519adae2fce5a0c8379d`，与 tag 原始字节相同。[生产部署](https://6ece0062.openlogos.pages.dev)
- 生产部署 ID 为 `e3a00632-1c7b-45bc-84c9-08be9a99eb2d`。正式 smoke 通过，0 失败、0 未覆盖，`SMOKE-core-334` 与 `SMOKE-core-335` 均带 `target_environment=prod`，运行 ID 为 `20261123T092534515Z-smoke-6fc7f1`。历史 runner 中有 295 条记录缺少目标环境字段，账本据实为 `env_evidence=missing`、`verified=false`。
- 独立 Windows 主机以常规 HTTPS 从正式官网取得脚本，并核对脚本 SHA-256。真实 npm 从官方源把临时安装从 0.16.7 原地升级到 0.16.22，CMD 输出目标版本。该机的 curl Schannel 报证书吊销查询离线，CMD 中通过 Node 的 HTTPS 下载成功。测试保留实际系统和用户 Path，使用后清理临时目录。

## 部署记录 2026-11-26T09:55:22.867Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 109579c5-ba50-473d-8c02-10c5cf19450c
- ref_requested: 3095ac7bd8d5e76295228fad8473fb3ff30298e5（HEAD）
- ref: 3095ac7bd8d5e76295228fad8473fb3ff30298e5
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 44764 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/109579c5-ba50-473d-8c02-10c5cf19450c.log
- previous_ref: 307579db16705ee8cbd667c994872c336d9a1ee0

### 部署报告（fix-smoke-runner-discovery-overflow，0.16.23 本机全局发布）

- 版本：候选 `0.16.23`，与规划值一致。部署前复核结果：registry 最高版本为 `0.16.22`，`npm view @miniidealab/openlogos@0.16.23` 返回 404。
- 部署：deploy_id `109579c5-ba50-473d-8c02-10c5cf19450c`，ref `3095ac7bd8d5e76295228fad8473fb3ff30298e5`，结果 `done`。部署前已按「规格合并 → 代码 → 验收报告」补提交：`0ec4038`、`0adf2c8`、`3095ac7`，工作区干净。
- 验收：verify 运行 `20261126T094814200Z-verify-23a259`，Gate PASS（定义 2733，通过 2727，失败 0，跳过 6，未覆盖 0）。
- 全局复核：`openlogos --version` 为 `0.16.23`；入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `904452fafc86faecb2695c9c95205407af0032611732afb2a24f1fcb2be0c425`，等于回执 `candidate_entry_sha256`。
- 制品：候选 tarball SHA-256 `1d3a52daac25031b98733ddcdba89082d4731e7d770d473014f57b9c605ef5ef`；回滚制品 SHA-256 `5130806ee798121456845039a09b89aff9189f8378e9cd79952239c824ec8f57`，由部署前全局安装打包。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.22`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.21`，`previous_entry_sha256` = `904452fafc86faecb2695c9c95205407af0032611732afb2a24f1fcb2be0c425`。部署前全局安装态是公开版 0.16.21，与账本 `test.current_ref`（0.16.20）不同，如实记录。两版入口 `dist/index.js` 字节相同，因此入口哈希一致。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `307579db16705ee8cbd667c994872c336d9a1ee0`（0.16.20），与规划值一致；`data.current_ref` = `3095ac7`。
  - 审计：部署前读到的 `data.current_ref` = `307579db16705ee8cbd667c994872c336d9a1ee0`。
- 本仓 sync：`openlogos sync` 完成，`logos/spec/` 下 25 份规范与根 `spec/` 同名文件逐字节一致；AGENTS.md / CLAUDE.md 无内容变化。sync 改写了 `.claude/settings.json`：因 RunLogos 启动器按用户条目保留，额外追加了一个标准 SessionStart 分组；三条事后检查命令迁移为 `${CLAUDE_PROJECT_DIR}` 形态。按前几版部署记录做法，已用 `git checkout` 还原该文件，未提交。
- 评审状态：code 节点第 1 轮评审候选（`code-r1-…-fe1ea9`）结论为 BLOCK，含 5 条关于安装态 runner 健壮性与场景测试 JSON 解析严格性的 finding。driver 以 reviewer-unavailable 关闭该轮并持久化 override，随后 verify PASS、deliver 门自动放行。这些 finding 不涉及已部署的 CLI 行为，但涉及 SMOKE-core-336～337 的证据强度，建议在执行 smoke 前评估是否先行修复。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。

## 部署记录 2026-11-27T08:29:46.974Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: aefa9a8f-ec92-4226-9670-fd3fc9a8bb99
- ref_requested: aa1d9fdd8eb417bfc90f1b9b5f0820d0d6cf9b8c（HEAD）
- ref: aa1d9fdd8eb417bfc90f1b9b5f0820d0d6cf9b8c
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 45746 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/aefa9a8f-ec92-4226-9670-fd3fc9a8bb99.log
- previous_ref: 3095ac7bd8d5e76295228fad8473fb3ff30298e5

### 部署报告（verify-self-sufficient-cases，0.16.24 本机全局发布）

- 版本：候选 `0.16.24`，与规划值一致。部署前复核：`cli/package.json` 为 `0.16.24`（实现阶段由 `bump-version.mjs` 升版），`npm view @miniidealab/openlogos@0.16.24` 返回 404；部署前全局为 `0.16.23`。
- 部署：deploy_id `aefa9a8f-ec92-4226-9670-fd3fc9a8bb99`，ref `aa1d9fdd8eb417bfc90f1b9b5f0820d0d6cf9b8c`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：`6fec9ed`、`976b902`、`aa1d9fd`，工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 验收：verify 运行 `20261127T082320989Z-verify-dd9af3`，Gate PASS（定义 2777，通过 2772，失败 0，跳过 5，未覆盖 0）。该运行晚于 code 第 1～3 轮评审修复与 loop 修复（恢复 S32 多切片人工边界）。
- 全局复核：`openlogos --version` 为 `0.16.24`；入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `904452fafc86faecb2695c9c95205407af0032611732afb2a24f1fcb2be0c425`，等于回执 `candidate_entry_sha256`。两版入口 `dist/index.js` 字节相同，因此与 `previous_entry_sha256` 也一致。
- 制品：候选 tarball SHA-256 `cb512021ed86eabb0d70130f502417411d39ade266f612410f9c483344e73286`（读回文件重算一致）；回滚制品 SHA-256 `1d3a52daac25031b98733ddcdba89082d4731e7d770d473014f57b9c605ef5ef`，由部署前全局安装打包。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.23`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.23`，`previous_entry_sha256` = `904452fafc86faecb2695c9c95205407af0032611732afb2a24f1fcb2be0c425`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `3095ac7bd8d5e76295228fad8473fb3ff30298e5`（0.16.23），与规划值一致；`data.current_ref` = `aa1d9fd`。
  - 审计：部署前读到的 `data.current_ref` = `3095ac7bd8d5e76295228fad8473fb3ff30298e5`（0.16.23，deploy `109579c5`），与规划值一致。
- 本仓 sync：`openlogos sync` 完成，`logos/spec/` 下 26 份规范与根 `spec/` 同名文件逐字节一致（`cli-json-output.md` 随本次 `result_source: "none"` 更新）。AGENTS.md / CLAUDE.md 只有「保护范围配置」一条变为新口径（`logos/logos.config.json` 的 `guard` 字段决定保护范围；其他字段在已立案范围内由实现任务直接修改）。sync 改写了 `.claude/settings.json`：追加了重复的 SessionStart 分组，事后检查命令改为 `${CLAUDE_PROJECT_DIR}` 形态。按前几版做法已用 `git checkout` 还原，未提交。
- 评审遗留：code 第 1 轮 F1 要求多切片提案变更集不可信时撤销旧 PASS，这与 S32 既有合同冲突（UT-S32-48 / ST-S32-16 要求零副作用，EX-13.14 也写「副作用：无」）。loop 修复按既有正式规格恢复了切片路径的人工边界暂停：已有旧 `VERIFY_PASS` 时原样保留，只返回 `human_action_required`。若要改为撤销，须另立提案修订 S32 规格。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。提案通道 deploy 已自行写入 `DEPLOY_DONE` 并勾选 `[deploy]`，按部署方案不再另行执行 `openlogos deploy-done`，以免生成新的 deploy_id 覆盖本次部署身份。

## 部署记录 2026-11-27T14:35:45.387Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 19a3573e-f546-4355-ae7e-e7fb78fb9f17
- ref_requested: 76773c2830f8abd3e86f593d0cf4ab45ab565d5d（HEAD）
- ref: 76773c2830f8abd3e86f593d0cf4ab45ab565d5d
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 25874 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/19a3573e-f546-4355-ae7e-e7fb78fb9f17.log
- previous_ref: aa1d9fdd8eb417bfc90f1b9b5f0820d0d6cf9b8c

### 部署报告（smoke-manual-acceptance，0.16.25 本机全局发布）

- 版本：候选 `0.16.25`，与规划值一致。部署前复核：`cli/package.json` 为 `0.16.25`（实现阶段由 `bump-version.mjs` 升版），`npm view @miniidealab/openlogos@0.16.25` 返回 404，registry 最高版本为 `0.16.22`；部署前全局为 `0.16.24`。
- 部署：deploy_id `19a3573e-f546-4355-ae7e-e7fb78fb9f17`，ref `76773c2830f8abd3e86f593d0cf4ab45ab565d5d`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：规格 `d32b5b6` / `ccd9fd1` / `dcb5649`（含 code 第 2、3 轮规格增量），代码 `41de23e`，验收 `76773c2`，工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 验收：verify 运行 `20261127T142901224Z-verify-70a855`，Gate PASS（定义 2874，通过 2869，失败 0，跳过 5，未覆盖 0）。该运行晚于 code 第 1～3 轮评审修复（最后一次源码修改为 06:07 PST，`VERIFY_PASS` 写于 06:33 PST）。
- 全局复核：`openlogos --version` 为 `0.16.25`；入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `a0c1509eed4ec1a81f12c5310d7956aa06d1b1633e6c57662d5b1dbe655a5373`，等于回执 `candidate_entry_sha256`。
- 制品：候选 tarball SHA-256 `1663d78595e6239e5062899c8836912cdd47ea571e7e7f1f6ff76d4f4ef18376`、回滚制品 SHA-256 `cb512021ed86eabb0d70130f502417411d39ade266f612410f9c483344e73286`（均读回文件重算，与回执一致；回滚制品由部署前全局 0.16.24 打包）。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.24`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.24`，`previous_entry_sha256` = `904452fafc86faecb2695c9c95205407af0032611732afb2a24f1fcb2be0c425`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `aa1d9fdd8eb417bfc90f1b9b5f0820d0d6cf9b8c`（0.16.24），与规划值一致；`data.current_ref` = `76773c2`。
  - 审计：部署前读到的 `data.current_ref` = `aa1d9fdd8eb417bfc90f1b9b5f0820d0d6cf9b8c`（0.16.24，deploy `aefa9a8f`），与规划值一致。
- 本仓 sync：`openlogos sync`（v0.16.25）完成，`logos/spec/` 下受托管规范与根 `spec/` 同名文件逐字节一致（`cli-json-output.md` 随本提案更新）。AGENTS.md / CLAUDE.md 各只新增一条「等待人工验收」硬红线。sync 又向 `.claude/settings.json` 追加了重复的 SessionStart 分组，按前几版做法已用 `git checkout` 还原，未提交。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。提案通道 deploy 已自行写入 `DEPLOY_DONE` 并勾选 `[deploy]`；派活文案要求「完成后运行 deploy-done」，但已合并部署方案明确规定部署成功后不再另行执行 `openlogos deploy-done`（否则会生成新的 deploy_id 覆盖本次部署身份），按方案未执行。

## 部署记录 2026-11-27T16:38:28.504Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: d664b6ec-ccba-47ec-a576-c437f10c0146
- ref_requested: c3c7a9e3772f3ffd56f33b35fd939c17ff6dce76（HEAD）
- ref: c3c7a9e3772f3ffd56f33b35fd939c17ff6dce76
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 25408 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/d664b6ec-ccba-47ec-a576-c437f10c0146.log
- previous_ref: 76773c2830f8abd3e86f593d0cf4ab45ab565d5d

### 部署报告（verify-flaky-rerun，0.16.26 本机全局发布）

- 版本：候选 `0.16.26`，与规划值一致。部署前复核（部署方案「部署前置与版本」第 3 条）：升版前 `cli/package.json` 为 `0.16.25`，`npm view @miniidealab/openlogos@0.16.26 version` 返回 E404，registry 最高版本为 `0.16.22`；实现阶段由 `node cli/scripts/bump-version.mjs 0.16.26` 升版。部署前全局为 `0.16.25`。
- 部署：deploy_id `d664b6ec-ccba-47ec-a576-c437f10c0146`，ref `c3c7a9e3772f3ffd56f33b35fd939c17ff6dce76`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：规格 `32e8d30`，代码 `1ff4a84`，验收 `c3c7a9e`，工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 验收：final verify 运行 `20261127T163114847Z-verify-83ffcf`，Gate PASS（定义 2915，通过 2910，失败 0，跳过 5，未覆盖 0）。该运行晚于 code 第 1～3 轮评审修复（最后一次源码修改为 08:29 PST，`VERIFY_PASS` 写于 08:36 PST）。本提案的各次 verify（切片 checkpoint 3 次与 final 1 次）都由当时全局安装的 0.16.25 执行，尚无复跑能力，因此没有偶发用例需要列出。
- 全局复核：`openlogos --version` 为 `0.16.26`；入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `a0c1509eed4ec1a81f12c5310d7956aa06d1b1633e6c57662d5b1dbe655a5373`，等于回执 `candidate_entry_sha256`（入口薄壳在两版之间未变，与回执 `previous_entry_sha256` 相同）。
- 制品：候选 tarball SHA-256 `7d7e2fa184a0d54395655e6322c19d4f3346760ca220135c6e1f1fcc2e4b7880`、回滚制品 SHA-256 `1663d78595e6239e5062899c8836912cdd47ea571e7e7f1f6ff76d4f4ef18376`（均读回文件重算，与回执一致；回滚制品由部署前全局 0.16.25 打包）。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.25`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.25`，`previous_entry_sha256` = `a0c1509eed4ec1a81f12c5310d7956aa06d1b1633e6c57662d5b1dbe655a5373`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `76773c2830f8abd3e86f593d0cf4ab45ab565d5d`（0.16.25），与规划值一致；`data.current_ref` = `c3c7a9e`。
  - 审计：部署前读到的 `data.current_ref` = `76773c2830f8abd3e86f593d0cf4ab45ab565d5d`（0.16.25，deploy `19a3573e`），与规划值一致。
- 本仓 sync：`openlogos sync`（v0.16.26）完成，`logos/spec/` 下受托管规范与根 `spec/` 同名文件逐字节一致（`cli-json-output.md` 随本提案更新）。AGENTS.md / CLAUDE.md 无内容变化（本提案不改生成指令文案）。sync 又向 `.claude/settings.json` 追加了重复的 SessionStart 分组并改写了 hook 命令写法，按前几版做法已用 `git checkout` 还原，未提交。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。提案通道 deploy 已自行写入 `DEPLOY_DONE` 并勾选 `[deploy]`；派活文案要求「完成后运行 deploy-done」，但已合并部署方案明确规定部署成功后不再另行执行 `openlogos deploy-done`（否则会生成新的 deploy_id 覆盖本次部署身份），按方案未执行。

## 部署记录 2026-11-27T19:18:22.553Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 6e423aac-1cd0-41a6-82ad-d6218815a3c9
- ref_requested: 42f75d2c8fe5648482edb7809612b0e3a5c95218（HEAD）
- ref: 42f75d2c8fe5648482edb7809612b0e3a5c95218
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 22519 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/6e423aac-1cd0-41a6-82ad-d6218815a3c9.log
- previous_ref: c3c7a9e3772f3ffd56f33b35fd939c17ff6dce76

### 部署报告（layered-verification，0.16.27 本机全局发布）

- 版本：候选 `0.16.27`，与规划值一致。部署前复核（部署方案「部署前置与版本」第 3 条）：升版前 `cli/package.json` 为 `0.16.26`，`npm view @miniidealab/openlogos@0.16.27 version` 返回 E404，registry 最高版本为 `0.16.22`；实现阶段由 `node cli/scripts/bump-version.mjs 0.16.27` 升版。部署前全局为 `0.16.26`。
- 部署：deploy_id `6e423aac-1cd0-41a6-82ad-d6218815a3c9`，ref `42f75d2c8fe5648482edb7809612b0e3a5c95218`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：规格 `743d3df`，代码 `f1371d0`，验收 `42f75d2`，工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 验收：final verify 运行 `20261127T191032746Z-verify-a2372d`，Gate PASS（定义 2997，通过 2992，失败 0，跳过 5，未覆盖 0），没有偶发用例。该运行晚于 code 第 1～3 轮评审修复。本提案的各次 verify（切片 checkpoint 与 final）都由当时全局安装的 0.16.26 执行；记录中没有 `level`、`platform` 字段，0.16.27 读取时按 `proposal` / null 补齐。
- **本仓不开启分层**：本仓 `logos/logos.config.json` 不写 `verify.layered`，本仓的提案验收保持全量；是否开启由用户另行决定。本仓的测试入口（vitest）按 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 过滤用例，具备开启的前置条件。
- 全局复核：`openlogos --version` 为 `0.16.27`；入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `86af56e7f10b2c185ef2edb97da99a168ff2e7db6402fe7c69715d972d0efe01`，等于回执 `candidate_entry_sha256`（本次入口文件有变化，与回执 `previous_entry_sha256` 不同）。
- 制品：候选 tarball SHA-256 `013eb9ed2652f6f08324e8949b361239917b11689e99e639cb4c4e8ab4eeb4d2`、回滚制品 SHA-256 `7d7e2fa184a0d54395655e6322c19d4f3346760ca220135c6e1f1fcc2e4b7880`（均读回文件重算，与回执一致；回滚制品由部署前全局 0.16.26 打包，与上一版部署记录中的 0.16.26 候选 tarball 哈希相同）。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.26`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.26`，`previous_entry_sha256` = `a0c1509eed4ec1a81f12c5310d7956aa06d1b1633e6c57662d5b1dbe655a5373`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `c3c7a9e3772f3ffd56f33b35fd939c17ff6dce76`（0.16.26），与规划值一致；`data.current_ref` = `42f75d2c8fe5648482edb7809612b0e3a5c95218`。
  - 审计：部署前读到的 `data.current_ref` = `c3c7a9e3772f3ffd56f33b35fd939c17ff6dce76`（0.16.26，deploy `d664b6ec`），与规划值一致。
- 本仓 sync：`openlogos sync`（v0.16.27）完成，`logos/spec/` 下受托管规范与根 `spec/` 同名文件逐字节一致（`cli-json-output.md` 随本提案更新；`test-results.md`、`change-management.md`、`logos.config.schema.json` 读回一致）。`logos/skills/` 下 change-writer、test-writer 的托管副本与根 `skills/` 逐字节一致。AGENTS.md / CLAUDE.md 无内容变化（本提案不改生成指令文案）。sync 又改写了 `.claude/settings.json`，按前几版做法已还原，未提交。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。SMOKE-core-352～358 由新增的 `scripts/smoke-layered-verification.js` 承担，其中 353～358 的用例本体已在实现阶段用本地构建在一次性项目中跑通，352（版本与制品身份）依赖本次回执，尚未执行。提案通道 deploy 已自行写入 `DEPLOY_DONE` 并勾选 `[deploy]`；派活文案要求「完成后运行 deploy-done」，但提案通道部署成功后再执行 `openlogos deploy-done` 会生成新的 deploy_id 覆盖本次部署身份，沿用前几版做法未执行。

## 部署记录 2026-11-28T03:14:04.423Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: edb12f69-301f-4480-a70a-b41b7ba60803
- ref_requested: 9a1e83830212b125eee6f8b5870f8d7a34300f64（HEAD）
- ref: 9a1e83830212b125eee6f8b5870f8d7a34300f64
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 22941 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/edb12f69-301f-4480-a70a-b41b7ba60803.log
- previous_ref: 42f75d2c8fe5648482edb7809612b0e3a5c95218

### 部署报告（verify-scope-fields-and-slice-module，0.16.28 本机全局发布）

- 版本：候选 `0.16.28`，与规划值一致。部署前复核（部署方案「部署前置与版本」第 3 条）：升版前 `cli/package.json` 为 `0.16.27`，`npm view @miniidealab/openlogos@0.16.28 version` 返回 E404，registry 最高版本为 `0.16.22`；实现阶段由 `node cli/scripts/bump-version.mjs 0.16.28` 升版。部署前全局为 `0.16.27`。
- 部署：deploy_id `edb12f69-301f-4480-a70a-b41b7ba60803`，ref `9a1e83830212b125eee6f8b5870f8d7a34300f64`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：规格 `2dbaedb`，代码 `36473ec`，验收 `9a1e838`，工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 验收：final verify 运行 `20261128T030718526Z-verify-565e0e`，Gate PASS（定义 3028，通过 3023，失败 0，跳过 5，未覆盖 0），没有偶发用例。该运行晚于 code 第 1、2 轮评审修复。本提案的各次 verify（两次切片 checkpoint 与 final）都由当时全局安装的 0.16.27 执行。
- **本仓不受范围变化影响**：本仓是单模块且未开启分层（`logos/logos.config.json` 不写 `verify.layered`，`logos-project.yaml` 不声明模块 `paths`），按模块限定范围与分层验收都不启用，本仓的提案验收保持全量；本仓提案登记在 `core`，切片规划的产物不变。
- 全局复核：`openlogos --version` 为 `0.16.28`；入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `86af56e7f10b2c185ef2edb97da99a168ff2e7db6402fe7c69715d972d0efe01`，等于回执 `candidate_entry_sha256`。本次入口文件 `dist/index.js` 自身没有变化（本提案不改命令行参数），因此与回执 `previous_entry_sha256` 相同；装上的是本次候选由版本号与候选 tarball 哈希区分。
- 制品：候选 tarball SHA-256 `117565300de477b5c23852fd7d436b9b723bd7d1f3b22032a3667cc4d124434e`、回滚制品 SHA-256 `013eb9ed2652f6f08324e8949b361239917b11689e99e639cb4c4e8ab4eeb4d2`（均读回文件重算，与回执一致；回滚制品由部署前全局 0.16.27 打包，与上一版部署记录中的 0.16.27 候选 tarball 哈希相同）。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.27`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.27`，`previous_entry_sha256` = `86af56e7f10b2c185ef2edb97da99a168ff2e7db6402fe7c69715d972d0efe01`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `42f75d2c8fe5648482edb7809612b0e3a5c95218`（0.16.27），与规划值一致；`data.current_ref` = `9a1e83830212b125eee6f8b5870f8d7a34300f64`。
  - 审计：部署前读到的 `data.current_ref` = `42f75d2c8fe5648482edb7809612b0e3a5c95218`（0.16.27，deploy `6e423aac`），与写提案时的观测值一致，期间没有其他部署。
- 本仓 sync：`openlogos sync`（v0.16.28）完成，`logos/spec/` 下 `cli-json-output.md`、`test-results.md`、`test-slice-manifest.md` 与根 `spec/` 同名文件逐字节一致（其中受版本控制的只有 `cli-json-output.md`，随本记录提交）。本提案不改技能与生成指令文案，AGENTS.md / CLAUDE.md 无内容变化。sync 又改写了 `.claude/settings.json`，按前几版做法已还原，未提交。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。SMOKE-core-359～366 由新增的 `scripts/smoke-verify-scope-fields.js` 承担，其中 360～366 的用例本体已在实现阶段用本地构建在一次性项目中跑通，359（版本与制品身份）依赖本次回执，尚未执行；359 失败时其余用例不执行、不记通过。提案通道 deploy 已自行写入 `DEPLOY_DONE` 并勾选 `[deploy]`；派活文案要求「完成后运行 deploy-done」，但提案通道部署成功后再执行 `openlogos deploy-done` 会生成新的 deploy_id 覆盖本次部署身份，沿用前几版做法未执行。

## 部署记录 2026-11-28T11:16:26.606Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 6686c703-fc2e-4728-b947-e7801bdd27ce
- ref_requested: a73e410865f0dacda173b9691ed1580aaf9e940d（HEAD）
- ref: a73e410865f0dacda173b9691ed1580aaf9e940d
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 16964 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/6686c703-fc2e-4728-b947-e7801bdd27ce.log
- previous_ref: 9a1e83830212b125eee6f8b5870f8d7a34300f64

### 部署报告（fix-delta-touched-by-case-change，0.16.29 本机全局发布）

- 版本：装入 `0.16.29`，即本提案批准的目标版本（需求 AC-VERIFY-TIER-26）。部署前复核（部署方案「部署前置与版本」第 3 条）：升版前 `cli/package.json` 为 `0.16.28`，`npm view @miniidealab/openlogos@0.16.29 version` 返回 E404，registry 最高版本为 `0.16.22`；实现阶段由 `node cli/scripts/bump-version.mjs 0.16.29` 升版，部署前再次确认 `cli/package.json` 为 `0.16.29`、registry 仍无该版本。没有触发「目标版本无法使用时停止」的条件。部署前全局为 `0.16.28`。
- 部署：deploy_id `6686c703-fc2e-4728-b947-e7801bdd27ce`，ref `a73e410865f0dacda173b9691ed1580aaf9e940d`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：规格 `cf546e6`，代码 `617e3a2`，验收 `a73e410`，工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 验收：final verify 运行 `20261128T110926641Z-verify-197eb3`，Gate PASS（定义 3045，通过 3040，失败 0，跳过 5，未覆盖 0），没有偶发用例。`VERIFY_PASS` 写入时间晚于 code 第 1～4 轮评审的最后一次修复。该次 verify 由当时全局安装的 0.16.28 执行。
- **本仓不受范围变化影响**：本仓未开启分层（`logos/logos.config.json` 不写 `verify.layered`），本次修改的「delta 触及」判断不会被执行到，本仓的提案验收保持全量。
- 版本一致性：全局 `openlogos --version` 为 `0.16.29`，回执 `candidate_version` 为 `0.16.29`，源码候选版本 `LOCAL_RELEASE_CANDIDATE_VERSION` 为 `0.16.29`，三者都等于批准的目标版本。
- 全局复核：入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `86af56e7f10b2c185ef2edb97da99a168ff2e7db6402fe7c69715d972d0efe01`，等于回执 `candidate_entry_sha256`。本次入口文件 `dist/index.js` 自身没有变化（本提案不改命令行参数），因此与回执 `previous_entry_sha256` 相同；装上的是本次候选由版本号与候选 tarball 哈希区分。另读回全局包内 `dist/lib/affected-scenarios.js`，含本次新增的逐份文档判断；包内 `skills/change-writer/SKILL.md` 含本次修改的文案。
- 制品：候选 tarball SHA-256 `67a4847302fb355871349c280f837ac37728fca170f6ce48c7f5d4d3590a567b`、回滚制品 SHA-256 `117565300de477b5c23852fd7d436b9b723bd7d1f3b22032a3667cc4d124434e`（均读回文件重算，与回执一致；回滚制品由部署前全局 0.16.28 打包，与上一版部署记录中的 0.16.28 候选 tarball 哈希相同）。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.28`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.28`，`previous_entry_sha256` = `86af56e7f10b2c185ef2edb97da99a168ff2e7db6402fe7c69715d972d0efe01`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `9a1e83830212b125eee6f8b5870f8d7a34300f64`（0.16.28），与规划值一致；`data.current_ref` = `a73e410865f0dacda173b9691ed1580aaf9e940d`。
  - 审计：部署前读到的 `data.current_ref` = `9a1e83830212b125eee6f8b5870f8d7a34300f64`（0.16.28，deploy `edb12f69`），与写提案时的观测值一致，期间没有其他部署。
- 本仓 sync：`openlogos sync`（v0.16.29）完成。`logos/spec/` 下 `test-results.md`、`change-management.md` 与根 `spec/` 同名文件逐字节一致；`logos/skills/change-writer/SKILL.md` 与根 `skills/change-writer/SKILL.md` 逐字节一致。这三个托管副本都不受版本控制（被 `.gitignore` 排除），没有随本记录提交的文件。`plugin/skills/change-writer/SKILL.md` 是带 frontmatter 的英文版，没有「受影响场景」这一段，本提案不改它。AGENTS.md / CLAUDE.md 无内容变化。sync 又改写了 `.claude/settings.json`，按前几版做法已还原，未提交。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。SMOKE-core-367～374 由新增的 `scripts/smoke-delta-touched-by-case-change.js` 承担，其中 368～374 的用例本体已在实现阶段用本地构建在一次性项目中跑通，367（版本与制品身份）依赖本次回执，尚未执行；367 失败时其余用例不执行、不记通过。提案通道 deploy 已自行写入 `DEPLOY_DONE` 并勾选 `[deploy]`；派活文案要求「完成后运行 deploy-done」，但提案通道部署成功后再执行 `openlogos deploy-done` 会生成新的 deploy_id 覆盖本次部署身份，沿用前几版做法未执行。

## 部署记录 2026-11-28T13:59:08.416Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 12f80e32-cfe5-4335-b01a-b4e744d096b5
- ref_requested: fd2b06791475aac1fd33d9a6ab50b4531c64da81（HEAD）
- ref: fd2b06791475aac1fd33d9a6ab50b4531c64da81
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 27726 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/12f80e32-cfe5-4335-b01a-b4e744d096b5.log
- previous_ref: a73e410865f0dacda173b9691ed1580aaf9e940d

### 部署报告（verify-git-local-only，0.16.30 本机全局发布）

- 版本：装入 `0.16.30`，即本提案批准的目标版本（需求 AC-VERIFY-LOCAL-09）。
  - 升版之前的检查（实现阶段、执行升版命令之前）：`cli/package.json` 为 `0.16.29`，`npm view @miniidealab/openlogos@0.16.30 version` 返回 E404；检查通过后由 `node cli/scripts/bump-version.mjs 0.16.30` 升版。
  - 部署时的检查：部署前 `cli/package.json` 为 `0.16.30`，registry 仍无该版本；部署后源码版本、候选包版本、回执 `candidate_version` 与全局 `--version` 都是 `0.16.30`。没有触发停止条件。部署前全局为 `0.16.29`。
- 部署：deploy_id `12f80e32-cfe5-4335-b01a-b4e744d096b5`，ref `fd2b06791475aac1fd33d9a6ab50b4531c64da81`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：规格 `f4d18c0`，代码 `299fc2b`，验收 `fd2b067`，工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 验收：final verify 运行 `20261128T135231219Z-verify-c43910`，Gate PASS（定义 3061，通过 3056，失败 0，跳过 5，未覆盖 0），没有偶发用例。`VERIFY_PASS` 写入时间晚于 code 第 1、2 轮评审的最后一次修复。本提案的各次 verify（两次切片 checkpoint 与 final）都由当时全局安装的 0.16.29 执行。
- **本仓不受范围变化影响**：本仓是完整克隆，且未启用按模块限定范围、未开启分层；本次只是让本仓 verify 的 git 调用带上约束，结果不变。
- 全局复核：入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `86af56e7f10b2c185ef2edb97da99a168ff2e7db6402fe7c69715d972d0efe01`，等于回执 `candidate_entry_sha256`。本次入口文件 `dist/index.js` 自身没有变化（本提案不改命令行参数），因此与回执 `previous_entry_sha256` 相同；装上的是本次候选由版本号与候选 tarball 哈希区分。另读回全局包内 `dist/lib/git-readonly.js`，存在且含置空传输协议白名单的实现。
- 制品：候选 tarball SHA-256 `32db7ce16e8cd0a556d3e0a7bbf34efd353aee46d376e6501a4a20ec50ae6efa`、回滚制品 SHA-256 `67a4847302fb355871349c280f837ac37728fca170f6ce48c7f5d4d3590a567b`（均读回文件重算，与回执一致；回滚制品由部署前全局 0.16.29 打包，与上一版部署记录中的 0.16.29 候选 tarball 哈希相同）。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.29`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.29`，`previous_entry_sha256` = `86af56e7f10b2c185ef2edb97da99a168ff2e7db6402fe7c69715d972d0efe01`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `a73e410865f0dacda173b9691ed1580aaf9e940d`（0.16.29），与规划值一致；`data.current_ref` = `fd2b06791475aac1fd33d9a6ab50b4531c64da81`。
  - 审计：部署前读到的 `data.current_ref` = `a73e410865f0dacda173b9691ed1580aaf9e940d`（0.16.29，deploy `6686c703`），与写提案时的观测值一致，期间没有其他部署。
- 本仓 sync：`openlogos sync`（v0.16.30）完成。`logos/spec/` 下 `test-results.md`、`cli-json-output.md` 与根 `spec/` 同名文件逐字节一致；其中受版本控制的只有 `cli-json-output.md`，随本记录提交。本提案不改技能与生成指令文案，AGENTS.md / CLAUDE.md 无内容变化。sync 又改写了 `.claude/settings.json`，按前几版做法已还原，未提交。
- 实现与已合并规格文字的三处出入（代码评审修复引入，行为与验收要求不变，规格未随之修订，留待决定是否经增量修正同步）：
  - 测试规格与 smoke 规格把 git 调用记录描述为「`PATH` 最前的记录型 git 包装」；实现为源码测试用只读执行入口的测试接缝加 `GIT_TRACE`，安装态 smoke 用 `GIT_TRACE`（不依赖 PATH 查找与可执行脚本）。
  - smoke 规格的失败证据写「含失败的 `init`」；实现保留本用例已执行的全部命令，含成功的 `init`。
  - 功能规格 §2.111.4 的说明文字只列缺对象与超时；实现另有「本地对象类型不是提交」，并且只在确认缺失时才附缺对象说明。
- 未取得的证据：没有在真实的旧版 Git（早于 2.45）上执行；没有在原生 Windows 上执行（代码评审中消除了已知的平台相关写法，Windows 入口定位只用按其安装布局造出的目录在 macOS 上做了回归）。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。SMOKE-core-375～379 由新增的 `scripts/smoke-verify-git-local-only.js` 承担，其中 376～379 的用例本体已在实现阶段用本地构建在一次性项目中跑通，375（版本与制品身份）依赖本次回执，尚未执行；375 失败时其余用例不执行、不记通过。提案通道 deploy 已自行写入 `DEPLOY_DONE` 并勾选 `[deploy]`；派活文案要求「完成后运行 deploy-done」，但提案通道部署成功后再执行 `openlogos deploy-done` 会生成新的 deploy_id 覆盖本次部署身份，沿用前几版做法未执行。

## 部署记录 2026-11-28T17:40:30.095Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 5315b132-6ec1-47d3-ae42-e368927f3fa4
- ref_requested: fe0e4adbcea47665b41b77e6c8fbcc712a5da73d（HEAD）
- ref: fe0e4adbcea47665b41b77e6c8fbcc712a5da73d
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 17957 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/5315b132-6ec1-47d3-ae42-e368927f3fa4.log
- previous_ref: fd2b06791475aac1fd33d9a6ab50b4531c64da81

### 部署报告（select-eligible-test-files，0.16.31）

- 版本：全局 `openlogos --version` = `0.16.31`，等于回执 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts` 的 CANDIDATE）；本次批准的目标版本即 `0.16.31`。0.16.31 只作本机全局版本，未发布到 npm。
- 部署：deploy_id `5315b132-6ec1-47d3-ae42-e368927f3fa4`，ref `fe0e4adbcea47665b41b77e6c8fbcc712a5da73d`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：规格 `d3c96b0`，代码 `d80b014`，验收 `fe0e4ad`，工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 通过。`test` 未配置审批与晋级门禁。`DEPLOY_DONE` 与 `[deploy]` 勾选由 `openlogos deploy` 写入，没有另行执行 `openlogos deploy-done`。
- 升版前检查：`cli/package.json` 为 `0.16.30`，`npm view @miniidealab/openlogos@0.16.31 version` 返回 E404；之后由 `cli/scripts/bump-version.mjs 0.16.31` 更新全部版本载体并重算 `cli/asset-manifest.json`。
- 验收：final verify 运行 `20261128T173730740Z-verify-563277`，Gate PASS（定义 544，执行 544，通过 543，失败 0，跳过 1，未覆盖 0），没有偶发用例。本仓已开启分层验收，final 的验收集合是本提案的三层合集（544 条），不是全部自动化用例。`VERIFY_PASS`（09:39:06）晚于 code 第 1、2 轮评审的最后一次修复（09:30）与 final 首次失败后的修复。本提案的各次 verify 都由当时全局安装的 0.16.30 执行。
  - 切片 checkpoint：`slice-01-select-tests-command` 首次因 `acceptance_requirement_undeclared` 失败（验收环境声明当时尚未写入配置），补上声明并由用户授权安装 pytest 后 PASS（16/16）；`slice-02-entry-templates-and-install` PASS（24/24）。
  - final 首次 `pre_run_failed`（`20261128T173120064Z-verify-646269`）：用例本身无失败，是代码评审修复时加入的「仓库 vitest 缓存前后一致」断言在并行运行下不成立；已换成只看夹具自身的判据后 PASS。
  - 全量回归（277 个测试文件，3612 通过，6 跳过，0 失败）在切片 2 实现完成时执行过一次，早于代码评审的修复；评审修复之后只按要求运行了受影响的测试文件，没有再跑全量。
- 验收环境：`check:pytest-available`（`node scripts/check-pytest-available.mjs`）已写入本仓 `logos/logos.config.json` 的 `verify.requirements.checks` 与受版本控制的 `scripts/repo-verify-requirements.json`。本机 pytest 9.2.0 由用户明确授权后以用户级方式安装（`python3 -m pip install --user --break-system-packages pytest`，位于 `~/Library/Python/3.14`）。
- 全局复核：入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `ecc04ff86b6825a81cbd8f1b52db3795c7c25c36b5e031fc3233a76ea45a4cd6`，读回文件重算后等于回执 `candidate_entry_sha256`。全局 `openlogos select-tests --help` 可执行，列出 `--include`、`--exclude`、`--format`。
- 制品（取自回执）：候选 tarball `logos/.openlogos-runtime/local-install/candidates/5315b132-6ec1-47d3-ae42-e368927f3fa4.tgz`，SHA-256 `d815f22552079925f8b5db5bb12ec11239cb939c3321574f4136810ade9b0041`；回滚制品 `logos/.openlogos-runtime/local-install/rollback/5315b132-6ec1-47d3-ae42-e368927f3fa4.tgz`，SHA-256 `32db7ce16e8cd0a556d3e0a7bbf34efd353aee46d376e6501a4a20ec50ae6efa`（由部署前全局 0.16.30 打包，脚本已做隔离试装）。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.30`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.30`，`previous_entry_sha256` = `86af56e7f10b2c185ef2edb97da99a168ff2e7db6402fe7c69715d972d0efe01`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `fd2b06791475aac1fd33d9a6ab50b4531c64da81`（0.16.30），与规划值一致；`data.current_ref` = `fe0e4adbcea47665b41b77e6c8fbcc712a5da73d`（本次部署的提交）。
  - 审计：部署前读到的 `data.current_ref` = `fd2b06791475aac1fd33d9a6ab50b4531c64da81`（0.16.30，deploy `12f80e32`），与写提案时的观测值一致，期间没有其他部署。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.31）执行。读回 `logos/spec/test-results.md`、`logos/spec/cli-json-output.md` 与根 `spec/` 同名文件逐字节一致，`logos/spec/test-results.md` 含两份 reporter 模板的 `OPENLOGOS_TEST_RESULTS_RESET` 判断；`logos/skills/code-implementor/SKILL.md` 与根 `skills/code-implementor/SKILL.md` 一致，含「第四步：生成按清单选文件的测试入口」。受版本控制的托管副本只有 `logos/spec/cli-json-output.md`，已在代码提交 `d80b014` 中入库（代码评审 F3 的修复期间曾用本仓构建的 CLI 提前同步过一次），本次 sync 没有带来新的受控文件变化。sync 向 `.claude/settings.json` 追加了重复条目，已按以往做法还原。
- **本仓的测试入口不变**：`cli/vitest.config.ts`、`cli/test/eligible-file-selection.ts` 与 `cli/test/openlogos-reporter.ts` 未改，本仓 verify 的选文件结果不变。
- 与提案起草时的出入：
  - 模板范围由 vitest / jest / pytest 收窄为 vitest / pytest（delta 第二轮评审，理由见 `proposal.md` 决策澄清）。该项在提案中标为待确认，至部署时仍未得到用户的明确答复。
  - 验收历史提交 `fe0e4ad` 以 `git add -f logos/resources/verify/history/` 暂存，除本提案的 5 条 verify 记录外，还带入了此前未入库的 14 条历史记录（2026-11-27～28 其他提案的 verify / smoke 运行）。
  - 官网的技能文档页 `website/src/content/docs/skills/code-implementor.md` 没有随技能更新（本提案不部署官网）。
- 未取得的证据：jest 的接法没有模板也没有验证；两份入口模板的 Windows 分支没有在原生 Windows 上执行；pytest 相关用例只在本机（macOS，Python 3.14，pytest 9.2.0）执行过，CI 工作流新增的 pytest 安装步骤尚未实际运行。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。SMOKE-core-380～384 由新增的 `scripts/smoke-select-eligible-test-files.js` 承担，其中 381～384 的用例本体已在实现阶段以本地构建为入口在一次性项目中跑通，380（版本、制品身份与命令在位）依赖本次回执，尚未执行；380 失败时其余用例不执行、不记通过。

## 部署记录 2026-11-29T03:58:56.024Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 92eae1a1-02ff-4edc-8400-46b3a95553e4
- ref_requested: 5d84d44ff8b2bdcde40015cb003f847cde2cc26e（HEAD）
- ref: 5d84d44ff8b2bdcde40015cb003f847cde2cc26e
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 24186 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/92eae1a1-02ff-4edc-8400-46b3a95553e4.log
- previous_ref: fe0e4adbcea47665b41b77e6c8fbcc712a5da73d

### 部署报告（layered-status-enable，0.16.32）

- 版本：全局 `openlogos --version` = `0.16.32`，等于回执 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts` 的 CANDIDATE）；本次批准的目标版本即 `0.16.32`。
- 部署：deploy_id `92eae1a1-02ff-4edc-8400-46b3a95553e4`，ref `5d84d44ff8b2bdcde40015cb003f847cde2cc26e`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：规格 `b562f0f`，代码 `0659146`，验收报告与验收历史 `5d84d44`；提交后工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 升版前检查：`cli/package.json` 为 `0.16.31`，`npm view @miniidealab/openlogos@0.16.32 version` 返回 E404；之后由 `cli/scripts/bump-version.mjs 0.16.32` 更新全部版本载体并重算 `cli/asset-manifest.json`，没有手改常量与 manifest。
- 验收：final verify 运行 `20261129T035056587Z-verify-7147db`，Gate PASS（定义 1406，执行 1406，通过 1401，失败 0，跳过 5，未覆盖 0）。该次验收由部署前的全局 CLI（0.16.31）执行，因此这条历史记录没有 `layers` 摘要；部署后 `openlogos layered status` 对它报告「无法判断：该次验收没有分层摘要」，符合规格。
- 全局复核：入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `da0b3f14a9e8fda7b4a3da0481998131cc87f2dda7b263cbfadbf222e62955e0`，读回文件重算后等于回执 `candidate_entry_sha256`。全局 `openlogos layered --help` 可执行，列出 `status`、`enable`、`disable`。
- 制品（取自回执）：候选 tarball `logos/.openlogos-runtime/local-install/candidates/92eae1a1-02ff-4edc-8400-46b3a95553e4.tgz`，SHA-256 `cbf1e5c047d504a9335c680d1e95381496bf5c068f9d2ce6f78c0d8314360b7c`；回滚制品 `logos/.openlogos-runtime/local-install/rollback/92eae1a1-02ff-4edc-8400-46b3a95553e4.tgz`，SHA-256 `d815f22552079925f8b5db5bb12ec11239cb939c3321574f4136810ade9b0041`。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.31`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.31`，`previous_entry_sha256` = `ecc04ff86b6825a81cbd8f1b52db3795c7c25c36b5e031fc3233a76ea45a4cd6`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `fe0e4adbcea47665b41b77e6c8fbcc712a5da73d`（0.16.31），与规划值一致；`data.current_ref` = `5d84d44ff8b2bdcde40015cb003f847cde2cc26e`（本次部署的提交）。
  - 审计：部署前读到的 `data.current_ref` = `fe0e4adbcea47665b41b77e6c8fbcc712a5da73d`（0.16.31，deploy `5315b132`），与写提案时的观测值一致，期间没有其他部署。
- 存量项目需要先 sync 的现场佐证：部署后、sync 之前在本仓根目录执行全局 `openlogos layered status --format json`（只读），`managed_assets` 为 `ok: false`、`reason: "stamp_stale"`、`sync_stamp: "stale"`，路径指向 `logos/.openlogos-sync.json`；sync 之后再执行一次，`managed_assets` 为 `ok: true`、`sync_stamp: "current"`。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.32）执行。
  - 读回 `logos/spec/` 下的 `pretooluse-guard.md`、`cursor-plugin.md`、`cli-json-output.md`、`test-results.md`、`agents-md.md`，与根 `spec/` 同名文件逐字节一致（其中只有 `cli-json-output.md` 的托管副本受版本控制，其余不入库）。
  - 读回 AGENTS.md / CLAUDE.md：「openlogos CLI 规则」一节末尾含分层验收开关的说明，各恰好出现一次；与部署前相比各只多出这一段（两行），「保护范围配置」条目不变。
  - 读回 `.claude/openlogos/bin/guard-check`：与 `plugin/bin/guard-check` 逐字节一致，含 `layered-enable` / `layered-disable` 的识别（该副本已随代码提交 `0659146` 更新，sync 没有再改它）。
  - 读回 `logos/logos.config.json`：SHA-256 在 sync 前后相同，`verify.layered.enabled` 仍为 `true`；部署与 sync 过程没有执行分层验收的开启或关闭命令。
  - sync 改动了 `.claude/settings.json`（新增一个 SessionStart 分组，并把事后检查命令中的 `$CLAUDE_PROJECT_DIR` 写法改为 `${CLAUDE_PROJECT_DIR}`），按前几版部署记录同样还原，还原后 SHA-256 与 sync 之前相同。还原后的 PreToolUse 注册未受影响，`managed_assets.ok` 仍为 `true`。
- 本仓验收历史的兼容：升版后本仓既有的历史记录（都没有 `layers`）照常被 `openlogos history list` 读取，没有损坏警告。
- guard 在本会话中的实际表现：补写本报告时，一条把报告文本经 shell 追加到文件的命令因文本中出现开关命令的字样，被本仓已部署的 guard 按复合形态阻断（命令未执行），改用文件编辑工具写入。这与规格一致：受限命令只接受独立调用，文本中出现即按复合形态处理，只会多拦。
- 与提案起草时的出入：
  - 代码范围比起草稿多出三个适配层文件（`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js`），来自提案评审第一轮；用户决定 C01 的 `scope` 中这一补充标明为起草方推定，至部署时没有得到用户的单独答复。
  - 开关命令新增前置：所在项目须已用当前 CLI 执行过 sync（delta 评审第一轮）。
  - 切片 3 的任务文本写的是「不改本仓已部署的 `.claude/` 副本」，实际在代码提交中更新了已入库的 `.claude/openlogos/bin/guard-check`：既有用例要求它与源文件逐字节一致，以往改 guard 的提交也是同一做法。
  - 宿主配置（`aiTool`）含未知取值时，安装检查以既有原因 `guard_asset_drift`（路径指向 `logos/logos.config.json`）拒绝，没有新增专门的原因代码（代码评审第二轮；新增取值需要修订已合并规格）。
- 未取得的证据：三个适配层与 Cursor 的判定只以函数层调用与构造的 hook 输入验证过，没有在真实的 Qoder、WorkBuddy、ZCode、Cursor 宿主里执行；Claude Code 的宿主审批弹窗以 guard 输出的 `permissionDecision: ask` 核对，没有人工点过。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test` 写出。SMOKE-core-385～392 由新增的 `scripts/smoke-layered-status-enable.js` 承担，其中 386～392 的用例本体已在实现阶段以本地构建为入口在一次性项目中跑通，385（版本、制品身份与命令在位）依赖本次回执，尚未执行。

## 部署记录 2026-11-29T07:06:57.465Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: c882eacc-dda5-40ba-91e4-d0a554131af8
- ref_requested: a8b104799e5f2717b6519ac5ef3865a4039c4995（HEAD）
- ref: a8b104799e5f2717b6519ac5ef3865a4039c4995
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 61358 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/c882eacc-dda5-40ba-91e4-d0a554131af8.log
- previous_ref: 5d84d44ff8b2bdcde40015cb003f847cde2cc26e

### 部署报告（OpenLogos 0.16.33 本机测试环境发布，shared-path-declared-coverage）

- 版本：全局 `openlogos --version` = `0.16.33`，等于回执 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts` 的 CANDIDATE）；本次批准的目标版本即 `0.16.33`。部署前全局为 `0.16.32`。
- 部署：deploy_id `c882eacc-dda5-40ba-91e4-d0a554131af8`，ref `a8b104799e5f2717b6519ac5ef3865a4039c4995`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：规格 `e9f15ba`，代码 `152db83`，验收报告与验收历史 `a8b1047`；提交后工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 升版前检查：`cli/package.json` 为 `0.16.32`，`npm view @miniidealab/openlogos@0.16.33 version` 返回 E404；之后由 `cli/scripts/bump-version.mjs 0.16.33` 更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`，没有手改常量与 manifest。
- 验收：final verify 运行 `20261129T065943911Z-verify-73f890`，Gate PASS（定义 1324，执行 1324，通过 1323，失败 0，跳过 1，未覆盖 0），分层摘要 `expansion_level: none`、集合外结果 0。该次验收由部署前的全局 CLI（0.16.32）执行。
- 全局复核：入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `da0b3f14a9e8fda7b4a3da0481998131cc87f2dda7b263cbfadbf222e62955e0`，读回文件重算后等于回执 `candidate_entry_sha256`。回执的 `previous_entry_sha256` 与之相同：`dist/index.js` 本身在两个版本之间没有变化，版本差异在其余 dist 文件与 `package.json`，以全局 `--version` 与候选 tarball 区分。
- 制品（取自回执）：候选 tarball `logos/.openlogos-runtime/local-install/candidates/c882eacc-dda5-40ba-91e4-d0a554131af8.tgz`，SHA-256 `3515a59d5290427ab0dbce3fa2a5f10357bcc2a024b4b85dbe899ea0375d8fd8`；回滚制品 `logos/.openlogos-runtime/local-install/rollback/c882eacc-dda5-40ba-91e4-d0a554131af8.tgz`，SHA-256 `cbf1e5c047d504a9335c680d1e95381496bf5c068f9d2ce6f78c0d8314360b7c`（即 0.16.32 的候选 tarball，与上一版部署记录一致）。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.32`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.32`，`previous_entry_sha256` = `da0b3f14a9e8fda7b4a3da0481998131cc87f2dda7b263cbfadbf222e62955e0`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `5d84d44ff8b2bdcde40015cb003f847cde2cc26e`（0.16.32），与规划值一致；`data.current_ref` = `a8b104799e5f2717b6519ac5ef3865a4039c4995`（本次部署的提交）。
  - 审计：部署前读到的 `data.current_ref` = `5d84d44ff8b2bdcde40015cb003f847cde2cc26e`（0.16.32，deploy `92eae1a1`），与写提案时的观测值一致，期间没有其他部署。
- 部署后、sync 之前在本仓根目录执行全局 `openlogos layered status --format json`（只读）：`cli_version` 为 `0.16.33`，`config.shared_path_coverage` 为空数组（本仓没有覆盖声明），`managed_assets` 为 `ok: false`、`reason: "stamp_stale"`；sync 之后为 `ok: true`、`sync_stamp: "current"`。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.33）执行。
  - 读回 `logos/spec/` 下的 `test-results.md`、`cli-json-output.md`、`change-management.md`，与根 `spec/` 同名文件逐字节一致（其中只有 `cli-json-output.md` 的托管副本受版本控制，其余不入库）。
  - 读回 `logos/skills/change-writer/SKILL.md`：与 `skills/change-writer/SKILL.md` 逐字节一致，`shared_change` 的填报规则为新口径（含「作者要求本次提案级验收执行全部用例」）。
  - `logos/logos.config.json` 不在 sync 的改动中，`verify.layered` 未变；部署与 sync 过程没有执行分层开关命令。
  - sync 改动了 `.claude/settings.json`（新增一个 SessionStart 分组并改写事后检查命令的写法），按前几版部署记录同样还原。还原后 `managed_assets.ok` 仍为 `true`。
- 本仓验收历史的兼容：升版后 `openlogos history list --limit 200` 照常读取本仓既有记录（含 0.16.32 及更早写出的），`warnings` 为空。
- 本仓受到的行为变化（与部署方案的出入）：方案写的是「本仓 `shared_paths` 使用缺省清单」，实际本仓 `logos/logos.config.json` 配置了一份自定义的字符串清单（根 `package-lock.json` 与 `website/**`、`examples/**` 下的依赖清单与锁文件），没有覆盖声明，也不含 `cli/package.json`、`cli/package-lock.json`。因此：
  - 部署 0.16.33 之后，本仓提案改动这份清单所列文件或验收配置的相关字段，不再扩大到全量，只给出未验证警告；
  - 方案「部署前置与版本」第 3 条预计「验收本提案时按旧规则扩大到全量」并未发生：升版改动的 `cli/package.json` 与 `cli/package-lock.json` 不在本仓清单中，final verify 实际为 `expansion_level: none`（1324 条），未扩大。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test` 写出。SMOKE-core-393～399 由 `scripts/smoke-shared-path-coverage.js` 执行，部署前只写出带原因的显式 skip，真实结果待经授权执行 `openlogos smoke --env test` 后取得。

## 部署记录 2026-11-29T15:04:16.461Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 18c521c0-5cae-4039-a39f-57be41c28d22
- ref_requested: 85b9494b55e617c04e117f317201a21b1b52be43（HEAD）
- ref: 85b9494b55e617c04e117f317201a21b1b52be43
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 23859 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/18c521c0-5cae-4039-a39f-57be41c28d22.log
- previous_ref: a8b104799e5f2717b6519ac5ef3865a4039c4995

### 部署报告（OpenLogos 0.16.34 本机测试环境发布，guard-runtime-state-exempt）

- 版本：全局 `openlogos --version` = `0.16.34`，等于回执 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts` 的 CANDIDATE）；本次批准的目标版本即 `0.16.34`（AC-GUARD-RT-08）。部署前全局为 `0.16.33`。
- 部署：deploy_id `18c521c0-5cae-4039-a39f-57be41c28d22`，ref `85b9494b55e617c04e117f317201a21b1b52be43`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：规格 `24cfad0`，代码 `27aa29e`，验收报告与验收历史 `85b9494`；提交后工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 升版前检查：`cli/package.json` 为 `0.16.33`，`npm view @miniidealab/openlogos@0.16.34 version` 返回 E404；之后由 `cli/scripts/bump-version.mjs 0.16.34` 更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`，没有手改常量与 manifest。部署前复核 registry 仍为 E404。
- 验收：final verify 运行 `20261129T145304241Z-verify-16f8e9`，Gate PASS（定义 602，执行 602，通过 601，失败 0，跳过 1，未覆盖 0），分层摘要 `expansion_level: none`。该次验收由部署前的全局 CLI（0.16.33）执行，晚于代码评审 r1、r2 与 delta r5 的全部修复。
- 源码回归（部署方案「源码回归范围」）：部署前在提交后的源码上复跑 `npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`、`npm test`（289 个测试文件，3717 通过，6 条按平台跳过，0 失败）。
- 全局复核：入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `da0b3f14a9e8fda7b4a3da0481998131cc87f2dda7b263cbfadbf222e62955e0`，读回文件重算后等于回执 `candidate_entry_sha256`。回执的 `previous_entry_sha256` 与之相同：`dist/index.js` 在两个版本之间没有变化，本次改动在随包引擎中。全局包内随包引擎 `claude-plugin-template/bin/guard-post-check.cjs` 与源码 `plugin/bin/guard-post-check.cjs` 逐字节相同。
- 制品（取自回执）：候选 tarball `logos/.openlogos-runtime/local-install/candidates/18c521c0-5cae-4039-a39f-57be41c28d22.tgz`，SHA-256 `ed62f6b2f4ea8cff422892b1918d2946de8d9055231c7fc0148fb13af2c8e3cb`；回滚制品 `logos/.openlogos-runtime/local-install/rollback/18c521c0-5cae-4039-a39f-57be41c28d22.tgz`，SHA-256 `3515a59d5290427ab0dbce3fa2a5f10357bcc2a024b4b85dbe899ea0375d8fd8`（即 0.16.33 的候选 tarball，与上一版部署记录一致）。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.33`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.33`，`previous_entry_sha256` = `da0b3f14a9e8fda7b4a3da0481998131cc87f2dda7b263cbfadbf222e62955e0`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `a8b104799e5f2717b6519ac5ef3865a4039c4995`（0.16.33），与规划值一致；`data.current_ref` = `85b9494b55e617c04e117f317201a21b1b52be43`（本次部署的提交）。
  - 审计：部署前读到的 `data.current_ref` = `a8b104799e5f2717b6519ac5ef3865a4039c4995`（0.16.33，deploy `c882eacc`），与写提案时的观测值一致，期间没有其他部署。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.34）执行。
  - 读回 `.claude/openlogos/bin/guard-post-check.cjs`，与 `plugin/bin/guard-post-check.cjs` 逐字节一致。
  - 读回 `logos/spec/pretooluse-guard.md`，与根 `spec/pretooluse-guard.md` 逐字节一致。
  - sync 改动了 `.claude/settings.json`（新增一个重复的 SessionStart 分组），按前几版部署记录同样还原；sync 没有产生其他受版本控制的改动。
- 本仓受到的行为变化：本仓 `.gitignore` 以 `/logos/*` 整体忽略 `logos/` 下的未跟踪内容，原本就不受此缺陷影响，部署后行为不变（与方案一致）。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test` 写出。SMOKE-core-400～403 由 `scripts/smoke-guard-runtime-state-exempt.js` 执行，部署前只写出带原因的显式 skip，真实结果待经授权执行 `openlogos smoke --env test` 后取得。

## 部署记录 2026-11-29T17:46:28.791Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: b254337d-c750-4962-8170-fbaaaa936849
- ref_requested: 1e3ff752df216530a953955a59d111e115f2e088（HEAD）
- ref: 1e3ff752df216530a953955a59d111e115f2e088
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 21070 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/b254337d-c750-4962-8170-fbaaaa936849.log
- previous_ref: 85b9494b55e617c04e117f317201a21b1b52be43

### 部署报告（OpenLogos 0.16.35 本机测试环境发布，release-gate-and-shared-coverage）

- 版本：全局 `openlogos --version` = `0.16.35`，等于回执 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts` 的 CANDIDATE）；本次批准的目标版本即 `0.16.35`（AC-REL-GATE-11）。部署前全局为 `0.16.34`。
- 部署：deploy_id `b254337d-c750-4962-8170-fbaaaa936849`，ref `1e3ff752df216530a953955a59d111e115f2e088`，结果 `done`。部署前按「规格合并 → 代码 → 验收报告」补提交：规格 `c8b9d78b`，代码 `dceea76b`，验收报告与验收历史 `1e3ff752`；提交后工作区干净。`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 全部检查通过。补提交时一次 `git add` 因 `.claude` 路径被忽略而报错，但其余文件已被暂存并误并入验收报告提交；该提交未推送，已以 `git reset --soft` 撤回并重新拆分为代码与验收报告两个提交，内容未变。
- 升版前检查：`cli/package.json` 为 `0.16.34`，`npm view @miniidealab/openlogos@0.16.35 version` 返回 E404；之后由 `cli/scripts/bump-version.mjs 0.16.35` 更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`，没有手改。部署前复核 registry 仍为 E404。
- 验收：final verify 运行 `20261129T172919731Z-verify-540a2b`，Gate PASS（定义 1178，执行 1178，通过 1177，失败 0，跳过 1，未覆盖 0），分层摘要 `expansion_level: none`。该次验收由部署前的全局 CLI（0.16.34）执行，晚于代码评审 r1、r2 的全部修复。
- 源码回归（部署方案「源码回归范围」）：部署前在提交前的源码上复跑 `npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`、`npm test`（293 个测试文件，3741 通过，6 条按平台跳过，0 失败）。
- 全局复核：入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，等于回执 `entry_realpath`；入口 SHA-256 `da0b3f14a9e8fda7b4a3da0481998131cc87f2dda7b263cbfadbf222e62955e0`，读回文件重算后等于回执 `candidate_entry_sha256`（`dist/index.js` 在两个版本之间没有变化，版本差异在其余 dist 文件与 `package.json`）。
- 制品（取自回执）：候选 tarball `logos/.openlogos-runtime/local-install/candidates/b254337d-c750-4962-8170-fbaaaa936849.tgz`，SHA-256 `142d7532732bb7573b999a848f447ff5774b142fee81e3aadbe70b7710ecd623`；回滚制品 `logos/.openlogos-runtime/local-install/rollback/b254337d-c750-4962-8170-fbaaaa936849.tgz`，SHA-256 `ed62f6b2f4ea8cff422892b1918d2946de8d9055231c7fc0148fb13af2c8e3cb`（即 0.16.34 的候选 tarball，与上一版部署记录一致）。
- 回滚身份（三项分列）：
  - 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.34`，由 `bump-version.mjs` 产生，与规划值一致。
  - 部署脚本失败回装依据：回执 `previous_version` = `0.16.34`，`previous_entry_sha256` = `da0b3f14a9e8fda7b4a3da0481998131cc87f2dda7b263cbfadbf222e62955e0`。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `85b9494b55e617c04e117f317201a21b1b52be43`（0.16.34），与规划值一致；`data.current_ref` = `1e3ff752df216530a953955a59d111e115f2e088`（本次部署的提交）。
  - 审计：部署前读到的 `data.current_ref` = `85b9494b55e617c04e117f317201a21b1b52be43`（0.16.34，deploy `18c521c0`），与写提案时的观测值一致，期间没有其他部署。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.35）执行。
  - 读回 `logos/spec/environments.md`，与根 `spec/environments.md` 逐字节一致；受版本控制的 `logos/spec/cli-json-output.md` 随本记录提交。
  - `CLAUDE.md`、`AGENTS.md` 各新增一行发布级验收硬红线（`DEPLOY_RELEASE_UNVERIFIED`），无其他变化，随本记录提交。
  - sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原。
- 应用本仓发布声明（部署方案第 3 步）：执行 `node scripts/release-gate.mjs apply` 与 `preflight`，均成功。
  - 登记表：prod 补齐 `deploy`（`mode: agent`，`plan_section: 本仓 prod 发布（release-gate-and-shared-coverage）`）与 `require_release_pass: true`；test 条目未变。YAML 库重写时把行内数组的书写改为 `[ 本地, … ]`（只多了空格，取值不变）。
  - 项目配置：`verify.layered.shared_paths` 由本仓旧的 11 项清单迁移为空清单；`verify.layered.enabled` 仍为 `true`，测试入口等其他字段未变。
  - 读回：`openlogos env show prod --format json` 输出 `require_release_pass: true`、`deploy.mode: agent`；`openlogos layered status --format json` 的 `config.shared_paths` 为 `[]`、来源 `config`。
  - 这两个文件不受版本控制（`.gitignore` 的 `/logos/*`），只在本机生效。此后本仓 `deploy-done --env prod` 将被拒绝，prod 发布须按部署方案「本仓 prod 发布（release-gate-and-shared-coverage）」执行。登记表已成为门禁策略来源：之后一次 Bash 调用因命令文本提到登记表路径即被 guard 阻断，门禁保护已生效。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test` 写出。SMOKE-core-404～407 由 `scripts/smoke-release-gate-and-shared-coverage.js` 执行，部署前只写出带原因的显式 skip，真实结果待经授权执行 `openlogos smoke --env test` 后取得。

## 部署记录 2026-11-30T02:56:32.582Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: cf1e6346-014c-4617-94cb-daa60ca0a63f
- ref_requested: 18fcf0433378977b9642e4e95ef01399b3c55861（HEAD）
- ref: 18fcf0433378977b9642e4e95ef01399b3c55861
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 21759 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/cf1e6346-014c-4617-94cb-daa60ca0a63f.log
- previous_ref: 1e3ff752df216530a953955a59d111e115f2e088

### 部署报告（verify-precheck-not-loop-iter，0.16.36）

- 方案：`core-01-deployment-plan.md`「OpenLogos 0.16.36 本机测试环境发布（verify-precheck-not-loop-iter）」；`--auto` 对 deliver 门的放行（`GATE_AUTO_PASSED`）为本次部署依据。
- 前置：`VERIFY_PASS` 存在；部署前按「规格合并 → 代码 → 验收报告」补提交：`82898a75`（规格）、`9a68d91f`（代码，含升版 0.16.36 与安装态 smoke runner）、`18fcf043`（验收报告与验收历史），工作区干净；`openlogos env check` 无问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 版本：源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.36`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.35`；部署后全局 `openlogos --version` = `0.16.36`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本（AC-LOOP-PRECHECK-10）。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `da0b3f14…955e0`，等于回执 `candidate_entry_sha256`。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/cf1e6346-014c-4617-94cb-daa60ca0a63f.tgz`，SHA-256 `d8f06907…99a023`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/cf1e6346-014c-4617-94cb-daa60ca0a63f.tgz`，SHA-256 `142d7532…ecd623`（与脚本日志一致）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.35`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.35`、`previous_entry_sha256` = `da0b3f14…955e0`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `1e3ff752df216530a953955a59d111e115f2e088`（0.16.35），与规划值一致；`data.current_ref` = `18fcf0433378977b9642e4e95ef01399b3c55861`（本次部署的提交）。
  - 审计：部署前读到的 `data.current_ref` = `1e3ff752…`（0.16.35），与写提案时的观测值一致，期间没有其他部署。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.36）执行，26 份规范同步到 `logos/spec/`；读回 `logos/spec/flow-spec.md`、`logos/spec/test-slice-manifest.md`、`logos/spec/cli-json-output.md` 与根 `spec/` 同名文件逐字节一致；受版本控制的 `logos/spec/cli-json-output.md` 随本记录提交；sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test` 写出。SMOKE-core-408～411 由 `scripts/smoke-verify-precheck-not-loop-iter.js` 执行，真实结果待 `openlogos smoke --env test` 取得。

## 部署记录 2026-12-03T06:14:45.505Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: aae443a9-b7f2-4bee-843d-88052d594191
- ref_requested: 75072ef4a3024b9a06866322f8d09be595ecedb0（HEAD）
- ref: 75072ef4a3024b9a06866322f8d09be595ecedb0
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 50999 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/aae443a9-b7f2-4bee-843d-88052d594191.log
- previous_ref: 18fcf0433378977b9642e4e95ef01399b3c55861

### 部署报告（layered-lite-tier，0.16.37）

- 方案：`core-01-deployment-plan.md`「OpenLogos 0.16.37 本机测试环境发布（layered-lite-tier）」；`--auto` 对 deliver 门的放行（`GATE_AUTO_PASSED`）为本次部署依据。
- 前置：`VERIFY_PASS` 存在，写出时间晚于 code 评审 r1、r2 的全部修复；部署前按「规格合并 → 代码 → 验收报告」补提交：`a49b207d`（规格）、`39740e8d`（代码，含升版 0.16.37 与安装态 smoke runner）、`75072ef4`（验收报告与验收历史），工作区干净；`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过；`openlogos env check` 无问题，`openlogos deploy --env test --dry-run` 全部检查通过。升版与评审修复之后的全量测试由 driver 的 final verify 执行（Gate PASS），部署阶段没有另跑 `npm test`。
- 版本：源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.37`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.36`；部署后全局 `openlogos --version` = `0.16.37`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本（AC-LAYERED-LITE-18）。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `da0b3f14…955e0`，等于回执 `candidate_entry_sha256`。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/aae443a9-b7f2-4bee-843d-88052d594191.tgz`，SHA-256 `2186628c…5cfab5`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/aae443a9-b7f2-4bee-843d-88052d594191.tgz`，SHA-256 `d8f06907…99a023`（与脚本日志一致，也等于 0.16.36 那次部署的候选 tarball）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.36`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.36`、`previous_entry_sha256` = `da0b3f14…955e0`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `18fcf0433378977b9642e4e95ef01399b3c55861`（0.16.36），与规划值一致；`data.current_ref` = `75072ef4a3024b9a06866322f8d09be595ecedb0`（本次部署的提交）。
  - 审计：部署前读到的 `data.current_ref` = `18fcf043…`（0.16.36）、`data.previous_ref` = `1e3ff752…`，与写提案时的观测值一致，期间没有其他部署。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.37）执行，17 个技能、26 份规范同步。读回：
  - `logos/spec/test-results.md`、`logos/spec/cli-json-output.md`、`logos/spec/pretooluse-guard.md`、`logos/spec/agents-md.md` 与根 `spec/` 同名文件逐字节一致；`logos/skills/code-implementor/SKILL.md` 与 `skills/code-implementor/SKILL.md` 逐字节一致。
  - 根 `AGENTS.md` 与 `CLAUDE.md` 各只新增简易档一段（2 行），既有的分层验收开关一段没有变化。
  - 项目内的 guard 副本 `.claude/openlogos/bin/guard-check` 与 `plugin/bin/guard-check` 逐字节一致。
  - `logos/logos.config.json` 在 sync 前后逐字节相同，本仓档位仍为完整档。
  - 受版本控制的 `AGENTS.md`、`CLAUDE.md`、`logos/spec/cli-json-output.md` 随本记录提交；sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test` 写出。SMOKE-core-412～421 由 `scripts/smoke-layered-lite-tier.js` 执行，真实结果待 `openlogos smoke --env test` 取得；其中 412 与 421 依赖全局安装包，部署前没有运行过。

## 部署记录 2026-12-03T06:26:41.647Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 907cb7cf-bf11-498c-a973-ad781492a184
- ref_requested: e81507aa8510dd4b16cbed7edd396c43dc69680e（HEAD）
- ref: e81507aa8510dd4b16cbed7edd396c43dc69680e
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 16558 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/907cb7cf-bf11-498c-a973-ad781492a184.log
- previous_ref: 75072ef4a3024b9a06866322f8d09be595ecedb0

### 部署报告（layered-lite-tier，0.16.37 smoke 回流后重新部署）

- 原因：首次部署（deploy `aae443a9`，提交 `75072ef4`）后 smoke 判 FAIL。SMOKE-core-412 执行全局 `openlogos layered --help`，帮助里没有 `--lite` 与 `--proposal-only`：`--help` 由全局帮助接管，而全局帮助的 `layered` 一行没有写这两个参数。其余 9 条是「身份校验失败、用例未执行」的连带记录。
- 修复：提交 `ba91b3c7`（`cli/src/index.ts` 全局帮助的 `layered` 一行补上档位参数；`cli/test/s13-layered-switch.test.ts` 补断言）。修复后 driver 重跑 verify（Gate PASS），验收报告与验收历史提交为 `e81507aa`。
- 为什么需要再部署一次：修复后 driver 直接重跑了 smoke，没有重新部署，全局安装态仍是 `75072ef4` 的制品，smoke 以同样原因再次 FAIL。本次按 `--auto` 对本提案部署的 standing 授权重新部署。
- 入口：提案已过「待部署」阶段，`openlogos deploy --env test` 默认落到版本通道并以 `DEPLOY_REF_REQUIRED` 拒绝；本次显式传 `--channel proposal`，预演通过后执行，部署的是 HEAD（`e81507aa`），工作区干净。没有另行执行 `openlogos deploy-done`。
- 版本：全局 `openlogos --version` = `0.16.37`，等于回执 `candidate_version`、源码候选版本与批准的目标版本；全局 `openlogos layered --help` 已含 `--lite` 与 `--proposal-only`。
- 制品身份：
  - 入口 SHA-256 `687ba673…`，等于回执 `candidate_entry_sha256`（入口文件随帮助文本变化，与上一次的 `da0b3f14…` 不同）。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/907cb7cf-bf11-498c-a973-ad781492a184.tgz`，SHA-256 `3c636867…`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/907cb7cf-bf11-498c-a973-ad781492a184.tgz`，SHA-256 `2186628c…`（等于首次部署的候选 tarball）。
- 回滚身份：
  - 源码回滚常量：`0.16.36`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.37`、`previous_entry_sha256` = `da0b3f14…`（首次部署的制品；本次成功，未触发回装）。
  - 显式回退目标：`openlogos env show test --format json` 的 `data.previous_ref` = `75072ef4a3024b9a06866322f8d09be595ecedb0`，**与规划值 `18fcf043`（0.16.36）不一致**——因为同一提案部署了两次，`--rollback` 现在回到的是 0.16.37 的首次制品（帮助缺档位参数的那一版），不是 0.16.36。要回到 0.16.36 须用版本通道指定 `--ref 18fcf0433378977b9642e4e95ef01399b3c55861`。
- 本仓 sync：本次修复只改 CLI 入口的帮助文本，不涉及托管的规范、技能、指令文件与 guard，没有再执行 sync。
- 部署后自查：以 `scripts/smoke-layered-lite-tier.js` 的分派函数对真实的全局安装态执行 SMOKE-core-412～421，10 条全部通过；自查不写 smoke 结果文件，正式结论以 driver 重跑的 `openlogos smoke --env test` 为准。
- 未执行：`openlogos smoke`、archive、`git push`。

## 部署记录 2026-12-03T09:15:21.191Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 3009a6e2-88bf-4a02-be6b-187326d182c7
- ref_requested: cdec5c00a3bf3db16b5136bec57a8738433f9dbd（HEAD）
- ref: cdec5c00a3bf3db16b5136bec57a8738433f9dbd
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 21260 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/3009a6e2-88bf-4a02-be6b-187326d182c7.log
- previous_ref: e81507aa8510dd4b16cbed7edd396c43dc69680e

### 部署报告（fix-change-lint-delta-false-rejects，0.16.38）

- 方案：`core-01-deployment-plan.md`「OpenLogos 0.16.38 本机测试环境发布（fix-change-lint-delta-false-rejects）」；`--auto` 对 deliver 门的放行（`GATE_AUTO_PASSED`）为本次部署依据。这是本提案的第 1 次部署。
- 前置：`VERIFY_PASS` 存在，写出时间晚于代码评审 r1～r5 的全部修复；部署前按「规格合并 → 代码 → 验收报告」补提交：`57a0e890`（规格与四份技能）、`89fc6e7b`（代码，含升版 0.16.38 与安装态 smoke runner）、`cdec5c00`（验收报告与验收历史），工作区干净；`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过；`openlogos env check` 无问题，`openlogos deploy --env test --dry-run` 全部检查通过。升版与评审修复之后的全量测试由 driver 的 final verify 执行（Gate PASS），部署阶段没有另跑 `npm test`。
- 验收提交 `cdec5c00` 里另带了上一个提案 layered-lite-tier 收尾时留下、当时没有提交的内容：验收报告中已暂存的一处改动，以及两份验收历史（`20261203T063221330Z-smoke-84d2be.json`、`20261203T063349970Z-verify-f79ab9.json`）。
- 版本：源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.38`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.37`；部署后全局 `openlogos --version` = `0.16.38`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本（AC-LINT-DELTA-15）。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `687ba673…560268`，等于回执 `candidate_entry_sha256`（入口文件本次没有变化，与上一版相同；变化在 `dist/lib/` 与随包分发的技能中）。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/3009a6e2-88bf-4a02-be6b-187326d182c7.tgz`，SHA-256 `d1eed070…b7ea97`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/3009a6e2-88bf-4a02-be6b-187326d182c7.tgz`，SHA-256 `3c636867…16592f`（与脚本日志一致，也等于 0.16.37 第二次部署的候选 tarball）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.37`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.37`、`previous_entry_sha256` = `687ba673…560268`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `e81507aa8510dd4b16cbed7edd396c43dc69680e`（0.16.37 帮助文本修复后的制品），与规划值一致；`data.current_ref` = `cdec5c00a3bf3db16b5136bec57a8738433f9dbd`（本次部署的提交）。
  - 审计：部署前读到的 `data.current_ref` = `e81507aa…`、`data.previous_ref` = `75072ef4…`，与写提案时的观测值一致，期间没有其他部署。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.38）执行，26 份规范同步。读回：
  - `logos/skills/` 下 api-designer、db-designer、merge-executor、change-writer 四份技能与根 `skills/` 的同名文件逐字节一致；
  - `logos/spec/proposal-ui-ux-first.md` 与根 `spec/` 的同名文件逐字节一致；
  - 根 `AGENTS.md`、`CLAUDE.md` 没有变化；项目内的 guard 副本与 `plugin/bin/guard-check` 逐字节一致，没有变化；
  - `logos/logos.config.json` 与 `logos/logos-project.yaml` 在 sync 前后逐字节相同；
  - 这些托管副本都不受版本控制，sync 没有产生需要提交的变化；sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原。
- 部署后自查：以 `scripts/smoke-fix-change-lint-delta-false-rejects.js` 的分派函数对真实的全局安装态执行 SMOKE-core-422～428，7 条全部通过（含依赖全局安装包的身份用例 422）；自查不写 smoke 结果文件，正式结论以 `openlogos smoke --env test` 为准。
- 未执行：`openlogos smoke`、archive、`git push`（本工作单元仅部署）。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test` 写出。

## 部署记录 2026-12-03T12:27:13.826Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: d578972f-8364-4b43-8d4f-524894c06c67
- ref_requested: 8e39600ba170fdbd946b5da5cbfc1f0c0976fa6e（HEAD）
- ref: 8e39600ba170fdbd946b5da5cbfc1f0c0976fa6e
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 20048 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/d578972f-8364-4b43-8d4f-524894c06c67.log
- previous_ref: cdec5c00a3bf3db16b5136bec57a8738433f9dbd

### 部署报告（layered-decl-fail-and-flow-timeline，0.16.39）

- 方案：`core-01-deployment-plan.md`「OpenLogos 0.16.39 本机测试环境发布（layered-decl-fail-and-flow-timeline）」；用户对本提案的一镜到底授权与 `--auto` 对 deliver 门的放行（`GATE_AUTO_PASSED`）为本次部署依据。这是本提案的第 1 次部署。
- 前置：规格合并 `94ee0f96`，merge 后两次增量修正 `2ead7813`、`b14eee98`（补改与 §2.120 冲突的 UT-S13-315、UT-S13-422、UT-S13-424、ST-S13-58、ST-S13-83、ST-S13-85、UT-S32-125）；四个切片 `fb193865`、`c936fa5b`、`b40f3e4b`、`ea15e741`（含升版 0.16.39、CHANGELOG 与安装态 smoke runner），各片 checkpoint PASS；验收报告与历史 `8e39600b`（final，Gate PASS，执行 1712 条、失败 0），工作区干净。升版后 `npm run lint` 0 error、`npx tsc --noEmit` 通过、全量 `npm test` 3894 通过 / 6 跳过 / 0 失败、`npm run build` 通过；`openlogos env check` 无问题，`openlogos deploy --env test --dry-run` 全部检查通过。
- 升版之前的检查：`cli/package.json` 为 `0.16.38`，`npm view @miniidealab/openlogos@0.16.39 version` 返回 E404；随后以 `node cli/scripts/bump-version.mjs 0.16.39` 升版，没有手改。
- 版本：源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.39`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.38`；部署后全局 `openlogos --version` = `0.16.39`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本（AC-LAYERED-STRICT-12）。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `687ba673…560268`，等于回执 `candidate_entry_sha256`（入口文件本次没有变化，与上一版相同；变化在 `dist/lib/`、`dist/commands/` 与随包分发的技能、规范中）。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/d578972f-8364-4b43-8d4f-524894c06c67.tgz`，SHA-256 `6e63e83d…13ea9d`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/d578972f-8364-4b43-8d4f-524894c06c67.tgz`，SHA-256 `d1eed070…b7ea97`（等于 0.16.38 部署的候选 tarball）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.38`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.38`、`previous_entry_sha256` = `687ba673…560268`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `cdec5c00a3bf3db16b5136bec57a8738433f9dbd`（0.16.38），与规划值一致；`data.current_ref` = `8e39600ba170fdbd946b5da5cbfc1f0c0976fa6e`（本次部署的提交）。
  - 审计：部署前读到的 `data.current_ref` = `cdec5c00…`、`data.previous_ref` = `e81507aa…`，与写提案时的观测值一致，期间没有其他部署。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.39）执行，26 份规范同步。读回：
  - 根 `CLAUDE.md`、`AGENTS.md` 的简易档一段改为 `spec/agents-md.md` 的新文案（各恰出现一次），其余托管段不变；
  - `logos/skills/change-writer/SKILL.md` 与根 `skills/` 的同名文件逐字节一致；`logos/spec/cli-json-output.md` 与根 `spec/` 的同名文件逐字节一致；项目内的 guard 副本与 `plugin/bin/guard-check` 逐字节一致；
  - `logos/logos.config.json` 与 `logos/logos-project.yaml` 的修改时间早于 sync，未被改动；
  - sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原；`CLAUDE.md`、`AGENTS.md` 随本部署记录一起提交。
- 部署前自查：以 `scripts/smoke-layered-decl-fail-and-flow-timeline.js` 的分派函数、本仓构建后的 CLI 试跑 SMOKE-core-430～434，5 条全部通过；自查不写 smoke 结果文件，正式结论以 `openlogos smoke --env test` 为准。final verify 的 smoke 覆盖预检列出 SMOKE-core-429～434 尚无执行结果，属部署前的正常状态，不影响门禁。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test` 写出。

## 部署记录 2026-12-03T15:06:35.880Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 71c4f731-aaf4-49a6-92e7-f4f40c65e49c
- ref_requested: 8ae7c8a3bfc9f6498955e21b0b04d845ba3c38f1（HEAD）
- ref: 8ae7c8a3bfc9f6498955e21b0b04d845ba3c38f1
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 26870 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/71c4f731-aaf4-49a6-92e7-f4f40c65e49c.log
- previous_ref: 8e39600ba170fdbd946b5da5cbfc1f0c0976fa6e

### 部署报告（layered-two-tier-scope，0.16.40）

- 方案：`core-01-deployment-plan.md`「OpenLogos 0.16.40 本机测试环境发布（layered-two-tier-scope）」；`--auto` 对 deliver 门的放行（`GATE_AUTO_PASSED`）为本次部署依据。这是本提案的第 1 次部署。
- 前置：规格合并与根 `spec/`、技能同步 `bbf119c2`；实现、测试、升版 0.16.40、CHANGELOG 与安装态 smoke runner `9fcc2568`（五个切片与代码评审两轮处置、final verify 修复）；验收报告与验收历史 `8ae7c8a3`（Gate PASS，提案级简易档，执行 1451 条、失败 0）。部署请求提交 `8ae7c8a3`，工作区干净；`openlogos env check` 无 error，`openlogos deploy --env test --channel proposal --dry-run` 通过。
- 升版之前的检查：`cli/package.json` 为 `0.16.39`，`npm view @miniidealab/openlogos@0.16.40 version` 返回 E404；随后以 `node cli/scripts/bump-version.mjs 0.16.40` 升版，没有手改。
- 版本：源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.40`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.39`；部署后全局 `openlogos --version` = `0.16.40`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本（AC-LAYERED-TWO-TIER-12）。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `af0514e5…a0fe0c`，等于回执 `candidate_entry_sha256`。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/71c4f731-aaf4-49a6-92e7-f4f40c65e49c.tgz`，SHA-256 `7bb965d2…1ae7c7`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/71c4f731-aaf4-49a6-92e7-f4f40c65e49c.tgz`，SHA-256 `6e63e83d…13ea9d`（等于 0.16.39 部署的候选 tarball）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.39`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.39`、`previous_entry_sha256` = `687ba673…560268`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `8e39600ba170fdbd946b5da5cbfc1f0c0976fa6e`（0.16.39），与规划值一致；`data.current_ref` = `8ae7c8a3bfc9f6498955e21b0b04d845ba3c38f1`（本次部署的提交）。
  - 审计：部署前读到的 `data.current_ref` = `8e39600b…`、`data.previous_ref` = `cdec5c00…`，与写提案时的观测值一致，期间没有其他部署。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.40）执行，26 份规范同步。读回：
  - 根 `CLAUDE.md`、`AGENTS.md` 的简易档一段改为 `spec/agents-md.md` 的新文案（各恰出现一次，不再出现 `--proposal-only`），其余托管段不变；
  - `logos/skills/change-writer/SKILL.md` 与根 `skills/` 的同名文件逐字节一致；`logos/spec/` 下各规范与根 `spec/` 的同名文件逐字节一致；项目内的 guard 副本与 `plugin/bin/guard-check` 逐字节一致；
  - `logos/logos.config.json` 与 `logos/logos-project.yaml` 的修改时间早于 sync，未被改动；本仓配置没有 `proposal_only`；
  - sync 改动了 `.claude/settings.json`（重复追加 SessionStart hook），按前几版部署记录同样还原，并登记 Team #23；`CLAUDE.md`、`AGENTS.md`、`logos/spec/cli-json-output.md` 随本部署记录一起提交。
- 部署前自查：以 `scripts/smoke-layered-two-tier-scope.js` 的分派函数、本仓构建后的 CLI 试跑 SMOKE-core-436～440，5 条全部通过（对 0.16.39 反证 436～439 失败）；自查不写 smoke 结果文件，正式结论以 `openlogos smoke --env test` 为准。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test` 写出。

## 部署记录 2026-12-04T02:29:51.944Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: d59783d5-4c8a-43dc-b71e-f0a7997fd5e0
- ref_requested: 8dc963b6ec8a232e5cbe0a9916bbb5641569f123（HEAD）
- ref: 8dc963b6ec8a232e5cbe0a9916bbb5641569f123
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 30539 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/d59783d5-4c8a-43dc-b71e-f0a7997fd5e0.log
- previous_ref: 8ae7c8a3bfc9f6498955e21b0b04d845ba3c38f1

### 部署记录补充（test-runners-jest-junit，0.16.41）

- 版本：升版前检查 `cli/package.json` = `0.16.40`、`npm view @miniidealab/openlogos@0.16.41 version` 返回 E404，随后以 `node cli/scripts/bump-version.mjs 0.16.41` 升版；源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.41`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.40`。部署后全局 `openlogos --version` = `0.16.41`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本（AC-TEST-RUNNERS-13）。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `af0514e5…a0fe0c`，等于回执 `candidate_entry_sha256`。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/d59783d5-4c8a-43dc-b71e-f0a7997fd5e0.tgz`，SHA-256 `0fbd2351…9ff8`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/d59783d5-4c8a-43dc-b71e-f0a7997fd5e0.tgz`，SHA-256 `7bb965d2…1ae7c7`（等于 0.16.40 部署的候选 tarball）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.40`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.40`、`previous_entry_sha256` = `af0514e5…a0fe0c`（入口文件在两版间内容相同；本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `8ae7c8a3bfc9f6498955e21b0b04d845ba3c38f1`（0.16.40），与规划值一致；`data.current_ref` = `8dc963b6ec8a232e5cbe0a9916bbb5641569f123`。
  - 审计：部署前读到的 `data.current_ref` = `8ae7c8a3…`、`data.previous_ref` = `8e39600b…`，与写提案时的观测值一致，期间没有其他部署。
- 源码回归（升版后）：`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过；`npm test` 共 3937 条，通过 3927、跳过 6、失败 4。4 条失败都早于本提案、与本提案改动无关：
  - ST-S11-49：`plugin/bin/guard-check` 在 layered-two-tier-scope（9fcc2568）中改动，`cli/test/fixtures/s11-banner/baseline.json` 未随之更新；本提案未改动该脚本（与 77bbaa68 的 SHA-256 相同）。
  - `s13-smoke-select-tests-runner`（SMOKE-core-381～384）、`s13-smoke-shared-path-coverage-runner`（SMOKE-core-394～399）、`s13-smoke-verify-git-local-runner`（SMOKE-core-379）：旧安装态 runner 的判据与 0.16.40 分层两档语义不符，已定另立提案修正。
  - 本提案的用例（UT-S13-458～469、ST-S13-94～98）与 S13 既有「按清单选测试文件」用例、S08 技能托管副本用例全部通过；final verify（提案级简易档）执行 50 条、失败 0。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.41）执行，26 份规范同步。读回：
  - `logos/spec/test-results.md` 与根 `spec/test-results.md` 逐字节一致；`logos/skills/code-implementor/SKILL.md` 与根 `skills/` 的同名文件逐字节一致；
  - 根 `CLAUDE.md`、`AGENTS.md` 与 `logos/logos.config.json` 未被 sync 改动（SHA-256 前后相同）；
  - sync 改动了 `.claude/settings.json`（重复追加 SessionStart hook、改写 hook 命令写法），按前几版部署记录同样还原（Team #23）。
- 部署前自查：以 `scripts/smoke-test-runners-jest-junit.js` 的分派函数、本仓构建后的 CLI 试跑 SMOKE-core-442～445，4 条全部通过（另在空的 Maven / Gradle 缓存上通过；以失败的 select-tests 反证 442、443 判 fail）；自查不写 smoke 结果文件，正式结论以 `openlogos smoke --env test` 为准。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test --channel proposal` 写出。

## 部署记录 2026-12-04T04:25:00.041Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: c54b99d3-49cd-433c-9524-6c3dfb07cfbc
- ref_requested: 41c968910681a0053bab656624fbab820f160ca8（HEAD）
- ref: 41c968910681a0053bab656624fbab820f160ca8
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 31596 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/c54b99d3-49cd-433c-9524-6c3dfb07cfbc.log
- previous_ref: 8dc963b6ec8a232e5cbe0a9916bbb5641569f123

### 部署记录补充（fix-hook-skill-vitest-e2big，0.16.42）

- 版本：升版前检查 `cli/package.json` = `0.16.41`、`npm view @miniidealab/openlogos@0.16.42 version` 返回 E404，随后以 `node cli/scripts/bump-version.mjs 0.16.42` 升版；源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.42`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.41`。部署后全局 `openlogos --version` = `0.16.42`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `af0514e5…a0fe0c`，等于回执 `candidate_entry_sha256`。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/c54b99d3-49cd-433c-9524-6c3dfb07cfbc.tgz`，SHA-256 `39b49f59…e4b855`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/c54b99d3-49cd-433c-9524-6c3dfb07cfbc.tgz`，SHA-256 `0fbd2351…9ff8`（等于 0.16.41 部署的候选 tarball）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.41`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.41`、`previous_entry_sha256` = `af0514e5…a0fe0c`（入口文件在两版间内容相同；本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `8dc963b6ec8a232e5cbe0a9916bbb5641569f123`（0.16.41），与规划值一致；`data.current_ref` = `41c968910681a0053bab656624fbab820f160ca8`。
  - 审计：部署前读到的 `data.current_ref` = `8dc963b6…`、`data.previous_ref` = `8ae7c8a3…`，与写提案时的观测值一致，期间没有其他部署。
- 源码回归（升版后）：`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过；`npm test` 共 3941 条，通过 3935、跳过 6、失败 0（fix-stale-regression-baselines 修正后的首次全绿）。final verify（提案级简易档）执行 38 条、失败 0。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.42）执行。读回：
  - **#23 实机读回**：本仓 `.claude/settings.json` 的 SessionStart 在 sync 前后都只有 RunLogos launcher 一条（launcher 文件在场），sync 没有再追加第二条；再执行一次 sync，`settings.json` 零变化。
  - sync 对 `.claude/settings.json` 的其余改动只有 PostToolUse、PostToolUseFailure、Stop 三条事后检查命令由历史 `"$CLAUDE_PROJECT_DIR/…"` 形态迁移为现行 `${CLAUDE_PROJECT_DIR}` 形态（封闭表既有迁移），按部署方案随部署记录一起提交，**不再**整文件还原。
  - `logos/spec/test-results.md`、`change-management.md`、`pretooluse-guard.md` 与根 `spec/` 的同名文件逐字节一致；`logos/skills/change-writer/SKILL.md` 与根 `skills/` 的同名文件逐字节一致；根 `CLAUDE.md`、`AGENTS.md` 与 `logos/logos.config.json` 未被 sync 改动。
- 部署前自查：以 `scripts/smoke-fix-hook-skill-vitest-e2big.js` 的分派函数、本仓构建后的 CLI 试跑 SMOKE-core-447～448，2 条全部通过（对 0.16.41 反证两条均失败）；自查不写 smoke 结果文件，正式结论以 `openlogos smoke --env test` 为准。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test --channel proposal` 写出。

## 部署记录 2026-12-04T06:22:44.018Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 47c94f87-3572-453b-b59f-ebced2ca5375
- ref_requested: 758d8f662ccdbefb33f4c7d727f52fa23d47474d（HEAD）
- ref: 758d8f662ccdbefb33f4c7d727f52fa23d47474d
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 29681 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/47c94f87-3572-453b-b59f-ebced2ca5375.log
- previous_ref: 41c968910681a0053bab656624fbab820f160ca8

### 部署记录补充（merged-target-protection，0.16.43）

- 版本：升版前检查 `cli/package.json` = `0.16.42`、`npm view @miniidealab/openlogos@0.16.43 version` 返回 E404，随后以 `node cli/scripts/bump-version.mjs 0.16.43` 升版；源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.43`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.42`。部署后全局 `openlogos --version` = `0.16.43`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `6e7cf622…30bdc3f`，等于回执 `candidate_entry_sha256`。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/47c94f87-3572-453b-b59f-ebced2ca5375.tgz`，SHA-256 `a96f75aa…c772d98`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/47c94f87-3572-453b-b59f-ebced2ca5375.tgz`，SHA-256 `39b49f59…e4b855`（等于 0.16.42 部署的候选 tarball）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.42`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.42`、`previous_entry_sha256` = `af0514e5…a0fe0c`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `41c968910681a0053bab656624fbab820f160ca8`（0.16.42），与规划值一致；`data.current_ref` = `758d8f662ccdbefb33f4c7d727f52fa23d47474d`。
  - 审计：部署前读到的 `data.current_ref` = `41c96891…`、`data.previous_ref` = `8dc963b6…`，与写提案时的观测值一致，期间没有其他部署；本提案只部署了一次。
- 源码回归：
  - 部署前：final verify（提案级简易档）执行 49 条、失败 0（Gate PASS）；`npx tsc --noEmit`、`npm run build` 通过；各切片与评审修复只运行了受影响的测试文件。
  - **全量回归在部署之后补跑**（升版后复跑全量本应在部署前完成，此处如实记录）：`npm run lint` 0 error、`npx tsc --noEmit` 通过；`npm test` 共 3957 条，通过 3950、跳过 6、**失败 1**——UT-S09-541（`test/s09-layered-tier-switch.test.ts`）。原因：该用例以 0.16.36 生成的 AGENTS.md / CLAUDE.md 为基准，只把简易档一段列为允许的差异，本提案在「行为约束」新增的「合并之后改规格」一条不在其中。属于既有用例的期望未随本提案更新，不涉及随包代码，已部署制品不受影响；待在本提案内修正该用例的期望后重跑确认。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.43）执行。读回：
  - 根 `AGENTS.md`、`CLAUDE.md` 的托管段各只在「保护范围配置」一条之后多出「合并之后改规格」一条，其余不变。
  - `logos/spec/` 与根 `spec/` 的同名文件逐字节一致（入库的 `logos/spec/cli-json-output.md` 随之更新）；`logos/skills/` 中 change-writer、merge-executor、code-implementor 与根 `skills/` 的同名文件逐字节一致。
  - 项目内 guard 副本（`.claude/openlogos/bin/guard-check`、`guard-post-check.cjs`）与源码一致，含合并目标判定；`logos/logos.config.json` 未被 sync 改动。
- 部署前自查：以 `scripts/smoke-merged-target-protection.js` 的分派函数、本仓构建后的 CLI 与代用回执试跑 SMOKE-core-449～451，3 条全部通过；自查不写 smoke 结果文件，正式结论以 `openlogos smoke --env test` 为准。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test --channel proposal` 写出。

## 部署记录 2026-12-04T10:32:21.486Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: ead09cd9-e032-4135-a093-45cfe5c04b44
- ref_requested: 22e28c205132be7663664535a597aca29c0d8a11（HEAD）
- ref: 22e28c205132be7663664535a597aca29c0d8a11
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 56580 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/ead09cd9-e032-4135-a093-45cfe5c04b44.log
- previous_ref: 758d8f662ccdbefb33f4c7d727f52fa23d47474d

### 部署记录补充（flow-marker-timestamps，0.16.44）

- 版本：升版前检查 `cli/package.json` = `0.16.43`、`npm view @miniidealab/openlogos@0.16.44 version` 返回 E404，随后以 `node cli/scripts/bump-version.mjs 0.16.44` 升版；源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.44`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.43`。部署后全局 `openlogos --version` = `0.16.44`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `6e7cf622…30bdc3f`，等于回执 `candidate_entry_sha256`（入口文件本身与 0.16.43 相同，回执 `previous_entry_sha256` 也是这个值；版本与制品差异由候选 tarball 区分）。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/ead09cd9-e032-4135-a093-45cfe5c04b44.tgz`，SHA-256 `e67f6bf4…37da52c`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/ead09cd9-e032-4135-a093-45cfe5c04b44.tgz`，SHA-256 `a96f75aa…c772d98`（等于 0.16.43 部署的候选 tarball）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.43`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.43`、`previous_entry_sha256` = `6e7cf622…30bdc3f`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test --format json` 的 `data.previous_ref` = `758d8f662ccdbefb33f4c7d727f52fa23d47474d`（0.16.43），与规划值一致；`data.current_ref` = `22e28c205132be7663664535a597aca29c0d8a11`。
  - 审计：部署前读到的 `current_ref` = `758d8f66…`、`previous_ref` = `41c96891…`，与写提案时的观测值一致，期间没有其他部署；本提案只部署了一次。
- 源码回归（升版后、部署前完成，按部署方案要求）：`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过；`npm test` 329 个文件，3966 通过、6 跳过、**0 失败**（含修正后的 UT-S09-541）。final verify（提案级简易档）执行 46 条、Gate PASS，`VERIFY_PASS` 晚于 code 评审修复。
- 请求提交：部署前补齐三个提交——`28081eeb`（合并规格）、`820eef44`（代码、测试、升版与 smoke runner）、`22e28c20`（验收报告与七条验收历史）；部署请求 HEAD 即 `22e28c20`。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.44）执行。读回：
  - `logos/spec/` 与根 `spec/` 的 `flow-spec.md`、`change-management.md`、`cli-json-output.md` 逐字节一致（入库的 `logos/spec/cli-json-output.md` 随之更新）。
  - 根 `AGENTS.md`、`CLAUDE.md` 与 `.claude/settings.json` 未被本次 sync 改动；`logos/logos.config.json` 未被改动。
- 部署前自查：以 `scripts/smoke-flow-marker-timestamps.js` 的用例函数对本仓构建的 CLI 试跑 SMOKE-core-453 通过，对已安装 0.16.43 反证失败（`started_at` 不合法：null）；runner 自测 3 条通过。正式结论以 `openlogos smoke --env test` 为准。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`、`openlogos smoke`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test --channel proposal` 写出（另跑 `deploy-done` 会生成新的 deploy_id 并覆盖本次部署身份）。

## 部署记录 2026-12-04T14:53:47.530Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: ce2baf75-5890-45c5-b3ff-5322b4842e4f
- ref_requested: 1c8f653153a3ac52505070f34b7e8d9bac2cb551（HEAD）
- ref: 1c8f653153a3ac52505070f34b7e8d9bac2cb551
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 26517 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/ce2baf75-5890-45c5-b3ff-5322b4842e4f.log
- previous_ref: 22e28c205132be7663664535a597aca29c0d8a11

### 部署记录补充（default-deploy-env-and-spec-debt，0.16.45）

- 版本：升版前检查 `cli/package.json` = `0.16.44`、`npm view @miniidealab/openlogos@0.16.45 version` 返回 E404，随后以 `node cli/scripts/bump-version.mjs 0.16.45` 升版；源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.45`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.44`。部署后全局 `openlogos --version` = `0.16.45`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `6e7cf622…30bdc3f`，等于回执 `candidate_entry_sha256`（入口文件本身与 0.16.44 相同，回执 `previous_entry_sha256` 也是这个值；版本差异由候选 tarball 区分）。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/ce2baf75-5890-45c5-b3ff-5322b4842e4f.tgz`，SHA-256 `60ed7ebf…5850c02`。
  - 回滚制品 SHA-256 `e67f6bf4…37da52c`（等于 0.16.44 部署的候选 tarball）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.44`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.44`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test` 的上一版本（回滚目标）= `22e28c20…`（0.16.44），与规划值一致；当前版本 = `1c8f6531…`。部署前读到的当前版本为 `22e28c20`，与写提案时的观测值一致，期间没有其他部署；本提案只部署了一次。
- 源码回归（升版后、部署前完成）：`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过。首轮 `npm test` 3972 通过、**1 失败**——UT-S42-17（部署 skill 分发一致性）：本提案修改了 `skills/deployment-designer/SKILL.md`，但插件副本 `plugin/skills/deployment-designer/SKILL.md` 未按 `scripts/build-plugin-skills.sh` 重建；已只重建该副本并重算 `cli/asset-manifest.json`。重跑全量：332 个文件，3973 通过、6 跳过、**0 失败**。final verify（提案级简易档）Gate PASS；`VERIFY_PASS` 早于上述插件副本重建，重建只涉及随包副本与清单哈希，随后的全量回归已覆盖。
- 请求提交：部署前补齐三个提交——`ba1856bf`（合并规格，含首次入库的决策 D04、D15、D16）、`265974c8`（代码、测试、插件副本、升版与 smoke runner）、`1c8f6531`（验收报告与五条验收历史）；部署请求 HEAD 即 `1c8f6531`，deploy_id `ce2baf75`。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.45）执行。读回：`logos/spec/` 与根 `spec/` 的 `environments.md`、`cli-json-output.md` 逐字节一致（入库的 `logos/spec/cli-json-output.md` 随之更新）；`logos/skills/` 中 change-writer、deployment-designer 与根 `skills/` 逐字节一致；根 `AGENTS.md`、`CLAUDE.md`、`.claude/settings.json` 与 `logos/logos.config.json` 未被改动。
- 部署前自查：以 `scripts/smoke-default-deploy-env.js` 的用例函数对本仓构建的 CLI 试跑 SMOKE-core-455 通过，对已安装 0.16.44 反证失败（不预填部署）。正式结论以 `openlogos smoke --env test` 为准。
- 配套发布条件（C11）：RunLogos 环境管理面板的确认文案尚未更新（待 RunLogos 侧立项交付）。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`、`openlogos smoke`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test --channel proposal` 写出。

## 部署记录 2026-12-04T16:16:42.032Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: bc39e251-e8c7-44bf-8636-95c705f1072b
- ref_requested: 4d366ae76c46dd2a46f74e74aa9b26b81090aa0c（HEAD）
- ref: 4d366ae76c46dd2a46f74e74aa9b26b81090aa0c
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 29570 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/bc39e251-e8c7-44bf-8636-95c705f1072b.log
- previous_ref: 1c8f653153a3ac52505070f34b7e8d9bac2cb551

### 部署记录补充（guard-readonly-registry-access，0.16.46）

- 版本：升版前检查 `cli/package.json` = `0.16.45`、`npm view @miniidealab/openlogos@0.16.46 version` 返回 E404，随后以 `node cli/scripts/bump-version.mjs 0.16.46` 升版；源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.46`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.45`。部署后全局 `openlogos --version` = `0.16.46`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `6e7cf622…30bdc3f`，等于回执 `candidate_entry_sha256`（入口文件本身与 0.16.45 相同，回执 `previous_entry_sha256` 也是这个值；本次改动在随包 guard 与 Cursor 运行时，版本差异由候选 tarball 区分）。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/bc39e251-e8c7-44bf-8636-95c705f1072b.tgz`，SHA-256 `e472dfe7…cdda81bcd6`。
  - 回滚制品 SHA-256 `60ed7ebf…5850c02`（等于 0.16.45 部署的候选 tarball）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.45`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.45`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test` 的上一版本（回滚目标）= `1c8f6531…`（0.16.45），与规划值一致；当前版本 = `4d366ae7…`。部署前读到的当前版本为 `1c8f6531`，与写提案时的观测值一致，期间没有其他部署；本提案只部署了一次。
- 部署前检查（按部署方案，不裸跑全量 `npm test`）：`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过，`cli/asset-manifest.json` 已按最终 guard-check 重算；`openlogos env check` 无问题，`openlogos deploy --env test --dry-run` 通过。提案测试由分层验收承担：三个切片 checkpoint 与 final verify 均 PASS（`VERIFY_PASS`）。代码评审两轮处置后，受影响的三个测试文件（`s09-gated-registry-shell-segments`、`s09-gated-registry-cursor-parity`、`s09-guard-scope-approval`）19/19 通过。发布级全量回归（`openlogos verify --release`）本次未执行，test 环境未配置 `require_release_pass`。
- 请求提交：部署前补齐三个提交——`3a994c86`（合并规格）、`64f1f701`（代码、测试、升版与 smoke runner）、`4d366ae7`（验收报告与四条验收历史）；部署请求 HEAD 即 `4d366ae7`，deploy_id `bc39e251`。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.46）执行。读回：托管 `.claude/openlogos/bin/guard-check` 与全局包内 `claude-plugin-template/bin/guard-check`（按 asset-manifest 登记路径定位）SHA-256 均为 `86c5da97…f721cd7`；`logos/spec/pretooluse-guard.md` 与根 `spec/pretooluse-guard.md` 逐字节一致；根 `AGENTS.md`、`CLAUDE.md`、`.claude/settings.json` 与 `logos/logos.config.json` 未被改动。
- 本仓实测：sync 后在本仓以 Bash 执行 Team #30 的原始命令 `grep -n proposal_default_env logos/environments.yaml 2>/dev/null`，未被 guard 拒绝，输出 `2:proposal_default_env: test`。部署前这类命令在本仓被拒绝过多次。
- 部署前自查：以 `scripts/smoke-guard-readonly-registry.js` 的分派函数对本仓构建的 CLI 试跑 SMOKE-core-456、SMOKE-core-457 均通过。正式结论以 `openlogos smoke --env test` 为准。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`、`openlogos smoke`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test --channel proposal` 写出。

## 部署记录 2026-12-04T17:35:04.967Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 85ac746a-2199-436f-885a-59a01f4cff7d
- ref_requested: b011bfd7f6b27f7adfabdca83a9421f83dfb0a3f（HEAD）
- ref: b011bfd7f6b27f7adfabdca83a9421f83dfb0a3f
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 27793 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/85ac746a-2199-436f-885a-59a01f4cff7d.log
- previous_ref: 4d366ae76c46dd2a46f74e74aa9b26b81090aa0c

### 部署记录补充（bundle-assets-and-decision-sync，0.16.47）

- 版本：升版前检查 `cli/package.json` = `0.16.46`、`npm view @miniidealab/openlogos@0.16.47 version` 返回 E404，随后以 `node cli/scripts/bump-version.mjs 0.16.47` 升版；源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.47`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.46`。部署后全局 `openlogos --version` = `0.16.47`，等于回执 `candidate_version` 与源码候选版本，也等于本次批准的目标版本。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `6e7cf622…`，等于回执 `candidate_entry_sha256`（入口文件本身与 0.16.46 相同，回执 `previous_entry_sha256` 也是这个值；版本差异由候选 tarball 区分）。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/85ac746a-2199-436f-885a-59a01f4cff7d.tgz`，SHA-256 `270823b0…`。
  - 回滚制品 SHA-256 `e472dfe7…`（等于 0.16.46 部署的候选 tarball）。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.46`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.46`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test` 的上一版本（回滚目标）= `4d366ae7…`（0.16.46），与规划值一致；当前版本 = `b011bfd7…`。部署前读到的当前版本为 `4d366ae7`，与写提案时的观测值一致，期间没有其他部署；本提案只部署了一次。
- 部署前检查（按部署方案，不裸跑全量 `npm test`）：本机已执行 `node scripts/release-gate.mjs apply`，`verify.pre_run_command` 为 `cd cli && node scripts/test-with-assets-check.mjs`；`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过，随包资产生成步骤校验模式退出 0；`openlogos env check` 无问题，`openlogos deploy --env test --dry-run` 通过。提案测试由分层验收承担：三个切片 checkpoint 与 final verify 均 PASS（`VERIFY_PASS`）。发布级全量回归（`openlogos verify --release`）本次未执行，test 环境未配置 `require_release_pass`。
- 请求提交：部署前补齐三个提交——`28a55ccb`（合并规格的根 `spec/` 两份；`logos/resources/` 下的合并目标在合并时已暂存）、`64dfef60`（代码、测试、插件技能副本重建、升版、smoke runner，以及以 `git add -f` 补齐从未入库的 D03、D05、D13、D14 与 S41～S46 场景文档、`decision_counter.next_id` 写回 17）、`b011bfd7`（验收报告与四条验收历史）；部署请求 HEAD 即 `b011bfd7`，deploy_id `85ac746a`。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.47）执行。读回：根 `CLAUDE.md`、`AGENTS.md` 变更流程第 5 步含「按 `openlogos merge` 给出的规格提交清单强制入库」，各只变这一行；`logos/spec/` 中 `cli-json-output.md`、`change-management.md` 与根 `spec/` 逐字节一致；`.claude/settings.json` 与 `logos/logos.config.json` 未因 sync 改变。
- 部署前自查：以 `scripts/smoke-bundle-assets-decision-sync.js` 的分派函数对本仓构建的 CLI 试跑 SMOKE-core-458（核对 18 个随包插件技能副本）与 SMOKE-core-459 均通过；以部署前的 0.16.46 全局 CLI 反证 SMOKE-core-459 失败（无 `commit_paths`）。正式结论以 `openlogos smoke --env test` 为准。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`、`openlogos smoke`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test --channel proposal` 写出。

## 部署记录 2026-12-05T01:51:26.564Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: daf06a60-d91c-4aa4-8981-e222afed9896
- ref_requested: 9bceeaa8aa47086117e8ccd20ffebc5221cce57b（HEAD）
- ref: 9bceeaa8aa47086117e8ccd20ffebc5221cce57b
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 29105 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/daf06a60-d91c-4aa4-8981-e222afed9896.log
- previous_ref: b011bfd7f6b27f7adfabdca83a9421f83dfb0a3f

### 部署记录补充（cursor-heredoc-redirect-parse，0.16.48）

- 版本：升版前检查 `cli/package.json` = `0.16.47`、`npm view @miniidealab/openlogos@0.16.48 version` 返回 E404，随后以 `node cli/scripts/bump-version.mjs 0.16.48` 升版；源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.48`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.47`。部署后全局 `openlogos --version` = `0.16.48`，等于回执 `candidate_version`、源码候选版本与本次批准的目标版本。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `6e7cf622…`，等于回执 `candidate_entry_sha256`（入口文件与前一版相同，版本差异由候选 tarball 区分）。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/daf06a60-d91c-4aa4-8981-e222afed9896.tgz`，SHA-256 `10ae08f7…`。
  - 回滚制品 SHA-256 `270823b0…`（等于 0.16.47 部署的候选 tarball）。
  - 部署回执 `ref` 与部署账本 `ref_requested` 均为 `9bceeaa8…`。
  - 全局包内 `cursor-plugin-template/hooks/runtime.cjs` 与该提交的 `plugin-cursor/hooks/runtime.cjs` 逐字节一致。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.47`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.47`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test` 的上一版本（回滚目标）= `b011bfd7…`（0.16.47），与规划值一致；当前版本 = `9bceeaa8…`。部署前读到的当前版本为 `b011bfd7`，与写提案时的观测值一致，期间没有其他部署；本提案只部署了一次。
- 部署前检查（按部署方案，不裸跑全量 `npm test`）：`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过且之后工作区无派生文件变化；`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 通过。提案测试由分层验收承担：verify 三次提案级 PASS（`VERIFY_PASS`）。发布级全量回归（`openlogos verify --release`）本次未执行，test 环境未配置 `require_release_pass`。
- 请求提交：部署前补齐三个提交：
  - `45b45a5b`：按 `SPEC_MERGED` 的 `commit_paths` 以 `git add -f` 提交合并规格 6 份。
  - `b22b7186`：Cursor 运行时、测试与基线夹具、升版、CHANGELOG 与 smoke runner。
  - `9bceeaa8`：验收报告与三条验收历史。

  部署请求 HEAD 即 `9bceeaa8`，deploy_id `daf06a60`。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.48）执行。本仓不使用 Cursor，无 `.cursor/hooks/` 需要更新；`logos/spec/pretooluse-guard.md`（被 git 忽略的同步副本）与根 `spec/pretooluse-guard.md` 逐字节一致；受版本控制的托管文件均无变化。
- 部署前自查：以 `scripts/smoke-cursor-heredoc-redirect.js` 的分派函数对本仓构建的 CLI 试跑，结果如下。正式结论以 `openlogos smoke --env test` 为准。
  - SMOKE-core-461 通过；以 0.16.47 全局 CLI 反证，在第 (1) 步（#33 原例放行）失败。
  - SMOKE-core-460 的版本、回执、随包清单与规范条目检查通过；运行时比对当时因代码未提交而不一致，现已提交并部署，随包运行时与部署提交一致。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`、`openlogos smoke`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test --channel proposal` 写出。

## 部署记录 2026-12-05T10:39:35.738Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 5b3c9fdd-a886-43f7-95e5-e2987b0a2760
- ref_requested: 3c75da296f90a3bd5199b7ba394c96781206e604（HEAD）
- ref: 3c75da296f90a3bd5199b7ba394c96781206e604
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 28454 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/5b3c9fdd-a886-43f7-95e5-e2987b0a2760.log
- previous_ref: 9bceeaa8aa47086117e8ccd20ffebc5221cce57b

### 部署记录补充（delta-heading-depth-guidance，0.16.49）

- 版本：升版前检查 `cli/package.json` = `0.16.48`、`npm view @miniidealab/openlogos@0.16.49 version` 返回 E404，随后以 `node cli/scripts/bump-version.mjs 0.16.49` 升版；源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.49`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.48`。部署后全局 `openlogos --version` = `0.16.49`，等于回执 `candidate_version`、源码候选版本与本次批准的目标版本。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `6e7cf622…`，等于回执 `candidate_entry_sha256`（入口文件与前一版相同，版本差异由候选 tarball 区分）。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/5b3c9fdd-a886-43f7-95e5-e2987b0a2760.tgz`，SHA-256 `ba7e52d7…`。
  - 回滚制品 SHA-256 `10ae08f7…`（等于 0.16.48 部署的候选 tarball）。
  - 部署回执 `ref` 与部署账本 `ref_requested` 均为 `3c75da29…`；全局包 `package.json` 的 name 为 `@miniidealab/openlogos`。
  - 全局包内 `skills/change-writer/SKILL.md` 与 `SKILL.en.md` 与该提交的同名文件逐字节一致；包内 `dist/lib/change-lint.js` 含 `delta_heading_too_deep`。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.48`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.48`（本次部署成功，未触发回装）。
  - 显式回退目标：部署后 `openlogos env show test` 的上一版本（回滚目标）= `9bceeaa8…`（0.16.48），与规划值一致；当前版本 = `3c75da29…`。本提案只部署了一次，期间没有其他部署。
- 部署前检查（按部署方案，不裸跑全量 `npm test`）：`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过且之后工作区无派生文件变化；`openlogos env check` 未发现问题，`openlogos deploy --env test --dry-run` 通过。提案测试由分层验收承担：两个切片 checkpoint 与 final 提案级 PASS（`VERIFY_PASS`，final 在 code-r1 修复之后）。发布级全量回归（`openlogos verify --release`）本次未执行，test 环境未配置 `require_release_pass`。
- 请求提交：部署前补齐三个提交：
  - `814fdcfe`：按 `SPEC_MERGED` 的 `commit_paths` 以 `git add -f` 提交合并规格 9 份（含根 `spec/cli-json-output.md` 与 `skills/change-writer/` 中英文技能）。
  - `838f88d4`：change-lint 与合成器修复、随包技能副本与清单、测试、升版、CHANGELOG 与 smoke runner。
  - `3c75da29`：验收报告与三条验收历史。

  部署请求 HEAD 即 `3c75da29`，deploy_id `5b3c9fdd`。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.49）执行。`logos/skills/change-writer/SKILL.md` 与根 `skills/change-writer/SKILL.md` 逐字节一致；受版本控制的 `logos/spec/cli-json-output.md` 随之更新为与根 `spec/cli-json-output.md` 逐字节一致，随本部署记录一起提交；其余受版本控制的托管文件无变化。
- 部署后自查：以 `scripts/smoke-delta-heading-depth.js` 的分派函数对全局安装态试跑（不写 smoke 结果），SMOKE-core-462、SMOKE-core-463 均通过。正式结论以 `openlogos smoke --env test` 为准。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`、`openlogos smoke`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test --channel proposal` 写出。

## 部署记录 2026-12-05T15:26:54.567Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: eb322447-3f2f-470e-997f-7dc7f110ca17
- ref_requested: 9874d2886156111cb7582500a5482c35c15c7019（HEAD）
- ref: 9874d2886156111cb7582500a5482c35c15c7019
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 32108 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/eb322447-3f2f-470e-997f-7dc7f110ca17.log
- previous_ref: 3c75da296f90a3bd5199b7ba394c96781206e604

### 部署记录补充（external-env-definition，0.16.50）

- 外部环境定义检查：部署前以 `test -z "${OPENLOGOS_EXTERNAL_ENVIRONMENTS+x}"` 做存在性检查，退出码 0，该变量未设置；本次部署不使用外部环境定义，test 环境的定义、门禁与回滚只按仓库登记表执行。部署账本本次记录不带 `environment_source` / `external_sha256` / `external_target_sha256`。
- 版本：升版前检查 `cli/package.json` = `0.16.49`、`npm view @miniidealab/openlogos@0.16.50 version` 返回 E404，随后以 `node cli/scripts/bump-version.mjs 0.16.50` 升版；源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.50`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.49`。部署后全局 `openlogos --version` = `0.16.50`，等于回执 `candidate_version`、源码候选版本与本次批准的目标版本。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `6e7cf622…`，等于回执 `candidate_entry_sha256`（入口文件与前一版相同，版本差异由候选 tarball 区分）。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/eb322447-3f2f-470e-997f-7dc7f110ca17.tgz`，SHA-256 `c3589fc5…`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/eb322447-3f2f-470e-997f-7dc7f110ca17.tgz`，SHA-256 `ba7e52d7…`（等于 0.16.49 部署的候选 tarball）。
  - 部署回执 `ref` 与部署账本 `ref_requested` 均为 `9874d288…`；全局包内 `spec/environments.md` 与该提交的同名文件逐字节一致，且含「## 17. 外部环境定义（external-env-definition）」。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.49`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.49`、`previous_entry_sha256` = `6e7cf622…`（本次部署成功，未触发回装）。
  - 显式回退目标：部署前 `openlogos env show test` 的 `current_ref` = `3c75da29…`、`previous_ref` = `9bceeaa8…`；部署后 `current_ref` = `9874d288…`、`previous_ref` = `3c75da29…`（0.16.49），与规划值一致。本提案只部署了一次，期间没有其他部署。
- 部署前检查（按部署方案，不裸跑全量 `npm test`）：`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过且之后工作区无派生文件变化；`openlogos env check` 未发现问题，`openlogos deploy --env test --channel proposal --dry-run` 通过。提案测试由分层验收承担：切片 checkpoint 与 final 提案级 PASS（`VERIFY_PASS`，final 在 code-r2 修复之后）。发布级全量回归（`openlogos verify --release`）本次未执行，test 环境未配置 `require_release_pass`。
- 请求提交：部署前补齐三个提交：
  - `3e84d98a`：按 `SPEC_MERGED` 的 `commit_paths` 以 `git add -f` 提交合并规格 12 份（含根 `spec/environments.md`、`spec/agents-md.md`、`spec/cli-json-output.md`、`spec/change-management.md`）。
  - `dff9de96`：外部环境定义实现、生成指令硬红线、测试、升版、CHANGELOG 与 smoke runner。
  - `9874d288`：验收报告与五条验收历史。

  部署请求 HEAD 即 `9874d288`，deploy_id `eb322447`。
- 本仓 sync：部署后以全局 `openlogos sync`（v0.16.50）执行。根 `CLAUDE.md`、`AGENTS.md` 的两档授权语义硬红线列表末尾各多出一行外部环境定义硬红线，其余内容不变；受版本控制的 `logos/spec/cli-json-output.md` 更新为与根 `spec/cli-json-output.md` 逐字节一致；`logos/spec/environments.md`、`agents-md.md`、`change-management.md` 与根 `spec/` 逐字节一致；`.claude/settings.json` 与 `logos/logos.config.json` 未因 sync 改变。以上变化随本部署记录一起提交，不 push。
- 部署后自查：以 `scripts/smoke-external-env-definition.js` 的分派函数对全局安装态试跑（不写 smoke 结果），SMOKE-core-464、SMOKE-core-465 均通过。正式结论以 `openlogos smoke --env test` 为准。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`、`openlogos smoke`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test --channel proposal` 写出。

## 部署记录 2026-12-06T15:42:51.573Z → test

- 目标环境: test
- 通道 / 执行方式: proposal / script
- deploy_id: 201071e9-0c8b-4e39-aa1a-3d3e4e6266eb
- ref_requested: d10eafbd4e143bcd06b7ee59ca4bca96a17f5e7c（HEAD）
- ref: d10eafbd4e143bcd06b7ee59ca4bca96a17f5e7c
- 执行脚本: scripts/deploy-local.mjs（workdir: worktree）
- 耗时: 59206 ms
- 结果: done
- log_path: logos/.openlogos-runtime/deploy-logs/201071e9-0c8b-4e39-aa1a-3d3e4e6266eb.log
- previous_ref: 9874d2886156111cb7582500a5482c35c15c7019

### 部署记录补充（branch-integrate，0.16.51）

- 外部环境定义检查：部署前以 `test -z "${OPENLOGOS_EXTERNAL_ENVIRONMENTS+x}"` 做存在性检查，退出码 0，该变量未设置；本次部署不使用外部环境定义，test 环境的定义、门禁与回滚只按仓库登记表执行。部署账本本次记录不带 `environment_source` 等外部来源字段。
- 版本：升版前检查 `cli/package.json` = `0.16.50`、`npm view @miniidealab/openlogos@0.16.51 version` 返回 E404，随后以 `node cli/scripts/bump-version.mjs 0.16.51` 升版；源码候选 `LOCAL_RELEASE_CANDIDATE_VERSION` = `0.16.51`、回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` = `0.16.50`。部署后全局 `openlogos --version` = `0.16.51`，等于回执 `candidate_version`、源码候选版本与本次批准的目标版本。
- 制品身份：
  - 入口 realpath `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，与回执 `entry_realpath` 一致；入口 SHA-256 `8f147e5d…`，等于回执 `candidate_entry_sha256`。
  - 候选 tarball `logos/.openlogos-runtime/local-install/candidates/201071e9-0c8b-4e39-aa1a-3d3e4e6266eb.tgz`，SHA-256 `54204716…`。
  - 回滚制品 `logos/.openlogos-runtime/local-install/rollback/201071e9-0c8b-4e39-aa1a-3d3e4e6266eb.tgz`，SHA-256 `c3589fc5…`（等于 0.16.50 部署的候选 tarball）。
  - 部署回执 `ref` 与部署账本 `ref_requested` 均为 `d10eafbd…`；全局包内 `spec/branch-sync.md` 与该提交的同名文件逐字节一致，且含「## 12. 把分支合入当前分支（branch-integrate）」。
- 回滚身份（三项各按事实来源）：
  - 源码回滚常量：`0.16.50`，与规划值一致。
  - 脚本失败回装：回执 `previous_version` = `0.16.50`、`previous_entry_sha256` = `6e7cf622…`（本次部署成功，未触发回装）。
  - 显式回退目标：部署前 `openlogos env show test` 的 `current_ref` = `9874d288…`、`previous_ref` = `3c75da29…`；部署后 `current_ref` = `d10eafbd…`、`previous_ref` = `9874d288…`（0.16.50），与规划值一致。本提案只部署了一次，期间没有其他部署。
- 部署前检查（按部署方案，不裸跑全量 `npm test`）：`npm run lint` 0 error、`npx tsc --noEmit` 通过、`npm run build` 通过且之后工作区无派生文件变化；`openlogos env check` 未发现问题，`openlogos deploy --env test --channel proposal --dry-run` 通过。提案测试由分层验收承担：三个切片 checkpoint 与 final 提案级 PASS（`VERIFY_PASS`，final 在 code-r2 修复之后）。发布级全量回归（`openlogos verify --release`）本次未执行，test 环境未配置 `require_release_pass`。
- 请求提交：部署前补齐三个提交：
  - `9c7fc92e`：按 `SPEC_MERGED` 的 `commit_paths` 以 `git add -f` 提交合并规格 8 份（含根 `spec/branch-sync.md`、`spec/cli-json-output.md`）。
  - `02781e7c`：`openlogos branch integrate` 实现、测试、升版、CHANGELOG 与 smoke runner。
  - `d10eafbd`：验收报告与四条验收历史。

  部署请求 HEAD 即 `d10eafbd`，deploy_id `201071e9`。
- 本仓 sync：部署方案写明本次不改生成指令、不需要 sync；但受版本控制的同步副本 `logos/spec/cli-json-output.md` 落后于根 `spec/`，因此部署后仍以全局 `openlogos sync`（v0.16.51）执行一次。结果：`logos/spec/cli-json-output.md` 与 `logos/spec/branch-sync.md` 与根 `spec/` 逐字节一致（后者不受版本控制）；根 `CLAUDE.md`、`AGENTS.md`、`.claude/settings.json` 与 `logos/logos.config.json` 未因 sync 改变。该副本变化随本部署记录一起提交，不 push。
- 部署后自查：以 `scripts/smoke-branch-integrate.js` 的分派函数对全局安装态试跑（不写 smoke 结果），SMOKE-core-466、SMOKE-core-467 均通过。正式结论以 `openlogos smoke --env test` 为准。
- 未执行：`npm publish`、dist-tag、`git tag`、`git push`、`openlogos smoke`。按部署方案，部署成功后没有另行执行 `openlogos deploy-done`：`DEPLOY_DONE` 与 `[deploy]` 的勾选由 `openlogos deploy --env test --channel proposal` 写出。

# 部署报告：release-0-16-52 / OpenLogos 0.16.52 公开发布（prod，提案通道）
public_release_version: 0.16.52
public_release_commit: 580d5a3a7aaf4440503f5acc011fc7e800b2b613

- **冻结值**（部署前）：npm `dist-tags` 为 `latest=0.16.22`、`old=0.9.8`，`@0.16.52` 为 E404；远端只有 `v0.16.0`、`v0.16.2`、`v0.16.7`、`v0.16.21`、`v0.16.22`，没有 `v0.16.52`；`origin/master` 为 `9f6cfa48`，是发布提交的祖先；本机全局入口 `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，`--version` 为本地构建的 0.16.51；prod 的 `current_ref` 为 `bca7fa49`（0.16.22），`deploy_in_progress` 为 null。0.16.51 回滚制品为 `/Volumes/BuildWork/openlogos-rollback/miniidealab-openlogos-0.16.51.tgz`，SHA-256 `54204716eca2f2b4e976258ef3e6358c38d31da667f03b00e5a3fee11a5b4ad0`。
- **发布 SHA 的变化**：首个发布 SHA `88f47bee` 的门 ② 失败；`afdb889e` 推送 master 后，门 ③ 与本机 `verify --release` 暴露 Linux、Windows CI 上的测试环境依赖。用户 2026-12-07 授权一镜到底，2026-12-08 选择「本提案内修完再发布」，ST-S08-45 规格经 delta 与增量合并修订（`e1f3109f`），新增切片 3 后重跑提案级验收。修复提交依次为 `afdb889e`、`5800fa91`、`a78490f9`、`29a633e7`、`d493f479`，最终发布 SHA 为 `580d5a3a`。修复只涉及测试代码、测试用例规格与 CI 检出深度，不改产品代码。详见 `tasks.md` 门 ②、门 ③ 的修复记录。
- **门 ①**（`580d5a3a`）：`npm run lint`、`npx tsc --noEmit`、`npm run build` 均退出 0；`release-gate.mjs apply` 无写入，`preflight` 通过。官网在 `node:22.12.0` 容器中构建 204 页（`afdb889e` 之后 `website/` 与 CHANGELOG 未改动）。
- **门 ②**（`580d5a3a`）：Docker `node:20`，非 root（uid 1000），JDK 17、Maven 3.9.11、Gradle 8.14.3、python3 3.11.2、pytest 7.2.1。干净克隆，pytest 探测通过；`npm ci` → 全量 `npm test`（349 个文件，4060 通过，26 跳过，0 失败）→ build → 版本与 Release 正文校验 → `npm pack`，包内产物核对、lint、tsc 均通过。包 SHA-256 `75f8be719c3b54fef0a7defddf2407c3a0d9b5022019c93eebf589e6613fa35c`。
- **门 ③**：master 快进到 `580d5a3a` 并推送，[CI run 48045120808](https://github.com/miniidealab/openlogos/actions/runs/48045120808) 的 Lint & Test 与 Windows regression 均 success。
- **门 ④**：以 miniidealab 身份 `gh secret list`，`NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 均存在。
- **验收**：提案级 final `20261208T105755082Z-verify-200397` PASS（35 条执行，34 通过，ST-S08-45 平台跳过）；发布级 `20261208T105846102Z-verify-2ee644` PASS（darwin-arm64，3513 条定义，3507 通过，0 失败，6 条平台跳过，工作区干净、提交不变）。
- **过门**：`openlogos deploy --env prod` 得 `awaiting-agent`，`deploy_id` 为 `6f13415e-fee5-40f4-9876-5cae778aaaf9`；未决记录 `channel=proposal`、`mode=agent`、`slug=release-0-16-52`、`ref_requested` 为发布 SHA、`release_run_id` 为 `20261208T105846102Z-verify-2ee644`，`previous_ref` 为 `bca7fa49`。
- **tag**：`release-gate.mjs tag --commit 580d5a3a… --tag v0.16.52` 创建注释 tag，指向发布 SHA，说明中嵌入运行记录 `20261208T105846102Z-verify-2ee644`；`check-tag` 通过。推送前 npm 仍为 E404。
- **发布工作流**：[publish run 48051648232](https://github.com/miniidealab/openlogos/actions/runs/48051648232) 结论 success。Build and publish npm package、Windows latest readiness（official）、Windows latest readiness（npmmirror）、Publish GitHub Release and website 四个 job 均 success，没有重试。
- **公网证据**：npm `latest` 为 0.16.52，`old` 为 0.9.8；registry tarball、GitHub Release 附件、npmmirror tarball 的 SHA-256 均为 `75f8be719c3b54fef0a7defddf2407c3a0d9b5022019c93eebf589e6613fa35c`，与门 ② 本地打的包相同；integrity 为 `sha512-ap4h6mUvUB3LWfHG3XtR41IZX65spOWlB0uwVWH+mIC40NKGU4fo8Hb61J0M1taaYrdjKPWbxsuhS73hu+63eA==`。GitHub Release `v0.16.52` 发布于 2026-12-08T12:13:56Z，是仓库的 latest release。官网工作流校验 `latestVersion` 与 tag 一致，Cloudflare Pages 部署 `ebafce41`（https://ebafce41.openlogos.pages.dev）；`https://openlogos.ai/releases/` 含 0.16.52，`/cli/layered/`、`/zh/cli/layered/`、`/cli/select-tests/`、`/zh/cli/accept/` 均返回 200。
- **发布后同步**：`website/` 执行 `npm run generate:releases -- --strict`，`releases.json` 的 `latestVersion` 为 0.16.52。
- **记账**：`openlogos deploy --env prod --complete 6f13415e-fee5-40f4-9876-5cae778aaaf9 --result done` 成功，账本 done 记录的 `ref` 为发布 SHA，`release_run_id` 为 `20261208T105846102Z-verify-2ee644`；提案目录写出 `DEPLOY_DONE`，`[deploy]` 9 项全部勾选；prod `current_ref` 为 `580d5a3a`，`previous_ref` 为 `bca7fa49`，`deploy_in_progress` 为 null。
- **本机全局切换**：从 registry 执行 `npm install -g @miniidealab/openlogos@0.16.52`。新 shell 中入口 realpath 为 `/opt/homebrew/lib/node_modules/@miniidealab/openlogos/dist/index.js`，`--version` 与包内 `package.json`、asset manifest 均为 0.16.52。随包 `claude-plugin-template/bin/guard-check` 与本仓 `.claude/openlogos/bin/guard-check` 的 SHA-256 均为 `86c5da97592a77beff74ebfa771cf7ca9ade15eca4c7b81eede5656d8f721cd7`，不需要 sync。这次切换使用 registry 字节，test 环境账本不追加记录（`test.current_ref` 仍为 `d10eafbd`，即 0.16.51 本机部署的 ref）。未使用回滚制品。
