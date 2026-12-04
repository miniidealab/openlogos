# 变更提案：merged-target-protection
> 来源需求：openlogos #26 v0

> module: core | created: 2026-12-04
> 来源需求：openlogos #26 v0

## 变更原因
来源：Team 需求池 openlogos #26（合并目标保护：合并后主文档漂移的防护与自愈支持）；配套 RunLogos #60（合并目标漂移三级自愈）的第 ②、③ 级以本提案的能力为前置。

**事故经过（2026-12-04，test-runners-jest-junit 处置 code-r1）**：评审 finding 要改规范模板，AI 把修复同时写进本提案的 delta 与已合并的主文档 `spec/test-results.md`（经 Bash 脚本写入，绕过了 PreToolUse）。两边内容逐字相同，都是对的。triage 完成后 driver 发现 delta 在合并后变化，准备增量合并（`openlogos merge --amend`）；`cli/src/lib/merge-amend.ts` 的拒绝边界 ③ 比对主文档当前 sha256 与 `SPEC_MERGED.merge_baseline.targets[].after_sha256`，不符即抛 `MERGE_AMEND_DRIFT`「不做三方合并；请人工核对漂移文件后另立新提案」，提案停在 `spec-amend-unavailable`。能恢复，只是因为 AI 手里正好有反向补丁。

**三个缺口**：

1. **边界不清**：合并之后，`merge_baseline.targets` 列出的文件（不只 `logos/resources/`，也包括根目录 `spec/`、`skills/` 等 delta 目标）只能经增量合并改动，但 guard 不认识这份清单。Claude Code 的 `plugin/bin/guard-check` 与 ZCode / Qoder / WorkBuddy 运行时中的 `decideGuard` 都只按有无活跃提案放行；RunLogos 派活说明只写了不得改 `logos/resources/` 下的正式规格。
2. **发现太晚**：漂移要到增量合并时才在拒绝边界 ③ 被发现，此前没有任何提示；`openlogos status` 也不显示。
3. **无法自愈**：`SPEC_MERGED` 只记合并后内容的 sha256，没存内容本身。即使漂移的改动与新 delta 的合并结果完全相同（这次的情况），也只能停下；delta 没变、只有主文档被改时，工具也无从还原。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 合并基线（`cli/src/lib/merge-baseline.ts`）已经为每个目标存合并前内容的 git blob（`before.git_blob`，`gitWriteBlob` / `readBaselineBefore`）；本提案只为合并后内容加一个同形的 `after.git_blob`，读写原语复用。
  - 增量合并（§2.69.4，`merge-amend.ts`）已经「以基线 before + 当前 delta 重新合成每个目标」。主文档是否已等于按新 delta 合并的结果，用同一次合成结果比较即可判定，不新建合成逻辑。
  - guard 已有按路径判定、给出拒绝原因的框架（bash `guard-check` 与 JS `decideGuard` 共用测试向量）；本提案只加一条「合并目标」规则，复用既有的路径归一化与提示输出。
  - Bash 写入的事后检查（`guard-post-check.cjs`）与 Cursor 的 `afterFileEdit` / `afterShellExecution` 事后报告已存在；漂移报告接入同一出口。
  - 生成指令（`spec/agents-md.md`）与 change-writer / merge-executor 技能已有「合并后流程」段落，加一条规则即可。
- 为什么不能更小：只做自愈不做拦截，漂移照样发生、每次都要靠工具事后收拾；只做拦截不做自愈，Bash 写入、宿主不支持 preToolUse（Cursor）与历史已漂移的提案仍会停下。不存合并后内容，在合并后内容无法从现有输入（基线 before 或空前态 + 当前 delta）重建并通过 after_sha256 核验时——典型是 delta 已在合并后变化、需要为直接改动制作精确补丁——就无从还原或制作补丁。用户确认合成一个提案（2026-12-04）。
- 本提案主动砍掉的：
  - 不做三方合并：漂移内容与新合并结果不同时，只存补丁、按 delta 还原，由评审决定补丁的去留（RunLogos #60 第 ③ 级），不自动合并文本。
  - 不改 RunLogos：driver 的派活说明、交付时纠正与对新选项的调用属于 RunLogos #60。
  - 不为升级前已合并、没有 `after.git_blob` 的提案回填；它们需要还原时按 C09 的唯一恢复顺序取得合并后内容（先以未变的 delta 重建并以 after_sha256 核验，再找 git 暂存区与 HEAD），C09 的四步都不可用时才拒绝并说明原因。
  - Cursor 不新增 preToolUse 接线（`spec/cursor-plugin.md` 的既有非目标），只在既有事后报告中提示。Codex、OpenCode 没有 guard 写入判定，本提案不新建。

