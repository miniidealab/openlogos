# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.17.3] - 2026-12-20

本机测试候选版本，尚未公开发布。

### Changed

- 调整 Antigravity CLI 与 Pi 的宿主守卫状态语义：移除 `antigravity project-hook` 的硬编码阻断，统一按 `measured` 实测表与版本摘要比对判定；登记本机实测版本 `antigravity@1.6.1`（`project-hook`）与 `pi@1.10.0`（`tui`/`rpc`/`print`/`json`），入口启动时采集客户端版本写入运行证据，观测到工具检查后返回 `ready` / `unattended_ready=true`，安装或运行故障继续严格阻断，文本输出明确区分「故障阻断」「运行观测中」与「已就绪」。
- `openlogos init --ai-tool` 与 `openlogos adopt --ai-tool` 支持逗号分隔与重复传参一次性配置多宿主（如 `--ai-tool claude-code,antigravity,pi`），保留 `.agents/hooks.json`、`.agents/openlogos/antigravity.cjs`、`.pi/extensions/openlogos.ts` 守卫资产与 `openlogos sync` 幂等同步。

## [0.17.2] - 2026-12-20

本机测试候选版本，尚未公开发布。

### Added

- `openlogos smoke --env <env>` 支持按 smoke 规格表「目标环境 / Target Environment」列筛选当前环境的自动用例：支持多环境分隔、通配词与未声明目标环境的通用用例；有环境登记表时经 `resolveEnvironment` 归一化别名；与按模块限定范围正交叠加，同步作用于提案变更 smoke 覆盖校验与范围外结果过滤（兼容旧 runner 输出的其他环境 skip 行）。

## [0.17.1] - 2026-12-20

本机测试候选版本，尚未公开发布。

### Changed

- `change-writer` 技能（中英文 `SKILL.md` / `SKILL.en.md` 与随包插件副本）在 Step 4「最小实现论证 / Minimal Implementation Rationale」填写要点中补充参照对齐提示：用户指定参照时，优先复用其实现，逐项对齐实际行为，只保留有明确需求或可验证技术依据的差异。未新增检查、评分、审批或输出模板。

## [0.17.0] - 2026-12-18

本机测试候选版本，尚未公开发布。

### Added

- 新项目用 `openlogos init --ai-tool antigravity` 或 `--ai-tool pi` 选择宿主。存量项目可用 `adopt` 接入，已初始化项目用 `init --ai-tool` 追加。`all` 包含两端。
- 两端共用 `AGENTS.md` 和 `.agents/skills/`。升级后执行 `openlogos sync`，核对资产并重开会话。同步和上线会保留用户配置、第三方扩展及禁用项，遇到归属冲突时提示具体路径。
- `openlogos status` 按启动实例报告安装、加载、检查和故障。项目授信须由本人决定，不能替代工具审批。Antigravity 项目 Hook 未运行或超时时可能放行，Pi 扩展也须实际加载。检查记录满 60 秒即过期，缺少对应版本和模式的真机验证时不可无人值守。

## [0.16.52] - 2026-12-08

自 0.16.22 以来的首个公开版本，合并 0.16.23～0.16.51 的全部能力，同步发布 npm、GitHub Release 与官网文档。

### Added

- **发布级验收与部署门禁**：`openlogos verify --release` 对当前提交做全量验收，要求工作区干净，并对跳过做严格判定；`openlogos verify --release --check [--commit <sha>]` 只读查询目标提交在本机平台上有没有有效的发布级结论。登记表门禁字段 `require_release_pass: true` 的环境，部署前要求请求提交有发布级 PASS，否则以 `DEPLOY_RELEASE_UNVERIFIED` 零执行停下；`deploy-done` 对这类环境拒绝。
- **分层验收**：`openlogos layered status` 只读自检（含集合预览 `plan`），`openlogos layered enable [--lite]` / `openlogos layered disable` 切换开关（AI 执行时需宿主审批）。开启后，提案级 verify 只执行本提案用例、受影响场景用例与「主链路用例」：简易档只跑本提案与主链路，完整档另跑有 delta 的受影响场景。提案脚手架新增「受影响场景」段；`release_debt` 提醒还有多少提案没有被发布级验收覆盖。
- **按清单选测试文件**：`openlogos select-tests --include <glob>` 读取 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，只读给出要执行的测试文件；测试入口模板覆盖 vitest、pytest、jest 与 JUnit（Maven / Gradle）。
- **冒烟阶段人工验收**：smoke 规格可写 `[manual]` 人工用例；登记表 `manual_acceptance` 按环境开启后，自动阶段通过时给出待验收清单，人工结果只能由人用 `openlogos accept` 记录，AI 不得执行。
- **verify 环境要求与失败复跑**：`verify.requirements` 声明验收需要的环境变量、命令与检查，缺项时在执行测试之前判 FAIL；提案新增「验收标准」段并与配置对账。失败用例在同一执行环境内复跑一次，复跑通过的记为偶发（`verify.rerun_failed`）。UT/ST 结果可带 `reason_code`，平台跳过单独列出。
- **合并之后只改 delta**：`openlogos merge <slug> --restore-drift` 把直接改动存为补丁后按 delta 写回；guard 在合并后、归档前拒绝直接写合并目标。`openlogos merge` 给出规格提交清单 `commit_paths`，被忽略的新规格也能完整入库。
- **外部环境定义**：环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 指向执行机提供的环境定义，与仓库登记表按环境 id 合并；只能由派发部署任务的执行机提供，AI 在任何模式下都不得设置。
- **`openlogos branch integrate <ref>`**：在版本分支上把已归档的提案分支合入当前分支；带未归档提案、名单不符或有未经验收的改动时，以 `BRANCH_SOURCE_NOT_INTEGRABLE` 零改动拒绝，支持 `--expect-proposal` 与 `--abort-on-conflict`。
- 配置了提案默认环境 `proposal_default_env` 的项目，新提案默认需要部署到该环境。
- 官网中英文文档补齐上述命令、配置与规范，新增 `accept`、`layered`、`select-tests` 命令页。

### Changed

- 环境预检与用例分层错误不再计入修复迭代，补好环境后不会直接撞上迭代上限。
- `openlogos verify` 自己启动的 git 调用不再访问远端；`logos.config.json` 与 `logos-project.yaml` 只有影响验收的字段变化才扩大验收范围。
- `openlogos slice plan` 按提案所属模块写入，指向非活跃提案时拒绝。
- `SPEC_MERGED`、`PLAN_APPROVED` 记录开始与批准时间；`openlogos merge` 自动对齐 `decision_counter.next_id`。
- change-writer 写明 delta 正文标题的重定位规则与新建整篇文档的两种写法；英文提案的「Deployment Impact」与中文同样生效。
- 本仓发布入口 `scripts/release-gate.mjs tag` 也受理发布提案内经提案通道产生的 prod 未决记录。

### Fixed

- 项目内有指向大型构建产物的目录链接时，搜索 smoke runner 不再崩溃；提案新增了 smoke 用例却找不到 runner 时，预检报 `smoke_runner_missing`。
- guard：登记表的只读 shell 命令不再被误拒；运行时目录 `logos/.runtime/` 的写入不再被报为越界；Cursor 不再把 heredoc 正文里的比较符当作重定向。
- `change-lint` / `merge` 不再拒绝 api 目录下的普通 JSON、只改已有表的 SQL 增量迁移与其他模块前缀的原型；delta 标题越过 H6 时报 `delta_heading_too_deep`，不再异常退出。
- `openlogos sync` 不再在 RunLogos 改写过的 `.claude/settings.json` 中重复追加 SessionStart hook。

### 从 0.16.22 升级

- 升级全局包后，在各项目根目录执行 `openlogos sync`，刷新生成指令（AGENTS.md / CLAUDE.md 的硬红线新增发布级验收、人工验收与外部环境定义）、guard、hook、规范副本与 Skill。
- 分层验收、人工验收与发布级门禁都默认关闭：
  - 分层验收：先让测试入口按清单选文件，再执行 `openlogos layered enable`（或 `--lite`）；开启后在途提案须写好「受影响场景」段。
  - 人工验收：在登记表环境上写 `manual_acceptance`。
  - 发布级门禁：在登记表环境上写 `require_release_pass: true`，并确认实际执行部署的 CLI 不低于本版本。
- 需要验收环境的项目在 `verify.requirements` 中声明；新提案的「验收标准」段会与它对账。
- 配置了 `proposal_default_env` 的项目，新提案默认部署到该环境；不希望如此时删除该字段。
- 账本新增 `kind=manual` 记录与 smoke `result=pending`，0.16.22 读取这些行时会跳过；升级后不要再用旧版 CLI 读取同一份账本。

## [0.16.51] - 2026-12-06

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- `openlogos branch integrate <ref>`（#34 第 2 项）：在版本分支上把已归档的提案分支合入当前分支，供团队版本化发布的版本组装使用。
  - 来源检查：发起合并之前只读 git，来源分支含未归档提案、没有带进已归档提案、带进了 `--expect-proposal` 名单之外的提案、名单中的提案缺失，或最后一次归档之后还有未经验收的改动时，以 `BRANCH_SOURCE_NOT_INTEGRABLE` 拒绝，不做任何改动。带进来的提案按来源独有历史中的归档事件计算，来源事后清理归档目录不影响判断。
  - 生成文件三方处置：验收报告、测试结果账本等只有来源改过的照常合入，两边都改过的取当前分支的版本；版本的结论以发布级验收报告为准。
  - 登记表逐条三方合并，计数器取较大者，两个提案取了同一编号而内容不同时报冲突。
  - 剩余冲突以结构化结果给出（`data.conflicts[]`，退出码 2）；`--abort-on-conflict` 时中止合并、回到合入前，验收与交付标记原样保留。
  - 目标分支是来源分支的祖先时快进；前置条件、模块事务锁、未入库文件占用与中途失败回退与 `branch sync` 相同。
  - 版本分支合回主分支不使用本命令：只把主分支快进到已部署且生产冒烟通过的提交（`spec/branch-sync.md` §12.10）。

### Changed

- `openlogos branch` 的用法提示与 `--help` 列出 `integrate`；`branch sync`、`branch status` 的行为与输出不变。

## [0.16.50] - 2026-12-05

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- 外部环境定义（#34 第 1 项）：环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 指向一份 JSON 文件（`schema: openlogos/external-environments@1`），提供环境的身份、tier、health 与版本地址、密钥变量名。CLI 与仓库登记表按环境 id 合并：治理字段取外部、部署配置取仓库，仓库独有的环境原样保留；env、deploy、deploy-done、smoke 等全部命令按合并结果工作，不改写工作区文件。
  - 外部定义不带门禁，覆盖的环境不执行仓库登记表上的审批、晋级、发布级验收与人工验收（由派发方把关）；外部定义里写了部署配置或门禁字段即判非法。
  - 外部定义无法加载时报 `ENV_EXTERNAL_INVALID`，字段非法或与仓库冲突时报 `ENV_REGISTRY_INVALID`，都拒绝执行、不回落为只用仓库定义。
  - `env list` / `env show` 标出每个环境的来源、目标指纹与外部文件摘要；按外部定义部署的账本记录与部署报告写明来源、文件摘要与目标指纹（首次受理时确定，跨进程补记沿用）。
  - 晋级、审批消耗、当前版本与回滚只采信来源相容的记录；部署日志脱敏取仓库与外部两份密钥名的并集；模块归属先按仓库登记表解析。
  - 未设置该变量时，全部命令的行为与输出不变。

### Changed

- 生成的 AI 指令（AGENTS.md / CLAUDE.md）在两档授权语义的硬红线末尾新增一条：AI 在任何模式下都不得设置或提供外部环境定义。

### 接入提示

- 升级后在各项目执行 `openlogos sync`，更新 AGENTS.md / CLAUDE.md 中的硬红线。

## [0.16.49] - 2026-12-05

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Fixed

- delta 正文标题按重定位规则下沉后超过 H6 时（例如新建文档的 `## ADDED — <标题>` 段正文同时写了 `#` 与 `#####`），`openlogos change-lint` 与 `openlogos merge` 以未捕获异常退出（exit 1、没有 JSON 信封）。现在 change-lint 报 L4 违规 `delta_heading_too_deep`（exit 2），写明越界的段、标题、原级别与合成后的级别，并给出改法；其余检查照常进行。merge 按「change-lint 未通过」拒绝，不写规格与 `SPEC_MERGED`。只含 `MODIFIED` 的越界 delta 也在 lint 阶段报出，不再「lint 通过、merge 才拒绝」（#35）。

### Changed

- change-writer 技能写明正文标题的重定位规则：正文最浅标题浅于段标题下一级时整体下沉，顶层 `ADDED` 段的正文标题最多相差 3 级，整体上提不能修复越界；H6 章节下不能新增子章节。
- change-writer 写明新建整篇 Markdown 文档的两种写法：整文件封装（首行 `## ADDED — <目标路径>（新文件，整文件）`，标题原样保留），或章节 `ADDED`（段标题即文档标题，段内不再写同名标题）。S39 场景模板的正文改从 `## 场景目标` 写起，不再在段内重复 `ADDED` 标题（#36）。

### 接入提示

- 升级后在各项目执行 `openlogos sync`，更新 change-writer 技能。

## [0.16.48] - 2026-12-05

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Fixed

- Cursor 在有活跃提案时，把 heredoc 交给解释器的脚本正文里的比较符（如 `print(len(label) > 0)`）当作 shell 重定向，在 plan / delta 阶段误拒只读脚本，拒绝原因中的「目标路径」是 `0)` 这样的伪路径。现在输出重定向由共享 Bash 解析器识别：heredoc 正文与引号内的 `>` 不再被当作重定向（#33）。

### Changed

- Cursor 在有活跃提案时（非 Windows、未命中安全白名单）：
  - 命令中的全部输出重定向逐个按提案范围判定，不再只判第一个；
  - 不带空格的重定向（`>file`）也会识别；
  - 相对目标以 hook 输入的 `cwd` 为基准，并随命令中的 `cd` 推进；没有 `cwd` 时相对目标视为无法确定；
  - 写向项目根之外的重定向（含 `/dev/null`）不再判定，与根规范「管辖边界」一致；
  - 可能被 shell 执行或展开的 heredoc 正文仍按写入处理：未加引号的定界符且正文含 `$(` 或反引号；正文经管道或直接交给 shell，且正文含 ` > `。

  不变的部分：安全白名单优先；同一命令中重定向与其他写入模式并存时的处理；无活跃提案与 Windows 下的判定。事后检查引擎不可用时，判定与拒绝原因与 0.16.47 相同。

### 接入提示

- 升级后在使用 Cursor 的项目执行 `openlogos sync`，更新 `.cursor/hooks/openlogos-runtime.cjs`。

## [0.16.47] - 2026-12-04

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Fixed

- `openlogos merge` 不更新 `decision_counter.next_id`。现在每次合并都在准备阶段把计数器对齐到「已落盘与本次写出的最大决策编号 + 1」，与资源索引写进同一份 `logos/logos-project.yaml`、随 `SPEC_MERGED` 同批原子落盘；只升不降，计数器落后的项目会在下一次合并时自动前移（#32）。
- 合并新写出、被 `.gitignore` 排除的规格文件不会随规格提交入库。现在 `openlogos merge` 给出规格提交清单（JSON `commit_paths`，文本输出附一行 `git add -f -- <清单>`），清单与逐路径摘要随合并结果持久化；合并后、暂存前中断时重跑 `openlogos merge` 返回 `already-merged` 并取回同一份清单，合并后被编辑的文件列入 `commit_paths_edited` 并提示核对（#32）。

### Changed

- 生成的 AI 指令文件（AGENTS.md / CLAUDE.md）变更流程第 5 步写明按规格提交清单强制入库，不执行无路径参数的 `git add -u` / `git add .`。
- Claude 插件随包的技能副本按源技能全部重建：刷新 change-writer、code-implementor、merge-executor、prd-writer、product-designer、scenario-architect、test-writer、ui-ux-pro-max 8 个过期副本，新增 brownfield-adopter、slice-planner（#31）。

### 开发

- `npm run build` 与测试编译（`npm test` 的全局准备）在编译后都调用随包资产生成步骤 `cli/scripts/build-bundled-assets.mjs`，自动重建插件技能副本并重算 `cli/asset-manifest.json`；CI 与验收入口只校验、不改写，派生文件过期即失败并点名文件（#31）。
- 清单生成器须以 `--source repo` / `--source package` 指定输入来源，不再隐式优先读取打包暂存副本；升版脚本同版本重试仍重算清单。
- 本仓验收预跑入口改为 `cd cli && node scripts/test-with-assets-check.mjs`（各 shell 含 Windows `cmd.exe` 都能执行）。

### 接入提示

- 升级后在各项目执行 `openlogos sync`，更新 AGENTS.md / CLAUDE.md 第 5 步。
- 本仓已有检出执行一次 `node scripts/release-gate.mjs apply`，把本机验收预跑命令从旧默认值迁移为显式资产校验入口；自定义命令不会被改写，apply 会提示手工加入 `OPENLOGOS_BUNDLED_ASSETS_MODE=check`。

## [0.16.46] - 2026-12-04

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Fixed

- 环境登记表 `logos/environments.yaml` 配置了部署门禁后，只读取它的 shell 命令不再被 guard 当作写入拒绝，例如带 `2>/dev/null` 或 `2>&1` 的查询、把内容重定向到其他文件、搜索词里含 `cp` 或 `>` 的 `grep`（#30）。guard 改为先识别引号与完整的重定向操作符，再按命令段判定，并区分命令名、普通参数与重定向目标：只有命令名是写类命令且同段提到登记表，或重定向目标是登记表时才算写入。Claude Code（`guard-check`，Bash 与 PowerShell）与 Cursor（`beforeShellExecution`，darwin 与 win32）同一判据。

### 安全

- 所有可确定写入、移动、删除登记表的形态仍被拒绝，包括 `>|`、`&>`、PowerShell `*>`、绝对路径与带引号的可执行路径、引号拆开的路径。无法可靠判定时按整条命令保守拒绝：heredoc 正文或命令替换中提到登记表、写入目标含变量或通配、命令里有会执行参数的程序（shell、解释器、`xargs`、`find` 等）或分组结构。
- 未配置门禁的登记表判定与 0.16.45 相同；Edit / Write 的宿主审批、门禁识别与拒绝文案不变。

### 接入提示

- 升级后须在各项目执行 `openlogos sync`，更新项目内的 guard 副本（`.claude/openlogos/bin/guard-check`）与 Cursor hooks，新判定才会生效。

## [0.16.45] - 2026-12-04

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Changed

- 配置了提案默认环境（`proposal_default_env`）的项目，新提案默认需要部署到该环境，纯文档、纯规格类提案也一样；用户明确说「这次不部署」或指定其他环境时按用户原话，AI 自己认为不必部署不构成覆盖（决策 D16 取代 D15 中「只决定部署到哪里」一条，#28）。`openlogos change` 据此预填「部署影响」（是否需要部署：是、影响环境、带环境 id 的部署原因占位）与 `[deploy]` 段；无适用默认环境时模板逐字不变。change-writer、deployment-designer 技能与 `spec/environments.md` §13 同步。

### Fixed

- 英文提案的「Deployment Impact」（Deployment required / Smoke required / Deployment reason）此前不被流程派生与 change-lint 读取，现与中文同样生效；写了不部署却留着 `[deploy]` 段时由部署一致性检查报 `deployment_decision_conflict`。

### Docs

- `VERIFY_PROPOSAL_BUSY` 登记进 `spec/cli-json-output.md`（BUSY 时共用验收报告可能已被本次预检覆盖）；S09 场景 EX 编号改为跨两份场景文档唯一，自 EX-9.80 起取号（#29）。

### 接入提示

- 已配置提案默认环境的项目：升级后新建提案默认部署到该环境；已有提案不会因默认环境被改为需要部署。不希望默认部署时删除 `proposal_default_env` 即恢复逐案判断。
- 升级前已存在的英文提案中明确填写的部署与冒烟决定自本版起生效，与是否配置默认环境无关（例如 `Smoke required: no` 的提案部署后直接进入 `deploy-done`，不再进入冒烟步骤）。
- RunLogos 环境管理面板保存默认环境前的确认文案仍写着旧语义（「不决定提案是否需要部署」），须同期更新（配套发布条件，由 RunLogos 侧交付）。

## [0.16.44] - 2026-12-04

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- `openlogos merge` 首次合并（有无 delta 都写 `type: "merge_complete"`）写入的 `SPEC_MERGED` 新增 `started_at`：本次命令开始执行的时刻，与 `completed_at` 分别采样；增量修正与 `--restore-drift` 沿用首次的值，`already-merged` 不写（#24）。

### Changed

- `PLAN_APPROVED` 的时间字段定为所有写入方的内容约定：写入必带 `approved_at`，可选 `requested_at`，改写时保留合法的已有时间（#24）。`writePlanApprovedMarker` 带原型确认信息的写入带 `approved_at` 并按此保留；已有标记读取失败时不写入、保留原文件。`next --auto` 的写入行为不变（首次批准写时间，已有标记字节不变）。

### Fixed

- UT-S09-541 与 0.16.36 生成指令基准比较时，允许差异补上 0.16.43 新增的「合并之后改规格」一条（仅测试，基准文件不改）。

### 接入提示

- 不回填存量提案的时间；读取方须容忍缺失的 `started_at`、`approved_at`、`requested_at`。

## [0.16.43] - 2026-12-04

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- 合并记录为每个合并目标存合并后内容（`after.git_blob`）。
- `openlogos merge <slug> --restore-drift`：把 delta 之外的直接改动存为提案目录 `reviews/drift/` 下的补丁，再按 delta 写回，结果为 `drift-restored`；写回时目标再被保存则返回 `MERGE_AMEND_DRIFT_CHANGED`（#26）。
- Claude Code、ZCode、Qoder、WorkBuddy 的 guard 在提案合并后、归档前拒绝直接写合并目标，原因给出按 delta 类别映射的 delta 文件路径；Bash 写入与 Cursor 编辑事后报告（#26）。

### Changed

- 已合并提案的 delta 修改后，若主文档被直接改成与新 delta 合并结果逐字相同的内容，`openlogos merge` 自动采用、不再以 `MERGE_AMEND_DRIFT` 拒绝；`status` 的 `spec_amend` 同判，新增 `drift_adoptable` / `drift_blocked`（#26）。
- 生成指令与 change-writer、merge-executor、code-implementor 技能写明：合并之后改规格只改 delta，由增量合并落盘（#26）。

### 接入提示

- 使用前在项目执行一次 `openlogos sync` 更新 guard、生成指令与技能副本。升级前已合并的提案没有 `after.git_blob`，需要还原时按功能规格 §2.123.5 的顺序取合并后内容。

## [0.16.42] - 2026-12-04

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Fixed

- `openlogos sync` / `init` 不再在 RunLogos 改写过的 `.claude/settings.json` 中重复追加 SessionStart hook：launcher 文件在场时，RunLogos 的 `openlogos-phase-launcher.cjs` 条目被认作已注册的托管入口，已重复的条目收敛为一条；launcher 文件不在场时行为不变（#23）。
- change-writer 技能删除已于 0.15.0 废止的「按触达目标形成规格闭包」一节，仍然有效的 delta 写作规则（effective view、整文件控制行、单一 delta）移入「Step 6 补充五」；场景 CREATE 模板与变更管理规范的适用条件改为「delta 新建场景文档」（#21）。
- vitest 入口模板在收窄启动被系统以 E2BIG 拒绝时执行一次原测试命令，与 jest、Maven / Gradle 入口一致（#25）。

### 接入提示

- 使用前在项目执行一次 `openlogos sync` 更新技能与规范副本；已按旧模板生成的 vitest 入口不会被自动改写，可按新模板补上 E2BIG 回退那一行。

