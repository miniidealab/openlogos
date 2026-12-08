# 变更提案：release-0-16-52

> module: core | created: 2026-12-08

## 变更原因
用户要求把当前版本正式发布到公网（「我现在准备把当前版本正式发布到公网,请帮我准备下」，2026-12-07；「按推荐来,0.16.52,写完提案停下我来driver」，2026-12-08）。

现状（2026-12-08 已核实）：
- npm `dist-tags` 为 `{ old: '0.9.8', latest: '0.16.22' }`，官网 latest 同为 0.16.22；prod 的 `current_ref` 为 `bca7fa49`（0.16.22），`previous_ref` 为 `5263ff27`（0.16.21）。
- 0.16.23～0.16.51 共 29 个版本只经 `openlogos deploy --env test` 装在本机全局，`npm view @miniidealab/openlogos@0.16.51` 与 `@0.16.52` 均为 E404。本地分支 `feat/ontology-layer`（HEAD `2efc4bc3`）比 `origin/master` 超前 163 个提交，`origin/master` 是其祖先，可以快进。
- 这 29 个版本累计交付：verify 环境要求声明与平台跳过、失败用例复跑、分层验收（`openlogos layered`，两个档位、主链路用例、`release_debt` 提醒）、按清单选测试文件（`openlogos select-tests`，vitest / pytest / jest / JUnit）、冒烟阶段人工验收（`openlogos accept`、`[manual]` 用例）、发布级验收与 prod 门禁（`verify --release`、`require_release_pass`）、合并目标保护与 `merge --restore-drift`、规格提交清单 `commit_paths`、提案默认部署环境、外部环境定义（`OPENLOGOS_EXTERNAL_ENVIRONMENTS`）、`openlogos branch integrate`，以及一批 guard、change-lint、merge 与 Cursor hook 的修复。
- 0.16.35 起本仓 prod 写有 `require_release_pass: true`，`deploy-done --env prod` 被拒；prod 发布须按已合并部署方案「本仓 prod 发布（release-gate-and-shared-coverage）」执行。本次是该流程首次用于真实公开发布：`release-gate.mjs check-tag` 从未在真实 tag 上运行过。当前提交 `verify --release --check` 为 `valid: false`（`no_conclusive_run`）；`node scripts/release-gate.mjs preflight` 已通过。
- 这 29 个版本的测试只在本机 macOS 跑过。0.16.7 发布时曾因零回归基线固化 macOS 沙箱根而在 Linux 失败（release-0-16-7 决策 C11），公开前须在 Linux 干净克隆上验证。
- 官网文档自 0.16.22 起没有覆盖新能力：没有 `accept`、`layered`、`select-tests` 命令页；`verify`、`smoke`、`deploy`、`env`、`merge`、`change`、`branch`、`status` 等命令页，以及 `environments`、`test-results`、`change-management`、`branch-sync`、`cli-json-output`、`pretooluse-guard` 等规范页，都没有写 0.16.23 以来的行为。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 发布链路整条复用已合并的「本仓 prod 发布（release-gate-and-shared-coverage）」七步：`release-gate.mjs apply / preflight / tag / check-tag / deploy-website`、`verify --release`、`openlogos deploy --env prod` 的发布级门禁、publish.yml（check-tag → npm publish → Windows 双源就绪 → GitHub Release → 官网），不新建发布机制。
  - 推 tag 前的门 ①～④ 沿用 0.16.21 公开发布方案（release-0-16-21 决策 C05）。
  - smoke 判据沿用 0.16.21 公开发布 smoke（SMOKE-core-328～333）的口径，只把安装态检查对象换成本次公开的能力。
  - 升版用既有 `cli/scripts/bump-version.mjs`，官网发布数据用既有 `npm run generate:releases`。
- 为什么不能更小：用户选择补齐 0.16.23～0.16.51 全部新能力的官网文档（决策 C03），文档与版本须在同一 tag 上线。29 个版本从未在 Linux 上跑过，门 ② 不能省（决策 C04）。prod 门禁要求发布级 PASS，`verify --release` 不能省。
- 本提案主动砍掉的：
  - 不改 CLI 运行时行为与根规格。代码只动升版、发布说明、官网文档、smoke runner，以及本仓发布入口 `scripts/release-gate.mjs tag` 对提案通道未决记录的受理（C12）。
  - 「本仓 prod 发布」通用节只改第 1、4 步，让本仓发布可以在唯一活跃提案内经提案通道过门（C12）；其余各步与失败处置不改，本次其余差异只写进本版本的发布方案节。
  - 不在本机补做官网上传（档 C）；npm 已发布后的下游失败一律按通用节在原 run 中重试（C06）。
  - 不补 0.16.22 之前就已存在、但官网缺页的命令（`baseline-seed`、`feature-backfill`）。
  - 不修 Team #37（场景计数器问题），留给下一个提案。
  - 不发布 0.16.23～0.16.51 的原号。
  - 不清理历史 `cli/rollback/` 制品。

