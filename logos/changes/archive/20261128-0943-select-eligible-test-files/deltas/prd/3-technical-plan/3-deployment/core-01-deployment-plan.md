## ADDED — OpenLogos 0.16.31 本机测试环境发布（select-eligible-test-files）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、验收环境前置、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.31`**：这是本提案批准的交付版本（需求 AC-SELECT-TESTS-13）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。版本检查分两个时点，见「部署前置与版本」。
>
> **回滚身份的取值规则**：下文的 `0.16.30`、提交 `fd2b067` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.30` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、期间无其他部署时，为提交 `fd2b067`（0.16.30） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`fd2b067`，0.16.30）只是观测值，单独记作审计信息，不作为回退目标的依据。

### 部署目标与授权边界

把本提案新增的命令与模板装进本机全局安装态。行为差异如下：

- 新增只读命令 `openlogos select-tests`：按 verify 注入的用例清单找出测试文件（功能规格 §2.112）。其他项目的测试入口装上全局 CLI 之后才能调用它。
- `spec/test-results.md` 新增「按清单选文件的测试入口」模板；`skills/code-implementor/SKILL.md` 要求新生成的项目带上这个入口。两者经 `openlogos sync` 进入各项目的托管副本。
- `spec/test-results.md` 的 TypeScript 与 Python reporter 模板各改一处清空逻辑（经入口启动时只追加），Python 模板改为从测试函数本名提取编号。只影响此后按模板生成的 reporter。
- `openlogos verify` 的行为、JSON 字段与原因代码不变。本仓自己的测试入口与 reporter 不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C01）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本提案不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`，未开启人工验收。
- **版本号边界**：0.16.31 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **验收环境前置**：本提案在「验收标准」中声明了 `check:pytest-available`。
   - `[code]` 任务新增 `scripts/check-pytest-available.mjs`（只读：依次尝试 `python3`、`python`，执行 `<解释器> -m pytest --version`，退出码为 0 即通过），并把 `{ "name": "pytest-available", "command": "node scripts/check-pytest-available.mjs" }` 写入本仓 `logos/logos.config.json` 的 `verify.requirements.checks`，既有的 `linux-nondump-cc` 保留。
   - 写提案时本机未安装 pytest。verify 之前由用户在本机装好 pytest；安装方式由用户决定，实现与部署过程不代为安装。未装时 verify 判 `verify_env_not_ready`，不得以跳过用例或移除该检查的方式绕过。
   - 本仓 CI（`.github/workflows/ci.yml`、`publish.yml`）在执行 `npm test` 之前安装 Python 与 pytest，由 `[code]` 任务修改。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件，以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史，以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：
   - `cli/package.json` 的版本应为 `0.16.30`（本机全局版本，未发布到 npm）；
   - `npm view @miniidealab/openlogos@0.16.31 version` 应返回 E404。
   - 任一不符：**停止，不升版**，也不自行改取其他版本号。由用户决定新的目标版本，并同步修订需求 AC-SELECT-TESTS-13、本节与安装态 smoke 用例中的版本号（已合并的规格经增量修正合并），重新获得批准后再继续。
5. **升版**：检查通过后，在实现中执行 `node cli/scripts/bump-version.mjs 0.16.31`，由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.31]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：
     - `openlogos select-tests --include <glob> [--exclude <glob>] [--format json]`：读取 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，在 `sourceRoots.test` 下由 `--include` 限定的测试文件中，按用例编号的连字符写法与下划线写法找出要执行的文件。只读；拿不准时不收窄；清单为空数组时表示执行零条。
     - `spec/test-results.md` 新增「按清单选文件的测试入口」：vitest 的 Node 入口、配置函数与 runner，pytest 的入口与 `conftest.py` 收集阶段筛选。
   - **Changed**：
     - reporter 模板（TypeScript、Python）：环境中有 `OPENLOGOS_TEST_RESULTS_RESET=1` 时只追加、不清空结果文件，由测试入口在每次框架运行之前清空一次；此前按文件隔离执行多个测试文件时，后一个文件会抹掉前一个文件的结果。
     - Python reporter 模板：用例编号改为只从测试函数本名提取，文件名或类名里的编号不再被当作用例编号。
     - code-implementor 技能：创建共享 reporter 的同一批里生成按清单选文件的测试入口，并把 verify 的测试命令指向它；自检新增对应条目。
