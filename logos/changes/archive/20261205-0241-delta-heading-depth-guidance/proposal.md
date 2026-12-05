# 变更提案：delta-heading-depth-guidance
> 来源需求：openlogos #35 v0；openlogos #36 v0

> module: core | created: 2026-12-05

## 变更原因
来源：Team 需求池 openlogos #35、#36，均在 markdown6 提案 download-only-desktop（2026-12-05）新建需求文档、S34 场景实现与 S34 测试用例时踩中。

**#35 标题过深时 change-lint / merge 崩溃**。新建整篇文档的 delta 只有一个 `## ADDED — <标题>` 段、正文用了五级标题（`#####`）时，`openlogos change-lint` 与 `openlogos merge` 以 exit 1 退出、没有 JSON 信封，错误为 `Delta 正文标题重定位超出 H1-H6：<标题文本>`。复现：`deltas/prd/1-product-requirements/<新文件>.md` 首行 `## ADDED — 某需求文档`，正文含 `# 某需求文档` 与 `##### 正常：……`，运行 `openlogos change-lint --slug <slug> --format json`。

病灶在 `cli/src/lib/markdown-section-authority.ts`：
- `rebaseDeltaBodyHeadings`（第 221～238 行）在正文最浅标题不深于段标题下一级时，把段内正文标题整体下沉，使最浅的一级落在段标题的下一级（顶层 `ADDED` 段标题为 H2，正文最浅落到 H3），其余标题保持相对层级；最浅标题已经更深时不动；任一标题算出的级别超过 6 时直接 `throw`（第 231 行）。上例最浅为 `#`，整体下沉两级，`#####` 变成 7 级。
- 章节合成 `composeSections`（第 493 行起）在 `ADDED`（第 523 行）与 `MODIFIED`（第 544 行）两处调用它而不捕获；其余失败都以结构化 `fail(op, anchor, error)` 返回，唯独这一种抛出。
- change-lint 的 L4「`ADDED` 锚合成后唯一性」前移点 `evaluateAddedAnchorUniqueness`（`cli/src/lib/change-lint.ts` 第 1966～1976 行）调用 `composeSections`，异常一路冒出 `runChangeLint`，命令层没有兜底，进程以未捕获异常退出。`openlogos merge` 的准入判定就是 `runChangeLint`（`cli/src/commands/merge.ts` 第 361 行），同样崩溃。
- 只含 `MODIFIED` 的 delta 不进入该前移点，lint 不崩溃也不报错；merge 侧 `merge-direct.ts` 第 374～381 行捕获后报 `MERGE_DELTA_INVALID`。于是出现「lint 通过而 merge 拒绝」。

RunLogos driver 收到 exit 1 只能判为 lint 不可用或合并失败，用户看不到原因。

**#36 change-writer 新建文档模板与标题层级说明**。`skills/change-writer/SKILL.md`「S39 场景 CREATE canonical 模板与结构 lint 收据」（第 705 行起）要求写 `## ADDED — <真实标题>`，段内第一行再写 `# SXX：场景名称`。两者文字相同（最自然的写法）时，合成结果是 `## SXX：场景名称` 下紧跟 `### SXX：场景名称`，出现两个同名章节，change-lint 报 `delta_section_anchor_unresolvable`（「ADDED 章节没有形成唯一新增结果」）。去掉段内重复的一级标题后即通过。技能也没有说明正文标题会被整体下沉，作者照搬已有需求文档用 `#####` 写验收条件的写法，就触发 #35。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 章节合成 `composeSections` 已经用结构化 `fail(op, anchor, error)` 报告其余合成失败，消费方按 `op` 认领、不解析消息文本。本次只把标题重定位越界也纳入这一返回方式，不新建失败通道。
  - change-lint L4 已有「`ADDED` 锚合成后唯一性」前移点，与 merge 共用同一条合成路径。本次在它的进入条件下（章节通道、逐目标前态未冻结且可读——未合并取磁盘事实、待应用修正取合并基线，其余已合并状态冻结不重放——`RENAMED` 形态合法）增加越界判定，不另写一份合成。
  - merge 的准入判定就是 `runChangeLint` 的完整结论。lint 报出违规后，merge 按既有「change-lint 未通过，拒绝 merge」路径停下：新建目标不存在、已有目标内容不变、不写本次合并的成功标记（`SPEC_MERGED`），不需要改 merge。准入前既有的 `[code]` 自动重置（`resetCodeSection`）照旧执行，不在本次范围（proposal-r1 F3）。
  - 新建整篇 Markdown 文档已经有整文件通道（S39「Markdown 新建文档的整文件协议与显式封装分流」）：首行 `## ADDED — <目标路径>（新文件，整文件）`，正文原样落盘、标题不重定位。change-writer 只在知识条目、SQL 迁移处提到这种写法，从没对新建需求、场景、测试文档提过。本次在技能里写明它是新建整篇文档的可选写法，不改通道本身。
