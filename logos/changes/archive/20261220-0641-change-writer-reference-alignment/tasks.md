# 实现任务

## [delta] 规格变更
- [x] 产出 delta 文件到 `deltas/skills/change-writer/SKILL.md` — Step 4「逐段填写要点」→「最小实现论证」补充一句参照对齐提示
- [x] 产出 delta 文件到 `deltas/skills/change-writer/SKILL.en.md` — Step 4「Section-by-section pointers」→「Minimal Implementation Rationale」成对补充英文一句
- [x] 产出 delta 文件到 `deltas/test/core-S09-test-cases.md` — 新增 `UT-S09-605`（change-writer 双语参照对齐提示位置与正文测试）
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` — 新增 `0.17.1` 本机测试环境发布（change-writer-reference-alignment）
- [x] 产出 delta 文件到 `deltas/test/smoke/core-smoke-test-cases.md` — 新增 `SMOKE-core-479`（0.17.1 安装态 change-writer 技能与 Codex 同步冒烟）

## [code] 代码实现

- [x] 单切片（六维打分 2/12，删后续自检：单切片涵盖随包构建、单测、升版与安装态 smoke runner，自身独立闭环）：运行 cd cli && npm run build 同步 plugin/skills/change-writer/SKILL.md 与 cli/asset-manifest.json，在既有 cli/test/s09-single-source-proposal.test.ts 新增 UT-S09-605（含 OpenLogos reporter），执行 node cli/scripts/bump-version.mjs 0.17.1 并更新 CHANGELOG.md，新增由 scripts/run-smoke.js 自动发现的隔离安装态 runner scripts/smoke-change-writer-reference-alignment-0-17-1.mjs 写 smoke-results.jsonl reporter 并完成 smoke 覆盖预检（覆盖 UT-S09-605、SMOKE-core-479）

## [deploy] 部署任务
- [x] 按已合并部署方案部署到 test
