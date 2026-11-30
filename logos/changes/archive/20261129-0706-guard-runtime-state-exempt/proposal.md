# 变更提案：guard-runtime-state-exempt

> module: core | created: 2026-11-29

## 变更原因
来源：Team 需求池 openlogos #10「guard 事后检查把 logos/.runtime 写入误算到只读命令，并给出会破坏 watcher 的 restore 建议」（转自 RunLogos 需求 #21；原始报告为 Windows 机上的缺陷 ④，2026-11-23 实测）。

guard 的事后检查（`plugin/bin/guard-post-check.cjs`）在命令执行前后比对受保护内容，把期间发生的变化都归到这一次工具调用头上。OpenLogos 自己有两个运行时目录：

- `logos/.openlogos-runtime/`：guard 自有状态。事后检查的候选集合已把它排除（`collectCandidates`，「运行时目录一律排除」），托管 `.gitignore` 区块也固定忽略它。
- `logos/.runtime/`：archive-watch 的协议目录（`cli/src/lib/archive-watch.ts:221`，`logos/.runtime/archive-watch/v1/`），只在 Windows 上读写（`spec/workflow.md` 第 512 行）。事后检查**没有**排除它，托管 `.gitignore` 区块也不忽略它。

于是在 Windows 上，后台 watcher 写 `logos/.runtime/archive-watch/v1/instances/*.json` 时，这些文件在事后检查中属于「未被忽略的新文件」（受保护判定第 10 步）。任何只读命令（读环境变量、外部 CLI 的 `--version`）执行期间恰好有一次 watcher 写入，就会：

- 得到 blocking error，把与本次命令无关的变化报告为越界写入；
- 得到 `restore` 建议。用户照做会把 watcher 的协议文件改回旧内容，破坏 archive-watch 的握手。

已核对当前代码仍是如此：`guard-post-check.cjs` 的运行时排除只针对 `logos/.openlogos-runtime`（第 38、1301、754 行），模块归属判定第 1 步同样只豁免它（第 322 行）。本仓自己不受影响，只是因为本仓 `.gitignore` 第 54 行以 `/logos/*` 整体忽略了 `logos/` 下的未跟踪内容；一般项目没有这一条。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 事后检查对 `logos/.openlogos-runtime/` 已有「运行时目录一律排除」的做法。但 `collectCandidates` 是共用采集器：除了事后快照，混合生命周期项目的事前目录归属判定（`mlgGitOpts.enumerate`，第 706～708 行）也用它枚举目录下的受保护后代，Cursor 的事前 shell 判定调用同一引擎。因此本提案**不在采集器里排除**，而在事后检查消费候选与比对结果的各处加一道「自有运行时状态」筛选（proposal-r1 F2），事前判定的输入保持完整。
  - 「保护范围来源与 git 元数据」的识别已有（受保护判定第 3、4 步，`nonExemptable`）。筛选复用这一判据：`logos/.runtime/` 下的文件若同时是保护范围来源（任意层级的 `.gitignore`、项目内生效的 `core.excludesFile`）或 git 元数据，仍按原规则采集与报告（proposal-r1 F3）。
  - 路径分类已把 `logos/.runtime/**` 认定为纯生命周期簿记（`spec/change-impact.md` 第 17 行，`PATH_CLASSES_V1` 的 lifecycle 集合，确定不进入可部署制品），verify 计算改动文件时同样跳过它。本提案让事后检查与这一既有认定一致。
  - restore 建议只针对被报告的变化给出；不报告即不给，不需要另写「不给 restore 建议」的分支。
- 为什么不能更小：
  - 只去掉 restore 建议、保留报告：只读命令仍会得到 blocking error，误报本身没有消失。
  - 只在 Windows 上排除：archive-watch 只在 Windows 写这个目录，但事后检查逐平台分支会增加维护面；目录在其他平台上不被写入，排除它没有副作用。
