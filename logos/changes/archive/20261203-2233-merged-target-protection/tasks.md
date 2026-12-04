# 实现任务

## [delta] 规格变更
- [x] 产出 delta 文件到 `deltas/prd/1-product-requirements/core-01-requirements.md` — 新增「合并目标保护需求（merged-target-protection）」与 AC-MERGED-TARGET 验收条件
- [x] 产出 delta 文件到 `deltas/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` — 新增 §2.123「合并目标保护与漂移自愈」；修改 §2.69.4 增量修正的拒绝边界 ③ 与合并基线字段
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/2-scenario-implementation/core-S09-change-management.md` — 新增「S09 合并目标漂移的拦截与自愈」小节
- [x] 产出 delta 文件到 `deltas/spec/pretooluse-guard.md` — 新增「合并目标」判定规则（Claude Code、ZCode / Qoder / WorkBuddy 拒绝；Cursor 与 Bash 事后报告）
- [x] 产出 delta 文件到 `deltas/spec/cli-json-output.md` — `merge` 与 `status` 的新增字段
- [x] 产出 delta 文件到 `deltas/spec/change-management.md` — 合并后只改 delta、漂移自愈与 `--restore-drift`
- [x] 产出 delta 文件到 `deltas/spec/agents-md.md` — 生成指令补「合并后改规格只改 delta」
- [x] 产出 delta 文件到 `deltas/skills/change-writer/SKILL.md`、`deltas/skills/merge-executor/SKILL.md`、`deltas/skills/code-implementor/SKILL.md`（含英文版）— 合并后改规格只改 delta
- [x] 产出 delta 文件到 `deltas/test/` 下对应测试用例文档 — 合并基线、增量修正漂移处理、guard 合并目标判定、status 字段的 UT/ST
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` — 新增 0.16.43 本机测试环境发布
- [x] 产出 delta 文件到 `deltas/test/smoke/core-smoke-test-cases.md` — 新增 0.16.43 安装态 smoke

## [code] 代码实现

