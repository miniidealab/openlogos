# 实现任务

## [delta] 规格变更
- [x] 产出 delta 文件到 `deltas/spec/cli-json-output.md` — 修订「status 的 Antigravity CLI 与 Pi 会话诊断」：移除 `project-hook` 硬编码阻断，按 `measured` 实测表与版本摘要统一判定 `ready` / `partial_guard` / `capability_unverified`
- [x] 产出 delta 文件到 `deltas/test/core-S11-test-cases.md` — 新增 `UT-S11-125`、`UT-S11-126`、`ST-S11-123`（实测白名单、分层文案与版本采集端到端验证）
- [x] 产出 delta 文件到 `deltas/test/core-S01-test-cases.md` — 新增 `UT-S01-153`、`ST-S01-152`（多宿主 `--ai-tool` 解析与 `init`/`adopt`/`sync` 幂等验证）
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` — 新增 `0.17.3` 本机测试环境部署（host-guard-status-and-multi-host）
- [x] 产出 delta 文件到 `deltas/test/smoke/core-smoke-test-cases.md` — 新增 `SMOKE-core-481`（0.17.3 安装态多宿主配置/同步与实测版本 `ready` 状态冒烟）

## [code] 代码实现

- [x] 单切片（六维打分 6/12，删后续自检：单切片涵盖 host-guard-status 实测表与分层文案、antigravity/pi 入口版本采集、init/adopt 多宿主 --ai-tool、单测/场景测试、0.17.3 升版与安装态 smoke runner，自身独立闭环）：更新 cli/src/lib/host-guard-status.ts、cli/host-templates/antigravity.cjs、cli/host-templates/openlogos.ts、cli/src/lib/ai-tool-adapter.ts、cli/src/index.ts、cli/src/commands/init.ts、cli/src/commands/adopt.ts，更新 cli/test/project-host-session-status.test.ts 并新增 cli/test/s01-multi-host-cli.test.ts（含 OpenLogos reporter），执行 node cli/scripts/bump-version.mjs 0.17.3、CHANGELOG.md 与 npm run build，新增自动发现安装态 runner scripts/smoke-host-guard-status-0-17-3.mjs 写 smoke-results.jsonl reporter 并完成覆盖预检（覆盖 UT-S11-125、UT-S11-126、ST-S11-123、UT-S01-153、ST-S01-152、SMOKE-core-481）

## [deploy] 部署任务
- [x] 按已合并部署方案部署到 test
