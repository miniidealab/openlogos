## ADDED — OpenLogos 0.16.37 本机测试环境发布（layered-lite-tier）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.37`**：这是本提案批准的交付版本（需求 AC-LAYERED-LITE-18）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.36`、提交 `18fcf043` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.36` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次部署成功、期间无其他部署时，为提交 `18fcf043`（0.16.36） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`18fcf043`，0.16.36）只是观测值。

### 部署目标与授权边界

把「分层验收简易档与全量回归提醒」装进本机全局安装态（功能规格 §2.118）：

- `openlogos layered enable` 接受 `--lite`、`--proposal-only`；简易档下声明不可用不再扩大范围。
- 分层开启（两个档位）时，未扩大到全量且提案集合为空的验收以 `layered_set_empty` 判 FAIL。
- `openlogos layered status` 给出只读的集合预览 `plan`。
- 提案级验收、`openlogos layered status` 与 `openlogos status` 给出全量回归提醒。
- guard 的审批提示按档位区分；生成指令与 code-implementor 技能同步更新。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C05）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.37 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求；本仓已声明的验收要求不变。ST-S13-87 使用本仓 `cli/node_modules` 中已有的 vitest。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署；`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.36`；`npm view @miniidealab/openlogos@0.16.37 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-LAYERED-LITE-18、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.37`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.37]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：分层验收简易档——`openlogos layered enable --lite`（提案的「受影响场景」声明缺失或无效时不再扩大到按模块或全量）与 `--lite --proposal-only`（只跑本提案用例）；`openlogos layered status` 的只读集合预览 `plan`；提案级验收、`openlogos layered status` 与 `openlogos status` 的全量回归提醒 `release_debt`；验收历史 `layers` 摘要的 `tier`。
   - **Changed**：分层开启（完整档与简易档）时，未扩大到全量且验收集合为空的提案级验收改判 FAIL（`layered_set_empty`），不再「没跑任何用例就通过」；guard 对开启简易档的审批提示写明档位；code-implementor 技能在分层开启时交付前自测只跑集合预览中的用例。
   - **升级提示**：未开启分层的项目行为不变；已开启的项目按完整档；使用开关命令前先在项目执行一次 `openlogos sync`；存量项目要先让测试入口按清单选文件才省时；jest 与 JUnit 项目暂无入口模板。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.37`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-399～UT-S13-438、ST-S13-81～ST-S13-90、UT-S09-529～UT-S09-541、UT-S11-116～UT-S11-120、ST-S11-55；
  - S13 既有的分层验收、开启与自检、共享路径覆盖声明、按清单选文件与验收历史用例；
  - S32 既有的分层开启时切片 checkpoint 基线部分用例；
  - S09 既有的分层验收开关命令受限用例（UT-S09-507～UT-S09-517）与 S08 生成指令用例（UT-S08-97～UT-S08-100）；
  - S11 既有的 status 用例；S43 读取 `openlogos layered status --format json` 的用例（UT-S43-25）；
  - S27 的 loop 计次用例（`layered_set_empty` 照常计次）；
  - asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。
- **本仓自身已开启分层验收（完整档）**：本提案的验收集合不为空，不触发空集合判定；验收输出新增的 `layers.tier`、`release_debt` 为预期变化。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.37`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/spec/test-results.md`、`logos/spec/cli-json-output.md`、`logos/spec/pretooluse-guard.md`、`logos/spec/agents-md.md` 与 `logos/skills/code-implementor/SKILL.md` 应与根 `spec/`、`skills/` 的同名文件逐字节一致；
   - 根 `AGENTS.md` 与 `CLAUDE.md` 的「openlogos CLI 规则」一节末尾多出简易档一段，既有的分层验收开关一段逐字不变；
   - 项目内的 guard 副本更新为按档位给出审批提示的版本；
   - 本仓的 `logos/logos.config.json` 不因 sync 改变，档位仍为完整档——本方案不在本仓开启简易档；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.37 分层验收简易档安装态 smoke（SMOKE-core-412～421）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.37`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.36 之后：
  - 配置中的 `tier`、`proposal_only` 被旧版忽略，已开启简易档的项目按完整档验收（声明不可用时重新扩大），不会少验；
  - 空集合不再判 FAIL，恢复 0.16.36 的行为；
  - 0.16.37 期间写入的 `layers.tier` 被旧版读取方忽略，不影响读取；
  - 旧版不认识 `--lite`、`--proposal-only`，带这两个参数的开关命令按用法错误拒绝。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后重新部署并重跑 smoke。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机 `logos/environments.yaml`；不在本仓执行开关命令、不改本仓 `logos/logos.config.json` 的档位。
- 不为用全局 CLI 推进的其他项目开启简易档：由各项目的用户自行决定并经宿主审批。

### 追溯

- 需求：AC-LAYERED-LITE-01～AC-LAYERED-LITE-18；功能规格：§2.118；决策：C01～C06。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.37 分层验收简易档安装态 smoke（SMOKE-core-412～421）」。
