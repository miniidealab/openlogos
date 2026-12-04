# 变更提案：fix-hook-skill-vitest-e2big
> 来源需求：openlogos #21 v0；openlogos #23 v0；openlogos #25 v0

> module: core | created: 2026-12-04

## 变更原因
来源：Team 需求池 openlogos #21、#23、#25（需求池排序第二批：三个互不相关的小缺陷合成一个提案，各成一片）。

1. **#23 `openlogos sync` 在 `.claude/settings.json` 重复添加 SessionStart hook。** RunLogos 在 `openlogos sync` 之后把 SessionStart 整段改写为它的 Windows 安全入口 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`（`runlogos/src/main/sessionstart-hook-launch.js` 的 `HOOK_COMMAND`，非 Windows 下该 launcher 再委托 `openlogos-phase`；launcher 文件由 RunLogos 复制进项目，OpenLogos 不部署它）。现行托管识别封闭表（功能规格 §2.105.4，`cli/src/lib/claude-hook-registry.ts` 的 `CLAUDE_HOOK_EVENT_SPECS.SessionStart`）**明文**把这条 launcher 列为用户条目的例子（§2.105.4 第 6462 行、`spec/pretooluse-guard.md:618`），因此每次 `sync` 都判定 SessionStart「没有托管条目」并追加一个标准分组：同一会话开始时阶段横幅执行两次。本仓 0.16.40、0.16.41 两次部署后的 `sync` 都出现了这一改动，只能手工还原。本提案**推翻**这条既有规则：在 launcher 文件确实存在时，把这条 launcher 改认为与 OpenLogos 现行行等价的托管入口（评审 proposal-r1 F3）。
2. **#21 change-writer 技能仍要求填写 0.15.0 已废止的 `baseline_closure`。** `skills/change-writer/SKILL.md` 第 537 行起「S39：按触达目标形成规格闭包（baseline-on-touch）」一节仍要求 proposal 写 `baseline_closure` 块、P==T==D 对账、「无 JIT 红线」等；第 803 行「S39 场景 CREATE canonical 模板与结构 lint 收据」的适用条件也写成「`baseline_closure.targets` 中存在 `category: scenario, mode: CREATE`」。而 `spec/baseline-closure.md` 已声明该策略于 0.15.0 整体废止（change-lint 不再发射 `baseline_closure_*` 码，proposal 中的块被忽略）。技能与规范矛盾，会诱导 AI 编造不存在的闭包目标。英文技能与插件副本没有这两节。
3. **#25 vitest 入口收窄启动遇 E2BIG 时没有回退原测试命令。** `spec/test-results.md`「Node 入口（vitest）」按字符数上限（非 Windows 200000）判断是否收窄，但 Linux 上单个环境字符串最多 128 KiB；选中文件列表经 `OPENLOGOS_SELECTED_TEST_FILES` 传入，列表在两者之间时 `spawnSync` 返回 E2BIG，入口直接返回 1、原测试命令没有执行。test-runners-jest-junit 评审 code-r1 F5 已为 jest 与 Maven / Gradle 入口加了「收窄启动遇 E2BIG 时去掉新增负载、执行一次原测试命令」，vitest 入口属于更早的 select-eligible-test-files，当时未改。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - #23：封闭表（§2.105.4）已有「现行行 / 历史行 / exec 行」三类识别与「多条托管条目收敛为一条」的规则；本提案在 SessionStart 增加第三类「宿主等价行」，并推翻现行规格中「RunLogos launcher 属于用户条目」的明文例子。宿主等价行不参与「改写为现行行」，收敛时优先于现行行与历史行被保留（不受「保留第一条」约束），只在 launcher 文件存在时生效（评审 proposal-r1 F1、F3）。不新建机制。
  - #21：`spec/baseline-closure.md` 的废止说明已写明替代判据，技能只需删去废止的一节、把场景 CREATE 模板的适用条件改为不依赖 `baseline_closure` 的事实（delta 新建场景文档）。
  - #25：jest 与 Maven / Gradle 入口的 E2BIG 回退（`spec/test-results.md`，0.16.41）是现成做法，vitest 入口照搬同一行；测试沿用 0.16.41 为 jest 入口写的「假 select-tests + 超过系统上限的文件列表」构造法。
- 为什么不能更小：三处各自独立、各只改一处；合成一个提案只是共用一次评审与一次 0.16.42 本机发布（三处都随包分发：CLI、技能、规范模板）。任何一处单独提案都要各走一次升版与部署。
- 本提案主动砍掉的：
  - #23 不改 RunLogos：RunLogos 整段替换 SessionStart 是为了在 Windows 上只保留一个安全入口，属于有意设计；只在 OpenLogos 侧把它的 launcher 认作等价托管条目（用户确认的方向）。
  - #23 不改 PostToolUse / Stop 等其他事件的识别，也不处理 `$CLAUDE_PROJECT_DIR` 与 `${CLAUDE_PROJECT_DIR}` 两种写法的既有迁移（那是封闭表现行的历史行迁移，按设计进行）。
  - #21 不删除「S39 场景 CREATE canonical 模板」本身：新建场景文档时它仍有用，只改其适用条件。
  - #25 不调整 vitest 入口的字符数上限：上限是估计值，E2BIG 回退是兜底；与 jest、Java 入口保持同一做法。

