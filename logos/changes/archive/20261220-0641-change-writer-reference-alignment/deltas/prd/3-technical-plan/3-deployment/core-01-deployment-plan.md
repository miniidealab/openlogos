## ADDED — change-writer 参照对齐提示的本机测试环境部署（0.17.1，change-writer-reference-alignment）

### 目标与准备

按本方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」执行。仅面向 `test` 的本机 npm 全局安装态，候选版本 `0.17.1`，规划源码基线 `0.17.0`。不发布 npm、不推送提交或标签、不发布 GitHub Release、不更新官网、不改写 `logos/environments.yaml`。方案批准与部署/冒烟授权分开。

1. 实现阶段先合并规格，运行 `cd cli && npm run build` 自动由 `skills/change-writer/SKILL.en.md` 重建 `plugin/skills/change-writer/SKILL.md` 与 `cli/asset-manifest.json`；使用 `node cli/scripts/bump-version.mjs 0.17.1` 同步 CLI、锁文件、插件与版本常量，并在 `CHANGELOG.md` 新增 `0.17.1` 条目说明 `change-writer`「最小实现论证」新增参照对齐提示。
2. 验收阶段核对 `UT-S09-605` 及 S09 受影响场景与主链路结果，按本仓分层范围运行 `openlogos verify`（含资产清单预检），确认提案级验收 PASS 且工作区已提交。
3. 获得明确授权后执行 `openlogos deploy --env test`，由 `scripts/deploy-local.mjs` 在隔离 worktree 构建、打包、试装并全局安装 `@miniidealab/openlogos@0.17.1`，冻结部署前实际旧包与回滚制品，并记录部署 ID、请求提交、制品摘要、实际版本、入口路径与回执。校验不符不得宣告成功。

### 冒烟验证与证据

独立获得冒烟授权后执行 `openlogos smoke --env test`，由 `scripts/run-smoke.js` 自动发现并运行 `scripts/smoke-change-writer-reference-alignment-0-17-1.mjs`（不修改 `scripts/run-smoke.js`），执行 `SMOKE-core-479` 验证全局 `0.17.1` 包内双语/插件技能与隔离临时 Codex 项目的首次分发及 `sync` 恢复，同时沿用既有通用安装态检查。本提案不引入人工冒烟用例。

### 回滚

安装失败由脚本按回执自动恢复实际旧包并复核版本与入口摘要。部署成功后若需回退，另行取得授权，先核对 `test` 的 `previous_ref` 与实际回退目标，再执行 `openlogos deploy --env test --rollback`。规划时 `test.current_ref` 为 `4721dc1b0d6f3242a0a5c58f36558a9494e92976`（0.17.0），回滚时以实际回执中的 `previous_ref` 为准，不写死版本。