- 为什么不能更小：
  - 只在命令层捕获异常、转成操作错误（exit 1 加错误信封）：driver 仍判为「命令未完成检查」，作者拿不到可原地修复的违规与 `fix_hint`，#35 期望的「普通违规、不中断其他检查」做不到。
  - 只修 `ADDED`：只含 `MODIFIED` 的 delta 同样会越界（例如修改一个 H5 章节，正文同时写 H3 与 H4 标题：H3 落到 H6、H4 落到 H7；单独一个 H3 会合法落到 H6），lint 通过而 merge 拒绝，正是 S35 要消除的形态。两处共用同一个重定位函数，一并处理成本相同。
  - 只改技能、不改 CLI：照搬旧写法的作者与已有技能副本仍会让 CLI 崩溃；只改 CLI、不改技能：模板里的同名标题仍会一写就错。两条需求分别对应这两端，缺一不可。
- 本提案主动砍掉的：
  - 不改重定位规则本身（最浅标题不深于段标题下一级时整体下沉到下一级、其余保持相对层级，已经更深的不动）：已有大量 delta 依赖它，改动会让既有合法 delta 的合成结果漂移。
  - 不自动截断或改写过深的标题（比如压到 H6 或转成加粗）：会静默改变作者写下的结构，与「锚唯一定位、禁止按内容反猜」的 fail-closed 口径相反。
  - 不改 `delta_section_anchor_unresolvable` 对同名章节的判定：两个同名章节确实无法唯一定位，那条拒绝是对的，修的是模板。
  - 不改 Markdown 整文件通道的受理条件，仍只在新建目标时受理。
  - 不在 merge 侧另加判据：merge 准入已等于 change-lint 结论，`merge-direct` 的既有捕获作为最后一道防线保留，消息前缀不变。
  - 英文技能 `SKILL.en.md` 只补一段标题层级规则，不补全中文版的 S39 场景模板一节（英文版本来就没有该节）。

## 变更类型
设计级 + 代码级（change-lint 新增 L4 违规码 `delta_heading_too_deep`，写入功能规格、S35 场景与 JSON 契约；修复 `markdown-section-authority.ts` 与 `change-lint.ts`；修订 change-writer 技能的新建文档写法）