- 本提案主动砍掉的：
  - **把 `logos/.runtime/` 加进托管 `.gitignore` 区块**：可以让它落到受保护判定第 9 步（被忽略且未跟踪）而不再受保护，但会改动每个项目的 `.gitignore`、需要各项目 sync 才生效，且 `.gitignore` 是保护范围来源，改它的影响面比本缺陷大得多。另行评估。
  - **只对新建的快照排除、不处理升级前已有的状态**：旧版本可能已把 watcher 的变化写进待报告队列或溢出目录，未关闭的旧执行记录的基线里也可能含这些路径；不在消费时筛选，sync 之后的第一次送达仍会给出旧的 restore 建议（proposal-r1 F1）。因此筛选作用在消费处，状态文件格式不变、不做迁移。
  - **把 `logos/.runtime/` 升为不可豁免的 guard 自有状态（受保护判定第 2 步）**：那会让 AI 的直接文件写入在任何状态下都被阻断，是另一项加严，与本缺陷无关。本提案不改事前判定：文件工具对 `logos/.runtime/` 的直接写入仍按受保护判定的既有顺序处理。
  - **archive-watch 改写到 `logos/.openlogos-runtime/` 之下**：会改变 archive-watch 已合并的协议路径（`spec/workflow.md`、`spec/cli-json-output.md` 中的握手说明），影响 RunLogos 一侧，代价远大于排除一个目录。

## 变更类型
设计级（修订 guard 事后检查的候选范围：功能规格 §2.87 与根规范 `spec/pretooluse-guard.md`「版本控制内容保护与事后检查」，贯穿场景、测试用例、部署方案与 smoke。不改受保护判定的十步顺序与事前判定，不涉及 API / DB）

## 变更范围
- 影响的需求文档：`logos/resources/prd/1-product-requirements/core-01-requirements.md`
  - 新增「S09 guard 事后检查排除 OpenLogos 运行时目录验收补充（guard-runtime-state-exempt）」：场景、验收条件（新前缀，在 delta 中定稿）、非目标、已知限制。
- 影响的功能规格：`logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md`
  - 新增 §2.115「guard 事后检查排除 OpenLogos 运行时目录（guard-runtime-state-exempt）」：排除的两个目录、排除作用于哪些环节（候选集合、基线、执行记录、报告与 restore 建议）、不改变的部分（受保护判定十步与事前判定）、与 §2.87.6、§2.87.7 的关系、已知限制。
  - 若 §2.87.6 / §2.87.7 中有「运行时目录」只写 `logos/.openlogos-runtime/` 的句子，以 MODIFIED 一并修订（在 delta 中核对后确定）。
- 影响的技术架构：无。
- 影响的业务场景：
  - `logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S09-change-management.md`：新增「S09 guard 事后检查排除 OpenLogos 运行时目录（guard-runtime-state-exempt）」：时序、步骤、异常与边界（EX-9.46 起）。
- 影响的根规范：
  - `spec/pretooluse-guard.md`：「版本控制内容保护与事后检查（规范性）」中候选集合 / 运行时目录的描述加入 `logos/.runtime/`，并写明它不影响「受保护判定」表与事前判定。
- 影响的 Skill：无。
- 影响的测试用例：
  - `logos/resources/test/core-S09-test-cases.md` 新增一节（UT-S09-518 起、ST-S09-221 起）。
- 影响的部署方案：`logos/resources/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` 新增「OpenLogos 0.16.34 本机测试环境发布（guard-runtime-state-exempt）」。
- 影响的 smoke 用例：`logos/resources/test/smoke/core-smoke-test-cases.md` 新增 0.16.34 安装态 smoke（SMOKE-core-400 起）。
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无（CLI 项目，`skip_phases` 含 api / scenario）
- 影响的代码（merge 后由 slice-planner 划分，这里只列范围）：
  - `plugin/bin/guard-post-check.cjs`：新增「自有运行时状态」筛选，作用于事后快照、执行记录比对（含未关闭旧执行记录的基线与当前状态的路径并集）、待报告项入队与送达（含 SessionStart、Stop、shell 结束时的送达与溢出项）；共用采集器 `collectCandidates` 与事前目录枚举不改（Claude Code 与 Cursor `afterShellExecution` 共用这一引擎）；
  - 模块归属判定段（module-ownership v1）不改：它服务于事前判定与目录归属，排除只作用在事后环节（proposal-r1 F2 已确定这一取舍），五份运行时副本与 `plugin/bin/guard-check` 都不动；
  - `cli/test/` 下对应测试；`scripts/` 下 0.16.34 的 smoke runner；升版 0.16.34 与 `CHANGELOG.md`；
  - 托管副本（`.claude/openlogos/bin/guard-post-check.cjs` 等）按既有同步机制更新。