## 变更类型
设计级（本仓发布入口的打 tag 门禁新增受理提案通道的未决记录（C12），修订功能规格 §2.116.8、通用节「本仓 prod 发布」第 1、4 步与 S43 测试用例；其余为公开发布与官网文档：升版、发布说明、官网文档与 smoke runner 属代码，新增本版本的部署方案节与 smoke 用例。不改 CLI 运行时行为与需求）

## 变更范围
- 影响的需求文档：无
- 影响的功能规格：`core-01-feature-specs.md` §2.116.8「本仓的接入（C02）」的「固定提交」条：过门可用版本通道，或唯一活跃提案的提案通道（C12）
- 影响的业务场景：S43（测试用例 `core-S43-test-cases.md` 新增 UT-S43-30：`release-gate.mjs tag` 受理提案通道未决记录的条件与拒绝情形；场景文档不改）
- 影响的 API：无（CLI 工具）
- 影响的 DB 表：无
- 影响的编排测试：无
- 部署方案：`core-01-deployment-plan.md` 修改「本仓 prod 发布（release-gate-and-shared-coverage）」的「发布步骤」第 1、4 步（C12）；新增「OpenLogos 0.16.52 公开发布（release-0-16-52）」，在七步之内写本次差异
- smoke 用例：`core-smoke-test-cases.md` 新增「OpenLogos 0.16.52 公开发布 smoke」，自 SMOKE-core-468 起连续编号
- 代码（merge 后由切片实现）：
  - 升版 0.16.52，改动 `cli/package.json`、插件清单、asset-manifest 与候选 / 回滚常量，由 `bump-version.mjs` 一次更新；
  - CHANGELOG `## [0.16.52]`；
  - 官网英文摘要 `website/src/data/release-summaries-en.mjs`；
  - 官网中英文文档补齐；
  - 公开发布 smoke runner `scripts/smoke-public-release-0-16-52.js` 与其自测；
  - `scripts/release-gate.mjs` 的 `tag` 受理提案通道未决记录（C12），`RELEASING.md` 发布前检查清单第 1、4 步同步，新增 UT-S43-30 测试。
- 官网文档（`website/src/content/docs/` 与 `zh/` 同步）：
  - 新增 CLI 页：`accept`、`layered`、`select-tests`；
  - 修订 CLI 页：`index`、`verify`、`smoke`、`deploy`、`deploy-done`、`env`、`approve`、`merge`、`change`、`change-lint`、`branch`、`status`、`history`、`slice`；
  - 修订规范页：`environments`、`test-results`、`change-management`、`branch-sync`、`cli-json-output`、`pretooluse-guard`、`tasks-spec`、`agents-md`；
  - 修订 Skill 页：`change-writer`、`test-writer`、`code-implementor`、`deployment-designer`、`merge-executor`；
  - 同步侧边栏。
  - 最终页面清单在切片中按 `openlogos --help` 实际输出与 CHANGELOG 0.16.23～0.16.51 逐节复核。

## 部署影响
- 是否需要部署：是
- 部署原因：用户要求把当前版本正式发布到公网（决策 C01、C02），目标为 prod，不按登记表默认环境 test 部署。内容是公开发布 0.16.52 到 npm、GitHub Release 与官网（含文档），并把本机全局切换为 registry 上的 0.16.52。prod 写有 `require_release_pass: true`：部署前须对发布提交取得本机平台的发布级 PASS，否则停在 `DEPLOY_RELEASE_UNVERIFIED`，只能靠该提交上真实通过的 `openlogos verify --release` 满足。prod 未配置 `promote_from`、`require_approval` 与人工验收
- 影响环境：prod
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（回滚目标为已公开的 0.16.22）
- 是否需要 smoke：是

## UI/UX 变更声明

```yaml
ui_impact: false            # 本次是否触及界面（GUI 项目才有意义）
design_system_mode: generated   # generated | fallback（fallback 时须填 design_system_fallback_reason）
design_system_fallback_reason: ""
pages: []                   # 每项 {id, prototype: core-NN-<slug>.html, description}
```

