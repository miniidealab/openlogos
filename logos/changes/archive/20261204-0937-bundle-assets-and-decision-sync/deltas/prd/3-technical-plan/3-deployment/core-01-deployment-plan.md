## ADDED — OpenLogos 0.16.47 本机测试环境发布（bundle-assets-and-decision-sync）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、部署前检查、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.47`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.46`、提交 `4d366ae7` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.46` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `4d366ae7`（0.16.46） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `4d366ae7`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.46。此时要回到 0.16.46 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 4d366ae76c46dd2a46f74e74aa9b26b81090aa0c`），并在部署记录中写明。

### 部署目标与授权边界

把规格提交清单、决策计数器对齐、生成的指令文件第 5 步与重建后的插件技能副本装进本机全局安装态（功能规格 §2.127，Team #31、#32）。RunLogos driver 调用的是本机全局 `openlogos`，只有安装后合并才输出 `commit_paths` 并对齐计数器；指令文件第 5 步要在各项目执行 `openlogos sync` 后才更新。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，提案决策 C03）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.47 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交；本仓已执行 `node scripts/release-gate.mjs apply`，本机 `verify.pre_run_command` 为 `cd cli && node scripts/test-with-assets-check.mjs`；`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认合并后的规格、切片代码与验收报告都已提交、工作区干净。
   - `logos/resources/` 下新建的规格按本次合并的 `commit_paths` 以 `git add -f` 暂存，已跟踪文件以 `git add -u -- <path>` 暂存；
   - 验收历史以 `git add -f -- logos/resources/verify/history/` 暂存；
   - 一次性补齐的 D03、D05、D13、D14 与 S41～S46 场景文档以 `git add -f` 随代码提交（功能规格 §2.127.5）。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.46`；`npm view @miniidealab/openlogos@0.16.47 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.47`。本提案实现后，该脚本以 `--source repo` 调用清单生成器，一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。升版后再改随包文件时，执行 `cd cli && npm run build`，随包资产生成步骤会自动重建插件技能副本并重算清单。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.47]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：
     - `openlogos merge` 不更新 `decision_counter.next_id`。现在每次合并与资源索引一并对齐到「已落盘最大编号 + 1」，只升不降（#32）。
     - 合并新写出、被 `.gitignore` 排除的规格文件不会随规格提交入库。现在 `openlogos merge` 给出规格提交清单（JSON `commit_paths`）与 `git add -f` 提示，中断后重试可以取回同一份清单（#32）。
   - **Changed**：
     - 生成的 AI 指令文件变更流程第 5 步写明按规格提交清单强制入库。
     - Claude 插件随包的技能副本按源技能全部重建：刷新 8 个过期副本，新增 brownfield-adopter、slice-planner（#31）。
   - **开发**：`npm run build` 与测试编译自动重建插件技能副本并重算随包清单，CI 与验收中只校验；清单生成器须以 `--source repo` / `--source package` 指定来源（#31）。
   - **接入提示**：升级后在各项目执行 `openlogos sync`，更新 AGENTS.md / CLAUDE.md 第 5 步；计数器落后的项目会在下一次合并时自动前移。本仓已有检出执行一次 `node scripts/release-gate.mjs apply`，把本机验收预跑命令迁移为显式资产校验入口。

### 部署前检查

部署前的 verify 负责提案级回归，脚本不跑测试。本仓已开启分层验收（简易档），升版后、部署前只做以下检查，不另行裸跑全量 `npm test`：

- **构建与制品**：`cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`。`npm run build` 会执行随包资产生成步骤，之后工作区不应再有派生文件变化；若有，提交后再部署。
- **提案测试**：交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试（本提案用例 UT-S08-102～108、ST-S08-46、UT-S09-585～591、ST-S09-228 与主链路用例）。`plan.gate_block` 不为空时先按它修正提案。然后由 `openlogos verify` 给出提案级 PASS（部署前置第 1 条）。
- **全量回归**：需要发布级全量证据时，按 verify 的授权规则另行运行 `openlogos verify --release`。test 环境未配置 `require_release_pass`，本次部署不以它为前置。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.47`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期读回：
   - 根 `CLAUDE.md`、`AGENTS.md` 变更流程第 5 步含「按 `openlogos merge` 给出的规格提交清单强制入库」字样，其余内容只随指令模板变化；
   - `logos/spec/` 中 `cli-json-output.md`、`change-management.md` 与根 `spec/` 逐字节一致；
   - `.claude/settings.json` 与 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.47 随包资产与合并产物入库安装态 smoke（SMOKE-core-458～459）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.47`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：
  1. 先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对；
  2. 再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装；
  3. 回退后在本仓执行 `openlogos sync`，使指令文件回到 0.16.46 的第 5 步。已写入 `SPEC_MERGED` 的 `commit_paths` 与已前移的计数器对旧版本无害：旧版本忽略多出的字段，计数器只升不降。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：`SPEC_MERGED` 只新增可选字段，登记表与提案标记结构不变。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改 RunLogos。

### 追溯

- Team 需求：openlogos #31、#32。
- 规格依据：功能规格 §2.127；`spec/cli-json-output.md`「openlogos merge 规格提交清单」；`spec/change-management.md`「合并后的规格提交：按规格提交清单入库」；提案决策 C01～C08。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.47 随包资产与合并产物入库安装态 smoke（SMOKE-core-458～459）」。