## 变更类型
需求级（新增「合并目标保护」需求与验收条件；功能规格新增一节并修改 §2.69.4 增量修正的拒绝边界；CLI `merge` 新增选项与 `status` 新增字段；guard 新增一条判定规则）

## 变更范围
- 影响的需求文档：`logos/resources/prd/1-product-requirements/core-01-requirements.md` — 新增「合并目标保护需求（merged-target-protection）」，验收条件前缀 AC-MERGED-TARGET
- 影响的功能规格：`logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` — 新增 §2.123「合并目标保护与漂移自愈」；修改 §2.69.4（增量修正）拒绝边界 ③ 的行为（可采用的漂移自动采用、`--restore-drift`）与合并基线字段
- 影响的业务场景：`core-S09-change-management.md` — 新增「S09 合并目标漂移的拦截与自愈（merged-target-protection）」小节（步骤与异常分支）；如合并基线与 status 的时序有对应场景文档，一并补充
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的方法论规范：`spec/pretooluse-guard.md`（新增「合并目标」判定规则，含 Claude Code、ZCode / Qoder / WorkBuddy 与 Cursor 事后报告）；`spec/cli-json-output.md`（`merge` 新增 kind `drift-restored` 与错误码 `MERGE_AMEND_DRIFT_CHANGED`，`status` 的 `spec_amend` 投影新增可采用 / 不可采用目标字段）；`spec/change-management.md`（合并后只改 delta）；`spec/agents-md.md`（生成指令补规则）；必要时 `spec/qoder-plugin.md`、`spec/workbuddy-plugin.md`、`spec/cursor-plugin.md` 中对应的判定清单
- 影响的技能：`skills/change-writer/SKILL.md`、`skills/merge-executor/SKILL.md`、`skills/code-implementor/SKILL.md`（中英文与插件副本同步）——合并后改规格只改 delta
- 影响的测试规格：S09（合并基线与增量修正）、S01 / S08 或 guard 所属场景（guard 判定）、S11（status 字段）的测试用例文档；安装态 smoke
- 影响的部署方案：`core-01-deployment-plan.md` — 新增 0.16.43 本机测试环境发布
- 影响的代码：`cli/src/lib/merge-baseline.ts`、`merge-direct.ts`、`merge-amend.ts`（含 `deriveSpecAmend` 的漂移分类）、`baseline-apply.ts`（预期前态）、`cli/src/commands/merge.ts`（选项与 drift-restored 结果）、`cli/src/commands/status.ts`；`plugin/bin/guard-check`、`plugin/bin/guard-post-check.cjs`；`plugin-zcode/runtime/hook-runtime.js`、`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-cursor/hooks/runtime.cjs`；生成指令与托管副本；升版与 CHANGELOG；安装态 smoke runner

## 部署影响
- 是否需要部署：是
- 部署原因：CLI（merge / status）、guard 与各宿主运行时、生成指令与技能都随全局包分发，升版后经 `openlogos sync` 到达项目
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
    reason: "SPEC_MERGED 的合并基线只新增可选字段 after.git_blob（git 对象库中的 blob，不占工作区），旧记录照常可读；不改结果文件与验收历史"
  compatibility:
    status: required
    reason: "merge --amend 遇到漂移的默认行为由「一律拒绝」改为「可无损采用时自动采用」；guard 在合并后到归档前拒绝直接写合并目标，会改变 AI 在 code / review 阶段的可写范围"
  security_privacy:
    status: none
    reason: "不新增网络访问与凭据；补丁只写在提案目录内"
  public_release:
    status: none
    reason: "只部署到本机 test 环境，不 npm publish、不打 tag；公开发布另行决定"
  external_commitment:
    status: none
    reason: "merge / status 的 JSON 新增字段按 cli-json-output 的增量兼容规则发布，不改既有字段"
