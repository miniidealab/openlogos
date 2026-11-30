## ADDED — OpenLogos 0.16.36 本机测试环境发布（verify-precheck-not-loop-iter）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.36`**：这是本提案批准的交付版本（需求 AC-LOOP-PRECHECK-10）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.35`、提交 `1e3ff752` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.35` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次部署成功、期间无其他部署时，为提交 `1e3ff752`（0.16.35） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`1e3ff752`，0.16.35）只是观测值。

### 部署目标与授权边界

把「环境与分层问题不计入修复迭代」装进本机全局安装态（功能规格 §2.117）：

- 活跃提案的 verify 以四种环境与分层原因判 Gate FAIL 时不追加 `LOOP_ITERS`。
- 活跃提案的 `loop_state` 收敛与升级分开判定；切片 final 路径的正式结果取自验收历史。
- 免计次运行的验收历史记录带 `formal_final_before`。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.36 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求；本仓已声明的验收要求不变。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署；`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.35`；`npm view @miniidealab/openlogos@0.16.36 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-LOOP-PRECHECK-10、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.36`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.36]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：环境预检拒绝（`verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid`）与用例分层错误（`case_tier_mismatch`）不再计入活跃提案的修复迭代；补好环境后不会直接撞上 `loop-exhausted`，也不会被此前的 PASS 判为已收敛。
   - **Added**：验收历史记录的可选字段 `formal_final_before`。
   - **升级提示**：账本格式不变、不回溯清理此前已误计的行；initial 项目不受影响。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.36`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S27-41～UT-S27-61、ST-S27-14～ST-S27-16；
  - S27 既有的 loop 计次、收敛、升级与切片 repair budget 用例（UT-S27-01～UT-S27-40、ST-S27-01～ST-S27-13）；
  - S13 既有的环境预检、用例分层与验收历史用例；
  - S31 切片 checkpoint / final 用例；
  - asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.36`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。读回 `logos/spec/flow-spec.md`、`logos/spec/test-slice-manifest.md`、`logos/spec/cli-json-output.md` 等受托管的规范，应与根 `spec/` 同名文件逐字节一致；受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.36 环境与分层问题不计入修复迭代安装态 smoke」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.36`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.35 后计次恢复引入前的口径；0.16.36 期间写入的 `formal_final_before` 被旧版读取方忽略，不影响读取。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后重新部署并重跑 smoke。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机 `logos/environments.yaml` 与 `logos/logos.config.json`。

### 追溯

- 需求：AC-LOOP-PRECHECK-01～AC-LOOP-PRECHECK-10；功能规格：§2.117；决策：C01、C02。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.36 环境与分层问题不计入修复迭代安装态 smoke」。
