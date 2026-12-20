## ADDED — 冒烟用例按目标环境列筛选的本机测试环境部署（0.17.2，smoke-filter-by-target-env）

### 目标与准备

按本方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」执行。仅面向 `test` 的本机 npm 全局安装态，候选版本 `0.17.2`，规划源码基线 `0.17.1`。不发布 npm、不推送标签、不发布 GitHub Release、不更新官网、不改写 `logos/environments.yaml`。

1. 实现阶段合并规格后完成 `smoke-coverage.ts`、`smoke-scope.ts`、`smoke.ts` 与 `cli/test/s19-smoke-target-env-filter.test.ts` 实现，新增自动发现冒烟脚本 `scripts/smoke-filter-by-target-env-0-17-2.mjs`；使用 `node cli/scripts/bump-version.mjs 0.17.2` 同步版本并更新 `CHANGELOG.md`，运行 `cd cli && npm run build` 刷新构建产物与资产清单。
2. 执行提案级 `openlogos verify` 确认 `UT-S19-138`～`143`、`ST-S19-42`～`44` 与主链路全部 PASS 且工作区已提交。
3. 经授权执行 `openlogos deploy --env test`，由 `scripts/deploy-local.mjs` 在隔离 worktree 构建、打包、试装并全局安装 `@miniidealab/openlogos@0.17.2`，复核入口与版本号并写回执与 `DEPLOY_DONE`。

### 冒烟验证与证据

经授权执行 `openlogos smoke --env test`，由 `scripts/run-smoke.js` 自动发现并执行 `scripts/smoke-filter-by-target-env-0-17-2.mjs` 覆盖 `SMOKE-core-480`，同时沿用既有通用安装态检查。本提案不引入人工冒烟用例。

### 回滚

安装失败由脚本自动恢复部署前全局包；部署成功后需回退时，核对 `test` 的 `previous_ref` 后执行 `openlogos deploy --env test --rollback`。
