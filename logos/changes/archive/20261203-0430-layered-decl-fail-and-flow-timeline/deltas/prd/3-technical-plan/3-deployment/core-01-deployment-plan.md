## ADDED — OpenLogos 0.16.39 本机测试环境发布（layered-decl-fail-and-flow-timeline）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.39`**：这是本提案批准的交付版本（需求 AC-LAYERED-STRICT-12）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.38`、提交 `cdec5c00` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.38` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `cdec5c00`（0.16.38） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `cdec5c00`、`previous_ref` 为 `e81507aa`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.38。此时要回到 0.16.38 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref cdec5c00a3bf3db16b5136bec57a8738433f9dbd`），并在部署记录中写明。

### 部署目标与授权边界

把「分层验收不再因提案缺陷扩大范围；批准方案时间」装进本机全局安装态（功能规格 §2.120）：

- 分层开启时，「受影响场景」声明不可用判 `layered_declaration_unusable`，提案起点不可用判 `layered_base_ref_unavailable`，都在执行测试之前；按模块扩大删除。
- change-lint 两条警告的文字；生成指令中简易档一段；change-writer 技能「受影响场景」段指引。
- `next --auto` 放行 plan-exit 时写入带 `approved_at` 的 `PLAN_APPROVED`。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C05）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：用户 2026-12-03 对本提案授予一镜到底的 standing 授权（部署、smoke、archive 不再逐门确认）；`git push` 与 Team 需求确认完成仍先问用户。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.39 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.38`；`npm view @miniidealab/openlogos@0.16.39 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-LAYERED-STRICT-12、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.39`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.39]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Changed**：分层验收开启时（完整档与简易档一致），提案「受影响场景」声明缺失、无效、`unknown` 或引用不存在的场景，提案级验收在执行测试之前判 FAIL（`layered_declaration_unusable`）；提案起点不可用（不是 git 仓库、guard 缺 `baseRef`、`baseRef` 本地不可达、差异计算失败）判 FAIL（`layered_base_ref_unavailable`，不计入修复迭代）；不再扩大到按模块或全量。声明 `shared_change: true` 与没有活跃提案时照常全量。简易档的 `layered_declaration_not_expanded` 警告不再产生。`change-lint` 两条警告文字说明将判失败。
   - **Added**：`openlogos next --auto` 放行「批准方案」门时，`PLAN_APPROVED` 写入 `{"schema":"openlogos/plan-approved@1","approved_at":…}`；verify JSON 新增 `layers.base_ref`。
   - **升级提示**：已开启分层验收的项目，在途提案的「受影响场景」段缺失或写成 `unknown` 时，升级后验收会失败——按报告补齐声明，说不清波及范围时声明 `shared_change: true`；不是 git 仓库的项目请关闭分层验收。使用前先在项目执行一次 `openlogos sync` 更新生成指令与技能副本。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.39`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案新增与改写的用例：UT-S13-439～UT-S13-450、ST-S13-91、ST-S13-92，以及改写的 UT-S13-228～232、234、236、237、271、272、293、307、310、311、314、379、382～385、394、401、403～406、ST-S13-78、81、82；UT-S24-37～UT-S24-41、ST-S24-16；UT-S35-231、UT-S35-236；
  - S13 既有的分层验收、共享路径覆盖声明、简易档、集合预览与发布级用例；
  - S32 切片 checkpoint 的基线部分用例（三层集合计算的调用方）；
  - S27 implement 循环的免计次用例；
  - S09 / S24 中 `PLAN_APPROVED` 的派生与 UI provenance 用例；
  - S08 生成指令用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。
- **本仓自身已开启分层验收（简易档）**：本提案的「受影响场景」段已评估为 `assessed`，提案级验收集合不为空。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.39`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - 根 `CLAUDE.md`、`AGENTS.md` 的简易档一段与 `spec/agents-md.md` 的新文案逐字一致，其余托管段不变；
   - `logos/skills/change-writer/SKILL.md` 与根 `skills/` 的同名文件逐字节一致；`logos/spec/` 下随本提案修改的规范与根 `spec/` 逐字节一致；
   - 本仓的 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.39 分层验收判失败与批准时间安装态 smoke（SMOKE-core-429～434）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.39`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.38 之后：
  - 声明不可用与起点不可用重新扩大范围，不再判失败；
  - 已写入的 `PLAN_APPROVED` JSON 照常被旧版按存在性读取，不受影响。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**。重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机 `logos/environments.yaml`；不改本仓 `logos/logos.config.json` 与 `logos/logos-project.yaml`。
- 不替用全局 CLI 推进的其他项目补「受影响场景」段。

### 追溯

- 需求：AC-LAYERED-STRICT-01～AC-LAYERED-STRICT-12、AC-PLAN-APPROVED-AT-01～03；功能规格：§2.120；决策：C01～C05。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.39 分层验收判失败与批准时间安装态 smoke（SMOKE-core-429～434）」。