## 决策澄清

```yaml
schema: openlogos/clarification@1
mode: adaptive
status: complete
impacts:
  data:
    status: none
    reason: "CLI 无业务数据库；本提案不改任何持久化格式，不涉及迁移"
  compatibility:
    status: none
    reason: "不改 CLI 运行时行为；0.16.23～0.16.51 各自的兼容性已在对应提案决策并写入 CHANGELOG 升级提示，本提案只汇总进 0.16.52 条目"
  security_privacy:
    status: none
    reason: "不新增权限、凭据或数据外发；npm 与 Cloudflare 发布凭据继续由 GitHub Actions secrets 持有（本提案不在本机补做官网上传），provenance 沿用既有 --provenance；官网文档只描述已发布行为，不写外部环境定义的具体文件内容"
  public_release:
    status: required
    reason: "本提案即公开发布：npm publish、Git tag、GitHub Release 与官网部署（含文档）均对外可见，npm 版本号不可复用，已由用户决定（C01、C03）"
  external_commitment:
    status: none
    reason: "不涉及第三方服务或新的外部交付承诺；公开发布本身由 release 类用户决定覆盖"
decisions:
  - id: C01
    category: release
    source: user
    question: "是否公开发布？以哪个版本号发布？"
    answer: "「我现在准备把当前版本正式发布到公网」（2026-12-07）；「按推荐来,0.16.52,写完提案停下我来driver」（2026-12-08）"
    choice: "公开发布 0.16.52：经 v0.16.52 tag 触发 publish.yml，执行 npm publish（latest）、GitHub Release 与官网同步；0.16.23～0.16.51 不以原号公开，内容并入 0.16.52"
    reason: "本机全局已装的 0.16.51 是本地构建，改写 CHANGELOG 与官网后字节不同，原号公开会出现同号不同字节；v0.16.23～v0.16.51 tag 从未推送、registry 均为 E404，跳号与 0.16.21 先例一致（release-0-16-21 决策 C01）"
    rejected: "0.16.51 原号公开（同号不同字节）"
  - id: C02
    category: deployment
    source: user
    question: "部署到哪里、如何部署、如何回滚、以什么为成功证据？"
    answer: "「我现在准备把当前版本正式发布到公网」（2026-12-07）"
    choice: "目标为登记表 prod（npm registry、GitHub Release、Cloudflare Pages 官网），另把本机 npm 全局切换为 registry 上的 0.16.52。部署方式：prod 为 agent 方式，按 plan_section「本仓 prod 发布（release-gate-and-shared-coverage）」七步执行，差异见 C05、C06。回滚：npm 版本不可撤回；档 D 用 npm dist-tag 把 latest 指回 0.16.22，并 deprecate 0.16.52；官网有误时以新 patch 修复前滚。成功证据：v0.16.52 触发的 publish.yml 同一 run 中 publish、Windows 双源就绪（windows-latest）与分发三个 job 全部 success（允许在同一 run 内重试失败的 job，复用冻结制品，不重新 npm publish），不接受本机补做官网作为成功证据；且 openlogos smoke --env prod 下本提案新登记的 SMOKE ID 与复用的通用用例通过"
    reason: "目标环境取用户原话（公网即 prod）。部署方式有依据：env show prod 的 environment.deploy 为 mode agent、plan_section「本仓 prod 发布（release-gate-and-shared-coverage）」，已合并部署方案有同名章节。回滚有依据：environment.deploy 存在且 current_ref 为 bca7fa49（0.16.22），回滚目标取该版本。smoke 证据有依据：logos.config.json 的 smoke.command（node scripts/run-smoke.js）。prod 无 promote_from / require_approval / 人工验收；require_release_pass 为 true"
  - id: C03
    category: release
    source: user
    question: "官网文档补到什么程度？"
    answer: "「按推荐来」（2026-12-08，推荐项为补齐 0.16.23～0.16.51 的全部新能力）"
    choice: "本提案同时交付发布与官网中英文文档补齐，覆盖 0.16.23～0.16.51 的全部新能力（页面清单见「变更范围」）；文档随同一 v0.16.52 tag 的 publish.yml 部署上线"
    reason: "用户选择；一次 tag、一次官网部署，文档与版本同时上线"
    rejected: "只补缺的命令页与版本记录"
  - id: C04
    category: release
    source: user
    question: "推 tag 前是否保留 Linux 干净克隆预演？"
    answer: "「按推荐来」（2026-12-08，推荐项为保留）"
    choice: "保留门 ②：docker node:20、非 root、具备 sqlite3、cc、可执行的 python3 与 pytest（与 publish.yml 在全量测试前安装 Python 与 pytest 一致；ST-S13-61 等用例调用真实解释器），先在容器内以运行测试的同一非 root 用户克隆并检出发布提交，再在仓库根运行 node scripts/check-pytest-available.mjs 确认（proposal-r2 F4），之后按 publish.yml 同序 npm ci → 全量 npm test → build → 版本一致性校验 → npm pack，另跑 lint 与 tsc；docker node:22.12.0 中官网可构建；任一失败不推 tag"
    reason: "0.16.23～0.16.51 的测试从未在 Linux 上跑过；运行锁、进程组、沙箱、git 子进程等与平台相关（0.16.7 先例）"
    rejected: "只依赖 GitHub CI"
  - id: C05
    category: deployment
    source: agent
    choice: "在本提案内走 prod 发布，以提案通道代替通用节第 1 步的「没有活跃提案」与第 4 步的版本通道：唯一活跃提案为本提案且 proposal_step 为 ready-to-deploy；发布提交 SHA 即 deploy 时的 HEAD；在该 SHA 上 verify --release 取得 Gate PASS 后执行 openlogos deploy --env prod（默认即提案通道），得到 awaiting-agent 与 deploy_id，未决记录 channel 为 proposal、slug 为 release-0-16-52。现有 release-gate.mjs tag 只受理版本通道未决记录（channel 不是 version 即拒绝），本提案按 C12 先让它受理唯一活跃提案的提案通道未决记录，再用同一未决记录串起打 tag、--complete 与 smoke；按七步完成 tag 与发布后，先写部署报告再 --complete <deploy_id> --result done，由 CLI 写 DEPLOY_DONE。不使用 deploy-done，不使用 --force-promote"
    reason: "版本通道不读写提案文件，提案不会得到 DEPLOY_DONE，smoke 与 archive 无法在提案流程内推进；environments §11.5 允许 agent 方式提案通道，--complete 时要求报告存在。「没有活跃提案」的用意是发布提交已定稿：本方案要求发布 SHA 之后不再改动工作区，部署报告等发布后记录另行提交，不改发布 SHA"
    rejected: "先归档本提案、再以版本通道发布（发布后 smoke 失去提案上下文，本提案新登记的 SMOKE 不进覆盖集合）"
  - id: C06
    category: release
    source: agent
    choice: "顺序：规格、代码、验收报告全部提交，取得发布 SHA → 门 ①、门 ② → 本地 master 快进到发布 SHA 并推送（门 ③：GitHub CI 的 Lint & Test 与 Windows regression 均 success）→ 门 ④（gh secret list 只查存在性）→ 在发布 SHA 上 verify --release，须 Gate PASS（可与门 ③ 并行）→ openlogos deploy --env prod → release-gate.mjs tag --commit <SHA> --tag v0.16.52 → 推送 tag → 监视 publish.yml → 发布后同步（releases.json）→ 部署报告 → --complete → 本机全局切换 → smoke。CI 失败按通用节「失败处置」三分支：① 确认 0.16.52 未发布（check-tag、npm ci、npm test、构建、版本校验或 npm publish 之前失败，且 registry 无 0.16.52）：以 --result failed 结束本次部署，保留 tag 与失败证据，停下等用户选定新版本号并修订本提案（C10）；②′ 确认已发布但 publish job 未成功（registry 已接受、客户端未收到成功）：保留未决记录、tag 与冻结制品，不重跑 publish，停下交由用户决定（delta-r1 F3）；① 也包括 npm publish 命令本身失败而 registry 确认无 0.16.52 的情形；② 确认已发布、只是 Windows 双源就绪或分发失败：不结束部署，保留同一 tag、SHA 与冻结制品，在原 run 中重试失败的 job，仍不能完成时未决记录保持占用、交由人决定；③ 发布结果未知：先核验再归入前两种。不在本机执行 deploy-website 或 wrangler 补做官网"
    reason: "已核实 git merge-base --is-ancestor origin/master HEAD 成立，快进不产生合并提交；publish.yml 以 tag 所指提交为准。本机 deploy-website 只核对发布级 PASS，不等待 Windows 双源就绪，也不做工作流上传前的 latestVersion 比对，官网发布数据缓存仍为 0.16.22 时可能上线错误版本；工作流的分发 job 依赖 publish 与 windows-latest，且上传前校验官网 latest，原 run 重试即满足已合并方案「公开 tag 发布的 Windows 公网升级就绪门」的制品交接和恢复规则"
  - id: C07
    category: release
    source: agent
    choice: "新登记 0.16.52 公开发布 smoke（自 SMOKE-core-468 起）与 runner scripts/smoke-public-release-0-16-52.js：判据沿用 SMOKE-core-328～333（registry 身份与 provenance、Release 同源、官网 latest 与英文摘要、Linux 容器内 registry 安装态），安装态检查对象改为本次公开的能力（layered status、select-tests、verify --release --check、branch integrate 的拒绝路径、accept 的 guard 提示、env show 的 require_release_pass）；另加 v0.16.52 注释 tag 携带发布级运行记录且指向发布 SHA，以及官网中英文新页可达且内容与发布版本一致。窗口为活跃变更 release-0-16-52 或 OPENLOGOS_PR1652_SMOKE=1，环境变量一律 OPENLOGOS_PR1652_ 前缀；docker、网络或 gh 认证缺失时显式 skip"
    reason: "0.16.21 runner 绑定已归档 slug；0.16.23～0.16.51 的安装态 runner 只验本地 tarball，不能证明 registry 包可用；check-tag 首次真实运行需要留证"
  - id: C08
    category: release
    source: agent
    choice: "CHANGELOG 新增 ## [0.16.52] 公开发布条目，面向从 0.16.22 升级的用户汇总 0.16.23～0.16.51 的 Added / Changed / Fixed，以及合并后的升级提示（各项目执行 openlogos sync；分层验收、发布级门禁、人工验收、验收环境要求的启用方式），并写「从 0.16.22 升级」指引；## [0.16.23]～## [0.16.51] 只在首行「本机全局发布（未发布到 npm）」后补「内容并入 0.16.52」，其余逐字不改；英文摘要只新增 '0.16.52'"
    reason: "publish.yml 以 ## [V] 节作为 Release 正文；未公开的版本不出现在 releases.json"
  - id: C09
    category: acceptance
    source: agent
    choice: "官网文档的事实来源为根 spec/、CHANGELOG 0.16.23～0.16.51 各节、openlogos --help 与 --format json 的实际输出，以及相关 Skill 的 SKILL.md，写成面向用户的摘要，中英文同步。来源冲突时以 CLI 实际行为为准，在部署记录中列出，不在本提案修根文件"
    reason: "与 release-0-16-21 决策 C09 同一口径；本提案不改 CLI 与根规格"
  - id: C10
    category: release
    source: agent
    choice: "执行授权按 CLAUDE.md 两档授权语义。用户以 openlogos next --auto 启动 driver，即对本提案以下动作构成 standing 授权：merge、verify、verify --release、推送 master、推送 v0.16.52 tag、在原 publish.yml run 中重试失败的 Windows 或分发 job、smoke、archive 与最终 git push。以下须用户另行决定，不在 standing 授权内：档 D（npm dist-tag / npm deprecate）回滚；0.16.52 确认未发布后改用新 patch 版本（新版本号、CHANGELOG、tag、smoke 目标均须随用户决定修订本提案后重来，不自动推下一个 tag）；原 run 重试仍无法完成时的后续处置。硬红线不在授权之列：DEPLOY_RELEASE_UNVERIFIED 只能靠该 SHA 上真实通过的 verify --release 满足，不改登记表、不换版本、不用 deploy-done 或 --force-promote"
    reason: "用户明确「写完提案停下我来driver」，延续 0.16.21 由 driver 跑完 plan 之后流程的做法"
  - id: C11
    category: deployment
    source: agent
    choice: "公网制品就绪后，本机全局从 registry 安装 @miniidealab/openlogos@0.16.52，替换本地构建的 0.16.51。不经 openlogos deploy --env test 切换，test 账本不追加记录；切换前把当前全局 0.16.51 打包为回滚制品并记录 SHA-256，切换失败时以绝对路径回装该制品"
    reason: "与 0.16.21 先例（决策 C06）一致；本仓 dogfood 与 RunLogos driver 调用全局 openlogos，应与公网包同源"
  - id: C12
    category: release
    source: agent
    choice: "scripts/release-gate.mjs tag 在现有版本通道之外，受理同时满足以下条件的 prod 未决记录：channel 为 proposal、mode 为 agent、slug 非空且等于 logos/.openlogos-guard 的 activeChange；环境身份、ref_requested 等于要打 tag 的 SHA、该 SHA 在发布平台上有发布级 PASS 三项核对保持不变。guard 缺失、无法解析或 slug 不一致时拒绝，提示写明两种合法通道。通用节「本仓 prod 发布」第 1 步改为「没有活跃提案，或唯一活跃提案即本次发布提案且处于 ready-to-deploy」，第 4 步改为「版本通道（无活跃提案）或提案通道（发布提案内）过门」；功能规格 §2.116.8「固定提交」、RELEASING.md 清单同步；新增 UT-S43-30 覆盖受理与拒绝情形，UT-S43-27 的版本通道行为不变"
    reason: "评审 proposal-r1 F1：现有 tag 门禁先要求 channel 为 version 与 mode 为 agent，提案通道未决记录在打 tag 前必被拒；版本通道又不写提案的 DEPLOY_DONE，提案内 smoke 与 archive 无法推进。用同一未决记录串起 tag、完成部署与 smoke，并保留环境、通道身份、SHA 与发布级 PASS 的核对"
    rejected: "先归档本提案、再以版本通道发布：发布后的 releases.json 提交与部署报告失去提案归属，本提案新登记的 SMOKE 不在提案上下文中执行"
unresolved: []
defaults:
  - "本仓 .gitignore 排除 logos/resources/*：只以 git add -f -- <具体文件> 纳入本提案自己产生的验收历史——提案级 verify、verify --release（run_id 取自其 JSON 输出）与 smoke 各自写出的记录，逐个核对记录的 slug 为 release-0-16-52 或 commit.head 为发布 SHA；不对 logos/resources/verify/history/ 整目录暂存（该目录现有属于 layered-two-tier-scope、merged-target-protection 的未跟踪记录）。verify --release 的记录随发布后的证据提交，不改发布 SHA；注释 tag 使用 release-gate.mjs 读取的原始记录。部署报告以 git add -f 纳入。"
  - "新增 smoke ID 自 SMOKE-core-468 起连续编号（现最大业务编号 SMOKE-core-467；SMOKE-core-901、950 为夹具专用编号）。"
  - "Team #37（场景计数器）不在本提案范围。"
```