## 部署影响
- 是否需要部署：是
- 部署原因：guard 引擎随全局 CLI 分发，各项目经 `openlogos sync` 更新托管副本后生效；登记表配置了 `proposal_default_env: test`。升版到 0.16.34 以区分新旧安装态
- 影响环境：`test`（登记表 `proposal_default_env`，本机 npm 全局安装态）；不 npm publish、不打 tag
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」：脚本失败时自动回装回滚制品；成功落账后需要回滚时执行 `openlogos deploy --env test --rollback`，回滚目标以执行时 `openlogos env show test` 返回的 `previous_ref` 为准。写提案时观测到 test 的 `current_ref` 为 `a8b1047`（0.16.33），仅为规划时的观测值）
- 是否需要 smoke：是（安装态 smoke 在一次性项目中证明：安装态版本、部署回执与源码候选版本一致且等于 0.16.34；sync 后项目内的事后检查引擎在命令执行期间 `logos/.runtime/` 下发生写入时不报告、不给 restore 建议；同一次命令期间受保护文件的写入照常报告；`logos/.runtime/` 下作为 git 排除文件生效的文件变化照常报告）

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
    reason: 不迁移、不改写任何数据；guard 的状态文件格式不变
  compatibility:
    status: none
    reason: 只少报告一类误报；受保护判定、事前判定（含混合生命周期项目的目录归属判定）、反馈格式、退出码与 restore 子命令的行为都不变；升级前写下的待报告队列、溢出项与未关闭执行记录沿用原格式，在消费时按新规则筛选，不迁移；旧版本的托管副本在 sync 前照旧工作
  security_privacy:
    status: required
    reason: 事后检查不再观察 logos/.runtime/ 下的变化。AI 经 Bash 改写 archive-watch 的协议文件（如伪造 instances 或 requests 下的 JSON）将不被报告；该目录是生命周期簿记、不进入可部署制品，但它承载 archive 的跨进程握手，须由用户决定是否接受这一覆盖缩减
  public_release:
    status: none
    reason: 只部署到本机 test 环境，不 npm publish、不打 tag
  external_commitment:
    status: none
    reason: 不新增任何对外接口或输出字段
decisions:
  - id: C01
    category: security_privacy
    source: policy
    question: 事后检查是否排除 logos/.runtime/，排除到什么程度
    choice: "按需求 #10 的建议处置：事后检查把 logos/.runtime/ 下的普通文件视为自有运行时状态，命令执行期间该目录下的变化不报告、不给 restore 建议；同为保护范围来源或 git 元数据的文件除外，照原规则报告。受保护判定十步与事前判定不变（文件工具对它的直接写入仍按既有顺序判定）。需求原文：「把 logos/.runtime/ 和 logos/.openlogos-runtime/ 一样当作自有运行时状态豁免；对自有 runtime 文件不给 restore 建议」。"
    reason: 误报来自后台 watcher 而非本次命令，且照 restore 建议操作会破坏 watcher；该目录已被路径分类认定为纯生命周期簿记
    scope: "plugin/bin/guard-post-check.cjs 的事后筛选（快照、执行记录比对、待报告项入队与送达、溢出项）；不含共用采集器、事前判定与目录归属判定、受保护判定第 2 步、托管 .gitignore 区块"
    rejected: 只去掉 restore 建议——误报仍在；加进托管 .gitignore 区块——改动每个项目的保护范围来源，另行评估；升为不可豁免的自有状态——属于加严，与本缺陷无关
  - id: C02
    category: deployment
    source: policy
    question: 本提案是否部署、部署到哪个环境、怎么部署、怎么回滚、以什么为 smoke 证据
    choice: 部署到 test（登记表 proposal_default_env）；部署方式为登记表 test.deploy（mode script，scripts/deploy-local.mjs），提案通道执行 openlogos deploy --env test；回滚按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」——脚本失败时以本次回执记录的部署前安装态为准，成功落账后显式回滚以执行时 env show test 的 previous_ref 为准（规划时观测到 test 的 current_ref 为 a8b1047，即 0.16.33，仅为观测值）；smoke 证据为 logos.config.json 的 smoke.command（node scripts/run-smoke.js）经 openlogos smoke --env test 的实际运行结果
    reason: env list 的 proposal_default_env 为 test；guard 引擎随全局 CLI 分发，需要装进全局并经 sync 才能被其他项目使用
    scope: "[deploy] 段、部署方案与 smoke 用例 delta、升版 0.16.34；不含 npm publish / tag"
    rejected: 不部署——其他项目用不到修复