## [0.16.41] - 2026-12-04

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- 按清单选文件的测试入口支持 jest：Node 入口以 `--runTestsByPath` 交付选中文件的真实路径，jest 测试环境按叶用例本名筛掉清单外的用例（整组跳过时组内钩子不运行），jest 27 与 jest 30 行为一致。
- 按清单选文件的测试入口支持 Java（JUnit 5，以及经 Vintage 引擎跑在 JUnit Platform 上的 JUnit 4）：JUnit Platform 结果监听器按方法本名的编号写结果（同一编号多次调用合并为一行、失败优先），发现后过滤器按方法来源筛掉清单外的方法；Maven 与 Gradle 共用一个 Node 入口，不向构建工具传 `-Dtest` / `--tests`。
- code-implementor 技能第四步为 jest、Maven、Gradle 项目生成入口与配套文件。

### 接入提示

- Java 项目须让 `junit-platform-launcher` 在测试编译期可见（Maven `test` scope，Gradle `testImplementation`）；Gradle 的原测试命令须带 `--rerun`（Gradle 7.6 起），否则测试任务会被判为最新而不执行。
- 使用前先在项目执行一次 `openlogos sync`，更新技能与规范副本。

## [0.16.40] - 2026-12-03

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Changed

- 分层验收只有两个档位。简易档（`openlogos layered enable --lite`）的提案级验收只执行本提案用例与主链路用例，不评估受影响场景，「受影响场景」声明写坏、提案起点不可用时不再判失败；完整档的受影响场景只纳入有 delta 的场景与共享路径覆盖的场景，只在声明中写了的场景不再整场执行。

### Removed

- `openlogos layered enable --proposal-only`；配置中残留的 `verify.layered.proposal_only` 不生效，verify 与 `layered status` 给出警告 `layered_proposal_only_ignored`。

### Added

- change-lint 警告 `affected_scenarios_without_delta`；verify JSON 的 `layers.declaration.status` 新增 `not_evaluated`。

### 升级提示

- 已开启简易档的项目，提案级验收将不再执行受影响场景的用例——回归由主链路用例与发布前的 `openlogos verify --release` 承担；需要回归受影响场景的项目改用完整档。使用前先在项目执行一次 `openlogos sync` 更新生成指令、guard 与技能副本。

## [0.16.39] - 2026-12-03

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Changed

- 分层验收开启时（完整档与简易档一致），提案「受影响场景」声明缺失、无效、`unknown` 或引用不存在的场景，提案级验收在执行测试之前判 FAIL（`layered_declaration_unusable`）；提案起点不可用（不是 git 仓库、guard 缺 `baseRef`、`baseRef` 本地不可达、差异计算失败）判 FAIL（`layered_base_ref_unavailable`，不计入修复迭代）；不再扩大到按模块或全量。声明 `shared_change: true` 与没有活跃提案时照常全量。验收报告分别给出「受影响场景声明不可用」「提案起点不可用」小节与处理办法。
- 简易档的 `layered_declaration_not_expanded` 警告不再产生。
- `change-lint` 的 `affected_scenarios_missing`、`affected_scenarios_unknown` 两条警告说明分层开启时将判失败。

### Added

- `openlogos next --auto` 放行「批准方案」门时，`PLAN_APPROVED` 写入 `{"schema":"openlogos/plan-approved@1","approved_at":…}`；已存在的批准记录不改写。
- verify JSON 新增 `layers.base_ref`（`code`、`detail`）。

### 升级提示

- 已开启分层验收的项目，在途提案的「受影响场景」段缺失或写成 `unknown` 时，升级后验收会失败——按报告补齐声明，说不清波及范围时声明 `shared_change: true`；不是 git 仓库的项目请关闭分层验收。
- 使用前先在项目执行一次 `openlogos sync` 更新生成指令与技能副本。

## [0.16.38] - 2026-12-03

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Fixed

- `change-lint` / `merge` 不再拒绝三类合法 delta：
  - `logos/resources/api/` 下未声明 `openapi` 的 JSON（本机命令的 JSON Schema、追溯表等）：只查重复键与语法，根可以是对象、数组或标量；
  - 只修改已有表的 SQL 增量迁移：作为独立的迁移文件，只需 `ALTER TABLE` 或 `CREATE INDEX` 语句与迁移回滚说明；
  - 其他已登记模块前缀的页面原型（`<模块>-NN-<slug>.html`）：跨模块的提案可以更新其他模块已有的原型。

### Changed

- SQL delta 的种类按可执行语句判断，注释与字符串里的关键字不算；注释按项目的数据库方言识别。
- SQLite 项目的增量迁移不在空库执行，`change-lint` 给一条降级警告。
- MySQL 带版本号的可执行注释（`/*!NNNNN … */`）按 `logos-project.yaml` 的 `tech_stack.database.version` 判断；没有声明版本时其中的语句不计入并给一条警告。
- 修正已合并的提案时，整文件 delta 按首次合并之前的目标内容判断，结论与直接提交最终内容相同。
- `prototype_basename_invalid` 的提示列出可用的模块前缀。
- api-designer、db-designer、merge-executor、change-writer 技能同步。

### 升级提示

- 以前通过的 delta 结论不变。
- 增量迁移不能用来整份替换已有的建表文件，请新建独立的迁移文件。
- 已有 OpenAPI 文件的整文件替换内容必须保留 `openapi` 声明。
- SQLite 与 MySQL 项目的增量迁移只做结构检查，发现不了语法错误。
- 使用前先在项目执行一次 `openlogos sync` 更新技能副本。

## [0.16.37] - 2026-12-03

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- 分层验收简易档：`openlogos layered enable --lite`——提案的「受影响场景」声明缺失或无效时不再扩大到按模块或全量，只按本提案用例、已识别场景与 delta 触及场景验收，并给出警告 `layered_declaration_not_expanded`；`openlogos layered enable --lite --proposal-only` 只跑本提案用例。没有活跃提案、提案起点不可用（如非 git 项目）、声明 `shared_change: true` 时两个档位都仍为全量。配置字段 `verify.layered.tier`、`verify.layered.proposal_only`。
- `openlogos layered status` 的只读集合预览 `plan`：此刻运行提案级 verify 将执行的用例清单（多切片提案只含当前切片可执行的用例），不执行测试、不写验收历史与切片 checkpoint。
- 全量回归提醒 `release_debt`：提案级验收报告与 JSON、`openlogos layered status`、`openlogos status` 给出当前代码线、当前平台上还没有被发布级验收覆盖的提案；只提醒，不改变门禁结论。
- 验收历史：`layers` 摘要的 `tier`；提案级 verify 记录的可选字段 `inputs_dirty`（业务工作区是否有改动，与发布级验收的「工作区干净」同一判定）。

### Changed

- 分层开启（完整档与简易档）时，未扩大到全量且验收集合为空的提案级验收改判 FAIL（`layered_set_empty`），在执行任何预跑命令之前判定，不再「没跑任何用例就通过」；结果文件不存在时结论相同。
- guard 对开启简易档的审批提示写明档位与少跑的范围；开启前自检按本次请求的目标档位判断主链路两项（目标为只跑本提案用例时降为提示）。
- `init` / `sync` 生成的指令在「分层验收开关」一段之后新增简易档说明。
- code-implementor 技能：分层开启时交付前自测只跑 `openlogos layered status --format json` 的 `plan.eligible_test_ids`，执行已接入的测试入口之前先用 `openlogos select-tests --format json` 确认本轮会收窄，不为取清单运行 `openlogos verify`。

### 升级提示

- 未开启分层的项目行为不变；已开启的项目按完整档，扩大规则不变，多出空集合判定、验收报告末尾的「全量回归提醒」小节与 `openlogos status` 的一行提醒。
- 使用开关命令前先在项目执行一次 `openlogos sync`。
- 存量项目要先让测试入口按清单选文件才省时：`enable --lite` 只写配置，不改项目的测试命令；jest 与 JUnit 项目暂无入口模板。
- 此前没有档位字段的项目执行不带参数的 `openlogos layered enable`，写入结果与 0.16.36 相同。

## [0.16.36] - 2026-11-30

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Fixed

- 环境预检拒绝（`verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid`）与用例分层错误（`case_tier_mismatch`）不再计入活跃提案的修复迭代：`openlogos verify` 以这四种原因判 Gate FAIL 时不追加提案目录的 `LOOP_ITERS`，Gate 结论、`VERIFY_FAIL`、报告与 JSON 照常写出；只剩最后一次预算时补好环境不会直接撞上 `loop-exhausted`，也不会被此前的 PASS 判为已收敛。切片 checkpoint 照常保留本片的 FAIL 尝试记录。
- 活跃提案的 `loop_state` 收敛与升级分开判定：以账本末行判绿的路径出环另须无 `VERIFY_FAIL`；切片 final 路径的出环要求有 `VERIFY_PASS` 且无 `VERIFY_FAIL`；是否升级为预算耗尽只依据正式验收结果。

### Added

- 验收历史记录的可选字段 `formal_final_before`：免计次运行在撤销 `VERIFY_PASS` 之前算出的正式 final 结果；免计次运行写入的 `VERIFY_FAIL` 内容为本次 `run_id`，并按「写历史 → 写 `VERIFY_FAIL` → 撤销 `VERIFY_PASS`」的顺序落盘。

### 升级提示

- `LOOP_ITERS` 账本格式不变，不回溯清理此前已误计的行；initial 项目、发布级运行与没有活跃提案的 verify 不受影响。旧版读取方忽略 `formal_final_before`。

## [0.16.35] - 2026-11-29

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- 登记表门禁字段 `require_release_pass`：写为 `true` 的环境，`openlogos deploy` 在部署前要求请求提交在本机平台上有发布级验收 PASS（与 `openlogos verify --release --check` 同一判据），否则以 `DEPLOY_RELEASE_UNVERIFIED` 零执行停下；锁外检查、取得环境锁后复核，顺序为晋级 → 发布级验收 → 审批；部署记录与输出带 `release_run_id`；没有越过参数，`deploy-done` 对该环境拒绝，guard 保护写有该字段的登记表，`--auto` 下为硬停点。
- `openlogos verify --release` 向测试命令注入 `OPENLOGOS_VERIFY_LEVEL=release`（提案级运行不注入），项目可据此在发布级运行中按锁文件安装依赖。
- 本仓发布入口（`scripts/release-gate.mjs`）：npm 发布前核验注释 tag 携带的发布级证据，官网从已核验提交的隔离检出构建上传，本仓 prod 门禁与共享路径清单改为入库声明并由 `apply` 应用。

### 升级提示

- 未写 `require_release_pass` 的项目不受影响。要启用时，确认实际执行部署的 CLI 不低于 0.16.35（`openlogos env show <id> --format json` 输出 `require_release_pass`）；旧版 CLI 上该字段只得警告、不生效。

## [0.16.34] - 2026-11-29

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Fixed

- guard 事后检查不再把 OpenLogos 运行时目录 `logos/.runtime/`（archive-watch 在 Windows 上的协议目录）下的写入报告为越界，也不再给会破坏 watcher 的 `restore` 建议；只读命令期间后台 watcher 的写入不再触发 blocking error。同一次命令期间其他受保护内容的变化照常报告。
- 升级前已排队的此类待报告项与溢出项不再送达，去重表中的旧条目在第一次命令结束时清除；未关闭的旧执行记录同样不再报告该目录。
- 该目录下作为 git 排除规则生效的文件（`.gitignore`、`core.excludesFile` 指向的文件）与 git 元数据照常受检。受保护判定、事前判定与按模块生命周期的目录归属判定都不变。

### 升级提示

- 升级后在各项目执行一次 `openlogos sync`，更新托管的 guard 引擎副本；sync 之前误报照旧。

## [0.16.33] - 2026-11-29

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Changed

- 分层验收：提案改动命中 `verify.layered.shared_paths`、或改动 `logos/logos.config.json` / `logos/logos-project.yaml` 的相关字段，**不再扩大到全量**。没有覆盖声明的改动给出警告 `layered_shared_change_unverified`，并写入验收报告「共享路径改动」。扩大原因 `shared_path_changed` 不再产生（旧记录中照常可读）。
- 分层验收：声明为缺失、非法、无法评估或引用了不存在的场景而扩大到按模块时，验收配置变化与命中共享路径的文件不再使其回落到全量。
- `verify.layered.shared_paths` 改为逐项校验：写错的条目单独处理并在 `layered_config_invalid` 中指出位置（如 `verify.layered.shared_paths[2].covered_by`），不再使整张清单回到缺省值。
- 提案「受影响场景」段的 `shared_change`：含义改为「作者要求本次提案级验收执行全部用例」；依赖的新增、升级或移除，以及构建、运行、测试配置的改动不必因此写 `true`。`openlogos change` 脚手架注释与 change-writer 的填报规则同步修订。
- `openlogos layered enable` 不再给出 `active_change_next_verify_full`；`openlogos layered disable` 只在项目已启用按模块限定范围、且关闭后的验收配置与提案起点有差异时给出。

### Added

- `verify.layered.shared_paths` 的条目可以写成 `{ "path": "<glob>", "covered_by": ["S13", …] }`，为共享路径声明覆盖它的场景；提案改动该路径时，这些场景的自动化用例并入提案级验收。声明的场景不存在或没有自动化用例时，给出警告 `layered_coverage_declaration_unusable`，不扩大到全量。
- verify JSON：`layers.shared_paths`（`covered` / `uncovered` / `unusable_declarations`）、`layers.expansion.modules`、受影响场景来源 `shared_path`；警告 `layered_shared_change_unverified`、`layered_coverage_declaration_unusable`。
- `openlogos layered status` 的 `config.shared_path_coverage`，文本输出在共享路径清单中标出覆盖场景。

### 升级提示

- 已开启分层验收的项目升级后不改配置也会受影响：改动依赖清单、锁文件与验收配置不再触发全量。建议按日执行 `openlogos verify --release`，并在发布前用 `openlogos verify --release --check --commit <sha>` 确认目标提交有发布级通过的结论。
- 对象形态的 `shared_paths` 条目要求参与该项目验收的 CLI 均不低于 0.16.33；0.16.32 及更早的版本读到对象条目会丢弃整张自定义清单。回滚 CLI 之前，先把对象条目改回字符串形态。
- 升级后在各项目执行一次 `openlogos sync`，更新 change-writer Skill 的填报规则。

## [0.16.32] - 2026-11-28

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- `openlogos layered status [--format json]`：只读报告分层验收的生效配置（是否开启、主链路上限、`shared_paths` 清单与来源、非法字段）、主链路小节（条数、上限、结构问题）、上一次验收的测试入口是否收窄，以及就绪问题清单（阻塞项与提示）。
- `openlogos layered enable` / `openlogos layered disable`：只把 `logos/logos.config.json` 的 `verify.layered.enabled` 写为 `true` / `false`，其他内容不变；已是目标值时不写文件。`enable` 在配置结构错误、主链路小节写错或超过上限时拒绝并列出问题。两条命令都要求所在项目已用当前 CLI 执行过 `openlogos sync`，否则拒绝并提示先同步。关闭后提案级验收恢复为项目原有的验收范围（配置了按模块限定范围的项目仍按模块执行）。
- 验收历史记录的可选字段 `layers`（扩大级别、执行集合条数、集合内收到结果的用例数、集合外结果行数），由分层开启且完成的提案级验收写入。

### Changed

- guard：`openlogos layered enable` / `disable` 成为受限命令。Claude Code 与 Cursor 由宿主对这一次调用弹出原生审批；qoder / workbuddy / zcode 适配层一律拒绝，由用户在终端执行。`openlogos layered status` 不受限。
- 生成指令（AGENTS.md / CLAUDE.md）「openlogos CLI 规则」一节新增分层验收开关的说明，任何生命周期的项目都生成。

### 升级提示

- 升级到 0.16.32 后，每个项目在第一次使用 `openlogos layered enable` / `disable` 之前，先在该项目执行一次 `openlogos sync`。

## [0.16.31] - 2026-11-28

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- `openlogos select-tests --include <glob> [--exclude <glob>] [--format json]`：读取 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，在 `sourceRoots.test` 下由 `--include` 限定的测试文件中，按用例编号的连字符写法与下划线写法找出要执行的文件。只读；拿不准时不收窄；清单为空数组时表示执行零条。
- `spec/test-results.md` 新增「按清单选文件的测试入口」：vitest 的 Node 入口、配置函数与 runner，pytest 的入口与 `conftest.py` 收集阶段筛选。

### Changed

- reporter 模板（TypeScript、Python）：环境中有 `OPENLOGOS_TEST_RESULTS_RESET=1` 时只追加、不清空结果文件，由测试入口在每次框架运行之前清空一次；此前按文件隔离执行多个测试文件时，后一个文件会抹掉前一个文件的结果。
- Python reporter 模板：用例编号改为只从测试函数本名提取，文件名或类名里的编号不再被当作用例编号。
- code-implementor 技能：创建共享 reporter 的同一批里生成按清单选文件的测试入口，并把 verify 的测试命令指向它；自检新增对应条目。

## [0.16.30] - 2026-11-28

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Changed

- `openlogos verify`（提案级、发布级与发布查询）自己启动的 git 调用不连接远端、不取回对象、不弹出凭据提示，并有时限（没有既有时限的调用缺省 60 秒）。测试命令自己执行的 git、`openlogos smoke` 及其他命令的 git 调用不变。
- 部分克隆且本地缺少提案起点的提交或其中的文件内容时，verify 不再从远端取回：缺起点提交判为起点不可达（`base_ref_unreachable`），缺文件内容判为差异计算失败（`diff_failed`），都回落或扩大到全量并在说明中写明；调用超过时限时按失败的那一次调用归类。发布查询指定的提交本地不存在时照旧以 `RELEASE_CHECK_COMMIT_INVALID` 拒绝。原因代码与 JSON 字段不变。
- 对象齐全且调用及时完成的仓库，验收范围、原因、执行的用例与结论不变。

### Fixed

- 部分克隆的项目执行 verify 时会访问远端并向本地对象库写入对象，远端无响应时验收一直挂住。

## [0.16.29] - 2026-11-28

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Changed

- 分层验收的「提案 delta 触及的场景」：测试用例文档按用例变化判断。已合并提案的测试用例文档 delta 没有新增、修改或删除任何用例时（例如只调整「主链路用例」小节、覆盖说明、追溯表），对应场景不再计入受影响场景，提案级验收集合相应变小；新列入主链路小节的用例照常作为主链路用例执行。判断逐份文档进行（比较合并基线记录的合并前内容与当前内容），从一份文档删除用例、或把用例移到另一份文档时，原场景照常计入。
- 提案未合并、测试变更集无效、没有合并基线或无法逐份文档判断时，仍按文件名计入。场景文档的 delta、提案声明的场景、扩大规则、JSON 字段、来源取值与原因代码不变；未开启分层的项目不受影响。

## [0.16.28] - 2026-11-28

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Changed

- verify 的验收范围：`logos/logos.config.json` 与 `logos/logos-project.yaml` 不再「有任何差异就回落（按模块限定范围）或扩大（分层验收）到全量」，改为比较提案起点与工作区两份内容的顶层字段。
  - 变化即全量的字段：`logos-project.yaml` 的 `modules`；`logos.config.json` 的 `verify`、`smoke`、`sourceRoots`、`guard`。
  - 变化不影响范围的字段：`logos-project.yaml` 的 `project`、`tech_stack`、`scenario_counter`、`feature_counter`、`decision_counter`、`features`、`scenarios`、`release_workflows`、`deployment_gates`、`resource_index`、`conventions`、`baseline_index`；`logos.config.json` 的 `name`、`description`、`locale`、`aiTool`、`agents`、`driver`、`branch_sync`、`maxOpenTabs`、`modules`、`fileModules`。
  - 两类都没有列出的顶层字段按「变化即全量」处理。键顺序、空白、注释、引号写法不算变化；数组元素顺序算变化。
  - 范围机制已取得改动文件集合且集合包含该文件时才比较；任一侧内容不存在、读取失败、有语法错误（含 YAML 重复键）或顶层不是对象时按整文件变化处理。
  - 原因代码不变（`shared_config_changed`、`shared_path_changed`），`detail` 写明文件与字段，如 `logos/logos.config.json（smoke、verify）`；无法判断时写明是提案起点还是工作区一侧及原因。
  - 分层验收中被 `verify.layered.shared_paths` 显式列出的这两个文件仍按路径命中（任何差异都扩大）。
- `openlogos slice plan --slug <slug>` 指向的不是活跃提案（含没有 guard 或 guard 无法解析）时，以 `SLICE_PLAN_NO_ACTIVE_CHANGE` 拒绝，不改任何文件。此前这种调用会写出不被 verify 采信的清单。

### Fixed

- `openlogos slice plan` 把切片清单与测试变更集的模块写死为 `core`，导致提案登记在其他模块时 verify 判 `test-slice-manifest-invalid`。现在按 guard 中该提案的模块取值（与合并时写入测试变更集同一规则：去掉首尾空白，缺失或空白时为 `core`），读取变更集、校验、写出清单三处共用；verify 读取切片清单与测试变更集的三处也改用同一规则。提案登记在 `core` 时产物不变。

## [0.16.27] - 2026-11-27

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- 测试用例文档的「主链路用例」小节（`## 主链路用例` / `Main Path Cases`，列表项以用例 ID 开头）：标出「坏了就等于产品不可用」的用例；用例表首格语法不变。
- 提案脚手架新增「受影响场景」段（fenced YAML：`schema: openlogos/affected-scenarios@1`、`assessment`、`shared_change`、`scenarios`）。change-lint 新增检查：缺段警告 `affected_scenarios_missing`；未填写、结构非法、理由为空、编号重复、场景不存在报违规 `affected_scenarios_invalid`；`assessment: unknown` 通过并警告 `affected_scenarios_unknown`；主链路小节写错或超过上限警告 `main_path_invalid`、`main_path_over_limit`。
- 配置 `verify.layered`：`{ enabled, main_path_max, shared_paths }`，缺省关闭、主链路上限 50、共享路径缺省为常见依赖清单（配置后替换缺省清单）；取值非法时按缺省值处理并警告 `layered_config_invalid`。
- 分层开启时，提案级 `openlogos verify` 只验收「本提案用例 ∪ 受影响用例 ∪ 主链路用例」：
  - 受影响场景取提案声明中的已识别场景与本提案 delta 触及的场景；清单经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 交给测试入口。
  - 只扩大不缩小：没有活跃提案、提案起点不可用、改动命中共享路径、声明涉及共享改动时扩大到全量；声明缺失、未填写、无法评估或引用了不存在的场景时扩大到按模块（按模块限定范围不可用时为全量）。
  - 主链路小节写错或超过上限，在执行任何预跑命令之前判 FAIL（`main_path_invalid`、`main_path_over_limit`）；主链路用例靠复跑才通过判 FAIL（`main_path_flaky`）。
  - 提案集合之外的结果行只计数并警告 `layered_runner_not_narrowed`，不判越界。
  - 切片 checkpoint 的 `baseline` 范围随之收窄为提案集合内的基线用例；`owned` 范围不变。
  - JSON 新增恒输出的 `level` 与分层开启时的 `layers`；验收报告新增「级别」行与「验收范围」小节，并注明提案级通过不等于可以发布。
- `openlogos verify --release`：发布级全量验收。要求 git 仓库、工作区干净（lifecycle 路径除外）、配置了测试命令（不接受只读取既有结果）；执行前固定提交号，恒为全量，对全部自动化用例严格判定跳过（只接受带平台原因的跳过）；收尾时 HEAD 或工作区有变化判 FAIL（`release_commit_changed`）。报告写入 `logos/resources/verify/release/acceptance-report.md`；不触碰提案标记、提案级与模块验收报告。
- `openlogos verify --release --check [--commit <sha>]`：只读查询目标提交在当前平台上是否有有效的发布级结论（`valid`、`reason`：`latest_failed` / `other_platform_only` / `other_commit_only` / `no_conclusive_run`），退出码 0 / 1。
- 验收历史中央索引新增 `level`、`platform`；`openlogos history list` 新增 `--level proposal|release` 与 `--commit <sha>` 筛选。

### Changed

- 开启 `verify.layered.enabled` 的项目，提案级验收不再执行全量（缺省关闭；未开启时验收范围、门禁、报告与退出码不变，JSON 只多出 `level`）。
- `logos/resources/verify/release/acceptance-report.md` 成为报告保留路径：结果路径配置落在其上时按既有保留路径规则改写并提示。