## 变更范围
- 影响的需求文档：`core-01-requirements.md` — 新增一节「delta 正文标题层级需求（delta-heading-depth-guidance）」，验收条件 AC-LINT-HEAD-01 起
- 影响的功能规格：`core-01-feature-specs.md` — 新增 §2.129「delta 正文标题重定位越界报违规与新建文档写法（delta-heading-depth-guidance）」
- 影响的业务场景：`core-S35-change-lint.md` — 新增一节「S35 正文标题重定位越界（delta-heading-depth-guidance）」，异常分支编号 EX-35H.1 起
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的方法论规范：`spec/cli-json-output.md` — 在 §3.15 之后新增子节「change-lint 正文标题重定位越界（L4，delta-heading-depth-guidance）」，登记 `delta_heading_too_deep`（沿用知识检查的做法：新增子节，不整节替换既有枚举表）
- 影响的技能：`skills/change-writer/SKILL.md` — Step 6「文件格式」补写正文标题重定位规则与新建整篇文档的两种写法；「S39 场景 CREATE canonical 模板与结构 lint 收据」的模板去掉段内与 `ADDED` 标题同名的一级标题，正文从 `## 场景目标` 写起。`skills/change-writer/SKILL.en.md` — Step 6 补同一条标题层级规则
- 影响的测试规格：`core-S35-test-cases.md`（UT-S35-251 起、ST-S35-41 起）、安装态 smoke（SMOKE-core-462 起）
- 影响的部署方案：`core-01-deployment-plan.md` — 新增 0.16.49 本机测试环境发布
- 影响的代码：`cli/src/lib/markdown-section-authority.ts`（重定位越界改为结构化失败，`composeSections` 返回该失败，`evaluateAddedAnchorUniqueness` 不认领它）；`cli/src/lib/change-lint.ts`（L4 新增越界判定与违规码登记）；S35 测试文件；随包技能副本与 `cli/asset-manifest.json`（经随包资产生成步骤重建）；升版 0.16.49 与 CHANGELOG；安装态 smoke runner

## 部署影响
- 是否需要部署：是
- 部署原因：change-lint 与 change-writer 技能随全局包分发，各项目 `openlogos sync` 后才换上新技能；本仓登记表配置了提案默认环境 test，按 D16 默认部署
- 影响环境：test
- 是否涉及数据迁移：否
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
status: complete
impacts:
  data:
    status: none
    reason: "只改 delta 合成失败的报告方式与技能写作指引，不读写任何项目数据，合成结果字节不变"
  compatibility:
    status: none
    reason: "标题重定位规则不变，未越界的 delta 合成结果、lint 与 merge 结论逐字不变。变化只有两处：原本以未捕获异常退出（exit 1、无信封）的 change-lint / merge 改为报违规 delta_heading_too_deep（lint exit 2、success envelope；merge 按既有 change-lint 未通过路径拒绝：新建目标不存在、已有目标内容不变、不写本次合并的成功标记）；原本 lint 通过、merge 才报 MERGE_DELTA_INVALID 的只含 MODIFIED 的越界 delta，提前在 lint 报出。违规码是闭合枚举的新增成员，runlogos 对 lint 违规码不做白名单（§2.85.2 已有先例）。技能改动只影响今后新写的 delta"
  security_privacy:
    status: none
    reason: "不涉及权限、凭据、guard 保护范围与外部调用"
  public_release:
    status: none
    reason: "只部署到本机 test，不 npm publish、不打 tag、不发 GitHub Release"
  external_commitment:
    status: none
    reason: "change-lint 的命令参数、信封字段与 exit code 三分流不变，只在闭合枚举中新增一个违规码"
decisions:
  - id: C01
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），按通用方案 scripts/deploy-local.mjs 本机全局安装 0.16.49；回滚以部署后 data.previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 取证"
    reason: "logos/environments.yaml：proposal_default_env=test，test 的 deploy.mode=script、deploy.script=scripts/deploy-local.mjs，未配置 require_approval / promote_from / require_release_pass / manual_acceptance；test 当前版本为 0.16.48 部署的 9bceeaa8（deploy daf06a60 回执与部署记录），非 null，可回滚；smoke 有默认 dispatcher scripts/run-smoke.js。四项均有已合并依据。本工作单元禁止运行 openlogos 命令，事实取自登记表原文与上一批部署记录"
