## ADDED — OpenLogos 0.16.38 本机测试环境发布（fix-change-lint-delta-false-rejects）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.38`**：这是本提案批准的交付版本（需求 AC-LINT-DELTA-15）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.37`、提交 `e81507aa` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.37` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `e81507aa`（0.16.37 的第二次部署，即帮助文本修复后的制品） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `e81507aa`、`previous_ref` 为 `75072ef4`（两者都是 0.16.37：上一个提案在 smoke 回流后重新部署过一次），只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.37。此时要回到 0.16.37 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref e81507aa8510dd4b16cbed7edd396c43dc69680e`），并在部署记录中写明。

### 部署目标与授权边界

把「准入检查对合法 delta 的受理修正」装进本机全局安装态（功能规格 §2.119）：

- api 目录下未声明 `openapi` 的 JSON 只查重复键与语法，根不限类型。
- SQL delta 按可执行语句分为建表与增量迁移；增量迁移可以作为独立文件合并，不能整份替换建表文件。
- 页面原型文件名接受任何已登记模块的前缀。
- api-designer、db-designer、merge-executor、change-writer 四份技能同步修订。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C05）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.38 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求。SQLite 与 PostgreSQL 相关用例在本机没有对应适配器时按降级结论断言，不依赖数据库服务。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署；`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.37`；`npm view @miniidealab/openlogos@0.16.38 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-LINT-DELTA-15、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.38`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.38]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：`change-lint` / `merge` 不再拒绝三类合法 delta——`logos/resources/api/` 下未声明 `openapi` 的 JSON（只查重复键与语法，根可以是对象、数组或标量）；只修改已有表的 SQL 增量迁移（作为独立的迁移文件，只需 `ALTER TABLE` 或 `CREATE INDEX` 语句与迁移回滚说明）；其他已登记模块前缀的页面原型（`<模块>-NN-<slug>.html`）。
   - **Changed**：SQL delta 的种类按可执行语句判断，注释与字符串里的关键字不算，注释按项目的数据库方言识别；SQLite 项目的增量迁移不在空库执行，`change-lint` 给一条降级警告；MySQL 带版本号的可执行注释按 `tech_stack.database.version` 判断；`prototype_basename_invalid` 的提示列出可用的模块前缀；api-designer、db-designer、merge-executor、change-writer 技能同步。
   - **升级提示**：以前通过的 delta 结论不变；增量迁移不能用来整份替换已有的建表文件，请新建独立的迁移文件；已有 OpenAPI 文件的整文件替换内容必须保留 `openapi` 声明；使用前先在项目执行一次 `openlogos sync` 更新技能副本。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.38`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S39-94～UT-S39-112、ST-S39-36～ST-S39-39、UT-S35-240～UT-S35-244、ST-S35-40、UT-S09-542～UT-S09-548、ST-S09-223；
  - S39 既有的整文件协议用例：OpenAPI 与 SQL 整文件标记、SQL 分层校验与适配器路由、编排 JSON、Markdown 新建整文件；
  - S35 既有的 L4 non-Markdown 判定、降级留痕进 warnings、L7 UI 声明用例；
  - S09 既有的 UI-first 原型对账、provenance 与原型落盘用例（`core-` 前缀的期望不变）；
  - baseline 应用与 merge 修正路径（amend）中调用整文件校验入口的用例；
  - 技能插件副本与 asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。
- **本仓自身已开启分层验收（完整档）**：本提案触及 S39、S35、S09，提案级验收集合不为空。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.38`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/skills/api-designer/SKILL.md`、`logos/skills/db-designer/SKILL.md`、`logos/skills/merge-executor/SKILL.md`、`logos/skills/change-writer/SKILL.md` 应与根 `skills/` 的同名文件逐字节一致；
   - `logos/spec/proposal-ui-ux-first.md` 应与根 `spec/` 的同名文件逐字节一致；
   - 根 `AGENTS.md`、`CLAUDE.md` 与项目内的 guard 副本不应变化；
   - 本仓的 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.38 准入检查受理修正安装态 smoke（SMOKE-core-422～428）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.38`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.37 之后：
  - 三类 delta 重新被拒，用到它们的提案在回退期间无法合并；
  - 已经合并落盘的普通 JSON、迁移文件与原型不受影响，旧版不会回头校验已落盘的文件；
  - `tech_stack.database.version` 被旧版忽略。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**——安装态仍是旧制品时重跑 smoke 只会以同样原因失败。此时提案已过「待部署」阶段，`openlogos deploy --env test` 默认落到版本通道并以 `DEPLOY_REF_REQUIRED` 拒绝，重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机 `logos/environments.yaml`；不改本仓 `logos/logos.config.json` 与 `logos/logos-project.yaml`。
- 不替用全局 CLI 推进的其他项目（如 markdown6）重写它们被卡住的 delta：由各项目按新规则自行处理。

### 追溯

- 需求：AC-LINT-DELTA-01～AC-LINT-DELTA-16；功能规格：§2.119；决策：C01～C07。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.38 准入检查受理修正安装态 smoke（SMOKE-core-422～428）」。
