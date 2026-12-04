# 实现任务

## [delta] 规格变更
- [x] 产出 delta 文件到 `deltas/prd/1-product-requirements/core-01-requirements.md` — 「托管识别要求」第 2 条：launcher 文件在场时 RunLogos launcher 是宿主等价行
- [x] 产出 delta 文件到 `deltas/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` — §2.105.4 托管识别封闭表：删除「RunLogos launcher 属于用户条目」的例子，增加 SessionStart「宿主等价行」及其三条规则（launcher 文件存在才生效、不改写为现行行、收敛时优先保留）；§2.112 vitest 入口启动失败处理补 E2BIG 回退
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/2-scenario-implementation/core-S01-cli-init.md` — 「成功后置条件」与 EX-HB-S01-2 按 launcher 文件是否在场分两种响应
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/2-scenario-implementation/core-S08-sync-ai-tools.md` — EX-HB-S08-5 按 launcher 文件是否在场分两种响应
- [x] 产出 delta 文件到 `deltas/spec/pretooluse-guard.md` — 「托管识别封闭表」与「幂等注册」两段：删除 launcher 属于用户条目的例子，补宿主等价行及其三条规则
- [x] 产出 delta 文件到 `deltas/spec/test-results.md` — 「Node 入口（vitest）」代码块与说明补收窄启动遇 E2BIG 时执行一次原测试命令
- [x] 产出 delta 文件到 `deltas/spec/change-management.md` — 「场景 CREATE 结构完整性生产门与合并纵深防御 > 生产端完成条件」的条件改为「delta 新建场景文档」，删去对 `spec/baseline-closure.md` §17 的引用，改为指向 change-writer 技能的场景 CREATE canonical 模板一节
- [x] 产出 delta 文件到 `deltas/skills/change-writer/SKILL.md` — 删除「S39：按触达目标形成规格闭包（baseline-on-touch）」一节；「S39 场景 CREATE canonical 模板与结构 lint 收据」的适用条件改为 delta 新建场景文档
- [x] 产出 delta 文件到 `deltas/test/core-S01-test-cases.md` — 新增 UT-S01-150；UT-S01-148 的 ② 注明「项目中没有 launcher 文件」
- [x] 产出 delta 文件到 `deltas/test/core-S08-test-cases.md` — 新增 UT-S08-101（含「有 launcher 行、没有 launcher 文件 → 照常追加标准分组」一臂）
- [x] 产出 delta 文件到 `deltas/test/core-S09-test-cases.md` — 新增 UT-S09-553
- [x] 产出 delta 文件到 `deltas/test/core-S13-test-cases.md` — 新增 UT-S13-470
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` — 新增「OpenLogos 0.16.42 本机测试环境发布（fix-hook-skill-vitest-e2big）」
- [x] 产出 delta 文件到 `deltas/test/smoke/core-smoke-test-cases.md` — 新增 0.16.42 安装态 smoke（SMOKE-core-446 起）

## [code] 代码实现

- [x] 单切片：三处修复与 0.16.42 安装态验收——①#23：cli/src/lib/claude-hook-registry.ts 的 SessionStart 增加宿主等价行（RunLogos launcher 命令全文逐字、仅无 matcher 分组、只含 type 与 command，且 <项目根>/.claude/openlogos/bin/openlogos-phase-launcher.cjs 是存在的普通文件时才生效；不改写为现行行；收敛时优先保留、删除其余托管条目；存在时不追加标准分组），init / adopt / sync 的调用方传入项目根；UT-S01-148 的 ② 夹具保持没有 launcher 文件；新增 UT-S01-150（六臂）与 UT-S08-101（三臂）；②#21：已合并的技能与规范由 UT-S09-553 核对（四份技能不含废止节与 baseline_closure:，中文技能含「Step 6 补充五」与两种控制行写法，change-management「生产端完成条件」指向技能一节，init 部署的副本与本仓逐字节相同）；③#25：已合并的 vitest 入口模板由 UT-S13-470 核对（6 个各 100,000 字符的填充变量 + 约 600,000 字符的文件列表，收窄启动 E2BIG 后只执行一次原测试命令；去掉修复的对照以 1 退出；Windows 平台跳过并写明原因）；④升版：先确认 cli/package.json 为 0.16.41、npm view @miniidealab/openlogos@0.16.42 返回 E404，再以 node cli/scripts/bump-version.mjs 0.16.42 升版（禁止手改）并按部署方案新增 CHANGELOG ## [0.16.42]；⑤smoke 闭环：新增 runner scripts/smoke-fix-hook-skill-vitest-e2big.js，由 scripts/run-smoke.js 按 smoke-*.js 发现，显式分派 SMOKE-core-446～448，经既有 reporter 写 logos/resources/verify/smoke-results.jsonl，环境变量前缀 OPENLOGOS_FHSV_，完成后跑 smoke 覆盖预检，并以本仓构建后的 CLI 试跑 SMOKE-core-447～448 的分派函数。删后续自检：六维评分 5（2～5 个相关文件、2～3 个分支、CLI 行为小改、8 条用例、有兼容风险、原因明确），不是大任务，单片；本片无后续片，可独立过 checkpoint，做完即可观察到「sync 遇到 RunLogos launcher 不再重复追加、技能不再要求规格闭包、vitest 入口 E2BIG 回退」（覆盖 UT-S01-148、UT-S01-150、UT-S08-101、UT-S09-553、UT-S13-470、SMOKE-core-446、SMOKE-core-447、SMOKE-core-448）

## [deploy] 部署任务
- [x] 按已合并部署方案「OpenLogos 0.16.42 本机测试环境发布（fix-hook-skill-vitest-e2big）」以 `openlogos deploy --env test --channel proposal` 部署本机全局 0.16.42，读回版本、制品身份与回滚身份，并在本仓执行一次 `openlogos sync` 读回托管副本