## [0.16.26] - 2026-11-27

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- verify 失败用例复跑与偶发判定：预跑结果里有失败的 UT/ST、数量不超过上限时，在首跑所用的同一执行环境内只把这些用例再跑一次（注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 与 `OPENLOGOS_VERIFY_RERUN=1`）。复跑通过的记为偶发，JSON 新增 `flaky_cases` 与恒输出的 `rerun`（含各命令组的首跑与复跑退出码、改判后状态、未复跑原因），门禁通过且有偶发时带警告 `flaky_cases_present`。
  - 每个失败用例只交给产生其生效记录的命令组与阶段复跑一次（两阶段共用结果路径、按模块命令组、切片 checkpoint 下同样成立），只采信该来源本次复跑的输出，不比较 timestamp。
  - 首跑结果账本中的非法行保留到最终门禁，复跑不会抹掉它们。
  - 首跑的一次性沙箱副本保留到复跑结束；副本已不可用时不复跑、不新建副本、不退回工作区（`sandbox_unavailable`）。
- 配置 `verify.rerun_failed`：`{ enabled, max_cases }`，缺省开启、上限 10；取值非法时按缺省值处理并警告 `rerun_config_invalid`。
- 验收报告「偶发用例」小节（多模块按模块各自列出），文本模式在门禁结论后输出偶发清单与提示；验收历史中央索引新增可选字段 `flaky_ids`，`history show` 透出。

### Changed

- 首跑失败、同一执行环境内复跑通过的 UT/ST 不再使 verify FAIL（默认开启，`verify.rerun_failed.enabled: false` 恢复 0.16.25 行为）。复跑仍失败、被跳过或没有新结果的用例照常失败。

## [0.16.25] - 2026-11-27

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- SMOKE 人工标记：smoke 规格首格可写 `[manual]` / `[manual/<平台>]`。人工 SMOKE 不进自动集合、不要求 runner；整份文件只有人工行时不再退回全文扫描；结果文件出现人工 SMOKE 时报 `manual_smoke_result_id`。
- 登记表 `manual_acceptance: {enabled, regression}`：按环境开关冒烟阶段人工验收。写了该字段的登记表受 guard 保护，字段本身不构成受门环境。
- 冒烟阶段人工验收：开启的环境在自动阶段通过后计算待验收清单。以上次人工验收通过的部署为基线（排除当前部署自身），首次开启时取全部现有人工用例，并加入回归用例。判定结果：
  - 有未记录的用例：`gate.result=PENDING`，账本写 `result=pending`；
  - 全部通过：PASS，记 `manual_passed=true`；
  - 有失败、清单无法确定或回归用例失效：FAIL。
- 新命令 `openlogos accept`：把人工结果写进本机部署账本（`kind=manual`），并绑定当前部署。判定顺序为身份 → 确认状态 → 清单，在账本锁内复核，整批写入或零写入。本命令是 guard 受限命令。
- next / status 新增驻留态 `awaiting-manual-acceptance`：有剩余用例时给出 accept 命令原文，`--auto` 不放行；全部记录后建议重跑 smoke。
- 关闭人工验收的环境：smoke 报告与 JSON 列出「未执行的人工用例」，不阻断。

### Changed

- 只有人工用例的项目：smoke 自动阶段视为空通过，不再报 `NO_SMOKE_RESULTS` / `NO_SMOKE_CASES`。
- 通过后又记录了人工结果时，原通过结论过期：accept 会删除 `SMOKE_PASS`；archive 以账本核对本部署自己的最近有效结论，不满足时报 `smoke_pass_expired`；晋级只认未过期的通过记录。
- guard：`openlogos accept` 加入受限命令（Claude Code / Cursor 交宿主审批；qoder / workbuddy / zcode 在任何提前放行之前一律拒绝）。生成的 AGENTS.md / CLAUDE.md 硬红线新增「等待人工验收」。
- 账本新增 `kind=manual` 记录、smoke `result=pending` 取值与可选字段 `manual_passed` / `manual_pending`。0.16.24 及更早的读取方会把这些行计为坏行并跳过。

## [0.16.24] - 2026-11-27

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Added

- `verify.requirements`（以及 `verify.modules.<id>.requirements`）：声明 verify 需要的环境变量、命令与检查命令。verify 在执行任何预跑命令之前检查，缺任一项判 FAIL（`verify_env_not_ready`），不启动测试；诊断与报告只写变量名，检查命令只写退出码或「超时」。检查命令经与预跑命令同一沙箱执行器运行，60 秒限时。
- proposal「验收标准」段（自动验收环境要求、平台限定用例、需要人参与的验收）：`openlogos change` 脚手架生成，`change-lint` 缺段提醒、格式非法报 `acceptance_criteria_invalid`；verify 把段中列出的环境要求与配置对账，漏写报 `acceptance_requirement_undeclared`。
- UT/ST 结果可带 `reason_code` / `detail`；平台跳过（`platform-unavailable` 且带说明）单独列为 `platform_skipped_cases`。
- 验收历史 `result_source` 新增 `"none"`：预检类原因判 FAIL 时既未执行命令也未读取结果。

### Changed

- 活跃提案新增或修改的 UT/ST 写非平台 skip 时 verify 判 FAIL（`case_tier_mismatch`）；已合并提案的测试变更集校验失败时判 FAIL（`test_change_set_invalid`）；存量用例的非平台 skip 只出提醒 `unclassified_skipped_cases`。
- 预检失败或用例分层错误会使受影响 initial 模块的模块验收报告判 FAIL，旧的 PASS 报告不再残留。
- `[manual]` 改为「需要人参与」，以换版本判据判断；生成的 AGENTS.md / CLAUDE.md 保护范围条款只禁止直接修改忽略规则文件与 `logos.config.json` 的 `guard` 字段，其余字段限已立案的提案范围内修改。

## [0.16.23] - 2026-11-26

本机全局发布（未发布到 npm），内容并入 0.16.52。

### Fixed

- 项目内有指向大型构建产物的目录链接时，`verify` / `smoke` 搜索 smoke runner 不再以 `RangeError: Maximum call stack size exceeded` 崩溃。runner 搜索不进入目录符号链接，遍历结果不再受参数个数上限约束，读不了的子目录跳过。
- 提案新增了 smoke 用例、默认 dispatcher 却找不到任何 runner 时，预检报 `smoke_runner_missing`，不再误判通过。

### Changed

- 放在目录链接里的 runner 不再出现在 `runners` 列表中；`smoke.command` 直接写出其路径时仍照常执行。
- 一次 `verify` 只扫描一次项目根。

## [0.16.22] - 2026-11-23

### Fixed

- 官网提供 Windows 升级入口，从 npm 官方源安装指定版本并验证新 CMD 实际调用的 OpenLogos。当前用户 Path 存在旧入口遮蔽时，升级入口可调整优先级。遇到系统级或当前目录遮蔽时报告实际命中的路径。
- 官网与 README 的升级命令明确指定 npm 官方源。镜像可用性按目标版本和 tarball 单独验证。
- Windows 发布验证覆盖从 0.16.7 原地升级，以及旧入口仍在 Path 前方时的行为。

## [0.16.21] - 2026-11-22

自 0.16.7 以来的首个公开版本，同步发布 npm、GitHub Release 与官网文档。

### Added

- 企业知识库支持原文、条目、规则和场景引用。用 `openlogos knowledge apply` 批量校验和录入，任一候选不合规即整批拒绝。用 `list`、`show`、`refs`、`index`、`check` 查询、定位引用、生成索引及检查知识库；标签表记录标签与别名。
- 验收与冒烟逐次留存。用 `openlogos history list` 按提案、类型、结论和模块筛选，再用 `openlogos history show <run_id>` 定位本轮结果和报告，归档后仍可查询。通过 `verify.history.raw_in_proposal: false` 将提案历史中的报告快照与自由文本留在本机。
- `openlogos branch status` 显示主分支及其来源、共同起点和领先/落后数；`openlogos branch sync` 同步已解析的本地主分支引用并处理生成文件冲突，两者均支持 `--base` 和 JSON。
- 官网中英文文档补齐企业知识、验收历史、分支同步与本次新增的配置和工作流。

### Changed

- 多模块项目可通过 `modules[].paths` 让 verify 聚焦受影响模块，`--all` 强制全量。guard 按文件归属模块的生命周期判定，SessionStart 显示混合生命周期项目的模块提示。
- 项目可为各模块声明部署环境，并用 `smoke.modules.<id>.command` 独立运行冒烟。多模块项目的 initial 模块按模块生成验收、部署与冒烟报告，用于自身进度判定。
- 多切片提案可冻结为 `baseline` 或 `owned` checkpoint 范围。后者聚焦当前及已通过切片的用例，最终 verify 仍全量回归。
- 共用验收与冒烟报告在最终门禁裁决后写出。并发运行共享结果路径时，后到者以 `RESULT_PATH_BUSY` 拒绝，避免互相截断。

### Fixed

- 管道或 socket 上的 CLI 输出在退出前排空，避免 JSON 信封被截断；部署与 watch 保留运行期超时和信号处理。
- guard 可回收已经结束或已超期的后台执行记录。merge 合并基线通过独占临时文件入库，修复偶发长时间阻塞。
- SessionStart API 阶段按模块进度检查看齐领域文件，避免误报逐场景 API 缺失。

### 从 0.16.7 升级

- 升级全局包后，在各项目根目录执行 `openlogos sync`，刷新托管 guard、SessionStart 模板、规范副本和 Skill。
- 多模块项目按需设置 `modules[].paths`、`deployment_gates.<module>.environments` 与 `smoke.modules.<id>.command`。各模块的 smoke 规格使用模块前缀；旧活跃提案没有 `baseRef` 时 verify 回落全量。initial 模块如需新的进度证据，应重跑对应验收、部署及冒烟。
- 中央历史索引在 `logos/resources/verify/history/`。随项目提交，若被忽略规则覆盖，可按输出路径用 `git add -f` 纳入；旧记录不会回填。提案历史默认包含完整结果与报告；如需限制未来共享的自由文本，在运行前设置 `verify.history.raw_in_proposal: false`，并审查仍按既有路径写出的最近结果与共用报告。
- 已有知识条目可在首次录入或执行 `openlogos knowledge apply --init-tags` 时初始化标签表。知识的资料与规则变动仍须按条目引用和退役约定处理。

## [0.16.20] - 2026-11-22

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Added

- 验收历史：`openlogos verify` / `openlogos smoke` 每次进入执行的运行都留下一条不会被覆盖的历史。中央索引 `logos/resources/verify/history/<run_id>.json` 只记结构化字段（时间、提案、模块、模式、门禁结论、计数、失败 / 跳过 / 未覆盖用例 ID、结果来源、提交号），覆盖所有运行（含进入执行后的早退）；有活跃提案时，本次完整结果与报告快照另存进提案文件夹 `verify-runs/<run_id>/`，随归档保留。
- `openlogos history list` / `openlogos history show <run_id>`：按类型、提案、结论、模块筛选列出历史，查看某一次的详情与完整记录位置（归档后仍可定位），支持 `--format json`。
- verify / smoke 的 JSON 输出新增 `data.history`；进入执行后的既有早退在错误信封的 `error.details.history` 中给出历史元数据。
- 配置项 `verify.history.raw_in_proposal`（缺省 true）：设为 false 时报告快照与失败文字等自由文本只存本机 `logos/.openlogos-runtime/verify-runs/`。

### Changed

- 共用 `acceptance-report.md` 与 smoke 报告改在最终门禁之后由同一份最终数据写出一次：smoke 覆盖预检或沙箱失败改判时，报告与命令结果一致（以前可能仍显示 PASS）。
- 同一结果路径（含 verify 的回归 / 增量阶段路径）的并发运行，后到者以 `RESULT_PATH_BUSY`（退出码 2）拒绝，不再静默互相截断。

### 升级提示

- 历史目录随项目正常提交纳入版本控制；路径被忽略规则命中时以 `git add -f` 纳入。CLI 不执行任何 git 操作。本版本之前的运行不回填。

## [0.16.19] - 2026-11-22

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Fixed

- SessionStart 阶段横幅在 API 阶段不再按场景报 `missing`：API 按业务领域分文件、天然不带场景编号，原逐场景判定在 API 文件齐全的项目里也会误报全部场景缺失。现在优先复用启动时已执行的那一次 `openlogos status --format json`，按 initial 模块的 API 进度判定（有模块未完成即报 `Phase 3 Step 2: API & Database Design (modules: …)`），多模块项目中其他模块的 API 文件不会再遮蔽仍需 API 的模块；拿不到 status 时退回原来的「API 目录是否为空」判断。场景时序与测试用例两处逐场景判定不变，不新增 CLI 调用。

### 升级提示

- 修复在插件模板里：下游项目执行 `openlogos sync` 刷新 `.claude/openlogos/bin/openlogos-phase` 等部署副本后横幅才生效。

## [0.16.18] - 2026-11-21

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Added

- `openlogos knowledge apply`：只录入企业资料时不需要立案——把候选条目、标签表与原文放在项目根之外的临时目录，一条命令校验并录入；任一检查不通过（结构、编号、禁止删除与退役冻结、标签表、受影响引用、与活跃提案冲突）整批拒绝、一个字节不写。写入以事务提交并持项目级排他锁，进程中断后由下一次录入或 `--recover` 整批回滚。
- `openlogos knowledge index / list / show / refs / check`：总索引 `INDEX.md`、按模块与标签筛选（含活跃提案的知识 delta）、读取合成后的条目全文、按规则反查引用它的场景、全库诊断（含 git HEAD 辅助比较）。
- 标签表 `logos/resources/knowledge/TAGS.md`：标签与别名、疑似同义提示；首次录入时由已有条目自动生成，「从未启用 / 已启用 / 已启用但词表丢失」三态与 change-lint 共用同一判据。

### Changed

- change-lint L10：标签表启用后拒绝引用标签不在表中的知识条目；新增 violation `knowledge_tag_unknown`、`knowledge_tags_missing`、`knowledge_apply_incomplete`。
- `openlogos change` 生成的提案骨架包含 `deltas/knowledge/`；`openlogos status` / `next` 的文本输出在知识检查有问题时追加一行提示（JSON 不变）；guard 拦截文件工具写知识目录时提示改用 `openlogos knowledge apply`。

### 升级提示

- 没有知识条目的项目行为不变；已有条目的项目在首次 `knowledge apply`（或 `knowledge apply --init-tags`）时自动生成标签表。Skill 与规范副本的新口径需在各项目执行 `openlogos sync` 才生效。

## [0.16.17] - 2026-11-21

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Added

- 企业知识资源。企业的业务规则、术语、外部系统约束与合规要求可沉淀为 `logos/resources/knowledge/<module>-KXX-<slug>.md` 条目（首节「元数据」YAML 给出 `type` / `scope` / `module` / `tags` / `status` / `source`，规则类条目以 `KXX-Rn` 列出规则），原始资料放 `logos/resources/reference/knowledge/`；新 delta 类别 `deltas/knowledge/` 经现行 `openlogos merge` 与场景、`resource_index` 登记、`SPEC_MERGED` 同批原子落盘；`openlogos init` 新建这两个目录，资源索引补录扫描 `knowledge/`。
- 场景文档可在「适用业务约束」章节按 `KXX`（整个条目）或 `KXX-Rn`（单条规则）引用企业知识；设计类 Skill（prd-writer、product-designer、scenario-architect、change-writer、test-writer）新增「加载相关企业知识」步骤与录入入口，需求与规则冲突时作为待决问题交用户裁决。
- change-lint 新增检查层 L10：`knowledge_entry_invalid`（条目结构）、`knowledge_reference_unknown`（引用不存在或目标结构无效）、`knowledge_id_duplicate`（编号重复）、`knowledge_removal_forbidden`（删除已生效条目 / 规则）、`knowledge_retired_id_mutated`（退役内容被重新激活或改写），以及 warning `knowledge_reference_deprecated`；有效知识视图按合并阶段计算（未合并叠加本提案 delta、已合并不重放、待应用修正以合并基线计算），merge 准入同判。

### 升级提示

- 没有知识条目、场景不写「适用业务约束」章节的项目，change-lint、merge 与 sync 的行为不变；L10 只在有 `deltas/knowledge/`、场景 delta 含该章节或待应用修正涉及知识条目时执行。
- 已生效的知识条目与规则只能标为 `deprecated` 退役，不能删除；编号永不复用。
- Skill 与规范副本的新口径需在各项目执行一次 `openlogos sync` 才生效。

## [0.16.16] - 2026-11-17

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Added

- 多切片提案的切片验收高效模式。新配置 `verify.slice_scope`（`auto` / `baseline` / `owned`，缺省 `auto`）与 `verify.slice_scope_threshold`（缺省 1000）：已定义的非 manual UT/ST 用例数达到阈值时，`openlogos slice plan` 把验收范围冻结为 `owned`，此后每个 checkpoint 只验收本片与已通过前序切片的 owned 用例，基线回归集中到所有切片完成后的 final 一次完成；`baseline` 保持原行为，`owned` 强制启用。
- 验收范围冻结进 `TEST_SLICE_MANIFEST.json` 的 `verify_scope`：同一划分的重跑与自动恢复沿用冻结值，manifest 缺失时从 checkpoint 账本按候选身份恢复，真正重划才按当前配置重判；身份只在 `owned` 时纳入该字段，`baseline` 与缺省的身份与升级前相同。
- checkpoint 预跑前注入 `OPENLOGOS_VERIFY_SLICE_SCOPE`（final 不注入，也不把父进程的同名变量传给预跑命令）；验收报告的切片摘要标明验收范围；`owned` 范围的 checkpoint 不写模块验收报告。
- `status` / `next` 的 `slice_verification_state` 新增 `verify_scope`；`openlogos slice plan` 输出新增 `verify_scope` 与 `verify_scope_source`（`retained` / `recovered` / `decided`）；新错误码 `SLICE_PLAN_VERIFY_SCOPE_AMBIGUOUS`、`SLICE_PLAN_VERIFY_SCOPE_CONFIG_INVALID`。

### 升级提示

- 只有升级后**新规划**的多切片提案才会冻结范围；在途提案的 manifest 不含 `verify_scope`，按 `baseline` 处理，身份与已确认切片不变。
- Skill（`code-implementor`、`slice-planner`）与规范副本的新口径需在各项目执行一次 `openlogos sync` 才生效。
- `spec/logos.config.schema.json` 尚未补录两个新配置项；其 `verify` 节点不限制额外属性，配置不会被拒绝。

## [0.16.15] - 2026-11-13

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Fixed

- guard 的后台执行记录不再只增不减。后台任务自行结束后，本会话下一次 Stop 按宿主给出的进行中任务清单关闭对应记录（只看任务标识是否仍在清单中）；建立超过 7 天且不属于当前会话的记录在任一检查点关闭；SessionStart 入口把宿主输入转交引擎，使新会话开始时就能回收历史记录。
- `openlogos merge` 偶发卡死到调用方超时。合并基线改为先写入系统临时目录下的独占文件，再以 `git hash-object -w --no-filters` 入库，不再经标准输入传内容；同样的字节得到同样的 blob 标识，已合并提案的基线不受影响。

### 升级提示

- guard 修复位于各项目 `.claude/openlogos/bin/` 下的托管副本，升级 CLI 后需在各项目执行一次 `openlogos sync` 才生效。
- 已堆积的后台执行记录不会立刻全部消失：属于当前会话且已取得任务标识的，在下一次 Stop 关闭；其他会话留下的，在建立满 7 天后的检查点关闭。
- 超期关闭后，仍在运行的脱离会话进程之后的写入不再归到任何记录。

## [0.16.14] - 2026-11-12

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Added

- **`openlogos branch sync`：把主分支同步进当前分支，由 CLI 处置工具自己写出的文件的冲突**（branch-sync-generated-files，场景 S44，规范 `spec/branch-sync.md`）。多个提案在各自分支上并行推进时，合并回主分支前先同步主分支；历史回放中这一步 95% 会冲突，其中绝大部分落在验收产物与登记表上。
  - 同步处置清单内的文件一律取主分支版本（逐字节，不受换行与过滤转换影响），主分支没有而本分支有的删除：共用验收报告、多模块项目中各模块的验收报告、测试结果账本（含回归与增量结果路径），以及 `branch_sync.replace_paths` 追加的同类文件。
  - `logos/logos-project.yaml` 对照两条分支的共同起点逐条合并：`modules` / `features` / `scenarios` 按 `id`、`resource_index` 按 `path`，单侧的新增、修改、删除都保留；删除与修改并发、两边改成不同内容、两边新增同键而内容不同报冲突且不写回；计数器取两边较大者并在两边都推进时提示可能重号；人工写的索引描述原样保留，合并后只补录遗漏。
  - 没有剩余冲突时完成合并提交；仍有冲突时保留合并现场，按路径列出类别与原因，退出码 2。只要引入了主分支的提交，就清除未归档提案的 `VERIFY_PASS` / `VERIFY_FAIL` / `DEPLOY_DONE` / `SMOKE_PASS` / `SMOKE_FAIL`，提示重新验收。
  - 发起合并前的任何拒绝都不产生改动；合并发起后任一步失败都中止合并回到同步前。
- **`openlogos branch status`**：只读输出当前分支、主分支及其来源、共同起点、落后与领先的提交数。主分支依次取 `--base`、`branch_sync.base_branch`、远端 `origin` 的默认分支。
- 两个命令都支持 `--base <ref>` 与 `--format json`（`spec/cli-json-output.md`「`openlogos branch sync|status --format json`」）。
- `logos.config.json` 新增可选配置 `branch_sync`（`base_branch`、`replace_paths`），`spec/logos.config.schema.json` 同步增加定义。该配置只影响同步，verify 沙箱的写入白名单不变。

### 升级提示

- `branch sync` 只调用本机 git，不推送、不拉取、不创建分支；主分支引用是否最新由调用方负责。合并的输入是命令开始时解析到的那个提交，冲突标记里主分支一侧显示的是提交哈希。
- 基线运行目录、基线事件账本与部署报告不会被替换或删除；同一次基线运行的同一文件两边改动不同时列为剩余冲突，不自动取舍。
- 主分支新增的路径在工作区已被未跟踪或被忽略的本地文件占用时，同步在发起合并前拒绝并列出路径（git 在真正的合并中会直接覆盖被忽略的文件）。
- 规格文档与代码的冲突不在处理范围内，只如实列出；统一发号不在本版本内。

## [0.16.13] - 2026-10-31

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Fixed

- **CLI 写出输出后立即退出时，经管道或 socket 读取的 stdout / stderr 不再被截断**（fix-cli-exit-truncates-piped-output）：此前命令在写出后立即 `process.exit`，而 POSIX 上管道 / socket 为异步写，未排空的尾部被丢弃；Node `child_process.spawn` 默认以 socketpair 连接子进程 stdio，macOS 下只收到 8192 字节。RunLogos driver 读取 `openlogos change-lint --format json`（23 条违规、12661 字节）只拿到 8192 字节，判为 `lint-unparsed` 并放行进了 merge。
  - CLI 入口对非 TTY 且支持 `setBlocking` 的 stdout / stderr 设阻塞写，覆盖全部命令、全部退出码与 JSON / text 两种格式；`change-lint --format json` 的大量违规、`merge` preflight 的违规清单都能完整读到，输出内容与退出码不变。
  - 文件重定向与 TTY 保持原状；verify / smoke 既有的四个 `process.exitCode` 退出点不变。

### Changed

- `openlogos deploy` 的执行阶段（script 的部署脚本、ci 的触发 / 轮询 / 观察超时）与 `openlogos watch` 常驻期在运行期间保持异步写：消费方暂停读取时，部署超时仍按时终止整个进程树，SIGINT / SIGTERM 仍完成进程组清理，watch 收到 SIGINT 仍及时退出。区间可嵌套，只在最外层结束时排空并恢复阻塞写，区间之后的最终结论完整输出。

### 升级提示

