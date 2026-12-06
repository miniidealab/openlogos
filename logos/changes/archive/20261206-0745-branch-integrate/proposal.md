# 变更提案：branch-integrate
> 来源需求：openlogos #34 v0

> module: core | created: 2026-12-06

## 变更原因
来源：Team 需求池 openlogos #34 的第 2 项「把分支合入版本分支」。第 1 项「外部环境定义」已由提案 external-env-definition 完成（0.16.50）。背景是 RunLogos Team 的版本化发布讨论稿（runlogos 仓库 `logos/resources/reference/team-versioned-release-discussion.md`，裁定 2、3、B、G 与 3.2～3.4 节）：
- 研发勾选已归档的提案组成版本；执行机从主分支拉出 `release/<版本号>`，按提案归档时间从早到晚，逐个把提案分支合入版本分支。
- 工具生成的文件（登记表索引、测试账本等）冲突时以版本分支为准，合入后重新生成。
- 规格或代码出现真正的冲突时，把这个提案退回负责研发。研发在本机把提案分支同步到当前版本分支、解决冲突、通过提案级验收后推送，执行机再继续组装。
- 版本发布生产后，版本分支合回主分支。同一时刻只有一个版本在流水线中，所以通常是快进。

**现状**：`openlogos branch sync`（`spec/branch-sync.md`，场景 S44）只定义了一个方向：把主分支同步进当前的提案分支。
- 同步处置清单内的文件（验收报告、测试结果账本等）一律取主分支的版本。
- 同步会清除当前分支上未归档提案的验收与交付标记。

组装是反方向：在版本分支上依次合入多个提案分支。执行机如果直接用 `git merge`：
- 每个提案分支都改过验收报告与测试结果账本，几乎每次合入都会在这些文件上冲突（S44 历史回放：150 对相邻提案里 142 对含这类冲突）。
- 各提案从同一个起点各自取过场景号，两边都推进了 `logos/logos-project.yaml` 的计数器。git 的文本合并可能不报冲突却得到错误的值，也发现不了两个提案取了同一个场景号。
- 冲突只体现在工作区的冲突标记里，执行机拿不到「哪些文件冲突、属于哪一类」的结构化结果，无法据此把提案退回负责研发。
- 用 `branch sync --base <提案分支>` 也不行：它会让清单内的文件取提案分支的版本，并把提案分支当成「主分支」。
- 合入前没有任何检查能说明「这个分支带进来的正是本版本勾选的提案，且是验收过的内容」（proposal-r1 F1、F3）：
  - 提案分支可能夹带别的提案。研发返修时把含提案 A 的版本分支同步进了提案 B，之后 A 被移出版本、重新组装时只合入 B，A 的改动仍会随 B 的历史回到版本里。
  - 提案分支在归档之后可能又有新提交。例如同步版本分支、解决冲突后直接推送，这部分没有经过提案级验收。

**退回后的返修流程**（proposal-r1 F3）：已归档的提案不能增量修正，归档后的修改照旧另立新提案（`spec/change-management.md`「增量修正拒绝时的手工处理」）。返修因此是：研发在提案分支上新建一个修正提案 → 用现有的 `branch sync --base release/<版本号>` 把版本分支同步进来并解决冲突 → 通过修正提案的提案级验收 → 归档 → 提交并推送。执行机再次合入时，这条分支带进来的已归档提案是「原提案 + 修正提案」，且最后一个归档之后没有新提交。`branch sync` 本身不改；本提案在规范中写明这一流程，并由合入命令的来源检查（C05）拒绝不满足它的分支。

