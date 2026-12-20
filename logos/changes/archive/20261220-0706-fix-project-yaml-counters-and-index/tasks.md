# 实现任务

## [delta] 规格变更
- [x] 产出 delta 文件到 `deltas/test/core-S18-test-cases.md` — 新增 `UT-S18-13`（本仓 `logos/logos-project.yaml` 场景计数器、场景登记与资源索引存在性静态校验）
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` — 新增 `fix-project-yaml-counters-and-index` 本机 `test` 部署说明（复用 `scripts/deploy-local.mjs`，保持 `0.17.1`）

## [code] 代码实现

- [x] 单切片（六维打分 1/12，删后续自检：单切片涵盖 logos-project.yaml 修复与仓内不变量回归单测，自身独立闭环）：更新 logos/logos-project.yaml（scenario_counter.next_id→47、补齐 14 个缺失场景、移除 25 条失效 resource_index 及 1 条失效 release_workflows 引用），在既有 cli/test/s18-sync-resource-index.test.ts 新增 UT-S18-13（含 OpenLogos reporter，覆盖 UT-S18-13）

## [deploy] 部署任务
- [x] 按已合并部署方案部署到 test
