# 实现任务

## [delta] 规格变更
- [x] 产出 delta 文件到 `deltas/test/smoke/core-smoke-test-cases.md` — 修改「OpenLogos 0.16.30 验收期间 git 调用只读本地安装态 smoke」夹具 `G`、「OpenLogos 0.16.31 按清单选测试文件安装态 smoke」夹具 `L` 与「OpenLogos 0.16.33 共享路径覆盖声明安装态 smoke」夹具 `G` 的说明：本提案的 delta 改到 S02（各用例行不改；SMOKE-core-376、377 保持 0.16.30 契约）

## [code] 代码实现

- [x] 单切片：全量回归转绿——①三个旧安装态 runner（scripts/smoke-verify-git-local-only.js、scripts/smoke-select-eligible-test-files.js、scripts/smoke-shared-path-coverage.js）的夹具按已合并 smoke 规格在提案目录写入 S02 的场景文档 delta（deltas/prd/3-technical-plan/2-scenario-implementation/core-S02-fixture.md），使 S02 成为本提案 delta 触及的场景，各用例判定与预期集合不变（SMOKE-core-376、377 保持 0.16.30 契约、不改）；对应判据测试 cli/test/s13-smoke-verify-git-local-runner.test.ts、s13-smoke-select-tests-runner.test.ts、s13-smoke-shared-path-coverage-runner.test.ts 只在夹具改动需要时随之调整；②以 OPENLOGOS_CAPTURE_S11_BANNER_BASELINE=1 经用例自带采集开关重建 cli/test/fixtures/s11-banner/baseline.json，核对除 guard_check_sha256 外逐项不变；③关闭采集开关、实际执行上述四个测试文件，四个原失败测试逐项通过，vitest JSON 报告存为本提案目录 evidence/regression-tests.json；smoke 闭环：本提案不新增 SMOKE ID，三个既有 runner 仍由 scripts/run-smoke.js 按 smoke-*.js 发现、经既有 reporter 写 smoke-results.jsonl，完成后跑 smoke 覆盖预检。删后续自检：六维评分 2（2～5 个文件、单一路径、无契约变化、7 条用例、易回滚、原因明确），不是大任务，单片；本片无后续片，删后续即本身，可独立过 checkpoint，做完即可观察到「全量回归中四个原失败测试通过」（覆盖 ST-S11-49、SMOKE-core-379、SMOKE-core-384、SMOKE-core-394、SMOKE-core-395、SMOKE-core-396、SMOKE-core-397）