**版本分支合回主分支不在本命令范围内**（proposal-r1 F2）：生产发布的结论绑定已部署且冒烟通过的那个提交。合回只能把主分支快进到该提交：主分支 HEAD 必须等于它或是它的祖先，完成后 HEAD 必须等于它，版本标签打在该提交上。这用 `git merge --ff-only <已部署提交>` 加两次核对即可完成，不需要登记表合并与冲突分类。普通合并会产生未经验证的第三个提交，所以不应走合入命令。规范中写明这一调用约定（C10）。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - `spec/branch-sync.md` 与 `cli/src/lib/branch-sync.ts` 已具备组装需要的大部分机制。以下几项原样复用，不另写一套：
    - 前置条件与错误码（§7.3）；
    - 模块事务锁与基线恢复门（§6）；
    - 未入库文件的占用检查（§7.4）；
    - 中途失败的回退（§7.2）；
    - 同步处置清单的计算与保护路径校验（§4）；
    - 剩余冲突的类别与原因（§8）；
    - 验收与交付标记的清除（§9）。
  - 登记表三方合并 `cli/src/lib/registry-merge.ts` 与方向无关：它以共同起点、本分支、对方分支三个版本为输入，规则（§5）对组装同样成立，只要把对方分支换成被合入的分支。计数器取两边较大者；两个提案各自取了同一个场景号且内容不同时，由既有的 `both-added-different` 报冲突。
  - 资源索引补录复用 `openlogos sync` 所用的同一实现（§5.5）。
  - 研发处理退回冲突时，用既有的 `branch sync --base release/<版本号>`。
  - 返修代码的提案级验收复用既有的「归档后另立新提案」流程，不新造「重新打开已归档提案」的机制（F3）。
  - 版本分支合回主分支复用 git 自身的快进合并（`git merge --ff-only`），不经过本命令（F2）。
- 为什么不能更小：
  - 只写文档、让执行机用 `git merge` 加手工处理：执行机做不了登记表的条目合并与计数器取值，也拿不到结构化的冲突结果。这正是 #34 要 CLI 提供的通用能力。
  - 给 `branch sync` 加一个反向开关：`sync` 的语义是「主分支是权威」。§3 主分支的确定、§9 标记清除对象与清单「取主分支」的处置都围绕这一点。混进反方向会让同一命令的每条规则都要分两种读法，所以用独立子命令，共用底层实现。
  - 来源检查（C05）不能省：只靠执行机的提案名单，看不到分支历史里夹带的其他提案（F1）和归档之后的未验收提交（F3）。检查只读 git 提交与归档目录，不需要新的存储。
- 本提案主动砍掉的：
  - 不做一次合入多个分支：执行机按归档时间逐个调用，每次的结果单独可判定、可退回。
  - 版本分支合回主分支不做命令（F2）：只允许快进到已部署提交，git 自身的快进合并已经足够。
  - 不做合入后的报告重新生成：发布级验收写独立的 `release/acceptance-report.md` 并覆盖测试结果账本，提案级与模块级报告不再重写，本命令只保证它们不制造冲突、不丢来源新增的报告（C03、F4）。
  - 不检测登记表之外的编号碰撞（例如两个提案各自新建了同号、不同名的场景文件，或测试用例 ID 重复），只依赖登记表条目合并报出的同号冲突。
  - 不做拉分支、推送、拉取、创建合并请求、打版本标签：归执行机与 Team。
  - 不新增配置项：清单沿用 `branch_sync.replace_paths` 与内置项。
  - 不加 `--no-ff` 等合并方式选项：能快进时快进，与 `branch sync` 一致。

## 变更类型
设计级 + 代码级（新增 CLI 子命令 `openlogos branch integrate`：规则写入 `spec/branch-sync.md`、功能规格与 S44 场景，JSON 形态写入 `spec/cli-json-output.md`；代码在 `cli/src/lib/branch-sync.ts` 与 `cli/src/commands/branch.ts` 上复用既有实现）

## 变更范围
- 影响的需求文档：`core-01-requirements.md`
  - 场景总览表中 S44 一行：名称与触发条件扩为「分支同步与合入：生成文件与登记表」，覆盖版本组装（C07）；
  - 「S44」一节新增验收条件 S44-AC-18 起，覆盖合入的正常、冲突、中止、来源检查拒绝与快进。
