## ADDED — OpenLogos 0.16.32 本机测试环境发布（layered-status-enable）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.32`**：这是本提案批准的交付版本（需求 AC-LAYERED-CMD-18）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。版本检查分两个时点，见「部署前置与版本」。
>
> **回滚身份的取值规则**：下文的 `0.16.31`、提交 `fe0e4ad` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.31` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、期间无其他部署时，为提交 `fe0e4ad`（0.16.31） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`fe0e4ad`，0.16.31）只是观测值，单独记作审计信息，不作为回退目标的依据。

### 部署目标与授权边界

把本提案新增的命令与 guard 判定装进本机全局安装态。行为差异如下：

- 新增命令族 `openlogos layered`：`status`（只读）、`enable`、`disable`（只写 `logos/logos.config.json` 的 `verify.layered.enabled`）（功能规格 §2.113）。其他项目与 RunLogos 装上全局 CLI 之后才能调用。
- 分层开启且完成的提案级验收，在验收历史记录中多写一个可选的 `layers` 摘要。verify 的门禁结论、JSON 输出与验收报告不变。
- guard 把 `openlogos layered enable` / `disable` 识别为受限命令：Claude Code 与 Cursor 交宿主原生审批；qoder / workbuddy / zcode 适配层提前拒绝。各项目经 `openlogos sync` 更新托管的 guard 副本后生效。
- **其他已初始化项目的过渡**：本次部署只同步本仓。全局 CLI 装上 0.16.32 之后，其他项目里的 guard 仍是旧副本，不认识这两条命令。为此 `enable` / `disable` 在写入前确认所在项目的托管资产是当前 CLI 的版本，不是时以 `LAYERED_SYNC_REQUIRED` 拒绝并提示在该项目执行 `openlogos sync`（功能规格 §2.113.8A）；`layered status` 不受影响。部署不代替其他项目执行 sync。
- 生成指令「openlogos CLI 规则」一节末尾多一段分层验收开关的说明（initial、launched、mixed 三种视图都生成），经 `openlogos sync` 进入各项目的 AGENTS.md / CLAUDE.md。
- 本次部署**不改变本仓的开关取值**：本仓已于 2026-11-28 开启分层验收，部署与 sync 过程不执行 `openlogos layered enable` / `disable`。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本提案不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`，未开启人工验收。
- **版本号边界**：0.16.32 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **验收环境前置**：本提案不新增验收环境要求。本仓已声明的 `linux-nondump-cc`、`pytest-available` 保持不变，verify 照常预检。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件，以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史，以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：
   - `cli/package.json` 的版本应为 `0.16.31`（本机全局版本，未发布到 npm）；
   - `npm view @miniidealab/openlogos@0.16.32 version` 应返回 E404。
   - 任一不符：**停止，不升版**，也不自行改取其他版本号。由用户决定新的目标版本，并同步修订需求 AC-LAYERED-CMD-18、本节与安装态 smoke 用例中的版本号（已合并的规格经增量修正合并），重新获得批准后再继续。
5. **升版**：检查通过后，在实现中执行 `node cli/scripts/bump-version.mjs 0.16.32`，由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.32]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：
     - `openlogos layered status [--format json]`：只读报告分层验收的生效配置（是否开启、主链路上限、`shared_paths` 清单与来源、非法字段）、主链路小节（条数、上限、结构问题）、上一次验收的测试入口是否收窄，以及就绪问题清单（阻塞项与提示）。
     - `openlogos layered enable` / `openlogos layered disable`：只把 `logos/logos.config.json` 的 `verify.layered.enabled` 写为 `true` / `false`，其他内容不变；已是目标值时不写文件。`enable` 在配置结构错误、主链路小节写错或超过上限时拒绝并列出问题。两条命令都要求所在项目已用当前 CLI 执行过 `openlogos sync`，否则拒绝并提示先同步。关闭后提案级验收恢复为项目原有的验收范围（配置了按模块限定范围的项目仍按模块执行）。
     - 验收历史记录的可选字段 `layers`（扩大级别、执行集合条数、集合内收到结果的用例数、集合外结果行数），由分层开启且完成的提案级验收写入。
   - **Changed**：
     - guard：`openlogos layered enable` / `disable` 成为受限命令。Claude Code 与 Cursor 由宿主对这一次调用弹出原生审批；qoder / workbuddy / zcode 适配层一律拒绝，由用户在终端执行。`openlogos layered status` 不受限。
     - 生成指令（AGENTS.md / CLAUDE.md）「openlogos CLI 规则」一节新增分层验收开关的说明，任何生命周期的项目都生成。
   - **升级提示**：升级到 0.16.32 后，每个项目在第一次使用 `openlogos layered enable` / `disable` 之前，先在该项目执行一次 `openlogos sync`。
