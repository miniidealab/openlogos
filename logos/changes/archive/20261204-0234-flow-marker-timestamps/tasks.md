# 实现任务

## [delta] 规格变更
- [x] 产出 delta 文件到 `deltas/prd/1-product-requirements/core-01-requirements.md` — 新增 AC-PLAN-APPROVED-AT-04～05、AC-SPEC-MERGED-START-01～03 与 0.16.44 安装态一条（AC-PLAN-APPROVED-AT-01～03 不变）
- [x] 产出 delta 文件到 `deltas/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` — 新增 §2.124「流程标记的时间字段」；修改 §2.120.7、§2.120.8
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/2-scenario-implementation/core-S09-change-lifecycle.md` — 修改「S09 放行『批准方案』门时写入批准时间」的 EX-9.72 与追溯，新增「S09 合并写入开始时间」
- [x] 产出 delta 文件到 `deltas/spec/flow-spec.md` — `PLAN_APPROVED` 写入方内容约定
- [x] 产出 delta 文件到 `deltas/spec/change-management.md` — `PLAN_APPROVED` 载体一节补写入方约定
- [x] 产出 delta 文件到 `deltas/spec/cli-json-output.md` — 「SPEC_MERGED 结构」加 `started_at`
- [x] 产出 delta 文件到 `deltas/test/core-S24-test-cases.md` — 新增带原型确认信息的写入带时间并保留已有时间的用例（UT-S24-37～41 不变）
- [x] 产出 delta 文件到 `deltas/test/core-S09-test-cases.md` — 新增 `SPEC_MERGED.started_at` 用例（默认环境真实 CLI，有 delta 与无 delta 首次合并）；修改 UT-S09-541 的允许差异（C07 前置修复）
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` — 新增 0.16.44 本机测试环境发布
- [x] 产出 delta 文件到 `deltas/test/smoke/core-smoke-test-cases.md` — 新增 0.16.44 安装态 smoke

## [code] 代码实现

- [x] 切片1（C07 独立追溯的前置修复，不挂 #24 验收条件）：UT-S09-541 生成指令基准比较——cli/test/s09-layered-tier-switch.test.ts 在与 0.16.36 基准（test/golden/s09-instructions-0.16.36-launched-zh.*，不改）比较前，除既有简易档一段外再去掉 0.16.43 在「行为约束」新增的「合并之后改规格」一条（中英文同一定位方式，定位文本取自 cli/src/commands/init.ts 生成内容）；只改测试，不改随包代码；同步 reporter。删后续自检：只做本片时，UT-S09-541 在当前生成指令上即可转绿，与后两片无任何依赖，可独立过 checkpoint；可观察结果是生成指令回归由红转绿（覆盖 UT-S09-541）
- [x] 切片2：带原型确认信息的批准记录写入时间——cli/src/lib/ui-provenance.ts writePlanApprovedMarker 带 provenance 的分支写 {ui_prototype_rendered, pages, hashes, approved_at[, requested_at]}：已有标记为 JSON 对象且 approved_at 可被 parseStrictTimestampMs 解析则沿用，否则取写入时刻；合法且不晚于最终 approved_at 的旧 requested_at 保留；不写 schema；改写前按读取结果分三种——文件不存在、已读出但内容无效（空、非 JSON、非对象）按无旧时间写入，文件存在但读取失败（EACCES 等）抛错、写入次数为零、原字节不变（为测试提供只在测试中使用的文件读写注入）；不带 provenance 的分支（next --auto）行为不变，UT-S24-37～41 继续成立；同步 UT + reporter。删后续自检：只依赖既有读取函数，不依赖切片3；只做本片时写入函数的契约端到端可观察（调用后读回文件），owned 用例可独立过 checkpoint（覆盖 UT-S24-42、UT-S24-43、UT-S24-44、UT-S24-45、UT-S24-46、UT-S24-47）
- [x] 切片3：合并开始时间与 0.16.44 安装态闭环——cli/src/commands/merge.ts 在命令入口、任何检查之前取一次时钟作为 started_at，传入 runDirectMerge → cli/src/lib/merge-direct.ts mergeDirect，merge_complete 记录在 completed_at（准备记录时另取一次时钟）旁写 started_at，有无 delta 的首次合并都写；增量修正与 --restore-drift 经 ...plan.record 沿用旧值、旧记录不补；already-merged 不写；旧回归测试模式的 no_delta_spec_complete 不改；时钟只在测试中可注入（UT-S09-572），记录落盘后清理失败沿用 baseline-apply.ts 既有测试故障点（UT-S09-571）；同步 UT/ST + reporter。升版：先确认 cli/package.json 为 0.16.43、npm view @miniidealab/openlogos@0.16.44 返回 E404，再以 node cli/scripts/bump-version.mjs 0.16.44 升版（禁止手改）并新增 CHANGELOG ## [0.16.44]；升版后、部署前跑全量 npm test、lint、tsc、build 必须全绿。smoke 闭环：新增 runner scripts/smoke-flow-marker-timestamps.js，由 scripts/run-smoke.js 按 smoke-*.js 发现，显式分派 SMOKE-core-452～453，经既有 reporter 写 logos/resources/verify/smoke-results.jsonl，环境变量前缀 OPENLOGOS_FMT_，夹具按部署方案与 smoke 规格（lifecycle 直接设 launched、建测试规格登记 UT-S01-01、两份提案以「## 复用测试 ID」引用、命令显式带 fmt-a / fmt-b），完成后跑 smoke 覆盖预检。删后续自检：本片为最后一片；不依赖切片2（ST-S09-225 与 SMOKE-core-453 只用 next --auto 首次批准的既有行为），也不依赖切片1；做完可观察到真实 CLI 合并后 SPEC_MERGED 带 started_at，可独立过 checkpoint（覆盖 UT-S09-568、UT-S09-569、UT-S09-570、UT-S09-571、UT-S09-572、ST-S09-225、SMOKE-core-452、SMOKE-core-453）

## [deploy] 部署任务
- [x] 按已合并部署方案「OpenLogos 0.16.44 本机测试环境发布（flow-marker-timestamps）」以 `openlogos deploy --env test --channel proposal` 部署本机全局 0.16.44，读回版本、制品身份与回滚身份，并在本仓执行一次 `openlogos sync` 读回托管副本