- 影响的功能规格：`core-01-feature-specs.md` — 新增 §2.131「把分支合入当前分支（branch-integrate）」
- 影响的业务场景：`core-S44-branch-sync-generated-files.md` — 新增一节「把分支合入当前分支（branch-integrate）」，含合入时序图与异常分支 EX-44.18 起
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的方法论规范：
  - `spec/branch-sync.md` — 新增 §12「把分支合入当前分支」，§1 范围与 §2 命令表同步加入 `integrate`。§12 包括：
    - 命令与来源分支；
    - 来源检查：未归档提案、引入的已归档提案、`--expect-proposal` 名单、归档之后的提交；
    - 处置清单的三方处置；
    - 登记表合并方向；
    - 冲突时保留或中止，以及标记清除的时机；
    - 结果与退出码；
    - 退回后的返修流程与版本分支合回主分支的调用约定（C09、C10）。
  - `spec/cli-json-output.md` — 新增子节「`openlogos branch integrate --format json`」（不改既有 `branch sync|status` 子节的表）。
- 影响的测试规格：`core-S44-test-cases.md`（UT-S44-29 起、ST-S44-06 起）；安装态 smoke（SMOKE-core-466 起）
- 影响的部署方案：`core-01-deployment-plan.md` — 新增 0.16.51 本机测试环境发布
- 影响的代码：
  - `cli/src/lib/branch-sync.ts`：新增 `runBranchIntegrate`，与 `runBranchSync` 共用前置检查、锁、占用检查、登记表合并、标记清除、冲突收集与失败回退。另加三项：处置清单的三方处置、来源检查、冲突中止时不清除标记。`runBranchSync` 的行为不变。
  - `cli/src/commands/branch.ts`：子命令 `integrate <ref>`、`--expect-proposal <slug>`（可重复）、`--abort-on-conflict`、文本与 JSON 输出；用法串加入 `integrate`。
  - `cli/src/i18n/` 中 zh/en 文案。
  - S44 测试、升版 0.16.51 与 CHANGELOG、安装态 smoke runner。

## 部署影响
- 是否需要部署：是
- 部署原因：CLI 随全局包分发；本仓登记表配置了提案默认环境 test，按 D16 默认部署
- 影响环境：test
- 是否涉及数据迁移：否（不改任何既有文件格式，不新增配置项）
- 是否需要回滚预案：是（`openlogos deploy --env test --rollback` 回到部署前的 `previous_ref`）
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
status: ready
impacts:
  data:
    status: none
    reason: "不改任何既有文件格式，不新增配置项；登记表的写回规则沿用 §5"
  compatibility:
    status: none
    reason: "只新增子命令；branch sync 与 branch status 的行为、输出与退出码逐字不变"
  security_privacy:
    status: none
    reason: "只调用本机 git，不联网、不读写凭据、不推送"
  public_release:
    status: none
    reason: "只部署到本机 test，不 npm publish、不打 tag、不发 GitHub Release"
  external_commitment:
    status: none
    reason: "命令与 JSON 是 OpenLogos 自己的开源契约，不依赖 Team；RunLogos 执行机按契约调用即可"
decisions:
  - id: C01
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），按通用方案 scripts/deploy-local.mjs 本机全局安装 0.16.51；回滚以部署后 data.previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 取证"
    reason: "登记表：proposal_default_env=test，test 的 deploy.mode=script、deploy.script=scripts/deploy-local.mjs，未配置 require_approval / promote_from / require_release_pass / manual_acceptance；test 当前版本为 0.16.50 部署的 9874d288，可回滚；smoke 有默认 dispatcher scripts/run-smoke.js"