unresolved: []
defaults:
  - id: C02
    category: architecture
    choice: "rebaseDeltaBodyHeadings 不再抛出：越界时返回结构化结果，带上第一个越界标题的文本、原级别与重定位后的级别。标题按文档中的出现顺序检查，取第一个越界的。composeSections 把它作为合成失败返回，失败中带区分字段（越界与其余合成失败分开）、段的 op 与锚，以及标题信息。composeOpenLogosMarkdown 照旧抛出，消息保持「Delta 正文标题重定位超出 H1-H6：<标题文本>」前缀，merge-direct 照旧报 MERGE_DELTA_INVALID。verifyAgentMaterialOutcome 中对 MODIFIED 正文的重定位改为读取同一结构化结果，不再依赖 try/catch，结论不变"
    reason: "composeSections 的其余失败都已结构化返回、由消费方按字段认领，越界是唯一抛出的例外；把它纳入同一返回方式，lint 才能当作普通违规报告，且不必解析消息文本"
  - id: C03
    category: architecture
    choice: "change-lint L4 新增违规码 delta_heading_too_deep，进入 CHANGE_LINT_VIOLATION_CODES 的 L4 组；不新增检查层，不改检查项总数，层归属由 pushViolation 当场登记。进入条件与 ADDED 锚唯一性前移点相同：章节通道的 .md delta、按逐目标前态判定未冻结且可读（未合并取磁盘事实；已合并且有待应用修正时取合并基线、照常判定；delta 摘要与已合并摘要相同或基线不可读时冻结、不重放），RENAMED 形态合法；不另设「无 SPEC_MERGED」条件（proposal-r1 F1）。适用于 ADDED 与 MODIFIED 两种段，不论 delta 里有没有 ADDED 段。每份 delta 文件至多报一条，指向合成时第一个越界的段（合成在第一个失败处停止）。path 为 delta 路径；message 写明段的 op、锚、标题文本、原级别与重定位后的级别；fix_hint 说明重定位规则（正文最浅标题不深于段标题下一级时整体下沉到下一级，顶层段为 H3，其余保持相对层级，最深 H6，因此正文从最浅到最深的标题层级跨度不能超过「6 − 段标题级别 − 1」，顶层段最多相差 3 级），给出改法（proposal-r1 F2）：保留最浅标题的级别，只把过深的小节上提，缩小层级跨度（整体上提无效，合成器会为最浅标题补回同样的级数）；或把过深的标题改成加粗段落标题；段标题已是 H6 时正文没有子标题空间，正文标题须改为普通段落或加粗文字；新建整篇文档可改用 Markdown 整文件封装（首行 ## ADDED — <目标路径>（新文件，整文件）），正文标题原样落盘。同一份 delta 越界时，ADDED 锚唯一性不再报 delta_section_anchor_unresolvable，第 2.85 节的 test 目标后态照旧不纳入集合，同一事实不双报。其余检查照常进行"
    reason: "#35 期望普通违规、不中断其他检查。与 ADDED 锚唯一性同一进入条件，保证 lint 与 merge 用同一合成路径、同一阶段口径；覆盖 MODIFIED 才能消除「lint 通过、merge 拒绝」。合成在第一个失败处停止，所以每份 delta 只能可靠给出第一个越界点"
  - id: C04
    category: architecture
    choice: "change-writer 技能写明新建整篇 Markdown 文档有两种合法写法。① 整文件封装：首行 ## ADDED — <目标路径>（新文件，整文件），正文即最终字节、标题原样保留。适合要沿用已有文档标题层级的情况，例如需求文档用 ##### 写验收条件。② 章节 ADDED：段标题即文档标题，正文最浅标题浅于 H3 时整体下沉到 H3、其余保持相对层级，最深 H6，所以正文标题从最浅到最深最多相差 3 级（整体上提不能解决越界，要缩小跨度）；段内不得再写与段标题同名的标题。S39 场景模板按 ② 修正为正文从 ## 场景目标 起写，场景编号与名称只写在 ADDED 段标题里。需求文档、测试用例等其他新建 .md 适用同一说明"
    reason: "#36 的三条期望。整文件通道已存在且只在新建目标时受理，正好对应「新建整篇文档」；章节写法保留，是因为既有模板与大量 delta 依赖它。两种写法并列，并说明各自的适用情况，不强制只用其中一种"
  - id: C05
    category: architecture
    choice: "版本与安装态 smoke：升版 0.16.49（cli/scripts/bump-version.mjs），本机全局发布，不进入 npm registry。安装态 smoke 为 SMOKE-core-462～463。462 核对版本身份，并确认包内 change-writer 技能已含新规则、S39 模板没有同名一级标题。463 在一次性项目中用全局 CLI 复现 #35：change-lint --format json 以 exit 2 输出 success envelope 与 delta_heading_too_deep；merge 拒绝、目标文件不存在且不写 SPEC_MERGED；改用整文件封装后 change-lint 受理"
    reason: "与前几批本机发布同一口径；463 直接验证 #35 的修复在安装态生效"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无（用例在临时目录构造提案与 delta，直接调用合成函数或 `openlogos change-lint` / `merge` 子进程，不依赖宿主平台）。用例覆盖：#35 原例（新建文档 `ADDED` 段正文 `#` 加 `#####`）lint 报 `delta_heading_too_deep` 且不再报 `delta_section_anchor_unresolvable`；同一份 delta 按 `fix_hint` 改后受理：正文 H2、H6 的顶层 `ADDED` 段报出，整体上提为 H1、H5 仍报出，只把 H6 上提为 H5 后受理（proposal-r1 F2）；段标题为 H6 的 `MODIFIED` 正文含标题时报出，改为加粗文字后受理；已合并提案的增量修正：delta 摘要与已合并摘要相同时冻结、不报，改成含越界正文的 `MODIFIED` 后从合并基线重算并报出 `delta_heading_too_deep`（proposal-r1 F1）；只含 `MODIFIED` 的越界 delta（H5 章节正文含 H3 与 H4）lint 报出，与 merge 结论一致；嵌套 `ADDED`（父章节为 H6）越界；越界 delta 与其他违规并存时其他违规照常报出；未越界 delta 的合成结果与 lint 结论不变（含「已更深的标题保持原级别」的既有形态）；改用整文件封装、或缩小正文标题层级跨度后受理；merge 拒绝后新建目标不存在、已有目标内容不变、不写 `SPEC_MERGED`（不断言准入前 `[code]` 自动重置对 `tasks.md` 的既有写入，proposal-r1 F3）；`composeOpenLogosMarkdown` 的消息前缀不变；技能文本：S39 模板段内不再有与 `ADDED` 标题同名的一级标题，Step 6 含重定位规则与整文件写法，英文技能含同一规则；按修正后的模板写出的新建场景 delta 经 change-lint 受理
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S35
    reason: "change-lint L4 新增违规码 delta_heading_too_deep，章节合成的越界失败改为结构化返回；S35 场景文档与测试规格新增该判定的异常分支与用例"