- 父进程以管道启动 CLI 却从不读取输出时，CLI 会在缓冲写满后等待读取，而不是丢掉尾部后退出；请持续读取或改用文件重定向。

## [0.16.12] - 2026-10-25

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Fixed

- **多模块项目中 initial 模块的验收、部署、冒烟阶段改认按模块的报告**（module-scoped-phase-reports）：0.16.11 及以前，这三个阶段的产物是全项目共用的 `acceptance-report.md` / `deployment-report.md` / `smoke-report.md`，多模块派生按模块前缀过滤永远判为未完成，initial 模块（如 runlogos 的 team）会在 phase.3-6 卡死；改认共用文件又会被其他模块的报告误判完成。
  - 三个阶段改认 `<module>-acceptance-report.md`（「模块」行等于本模块且 Gate 3.5 PASS）、`<module>-deployment-report.md`（非空普通文件）、`<module>-smoke-report.md`（「模块」行等于本模块且 Gate 3.8 PASS），判定只读 Summary 表的这两行，不做全文匹配。
  - 三个阶段只在前序阶段全部完成或跳过后才算完成，且不作 fallback-skip 的锚点；status / next / watch 的 phase 派生、overlay 派生与 `openlogos launch` 共用同一判定。
  - `openlogos launch` 对多模块 initial 模块改认同一套模块报告；单模块项目判定不变。

### Changed

- `openlogos verify` 为本次覆盖的每个 initial 模块按其用例子集（本模块前缀规格 ∪ 不带前缀的规格）写模块验收报告；带 `modules` 的预跑命令失败只计入其服务的模块，无法归属的预跑失败、账本不自洽、沙箱失败计入每个被覆盖模块；报告在全部门禁裁决之后写入。
- `openlogos deploy`（script / ci，含 `--reconcile`、`--rollback`）、`deploy --complete --result done` 与 `deploy-done` 在部署成功且必要记录全部提交后，为目标 initial 模块追加模块部署报告，版本通道同样写；失败、结果未知、记录失败均不写；发布失败以 `DEPLOY_RECORD_FAILED` 退出并带 `details.module_report_path`。
- `openlogos smoke` 在目标模块确定为 initial 模块时写模块冒烟报告，未启用按模块区分时为每个 initial 模块写，回落项目级时不写。
- 模块报告一律以原子发布写入（同目录临时文件后替换），失败不留可被接受的残留。
- 多模块项目中模块报告路径为保留路径：`smoke.report_path` / `smoke.modules.<id>.report_path` 落在其上时，共用冒烟报告改写到默认 `smoke-report.md`，`diagnostics` 新增警告 `smoke_report_path_reserved`。

### 升级提示

- 多模块项目的 initial 模块需重跑一次 verify（以及部署、smoke）生成模块报告；已有共用报告不迁移、不回填。
- 单模块项目与 launched 模块行为不变。

## [0.16.11] - 2026-10-20

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Changed

- **按模块 smoke 的应覆盖集合区分独立 smoke 模块**（smoke-scope-isolated-modules）：0.16.10 把不带模块前缀的规格当作全局规格计入所有模块，使配置了独立 smoke 命令的模块（如 runlogos 的 Team）被其他模块不带前缀的发布 smoke 拖成 uncovered。
  - 独立 smoke 模块：在 `smoke.modules.<id>` 中显式配置了非空 `command` 的已登记模块。只写 `result_path` / `report_path`、空对象或缺省 `command` 的模块仍执行项目级 runner，不是独立模块。
  - 目标模块是独立模块时，只覆盖自己前缀的规格，加上本提案改动的用例；其他模块覆盖全部规格，只扣除其他独立模块前缀的规格。不带前缀的规格只计入非独立模块，缺结果仍 uncovered、失败照常阻断。
  - `smoke --format json` 的 `scope.reasons` 在目标模块为独立模块时新增取值 `isolated_module`。

### 升级提示

- 独立模块自己的 smoke 规格须带模块前缀。
- 单模块项目行为不变。已启用按模块区分、但没有任何模块配置独立 `command` 的项目，每个模块的应覆盖范围扩大为全部规格，没有任何模块的范围缩小；原先被忽略的其他模块用例结果会参与覆盖与失败判定。

## [0.16.10] - 2026-10-19

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Added

- **按模块区分环境与 smoke**（module-scoped-env-smoke）：一个仓库按模块承载多个子系统时，环境登记表与 smoke 不再对全项目一刀切。
  - 环境归属沿用 `logos/logos-project.yaml` 的 `deployment_gates.<module>.environments`（按 id 或别名），登记表格式不变；`logos/logos.config.json` 新增可选 `smoke.modules.<id>`（`command` / `result_path` / `report_path`，未写的字段回落项目级，未登记的 id 警告 `smoke_module_unknown` 并忽略）。
  - 启用条件：多模块项目中有模块声明了非空 `environments`，或配置了 `smoke.modules`。未启用的项目（单模块；都没声明的多模块）行为与输出不变。
  - 未声明环境的模块（如桌面端 `core`）的 `deploy-done` / `smoke` 按「没有登记表」处理：`--env` 可选、只作标签，不写部署账本。声明了环境的模块只能部署与 smoke 到自己的环境，否则 `ENV_MODULE_MISMATCH`；`deploy-done` 不得把提案标记为部署到另一模块的环境。
  - 声明里有登记表解析不了的引用时，`deploy-done` / `smoke` / `deploy` 在任何执行与写入之前报 `ENV_GATE_REFERENCE_UNKNOWN`，不按「未声明」放宽。
  - `deploy` 默认通道按环境归属：环境属于活跃提案模块时走提案通道，否则走版本通道（不碰提案文件）；显式 `--channel proposal` 而环境不属于提案模块时报 `ENV_MODULE_MISMATCH`。
  - `smoke` 按环境归属确定目标模块：目标模块不是活跃提案模块时进入版本上下文——不套用提案前置、不读写提案标记，部署身份取账本最近一条 deploy 记录，只追加 `slug` 为 null 的账本 smoke 行。应覆盖用例 = 目标模块前缀规格 ∪ 全局规格 ∪ 提案上下文下本提案变更的用例；不在该集合中的已定义结果忽略并计数。执行目标模块的 smoke 命令并注入 `OPENLOGOS_SMOKE_MODULE`、`OPENLOGOS_SMOKE_RESULT_PATH`。
  - `smoke --format json` 启用时新增 `scope`（`mode` / `module` / `context` / `reasons` / `fallback_reason` / `out_of_scope_result_count` / `command_source`），报告 Summary 新增「范围」行；`env list` / `env show` 启用时每个环境附 `modules`。

### Fixed

- `next --auto` 在 ready-to-smoke 时生成的命令带上 `DEPLOY_DONE` 记录的环境（`openlogos smoke --env <environment>`），有登记表的项目不再必然 `ENV_REQUIRED`；旧空格式、environment 为 null 或读取失败时仍为 `openlogos smoke`。

### 升级提示

- 未启用按模块区分的项目无需任何操作。
- 多模块项目要按模块区分时，在 `deployment_gates.<module>.environments` 为需要登记环境的模块声明环境；需要独立 smoke 入口的模块配置 `smoke.modules.<id>.command`。

## [0.16.9] - 2026-10-19

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Changed

- **guard 按模块生命周期判定**（module-lifecycle-guard）：项目里同时有 launched 与 initial 模块时，guard 按「被写入的文件归属哪个模块」判定，不再一律按 launched 拦截。
  - 文件归属：`logos/resources/**` 下带已登记模块前缀（`<module>-`，最长匹配）的规格归该模块；API 规格 `logos/resources/api/SXX-*.yaml` 按 `scenarios[].module` 归属；其余文件按 `modules[].paths` 归属。
  - 只归属 initial 模块的文件无需变更提案即可写入，其他模块有活跃提案时也不受该提案范围限制；共享配置、归不到模块的文件、同时归属 launched 模块的文件，以及不可豁免项（guard 自有状态、保护范围来源、git 元数据、已配置门禁的环境登记表）按原规则处理。launched 文件在有无活跃提案时的结论不变。
  - Claude Code、Cursor、Qoder、WorkBuddy、ZCode 与事后检查引擎同判；Bash 可确定目标逐路径归属，事后检查不报告只归属 initial 模块的变化；删除目录时只有其下全部受保护文件都归属 initial 模块才放行。
- SessionStart（Claude Code `openlogos-phase`、Codex `session-start.sh`）在混合生命周期项目中按模块追加提示。
- `init` / `sync` / `launch` / `adopt` 生成的 AGENTS.md、CLAUDE.md 托管段、ZCode / Qoder / WorkBuddy / Cursor 宿主指令段与 Cursor policy，在混合生命周期项目中列出 initial 模块的豁免范围，「无 guard 文件 → 禁止修改」等条款限定为 launched 模块文件、共享配置与未归属文件。

### Added

- 共享测试向量 `plugin/test-vectors/guard-module-lifecycle.json`，供各宿主运行时校验归属结论。

### 升级提示

- 全部模块 initial 的项目与没有 initial 模块的项目，guard 判定、SessionStart 文本与生成的指令文字与 0.16.8 一致。
- 混合生命周期项目需在升级后执行一次 `openlogos sync`，项目内的 guard 副本与托管指令才会更新。

## [0.16.8] - 2026-10-18

本机全局发布（未发布到 npm），内容并入 0.16.21。

### Added

