## ADDED — OpenLogos 0.16.50 本机测试环境发布（external-env-definition）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、部署前检查、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.50`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.49`、提交 `3c75da29` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.49` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `3c75da29`（0.16.49） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时依据上一批部署记录（deploy 5b3c9fdd）得到的 `test.current_ref` 为 `3c75da296f90a3bd5199b7ba394c96781206e604`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.49。此时要回到 0.16.49 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 3c75da296f90a3bd5199b7ba394c96781206e604`），并在部署记录中写明。
>
> **本次部署不使用外部环境定义**：部署本仓 CLI 时执行环境中不得设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`。部署前只做存在性检查 `test -z "${OPENLOGOS_EXTERNAL_ENVIRONMENTS+x}"`（退出码 0 即未设置；不输出任何变量的值，也不用 `env`、`printenv` 等列出全部变量），部署记录只写检查结论。检查不通过（该变量已被设置）时**停止本次部署并报告**，不得在当前 shell 中清除或改写该变量后继续——改变派发方提供的环境来源违反外部环境定义硬红线；由派发方（或用户）以未设置该变量的环境重新发起部署。test 环境的定义、门禁与回滚只按仓库登记表执行。

### 部署目标与授权边界

把外部环境定义（功能规格 §2.130、`spec/environments.md` §17，Team #34 第 1 项）与生成指令中的外部环境定义硬红线装进本机全局安装态。CLI 能力随全局包立即生效；硬红线随托管指令生成，各项目执行 `openlogos sync` 后才写入其 AGENTS.md / CLAUDE.md。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，提案决策 C01）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.50 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交；`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认合并后的规格、切片代码与验收报告都已提交、工作区干净。
   - 合并后的规格按本次 `openlogos merge` 给出的规格提交清单 `commit_paths` 以 `git add -f -- <清单>` 暂存；
   - 验收历史以 `git add -f -- logos/resources/verify/history/<本提案的记录>` 暂存；
   - 不执行无路径参数的 `git add -u` / `git add .`。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.49`；`npm view @miniidealab/openlogos@0.16.50 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.50`，一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。升版后再改随包文件时，执行 `cd cli && npm run build`，随包资产生成步骤会重建派生文件并重算清单。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.50]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：外部环境定义——环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 指向一份 JSON 文件，提供环境的身份、tier、health 与版本地址、密钥变量名；与仓库登记表按环境 id 合并（治理字段取外部、部署配置取仓库），全部读环境的命令按合并结果工作，不改写工作区文件；外部定义覆盖的环境不执行仓库门禁（由派发方把关）；`env list` / `env show`、部署账本与部署报告标明来源、文件摘要与目标指纹；外部定义非法时报 `ENV_EXTERNAL_INVALID` 或 `ENV_REGISTRY_INVALID` 并拒绝执行（#34）。
   - **Changed**：生成的 AI 指令新增硬红线「AI 不得设置或提供外部环境定义」。
   - **接入提示**：升级后在各项目执行 `openlogos sync`，更新 AGENTS.md / CLAUDE.md 中的硬红线。

### 部署前检查

部署前的 verify 负责提案级回归，脚本不跑测试。本仓已开启分层验收（简易档），升版后、部署前只做以下检查，不另行裸跑全量 `npm test`：

- **构建与制品**：`cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`。`npm run build` 会执行随包资产生成步骤，之后工作区不应再有派生文件变化；若有，提交后再部署。
- **提案测试**：交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试（本提案用例 UT-S41-40～52、ST-S41-09～10、UT-S08-111～114 与主链路用例）。`plan.gate_block` 不为空时先按它修正提案。然后由 `openlogos verify` 给出提案级 PASS（部署前置第 1 条）。
- **全量回归**：需要发布级全量证据时，按 verify 的授权规则另行运行 `openlogos verify --release`。test 环境未配置 `require_release_pass`，本次部署不以它为前置。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.50`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`；
   - 本次账本记录不带 `environment_source` 等外部来源字段（本次未使用外部定义）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期读回：
   - 根 `CLAUDE.md`、`AGENTS.md` 的两档授权语义硬红线列表末尾多出外部环境定义硬红线，其余托管文字与托管段外内容不变；
   - `logos/spec/environments.md` 等受版本控制的同步副本与根 `spec/` 逐字节一致；
   - `.claude/settings.json` 与 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.50 外部环境定义安装态 smoke（SMOKE-core-464～465）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.50`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：
  1. 先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对；
  2. 再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装；
  3. 回退后在本仓执行 `openlogos sync`，恢复 0.16.49 生成的指令。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：部署账本只新增可选字段，既有记录照常读取。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不在本仓设置外部环境定义；不改本机的环境登记表；不改 RunLogos 与各宿主 guard。

### 追溯

- Team 需求：openlogos #34（第 1 项）。
- 规格依据：功能规格 §2.130；`spec/environments.md` §17；`spec/agents-md.md`「两档授权语义的『外部环境定义』硬红线条目」；提案决策 C00～C08。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.50 外部环境定义安装态 smoke（SMOKE-core-464～465）」。