unresolved: []
defaults:
  - id: C02
    category: architecture
    choice: "命令形态：openlogos branch integrate <ref> [--expect-proposal <slug> ...] [--abort-on-conflict] [--format json]，把 <ref>（来源分支）合入当前分支（HEAD，目标分支）。只用于版本组装：在 release/<版本号> 上对每个提案分支各执行一次。<ref> 必填，必须解析为提交，否则报 BRANCH_BASE_UNRESOLVED；与 HEAD 没有共同起点时报 BRANCH_NO_MERGE_BASE；不读 branch_sync.base_branch，也不读远端默认分支。版本分支合回主分支不用本命令，见 C10（proposal-r1 F2）"
    reason: "目标分支就是执行机检出的分支，与 branch sync 以 HEAD 为本分支的做法一致；来源分支每次不同，必须显式给出，不应回落到配置或远端默认分支。合回主分支要求结果恰好是已部署的提交，普通合并保证不了（F2）"
  - id: C03
    category: architecture
    choice: "处置清单按三方处置，冲突时以当前分支为准（proposal-r1 F4）。清单 = 内置项 + branch_sync.replace_paths，保护路径校验同 §4.5。对清单内每个在共同起点 O、目标分支 A、来源分支 B 任一提交中被跟踪的路径：① A 与 B 相同，或只有 A 相对 O 有改动：保留 A，不计入结果。② 只有 B 相对 O 有改动（含 B 新增、B 删除）：取 B，即 git 的正常结果，不计入结果。例如来源提案新增的模块验收报告照常带入，不删除。③ A、B 都相对 O 有改动且结果不同（含两边各自新增、一边修改一边删除）：A 中有该路径时取 A 的内容（action kept-target），A 中没有时删除（action deleted）。纯快进时不处置清单，HEAD 直接成为来源分支的提交。规范同时写明：③ 保留的提案级与模块验收报告不代表合入后的结论，版本的结论以发布级验收的 logos/resources/verify/release/acceptance-report.md 为准；测试结果账本在发布级验收时被整份覆盖（spec/test-results.md「发布级验收的运行约定」）"
    reason: "讨论稿 3.2 第 2 条只要求处理生成文件的冲突：两边都改了才取版本分支，只有来源分支改动的应当照常合入。原方案对来源独有的文件也删除，会丢掉来源提案新增的模块报告；而发布级验收不重写提案级与模块级报告，丢掉的不会被重建（F4）"
  - id: C04
    category: architecture
    choice: "登记表：沿用 §5 的三方条目合并，共同起点 O、目标分支 A（HEAD）、来源分支 B。以目标分支的文档为底稿写回，来源分支新增的条目按其相对顺序追加。计数器取两边较大者，两边都推进时给出 both_advanced 诊断。两个来源取了同一编号且内容不同时，报 both-added-different 冲突。写回后做资源索引补录"
    reason: "registry-merge 与方向无关。组装时各提案从同一起点取号，计数器两边都推进是常态，取较大者即可；真正的同号碰撞由条目冲突报出，交给负责研发处理"
  - id: C05
    category: architecture
    choice: "来源检查（proposal-r1 F1、F3）：在取锁之前、发起合并之前只读检查，任一不满足即以新错误码 BRANCH_SOURCE_NOT_INTEGRABLE 拒绝（退出码 1，零改动），details.reason 取以下值之一。① active-proposal：来源提交中 logos/changes/ 下除 archive/ 以外，存在被 git 跟踪的提案目录（未归档提案），列出提案名。② no-archived-proposal：来源分支没有引入任何已归档提案。「引入的已归档提案」按「目标..来源」历史中的归档事件计算（遍历全部父支、不做历史简化，并计入相对所有父提交均为新增、首次随合并提交入库的归档文件，delta-r3 F1、delta-r4 F1）：该范围内有提交（含合并侧支与合并提交本身）添加过 logos/changes/archive/<目录>/ 下的文件、且不属于目标已归档的提案（delta-r1 F1、delta-r2 F1：共同历史中已归档、目标事后清理的不算引入；来源事后清理了归档目录的照样计入），提案名取目录名去掉 YYYYMMDD-HHMM- 前缀后的部分。③ 名单核对：给出了 --expect-proposal 时做两项核对（proposal-r2 F3、proposal-r4 F3）。第一项，引入的已归档提案都必须在名单内，有名单外的提案时报 unexpected-proposal，列出多出的提案名。第二项，名单中的每个提案，要么目标历史中已归档（已满足，含目标事后清理了归档目录的情形，delta-r1 F1），要么由本次来源引入；两者都不是时报 missing-expected-proposal，列出缺少的提案名。目标已有的归档目录指 logos/changes/archive/ 下去掉时间前缀后同名的目录。执行机传入本次要合入的提案，以及它已报告的修正提案（C09）。提案 A 被移出版本后，夹带了 A 的分支因此被拒绝，执行机据此退回该分支。执行机预期有修正提案、而目标与来源中都没有它的归档时，同样被拒绝。目标已含原提案、来源只新引入修正提案时，两项核对都满足，照常合入。④ unverified-tail：每个引入的已归档提案取其归档提交，即「目标..来源」范围内首次添加该归档目录的提交（git log --diff-filter=A 中最早的一个）。所有引入提案的归档提交中最晚的一个作为归档点。之后对归档目录的再编辑不推进归档点（proposal-r2 F3）。归档点与来源提交之间的内容有任何差异（git diff --name-only 非空）即拒绝，列出差异路径。例如：同步版本分支、解决冲突后没有经过修正提案的验收就推送；或返修业务代码之后只改了旧归档文档中的文字。两种情况都会被拒绝。规范同时写明：归档正文须在归档提交中一次入库，归档之后的任何修改照旧另立新提案。目标分支已包含来源分支（up-to-date 路径）时，引入集合为空，不做 ①②④。给出了 --expect-proposal 时仍按 ③ 核对：名单外核对自然满足，缺少核对只能由目标已有的归档目录满足（proposal-r3 F3）。缺少时以 BRANCH_SOURCE_NOT_INTEGRABLE（missing-expected-proposal）拒绝，退出码 1，零改动；全部到位才返回 up-to-date。普通合入路径与 up-to-date 路径用同一条 ③ 规则，复用已读取的目标提交树与引入集合。合入引入了来源分支的提交、且不按 --abort-on-conflict 中止时，按 §9 清除目标分支工作区中未归档提案的验收与交付标记（时机见 C06）"
    reason: "讨论稿只让归档后「待发布」的提案进入版本（第二节、3.2）。git 合并带进来的是整段历史，执行机的提案名单看不到历史中夹带的其他提案（F1），也看不到归档之后追加的未验收提交（F3）。归档目录与归档提交是提案流程留在 git 中的事实，只读即可判定，不需要新的存储或凭据"
  - id: C06
    category: architecture
    choice: "冲突处理与标记清除的时机（proposal-r1 F5）。默认与 branch sync 一致：保留合并现场，结果 conflicts，退出码 2，并清除目标分支上未归档提案的标记。带 --abort-on-conflict 且存在剩余冲突时：收集完冲突后直接中止合并，让工作区、索引与分支指向回到合入前；在此之前不清除任何标记，原提交上的验收与交付标记逐字节保留。结果仍为 conflicts、退出码 2，并带 aborted: true、markers_cleared 为空。中止失败时按 BRANCH_SYNC_FAILED 报告（details.step 为 abort，restored 为 false）。标记只在实际接纳来源提交（integrated）或保留冲突现场时清除"
    reason: "执行机无人值守，遇到冲突要把版本分支留在干净状态，再把提案退回研发；人在本机操作时更需要保留现场直接解决。中止后 HEAD 与内容都回到原提交，原提交的标记仍然有效；未跟踪标记一旦删除，git 中止恢复不了，所以必须在决定中止之后、且只在不中止时清除（F5）"
  - id: C07
    category: architecture
    choice: "场景归属：扩展既有 S44，名称改为「分支同步与合入：生成文件与登记表」，不新开场景"
    reason: "合入与同步共用同一套处置、登记表合并与冲突模型，分开会让同一规则在两个场景里重复描述；另外 logos-project.yaml 的 scenario_counter.next_id 为 46，但 core-S46-smoke-manual-acceptance.md 已占用 S46，新开场景会撞号"
  - id: C08
    category: architecture
    choice: "结果：result 取 integrated（已合入并提交，含快进）、up-to-date（目标分支已包含来源分支）或 conflicts。JSON 携带以下字段：source {ref, commit}；target {branch, head_before}；merge_base；commit（integrated 时为新的 HEAD）；fast_forward；introduced_proposals（引入的已归档提案名，C05）；kept（清单内按 C03 ③ 处置的路径与 action）；registry（状态、计数器、冲突明细）；markers_cleared；conflicts[]（path、category、reason，沿用 §8）；aborted。来源检查拒绝时，错误信封的 details 带 reason 与对应的提案名或路径。退出码沿用 §8：0 / 2 / 1"
    reason: "执行机凭 result、conflicts 与 aborted 即可决定继续下一个提案还是把当前提案退回；introduced_proposals 让执行机核对带进来的提案；conflicts 的类别让 Team 区分规格、代码与登记表冲突，路径只展示、不展示内容（讨论稿 3.2 第 4 条）"
  - id: C09
    category: architecture
    choice: "退回后的返修流程，写入规范 §12，不新增命令（proposal-r1 F3）。负责研发在原提案分支上依次：① 用 openlogos change 新建修正提案，承载冲突解决，其受影响场景声明覆盖冲突涉及的场景，或声明 shared_change；② 执行 openlogos branch sync --base release/<版本号>，把当前版本分支同步进来并解决冲突；③ 修正提案的提案级验收通过；④ 归档修正提案，提交并推送；⑤ 向执行机报告修正提案名。执行机再次合入时，在 --expect-proposal 中同时给出原提案与修正提案。只持有旧 PASS、未经修正提案验收的分支会被拒绝：归档点按归档提交固定，事后编辑旧归档文档不能推进它，此时报 C05 ④ 的 unverified-tail；执行机预期的修正提案不存在时，报 C05 ③ 的 missing-expected-proposal。版本名单变化后（例如有提案被移出），依赖旧版本分支返修过的分支会因 C05 ③ 被拒绝；研发须基于新的版本分支重新准备"
    reason: "已归档提案不支持增量修正，归档后的修改照旧另立新提案（spec/change-management.md「增量修正拒绝时的手工处理」）。复用这一流程，返修代码就有了自己的提案级验收与归档事实；合入命令只需检查这些事实，不必恢复原提案的验收上下文（F3）"
  - id: C10
    category: architecture
    choice: "版本分支合回主分支的调用约定，写入规范 §12，不经本命令（proposal-r1 F2）。由执行机固定已部署且生产冒烟通过的提交 S，然后依次：① 核对主分支 HEAD 等于 S 或是 S 的祖先，否则停止、不打标签，交回版本流程，例如紧急版本已推进主分支、须重新组装；② 执行 git merge --ff-only S；③ 核对 HEAD 等于 S；④ 版本标签打在 S 上。主分支与 S 无冲突地分叉，或主分支已领先 S，都属于 ① 的停止情形"
    reason: "发布级 PASS 与生产冒烟绑定具体提交（spec/test-results.md「两级验收」：提交变了即作废）。普通合并会产生第三个提交，主分支领先时还会返回 up-to-date，两种情况下标签都会落在未经验证的提交上（F2）。快进与两次核对用 git 即可完成"
