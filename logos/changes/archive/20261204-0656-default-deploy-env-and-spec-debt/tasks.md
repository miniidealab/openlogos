# 实现任务

## [delta] 规格变更
- [x] 产出 delta 文件到 `deltas/prd/1-product-requirements/core-01-requirements.md` — 新增「提案默认环境即默认部署」需求与验收条件，修改 proposal-default-environment 验收条件中「不决定是否部署」的表述
- [x] 产出 delta 文件到 `deltas/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` — 修改 §2.93.1，新增 §2.125「提案默认环境即默认部署与规格欠账」
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/2-scenario-implementation/core-S09-change-lifecycle.md` — EX 编号规则说明；`openlogos change` 脚手架按提案默认环境预填的步骤与异常分支（EX-9.80 起）
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/2-scenario-implementation/core-S09-change-management.md` — EX 编号规则说明
- [x] 产出 delta 文件到 `deltas/decisions/core-D16-proposal-default-env-means-deploy.md` — 新决策：提案默认环境即默认部署（编号由 merge-executor 分配）
- [x] 产出 delta 文件到 `deltas/decisions/core-D15-proposal-default-environment.md` — 状态改为 superseded by D16（整条保留）
- [x] 产出 delta 文件到 `deltas/decisions/core-D04-deployment-plan-user-decision.md` — 「例外：提案默认部署环境」一段改为是否部署按 D16（状态保持 accepted）
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/2-scenario-implementation/core-S41-environment-registry.md` — 「提案默认部署环境」第 1～2 步改为按优先顺序默认部署
- [x] 产出 delta 文件到 `deltas/spec/environments.md` — §13 语义改为新提案默认部署到该环境
- [x] 产出 delta 文件到 `deltas/spec/cli-json-output.md` — verify 错误码登记 `VERIFY_PROPOSAL_BUSY`
- [x] 产出 delta 文件到 `deltas/skills/change-writer/SKILL.md`、`deltas/skills/change-writer/SKILL.en.md` — 部署判断规则：默认部署、不部署须由人确认并写明理由
- [x] 产出 delta 文件到 `deltas/skills/deployment-designer/SKILL.md` — 提案默认部署环境的语义
- [x] 产出 delta 文件到 `deltas/test/core-S09-test-cases.md` — 脚手架预填（中英文）、部署决定解析中英文三种结果、技能优先顺序用例；重复 EX 引用所在章节补导语消歧
- [x] 产出 delta 文件到 `deltas/test/core-S41-test-cases.md` — UT-S41-22 预期替换为新语义（其余断言保留）
- [x] 产出 delta 文件到 `deltas/test/core-S13-test-cases.md` — ST-S13-73 所在章节补导语（EX-9.45 指 core-S09-change-management.md）
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` — 新增 0.16.45 本机测试环境发布
- [x] 产出 delta 文件到 `deltas/test/smoke/core-smoke-test-cases.md` — 新增 0.16.45 安装态 smoke；重复 EX 引用所在章节补导语消歧（含第 1913 行 `S09 EX-9.47` 所在节）

## [code] 代码实现

- [x] 切片1：英文部署决定生效——cli/src/lib/proposal-lifecycle.ts 的部署决定解析（parseProposalDeploymentDecision，流程派生与 change-lint L5 共用）在中文「部署影响」之外识别英文 `## Deployment Impact` 与 Deployment required / Smoke required / Deployment reason（yes / no，大小写不敏感，允许括注；字段重复或取值不合法视为不可解析），字段名与取值约定复用 cli/src/lib/plan-package-contract.ts 的双语约定；中文行为逐字不变；同步 UT + reporter。删后续自检：只改解析，不依赖脚手架（切片2）与技能 / 升版（切片3）；只做本片时英文提案的「不部署」与残留 [deploy] 冲突、升级前英文提案按提案字段派生到 deploy-done 均端到端可观察，可独立过 checkpoint（覆盖 UT-S09-575、UT-S09-576、UT-S09-577）
- [x] 切片2：脚手架按提案默认环境预填部署——cli/src/commands/change.ts 按提案模块读取适用的提案默认环境（登记表合法、配置了 proposal_default_env、按模块区分启用时该环境属于提案模块；复用 environments.ts 的 loadEnvironmentRegistry 与 module-env-scope 的归属判断），传给 cli/src/i18n.ts 的 proposalTemplate / tasksTemplate：有适用默认环境时中英文「部署影响」预填「是否需要部署：是 / Deployment required: yes」「影响环境 / Affected environments: <id>」与带 <id> 的「部署原因」占位，tasks.md 写出 `## [deploy]` 段与一条部署到 <id> 的任务；无适用默认环境（无登记表、登记表非法、未配置、不属于提案模块）时两份模板逐字不变、change 照常成功；同步 UT/ST + reporter。删后续自检：不依赖切片1（ST-S09-226 只用中文「部署影响」，由既有中文解析与 L5 判定）与切片3；只做本片时新建提案的预填与一致性结果端到端可观察，可独立过 checkpoint（覆盖 UT-S09-573、UT-S09-574、ST-S09-226）
- [x] 切片3：技能新语义校验与 0.16.45 安装态闭环——已合并的 change-writer（中英文）/ deployment-designer 技能随包分发：同步插件与托管副本、按需重算 asset-manifest；新增 UT-S09-578（根技能与 sync 部署副本含新的优先顺序、改选环境同步任务目标、两例，且不再含「默认值不参与」）；cli/test/s41-proposal-default-env.test.ts 的 UT-S41-22 只把「默认值不参与」的预期替换为新语义，其余断言保留；同步 reporter。升版：先确认 cli/package.json 为 0.16.44、npm view @miniidealab/openlogos@0.16.45 返回 E404，再以 node cli/scripts/bump-version.mjs 0.16.45 升版（禁止手改）并新增 CHANGELOG ## [0.16.45]（含三条接入提示与 RunLogos 面板配套说明）；升版后、部署前跑全量 npm test、lint、tsc、build 必须全绿。smoke 闭环：新增 runner scripts/smoke-default-deploy-env.js（沿用 0.16.44 runner 的入口探测受限执行、严格判定与执行记录口径），由 scripts/run-smoke.js 发现，显式分派 SMOKE-core-454～455，经既有 reporter 写 logos/resources/verify/smoke-results.jsonl，环境变量前缀 OPENLOGOS_DDE_，完成后跑 smoke 覆盖预检。删后续自检：本片为最后一片，SMOKE-core-455 依赖切片1（英文冲突）与切片2（脚手架预填），二者已在前；UT-S09-578、UT-S41-22 只依赖已合并技能文本；做完可观察到全局安装态按新语义建提案，可独立过 checkpoint（覆盖 UT-S09-578、UT-S41-22、SMOKE-core-454、SMOKE-core-455）

## [deploy] 部署任务
- [x] 按已合并部署方案「OpenLogos 0.16.45 本机测试环境发布（default-deploy-env-and-spec-debt）」以 `openlogos deploy --env test --channel proposal` 部署本机全局 0.16.45，读回版本、制品身份与回滚身份，并在本仓执行一次 `openlogos sync` 读回托管副本