## 变更类型
设计级（修改功能规格 §2.105.4 托管识别封闭表与 §2.112 vitest 入口模板；技能文档与方法论规范同步；CLI 行为只在 SessionStart 遇到宿主 launcher 时变化）

## 变更范围
- 影响的需求文档：`logos/resources/prd/1-product-requirements/core-01-requirements.md` —「Windows Git Bash 前提与 PowerShell 宿主需求 > 托管识别要求」第 2 条：RunLogos launcher 不再一律是用户条目，launcher 文件在场时是宿主等价行（写 delta 时核对发现该条同样明文列出 launcher，与评审 proposal-r1 F3 同类）
- 影响的功能规格：`logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` —
  - §2.105.4 托管识别封闭表：删除「RunLogos 注册的 launcher 属于用户条目」的例子；SessionStart 增加第三类「宿主等价行」（`node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`，按命令全文逐字比较，仅限无 matcher 分组），写明三条规则：① 仅当 `<项目根>/.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是一个存在的普通文件时才视为已注册，文件不存在时该行按用户条目保留、标准分组照常追加或保留；② 不参与「改写为现行行」，原样保留；③ 收敛时优先于现行行与历史行被保留，删除其余托管条目，不受「保留第一条的位置」约束；
  - §2.112（按清单选测试文件）中 vitest 入口的启动失败处理补 E2BIG 回退
- 影响的业务场景：`core-S01-cli-init.md`「S01 Claude hook 托管识别封闭表与 Git Bash 前提提示时序」的「成功后置条件」与 EX-HB-S01-2；`core-S08-sync-ai-tools.md` 的 EX-HB-S08-5（这三处同样明文把 launcher 列为用户条目，改为按 launcher 文件是否在场分两种响应）；S13 场景步骤不变
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的方法论规范：
  - `spec/pretooluse-guard.md` — 「托管识别封闭表」与「幂等注册」两段：删除 launcher 属于用户条目的例子，补宿主等价行及上述三条规则；
  - `spec/test-results.md` — 「Node 入口（vitest）」代码块的 `run()` 与入口说明补 E2BIG 回退；
  - `spec/change-management.md` — 「场景 CREATE 结构完整性生产门与合并纵深防御 > 生产端完成条件」：把条件「`baseline_closure` 含 `category: scenario, mode: CREATE` 目标」改为与技能相同的「delta 新建场景文档」，删去对已不存在的 `spec/baseline-closure.md` §17 的引用，改为指向 change-writer 技能「S39 场景 CREATE canonical 模板与结构 lint 收据」一节（评审 proposal-r1 F2）
- 影响的技能：`skills/change-writer/SKILL.md` — 删除「S39：按触达目标形成规格闭包（baseline-on-touch）」一节；「S39 场景 CREATE canonical 模板与结构 lint 收据」的适用条件改为「delta 新建场景文档（目标场景文档不存在、以 ADDED 产出完整文档）」
- 影响的测试规格：`core-S01-test-cases.md`（新增 UT-S01-150：封闭表识别宿主等价行；UT-S01-148 的 ② 注明「项目中没有 launcher 文件」，预期不变）、`core-S08-test-cases.md`（新增 UT-S08-101：存在宿主 launcher 行与 launcher 文件时 sync 不重复追加、已重复时收敛为只留 launcher；有 launcher 行但没有 launcher 文件时 launcher 行按用户条目保留、照常追加标准分组）、`core-S09-test-cases.md`（新增 UT-S09-553：change-writer 技能不再要求 `baseline_closure`）、`core-S13-test-cases.md`（新增 UT-S13-470：vitest 入口收窄启动遇 E2BIG 时执行一次原测试命令）；安装态 smoke `core-smoke-test-cases.md`（SMOKE-core-446 起）
- 影响的部署方案：`core-01-deployment-plan.md` — 新增「OpenLogos 0.16.42 本机测试环境发布（fix-hook-skill-vitest-e2big）」
- 影响的代码：`cli/src/lib/claude-hook-registry.ts`（SessionStart 宿主等价行）；`cli/test/` 中对应用例；升版 0.16.42 与 CHANGELOG；安装态 smoke runner

## 部署影响
- 是否需要部署：是
- 部署原因：三处改动都随全局包分发（CLI 的 hook 注册、技能文档、规范模板），升到 0.16.42 后用户项目经 `openlogos sync` 才能拿到
- 影响环境：test
- 是否涉及数据迁移：否
- 是否需要回滚预案：是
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
    reason: "不改结果文件、验收历史与配置格式"
  compatibility:
    status: none
    reason: "SessionStart 没有宿主 launcher 行、或有 launcher 行但没有 launcher 文件的项目行为不变（后者照常追加标准分组，阶段横幅不会消失）；launcher 行与文件都在时由「追加重复条目」改为「保留 launcher」，只减少重复执行；vitest 入口只在原本会以 1 退出的 E2BIG 启动失败时改为执行原测试命令"
  security_privacy:
    status: none
    reason: "不新增网络访问与写入路径；宿主等价行只按完整命令字符串精确识别"
  public_release:
    status: none
    reason: "只部署到本机 test 环境，不 npm publish、不打 tag；公开发布另行决定"
  external_commitment:
    status: none
    reason: "宿主等价行是与 RunLogos 的既有约定（其 HOOK_COMMAND 常量），不对外新增承诺"
decisions:
  - id: C01
    category: compatibility
    source: user
    choice: "#23 在 OpenLogos 侧把 RunLogos 的 SessionStart launcher 认作等价托管条目（保留原样、不追加、不改写），不改 RunLogos"
    reason: "用户 2026-12-04 确认按推荐方向；RunLogos 整段替换是为在 Windows 上只保留一个安全入口"
  - id: C02
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），按通用方案 scripts/deploy-local.mjs 本机全局安装 0.16.42；回滚以部署后 data.previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 取证"
    reason: "env show test：deploy.mode=script、script=scripts/deploy-local.mjs，current_ref=8dc963b6（非 null）；smoke 有默认 dispatcher scripts/run-smoke.js；四项均有已合并依据"
unresolved: []
defaults:
  - id: C03
    category: compatibility
    choice: "宿主等价行仅在 SessionStart 无 matcher 分组中、按命令全文逐字识别，且仅当 <项目根>/.claude/openlogos/bin/openlogos-phase-launcher.cjs 是存在的普通文件时视为已注册；此时它不改写为现行行，收敛时优先保留（位于其所在位置），删除其余托管条目，不受「保留第一条」约束。launcher 文件不存在时该行按用户条目保留，标准分组照常追加或保留"
    reason: "评审 proposal-r1 F1：launcher 文件只由 RunLogos 部署且不入库，没有 RunLogos 的克隆若无条件认定会丢失阶段横幅；F3：宿主等价行与现行迁移、「保留第一条」两条规则的关系必须写明。文件在场时宿主的选择优先，这也修复了本仓已经出现的重复状态"
  - id: C04
    category: acceptance
    choice: "#25 的 E2BIG 断言沿用 0.16.41 jest 入口的构造：PATH 上的假 select-tests 给出低于入口字符上限、但超过系统启动上限的文件列表；Windows 上不构造该分支"
    reason: "与 jest、Java 入口的同类断言一致，并在 macOS 与 Linux 上都能真实触发 E2BIG"

```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：UT-S13-470 的 E2BIG 分支只在非 Windows 上构造（Windows 的启动上限与报错码不同）
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S01
    reason: "新增 UT-S01-150（封闭表识别宿主等价行）"
  - id: S08
    reason: "新增 UT-S08-101（sync 遇到宿主 launcher 不重复追加）"
  - id: S09
    reason: "新增 UT-S09-553（change-writer 技能不再要求 baseline_closure）"
  - id: S13
    reason: "新增 UT-S13-470（vitest 入口 E2BIG 回退）"
```

## 变更概述
三个互不相关的小缺陷合成一个提案，各成一片，升 0.16.42 并部署到本机 test：

- **#23**：SessionStart 的托管识别封闭表增加第三类「宿主等价行」——RunLogos 写入的 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`，并删除现行规格中「它属于用户条目」的例子。只有 launcher 文件确实存在时，`sync` 才视其为已注册、原样保留、不再追加标准分组，已经重复的项目收敛为只留 launcher；launcher 文件不存在（没有 RunLogos 的克隆）时行为与现在相同，照常追加标准分组，阶段横幅不会消失。没有 launcher 行的项目行为不变。
- **#21**：删除 change-writer 技能中已废止的「S39：按触达目标形成规格闭包」一节，「S39 场景 CREATE canonical 模板」的适用条件改为「delta 新建场景文档」；`spec/change-management.md` 中同一条件同步改写，并删去对已不存在的 `spec/baseline-closure.md` §17 的引用。
- **#25**：vitest 入口在收窄启动被系统以 E2BIG 拒绝时，去掉选中文件变量、执行一次原测试命令，与 jest、Java 入口一致。