7. **部署时的检查**：部署前 `cli/package.json` 的版本应已是 `0.16.31`。部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.31`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-327～UT-S13-344、ST-S13-59～ST-S13-64，其中 ST-S13-61 真实执行 pytest；
  - S13 既有用例，尤其是：分层验收的收窄通道与 `layered_runner_not_narrowed` 警告、切片 checkpoint 的 `owned` 范围与 `result_outside_eligible_scope`、账本一致性（`unknown_test_result_id`、`manual_test_result_id`）、验收环境要求的对账与预检、本仓测试入口按清单选文件（UT-S13-323～326）；
  - S08（sync）既有用例：技能与规范的托管副本与根文件一致；
  - 命令注册、帮助文字与 i18n 的既有用例，verify golden，asset-manifest 自洽用例。
- **本仓的测试入口不变**：`cli/vitest.config.ts` 与 `cli/test/eligible-file-selection.ts` 不改，本仓 verify 的选文件结果不变。在部署记录中写明这一点。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道），按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于 `0.16.31`，且等于回执的 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息；部署成功后再读一次，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）；
   - 全局 `openlogos select-tests --help` 可执行，列出 `--include`、`--exclude`、`--format`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件（本次为 `test-results.md`、`cli-json-output.md`），与根 `spec/` 同名文件逐字节一致；
   - 读回 `logos/skills/code-implementor/SKILL.md` 及各宿主的技能托管副本，与根 `skills/code-implementor/SKILL.md` 一致，含「第四步：生成按清单选文件的测试入口」；读回 `logos/spec/test-results.md` 中两份 reporter 模板，含 `OPENLOGOS_TEST_RESULTS_RESET` 的判断；
   - AGENTS.md / CLAUDE.md 的变化只来自版本戳；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；不入库的托管副本不强行加入；
   - 若 sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖两组用例：
   - 本次行为用例：「OpenLogos 0.16.31 按清单选测试文件安装态 smoke（SMOKE-core-380～384）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

   本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。安装态 smoke 只使用 Node 的测试入口模板，不要求本机有 pytest。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **verify 因 `verify_env_not_ready` 失败（缺 pytest）**：由用户装好 pytest 后重新执行 verify；不移除检查，不改用例。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，流程不推进。
- **装入的版本不是 `0.16.31`**（回执、源码候选版本或全局 `--version` 任一不符）：视为部署不符合本方案，不执行 smoke 的通过判定；按「成功部署后要回退」回到部署前的版本，查明原因后重新部署。
- **成功部署后要回退**：
  - 先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（本次部署成功、期间无其他部署时为提交 `fd2b067` 的 0.16.30；期间另有成功部署时以读到的值为准），再执行 `openlogos deploy --env test --rollback`。
  - 视图值为 null 时，命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
  - 回退后的影响：全局 CLI 不再有 `select-tests` 命令。按模板写的测试入口调用它会得到非零退出，按模板规则执行原测试命令——验收照常进行，只是不收窄。不涉及任何持久文件格式，不需要迁移。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：命令只读，不改任何持久文件的格式。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、不改本仓 `logos/environments.yaml`；不改写其他仓库，不替其他项目生成或改写测试入口。
- 不把本仓自己的测试入口换成 `select-tests`。
- 不代为安装 pytest。

### 追溯

- 需求：AC-SELECT-TESTS-01～AC-SELECT-TESTS-15；功能规格：§2.112；决策：C01。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.31 按清单选测试文件安装态 smoke（SMOKE-core-380～384）」。