## 验收标准
- 自动验收环境要求：无（runner 自测使用隔离夹具，不访问网络、docker 或 gh；公网检查只在部署后的 smoke 中执行）
- 平台限定用例：无
- 需要人参与的验收：无（prod 未开启人工验收；推送 tag 与档 D 回滚的人类确认点见决策 C10）

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: "S43"
    reason: "本提案在 core-S43-test-cases.md 新增 UT-S43-30：release-gate.mjs tag 受理唯一活跃提案的提案通道未决记录（C12），并修订功能规格 §2.116.8 的固定提交条；S43 既有的版本通道打 tag、check-tag 与 deploy-website 用例依赖同一入口，须回归"
```

## 变更概述
本提案把本机已交付的 0.16.23～0.16.51 以 **0.16.52** 公开发布到 npm、GitHub Release 与官网，并把本机全局切换为 registry 上的 0.16.52。规格新增两处：部署方案的「OpenLogos 0.16.52 公开发布（release-0-16-52）」一节，在「本仓 prod 发布」七步之内写本次差异；以及「OpenLogos 0.16.52 公开发布 smoke」（SMOKE-core-468 起）。另修改通用节第 1、4 步与功能规格 §2.116.8，让本仓发布入口 `release-gate.mjs tag` 受理唯一活跃提案的提案通道未决记录（C12），S43 新增 UT-S43-30。本次差异包括：提案通道过门、推 tag 前四道门（门 ② 含 pytest）、master 快进、CI 失败按通用节三分支处置（不在本机补做官网；0.16.52 未发布时停下等用户定新版本）、档 D 回滚与本机全局切换。

merge 后由切片完成发布制品与打 tag 门禁改动：用 `bump-version.mjs` 升版 0.16.52，写 CHANGELOG `## [0.16.52]` 汇总条目与英文摘要，补齐官网中英文文档（新增 `accept`、`layered`、`select-tests` 页，修订受影响的命令页、规范页、Skill 页与侧边栏），实现公开发布 smoke runner 及其隔离自测。

验收后由 driver 执行 `[deploy]`。先取得发布 SHA 并通过门 ①～④ 与 `verify --release`，再经 `openlogos deploy --env prod` 过门，用 `release-gate.mjs tag` 创建 v0.16.52 并推送。由 publish.yml 完成 check-tag、npm 发布、Windows 就绪检查、Release 与官网发布。发布后依次同步 releases.json、写部署报告、`--complete` 落账、切换本机全局，最后跑 prod smoke。