- **按模块限定 verify 范围**（module-scoped-verify）：同一仓库承载多个模块时，提案 verify 只执行、只核对受本提案影响的模块（及全局）测试。
  - `logos/logos-project.yaml` 的 `modules[].paths` 声明模块代码目录（glob 列表）；`logos/logos.config.json` 的 `verify.modules.<id>` 可为模块配置自己的 `pre_run_command` / `regression_command` / `incremental_command`，未配置的模块使用项目级命令。
  - 范围 = 提案归属模块 ∪ delta 前缀模块 ∪ 改动文件归属模块。改动文件取提案起点 `baseRef` 到工作区的差异（含未跟踪文件）；流程产物不参与判定，带模块前缀的规格文件按前缀归属，其余按 `paths` 归属。
  - 任一改动文件归不到模块、改动了 `logos/logos.config.json` 或 `logos/logos-project.yaml`、提案没有起点或 `paths` 非法时回落全量，并在 `scope.fallback_reason` 写明原因。
  - 三字段相同的命令组只执行一次；每条命令注入 `OPENLOGOS_VERIFY_MODULES`，`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 随范围收窄；范围外模块的结果行被忽略并计入 `scope.out_of_scope_result_count`。
- 新增 `openlogos verify --all`：不计算范围，按全部模块执行与核对。
- verify JSON 顶层新增 `scope`（`mode` / `modules` / `reasons` / `fallback_reason` / `out_of_scope_result_count`），`pre_run.commands[]` 新增 `modules`；验收报告 Summary 新增「Scope」行。
- `openlogos change` 在 guard 中记录提案起点提交 `baseRef`（git 仓库且已有提交时）。

### 升级提示

- 模块范围只在「至少一个模块声明了非空 `modules[].paths`」时启用；单模块项目，以及没有任何模块声明 `paths` 的多模块项目，verify 的执行、核对与输出与 0.16.7 一致。
- 旧版 CLI 创建的活跃提案的 guard 没有 `baseRef`，在已启用模块范围的项目里 verify 会回落全量（`base_ref_missing`），重新创建提案后即按模块执行。

## [0.16.7] - 2026-10-17

0.16.2 之后的首个公开版本：**环境登记与部署执行**——在 `logos/environments.yaml` 登记项目的部署环境，用 `openlogos deploy` 按登记的方式部署到指定环境并留下部署账本，用晋级顺序与审批门约束生产部署，并可为提案指定默认部署环境。0.16.3～0.16.6 只在本机安装过，其内容全部包含在本版中，从 0.16.2 升级的用户直接看本节即可。

### 从 0.16.2 升级

1. 更新全局 CLI：`npm install -g @miniidealab/openlogos@latest`，确认 `openlogos --version` 为 `0.16.7`。
2. 在每个项目执行一次 `openlogos sync`：随包 guard 新增了受限命令（`openlogos approve`、带 `--force-promote` 的 `openlogos deploy`），不 sync 时项目仍运行旧版 guard。
3. 环境能力是 **opt-in**：项目里没有 `logos/environments.yaml` 时，`deploy-done`、`smoke`、`status` 的输出与退出码与 0.16.2 相同，无需任何改动。需要时新建该文件登记环境，再用 `openlogos env check` 校验。
4. 已显式配置 `guard.exempt` 的项目不会自动获得 `logos/environments.yaml` 的内置默认豁免；如需免立案编辑登记表，执行 `openlogos exempt add logos/environments.yaml`。
5. 登记表一旦为某个环境配置了门禁（`promote_from` / `require_approval`），修改登记表须经宿主原生审批，不再适用默认豁免。

### Added

- **环境登记表与部署账本**：在 `logos/environments.yaml` 登记部署环境（id、名称、层级、别名、健康检查地址等）；新增 `openlogos env list | show | check [--probe]` 查看与校验。`openlogos deploy-done --env <id> --ref <revision>` 记录部署到的环境与版本；`openlogos smoke --env <id>` 校验部署环境一致性，向 runner 注入 `OPENLOGOS_SMOKE_ENV`，并按结果行的 `target_environment` 判定环境证据。本机部署账本 `logos/.openlogos-runtime/deployments.jsonl` 记录每次部署与 smoke；`status --format json` 新增 `environments` 视图。
- **环境部署执行**：新增 `openlogos deploy --env <id>`，按登记表中该环境的 `deploy` 配置部署，支持三种方式——`script`（在请求版本的隔离工作树中以参数数组执行仓库内部署脚本）、`ci`（GitHub Actions 预设或触发 / 状态脚本适配，只认运行回报的实际部署提交）、`agent`（登记未决记录、返回部署方案位置，由执行者完成后 `--complete` 写入结果）。
- 版本通道（`--ref`）与提案通道（提案 ready-to-deploy 时默认，执行后追加部署报告并落标 `DEPLOY_DONE`）；`--rollback` 重新部署上一个版本；`--dry-run` 只检查不执行、不写文件；结果未知的 ci 部署可用 `--reconcile` 补记终态、`--abandon` 显式放弃；同一环境同一时间只允许一次部署。
- 部署日志写入 `logos/.openlogos-runtime/deploy-logs/<deploy_id>.log`，已声明密钥的值在日志、终端与 JSON 输出中一律替换为 `***`。
- **环境晋级与审批**：配置了 `deploy` 的环境可写 `promote_from`（须先在上游环境以同一版本通过已验证的 smoke，否则以 `DEPLOY_PROMOTION_UNVERIFIED` 零执行结束）与 `require_approval: true`（部署前须有绑定该 commit 的审批，否则以 `DEPLOY_APPROVAL_REQUIRED` 零执行结束并给出可直接执行的 approve 命令）。
- 新增 `openlogos approve --env <id> --ref <revision> [--note <文字>]` 写入审批记录，重复执行幂等（`created=false`）；`openlogos deploy --force-promote "<理由>"` 留痕越过晋级检查。
- **提案默认部署环境**：登记表顶层可写 `proposal_default_env: <环境 id>`，需要部署的提案未另行指定目标环境时默认部署到该环境；`env list` 输出该字段并在该环境行后标注「（提案默认）」。
- deployment-designer 产出部署脚本与登记表 `deploy` 条目；deployment-executor 改用 `openlogos deploy` 执行部署。

### Changed

- `--auto` 新增硬停点：目标环境要求审批而该版本未获审批，或晋级检查未通过时，任何模式都不自动放行；生成的 AGENTS.md / CLAUDE.md 硬红线同步新增该条。
- `openlogos approve` 与带 `--force-promote` 的 `openlogos deploy` 进入 guard 受限命令清单，只能由人执行；`deploy-done --env` 对配置了门禁的环境以 `DEPLOY_DONE_GATED_ENV` 拒绝，改用 `openlogos deploy`。
- change-writer：提案需要部署且用户未指定目标环境时，以 `proposal_default_env` 为目标，不再逐案询问；默认值不决定是否部署，也不构成部署执行或发布授权。
- smoke 以部署账本核对部署身份：提案落标后同一环境又被部署时报 `SMOKE_DEPLOY_SUPERSEDED`。
- `logos/environments.yaml` 加入 guard 内置默认豁免（配置了门禁时除外）。

### Fixed

- smoke 的 `SMOKE_DEPLOY_MARKER_INVALID` 在 JSON 下带 `error.details.problems`；smoke 先写账本、后写标记，账本写入失败报 `SMOKE_LEDGER_WRITE_FAILED`，失败时恢复标记并撤销本次账本行。
- 账本追加改为临时文件加原子替换，追加失败不留残片；账本末行缺少换行时拒绝追加。
- `spec/logos.config.schema.json` 恢复为合法 JSON，`guard.exempt` 默认值同步为 3 条。
- deployment-designer / deployment-executor 两个 Skill 的插件分发与 asset-manifest 登记。

## [0.16.6] - 2026-10-16

本机全局发布（未发布到 npm），内容并入 0.16.7 公开发布。

### Added

- **提案默认部署环境**（proposal-default-environment）：`logos/environments.yaml` 顶层可写 `proposal_default_env: <环境 id>`，表示需要部署的提案未另行指定目标环境时默认部署到该环境。`env check` 校验它必须等于某个已登记环境的 id（不接受 alias、大小写须一致）；对所指环境的其他配置不加限制，部署时照常经过晋级与审批检查。
- `env list --format json` 在配置了该字段时输出顶层 `proposal_default_env`，文本模式在该环境行后标注「（提案默认）」/「(proposal default)」。
- `env show --format json` 对配置了 `deploy` 的环境在 `environment` 中输出经校验的 `deploy` 配置（脚本、工作流、方案章节等实际引用，不含命令与密钥值）。

### Changed

- change-writer：提案需要部署且用户未指定目标环境时，以 `proposal_default_env` 为目标（`source: policy`），不再逐案询问目标环境；部署方式、回滚与 smoke 证据按已合并部署方案与配置逐项核对，依据不全时只问缺项。默认值不决定是否部署，也不构成部署执行或发布授权（D15，D04 增加例外）。
- deployment-designer：只在用户明确指定时写入 `proposal_default_env`，不得自行设置、修改或删除。

### 升级提示

- 已在登记表中写了 `proposal_default_env` 的项目，此前只得到 `ENV_UNKNOWN_FIELD` 警告，升级后开始校验；指向未登记环境、alias 或非字符串值会使登记表判为非法。
- 该字段不受 guard 保护，修改登记表仍不需立案。

## [0.16.5] - 2026-10-15

本机全局发布（未发布到 npm），内容并入 0.16.7 公开发布。

### Added

- **环境晋级与审批**（environment-promotion-approval）：`logos/environments.yaml` 中配置了 `deploy` 的环境可写 `promote_from`（晋级上游环境 id）与 `require_approval`（布尔），两者开始生效：
  - 晋级检查：`openlogos deploy` 部署配置了 `promote_from` 的环境时，要求上游环境曾以 `verified=true` 的 smoke 验证过请求版本，否则以 `DEPLOY_PROMOTION_UNVERIFIED` 零执行结束；
  - 审批门：`require_approval: true` 的环境部署前须有绑定该 commit 的未使用审批，否则以 `DEPLOY_APPROVAL_REQUIRED` 零执行结束并给出可直接执行的 approve 命令；成功部署一次即使用审批，失败或结果未知不使用。
- 新增 `openlogos approve --env <id> --ref <revision> [--note <文字>]`：写入一条审批记录，重复执行幂等（`created=false`），并发执行只写一条。
- `openlogos deploy --force-promote "<理由>"`：留痕越过晋级检查，记录 `promotion_override_reason`。
- `env list` / `env show` / `status` 的环境视图在配置了门禁字段的环境上新增 `promote_from`、`require_approval`、`open_approvals`、`promotion`；`--dry-run` 计划给出将用的审批与晋级依据。

### Changed

- `--auto` 新增硬停点：目标环境要求审批而该版本未获审批，或晋级检查未通过时，任何模式都不自动放行；生成的 AGENTS.md / CLAUDE.md 硬红线同步新增该条。
- `deploy-done --env` 对受门环境以 `DEPLOY_DONE_GATED_ENV` 拒绝，改用 `openlogos deploy`。
- guard 受限命令清单新增 `openlogos approve` 与带 `--force-promote` 的 `openlogos deploy`；已配置门禁的 `logos/environments.yaml` 不再适用默认豁免与 `guard.exempt`，修改须经宿主原生审批，shell 写入、移动、删除一律阻断（Claude Code 与 Cursor）。

### 升级提示

- 已在登记表中写了 `promote_from` / `require_approval` 的项目，此前只得到 `ENV_UNKNOWN_FIELD` 警告，升级后两道门开始生效；门禁字段须以普通键名书写。
- 0.16.4 及更早版本读取账本时会把 `approval` 记录计为坏行并跳过。

## [0.16.4] - 2026-10-15

本机全局发布（未发布到 npm），内容并入 0.16.7 公开发布。

### Added

- **环境部署执行**（environment-deploy）：新增 `openlogos deploy --env <id>`，按 `logos/environments.yaml` 中环境的 `deploy` 配置执行部署，支持三种方式：
  - `script`：在请求版本的隔离工作树中以参数数组执行仓库内部署脚本（`workdir: in-place` 要求 HEAD 一致且工作区干净）；
  - `ci`：GitHub Actions 预设（`gh` 调度并按运行身份轮询，只认运行回报的实际部署提交）与 `provider: script` 的触发 / 状态脚本适配；
  - `agent`：登记未决记录、返回部署方案位置，由执行者完成后 `--complete` 写入结果。
- 版本通道（`--ref`）、提案通道（ready-to-deploy 时默认，执行后追加部署报告并落标 `DEPLOY_DONE`）与回滚（`--rollback` 重新部署 `previous_ref`）；`--dry-run` 只检查不执行、不写文件。
- 结果未知的 ci 部署以未决记录保持环境占用，`--reconcile` 按运行身份补记终态，`--abandon` 显式解除；同一环境同一时间只允许一次部署（`DEPLOY_IN_PROGRESS`）。
- 部署日志 `logos/.openlogos-runtime/deploy-logs/<deploy_id>.log`；已声明密钥的值（含多行值）在日志、终端与 JSON 输出中一律替换为 `***`。
- deployment-designer 产出部署脚本与 `deploy` 条目；deployment-executor 改用 `openlogos deploy` 执行部署。

### Changed

- smoke 以部署账本核对部署身份：提案落标后同一环境又被部署时报 `SMOKE_DEPLOY_SUPERSEDED`；无活跃提案时以账本中该环境最近一次部署为身份。
- 环境视图的 `current_ref` 只认已确认的部署版本，新增 `previous_ref`、`deploy_mode`、`deploy_in_progress`（仅在部署执行已启用时输出，未启用的项目输出逐字不变）。

### Fixed

- deployment-designer / deployment-executor 两个 Skill 的插件分发与 asset-manifest 登记。

## [0.16.3] - 2026-10-15

本机全局发布（未发布到 npm），内容并入 0.16.7 公开发布。

### Added

- **环境登记表与部署账本**（environment-registry）：项目可在 `logos/environments.yaml` 登记部署环境，新增 `openlogos env list | show | check`。
- `openlogos deploy-done --env <id> --ref <revision>` 记录部署环境与版本。
- `openlogos smoke --env` 校验部署环境一致性，向 runner 注入 `OPENLOGOS_SMOKE_ENV`，并按结果行的 `target_environment` 判定环境证据。
- 本机部署账本 `logos/.openlogos-runtime/deployments.jsonl`；`status --format json` 新增 `environments` 视图。
- `logos/environments.yaml` 加入 guard 内置默认豁免。

### Fixed

- smoke 的 `SMOKE_DEPLOY_MARKER_INVALID` 在 JSON 下带 `error.details.problems`（无法读取时为 `["unreadable"]` 并附 `details.reason`）。
- smoke 先写账本、后写标记：账本写入失败报 `SMOKE_LEDGER_WRITE_FAILED`，两种 smoke 标记与账本保持一致；标记阶段失败时按快照恢复标记并撤销本次账本行。
- 账本追加改为临时文件加原子替换：追加失败不留残片；账本末行缺少换行时拒绝追加，避免与末行粘连。
- `spec/logos.config.schema.json` 恢复为合法 JSON，`guard.exempt` 默认值同步为 3 条。

### 升级提示

- 已显式配置 `guard.exempt` 的项目不会自动获得新的内置默认豁免。如需免立案编辑 `logos/environments.yaml`，执行 `openlogos exempt add logos/environments.yaml`。

## [0.16.2] - 2026-10-13

0.16.0 之后的首个公开版本：verify / smoke 沙箱复用——同一项目的验收不再每次全量复制工作区、从零编译，构建工具的增量编译跨运行生效；并修复了沙箱复用在 Linux 上因存活检查误判而基本失效的问题。0.16.1 只在本机安装过，其内容全部包含在本版中，从 0.16.0 升级的用户直接看本节即可。

### 从 0.16.0 升级

1. 更新全局 CLI：`npm install -g @miniidealab/openlogos@latest`，确认 `openlogos --version` 为 `0.16.2`。
2. 既有项目**无需修改配置**：`sandbox_mode` 为 `auto` / `always` 时沙箱复用默认开启；如需回到每次新建的一次性沙箱，在 `verify` / `smoke` 配置中设 `sandbox_reuse: false`。
3. 编译型项目可在 `verify` / `smoke` 配置中声明 `sandbox_cache_paths`（如 `["src-tauri/target"]`），让构建产物跨运行留存；该目录不得与结果文件路径重叠。
4. 持久沙箱常驻在 `sandbox_root` 下（每个项目一份工作区副本），磁盘紧张时可把 `sandbox_root` 指向空间充足的磁盘。
5. 在 Seatbelt 等嵌套沙箱内运行（如 Claude Code 沙箱模式、Codex）时，CLI 无法完成旧写入者存活检查，复用自动退回一次性沙箱（`sandbox.reuse.state` 为 `unsupported`），结果正确性不受影响。
6. Linux 上存在 Chromium / Electron 沙箱渲染进程等不可转储进程时，复用照常生效；0.16.1 本机构建写下的旧释放记录只在下一轮按保守口径复查一次，之后自动恢复复用。

### Added

- **verify / smoke 沙箱复用**（verify-sandbox-reuse-0-16-1）：`sandbox_mode` 为 `auto` / `always` 时默认每项目使用一份持久沙箱，运行前按同步清单增量同步工作区（两侧 ctime 指纹，指纹变化或处于 2 秒 racy 窗口的文件判定内容；保留 mtime 与权限），运行后保留，构建工具的增量编译跨运行生效。
- 新增配置 `sandbox_reuse`（默认 `true`；`false` 时回到一次性临时沙箱）与 `sandbox_cache_paths`（声明归沙箱所有、跨运行留存的构建产物目录，如 `src-tauri/target`）。
- 新增参数 `openlogos verify --fresh-sandbox` / `openlogos smoke --fresh-sandbox`：新建空的工作区世代重建沙箱。
- JSON `sandbox.reuse`：复用状态（`created` / `reused` / `recovered` / `fresh` / `busy-fallback` / `unsupported` / `disabled`）、世代、复制 / 删除 / 内容比较计数、同步耗时与被弃用世代。

### Changed

- 被强杀的 verify / smoke 不再在 `sandbox_root` 下每次累积一次性目录；上一轮命令进程组仍有成员或带运行标记的后代仍存活时，下一轮新建工作区世代，旧世代列入 `sandbox.reuse.abandoned`，由用户确认无进程使用后手动清理。
- 在 Seatbelt 等嵌套沙箱内（setuid 的 `/bin/ps` 不可执行）无法完成旧写入者存活检查，此时 `reuse.state=unsupported` 并退回一次性沙箱。

### Fixed

- **Linux 上沙箱复用基本失效**（fix-sandbox-reuse-linux-liveness）：Linux 通过 `/proc/<pid>/environ` 检查旧写入者，同用户的不可转储进程（如 Chromium / Electron 沙箱渲染进程）的 environ 不可读，此前被一律判为「无法完成扫描」，导致每次释放都写 `tainted`、下一轮新建工作区世代并累积被弃用世代。现在对这类进程按启动时刻判定：启动早于本次命令启动时刻（留 1 秒容差）的进程不可能是该命令的后代，直接跳过；仍无法确认的进程照旧不复用。
- 释放记录新增 `command_started_uptime`（仅 Linux 写入），下一轮复查与 `--fresh-sandbox` 删除判定使用它；旧记录缺该字段时按保守口径处理一轮。系统重启后旧世代的后代不可能存活，判定随之正确。macOS 判定与 `sandbox.reuse` JSON 输出不变。
- Linux 上正被回收的进程不再导致误判：读取 `/proc/<pid>/stat` 恰逢该进程被父进程回收时，内核给出的线程数为 0，此前被当作「字段无法解析」而判为无法完成扫描、释放误写 `tainted`；构建或测试中大量短命子进程时容易触发。现在把线程数为 0 视为已退出。

## [0.16.1] - 2026-10-13

本机全局发布（未发布到 npm），内容并入 0.16.2 公开发布。

### Added

- **verify / smoke 沙箱复用**（verify-sandbox-reuse-0-16-1）：`sandbox_mode` 为 `auto` / `always` 时默认每项目使用一份持久沙箱，运行前按同步清单增量同步工作区（两侧 ctime 指纹，指纹变化或处于 2 秒 racy 窗口的文件判定内容；保留 mtime 与权限），运行后保留，构建工具的增量编译跨运行生效。
- 新增配置 `sandbox_reuse`（默认 `true`；`false` 时回到一次性临时沙箱）与 `sandbox_cache_paths`（声明归沙箱所有、跨运行留存的构建产物目录，如 `src-tauri/target`）。
- 新增参数 `openlogos verify --fresh-sandbox` / `openlogos smoke --fresh-sandbox`：新建空的工作区世代重建沙箱。
- JSON `sandbox.reuse`：复用状态（`created` / `reused` / `recovered` / `fresh` / `busy-fallback` / `unsupported` / `disabled`）、世代、复制 / 删除 / 内容比较计数、同步耗时与被弃用世代。

### Changed

- 被强杀的 verify / smoke 不再在 `sandbox_root` 下每次累积一次性目录；上一轮命令进程组仍有成员或带运行标记的后代仍存活时，下一轮新建工作区世代，旧世代列入 `sandbox.reuse.abandoned`，由用户确认无进程使用后手动清理。
- 在 Seatbelt 等嵌套沙箱内（setuid 的 `/bin/ps` 不可执行）无法完成旧写入者存活检查，此时 `reuse.state=unsupported` 并退回一次性沙箱。

## [0.16.0] - 2026-10-10

0.13.24 之后的首个公开版本，汇总 0.13.25～0.15.20 期间 120 余个提案的成果。这些中间版本只在本地安装，从未发布到 npm；从 0.13.24 升级的用户直接看本节即可，下方各版本条目保留作开发记录。

### 从 0.13.x 升级

1. 更新全局 CLI：`npm install -g @miniidealab/openlogos@latest`，确认 `openlogos --version` 为 `0.16.0`。
2. **在每个已有项目的根目录执行 `openlogos sync`**。它会刷新托管的 guard 脚本与事后检查引擎、Claude Code hooks（新增 PostToolUse / PostToolUseFailure / Stop）、Skills、`.gitignore` 托管区块，以及 `.claude/settings.json` 的 `language`。不执行 sync，项目仍运行旧版 guard。
3. Cursor 项目：sync 把 OpenLogos 托管的 `.cursor/rules/*.mdc` 迁移为 `.cursor/skills/<name>/SKILL.md`，用户自有 rules 不动。
4. 进行中的提案：0.14.x 的 merge / 切片事务命令（`merge transaction *`、`merge-apply`、切片事务）已在 0.15.0 移除。改用 `openlogos merge <slug>` 一次完成合并，用 `openlogos slice plan --file <slices.json>` 规划 `[code]` 切片。
5. 读取 `--format json` 的外部工具，请以 `data.contract.version` 与随包 `spec/schema/*.schema.json` 为准，核对 verify 门禁字段与已移除的投影（见下文 Changed）。

### Added

- **提案阶段决策澄清**：`clarification@1` 结构统一表达数据、兼容、安全、公开发布、外部承诺五类影响与用户决定；部署与公开发布分别决策。
- **切片化实现**：merge 后由 slice-planner 规划 `[code]` 切片，`openlogos slice plan --file` 写出 `tasks.md` 的 `[code]` 段与 `TEST_SLICE_MANIFEST.json`；verify 支持切片增量 checkpoint 与最终全量验收。
- **已合并提案的增量修正**：修改已合并提案的 delta 后再次执行 `openlogos merge`，即按记录的合并基线增量修正（`result:"amended"`），`status` 投影 `spec_amend`；目标被手改时拒绝修正并给出核对指引。
- **新宿主适配**：ZCode、Qoder、WorkBuddy 纳入 `init` / `sync` / `launch`；Cursor 改用 Skills 并接入 `afterShellExecution` 事后检查。
- **guard 以版本控制内容为保护对象**：launched 且无活跃提案时，只保护会进入版本控制的代码与规格，被忽略的依赖、产物、日志与缓存写入不再需要立案。Bash / PowerShell 改为「事前轻判 + 执行后内容级比对」，发现未立案改动即反馈变化文件与恢复命令。
- **保护范围命令**：`openlogos ignore add|remove|list` 与 `openlogos exempt add|remove|list`；`init` / `adopt` 按技术栈建议忽略目录。
- **回复语言**：`init` / `adopt` / `sync` 按项目 `locale` 写入 `.claude/settings.json` 的 `language`，长会话压缩后回复语言不再漂移。
- **change-lint 新检查**：部署方案覆盖（L5）、后态测试 ID 重复、改动规模观测提示等，问题在写 delta 阶段即暴露，而不是等到 merge 失败。
- **Markdown 整文件新建协议**与提案阶段 UI 原型确认（GUI 项目）。

### Changed

- **流程减法（0.15.0，破坏性）**：移除切片事务、merge 事务、Authority Closure 与 Baseline Closure；`change-lint` 收敛为 L0～L9 十项；决策澄清与 UI 原型不再作为硬门。
- **verify 门禁**收敛为三项：结果账本一致、零失败、零未覆盖；Layer1 覆盖度清单与 Layer3 验收条件追溯矩阵从判定、报告与 JSON 中移除。
- SessionStart 阶段横幅改为信息性说明，不再表述为写入白名单；实际写入范围以 guard 判定为准。

### Fixed

- verify 预跑命令失败时门禁 FAIL（`pre_run_failed`），不再沿用旧结果判定；JSON 带有界输出尾部，输出全文不落盘。
- smoke 门：本提案必要用例的 skip 默认拦截；当前平台确实无法执行的用例以 `reason_code:"platform-unavailable"` 加说明放行，并在报告中单独列出。
- guard 在非 git 项目中按段判定复合命令，`cd` 后的相对写入按有效工作目录解析，命中白名单前缀的重定向写入不再放行；修复复合命令、`node -e`、脚本、`find -delete` 等绕过写入门禁的问题，以及 `npm ci`、构建产物写入被误拦的问题。
- merge 失败报告按三档如实说明状态（未写入 / 已整批回滚 / 可能已提交），增量修正路径不再建议 `git checkout logos/resources/`。
- 测试变更集改由 merge 时的语义差异驱动，不再把 delta 中原样携带的基线测试 ID 误判为变更；目标规格中原样继承的既有欠债不再阻断无关提案。
- `--format json` 在进程退出前完整刷出输出；修复 Windows 下的路径、换行与重命名重试问题。
- 打包产物不再夹带已删除源码的旧构建文件；asset manifest 与干净构建一致，从 CI 或干净克隆构建的包 `sync` 正常。
- guard 写入模式 `| tee` 的正则漏了转义：在 Linux（GNU grep）上会误拦任意命令，在 macOS 上会漏判管道写入。修复后两个平台判定一致。

### Security

- 修改保护范围（`openlogos exempt|ignore add|remove`）须经用户在宿主界面审批；各级 `.gitignore`、`.git/info/exclude`、`logos/logos.config.json`、git 元数据与 guard 自有状态不可豁免。
- 顶层不是 JSON 对象的 `.claude/settings.json` 在 hooks 合并时不再被改写。

## [0.15.20] - 2026-10-09

### Added

- 已合并提案修改 delta 后，同一条 `openlogos merge` 执行增量修正（`result:"amended"`）；`status` 投影 `spec_amend`（merge-amend-merged-change）。
- 本地候选版本升级为 `0.15.20`，固定 `0.15.19` 回滚，新增安装态 smoke runner（SMOKE-core-226～SMOKE-core-230）；不包含公开发布、远程标签或 git push。

### Fixed

- verify 预跑命令失败不再沿用旧结果判定，门禁 FAIL（`pre_run_failed`），JSON 给出命令输出尾部（有界、不落盘）。
- smoke 门对平台不可执行的必要用例 skip（`reason_code:"platform-unavailable"` 且 `detail` 非空）放行并单独列出；其余必要用例 skip 仍拦截。
- 非 git 项目 guard 回落判定按段判定复合命令，`cd` 后的相对写入按有效工作目录解析，重定向写入不再凭安全白名单前缀放行。
- merge 增量修正失败时按三档如实报告，不再建议 `git checkout logos/resources/`。

## [0.15.19] - 2026-10-09

### Added

- `init` / `adopt` / `sync` 按项目 `locale` 往 `.claude/settings.json` 写入 `language`（`zh` → `chinese`、`en` → `english`）：托管值随 locale 跟随，自定义值保留并提示一行，损坏的 JSON 原样保留。回复语言由 Claude Code 系统提示词约束，长会话压缩后不再漂移。
- change-lint L5 对声明需要部署的提案检查部署方案覆盖：本提案须更新部署方案（`[delta]` 部署方案任务或部署方案 delta），或在部署影响写「部署方案依据」引用一节已合并部署方案；缺失报 `deployment_plan_missing`，引用无法唯一定位报 `deployment_plan_reference_unresolved`，Plan Package 同步投影。
- 本地候选版本升级为 `0.15.19`，固定 `0.15.18` 回滚，新增安装态 smoke runner（SMOKE-core-223～SMOKE-core-225）；不包含公开发布、远程标签或 git push。

### Fixed

- 顶层不是 JSON 对象的 `.claude/settings.json` 在 hooks 合并时不再被改写。
- smoke 门：本提案新增的 smoke 用例以 skip 结束时门禁 FAIL（`required_cases_skipped`），不再写 `SMOKE_PASS`。

## [0.15.18] - 2026-10-07

### Changed

- launched 且无活跃提案时，guard 以「会进入版本控制的代码与规格」为保护对象（`spec/pretooluse-guard.md`「版本控制内容保护与事后检查」）：已跟踪文件、未被忽略的新文件与 `logos/resources/` 下的规格受保护，被 git 忽略且未跟踪的依赖、产物、日志与缓存写入不再需要立案。`guard.exempt` 取代 reference / 基线 staging 的硬编码豁免（默认值不变）。
- Bash / PowerShell 改为「事前轻判 + 执行后内容级对比」：能确定写入目标且目标受保护时事前阻断，其余事后以原始字节比较受保护内容，发现未立案改动即以 exit 2 反馈变化文件与 `restore` 恢复命令；独立 git / openlogos 调用不报告。
- 本地候选版本升级为 `0.15.18`，固定 `0.15.17` 回滚，新增安装态 smoke runner（SMOKE-core-215～SMOKE-core-222）；不包含公开发布、远程标签或 git push。

### Added

- `openlogos ignore add|remove|list` 与 `openlogos exempt add|remove|list`；`.gitignore` 托管区块（`# >>> openlogos managed >>>`），init / adopt 按技术栈建议忽略目录（用户确认后写入），sync 按配置重渲染。
- 事后检查引擎 `guard-post-check.cjs` 与 PostToolUse / PostToolUseFailure / Stop hook：执行记录生命周期（后台调用、跨会话接管、Stop 关闭前台记录）、提案起止边界、事件级去重、安全 restore、项目级锁与中断只多报。
- Cursor 接入 `afterShellExecution` 事后检查，部署引擎副本 `.cursor/hooks/openlogos-guard-post.cjs`。

### Fixed

- 复合命令、重定向、`node -e`、脚本、`find -delete`、`git stash pop` 等写法绕过写入门禁的问题；`npm ci`、`mkdir -p dist/x` 等依赖与产物写入被误拦的问题。

### Security

- 保护范围变更（`openlogos exempt|ignore add|remove`）须经用户在宿主界面审批：Claude Code 仅在 `default` / `acceptEdits` 权限模式下返回 `permissionDecision: ask`，其他模式阻断。
- `.gitignore` 移出硬编码白名单；各级 `.gitignore`、`.git/info/exclude`、`logos/logos.config.json`、git 元数据与 guard 自有状态 `logos/.openlogos-runtime/` 不可豁免。

### Docs

- 更正 Cursor 强度声明：OpenLogos 未接入 `preToolUse`，IDE 与 CLI 的文件编辑均为事后报告。

## [0.15.17] - 2026-10-06

### Fixed

- 目标测试规格中**原样继承**的既有欠债——列数不一致的 ID 表数据行、同文件或跨目标的重复测试 ID——不再阻断与之无关的提案（功能规格 §2.86）。`buildTestChangeSet` 后态扫描与 `change-lint` L4 `delta_test_table_column_mismatch` 共用唯一的继承判定：列数不一致行按（目标路径、表头、行单元格）计次，后态次数不超过前态即原样继承；重复 ID 按前后态全部记录字节多重集相等判定。纯 ADDED 或 MODIFIED 原样携带欠债行的提案 change-lint 通过、merge 成功；本提案新增或改动的欠债（含新增同字节副本）仍被拒。L4 列数检查以 spec-complete 完成标记为阶段边界，合并后不重放。

### Changed

- 本地候选版本升级为 `0.15.17`，固定 `0.15.16` 回滚，新增安装态 smoke runner（SMOKE-core-213、SMOKE-core-214）；不包含公开发布、远程标签或 git push。

## [0.15.16] - 2026-10-02

### Fixed

- `change-lint` L4 新增 `delta_test_id_duplicate`：对触及的 test 目标集合以同一合成器求后态、调用同一 `buildTestChangeSet`，把合成期的 `test-change-set-duplicate-id` 判据同源前移到 write-delta 节点（功能规格 §2.85）。整篇改写型 MODIFIED 吞并兄弟章节导致后态测试 ID 重复的形态，不再在评审 PASS、spec-exit 放行后于 `openlogos merge` 合成期硬停，而在 lint 阶段给出 delta 内行号与逐章节拆块的 fix_hint。合法的相对子标题下沉写法（跨父链同名、同父链同名不同 ID、序数锚下重复根标题）零误报；合法 Markdown 整文件 CREATE 一并纳入 ID 检查集合。

### Changed

- `spec/change-management.md` 与 `skills/change-writer/SKILL.md` 补「MODIFIED 的替换范围止于下一个同级或更高级标题，不是整份文档；整篇改写多章节文档须每个章节各写一个 MODIFIED 块」的写作规范与示例。
- 本地候选版本升级为 `0.15.16`，固定 `0.15.15` 回滚，新增安装态 smoke runner（SMOKE-core-211、SMOKE-core-212）；不包含公开发布、远程标签或 git push。

## [0.14.2] - 2026-08-30

### Fixed

- merge transaction 在 seal 前构建并绑定确定性 preflight，严格扫描 test-change-set；可归因 Agent 内容错误原子退回同一事务的 collecting/missing slot，避免错误进入 applying 后无法修复。
- 兼容缺少 preflight 的 0.14.1 sealed 事务：首写前校验通过则沿用旧 seal，失败时只 reopen 实际责任 slot；mixed、OpenLogos、unknown 与首写后状态保持 fail-closed。

### Changed

- 本地候选版本升级为 `0.14.2`，增加固定 0.14.1 回滚、安装态 preflight/reopen 与 RunLogos 恢复 smoke runner；不包含公开发布、全局安装、RunLogos 写入或 git push。

## [0.14.1] - 2026-08-30

### Changed

- 本地候选版本升级为 `0.14.1`，统一 CLI、五类随包插件、asset manifest 与 candidate evidence 的当前版本身份。
- 增加固定 tarball 的隔离 `pack → install → self-check → 0.14.0 rollback → 0.14.1 restore` 验证，以及本机全局部署后的 SMOKE-core-157～159 runner/reporter。
- 本次候选仅用于本机 npm 全局部署；不执行 npm publish、dist-tag、Git tag、GitHub Release、官网部署或 git push。

## [0.13.30] - 2026-08-26

### Fixed

- 多切片测试归属改由 merge 时生成的 canonical before/final 语义差异驱动，不再把 Delta 中原样携带的基线测试 ID 误判为 changed。
- `SPEC_MERGED.test_change_set` 与 resources、metadata 同事务提交并后置复核；status、next、change-lint、verify 和 slice manifest validator 共享同一严格读取器，缺失、篡改或 identity 漂移均 fail-closed。

### Changed

- 本地候选版本升级为 `0.13.30`，提供固定 tarball 的 npm 全局安装、`0.13.29` 回滚恢复与负向 smoke；不包含任何公开发布动作。

## [0.13.27] - 2026-08-16

### Fixed

- 场景 CREATE 完整性校验改为解析 Markdown 权威结构，兼容 `主流程` 等历史步骤标题并拒绝散文关键词误命中。
- 校验真实有序步骤、Mermaid 时序图、异常/边界与追溯内容，并保持 change-lint/merge 失败无副作用。

## [0.13.26] - 2026-08-15

### Added

- 多切片提案的 `TEST_SLICE_MANIFEST.json`、增量 checkpoint 与 final 全量验收协议。
- status、next、verify 的切片验证状态、恢复动作和 1.1.0 JSON Schema。
- 缺失或漂移清单的确定性恢复合同，以及真实安装环境下的切片 smoke 回归。

## [0.13.25] - 2026-08-14

### Added

- **Plan 阶段决策澄清协议（plan-decision-clarification）** — proposal 中新增中英文 `clarification@1` 结构，统一表达五类影响、条件性必选用户决定、稳定未决队首与完整 `next_decision`；部署与公开发布分别决策，避免授权语义互相替代。
- `status --format json` 与 `next --format json` 共享 `plan_state.clarification` builder，契约按条件升级到 `1.2.0`；writing、legacy 缺区块和未知主版本均保守停止，`next --auto` 不会替用户接受推荐答案。
- `change-lint` 新增 clarification 跨字段一致性诊断；新增发布后 smoke runner，覆盖全局安装版本一致性、已安装 CLI 的 clarification Schema 以及部署决定缺失时的 fail-closed 行为。

### Changed

- proposal 完成谓词现在同时要求决策澄清已完成；默认中英文模板携带可直接填写的 `clarification@1` 区块。

## [0.13.24] - 2026-08-05

> 本版本随 tag 一并首次对外发布 `0.13.23` 的内容（`0.13.23` 本地候选版从未推送 tag / 发布 npm）。

### Added

- **决策记录沉淀能力（S38，decision-record-capability）** — [issue #12](https://github.com/miniidealab/openlogos/issues/12) 补充观察（设计决策理由只沉淀在 archive 的 proposal 里，归档即失联、检索率最低）的承诺跟进：为「为什么这样设计」在 `logos/resources/` 中安排正式沉淀位置，使决策理由成为当前有效规格的一部分、可被 AI 与人直接检索。
  - 新增顶层 `logos/resources/decisions/` 目录（与 `prd/`、`api/`、`test/` 平级），决策记录按 `<module>-DXX-<slug>.md` 命名，`decision_counter` 由 merge-executor 在 apply 时统一分配与持久化。
  - change-writer proposal 模板新增可选「已确定的设计决策」章节与升格判据（立不变量 / 真实备选取舍 / 跨规格组件才升格；bug 修复、机械重构、发版 bump 不升格）；决策记录经既有 `deltas/decisions/ → merge` 通道落盘，不新增 CLI 命令。
  - `openlogos change-lint` 新增独立 `warnings[]` 通道（`cli-json-output.md §3.15`）：proposal 含决策章节但 `[delta]` 无 `deltas/decisions/` 任务时提示（warning 不阻断门）；DXX 纳入 S37 条目守恒门 ID 注册表，决策记录条目获得与场景/测试 ID 同级的隐式删除保护。
  - `openlogos sync` 资源索引扫描纳入 `decisions/` 目录；superseded 生命周期支持决策被后续决策取代。

### Fixed

- **`openlogos change` 多模块无 `core` 时静默挂靠 `modules[0]`（change-module-fail-closed，[issue #17](https://github.com/miniidealab/openlogos/issues/17)）** — 多模块项目 `logos-project.yaml` 无 `core` 模块且未传 `--module` 时，`resolveModule()` 静默回退到 `modules[0]`，且提示文案谎称「默认挂靠 core」；错误归属被持久化到 `.openlogos-guard` 与 `proposal.md`，常到后续门禁才暴露。现改为 **fail-closed**：非零退出、列出全部合法 module id 并给出可运行的重试命令，且在建目录/写 guard 之前拦截（失败原子、不残留半成品）；同时修正文案使提示与实际选中模块一致。既有三条正确路径（显式 `--module` / 单模块自动挂靠 / 多模块含 `core` 默认挂靠）行为逐字节零改动。配套决策记录 `core-D01`（决策记录能力上线后首条 dogfood）。
- **CI / 工程卫生** — 根治 tag 发布语料漏入库（force-add `logos/resources/` 被测语料）并升级 GitHub Actions 清除 Node 20 弃用告警；清零 master CI lint 门 6 处未使用符号；移除 `ci.yml` 无法在 CI 运行的 verify 步骤与从未启用 GitHub Pages、每次必败的 `website.yml`。

## [0.13.22] - 2026-08-03

> 本版本随 tag 一并首次对外发布 `0.13.21` 的内容（`0.13.21` 本地候选版从未推送 tag / 发布 npm），并叠加以下两项新增能力。

### Added

- **`openlogos impact` — 生命周期变更影响分类契约（ci-change-impact-contract，S36）** — 新增只读命令，供下游 CI 依据 Git changed paths 判定一次 push（任意 `base..head` 区间）是否只是纯生命周期簿记（`logos/.openlogos-guard`、`logos/changes/**`、`logos/resources/verify/**`、`logos/.runtime/**`），使纯 `openlogos archive` 等簿记提交不再被 fail-closed 分类器误判为制品变更。支持 `--base/--head`（安全修订解析三层防线）与 `--stdin [--prefix]`（monorepo）双输入模式，全链路 fail-closed；契约见 `spec/change-impact.md` 与 `spec/cli-json-output.md §3.16`。

### Fixed

- **`change-lint` / `merge` 的 L8 delta 条目守恒门加固（merge-conservation-archive-audit）** — 场景表身份键从「辖属子路径」升级为「辖属子路径 + 同子路径内表序号」，封死同一标题下多张合法场景表被去重坍缩、历史快照副本为正式场景条目的隐式删除背书的绕过；配套 change-lint 与 merge 两道事前主门一致拒绝。
- **`publish.yml` 官网生产部署缺 `--branch master`** — tag checkout 为 detached HEAD 时分支名为 `HEAD`，`wrangler pages deploy` 一律发成 Preview、生产 openlogos.ai 不更新；补 `--branch master` 使 tag 触发的发布直达生产分支，消除每次发版后需本地手工补发生产的缺陷。

## [0.13.21] - 2026-08-01

### Fixed

- **verify / smoke 沙箱依赖目录审计豁免与隔离边界加固** — 沙箱快照对完整路径段严格等于 `node_modules` 的一次性依赖目录免除非白名单写入告警，避免 pnpm 自动修复依赖导致 `auto` 常态告警或 `always` 误失败；同时改为白名单定点回收，保留 symlink 字面目标并校验 realpath containment，写保护能力不足时按模式 fail / warn，且通过信息级诊断披露豁免。
- **Windows `archive` 与外部 watcher 的有界握手** — Windows 下归档前通过项目本地 lease / prepare / ACK / result 协议协调活跃 watcher 释放目录句柄；补齐超时与不兼容实例 fail-closed、single-flight、崩溃后三态调和、稳定 `ARCHIVE_WATCH_*` 错误码及旧 watcher 的 `EPERM` 诊断。macOS / Linux 保持无协议文件访问、无额外等待的原路径。

## [0.13.20] - 2026-07-29

> 本版本是 v0.13.6 之后的首个正式发布：0.13.7–0.13.19 期间的内部迭代（含已记录在 0.13.10 / 0.13.11 条目中的内容）随本版本一并首次发布到 npm / GitHub Release / 官网。

### Fixed

- **`module` 命令族 YAML 解析错误分层与写路径防护（fix-module-cmd-yaml-error-handling）** — 修复 `module` 命令族本地读取静默吞掉 `logos-project.yaml` 解析错误、把任意模块误报为 `MODULE_NOT_FOUND` 的缺陷（此前造成「`status` 恢复出 modules 要求 set-product-type、而 set-product-type 报模块不存在」的死锁，RunLogos 产品形态弹窗在坏 yaml 项目上结构性必败）：
  - **统一读取路径**：`module` 全族（list / add / rename / remove / set-product-type）改用 `lib/project-yaml` 的 AST 恢复读取，与 `status` / `next` 同一口径。
  - **错误分层**：解析失败且不可恢复 → 新错误码 `PROJECT_YAML_UNPARSABLE`（附解析器原始错误与行号）；`MODULE_NOT_FOUND` 收窄为「yaml 可读且 id 确实不存在」；恢复态 `module list` 返回恢复出的 modules 并在 envelope 附可选 `yaml_diagnostics`。
  - **写路径防护（数据不摧毁）**：降级态写命令一律拒绝写回（新错误码 `PROJECT_YAML_DEGRADED_WRITE_REFUSED`），根除「坏 yaml 上 `module add` 把整个 `logos-project.yaml` 清空」的数据摧毁隐患；任何降级/错误分支执行前后文件字节不变。

### Added

- **存量项目逆向建种子基线（S33，brownfield-adopter 系列）** — `openlogos adopt` 接入存量项目后由 AI driver 逆向扫描建立现状基线；`openlogos baseline-seed` 作为 CLI 唯一写入入口（两阶段 staging + commit journal 崩溃一致性 + 模块级事务锁）；provenance 权威载体为文档内具名章节，覆盖率按 tombstone 分母法纯计数。
- **status / next 机器契约自描述（contract-self-description）** — JSON 响应新增 `contract.version` 版本握手、`step_meta`、结构化 facts，供 RunLogos 等机器消费方稳定解析。
- **GUI 项目提案阶段前置 UI/UX 原型（proposal-ui-ux-first）** — GUI 产品项目在 plan 门前由 change-writer 调用 ui-ux-pro-max 产出页面原型，批准提案时连界面一起确认；`module set-product-type` / `module add [product-type]` 维护模块级 `product_type`（含 `service` 枚举）。
- **`openlogos change-lint` 计划产物左移硬检查（S35，change-lint-shift-left）** — 提案/tasks/delta 的七项结构与证据机器硬门（L1–L7），exit 0 才可交付；change-writer / slice-planner 的交付自检升格为机器门。
- **feature 功能分组系列收尾** — `feature-backfill` 纳入逆向候选（brownfield）、回填去重已登记场景、provenance 扫描 alias-aware canonical 重算、baseline-seed legacy 缺省语义三入口统一。

### Changed

- **逆向基线确认与覆盖率简化（drop-baseline-confirmation / drop-coverage-human-verified / plain-baseline-guidance）** — 删除逆向基线人工确认概念，覆盖率退化为纯逆向候选计数（`human_verified` / `coverage` 字段删除）；`status` / `next` 人读引导语不再展示覆盖率行与 `tombstone` 等内部记账概念（JSON 机器字段不变）。
- **F01 场景文档一致性深化（deepen-f01-scenarios）** — 项目初始化与接入相关场景文档口径统一。

## [0.13.11] - 2026-07-20

### Added

- **feature 功能分组层（S34，add-feature-model）** — 在 `module` 与 `scenario` 之间引入**可选的 `feature`（功能）分组维度**：归属单一 module、聚合若干 scenario、可选链接 feature-specs 文档。范式比照 scenario——`feature_counter` / `features[]` / `scenario.feature` 由 AI 维护，CLI 只读消费。
  - 新增 `openlogos feature list [--module <id>] [--format json]`（只读分组视图，含"未分组"桶；未注册 module 报 `MODULE_NOT_FOUND`）。
  - 新增 `openlogos feature-backfill [--module <id>] [--format json]`（复刻 `openlogos index` 范式生成 AI 回填 prompt，不改 yaml、幂等）。
  - `status` / `next` 在 module 下按 feature 分组呈现（text + JSON），并采**条件契约版本**：响应含 `features` 时 `contract.version=1.1.0`，否则保持 `1.0.0`（纯 pre-feature 项目逐字节零漂移）。两份 JSON Schema 升级为向后兼容 superset（`version` enum `["1.0.0","1.1.0"]` + 根级 allOf 约束）。

## [0.13.10] - 2026-07-19

### Added

- **`product_type` 枚举新增 `service`（纯后端服务）** — 常驻 worker / daemon、定时循环任务、消息队列消费者等无对外 HTTP/RPC 接口的后端服务现在有了准确的产品类型；与 `api`（对外暴露 HTTP/RPC 接口）以「有无对外接口」划界。`service` 归非 GUI 集合、追加在枚举末尾（固定顺序契约：既有 7 值前缀不变），`module set-product-type` / `module add` / 缺字段诊断 `next_action.enum`（扩为 8 值）与随包 spec / Skill 同步更新。

## [0.13.6] - 2026-07-07

### Fixed

- **纯代码提案 no-delta spec-complete 闭环** — `openlogos merge` 对无规格 delta 的代码提案执行 no-op merge 并写入带审计内容的 `SPEC_MERGED`，让纯代码修复也具备可追踪的规格阶段完成状态。
- **切片规划前测试 ID 门禁** — `openlogos next/status` 在缺 `SPEC_MERGED` 或缺真实 UT/ST/SMOKE ID 时返回 `spec-complete-required` / `test-id-required` 诊断，阻止未满足前置条件的提案误派到 `slice-planner`。
- **随包规范、Skill、官网与 smoke 覆盖同步** — 更新 flow/tasks/change/CLI JSON 等规格、change-writer 与 slice-planner Skill、官网中英文文档，并新增 no-delta spec-complete / 缺测试 ID 的发布后 smoke 覆盖。

## [0.13.5] - 2026-07-05

### Fixed

- **verify / smoke 跳过用例统计口径修复** — `status:"skip"` 现在计入有效通过数，`pass_rate_pct` 按 `(passed + skipped) / executed` 计算；合法环境性 skip 继续展示在 `skipped_cases` / 报告中，但不再单独阻塞 verify 或 smoke Gate。
- **verify AC trace 接受合法 skip** — AC 追溯中关联用例为 `pass` 或 `skip` 时均视为该自动化验收条件有效通过，避免本机不可运行的 smoke/verify 用例把成功率误判为失败。

## [0.13.4] - 2026-07-05

### Fixed

- **恢复 Codex `$openlogos` 插件发现闭环** — `openlogos init/sync` 现在会把 OpenLogos 官方 Codex 插件同步到 Codex 默认个人 marketplace（`~/plugins/openlogos` + `~/.agents/plugins/marketplace.json`），并刷新 `openlogos@personal`，解决仅写项目内 `.agents/plugins/marketplace.json` 时新会话无法发现 `$openlogos` skills 的问题。
- **清理历史污染残留** — 同步个人 OpenLogos 插件时先重建 `~/plugins/openlogos`，确保旧版误吸收的项目 `.agents/skills/*` 不会残留在 OpenLogos 命名空间；项目专属插件继续保留在自己的 `<plugin>:<skill>` 命名空间。

## [0.13.3] - 2026-07-05

### Fixed

- **彻底隔离 Codex OpenLogos 插件命名空间** — `openlogos init/sync/launch` 现在会清理旧版根 `.codex-plugin` 中 `name: "openlogos"` 的 OpenLogos 插件资产，并移除 `.codex/config.toml` 中指向 `.codex-plugin/hooks/session-start.sh` 的旧 SessionStart hook，避免 Codex 把项目 `.agents/skills/*` 误归属到 `$openlogos`。非 OpenLogos 的历史根 `.codex-plugin` 会继续保留。

## [0.13.2] - 2026-07-04

### Fixed

- **Codex / Claude Skill 命名空间边界** — `openlogos init/sync/launch` 现在将 OpenLogos 官方 Codex 技能写入 `.agents/plugins/openlogos` 命名空间，并保留项目插件、历史 `.codex-plugin` 与 `.agents/skills` 项目技能；Claude Code 项目技能继续保留在 `.claude/skills`，不会进入 OpenLogos 官方插件。
- **AI 指令与文档同步** — `AGENTS.md` / `CLAUDE.md` Active Skills 分组区分 OpenLogos 方法论技能与项目专属技能，官网中英文文档、插件模板和 smoke 覆盖同步说明命名空间边界。

## [0.13.1] - 2026-07-04

### Fixed

- **verify 结果账本一致性硬门** — `openlogos verify` 现在会拒绝非法 JSONL 结果、非法 `status`、未定义或 manual 用例 ID、统计不变量不成立等不自洽账本；JSON 输出新增 `consistency` 诊断，Gate 失败时返回 `result_ledger_inconsistent`，避免全自动消费方误信不可信的 PASS。
- **保留合法 last-write-wins 兼容性** — 同一测试 ID 的重复结果仍按最后一次结果生效，但最终结果集合必须全部可追溯到已定义自动化用例。

## [0.13.0] - 2026-07-04

### Added

- **官网 / 文档 / README 全面对齐 flow 能力** — 新增首页全自动流程板块、《可编排研发流程》deep-dive 与 concepts 术语页；新增 CLI 文档 flow show / watch / deploy-done 与 next --auto 章节；新增 flow-spec / slice-planner 规格并更新 cli-json-output / change-management / tasks-spec；补齐 README（中英）flow 小节与英文发布摘要。

### Changed

- **flow 能力首次对外发布** — 累积自 0.11.3–0.12.9 的 flow 引擎、next --auto 全自动无人值守、slice 切片循环、loop-exhausted 硬红线随本版本正式发布到 npm 与 GitHub Release。

## [0.12.9] - 2026-07-03

### Added

- **暴露 `code_required` 契约字段** — 把已在 flow 派生中使用的内部谓词 `code_required` 提升为 `openlogos status/next/watch --format json` 的显式契约字段（`modules[].active_change.code_required`），作为「当前提案是否需要代码实现」的单一事实源，供 RunLogos 等外部消费方直接读取，替代自行用关键词正则重判（expose-code-required-field）。

## [0.12.5] - 2026-07-02

### Fixed

- **切片规划前守卫自动放行** — merge 后进入 slice 段时，`openlogos next --auto` 在 `[code]` 切片尚未由 slice-planner 写定前不再自动放行 `slice-exit` 门，避免对尚未成形的切片过早跳过（fix-post-merge-slice-planner-auto-skip）。

## [0.12.4] - 2026-07-01

### Added

- **`next_node` 在 slice-exit 前沿输出 `gate_id`** — `openlogos next` 的 `next_node` 编排提示在切片出口前沿补充 `gate_id`，便于 driver 精确识别当前门（fix-next-node-slice-exit-frontier）。

### Fixed

- **修复无 delta 纯代码提案的节点路由** — `tasks.md` 至少保留一个 `## [tag]` section 标题，避免 `parseTaskSections` 返回 `null` 导致派生降级、把纯代码提案误路由到 `write-delta` 节点、无人值守下死锁（fix-nodelta-proposal-routing）。

## [0.12.3] - 2026-07-01

### Added

- **`next --auto` 全自动 / 无人值守模式** — 重定义 `openlogos next --auto` 为 standing run-scoped 授权：一次授权即让提案全链路自动跑到底，自动放行 `skippable:true` 的 human 门；引入两档授权语义（半自动人类确认点 / 全自动无人值守）与 revert/回退 marker 机制（auto-full-unattended）。
- **代码已绿后红线步骤自动执行** — 全自动模式下 `verify` / `smoke` / `archive` 可自动执行（JSON 输出 `auto_execute:true`），`git push` 由 PreToolUse guard 安全白名单放行；每次自动放行向提案目录 `GATE_AUTO_PASSED` 追加 append-only 审计行（auto-execute-redline-steps）。

### Changed

- **loop-exhausted 硬红线** — 达迭代上限仍未过测试的未收敛代码升级为 `loop-exhausted` 退出门（默认 `skippable:false`）；任何模式（含 `--auto`）都绝不自动放行未通过测试的代码。

## [0.12.0] - 2026-06-30

### Added

- **切片规划独立成段（slice-planner）** — 把 `[code]` 切片从 plan 段剥离为 merge 之后、implement 之前的独立 slice 子流程：新增 `plan-slices` 节点与 `slice-planner` skill（六维打分 + 删后续证伪门，对已合并规格 + 真实测试 ID 划分切片），新增 `ready-to-implement` 驻留态；`write-tasks` 不再产 `[code]`（split-slice-planner-stage）。

## [0.11.3] - 2026-06-28

### Added

- **flow 可编排研发流程引擎** — 把研发全流程建模为 subflow→node→gate→loop 的声明式状态机作为唯一事实源，`status/next/watch` 从内置 flow 模板被动派生当前前沿；新增 `openlogos flow show`（`--resolved` 应用 overlay、`--lifecycle initial|launched`）与内置 `initial` / `launched` 两套模板（flow-engine-foundation，S22/S09）。
- **`openlogos watch` 实时状态 + `next --auto` 跳门** — 新增只读流式 `watch` 命令输出实时派生的 dev-flow 状态，`next` 引入 `--auto` 跳过 `skippable` 门（flow-watch-auto，S23/S24）。
- **overlay 驱动派生** — 项目 `logos/flow/*.yaml` 可 `extends: builtin:*` 只写差异（skip 节点 / set-loop / cmd 谓词），status/next/watch 应用 overlay 后派生（flow-overlay-derive，S25）。
- **cmd 谓词 + loop 真迭代 + fan-out + `next_node` 编排提示** — cmd 谓词与循环真迭代派生（S26/S27）、`next` 暴露 `next_node` 编排提示（S28）、fan-out 阈值整组收敛与 cmd 门放开到 launched verify/deploy/smoke（S29/S30）。
- **变更流程重构为 plan/spec/merge + 切片循环** — 把原 propose 单段拆为 plan（方案）/ spec（规格·delta）/ merge（合并）三段，并在 implement 段引入代码切片循环（change-flow-redesign）。
- **`[code]` 切片子任务勾选** — 支持 `[code]` 切片的子任务 checkbox（code-slice-subtask-checkboxes）。

### Fixed

- **保留用户指令文件** — 修复 instruction 文件合并时丢失用户内容的问题（fix-instruction-file-merge）。
- **Codex guard 上下文按提案步骤 scope** — 按当前提案步骤限定 guard 注入上下文（codex-guard-scope-context）。
- **修复自动 plan 门进度显示**（fix-auto-plan-gate-progress）。
- **强制 smoke runner 覆盖预检**（enforce-smoke-runner-coverage）。

## [0.10.10] - 2026-06-15

### Fixed

- **修复 Mermaid Skill 规则未随 CLI 包发布的问题** — 将 Mermaid flowchart/graph 节点标签安全规则与 sequenceDiagram 单行安全规则同步到根 `skills/` 发布源、英文 Skill 源和 Claude 插件模板，确保 `openlogos init/sync` 生成的 Skill 资产包含 `ID["标签文本"]`、`subgraph "名称"`、复杂内容下沉到步骤说明等约束。
- **同步官网 Skill 文档与 tag 发版链路** — 通过 tag 驱动的 GitHub Actions 发布 CLI/npm 包，并串联官网 Skill 文档构建与 Cloudflare Pages 部署，避免仅手工部署官网导致发布包内核心 Skill 滞后。

## [0.10.9] - 2026-06-12

### Added

- **新增 `openlogos deploy-done` 受控落标命令** — 部署成功后可通过 CLI 校验 `VERIFY_PASS`、部署决策、`[deploy]` section 和部署报告，并统一勾选部署任务、写入 `DEPLOY_DONE`、清理旧 `SMOKE_PASS/SMOKE_FAIL`，避免部署完成状态依赖 AI 手写 marker。

### Changed

- **更新部署执行 Skill 与规范** — `deployment-executor` 部署成功后改为调用 `openlogos deploy-done`，同时补充 `deploy-done --format json` 输出契约、tasks 状态规范和发布后 smoke 覆盖。

## [0.10.8] - 2026-06-09

### Fixed

- **修复 Codex SessionStart 生命周期注入误判** — Codex hook 现在优先读取 `openlogos status --format json` 的 `data.lifecycle` 和 `data.active_change`，确保 `logos-project.yaml` 中模块已 launched 时注入 `Lifecycle: launched`、`Change Management: ACTIVE` 和 `openlogos change <slug>`，不再因 `logos.config.json.lifecycle` 缺失误导模型跳过变更提案。
- **修复 launched all-done 项目的下一步提示** — `openlogos status/next` 在项目已 launched 且所有阶段完成时，不再输出 `openlogos launch` 初始发布提示，改为引导创建补文档或业务迭代提案。
- **修复发布流水线回归测试依赖构建产物的问题** — Codex SessionStart 回归测试改用测试内 fake `openlogos status --format json` 响应，不再依赖 `cli/dist/index.js`，适配 GitHub Actions 中先测试、后构建的发布顺序。

## [0.10.6] - 2026-06-06

### Fixed

- **修复空提案部署占位符冲突误报** — `openlogos status --format json` 解析 `proposal.md` 的 `## 部署影响` 时，只有字段值精确为 `是` 或 `否` 才视为有效布尔决策；空模板中的 `是 / 否` 不再被误解析为 `true`，新建提案保持 `proposal_step=writing` 且不再输出 `deployment_decision_conflict=true`。

## [0.10.5] - 2026-06-04

### Fixed

- **修复 proposal 模板占位符状态误判** — `openlogos status` 判断 `proposal.md` 是否仍为模板状态时，部署占位符检查限定到 `## 部署影响` section 的结构化字段值；正文其他章节合法引用 ``是 / 否`` 不再导致 `proposal_step` 被误判为 `writing`。新增 S11 回归测试覆盖正文引用和字段值占位符两个方向。

## [0.10.4] - 2026-06-01

### Added

- **PreToolUse guard hook** — 新增 `.claude/openlogos/bin/guard-check` 脚本，在 Claude Code 调用 Edit/Write/Bash 工具前检查 `logos/.openlogos-guard` 是否存在。`launched` 生命周期项目在无活跃变更提案时，工具调用被 exit 2 硬性阻断，将变更管理从"提醒"升级为"强制执行"。支持白名单（`logos/changes/`、`CLAUDE.md`、`AGENTS.md` 等）和 initial lifecycle 豁免。
- **官网文档全面同步** — 补齐 11 个缺失文档页（`adopt`、`smoke` 命令；`deployment-designer`、`deployment-executor`、`ui-ux-pro-max` Skills；`cli-json-output`、`codex-plugin`、`directory-convention`、`module-naming-convention`、`sql-comment-convention`、`tasks-spec` 规格）；修正版本号、命令数（12→14）、Skill 数（13→16）、Phase 体系（11→13 阶段）、lifecycle 术语（`active`→`launched`）；补全侧边栏导航。

## [0.10.3] - 2026-05-28

### Fixed

- **修复 tag 发布链路的网站构建 Node 版本不兼容** — `publish.yml` 在网站构建阶段切换到 Node `22.12.0`，满足 Astro 6 的最低版本要求，避免发布后半段失败。

## [0.10.2] - 2026-05-28

### Fixed

- **修复发布流水线中的沙箱测试跨平台问题** — `ST-JSON-27` 改为显式使用测试工作区内可写 `sandbox_root`，避免在 Linux runner 上因 `/private/tmp` 权限差异误报失败。

## [0.10.1] - 2026-05-28

### Fixed

- **修复 tag 发布 workflow 配置错误** — `publish.yml` 不再在 `if` 条件中直接引用 `secrets`，改为显式凭据检查步骤，避免出现 “workflow file issue / jobs 为空” 导致 npm 发布链路中断。

## [0.10.0] - 2026-05-28

### Added

- **verify / smoke 沙箱执行标准化** — `openlogos verify` 与 `openlogos smoke` 统一支持 `sandbox_mode`、`sandbox_root` 和 `sandbox_deny_workspace_write`，并在 JSON 输出中暴露 `sandbox` 诊断。
- **CLI 沙箱执行器** — 预跑命令与 smoke 命令可按配置进入隔离执行，`auto` 模式可降级，`always` 模式强制隔离。
- **官网沙箱说明同步** — `openlogos.ai` 的 `verify` 文档补充 `--format json` 与沙箱配置说明，便于用户理解门禁输出。

### Fixed

- **防止测试命令误写工作区** — sandbox 执行链路会回收结果文件并限制工作区写入，降低 verify / smoke 误改仓库的风险。

## [0.9.31] - 2026-05-27

### Changed

- **adopt 接入模式语义收敛** — `openlogos adopt` 现在统一写入 `bootstrap: adopted`，并明确接入语义为“完整初始化基础设施，仅跳过 Initial 文档门禁”。
- **bootstrap 历史值兼容归一** — 读取 `logos-project.yaml` 时会将历史 `bootstrap: skipped` 兼容映射为 adopted 接入模式，新写入不再产生 `skipped`。
- **next/status/launch/detect 联动更新** — `next` 补文档建议、`status` 的 Initial 阶段展示、`launch` 门禁豁免与 `detect --format json` 输出均按 adopted 语义生效，并兼容历史 skipped 项目。

### Fixed

- **OpenLogos reporter 覆盖缺口修复** — 补齐 bootstrap 相关测试 ID 映射，`openlogos verify` 覆盖率恢复为 `100% (121/121)`。

## [0.9.30] - 2026-05-27

### Added

- **verify 预执行模型** — `openlogos verify` 现在支持单阶段 `verify.pre_run_command` 兼容路径，以及 `verify.regression_command` + `verify.incremental_command` 两阶段预跑；阶段结果按 `last-write-wins` 合并，避免局部测试 JSONL 覆盖导致验收误判。
- **verify JSON 预跑状态** — `openlogos verify --format json` 新增 `data.pre_run`，输出预跑模式、命令状态、结果路径、诊断和修复建议，方便 RunLogos 等客户端直接展示。
- **init / adopt / sync 自动补齐 verify 预跑配置** — 常见 Node/Vitest、Jest、pytest、Go、Cargo 项目会自动写入全量测试命令；无法推断时输出明确 TODO 诊断。

### Fixed

- **覆盖不足诊断更明确** — 当项目未配置预跑命令且 JSONL 覆盖不完整时，CLI 会提示可能只运行了局部测试，并建议配置 `verify.pre_run_command` 或两阶段命令。

## [0.9.29] - 2026-05-25

### Added

- **内置 `ui-ux-pro-max` Skill（vendor 自上游）** — Phase 2 处理 GUI 类产品（Web / Mobile / Desktop，含 Electron / Tauri / SwiftUI / Jetpack Compose / Qt 等）设计时，`product-designer` 自动调用 `ui-ux-pro-max` 拿到风格 / 配色 / 字体 / 组件库 / 反模式推荐（67 风格 / 96 调色板 / 57 字体配对 / 25 图表 / 13 技术栈）。上游来自 [ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)（MIT），约 668 KB。
- **`product-designer` 扩展桌面应用支持** — 产品类型表新增「桌面应用」行；Step 2「信息架构」补充窗口/菜单/IPC/文件系统维度；Step 5 拆分为 Step 5a（GUI 类产品调用 ui-ux-pro-max）+ Step 5b（按产品类型生成原型）。
- **`openlogos init` 末尾非阻塞 Python 3 检测** — 若未检测到 `python3`，输出黄色友好提示与多 OS 安装命令；不阻塞主流程。
- **`deploySkills` 支持多文件 skill** — `ui-ux-pro-max` 的 `data/` + `scripts/` 在所有 aiTool（claude-code / codex / cursor / opencode）下都会被完整拷贝到 `logos/skills/ui-ux-pro-max/`，确保 SKILL.md 中写死的 `python3 logos/skills/ui-ux-pro-max/scripts/...` 路径始终可用。

## [0.9.28] - 2026-05-25

### Fixed

- **修复 CLI JSON 在局部损坏 `logos-project.yaml` 时回退 `initial` 的问题** — `detect/status --format json` 现在会从 YAML AST 恢复 `modules[]`，继续输出 launched 生命周期与 `yaml_diagnostics`。

## [0.9.27] - 2026-05-24

### Changed

- **发布版本提升到 0.9.27** — 本次发版包含 `deploy-progress-summary-panel` 的 CLI 适配、部署进度摘要字段和冲突态门禁加固。

## [0.9.26] - 2026-05-24

### Changed

- **发布版本提升到 0.9.26** — 本次发版包含 `proposal-deploy-consistency-hardening` 的 CLI 适配与提案级部署门禁加固。

## [0.9.24] - 2026-05-21

### Added

- **新增部署 Phase 与部署状态流转** — Initial 阶段新增 `Phase 3-3 · 部署方案`，提案流程支持部署影响判断、部署 delta、`[deploy]` 任务、`ready-to-deploy` / `deploy-done` 状态，以及 verify 通过后的部署任务展示。
- **新增 `openlogos smoke` 冒烟测试命令** — 支持部署后运行冒烟测试、生成 smoke 报告，并写入 `SMOKE_PASS` / `SMOKE_FAIL` 标记；`status` / `next` / `launch` 同步感知 `ready-to-smoke`、`smoke-passed` 和 `smoke-failed` 状态。
- **新增部署设计与执行 Skill** — 增加 `deployment-designer` 和 `deployment-executor`，明确部署方案、回滚策略、部署后检查、冒烟测试方案，以及部署必须经过人类确认的执行边界。

### Changed

- **launch 前门禁加强** — `openlogos launch` 在进入迭代前检查 verify / deploy / smoke 状态；不需要部署的模块可通过 `deployment_required: false` 或 `skip_phases: [deployment]` 跳过部署与 smoke 门禁。
- **方法论文档与 Skill 同步更新** — workflow、change-management、tasks、directory、agents、CLI JSON 输出等规范均补充部署 Phase、smoke 流程和人类确认点说明。

## [0.9.21] - 2026-05-16

### Fixed

- **`openlogos sync` 多工具技能同步一致性** — 当 `aiTool` 为数组或 `all` 时，`sync` 与 `launch` 现在会同步部署所有可部署工具的 Skills、插件资产与对应指令文件，`AGENTS.md` / `CLAUDE.md` 也按多工具语义生成，避免文件已部署但指令文件只覆盖单一工具的错配。

### Changed

- **官网与 CLI 文档同步更新** — 修正 `openlogos init` 的 AI 工具选择说明、CLI 命令总数、版本示例，以及 `sync` / `launch` 的多工具行为描述，确保对外文档与当前实现一致。

## [0.9.20] - 2026-05-13

### Changed

- **纯代码提案跳过 merge 阶段** — 新格式 tasks.md（含 `## [tag]` section）中，无 `[delta]` section 的提案不再经过 `ready-to-merge` / `merge-generated`，直接按 `[code]` section 勾选状态进入 `coding` 或 `ready-to-verify`。旧格式向后兼容。

## [0.9.19] - 2026-05-13

### Fixed

- **修复 `openlogos merge` 幂等性问题** — 提案已存在 `SPEC_MERGED` 标记时，重复执行 `openlogos merge` 现在会提示"规格已合并，无需重复操作"并直接退出，不再覆盖 `MERGE_PROMPT.md`。

## [0.9.18] - 2026-05-13

### Changed

- **提案全生命周期精确追踪** — 状态机扩展为完整八段式：`writing` → `delta-writing` → `ready-to-merge` → `merge-generated` → `coding` → `ready-to-verify` → `verify-passed` / `verify-failed`
- **`[code]` section 驱动 coding → ready-to-verify 转换** — `SPEC_MERGED` 存在时，`[code]` section 全部勾选（或无 `[code]` section）→ `ready-to-verify`；否则保持 `coding`
- **verify 写入提案标记文件** — `openlogos verify` 执行后自动读取 `.openlogos-guard`，通过写 `VERIFY_PASS`，失败写 `VERIFY_FAIL`，状态机据此精确感知验收结果
- **新增三个状态的 next 提示** — `ready-to-verify` 提示运行 verify，`verify-passed` 提示归档，`verify-failed` 提示修复后重新 verify

## [0.9.17] - 2026-05-13

### Changed

- **tasks.md 结构化 section 格式** — 引入 `## [delta]` 和 `## [code]` section 标记，将 delta 任务与代码任务严格分离。`detectProposalStep()` 改为按 `[delta]` section 的勾选状态判断是否进入 `ready-to-merge`，不再依赖整个 tasks.md 的全局勾选
- **纯代码提案不再卡住** — 无 `[delta]` section 的提案直接进入 `ready-to-merge`，无需手动运行 `openlogos merge` 跳出
- **向后兼容** — 无 section 标记的旧格式 tasks.md 降级为原有全局勾选判断，已有提案不受影响
- **新增 `spec/tasks-spec.md`** — 完整的 tasks.md 结构化格式规范文档
- **tasks.md 模板更新** — CLI 生成的初始模板改为结构化格式

## [0.9.16] - 2026-05-13

### Changed

- **提案状态机扩展为五段式**：`writing` → `delta-writing` → `ready-to-merge` → `merge-generated` → `coding`，每个阶段语义明确，消除 `implementing`/`in-progress` 的歧义
- **`openlogos merge` 递归扫描 delta**：支持 `deltas/prd/1-product-requirements/`、`deltas/prd/3-technical-plan/` 等嵌套子目录，嵌套路径正确映射到对应主文档目录；新增 `deltas/test/` 映射
- **两段式 merge 标记**：`openlogos merge` 生成 `MERGE_PROMPT.md` 后写入 `MERGE_PROMPT_GENERATED`（表示"指令已生成"）；AI 执行完规格合并后写入 `SPEC_MERGED`（表示"规格已合并，可开始编码"）
- **`next`/`status` 提示文案对齐状态机**：每个 proposal step 的下一步提示唯一且明确，`delta-writing` 阶段提示产出 delta，`merge-generated` 阶段提示执行 MERGE_PROMPT.md
- **`isTasksTemplateFilled` 改为精确行匹配**：避免用户任务描述中包含占位符关键词时误判为未填写

### Fixed

- 有 delta 时 merge 后状态卡在 `ready-to-merge` 的问题（根因：状态机缺少 `merge-generated` 中间态）

## [0.9.15] - 2026-05-13

### Fixed

- **修复有 delta 时 merge 后状态无法推进的问题** — `openlogos merge` 在有 delta 时，生成 `MERGE_PROMPT.md` 后同时写入 `MERGED` 标记文件，使 `detectProposalStep()` 能正确识别已合并状态并返回 `'coding'`，流程不再卡在"合并规格"步骤。

## [0.9.14] - 2026-05-10

### Changed

- **change-writer Skill 补充 prd/ 子目录的 delta 映射说明** — tasks.md 模板中各文档类任务标注精确的 delta 子目录（`deltas/prd/1-product-requirements/`、`deltas/prd/2-product-design/1-feature-specs/`、`deltas/prd/3-technical-plan/1-architecture/` 等）；Step 6 目录映射表新增 prd/ 子目录展开说明，消除 AI 将架构文档等放错目录的歧义。

## [0.9.13] - 2026-05-09

### Fixed

- **修复无 delta 时 merge 后状态无法推进的问题** — `openlogos merge` 在无 delta 时现在会写入 `MERGED` 标记文件；`detectProposalStep()` 检测到该文件后返回新增的 `'coding'` 状态，使流程正确推进到"实现代码"步骤，不再卡在 merge 阶段。

## [0.9.12] - 2026-05-09

### Changed

- **change-writer Skill 新增 Step 6: 产出 Delta 文件** — 明确 delta 文件的目录映射（`deltas/prd/`、`deltas/api/`、`deltas/database/`、`deltas/scenario/`）、文件命名规范（与目标主文档同名）、文件格式（ADDED/MODIFIED/REMOVED 标记）及行为约束（禁止直接修改主文档）。同步更新 tasks.md 模板，文档类任务标注产出 delta 文件的目标子目录。

## [0.9.11] - 2026-05-09

### Changed

- **变更管理规则改为自动判断** — `createAgentsMd` 和 `generatePolicyMdc` 生成的初始开发期文案，从模糊的"按 Phase 推进即可"改为明确的判断依据：检查 `logos-project.yaml` 中是否存在 `lifecycle: launched` 的模块，存在则必须提案，否则不需要。AI 可自主判断，无需依赖人工提示。

## [0.9.10] - 2026-05-09

### Changed

- **`openlogos merge` delta 为空时不再报错** — `deltas/` 目录为空时，命令直接输出 `✓ nothing to merge` 并正常退出（exit 0），不再以错误退出。空 delta 是合法状态，语义等同于 HTTP 204。

## [0.9.9] - 2026-05-09

### Changed

- **`openlogos archive` 归档目录名加时间戳前缀** — 归档后的目录名格式从 `<slug>` 改为 `YYYYMMDD-HHmm-<slug>`（如 `20260509-1430-fix-login-bug`），方便在归档数量多时按时间快速定位历史提案。

## [0.9.8] - 2026-05-08

### Fixed

- **加强 reporter 强制前置约束，防止测试代码遗漏 reporter** — `code-implementor` Skill Step 4 新增"Reporter 嵌入（强制前置）"小节，明确要求在写任何测试用例代码之前先创建共享 reporter 工具文件（`test/helpers/reporter.ts`），所有测试文件统一 import；Step 5 自检拆分为三条独立 reporter 检查项。`spec/test-results.md` 补充"推荐：共享 reporter 文件模式"说明。`CLAUDE.md` Step 4 提示词后新增 ⚠️ 警告块，将 reporter 提升为强制前置交付物。

## [0.9.7] - 2026-05-08

### Fixed

- **多模块项目 phase 状态判断错误** — `openlogos status --module <新模块>` 对刚创建的模块不再错误返回 `current_phase: null, suggestion: "所有阶段已完成"`。
  - 根因 1：非 scenario 类 phase（需求、设计、架构、API、数据库等）的 `done` 判断是"目录里有任何文件就算 done"，没有模块感知——新模块因为目录里存在其他模块的文件而被误判为全部完成。修复：多模块项目中改用 `<moduleId>-` 前缀过滤文件，单模块项目保持原逻辑（向后兼容）。
  - 根因 2：`logos-project.yaml` 的 `scenarios` 列表没有模块归属字段，所有模块共用同一份 scenario 列表。修复：`scenarios` 新增可选 `module` 字段（缺省 `core`），`status` 按模块过滤 scenarios 后再计算 phase 进度。
- **`openlogos sync` 自动补全 `scenarios[].module` 字段** — 对 `logos-project.yaml` 中没有 `module` 字段的 `scenarios` 条目，`sync` 命令根据文件系统中 `<moduleId>-SXX-*.md` 的存在情况自动推断归属模块，无法推断时默认填 `core`。幂等操作，已有 `module` 字段的条目不覆盖。

## [0.9.6] - 2026-05-08

### Added

- **Claude Code 插件自动部署** — `openlogos init` 和 `openlogos sync` 在选择 `claude-code` 或 `all` 时，自动将插件资产部署到用户项目的 `.claude/` 目录：
  - `plugin/commands/*.md` → `.claude/commands/openlogos/`（10 个斜杠命令）
  - `plugin/agents/*.md` → `.claude/agents/`（change-reviewer sub-agent）
  - `plugin/bin/openlogos-phase` → `.claude/openlogos/bin/openlogos-phase`（SessionStart hook 脚本）
  - `.claude/settings.json` 写入 SessionStart hook（幂等，不覆盖已有配置）
  - 幂等保护：`.claude/commands/openlogos/` 已有文件时跳过，不覆盖用户自定义
  - `claude-plugin-template/` 随 npm 包一起发布

### Fixed

- **`module add` 不再要求活跃变更提案** — `openlogos module add` 原本错误地要求 guard 文件存在才能执行，现已移除该限制。模块管理是项目结构层面的操作，维度高于变更提案，可随时自由执行。
- **`module rename/remove` 改为警告而非阻塞** — 有活跃变更提案时，`rename` 和 `remove` 打印警告提示用户注意 delta 文件可能受影响，但不阻止操作继续执行。

## [0.9.5] - 2026-04-30

### Added

- **`[manual]` 测试用例标记机制** — 在 `test-cases.md` 中对无法自动化执行的用例（如需要真实 TTY/PTY 渲染、跨窗口操作、人工视觉验证的 ST 用例）追加 `[manual]` 标记。`openlogos verify` 跳过这类用例，不计入 `defined_count` 和覆盖率分母，不出现在 `uncovered_cases`，单独以 `manual_count` 字段展示。

### Changed

- **AC trace 支持 `MANUAL_PENDING` 状态** — 若某个验收条件（AC）关联的用例全部为 `[manual]`，标记为 `🔵 MANUAL`（人工待验），不触发 Gate 3.5 失败。混合自动化和 `[manual]` 的 AC，Gate 判定仅取决于自动化部分。
- **`verify --format json` 新增 `manual_count` 字段** — `summary` 对象新增 `manual_count`，外部消费 CLI 输出时可感知人工用例数量。
- **`test-writer` Skill 新增 `[manual]` 判断规则** — Step 3 明确列出需要加 `[manual]` 标记的场景类型（TTY/PTY、跨窗口、视觉验证、外部硬件），并在输出模板中补充示例。
- **`tasks.md` 模板移除 verify 类条目**（`i18n.ts` tasksTemplate）— 与 `spec/change-management.md` 和 `skills/change-writer/SKILL.md` 保持一致。

## [0.9.4] - 2026-04-30

### Fixed

- **回滚 `merge.ts` 中错误添加的 `spec/skills` delta 分类** — `DELTA_TO_RESOURCE` 映射表移除了 0.9.3 中错误引入的 `spec → logos/spec` 和 `skills → logos/skills` 映射。`spec/` 和 `skills/` 是 OpenLogos 自身源码，直接修改即可，不应走 delta/merge 流程，该映射在用户项目中无意义。

## [0.9.3] - 2026-04-30

### Fixed

- **`openlogos merge` 支持 `spec/` 和 `skills/` delta 分类** — `DELTA_TO_RESOURCE` 映射表新增 `spec → logos/spec` 和 `skills → logos/skills`，修复 delta 文件放在这两个分类下时 merge 报"没有 delta 文件"的问题。

### Changed

- **`tasks.md` 模板移除 verify 类条目** — `logos/spec/change-management.md` 和 `logos/skills/change-writer/SKILL.md` 的 tasks.md 示例模板删除"部署到测试环境"和"运行编排验收"条目，并明确标注 `openlogos verify` 是独立 CLI 操作节点，不应写入 tasks.md 作为可勾选任务。

## [0.9.2] - 2026-04-29

### Added

- **`skip_phases` 模块配置** — `logos-project.yaml` 的 `modules[]` 新增可选字段 `skip_phases`，允许值为 `api`、`database`、`scenario`。由 `architecture-designer` Skill 在技术选型后填写，无需用户手动配置。适用于无 HTTP API 的桌面应用、CLI 工具等项目类型。

### Changed

- **phase 检测逻辑升级** — CLI（`status`、`next`）和 plugin 脚本均支持 `skip_phases`：显式声明的阶段直接跳过，同时保留向后看兜底逻辑（后续阶段已有文件时自动跳过空目录），向后兼容旧项目。
- **多模块隔离** — 全局 phase 跳过采用交集语义：只有所有 initial 模块都声明跳过某阶段，才在全局层面跳过，避免一个模块的 `skip_phases` 影响其他模块。
- **`architecture-designer` Skill 更新** — Step 6 新增填写 `skip_phases` 的判断规则和示例，AI 在技术选型后自动推断并写入。
- **`spec/logos-project.md` 更新** — 补充 `skip_phases` 字段说明、允许值表格和完整示例。

## [0.9.1] - 2026-04-29

### Fixed

- **plugin/bin/openlogos-phase lifecycle 读取错误** — 修复脚本仍从已废弃的 `logos.config.json` 读取 `lifecycle` 字段的问题，改为从 `logos-project.yaml` 的 `modules[].lifecycle` 推导（任意模块标记为 `launched` 则项目为 `launched`），与 CLI 行为保持一致。
- **plugin/bin/openlogos-phase 在 `set -euo pipefail` 下提前退出** — 修复 `check_scenarios_complete` 返回非零退出码时脚本被 `set -e` 终止的问题，所有调用处加 `|| true` 保护。
- **plugin/bin/openlogos-phase change management 文案过时** — guard 检测条件从 `active` 更新为 `launched`，change management 提示语同步为新的 10 步流程（含 verify、git commit/push 节点）。

### Changed

- **AGENTS.md / CLAUDE.md 重新生成** — 通过 `openlogos sync` 重新部署，确保两个文件内容与当前配置一致。

## [0.9.0] - 2026-04-29

### Added

- **变更流程新增 verify 验收节点** — 在 `merge`（规格落地）和 `archive`（归档）之间强制插入 `openlogos verify` 验收步骤，确保代码通过测试后才能归档，形成完整的质量闭环。

- **变更流程新增 git commit/push 节点** — 在三个关键节点（merge 完成、代码实现完成、archive 完成）由 AI 自动提交 commit，`git push` 作为独立人类确认点放在 archive 之后，commit message 规范统一为 `docs/feat/fix/chore({slug}): ...`。

- **确立 merge → 代码实现 → verify → archive 的正确顺序** — 规格先合并进主文档，代码按最新规格实现，verify 验收代码，通过后归档，符合"规格驱动代码"核心理念。

### Changed

- **AI 任务执行规范** — `change-writer` Skill 新增强制要求：每完成 `tasks.md` 中的一项任务后，AI 必须立即将该项从 `[ ]` 更新为 `[x]`，确保任务进度实时可追踪。

- **`merge-executor` Skill 输出更新** — 合并完成后自动执行 `git add -A && git commit`（使用 `-A` 覆盖所有规格文件），并输出包含实现代码、verify、archive 三步的后续指引，替代原来直接提示 archive 的旧文案。

- **全链路文档同步** — `AGENTS.md`、`CLAUDE.md`、`spec/change-management.md`、`spec/workflow.md`、`skills/`、`plugin/commands/`、`plugin-opencode/template/` 及 `cli/src/i18n.ts` 中所有涉及变更流程的描述统一更新为新的 10 步流程，消除旧流程残留。

## [0.8.2] - 2026-04-28

### Fixed

- 修复 `cli/src/commands/status.ts` 中未使用参数导致的发布前 lint 阻塞。

### Changed

- 将 npm 发布版本升级到 `0.8.2`，用于发布当前已通过测试和打包校验的 CLI 版本。

## [0.8.0] - 2026-04-25

### Added

- **Codex 一等集成** — `openlogos init` / `sync` 新增 `codex` 作为一等 AI 工具选项，可自动部署 `.agents/skills/`、`.codex-plugin/` 和 `.codex/config.toml` 所需配置，并在生成的 AGENTS/CLAUDE 指令中输出与 Codex 目录结构一致的 Skill 路径。

- **模块命名规范与模块管理命令** — CLI 与方法论文档全面支持 `<module>-<序号>-<类型>` 命名规则，新增 `openlogos module list/add/rename/remove` 与 `openlogos next`，并为多模块状态展示、场景编号全局唯一、`logos-project.yaml.modules[]` / `scenario_counter.next_id` 等能力提供实现与测试覆盖。

### Changed

- **结构化 JSON 输出升级** — `status --format json` / `next --format json` 补充多模块相关字段与活跃提案推进状态信息，`spec/cli-json-output.md` 同步更新，确保外部消费 CLI 输出时的契约与实现一致。

- **资源与规范命名全面切换到 `core-` 前缀** — `logos/resources/`、Skills、spec 及相关测试夹具统一迁移到模块前缀命名，`sync-resource-index` 也已适配新的场景/测试文件匹配规则。

### Fixed

- **guard 互斥缺失** — `openlogos change` 现在会在已有活动 guard 时拒绝创建新提案，避免覆盖 `logos/.openlogos-guard`。

- **`status` 模块区块标题 i18n 缺失** — 补充 `status.modules` 中英文词条，并增加文本模式回归测试，避免模块标题直接显示未翻译 key。

## [0.7.3] - 2026-04-22

### Fixed

- **`scenario-architect` Skill — mermaid 箭头行单行约束** — 修复 AI 在生成时序图时将较长步骤描述折行写入箭头行（如将 UI 按钮文字另起一行补充），导致 mermaid 引擎解析失败、markdown 渲染出错的问题。在 Skill 规范中新增强制约束：每条 `->>` / `-->>` 箭头的完整内容必须写在同一行；描述过长时应精简措辞而非拆行；补充细节统一放到时序图下方的"步骤说明"列表中。

## [0.7.2] - 2026-04-21

### Added

- **`sync` 命令输出版本号** — `openlogos sync` 执行时在首行显示当前 CLI 版本（如 `Syncing project files... (openlogos v0.7.2)`），方便确认实际运行的版本。

## [0.7.1] - 2026-04-21

### Fixed

- **`--version` 输出硬编码问题** — `VERSION` 常量改为从 `package.json` 动态读取，彻底消除版本号需要手动同步的隐患。

## [0.7.0] - 2026-04-21

### Added

- **`init --ai-tool all`：一次初始化所有 AI 工具** — `openlogos init` 新增第 5 个选项「All（全部工具）」，选择后同时为 `claude-code`、`opencode`、`cursor` 部署 Skills、生成 AGENTS.md + CLAUDE.md（均含 Active Skills 段）并部署 OpenCode 插件。`logos.config.json` 的 `aiTool` 字段写入数组 `["claude-code", "opencode", "cursor"]`。`openlogos sync` 同步兼容数组格式，对每个工具依次执行部署。

- **场景完整性校验（Scenario Completion Guard）** — `openlogos status` 的阶段完成判断全面升级：
  - `logos-project.yaml` 新增 `scenarios` 顶层字段，作为项目场景清单的**单一真相来源**，格式为 `[{ id: "S01", name: "..." }]`。
  - Phase 3-1（场景建模）、Phase 3-2（API 设计）、Phase 3-3a（测试用例）三个阶段，改为基于 `scenarios` 清单的逐场景文件校验（通过 `SXX-` 命名前缀匹配），有场景缺失时显示 `incomplete: missing SXX SXX` 并阻止进入下一阶段。
  - 向后兼容：若 `scenarios` 字段不存在，降级回原有"目录有文件即完成"逻辑。

- **`logos/resources/reference/` 目录** — `openlogos init` 新增创建 `reference` 资源目录，用于存放参考资料。

### Changed

- **`architecture-designer` Skill 收尾步骤强化** — 架构设计完成后，新增强制步骤：梳理核心业务场景列表，引导用户确认后预先写入 `logos-project.yaml` 的 `scenarios` 字段，为后续场景建模阶段提供输入基础。

- **`scenario-architect` Skill 新增 Step 0（强制）** — 建模开始前必须先确认场景清单：若 `logos-project.yaml` 中无 `scenarios` 字段则要求用户补填并写入；若已有则展示清单确认无遗漏。每完成一个场景文件后提示剩余未完成数量。

- **`spec/logos-project.md` 规范更新** — 新增 `scenarios` 字段完整定义，包含字段说明、命名规则约定（各阶段 `SXX-` 前缀规则）和完整示例。

### Plugin (0.3.0)

- `openlogos-phase` 脚本新增 `get_scenario_ids` 和 `check_scenarios_complete` 函数，实现基于 `logos-project.yaml` 的场景级完成校验，替代原有的目录级 `has_files` 判断。

## [0.5.8] - 2026-04-09

### Fixed

- **npm 包展示 README** — `@miniidealab/openlogos` 自 `cli/` 目录发布，此前包根目录缺少 `README.md`，导致 npm 项目页提示 “This package does not have a README”。现已新增 `cli/README.md`（安装说明、常用命令、文档与 CHANGELOG 链接），并列入 `package.json` 的 `files` 字段，确保打入发布 tarball。

### Added

- **示例 money-log（OpenCode 集成演示）** — 在 `examples/money-log/` 纳入轻记账 Electron 小应用，含 `.opencode/plugins/`、`.opencode/commands/` 与完整 `logos/resources/`；与 `examples/flowtask/`（Claude Code 演示）在文档中对位说明，并更新根 `README.md`、`examples/README.md` 与 `docs/opencode.md` 入口。

## [0.5.7] - 2026-04-09

### Added

- **OpenCode Native Plugin MVP (draft)** — Added `plugin-opencode/` as a native OpenCode plugin prototype (single-package strategy):
  - Command bridge for `/openlogos:*` to existing CLI commands (`status`, `change`, `merge`, `archive`, `verify`, etc.)
  - Session lifecycle hook prototype for initial context injection
  - Distributed via `@miniidealab/openlogos` and auto-deployed by `init/sync` (no separate plugin package)
  - Local/npm usage examples (`examples/opencode.json`, `.opencode/plugins/openlogos-local.js`)
  - Unit tests for command parsing and hook dispatch
- **OpenCode plugin spec** — Added `spec/opencode-plugin.md` to document architecture, command contract, hook strategy, error codes, and security boundaries.

### Changed

- **Phase 3 Step 4 交付规则强化（业务与测试闭环）** — `spec/workflow.md` 明确 Step 4 必须同时交付业务代码、UT/ST 测试代码与 OpenLogos reporter；允许大任务分批，但每批必须闭环，且需先声明本批 UT/ST 用例 ID；并新增 Step 5 前置门禁，Step 4 未完成不得进入验收。
- **分批执行 reporter 规范补充** — `spec/test-results.md` 新增“分批闭环执行约定”：强调用例 ID 与 `logos/resources/test/*.md` 对齐、每批完整测试前清空结果文件、重复 ID 以最后一次结果为准。
- **AI 指令模板可复用化** — `spec/agents-md.md`、`cli/src/commands/init.ts`、`AGENTS.md`、`CLAUDE.md` 同步加入 Step 4 分批执行规则与可直接复用提示词，避免 AI 在大任务中只写业务不写测试。
- **测试覆盖补强** — `cli/test/s01-init.test.ts` 增加中英文场景下 Step 4 分批规则生成断言，确保 `createAgentsMd()` 输出包含闭环约束文案。

## [0.5.6] - 2026-04-09

### Fixed

- **OpenCode slash command discovery** — OpenCode 1.x lists `/` commands from `.opencode/commands/*.md`, not from plugin `tui.command.execute`. `init`/`sync` now deploys Markdown command definitions (e.g. `/openlogos-status`, `/openlogos-sync`) that run `openlogos` via OpenCode’s `` !`…` `` shell injection, so the TUI no longer shows "No matching items" for `openlogos`.

## [0.5.4] - 2026-04-08

### Added

- **OpenCode as first-class AI tool** — `openlogos init` now offers OpenCode as a dedicated option (option 3) alongside Cursor and Claude Code, instead of grouping it under "Other". OpenCode deploys Skills to `logos/skills/` and includes Active Skills in `AGENTS.md` (which OpenCode reads on startup).

## [0.5.3] - 2026-04-08

### Added

- **`documents.changes` in logos.config.json** — `openlogos init` now includes a `changes` document module (`./changes`, `**/*.{md,json}`) in the generated config, so RunLogos can discover and display change proposals. `openlogos sync` incrementally backfills this entry for existing projects without overwriting user customizations.

## [0.5.2] - 2026-04-07

### Added

- **Change Guard Mechanism** — New `logos/.openlogos-guard` lock file to enforce change management workflow in `lifecycle: "active"` projects:
  - `openlogos change <slug>` now automatically creates the guard file with `activeChange` and `createdAt`
  - `openlogos archive <slug>` automatically removes the guard file (only if it matches the archived slug)
  - SessionStart Hook (`openlogos-phase`) detects guard state and reports it — shows active change slug or warns that no proposal exists
  - AGENTS.md/CLAUDE.md and Cursor policy `.mdc` upgraded from "Must Follow" to "Enforced" with behavioral constraints: AI must not modify code directly when discovering bugs, must verify guard file before editing, and must wait for user approval

## [0.5.1] - 2026-04-07

### Fixed

- **Deploy spec/ documents to user projects** — `openlogos init` and `sync` now deploy all methodology spec files (7 files including `test-results.md`, `sql-comment-convention.md`, etc.) to `logos/spec/`. Previously, CLAUDE.md and Skills referenced `spec/test-results.md` but the file was never deployed, causing AI to guess incorrect formats (e.g. `"passed"` instead of `"pass"`). All references updated from `spec/` to `logos/spec/`. npm package now includes `spec/` directory.

## [0.5.0] - 2026-04-07

### Added

- **SQLite Structured Comment Convention** — New `-- @comment` / `-- @table-comment` annotation format for SQLite DDL, providing machine-parseable table and column metadata equivalent to PostgreSQL's `COMMENT ON` and MySQL's inline `COMMENT`:
  - `spec/sql-comment-convention.md` — Full specification with parsing algorithm and examples
  - `parseSqlComments()` — New CLI library function (`cli/src/lib/sql-comments.ts`) that extracts `SchemaMetadata` from annotated SQL files
  - `db-designer` Skill updated with SQLite comment rules, dialect quick reference table expanded to 3 columns, and SQLite-specific best practices section
  - 13 new unit tests for the SQL comment parser
- **Test suite expanded** from 125 to 140 cases

## [0.4.3] - 2026-04-07

### Fixed

- **`openlogos init` forced language selection in non-TTY** — In non-interactive mode (e.g. Claude Code), `init` now **exits with an error** if `--locale` is not provided, printing a clear usage hint. This forces the AI to ask the user for language preference before retrying with `--locale <en|zh>`. AI tool is still auto-detected from `CLAUDE_PLUGIN_ROOT`/`CLAUDE_CODE` env vars.

## [0.4.2] - 2026-04-07

### Fixed

- **`openlogos init` non-TTY smart defaults** — Auto-detects locale from `LANG`/`LC_ALL` env var and AI tool from env vars (superseded by 0.4.3 approach).

## [0.4.1] - 2026-04-07

### Fixed

- **`openlogos init` non-TTY default issue** — Added `--locale <en|zh>` and `--ai-tool <cursor|claude-code|other>` CLI flags for explicit selection in non-interactive environments.

## [0.4.0] - 2026-04-07

### Added

- **Claude Code Native Plugin** — Full-featured plugin for Claude Code with one-command installation:
  - **12 AI Skills** with auto-discovery: Claude Code automatically activates the right skill based on project phase and task context
  - **9 Slash Commands**: all CLI commands wrapped as plugin commands (`init`, `sync`, `status`, `verify`, `change`, `merge`, `archive`, `launch`) plus `next` for guided workflow
  - **SessionStart Hook**: automatically detects project phase, locale, and lifecycle on every session start
  - **change-reviewer Agent**: read-only subagent that reviews change proposals for completeness and methodology compliance
- **Plugin Marketplace** — `.claude-plugin/marketplace.json` at repo root enables `miniidealab/openlogos` as a Claude Code marketplace
- **Skill Build Script** — `scripts/build-plugin-skills.sh` builds plugin skills from source with proper Claude Code frontmatter

### Changed

- README updated with Claude Code plugin installation instructions

## [0.3.6] - 2026-04-06

### Improved

- **Claude Code Skill Binding** — `CLAUDE.md` now forms a complete "detect → read → execute" loop for Claude Code users:
  - Phase detection logic binds each phase to its corresponding Skill file path (e.g., `→ read logos/skills/prd-writer/SKILL.md and follow its steps`)
  - Active Skills section adds an auto-load instruction telling Claude Code to read Skill files before generating content
  - Applies equally to `other` AI tool selection
- **Language Policy Unified** — `AGENTS.md` / `CLAUDE.md` now use `⚠️ Highest Priority` wording aligned with `openlogos-policy.mdc`, consistent across all AI tools
- Test suite expanded from 118 to 125 cases

## [0.3.5] - 2026-04-06

### Improved

- **Scenario Granularity Guard** — Three-layer defense against AI defining single CRUD operations as standalone scenarios:
  - `prd-writer` Skill: added "Scenario Granularity Self-Check" with 4 mandatory tests (Single-API, CRUD, Business Value, Step Count) and correct vs anti-pattern examples in Step 3
  - `scenario-architect` Skill: added "Scenario Granularity Pre-Check" in Step 1 — refuses to draw sequence diagrams for overly fine-grained scenarios
  - `product-designer` Skill: added granularity check reminder in Step 1 to catch CRUD fragmentation before product design

## [0.3.4] - 2026-04-06

### Improved

- **YAML Validation Guard** — Three-layer defense against AI-generated YAML formatting errors in OpenAPI specs:
  - `api-designer` Skill: added "YAML Formatting Rules (MUST Follow)" section — enforces double-quoting `description`/`summary` values, quoting status code keys, and self-check after generation
  - `code-reviewer` Skill: added pre-review YAML validity check (Critical blocker) and "YAML Validity" checklist item
  - `change-writer` Skill: `tasks.md` Phase 3 template now includes a "Validate API YAML" task whenever API specs are modified

## [0.3.3] - 2026-04-06

### Added

- **Lifecycle-Aware Change Management** — New `lifecycle` field in `logos.config.json` (`"initial"` / `"active"`) controls change management enforcement:
  - **Initial Development** (`lifecycle: "initial"`): change proposals are not required, AI follows Phase progression freely
  - **Active Iteration** (`lifecycle: "active"`): strict change management enforced, AI must create proposals before modifying code
- **`openlogos launch` Command** — Transitions the project from initial development to active iteration; automatically regenerates `AGENTS.md`, `CLAUDE.md`, and `.cursor/rules/openlogos-policy.mdc` with enforced change management
- **Launch Hint in Status** — `openlogos status` now suggests `openlogos launch` when all phases are complete and lifecycle is still `"initial"`

### Changed

- `generatePolicyMdc()`, `createAgentsMd()`, `deploySkills()` now accept a `lifecycle` parameter
- Test suite expanded from 105 to 118 cases

## [0.3.2] - 2026-04-06

### Changed

- **Unified Policy Rule** — `change-guard.mdc` upgraded to `openlogos-policy.mdc` (`alwaysApply: true`), combining Language Policy and Change Management in a single always-active rule
- Language Policy now marked as "Highest Priority" with stronger enforcement wording, injected into every Cursor conversation to prevent locale drift

## [0.3.1] - 2026-04-06

### Added

- **English Skill Translations** — All 12 AI Skills now have `SKILL.en.md` English versions; skills deployment follows the `locale` setting in `logos.config.json`
- **Language Policy in AGENTS.md** — Generated AI instruction files now include a `## Language Policy` section that explicitly instructs AI to follow the project's locale setting
- **Change Management Guard** — Cursor projects automatically receive a `change-guard.mdc` rule (`alwaysApply: true`) that reminds AI of the change proposal workflow in every conversation
- **Strengthened Change Management** — `AGENTS.md` / `CLAUDE.md` now include a prominent `## ⚠️ Change Management (Must Follow)` section