```

## 变更概述
新建或修改 Markdown 规格的 delta 中，正文标题按既有规则整体下沉后超过 H6 时，`openlogos change-lint` 不再以未捕获异常退出，改为报 L4 违规 `delta_heading_too_deep`（exit 2、success envelope）。违规写明越界的段、标题、原级别与重定位后级别，`fix_hint` 给出缩小正文标题层级跨度、改为加粗段落标题、改用整文件封装等改法，其他检查照常进行（C02、C03）。`ADDED` 与 `MODIFIED` 一并覆盖，已合并提案的待应用修正同样判定；merge 准入等于 change-lint 结论，按既有路径拒绝：新建目标不存在、已有目标内容不变、不写本次合并的成功标记。未越界的 delta 合成结果与结论逐字不变。

change-writer 技能写明新建整篇 Markdown 文档的两种写法：整文件封装（标题原样保留），或章节 `ADDED`（正文最浅标题浅于 H3 时整体下沉到 H3、最深 H6，正文标题最多相差 3 级，段内不写同名标题）。S39 场景模板去掉段内与 `ADDED` 标题同名的一级标题，正文从 `## 场景目标` 起写；需求文档、测试用例等其他新建文档适用同一说明（C04）。

升版 0.16.49 并部署到本机 test，安装态 smoke 用全局 CLI 在一次性项目中验证 #35 原例报违规而不崩溃、merge 拒绝，以及包内技能已更新（C05）。
