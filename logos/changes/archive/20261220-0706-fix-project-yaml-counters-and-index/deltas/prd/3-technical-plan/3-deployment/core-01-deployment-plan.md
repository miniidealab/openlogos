## ADDED — 本仓 logos-project.yaml 修复的本机测试环境部署（fix-project-yaml-counters-and-index）

### 目标与准备

按本方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」与 D16 默认部署策略执行。本次变更仅修复本仓 `logos/logos-project.yaml` 元数据（Team #37、#41）并补齐静态单测 `UT-S18-13`，不改动随包 CLI 代码与技能资产，保持候选版本 `0.17.1` 不升版；不发布 npm、不打 tag、不更新官网。

1. 合并规格并完成 `logos/logos-project.yaml` 修复与 `UT-S18-13` 实现后，执行提案级 `openlogos verify` 确认 PASS 并提交工作区。
2. 经授权执行 `openlogos deploy --env test`，复用 `scripts/deploy-local.mjs` 在当前提案提交的隔离 worktree 中构建、试装并全局安装 `0.17.1`，写入回执与 `DEPLOY_DONE`。
3. 经授权执行 `openlogos smoke --env test`，复用 `scripts/run-smoke.js` 与既有通用安装态冒烟用例完成验收（不新增专用 smoke 用例）。

### 回滚

安装失败由脚本自动恢复部署前全局包；部署成功后需回退时，核对 `test` 的 `previous_ref` 后执行 `openlogos deploy --env test --rollback`。