decisions:
  - id: C01
    category: product
    source: user
    choice: "#26 的三层（合并基线存内容、增量合并自愈与 status 提示、guard 当场拦截与生成指令）合成一个提案"
    reason: "用户 2026-12-04 决定合成一个做"
  - id: C02
    category: compatibility
    source: user
    choice: "当场拦截覆盖 Claude Code 的 guard-check 与 ZCode / Qoder / WorkBuddy 的 JS decideGuard；Cursor 没有 preToolUse，只在既有 afterFileEdit / afterShellExecution 事后报告中提示"
    reason: "用户 2026-12-04 选择 Claude Code + 全部 JS 宿主"
  - id: C03
    category: compatibility
    source: user
    choice: "增量合并遇到漂移、且主文档当前内容已等于按新 delta 合并的结果时，默认自动采用（无需选项），更新合并记录并在 amendment 中记下；其余漂移需显式 --restore-drift 才还原"
    reason: "用户 2026-12-04 选择默认自动采用；采用不丢任何内容，符合「不 block、自愈」"
  - id: C04
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），按通用方案 scripts/deploy-local.mjs 本机全局安装 0.16.43；回滚以部署后 data.previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 取证"
    reason: "env show test：deploy.mode=script、script=scripts/deploy-local.mjs，current_ref 非 null；smoke 有默认 dispatcher scripts/run-smoke.js；四项均有已合并依据"
unresolved: []
defaults:
  - id: C05
    category: compatibility
    choice: "status 的 spec_amend 投影与 merge 共用同一只读漂移分类（评审 proposal-r1 F1）：逐个漂移目标以「基线 before（首次 CREATE 为空前态）+ 当前 delta」重新合成，当前字节等于合成结果的为可采用，其余为不可采用。全部漂移都可采用、且其余准入条件（CREATE 撤回、原型变化、基线可读）都满足时，投影给出 pending: true、blocked_reason: null，宿主照常调用普通 merge 并成功；有不可采用的漂移时仍为 blocked_reason: drift，并新增字段分别列出可采用与不可采用的目标"
    reason: "deriveSpecAmend 现按「任何偏离 after_sha256」给出 drift，RunLogos spec-amend.js 见到即停止，根本走不到自动采用；两处必须同源"
  - id: C06
    category: compatibility
    choice: "--restore-drift 在 delta 摘要短路之前处理（评审 proposal-r1 F2、proposal-r2 F2）。按两个条件分三种结果：① 无漂移且 delta 摘要等于记录摘要——already-merged，零写入；② 无漂移且摘要已变——与不带选项的调用相同，执行普通增量修正，返回 amended、写回新合成的目标字节并记下新摘要；③ 有漂移——发生写回时，merge 结果为新的 kind drift-restored，列出写回的目标、生成的补丁与失效的验收标记——失效集合与增量修正相同（AMEND_INVALIDATED_MARKERS：DEPLOY_DONE、SMOKE_FAIL、SMOKE_PASS、VERIFY_FAIL、VERIFY_PASS），并追加一条修正记录；delta 同时变化时与增量修正在同一事务中完成。同一夹具上依次验证普通调用零写入、首次还原真实写回、再次还原幂等（零写入）；另以「只改 delta、主文档仍等于上次合并结果」的夹具带 --restore-drift 调用，核对返回 amended、目标字节等于新合成结果、合并记录的摘要已更新"
    reason: "merge.ts 在 already-merged 时直接结束、承诺零写入与空的失效标记；真实写回必须有自己的结果形态与标记处置"
  - id: C07
    category: compatibility
    choice: "补丁按目标与内容版本各自独立保存（评审 proposal-r1 F3）：reviews/drift/<修正序号>/<目标路径>.<该次直接编辑后内容 sha256 前 12 位>.patch；已存在同名文件时不覆盖（同名意味着同一内容，直接复用）；修正记录逐目标引用补丁路径。验收：同一目标先后两次不同的直接编辑各自还原，最后能分别读回两份补丁"
    reason: "同一提案可多次修正，单一路径会让第二次还原覆盖或卡住第一次的证据"
  - id: C08
    category: compatibility
    choice: "制作补丁时读取的目标 sha256 作为预期前态传给落盘原语（cli/src/lib/baseline-apply.ts），准备写入与提交时都与它比对（评审 proposal-r1 F4、proposal-r2 F4），分两种情形：① 首个目标写入之前发现不符——停止整次写回、零写入、保留新编辑，返回新错误码 MERGE_AMEND_DRIFT_CHANGED 并写明目标；② 已写入部分目标后，后一个目标在提交前发生变化——不覆盖它（保留外部编辑），对已写入且当前仍等于本次写入字节的目标逐个回滚到写入前字节；当前字节既非写入前也非本次写入的目标不动、不中止其余目标的回滚，在结果中列出；SPEC_MERGED 是最后写入的提交边界，部分提交时不写入，修正记录保持原样；验收标记按已写目标的回滚结果决定（评审 proposal-r3 F4）——所有已写目标都确认回到调用前字节时验收标记不变；任一已写目标无法确认回到调用前字节时保留现场与原合并记录，使验收标记失效（失效集合与增量修正相同：AMEND_INVALIDATED_MARKERS），因为此时无法证明主文档仍是验收时的状态；返回 MERGE_AMEND_DRIFT_CHANGED，列出 rolled_back、unchanged_external、无法确认的目标与 invalidated_markers。验收：① 在制作补丁与落盘准备之间插入一次保存，核对新编辑仍在、合并记录未变化；② 两个目标 A、B，在 A 已写、B 未写时保存 B，核对 B 为外部编辑、A 已回滚到写入前、合并记录与验收标记均未变化；③ 调用前存在 VERIFY_PASS，A 写入后又被改成第三种内容、随后提交 B 时发现 B 也已变化，核对 A、B 的外部内容都保留、合并记录未变、VERIFY_PASS 已失效且结果中列出 A 与失效标记"
    reason: "落盘原语现在准备写入时重新采样 oldSha256，会把补丁之后的新编辑当作旧值覆盖掉；现有恢复函数遇到既非旧哈希也非新哈希的目标即返回，不再回滚其余已写目标，部分提交会留下半写状态"
  - id: C09
    category: compatibility
    choice: "还原所需的合并后内容按以下顺序取得，前一种可用即不再往下（评审 proposal-r1 F5）：① after.git_blob（读回后以 after_sha256 复核）；② 当前 delta 摘要等于记录摘要时，用既有合成器 composeTargetBytes 重建——首次 MODIFY 用可读且复核通过的基线 before，首次 CREATE 用空前态——重建字节命中 after_sha256 才采信；③ git 暂存区与 HEAD 中哈希相符的版本；④ 都不可用时拒绝并说明。补丁的「合并后内容」取自同一来源；都不可用时补丁存当前内容全文"
    reason: "旧记录没有 after.git_blob 时，未变的 delta 本身就足以重建合并后字节（评审在归档 20261127-0642-smoke-manual-acceptance 上实测 SHA-256 命中），不应先依赖暂存区或 HEAD"
  - id: C10
    category: compatibility
    choice: "guard 的合并目标判定只在活跃提案存在 SPEC_MERGED 且尚未归档时生效；目标清单只取 SPEC_MERGED.merge_baseline.targets[].path；拒绝原因给出按 delta 类别表（DELTA_TO_RESOURCE）反向映射得到的 delta 文件路径（如 logos/resources/test/x.md 对应 logos/changes/<slug>/deltas/test/x.md，评审 delta-r1 F5）并说明由增量合并落盘；CLI 自身的 merge / amend / archive 不经工具调用，不受影响"
    reason: "只拦本提案已合并的目标，避免误拦"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无（各宿主运行时的判定以测试向量在本机执行）
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S09
    reason: "合并基线、增量修正的漂移处理与 guard 的合并目标判定"
  - id: S11
    reason: "status 显示合并目标漂移"
