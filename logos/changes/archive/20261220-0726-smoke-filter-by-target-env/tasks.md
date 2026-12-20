# 实现任务

## [delta] 规格变更
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/2-scenario-implementation/core-S19-smoke-gate.md` — 新增「按目标环境列筛选冒烟用例」规则、异常分支 EX-19.30～EX-19.32 与模块范围正交组合
- [x] 产出 delta 文件到 `deltas/test/core-S19-test-cases.md` — 新增 `UT-S19-138`～`UT-S19-143`、`ST-S19-42`～`ST-S19-44`
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` — 新增 `0.17.2` 本机测试环境部署（smoke-filter-by-target-env）
- [x] 产出 delta 文件到 `deltas/test/smoke/core-smoke-test-cases.md` — 新增 `SMOKE-core-480`（0.17.2 安装态双环境冒烟按目标环境列筛选验证）

## [code] 代码实现

- [x] 单切片（六维打分 5/12，删后续自检：单切片涵盖目标环境列解析、别名匹配、模块正交筛选、提案覆盖校验、单测/场景测试、0.17.2 升版与安装态 smoke runner，自身独立闭环）：扩展 cli/src/lib/smoke-coverage.ts、cli/src/lib/smoke-scope.ts 与 cli/src/commands/smoke.ts 实现按「目标环境」列筛选与结果过滤，新增 cli/test/s19-smoke-target-env-filter.test.ts（含 OpenLogos reporter），执行 node cli/scripts/bump-version.mjs 0.17.2 与 CHANGELOG.md 更新，新增自动发现安装态 runner scripts/smoke-filter-by-target-env-0-17-2.mjs 写 smoke-results.jsonl reporter 并完成覆盖预检（覆盖 UT-S19-138、UT-S19-139、UT-S19-140、UT-S19-141、UT-S19-142、UT-S19-143、ST-S19-42、ST-S19-43、ST-S19-44、SMOKE-core-480）

## [deploy] 部署任务
- [x] 按已合并部署方案部署到 test