### Changed

- `deploySkills()` accepts a `locale` parameter to select language-appropriate skill files
- Test suite expanded from 95 to 105 cases

## [0.3.0] - 2026-04-05

### Added

- **AI Coding Tool Selection** — `openlogos init` now prompts users to choose their AI coding tool (Cursor / Claude Code / Other), stored as `aiTool` in `logos.config.json`
- **Automatic Skills Deployment** — 12 AI Skills are bundled in the npm package and deployed during `init`:
  - **Cursor**: deployed as `.cursor/rules/*.mdc` with frontmatter metadata
  - **Claude Code / Other**: deployed as `logos/skills/*/SKILL.md`
- **Active Skills in AI Instruction Files** — `AGENTS.md` and `CLAUDE.md` now include an `## Active Skills` section listing all deployed skills (visibility follows tool selection rules)
- **Skills Sync** — `openlogos sync` now re-deploys skills and refreshes Active Skills section based on `aiTool` config

### Changed

- `openlogos sync` refactored to reuse `createAgentsMd()` from init module, eliminating duplicated AGENTS.md template
- Test suite expanded from 76 to 95 cases covering AI tool selection, skills deployment, and Active Skills generation

## [0.2.0] - 2026-04-05

### Changed

- CLI 以 **`@miniidealab/openlogos`** 在 npm 公开发布，包作用域与 GitHub 组织 [miniidealab](https://github.com/miniidealab/openlogos) 一致；`package.json` 增加 `publishConfig.access: public`，便于作用域包默认公开安装。

## [0.1.0] - 2026-04-04

### Added

**CLI Tool (`@miniidealab/openlogos`)**
- `openlogos init [name]` — Initialize project structure with directory scaffolding, `logos.config.json`, `logos-project.yaml`, and AI instruction files (`AGENTS.md` / `CLAUDE.md`)
- `openlogos sync` — Regenerate AI instruction files from current config
- `openlogos status` — Display project phase progress and suggest next steps
- `openlogos verify` — Read JSONL test results, match against test case specs, generate acceptance report with three-layer traceability (Layer 1: design-time coverage, Layer 2: runtime coverage, Layer 3: acceptance criteria)
- `openlogos change <slug>` — Create a change proposal with proposal.md, tasks.md, and delta directories
- `openlogos merge <slug>` — Generate MERGE_PROMPT.md for AI-assisted delta merging
- `openlogos archive <slug>` — Archive completed change proposals
- Bilingual support (English / 中文) with interactive language selection

**Methodology Specs (`spec/`)**
- `workflow.md` — Three-layer progression model (WHY → WHAT → HOW)
- `directory-convention.md` — Standard project directory structure
- `logos-project.md` — AI collaboration index (logos-project.yaml) specification
- `logos.config.schema.json` — Project configuration JSON Schema
- `agents-md.md` — AI instruction file generation specification
- `change-management.md` — Delta change management specification
- `test-results.md` — JSONL test result format for cross-language test reporting

**AI Skills (`skills/`)**
- `project-init` — Project initialization guidance
- `prd-writer` — Phase 1: Requirements document writing
- `product-designer` — Phase 2: Product design (feature specs, interaction design)
- `architecture-designer` — Phase 3-0: Technical architecture design
- `scenario-architect` — Phase 3-1: Scenario modeling with sequence diagrams
- `api-designer` — Phase 3-2: OpenAPI specification design
- `db-designer` — Phase 3-2: Database schema design
- `test-writer` — Phase 3-3a: Unit and scenario test case design
- `test-orchestrator` — Phase 3-3b: API orchestration test design
- `code-reviewer` — Code review assistance
- `change-writer` — Change proposal authoring
- `merge-executor` — Delta merge execution

**Website (`website/`)**
- Static landing page built with Astro (English + 中文)

**Testing**
- 76 test cases (46 UT + 30 ST) covering all CLI commands
- Custom vitest reporter outputting OpenLogos JSONL format
- `openlogos verify` self-validation: Gate 3.5 PASS with 100% coverage, 25/25 design-time assertions, 21/21 acceptance criteria

[Unreleased]: https://github.com/miniidealab/openlogos/compare/v0.16.7...HEAD
[0.16.7]: https://github.com/miniidealab/openlogos/releases/tag/v0.16.7
[0.13.24]: https://github.com/miniidealab/openlogos/releases/tag/v0.13.24
[0.13.22]: https://github.com/miniidealab/openlogos/releases/tag/v0.13.22
[0.13.21]: https://github.com/miniidealab/openlogos/releases/tag/v0.13.21
[0.13.20]: https://github.com/miniidealab/openlogos/releases/tag/v0.13.20
[0.13.6]: https://github.com/miniidealab/openlogos/releases/tag/v0.13.6
[0.13.5]: https://github.com/miniidealab/openlogos/releases/tag/v0.13.5
[0.13.4]: https://github.com/miniidealab/openlogos/releases/tag/v0.13.4
[0.10.9]: https://github.com/miniidealab/openlogos/releases/tag/v0.10.9
[0.10.8]: https://github.com/miniidealab/openlogos/releases/tag/v0.10.8
[0.10.6]: https://github.com/miniidealab/openlogos/releases/tag/v0.10.6
[0.10.5]: https://github.com/miniidealab/openlogos/releases/tag/v0.10.5
[0.10.4]: https://github.com/miniidealab/openlogos/releases/tag/v0.10.4
[0.10.3]: https://github.com/miniidealab/openlogos/releases/tag/v0.10.3
[0.10.2]: https://github.com/miniidealab/openlogos/releases/tag/v0.10.2
[0.10.1]: https://github.com/miniidealab/openlogos/releases/tag/v0.10.1
[0.10.0]: https://github.com/miniidealab/openlogos/releases/tag/v0.10.0
[0.9.31]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.31
[0.9.30]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.30
[0.9.29]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.29
[0.9.28]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.28
[0.9.27]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.27
[0.9.26]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.26
[0.9.5]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.5
[0.9.4]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.4
[0.9.3]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.3
[0.9.2]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.2
[0.9.1]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.1
[0.9.0]: https://github.com/miniidealab/openlogos/releases/tag/v0.9.0
[0.8.2]: https://github.com/miniidealab/openlogos/releases/tag/v0.8.2
[0.8.0]: https://github.com/miniidealab/openlogos/releases/tag/v0.8.0
[0.7.3]: https://github.com/miniidealab/openlogos/releases/tag/v0.7.3
[0.7.2]: https://github.com/miniidealab/openlogos/releases/tag/v0.7.2
[0.7.1]: https://github.com/miniidealab/openlogos/releases/tag/v0.7.1
[0.7.0]: https://github.com/miniidealab/openlogos/releases/tag/v0.7.0
[0.5.8]: https://github.com/miniidealab/openlogos/releases/tag/v0.5.8
[0.5.7]: https://github.com/miniidealab/openlogos/releases/tag/v0.5.7
[0.5.6]: https://github.com/miniidealab/openlogos/releases/tag/v0.5.6
[0.5.4]: https://github.com/miniidealab/openlogos/releases/tag/v0.5.4
[0.5.3]: https://github.com/miniidealab/openlogos/releases/tag/v0.5.3
[0.5.2]: https://github.com/miniidealab/openlogos/releases/tag/v0.5.2
[0.5.1]: https://github.com/miniidealab/openlogos/releases/tag/v0.5.1
[0.5.0]: https://github.com/miniidealab/openlogos/releases/tag/v0.5.0
[0.4.3]: https://github.com/miniidealab/openlogos/releases/tag/v0.4.3
[0.4.2]: https://github.com/miniidealab/openlogos/releases/tag/v0.4.2
[0.4.1]: https://github.com/miniidealab/openlogos/releases/tag/v0.4.1
[0.4.0]: https://github.com/miniidealab/openlogos/releases/tag/v0.4.0
[0.3.6]: https://github.com/miniidealab/openlogos/releases/tag/v0.3.6
[0.3.5]: https://github.com/miniidealab/openlogos/releases/tag/v0.3.5
[0.3.4]: https://github.com/miniidealab/openlogos/releases/tag/v0.3.4
[0.3.3]: https://github.com/miniidealab/openlogos/releases/tag/v0.3.3
[0.3.2]: https://github.com/miniidealab/openlogos/releases/tag/v0.3.2
[0.3.1]: https://github.com/miniidealab/openlogos/releases/tag/v0.3.1
[0.3.0]: https://github.com/miniidealab/openlogos/releases/tag/v0.3.0
[0.2.0]: https://github.com/miniidealab/openlogos/releases/tag/v0.2.0
[0.1.0]: https://github.com/miniidealab/openlogos/releases/tag/v0.1.0