```

## 变更概述
合并之后，合并目标只能经增量合并改动。本提案分三层防止并收拾「直接改了已合并的主文档」：

- **记下来**：合并与增量修正时，每个目标除合并后 sha256 外，再把合并后内容存成 git blob（`after.git_blob`）。
- **能自愈**：增量合并遇到漂移时，主文档若已等于按新 delta 合并的结果，默认自动采用（不丢内容）；status 的 `spec_amend` 投影用同一判定，这类漂移不再显示为受阻（C05）。其余漂移可用 `--restore-drift` 先把直接改动按内容版本存为独立补丁、再以补丁时的前态为预期按 delta 写回，前态变化即停止（C07、C08）；delta 没变、只有主文档被改时也能还原，写回有自己的结果形态并使验收标记失效（C06）。旧记录缺合并后内容时先用未变的 delta 重建（C09）。
- **当场拦**：合并后到归档前，Claude Code 的 guard 与 ZCode / Qoder / WorkBuddy 运行时拒绝直接写合并目标，提示改 delta；Bash 写入与 Cursor 由事后检查报告漂移；生成指令与技能写明「合并后改规格只改 delta」。

升版 0.16.43 并部署到本机 test。RunLogos #60 的第 ②、③ 级以本提案的 `--restore-drift` 与自动采用为前置。