```

## 验收标准
- 自动验收环境要求：无（用例在临时目录建 git 仓库与分支，只依赖本机 git，与 S44 既有用例相同）
- 平台限定用例：无。用例覆盖：
  - 两个提案分支依次合入版本分支：登记表条目合并，计数器取较大者；
  - 一次非快进合并中的清单三方处置（F4）：两边都改的验收报告与测试结果账本取版本分支内容；只有来源分支新增的模块验收报告被保留；
  - 两个提案取同一场景号且内容不同：报 registry-entry-conflict；
  - 规格文件真实冲突：报 git-conflict 与类别 spec；
  - 带 --abort-on-conflict 中止（F5）：目标分支预置未归档提案的未跟踪标记，触发真实规格冲突后，依次核对 aborted: true、HEAD 与索引回到合入前、标记逐字节不变；不带该选项时保留现场并清除标记；
  - 来源检查的拒绝，均零改动（F1、F3）：
    - 来源分支含未归档提案：active-proposal；
    - 没有引入已归档提案：no-archived-proposal；
    - 移出提案 A 后，用夹带 A 的返修分支 B 合入：unexpected-proposal，列出 A；
    - 归档之后又同步了版本分支、解决冲突并提交：unverified-tail；
    - 返修业务代码后只更正旧归档文档中的文字（proposal-r2 F3）：unverified-tail，目标分支不变；名单中给出的修正提案不存在时：missing-expected-proposal；
    - 对照组：同一返修经预期的修正提案验收、归档并提交后，合入被受理；
    - 重复合入与返修到达（proposal-r3 F3、proposal-r4 F3）：版本分支已含原提案 B 的归档，--expect-proposal 始终给出 B 与修正提案 R，同一条请求依次执行三步：
      - 来源引用仍指向 B 的旧提交：报 missing-expected-proposal，列出 R，退出码 1，目标不变；
      - 保留该目标，把来源更新到已验收归档 R 的提交，再执行：返回 integrated，目标中可见 B 与 R 的归档；
      - 再执行一次：返回 up-to-date。
  - 按返修流程处理后合入成功（F3）：新建修正提案，同步版本分支，修正提案归档并提交，--expect-proposal 同时给出原提案与修正提案；
  - 目标分支是来源分支的祖先：纯快进；
  - 目标分支已包含来源分支：up-to-date；
  - 前置条件、锁与占用检查沿用 branch sync 的拒绝口径；
  - branch sync 与 branch status 的输出不变（回归）；
  - 版本分支合回主分支（C10）是执行机调用 git 的约定，不由 CLI 执行，没有对应的 CLI 用例。
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S44
    reason: "branch 命令组新增 integrate 子命令，与 sync 共用处置清单、登记表合并、锁、冲突与失败回退实现；S44 的需求、场景文档与测试规格新增合入的验收条件、异常分支与用例"
```