- [x] 切片1：可采用漂移的自动采用与 status 同判——cli/src/lib/merge-baseline.ts 在首次合并与增量修正成功时为每个目标以 git hash-object -w 记 after.git_blob（非 git 或失败记 null，读回以 after_sha256 复核，旧记录缺字段照常可读）；merge-amend.ts 新增按摘要是否变化区分的只读漂移分类（摘要已变：基线 before 或空前态 + 当前 delta 经 composeTargetBytes 合成比对，before 不可读计为不可采用；摘要未变：漂移一律不可采用、不读 before），拒绝边界 ③ 只对不可采用漂移以 MERGE_AMEND_DRIFT 拒绝（message 提示 --restore-drift），可采用目标不写入、计入 amendments[].drift.adopted 与 merge 输出 drift 字段，after_sha256 / after.git_blob 记当前字节；status.ts 的 spec_amend 投影复用同一分类，新增 drift_adoptable / drift_blocked，全部可采用时 blocked_reason 为 null，文本输出给出漂移提示行；同步 UT/ST + reporter。删后续自检：只做本片时，自动采用与 status 投影端到端可观察（宿主读 status 后普通 merge 即可通过可采用漂移），owned 用例不依赖 --restore-drift 与 guard，可独立过 checkpoint（覆盖 UT-S09-554、UT-S09-555、UT-S09-556、UT-S11-121）
- [x] 切片2：merge --restore-drift 与写回前态安全——cli/src/commands/merge.ts 新增 --restore-drift，在摘要短路之前处理（无漂移且摘要相等 already-merged；无漂移摘要已变 amended；有不可采用漂移 drift-restored）；merge-amend.ts 制作补丁 reviews/drift/<修正序号>/<目标路径>.<sha 前 12 位>.patch（不覆盖，内容为合并后内容到当前内容的差异，不可得时存全文），修正记录 drift.restored / patches；合并后内容按 after.git_blob → 以未变 delta 重建（before 不可读跳过）→ git 暂存区与 HEAD 的顺序取得，摘要未变且四种来源都不可用时以 MERGE_AMEND_BASELINE_UNREADABLE 零副作用拒绝；提交顺序按 §2.69.4.3 第 6a～9a 步：清标记前对待写目标与自动采用目标做只读预检，cli/src/lib/baseline-apply.ts 接受预期前态与自动采用目标只读复核项，部分提交时保留外部编辑、逐个回滚仍等于新字节的已写目标且不因未知态中止，SPEC_MERGED 不写入；返回 MERGE_AMEND_DRIFT_CHANGED，data 含 stage、changed_targets、markers_touched（实际删除计数是否大于零）、invalidated_markers（实际清除且结束时仍缺失的标记），partial-commit 另含 rolled_back / unchanged_external / unconfirmed；测试接缝只在测试中可用；同步 UT/ST + reporter。删后续自检：依赖切片1的分类（已在前），不依赖 guard；只做到本片时漂移可存补丁后按 delta 还原、并发保存不被覆盖，端到端可观察，可独立过 checkpoint（覆盖 UT-S09-557、UT-S09-558、UT-S09-559、UT-S09-560、UT-S09-561、UT-S09-566、UT-S09-567）
- [x] 切片3：写入时拦截与提示、生成指令及 0.16.43 安装态闭环——plugin/bin/guard-check 与 plugin-zcode/runtime/hook-runtime.js、plugin-qoder/hooks/runtime.cjs、plugin-workbuddy/hooks/runtime.cjs 的 decideGuard：活跃提案有可解析的 SPEC_MERGED.merge_baseline 且未归档时，Edit / Write / MultiEdit / NotebookEdit 写合并目标拒绝，原因中的 delta 路径按 DELTA_TO_RESOURCE 反向映射为 logos/changes/<slug>/deltas/<类别>/…（zh / en 逐字）；plugin/bin/guard-post-check.cjs 在 Bash 后、plugin-cursor/hooks/runtime.cjs 在 afterFileEdit / afterShellExecution 中报告漂移的合并目标与 --restore-drift 办法；cli/src/commands/init.ts 在「行为约束」中「保护范围配置」之后生成「合并之后改规格」一条（三种视图、zh / en，sync 幂等），技能副本随包；共用测试向量含根 spec 与 logos/resources 资源目标；端到端 ST-S09-224；升版：先确认 cli/package.json 为 0.16.42、npm view @miniidealab/openlogos@0.16.43 返回 E404，再以 node cli/scripts/bump-version.mjs 0.16.43 升版（禁止手改）并按部署方案新增 CHANGELOG ## [0.16.43]；smoke 闭环：新增 runner scripts/smoke-merged-target-protection.js，由 scripts/run-smoke.js 按 smoke-*.js 发现，显式分派 SMOKE-core-449～451，经既有 reporter 写 logos/resources/verify/smoke-results.jsonl，环境变量前缀 OPENLOGOS_MTP_，完成后跑 smoke 覆盖预检；同步 UT/ST + reporter。删后续自检：本片为最后一片，依赖切片1、2 的 merge 行为（已在前）；guard 与生成指令是一条完整的「写入时防护」能力线，与端到端用例、安装态验收一起闭环，做完可观察到直接写主文档被拒并给出可合并的 delta 路径（覆盖 UT-S09-562、UT-S09-563、UT-S09-564、UT-S09-565、ST-S09-224、SMOKE-core-449、SMOKE-core-450、SMOKE-core-451）

## [deploy] 部署任务
- [x] 按已合并部署方案「OpenLogos 0.16.43 本机测试环境发布（merged-target-protection）」以 `openlogos deploy --env test --channel proposal` 部署本机全局 0.16.43，读回版本、制品身份与回滚身份，并在本仓执行一次 `openlogos sync` 读回托管副本