unresolved: []
defaults:
  - "排除的范围：logos/.runtime 本身及其全部后代，判定方式与 logos/.openlogos-runtime 相同（项目根相对路径等于该目录或以 `logos/.runtime/` 开头）。只排除这两个目录，不按「以 .runtime 结尾」等模式扩展。"
  - "作用的环节（proposal-r1 F1、F2）：事后快照（新建执行记录时）；执行记录比对，包括未关闭的旧执行记录——其基线可能含 logos/.runtime/ 的路径，比对取基线与当前状态的路径并集时同样筛去；待报告项的入队与送达——SessionStart 渲染已有队列、Stop 与 shell 结束时的送达、锁竞争时写入并在之后送达的溢出项，送达前都按新规则筛去。共用采集器 collectCandidates 不排除，事前目录归属判定（mlgGitOpts.enumerate）与 Cursor 事前 shell 判定的输入保持完整。状态文件格式不变，不迁移。"
  - "与保护范围来源的优先级（proposal-r1 F3）：logos/.runtime/ 下的文件若同时是保护范围来源（任意层级的 .gitignore、git config core.excludesFile 指向的项目内文件）或 git 元数据，不被筛去，按原规范强制纳入快照并报告。判据复用受保护判定第 3、4 步的既有识别。"
  - "不改变的部分：受保护判定（is_protected）的十步顺序与结论、Edit / Write / MultiEdit / NotebookEdit 的事前判定、Bash / PowerShell 事前轻判中「可确定写入目标」的判定、混合生命周期项目的目录归属判定、Cursor afterFileEdit 的事后检测。文件工具对 logos/.runtime/ 的直接写入仍按既有顺序判定。验收对一个混合生命周期项目核对：目录本身归属 initial、其中一个受保护文件归属 launched 时，升级前后对该目录的事前结论相同。"
  - "同一次命令期间，logos/.runtime/ 之外受保护文件的变化照常报告并给出 restore 建议；排除不掩盖其他路径。"
  - "模块归属判定段（module-ownership v1）不改（proposal-r1 F2 已确定）：排除只作用在事后环节，该段服务于事前判定与目录归属，五份运行时副本与 bash 实现都不动。"
  - "新增编号：功能规格 §2.115、EX-9.46、UT-S09-518、ST-S09-221、SMOKE-core-400 起，需求验收条件使用新前缀；具体条数在 delta 中定稿。"
  - "目标版本固定为 0.16.34，分两个时点检查：① 升版之前——cli/package.json 应为 0.16.33 且 registry 中不存在 0.16.34，任一不符即停下，不升版、不自行改取其他版本，交回用户决定；② 部署时——源码版本、候选包、部署回执与全局安装态都应为 0.16.34，任一不符即视为部署不符合方案。"
```

## 验收标准
- 自动验收环境要求：无（新增用例在一次性目录中自建 git 项目，只需要 node、git 与本仓已构建的 CLI 与 guard 引擎。本仓已声明的 `linux-nondump-cc`、`pytest-available` 不变，不新增条目）
- 平台限定用例：无（缺陷在 Windows 上由 archive-watch 触发，但排除逻辑与平台无关；用例以直接写入 `logos/.runtime/` 下文件模拟 watcher，任何平台都可执行）
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:                   # 每项 { id: "S13", reason: "<为什么受波及>" }
  - id: S09
    reason: guard 的事前判定与事后检查都属于 S09；事后检查的候选范围变化后，须回归既有的执行记录、补查、报告、restore 与独立调用豁免用例
```

## 变更概述
guard 的事后检查把命令执行期间受保护内容的变化都归到这一次命令头上。OpenLogos 自己的 archive-watch 在 Windows 上后台写 `logos/.runtime/archive-watch/v1/`，而事后检查只排除了 `logos/.openlogos-runtime/`，于是只读命令也会得到越界报告和 restore 建议，照做会破坏 watcher。

本提案在事后检查消费候选与比对结果的各处加一道筛选：`logos/.runtime/` 下的普通文件视为自有运行时状态，变化不再报告，也不再给 restore 建议；同一次命令期间其他受保护文件的变化照常报告。筛选同样作用于升级前已排队的待报告项、溢出项和未关闭的旧执行记录，sync 之后不会再收到旧的误报。该目录下若有作为 git 排除规则生效的文件，仍按原规则报告。共用采集器不改，所以受保护判定、事前判定与混合生命周期项目的目录归属判定都不变，托管 `.gitignore` 区块也不改。

代价是事后检查不再观察 archive-watch 的协议文件被 AI 经 Bash 改写的情形（见决策 C01）。随本提案升版 0.16.34 并部署到本机 test 环境，各项目经 `openlogos sync` 更新托管的引擎副本后生效。