## 变更概述
OpenLogos CLI 新增 `openlogos branch integrate <ref>`：把来源分支合入当前分支，只用于团队版本化发布的版本组装。执行机在版本分支 `release/<版本号>` 上，逐个合入已归档的提案分支（C02）。

它与 `branch sync` 方向相反，共用同一套底层实现：
- 合入前先做来源检查（C05）：来源分支不能含未归档提案，必须引入至少一个已归档提案；执行机给出 `--expect-proposal` 名单时，不能夹带名单外的提案；最后一个归档之后不能再有未经验收的提交。不满足即拒绝，不做任何改动。
- 处置清单内的工具生成文件按三方处置（C03）：只有来源分支改动的照常合入，两边都改的以当前分支为准。版本的结论以发布级验收报告为准。
- 登记表按共同起点逐条三方合并，计数器取较大者，两个提案取了同一编号且内容不同时报冲突（C04）。
- 剩余的规格与代码冲突以结构化结果列出路径、类别与原因，退出码 2（C08）。执行机带 `--abort-on-conflict` 时，当前分支回到合入前，且不清除任何标记，便于把提案退回负责研发（C06）。

规范同时写明两项调用约定：
- 退回后的返修流程（C09）：在提案分支上新建修正提案，用现有的 `branch sync --base release/<版本号>` 同步并解决冲突，通过验收、归档、推送后再次合入。
- 版本分支合回主分支（C10）：只能把主分支快进到已部署的提交并核对，不用本命令。

场景沿用 S44 并改名（C07）。`branch sync` 与 `branch status` 的行为不变。升版 0.16.51 部署到本机 test，安装态 smoke 验证合入、冲突中止与来源检查拒绝。