7. **部署时的检查**：部署前 `cli/package.json` 的版本应已是 `0.16.32`。部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.32`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-345～UT-S13-369、ST-S13-65～ST-S13-74、UT-S09-507～UT-S09-517、UT-S08-97～UT-S08-100；
  - S13 既有用例，尤其是：分层验收的三层集合、扩大规则、`main_path_invalid` / `main_path_over_limit` 门禁、`layered_runner_not_narrowed` 警告；验收历史的记录构造、读取校验、`history list` / `history show`；`select-tests`（UT-S13-327～344、ST-S13-59～64）；
  - S09 既有的受限命令用例（`ignore`、`exempt`、`approve`、`--force-promote`、`accept`），以及 qoder / workbuddy / zcode 适配层的既有用例；
  - S19（smoke）既有用例中与验收历史相关的部分：smoke 记录不写 `layers`，读取照常通过；
  - S08（init / sync）既有用例：生成指令的既有条目、技能与规范的托管副本与根文件一致；
  - 命令注册、帮助文字与 i18n 的既有用例，verify golden，asset-manifest 自洽用例。
- **本仓验收历史的兼容**：升版后本仓既有的历史记录（都没有 `layers`）照常被 `openlogos history list` 读取，不产生损坏警告。在部署记录中写明。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道），按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于 `0.16.32`，且等于回执的 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息；部署成功后再读一次，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）；
   - 全局 `openlogos layered --help` 可执行，列出 `status`、`enable`、`disable`；全局 `openlogos layered status --format json` 在本仓根目录可执行、退出码 0（只读）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件（本次为 `pretooluse-guard.md`、`cursor-plugin.md`、`cli-json-output.md`、`test-results.md`、`agents-md.md`），与根 `spec/` 同名文件逐字节一致；
   - 读回 AGENTS.md / CLAUDE.md：「openlogos CLI 规则」一节末尾含分层验收开关的说明（`openlogos layered enable` / `disable` / `status`），恰好出现一次；「保护范围配置」条目不变；其余变化只来自版本戳；
   - sync 之后在本仓根目录执行全局 `openlogos layered status --format json`，`managed_assets.ok` 为 `true`；sync 之前执行一次并记录 `managed_assets` 的取值（预期 `ok` 为 `false`），作为「存量项目需要先 sync」的现场佐证。两次都只执行只读的 `status`；
   - 读回本仓托管的 guard 副本（`.claude/openlogos/bin/guard-check` 等），含 `layered-enable` / `layered-disable` 的识别；不入库的托管副本不强行加入；
   - 读回 `logos/logos.config.json`：`verify.layered.enabled` 与部署前相同，sync 没有改动配置；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；
   - 若 sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖两组用例：
   - 本次行为用例：「OpenLogos 0.16.32 分层验收开启与自检安装态 smoke（SMOKE-core-385～392）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

   本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。安装态 smoke 只在一次性项目中执行开关命令，不改本仓的配置。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，流程不推进。
- **装入的版本不是 `0.16.32`**（回执、源码候选版本或全局 `--version` 任一不符）：视为部署不符合本方案，不执行 smoke 的通过判定；按「成功部署后要回退」回到部署前的版本，查明原因后重新部署。
- **成功部署后要回退**：
  - 先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（本次部署成功、期间无其他部署时为提交 `fe0e4ad` 的 0.16.31；期间另有成功部署时以读到的值为准），再执行 `openlogos deploy --env test --rollback`。
  - 视图值为 null 时，命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
  - 回退后的影响：
    - 全局 CLI 不再有 `layered` 命令；已经写入的 `verify.layered.enabled` 照常生效，开关仍可按旧办法（立案或用户手改）修改。
    - 0.16.32 期间写入的历史记录带 `layers` 字段，0.16.31 读取时忽略它、照常读取记录；不需要迁移或清理。
    - 各项目已经 sync 的 guard 副本仍把这两条命令当作受限命令，对不存在的命令无影响；回退后重新 sync 即恢复旧副本。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：只新增一个可选的历史字段，旧记录不改写。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、不改本仓 `logos/environments.yaml`；不改写其他仓库，不替其他项目开启或关闭分层验收。
- 不在本仓执行 `openlogos layered enable` / `disable`。
- 不提供 RunLogos 的入口，不更新官网文档页。

### 追溯

- 需求：AC-LAYERED-CMD-01～AC-LAYERED-CMD-19；功能规格：§2.113；决策：C01、C02、C03。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.32 分层验收开启与自检安装态 smoke（SMOKE-core-385～392）」。
